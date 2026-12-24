// Places (D88): where you've been, from the world down to one country, and the full list. This file is
// the frame: title, page links, and which page is showing. The pages are in ./places/ and share one shape,
// { root, render(route), aside? }: they draw everything again from the saved cities, and keep no numbers.
import { createCitiesPage } from './places/cities-page.js';
import { createCountryPage } from './places/country-page.js';
import { createWorldPage } from './places/world-page.js';
import { countryFlag, placesLink } from './parts.js';
import { el } from '../ui/format.js';

const PAGES = [
  { page: 'world', path: '', label: 'World', title: 'World', create: createWorldPage },
  { page: 'list', path: '/list', label: 'Cities', title: 'Your cities', create: createCitiesPage },
];
// Opened from a country the map, Places or Stats. Its map sits beside the page (above it on phones).
const COUNTRY = { page: 'country', create: createCountryPage };

export function createPlacesView(root, ctx) {
  // ctx: { store, getMeta: () => meta|null, metaReady: () => Promise<meta>, getFlags, flagsReady, getUnits, toast,
  //        showOnMap(visit), showRegion(regionId), addCityIn(countryIso) }
  let route = { name: 'places' };
  let unsubscribe = null;
  const pages = {};

  const title = el('h1', { className: 'view__title', id: 'places-title', tabindex: '-1' });
  const back = placesLink('', { className: 'view__back', text: '← World', hidden: true });
  const flag = el('span', { className: 'view__flag', hidden: true });
  const links = PAGES.map((p) => placesLink(p.path, { className: 'page-tabs__link', text: p.label }));
  const tabs = el('nav', { className: 'page-tabs', 'aria-label': 'Places pages' }, ...links);
  const body = el('div');
  const aside = el('div', { className: 'view__aside', hidden: true });
  const inner = el('div', { className: 'view__inner' }, el('header', { className: 'view__header' }, back, el('div', { className: 'view__heading' }, title, flag), tabs), body);
  root.append(inner, aside);

  const current = () => (route.country ? COUNTRY : PAGES.find((p) => p.page === (route.page ?? 'world')));
  // The country page scrolls beside its map; the others scroll as a whole.
  const toTop = () => { root.scrollTop = 0; inner.scrollTop = 0; };

  function render() {
    const spec = current();
    const page = pages[spec.page] ??= spec.create({ ...ctx, toTop });
    const known = !route.country || !ctx.getMeta() || Boolean(ctx.getMeta().countries[route.country]);
    const map = known ? page.aside : null;
    const heading = route.country ? ctx.getMeta()?.countries?.[route.country]?.name ?? route.country : spec.title;
    title.textContent = known ? heading : 'Not found';
    document.title = `${title.textContent} · Utmark`;
    back.hidden = !route.country;
    tabs.hidden = Boolean(route.country);
    flag.hidden = !route.country || !known;
    if (route.country) flag.replaceChildren(countryFlag(route.country, ctx.getFlags(), 'lg'));
    root.classList.toggle('view--split', Boolean(map));
    aside.hidden = !map;
    if (map && aside.firstChild !== map) aside.replaceChildren(map);
    links.forEach((a, i) => { if (PAGES[i] === spec) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (body.firstChild !== page.root) body.replaceChildren(page.root);
    page.render(route);
  }
  const redraw = () => { if (!root.hidden) render(); };

  /** /places/europe opens the World page at Europe. */
  const target = () => (route.continent ? pages.world?.heading(route.continent) : null);

  return {
    show(r) {
      route = r;
      root.hidden = false;
      render();
      toTop();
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
