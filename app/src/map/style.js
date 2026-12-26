// Builds the MapLibre style. Pure function: no DOM, no network, so it is unit-tested.
// Colours, fonts and text sizes come only from design tokens (readMapTokens); nothing is hard-coded.
//
// Look: the Utmark map spec (D72): white land on a pale sea, quiet grey borders, ink for facts
// (your city dots, explored borders), and one colour scale: a region's shade says how many of
// your cities are in it (three steps, D94). Labels are Inter only, sentence case.
//
// Text hierarchy (D43), by size and weight only. Symbol layers later in the list win label
// collisions, so the order below IS the priority order: country > visited cities > capitals and
// big cities > lakes (orientation) > regions > medium cities, towns, villages > rivers.

const CAPITAL = 1, BIG = 2, MEDIUM = 3, TOWN = 4;   // VILLAGE = 5 (build_places.py)

/** Layers that show text; the "Names" switch hides all of them. */
export const LABEL_LAYERS = ['river-labels', 'places-labels-minor', 'region-labels', 'water-labels',
  'places-labels-major', 'visited-labels', 'country-labels'];
/** Layers of other (not visited) cities; the "City dots" switch hides them. */
export const PLACE_LAYERS = ['places-dots', 'places-labels-minor', 'places-labels-major'];

const font = (t, weight) => [t[`font-${weight}`]];
const byTier = (cap, big, med, town, village) => ['match', ['get', 'tier'], CAPITAL, cap, BIG, big, MEDIUM, med, TOWN, town, village];
const grow = (base, from, to, factor = 1.18) => ['interpolate', ['linear'], ['zoom'], from, base, to, base * factor];

// feature-state "step": 0 = not visited, 1-3 = the step for the number of cities saved there
// (shared/visits.ts visitStep). The fill stays in place at opacity 0 so clicks and hover find regions.
const step = ['coalesce', ['feature-state', 'step'], 0];
const visited = ['>', step, 0];
function regionFillColor(t) {
  return ['step', step, t['visited-1'], 2, t['visited-2'], 3, t['visited-3']];
}
function regionFillOpacity(t) {
  return ['case', visited, t['visited-opacity'], 0];
}
// ---- cost per frame ----
// Every frame of a pan or zoom draws every line on screen again, also the invisible ones: a line
// whose opacity depends on feature-state is sent to the graphics chip even when the answer is 0.
// The hover and selection outlines therefore start switched off as a whole layer, and
// region-map.js switches them on only while there is something to outline.
const OFF = { 'line-layer-opacity': 0, 'line-layer-opacity-transition': { duration: 0, delay: 0 } };
// Round corners need several extra triangles each; under 2px they look the same as plain ones.
const THIN = { 'line-join': 'miter' };
/** @param {string[]} ids  ISO codes of the visited countries */
export const visitedCountriesFilter = (ids) => ['in', ['get', 'id'], ['literal', ids]];

const isState = (name) => ['boolean', ['feature-state', name], false];
const placeColor = (t) => byTier(t['label-city'], t['label-city'], t['label-city'], t['place-label'], t['place-label']);

