// The map: tiles, hover, click-to-select, theme and projection switching.
// Everything the rest of the app needs goes through the small API returned here.
import { Map as MapLibreMap, AttributionControl, addProtocol, setWorkerUrl, setWorkerCount, getWorkerCount } from 'maplibre-gl';
// MapLibre 6 finds its worker relative to its own file at runtime, which a bundler cannot see;
// importing it with ?url makes Vite ship the file (hashed, cacheable) and gives us its address.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';
import { buildStyle, themedPaint, sky, labelFeatures, visitedCountriesFilter, LABEL_LAYERS, PLACE_LAYERS } from './style.js';
import { keepSmooth } from './smooth.js';
import { ZoomControl } from '../ui/zoom-control.js';
import { ATTRIBUTION, GLYPHS_URL, INITIAL_CENTER, initialZoom, dataUrl, DATA_VERSION } from '../config.js';

const REGION = { source: 'regions', sourceLayer: 'regions' };
const COUNTRY = { source: 'countries', sourceLayer: 'countries' };
const PLACE = { source: 'places', sourceLayer: 'places' };
const CITY_LAYERS = ['city-dots', 'places-dots'];   // visited first: it wins when both are under the finger
const placeId = (cityId) => Number(String(cityId).replace(/^gn:/, ''));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let protocolAdded = false;

export function webglSupported() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

