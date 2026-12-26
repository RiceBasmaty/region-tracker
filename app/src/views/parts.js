// Small building blocks shared by the Places and Stats pages.
import { flagFor } from '../ui/region-model.js';
import { flagImage, outlineFlag } from '../ui/region-card.js';
import { loadOutline } from '../data/meta.js';
import { el } from '../ui/format.js';
import { countryPicture } from '../ui/small-map.js';

/** A progress bar. Decorative: the numbers are always written next to it. */
export function progressBar(part, total) {
  const bar = el('span', { className: 'progress', 'aria-hidden': 'true' }, el('span', { className: 'progress__fill' }));
  bar.style.setProperty('--progress', String(total ? Math.min(1, part / total) : 0));
  return bar;
}

/** A country's flag; the neutral shape while the flag list loads or where there is none (D64). */
export const countryFlag = (cc, flags, size = 'sm') => flagImage(flagFor(cc, cc, flags) ?? { code: null }, size);

/**
 * A region's own flag, or its outline on white when it has none (D81). Never the country's flag:
 * in a list of one country's regions they would all look the same.
 */
export function regionFlag(rid, cc, { flags, flagsDone, outline }, size = 'md') {
  const mark = outline?.regions[rid]?.mark;
  const drawn = () => (mark ? outlineFlag(mark, size) : flagImage({ code: null }, size));
  const flag = flagFor(rid, cc, flags);
  if (flag?.kind === 'region') return flagImage(flag, size, drawn);
  return flags || flagsDone ? drawn() : flagImage({ code: null }, size);
}

/** A region's shape in its shade on its continent's scale; decorative, the name is next to it. */
export function regionMark(mark, step) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'region-mark');
  svg.setAttribute('viewBox', '0 0 60 40');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset.step = step;
  if (mark) { const path = document.createElementNS(NS, 'path'); path.setAttribute('d', mark); svg.append(path); }
  return svg;
}

export const panel = (id, heading, ...children) =>
  el('section', { className: 'panel', 'aria-labelledby': id }, el('h2', { className: 'panel__title', id, text: heading }), ...children);

/** A link inside Places: '' is World, '/FR' a country, '/europe' a continent, '/list' the cities. */
export const placesLink = (path, { dataset, ...props } = {}, ...children) => el('a', { href: `/places${path}`, ...props, dataset: { ...dataset, route: '' } }, ...children);

/** A country in a list: its shape on its continent's colour, its name, a line of text and a figure. `whenSeen`: ui/when-seen.js. */
export function countryRow(row, { text, figure, shades, whenSeen }) {
  const thumb = el('span', { className: 'country-thumb', dataset: { continent: row.continent?.slug ?? '' } });
  whenSeen(thumb, () => loadOutline(row.countryIso), (outline) => thumb.replaceChildren(countryPicture(outline, shades)));
  return el('li', {}, placesLink(`/${row.countryIso}`, { className: 'list-row list-row--link country-row' }, thumb,
    el('span', { className: 'list-row__text' }, el('span', { className: 'list-row__title', text: row.name }), text ? el('span', { className: 'list-row__meta', text }) : null),
    figure ? el('span', { className: 'list-row__figure', text: figure }) : null));
}
