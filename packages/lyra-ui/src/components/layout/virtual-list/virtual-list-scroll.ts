import { composedParentElement } from '../../../internal/active-element.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { JumpWay, type JumpRows } from './virtual-list-way.js';

export const MAX_SCROLL_EXTENT_PX = 8_000_000;

/** `Node.ELEMENT_NODE`, spelled out so the check below needs no live `Node` binding (the value is
 *  identical in every realm, including the one a server render runs in). */
const ELEMENT_NODE_TYPE = 1;

/** Only a `Window` is its own `window`, in any realm -- so this stays correct for a scroller handed
 *  in from an iframe, which an `instanceof Window` check against this realm would misclassify. */
export function isWindowScroller(target: Element | Window): target is Window {
  return (target as Window).window === target;
}

/** Sum of an element's two padding widths on one axis of its (horizontal) writing mode. */
export function paddingSum(element: HTMLElement, axis: 'block' | 'inline'): number {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (!style) return 0;
  const [first, second] = axis === 'block'
    ? [style.paddingTop, style.paddingBottom]
    : [style.paddingLeft, style.paddingRight];
  return finiteNumber(parseFloat(first), 0) + finiteNumber(parseFloat(second), 0);
}

/** The scrollport's content-box inline size (client width less inline padding), the same box a
 *  ResizeObserver delivery's contentRect reports. */
export function contentInlineSize(element: HTMLElement): number {
  return Math.max(0, element.clientWidth - paddingSum(element, 'inline'));
}

interface ScrollHost {
  readonly scrollElement?: Element | Window;
  readonly scrollContainer: HTMLElement | undefined;
}

export interface ScrollMetrics {
  scrollTop: number;
  rawScrollTop: number;
  viewportHeight: number;
  scrollDeltaScale: number;
}

/** Whether an element is not displayed. */
export const withoutBox = (element: Element | null | undefined): boolean =>
  element?.getClientRects().length === 0;

/** Maps native scroll positions to the list's logical offsets, caching the scale between the
 *  scroller and the spacer until the host observes a geometry change. */
export class VirtualListScroll {
  private externalGeometry?: {
    spacer: Element;
    external: Element | Window;
    height: number;
    extent: number;
    spacerScale: number;
    scrollerScale: number;
    borderTop: number;
  };
  private scrollRoundingAnchor?: { physical: number; logical: number };

  constructor(
    private readonly host: ScrollHost,
    /** The spacer is the origin of the list's own scroll coordinates. */
    private readonly spacer: () => HTMLElement | undefined,
    /** Logical height before the native scroll extent is capped. */
    private readonly extent: () => number,
  ) {}

  /** The smooth jump that is on its way, unless every place on it is final. */
  way: JumpWay | undefined;

  /** After `applyScrollPosition()` has sent the scroller from `logical` to `target()`. */
  startWay(rows: JumpRows, logical: number, target: () => number): void {
    const physical = this.readPhysicalScrollMetrics();
    const native = this.readNativePosition();
    if (!physical || !native || this.sentTo === undefined) return;
    const at = physical.rawScrollTop;
    const goal = at + (Math.min(this.sentTo, native.max) - native.top) / physical.scrollDeltaScale;
    // The end of the content stops a scroll short of its target, and moves with the height of the rows.
    const beyondEnd = this.logicalScroll(goal, physical.viewportHeight) - this.extent();
    const capped = this.sentTo > native.max + 1;
    this.way = new JumpWay(rows, {
      at, goal, logical, scale: this.scrollScale(physical.viewportHeight),
      target: capped ? () => Math.min(target(), this.extent() + beyondEnd) : target,
      end: () => Math.max(0, this.extent() - physical.viewportHeight),
    }, physical.viewportHeight);
  }

  /** Ends the mapping. Returns the offset that the view shows if the scroller has to move to it. */
  leaveWay(): number | undefined {
    const { way } = this;
    const metrics = way && this.readScrollMetrics();
    this.way = undefined;
    if (!way || !metrics) return undefined;
    const { rawScrollTop, viewportHeight } = metrics;
    return Math.abs(rawScrollTop - this.logicalScroll(way.at, viewportHeight)) < 1 ? undefined : rawScrollTop;
  }

