#!/usr/bin/env node
// Uploads the pipeline output (dist/data/v<version>/) to the R2 bucket behind https://data.regions.cc.
//
//   npm run upload:data              upload what is missing or changed
//   npm run upload:data -- --dry-run show what would be uploaded
//   npm run upload:data -- --resend flags/   upload a folder again even if unchanged (e.g. after a header fix)
//   npm run upload:data -- --fixture dist-sample/fixtures/sample-….tar.gz
//                                    upload a test or source archive: the sample dataset (pipeline/make_sample.py, D63)
//                                    or the region flags (fetch_region_flags.py --download, D64). Its name must
//                                    contain the start of its own SHA-256, so an address never changes content.
//   npm run upload:data -- --get region-flags-….tar.gz
//                                    download such an archive into dist-fixtures/, for machines that can't reach
//                                    data.regions.cc directly
//
// Credentials, either of:
//   R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY   an R2 API token's S3 keys (CI, a Mac)
//   CLOUDFLARE_API_TOKEN                      a Cloudflare API token with "Workers R2 Storage: Edit";
//                                             the script exchanges it for 2-hour keys limited to this version's folder
// Optional: CLOUDFLARE_ACCOUNT_ID, R2_BUCKET (default regions-data).
//
// Safe to re-run at any time (DECISIONS D59):
// - files whose MD5 already matches the bucket copy are skipped, so a re-run after a failure only sends the rest;
// - every file gets "immutable, one year" caching: the version is in the folder name, so a file never changes;
// - manifest.json goes last and is only written once everything else is there, so a half-finished upload is never "complete";
// - files are checked against the manifest's SHA-256 before anything is sent.
import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sign, sha256Hex, uriEncode } from './lib/sigv4.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { dataVersion } = JSON.parse(await readFile(join(ROOT, 'data/data-version.json'), 'utf8'));
const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID ?? '703c6c1000eda5fbfd879c49c1601dec';
const BUCKET = process.env.R2_BUCKET ?? 'regions-data';
const fixtureArg = process.argv.indexOf('--fixture');
const FIXTURE = fixtureArg > 0 ? process.argv[fixtureArg + 1] : null;
const getArg = process.argv.indexOf('--get');
const GET = getArg > 0 ? process.argv[getArg + 1] : null;
const PREFIX = FIXTURE || GET ? 'fixtures/' : `v${dataVersion}/`;
const SRC = join(ROOT, 'dist/data', `v${dataVersion}`);
const HOST = `${ACCOUNT_ID}.r2.cloudflarestorage.com`;
const DRY = process.argv.includes('--dry-run');
const PARALLEL = 24;

const CACHE_CONTROL = 'public, max-age=31536000, immutable';
// Every kind of file we publish, with the type browsers need to use it (an SVG sent as anything but
// image/svg+xml is refused by <img>). An unknown extension stops the upload instead of guessing.
const CONTENT_TYPES = {
  '.json': 'application/json; charset=utf-8',
  '.pmtiles': 'application/vnd.pmtiles',
  '.svg': 'image/svg+xml',
  '.tar.gz': 'application/gzip',
};
function contentType(path) {
  const ext = Object.keys(CONTENT_TYPES).find((e) => path.endsWith(e));
  if (!ext) fail(`${path}: no content type known for this kind of file. Add it to CONTENT_TYPES in scripts/upload-data.mjs.`);
  return CONTENT_TYPES[ext];
}

const log = (...a) => console.log(...a);
const fail = (msg) => { console.error(`\n✘ ${msg}`); process.exit(1); };

// ---------- credentials ----------
async function credentials() {
  if (process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY) {
    return { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY, sessionToken: process.env.R2_SESSION_TOKEN };
  }
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) fail('No credentials. Set R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY, or CLOUDFLARE_API_TOKEN (see the top of this file).');
  const api = async (method, path, body) => {
    const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
      method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body && JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!json.success) fail(`Cloudflare API ${method} ${path}: ${JSON.stringify(json.errors ?? res.status)}`);
    return json.result;
  };
  // Account-owned tokens verify under the account, user tokens under /user.
  const verified = await api('GET', `/accounts/${ACCOUNT_ID}/tokens/verify`).catch(() => api('GET', '/user/tokens/verify'));
  const temp = await api('POST', `/accounts/${ACCOUNT_ID}/r2/temp-access-credentials`, {
    bucket: BUCKET, parentAccessKeyId: verified.id, permission: 'object-read-write', prefixes: [PREFIX], ttlSeconds: 7200,
  });
  return { accessKeyId: temp.accessKeyId, secretAccessKey: temp.secretAccessKey, sessionToken: temp.sessionToken };
}

