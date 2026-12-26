// Region card: name, country, visited status, visited cities (with remove), and ways to add a
// city here: one-tap buttons for the largest cities and a search within the region (D35).
// Desktop: floating card; phone: a pull-up sheet (sheet.js). Text is always set with textContent.
import { filterPlaces } from './region-model.js';
import { dataUrl } from '../config.js';
import { visitStep } from '../../../shared/visits.ts';
import { continentOf } from '../../../shared/continents.ts';
import { createSheet } from './sheet.js';
import { icon } from './icons.js';

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const button = (cls, text, label) => {
  const b = el('button', cls, text);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  return b;
};

const SVG = 'http://www.w3.org/2000/svg';
/** A stand-in flag for a region without one: its outline on white (D81). `mark` is a path in a 60 x 40 box. */
export function outlineFlag(mark, size = 'md') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', `flag flag--${size} flag--outline`);
  svg.setAttribute('viewBox', '0 0 60 40');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', mark);
  svg.append(path);
  return svg;
}

/**
 * Decorative: the region and country are named in text right next to it.
 * `fallback` makes what to show if the file doesn't load (default: the neutral shape).
 */
export function flagImage(flag, size = 'md', fallback = () => flagImage({ code: null }, size)) {
  if (!flag.code) {
    const ph = el('span', `flag flag--${size} flag--none`);
    ph.setAttribute('aria-hidden', 'true');
    return ph;
  }
  const img = el('img', `flag flag--${size}${flag.fit === 'contain' ? ' flag--contain' : ''}`);
  Object.assign(img, { src: dataUrl(`flags/${flag.code}.svg`), alt: '', decoding: 'async', loading: 'lazy', width: 4, height: 3 });
  img.dataset.flag = flag.code;
  img.addEventListener('error', () => img.replaceWith(fallback()), { once: true });
  return img;
}

export function createRegionCard(root, { onClose, onAdd, onRemove }) {
  root.hidden = true;
  root.setAttribute('aria-labelledby', 'region-card-title');
  let model = null;
  let query = '';
  const sheet = createSheet(root, { size: 'half', onClose });
  const top = el('div', 'card__top');
  const body = el('div', 'card__body');
  body.dataset.sheetScroll = '';
  root.append(top, body);

  function cityButtons(list) {
    const wrap = el('div', 'chips');
    for (const p of list) {
      const b = button('chip', null, `Add ${p.name}`);
      const plus = el('span', 'chip__plus');
      plus.innerHTML = icon('plus', 16);
      b.append(plus, el('span', null, p.name));
      b.addEventListener('click', () => onAdd(p));
      wrap.append(b);
    }
    return wrap;
  }

  function render() {
    // keep the region-search box focused while the card re-renders
    const active = document.activeElement;
    const searchFocused = active?.classList.contains('card__search');
    const caret = searchFocused ? active.selectionStart : null;
    const continent = model.countryIso && continentOf(model.countryIso);
    if (continent) root.dataset.continent = continent.slug; else delete root.dataset.continent;
    body.replaceChildren();

    const header = el('div', 'card__header');
    const titles = el('div', 'card__titles');
    // The country's page. A region named like its country (Monaco, Luxembourg) doesn't repeat the name.
    // An area across several countries has no single page to link to.
    const country = el(model.countryIso ? 'a' : 'span', 'card__country', model.placeLine ?? 'See the whole country');
    if (model.countryIso) { country.href = `/places/${model.countryIso}`; country.dataset.route = ''; }
    const eyebrow = el('p', 'card__eyebrow');
    eyebrow.append(country);
    if (model.isTerritory) eyebrow.append(el('span', 'tag', 'Territory'));
    titles.append(eyebrow);
    const h = el('h2', 'card__title', model.name);
    h.id = 'region-card-title';
    h.tabIndex = -1;
    titles.append(h);
    if (model.localName) titles.append(el('p', 'card__subtitle', model.localName));
    const close = button('icon-button card__close', null, 'Close');
    if (model.flag) header.append(flagImage(model.flag));
    close.innerHTML = icon('close', 18);
    close.addEventListener('click', onClose);
    header.append(titles, close);

    const status = el('p', `card__status${model.visited ? ' is-visited' : ''}`);
    const shade = model.shadeCities === undefined ? model.cities.length : model.shadeCities;
    if (shade != null) {
      status.dataset.step = String(visitStep(shade));   // the swatch matches the map's shade
      status.append(el('span', 'status-dot'));
    }
    status.append(document.createTextNode(model.status));
    top.replaceChildren(header, status);

    if (model.cities.length) {
      const list = el('ul', 'card__cities');
      list.setAttribute('aria-label', `Visited cities in ${model.name}`);
      for (const c of model.cities) {
        const li = el('li', null);
        li.append(el('span', null, c.name));
        const rm = button('icon-button icon-button--small card__remove', null, `Remove ${c.name}`);
        rm.innerHTML = icon('close', 16);
        rm.addEventListener('click', () => onRemove(c));
        li.append(rm);
        list.append(li);
      }
      body.append(list);
    }

    // ---- add a city here ----
    const add = el('section', 'card__add');
    add.setAttribute('aria-label', `Add a city in ${model.name}`);
    add.append(el('h3', 'card__section-title', model.cities.length ? 'Add another city here' : 'Add a city here'));
    if (model.places == null) {
      add.append(el('p', 'card__hint', 'Loading cities…'));
    } else if (!model.places.length) {
      add.append(el('p', 'card__hint', 'No city in our list lies here, so this region doesn’t count towards its country.'));
    } else if (model.searchable === false) {
      add.append(cityButtons(model.quickAdd));
    } else {
      const input = el('input', 'field field--block card__search');
      input.type = 'search';
      input.placeholder = `Search cities in ${model.name}`;
      input.setAttribute('aria-label', `Search cities in ${model.name}`);
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.value = query;
      const results = el('div', 'card__results');
      results.setAttribute('aria-live', 'polite');
      const showResults = () => {
        query = input.value;
        results.replaceChildren();
        if (!query.trim()) { results.append(cityButtons(model.quickAdd)); return; }
        const found = filterPlaces(model.places, query).filter((p) => !model.cities.some((c) => c.cityId === p.cityId));
        if (found.length) results.append(cityButtons(found));
        else results.append(el('p', 'card__hint', `No city called “${query.trim()}” in ${model.name}`));
      };
      input.addEventListener('input', showResults);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && input.value) { e.stopPropagation(); input.value = ''; showResults(); }
        if (e.key === 'Enter') { e.preventDefault(); results.querySelector('.chip')?.click(); }
      });
      add.append(input, results);
      showResults();
      if (searchFocused) { input.focus(); if (caret != null) input.setSelectionRange(caret, caret); }
    }
    if (model.note) add.append(el('p', 'card__hint', model.note));
    body.append(add);
  }

  return {
    show(m, { focus = false } = {}) {
      const other = m.id !== model?.id;
      if (other) query = '';
      model = m;
      render();
      if (other) body.scrollTop = root.scrollTop = 0;
      sheet.show();
      if (focus) root.querySelector('#region-card-title')?.focus();
    },
    update(m) { if (!root.hidden && m.id === model?.id) { model = m; render(); } },
    hide() { sheet.hide(); model = null; query = ''; },     // its content stays while the sheet slides away
    get open() { return !root.hidden; },
    get regionId() { return root.hidden ? null : model?.id; },
  };
}
