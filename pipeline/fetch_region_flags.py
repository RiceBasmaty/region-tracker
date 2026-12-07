"""Step: find, vet and download region flags from Wikidata and Wikimedia Commons (DECISIONS D64).

    ../.venv/bin/python fetch_region_flags.py --lookup     ask Wikidata and Commons which flag each region has,
                                                          vet licences, write data/region-flags.json (full build)
    ../.venv/bin/python fetch_region_flags.py --download   download those files from Commons and pack one archive
                                                          (the "Region flags" GitHub workflow runs this)
    ../.venv/bin/python fetch_region_flags.py              builds: unpack the archive named in data/region-flags.json

Wikidata and Commons change every day, so the choice is written to data/region-flags.json and kept in git
(every change is reviewable), and the files are kept in one checksummed archive on our own CDN: rebuilds
are identical and never depend on Wikimedia being reachable.

How a region finds its flag (Wikidata property P41, "flag image"):
  1. by ISO 3166-2 code (P300) for regions keyed by ISO;
  2. otherwise by exact name within the same country (administrative areas only), for grouped and
     fallback-keyed regions such as UK counties and France's historical regions. Two different flags for
     one name means no match: better the country's flag than a wrong one.
  3. data/region-flag-overrides.csv pins or blocks a flag by hand, each row with a reason.
Only SVG files are used, and only these licences (agreed with Dmitry 2026-12-06): public domain, CC0,
CC BY and CC BY-SA. Author and licence of every file are recorded for the credits.
"""
import csv
import gzip
import hashlib
import io
import html
import json
import re
import sys
import tarfile
import time
import urllib.parse
import urllib.error
import urllib.request
from datetime import datetime, timezone

import config as C
from textnorm import normalize

UA = "regions-data-pipeline/1 (+https://github.com/RiceBasmaty/region-tracker)"
SPARQL = "https://query.wikidata.org/sparql"
COMMONS_API = "https://commons.wikimedia.org/w/api.php"
CACHE = C.PIPELINE / "cache" / "flags" / "regions"
OVERRIDES = C.ROOT / "data" / "region-flag-overrides.csv"
SPEC = C.ROOT / "data" / "region-flags.json"
MAX_DOWNLOAD = 2_000_000
NOT_A_FLAG = re.compile(r"coat[ _-]of[ _-]arms|\bcoa\b|\barms\b|\bseal\b|\blogo\b|wappen|herb|escudo|stemma|blason", re.I)
IS_A_FLAG = re.compile(r"flag|vlag|flagga|bandera|bandeira|bandiera|drapeau|fahne|flagge|zastava|bayra", re.I)   # "Flag of X (with coat of arms)" is a flag
ACCEPTED_LICENCE = re.compile(r"^(public domain|pd\b.*|cc0.*|cc[ -]by(-sa)?[ -]\d(\.\d)?.*)$", re.I)
# Administrative areas only, so a town that shares a region's name can't lend it its flag.
ADMIN_CLASSES = ["Q10864048", "Q13220204", "Q13221722", "Q180673", "Q1620908", "Q56061"]   # + subclasses


def http_bytes(url, data=None, attempts=6, accept="*/*"):
    for attempt in range(1, attempts + 1):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Accept": accept})
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            # Wikimedia asks clients to slow down with 429 and a Retry-After; honour it.
            wait = max(int(e.headers.get("Retry-After") or 0) if e.code == 429 else 0, 15 * attempt)
            if e.code == 404:
                raise
            print(f"  attempt {attempt} failed: {e}; waiting {wait} s", flush=True)
            time.sleep(wait)
        except Exception as e:
            print(f"  attempt {attempt} failed: {e}", flush=True)
            time.sleep(15 * attempt)
    sys.exit(f"FAILED: {url[:120]}")


