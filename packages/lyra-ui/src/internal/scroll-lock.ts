import {
  leaseInlineStyleProperty,
  type InlineStylePropertyLease,
} from './style-property-lease.js';

interface ScrollLockState {
  count: number;
  overflowX: InlineStylePropertyLease;
  overflowY: InlineStylePropertyLease;
  padding?: InlineStylePropertyLease;
}

const states = new WeakMap<Document, ScrollLockState>();

/** Whether `style`'s element hands its own overflow over to the viewport, as containment prevents. */
const propagatesOverflow = (style: CSSStyleDeclaration): boolean =>
  (style.contain || 'none') === 'none' && (style.containerType || 'normal') === 'normal' &&
  (style.contentVisibility || 'visible') === 'visible' && style.display !== 'none' && style.display !== 'contents';

/**
 * The element whose `overflow` the viewport uses. A root left `visible` takes the body's, and a write
 * there spares the browser from recomputing the root with every design token declared on it.
 */
function viewportOverflowElement(doc: Document, root: HTMLElement, computed: CSSStyleDeclaration | undefined): HTMLElement {
  const body = doc.body as HTMLElement | null;
  const view = doc.defaultView;
  return view && body?.localName === 'body' && computed?.overflowX === 'visible' && computed.overflowY === 'visible' &&
    propagatesOverflow(computed) && propagatesOverflow(view.getComputedStyle(body)) ? body : root;
}

/** Width of the viewport's scrollbar, or `undefined` while a lock already holds the page. Needs a layout. */
export function scrollbarWidthOf(doc: Document): number | undefined {
  const root = doc.documentElement;
  return root && !states.has(doc) ? (doc.defaultView?.innerWidth ?? 0) - root.clientWidth : undefined;
}

/**
 * Ref-counted scroll lock, scoped to a given `Document` (defaults to the
 * caller's own top-level `document`) so it also works for content rendered
 * inside an iframe or any other document the caller explicitly passes.
 * Sets `overflow: hidden` on the body when the root leaves its own overflow `visible` and no scrollbar
 * has to be compensated for, and on the root element otherwise; both lock the viewport.
 * Compensates for the removed scrollbar's width with inline-end padding on
 * the root element, so locking scroll doesn't shift page content
 * horizontally the instant the scrollbar disappears — restored to its prior
 * value once the last outstanding lock releases. A root with a stable
 * `scrollbar-gutter` keeps its gutter, so it gets no padding. Safe when a lock is
 * acquired and released more than once concurrently (e.g. a fast
 * open/close/open sequence).
 */
export function lockScroll(doc: Document = document): () => void {
  return acquireScrollLock(doc);
}

/** {@link lockScroll} for a caller that read {@link scrollbarWidthOf} before its own writes, so the
 *  lock does not force a layout between them. */
export function acquireScrollLock(doc: Document, knownScrollbarWidth?: number): () => void {
  const root = doc.documentElement;
  // An empty document has no root to lock.
  if (!root) return () => undefined;
  let state = states.get(doc);
  if (!state) {
    const view = doc.defaultView;
    const scrollbarWidth = knownScrollbarWidth ?? (view?.innerWidth ?? 0) - root.clientWidth;
    // Read every computed value before the overflow write, which would force a second style pass.
    const computed = view?.getComputedStyle(root);
    // A `scrollbar-gutter: stable` root keeps its gutter reserved under `overflow: hidden`, so
    // there is no removed scrollbar to compensate for; padding would narrow the page instead.
    const stableGutter = computed?.getPropertyValue('scrollbar-gutter').trim().startsWith('stable') === true;
    const compensates = scrollbarWidth > 0 && view && !stableGutter;
    // The computed padding needs a layout, unlike the other values.
    const currentPadding = compensates ? parseFloat(computed?.paddingInlineEnd ?? '') || 0 : 0;
    // Compensation writes to the root anyway, so the lock joins it there.
    const locked = compensates ? root : viewportOverflowElement(doc, root, computed);
    // Lease the two longhands separately: leasing the `overflow` shorthand snapshots '' when only
    // one axis is set inline, so releasing it would wipe the author's single-axis overflow-x/y.
    const overflowX = leaseInlineStyleProperty(locked, 'overflow-x', 'hidden');
    const overflowY = leaseInlineStyleProperty(locked, 'overflow-y', 'hidden');
    let padding: InlineStylePropertyLease | undefined;
    if (compensates) {
      padding = leaseInlineStyleProperty(
        root,
        'padding-inline-end',
        `${currentPadding + scrollbarWidth}px`,
        '',
        () => {
          const externalPadding = parseFloat(view.getComputedStyle(root).paddingInlineEnd) || 0;
          return { value: `${externalPadding + scrollbarWidth}px` };
        },
      );
    }
    state = { count: 0, overflowX, overflowY, padding };
    states.set(doc, state);
  }
  state.count += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const current = states.get(doc);
    if (!current) return;
    current.count -= 1;
    if (current.count > 0) return;
    states.delete(doc);
    current.padding?.release();
    current.overflowX.release();
    current.overflowY.release();
  };
}
