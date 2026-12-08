// Export and import of the visited-cities list. Pure functions: no files, no DOM.
// An import file is untrusted input: every field is checked, sizes are capped, and
// anything doubtful is skipped and counted, never half-imported.
import type { CityRef, Profile, Timestamp, Visit } from './types.ts';
import { isLive } from './visits.ts';

// The format id keeps its pre-rename value (D45, D72) so every file exported so far imports.
export const EXPORT_FORMAT = 'regions-export';
export const EXPORT_VERSION = 1;
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_CITIES = 50_000;

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: Timestamp;
  /** Map-data version the regions were computed with; on import a different one triggers a re-check. */
  dataVersion: string;
  visits: Pick<Visit, 'cityId' | 'name' | 'lat' | 'lon' | 'countryIso' | 'regionId' | 'addedAt'>[];
  profile?: Pick<Profile, 'theme' | 'units' | 'homeCityId' | 'homeCityLabel'>;
}

export function toExportJson(records: readonly Visit[], { dataVersion, profile, at = new Date().toISOString() }:
  { dataVersion: string; profile?: Profile; at?: Timestamp }): string {
  const file: ExportFile = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: at,
    dataVersion,
    visits: records.filter(isLive).map(({ cityId, name, lat, lon, countryIso, regionId, addedAt }) => ({ cityId, name, lat, lon, countryIso, regionId, addedAt })),
  };
  if (profile) file.profile = { theme: profile.theme, units: profile.units, homeCityId: profile.homeCityId, homeCityLabel: profile.homeCityLabel };
  return JSON.stringify(file, null, 2);
}

export const CSV_COLUMNS = ['name', 'region', 'country', 'regionId', 'countryIso', 'lat', 'lon', 'addedAt', 'cityId'] as const;

/** A spreadsheet cell: quoted when needed; a leading = + - @ is neutralised so a spreadsheet never runs it as a formula. */
function csvCell(value: unknown): string {
  let s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** CSV for spreadsheets (Google Sheets, Excel). `names` turns ids into readable region and country names. */
export function toExportCsv(records: readonly Visit[], names: { region: (id: string) => string; country: (cc: string) => string }): string {
  const rows = records.filter(isLive).map((v) => [v.name, names.region(v.regionId), names.country(v.countryIso), v.regionId, v.countryIso, v.lat, v.lon, v.addedAt, v.cityId]);
  return [CSV_COLUMNS, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

export interface ImportedCity extends CityRef { addedAt: Timestamp | null }

export interface ImportResult {
  cities: ImportedCity[];
  /** Rows that weren't a valid city (counted, never imported). */
  skipped: number;
  /** Map-data version of the file (JSON exports only). */
  dataVersion: string | null;
  profile: Partial<Profile> | null;
}

const CITY_ID = /^gn:\d{1,12}$/;
const CODE = /^[A-Z0-9]{2,3}$/;
const REGION_ID = /^[A-Za-z0-9-]{2,24}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** One untrusted record -> a city, or null. */
export function validateCity(raw: Record<string, unknown>): ImportedCity | null {
  const str = (k: string) => (typeof raw[k] === 'string' ? (raw[k] as string).trim() : String(raw[k] ?? '').trim());
  const num = (k: string) => (typeof raw[k] === 'number' ? (raw[k] as number) : Number(str(k)));
  const cityId = str('cityId');
  const name = str('name');
  const countryIso = str('countryIso').toUpperCase();
  const regionId = str('regionId');
  const lat = num('lat');
  const lon = num('lon');
  const addedAt = str('addedAt');
  if (!CITY_ID.test(cityId) || !name || name.length > 200 || !CODE.test(countryIso) || !REGION_ID.test(regionId)) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { cityId, name, lat, lon, countryIso, regionId, addedAt: ISO_TIME.test(addedAt) ? addedAt : null };
}

function dedupe(cities: ImportedCity[]): ImportedCity[] {
  const seen = new Map<string, ImportedCity>();
  for (const c of cities) if (!seen.has(c.cityId)) seen.set(c.cityId, c);
  return [...seen.values()];
}

/**
 * Read an export file (our JSON, or our CSV, possibly edited in a spreadsheet).
 * Throws an Error with a message for the user when the whole file can't be used.
 */
export function parseImport(text: string): ImportResult {
  if (text.length > MAX_IMPORT_BYTES) throw new Error('This file is too big to be a Utmark export.');
  const trimmed = text.replace(/^﻿/, '').trim();
  if (trimmed.startsWith('{')) {
    let data: unknown;
    try { data = JSON.parse(trimmed); } catch { throw new Error('This file isn’t valid JSON.'); }
    const file = data as Partial<ExportFile>;
    if (file?.format !== EXPORT_FORMAT || !Array.isArray(file.visits)) throw new Error('This JSON file isn’t a Utmark export.');
    if ((file.version ?? 0) > EXPORT_VERSION) throw new Error('This file comes from a newer version of Utmark. Reload the app and try again.');
    if (file.visits.length > MAX_IMPORT_CITIES) throw new Error(`This file has more than ${MAX_IMPORT_CITIES.toLocaleString('en')} cities.`);
    const valid = file.visits.map((v) => (v && typeof v === 'object' ? validateCity(v as Record<string, unknown>) : null));
    const cities = dedupe(valid.filter((c): c is ImportedCity => c != null));
    return {
      cities,
      skipped: file.visits.length - valid.filter(Boolean).length,
      dataVersion: typeof file.dataVersion === 'string' ? file.dataVersion : null,
      profile: file.profile && typeof file.profile === 'object' ? file.profile : null,
    };
  }
  const rows = parseCsv(trimmed);
  const header = rows[0]?.map((h) => h.trim());
  if (!header || !['cityId', 'lat', 'lon', 'regionId', 'countryIso', 'name'].every((c) => header.includes(c))) {
    throw new Error('This file isn’t a Utmark export (JSON or CSV).');
  }
  const body = rows.slice(1);
  if (body.length > MAX_IMPORT_CITIES) throw new Error(`This file has more than ${MAX_IMPORT_CITIES.toLocaleString('en')} cities.`);
  const valid = body.map((r) => validateCity(Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').replace(/^'(?=[=+\-@])/, '')]))));
  return { cities: dedupe(valid.filter((c): c is ImportedCity => c != null)), skipped: valid.filter((c) => c == null).length, dataVersion: null, profile: null };
}
