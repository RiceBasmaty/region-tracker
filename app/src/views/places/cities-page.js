// The cities list: every saved city with search, sort, filters, show on map, and remove with undo
// (/places/list). One country's cities are on its own page (country-page.js).
import { CONTINENTS, continentOf } from '../../../../shared/continents.ts';
import { normalize } from '../../../../shared/normalize.ts';
import { el, plural, formatNumber, formatDate } from '../../ui/format.js';
import { icon } from '../../ui/icons.js';

const PAGE = 100; // rows drawn at once (300 took over 0.3 s on a slow computer); "Show more" adds the next page

export function createCitiesPage(ctx) {
  let query = '';
  let sort = 'recent';
  let country = '';
  let continent = '';
  let limit = PAGE;

  const search = el('input', { type: 'search', className: 'field', placeholder: 'Search your cities', 'aria-label': 'Search your cities', autocomplete: 'off', spellcheck: false,
    onInput: (e) => { query = e.target.value; limit = PAGE; renderList(); } });
  const countrySelect = el('select', { className: 'field', 'aria-label': 'Country', onChange: (e) => { country = e.target.value; limit = PAGE; renderList(); } });
  const continentSelect = el('select', { className: 'field', 'aria-label': 'Continent', onChange: (e) => { continent = e.target.value; country = ''; limit = PAGE; renderList(); } });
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

  const root = el('div', { className: 'stats-page' },
    el('section', { className: 'panel', 'aria-labelledby': 'stats-cities' },
      citiesTitle,
      el('div', { className: 'toolbar' }, search, continentSelect, countrySelect, sortSelect),
      listStatus, list, more, empty));

  const meta = () => ctx.getMeta();
  const countryName = (cc) => meta()?.countries?.[cc]?.name ?? cc;
  const regionName = (id) => meta()?.regions?.[id]?.name ?? id;

  function renderContinentOptions(visits) {
    const present = new Set(visits.map((v) => continentOf(v.countryIso)?.slug));
    if (continent && !present.has(continent)) continent = '';
    const options = CONTINENTS.filter((c) => present.has(c.slug));
    continentSelect.replaceChildren(el('option', { value: '', text: 'All continents' }), ...options.map((c) => el('option', { value: c.slug, text: c.name })));
    continentSelect.value = continent;
    continentSelect.hidden = options.length < 2;
  }

  function renderCountryOptions(visits) {
    const counts = new Map();
    for (const v of visits) counts.set(v.countryIso, (counts.get(v.countryIso) ?? 0) + 1);
    const options = [...counts.entries()].map(([cc, n]) => [cc, `${countryName(cc)} (${n})`])
      .sort((a, b) => a[1].localeCompare(b[1]));
    if (country && !counts.has(country)) country = '';
    countrySelect.replaceChildren(el('option', { value: '', text: 'All countries' }), ...options.map(([cc, text]) => el('option', { value: cc, text })));
    countrySelect.value = country;
    countrySelect.hidden = options.length < 2;
  }

  function sorted(visits) {
    const byName = (a, b) => a.name.localeCompare(b.name);
    if (sort === 'name') return visits.slice().sort(byName);
    if (sort === 'country') return visits.slice().sort((a, b) => countryName(a.countryIso).localeCompare(countryName(b.countryIso)) || byName(a, b));
    if (sort === 'oldest') return visits.slice();               // the store keeps them oldest first
    return visits.slice().reverse();
  }

  function row(v) {
    const place = `${regionName(v.regionId)} · ${countryName(v.countryIso)}`;
    return el('li', { className: 'city-row' },
      el('div', { className: 'city-row__text' },
        el('span', { className: 'city-row__name', text: v.name }),
        el('span', { className: 'city-row__place', text: place }),
        el('span', { className: 'city-row__date', text: `Added ${formatDate(v.addedAt)}` })),
      el('div', { className: 'city-row__actions' },
        el('button', { type: 'button', className: 'button button--quiet button--small', 'aria-label': `Show ${v.name} on the map`, onClick: () => ctx.showOnMap(v) }, slot('map', 20), el('span', { text: 'Show on map' })),
        el('button', { type: 'button', className: 'icon-button city-row__remove', 'aria-label': `Remove ${v.name}`, title: 'Remove', onClick: () => remove(v) },
          slot('close', 16))));
  }

  async function remove(v) {
    const removed = await ctx.store.remove(v.cityId);
    if (removed) ctx.toast.show(`Removed ${removed.name}`, { label: 'Undo', onClick: () => ctx.store.restore(removed.cityId) });
  }

  function renderList() {
    const all = ctx.store?.visits ?? [];
    renderContinentOptions(all);
    const onContinent = all.filter((v) => !continent || continentOf(v.countryIso)?.slug === continent);
    renderCountryOptions(onContinent);
    const q = normalize(query);
    const filtered = onContinent.filter((v) => (!country || v.countryIso === country) && (!q || normalize(`${v.name} ${regionName(v.regionId)} ${countryName(v.countryIso)}`).includes(q)));
    const shown = sorted(filtered).slice(0, limit);
    list.replaceChildren(...shown.map(row));
    more.hidden = filtered.length <= shown.length;
    empty.hidden = all.length > 0;
    search.closest('.toolbar').hidden = all.length === 0;
    listStatus.textContent = !all.length ? '' : (q || country || continent) ? `${plural(filtered.length, 'city', 'cities')} found` : '';
    citiesTitle.textContent = all.length ? `Cities (${formatNumber(all.length)})` : 'Cities';
  }

  return { root, render: renderList };
}

function slot(name, size) {
  const span = el('span', { className: 'icon-slot' });
  span.innerHTML = icon(name, size);
  return span;
}
