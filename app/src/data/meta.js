// Region/country metadata (names, label points). Loaded after the first map frame.
import { DATA_VERSION, cdnUrl, dataUrl } from '../config.js';
import SATELLITE_TILES from '../../../data/satellite-tiles.json' with { type: 'json' };
import { countableMeta } from '../../../shared/coverage.ts';
import withoutCities from '../../../shared/regions-without-cities.json';

async function getJson(url, { retries = 2 } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw Object.assign(new Error(`${res.status} ${res.statusText} for ${url}`), { final: res.status === 404 });
      return await res.json();
    } catch (err) {
      if (err.final || attempt >= retries) throw err;   // a missing file stays missing: don't wait for it
      await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
    }
  }
}

export async function loadMeta() {
  const [regions, countries] = await Promise.all([
    getJson(dataUrl(`regions.v${DATA_VERSION}.json`)),
    getJson(dataUrl(`countries.v${DATA_VERSION}.json`)),
  ]);
  return countableMeta({ regions, countries }, withoutCities.regions);
}

/** Which places have a flag, and their credits (D64). Separate from loadMeta so a slow or missing
 *  flag list never holds up region names; if it fails, cards simply show no flag. */
export function loadFlags() {
  return getJson(dataUrl(`flags.v${DATA_VERSION}.json`), { retries: 1 });
}

/** A drawing or picture shipped with the app. The stamp changes with their content (vite.config.js), so a saved old copy is never used. */
const drawingUrl = (path) => `${import.meta.env.BASE_URL}${path}?v=${import.meta.env.VITE_DRAWINGS_STAMP}`;

/** The satellite picture of one country (D87), for countries whose outline file has a `satellite` box. */
export const satelliteUrl = (cc) => drawingUrl(`satellite/v${DATA_VERSION}/${cc}.webp`);

/** Sharp satellite tiles of one country (D87): { url, zoom: [first, last] }, or null. */
export function satelliteTiles(cc) {
  const t = SATELLITE_TILES.countries[cc];
  return t ? { url: new URL(cdnUrl(`fixtures/${t.file}`), location.href).href, zoom: t.zoom } : null;
}

/** Files shipped with the app, kept once loaded. A failed one is asked for again next time. */
const kept = new Map();
function loadDrawing(path) {
  if (!kept.has(path)) kept.set(path, getJson(drawingUrl(path)).catch((err) => { kept.delete(path); throw err; }));
  return kept.get(path);
}
/** The drawn map of one country (D80): one small file per country. */
export const loadOutline = (cc) => loadDrawing(`outlines/v${DATA_VERSION}/${cc}.json`);
/** The small map of one continent (D96): { land, regions: { regionId: path } } in a 1000 x 1000 box. */
export const loadContinentMap = (slug) => loadDrawing(`continents/v${DATA_VERSION}/${slug}.json`);
/** Thousands of people in each of the world's larger cities, by GeoNames id (D97). */
export const loadBigCities = () => loadDrawing(`big-cities/v${DATA_VERSION}.json`);
