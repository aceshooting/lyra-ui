import type { LyraEmitArgs } from '../../../internal/lyra-element.js';
import { admitChartArray, chartRecordValue } from './chart-input-projection.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { snapshotArrayStillAdmitted as chartArrayIsStillAdmitted } from '../../../internal/structured-snapshot.js';
import type { ChartSyncPresentation } from './chart-sync.js';
import type { LazyChartSyncController } from './chart-sync-lazy.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isKeyboardFocusEvent } from '../../../internal/focus-modality.js';
import { showChartActiveDatum } from './chart-active-datum.js';
import { MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { sampleChartTableIndexes } from './chart-table-sampling.js';
import type { ChartHit, RuntimeChart } from './chart-types.js';
import { isRepeatedActivationKey } from '../../../internal/key-guards.js';
import { chartKeyboardStep } from './chart-spatial-model.js';
import { chartDatumNumericValue, chartDatasetValue, chartDatasetValues } from './chart-dataset-values.js';
import type { ChartHost, LyraChartDatumActivateDetail, LyraChartEventMap } from './chart-host.js';
import { type ChartModel, type ChartDatum, type EffectiveChartData, normalizedChartPoint, labelText, chartDatasetLabel } from './chart-model.js';
import type { ChartText } from './chart-text.js';
import type { ChartSpatialPlot } from './chart-spatial-plot.js';

/** Map pointer, sync and keyboard events back to original chart data. */
export class ChartInteraction {
  constructor(
    private readonly host: ChartHost,
    private readonly model: ChartModel,
    private readonly text: ChartText,
    private readonly spatialPlot: () => ChartSpatialPlot | undefined,
    private readonly controls: {
      emit<K extends keyof LyraChartEventMap>(name: K, ...args: LyraEmitArgs<LyraChartEventMap, K>): Event;
      activateBin(index: number): Pick<LyraChartDatumActivateDetail, 'binRange' | 'upperInclusive'> | undefined;
      selectSource(dataset: number, index: number): void;
      announce(value: string): void;
      canvas(): HTMLCanvasElement | undefined;
      readonly sync: LazyChartSyncController;
    },
  ) {}

  get #canvasEl(): HTMLCanvasElement | undefined { return this.controls.canvas(); }

  private keyboardDatumIndex = 0;

  /**
   * Hover allows nearby points. Clicks require an intersecting hit so empty plot space never activates a
   * mark.
   */
  handlePointClick(event: unknown, chart: RuntimeChart): void {
    const { model } = this;
    if (!this.host.isConnected || chart !== this.host.chart) return;
    const effective = model.effectiveData();
    const type = model.type();
    const datasets = model.visualSeries;
    const rows = model.visualRows;
    const current = () => this.host.isConnected && chart === this.host.chart &&
      model.effectiveData() === effective && model.type() === type &&
      model.visualSeries === datasets && model.visualRows === rows;
    // Chart.js accepts coordinates despite the DOM event type.
    let elements: unknown;
    try {
      elements = chart.getElementsAtEventForMode(
        event as unknown as Event,
        'nearest',
        { intersect: true },
        true
      );
    } catch {
      return;
    }
    if (!current()) return;
    const admission = admitChartArray(elements);
    if (!admission || !current()) return;
    const admitted = chartArrayIsStillAdmitted(admission);
    if (!admitted || !current()) return;
    let hit: ReturnType<ChartModel['callbackIndexes']>;
    for (let position = 0; position < admission.length; position++) {
      const field = chartRecordValue(admission.source, String(position));
      if (field === MISSING_OWN_DATA_DESCRIPTOR || field === UNSAFE_OWN_DATA_DESCRIPTOR || !current()) return;
      const candidate = model.callbackIndexes(field.value, effective);
      if (!candidate || !current()) return;
      const index = datasets?.[candidate.datasetIndex] ?? candidate.datasetIndex;
      if (chartDatasetValue(effective.datasets[index], 'legend') !== false) {
        hit = candidate;
        break;
      }
    }
    if (!hit) return;
    const datasetIndex = datasets?.[hit.datasetIndex] ?? hit.datasetIndex;
    const index = rows?.[hit.index] ?? hit.index;
    const value = chartDatasetValues(effective.datasets[datasetIndex]!)[index] ?? null;
    const label = normalizedChartPoint(value)?.label ??
      (labelText(effective.labels[index]) || undefined);
    this.activateDatum({ datasetIndex, index, label, value });
  }

  private chartDatums(): ChartDatum[] {
    const { model } = this;
    const effective = model.effectiveData();
    const plan = model.dataTableSample(effective);
    const memo = this.#chartDatumsMemo;
    // Hidden marks stay in the table, but nobody can reach them on the plot.
    const hiddenDatasets = model.effectiveHiddenDatasetIndexes();
    const hiddenDatums = model.isSliceChart() ? model.hiddenDatumIndexes(plan.rowCount) : [];
    const hidden = `${hiddenDatasets.join()}/${hiddenDatums.join()}`;
    if (
      memo?.effective === effective && memo.plan === plan &&
      memo.datasets === model.visualSeries &&
      memo.rows === model.visualRows && memo.hidden === hidden
    )
      return memo.value;
    const hiddenSeries = new Set(hiddenDatasets), hiddenRows = new Set(hiddenDatums);
    const datasetIndexes = (model.visualSeries ?? plan.seriesIndexes).filter(index => !hiddenSeries.has(index));
    const datasets = datasetIndexes.map((index) => effective.datasets[index]);
    const rowIndexes = (plan.window?.sample ?? model.visualRows ?? plan.rowIndexes).filter(index => !hiddenRows.has(index));
    // rowIndexes already maps the visual sample. Translate local positions only once.
    const rowCount = rowIndexes.length;
    const sample = model.prepared ? { rowIndexes: Array.from({ length: rowCount }, (_, index) => index), seriesIndexes: Array.from({ length: datasets.length }, (_, index) => index) } : sampleChartTableIndexes(rowCount, datasets.length);
    const datums = this.#collectDatums(effective,
      sample.seriesIndexes.map(index => datasetIndexes[index]!), sample.rowIndexes.map(index => rowIndexes[index]!));
    // Showing or hiding a mark keeps the cursor on its datum.
    const cursor = memo?.effective === effective && memo.plan === plan ? memo.value[this.keyboardDatumIndex] : undefined;
    if (cursor) this.keyboardDatumIndex = Math.max(0, datums.findIndex((datum) =>
      datum.datasetIndex === cursor.datasetIndex && datum.index === cursor.index));
    this.#chartDatumsMemo = {
      plan,
      effective,
      hidden,
      datasets: model.visualSeries,
      rows: model.visualRows,
      value: datums,
    };
    return datums;
  }

  #collectDatums(effective: EffectiveChartData, datasetIndexes: readonly number[], rowIndexes: readonly number[]): ChartDatum[] {
    const datums: ChartDatum[] = [];
    for (const datasetIndex of datasetIndexes) {
      const dataset = effective.datasets[datasetIndex];
      if (!dataset || chartDatasetValue(dataset, 'legend') === false) continue;
      const values = chartDatasetValues(dataset);
      for (const index of rowIndexes) {
        const value = values[index];
        if (value == null || (typeof value === 'number' && !Number.isFinite(value))) continue;
        datums.push({
          datasetIndex,
          index,
          label: normalizedChartPoint(value)?.label ?? (labelText(effective.labels[index]) || undefined),
          value,
        });
      }
    }
    return datums;
  }

  private datumAnnouncement(datum: ChartDatum, position: number, total: number): string {
    const { model } = this;
    const dataset = model.effectiveData().datasets[datum.datasetIndex];
    const series = chartDatasetLabel(dataset) || model.view.localize('chartSeriesLabel');
    return model.view.localize('liteChartMarkSummary', undefined, {
      series,
      label:
        normalizeLabel(datum.label) ??
        model.view.localize('chartPointLabel', undefined, {
          n: getNumberFormat(model.view.locale()).format(datum.index + 1),
        }),
      value: this.text.datumDisplayValue(datum.value, {
        surface: 'spoken',
        datasetIndex: datum.datasetIndex,
        index: datum.index,
        label: datum.label,
        seriesLabel: series,
        ...(this.text.datasetValueAxis(dataset) === undefined
          ? {}
          : { axis: this.text.datasetValueAxis(dataset) }),
      }),
      index: getNumberFormat(model.view.locale()).format(position + 1),
      total: getNumberFormat(model.view.locale()).format(total),
    });
  }

  activateDatum(datum: ChartDatum): void {
    const datums = this.chartDatums();
    const position = datums.findIndex(
      (candidate) =>
        candidate.datasetIndex === datum.datasetIndex && candidate.index === datum.index
    );
    if (position >= 0) {
      this.keyboardDatumIndex = position;
      this.controls.announce(this.datumAnnouncement(datum, position, datums.length));
    }
    const type = this.model.type();
    const kind: LyraChartEventMap['lr-datum-activate']['detail']['kind'] =
      type === 'bar'
        ? 'bar'
        : type === 'pie' || type === 'doughnut' || type === 'polarArea'
          ? 'slice'
          : type === 'line'
            ? 'segment'
            : 'point';
    // Listeners can replace the data or remove the chart.
    const generation = this.model.legendDataGeneration;
    const wasConnected = this.host.isConnected;
    const current = (): boolean => (this.host.isConnected || !wasConnected) && generation === this.model.legendDataGeneration;
    this.controls.selectSource(datum.datasetIndex, datum.index);
    if (!current()) return;
    this.controls.emit('lr-datum-activate', { ...datum, kind, ...this.controls.activateBin(datum.index) });
  }

  resetSyncTooltip(): void {
    const chart = this.host.chart as (RuntimeChart & {
      tooltip?: { setActiveElements: (hits: ChartHit[], position: { x: number; y: number }) => void };
      render?: () => void;
    }) | undefined;
    chart?.tooltip?.setActiveElements([], { x: 0, y: 0 });
    chart?.render?.();
  }

  syncCompatible(): boolean {
    const chart = this.host.chart;
    if (!chart) return false;
    const type = this.model.type();
    if (type !== 'bar' && type !== 'line') return false;
    if (chart.options['indexAxis'] === 'y') return false;
    const runtime = chart as RuntimeChart & { scales?: Record<string, { type?: string }> };
    return runtime.scales?.['x']?.type === 'category' && Array.isArray(chart.data?.datasets) &&
      chart.data.datasets.every((dataset) => dataset.type === undefined || dataset.type === 'bar' || dataset.type === 'line');
  }

  #chartDatumsMemo?: {
    plan: ReturnType<ChartModel['dataTableSample']>;
    effective: EffectiveChartData;
    hidden: string;
    datasets: readonly number[] | undefined;
    rows: readonly number[] | undefined;
    value: ChartDatum[];
  };

  // Index once per sample to avoid a linear search per datum.
  #visualPosition(sources: readonly number[] | undefined, source: number): number {
    if (!sources) return source;
    let positions = this.#visualPositions.get(sources);
    if (!positions) {
      positions = new Map(sources.map((value, index) => [value, index]));
      this.#visualPositions.set(sources, positions);
    }
    return positions.get(source) ?? -1;
  }

  readonly #visualPositions = new WeakMap<readonly number[], Map<number, number>>();

  #syncDatumIndex?: {
    plan: ReturnType<ChartModel['dataTableSample']>;
    effective: EffectiveChartData;
    datasets: readonly number[] | undefined;
    rows: readonly number[] | undefined;
    byAddress: Map<string, ChartDatum>;
    byCategory: Map<number, ChartDatum[]>;
    labelCategories: Map<string, number[]>;
  };

  // Index every drawn mark, also those that the keyboard sample leaves out. Geometry and visibility
  // are checked live.
  #indexedSyncDatums() {
    const { model } = this;
    const effective = model.effectiveData();
    const plan = model.dataTableSample(effective);
    const datasets = model.visualSeries, rows = model.visualRows;
    const memo = this.#syncDatumIndex;
    if (memo?.effective === effective && memo.plan === plan && memo.datasets === datasets && memo.rows === rows) return memo;
    const datums = this.#collectDatums(effective,
      datasets ?? effective.datasets.map((_dataset, index) => index),
      plan.window?.sample ?? rows ?? Array.from({ length: plan.rowCount }, (_, index) => index));
    const byAddress = new Map<string, ChartDatum>();
    const byCategory = new Map<number, ChartDatum[]>();
    for (const datum of datums) {
      byAddress.set(`${datum.datasetIndex}:${datum.index}`, datum);
      let category = byCategory.get(datum.index);
      if (!category) {
        category = [];
        byCategory.set(datum.index, category);
      }
      category.push(datum);
    }
    const labels = effective.labels;
    const labelCategories = new Map<string, number[]>();
    for (const index of [...byCategory.keys()].sort((a, b) => a - b)) {
      const label = labels[index];
      if (typeof label !== 'string') continue;
      let categories = labelCategories.get(label);
      if (!categories) {
        categories = [];
        labelCategories.set(label, categories);
      }
      categories.push(index);
    }
    return this.#syncDatumIndex = { plan, effective, datasets, rows, byAddress, byCategory, labelCategories };
  }

  #syncDatumIsEligible(datum: ChartDatum): boolean {
    const chart = this.host.chart;
    if (!chart) return false;
    const visualDataset = this.#visualPosition(this.model.visualSeries, datum.datasetIndex);
    const visualIndex = this.#visualPosition(this.model.visualRows, datum.index);
    const meta = chart.getDatasetMeta?.(visualDataset) as { data?: { skip?: boolean; x?: number; y?: number }[] } | undefined;
    const element = meta?.data?.[visualIndex];
    return chart.isDatasetVisible(visualDataset) && !!element && !element.skip &&
      Number.isFinite(element.x) && Number.isFinite(element.y) &&
      chartDatumNumericValue(datum.value) !== undefined;
  }

  #publishSyncDatum(datum: ChartDatum): void {
    const label = this.model.effectiveData().labels[datum.index];
    if (typeof label === 'string') this.controls.sync.publish(label, datum.index);
    else this.controls.sync.clear();
  }

  readonly onSyncPointerMove = (event: PointerEvent): void => {
    const chart = this.host.chart;
    if (!this.controls.sync.enabled || !chart) return;
    const group = this.host.syncGroup;
    const effective = this.model.effectiveData();
    const datasets = this.model.visualSeries;
    const rows = this.model.visualRows;
    const current = () => this.host.isConnected && this.host.chart === chart && this.controls.sync.enabled &&
      this.host.syncGroup === group && this.model.effectiveData() === effective &&
      this.model.visualSeries === datasets && this.model.visualRows === rows;
    const readDatum = (): ChartDatum | undefined => {
      const elements: unknown = chart.getElementsAtEventForMode(event, 'nearest', { intersect: true }, true);
      if (!current()) return;
      const admission = admitChartArray(elements);
      if (!admission || !current()) return;
      const admitted = chartArrayIsStillAdmitted(admission);
      if (!admitted || !current()) return;
      const first = chartRecordValue(admission.source, '0');
      if (first === MISSING_OWN_DATA_DESCRIPTOR || first === UNSAFE_OWN_DATA_DESCRIPTOR || !current()) return;
      const hit = this.model.callbackIndexes(first.value, effective);
      if (!hit || !current()) return;
      const datasetIndex = datasets?.[hit.datasetIndex] ?? hit.datasetIndex;
      const index = rows?.[hit.index] ?? hit.index;
      const datum = this.#indexedSyncDatums().byAddress.get(`${datasetIndex}:${index}`);
      return datum && this.#syncDatumIsEligible(datum) ? datum : undefined;
    };
    let datum: ChartDatum | undefined;
    try {
      datum = readDatum();
    } catch {
      // A native plugin can throw or replace the owner while resolving a pointer hit.
    }
    if (!current()) return;
    if (datum) this.#publishSyncDatum(datum);
    else this.controls.sync.clear();
  };

  syncPresentation(label: string, sourceIndex?: number): ChartSyncPresentation | undefined {
    const { host } = this;
    if (!this.syncCompatible() || !this.#canvasEl || !host.chart) return undefined;
    const effective = this.model.effectiveData();
    if (sourceIndex !== undefined && effective.labels[sourceIndex] !== label) return undefined;
    const indexed = this.#indexedSyncDatums();
    const categories = sourceIndex === undefined ? indexed.labelCategories.get(label) ?? [] : [sourceIndex];
    let matches: ChartDatum[] = [];
    for (const index of categories) {
      matches = (indexed.byCategory.get(index) ?? []).filter((datum) => this.#syncDatumIsEligible(datum));
      if (matches.length) break;
    }
    if (!matches.length) return undefined;
    const hits = matches.map((datum) => ({
      datasetIndex: this.#visualPosition(this.model.visualSeries, datum.datasetIndex),
      index: this.#visualPosition(this.model.visualRows, datum.index),
    }));
    const runtime = host.chart as RuntimeChart & {
      tooltip?: {
        setActiveElements: (hits: ChartHit[], position: { x: number; y: number }) => void;
      };
      render?: () => void;
      scales?: Record<string, { getPixelForValue?: (index: number) => number }>;
    };
    const element = host.chart.getDatasetMeta?.(hits[0]!.datasetIndex) as { data?: { x: number; y: number }[] } | undefined;
    const point = element?.data?.[hits[0]!.index];
    const area = host.chart.chartArea;
    const container = host.renderRoot.querySelector<HTMLElement>('[part="plot"]');
    if (!point || !area || !container) return undefined;
    const plugins = host.chart.options['plugins'] as { tooltip?: false | { enabled?: boolean } } | undefined;
    const suppressed = host.withoutTooltip || plugins?.tooltip === false || plugins?.tooltip?.enabled === false;
    const tooltip = runtime.tooltip;
    tooltip?.setActiveElements(suppressed ? [] : hits, { x: point.x, y: point.y });
    runtime.render?.();
    const bounds = container.getBoundingClientRect();
    const canvasBounds = this.#canvasEl.getBoundingClientRect();
    const categoryX = runtime.scales?.['x']?.getPixelForValue?.(hits[0]!.index);
    return {
      container,
      x: canvasBounds.left - bounds.left + (typeof categoryX === 'number' && Number.isFinite(categoryX) ? categoryX : point.x),
      top: canvasBounds.top - bounds.top + area.top,
      height: area.height,
    };
  }

  // Synchronized charts already show a shared cue. Only clear cues shown locally.
  #showKeyboardDatum(datum: ChartDatum | undefined): void {
    if (!this.host.chart || this.controls.sync.enabled || (!datum && !this.#keyboardDatumShown)) return;
    this.#keyboardDatumShown = showChartActiveDatum(this.host.chart, datum && {
      datasetIndex: this.#visualPosition(this.model.visualSeries, datum.datasetIndex),
      index: this.#visualPosition(this.model.visualRows, datum.index),
    });
  }

  #keyboardDatumShown = false;

  readonly onCanvasBlur = (): void => {
    const spatialPlot = this.spatialPlot();
    if (spatialPlot?.spatialKeyboardFocused) {
      spatialPlot.spatialKeyboardFocused = false;
      this.host.chart?.render?.();
    }
    this.#showKeyboardDatum(undefined);
  };

  readonly onCanvasFocus = (event: FocusEvent): void => {
    if (this.model.spatialActive) {
      if (isKeyboardFocusEvent(event)) this.spatialPlot()?.showSpatialKeyboardCue();
      return;
    }
    const datums = this.chartDatums();
    if (!datums.length) return;
    this.keyboardDatumIndex = Math.min(this.keyboardDatumIndex, datums.length - 1);
    if (isKeyboardFocusEvent(event)) {
      this.#publishSyncDatum(datums[this.keyboardDatumIndex]!);
      this.#showKeyboardDatum(datums[this.keyboardDatumIndex]);
    }
    this.controls.announce(this.datumAnnouncement(
      datums[this.keyboardDatumIndex]!,
      this.keyboardDatumIndex,
      datums.length
    ));
  };

  readonly onCanvasKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (this.model.spatialActive) { this.spatialPlot()?.spatialKeyDown(event); return; }
    if (event.key === 'Escape' && this.#keyboardDatumShown) { this.#showKeyboardDatum(undefined); return; }
    const datums = this.chartDatums();
    if (!datums.length) return;
    this.keyboardDatumIndex = Math.min(this.keyboardDatumIndex, datums.length - 1);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (isRepeatedActivationKey(event) || !this.model.isDrawnDataCurrent()) return;
      this.activateDatum(datums[this.keyboardDatumIndex]!);
      return;
    }
    const next = chartKeyboardStep(event.key, this.model.view.direction() === 'rtl', this.keyboardDatumIndex, datums.length);
    if (next === undefined) return;
    event.preventDefault();
    this.keyboardDatumIndex = next;
    this.#publishSyncDatum(datums[next]!);
    this.#showKeyboardDatum(datums[next]);
    this.controls.announce(this.datumAnnouncement(datums[next]!, next, datums.length));
  };
}
