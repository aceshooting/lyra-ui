import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { requestLayoutPass } from './layout-pass.js';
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

interface ScrollEdges {
  readonly overflows: boolean;
  readonly hasStart: boolean;
  readonly hasEnd: boolean;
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
  #pendingResizeNotify = false;
  /** Border-box size of each target at a layout pass, for the observer's first delivery. */
  #measuredTargets = new WeakMap<Element, readonly [number, number]>();
  #observedSizes = new WeakMap<Element, string>();
  #extras = new Map<Element, ResizeObserverBoxOptions>();
  #onScroll = (): void => {
    this.measureEdges(false);
  };

  /**
   * @param host The component; registers itself so `hostUpdated`/`hostDisconnected` fire.
   * @param resolve Returns the scrollable track, re-resolved on every host update so a re-rendered
   *   (replaced) element is picked up rather than a stale reference kept alive.
   * @param onResize Invoked after a resize measurement, and after the layout pass that follows a host
   *   update when it changed whether the track overflows: the host's own `updated()` runs before that
   *   pass, so whatever the host derives from the attributes is synced here. This lets a
   *   consumer with extra resize-driven bookkeeping (e.g. `<lr-tab-group>`'s scroll-edge
   *   availability) piggyback on this controller's single observer instance instead of standing up
   *   a second one, which would double-count in anything stubbing `ResizeObserver` globally and
   *   need its own independent owner-realm rebind on adoption.
   * @param scheduleResize Defers the resize pass when its style changes can resize the track.
   * @param hiddenBeforeStart Pixels of content before the start edge of a track that has nothing to
   *   scroll. For a track whose alignment can push content there, where it cannot be scrolled to.
   */
  constructor(
    host: ReactiveControllerHost,
    private readonly resolve: () => Element | null | undefined,
    private readonly onResize?: () => void,
    private readonly scheduleResize?: (measure: () => void) => void,
    private readonly hiddenBeforeStart?: (element: Element) => number,
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.sync();
  }

  hostUpdated(): void {
    this.sync();
  }

  /** Attaches or rebinds the `ResizeObserver` and passive scroll listener without forcing a
   *  synchronous layout read (`scrollWidth`/`clientWidth`). */
  syncObserver(): void {
    this.sync(false);
  }

  private sync(measure = true): void {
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
        const isCurrent = (): boolean =>
          this.#observer === observer &&
          this.#observed === element &&
          element.ownerDocument.defaultView === ownerWindow;
        const runScheduled = (): void => {
          if (!isCurrent()) return;
          this.measure();
          this.onResize?.();
        };
        const observer = new ResizeObserverConstructor((entries) => {
          if (!isCurrent()) return;
          if (entries.length > 0 && !this.onResize) {
            let changed = false;
            for (const entry of entries) {
              const box = entry?.borderBoxSize?.[0] ?? entry?.contentBoxSize?.[0];
              const rawWidth = box ? box.inlineSize : entry?.contentRect?.width;
              const rawHeight = box ? box.blockSize : entry?.contentRect?.height;
              if (!entry?.target || rawWidth === undefined || rawHeight === undefined) {
                changed = true;
                continue;
              }
              const sizeKey = `${Math.round(rawWidth)}x${Math.round(rawHeight)}`;
              const previous = this.#observedSizes.get(entry.target);
              if (previous === undefined) {
                this.#observedSizes.set(entry.target, sizeKey);
                // Initial baseline observations for targets already covered by a completed layout
                // pass do not need a redundant follow-up pass when there is no `onResize` hook.
                // A size that moved since that pass does: the first delivery is its only report.
                const measured = this.#measuredTargets.get(entry.target);
                if (
                  !measured ||
                  Math.abs(measured[0] - rawWidth) > TOLERANCE_PX ||
                  Math.abs(measured[1] - rawHeight) > TOLERANCE_PX
                ) changed = true;
              } else if (previous !== sizeKey) {
                this.#observedSizes.set(entry.target, sizeKey);
                changed = true;
              }
            }
            if (!changed) return;
          }
          if (this.scheduleResize) {
            // A synchronous `scheduleResize` gate (which invokes `measure` inline) still batches
            // into the document layout pass; an asynchronous one (already deferred to its own
            // animation frame) executes directly when that frame lands.
            let inline = true;
            this.scheduleResize(() => {
              if (!isCurrent()) return;
              if (inline) this.requestPass(element, true);
              else runScheduled();
            });
            inline = false;
          } else {
            this.requestPass(element, true);
          }
        });
        this.#observer = observer;
        observer.observe(element);
        this.pruneExtras();
        for (const [extra, box] of this.#extras) observer.observe(extra, { box });
      }
    }
    if (!element || !measure) return;
    this.requestPass(element, false);
  }

  private requestPass(element: Element, notifyResize: boolean): void {
    if (notifyResize) this.#pendingResizeNotify = true;
    requestLayoutPass(element.ownerDocument, this, () => {
      if (this.#observed !== element) {
        this.#pendingResizeNotify = false;
        return undefined;
      }
      const edges = this.readEdges(element, true);
      const forceNotify = this.#pendingResizeNotify;
      this.#pendingResizeNotify = false;
      return () => {
        if (this.#observed !== element) return;
        const changed = element.hasAttribute(SCROLL_OVERFLOW_ATTRIBUTE) !== edges.overflows;
        this.writeEdges(element, edges);
        if (forceNotify || changed) this.onResize?.();
      };
    });
  }

  hostDisconnected(): void {
    this.resetObservation();
  }

  private resetObservation(): void {
    this.#observer?.disconnect();
    this.#observer = undefined;
    this.#observed = undefined;
    this.#ownerWindow = undefined;
    this.#rtl = undefined;
    this.#pendingResizeNotify = false;
    this.#measuredTargets = new WeakMap();
    this.#observedSizes = new WeakMap<Element, string>();
    this.#scrollTarget?.removeEventListener('scroll', this.#onScroll);
    this.#scrollTarget = undefined;
  }

  /** Re-measure now. Public so a component that changes its own track's content outside Lit's
   *  update cycle can resync without waiting for the `ResizeObserver`'s async callback. */
  measure(): void {
    this.measureEdges(true);
  }

  private measureEdges(refreshRtl: boolean): void {
    const element = this.#observed;
    // Read all layout geometry before mutating attributes so a single pass never triggers a
    // forced synchronous style/layout flush mid-scroll.
    if (element) this.writeEdges(element, this.readEdges(element, refreshRtl));
  }

  private readEdges(element: Element, refreshRtl: boolean): ScrollEdges {
    if (!this.onResize) for (const target of [element, ...this.#extras.keys()]) {
      if (this.#observedSizes.has(target)) continue;
      const { offsetWidth, offsetHeight } = target as HTMLElement;
      // An SVG extra has no offset size; NaN keeps its first delivery a plain baseline.
      this.#measuredTargets.set(target, [offsetWidth ?? NaN, offsetHeight ?? NaN]);
    }
    let extent = Math.max(0, element.scrollWidth - element.clientWidth);
    if (extent <= TOLERANCE_PX) extent = Math.max(extent, this.hiddenBeforeStart?.(element) ?? 0);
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
    return { overflows, hasStart, hasEnd };
  }

  private writeEdges(element: Element, { overflows, hasStart, hasEnd }: ScrollEdges): void {
    for (const [attribute, on] of [
      [SCROLL_OVERFLOW_ATTRIBUTE, overflows],
      [SCROLL_START_ATTRIBUTE, hasStart],
      [SCROLL_END_ATTRIBUTE, hasEnd],
    ] as const) if (element.hasAttribute(attribute) !== on) element.toggleAttribute(attribute, on);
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
      this.#observedSizes.delete(extra);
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
      this.#observedSizes.delete(extra);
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
 * @param hiddenBeforeStart See `ScrollOverflowController`'s constructor param of the same name.
 */
export function observeScrollOverflow(
  host: ReactiveControllerHost,
  resolve: () => Element | null | undefined,
  onResize?: () => void,
  scheduleResize?: (measure: () => void) => void,
  hiddenBeforeStart?: (element: Element) => number,
): ScrollOverflowController {
  return new ScrollOverflowController(host, resolve, onResize, scheduleResize, hiddenBeforeStart);
}
