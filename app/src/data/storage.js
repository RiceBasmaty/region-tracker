// Device storage for visits and the profile. IndexedDB when available; an in-memory
// fallback otherwise (e.g. some private-browsing modes), so the app still works and can say so.
//
// Schema history (never edit an old step; add a new `if (oldVersion < N)` block):
//   v1 (2026-11-14): object store "visits" (key: cityId) and "meta" (key/value, e.g. dataVersion).
//   v2 (2026-12-05): every visit gets source, updatedAt, deletedAt (D53). Removed cities are kept
//                    with deletedAt set. The profile lives in "meta" under the key "profile".
// The database name stays "region-tracker" after the rename to Regions (D45): renaming it would
// lose every saved city.
import { upgradeV1Visit } from '../../../shared/visits.ts';

const DB_NAME = 'region-tracker';
export const DB_VERSION = 2;

const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

/** Runs inside the upgrade transaction: if any step throws, the browser keeps the old version untouched. */
export function upgrade(db, tx, oldVersion) {
  if (oldVersion < 1) {
    db.createObjectStore('visits', { keyPath: 'cityId' });
    db.createObjectStore('meta');
  }
  if (oldVersion < 2 && oldVersion >= 1) {
    const visits = tx.objectStore('visits');
    visits.openCursor().onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor) return;
      cursor.update(upgradeV1Visit(cursor.value));
      cursor.continue();
    };
  }
}

function openDb(idb = globalThis.indexedDB) {
  return new Promise((resolve, reject) => {
    if (!idb) return reject(new Error('IndexedDB not available'));
    const open = idb.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = (e) => upgrade(open.result, open.transaction, e.oldVersion);
    open.onsuccess = () => {
      const db = open.result;
      // Another tab opened a newer version: close so it can upgrade, and reload into the new app.
      db.onversionchange = () => { db.close(); globalThis.location?.reload(); };
      resolve(db);
    };
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('Storage is blocked by another open tab of an older version'));
  });
}

export async function openIndexedDbStorage(idb) {
  const db = await openDb(idb);
  const tx = (store, mode, fn) => {
    const t = db.transaction(store, mode);
    const result = fn(t.objectStore(store));
    return new Promise((resolve, reject) => {
      t.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error ?? new Error('Storage transaction aborted (disk full?)'));
    });
  };
  // Ask the browser not to evict our data under storage pressure (best effort, silent).
  globalThis.navigator?.storage?.persist?.().catch(() => {});
  return {
    kind: 'indexeddb',
    getAll: () => tx('visits', 'readonly', (s) => s.getAll()),
    put: (visit) => tx('visits', 'readwrite', (s) => s.put(visit)),
    putMany: (visits) => tx('visits', 'readwrite', (s) => { for (const v of visits) s.put(v); }),
    getMeta: async (key) => req(db.transaction('meta').objectStore('meta').get(key)),
    setMeta: (key, value) => tx('meta', 'readwrite', (s) => s.put(value, key)),
    close: () => db.close(),
  };
}

export function createMemoryStorage(initial = []) {
  const visits = new Map(initial.map((v) => [v.cityId, structuredClone(v)]));
  const meta = new Map();
  return {
    kind: 'memory',
    getAll: async () => [...visits.values()].map((v) => structuredClone(v)),
    put: async (v) => { visits.set(v.cityId, structuredClone(v)); },
    putMany: async (vs) => { for (const v of vs) visits.set(v.cityId, structuredClone(v)); },
    getMeta: async (k) => structuredClone(meta.get(k)),
    setMeta: async (k, v) => { meta.set(k, structuredClone(v)); },
    close: () => {},
  };
}

export async function openStorage() {
  try { return await openIndexedDbStorage(); }
  catch (err) { console.warn('[storage] falling back to memory:', err); return createMemoryStorage(); }
}
