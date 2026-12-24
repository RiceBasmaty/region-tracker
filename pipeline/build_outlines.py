"""Country outlines for the Stats > Country page: one small JSON file per country (DECISIONS D80).

Reads the *published* regions tiles (regions.v<VERSION>.pmtiles), so the shapes always match the
live map and no 5 GB Overture build is needed. Writes app/public/outlines/v<VERSION>/<CC>.json,
which is committed and shipped with the app:

  {"center": [lon, lat], "unit": m, "origin": [x, y],   how to place a city (shared/outlines.ts)
   "frame": [x, y, w, h],                               what to show first (far-off islands left out)
   "satellite": [x, y, w, h] or null,                   what satellite/v<VERSION>/<CC>.webp shows; null: too small
   "rest": svg path or null,                            land that belongs to no region (north-east Greenland)
   "regions": {"NO-03": {"d": svg path, "box": [x, y, w, h], "near": [neighbour ids],
                         "mark": svg path in a 60x40 box}}}

"mark" is the outline shown in place of a flag for regions without one.

Run after a new map-data version is built or uploaded:
    .venv/bin/python pipeline/build_outlines.py            all countries, a few minutes
    .venv/bin/python pipeline/build_outlines.py NO SE      only these
"""
import gzip
import json
import math
import sys
import urllib.request
from collections import defaultdict
from functools import lru_cache
from multiprocessing import Pool

import mapbox_vector_tile
import numpy as np
import shapely
from pmtiles.reader import MmapSource, Reader
from shapely.geometry import box, shape

import config as C

OUT = C.ROOT / "app" / "public" / "outlines" / f"v{C.DATA_VERSION}"
CDN = f"https://data.regions.cc/v{C.DATA_VERSION}"
GRID = 1 << 22            # world width in units; every zoom's tile grid divides it exactly
FRAME = 1000              # longest side of the first view, in file units
TOLERANCE = 0.9           # simplification, in file units (about half a pixel on a laptop)
MIN_IN_REGIONS = 0.7       # regions cover less of the land than this: draw the rest too (Greenland, Seychelles).
                          # Smaller gaps are lakes counted in the country's area (Malawi), not land.
PICTURE_MARGIN = 300      # file units around the first view that the satellite picture may still cover
MIN_PICTURED = 60_000     # metres; a smaller country is only a few blurred dots in 500 m imagery
MARK = (60, 40)           # the flag frame is 3:2
MARK_PAD = 5
EARTH = 6371008.8
SHARP = json.loads((C.ROOT / "data" / "satellite-tiles.json").read_text("utf-8"))["countries"]   # these have finer imagery (D87)
FAR_AWAY = 0.6            # land further from the main land than this share of its size...
MAX_LEFT_OUT = 0.05       # ...is left out of the first view, if it's under 5% of the area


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
        with urllib.request.urlopen(request) as res:
            partial.write_bytes(res.read())
        partial.rename(cached)
    return cached


@lru_cache(maxsize=2)
def reader(layer):
    return Reader(MmapSource(open(source(f"{layer}.v{C.DATA_VERSION}.pmtiles"), "rb")))


@lru_cache(maxsize=2)
def meta(layer):
    return json.loads(source(f"{layer}.v{C.DATA_VERSION}.json").read_text("utf-8"))


def region_meta():
    return meta("regions")


@lru_cache(maxsize=96)
def tile(source_layer, z, x, y):
    """[(id, country, polygon in world units)] of one tile, cut at the tile's edge."""
    data = reader(source_layer).get(z, x, y)
    if not data:
        return []
    layer = mapbox_vector_tile.decode(gzip.decompress(data), default_options={"y_coord_down": True}).get(source_layer)
    if not layer:
        return []
    size = GRID >> z
    k = size / layer["extent"]
    # One tile unit of overlap, so the pieces of a region join without hairline gaps.
    window = box(x * size - k, y * size - k, (x + 1) * size + k, (y + 1) * size + k)
    out = []
    for f in layer["features"]:
        g = shapely.transform(shape(f["geometry"]), lambda p: p * k + [x * size, y * size])
        g = shapely.intersection(shapely.make_valid(g), window)
        if not g.is_empty:
            out.append((f["properties"]["id"], f["properties"].get("cc") or f["properties"]["id"], g))
    return out


def world_xy(lon, lat):
    s = math.sin(math.radians(max(-85.0511, min(85.0511, lat))))
    return (lon + 180) / 360 * GRID, (0.5 - math.log((1 + s) / (1 - s)) / (4 * math.pi)) * GRID