  invalidateGeometry(): void {
    this.externalGeometry = undefined;
  }

  clearRounding(): void {
    this.scrollRoundingAnchor = undefined;
  }

  /** The configured external scroller once it is usable, or `undefined` whenever this component
   *  scrolls its own `[part="base"]` viewport. See `scrollElement` for why a non-`Element`,
   *  non-`Window` assignment resolves to "no external scroller" instead of throwing. */
  get externalScroller(): Element | Window | undefined {
    const target = this.host.scrollElement;
    if (target == null) return undefined;
    if (isWindowScroller(target)) return target;
    return (target as Node).nodeType === ELEMENT_NODE_TYPE ? target : undefined;
  }

  /** The viewport may be visible even when the list inside it has no box. */
  get hidden(): boolean {
    return withoutBox(this.container);
  }

  get smoothByDefault(): boolean {
    const scroller = this.externalScroller ?? this.container;
    const element = scroller && isWindowScroller(scroller) ? scroller.document.documentElement : scroller;
    return !!element && element.ownerDocument.defaultView?.getComputedStyle(element).scrollBehavior === 'smooth';
  }

  /** Stops a smooth scroll where it is. Firefox ignores a move to the place where the scroller already
   *  is, so the result tells whether the scroller has room to move. */
  stopSmoothScroll(scroller = this.externalScroller ?? this.container): boolean {
    const box = scroller && isWindowScroller(scroller) ? scroller.document.scrollingElement : scroller;
    if (!scroller || !box) return false;
    const top = isWindowScroller(scroller) ? scroller.scrollY : scroller.scrollTop;
    for (const next of [top >= 1 ? top - 1 : top + 1, top]) scroller.scrollTo({ top: next, behavior: 'instant' });
    return box.scrollHeight > box.clientHeight;
  }

  /** Moves the scroller at once, in its own pixels. */
  scrollNative(top: number): void {
    (this.externalScroller ?? this.container)?.scrollTo({ top, behavior: 'instant' });
  }

  /** The covered part of the scrollport: the list's own band or what the `scroll-padding` of an
   *  external scroll element sets aside, whichever is larger. */
  inset(band: number): number {
    const external = this.externalScroller;
    if (!external || isWindowScroller(external)) return band;
    const padding = external.ownerDocument.defaultView?.getComputedStyle(external).scrollPaddingBlockStart;
    return Math.max(band, finiteNumber(Number.parseFloat(padding ?? ''), 0));
  }

  readNativeTop(): number | undefined {
    const scroller = this.externalScroller ?? this.host.scrollContainer;
    return scroller && (isWindowScroller(scroller) ? scroller.scrollY : scroller.scrollTop);
  }

  /** The scroller's own position and its largest one, untouched by where the list stands in it. */
  readNativePosition(scroller = this.externalScroller ?? this.host.scrollContainer): { top: number; max: number } | null {
    if (scroller && isWindowScroller(scroller)) {
      const root = scroller.document?.scrollingElement;
      return { top: scroller.scrollY, max: root ? root.scrollHeight - root.clientHeight : 0 };
    }
    return scroller ? { top: scroller.scrollTop, max: scroller.scrollHeight - scroller.clientHeight } : null;
  }

  /** How much further than the end of the list an outer scroller goes: less than zero if the list ends before the
   *  end of the view there. */
  get beyondEnd(): number | undefined {
    const native = this.externalScroller && this.readNativePosition();
    const metrics = native && this.readScrollMetrics();
    if (!metrics) return undefined;
    const { rawScrollTop, viewportHeight, scrollDeltaScale } = metrics;
    const rest = (native.max - native.top) / scrollDeltaScale * this.scrollScale(viewportHeight);
    return rawScrollTop + rest + viewportHeight - this.extent();
  }

  get container(): HTMLElement | undefined { return this.host.scrollContainer ?? undefined; }

