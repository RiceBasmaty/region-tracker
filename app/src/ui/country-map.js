// The drawn map of one country (Stats → a country), on its continent's colour, with one big number,
// zoom and drag, and a small card for the region you point at or pick. Three views to choose from
// (D87, D95): Regions (each shaded by its number of cities), Heat (soft blobs where your cities are)
// and Satellite. In every view the country can be pulled apart into its regions: they move away from
// the middle, and never change shape or size. It is an SVG drawn from one small file
// (shared/outlines.ts, D80), so it doesn't load a second copy of the world map.
//
// The same information is in the regions list next to it, which is what keyboards and screen
// readers use; here the regions react to pointers only.
import { joinBoxes, placeOnOutline } from '../../../shared/outlines.ts';
import { el } from './format.js';
import { busiest, HEAT_FROM, heatField, heatPath } from './heat-field.js';
import { icon } from './icons.js';
import { PHONE } from './screen.js';
import { createSatelliteTiles } from './satellite-tiles.js';
import { createSegmented } from './segmented.js';
import { VISIT_STEPS } from '../../../shared/visits.ts';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
const UNDER_COUNTRY = 236;   // px on phones: the big number, its text, the switch and the edge of the text sheet
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const DOT = 3.4;          // city dot radius, in screen pixels
const SPECK = 7;          // a region smaller than this on screen gets a round marker you can hit
const SMALL = 28;         // picking a region smaller than this on screen moves the map closer to it
const LABEL = 12.5;       // size of a city's name, in screen pixels
const NARROW = 520;       // a panel narrower than this has room for few names
const MAX_ZOOM_IN = 14;
const SOFTEST = 3;               // screen pixels per satellite pixel; beyond this a tiny country is only a blur
const COARSE = 5;         // pixels per drawing unit from which the simplified borders look rough: they fade out
const COARSE_ON_TILES = 2.2;      // the same, over sharp satellite tiles, where the true coast shows beside them
const GLIDE = 520;        // ms
const JOINED = 560;       // ms: the regions are back together (--duration-apart in tokens.css, and a little)
const LAYERS = [['regions', 'Regions'], ['heat', 'Heat'], ['satellite', 'Satellite']];
const KEY = 'utmark:country-map';      // the chosen layer, remembered on this device
const CREDIT = { nasa: 'Imagery: NASA Blue Marble', esa: 'ESA WorldCover · Copernicus Sentinel 2021' };

function savedLayer() {
  try { const v = localStorage.getItem(KEY); return LAYERS.some(([id]) => id === v) ? v : 'regions'; } catch { return 'regions'; }
}

let maps = 0;             // each map's cut-out shape needs its own id

