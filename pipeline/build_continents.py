"""Continent maps for the Stats and Places pages: one small JSON file per continent (DECISIONS D96, D103).

Reads the *published* regions tiles, like build_outlines.py, so the shapes always match the live map.
Writes app/public/continents/v<VERSION>/<slug>.json, which is committed and shipped with the app:

  {"land": {"NO": svg path of the country}, "regions": {"NO-03": svg path}, "tiny": ["NO-03"]}

in a SIZE x SIZE box around the continent. Land may reach past the box; the card it is drawn on cuts it
off. Regions and countries share their simplified borders. A region too small to see becomes a small
diamond, and the "tiny" ones are drawn a little heavier by the app, so a visited one always shows. Antarctica has no countries, so it has no map here.

Run after a new map-data version is built or uploaded:
    .venv/bin/python pipeline/build_continents.py            under a minute
"""
import json
import math
import re
from collections import defaultdict

import numpy as np
import shapely

import config as C
from build_outlines import EARTH, GRID, MIN_IN_REGIONS, lonlat, meta, path, polygons, project, region_meta, tile
from published import source

OUT = C.ROOT / "app" / "public" / "continents" / f"v{C.DATA_VERSION}"
SIZE = 1000               # file units: about three per pixel on a phone's card
TOLERANCE = 1.6           # simplification, in file units
SMALLEST = 5              # half the height of the diamond that stands for a tiny region
TINY = 90                 # square units, about two pixels across: the border lines would hide a region this small
SPECK = 2                 # smaller islands than this many square units aren't drawn
JOIN = 1.5                # gaps between regions narrower than twice this are closed
BLEED = 600               # land this far outside the box is kept: tall and wide panels show some of it
FAR = math.radians(105)   # land further round the globe than this can't be drawn here
ZOOM = 4                  # tiles with 2.4 km per unit, finer than the drawing's 9-17 km

# Middle of the map [lon, lat], and kilometres from there to the edge of the box.
VIEWS = {
    "europe": ([5, 50], 2650), "asia": ([97, 29], 5250), "africa": ([17, 2], 4250),
    "north-america": ([-93, 46], 4300), "south-america": ([-60, -21], 3950), "oceania": ([152, -24], 3500),
}


def continents():
    """{slug: country codes}, from the app's own list (shared/continents.ts)."""
    text = (C.ROOT / "shared" / "continents.ts").read_text("utf-8")
    found = re.findall(r"slug: '([\w-]+)', name: '[^']+',\s*un: (?:codes\('([^']*)'\)|\[\]),\s*(?:un: [^\n]*\n\s*)?other: codes\('([^']*)'\)", text)
    lists = {slug: set(f"{un} {other}".split()) for slug, un, other in found}
    if missing := set(VIEWS) - set(lists):
        raise SystemExit(f"Not found in shared/continents.ts: {missing}")
    return lists


def world_shapes(layer, wanted=lambda i: True):
    """{id: shape in world units} of a layer of tiles, detailed enough for a map of a continent."""
    pieces = defaultdict(list)
    for x in range(1 << ZOOM):
        for y in range(1 << ZOOM):
            for rid, _, g in tile(layer, ZOOM, x, y):
                if wanted(rid):
                    pieces[rid].extend(polygons(g))
    return {rid: shapely.union_all(p) for rid, p in pieces.items()}


def in_reach(g, center):
    """Without the pieces that lie around the back of the globe."""
    lam0, phi0 = math.radians(center[0]), math.radians(center[1])
    kept = []
    for p in polygons(g):
        ll = np.radians(lonlat(shapely.get_coordinates(p)))
        cos = math.sin(phi0) * np.sin(ll[:, 1]) + math.cos(phi0) * np.cos(ll[:, 1]) * np.cos(ll[:, 0] - lam0)
        if cos.min() > math.cos(FAR):
            kept.append(p)
    return shapely.union_all(kept)


