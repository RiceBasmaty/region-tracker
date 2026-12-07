import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { toExportJson, toExportCsv, parseImport, parseCsv } from '../shared/transfer.ts';
import { toVisit, removeVisit } from '../shared/visits.ts';
import { defaultProfile } from '../shared/profile.ts';
import { createVisitsStore } from '../app/src/data/visits-store.js';
import { createMemoryStorage } from '../app/src/data/storage.js';

const paris = toVisit({ cityId: 'gn:2988507', name: 'Paris', lat: 48.85341, lon: 2.3488, countryIso: 'FR', regionId: 'FR-IDF' }, 'search', '2026-11-14T10:00:00.000Z');
const goteborg = toVisit({ cityId: 'gn:2711537', name: 'Göteborg, "the" city', lat: 57.70716, lon: 11.96679, countryIso: 'SE', regionId: 'SE-O' }, 'map', '2026-11-15T10:00:00.000Z');
const names = { region: (id) => ({ 'FR-IDF': 'Île-de-France', 'SE-O': 'Västra Götaland' }[id] ?? id), country: (cc) => ({ FR: 'France', SE: 'Sweden' }[cc] ?? cc) };

describe('export and import', () => {
  test('JSON round trip keeps every city exactly; removed cities are not exported', () => {
    const { records } = removeVisit([paris, goteborg], 'gn:999');
    const json = toExportJson([...records, { ...paris, cityId: 'gn:1', deletedAt: 'T' }], { dataVersion: '2026-10.2', profile: defaultProfile(), at: 'T' });
    const r = parseImport(json);
    assert.equal(r.skipped, 0);
    assert.equal(r.dataVersion, '2026-10.2');
    assert.deepEqual(r.cities, [paris, goteborg].map(({ cityId, name, lat, lon, countryIso, regionId, addedAt }) => ({ cityId, name, lat, lon, countryIso, regionId, addedAt })));
    assert.equal(r.profile.units, 'km');
  });
  test('CSV round trip, including commas and quotes in a name', () => {
    const csv = toExportCsv([paris, goteborg], names);
    assert.match(csv.split('\r\n')[2], /^"Göteborg, ""the"" city",Västra Götaland,Sweden,SE-O,SE,/);
    const r = parseImport(csv);
    assert.equal(r.cities.length, 2);
    assert.equal(r.cities[1].name, 'Göteborg, "the" city');
    assert.equal(r.cities[1].lat, 57.70716);
  });
  test('a cell that a spreadsheet would run as a formula is neutralised', () => {
    const evil = { ...paris, name: '=HYPERLINK("http://x")' };
    const csv = toExportCsv([evil], names);
    assert.match(csv, /"'=HYPERLINK\(""http:\/\/x""\)"/);
    assert.equal(parseImport(csv).cities[0].name, '=HYPERLINK("http://x")');
  });
  test('bad rows are skipped and counted, never imported', () => {
    const file = { format: 'regions-export', version: 1, dataVersion: 'x', visits: [
      { cityId: 'gn:1', name: 'Ok', lat: 1, lon: 1, countryIso: 'fr', regionId: 'FR-IDF', addedAt: 'yesterday' },
      { cityId: 'gn:2', name: 'Bad lat', lat: 91, lon: 1, countryIso: 'FR', regionId: 'FR-IDF' },
      { cityId: '<img>', name: 'Bad id', lat: 1, lon: 1, countryIso: 'FR', regionId: 'FR-IDF' },
      { cityId: 'gn:3', name: '', lat: 1, lon: 1, countryIso: 'FR', regionId: 'FR-IDF' },
      'not an object',
      { cityId: 'gn:1', name: 'Duplicate', lat: 1, lon: 1, countryIso: 'FR', regionId: 'FR-IDF' },
    ] };
    const r = parseImport(JSON.stringify(file));
    assert.deepEqual(r.cities.map((c) => [c.cityId, c.countryIso, c.addedAt]), [['gn:1', 'FR', null]]);
    assert.equal(r.skipped, 4);
  });
  test('files that are not exports are refused with a message', () => {
    assert.throws(() => parseImport('{"hello": 1}'), /isn’t a Regions export/);
    assert.throws(() => parseImport('{broken'), /isn’t valid JSON/);
    assert.throws(() => parseImport('a,b\n1,2'), /isn’t a Regions export/);
    assert.throws(() => parseImport(JSON.stringify({ format: 'regions-export', version: 99, visits: [] })), /newer version/);
  });
  test('CSV reader handles quotes, CRLF and blank lines', () => {
    assert.deepEqual(parseCsv('a,"b,c"\r\n\r\n"d ""e""",f\n'), [['a', 'b,c'], ['d "e"', 'f']]);
  });
  test('importing into the store: adds new cities, skips saved ones, keeps their dates', async () => {
    const s = createVisitsStore({ storage: createMemoryStorage(), dataVersion: 'v1' });
    await s.init();
    await s.add(paris);
    const r = await s.importMany(parseImport(toExportJson([paris, goteborg], { dataVersion: 'v1' })).cities);
    assert.deepEqual(r, { added: 1, alreadySaved: 1 });
    assert.equal(s.get(goteborg.cityId).addedAt, goteborg.addedAt);
    assert.equal(s.get(goteborg.cityId).source, 'import');
  });
  test('a file made with other map data has its regions re-checked on import', async () => {
    const findCity = async () => ({ regionId: 'SE-NEW', countryIso: 'SE' });
    const storage = createMemoryStorage();
    const s = createVisitsStore({ storage, dataVersion: 'v2', findCity });
    await s.init();
    await s.importMany([{ ...goteborg }], { recheck: true });
    assert.equal(s.get(goteborg.cityId).regionId, 'SE-NEW');
    assert.equal((await storage.getAll())[0].regionId, 'SE-NEW');
  });
});
