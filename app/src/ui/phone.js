// The phone's own layout (D99-D102). There is one of everything: on a phone the search box, the Map | Globe
// switch, the map switches and the legend move into sheets, and on a wider screen they move back. So the
// rest of the app talks to the same search box and the same switches whatever the screen.
import { loadOutline } from '../data/meta.js';
import { regionMark } from '../views/parts.js';
import { continentOf } from '../../../shared/continents.ts';
import { el } from './format.js';
import { icon } from './icons.js';
import { PHONE } from './screen.js';
import { closeButton, createSheet } from './sheet.js';

const IDEAS = 5;
const $ = (sel) => document.querySelector(sel);

/**
 * @param {object} ctx
 * @param {ReturnType<import('../map/region-map.js').createRegionMap>} ctx.rm
 * @param ctx.search      the search box
 * @param ctx.projection  the Map | Globe switch
 * @param ctx.display     the map switches (map-display.js)
 * @param {() => string|null} ctx.country       the country to suggest cities in: the one you're looking at, or were in last
 * @param {(cc: string) => Promise<object[]>} ctx.countryCities   its largest cities
 * @param {() => object[]} ctx.visits
 * @param {() => object|null} ctx.getMeta
 * @param {(city: object) => void} ctx.onPick
 */
export function createPhone({ rm, search, projection, display, country, countryCities, visits, getMeta, onPick }) {
  const nav = $('.nav'), mapArea = $('#map-area'), scrim = $('#scrim');
  const searchRoot = $('#search'), results = $('#search-results'), toggle = $('#projection-toggle'), legend = $('#legend');
  const input = $('#search-input'), placeholder = input.placeholder;
  const behind = [mapArea, $('#view-places'), $('#view-stats'), $('#view-profile'), nav];

  // ---------- add a city: the search box, with ideas until you type ----------
  const addRoot = $('#add-sheet'), ideas = addRoot.querySelector('.add-sheet__ideas');
  const addSheet = createSheet(addRoot, { size: 'full', behind, onClose: closeAdd });
  const addBar = addRoot.querySelector('.add-sheet__bar');
  addBar.append(closeButton(closeAdd));
  let asked = 0;

  async function showIdeas() {
    const mine = ++asked, cc = country();
    ideas.replaceChildren();
    if (!cc) { ideas.append(el('p', { className: 'add-sheet__hint', text: 'Type a city, a region or a country.' })); return; }
    const been = new Set(visits().map((v) => v.regionId));
    const [cities, outline] = await Promise.all([countryCities(cc), loadOutline(cc).catch(() => null)]).catch(() => [[]]);
    if (mine !== asked) return;
    const next = [];
    for (const c of cities) if (!been.has(c.regionId) && next.length < IDEAS) { been.add(c.regionId); next.push(c); }
    const meta = getMeta();
    if (!next.length || !meta) return;
    const list = el('ul', { className: 'group', dataset: { continent: continentOf(cc)?.slug ?? '' } }, ...next.map((c) => {
      const plus = el('span', { className: 'icon-slot group__end' });
      plus.innerHTML = icon('plus');
      return el('li', {}, el('button', { type: 'button', className: 'group__row', 'aria-label': `Add ${c.name}, ${meta.regions[c.regionId]?.name ?? ''}`, onClick: () => { closeAdd(); onPick({ ...c, countryIso: cc }); } },
        regionMark(outline?.regions[c.regionId]?.mark, 1),
        el('span', { className: 'group__text' }, el('b', { text: c.name }), el('span', { text: meta.regions[c.regionId]?.name ?? '' })), plus));
    }));
    ideas.replaceChildren(el('h2', { className: 'group-title', text: `New regions in ${meta.countries[cc]?.name ?? cc}` }), list);
  }
  function openAdd() {
    search.clear();
    showIdeas();
    scrim.hidden = false;
    addSheet.show({ focus: input });
  }
  function closeAdd() { asked++; search.clear(); scrim.hidden = true; addSheet.hide(); }

  // ---------- map options ----------
  const optionsRoot = $('#map-options');
  const options = createSheet(optionsRoot, { behind, onClose: closeOptions });
  const zoom = (name, label, by) => {
    const b = el('button', { type: 'button', className: 'round-button', 'aria-label': label, onClick: () => rm.map[by]({ animate: !matchMedia('(prefers-reduced-motion: reduce)').matches }) });
    b.innerHTML = icon(name);
    return b;
  };
  const shape = el('div', { className: 'map-options__shape' });
  const switches = el('div', { className: 'map-options__switches' }, el('div', { className: 'map-options__zoom', role: 'group', 'aria-label': 'Zoom' },
    el('span', { className: 'map-display__label', text: 'Zoom' }), zoom('minus', 'Zoom out', 'zoomOut'), zoom('plus', 'Zoom in', 'zoomIn')));
  const legendSlot = el('div', { className: 'map-options__legend' }, el('h3', { className: 'group-title', text: 'Your cities in a region' }));
  optionsRoot.querySelector('.bottom-sheet__bar').append(closeButton(closeOptions));
  optionsRoot.append(shape, switches, legendSlot,
    el('p', { className: 'map-options__credits', text: '© OpenStreetMap contributors, © Overture Maps Foundation (ODbL), GeoNames (CC BY 4.0), Natural Earth' }));
  function openOptions() { scrim.hidden = false; options.show({ focus: $('#map-options-title') }); }
  function closeOptions() { scrim.hidden = true; options.hide(); }

  scrim.addEventListener('click', () => { if (addSheet.isOpen) closeAdd(); else closeOptions(); });
  $('#add-button').addEventListener('click', openAdd);

  // ---------- the whole world, when you've zoomed in ----------
  const world = el('button', { type: 'button', className: 'map-button glass world-button', 'aria-label': 'Show the whole world', title: 'Show the whole world', onClick: () => rm.showWorld() });
  world.innerHTML = icon('fit');
  const worldControl = el('div', { className: 'maplibregl-ctrl world-control' }, world);
  rm.addControl({ onAdd: () => worldControl, onRemove: () => worldControl.remove() });
  const showWorldButton = () => { world.hidden = !rm.isClose; };
  rm.map.on('zoomend', showWorldButton);
  showWorldButton();
  // The tab bar is glass over the map too: like the buttons on the map, it doesn't blur a moving one (D98).
  rm.map.on('movestart', () => nav.classList.add('is-map-moving'));
  rm.map.on('moveend', () => nav.classList.remove('is-map-moving'));

  const start = el('button', { type: 'button', className: 'start-button glass', hidden: true, onClick: openAdd }, el('span', { text: 'Where have you been?' }), 'Add your first city');
  mapArea.append(start);

  // ---------- a page's title becomes its bar once you scroll ----------
  for (const view of document.querySelectorAll('.view')) {
    view.addEventListener('scroll', () => {
      if (!PHONE.matches) return;
      const from = view.classList.contains('view--split') ? view.querySelector('.view__aside').offsetHeight * 0.8 : 12;
      view.classList.toggle('is-scrolled', view.scrollTop > from);
    }, { passive: true });
  }

  // ---------- phone or not ----------
  const home = [searchRoot, toggle, legend].map((node) => ({ node, parent: node.parentElement, next: node.nextElementSibling }));
  function arrange() {
    if (PHONE.matches) {
      addBar.prepend(searchRoot);
      addRoot.querySelector('.add-sheet__results').append(results);
      shape.append(toggle);
      legendSlot.append(legend);
      projection.callFlat('Flat');
      input.placeholder = 'City, region or country';
      display.moveTo(switches, openOptions);
    } else {
      closeAdd();
      closeOptions();
      for (const { node, parent, next } of [...home].reverse()) parent.insertBefore(node, next?.parentElement === parent ? next : null);
      searchRoot.insertBefore(results, searchRoot.querySelector('.search__status'));
      projection.callFlat('Map');
      input.placeholder = placeholder;
      display.moveTo(null);
      for (const view of document.querySelectorAll('.view')) view.classList.remove('is-scrolled');
    }
  }
  arrange();
  PHONE.addEventListener('change', arrange);

  return {
    openAdd, closeAdd,
    /** About how many pixels of the map a half-height sheet covers; 0 where cards float beside the map. */
    covered: () => (PHONE.matches ? mapArea.clientHeight / 2 : 0),
    /** Nothing saved yet: say where to start. */
    setEmpty(empty) { start.hidden = !empty; },
  };
}

