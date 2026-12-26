// The Heat layer of a country map (D87): the shade must match the number of cities nearby.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { busiest, HEAT_FROM, heatField, heatPath, heatStepAt } from '../app/src/ui/heat-field.js';

const BOX = [0, 0, 1000, 800];
const at = ({ width, height, values }, [x, y]) => values[Math.round((y / 800) * height) * width + Math.round((x / 1000) * width)];

test('one city shades its surroundings in the first step, and nothing far away', () => {
  const field = heatField([[500, 400]], BOX);
  assert.equal(heatStepAt(field.values.reduce((a, b) => Math.max(a, b))), 1);
  assert.equal(heatStepAt(at(field, [505, 402])), 1);
  assert.equal(heatStepAt(at(field, [700, 400])), 0);
});
test('the step follows the number of cities close together: 1-2, 3-4, 5+', () => {
  for (const [count, step] of [[1, 1], [2, 1], [3, 2], [4, 2], [5, 3], [40, 3]]) {
    const field = heatField(Array.from({ length: count }, () => [500, 400]), BOX);
    assert.equal(heatStepAt(field.values.reduce((a, b) => Math.max(a, b))), step, `${count} cities`);
  }
});
test('a city at the edge or outside the box is fine; the grid stays small', () => {
  const field = heatField([[0, 0], [-500, 3000]], [0, 0, 6000, 2000]);
  assert.ok(field.width <= 700 && field.values.every(Number.isFinite));
});
test('the edges are closed curves around the city, and a step nobody reaches draws nothing', () => {
  const d = heatPath(heatField([[500, 400]], BOX), HEAT_FROM[0]);
  assert.match(d, /^M[^M]+Z$/, 'one closed shape');
  const points = [...d.matchAll(/Q(\S+) (\S+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  for (const [x, y] of points) assert.ok(Math.hypot(x - 500, y - 400) > 30 && Math.hypot(x - 500, y - 400) < 90, `${x}, ${y}`);
  assert.equal(heatPath(heatField([[500, 400]], BOX), HEAT_FROM[1]), '');
});
test('two far cities make two shapes; one cut off by the edge of the grid still closes', () => {
  assert.equal(heatPath(heatField([[200, 200], [800, 600]], BOX), HEAT_FROM[0]).split('M').length - 1, 2);
  assert.match(heatPath(heatField([[0, 0]], BOX), HEAT_FROM[0]), /^M[^M]+Z$/);
});
test('a ring of cities leaves its middle open', () => {
  const ring = Array.from({ length: 24 }, (_, i) => [500 + 200 * Math.cos((i / 24) * 2 * Math.PI), 400 + 200 * Math.sin((i / 24) * 2 * Math.PI)]);
  assert.equal(heatPath(heatField(ring, BOX), HEAT_FROM[0]).split('M').length - 1, 2);
});
test('the busiest spot is named after the first (largest) city there; none without cities', () => {
  assert.equal(busiest([]), -1);
  assert.equal(busiest([[900, 100], [500, 400], [505, 400], [510, 405]]), 1);
  assert.equal(busiest([[100, 100], [800, 100]]), 0, 'nothing stands out: the largest city');
});
