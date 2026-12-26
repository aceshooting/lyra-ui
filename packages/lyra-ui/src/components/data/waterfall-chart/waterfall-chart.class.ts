import { html, nothing, svg, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { bdi, isolateText } from '../../../internal/bidi.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { literalSetConverter, trueDefaultBooleanConverter } from '../../../internal/converters.js';
import {
  isRepeatedActivationKey,
  isRovingTargetAvailable,
  resolveListMove,
  shouldIgnoreNavigationKey,
} from '../../../internal/list-navigation.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteRange } from '../../../internal/numbers.js';
import { OwnedResizeObserver, readInlineSize } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { styleMap } from '../../../internal/style-map.js';
import { layoutWaterfall, type WaterfallBarLayout, type WaterfallLayout } from './waterfall-chart-layout.js';
import {
  EMPTY_HOVER_DETAIL,
  buildWaterfallModel,
  formatWaterfallValue,
  waterfallStepDetail,
  type LyraWaterfallChartEventMap,
  type LyraWaterfallOrientation,
  type LyraWaterfallStep,
  type ResolvedWaterfallStep,
  type WaterfallModel,
  type WaterfallPolarity,
} from './waterfall-chart-model.js';
import { styles } from './waterfall-chart.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_waterfallChartLabel, LYRA_DEFAULT_waterfallColumnDelta, LYRA_DEFAULT_waterfallColumnRunningTotal, LYRA_DEFAULT_waterfallColumnStep, LYRA_DEFAULT_waterfallHideTable, LYRA_DEFAULT_waterfallLegendNegative, LYRA_DEFAULT_waterfallLegendPositive, LYRA_DEFAULT_waterfallLegendSubtotal, LYRA_DEFAULT_waterfallLegendUnchanged, LYRA_DEFAULT_waterfallShowTable, LYRA_DEFAULT_waterfallStepDeltaSummary, LYRA_DEFAULT_waterfallStepSelected, LYRA_DEFAULT_waterfallStepTotalSummary, LYRA_DEFAULT_waterfallSummary } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_accessibleLabelSeparator, LYRA_DEFAULT_chartData, LYRA_DEFAULT_chartInputLimit, LYRA_DEFAULT_chartLegend, LYRA_DEFAULT_chartTotal, LYRA_DEFAULT_chartValueLabel, LYRA_DEFAULT_noData } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraWaterfallChartEventMap,
  LyraWaterfallHoverEventDetail,
  LyraWaterfallOrientation,
  LyraWaterfallStep,
  LyraWaterfallStepEventDetail,
  LyraWaterfallStepKind,
} from './waterfall-chart-model.js';

const ORIENTATION_CONVERTER = literalSetConverter<LyraWaterfallOrientation>(
  ['vertical', 'horizontal'],
  'vertical',
);

const DEFAULT_PLOT_WIDTH = 560;
const DEFAULT_PLOT_HEIGHT = 300;
const MIN_VERTICAL_HEIGHT = 224;
const MAX_VERTICAL_HEIGHT = 448;
const READOUT_VALUE_TOKEN = '\uE000';

