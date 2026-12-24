// Which regions count towards a country's total (D89). A region without a single city in our list
// can't be filled in, so counting it would make its country impossible to finish.
import type { CountryIso, CountryMeta, RegionId, RegionMeta } from './types.ts';

/**
 * The map data's region and country lists, with those regions marked `noCities` and left out of the
 * totals. A place where no region has a city (an uninhabited territory) keeps its total.
 */
export function countableMeta<R extends RegionMeta, C extends CountryMeta>(
  meta: { regions: Record<RegionId, R>; countries: Record<CountryIso, C> }, regionsWithoutCities: readonly RegionId[],
): { regions: Record<RegionId, R>; countries: Record<CountryIso, C> } {
  const regions = { ...meta.regions };
  const missing = new Map<CountryIso, number>();
  for (const id of regionsWithoutCities) {
    const region = regions[id];
    if (!region) continue;                     // the list is from another version of the map data
    regions[id] = { ...region, noCities: true };
    missing.set(region.cc, (missing.get(region.cc) ?? 0) + 1);
  }
  const countries = { ...meta.countries };
  for (const [cc, n] of missing) {
    const country = countries[cc];
    if (country && country.regions > n) countries[cc] = { ...country, regions: country.regions - n };
  }
  return { regions, countries };
}
