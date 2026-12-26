"""Sharp satellite tiles of one country, for zooming in on the Stats > Country page (DECISIONS D87).

Reads ESA's WorldCover Sentinel-2 composites (cloud-free, 10 m a pixel, CC BY 4.0) straight from their
public bucket and writes dist-fixtures/satellite-<CC>-<hash>.pmtiles: ordinary web-map tiles (Web
Mercator, 512 px AVIF), only where the country has land. Neighbours and open sea are transparent; fjords,
straits and a strip along the coast stay, so the shoreline is the photographed one, not a drawn one.

    .venv/bin/python pipeline/build_satellite_tiles.py LU        a small country: a minute

Large countries read many gigabytes, so .github/workflows/satellite-tiles.yml runs this on GitHub for
the countries in data/satellite-build.json and uploads the result to the CDN. After that, put the line
it prints into data/satellite-tiles.json and run build_satellite.py for those countries, which redraws
their still picture from the same imagery.
"""
import hashlib
import io
import json
import math
import os
import re
import sqlite3
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from functools import lru_cache
from multiprocessing import Pool

import numpy as np
import shapely
from PIL import Image
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

import config as C
from build_outlines import GRID, OUT as OUTLINES, country_shapes, lonlat, read_shapes

os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY="6", GDAL_HTTP_RETRY_DELAY="2",
                  GDAL_HTTP_MERGE_CONSECUTIVE_RANGES="YES", AWS_NO_SIGN_REQUEST="YES")
import rasterio                                     # noqa: E402  (reads the settings above)
import rasterio.features                            # noqa: E402
from rasterio.enums import Resampling               # noqa: E402
from rasterio.windows import Window                 # noqa: E402

BUCKET = "https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com"
YEARS = ("2021", "2020")        # the second fills holes in the first
CELL = 12000                    # source pixels per degree
TILE = 512
GROUND = [(10_000, 10), (100_000, 20), (9_000_000, 40), (math.inf, 80)]
#                                 a country up to so many km² gets so many metres a pixel at the last zoom, or finer:
#                                 this keeps the whole world inside the CDN's free storage (D87)
FIRST_ZOOM = 5
BLOCK_LEVELS = 2                # one job = one tile this many zooms above the last (2048 px a side, under 1 GB of memory)
WORKERS = 6                     # mostly waiting for downloads, so more than there are processors
QUALITY = 45                    # of AVIF, about WebP 70
UNIT = 40_075_017 / GRID        # metres in a world unit at the equator
NARROW = 10_000                 # metres: water up to twice this wide between two shores is shown, and all enclosed water;
#                                 less in a small country, where such wide arcs along the coast would catch the eye
SEA = (85, 185, 320)            # reflectance of deep fjord water: ESA has no picture in the middle of some wide fjords
NEAR = 6                        # halvings: a hole's rim of about 2^6 values takes its neighbours' colour, the middle may become SEA
STRIP = 300                     # metres of sea shown along an open coast
CREDIT = '<a href="https://esa-worldcover.org">ESA WorldCover</a> 2021, contains modified Copernicus Sentinel data'


def download(request):
    """The body of an address or request, trying again when the network drops it."""
    for attempt in range(6):
        try:
            with urllib.request.urlopen(request, timeout=60) as res:
                return res.read()
        except OSError:
            if attempt == 5:
                raise
            time.sleep(2 ** attempt)


@lru_cache(maxsize=1)
def cells():
    """{year: {"N60E005": key}} from the bucket's own listing."""
    cached = C.PIPELINE / "cache" / "worldcover-s2.json"
    if cached.exists():
        return json.loads(cached.read_text())
    out = {}
    for year in YEARS:
        out[year], token = {}, None
        while True:
            more = "&continuation-token=" + urllib.parse.quote(token, safe="") if token else ""
            xml = download(f"{BUCKET}/?list-type=2&prefix=rgbnir/{year}/{more}").decode()
            for key, name in re.findall(r"<Key>([^<]*_([NS]\d\d[EW]\d\d\d)_S2RGBNIR\.tif)</Key>", xml):
                out[year][name] = key
            found = re.search(r"<NextContinuationToken>(.*?)<", xml)
            if not found:
                break
            token = found[1]
    cached.parent.mkdir(parents=True, exist_ok=True)
    cached.write_text(json.dumps(out))
    return out


def cell_name(lon, lat):
    lon = (lon + 180) % 360 - 180
    return f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}{'E' if lon >= 0 else 'W'}{abs(lon):03d}"


