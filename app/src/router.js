// A tiny history router for the three sections (D49):
//   /            Map
//   /stats       Stats (cities list, counts); /stats/FR = one country
//   /profile     Profile
// Real addresses: the back button works and a link can be shared. The host serves
// index.html for any unknown path (Cloudflare Pages does by default; Vite in dev).

/** @typedef {{ name: 'map'|'stats'|'profile', country?: string, unknown?: boolean }} Route */

const COUNTRY = /^[A-Za-z0-9]{2,3}$/;

/** @returns {Route} */
export function parseRoute(pathname) {
  const p = decodeURIComponent(pathname).replace(/\/+$/, '') || '/';
  if (p === '/') return { name: 'map' };
  if (p === '/stats') return { name: 'stats' };
  const m = p.match(/^\/stats\/([^/]+)$/);
  if (m && COUNTRY.test(m[1])) return { name: 'stats', country: m[1].toUpperCase() };
  if (p === '/profile') return { name: 'profile' };
  return { name: 'map', unknown: true };
}

/** @param {Route} r */
export function routePath(r) {
  if (r.name === 'stats') return r.country ? `/stats/${r.country}` : '/stats';
  if (r.name === 'profile') return '/profile';
  return '/';
}

export const sameRoute = (a, b) => a.name === b.name && (a.country ?? null) === (b.country ?? null);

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
