// End-to-end check of the map shell in a real (headless) Chromium.
//   npm run test:e2e            builds the app, serves it with the pipeline data, runs all checks
//   E2E_ONLY='country' npm run test:e2e   only the checks whose name matches
// Screenshots are written to tests/e2e/screenshots/ (git-ignored) for a visual review.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { build, preview } from 'vite';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');   // pre-installed browser; see README
const SHOTS = new URL('./screenshots/', import.meta.url).pathname;
mkdirSync(SHOTS, { recursive: true });

const results = [];
async function check(name, fn) {
  if (process.env.E2E_ONLY && !new RegExp(process.env.E2E_ONLY).test(name)) return;
  const t = Date.now();
  try { await fn(); results.push(['PASS', name, Date.now() - t]); }
  catch (err) { results.push(['FAIL', name, Date.now() - t, err.message.split('\n').filter(Boolean).slice(0, 6).join('\n    ')]); }
}

await build({ logLevel: 'warn' });
const server = await preview({ preview: { port: 0, host: '127.0.0.1' }, logLevel: 'warn' });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function open(ctxOptions = {}, { init } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...ctxOptions });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  return { ctx, page };
}
const ready = (page) => page.waitForSelector('#map[data-state="ready"]', { timeout: 60_000 });
const metaLoaded = (page) => page.waitForFunction(() => window.regionTracker?.state.meta);
const pixelOf = (page, lngLat) => page.evaluate((ll) => {
  const p = window.regionTracker.map.project(ll);
  const r = document.querySelector('#map').getBoundingClientRect();
  return { x: r.left + p.x, y: r.top + p.y };
}, lngLat);
const PARIS = [2.35, 48.86];
const ILE_DE_FRANCE = [[2.9, 48.6], [2.0, 48.45], [3.2, 48.75], [1.8, 49.05], [2.6, 48.35]];
// Click a region where no city dot is under the pointer (a dot opens the city popup instead).
async function clickRegion(page, candidates, { tap = false } = {}) {
  for (const ll of candidates) {
    const c = await page.evaluate((ll) => {
      const m = window.regionTracker.map; const q = m.project(ll); const r = document.querySelector('#map').getBoundingClientRect();
      return { x: r.left + q.x, y: r.top + q.y, hit: m.queryRenderedFeatures([[q.x - 10, q.y - 10], [q.x + 10, q.y + 10]], { layers: ['places-dots', 'city-dots'] }).length };
    }, ll);
    if (!c.hit) { if (tap) await page.touchscreen.tap(c.x, c.y); else await page.mouse.click(c.x, c.y); return; }
  }
  throw new Error('no spot without city dots found');
}
const GERMANY = [10.4, 51.1];

// ---------- desktop, light ----------
{
  const { ctx, page } = await open({ colorScheme: 'light' });
  await check('globe renders without errors or notices', async () => {
    await page.goto(url);
    await ready(page);
    assert.equal(await page.$eval('#notices', (n) => n.children.length), 0);
    assert.deepEqual(page.errors, []);
    assert.equal(await page.evaluate(() => window.regionTracker.map.getProjection().type), 'globe');
    await page.screenshot({ path: `${SHOTS}desktop-globe-light.png` });
  });
  await check('attribution is visible (OSM, Overture, GeoNames)', async () => {
    const text = await page.$eval('.maplibregl-ctrl-attrib', (e) => e.innerText);
    for (const s of ['OpenStreetMap', 'Overture', 'GeoNames']) assert.ok(text.includes(s), s);
    assert.ok(await page.isVisible('.maplibregl-ctrl-attrib'));
  });
  await check('hover shows region name and country', async () => {
    await metaLoaded(page);
    const p = await pixelOf(page, GERMANY);
    await page.mouse.move(p.x, p.y);
    await page.waitForSelector('#tooltip:not([hidden])');
    assert.match(await page.textContent('#tooltip'), /· Germany$/);
  });
  await check('hovering or clicking empty space beside the globe shows no region', async () => {
    // Find a point in space where MapLibre still reports a region "behind" it (the bug),
    // and where nothing else (search bar, buttons) covers the map.
    const space = await page.evaluate(() => {
      const m = window.regionTracker.map;
      const c = m.getCanvas().getBoundingClientRect();
      for (let y = 10; y < c.height; y += 20) for (let x = 10; x < c.width; x += 20) {
        const back = m.project(m.unproject([x, y]));
        if (Math.hypot(back.x - x, back.y - y) < 20) continue;          // on (or right at the edge of) the planet
        if (!m.queryRenderedFeatures([x, y], { layers: ['regions-fill'] }).length) continue;
        if (document.elementFromPoint(c.left + x, c.top + y) !== m.getCanvas()) continue;
        return { x: c.left + x, y: c.top + y };
      }
      return null;
    });
    assert.ok(space, 'expected a spot in space with a region behind it');
    await page.mouse.move(space.x, space.y, { steps: 5 });
    await page.waitForSelector('#tooltip', { state: 'hidden' });
    assert.equal(await page.evaluate(() => window.regionTracker.map.getCanvas().style.cursor), '');
    await page.mouse.click(space.x, space.y);
    assert.ok(await page.isHidden('#region-card'));
    assert.equal(await page.evaluate(() => window.regionTracker.state.selected ?? null), null);
  });
  await check('clicking Île-de-France opens the card: Île-de-France, France, not visited', async () => {
    await page.evaluate(() => window.regionTracker.map.jumpTo({ center: [2.35, 48.86], zoom: 6 }));
    await page.waitForFunction(() => window.regionTracker.map.loaded());
    await clickRegion(page, ILE_DE_FRANCE);
    await page.waitForSelector('#region-card:not([hidden])');
    const card = await page.textContent('#region-card');
    assert.match(card, /Île-de-France/);
    assert.match(card, /France/);
    assert.match(card, /Not visited yet/);
    assert.equal(await page.evaluate(() => window.regionTracker.state.selected), 'FR-IDF');
    // The region's own flag (D64), loaded from the CDN, never a broken image.
    await page.waitForFunction(() => { const f = document.querySelector('#region-card .card__header img.flag'); return f && f.complete && f.naturalWidth > 0; });
    assert.match(await page.getAttribute('#region-card .card__header img.flag', 'src'), /\/flags\/FR-IDF\.svg$/);
    await page.waitForFunction(() => document.getAnimations().length === 0);
    await page.screenshot({ path: `${SHOTS}desktop-card.png` });
  });
  await check('highlight outlines are drawn only while needed, and glass stops blurring while the map moves (D98)', async () => {
    const drawn = (layer) => page.evaluate((l) => window.regionTracker.map.getPaintProperty(l, 'line-layer-opacity'), layer);
    assert.equal(await drawn('regions-selected-line'), 1, 'a region is selected');
    const p = await pixelOf(page, [6, 48.5]);
    await page.mouse.move(p.x, p.y);
    await page.waitForSelector('#tooltip:not([hidden])');
    assert.equal(await drawn('regions-hover-line'), 1);
    const blur = () => page.$eval('#search', (e) => getComputedStyle(e).backdropFilter);
    assert.match(await blur(), /blur/);
    await page.mouse.down();
    await page.mouse.move(p.x + 60, p.y + 20, { steps: 4 });
    await page.waitForSelector('.is-map-moving');
    assert.equal(await drawn('regions-hover-line'), 0, 'no hover outline while dragging');
    assert.ok(await page.isHidden('#tooltip'));
    assert.equal(await blur(), 'none');
    await page.mouse.up();
    await page.waitForSelector('#map-area:not(.is-map-moving)');
    assert.match(await blur(), /blur/);
  });
  await check('Esc closes the card and clears the selection', async () => {
    await page.keyboard.press('Escape');
    assert.ok(await page.isHidden('#region-card'));
    assert.equal(await page.evaluate(() => window.regionTracker.map.getPaintProperty('regions-selected-line', 'line-layer-opacity')), 0);
    const st = await page.evaluate(() => window.regionTracker.map.getFeatureState({ source: 'regions', sourceLayer: 'regions', id: 'FR-IDF' }));
    assert.equal(st.selected, false);
  });
  await check('Map/Globe toggle switches projection and is remembered', async () => {
    await page.click('button[data-value="mercator"]');
    assert.equal(await page.evaluate(() => window.regionTracker.map.getProjection().type), 'mercator');
    assert.equal(await page.getAttribute('button[data-value="mercator"]', 'aria-pressed'), 'true');
    await page.reload();
    await ready(page);
    assert.equal(await page.evaluate(() => window.regionTracker.map.getProjection().type), 'mercator');
    await page.screenshot({ path: `${SHOTS}desktop-flat-light.png` });
  });
  await check('clicking the sea closes the card', async () => {
    await metaLoaded(page);
    await page.evaluate(() => window.regionTracker.map.jumpTo({ center: [-5, 46], zoom: 5 }));
    await page.waitForFunction(() => window.regionTracker.map.loaded());
    await clickRegion(page, ILE_DE_FRANCE);
    await page.waitForSelector('#region-card:not([hidden])');
    const sea = await pixelOf(page, [-6, 44.6]);   // Bay of Biscay, clear of the card
    await page.mouse.click(sea.x, sea.y);
    assert.ok(await page.isHidden('#region-card'));
  });
  await check('keyboard: skip link, search, Map/Globe toggle are reachable with Tab', async () => {
    await page.reload();
    await ready(page);
    const seen = [];
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('Tab');
      seen.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim() || document.activeElement?.tagName));
    }
    // skip link, then the left bar (logo, Map, Stats, Profile, Fold menu), then the map's own controls
    assert.deepEqual(seen.slice(0, 10), ['Skip to content', 'Utmark, map', 'Map', 'Places', 'Stats', 'Profile', 'Fold menu', 'INPUT', 'Map', 'Globe'], seen.join(' | '));
  });
  await ctx.close();
}

