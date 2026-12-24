// Reads the --map-* design tokens from CSS so the map uses the same colours, fonts and text
// sizes as the UI (src/styles/tokens.css is the only place they are defined).
export const MAP_TOKENS = [
  'water', 'space', 'atmosphere', 'land', 'region-line', 'country-line',
  'hover-line', 'hover-opacity', 'selected-line',
  'visited-line', 'visited-line-opacity', 'visited-country-line', 'visited-country-opacity',
  'heat-1', 'heat-2', 'heat-3', 'heat-4', 'heat-5', 'heat-far', 'visited-opacity',
  'city-dot', 'city-dot-stroke', 'place-dot', 'place-dot-stroke', 'place-label', 'visited-label',
  'label', 'label-strong', 'label-halo', 'label-city', 'label-region', 'river', 'water-label',
  'font-regular', 'font-medium', 'font-bold',
  'text-country', 'text-region', 'text-capital', 'text-big', 'text-medium', 'text-town', 'text-village', 'text-water',
];

const isNumber = (name) => name.endsWith('opacity') || name.startsWith('text-');

export function readMapTokens(el = document.documentElement) {
  const cs = getComputedStyle(el);
  const out = {};
  for (const name of MAP_TOKENS) {
    const v = cs.getPropertyValue(`--map-${name}`).trim().replace(/^["']|["']$/g, '');
    if (!v) throw new Error(`Design token --map-${name} is missing (src/styles/tokens.css)`);
    out[name] = isNumber(name) ? Number(v) : v;
  }
  return out;
}
