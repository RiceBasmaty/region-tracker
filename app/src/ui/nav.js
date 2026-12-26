// The left bar (D72, Utmark AppShell): logo, Map · Places · Stats · Profile on a sliding pill, your totals,
// and "Fold menu" at its foot. It folds to a 76px rail with the "[" key or that row, and the
// choice is remembered on this device. Under 760px the same links become a floating tab bar with a
// round plus beside it (mobile.css, phone.js).
import { fillIcons } from './icons.js';
import { PHONE } from './screen.js';

const KEY = 'utmark:nav';
const root = document.documentElement;

export function createNav(nav) {
  fillIcons(nav);
  const fold = nav.querySelector('.nav__fold');
  const foldLabel = fold.querySelector('.nav__label');
  const pill = nav.querySelector('.nav__pill');
  const tip = nav.querySelector('.nav__tip');
  const totals = nav.querySelector('#nav-totals');

  const folded = () => root.dataset.nav === 'folded';
  function setFolded(on) {
    if (on) root.dataset.nav = 'folded'; else delete root.dataset.nav;
    try { localStorage.setItem(KEY, on ? 'folded' : 'open'); } catch { /* private mode */ }
    sync();
  }
  function sync() {
    const on = folded();
    fold.setAttribute('aria-expanded', String(!on));
    fold.setAttribute('aria-label', on ? 'Open menu' : 'Fold menu');
    foldLabel.textContent = on ? 'Open menu' : 'Fold menu';
    hideTip();
  }
  fold.addEventListener('click', () => setFolded(!folded()));
  addEventListener('keydown', (e) => {
    if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '') || document.activeElement?.isContentEditable) return;
    setFolded(!folded());
  });

  // Folded: a small name tag beside each row, on hover and keyboard focus.
  function showTip(row) {
    if (!folded() || PHONE.matches) return;
    const label = row.getAttribute('aria-label') ?? row.querySelector('.nav__label')?.textContent ?? '';
    const r = row.getBoundingClientRect();
    tip.textContent = label.replace(/, map$/, '');
    tip.style.top = `${r.top + r.height / 2}px`;
    tip.classList.add('is-on');
  }
  function hideTip() { tip.classList.remove('is-on'); }
  for (const row of nav.querySelectorAll('.nav__row')) {
    row.addEventListener('pointerenter', () => showTip(row));
    row.addEventListener('pointerleave', hideTip);
    row.addEventListener('focus', () => showTip(row));
    row.addEventListener('blur', hideTip);
  }

  // The pill slides to the current section.
  function movePill() {
    const current = nav.querySelector('.nav__link[aria-current="page"]');
    pill.hidden = !current;
    if (current) pill.style.setProperty('--pill-y', `${current.offsetTop}px`);
  }

  sync();
  return {
    setSection(name) {
      for (const a of nav.querySelectorAll('.nav__link')) {
        if (a.dataset.section === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      }
      movePill();
    },
    /** Figures at the foot of the bar: [{ value, label }], or null to hide them. */
    setTotals(items) {
      totals.hidden = !items;
      if (!items) return;
      const dl = totals.querySelector('dl');
      dl.replaceChildren(...items.map(({ value, label }) => {
        const div = document.createElement('div');
        div.append(Object.assign(document.createElement('dt'), { textContent: value }),
                   Object.assign(document.createElement('dd'), { textContent: label }));
        return div;
      }));
    },
  };
}
