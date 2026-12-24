// The main search box: cities from the index, plus regions, countries and areas to go to (D90).
// The home-city search in Profile keeps using the city index alone.
import { buildPlaceIndex, matchPlaces, mergeSuggestions } from '../../../shared/places-search.ts';

const LIMIT = 8;
/** Cities never wait longer than this for the names of regions and countries. */
const PATIENCE_MS = 600;

export function createPlaceSearch({ index, loadMeta }) {
  let areas = null;
  let places = null;
  let ready = null;
  let countryCities = null;

  const load = () => ready ??= Promise.all([loadMeta(), import('./areas.json')])
    .then(([meta, file]) => {
      areas = new Map(file.default.areas.map((a) => [a.name, a]));
      places = buildPlaceIndex({ ...meta, areas: file.default.areas });
    })
    .catch((err) => { ready = null; console.warn('[places] search shows cities only', err); });

  return {
    minChars() { load(); return index.minChars(); },
    async search(query) {
      const [cities] = await Promise.all([
        index.search(query),
        places ? null : Promise.race([load(), new Promise((r) => setTimeout(r, PATIENCE_MS))]),
      ]);
      return mergeSuggestions(cities, places ? matchPlaces(places, query) : [], query, LIMIT);
    },
    /** One entry of areas.json; only asked for after it was found by a search. */
    area: (name) => areas.get(name),
    /** The largest cities of a country, for its card. */
    async countryCities(cc) {
      countryCities ??= import('./country-cities.json').then((m) => m.default.countries).catch((err) => { countryCities = null; throw err; });
      return ((await countryCities)[cc] ?? []).map(([id, name, lat, lon, population, regionId]) => ({ cityId: `gn:${id}`, name, lat, lon, population, regionId }));
    },
  };
}
