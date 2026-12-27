const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ']);

function pressesScrollbar(event: MouseEvent): boolean {
  const target = event.composedPath()[0];
  if (!(target as Element | undefined)?.getBoundingClientRect || event.button > 1) return false;
  if (event.button === 1) return true; // the middle button starts scrolling in some browsers
  // Inline content has no client size. Offsets count from the padding edge, so a scrollbar on the left has negative ones.
  const { clientWidth, clientHeight } = target as Element;
  const { offsetX, offsetY } = event;
  if (clientWidth === 0) return false;
  return offsetX < 0 || offsetY < 0 || offsetX >= clientWidth || offsetY >= clientHeight;
}

/** Runs `note` for every input with which a reader can scroll `host`: wheel, touch, keys, scrollbar. */
export function onScrollInput(host: HTMLElement, note: () => void): void {
  const options = { capture: true, passive: true };
  for (const type of ['wheel', 'touchmove']) host.addEventListener(type, note, options);
  host.addEventListener('keydown', (event) => { if (SCROLL_KEYS.has(event.key)) note(); }, options);
  host.addEventListener('pointerdown', (event) => { if (pressesScrollbar(event)) note(); }, options);
}
