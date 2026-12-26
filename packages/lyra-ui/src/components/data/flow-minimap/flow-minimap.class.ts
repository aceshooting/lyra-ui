import { listenUntilPointerEnd } from '../../../internal/document-pointer.js';
import { html, svg, nothing, type TemplateResult, type SVGTemplateResult, type PropertyValues } from 'lit';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick, releasePointer } from '../../../internal/pointer-capture.js';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
import { resolveAccessibleName } from '../../../internal/accessible-name.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import type { FlowStructureSnapshot } from '../../../internal/flow-types.js';
import { FlowCanvasCompanionController } from '../../../internal/flow-companion-controller.js';
import { flowStatusVariantPaint, normalizeFlowStatusVariant } from '../../../internal/flow-model.js';
import { styleMap } from '../../../internal/style-map.js';
import { styles } from './flow-minimap.styles.js';
import { WHEEL_NOTCH_PX, wheelZoomDelta } from '../../../internal/wheel-zoom.js';
import { finiteNumber } from '../../../internal/numbers.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_flowMinimapInstructions, LYRA_DEFAULT_flowMinimapLabel, LYRA_DEFAULT_flowMinimapSourceUnavailable, LYRA_DEFAULT_flowMinimapViewport, LYRA_DEFAULT_flowMinimapViewportChanged } from '../../../internal/default-strings/data.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** The subset of `LyraFlowCanvas`'s public surface this companion drives — a structural type so
 *  this module never imports `LyraFlowCanvas` as a value (only its types, elsewhere), keeping
 *  registration order between the two components irrelevant. */
interface FlowCanvasLike extends HTMLElement {
  registerCompanion(cb: (snapshot: FlowStructureSnapshot) => void): () => void;
  setViewport(viewport: { x: number; y: number; zoom: number }): void;
  zoomIn(): void;
  zoomOut(): void;
  fit(options?: { padding?: number }): void;
  /** When `true`, this companion must not call `setViewport()`/`zoomIn()`/`zoomOut()`/`fit()` --
   *  mirrors every gesture handler `LyraFlowCanvas` itself gates on its own `readonly` property, so
   *  a readonly canvas stays locked even against a `FlowCanvasLike` implementation that (unlike
   *  `LyraFlowCanvas`) does not also guard those methods internally. */
  readonly readonly: boolean;
  /** When `true`, a plain wheel belongs to the page, over the canvas and over this companion. */
  readonly cooperativeGestures?: boolean;
}

interface CanvasInteraction {
  readonly canvas: FlowCanvasLike;
  readonly snapshot: FlowStructureSnapshot;
  readonly current: () => boolean;
}

function isFlowCanvasLike(element: HTMLElement): element is FlowCanvasLike {
  const candidate = element as Partial<FlowCanvasLike>;
  return (
    typeof candidate.registerCompanion === 'function' &&
    typeof candidate.setViewport === 'function' &&
    typeof candidate.zoomIn === 'function' &&
    typeof candidate.zoomOut === 'function' &&
    typeof candidate.fit === 'function' &&
    typeof candidate.readonly === 'boolean'
  );
}

function sameSourceBounds(left: FlowStructureSnapshot | null | undefined, right: FlowStructureSnapshot | null | undefined): boolean {
  const a = left?.source?.worldBounds;
  const b = right?.source?.worldBounds;
  return a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);
}

/** The inverse of a screen transform, or null when it is absent, singular (a zero-area map) or
 *  unreadable: a singular `DOMMatrix` inverts to NaN and a singular `SVGMatrix` throws. */
function invertScreenTransform(ctm: DOMMatrix | null | undefined): DOMMatrix | null {
  if (!ctm) return null;
  try {
    const inverse = ctm.inverse();
    return [inverse.a, inverse.b, inverse.c, inverse.d, inverse.e, inverse.f].every(Number.isFinite) ? inverse : null;
  } catch {
    return null;
  }
}

/** Lyra's fallback interaction floor when the live shared hit-area token cannot be resolved. */
const DEFAULT_VIEWPORT_MIN_SIZE_PX = 40;

