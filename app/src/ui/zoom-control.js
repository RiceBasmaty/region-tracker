// Zoom in / zoom out: a stack of 38px glass buttons at the top right of the map (Utmark map screen).
// Replaces MapLibre's own control so it uses our icons and tokens.
import { icon } from './icons.js';

export class ZoomControl {
  onAdd(map) {
    this.map = map;
    const c = this.container = document.createElement('div');
    c.className = 'maplibregl-ctrl map-buttons glass';
    c.setAttribute('role', 'group');
    c.setAttribute('aria-label', 'Zoom');
    const button = (name, label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'map-button';
      b.setAttribute('aria-label', label);
      b.title = label;
      b.innerHTML = icon(name);
      b.addEventListener('click', fn);
      return b;
    };
    const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.zoomIn = button('plus', 'Zoom in', () => map.zoomIn({ animate: !reduced() }));
    this.zoomOut = button('minus', 'Zoom out', () => map.zoomOut({ animate: !reduced() }));
    c.append(this.zoomIn, this.zoomOut);
    this.update = () => {
      this.zoomIn.disabled = map.getZoom() >= map.getMaxZoom();
      this.zoomOut.disabled = map.getZoom() <= map.getMinZoom();
    };
    map.on('zoom', this.update);
    this.update();
    return c;
  }
  onRemove() { this.map.off('zoom', this.update); this.container.remove(); }
}
