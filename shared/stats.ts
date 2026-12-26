// Every number on the Stats pages (MVP 3), computed from the saved cities by pure functions.
// The web app and a later iOS app both use these, so they can never disagree. Nothing here is
// stored. Counts per country come from visits.ts `stats`, the same function the map counter uses.
import { CONTINENTS, continentOf } from './continents.ts';
import type { Continent } from './continents.ts';
import type { CountryIso, CountryMeta, RegionId, RegionMeta, Visit } from './types.ts';
import { normalize } from './normalize.ts';
import { distanceKm } from './outlines.ts';
import type { RegionOutline } from './outlines.ts';
import { deriveVisited, visitStep, isLive, newestRegion, stats } from './visits.ts';
import type { Stats } from './visits.ts';

type Countries = Record<CountryIso, CountryMeta>;
type Regions = Record<RegionId, RegionMeta>;

/** Whole percent for display: never 0 once something is visited, never 100 before all of it is. */
export function displayPercent(part: number, total: number): number {
  if (part <= 0 || total <= 0) return 0;
  if (part >= total) return 100;
  return Math.min(99, Math.max(1, Math.round((part / total) * 100)));
}

/** How explored a country is, in the map's three shades: up to a third, two thirds, or more of its regions. */
export const EXPLORED_STEPS = ['1–33%', '34–66%', '67–100%'] as const;
/** 0 for not visited, else 1-3. */
export function exploredStep(visited: number, total: number): number {
  const p = displayPercent(visited, total);
  return p === 0 ? 0 : p <= 33 ? 1 : p <= 66 ? 2 : 3;
}

export interface CountryRow {
  countryIso: CountryIso;
  name: string;
  isUnMember: boolean;
  continent: Continent | null;
  cities: number;
  visitedRegions: number;
  totalRegions: number;
  /** 0-100, for display (see displayPercent). */
  percent: number;
  /** 0-3, the shade in the world grid. */
  step: number;
}

