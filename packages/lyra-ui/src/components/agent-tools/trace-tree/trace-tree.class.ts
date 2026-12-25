import { tag } from '../../../internal/prefix.js';
import { LYRA_FRAME_VALUES, requiredSizeConverter, type LyraFrame, type LyraSize } from '../../../internal/variants.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { isRepeatedActivationKey, resolveListMove, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { restoreComposedFocus } from '../../../internal/focus-repair.js';
import { html, svg, nothing, type TemplateResult, type PropertyValues, type SVGTemplateResult } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { styleMap } from '../../../internal/style-map.js';
import { durationMessageValue } from '../../../internal/duration.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { finiteCount, finiteNumber } from '../../../internal/numbers.js';
import { chevronIcon, iconFrame } from '../../../internal/icons.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { styles } from './trace-tree.styles.js';
import { normalizeLyraSpanKind, normalizeLyraSpanStatus, type LyraSpan } from './span.js';
import { projectLyraSpans } from './span-projection.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import type { LyraHierarchySource, LyraHierarchyQuery, LyraTraceSourceSummary } from '../../../data-sources.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import { HierarchySourceRuntimeGate, type HierarchySourceRuntime } from '../../../internal/lazy-hierarchy-source.js';
import { hierarchySourceStyles } from '../../../internal/hierarchy-source-view.styles.js';
import { blankNumberConverter, literalSetConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_cost, LYRA_DEFAULT_spanKindAgent, LYRA_DEFAULT_spanKindEmbedding, LYRA_DEFAULT_spanKindLlm, LYRA_DEFAULT_spanKindOther, LYRA_DEFAULT_spanKindRetriever, LYRA_DEFAULT_spanKindTool, LYRA_DEFAULT_spanProjectionLimit, LYRA_DEFAULT_tokensIn, LYRA_DEFAULT_tokensOut, LYRA_DEFAULT_traceTree, LYRA_DEFAULT_traceTreeMetricLabel, LYRA_DEFAULT_traceTreeSpanStatus } from '../../../internal/default-strings/agent-tools.generated.js';
import { LYRA_DEFAULT_accessibleLabelSeparator, LYRA_DEFAULT_collapse, LYRA_DEFAULT_duration, LYRA_DEFAULT_durationMilliseconds, LYRA_DEFAULT_durationSeconds, LYRA_DEFAULT_expand, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_statusDenied, LYRA_DEFAULT_statusError, LYRA_DEFAULT_statusIncomplete, LYRA_DEFAULT_statusPending, LYRA_DEFAULT_statusRunning, LYRA_DEFAULT_statusSuccess, LYRA_DEFAULT_statusUnknown, LYRA_DEFAULT_treeSourceError, LYRA_DEFAULT_treeSourceSummary } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


const TRACE_TREE_FRAME = literalSetConverter<LyraFrame>(LYRA_FRAME_VALUES, 'plain');
export type { LyraSpan } from './span.js';

/** Immutable provider preorder with the complete trace timing extent. */
export type TraceTreeSource = LyraHierarchySource<LyraSpan, LyraHierarchyQuery, LyraTraceSourceSummary>;

interface SpanRow {
  span: LyraSpan;
  depth: number;
  hasChildren: boolean;
  posInSet: number;
  setSize: number;
}

interface SpanHierarchy {
  spans: readonly LyraSpan[];
  byId: ReadonlyMap<string, LyraSpan>;
  childrenOf: Map<string, LyraSpan[]>;
  parentOf: Map<string, string>;
  roots: LyraSpan[];
  truncated: boolean;
  /** Trace extent measured before the projection cap — see `traceExtent()`. */
  extentEndMs: number;
}

