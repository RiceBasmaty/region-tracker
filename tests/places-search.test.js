import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlaceIndex, matchPlaces, mergeSuggestions } from '../shared/places-search.ts';
import { describeArea, describeCountry } from '../app/src/ui/region-model.js';
import areasFile from '../app/src/data/areas.json' with { type: 'json' };
import countryCities from '../app/src/data/country-cities.json' with { type: 'json' };
import versions from '../data/data-version.json' with { type: 'json' };

const regions = {
  'IT-82': { name: 'Sicily', local: 'Sicilia', cc: 'IT', area: 25000 }, 'GR-L': { name: 'South Aegean', cc: 'GR', area: 5000 },
  'SE-AB': { name: 'Stockholm County', cc: 'SE', area: 6500 }, 'ID-BA': { name: 'Bali', cc: 'ID', area: 5700 },
  'LU-LU': { name: 'Luxembourg', cc: 'LU', area: 900 }, 'AD-08': { name: 'Escaldes-Engordany', cc: 'AD', noCities: true },
};
const countries = Object.fromEntries([['IT', 'Italy'], ['GR', 'Greece'], ['SE', 'Sweden'], ['ID', 'Indonesia'], ['LU', 'Luxembourg'], ['AD', 'Andorra']]
  .map(([cc, name]) => [cc, { name, regions: 3, un: true }]));
const santorini = { name: 'Santorini', names: ['Thira'], kind: 'Island', regions: ['GR-L'], bbox: [25.33, 36.32, 25.5, 36.48] };
const index = buildPlaceIndex({ regions, countries, areas: [santorini] });
const city = (name, regionId, population) => ({ cityId: `gn:${name}${regionId}`, name, regionId, countryIso: regionId.split('-')[0], population, matchedName: null, label: name });
const search = (q, cities = []) => mergeSuggestions(cities, matchPlaces(index, q), q, 8).map((s) => (s.kind ? `${s.name} (${s.place})` : `city ${s.name}`));

describe('regions, countries and areas in the search (D90)', () => {
  test('a region is found by either name and says what it is', () => {
    assert.deepEqual(search('sicily'), ['Sicily (Region · Italy)']);
    assert.equal(matchPlaces(index, 'sicilia')[0].suggestion.matchedName, 'Sicilia');
  });
  test('an island inside a region is found, also by its other name', () => {
    assert.deepEqual(search('santorini'), ['Santorini (Island · Greece)']);
    assert.equal(matchPlaces(index, 'THÍRA')[0].suggestion.id, 'Santorini');
  });
  test('a place named exactly like the query leads small namesakes', () => {
    assert.deepEqual(search('bali', [city('Bali', 'IN-WB', 290_000)]), ['Bali (Region · Indonesia)', 'city Bali']);
  });
  test('a city comes first when it is large or lies in the place of that name', () => {
    assert.deepEqual(search('stockholm', [city('Stockholm', 'SE-AB', 1_500_000)]), ['city Stockholm', 'Stockholm County (Region · Sweden)']);
    assert.deepEqual(search('luxembourg', [city('Luxembourg', 'LU-LU', 76_000)]), ['city Luxembourg', 'Luxembourg (Country)']);
  });
  test('a name that only matches without "County" or "Province" waits behind a sizeable city', () => {
    assert.deepEqual(search('stockholm', [city('Stockholm', 'XX-1', 90_000)])[0], 'city Stockholm');
    assert.deepEqual(search('stockholm', [city('Stockholm', 'XX-1', 900)])[0], 'Stockholm County (Region · Sweden)');
  });
  test('a half-typed name keeps the first three cities on top', () => {
    const cities = ['Balikesir', 'Balikpapan', 'Balingen', 'Balintang'].map((n) => city(n, 'XX-1', 5000));
    assert.deepEqual(search('bal', cities), ['city Balikesir', 'city Balikpapan', 'city Balingen', 'Bali (Region · Indonesia)', 'city Balintang']);
  });
  test('one character finds nothing; a region with nothing to add is not offered', () => {
    assert.deepEqual(search('s'), []);
    assert.deepEqual(search('escaldes'), []);
  });
});

describe('cards for areas and countries', () => {
  const fira = { cityId: 'gn:1', name: 'Firá', regionId: 'GR-L', countryIso: 'GR', lat: 36.42, lon: 25.43 };
  const rhodes = { cityId: 'gn:2', name: 'Rhodes', regionId: 'GR-L', countryIso: 'GR', lat: 36.44, lon: 28.22 };
  test('an island lists its own towns only, and names the region they fill in', () => {
    const m = describeArea(santorini, { regions, countries, visits: [rhodes], places: [rhodes, fira] });
    assert.deepEqual([m.visited, m.quickAdd.map((p) => p.name), m.note], [false, ['Firá'], 'Cities here fill in South Aegean.']);
    assert.deepEqual(describeArea(santorini, { regions, countries, visits: [rhodes, fira], places: [rhodes, fira] }).cities.map((c) => c.name), ['Firá']);
  });
  test('a country shows how many of its regions are filled in', () => {
    assert.equal(describeCountry('GR', { regions, countries, visits: [fira, rhodes] }).status, 'Visited · 1 of 3 regions');
  });
});

describe('the lists shipped with the app', () => {
  test('every area is complete, with a sensible box, and listed once', () => {
    const names = areasFile.areas.map((a) => a.name);
    assert.equal(new Set(names).size, names.length);
    for (const a of areasFile.areas) {
      const [w, s, e, n] = a.bbox;
      assert.ok(a.kind && Array.isArray(a.names) && a.regions.length && w < e && s < n && Math.abs(s) < 90 && Math.abs(n) < 90, a.name);
      for (const id of a.regions) {
        const found = countryCities.countries[id.split('-')[0]];
        assert.ok(found, `${a.name}: unknown country in ${id}`);
      }
    }
  });
  test('the country lists belong to the current map data', () => {
    assert.equal(countryCities.dataVersion, versions.dataVersion);
    assert.equal(countryCities.countries.FR[0][1], 'Paris');
  });
});