def lonlat(p):
    return np.column_stack([p[:, 0] / GRID * 360 - 180,
                            np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * p[:, 1] / GRID))))])


def project(lonlats, center):
    """Lambert azimuthal equal-area on a sphere, metres, y down. The same formula as shared/outlines.ts."""
    lam, phi = np.radians(lonlats[:, 0] - center[0]), np.radians(lonlats[:, 1])
    phi0 = math.radians(center[1])
    cosc = math.sin(phi0) * np.sin(phi) + math.cos(phi0) * np.cos(phi) * np.cos(lam)
    k = EARTH * np.sqrt(2 / np.maximum(1e-9, 1 + cosc))
    return np.column_stack([k * np.cos(phi) * np.sin(lam),
                            -k * (math.cos(phi0) * np.sin(phi) - math.sin(phi0) * np.cos(phi) * np.cos(lam))])


def polygons(g):
    return [p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > 0] if g.geom_type != "Polygon" else [g]


def read_shapes(bbox, detail, wanted, layer):
    """Region shapes inside a [west, south, east, north] box, about `detail` units across."""
    x0, y0 = world_xy(bbox[0], bbox[3])
    x1, y1 = world_xy(bbox[2], bbox[1])
    # Zoomed-out tiles have 1024 units a side, the last zoom 4096.
    z = max(0, min(reader(layer).header()["max_zoom"], math.ceil(math.log2(detail * GRID / max(x1 - x0, y1 - y0, 1) / 1024))))
    size, last = GRID >> z, (1 << z) - 1
    pieces = defaultdict(list)
    for x in range(int(x0 // size), min(last, int(x1 // size)) + 1):
        for y in range(int(y0 // size), min(last, int(y1 // size)) + 1):
            for rid, cc, g in tile(layer, z, x, y):
                if wanted(rid, cc):
                    pieces[rid].extend(polygons(g))
    return {rid: shapely.union_all(p) for rid, p in pieces.items()}


def halves(ids, layer):
    """Bounding boxes to read: one, or one on each side of the 180th meridian."""
    boxes = [meta(layer)[i]["bbox"] for i in ids]
    lat = (min(b[1] for b in boxes), max(b[3] for b in boxes))
    crossing = any(b[2] - b[0] > 300 for b in boxes)
    if not crossing:
        return [[min(b[0] for b in boxes), lat[0], max(b[2] for b in boxes), lat[1]]]
    return None


def country_shapes(cc, ids, detail, layer="regions"):
    wanted = lambda rid, c: c == cc and rid in ids
    whole = halves(ids, layer)
    if whole and whole[0][2] - whole[0][0] <= 180:
        return read_shapes(whole[0], detail, wanted, layer)
    # Crosses the 180th meridian: find the land from the zoomed-out tiles, then move the western
    # part one world to the east so the country is in one piece.
    rough = read_shapes([-180, -85, 180, 85], 2048, wanted, layer)
    xs = np.concatenate([shapely.get_coordinates(g) for g in rough.values()])
    lon = lonlat(xs)
    east, west = lon[lon[:, 0] >= 0], lon[lon[:, 0] < 0]
    span = (360 + (west[:, 0].max() if len(west) else -180)) - (east[:, 0].min() if len(east) else 180)
    if span > 300:                       # all around the globe (Antarctica): nothing to move
        return read_shapes([-180, -85, 180, 85], detail, wanted, layer)
    parts = defaultdict(list)
    for side, shift in ((east, 0), (west, GRID)):
        if not len(side):
            continue
        b = [max(-180, side[:, 0].min() - .2), side[:, 1].min() - .2, min(180, side[:, 0].max() + .2), side[:, 1].max() + .2]
        for rid, g in read_shapes(b, detail, wanted, layer).items():
            parts[rid].append(shapely.transform(g, lambda p: p + [shift, 0]) if shift else g)
    # A hair of overlap at the meridian itself.
    seam = box(GRID - 2, 0, GRID + 2, GRID)
    out = {}
    for rid, gs in parts.items():
        g = shapely.union_all(gs)
        if len(gs) == 2:
            strip = shapely.intersection(g, seam)
            g = shapely.union_all([g, *(shapely.transform(strip, lambda p, dx=dx: p + [dx, 0]) for dx in (-3, 3))])
        # The source draws a thread of "land" along the meridian itself (Fiji): drop anything that thin there.
        around = box(GRID - 600, 0, GRID + 600, GRID)
        g = shapely.union_all([shapely.difference(g, around), shapely.intersection(g.buffer(-40).buffer(41), around)])
        out[rid] = g
    return out


def to_plane(g, center):
    # Long straight borders (49th parallel) become gentle curves: add points before projecting.
    dense = shapely.segmentize(g, GRID / 360)
    return shapely.make_valid(shapely.transform(dense, lambda p: project(lonlat(p), center)))


def center_of(shapes):
    """The middle of the land, in degrees. Big pieces count, scattered islands hardly do."""
    pts = [(p.centroid, p.area) for g in shapes.values() for p in polygons(g)]
    total = sum(a for _, a in pts)
    x, y = sum(c.x * a for c, a in pts) / total, sum(c.y * a for c, a in pts) / total
    lon, lat = lonlat(np.array([[x, y]]))[0]
    return [round(float((lon + 180) % 360 - 180), 2), round(float(lat), 2)]


def main_land(shapes):
    """Bounds of the land to show first: the largest piece and everything reasonably near it."""
    parts = sorted((p for g in shapes.values() for p in polygons(g)), key=lambda p: -p.area)
    total = sum(p.area for p in parts)
    near, rest = box(*parts[0].bounds), parts[1:]
    while True:
        b = near.bounds
        reach = FAR_AWAY * max(b[2] - b[0], b[3] - b[1])
        hits = [p for p in rest if near.distance(p) <= reach]
        # Large land is never left out, however far (Alaska).
        if not hits and sum(p.area for p in rest) > MAX_LEFT_OUT * total:
            hits = [rest[0]]
        if not hits:
            return near.bounds
        near = box(*shapely.union_all([near, *hits]).bounds)
        taken = {id(p) for p in hits}
        rest = [p for p in rest if id(p) not in taken]


def path(g, decimals=0):
    """SVG path with relative steps, the shortest form."""
    def num(v):
        s = f"{v / 10 ** decimals:.{decimals}f}" if decimals else str(int(v))
        if "." in s:
            s = s.rstrip("0").rstrip(".")
        return s.replace("-0.", "-.").removeprefix("0") if s.startswith(("0.", "-0.")) else s

    out = []
    for p in polygons(g):
        for ring in (p.exterior, *p.interiors):
            pts = np.rint(np.asarray(ring.coords)[:, :2] * 10 ** decimals).astype(int)
            pts = pts[np.r_[True, np.any(np.diff(pts, axis=0) != 0, axis=1)]][:-1]
            if len(pts) < 3:
                continue
            steps = "".join(f"{sep if dx >= 0 else ''}{num(dx)}{' ' if dy >= 0 else ''}{num(dy)}"
                            for (dx, dy), sep in zip(np.diff(pts, axis=0), ["", *[" "] * len(pts)]))
            out.append(f"M{num(pts[0][0])} {num(pts[0][1])}l{steps}z")
    return "".join(out)


def mark(cc, rid):
    """The region alone in a 60x40 box, from tiles detailed enough for its own size."""
    g = country_shapes(cc, {rid}, 500).get(rid)
    if g is None or g.is_empty:
        return None
    if cc == "AQ":
        g = polar(g)
    else:
        g = to_plane(g, center_of({rid: g}))
    parts = sorted(polygons(g), key=lambda p: -p.area)
    # Specks and far-off islets would shrink the shape people recognise.
    b0 = box(*parts[0].bounds)
    size = max(b0.bounds[2] - b0.bounds[0], b0.bounds[3] - b0.bounds[1])
    parts = [p for p in parts if p.area > 0.004 * parts[0].area and (p.area > 0.1 * parts[0].area or p.distance(b0) < 0.4 * size)]
    x0, y0, x1, y1 = shapely.total_bounds(parts)
    if sum(p.area for p in parts) < 0.03 * (x1 - x0) * (y1 - y0):     # scattered atolls: too small to see together
        parts = parts[:1]
        x0, y0, x1, y1 = parts[0].bounds
    k = min((MARK[0] - 2 * MARK_PAD) / (x1 - x0), (MARK[1] - 2 * MARK_PAD) / (y1 - y0))
    shift = np.array([MARK[0] / 2 - (x0 + x1) / 2 * k, MARK[1] / 2 - (y0 + y1) / 2 * k])
    small = shapely.simplify(shapely.transform(shapely.union_all(parts), lambda p: p * k + shift), 0.25)
    return path(small, 1)


def polar(g):
    """Antarctica: the map data stops at 85° south, so the pole itself is filled in."""
    flat = shapely.transform(shapely.segmentize(g, GRID / 360), lambda p: project(lonlat(p), [0, -90]))
    cap = shapely.transform(box(0, 0, 1, 1).centroid, lambda p: p * 0).buffer(600_000)
    joined = shapely.union_all([shapely.make_valid(flat).buffer(2000), cap])
    return shapely.union_all([shapely.Polygon(p.exterior) for p in polygons(joined)])


def build(cc):
    ids = {i for i, r in region_meta().items() if r["cc"] == cc}
    shapes = country_shapes(cc, ids, 2600)
    for rid in ids - set(shapes):        # islets too small for the country's own zoom
        shapes.update(country_shapes(cc, {rid}, 500))
    if not shapes:
        return cc, None, sorted(ids)
    if cc == "AQ":
        center, flat = [0, -90], {rid: polar(g) for rid, g in shapes.items()}
    else:
        center = center_of(shapes)
        flat = {rid: to_plane(g, center) for rid, g in shapes.items()}
    rest = None
    if sum(region_meta()[i]["area"] for i in ids) < MIN_IN_REGIONS * meta("countries")[cc]["area"]:
        whole = country_shapes(cc, {cc}, 2600, "countries").get(cc)
        if whole is not None:      # under the regions, a little too large, so no gap shows between them
            rest = to_plane(whole, center)
    x0, y0, x1, y1 = main_land({**flat, "": rest} if rest is not None else flat)
    unit = max(x1 - x0, y1 - y0) / FRAME
    names = sorted(flat)
    grid = [shapely.transform(flat[i], lambda p: (p - [x0, y0]) / unit) for i in names]
    near = {i: [names[k] for k in np.flatnonzero(shapely.dwithin(grid[n], np.array(grid, dtype=object), 1.0)) if k != n]
            for n, i in enumerate(names)}
    simple = shapely.coverage_simplify(np.array(grid, dtype=object), TOLERANCE)   # shared borders stay shared
    regions = {}
    for n, i in enumerate(names):
        d = path(simple[n]) or path(shapely.box(*(np.array(grid[n].bounds) + [-1, -1, 1, 1])))   # never lose a tiny region
        b = grid[n].bounds
        regions[i] = {"d": d, "box": [round(b[0]), round(b[1]), max(1, round(b[2] - b[0])), max(1, round(b[3] - b[1]))],
                      "near": near[i], "mark": mark(cc, i)}
    # The part the satellite picture covers (build_satellite.py): the whole drawing, but not far beyond the first view.
    boxes = np.array([g.bounds for g in grid] + ([[0, 0, (x1 - x0) / unit, (y1 - y0) / unit]] if rest is not None else []))
    west, north = np.maximum(boxes[:, :2].min(axis=0), -PICTURE_MARGIN).round().astype(int)
    east, south = np.minimum(boxes[:, 2:].max(axis=0), FRAME + PICTURE_MARGIN).round().astype(int)
    picture = [int(v) for v in (west, north, east - west, south - north)] if unit * FRAME >= MIN_PICTURED or cc in SHARP else None
    data = {"center": center, "unit": round(unit, 3), "origin": [round(x0), round(y0)],
            "frame": [0, 0, round((x1 - x0) / unit), round((y1 - y0) / unit)], "satellite": picture,
            "rest": path(shapely.simplify(shapely.transform(rest, lambda p: (p - [x0, y0]) / unit), TOLERANCE)) if rest is not None else None,
            "regions": regions}
    OUT.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    (OUT / f"{cc}.json").write_text(text, "utf-8")
    return cc, len(text), sorted(ids - set(names))


def main():
    everyone = sorted({r["cc"] for r in region_meta().values()})
    chosen = sys.argv[1:] or everyone
    if unknown := set(chosen) - set(everyone):
        sys.exit(f"Not in the map data: {', '.join(sorted(unknown))}")
    for layer in ("regions", "countries"):       # download once, before the workers start
        source(f"{layer}.v{C.DATA_VERSION}.pmtiles")
        source(f"{layer}.v{C.DATA_VERSION}.json")
    sizes, lost = {}, []
    with Pool() as pool:
        for cc, size, missing in pool.imap_unordered(build, chosen):
            sizes[cc] = size or 0
            lost += missing
    largest = sorted(sizes.items(), key=lambda s: -s[1])[:5]
    print(f"{len(sizes)} countries, {sum(sizes.values()) / 1e6:.1f} MB; largest: " + ", ".join(f"{c} {s / 1000:.0f} KB" for c, s in largest))
    if lost:
        sys.exit(f"No shape for: {', '.join(sorted(lost))}")


if __name__ == "__main__":
    main()
