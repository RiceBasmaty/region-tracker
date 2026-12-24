// The "Heat" picture of a country map: soft blobs around your cities, darker where they lie close
// together. A blob's shade says how many of your cities are nearby, in the same five steps as the
// regions (1, 2-3, 4-5, 6-9, 10+). The numbers here are pure; only `paintHeat` needs a browser.

const REACH = 34;          // how far one city spreads, in drawing units (a country is 1000 across)
const WOBBLE = 16;         // bends the edges a little, so blobs look like terrain, not circles
const GRID = 0.5;          // values per drawing unit
const MAX_SIDE = 700;      // values along the longest side, for countries with far-off islands
const UPSCALE = 2;         // picture pixels per value
export const HEAT_FROM = [0.3, 1.5, 3.5, 5.5, 9.5];   // cities nearby at which each step begins

/** Smooth random numbers from 0 to 1, always the same for the same place. */
function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const at = (a, b) => { let q = (a * 374761393 + b * 668265263) | 0; q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967295; };
  const sx = xf * xf * (3 - 2 * xf), sy = yf * yf * (3 - 2 * yf);
  const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx, low = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
  return top + (low - top) * sy;
}

/**
 * Cities nearby, for every point of a grid over `box`.
 * @param {[number, number][]} points city positions in the drawing
 * @param {[number, number, number, number]} box
 */
export function heatField(points, box) {
  const scale = Math.min(GRID, MAX_SIDE / Math.max(box[2], box[3]));
  const width = Math.max(2, Math.ceil(box[2] * scale)), height = Math.max(2, Math.ceil(box[3] * scale));
  const values = new Float32Array(width * height);
  const sigma = REACH * scale, reach = sigma * 3 + WOBBLE * scale, k = -1 / (2 * sigma * sigma), bend = WOBBLE * scale;
  const bx = new Float32Array(values.length), by = new Float32Array(values.length);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const u = x / scale, v = y / scale;
      bx[i] = x + bend * (noise(u / 60 + 7.1, v / 60) - 0.5 + 0.45 * (noise(u / 18, v / 18 + 3.3) - 0.5));
      by[i] = y + bend * (noise(u / 60, v / 60 + 9.7) - 0.5 + 0.45 * (noise(u / 18 + 5.2, v / 18) - 0.5));
    }
  }
  for (const [px, py] of points) {
    const cx = (px - box[0]) * scale, cy = (py - box[1]) * scale;
    for (let y = Math.max(0, Math.floor(cy - reach)); y < Math.min(height, cy + reach); y++) {
      for (let x = Math.max(0, Math.floor(cx - reach)); x < Math.min(width, cx + reach); x++) {
        const i = y * width + x, dx = bx[i] - cx, dy = by[i] - cy;
        values[i] += Math.exp((dx * dx + dy * dy) * k);
      }
    }
  }
  return { width, height, values };
}

/** Which step (0 = none, 1-5) a number of nearby cities falls in. */
export const heatStepAt = (value) => HEAT_FROM.filter((from) => value >= from).length;

/** The field as a picture (a PNG Blob), in five colours ([r, g, b] each) with soft edges. */
export function paintHeat({ width, height, values }, colors) {
  const canvas = document.createElement('canvas');
  const w = canvas.width = width * UPSCALE, h = canvas.height = height * UPSCALE;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(w, h), out = image.data;
  const SOFT = 0.05;       // half the width of an edge, as a share of the value where the step begins
  for (let y = 0, o = 0; y < h; y++) {
    const fy = Math.min(height - 1.001, y / UPSCALE), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < w; x++, o += 4) {
      const fx = Math.min(width - 1.001, x / UPSCALE), x0 = fx | 0, tx = fx - x0, i = y0 * width + x0;
      const f = (values[i] * (1 - tx) + values[i + 1] * tx) * (1 - ty) + (values[i + width] * (1 - tx) + values[i + width + 1] * tx) * ty;
      if (f < HEAT_FROM[0] * (1 - SOFT)) continue;
      let step = 0;
      while (step < 4 && f >= HEAT_FROM[step + 1] * (1 - SOFT)) step++;
      const edge = Math.min(1, (f / HEAT_FROM[step] - 1 + SOFT) / (2 * SOFT));
      const c = colors[step], under = colors[step - 1] ?? c;
      for (let n = 0; n < 3; n++) out[o + n] = under[n] + (c[n] - under[n]) * edge;
      out[o + 3] = step ? 255 : 255 * edge;
    }
  }
  ctx.putImageData(image, 0, 0);
  return new Promise((done) => canvas.toBlob(done));      // encoded off the main thread
}
