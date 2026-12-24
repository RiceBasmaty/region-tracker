// Regions, countries and well-known areas (islands, coasts...) in the search (D90). They are ways to
// get to cities: picking one saves nothing, because a city stays the only thing a user adds (data rule 1).
import { normalize } from './normalize.ts';
import type { CountryIso, CountryMeta, RegionId, RegionMeta, Suggestion } from './types.ts';

/** One entry of app/src/data/areas.json: a place people search for that is no region of its own. */
export interface Area {
  name: string;
  /** Other spellings to match. */
  names: string[];
  /** "Island", "Coast"... as shown to the user. */
  kind: string;
  /** The regions its cities belong to. */
  regions: RegionId[];
  /** [west, south, east, north] */
  bbox: [number, number, number, number];
}

export interface PlaceSuggestion {
  kind: 'region' | 'country' | 'area';
  /** Region id, country code, or area name. */
  id: string;
  name: string;
  /** Second line in the list: "Region · Italy". */
  place: string;
  /** The spelling the user matched, when it is not the main name. */
  matchedName: string | null;
  countryIso: CountryIso | null;
  regionId: RegionId | null;
}

interface Entry { suggestion: PlaceSuggestion; keys: { key: string; spelling: string; short: boolean }[]; size: number }
export type PlaceIndex = Entry[];

/** "Phuket Province" is also found, as an exact match, as "phuket". */
const KIND_WORDS = /^(?:the )?(.+?) (?:province|prefecture|region|county|state|governorate|district|department|oblast|islands?)$/;

const MAX_PLACES = 3;
/** A city this large comes before a region or country of the same name... */
const BIG_CITY = 500_000;
/** ...and before one whose name only matches without its kind word (Gaza, before Mozambique's "Gaza Province"). */
const BIG_CITY_SHORT = 50_000;

export function buildPlaceIndex({ regions, countries, areas }: {
  regions: Record<RegionId, RegionMeta & { local?: string }>;
  countries: Record<CountryIso, CountryMeta & { local?: string }>;
  areas: readonly Area[];
}): PlaceIndex {
  const entry = (suggestion: Omit<PlaceSuggestion, 'matchedName'>, spellings: (string | undefined)[], size: number): Entry => {
    const keys = new Map<string, { spelling: string; short: boolean }>();
    for (const spelling of spellings) {
      const key = normalize(spelling);
      if (!key || !spelling) continue;
      if (!keys.has(key)) keys.set(key, { spelling, short: false });
      const short = KIND_WORDS.exec(key)?.[1];
      if (short && !keys.has(short)) keys.set(short, { spelling, short: true });
    }
    return { suggestion: { ...suggestion, matchedName: null }, keys: [...keys].map(([key, k]) => ({ key, ...k })), size };
  };
  const countryName = (cc: CountryIso) => countries[cc]?.name ?? cc;
  const out: Entry[] = [];
  for (const [cc, c] of Object.entries(countries)) {
    out.push(entry({ kind: 'country', id: cc, name: c.name, place: c.un ? 'Country' : 'Territory', countryIso: cc, regionId: null }, [c.name, c.local], 3e9));
  }
  for (const a of areas) {
    const ccs = [...new Set(a.regions.map((id) => regions[id]?.cc).filter((cc) => cc != null))];
    out.push(entry({ kind: 'area', id: a.name, name: a.name, place: [a.kind, ccs.map(countryName).join(', ')].filter(Boolean).join(' · '),
      countryIso: ccs.length === 1 ? ccs[0] : null, regionId: a.regions.length === 1 ? a.regions[0] : null }, [a.name, ...a.names], 2e9));
  }
  for (const [id, r] of Object.entries(regions)) {
    if (r.noCities || r.name === countryName(r.cc)) continue;       // nothing to add there; or the country already stands for it
    out.push(entry({ kind: 'region', id, name: r.name, place: `Region · ${countryName(r.cc)}`, countryIso: r.cc, regionId: id }, [r.name, r.local], r.area ?? 0));
  }
  return out;
}

/** `short`: the name matched without its kind word ("phuket" for Phuket Province). */
export interface PlaceMatch { suggestion: PlaceSuggestion; exact: boolean; short: boolean }

/** Places whose name (or another spelling) starts with the query: exact names first, then countries, areas and regions by size. */
export function matchPlaces(index: PlaceIndex, query: string, minChars = 2): PlaceMatch[] {
  const q = normalize(query);
  if (Array.from(q).length < minChars) return [];
  const found: (PlaceMatch & { size: number; byMainName: boolean })[] = [];
  for (const { suggestion, keys, size } of index) {
    const hit = keys.find((k) => k.key === q) ?? keys.find((k) => k.key.startsWith(q));
    if (!hit) continue;
    const main = normalize(suggestion.name);
    const byMainName = main.startsWith(q) || normalize(hit.spelling) === main;
    found.push({ exact: hit.key === q, short: hit.short, size, byMainName, suggestion: byMainName ? suggestion : { ...suggestion, matchedName: hit.spelling } });
  }
  return found.sort((a, b) => Number(b.exact) - Number(a.exact) || Number(b.byMainName) - Number(a.byMainName) || b.size - a.size || a.suggestion.name.localeCompare(b.suggestion.name))
    .slice(0, MAX_PLACES).map(({ suggestion, exact, short }) => ({ suggestion, exact, short }));
}

/**
 * One list for the search box. Places named exactly like the query lead, unless a city of that name is
 * large or lies in the place itself ("Stockholm", "Luxembourg"). Other places follow the first cities.
 */
export function mergeSuggestions(cities: readonly Suggestion[], places: readonly PlaceMatch[], query: string, limit: number): (Suggestion | PlaceSuggestion)[] {
  const q = normalize(query);
  const lead: PlaceSuggestion[] = [], later: PlaceSuggestion[] = [];
  const namesake = cities.filter((c) => normalize(c.name) === q || normalize(c.matchedName) === q);
  for (const { suggestion: p, exact, short } of places) {
    const inside = (c: Suggestion) => (p.kind === 'country' ? c.countryIso === p.id : p.kind === 'region' && c.regionId === p.id);
    const cityFirst = namesake.some((c) => c.population >= (short ? BIG_CITY_SHORT : BIG_CITY) || (inside(c) && normalize(c.name) === q));
    (exact && !cityFirst ? lead : later).push(p);
  }
  const first = Math.max(0, 3 - lead.length);
  return [...lead, ...cities.slice(0, first), ...later, ...cities.slice(first)].slice(0, limit);
}
