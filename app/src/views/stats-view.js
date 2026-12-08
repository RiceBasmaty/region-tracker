// Stats (MVP phase 1): the counts and the full list of saved cities, with search,
// sort, country filter, show on map, and remove with undo. Phase 3 adds the world grid,
// the countries table and country pages around it.
import { stats as computeStats } from '../../../shared/visits.ts';
import { normalize } from '../../../shared/normalize.ts';
import { el, plural, formatNumber, formatDate } from '../ui/format.js';

const PAGE = 300; // rows drawn at once; "Show more" adds the next page

export function createStatsView(root, ctx) {
  // ctx: { store, metaReady: () => Promise<meta|null>, getMeta: () => meta|null, toast, showOnMap(visit) }
  let route = { name: 'stats' };
  let query = '';
  let sort = 'recent';
  let country = '';
  let limit = PAGE;
  let unsubscribe = null;

  const title = el('h1', { className: 'view__title', id: 'stats-title', tabindex: '-1', text: 'Your travels' });
  const back = el('a', { className: 'view__back', href: '/stats', dataset: { route: '' }, text: '← All your travels', hidden: true });
  const tiles = el('div', { className: 'tiles', role: 'list' });
  const search = el('input', { type: 'search', className: 'field', placeholder: 'Search your cities', 'aria-label': 'Search your cities', autocomplete: 'off', spellcheck: false,
    onInput: (e) => { query = e.target.value; limit = PAGE; renderList(); } });
  const countrySelect = el('select', { className: 'field', 'aria-label': 'Country', onChange: (e) => { country = e.target.value; limit = PAGE; renderList(); } });
  const sortSelect = el('select', { className: 'field', 'aria-label': 'Sort by', onChange: (e) => { sort = e.target.value; renderList(); } },
    el('option', { value: 'recent', text: 'Recently added' }),
    el('option', { value: 'oldest', text: 'First added' }),
    el('option', { value: 'name', text: 'Name' }),
    el('option', { value: 'country', text: 'Country' }));
  const listStatus = el('p', { className: 'list-status', role: 'status' });
  const list = el('ul', { className: 'city-list', 'aria-label': 'Your cities' });
  const more = el('button', { type: 'button', className: 'button button--quiet', text: 'Show more', hidden: true, onClick: () => { limit += PAGE; renderList(); } });
  const empty = el('div', { className: 'empty', hidden: true },
    el('p', { className: 'empty__title', text: 'No cities yet' }),
    el('p', { className: 'empty__text', text: 'Search for a city or tap one on the map, and it appears here.' }),
    el('a', { className: 'button button--primary', href: '/', dataset: { route: '' }, text: 'Go to the map' }));
  const citiesTitle = el('h2', { className: 'panel__title', id: 'stats-cities', text: 'Cities' });

  root.append(el('div', { className: 'view__inner' },
    el('header', { className: 'view__header' }, back, title),
    tiles,
    el('section', { className: 'panel', 'aria-labelledby': 'stats-cities' },
      citiesTitle,
      el('div', { className: 'toolbar' }, search, countrySelect, sortSelect),
      listStatus, list, more, empty)));

  const meta = () => ctx.getMeta();
  const countryName = (cc) => meta()?.countries?.[cc]?.name ?? cc;
  const regionName = (id) => meta()?.regions?.[id]?.name ?? id;

  function tile(value, label, hint) {
    return el('div', { className: 'tile', role: 'listitem' },
      el('span', { className: 'tile__value', text: value }),
      el('span', { className: 'tile__label', text: label }),
      hint ? el('span', { className: 'tile__hint', text: hint }) : null);
  }

  function renderTiles() {
    const visits = ctx.store?.visits ?? [];
    const countriesMeta = meta()?.countries ?? null;
    if (route.country) {
      const mine = visits.filter((v) => v.countryIso === route.country);
      const regions = new Set(mine.map((v) => v.regionId)).size;
      const total = countriesMeta?.[route.country]?.regions;
      tiles.replaceChildren(
        tile(formatNumber(mine.length), mine.length === 1 ? 'city' : 'cities'),
        tile(total ? `${regions} / ${total}` : formatNumber(regions), 'regions', total ? `${Math.round((regions / total) * 100)}% of ${countryName(route.country)}` : null));
      return;
    }
    const s = computeStats(visits, countriesMeta);
    const un = Object.values(countriesMeta ?? {}).filter((c) => c.un).length || 193;
    tiles.replaceChildren(
      tile(formatNumber(s.cities), s.cities === 1 ? 'city' : 'cities'),
      tile(formatNumber(s.countries), s.countries === 1 ? 'country' : 'countries', `of ${un}`),
      tile(formatNumber(s.regions), s.regions === 1 ? 'region' : 'regions'),
      ...(s.territories ? [tile(formatNumber(s.territories), s.territories === 1 ? 'territory' : 'territories', 'not counted as countries')] : []));
  }

  function renderCountryOptions(visits) {
    const counts = new Map();
    for (const v of visits) counts.set(v.countryIso, (counts.get(v.countryIso) ?? 0) + 1);
    const options = [...counts.entries()].map(([cc, n]) => [cc, `${countryName(cc)} (${n})`])
      .sort((a, b) => a[1].localeCompare(b[1]));
    if (country && !counts.has(country)) country = '';
    countrySelect.replaceChildren(el('option', { value: '', text: 'All countries' }), ...options.map(([cc, text]) => el('option', { value: cc, text })));
    countrySelect.value = country;
    countrySelect.hidden = Boolean(route.country) || options.length < 2;
  }

  function sorted(visits) {
    const byName = (a, b) => a.name.localeCompare(b.name);
    if (sort === 'name') return visits.slice().sort(byName);
    if (sort === 'country') return visits.slice().sort((a, b) => countryName(a.countryIso).localeCompare(countryName(b.countryIso)) || byName(a, b));
    if (sort === 'oldest') return visits.slice();               // the store keeps them oldest first
    return visits.slice().reverse();
  }

  function row(v) {
    const region = regionName(v.regionId);
    const place = route.country ? region : `${region} · ${countryName(v.countryIso)}`;
    return el('li', { className: 'city-row' },
      el('div', { className: 'city-row__text' },
        el('span', { className: 'city-row__name', text: v.name }),
        el('span', { className: 'city-row__place', text: place }),
        el('span', { className: 'city-row__date', text: `Added ${formatDate(v.addedAt)}` })),
      el('div', { className: 'city-row__actions' },
        el('button', { type: 'button', className: 'button button--quiet button--small', text: 'Show on map', 'aria-label': `Show ${v.name} on the map`, onClick: () => ctx.showOnMap(v) }),
        el('button', { type: 'button', className: 'icon-button city-row__remove', 'aria-label': `Remove ${v.name}`, title: 'Remove', onClick: () => remove(v) },
          svgX())));
  }

  async function remove(v) {
    const removed = await ctx.store.remove(v.cityId);
    if (removed) ctx.toast.show(`Removed ${removed.name}`, { label: 'Undo', onClick: () => ctx.store.restore(removed.cityId) });
  }

  function renderList() {
    const all = ctx.store?.visits ?? [];
    const scoped = route.country ? all.filter((v) => v.countryIso === route.country) : all;
    renderCountryOptions(all);
    const q = normalize(query);
    const filtered = scoped.filter((v) => (!country || v.countryIso === country) && (!q || normalize(`${v.name} ${regionName(v.regionId)} ${countryName(v.countryIso)}`).includes(q)));
    const shown = sorted(filtered).slice(0, limit);
    list.replaceChildren(...shown.map(row));
    more.hidden = filtered.length <= shown.length;
    empty.hidden = scoped.length > 0;
    search.closest('.toolbar').hidden = scoped.length === 0;
    listStatus.textContent = !scoped.length ? '' : (q || country) ? `${plural(filtered.length, 'city', 'cities')} found` : '';
    citiesTitle.textContent = scoped.length ? `Cities (${formatNumber(scoped.length)})` : 'Cities';
  }

  function render() {
    const name = route.country ? countryName(route.country) : null;
    title.textContent = name ?? 'Your travels';
    back.hidden = !route.country;
    document.title = `${name ?? 'Stats'} · Utmark`;
    renderTiles();
    renderList();
  }

  return {
    async show(r) {
      route = r;
      if (!route.country) country = '';
      root.hidden = false;
      render();
      unsubscribe ??= ctx.store?.subscribe(() => render()) ?? null;
      // Names arrive with the map metadata; draw again once they're here.
      if (!meta()) ctx.metaReady().then(() => { if (!root.hidden) render(); }).catch(() => {});
    },
    hide() { root.hidden = true; unsubscribe?.(); unsubscribe = null; },
    focus() { title.focus(); },
  };
}

function svgX() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '16'); svg.setAttribute('height', '16'); svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M7 7l10 10M17 7L7 17'); path.setAttribute('stroke', 'currentColor'); path.setAttribute('stroke-width', '1.75'); path.setAttribute('stroke-linecap', 'round');
  svg.append(path);
  return svg;
}