def http_json(url, data=None, attempts=4):
    for attempt in range(1, attempts + 1):
        body = http_bytes(url, data, accept="application/sparql-results+json, application/json")
        try:
            return json.loads(body)
        except json.JSONDecodeError as e:   # Wikidata sometimes ends a long answer early (its 60 s limit)
            print(f"  answer cut off ({len(body)} bytes, {e}); retrying in {30 * attempt} s", flush=True)
            time.sleep(30 * attempt)
    sys.exit(f"FAILED: {url[:120]}: answers keep ending early")


def sparql(query):
    body = urllib.parse.urlencode({"query": query}).encode()
    return http_json(SPARQL, data=body)["results"]["bindings"]


def is_fallback_key(key):
    """ISO 3166-2 codes have 1-3 characters after the dash; our documented fallback ids are longer (X + hash)."""
    return "-" in key and len(key.split("-", 1)[1]) > 3


def qid(binding):
    return binding["value"].rsplit("/", 1)[-1]


def file_title(url):
    return urllib.parse.unquote(url.rsplit("/", 1)[-1]).replace("_", " ")


def pick(titles):
    """Several best-ranked flags: prefer SVG, then not a logo or coat of arms, then a stable order."""
    return sorted(set(titles), key=lambda t: (not t.lower().endswith(".svg"), bool(re.search(r"logo|coat|arms|seal", t, re.I)), t))[0]


def read_overrides():
    if not OVERRIDES.exists():
        return {}
    with open(OVERRIDES, encoding="utf-8") as f:
        rows = list(csv.DictReader(l for l in f if not l.startswith("#")))
    for r in rows:
        if not r["reason"].strip():
            sys.exit(f"region-flag-overrides.csv: row without a reason: {r}")
    return {r["region"].strip(): (r["file"].strip() or None) for r in rows}


