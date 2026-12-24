import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { addVisit, removeVisit, restoreVisit, deriveVisited, heatStep, regionHeat, liveVisits, stats, toVisit, upgradeV1Visit } from '../shared/visits.ts';

const remove = (records, id) => removeVisit(records, id, 'T-removed').records;

const paris = toVisit({ cityId: 'gn:2988507', name: 'Paris', lat: 48.85, lon: 2.35, countryIso: 'FR', regionId: 'FR-IDF' }, 'search', '2026-11-14T00:00:00Z');
const versailles = toVisit({ cityId: 'gn:2970153', name: 'Versailles', lat: 48.8, lon: 2.13, countryIso: 'FR', regionId: 'FR-IDF' }, 'map', '2026-11-14T00:00:01Z');
const lyon = toVisit({ cityId: 'gn:2996944', name: 'Lyon', lat: 45.75, lon: 4.85, countryIso: 'FR', regionId: 'FR-ARA' }, 'search', '2026-11-14T00:00:02Z');
const stockholm = toVisit({ cityId: 'gn:2673730', name: 'Stockholm', lat: 59.33, lon: 18.07, countryIso: 'SE', regionId: 'SE-AB' }, 'search', '2026-11-14T00:00:03Z');

describe('visits', () => {
  test('stored shape is exactly the city record plus sync fields (data rule 1, D53)', () => {
    assert.deepEqual(Object.keys(paris).sort(),
      ['addedAt', 'cityId', 'countryIso', 'deletedAt', 'lat', 'lon', 'name', 'regionId', 'source', 'updatedAt']);
    assert.equal(paris.updatedAt, paris.addedAt);
    assert.equal(paris.deletedAt, null);
    assert.equal(paris.source, 'search');
  });
  test('adding a city twice never creates a duplicate', () => {
    const { records, added } = addVisit([], paris);
    assert.equal(added, true);
    const again = addVisit(records, { ...paris, addedAt: 'later' });
    assert.equal(again.added, false);
    assert.equal(again.records, records); // same list object: nothing changed
    assert.equal(again.records.length, 1);
  });
  test('removing keeps a record with deletedAt, so sync can pass the removal on', () => {
    const { records, removed } = removeVisit([paris, lyon], paris.cityId, 'T2');
    assert.equal(records.length, 2);
    assert.equal(removed.deletedAt, 'T2');
    assert.equal(removed.updatedAt, 'T2');
    assert.deepEqual(liveVisits(records).map((v) => v.name), ['Lyon']);
    assert.equal(removeVisit(records, paris.cityId).removed, null); // already removed
  });
  test('adding a removed city again revives the same record (still one per city)', () => {
    const records = remove([paris], paris.cityId);
    const again = toVisit(paris, 'map', 'T3');
    const r = addVisit(records, again);
    assert.equal(r.added, true);
    assert.equal(r.records.length, 1);
    assert.deepEqual(r.visit, { ...again, addedAt: 'T3' });
  });
  test('undo of a removal brings the city back as it was', () => {
    const records = remove([paris], paris.cityId);
    const { restored } = restoreVisit(records, paris.cityId, 'T4');
    assert.equal(restored.deletedAt, null);
    assert.equal(restored.addedAt, paris.addedAt);
    assert.equal(restored.updatedAt, 'T4');
    assert.equal(restoreVisit([paris], paris.cityId).restored, null); // nothing to restore
  });
  test('regions and countries are derived from live cities only', () => {
    const { regions, countries } = deriveVisited([paris, versailles, lyon, stockholm]);
    assert.deepEqual([...regions.keys()].sort(), ['FR-ARA', 'FR-IDF', 'SE-AB']);
    assert.deepEqual(regions.get('FR-IDF').map((v) => v.name), ['Paris', 'Versailles']);
    assert.deepEqual([...countries.get('FR')].sort(), ['FR-ARA', 'FR-IDF']);
    const withRemoved = remove([paris, versailles, lyon, stockholm], stockholm.cityId);
    assert.ok(!deriveVisited(withRemoved).countries.has('SE'));
  });
  test('deleting one of two cities keeps the region visited; deleting the last un-highlights it', () => {
    let records = [paris, versailles, lyon];
    records = remove(records, paris.cityId);
    assert.ok(deriveVisited(records).regions.has('FR-IDF'));
    records = remove(records, versailles.cityId);
    assert.ok(!deriveVisited(records).regions.has('FR-IDF'));
    assert.ok(deriveVisited(records).countries.has('FR'));
    records = remove(records, lyon.cityId);
    assert.equal(deriveVisited(records).countries.size, 0);
  });
  test('records saved before storage v2 are upgraded, and upgrading twice changes nothing', () => {
    const v1 = { cityId: 'gn:1', name: 'A', lat: 1, lon: 2, countryIso: 'FR', regionId: 'FR-IDF', addedAt: 'T0' };
    const v2 = upgradeV1Visit(v1);
    assert.deepEqual(v2, { ...v1, source: 'unknown', updatedAt: 'T0', deletedAt: null });
    assert.deepEqual(upgradeV1Visit(v2), v2);
  });
  test('only UN member states count as countries; territories keep their regions', () => {
    const sanJuan = toVisit({ cityId: 'gn:4568127', name: 'San Juan', lat: 18.47, lon: -66.1, countryIso: 'PR', regionId: 'PR-X1A2B3C' }, 'search', 't');
    const meta = { FR: { name: 'France', regions: 13, un: true }, PR: { name: 'Puerto Rico', regions: 78, un: false } };
    const s = stats([paris, sanJuan], meta);
    assert.equal(s.countries, 1);
    assert.equal(s.territories, 1);
    assert.equal(s.regions, 2);
    assert.deepEqual(s.perCountry.map((c) => [c.countryIso, c.isUnMember]), [['FR', true], ['PR', false]]);
  });
  test('before names load, countries are not mistaken for territories', () => {
    const s = stats([paris, stockholm], null);
    assert.deepEqual([s.countries, s.territories], [2, 0]);
  });
  test('stats ignore removed cities', () => {
    const meta = { FR: { name: 'France', regions: 13, un: true } };
    assert.equal(stats(remove([paris, lyon], lyon.cityId), meta).cities, 1);
  });
  test('stats: % of regions per country', () => {
    const meta = { FR: { name: 'France', regions: 13, un: true }, SE: { name: 'Sweden', regions: 21, un: true } };
    const s = stats([paris, versailles, lyon, stockholm], meta);
    assert.equal(s.cities, 4);
    assert.equal(s.regions, 3);
    assert.equal(s.countries, 2);
    assert.equal(s.territories, 0);
    assert.deepEqual(s.perCountry.map((c) => [c.countryIso, c.visitedRegions, c.totalRegions, c.percent]),
      [['FR', 2, 13, 15.4], ['SE', 1, 21, 4.8]]);
  });
});

describe('region shading by city count (D73)', () => {
  test('steps start at 1, 2, 4, 6 and 10 cities', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 9, 10, 250].map(heatStep), [0, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });
  test('regionHeat gives each visited region its step; removed cities do not count', () => {
    const v = (id, rid) => toVisit({ cityId: id, name: id, lat: 0, lon: 0, countryIso: rid.slice(0, 2), regionId: rid });
    const records = [v('gn:1', 'FR-IDF'), v('gn:2', 'FR-IDF'), v('gn:3', 'SE-AB')];
    const removed = removeVisit(records, 'gn:2').records;
    assert.deepEqual(new Map(regionHeat(deriveVisited(records))), new Map([['FR-IDF', 2], ['SE-AB', 1]]));
    assert.deepEqual(new Map(regionHeat(deriveVisited(removed))), new Map([['FR-IDF', 1], ['SE-AB', 1]]));
  });
});
