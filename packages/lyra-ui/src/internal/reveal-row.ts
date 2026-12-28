import {
  boundingRectOf,
  clientHeightOf,
  clientLeftOf,
  clientTopOf,
  clientWidthOf,
  namespaceOf,
  offsetHeightOf,
  offsetWidthOf,
  ownerDocumentOf,
  parentElementOf,
  parentNodeOf,
  scrollLeftOf,
  scrollTopOf,
} from './safe-dom-read.js';

/** Scrolls only `container` so the band `[top, top + height)` is visible below a sticky `inset`. */
export function revealRange(container: HTMLElement, top: number, height: number, inset = 0): void {
  const bottom = top + height;
  if (top < container.scrollTop + inset || height > container.clientHeight - inset) container.scrollTop = top - inset;
  else if (bottom > container.scrollTop + container.clientHeight) container.scrollTop = bottom - container.clientHeight;
}

/** Reveals `row` by scrolling only `container`, never a page ancestor or focus. Offset geometry
 *  shares `scrollTop`'s local units (including under CSS zoom), so `container` must be a containing
 *  block for `row`. */
export function revealRow(container: HTMLElement, row: HTMLElement, inset = 0): void {
  if (container.clientHeight === 0) return;
  let top = 0;
  let node: HTMLElement | null = row;
  while (node && node !== container) {
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  if (node === container) revealRange(container, top, row.offsetHeight, inset);
}

/** Alignment of a revealed target inside its scrollport. */
export type RevealAlignment = 'nearest' | 'center';

/** Explicit scroll containers for `revealInOwnScroller`, bypassing ancestor `getComputedStyle` walks. */
export interface KnownScrollers {
  readonly horizontal?: HTMLElement | null;
  readonly vertical?: HTMLElement | null;
}

/** Viewport constraint probe for viewers that virtualize whenever their block extent is bounded. */
export interface BoundedViewport {
  readonly bounded: boolean;
  readonly hostHeightBounded: boolean;
  readonly hostMaxBounded: boolean;
  readonly scroller: Element | undefined;
}

export const scrolls = (overflow: string): boolean => overflow === 'auto' || overflow === 'scroll';
const AUTO_BLOCK_SIZE_RE = /^(?:auto|min-content|max-content|fit-content|initial|inherit|unset|revert)$/i;
const MAX_SCROLLER_ANCESTOR_DEPTH = 16;

interface OwnedScrollers {
  readonly horizontal: HTMLElement | null;
  readonly vertical: HTMLElement | null;
}

function positiveScale(visual: number, layout: number): number {
  if (layout <= 0) return 1;
  const ratio = visual / layout;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/** Measures whether an empty host already has a non-zero content block size from external CSS or
 *  flex/grid allocation before its shadow tree mounts. Call once before first render. */
export function hasExternalHostBlockSize(host: HTMLElement): boolean {
  if (!host.isConnected) return false;
  const inlineSize = (host.style.height || host.style.blockSize).trim();
  if (inlineSize) return false;
  const clientHeight = host.clientHeight;
  if (clientHeight <= 0) return false;
  const style = host.ownerDocument.defaultView!.getComputedStyle(host);
  const padY = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
  return clientHeight - padY > 1;
}

/** Detects whether a viewer's block extent is bounded by its `max-height` property, a CSS custom
 *  property, an explicit `[part="base"]` or host block constraint, or an overflowing ancestor
 *  scroll container, returning the scroll element `<lr-virtual-list>` should track. */
export function detectBoundedViewport(
  host: HTMLElement,
  base: HTMLElement | null,
  hasMaxHeightProp: boolean,
  maxHeightCssVar: string,
  hostHadExternalBlockSize = false,
): BoundedViewport {
  if (hasMaxHeightProp) {
    return { bounded: true, hostHeightBounded: false, hostMaxBounded: false, scroller: base ?? undefined };
  }
  const doc = host.ownerDocument;
  const view = doc?.defaultView;
  if (!host.isConnected || !view) {
    return { bounded: false, hostHeightBounded: false, hostMaxBounded: false, scroller: undefined };
  }
  const hostStyle = view.getComputedStyle(host);
  const cssVar = hostStyle.getPropertyValue(maxHeightCssVar).trim();
  if (cssVar && cssVar !== 'none') {
    return { bounded: true, hostHeightBounded: false, hostMaxBounded: false, scroller: base ?? undefined };
  }
  if (
    base &&
    !base.classList.contains('host-height-bounded') &&
    !base.classList.contains('host-max-bounded')
  ) {
    const baseMax = view.getComputedStyle(base).maxBlockSize;
    if (baseMax && baseMax !== 'none') {
      return { bounded: true, hostHeightBounded: false, hostMaxBounded: false, scroller: base };
    }
  }
  const inlineSize = (host.style.height || host.style.blockSize).trim();
  const hasExplicitHeight = Boolean(inlineSize && !AUTO_BLOCK_SIZE_RE.test(inlineSize)) || hostHadExternalBlockSize;
  const hasHostMax = Boolean(hostStyle.maxBlockSize && hostStyle.maxBlockSize !== 'none');
  if (hasExplicitHeight || hasHostMax) {
    if (scrolls(hostStyle.overflowY)) {
      return { bounded: true, hostHeightBounded: false, hostMaxBounded: false, scroller: host };
    }
    return {
      bounded: true,
      hostHeightBounded: hasExplicitHeight,
      hostMaxBounded: !hasExplicitHeight && hasHostMax,
      scroller: base ?? undefined,
    };
  }
  let parent = parentElementOf(host);
  for (let depth = 0; depth < MAX_SCROLLER_ANCESTOR_DEPTH && parent && parent !== doc.body && parent !== doc.documentElement; depth += 1) {
    if (scrolls(view.getComputedStyle(parent).overflowY)) {
      return { bounded: true, hostHeightBounded: false, hostMaxBounded: false, scroller: parent };
    }
    parent = parentElementOf(parent);
  }
  return { bounded: false, hostHeightBounded: false, hostMaxBounded: false, scroller: undefined };
}

/** Finds the nearest horizontal and vertical scrolling ancestors of `target` inside its own tree
 *  (never across a shadow boundary) in a single walk. */
function ownedScrollers(target: Element): OwnedScrollers {
  let horizontal: HTMLElement | null = null;
  let vertical: HTMLElement | null = null;
  let node: Node | null = parentNodeOf(target);
  while (node && node.nodeType === 1 && (!horizontal || !vertical)) {
    const element = node as HTMLElement;
    const overflowsX = !horizontal && element.scrollWidth > element.clientWidth;
    const overflowsY = !vertical && element.scrollHeight > element.clientHeight;
    if (overflowsX || overflowsY) {
      // The element's own window: a row inside an iframe or another realm resolves its styles there.
      const style = element.ownerDocument.defaultView!.getComputedStyle(element);
      if (overflowsX && scrolls(style.overflowX)) horizontal = element;
      if (overflowsY && scrolls(style.overflowY)) vertical = element;
    }
    node = parentNodeOf(element);
  }
  return { horizontal, vertical };
}

function resolveKnownScrollers(
  target: Element,
  knownScroller: HTMLElement | KnownScrollers | null | undefined,
): OwnedScrollers | null {
  if (!knownScroller) return null;
  if ('nodeType' in knownScroller) {
    if (!knownScroller.contains(target)) return null;
    return {
      horizontal: knownScroller.scrollWidth > knownScroller.clientWidth ? knownScroller : null,
      vertical: knownScroller.scrollHeight > knownScroller.clientHeight ? knownScroller : null,
    };
  }
  const h = knownScroller.horizontal && knownScroller.horizontal.contains(target)
    ? knownScroller.horizontal
    : null;
  const v = knownScroller.vertical && knownScroller.vertical.contains(target)
    ? knownScroller.vertical
    : null;
  if (!h && !v) return null;
  return {
    horizontal: h && h.scrollWidth > h.clientWidth ? h : null,
    vertical: v && v.scrollHeight > v.clientHeight ? v : null,
  };
}

/** Scroll offset that brings `[start, start + size)` (layout pixels from the scrollport's start
 *  edge) into a `view`-long scrollport currently at `current`. */
function axisOffset(start: number, size: number, view: number, current: number, align: RevealAlignment): number {
  if (align === 'center') return current + start + size / 2 - view / 2;
  if (start < 0 || size > view) return current + start;
  if (start + size > view) return current + start + size - view;
  return current;
}

/** Scroll offsets that bring `rect` (viewport coordinates) into `scroller`, which may be the page's
 *  own scroller: its scrollport is the viewport, not its box. */
export function revealOffsets(
  scroller: HTMLElement, rect: DOMRect, align: RevealAlignment, startsOnRight = false,
): { left: number; top: number } {
  const page = scroller === ownerDocumentOf(scroller)!.scrollingElement;
  const box = boundingRectOf(scroller);
  // Only an HTML element has a layout size to compare with; SVG content counts as unscaled.
  const scaled = !page && namespaceOf(scroller) === 'http://www.w3.org/1999/xhtml';
  const scaleX = scaled ? positiveScale(box.width, offsetWidthOf(scroller)) : 1;
  const scaleY = scaled ? positiveScale(box.height, offsetHeightOf(scroller)) : 1;
  const startX = page ? rect.left : (rect.left - box.left) / scaleX - clientLeftOf(scroller);
  const startY = page ? rect.top : (rect.top - box.top) / scaleY - clientTopOf(scroller);
  const width = rect.width / scaleX;
  const viewWidth = clientWidthOf(scroller);
  return {
    left: startsOnRight && align === 'nearest' && width > viewWidth
      ? scrollLeftOf(scroller) + startX + width - viewWidth
      : axisOffset(startX, width, viewWidth, scrollLeftOf(scroller), align),
    top: axisOffset(startY, rect.height / scaleY, clientHeightOf(scroller), scrollTopOf(scroller), align),
  };
}

/**
 * Reveals `target` by scrolling only the scrollport(s) its component owns: the nearest horizontal
 * and vertical scrolling ancestors inside the same tree. A page or outer scroller never moves.
 * Geometry is measured in visual pixels and divided by each scrollport's own scale, so an ancestor
 * transform or zoom does not skew the offset. With no owned scrollport (an uncapped viewer), it
 * falls back to a `nearest` `scrollIntoView`, which leaves an already visible target in place.
 * When `knownScroller` (either a single element or separate `{ horizontal, vertical }` scrollers)
 * is supplied and contains `target`, it is inspected directly, avoiding the `getComputedStyle()`
 * ancestor walk.
 */
export function revealInOwnScroller(
  target: Element,
  align: RevealAlignment = 'nearest',
  behavior: ScrollBehavior = 'auto',
  knownScroller?: HTMLElement | KnownScrollers | null,
): void {
  const { horizontal, vertical } = resolveKnownScrollers(target, knownScroller) ?? ownedScrollers(target);
  if (!horizontal && !vertical) {
    target.scrollIntoView?.({ behavior, block: 'nearest', inline: 'nearest' });
    return;
  }
  const rect = target.getBoundingClientRect();
  if (horizontal && horizontal === vertical) {
    const { left, top } = revealOffsets(horizontal, rect, align);
    if (left !== horizontal.scrollLeft || top !== horizontal.scrollTop) horizontal.scrollTo({ left, top, behavior });
    return;
  }
  if (horizontal) {
    const { left } = revealOffsets(horizontal, rect, align);
    if (left !== horizontal.scrollLeft) horizontal.scrollTo({ left, behavior });
  }
  if (vertical) {
    const { top } = revealOffsets(vertical, rect, align);
    if (top !== vertical.scrollTop) vertical.scrollTo({ top, behavior });
  }
}

/**
 * Reveals `target` inside known horizontal/vertical scroll containers by writing `scrollLeft` and
 * `scrollTop` directly with zero `getComputedStyle()` ancestor walks and no outer-scroller movement.
 */
export function revealInKnownScrollers(
  target: Element,
  knownScroller: HTMLElement | KnownScrollers | null | undefined,
  align: RevealAlignment = 'nearest',
): void {
  const resolved = resolveKnownScrollers(target, knownScroller);
  if (!resolved) return;
  const { horizontal, vertical } = resolved;
  if (!horizontal && !vertical) return;
  const rect = target.getBoundingClientRect();
  if (horizontal) {
    const { left } = revealOffsets(horizontal, rect, align);
    if (left !== horizontal.scrollLeft) horizontal.scrollLeft = left;
  }
  if (vertical) {
    const { top } = revealOffsets(vertical, rect, align);
    if (top !== vertical.scrollTop) vertical.scrollTop = top;
  }
}