// ---------- Phase 2: add a city ----------
{
  const { ctx, page } = await open({ colorScheme: 'light' });
  const store = () => page.evaluate(() => window.regionTracker.state.store.visits.map((v) => `${v.name}|${v.regionId}`));
  // Regions carry a step (1-3, D94); 0 or none = not visited. Countries carry visited: true/false.
  const regionState = (id, source = 'regions') => page.evaluate(([i, s]) => {
    const st = window.regionTracker.map.getFeatureState({ source: s, sourceLayer: s, id: i });
    return s === 'regions' ? { ...st, visited: (st.step ?? 0) > 0 } : st;
  }, [id, source]);
  const options = () => page.$$eval('.search__option', (els) => els.map((e) => e.innerText.replace(/\n/g, ' | ')));
  const typeQuery = async (q) => {
    await page.fill('#search-input', '');
    await page.type('#search-input', q, { delay: 30 });
    await page.waitForFunction((query) => document.querySelector('#search-results').dataset.query === query
      && !document.querySelector('#search-results').hidden, q);
  };
  await page.goto(url);
  await ready(page);
  await page.waitForFunction(() => window.regionTracker.state.store);

  await check('search: nothing at 1 character, suggestions from the 2nd', async () => {
    await page.fill('#search-input', '');
    await page.type('#search-input', 'p');
    await page.waitForTimeout(300);
    assert.ok(await page.isHidden('#search-results'));
    await page.type('#search-input', 'a');
    await page.waitForSelector('.search__option');
  });
  await check('search: "par" shows "Paris, Île-de-France, FR" first; suggestions < 100 ms', async () => {
    // First pass loads the index files (network: from the CDN edge in production, D61). The budget is
    // measured on the second pass: keystroke → ranked suggestions on screen, which is what the app controls.
    await typeQuery('par');
    await page.evaluate(() => performance.clearMeasures('rt:suggest'));
    await typeQuery('par');
    assert.equal((await options())[0], 'Paris | Île-de-France, FR');
    const ms = await page.evaluate(() => performance.getEntriesByName('rt:suggest').map((m) => m.duration));
    const median = ms.sort((a, b) => a - b)[Math.floor(ms.length / 2)];
    assert.ok(median < 100, `median ${median.toFixed(1)} ms over ${ms.length} keystrokes`);
    await page.screenshot({ path: `${SHOTS}search-suggestions.png` });
  });
  await check('search: arrow keys move the highlight, Esc closes the list', async () => {
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    const dbg = await page.evaluate(() => ({ active: document.querySelector('#search-input').getAttribute('aria-activedescendant'),
      focus: document.activeElement?.id, hidden: document.querySelector('#search-results').hidden, query: document.querySelector('#search-results').dataset.query }));
    assert.equal(dbg.active, 'search-opt-0', JSON.stringify(dbg));
    await page.keyboard.press('Escape');
    assert.ok(await page.isHidden('#search-results'));
    assert.equal(await page.inputValue('#search-input'), 'par');
  });
  await check('picking Paris: saved, dot, region filled, country outlined, camera flies there, "Added Paris · Undo"', async () => {
    await typeQuery('par');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#toast:not([hidden])');
    assert.match(await page.textContent('#toast'), /Added Paris\s*Undo/);
    assert.deepEqual(await store(), ['Paris|FR-IDF']);
    assert.equal((await regionState('FR-IDF')).visited, true);
    assert.equal((await regionState('FR', 'countries')).visited, true);
    const dots = await page.evaluate(() => window.regionTracker.map.getSource('visited-cities')._data);
    assert.equal(dots.features?.length ?? dots.geojson?.features?.length, 1);
    await page.waitForFunction(() => !window.regionTracker.map.isMoving(), null, { timeout: 15_000 });
    const c = await page.evaluate(() => window.regionTracker.map.getCenter());
    assert.ok(Math.abs(c.lng - 2.35) < 0.5 && Math.abs(c.lat - 48.86) < 0.5, JSON.stringify(c));
    assert.equal(await page.inputValue('#search-input'), '', 'input cleared, ready for the next city');
    await page.screenshot({ path: `${SHOTS}added-paris.png` });
  });
  await check('adding Paris again does nothing except fly to it; the suggestion says "Visited"', async () => {
    await typeQuery('paris');
    assert.match((await options())[0], /Visited$/);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /already on your list/.test(document.querySelector('#toast').textContent));
    assert.deepEqual(await store(), ['Paris|FR-IDF']);
  });
  await check('Undo removes the city; its region and country un-highlight', async () => {
    await typeQuery('stockholm');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /Added Stockholm/.test(document.querySelector('#toast').textContent));
    assert.equal((await regionState('SE-AB')).visited, true);
    await page.click('.toast__action');
    await page.waitForFunction(() => /Removed Stockholm/.test(document.querySelector('#toast').textContent));
    assert.deepEqual(await store(), ['Paris|FR-IDF']);
    assert.equal((await regionState('SE-AB')).visited, false);
    assert.equal((await regionState('SE', 'countries')).visited, false);
  });
  await check('region card lists the visited cities', async () => {
    await metaLoaded(page);
    await page.evaluate(() => window.regionTracker.map.jumpTo({ center: [2.6, 48.7], zoom: 6 }));
    await page.waitForFunction(() => window.regionTracker.map.loaded());
    await clickRegion(page, ILE_DE_FRANCE);
    await page.waitForSelector('#region-card:not([hidden])');
    const text = await page.textContent('#region-card');
    assert.match(text, /Visited · 1 city/);
    assert.match(text, /Paris/);
    await page.keyboard.press('Escape');
  });
  await check('your cities survive a reload', async () => {
    await page.reload();
    await ready(page);
    await page.waitForFunction(() => window.regionTracker.state.store?.visits.length === 1);
    assert.equal((await regionState('FR-IDF')).visited, true);
  });
  await check('a second open tab stays in sync', async () => {
    const other = await ctx.newPage();
    await other.goto(url);
    await other.waitForFunction(() => window.regionTracker?.state.store?.visits.length === 1);
    await typeQuery('goteborg');
    await page.keyboard.press('Enter');
    await other.waitForFunction(() => window.regionTracker.state.store.visits.some((v) => v.regionId === 'SE-O'), null, { timeout: 5000 });
    await other.close();
  });
  await check('territories are shown by name ("Gaza Strip", not "XG")', async () => {
    await typeQuery('gaza');
    const first = (await options())[0];
    assert.match(first, /Gaza Strip/);
    assert.doesNotMatch(first, /\bXG\b/);
    await page.keyboard.press('Escape');
  });
  await check('no matches -> polite message', async () => {
    await typeQuery('qqqxz');
    assert.match(await page.textContent('#search-results'), /No places found for “qqqxz”/);
  });
  await check('search: regions, countries and islands lead to their cities and save nothing by themselves (D90)', async () => {
    const pick = async (q, first) => {
      await page.fill('#search-input', q);
      await page.waitForFunction((x) => document.querySelector('#search-results').dataset.query === x, q);
      assert.equal((await options())[0], first);
      await page.keyboard.press('Enter');
      await page.waitForFunction((x) => document.querySelector('.card__title')?.textContent === x && document.querySelector('#region-card .chip'), q);
    };
    const saved = () => page.evaluate(() => window.regionTracker.state.store.visits.length);
    const before = await saved();
    await pick('Sicily', 'Sicily | Region · Italy');
    assert.match(await page.textContent('#region-card'), /Palermo/);
    await pick('Maldives', 'Maldives | Country');
    await pick('Santorini', 'Santorini | Island · Greece');
    assert.equal(await saved(), before);
    await page.click('#region-card .chip[aria-label="Add Firá"]');
    await page.waitForFunction(() => /Visited · 1 city/.test(document.querySelector('#region-card').textContent));
    assert.equal(await page.evaluate(() => window.regionTracker.state.store.visits.find((v) => v.name === 'Firá').regionId), 'GR-L');
    await page.click('#region-card [aria-label="Remove Firá"]');
    await page.waitForFunction((n) => window.regionTracker.state.store.visits.length === n, before);
    await page.keyboard.press('Escape');
  });
  await check('the legend explains the three shades, the same at every zoom (D94)', async () => {
    const legend = () => page.innerText('#legend');
    await page.evaluate(() => { document.querySelector('#counter').hidden = false; });
    for (const zoom of [2, 5]) {
      await page.evaluate((z) => window.regionTracker.map.jumpTo({ center: [10, 40], zoom: z }), zoom);
      assert.match(await legend(), /^\s*Not yet\s*1–2\s*3–4\s*5\+ cities\s*$/);
    }
  });
  await check('the credits never cover the legend, at any desktop width, menu open or folded', async () => {
    const size = page.viewportSize();
    for (const folded of [false, true]) {
      await page.evaluate((on) => { if (on) document.documentElement.dataset.nav = 'folded'; else delete document.documentElement.dataset.nav; }, folded);
      for (const width of [800, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(400);                    // the bar's width eases
        const clear = await page.evaluate(() => {
          document.querySelector('#counter').hidden = false;
          const a = document.querySelector('#map-legend').getBoundingClientRect(), b = document.querySelector('.maplibregl-ctrl-attrib').getBoundingClientRect();
          return a.width > 0 && (a.right <= b.left || a.bottom <= b.top);
        });
        assert.ok(clear, `${width} px, ${folded ? 'folded' : 'open'}`);
      }
    }
    await page.evaluate(() => { delete document.documentElement.dataset.nav; });
    await page.setViewportSize(size);
  });
  await check('search while offline -> polite message, not a crash', async () => {
    await ctx.setOffline(true);
    await typeQuery('zuri');   // a shard not loaded yet
    assert.match(await page.textContent('#search-results'), /offline/);
    await ctx.setOffline(false);
  });
  await ctx.close();
}

