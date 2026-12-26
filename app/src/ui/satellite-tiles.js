// Sharp satellite tiles for a country map, loaded only for what's in view and only once you zoom in
// past what the still picture can show (D87). The tiles are ordinary web-map tiles (Web Mercator);
// the country drawing has its own projection, so each tile is redrawn to fit before it's shown.
import { PMTiles, TileType } from 'pmtiles';
import { placeFromOutline, placeOnOutline } from '../../../shared/outlines.ts';

const TILE = 512;
const EQUATOR = 40_075_017;      // metres
const PIECE = 32;                // exact positions are worked out every 32 px, and evenly in between
const UNDER = 2;                 // zooms further out that lie underneath while the sharp ones load
const MAX_TILES = 48;            // in one view, per zoom
const KINDS = { [TileType.Webp]: 'image/webp', [TileType.Avif]: 'image/avif' };
const KEEP = 160;                // tiles kept after they leave the view
const NS = 'http://www.w3.org/2000/svg';

const worldX = (lon) => (lon + 180) / 360;
const worldY = (lat) => { const s = Math.sin((lat * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const toLon = (x) => x * 360 - 180;
const toLat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** Metres per tile pixel at a zoom, half-way up the country. */
export const groundSize = (zoom, outline) => ((EQUATOR / TILE) * Math.cos((outline.center[1] * Math.PI) / 180)) / 2 ** zoom;

/** The zoom that's just sharp enough for `metres` per screen pixel; null while the still picture will do. */
export function zoomFor(metres, outline, [first, last]) {
  const still = outline.unit / 1.6;       // PIXELS_PER_UNIT in pipeline/build_satellite.py
  if (metres > still * 0.9) return null;
  let zoom = first;
  while (zoom < last && groundSize(zoom, outline) > metres * 1.3) zoom++;
  return zoom;
}

/** Tiles [x, y] at a zoom that a view of the drawing touches. x may run past the 180th meridian. */
export function tilesInView([x, y, w, h], zoom, outline) {
  const n = 2 ** zoom, STEPS = 12, middle = worldX(outline.center[0]);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i <= STEPS; i++) {
    for (let j = 0; j <= STEPS; j++) {
      const p = placeFromOutline([x + (w * i) / STEPS, y + (h * j) / STEPS], outline);
      let wx = worldX(p.lon);
      wx -= Math.round(wx - middle);
      const wy = worldY(Math.max(-85, Math.min(85, p.lat)));
      x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); y0 = Math.min(y0, wy); y1 = Math.max(y1, wy);
    }
  }
  const out = [];
  for (let ty = Math.max(0, Math.floor(y0 * n)); ty <= Math.min(n - 1, Math.floor(y1 * n)); ty++) {
    for (let tx = Math.floor(x0 * n); tx <= Math.floor(x1 * n); tx++) {
      const b = tileBox(tx, ty, zoom, outline);
      if (b[0] < x + w && b[0] + b[2] > x && b[1] < y + h && b[1] + b[3] > y) out.push([tx, ty]);
    }
  }
  return out;
}

/** Where a tile lies in the drawing: the box around its edges. */
function tileBox(tx, ty, zoom, outline) {
  const n = 2 ** zoom, xs = [], ys = [];
  for (const u of [0, 0.5, 1]) {
    for (const v of [0, 0.5, 1]) {
      if (u === 0.5 && v === 0.5) continue;
      const [x, y] = placeOnOutline({ lon: toLon((tx + u) / n), lat: toLat((ty + v) / n) }, outline);
      xs.push(x); ys.push(y);
    }
  }
  const x = Math.min(...xs), y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
}

/** Redraw one tile in the country's projection. Returns { canvas, box } with the box in drawing units. */
function redraw(bitmap, tx, ty, zoom, outline) {
  const source = new OffscreenCanvas(TILE, TILE).getContext('2d', { willReadFrequently: true });
  source.drawImage(bitmap, 0, 0);
  const src = source.getImageData(0, 0, TILE, TILE).data;
  // All tiles of a zoom share one pixel grid, so neighbours meet exactly.
  const unit = groundSize(zoom, outline) / outline.unit, n = 2 ** zoom, middle = (tx + 0.5) / n;
  const [bx, by, bw, bh] = tileBox(tx, ty, zoom, outline);
  const left = Math.floor(bx / unit) - 1, top = Math.floor(by / unit) - 1;
  const cols = Math.ceil((Math.ceil((bx + bw) / unit) + 1 - left) / PIECE), rows = Math.ceil((Math.ceil((by + bh) / unit) + 1 - top) / PIECE);
  const width = cols * PIECE, height = rows * PIECE;
  const sx = new Float64Array((cols + 1) * (rows + 1)), sy = new Float64Array(sx.length);
  for (let j = 0, k = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++, k++) {
      const p = placeFromOutline([(left + i * PIECE + 0.5) * unit, (top + j * PIECE + 0.5) * unit], outline);
      let wx = worldX(p.lon);
      wx -= Math.round(wx - middle);
      sx[k] = (wx * n - tx) * TILE;
      sy[k] = (worldY(p.lat) * n - ty) * TILE;
    }
  }
  const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d');
  const image = ctx.createImageData(width, height), out = image.data;
  const EDGE = 1;                  // drawn a pixel past the tile's edge, so no hairline shows between tiles
  for (let y = 0, o = 0; y < height; y++) {
    const j = (y / PIECE) | 0, fy = y / PIECE - j;
    for (let x = 0; x < width; x++, o += 4) {
      const i = (x / PIECE) | 0, fx = x / PIECE - i, k = j * (cols + 1) + i, below = k + cols + 1;
      const u = (sx[k] * (1 - fx) + sx[k + 1] * fx) * (1 - fy) + (sx[below] * (1 - fx) + sx[below + 1] * fx) * fy;
      const v = (sy[k] * (1 - fx) + sy[k + 1] * fx) * (1 - fy) + (sy[below] * (1 - fx) + sy[below + 1] * fx) * fy;
      if (u < -EDGE || v < -EDGE || u > TILE + EDGE || v > TILE + EDGE) continue;
      const pu = Math.max(0, Math.min(TILE - 1.001, u - 0.5)), pv = Math.max(0, Math.min(TILE - 1.001, v - 0.5));
      const cu = pu | 0, cv = pv | 0, du = pu - cu, dv = pv - cv;
      const a = (cv * TILE + cu) * 4, c = a + TILE * 4;
      // Weighted by opacity, so the see-through sea doesn't darken the coast.
      const w1 = (1 - du) * (1 - dv) * src[a + 3], w2 = du * (1 - dv) * src[a + 7], w3 = (1 - du) * dv * src[c + 3], w4 = du * dv * src[c + 7];
      const alpha = w1 + w2 + w3 + w4;
      if (alpha < 1) continue;
      for (let q = 0; q < 3; q++) out[o + q] = (src[a + q] * w1 + src[a + 4 + q] * w2 + src[c + q] * w3 + src[c + 4 + q] * w4) / alpha;
      out[o + 3] = alpha;
    }
  }
  ctx.putImageData(image, 0, 0);
  return { canvas, box: [left * unit, top * unit, width * unit, height * unit] };
}