def one_piece(shapes):
    """The regions of a country as one shape: hairline gaps between them closed, specks left out."""
    joined = shapely.union_all(shapes).buffer(JOIN, join_style="mitre").buffer(-JOIN, join_style="mitre")
    return shapely.union_all([shapely.simplify(p, 0.5) for p in polygons(joined) if p.area >= SPECK])


def draw(slug, countries, shapes, wholes, labels):
    center, reach = VIEWS[slug]
    edge = 2 * EARTH * math.sin(reach * 1000 / EARTH / 2)          # the same distance on the flat map
    k = SIZE / 2 / edge
    flat = lambda lonlats: project(lonlats, center) * k + SIZE / 2

    def on_map(g):
        # Long straight borders become gentle curves: add points before projecting.
        g = shapely.make_valid(shapely.transform(shapely.segmentize(g, GRID / 360), lambda p: flat(lonlat(p))))
        return shapely.union_all(polygons(g))

    window = shapely.box(-BLEED, -BLEED, SIZE + BLEED, SIZE + BLEED)
    ids, drawn = [], []
    for rid, meta in sorted(region_meta().items()):
        if meta["cc"] not in countries or rid not in shapes:
            continue
        g = in_reach(shapes[rid], center)
        if g.is_empty:
            continue
        ids.append(rid)
        drawn.append(on_map(g))
    simple = shapely.coverage_simplify(np.array(drawn, dtype=object), TOLERANCE)     # shared borders stay shared
    regions, tiny, land = {}, set(), defaultdict(list)
    for rid, g in zip(ids, simple):
        g = shapely.union_all(polygons(shapely.intersection(shapely.make_valid(g), window)))
        land[region_meta()[rid]["cc"]].append(g)
        if g.area < TINY:
            tiny.add(rid)
        regions[rid] = path(shapely.union_all([p for p in polygons(g) if p.area >= SPECK]))
    for rid, meta in region_meta().items():
        if meta["cc"] not in countries or regions.get(rid):
            continue
        tiny.add(rid)
        x, y = np.rint(flat(np.array([labels[rid]], dtype=float))[0]).astype(int)
        if window.contains(shapely.Point(x, y)):
            regions[rid] = f"M{x} {y - SMALLEST}l{SMALLEST} {SMALLEST}-{SMALLEST} {SMALLEST}-{SMALLEST}-{SMALLEST}z"
    for cc in countries & set(wholes):
        land[cc].append(shapely.intersection(shapely.simplify(on_map(in_reach(wholes[cc], center)), TOLERANCE), window))
    regions = {rid: d for rid, d in sorted(regions.items()) if d}
    whole = {cc: d for cc, gs in sorted(land.items()) if (d := path(one_piece(gs)))}
    return {"land": whole, "regions": regions, "tiny": sorted(tiny & set(regions))}


def main():
    for name in ("regions", "countries"):
        source(f"{name}.v{C.DATA_VERSION}.json")
    source(f"regions.v{C.DATA_VERSION}.pmtiles")
    source(f"countries.v{C.DATA_VERSION}.pmtiles")
    lists, shapes = continents(), world_shapes("regions")
    # Land that belongs to no region (north-east Greenland): there the country's own shape is drawn.
    covered = defaultdict(float)
    for r in region_meta().values():
        covered[r["cc"]] += r["area"]
    gaps = {cc for cc, m in meta("countries").items() if covered[cc] < MIN_IN_REGIONS * m["area"]}
    wholes = world_shapes("countries", gaps.__contains__)
    labels = {rid: r["label"] for rid, r in region_meta().items()}
    OUT.mkdir(parents=True, exist_ok=True)
    for slug in VIEWS:
        data = draw(slug, lists[slug], shapes, wholes, labels)
        text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
        (OUT / f"{slug}.json").write_text(text, "utf-8")
        all_ids = {rid for rid, r in region_meta().items() if r["cc"] in lists[slug]}
        off = sorted(all_ids - set(data["regions"]))
        print(f"{slug}: {len(data['regions'])} regions, {len(text) / 1000:.0f} KB, {len(data['land'])} countries and territories; off the map: {' '.join(off) or 'none'}")


if __name__ == "__main__":
    main()
