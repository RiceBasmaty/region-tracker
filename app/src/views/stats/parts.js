// Small building blocks shared by the Stats pages.
import { flagFor } from '../../ui/region-model.js';
import { flagImage } from '../../ui/region-card.js';
import { el } from '../../ui/format.js';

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

/** A country's flag; the neutral shape while the flag list loads or where there is none (D64). */
export const countryFlag = (cc, flags) => flagImage(flagFor(cc, cc, flags) ?? { code: null }, 'sm');

export const panel = (id, heading, ...children) =>
  el('section', { className: 'panel', 'aria-labelledby': id }, el('h2', { className: 'panel__title', id, text: heading }), ...children);

export const statsLink = (path, props, ...children) => el('a', { href: `/stats${path}`, dataset: { route: '' }, ...props }, ...children);