/**
 * `<lr-waterfall-chart>` — peer-free inline SVG waterfall bridge chart for financial variance,
 * budget attribution, and cumulative feature-contribution breakdowns.
 *
 * Renders sequential positive/negative delta bars bridged by optional dashed connectors into
 * baseline-anchored subtotal and total bars. Supports vertical and horizontal orientations,
 * distinct SVG `<pattern>` hatch encodings for colorblind and forced-colors accessibility,
 * RTL-aware roving tabindex keyboard navigation, a live inspection readout, and an accessible
 * tabular breakdown (`Step`, `Delta`, `Running Total`).
 *
 * @tagname lr-waterfall-chart
 * @customElement lr-waterfall-chart
 * @summary Peer-free SVG waterfall bridge chart with connectors, hatch encodings, keyboard navigation, and tabular view.
 * @event lr-step-select - Fired when a bar is clicked or activated with Enter or Space. Detail contains `id`, `index`, `step`, `kind`, `start`, `end`, `delta`, and `runningTotal`.
 * @event lr-step-hover - Fired when pointer hover or keyboard focus moves onto or clears from a bar. Detail fields are `null` when inspection clears.
 * @csspart base - The outer chart container.
 * @csspart header - Top toolbar containing the legend and data-table toggle.
 * @csspart legend - The list of polarity and total legend items. Absent while `withoutLegend` is set.
 * @csspart legend-item - One legend entry.
 * @csspart legend-swatch - The color and pattern swatch for a legend entry.
 * @csspart legend-label - The text label of a legend entry.
 * @csspart table-toggle - Button toggling visibility of the accessible data table.
 * @csspart plot-frame - Responsive border frame around the inline SVG plot.
 * @csspart plot - The inline SVG waterfall chart.
 * @csspart axis - The value axis ticks and gridlines group.
 * @csspart baseline - The zero-baseline reference line.
 * @csspart connector - A dashed bridge connector linking consecutive steps.
 * @csspart bar - An interactive step bar (`role="button"`).
 * @csspart bar-selected - Additional part token applied to the currently selected bar.
 * @csspart bar-label - A step category label along the category axis.
 * @csspart bar-value - The formatted value label drawn beside a bar, unless `without-values` is set.
 * @csspart readout - Summary and live hover/focus/selection readout panel.
 * @csspart table-wrap - Scrollable container wrapping the data table.
 * @csspart table - The accessible `Step`, `Delta`, `Running Total` breakdown table.
 * @csspart empty - Empty-state container shown when `steps` has no valid entries.
 * @csspart limit - Localized notice shown when `steps` exceeds the rendered or admitted limit.
 * @cssprop [--lr-waterfall-positive-color=var(--lr-color-success)] - Fill color for positive delta bars.
 * @cssprop [--lr-waterfall-negative-color=var(--lr-color-danger)] - Fill color for negative delta bars.
 * @cssprop [--lr-waterfall-total-color=var(--lr-color-brand)] - Fill color for subtotal and total bars.
 * @cssprop [--lr-waterfall-neutral-color=var(--lr-color-neutral)] - Fill color for zero-value delta bars.
 * @cssprop [--lr-waterfall-connector-color=var(--lr-color-border-strong)] - Stroke color for dashed bridge connectors.
 * @cssprop [--lr-waterfall-height=auto] - Optional explicit block size for the vertical SVG plot.
 * @status experimental
 * @since 38.3.0
 */
