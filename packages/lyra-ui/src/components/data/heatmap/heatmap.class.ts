import { matrixRectangle } from './heatmap-matrix-source.js';
import type { HeatmapMatrixSourceController, HeatmapSourceHost, HeatmapSourceMessages } from './heatmap-source-view.js';
import type { LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapMatrixReducer, LyraHeatmapTile } from './heatmap-matrix-source.js';
export type { LyraHeatmapMatrixSource, LyraHeatmapMatrixViewport, LyraHeatmapMatrixReducer, LyraHeatmapTile, LyraHeatmapMatrixRangeSelectDetail } from './heatmap-matrix-source.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { html, isServer, nothing, type PropertyDeclaration, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { finiteCount, finiteInteger, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { activateNonmodalOverlay, type OverlayHandle } from '../../../internal/nonmodal-overlay-manager.js';
import {
  OwnedIntersectionObserver, OwnedResizeObserver, currentFonts, readIntersecting, watchDevicePixelRatio, watchFontLoads,
} from '../../../internal/owned-observer.js';
import { LYRA_CONTEXT_UPDATE } from '../../../internal/context-update.js';
import { formatCallerChartValue } from '../../../internal/chart-number-format.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { styles } from './heatmap.styles.js';
export { hexToRgb, resolveRgb } from './heatmap-colors.js';
import { DEFAULT_BUCKET_COUNT, MAX_HEATMAP_CELLS, MAX_ACCESSIBLE_HEATMAP_CELLS, normalizeBucketCount } from './heatmap-limits.js';
export { MAX_BUCKET_COUNT, MAX_HEATMAP_CELLS, MAX_HEATMAP_DECORATIONS, MAX_ACCESSIBLE_HEATMAP_CELLS, normalizeBucketCount } from './heatmap-limits.js';
import { heatmapCsv } from './heatmap-export.js';
import { renderHeatmapAxisTargets, type AxisTargetTemplates } from './heatmap-axis-targets.js';
import { renderHeatmapLegendScale } from './heatmap-legend.js';
import { heatmapTooltipAnchor } from './heatmap-scrollport.js';
import { resolveCsvTextOptions, type LyraCsvTextOptions, type LyraResolvedCsvTextOptions } from '../../../internal/csv.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import {
  labelExtentConverter,
  STICKY_LABELS,
  LEGEND_PLACEMENT,
  AXIS_SELECTION,
  CAL_CELL,
  DEFAULT_MATRIX_CELL_SIZE,
  MAX_MATRIX_ROW_HEIGHT,
  FIT_MIN_CELL,
  optionalCellSizeConverter,
  DEFAULT_MATRIX_DATA,
  normalizeCellSizeClamp,
  bucketCountConverter,
} from './heatmap-config.js';
import { legendStopsChanged } from './heatmap-model.js';
import type { LyraHeatmapAxisSelection, LyraHeatmapLegendPlacement, LyraHeatmapStickyLabels, OwnedAnimationFrame, HeatmapScale, HeatmapData, MatrixCellPos, CalendarCellPos, CellPos, HeatmapAnnotation, HeatmapLegendStop, HeatmapSelectedCell, LyraHeatmapMatrixGeometryChangeDetail, LyraHeatmapCalendarGeometry, LyraHeatmapEventMap, LyraHeatmapExportFormat } from './heatmap-model.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { samePos, HeatmapCells } from './heatmap-cells.js';
import { HeatmapLayout } from './heatmap-layout.js';
import { HeatmapPainter } from './heatmap-painter.js';
import { HeatmapSelection } from './heatmap-selection.js';
import { HeatmapFocus } from './heatmap-focus.js';
import {
  computeHeatmapAxisSelectionCounts,
  findHeatmapAxisRescueTarget,
  handleHeatmapAxisKeyDown,
  renderHeatmapAccessibleCells,
  renderHeatmapGridSurface,
  renderHeatmapLegend,
  renderHeatmapTooltip,
} from './heatmap-render.js';
import {
  buildHeatmapProjectionDescription,
  buildHeatmapSelectedCellDescription,
  computeDeferredFitContained,
  computeHeatmapHostSemantics,
  createHeatmapSourceMessages,
  exportHeatmapCanvasPng,
  formatHeatmapCalendarCellText,
  formatHeatmapMatrixCellText,
  HEATMAP_REDRAW_PROPERTIES,
  measureHeatmapTooltipBox,
  syncHeatmapColorStepsGradient,
  type HeatmapLocalizeFn,
  type HeatmapMessageKey,
} from './heatmap-semantics.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_heatmapCalendarCellLabel, LYRA_DEFAULT_heatmapCalendarLabel, LYRA_DEFAULT_heatmapDecorationLimit, LYRA_DEFAULT_heatmapDefaultColLabel, LYRA_DEFAULT_heatmapDefaultRowLabel, LYRA_DEFAULT_heatmapInputLimit, LYRA_DEFAULT_heatmapMatrixCellLabel, LYRA_DEFAULT_heatmapMatrixLabel, LYRA_DEFAULT_heatmapNoDataValue, LYRA_DEFAULT_heatmapProjectionLimit, LYRA_DEFAULT_heatmapSelectedCellLabel, LYRA_DEFAULT_heatmapSelectedCount, LYRA_DEFAULT_heatmapSourceError, LYRA_DEFAULT_heatmapSourceExactWindow, LYRA_DEFAULT_heatmapSourceKeyboardHelp, LYRA_DEFAULT_heatmapSourceMax, LYRA_DEFAULT_heatmapSourceMean, LYRA_DEFAULT_heatmapSourceMin, LYRA_DEFAULT_heatmapSourceRangeLabel, LYRA_DEFAULT_heatmapSourceSummary, LYRA_DEFAULT_heatmapValueLabel } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_sentencePair } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END
export type { CalendarCellPos, HeatmapAnnotation, HeatmapCalendarData, HeatmapData, HeatmapLegendStop, HeatmapMatrixData, HeatmapMode, HeatmapScale, HeatmapSelectedCell, HeatmapSelectionChangeDetail, HeatmapSelectionSource, LyraHeatmapCalendarGeometry, LyraHeatmapCellClickDetail, LyraHeatmapEventMap, LyraHeatmapExportFormat, LyraHeatmapMatrixGeometryChangeDetail, LyraHeatmapAxisSelection, LyraHeatmapLegendPlacement, LyraHeatmapStickyLabels, MatrixCellPos } from './heatmap-model.js';

/** Transient pointer/keyboard state that neither re-renders the accessible cell overlay nor
 *  rebuilds the host summary semantics. Axis-label focus only moves the axis buttons' tab stop. */
const OVERLAY_STATE_KEYS: ReadonlySet<string> = new Set(['hoverCell', 'focusedCell', 'liveText', 'axisFocus', 'tooltipSize']);

