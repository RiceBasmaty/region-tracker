import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONTINENTS, continentOf, continentBySlug } from '../shared/continents.ts';
import { almostThere, citiesBySize, continentDetail, continentProgress, countryDetail, countryRows, displayPercent, exploredStep, findCountries, furthestPair, landShare, overview, records, visitedFirst } from '../shared/stats.ts';
import { countableMeta } from '../shared/coverage.ts';
import withoutCities from '../shared/regions-without-cities.json' with { type: 'json' };
import versions from '../data/data-version.json' with { type: 'json' };
import { removeVisit, stats, toVisit } from '../shared/visits.ts';

const unMembers = readFileSync(new URL('../data/un-member-states.txt', import.meta.url), 'utf8')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

describe('continents (D68, D77)', () => {
  test('every UN member state is in exactly one continent, and nothing else counts as one', () => {
    assert.deepEqual(CONTINENTS.flatMap((c) => c.un).sort(), [...unMembers].sort());
    assert.equal(unMembers.length, 193);
  });
  test('no code is listed twice', () => {
    const all = CONTINENTS.flatMap((c) => [...c.un, ...c.other]);
    assert.equal(new Set(all).size, all.length);
  });
  test('UN totals per continent', () => {
    assert.deepEqual(Object.fromEntries(CONTINENTS.map((c) => [c.slug, c.un.length])),
      { africa: 54, antarctica: 0, asia: 47, europe: 43, 'north-america': 23, oceania: 14, 'south-america': 12 });
  });
  test('countries on two continents follow the UN list; territories have their own', () => {
    for (const [cc, slug] of [['RU', 'europe'], ['TR', 'asia'], ['CY', 'asia'], ['EG', 'africa'], ['GL', 'north-america'], ['GF', 'south-america'], ['XK', 'europe'], ['AQ', 'antarctica']]) {
      assert.equal(continentOf(cc)?.slug, slug, cc);
    }
    assert.equal(continentOf('QQ'), null);
    assert.equal(continentBySlug('nope'), null);
  });
});

const REGIONS = {
  'FR-IDF': { name: 'Île-de-France', cc: 'FR', area: 10 }, 'FR-BRE': { name: 'Brittany', cc: 'FR', area: 20 },
  'FR-20R': { name: 'Corsica', cc: 'FR', area: 10 }, 'FR-PAC': { name: 'Provence', cc: 'FR', area: 30 },
  'SE-AB': { name: 'Stockholm County', cc: 'SE', area: 10 }, 'SE-O': { name: 'Västra Götaland', cc: 'SE', area: 20 },
  MC: { name: 'Monaco', cc: 'MC', area: 0 }, GL: { name: 'Greenland', cc: 'GL', area: 100 },
};
const COUNTRIES = {
  FR: { name: 'France', regions: 4, un: true }, SE: { name: 'Sweden', regions: 2, un: true },
  MC: { name: 'Monaco', regions: 1, un: true }, GL: { name: 'Greenland', regions: 1, un: false },
};
let n = 0;
const visit = (name, regionId, lat) => toVisit({ cityId: `gn:${++n}`, name, lat, lon: 0, regionId, countryIso: REGIONS[regionId].cc }, 'search', `2026-12-01T00:00:${String(n).padStart(2, '0')}Z`);
const paris = visit('Paris', 'FR-IDF', 48.9);
const versailles = visit('Versailles', 'FR-IDF', 48.8);
const rennes = visit('Rennes', 'FR-BRE', 48.1);
const nuuk = visit('Nuuk', 'GL', 64.2);
const stockholm = visit('Stockholm', 'SE-AB', 59.3);
const all = [paris, versailles, rennes, nuuk, stockholm];
const rowsOf = (visits) => countryRows(visits, COUNTRIES);

