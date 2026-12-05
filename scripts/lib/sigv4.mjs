// AWS Signature Version 4, the signing scheme R2's S3-compatible endpoint expects.
// No dependencies: Node's crypto is enough, and a 60-line signer is easier to audit than an SDK.
// Spec: https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_sigv-create-signed-request.html
import { createHash, createHmac } from 'node:crypto';

export const sha256Hex = (data) => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

/** RFC 3986 encoding, as SigV4 wants it; '/' kept in paths. */
export function uriEncode(str, keepSlash = false) {
  return [...new TextEncoder().encode(str)].map((b) => {
    const c = String.fromCharCode(b);
    if (/[A-Za-z0-9\-._~]/.test(c) || (keepSlash && c === '/')) return c;
    return '%' + b.toString(16).toUpperCase().padStart(2, '0');
  }).join('');
}

/** "20150830T123600Z" */
export const amzDate = (d = new Date()) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * Signs a request in place and returns the headers to send.
 * @param {object} r { method, host, path, query?: Record<string,string>, headers?: Record<string,string>,
 *   payloadHash, region, service, accessKeyId, secretAccessKey, sessionToken?, date?: Date,
 *   payloadHashHeader?: boolean (S3 wants x-amz-content-sha256; the generic test suite does not) }
 */
export function sign(r) {
  const date = amzDate(r.date);
  const day = date.slice(0, 8);
  const headers = { ...(r.headers ?? {}), host: r.host, 'x-amz-date': date };
  if (r.payloadHashHeader !== false) headers['x-amz-content-sha256'] = r.payloadHash;
  if (r.sessionToken) headers['x-amz-security-token'] = r.sessionToken;

  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim().replace(/\s+/g, ' ')]));
  const names = Object.keys(lower).sort();
  const canonicalHeaders = names.map((n) => `${n}:${lower[n]}\n`).join('');
  const signedHeaders = names.join(';');
  const query = Object.entries(r.query ?? {})
    .map(([k, v]) => [uriEncode(k), uriEncode(String(v))])
    .sort(([a, x], [b, y]) => (a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`).join('&');
  const canonicalRequest = [r.method, uriEncode(r.path, true), query, canonicalHeaders, signedHeaders, r.payloadHash].join('\n');

  const scope = `${day}/${r.region}/${r.service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', date, scope, sha256Hex(canonicalRequest)].join('\n');
  const key = hmac(hmac(hmac(hmac('AWS4' + r.secretAccessKey, day), r.region), r.service), 'aws4_request');
  const signature = createHmac('sha256', key).update(stringToSign).digest('hex');

  headers.authorization = `AWS4-HMAC-SHA256 Credential=${r.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  delete headers.host;   // fetch sets it from the URL
  return { headers, query, signature };
}
