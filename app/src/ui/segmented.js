// A small set of mutually exclusive buttons ("System | Light | Dark").
// Same look as the Map | Globe switch; each button says whether it's pressed.
export function createSegmented(root, { label, options, value, onChange }) {
  root.classList.add('segmented', 'segmented--flat');   // on screens, not floating over the map
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', label);
  const buttons = options.map(([v, text]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'segmented__option';
    b.textContent = text;
    b.dataset.value = v;
    b.addEventListener('click', () => { if (b.getAttribute('aria-pressed') !== 'true') { set(v); onChange(v); } });
    root.append(b);
    return b;
  });
  function set(v) { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.value === v)); }
  set(value);
  return { set };
}