/** One row for every country and territory in the map data, visited or not, by name. */
export function countryRows(visits: readonly Visit[], countries: Countries): CountryRow[] {
  const cities = new Map<CountryIso, number>();
  for (const v of visits) if (isLive(v)) cities.set(v.countryIso, (cities.get(v.countryIso) ?? 0) + 1);
  const visited = deriveVisited(visits).countries;
  return Object.entries(countries).map(([cc, meta]): CountryRow => {
    const n = visited.get(cc)?.size ?? 0;
    return {
      countryIso: cc, name: meta.name, isUnMember: meta.un, continent: continentOf(cc), cities: cities.get(cc) ?? 0,
      visitedRegions: n, totalRegions: meta.regions, percent: displayPercent(n, meta.regions), step: exploredStep(n, meta.regions),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Names people type that are neither the shown name nor a code. */
const ALSO_CALLED: Record<CountryIso, readonly string[]> = {
  AE: ['UAE', 'Emirates'], CD: ['DRC', 'Congo Kinshasa', 'Zaire'], CG: ['Congo Brazzaville'], CZ: ['Czech Republic'],
  GB: ['UK', 'Great Britain', 'England', 'Scotland', 'Wales', 'Northern Ireland'], KP: ['DPRK'], MM: ['Burma'], NL: ['Holland'],
  SZ: ['Swaziland'], US: ['USA', 'America'], VA: ['Holy See'],
};

/** Countries and territories by the start of any word of their name, by another name, or by code. Best match first, then by name. */
export function findCountries(rows: readonly CountryRow[], query: string, countries: Record<CountryIso, { local?: string }> = {}): CountryRow[] {
  const q = normalize(query);
  if (!q) return [];
  const rank = (r: CountryRow): number => {
    const name = normalize(r.name);
    if (name === q || r.countryIso.toLowerCase() === q) return 0;
    if (name.startsWith(q)) return 1;
    const names = [name, ...[countries[r.countryIso]?.local ?? '', ...(ALSO_CALLED[r.countryIso] ?? [])].map(normalize)];
    return names.some((n) => ` ${n}`.includes(` ${q}`)) ? 2 : 3;
  };
  return rows.map((r) => ({ r, at: rank(r) })).filter((x) => x.at < 3)
    .sort((a, b) => a.at - b.at || a.r.name.localeCompare(b.r.name)).map((x) => x.r);
}

/** For lists people look through: the visited ones first, each part by the alphabet of what is shown (`label`). */
export const visitedFirst = <T extends { cities: number }>(rows: readonly T[], label: (row: T) => string): T[] =>
  [...rows].sort((a, b) => Number(b.cities > 0) - Number(a.cities > 0) || label(a).localeCompare(label(b)));

export interface ContinentProgress {
  continent: Continent;
  /** UN member states: visited, and all of them. */
  countries: number;
  totalCountries: number;
  /** Visited territories (not counted as countries, D16). */
  territories: number;
  cities: number;
}

/** Progress for all seven continents, in alphabetical order. */
export function continentProgress(rows: readonly CountryRow[]): ContinentProgress[] {
  return CONTINENTS.map((continent) => {
    const mine = rows.filter((r) => r.continent === continent);
    const been = mine.filter((r) => r.cities > 0);
    return {
      continent,
      countries: been.filter((r) => r.isUnMember).length,
      totalCountries: mine.filter((r) => r.isUnMember).length,
      territories: been.filter((r) => !r.isUnMember).length,
      cities: mine.reduce((sum, r) => sum + r.cities, 0),
    };
  });
}

/** Share (0-1) of Earth's land, Antarctica included, that lies in visited regions. */
export function landShare(visits: readonly Visit[], regions: Regions): number {
  let all = 0;
  for (const r of Object.values(regions)) all += r.area ?? 0;
  let mine = 0;
  for (const id of deriveVisited(visits).regions.keys()) mine += regions[id]?.area ?? 0;
  return all ? mine / all : 0;
}

export interface AlmostThere {
  row: CountryRow;
  /** Regions still to go, by name. */
  missing: { regionId: RegionId; name: string }[];
}

/**
 * The countries you are closest to finishing (D97), the largest share of regions first. A country
 * needs at least four regions, two of them visited: otherwise one trip would already be "almost".
 */
export function almostThere(rows: readonly CountryRow[], visits: readonly Visit[], regions: Regions, count = 5): AlmostThere[] {
  const visited = deriveVisited(visits).regions;
  const share = (r: CountryRow) => r.visitedRegions / r.totalRegions;
  return rows
    .filter((r) => r.isUnMember && r.totalRegions >= 4 && r.visitedRegions >= 2 && r.visitedRegions < r.totalRegions)
    .sort((a, b) => share(b) - share(a) || b.totalRegions - a.totalRegions)
    .slice(0, count)
    .map((row) => ({
      row,
      missing: Object.entries(regions).filter(([id, r]) => r.cc === row.countryIso && !r.noCities && !visited.has(id))
        .map(([regionId, r]) => ({ regionId, name: r.name })).sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

/** The two cities furthest apart; null with fewer than two. */
export function furthestPair(cities: readonly Visit[]): { from: Visit; to: Visit; km: number } | null {
  // Every pair, so it compares cheap 3D points and works out one real distance at the end.
  const points = cities.map((v) => {
    const lon = (v.lon * Math.PI) / 180, lat = (v.lat * Math.PI) / 180;
    return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  });
  let pair: [number, number] | null = null, widest = Infinity;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dot = points[i][0] * points[j][0] + points[i][1] * points[j][1] + points[i][2] * points[j][2];
      if (dot < widest) { widest = dot; pair = [i, j]; }
    }
  }
  return pair && { from: cities[pair[0]], to: cities[pair[1]], km: distanceKm(cities[pair[0]], cities[pair[1]]) };
}

export interface Records {
  northernmost: Visit;
  southernmost: Visit;
  furthest: { from: Visit; to: Visit; km: number };
  /** Null while the city sizes are loading, or when none of your cities is large enough to be in them. */
  biggest: { visit: Visit; people: number } | null;
  /** The region with the most cities; null while none has two. */
  busiestRegion: { regionId: RegionId; cities: number } | null;
}

/**
 * The edges of where you have been (D97); null until there are two cities to compare. `thousands` holds
 * the larger cities of the world by GeoNames id (pipeline/build_big_cities.py).
 */
export function records(visits: readonly Visit[], thousands: Readonly<Record<string, number>> | null = null): Records | null {
  const live = visits.filter(isLive);
  const furthest = furthestPair(live);
  if (!furthest) return null;
  const pick = <T>(list: readonly T[], better: (a: T, b: T) => boolean): T => list.reduce((best, x) => (better(x, best) ? x : best));
  const people = (v: Visit) => (thousands?.[v.cityId.replace(/^gn:/, '')] ?? 0) * 1000;
  const biggest = pick(live, (a, b) => people(a) > people(b));
  const [regionId, cities] = pick([...deriveVisited(live).regions], (a, b) => a[1].length > b[1].length);
  return {
    northernmost: pick(live, (a, b) => a.lat > b.lat),
    southernmost: pick(live, (a, b) => a.lat < b.lat),
    furthest,
    biggest: people(biggest) ? { visit: biggest, people: people(biggest) } : null,
    busiestRegion: cities.length > 1 ? { regionId, cities: cities.length } : null,
  };
}

export interface Overview {
  totals: Stats;
  /** All UN member states in the map data (193). */
  totalCountries: number;
  /** 0-1 */
  landShare: number;
  continents: ContinentProgress[];
  /** The region you reached last, and how far you are in its country. */
  newest: { regionId: RegionId; row: CountryRow } | null;
  almostThere: AlmostThere[];
  /** Every visited region, by continent, then country: the country you know best first. */
  regions: { regionId: RegionId; countryIso: CountryIso }[];
}

export function overview(visits: readonly Visit[], meta: { countries: Countries; regions: Regions }): Overview {
  const live = visits.filter(isLive);
  const rows = countryRows(live, meta.countries);
  const visited = deriveVisited(live).countries;
  const regionId = newestRegion(live, '');
  const newestRow = rows.find((r) => regionId != null && r.countryIso === (meta.regions[regionId]?.cc));
  const order = (r: CountryRow) => CONTINENTS.findIndex((c) => c === r.continent);
  return {
    totals: stats(live, meta.countries),
    totalCountries: rows.filter((r) => r.isUnMember).length,
    landShare: landShare(live, meta.regions),
    continents: continentProgress(rows),
    newest: regionId && newestRow ? { regionId, row: newestRow } : null,
    almostThere: almostThere(rows, live, meta.regions),
    regions: rows.filter((r) => r.visitedRegions).sort((a, b) => order(a) - order(b) || b.visitedRegions - a.visitedRegions)
      .flatMap((r) => [...(visited.get(r.countryIso) ?? [])].map((id) => ({ regionId: id, countryIso: r.countryIso }))),
  };
}

export interface ContinentDetail {
  progress: ContinentProgress;
  /** Share (0-1) of the continent's land that lies in visited regions. */
  landShare: number;
  visitedRegions: number;
  /** Countries and territories you've been to: most regions first. */
  visited: CountryRow[];
  /** Countries still to go, closest to where you've been first; by name while nothing is saved. */
  unvisited: CountryRow[];
}

/** Everything on a continent's page (D103). */
export function continentDetail(visits: readonly Visit[], continent: Continent, meta: { countries: Countries; regions: Regions }): ContinentDetail {
  const live = visits.filter(isLive);
  const rows = countryRows(live, meta.countries).filter((r) => r.continent === continent);
  const here = new Set(rows.map((r) => r.countryIso));
  const own = Object.fromEntries(Object.entries(meta.regions).filter(([, r]) => here.has(r.cc)));
  const visited = rows.filter((r) => r.cities).sort(byRegions);
  const km = new Map<CountryIso, number>();
  for (const { countryIso } of rows) {
    const at = meta.countries[countryIso].label;
    km.set(countryIso, at ? live.reduce((min, v) => Math.min(min, distanceKm(v, { lon: at[0], lat: at[1] })), Infinity) : Infinity);
  }
  const far = (r: CountryRow) => km.get(r.countryIso) ?? Infinity;
  return {
    progress: continentProgress(rows).find((c) => c.continent === continent)!,
    landShare: landShare(live.filter((v) => here.has(v.countryIso)), own),
    visitedRegions: visited.reduce((sum, r) => sum + r.visitedRegions, 0),
    visited,
    unvisited: rows.filter((r) => r.isUnMember && !r.cities).sort((a, b) => (far(a) === far(b) ? 0 : far(a) - far(b)) || a.name.localeCompare(b.name)),
  };
}

/** The country you know best first. */
export const byRegions = (a: CountryRow, b: CountryRow): number => b.visitedRegions - a.visitedRegions || b.cities - a.cities || a.name.localeCompare(b.name);

export interface CountryRegion {
  regionId: RegionId;
  name: string;
  /** Your cities in it, by name. Empty: not visited yet. */
  cities: Visit[];
  /** 0-3, the map's shade (D94). */
  step: number;
}

export interface CountryDetail {
  row: CountryRow;
  /** Share (0-1) of the country's land that lies in visited regions. */
  landShare: number;
  /** Most cities first. */
  visited: CountryRegion[];
  /** Closest to where you've been first; by name while nothing is visited. Only regions that count. */
  unvisited: CountryRegion[];
  /** Regions left out of the count: no city in our list lies there (D89). */
  uncounted: CountryRegion[];
  /** Newest first. */
  cities: Visit[];
  /** The two cities furthest apart; null with fewer than two. */
  furthest: { from: Visit; to: Visit; km: number } | null;
}

/** A region while the list is being put in order: does it touch a visited one, and how far is your nearest city? */
type Ranked = CountryRegion & { touches: boolean; km: number };

/** Largest first. Cities whose population isn't known (yet) come last, by name. */
export function citiesBySize(cities: readonly Visit[], population: ReadonlyMap<string, number>): Visit[] {
  return [...cities].sort((a, b) => (population.get(b.cityId) ?? -1) - (population.get(a.cityId) ?? -1) || a.name.localeCompare(b.name));
}

/** Everything on a country's page. `outlines` (who touches whom) may still be loading. */
export function countryDetail(visits: readonly Visit[], cc: CountryIso, meta: { countries: Countries; regions: Regions }, outlines: Record<RegionId, Pick<RegionOutline, 'near'>> | null = null): CountryDetail | null {
  const country = meta.countries[cc];
  if (!country) return null;
  const mine = visits.filter((v) => isLive(v) && v.countryIso === cc);
  const row = countryRows(mine, { [cc]: country })[0];
  const own = Object.fromEntries(Object.entries(meta.regions).filter(([, r]) => r.cc === cc));
  const inRegion = deriveVisited(mine).regions;
  const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name);

  const all = Object.entries(own).map(([regionId, r]): Ranked => {
    const cities = (inRegion.get(regionId) ?? []).slice().sort(byName);
    const touches = !cities.length && (outlines?.[regionId]?.near ?? []).some((id) => inRegion.has(id));
    const [lon, lat] = r.label ?? [0, 0];
    const km = r.label && !cities.length ? mine.reduce((min, v) => Math.min(min, distanceKm(v, { lon, lat })), Infinity) : Infinity;
    return { regionId, name: r.name, cities, step: visitStep(cities.length), touches, km };
  });
  const plain = ({ km: _, touches: _t, ...r }: Ranked): CountryRegion => r;

  return {
    row,
    landShare: landShare(mine, own),
    visited: all.filter((r) => r.cities.length).sort((a, b) => b.cities.length - a.cities.length || byName(a, b)).map(plain),
    unvisited: all.filter((r) => !r.cities.length && !own[r.regionId].noCities)
      .sort((a, b) => Number(b.touches) - Number(a.touches) || (a.km === b.km ? 0 : a.km - b.km) || byName(a, b)).map(plain),
    uncounted: all.filter((r) => !r.cities.length && own[r.regionId].noCities).sort(byName).map(plain),
    cities: mine.slice().sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
    furthest: furthestPair(mine),
  };
}
