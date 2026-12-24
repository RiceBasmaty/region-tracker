import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, routePath, sameRoute } from '../app/src/router.js';

describe('addresses (D49)', () => {
  const cases = {
    '/': { name: 'map' },
    '/stats': { name: 'stats' },
    '/stats/': { name: 'stats' },
    '/stats/fr': { name: 'stats', country: 'FR' },
    '/stats/FR': { name: 'stats', country: 'FR' },
    '/stats/world': { name: 'stats', page: 'world' },
    '/stats/cities': { name: 'stats', page: 'cities' },
    '/stats/north-america': { name: 'stats', page: 'world', continent: 'north-america' },
    '/stats/atlantis': { name: 'map', unknown: true },
    '/profile': { name: 'profile' },
    '/nope': { name: 'map', unknown: true },
    '/stats/<script>': { name: 'map', unknown: true },
    '/stats/FR/extra': { name: 'map', unknown: true },
  };
  for (const [path, route] of Object.entries(cases)) test(path, () => assert.deepEqual(parseRoute(path), route));
  test('every route round-trips through its address', () => {
    for (const r of [{ name: 'map' }, { name: 'stats' }, { name: 'stats', country: 'SE' }, { name: 'stats', page: 'world' }, { name: 'stats', page: 'cities' }, { name: 'stats', page: 'world', continent: 'asia' }, { name: 'profile' }]) {
      assert.ok(sameRoute(parseRoute(routePath(r)), r));
    }
  });
});
