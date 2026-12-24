// Stats (/stats): "How far have I got?" on one page, without inner tabs (D88). Blocks lead to Places for the detail.
import { overview } from '../../../shared/stats.ts';
import { el, formatDate, formatNumber, plural } from '../ui/format.js';
import { countryFlag, panel, progressBar, statTile, placesLink } from './parts.js';

const ALMOST_MAX = 4;

export function createStatsView(root, ctx) {
  // ctx: { store, getMeta: () => meta|null, metaReady: () => Promise<meta>, getFlags, flagsReady }
  const title = el('h1', { className: 'view__title', id: 'stats-title', tabindex: '-1', text: 'Your travels' });
  const page = el('div', { className: 'stats-page' });
  root.append(el('div', { className: 'view__inner' }, el('header', { className: 'view__header' }, title), page));
  let unsubscribe = null;

  const emptyState = () => el('section', { className: 'panel' }, el('div', { className: 'empty' },
    el('p', { className: 'empty__title', text: 'No cities yet' }),
    el('p', { className: 'empty__text', text: 'Add the first city you’ve visited, and your countries, regions and records appear here.' }),
    el('a', { className: 'button button--primary', href: '/', dataset: { route: '' }, text: 'Go to the map' })));

  function headline(o) {
    const { totals } = o;
    const land = o.landShare * 100;
    return [
      placesLink('', { className: 'headline panel' },
        el('span', { className: 'headline__figure', text: formatNumber(totals.countries) }),
        el('span', { className: 'headline__label', text: `of ${o.totalCountries} countries` }),
        progressBar(totals.countries, o.totalCountries)),
      el('div', { className: 'tiles', role: 'list' },
        statTile(formatNumber(totals.regions), totals.regions === 1 ? 'region' : 'regions'),
        statTile(formatNumber(totals.cities), totals.cities === 1 ? 'city' : 'cities'),
        ...(totals.territories ? [statTile(formatNumber(totals.territories), totals.territories === 1 ? 'territory' : 'territories', totals.territories === 1 ? 'not counted as a country' : 'not counted as countries')] : []),
        statTile(land > 0 && land < 0.1 ? '<0.1%' : `${land.toFixed(1)}%`, 'of Earth’s land', 'in the regions you’ve visited')),
    ];
  }

  const continents = (o) => panel('stats-continents', 'Continents', el('ul', { className: 'continents' },
    ...o.continents.map((c) => {
      const count = c.totalCountries ? `${c.countries} of ${c.totalCountries}` : c.cities ? 'Visited' : 'Not visited yet';
      const extra = c.totalCountries && c.territories ? plural(c.territories, 'territory', 'territories') : '';
      return el('li', {}, placesLink(`/${c.continent.slug}`, { className: `continents__link${c.cities ? '' : ' is-empty'}` },
        el('span', { className: 'continents__name', text: c.continent.name }),
        el('span', { className: 'continents__count', text: extra ? `${count} · ${extra}` : count }),
        progressBar(c.totalCountries ? c.countries : c.cities, c.totalCountries || 1)));
    })));

  function highlightCards(o, meta) {
    const h = o.highlights;
    if (!h) return null;
    const countryName = (cc) => meta.countries[cc]?.name ?? cc;
    const card = (label, value, detail) => el('li', { className: 'tile' },
      el('span', { className: 'tile__label', text: label }),
      el('span', { className: 'highlight__value', text: value }),
      el('span', { className: 'tile__hint', text: detail }));
    const region = h.busiestRegion && meta.regions[h.busiestRegion.regionId];
    return panel('stats-highlights', 'Highlights', el('ul', { className: 'tiles tiles--wide' },
      card('Furthest north', h.northernmost.name, countryName(h.northernmost.countryIso)),
      card('Furthest south', h.southernmost.name, countryName(h.southernmost.countryIso)),
      h.mostRegions && card('Most regions', h.mostRegions.name, `${h.mostRegions.visitedRegions} of ${h.mostRegions.totalRegions} regions`),
      region && card('Most cities in one region', region.name, `${plural(h.busiestRegion.cities, 'city', 'cities')}, ${countryName(region.cc)}`)));
  }

  function almost(o) {
    if (!o.almostThere.length) return null;
    return panel('stats-almost', 'Almost there', el('ul', { className: 'plain-list' }, ...o.almostThere.slice(0, ALMOST_MAX).map(({ row, missing }) =>
      el('li', {}, placesLink(`/${row.countryIso}`, { className: 'list-row list-row--link' },
        countryFlag(row.countryIso, ctx.getFlags()),
        el('span', { className: 'list-row__text' },
          el('span', { className: 'list-row__title', text: row.name }),
          el('span', { className: 'list-row__meta', text: `Only ${missing.map((m) => m.name).join(' and ')} left` })),
        el('span', { className: 'list-row__figure', text: `${row.visitedRegions} / ${row.totalRegions}` }))))));
  }

  function recent(o, meta) {
    return panel('stats-recent', 'Recently added',
      el('ul', { className: 'plain-list' }, ...o.recent.map((v) => {
        const region = meta.regions[v.regionId]?.name ?? v.regionId;
        const country = meta.countries[v.countryIso]?.name ?? v.countryIso;
        return el('li', { className: 'list-row' },
          el('span', { className: 'list-row__text' },
            el('span', { className: 'list-row__title', text: v.name }),
            el('span', { className: 'list-row__meta', text: region === country ? country : `${region} · ${country}` })),
          el('span', { className: 'list-row__date', text: `Added ${formatDate(v.addedAt)}` }));
      })),
      placesLink('/list', { className: 'button button--quiet', text: 'See all cities' }));
  }

  function render() {
    const visits = ctx.store?.visits ?? [];
    if (!visits.length) { page.replaceChildren(emptyState()); return; }
    const meta = ctx.getMeta();
    if (!meta) { page.replaceChildren(el('p', { className: 'list-status', role: 'status', text: 'Loading your stats…' })); return; }
    const o = overview(visits, meta);
    page.replaceChildren(...[...headline(o), continents(o), highlightCards(o, meta), almost(o), recent(o, meta)].filter(Boolean));
  }
  const redraw = () => { if (!root.hidden) render(); };

  return {
    show() {
      root.hidden = false;
      document.title = 'Stats · Utmark';
      render();
      root.scrollTop = 0;
      unsubscribe ??= ctx.store?.subscribe(redraw) ?? null;
      // Names and flags arrive after the map; draw again once they're here.
      if (!ctx.getMeta()) ctx.metaReady().then(redraw).catch(() => {});
      if (!ctx.getFlags()) ctx.flagsReady().then(redraw);
    },
    hide() { root.hidden = true; unsubscribe?.(); unsubscribe = null; },
    focus() { title.focus(); },
  };
}
