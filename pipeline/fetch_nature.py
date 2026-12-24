"""Nature places, step 1: take a snapshot of well-known nature places from Wikidata (DECISIONS D82, D86).

Writes data/nature/wikidata.csv, which is committed. Wikidata changes every minute and has no
releases, so the committed file is the pin: every build starts from it, and a refresh shows up
as a normal, reviewable change.

A place gets in by its type and by how many Wikimedia sites (mostly Wikipedia languages) have a page about it.
The snapshot reaches a little lower than the final list, so build_nature.py can top up countries
that would otherwise have very few places.

Run only to refresh the list (about 15 minutes; if it stops halfway, run it again and it continues):
    .venv/bin/python pipeline/fetch_nature.py
"""
import csv
import http.client
import io
import json
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

import config as C
from build_nature import LOOSE, read_overrides

ENDPOINT = "https://query.wikidata.org/sparql"
USER_AGENT = "nature-places-pipeline/1.0"
EARTH = "http://www.wikidata.org/entity/Q2"       # coordinates on the Moon and Mars exist too

# Our type -> (Wikidata class, fewest sites to be in the snapshot)
CLASSES = {
    "park": ("Q46169", 3),
    "mountain": ("Q8502", 6),
    "volcano": ("Q8072", 6),
    "waterfall": ("Q34038", 3),
    "lake": ("Q23397", 6),
    "glacier": ("Q35666", 6),
    "canyon": ("Q150784", 4),
    "fjord": ("Q45776", 6),
    "cave": ("Q35509", 6),
    "cliff": ("Q107679", 4),
    "geyser": ("Q83471", 4),
    "hotspring": ("Q177380", 6),
    "beach": ("Q40080", 8),
    "desert": ("Q8514", 8),
    "reserve": ("Q179049", 6),
    "monument": ("Q23790", 6),
    "cape": ("Q185113", 8),
    "rock": ("Q1404150", 5),
    "valley": ("Q39816", 8),
    "bay": ("Q39594", 15),
    "reef": ("Q11292", 6),
    "delta": ("Q43197", 8),
    "caldera": ("Q159954", 6),
    "protected": ("Q473972", 15),                 # everything else under official protection
}
# Names people may type. The first language that has a name also gives the shown name.
LANGUAGES = ["en", "mul", "de", "fr", "es", "it", "pt", "nl", "sv", "nb", "nn", "da", "fi", "is", "pl", "cs", "tr",
             "ru", "uk", "ja", "zh", "ko"]
BATCH = 200
PARTS = C.CACHE / "nature"                        # finished batches, deleted once the snapshot is written