/** Paint properties that depend on tokens, keyed by layer id (re-applied on theme change). */
export function themedPaint(t) {
  return {
    background: { 'background-color': t.water },
    'countries-fill': { 'fill-color': t.land },
    'regions-fill': { 'fill-color': regionFillColor(t), 'fill-opacity': regionFillOpacity(t) },
    lakes: { 'fill-color': t.water },
    rivers: { 'line-color': t.river },
    'regions-line': { 'line-color': ['case', visited, t['visited-line'], t['region-line']],
                      'line-opacity': ['case', visited, t['visited-line-opacity'], 1] },
    'countries-line': { 'line-color': t['country-line'] },
    'regions-hover-line': { 'line-color': t['hover-line'], 'line-opacity': ['case', isState('hover'), t['hover-opacity'], 0] },
    'regions-selected-line': { 'line-color': t['selected-line'] },
    'countries-visited-line': { 'line-color': t['visited-country-line'],
      'line-opacity': ['case', ['boolean', ['feature-state', 'visited'], false], t['visited-country-opacity'], 0] },
    'places-dots': { 'circle-color': t['place-dot'], 'circle-stroke-color': t['place-dot-stroke'] },
    'city-dots': { 'circle-color': t['city-dot'], 'circle-stroke-color': t['city-dot-stroke'] },
    'river-labels': { 'text-color': t['water-label'], 'text-halo-color': t.land },
    'water-labels': { 'text-color': t['water-label'], 'text-halo-color': t.water },
    'places-labels-minor': { 'text-color': placeColor(t), 'text-halo-color': t['label-halo'] },
    'region-labels': { 'text-color': t['label-region'], 'text-halo-color': t['label-halo'] },
    'places-labels-major': { 'text-color': placeColor(t), 'text-halo-color': t['label-halo'] },
    'visited-labels': { 'text-color': t['visited-label'], 'text-halo-color': t['label-halo'] },
    'country-labels': { 'text-color': t['label-strong'], 'text-halo-color': t['label-halo'] },
  };
}

// Globe: space is paper, the atmosphere a thin mist rim that fades out by z7. No stars, no glow.
// The rim is kept lighter than the design file's (0.5, not 1) so land near the edge stays visible.
export function sky(t) {
  return {
    'sky-color': t.space,
    'horizon-color': t.atmosphere,
    'fog-color': t.space,
    'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.5, 4, 0.3, 7, 0],
  };
}

function placeLabels(t, id, filter, paint, visibility) {
  return {
    id, type: 'symbol', source: 'places', 'source-layer': 'places', filter,
    layout: {
      visibility,
      'text-field': ['get', 'name'],
      'text-font': byTier(['literal', font(t, 'bold')], ['literal', font(t, 'medium')], ['literal', font(t, 'medium')],
                          ['literal', font(t, 'regular')], ['literal', font(t, 'regular')]),
      'text-size': ['interpolate', ['linear'], ['zoom'],
        3.5, byTier(t['text-capital'] * 0.88, t['text-big'] * 0.88, t['text-medium'] * 0.9, t['text-town'] * 0.95, t['text-village']),
        8, byTier(t['text-capital'] * 1.08, t['text-big'] * 1.08, t['text-medium'] * 1.08, t['text-town'] * 1.05, t['text-village'] * 1.05)],
      'text-anchor': 'top', 'text-offset': [0, 0.5], 'text-max-width': 8, 'text-optional': true,
      'symbol-sort-key': ['+', ['*', ['get', 'tier'], 100000000], ['-', 0, ['get', 'pop']]],
      'text-padding': 3,
    },
    paint: { ...paint[id], 'text-halo-width': 1.5,
             // a visited city's name is drawn by visited-labels (feature-state cannot be used in filters)
             'text-opacity': ['case', ['boolean', ['feature-state', 'visited'], false], 0, 1] },
  };
}

/**
 * @param {object} p
 * @param {object} p.tokens  result of readMapTokens()
 * @param {string} p.regionsUrl, p.countriesUrl, p.placesUrl, p.waterUrl  pmtiles:// URLs
 * @param {string} p.glyphs   glyphs URL template
 * @param {'globe'|'mercator'} p.projection
 * @param {boolean} p.showPlaces  other cities' dots and names
 * @param {boolean} p.showLabels  all names
 */