export class LyraWaterfallChart extends LyraElement<LyraWaterfallChartEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    accessibleLabelSeparator: LYRA_DEFAULT_accessibleLabelSeparator,
    chartData: LYRA_DEFAULT_chartData,
    chartInputLimit: LYRA_DEFAULT_chartInputLimit,
    chartLegend: LYRA_DEFAULT_chartLegend,
    chartTotal: LYRA_DEFAULT_chartTotal,
    chartValueLabel: LYRA_DEFAULT_chartValueLabel,
    noData: LYRA_DEFAULT_noData,
    waterfallChartLabel: LYRA_DEFAULT_waterfallChartLabel,
    waterfallColumnDelta: LYRA_DEFAULT_waterfallColumnDelta,
    waterfallColumnRunningTotal: LYRA_DEFAULT_waterfallColumnRunningTotal,
    waterfallColumnStep: LYRA_DEFAULT_waterfallColumnStep,
    waterfallHideTable: LYRA_DEFAULT_waterfallHideTable,
    waterfallLegendNegative: LYRA_DEFAULT_waterfallLegendNegative,
    waterfallLegendPositive: LYRA_DEFAULT_waterfallLegendPositive,
    waterfallLegendSubtotal: LYRA_DEFAULT_waterfallLegendSubtotal,
    waterfallLegendUnchanged: LYRA_DEFAULT_waterfallLegendUnchanged,
    waterfallShowTable: LYRA_DEFAULT_waterfallShowTable,
    waterfallStepDeltaSummary: LYRA_DEFAULT_waterfallStepDeltaSummary,
    waterfallStepSelected: LYRA_DEFAULT_waterfallStepSelected,
    waterfallStepTotalSummary: LYRA_DEFAULT_waterfallStepTotalSummary,
    waterfallSummary: LYRA_DEFAULT_waterfallSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['steps']);

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-step-select',
    'lr-step-hover',
  ]);

  static override styles = [LyraElement.styles, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    showConnectors: ['withoutConnectors', (value) => !value, (value) => !value],
    showValues: ['withoutValues', (value) => !value, (value) => !value],
    showTable: 'withDataTable',
    selectedId: 'selectedKey',
  };

  /** Ordered waterfall steps. Assigned arrays are detached, bounded, and frozen on admission. */
  @property({ attribute: false }) steps: readonly LyraWaterfallStep[] = [];

  private _orientation: LyraWaterfallOrientation = 'vertical';

  /** Chart axis orientation: vertical columns or horizontal rows.
   * @default 'vertical' */
  @property({ reflect: true, converter: ORIENTATION_CONVERTER })
  get orientation(): LyraWaterfallOrientation {
    return this._orientation;
  }
  set orientation(next: LyraWaterfallOrientation) {
    const normalized = ORIENTATION_CONVERTER.normalizeReflected(this, 'orientation', next);
    const previous = this._orientation;
    if (previous === normalized) return;
    this._orientation = normalized;
    this.requestUpdate('orientation', previous);
  }

  /** Leaves out the dashed bridge connectors linking each bar's ending total to the next bar. */
  @property({ type: Boolean, reflect: true, attribute: 'without-connectors' })
  withoutConnectors = false;

  /** Leaves out the formatted value labels beside each bar. */
  @property({ type: Boolean, reflect: true, attribute: 'without-values' })
  withoutValues = false;

  /** Omits the built-in polarity and total legend. Bar encodings, readout and the data table stay intact. */
  @property({ type: Boolean, reflect: true, attribute: 'without-legend' })
  withoutLegend = false;

  /** Displays the accessible tabular breakdown (`Step`, `Delta`, `Running Total`) visibly below the chart. */
  @property({ type: Boolean, reflect: true, attribute: 'with-data-table' })
  withDataTable = false;

  /**
   * Draws the bridge connectors.
   * @deprecated Use `without-connectors` (`withoutConnectors`), which has the opposite meaning.
   */
  @property({ type: Boolean, attribute: 'show-connectors', converter: trueDefaultBooleanConverter })
  showConnectors = true;

  /**
   * Displays formatted value labels beside each bar.
   * @deprecated Use `without-values` (`withoutValues`), which has the opposite meaning.
   */
  @property({ type: Boolean, attribute: 'show-values', converter: trueDefaultBooleanConverter })
  showValues = true;

  /** Shows the data table. @deprecated Use `with-data-table` (`withDataTable`). */
  @property({ type: Boolean, attribute: 'show-table' })
  showTable = false;

  /** Custom numeric value formatter. Falls back to locale-aware `Intl.NumberFormat` when unset, throwing, or returning nullish. */
  @property({ attribute: false })
  formatValue?: (value: number, step?: LyraWaterfallStep) => string;

  /** Key of the currently selected step. */
  @property({ attribute: 'selected-key' }) selectedKey?: string;

  /** Identifier of the currently selected step. @deprecated Use `selected-key` (`selectedKey`). */
  @property({ attribute: 'selected-id' }) selectedId?: string;

  /** Accessible chart name. A host `aria-label` takes precedence. */
  @property() label?: string;

  /** Custom message displayed when `steps` contains no valid entries. */
  @property({ attribute: 'empty-label' }) emptyLabel?: string;

  @state() private hoveredId?: string;
  @state() private inspectedId?: string;
  @state() private focusedId?: string;
  @state() private plotWidth = DEFAULT_PLOT_WIDTH;

  private readonly idPrefix = nextId('waterfall');
  private readonly announcer = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly resizeObserver: OwnedResizeObserver;
  private readonly resizeFrame = new OwnedFrame(this);
  private observedBase?: Element;
  private pendingWidth?: number;
  private lastEmittedHoverId: string | null = null;
  private pendingHoverSync = false;
  private restoreBarFocus?: () => boolean;
  private modelMemo?: { steps: unknown; model: WaterfallModel };

  constructor() {
    super();
    this.resizeObserver = new OwnedResizeObserver(this, (entries) => {
      for (const entry of entries) {
        if (entry.target !== this.observedBase) continue;
        const nextWidth = readInlineSize(entry);
        if (nextWidth === undefined || nextWidth <= 0) continue;
        if (Math.abs(nextWidth - this.plotWidth) < 1) continue;
        this.pendingWidth = nextWidth;
        this.resizeFrame.schedule(() => {
          const width = this.pendingWidth;
          this.pendingWidth = undefined;
          if (width !== undefined && Math.abs(width - this.plotWidth) >= 1) {
            this.plotWidth = width;
          }
        });
      }
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.observeContainer();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.resizeObserver.clear();
    this.resizeFrame.cancel();
    this.observedBase = undefined;
    this.pendingWidth = undefined;
    this.hoveredId = undefined;
    this.inspectedId = undefined;
    this.lastEmittedHoverId = null;
    this.pendingHoverSync = false;
    this.restoreBarFocus = undefined;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!changed.has('steps')) return;
    const model = this.resolveModel();
    const idSet = new Set(model.steps.map((step) => step.id));
    if (this.focusedId && !idSet.has(this.focusedId)) {
      this.restoreBarFocus = shadowFocusTarget(this)?.matches('g[data-step-index]')
        ? captureFocusContinuity(this)
        : undefined;
      this.focusedId = undefined;
    }
    let hoverAffected = this.lastEmittedHoverId !== null && !idSet.has(this.lastEmittedHoverId);
    if (this.hoveredId && !idSet.has(this.hoveredId)) {
      this.hoveredId = undefined;
      hoverAffected = true;
    }
    if (this.inspectedId && !idSet.has(this.inspectedId)) {
      this.inspectedId = undefined;
      hoverAffected = true;
    }
    if (hoverAffected) this.pendingHoverSync = true;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.isConnected) return;
    this.observeContainer();
    if (this.pendingHoverSync) {
      this.pendingHoverSync = false;
      this.publishHover(this.resolveModel(), this.hoveredId ?? this.inspectedId);
    }
    const retainsFocus = this.restoreBarFocus;
    if (retainsFocus) {
      this.restoreBarFocus = undefined;
      const target = this.shadowRoot?.querySelector<SVGElement>('g[data-step-index][tabindex="0"]');
      queueMicrotask(() => {
        if (target?.isConnected && !shadowFocusTarget(this) && retainsFocus()) target.focus();
      });
    }
  }

  private observeContainer(): void {
    const base = this.shadowRoot?.querySelector('[part="base"]') ?? undefined;
    if (base === this.observedBase) return;
    this.resizeObserver.clear();
    this.observedBase = base;
    if (base) this.resizeObserver.observe(base);
  }

  private resolveModel(): WaterfallModel {
    const memo = this.modelMemo;
    if (memo && memo.steps === this.steps) return memo.model;
    const model = buildWaterfallModel(this.steps);
    this.modelMemo = { steps: this.steps, model };
    return model;
  }

  private formatNumber(value: number, explicitSign: boolean, step?: LyraWaterfallStep): string {
    return formatWaterfallValue(value, this.effectiveLocale, {
      explicitSign,
      step,
      formatter: this.formatValue,
    });
  }

  private polarityLabel(polarity: WaterfallPolarity): string {
    switch (polarity) {
      case 'positive':
        return this.localize('waterfallLegendPositive');
      case 'negative':
        return this.localize('waterfallLegendNegative');
      case 'neutral':
        return this.localize('waterfallLegendUnchanged');
      case 'subtotal':
        return this.localize('waterfallLegendSubtotal');
      case 'total':
        return this.localize('chartTotal');
    }
  }

  private stepAriaLabel(step: ResolvedWaterfallStep): string {
    const kind = this.polarityLabel(step.polarity);
    const total = this.formatNumber(step.runningTotal, false, step.step);
    if (step.kind === 'delta') {
      const delta = this.formatNumber(step.delta, true, step.step);
      return this.localize('waterfallStepDeltaSummary', undefined, {
        label: step.label,
        kind,
        delta,
        total,
      });
    }
    return this.localize('waterfallStepTotalSummary', undefined, {
      label: step.label,
      kind,
      total,
    });
  }

  private patternId(polarity: WaterfallPolarity): string | undefined {
    switch (polarity) {
      case 'positive':
        return `${this.idPrefix}-pat-pos`;
      case 'negative':
        return `${this.idPrefix}-pat-neg`;
      case 'subtotal':
        return `${this.idPrefix}-pat-sub`;
      case 'neutral':
        return `${this.idPrefix}-pat-neu`;
      case 'total':
        return undefined;
    }
  }

  private barFillClass(polarity: WaterfallPolarity): string {
    switch (polarity) {
      case 'positive':
        return 'bar-fill bar-fill-positive';
      case 'negative':
        return 'bar-fill bar-fill-negative';
      case 'subtotal':
        return 'bar-fill bar-fill-subtotal';
      case 'total':
        return 'bar-fill bar-fill-total';
      case 'neutral':
        return 'bar-fill bar-fill-neutral';
    }
  }

  private publishHover(model: WaterfallModel, nextIdValue: string | undefined): void {
    const resolved = nextIdValue ? model.steps.find((item) => item.id === nextIdValue) : undefined;
    const emittedId = resolved?.id ?? null;
    if (emittedId === this.lastEmittedHoverId) return;
    this.lastEmittedHoverId = emittedId;
    if (!this.isConnected) return;
    this.emit('lr-step-hover', resolved ? waterfallStepDetail(resolved) : EMPTY_HOVER_DETAIL);
  }

  private selectStep(step: ResolvedWaterfallStep): void {
    if (!this.isConnected) return;
    this.selectedKey = step.id;
    this.focusedId = step.id;
    this.emit('lr-step-select', waterfallStepDetail(step));
    this.announcer.announcePolite(
      this.localize('waterfallStepSelected', undefined, { summary: this.stepAriaLabel(step) }),
    );
  }

  private handleBarKeyDown(
    event: KeyboardEvent,
    step: ResolvedWaterfallStep,
    model: WaterfallModel,
  ): void {
    if (!this.isConnected || shouldIgnoreNavigationKey(event)) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!isRepeatedActivationKey(event)) this.selectStep(step);
      return;
    }
    if (event.key === 'Escape') {
      if (this.hoveredId !== undefined || this.inspectedId !== undefined) {
        event.preventDefault();
        this.hoveredId = undefined;
        this.inspectedId = undefined;
        this.publishHover(model, undefined);
      }
      return;
    }
    const direction = this.effectiveDirection;
    const bars = this.shadowRoot?.querySelectorAll<SVGElement>('g[data-step-index]');
    const isAvailable = (index: number): boolean => {
      const candidate = bars?.[index];
      return candidate !== undefined && isRovingTargetAvailable(candidate);
    };
    const nextIndex = resolveListMove(event, {
      count: model.steps.length,
      current: step.index,
      orientation: 'both',
      direction,
      wrap: false,
      clamp: true,
      isAvailable,
    });
    if (nextIndex === null) return;
    event.preventDefault();
    const targetStep = model.steps[nextIndex]!;
    this.focusedId = targetStep.id;
    this.inspectedId = targetStep.id;
    this.publishHover(model, targetStep.id);
    bars?.[nextIndex]?.focus();
  }

  private renderPatternDefs(): TemplateResult {
    const posId = `${this.idPrefix}-pat-pos`;
    const negId = `${this.idPrefix}-pat-neg`;
    const subId = `${this.idPrefix}-pat-sub`;
    const neuId = `${this.idPrefix}-pat-neu`;
    return svg`<defs>
      <pattern id=${posId} width="8" height="8" patternUnits="userSpaceOnUse">
        <path class="pattern-ink" d="M-2,8 L8,-2 M4,10 L10,4" stroke-width="1.5" fill="none"></path>
      </pattern>
      <pattern id=${negId} width="8" height="8" patternUnits="userSpaceOnUse">
        <path class="pattern-ink" d="M-2,0 L8,10 M4,-2 L10,4" stroke-width="1.5" fill="none"></path>
      </pattern>
      <pattern id=${subId} width="6" height="6" patternUnits="userSpaceOnUse">
        <circle class="pattern-ink" cx="3" cy="3" r="1.15" stroke="none"></circle>
      </pattern>
      <pattern id=${neuId} width="8" height="6" patternUnits="userSpaceOnUse">
        <line class="pattern-ink" x1="0" y1="3" x2="8" y2="3" stroke-width="1.5"></line>
      </pattern>
    </defs>`;
  }

  private renderLegend(model: WaterfallModel): TemplateResult {
    const hasSubtotal = model.steps.some((step) => step.kind === 'subtotal');
    const entries: readonly { readonly polarity: WaterfallPolarity; readonly label: string }[] = [
      { polarity: 'positive', label: this.polarityLabel('positive') },
      { polarity: 'negative', label: this.polarityLabel('negative') },
      ...(hasSubtotal ? [{ polarity: 'subtotal' as const, label: this.polarityLabel('subtotal') }] : []),
      { polarity: 'total', label: this.polarityLabel('total') },
    ];
    return html`<ul part="legend" aria-label=${this.localize('chartLegend')}>
      ${entries.map((entry) => {
        const pat = this.patternId(entry.polarity);
        return html`<li part="legend-item">
          <span part="legend-swatch" aria-hidden="true">
            <svg class="legend-swatch-svg" viewBox="0 0 12 12" aria-hidden="true">
              <rect class=${this.barFillClass(entry.polarity)} x="0" y="0" width="12" height="12"></rect>
              ${pat ? svg`<rect class="bar-pattern" x="0" y="0" width="12" height="12" fill=${`url(#${pat})`}></rect>` : nothing}
            </svg>
          </span>
          <span part="legend-label">${entry.label}</span>
        </li>`;
      })}
    </ul>`;
  }

  private renderBar(
    bar: WaterfallBarLayout,
    model: WaterfallModel,
    selectedId: string | undefined,
    focusedId: string | undefined,
  ): TemplateResult {
    const { resolved } = bar;
    const isSelected = selectedId !== undefined && resolved.id === selectedId;
    const isFocusedStop = resolved.id === focusedId;
    const patId = this.patternId(resolved.polarity);

    return svg`<g
      part=${isSelected ? 'bar bar-selected' : 'bar'}
      role="button"
      tabindex=${isFocusedStop ? '0' : '-1'}
      aria-pressed=${isSelected ? 'true' : 'false'}
      aria-label=${this.stepAriaLabel(resolved)}
      data-step-index=${resolved.index}
      data-step-id=${resolved.id}
      data-kind=${resolved.kind}
      data-polarity=${resolved.polarity}
      ?data-selected=${isSelected}
      @pointerenter=${(event: PointerEvent) => {
        if (event.pointerType === 'touch') return;
        this.hoveredId = resolved.id;
        this.publishHover(model, resolved.id);
      }}
      @pointerleave=${() => {
        if (this.hoveredId === resolved.id) {
          this.hoveredId = undefined;
          this.publishHover(model, this.inspectedId);
        }
      }}
      @focus=${() => {
        this.focusedId = resolved.id;
        this.inspectedId = resolved.id;
        this.publishHover(model, this.hoveredId ?? resolved.id);
      }}
      @blur=${() => {
        if (this.inspectedId === resolved.id) {
          this.inspectedId = undefined;
          this.publishHover(model, this.hoveredId);
        }
      }}
      @keydown=${(event: KeyboardEvent) => this.handleBarKeyDown(event, resolved, model)}
      @click=${() => this.selectStep(resolved)}
    >
      <rect
        class=${this.barFillClass(resolved.polarity)}
        x=${bar.x}
        y=${bar.y}
        width=${bar.width}
        height=${bar.height}
        rx="2"
        style=${styleMap(resolved.color === undefined ? {} : { '--_lr-waterfall-step-color': resolved.color })}
        aria-hidden="true"
      ></rect>
      ${patId
        ? svg`<rect
            class="bar-pattern"
            x=${bar.x}
            y=${bar.y}
            width=${bar.width}
            height=${bar.height}
            rx="2"
            fill=${`url(#${patId})`}
            aria-hidden="true"
          ></rect>`
        : nothing}
      <rect
        class="bar-outline"
        x=${bar.x}
        y=${bar.y}
        width=${bar.width}
        height=${bar.height}
        rx="2"
        aria-hidden="true"
      ></rect>
    </g>`;
  }

  private renderBarAnnotations(bars: readonly WaterfallBarLayout[]): TemplateResult {
    return svg`<g class="bar-annotations" aria-hidden="true">
      ${bars.map((bar) => {
        const { resolved } = bar;
        const barValueText =
          resolved.kind === 'delta'
            ? this.formatNumber(resolved.delta, true, resolved.step)
            : this.formatNumber(resolved.end, false, resolved.step);
        return svg`
          ${!this.withoutValues
            ? svg`<text
                part="bar-value"
                x=${bar.valueX}
                y=${bar.valueY}
                text-anchor=${bar.valueAnchor}
              >${barValueText}</text>`
            : nothing}
          ${bar.showCategoryLabel
            ? svg`<text
                part="bar-label"
                x=${bar.categoryX}
                y=${bar.categoryY}
                text-anchor=${bar.categoryAnchor}
              >${bar.categoryLabel}</text>`
            : nothing}
        `;
      })}
    </g>`;
  }

  private renderPlot(
    model: WaterfallModel,
    layout: WaterfallLayout,
    name: string,
    selectedId: string | undefined,
    focusedId: string | undefined,
  ): TemplateResult {
    return html`<div part="plot-frame">
      <svg
        part="plot"
        role="group"
        aria-label=${name}
        viewBox=${`0 0 ${layout.width} ${layout.height}`}
      >
        ${this.renderPatternDefs()}
        <g part="axis" aria-hidden="true">
          ${layout.ticks.map(
            (tick) => svg`
              <line class="grid-line" x1=${tick.lineX1} y1=${tick.lineY1} x2=${tick.lineX2} y2=${tick.lineY2}></line>
              ${tick.showLabel
                ? svg`<text
                    class="axis-tick-label"
                    x=${tick.labelX}
                    y=${tick.labelY}
                    text-anchor=${tick.textAnchor}
                  >${this.formatNumber(tick.value, false)}</text>`
                : nothing}
            `,
          )}
        </g>
        <line
          part="baseline"
          x1=${layout.baseline.x1}
          y1=${layout.baseline.y1}
          x2=${layout.baseline.x2}
          y2=${layout.baseline.y2}
          aria-hidden="true"
        ></line>
        ${!this.withoutConnectors
          ? layout.connectors.map(
              (connector) => svg`<line
                part="connector"
                x1=${connector.x1}
                y1=${connector.y1}
                x2=${connector.x2}
                y2=${connector.y2}
                aria-hidden="true"
              ></line>`,
            )
          : nothing}
        ${repeat(
          layout.bars,
          (bar) => bar.resolved.id,
          (bar) => this.renderBar(bar, model, selectedId, focusedId),
        )}
        ${this.renderBarAnnotations(layout.bars)}
      </svg>
    </div>`;
  }

  private renderReadout(
    model: WaterfallModel,
    activeStep: ResolvedWaterfallStep | undefined,
  ): TemplateResult {
    if (!activeStep) {
      const finalStep = model.steps[model.steps.length - 1]!;
      return html`<div part="readout">
        <span class="readout-meta">${this.localize('waterfallSummary', undefined, {
          count: this.formatLocaleNumber(model.steps.length),
          pluralCount: model.steps.length,
          total: this.formatNumber(finalStep.runningTotal, false, finalStep.step),
        })}</span>
      </div>`;
    }
    const kindLabel = this.polarityLabel(activeStep.polarity);
    const totalText = this.formatNumber(activeStep.runningTotal, false, activeStep.step);
    const deltaText =
      activeStep.kind === 'delta'
        ? this.formatNumber(activeStep.delta, true, activeStep.step)
        : undefined;
    const runningTotalPattern = this.localize('chartValueLabel', undefined, {
      label: this.localize('waterfallColumnRunningTotal'),
      value: READOUT_VALUE_TOKEN,
    });
    const tokenIndex = runningTotalPattern.indexOf(READOUT_VALUE_TOKEN);
    const runningTotalReadout = tokenIndex === -1
      ? html`<span class="readout-meta">${runningTotalPattern}</span>`
      : html`<span class="readout-running-total">${tokenIndex > 0
          ? html`<span class="readout-meta">${runningTotalPattern.slice(0, tokenIndex)}</span>`
          : nothing}<span class="readout-value">${totalText}</span>${tokenIndex + READOUT_VALUE_TOKEN.length < runningTotalPattern.length
          ? html`<span class="readout-meta">${runningTotalPattern.slice(tokenIndex + READOUT_VALUE_TOKEN.length)}</span>`
          : nothing}</span>`;
    return html`<div part="readout">
      <span class="readout-label">${bdi(activeStep.label)}</span>
      <span class="readout-meta">${kindLabel}</span>
      ${deltaText === undefined
        ? nothing
        : html`<span class="readout-value">${deltaText}</span>`}
      ${runningTotalReadout}
      ${activeStep.note === undefined
        ? nothing
        : html`<span class="readout-note">${bdi(activeStep.note)}</span>`}
    </div>`;
  }

  private renderTable(
    model: WaterfallModel,
    name: string,
    selectedId: string | undefined,
  ): TemplateResult {
    const tableId = `${this.idPrefix}-table`;
    const caption = [name, this.localize('chartData')].join(this.localize('accessibleLabelSeparator'));
    return html`<div part="table-wrap" class=${this.withDataTable ? nothing : 'sr-only'}>
      <table part="table" id=${tableId}>
        <caption>${bdi(caption)}</caption>
        <thead>
          <tr>
            <th scope="col">${this.localize('waterfallColumnStep')}</th>
            <th scope="col">${this.localize('waterfallColumnDelta')}</th>
            <th scope="col">${this.localize('waterfallColumnRunningTotal')}</th>
          </tr>
        </thead>
        <tbody>
          ${model.steps.map((step) => {
            const isSelected = selectedId !== undefined && step.id === selectedId;
            const deltaCell =
              step.kind === 'delta'
                ? this.formatNumber(step.delta, true, step.step)
                : '—';
            const totalCell = this.formatNumber(step.runningTotal, false, step.step);
            return html`<tr data-kind=${step.kind} ?data-selected=${isSelected}>
              <th scope="row">${bdi(step.label)}</th>
              <td>${isolateText(deltaCell, 'ltr')}</td>
              <td>${isolateText(totalCell, 'ltr')}</td>
            </tr>`;
          })}
        </tbody>
      </table>
    </div>`;
  }

  override render(): TemplateResult {
    const model = this.resolveModel();
    const chartName =
      hostAriaLabel(this) ??
      normalizeLabel(this.label) ??
      this.localize('waterfallChartLabel');

    if (model.steps.length === 0) {
      const emptyText = normalizeLabel(this.emptyLabel) ?? this.localize('noData');
      return html`<div part="base">
        <p part="empty" role="group" aria-label=${chartName}>${bdi(emptyText)}</p>
      </div>`;
    }

    const selectedId = normalizeLabel(this.selectedKey);
    const idSet = new Set(model.steps.map((step) => step.id));
    const effectiveSelectedId = selectedId && idSet.has(selectedId) ? selectedId : undefined;
    const effectiveFocusedId =
      (this.focusedId && idSet.has(this.focusedId) ? this.focusedId : undefined) ??
      effectiveSelectedId ??
      model.steps[0]?.id;
    const effectiveHoveredId = this.hoveredId && idSet.has(this.hoveredId) ? this.hoveredId : undefined;
    const effectiveInspectedId =
      this.inspectedId && idSet.has(this.inspectedId) ? this.inspectedId : undefined;
    const activeId = effectiveHoveredId ?? effectiveInspectedId ?? effectiveSelectedId;
    const activeStep = activeId ? model.steps.find((step) => step.id === activeId) : undefined;

    const verticalHeight = Math.round(
      finiteRange(this.plotWidth * 0.52, DEFAULT_PLOT_HEIGHT, MIN_VERTICAL_HEIGHT, MAX_VERTICAL_HEIGHT),
    );
    const layout = layoutWaterfall(model, {
      orientation: this.orientation,
      width: this.plotWidth,
      height: verticalHeight,
      rtl: this.effectiveDirection === 'rtl',
      showValues: !this.withoutValues,
    });

    const tableId = `${this.idPrefix}-table`;
    const limitReached = model.truncated || publicCollectionTruncation(this, 'steps') !== undefined;

    return html`<div part="base">
      <div part="header">
        ${this.withoutLegend ? nothing : this.renderLegend(model)}
        <button
          part="table-toggle"
          type="button"
          aria-expanded=${this.withDataTable ? 'true' : 'false'}
          aria-controls=${tableId}
          @click=${() => {
            this.withDataTable = !this.withDataTable;
          }}
        >${this.withDataTable ? this.localize('waterfallHideTable') : this.localize('waterfallShowTable')}</button>
      </div>
      ${this.renderPlot(model, layout, chartName, effectiveSelectedId, effectiveFocusedId)}
      ${this.renderReadout(model, activeStep)}
      ${this.renderTable(model, chartName, effectiveSelectedId)}
      ${limitReached
        ? html`<p part="limit" role="note">${this.localize('chartInputLimit')}</p>`
        : nothing}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-waterfall-chart': LyraWaterfallChart;
  }
}
