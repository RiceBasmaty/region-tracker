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

/** The drawn map of one country (D80). Shipped with the app, one small file per country, kept once loaded. */
const outlines = new Map();
export function loadOutline(cc) {
  if (!outlines.has(cc)) {
    outlines.set(cc, getJson(drawingUrl(`outlines/v${DATA_VERSION}/${cc}.json`))
      .catch((err) => { outlines.delete(cc); throw err; }));
  }
  return outlines.get(cc);
}
