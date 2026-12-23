import { layoutScale } from './layout-scale.js';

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

const scrolls = (overflow: string): boolean => overflow === 'auto' || overflow === 'scroll';

interface OwnedScrollers {
  readonly horizontal: HTMLElement | null;
  readonly vertical: HTMLElement | null;
}

/** Finds the nearest horizontal and vertical scrolling ancestors of `target` inside its own tree
 *  (never across a shadow boundary) in a single walk. */
function ownedScrollers(target: Element): OwnedScrollers {
  let horizontal: HTMLElement | null = null;
  let vertical: HTMLElement | null = null;
  let node: Node | null = target.parentNode;
  while (node && node.nodeType === 1 && (!horizontal || !vertical)) {
    const element = node as HTMLElement;
    const overflowsX = !horizontal && element.scrollWidth > element.clientWidth;
    const overflowsY = !vertical && element.scrollHeight > element.clientHeight;
    if (overflowsX || overflowsY) {
      // The element's own window: a row inside an iframe or another realm resolves its styles there.
      const style = element.ownerDocument.defaultView?.getComputedStyle(element);
      if (!style) break;
      if (overflowsX && scrolls(style.overflowX)) horizontal = element;
      if (overflowsY && scrolls(style.overflowY)) vertical = element;
    }
    node = element.parentNode;
  }
  return { horizontal, vertical };
}

/** Scroll offset that brings `[start, start + size)` (layout pixels from the scrollport's start
 *  edge) into a `view`-long scrollport currently at `current`. */
function axisOffset(start: number, size: number, view: number, current: number, align: RevealAlignment): number {
  if (align === 'center') return current + start + size / 2 - view / 2;
  if (start < 0 || size > view) return current + start;
  if (start + size > view) return current + start + size - view;
  return current;
}

/**
 * Reveals `target` by scrolling only the scrollport(s) its component owns: the nearest horizontal
 * and vertical scrolling ancestors inside the same tree. A page or outer scroller never moves.
 * Geometry is measured in visual pixels and divided by each scrollport's own scale, so an ancestor
 * transform or zoom does not skew the offset. With no owned scrollport (an uncapped viewer), it
 * falls back to a `nearest` `scrollIntoView`, which leaves an already visible target in place.
 * When `knownScroller` is supplied and contains `target`, it is inspected directly, avoiding the
 * `getComputedStyle()` ancestor walk.
 */
export function revealInOwnScroller(
  target: Element,
  align: RevealAlignment = 'nearest',
  behavior: ScrollBehavior = 'auto',
  knownScroller?: HTMLElement | null,
): void {
  const { horizontal, vertical } = knownScroller && knownScroller.contains(target)
    ? {
        horizontal: knownScroller.scrollWidth > knownScroller.clientWidth ? knownScroller : null,
        vertical: knownScroller.scrollHeight > knownScroller.clientHeight ? knownScroller : null,
      }
    : ownedScrollers(target);
  if (!horizontal && !vertical) {
    target.scrollIntoView?.({ behavior, block: 'nearest', inline: 'nearest' });
    return;
  }
  const rect = target.getBoundingClientRect();
  if (horizontal && horizontal === vertical) {
    const box = horizontal.getBoundingClientRect();
    const { x: scaleX, y: scaleY } = layoutScale(horizontal);
    const left = axisOffset((rect.left - box.left) / scaleX - horizontal.clientLeft, rect.width / scaleX,
      horizontal.clientWidth, horizontal.scrollLeft, align);
    const top = axisOffset((rect.top - box.top) / scaleY - horizontal.clientTop, rect.height / scaleY,
      horizontal.clientHeight, horizontal.scrollTop, align);
    if (left !== horizontal.scrollLeft || top !== horizontal.scrollTop) horizontal.scrollTo({ left, top, behavior });
    return;
  }
  if (horizontal) {
    const box = horizontal.getBoundingClientRect();
    const { x: scaleX } = layoutScale(horizontal);
    const left = axisOffset((rect.left - box.left) / scaleX - horizontal.clientLeft, rect.width / scaleX,
      horizontal.clientWidth, horizontal.scrollLeft, align);
    if (left !== horizontal.scrollLeft) horizontal.scrollTo({ left, behavior });
  }
  if (vertical) {
    const box = vertical.getBoundingClientRect();
    const { y: scaleY } = layoutScale(vertical);
    const top = axisOffset((rect.top - box.top) / scaleY - vertical.clientTop, rect.height / scaleY,
      vertical.clientHeight, vertical.scrollTop, align);
    if (top !== vertical.scrollTop) vertical.scrollTo({ top, behavior });
  }
}
