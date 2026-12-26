// Small pictures of a country or a continent in its colours, for cards and lists on Stats. The
// numbers are always written next to them, so they are hidden from screen readers. The map you can
// zoom and pick regions on is country-map.js.
import { joinBoxes } from '../../../shared/outlines.ts';

const NS = 'http://www.w3.org/2000/svg';
const node = (tag, attrs) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};
const drawing = (box, className) => node('svg', { class: `small-map ${className}`, viewBox: box.map((n) => +n.toFixed(1)).join(' '), 'aria-hidden': 'true', focusable: 'false' });

/**
 * A country from its outline file (D80). `shades`: region → 1-3 or 'newest'; the rest is not visited.
 * `apart` pulls its regions apart by --map-apart; the first view leaves room for that.
 */
export function countryPicture(outline, shades, { apart = 0 } = {}) {
  const { frame, regions, rest } = outline;
  // Far-off regions are outside the frame, unless you've been there.
  const outside = ([bx, by, bw, bh]) => bx > frame[2] || by > frame[3] || bx + bw < 0 || by + bh < 0;
  const [x, y, w, h] = joinBoxes([frame, ...Object.entries(regions).filter(([id, r]) => shades.has(id) && outside(r.box)).map(([, r]) => r.box)]);
  const middle = [x + w / 2, y + h / 2], k = 1 + apart;
  const svg = drawing([middle[0] - (w / 2) * k, middle[1] - (h / 2) * k, w * k, h * k], apart ? 'small-map--apart' : '');
  if (rest && !apart) svg.append(node('path', { d: rest }));
  for (const [id, r] of Object.entries(regions)) {
    const path = node('path', { d: r.d });
    if (shades.has(id)) path.dataset.step = shades.get(id);
    if (apart) {
      path.style.setProperty('--x', `${(r.box[0] + r.box[2] / 2 - middle[0]).toFixed(1)}px`);
      path.style.setProperty('--y', `${(r.box[1] + r.box[3] / 2 - middle[1]).toFixed(1)}px`);
    }
    svg.append(path);
  }
  return svg;
}

/**
 * A continent from its file (D96): all its countries, with your regions in their shades. With `countries`,
 * each country also gets a shape of its own on top, to point at.
 */
export function continentPicture({ land, regions, tiny }, shades, { countries = false } = {}) {
  const svg = drawing([0, 0, 1000, 1000], '');
  const small = new Set(tiny), over = [];
  const all = Object.values(land).join('');
  svg.append(node('path', { d: all }));
  for (const [id, step] of shades) {
    if (!regions[id]) continue;
    const path = node('path', small.has(id) ? { d: regions[id], class: 'small-map__tiny' } : { d: regions[id] });
    path.dataset.step = step;
    if (small.has(id)) over.push(path); else svg.append(path);
  }
  // The borders would hide the smallest regions (Tokyo, Cairo): those go on top, a little heavier.
  svg.append(node('path', { d: all, class: 'small-map__borders' }), ...over);
  if (countries) {
    for (const [cc, d] of Object.entries(land)) {
      const outline = node('path', { d, class: 'small-map__outline' });
      outline.dataset.country = cc;
      svg.append(outline);
    }
  }
  return svg;
}
