import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { isRtl } from './rtl.js';

/** Attribute this controller toggles on the tracked element whenever it overflows at all (in
 *  either logical direction). Lives in the component's own shadow root (never on the host), so it
 *  is an internal styling hook, not consumer-visible DOM. Kept alongside the normalized
 *  `SCROLL_START_ATTRIBUTE`/`SCROLL_END_ATTRIBUTE` pair below (not replaced by them) because it is
 *  the cheap "is there anything to gate on at all" check every consumer's CSS combines with one or
 *  both of the logical-edge attributes -- see any of `segmented.styles.ts`/`stepper.styles.ts`/
 *  `timeline.styles.ts`/`widget.styles.ts`/`tab-group.styles.ts` for the combined selector shape. */
export const SCROLL_OVERFLOW_ATTRIBUTE = 'data-scroll-overflow';

/** Set on the tracked element while there is more content to reach by scrolling further toward its
 *  logical *start* (i.e. the track is not already at its start edge) -- RTL-aware via `isRtl()` on
 *  the tracked element itself, matching `<lr-tab-group>`'s original per-component computation. */
export const SCROLL_START_ATTRIBUTE = 'data-scroll-start';

/** Set on the tracked element while there is more content to reach by scrolling further toward its
 *  logical *end*. See `SCROLL_START_ATTRIBUTE`. */
export const SCROLL_END_ATTRIBUTE = 'data-scroll-end';

/** Sub-pixel slack: a track laid out at a fractional width reports `scrollWidth` one integer pixel
 *  above `clientWidth` while fitting exactly, which would otherwise read as permanent overflow. The
 *  same tolerance is reused for the scroll-position comparisons below, so a track resting within a
 *  pixel of an edge reads as "at that edge" rather than jittering the attribute on rounding noise. */
const TOLERANCE_PX = 1;

/**
 * Logical scroll-edge state of a scroll container, RTL-aware. Per the CSSOM View spec `scrollLeft`
 * under RTL runs 0 (inline-start) down to -extent (inline-end), so it is negated to the same
 * "distance from the logical start" the LTR and vertical branches use. `rtl` only matters for the
 * horizontal axis. A container that does not overflow is at both edges.
 */
export function scrollEdgePosition(
  el: HTMLElement,
  horizontal: boolean,
  rtl: boolean,
): { atStart: boolean; atEnd: boolean } {
  const extent = horizontal
    ? Math.max(0, el.scrollWidth - el.clientWidth)
    : Math.max(0, el.scrollHeight - el.clientHeight);
  const raw = horizontal ? (rtl ? -el.scrollLeft : el.scrollLeft) : el.scrollTop;
  const position = Math.max(0, Math.min(extent, raw));
  return { atStart: position <= TOLERANCE_PX, atEnd: position >= extent - TOLERANCE_PX };
}

