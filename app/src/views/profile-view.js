// Profile (D49): appearance, units, home city, your data (export, import, where it's kept),
// and about & credits. Sign-in and account deletion arrive with accounts in MVP phase 4.
import { toExportJson, toExportCsv, parseImport, MAX_IMPORT_BYTES } from '../../../shared/transfer.ts';
import { createSegmented } from '../ui/segmented.js';
import { createSearchBox } from '../ui/search-box.js';
import { el, plural, formatNumber } from '../ui/format.js';
import { DATA_VERSION } from '../config.js';

const CREDITS = [
  ['Region and country borders', '© OpenStreetMap contributors, Overture Maps Foundation', 'ODbL 1.0', 'https://www.openstreetmap.org/copyright'],
  ['Cities, populations and names', '© GeoNames', 'CC BY 4.0', 'https://www.geonames.org'],
  ['Lakes and rivers', 'Natural Earth', 'Public domain', 'https://www.naturalearthdata.com'],
  ['Satellite pictures', 'NASA Blue Marble, NASA Earth Observatory and GIBS', 'Public domain', 'https://visibleearth.nasa.gov/collection/1484/blue-marble'],
  ['Sharp satellite tiles', 'ESA WorldCover project 2021, contains modified Copernicus Sentinel data (2021) processed by the ESA WorldCover consortium', 'CC BY 4.0', 'https://esa-worldcover.org'],
  ['Fonts', 'Inter, Utmark Display (based on Inter), Geist Mono', 'SIL Open Font License', 'https://openfontlicense.org'],
  ['Map engine', 'MapLibre GL JS', 'BSD-3-Clause', 'https://maplibre.org'],
];

