import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { defaultProfile, sanitizeProfile, updateProfile } from '../shared/profile.ts';
import { createProfileStore } from '../app/src/data/profile-store.js';
import { createMemoryStorage } from '../app/src/data/storage.js';

describe('profile', () => {
  test('defaults: follow the device theme, km, no home city', () => {
    assert.deepEqual(defaultProfile(), { theme: 'system', units: 'km', homeCityId: null, homeCityLabel: null, updatedAt: null });
  });
  test('bad or unknown values fall back to defaults; extra fields are dropped', () => {
    assert.deepEqual(sanitizeProfile({ theme: 'neon', units: 'furlongs', homeCityId: 42, hack: true }), defaultProfile());
    assert.deepEqual(sanitizeProfile(null), defaultProfile());
    assert.equal(sanitizeProfile({ theme: 'dark' }).theme, 'dark');
  });
  test('a change sets updatedAt; no change returns the same object', () => {
    const p = defaultProfile();
    const q = updateProfile(p, { units: 'mi' }, 'T1');
    assert.equal(q.units, 'mi');
    assert.equal(q.updatedAt, 'T1');
    assert.equal(updateProfile(q, { units: 'mi' }, 'T2'), q);
  });
  test('the store saves the profile and reloads it', async () => {
    const storage = createMemoryStorage();
    const a = createProfileStore({ storage });
    await a.init();
    const heard = [];
    a.subscribe((p) => heard.push(p.theme));
    await a.update({ theme: 'dark', homeCityId: 'gn:2673730' });
    assert.deepEqual(heard, ['dark']);
    const b = createProfileStore({ storage });
    await b.init();
    assert.equal(b.profile.theme, 'dark');
    assert.equal(b.profile.homeCityId, 'gn:2673730');
  });
});
