// Places the tooltip and scrolls cells inside the heatmap's scrollport. All rectangles are the canvas-local
// ones `cellRect()` returns; `bands` is the size of the frozen label bands, 0 where an axis is not frozen.
interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
interface Bands { readonly inline: number; readonly block: number }

/**
 * Keeps the keyboard-focused cell inside the `stickyLabels` scrollport, clear of the frozen
 * bands' own boxes.
 *
 * Without this the feature is an accessibility regression: the default (unset `accessibleCells`)
 * roving stop is the canvas itself, its focus ring is painted into the canvas bitmap rather than
 * carried by a focusable element the browser would scroll to, and `onMatrixKeyDown()` calls
 * `preventDefault()` on every arrow — so the browser's own scrolling never happens either, and
 * arrowing far enough leaves the focus indicator off-screen with no keyboard way to reveal it.
 * A minimal scroll (never re-centering a cell that is already fully visible) keeps the scroll
 * position stable while arrowing around inside the visible window.
 */
export function scrollRectIntoView(port: HTMLElement, rect: Rect, bands: Bands): void {
  // Pull towards the end first, then towards the start: a cell taller or wider than the
  // band-free window then lands with its start corner visible rather than under a frozen band.
  const left = Math.min(
    Math.max(port.scrollLeft, rect.x + rect.w - port.clientWidth),
    rect.x - bands.inline
  );
  const top = Math.min(
    Math.max(port.scrollTop, rect.y + rect.h - port.clientHeight),
    rect.y - bands.block
  );
  if (left !== port.scrollLeft) port.scrollLeft = left;
  if (top !== port.scrollTop) port.scrollTop = top;
}

/**
 * Inline `style` for `[part="tooltip"]` — centered on the given cell — plus whether it had to be
 * flipped below that cell.
 *
 * Coordinates are the canvas-local ones `cellRect()` returns. With no `stickyLabels` scrollport
 * the tooltip is a `[part="base"]` child sharing the canvas origin, and is kept inside the base's
 * box the same way as below, so an ancestor's `overflow: hidden` or the page edge never cuts off
 * an edge cell's tooltip. With a scrollport, the tooltip renders *inside* it, which is what keeps it pinned to the cell it describes through a
 * scroll — and there `overflow: auto` clips whatever leaves the scrollport, while an opaque
 * frozen band hides whatever is drawn under it. So the placement is additionally kept inside the
 * band-free part of the visible window: still centered on the cell but clamped to that window,
 * and flipped to below the cell when there is no room above it and there is room below. Flipping
 * is conditional on both, deliberately: an unconditional flip at the block end would push the
 * tooltip past the content box and grow the scrollable area under the pointer.
 */
export function heatmapTooltipAnchor(
  rect: Rect,
  port: HTMLElement | null,
  base: HTMLElement | null | undefined,
  size: { readonly inline: number; readonly block: number },
  bands: Bands,
): { style: Record<string, string>; below: boolean } {
  const center = rect.x + rect.w / 2;
  const frame = port ?? base;
  if (!frame)
    return {
      style: { left: `${center}px`, top: `${rect.y}px` },
      below: false,
    };
  const { inline, block } = size;
  const scrollLeft = port?.scrollLeft ?? 0;
  const scrollTop = port?.scrollTop ?? 0;
  const windowStart =
    scrollLeft + (port ? bands.inline : 0);
  const windowEnd = scrollLeft + frame.clientWidth;
  const windowTop =
    scrollTop + (port ? bands.block : 0);
  const windowBottom = scrollTop + frame.clientHeight;
  const below =
    rect.y - block < windowTop && rect.y + rect.h + block <= windowBottom;
  // Math.max last, so a tooltip wider than the band-free window keeps its start edge visible
  // instead of its end edge -- text is read from the start.
  const clamped = Math.max(
    windowStart + inline / 2,
    Math.min(center, windowEnd - inline / 2)
  );
  return {
    style: {
      left: `${clamped}px`,
      top: `${below ? rect.y + rect.h : rect.y}px`,
    },
    below,
  };
}