/**
 * `<lr-heatmap>` — a Canvas heatmap with a DPR-aware, resize-aware redraw loop. Its discriminated
 * `data` property selects `{ kind: "matrix", rowLabels, colLabels, values }` (default) or
 * `{ kind: "calendar", days, ... }`. Both modes support `scale="linear"` (default) and
 * `scale="sqrt"`, `fitToWidth` with `minCellSize`/`maxCellSize` clamps, `annotations`,
 * `legendStops`, `colorSteps`, `cellText`/`cellColor`/`cellInteractive`, `accessibleCells`,
 * `multiple` selection (`selectedCells`/`axisSelection`), `stickyLabels`, `fill`/`fitBlock`,
 * CSV/PNG `exportData()`, and provider-backed `matrixSource`.
 *
 * Both grid modes retain physical LTR geometry under `dir="rtl"` so column 0 and week 0 stay on
 * the physical left and ArrowLeft/ArrowRight retain physical direction. Under `forced-colors: active`,
 * the canvas automatically derives a legible system-color ramp (`Canvas`, `GrayText`, `Highlight`,
 * `CanvasText`) and legend bar without consumer media-query overrides. Full canvas redraws pause
 * while outside the viewport and coalesce when intersecting again. Matrix work defaults to 10,000
 * cells (`max-cells` up to 100,000); decorations retain up to 256 entries. Reassign `data`,
 * `annotations`, `legendStops`, `colorSteps`, or `selectedCells` after changes.
 *
 * @customElement lr-heatmap
 * @event lr-cell-activate - Fired on click, or Enter/Space on the focused/hovered cell (`{ row, col, value }` in matrix mode, `{ date, value }` in calendar mode).
 * @event lr-matrix-geometry-change - Fired after a matrix draw pass when `matrixGeometry` changes.
 * @event lr-calendar-geometry-change - Fired after a calendar draw pass when `calendarGeometry` changes.
 * @event lr-selection-change - Non-cancelable controlled multiple-selection proposal with frozen `HeatmapSelectionChangeDetail { selectedCells, source }`.
 * @event lr-matrix-range-select - A source aggregate range was activated; detail contains its revision, bounds and statistics.
 * @slot legend - Custom legend content rendered inside the built-in legend row (omitted while `withoutLegend` is set).
 * @csspart base - The heatmap wrapper.
 * @csspart canvas - The heatmap canvas.
 * @csspart grid - Scrollport for a matrix with interactive or frozen axis labels, fill, or fitBlock.
 * @csspart row-labels - The frozen row-label gutter, rendered while `stickyLabels` is `rows` or `both`.
 * @csspart col-labels - The frozen column-label band, rendered while `stickyLabels` is `cols` or `both`.
 * @csspart cells - The opt-in per-cell accessibility overlay.
 * @csspart row-label - A row-label toggle button while `axisSelection` is `rows` or `both` in `multiple` matrix mode.
 * @csspart row-label-pressed - Carried alongside `row-label` while every interactive cell in that row is selected.
 * @csspart col-label - A column-label toggle button while `axisSelection` is `cols` or `both` in `multiple` matrix mode.
 * @csspart col-label-pressed - Carried alongside `col-label` while every interactive cell in that column is selected.
 * @csspart cell - An opt-in native button for one matrix or calendar cell.
 * @csspart tooltip - The hover tooltip positioned over the hovered cell.
 * @csspart live-region - An aria-hidden shadow mirror of the keyboard announcement.
 * @csspart projection-limit - Localized assistive disclosure for bounded projections.
 * @csspart description - Screen-reader-only chart description or generated summary when `label` is set.
 * @csspart legend - The color legend row (absent while `withoutLegend` is set).
 * @csspart legend-lo - The low legend endpoint (omitted when `legendStops` is supplied).
 * @csspart legend-hi - The high legend endpoint (omitted when `legendStops` is supplied).
 * @csspart legend-stop - One discrete `legendStops` entry (swatch plus label).
 * @csspart legend-swatch - The color swatch of one `legendStops` entry.
 * @csspart legend-stop-label - The text of one `legendStops` entry.
 * @csspart legend-value-label - The trailing `valueLabel` caption in the legend row.
 * @csspart legend-annotation - An annotation label entry in the legend row.
 * @csspart source-status - Loading status for a source request.
 * @csspart source-error - Localized source failure.
 * @csspart source-retry - Button that reads the failed source again.
 * @csspart source-summary - Complete source and displayed viewport summary.
 * @csspart source-exact-window - Bounded exact source grid below the overview.
 * @cssprop [--lr-heatmap-axis-hover-bg=color-mix(in srgb, var(--lr-color-brand) 12%, transparent)] - Hover fill of an `axisSelection` label button.
 * @cssprop [--lr-heatmap-axis-pressed-color=var(--lr-color-brand)] - Edge marking a fully selected row or column label.
 * @cssprop [--lr-heatmap-scale-lo=var(--lr-color-brand-quiet)] - Low endpoint of the sequential color ramp.
 * @cssprop [--lr-heatmap-scale-hi=var(--lr-color-brand)] - High endpoint of the sequential color ramp.
 * @cssprop [--lr-heatmap-no-data-fill=var(--lr-color-no-data)] - Fill for cells with no value.
 * @cssprop [--lr-heatmap-label-font] - Font for axis/legend labels drawn on the canvas.
 * @cssprop [--lr-heatmap-tooltip-bg=var(--lr-color-surface)] - Hover tooltip background.
 * @cssprop [--lr-heatmap-tooltip-color=var(--lr-color-text)] - Hover tooltip text color.
 * @cssprop [--lr-heatmap-focus-ring-color=var(--lr-focus-ring-color)] - Focus ring around a focused cell.
 * @cssprop [--lr-heatmap-hover-ring-color=var(--lr-heatmap-focus-ring-color)] - Pointer hover outline on the canvas and accessible cells.
 * @cssprop [--lr-heatmap-annotation-color=var(--lr-color-danger)] - Border color for an annotated cell.
 * @cssprop [--lr-heatmap-selected-color=var(--lr-color-success)] - Border color for the selected cell.
 * @cssprop [--lr-heatmap-sticky-label-bg=var(--lr-color-surface)] - Opaque backdrop painted under a frozen `stickyLabels` band.
 * @cssprop [--lr-heatmap-grid-max-block-size=none] - Block-size ceiling of the `stickyLabels` scrollport.
 * @cssprop [--lr-heatmap-scroll-margin-block-start=0] - Block-start scroll margin on the host and focusable canvas, cell, and axis-label controls.
 * @cssprop [--lr-heatmap-legend-font-size=var(--lr-font-size-xs)] - Legend text size.
 * @cssprop [--lr-heatmap-legend-color=var(--lr-color-text-quiet)] - Legend text color.
 * @cssprop [--lr-heatmap-legend-font-family=inherit] - Legend font family.
 * @cssprop [--lr-heatmap-legend-font-variant-numeric=tabular-nums] - Numeric font variant for legend endpoint and stop labels.
 * @cssprop [--lr-heatmap-legend-divider=none] - Border shorthand of a divider on the legend edge facing the grid.
 * @cssprop [--lr-heatmap-legend-gap=var(--lr-space-xs)] - Gap between legend entries.
 * @cssprop [--lr-heatmap-legend-padding=0] - Padding of the legend row.
 * @cssprop [--lr-heatmap-legend-bg=transparent] - Background of the legend row.
 * @cssprop [--lr-heatmap-legend-radius=0] - Corner radius of the legend row.
 * @cssprop [--lr-heatmap-legend-swatch-size=var(--lr-size-0-6rem)] - Size of a `legendStops` swatch and an annotation ring.
 * @cssprop [--lr-heatmap-legend-swatch-radius=var(--lr-radius-xs)] - Corner radius of a `legendStops` swatch.
 * @cssprop [--lr-heatmap-grid-justify=start] - Inline alignment of the surface inside the host (`start`, `center`, or `end`).
 * @cssprop [--lr-heatmap-legend-justify=normal] - `justify-content` of the legend row.
 * @cssprop [--lr-heatmap-legend-offset=var(--lr-space-xs)] - Distance between the grid and the legend.
 * @cssprop [--lr-heatmap-legend-ramp-inline-size=var(--lr-size-6rem)] - Length of the continuous legend ramp.
 * @cssprop [--lr-heatmap-legend-ramp-block-size=var(--lr-size-0-5rem)] - Thickness of the continuous legend ramp.
 * @cssprop [--lr-heatmap-legend-ramp-radius=var(--lr-size-2px)] - Corner radius of the continuous legend ramp.
 * @cssprop [--lr-heatmap-color-steps-gradient=linear-gradient(to right, var(--lr-heatmap-scale-lo), var(--lr-heatmap-scale-hi))] - Gradient painted on the continuous legend bar when `colorSteps` is supplied.
 * @status stable
 * @since 4.0.0
 */