/**
 * @param {SVGGElement} group where the tiles go
 * @param {{ onChange: (state: { sharp: boolean, failed: boolean }) => void }} opts
 *   sharp: tiles fill the whole view, so what lies underneath can be hidden
 */
export function createSatelliteTiles(group, { onChange }) {
  let archive = null, outline = null, zooms = [0, 0];
  let tiles = new Map();           // "z/x/y" → { zoom, state: 'loading' | 'empty' | 'shown', image, url, used }
  let wanted = new Set();
  let current = 0, timer = 0, clock = 0, failed = false, generation = 0;

  function report() {
    const main = [...wanted].filter((k) => tiles.get(k)?.under);
    const ready = [...wanted].every((k) => tiles.has(k) && tiles.get(k).state !== 'loading');
    // After zooming out the finer tiles stay until the new ones are there, so nothing flashes.
    if (ready) for (const [key, t] of [...tiles]) if (t.zoom > current && t.state !== 'loading') drop(key);
    // The coarser ones underneath would show as a blurred rim along the coast.
    for (const t of tiles.values()) t.image?.classList.toggle('is-under', ready && t.zoom < current);
    onChange({ sharp: main.length > 0 && main.every((k) => tiles.get(k).state !== 'loading'), failed });
  }

  async function load(key, zoom, x, y, under) {
    const tile = { zoom, under, state: 'loading', image: null, url: null, used: ++clock };
    const mine = generation;
    tiles.set(key, tile);
    try {
      const found = await archive.getZxy(zoom, ((x % 2 ** zoom) + 2 ** zoom) % 2 ** zoom, y);
      if (mine !== generation) return;
      if (!wanted.has(key)) { tiles.delete(key); return; }      // scrolled away before it arrived
      if (!found) tile.state = 'empty';
      else {
        const { canvas, box } = redraw(await createImageBitmap(new Blob([found.data], { type: KINDS[(await archive.getHeader()).tileType] })), x, y, zoom, outline);
        const url = URL.createObjectURL(await canvas.convertToBlob({ type: 'image/webp', quality: 0.92 }));
        if (mine !== generation) { URL.revokeObjectURL(url); return; }
        const image = document.createElementNS(NS, 'image');
        for (const [k, v] of Object.entries({ x: box[0], y: box[1], width: box[2], height: box[3], preserveAspectRatio: 'none' })) image.setAttribute(k, v);
        image.dataset.zoom = zoom;
        Object.assign(tile, { image, url });
        const drawn = new Promise((done) => { image.addEventListener('load', done, { once: true }); image.addEventListener('error', done, { once: true }); });
        image.setAttribute('href', url);
        // Sharper tiles lie on top.
        group.insertBefore(image, [...group.children].find((c) => Number(c.dataset.zoom) > zoom) ?? null);
        await drawn;
        tile.state = 'shown';
      }
      failed = false;
    } catch (err) {
      if (mine !== generation) return;
      console.warn('[satellite tile]', key, err);
      tiles.delete(key);           // asked for again when the view changes
      failed = true;
    }
    report();
  }

  function drop(key) {
    const t = tiles.get(key);
    if (t?.url) URL.revokeObjectURL(t.url);
    t?.image?.remove();
    tiles.delete(key);
  }

  function update(view, metres) {
    const zoom = zoomFor(metres, outline, zooms);
    if (zoom === null) { clear(); report(); return; }
    const main = tilesInView(view, zoom, outline);
    if (main.length > MAX_TILES) return;
    current = zoom;
    const under = Math.max(zooms[0], zoom - UNDER);
    const jobs = [...(under < zoom ? tilesInView(view, under, outline).map((t) => [under, ...t, true]) : []), ...main.map((t) => [zoom, ...t, under === zoom])];
    wanted = new Set(jobs.map(([z, x, y]) => `${z}/${x}/${y}`));
    for (const [z, x, y, isUnder] of jobs) {
      const key = `${z}/${x}/${y}`, have = tiles.get(key);
      if (have) { have.used = ++clock; have.under = isUnder; } else load(key, z, x, y, isUnder);
    }
    const spare = [...tiles].filter(([key, t]) => !wanted.has(key) && t.state !== 'loading').sort((a, b) => a[1].used - b[1].used);
    for (const [key] of spare.slice(0, Math.max(0, tiles.size - KEEP))) drop(key);
    report();
  }

  function clear() {
    clearTimeout(timer);
    generation++;
    for (const key of [...tiles.keys()]) drop(key);
    wanted = new Set();
    failed = false;
  }

  return {
    /** Another country, or null for one without sharp tiles. @param {{ url: string, zoom: [number, number] } | null} next */
    setSource(next, nextOutline) {
      clear();
      outline = nextOutline;
      archive = next && nextOutline ? new PMTiles(next.url) : null;
      zooms = next?.zoom ?? [0, 0];
    },
    get available() { return Boolean(archive); },
    /** Metres per pixel of the sharpest tiles. */
    get finest() { return archive ? groundSize(zooms[1], outline) : Infinity; },
    /** The view changed. Loading waits until it rests for a moment. */
    show(view, metresPerPixel) {
      if (!archive) return;
      clearTimeout(timer);
      timer = setTimeout(() => update(view, metresPerPixel), 120);
    },
    hide: clear,
  };
}