def find_flags(regions):
    print("  Wikidata: flags by ISO 3166-2 code", flush=True)
    by_iso = {}
    for b in sparql("SELECT ?iso ?flag WHERE { ?item wdt:P300 ?iso; wdt:P41 ?flag. }"):
        by_iso.setdefault(b["iso"]["value"], []).append(file_title(b["flag"]["value"]))
    chosen, how = {}, {}
    for key in regions:
        if key in by_iso:
            chosen[key], how[key] = pick(by_iso[key]), "iso"
    # Name match for the rest. One query per country took ~30 s each (90 min in all), so instead: three
    # bulk queries (every flagged item, the admin-area classes, the countries), filtered here.
    # Only regions without an ISO code (our fallback keys, e.g. GB-X383397). A region with a code but no flag
    # in Wikidata has no flag: matching its name would find the town of the same name (Blagoevgrad, Faro).
    rest = {}
    for key, m in regions.items():
        if key not in chosen and is_fallback_key(key):
            rest.setdefault(m["cc"], []).append(key)
    print("  Wikidata: administrative classes", flush=True)
    roots = " ".join(f"wd:{q}" for q in ADMIN_CLASSES)
    admin = {qid(b["c"]) for b in sparql(f"SELECT DISTINCT ?c WHERE {{ VALUES ?root {{ {roots} }} ?c wdt:P279* ?root }}")}
    first_level = {qid(b["c"]) for b in sparql(f"SELECT DISTINCT ?c WHERE {{ ?c wdt:P279* wd:{ADMIN_CLASSES[0]} }}")}
    print("  Wikidata: countries", flush=True)
    country_iso = {qid(b["c"]): b["iso"]["value"] for b in sparql("SELECT ?c ?iso WHERE { ?c wdt:P297 ?iso }")}
    print("  Wikidata: every item with a flag", flush=True)
    items, top = {}, set()   # item -> (cc, {flag titles}); top: items that are first-level areas (states, provinces)
    for b in sparql("SELECT ?item ?flag ?country ?class WHERE { ?item wdt:P41 ?flag; wdt:P17 ?country; wdt:P31 ?class. }"):
        cc = country_iso.get(qid(b["country"]))
        if cc in rest and qid(b["class"]) in admin:
            items.setdefault(qid(b["item"]), (cc, set()))[1].add(file_title(b["flag"]["value"]))
            if qid(b["class"]) in first_level:
                top.add(qid(b["item"]))
    print(f"  Wikidata: names of {len(items)} administrative areas", flush=True)
    by_name = {}   # (cc, normalized name) -> {item}
    ids = sorted(items)
    for i in range(0, len(ids), 150):   # ~240 labels per item: bigger batches time out
        values = " ".join(f"wd:{q}" for q in ids[i:i + 150])
        for b in sparql(f"SELECT ?item ?label WHERE {{ VALUES ?item {{ {values} }} ?item rdfs:label ?label }}"):
            item = qid(b["item"])
            by_name.setdefault((items[item][0], normalize(b["label"]["value"])), set()).add(item)
        if (i // 150) % 10 == 9 or i + 150 >= len(ids):
            print(f"  Wikidata: names {min(i + 150, len(ids))}/{len(ids)}", flush=True)
        time.sleep(1)
    for cc, keys in rest.items():
        for key in keys:
            m = regions[key]
            found = set()
            for name in {m.get("name"), m.get("local")} - {None}:
                found |= by_name.get((cc, normalize(name)), set())
            # Several places with this name: fine if they all use the same flag (e.g. a ceremonial and an
            # administrative county), else take the one state/province-level area. Otherwise better the
            # country's flag than a town's.
            files = {pick(items[i][1]) for i in found}
            tops = {pick(items[i][1]) for i in found & top}
            if len(files) == 1:
                chosen[key], how[key] = files.pop(), "name"
            elif len(tops) == 1:
                chosen[key], how[key] = tops.pop(), "name"
            elif found:
                how[key] = "ambiguous"
    return chosen, how


def licence_info(titles):
    """Commons metadata for each file: licence, author, page, size."""
    out = {}
    titles = sorted(set(titles))
    for i in range(0, len(titles), 50):
        batch = titles[i:i + 50]
        q = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata",
                                    "titles": "|".join(f"File:{t}" for t in batch)})
        data = http_json(f"{COMMONS_API}?{q}")
        norm = {n["to"]: n["from"] for n in data["query"].get("normalized", [])}
        for page in data["query"]["pages"].values():
            info = (page.get("imageinfo") or [None])[0]
            title = norm.get(page["title"], page["title"]).removeprefix("File:")
            if not info:
                out[title] = None
                continue
            meta = info.get("extmetadata", {})
            val = lambda k: html.unescape(re.sub(r"<[^>]+>", "", meta.get(k, {}).get("value", ""))).strip()
            out[title] = {"url": info["url"], "page": info["descriptionurl"], "bytes": info["size"], "mime": info["mime"],
                          "licence": val("LicenseShortName"), "licence_url": val("LicenseUrl"),
                          "author": val("Artist") or val("Credit"), "attribution": val("Attribution")}
        print(f"  Commons: licences {min(i + 50, len(titles))}/{len(titles)}", flush=True)
        time.sleep(0.3)
    return out


def tidy_author(text):
    """Commons' author field often carries template text around the name. Remove only the generic noise;
    keep every name and 'vector graphics by …' credit (attribution licences require them)."""
    t = html.unescape(text or "")
    m = re.search(r"released into the public domain by its author,\s*([^.]+)\.", t)
    if m:
        t = m.group(1)
    t = re.sub(r"No machine-readable author provided\.\s*(.+?) assumed \(based on copyright claims\)\.?", r"\1", t)
    t = re.sub(r"This (W3C-\w+ )?vector image was created with [^.]*\.?", "", t)
    t = re.sub(r"\[\d+\]|</?ref[^>]*>|(?:public domain|false)+(?=\s|$)", "", t, flags=re.I)
    t = re.sub(r"\s+", " ", t).strip(" .;,")
    t = re.sub(r"^(.{4,}?)\1", r"\1", t)   # "Unknown authorUnknown author"
    if len(t) > 160:
        t = t[:157].rsplit(" ", 1)[0] + "…"
    return t or "Unknown author"