// ---------- S3 calls ----------
async function s3(creds, { method, key = '', query, body, headers = {} }) {
  const path = `/${BUCKET}${key ? '/' + key : ''}`;
  const payloadHash = body ? sha256Hex(body) : sha256Hex('');
  const signed = sign({ method, host: HOST, path, query, headers, payloadHash, region: 'auto', service: 's3', ...creds });
  const url = `https://${HOST}${uriEncode(path, true)}${signed.query ? '?' + signed.query : ''}`;
  return fetch(url, { method, headers: signed.headers, body });
}

async function withRetry(what, fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fn();
      if (res.ok) return res;
      const text = await res.text();
      if (res.status < 500 && res.status !== 429) throw Object.assign(new Error(`${what}: HTTP ${res.status} ${text.slice(0, 300)}`), { final: true });
      throw new Error(`${what}: HTTP ${res.status}`);
    } catch (err) {
      if (err.final || attempt === 5) throw err;
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
}

/** key → ETag (MD5 for single-part uploads) of everything already under this version's folder. */
async function listExisting(creds) {
  const found = new Map();
  let token;
  do {
    const query = { 'list-type': '2', prefix: PREFIX, 'max-keys': '1000', ...(token ? { 'continuation-token': token } : {}) };
    const xml = await (await withRetry('list', () => s3(creds, { method: 'GET', query }))).text();
    for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = m[1].match(/<Key>(.*?)<\/Key>/)?.[1];
      const etag = m[1].match(/<ETag>(.*?)<\/ETag>/)?.[1]?.replace(/&quot;|"/g, '');
      if (key) found.set(key.replace(/&amp;/g, '&'), etag);
    }
    token = xml.match(/<IsTruncated>true<\/IsTruncated>/) ? xml.match(/<NextContinuationToken>(.*?)<\/NextContinuationToken>/)?.[1] : null;
  } while (token);
  return found;
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await walk(p));
    else out.push(p);
  }
  return out;
}

// ---------- main ----------
const started = Date.now();
if (GET) {
  const name = GET.split('/').pop();
  const creds = await credentials();
  const res = await withRetry(name, () => s3(creds, { method: 'GET', key: PREFIX + name }));
  const body = Buffer.from(await res.arrayBuffer());
  const { mkdir, writeFile } = await import('node:fs/promises');
  await mkdir(join(ROOT, 'dist-fixtures'), { recursive: true });
  await writeFile(join(ROOT, 'dist-fixtures', name), body);
  log(`✔ dist-fixtures/${name} (${(body.length / 1e6).toFixed(1)} MB), sha256 ${sha256Hex(body)}`);
  process.exit(0);
}
if (FIXTURE) {
  // One file, named by its content hash, so it never changes once uploaded.
  const name = FIXTURE.split('/').pop();
  const body = await readFile(FIXTURE.startsWith('/') ? FIXTURE : join(ROOT, FIXTURE)).catch(() => fail(`${FIXTURE} not found.`));
  const digest = sha256Hex(body);
  if (!name.includes(digest.slice(0, 10))) fail(`${name}: its name must contain the start of its SHA-256 (${digest.slice(0, 10)}).`);
  const sample = JSON.parse(await readFile(join(ROOT, 'data/sample.json'), 'utf8'));
  if (name.startsWith('sample-') && (sample.file !== name || sample.sha256 !== digest)) fail(`${name} does not match data/sample.json. Run pipeline/make_sample.py again.`);
  log(`sha256 ${digest}`);
  if (DRY) { log(`Would upload ${name} (${(body.length / 1e6).toFixed(1)} MB) → r2://${BUCKET}/${PREFIX}${name}`); process.exit(0); }
  const creds = await credentials();
  const existing = await listExisting(creds);
  if (existing.get(PREFIX + name) === createHash('md5').update(body).digest('hex')) {
    log(`✔ ${name} is already uploaded.`);
  } else {
    await withRetry(name, () => s3(creds, {
      method: 'PUT', key: PREFIX + name, body,
      headers: { 'content-type': contentType(name), 'cache-control': CACHE_CONTROL, 'content-length': String(body.length) },
    }));
    log(`✔ Uploaded in ${Math.round((Date.now() - started) / 1000)} s: https://data.regions.cc/${PREFIX}${name}`);
  }
  process.exit(0);
}
try { await stat(SRC); } catch { fail(`${relative(ROOT, SRC)} not found. Build the map data first: pipeline/run_all.sh`); }
const manifest = JSON.parse(await readFile(join(SRC, 'manifest.json'), 'utf8'));
if (manifest.dataVersion !== dataVersion) fail(`manifest says ${manifest.dataVersion}, data/data-version.json says ${dataVersion}. Re-run the pipeline.`);