/**
 * `<lr-flow-minimap>` — a corner overview map of a `lr-flow-canvas`: scaled node rectangles plus
 * a draggable viewport rectangle, for orientation and fast navigation on canvases larger than the
 * screen. Draws no edges (nodes only, matching the React Flow/n8n minimap convention) and never
 * reads `nodes` itself — geometry always comes from the canvas's `registerCompanion()` snapshots, so
 * the two can never disagree. The complete node overview and moving viewport use separate SVG
 * layers, so viewport-only updates retain the node layer. The initial companion snapshot is silent; keyboard, map-click, and
 * wheel viewport changes append their next rAF-coalesced snapshot to the document's shared
 * light-DOM polite sink, while a completed viewport drag appends its final position once.
 * Identical repeats remain distinct additions and `[part="live-region"]` stays an aria-hidden
 * mirror. A completed viewport drag consumes the browser-synthesized click that follows its
 * `pointerup`; canceled or lost-capture drags stay silent and leave the next genuine map click
 * available for click-to-center navigation.
 * Source snapshots use exact global world bounds and bounded aggregate bins; scene nodes never
 * stand in for the global overview. Missing overview data has a separate localized message.
 * A zero-length world axis receives a centered one-unit display extent without changing its data.
 *
 * @customElement lr-flow-minimap
 * @csspart base - The root wrapper. Drops its floating-surface chrome (border, background,
 *   radius) under `frame="plain"`.
 * @csspart map - The scaled SVG.
 * @csspart node - One rect per node in array mode.
 * @csspart aggregate-bin - One provider aggregate rectangle in source mode.
 * @csspart source-unavailable - Message when the source overview is unavailable.
 * @csspart viewport - The exact visible canvas-view rectangle.
 * @csspart viewport-hit-area - The transparent, draggable/focusable interaction rectangle, floored
 *   to the shared hit-area size without changing the visible viewport geometry.
 * @csspart instructions - Visually hidden keyboard instructions for the viewport.
 * @csspart live-region - An aria-hidden shadow mirror of viewport-change announcements; the actual
 *   announcements use the shared light-DOM polite sink.
 * @cssprop [--lr-flow-minimap-inline-size=var(--lr-size-12rem)] - Map inline size.
 * @cssprop [--lr-flow-minimap-block-size=var(--lr-size-8rem)] - Map block size.
 * @cssprop [--lr-flow-minimap-hover-bg=var(--lr-color-brand-quiet)] - Map fill while hovered; the
 *   pressed fill mixes from it.
 * @cssprop [--lr-flow-minimap-active-bg] - Map fill while pressed; defaults to the hover fill mixed
 *   with the shared press partner.
 * @cssprop [--lr-flow-status-color=var(--lr-color-border-strong)] - Fill of nodes without
 *   an execution status.
 * @cssprop [--lr-flow-status-pending-color=var(--lr-color-border-strong)] - Pending-node fill.
 * @cssprop [--lr-flow-status-running-color=var(--lr-color-brand)] - Running-node fill.
 * @cssprop [--lr-flow-status-success-color=var(--lr-color-success)] - Successful-node fill.
 * @cssprop [--lr-flow-status-error-color=var(--lr-color-danger)] - Failed-node fill.
 * @cssprop [--lr-flow-status-denied-color=var(--lr-color-warning)] - Denied-node fill.
 * @cssprop [--lr-flow-minimap-viewport-color=var(--lr-color-brand)] - Fill (mixed 15% into
 *   transparent) and stroke of `[part="viewport"]`, the rectangle showing the canvas's visible
 *   area, independent of the per-status node fills above.
 * @cssprop [--lr-flow-minimap-viewport-min-size=var(--lr-icon-button-size)] - Smallest rendered size,
 *   in physical pixels, of the transparent `viewport-hit-area` along either axis. On a canvas whose
 *   node bounds dwarf the visible viewport the raw rectangle collapses to a few pixels, which
 *   leaves the only pointer-drag handle for panning effectively unclickable; the floor grows it
 *   symmetrically about its own centre so it still points at what the viewport shows. The visible
 *   `viewport` stays exact. Defaults to the shared `--lr-icon-button-size` floor; set `0` to opt out.
 * @status stable
 * @since 4.0.0
 */
