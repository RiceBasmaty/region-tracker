// One continent (/places/europe, D103): its map with one big number, three figures, the countries
// you've been to and the ones still to go. All numbers come from shared/stats.ts continentDetail.
import { continentBySlug } from '../../../../shared/continents.ts';
import { continentDetail, displayPercent } from '../../../../shared/stats.ts';
import { deriveVisited, newestRegion, regionSteps } from '../../../../shared/visits.ts';
import { loadContinentMap } from '../../data/meta.js';
import { createContinentMap } from '../../ui/continent-map.js';
import { el, formatNumber, plural } from '../../ui/format.js';
import { createWhenSeen } from '../../ui/when-seen.js';
import { countryRow } from '../parts.js';

const FIRST_UNVISITED = 8;

export function createContinentPage(ctx) {
  let slug = null;
  let drawing = null;
  let failed = false;
  let detail = null;
  let all = false;             // every country still to go is shown

  const map = createContinentMap({
    describe(cc) {
      const row = [...detail.visited, ...detail.unvisited].find((r) => r.countryIso === cc);
      return { name: row?.name ?? ctx.getMeta().countries[cc]?.name ?? cc, text: row?.cities ? `${row.visitedRegions} of ${plural(row.totalRegions, 'region', 'regions')}` : 'Not visited yet' };
    },
    onOpen: (cc) => ctx.openCountry(cc),
  });
  const loading = el('p', { className: 'list-status', role: 'status', text: 'Loading the continent…' });
  const content = el('div', { className: 'country' });
  const root = el('div', {}, loading, content);
  const seen = createWhenSeen(null);

  function figures({ progress, visitedRegions, landShare }) {
    if (!progress.cities) return null;
    const item = (value, label) => el('div', { className: 'figures__item' }, el('dt', { text: label }), el('dd', { text: value }));
    return el('dl', { className: 'figures figures--even' },
      item(formatNumber(visitedRegions), visitedRegions === 1 ? 'region' : 'regions'),
      item(formatNumber(progress.cities), progress.cities === 1 ? 'city' : 'cities'),
      item(landShare < 0.005 ? '<1%' : `${displayPercent(landShare, 1)}%`, 'of the land'));
  }

  const section = (id, title, note, ...children) => el('section', { 'aria-labelledby': id },
    el('h2', { className: 'country__title', id, text: title }), note ? el('p', { className: 'country__note', text: note }) : null, ...children);

  function lists({ progress, visited, unvisited }, shades, anywhere) {
    const list = (rows, describe) => el('ul', { className: 'plain-list country-rows' }, ...rows.map((r) => countryRow(r, { ...describe(r), shades, whenSeen: seen.add })));
    const shown = all ? unvisited : unvisited.slice(0, FIRST_UNVISITED);
    return [
      visited.length ? section('continent-visited', 'Countries',
        `${progress.countries} of ${progress.totalCountries} visited${progress.territories ? `, and ${plural(progress.territories, 'territory', 'territories')}` : ''}.`,
        list(visited, (r) => ({ text: r.isUnMember ? plural(r.cities, 'city', 'cities') : `Territory, ${plural(r.cities, 'city', 'cities')}`, figure: `${r.visitedRegions} of ${r.totalRegions}` }))) : null,
      unvisited.length ? section('continent-to-go', `${unvisited.length} to go`,
        visited.length ? 'Closest to where you’ve been first.' : anywhere ? 'You haven’t been here yet. The closest to where you’ve been come first.' : 'You haven’t been here yet.',
        list(shown, (r) => ({ text: plural(r.totalRegions, 'region', 'regions') })),
        unvisited.length > FIRST_UNVISITED ? el('button', { type: 'button', className: 'link-button', 'aria-expanded': String(all), dataset: { key: 'all' },
          text: all ? 'Show fewer' : `Show all ${unvisited.length}`, onClick: () => { all = !all; draw(); content.querySelector('[data-key="all"]').focus({ preventScroll: true }); } }) : null) : null,
    ];
  }

  function draw() {
    const meta = ctx.getMeta();
    loading.hidden = Boolean(meta);
    content.hidden = !meta;
    if (!meta) return;
    const visits = ctx.store?.visits ?? [], continent = continentBySlug(slug);
    detail = continentDetail(visits, continent, meta);
    const shades = new Map(regionSteps(deriveVisited(visits)));
    const newest = newestRegion(visits, ctx.openedAt);
    if (newest) shades.set(newest, 'newest');
    content.dataset.continent = slug;
    // Drawn again after a change: the link you were on keeps the keyboard.
    const focused = content.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
    seen.reset();
    content.replaceChildren(...[figures(detail), ...lists(detail, shades, visits.length > 0)].filter(Boolean));
    if (focused) content.querySelector(`a[href="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    const { countries, totalCountries } = detail.progress, togo = totalCountries - countries;
    map.show(drawing, {
      slug, shades, value: formatNumber(countries), text: togo ? `down, ${togo} to go` : 'countries, all done',
      label: `Map of ${continent.name}: ${countries} of ${totalCountries} countries visited. The list on this page has the same information.`,
      status: drawing ? '' : failed ? 'The map didn’t load. Check your connection and open the page again.' : 'Drawing the map…',
    });
  }
  const redraw = () => { if (root.offsetParent) draw(); };

  function start(next) {
    slug = next;
    drawing = null;
    failed = all = false;
    loadContinentMap(slug).then((d) => { if (slug === next) { drawing = d; redraw(); } })
      .catch((err) => { console.warn('[continent]', next, err); if (slug === next) { failed = true; redraw(); } });
  }

  return {
    root,
    aside: map.root,
    render(route) {
      if (route.continent !== slug || failed) start(route.continent);
      draw();
    },
  };
}