export function createRegionMap({ container, tokens, projection, showPlaces = true, showLabels = true, onSelect, onCityClick, onHover, onError }) {
  if (!protocolAdded) {
    setWorkerUrl(new URL(workerUrl, location.href).href);
    // Map pieces are prepared in the background. MapLibre uses one helper outside Safari; a second
    // one makes new pieces appear sooner while zooming. Left alone on devices with few cores.
    if ((navigator.hardwareConcurrency ?? 1) >= 4) setWorkerCount(Math.max(2, getWorkerCount()));
    // metadata:false - the attribution is shown once by our own AttributionControl text.
    addProtocol('pmtiles', new Protocol({ metadata: false }).tile);
    protocolAdded = true;
  }
  const urls = {
    regions: `pmtiles://${new URL(dataUrl(`regions.v${DATA_VERSION}.pmtiles`), location.href).href}`,
    countries: `pmtiles://${new URL(dataUrl(`countries.v${DATA_VERSION}.pmtiles`), location.href).href}`,
    places: `pmtiles://${new URL(dataUrl(`places.v${DATA_VERSION}.pmtiles`), location.href).href}`,
    water: `pmtiles://${new URL(dataUrl(`water.v${DATA_VERSION}.pmtiles`), location.href).href}`,
  };
  const map = new MapLibreMap({
    container,
    style: buildStyle({ tokens, regionsUrl: urls.regions, countriesUrl: urls.countries, placesUrl: urls.places,
                        waterUrl: urls.water, glyphs: GLYPHS_URL, projection, showPlaces, showLabels }),
    center: INITIAL_CENTER,
    zoom: initialZoom(container.clientWidth, container.clientHeight),
    minZoom: 0.5,
    maxZoom: 12,
    dragRotate: false,          // a calm, north-up map; rotation adds confusion without value here
    pitchWithRotate: false,
    touchPitch: false,
    attributionControl: false,
    localIdeographFontFamily: "'Noto Sans CJK SC', 'Hiragino Sans', 'Microsoft YaHei', sans-serif",
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new ZoomControl(), 'top-right');
  map.addControl(new AttributionControl({ compact: false, customAttribution: ATTRIBUTION }), 'bottom-right');

  const canvas = map.getCanvas();
  canvas.setAttribute('aria-label', 'World map of regions. Arrow keys pan, plus and minus zoom.');
  container.dataset.state = 'loading';
  // Performance marks (visible in DevTools > Performance, and used by the e2e speed check).
  map.once('load', () => { container.dataset.state = 'loaded'; performance.mark('rt:map-loaded'); });
  map.once('idle', () => { container.dataset.state = 'ready'; performance.mark('rt:map-ready'); });

  // ---- smooth movement ----
  // While the map moves, the glass panels above it stop blurring what is behind them (components.css):
  // the browser would otherwise blur the map again for every frame.
  map.on('movestart', () => container.parentElement.classList.add('is-map-moving'));
  map.on('moveend', () => container.parentElement.classList.remove('is-map-moving'));
  keepSmooth(map);
  /** Draw a highlight layer only while something is highlighted (style.js, "cost per frame"). */
  const drawLayer = (layer, on) => { if (map.getLayer(layer)) map.setPaintProperty(layer, 'line-layer-opacity', on ? 1 : 0); };

  // ---- hover ----
  let hovered = null;
  const setHover = (id) => {
    if (id === hovered) return;
    if (hovered != null) map.setFeatureState({ ...REGION, id: hovered }, { hover: false });
    hovered = id;
    if (id != null) map.setFeatureState({ ...REGION, id }, { hover: true });
    drawLayer('regions-hover-line', id != null);
  };
  // On the globe the pointer can sit in empty space next to the planet. MapLibre still
  // reports the region "behind" that point, so every pointer action first checks that it
  // is over the map surface. Public API only: screen -> map -> screen lands on the same
  // pixel on the planet, but off it MapLibre snaps to the globe's edge, which is elsewhere.
  const onSurface = (point) => {
    const back = map.project(map.unproject(point));
    return Math.hypot(back.x - point.x, back.y - point.y) < 2;
  };
  const clearHover = () => { setHover(null); canvas.style.cursor = ''; onHover?.(null); };
  // Finding what is under the pointer is only worth it when the map is still, and once per frame.
  let pointer = null;
  function lookUnderPointer() {
    const point = pointer;
    pointer = null;
    if (!point || !styleReady || map.isMoving()) return;
    const id = onSurface(point) ? (map.queryRenderedFeatures(point, { layers: ['regions-fill'] })[0]?.id ?? null) : null;
    setHover(id);
    canvas.style.cursor = id != null || cityAt(point) ? 'pointer' : '';
    onHover?.(id, point);
  }
  map.on('mousemove', (e) => {
    if (!pointer) requestAnimationFrame(lookUnderPointer);
    pointer = e.point;
  });
  map.on('mouseout', () => { pointer = null; clearHover(); });
  map.on('movestart', clearHover);

  // ---- selection ----
  let selected = null;
  function select(id) {
    if (selected != null) map.setFeatureState({ ...REGION, id: selected }, { selected: false });
    selected = id;
    if (id != null) map.setFeatureState({ ...REGION, id }, { selected: true });
    drawLayer('regions-selected-line', id != null);
  }
  // A city dot under the pointer (with a finger-sized margin) wins over the region around it.
  function cityAt(point) {
    if (!onSurface(point)) return null;
    const pad = 8;
    const box = [[point.x - pad, point.y - pad], [point.x + pad, point.y + pad]];
    const layers = CITY_LAYERS.filter((l) => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none');
    const hits = map.queryRenderedFeatures(box, { layers });
    if (!hits.length) return null;
    const dist = (f) => { const p = map.project(f.geometry.coordinates); return (p.x - point.x) ** 2 + (p.y - point.y) ** 2; };
    const best = hits.sort((a, b) => (a.layer.id === 'city-dots' ? -1 : 0) - (b.layer.id === 'city-dots' ? -1 : 0) || dist(a) - dist(b))[0];
    const p = best.properties;
    const [lon, lat] = best.geometry.coordinates;
    return { cityId: typeof p.id === 'string' && p.id.startsWith('gn:') ? p.id : `gn:${p.id}`, name: p.name,
             regionId: p.rid ?? p.regionId, lon, lat };
  }
  map.on('click', (e) => {
    const city = cityAt(e.point);
    if (city && onCityClick) { onCityClick(city); return; }
    // A click in space works like a click on the sea: it clears the selection.
    const f = onSurface(e.point) ? map.queryRenderedFeatures(e.point, { layers: ['regions-fill'] })[0] : null;
    const id = f?.id ?? null;
    select(id);
    onSelect?.(id, e.lngLat);
  });

  // ---- errors: tell the app, which shows a polite message ----
  map.on('error', (e) => {
    // Cancelled requests are normal while the view moves; they are not failures.
    if (e.error?.name === 'AbortError' || /abort/i.test(e.error?.message ?? '')) return;
    const kind = e.sourceId ? 'tiles' : (e.error?.message?.includes('glyphs') ? 'labels' : 'map');
    onError?.({ kind, error: e.error });
  });

  // Visited regions/countries are feature-state (no re-styling). Calls made before the
  // style has loaded are remembered and applied on 'load'.
  // Regions carry a step (1-3, by the number of your cities there, D94); countries and
  // places a plain visited flag.
  const visitedState = new Map([[REGION, new Map()], [COUNTRY, new Map()], [PLACE, new Map()]]);
  // Our own "ready" flag: map.isStyleLoaded() is briefly false while tiles load (e.g. mid-flight),
  // which must not divert updates into a queue that is only drained once.
  let styleReady = false;
  let pending = null;
  let outlined = '';
  /** @param {Map<string|number, object>} next  id -> feature state; ids missing from it are cleared */
  function applyVisited(target, next, cleared) {
    const prev = visitedState.get(target);
    for (const id of prev.keys()) if (!next.has(id)) map.setFeatureState({ ...target, id }, cleared);
    for (const [id, state] of next) {
      const old = prev.get(id);
      if (!old || Object.keys(state).some((k) => old[k] !== state[k])) map.setFeatureState({ ...target, id }, state);
    }
    visitedState.set(target, next);
  }
  const flags = (ids) => new Map(ids.map((id) => [id, { visited: true }]));
  /**
   * @param {object} v
   * @param {Array<[string, number]>} v.regions  [regionId, step 1-3]
   * @param {string[]} v.countries
   * @param {Array<{cityId: string, name: string, regionId: string, lon: number, lat: number}>} v.cities
   */
  function setVisited({ regions, countries, cities }) {
    if (!styleReady) { pending = { regions, countries, cities }; return; }
    applyVisited(REGION, new Map(regions.map(([id, step]) => [id, { step }])), { step: 0 });
    applyVisited(COUNTRY, flags(countries), { visited: false });
    // A new filter makes the map prepare its country pieces again, so only when the list changed.
    const list = [...countries].sort();
    if (list.join() !== outlined) { outlined = list.join(); map.setFilter('countries-visited-line', visitedCountriesFilter(list)); }
    applyVisited(PLACE, flags(cities.map((v) => placeId(v.cityId))), { visited: false });
    map.getSource('visited-cities')?.setData({
      type: 'FeatureCollection',
      features: cities.map((v) => ({ type: 'Feature', properties: { id: v.cityId, name: v.name, regionId: v.regionId },
                                     geometry: { type: 'Point', coordinates: [v.lon, v.lat] } })),
    });
  }
  map.once('load', () => { styleReady = true; if (pending) { const p = pending; pending = null; setVisited(p); } });

  return {
    map,
    select,
    setVisited,
    setProjection(type) { map.setProjection({ type }); },
    addControl(control, position = 'top-right') { map.addControl(control, position); },
    /** Map display switches: other cities' dots (your visited cities always stay) and all names. */
    setDisplay({ places, labels }) {
      const set = (l, on) => map.getLayer(l) && map.setLayoutProperty(l, 'visibility', on ? 'visible' : 'none');
      for (const l of LABEL_LAYERS) set(l, labels);
      for (const l of PLACE_LAYERS) set(l, places && (l === 'places-dots' || labels));
    },
    /** The whole world again, over the place you were looking at. */
    showWorld() {
      const to = { center: [map.getCenter().lng, INITIAL_CENTER[1]], zoom: initialZoom(container.clientWidth, container.clientHeight) };
      if (reducedMotion()) map.jumpTo(to); else map.flyTo({ ...to, speed: 1.4, essential: false });
    },
    /** Is the map zoomed in past the whole world? */
    get isClose() { return map.getZoom() > initialZoom(container.clientWidth, container.clientHeight) + 0.7; },
    /** Move a place up if the lower `covered` pixels, where a sheet is, hide it. */
    keepInView(lngLat, covered) {
      const y = map.project(lngLat).y, free = container.clientHeight - covered;
      if (y > free * 0.8) map.panBy([0, y - free / 2], { animate: !reducedMotion() });
    },
    /** Fly to a city: close enough to see its region, never zooming out if already closer. `covered`: as in showPlace. */
    flyTo({ lon, lat }, { covered = 0 } = {}) {
      const zoom = Math.max(map.getZoom(), 5.5);
      const offset = [0, -covered / 2];
      if (reducedMotion()) map.easeTo({ center: [lon, lat], zoom, offset, animate: false });
      else map.flyTo({ center: [lon, lat], zoom, offset, speed: 1.4, curve: 1.5, essential: false });
    },
    /** Show a whole region or country: { bbox, label } from the map data. `covered`: pixels at the bottom hidden by the card (phones). */
    showPlace({ bbox, label }, { animate = false, covered = 0 } = {}) {
      const [w, s, e, n] = bbox;
      // Places across the 180th meridian have a box around the whole world: go to their middle instead.
      if (e - w > 180) return void map.jumpTo({ center: label, zoom: 2.5 });
      const pad = Math.min(container.clientWidth, container.clientHeight - covered) * 0.12;
      map.fitBounds([[w, s], [e, n]], { padding: { top: pad, left: pad, right: pad, bottom: pad + covered }, maxZoom: 9, animate: animate && !reducedMotion() });
    },
    setTheme(t) {
      for (const [layer, props] of Object.entries(themedPaint(t))) {
        for (const [k, v] of Object.entries(props)) map.setPaintProperty(layer, k, v);
      }
      map.setSky(sky(t));
    },
    setLabels({ regions, countries }) {
      map.getSource('country-labels')?.setData(labelFeatures(countries));
      map.getSource('region-labels')?.setData(labelFeatures(regions));
    },
    /** Re-request map data after an error or when the connection comes back. */
    retry() {
      for (const id of ['regions', 'countries', 'places', 'water']) map.getSource(id)?.setUrl(urls[id]);
    },
  };
}