const files = (await walk(SRC)).map((p) => relative(SRC, p).split(sep).join('/')).sort();
for (const [name, info] of Object.entries(manifest.files ?? {})) {
  if (name.endsWith('/')) {   // a folder entry: file count only
    const n = files.filter((f) => f.startsWith(name)).length;
    if (info.files != null && n !== info.files) fail(`${name} has ${n} files, the manifest says ${info.files}. Re-run the pipeline.`);
    continue;
  }
  const buf = await readFile(join(SRC, name)).catch(() => fail(`${name} is in the manifest but missing on disk`));
  if (buf.length !== info.bytes || (info.sha256 && sha256Hex(buf) !== info.sha256)) fail(`${name} does not match the manifest (corrupt or partial build). Re-run the pipeline.`);
}

log(`Map data ${dataVersion}: ${files.length} files → r2://${BUCKET}/${PREFIX}`);
const creds = await credentials();
const existing = await listExisting(creds);
log(`Already in the bucket: ${existing.size}`);

// --resend <folder/>: upload a folder again even where the bucket copy matches, e.g. after fixing its headers.
const resendArg = process.argv.indexOf('--resend');
const RESEND = resendArg > 0 ? process.argv[resendArg + 1] : null;
for (const rel of files) contentType(rel);   // fail before sending anything
const todo = [];
for (const rel of files) {
  if (rel === 'manifest.json') continue;
  if (RESEND && rel.startsWith(RESEND)) { todo.push({ rel, size: (await stat(join(SRC, rel))).size }); continue; }
  const buf = await readFile(join(SRC, rel));
  const md5 = createHash('md5').update(buf).digest('hex');
  if (existing.get(PREFIX + rel) !== md5) todo.push({ rel, size: buf.length });
}
const manifestBuf = await readFile(join(SRC, 'manifest.json'));
const manifestChanged = existing.get(PREFIX + 'manifest.json') !== createHash('md5').update(manifestBuf).digest('hex');
const bytes = todo.reduce((s, f) => s + f.size, 0);
log(`To upload: ${todo.length} files, ${(bytes / 1e6).toFixed(1)} MB${manifestChanged ? ' + manifest.json' : ''}`);
if (DRY) { todo.slice(0, 20).forEach((f) => log('  ' + f.rel)); process.exit(0); }

const put = async (rel, body) => withRetry(rel, () => s3(creds, {
  method: 'PUT', key: PREFIX + rel, body,
  headers: { 'content-type': contentType(rel), 'cache-control': CACHE_CONTROL, 'content-length': String(body.length) },
}));

let done = 0, next = 0;
const progress = () => process.stdout.write(`\r  ${done}/${todo.length} uploaded`);
await Promise.all(Array.from({ length: PARALLEL }, async () => {
  while (next < todo.length) {
    const f = todo[next++];
    await put(f.rel, await readFile(join(SRC, f.rel)));
    done++;
    if (done % 200 === 0 || done === todo.length) progress();
  }
}));
if (todo.length) log('');

// Last: the manifest, only after a full listing confirms every file is there.
const after = await listExisting(creds);
const missing = files.filter((rel) => rel !== 'manifest.json' && !after.has(PREFIX + rel));
if (missing.length) fail(`${missing.length} files are still missing (first: ${missing[0]}). Re-run to retry.`);
if (manifestChanged || !after.has(PREFIX + 'manifest.json')) await put('manifest.json', manifestBuf);

log(`✔ Done in ${Math.round((Date.now() - started) / 1000)} s. Served at https://data.regions.cc/${PREFIX}`);