def vet(chosen, how, infos):
    """Keep SVG files under an accepted licence and size; everything else is listed with its reason."""
    flags, rejected = {}, {}
    for key, title in sorted(chosen.items()):
        info = infos.get(title)
        reason = (None if title.lower().endswith(".svg") else "not SVG") or \
                 (None if not NOT_A_FLAG.search(title) or IS_A_FLAG.search(title) else "coat of arms, seal or logo, not a flag") or \
                 (None if info else "no Commons file") or \
                 (None if info["mime"] == "image/svg+xml" else f"mime {info['mime']}") or \
                 (None if ACCEPTED_LICENCE.match(info["licence"] or "") else f"licence: {info['licence'] or 'unknown'}") or \
                 (None if info["bytes"] <= MAX_DOWNLOAD else f"{info['bytes']} bytes")
        if reason:
            rejected[key] = {"file": title, "reason": reason}
            continue
        flags[key] = {"title": title, "file": file_name(title), "url": info["url"].split("?")[0], "page": info["page"],
                      "how": how[key], "licence": info["licence"], "licence_url": info["licence_url"],
                      "author": tidy_author(info["author"]), "attribution": info["attribution"]}
    return flags, rejected


def file_name(title):
    return hashlib.sha1(title.encode()).hexdigest()[:16] + ".svg"


def lookup():
    """--lookup: ask Wikidata and Commons, vet, and write data/region-flags.json (needs a full build)."""
    if C.SAMPLE:
        sys.exit("The region flag lookup needs the full map data (not the sample).")
    regions = json.loads((C.BUILD / "regions.meta.json").read_text("utf-8"))
    cached = CACHE / "lookup.json"   # raw answers, so re-vetting doesn't ask Wikidata again
    if cached.exists() and "--cached" in sys.argv:
        raw = json.loads(cached.read_text("utf-8"))
        chosen, how, infos = raw["chosen"], raw["how"], raw["infos"]
    else:
        chosen, how = find_flags(regions)
        infos = None
    for key in [k for k, h in how.items() if h == "name" and not is_fallback_key(k)]:   # rule above, also for --cached
        chosen.pop(key, None)
        how.pop(key)
    for key in [k for k, h in how.items() if h == "ambiguous" and not is_fallback_key(k)]:
        how.pop(key)
    for key, file in read_overrides().items():
        if file:
            chosen[key], how[key] = file, "override"
        else:
            chosen.pop(key, None)
            how[key] = "blocked"
    if infos is None:
        infos = licence_info([t for t in chosen.values() if t.lower().endswith(".svg")])
        CACHE.mkdir(parents=True, exist_ok=True)
        cached.write_text(json.dumps({"chosen": chosen, "how": how, "infos": infos}, ensure_ascii=False), "utf-8")
    flags, rejected = vet(chosen, how, infos)
    # The archive stays named if it was made for exactly these files; the workflow checks it holds them all.
    old = json.loads(SPEC.read_text("utf-8")) if SPEC.exists() else {}
    same_files = {f["file"] for f in old.get("flags", {}).values()} >= {f["file"] for f in flags.values()}
    spec = {"_comment": SPEC_COMMENT, "fetched_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "archive": old.get("archive") if same_files else None, "flags": flags, "rejected": rejected,
            "unmatched": sorted(k for k in regions if "-" in k and k not in chosen and how.get(k) != "blocked"),
            "ambiguous": sorted(k for k, h in how.items() if h == "ambiguous")}
    write_spec(spec)
    print(f"region flags: {len(flags)} accepted, {len(rejected)} rejected, {len(spec['ambiguous'])} ambiguous names, "
          f"{len(spec['unmatched'])} without a flag in Wikidata. Next: run the \"Region flags\" workflow to download them.")


SPEC_COMMENT = ("Region flags chosen by pipeline/fetch_region_flags.py --lookup (DECISIONS D64): source page, author and "
                "licence of each. The files themselves are in one archive on our CDN (archive), downloaded from "
                "Wikimedia Commons by the 'Region flags' workflow.")


