// The drawn map of one country (Stats → a country), with dots for your cities, zoom and drag, and a
// small card for the region you pick. Three layers to choose from (D87): Heat (soft blobs where your
// cities are), Regions (each shaded by its number of cities) and Satellite (a NASA picture). It is an SVG drawn from one
// small file (shared/outlines.ts, D80), so it doesn't load a second copy of the world map.
//
// The same information is in the regions list next to it, which is what keyboards and screen
// readers use; here the regions react to pointers only.
import { joinBoxes, placeOnOutline } from '../../../shared/outlines.ts';
import { el } from './format.js';
import { heatField, paintHeat } from './heat-field.js';
import { icon } from './icons.js';
import { createSatelliteTiles } from './satellite-tiles.js';
import { createSegmented } from './segmented.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const DOT = 3.4;          // city dot radius, in screen pixels
const SPECK = 7;          // a region smaller than this on screen gets a round marker you can hit
const SHORT = 480;        // a map panel lower than this has no room for the region card beside the region
const MAX_ZOOM_IN = 14;
const COARSE = 5;         // pixels per drawing unit from which the simplified borders look rough: they fade out
const COARSE_ON_TILES = 2.2;      // the same, over sharp satellite tiles, where the true coast shows beside them
const GLIDE = 520;        // ms
const LAYERS = [['heat', 'Heat'], ['regions', 'Regions'], ['satellite', 'Satellite']];
const KEY = 'utmark:country-map';      // the chosen layer, remembered on this device
const CREDIT = { nasa: 'Imagery: NASA Blue Marble', esa: 'ESA WorldCover · Copernicus Sentinel 2021' };

function savedLayer() {
  try { const v = localStorage.getItem(KEY); return LAYERS.some(([id]) => id === v) ? v : 'regions'; } catch { return 'regions'; }
}

let maps = 0;             // each map's cut-out shape needs its own id

