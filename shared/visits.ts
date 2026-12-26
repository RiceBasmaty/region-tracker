// Visited cities are the only stored truth. Everything else (visited regions,
// countries, percentages) is derived here, on demand, by pure functions.
// No storage or DOM code: app/src/data/visits-store.js wraps these with IndexedDB.
//
// Records include removed cities (deletedAt set), so a removal can reach other
// devices. Functions that answer "what has the user visited" take live visits only.
import type { CityId, CityRef, CountryIso, CountryMeta, RegionId, Timestamp, Visit, VisitSource } from './types.ts';

const now = (): Timestamp => new Date().toISOString();
/** Copy of `list` with item i replaced (Array.prototype.with, kept explicit for older Safari). */
const replaceAt = <T>(list: readonly T[], i: number, item: T): T[] => list.map((x, j) => (j === i ? item : x));

/** The stored shape of a visit (CLAUDE.md data rule 1, D53). */
export function toVisit(city: CityRef, source: VisitSource = 'unknown', at: Timestamp = now()): Visit {
  const { cityId, name, lat, lon, countryIso, regionId } = city;
  return { cityId, name, lat, lon, countryIso, regionId, source, addedAt: at, updatedAt: at, deletedAt: null };
}

export const isLive = (v: Visit): boolean => v.deletedAt == null;

/** Live visits only, oldest first. */
export function liveVisits(records: readonly Visit[]): Visit[] {
  return records.filter(isLive).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
}

export interface AddResult { records: Visit[]; added: boolean; visit: Visit }

/**
 * Add a city. Already saved and live -> nothing changes, `added: false` (the UI just flies to it).
 * Removed earlier -> the same record comes back to life, so there's still one record per city.
 */
export function addVisit(records: Visit[], visit: Visit): AddResult {
  const i = records.findIndex((v) => v.cityId === visit.cityId);
  if (i < 0) return { records: [...records, visit], added: true, visit };
  if (isLive(records[i])) return { records, added: false, visit: records[i] };
  return { records: replaceAt(records, i, visit), added: true, visit };
}

/** Remove a city: it stays as a record with `deletedAt`, so sync can pass the removal on. */
export function removeVisit(records: Visit[], cityId: CityId, at: Timestamp = now()): { records: Visit[]; removed: Visit | null } {
  const i = records.findIndex((v) => v.cityId === cityId && isLive(v));
  if (i < 0) return { records, removed: null };
  const removed: Visit = { ...records[i], deletedAt: at, updatedAt: at };
  return { records: replaceAt(records, i, removed), removed };
}

/** Undo a removal: the city returns exactly as it was before (same addedAt). */
export function restoreVisit(records: Visit[], cityId: CityId, at: Timestamp = now()): { records: Visit[]; restored: Visit | null } {
  const i = records.findIndex((v) => v.cityId === cityId && !isLive(v));
  if (i < 0) return { records, restored: null };
  const restored: Visit = { ...records[i], deletedAt: null, updatedAt: at };
  return { records: replaceAt(records, i, restored), restored };
}

export interface Visited {
  /** regionId -> live visits in it */
  regions: Map<RegionId, Visit[]>;
  /** countryIso -> visited regionIds */
  countries: Map<CountryIso, Set<RegionId>>;
}

/** Derive visited regions and countries from live visits (removed records are ignored). */
export function deriveVisited(visits: readonly Visit[]): Visited {
  const regions = new Map<RegionId, Visit[]>();
  const countries = new Map<CountryIso, Set<RegionId>>();
  for (const v of visits) {
    if (!isLive(v)) continue;
    if (!regions.has(v.regionId)) regions.set(v.regionId, []);
    regions.get(v.regionId)!.push(v);
    if (!countries.has(v.countryIso)) countries.set(v.countryIso, new Set());
    countries.get(v.countryIso)!.add(v.regionId);
  }
  return { regions, countries };
}

/**
 * The map's one colour scale (D73): a visited region is shaded by how many of your cities are in
 * it, in three steps: 1-2, 3-4 and 5 or more (D94).
 */
export const VISIT_STEPS = [{ min: 1, label: '1–2' }, { min: 3, label: '3–4' }, { min: 5, label: '5+' }] as const;