  /** Where the last `applyScrollPosition()` sent the scroller, in the scroller's own pixels. */
  sentTo: number | undefined;

  /** The distance of an element from the visible top of the scroller. */
  placeOf(element: Element): number {
    const external = this.externalScroller;
    const top = element.getBoundingClientRect().top;
    if (external && isWindowScroller(external)) return top;
    return top - ((external ?? this.host.scrollContainer)?.getBoundingClientRect().top ?? 0);
  }

  scrollScale(viewport: number, total = this.extent()): number {
    if (total <= MAX_SCROLL_EXTENT_PX) return 1;
    return Math.max(1, (total - viewport) / Math.max(1, MAX_SCROLL_EXTENT_PX - viewport));
  }

  logicalScroll(physical: number, viewport: number): number {
    if (this.way) return this.way.move(physical, viewport);
    if (this.scrollRoundingAnchor) {
      if (Math.abs(physical - this.scrollRoundingAnchor.physical) < 0.01) return this.scrollRoundingAnchor.logical;
      this.scrollRoundingAnchor = undefined;
    }
    return physical < 0 ? physical : physical * this.scrollScale(viewport);
  }

  /** Where the scrollbar is for an offset of the rows. */
  physicalScroll(logical: number, viewport: number): number {
    return logical < 0 ? logical : logical / this.scrollScale(viewport);
  }

  /** The physical scroll position rows are laid out against, or `null` while travel is unscaled.
   *  Read once per render and handed to `physicalRowOffset` for every row and marker. */
  physicalRowAnchor(scale: number, scrollTop: number): number | null {
    if (this.way) {
      const { at, logical } = this.way;
      return scale === 1 && Math.abs(at - logical) < 0.01 ? null : at - logical + scrollTop;
    }
    if (scale === 1) return null;
    if (this.scrollRoundingAnchor?.logical === scrollTop) {
      return this.scrollRoundingAnchor.physical;
    }
    return scrollTop < 0 ? scrollTop : scrollTop / scale;
  }

  /** Retain the subpixel remainder lost by native scrollTop rounding at a programmatic target. */
  private captureScrollRounding(logical: number): void {
    this.scrollRoundingAnchor = undefined;
    const metrics = this.readPhysicalScrollMetrics();
    if (!metrics || this.scrollScale(metrics.viewportHeight) === 1) return;
    const physical = this.physicalScroll(logical, metrics.viewportHeight);
    if (Math.abs(physical - metrics.rawScrollTop) <= 1.1) {
      this.scrollRoundingAnchor = { physical: metrics.rawScrollTop, logical };
    }
  }

  /**
   * The current scroll position in this list's *own* offset space (the space `offsetForIndex()`
   * answers in) plus the height of the band visible over it, whichever element is scrolling.
   * `null` before the container exists.
   *
   * For an external scroller the position is a rect delta rather than a `scrollTop` read, because
   * the list generally does not start at the top of that scroller's content. That delta is genuinely
   * negative while the scroller still sits above the list, so it is reported twice: `scrollTop` is
   * clamped at zero, which is what windowing wants (the window stays pinned to the first row while
   * the list is still below the scroller's top edge), and `rawScrollTop` keeps the signed value,
   * which is what any *conversion* wants. Converting through the clamped number would silently drop
   * exactly the lead-in distance from every absolute scroll target and from every anchoring
   * comparison, landing each one short by however far the scroller is above the list.
   * The band is reported as the scroller's whole height even when the list occupies only part of
   * it, which over-renders slightly at the edges and never under-renders.
   */
  readScrollMetrics(): ScrollMetrics | null {
    const external = this.externalScroller;
    if (!external) {
      const base = this.host.scrollContainer;
      if (!base) return null;
      const viewportHeight = base.clientHeight;
      const rawScrollTop = this.logicalScroll(base.scrollTop, viewportHeight);
      return {
        scrollTop: Math.max(0, rawScrollTop),
        rawScrollTop,
        viewportHeight,
        scrollDeltaScale: 1,
      };
    }
    const metrics = this.readPhysicalScrollMetrics();
    if (!metrics) return metrics;
    const rawScrollTop = this.logicalScroll(metrics.rawScrollTop, metrics.viewportHeight);
    return { ...metrics, rawScrollTop, scrollTop: Math.max(0, rawScrollTop) };
  }