export function createProfileView(root, ctx) {
  // ctx: { store, profile, storageKind, index, getMeta, metaReady, getFlags, flagsReady, toast, appVersion }
  const title = el('h1', { className: 'view__title', id: 'profile-title', tabindex: '-1', text: 'Profile' });
  const flagCredits = el('div', {});

  // ---------- appearance ----------
  const themeRoot = el('div');
  const unitsRoot = el('div');
  const theme = createSegmented(themeRoot, { label: 'Theme', value: ctx.profile.profile.theme,
    options: [['system', 'Device'], ['light', 'Light'], ['dark', 'Dark']], onChange: (v) => ctx.profile.update({ theme: v }) });
  const units = createSegmented(unitsRoot, { label: 'Distance units', value: ctx.profile.profile.units,
    options: [['km', 'Kilometres'], ['mi', 'Miles']], onChange: (v) => ctx.profile.update({ units: v }) });

  // ---------- home city ----------
  const homeValue = el('p', { className: 'setting__value' });
  const homeClear = el('button', { type: 'button', className: 'button button--quiet button--small', text: 'Clear', onClick: () => ctx.profile.update({ homeCityId: null, homeCityLabel: null }) });
  const homeSearch = el('div', { className: 'search search--inline' },
    el('input', { id: 'home-search-input', type: 'search', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'home-search-results',
      autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'Search for your home city', 'aria-label': 'Home city' }),
    el('button', { type: 'button', className: 'search__clear icon-button', 'aria-label': 'Clear search', hidden: true, text: '×' }),
    el('ul', { id: 'home-search-results', className: 'search__results', role: 'listbox', 'aria-label': 'Cities', hidden: true, dataset: { optPrefix: 'home-opt' } }),
    el('p', { className: 'search__status visually-hidden', 'aria-live': 'polite' }));
  createSearchBox(homeSearch, {
    index: ctx.index,
    isVisited: (id) => ctx.store.has(id),
    hotkey: () => false,
    onPick: (s) => ctx.profile.update({ homeCityId: s.cityId, homeCityLabel: s.label }),
  });

  // ---------- your data ----------
  const storageLine = el('p', { className: 'setting__value' });
  const importInput = el('input', { type: 'file', accept: '.json,.csv,application/json,text/csv', className: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true',
    onChange: (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importFile(f); } });
  const importResult = el('p', { className: 'setting__result', role: 'status' });
  const exportJson = el('button', { type: 'button', className: 'button button--quiet', text: 'Export (JSON)', onClick: () => download('json') });
  const exportCsv = el('button', { type: 'button', className: 'button button--quiet', text: 'Export for spreadsheets (CSV)', onClick: () => download('csv') });
  const importButton = el('button', { type: 'button', className: 'button button--quiet', text: 'Import a file…', onClick: () => importInput.click() });

  root.append(el('div', { className: 'view__inner' },
    el('header', { className: 'view__header' }, title),

    el('section', { className: 'panel', 'aria-labelledby': 'p-appearance' },
      el('h2', { className: 'panel__title', id: 'p-appearance', text: 'Appearance' }),
      el('div', { className: 'panel__body' },
        setting('Theme', 'Device follows your phone or computer.', themeRoot),
        setting('Distance', null, unitsRoot))),

    el('section', { className: 'panel', 'aria-labelledby': 'p-home' },
      el('h2', { className: 'panel__title', id: 'p-home', text: 'Home city' }),
      el('div', { className: 'panel__body' },
        el('p', { className: 'panel__text', text: 'Optional. Statistics will use it later, for example to show how far you’ve travelled from home.' }),
        el('div', { className: 'setting__row' }, homeValue, homeClear),
        homeSearch)),

    el('section', { className: 'panel', 'aria-labelledby': 'p-data' },
      el('h2', { className: 'panel__title', id: 'p-data', text: 'Your data' }),
      el('div', { className: 'panel__body' },
        storageLine,
        el('div', { className: 'button-row' }, exportJson, exportCsv, importButton, importInput),
        el('p', { className: 'panel__text', text: 'Importing adds cities from a Utmark export to your list. Cities you already have are skipped; nothing is deleted.' }),
        importResult)),

    el('section', { className: 'panel', 'aria-labelledby': 'p-about' },
      el('h2', { className: 'panel__title', id: 'p-about', text: 'About and credits' }),
      el('div', { className: 'panel__body' },
        el('p', { className: 'panel__text', text: 'Utmark turns the cities you’ve visited into filled-in regions on a world map. Your cities are saved only on this device unless you export them.' }),
        el('dl', { className: 'credits' }, CREDITS.flatMap(([what, who, licence, href]) => [
          el('dt', { text: what }),
          el('dd', {}, el('a', { href, target: '_blank', rel: 'noopener', text: who }), ` · ${licence}`),
        ])),
        flagCredits,
        el('p', { className: 'panel__meta', text: `App ${ctx.appVersion} · map data ${DATA_VERSION}` })))));

  // Flag credits (D64), generated from the flag list of the current map data; filled in once it loads.
  function renderFlagCredits() {
    const flags = ctx.getFlags?.();
    if (!flags?.sources || flagCredits.dataset.ready) return;
    flagCredits.dataset.ready = '1';
    const entries = Object.entries(flags.flags);
    const regionFlags = entries.filter(([code]) => code.includes('-'));
    const sets = Object.values(flags.sources ?? {});
    const list = el('ul', { className: 'credits__list' });
    const details = el('details', { className: 'credits__more' },
      el('summary', { text: `All ${formatNumber(regionFlags.length)} region flags: authors and licences` }), list);
    details.addEventListener('toggle', () => {
      if (!details.open || list.childElementCount) return;
      const names = ctx.getMeta()?.regions ?? {};
      const rows = regionFlags
        .map(([code, f]) => ({ name: names[code]?.name ?? code, ...f }))
        .sort((a, b) => a.name.localeCompare(b.name));
      list.append(...rows.map((f) => el('li', {},
        `${f.name}: `, el('a', { href: f.page, target: '_blank', rel: 'noopener', text: f.author }), ` · ${f.licence}`)));
    });
    flagCredits.replaceChildren(
      el('dl', { className: 'credits' },
        ...sets.flatMap((src) => [el('dt', { text: 'Country flags' }),
          el('dd', {}, el('a', { href: src.url, target: '_blank', rel: 'noopener', text: src.name }), ` · ${src.licence}`)]),
        ...(regionFlags.length ? [el('dt', { text: 'Region flags' }),
          el('dd', { text: 'Wikimedia Commons contributors · public domain, CC0, CC BY and CC BY-SA' })] : [])),
      regionFlags.length ? details : '');
  }

  function setting(label, hint, control) {
    return el('div', { className: 'setting' },
      el('div', { className: 'setting__text' }, el('span', { className: 'setting__label', text: label }), hint ? el('span', { className: 'setting__hint', text: hint }) : null),
      control);
  }

  function render() {
    renderFlagCredits();
    const p = ctx.profile.profile;
    theme.set(p.theme);
    units.set(p.units);
    homeValue.textContent = p.homeCityLabel ?? 'Not set';
    homeValue.classList.toggle('is-empty', !p.homeCityId);
    homeClear.hidden = !p.homeCityId;
    const n = ctx.store.visits.length;
    storageLine.textContent = ctx.store.storageKind === 'memory'
      ? `${plural(n, 'city', 'cities')}, not saved: this browser isn’t keeping data (private browsing?). Export before you close the tab.`
      : `${plural(n, 'city', 'cities')}, saved on this device.`;
    exportJson.disabled = exportCsv.disabled = n === 0;
  }

  function download(kind) {
    const meta = ctx.getMeta();
    const date = new Date().toISOString().slice(0, 10);
    const [text, type] = kind === 'json'
      ? [toExportJson(ctx.store.records, { dataVersion: DATA_VERSION, profile: ctx.profile.profile }), 'application/json']
      : [toExportCsv(ctx.store.records, { region: (id) => meta?.regions?.[id]?.name ?? id, country: (cc) => meta?.countries?.[cc]?.name ?? cc }), 'text/csv'];
    const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
    const a = el('a', { href: url, download: `utmark-cities-${date}.${kind}` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function importFile(file) {
    importResult.className = 'setting__result';
    if (file.size > MAX_IMPORT_BYTES) return showResult('This file is too big to be a Utmark export.', true);
    importResult.textContent = 'Importing…';
    try {
      const parsed = parseImport(await file.text());
      if (!parsed.cities.length) return showResult(parsed.skipped ? `No cities could be read from this file (${plural(parsed.skipped, 'row', 'rows')} skipped).` : 'This file has no cities in it.', true);
      const r = await ctx.store.importMany(parsed.cities, { recheck: parsed.dataVersion !== DATA_VERSION });
      const parts = [`${plural(r.added, 'city', 'cities')} added`];
      if (r.alreadySaved) parts.push(`${formatNumber(r.alreadySaved)} already on your list`);
      if (parsed.skipped) parts.push(`${plural(parsed.skipped, 'row', 'rows')} skipped (not a valid city)`);
      showResult(`${parts.join(', ')}.`, false);
    } catch (err) {
      console.warn('[import]', err);
      showResult(err instanceof Error && err.message ? err.message : 'This file couldn’t be imported.', true);
    }
  }
  function showResult(text, isError) {
    importResult.textContent = text;
    importResult.classList.toggle('is-error', isError);
  }

  let unsubs = [];
  return {
    show() {
      root.hidden = false;
      document.title = 'Profile · Utmark';
      render();
      ctx.flagsReady?.().then(renderFlagCredits, () => {});   // flag credits appear once the flag list is in
      if (!unsubs.length) unsubs = [ctx.profile.subscribe(render), ctx.store.subscribe(render)];
    },
    hide() { root.hidden = true; for (const u of unsubs) u(); unsubs = []; },
    focus() { title.focus(); },
  };
}
