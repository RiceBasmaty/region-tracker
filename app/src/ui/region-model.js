// What the region card says. Pure function (no DOM), unit-tested in tests/region-model.test.js.
import { deriveVisited } from '../../../shared/visits.ts';
import { normalize } from '../../../shared/normalize.ts';

export const QUICK_ADD = 8;

/**
 * Cities of a region (from places/<rid>.json, largest first) matching a typed query.
 * Matches the start of the name or of any word in it, ignoring accents and case.
 */
export function filterPlaces(places, query, limit = QUICK_ADD) {
  const q = normalize(query);
  if (!q) return [];
  const out = [];
  for (const p of places) {
    const n = normalize(p.name);
    if (n.startsWith(q) || n.includes(` ${q}`)) out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * @param {string} rid region key (e.g. "FR-IDF")
 * @param {{regions?: object, countries?: object, visits?: object[]}} ctx metadata (may still be loading) + visits
 */
/**
 * Which flag a region shows (D64): its own, else its country's, else the neutral placeholder
 * (disputed areas without an agreed flag, D8). null while flags are still loading.
 */
export function flagFor(rid, cc, flags) {
  if (!flags) return null;
  if (flags.flags?.[rid]) return { code: rid, kind: 'region', fit: flags.flags[rid].fit ?? 'cover' };
  if (flags.flags?.[cc]) return { code: cc, kind: 'country', fit: 'cover' };
  return { code: null, kind: 'none' };
}

export function describeRegion(rid, { regions, countries, flags = null, visits = [], places = null } = {}) {
  const r = regions?.[rid];
  const cc = r?.cc ?? rid.split('-')[0];
  const c = countries?.[cc];
  const countryName = c?.name ?? cc;
  const name = r?.name ?? (rid === cc ? countryName : rid);
  const cities = (deriveVisited(visits).regions.get(rid) ?? [])
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));
  const n = cities.length;
  return {
    id: rid,
    name,
    localName: r?.local && r.local !== name ? r.local : null,
    // A whole-country region (Vatican City, Gibraltar...) would repeat its own name.
    placeLine: countryName === name ? null : countryName,
    countryIso: cc,
    flag: flagFor(rid, cc, flags),
    isTerritory: c ? c.un === false : false,
    visited: n > 0,
    status: n === 0 ? 'Not visited yet' : `Visited · ${n} ${n === 1 ? 'city' : 'cities'}`,
    cities: cities.map((v) => ({ cityId: v.cityId, name: v.name })),
    // Largest cities of the region not yet visited: one-tap "add" buttons (null while loading).
    quickAdd: places ? places.filter((p) => !cities.some((v) => v.cityId === p.cityId)).slice(0, QUICK_ADD) : null,
    places,
    loading: !r,
  };
}

const inBox = ([w, s, e, n]) => (p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n;
const byName = (a, b) => a.name.localeCompare(b.name);
const notVisited = (places, cities) => places?.filter((p) => !cities.some((v) => v.cityId === p.cityId)).slice(0, QUICK_ADD) ?? null;

/**
 * The card of an island, coast or other area found by search (D90): its own cities, and which region
 * they fill in. `places` are the cities of its regions, largest first (null while loading).
 */
export function describeArea(area, { regions, countries, flags = null, visits = [], places = null } = {}) {
  const inside = inBox(area.bbox);
  const cities = visits.filter((v) => area.regions.includes(v.regionId) && inside(v)).sort(byName);
  const here = places?.filter(inside) ?? null;
  const ccs = [...new Set(area.regions.map((id) => regions?.[id]?.cc).filter(Boolean))];
  const names = area.regions.map((id) => regions?.[id]?.name ?? id);
  return {
    id: `area:${area.name}`,
    name: area.name,
    localName: null,
    placeLine: ccs.map((cc) => countries?.[cc]?.name ?? cc).join(', '),
    countryIso: ccs.length === 1 ? ccs[0] : null,
    flag: ccs.length === 1 ? flagFor(area.regions.length === 1 ? area.regions[0] : ccs[0], ccs[0], flags) : null,
    isTerritory: ccs.length === 1 && countries?.[ccs[0]]?.un === false,
    visited: cities.length > 0,
    status: cities.length ? `Visited · ${cities.length} ${cities.length === 1 ? 'city' : 'cities'}` : 'Not visited yet',
    // The swatch shows the region's shade, which also counts cities outside this area.
    shadeCities: area.regions.length === 1 ? visits.filter((v) => v.regionId === area.regions[0]).length : cities.length,
    note: names.length === 1 ? `Cities here fill in ${names[0]}.` : 'Each city fills in its own region.',
    cities: cities.map((v) => ({ cityId: v.cityId, name: v.name })),
    quickAdd: notVisited(here, cities),
    places: here,
    loading: !regions,
  };
}

/** The card of a country found by search (D90): how much of it is filled in, and its largest cities to add. */
export function describeCountry(cc, { regions, countries, flags = null, visits = [], places = null } = {}) {
  const c = countries?.[cc];
  const mine = visits.filter((v) => v.countryIso === cc);
  const filled = new Set(mine.map((v) => v.regionId)).size;
  return {
    id: `country:${cc}`,
    name: c?.name ?? cc,
    localName: c?.local && c.local !== c.name ? c.local : null,
    placeLine: null,                          // the link reads "See the whole country"
    countryIso: cc,
    flag: flagFor(cc, cc, flags),
    isTerritory: c?.un === false,
    visited: mine.length > 0,
    status: mine.length ? `Visited · ${filled} of ${c?.regions ?? filled} ${(c?.regions ?? filled) === 1 ? 'region' : 'regions'}` : 'Not visited yet',
    shadeCities: null,                        // a country has no shade of its own on the map
    note: 'Not listed? Type the city in the search bar, or tap a region on the map.',
    cities: [],                               // listed on its page
    quickAdd: notVisited(places, mine),
    places,
    searchable: false,                        // only its largest cities are here
    loading: !regions,
  };
}