export class LyraHeatmap extends LyraElement<LyraHeatmapEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    heatmapCalendarCellLabel: LYRA_DEFAULT_heatmapCalendarCellLabel,
    heatmapCalendarLabel: LYRA_DEFAULT_heatmapCalendarLabel,
    heatmapDecorationLimit: LYRA_DEFAULT_heatmapDecorationLimit,
    heatmapDefaultColLabel: LYRA_DEFAULT_heatmapDefaultColLabel,
    heatmapDefaultRowLabel: LYRA_DEFAULT_heatmapDefaultRowLabel,
    heatmapInputLimit: LYRA_DEFAULT_heatmapInputLimit,
    heatmapMatrixCellLabel: LYRA_DEFAULT_heatmapMatrixCellLabel,
    heatmapMatrixLabel: LYRA_DEFAULT_heatmapMatrixLabel,
    heatmapNoDataValue: LYRA_DEFAULT_heatmapNoDataValue,
    heatmapProjectionLimit: LYRA_DEFAULT_heatmapProjectionLimit,
    heatmapSelectedCellLabel: LYRA_DEFAULT_heatmapSelectedCellLabel,
    heatmapSelectedCount: LYRA_DEFAULT_heatmapSelectedCount,
    heatmapSourceError: LYRA_DEFAULT_heatmapSourceError,
    heatmapSourceExactWindow: LYRA_DEFAULT_heatmapSourceExactWindow,
    heatmapSourceKeyboardHelp: LYRA_DEFAULT_heatmapSourceKeyboardHelp,
    heatmapSourceMax: LYRA_DEFAULT_heatmapSourceMax,
    heatmapSourceMean: LYRA_DEFAULT_heatmapSourceMean,
    heatmapSourceMin: LYRA_DEFAULT_heatmapSourceMin,
    heatmapSourceRangeLabel: LYRA_DEFAULT_heatmapSourceRangeLabel,
    heatmapSourceSummary: LYRA_DEFAULT_heatmapSourceSummary,
    heatmapValueLabel: LYRA_DEFAULT_heatmapValueLabel,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    sentencePair: LYRA_DEFAULT_sentencePair,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Provider-owned immutable full matrix; takes precedence over legacy matrix arrays. */
  @property({ attribute: false, noAccessor: true })
  get matrixSource(): LyraHeatmapMatrixSource | null { return this.sourceInput; }
  set matrixSource(value: LyraHeatmapMatrixSource | null) {
    const old = this.sourceInput; this.sourceInput = value;
    this.sourceBindingGeneration++;
    this.sourceModuleFailed = false;
    if (value === null) this.matrixController?.detach(); else this.matrixController?.invalidate();
    this.sourceNeedsConfigure = true;
    this.requestUpdate('matrixSource', old, { hasChanged: () => true });
  }
  private sourceBindingGeneration = 0;
  private sourceInput: LyraHeatmapMatrixSource | null = null;
  /** Half-open source rectangle. Null displays the complete matrix. */
  @property({ attribute: false, noAccessor: true })
  get matrixViewport(): LyraHeatmapMatrixViewport | null { return this.sourceViewportInput; }
  set matrixViewport(value: LyraHeatmapMatrixViewport | null) {
    const old = this.sourceViewportInput;
    this.sourceViewportInvalid = false;
    try { this.sourceViewportInput = value === null ? null : matrixRectangle(value); }
    catch { this.sourceViewportInvalid = true; this.sourceViewportInput = null; }
    this.sourceViewportExplicit = true; this.sourceNeedsConfigure = true;
    const next = this.sourceViewportInput;
    const unchanged = !this.sourceViewportInvalid && (old === next || old !== null && next !== null && old.rowStart === next.rowStart && old.rowEnd === next.rowEnd && old.columnStart === next.columnStart && old.columnEnd === next.columnEnd);
    if (!unchanged) this.matrixController?.invalidate();
    this.requestUpdate('matrixViewport', old, { hasChanged: () => true });
  }
  private sourceViewportInput: LyraHeatmapMatrixViewport | null = null;
  private sourceViewportInvalid = false;
  /** Reducer used only for aggregate tile colors; exact events never contain tile means. */
  @property({ attribute: 'matrix-reducer', converter: declaredDefaultConverter('mean') }) matrixReducer: LyraHeatmapMatrixReducer = 'mean';
  private sourceNeedsConfigure = true;
  /** @internal Shared with the matrix-source view. */
  sourceViewportExplicit = false;
  /** @internal */ sourceRevealIntent = 0;
  /** @internal Shared with the matrix-source view. */
  sourceNavigationIntent = 0;
  /** @internal Shared with the matrix-source view. */
  @state() sourceResult = 0;
  /** @internal Shared with the matrix-source view. */
  @state() sourceTooltip: { tile: LyraHeatmapTile; x: number; y: number } | null = null;
  /** @internal Shared with the matrix-source functions. */
  matrixController?: HeatmapMatrixSourceController;
  /** @internal */ sourceFocusVersion = 0;
  /** @internal */ sourceRestoringFocus = false;
  /** @internal */ sourceHasSucceeded = false;
  /** @internal */ sourceFailureAnnounced = false;
  /** @internal */ sourceSelectedKeys = new Set<string>();
  /** @internal */ sourceSelectionKey = '';
  /** @internal */ sourceSelectedCellsInput: unknown;
  /** @internal */ sourceSelectedCellsEpoch = -1;
  /** @internal */ sourceWidth = 0;

  private sourceView?: typeof import('./heatmap-source-view.js');
  private sourceModuleFailed = false;

  protected override scheduleUpdate(): void | Promise<unknown> {
    // One attempt per source and connection: a repeated one would delay every later render.
    if (this.needsMatrixController) return this.loadMatrixSourceAndScheduleUpdate();
    return super.scheduleUpdate();
  }

  private get needsMatrixController(): boolean {
    return !!this.matrixSource && !this.matrixController && this.isConnected && !this.sourceModuleFailed;
  }

  /** Values set before registration arrive during the first render, so what they need loads for a second one. */
  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (this.needsMatrixController) queueMicrotask(() => this.requestUpdate('matrixSource'));
  }

  // @renderController HeatmapMatrixSourceController
  private loadSourceView(): Promise<typeof import('./heatmap-source-view.js')> {
    return import('./heatmap-source-view.js');
  }

  /** @internal The failure of a source or of its code, with the action that tries again. */
  renderSourceError(): TemplateResult {
    return html`<p part="source-error">${this.localize('heatmapSourceError')}</p>
      <button part="source-retry" type="button" @click=${this.retrySource}>${this.localize('retry')}</button>`;
  }

  private readonly retrySource = (event: Event): void => {
    const button = event.currentTarget as HTMLElement;
    const source = this.matrixSource;
    // An assignment, also of the same source, reads it again and loads missing code.
    this.matrixSource = source;
    void this.updateComplete.then(() => {
      if (!button.isConnected && mayRestoreHostFocus(this, button)) {
        this.shadowRoot?.querySelector<HTMLElement>('[data-source-entry]')?.focus();
      }
    });
  };

  private createMatrixController(
    Controller: typeof HeatmapMatrixSourceController,
  ): HeatmapMatrixSourceController {
    return new Controller(
      this,
      () => { this.sourceResult++; },
      () => this.effectiveLocale,
    );
  }

  private loadMatrixSourceAndScheduleUpdate(): Promise<unknown> {
    this.sourceModuleFailed = false;
    this.sourceFailureAnnounced = false;
    return this.loadSourceView().then(
      ({ HeatmapMatrixSourceController, ...rest }) => {
        this.sourceView = { HeatmapMatrixSourceController, ...rest };
        if (this.isConnected && this.matrixSource && !this.matrixController) {
          this.matrixController = this.createMatrixController(HeatmapMatrixSourceController);
        }
        return super.scheduleUpdate();
      },
      () => {
        if (this.isConnected && this.matrixSource) {
          this.sourceModuleFailed = true;
        }
        return super.scheduleUpdate();
      },
    );
  }

  /** Focus an exact source coordinate without selecting it. Pans an explicit viewport when needed. */
  async revealSourceCell(row: number, col: number): Promise<boolean> {
    if (!this.matrixSource || !this.isConnected) return false;
    if (!this.sourceView) {
      const source = this.matrixSource;
      const generation = this.sourceBindingGeneration;
      const owner = this.ownerDocument;
      const intent = ++this.sourceRevealIntent;
      if (this.sourceModuleFailed) {
        this.sourceModuleFailed = false;
        this.requestUpdate('matrixSource');
      }
      await this.updateComplete;
      if (
        !this.sourceView ||
        !this.isConnected ||
        this.ownerDocument !== owner ||
        this.matrixSource !== source ||
        this.sourceBindingGeneration !== generation ||
        this.sourceRevealIntent !== intent
      ) {
        return false;
      }
    }
    return this.sourceView.revealSource(this as unknown as HeatmapSourceHost, row, col);
  }

  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze(['lr-selection-change']);

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'data',
    'annotations',
    'legendStops',
    'colorSteps',
    'selectedCells',
  ]);
  /** `data` is a single opaque record (row/col labels plus a `values` matrix), not an item
   *  sequence -- and a legitimately large matrix (tens of thousands of cells) can exceed the
   *  generic snapshot machinery's node budget, which would otherwise silently replace the whole
   *  object with an empty one. `rebuildCanonicalMatrixData()` already does this component's own
   *  bounding (`MAX_HEATMAP_CELLS`) against the live object, so opting out of the generic
   *  snapshot/freeze here loses no safety. */
  protected static override readonly identityCollectionObjectProperties =
    Object.freeze(['data']);

  static override styles = [LyraElement.styles, styles, srOnly];

  static override get observedAttributes(): string[] {
    return [...new Set([...super.observedAttributes, 'role'])];
  }

  /** All mode-specific input. Reassign this property after changing caller-owned collections. */
  @property({ attribute: false }) data: HeatmapData = DEFAULT_MATRIX_DATA;

  /** Maximum admitted cells, default 10,000 and bounded to 1–100,000. Calendar input and its
   *  530-week default span scale with this budget. Accessible DOM cells remain windowed at 400. */
  @property({ converter: blankNumberConverter(10000), attribute: 'max-cells' }) maxCells = 10000;

  private readonly cells = new HeatmapCells(this);
  private readonly layout: HeatmapLayout;
  private readonly selection: HeatmapSelection;
  private readonly navigation: HeatmapFocus;
  private readonly painter: HeatmapPainter;

  private get cellBudget(): number { return Math.max(1, Math.min(100_000, finiteCount(this.maxCells, MAX_HEATMAP_CELLS))); }

  /** Width, in CSS px, of the matrix row-label gutter, or `'auto'` to fit the widest label (at least 60px, at most 40% of host width; 0 when every label is blank). Unset keeps 60px; ignored in calendar mode. */
  @property({ converter: labelExtentConverter, attribute: 'row-label-width', reflect: true })
  rowLabelWidth?: number | 'auto';

  /** Height, in CSS px, of the matrix column-label band, or `'auto'` to fit labels (projected through `colLabelRotation`; 0 when every painted label is blank). Unset keeps 20px. */
  @property({ converter: labelExtentConverter, attribute: 'col-label-height' })
  colLabelHeight?: number | 'auto';

  /** Matrix column-label rotation in degrees, clamped to `[0, 90]`; non-finite values normalize to `0`. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'col-label-rotation' }) colLabelRotation?: number;

  /** Freezes matrix label bands against `[part="grid"]` scrolling: `'none'` (default), `'rows'`, `'cols'`, or `'both'`. Matrix mode only. */
  @property({ converter: STICKY_LABELS, attribute: 'sticky-labels', reflect: true })
  stickyLabels: LyraHeatmapStickyLabels = 'none';

  /** Normalized rotation in degrees: finite, clamped to `[0, 90]`. */
  private get effectiveColLabelRotation(): number {
    if (typeof this.colLabelRotation !== 'number') return 0;
    const degrees = finiteNumber(this.colLabelRotation, 0);
    return Math.min(90, Math.max(0, degrees));
  }

  /** Frozen geometry snapshot from the last matrix paint (`undefined` outside matrix mode or before first draw). */
  get matrixGeometry(): Readonly<LyraHeatmapMatrixGeometryChangeDetail> | undefined {
    if (this.matrixSource || this.cells.mode !== 'matrix') return undefined;
    return this.layout.paintedMatrix;
  }
  /** Intentionally inert; `matrixGeometry` always reflects the latest painted matrix layout. */
  set matrixGeometry(_value: Readonly<LyraHeatmapMatrixGeometryChangeDetail> | undefined) {
    // Deliberate no-op.
  }

  /** Frozen geometry snapshot from the last calendar paint (`undefined` outside calendar mode or before first draw). */
  get calendarGeometry(): Readonly<LyraHeatmapCalendarGeometry> | undefined {
    if (this.cells.mode !== 'calendar') return undefined;
    return this.layout.paintedCalendar;
  }
  /** Intentionally inert; `calendarGeometry` always reflects the latest painted calendar layout. */
  set calendarGeometry(_value: Readonly<LyraHeatmapCalendarGeometry> | undefined) {
    // Deliberate no-op.
  }

  /** Returns a spreadsheet-safe CSV snapshot (`format: 'csv'`) or a PNG data URL (`format: 'png'`) of the latest painted canvas (including frozen label bands). */
  exportData(format: LyraHeatmapExportFormat, options: LyraCsvTextOptions = {}): string {
    if (format === 'csv') return this.exportCsv(resolveCsvTextOptions(options, this.effectiveLocale));
    if (this.matrixSource && (!this.matrixController || this.matrixController!.loading || this.matrixController!.error || this.sourceNeedsConfigure)) return '';
    if (format !== 'png' || !this.canvasHasContent || this.drawDirty || !this.canvas) return '';
    return exportHeatmapCanvasPng(
      this.ownerDocument,
      this.canvas,
      this.painter.frozenBandCanvas('row-labels'),
      this.painter.frozenBandCanvas('col-labels'),
    );
  }

  /** Export every real cell from the data, including cells outside the bounded render cache. */
  private exportCsv(options: LyraResolvedCsvTextOptions): string {
    if (this.matrixSource) return this.matrixController && this.sourceView ? this.sourceView.sourceCsv(this as unknown as HeatmapSourceHost, options) : '';
    return heatmapCsv(this.data, value => this.cells.isNoData(value), options);
  }
  private _cellSize?: number;

  /** Effective per-cell size in CSS px (unset defaults to 22 in matrix mode and 11 in calendar mode).
   * @default 22
   */
  @property({
    type: Number,
    attribute: 'cell-size',
    converter: optionalCellSizeConverter,
  })
  get cellSize(): number {
    return (
      this._cellSize ??
      (this.cells.mode === 'calendar' ? CAL_CELL : DEFAULT_MATRIX_CELL_SIZE)
    );
  }

  set cellSize(value: number | undefined | null) {
    const oldValue = this._cellSize;
    this._cellSize =
      value == null
        ? undefined
        : finiteRange(
            value,
            this.cells.mode === 'calendar'
              ? CAL_CELL
              : DEFAULT_MATRIX_CELL_SIZE,
            1
          );
    this.requestUpdate('cellSize', oldValue);
  }
  private _rowHeight?: number;

  /** Matrix-only vertical row pitch in CSS px (1–4096); unset restores square rows from `cellSize`. Ignored in calendar mode. */
  @property({ type: Number, attribute: 'row-height', converter: optionalCellSizeConverter })
  get rowHeight(): number | undefined {
    return this._rowHeight;
  }

  set rowHeight(value: number | undefined | null) {
    const oldValue = this._rowHeight;
    this._rowHeight = value == null || !Number.isFinite(value)
      ? undefined
      : finiteRange(value, 1, 1, MAX_MATRIX_ROW_HEIGHT);
    this.requestUpdate('rowHeight', oldValue);
  }

  /** Legend caption. Unset uses the localized default; every supplied string is literal. */
  @property({ attribute: 'value-label', converter: optionalStringConverter }) valueLabel?: string;
  /** Hides `[part="legend"]` and its `legend` slot from the DOM while keeping cells, tooltips, and accessible summaries intact. */
  @property({ type: Boolean, attribute: 'without-legend', reflect: true }) withoutLegend = false;
  /** Omits the visible legend caption while retaining the value label in the accessible summary. */
  @property({ type: Boolean, attribute: 'without-legend-caption', reflect: true }) withoutLegendCaption = false;

  /** Legend position in DOM and layout order: `'bottom'` (default) or `'top'`. Unsupported values normalize to `'bottom'`. */
  @property({ converter: LEGEND_PLACEMENT, attribute: 'legend-placement', reflect: true })
  legendPlacement: LyraHeatmapLegendPlacement = 'bottom';

  /** Fills a definite-height parent by giving `[part="base"]` 100% block size and scrolling the matrix inside `[part="grid"]`. */
  @property({ type: Boolean, reflect: true }) fill = false;

  /** Caps the heatmap to the host's own `max-block-size` and scrolls the matrix inside `[part="grid"]` without needing a definite parent height. */
  @property({ type: Boolean, attribute: 'fit-block', reflect: true }) fitBlock = false;

  /** Turns matrix axis labels into roving toggle buttons in `multiple` mode: `'none'` (default), `'rows'`, `'cols'`, or `'both'`. */
  @property({ converter: AXIS_SELECTION, attribute: 'axis-selection', reflect: true })
  axisSelection: LyraHeatmapAxisSelection = 'none';

  /** Roving tab stop of each axis-label group. */
  @state() private axisFocus = { row: 0, col: 0 };
  /** Color scaling: `'linear'` (default) or `'sqrt'` square-root compression in both modes. */
  @property({ converter: declaredDefaultConverter('linear') }) scale: HeatmapScale = 'linear';
  /** Trailing horizontal gap in CSS px. Unset, matrix mode uses 1 and calendar mode 2; read the painted gap
   *  from `calendarGeometry`. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'cell-gap-x' }) cellGapX?: number | undefined;
  /** Trailing vertical gap in CSS px. Unset, matrix mode uses 1 and calendar mode 2; read the painted gap
   *  from `calendarGeometry`. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'cell-gap-y' }) cellGapY?: number | undefined;
  /** Painted cell corner radius in CSS px, clamped to half the smaller painted side. Unset paints square corners. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'cell-radius' }) cellRadius?: number | undefined;
  /** Paint every Nth matrix column label starting at column 0 (integer >= 1). */
  @property({ converter: blankNumberConverter(1), attribute: 'col-label-interval' }) colLabelInterval = 1;

  /** Explicit `[min, max]` input domain for the color ramp (also opts into signed data). */
  @property({ attribute: false }) domain?: [number, number];
  /** Diverging ramp anchor value (also opts into signed data); degrades to plain normalization if outside the domain. */
  // numeric-guard-exempt: midpointRatio() (heatmap-scale.ts) validates this with Number.isFinite
  // before any arithmetic and falls back to plain finiteRatio() normalization when it fails.
  @property({ converter: blankNumberConverter(undefined) }) midpoint?: number;
  /** Derives cell size from host `clientWidth` on every draw in both modes. */
  @property({ type: Boolean, attribute: 'fit-to-width' }) fitToWidth = false;
  /** With `fitToWidth`, keeps the newest whole calendar weeks fitting at the minimum cell size. */
  @property({ type: Boolean, attribute: 'fit-calendar-window' }) fitCalendarWindow = false;
  private _maxCellSize?: number;

  /** Ceiling (CSS px, >= 4) on the cell size derived by `fitToWidth` in both modes. Wins over `minCellSize` if smaller. */
  @property({
    type: Number,
    attribute: 'max-cell-size',
    converter: optionalCellSizeConverter,
  })
  get maxCellSize(): number | undefined {
    return this._maxCellSize;
  }

  set maxCellSize(value: number | undefined) {
    const oldValue = this._maxCellSize;
    this._maxCellSize = normalizeCellSizeClamp(value);
    this.requestUpdate('maxCellSize', oldValue);
  }
  private _minCellSize?: number;

  /** Floor (CSS px, >= 4) on the cell size derived by `fitToWidth` in both modes. */
  @property({
    type: Number,
    attribute: 'min-cell-size',
    converter: optionalCellSizeConverter,
  })
  get minCellSize(): number | undefined {
    return this._minCellSize;
  }

  set minCellSize(value: number | undefined) {
    const oldValue = this._minCellSize;
    this._minCellSize = normalizeCellSizeClamp(value);
    this.requestUpdate('minCellSize', oldValue);
  }
  private _bucketCount = DEFAULT_BUCKET_COUNT;

  /** Number of calendar color-ramp buckets, floored and clamped to 2–256 (default 5).
   * @default 5
   */
  @property({ attribute: 'bucket-count', converter: bucketCountConverter })
  get bucketCount(): number {
    return this._bucketCount;
  }

  set bucketCount(value: number) {
    const oldValue = this._bucketCount;
    this._bucketCount = normalizeBucketCount(value);
    this.requestUpdate('bucketCount', oldValue);
  }
  /** Cells to ring-highlight (`row`/`col` in matrix mode, `date` in calendar mode). */
  @property({ attribute: false }) annotations: readonly HeatmapAnnotation[] =
    [];
  /** Discrete presentation-only legend stops replacing the continuous gradient bar (`color` optional for caption-only entries). */
  @property({ attribute: false, hasChanged: legendStopsChanged })
  legendStops?: readonly HeatmapLegendStop[];
  /** Controlled single-cell selection marker (`row`/`col` in matrix mode, `date` in calendar mode). */
  @property({ attribute: false }) selectedCell: HeatmapSelectedCell | null =
    null;
  /** Accessible chart label (host `aria-label` takes precedence); when set, the generated summary moves to the accessible description. */
  @property() label: string | null = null;
  /** Accessible chart description replacing the generated summary via `aria-describedby`. */
  @property() description: string | null = null;
  /** Enables controlled multiple selection via `selectedCells` and `lr-selection-change`. */
  @property({ type: Boolean, reflect: true }) multiple = false;
  /** Controlled selection list in `multiple` mode (up to 10,000 entries, clone-owned). */
  @property({ attribute: false }) selectedCells: readonly HeatmapSelectedCell[] = [];

  /** Proposes toggling all interactive cells in one row (calendar: weekday row 0..6). No-op outside `multiple` mode and with a `matrixSource`. */
  toggleRowSelection(row: number): void {
    this.selection.toggleAxisAfterRender(row, true);
  }

  /** Proposes toggling all interactive cells in one column (calendar: zero-based week column). No-op outside `multiple` mode and with a `matrixSource`. */
  toggleColumnSelection(col: number): void {
    this.selection.toggleAxisAfterRender(col, false);
  }
  /** Opts into a bounded semantic button overlay over the canvas with roving tabindex and controlled `aria-selected`. */
  @property({ type: Boolean, attribute: 'accessible-cells' }) accessibleCells =
    false;
  /** Formats per-cell tooltip and keyboard announcement text; unset uses localized templates. */
  @property({ attribute: false }) cellText?: (
    pos: MatrixCellPos | CalendarCellPos,
    value: number
  ) => string;
  /** Formats numeric values printed in legend endpoints, stops, summaries, and default cell text. */
  @property({ attribute: false }) valueFormatter?: (value: number) => string;
  /** Return `false` to exclude individual cells from tooltips, activation, and keyboard focus. */
  @property({ attribute: false }) cellInteractive?: (
    pos: MatrixCellPos | CalendarCellPos,
    value: number
  ) => boolean;
  /** Return a CSS color to override a cell's ramp fill for a specific position/value, or `undefined` to use the ramp. */
  @property({ attribute: false }) cellColor?: (
    pos: MatrixCellPos | CalendarCellPos,
    value: number
  ) => string | undefined;
  /** Discrete CSS color ramp steps (>= 2 entries) replacing the two-endpoint interpolation in both modes. */
  @property({ attribute: false }) colorSteps?: readonly string[];

  // Match only the cell canvas. Sticky label bands also render canvases.
  @query('[part="canvas"]') private canvas?: HTMLCanvasElement;
  // Recreate observers in the current window on connect and ignore late deliveries from older
  // connections or documents.
  private readonly resizeObserver = new OwnedResizeObserver(this, () => this.scheduleDraw());
  private readonly intersectionObserver = new OwnedIntersectionObserver(this, (entries) => {
    const visible = readIntersecting(entries, this);
    if (visible === undefined || visible === this.canvasVisible) return;
    this.canvasVisible = visible;
    if (this.canvasVisible && this.drawDirty) this.scheduleDraw();
  });
  private drawFrameRequest?: OwnedAnimationFrame;
  private stopWatchingDpr?: () => void;
  private stopWatchingFonts?: () => void;

  constructor() {
    super();
    const host = this;
    this.layout = new HeatmapLayout(this, this.cells, {
      fit: size => this.clampFitCellSize(size),
      spacing: name => this[name] ?? undefined,
      outdated: () => this.drawDirty && !this.matrixSource && this.drawnRevision !== this.cellRevision,
      customShape: () => finiteNumber(this.cellGapX ?? 1, 1) !== 1 || finiteNumber(this.cellGapY ?? 1, 1) !== 1 ||
        finiteRange(this.cellRadius ?? 0, 0, 0) > 0,
    });
    this.selection = new HeatmapSelection(this, this.cells, this.layout, {
      get canvas() { return host.canvas; },
      generation: () => this.sourceBindingGeneration,
      get focused() { return host.focusedCell; },
      focus: pos => {
        this.focusedCell = pos;
        if (this.accessibleCells) this.navigation.focusCell(pos);
        else this.canvas?.focus();
      },
      preview: () => this.selectionPreview,
      setPreview: cells => { this.selectionPreview = cells; },
      repaint: pos => this.repaintCell(pos),
      draw: () => this.requestDraw(),
      activate: detail => this.emit('lr-cell-activate', detail),
      propose: detail => this.emit('lr-selection-change', detail),
    });
    this.navigation = new HeatmapFocus(this, this.cells, this.layout, this.selection, {
      get focused() { return host.focusedCell; },
      set focused(pos) { host.focusedCell = pos; },
      setLiveText: text => { this.liveText = text; },
      text: pos => this.resolveCellText(pos),
      announce: (pos, selected) => this.announce(pos, selected),
      afterUpdate: (callback, key) => this.scheduleAfterUpdate(callback, key),
    });
    this.painter = new HeatmapPainter(this, this.cells, this.layout, this.selection, {
      get canvas() { return host.canvas; },
      painted: () => { this.canvasHasContent = true; this.selection.painted(); },
      redraw: () => this.drawMatrix(),
      focus: this.ringedCell,
      locale: () => this.effectiveLocale,
      columnRotation: () => this.effectiveColLabelRotation,
      columnInterval: () => finiteInteger(this.colLabelInterval, 1, 1),
      afterUpdate: (callback, key) => this.scheduleAfterUpdate(callback, key),
      calendarGeometry: next => this.emit('lr-calendar-geometry-change', next),
      matrixGeometry: next => this.emit('lr-matrix-geometry-change', next),
    });
    // Repaint when a color-scheme change or ancestor mutation affects canvas tokens.
    new ThemeWatcher(this, () => {
      // Refresh the palette and target size even before the first update, which paints them itself.
      if (this.painter.themeChanged() && this.hasUpdated) this.scheduleDraw();
    });
  }

  override requestUpdate(
    name?: PropertyKey,
    oldValue?: unknown,
    options?: PropertyDeclaration
  ): void {
    // Recording our own semantics as presentation changes would prevent selection-only repaint.
    if (name === LYRA_CONTEXT_UPDATE && this.syncingGeneratedSemantics) return;
    if (name === undefined) {
      this.sourceBindingGeneration = (this.sourceBindingGeneration ?? 0) + 1;
      this.matrixController?.invalidate();
      this.sourceNeedsConfigure = true;
    }
    super.requestUpdate(name, oldValue, options);
  }

  /** Dirty-cell repaint requires a completed canvas pass. */
  private canvasHasContent = false;
  private paintedFonts?: readonly FontFace[];
  private canvasVisible = true;
  private drawDirty = false;
  /** Bumped when other cells come into place; the canvas shows those of `drawnRevision`. */
  private cellRevision = 0;
  private drawnRevision = 0;

  /** Bumped on every update except a hover-only one; keys the accessible-cell overlay. */
  private overlayRevision = 0;
  /** The cell currently under the pointer (`null` when not hovering one) — drives `[part="tooltip"]`. */
  @state() private hoverCell: CellPos | null = null;
  /** Shared cursor for the focus ring, hidden mirror and live announcement. */
  @state() private focusedCell: CellPos | null = null;
  /** Text mirrored in `[part="live-region"]`, refreshed on every focus move. */
  @state() private liveText = '';
  /** The signed-data contract the last plain render used. */
  private renderedSignedDomain = false;
  /**
   * Name the role owner from the host. Whitespace falls back to the summary, but an empty
   * aria-label opts out.
   */
  private get internalAriaLabel(): string {
    const authored = this.authorAriaLabel;
    if (authored === '') return '';
    return normalizeLabel(authored) ?? this.generatedAriaLabel;
  }
  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });
  private authorRole: string | null = null;
  private authorAriaLabel: string | null = null;
  private generatedAriaLabel = '';
  private accessibleDescription = '';
  private syncingGeneratedSemantics = false;
  /**
   * Keep host descriptions (IDREFs or ariaDescribedByElements) alongside internal ones as the
   * role moves between the canvas, accessible grid, source overview and exact window.
   */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.describedRoleOwner(),
    () => this.internalDescriptions(),
  );

  private describedRoleOwner(): HTMLElement | null {
    const root = this.shadowRoot;
    if (!root) return null;
    if (this.matrixSource) {
      return root.querySelector<HTMLElement>(this.accessibleCells ? '[part="source-exact-window"]' : '[part="canvas"][role="application"]');
    }
    return root.querySelector<HTMLElement>(this.accessibleCells ? '[part="cells"]' : '[part="canvas"]');
  }

  /** Reading order is keyboard help, description, then bounded-projection notice. */
  private internalDescriptions(): Element[] {
    const root = this.shadowRoot;
    if (!root) return [];
    return ['source-help', 'description', 'projection-limit']
      .map((id) => root.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
  }

  override attributeChangedCallback(
    name: string,
    oldValue: string | null,
    value: string | null
  ): void {
    super.attributeChangedCallback(name, oldValue, value);
    if (this.syncingGeneratedSemantics) return;
    if (name === 'role') this.authorRole = value;
    if (name === 'aria-label') this.authorAriaLabel = value;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Server-generated attributes remain component-owned on upgrade unless the author replaced
    // them.
    if (!this.hasUpdated) {
      if (this.authorRole === this.getAttribute('data-generated-role')) this.authorRole = null;
      if (this.authorAriaLabel === this.getAttribute('data-generated-aria-label')) this.authorAriaLabel = null;
    }
    // Reconfigure the source and restore its busy state on reconnect even without property
    // changes.
    if (this.matrixSource) this.matrixController ? this.requestUpdate() : this.requestUpdate('matrixSource');
    this.sourceNeedsConfigure = true;
    this.layout.refreshAccessibleTargetSize();
    this.resizeObserver.observe(this);
    this.canvasVisible = true;
    this.intersectionObserver.observe(this);
    this.painter.resetTheme();
    this.watchDpr();
    this.stopWatchingFonts?.();
    this.stopWatchingFonts = watchFontLoads(this.ownerDocument, this.scheduleDraw);
    if (this.drawDirty && !this.resizeObserver.active) this.scheduleDraw();
  }

  override disconnectedCallback(): void {
    this.sourceBindingGeneration++;
    this.sourceModuleFailed = false;
    this.dismissTooltip();
    super.disconnectedCallback();
    this.selection.disconnect();
    this.navigation.disconnect();
    this.hoverCell = null;
    this.focusedCell = null;
    this.canvasBlurred = false;
    this.liveText = '';
    this.canvasHasContent = false;
    this.drawDirty = true;
    this.resizeObserver.clear();
    this.intersectionObserver.clear();
    this.canvasVisible = true;
    this.stopWatchingDpr?.();
    this.stopWatchingDpr = undefined;
    this.stopWatchingFonts?.();
    this.stopWatchingFonts = undefined;
    this.paintedFonts = undefined;
    this.cancelDrawFrame();
  }

  override adoptedCallback(): void {
    this.sourceBindingGeneration++;
    super.adoptedCallback();
    this.matrixController?.requests.adopted(); this.sourceNeedsConfigure = true;
    this.announcements.adopted();
    this.hostDescription.adopted();
  }

  private watchDpr(): void {
    this.stopWatchingDpr = watchDevicePixelRatio(this.ownerDocument.defaultView, () => this.requestDraw());
  }

  private lastUpdatedLocale?: string;
  private windowChanged = false;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.selection.captureContext();
    // Remember the focused axis button in case the update removes or disables it.
    const focused = shadowFocusTarget(this);
    if (isElementNode(focused) && focused.classList.contains('axis-target')) this.axisFocusOrigin = focused as HTMLElement;
    if (changed.has('matrixSource') && this.hasUpdated) {
      // Plain and source grids share no cell geometry, so neither's pointer state survives the swap.
      this.dismissTooltip();
      this.selection.clearInteraction();
    }
    if (changed.has('matrixSource') && !this.matrixSource) changed.set('data', undefined);
    if (this.matrixSource) {
      this.clearGeneratedSemantics();
      if (this.matrixController && this.sourceView) {
        this.sourceView.sourceWillUpdate(this as unknown as HeatmapSourceHost, changed, !this.hasUpdated);
        if (changed.has('colorSteps') || changed.has('withoutLegend') || changed.has('matrixSource') || !this.hasUpdated)
          this.syncColorStepsGradient();
      }
      return;
    }
    if (changed.size === 0 || [...changed.keys()].some(key => !OVERLAY_STATE_KEYS.has(String(key)))) this.overlayRevision++;
    if (changed.has('data') || changed.has('maxCells') || changed.has('domain') || changed.has('midpoint') || !this.hasUpdated)
      this.cells.rebuildCanonicalMatrixData(this.cellBudget);
    if (
      changed.has('annotations') ||
      changed.has('legendStops') ||
      changed.has('colorSteps') ||
      !this.hasUpdated
    ) {
      this.cells.rebuildBoundedDecorations();
    }
    // Inherited locale changes schedule an update without changing the locale property.
    const locale = this.effectiveLocale;
    const wasWindowed = this.cells.calendar !== this.cells.fullCalendar;
    const calendarDataChanged = changed.has('data') || changed.has('maxCells') || changed.has('locale') ||
      changed.has('fitCalendarWindow') || changed.has('fitToWidth') ||
      this.lastUpdatedLocale !== locale || !this.hasUpdated;
    if (calendarDataChanged) this.cells.rebuildCalendar(locale, this.cellBudget, this.layout.calendarWindowEnabled);
    if (calendarDataChanged || changed.has('domain') || changed.has('midpoint')) this.cells.updateQuartiles();
    const visibleWeeks = this.layout.visibleCalendarWeeks();
    this.windowChanged = visibleWeeks !== this.cells.calendar.weekCount &&
      (this.layout.calendarWindowEnabled || wasWindowed);
    const accessibleModeChanged =
      changed.has('accessibleCells') && this.hasUpdated;
    // Changing signedness can change cellInteractive results for absent or negative cells.
    const signed = this.cells.signedDomain;
    const signedChanged = this.hasUpdated && this.cellInteractive !== undefined && signed !== this.renderedSignedDomain;
    this.renderedSignedDomain = signed;
    const collectionChanged =
      changed.has('data') || changed.has('maxCells') || changed.has('cellInteractive') || signedChanged || this.windowChanged;
    if (collectionChanged || calendarDataChanged) this.cellRevision++;
    const activeRenderedControl =
      collectionChanged || accessibleModeChanged
        ? (shadowFocusTarget(this) as HTMLElement | null)
        : null;
    const activeAccessibleCell = activeRenderedControl?.matches('[part="cell"]')
      ? activeRenderedControl
      : null;
    const accessibleFocusSnapshot = this.navigation.snapshot(
      collectionChanged || accessibleModeChanged, activeRenderedControl, activeAccessibleCell,
    );
    if (calendarDataChanged || this.windowChanged) {
      this.cells.setCalendarWindow(visibleWeeks, locale);
    }
    if (collectionChanged) {
      // Calendar dates can move between slots. A retained cell must also pass the new predicate.
      const previous = changed.has('matrixSource') ? null : this.focusedCell;
      let next: CellPos | null = null;
      if (previous && !activeAccessibleCell) {
        if ('week' in previous && this.cells.mode === 'calendar' &&
          (!this.accessibleCells || (this.windowChanged && !calendarDataChanged))) {
          const index = this.cells.dates.indexOf(previous.date);
          if (index >= 0) next = this.cells.calendarPos(Math.floor(index / 7), index % 7);
        } else if ('row' in previous && !this.accessibleCells && this.cells.mode === 'matrix' &&
          previous.row < this.cells.matrix.rowLabels.length && previous.col < this.cells.matrix.colLabels.length) {
          next = previous;
        }
      }
      this.focusedCell = next && this.cells.interactive(next) ? next : null;
      this.hoverCell = null;
      this.liveText = this.focusedCell ? this.resolveCellText(this.focusedCell) : '';
    }
    // Only the legend reads this gradient. Clear it when the legend disappears.
    if (changed.has('colorSteps') || changed.has('withoutLegend') || !this.hasUpdated) this.syncColorStepsGradient();
    // A hover/keyboard-focus @state() change (hoverCell/focusedCell/liveText)
    // triggers this same willUpdate() but never touches values/days/mode, so
    // gating the O(rows*cols) rescan the same way the focus/hover reset above
    // is gated avoids redoing it on every pointer move.
    if (
      changed.has('data') ||
      changed.has('maxCells') ||
      changed.has('domain') ||
      changed.has('midpoint') ||
      !this.hasUpdated
    ) {
      this.cells.range = this.cells.computeValueRange();
    }
    // `domain`/`midpoint` flip the no-data sentinel, which changes the value cellInteractive sees.
    if (collectionChanged || changed.has('domain') || changed.has('midpoint') || !this.hasUpdated)
      this.cells.accessibleIndex = undefined;
    this.selection.reconcile(changed, collectionChanged, accessibleModeChanged);
    this.navigation.reconcile(
      accessibleFocusSnapshot, accessibleModeChanged, changed, activeRenderedControl, activeAccessibleCell,
    );
    if (!this.hasUpdated || changed.size === 0 || [...changed.keys()].some(key => !OVERLAY_STATE_KEYS.has(String(key)))) {
      const semantics = computeHeatmapHostSemantics({
        cells: this.cells,
        label: this.label,
        description: this.description,
        valueLabel: this.localizedValueLabel(),
        selectedText: this.selectedCellDescription(),
        projectionDescription: this.projectionDescription(),
        localize: this.localizeKey,
        formatLocaleNumber: value => this.formatLocaleNumber(value),
        formatNumericValue: value => this.formatNumericValue(value),
      });
      this.accessibleDescription = semantics.accessibleDescription;
      this.generatedAriaLabel = semantics.generatedAriaLabel;
      this.syncingGeneratedSemantics = true;
      try {
        if (this.authorRole === null && this.getAttribute('role') !== 'group') {
          this.setAttribute('role', 'group');
          if (isServer) this.setAttribute('data-generated-role', 'group');
        }
        if (this.authorAriaLabel === null && this.getAttribute('aria-label') !== semantics.generatedAriaLabel) {
          this.setAttribute('aria-label', semantics.generatedAriaLabel);
          if (isServer) this.setAttribute('data-generated-aria-label', semantics.generatedAriaLabel);
        }
        if (!isServer) {
          this.removeAttribute('data-generated-role');
          this.removeAttribute('data-generated-aria-label');
        }
      } finally {
        this.syncingGeneratedSemantics = false;
      }
    }
  }

  private readonly localizeKey: HeatmapLocalizeFn = (key: HeatmapMessageKey, values) => this.localize(key, undefined, values);

  /** Both data paths use the bounded colorSteps snapshot for the legend gradient. */
  private syncColorStepsGradient(): void {
    syncHeatmapColorStepsGradient(this, this.withoutLegend, this.cells.colorSteps);
  }

  /** Remove only generated plain-data semantics on entry to source mode. */
  private clearGeneratedSemantics(): void {
    if (isServer) return;
    this.syncingGeneratedSemantics = true;
    try {
      if (this.authorRole === null && this.getAttribute('role') === 'group') this.removeAttribute('role');
      if (this.authorAriaLabel === null) this.removeAttribute('aria-label');
      this.removeAttribute('data-generated-role');
      this.removeAttribute('data-generated-aria-label');
      this.generatedAriaLabel = '';
    } finally {
      this.syncingGeneratedSemantics = false;
    }
  }

  private projectionDescription(): string {
    return buildHeatmapProjectionDescription(this.cells, this.localizeKey, value => this.formatLocaleNumber(value));
  }

  /** Omit the selection description if the cell no longer exists. */
  private selectedCellDescription(): string {
    return buildHeatmapSelectedCellDescription({
      multiple: this.multiple,
      selectedCount: this.selection.current.size,
      selectedCell: this.selectedCell,
      cells: this.cells,
      localize: this.localizeKey,
      formatLocaleNumber: value => this.formatLocaleNumber(value),
      calendarCellText: pos => this.calendarCellText(pos),
      matrixCellText: pos => this.matrixCellText(pos),
    });
  }

  private localizedValueLabel(): string {
    // A removed `value-label` attribute arrives as null; only a supplied string is literal.
    return this.valueLabel == null
      ? this.localize('heatmapValueLabel')
      : this.valueLabel;
  }

  private formatNumericValue(value: number): string {
    return formatCallerChartValue(this.valueFormatter, value, this.effectiveLocale);
  }

  private readonly sourceMessages: HeatmapSourceMessages = createHeatmapSourceMessages(
    this.localizeKey,
    () => this.matrixReducer,
  );

  private initialLimitUpdate = true;
  private lastLimitNotice = '';

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncTooltipOverlay();
    this.rescueAxisFocus();
    const locale = this.effectiveLocale;
    const localeChanged = this.lastUpdatedLocale !== locale;
    this.lastUpdatedLocale = locale;
    if (this.matrixSource) {
      if (this.matrixController && this.sourceView) this.sourceView.sourceUpdated(this as unknown as HeatmapSourceHost, changed);
      else if (this.sourceModuleFailed && !this.sourceFailureAnnounced) {
        this.sourceFailureAnnounced = true;
        this.announcements.announcePolite(this.localize('heatmapSourceError'));
      }
      return;
    }
    this.sourceFailureAnnounced = false;
    this.navigation.syncTabStop();
    const notice = this.projectionDescription();
    if (!this.initialLimitUpdate && notice && notice !== this.lastLimitNotice) this.announcements.announcePolite(notice);
    this.initialLimitUpdate = false;
    this.lastLimitNotice = notice;
    // Measure in both modes. Scrollports, ancestor overflow and page edges can clip tooltips.
    if (this.hoverCell)
      this.scheduleAfterUpdate(
        () => this.measureTooltip(),
        'heatmap-tooltip-metrics'
      );
    if (HEATMAP_REDRAW_PROPERTIES.some((name) => changed.has(name)) || localeChanged || this.windowChanged) {
      const focusOnly =
        !localeChanged && !this.windowChanged && changed.has('focusedCell') &&
        [...changed.keys()].every(
          (key) => key === 'focusedCell' || key === 'liveText'
        );
      if (
        focusOnly &&
        this.repaintFocusRing(
          changed.get('focusedCell') as CellPos | null | undefined
        )
      )
        return;
      const smallSelection = this.selection.pendingRepaint;
      const onlySelectionAndFocus = [...changed.keys()].every(key => ['selectedCell', 'selectedCells', 'focusedCell', 'liveText'].includes(String(key))) &&
        // The caller's colours may follow its selection, and other tokens than the painted ones need a full paint.
        (!changed.has('selectedCell') || (!this.cellColor && this.painter.themeSignature() === this.painter.paintedTheme));
      const repainted = !localeChanged && !this.windowChanged && smallSelection !== undefined && onlySelectionAndFocus &&
        (!changed.has('focusedCell') || this.repaintFocusRing(changed.get('focusedCell') as CellPos | null | undefined)) &&
        smallSelection.every(pos => this.repaintCell(pos));
      this.selection.pendingRepaint = undefined;
      if (repainted) this.selection.painted();
      else this.requestDraw();
    }
    this.navigation.restorePendingFocus();
  }

  /** Redraws canvas content after an upstream token or theme change. */
  refreshTheme(): void {
    this.painter.invalidateRamp();
    this.layout.refreshAccessibleTargetSize();
    this.requestDraw();
  }

  private draw(): void {
    if (this.matrixSource) { if (this.matrixController && this.sourceView) this.sourceView.paintSource(this as unknown as HeatmapSourceHost); return; }
    if (!this.canvasVisible) {
      this.drawDirty = true;
      return;
    }
    this.syncDeferredFitFrame(false);
    this.drawDirty = false;
    this.drawnRevision = this.cellRevision;
    this.canvasHasContent = false;
    this.paintedFonts = currentFonts(this.ownerDocument);
    this.painter.paintedTheme ??= this.painter.themeSignature();
    if (this.cells.mode === 'calendar') this.drawCalendar();
    else this.drawMatrix();
  }

  private requestDraw(): void {
    this.drawDirty = true;
    if (!this.isConnected || !this.hasUpdated) return;
    if (this.canvasVisible) this.draw();
    else this.syncDeferredFitFrame(true);
  }

  /** Contain only a stale fitted frame, never a grid whose current cell floors require scrolling. */
  private syncDeferredFitFrame(deferred: boolean): void {
    const base = this.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
    if (!base) return;
    base.toggleAttribute(
      'data-fit-frame-contained',
      // The width forces a layout, so only a deferred fitted frame reads it.
      deferred && this.fitToWidth &&
        computeDeferredFitContained(deferred, this.fitToWidth, this.clientWidth, this.cells, this.layout),
    );
  }

  /** Whether the canvas has lost focus; the roving cursor survives but its ring is not drawn. */
  private canvasBlurred = false;

  private readonly ringedCell = (): CellPos | null => this.canvasBlurred ? null : this.focusedCell;

  private onCanvasFocusChange = (event: FocusEvent): void => {
    const blurred = event.type === 'blur';
    if (this.canvasBlurred === blurred) return;
    this.canvasBlurred = blurred;
    if (!this.focusedCell) return;
    if (!this.repaintFocusRing(blurred ? this.focusedCell : null)) this.requestDraw();
  };

  /** A restored context starts with a blank canvas. */
  private readonly onContextRestored = (): void => {
    this.canvasHasContent = false;
    this.scheduleDraw();
  };

  /** Whether the canvas shows a complete paint with the current fonts, so that single cells can be painted over it. */
  private get canPaintCells(): boolean {
    return this.canvasHasContent && !this.drawDirty && this.paintedFonts === currentFonts(this.ownerDocument, this.paintedFonts);
  }

  /**
   * Restore fills and persistent rings beneath both focus rectangles. Return false when the
   * canvas needs a full repaint.
   */
  private repaintFocusRing(previous: CellPos | null | undefined): boolean {
    if (!this.canvas || !this.canPaintCells) return false;
    const current = this.ringedCell();
    if (this.cells.mode === 'calendar') {
      if (
        (previous && !('week' in previous)) ||
        (current && !('week' in current))
      )
        return false;
      this.repaintCalendarFocusCell(
        previous && 'week' in previous ? previous : null
      );
      if (current && (!previous || !samePos(previous, current)))
        this.repaintCalendarFocusCell(current);
    } else {
      if (
        (previous && !('row' in previous)) ||
        (current && !('row' in current))
      )
        return false;
      this.repaintMatrixFocusCell(
        previous && 'row' in previous ? previous : null
      );
      if (current && (!previous || !samePos(previous, current)))
        this.repaintMatrixFocusCell(current);
    }
    return true;
  }

  private scheduleDraw = (): void => {
    if (this.drawFrameRequest) return;
    const owner = this.ownerDocument.defaultView;
    if (!owner || !this.isConnected) return;
    const request: OwnedAnimationFrame = { owner, handle: 0 };
    request.handle = owner.requestAnimationFrame(() => {
      if (this.drawFrameRequest !== request) return;
      this.drawFrameRequest = undefined;
      if (this.isConnected && this.ownerDocument.defaultView === owner)
        this.requestDraw();
    });
    this.drawFrameRequest = request;
  };

  private cancelDrawFrame(): void {
    const request = this.drawFrameRequest;
    if (request) request.owner.cancelAnimationFrame(request.handle);
    this.drawFrameRequest = undefined;
  }

  /**
   * Clamp width-derived sizes only. Apply maxCellSize last so it wins even below minCellSize. A
   * single finiteRange would sort inverted bounds. Explicit cellSize bypasses both clamps.
   */
  private clampFitCellSize(size: number): number {
    const floored = finiteRange(
      size,
      FIT_MIN_CELL,
      Math.max(FIT_MIN_CELL, this.minCellSize ?? FIT_MIN_CELL)
    );
    return this.maxCellSize == null
      ? floored
      : Math.min(floored, this.maxCellSize);
  }

  private drawCalendar(): void {
    try { this.painter.withLabelCache(() => this.painter.paintCalendar()); }
    finally { this.layout.paintColumns = undefined; this.layout.paintRows = undefined; }
  }

  private repaintMatrixFocusCell(pos: MatrixCellPos | null): void {
    this.painter.withLabelCache(() => this.painter.paintMatrixFocusCell(pos));
  }

  private repaintCalendarFocusCell(pos: CalendarCellPos | null): void {
    this.painter.withLabelCache(() => this.painter.paintCalendarFocusCell(pos));
  }

  private drawMatrix(): void {
    this.painter.withLabelCache(() => this.painter.paintMatrix());
  }

  /** Shared localized fallback for tooltip and focus text when cellText is absent. */
  private defaultCellText(pos: CellPos): string {
    return 'week' in pos
      ? this.calendarCellText(pos)
      : this.matrixCellText(pos);
  }

  private matrixCellText(pos: MatrixCellPos): string {
    return formatHeatmapMatrixCellText(
      this.cells,
      pos,
      this.localizeKey,
      value => this.formatLocaleNumber(value),
      value => this.formatNumericValue(value),
    );
  }

  private calendarCellText(pos: CalendarCellPos): string {
    return formatHeatmapCalendarCellText(
      this.cells,
      pos,
      this.effectiveLocale,
      this.localizeKey,
      value => this.formatNumericValue(value),
    );
  }

  /** - */
  private resolveCellText(pos: CellPos): string {
    return this.cellText
      ? this.cellText(pos, this.cells.valueAt(pos))
      : this.defaultCellText(pos);
  }

  /**
   * Use the host label's localized selection template for both announcement sinks. A keyboard
   * range extension can announce its proposed selection before the host commits selectedCells.
   */
  private announce(pos: CellPos, isSelectedOverride?: boolean): void {
    const text = this.resolveCellText(pos);
    const isSelected = isSelectedOverride ?? this.selection.contains(pos);
    const announcement = isSelected
      ? this.localize('heatmapSelectedCellLabel', undefined, { cell: text })
      : text;
    this.liveText = announcement;
    this.announcements.announcePolite(announcement);
  }
  @state() private selectionPreview?: ReadonlyMap<string, CellPos>;

  /** Repaints one cell's bounded neighbourhood; false when a complete draw is still required. */
  private repaintCell(pos: CellPos): boolean {
    if (!this.canvas || !this.canPaintCells) return false;
    if ('week' in pos) this.repaintCalendarFocusCell(pos);
    else this.repaintMatrixFocusCell(pos);
    return true;
  }

  /**
   * The measured tooltip border box in CSS pixels includes the gap on the block axis. Zero means
   * placement is still unclamped.
   */
  private tooltipSize = { inline: 0, block: 0 };

  /**
   * Measure caller text and the CSS gap before clamping to the scrollport or base.
   * scheduleAfterUpdate runs outside Lit's update but before paint. The unconstrained nowrap box
   * cannot resize on reposition, so one correction suffices.
   */
  private measureTooltip(): void {
    const tooltip = this.shadowRoot?.querySelector<HTMLElement>('[part="tooltip"]') ?? null;
    const measured = measureHeatmapTooltipBox(tooltip, this.ownerDocument.defaultView);
    if (!measured || (measured.inline === this.tooltipSize.inline && measured.block === this.tooltipSize.block)) return;
    this.tooltipSize = { inline: measured.inline, block: measured.block };
    this.requestUpdate('tooltipSize');
  }

  private tooltipAnchor(pos: CellPos): { style: Record<string, string>; below: boolean } {
    return heatmapTooltipAnchor(this.layout.cellRect(pos), this.layout.scrollport,
      this.shadowRoot?.querySelector<HTMLElement>('[part="base"]'), this.tooltipSize, this.layout.frozenBands());
  }

  private onPointerMove = (e: PointerEvent): void => {
    const next = this.layout.pointerOnVisibleCells(e) ? this.layout.hitTest(e.offsetX, e.offsetY) : null;
    if (!samePos(this.hoverCell, next)) this.hoverCell = next;
  };

  private onPointerLeave = (): void => {
    this.hoverCell = null;
  };

  private onCanvasClick = (e: MouseEvent): void => {
    if (this.selection.consumeClick(e)) return;
    // A padding click must never activate the keyboard cursor.
    const pos = this.layout.pointerOnVisibleCells(e) ? this.layout.hitTest(e.offsetX, e.offsetY) : null;
    if (!pos) return;
    this.focusedCell = pos;
    this.announce(pos);
    this.selection.emitCellClick(pos);
  };

  private renderAccessibleCells(start: number): TemplateResult {
    return renderHeatmapAccessibleCells({
      accessibleCells: this.accessibleCells,
      start,
      cells: this.cells,
      layout: this.layout,
      selection: this.selection,
      focusedCell: this.focusedCell,
      internalAriaLabel: this.internalAriaLabel,
      multiple: this.multiple,
      resolveCellText: pos => this.resolveCellText(pos),
      onCellFocus: this.navigation.onCellFocus,
      onCellClick: this.navigation.onCellClick,
      onCellKeyDown: this.navigation.onCellKeyDown,
    });
  }

  /**
   * Only frozen grids need a scrollport. The accessible grid scrolls with the shared cell
   * canvas. Label bands duplicate painted pixels and stay hidden from assistive technology.
   */
  private renderGridSurface(): TemplateResult {
    const accessibleStart = this.navigation.windowStart();
    return renderHeatmapGridSurface({
      accessibleCells: this.accessibleCells,
      internalAriaLabel: this.internalAriaLabel,
      overlayRevision: this.overlayRevision,
      accessibleStart,
      freezesRowLabels: this.layout.freezesRowLabels,
      freezesColLabels: this.layout.freezesColLabels,
      hasScrollport: this.layout.hasScrollport,
      axisTargets: this.memoizedAxisTargets(),
      renderAccessibleCells: () => this.renderAccessibleCells(accessibleStart),
      renderTooltip: () => this.renderTooltip(),
      onPointerMove: this.onPointerMove,
      onPointerLeave: this.onPointerLeave,
      onCanvasClick: this.onCanvasClick,
      onCanvasKeyDown: this.navigation.onKeyDown,
      onCanvasFocusChange: this.onCanvasFocusChange,
      onContextRestored: this.onContextRestored,
    });
  }

  private tooltipOverlay?: OverlayHandle;

  private visibleTooltip(): HTMLElement | null {
    return this.renderRoot.querySelector('[part="tooltip"]:not([hidden])');
  }

  private dismissTooltip(): void {
    this.tooltipOverlay?.deactivate({ restoreFocus: false });
    this.tooltipOverlay = undefined;
    this.hoverCell = null;
    this.sourceTooltip = null;
  }

  private syncTooltipOverlay(): void {
    if (this.visibleTooltip()) {
      this.tooltipOverlay ??= activateNonmodalOverlay({
        host: this,
        panel: () => this.visibleTooltip(),
        onEscape: () => this.dismissTooltip(),
      });
    } else if (this.tooltipOverlay) {
      this.tooltipOverlay.deactivate({ restoreFocus: false });
      this.tooltipOverlay = undefined;
    }
  }

  private axisTargetsMemo?: { deps: readonly unknown[]; value: AxisTargetTemplates };

  /** `renderAxisTargets()`, reused while nothing it reads has changed. */
  private memoizedAxisTargets(): AxisTargetTemplates {
    const deps = [this.overlayRevision, this.layout.paintedMatrix, this.axisFocus, this.layout.axes,
      this.layout.freezesRowLabels, this.layout.freezesColLabels, this.effectiveLocale, this.strings];
    const memo = this.axisTargetsMemo;
    if (memo && memo.deps.every((dep, index) => dep === deps[index])) return memo.value;
    const value = this.renderAxisTargets();
    this.axisTargetsMemo = { deps, value };
    return value;
  }

  private renderAxisTargets(): AxisTargetTemplates {
    const mode = this.layout.axes;
    const geometry = this.layout.paintedMatrix;
    if (mode === 'none' || !geometry) return { rows: nothing, cols: nothing };
    return renderHeatmapAxisTargets({
      mode, geometry,
      rowCount: Math.min(this.cells.matrix.rowLabels.length, MAX_ACCESSIBLE_HEATMAP_CELLS),
      colCount: Math.min(this.cells.matrix.colLabels.length, MAX_ACCESSIBLE_HEATMAP_CELLS),
      counts: computeHeatmapAxisSelectionCounts(this.cells, this.selection),
      focus: this.axisFocus,
      frozenRows: this.layout.freezesRowLabels,
      frozenCols: this.layout.freezesColLabels,
      label: (axis, index) => (axis === 'row' ? this.cells.matrix.rowLabels : this.cells.matrix.colLabels)[index] ||
        this.localize(axis === 'row' ? 'heatmapDefaultRowLabel' : 'heatmapDefaultColLabel', undefined, { n: this.formatLocaleNumber(index + 1) }),
      onClick: this.onAxisTargetClick,
      onKeyDown: this.onAxisTargetKeyDown,
    });
  }

  /** The axis label button that held focus when the current update began. */
  private axisFocusOrigin?: HTMLElement;

  /**
   * If focus was lost, try the same axis, then the other axis, grid and base. Respect deliberate
   * focus moves.
   */
  private rescueAxisFocus(): void {
    const origin = this.axisFocusOrigin;
    this.axisFocusOrigin = undefined;
    if (!origin || (origin.isConnected && !origin.hasAttribute('disabled'))) return;
    this.scheduleAfterUpdate(() => {
      if (!this.isConnected || !mayRestoreHostFocus(this, origin) || !this.shadowRoot) return;
      findHeatmapAxisRescueTarget(this.shadowRoot, origin.dataset['axis'], Boolean(this.matrixSource), this.accessibleCells)?.focus();
    }, 'heatmap-axis-focus');
  }

  private onAxisTargetClick = (event: MouseEvent): void => {
    const target = event.currentTarget as HTMLElement;
    const index = Number(target.dataset['axisIndex']);
    const axis = target.dataset['axis'] === 'row' ? 'row' : 'col';
    this.axisFocus = { ...this.axisFocus, [axis]: index };
    this.selection.toggleAxis(index, axis === 'row');
  };

  private onAxisTargetKeyDown = (event: KeyboardEvent): void => {
    handleHeatmapAxisKeyDown(event, (axis, index) => {
      this.axisFocus = { ...this.axisFocus, [axis]: index };
    });
  };

  private renderTooltip(): TemplateResult {
    const pos = this.hoverCell;
    return renderHeatmapTooltip({
      pos,
      anchor: pos ? this.tooltipAnchor(pos) : null,
      direction: this.effectiveDirection,
      resolveCellText: cell => this.resolveCellText(cell),
    });
  }

  private renderLegendScale(range: [number, number] | null): TemplateResult {
    return renderHeatmapLegendScale(this.cells.legendStops, range, value => this.formatNumericValue(value));
  }

  /** Skip legend layout, the annotation scan and caption localization when hidden. */
  private renderLegend(range: [number, number] | null): TemplateResult {
    return renderHeatmapLegend({
      annotations: this.cells.annotations,
      renderScale: () => this.renderLegendScale(range),
      withoutLegendCaption: this.withoutLegendCaption,
      valueLabel: this.localizedValueLabel(),
    });
  }

  override render(): TemplateResult {
    if (this.matrixSource) {
      if (this.sourceModuleFailed) {
        return html`<div part="base">${this.renderSourceError()}</div>`;
      }
      return this.matrixController && this.sourceView
        ? this.sourceView.renderSource(this as unknown as HeatmapSourceHost, this.sourceMessages)
        : html`<div part="source-status">${this.localize('loading')}</div>`;
    }
    const range = this.cells.range;
    const projectionDescription = this.projectionDescription();
    const legend = this.withoutLegend ? nothing : guard([this.cells.annotations, this.cells.legendStops, range, this.withoutLegendCaption, this.valueLabel, this.valueFormatter, this.effectiveLocale, this.renderMessageLocale, this.strings, lyraLocaleCatalogVersion(this.renderMessageLocale)], () => this.renderLegend(range));
    const legendFirst = this.legendPlacement === 'top';
    return html`
      <div
        part="base"
        tabindex="-1"
        @pointerdown=${this.selection.onPointerDown}
        @pointermove=${this.selection.onPointerMove}
        @pointerup=${this.selection.onPointerUp}
        @pointercancel=${this.selection.onPointerCancel}
        @lostpointercapture=${this.selection.onPointerCancel}
        data-projection-truncated=${this.cells.projectionTruncated ? 'true' : 'false'}
      >
        ${legendFirst ? legend : nothing}
        ${this.renderGridSurface()}
        ${this.accessibleDescription
          ? html`<p id="description" part="description" class="sr-only">${this.accessibleDescription}</p>`
          : nothing}
        ${projectionDescription
          ? html`<span
              id="projection-limit"
              part="projection-limit"
              class="sr-only"
              >${projectionDescription}</span
            >`
          : nothing}
        <div
          id="live-region"
          part="live-region"
          class="sr-only"
          aria-hidden="true"
          >${this.liveText}</div
        >
        ${legendFirst ? nothing : legend}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-heatmap': LyraHeatmap;
  }
}