export function createCountryMap({ describe, onSelect, onOpen, onOpenRegion }) {
  // describe(regionId) → { name, text, flag: () => Element }
  let wanted = savedLayer();     // what the user chose; Satellite falls back to Heat where there's no picture
  let layer = wanted;
  let picture = null;            // address of the satellite picture
  let heatKey = '';              // what the heat picture shows now
  let outline = null;
  let home = [0, 0, 1, 1];       // the first view
  let world = [0, 0, 1, 1];      // as far as you can zoom out
  let view = [0, 0, 1, 1];
  let selected = null;
  let frame = 0;
  let cities = [];

  const rest = svgEl('path', { class: 'country-map__rest' });
  const shapeId = `country-land-${++maps}`;
  const shape = svgEl('path', { id: shapeId });
  const cut = svgEl('clipPath', { id: `${shapeId}-cut` });
  cut.append(svgEl('use', { href: `#${shapeId}` }));
  const defs = svgEl('defs');
  defs.append(shape, cut);
  const base = svgEl('use', { href: `#${shapeId}`, class: 'country-map__base' });
  const layerImage = (name) => svgEl('image', { class: `country-map__layer country-map__layer--${name}`, 'clip-path': `url(#${shapeId}-cut)`, preserveAspectRatio: 'none' });
  const heatImage = layerImage('heat');
  const satelliteImage = layerImage('satellite');
  const tileGroup = svgEl('g', { class: 'country-map__tiles' });
  const land = svgEl('g');
  const specks = svgEl('g');
  const hoverLine = svgEl('path', { class: 'country-map__edge country-map__edge--hover' });
  const pickedLine = svgEl('path', { class: 'country-map__edge country-map__edge--selected' });
  const dots = svgEl('g');
  const svg = svgEl('svg', { class: 'country-map__drawing', role: 'img' });
  svg.append(defs, base, satelliteImage, tileGroup, heatImage, rest, land, specks, hoverLine, pickedLine, dots);

  const zoomButton = (name, label, onClick) => {
    const b = el('button', { type: 'button', className: 'map-button', 'aria-label': label, title: label, onClick });
    b.innerHTML = icon(name);
    return b;
  };
  const zoomIn = zoomButton('plus', 'Zoom in', () => zoomBy(0.6));
  const zoomOut = zoomButton('minus', 'Zoom out', () => zoomBy(1 / 0.6));
  const fit = zoomButton('fit', 'Show the whole country', () => { select(null); glide(home); });
  const hint = el('div', { className: 'country-map__name glass', hidden: true, 'aria-hidden': 'true' });
  const popover = el('div', { className: 'country-map__popover', hidden: true, role: 'group' });
  const legendTitle = el('span', { className: 'legend__title' });
  const legend = el('div', { className: 'legend country-map__legend', role: 'img' }, legendTitle,
    el('ol', { className: 'legend__steps' }, ...['1', '2–3', '4–5', '6–9', '10+'].map((t, i) => el('li', { className: `legend__step legend__step--${i + 1}` }, el('i'), t))));
  const credit = el('span', { className: 'country-map__credit', text: CREDIT.nasa });
  const layers = el('div');
  const layerSwitch = createSegmented(layers, { label: 'Map layer', value: layer, options: LAYERS, onChange(v) {
    wanted = v;
    try { localStorage.setItem(KEY, v); } catch { /* private mode */ }
    showLayer();
  } });
  const bar = el('div', { className: 'country-map__bar glass' }, layers, legend, credit);
  const message = el('p', { className: 'country-map__message', role: 'status' });
  const zoom = el('div', { className: 'map-buttons glass country-map__zoom', role: 'group', 'aria-label': 'Zoom' }, zoomIn, zoomOut, fit);
  const root = el('div', { className: 'country-map' }, svg, hint, zoom, bar, popover, message);

  const tiles = createSatelliteTiles(tileGroup, { onChange({ sharp, failed }) {
    root.classList.toggle('is-sharp', sharp);     // the tiles are cut along the exact coast: hide the rougher picture underneath
    setCredit(failed ? 'Some of the picture didn’t load' : '');
  } });

  // ---------- the view: a box of the drawing, always in the panel's proportions ----------
  const size = () => [root.clientWidth || 1, root.clientHeight || 1];
  /** Drawing units per screen pixel. */
  const perPixel = () => view[2] / size()[0];

  /** Pixels at the bottom of the panel that are covered: by the layer switch and, on phones, the text sheet. */
  const covered = () => root.clientHeight - bar.offsetTop;

  /** The view that shows a box of the drawing whole, clear of what covers the panel's bottom and `top` pixels above. */
  function fitBox([x, y, w, h], { margin = 0.06, top = 0 } = {}) {
    const [pw, ph] = size();
    const pad = Math.max(16, Math.min(pw, ph) * margin), bottom = covered();
    const side = Math.max(pad, pw - zoom.offsetLeft + 4);       // clear of the zoom buttons, still in the middle
    const k = Math.max(w / Math.max(1, pw - side * 2), h / Math.max(1, ph - pad * 2 - top - bottom), 1e-6);
    return [x + w / 2 - (pw * k) / 2, y + h / 2 - ((ph + top - bottom) * k) / 2, pw * k, ph * k];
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
    root.classList.toggle('is-close', 1 / k > (tiles.available ? COARSE_ON_TILES : COARSE));
    if (layer === 'satellite' && outline) tiles.show(view, (k * outline.unit) / Math.min(2, devicePixelRatio || 1));
    placePopover();
  }

  /** How far you can zoom in: with sharp satellite tiles, until one of their pixels fills one on screen. */
  const maxZoomIn = () => (layer === 'satellite' && tiles.available
    ? Math.max(MAX_ZOOM_IN, ((home[2] / size()[0]) * outline.unit) / tiles.finest) : MAX_ZOOM_IN);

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
    legend.hidden = layer === 'satellite';
    credit.hidden = layer !== 'satellite';
    legendTitle.textContent = layer === 'heat' ? 'Cities nearby' : 'Cities in region';
    legend.setAttribute('aria-label', `${layer === 'heat' ? 'Shade: number of your cities nearby' : 'Region shade: number of your cities in it'}. 1, 2 to 3, 4 to 5, 6 to 9, 10 or more.`);
    if (layer === 'satellite' && satelliteImage.getAttribute('href') !== picture) satelliteImage.setAttribute('href', picture);   // loaded only when asked for
    if (layer === 'heat') drawHeat();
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

  // Drawn after the page itself has shown, and not at all if you've moved on by then.
  let heatTimer = 0, heatUrl = null;
  function clearHeat() {
    clearTimeout(heatTimer);
    heatKey = '';
    heatImage.removeAttribute('href');
    if (heatUrl) URL.revokeObjectURL(heatUrl);
    heatUrl = null;
  }
  function drawHeat() {
    clearTimeout(heatTimer);
    heatTimer = setTimeout(paintNow, 60);
  }
  async function paintNow() {
    if (!outline || layer !== 'heat' || !root.offsetParent) return;
    const style = getComputedStyle(root);
    const colors = [1, 2, 3, 4, 5].map((n) => style.getPropertyValue(`--map-heat-${n}`).trim());
    const key = JSON.stringify([colors, cities.map((c) => c.at)]);
    if (key === heatKey) return;
    if (!cities.length) { clearHeat(); return; }
    heatKey = key;
    const box = joinBoxes([outline.frame, ...cities.map(({ at: [x, y] }) => [x - 60, y - 60, 120, 120])]);
    const rgb = colors.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
    const picture = await paintHeat(heatField(cities.map((c) => c.at), box), rgb);
    if (key !== heatKey || !picture) return;            // something newer is on its way
    const old = heatUrl;
    heatUrl = URL.createObjectURL(picture);
    place(heatImage, box);
    heatImage.setAttribute('href', heatUrl);
    if (old) URL.revokeObjectURL(old);
  }
  const place = (image, [x, y, width, height]) => { for (const [k, v] of Object.entries({ x, y, width, height })) image.setAttribute(k, v); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', drawHeat);

  // ---------- regions ----------
  const regionAt = (e) => e.target.closest?.('[data-region]')?.dataset.region ?? null;
  svg.addEventListener('pointerover', (e) => {
    const rid = e.pointerType === 'touch' ? null : regionAt(e);
    hoverLine.setAttribute('d', rid ? outline.regions[rid].d : '');
    hint.hidden = !rid;
    if (rid) hint.textContent = describe(rid).name;
  });
  svg.addEventListener('pointerleave', () => { hoverLine.setAttribute('d', ''); hint.hidden = true; });
  svg.addEventListener('click', (e) => {
    if (moved) { moved = false; return; }
    const rid = regionAt(e);
    select(rid, { at: rid ? toDrawing(e.clientX, e.clientY) : null });
    onSelect(rid);
  });

  let anchor = null;
  function placePopover() {
    if (popover.hidden || !anchor) return;
    const [pw] = size(), k = perPixel(), ph = root.clientHeight - covered();      // above the layer switch
    const x = (anchor.x - view[0]) / k, top = (anchor.top - view[1]) / k, bottom = (anchor.bottom - view[1]) / k;
    const w = popover.offsetWidth, h = popover.offsetHeight, gap = 12;
    const below = bottom + gap + h < ph - gap;
    popover.style.left = `${Math.max(gap, Math.min(pw - w - gap, x - w / 2))}px`;
    popover.style.top = `${Math.max(gap, Math.min(ph - h - gap, below ? bottom + gap : top - h - gap))}px`;
  }

  function renderPopover() {
    if (!selected) { popover.hidden = true; popover.replaceChildren(); return; }
    const d = describe(selected);
    const rid = selected;
    const close = el('button', { type: 'button', className: 'icon-button icon-button--small', 'aria-label': 'Close', onClick: () => { select(null); onSelect(null); } });
    close.innerHTML = icon('close', 16);
    popover.setAttribute('aria-label', d.name);
    popover.replaceChildren(
      el('div', { className: 'country-map__popover-head' }, d.flag(), el('p', { className: 'country-map__popover-title', text: d.name }), close),
      el('p', { className: 'country-map__popover-text', text: d.text }),
      el('button', { type: 'button', className: 'button button--quiet button--small', text: 'Open on the map', onClick: () => onOpenRegion(rid) }));
    popover.hidden = false;
    placePopover();
  }

  /** Mark a region. `at` = where the pointer was; without it the map moves to show the region. */
  function select(rid, { at = null } = {}) {
    selected = rid && outline?.regions[rid] ? rid : null;
    pickedLine.setAttribute('d', selected ? outline.regions[selected].d : '');
    if (!selected) renderPopover();
    else {
      const [x, y, w, h] = outline.regions[selected].box;
      anchor = at ? { x: at[0], top: at[1], bottom: at[1] } : { x: x + w / 2, top: y, bottom: y + h };   // beside the region, not over it
      renderPopover();
      if (!at) {
        const top = root.clientHeight < SHORT ? popover.offsetHeight : 0;   // a short map: the card goes above the region
        // Close enough to recognise it, far enough to see where in the country it is.
        const room = Math.max(home[2], home[3]) * 0.28;
        glide(fitBox([x + w / 2 - Math.max(w, room) / 2, y + h / 2 - Math.max(h, room) / 2, Math.max(w, room), Math.max(h, room)], { margin: top ? 0.04 : 0.18, top }));
      }
    }
  }

  function firstView() {
    const boxes = [outline.frame, ...cities.map(({ at: [x, y] }) => [x, y, 0, 0])];
    home = fitBox(joinBoxes(boxes));
    const all = fitBox(joinBoxes([outline.frame, ...Object.values(outline.regions).map((r) => r.box)]));
    world = all[2] > home[2] ? all : home;
  }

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
    setOutline(next, { label = '', text = '', satellite = null, sharp = null } = {}) {
      message.textContent = text;
      message.hidden = !text;
      svg.setAttribute('aria-label', label);
      if (next === outline) return;
      cancelAnimationFrame(frame);
      outline = next;
      selected = null;
      cities = [];
      hint.hidden = true;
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
      land.replaceChildren(...entries.map(([rid, r]) => { const p = svgEl('path', { class: 'country-map__region', d: r.d }); p.dataset.region = rid; return p; }));
      specks.replaceChildren(...entries.filter(([, r]) => Math.max(r.box[2], r.box[3]) < SPECK * 2).map(([rid, r]) => {
        const c = svgEl('circle', { class: 'country-map__region', cx: r.box[0] + r.box[2] / 2, cy: r.box[1] + r.box[3] / 2 });
        c.dataset.region = rid;
        c.dataset.size = Math.max(r.box[2], r.box[3]);
        return c;
      }));
      renderPopover();
      if (next && root.clientWidth) { firstView(); setView(home); }
    },
    /** Shades and dots. @param {{ heat: Map<string, number>, cities: object[] }} v */
    setVisited({ heat, cities: list }) {
      if (!outline) return;
      for (const node of [...land.children, ...specks.children]) node.dataset.heat = heat.get(node.dataset.region) ?? 0;
      const first = !dots.childElementCount && list.length > 0;
      const atHome = isHome();
      cities = list.map((c) => ({ ...c, at: placeOnOutline(c, outline) }));
      dots.replaceChildren(...cities.map((c) => {
        const dot = svgEl('circle', { class: 'country-map__city', cx: c.at[0].toFixed(2), cy: c.at[1].toFixed(2) });
        const title = svgEl('title');
        title.textContent = c.name;
        dot.append(title);
        dot.addEventListener('click', (e) => { if (!moved) { e.stopPropagation(); onOpen(c); } });
        return dot;
      }));
      if (root.clientWidth) { firstView(); setView(first || atHome ? home : view); }
      drawHeat();
      renderPopover();
    },
  };
}
