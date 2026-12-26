// A tiny history router for the sections (D49, D88):
//   /            Map
//   /places      Places: every country (World)
//                /places/europe   one continent; Antarctica has no countries, so it opens as a territory
//                /places/list     the cities list
//                /places/FR       one country
//   /stats       Stats, one page
//   /profile     Profile
// The pages under /stats/ moved to /places/ (D88); their old addresses open the new ones.
// Real addresses: the back button works and a link can be shared. The host serves
// index.html for any unknown path (Cloudflare Pages does by default; Vite in dev).

import { continentBySlug } from '../../shared/continents.ts';

/** @typedef {{ name: 'map'|'places'|'stats'|'profile', page?: 'list', continent?: string, country?: string, unknown?: boolean }} Route */

// Country codes have 2-3 characters; every other Places address is a longer word, so they never collide (D66).
const COUNTRY = /^[A-Za-z0-9]{2,3}$/;
const MOVED = { world: '', cities: 'list' };

/** One part under /places/. @returns {Route|null} */
function parsePlace(part) {
  if (part === '') return { name: 'places' };
  if (part === 'list') return { name: 'places', page: 'list' };
  if (COUNTRY.test(part)) return { name: 'places', country: part.toUpperCase() };
  if (part === 'antarctica') return { name: 'places', country: 'AQ' };
  if (continentBySlug(part)) return { name: 'places', continent: part };
  return null;
}

/** @returns {Route} */
export function parseRoute(pathname) {
  const p = decodeURIComponent(pathname).replace(/\/+$/, '') || '/';
  if (p === '/') return { name: 'map' };
  if (p === '/places') return { name: 'places' };
  if (p === '/stats') return { name: 'stats' };
  if (p === '/profile') return { name: 'profile' };
  const m = p.match(/^\/(places|stats)\/([^/]+)$/);
  const place = m && parsePlace(m[1] === 'stats' && Object.hasOwn(MOVED, m[2]) ? MOVED[m[2]] : m[2]);
  return place ?? { name: 'map', unknown: true };
}

/** @param {Route} r */
export function routePath(r) {
  if (r.name === 'places') {
    const part = r.country ?? r.continent ?? r.page;
    return part ? `/places/${part}` : '/places';
  }
  if (r.name === 'stats') return '/stats';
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
      // Unknown, moved or loosely typed addresses (/stats/fr) show the real one.
      if (location.pathname !== routePath(r)) history.replaceState(null, '', routePath(r));
      show(r);
    },
  };
}
