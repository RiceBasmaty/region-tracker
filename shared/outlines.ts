// The drawn map of one country (D80): what a file in app/public/outlines/ holds, and where a city
// goes on it. The files are made by pipeline/build_outlines.py; the formula below is the same as
// `project` there (Lambert azimuthal equal-area, so regions keep their true relative sizes).
import type { RegionId } from './types.ts';

/** [x, y, width, height] */
export type Box = [number, number, number, number];

export interface RegionOutline {
  /** SVG path in the country's drawing. */
  d: string;
  box: Box;
  /** Regions of the same country that touch it. */
  near: RegionId[];
  /** SVG path of the region alone in a 60 x 40 box, shown in place of a flag; null if there's none. */
  mark: string | null;
}

export interface CountryOutline {
  /** [lon, lat] the drawing is centred on. */
  center: [number, number];
  /** Metres per drawing unit. */
  unit: number;
  origin: [number, number];
  /** What to show first: the main land, without far-off islands. */
  frame: Box;
  /** What the country's satellite picture shows; null where the imagery is too coarse for so small a country. */
  satellite: Box | null;
  /** Land that belongs to no region (north-east Greenland); drawn under the regions. */
  rest: string | null;
  regions: Record<RegionId, RegionOutline>;
}

const EARTH = 6371008.8;
const RAD = Math.PI / 180;

/** Position of a place in the country's drawing. */
export function placeOnOutline({ lon, lat }: { lon: number; lat: number }, { center, unit, origin }: Pick<CountryOutline, 'center' | 'unit' | 'origin'>): [number, number] {
  const lam = (lon - center[0]) * RAD, phi = lat * RAD, phi0 = center[1] * RAD;
  const cos = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam);
  const k = EARTH * Math.sqrt(2 / Math.max(1e-9, 1 + cos));
  const x = k * Math.cos(phi) * Math.sin(lam);
  const y = -k * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam));
  return [(x - origin[0]) / unit, (y - origin[1]) / unit];
}

/** The other way round: which place lies at a point of the drawing. */
export function placeFromOutline([px, py]: readonly [number, number], { center, unit, origin }: Pick<CountryOutline, 'center' | 'unit' | 'origin'>): { lon: number; lat: number } {
  const x = px * unit + origin[0], y = -(py * unit + origin[1]), phi0 = center[1] * RAD;
  const rho = Math.max(1e-9, Math.hypot(x, y));
  const c = 2 * Math.asin(Math.min(1, rho / (2 * EARTH)));
  const lat = Math.asin(Math.max(-1, Math.min(1, Math.cos(c) * Math.sin(phi0) + (y * Math.sin(c) * Math.cos(phi0)) / rho)));
  const lon = center[0] + Math.atan2(x * Math.sin(c), rho * Math.cos(phi0) * Math.cos(c) - y * Math.sin(phi0) * Math.sin(c)) / RAD;
  return { lon: lon - 360 * Math.round(lon / 360), lat: lat / RAD };
}

/** The smallest box holding all the given boxes. */
export function joinBoxes(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((b) => b[0])), y = Math.min(...boxes.map((b) => b[1]));
  return [x, y, Math.max(...boxes.map((b) => b[0] + b[2])) - x, Math.max(...boxes.map((b) => b[1] + b[3])) - y];
}

/** Great-circle distance in kilometres. */
export function distanceKm(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return (2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)))) / 1000;
}