export function createCountryMap({ describe, onSelect, onOpen, onOpenRegion }) {
  // describe(regionId) → { name, text, flag: () => Element }
  let wanted = savedLayer();     // what the user chose; Satellite falls back to Regions where there's no picture
  let layer = wanted;
  let picture = null;            // address of the satellite picture
  let heatKey = '';              // the cities the heat layer shows now
  let outline = null;
  let home = [0, 0, 1, 1];       // the first view
  let world = [0, 0, 1, 1];      // as far as you can zoom out
  let view = [0, 0, 1, 1];
  let selected = null;
  let frame = 0;
  let cities = [];               // largest first: the order in which names get a place on the map
  let counts = null;             // the big number of each view
  let top = 0;                   // pixels at the top covered by the page's title (phones and tablets)
  let apart = false;
  let middle = [0, 0];           // regions move away from here

  const rest = svgEl('path', { class: 'country-map__rest' });
  const shapeId = `country-land-${++maps}`;
  const shape = svgEl('path', { id: shapeId });
  const cut = svgEl('clipPath', { id: `${shapeId}-cut` });
  cut.append(svgEl('use', { href: `#${shapeId}` }));
  const defs = svgEl('defs');
  defs.append(shape, cut);
  const base = svgEl('use', { href: `#${shapeId}`, class: 'country-map__base' });
  const heatGroup = svgEl('g', { class: 'country-map__layer country-map__layer--heat', 'clip-path': `url(#${shapeId}-cut)` });
  const satelliteImage = svgEl('image', { class: 'country-map__layer country-map__layer--satellite', 'clip-path': `url(#${shapeId}-cut)`, preserveAspectRatio: 'none' });
  const tileGroup = svgEl('g', { class: 'country-map__tiles' });
  const land = svgEl('g');
  const specks = svgEl('g');
  const hoverLine = svgEl('path', { class: 'country-map__edge country-map__edge--hover' });
  const pickedLine = svgEl('path', { class: 'country-map__edge country-map__edge--selected' });
  const dots = svgEl('g');
  const labels = svgEl('g', { class: 'country-map__labels' });
  // Pulled apart, Heat and Satellite are cut into one piece per region: each shows this same picture through its own shape.
  const picturesId = `${shapeId}-pictures`;
  const pictures = svgEl('g', { id: picturesId });
  pictures.append(base, satelliteImage, tileGroup, heatGroup);
  const whole = svgEl('g', { class: 'country-map__whole' });
  whole.append(pictures);
  const pieces = svgEl('g');
  const svg = svgEl('svg', { class: 'country-map__drawing', role: 'img' });
  svg.append(defs, whole, pieces, rest, land, specks, hoverLine, pickedLine, dots, labels);

  const zoomButton = (name, label, onClick) => {
    const b = el('button', { type: 'button', className: 'map-button', 'aria-label': label, title: label, onClick });
    b.innerHTML = icon(name);
    return b;
  };
  const zoomIn = zoomButton('plus', 'Zoom in', () => zoomBy(0.6));
  const zoomOut = zoomButton('minus', 'Zoom out', () => zoomBy(1 / 0.6));
  const fit = zoomButton('fit', 'Show the whole country', () => { select(null); glide(home); });
  const tip = el('div', { className: 'country-map__tip', hidden: true });
  const step = (n, text) => el('li', { className: `legend__step legend__step--${n}` }, el('i'), text);
  const notYet = step(0, 'Not yet');
  const steps = el('ol', { className: 'legend__steps' }, notYet, ...VISIT_STEPS.map((s, i) => step(i + 1, s.label)));
  const nearby = el('span', { text: 'cities nearby' });
  const faded = el('span', { className: 'country-map__faded', text: 'Faded: not visited yet' });
  const legend = el('div', { className: 'legend legend--continent country-map__legend' }, steps, nearby, faded);
  const credit = el('span', { className: 'country-map__credit', text: CREDIT.nasa });
  legend.append(credit);
  const layers = el('div');
  const layerSwitch = createSegmented(layers, { label: 'Map layer', value: layer, options: LAYERS, onChange(v) {
    wanted = v;
    try { localStorage.setItem(KEY, v); } catch { /* private mode */ }
    showLayer();
  } });
  const pull = el('button', { type: 'button', className: 'square-button country-map__apart', onClick: () => setApart(!apart) });
  const bar = el('div', { className: 'country-map__bar' }, layers, pull);
  const count = el('p', { className: 'country-map__count' });
  const message = el('p', { className: 'country-map__message', role: 'status' });
  const zoom = el('div', { className: 'map-buttons glass country-map__zoom', role: 'group', 'aria-label': 'Zoom' }, zoomIn, zoomOut, fit);
  const root = el('div', { className: 'country-map' }, svg, count, bar, zoom, legend, tip, message);

  const tiles = createSatelliteTiles(tileGroup, { onChange({ sharp, failed }) {
    root.classList.toggle('is-sharp', sharp);     // the tiles are cut along the exact coast: hide the rougher picture underneath
    setCredit(failed ? 'Some of the picture didn’t load' : '');
  } });

  // ---------- the view: a box of the drawing, always in the panel's proportions ----------
  const size = () => [root.clientWidth || 1, root.clientHeight || 1];
  /** Drawing units per screen pixel. */
  const perPixel = () => view[2] / size()[0];

  /** The part of the panel the whole country is drawn in: clear of the number, the switch and the title. */
  function stage() {
    const [w, h] = size();
    if (!top) return [w * 0.25, h * 0.13, w * 0.66, h * 0.66];
    // Phones: the number is under the country, not beside it.
    if (PHONE.matches) return [w * 0.07, top + 16, w * 0.86, Math.max(120, h - top - 16 - UNDER_COUNTRY)];
    const left = w <= NARROW ? 0.28 : 0.3;
    return [w * left, top, w * (0.9 - left), Math.max(80, h - top - (w <= NARROW ? 174 : 120))];
  }

  /** The view that shows a box of the drawing whole in a part of the panel; `align` 1 = against its right side, 0.5 = in the middle. */
  function fitBox([x, y, w, h], [sx, sy, sw, sh], align = 0.5) {
    const [pw, ph] = size(), k = Math.max(w / sw, h / sh, 1e-6);
    return [x - (sx + (sw - w / k) * align) * k, y - (sy + (sh - h / k) / 2) * k, pw * k, ph * k];
  }

  function setView(next) {
    view = next;
    svg.setAttribute('viewBox', view.map((n) => +n.toFixed(3)).join(' '));
    const k = perPixel();
    for (const c of dots.children) c.setAttribute('r', DOT * k);
    for (const c of specks.children) {
      const tiny = Number(c.dataset.size) / k < SPECK;
      c.style.display = tiny ? '' : 'none';
      if (tiny) c.setAttribute('r', (SPECK / 2) * k);
    }
    zoomIn.disabled = view[2] <= home[2] / maxZoomIn() * 1.01;
    zoomOut.disabled = view[2] >= world[2] * 0.99;
    // At the first view a finger scrolls the page past the map; zoomed in, it moves the map.
    svg.style.touchAction = view[2] < home[2] * 0.97 ? 'none' : 'pan-y';
    root.classList.toggle('is-near', view[2] < home[2] * 0.6);
    root.classList.toggle('is-moved', !isHome());
    labels.style.fontSize = `${LABEL * k}px`;
    labels.style.strokeWidth = `${3 * k}px`;
    clearTimeout(labelTimer);
    labelTimer = setTimeout(drawLabels, 140);
    root.classList.toggle('is-close', 1 / k > (tiles.available ? COARSE_ON_TILES : COARSE));
    if (layer === 'satellite' && outline) tiles.show(apart ? joinBoxes([view, together(view)]) : view, (k * outline.unit) / Math.min(2, devicePixelRatio || 1));
  }

  /** How far you can zoom in: on sharp satellite tiles as far as they have detail, and at most SOFTEST times that. */
  function maxZoomIn() {
    if (layer !== 'satellite' || !tiles.available) return MAX_ZOOM_IN;
    const full = ((home[2] / size()[0]) * outline.unit) / tiles.finest;      // one tile pixel fills one on screen
    return Math.max(full, Math.min(MAX_ZOOM_IN, full * SOFTEST), 2);
  }

  function clamp([x, y, w, h]) {
    const k = Math.min(1, world[2] / w) * Math.max(1, home[2] / maxZoomIn() / w);
    const nw = w * k, nh = h * k;
    const cx = Math.min(Math.max(x + w / 2, world[0]), world[0] + world[2]);
    const cy = Math.min(Math.max(y + h / 2, world[1]), world[1] + world[3]);
    return [cx - nw / 2, cy - nh / 2, nw, nh];
  }

  function glide(target) {
    cancelAnimationFrame(frame);
    const from = view.slice(), to = clamp(target);
    if (reducedMotion() || !root.isConnected) return setView(to);
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / GLIDE)), e = 1 - (1 - t) ** 4;
      setView(from.map((v, i) => v + (to[i] - v) * e));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  const around = (k, [px, py] = [view[0] + view[2] / 2, view[1] + view[3] / 2]) =>
    [px - (px - view[0]) * k, py - (py - view[1]) * k, view[2] * k, view[3] * k];
  const isHome = () => view.every((v, i) => Math.abs(v - home[i]) < home[2] * 0.005);
  const zoomBy = (k) => glide(around(k));
  const toDrawing = (clientX, clientY) => {
    const r = svg.getBoundingClientRect();
    return [view[0] + ((clientX - r.left) / r.width) * view[2], view[1] + ((clientY - r.top) / r.height) * view[3]];
  };

  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    cancelAnimationFrame(frame);
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const k = Math.exp(Math.max(-80, Math.min(80, delta)) * 0.004);
    if ((k > 1 && zoomOut.disabled) || (k < 1 && zoomIn.disabled)) return;
    setView(clamp(around(k, toDrawing(e.clientX, e.clientY))));
  }, { passive: false });

  // Drag with one pointer, pinch with two.
  const pointers = new Map();
  let moved = false;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (!pointers.size) moved = false;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    cancelAnimationFrame(frame);
  });
  svg.addEventListener('pointermove', (e) => {
    const before = pointers.get(e.pointerId);
    if (!before) return;
    if (!moved && pointers.size === 1 && Math.hypot(e.clientX - before[0], e.clientY - before[1]) < 4) return;
    if (!moved) { moved = true; svg.setPointerCapture?.(e.pointerId); svg.classList.add('is-dragging'); }
    const middle = () => { const all = [...pointers.values()]; return [all.reduce((s, p) => s + p[0], 0) / all.length, all.reduce((s, p) => s + p[1], 0) / all.length]; };
    const spread = () => { const [a, b] = [...pointers.values()]; return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 1; };
    const m0 = middle(), s0 = spread(), k = perPixel();
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    const m1 = middle(), s1 = spread();
    view = [view[0] - (m1[0] - m0[0]) * k, view[1] - (m1[1] - m0[1]) * k, view[2], view[3]];
    setView(clamp(pointers.size > 1 && s1 > 0 ? around(s0 / s1, toDrawing(...m1)) : view));
  });
  const release = (e) => { pointers.delete(e.pointerId); if (!pointers.size) svg.classList.remove('is-dragging'); };
  svg.addEventListener('pointerup', release);
  svg.addEventListener('pointercancel', release);
  svg.addEventListener('lostpointercapture', release);

  // ---------- layers ----------
  function showLayer() {
    const hasPicture = Boolean(picture);
    layers.querySelector('[data-value="satellite"]').hidden = Boolean(outline) && !hasPicture;
    layer = wanted === 'satellite' && !hasPicture ? 'regions' : wanted;
    layerSwitch.set(layer);
    root.dataset.layer = layer;
    steps.hidden = layer === 'satellite';
    notYet.hidden = layer !== 'regions';
    nearby.hidden = layer !== 'heat';
    faded.hidden = credit.hidden = layer !== 'satellite';
    drawCount();
    if (layer === 'satellite' && satelliteImage.getAttribute('href') !== picture) satelliteImage.setAttribute('href', picture);   // loaded only when asked for
    if (layer === 'heat') drawHeat();
    cutPieces();
    if (layer !== 'satellite') { tiles.hide(); root.classList.remove('is-sharp'); }
    if (outline && view[2] > 1) glide(view);         // back out if the other layer doesn't go this close; load tiles if it does
  }
  function setCredit(problem) { credit.textContent = problem || CREDIT[tiles.available ? 'esa' : 'nasa']; }
  satelliteImage.addEventListener('error', () => {
    if (!satelliteImage.getAttribute('href')) return;
    satelliteImage.removeAttribute('href');      // choosing Satellite again tries again
    setCredit('The picture didn’t load');
  });
  satelliteImage.addEventListener('load', () => setCredit(''));

  /** The big number of this view, and the words under it. */
  function drawCount() {
    const c = !counts || !outline ? null : layer === 'heat' ? counts.heat(cities[busiest(cities.map((x) => x.at))] ?? null) : counts[layer];
    count.style.setProperty('--digits', c?.value.length ?? 1);
    count.replaceChildren(...(c ? [el('b', { className: 'country-map__figure', text: c.value }), ' ', el('span', { text: c.text })] : []));
  }

  // ---------- pulling the country apart ----------
  /** A shape, dot or name moves with its region: --x and --y are the region's distance from the middle (app.css does the rest). */
  function moveWith(node, rid) {
    const box = outline?.regions[rid]?.box;
    node.classList.toggle('country-map__part', Boolean(box));
    if (!box) return node;
    node.style.setProperty('--x', `${(box[0] + box[2] / 2 - middle[0]).toFixed(1)}px`);
    node.style.setProperty('--y', `${(box[1] + box[3] / 2 - middle[1]).toFixed(1)}px`);
    return node;
  }
  /** How far regions go, as a share of their distance from the middle (tokens.css). */
  const reach = () => Number(getComputedStyle(root).getPropertyValue('--map-apart')) || 0;
  /** Where a box of the pulled-apart drawing lay before. */
  const together = ([x, y, w, h]) => { const k = 1 + reach(); return [middle[0] + (x - middle[0]) / k, middle[1] + (y - middle[1]) / k, w / k, h / k]; };

  let joinTimer = 0;
  let loose = false;             // apart, or still on the way back
  function setApart(next) {
    apart = next;
    pull.innerHTML = icon(apart ? 'join' : 'apart');
    pull.setAttribute('aria-pressed', String(apart));
    pull.title = apart ? 'Put the regions back together' : 'Pull the regions apart';
    pull.setAttribute('aria-label', 'Pull the regions apart');
    clearTimeout(joinTimer);
    const joined = () => { loose = false; cutPieces(); };       // one picture again once they're back
    if (apart) { loose = true; cutPieces(); } else if (loose && root.isConnected && !reducedMotion()) joinTimer = setTimeout(joined, JOINED); else joined();
    // The pieces have to be on the page before they start to move.
    root.getBoundingClientRect();
    root.classList.toggle('is-apart', apart);
    if (outline && root.clientWidth) { const atHome = isHome(); firstView(); glide(atHome ? home : view); }
  }
  function cutPieces() {
    whole.classList.toggle('is-cut', loose);
    if (!loose || !outline || layer === 'regions') { pieces.replaceChildren(); return; }
    if (pieces.childElementCount) return;
    pieces.replaceChildren(...Object.entries(outline.regions).map(([rid, r], i) => {
      const id = `${shapeId}-piece-${i}`, piece = moveWith(svgEl('g', { 'clip-path': `url(#${id})` }), rid), hole = svgEl('clipPath', { id });
      hole.append(svgEl('path', { d: r.d }));
      piece.append(hole, svgEl('use', { href: `#${picturesId}` }));
      return piece;
    }));
  }

  // ---------- names of your cities ----------
  let labelTimer = 0;
  const ruler = document.createElement('canvas').getContext('2d');
  /** The largest cities get their name, wherever it fits: beside the dot, clear of other names and of what lies over the map. */
  function drawLabels() {
    const [pw, ph] = size();
    if (!outline || !cities.length || pw < 2 || (layer === 'regions' && !root.classList.contains('is-near'))) { labels.replaceChildren(); return; }
    const k = perPixel(), out = [], taken = [], far = apart ? reach() : 0, h = LABEL * 1.2;
    const panel = root.getBoundingClientRect();
    for (const node of [count, bar, zoom, legend, tip]) {
      const r = node.getBoundingClientRect();
      if (r.width && !(node === count && root.classList.contains('is-moved'))) taken.push([r.x - panel.x, r.y - panel.y, r.width, r.height]);
    }
    ruler.font = `500 ${LABEL}px ${getComputedStyle(root).fontFamily}`;
    const most = (pw <= NARROW ? 4 : 9) * (root.classList.contains('is-near') ? 2 : 1);
    const peak = layer === 'heat' ? cities[busiest(cities.map((c) => c.at))] : null;        // the number's text names it
    for (const c of peak ? [peak, ...cities.filter((x) => x !== peak)] : cities) {
      if (out.length >= most) break;
      const box = outline.regions[c.regionId]?.box;
      const shift = box ? [(box[0] + box[2] / 2 - middle[0]) * far, (box[1] + box[3] / 2 - middle[1]) * far] : [0, 0];
      const x = (c.at[0] + shift[0] - view[0]) / k, y = (c.at[1] + shift[1] - view[1]) / k, w = ruler.measureText(c.name).width + 4;
      for (const side of [1, -1]) {
        const b = [side > 0 ? x + 7 : x - 7 - w, y - h / 2, w, h];
        const free = b[0] > 4 && b[0] + w < pw - 4 && b[1] > 4 && b[1] + h < ph - 4
          && !taken.some((t) => b[0] < t[0] + t[2] && b[0] + w > t[0] && b[1] < t[1] + t[3] && b[1] + h > t[1]);
        if (!free) continue;
        taken.push(b);
        const text = svgEl('text', { x: (c.at[0] + side * 7 * k).toFixed(2), y: (c.at[1] + LABEL * 0.36 * k).toFixed(2), 'text-anchor': side > 0 ? 'start' : 'end' });
        text.textContent = c.name;
        out.push(moveWith(text, c.regionId));
        break;
      }
    }
    labels.replaceChildren(...out);
  }

  // Drawn after the page itself has shown, and not at all if you've moved on by then.
  let heatTimer = 0;
  function clearHeat() {
    clearTimeout(heatTimer);
    heatKey = '';
    heatGroup.replaceChildren();
  }
  function drawHeat() {
    clearTimeout(heatTimer);
    heatTimer = setTimeout(heatNow, 60);
  }
  function heatNow() {
    if (!outline || layer !== 'heat' || !root.offsetParent) return;
    const key = JSON.stringify(cities.map((c) => c.at));
    if (key === heatKey) return;
    if (!cities.length) { clearHeat(); return; }
    heatKey = key;
    const field = heatField(cities.map((c) => c.at), joinBoxes([outline.frame, ...cities.map(({ at: [x, y] }) => [x - 60, y - 60, 120, 120])]));
    heatGroup.replaceChildren(...HEAT_FROM.map((from, i) => svgEl('path', { class: `country-map__heat country-map__heat--${i + 1}`, d: heatPath(field, from) })));
    performance.mark('rt:heat-drawn');
  }
  const place = (image, [x, y, width, height]) => { for (const [k, v] of Object.entries({ x, y, width, height })) image.setAttribute(k, v); };

  // ---------- regions ----------
  const regionAt = (e) => e.target.closest?.('[data-region]')?.dataset.region ?? null;
  let hovered = null;
  function hover(rid) {
    if (hovered === rid) return;
    hovered = rid;
    hoverLine.setAttribute('d', rid ? outline.regions[rid].d : '');
    if (rid) moveWith(hoverLine, rid);
    renderTip();
  }
  svg.addEventListener('pointerover', (e) => hover(e.pointerType === 'touch' ? null : regionAt(e)));
  svg.addEventListener('pointerleave', () => hover(null));
  svg.addEventListener('click', (e) => {
    if (moved) { moved = false; return; }
    const rid = regionAt(e);
    select(rid);
    onSelect(rid);
  });

  /** The card at the bottom right: the region you point at, or the one you picked. */
  function renderTip() {
    const rid = hovered ?? selected;
    tip.hidden = !rid;
    root.classList.toggle('has-tip', Boolean(rid));
    if (!rid) { tip.replaceChildren(); return; }
    const d = describe(rid);
    const text = el('p', { className: 'country-map__tip-text' }, el('b', { text: d.name }), el('span', { text: d.text }));
    tip.classList.toggle('is-picked', rid === selected);
    if (rid !== selected) { tip.replaceChildren(text); return; }
    const button = (name, label, onClick) => {
      const b = el('button', { type: 'button', className: 'icon-button', 'aria-label': label, title: label, onClick });
      b.innerHTML = icon(name);
      return b;
    };
    tip.replaceChildren(d.flag(), text, button('map', `Open ${d.name} on the map`, () => onOpenRegion(rid)),
      button('close', 'Close', () => { select(null); onSelect(null); }));
  }

  /** Mark a region. The map stays where it is, unless the region is too small to see or out of view. */
  function select(rid) {
    selected = rid && outline?.regions[rid] ? rid : null;
    pickedLine.setAttribute('d', selected ? outline.regions[selected].d : '');
    if (selected) moveWith(pickedLine, selected);
    renderTip();
    if (!selected) return;
    const [x, y, w, h] = outline.regions[selected].box, k = perPixel(), cx = x + w / 2, cy = y + h / 2;
    const seen = cx > view[0] && cx < view[0] + view[2] && cy > view[1] && cy < view[1] + view[3];
    if (seen && Math.max(w, h) / k >= SMALL) return;
    const room = Math.max(home[2], home[3]) * 0.28;       // far enough to see where in the country it is
    const bw = Math.max(w, room), bh = Math.max(h, room);
    const [pw, ph] = size();
    glide(fitBox([cx - bw / 2, cy - bh / 2, bw, bh], [pw * 0.15, top + 16, pw * 0.7, Math.max(80, ph - top - 160)]));
  }

  /** The first view, pulled apart: the same size as before, or only as much smaller as it takes to stay clear of the edges and buttons. */
  function spread([x, y, w, h]) {
    const [pw, ph] = size(), k0 = w / pw, grow = 1 + reach();
    const [bx, by, bw, bh] = [middle[0] - (outline.frame[2] / 2) * grow, middle[1] - (outline.frame[3] / 2) * grow, outline.frame[2] * grow, outline.frame[3] * grow];
    const clear = top ? { l: 16, t: top, r: 16, b: PHONE.matches ? UNDER_COUNTRY : 84 } : { l: 16, t: 76, r: 68, b: 24 };
    const k = Math.max(k0, bw / Math.max(1, pw - clear.l - clear.r), bh / Math.max(1, ph - clear.t - clear.b));
    // The same middle on screen, then moved just enough.
    const sx = (middle[0] - x) / k0, sy = (middle[1] - y) / k0;
    const cx = Math.min(Math.max(sx, clear.l + bw / k / 2), pw - clear.r - bw / k / 2), cy = Math.min(Math.max(sy, clear.t + bh / k / 2), ph - clear.b - bh / k / 2);
    return [middle[0] - cx * k, middle[1] - cy * k, pw * k, ph * k];
  }

  function firstView() {
    const middleOf = PHONE.matches ? 0.5 : 1;       // on phones in the middle; else against the right side, clear of the number
    const boxes = [outline.frame, ...cities.map(({ at: [x, y] }) => [x, y, 0, 0])];
    home = apart ? spread(fitBox(joinBoxes(boxes), stage(), middleOf)) : fitBox(joinBoxes(boxes), stage(), middleOf);
    const all = fitBox(joinBoxes([outline.frame, ...Object.values(outline.regions).map((r) => r.box)]), stage(), 0.5);
    world = all[2] > home[2] ? all : home;
  }

  setApart(false);

  // Turning the phone or resizing the window: keep the same place in the middle.
  new ResizeObserver(() => {
    if (!outline || !root.clientWidth) return;
    const atHome = view[2] <= 1 || isHome();
    const [x, y, w, h] = view;
    firstView();
    const [pw, ph] = size();
    const nw = Math.max(w, (h * pw) / ph);
    setView(atHome ? home : clamp([x + w / 2 - nw / 2, y + h / 2 - (nw * ph) / pw / 2, nw, (nw * ph) / pw]));
  }).observe(root);

  return {
    root,
    select,
    /** A new country (or null while its file loads, with a message). */
    setOutline(next, { label = '', text = '', satellite = null, sharp = null, continent = null } = {}) {
      if (continent) root.dataset.continent = continent;
      message.textContent = text;
      message.hidden = !text;
      svg.setAttribute('aria-label', label);
      if (next === outline) return;
      cancelAnimationFrame(frame);
      outline = next;
      selected = null;
      cities = [];
      hovered = null;
      counts = null;
      middle = next ? [next.frame[0] + next.frame[2] / 2, next.frame[1] + next.frame[3] / 2] : [0, 0];
      pieces.replaceChildren();
      labels.replaceChildren();
      if (apart) setApart(false);
      bar.hidden = legend.hidden = zoom.hidden = !next;
      pull.hidden = Object.keys(next?.regions ?? {}).length < 2;
      view = [0, 0, 1, 1];
      hoverLine.setAttribute('d', '');
      pickedLine.setAttribute('d', '');
      dots.replaceChildren();
      rest.setAttribute('d', next?.rest ?? '');
      shape.setAttribute('d', next ? [next.rest ?? '', ...Object.values(next.regions).map((r) => r.d)].join('') : '');
      clearHeat();
      satelliteImage.removeAttribute('href');
      tiles.setSource(next ? sharp : null, next);
      root.classList.remove('is-sharp');
      setCredit('');
      picture = next?.satellite ? satellite : null;
      // The picture made from sharp tiles has its own coast, fjords included; the older one is cut to the drawing's.
      if (sharp) satelliteImage.removeAttribute('clip-path'); else satelliteImage.setAttribute('clip-path', `url(#${shapeId}-cut)`);
      if (picture) place(satelliteImage, next.satellite);
      showLayer();
      const entries = Object.entries(next?.regions ?? {});
      land.replaceChildren(...entries.map(([rid, r]) => { const p = svgEl('path', { class: 'country-map__region', d: r.d }); p.dataset.region = rid; return moveWith(p, rid); }));
      specks.replaceChildren(...entries.filter(([, r]) => Math.max(r.box[2], r.box[3]) < SPECK * 2).map(([rid, r]) => {
        const c = svgEl('circle', { class: 'country-map__region', cx: r.box[0] + r.box[2] / 2, cy: r.box[1] + r.box[3] / 2 });
        c.dataset.region = rid;
        c.dataset.size = Math.max(r.box[2], r.box[3]);
        return moveWith(c, rid);
      }));
      renderTip();
      if (next && root.clientWidth) { firstView(); setView(home); }
    },
    /** The page's title lies over the top of the map (phones and tablets): keep the country clear of it. */
    setTop(pixels) {
      if (pixels === top) return;
      top = pixels;
      root.classList.toggle('is-stacked', top > 0);
      if (outline && root.clientWidth) { const atHome = isHome() || view[2] <= 1; firstView(); if (atHome) setView(home); }
    },
    /**
     * Shades, dots and the big numbers.
     * @param {object} v
     * @param {Map<string, number>} v.steps  region → 1-3
     * @param {string|null} v.newest  the region you added last, shown in the spark colour
     * @param {object[]} v.cities  largest first
     * @param {{ regions: Count, heat: (busiest: object|null) => Count, satellite: Count }} v.counts  Count = { value, text }
     */
    setVisited({ steps: shades, newest, cities: list, counts: numbers }) {
      if (!outline) return;
      for (const node of [...land.children, ...specks.children]) {
        node.dataset.step = shades.get(node.dataset.region) ?? 0;
        node.toggleAttribute('data-newest', node.dataset.region === newest);
      }
      counts = numbers;
      const first = !dots.childElementCount && list.length > 0;
      const atHome = isHome();
      cities = list.map((c) => ({ ...c, at: placeOnOutline(c, outline) }));
      dots.replaceChildren(...cities.map((c) => {
        const dot = svgEl('circle', { class: 'country-map__city', cx: c.at[0].toFixed(2), cy: c.at[1].toFixed(2) });
        const title = svgEl('title');
        title.textContent = c.name;
        dot.append(title);
        dot.addEventListener('click', (e) => { if (!moved) { e.stopPropagation(); onOpen(c); } });
        return moveWith(dot, c.regionId);
      }));
      if (root.clientWidth) { firstView(); setView(first || atHome ? home : view); }
      drawCount();
      drawHeat();
      renderTip();
    },
  };
}
