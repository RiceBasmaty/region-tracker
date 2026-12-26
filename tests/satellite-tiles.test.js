// Sharp satellite tiles on a country map (D87): which zoom and which tiles a view asks for.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeFromOutline, placeOnOutline } from '../shared/outlines.ts';
import { groundSize, tilesInView, zoomFor } from '../app/src/ui/satellite-tiles.js';
import { DATA_VERSION } from './helpers.js';

const outline = (cc) => JSON.parse(readFileSync(new URL(`../app/public/outlines/v${DATA_VERSION}/${cc}.json`, import.meta.url), 'utf8'));
const tileOf = (lon, lat, z) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return [Math.floor(((lon + 180) / 360) * 2 ** z), Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z)];
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

describe('satellite tiles', () => {
  test('a point of the drawing leads back to the same place, also across the 180th meridian', () => {
    for (const [cc, lon, lat] of [['NO', 5.32, 60.39], ['RU', -173.23, 64.42], ['FJ', 179.5, -17], ['FJ', -179.9, -16.9], ['NZ', 174.76, -36.85]]) {
      const back = placeFromOutline(placeOnOutline({ lon, lat }, outline(cc)), outline(cc));
      near(back.lon, lon); near(back.lat, lat);
    }
  });
  test('no tiles while the still picture is sharp enough, then ever finer ones, never past the last', () => {
    const no = outline('NO');
    assert.equal(zoomFor(1200, no, [5, 11]), null);
    const zooms = [600, 150, 40, 5].map((m) => zoomFor(m, no, [5, 11]));
    assert.deepEqual(zooms, zooms.slice().sort((a, b) => a - b));
    assert.equal(zooms.at(-1), 11);
    assert.ok(groundSize(zoomFor(150, no, [5, 11]), no) <= 150 * 1.3);
  });
  test('a view asks for the tile it looks at and few others', () => {
    for (const [cc, lon, lat] of [['NO', 5.32, 60.39], ['FJ', 179.99, -16.8], ['RU', -173.23, 64.42]]) {
      const o = outline(cc), z = 11, side = (groundSize(z, o) * 512) / o.unit;      // one tile across
      const [x, y] = placeOnOutline({ lon, lat }, o);
      const got = tilesInView([x - side / 2, y - side / 2, side, side], z, o).map(([tx, ty]) => `${((tx % 2 ** z) + 2 ** z) % 2 ** z}/${ty}`);
      assert.ok(got.includes(tileOf(lon, lat, z).join('/')), `${cc}: ${got}`);
      assert.ok(got.length <= 9, `${cc}: ${got.length} tiles`);
    }
  });
});
