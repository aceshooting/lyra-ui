import { isSafeNonArrayObject as isChartRecord } from '../../../internal/object-guards.js';
import { MAX_CHART_INPUT_ENTRIES, admitChartArray, chartEnumerableKeys, chartRecordValue, projectChartDatum, projectChartPlugins, UNSAFE_KEYS } from './chart-input-projection.js';
import { snapshotArrayStillAdmitted as chartArrayIsStillAdmitted } from '../../../internal/structured-snapshot.js';
import { prefersReducedMotion } from '../../../internal/motion.js';
import type { ChartJsModule } from './chart-core-loader.js';
import type { DataLabelsPlugin, AnnotationPlugin } from './chart-feature-loader.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { finiteAdd } from '../../../internal/numbers.js';
import { CHART_BAND_LOWER_KEY, chartBandLowerValues } from './chart-band.js';
import { MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import type { ChartThemeColors as ThemeColors } from './chart-colors.js';
import { resolveRawDatasetColors } from './chart-raw-dataset-colors.js';
import { canvasSentence, canvasTextDirection, isolateCanvasText, type ChartTextDirection } from './chart-bidi.js';
import type { LyraChartDatasetConfiguration, LyraChartPlugin, LyraChartSeries, RuntimeChart } from './chart-types.js';
import { chartDatasetValues, chartDatumNumericValue, chartDatasetValue, chartDatasetPeerValues, chartDatasetStack } from './chart-dataset-values.js';
import {
  deepMerge,
} from './chart-config-merge.js';
import type { ChartHost, LyraChartLayoutPosition, LyraChartFormatterContext, LyraChartTooltipGroupFormatter } from './chart-host.js';
import { type ChartModel, type RuntimeChartConfiguration, type EffectiveChartType, type EffectiveChartData, normalizedChartPoint, labelText, chartDatasetLabel, chartIndex, chartDatasetBoolean, chartDatasetAxis } from './chart-model.js';
import type { ChartText } from './chart-text.js';
import type { ChartPaint } from './chart-paint.js';
import type { ChartLayout } from './chart-layout.js';
import type { ChartInteraction } from './chart-interaction.js';

interface ChartLegendItem {
  [key: string]: unknown;
  datasetIndex?: number;
  index?: number;
  text?: string;
}

interface ChartTooltipContext {
  datasetIndex: number;
  parsed?: unknown;
  raw?: unknown;
  dataset?: LyraChartDatasetConfiguration;
}

interface DataLabelsContext {
  datasetIndex: number;
  dataIndex: number;
}

/** Copies peer-produced legend metadata before Lyra reads or returns it to Chart.js. */
function projectChartLegendItem(value: unknown): ChartLegendItem | undefined {
  if (!isChartRecord(value)) return undefined;
  const keys = chartEnumerableKeys(value);
  if (!keys || keys.length > MAX_CHART_INPUT_ENTRIES) return undefined;
  const output: ChartLegendItem = Object.create(null);
  for (const key of keys) {
    if (UNSAFE_KEYS.has(key)) continue;
    const descriptor = chartRecordValue(value, key);
    if (
      descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      !descriptor.enumerable
    )
      continue;
    output[key] = descriptor.value;
  }
  return output;
}

function projectChartLegendItems(value: unknown): readonly ChartLegendItem[] | undefined {
  const admission = admitChartArray(value);
  if (!admission || !chartArrayIsStillAdmitted(admission)) return undefined;
  const output: ChartLegendItem[] = [];
  for (let index = 0; index < admission.length; index += 1) {
    const descriptor = chartRecordValue(admission.source, String(index));
    if (
      descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    )
      continue;
    const item = projectChartLegendItem(descriptor.value);
    if (item) output.push(item);
  }
  return Object.freeze(output);
}

/** Assemble Chart.js options and callbacks for the sampled datasets. */
export class ChartCanvas {
  constructor(
    private readonly host: ChartHost,
    private readonly model: ChartModel,
    private readonly text: ChartText,
    private readonly paint: ChartPaint,
    private readonly layout: ChartLayout,
    private readonly interaction: ChartInteraction,
    private readonly controls: {
      peer(): ChartJsModule | undefined;
      plugins(): readonly LyraChartPlugin[];
      hasDetails(): boolean;
      legendPosition(): LyraChartLayoutPosition;
    },
  ) {}

  dataLabelsPlugin?: DataLabelsPlugin;
  // Annotation needs global element defaults and only draws with per-chart options.
  annotationPlugin?: AnnotationPlugin;

  // Disable globally registered labels unless requested. Leave missing totals and non-finite points blank.
  private datalabelsOptions(
    theme: ThemeColors,
    effectiveType: EffectiveChartType
  ): Record<string, unknown> {
    const { model } = this;
    if (!this.paint.needsDataLabels) return { display: false };
    const effective = model.effectiveData();
    const datasets = effective.datasets;
    const stackTotalsPossible =
      this.host.stackTotals && (effectiveType === 'bar' || effectiveType === 'line');
    const sourceDatasetIndex = (visualIndex: number): number =>
      model.visualSeries?.[visualIndex] ?? visualIndex;
    const sourceRowIndex = (visualIndex: number): number =>
      model.visualRows?.[visualIndex] ?? visualIndex;
    // Nest by axis to avoid stack name collisions.
    const topDatasetIndexByGroup = new Map<'y' | 'y2', Map<string | undefined, number>>();
    if (stackTotalsPossible) {
      const visualDatasetCount = model.visualSeries?.length ?? datasets.length;
      for (
        let visualIndex = 0;
        visualIndex < visualDatasetCount;
        visualIndex += 1
      ) {
        const dataset = datasets[sourceDatasetIndex(visualIndex)]!;
        const axis = chartDatasetAxis(dataset);
        if (!model.view.stacked(axis) || chartBandLowerValues.has(dataset)) continue;
        let byGroup = topDatasetIndexByGroup.get(axis);
        if (!byGroup) {
          byGroup = new Map();
          topDatasetIndexByGroup.set(axis, byGroup);
        }
        // Chart.js indexes the sampled stack. Source data supplies its axis, group and values.
        byGroup.set(chartDatasetStack(dataset), visualIndex);
      }
    }
    const totalsByGroup = new Map<'y' | 'y2', Map<string | undefined, (number | null)[]>>();
    const totalsFor = (axis: 'y' | 'y2', stack: string | undefined): (number | null)[] => {
      let byGroup = totalsByGroup.get(axis);
      if (!byGroup) {
        byGroup = new Map();
        totalsByGroup.set(axis, byGroup);
      }
      let totals = byGroup.get(stack);
      if (!totals) {
        totals = model.computeStackTotals(axis, stack);
        byGroup.set(stack, totals);
      }
      return totals;
    };
    const stackTotalsActive = [...topDatasetIndexByGroup.values()].some((byGroup) => byGroup.size > 0);
    const direction: ChartTextDirection = model.view.direction() === 'rtl' ? 'rtl' : 'ltr';
    // The plugin draws each line separately.
    const isolate = (text: string): string =>
      text.split('\n').map((line) => isolateCanvasText(line, direction)).join('\n');
    return {
      color: theme.tick,
      textStrokeColor: this.paint.canvasTokens.styleColor('--lr-color-surface', theme.tooltipText),
      textStrokeWidth: this.paint.canvasTokens.styleNumber('--lr-border-width-medium', undefined, 2),
      align: stackTotalsActive ? 'end' : 'center',
      anchor: stackTotalsActive ? 'end' : 'center',
      display: (context: DataLabelsContext): boolean => {
        const indexes = model.callbackIndexes(context, effective);
        if (!indexes) return false;
        const { datasetIndex, index } = indexes;
        const dataset = datasets[sourceDatasetIndex(datasetIndex)];
        const axis = chartDatasetAxis(dataset);
        const stack = chartDatasetStack(dataset);
        if (stackTotalsPossible && model.view.stacked(axis)) {
          // Only the topmost dataset per axis and group labels non-null totals.
          if (topDatasetIndexByGroup.get(axis)?.get(stack) !== datasetIndex) return this.host.dataLabels;
          const total = totalsFor(axis, stack)[sourceRowIndex(index)];
          if (total == null) return this.host.dataLabels;
          return true;
        }
        return this.host.dataLabels;
      },
      formatter: (value: unknown, context: DataLabelsContext): string => {
        const indexes = model.callbackIndexes(context, effective);
        if (!indexes) return '';
        const { datasetIndex, index } = indexes;
        const dataset = datasets[sourceDatasetIndex(datasetIndex)];
        const axis = chartDatasetAxis(dataset);
        const stack = chartDatasetStack(dataset);
        const metadata = this.text.datumFormatterMetadata(datasetIndex, index, effective);
        if (
          stackTotalsPossible &&
          model.view.stacked(axis) &&
          topDatasetIndexByGroup.get(axis)?.get(stack) === datasetIndex
        ) {
          const total = totalsFor(axis, stack)[sourceRowIndex(index)];
          if (total != null) return isolate(this.text.formatDataLabel(total, this.text.stackTotalMetadata(metadata)));
        }
        const numeric = chartDatumNumericValue(model.scaledSliceDatasets.has(datasetIndex)
          ? chartDatasetValues(dataset!)[sourceRowIndex(index)] : value);
        if (numeric === undefined) return '';
        return isolate(this.text.formatDataLabel(numeric, metadata));
      },
    };
  }

  private legendValue(
    item: ChartLegendItem,
    _chart: RuntimeChart,
    effective = this.model.effectiveData(),
  ): number | undefined {
    const datasetIndex = this.model.callbackDatasetIndex(item, effective);
    if (datasetIndex === undefined) return undefined;
    const sourceDatasetIndex = this.model.visualSeries?.[datasetIndex] ?? datasetIndex;
    const data = chartDatasetValues(effective.datasets[sourceDatasetIndex]!);
    if (!data.length) return undefined;
    const visualRows = this.model.visualRows ?? data.map((_value, index) => index);
    const indexDescriptor = chartRecordValue(item, 'index');
    if (indexDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
    if (indexDescriptor !== MISSING_OWN_DATA_DESCRIPTOR) {
      const itemIndex = chartIndex(indexDescriptor.value);
      if (itemIndex === undefined || itemIndex >= visualRows.length) return undefined;
      return chartDatumNumericValue(data[visualRows[itemIndex]!] ?? null);
    }
    let sum = 0;
    let hasValue = false;
    for (const sourceRowIndex of visualRows) {
      const datum = data[sourceRowIndex];
      const value = chartDatumNumericValue(datum);
      if (value === undefined) continue;
      sum = finiteAdd(sum, value);
      hasValue = true;
    }
    return hasValue ? sum : undefined;
  }

  private legendLabels(chart: RuntimeChart): ChartLegendItem[] {
    const generateLabels = this.controls.peer()?.defaults?.plugins?.legend?.labels?.generateLabels;
    let generated: readonly ChartLegendItem[] | undefined;
    if (generateLabels) {
      try {
        generated = projectChartLegendItems(generateLabels(chart as never));
      } catch {
        generated = undefined;
      }
    }
    const effective = this.model.effectiveData();
    const direction = canvasTextDirection(chart.legend, this.model.view.direction());
    const sourceIndexes = this.model.visualSeries ??
      effective.datasets.map((_dataset, index) => index);
    const fallbackDatasets = sourceIndexes.map((sourceIndex) => effective.datasets[sourceIndex]);
    const labels = generated ?? fallbackDatasets.map((dataset, index) => ({
      text: chartDatasetLabel(dataset) || String(index + 1),
      datasetIndex: index,
    }));
    return labels.filter(item => chartDatasetValue(effective.datasets[sourceIndexes[item.datasetIndex ?? 0]!], 'legend') !== false).map((item) => {
      const value = this.legendValue(item, chart, effective);
      // Missing values keep the generated legend item.
      if (value === undefined) return item;
      const visualDatasetIndex = this.model.callbackDatasetIndex(item, effective)!;
      const visualRowIndex = chartIndex(chartDatasetValue(item, 'index'));
      const formatted = this.text.formatValue(
        value,
        'legend',
        this.text.datumFormatterMetadata(visualDatasetIndex, visualRowIndex, effective),
      );
      return formatted === value || formatted === undefined
        ? item
        : {
            ...item,
            text: this.model.view.localize('chartValueLabel', undefined, {
              label: labelText(chartDatasetValue(item, 'text')),
              value: isolateCanvasText(String(formatted), direction),
            }),
          };
    });
  }

  private tooltipLabel(context: ChartTooltipContext, horizontal = false): string | undefined {
    const { model } = this;
    const band = this.#tooltipBandLabel(context);
    if (band !== undefined) return band;
    const parsed = projectChartDatum(chartDatasetValue(context, 'parsed'));
    const raw = projectChartDatum(chartDatasetValue(context, 'raw'));
    const parsedPoint = normalizedChartPoint(parsed);
    // Scalar data follows the value axis. Structured points use y, with a numeric fallback for partial or radial
    // shapes.
    let rawValue = (horizontal && !normalizedChartPoint(raw) ? parsedPoint?.x : parsedPoint?.y) ??
      parsed ?? raw;
    // Resolve identity once per hover item, only for rescaled slices or formatters that consume metadata.
    const scaledSlices = model.scaledSliceDatasets.size > 0;
    const effective =
      scaledSlices || this.host.formatter !== undefined || this.host.valueFormatter !== undefined || this.host.y2ValueFormatter !== undefined
        ? model.effectiveData()
        : undefined;
    const hit = effective === undefined ? undefined : model.callbackIndexes(context, effective);
    const indexes = scaledSlices ? hit : undefined;
    const scaled =
      indexes !== undefined &&
      effective !== undefined &&
      model.scaledSliceDatasets.has(indexes.datasetIndex);
    if (scaled) {
      const dataset = effective.datasets[model.visualSeries?.[indexes.datasetIndex] ?? indexes.datasetIndex];
      rawValue = chartDatasetValues(dataset!)[model.visualRows?.[indexes.index] ?? indexes.index];
    }
    let formatted = this.text.formatValue(
      rawValue,
      'tooltip',
      hit === undefined || effective === undefined
        ? {}
        : this.text.withSliceShare(this.text.datumFormatterMetadata(hit.datasetIndex, hit.index, effective), effective),
    );
    if ((!scaled && formatted === rawValue) || formatted === undefined) return undefined;
    if (scaled && typeof formatted === 'number') formatted = this.text.formatSummaryValue(formatted);
    const label = chartDatasetLabel(chartDatasetValue(context, 'dataset'));
    // Isolate values inside RTL lines so number-first text like 1.5 MiB/s keeps its order.
    return label
      ? canvasSentence(
          (value) => model.view.localize('chartValueLabel', undefined, { label, value }),
          String(formatted),
        )
      : String(formatted);
  }

  #tooltipBandLabel(context: ChartTooltipContext): string | undefined {
    if (!chartDatasetValue(chartDatasetValue(context, 'dataset'), CHART_BAND_LOWER_KEY)) return undefined;
    const effective = this.model.effectiveData();
    const hit = this.model.callbackIndexes(context, effective);
    if (!hit) return undefined;
    const datasetIndex = this.model.visualSeries?.[hit.datasetIndex] ?? hit.datasetIndex;
    const index = this.model.visualRows?.[hit.index] ?? hit.index;
    const dataset = effective.datasets[datasetIndex]!;
    const metadata = this.text.sourceDatumFormatterMetadata(datasetIndex, index, effective);
    const range = this.text.bandRangeText(dataset, index, chartDatumNumericValue(chartDatasetValues(dataset)[index]),
      (value, statistic) => {
        const formatted = this.text.formatValue(value, 'tooltip', { ...metadata, statistic });
        return typeof formatted === 'string' ? formatted : this.text.formatSummaryValue(value);
      });
    if (range === undefined) return undefined;
    const label = chartDatasetLabel(dataset);
    return label
      ? canvasSentence((value) => this.model.view.localize('chartValueLabel', undefined, { label, value }), range)
      : range;
  }

  #tooltipItemContext(
    context: ChartTooltipContext,
    horizontal: boolean,
    effective: EffectiveChartData,
  ): LyraChartFormatterContext | undefined {
    const parsed = projectChartDatum(chartDatasetValue(context, 'parsed'));
    const raw = projectChartDatum(chartDatasetValue(context, 'raw'));
    const parsedPoint = normalizedChartPoint(parsed);
    let rawValue = (horizontal && !normalizedChartPoint(raw) ? parsedPoint?.x : parsedPoint?.y) ??
      parsed ?? raw;
    const hit = this.model.callbackIndexes(context, effective);
    if (hit !== undefined && this.model.scaledSliceDatasets.has(hit.datasetIndex)) {
      const dataset =
        effective.datasets[this.model.visualSeries?.[hit.datasetIndex] ?? hit.datasetIndex];
      rawValue = chartDatasetValues(dataset!)[this.model.visualRows?.[hit.index] ?? hit.index];
    }
    const numeric = chartDatumNumericValue(rawValue);
    if (numeric === undefined) return undefined;
    const metadata =
      hit === undefined ? {} : this.text.withSliceShare(this.text.datumFormatterMetadata(hit.datasetIndex, hit.index, effective), effective);
    return { value: numeric, surface: 'tooltip', ...metadata };
  }

  // Omit absent callbacks to keep Chart.js defaults.
  #tooltipGroupText(
    items: readonly ChartTooltipContext[],
    horizontal: boolean,
    formatter: LyraChartTooltipGroupFormatter | undefined,
  ): string | undefined {
    if (!formatter) return undefined;
    const effective = this.model.effectiveData();
    const contexts = items
      .map((item) => this.#tooltipItemContext(item, horizontal, effective))
      .filter((context): context is LyraChartFormatterContext => context !== undefined);
    if (!contexts.length) return undefined;
    return callerFormatterText(formatter, contexts);
  }

  buildConfig(): RuntimeChartConfiguration {
    const { host, model, paint, controls } = this;
    paint.forcedColorPatterns = new Map();
    const theme = paint.themeColors();
    // config.type can switch between cartesian and radial axes.
    const effectiveType = model.type();
    let tooltipIndexAxis = model.effectiveIndexAxis();
    const palette = paint.seriesPalette();
    const chartStyle = paint.chartStyleOptions(palette);
    const rawData = model.hasExplicitConfigData();
    const rawDatasets = model.hasExplicitConfigDatasets();
    // Raw config.data.datasets disables the default pie and doughnut tooltip.
    const prepared = model.prepared;
    // Prepared data carries no bands.
    const wantsTooltipLabelCallback =
      !!(host.formatter || host.valueFormatter || host.y2ValueFormatter) ||
      (!prepared && !rawDatasets && host.datasets.some(series => series.type === 'band')) ||
      ((effectiveType === 'pie' || effectiveType === 'doughnut') && !rawDatasets);
    const labels = prepared ? model.effectiveData().labels : model.canonicalLabels();
    const inputSeries: readonly LyraChartSeries[] = prepared ? prepared.series.map(series => ({ label: series.label, data: series.values })) : host.datasets;
    let visualRows: readonly number[] | undefined;
    let visualSeries: readonly number[] | undefined;
    const sample = model.dataTableSample();
    const allMarks = model.drawsAllCategoryMarks(sample);
    visualRows = allMarks ? undefined : sample.window?.rows ?? (!prepared && sample.rowIndexes.length < sample.rowCount ? sample.rowIndexes : undefined);
    visualSeries = !allMarks && !prepared && sample.seriesIndexes.length < sample.seriesCount ? sample.seriesIndexes : undefined;
    model.visualRows = visualRows;
    model.visualSeries = visualSeries;
    const generated: RuntimeChartConfiguration = {
      type: effectiveType,
      data: {
        labels: !rawData && visualRows ? visualRows.map((index) => labels[index] ?? '') : [...labels],
        datasets: !rawDatasets && visualSeries
          ? visualSeries.map((sourceIndex) =>
              paint.seriesToDataset(
                inputSeries[sourceIndex]!,
                sourceIndex,
                palette,
                effectiveType,
                chartStyle,
                visualRows
              )
            )
          : inputSeries.map((s, i) =>
              paint.seriesToDataset(s, i, palette, effectiveType, chartStyle, rawDatasets ? undefined : visualRows)
            ),
      },
      // Register labels locally so they cannot draw on other charts.
      ...(host.plugins.length || controls.plugins().length || (paint.needsDataLabels && this.dataLabelsPlugin)
        ? {
            plugins: [
              ...host.plugins,
              ...controls.plugins(),
              ...(paint.needsDataLabels && this.dataLabelsPlugin ? [this.dataLabelsPlugin] : []),
            ],
          }
        : {}),
      options: {
        locale: model.view.locale(),
        responsive: true,
        maintainAspectRatio: false,
        ...(model.compactPlot && !['pie', 'doughnut', 'radar', 'polarArea'].includes(effectiveType)
          ? { layout: { padding: 0, autoPadding: false } } : {}),
        indexAxis: model.effectiveIndexAxis(),
        // CSS cannot stop canvas animation.
        animation: host.withoutAnimation || prefersReducedMotion(host) ? false : undefined,
        interaction: { intersect: false, mode: effectiveType === 'scatter' || effectiveType === 'bubble' ? 'nearest' : 'index', },
        onClick: (event: unknown, _elements: unknown, chart: RuntimeChart) => {
          if (prepared !== model.prepared) return;
          // New data that waits for its draw is not what the user clicked.
          if (!prepared && !model.spatialActive && model.drawnData && model.drawnData !== model.effectiveData()) return;
          this.interaction.handlePointClick(event, chart);
        },
        plugins: {
          ...(paint.needsAnnotations && this.annotationPlugin
            ? { annotation: { annotations: paint.annotationOptions(theme.tick) } }
            : {}),
          legend: {
            // A DOM legend supports wrapping long labels and keyboard toggling.
            display: false,
            position: controls.legendPosition(),
            labels: {
              color: theme.legend,
              ...(host.formatter || host.valueFormatter || host.y2ValueFormatter || inputSeries.some(series => series.legend === false)
                ? { generateLabels: (chart: RuntimeChart) => this.legendLabels(chart), }
                : {}),
            },
          },
          tooltip: {
            enabled: !host.withoutTooltip,
            backgroundColor: theme.tooltipBg,
            titleColor: theme.tooltipText,
            bodyColor: theme.tooltipText,
            footerColor: theme.tooltipText,
            ...(wantsTooltipLabelCallback || host.tooltipTitleFormatter || host.tooltipFooterFormatter || controls.hasDetails()
              ? {
                  callbacks: {
                    ...(controls.hasDetails()
                      ? {
                          afterLabel: (context: ChartTooltipContext) => {
                            const point = normalizedChartPoint(chartDatasetValue(context, 'raw'));
                            return point ? this.text.pointDetailText(point, 'tooltip') : undefined;
                          },
                        }
                      : {}),
                    ...(wantsTooltipLabelCallback
                      ? {
                          label: (context: ChartTooltipContext) =>
                            this.tooltipLabel(context, tooltipIndexAxis === 'y'),
                        }
                      : {}),
                    ...(host.tooltipTitleFormatter
                      ? {
                          title: (items: ChartTooltipContext[]) =>
                            this.#tooltipGroupText(items, tooltipIndexAxis === 'y', host.tooltipTitleFormatter),
                        }
                      : {}),
                    ...(host.tooltipFooterFormatter
                      ? {
                          footer: (items: ChartTooltipContext[]) =>
                            this.#tooltipGroupText(items, tooltipIndexAxis === 'y', host.tooltipFooterFormatter),
                        }
                      : {}),
                  },
                }
              : {}),
            // Chart.js has no per-dataset tooltip.enabled option.
            filter: (item: ChartTooltipContext) => {
              const effective = model.effectiveData();
              const datasetIndex = model.callbackDatasetIndex(item, effective);
              if (datasetIndex === undefined) return false;
              const sourceDatasetIndex =
                model.visualSeries?.[datasetIndex] ??
                datasetIndex;
              return chartDatasetBoolean(
                effective.datasets[sourceDatasetIndex],
                'noTooltip',
              ) !== true;
            },
          },
          zoom: host.zoomable && this.layout.supportsZoom
            ? {
                pan: { enabled: false },
                zoom: {
                  wheel: { enabled: true },
                  drag: { enabled: true },
                  pinch: { enabled: true },
                  mode: model.zoomMode,
                  onZoomComplete: (context?: { chart: RuntimeChart & { scales?: Partial<Record<'x' | 'y', { min: number; max: number; type: string }>> } }) => {
                    if (this.layout.suppressZoomComplete || (context && (context.chart !== host.chart || !host.isConnected ||
                        model.visualRows !== visualRows || model.dataTableSample() !== sample))) return;
                    const rangeAxis = model.zoomRangeAxis;
                    const x = context?.chart.scales?.[rangeAxis];
                    this.layout.zoomed = true;
                    if (!x || !Number.isFinite(x.min) || !Number.isFinite(x.max)) {
                      this.layout.notify({ zoomed: true });
                    } else if (x.type === 'category' && !prepared && tooltipIndexAxis === rangeAxis &&
                        (effectiveType === 'bar' || effectiveType === 'line') && sample.rowCount) {
                      const sources = visualRows;
                      const last = (sources?.length ?? sample.rowCount) - 1;
                      const at = (index: number) => {
                        const position = Math.max(0, Math.min(last, Math.round(index)));
                        return sources?.[position] ?? position;
                      };
                      const range = { startIndex: at(x.min), endIndex: at(x.max) };
                      const full = range.startIndex === 0 && range.endIndex === sample.rowCount - 1;
                      if (sources) this.layout.setCategoryWindow(full ? undefined : range);
                      this.layout.zoomed = !full || (model.zoomMode === 'xy' && !!context?.chart.getZoomedScaleBounds?.()['y']);
                      this.layout.notify({ zoomed: this.layout.zoomed, range });
                    } else {
                      this.layout.notify({ zoomed: true, ...(x.type === 'category' ? {} : { range: { min: x.min, max: x.max } }) });
                    }
                  },
                },
                limits: Object.fromEntries((['x', 'y'] as const).filter(axis => model.zoomMode.includes(axis)).map(axis => [axis,
                  sample.window && axis === model.zoomRangeAxis ? { min: 0, max: sample.window.rows.length - 1 } : { min: 'original', max: 'original' }])),
              }
            : undefined,
          datalabels: this.datalabelsOptions(theme, effectiveType),
        },
        onResize: (chart: RuntimeChart) => this.layout.updateChartArea(chart),
        scales: paint.buildScales(effectiveType, theme, chartStyle),
      },
    };

    if (prepared) {
      if (prepared.kind === 'series' && effectiveType === 'line') {
        generated.data.labels = [];
        generated.data.datasets.forEach((dataset, index) => {
          const samples = prepared.series[index]!.samples;
          const points = new Array<{ x: number; y: number | null; label?: string }>(samples.length);
          for (let row = 0; row < samples.length; row += 1) {
            const pt = samples[row];
            points[row] = pt ? { x: pt.x, y: pt.y, label: String(pt.sourceIndex) } : { x: samples[row + 1]?.x ?? 0, y: null };
          }
          dataset.data = points;
          Reflect.set(dataset, 'spanGaps', false);
          if (host.scaleType === 'linear' && !model.view.config()) {
            Reflect.set(dataset, 'parsing', false);
          }
        });
      } else {
        const effective = model.effectiveData();
        generated.data.labels = [...effective.labels];
        generated.data.datasets.forEach((dataset, index) => {
          const values = chartDatasetValues(effective.datasets[index]!);
          dataset.data = values.map((value, row) => value ?? { x: prepared.series[index]!.samples[row + 1]?.x ?? 0, y: null });
          if (prepared.kind === 'series') Reflect.set(dataset, 'spanGaps', false);
        });
      }
    }
    const effectiveConfig = model.view.config();
    if (!effectiveConfig) return generated;

    const merged = deepMerge(generated, effectiveConfig);
    if (generated.options['animation'] === false) merged.options['animation'] = false;
    if (rawData && (visualRows || visualSeries)) {
      const sourceDatasets = merged.data.datasets;
      const sourceLabels = merged.data.labels;
      merged.data = {
        ...merged.data,
        labels: visualRows ? visualRows.map(index => sourceLabels[index] ?? '') : sourceLabels,
        datasets: !rawDatasets ? sourceDatasets : (visualSeries ?? sourceDatasets.map((_dataset, index) => index)).map(index => {
          const dataset = sourceDatasets[index]!;
          const values = chartDatasetPeerValues(dataset);
          const sampled = { ...dataset, data: visualRows ? visualRows.map(row => values[row] ?? null) : [...values] };
          if (visualRows) {
            const controller = chartDatasetValue(dataset, 'type') ?? merged.type;
            const doughnut = controller === 'doughnut' || controller === 'pie';
            for (const key of [
              'backgroundColor', 'borderColor', 'borderWidth', 'hoverBackgroundColor', 'hoverBorderColor', 'hoverBorderWidth',
              'pointBackgroundColor', 'pointBorderColor', 'pointBorderWidth', 'pointHitRadius', 'pointRadius', 'pointRotation', 'pointStyle',
              'pointHoverBackgroundColor', 'pointHoverBorderColor', 'pointHoverBorderWidth', 'pointHoverRadius',
              'radius', 'hitRadius', 'rotation', 'hoverRadius', 'drawActiveElementsOnTop',
              'base', 'borderSkipped', 'borderRadius', 'hoverBorderRadius', 'inflateAmount',
              'selfJoin', 'borderAlign', 'borderDashOffset', 'borderJoinStyle', 'offset', 'circular', 'spacing',
              'hoverBorderDashOffset', 'hoverOffset', 'borderCapStyle', 'hoverBorderCapStyle', 'hoverBorderJoinStyle',
            ]) {
              if (doughnut && (key === 'spacing' || key.startsWith('borderDash') || key.startsWith('hoverBorderDash'))) continue;
              const source = chartDatasetValue(dataset, key);
              if (Array.isArray(source) && source.length) Reflect.set(sampled, key, visualRows.map(row => source[row % source.length]));
            }
          }
          return sampled;
        }),
      };
    }
    if (Array.isArray(effectiveConfig.data?.datasets)) {
      merged.data = { ...merged.data, datasets: resolveRawDatasetColors(merged.data.datasets,
        color => paint.canvasTokens.resolve(color, 'transparent')) };
    }
    tooltipIndexAxis = merged.options['indexAxis'] === 'y' ? 'y' : 'x';
    // Array replacement would drop required plugins.
    const requiredPlugins = [
      ...host.plugins,
      ...controls.plugins(),
      ...(paint.needsDataLabels && this.dataLabelsPlugin ? [this.dataLabelsPlugin] : []),
    ];
    const mergedPluginAdmission = admitChartArray(merged.plugins);
    const mergedPlugins = projectChartPlugins(merged.plugins, mergedPluginAdmission);
    if (mergedPluginAdmission || requiredPlugins.length) {
      merged.plugins = [
        ...mergedPlugins,
        ...requiredPlugins.filter((plugin) => !mergedPlugins.includes(plugin)),
      ];
    } else if (merged.plugins !== undefined) {
      // Reject non-array plugin overrides before iterating.
      merged.plugins = [];
    }
    return merged;
  }
}