export function buildStyle({ tokens: t, regionsUrl, countriesUrl, placesUrl, waterUrl, glyphs, projection = 'globe',
                             showPlaces = true, showLabels = true }) {
  const paint = themedPaint(t);
  const emptyLabels = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
  const labels = showLabels ? 'visible' : 'none';
  const placeLabelsVisibility = showLabels && showPlaces ? 'visible' : 'none';
  return {
    version: 8,
    projection: { type: projection },
    sky: sky(t),
    glyphs,
    sources: {
      regions: { type: 'vector', url: regionsUrl, promoteId: 'id' },
      countries: { type: 'vector', url: countriesUrl, promoteId: 'id' },
      // All indexed cities; each appears from a zoom level set by its tier and population (build_places.py).
      places: { type: 'vector', url: placesUrl, promoteId: 'id' },
      // Lakes, major rivers and lake names (Natural Earth, build_water.py).
      water: { type: 'vector', url: waterUrl },
      // Filled from countries/regions JSON after the first frame (labels are not needed to start).
      'country-labels': emptyLabels,
      'region-labels': emptyLabels,
      'visited-cities': emptyLabels,   // the user's cities (dots), set from the visits store
    },
    layers: [
      { id: 'background', type: 'background', paint: paint.background },
      { id: 'countries-fill', type: 'fill', source: 'countries', 'source-layer': 'countries', paint: paint['countries-fill'] },
      { id: 'regions-fill', type: 'fill', source: 'regions', 'source-layer': 'regions', paint: paint['regions-fill'] },
      { id: 'lakes', type: 'fill', source: 'water', 'source-layer': 'lakes', paint: paint.lakes },
      {
        id: 'rivers', type: 'line', source: 'water', 'source-layer': 'rivers',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { ...paint.rivers, 'line-width': ['interpolate', ['linear'], ['zoom'],
          2, ['match', ['get', 'rank'], [0, 1, 2], 0.9, 0.5], 6, ['match', ['get', 'rank'], [0, 1, 2], 1.8, 1.1], 10, 2.4] },
      },
      {
        id: 'regions-line', type: 'line', source: 'regions', 'source-layer': 'regions',
        layout: THIN,
        paint: { ...paint['regions-line'], 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.3, 5, 0.7, 8, 1.1] },
      },
      {
        id: 'countries-line', type: 'line', source: 'countries', 'source-layer': 'countries',
        layout: THIN,
        paint: { ...paint['countries-line'], 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 5, 1, 8, 1.4] },
      },
      {
        id: 'countries-visited-line', type: 'line', source: 'countries', 'source-layer': 'countries',
        // Only the visited countries' outlines are prepared and drawn; region-map.js keeps the list.
        filter: visitedCountriesFilter([]),
        layout: THIN,
        // a touch thinner than the spec (0.9/1.6/2.2): country outlines include coasts, and fjords at 1.6px read as a scribble
        paint: { ...paint['countries-visited-line'], 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.8, 5, 1.2, 8, 1.8] },
      },
      {
        id: 'regions-hover-line', type: 'line', source: 'regions', 'source-layer': 'regions',
        layout: THIN,
        paint: { ...paint['regions-hover-line'], 'line-width': 1.25, ...OFF },
      },
      {
        id: 'regions-selected-line', type: 'line', source: 'regions', 'source-layer': 'regions',
        layout: { 'line-join': 'round' },
        paint: { ...paint['regions-selected-line'], 'line-width': 2.4,
                 'line-opacity': ['case', isState('selected'), 1, 0], ...OFF },
      },
      {
        id: 'places-dots', type: 'circle', source: 'places', 'source-layer': 'places',
        layout: { visibility: showPlaces ? 'visible' : 'none', 'circle-sort-key': ['-', 0, ['get', 'tier']] },
        paint: { ...paint['places-dots'],
                 // hollow rings: places you could add (Utmark "suggested place")
                 'circle-radius': ['interpolate', ['linear'], ['zoom'],
                   1, byTier(2.4, 2.1, 1.8, 1.5, 1.3), 8, byTier(4, 3.6, 3.2, 2.8, 2.5)],
                 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 1, 1, 8, 1.25],
                 // a visited city is drawn by the city-dots layer instead
                 'circle-opacity': ['case', ['boolean', ['feature-state', 'visited'], false], 0, 1],
                 'circle-stroke-opacity': ['case', ['boolean', ['feature-state', 'visited'], false], 0, 1],
                 'circle-pitch-alignment': 'map' },
      },
      {
        id: 'city-dots', type: 'circle', source: 'visited-cities',
        paint: { ...paint['city-dots'],
                 // Tiny when zoomed out, so they don't hide the regions they stand in (D92).
                 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 2.5, 0, 4, 1, 5, 1.5, 8, 2],
                 'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 0.9, 2.5, 1.3, 4, 2.6, 5, 4, 8, 6],
                 'circle-pitch-alignment': 'map' },
      },
      // ---- text, lowest priority first ----
      {
        id: 'river-labels', type: 'symbol', source: 'water', 'source-layer': 'rivers', minzoom: 6,
        layout: { visibility: labels, 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': font(t, 'regular'),
                  'text-size': t['text-water'] * 0.95, 'symbol-spacing': 400 },
        paint: { ...paint['river-labels'], 'text-halo-width': 1.2 },
      },
      placeLabels(t, 'places-labels-minor', ['>=', ['get', 'tier'], MEDIUM], paint, placeLabelsVisibility),
      {
        id: 'region-labels', type: 'symbol', source: 'region-labels', minzoom: 4.5,
        layout: { visibility: labels, 'text-field': ['get', 'name'], 'text-font': font(t, 'medium'),
                  'text-size': ['interpolate', ['linear'], ['zoom'], 4.5, t['text-region'] * 0.91, 8, t['text-region'] * 1.09],
                  'text-max-width': 7, 'symbol-sort-key': ['-', 0, ['get', 'size']], 'text-padding': 6 },
        paint: { ...paint['region-labels'], 'text-halo-width': 1.25 },
      },
      {
        id: 'water-labels', type: 'symbol', source: 'water', 'source-layer': 'water_labels',
        layout: { visibility: labels, 'text-field': ['get', 'name'], 'text-font': font(t, 'regular'),
                  'text-size': grow(t['text-water'], 4, 9), 'text-max-width': 7,
                  'symbol-sort-key': ['-', 0, ['get', 'area']] },
        paint: { ...paint['water-labels'], 'text-halo-width': 1 },
      },
      placeLabels(t, 'places-labels-major', ['<=', ['get', 'tier'], BIG], paint, placeLabelsVisibility),
      {
        id: 'visited-labels', type: 'symbol', source: 'visited-cities', minzoom: 5,
        layout: { visibility: labels, 'text-field': ['get', 'name'], 'text-font': font(t, 'medium'),
                  'text-size': grow(t['text-big'], 5, 10), 'text-anchor': 'top', 'text-offset': [0, 0.6], 'text-max-width': 8 },
        paint: { ...paint['visited-labels'], 'text-halo-width': 1.5 },
      },
      {
        id: 'country-labels', type: 'symbol', source: 'country-labels', maxzoom: 7,
        // Big countries first; small ones appear as you zoom in (size = land area in km²).
        filter: ['step', ['zoom'], ['>=', ['get', 'size'], 400000], 2, ['>=', ['get', 'size'], 40000], 3, ['>=', ['get', 'size'], 4000], 4, true],
        layout: { visibility: labels, 'text-field': ['get', 'name'], 'text-font': font(t, 'bold'), 'text-max-width': 8,
                  'text-size': ['interpolate', ['linear'], ['zoom'], 1, t['text-country'] * 0.846, 4, t['text-country'], 6, t['text-country'] * 1.154],
                  'text-letter-spacing': -0.01, 'symbol-sort-key': ['-', 0, ['get', 'size']], 'text-padding': 6 },
        paint: { ...paint['country-labels'], 'text-halo-width': 1.5, 'text-halo-blur': 0.5,
                 'text-opacity': ['interpolate', ['linear'], ['zoom'], 5.5, 1, 7, 0] },
      },
    ],
  };
}

/** Label points from the metadata JSON; size = land area in km² (bigger places win label collisions). */
export function labelFeatures(meta) {
  const features = [];
  for (const [id, m] of Object.entries(meta)) {
    const size = m.area ?? 0;
    features.push({ type: 'Feature', properties: { id, name: m.name, size },
                    geometry: { type: 'Point', coordinates: m.label } });
  }
  return { type: 'FeatureCollection', features };
}
