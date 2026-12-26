// One country (/places/NO): its drawn map with one big number, three figures, and every region: the
// ones you've been to, then the ones still to go. A region opens in place, with your cities there and
// the largest ones to add. All numbers come from shared/stats.ts countryDetail.
import { citiesBySize, countryDetail, displayPercent } from '../../../../shared/stats.ts';
import { newestRegion } from '../../../../shared/visits.ts';
import { loadOutline, satelliteTiles, satelliteUrl } from '../../data/meta.js';
import { loadRegionPlaces } from '../../data/region-places.js';
import { createCountryMap } from '../../ui/country-map.js';
import { distance, el, formatNumber, plural } from '../../ui/format.js';
import { icon } from '../../ui/icons.js';
import { regionFlag, regionMark, placesLink } from '../parts.js';

const FIRST_UNVISITED = 8;
const SUGGESTIONS = 3;
const MORE_SUGGESTIONS = 12;
const STACKED = matchMedia('(max-width: 1024px)');       // the map lies above the text (app.css)

export function createCountryPage(ctx) {
  let cc = null;
  let outline = null;
  let outlineError = false;
  let flagsDone = false;       // the flag list loaded, or failed for good: stop waiting for it
  let detail = null;
  let newest = null;
  let places = new Map();      // region → its cities, largest first; null when they didn't load
  let asked = new Set();
  let opened = null;           // the region open in the list and marked on the map
  let more = false;            // it shows more suggestions
  let allUnvisited = false;

  const flagOf = (rid, size) => regionFlag(rid, cc, { flags: ctx.getFlags(), flagsDone, outline }, size);
  const all = () => (detail ? [...detail.visited, ...detail.unvisited, ...detail.uncounted] : []);
  const summary = (r) => {
    if (!r.cities.length) return detail.uncounted.includes(r) ? 'No cities to add here' : 'Not visited yet';
    return `${r.regionId === newest ? 'New. ' : ''}${plural(r.cities.length, 'city', 'cities')}`;
  };

  const map = createCountryMap({
    describe(rid) {
      const r = all().find((x) => x.regionId === rid);
      return { name: r?.name ?? rid, text: r ? summary(r) : '', flag: () => flagOf(rid, 'sm') };
    },
    onSelect(rid) {
      open(rid);
      // Beside the map the list follows; above it, the map stays where you're looking.
      if (rid && !STACKED.matches) content.querySelector(`[data-key="region:${CSS.escape(rid)}"]`)?.closest('li').scrollIntoView({ block: 'nearest' });
    },
    onOpen: (city) => ctx.showOnMap(city),
    onOpenRegion: (rid) => ctx.showRegion(rid),
  });

  const loading = el('p', { className: 'list-status', role: 'status', text: 'Loading the country…' });
  const content = el('div', { className: 'country' });
  const root = el('div', {}, loading, content);

  // In the page's title: a plus button, and the continent under the name.
  const add = el('button', { type: 'button', className: 'square-button square-button--primary', onClick: () => ctx.addCityIn(cc) });
  add.innerHTML = icon('plus');
  const subtitle = el('p', { className: 'view__subtitle' });

  function open(rid) {
    if (rid === opened) return;
    opened = rid;
    more = false;
    if (rid && detail.unvisited.findIndex((r) => r.regionId === rid) >= FIRST_UNVISITED) allUnvisited = true;
    draw();
  }

  // ---------- blocks ----------
  function figures({ cities, landShare, furthest }) {
    if (!cities.length) return null;
    const far = furthest && distance(furthest.km, ctx.getUnits());
    const item = (value, label, unit) => el('div', { className: 'figures__item' },
      el('dt', { text: label }), el('dd', {}, value, unit ? el('span', { className: 'figures__unit', text: unit }) : null));
    return el('dl', { className: 'figures' },
      item(formatNumber(cities.length), cities.length === 1 ? 'city' : 'cities'),
      item(`${displayPercent(landShare, 1)}%`, 'of the land'),
      far ? item(far.value, `${furthest.from.name} to ${furthest.to.name}, the furthest apart`, far.unit) : null);
  }

  /** `key` names a control, so the keyboard finds it again after the page is drawn anew. */
  function iconButton(key, className, name, label, onClick) {
    const b = el('button', { type: 'button', className, 'aria-label': label, title: label, dataset: { key }, onClick });
    b.innerHTML = [].concat(name).map((n) => icon(n)).join('');
    return b;
  }

  function placeRow(p, control) {
    const pin = el('span', { className: 'icon-slot place-row__icon' });
    pin.innerHTML = icon('place', 18);
    return el('li', { className: 'place-row' }, pin,
      el('button', { type: 'button', className: 'place-row__name', 'aria-label': `Show ${p.name} on the map`, dataset: { key: `show:${p.cityId}` }, onClick: () => ctx.showOnMap(p) }, p.name), control);
  }

  /** What an open region shows: your cities in it, and the largest others with a plus. */
  function regionBody(r) {
    const known = places.get(r.regionId);
    const mine = new Set(r.cities.map((c) => c.cityId));
    const others = (known ?? []).filter((p) => !mine.has(p.cityId));
    const shown = others.slice(0, more ? MORE_SUGGESTIONS : SUGGESTIONS);
    return el('div', { className: 'region-item__body', id: `region-${r.regionId}` },
      r.cities.length ? [el('h4', { text: 'Your cities' }),
        el('ul', { className: 'plain-list' }, ...citiesBySize(r.cities, populations()).map((v) => placeRow(v,
          iconButton(`city:${v.cityId}`, 'check-button', ['check', 'minus'], `Remove ${v.name}`, () => ctx.removeCity(v.cityId)))))] : null,
      shown.length ? [el('h4', { text: r.cities.length ? 'More to add' : 'Cities to add' }),
        el('ul', { className: 'plain-list' }, ...shown.map((p) => placeRow(p,
          iconButton(`city:${p.cityId}`, 'square-button', 'plus', `Add ${p.name}`, () => ctx.addCity({ ...p, countryIso: cc })))))] : null,
      shown.length < Math.min(others.length, MORE_SUGGESTIONS)
        ? el('button', { type: 'button', className: 'button button--quiet button--small', text: 'Show more', dataset: { key: 'more' }, onClick: () => { more = true; draw(); } }) : null,
      known === undefined ? el('p', { className: 'list-status', role: 'status', text: 'Loading cities…' })
        : known === null ? el('p', { className: 'list-status' }, 'The cities to add didn’t load. ',
          el('button', { type: 'button', className: 'link-button', text: 'Try again', dataset: { key: 'retry' }, onClick: () => { places.delete(r.regionId); asked.delete(r.regionId); draw(); } }))
          : !known.length && !r.cities.length ? el('p', { className: 'list-status', text: 'No cities to add here' }) : null);
  }

  function regionItem(r) {
    const isOpen = r.regionId === opened;
    const arrow = el('span', { className: 'icon-slot region-item__arrow' });
    arrow.innerHTML = icon('chevron-right', 18);
    const mark = regionMark(outline?.regions[r.regionId]?.mark, r.regionId === newest ? 'newest' : r.step);
    const button = el('button', { type: 'button', className: 'region-item__button', 'aria-expanded': String(isOpen), dataset: { key: `region:${r.regionId}` },
      onClick: () => { open(isOpen ? null : r.regionId); map.select(opened); } },
    mark, el('span', { className: 'region-item__text' }, el('b', { text: r.name }), r.cities.length ? el('span', { text: summary(r) }) : null), arrow);
    if (isOpen) button.setAttribute('aria-controls', `region-${r.regionId}`);
    return el('li', { className: 'region-item' }, el('h3', {}, button), isOpen ? regionBody(r) : null);
  }

  function regions({ row, visited, unvisited, uncounted }) {
    const shown = allUnvisited ? unvisited : unvisited.slice(0, FIRST_UNVISITED);
    return [
      el('section', { 'aria-labelledby': 'country-regions' },
        el('h2', { className: 'country__title', id: 'country-regions', text: 'Regions' }),
        el('p', { className: 'country__note', text: `${formatNumber(row.visitedRegions)} of ${formatNumber(row.totalRegions)} visited. Pick one to see its cities or add more.` }),
        visited.length ? el('ul', { className: 'plain-list region-items' }, ...visited.map(regionItem)) : null),
      unvisited.length ? el('section', { 'aria-labelledby': 'country-to-go' },
        el('h2', { className: 'country__title', id: 'country-to-go', text: `${formatNumber(unvisited.length)} to go` }),
        el('p', { className: 'country__note', text: visited.length ? 'Closest to where you’ve been first.' : 'You haven’t been here yet.' }),
        el('ul', { className: 'plain-list region-items' }, ...shown.map(regionItem)),
        unvisited.length > FIRST_UNVISITED ? el('button', { type: 'button', className: 'link-button', 'aria-expanded': String(allUnvisited), dataset: { key: 'all', toggle: 'regions' },
          text: allUnvisited ? 'Show fewer' : `Show all ${formatNumber(unvisited.length)}`, onClick: () => { allUnvisited = !allUnvisited; draw(); } }) : null) : null,
      uncounted.length ? el('p', { className: 'country__note', text: `Not counted: ${plural(uncounted.length, 'region', 'regions')} with no cities to add.` }) : null,
    ];
  }

  // ---------- cities of a region: suggestions, and which of yours are the largest ----------
  const populations = () => new Map([...places.values()].flatMap((list) => (list ?? []).map((p) => [p.cityId, p.population])));
  function loadPlaces() {
    const next = [...new Set([...detail.visited.map((r) => r.regionId), ...(opened ? [opened] : [])])].filter((rid) => !asked.has(rid));
    if (!next.length) return;
    const country = cc, into = places;
    for (const rid of next) asked.add(rid);
    Promise.all(next.map((rid) => loadRegionPlaces(rid).then((list) => into.set(rid, list), (err) => { console.warn('[places]', rid, err); into.set(rid, null); })))
      .then(() => { if (cc === country) redraw(); });
  }

  // ---------- page ----------
  /** Something finished loading. If you've left by now, opening the page again draws it anyway. */
  const redraw = () => { if (root.offsetParent) draw(); };

  function draw() {
    const meta = ctx.getMeta();
    loading.hidden = Boolean(meta);
    content.hidden = !meta;
    if (!meta) return;
    const visits = ctx.store?.visits ?? [];
    detail = countryDetail(visits, cc, meta, outline?.regions);
    if (!detail) {
      map.setOutline(null, { text: '' });
      content.replaceChildren(el('div', { className: 'empty' },
        el('p', { className: 'empty__title', text: 'No country at this address' }),
        placesLink('', { className: 'button button--quiet', text: 'See all countries' })));
      return;
    }
    newest = newestRegion(visits.filter((v) => v.countryIso === cc), ctx.openedAt);
    const { row } = detail;
    add.setAttribute('aria-label', `Add a city in ${row.name}`);
    add.title = 'Add a city';
    subtitle.replaceChildren(...[row.continent ? placesLink(`/${row.continent.slug}`, { text: row.continent.name }) : null,
      row.isUnMember ? null : el('span', { className: 'tag', text: 'Territory' })].filter(Boolean));

    // Keep the keyboard, and what you're looking at, where they were when the page is drawn again after a change.
    const active = content.contains(document.activeElement) ? document.activeElement : null;
    const key = active?.closest('[data-key]')?.dataset.key;
    const at = (k) => (k ? content.querySelector(`[data-key="${CSS.escape(k)}"]`) : null);
    const anchorKey = opened && `region:${opened}`, before = at(anchorKey)?.getBoundingClientRect().top;
    if (row.continent) content.dataset.continent = row.continent.slug;
    content.replaceChildren(...[figures(detail), ...regions(detail)].filter(Boolean));
    const anchor = at(anchorKey), scroller = content.closest(STACKED.matches ? '.view' : '.view__inner');
    if (anchor && before != null && scroller) scroller.scrollTop += anchor.getBoundingClientRect().top - before;
    if (active) (at(key) ?? anchor ?? content.querySelector('[data-key]'))?.focus({ preventScroll: true });
    drawMap();
    loadPlaces();
  }

  function drawMap() {
    const { row, cities, visited } = detail;
    const togo = row.totalRegions - row.visitedRegions;
    map.setOutline(outline, {
      label: `Map of ${row.name}: ${row.visitedRegions} of ${plural(row.totalRegions, 'region', 'regions')} visited. The list on this page has the same information.`,
      satellite: satelliteUrl(cc),
      sharp: satelliteTiles(cc),
      continent: row.continent?.slug,
      text: outline ? '' : outlineError ? 'The map of this country didn’t load. Check your connection and open the page again.' : 'Drawing the map…',
    });
    map.setVisited({
      steps: new Map(visited.map((r) => [r.regionId, r.step])), newest, cities: citiesBySize(cities, populations()),
      counts: {
        regions: { value: formatNumber(row.visitedRegions), text: togo ? `down, ${formatNumber(togo)} to go` : `${row.totalRegions === 1 ? 'region' : 'regions'}, all done` },
        heat: (busiest) => ({ value: formatNumber(cities.length), text: `${cities.length === 1 ? 'city' : 'cities'}${busiest && cities.length > 2 ? `, most around ${busiest.name}` : cities.length ? '' : ' so far'}` }),
        satellite: { value: `${displayPercent(detail.landShare, 1)}%`, text: 'of the land seen' },
      },
    });
  }

  function start(next) {
    cc = next;
    outline = null;
    outlineError = false;
    opened = null;
    more = allUnvisited = false;
    places = new Map();
    asked = new Set();
    loadOutline(cc).then((o) => { if (cc === next) { outline = o; redraw(); } })
      .catch((err) => { console.warn('[outline]', next, err); if (cc === next) { outlineError = true; redraw(); } });
  }
  ctx.flagsReady().then(() => { flagsDone = true; if (cc) redraw(); });

  return {
    root,
    aside: map.root,
    actions: add,
    subtitle,
    setTop: map.setTop,
    render(route) {
      if (route.country !== cc || outlineError) start(route.country);
      draw();
    },
  };
}