def read(west, south, east, north, step, across=None):
    """Reflectance of a box as (3, rows, cols) at `step` source pixels per value (`across` for columns), 0 where
    there's none. Returns it with the exact lon, lat of the first value's corner and its width and height in degrees."""
    across = across or step
    size, wide = CELL // step, CELL // across
    x0, x1 = math.floor(west * wide), math.ceil(east * wide)
    y0, y1 = math.floor(-north * size), math.ceil(-south * size)         # rows count down from the equator
    out = np.zeros((3, y1 - y0, x1 - x0), np.uint16)
    for year in YEARS:
        for lat in range(math.floor(south), math.ceil(north)):
            for lon in range(math.floor(west), math.ceil(east)):
                key = cells()[year].get(cell_name(lon, lat))
                left, top = lon * wide, -(lat + 1) * size
                a, b = max(x0, left), min(x1, left + wide)
                c, d = max(y0, top), min(y1, top + size)
                if not key or a >= b or c >= d:
                    continue
                part = out[:, c - y0:d - y0, a - x0:b - x0]
                hole = (part == 0).all(axis=0)
                if year != YEARS[0] and not hole.any():
                    continue
                for attempt in range(6):             # a new address each time, or a cut-off download comes from the cache
                    try:
                        with rasterio.open(f"/vsicurl/{BUCKET}/{key}" + (f"?again={attempt}" if attempt else "")) as src:
                            got = src.read([1, 2, 3], window=Window((a - left) * across, (c - top) * step, (b - a) * across, (d - c) * step),
                                           out_shape=(3, d - c, b - a), resampling=Resampling.average if across > 1 else Resampling.nearest)
                        break
                    except rasterio.errors.RasterioIOError:
                        if attempt == 5:
                            raise
                        time.sleep(3 ** attempt)
                part[:, hole] = got[:, hole]
    return fill(out), x0 / wide, -y0 / size, 1 / wide, 1 / size


def soften(v):
    """Average each value with its neighbours, so a filled hole shows no squares."""
    for axis in (1, 2):
        p = np.pad(v, [(1, 1) if i == axis else (0, 0) for i in range(3)], mode="edge")
        n = v.shape[axis]
        v = (np.take(p, range(n), axis) + 2 * v + np.take(p, range(2, n + 2), axis)) / 4
    return v


def fill(a):
    """Holes take the average of what's around them. The middle of a large one in dark water takes SEA instead,
    so two blocks that share it agree; on ice or land it keeps the surrounding colour."""
    hole = (a == 0).all(axis=0)
    if not hole.any() or hole.all():
        return a
    levels = [(a.astype(np.float32), (~hole).astype(np.float32))]
    while min(levels[-1][1].shape) > 2:
        v, w = levels[-1]
        h, k = v.shape[1] + v.shape[1] % 2, v.shape[2] + v.shape[2] % 2
        v = np.pad(v * w, ((0, 0), (0, h - v.shape[1]), (0, k - v.shape[2])))
        w = np.pad(w, ((0, h - w.shape[0]), (0, k - w.shape[1])))
        ws = w[::2, ::2] + w[1::2, ::2] + w[::2, 1::2] + w[1::2, 1::2]
        vs = v[:, ::2, ::2] + v[:, 1::2, ::2] + v[:, ::2, 1::2] + v[:, 1::2, 1::2]
        levels.append((vs / np.maximum(ws, 1e-6), (ws > 0).astype(np.float32)))
    for i in range(len(levels) - 2, -1, -1):
        v, w = levels[i]
        up, uw = levels[i + 1]
        up = up.repeat(2, axis=1).repeat(2, axis=2)[:, :v.shape[1], :v.shape[2]]
        uw = uw.repeat(2, axis=0).repeat(2, axis=1)[:v.shape[1], :v.shape[2]]
        up = soften(up * uw) / np.maximum(soften(uw[None]), 1e-6) * (uw > 0)      # what's still empty doesn't count
        if i >= NEAR:
            water = (w == 0) & (up.max(axis=0) < 1500)
            up = np.where(water, np.array(SEA, np.float32)[:, None, None], up)
        levels[i] = (np.where(w > 0, v, up), np.maximum(w, uw))
    out = a.copy()
    out[:, hole] = levels[0][0][:, hole]
    return out


def tone(a):
    """Reflectance to screen colour: brighter midtones, a touch more colour, soft highlights."""
    r = np.clip(a.astype(np.float32) / 10000 - 0.01, 0, 1)
    r = (np.log1p(20 * r) / math.log(21)) ** 0.7         # forests stay readable, deserts and ice keep their detail
    grey = r.mean(axis=0, keepdims=True)
    return np.clip(np.rint((grey + (r - grey) * 1.22) * 255), 0, 255).astype(np.uint8)


