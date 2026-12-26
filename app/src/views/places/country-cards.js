// Phones: the countries you've been to, as cards by continent that you swipe through (D100). Each shows the
// country's own shape with your regions in their shades. The drawings load as the cards come into view.
import { countryPicture } from '../../ui/small-map.js';
import { loadOutline } from '../../data/meta.js';
import { deriveVisited, regionSteps } from '../../../../shared/visits.ts';
import { el, formatNumber } from '../../ui/format.js';
import { icon } from '../../ui/icons.js';
import { countryFlag, placesLink } from '../parts.js';

/** @param {{ onContinent: (slug: string|null) => void }} options  a continent was picked; null = all of them */
export function createCountryCards({ onContinent }) {
  const chips = el('div', { className: 'filter-chips', role: 'group', 'aria-label': 'Continent' });
  const list = el('div', { className: 'country-cards' });
  const root = el('div', { className: 'phone-only' }, chips, list);
  let seen = null;

  function card(row, shades, flags, waiting) {
    const map = el('span', { className: 'place-card__map' });
    waiting.set(map, () => loadOutline(row.countryIso).then((outline) => map.replaceChildren(countryPicture(outline, shades))).catch((err) => console.warn('[cards]', row.countryIso, err)));
    return el('li', {}, placesLink(`/${row.countryIso}`, { className: 'place-card' },
      el('span', { className: 'place-card__name', text: row.name }), map,
      el('span', { className: 'place-card__foot' },
        el('span', { className: 'place-card__count' }, el('b', { text: `${formatNumber(row.visitedRegions)} of ${formatNumber(row.totalRegions)}` }), ` ${row.totalRegions === 1 ? 'region' : 'regions'}`),
        countryFlag(row.countryIso, flags))));
  }

  return {
    root,
    /** @param progress continents with their countries; `picked`: only this one */
    render({ rows, progress, visits, flags, picked }) {
      seen?.disconnect();
      const waiting = new Map(), mine = rows.filter((r) => r.cities);
      root.hidden = !mine.length;
      if (!mine.length) return;
      const shades = new Map(regionSteps(deriveVisited(visits)));
      const been = progress.filter((c) => c.cities).sort((a, b) => b.countries - a.countries || b.cities - a.cities);   // where you've been most, first
      const focused = chips.contains(document.activeElement) ? document.activeElement.dataset.slug : null;
      chips.replaceChildren(...[null, ...been.map((c) => c.continent)].map((c) => el('button', { type: 'button', className: 'filter-chip', text: c?.name ?? 'All', 'aria-pressed': String((c?.slug ?? null) === picked), dataset: { slug: c?.slug ?? '' }, onClick: () => onContinent(c?.slug ?? null) })));
      if (focused != null) chips.querySelector(`[data-slug="${focused}"]`)?.focus({ preventScroll: true });
      const lit = chips.querySelector('[aria-pressed="true"]');
      if (lit) chips.scrollLeft = lit.offsetLeft - (chips.clientWidth - lit.offsetWidth) / 2;
      list.replaceChildren(...been.filter((c) => !picked || c.continent.slug === picked).map((c) => {
        const { slug, name } = c.continent, id = `cards-${slug}`;
        const arrow = el('span', { className: 'icon-slot' });
        arrow.innerHTML = icon('chevron-right', 18);
        const heading = el('h2', { className: 'section-title', id }, placesLink(`/${slug}`, { className: 'section-title__link' }, name, arrow));
        const countries = mine.filter((r) => r.continent === c.continent).sort((a, b) => b.visitedRegions - a.visitedRegions || b.cities - a.cities || a.name.localeCompare(b.name));
        return el('section', { 'aria-labelledby': id, dataset: { continent: slug } },
          el('div', { className: 'section-head' }, heading, c.totalCountries ? el('span', { className: 'section-head__note' }, `${c.countries} of ${c.totalCountries}`, el('span', { className: 'visually-hidden', text: ' countries' })) : null),
          el('ul', { className: picked ? 'card-grid' : 'carousel' }, ...countries.map((r) => card(r, shades, flags, waiting))));
      }));
      seen = new IntersectionObserver((entries) => {
        for (const { isIntersecting, target } of entries) if (isIntersecting) { seen.unobserve(target); waiting.get(target)(); }
      }, { root: root.closest('.view'), rootMargin: '200px' });
      for (const map of waiting.keys()) seen.observe(map);
    },
  };
}
