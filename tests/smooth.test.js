// Sharpness is only lowered on devices that are slow, and only when it helps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, keepSmooth, lowerSharpness, FRAMES_NEEDED } from '../app/src/map/smooth.js';

test('a fast device keeps full sharpness', () => {
  assert.equal(decide({ frame: 8, ratio: 3 }), 'watch');
  assert.equal(decide({ frame: 17, ratio: 3 }), 'watch');
});
test('a slow device tries a lower sharpness, if its screen has any to spare', () => {
  assert.equal(decide({ frame: 40, ratio: 3 }), 'lower');
  assert.equal(decide({ frame: 40, ratio: 1 }), 'watch');
  assert.equal(lowerSharpness(3), 2);
  assert.equal(lowerSharpness(2), 1.5);
  assert.equal(lowerSharpness(1), null);
});
test('the lower sharpness stays only when frames got clearly shorter', () => {
  assert.equal(decide({ frame: 20, ratio: 2, before: 40 }), 'keep');
  assert.equal(decide({ frame: 33, ratio: 2, before: 33 }), 'restore');   // Low Power Mode: capped at 30 fps
});

function fakeMap(frameAt) {
  const on = {}; const queue = []; let now = 0, ratio = 3; const set = [];
  globalThis.requestAnimationFrame = (fn) => queue.push(fn);
  const fire = (n, e = {}) => [...(on[n] ?? [])].forEach((f) => f(e));
  return { set,
    on: (n, f) => (on[n] ??= []).push(f), off: (n, f) => { on[n] = on[n].filter((x) => x !== f); },
    getPixelRatio: () => ratio, setPixelRatio(r) { set.push(r); ratio = r ?? 3; fire('movestart'); fire('moveend'); },
    gesture(e = { originalEvent: {} }) {
      fire('movestart', e);
      for (let i = 0; i < FRAMES_NEEDED + 5; i++) { now += frameAt(ratio); fire('render'); queue.splice(0).forEach((f) => f(now)); }
      fire('moveend'); queue.splice(0).forEach((f) => f(now));
    } };
}
test('slow phone: lowered once and kept; capped phone: restored; flights are ignored', () => {
  const slow = fakeMap((r) => r * 14); keepSmooth(slow);
  for (let i = 0; i < 4; i++) slow.gesture();
  assert.deepEqual(slow.set, [2]);
  const capped = fakeMap(() => 33); keepSmooth(capped);
  for (let i = 0; i < 4; i++) capped.gesture();
  assert.deepEqual(capped.set, [2, undefined]);
  const flying = fakeMap(() => 60); keepSmooth(flying);
  flying.gesture({});
  assert.deepEqual(flying.set, []);
});
