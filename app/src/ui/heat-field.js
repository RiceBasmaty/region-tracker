// The "Heat" layer of a country map: rounded areas around your cities, darker where they lie close
// together. The shade says how many of your cities are nearby, in the same three steps as the regions
// (1-2, 3-4, 5+). Pure numbers and shapes: the colours are in app.css.

const REACH = 34;          // how far one city spreads, in drawing units (a country is 1000 across)
const WOBBLE = 16;         // bends the edges a little, so blobs look like terrain, not circles
const GRID = 0.5;          // values per drawing unit
const MAX_SIDE = 700;      // values along the longest side, for countries with far-off islands
export const HEAT_FROM = [0.3, 2.5, 4.5];   // cities nearby at which each step begins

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
  return { width, height, values, box };
}

/** Where the points lie closest together: the first one listed there (cities come largest first); -1 when there are none. */
export function busiest(points) {
  let best = -1, most = 0;
  points.forEach(([x, y], i) => {
    const near = points.reduce((sum, [px, py]) => sum + Math.exp(-((px - x) ** 2 + (py - y) ** 2) / (2 * REACH * REACH)), 0);
    if (near > most + 1e-9) { most = near; best = i; }
  });
  return best < 0 ? -1 : points.findIndex(([x, y]) => Math.hypot(x - points[best][0], y - points[best][1]) <= REACH);
}

/** Which step (0 = none, 1-3) a number of nearby cities falls in. */
export const heatStepAt = (value) => HEAT_FROM.filter((from) => value >= from).length;

/**
 * The area where the field reaches `level`, as an SVG path in drawing units: closed, smooth curves that
 * stay sharp however far you zoom in (fill-rule evenodd, so holes stay open).
 * Walks the cells of the grid ("marching squares"); every line runs with the shaded side on its left.
 */
export function heatPath({ width, height, values, box }, level) {
  // One more row of nothing on every side, so a blob cut off by the grid's edge still closes.
  const W = width + 2, H = height + 2;
  const at = (x, y) => (x < 1 || y < 1 || x > width || y > height ? 0 : values[(y - 1) * width + x - 1]);
  const across = (x, y) => 2 * (y * W + x), down = (x, y) => across(x, y) + 1;     // names of the grid lines a curve crosses
  const next = new Map();
  for (let y = 0; y < H - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const va = at(x, y), vb = at(x + 1, y), vc = at(x + 1, y + 1), vd = at(x, y + 1);
      const a = va >= level, b = vb >= level, c = vc >= level, d = vd >= level;
      if (a === b && b === c && c === d) continue;
      const top = across(x, y), right = down(x + 1, y), bottom = across(x, y + 1), left = down(x, y);
      if (a === c && b === d) {                    // two opposite corners: joined or apart, by the middle of the cell
        const joined = (va + vb + vc + vd) / 4 >= level;
        if (a) { next.set(left, joined ? bottom : top); next.set(right, joined ? top : bottom); }
        else { next.set(top, joined ? left : right); next.set(bottom, joined ? right : left); }
        continue;
      }
      const from = b && !a ? top : c && !b ? right : d && !c ? bottom : left;
      const to = a && !b ? top : b && !c ? right : c && !d ? bottom : left;
      next.set(from, to);
    }
  }
  const sx = box[2] / width, sy = box[3] / height;
  const point = (line) => {
    const i = line >> 1, x = i % W, y = (i - x) / W, v = at(x, y);
    const t = line & 1 ? (level - v) / (at(x, y + 1) - v) : (level - v) / (at(x + 1, y) - v);
    return [box[0] + (x - 1 + (line & 1 ? 0 : t)) * sx, box[1] + (y - 1 + (line & 1 ? t : 0)) * sy];
  };
  const n = (v) => +v.toFixed(2);
  let d = '';
  while (next.size) {
    const loop = [];
    for (let line = next.keys().next().value; next.has(line);) {
      loop.push(point(line));
      const to = next.get(line);
      next.delete(line);
      line = to;
    }
    // Curves from middle to middle of the short lines, bending at each point.
    const middle = (i) => { const p = loop[i % loop.length], q = loop[(i + 1) % loop.length]; return `${n((p[0] + q[0]) / 2)} ${n((p[1] + q[1]) / 2)}`; };
    d += `M${middle(loop.length - 1)}`;
    loop.forEach((p, i) => { d += `Q${n(p[0])} ${n(p[1])} ${middle(i)}`; });
    d += 'Z';
  }
  return d;
}