def query(sparql, attempts=5):
    body = urllib.parse.urlencode({"query": sparql}).encode()
    for attempt in range(1, attempts + 1):
        try:
            req = urllib.request.Request(ENDPOINT, data=body, headers={"Accept": "text/csv", "User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=90) as r:
                answer = list(csv.DictReader(io.StringIO(r.read().decode("utf-8"))))
            # A query that runs out of time still answers "200 OK", with an error text cut into the last lines.
            if any(None in row or None in row.values() for row in answer[-50:]):
                raise TimeoutError("the answer was cut off")
            return answer
        except (urllib.error.URLError, TimeoutError, ConnectionError, http.client.HTTPException) as e:
            headers = getattr(e, "headers", None) or {}
            wait = int(headers.get("Retry-After") or 5 * attempt)
            print(f"  attempt {attempt} failed ({e}); waiting {wait}s", flush=True)
            time.sleep(wait)
    sys.exit("FAILED: Wikidata did not answer")


def members(cls, least):
    return query(f"""SELECT DISTINCT ?i ?n WHERE {{
      ?i wdt:P31/wdt:P279* wd:{cls}; wikibase:sitelinks ?n. FILTER(?n >= {least}) }}""")


def details(ids):
    """Best-ranked position, height in metres, countries, Wikidata types and names. Places that no longer exist are skipped."""
    values = " ".join(f"wd:{q}" for q in ids)
    langs = ",".join(f"'{x}'" for x in LANGUAGES)
    facts = query(f"""SELECT ?i (SAMPLE(?la) AS ?lat) (SAMPLE(?lo) AS ?lon) (MAX(?e) AS ?ele)
        (GROUP_CONCAT(DISTINCT ?k; separator=' ') AS ?countries) WHERE {{
      VALUES ?i {{ {values} }}
      ?i p:P625 ?s. ?s a wikibase:BestRank; psv:P625 ?g.
      ?g wikibase:geoLatitude ?la; wikibase:geoLongitude ?lo; wikibase:geoGlobe <{EARTH}>.
      FILTER NOT EXISTS {{ ?i wdt:P576 [] }}
      OPTIONAL {{ ?i wdt:P17/wdt:P297 ?k }}
      OPTIONAL {{ ?i p:P2044 ?h. ?h a wikibase:BestRank; psn:P2044/wikibase:quantityAmount ?e }}
    }} GROUP BY ?i""")
    types = query(f"SELECT DISTINCT ?i ?x WHERE {{ VALUES ?i {{ {values} }} ?i wdt:P31 ?x }}")
    names = query(f"""SELECT ?i (LANG(?l) AS ?lang) (STR(?l) AS ?name) WHERE {{
      VALUES ?i {{ {values} }} ?i rdfs:label ?l. FILTER(LANG(?l) IN ({langs})) }}""")
    return facts, types, names


def batch(ids):
    """details() of one batch, kept on disk so an interrupted run can continue."""
    part = PARTS / f"{ids[0]}-{ids[-1]}-{len(ids)}.json"
    if not part.exists():
        done = part.with_suffix(".part")
        done.write_text(json.dumps(details(ids), ensure_ascii=False), encoding="utf-8")
        done.replace(part)
    return json.loads(part.read_text("utf-8"))


def qid(uri):
    return uri.rsplit("/", 1)[1]


def rows(facts, types, labels, sites, kinds):
    names, filed = {}, {}
    for r in types:
        filed.setdefault(qid(r["i"]), set()).add(qid(r["x"]))
    for r in labels:
        names.setdefault(qid(r["i"]), {})[r["lang"]] = r["name"].replace("|", " ").strip()
    out = []
    for f in facts:
        q = qid(f["i"])
        known = list(dict.fromkeys(names.get(q, {})[x] for x in LANGUAGES if names.get(q, {}).get(x)))
        if known:
            out.append({"id": q, "sites": sites[q], "kinds": " ".join(kinds[q]), "lat": round(float(f["lat"]), 5),
                        "lon": round(float(f["lon"]), 5), "ele": round(float(f["ele"])) if f["ele"] else "",
                        "countries": " ".join(sorted(f["countries"].split())), "types": " ".join(sorted(filed.get(q, ()), key=lambda t: int(t[1:]))) if LOOSE & set(kinds[q]) else "",
                        "names": "|".join(known)})
    return out


def main():
    sites, kinds = {}, {}
    for kind, (cls, least) in CLASSES.items():
        found = members(cls, least)
        print(f"  {kind:10} {len(found):6}", flush=True)
        for r in found:
            q = qid(r["i"])
            sites[q] = int(r["n"])
            kinds.setdefault(q, []).append(kind)
    wanted = [q for q in read_overrides() if q not in sites]      # exceptions no class above brings in
    if wanted:
        for r in query("SELECT ?i ?n WHERE { VALUES ?i { %s } ?i wikibase:sitelinks ?n }" % " ".join(f"wd:{q}" for q in wanted)):
            sites[qid(r["i"])], kinds[qid(r["i"])] = int(r["n"]), []
    ids = sorted(sites, key=lambda q: int(q[1:]))
    PARTS.mkdir(parents=True, exist_ok=True)
    batches = [ids[i:i + BATCH] for i in range(0, len(ids), BATCH)]
    out = []
    for n, b in enumerate(batches, 1):         # one at a time: Wikidata slows down visitors who ask for more
        out += rows(*batch(b), sites, kinds)
        print(f"  details {n}/{len(batches)}", flush=True)
    out.sort(key=lambda r: int(r["id"][1:]))
    C.NATURE_SNAPSHOT.parent.mkdir(parents=True, exist_ok=True)
    with open(C.NATURE_SNAPSHOT, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(out[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(out)
    shutil.rmtree(PARTS)
    print(f"{len(out)} places -> {C.NATURE_SNAPSHOT.relative_to(C.ROOT)}")


if __name__ == "__main__":
    main()
