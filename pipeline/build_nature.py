"""Nature places, step 2: choose the places, give each a region, write the file the app loads (DECISIONS D82-D86).

Reads  data/nature/wikidata.csv      the snapshot (fetch_nature.py)
       data/nature-overrides.csv     exceptions, each with a reason
       regions.v<VERSION>.pmtiles    the *published* region shapes, so a place always agrees with the map
Writes two files, committed and shipped with the app:

  app/public/nature/v<VERSION>.json         for the map
    {"v": data version, "kinds": [...],
     "places": [[wikidata number, name, kind index, lat, lon, fame, height or 0, [region, ...]], ...]}
  app/public/nature/v<VERSION>.names.json   for search: other spellings, one string per place, same order
    {"v": data version, "names": ["other|names", ...]}

Most famous first. More than one region means the place is on a country border and the app asks
which side the user was on (D83); the first is the side the point itself is on.

Run after a refresh, or after a new map-data version is uploaded (about a minute):
    .venv/bin/python pipeline/build_nature.py
"""
import csv
import gzip
import json
import math
import sys
import urllib.request
from collections import Counter, defaultdict

import mapbox_vector_tile
import shapely
from pmtiles.reader import MmapSource, Reader
from shapely.geometry import Point, shape

import config as C
from textnorm import normalize

OUT = C.ROOT / "app" / "public" / "nature"
CDN = f"https://data.regions.cc/v{C.DATA_VERSION}"

# Kinds the app shows, in the order that settles a place with several types (Lake > park, Volcano > glacier).
KINDS = ["waterfall", "geyser", "hotspring", "lake", "canyon", "fjord", "cave", "volcano", "mountain", "cliff", "rock",
         "cape", "beach", "caldera", "delta", "reef", "glacier", "desert", "park", "valley", "bay", "monument",
         "reserve", "protected"]
# Wikidata files towns, seas and temples under these types too, so a place is only taken when none of its
# Wikidata types is in data/nature/not-nature.csv. (Real caves are often archaeological sites as well: that is fine.)
LOOSE = {"cave", "valley", "bay", "cape", "rock", "reef", "delta", "caldera", "beach", "desert", "reserve", "monument", "protected"}
ARCHAEOLOGICAL_SITE = "Q839954"
# Fewest Wikimedia sites to be in the list. Peaks and lakes are plentiful, so their bar is higher.
FAME = {"park": 3, "waterfall": 5, "geyser": 5, "canyon": 5, "cliff": 5, "fjord": 8, "hotspring": 8, "glacier": 10,
        "reserve": 10, "monument": 10, "mountain": 12, "volcano": 12, "cave": 12, "beach": 12, "desert": 12, "lake": 15,
        "cape": 12, "rock": 6, "valley": 12, "bay": 25, "reef": 8, "delta": 12, "caldera": 10, "protected": 15}
FAME_ANTARCTICA = 20      # hundreds of its glaciers and peaks have pages written by bots
TOP_UP = 10               # a country with fewer places than this gets its next best ones
# How far from a country a place may be and still count as (also) in it. Big things have one point for a wide area.
REACH_KM = {"park": 40, "lake": 150, "glacier": 15, "desert": 150, "fjord": 25, "reserve": 40, "beach": 5,
            "delta": 60, "reef": 100, "valley": 15, "bay": 60, "protected": 40}
REACH_POINT_KM = 3
SNAP_KM = 30              # a sea cliff, fjord or island park just off the coast snaps to the nearest region
OFFSHORE_KM = 400          # the middle of a sea-sized lake or a reef park: nearest region of each of its countries
ZOOM = 6
MAX_NAMES = 12


def source(name):
    """A published data file: from the local build if there is one, else from the CDN (cached)."""
    local = C.ROOT / "dist" / "data" / f"v{C.DATA_VERSION}" / name
    if local.exists():
        return local
    cached = C.PIPELINE / "cache" / "published" / name
    if not cached.exists():
        cached.parent.mkdir(parents=True, exist_ok=True)
        partial = cached.with_suffix(".part")
        request = urllib.request.Request(f"{CDN}/{name}", headers={"User-Agent": "Mozilla/5.0 (map data pipeline)"})
        with urllib.request.urlopen(request, timeout=120) as res:
            partial.write_bytes(res.read())
        partial.rename(cached)
    return cached


