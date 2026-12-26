import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, routePath, sameRoute } from '../app/src/router.js';

describe('addresses (D49)', () => {
  const cases = {
    '/': { name: 'map' },
    '/places': { name: 'places' },
    '/places/': { name: 'places' },
    '/places/fr': { name: 'places', country: 'FR' },
    '/places/FR': { name: 'places', country: 'FR' },
    '/places/list': { name: 'places', page: 'list' },
    '/places/north-america': { name: 'places', continent: 'north-america' },
    '/places/atlantis': { name: 'map', unknown: true },
    '/stats': { name: 'stats' },
    '/stats/': { name: 'stats' },
    // Moved in D88; links shared before that still open.
    '/stats/world': { name: 'places' },
    '/stats/cities': { name: 'places', page: 'list' },
    '/stats/FR': { name: 'places', country: 'FR' },
    '/stats/europe': { name: 'places', continent: 'europe' },
    '/stats/atlantis': { name: 'map', unknown: true },
    '/stats/constructor': { name: 'map', unknown: true },
    '/profile': { name: 'profile' },
    '/nope': { name: 'map', unknown: true },
    '/places/<script>': { name: 'map', unknown: true },
    '/places/FR/extra': { name: 'map', unknown: true },
  };
  for (const [path, route] of Object.entries(cases)) test(path, () => assert.deepEqual(parseRoute(path), route));
  test('Antarctica has no countries: its address opens it as a territory (D103)', () => {
    assert.deepEqual(parseRoute('/places/antarctica'), { name: 'places', country: 'AQ' });
  });
  test('every route round-trips through its address', () => {
    for (const r of [{ name: 'map' }, { name: 'places' }, { name: 'places', country: 'SE' }, { name: 'places', page: 'list' }, { name: 'places', continent: 'asia' }, { name: 'stats' }, { name: 'profile' }]) {
      assert.ok(sameRoute(parseRoute(routePath(r)), r));
    }
  });
});