// ---------- Phase 3: map-first adding, per-country regions ----------
{
  const { ctx, page } = await open({ colorScheme: 'light' });
  const visits = () => page.evaluate(() => window.regionTracker.state.store.visits.map((v) => `${v.name}|${v.regionId}`));
  const regionVisited = (id) => page.evaluate((i) => (window.regionTracker.map.getFeatureState({ source: 'regions', sourceLayer: 'regions', id: i }).step ?? 0) > 0, id);
  const OXFORDSHIRE = 'GB-X383397';
  async function viewOxfordshire() {
    await page.evaluate(() => window.regionTracker.map.jumpTo({ center: [-1.3, 51.85], zoom: 8.3 }));
    await page.waitForFunction(() => window.regionTracker.map.loaded() && !window.regionTracker.map.isMoving());
    await page.waitForTimeout(300);
  }
  async function clickRegionAwayFromDots() {
    for (const ll of [[-1.55, 51.95], [-1.45, 51.9], [-1.2, 51.6], [-1.6, 51.7], [-1.0, 51.95]]) {
      const c = await page.evaluate((ll) => {
        const m = window.regionTracker.map; const q = m.project(ll); const r = document.querySelector('#map').getBoundingClientRect();
        return { x: r.left + q.x, y: r.top + q.y, hit: m.queryRenderedFeatures([[q.x - 10, q.y - 10], [q.x + 10, q.y + 10]], { layers: ['places-dots', 'city-dots'] }).length };
      }, ll);
      if (!c.hit) { await page.mouse.click(c.x, c.y); return; }
    }
    throw new Error('no empty spot found');
  }
  await page.goto(url);
  await ready(page);
  await page.waitForFunction(() => window.regionTracker.state.store && window.regionTracker.state.meta);

  await check('UK regions are counties: Oxford is in Oxfordshire', async () => {
    await viewOxfordshire();
    await clickRegionAwayFromDots();
    await page.waitForSelector('#region-card:not([hidden])');
    assert.match(await page.textContent('#region-card .card__title'), /^Oxfordshire$/);
    assert.match(await page.textContent('#region-card .card__eyebrow'), /United Kingdom/);
  });
  await check('region card: one-tap buttons for its largest cities; tapping adds the city', async () => {
    await page.waitForSelector('#region-card .chip');
    const chips = await page.$$eval('#region-card .chip', (e) => e.map((x) => x.textContent.replace('+', '')));
    assert.equal(chips[0], 'Oxford');
    await page.click('#region-card .chip');
    await page.waitForFunction(() => /Visited · 1 city/.test(document.querySelector('#region-card').textContent));
    assert.deepEqual(await visits(), [`Oxford|${OXFORDSHIRE}`]);
    assert.equal(await regionVisited(OXFORDSHIRE), true);
    const chipsAfter = await page.$$eval('#region-card .chip', (e) => e.map((x) => x.textContent.replace('+', '')));
    assert.ok(!chipsAfter.includes('Oxford'), 'a visited city is no longer offered');
  });
  await check('region card: search within the region', async () => {
    await page.fill('#region-card .card__search', 'bic');
    await page.waitForFunction(() => [...document.querySelectorAll('#region-card .card__results .chip')].some((c) => /Bicester/.test(c.textContent)));
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /Visited · 2 cities/.test(document.querySelector('#region-card').textContent));
    // two cities: the region is shaded with step 2 (2–3 cities), and the card's swatch matches (D73)
    assert.equal(await page.evaluate((r) => window.regionTracker.map.getFeatureState({ source: 'regions', sourceLayer: 'regions', id: r }).step, OXFORDSHIRE), 1);
    assert.equal(await page.getAttribute('#region-card .card__status', 'data-step'), '1');
    await page.fill('#region-card .card__search', 'zzzz');
    assert.match(await page.textContent('#region-card .card__results'), /No city called “zzzz” in Oxfordshire/);
  });
  await check('region card: ✕ removes a city; removing the last one un-highlights the region', async () => {
    await page.click('#region-card [aria-label="Remove Bicester"]');
    await page.waitForFunction(() => /Visited · 1 city/.test(document.querySelector('#region-card').textContent));
    await page.click('#region-card [aria-label="Remove Oxford"]');
    await page.waitForFunction(() => /Not visited yet/.test(document.querySelector('#region-card').textContent));
    assert.equal(await regionVisited(OXFORDSHIRE), false);
    await page.click('.toast__action');           // Undo
    await page.waitForFunction(() => window.regionTracker.state.store.visits.length === 1);
    assert.equal(await regionVisited(OXFORDSHIRE), true);
    await page.keyboard.press('Escape');
  });
  await check('tap a city on the map: popup with Add; then Visited + Remove', async () => {
    const p = await page.evaluate(() => {           // Bicester's dot, wherever the data puts it
      const m = window.regionTracker.map;
      const f = m.queryRenderedFeatures({ layers: ['places-dots'] }).find((x) => x.properties.name === 'Bicester');
      const q = m.project(f.geometry.coordinates); const r = document.querySelector('#map').getBoundingClientRect();
      return { x: r.left + q.x, y: r.top + q.y };
    });
    await page.mouse.click(p.x, p.y);
    await page.waitForSelector('.city-popup');
    assert.match(await page.textContent('.city-popup'), /Bicester\s*Oxfordshire · United Kingdom/);
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Add to my cities');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /Visited/.test(document.querySelector('.city-popup')?.textContent ?? ''));
    assert.ok((await visits()).includes(`Bicester|${OXFORDSHIRE}`));
    await page.screenshot({ path: `${SHOTS}city-popup.png` });
    await page.click('.city-popup .button--quiet');            // Remove
    await page.waitForFunction(() => /Add to my cities/.test(document.querySelector('.city-popup')?.textContent ?? ''));
    await page.keyboard.press('Escape');
    assert.equal(await page.$('.city-popup'), null);
  });
  await check('Map display: "City dots" hides other cities (visited stay), "Names" hides all text; both remembered', async () => {
    const vis = (l) => page.evaluate((l) => window.regionTracker.map.getLayoutProperty(l, 'visibility') ?? 'visible', l);
    await page.click('.map-display__button');
    await page.waitForSelector('#map-display-panel:not([hidden])');
    await page.click('.map-display__row:has(input[data-key="places"])');
    assert.equal(await vis('places-dots'), 'none');
    assert.equal(await vis('places-labels-major'), 'none');
    assert.equal(await vis('city-dots'), 'visible');
    assert.equal(await vis('region-labels'), 'visible');
    await page.click('.map-display__row:has(input[data-key="labels"])');
    for (const l of ['country-labels', 'region-labels', 'visited-labels', 'water-labels', 'river-labels']) assert.equal(await vis(l), 'none', l);
    await page.screenshot({ path: `${SHOTS}map-display-clean.png` });
    await page.keyboard.press('Escape');
    assert.ok(await page.isHidden('#map-display-panel'));
    await page.reload();
    await ready(page);
    assert.equal(await vis('places-dots'), 'none');
    assert.equal(await vis('country-labels'), 'none');
    await page.click('.map-display__button');
    await page.click('.map-display__row:has(input[data-key="places"])');
    await page.click('.map-display__row:has(input[data-key="labels"])');
    assert.equal(await vis('places-dots'), 'visible');
    assert.equal(await vis('places-labels-minor'), 'visible');
    assert.equal(await vis('country-labels'), 'visible');
    await page.keyboard.press('Escape');
  });
  await check('lakes are drawn and named (Lake Sevan)', async () => {
    await page.evaluate(() => window.regionTracker.map.jumpTo({ center: [45.3, 40.35], zoom: 7.5 }));
    await page.waitForFunction(() => window.regionTracker.map.loaded() && window.regionTracker.map.areTilesLoaded());
    // Labels are placed a moment after the tiles arrive (slower on CI machines): wait for the label, not a fixed delay.
    const names = () => window.regionTracker.map.queryRenderedFeatures({ layers: ['water-labels'] }).map((f) => f.properties.name);
    await page.waitForFunction(() => window.regionTracker.map.queryRenderedFeatures({ layers: ['water-labels'] })
      .some((f) => f.properties.name === 'Lake Sevan'), null, { timeout: 10000 })
      .catch(async () => assert.fail(`no "Lake Sevan" label; shown: ${(await page.evaluate(names)).join(', ')}`));
    assert.ok(await page.evaluate(() => window.regionTracker.map.queryRenderedFeatures({ layers: ['lakes'] }).length) > 0);
  });
  await check('France uses its historical regions: Dijon is in Burgundy', async () => {
    await page.evaluate(() => window.regionTracker.map.jumpTo({ center: [4.6, 47.2], zoom: 7 }));
    await page.waitForFunction(() => window.regionTracker.map.loaded() && window.regionTracker.map.areTilesLoaded());
    await clickRegion(page, [[4.3, 47.4], [4.0, 47.0], [4.8, 47.6], [3.6, 47.5]]);
    await page.waitForSelector('#region-card:not([hidden])');
    assert.equal(await page.textContent('#region-card .card__title'), 'Burgundy');
    assert.equal(await page.textContent('#region-card .card__subtitle'), 'Bourgogne');
    await page.keyboard.press('Escape');
  });
  await check('cities saved under an older data version move to their new region (London: England -> Greater London)', async () => {
    await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open('region-tracker'); // current version: the v1-shaped record below is upgraded on load
      open.onsuccess = () => {
        const tx = open.result.transaction(['visits', 'meta'], 'readwrite');
        tx.objectStore('visits').put({ cityId: 'gn:2643743', name: 'London', lat: 51.50853, lon: -0.12574, countryIso: 'GB', regionId: 'GB-ENG', addedAt: '2026-11-14T10:00:00.000Z' });
        tx.objectStore('meta').put('2026-10', 'dataVersion');
        tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
      };
    }));
    await page.reload();
    await ready(page);
    await page.waitForFunction(() => window.regionTracker.state.store?.visits.find((v) => v.name === 'London')?.regionId === 'GB-XF82478', null, { timeout: 20_000 });
    assert.equal(await regionVisited('GB-XF82478'), true);
  });
  await ctx.close();
}