  private readPhysicalScrollMetrics(): ScrollMetrics | null {
    const base = this.host.scrollContainer;
    if (!base) return null;
    const external = this.externalScroller;
    if (!external) {
      return {
        scrollTop: base.scrollTop,
        rawScrollTop: base.scrollTop,
        viewportHeight: base.clientHeight,
        scrollDeltaScale: 1,
      };
    }
    const spacer = this.spacer() ?? base;
    const spacerRect = spacer.getBoundingClientRect();
    const extent = this.extent();
    const cached = this.externalGeometry;
    const valid = cached?.spacer === spacer && cached.external === external &&
      cached.height === spacerRect.height && cached.extent === extent;
    const spacerScale = valid ? cached.spacerScale : this.visualBlockScale(spacer, spacerRect);
    const spacerTop = spacerRect.top;
    if (isWindowScroller(external)) {
      this.externalGeometry = { spacer, external, height: spacerRect.height, extent, spacerScale, scrollerScale: 1, borderTop: 0 };
      // Use body in quirks mode and documentElement in standards mode. Their clientHeight excludes
      // classic scrollbars, unlike innerHeight.
      const documentHeight = finiteNumber(
        external.document?.scrollingElement?.clientHeight ?? 0,
        0
      );
      const rawScrollTop = finiteNumber(-spacerTop / spacerScale, 0);
      return {
        scrollTop: Math.max(0, rawScrollTop),
        rawScrollTop,
        viewportHeight:
          (documentHeight > 0 ? documentHeight : finiteNumber(external.innerHeight, 0)) /
          spacerScale,
        scrollDeltaScale: spacerScale,
      };
    }
    // Rects and row offsets use visual and layout pixels respectively. Their scales can differ.
    const scrollerRect = external.getBoundingClientRect();
    const relativeScale = valid ? null : this.relativeBlockScale(spacer, external);
    // The spacer's long explicit height gives a more precise scale than short scroller borders
    // rounded by zoom. Factor out only transforms and zoom between them.
    const inferredScrollerScale = relativeScale === null ? 0 : spacerScale / relativeScale;
    const scrollerScale = valid ? cached.scrollerScale : Number.isFinite(inferredScrollerScale) && inferredScrollerScale > 0
      ? inferredScrollerScale : this.visualBlockScale(external, scrollerRect);
    const scrollerStyle = valid ? undefined : external.ownerDocument.defaultView?.getComputedStyle(external);
    const borderTop = valid ? cached.borderTop : Number.parseFloat(scrollerStyle?.borderTopWidth ?? '');
    this.externalGeometry = { spacer, external, height: spacerRect.height, extent, spacerScale, scrollerScale, borderTop };
    const scrollerTop = scrollerRect.top +
      (Number.isFinite(borderTop) ? borderTop : external.clientTop) * scrollerScale;
    const rawScrollTop = finiteNumber((scrollerTop - spacerTop) / spacerScale, 0);
    return {
      scrollTop: Math.max(0, rawScrollTop),
      rawScrollTop,
      viewportHeight: finiteNumber(external.clientHeight * scrollerScale / spacerScale, 0),
      scrollDeltaScale: spacerScale / scrollerScale,
    };
  }