def sample(a, rows, cols):
    """Bilinear: values of (3, h, w) at every row position x column position."""
    def split(p, n):
        p = np.clip(p, 0, n - 1.001)
        i = p.astype(int)
        return i, (p - i).astype(np.float32)
    r, fr = split(rows, a.shape[1])
    c, fc = split(cols, a.shape[2])
    v = a[:, :, c] * (1 - fc) + a[:, :, c + 1] * fc
    return v[:, r] * (1 - fr)[:, None] + v[:, r + 1] * fr[:, None]


def mercator_lat(y):
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y))))


def area(land):
    """Square kilometres, near enough to choose the detail."""
    total = 0
    for part in shapely.get_parts(land):
        x0, y0, x1, y1 = part.bounds
        cuts = np.linspace(y0, y1, max(2, math.ceil((y1 - y0) / GRID * 100)))        # Mercator grows towards the poles
        for a, b in zip(cuts, cuts[1:]):
            size = shapely.area(shapely.clip_by_rect(part, x0, a, x1, b))
            total += size * (UNIT * math.cos(math.radians(mercator_lat((a + b) / 2 / GRID)))) ** 2 / 1e6
    return total


def last_zoom(land):
    """The first zoom fine enough for a country of this size, half-way up the country."""
    ground = next(metres for limit, metres in GROUND if area(land) <= limit)
    return math.ceil(math.log2(40_075_017 / TILE * math.cos(math.radians(middle_latitude(land))) / ground))


def avif(pixels):
    seen = pixels[..., 3] > 0
    if not seen.all():               # what's see-through gets one flat colour, which costs nothing
        pixels = pixels.copy()
        pixels[~seen, :3] = pixels[seen, :3].mean(axis=0)
    b = io.BytesIO()
    Image.fromarray(pixels).save(b, "AVIF", quality=QUALITY, speed=8, max_threads=1)
    return b.getvalue()


CC, LAND, LAST, POOLS, REACH = None, None, None, None, None


def start(cc, land, last, pools, reach):
    global CC, LAND, LAST, POOLS, REACH
    CC, LAND, LAST, POOLS, REACH = cc, shapely.from_wkb(land), last, shapely.from_wkb(pools), reach
    shapely.prepare(LAND)


def middle_latitude(land):
    return mercator_lat((land.bounds[1] + land.bounds[3]) / 2 / GRID)


def enclosed(land, metres):
    """The middles of wide fjords and bays: water left open inside once the narrow parts are filled.
    Found on the whole country at once, because one block can't tell a bay from the sea."""
    reach = metres / (UNIT * math.cos(math.radians(middle_latitude(land))))
    rough = land.simplify(reach / 40)
    shape = rough.buffer(reach, quad_segs=6).buffer(-reach, quad_segs=6).union(rough)
    holes = [shapely.Polygon(r) for p in shapely.get_parts(shape) for r in p.interiors]
    return shapely.union_all(holes).buffer(reach / 10)


def touches(z, x, y):
    s = GRID / 2 ** z
    return LAND.intersects(shapely.box(x * s, y * s, (x + 1) * s, (y + 1) * s))


def around(bbox):
    """Country shapes in a box that may reach past the 180th meridian, in one piece."""
    west, south, east, north = bbox
    boxes = [(max(west, -180), min(east, 180), 0)]
    if west < -180:
        boxes.append((west + 360, 180, -GRID))
    if east > 180:
        boxes.append((-180, east - 360, GRID))
    out = {}
    for a, b, shift in boxes:
        for cc, g in read_shapes([a, south, b, north], 1 << 30, lambda *_: True, "countries").items():
            g = shapely.transform(g, lambda p: p + [shift, 0]) if shift else g
            out[cc] = out[cc].union(g) if cc in out else g
    if len(boxes) == 1:
        return out
    # As in build_outlines.py: close the hairline at the meridian, and drop the thread of "land" the source draws along it.
    middle = 0 if west < -180 else GRID
    near = shapely.box(middle - 600, 0, middle + 600, GRID)
    for cc, g in out.items():
        solid = g.intersection(near.buffer(200)).buffer(3).buffer(-43).buffer(41)
        out[cc] = g.difference(near).union(solid.intersection(near))
    return out


