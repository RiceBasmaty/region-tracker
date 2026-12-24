// The Heat layer of a country map (D87): the shade must match the number of cities nearby.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heatField, heatStepAt } from '../app/src/ui/heat-field.js';

const BOX = [0, 0, 1000, 800];
const at = ({ width, height, values }, [x, y]) => values[Math.round((y / 800) * height) * width + Math.round((x / 1000) * width)];

test('one city shades its surroundings in the first step, and nothing far away', () => {
  const field = heatField([[500, 400]], BOX);
  assert.equal(heatStepAt(field.values.reduce((a, b) => Math.max(a, b))), 1);
  assert.equal(heatStepAt(at(field, [505, 402])), 1);
  assert.equal(heatStepAt(at(field, [700, 400])), 0);
});
test('the step follows the number of cities close together: 1, 2-3, 4-5, 6-9, 10+', () => {
  for (const [count, step] of [[1, 1], [2, 2], [3, 2], [4, 3], [5, 3], [6, 4], [9, 4], [10, 5], [40, 5]]) {
    const field = heatField(Array.from({ length: count }, () => [500, 400]), BOX);
    assert.equal(heatStepAt(field.values.reduce((a, b) => Math.max(a, b))), step, `${count} cities`);
  }
});
test('a city at the edge or outside the box is fine; the grid stays small', () => {
  const field = heatField([[0, 0], [-500, 3000]], [0, 0, 6000, 2000]);
  assert.ok(field.width <= 700 && field.values.every(Number.isFinite));
});