/**
 * Tracks whether a horizontally scrollable track *actually* overflows, and -- since which logical
 * edge(s) still have content to reach -- toggles three attributes on it so styles can gate an edge
 * affordance (the `--lr-scroll-fade-size` mask, and in `<lr-tab-group>`'s case a pair of scroll
 * buttons too) on there being something to scroll to, on the correct side:
 *   - `SCROLL_OVERFLOW_ATTRIBUTE` -- overflows at all, in either direction.
 *   - `SCROLL_START_ATTRIBUTE` / `SCROLL_END_ATTRIBUTE` -- there is more to reach toward that
 *     logical edge specifically, RTL-aware. A track already scrolled to its start no longer sets
 *     `SCROLL_START_ATTRIBUTE`, so a consumer combining `[data-scroll-overflow][data-scroll-end]`
 *     with `:not([data-scroll-start])` (the shape every one-sided mask rule in this library uses)
 *     fades only the reachable edge instead of dimming a side that is already fully in view.
 *
 * Why this exists: on a track that fits, the fade is pure damage. At the default `2rem` per edge, a
 * two-option `<lr-segmented>` (`Overall | Daily`) is narrower than its own two fades, so *both*
 * labels would render half-transparent against the page.
 *
 * Update sources are split, because they catch different changes:
 *   - `ResizeObserver` on the track -- the *container* got narrower/wider (viewport resize, a
 *     split pane dragged, a parent's layout settling).
 *   - `hostUpdated()` -- the *content* changed (segments added, a tab label re-localized). A
 *     `ResizeObserver` on the track observes only its own border box, which a content change
 *     inside a scroll container need not alter at all, so this is not redundant with the above.
 *   - `scroll` on the track -- the user (or a programmatic `scrollTo`/`scrollIntoView`) moved the
 *     scroll position without resizing anything or triggering a host update at all.
 *   - `observeExtra()` -- a descendant's own intrinsic geometry changed independently of the
 *     tracked element's border box (a slotted button's label growing, an icon loading in) without
 *     the tracked element's own box moving at all, which the plain `ResizeObserver` above cannot
 *     see on its own. See that method's own doc.
 *
 * @example
 * // in the component
 * private overflow = new ScrollOverflowController(this, () =>
 *   this.renderRoot.querySelector('[part="base"]'));
 */