describe('stats pages', () => {
  test('percentages never round to "0%" when visited or "100%" when unfinished', () => {
    assert.deepEqual([[0, 5], [1, 1000], [999, 1000], [5, 5], [1, 3], [1, 0]].map(([a, b]) => displayPercent(a, b)), [0, 1, 99, 100, 33, 0]);
  });
  test('shade steps are 20% wide', () => {
    assert.deepEqual([[0, 10], [2, 10], [3, 10], [4, 10], [6, 10], [8, 10], [9, 10], [10, 10]].map(([a, b]) => exploredStep(a, b)), [0, 1, 1, 2, 2, 3, 3, 3]);
  });
  test('a row for every country, visited or not', () => {
    const rows = rowsOf(all);
    assert.deepEqual(rows.map((r) => [r.countryIso, r.cities, r.visitedRegions, r.totalRegions, r.percent]),
      [['FR', 3, 2, 4, 50], ['GL', 1, 1, 1, 100], ['MC', 0, 0, 1, 0], ['SE', 1, 1, 2, 50]]);
  });
  test('continents count UN members as countries and keep territories apart', () => {
    const by = Object.fromEntries(continentProgress(rowsOf(all)).map((c) => [c.continent.slug, c]));
    assert.equal(Object.keys(by).length, 7);
    assert.deepEqual([by.europe.countries, by.europe.totalCountries, by.europe.cities], [2, 3, 4]);
    assert.deepEqual([by['north-america'].countries, by['north-america'].territories], [0, 1]);
  });
  test('the parts add up to the map counter', () => {
    const s = stats(all, COUNTRIES);
    const parts = continentProgress(rowsOf(all));
    const sum = (k) => parts.reduce((t, c) => t + c[k], 0);
    assert.deepEqual([sum('cities'), sum('countries'), sum('territories')], [s.cities, s.countries, s.territories]);
  });
  test('land share counts each visited region once', () => {
    assert.equal(landShare([paris, versailles, rennes], REGIONS), 30 / 200);
    assert.equal(landShare([], REGIONS), 0);
  });
  test('almost there: largest share first, names what is left, skips small, finished and barely started countries (D97)', () => {
    const list = (visits) => almostThere(rowsOf(visits), visits, REGIONS).map((a) => [a.row.countryIso, a.missing.map((m) => m.name)]);
    assert.deepEqual(list(all), [['FR', ['Corsica', 'Provence']]]);           // Sweden has only 2 regions
    assert.deepEqual(list([paris]), []);                                       // one region: only just started
    const done = [paris, rennes, visit('Ajaccio', 'FR-20R', 41.9), visit('Nice', 'FR-PAC', 43.7)];
    assert.deepEqual(list(done), []);
  });
  test('regions without cities are left out of totals, "almost there" and "not yet" (D89)', () => {
    const meta = countableMeta({ regions: REGIONS, countries: COUNTRIES }, ['FR-20R', 'GL', 'XX-GONE']);
    assert.equal(meta.countries.FR.regions, 3);
    assert.equal(meta.countries.GL.regions, 1, 'a place with no cities at all keeps its total');
    assert.equal(COUNTRIES.FR.regions, 4, 'the loaded data is not changed');
    const done = [paris, rennes, visit('Nice', 'FR-PAC', 43.7)];
    assert.equal(countryRows(done, meta.countries).find((r) => r.countryIso === 'FR').percent, 100);
    assert.deepEqual(almostThere(countryRows(all, meta.countries), all, meta.regions)[0], undefined);   // 3 regions: too small for the list
    const detail = countryDetail([paris], 'FR', meta);
    assert.deepEqual(detail.unvisited.map((r) => r.name).sort(), ['Brittany', 'Provence']);
    assert.deepEqual(detail.uncounted.map((r) => r.name), ['Corsica']);
  });
  test('the list of regions without cities belongs to the current map data', () => {
    assert.equal(withoutCities.dataVersion, versions.dataVersion);
    assert.ok(withoutCities.regions.includes('AD-08') && !withoutCities.regions.includes('FR-IDF'));
  });
  test('records need two cities to compare; removed cities never count', () => {
    assert.equal(records([paris]), null);
    assert.equal(records(removeVisit([paris, nuuk], nuuk.cityId).records), null);
    const r = records(all);
    assert.deepEqual([r.northernmost.name, r.southernmost.name], ['Nuuk', 'Rennes']);
    assert.deepEqual([r.furthest.from.name, r.furthest.to.name].sort(), ['Nuuk', 'Rennes']);
    assert.ok(Math.abs(r.furthest.km - 1790) < 5, r.furthest.km);
    assert.deepEqual(r.busiestRegion, { regionId: 'FR-IDF', cities: 2 });
    assert.equal(records([paris, stockholm]).busiestRegion, null);
  });
  test('furthest apart, across the 180th meridian and at the poles', () => {
    const at = (name, lat, lon) => ({ ...paris, name, lat, lon });
    const pair = (...list) => { const f = furthestPair(list); return [f.from.name, f.to.name, Math.round(f.km / 100) * 100]; };
    assert.deepEqual(pair(at('Suva', -18.1, 178.4), at('Apia', -13.8, -171.8), at('Nadi', -17.8, 177.4)), ['Apia', 'Nadi', 1200]);
    assert.deepEqual(pair(at('North', 90, 0), at('Zero', 0, 0), at('South', -90, 50)), ['North', 'South', 20000]);
    assert.equal(furthestPair([paris]), null);
  });
  test('biggest city: from the shipped list of larger cities; left out when none is on it', () => {
    const id = (v) => v.cityId.replace('gn:', '');
    assert.equal(records(all).biggest, null, 'the list is still loading');
    assert.equal(records(all, { 999999: 5 }).biggest, null);
    const { biggest } = records(all, { [id(paris)]: 2139, [id(stockholm)]: 1515 });
    assert.deepEqual([biggest.visit.name, biggest.people], ['Paris', 2_139_000]);
  });
  test('overview: the newest region and its country, every region once, removed cities never count', () => {
    const { records: saved } = removeVisit(all, nuuk.cityId);
    const o = overview(saved, { countries: COUNTRIES, regions: REGIONS });
    assert.deepEqual([o.newest.regionId, o.newest.row.visitedRegions, o.newest.row.totalRegions], ['SE-AB', 1, 2]);
    assert.deepEqual(o.regions.map((r) => r.regionId), ['FR-IDF', 'FR-BRE', 'SE-AB']);
    assert.equal(o.totals.territories, 0);
    assert.equal(o.totalCountries, 3);
  });
  test('a continent: visited countries by regions, the others by distance, land of this continent only (D103)', () => {
    const at = (cc, lon, lat) => ({ ...COUNTRIES[cc], label: [lon, lat] });
    const meta = { regions: REGIONS, countries: { FR: at('FR', 2, 47), SE: at('SE', 16, 62), MC: at('MC', 7.4, 43.7), GL: at('GL', -40, 72), NO: { name: 'Norway', regions: 15, un: true, label: [9, 61] } } };
    const europe = continentBySlug('europe');
    const d = continentDetail(all, europe, meta);
    assert.deepEqual(d.visited.map((r) => r.countryIso), ['FR', 'SE']);
    assert.deepEqual(d.unvisited.map((r) => r.countryIso), ['NO', 'MC'], 'Norway is closer to Stockholm than Monaco is to Paris');
    assert.deepEqual([d.progress.countries, d.progress.totalCountries, d.progress.cities, d.visitedRegions], [2, 4, 4, 3]);
    assert.equal(d.landShare, 40 / 100);
    const empty = continentDetail([], europe, meta);
    assert.deepEqual([empty.landShare, empty.visited, empty.unvisited.map((r) => r.countryIso)], [0, [], ['FR', 'MC', 'NO', 'SE']]);
    assert.deepEqual(continentDetail(all, continentBySlug('north-america'), meta).visited.map((r) => r.countryIso), ['GL'], 'territories you have been to are listed');
  });
  test('nothing saved: zeros, nothing newest', () => {
    const o = overview([], { countries: COUNTRIES, regions: REGIONS });
    assert.deepEqual([o.totals.cities, o.landShare, o.newest, o.almostThere.length, o.regions.length], [0, 0, null, 0, 0]);
  });
});