// ---------- dark theme ----------
{
  const { ctx, page } = await open({ colorScheme: 'dark' });
  await check('dark theme follows the device', async () => {
    await page.goto(url);
    await ready(page);
    await metaLoaded(page);
    await page.waitForFunction(() => window.regionTracker.map.areTilesLoaded() && !window.regionTracker.map.isMoving());
    await page.waitForTimeout(500);
    const water = await page.evaluate(() => window.regionTracker.map.getPaintProperty('background', 'background-color'));
    assert.equal(water, '#0a0b0d');   // night map-water (D72)
    await page.screenshot({ path: `${SHOTS}desktop-globe-dark.png` });
  });
  await ctx.close();
}

// ---------- phone ----------
{
  const { ctx, page } = await open({ ...devices['Pixel 7'], colorScheme: 'light' });
  await check('phone: the map fills the screen and the card is a sheet you can drag', async () => {
    await page.goto(url);
    await ready(page);
    await page.screenshot({ path: `${SHOTS}phone-globe.png` });
    await metaLoaded(page);
    await page.evaluate(() => window.regionTracker.map.jumpTo({ center: [2.35, 48.86], zoom: 6 }));
    await page.waitForFunction(() => window.regionTracker.map.loaded());
    await clickRegion(page, ILE_DE_FRANCE, { tap: true });
    await page.waitForSelector('#region-card:not([hidden])');
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const box = await page.$eval('#region-card', (e) => e.getBoundingClientRect().toJSON());
    // The map runs to every edge. The sheet floats at the bottom, about half the screen high, and the tab bar makes room.
    const { width, height } = page.viewportSize();
    assert.deepEqual(await page.$eval('#map', (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }), [0, 0, width, height]);
    assert.ok(height - box.bottom === 8 && box.left === 8 && box.height < height * 0.55, JSON.stringify(box));
    assert.equal(await page.isVisible('.nav__link'), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal scroll');
    await page.screenshot({ path: `${SHOTS}phone-card.png` });
    // A finger pulls it up to read, down to see the map, and further down to close it.
    const cdp = await ctx.newCDPSession(page);
    const swipe = async (from, to) => {
      const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: width / 2, y }] });
      await touch('touchStart', from);
      for (let i = 1; i <= 12; i++) { await touch('touchMove', from + ((to - from) * i) / 12); await page.waitForTimeout(16); }
      await page.waitForTimeout(60);
      await touch('touchEnd');
      await page.waitForTimeout(700);
    };
    const size = () => page.getAttribute('#region-card', 'data-size');
    await swipe(box.top + 200, 120);                  // anywhere on the half sheet, its text included
    assert.equal(await size(), 'full');
    assert.ok(await page.$eval('#region-card', (e) => e.offsetHeight) > height * 0.9);
    await swipe(300, 200);                            // at full height the text scrolls
    assert.equal(await size(), 'full');
    const text = await page.$eval('#region-card .card__body', (e) => ({ top: e.scrollTop, room: e.scrollHeight - e.clientHeight }));
    assert.ok(text.top >= Math.min(20, text.room - 1), JSON.stringify(text));
    await swipe(40, 520);
    assert.equal(await size(), 'half');
    await swipe(box.top + 30, height - 20);
    await page.waitForSelector('#region-card', { state: 'hidden', timeout: 5000 });
    assert.equal(await page.evaluate(() => window.regionTracker.state.selected), null);
    assert.ok(await page.isVisible('.nav__link'));
  });
  await check('phone: map options in one sheet', async () => {
    await page.tap('.world-button');                  // shown because the map is zoomed in
    await page.waitForFunction(() => document.querySelector('.world-button').hidden && !window.regionTracker.map.isMoving(), null, { timeout: 20_000 });
    await page.tap('.map-display__button');
    await page.waitForSelector('#map-options:not([hidden])');
    await page.tap('#map-options .segmented__option >> text=Flat');
    assert.equal(await page.evaluate(() => window.regionTracker.map.getProjection().type), 'mercator');
    await page.tap('#map-options .segmented__option >> text=Globe');
    await page.uncheck('#map-options [data-key="labels"]');
    assert.equal(await page.evaluate(() => window.regionTracker.map.getLayoutProperty('places-dots', 'visibility')), 'visible');
    await page.check('#map-options [data-key="labels"]');
    assert.match(await page.textContent('#map-options'), /Not yet.*1–2.*5\+ cities.*OpenStreetMap contributors/s);
    await page.keyboard.press('Escape');
    assert.ok(await page.$eval('#map-options', (e) => e.hidden) && await page.$eval('#map-area', (e) => !e.inert));
  });
  await check('phone: turning it into a wide screen and back moves everything to its place', async () => {
    const before = page.viewportSize();
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.waitForSelector('.topbar #search #search-results', { state: 'attached' });
    for (const sel of ['.topbar #search', '.topbar #projection-toggle']) assert.ok(await page.isVisible(sel), sel);
    assert.equal(await page.isVisible('.nav__add'), false);
    assert.equal(await page.locator('.map-legend #legend').count(), 1);
    await page.setViewportSize(before);
    await page.waitForSelector('.add-sheet #search', { state: 'attached' });
  });
  await check('phone: search and add a city', async () => {
    await page.tap('#add-button');
    await page.waitForFunction(() => document.activeElement?.id === 'search-input');
    await page.type('#search-input', 'tokyo', { delay: 30 });
    await page.waitForSelector('.search__option');
    await page.screenshot({ path: `${SHOTS}phone-search.png` });
    await page.tap('.search__option');
    await page.waitForFunction(() => /Added Tokyo/.test(document.querySelector('#toast').textContent));
    await page.waitForFunction(() => !window.regionTracker.map.isMoving(), null, { timeout: 15_000 });
    await page.screenshot({ path: `${SHOTS}phone-added.png` });
    // Nothing on the map may be cut off, and the toast must not cover the credits.
    const vw = page.viewportSize().width;
    for (const sel of ['#counter', '.map-display__button', '.nav__add', '.maplibregl-ctrl-attrib']) {
      const r = await page.$eval(sel, (e) => e.getBoundingClientRect().toJSON());
      assert.ok(r.left >= 0 && r.right <= vw, `${sel} is cut off: ${JSON.stringify(r)}`);
    }
    const [t, a] = await Promise.all(['#toast', '.maplibregl-ctrl-attrib'].map((sel) => page.$eval(sel, (e) => e.getBoundingClientRect().toJSON())));
    assert.ok(t.bottom <= a.top, `toast overlaps credits: toast ${t.bottom}, credits ${a.top}`);
  });
  await ctx.close();
}