export class LyraFlowMinimap extends LyraElement {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    flowMinimapInstructions: LYRA_DEFAULT_flowMinimapInstructions,
    flowMinimapLabel: LYRA_DEFAULT_flowMinimapLabel,
    flowMinimapSourceUnavailable: LYRA_DEFAULT_flowMinimapSourceUnavailable,
    flowMinimapViewport: LYRA_DEFAULT_flowMinimapViewport,
    flowMinimapViewportChanged: LYRA_DEFAULT_flowMinimapViewportChanged,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];

  /** Id of the target `lr-flow-canvas`. When empty, the nearest ancestor is used (the
   *  slotted-into-a-corner-slot case, the primary wiring). */
  @property() for = '';
  /** Accessible name for the map region when the host has no `aria-label`; falls back to
   *  `flowMinimapLabel`. */
  @property() label = '';
  private _frame: LyraFrame = 'card';
  /** Container treatment, in the shared `LyraFrame` vocabulary. `'card'` (the default) keeps the
   *  bordered, filled corner surface. `'plain'` removes the border, background and corner radius,
   *  for a minimap placed in a host panel or toolbar that already draws its own surface, so the
   *  frame isn't doubled. The map's own hover/click affordances and the viewport rect stay either
   *  way -- only the outer `[part="base"]` decoration goes. Mirrors `lr-flow-controls`'/
   *  `lr-flow-run-status`'s identical `frame`. */
  @property({ reflect: true, converter: frameConverter })
  get frame(): LyraFrame {
    return this._frame;
  }
  set frame(value: LyraFrame) {
    const normalized = frameConverter.normalizeReflected(this, 'frame', value);
    const previous = this._frame;
    if (previous === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', previous);
  }

  @state() private snapshot: FlowStructureSnapshot | null = null;
  @state() private liveText = '';
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private canvasEl?: FlowCanvasLike;
  private mirrored = false;
  private unsubscribe?: () => void;
  private companionGeneration = 0;
  private dragState?: {
    canvas: FlowCanvasLike;
    generation: number;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startViewport: { x: number; y: number; zoom: number };
    latestViewport?: { x: number; y: number; zoom: number };
    moved: boolean;
    inverse: DOMMatrix;
    svg: SVGSVGElement;
    geometryDirty: boolean;
  };
  /** Window that owns the active viewport drag's global pointer listeners. */
  private dragEventWindow?: Window;
  private releaseViewportPointer?: () => void;
  private invalidateDragGeometry = (): void => {
    if (this.dragState) this.dragState.geometryDirty = true;
  };
  /** Host box last seen by the geometry observer or render pass, so a resize or a hidden-to-visible
   *  reveal re-floors the viewport hit area without waiting for an unrelated canvas snapshot, while
   *  unchanged initial ResizeObserver deliveries skip redundant style reads and re-renders. */
  private observedClientSize = '';
  private observedWidth?: number;
  private observedHeight?: number;
  private metricsResolved = false;
  private pendingObservedBox?: { readonly width: number; readonly height: number };
  private readonly geometryFrame = new OwnedFrame(this);
  private readonly geometryObserver = new OwnedResizeObserver(this, (entries) => this.onGeometryResize(entries));
  private onGeometryResize(entries: readonly ResizeObserverEntry[]): void {
    this.invalidateDragGeometry();
    const entry = entries.at(-1);
    const box = entry?.contentBoxSize?.[0];
    const width = box ? Math.round(box.inlineSize) : entry?.contentRect ? Math.round(entry.contentRect.width) : undefined;
    const height = box ? Math.round(box.blockSize) : entry?.contentRect ? Math.round(entry.contentRect.height) : undefined;
    this.pendingObservedBox =
      width !== undefined && height !== undefined && Number.isFinite(width) && Number.isFinite(height)
        ? { width, height }
        : undefined;
    if (!this.geometryFrame.pending) {
      this.geometryFrame.schedule(() => this.flushGeometryResize());
    }
  }
  private flushGeometryResize(): void {
    const measured = this.pendingObservedBox;
    this.pendingObservedBox = undefined;
    const width = measured ? measured.width : this.clientWidth;
    const height = measured ? measured.height : this.clientHeight;
    const size = `${width}x${height}`;
    const sizeChanged = size !== this.observedClientSize;
    this.observedWidth = width;
    this.observedHeight = height;
    this.observedClientSize = size;
    if (this.snapshot === null) return;
    if (!sizeChanged && this.metricsResolved) return;
    const prevMin = this.viewportMinSizePx;
    const prevBorder = this.baseBorderPx;
    this.refreshViewportMetrics();
    if (sizeChanged || this.viewportMinSizePx !== prevMin || this.baseBorderPx !== prevBorder) {
      this.requestUpdate();
    }
  }
  /** A completed pointer drag makes the
   *  browser synthesize a `click` on the captured element afterward, which bubbles up into the
   *  map's own `@click` (click-to-center) handler -- without this, releasing the viewport rect
   *  after dragging it re-centers the map on the release point, undoing the drag. */
  private disarmClickSuppression?: () => void;
  private announceNextSnapshot = false;
  /** Physical-pixel floor for the draggable viewport rect, resolved from the live
   *  `--lr-flow-minimap-viewport-min-size` token. */
  private viewportMinSizePx = DEFAULT_VIEWPORT_MIN_SIZE_PX;
  /** `[part='base']`'s resolved border width, which is what separates the host's own content box
   *  from the SVG's rendered box. */
  private baseBorderPx = 0;
  private readonly instructionsId = nextId('flow-minimap-instructions');
  /** ARIA idrefs do not cross the shadow boundary: a host `aria-describedby` is projected onto the
   *  `role="region"` base, tracking late-mounting references and releasing them on disconnect. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot?.querySelector<HTMLElement>('[part~="base"][role]') ?? null,
  );
  private readonly companionController = new FlowCanvasCompanionController<FlowCanvasLike>(
    this,
    isFlowCanvasLike,
    (next) => this.attachCanvas(next),
  );

  override connectedCallback(): void {
    super.connectedCallback();
    this.companionController.connect();
    this.geometryObserver.observe(this);
  }

  /** Re-reads the live token values the viewport-rect floor depends on. */
  private refreshViewportMetrics(): void {
    // Optional-chained: this runs from willUpdate(), which @lit-labs/ssr invokes during server
    // render, where the element shim has no `ownerDocument` at all -- a bare property access
    // throws before the guard below can reject it. There is no layout to measure server-side
    // anyway; the first client update re-runs this with a real view.
    const view = this.ownerDocument?.defaultView;
    if (!view || !this.isConnected) return;
    const computed = view.getComputedStyle(this);
    // The token is deliberately NOT declared on :host -- a :host declaration would shadow a value
    // a consumer set on any ancestor, which is the natural place to theme a whole canvas. So its
    // default is read from the shared size token instead, exactly as the documented
    // `var(--lr-icon-button-size)` default says, and the numeric constant below only guards an
    // environment where neither resolves at all.
    const minSize = resolveCssTokenLength(
      computed.getPropertyValue('--lr-flow-minimap-viewport-min-size').trim() ||
        computed.getPropertyValue('--lr-icon-button-size').trim(),
      { host: this },
    );
    this.viewportMinSizePx =
      minSize !== undefined && Number.isFinite(minSize) && minSize >= 0
        ? minSize
        : DEFAULT_VIEWPORT_MIN_SIZE_PX;
    const border = resolveCssTokenLength(
      computed.getPropertyValue('--lr-border-width-thin').trim(),
      { host: this },
    );
    this.baseBorderPx = Math.max(0, finiteNumber(border as number, 0));
    this.metricsResolved = true;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resetWheelRemainder();
    this.announceNextSnapshot = false;
    this.liveText = '';
    this.clearClickSuppression();
    this.companionController.disconnect();
    this.geometryFrame.cancel();
    this.geometryObserver.disconnect();
    this.observedClientSize = '';
    this.observedWidth = undefined;
    this.observedHeight = undefined;
    this.pendingObservedBox = undefined;
    this.metricsResolved = false;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.geometryFrame.cancel();
    this.observedClientSize = '';
    this.observedWidth = undefined;
    this.observedHeight = undefined;
    this.pendingObservedBox = undefined;
    this.metricsResolved = false;
    this.announcements.adopted();
    this.hostDescription.adopted();
    this.companionController.adopt();
  }

  private announceViewport(
    viewport: Pick<FlowStructureSnapshot['viewport'], 'x' | 'y' | 'zoom'>,
  ): void {
    const text = this.localize('flowMinimapViewportChanged', undefined, {
      x: this.formatLocaleNumber(viewport.x, { maximumFractionDigits: 0 }),
      y: this.formatLocaleNumber(viewport.y, { maximumFractionDigits: 0 }),
      zoom: this.formatLocaleNumber(viewport.zoom, { style: 'percent', maximumFractionDigits: 1 }),
    });
    this.liveText = text;
    this.announcements.announcePolite(text);
  }

  // A `for` change retargets whenever it differs from the value the controller last resolved,
  // including a write made after connection but before the first update. Runs from `willUpdate()`,
  // not `updated()`, so `snapshot`'s reset lands in the render this same cycle produces.
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Ahead of render(), so the geometry it computes stays pure. Both lengths are live theme
    // values, so they are re-read per update rather than cached once: a theme switch, a token a
    // consumer set on any ancestor, and a root font-size change all have to reach the floor.
    // A viewport-only frame (same structure) skips the style read.
    const previous = changed.get('snapshot') as FlowStructureSnapshot | null | undefined;
    if (
      this.snapshot !== null &&
      (changed.size !== 1 || previous?.nodes !== this.snapshot?.nodes || !sameSourceBounds(previous, this.snapshot))
    ) {
      this.refreshViewportMetrics();
      this.invalidateDragGeometry();
    }
    if (changed.has('for')) this.companionController.syncTargetId();
  }

  private attachCanvas(canvas: FlowCanvasLike | null): void {
    const generation = ++this.companionGeneration;
    this.cancelViewportDrag();
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.snapshot = null;
    this.canvasEl = canvas ?? undefined;
    if (!canvas) return;
    this.unsubscribe = canvas.registerCompanion((snapshot) => {
      if (!this.isConnected || this.canvasEl !== canvas || generation !== this.companionGeneration) return;
      const mirrored = snapshot.orientation === 'horizontal' && canvas.matches(':dir(rtl)');
      if (mirrored !== this.mirrored || !sameSourceBounds(this.snapshot, snapshot)) this.cancelViewportDrag();
      this.mirrored = mirrored;
      this.snapshot = snapshot;
      if (snapshot.locked) this.cancelViewportDrag();
      if (this.announceNextSnapshot) {
        this.announceNextSnapshot = false;
        this.announceViewport(snapshot.viewport);
      }
    });
  }

  private clearClickSuppression(): void {
    this.disarmClickSuppression?.();
    this.disarmClickSuppression = undefined;
  }

  private cancelViewportDrag(): void {
    this.dragState = undefined;
    this.clearClickSuppression();
    this.announceNextSnapshot = false;
    this.detachViewportDragListeners();
  }

  private boundsNodes?: FlowStructureSnapshot['nodes'];
  private cachedBounds?: { minX: number; minY: number; maxX: number; maxY: number };

  private contentBounds(): { minX: number; minY: number; maxX: number; maxY: number } {
    const world = this.snapshot?.source?.worldBounds;
    if (world) return { minX: world.x, minY: world.y, maxX: world.x + world.width, maxY: world.y + world.height };
    const nodes = this.snapshot!.nodes;
    if (this.boundsNodes === nodes && this.cachedBounds) return this.cachedBounds;
    this.boundsNodes = nodes;
    if (nodes.length === 0) return this.cachedBounds = { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + n.width);
      maxY = Math.max(maxY, n.y + n.height);
    }
    return this.cachedBounds = { minX, minY, maxX, maxY };
  }

  /** Physical size of the rendered map surface, in CSS px. `[part='map']` fills `[part='base']`'s
   *  content box, which is the host's own content box inset by that wrapper's border on each side
   *  (`box-sizing: border-box` is inherited library-wide) -- so this stays exact without measuring
   *  an element that does not exist yet on the first frame that renders the SVG. */
  private mapSizePx(): { width: number; height: number } {
    // frame="plain" removes the wrapper border, so nothing insets the map.
    const inset = this.frame === 'plain' ? 0 : 2 * this.baseBorderPx;
    const width = this.observedWidth ?? this.clientWidth;
    const height = this.observedHeight ?? this.clientHeight;
    if (this.observedClientSize === '') {
      this.observedClientSize = `${width}x${height}`;
    }
    return {
      width: Math.max(0, width - inset),
      height: Math.max(0, height - inset),
    };
  }

  /** The viewport rectangle in map user-units, floored to a real pointer target.
   *
   *  The raw rect is the canvas viewport divided by its zoom, which is meaningful data but not a
   *  usable affordance: on the canvases this component exists for -- node bounds far larger than
   *  the screen -- it collapses to a couple of physical pixels inside a 12rem x 8rem map, leaving
   *  the only pointer-drag handle for panning effectively unclickable and near-invisible. The same
   *  shape `<lr-heatmap>` already solves for its data-driven cells, resolved from a live token the
   *  same way, and outside `check:hit-area`'s reach because that gate deliberately excludes SVG
   *  shape elements.
   *
   *  The floor is a physical-pixel length, so it is converted into user units through the SVG's own
   *  scale -- `preserveAspectRatio="xMidYMid meet"` scales uniformly by the SMALLER of the two
   *  viewBox-to-box ratios. Growth is symmetric about the rect's own centre, so a floored rect
   *  still points at the part of the graph the viewport is actually showing; keyboard panning and
   *  drag math read the canvas viewport directly and are untouched. */
  private viewportRectContent(
    viewBoxWidth: number,
    viewBoxHeight: number,
    minimumPhysicalSize = this.viewportMinSizePx,
  ): { x: number; y: number; width: number; height: number } {
    const vp = this.snapshot?.viewport;
    if (!vp || vp.zoom === 0) return { x: 0, y: 0, width: 0, height: 0 };
    const x = -vp.x / vp.zoom;
    const y = -vp.y / vp.zoom;
    const width = vp.width / vp.zoom;
    const height = vp.height / vp.zoom;
    const map = this.mapSizePx();
    const scale =
      map.width > 0 && map.height > 0 && viewBoxWidth > 0 && viewBoxHeight > 0
        ? Math.min(map.width / viewBoxWidth, map.height / viewBoxHeight)
        : 0;
    const floor = scale > 0 ? minimumPhysicalSize / scale : 0;
    if (!Number.isFinite(floor) || floor <= 0) return { x, y, width, height };
    const flooredWidth = Math.max(width, floor);
    const flooredHeight = Math.max(height, floor);
    return {
      x: x - (flooredWidth - width) / 2,
      y: y - (flooredHeight - height) / 2,
      width: flooredWidth,
      height: flooredHeight,
    };
  }

  private clientToContentPoint(svgEl: SVGSVGElement, clientX: number, clientY: number): { x: number; y: number } | null {
    const inverse = invertScreenTransform(svgEl.getScreenCTM());
    if (!inverse) return null;
    const pt = svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const transformed = pt.matrixTransform(inverse);
    return { x: transformed.x, y: transformed.y };
  }

  private ownsEvent(event: Event): boolean {
    const target = event.currentTarget as Node | null;
    return this.isConnected && !!target && this.renderRoot.contains(target);
  }

  private captureInteraction(event?: Event): CanvasInteraction | undefined {
    const canvas = this.canvasEl;
    const snapshot = this.snapshot;
    const generation = this.companionGeneration;
    if (!canvas || !snapshot) return undefined;
    const current = () => this.isConnected && this.canvasEl === canvas &&
      this.companionGeneration === generation && this.snapshot === snapshot && (!event || this.ownsEvent(event));
    if (!current()) return undefined;
    const locked = canvas.readonly;
    if (!current() || locked || snapshot.locked) return undefined;
    return { canvas, snapshot, current };
  }

  private invokeCanvas(
    action: CanvasInteraction,
    method: 'setViewport' | 'zoomIn' | 'zoomOut' | 'fit',
    args: [] | [{ x: number; y: number; zoom: number }] = [],
    announce = true,
  ): void {
    if (!action.current()) return;
    const callback = action.canvas[method];
    if (!action.current() || typeof callback !== 'function') return;
    if (announce) this.announceNextSnapshot = true;
    Reflect.apply(callback, action.canvas, args);
  }

  private onMapClick = (e: MouseEvent): void => {
    if (!this.ownsEvent(e)) return;
    if (consumeSuppressedClick(e, this.instructionsId)) return;
    const action = this.captureInteraction(e);
    if (!action) return;
    const point = this.clientToContentPoint(e.currentTarget as SVGSVGElement, e.clientX, e.clientY);
    if (!point || !action.current()) return;
    const { zoom, width, height } = action.snapshot.viewport;
    this.invokeCanvas(action, 'setViewport', [{ x: width / 2 - point.x * zoom, y: height / 2 - point.y * zoom, zoom }]);
  };

  /** Wheel motion not yet worth a whole zoom step; trackpad deltas accumulate into notches. A
   *  remainder belongs to one gesture: leaving the minimap or disconnecting drops it. */
  private wheelRemainder = 0;
  private readonly resetWheelRemainder = (): void => { this.wheelRemainder = 0; };

  constructor() {
    super();
    this.addEventListener('pointerleave', this.resetWheelRemainder);
  }

  private onMapWheel = (e: WheelEvent): void => {
    const action = this.captureInteraction(e);
    if (!action) return;
    const delta = wheelZoomDelta(e, (e.currentTarget as Element).clientHeight);
    // A horizontal swipe carries no zoom and stays with the page.
    if (delta === 0) return;
    if (action.canvas.cooperativeGestures && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    if (Math.sign(delta) !== Math.sign(this.wheelRemainder)) this.wheelRemainder = 0;
    this.wheelRemainder += delta;
    if (Math.abs(this.wheelRemainder) < WHEEL_NOTCH_PX) return;
    const zoomIn = this.wheelRemainder < 0;
    this.wheelRemainder = 0;
    this.invokeCanvas(action, zoomIn ? 'zoomIn' : 'zoomOut');
  };

  private onViewportPointerDown = (e: PointerEvent): void => {
    // Only the primary button drags; a secondary or middle press keeps its own meaning.
    if (e.button !== 0) return;
    const action = this.captureInteraction(e);
    if (!action) return;
    const dragEventWindow = this.ownerDocument.defaultView;
    if (!dragEventWindow) return;
    const svgEl = (e.currentTarget as SVGElement | null)?.ownerSVGElement ??
      this.renderRoot.querySelector<SVGSVGElement>('[part="map"]');
    const inverse = invertScreenTransform(svgEl?.getScreenCTM());
    if (!inverse || !svgEl || !action.current()) return;
    this.dragState = undefined;
    this.detachViewportDragListeners();
    this.clearClickSuppression();
    const target = e.target as SVGElement;
    const pointerId = e.pointerId;
    capturePointer(target, pointerId);
    if (!action.current()) {
      releasePointer(target, pointerId);
      return;
    }
    e.stopPropagation();
    this.dragState = {
      canvas: action.canvas,
      generation: this.companionGeneration,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startViewport: { ...action.snapshot.viewport },
      moved: false,
      inverse,
      svg: svgEl,
      geometryDirty: false,
    };
    this.dragEventWindow = dragEventWindow;
    dragEventWindow.addEventListener('resize', this.invalidateDragGeometry);
    const stopListening = listenUntilPointerEnd(dragEventWindow, this.onViewportPointerUp, {
      lostCapture: true,
      extra: { pointermove: this.onViewportPointerMove },
    });
    this.releaseViewportPointer = () => {
      stopListening();
      releasePointer(target, pointerId);
    };
  };

  private onViewportPointerMove = (event: Event): void => {
    const e = event as PointerEvent;
    const drag = this.dragState;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const action = this.captureInteraction();
    if (!action || this.dragState !== drag || action.canvas !== drag.canvas || this.companionGeneration !== drag.generation) {
      if (this.dragState === drag) this.cancelViewportDrag();
      return;
    }
    if (drag.geometryDirty) {
      const inverse = invertScreenTransform(drag.svg.getScreenCTM());
      if (!inverse || !action.current() || this.dragState !== drag) return;
      drag.inverse = inverse;
      drag.geometryDirty = false;
    }
    const dx = e.clientX - drag.startClientX, dy = e.clientY - drag.startClientY;
    const dxContent = drag.inverse.a * dx + drag.inverse.c * dy;
    const dyContent = drag.inverse.b * dx + drag.inverse.d * dy;
    if (dxContent === 0 && dyContent === 0) return;
    drag.moved = true;
    drag.latestViewport = {
      x: drag.startViewport.x - dxContent * drag.startViewport.zoom,
      y: drag.startViewport.y - dyContent * drag.startViewport.zoom,
      zoom: drag.startViewport.zoom,
    };
    this.invokeCanvas(action, 'setViewport', [drag.latestViewport], false);
  };

  private onViewportPointerUp = (e: PointerEvent): void => {
    const drag = this.dragState;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const action = this.captureInteraction();
    if (!action || this.dragState !== drag || action.canvas !== drag.canvas || this.companionGeneration !== drag.generation) {
      if (this.dragState === drag) this.cancelViewportDrag();
      return;
    }
    const dragged = e.type === 'pointerup' && drag.moved;
    this.clearClickSuppression();
    const win = this.ownerDocument.defaultView;
    if (dragged && win) this.disarmClickSuppression = armClickSuppression(win, this.instructionsId);
    if (dragged && drag.latestViewport && action.current()) {
      this.announceViewport(drag.latestViewport);
    }
    this.dragState = undefined;
    this.detachViewportDragListeners();
  };

  private detachViewportDragListeners(): void {
    const dragEventWindow = this.dragEventWindow;
    if (!dragEventWindow) return;
    dragEventWindow.removeEventListener('resize', this.invalidateDragGeometry);
    this.dragEventWindow = undefined;
    const release = this.releaseViewportPointer;
    this.releaseViewportPointer = undefined;
    release?.();
  }

  private onViewportKeyDown = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e)) return;
    const action = this.captureInteraction(e);
    if (!action) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      this.invokeCanvas(action, 'zoomIn');
      return;
    }
    if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      this.invokeCanvas(action, 'zoomOut');
      return;
    }
    if (e.key === 'Enter' || e.key === 'Home') {
      e.preventDefault();
      this.invokeCanvas(action, 'fit');
      return;
    }
    const { x, y, zoom, width, height } = action.snapshot.viewport;
    const stepX = width * 0.1 * (this.mirrored ? -1 : 1);
    const stepY = height * 0.1;
    // policy-allow(rtl-arrow-keys): pans a 2-D spatial viewport in canvas coordinates; x always
    // increases toward the physical right regardless of text direction, so the arrows stay physical.
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.invokeCanvas(action, 'setViewport', [{ x: x - stepX, y, zoom }]);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.invokeCanvas(action, 'setViewport', [{ x: x + stepX, y, zoom }]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.invokeCanvas(action, 'setViewport', [{ x, y: y - stepY, zoom }]);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.invokeCanvas(action, 'setViewport', [{ x, y: y + stepY, zoom }]);
    }
  };

  private renderNodes(): SVGTemplateResult {
    const source = this.snapshot?.source;
    if (source) return svg`${(source.overview?.bins ?? []).map(
      (bin) => svg`<rect part="aggregate-bin" x=${bin.bounds.x} y=${bin.bounds.y} width=${bin.bounds.width} height=${bin.bounds.height}></rect>`,
    )}`;
    return svg`${this.snapshot!.nodes.map(
      (n) => {
        const variant = n.status ? normalizeFlowStatusVariant(n.statusVariant) : undefined;
        return svg`<rect part="node" data-status=${n.status ?? nothing} data-status-variant=${variant ?? nothing} style=${styleMap(flowStatusVariantPaint(variant))} x=${n.x} y=${n.y} width=${n.width} height=${n.height} rx="2"></rect>`;
      },
    )}`;
  }

  override render(): TemplateResult {
    const host = hostAriaLabel(this);
    const label = host === '' ? '' : resolveAccessibleName(this, this.label, this.localize('flowMinimapLabel')) ?? '';
    if (!this.canvasEl || !this.snapshot) {
      return html`<div part="base" aria-hidden="true"></div>`;
    }
    const bounds = this.contentBounds();
    const source = this.snapshot.source;
    const padding = source ? 0 : 20;
    const vbX = bounds.minX - padding - (source && source.worldBounds.width === 0 ? 0.5 : 0);
    const vbY = bounds.minY - padding - (source && source.worldBounds.height === 0 ? 0.5 : 0);
    const vbW = source ? source.worldBounds.width || 1 : Math.max(1, bounds.maxX - bounds.minX + padding * 2);
    const vbH = source ? source.worldBounds.height || 1 : Math.max(1, bounds.maxY - bounds.minY + padding * 2);
    const viewportRect = this.viewportRectContent(vbW, vbH, 0);
    const viewportHitRect = this.viewportRectContent(vbW, vbH);
    const locked = this.snapshot.locked || this.canvasEl.readonly;
    return html`<div
      part="base"
      role="region"
      aria-label=${label}
      aria-disabled=${locked ? 'true' : 'false'}
      ?data-locked=${locked}
      ?data-mirrored=${this.mirrored}
    >
      <svg
        part="map"
        aria-hidden="true"
        viewBox="${vbX} ${vbY} ${vbW} ${vbH}"
        preserveAspectRatio="xMidYMid meet"
        @click=${this.onMapClick}
        @wheel=${this.onMapWheel}
      >
        ${guard([source ? source.overview : this.snapshot.nodes, !!source], () => this.renderNodes())}
      </svg>
      <svg
        class="viewport-layer"
        viewBox="${vbX} ${vbY} ${vbW} ${vbH}"
        preserveAspectRatio="xMidYMid meet"
        @click=${this.onMapClick}
        @wheel=${this.onMapWheel}
      >
        <g data-viewport-control>
          <rect
            part="viewport"
            aria-hidden="true"
            x=${viewportRect.x}
            y=${viewportRect.y}
            width=${viewportRect.width}
            height=${viewportRect.height}
          ></rect>
          <rect
            part="viewport-hit-area"
            role="application"
            tabindex=${locked ? '-1' : '0'}
            aria-disabled=${locked ? 'true' : 'false'}
            aria-label=${this.localize('flowMinimapViewport')}
            aria-describedby=${this.instructionsId}
            aria-keyshortcuts=${locked
              ? nothing
              : '+ - Enter Home ArrowUp ArrowDown ArrowLeft ArrowRight'}
            x=${viewportHitRect.x}
            y=${viewportHitRect.y}
            width=${viewportHitRect.width}
            height=${viewportHitRect.height}
            @pointerdown=${this.onViewportPointerDown}
            @keydown=${this.onViewportKeyDown}
          ></rect>
        </g>
      </svg>
      ${source && !source.overview ? html`<div part="source-unavailable">${this.localize('flowMinimapSourceUnavailable')}</div>` : nothing}
      <div part="instructions" class="sr-only" id=${this.instructionsId}>
        ${this.localize('flowMinimapInstructions')}
      </div>
      <div part="live-region" class="sr-only" aria-hidden="true">
        ${this.liveText}
      </div>
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-flow-minimap': LyraFlowMinimap;
  }
}