function agentIcon(): SVGTemplateResult {
  return iconFrame(svg`<rect x="5" y="8" width="14" height="10" rx="2"></rect><circle cx="9.5" cy="13" r="1"></circle><circle cx="14.5" cy="13" r="1"></circle><path d="M12 8V5"></path><circle cx="12" cy="4" r="1"></circle>`);
}
function llmIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z"></path><path d="M18.5 15l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z"></path>`);
}
function toolIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M14.7 6.3a4 4 0 0 1-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 1 5.4-5.4l-2.3 2.3-2-2z"></path>`);
}
function retrieverIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="10.5" cy="10.5" r="6.5"></circle><line x1="15.5" y1="15.5" x2="20" y2="20"></line>`);
}
function embeddingIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="6" cy="6" r="1.6"></circle><circle cx="18" cy="6" r="1.6"></circle><circle cx="6" cy="18" r="1.6"></circle><circle cx="18" cy="18" r="1.6"></circle><circle cx="12" cy="12" r="1.6"></circle><line x1="7.3" y1="7.3" x2="10.8" y2="10.8"></line><line x1="16.7" y1="7.3" x2="13.2" y2="10.8"></line><line x1="7.3" y1="16.7" x2="10.8" y2="13.2"></line><line x1="16.7" y1="16.7" x2="13.2" y2="13.2"></line>`);
}
function otherIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="8"></circle>`);
}

/** Token counts at or above this switch to compact notation ("123K", "1M") so they fit their column. */
const COMPACT_TOKEN_THRESHOLD = 100_000;
/** Row counts above this render a windowed slice with spacers so large flat traces stay responsive. */
const VIRTUAL_ROW_THRESHOLD = 1_000;
const VIRTUAL_DEFAULT_ROW_HEIGHT = 36;
const VIRTUAL_DEFAULT_VIEWPORT_HEIGHT = 600;
const VIRTUAL_OVERSCAN = 8;
const EMPTY_HIDDEN_KINDS: readonly LyraSpan['kind'][] = Object.freeze([]);

interface RowRenderContext {
  readonly firstId: string | undefined;
  readonly extent: number;
  readonly hasDetail: boolean;
  readonly msFormat: Intl.NumberFormat;
  readonly secFormat: Intl.NumberFormat;
  readonly intFormat: Intl.NumberFormat;
  compactFormat?: Intl.NumberFormat;
  separator?: string;
  tokensInLabel?: string;
  tokensOutLabel?: string;
  costLabel?: string;
  readonly kindLabels: Partial<Record<LyraSpan['kind'], string>>;
  readonly statusLabels: Partial<Record<LyraSpan['status'], string>>;
}

const MS_DURATION_OPTIONS: Intl.NumberFormatOptions = Object.freeze({ maximumFractionDigits: 0 });
const SEC_DURATION_OPTIONS: Intl.NumberFormatOptions = Object.freeze({ maximumFractionDigits: 1 });
const COMPACT_TOKEN_OPTIONS: Intl.NumberFormatOptions = Object.freeze({ notation: 'compact', maximumFractionDigits: 1 });

function sortSpansByStartMs(list: LyraSpan[]): void {
  if (list.length <= 1) return;
  let sorted = true;
  for (let index = 1; index < list.length; index += 1) {
    if (list[index - 1]!.startMs > list[index]!.startMs) {
      sorted = false;
      break;
    }
  }
  if (!sorted) list.sort((a, b) => a.startMs - b.startMs);
}

interface RowsSnapshot {
  readonly hierarchy: SpanHierarchy;
  readonly collapsed: ReadonlySet<string>;
  readonly maxNodes: number;
  readonly rows: SpanRow[];
  readonly visibleIds: ReadonlySet<string>;
  readonly indexById: ReadonlyMap<string, number>;
  readonly hasDetail: boolean;
}

const KIND_ICON: Record<LyraSpan['kind'], () => SVGTemplateResult> = {
  agent: agentIcon,
  llm: llmIcon,
  tool: toolIcon,
  retriever: retrieverIcon,
  embedding: embeddingIcon,
  other: otherIcon,
};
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

export interface LyraTraceTreeEventMap {
  'lr-span-select': CustomEvent<{ spanId: string }>;
  'lr-span-toggle': CustomEvent<{ spanId: string; expanded: boolean }>;
}

/**
 * `<lr-trace-tree>` — a collapsible span hierarchy for one agent/LLM trace
 * (Langfuse/LangSmith run-tree style): kind icon, name, status, an inline
 * duration bar on the shared trace time scale, and optional tokens/cost
 * columns. Consumes the same `LyraSpan[]` as `<lr-span-waterfall>`.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 *
 * Duration bars always scale to the whole trace, including spans the configured row ceiling drops, so a
 * truncated tail never stretches the surviving bars across their tracks.
 *
 * Provider mode uses treeSource's full preorder and global summary. Topology comes from provider
 * row metadata, never parentId. expandAll/collapseAll are legacy-only; providers own expansion.
 *
 * @cssprop [--lr-trace-tree-row-hover-bg] - Hover fill of the row.
 * @cssprop [--lr-trace-tree-row-pressed-bg] - Pressed fill of the row.
 * @csspart source-list - Bounded provider virtual viewport.
 * @csspart source-row - Provider tree item and focus owner.
 * @csspart source-label - Provider row content.
 * @csspart source-toggle - Provider expand/collapse or retry control.
 * @csspart source-status - Localized provider loading, count or empty state.
 * @csspart source-error - Localized provider failure.
 * @customElement lr-trace-tree
 * @event lr-span-select - `detail: { spanId }` — a row was activated (click, Enter, Space).
 * @event lr-span-toggle - `detail: { spanId, expanded }` — a row was expanded or collapsed.
 * @csspart base - The root wrapper (`role="tree"`).
 * @csspart header - The column-header row, rendered only when `with-tokens`/`with-cost` is on.
 * @csspart row - One span's row (`role="treeitem"`).
 * @csspart toggle - A row's expand/collapse button.
 * @csspart icon - The span-kind icon.
 * @csspart name - The span's name.
 * @csspart detail - The span's secondary text, from `LyraSpan.detail`.
 * @csspart status-text - The visible status label.
 * @csspart duration - The formatted duration text.
 * @csspart tokens-in - The tokens-in column cell (when `with-tokens`).
 * @csspart tokens-out - The tokens-out column cell (when `with-tokens`).
 * @csspart cost - The cost column cell (when `with-cost`).
 * @csspart bar-track - The duration bar's background track.
 * @csspart bar - The duration bar's filled portion.
 * @csspart empty - The empty-state message shown when `spans` is empty.
 * @csspart limit - Localized notice shown when the source admission or configured projection ceiling is reached.
 * @csspart live-region - The internal status-announcement live region.
 * @cssprop [--lr-trace-tree-row-active-bg=var(--lr-color-brand-quiet)] - Background of the active
 *   (`activeSpanId`) row, and the base its hover/press mixes from. Shadow Parts forbids an attribute selector after `::part()`, so the active
 *   row could otherwise only be restyled by hijacking the library-wide `--lr-color-brand-quiet` token.
 *   Pairs with `--lr-trace-tree-row-active-color`: set both together, since the defaults assume the
 *   active background stays on the same side of the lightness midpoint as the ambient surface — a
 *   dark tint in light mode needs the matching text color set too, or the row's secondary text drops
 *   below the WCAG AA contrast floor.
 * @cssprop [--lr-trace-tree-row-active-color=var(--lr-color-text)] - Foreground reference for the
 *   active (`activeSpanId`) row. It sets the color of that row's secondary text (`detail`,
 *   `duration`, `tokens-in`, `tokens-out`, `cost`, and the `pending` status label), which is raised
 *   from the quiet token to full-strength text so it clears WCAG AA against the active row's tint.
 *   The semantic status labels keep their own hue but are mixed 25% toward this same value, so
 *   overriding it re-aims every foreground on the row at once rather than leaving the status colors
 *   stranded. See the pairing caveat on `--lr-trace-tree-row-active-bg`.
 * @cssprop [--lr-trace-tree-toggle-hover-bg=var(--lr-color-brand-quiet)] - Toggle hover background.
 * @cssprop [--lr-trace-tree-success-color=var(--lr-color-success)] - Success status text and bar.
 * @cssprop [--lr-trace-tree-error-color=var(--lr-color-danger)] - Error status text and bar.
 * @cssprop [--lr-trace-tree-denied-color=var(--lr-color-warning)] - Denied status text and bar.
 * @cssprop [--lr-trace-tree-running-color=var(--lr-color-brand)] - Running status text and stripe.
 * @cssprop [--lr-trace-tree-pending-color=var(--lr-color-text-quiet)] - Pending and incomplete status text and bar.
 * @cssprop [--lr-trace-tree-bar-track-bg=var(--lr-color-surface-raised)] - Duration bar track.
 * @cssprop [--lr-trace-tree-max-indent=var(--lr-size-12rem)] - Maximum visual nesting indentation;
 *   semantic `aria-level` remains exact at deeper levels.
 * @cssprop [--lr-trace-tree-name-white-space=nowrap] - White-space mode for span names; switches
 *   to `normal` automatically below the medium container breakpoint (`30rem`) unless overridden.
 * @cssprop [--lr-trace-tree-running-stripe-bg=var(--lr-color-brand-quiet)] - Running stripe contrast.
 * @cssprop [--lr-trace-tree-stripe-speed=var(--lr-duration-ambient)] - Animation duration for a
 *   running span's striped bar; the stripe always crawls at a constant (linear) rate.
 * @status stable
 * @since 4.0.0
 */
export class LyraTraceTree extends LyraElement<LyraTraceTreeEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    accessibleLabelSeparator: LYRA_DEFAULT_accessibleLabelSeparator,
    collapse: LYRA_DEFAULT_collapse,
    cost: LYRA_DEFAULT_cost,
    duration: LYRA_DEFAULT_duration,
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
    spanProjectionLimit: LYRA_DEFAULT_spanProjectionLimit,
    statusDenied: LYRA_DEFAULT_statusDenied,
    statusError: LYRA_DEFAULT_statusError,
    statusIncomplete: LYRA_DEFAULT_statusIncomplete,
    statusPending: LYRA_DEFAULT_statusPending,
    statusRunning: LYRA_DEFAULT_statusRunning,
    statusSuccess: LYRA_DEFAULT_statusSuccess,
    statusUnknown: LYRA_DEFAULT_statusUnknown,
    tokensIn: LYRA_DEFAULT_tokensIn,
    tokensOut: LYRA_DEFAULT_tokensOut,
    traceTree: LYRA_DEFAULT_traceTree,
    traceTreeMetricLabel: LYRA_DEFAULT_traceTreeMetricLabel,
    traceTreeSpanStatus: LYRA_DEFAULT_traceTreeSpanStatus,
    treeSourceError: LYRA_DEFAULT_treeSourceError,
    treeSourceSummary: LYRA_DEFAULT_treeSourceSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  private _frame: LyraFrame = 'plain';
  private _size: LyraSize = 'm';

  /** Outer frame. Defaults to `plain`.
   *  @default 'plain' */
  @property({ reflect: true, converter: TRACE_TREE_FRAME })
  get frame(): LyraFrame {
    return this._frame;
  }
  set frame(next: LyraFrame) {
    const normalized = TRACE_TREE_FRAME.normalizeReflected(this, 'frame', next);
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

  protected static override readonly ownedCollectionProperties = Object.freeze(['spans', 'hiddenKinds']);
  /** Span records carry opaque provider metadata, so they are kept by identity, not deep-cloned. */
  protected static override readonly identityCollectionProperties = Object.freeze(['spans']);

  static override styles = [LyraElement.styles, hierarchySourceStyles, styles];

  private _treeSource: TraceTreeSource | undefined = undefined;
  private sourceVersion = 0;
  private sourcePaintVersion = 0;
  private sourceWrapper?: LyraHierarchySource<LyraSpan, LyraHierarchyQuery>;
  private readonly sourceSummaries = new WeakMap<object, Readonly<LyraTraceSourceSummary> & { readonly current: () => boolean }>();
  private sourceAnnouncement?: string;
  private sourceReveal?: readonly [number, string];
  private wasSource = false;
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
        unitsOf: span => span.id.length + span.name.length + span.detail!.length + span.costText!.length },
      onChange: () => { const old = this.sourcePaintVersion++; this.requestUpdate('sourcePaintVersion', old); },
      accepted: (action) => {
        if (action.type === 'toggle') this.emit('lr-span-toggle', { spanId: action.key, expanded: action.expanded });
        else if (action.type === 'select') this.emit('lr-span-select', { spanId: action.key });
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
    const hiddenKinds = Array.isArray(this.hiddenKinds) ? this.hiddenKinds : EMPTY_HIDDEN_KINDS;
    control?.update(this.sourceWrapper, this.effectiveLocale, force,
      { search: '', hiddenKinds });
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
    const control = this.sourceControl!;
    const { controller: { hierarchyKey, hierarchyText }, summary: { hierarchySourceFieldReader, captureHierarchyRowAuthority } } = this.sourceRuntime.runtime!;
    const source = this.treeSource, version = this.sourceVersion, projection = control.projection;
    const accepted = projection ? this.sourceSummaries.get(projection.rows) : undefined;
    const field = hierarchySourceFieldReader(value, captureHierarchyRowAuthority(this, control,
      () => this.treeSource === source && this.sourceVersion === version, accepted?.current), 'Trace source changed');
    const id = hierarchyKey(field('id'));
    if (id !== key) throw new TypeError('Trace key mismatch');
    const startMs = field('startMs');
    const endMs = field('endMs');
    if (typeof startMs !== 'number' || !Number.isFinite(startMs) || startMs < 0 ||
      (endMs !== undefined && (typeof endMs !== 'number' || !Number.isFinite(endMs) || endMs < startMs)))
      throw new TypeError('Invalid span timing');
    const tokensIn = field('tokensIn');
    const tokensOut = field('tokensOut');
    return Object.freeze({ id, name: hierarchyText(field('name')), detail: hierarchyText(field('detail')),
      costText: hierarchyText(field('costText')), kind: normalizeLyraSpanKind(field('kind')),
      status: normalizeLyraSpanStatus(field('status')), startMs,
      ...(endMs === undefined ? {} : { endMs }),
      ...(typeof tokensIn === 'number' && this.validTokenMetric(tokensIn) ? { tokensIn } : {}),
      ...(typeof tokensOut === 'number' && this.validTokenMetric(tokensOut) ? { tokensOut } : {}),
    });
  }

  override requestUpdate(name?: PropertyKey, oldValue?: unknown): void {
    super.requestUpdate(name, oldValue);
    if (this._treeSource !== undefined && (name === undefined || name === 'hiddenKinds')) {
      this.sourceVersion++;
      this.sourceReveal = undefined;
      this.syncSource(true);
    }
  }

  override disconnectedCallback(): void {
    this.renderRoot?.removeEventListener('focus', this.onRenderRootFocus, true);
    this.detachVirtualScroll();
    this.sourceVersion++;
    this.sourceReveal = undefined;
    this.sourceAnnouncement = undefined;
    this.pendingAnnouncement = null;
    this.focusWasInside = false;
    super.disconnectedCallback();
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

  private kindLabel(kind: LyraSpan['kind'], ctx?: RowRenderContext): string {
    return ctx ? (ctx.kindLabels[kind] ??= this.localize(KIND_LABEL_KEY[kind])) : this.localize(KIND_LABEL_KEY[kind]);
  }

  private statusLabel(status: LyraSpan['status'], ctx?: RowRenderContext): string {
    return ctx ? (ctx.statusLabels[status] ??= this.localize(STATUS_LABEL_KEY[status])) : this.localize(STATUS_LABEL_KEY[status]);
  }

  private spanAccessibleLabel(
    span: LyraSpan,
    durationLabel = this.formatDuration(span.endMs != null ? span.endMs - span.startMs : undefined),
    ctx?: RowRenderContext,
  ): string {
    const fragments = [
      span.name,
      span.detail ?? '',
      this.kindLabel(span.kind, ctx),
      this.statusLabel(span.status, ctx),
      durationLabel,
    ];
    if (this.withTokens) {
      if (this.validTokenMetric(span.tokensIn)) {
        const count = finiteCount(span.tokensIn);
        fragments.push(this.localize('traceTreeMetricLabel', undefined, {
          label: ctx ? (ctx.tokensInLabel ??= this.localize('tokensIn')) : this.localize('tokensIn'),
          value: ctx ? ctx.intFormat.format(count) : this.formatLocaleNumber(count),
        }));
      }
      if (this.validTokenMetric(span.tokensOut)) {
        const count = finiteCount(span.tokensOut);
        fragments.push(this.localize('traceTreeMetricLabel', undefined, {
          label: ctx ? (ctx.tokensOutLabel ??= this.localize('tokensOut')) : this.localize('tokensOut'),
          value: ctx ? ctx.intFormat.format(count) : this.formatLocaleNumber(count),
        }));
      }
    }
    if (this.withCost && span.costText) {
      fragments.push(this.localize('traceTreeMetricLabel', undefined, {
        label: ctx ? (ctx.costLabel ??= this.localize('cost')) : this.localize('cost'),
        value: span.costText,
      }));
    }
    return fragments.filter(Boolean).join(ctx ? (ctx.separator ??= this.localize('accessibleLabelSeparator')) : this.localize('accessibleLabelSeparator'));
  }

  private renderSourceSpan(span: LyraSpan): TemplateResult {
    const projection = this.provider?.projection;
    const summary = projection && this.sourceSummaries.get(projection.rows);
    if (!summary) return html``;
    const extent = summary.endMs - summary.startMs || 1;
    const start = Math.max(0, Math.min(span.status === 'running' ? 99 : 100, ((span.startMs - summary.startMs) / extent) * 100));
    const end = span.endMs ?? (span.status === 'running' ? summary.endMs : span.startMs);
    const width = Math.max(span.status === 'running' ? 1 : 0, Math.min(100 - start, ((end - span.startMs) / extent) * 100));
    return html`<span class="source-span" ?data-active=${this.activeSpanId === span.id}>
      <span part="icon">${KIND_ICON[span.kind]()}</span><span part="name">${span.name}</span>
      <span part="detail">${span.detail ?? ''}</span>
      <span part="status-text" data-status=${span.status}>${this.localize(STATUS_LABEL_KEY[span.status])}</span>
      ${!this.withoutBars ? html`<span part="bar-track"><span part="bar" data-status=${span.status}
        style=${styleMap({ '--_lr-trace-tree-bar-start': `${start}%`, 'inline-size': `${width}%` })}></span></span>` : nothing}
      ${this.renderMetricCells(span, this.formatDuration(span.endMs === undefined ? undefined : span.endMs - span.startMs))}
    </span>`;
  }


  /**
   * Flat span array. Hierarchy is derived from `parentId`; siblings order by `startMs`.
   * At most maxNodes unique spans with finite timestamps are rendered (default 500). A resolved `activeSpanId` and
   * its nearest ancestor path reserve positions before ordinary input-order rows, so a controlled
   * selection remains current and revealable across the ceiling. Malformed parent cycles are
   * broken into roots so hostile trace data cannot recurse indefinitely. Foreign runtime
   * `kind`/`status` values normalize to `'other'`/`'unknown'` before rendering; an absent status
   * defaults to `'pending'`. `status: 'incomplete'`
   * marks a span that ended without a result.
   * Assign a new array to update: mutating an array and assigning it again does not.
   */
  @property({ attribute: false }) spans: readonly LyraSpan[] = [];
  /** Maximum projected rows, from 1 to 5000. Invalid or unset values use 500.
   * Source admission retains the first 10000 outer entries without cloning opaque metadata. */
  @property({ converter: blankNumberConverter(500), attribute: 'max-nodes' }) maxNodes = 500;

  private get effectiveMaxNodes(): number {
    return Math.max(1, Math.min(5000, finiteCount(this.maxNodes, 500)));
  }
  /** Span kinds left out of the tree. A span whose parent is hidden becomes a root, and the bars keep
   *  scaling to the whole trace. */
  @property({ attribute: false }) hiddenKinds: readonly LyraSpan['kind'][] = [];
  /** Controlled selection — the matching row carries `aria-current`/`data-active` and scrolls into view. */
  @property({ attribute: 'active-span-id' }) activeSpanId: string | null = null;
  /** Accessible name of the tree when the host has no aria-label. Omission localizes the default. */
  @property() label?: string;
  /** Adds tokens-in/tokens-out columns. Counts of 100,000 or more render in compact notation
   *  (`1.2M`); the row's accessible name keeps the exact count. */
  @property({ type: Boolean, attribute: 'with-tokens', reflect: true }) withTokens = false;
  /** Adds a cost column, rendering `costText` verbatim; text wider than the column is ellipsized
   *  with the full value on `title`. */
  @property({ type: Boolean, attribute: 'with-cost', reflect: true }) withCost = false;
  /** Suppresses the inline duration bar, for dense/narrow embeddings. */
  @property({ type: Boolean, attribute: 'without-bars', reflect: true }) withoutBars = false;

  /** Ids of rows explicitly collapsed by the user. Absence means expanded — every row starts expanded. */
  @state() private collapsedIds = new Set<string>();
  @state() private focusedId: string | null = null;
  @state() private virtualWindowStart = 0;

  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  private previousStatuses = new Map<string, LyraSpan['status']>();
  private pendingAnnouncement: string | null = null;
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private limitAnnouncementInitialized = false;
  private previouslyTruncated = false;
  private renderedProjectionTruncated = false;
  private virtualRowHeight = VIRTUAL_DEFAULT_ROW_HEIGHT;
  private virtualRowHeightMeasured = false;
  private virtualViewportHeight = VIRTUAL_DEFAULT_VIEWPORT_HEIGHT;
  private virtualScrollTarget: HTMLElement | Window | null = null;
  private virtualScrollFrame = 0;

  override connectedCallback(): void {
    super.connectedCallback();
    this.renderRoot?.addEventListener('focus', this.onRenderRootFocus, true);
    this.limitAnnouncementInitialized = this.hasUpdated;
    this.previouslyTruncated = this.renderedProjectionTruncated;
    if (this.hasUpdated && this.treeSource === undefined) this.requestUpdate('sourceVersion');
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.renderRoot.addEventListener('focus', this.onRenderRootFocus, true);
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
    this.sourceVersion++;
    this.sourceReveal = undefined;
    this.sourceAnnouncement = undefined;
    this.provider?.adopted();
    this.syncSource(true);
  }

  private hierarchyKey?: readonly unknown[];
  private hierarchyCache?: SpanHierarchy;

  private hierarchy(): SpanHierarchy {
    const projection = projectLyraSpans(this.spans, this.activeSpanId, this.effectiveMaxNodes);
    const hiddenKinds = Array.isArray(this.hiddenKinds) ? this.hiddenKinds : EMPTY_HIDDEN_KINDS;
    const key = this.hierarchyKey;
    if (!key || key[0] !== projection || key[1] !== hiddenKinds) {
      this.hierarchyKey = [projection, hiddenKinds];
      this.hierarchyCache = this.buildHierarchy(projection);
    }
    return this.hierarchyCache!;
  }

  private buildHierarchy(projection = projectLyraSpans(this.spans, this.activeSpanId, this.effectiveMaxNodes)): SpanHierarchy {
    const { truncated, extentEndMs } = projection;
    let { spans, byId } = projection;
    const hiddenKinds = Array.isArray(this.hiddenKinds) ? this.hiddenKinds : EMPTY_HIDDEN_KINDS;
    if (hiddenKinds.length > 0) {
      const hidden = new Set(hiddenKinds);
      const visible: LyraSpan[] = [];
      const visibleById = new Map<string, LyraSpan>();
      for (let index = 0; index < spans.length; index += 1) {
        const span = spans[index]!;
        if (hidden.has(span.kind)) continue;
        visible.push(span);
        visibleById.set(span.id, span);
      }
      spans = visible;
      byId = visibleById;
    }

    const childrenOf = new Map<string, LyraSpan[]>();
    const parentOf = new Map<string, string>();
    const roots: LyraSpan[] = [];

    const cycleState = new Map<string, 0 | 1 | 2>();
    const path: string[] = [];
    const hasCyclicParentChain = (span: LyraSpan): boolean => {
      const existing = cycleState.get(span.id);
      if (existing !== undefined) return existing === 2;
      path.length = 0;
      path.push(span.id);
      cycleState.set(span.id, 0);
      let parentId = span.parentId;
      let cyclic = false;
      while (parentId != null) {
        const state = cycleState.get(parentId);
        if (state !== undefined) {
          cyclic = state !== 1;
          break;
        }
        cycleState.set(parentId, 0);
        path.push(parentId);
        parentId = byId.get(parentId)?.parentId;
      }
      const resolved: 1 | 2 = cyclic ? 2 : 1;
      for (let index = 0; index < path.length; index += 1) cycleState.set(path[index]!, resolved);
      return cyclic;
    };

    for (let index = 0; index < spans.length; index += 1) {
      const span = spans[index]!;
      const candidate = span.parentId != null ? byId.get(span.parentId) : undefined;
      if (candidate && candidate.id !== span.id && !hasCyclicParentChain(span)) {
        let list = childrenOf.get(candidate.id);
        if (!list) {
          list = [span];
          childrenOf.set(candidate.id, list);
        } else {
          list.push(span);
        }
        parentOf.set(span.id, candidate.id);
      } else {
        roots.push(span);
      }
    }
    sortSpansByStartMs(roots);
    for (const list of childrenOf.values()) sortSpansByStartMs(list);

    return { spans, byId, childrenOf, parentOf, roots, truncated, extentEndMs };
  }

  private rowsMemo?: RowsSnapshot;

  private buildRowsSnapshot(hierarchy = this.hierarchy()): RowsSnapshot {
    const maxNodes = this.effectiveMaxNodes;
    const memo = this.rowsMemo;
    if (memo && memo.hierarchy === hierarchy && memo.collapsed === this.collapsedIds && memo.maxNodes === maxNodes) {
      return memo;
    }
    const rows: SpanRow[] = [];
    const visibleIds = new Set<string>();
    const indexById = new Map<string, number>();
    let hasDetail = false;
    const { roots, childrenOf } = hierarchy;
    const rootCount = roots.length;
    const stack: SpanRow[] = new Array<SpanRow>(rootCount);
    for (let index = 0; index < rootCount; index += 1) {
      const span = roots[rootCount - 1 - index]!;
      const children = childrenOf.get(span.id);
      stack[index] = {
        span,
        depth: 0,
        hasChildren: Boolean(children && children.length > 0),
        posInSet: rootCount - index,
        setSize: rootCount,
      };
    }
    while (stack.length > 0 && rows.length < maxNodes) {
      const current = stack.pop()!;
      const spanId = current.span.id;
      if (visibleIds.has(spanId)) continue;
      const rowIndex = rows.length;
      visibleIds.add(spanId);
      indexById.set(spanId, rowIndex);
      if (!hasDetail && current.span.detail && current.span.detail.trim().length > 0) hasDetail = true;
      rows.push(current);
      if (!current.hasChildren || this.collapsedIds.has(spanId)) continue;
      const children = childrenOf.get(spanId)!;
      const childCount = children.length;
      const childDepth = current.depth + 1;
      for (let index = childCount - 1; index >= 0; index -= 1) {
        const child = children[index]!;
        const grandChildren = childrenOf.get(child.id);
        stack.push({
          span: child,
          depth: childDepth,
          hasChildren: Boolean(grandChildren && grandChildren.length > 0),
          posInSet: index + 1,
          setSize: childCount,
        });
      }
    }
    const snapshot: RowsSnapshot = { hierarchy, collapsed: this.collapsedIds, maxNodes, rows, visibleIds, indexById, hasDetail };
    this.rowsMemo = snapshot;
    return snapshot;
  }

  /**
   * Trace-relative end used to scale every duration bar: the projection's pre-cap extent (see
   * `LyraSpanProjection.extentEndMs`).
   */
  private traceExtent(hierarchy = this.hierarchy()): number {
    return finiteNumber(hierarchy.extentEndMs, 0) || 1;
  }

  private formatDuration(ms: number | undefined, ctx?: RowRenderContext): string {
    if (ms == null) return '';
    const duration = durationMessageValue(ms);
    const seconds = duration.key === 'durationSeconds';
    const formatter = ctx
      ? (seconds ? ctx.secFormat : ctx.msFormat)
      : getNumberFormat(this.effectiveLocale, seconds ? SEC_DURATION_OPTIONS : MS_DURATION_OPTIONS);
    return this.localize(seconds ? 'durationSeconds' : 'durationMilliseconds', undefined, {
      value: formatter.format(duration.value),
    });
  }

  /**
   * The trailing duration/tokens/cost cells. Each sits in a fixed-width track shared by every row,
   * so a value wider than its track is ellipsized rather than painted over the neighbouring
   * column, with the full text on `title`. Counts of six digits or more use compact notation so
   * they still fit; the row's accessible name always carries the exact figure.
   */
  private renderMetricCells(span: LyraSpan, durationLabel: string, ctx?: RowRenderContext): TemplateResult {
    const cell = (part: 'duration' | 'tokens-in' | 'tokens-out' | 'cost', text: string): TemplateResult =>
      html`<span part=${part} title=${text || nothing}>${text}</span>`;
    const tokens = (value: number | undefined): string =>
      this.validTokenMetric(value) ? this.formatTokenCount(finiteCount(value), ctx) : '';
    return html`${cell('duration', durationLabel)}${this.withTokens
      ? html`${cell('tokens-in', tokens(span.tokensIn))}${cell('tokens-out', tokens(span.tokensOut))}`
      : nothing}${this.withCost ? cell('cost', span.costText ?? '') : nothing}`;
  }

  private formatTokenCount(value: number, ctx?: RowRenderContext): string {
    if (value < COMPACT_TOKEN_THRESHOLD) {
      return ctx ? ctx.intFormat.format(value) : this.formatLocaleNumber(value);
    }
    const formatter = ctx
      ? (ctx.compactFormat ??= getNumberFormat(this.effectiveLocale, COMPACT_TOKEN_OPTIONS))
      : getNumberFormat(this.effectiveLocale, COMPACT_TOKEN_OPTIONS);
    return formatter.format(value);
  }

  private validTokenMetric(value: number | undefined): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
  }

  private toggleSpan(id: string): void {
    if (this.treeSource !== undefined || !this.isConnected) return;
    const collapsed = this.collapsedIds.has(id);
    if (!collapsed) {
      this.renderedRowById(id)?.focus();
    }
    const next = new Set(this.collapsedIds);
    if (collapsed) next.delete(id);
    else next.add(id);
    this.collapsedIds = next;
    // The toggled row stays visible even when it collapses (only its children hide), so re-point
    // roving tabindex here -- otherwise toggling an ancestor other than the currently-focused row
    // can hide that row entirely, leaving no row with tabindex="0" at all.
    this.focusedId = id;
    this.emit('lr-span-toggle', { spanId: id, expanded: collapsed });
  }

  /** Expand every collapsible row. Resolves once the update reflecting it has committed. */
  async expandAll(): Promise<void> {
    if (this.treeSource !== undefined) return;
    this.collapsedIds = new Set();
    await this.updateComplete;
  }

  /** Collapse every row that has children. */
  collapseAll(): void {
    if (this.treeSource !== undefined) return;
    const next = new Set<string>();
    const hierarchy = this.hierarchy();
    const { byId, parentOf } = hierarchy;
    const hasChild = new Set(hierarchy.childrenOf.keys());
    for (const id of hasChild) next.add(id);
    this.collapsedIds = next;
    // Collapsing everything only ever leaves root-level rows visible -- if the focused row was a
    // now-hidden descendant, re-point roving tabindex to its topmost ancestor (always a root, and
    // always still rendered) rather than leaving it pointed at a row that no longer exists.
    if (this.focusedId != null) {
      const before = this.focusedId;
      let current = byId.get(before);
      while (current && parentOf.has(current.id)) {
        current = byId.get(parentOf.get(current.id)!);
      }
      this.focusedId = current?.id ?? null;
      if (current && current.id !== before && shadowFocusTarget(this)) {
        this.renderedRowById(current.id)?.focus();
      }
    }
  }

  private focusRow(row: SpanRow): void {
    const version = this.sourceVersion;
    this.focusedId = row.span.id;
    const snapshot = this.buildRowsSnapshot();
    if (snapshot.rows.length > VIRTUAL_ROW_THRESHOLD) {
      const index = snapshot.indexById.get(row.span.id);
      if (index !== undefined) this.ensureVirtualIndexVisible(index, snapshot.rows.length);
    }
    void this.updateComplete.then(() => {
      if (this.isConnected && this.treeSource === undefined && this.sourceVersion === version && this.focusedId === row.span.id) {
        this.renderedRowById(row.span.id)?.focus();
      }
    });
  }

  private selectRow(id: string): void {
    if (this.treeSource !== undefined || !this.isConnected) return;
    this.focusedId = id;
    this.emit('lr-span-select', { spanId: id });
  }

  private readonly onRenderRootFocus = (e: Event): void => {
    if (!this.isConnected || this.treeSource !== undefined) return;
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (target.getAttribute('part') === 'row' && target.dataset['id'] !== undefined) {
      this.focusedId = target.dataset['id'];
    }
  };

  private readonly onBaseMouseDown = (e: MouseEvent): void => {
    const target = e.target;
    if (target instanceof Element && target.closest('[part="toggle"]')) {
      e.preventDefault();
    }
  };

  private readonly onBaseClick = (e: MouseEvent): void => {
    if (
      !this.isConnected ||
      this.treeSource !== undefined ||
      !(e.currentTarget instanceof Element) ||
      !e.currentTarget.isConnected ||
      e.currentTarget !== this.renderRoot.querySelector('[part="base"]')
    ) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const toggle = target.closest<HTMLButtonElement>('[part="toggle"]');
    if (toggle) {
      e.stopPropagation();
      if (toggle.hidden) return;
      const row = toggle.closest<HTMLElement>('[part="row"]');
      const id = row?.dataset['id'];
      if (id !== undefined) this.toggleSpan(id);
      return;
    }
    const row = target.closest<HTMLElement>('[part="row"]');
    const id = row?.dataset['id'];
    if (id !== undefined) this.selectRow(id);
  };

  private resolveVirtualScrollTarget(): HTMLElement | Window | null {
    const ownerWindow = this.ownerDocument.defaultView;
    if (!ownerWindow) return null;
    const isScrollable = (el: HTMLElement): boolean => {
      const overflowY = ownerWindow.getComputedStyle(el).overflowY;
      return overflowY === 'auto' || overflowY === 'scroll';
    };
    if (isScrollable(this)) return this;
    let parent: Element | null = this.parentElement;
    while (parent instanceof HTMLElement) {
      if (isScrollable(parent)) return parent;
      parent = parent.parentElement;
    }
    return ownerWindow;
  }

  private syncVirtualScrollPosition(rowCount: number): void {
    const target = this.virtualScrollTarget;
    if (!target || rowCount <= VIRTUAL_ROW_THRESHOLD) return;
    const ownerWindow = this.ownerDocument.defaultView;
    if (!ownerWindow) return;
    let scrollTop = 0;
    let viewportHeight = VIRTUAL_DEFAULT_VIEWPORT_HEIGHT;
    if (target === this) {
      scrollTop = this.scrollTop;
      viewportHeight = this.clientHeight || VIRTUAL_DEFAULT_VIEWPORT_HEIGHT;
    } else if (target instanceof HTMLElement) {
      const hostRect = this.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      scrollTop = Math.max(0, targetRect.top - hostRect.top);
      viewportHeight = target.clientHeight || VIRTUAL_DEFAULT_VIEWPORT_HEIGHT;
    } else {
      const hostRect = this.getBoundingClientRect();
      scrollTop = Math.max(0, -hostRect.top);
      viewportHeight = ownerWindow.innerHeight || VIRTUAL_DEFAULT_VIEWPORT_HEIGHT;
    }
    this.virtualViewportHeight = viewportHeight;
    const rowHeight = Math.max(1, this.virtualRowHeight);
    const nextStart = Math.max(0, Math.min(rowCount - 1, Math.floor(scrollTop / rowHeight) - VIRTUAL_OVERSCAN));
    if (nextStart !== this.virtualWindowStart) {
      this.virtualWindowStart = nextStart;
    }
  }

  private readonly onVirtualScroll = (): void => {
    if (this.virtualScrollFrame !== 0) return;
    const ownerWindow = this.ownerDocument.defaultView;
    if (!ownerWindow?.requestAnimationFrame) return;
    this.virtualScrollFrame = ownerWindow.requestAnimationFrame(() => {
      this.virtualScrollFrame = 0;
      if (!this.isConnected || this.treeSource !== undefined) return;
      this.syncVirtualScrollPosition(this.buildRowsSnapshot().rows.length);
    });
  };

  private attachVirtualScroll(): void {
    const target = this.resolveVirtualScrollTarget();
    if (target === this.virtualScrollTarget) return;
    this.detachVirtualScroll();
    if (!target) return;
    this.virtualScrollTarget = target;
    target.addEventListener('scroll', this.onVirtualScroll, { passive: true });
  }

  private detachVirtualScroll(): void {
    if (this.virtualScrollFrame !== 0) {
      this.ownerDocument.defaultView?.cancelAnimationFrame(this.virtualScrollFrame);
      this.virtualScrollFrame = 0;
    }
    if (this.virtualScrollTarget) {
      this.virtualScrollTarget.removeEventListener('scroll', this.onVirtualScroll);
      this.virtualScrollTarget = null;
    }
  }

  private virtualVisibleCount(): number {
    return Math.max(1, Math.ceil(this.virtualViewportHeight / Math.max(1, this.virtualRowHeight)));
  }

  private ensureVirtualIndexVisible(index: number, rowCount: number): void {
    const visible = this.virtualVisibleCount();
    const start = Math.max(0, Math.min(rowCount - 1, this.virtualWindowStart));
    const end = Math.min(rowCount, start + visible + VIRTUAL_OVERSCAN * 2);
    if (index >= start && index < end) return;
    this.virtualWindowStart = Math.max(0, Math.min(rowCount - 1, index - Math.floor(visible / 2) - VIRTUAL_OVERSCAN));
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e)) return;
    if (this.treeSource !== undefined || e.currentTarget !== this.renderRoot.querySelector('[role=tree]')) return;
    const snapshot = this.buildRowsSnapshot();
    const rows = snapshot.rows;
    if (rows.length === 0) return;
    const currentIndex = this.focusedId != null ? (snapshot.indexById.get(this.focusedId) ?? -1) : -1;
    const safeIndex = currentIndex >= 0 ? currentIndex : 0;
    // rows is non-empty (checked above), so the safe index always names a row.
    const current = rows[safeIndex]!;
    const rtl = this.effectiveDirection === 'rtl';
    const expandKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const collapseKey = rtl ? 'ArrowRight' : 'ArrowLeft';

    const next = resolveListMove(e.key, {
      count: rows.length, current: currentIndex, orientation: 'vertical', wrap: false, clamp: true, backwardFromMissing: 'first',
    });
    if (next !== null) {
      e.preventDefault();
      // resolveListMove() returns an index within `count`.
      this.focusRow(rows[next]!);
      return;
    }
    switch (e.key) {
      case expandKey:
        e.preventDefault();
        if (!current.hasChildren) break;
        if (this.collapsedIds.has(current.span.id)) {
          this.toggleSpan(current.span.id);
        } else {
          const child = rows[safeIndex + 1];
          if (child && child.depth > current.depth) this.focusRow(child);
        }
        break;
      case collapseKey:
        e.preventDefault();
        if (current.hasChildren && !this.collapsedIds.has(current.span.id)) {
          this.toggleSpan(current.span.id);
        } else {
          for (let i = safeIndex - 1; i >= 0; i--) {
            const row = rows[i];
            if (row && row.depth < current.depth) {
              this.focusRow(row);
              break;
            }
          }
        }
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (isRepeatedActivationKey(e)) return;
        this.selectRow(current.span.id);
        break;
      default:
        return;
    }
  };

  private focusWasInside = false;
  /** Id of the row that held focus before the current update, if any. */
  private focusedBefore: string | undefined;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const held = captureComposedFocusRepair(this, this);
    this.focusWasInside = held !== null;
    this.focusedBefore = held?.activeElement.closest<HTMLElement>('[data-id]')?.dataset['id'];
    if (this.treeSource !== undefined) this.syncSource();
    if (this.treeSource !== undefined) {
      this.wasSource = true;
      this.pendingAnnouncement = null;
      this.previousStatuses.clear();
      this.renderedProjectionTruncated = false;
      this.detachVirtualScroll();
      return;
    }
    if (this.wasSource) {
      this.wasSource = false;
      this.sourceAnnouncement = undefined;
      this.sourceReveal = undefined;
      changed.set('spans', undefined);
    }
    if (
      changed.has('spans') ||
      changed.has('hiddenKinds') ||
      changed.has('activeSpanId') ||
      changed.has('collapsedIds') ||
      changed.has('maxNodes')
    ) {
      const hierarchy = this.hierarchy();
      const ids = hierarchy.byId;
      let pruned: Set<string> | null = null;
      for (const id of this.collapsedIds) {
        if (!ids.has(id)) {
          pruned ??= new Set(this.collapsedIds);
          pruned.delete(id);
        }
      }
      if (pruned) this.collapsedIds = pruned;

      if (
        (changed.has('spans') || changed.has('activeSpanId')) &&
        this.activeSpanId &&
        ids.has(this.activeSpanId)
      ) {
        const revealed = new Set(this.collapsedIds);
        let currentId = this.activeSpanId;
        let changedCollapse = false;
        while (hierarchy.parentOf.has(currentId)) {
          currentId = hierarchy.parentOf.get(currentId)!;
          if (revealed.delete(currentId)) changedCollapse = true;
        }
        if (changedCollapse) this.collapsedIds = revealed;
      }

      const snapshot = this.buildRowsSnapshot(hierarchy);
      const { rows, visibleIds, indexById } = snapshot;
      if (this.focusedId == null || !ids.has(this.focusedId)) {
        this.focusedId =
          this.activeSpanId && visibleIds.has(this.activeSpanId) ? this.activeSpanId : (rows[0]?.span.id ?? null);
      }

      if (changed.has('spans')) {
        if (this.previousStatuses.size > 0) {
          let lastChanged: LyraSpan | null = null;
          for (let index = 0; index < rows.length; index += 1) {
            const { span } = rows[index]!;
            const prev = this.previousStatuses.get(span.id);
            if (prev !== undefined && prev !== span.status) lastChanged = span;
          }
          if (lastChanged) {
            this.pendingAnnouncement = this.localize('traceTreeSpanStatus', undefined, {
              name: lastChanged.name,
              status: this.localize(STATUS_LABEL_KEY[lastChanged.status]),
            });
          }
        }
        const nextStatuses = new Map<string, LyraSpan['status']>();
        for (let index = 0; index < hierarchy.spans.length; index += 1) {
          const span = hierarchy.spans[index]!;
          nextStatuses.set(span.id, span.status);
        }
        this.previousStatuses = nextStatuses;
      }

      const visibleAncestor = (id: string | null): string | null => {
        let current = id ? ids.get(id) : undefined;
        while (current) {
          if (visibleIds.has(current.id)) return current.id;
          current = hierarchy.parentOf.has(current.id)
            ? ids.get(hierarchy.parentOf.get(current.id)!)
            : undefined;
        }
        return null;
      };
      this.focusedId =
        visibleAncestor(changed.has('activeSpanId') ? this.activeSpanId : null) ??
        visibleAncestor(this.focusedId) ??
        visibleAncestor(this.activeSpanId) ??
        rows[0]?.span.id ??
        null;

      if (rows.length <= VIRTUAL_ROW_THRESHOLD) {
        if (this.virtualWindowStart !== 0) this.virtualWindowStart = 0;
      } else {
        if (this.virtualWindowStart >= rows.length) this.virtualWindowStart = 0;
        if (changed.has('activeSpanId') && this.activeSpanId) {
          const activeIndex = indexById.get(this.activeSpanId);
          if (activeIndex !== undefined) this.ensureVirtualIndexVisible(activeIndex, rows.length);
        }
      }
    }
  }

  private renderedRowById(id: string): HTMLElement | null {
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
    const focusWasInside = this.focusWasInside;
    this.focusWasInside = false;
    if (focusWasInside && this.treeSource === undefined) {
      // Scrolling remounts the focused row outside the window; focusing it must not undo the scroll.
      restoreComposedFocus(this, true, this.renderRoot.querySelector<HTMLElement>('[part="row"][tabindex="0"]'), {
        preventScroll: this.focusedBefore === this.focusedId,
      });
    }
    if (this.treeSource !== undefined) { this.updateSourceEffects(); return; }
    const rowCount = this.rowsMemo?.rows.length ?? 0;
    if (rowCount > VIRTUAL_ROW_THRESHOLD) {
      this.attachVirtualScroll();
      if (!this.virtualRowHeightMeasured) {
        const firstRow = this.renderRoot.querySelector<HTMLElement>('[part="row"]');
        if (firstRow && firstRow.offsetHeight > 0) {
          this.virtualRowHeight = firstRow.offsetHeight;
          this.virtualRowHeightMeasured = true;
        }
      }
    } else if (this.virtualScrollTarget) {
      this.detachVirtualScroll();
    }
    if (changed.has('activeSpanId') && this.activeSpanId) {
      const row = this.renderedRowById(this.activeSpanId);
      if (row) {
        const ownerWindow = row.ownerDocument.defaultView;
        const behavior = ownerWindow ? motionScrollBehavior(this) : 'instant';
        row.scrollIntoView({ block: 'nearest', behavior });
      }
    }
    if (this.pendingAnnouncement !== null) {
      const text = this.pendingAnnouncement;
      this.pendingAnnouncement = null;
      this.liveRegion?.announce(text);
    }
    if (this.limitAnnouncementInitialized && this.renderedProjectionTruncated && !this.previouslyTruncated) {
      this.announcements.announcePolite(this.localize('spanProjectionLimit', undefined, {
        count: this.formatLocaleNumber(this.effectiveMaxNodes),
      }));
    }
    this.limitAnnouncementInitialized = true;
    this.previouslyTruncated = this.renderedProjectionTruncated;
  }

  private renderHeader(hasDetail: boolean): TemplateResult {
    return html`
      <div part="header">
        <span class="col-toggle" aria-hidden="true"></span>
        <span class="col-icon" aria-hidden="true"></span>
        <span part="name">${this.localize('traceTree')}</span>
        ${hasDetail ? html`<span class="col-detail" aria-hidden="true"></span>` : nothing}
        <span class="col-status" aria-hidden="true"></span>
        ${!this.withoutBars ? html`<span class="col-bar" aria-hidden="true"></span>` : nothing}
        <span class="col-duration">${this.localize('duration')}</span>
        ${this.withTokens
          ? html`<span class="col-tokens">${this.localize('tokensIn')}</span><span class="col-tokens">${this.localize('tokensOut')}</span>`
          : nothing}
        ${this.withCost ? html`<span class="col-cost">${this.localize('cost')}</span>` : nothing}
      </div>
    `;
  }

  private buildRowRenderContext(firstId: string | undefined, extent: number, hasDetail: boolean): RowRenderContext {
    const locale = this.effectiveLocale;
    return {
      firstId,
      extent,
      hasDetail,
      msFormat: getNumberFormat(locale, MS_DURATION_OPTIONS),
      secFormat: getNumberFormat(locale, SEC_DURATION_OPTIONS),
      intFormat: getNumberFormat(locale),
      kindLabels: {},
      statusLabels: {},
    };
  }

  private renderRow(row: SpanRow, ctx: RowRenderContext): TemplateResult {
    const { span, depth, hasChildren, posInSet, setSize } = row;
    const expanded = hasChildren && !this.collapsedIds.has(span.id);
    const isActive = this.activeSpanId === span.id;
    const tabbable = this.focusedId === span.id || (this.focusedId == null && span.id === ctx.firstId);
    const rawStartPct = (span.startMs / ctx.extent) * 100;
    const startPct = span.status === 'running' ? Math.min(99, rawStartPct) : rawStartPct;
    const endMs = span.endMs ?? (span.status === 'running' ? ctx.extent : span.startMs);
    const widthPct = Math.max(span.status === 'running' ? 1 : 0, ((endMs - span.startMs) / ctx.extent) * 100);
    const durationLabel = this.formatDuration(span.endMs != null ? span.endMs - span.startMs : undefined, ctx);

    return html`
      <div
        part="row"
        role="treeitem"
        data-id=${span.id}
        tabindex=${tabbable ? '0' : '-1'}
        aria-level=${depth + 1}
        aria-posinset=${posInSet}
        aria-setsize=${setSize}
        aria-expanded=${hasChildren ? String(expanded) : nothing}
        aria-current=${String(isActive)}
        aria-label=${this.spanAccessibleLabel(span, durationLabel, ctx)}
        ?data-active=${isActive}
        style=${styleMap({ '--_lr-trace-tree-depth': `${depth}` })}
      >
        <button
          part="toggle"
          type="button"
          tabindex="-1"
          aria-hidden="true"
          ?hidden=${!hasChildren}
        >
          ${hasChildren ? chevronIcon() : nothing}
        </button>
        <span part="icon">${KIND_ICON[span.kind]()}</span>
        <span part="name">${span.name}</span>
        ${ctx.hasDetail ? html`<span part="detail">${span.detail ?? ''}</span>` : nothing}
        <span part="status-text" data-status=${span.status}>${this.statusLabel(span.status, ctx)}</span>
        ${!this.withoutBars
          ? html`<span part="bar-track"
              ><span part="bar" data-status=${span.status} style=${styleMap({ '--_lr-trace-tree-bar-start': `${startPct}%`, 'inline-size': `${widthPct}%` })}></span
            ></span>`
          : nothing}
        ${this.renderMetricCells(span, durationLabel, ctx)}
      </div>
    `;
  }

  private renderRows(snapshot: RowsSnapshot, ctx: RowRenderContext): TemplateResult {
    const { rows, indexById } = snapshot;
    if (rows.length <= VIRTUAL_ROW_THRESHOLD) {
      return html`${repeat(rows, (row) => row.span.id, (row) => this.renderRow(row, ctx))}`;
    }
    const visible = this.virtualVisibleCount();
    const start = Math.max(0, Math.min(rows.length - 1, this.virtualWindowStart));
    const end = Math.min(rows.length, start + visible + VIRTUAL_OVERSCAN * 2);
    const slice = rows.slice(start, end);
    const focusIndex = this.focusedId != null ? (indexById.get(this.focusedId) ?? -1) : 0;
    const pinnedBefore = focusIndex >= 0 && focusIndex < start ? rows[focusIndex] : undefined;
    const pinnedAfter = focusIndex >= end && focusIndex < rows.length ? rows[focusIndex] : undefined;
    const rowHeight = Math.max(1, this.virtualRowHeight);
    const topRows = Math.max(0, start - (pinnedBefore ? 1 : 0));
    const bottomRows = Math.max(0, rows.length - end - (pinnedAfter ? 1 : 0));
    return html`${pinnedBefore ? this.renderRow(pinnedBefore, ctx) : nothing}${topRows > 0
      ? html`<div class="virtual-spacer" aria-hidden="true" role="presentation" style=${styleMap({ 'block-size': `${topRows * rowHeight}px` })}></div>`
      : nothing}${repeat(slice, (row) => row.span.id, (row) => this.renderRow(row, ctx))}${bottomRows > 0
      ? html`<div class="virtual-spacer" aria-hidden="true" role="presentation" style=${styleMap({ 'block-size': `${bottomRows * rowHeight}px` })}></div>`
      : nothing}${pinnedAfter ? this.renderRow(pinnedAfter, ctx) : nothing}`;
  }

  override render(): TemplateResult | typeof nothing {
    const control = this.treeSource === undefined ? undefined : this.sourceControl;
    if (this.treeSource !== undefined && !control) return nothing;
    if (control) return this.sourceRuntime.runtime!.view.hierarchySourceView(control, {
      label: hostAriaLabel(this) ?? this.label ?? this.localize('traceTree'), rtl: () => this.effectiveDirection === 'rtl', multiple: false,
      loading: this.localize('loading'), error: this.localize('treeSourceError'), empty: this.localize('noData'),
      retry: this.localize('retry'), expand: this.localize('expand'), collapse: this.localize('collapse'),
      summary: this.sourceSummary(), content: span => this.renderSourceSpan(span), name: span => this.spanAccessibleLabel(span),
      select: row => { void control.project({ type: 'select', key: row.key, selected: true, scope: 'item' }, true, row); },
      currentKey: this.activeSpanId ?? null,
    });
    const hierarchy = this.hierarchy();
    this.renderedProjectionTruncated = hierarchy.truncated || !!publicCollectionTruncation(this, 'spans');
    const snapshot = this.buildRowsSnapshot(hierarchy);
    const { rows, hasDetail } = snapshot;
    const ctx = this.buildRowRenderContext(rows[0]?.span.id, this.traceExtent(hierarchy), hasDetail);
    return html`
      <div
        part="base"
        role="tree"
        ?data-empty-detail=${!hasDetail}
        aria-label=${hostAriaLabel(this) ?? this.label ?? this.localize('traceTree')}
        @keydown=${this.onKeyDown}
        @mousedown=${this.onBaseMouseDown}
        @click=${this.onBaseClick}
      >
        ${rows.length === 0
          ? html`<lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>`
          : html`${this.withTokens || this.withCost ? this.renderHeader(hasDetail) : nothing}${this.renderRows(snapshot, ctx)}`}
      </div>
      ${this.renderedProjectionTruncated
        ? html`<p part="limit" role="note">${this.localize('spanProjectionLimit', undefined, {
            count: this.formatLocaleNumber(this.effectiveMaxNodes),
          })}</p>`
        : nothing}
      <lr-live-region part="live-region" mode="polite"></lr-live-region>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-trace-tree': LyraTraceTree;
  }
}
