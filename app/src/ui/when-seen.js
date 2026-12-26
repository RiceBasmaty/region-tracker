// Drawings that load when you get near them, so a page with a hundred of them shows its numbers at once.

/** `scroller` is the element that scrolls the page. Call `reset` before drawing the page anew. */
export function createWhenSeen(scroller) {
  let observer = null;
  const waiting = new Map();
  function reset() {
    observer?.disconnect();
    waiting.clear();
    observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        waiting.get(target)?.();
        waiting.delete(target);
      }
    }, { root: scroller, rootMargin: '300px' });
  }
  reset();
  return {
    reset,
    /** Loads a file and draws with it once `node` is about to be on screen. If that fails, the text around it still stands. */
    add(node, load, draw) {
      waiting.set(node, () => load().then((data) => { if (node.isConnected) draw(data); }).catch((err) => console.warn('[drawing]', err)));
      observer.observe(node);
    },
  };
}