def write_spec(spec):
    SPEC.write_text(json.dumps(spec, indent=1, ensure_ascii=False, sort_keys=False) + "\n", "utf-8")


def download_and_pack():
    """--download: fetch every chosen file from Commons (slowly) and pack one reproducible archive.
    Runs in GitHub Actions: Wikimedia rate-limits shared cloud addresses like our build container's."""
    spec = json.loads(SPEC.read_text("utf-8"))
    files_dir = CACHE / "files"
    files_dir.mkdir(parents=True, exist_ok=True)
    todo = [f for f in spec["flags"].values() if not (files_dir / f["file"]).exists()]
    for i, f in enumerate(todo, 1):
        data = http_bytes(f["url"])
        if len(data) > MAX_DOWNLOAD:
            sys.exit(f"{f['title']}: {len(data)} bytes")
        (files_dir / f["file"]).write_bytes(data)
        if i % 100 == 0 or i == len(todo):
            print(f"  Commons: downloaded {i}/{len(todo)}", flush=True)
        time.sleep(1)   # Wikimedia asks bulk clients to go slowly
    names = sorted({f["file"] for f in spec["flags"].values()})
    tar_bytes = io.BytesIO()
    with tarfile.open(fileobj=tar_bytes, mode="w") as tar:
        for name in names:
            data = (files_dir / name).read_bytes()
            info = tarfile.TarInfo(name)
            info.size, info.mtime, info.mode = len(data), 0, 0o644
            tar.addfile(info, io.BytesIO(data))
    gz = io.BytesIO()
    with gzip.GzipFile(fileobj=gz, mode="wb", mtime=0) as g:
        g.write(tar_bytes.getvalue())
    digest = hashlib.sha256(gz.getvalue()).hexdigest()
    out = C.ROOT / "dist-fixtures" / f"region-flags-{digest[:10]}.tar.gz"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_bytes(gz.getvalue())
    print(f"archive: {out.relative_to(C.ROOT)} ({len(gz.getvalue()) / 1e6:.1f} MB, {len(names)} files)\nsha256: {digest}")
    return out, digest


def ensure_files():
    """Default: make sure every chosen file is in the cache, from our archive (checksum-verified)."""
    if not SPEC.exists():
        return print("region flags: none chosen yet (data/region-flags.json missing); regions show their country's flag")
    spec = json.loads(SPEC.read_text("utf-8"))
    archive = spec.get("archive")
    files_dir = CACHE / "files"
    marker = CACHE / "archive.sha256"
    if not archive:
        return print("region flags: not downloaded yet (no archive in data/region-flags.json); regions show their country's flag")
    if marker.exists() and marker.read_text().strip() == archive["sha256"]:
        return print(f"region flags: {len(spec['flags'])} ready (cached)")
    local = C.ROOT / "dist-fixtures" / archive["file"]
    if not local.exists():
        local.parent.mkdir(parents=True, exist_ok=True)
        local.write_bytes(http_bytes(f"https://data.regions.cc/fixtures/{archive['file']}"))
    if hashlib.sha256(local.read_bytes()).hexdigest() != archive["sha256"]:
        local.unlink()
        sys.exit(f"{archive['file']}: checksum does not match data/region-flags.json; deleted, run again")
    files_dir.mkdir(parents=True, exist_ok=True)
    with tarfile.open(local) as tar:
        tar.extractall(files_dir, filter="data")
    missing = [f["title"] for f in spec["flags"].values() if not (files_dir / f["file"]).exists()]
    if missing:
        sys.exit(f"{archive['file']} lacks {len(missing)} chosen flags (e.g. {missing[0]}); run the 'Region flags' workflow again")
    marker.write_text(archive["sha256"])
    print(f"region flags: {len(spec['flags'])} ready (from {archive['file']})")


def main():
    if "--lookup" in sys.argv:
        lookup()
    elif "--download" in sys.argv:
        download_and_pack()
    else:
        ensure_files()


if __name__ == "__main__":
    main()
