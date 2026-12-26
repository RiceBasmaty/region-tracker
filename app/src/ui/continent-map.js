// The map on a continent's page (D103): every country in one drawing, your regions in their shades,
// and one big number. Point at a country for its name and count; click it to open its page. The list
// next to it has the same information and links, which is what keyboards and screen readers use.
import { VISIT_STEPS } from '../../../shared/visits.ts';
import { el } from './format.js';
import { continentPicture } from './small-map.js';

export function createContinentMap({ describe, onOpen }) {
  // describe(countryIso) → { name, text } or null
  const picture = el('div', { className: 'continent-map__picture', role: 'img' });
  const count = el('p', { className: 'country-map__count' });
  const tip = el('div', { className: 'country-map__tip', hidden: true });
  const message = el('p', { className: 'country-map__message', role: 'status' });
  const step = (n, text) => el('li', { className: `legend__step legend__step--${n}` }, el('i'), text);
  const legend = el('div', { className: 'legend legend--continent country-map__legend' },
    el('ol', { className: 'legend__steps' }, step(0, 'Not yet'), ...VISIT_STEPS.map((s, i) => step(i + 1, s.label))));
  const root = el('div', { className: 'country-map continent-map', dataset: { layer: 'regions' } }, picture, count, legend, tip, message);

  const countryAt = (e) => e.target.closest?.('[data-country]')?.dataset.country ?? null;
  let pointed = null;
  function point(cc) {
    if (cc === pointed) return;
    pointed = cc;
    for (const p of picture.querySelectorAll('.is-pointed')) p.classList.remove('is-pointed');
    if (cc) picture.querySelector(`.small-map__outline[data-country="${cc}"]`)?.classList.add('is-pointed');
    const d = cc && describe(cc);
    tip.hidden = !d;
    root.classList.toggle('has-tip', Boolean(d));
    tip.replaceChildren(...(d ? [el('p', { className: 'country-map__tip-text' }, el('b', { text: d.name }), el('span', { text: d.text }))] : []));
  }
  picture.addEventListener('pointerover', (e) => point(e.pointerType === 'touch' ? null : countryAt(e)));
  picture.addEventListener('pointerleave', () => point(null));
  picture.addEventListener('click', (e) => { const cc = countryAt(e); if (cc) onOpen(cc); });

  return {
    root,
    /** `map`: the continent's file, or null while it loads (with a message). */
    show(map, { slug, shades, label, value, text, status = '' }) {
      root.dataset.continent = slug;
      picture.setAttribute('aria-label', label);
      message.textContent = status;
      message.hidden = !status;
      count.style.setProperty('--digits', value.length);
      count.replaceChildren(el('b', { className: 'country-map__figure', text: value }), ' ', el('span', { text }));
      point(null);
      const drawing = map ? continentPicture(map, shades, { countries: true }) : null;
      drawing?.setAttribute('preserveAspectRatio', 'xMaxYMid');      // in a wide panel, clear of the number
      picture.replaceChildren(...(drawing ? [drawing] : []));
    },
  };
}
