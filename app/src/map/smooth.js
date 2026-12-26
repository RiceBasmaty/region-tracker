// Keeps the map moving smoothly on slow devices. Phones draw up to 9 real pixels for every pixel
// of the design (a "3x" screen). Most can; on one that can't, the map is drawn a little less sharp.
//
// It measures instead of guessing: if frames during your own pans and zooms are slow, the map
// tries a lower sharpness once, and goes back to full sharpness if that did not help (for example
// when an iPhone in Low Power Mode limits every page to 30 frames per second).

export const SLOW_FRAME = 24;       // ms; a typical frame longer than this is visibly jerky
export const FRAMES_NEEDED = 45;    // drawn frames before judging
const WORTH_IT = 0.8;               // the lower sharpness must make frames at least 20% shorter

export const typical = (times) => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];

/** The sharpness to try on a slow device, or null when the screen has none to spare. */
export function lowerSharpness(ratio) {
  if (ratio > 2) return 2;
  return ratio > 1.5 ? 1.5 : null;
}

/** What to do after a measurement. `before` is the typical frame at full sharpness, once tried. */
export function decide({ frame, ratio, before = null }) {
  if (before != null) return frame <= before * WORTH_IT ? 'keep' : 'restore';
  return frame > SLOW_FRAME && lowerSharpness(ratio) ? 'lower' : 'watch';
}

export function keepSmooth(map) {
  let times = [], before = null, drawn = false, last = 0, running = false, done = false;
  const onRender = () => { drawn = true; };
  function tick(now) {
    if (!running) return;
    if (drawn && last) times.push(now - last);   // frames in which the map stood still don't count
    drawn = false;
    last = now;
    requestAnimationFrame(tick);
  }
  function onStart(e) {
    if (done || running || !e.originalEvent) return;   // your own gestures only, not flights to a city
    running = true; last = 0;
    requestAnimationFrame(tick);
  }
  function onEnd() {
    if (!running) return;
    running = false;
    if (times.length < FRAMES_NEEDED) return;
    const frame = typical(times);
    const action = decide({ frame, ratio: map.getPixelRatio(), before });
    times = [];
    if (action === 'lower') { before = frame; map.setPixelRatio(lowerSharpness(map.getPixelRatio())); return; }
    if (action === 'watch') return;
    done = true;
    map.off('render', onRender); map.off('movestart', onStart); map.off('moveend', onEnd);
    if (action === 'restore') map.setPixelRatio(undefined);   // back to the screen's own
  }
  map.on('render', onRender);
  map.on('movestart', onStart);
  map.on('moveend', onEnd);
}
