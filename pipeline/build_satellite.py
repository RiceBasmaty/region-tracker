"""Satellite pictures for the Stats > Country page: one small image per country (DECISIONS D87).

Countries with sharp tiles of their own (data/satellite-tiles.json, D87) are drawn from those instead, so
the colours don't change when you zoom in; tiny countries get a picture that way too.

Reads NASA's Blue Marble (a cloud-free picture of the whole Earth, 500 m a pixel, public domain) from
NASA GIBS, and redraws it in each country's own drawing, so it fits the outlines exactly. Run it after
build_outlines.py, whose files say which part to picture ("satellite"; null for countries too small
for this imagery). Writes app/public/satellite/v<VERSION>/<CC>.webp, shipped with the app.

    .venv/bin/python pipeline/build_satellite.py            all countries (tiles are cached)
    .venv/bin/python pipeline/build_satellite.py NO SE      only these
"""
import io
import json
import math
import re
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool

import numpy as np
from pmtiles.reader import Reader
from PIL import Image, ImageDraw, ImageFilter

import config as C
from build_outlines import EARTH, OUT as OUTLINES

OUT = C.ROOT / "app" / "public" / "satellite" / f"v{C.DATA_VERSION}"
LAYER = "BlueMarble_ShadedRelief"
TILES = f"https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/{LAYER}/default/500m"
CACHE = C.PIPELINE / "cache" / "bluemarble" / LAYER
TILE = 512
LAST_LEVEL = 7
GRIDS = [(2, 1), (3, 2), (5, 3), (10, 5), (20, 10), (40, 20), (80, 40), (160, 80)]   # tiles across and down, per level
PIXELS_PER_UNIT = 1.6       # sharp on a high-density screen at the first view
FINEST = 350                # metres per picture pixel; the imagery itself has about 490
QUALITY = 80
BRIGHTER = 0.8              # gamma: Blue Marble is dark next to our light page


CDN = "https://data.regions.cc/fixtures"
SHARP = json.loads((C.ROOT / "data" / "satellite-tiles.json").read_text("utf-8"))["countries"]


def byte_range(cc):
    """Reads parts of a country's tile file: from dist-fixtures/ if it was built here, else from the CDN."""
    name = SHARP[cc]["file"]
    local = C.ROOT / "dist-fixtures" / name

    def get(offset, length):
        if local.exists():
            with open(local, "rb") as f:
                f.seek(offset)
                return f.read(length)
        headers = {"User-Agent": "Mozilla/5.0 (map data pipeline)", "Range": f"bytes={offset}-{offset + length - 1}"}
        for attempt in range(4):
            try:
                with urllib.request.urlopen(urllib.request.Request(f"{CDN}/{name}", headers=headers), timeout=60) as res:
                    return res.read(length)
            except OSError:
                if attempt == 3:
                    raise
                time.sleep(2 ** attempt)
    return get