def region_index():
    """The region shapes as tile pieces in web-map units (0..1), with a spatial index."""
    reader = Reader(MmapSource(open(source(f"regions.v{C.DATA_VERSION}.pmtiles"), "rb")))
    pieces, owners = [], []
    n = 1 << ZOOM
    for x in range(n):
        for y in range(n):
            data = reader.get(ZOOM, x, y)
            if not data:
                continue
            for layer in mapbox_vector_tile.decode(gzip.decompress(data), default_options={"y_coord_down": True}).values():
                k = 1 / n / layer["extent"]
                for f in layer["features"]:
                    if "Polygon" in f["geometry"]["type"] and "id" in f["properties"]:
                        g = shapely.make_valid(shape(f["geometry"]))
                        pieces.append(shapely.transform(g, lambda p: p * k + [x / n, y / n]))
                        owners.append(f["properties"]["id"])
    return shapely.STRtree(pieces), pieces, owners


def unit(lon, lat):
    s = math.sin(math.radians(max(-85.0, min(85.0, lat))))
    return (lon + 180) / 360, 0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)


def nearby(index, lon, lat, km):
    """{region: distance in km}, for regions within `km`."""
    tree, pieces, owners = index
    p = Point(unit(lon, lat))
    per_unit = 40075 * math.cos(math.radians(max(-85.0, min(85.0, lat))))
    out = {}
    for i in tree.query(p, predicate="dwithin", distance=km / per_unit):
        d = p.distance(pieces[i]) * per_unit
        if d < out.get(owners[i], 1e9):
            out[owners[i]] = d
    return out


def disputed(cc):
    return cc.startswith("X") and cc != "XK"


def sides(place, index, regions):
    """The region(s) a place can count for: one per country it lies in, nearest region of each."""
    wide = place["kind"] in REACH_KM              # a lake or park covers an area, a summit is one point
    limit = REACH_KM.get(place["kind"], REACH_POINT_KM)
    claimed = {cc for cc in place["countries"] if not disputed(cc)}
    find = lambda km: sorted(nearby(index, place["lon"], place["lat"], km).items(), key=lambda x: (x[1], x[0]))
    found = find(max(limit, SNAP_KM))
    if not found and wide:
        limit = OFFSHORE_KM
        found = [x for x in find(limit) if regions[x[0]]["cc"] in claimed]
    if not found:
        return []
    home = found[0][0]
    best = {}
    if disputed(regions[home]["cc"]):             # disputed land is its own territory (D8)
        if not wide:
            return [home]
        best[regions[home]["cc"]] = home
    for rid, km in found:
        cc = regions[rid]["cc"]
        if cc in claimed and km <= limit:
            best.setdefault(cc, rid)
    return list(best.values()) or [home]


