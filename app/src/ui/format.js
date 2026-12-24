// Wording helpers shared by the screens. English only for now; every string passes
// through here or a screen module, so translation later is one place per screen.
export const plural = (n, one, many) => `${formatNumber(n)} ${n === 1 ? one : many}`;
export const formatNumber = (n) => new Intl.NumberFormat('en').format(n);

/** "12 cities · 3 countries · 8 regions" (+ territories when there are any). */
export function countsLine(s) {
  const parts = [plural(s.cities, 'city', 'cities'), plural(s.countries, 'country', 'countries'), plural(s.regions, 'region', 'regions')];
  if (s.territories) parts.push(plural(s.territories, 'territory', 'territories'));
  return parts.join(' · ');
}

const KM_PER_MILE = 1.609344;
/** A distance in the user's units: { value: "1,760", unit: "km" } */
export const distance = (km, units) => ({ value: formatNumber(Math.round(units === 'mi' ? km / KM_PER_MILE : km)), unit: units === 'mi' ? 'miles' : 'km' });
/** "385,207 km²" or "148,729 sq mi"; tiny places keep a decimal. */
export function formatArea(km2, units) {
  const n = units === 'mi' ? km2 / KM_PER_MILE ** 2 : km2;
  return `${formatNumber(n < 10 ? Math.round(n * 10) / 10 : Math.round(n))} ${units === 'mi' ? 'sq mi' : 'km²'}`;
}

/** "5 Dec 2026" */
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });   // slow to create: once, not per row
export function formatDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : DATE.format(d);
}

/** Small DOM builder: el('p', { className: 'x', text: 'y' }, ...children). Text is always set as text, never HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null) continue;
    if (k === 'text') node.textContent = v;
    else if (k === 'className') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in node && typeof v !== 'string') node[k] = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}