def inside(west, south, east, north, x, y, s, px):
    """How much of every pixel to show, 0-255: the country's land, its narrow waters, and a strip along the coast."""
    unit = UNIT * math.cos(math.radians((south + north) / 2))        # metres in a world unit here
    reach, strip = REACH / unit, STRIP / unit
    dlon = max(reach, strip) * 1.1 / GRID * 360
    dlat = dlon * math.cos(math.radians(min(abs(south), abs(north))))
    shapes = around([west - dlon, max(south - dlat, -85), east + dlon, min(north + dlat, 85)])
    if CC not in shapes:
        return np.zeros((px, px), np.uint8)
    ours = shapes.pop(CC)
    # Our borders are too coarse to draw a coast at this zoom, so the picture does: grow the land over
    # its fjords, straits and bays, shrink it back to just outside the coast, and leave the neighbours out.
    shape = ours.buffer(reach, quad_segs=6).buffer(strip - reach, quad_segs=6).union(ours)
    world = GRID * (x // (GRID // s))                # a block past the 180th meridian
    shape = shape.union(shapely.transform(POOLS, lambda p: p - [world, 0]) if world else POOLS)
    if shapes:
        shape = shape.difference(shapely.union_all(list(shapes.values())))
    if shape.is_empty:
        return np.zeros((px, px), np.uint8)
    window = rasterio.transform.from_origin(x * s - world, -y * s, s / px / 2, s / px / 2)
    fine = rasterio.features.rasterize([shapely.transform(shape, lambda p: p * [1, -1])], out_shape=(px * 2, px * 2),
                                       transform=window, default_value=255, dtype=np.uint8)
    return np.rint(fine.reshape(px, 2, px, 2).mean(axis=(1, 3))).astype(np.uint8)


def unpictured(lons, lats):
    """Where ESA has no file at all (far islands, the north of Greenland): left see-through, not painted as sea."""
    out = np.zeros((len(lats), len(lons)), bool)
    row, col = np.floor(lats).astype(int), np.floor(lons).astype(int)
    for lat in np.unique(row):
        for lon in np.unique(col):
            if not any(cell_name(int(lon), int(lat)) in cells()[year] for year in YEARS):
                out[np.ix_(row == lat, col == lon)] = True
    return out


def pool_mask(x, y, s, px):
    if POOLS.is_empty or not POOLS.intersects(shapely.box(x * s, y * s, (x + 1) * s, (y + 1) * s)):
        return np.zeros((px, px), bool)
    return rasterio.features.rasterize([shapely.transform(POOLS, lambda p: p * [1, -1])], out_shape=(px, px), default_value=1,
                                       transform=rasterio.transform.from_origin(x * s, -y * s, s / px, s / px), dtype=np.uint8) > 0


def block(job):
    """All tiles below one block, finest first, and the block itself as pixels for the zooms above."""
    z, x, y = job
    n = 2 ** (LAST - z)
    px, world = n * TILE, 2 ** z
    west, east = x / world * 360 - 180, (x + 1) / world * 360 - 180
    north, south = mercator_lat(y / world), mercator_lat((y + 1) / world)
    # The coarsest source level that's still finer than the tiles; ESA's files hold steps of 2, 4, 8, 16.
    step = 1
    while step < 16 and CELL / (step * 2) >= px / (north - south) * 0.85:
        step *= 2
    across = step                    # degrees of longitude shrink towards the poles, and memory would run out
    while across < 16 and CELL / (across * 2) >= px / (east - west) * 0.85:
        across *= 2
    a, lon0, lat0, dx, dy = read(west, south, east, north, step, across)
    lons = west + (np.arange(px) + 0.5) * (east - west) / px
    ys = np.pi * (1 - 2 * (y + (np.arange(px) + 0.5) / px) / world)
    lats = np.degrees(np.arctan(np.sinh(ys)))
    rows, cols = (lat0 - lats) / dy - 0.5, (lons - lon0) / dx - 0.5
    a[:, (a == 0).all(axis=0)] = np.array(SEA, a.dtype)[:, None]
    image = tone(sample(a, rows, cols)).transpose(1, 2, 0)
    wrap = 360 * (x // world)
    alpha = inside(west - wrap, south, east - wrap, north, x, y, GRID // world, px)
    alpha[unpictured(lons, lats) & ~pool_mask(x, y, GRID // world, px)] = 0
    image = np.dstack([image, alpha])
    tiles = []
    for zoom in range(LAST, z - 1, -1):
        k = 2 ** (zoom - z)
        for i in range(k):
            for j in range(k):
                piece = image[j * TILE:(j + 1) * TILE, i * TILE:(i + 1) * TILE]
                if piece[..., 3].any():
                    tiles.append((zoom, x * k + i, y * k + j, avif(piece)))
        if zoom > z:
            image = halve(image)
    return job, tiles, image


def halve(image):
    h, w = image.shape[:2]
    return np.rint(image.reshape(h // 2, 2, w // 2, 2, 4).mean(axis=(1, 3))).astype(np.uint8)


def build(cc):
    land = country_shapes(cc, {cc}, 20_000, "countries")[cc]
    last = last_zoom(land)
    reach = min(NARROW, math.sqrt(area(land)) * 1000 / 57)
    pools = enclosed(land, reach)
    land = land.buffer(max(reach, STRIP) / UNIT)                 # blocks with only narrow water in them count too
    top = last - BLOCK_LEVELS
    s = GRID / 2 ** top
    start(cc, land.wkb, last, pools.wkb, reach)
    x0, y0, x1, y1 = (int(v // s) for v in land.bounds)
    jobs = [(top, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1) if touches(top, x, y)]
    print(f"{cc}: zoom {FIRST_ZOOM} to {last}, {len(jobs)} blocks", flush=True)
    began = time.time()
    cells()                                           # once, before the workers all ask for it
    with tempfile.TemporaryDirectory(dir=C.ROOT) as tmp:
        db = sqlite3.connect(f"{tmp}/tiles.db")
        db.execute("create table tiles (id integer primary key, data blob)")

        def keep(z, x, y, data):
            db.execute("insert into tiles values (?, ?)", (zxy_to_tileid(z, x % 2 ** z, y), data))

        level = {}
        with Pool(WORKERS, maxtasksperchild=40, initializer=start, initargs=(cc, land.wkb, last, pools.wkb, reach)) as pool:
            for n, ((_, x, y), tiles, image) in enumerate(pool.imap_unordered(block, jobs), 1):
                for t in tiles:
                    keep(*t)
                level[x, y] = image
                if n % 50 == 0:
                    print(f"  {n}/{len(jobs)} blocks, {time.time() - began:.0f} s", flush=True)
        for z in range(top - 1, FIRST_ZOOM - 1, -1):
            above = {}
            for (x, y), image in level.items():
                big = above.setdefault((x // 2, y // 2), np.zeros((TILE * 2, TILE * 2, 4), np.uint8))
                big[y % 2 * TILE:(y % 2 + 1) * TILE, x % 2 * TILE:(x % 2 + 1) * TILE] = image
            level = {k: halve(v) for k, v in above.items()}
            for (x, y), image in level.items():
                if image[..., 3].any():
                    keep(z, x, y, avif(image))
        db.commit()
        path = C.ROOT / "dist-fixtures" / f"satellite-{cc}.part"
        path.parent.mkdir(exist_ok=True)
        corners = lonlat(np.array([[land.bounds[0], land.bounds[3]], [land.bounds[2], land.bounds[1]]]))
        west, south, east, north = (int(v * 1e7) for v in corners.ravel())
        with open(path, "wb") as f:
            w = Writer(f)
            for tile_id, data in db.execute("select id, data from tiles order by id"):
                w.write_tile(tile_id, data)
            w.finalize({"tile_type": TileType.AVIF, "tile_compression": Compression.NONE,
                        "min_lon_e7": west, "min_lat_e7": south, "max_lon_e7": min(east, 1_800_000_000), "max_lat_e7": north,
                        "center_zoom": FIRST_ZOOM, "center_lon_e7": west, "center_lat_e7": south},
                       {"name": f"Utmark satellite, {cc}", "attribution": CREDIT})
        count = db.execute("select count(*) from tiles").fetchone()[0]
    if not count:
        path.unlink()
        print(f"{cc}: ESA has no pictures here")
        return
    digest = hashlib.sha256()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 24):
            digest.update(chunk)
    done = path.with_name(f"satellite-{cc}-{digest.hexdigest()[:12]}.pmtiles")
    path.rename(done)
    print(f"{done.relative_to(C.ROOT)}: {count} tiles, {done.stat().st_size / 1e6:.1f} MB, {time.time() - began:.0f} s")
    print(f'data/satellite-tiles.json: "{cc}": {{"file": "{done.name}", "zoom": [{FIRST_ZOOM}, {last}]}}')


def main():
    args = sys.argv[1:]
    if not args or any(not (OUTLINES / f"{cc}.json").exists() for cc in args):
        sys.exit("Name one or more countries that have an outline, e.g. NO")
    for cc in args:
        build(cc)


if __name__ == "__main__":
    main()