def draw_sharp(cc):
    outline, box, k, size, lon, lat, _ = plan(cc)
    first, last = SHARP[cc]["zoom"]
    metres = outline["unit"] / k
    ground = 40_075_017 / TILE * math.cos(math.radians(outline["center"][1]))
    zoom = min(last, max(first, math.ceil(math.log2(ground / metres))))
    n = 2 ** zoom * TILE
    x = (lon + 180) / 360 * n - 0.5
    s = np.sin(np.radians(np.clip(lat, -85, 85)))
    y = ((0.5 - np.log((1 + s) / (1 - s)) / (4 * math.pi)) * n) - 0.5
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[..., None].astype(np.float32), (y - y0)[..., None].astype(np.float32)
    reader = Reader(byte_range(cc))

    def load(t):
        data = reader.get(zoom, int(t) % 2 ** zoom, int(t) // 2 ** zoom)
        return t, np.asarray(Image.open(io.BytesIO(data)).convert("RGBA")) if data else None

    needed = np.unique([(np.clip(y0 + dy, 0, n - 1) // TILE * 2 ** zoom + (x0 + dx) % n // TILE) for dx in (0, 1) for dy in (0, 1)])
    with ThreadPoolExecutor(8) as threads:
        loaded = dict(threads.map(load, needed))
    total = np.zeros((size[1], size[0], 4), np.float32)
    for dx, wx in ((0, 1 - fx), (1, fx)):
        for dy, wy in ((0, 1 - fy), (1, fy)):
            cx, cy = (x0 + dx) % n, np.clip(y0 + dy, 0, n - 1)
            value, key = np.zeros((*cx.shape, 4), np.float32), cy // TILE * 2 ** zoom + cx // TILE
            for t in np.unique(key):
                if loaded[t] is not None:
                    here = key == t
                    value[here] = loaded[t][cy[here] % TILE, cx[here] % TILE]
            value[..., :3] *= value[..., 3:]        # weighted by opacity, so the see-through sea doesn't tint the coast
            total += value * wx * wy
    total[..., :3] /= np.maximum(total[..., 3:], 1)
    return save(cc, np.clip(np.rint(total), 0, 255).astype(np.uint8))   # see-through like the tiles, so the page doesn't cut this one out


def save(cc, image):
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"{cc}.webp"
    Image.fromarray(image).save(path, "WEBP", quality=QUALITY, method=6)
    return cc, path.stat().st_size


def degrees_per_pixel(level):
    return 0.5625 / 2 ** level


def fetch(tile):
    """One tile on disk. GIBS answers 400 for a tile outside its grid, so those are never asked for."""
    level, row, col = tile
    path = CACHE / str(level) / f"{row}-{col}.jpg"
    if path.exists():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(f"{TILES}/{level}/{row}/{col}.jpeg", headers={"User-Agent": "Mozilla/5.0 (map data pipeline)"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=30) as res:
                data = res.read()
            Image.open(io.BytesIO(data)).verify()
            partial = path.with_suffix(".part")
            partial.write_bytes(data)
            partial.rename(path)
            return
        except (urllib.error.URLError, TimeoutError, OSError):
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def unproject(x, y, center):
    """Metres in the country's drawing to lon, lat: the inverse of build_outlines.project."""
    y = -y
    rho = np.maximum(1e-9, np.hypot(x, y))
    c = 2 * np.arcsin(np.minimum(1, rho / (2 * EARTH)))
    phi0 = math.radians(center[1])
    lat = np.arcsin(np.clip(np.cos(c) * math.sin(phi0) + y * np.sin(c) * math.cos(phi0) / rho, -1, 1))
    lon = np.arctan2(x * np.sin(c), rho * math.cos(phi0) * np.cos(c) - y * math.sin(phi0) * np.sin(c))
    return (np.degrees(lon) + center[0] + 180) % 360 - 180, np.degrees(lat)


def rings(d):
    """The rings of one of our own "M x y l dx dy … z" paths."""
    for part in d.split("z"):
        n = [float(v) for v in re.findall(r"-?(?:\d+\.?\d*|\.\d+)", part)]
        if len(n) >= 6:
            yield np.cumsum(np.array(n).reshape(-1, 2), axis=0)


def land_mask(outline, box, k, size):
    mask = Image.new("L", size, 0)
    draw = ImageDraw.Draw(mask)
    for d in [outline["rest"] or "", *(r["d"] for r in outline["regions"].values())]:
        for ring in rings(d):
            draw.polygon([tuple(p) for p in (ring - box[:2]) * k], fill=255, outline=255)
    return mask.filter(ImageFilter.MaxFilter(9))        # a little coast, so no edge shows when it's cut out


def plan(cc):
    """(outline, box, pixels per unit, size, lon, lat, tile level) of a country, or None."""
    outline = json.loads((OUTLINES / f"{cc}.json").read_text("utf-8"))
    box = outline["satellite"]
    if not box:
        return None
    unit = outline["unit"]
    finest = FINEST
    if cc in SHARP:
        finest = 40_075_017 / TILE * math.cos(math.radians(outline["center"][1])) / 2 ** SHARP[cc]["zoom"][1]
    k = min(PIXELS_PER_UNIT, unit / finest)
    size = (max(1, round(box[2] * k)), max(1, round(box[3] * k)))
    px, py = np.meshgrid((np.arange(size[0]) + 0.5) / k + box[0], (np.arange(size[1]) + 0.5) / k + box[1])
    lon, lat = unproject(px * unit + outline["origin"][0], py * unit + outline["origin"][1], outline["center"])
    metres = unit / k
    level = min(LAST_LEVEL, max(0, math.ceil(math.log2(0.5625 * 111_195 / metres))))
    return outline, box, k, size, lon, lat, level


def pixels(lon, lat, level):
    d = degrees_per_pixel(level)
    return (lon + 180) / d - 0.5, (90 - lat) / d - 0.5


def tiles_of(cc):
    p = plan(cc)
    if not p or cc in SHARP:
        return set()
    outline, box, k, size, lon, lat, level = p
    x, y = pixels(lon, lat, level)
    land = np.asarray(land_mask(outline, box, k, size)) > 0
    across, down = GRIDS[level]
    out = set()
    for dx in (0, 1):
        for dy in (0, 1):
            c = np.floor(x[land] + dx).astype(int) % round(360 / degrees_per_pixel(level)) // TILE
            r = np.clip(np.floor(y[land] + dy).astype(int), 0, round(180 / degrees_per_pixel(level)) - 1) // TILE
            out |= {(level, int(v // 1000), int(v % 1000)) for v in np.unique(r * 1000 + c)}
    assert all(r < down and c < across for _, r, c in out), cc
    return out


def draw(cc):
    p = plan(cc)
    if not p:
        return cc, 0
    if cc in SHARP:
        return draw_sharp(cc)
    outline, box, k, size, lon, lat, level = p
    mask = np.asarray(land_mask(outline, box, k, size)) > 0
    x, y = (v[mask] for v in pixels(lon, lat, level))
    width, height = round(360 / degrees_per_pixel(level)), round(180 / degrees_per_pixel(level))
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[:, None], (y - y0)[:, None]
    loaded = {}

    def sample(cx, cy):
        cx, cy = cx % width, np.clip(cy, 0, height - 1)
        out = np.zeros((len(cx), 3), np.float32)
        key = (cy // TILE) * 1000 + cx // TILE
        for t in np.unique(key):
            r, c = divmod(int(t), 1000)
            if t not in loaded:
                loaded[t] = np.asarray(Image.open(CACHE / str(level) / f"{r}-{c}.jpg").convert("RGB"))
            here = key == t
            out[here] = loaded[t][cy[here] % TILE, cx[here] % TILE]
        return out

    rgb = (sample(x0, y0) * (1 - fx) + sample(x0 + 1, y0) * fx) * (1 - fy) + (sample(x0, y0 + 1) * (1 - fx) + sample(x0 + 1, y0 + 1) * fx) * fy
    rgb = 255 * (rgb / 255) ** BRIGHTER
    image = np.empty((size[1], size[0], 3), np.uint8)
    image[:] = rgb.mean(axis=0).astype(np.uint8)       # what's cut away: one flat colour, which costs nothing
    image[mask] = np.clip(np.rint(rgb), 0, 255).astype(np.uint8)
    return save(cc, image)


def main():
    everyone = sorted(p.stem for p in OUTLINES.glob("*.json"))
    chosen = sys.argv[1:] or everyone
    if unknown := set(chosen) - set(everyone):
        sys.exit(f"No outline for: {', '.join(sorted(unknown))}. Run build_outlines.py first.")
    with Pool() as pool:
        needed = set().union(*pool.imap_unordered(tiles_of, chosen))
        with ThreadPoolExecutor(8) as threads:
            list(threads.map(fetch, sorted(needed)))
        sizes = dict(pool.imap_unordered(draw, chosen))
    made = {c: s for c, s in sizes.items() if s}
    largest = sorted(made.items(), key=lambda s: -s[1])[:5]
    print(f"{len(made)} pictures from {len(needed)} tiles, {sum(made.values()) / 1e6:.1f} MB; largest: " + ", ".join(f"{c} {s / 1000:.0f} KB" for c, s in largest))
    print(f"Too small for this imagery: {', '.join(sorted(set(chosen) - set(made))) or 'none'}")


if __name__ == "__main__":
    main()