export class ScrollOverflowController implements ReactiveController {
  #observer?: ResizeObserver;
  #observed?: Element;
  #ownerWindow?: Window;
  #scrollTarget?: Element;
  #rtl?: boolean;
  #extras = new Map<Element, ResizeObserverBoxOptions>();
  #pendingFrame?: { readonly owner: Window; handle: number };
  #needsMeasure = false;
  #measuredOnce = false;
  #lastChildCount = -1;
  #onScroll = (): void => {
    this.measureEdges(false);
  };

  /**
   * @param host The component; registers itself so `hostUpdated`/`hostDisconnected` fire.
   * @param resolve Returns the scrollable track, re-resolved on every host update so a re-rendered
   *   (replaced) element is picked up rather than a stale reference kept alive.
   * @param onResize Invoked after a resize measurement (never from the synchronous `sync()` path,
   *   which the host's own `updated()` already covers). This lets a
   *   consumer with extra resize-driven bookkeeping (e.g. `<lr-tab-group>`'s scroll-edge
   *   availability) piggyback on this controller's single observer instance instead of standing up
   *   a second one, which would double-count in anything stubbing `ResizeObserver` globally and
   *   need its own independent owner-realm rebind on adoption.
   * @param scheduleResize Defers the resize pass when its style changes can resize the track.
   */
  constructor(
    host: ReactiveControllerHost,
    private readonly resolve: () => Element | null | undefined,
    private readonly onResize?: () => void,
    private readonly scheduleResize?: (measure: () => void) => void,
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.sync();
  }

  hostUpdated(): void {
    this.sync();
  }

  private sync(): void {
    const resolved = this.resolve();
    const element = resolved?.isConnected ? resolved : undefined;
    const ownerWindow = element?.ownerDocument.defaultView ?? undefined;
    const changedTarget = element !== this.#observed || ownerWindow !== this.#ownerWindow;
    if (changedTarget) {
      this.resetObservation();
      this.#observed = element ?? undefined;
      this.#ownerWindow = ownerWindow;
      if (element) {
        // Passive: this listener only reads scroll position, never blocks the scroll itself.
        element.addEventListener('scroll', this.#onScroll, { passive: true });
        this.#scrollTarget = element;
      }
      const ResizeObserverConstructor = ownerWindow?.ResizeObserver;
      if (element && ResizeObserverConstructor) {
        const measure = (): void => {
          if (
            this.#observer !== observer ||
            this.#observed !== element ||
            element.ownerDocument.defaultView !== ownerWindow
          ) {
            return;
          }
          this.measure();
          this.onResize?.();
        };
        const observer = new ResizeObserverConstructor(() => {
          if (this.scheduleResize) this.scheduleResize(measure);
          else measure();
        });
        this.#observer = observer;
        observer.observe(element);
        this.pruneExtras();
        for (const [extra, box] of this.#extras) observer.observe(extra, { box });
      }
    }
    if (!element) return;
    // A consumer supplying a custom resize scheduler (such as tab-group's multi-pass initial
    // reveal) depends on `[data-scroll-overflow]` being current before its own `updated()` runs
    // whenever its tracked container's children are populated or change count; every other mount,
    // reconnect, and host update defers into one coalesced animation frame.
    const childCount = element.childElementCount;
    const shouldSyncForScheduler = Boolean(this.scheduleResize) && childCount > 0 && childCount !== this.#lastChildCount;
    this.#lastChildCount = childCount;
    if (shouldSyncForScheduler) {
      this.runMeasure();
    } else {
      this.scheduleSyncMeasure();
    }
  }

  hostDisconnected(): void {
    this.resetObservation();
  }

  private cancelScheduledMeasure(): void {
    const frame = this.#pendingFrame;
    if (!frame) return;
    this.#pendingFrame = undefined;
    frame.owner.cancelAnimationFrame(frame.handle);
  }

  /** Defers mount/update layout reads to the next animation frame so `hostConnected()` and
   *  `hostUpdated()` never force synchronous layout inside Lit's microtask. */
  private scheduleSyncMeasure(): void {
    const element = this.#observed;
    if (!element) return;
    this.#needsMeasure = true;
    const owner = this.#ownerWindow;
    if (!owner || typeof owner.requestAnimationFrame !== 'function') {
      const first = !this.#measuredOnce;
      const changed = this.runMeasure();
      if (first || changed) this.onResize?.();
      return;
    }
    if (this.#pendingFrame) return;
    const frame = { owner, handle: 0 };
    frame.handle = owner.requestAnimationFrame(() => {
      if (this.#pendingFrame !== frame) return;
      this.#pendingFrame = undefined;
      if (
        !this.#needsMeasure ||
        this.#observed !== element ||
        !element.isConnected ||
        element.ownerDocument.defaultView !== owner
      ) {
        return;
      }
      const first = !this.#measuredOnce;
      const changed = this.runMeasure();
      if (first || changed) this.onResize?.();
    });
    this.#pendingFrame = frame;
  }

  private resetObservation(): void {
    this.cancelScheduledMeasure();
    this.#needsMeasure = false;
    this.#measuredOnce = false;
    this.#lastChildCount = -1;
    this.#observer?.disconnect();
    this.#observer = undefined;
    this.#observed = undefined;
    this.#ownerWindow = undefined;
    this.#rtl = undefined;
    this.#scrollTarget?.removeEventListener('scroll', this.#onScroll);
    this.#scrollTarget = undefined;
  }

  /** Re-measure now. Public so a component that changes its own track's content outside Lit's
   *  update cycle can resync without waiting for the `ResizeObserver`'s async callback. */
  measure(): void {
    this.runMeasure();
  }

  private runMeasure(): boolean {
    this.#needsMeasure = false;
    this.cancelScheduledMeasure();
    return this.measureEdges(true);
  }

  private measureEdges(refreshRtl: boolean): boolean {
    const element = this.#observed;
    if (!element) return false;
    this.#measuredOnce = true;
    // Read all layout geometry before mutating attributes so a single pass never triggers a
    // forced synchronous style/layout flush mid-scroll.
    const extent = Math.max(0, element.scrollWidth - element.clientWidth);
    const overflows = extent > TOLERANCE_PX;
    let hasStart = false;
    let hasEnd = false;
    if (overflows) {
      const scrollLeft = (element as HTMLElement).scrollLeft;
      let raw = 0;
      if (scrollLeft !== 0) {
        if (refreshRtl || this.#rtl === undefined || (this.#rtl ? scrollLeft > 0 : scrollLeft < 0)) {
          this.#rtl = isRtl(element);
        }
        raw = this.#rtl ? -scrollLeft : scrollLeft;
      } else if (refreshRtl) {
        this.#rtl = undefined;
      }
      const position = Math.max(0, Math.min(extent, raw));
      hasStart = position > TOLERANCE_PX;
      hasEnd = position < extent - TOLERANCE_PX;
    } else if (refreshRtl) {
      this.#rtl = undefined;
    }
    let changed = false;
    if (element.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE) !== overflows) {
      element.toggleAttribute(SCROLL_OVERFLOW_ATTRIBUTE, overflows);
      changed = true;
    }
    if (element.hasAttribute(SCROLL_START_ATTRIBUTE) !== hasStart) {
      element.toggleAttribute(SCROLL_START_ATTRIBUTE, hasStart);
      changed = true;
    }
    if (element.hasAttribute(SCROLL_END_ATTRIBUTE) !== hasEnd) {
      element.toggleAttribute(SCROLL_END_ATTRIBUTE, hasEnd);
      changed = true;
    }
    return changed;
  }

  /**
   * Adds extra elements to this controller's single `ResizeObserver` instance -- for a consumer
   * that also needs to react to a *descendant's* intrinsic geometry changing independently of the
   * tracked element's own border box (e.g. a tab's label growing without the tablist's fixed-width
   * container resizing). Additive: elements are remembered, observed once however often they are
   * passed again, handed to the replacement observer after a reconnect or realm change, and
   * dropped once they leave the document. Use border-box when padding or borders contribute to
   * the measured overflow. Safe to call on every host update with the current set.
   */
  observeExtra(elements: Iterable<Element>, box: ResizeObserverBoxOptions = 'content-box'): void {
    this.pruneExtras();
    for (const element of elements) {
      if (this.#extras.get(element) === box) continue;
      this.#extras.set(element, box);
      this.#observer?.observe(element, { box });
    }
  }

  /**
   * Replaces the extra elements with exactly `elements`: an element no longer listed is
   * unobserved and released even while it stays connected elsewhere (for example after moving to
   * another container), and an empty iterable releases them all. Disconnected elements are never
   * retained.
   */
  replaceExtras(elements: Iterable<Element>, box: ResizeObserverBoxOptions = 'content-box'): void {
    const next = new Set<Element>();
    for (const element of elements) if (element.isConnected) next.add(element);
    for (const extra of this.#extras.keys()) {
      if (next.has(extra)) continue;
      this.#extras.delete(extra);
      this.#observer?.unobserve(extra);
    }
    for (const element of next) {
      if (this.#extras.get(element) === box) continue;
      this.#extras.set(element, box);
      this.#observer?.observe(element, { box });
    }
  }

  private pruneExtras(): void {
    for (const extra of this.#extras.keys()) {
      if (extra.isConnected) continue;
      this.#extras.delete(extra);
      this.#observer?.unobserve(extra);
    }
  }
}

/**
 * Registers a `ScrollOverflowController` on `host`. Most callers (three of the four components
 * using this) keep no reference to it — the controller drives itself entirely from the host's own
 * update/disconnect callbacks, so a bare statement-expression call is enough; discarding the return
 * value doesn't trip `noUnusedLocals` (TS6133), which only fires on an unread *binding*, not a
 * discarded expression result. A caller with its own resize-driven bookkeeping to piggyback (see
 * `onResize`/`observeExtra` on the class) stores the returned controller in its own `private` field
 * instead of widening this one to `protected`/public, which would put an internal implementation
 * detail on the component's documented member surface.
 *
 * @param onResize See `ScrollOverflowController`'s constructor param of the same name.
 * @param scheduleResize See `ScrollOverflowController`'s constructor param of the same name.
 */
export function observeScrollOverflow(
  host: ReactiveControllerHost,
  resolve: () => Element | null | undefined,
  onResize?: () => void,
  scheduleResize?: (measure: () => void) => void,
): ScrollOverflowController {
  return new ScrollOverflowController(host, resolve, onResize, scheduleResize);
}