def read_snapshot():
    with open(C.NATURE_SNAPSHOT, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            kinds = r["kinds"].split()
            yield {"id": r["id"], "sites": int(r["sites"]), "kinds": kinds, "kind": next((k for k in KINDS if k in kinds), None),
                   "lat": float(r["lat"]), "lon": float(r["lon"]), "ele": max(0, int(r["ele"])) if r["ele"] else 0,
                   "types": set(r["types"].split()), "countries": r["countries"].split(), "names": r["names"].split("|")}


def read_not_nature():
    with open(C.NATURE_SNAPSHOT.with_name("not-nature.csv"), encoding="utf-8", newline="") as f:
        return {r["type"] for r in csv.DictReader(line for line in f if not line.startswith("#"))}


def is_nature(place, not_nature):
    if place["kind"] not in LOOSE:
        return True
    bad = place["types"] & not_nature
    return not (bad - {ARCHAEOLOGICAL_SITE} if place["kind"] == "cave" else bad)


def read_overrides():
    """{id: {action: value}}"""
    out = defaultdict(dict)
    with open(C.NATURE_OVERRIDES, encoding="utf-8", newline="") as f:
        for r in csv.DictReader(line for line in f if not line.startswith("#")):
            if not r["reason"].strip():
                sys.exit(f"nature-overrides.csv: {r['id']} has no reason")
            out[r["id"]][r["action"]] = r["value"]
    return out


def choose(places, regions):
    """Everything famous enough, then the next best ones for countries that would have too few."""
    famous = lambda p: any(p["sites"] >= FAME[k] for k in p["kinds"])
    chosen, spare = [], defaultdict(list)
    for p in places:
        antarctic = p["regions"][0].split("-")[0] == "AQ"
        if p.get("keep") or (p["sites"] >= FAME_ANTARCTICA if antarctic else famous(p)):
            chosen.append(p)
        elif not antarctic:
            for rid in p["regions"]:
                spare[regions[rid]["cc"]].append(p)
    count = Counter(cc for p in chosen for cc in {regions[r]["cc"] for r in p["regions"]})
    ids = {p["id"] for p in chosen}
    for cc in sorted(spare):
        for p in spare[cc]:
            if count[cc] >= TOP_UP:
                break
            count[cc] += 1
            if p["id"] not in ids:
                ids.add(p["id"])
                chosen.append(p)
    return chosen, count


def other_names(names):
    """Other spellings worth searching for: each different once accents and case are ignored."""
    seen, out = {normalize(names[0])}, []
    for n in names[1:]:
        if normalize(n) not in seen:
            seen.add(normalize(n))
            out.append(n)
    return out[:MAX_NAMES]


def write(name, head, key, rows):
    """JSON with one row per line, so a refresh of the list is readable in review."""
    dump = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(dump(head)[:-1] + f',"{key}":[\n' + ",\n".join(map(dump, rows)) + "\n]}\n", encoding="utf-8")


def main():
    regions = json.loads(source(f"regions.v{C.DATA_VERSION}.json").read_text("utf-8"))
    countries = json.loads(source(f"countries.v{C.DATA_VERSION}.json").read_text("utf-8"))
    overrides, not_nature = read_overrides(), read_not_nature()
    index = region_index()
    places, nowhere = [], []
    for p in read_snapshot():
        o = overrides.pop(p["id"], {})
        if "drop" in o or not (o or is_nature(p, not_nature)):
            continue
        p["keep"] = "keep" in o
        p["kind"] = o.get("kind", p["kind"])
        if p["kind"] is None:
            sys.exit(f"nature-overrides.csv: {p['id']} needs a kind")
        if "name" in o:
            p["names"].insert(0, o["name"])
        p["regions"] = o["regions"].split() if "regions" in o else sides(p, index, regions)
        (places if p["regions"] else nowhere).append(p)
    if overrides:
        sys.exit(f"nature-overrides.csv: not in the snapshot: {', '.join(overrides)}")
    places.sort(key=lambda p: (-p["sites"], int(p["id"][1:])))
    chosen, count = choose(places, regions)
    chosen.sort(key=lambda p: (-p["sites"], int(p["id"][1:])))
    write(f"v{C.DATA_VERSION}.json", {"v": C.DATA_VERSION, "kinds": KINDS}, "places", [
        [int(p["id"][1:]), p["names"][0], KINDS.index(p["kind"]), round(p["lat"], 4), round(p["lon"], 4), p["sites"],
         p["ele"] if p["kind"] in ("mountain", "volcano") else 0, p["regions"]] for p in chosen])
    write(f"v{C.DATA_VERSION}.names.json", {"v": C.DATA_VERSION}, "names", ["|".join(other_names(p["names"])) for p in chosen])
    report = {"places": len(chosen), "kinds": dict(Counter(p["kind"] for p in chosen).most_common()),
              "on_a_border": sum(len(p["regions"]) > 1 for p in chosen), "not_near_land": len(nowhere),
              "regions_with_a_place": len({r for p in chosen for r in p["regions"]}),
              "countries": dict(count.most_common()),
              "un_members_under_5": sorted(c["name"] for cc, c in countries.items() if c["un"] and count[cc] < 5),
              "kb_compressed": {f.name: len(gzip.compress(f.read_bytes())) // 1000 for f in sorted(OUT.glob(f"v{C.DATA_VERSION}*"))}}
    C.BUILD.mkdir(parents=True, exist_ok=True)
    (C.BUILD / "nature.report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False))
    print(json.dumps(report, ensure_ascii=False))


if __name__ == "__main__":
    main()
