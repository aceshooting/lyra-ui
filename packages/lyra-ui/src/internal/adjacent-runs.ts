/** Where one item sits inside a visually joined run of adjacent controls. */
export type AdjacentRunPosition = 'standalone' | 'start' | 'middle' | 'end';

/** Options for {@link measureAdjacentRuns}. */
export interface AdjacentRunOptions {
  /** The inline direction the items flow in, normally the owner's computed `direction`. */
  readonly direction: 'ltr' | 'rtl';
  /**
   * Whether the item at `index` may take part in a run at all. An item that is not joinable never
   * joins its predecessor and never lets its successor join it.
   */
  readonly joinable: (item: Element, index: number) => boolean;
}

/**
 * Whether two items render edge to edge on the same line. A new flex line is not a continuation
 * even when its inline edges happen to align. The tolerance absorbs sub-pixel zoom and engine
 * rounding plus the one collapsed border a joined item already carries on a later measurement.
 * An item with no box (hidden, `display: none`) is never adjacent to anything.
 */
function rectsAreActuallyAdjacent(firstRect: DOMRect, secondRect: DOMRect, direction: 'ltr' | 'rtl'): boolean {
  if (firstRect.width <= 0 || firstRect.height <= 0 || secondRect.width <= 0 || secondRect.height <= 0) {
    return false;
  }
  const sameRow = Math.abs(firstRect.top - secondRect.top) <= 1 &&
    Math.abs(firstRect.bottom - secondRect.bottom) <= 1;
  if (!sameRow) return false;
  const gap = direction === 'rtl'
    ? firstRect.left - secondRect.right
    : secondRect.left - firstRect.right;
  return gap >= -2 && gap <= 1;
}

/**
 * Measures which of `items` (in DOM order) render as one visually joined run, from their rendered
 * rects alone. Pure: it reads geometry and writes nothing, so the caller owns scheduling (a
 * ResizeObserver plus one animation frame) and projecting each position onto its item.
 *
 * Adjacency is measured rather than inferred from sibling order, so a separated, wrapped, hidden or
 * vertically stacked item keeps all four corners instead of guessing.
 */
export function measureAdjacentRuns(
  items: readonly Element[],
  options: AdjacentRunOptions,
): AdjacentRunPosition[] {
  const { direction, joinable } = options;
  const eligible = items.map((item, index) => joinable(item, index));
  const rects = items.map((item, index) => (eligible[index] ? item.getBoundingClientRect() : null));
  const joinsPrevious = items.map(() => false);
  for (let index = 1; index < items.length; index += 1) {
    const prev = rects[index - 1];
    const next = rects[index];
    joinsPrevious[index] = prev !== null && next !== null &&
      rectsAreActuallyAdjacent(prev!, next!, direction);
  }
  return items.map((_, index) => {
    const joinsBefore = joinsPrevious[index] ?? false;
    const joinsAfter = joinsPrevious[index + 1] ?? false;
    return joinsBefore
      ? joinsAfter ? 'middle' : 'end'
      : joinsAfter ? 'start' : 'standalone';
  });
}

/**
 * Owns the scheduling half of run projection: one ResizeObserver over the host and its items,
 * re-armed only when the item set changes, and one animation frame per burst of triggers.
 */
export class AdjacentRunScheduler {
  private observer?: ResizeObserver;
  private observerOwner?: Window;
  private frame?: number;
  private frameOwner?: Window;
  private observed: readonly Element[] = [];

  constructor(private readonly host: Element, private readonly measure: () => void) {}

  schedule(): void {
    const ownerWindow = this.host.ownerDocument?.defaultView;
    if (!ownerWindow || !this.host.isConnected || this.frame !== undefined) return;
    this.frameOwner = ownerWindow;
    this.frame = ownerWindow.requestAnimationFrame(() => {
      this.frame = undefined;
      this.frameOwner = undefined;
      if (this.host.isConnected && this.host.ownerDocument?.defaultView === ownerWindow) this.measure();
    });
  }

  /** A fresh observer reports every target once, so an unchanged item list keeps the old one. */
  observe(items: readonly Element[]): void {
    const ownerWindow = this.host.ownerDocument?.defaultView;
    const ResizeObserverCtor = ownerWindow?.ResizeObserver;
    if (!ownerWindow || !ResizeObserverCtor || !this.host.isConnected) return;
    if (
      this.observer &&
      this.observerOwner === ownerWindow &&
      items.length === this.observed.length &&
      items.every((item, index) => this.observed[index] === item)
    ) {
      return;
    }
    this.observed = [...items];
    this.observer?.disconnect();
    const observer = new ResizeObserverCtor(() => {
      if (this.observer === observer) this.schedule();
    });
    this.observer = observer;
    this.observerOwner = ownerWindow;
    observer.observe(this.host);
    for (const item of items) observer.observe(item);
  }

  /** Cancels any previous-realm frame and observer, then re-observes in the new document when connected. */
  adopted(): void {
    const items = this.observed;
    const hadObserver = this.observer !== undefined;
    const hadFrame = this.frame !== undefined;
    this.dispose();
    if (!this.host.isConnected) return;
    if (hadObserver) this.observe(items);
    if (hadObserver || hadFrame) this.schedule();
  }

  dispose(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.observerOwner = undefined;
    this.observed = [];
    if (this.frame !== undefined) this.frameOwner?.cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.frameOwner = undefined;
  }
}