// ---------- sections: Map · Places · Stats · Profile (D49, D88) ----------
for (const [label, ctxOptions] of [['desktop', {}], ['phone', devices['iPhone 13']]]) {
  const { ctx, page } = await open(ctxOptions);
  await check(`${label}: switching sections keeps the map loaded; counter, cities list, back button, deep link`, async () => {
    await page.goto(url);
    await ready(page);
    await page.waitForFunction(() => window.regionTracker.state.store);
    await page.evaluate(() => window.regionTracker.state.store.add({ cityId: 'gn:2988507', name: 'Paris', lat: 48.85341, lon: 2.3488, countryIso: 'FR', regionId: 'FR-IDF' }, { source: 'search' }));
    await page.waitForSelector('#counter:not([hidden])', { state: 'attached' });   // on a desktop the left bar shows these counts
    assert.match(await page.textContent('#counter'), label === 'phone' ? /^1 region$/ : /^1 city · 1 country · 1 region$/);
    const canvas = await page.evaluateHandle(() => window.regionTracker.map.getCanvas());
    await page.click('.nav__link[data-section="stats"]');
    await page.waitForSelector('#view-stats .headline');
    assert.equal(new URL(page.url()).pathname, '/stats');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'stats-title');
    await page.click('.nav__link[data-section="places"]');
    await page.waitForSelector('#view-places .square');
    assert.equal(new URL(page.url()).pathname, '/places');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'places-title');
    await page.click('.page-tabs__link[href="/places/list"]');
    await page.waitForSelector('#view-places .city-row');
    assert.match(await page.textContent('#view-places .city-row'), /Paris.*Île-de-France · France/);
    await page.screenshot({ path: `${SHOTS}${label}-places-list.png` });
    await page.click('.nav__link[data-section="profile"]');
    await page.waitForSelector('#view-profile:not([hidden]) .panel');
    // Every flag shown is credited (D64): the sources, and a list of region flags with author and licence.
    await page.waitForFunction(() => /Wikimedia Commons/.test(document.querySelector('#view-profile').textContent));
    assert.match(await page.textContent('#view-profile'), /flag-icons/);
    await page.screenshot({ path: `${SHOTS}${label}-profile.png` });
    await page.goBack();
    await page.waitForSelector('#view-places:not([hidden])');
    await page.click('#view-places .city-row .button');          // Show on map
    await page.waitForSelector('#region-card:not([hidden])');
    assert.equal(new URL(page.url()).pathname, '/');
    assert.equal(await page.textContent('#region-card .card__title'), 'Île-de-France');
    assert.equal(await page.evaluate((c) => window.regionTracker.map.getCanvas() === c, canvas), true, 'the map was rebuilt');
    await page.click('#region-card .card__country');            // the region card leads to its country
    await page.waitForSelector('#view-places .region-item');
    assert.equal(new URL(page.url()).pathname, '/places/FR');
    await page.goto(`${url}stats/fr`);                          // an address from before D88
    await page.waitForSelector('#view-places .region-item');
    assert.equal(await page.textContent('#places-title'), 'France');
    assert.equal(new URL(page.url()).pathname, '/places/FR');
    assert.deepEqual(page.errors, []);
  });
  await ctx.close();
}
// ---------- Places: a country (D80, D81) ----------
for (const [label, ctxOptions] of [['desktop', {}], ['phone', devices['iPhone 13']], ['dark', { colorScheme: 'dark' }]]) {
  const { ctx, page } = await open(ctxOptions);
  await check(`${label}: country page: numbers, drawn map, region flags or outlines, cities, and back to the map`, async () => {
    await page.goto(`${url}places/no`);
    await metaLoaded(page);
    await page.waitForFunction(() => window.regionTracker.state.store);
    await page.evaluate(async () => {
      const s = window.regionTracker.state.store;
      for (const [i, [name, regionId, lat, lon]] of [['Oslo', 'NO-03', 59.91, 10.75], ['Bergen', 'NO-46', 60.39, 5.32], ['Voss', 'NO-46', 60.63, 6.42]].entries()) {
        await s.add({ cityId: `gn:${i + 1}`, name, lat, lon, countryIso: 'NO', regionId });
      }
    });
    await page.waitForSelector('.country-map__region[data-region="NO-46"][data-step="1"]');
    assert.equal(await page.textContent('#places-title'), 'Norway');
    assert.equal(await page.textContent('.view__subtitle'), 'Europe');
    const number = () => page.textContent('.country-map__count');
    assert.equal(await number(), '2 down, 13 to go');
    assert.match(await page.textContent('.figures'), /cities3.*of the land.*Oslo|Bergen/);
    assert.doesNotMatch(await page.textContent('#view-places'), /next to/i);
    assert.equal(await page.locator('.region-item').count(), 2 + 8);
    await page.click('[data-toggle="regions"]');
    assert.equal(await page.locator('.region-item').count(), 15);
    assert.equal(await page.textContent('[data-toggle="regions"]'), 'Show fewer');
    await page.click('[data-toggle="regions"]');
    assert.equal(await page.textContent('[data-toggle="regions"]'), 'Show all 13');
    assert.equal(await page.locator('.country-map__city').count(), 3);
    assert.equal(await page.locator('.region-mark path').count(), 10, 'every region is drawn');
    // The region reached last is the new one, in the spark colour: on the map and in the list.
    assert.equal(await page.locator('.country-map__region[data-newest]').getAttribute('data-region'), 'NO-46');
    assert.match(await page.textContent('[data-key="region:NO-46"]'), /VestlandNew\. 2 cities/);
    await page.evaluate(() => document.querySelector('#view-places').scrollTo(0, 0));
    await page.screenshot({ path: `${SHOTS}${label}-stats-country.png` });
    const overflow = await page.evaluate(() => Math.max(...['#view-places', '.view__inner'].map((q) => { const e = document.querySelector(`#view-places${q === '#view-places' ? '' : ` ${q}`}`); return e.scrollWidth - e.clientWidth; })));
    assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px`);

    // Three layers. Regions comes first (Dmitry), until you pick another.
    const layer = () => page.getAttribute('.country-map', 'data-layer');
    assert.equal(await layer(), 'regions');
    await page.click('.country-map__bar >> text=Heat');
    assert.equal(await layer(), 'heat');
    await page.waitForSelector('.country-map__heat--1[d^="M"]', { state: 'attached' });
    assert.match(await number(), /^3 cities, most around \w+$/);
    await page.waitForFunction(() => document.querySelectorAll('.country-map__labels text').length > 0);
    assert.equal(await page.locator('.country-map__layer--satellite[href]').count(), 0, 'the satellite picture loads only when asked for');
    const picture = page.waitForResponse((r) => /\/satellite\/.*\/NO\.webp\?v=[0-9a-f]{10}$/.test(r.url()));
    await page.click('.country-map__bar >> text=Satellite');
    assert.equal((await picture).headers()['content-type'], 'image/webp');
    assert.equal(await layer(), 'satellite');
    assert.match(await number(), /^\d+% of the land seen$/);
    assert.match(await page.textContent('.country-map__legend'), /ESA WorldCover/);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}${label}-stats-country-satellite.png` });
    await page.click('.country-map__bar >> text=Regions');
    assert.equal(await layer(), 'regions');
    await page.screenshot({ path: `${SHOTS}${label}-stats-country-regions.png` });

    // Pulled apart, and back together: regions move, their shapes stay.
    const spot = () => page.$eval('.country-map__region[data-region="NO-46"]', (e) => { const b = e.getBoundingClientRect(); return [b.x, b.width]; });
    const together = await spot();
    await page.click('.country-map__apart');
    await page.waitForTimeout(700);
    const apart = await spot();
    assert.ok(apart[0] < together[0] - 3 && Math.abs(apart[1] / together[1] - 1) < 0.2, `${together} -> ${apart}`);
    assert.equal(await page.getAttribute('.country-map__apart', 'aria-pressed'), 'true');
    await page.screenshot({ path: `${SHOTS}${label}-stats-country-apart.png` });
    await page.click('.country-map__bar >> text=Heat');
    assert.equal(await page.locator('.country-map__drawing use[href$="-pictures"]').count(), 15, 'one piece per region');
    await page.click('.country-map__bar >> text=Regions');
    await page.click('.country-map__apart');
    await page.waitForTimeout(800);
    const back = await spot();
    assert.ok(Math.abs(back[0] - together[0]) < 1, `${together} -> ${back}`);

    await page.click('[data-key="region:NO-46"]');
    const picked = label === 'phone' ? '#region-sheet' : '.country-map__tip';     // phones: a sheet over the page (D101)
    await page.waitForSelector(`${picked}:not([hidden])`);
    assert.match(await page.textContent(picked), /Vestland.*2 cities/);
    assert.equal(await page.getAttribute('[data-key="region:NO-46"]', 'aria-expanded'), 'true');
    await page.waitForFunction(() => document.querySelectorAll('.region-item__body .square-button').length === 3);
    assert.match(await page.textContent('.region-item__body'), /Your cities.*Bergen.*More to add/);
    await page.screenshot({ path: `${SHOTS}${label}-stats-country-region.png` });
    // Plus adds a city, the check removes it, and the keyboard stays in the region.
    await page.click('.region-item__body .square-button >> nth=0');
    await page.waitForFunction(() => document.querySelectorAll('.region-item__body .check-button').length === 3);
    assert.equal(await page.getAttribute('[data-key="region:NO-46"] .region-mark', 'data-step'), 'newest');
    assert.equal(await page.getAttribute('.country-map__region[data-region="NO-46"]', 'data-step'), '2');
    assert.ok(await page.evaluate(() => Boolean(document.activeElement.closest('.region-item, #region-sheet'))));
    await page.click('#toast .toast__action');
    await page.waitForFunction(() => document.querySelectorAll('.region-item__body .check-button').length === 2);
    await page.click(label === 'phone' ? '#region-sheet [data-key="map"]' : '.country-map__tip [aria-label="Open Vestland on the map"]');
    await page.waitForSelector('#region-card:not([hidden])');
    assert.equal(await page.textContent('#region-card .card__title'), 'Vestland');
    assert.equal(new URL(page.url()).pathname, '/');

    await page.goBack();
    await page.waitForSelector('[data-key="region:NO-03"]');
    if (await page.getAttribute('[data-key="region:NO-03"]', 'aria-expanded') === 'false') await page.click('[data-key="region:NO-03"]');
    await page.click('[aria-label="Remove Oslo"]');
    await page.waitForFunction(() => document.querySelector('.country-map__figure')?.textContent === '1');
    await page.click('#toast .toast__action');
    await page.waitForFunction(() => document.querySelector('.country-map__figure')?.textContent === '2');
    if (label === 'phone') {                          // the plus offers regions you haven't been to, and you stay on the page
      await page.keyboard.press('Escape');
      await page.click('#add-button');
      await page.waitForFunction(() => document.querySelectorAll('.add-sheet__ideas .group__row').length === 5);
      assert.match(await page.textContent('.add-sheet__ideas'), /New regions in Norway/);
      await page.click('.add-sheet__ideas .group__row');
      await page.waitForFunction(() => document.querySelector('.country-map__figure')?.textContent === '3');
      assert.equal(new URL(page.url()).pathname, '/places/NO');
    } else {
      await page.click('#view-places [aria-label="Add a city in Norway"]');
      await page.waitForFunction(() => document.activeElement?.id === 'search-input' && location.pathname === '/');
    }
    assert.deepEqual(page.errors, []);
  });
  await ctx.close();
}
{
  const { ctx, page } = await open({}, { init: () => localStorage.setItem('utmark:country-map', 'satellite') });
  await check('sharp satellite: tiles load only when you zoom in, credit ESA, and a failed one keeps the picture', async () => {
    let asked = 0;
    page.on('request', (r) => { if (r.url().includes('/fixtures/satellite-NO-')) asked++; });
    // A browser may still hold the first Norway drawing, from before Satellite existed, under its plain address.
    // The app must ask for the current one by its stamp, or the Satellite button goes missing.
    const drawing = page.waitForRequest((r) => r.url().includes('/outlines/'));
    await page.goto(`${url}places/NO`);
    await page.waitForSelector('.country-map__region[data-region="NO-46"]');
    assert.match((await drawing).url(), /\/NO\.json\?v=[0-9a-f]{10}$/);
    await page.waitForSelector('.country-map__layer--satellite[href]', { state: 'attached' });
    assert.match(await page.textContent('.country-map__legend'), /ESA WorldCover/);
    const zoomIn = async (steps) => {
      const at = await page.$eval('.country-map__region[data-region="NO-46"]', (e) => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
      await page.mouse.move(at.x, at.y);
      for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(30); }
    };
    assert.equal(asked, 0, 'no tiles before you zoom in');
    await zoomIn(6);
    await page.waitForSelector('.country-map.is-sharp', { timeout: 20_000 });
    assert.ok(asked > 0 && asked < 40, `${asked} requests`);
    await page.screenshot({ path: `${SHOTS}desktop-stats-country-sharp.png` });
    await page.click('.country-map__bar >> text=Regions');
    assert.equal(await page.locator('.country-map.is-sharp').count(), 0);

    await page.route('**/fixtures/satellite-*', (r) => r.abort('failed'));
    await page.goto(`${url}places/NO`);
    await page.waitForSelector('.country-map__region[data-region="NO-46"]');
    await page.click('.country-map__bar >> text=Satellite');
    await zoomIn(6);
    await page.waitForSelector('.country-map__legend >> text=didn’t load', { timeout: 20_000 });
    assert.ok(await page.locator('.country-map__layer--satellite[href]').count() === 1);
    assert.deepEqual(page.errors, []);
  });
  await ctx.close();
}
{
  const { ctx, page } = await open();
  await check('country map: click, drag, zoom; not visited, unknown address, drawing fails to load', async () => {
    await page.goto(`${url}places/PT`);
    await page.waitForSelector('.country-map__region');
    await metaLoaded(page);
    await page.waitForSelector('.region-item');
    assert.match(await page.textContent('#view-places'), /You haven’t been here yet/);
    const box = () => page.getAttribute('.country-map__drawing', 'viewBox').then((v) => v.split(' ').map(Number));
    const r = await page.$eval('.country-map__region[data-region="PT-11"], .country-map__region', (e) => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    const first = await box();
    await page.mouse.move(r.x, r.y);
    await page.mouse.down();
    await page.mouse.move(r.x + 40, r.y + 30, { steps: 4 });
    await page.mouse.up();
    const dragged = await box();
    assert.ok(dragged[0] < first[0] && dragged[2] === first[2], 'dragging moves the drawing');
    assert.equal(await page.locator('.country-map__tip.is-picked').count(), 0, 'a drag is not a click');
    await page.mouse.click(r.x + 40, r.y + 30);
    await page.waitForSelector('.country-map__tip.is-picked >> text=Not visited yet');
    await page.mouse.wheel(0, -200);
    await page.waitForFunction((w) => Number(document.querySelector('.country-map__drawing').getAttribute('viewBox').split(' ')[2]) < w, first[2]);
    await page.click('[aria-label="Show the whole country"]');
    await page.waitForFunction((w) => Math.abs(Number(document.querySelector('.country-map__drawing').getAttribute('viewBox').split(' ')[2]) - w) < 1, first[2]);

    // Cities by population, from the map data (real ids for Lisbon and Porto; an unknown city goes last).
    await page.evaluate(async () => {
      const s = window.regionTracker.state.store;
      for (const [id, name, regionId] of [[2735943, 'Porto', 'PT-13'], [2267057, 'Lisbon', 'PT-11'], [999999999, 'Aaa', 'PT-11']]) await s.add({ cityId: `gn:${id}`, name, lat: 40, lon: -8.5, countryIso: 'PT', regionId });
    });
    if (await page.getAttribute('[data-key="region:PT-11"]', 'aria-expanded') === 'false') await page.click('[data-key="region:PT-11"]');
    await page.waitForFunction(() => [...document.querySelectorAll('.region-item__body ul:first-of-type .place-row__name')].map((n) => n.textContent).join() === 'Lisbon,Aaa');

    await page.goto(`${url}places/NF`);                          // Norfolk Island: no satellite picture
    await page.waitForSelector('.country-map__region');
    assert.equal(await page.isVisible('.country-map__bar >> text=Satellite'), false);
    await page.goto(`${url}places/ZZ`);
    await page.waitForSelector('text=No country at this address');
    await page.route('**/outlines/**', (route) => route.fulfill({ status: 404, body: '' }));
    await page.goto(`${url}places/SE`);
    await page.waitForSelector('.country-map__message >> text=didn’t load');
    assert.ok(await page.locator('.region-item').count() === 8, 'the page works without the drawing');
    assert.deepEqual(page.errors, []);
  });
  await ctx.close();
}
// ---------- Stats and Places: World (MVP 3, D88) ----------
// [name, region key, country, lat, lon]
const TRAVELS = [
  ['Paris', 'FR-IDF', 'FR', 48.85, 2.35], ['Versailles', 'FR-IDF', 'FR', 48.8, 2.13], ['Nice', 'FR-PAC', 'FR', 43.7, 7.27],
  ['Stockholm', 'SE-AB', 'SE', 59.33, 18.07], ['Tokyo', 'JP-13', 'JP', 35.69, 139.69], ['Vatican City', 'VA', 'VA', 41.9, 12.45],
];
for (const [label, ctxOptions] of [['desktop', {}], ['phone', devices['iPhone 13']]]) {
  const { ctx, page } = await open(ctxOptions);
  const phone = label === 'phone';
  await check(`${label}: Stats and World show the saved cities; grid by keyboard, table sorts, continent address`, async () => {
    await page.goto(`${url}stats`);
    await page.waitForSelector('#view-stats .empty');                        // nothing saved yet
    await metaLoaded(page);
    await page.evaluate(async (list) => {
      const s = window.regionTracker.state.store;
      for (const [i, [name, regionId, countryIso, lat, lon]] of list.entries()) await s.add({ cityId: `gn:${i + 1}`, name, lat, lon, countryIso, regionId });
    }, TRAVELS);
    await page.waitForFunction(() => document.querySelector('.headline__figure')?.textContent === '3');
    assert.match(await page.textContent('.headline'), /of 193 countries/);
    assert.equal(await page.locator('#view-stats .page-tabs').count(), 0, 'Stats has no inner tabs');
    const text = await page.textContent('#view-stats');
    for (const s of [/cities6/, /of 193 countries, and 1 territory/, /2 of 7 continents/, /Furthest northStockholmSweden, 59.3° N/, /Most cities in one regionÎle-de-FranceFrance, 2 cities/, /Europe 2 of 43 countries, 1 territory/, /Vatican City is the newest/, /All 5 regions/]) assert.match(text, s);
    // The drawings load as you get near them, each region in its shade.
    for (const block of ['.newest-card', '.continent-card[data-continent="oceania"]', '.wall__cell[aria-label="Tokyo, Japan"]']) {
      await page.locator(block).scrollIntoViewIfNeeded();
      await page.waitForSelector(`${block} svg path`, { state: 'attached' });
    }
    assert.equal(await page.locator('.continent-card[data-continent="asia"] path[data-step="1"]').count(), 1);
    assert.equal(await page.locator('.newest-card path[data-step="newest"]').count(), 1);
    assert.equal(await page.locator('.wall__cell[data-newest]').getAttribute('aria-label'), 'Vatican City');
    const wide = await page.$eval('#view-stats', (e) => e.scrollWidth - e.clientWidth);
    assert.ok(wide <= 0, `Stats scrolls sideways by ${wide}px`);
    await page.screenshot({ path: `${SHOTS}${label}-stats.png` });
    await page.click('.wall__cell--add');                                    // back to the map, ready to search
    await page.waitForFunction((path) => location.pathname === path && document.activeElement?.id === 'search-input', phone ? '/stats' : '/');
    if (phone) await page.keyboard.press('Escape'); else await page.goBack();
    await page.waitForSelector('.continent-card');

    assert.equal(await page.locator('#view-stats a:not([data-route])').count(), 0, 'a link would load the whole app again');
    await page.click('.continent-card[href="/places/europe"]');            // a continent's own page (D103)
    await page.waitForSelector('.continent-map svg');
    assert.equal(new URL(page.url()).pathname, '/places/europe');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'places-title');
    assert.equal(await page.textContent('#places-title'), 'Europe');
    assert.match(await page.textContent('.continent-map'), /2 down, 41 to go/);
    const lists = await page.textContent('#view-places .country');
    for (const t of [/2 of 43 visited, and 1 territory/, /France3 cities2 of 22/, /Vatican CityTerritory, 1 city1 of 1/, /41 to go/]) assert.match(lists, t);
    assert.equal(await page.locator('[aria-labelledby="continent-to-go"] li').count(), 8);
    await page.locator('#view-places .country-row[href="/places/FR"]').scrollIntoViewIfNeeded();
    await page.waitForSelector('#view-places .country-row[href="/places/FR"] svg', { state: 'attached' });
    await page.click('text=Show all 41');
    assert.equal(await page.locator('[aria-labelledby="continent-to-go"] li').count(), 41);
    const sideways = await page.$eval('#view-places', (e) => e.scrollWidth - e.clientWidth);
    assert.ok(sideways <= 0, `the continent page scrolls sideways by ${sideways}px`);
    await page.evaluate(() => { for (const e of document.querySelectorAll('#view-places, #view-places .view__inner')) e.scrollTop = 0; });
    await page.screenshot({ path: `${SHOTS}${label}-places-continent.png` });
    const poland = await page.$eval('.small-map__outline[data-country="PL"]', (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    if (label === 'desktop') {
      await page.mouse.move(...poland);
      assert.match(await page.textContent('.country-map__tip'), /PolandNot visited yet/);
    }
    await page.mouse.click(...poland);                                        // the map leads to a country
    await page.waitForFunction(() => document.querySelector('#places-title').textContent === 'Poland');
    await page.click(label === 'phone' ? '.place-bar .round-button' : '.view__back');
    await page.waitForSelector('.world');
    if (phone) {                                      // a continent alone, its countries as cards
      await page.click('.filter-chip >> text=Europe');
      assert.equal(await page.locator('.place-card').count(), 3);
      await page.waitForSelector('.place-card[href="/places/FR"] path[data-step="1"]', { state: 'attached' });
      assert.equal(await page.locator('.square').count(), 43);
      await page.click('.filter-chip >> text=All');
      assert.equal(await page.locator('.place-card').count(), 4);
    }
    assert.equal(await page.locator('.square').count(), 193);
    assert.equal(await page.locator('.square:not([data-step="0"])').count(), 3);
    await page.screenshot({ path: `${SHOTS}${label}-places-world.png` });
    await page.focus('[aria-labelledby="world-europe"] .square');
    await page.keyboard.press('ArrowRight');
    assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), /^Sweden, \d/);           // visited first
    await page.keyboard.press('End');
    assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), /^Ukraine, not visited yet$/);

    // Visited countries first; codes or flags; and a search in place of the page (D105, D106).
    assert.equal(await page.locator('.squares > li:first-child .square:not([data-step="0"])').count(), 2);
    await page.click('#view-places .segmented__option[data-value="flags"]');
    assert.equal(await page.locator('.square .flag').count(), 193);
    await page.click('#view-places .segmented__option[data-value="codes"]');
    await page.fill('.world__search', 'cote d');
    assert.match(await page.textContent('[aria-label="Countries found"]'), /Ivory Coast.*Not visited yet/);
    assert.equal(await page.isVisible('.world'), false);
    await page.fill('.world__search', 'atlantis');
    assert.match(await page.textContent('[aria-label="Countries found"]'), /No country called “atlantis”/);
    await page.fill('.world__search', '');
    await page.click('#view-places .segmented__option[data-value="table"]');
    assert.equal(await page.locator('.table tbody tr').count(), 3);
    await page.click('.table__sort >> text=Cities');
    assert.match(await page.textContent('.table tbody tr:first-child'), /^France2 \/ 22/);
    assert.equal(await page.getAttribute('.table th[data-key="cities"]', 'aria-sort'), 'descending');
    await page.uncheck('#world-visited-only');
    assert.equal(await page.locator('.table tbody tr').count(), 193);
    await page.check('#world-visited-only');
    await page.screenshot({ path: `${SHOTS}${label}-places-table.png` });
    const overflow = await page.$eval('#view-places', (e) => e.scrollWidth - e.clientWidth);
    assert.ok(overflow <= 0, `the page scrolls sideways by ${overflow}px`);

    await page.click('.table__country >> text=France');
    await page.waitForFunction(() => document.querySelector('#places-title').textContent === 'France');
    await page.click(phone ? '.place-bar .round-button' : '.view__back');
    await page.waitForFunction((title) => document.querySelector('#places-title').textContent === title, phone ? 'Places' : 'World');
    assert.deepEqual(page.errors, []);
  });
  await ctx.close();
}
{
  const { ctx, page } = await open();
  await check('every Places page and Stats draw in under 300 ms with 1,000 cities', async () => {
    await page.goto(`${url}profile`);
    await metaLoaded(page);
    await page.waitForFunction(() => window.regionTracker.state.store);
    const file = await page.evaluate(() => {
      const at = '2026-12-01T00:00:00.000Z';
      const visits = Object.entries(window.regionTracker.state.meta.regions).slice(0, 1000).map(([regionId, r], i) => (
        { cityId: `gn:${i + 1}`, name: r.name, lat: r.label[1], lon: r.label[0], countryIso: r.cc, regionId, source: 'import', addedAt: at, updatedAt: at, deletedAt: null }));
      return { visits };
    });
    await page.evaluate(async ({ visits }) => {
      const db = await new Promise((ok, no) => { const r = indexedDB.open('region-tracker'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
      const tx = db.transaction('visits', 'readwrite');
      for (const v of visits) tx.objectStore('visits').put(v);
      await new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = () => no(tx.error); });
      db.close();
    }, file);
    await page.goto(`${url}places`);                                          // both sections' code is loaded: this times the drawing
    await page.waitForSelector('.square');
    await page.click('.nav__link[data-section="stats"]');
    await page.waitForSelector('.headline');
    // The main map loads behind the page and draws its first frame in software here (no graphics card), which
    // can take seconds. That isn't the page's own speed, so let it finish first.
    await page.waitForSelector('#map[data-state="ready"]', { state: 'attached', timeout: 60_000 });
    const times = await page.evaluate(async () => {
      const out = {};
      for (const path of ['/places', '/places/list', '/places/GB', '/places/africa', '/stats']) {
        const t = performance.now();
        window.regionTracker.router.go(path);
        await new Promise((r) => setTimeout(r));                              // the view switches after a microtask
        document.querySelector('.view:not([hidden])').getBoundingClientRect(); // include layout
        out[path] = Math.round(performance.now() - t);
      }
      return out;
    });
    // Leaving a country page while its files are still arriving must not leave its heat map to be drawn.
    const leftOver = await page.evaluate(async () => {
      const drawn = () => performance.getEntriesByName('rt:heat-drawn').length, before = drawn();
      window.regionTracker.router.go('/places/FR');
      await new Promise((r) => setTimeout(r));
      window.regionTracker.router.go('/stats');
      await new Promise((r) => setTimeout(r, 1000));
      return drawn() - before;
    });
    assert.equal(leftOver, 0, 'the country page kept drawing after you left it');
    assert.equal(await page.evaluate(() => window.regionTracker.state.store.visits.length), 1000);
    for (const [path, ms] of Object.entries(times)) assert.ok(ms < 300, `${path} took ${ms} ms`);
    console.log('Stats with 1,000 cities (ms):', JSON.stringify(times));
  });
  await ctx.close();
}
{
  const { ctx, page } = await open();
  await check('export then import into a fresh browser brings every city back', async () => {
    await page.goto(`${url}profile`);
    await page.waitForFunction(() => window.regionTracker.state.store);
    await page.evaluate(async () => {
      const s = window.regionTracker.state.store;
      await s.add({ cityId: 'gn:2673730', name: 'Stockholm', lat: 59.32938, lon: 18.06871, countryIso: 'SE', regionId: 'SE-AB' });
      await s.add({ cityId: 'gn:1850147', name: 'Tokyo', lat: 35.6895, lon: 139.69171, countryIso: 'JP', regionId: 'JP-13' });
    });
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('text=Export (JSON)')]);
    const file = await download.path();
    const fresh = await open();
    await fresh.page.goto(`${url}profile`);
    await fresh.page.waitForFunction(() => window.regionTracker.state.store);
    await fresh.page.setInputFiles('#view-profile input[type=file]', file);
    await fresh.page.waitForFunction(() => /2 cities added/.test(document.querySelector('.setting__result')?.textContent ?? ''));
    assert.deepEqual(await fresh.page.evaluate(() => window.regionTracker.state.store.visits.map((v) => v.name).sort()), ['Stockholm', 'Tokyo']);
    await fresh.ctx.close();
  });
  await ctx.close();
}

