// Stats (/stats): "How far have I got?" on one page, without inner tabs (D88), in the look of D94-D97.
// Every number comes from shared/stats.ts. The drawings load as you scroll to them, so the page
// itself is there at once however much you've travelled.
import { overview, records, displayPercent } from '../../../shared/stats.ts';
import { deriveVisited, regionSteps } from '../../../shared/visits.ts';
import { loadBigCities, loadContinentMap, loadOutline } from '../data/meta.js';
import { distance, el, formatNumber, plural } from '../ui/format.js';
import { icon } from '../ui/icons.js';
import { continentPicture, countryPicture } from '../ui/small-map.js';
import { progressBar, placesLink } from './parts.js';

const APART = 0.2;                   // --map-apart in tokens.css: the room a pulled-apart country needs
const ORDER = ['europe', 'asia', 'africa', 'north-america', 'south-america', 'oceania', 'antarctica'];
const NS = 'http://www.w3.org/2000/svg';

export function createStatsView(root, ctx) {
  // ctx: { store, getMeta: () => meta|null, metaReady: () => Promise<meta>, getUnits, addCity() }
  const title = el('h1', { className: 'view__title', id: 'stats-title', tabindex: '-1', text: 'Stats' });
  const page = el('div', { className: 'stats' });
  root.classList.add('view--wide');
  root.append(el('div', { className: 'view__inner' }, el('header', { className: 'view__header' }, title), page));
  let unsubscribe = null;
  let people = null;                 // sizes of the world's larger cities, for one of the records

  // ---------- drawings that load when you get near them ----------
  let seen = null;
  const waiting = new Map();
  /** Loads a file and draws with it once `node` is about to be on screen. Without it the numbers still stand. */
  function whenSeen(node, load, draw) {
    waiting.set(node, () => load().then((data) => { if (node.isConnected) draw(data); }).catch((err) => console.warn('[stats]', err)));
    seen.observe(node);
  }
  function watch() {
    seen?.disconnect();
    waiting.clear();
    seen = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        seen.unobserve(target);
        waiting.get(target)?.();
        waiting.delete(target);
      }
    }, { root, rootMargin: '300px' });
  }

  const section = (id, heading, note, ...children) => el('section', { 'aria-labelledby': id },
    el('h2', { className: 'stats__title', id, text: heading }), note ? el('p', { className: 'stats__note', text: note }) : null, ...children);

  // ---------- blocks ----------
  const emptyState = () => el('section', { className: 'panel' }, el('div', { className: 'empty' },
    el('p', { className: 'empty__title', text: 'No cities yet' }),
    el('p', { className: 'empty__text', text: 'Add the first city you’ve visited, and your countries, regions and records appear here.' }),
    el('a', { className: 'button button--primary', href: '/', dataset: { route: '' }, text: 'Go to the map' })));

  function headline({ totals, totalCountries, landShare }) {
    const item = (value, label) => el('div', { className: 'figures__item' }, el('dt', { text: label }), el('dd', { text: value }));
    const figure = formatNumber(totals.countries);
    const node = el('section', { className: 'headline', 'aria-label': 'Countries' },
      placesLink('', { className: 'headline__link' },
        el('span', { className: 'headline__figure', text: figure }), ' ',
        el('span', { className: 'headline__label', text: `of ${totalCountries} countries${totals.territories ? `, and ${plural(totals.territories, 'territory', 'territories')}` : ''}` })),
      progressBar(totals.countries, totalCountries),
      el('dl', { className: 'figures' },
        item(formatNumber(totals.regions), totals.regions === 1 ? 'region' : 'regions'),
        item(formatNumber(totals.cities), totals.cities === 1 ? 'city' : 'cities'),
        item(landShare > 0 && landShare < 0.005 ? '<1%' : `${displayPercent(landShare, 1)}%`, 'of the world’s land')));
    node.style.setProperty('--digits', figure.length);
    return node;
  }

  function newestCard({ regionId, row }, meta, shades) {
    const togo = row.totalRegions - row.visitedRegions;
    const map = el('span', { className: 'newest-card__map' });
    whenSeen(map, () => loadOutline(row.countryIso), (outline) => map.replaceChildren(countryPicture(outline, shades, { apart: Object.keys(outline.regions).length > 1 ? APART : 0 })));
    return placesLink(`/${row.countryIso}`, { className: 'newest-card', dataset: { continent: row.continent?.slug ?? '' } },
      el('span', { className: 'newest-card__title', text: `${meta.regions[regionId]?.name ?? regionId} is the newest` }), map,
      el('span', { className: 'newest-card__count' },
        el('span', { className: 'newest-card__figure', text: formatNumber(row.visitedRegions) }), ' ',
        togo > 0 ? `down, ${formatNumber(togo)} to go in ${row.name}` : `${row.totalRegions === 1 ? 'region' : 'regions'}, all done in ${row.name}`));
  }

  function continents(o, shades) {
    const cards = ORDER.map((slug) => o.continents.find((c) => c.continent.slug === slug)).filter((c) => c.totalCountries || c.cities);
    return section('stats-continents', `${o.continents.filter((c) => c.cities).length} of ${o.continents.length} continents`, null,
      el('ul', { className: 'continent-cards' }, ...cards.map((c) => {
        const { slug, name } = c.continent;
        const map = el('span', { className: 'continent-card__map' });
        // Antarctica has no countries and no map of its own among the continents: it is drawn as a country.
        if (c.totalCountries) whenSeen(map, () => loadContinentMap(slug), (data) => map.replaceChildren(continentPicture(data, shades)));
        else whenSeen(map, () => loadOutline('AQ'), (data) => map.replaceChildren(countryPicture(data, shades)));
        const unit = c.totalCountries ? `countries${c.territories ? `, ${plural(c.territories, 'territory', 'territories')}` : ''}` : c.cities === 1 ? 'place' : 'places';
        return el('li', {}, placesLink(`/${slug}`, { className: 'continent-card', dataset: { continent: slug } }, map,
          el('span', { className: 'continent-card__name', text: name }), ' ',
          el('span', { className: 'continent-card__count' }, el('b', { text: c.totalCountries ? `${c.countries} of ${c.totalCountries}` : formatNumber(c.cities) }), ' ', unit)));
      })));
  }

  function almost({ almostThere }, shades) {
    if (!almostThere.length) return null;
    return section('stats-almost', 'Almost there', 'Countries you are closest to finishing.',
      el('ul', { className: 'plain-list' }, ...almostThere.map(({ row, missing }) => {
        const thumb = el('span', { className: 'country-thumb', dataset: { continent: row.continent?.slug ?? '' } });
        whenSeen(thumb, () => loadOutline(row.countryIso), (outline) => thumb.replaceChildren(countryPicture(outline, shades)));
        return el('li', {}, placesLink(`/${row.countryIso}`, { className: 'list-row list-row--link country-row' }, thumb,
          el('span', { className: 'list-row__text' },
            el('span', { className: 'list-row__title', text: row.name }),
            el('span', { className: 'list-row__meta', text: missing.length <= 2 ? `Only ${missing.map((m) => m.name).join(' and ')} left` : `${missing.length} regions left` })),
          el('span', { className: 'list-row__figure', text: `${row.visitedRegions} of ${row.totalRegions}` })));
      })));
  }

  function recordList(visits, meta) {
    const r = records(visits, people);
    if (!r) return null;
    const country = (cc) => meta.countries[cc]?.name ?? cc;
    const latitude = ({ lat, countryIso }) => `${country(countryIso)}, ${Math.abs(lat).toFixed(1)}° ${lat < 0 ? 'S' : 'N'}`;
    const far = distance(r.furthest.km, ctx.getUnits());
    const item = (label, value, detail) => el('div', { className: 'records__item' },
      el('dt', { text: label }), el('dd', { className: 'records__value', text: value }), el('dd', { text: detail }));
    const busiest = r.busiestRegion && meta.regions[r.busiestRegion.regionId];
    const size = r.biggest && (r.biggest.people >= 1e6 ? `${(r.biggest.people / 1e6).toFixed(1)} million` : formatNumber(r.biggest.people));
    return section('stats-records', 'Records', 'The edges of where you have been.', el('dl', { className: 'records' },
      item('Furthest north', r.northernmost.name, latitude(r.northernmost)),
      item('Furthest south', r.southernmost.name, latitude(r.southernmost)),
      item('Furthest apart', `${r.furthest.from.name} and ${r.furthest.to.name}`, `${far.value} ${far.unit}`),
      r.biggest && item('Biggest city', r.biggest.visit.name, `${country(r.biggest.visit.countryIso)}, ${size} people`),
      busiest && item('Most cities in one region', busiest.name, `${country(busiest.cc)}, ${plural(r.busiestRegion.cities, 'city', 'cities')}`)));
  }

  function wall({ regions, newest, continents: progress }, meta) {
    const slugOf = new Map(progress.flatMap(({ continent }) => [...continent.un, ...continent.other].map((cc) => [cc, continent.slug])));
    const sorted = [...regions].sort((a, b) => ORDER.indexOf(slugOf.get(a.countryIso)) - ORDER.indexOf(slugOf.get(b.countryIso)));
    const cells = sorted.map(({ regionId, countryIso }) => {
      const name = [...new Set([meta.regions[regionId]?.name ?? regionId, meta.countries[countryIso]?.name ?? countryIso])].join(', ');
      const link = placesLink(`/${countryIso}`, { className: 'wall__cell', 'aria-label': name, title: name, dataset: { continent: slugOf.get(countryIso) ?? '' } });
      if (regionId === newest?.regionId) link.dataset.newest = '';
      whenSeen(link, () => loadOutline(countryIso), (outline) => {
        const mark = outline.regions[regionId]?.mark;
        if (!mark) return;
        const svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
        svg.setAttribute('viewBox', '0 0 60 40');
        svg.setAttribute('aria-hidden', 'true');
        path.setAttribute('d', mark);
        svg.append(path);
        link.replaceChildren(svg);
      });
      return el('li', {}, link);
    });
    const add = el('button', { type: 'button', className: 'wall__cell wall__cell--add', 'aria-label': 'Add the next one', title: 'Add the next one', onClick: () => ctx.addCity() });
    add.innerHTML = icon('plus');
    const block = section('stats-wall', regions.length === 1 ? 'Your first region' : `All ${formatNumber(regions.length)} regions`, null,
      el('ul', { className: 'wall__grid' }, ...cells, el('li', {}, add)));
    block.classList.add('wall');
    return block;
  }

  // ---------- page ----------
  function render() {
    const visits = ctx.store?.visits ?? [];
    watch();
    if (!visits.length) { page.replaceChildren(emptyState()); return; }
    const meta = ctx.getMeta();
    if (!meta) { page.replaceChildren(el('p', { className: 'list-status', role: 'status', text: 'Loading your stats…' })); return; }
    const o = overview(visits, meta);
    const shades = new Map(regionSteps(deriveVisited(visits)));
    if (o.newest) shades.set(o.newest.regionId, 'newest');
    const lists = [almost(o, shades), recordList(visits, meta)].filter(Boolean);
    page.replaceChildren(...[
      el('div', { className: 'stats__pair' }, headline(o), o.newest && newestCard(o.newest, meta, shades)),
      continents(o, shades),
      lists.length ? el('div', { className: 'stats__pair stats__pair--lists' }, ...lists) : null,
      wall(o, meta)].filter(Boolean));
  }
  const redraw = () => { if (!root.hidden) render(); };

  return {
    show() {
      root.hidden = false;
      document.title = 'Stats · Utmark';
      render();
      root.scrollTop = 0;
      unsubscribe ??= ctx.store?.subscribe(redraw) ?? null;
      // Names arrive after the map, city sizes after that; draw again once they're here.
      if (!ctx.getMeta()) ctx.metaReady().then(redraw).catch(() => {});
      if (!people) loadBigCities().then((list) => { people = list; redraw(); }).catch((err) => console.warn('[stats]', err));
    },
    hide() { root.hidden = true; seen?.disconnect(); unsubscribe?.(); unsubscribe = null; },
    focus() { title.focus(); },
  };
}
