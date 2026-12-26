// The phone's one kind of pull-up sheet (D99): region card, search, map options, a region on a country page.
// It opens at half or full height, or as tall as its content ("auto"). Drag it, tap the handle, or press
// Escape. The look is in mobile.css; on wider screens this does nothing but keep the open state.
import { icon } from './icons.js';
import { PHONE } from './screen.js';

const SLOP = 7;             // px a finger moves before it is a drag, not a tap
const FLICK = 0.45;         // px per ms: a quick flick decides, whatever the distance
const CLOSE_AUTO = 90;      // px: how far down closes a sheet that has only one height
const FAR = 0.3;            // share of the half height: how far down closes the others

const open = new Set();      // in the order they opened: Escape closes the last one
const announce = () => document.body.classList.toggle('has-sheet', open.size > 0);

/**
 * @param {HTMLElement} root  gets the class .bottom-sheet; the parts marked data-sheet-scroll scroll inside it
 * @param {{ size?: 'auto'|'half'|'full', behind?: HTMLElement[], onClose?: () => void }} options
 *   size: the height it opens at. Only a sheet that opens at half can change between half and full.
 *   behind: elements that can't be used while it is open (for a sheet that takes over the page).
 *   onClose: asked for by the user (drag, Escape, tap beside it). The owner then calls hide().
 */
export function createSheet(root, { size = 'auto', behind = [], onClose = () => {} } = {}) {
  const resizes = size === 'half';
  root.classList.add('bottom-sheet');
  root.dataset.size = size;
  const handle = document.createElement(resizes ? 'button' : 'span');
  handle.className = 'bottom-sheet__handle';
  if (resizes) { handle.type = 'button'; handle.addEventListener('click', () => setSize(root.dataset.size === 'full' ? 'half' : 'full')); }
  root.prepend(handle);
  let before = null;        // what had the keyboard when it opened
  const waiting = new Map(); // elements behind it, and whether they were already out of use

  function setSize(next) {
    root.dataset.size = next;
    if (resizes) handle.setAttribute('aria-label', next === 'full' ? 'Make smaller' : 'Make larger');
  }
  setSize(size);
  /** Height of a size, whatever the current one (tokens.css). */
  function heightOf(name) {
    const now = root.dataset.size;
    root.dataset.size = name;
    const h = parseFloat(getComputedStyle(root).height);
    root.dataset.size = now;
    return h;
  }

  // ---------- drag ----------
  let drag = null;
  let suppressClick = false;
  root.addEventListener('pointerdown', (e) => {
    suppressClick = false;
    if (!PHONE.matches || drag || !e.isPrimary || (e.target === document.activeElement && e.target.matches('input'))) return;
    // Text that scrolls is scrolled; at half height nothing scrolls yet, so the whole sheet can be pulled up.
    const scrolls = e.target.closest('[data-sheet-scroll]');
    if (scrolls && (e.pointerType === 'mouse' || root.dataset.size !== 'half')) return;
    drag = { id: e.pointerId, y: e.clientY, at: performance.now(), height: root.offsetHeight, on: false };
  });
  // On the document: a quick finger leaves the sheet before the sheet has followed.
  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dy) < SLOP) return;
      drag.on = true;
      root.classList.add('is-dragging');       // first: it stops the animation, so the heights below are the final ones
      if (resizes) { drag.half = heightOf('half'); drag.full = heightOf('full'); }
    }
    if (!resizes) { root.style.transform = `translateY(${Math.max(dy, dy * 0.15)}px)`; return; }   // upwards it only gives a little
    const height = drag.height - dy;
    root.style.height = `${Math.min(drag.full, Math.max(drag.half, height))}px`;
    root.style.transform = height < drag.half ? `translateY(${drag.half - height}px)` : '';
  });
  function end(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { on, y, at, height, half, full } = drag, dy = e.clientY - y, speed = dy / Math.max(1, performance.now() - at);
    drag = null;
    if (!on) return;
    suppressClick = true;                       // the finger that dragged doesn't also press a button
    setTimeout(() => { suppressClick = false; }, 60);
    root.classList.remove('is-dragging');
    root.style.height = root.style.transform = '';
    if (e.type === 'pointercancel') return;
    if (!resizes) { if (dy > CLOSE_AUTO || speed > FLICK) onClose(); return; }
    const left = height - dy;
    if (left < half * (1 - FAR) || (root.dataset.size === 'half' && speed > FLICK && dy > 0)) onClose();
    else setSize(speed < -FLICK ? 'full' : speed > FLICK ? 'half' : left > (half + full) / 2 ? 'full' : 'half');
  }
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  root.addEventListener('click', (e) => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; } }, true);
  // A mouse wheel, or the keyboard moving into the text, asks for more room too.
  root.addEventListener('wheel', (e) => { if (PHONE.matches && root.dataset.size === 'half' && e.deltaY > 0) setSize('full'); }, { passive: true });
  root.addEventListener('focusin', (e) => {
    if (PHONE.matches && root.dataset.size === 'half' && e.target.closest('[data-sheet-scroll]') && e.target.matches(':focus-visible')) setSize('full');
  });

  function onKey(e) {
    if (e.key === 'Escape' && !e.defaultPrevented && PHONE.matches && [...open].at(-1) === root) { e.preventDefault(); onClose(); }
  }

  return {
    get isOpen() { return open.has(root); },
    /** @param {{ focus?: HTMLElement|null }} [options] what gets the keyboard; nothing moves without it */
    show({ focus = null } = {}) {
      if (!open.has(root)) {
        before = document.activeElement;
        setSize(size);
        open.add(root);
        announce();
        root.hidden = false;
        document.addEventListener('keydown', onKey);
        for (const node of behind) { waiting.set(node, node.inert); node.inert = true; }
      }
      focus?.focus({ preventScroll: true });
    },
    hide({ restoreFocus = true } = {}) {
      if (!open.delete(root)) return;
      announce();
      const had = root.contains(document.activeElement);
      root.hidden = true;
      document.removeEventListener('keydown', onKey);
      for (const [node, inert] of waiting) node.inert = inert;
      waiting.clear();
      if (had && restoreFocus && before?.isConnected) before.focus({ preventScroll: true });
      before = null;
    },
  };
}

/** The round close button every sheet has at its top right. */
export function closeButton(onClick, label = 'Close') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'round-button bottom-sheet__close';
  b.setAttribute('aria-label', label);
  b.innerHTML = icon('close');
  b.addEventListener('click', onClick);
  return b;
}
