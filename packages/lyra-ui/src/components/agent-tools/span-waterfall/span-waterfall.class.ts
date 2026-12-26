import { LYRA_FRAME_VALUES, requiredSizeConverter, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import { niceStep, boundedTicks } from '../../../internal/chart-ticks.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { isRepeatedActivationKey, resolveListMove, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { requestLayoutPass } from '../../../internal/layout-pass.js';
import { finiteCount, finiteNumber, finiteRatio, finiteRange } from '../../../internal/numbers.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { durationMessageValue } from '../../../internal/duration.js';
import { rowWindow } from '../../../internal/row-window.js';
import { composedParentElement } from '../../../internal/active-element.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { styles } from './span-waterfall.styles.js';
import {
  normalizeLyraSpanKind,
  normalizeLyraSpanStatus,
  projectLyraSpans,
  type LyraSpan,
} from '../../../internal/trace-span.js';
import type { TraceTreeSource } from '../trace-tree/trace-tree.class.js';
import type { LyraHierarchySource, LyraHierarchyQuery, LyraTraceSourceSummary } from '../../../data-sources.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import { HierarchySourceRuntimeGate, type HierarchySourceRuntime } from '../../../internal/lazy-hierarchy-source.js';
import { hierarchySourceStyles } from '../../../internal/hierarchy-source-view.styles.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_spanKindAgent, LYRA_DEFAULT_spanKindEmbedding, LYRA_DEFAULT_spanKindLlm, LYRA_DEFAULT_spanKindOther, LYRA_DEFAULT_spanKindRetriever, LYRA_DEFAULT_spanKindTool, LYRA_DEFAULT_spanStartedAtOffset, LYRA_DEFAULT_spanWaterfall, LYRA_DEFAULT_spanWaterfallLimit } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_accessibleLabelSeparator, LYRA_DEFAULT_collapse, LYRA_DEFAULT_durationMilliseconds, LYRA_DEFAULT_durationSeconds, LYRA_DEFAULT_expand, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_statusDenied, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusIncomplete, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess, LYRA_DEFAULT_statusUnknown, LYRA_DEFAULT_treeSourceError, LYRA_DEFAULT_treeSourceSummary } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


const SPAN_WATERFALL_FRAME = literalSetConverter<LyraFrame>(LYRA_FRAME_VALUES, 'plain');
export type { LyraSpan } from '../../../internal/trace-span.js';
export type { TraceTreeSource } from '../trace-tree/trace-tree.class.js';

const SOURCE_QUERY: LyraHierarchyQuery = Object.freeze({ search: '', hiddenKinds: Object.freeze([]) });

const KIND_LABEL_KEY: Record<LyraSpan['kind'], string> = {
  agent: 'spanKindAgent',
  llm: 'spanKindLlm',
  tool: 'spanKindTool',
  retriever: 'spanKindRetriever',
  embedding: 'spanKindEmbedding',
  other: 'spanKindOther',
};
const STATUS_LABEL_KEY: Record<LyraSpan['status'], string> = {
  pending: 'statusPending',
  running: 'statusRunning',
  success: 'statusSuccess',
  error: 'statusError',
  denied: 'statusDenied',
  incomplete: 'statusIncomplete',
  unknown: 'statusUnknown',
};
const STATUS_TONE: Record<LyraSpan['status'], string> = {
  success: 'success',
  error: 'danger',
  denied: 'warning',
  running: 'accent',
  pending: 'neutral',
  incomplete: 'neutral',
  unknown: 'neutral',
};

interface ViewWindow {
  start: number;
  end: number;
}

interface BarGeometry {
  startPct: number;
  widthPct: number;
  visible: boolean;
}

const WATERFALL_VIRTUAL_THRESHOLD = 1_000;
const WATERFALL_DEFAULT_ROW_HEIGHT = 36;
const WATERFALL_DEFAULT_VIEWPORT = 600;
const WATERFALL_OVERSCAN = 8;
const WATERFALL_MS_OPTIONS: Intl.NumberFormatOptions = Object.freeze({ maximumFractionDigits: 0 });
const WATERFALL_SEC_OPTIONS: Intl.NumberFormatOptions = Object.freeze({ maximumFractionDigits: 1 });

interface WaterfallRowRenderContext {
  readonly firstId: string | undefined;
  readonly msFormat: Intl.NumberFormat;
  readonly secFormat: Intl.NumberFormat;
  readonly zeroMs: string;
  readonly separator: string;
  readonly kindLabels: Partial<Record<LyraSpan['kind'], string>>;
  readonly statusLabels: Partial<Record<LyraSpan['status'], string>>;
}

interface LegacyBarProjection {
  readonly spans: readonly LyraSpan[];
  readonly view: ViewWindow;
  readonly geometry: readonly BarGeometry[];
  readonly visible: readonly LyraSpan[];
  readonly visibleIndexes: ReadonlyMap<string, number>;
  readonly rowIndexById: ReadonlyMap<string, number>;
}

export interface LyraSpanWaterfallEventMap {
  'lr-span-select': CustomEvent<{ spanId: string }>;
}

/**
 * `<lr-span-waterfall>` — the horizontal-timeline projection of the same
 * `LyraSpan[]` `<lr-trace-tree>` consumes: a time axis, one row per span
 * in start order, status-toned bars (Langfuse timeline / Temporal
 * event-history style).
 *
 * Public collection properties take bounded readonly snapshots. `spans` keeps admitted item
 * identities only long enough for the shared descriptor-safe projection to copy its closed
 * display schema; later rendering never re-reads an admitted source row. Create a new collection
 * and reassign it after changes; mutating the assigned array does not update the view.
 *
 * The time axis always scales to the whole trace, including spans the row ceiling drops, so a
 * truncated tail never stretches the surviving bars across the track.
 *
 * With treeSource defined, provider preorder and child metadata replace local sorting/topology.
 * The required global summary supplies the default axis; explicit time-window overrides remain
 * available. Source rows own focus/activation; their bars are presentation rather than a second
 * button. Provider expansion does not introduce an additional public event.
 *
 * @csspart source-list - Bounded provider virtual viewport.
 * @csspart source-row - Provider tree item, activation and focus owner.
 * @csspart source-label - Provider row presentation.
 * @csspart source-toggle - Provider expansion or retry control.
 * @csspart source-status - Localized provider loading, count or empty state.
 * @csspart source-error - Localized provider failure.
 * @customElement lr-span-waterfall
 * @event lr-span-select - `detail: { spanId }` — a bar/row was activated (click, Enter, Space).
 * @csspart base - The root wrapper.
 * @csspart axis - The time-ruler row, hidden when `without-axis` is set.
 * @csspart tick - One axis tick mark.
 * @csspart tick-label - An axis tick's formatted duration label.
 * @csspart row - One span's row.
 * @csspart name - The span's name (the row's name gutter).
 * @csspart bar-track - The bar's positioning track.
 * @csspart bar - The status-toned bar; presentation only in provider mode. In legacy mode, the interactive, focusable bar (`role` via `<button>`), with the
 *   shared `--lr-icon-button-size` minimum target in both axes even when its duration would paint
 *   more narrowly.
 * @csspart meta - Secondary row info (status/duration), always rendered: beside the bar when wide, under it when narrow.
 * @csspart status-text - The visible status label.
 * @csspart duration - The formatted duration text.
 * @csspart empty - The empty-state message shown when `spans` is empty.
 * @csspart limit - Localized shown/source count when the span projection or 10,000-input ceiling is reached.
 * @cssprop [--lr-span-waterfall-name-width=8rem] - Width of the name gutter column.
 * @cssprop [--lr-span-waterfall-stripe-speed=var(--lr-duration-ambient)] - Animation duration for a
 *   `running` span's striped bar. The fallback is the bare-duration `--lr-duration-ambient`, not the
 *   `--lr-transition-ambient` duration+easing shorthand, which would be invalid in an
 *   `animation-duration` slot.
 * @cssprop [--lr-span-waterfall-row-active-bg=var(--lr-color-brand-quiet)] - Background of the active
 *   (`activeSpanId`) row. Shadow Parts forbids an attribute selector after `::part()`, so the active
 *   row could otherwise only be restyled by hijacking the library-wide `--lr-color-brand-quiet` token.
 * @cssprop [--lr-span-waterfall-row-active-color=var(--lr-color-text)] - Status and duration text colour
 *   of the active row.
 * @cssprop [--lr-span-waterfall-success-color=var(--lr-color-success)] - Success bar fill.
 * @cssprop [--lr-span-waterfall-error-color=var(--lr-color-danger)] - Error bar fill.
 * @cssprop [--lr-span-waterfall-denied-color=var(--lr-color-warning)] - Denied bar fill.
 * @cssprop [--lr-span-waterfall-running-color=var(--lr-color-brand)] - Running stripe foreground.
 * @cssprop [--lr-span-waterfall-running-stripe-color=var(--lr-color-brand-quiet)] - Running stripe background.
 * @cssprop [--lr-span-waterfall-pending-border-color=var(--lr-color-border-strong)] - Pending bar border.
 * @status stable
 * @since 4.0.0
 */
export class LyraSpanWaterfall extends LyraElement<LyraSpanWaterfallEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    accessibleLabelSeparator: LYRA_DEFAULT_accessibleLabelSeparator,
    collapse: LYRA_DEFAULT_collapse,
    durationMilliseconds: LYRA_DEFAULT_durationMilliseconds,
    durationSeconds: LYRA_DEFAULT_durationSeconds,
    expand: LYRA_DEFAULT_expand,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    spanKindAgent: LYRA_DEFAULT_spanKindAgent,
    spanKindEmbedding: LYRA_DEFAULT_spanKindEmbedding,
    spanKindLlm: LYRA_DEFAULT_spanKindLlm,
    spanKindOther: LYRA_DEFAULT_spanKindOther,
    spanKindRetriever: LYRA_DEFAULT_spanKindRetriever,
    spanKindTool: LYRA_DEFAULT_spanKindTool,
    spanStartedAtOffset: LYRA_DEFAULT_spanStartedAtOffset,
    spanWaterfall: LYRA_DEFAULT_spanWaterfall,
    spanWaterfallLimit: LYRA_DEFAULT_spanWaterfallLimit,
    statusDenied: LYRA_DEFAULT_statusDenied,
    statusError: LYRA_DEFAULT_statusError,
    statusIncomplete: LYRA_DEFAULT_statusIncomplete,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
    statusUnknown: LYRA_DEFAULT_statusUnknown,
    treeSourceError: LYRA_DEFAULT_treeSourceError,
    treeSourceSummary: LYRA_DEFAULT_treeSourceSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private _frame: LyraFrame = 'plain';
  private _size: LyraSize = 'm';

  /** Outer frame. Defaults to `plain`.
   *  @default 'plain' */
  @property({ reflect: true, converter: SPAN_WATERFALL_FRAME })
  get frame(): LyraFrame {
    return this._frame;
  }
  set frame(next: LyraFrame) {
    const normalized = SPAN_WATERFALL_FRAME.normalizeReflected(this, 'frame', next);
    const previous = this._frame;
    if (previous === normalized) return;
    this._frame = normalized;
    this.requestUpdate('frame', previous);
  }

  /** Layout density. Small sizes use compact spacing.
   *  @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize {
    return this._size;
  }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const previous = this._size;
    if (previous === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', previous);
  }

  constructor() {
    super();
    this.requestUpdate('frame', undefined);
    this.requestUpdate('size', undefined);
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['spans']);
  /** Span sources can carry opaque provider metadata; the shared normalizer copies only its closed
   * display schema once, so cloning each whole source record would both lose opaque identity and
   * create an unsafe second traversal. */
  protected static override readonly identityCollectionProperties = Object.freeze(['spans']);

  static override styles = [LyraElement.styles, hierarchySourceStyles, styles];

  private _treeSource: TraceTreeSource | undefined = undefined;
  private sourceVersion = 0;
  private sourcePaintVersion = 0;
  private sourceWrapper?: LyraHierarchySource<LyraSpan, LyraHierarchyQuery>;
  private readonly sourceSummaries = new WeakMap<object, Readonly<LyraTraceSourceSummary> & { readonly current: () => boolean }>();
  private sourceAnnouncement?: string;
  private sourceReveal?: readonly [number, string];
  private provider?: HierarchySourceController<LyraSpan>;
  // Source mode loads its provider controller, view and virtualized list on first use.
  /** Paints the provider-backed rows from the lazily loaded hierarchy source view.
   * @renderController HierarchySourceRuntimeGate */
  private readonly sourceRuntime = new HierarchySourceRuntimeGate(this, () => import('../../lr-virtual-list.js'));
  private get sourceControl(): HierarchySourceController<LyraSpan> | undefined {
    const runtime = this.sourceRuntime.runtime;
    return runtime && (this.provider ??= new runtime.controller.HierarchySourceController(this, {
      normalize: (value, key) => this.normalizeSourceSpan(value, key),
      payload: { maxUnits: 2_000_000, maxRowUnits: 65_536,
        unitsOf: span => span.id.length + span.name.length },
      onChange: () => { const old = this.sourcePaintVersion++; this.requestUpdate('sourcePaintVersion', old); },
      accepted: (action) => {
        if (action.type === 'select') this.emit('lr-span-select', { spanId: action.key });
      },
    }));
  }
  /** Immutable provider preorder; defined sources win over spans, even when invalid.
   * Four 100-row pages and one focused row are retained; at most 301 rows mount.
   * Provider metadata owns topology and selection, and summary owns the complete timing extent.
   * Reassign or requestUpdate() after changing revision. Unset restores legacy spans.
   * @default undefined */
  @property({ attribute: false })
  get treeSource(): TraceTreeSource | undefined { return this._treeSource; }
  set treeSource(value: TraceTreeSource | undefined) {
    const previous = this._treeSource;
    if (value === undefined && previous === undefined) return;
    this._treeSource = value;
    this.sourceVersion++;
    this.sourceReveal = undefined;
    this.sourceWrapper = undefined;
    this.syncSource(true);
    this.requestUpdate('treeSource', previous);
  }

  /** Reveal and focus a full-source key; false when absent, disabled or superseded. */
  revealSourceKey(key: string): Promise<boolean> {
    const source = this._treeSource;
    return this.sourceRuntime.reveal(key, () => source !== undefined && this._treeSource === source, () => this.sourceControl, () => this.syncSource());
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return this.sourceRuntime.settled(() => super.getUpdateComplete());
  }

  private syncSource(force = false): void {
    const source = this._treeSource;
    const runtime = this.sourceRuntime.runtime;
    if (source !== undefined && !runtime) {
      this.sourceRuntime.request(() => this._treeSource !== undefined);
      return;
    }
    if (source !== undefined && runtime) this.sourceWrapper ??= this.wrapSource(runtime, source);
    const control = this.sourceWrapper === undefined ? this.provider : this.sourceControl;
    control?.update(this.sourceWrapper, this.effectiveLocale, force,
      SOURCE_QUERY);
  }

  private wrapSource(runtime: HierarchySourceRuntime, source: TraceTreeSource): LyraHierarchySource<LyraSpan, LyraHierarchyQuery> {
    return runtime.summary.createHierarchySummarySource(this, source, {
      captureBinding: () => {
        const version = this.sourceVersion;
        return () => this._treeSource === source && this.sourceVersion === version;
      },
      summary: runtime.summary.traceSourceSummary,
      accepted: (rows, summary, current) => this.sourceSummaries.set(rows, Object.freeze({ ...summary, current })),
      changedMessage: 'Trace source changed',
      rangeChangedMessage: 'Trace range changed',
      navigationChangedMessage: 'Trace navigation changed',
    });
  }

  private normalizeSourceSpan(value: unknown, key: string): LyraSpan {
    const source = this.treeSource;
    const version = this.sourceVersion;
    const control = this.sourceControl!;
    const { controller: { hierarchyKey, hierarchyText }, summary: { hierarchySourceFieldReader, captureHierarchyRowAuthority } } = this.sourceRuntime.runtime!;
    const projection = control.projection;
    const accepted = projection ? this.sourceSummaries.get(projection.rows) : undefined;
    const field = hierarchySourceFieldReader(value, captureHierarchyRowAuthority(this, control,
      () => this.treeSource === source && this.sourceVersion === version && this.sourceControl === control,
      accepted?.current), 'Trace source changed');
    const id = hierarchyKey(field('id'));
    if (id !== key) throw new TypeError('Trace key mismatch');
    const startMs = field('startMs');
    const endMs = field('endMs');
    if (typeof startMs !== 'number' || !Number.isFinite(startMs) || startMs < 0 ||
      (endMs !== undefined && (typeof endMs !== 'number' || !Number.isFinite(endMs) || endMs < startMs)))
      throw new TypeError('Invalid span timing');
    return Object.freeze({ id, name: hierarchyText(field('name')), kind: normalizeLyraSpanKind(field('kind')),
      status: normalizeLyraSpanStatus(field('status')), startMs, ...(endMs === undefined ? {} : { endMs }),
    });
  }

  override requestUpdate(name?: PropertyKey, oldValue?: unknown): void {
    if (this._treeSource !== undefined && name === undefined) {
      this.sourceVersion++;
      this.sourceReveal = undefined;
      this.syncSource(true);
    }
    super.requestUpdate(name, oldValue);
  }

  private sourceSummary(): string {
    const control = this.sourceControl;
    const summary = control && this.sourceRuntime.runtime!.summary.hierarchySourceSummary(control.projection, this.effectiveLocale);
    return summary ? this.localize('treeSourceSummary', undefined, summary) : '';
  }

  private updateSourceEffects(): void {
    const source = this.treeSource;
    const binding = this.sourceWrapper;
    const version = this.sourceVersion;
    const control = this.sourceControl;
    if (!control) return;
    const { captureHierarchySourceEffects, applyHierarchySourceEffects, revealActiveHierarchyKey } = this.sourceRuntime.runtime!.summary;
    const snapshot = captureHierarchySourceEffects(this, control,
      () => this.treeSource === source && this.sourceWrapper === binding && this.sourceVersion === version);
    if (!snapshot.current()) return;
    const status = applyHierarchySourceEffects(snapshot, {
      errorText: () => this.localize('treeSourceError'),
      loadingText: () => this.localize('loading'),
      summary: () => this.sourceSummary(),
      announce: text => this.announcements.announcePolite(text),
      rowsTransition: (state, message) => this.announcements.transition('source-rows', state, message),
    }, this.sourceAnnouncement);
    if (status === undefined) return;
    this.sourceAnnouncement = status;
    this.sourceReveal = revealActiveHierarchyKey(control, snapshot, () => this.activeSpanId, this.sourceReveal);
  }



  /** Identical contract to `<lr-trace-tree>.spans`; rows sort by `startMs` (ties keep array order).
   * Retains the first 10,000 source entries by identity; the closed span projection avoids the
   * shared 50,000-value deep-copy budget. The default rendered window remains 500 spans.
   *  The controlled `activeSpanId` reserves a position inside the projected window. Foreign
   *  runtime `kind` values normalize to `'other'`; unrecognized `status` values normalize to
   *  `'unknown'`, while absent `status` values normalize to `'pending'`. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) spans: readonly LyraSpan[] = [];
  /** Controlled id of the active span; `null` means none. */
  @property({ attribute: 'active-span-id' }) activeSpanId: string | null = null;
  /** Visible time window in trace-relative ms (same non-negative, trace-relative vocabulary as
   *  `LyraSpan.startMs`/`endMs` -- never a wall-clock timestamp). Both `null` (the default) fits
   *  the whole trace; a non-null NaN (e.g. an unparsable attribute) is normalized the same way as
   *  `null` by `viewWindow()` rather than poisoning the axis/bar math with NaN. */
  @property({ converter: blankNumberConverter(null), attribute: 'view-start-ms' }) viewStartMs: number | null = null;
  /** End of the visible time window in trace-relative milliseconds; `null` fits the whole trace. */
  @property({ converter: blankNumberConverter(null), attribute: 'view-end-ms' }) viewEndMs: number | null = null;
  /** Hides the time-ruler row (`[part="axis"]`). */
  @property({ type: Boolean, attribute: 'without-axis' }) withoutAxis = false;
  /** Accessible name of the list. Omission localizes the default; any supplied string, including
   *  `''`, is used verbatim. A host `aria-label` wins. */
  @property() label?: string;

  private focusedId: string | null = null;
  @state() private virtualScrollOffset = 0;
  private virtualRowSize = WATERFALL_DEFAULT_ROW_HEIGHT;
  private virtualRowMeasured = false;
  private virtualViewportSize = WATERFALL_DEFAULT_VIEWPORT;
  private virtualScroller: HTMLElement | Window | null = null;
  private virtualRafId = 0;
  /** Maximum array-mode span rows, clamped to 1–5000. The active span retains its place. */
  @property({ converter: blankNumberConverter(500), attribute: 'max-nodes' }) maxNodes = 500;

  private sortedLimit = 0;
  private sortedSource?: readonly LyraSpan[];
  private sortedActiveSpanId: string | null = null;
  private sortedProjection?: readonly LyraSpan[];
  private sortedCache: readonly LyraSpan[] = [];
  private sortedCacheTruncated = false;
  /** Trace extent measured before the projection cap, so a truncated tail cannot shrink the axis. */
  private sortedCacheExtentEndMs = 0;
  private axisSignature = '';
  private readonly axisPassKey = {};
  private axisObserver?: ResizeObserver;
  private observedAxis?: Element;
  private observedAxisLabels = new Set<Element>();
  private lastFittedWidths = new WeakMap<Element, number>();
  private legacyProjection?: LegacyBarProjection;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private limitAnnouncementInitialized = false;
  private previouslyTruncated = false;

  override connectedCallback(): void {
    super.connectedCallback();
    this.renderRoot?.addEventListener('focus', this.onRenderRootFocus, true);
    this.limitAnnouncementInitialized = this.hasUpdated;
    this.previouslyTruncated = this.sortedCacheTruncated;
    // Disconnect invalidates the listeners captured by the previous legacy render.
    if (this.hasUpdated && this.treeSource === undefined) this.requestUpdate('sourceVersion');
    if (this.hasUpdated) {
      this.observeAxis();
      this.fitAxisLabelsWhenStale();
    }
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.renderRoot.addEventListener('focus', this.onRenderRootFocus, true);
  }

  override disconnectedCallback(): void {
    this.renderRoot?.removeEventListener('focus', this.onRenderRootFocus, true);
    this.detachWaterfallScroll();
    this.virtualRowMeasured = false;
    this.sourceVersion++;
    this.sourceReveal = undefined;
    this.sourceAnnouncement = undefined;
    this.axisObserver?.disconnect();
    this.axisObserver = undefined;
    this.observedAxis = undefined;
    this.observedAxisLabels.clear();
    this.lastFittedWidths = new WeakMap();
    this.axisSignature = '';
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.virtualRowMeasured = false;
    this.sourceVersion++;
    this.sourceReveal = undefined;
    this.sourceAnnouncement = undefined;
    this.provider?.adopted();
    this.syncSource(true);
  }

  private sortedSpans(): readonly LyraSpan[] {
    const limit = Math.max(1, Math.min(5000, finiteCount(this.maxNodes, 500)));
    if (this.sortedLimit === limit && this.sortedSource === this.spans && this.sortedActiveSpanId === this.activeSpanId) return this.sortedCache;
    this.sortedLimit = limit;
    this.sortedSource = this.spans;
    this.sortedActiveSpanId = this.activeSpanId;
    const projection = projectLyraSpans(this.spans, this.activeSpanId, limit);
    this.sortedCacheTruncated = projection.truncated || publicCollectionTruncation(this, 'spans') !== undefined;
    this.sortedCacheExtentEndMs = projection.extentEndMs;
    if (this.sortedProjection === projection.spans) return this.sortedCache;
    this.sortedProjection = projection.spans;
    const source = projection.spans;
    let ordered = true;
    for (let index = 1; index < source.length; index += 1) {
      if (source[index - 1]!.startMs > source[index]!.startMs) {
        ordered = false;
        break;
      }
    }
    this.sortedCache = ordered ? source : source.slice().sort((a, b) => a.startMs - b.startMs);
    return this.sortedCache;
  }

  private viewWindow(): ViewWindow {
    const projection = this.provider?.projection;
    const summary = this.treeSource !== undefined && projection ? this.sourceSummaries.get(projection.rows) : undefined;
    if (this.treeSource === undefined) this.sortedSpans();
    const fallbackStart = summary?.startMs ?? 0;
    const fallbackEnd = summary?.endMs ?? (this.treeSource === undefined ? Math.max(finiteNumber(this.sortedCacheExtentEndMs, 0), 1) : 1);
    // `null` means "fit the whole trace"; a non-null-but-NaN value (a bad attribute) falls back
    // to that same default instead of flowing NaN into axis or bar geometry. Both bounds are
    // trace-relative ms, so never negative (min 0), mirroring `LyraSpan.startMs`'s own contract.
    const start = this.viewStartMs == null
      ? fallbackStart
      : finiteRange(this.viewStartMs, fallbackStart, 0, Number.MAX_SAFE_INTEGER - 1);
    const end = this.viewEndMs == null
      ? fallbackEnd
      : finiteRange(this.viewEndMs, fallbackEnd, 0, Number.MAX_SAFE_INTEGER);
    // A caller-supplied window with end <= start (inverted or degenerate) still needs *some*
    // positive width to render/position bars sanely -- widen to a minimal 1ms window rather than
    // swapping start/end (unlike `<lr-time-range>`'s handle-drag case, swapping here would
    // silently reverse which side of the timeline is being viewed).
    return { start, end: end > start ? end : start + 1 };
  }

  private barGeometry(span: LyraSpan, view: ViewWindow): BarGeometry {
    const endMs = span.endMs ?? (span.status === 'running' ? view.end : span.startMs);
    const visible = span.startMs <= view.end && endMs >= view.start;
    const clampedStart = Math.max(view.start, span.startMs);
    const clampedEnd = Math.min(view.end, Math.max(endMs, span.startMs));
    const startPct = finiteRatio(clampedStart, view.start, view.end) * 100;
    const endPct = finiteRatio(clampedEnd, view.start, view.end) * 100;
    return { startPct, widthPct: Math.max(0, endPct - startPct), visible };
  }

  private projectLegacyBars(): LegacyBarProjection {
    const spans = this.sortedSpans();
    const view = this.viewWindow();
    const previous = this.legacyProjection;
    if (previous?.spans === spans && previous.view.start === view.start && previous.view.end === view.end) return previous;

    const length = spans.length;
    const visible: LyraSpan[] = [];
    const visibleIndexes = new Map<string, number>();
    const rowIndexById = new Map<string, number>();
    const geometry = new Array<BarGeometry>(length);
    for (let index = 0; index < length; index += 1) {
      const span = spans[index]!;
      const bar = this.barGeometry(span, view);
      geometry[index] = bar;
      rowIndexById.set(span.id, index);
      if (bar.visible) {
        visibleIndexes.set(span.id, visible.length);
        visible.push(span);
      }
    }
    this.legacyProjection = { spans, view, geometry, visible, visibleIndexes, rowIndexById };
    return this.legacyProjection;
  }

  private formatDuration(ms: number, ctx?: WaterfallRowRenderContext): string {
    const duration = durationMessageValue(ms);
    const seconds = duration.key === 'durationSeconds';
    const formatter = ctx
      ? (seconds ? ctx.secFormat : ctx.msFormat)
      : getNumberFormat(this.effectiveLocale, seconds ? WATERFALL_SEC_OPTIONS : WATERFALL_MS_OPTIONS);
    return this.localize(seconds ? 'durationSeconds' : 'durationMilliseconds', undefined, {
      value: formatter.format(duration.value),
    });
  }

  private projectionLimitText(): string {
    const number = getNumberFormat(this.effectiveLocale);
    return this.localize('spanWaterfallLimit', undefined, {
      shown: number.format(this.sortedCache.length),
      total: number.format(publicCollectionTruncation(this, 'spans')?.source ?? this.spans.length),
    });
  }

  private syncTabStop(id: string): HTMLElement | null {
    this.focusedId = id;
    const next = this.renderedBarById(id);
    if (!next || next.hidden) return null;
    for (const bar of this.renderRoot.querySelectorAll<HTMLElement>('[part="bar"][tabindex="0"]')) {
      if (bar !== next) bar.setAttribute('tabindex', '-1');
    }
    next.setAttribute('tabindex', '0');
    return next;
  }

  private focusRow(span: LyraSpan): void {
    const projection = this.projectLegacyBars();
    if (projection.spans.length > WATERFALL_VIRTUAL_THRESHOLD) {
      const rowIndex = projection.rowIndexById.get(span.id);
      if (rowIndex !== undefined) this.revealWaterfallRow(rowIndex, projection.spans.length);
      const bar = this.syncTabStop(span.id);
      if (bar) {
        bar.focus();
        return;
      }
      const version = this.sourceVersion;
      void this.updateComplete.then(() => {
        if (this.isConnected && this.treeSource === undefined && this.sourceVersion === version && this.focusedId === span.id) {
          this.syncTabStop(span.id)?.focus();
        }
      });
      return;
    }
    this.syncTabStop(span.id)?.focus();
  }

  private selectRow(id: string): void {
    if (this.treeSource !== undefined || !this.isConnected) return;
    this.syncTabStop(id);
    this.emit('lr-span-select', { spanId: id });
  }

  private readonly onBaseClick = (event: MouseEvent): void => {
    if (
      !this.isConnected ||
      this.treeSource !== undefined ||
      !isElementNode(event.currentTarget) ||
      !event.currentTarget.isConnected ||
      event.currentTarget !== this.renderRoot.querySelector('[part="base"]')
    ) return;
    const target = event.target;
    if (!isElementNode(target)) return;
    const bar = target.closest<HTMLButtonElement>('button[part="bar"]');
    const id = bar?.dataset['id'];
    if (id !== undefined) this.selectRow(id);
  };

  private readonly onRenderRootFocus = (event: Event): void => {
    if (!this.isConnected || this.treeSource !== undefined) return;
    const target = event.target;
    if (!isHtmlElement(target) || !target.isConnected) return;
    if (target.getAttribute('part') === 'bar' && target.dataset['id'] !== undefined) {
      this.syncTabStop(target.dataset['id']);
    }
  };

  private findWaterfallScroller(): HTMLElement | Window | null {
    const view = this.ownerDocument.defaultView;
    if (!view) return null;
    for (let node: Element | null = this; node !== null; node = composedParentElement(node)) {
      if (!isHtmlElement(node)) continue;
      const overflowY = view.getComputedStyle(node).overflowY;
      if (overflowY === 'auto' || overflowY === 'scroll') return node;
    }
    return view;
  }

  private syncWaterfallScroll(): void {
    const scroller = this.virtualScroller;
    const count = this.legacyProjection?.spans.length ?? 0;
    const view = this.ownerDocument.defaultView;
    if (!scroller || !view || count <= WATERFALL_VIRTUAL_THRESHOLD) return;
    const isHost = scroller === this;
    const scrollerElement = !isHost && isHtmlElement(scroller) ? scroller : null;
    const viewport = isHost
      ? this.clientHeight || WATERFALL_DEFAULT_VIEWPORT
      : scrollerElement
        ? scrollerElement.clientHeight || WATERFALL_DEFAULT_VIEWPORT
        : view.innerHeight || WATERFALL_DEFAULT_VIEWPORT;
    const scrollTop = isHost
      ? this.scrollTop
      : scrollerElement
        ? Math.max(0, scrollerElement.getBoundingClientRect().top - this.getBoundingClientRect().top)
        : Math.max(0, -this.getBoundingClientRect().top);
    this.virtualViewportSize = viewport;
    const maxOffset = Math.max(0, count * this.virtualRowSize - viewport);
    const clamped = Math.min(maxOffset, Math.max(0, scrollTop));
    if (Math.abs(clamped - this.virtualScrollOffset) >= this.virtualRowSize) {
      this.virtualScrollOffset = clamped;
    }
  }

  private readonly onWaterfallScroll = (): void => {
    if (this.virtualRafId !== 0) return;
    const view = this.ownerDocument.defaultView;
    if (!view?.requestAnimationFrame) return;
    this.virtualRafId = view.requestAnimationFrame(() => {
      this.virtualRafId = 0;
      if (this.isConnected && this.treeSource === undefined) this.syncWaterfallScroll();
    });
  };

  private attachWaterfallScroll(): void {
    const scroller = this.findWaterfallScroller();
    if (scroller === this.virtualScroller) return;
    this.detachWaterfallScroll();
    if (!scroller) return;
    this.virtualScroller = scroller;
    scroller.addEventListener('scroll', this.onWaterfallScroll, { passive: true });
  }

  private detachWaterfallScroll(): void {
    if (this.virtualRafId !== 0) {
      this.ownerDocument.defaultView?.cancelAnimationFrame(this.virtualRafId);
      this.virtualRafId = 0;
    }
    if (this.virtualScroller) {
      this.virtualScroller.removeEventListener('scroll', this.onWaterfallScroll);
      this.virtualScroller = null;
    }
  }

  private revealWaterfallRow(index: number, count: number): void {
    const win = rowWindow({
      scrollTop: this.virtualScrollOffset,
      viewport: this.virtualViewportSize,
      rowSize: this.virtualRowSize,
      count,
      overscan: WATERFALL_OVERSCAN,
    });
    if (index >= win.start && index < win.endExclusive) return;
    this.virtualScrollOffset = Math.max(0, index * this.virtualRowSize - Math.floor(this.virtualViewportSize / 2));
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e)) return;
    if (this.treeSource !== undefined || e.currentTarget !== this.renderRoot.querySelector('[role=list]')) return;
    const { visible: rows, visibleIndexes } = this.projectLegacyBars();
    if (rows.length === 0) return;
    const idx = visibleIndexes.get(this.focusedId ?? '') ?? 0;
    const next = resolveListMove(e.key, {
      count: rows.length, current: idx, orientation: 'vertical', wrap: false, clamp: true, backwardFromMissing: 'first',
    });
    if (next !== null) {
      e.preventDefault();
      // resolveListMove() returns an index within `count`.
      this.focusRow(rows[next]!);
      return;
    }
    switch (e.key) {
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (isRepeatedActivationKey(e)) return;
        // safe: rows is non-empty (guarded above) and idx is clamped to [0, rows.length-1].
        this.selectRow(rows[idx]!.id);
        break;
      default:
        return;
    }
  };

  /** Id of the row that held focus before the current update; `null` when focus was outside. */
  private focusedBefore: string | null | undefined = null;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const held = captureComposedFocusRepair(this, this);
    this.focusedBefore = held && held.activeElement.closest<HTMLElement>('[data-id]')?.dataset['id'];
    if (this.treeSource !== undefined) {
      this.syncSource();
      this.detachWaterfallScroll();
      return;
    }
    if (changed.has('treeSource')) {
      this.sourceAnnouncement = undefined;
      this.sourceReveal = undefined;
      changed.set('spans', undefined);
    }
    if (
      changed.has('spans')
      || changed.has('maxNodes')
      || changed.has('viewStartMs')
      || changed.has('viewEndMs')
      || changed.has('activeSpanId')
    ) {
      const { spans, visible, visibleIndexes, rowIndexById } = this.projectLegacyBars();
      if (this.focusedId == null || !visibleIndexes.has(this.focusedId)) {
        this.focusedId = this.activeSpanId && visibleIndexes.has(this.activeSpanId) ? this.activeSpanId : (visible[0]?.id ?? null);
      }
      if (changed.has('activeSpanId') && this.activeSpanId && visibleIndexes.has(this.activeSpanId)) {
        this.focusedId = this.activeSpanId;
      }
      if (spans.length <= WATERFALL_VIRTUAL_THRESHOLD) {
        if (this.virtualScrollOffset !== 0) this.virtualScrollOffset = 0;
      } else if (changed.has('activeSpanId') && this.activeSpanId) {
        const activeRowIndex = rowIndexById.get(this.activeSpanId);
        if (activeRowIndex !== undefined) this.revealWaterfallRow(activeRowIndex, spans.length);
      }
    }
  }

  private renderedBarById(id: string): HTMLElement | null {
    const ownerCss = this.ownerDocument.defaultView?.CSS;
    if (typeof ownerCss?.escape === 'function') {
      return this.renderRoot.querySelector<HTMLElement>(`[data-id="${ownerCss.escape(id)}"]`);
    }
    return (
      Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[data-id]')).find(
        (element) => element.dataset['id'] === id,
      ) ?? null
    );
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.focusedBefore !== null && this.treeSource === undefined) {
      // Scrolling remounts the focused row outside the window; focusing it must not undo the scroll.
      restoreComposedFocus(this, true, this.renderRoot.querySelector<HTMLElement>('[part="bar"][tabindex="0"]'), {
        preventScroll: this.focusedBefore === this.focusedId,
      });
    }
    if (this.treeSource !== undefined) {
      const version = this.sourceVersion;
      this.updateSourceEffects();
      if (version !== this.sourceVersion || this.treeSource === undefined || !this.isConnected) return;
      this.observeAxis();
      this.fitAxisLabelsWhenStale();
      return;
    }
    const version = this.sourceVersion;
    const owner = this.ownerDocument;
    const current = () => this.isConnected && this.ownerDocument === owner && this.sourceVersion === version && this.treeSource === undefined;
    const rowCount = this.legacyProjection?.spans.length ?? 0;
    if (rowCount > WATERFALL_VIRTUAL_THRESHOLD) {
      this.attachWaterfallScroll();
      if (!this.virtualRowMeasured) {
        const firstRow = this.renderRoot.querySelector<HTMLElement>('[part="row"]');
        if (firstRow && firstRow.offsetHeight > 0) {
          const resized = this.virtualRowSize !== firstRow.offsetHeight;
          this.virtualRowSize = firstRow.offsetHeight;
          this.virtualRowMeasured = true;
          // The spacers were sized with the default row height; correct the scroll range at once.
          if (resized) void this.updateComplete.then(() => { this.requestUpdate(); });
        }
      }
    } else if (this.virtualScroller) {
      this.detachWaterfallScroll();
    }
    if (changed.has('activeSpanId') && this.activeSpanId) {
      const bar = this.renderedBarById(this.activeSpanId);
      if (bar && !bar.hidden) {
        const ownerWindow = bar.ownerDocument.defaultView;
        const behavior = ownerWindow ? motionScrollBehavior(this) : 'instant';
        bar.scrollIntoView({ block: 'nearest', behavior });
      }
    }
    if (this.limitAnnouncementInitialized && this.sortedCacheTruncated && !this.previouslyTruncated) {
      const message = this.projectionLimitText();
      if (!current()) return;
      this.announcements.announcePolite(message);
      if (!current()) return;
    }
    this.limitAnnouncementInitialized = true;
    this.previouslyTruncated = this.sortedCacheTruncated;
    this.observeAxis();
    this.fitAxisLabelsWhenStale();
  }

  /** Coalesces content, mount, and ResizeObserver axis-label measurements into the document's
   *  shared read-then-write layout pass. */
  private scheduleAxisLabelFit(knownRtl?: boolean): void {
    if (!this.isConnected) return;
    requestLayoutPass(this.ownerDocument, this.axisPassKey, () => this.fitAxisLabels(knownRtl));
  }

  /** Remeasure content changes in the next shared layout pass. The observer handles later layout
   *  and font changes through the same coalesced pass key. */
  private fitAxisLabelsWhenStale(): void {
    if (!this.observedAxis) return;
    const view = this.viewWindow();
    const rtl = this.effectiveDirection === 'rtl';
    const axisSignature = `${view.start}|${view.end}|${this.effectiveLocale}|${rtl ? 'rtl' : 'ltr'}`;
    if (axisSignature === this.axisSignature) return;
    this.axisSignature = axisSignature;
    this.scheduleAxisLabelFit(rtl);
  }

  private observeAxis(): void {
    if (!this.isConnected) return;
    const axis = this.renderRoot.querySelector('[part="axis"]') ?? undefined;
    if (axis !== this.observedAxis) {
      this.axisObserver?.disconnect();
      this.axisObserver = undefined;
      this.observedAxis = axis;
      this.observedAxisLabels.clear();
      this.axisSignature = '';
      const owner = this.ownerDocument.defaultView;
      const ResizeObserverCtor = owner?.ResizeObserver;
      if (axis && ResizeObserverCtor) {
        const observer = new ResizeObserverCtor((entries) => {
          if (!this.isConnected || this.ownerDocument.defaultView !== owner || this.axisObserver !== observer) return;
          if (entries.length > 0 && entries.every((entry) => {
            if (!entry?.target) return false;
            const previous = this.lastFittedWidths.get(entry.target);
            if (previous === undefined) return false;
            const current = entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect?.width;
            return current !== undefined && Math.abs(current - previous) <= 0.5;
          })) return;
          this.scheduleAxisLabelFit();
        });
        this.axisObserver = observer;
        observer.observe(axis);
      }
    }
    const observer = this.axisObserver;
    if (!axis || !observer) return;
    const labels = new Set(axis.querySelectorAll('[part="tick-label"]'));
    for (const label of this.observedAxisLabels) if (!labels.has(label)) observer.unobserve(label);
    for (const label of labels) if (!this.observedAxisLabels.has(label)) observer.observe(label);
    this.observedAxisLabels = labels;
  }

  /** Re-anchors a tick label that would leave the axis at its inline-end edge and hides any label
   *  that would overprint its neighbour; the terminal label wins over the interior label it collides
   *  with. Reads all geometry once before returning the batched attribute writes, so clamping never
   *  forces a second layout pass. */
  private fitAxisLabels(knownRtl?: boolean): (() => void) | undefined {
    if (!this.isConnected) return undefined;
    const axis = this.renderRoot.querySelector<HTMLElement>('[part="axis"]');
    if (!axis) return undefined;
    const ticks = Array.from(axis.querySelectorAll<HTMLElement>('[part="tick"]'));
    const labels = ticks.map((tick) => tick.querySelector<HTMLElement>('[part="tick-label"]')!);
    const axisRect = axis.getBoundingClientRect();
    if (axisRect.width <= 0 || ticks.length === 0) return undefined;
    const rtl = knownRtl ?? (this.effectiveDirection === 'rtl');
    // Inline position runs right-to-left under rtl; normalise so start <= end along the inline axis.
    const span = (rect: DOMRect) => (rtl ? { start: -rect.right, end: -rect.left } : { start: rect.left, end: rect.right });
    const axisSpan = span(axisRect);
    const tickRects = ticks.map((tick) => tick.getBoundingClientRect());
    const labelRects = labels.map((label) => label.getBoundingClientRect());
    this.lastFittedWidths.set(axis, axisRect.width);
    for (let index = 0; index < labels.length; index += 1) {
      this.lastFittedWidths.set(labels[index]!, labelRects[index]!.width);
    }
    const sampleStyle = labels[0] ? this.ownerDocument.defaultView?.getComputedStyle(labels[0]) : undefined;
    const fontSize = finiteNumber(Number.parseFloat(sampleStyle?.fontSize ?? ''), 10);
    // Require at least 1.5em between adjacent tick labels so an edge-clamped terminal label and
    // its neighbour inside the same compartment never visually merge into one compound timestamp.
    const minGap = Math.max(0, fontSize * 1.5);

    const nextFit = new Array<boolean>(ticks.length);
    const placed: Array<{ index: number; start: number; end: number }> = new Array(ticks.length);
    for (let index = 0; index < ticks.length; index += 1) {
      const tick = ticks[index]!;
      const tickSpan = span(tickRects[index]!);
      const labelSpan = span(labelRects[index]!);
      const labelWidth = labelSpan.end - labelSpan.start;
      const staticEnd = tick.getAttribute('data-edge') === 'end';
      if (staticEnd) {
        nextFit[index] = false;
        placed[index] = { index, start: labelSpan.start, end: labelSpan.end };
        continue;
      }
      // The tick's padding box sits at `tickSpan.end` (border-inline-start only, width 0).
      // Recover the rendered inset padding from whichever side the label currently anchors to,
      // then project both natural and end-fitted spans arithmetically without a second layout read.
      const hadFit = tick.getAttribute('data-fit') === 'end';
      const pad = Math.max(0, hadFit ? tickSpan.end - labelSpan.end : labelSpan.start - tickSpan.end);
      const naturalStart = tickSpan.end + pad;
      const naturalEnd = naturalStart + labelWidth;
      if (naturalEnd > axisSpan.end + 0.5) {
        nextFit[index] = true;
        const fittedEnd = tickSpan.end - pad;
        placed[index] = { index, start: fittedEnd - labelWidth, end: fittedEnd };
      } else {
        nextFit[index] = false;
        placed[index] = { index, start: naturalStart, end: naturalEnd };
      }
    }
    placed.sort((a, b) => a.start - b.start);
    const nextCollapsed = new Array<boolean>(labels.length).fill(false);
    const kept: typeof placed = [];
    placed.forEach((entry, index) => {
      const isTerminal = index === placed.length - 1;
      while (kept.length > 1 && isTerminal && entry.start < kept[kept.length - 1]!.end + minGap) {
        nextCollapsed[kept.pop()!.index] = true;
      }
      const previous = kept[kept.length - 1];
      if (previous && entry.start < previous.end + minGap) {
        nextCollapsed[entry.index] = true;
      } else {
        kept.push(entry);
      }
    });

    return () => {
      if (!this.isConnected) return;
      for (let index = 0; index < ticks.length; index += 1) {
        const tick = ticks[index]!;
        if (nextFit[index]) {
          if (tick.getAttribute('data-fit') !== 'end') tick.setAttribute('data-fit', 'end');
        } else if (tick.hasAttribute('data-fit')) {
          tick.removeAttribute('data-fit');
        }
        const label = labels[index]!;
        if (nextCollapsed[index]) {
          if (!label.hasAttribute('data-collapsed')) label.setAttribute('data-collapsed', '');
        } else if (label.hasAttribute('data-collapsed')) {
          label.removeAttribute('data-collapsed');
        }
      }
    };
  }

  private renderAxis(view: ViewWindow): TemplateResult {
    const rawTicks = boundedTicks(view.start, view.end, niceStep(view.end - view.start, 5), 8)
      .filter((t) => t >= view.start && t <= view.end);
    const ticks = rawTicks.length > 0 ? rawTicks : view.start === view.end ? [view.start] : [view.start, view.end];
    return html`
      <div part="axis" aria-hidden="true">
        ${ticks.map((t) => {
          // finiteRatio() clamps to [0, 1].
          const pct = finiteRatio(t, view.start, view.end) * 100;
          return html`<span
            part="tick"
            data-edge=${pct > 95 ? 'end' : nothing}
            style=${styleMap({ 'inset-inline-start': `${pct}%` })}
            ><span part="tick-label">${this.formatDuration(t)}</span></span
          >`;
        })}
      </div>
    `;
  }

  private buildRowRenderContext(firstId: string | undefined): WaterfallRowRenderContext {
    const locale = this.effectiveLocale;
    const msFormat = getNumberFormat(locale, WATERFALL_MS_OPTIONS);
    return {
      firstId,
      msFormat,
      secFormat: getNumberFormat(locale, WATERFALL_SEC_OPTIONS),
      zeroMs: this.localize('durationMilliseconds', undefined, { value: msFormat.format(0) }),
      separator: this.localize('accessibleLabelSeparator'),
      kindLabels: {},
      statusLabels: {},
    };
  }

  private spanAccessibleLabel(
    span: LyraSpan,
    durationLabel = span.endMs != null ? this.formatDuration(span.endMs - span.startMs) : '',
    ctx?: WaterfallRowRenderContext,
  ): string {
    const kindText = ctx
      ? (ctx.kindLabels[span.kind] ??= this.localize(KIND_LABEL_KEY[span.kind]))
      : this.localize(KIND_LABEL_KEY[span.kind]);
    const statusText = ctx
      ? (ctx.statusLabels[span.status] ??= this.localize(STATUS_LABEL_KEY[span.status]))
      : this.localize(STATUS_LABEL_KEY[span.status]);
    const startText = this.formatDuration(span.startMs, ctx)
      || (ctx ? ctx.zeroMs : this.localize('durationMilliseconds', undefined, { value: 0 }));
    return [
      span.name,
      kindText,
      statusText,
      this.localize('spanStartedAtOffset', undefined, { value: startText }),
      durationLabel,
    ].filter(Boolean).join(ctx ? ctx.separator : this.localize('accessibleLabelSeparator'));
  }

  private renderRow(
    span: LyraSpan,
    { startPct, widthPct, visible }: BarGeometry,
    posInSet: number,
    setSize: number,
    ctx: WaterfallRowRenderContext,
  ): TemplateResult {
    const isActive = this.activeSpanId === span.id;
    const tabbable = visible && (this.focusedId === span.id || (this.focusedId == null && ctx.firstId === span.id));
    const durationLabel = span.endMs != null ? this.formatDuration(span.endMs - span.startMs, ctx) : '';
    const statusText = (ctx.statusLabels[span.status] ??= this.localize(STATUS_LABEL_KEY[span.status]));
    return html`
      <div part="row" role="listitem" aria-posinset=${posInSet} aria-setsize=${setSize} ?data-active=${isActive}>
        <span part="name">${span.name}</span>
        <span part="bar-track">
          <!-- hit-area-exempt: the duration sets the painted width. The button pseudo-element supplies the full track-clamped pointer target. -->
          <button
            part="bar"
            type="button"
            data-id=${span.id}
            data-tone=${STATUS_TONE[span.status]}
            data-status=${span.status}
            ?hidden=${!visible}
            tabindex=${live(tabbable ? '0' : '-1')}
            aria-current=${isActive ? 'true' : 'false'}
            aria-label=${this.spanAccessibleLabel(span, durationLabel, ctx)}
            style=${styleMap({ '--_lr-span-waterfall-start': `${startPct}%`, '--_lr-span-waterfall-width': `${widthPct}%` })}
          ></button>
        </span>
        <span part="meta">
          <span part="status-text" data-status=${span.status}>${statusText}</span>
          ${durationLabel ? html`<span part="duration">${durationLabel}</span>` : nothing}
        </span>
      </div>
    `;
  }

  private renderLegacyRows(projection: LegacyBarProjection, ctx: WaterfallRowRenderContext): TemplateResult {
    const { spans: rows, geometry, rowIndexById } = projection;
    if (rows.length <= WATERFALL_VIRTUAL_THRESHOLD) {
      return html`${repeat(rows, (span) => span.id, (span, index) => this.renderRow(span, geometry[index]!, index + 1, rows.length, ctx))}`;
    }
    const focusIndex = this.focusedId != null ? rowIndexById.get(this.focusedId) : undefined;
    const win = rowWindow({
      scrollTop: this.virtualScrollOffset,
      viewport: this.virtualViewportSize,
      rowSize: this.virtualRowSize,
      count: rows.length,
      overscan: WATERFALL_OVERSCAN,
      pinned: focusIndex,
    });
    const pinnedBefore = win.pinned !== undefined && win.pinned < win.start ? win.pinned : undefined;
    const pinnedAfter = win.pinned !== undefined && win.pinned >= win.endExclusive ? win.pinned : undefined;
    const topRows = Math.max(0, win.start - (pinnedBefore !== undefined ? 1 : 0));
    const bottomRows = Math.max(0, rows.length - win.endExclusive - (pinnedAfter !== undefined ? 1 : 0));
    const slice = rows.slice(win.start, win.endExclusive);
    return html`${pinnedBefore !== undefined
      ? this.renderRow(rows[pinnedBefore]!, geometry[pinnedBefore]!, pinnedBefore + 1, rows.length, ctx)
      : nothing}${topRows > 0
      ? html`<div class="virtual-spacer" aria-hidden="true" role="presentation" style=${styleMap({ 'block-size': `${topRows * this.virtualRowSize}px` })}></div>`
      : nothing}${repeat(slice, (span) => span.id, (span, offset) => {
        const index = win.start + offset;
        return this.renderRow(span, geometry[index]!, index + 1, rows.length, ctx);
      })}${bottomRows > 0
      ? html`<div class="virtual-spacer" aria-hidden="true" role="presentation" style=${styleMap({ 'block-size': `${bottomRows * this.virtualRowSize}px` })}></div>`
      : nothing}${pinnedAfter !== undefined
      ? this.renderRow(rows[pinnedAfter]!, geometry[pinnedAfter]!, pinnedAfter + 1, rows.length, ctx)
      : nothing}`;
  }

  private renderSourceSpan(span: LyraSpan, view: ViewWindow): TemplateResult {
    const { startPct, widthPct, visible } = this.barGeometry(span, view);
    const duration = span.endMs === undefined ? '' : this.formatDuration(span.endMs - span.startMs);
    return html`<span class="source-span">
      <span part="name">${span.name}</span>
      <span part="bar-track"><span part="bar" aria-hidden="true" data-tone=${STATUS_TONE[span.status]}
        data-status=${span.status} ?hidden=${!visible}
        style=${styleMap({ '--_lr-span-waterfall-start': `${startPct}%`, '--_lr-span-waterfall-width': `${widthPct}%` })}></span></span>
      <span part="meta"><span part="status-text" data-status=${span.status}>${this.localize(STATUS_LABEL_KEY[span.status])}</span>
        ${duration ? html`<span part="duration">${duration}</span>` : nothing}</span>
    </span>`;
  }

  override render(): TemplateResult | typeof nothing {
    if (this.treeSource !== undefined) {
      const control = this.sourceControl;
      if (!control) return nothing;
      const view = this.viewWindow();
      return html`<div class="source-waterfall">
        ${!this.withoutAxis && control.projection?.rows.count ? this.renderAxis(view) : nothing}
        ${this.sourceRuntime.runtime!.view.hierarchySourceView(control, {
          label: hostAriaLabel(this) ?? this.label ?? this.localize('spanWaterfall'), rtl: () => this.effectiveDirection === 'rtl', multiple: false,
          loading: this.localize('loading'), error: this.localize('treeSourceError'), empty: this.localize('noData'),
          retry: this.localize('retry'), expand: this.localize('expand'), collapse: this.localize('collapse'),
          summary: this.sourceSummary(), content: span => this.renderSourceSpan(span, view), name: span => this.spanAccessibleLabel(span),
          select: row => { void control.project({ type: 'select', key: row.key, selected: true, scope: 'item' }, true, row); },
          currentKey: this.activeSpanId ?? null,
        })}
      </div>`;
    }
    const projection = this.projectLegacyBars();
    const { spans: rows, view, visible } = projection;
    const ctx = this.buildRowRenderContext(visible[0]?.id);
    return html`
      <div
        part="base"
        role="list"
        tabindex="-1"
        aria-label=${hostAriaLabel(this) ?? this.label ?? this.localize('spanWaterfall')}
        @keydown=${this.onKeyDown}
        @click=${this.onBaseClick}
      >
        ${!this.withoutAxis && rows.length > 0 ? this.renderAxis(view) : nothing}
        ${rows.length === 0
          ? html`<lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>`
          : this.renderLegacyRows(projection, ctx)}
      </div>
      ${this.sortedCacheTruncated
        ? html`<p part="limit" role="note">${this.projectionLimitText()}</p>`
        : nothing}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-span-waterfall': LyraSpanWaterfall;
  }
}
