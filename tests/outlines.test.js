// The country drawings shipped with the app (D80): there for the current map data, complete, and a
// city lands inside its own region. Rebuild them with pipeline/build_outlines.py.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { CONTINENTS } from '../shared/continents.ts';
import { distanceKm, joinBoxes, placeOnOutline } from '../shared/outlines.ts';
import { DATA_VERSION } from './helpers.js';

const DIR = new URL(`../app/public/outlines/v${DATA_VERSION}/`, import.meta.url);
const read = (cc) => JSON.parse(readFileSync(new URL(`${cc}.json`, DIR), 'utf8'));

describe('country outlines', () => {
  test('exist for the current map-data version, and only for it', () => {
    assert.ok(existsSync(DIR), 'run: .venv/bin/python pipeline/build_outlines.py');
    assert.deepEqual(readdirSync(new URL('../', DIR)), [`v${DATA_VERSION}`], 'remove the outlines of older map data');
    const have = new Set(readdirSync(DIR).map((f) => f.replace('.json', '')));
    assert.deepEqual(CONTINENTS.flatMap((c) => c.un).filter((cc) => !have.has(cc)), []);
  });
  test('every region has a shape, a flag-sized outline and real neighbours; files stay small', () => {
    for (const file of readdirSync(DIR)) {
      const text = readFileSync(new URL(file, DIR), 'utf8');
      assert.ok(text.length < 150_000, `${file} is ${text.length} bytes`);
      const { regions } = JSON.parse(text);
      for (const [rid, r] of Object.entries(regions)) {
        assert.match(r.d, /^M[-\d. ]+l.*z$/, `${rid}: shape`);
        assert.match(r.mark ?? '', /^M[-\d. ]+l.*z$/, `${rid}: outline`);
        for (const id of r.near) assert.ok(regions[id]?.near.includes(rid), `${rid} and ${id} disagree about touching`);
      }
    }
  });
  test('continent maps (D96): every region of the continent, or known to lie outside the picture', () => {
    const OUTSIDE = { europe: 7, oceania: 1 };         // Russia's far east; Midway
    for (const { slug, un, other } of CONTINENTS.filter((c) => c.un.length)) {
      const file = new URL(`../app/public/continents/v${DATA_VERSION}/${slug}.json`, import.meta.url);
      const map = JSON.parse(readFileSync(file, 'utf8'));
      const missing = [...un, ...other].filter((cc) => existsSync(new URL(`${cc}.json`, DIR))).flatMap((cc) => Object.keys(read(cc).regions)).filter((id) => !map.regions[id]);
      assert.equal(missing.length, OUTSIDE[slug] ?? 0, `${slug}: ${missing.join(' ')}`);
      for (const [cc, d] of Object.entries(map.land)) assert.ok(/^M/.test(d) && [...un, ...other].includes(cc), cc);
      assert.deepEqual(un.filter((cc) => !map.land[cc]).length <= 6, true, `${slug}: countries without a shape`);
      for (const id of map.tiny) assert.ok(map.regions[id], id);
      assert.ok(statSync(file).size < 150_000, `${slug} is too large`);
    }
  });
  test('city sizes for the "Biggest city" record (D97)', () => {
    const file = new URL(`../app/public/big-cities/v${DATA_VERSION}.json`, import.meta.url);
    const people = JSON.parse(readFileSync(file, 'utf8'));
    assert.ok(Object.keys(people).length > 5000 && Object.values(people).every((n) => n >= 100));
    assert.ok(people['2988507'] > 2000 && people['1850147'] > 8000, 'Paris and Tokyo');
    assert.ok(statSync(file).size < 100_000);
  });
  test('satellite pictures: one for every country whose file asks for it, small, and no strays (D87)', () => {
    const pictures = new URL(`../app/public/satellite/v${DATA_VERSION}/`, import.meta.url);
    const wanted = readdirSync(DIR).map((f) => f.replace('.json', '')).filter((cc) => read(cc).satellite).sort();
    assert.deepEqual(readdirSync(pictures).map((f) => f.replace('.webp', '')).sort(), wanted, 'run: .venv/bin/python pipeline/build_satellite.py');
    const sharp = JSON.parse(readFileSync(new URL('../data/satellite-tiles.json', import.meta.url), 'utf8')).countries;
    for (const [cc, { file, zoom }] of Object.entries(sharp)) {
      assert.match(file, new RegExp(`^satellite-${cc}-[0-9a-f]{12}\\.pmtiles$`));
      assert.ok(zoom[0] < zoom[1] && read(cc).satellite, `${cc}: run pipeline/build_outlines.py ${cc}`);
    }
    // Every country (UN member) can be seen from above; these places ESA hasn't pictured.
    const none = readdirSync(DIR).map((f) => f.replace('.json', '')).filter((cc) => !sharp[cc]);
    assert.deepEqual(none.sort(), ['AQ', 'BV', 'CC', 'NF', 'TK', 'UM']);
    for (const cc of wanted) assert.ok(statSync(new URL(`${cc}.webp`, pictures)).size < 400_000, cc);
  });
  test('neighbours', () => {
    const { regions } = read('FR');
    assert.equal(regions['FR-20R']?.near.length ?? 0, 0, 'Corsica touches nothing');
    assert.ok(regions['FR-IDF'].near.length >= 4);
  });
  for (const [cc, rid, name, lon, lat] of [
    ['NO', 'NO-03', 'Oslo', 10.75, 59.91], ['FR', 'FR-IDF', 'Paris', 2.35, 48.85], ['US', 'US-HI', 'Honolulu', -157.86, 21.31],
    ['RU', 'RU-CHU', 'Provideniya, across the 180th meridian', -173.23, 64.42], ['JP', 'JP-13', 'Tokyo', 139.69, 35.69], ['NZ', 'NZ-AUK', 'Auckland', 174.76, -36.85],
  ]) {
    test(`${name} is drawn inside ${rid}`, () => {
      const file = read(cc);
      const [px, py] = placeOnOutline({ lon, lat }, file);
      assert.ok(inside(file.regions[rid].d, px, py), `at ${px.toFixed(1)}, ${py.toFixed(1)}`);
    });
  }
  test('distances and boxes', () => {
    assert.equal(Math.round(distanceKm({ lon: 2.35, lat: 48.85 }, { lon: 18.07, lat: 59.33 })), 1544);   // Paris–Stockholm, great circle
    assert.deepEqual(joinBoxes([[0, 0, 10, 10], [20, -5, 0, 0]]), [0, -5, 20, 15]);
  });
});

/** Even-odd test against a path of "M x y l dx dy … z" rings, with two drawing units of tolerance (coasts are simplified). */
function inside(d, x, y) {
  let hit = false, near = false;
  for (const ring of d.split('z').filter(Boolean)) {
    const n = ring.match(/-?\d*\.?\d+/g).map(Number);
    const pts = [[n[0], n[1]]];
    for (let i = 2; i < n.length; i += 2) pts.push([pts.at(-1)[0] + n[i], pts.at(-1)[1] + n[i + 1]]);
    pts.forEach(([ax, ay], i) => {
      const [bx, by] = pts[(i + 1) % pts.length];
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
      if (Math.hypot(ax - x, ay - y) < 2) near = true;
    });
  }
  return hit || near;
}
