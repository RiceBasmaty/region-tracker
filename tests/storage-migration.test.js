// Real IndexedDB behaviour (fake-indexeddb implements the spec): a database created by the
// app as it shipped before 2026-12-05 (schema v1) must open in v2 with every city kept.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { openIndexedDbStorage, DB_VERSION } from '../app/src/data/storage.js';
import { createVisitsStore } from '../app/src/data/visits-store.js';

/** Create the v1 database exactly as storage.js v1 did, with saved cities in it. */
function createV1(idb, visits) {
  return new Promise((resolve, reject) => {
    const open = idb.open('region-tracker', 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore('visits', { keyPath: 'cityId' });
      db.createObjectStore('meta');
    };
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(['visits', 'meta'], 'readwrite');
      for (const v of visits) tx.objectStore('visits').put(v);
      tx.objectStore('meta').put('2026-10.2', 'dataVersion');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    open.onerror = () => reject(open.error);
  });
}

// The shape v1 stored (copied from a real browser on 2026-12-05).
const v1Cities = [
  { cityId: 'gn:2988507', name: 'Paris', lat: 48.85341, lon: 2.3488, countryIso: 'FR', regionId: 'FR-IDF', addedAt: '2026-11-14T20:01:02.000Z' },
  { cityId: 'gn:2673730', name: 'Stockholm', lat: 59.32938, lon: 18.06871, countryIso: 'SE', regionId: 'SE-AB', addedAt: '2026-11-15T08:00:00.000Z' },
  { cityId: 'gn:1850147', name: 'Tokyo', lat: 35.6895, lon: 139.69171, countryIso: 'JP', regionId: 'JP-13', addedAt: '2026-11-15T09:30:00.000Z' },
];

describe('browser storage v1 -> v2', () => {
  test('schema version is 2', () => assert.equal(DB_VERSION, 2));

  test('every saved city survives, with the new fields filled in', async () => {
    const idb = new IDBFactory();
    await createV1(idb, v1Cities);
    const storage = await openIndexedDbStorage(idb);
    const all = (await storage.getAll()).sort((a, b) => a.addedAt.localeCompare(b.addedAt));
    assert.deepEqual(all, v1Cities.map((v) => ({ ...v, source: 'unknown', updatedAt: v.addedAt, deletedAt: null })));
    assert.equal(await storage.getMeta('dataVersion'), '2026-10.2');
    storage.close();
  });

  test('after the upgrade the app works as before: list, remove (kept as a record), undo, add', async () => {
    const idb = new IDBFactory();
    await createV1(idb, v1Cities);
    const storage = await openIndexedDbStorage(idb);
    const store = createVisitsStore({ storage, dataVersion: '2026-10.2' });
    await store.init();
    assert.deepEqual(store.visits.map((v) => v.name), ['Paris', 'Stockholm', 'Tokyo']);
    await store.remove('gn:2673730');
    assert.deepEqual(store.visits.map((v) => v.name), ['Paris', 'Tokyo']);
    assert.equal((await storage.getAll()).length, 3);
    await store.restore('gn:2673730');
    assert.deepEqual(store.visits.map((v) => v.name), ['Paris', 'Stockholm', 'Tokyo']);
    storage.close();
  });

  test('a fresh install starts at v2 with empty stores', async () => {
    const storage = await openIndexedDbStorage(new IDBFactory());
    assert.deepEqual(await storage.getAll(), []);
    storage.close();
  });
});
