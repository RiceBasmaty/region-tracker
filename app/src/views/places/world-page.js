// World (/places): "Where exactly have I been?" All 193 UN member states, as a grid of
// squares by continent or as a sortable table. Territories sit apart (D16).
import { CONTINENTS } from '../../../../shared/continents.ts';
import { continentProgress, countryRows, EXPLORED_STEPS, findCountries, visitedFirst } from '../../../../shared/stats.ts';
import { createSegmented } from '../../ui/segmented.js';
import { PHONE } from '../../ui/screen.js';
import { createCountryCards } from './country-cards.js';
import { el, formatNumber, plural } from '../../ui/format.js';
import { countryFlag, panel, progressBar, placesLink } from '../parts.js';

// How the countries are shown; remembered on this device.
const MODES = [['codes', 'Codes'], ['flags', 'Flags'], ['table', 'Table']];
const KEY = 'rt.countries';
const savedMode = () => { try { const v = localStorage.getItem(KEY); return MODES.some(([m]) => m === v) ? v : 'codes'; } catch { return 'codes'; } };

const regionsText = (r) => (r.cities ? `${r.visitedRegions} of ${plural(r.totalRegions, 'region', 'regions')}` : 'not visited yet');

// Table columns: how to sort, and which direction comes first.
const COLUMNS = [
  { key: 'name', label: 'Country', first: 1, compare: (a, b) => a.name.localeCompare(b.name) },
  { key: 'regions', label: 'Regions', first: -1, compare: (a, b) => a.visitedRegions - b.visitedRegions },
  { key: 'percent', label: 'Explored', first: -1, compare: (a, b) => a.percent - b.percent },
  { key: 'cities', label: 'Cities', first: -1, compare: (a, b) => a.cities - b.cities },
];

