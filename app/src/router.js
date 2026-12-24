// A tiny history router for the three sections (D49):
//   /            Map
//   /stats       Stats: the Overview
//                /stats/world   every country (Atlas); /stats/europe = the same page at that continent,
//                               until continents get their own page (Stats part 2)
//                /stats/cities  the cities list
//                /stats/FR      one country
//   /profile     Profile
// Real addresses: the back button works and a link can be shared. The host serves
// index.html for any unknown path (Cloudflare Pages does by default; Vite in dev).

import { continentBySlug } from '../../shared/continents.ts';

/** @typedef {{ name: 'map'|'stats'|'profile', page?: 'world'|'cities', continent?: string, country?: string, unknown?: boolean }} Route */

// Country codes have 2-3 characters; every other Stats address is a longer word, so they never collide (D66).
const COUNTRY = /^[A-Za-z0-9]{2,3}$/;

/** @returns {Route} */
export function parseRoute(pathname) {
  const p = decodeURIComponent(pathname).replace(/\/+$/, '') || '/';
  if (p === '/') return { name: 'map' };
  if (p === '/stats') return { name: 'stats' };
  if (p === '/stats/world') return { name: 'stats', page: 'world' };
  if (p === '/stats/cities') return { name: 'stats', page: 'cities' };
  const m = p.match(/^\/stats\/([^/]+)$/);
  if (m && COUNTRY.test(m[1])) return { name: 'stats', country: m[1].toUpperCase() };
  if (m && continentBySlug(m[1])) return { name: 'stats', page: 'world', continent: m[1] };
  if (p === '/profile') return { name: 'profile' };
  return { name: 'map', unknown: true };
}

/** @param {Route} r */
export function routePath(r) {
  if (r.name === 'stats') {
    const part = r.country ?? r.continent ?? r.page;
    return part ? `/stats/${part}` : '/stats';
  }
  if (r.name === 'profile') return '/profile';
  return '/';
}

export const sameRoute = (a, b) => routePath(a) === routePath(b);

/**
 * @param {(route: Route, previous: Route|null) => void} onChange
 */
export function createRouter(onChange) {
  let current = null;
  const show = (route) => { const prev = current; current = route; onChange(route, prev); };

  function go(path, { replace = false } = {}) {
    const next = parseRoute(new URL(path, location.origin).pathname);
    if (current && sameRoute(next, current)) return;
    history[replace ? 'replaceState' : 'pushState'](null, '', routePath(next));
    show(next);
  }

  addEventListener('popstate', () => show(parseRoute(location.pathname)));
  // Links marked data-route switch sections without reloading the page.
  // Ctrl/Cmd/Shift-click and middle click keep their normal meaning (new tab or window).
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[data-route]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(a.getAttribute('href'));
  });

  return {
    get current() { return current; },
    go,
    start() {
      const r = parseRoute(location.pathname);
      if (r.unknown) history.replaceState(null, '', '/');
      show(r);
    },
  };
}
