export type {} from '../../charts/chart/lite-chart.class.js';
export type {} from '../../data/stat/stat.class.js';
export type {} from '../../overlays/empty/empty.class.js';
import { collectionSupport, inputLimitCounts } from '../../../internal/collection-snapshot.js';
import { formatAdaptiveShare } from '../../../internal/locale-number.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { property } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { isRovingTargetAvailable, resolveListMove } from '../../../internal/list-navigation.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { LyraElement, type LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import { tag } from '../../../internal/prefix.js';
import { repairControlFocusOnUpdate, type ControlFocusRepairController } from '../../../internal/control-focus-repair.js';
import { applyComposedFocusRepair, captureComposedFocusRepair } from '../../../internal/focus-navigation.js';
import { declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import {
  firstByRetrievalIdentity,
  isNonBlankIdentity,
  isRecord,
} from '../retrieval-identity.js';
import { resolveHeadingLevel, type LyraHeadingLevel } from '../../../internal/heading-level.js';
import { styles } from './rag-eval-dashboard.styles.js';
import {
  retrievalSemanticLabel,
  retrievalSemanticRole,
} from '../retrieval-semantic-owner.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_ragEvalDashboardAllSlices, LYRA_DEFAULT_ragEvalDashboardEmpty, LYRA_DEFAULT_ragEvalDashboardInputLimit, LYRA_DEFAULT_ragEvalDashboardLabel, LYRA_DEFAULT_ragEvalDashboardMetricUnavailable, LYRA_DEFAULT_ragEvalDashboardMetricsLimit, LYRA_DEFAULT_ragEvalDashboardRuns, LYRA_DEFAULT_ragEvalDashboardSliceUnavailable, LYRA_DEFAULT_ragEvalDashboardSlices, LYRA_DEFAULT_ragEvalDashboardSlicesLimit } from '../../../internal/default-strings/retrieval.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_knowledgeBaseAdminInputLimit, LYRA_DEFAULT_noData, LYRA_DEFAULT_ragEvalDashboardRunsLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraRagEvaluationMetricCategory =
  | 'retrieval'
  | 'generation'
  | 'system'
  | (string & {});
export type LyraRagEvaluationMetricFormat = 'number' | 'percent';
export interface LyraRagEvaluationMetric {
  id: string;
  label: string;
  category: LyraRagEvaluationMetricCategory;
  format?: LyraRagEvaluationMetricFormat;
}
export interface LyraRagEvaluationRun {
  id: string;
  label: string;
  metrics: Record<string, number>;
  slice?: string;
  timestamp?: string;
  metadata?: Record<string, unknown>;
}
export interface LyraRagEvalDashboardEventMap {
  'lr-metric-change-request': CustomEvent<{ metricId: string }>;
  'lr-slice-change-request': CustomEvent<{ slice: string }>;
  'lr-run-activate': CustomEvent<LyraEventDetailSnapshot<{ runId: string; run: LyraRagEvaluationRun }>>;
}

/** Caps how many of the most recent evaluation runs mount as `[part="run"]` buttons (and feed the
 *  trend chart), so a
 *  host-supplied `runs` array from a large benchmark sweep can never mount an unbounded number of
 *  interactive rows. */
const MAX_RENDERED_RUNS = 500;
const MAX_SLICE_CONTROLS = 500;
/** Caps how many metric controls (each composing an `lr-stat`) mount at once. */
const MAX_METRIC_CONTROLS = 500;
/** Interactive control groups, by the part token every control of the group carries. */
const CONTROL_GROUPS: readonly string[] = ['run', 'metric', 'slice'];

/**
 * `<lr-rag-eval-dashboard>` — a controlled RAG quality overview with current metric cards,
 * per-metric trends, evaluation slices, and run history. It displays host-computed metrics and
 * never executes datasets, retrieval, judges, or model calls. A controlled `slice` absent from
 * the current runs is preserved and renders an explicit localized unavailable-filter state;
 * the component never silently switches it to All. Metric cards show localized no-data text
 * when no matching run contains a finite measurement.
 *
 * Public collection properties take bounded, clone-owned readonly snapshots. Create a new
 * collection and reassign it after changes; mutating the assigned array does not update the view.
 * Blank metric/run ids and later duplicates are ignored before fallback selection, filters,
 * counts, rendering, or actions. The first record for an id wins. A metric row needs string
 * `label` and `category` values; a blank or non-string run `slice` adds no slice control.
 *
 * At most the 500 most recent of the currently filtered runs (the array end is newest) render as
 * `[part="run"]` buttons and feed the trend chart; a filtered set past that length renders a
 * localized `[part="limit"]` notice after the run history rather than mounting an unbounded number
 * of rows. Runs retain the newest admitted tail. At most 500 slice controls, including All,
 * render with an available controlled slice reserved. At most the first 500 metrics render as
 * `[part="metric"]` controls, with the controlled active metric reserved, and `[part="metrics-limit"]`
 * discloses the rest. Metrics use the full admitted filtered set; input-limit and slices-limit
 * disclose admission and facet omissions separately. Each metric's latest value comes from one
 * backward pass over the filtered runs, bounded by the runs' admitted metric entries.
 *
 * The composed trend chart's activation events (`lr-datum-activate`,
 * `lr-category-activate`) stay inside; activate a `[part="run"]` button instead. When an update
 * removes the focused slice, metric or run control, focus moves to a surviving control, or to the
 * `[part="base"]` region when none remains.
 *
 * Nothing here changes on a click: the host owns `metricId`, `slice` and the selected run, and the
 * events only report what the user asked for.
 *
 * @customElement lr-rag-eval-dashboard
 * @event lr-metric-change-request - A metric was activated; the host decides whether to change
 *   `metricId`. `detail: { metricId }`.
 * @event lr-slice-change-request - An evaluation slice was activated; the host decides whether to
 *   change `slice`. `detail: { slice }`.
 * @event lr-run-activate - An evaluation run was activated. Frozen `detail: { runId, run }`.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart input-limit - Notice when an input limit cut `runs` or `metrics`.
 * @csspart slices-limit - Notice of available slices outside the bounded controls.
 * @csspart base - The named dashboard region.
 * @csspart heading - The visible dashboard heading.
 * @csspart slices - Slice filter controls.
 * @csspart slice - One slice filter.
 * @csspart slice-selected - The controlled active slice.
 * @csspart metrics - Metric-card controls.
 * @csspart metric - One metric control.
 * @csspart metric-selected - The controlled active metric.
 * @csspart metric-category - The metric's caller-supplied category label.
 * @csspart metrics-limit - Localized notice shown when the metrics exceed the 500-control render ceiling.
 * @csspart chart - The active metric trend.
 * @csspart metric-unavailable - Shown when a controlled `metricId` matches no metric.
 * @csspart runs - Evaluation run history.
 * @csspart runs-heading - Run-history heading.
 * @csspart run - One evaluation run.
 * @csspart limit - Localized notice shown when the filtered runs exceed the 500-run render ceiling.
 * @csspart empty - The no-runs or unavailable-controlled-slice state.
 * @cssprop [--lr-rag-eval-dashboard-selected-border-color=var(--lr-color-brand)] - Border color
 *   shared by the controlled active slice and metric.
 * @cssprop [--lr-rag-eval-dashboard-item-hover-bg=var(--lr-color-surface-raised)] - Hover background of a `slice`, `metric` or `run` button.
 * @cssprop [--lr-rag-eval-dashboard-item-active-bg=color-mix(in oklab, var(--lr-rag-eval-dashboard-item-hover-bg, var(--lr-color-surface-raised)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed background of those buttons. Defaults to the hover background mixed by the press step.
 * @status stable
 * @since 7.0.0
 */
export class LyraRagEvalDashboard extends LyraElement<LyraRagEvalDashboardEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    knowledgeBaseAdminInputLimit: LYRA_DEFAULT_knowledgeBaseAdminInputLimit,
    noData: LYRA_DEFAULT_noData,
    ragEvalDashboardAllSlices: LYRA_DEFAULT_ragEvalDashboardAllSlices,
    ragEvalDashboardEmpty: LYRA_DEFAULT_ragEvalDashboardEmpty,
    ragEvalDashboardInputLimit: LYRA_DEFAULT_ragEvalDashboardInputLimit,
    ragEvalDashboardLabel: LYRA_DEFAULT_ragEvalDashboardLabel,
    ragEvalDashboardMetricUnavailable: LYRA_DEFAULT_ragEvalDashboardMetricUnavailable,
    ragEvalDashboardMetricsLimit: LYRA_DEFAULT_ragEvalDashboardMetricsLimit,
    ragEvalDashboardRuns: LYRA_DEFAULT_ragEvalDashboardRuns,
    ragEvalDashboardRunsLimit: LYRA_DEFAULT_ragEvalDashboardRunsLimit,
    ragEvalDashboardSliceUnavailable: LYRA_DEFAULT_ragEvalDashboardSliceUnavailable,
    ragEvalDashboardSlices: LYRA_DEFAULT_ragEvalDashboardSlices,
    ragEvalDashboardSlicesLimit: LYRA_DEFAULT_ragEvalDashboardSlicesLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'metrics',
    'runs',
  ]);

  protected static readonly appendOrderedCollectionProperties = Object.freeze(['runs']);
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-run-activate',
  ]);

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];

  /** Metric definitions shown as controls and used to format run values. */
  @property({ attribute: false }) metrics: readonly LyraRagEvaluationMetric[] =
    [];
  /** Evaluation runs displayed in the trend chart and run history. */
  @property({ attribute: false }) runs: readonly LyraRagEvaluationRun[] = [];
  /** Controlled id of the active metric; empty selects the first available metric. A non-empty
   *  value that matches no declared `metrics` entry selects no metric at all (no button renders
   *  `aria-pressed="true"`, and no chart renders) rather than silently substituting the first
   *  metric -- the host's own readback always agrees with what is rendered. */
  @property({ attribute: 'metric-id', converter: declaredDefaultConverter('') }) metricId = '';
  /** Controlled evaluation slice. An unavailable value is preserved and renders an explicit
   * localized state until the host changes it or supplies a matching run. */
  @property({ converter: declaredDefaultConverter('') }) slice = '';
  /** Visible dashboard heading and fallback overall-region name. Omitting it falls back to a
   *  localized default; an explicit empty string clears both. A non-empty host `aria-label`
   *  makes the host the sole overall owner; an explicitly empty host label stays empty. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** Omits the trend chart that otherwise renders when an active metric and matching runs exist. */
  @property({ type: Boolean, attribute: 'without-chart', reflect: true })
  withoutChart = false;
  /** Semantic level of the dashboard heading, with the run-history heading one level below it;
   *  `none` keeps the visible text without heading semantics. */
  @property({ attribute: 'heading-level', converter: declaredDefaultConverter('2') }) headingLevel: LyraHeadingLevel = '2';
  /** CSS block size forwarded to the composed trend chart. Removing the attribute restores the
   *  `220px` default. */
  @property({ attribute: 'chart-height', converter: declaredDefaultConverter('220px') })
  chartHeight = '220px';


  private metricsCache?: { source: unknown; value: LyraRagEvaluationMetric[] };
  private runsCache?: { source: unknown; value: LyraRagEvaluationRun[] };
  private rovingRunId = '';
  private activeMetricCache?: { metrics: readonly LyraRagEvaluationMetric[]; id: string; value: LyraRagEvaluationMetric | undefined };

  private get normalizedMetrics(): LyraRagEvaluationMetric[] {
    if (!this.metricsCache || this.metricsCache.source !== this.metrics)
      this.metricsCache = {
        source: this.metrics,
        value: firstByRetrievalIdentity(
          Array.isArray(this.metrics)
            ? this.metrics.filter(
                (metric): metric is LyraRagEvaluationMetric =>
                  isRecord(metric) &&
                  typeof metric['label'] === 'string' &&
                  typeof metric['category'] === 'string'
              )
            : [],
          (metric) => metric.id
        ),
      };
    return this.metricsCache.value;
  }

  private get normalizedRuns(): LyraRagEvaluationRun[] {
    if (!this.runsCache || this.runsCache.source !== this.runs)
      this.runsCache = {
        source: this.runs,
        value: firstByRetrievalIdentity(
          Array.isArray(this.runs)
            ? this.runs.filter(
                (run): run is LyraRagEvaluationRun =>
                  isRecord(run) &&
                  isNonBlankIdentity(run['id']) &&
                  typeof run['label'] === 'string' &&
                  isRecord(run['metrics'])
              )
            : [],
          (run) => run.id
        ),
      };
    return this.runsCache.value;
  }

  private readonly inputAnnouncements = new AnnouncementSinkController(this);
  private focusRepair?: ControlFocusRepairController;
  private chartFocus: ReturnType<typeof captureComposedFocusRepair> = null;
  private lastInputLimitNotice = '';
  private lastSlicesLimitNotice = '';
  private inputNoticeMounted = false;
  private derivationCache?: {
    runs: readonly LyraRagEvaluationRun[];
    metrics: readonly LyraRagEvaluationMetric[];
    slice: string;
    slices: readonly string[];
    visibleSlices: readonly string[];
    sliceAvailable: boolean;
    filtered: readonly LyraRagEvaluationRun[];
    rendered: readonly LyraRagEvaluationRun[];
    latest: ReadonlyMap<string, number | undefined>;
  };
  private renderedMetricsCache?: {
    metrics: readonly LyraRagEvaluationMetric[];
    active: LyraRagEvaluationMetric | undefined;
    value: readonly LyraRagEvaluationMetric[];
  };

  override connectedCallback(): void {
    super.connectedCallback();
    if (!this.focusRepair) this.focusRepair = repairControlFocusOnUpdate(this, () => this.focusFallbacks());
    if (this.hasUpdated) this.requestUpdate();
  }

  /** Where focus goes when the focused part leaves and no sibling control survives: the run holding
   *  the Tab stop, then every other control group, and finally the base region (an empty or
   *  unavailable-slice state may keep no control at all). */
  private focusFallbacks(): HTMLElement[] {
    const root = this.renderRoot;
    return CONTROL_GROUPS.flatMap((name) => [
      ...(name === 'run' ? root.querySelectorAll<HTMLElement>('[part="run"][tabindex="0"]') : []),
      ...root.querySelectorAll<HTMLElement>(`[part~="${name}"]`),
    ]).concat([...root.querySelectorAll<HTMLElement>('[part="base"]')]);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.inputNoticeMounted = false;
  }
  override adoptedCallback(): void {
    super.adoptedCallback();
    this.inputAnnouncements.adopted();
  }
  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // Focus on a trend point lives inside the composed chart, which the button repair never sees.
    const chart = this.hasUpdated ? this.renderRoot.querySelector(tag('lite-chart')) : null;
    this.chartFocus = chart && captureComposedFocusRepair(chart, this);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const chartFocus = this.chartFocus;
    this.chartFocus = null;
    if (chartFocus && !chartFocus.owner.isConnected) applyComposedFocusRepair(chartFocus, () => this.focusFallbacks());
    ensureLazyChildren(this, 'rag-eval-dashboard', true);
    // A detached update must not become the baseline the next connection stays quiet against.
    if (!this.isConnected) return;
    const derived = this.derivationCache;
    const inputNotice = this.inputLimitMessage();
    const slicesNotice = derived ? this.slicesLimitMessage(derived.visibleSlices.length, derived.slices.length) : '';
    // Each localized notice is its own message: an unchanged one is not read again.
    if (this.inputNoticeMounted) {
      if (inputNotice && inputNotice !== this.lastInputLimitNotice) this.inputAnnouncements.announcePolite(inputNotice);
      if (slicesNotice && slicesNotice !== this.lastSlicesLimitNotice) this.inputAnnouncements.announcePolite(slicesNotice);
    }
    this.lastInputLimitNotice = inputNotice;
    this.lastSlicesLimitNotice = slicesNotice;
    this.inputNoticeMounted = true;
  }
  private inputLimitMessage(): string {
    const counts = inputLimitCounts(this, 'runs');
    return counts ? this.localize('ragEvalDashboardInputLimit', undefined, counts) : '';
  }

  private derived(runs: readonly LyraRagEvaluationRun[], metrics: readonly LyraRagEvaluationMetric[]) {
    if (this.derivationCache?.runs === runs && this.derivationCache.metrics === metrics && this.derivationCache.slice === this.slice) return this.derivationCache;
    const slices = this.derivationCache?.runs === runs ? this.derivationCache.slices : this.slices(runs);
    const filtered = this.filteredRuns(runs);
    const sliceAvailable = !this.slice || slices.includes(this.slice);
    const visibleSlices = slices.slice(0, MAX_SLICE_CONTROLS - 1);
    if (this.slice && sliceAvailable && !visibleSlices.includes(this.slice)) visibleSlices[visibleSlices.length - 1] = this.slice;
    return this.derivationCache = {
      runs, metrics, slice: this.slice, slices, visibleSlices, sliceAvailable, filtered,
      rendered: filtered.slice(-MAX_RENDERED_RUNS),
      latest: this.latestValues(metrics, filtered),
    };
  }

  /** The newest finite value of every metric, from one backward pass over `runs`. Each run is read
   *  through its own metric keys, so the cost is bounded by the admitted metric entries rather
   *  than by metrics times runs, and the pass stops once every metric has a value. */
  private latestValues(
    metrics: readonly LyraRagEvaluationMetric[],
    runs: readonly LyraRagEvaluationRun[]
  ): ReadonlyMap<string, number | undefined> {
    const wanted = new Set(metrics.map((metric) => metric.id));
    const latest = new Map<string, number | undefined>();
    for (let index = runs.length - 1; index >= 0 && latest.size < wanted.size; index -= 1) {
      const values = runs[index]!.metrics;
      for (const id of Object.keys(values)) {
        if (!wanted.has(id) || latest.has(id)) continue;
        const value = values[id];
        if (typeof value === 'number' && Number.isFinite(value)) latest.set(id, value);
      }
    }
    return latest;
  }

  /** The bounded metric controls: the first entries, with an active metric past the ceiling
   *  taking the last position so the controlled selection always stays visible. */
  private renderedMetrics(
    metrics: readonly LyraRagEvaluationMetric[],
    active: LyraRagEvaluationMetric | undefined
  ): readonly LyraRagEvaluationMetric[] {
    if (metrics.length <= MAX_METRIC_CONTROLS) return metrics;
    const cached = this.renderedMetricsCache;
    if (cached?.metrics === metrics && cached.active === active) return cached.value;
    const value = metrics.slice(0, MAX_METRIC_CONTROLS);
    if (active && !value.includes(active)) value[value.length - 1] = active;
    this.renderedMetricsCache = { metrics, active, value };
    return value;
  }

  private activeMetric(
    metrics: readonly LyraRagEvaluationMetric[]
  ): LyraRagEvaluationMetric | undefined {
    if (this.activeMetricCache?.metrics === metrics && this.activeMetricCache.id === this.metricId) return this.activeMetricCache.value;
    const value = this.metricId ? metrics.find((metric) => metric.id === this.metricId) : metrics[0];
    this.activeMetricCache = { metrics, id: this.metricId, value };
    return value;
  }

  private slices(runs: readonly LyraRagEvaluationRun[]): string[] {
    // A blank or non-string slice would render an unnamed filter button.
    const slices = new Set<string>();
    for (const run of runs) {
      if (isNonBlankIdentity(run.slice)) slices.add(run.slice);
    }
    return [...slices];
  }

  private filteredRuns(
    runs: readonly LyraRagEvaluationRun[]
  ): readonly LyraRagEvaluationRun[] {
    return this.slice ? runs.filter((run) => run.slice === this.slice) : runs;
  }

  private formatMetric(
    metric: LyraRagEvaluationMetric,
    raw: number | undefined
  ): string {
    if (raw === undefined || !Number.isFinite(raw)) return this.localize('noData');
    if (metric.format === 'percent') {
      return formatAdaptiveShare(this.effectiveLocale, raw);
    }
    // Three fraction digits, widened for small non-zero values so they never read as `0`.
    return formatChartValue(raw, this.effectiveLocale);
  }

  /** Stops the composed trend chart's own interactive events (`lr-datum-activate`,
   *  `lr-category-activate`, `lr-zoom-request`, `lr-zoom`, legend visibility): the run buttons
   *  are the public activation surface, and the chart's windowed indices mean nothing outside it. */
  private containChartEvent = (event: Event): void => {
    if (event.composedPath()[0] === event.currentTarget) event.stopPropagation();
  };

  private requestMetric(metricId: string): void {
    this.emit('lr-metric-change-request', { metricId });
  }

  private requestSlice(slice: string): void {
    this.emit('lr-slice-change-request', { slice });
  }

  private activateRun(run: LyraRagEvaluationRun): void {
    this.emit('lr-run-activate', Object.freeze({ runId: run.id, run }));
  }

  private onRunKeyDown(event: KeyboardEvent, index: number, count: number): void {
    if (event.defaultPrevented) return;
    const buttons = this.shadowRoot?.querySelectorAll<HTMLButtonElement>('[part="run"]');
    const next = resolveListMove(event, {
      count, current: index, orientation: 'vertical',
      isAvailable: (candidate) => Boolean(buttons?.[candidate] && isRovingTargetAvailable(buttons[candidate]!)),
    });
    if (next === null) return;
    event.preventDefault();
    buttons?.[next]?.focus();
  }

  private slicesLimitMessage(count: number, total: number): string {
    return total > count ? this.localize('ragEvalDashboardSlicesLimit', undefined, {
      count: this.formatLocaleNumber(count), total: this.formatLocaleNumber(total),
    }) : '';
  }

  private renderSlices(
    slices: readonly string[], total = slices.length
  ): TemplateResult | typeof nothing {
    if (!slices.length) return nothing;
    const allSlicesPart = this.slice ? 'slice' : 'slice slice-selected';
    return html`
      <nav part="slices" aria-label=${this.localize('ragEvalDashboardSlices')}>
        <button
          part=${allSlicesPart}
          type="button"
          data-slice=""
          aria-pressed=${this.slice ? 'false' : 'true'}
          @click=${() => this.requestSlice('')}
        >
          ${this.localize('ragEvalDashboardAllSlices')}
        </button>
        ${slices.map((slice) => {
          const slicePart =
            this.slice === slice ? 'slice slice-selected' : 'slice';
          return html`
            <button
              part=${slicePart}
              type="button"
              data-slice=${slice}
              aria-pressed=${this.slice === slice ? 'true' : 'false'}
              @click=${() => this.requestSlice(slice)}
            >
              ${slice}
            </button>
          `;
        })}
        ${total > slices.length ? html`<p part="slices-limit" role="note">${this.slicesLimitMessage(slices.length, total)}</p>` : nothing}
      </nav>
    `;
  }

  override render(): TemplateResult {
    const metrics = this.normalizedMetrics;
    const runs = this.normalizedRuns;
    const derived = this.derived(runs, metrics);
    const slices = derived.slices;
    const visibleLabel =
      this.label === '' ? '' : (normalizeLabel(this.label) ?? this.localize('ragEvalDashboardLabel'));
    const level = resolveHeadingLevel(this.headingLevel, '2');
    const runsLevel = level && String(Math.min(6, +level + 1));
    const label = retrievalSemanticLabel(this, visibleLabel);
    const role = retrievalSemanticRole(this, 'region');
    const inputLimit = this.inputLimitMessage();
    const inputLimitNote = inputLimit ? html`<p part="input-limit" role="note">${inputLimit}</p>` : nothing;
    // One persistent region for every state, so focus resting on it survives a state change.
    return html`<section
      part="base"
      role=${role ?? nothing}
      aria-label=${label ?? nothing}
      tabindex="-1"
    >
      ${inputLimitNote}${renderMissingNotice(this)}
      ${runs.length
        ? html`<div part="heading" role=${level && visibleLabel ? 'heading' : nothing} aria-level=${level && visibleLabel ? level : nothing}>${visibleLabel}</div>
          ${this.renderSlices(derived.visibleSlices, slices.length)}
          ${derived.sliceAvailable
            ? this.renderResults(metrics, derived, runsLevel)
            : html`<lr-empty
                part="empty"
                .strings=${this.strings}
                heading=${this.localize('ragEvalDashboardSliceUnavailable', undefined, { slice: this.slice })}
              ></lr-empty>`}`
        : html`<lr-empty
            part="empty"
            .strings=${this.strings}
            heading=${this.localize('ragEvalDashboardEmpty')}
          ></lr-empty>`}
    </section>`;
  }

  private renderResults(
    metrics: readonly LyraRagEvaluationMetric[],
    derived: ReturnType<LyraRagEvalDashboard['derived']>,
    runsLevel: string | null | undefined
  ): TemplateResult {
    const active = this.activeMetric(metrics);
    const filtered = derived.filtered;
    const metricLimit = inputLimitCounts(this, 'metrics');
    // Business values (the metric cards' `latestValue`) are always computed from the full
    // `filtered` set below; only the chart/run-history DOM node count is bounded here.
    const runsTruncated = filtered.length > MAX_RENDERED_RUNS;
    const renderedRuns = derived.rendered;
    const rovingRunId = renderedRuns.some((run) => run.id === this.rovingRunId)
      ? this.rovingRunId : renderedRuns[0]?.id;
    return html`
        ${metrics.length ? html`<div part="metrics">
          ${this.renderedMetrics(metrics, active).map((metric) => {
            const selected = metric.id === active?.id;
            const metricPart = selected ? 'metric metric-selected' : 'metric';
            return html`
              <button
                part=${metricPart}
                type="button"
                data-metric-id=${metric.id}
                aria-pressed=${selected ? 'true' : 'false'}
                @click=${() => this.requestMetric(metric.id)}
              >
                <lr-stat
                  frame="plain"
                  .strings=${this.strings}
                  .label=${metric.label}
                  .value=${this.formatMetric(
                    metric,
                    derived.latest.get(metric.id)
                  )}
                ></lr-stat>
                <span part="metric-category">${metric.category}</span>
              </button>
            `;
          })}
        </div>` : nothing}
        ${metricLimit ? html`<p part="input-limit" role="note">${this.localize('knowledgeBaseAdminInputLimit', undefined, {
          collection: this.localize('ragEvalDashboardLabel'), ...metricLimit,
        })}</p>` : nothing}
        ${metrics.length > MAX_METRIC_CONTROLS
          ? html`<p part="metrics-limit" role="note">${this.localize('ragEvalDashboardMetricsLimit', undefined, {
              count: this.formatLocaleNumber(MAX_METRIC_CONTROLS),
            })}</p>`
          : nothing}
        ${!active && this.metricId
          ? html`<lr-empty
              part="metric-unavailable"
              .strings=${this.strings}
              heading=${this.localize('ragEvalDashboardMetricUnavailable', undefined, { metric: this.metricId })}
            ></lr-empty>`
          : nothing}
        ${!this.withoutChart && active && renderedRuns.length
          ? html`
              <div part="chart">
                <lr-lite-chart
                  type="line"
                  .strings=${this.strings}
                  .height=${this.chartHeight}
                  .labels=${guard([this.runs, this.slice], () =>
                    renderedRuns.map((run) => run.label)
                  )}
                  .datasets=${guard([this.runs, this.slice, active], () => [
                    {
                      label: active.label,
                      data: renderedRuns.map((run) => {
                        const value = run.metrics[active.id];
                        return Number.isFinite(value) ? value : null;
                      }),
                    },
                  ])}
                  aria-label=${active.label}
                  @lr-datum-activate=${this.containChartEvent}
                  @lr-category-activate=${this.containChartEvent}
                  @lr-legend-visibility-change-request=${this.containChartEvent}
                  @lr-legend-visibility-change=${this.containChartEvent}
                  @lr-zoom-request=${this.containChartEvent}
                  @lr-zoom=${this.containChartEvent}
                  @lr-source-point-select=${this.containChartEvent}
                  @lr-source-category-select=${this.containChartEvent}
                ></lr-lite-chart>
              </div>
            `
          : nothing}
        <section part="runs">
          <div part="runs-heading" role=${runsLevel ? 'heading' : nothing} aria-level=${runsLevel || nothing}>${this.localize('ragEvalDashboardRuns')}</div>
          ${repeat(renderedRuns, (run) => run.id,
            (run, index) => html`
              <button
                part="run"
                type="button"
                tabindex=${run.id === rovingRunId ? '0' : '-1'}
                @focus=${() => {
                  // The first run already holds the Tab stop by default; recording it needs no render.
                  const moved = run.id !== rovingRunId;
                  this.rovingRunId = run.id;
                  if (moved) this.requestUpdate();
                }}
                @keydown=${(event: KeyboardEvent) => this.onRunKeyDown(event, index, renderedRuns.length)}
                @click=${() => this.activateRun(run)}
              >
                <span>${run.label}</span>
                ${active && Number.isFinite(run.metrics[active.id])
                  ? html`<span
                      >${this.formatMetric(
                        active,
                        run.metrics[active.id]
                      )}</span
                    >`
                  : nothing}
              </button>
            `
          )}
          ${runsTruncated
            ? html`<p part="limit" role="note">${this.localize(
                'ragEvalDashboardRunsLimit',
                undefined,
                { count: this.formatLocaleNumber(MAX_RENDERED_RUNS) }
              )}</p>`
            : nothing}
        </section>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-rag-eval-dashboard': LyraRagEvalDashboard;
  }
}