export function createWorldPage(ctx) {
  let mode = savedMode();
  let query = '';
  let sort = { key: 'percent', dir: -1 };
  let visitedOnly = true;
  let rows = [];
  let picked = null;           // phones: the one continent to show
  let shownRoute = null;

  // ---------- grid ----------
  // The headings stay the same elements between redraws, so focus and scroll targets survive.
  const headings = new Map(CONTINENTS.map((c) => [c.slug, el('h2', { className: 'world__title', id: `world-${c.slug}`, tabindex: '-1', text: c.name })]));
  const legend = el('div', { className: 'legend', role: 'img', 'aria-label': 'Square shade: share of the country’s regions you’ve visited, in three steps: up to 33, 66 and 100 percent.' },
    el('span', { className: 'legend__title', text: 'Regions explored' }),
    el('ol', { className: 'legend__steps' }, ...EXPLORED_STEPS.map((label, i) => el('li', { className: `legend__step legend__step--${i + 1}` }, el('i'), label.split('–')[1]))));
  const grid = el('div', { className: 'world' });
  grid.addEventListener('keydown', moveInGrid);

  // One Tab stop per continent; arrow keys move between its countries.
  function moveInGrid(e) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const now = e.target.closest?.('.square');
    if (!now || (!step && e.key !== 'Home' && e.key !== 'End')) return;
    e.preventDefault();
    const all = [...now.closest('.squares').querySelectorAll('.square')];
    const next = e.key === 'Home' ? all[0] : e.key === 'End' ? all.at(-1) : all[all.indexOf(now) + step];
    if (!next) return;
    now.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }

  function square(r, i) {
    const label = `${r.name}, ${regionsText(r)}`;
    return el('li', {}, placesLink(`/${r.countryIso}`, { className: 'square', title: label, 'aria-label': label, tabindex: i ? '-1' : '0', dataset: { route: '', step: String(r.step) } },
      mode === 'flags' ? countryFlag(r.countryIso, ctx.getFlags(), 'square') : el('span', { 'aria-hidden': 'true', text: r.countryIso })));
  }

  function renderGrid() {
    // Continents too: the ones you've been to first, then by name.
    const continents = visitedFirst(continentProgress(rows), (c) => c.continent.name);
    grid.replaceChildren(...continents.filter((c) => !picked || c.continent.slug === picked).map((c) => {
      const mine = visitedFirst(rows.filter((r) => r.isUnMember && r.continent === c.continent), (r) => (mode === 'flags' ? r.name : r.countryIso));
      return el('section', { className: 'world__continent', 'aria-labelledby': `world-${c.continent.slug}` },
        el('div', { className: 'world__header' }, headings.get(c.continent.slug),
          el('span', { className: 'world__count', text: mine.length ? `${c.countries} of ${c.totalCountries}` : c.cities ? 'Visited' : 'Not visited yet' })),
        mine.length ? el('ul', { className: 'squares' }, ...mine.map(square))
          : el('p', { className: 'list-status', text: 'No countries here. Antarctica counts as a territory.' }));
    }));
  }

  // ---------- table ----------
  const head = el('tr', {}, ...COLUMNS.map((c) => el('th', { scope: 'col', dataset: { key: c.key } },
    el('button', { type: 'button', className: 'table__sort', text: c.label, onClick: () => {
      sort = { key: c.key, dir: sort.key === c.key ? -sort.dir : c.first };
      renderTable();
    } }))));
  const tbody = el('tbody');
  const tableEmpty = el('p', { className: 'list-status', text: 'No countries visited yet.' });
  const table = el('table', { className: 'table' }, el('caption', { className: 'visually-hidden', text: 'Countries and how much of each you’ve visited' }), el('thead', {}, head), tbody);
  const visitedSwitch = el('input', { type: 'checkbox', className: 'switch', id: 'world-visited-only', role: 'switch', checked: true, onChange: (e) => { visitedOnly = e.target.checked; renderTable(); } });
  const tablePanel = el('section', { className: 'panel', 'aria-label': 'Countries table' },
    el('div', { className: 'table-options' }, el('label', { for: 'world-visited-only', text: 'Only countries I’ve visited' }), visitedSwitch),
    table, tableEmpty);

  function renderTable() {
    const { compare } = COLUMNS.find((c) => c.key === sort.key);
    const shown = rows.filter((r) => r.isUnMember && (!visitedOnly || r.cities) && (!picked || r.continent?.slug === picked)).sort((a, b) => compare(a, b) * sort.dir || b.cities - a.cities || a.name.localeCompare(b.name));
    for (const th of head.children) {
      if (th.dataset.key === sort.key) th.setAttribute('aria-sort', sort.dir > 0 ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    }
    tbody.replaceChildren(...shown.map((r) => el('tr', {},
      el('th', { scope: 'row' }, placesLink(`/${r.countryIso}`, { className: 'table__country' }, countryFlag(r.countryIso, ctx.getFlags()), el('span', { text: r.name }))),
      el('td', { text: `${r.visitedRegions} / ${r.totalRegions}` }),
      el('td', {}, el('span', { className: 'table__percent' }, progressBar(r.visitedRegions, r.totalRegions), el('span', { text: `${r.percent}%` }))),
      el('td', { text: formatNumber(r.cities) }))));
    table.hidden = !shown.length;
    tableEmpty.hidden = shown.length > 0;
  }

  // ---------- territories ----------
  const territories = el('div');
  const countryRow = (r, figure) => el('li', {}, placesLink(`/${r.countryIso}`, { className: 'list-row list-row--link' },
    countryFlag(r.countryIso, ctx.getFlags()),
    el('span', { className: 'list-row__text' }, el('span', { className: 'list-row__title', text: r.name }), el('span', { className: 'list-row__meta', text: r.cities ? regionsText(r) : 'Not visited yet' })),
    el('span', { className: 'list-row__figure', text: figure })));
  function renderTerritories() {
    const been = rows.filter((r) => !r.isUnMember && r.cities);
    territories.replaceChildren(...(been.length ? [panel('world-territories', 'Territories',
      el('p', { className: 'list-status', text: 'Places outside the 193 UN member states. They don’t count toward your countries.' }),
      el('ul', { className: 'plain-list' }, ...been.map((r) => countryRow(r, plural(r.cities, 'city', 'cities')))))] : []));
  }

  // ---------- find a country ----------
  const field = el('input', { type: 'search', className: 'field field--block world__search', placeholder: 'Find a country', 'aria-label': 'Find a country', autocomplete: 'off', spellcheck: false, enterkeyhint: 'go',
    onInput: (e) => { query = e.target.value; renderFound(); },
    onKeydown: (e) => { if (e.key === 'Enter') found.querySelector('a')?.click(); } });
  const foundStatus = el('p', { className: 'list-status', role: 'status' });
  const found = el('ul', { className: 'plain-list' });
  const foundPanel = el('section', { className: 'panel', 'aria-label': 'Countries found', hidden: true }, el('div', { className: 'panel__body' }, found), foundStatus);
  /** While you type, the matches take the place of everything else on the page. */
  function renderFound() {
    const on = Boolean(query.trim());
    foundPanel.hidden = !on;
    everything.hidden = on;
    if (!on) return;
    const hits = findCountries(rows, query, ctx.getMeta()?.countries);
    found.replaceChildren(...hits.map((r) => countryRow(r, r.cities ? plural(r.cities, 'city', 'cities') : '')));
    found.hidden = !hits.length;
    foundStatus.textContent = hits.length ? '' : `No country called “${query.trim()}”.`;
  }

  // ---------- page ----------
  const toggle = el('div');
  const gridPart = el('div', { className: 'stats-page' }, legend, grid);
  const segmented = createSegmented(toggle, { label: 'Show countries as', value: mode, options: MODES, onChange(v) {
    mode = v;
    try { localStorage.setItem(KEY, v); } catch { /* private mode */ }
    renderGrid();
    showMode();
  } });
  const summary = el('p', { className: 'world__summary' });
  const cards = createCountryCards({ onContinent(slug) { picked = slug; draw(); ctx.toTop(); } });
  const everything = el('div', { className: 'stats-page' }, cards.root, el('div', { className: 'world__bar' }, summary, toggle), gridPart, tablePanel, territories);
  const content = el('div', { className: 'stats-page' }, field, foundPanel, everything);
  const loading = el('p', { className: 'list-status', role: 'status', text: 'Loading countries…' });
  const root = el('div', {}, loading, content);

  function showMode() {
    gridPart.hidden = mode === 'table';
    tablePanel.hidden = mode !== 'table';
  }

  return {
    root,
    heading: (slug) => (PHONE.matches && cards.heading(slug)) || (headings.get(slug) ?? null),
    render(route) {
      // Phones: a continent's address shows that continent alone.
      if (route !== shownRoute || !PHONE.matches) picked = (PHONE.matches && route.continent) || null;
      shownRoute = route;
      const meta = ctx.getMeta();
      loading.hidden = Boolean(meta);
      content.hidden = !meta;
      if (!meta) return;
      if (route.continent && mode === 'table') { mode = 'codes'; segmented.set(mode); }   // the address points at a grid section
      rows = countryRows(ctx.store?.visits ?? [], meta.countries);
      draw();
    },
  };

  function draw() {
    const un = rows.filter((r) => r.isUnMember);
    summary.textContent = `${un.filter((r) => r.cities).length} of ${un.length} countries`;
    renderGrid();
    renderTable();
    renderTerritories();
    if (PHONE.matches) cards.render({ rows, progress: continentProgress(rows), visits: ctx.store?.visits ?? [], flags: ctx.getFlags(), picked });
    renderFound();
    showMode();
  }
}
