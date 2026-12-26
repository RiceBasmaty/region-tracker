// Utmark icons (design system, assets/Icons): 24px grid, 1.75px stroke, round caps, currentColor.
// 20px in navigation and map controls, 16px inline. Decorative: the button or link carries the label.
const PATHS = {
"apart": "<path d=\"M12 4v16M8.5 12h-6m3-3-3 3 3 3M15.5 12h6m-3-3 3 3-3 3\"/>",
"join": "<path d=\"M12 4v16M2.5 12h6m-3-3 3 3-3 3M21.5 12h-6m3-3-3 3 3 3\"/>",
"back": "<path d=\"M19.5 12h-15M10.5 6 4.5 12l6 6\"/>",
"check": "<path d=\"M4.5 12.8 9.4 17.5 19.5 6.5\"/>",
"chevron-right": "<path d=\"M9.5 5.5 16 12l-6.5 6.5\"/>",
"close": "<path d=\"M6 6l12 12M18 6 6 18\"/>",
"countries": "<path d=\"M6 21V3.8\"/><path d=\"M6 4h11c.7 0 1 .8.6 1.3l-2.2 2.8 2.2 2.8c.4.5.1 1.3-.6 1.3H6Z\" fill=\"currentColor\" stroke=\"none\"/>",
"download": "<path d=\"M12 3.5v11M8 10.8l4 4 4-4M4.5 15v2.5A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5V15\"/>",
"fit": "<path d=\"M4.5 9V6.5a2 2 0 0 1 2-2H9M15 4.5h2.5a2 2 0 0 1 2 2V9M19.5 15v2.5a2 2 0 0 1-2 2H15M9 19.5H6.5a2 2 0 0 1-2-2V15\"/>",
"globe": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 3.5c-2.6 2.4-3.8 5.3-3.8 8.5s1.2 6.1 3.8 8.5c2.6-2.4 3.8-5.3 3.8-8.5S14.6 5.9 12 3.5Z\"/><path d=\"M3.8 9.6h16.4M3.8 14.4h16.4\"/>",
"info": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 11v5.5\"/><circle cx=\"12\" cy=\"7.9\" r=\"1.25\" fill=\"currentColor\" stroke=\"none\"/>",
"layers": "<path d=\"M11.3 3.8a1.6 1.6 0 0 1 1.4 0l7.3 3.7c.6.3.6 1.2 0 1.5l-7.3 3.7a1.6 1.6 0 0 1-1.4 0L4 9c-.6-.3-.6-1.2 0-1.5Z\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M4.2 12.5 12 16.4l7.8-3.9M4.2 16.4 12 20.3l7.8-3.9\"/>",
"locate": "<circle cx=\"12\" cy=\"12\" r=\"6.5\"/><circle cx=\"12\" cy=\"12\" r=\"2.4\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3\"/>",
"map": "<path d=\"M3.5 6.6 9 4.6l6 2 5.5-2v12.8l-5.5 2-6-2-5.5 2Z\"/><path d=\"M9 4.6l6 2v12.8l-6-2Z\" fill=\"currentColor\" stroke=\"none\"/>",
"minus": "<path d=\"M5 12h14\"/>",
"moon": "<path d=\"M19.8 14.4A8.4 8.4 0 1 1 9.6 4.2a6.2 6.2 0 0 0 10.2 10.2Z\" fill=\"currentColor\" stroke=\"none\"/>",
"more": "<circle cx=\"5.5\" cy=\"12\" r=\"1.7\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"12\" cy=\"12\" r=\"1.7\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"18.5\" cy=\"12\" r=\"1.7\" fill=\"currentColor\" stroke=\"none\"/>",
"names": "<path d=\"M3.5 19 8.6 5.5h.6L14.2 19M5.4 14.3h7\"/><circle cx=\"18\" cy=\"16.1\" r=\"2.9\"/><path d=\"M20.9 13v6\"/>",
"place": "<path d=\"M12 21c-3.9-4.2-6.6-7.6-6.6-11.1a6.6 6.6 0 0 1 13.2 0c0 3.5-2.7 6.9-6.6 11.1Z\"/><circle cx=\"12\" cy=\"9.9\" r=\"2.4\" fill=\"currentColor\" stroke=\"none\"/>",
"plus": "<path d=\"M12 5v14M5 12h14\"/>",
"profile": "<circle cx=\"12\" cy=\"8\" r=\"3.6\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M4.8 20.5c.7-3.9 3.5-6.2 7.2-6.2s6.5 2.3 7.2 6.2\"/>",
"region": "<clipPath id=\"r\"><path d=\"M3.6 9.4C4.3 6.2 7.4 4.6 10.4 5.3c1.7.4 3 1.4 4.6 1 2.4-.6 5 .5 5.6 3 .5 2-1 3.2-.8 5 .2 2.2-1.6 4.4-4.4 4.4-2 0-3-1.2-4.8-.9-2.2.4-4.6.1-5.8-2-1-1.7.1-3.4-.4-5.2-.1-.4-.9-.7-.8-1.2Z\"/></clipPath><g clip-path=\"url(#r)\"><path d=\"M0 0H12.2C11 6 13.4 11 12 14.2 11.2 16 11.6 18 12.4 24H0Z\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M12.6 4.6C11 8 13.4 11 12 14.2S11.6 17.4 12.6 20\"/></g><path d=\"M3.6 9.4C4.3 6.2 7.4 4.6 10.4 5.3c1.7.4 3 1.4 4.6 1 2.4-.6 5 .5 5.6 3 .5 2-1 3.2-.8 5 .2 2.2-1.6 4.4-4.4 4.4-2 0-3-1.2-4.8-.9-2.2.4-4.6.1-5.8-2-1-1.7.1-3.4-.4-5.2-.1-.4-.9-.7-.8-1.2Z\"/>",
"search": "<circle cx=\"10.7\" cy=\"10.7\" r=\"6.4\"/><path d=\"M15.4 15.4 20.3 20.3\"/>",
"settings": "<path d=\"M20.75 12.00L20.58 12.56L20.11 13.07L19.45 13.48L18.79 13.82L18.25 14.12L17.96 14.47L17.92 14.92L18.08 15.51L18.32 16.22L18.49 16.98L18.46 17.67L18.19 18.19L17.67 18.46L16.98 18.49L16.22 18.32L15.51 18.08L14.92 17.92L14.47 17.96L14.12 18.25L13.82 18.79L13.48 19.45L13.07 20.11L12.56 20.58L12.00 20.75L11.44 20.58L10.93 20.11L10.52 19.45L10.18 18.79L9.88 18.25L9.53 17.96L9.08 17.92L8.49 18.08L7.78 18.32L7.02 18.49L6.33 18.46L5.81 18.19L5.54 17.67L5.51 16.98L5.68 16.22L5.92 15.51L6.08 14.92L6.04 14.47L5.75 14.12L5.21 13.82L4.55 13.48L3.89 13.07L3.42 12.56L3.25 12.00L3.42 11.44L3.89 10.93L4.55 10.52L5.21 10.18L5.75 9.88L6.04 9.53L6.08 9.08L5.92 8.49L5.68 7.78L5.51 7.02L5.54 6.33L5.81 5.81L6.33 5.54L7.02 5.51L7.78 5.68L8.49 5.92L9.08 6.08L9.53 6.04L9.88 5.75L10.18 5.21L10.52 4.55L10.93 3.89L11.44 3.42L12.00 3.25L12.56 3.42L13.07 3.89L13.48 4.55L13.82 5.21L14.12 5.75L14.47 6.04L14.92 6.08L15.51 5.92L16.22 5.68L16.98 5.51L17.67 5.54L18.19 5.81L18.46 6.33L18.49 7.02L18.32 7.78L18.08 8.49L17.92 9.08L17.96 9.53L18.25 9.88L18.79 10.18L19.45 10.52L20.11 10.93L20.58 11.44Z\"/><circle cx=\"12\" cy=\"12\" r=\"2.7\"/>",
"share": "<path d=\"M8.5 10H7a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2h-1.5M12 14.5V3.5M8.5 7 12 3.5 15.5 7\"/>",
"sidebar": "<rect x=\"3.5\" y=\"4.5\" width=\"17\" height=\"15\" rx=\"3\"/><path d=\"M6.5 4.5h3v15h-3a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3Z\" fill=\"currentColor\" stroke=\"none\"/>",
"stats": "<path d=\"M4.5 20v-5.2a1.75 1.75 0 0 1 3.5 0V20M16 20v-8.2a1.75 1.75 0 0 1 3.5 0V20M3 20.2h18\"/><path d=\"M10.25 20V6.8a1.75 1.75 0 0 1 3.5 0V20Z\" fill=\"currentColor\" stroke=\"none\"/>",
"sun": "<circle cx=\"12\" cy=\"12\" r=\"4.3\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"19.6\" cy=\"12.0\" r=\"1.25\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"17.37\" cy=\"17.37\" r=\"1.25\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"12.0\" cy=\"19.6\" r=\"1.25\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"6.63\" cy=\"17.37\" r=\"1.25\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"4.4\" cy=\"12.0\" r=\"1.25\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"6.63\" cy=\"6.63\" r=\"1.25\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"12.0\" cy=\"4.4\" r=\"1.25\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"17.37\" cy=\"6.63\" r=\"1.25\" fill=\"currentColor\" stroke=\"none\"/>",
"trash": "<path d=\"M4 7h16M9.5 7V5.2c0-.7.5-1.2 1.2-1.2h2.6c.7 0 1.2.5 1.2 1.2V7M6 7l.9 11.3a2 2 0 0 0 2 1.9h6.2a2 2 0 0 0 2-1.9L18 7\"/>",
"eye": "<path d=\"M2.8 12c2.2-4 5.5-6 9.2-6s7 2 9.2 6c-2.2 4-5.5 6-9.2 6s-7-2-9.2-6Z\"/><circle cx=\"12\" cy=\"12\" r=\"3.1\" fill=\"currentColor\" stroke=\"none\"/>",
"eye-off": "<mask id=\"m\"><rect width=\"24\" height=\"24\" fill=\"#fff\"/><path d=\"M4 4l16 16\" stroke=\"#000\" stroke-width=\"5\"/></mask><g mask=\"url(#m)\"><path d=\"M2.8 12c2.2-4 5.5-6 9.2-6s7 2 9.2 6c-2.2 4-5.5 6-9.2 6s-7-2-9.2-6Z\"/><circle cx=\"12\" cy=\"12\" r=\"3.1\" fill=\"currentColor\" stroke=\"none\"/></g><path d=\"M4 4l16 16\"/>",
"filter": "<path d=\"M3.5 7h17M3.5 12h17M3.5 17h17\"/><circle cx=\"15.5\" cy=\"7\" r=\"2.3\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"8.5\" cy=\"12\" r=\"2.3\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"13\" cy=\"17\" r=\"2.3\" fill=\"currentColor\" stroke=\"none\"/>",
"edit": "<path d=\"M4.5 19.5l.9-4.1L15.7 5.1a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.6 18.6ZM13.6 7.2l3.2 3.2\"/>"
};

/** An inline SVG icon as an HTML string (paths are our own constants, never user text). */
export function icon(name, size = 20) {
  const body = PATHS[name];
  if (!body) throw new Error(`Unknown icon: ${name}`);
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/** Fill every <span data-icon="name"> in root with its icon (icons in index.html). */
export function fillIcons(root = document) {
  for (const s of root.querySelectorAll('[data-icon]')) s.innerHTML = icon(s.dataset.icon, Number(s.dataset.size) || 20);
}

export const ICON_NAMES = Object.keys(PATHS);