/** 0 for no cities, else the step 1-3 for `count` cities. */
export function visitStep(count: number): number {
  let step = 0;
  for (let i = 0; i < VISIT_STEPS.length; i++) if (count >= VISIT_STEPS[i].min) step = i + 1;
  return step;
}

/** [regionId, step] for every visited region, for the map. */
export function regionSteps(visited: Visited): Array<[RegionId, number]> {
  return [...visited.regions].map(([id, list]) => [id, visitStep(list.length)]);
}

/** The region you reached last, if that was at `since` or later: its first city was added then. */
export function newestRegion(visits: readonly Visit[], since: Timestamp): RegionId | null {
  let newest: RegionId | null = null, at: Timestamp = '';
  for (const [id, list] of deriveVisited(visits).regions) {
    const first = list.reduce((min, v) => (v.addedAt < min ? v.addedAt : min), list[0].addedAt);
    if (first >= since && first > at) { newest = id; at = first; }
  }
  return newest;
}

export interface CountryProgress {
  countryIso: CountryIso;
  name: string;
  isUnMember: boolean;
  visitedRegions: number;
  totalRegions: number;
  percent: number;
}

export interface Stats {
  cities: number;
  regions: number;
  /** UN member states visited (D16). */
  countries: number;
  /** Dependencies, observer states and disputed territories visited. */
  territories: number;
  perCountry: CountryProgress[];
}

/**
 * Progress per country/territory: visited regions / all its regions.
 * countriesMeta = contents of countries.v<VERSION>.json, or null while it hasn't loaded:
 * then every country counts as a country (UN membership is unknown), never as a territory.
 */
export function stats(visits: readonly Visit[], countriesMeta: Record<CountryIso, CountryMeta> | null): Stats {
  const live = visits.filter(isLive);
  const { regions, countries } = deriveVisited(live);
  const perCountry = [...countries.entries()]
    .map(([cc, rids]): CountryProgress => {
      const meta = countriesMeta?.[cc];
      const total = meta?.regions ?? rids.size;
      return {
        countryIso: cc, name: meta?.name ?? cc, isUnMember: countriesMeta ? meta?.un === true : true,
        visitedRegions: rids.size, totalRegions: total,
        percent: total ? Math.round((rids.size / total) * 1000) / 10 : 0,
      };
    })
    .sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name));
  const un = perCountry.filter((c) => c.isUnMember).length;
  return { cities: live.length, regions: regions.size, countries: un, territories: perCountry.length - un, perCountry };
}

export type FindCity = (cityId: CityId, name: string) => Promise<Pick<CityRef, 'regionId' | 'countryIso'> | null>;

export interface RetagResult {
  visits: Visit[];
  changed: { cityId: CityId; from: RegionId; to: RegionId }[];
  missing: CityId[];
}

/**
 * Re-check saved cities against a new data version (borders and region keys can change).
 * Cities missing from the new index keep their old values (never silently deleted).
 * This is not a user change: `updatedAt` stays as it was (D53), so a data update
 * never makes every device re-sync its whole list.
 */
export async function retagVisits(visits: readonly Visit[], findCity: FindCity): Promise<RetagResult> {
  const changed: RetagResult['changed'] = [];
  const missing: CityId[] = [];
  const out: Visit[] = [];
  for (const v of visits) {
    const found = await findCity(v.cityId, v.name);
    if (!found) { missing.push(v.cityId); out.push(v); continue; }
    if (found.regionId !== v.regionId || found.countryIso !== v.countryIso) {
      changed.push({ cityId: v.cityId, from: v.regionId, to: found.regionId });
      out.push({ ...v, regionId: found.regionId, countryIso: found.countryIso });
    } else out.push(v);
  }
  return { visits: out, changed, missing };
}

/** Bring a record saved before storage v2 up to today's shape. */
export function upgradeV1Visit(old: Omit<Visit, 'source' | 'updatedAt' | 'deletedAt'> & Partial<Visit>): Visit {
  return {
    ...old,
    source: old.source ?? 'unknown',
    updatedAt: old.updatedAt ?? old.addedAt,
    deletedAt: old.deletedAt ?? null,
  };
}
