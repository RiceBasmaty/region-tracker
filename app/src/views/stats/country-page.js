// One country (/stats/NO): how much of it you've seen, its drawn map, every region with its flag,
// and your cities there. All numbers come from shared/stats.ts countryDetail.
import { countryDetail, displayPercent } from '../../../../shared/stats.ts';
import { loadOutline } from '../../data/meta.js';
import { createCountryMap } from '../../ui/country-map.js';
import { distance, el, formatArea, formatNumber, plural } from '../../ui/format.js';
import { icon } from '../../ui/icons.js';
import { regionBar, regionFlag, statsLink } from './parts.js';

const FIRST_CITIES = 8;
const FIRST_UNVISITED = 24;

export function createCountryPage(ctx) {
  let cc = null;
  let outline = null;
  let outlineError = false;
  let flagsDone = false;       // the flag list loaded, or failed for good: stop waiting for it
  let detail = null;
  let selected = null;
  let allCities = false;
  let allUnvisited = false;
  const regionButtons = new Map();

  const flagOf = (rid, size) => regionFlag(rid, cc, { flags: ctx.getFlags(), flagsDone, outline }, size);
  const citiesText = (r) => plural(r.cities.length, 'city', 'cities');
  const notYet = (r) => (r.nextTo ? `Next to ${r.nextTo}` : 'Not yet');

  const map = createCountryMap({
    describe(rid) {
      const r = detail && [...detail.visited, ...detail.unvisited].find((x) => x.regionId === rid);
      if (!r) return { name: rid, text: '', flag: () => flagOf(rid, 'sm') };
      const names = r.cities.slice(0, 4).map((c) => c.name).join(', ');
      const more = r.cities.length > 4 ? ` and ${r.cities.length - 4} more` : '';
      return { name: r.name, flag: () => flagOf(rid, 'sm'),
        text: r.cities.length ? `${citiesText(r)}: ${names}${more}` : r.nextTo ? `Not visited yet, next to ${r.nextTo}` : 'Not visited yet' };
    },
    onSelect(rid) { markSelected(rid); },
    onOpen: (city) => ctx.showOnMap(city),
    onOpenRegion: (rid) => ctx.showRegion(rid),
  });

  const loading = el('p', { className: 'list-status', role: 'status', text: 'Loading the country…' });
  const content = el('div', { className: 'country' });
  const root = el('div', {}, loading, content);

  function markSelected(rid) {
    regionButtons.get(selected)?.setAttribute('aria-pressed', 'false');
    selected = rid;
    regionButtons.get(rid)?.setAttribute('aria-pressed', 'true');
  }

  // ---------- blocks ----------
  function withIcon(name, text) {
    const slot = el('span', { className: 'icon-slot' });
    slot.innerHTML = icon(name, 18);
    return [slot, text];
  }

  function intro({ row }, country) {
    return el('div', { className: 'country__intro' },
      el('p', { className: 'country__subtitle' },
        row.continent ? statsLink(`/${row.continent.slug}`, { text: row.continent.name }) : null,
        row.continent && country.area ? ' · ' : null,
        country.area ? formatArea(country.area, ctx.getUnits()) : null,
        row.isUnMember ? null : el('span', { className: 'tag', text: 'Territory' })),
      el('div', { className: 'button-row' },
        el('button', { type: 'button', className: 'button button--primary', onClick: () => ctx.addCityIn(cc) }, ...withIcon('plus', 'Add a city'))));
  }

  function progress({ row, unvisited, visited }) {
    const next = unvisited[0];
    const note = !visited.length ? 'You haven’t been here yet'
      : !unvisited.length ? (row.totalRegions === 1 ? null : 'Every region explored')
        : next.nextTo ? `Next closest: ${next.name}, next to ${next.nextTo}` : `Next closest: ${next.name}`;
    return el('section', { className: 'country__progress', 'aria-label': 'Regions explored' },
      el('p', { className: 'country__count' },
        el('span', { className: 'country__figure', text: formatNumber(row.visitedRegions) }),
        el('span', { className: 'country__of', text: `of ${plural(row.totalRegions, 'region', 'regions')} explored` }),
        el('span', { className: 'country__percent mono', text: `${row.percent}%` })),
      regionBar(row.visitedRegions, row.totalRegions),
      note ? el('p', { className: 'country__note', text: note }) : null);
  }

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

  function regionButton(r) {
    const button = el('button', { type: 'button', className: `region-row${r.cities.length ? '' : ' region-row--new'}`, 'aria-pressed': String(r.regionId === selected),
      onClick: () => { markSelected(r.regionId); map.select(r.regionId); if (matchMedia('(max-width: 1024px)').matches) ctx.toTop(); } },
    flagOf(r.regionId),
    el('span', { className: 'region-row__text' },
      el('span', { className: 'region-row__name', text: r.name }),
      el('span', { className: 'region-row__meta' }, r.cities.length ? el('i', { className: 'heat-dot', dataset: { heat: String(r.heat) } }) : null, r.cities.length ? citiesText(r) : notYet(r))));
    regionButtons.set(r.regionId, button);
    return el('li', {}, button);
  }

  function regions({ visited, unvisited }) {
    regionButtons.clear();
    const picked = unvisited.findIndex((r) => r.regionId === selected);
    const shown = allUnvisited || picked >= FIRST_UNVISITED || unvisited.length <= FIRST_UNVISITED + 4 ? unvisited : unvisited.slice(0, FIRST_UNVISITED);
    const group = (title, list, total) => (list.length ? [
      el('h3', { className: 'country__group' }, title, el('span', { className: 'mono', text: formatNumber(total) })),
      el('ul', { className: 'region-grid' }, ...list.map(regionButton))] : []);
    return el('section', { 'aria-labelledby': 'country-regions' },
      el('h2', { className: 'country__title', id: 'country-regions', text: 'Regions' }),
      el('p', { className: 'country__note', text: 'Pick one to find it on the map' }),
      ...group('Explored', visited, visited.length), ...group('Not yet', shown, unvisited.length),
      shown.length < unvisited.length ? el('button', { type: 'button', className: 'link-button', text: `Show all ${unvisited.length}`, onClick: () => { allUnvisited = true; draw(); } }) : null);
  }

  async function remove(v) {
    const removed = await ctx.store.remove(v.cityId);
    if (removed) ctx.toast.show(`Removed ${removed.name}`, { label: 'Undo', onClick: () => ctx.store.restore(removed.cityId) });
  }

  function cityRow(v, heat, regionName) {
    const close = el('button', { type: 'button', className: 'icon-button icon-button--small', 'aria-label': `Remove ${v.name}`, title: 'Remove', onClick: () => remove(v) });
    close.innerHTML = icon('close', 16);
    return el('li', { className: 'city-line' },
      el('button', { type: 'button', className: 'city-line__open', 'aria-label': `Show ${v.name}, ${regionName}, on the map`, onClick: () => ctx.showOnMap(v) },
        el('i', { className: 'heat-dot', dataset: { heat: String(heat) } }),
        el('span', { className: 'city-line__name', text: v.name }), regionName === v.name ? null : el('span', { className: 'city-line__region', text: regionName })),
      close);
  }

  function cities({ cities: list, visited }) {
    const region = new Map(visited.map((r) => [r.regionId, r]));
    const shown = allCities || list.length <= FIRST_CITIES + 2 ? list : list.slice(0, FIRST_CITIES);
    return el('section', { 'aria-labelledby': 'country-cities' },
      el('h2', { className: 'country__title', id: 'country-cities', text: 'Cities' }),
      list.length ? el('p', { className: 'country__note', text: `${formatNumber(list.length)} visited, newest first` })
        : el('p', { className: 'country__note', text: 'Add a city you’ve visited, and its region fills in here and on the map.' }),
      list.length ? el('ul', { className: 'plain-list city-lines' }, ...shown.map((v) => cityRow(v, region.get(v.regionId)?.heat ?? 1, region.get(v.regionId)?.name ?? v.regionId))) : null,
      shown.length < list.length ? el('button', { type: 'button', className: 'link-button', text: `Show all ${formatNumber(list.length)}`, onClick: () => { allCities = true; draw(); } }) : null);
  }

  // ---------- page ----------
  function draw() {
    const meta = ctx.getMeta();
    loading.hidden = Boolean(meta);
    content.hidden = !meta;
    if (!meta) return;
    detail = countryDetail(ctx.store?.visits ?? [], cc, meta, outline?.regions);
    if (!detail) {
      map.setOutline(null, { text: '' });
      content.replaceChildren(el('div', { className: 'empty' },
        el('p', { className: 'empty__title', text: 'No country at this address' }),
        statsLink('/world', { className: 'button button--quiet', text: 'See all countries' })));
      return;
    }
    // Keep the keyboard where it was when the page redraws after a change.
    const active = content.contains(document.activeElement) ? document.activeElement : null;
    const focusRid = [...regionButtons].find(([, b]) => b === active)?.[0];
    content.replaceChildren(intro(detail, meta.countries[cc]), progress(detail), ...[figures(detail)].filter(Boolean), regions(detail), cities(detail));
    if (focusRid) regionButtons.get(focusRid)?.focus({ preventScroll: true });
    else if (active) content.querySelector('.link-button, .button')?.focus({ preventScroll: true });
    drawMap();
  }

  function drawMap() {
    map.setOutline(outline, {
      label: `Map of ${detail.row.name}: ${detail.row.visitedRegions} of ${plural(detail.row.totalRegions, 'region', 'regions')} visited. The list on this page has the same information.`,
      text: outline ? '' : outlineError ? 'The map of this country didn’t load. Check your connection and open the page again.' : 'Drawing the map…',
    });
    map.setVisited({ heat: new Map(detail.visited.map((r) => [r.regionId, r.heat])), cities: detail.cities });
  }

  function open(next) {
    cc = next;
    outline = null;
    outlineError = false;
    selected = null;
    allCities = allUnvisited = false;
    loadOutline(cc).then((o) => { if (cc === next) { outline = o; draw(); } })
      .catch((err) => { console.warn('[outline]', next, err); if (cc === next) { outlineError = true; draw(); } });
  }
  ctx.flagsReady().then(() => { flagsDone = true; if (cc) draw(); });

  return {
    root,
    aside: map.root,
    render(route) {
      if (route.country !== cc || outlineError) open(route.country);
      draw();
    },
  };
}
