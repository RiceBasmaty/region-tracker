// Region/country metadata (names, label points). Loaded after the first map frame.
import { dataUrl, DATA_VERSION } from '../config.js';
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

/** The satellite picture of one country (D86), for countries whose outline file has a `satellite` box. */
export const satelliteUrl = (cc) => `${import.meta.env.BASE_URL}satellite/v${DATA_VERSION}/${cc}.webp`;

/** The drawn map of one country (D80). Shipped with the app, one small file per country, kept once loaded. */
const outlines = new Map();
export function loadOutline(cc) {
  if (!outlines.has(cc)) {
    outlines.set(cc, getJson(`${import.meta.env.BASE_URL}outlines/v${DATA_VERSION}/${cc}.json`)
      .catch((err) => { outlines.delete(cc); throw err; }));
  }
  return outlines.get(cc);
}