// ---------- errors ----------
{
  const { ctx, page } = await open();
  await check('map data fails to load -> polite message with "Try again"', async () => {
    await page.route('**/*.pmtiles', (r) => r.abort('failed'));
    await page.goto(url);
    await page.waitForSelector('.notice--danger', { timeout: 30_000 });
    assert.match(await page.textContent('.notice--danger'), /didn’t load/);
    await page.unroute('**/*.pmtiles');
    await page.click('.notice__action');
    await ready(page);
    await page.screenshot({ path: `${SHOTS}error-tiles.png` });
  });
  await ctx.close();
}
{
  const { ctx, page } = await open();
  await check('going offline shows a message; back online hides it', async () => {
    await page.goto(url);
    await ready(page);
    await ctx.setOffline(true);
    await page.waitForSelector('.notice--warning');
    assert.match(await page.textContent('.notice--warning'), /offline/);
    await ctx.setOffline(false);
    await page.waitForSelector('.notice--warning', { state: 'detached' });
  });
  await ctx.close();
}
{
  const noWebGL = () => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/.test(type) ? null : orig.call(this, type, ...a); };
  };
  const { ctx, page } = await open({}, { init: noWebGL });
  await check('no WebGL -> clear explanation instead of a blank page', async () => {
    await page.goto(url);
    await page.waitForSelector('.map-fallback');
    assert.match(await page.textContent('.map-fallback'), /WebGL/);
  });
  await ctx.close();
}

await browser.close();
await new Promise((r) => server.httpServer.close(r));

for (const [status, name, ms, err] of results) console.log(`${status === 'PASS' ? '✔' : '✘'} ${name} (${ms} ms)${err ? `\n    ${err}` : ''}`);
console.log(`\n${results.filter((r) => r[0] === 'PASS').length}/${results.length} passed · screenshots in tests/e2e/screenshots/`);
process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