  /**
   * Measure layout height before transforms and zoom. Computed dimensions preserve fractions that
   * `offsetHeight` rounds away.
   */
  private visualBlockScale(element: Element, rect: DOMRect): number {
    const style = element.ownerDocument.defaultView?.getComputedStyle(element);
    if (!style) return 1;
    const borderBoxHeight = Number.parseFloat(style.height) +
      (style.boxSizing === 'border-box' ? 0 :
        Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom) +
        Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth));
    const layoutHeight = borderBoxHeight > 0 && Number.isFinite(borderBoxHeight)
      ? borderBoxHeight : 'offsetHeight' in element && typeof element.offsetHeight === 'number'
        ? element.offsetHeight : 0;
    const scale = rect.height / layoutHeight;
    return scale > 0 && Number.isFinite(scale) ? scale : 1;
  }

  /** Positive block-axis scale contributed inside, but not by, an external scroll element. */
  private relativeBlockScale(descendant: Element, ancestor: Element): number | null {
    let scale = 1;
    let current: Element | null = descendant;
    while (current && current !== ancestor) {
      const style = current.ownerDocument.defaultView?.getComputedStyle(current);
      if (!style) return null;
      const zoom = !style.zoom ? 1 : style.zoom.endsWith('%')
        ? Number.parseFloat(style.zoom) / 100 : Number.parseFloat(style.zoom);
      if (!Number.isFinite(zoom) || zoom <= 0) return null;
      scale *= zoom;
      // Inline boxes and `display:contents` cannot contribute a transform, including
      // slots along the composed path.
      const transformable = style.display !== 'contents' && style.display !== 'inline';
      if (transformable && style.scale && style.scale !== 'none') {
        const values = style.scale.split(/\s+/).map(Number);
        const blockScale = values[1] ?? values[0]!;
        if (!Number.isFinite(blockScale) || blockScale <= 0) return null;
        scale *= blockScale;
      }
      if (transformable && style.rotate && style.rotate !== 'none' && style.rotate !== '0deg')
        return null;
      if (transformable && style.transform !== 'none') {
        const Matrix = current.ownerDocument.defaultView?.DOMMatrixReadOnly;
        if (!Matrix) return null;
        const matrix = new Matrix(style.transform);
        if (matrix.m12 !== 0 || matrix.m13 !== 0 || matrix.m14 !== 0 ||
          matrix.m21 !== 0 || matrix.m23 !== 0 || matrix.m24 !== 0 ||
          matrix.m31 !== 0 || matrix.m32 !== 0 || matrix.m34 !== 0 || matrix.m44 !== 1 ||
          matrix.m22 <= 0) return null;
        scale *= matrix.m22;
      }
      current = composedParentElement(current);
    }
    return current === ancestor && Number.isFinite(scale) && scale > 0 ? scale : null;
  }

  /** Moves whichever element is scrolling so this list's own offset space lands at `top`. Omit
   *  `behavior` for direct measurement anchoring. Returns whether to refresh the window now:
   *  a new logical target may share a capped physical position and emit no scroll event. */
  applyScrollPosition(top: number, behavior?: ScrollBehavior): boolean {
    this.way = undefined;
    const external = this.externalScroller;
    if (!external) {
      const base = this.host.scrollContainer;
      if (!base) return false;
      const next = Math.max(0, this.physicalScroll(finiteNumber(top, 0), base.clientHeight));
      this.sentTo = next;
      if (behavior === undefined) base.scrollTop = next;
      else base.scrollTo({ top: next, behavior });
    } else {
      const metrics = this.readPhysicalScrollMetrics();
      if (!metrics) return false;
      // Move the external scroller by the signed list-space delta. Clamping drops the distance to
      // the list while it is still below the scroller's top.
      const delta = (this.physicalScroll(finiteNumber(top, metrics.rawScrollTop), metrics.viewportHeight) - metrics.rawScrollTop) *
        metrics.scrollDeltaScale;
      if (isWindowScroller(external)) {
        // Window has no writable `scrollTop`, so instant moves also need `scrollTo()`.
        const options: ScrollToOptions = {
          top: Math.max(0, finiteNumber(external.scrollY + delta, 0)),
        };
        this.sentTo = options.top;
        if (behavior !== undefined) options.behavior = behavior;
        external.scrollTo(options);
      } else {
        const next = Math.max(0, finiteNumber(external.scrollTop + delta, 0));
        this.sentTo = next;
        if (behavior === undefined) external.scrollTop = next;
        else external.scrollTo({ top: next, behavior });
      }
    }
    if (behavior === 'smooth') return false;
    this.captureScrollRounding(top);
    return true;
  }
}
