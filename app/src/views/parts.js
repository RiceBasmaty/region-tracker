// Small building blocks shared by the Places and Stats pages.
import { flagFor } from '../ui/region-model.js';
import { flagImage, outlineFlag } from '../ui/region-card.js';
import { el } from '../ui/format.js';

/** A figure in the display face with a label under it. */
export function statTile(value, label, hint) {
  return el('div', { className: 'tile', role: 'listitem' },
    el('span', { className: 'tile__value', text: value }),
    el('span', { className: 'tile__label', text: label }),
    hint ? el('span', { className: 'tile__hint', text: hint }) : null);
}

/** A progress bar. Decorative: the numbers are always written next to it. */
export function progressBar(part, total) {
  const bar = el('span', { className: 'progress', 'aria-hidden': 'true' }, el('span', { className: 'progress__fill' }));
  bar.style.setProperty('--progress', String(total ? Math.min(1, part / total) : 0));
  return bar;
}

/** Progress with one segment per region; a plain bar when there are too many to tell apart. */
export function regionBar(part, total) {
  if (total > 40) { const bar = progressBar(part, total); bar.classList.add('progress--ink'); return bar; }
  return el('span', { className: 'segments', 'aria-hidden': 'true' }, ...Array.from({ length: total }, (_, i) => el('i', { className: i < part ? 'is-done' : '' })));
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

export const panel = (id, heading, ...children) =>
  el('section', { className: 'panel', 'aria-labelledby': id }, el('h2', { className: 'panel__title', id, text: heading }), ...children);

/** A link inside Places: '' is World, '/FR' a country, '/europe' a continent, '/list' the cities. */
export const placesLink = (path, props, ...children) => el('a', { href: `/places${path}`, dataset: { route: '' }, ...props }, ...children);
