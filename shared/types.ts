// The shapes every platform agrees on: the web app, the tests, the database
// (Supabase, MVP phase 4) and a later iOS app. Change a shape here first, then
// the browser storage migration (app/src/data/storage.js) and the database.
//
// Erasable TypeScript only (types, no enums or namespaces), so Node and Vite run
// these files directly without a build step.

/** GeoNames-based id, e.g. "gn:2988507". With the user, it identifies a visit (D53). */
export type CityId = string;
/** ISO 3166-2 code, e.g. "FR-IDF", or a documented fallback id. */
export type RegionId = string;
/** ISO 3166-1 alpha-2, or a pseudo-code such as "XK" for a territory. */
export type CountryIso = string;
/** ISO 8601 timestamp, e.g. "2026-12-05T10:00:00.000Z". */
export type Timestamp = string;

/** How a city was added. "unknown" marks cities saved before this field existed. */
export type VisitSource = 'search' | 'map' | 'import' | 'unknown';

/**
 * A saved city: the only thing the user enters (data rule 1).
 * Regions, countries and statistics are always derived from these.
 * A removed city keeps its record with `deletedAt` set, so other devices
 * learn about the removal when sync arrives (D53).
 */
export interface Visit {
  cityId: CityId;
  name: string;
  lat: number;
  lon: number;
  countryIso: CountryIso;
  regionId: RegionId;
  source: VisitSource;
  addedAt: Timestamp;
  /** Last change made by the user. Re-tagging after a map-data update does not touch it. */
  updatedAt: Timestamp;
  deletedAt: Timestamp | null;
}

/** What search, the map and the region card hand over when adding a city. */
export interface CityRef {
  cityId: CityId;
  name: string;
  lat: number;
  lon: number;
  countryIso: CountryIso;
  regionId: RegionId;
}

/** A search suggestion (shared/search.ts). */
export interface Suggestion extends CityRef {
  regionName: string;
  population: number;
  /** "Paris, Île-de-France, FR" */
  label: string;
  /** The spelling the user matched when it isn't the main name ("Göteborg"). */
  matchedName: string | null;
}

export type Theme = 'system' | 'light' | 'dark';
export type Units = 'km' | 'mi';

/** Settings that follow the user across devices once accounts exist. */
export interface Profile {
  theme: Theme;
  units: Units;
  homeCityId: CityId | null;
  /** How the home city is shown ("Stockholm, Stockholm County, SE"), so no lookup is needed. */
  homeCityLabel: string | null;
  updatedAt: Timestamp | null;
}

/** One country's entry in countries.v<VERSION>.json, as far as shared code reads it. */
export interface CountryMeta {
  name: string;
  /** Number of regions that count: those with a city to add (D89). */
  regions: number;
  /** UN member state (only these count as "countries", D16). */
  un: boolean;
  /** [lon, lat] near the middle. */
  label?: [number, number];
}

/** One region's entry in regions.v<VERSION>.json, as far as shared code reads it. */
export interface RegionMeta {
  name: string;
  /** Country or territory it belongs to. */
  cc: CountryIso;
  /** Land area in km². */
  area?: number;
  /** [lon, lat] of its name on the map. */
  label?: [number, number];
  /** No city in our list lies in it, so it can't be filled in and doesn't count (D89, shared/coverage.ts). */
  noCities?: boolean;
}