describe('country page (D80)', () => {
  const meta = { countries: COUNTRIES, regions: { ...REGIONS,
    'FR-IDF': { ...REGIONS['FR-IDF'], label: [2.5, 48.7] }, 'FR-BRE': { ...REGIONS['FR-BRE'], label: [-3, 48.2] },
    'FR-20R': { ...REGIONS['FR-20R'], label: [9, 42] }, 'FR-PAC': { ...REGIONS['FR-PAC'], label: [6, 44] } } };
  const near = { 'FR-IDF': { near: ['FR-20R'] }, 'FR-BRE': { near: [] }, 'FR-20R': { near: ['FR-IDF', 'FR-PAC'] }, 'FR-PAC': { near: ['FR-20R'] } };
  const names = (list) => list.map((r) => r.name);

  test('regions: most cities first; not visited: neighbours of visited ones first, then the closest', () => {
    const d = countryDetail(all, 'FR', meta, near);
    assert.deepEqual(d.visited.map((r) => [r.name, r.cities.map((c) => c.name), r.step]), [['Île-de-France', ['Paris', 'Versailles'], 1], ['Brittany', ['Rennes'], 1]]);
    assert.deepEqual(names(d.unvisited), ['Corsica', 'Provence']);
    assert.deepEqual(names(countryDetail(all, 'FR', meta).unvisited), ['Provence', 'Corsica'], 'by distance while the outlines load');
  });
  test('numbers agree with the World page; only this country counts', () => {
    const d = countryDetail(all, 'FR', meta, near);
    assert.deepEqual(d.row, rowsOf(all).find((r) => r.countryIso === 'FR'));
    assert.equal(d.landShare, 30 / 70);
    assert.deepEqual(d.cities.map((v) => v.name), ['Rennes', 'Versailles', 'Paris']);
    assert.deepEqual([d.furthest.from.name, d.furthest.to.name, Math.round(d.furthest.km)], ['Paris', 'Rennes', 89]);
  });
  test('cities by population: largest first, unknown last by name', () => {
    const size = new Map([[paris.cityId, 2_100_000], [rennes.cityId, 220_000]]);
    assert.deepEqual(names(citiesBySize([rennes, versailles, paris], size)), ['Paris', 'Rennes', 'Versailles']);
    assert.deepEqual(names(citiesBySize([versailles, rennes, paris], new Map())), ['Paris', 'Rennes', 'Versailles']);
  });
  test('nothing visited, one city, removed cities, unknown country', () => {
    const empty = countryDetail([], 'FR', meta, near);
    assert.deepEqual([names(empty.unvisited), empty.visited, empty.landShare, empty.furthest], [['Brittany', 'Corsica', 'Île-de-France', 'Provence'], [], 0, null]);
    assert.equal(countryDetail([paris], 'FR', meta).furthest, null);
    assert.equal(countryDetail(removeVisit([paris], paris.cityId).records, 'FR', meta).row.cities, 0);
    assert.equal(countryDetail(all, 'ZZ', meta), null);
  });
});

