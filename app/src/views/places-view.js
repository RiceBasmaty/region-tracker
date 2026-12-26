// Places (D88): where you've been, from the world down to one country, and the full list. This file is
// the frame: title, page links, and which page is showing. The pages are in ./places/ and share one shape,
// { root, render(route), aside?, actions?, subtitle?, setTop? }: they draw everything again from the saved
// cities, and keep no numbers. `actions` and `subtitle` go in the title; `setTop` hears how much of the
// map the title covers where the map lies above the text.
import { createCitiesPage } from './places/cities-page.js';
import { createContinentPage } from './places/continent-page.js';
import { createCountryPage } from './places/country-page.js';
import { createWorldPage } from './places/world-page.js';
import { countryFlag, placesLink } from './parts.js';
import { continentBySlug, continentOf } from '../../../shared/continents.ts';
import { el } from '../ui/format.js';
import { icon } from '../ui/icons.js';
import { PHONE } from '../ui/screen.js';

const PAGES = [
  { page: 'world', path: '', label: 'World', title: 'World', phone: 'Countries', create: createWorldPage },
  { page: 'list', path: '/list', label: 'Cities', title: 'Your cities', phone: 'Cities', create: createCitiesPage },
];
// Opened from a country the map, Places or Stats. Its map sits beside the page (above it on phones).
const COUNTRY = { page: 'country', create: createCountryPage };
const CONTINENT = { page: 'continent', create: createContinentPage };

export function createPlacesView(root, ctx) {
  // ctx: { store, getMeta: () => meta|null, metaReady: () => Promise<meta>, getFlags, flagsReady, getUnits, toast,
  //        showOnMap(visit), showRegion(regionId), addCityIn(countryIso) }
  let route = { name: 'places' };
  let unsubscribe = null;
  const pages = {};

  const title = el('h1', { className: 'view__title', id: 'places-title', tabindex: '-1' });
  const back = placesLink('', { className: 'view__back', hidden: true });
  const arrow = el('span', { className: 'icon-slot' });
  arrow.innerHTML = icon('back', 18);
  back.append(arrow, 'Places');
  const flag = el('span', { className: 'view__flag', hidden: true });
  const links = PAGES.map((p) => placesLink(p.path, { className: 'page-tabs__link', text: p.label }));
  const tabs = el('nav', { className: 'page-tabs', 'aria-label': 'Places pages' }, ...links);
  const body = el('div');
  const aside = el('div', { className: 'view__aside', hidden: true });
  const top = el('div', { className: 'view__top' }, back, flag);
  const heading = el('div', { className: 'view__heading' }, title);
  const header = el('header', { className: 'view__header' }, top, heading, tabs);
  // Phones: over a country's map this row stays while you scroll, and takes over the title once that has gone (mobile.css).
  const barBack = placesLink('', { className: 'round-button', 'aria-label': 'Places' });
  barBack.innerHTML = icon('back');
  const barTitle = el('span', { className: 'place-bar__title', 'aria-hidden': 'true' });
  const bar = el('div', { className: 'place-bar', hidden: true }, el('div', { className: 'place-bar__row' }, barBack, barTitle));
  const inner = el('div', { className: 'view__inner' }, bar, header, body);
  root.append(inner, aside);

  const current = () => (route.country ? COUNTRY : route.continent ? CONTINENT : PAGES.find((p) => p.page === (route.page ?? 'world')));
  const isDetail = () => Boolean(route.country ?? route.continent);
  // Country and continent pages scroll beside their map; the others scroll as a whole.
  const toTop = () => { root.scrollTop = 0; inner.scrollTop = 0; };

  /** Long names get smaller until their longest word fits; words are never broken. */
  function fitTitle() {
    title.style.fontSize = '';
    const room = heading.clientWidth - (heading.children.length > 1 ? heading.lastElementChild.offsetWidth + parseFloat(getComputedStyle(heading).columnGap) : 0);
    const size = parseFloat(getComputedStyle(title).fontSize);
    title.classList.add('is-measured');        // as narrow as its longest word
    const word = title.offsetWidth;
    title.classList.remove('is-measured');
    if (isDetail() && room > 0 && word > room) title.style.fontSize = `${Math.floor(size * (room / word))}px`;
  }
  function measure() {
    if (root.hidden || !header.offsetHeight) return;
    fitTitle();
    // Over the map on narrow screens: the map and the text start below it.
    const over = !aside.hidden && getComputedStyle(aside).position === 'absolute';
    root.style.setProperty('--title-height', `${header.offsetHeight}px`);
    pages[current().page]?.setTop?.(over ? header.offsetHeight : 0);
  }
  new ResizeObserver(measure).observe(header);
  document.fonts?.ready.then(measure);

  function render() {
    const spec = current();
    const page = pages[spec.page] ??= spec.create({ ...ctx, toTop });
    const known = !route.country || !ctx.getMeta() || Boolean(ctx.getMeta().countries[route.country]);
    const map = known ? page.aside : null;
    const name = route.country ? ctx.getMeta()?.countries?.[route.country]?.name ?? route.country : route.continent ? continentBySlug(route.continent).name : spec.title;
    document.title = `${known ? name : 'Not found'} · Utmark`;
    // On phones the section's name stays and the switch beside it says which page this is.
    title.textContent = !known ? 'Not found' : PHONE.matches && !isDetail() ? 'Places' : name;
    links.forEach((a, i) => { a.textContent = PHONE.matches ? PAGES[i].phone : PAGES[i].label; });
    bar.hidden = back.hidden = top.hidden = !isDetail();
    barTitle.textContent = title.textContent;
    tabs.hidden = isDetail();
    flag.hidden = !route.country || !known;
    if (route.country) flag.replaceChildren(countryFlag(route.country, ctx.getFlags(), 'lg'));
    root.classList.toggle('view--split', Boolean(map));
    aside.hidden = !map;
    if (map && aside.firstChild !== map) aside.replaceChildren(map);
    links.forEach((a, i) => { if (PAGES[i] === spec) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if (body.firstChild !== page.root) body.replaceChildren(page.root);
    heading.replaceChildren(title, ...(known && page.actions ? [page.actions] : []));
    if (known && page.subtitle) heading.after(page.subtitle); else header.querySelector('.view__subtitle')?.remove();
    const continent = route.continent ? continentBySlug(route.continent) : known && route.country ? continentOf(route.country) : null;
    if (continent) header.dataset.continent = root.dataset.continent = continent.slug;
    else { delete header.dataset.continent; delete root.dataset.continent; }
    page.render(route);
    measure();
  }
  function redraw() {
    if (root.hidden) return;
    const active = document.activeElement;
    render();
    // A page may put back the same heading it had: moving it loses the keyboard's place.
    if (active !== document.activeElement && root.contains(active)) active.focus({ preventScroll: true });
  }

  PHONE.addEventListener('change', () => { ctx.regionSheet?.hide(); redraw(); });

  return {
    show(r) {
      route = r;
      ctx.regionSheet?.hide({ restoreFocus: false });
      root.hidden = false;
      render();
      toTop();
      unsubscribe ??= ctx.store?.subscribe(redraw) ?? null;
      // Names and flags arrive after the map; draw again once they're here.
      if (!ctx.getMeta()) ctx.metaReady().then(redraw).catch(() => {});
      if (!ctx.getFlags()) ctx.flagsReady().then(redraw);
    },
    hide() { ctx.regionSheet?.hide({ restoreFocus: false }); root.hidden = true; unsubscribe?.(); unsubscribe = null; },
    focus() { title.focus(); },
  };
}