/**
 * One region of a country page, as a sheet: phones have no room to open it in the list (D101).
 * show({ id, title, text, mark, continent, body }) also redraws it; the same region keeps its scroll position.
 */
export function createRegionSheet({ onClose }) {
  const root = $('#region-sheet');
  let close = onClose;
  const sheet = createSheet(root, { size: 'half', onClose: () => close() });
  const title = el('h2', { className: 'card__title', id: 'region-sheet-title', tabindex: '-1' });
  const text = el('p', { className: 'card__status' });
  const mark = el('span', { className: 'region-sheet__mark' });
  const body = el('div', { className: 'bottom-sheet__body', dataset: { sheetScroll: '' } });
  root.append(el('div', { className: 'card__top' }, el('div', { className: 'card__header' }, el('div', { className: 'card__titles' }, title), mark, closeButton(() => close())), text), body);
  let id = null;
  return {
    root,
    show(next, { focus = true } = {}) {
      const opening = id !== next.id;
      id = next.id;
      close = next.onClose ?? onClose;
      title.textContent = next.title;
      text.textContent = next.text;
      mark.replaceChildren(next.mark);
      root.dataset.continent = next.continent ?? '';
      body.replaceChildren(...next.body);
      if (opening) body.scrollTop = 0;
      sheet.show({ focus: opening && focus ? title : null });
    },
    hide(options) { id = null; sheet.hide(options); },
    get isOpen() { return sheet.isOpen; },
  };
}
