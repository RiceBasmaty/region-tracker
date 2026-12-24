// Stats (MVP 3, D66): a hub with pages that each answer one question. This file is the frame:
// title, page links, and which page is showing. The pages are in ./stats/ and share one shape,
// { root, render(route) }: they draw everything again from the saved cities, and keep no numbers.
import { createCitiesPage } from './stats/cities-page.js';
import { createOverviewPage } from './stats/overview-page.js';
import { createWorldPage } from './stats/world-page.js';
import { statsLink } from './stats/parts.js';
import { el } from '../ui/format.js';

const PAGES = [
  { page: 'overview', path: '', label: 'Overview', title: 'Your travels', create: createOverviewPage },
  { page: 'world', path: '/world', label: 'Atlas', title: 'World', create: createWorldPage },
  { page: 'cities', path: '/cities', label: 'Cities', title: 'Your cities', create: createCitiesPage },
];

export function createStatsView(root, ctx) {
  // ctx: { store, getMeta: () => meta|null, metaReady: () => Promise<meta>, getFlags, flagsReady, toast, showOnMap(visit) }
  let route = { name: 'stats' };
  let unsubscribe = null;
  const pages = {};

  const title = el('h1', { className: 'view__title', id: 'stats-title', tabindex: '-1' });
  const back = statsLink('/world', { className: 'view__back', text: '← World', hidden: true });
  const links = PAGES.map((p) => statsLink(p.path, { className: 'page-tabs__link', text: p.label }));
  const tabs = el('nav', { className: 'page-tabs', 'aria-label': 'Stats pages' }, ...links);
  const body = el('div');
  root.append(el('div', { className: 'view__inner' }, el('header', { className: 'view__header' }, back, title, tabs), body));

  const current = () => PAGES.find((p) => p.page === (route.country ? 'cities' : route.page ?? 'overview'));

  function render() {
    const spec = current();
    const page = pages[spec.page] ??= spec.create(ctx);
    const heading = route.country ? ctx.getMeta()?.countries?.[route.country]?.name ?? route.country : spec.title;
    title.textContent = heading;
    document.title = `${route.country || route.page ? heading : 'Stats'} · Utmark`;
    back.hidden = !route.country;
    tabs.hidden = Boolean(route.country);
    links.forEach((a, i) => { if (PAGES[i] === spec) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (body.firstChild !== page.root) body.replaceChildren(page.root);
    page.render(route);
  }
  const redraw = () => { if (!root.hidden) render(); };

  /** /stats/europe opens the World page at Europe. */
  const target = () => (route.continent ? pages.world?.heading(route.continent) : null);

  return {
    show(r) {
      route = r;
      root.hidden = false;
      render();
      root.scrollTop = 0;
      target()?.scrollIntoView();
      unsubscribe ??= ctx.store?.subscribe(redraw) ?? null;
      // Names and flags arrive after the map; draw again once they're here.
      if (!ctx.getMeta()) ctx.metaReady().then(() => { redraw(); target()?.scrollIntoView(); }).catch(() => {});
      if (!ctx.getFlags()) ctx.flagsReady().then(redraw);
    },
    hide() { root.hidden = true; unsubscribe?.(); unsubscribe = null; },
    focus() { (target() ?? title).focus(); },
  };
}