describe('finding a country on Places (D106)', () => {
  const countries = Object.fromEntries([['FR', 'France'], ['GF', 'French Guiana'], ['US', 'United States'], ['GB', 'United Kingdom'], ['NL', 'Netherlands'], ['KR', 'South Korea'], ['CI', 'Ivory Coast'], ['TR', 'Turkey']]
    .map(([cc, name]) => [cc, { name, un: cc !== 'GF', regions: 1, local: { CI: 'Côte d’Ivoire', TR: 'Türkiye' }[cc] }]));
  const rows = countryRows([], countries);
  const find = (q) => findCountries(rows, q, countries).map((r) => r.countryIso);
  test('by the start of any word, whatever the accents and case', () => {
    assert.deepEqual(find('fr'), ['FR', 'GF']);
    assert.deepEqual(find('UNI'), ['GB', 'US']);
    assert.deepEqual(find('korea'), ['KR']);
    assert.deepEqual(find('cote d'), ['CI']);
    assert.deepEqual(find('turkiye'), ['TR']);
  });
  test('by code and by everyday names', () => {
    assert.equal(find('gb')[0], 'GB');
    assert.deepEqual(find('holland'), ['NL']);
    assert.deepEqual(find('usa'), ['US']);
  });
  test('nothing for an empty or unknown name', () => {
    assert.deepEqual(find('  '), []);
    assert.deepEqual(find('atlantis'), []);
  });
  test('visited countries come first, then the alphabet', () => {
    const list = [['b', 0], ['d', 2], ['a', 0], ['c', 1]].map(([name, cities]) => ({ name, cities }));
    assert.deepEqual(visitedFirst(list, (r) => r.name).map((r) => r.name), ['c', 'd', 'a', 'b']);
  });
});
