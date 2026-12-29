const IDENTITY = { x: 1, y: 1 } as const;

function positive(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * The accumulated ancestor transform scale (`transform: scale()`, CSS `zoom`) of an element:
 * its visual (`getBoundingClientRect`) size over its layout (`offset*`) size. Returns 1 for
 * unscaled, unlaid-out, non-HTML or disconnected elements, and for an axis without extent: a host
 * that has a width but no content yet still reports its horizontal scale. A caller measuring
 * positions against the same box can pass that rectangle to avoid a second layout read.
 */
export function layoutScale(el: Element, bounds?: DOMRectReadOnly): { x: number; y: number } {
  try {
    const layout = el as Partial<HTMLElement>;
    const width = layout.offsetWidth ?? 0;
    const height = layout.offsetHeight ?? 0;
    if (!el.isConnected || (width <= 0 && height <= 0)) return { ...IDENTITY };
    const rect = bounds ?? el.getBoundingClientRect();
    return {
      x: width > 0 ? positive(rect.width / width) : 1,
      y: height > 0 ? positive(rect.height / height) : 1,
    };
  } catch {
    return { ...IDENTITY };
  }
}

/** Converts a visual rect (viewport px) to layout px by dividing out `el`'s scale. */
export function toLayoutRect(el: Element, r: DOMRect): DOMRect {
  const { x, y } = layoutScale(el);
  return new DOMRect(r.x / x, r.y / y, r.width / x, r.height / y);
}

/**
 * An element's layout extent along one physical axis, from a single `getBoundingClientRect()`
 * read: the fractional visual size while it agrees with the integer `offsetWidth`/`offsetHeight`
 * layout size to within one pixel, otherwise -- under an ancestor `transform: scale()` or CSS
 * `zoom` -- the layout size. `scale` is the visual-per-layout factor that converts other visual
 * lengths measured in the same subtree (pointer deltas, child rects) back to layout pixels; it is
 * 1 whenever the two sizes agree or either is unusable (unrendered, detached, non-HTML).
 */
export function layoutAxisExtent(
  el: Element, axis: 'width' | 'height', rect: DOMRectReadOnly = el.getBoundingClientRect(),
): { size: number; scale: number } {
  const visual = rect[axis];
  const safeVisual = Number.isFinite(visual) && visual > 0 ? visual : 0;
  const layoutElement = el as Partial<HTMLElement>;
  const layout = (axis === 'width' ? layoutElement.offsetWidth : layoutElement.offsetHeight) ?? 0;
  if (!(layout > 0) || safeVisual === 0 || Math.abs(safeVisual - layout) < 1) {
    return { size: safeVisual, scale: 1 };
  }
  return { size: layout, scale: safeVisual / layout };
}
