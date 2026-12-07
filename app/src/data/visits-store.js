// The visited-cities store: the single source of truth on this device.
// Regions/countries are derived from it (shared/visits.ts), never stored.
// It keeps every record, including removed cities (deletedAt set), so a removal
// can reach other devices once sync exists; `visits` lists only the live ones.
import { addVisit, removeVisit, restoreVisit, toVisit, retagVisits, liveVisits, upgradeV1Visit } from '../../../shared/visits.ts';

/**
 * @param {object} p
 * @param {object} p.storage   from openStorage() / createMemoryStorage()
 * @param {string} p.dataVersion  current map-data version, e.g. "2026-10.2"
 * @param {(cityId: string, name: string) => Promise<object|null>} [p.findCity]  for re-tagging after a data update
 * @param {BroadcastChannel|null} [p.channel]  keeps other open tabs in sync
 */
export function createVisitsStore({ storage, dataVersion, findCity, channel = null }) {
  /** @type {import('../../../shared/types.ts').Visit[]} */
  let records = [];
  let visits = [];
  const listeners = new Set();
  const emit = (change) => { for (const fn of listeners) fn(visits, change); };
  const set = (next) => { records = next; visits = liveVisits(next); };

  async function reload(change = { type: 'sync' }) {
    // Upgrading here too (idempotent) covers records written by an older tab.
    set((await storage.getAll()).map(upgradeV1Visit));
    emit(change);
  }

  channel?.addEventListener('message', (e) => { if (e.data?.type === 'visits-changed') reload({ type: 'sync' }); });
  const notifyOtherTabs = () => channel?.postMessage({ type: 'visits-changed' });

  const live = (cityId) => visits.find((v) => v.cityId === cityId) ?? null;

  return {
    /** Live visits, oldest first. */
    get visits() { return visits; },
    /** Every record, removed ones included (for export and sync). */
    get records() { return records; },
    storageKind: storage.kind,

    async init() {
      await reload({ type: 'init' });
      const stored = await storage.getMeta('dataVersion');
      if (stored !== dataVersion && records.length && findCity) {
        // New boundary data: re-check every saved city's region (never deletes anything,
        // and isn't a user change, so updatedAt stays as it was).
        const r = await retagVisits(records, findCity);
        const changedIds = new Set(r.changed.map((c) => c.cityId));
        if (changedIds.size) await storage.putMany(r.visits.filter((v) => changedIds.has(v.cityId)));
        await storage.setMeta('dataVersion', dataVersion);
        if (changedIds.size) { await reload({ type: 'retag', changed: r.changed }); notifyOtherTabs(); }
        return r;
      }
      if (stored !== dataVersion) await storage.setMeta('dataVersion', dataVersion);
      return null;
    },

    has: (cityId) => live(cityId) != null,
    get: live,

    /**
     * Add a city (from search, the map or an import). Already saved -> nothing changes, added=false.
     * @param {import('../../../shared/types.ts').CityRef} city
     * @param {{ source?: import('../../../shared/types.ts').VisitSource }} [opts]
     */
    async add(city, { source = 'unknown' } = {}) {
      const r = addVisit(records, toVisit(city, source));
      if (!r.added) return { added: false, visit: r.visit };
      await storage.put(r.visit);
      set(r.records);
      emit({ type: 'add', visit: r.visit });
      notifyOtherTabs();
      return { added: true, visit: r.visit };
    },

    async remove(cityId) {
      const r = removeVisit(records, cityId);
      if (!r.removed) return null;
      await storage.put(r.removed);
      set(r.records);
      emit({ type: 'remove', visit: r.removed });
      notifyOtherTabs();
      return r.removed;
    },

    /** Undo a removal: the city comes back exactly as it was (same addedAt). Accepts a visit or its cityId. */
    async restore(visitOrId) {
      const cityId = typeof visitOrId === 'string' ? visitOrId : visitOrId.cityId;
      const r = restoreVisit(records, cityId);
      if (!r.restored) return null;
      await storage.put(r.restored);
      set(r.records);
      emit({ type: 'add', visit: r.restored, restored: true });
      notifyOtherTabs();
      return r.restored;
    },

    /**
     * Add many cities at once (import). Cities already saved are skipped; removed ones come back.
     * When the file was made with other map data, regions are re-checked against today's index.
     * @param {(import('../../../shared/types.ts').CityRef & {addedAt?: string|null})[]} cities
     * @returns {Promise<{added: number, alreadySaved: number}>}
     */
    async importMany(cities, { recheck = false } = {}) {
      let next = records;
      const added = [];
      for (const c of cities) {
        const v = toVisit(c, 'import');
        const r = addVisit(next, c.addedAt ? { ...v, addedAt: c.addedAt } : v);
        if (r.added) { next = r.records; added.push(r.visit); }
      }
      if (!added.length) return { added: 0, alreadySaved: cities.length };
      let toSave = added;
      if (recheck && findCity) {
        const r = await retagVisits(added, findCity);
        const byId = new Map(r.visits.map((v) => [v.cityId, v]));
        next = next.map((v) => byId.get(v.cityId) ?? v);
        toSave = r.visits;
      }
      await storage.putMany(toSave);
      set(next);
      emit({ type: 'import', count: added.length });
      notifyOtherTabs();
      return { added: added.length, alreadySaved: cities.length - added.length };
    },

    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}
