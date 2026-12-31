import { normalizeLabel } from '../../../internal/accessible-name.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterCell, callerFormatterText } from '../../../internal/caller-format.js';
import { chartBandLowerValues } from './chart-band.js';
import type { LyraChartDatasetConfiguration, LyraChartPoint } from './chart-types.js';
import { chartDatasetValues, chartDatumNumericValue } from './chart-dataset-values.js';
import type { ChartHost, LyraChartValueFormatterContext, LyraChartStatistic, LyraChartFormatterAxis, LyraChartFormatterMetadata } from './chart-host.js';
import { type ChartModel, type EffectiveChartData, normalizedChartPoint, labelText, chartDatasetAxis } from './chart-model.js';

/** Format original values consistently for labels, descriptions, exports and the data table. */
export class ChartText {
  constructor(
    private readonly host: ChartHost,
    private readonly model: ChartModel,
    readonly pointDetailText: (point: LyraChartPoint, surface: 'tooltip' | 'table' | 'spoken') => string | undefined,
  ) {}

  /** Formats one band row as a localized range, or `undefined` when the datum is not a band row. */
  bandRangeText(
    dataset: LyraChartDatasetConfiguration | undefined,
    index: number,
    upper: number | undefined,
    format: (value: number, statistic: LyraChartStatistic) => string,
  ): string | undefined {
    const lower = dataset === undefined ? undefined : chartBandLowerValues.get(dataset)?.[index];
    if (typeof lower !== 'number' || upper === undefined) return undefined;
    const range = this.model.view.localize('chartBandRange', undefined, { lower: format(lower, 'min'), upper: format(upper, 'max') });
    const point = normalizedChartPoint(chartDatasetValues(dataset!)[index]);
    return point ? this.model.view.localize('chartPointCoordinates', undefined, { x: format(point.x, 'x'), y: range }) : range;
  }

  #resolveValueFormatter(
    axis: LyraChartFormatterAxis | undefined,
    formatters: Pick<ChartHost, 'valueFormatter' | 'y2ValueFormatter'> = this.host,
  ) {
    return axis === 'y2' && formatters.y2ValueFormatter ? formatters.y2ValueFormatter : formatters.valueFormatter;
  }

  /** Point labels use the tooltip context of the legacy value formatter. */
  formatDataLabel(
    value: number,
    metadata: LyraChartFormatterMetadata = {},
  ): string {
    const valueFormatter = this.#resolveValueFormatter(metadata.axis);
    if (this.host.formatter || valueFormatter) {
      const formatted = callerFormatterText(this.host.formatter, { value, surface: 'visual', ...metadata }) ??
        callerFormatterText(valueFormatter, value, 'tooltip', metadata.axis);
      if (formatted != null) return String(formatted);
    }
    return formatChartValue(value, this.model.view.locale());
  }

  datumDisplayValue(
    value: unknown,
    context: LyraChartFormatterMetadata & {
      readonly surface: 'table' | 'spoken';
    } = {
      surface: 'spoken',
    },
  ): string {
    const { surface, ...metadata } = context;
    const format = (numeric: number, statistic?: LyraChartStatistic): string =>
      surface === 'table'
        ? this.formatTableValue(numeric, { ...metadata, statistic })
        : this.formatSpokenValue(numeric, { ...metadata, statistic });
    const numeric = chartDatumNumericValue(value);
    const range = metadata.datasetIndex === undefined || metadata.index === undefined
      ? undefined
      : this.bandRangeText(this.model.effectiveData().datasets[metadata.datasetIndex], metadata.index, numeric, format);
    if (range !== undefined) return range;
    const point = normalizedChartPoint(value);
    if (point) {
      const x = format(point.x, 'x');
      const y = format(point.y, 'y');
      const coordinates = point.r == null
        ? this.model.view.localize('chartPointCoordinates', undefined, { x, y })
        : this.model.view.localize('chartBubblePointCoordinates', undefined, {
            x,
            y,
            radius: format(point.r, 'r'),
          });
      const text = point.label !== undefined
        ? this.model.view.localize('chartLabeledPoint', undefined, { label: point.label, coordinates })
        : coordinates;
      const detail = this.pointDetailText(point, surface);
      return detail ? `${text}${this.model.view.localize('chartSummarySeparator')}${detail}` : text;
    }
    return numeric === undefined ? labelText(value) : format(numeric);
  }

  /** Known types have localized names. A custom controller name is caller data. */
  localizedChartType(): string {
    const { model } = this;
    // The slice generator requires literal localization keys.
    const type = model.type();
    switch (type) {
      case 'line': return model.view.localize('chartTypeLine');
      case 'bar': return model.view.localize('chartTypeBar');
      case 'scatter': return model.view.localize('chartTypeScatter');
      case 'pie': return model.view.localize('chartTypePie');
      case 'doughnut': return model.view.localize('chartTypeDoughnut');
      case 'radar': return model.view.localize('chartTypeRadar');
      case 'polarArea': return model.view.localize('chartTypePolarArea');
      case 'bubble': return model.view.localize('chartTypeBubble');
      default: return String(type);
    }
  }

  /**
   * The tick/tooltip/legend/table value path. `metadata` is spread onto the unified formatter's
   * context exactly as the table/export/spoken helpers already do theirs; the legacy positional
   * `valueFormatter` has no place to carry it and is called unchanged.
   */
  formatValue(
    value: unknown,
    context: LyraChartValueFormatterContext,
    metadata: LyraChartFormatterMetadata = {},
  ): unknown {
    const numeric = chartDatumNumericValue(value);
    if (numeric === undefined) return value;
    // Preserve numbers. If coercion fails, try the next formatter.
    return (
      callerFormatterCell(this.host.formatter, { value: numeric, surface: context, ...metadata }) ??
      callerFormatterCell(this.#resolveValueFormatter(metadata.axis), numeric, context, metadata.axis) ??
      value
    );
  }

  /**
   * The scale `dataset`'s values are plotted against, for the formatter context's `axis` field.
   * A point dataset's `x`/`r` components are told apart by `statistic`, not by this -- `axis`
   * names the scale the dataset's primary value sits on.
   */
  datasetValueAxis(
    dataset: LyraChartDatasetConfiguration | undefined,
  ): LyraChartFormatterAxis | undefined {
    const type = this.model.type();
    if (type === 'pie' || type === 'doughnut') return undefined;
    if (type === 'radar' || type === 'polarArea') return 'r';
    if ((type === 'bar' || type === 'line') && this.model.effectiveIndexAxis() === 'y') return 'x';
    return dataset === undefined ? undefined : chartDatasetAxis(dataset);
  }

  /**
   * Formatter metadata for one datum, in SOURCE index space -- the same space the data table,
   * CSV export and `lr-datum-activate` already report, so a formatter's `datasetIndex`/`index` mean
   * one thing across every surface even while sampling has renumbered what Chart.js sees.
   */
  datumFormatterMetadata(
    visualDatasetIndex: number,
    visualRowIndex?: number,
    effective = this.model.effectiveData(),
  ): LyraChartFormatterMetadata {
    return this.sourceDatumFormatterMetadata(
      this.model.visualSeries?.[visualDatasetIndex] ?? visualDatasetIndex,
      visualRowIndex === undefined
        ? undefined
        : this.model.visualRows?.[visualRowIndex] ?? visualRowIndex,
      effective,
    );
  }

  readonly #radialShares = new WeakMap<readonly number[], WeakMap<LyraChartDatasetConfiguration, Map<number, number>>>();

  withSliceShare(metadata: LyraChartFormatterMetadata, effective: EffectiveChartData): LyraChartFormatterMetadata {
    const { datasetIndex, index } = metadata;
    if (datasetIndex === undefined || index === undefined || !this.model.isSliceChart()) return metadata;
    const dataset = effective.datasets[datasetIndex]!;
    const { rowIndexes } = this.model.dataTableSample(effective);
    let series = this.#radialShares.get(rowIndexes);
    if (!series) {
      series = new WeakMap();
      this.#radialShares.set(rowIndexes, series);
    }
    let shares = series.get(dataset);
    if (!shares) {
      shares = new Map();
      const values = chartDatasetValues(dataset);
      let maximum = 0;
      for (const row of rowIndexes) {
        const numeric = chartDatumNumericValue(values[row]);
        if (numeric === undefined) continue;
        const magnitude = Math.abs(numeric);
        shares.set(row, magnitude);
        maximum = Math.max(maximum, magnitude);
      }
      if (maximum) {
        let total = 0;
        for (const magnitude of shares.values()) total += magnitude / maximum;
        for (const [row, magnitude] of shares) shares.set(row, (magnitude / maximum) / total);
      }
      series.set(dataset, shares);
    }
    const percentage = shares.get(index);
    return percentage === undefined ? metadata : { ...metadata, percentage };
  }

  /**
   * Source indexes already identify the original series. Mapping them through the visual sample again
   * would select the wrong series.
   */
  sourceDatumFormatterMetadata(
    datasetIndex: number,
    index?: number,
    effective = this.model.effectiveData(),
  ): LyraChartFormatterMetadata {
    // Each caller validates the index against this snapshot.
    const dataset = effective.datasets[datasetIndex]!;
    const point =
      index === undefined
        ? null
        : normalizedChartPoint(chartDatasetValues(dataset)[index]);
    const label =
      index === undefined
        ? undefined
        : point?.label ?? (labelText(effective.labels[index]) || undefined);
    const axis = this.datasetValueAxis(dataset);
    return {
      datasetIndex,
      ...(index === undefined ? {} : { index }),
      ...(label === undefined ? {} : { label }),
      seriesLabel: this.model.datasetLabel(dataset, datasetIndex),
      ...(axis === undefined ? {} : { axis }),
    };
  }

  /**
   * A stack total belongs to its axis and category. Omit series metadata because several datasets can
   * contribute.
   */
  stackTotalMetadata(metadata: LyraChartFormatterMetadata): LyraChartFormatterMetadata {
    return {
      ...(metadata.index === undefined ? {} : { index: metadata.index }),
      ...(metadata.label === undefined ? {} : { label: metadata.label }),
      ...(metadata.axis === undefined ? {} : { axis: metadata.axis }),
      statistic: 'total',
    };
  }

  readonly #seriesSummaryMemo = new WeakMap<LyraChartDatasetConfiguration, ReturnType<ChartText['summarizeSeriesValues']>>();

  summarizeSeries(dataset: LyraChartDatasetConfiguration) {
    if (this.#seriesSummaryMemo.has(dataset)) return this.#seriesSummaryMemo.get(dataset);
    const value = this.summarizeSeriesValues(dataset);
    this.#seriesSummaryMemo.set(dataset, value);
    return value;
  }

  // Avoid a second unbounded values array.
  private summarizeSeriesValues(
    dataset: LyraChartDatasetConfiguration,
  ):
    | {
        count: number;
        first: number;
        last: number;
        min: number;
        minIndex: number;
        max: number;
        maxIndex: number;
      }
    | undefined {
    let count = 0;
    let first = 0;
    let last = 0;
    let min = 0;
    let minIndex = 0;
    let max = 0;
    let maxIndex = 0;
    // A band's range reaches down to its lower bounds; its trend follows the upper edge.
    const lower = chartBandLowerValues.get(dataset);
    const values = chartDatasetValues(dataset);
    for (let index = 0; index < values.length; index += 1) {
      const value = chartDatumNumericValue(values[index]);
      if (value === undefined) continue;
      const floor = lower?.[index] ?? value;
      if (count === 0) {
        first = value;
        min = floor;
        minIndex = index;
        max = value;
        maxIndex = index;
      }
      last = value;
      if (floor < min) {
        min = floor;
        minIndex = index;
      }
      if (value > max) {
        max = value;
        maxIndex = index;
      }
      count++;
    }
    return count ? { count, first, last, min, minIndex, max, maxIndex } : undefined;
  }

  formatSummaryValue(value: number): string {
    return formatChartValue(value, this.model.view.locale());
  }

  formatTableValue(
    value: number,
    metadata: LyraChartFormatterMetadata = {},
  ): string {
    return (
      callerFormatterText(this.host.formatter, { value, surface: 'table', ...metadata }) ??
      callerFormatterText(this.#resolveValueFormatter(metadata.axis), value, 'table', metadata.axis) ??
      this.formatSummaryValue(value)
    );
  }

  /** CSV keeps raw numbers when no formatter supplies a replacement. */
  formatExportValue(
    value: number,
    metadata: LyraChartFormatterMetadata = {},
    formatters: Pick<ChartHost, 'formatter' | 'valueFormatter' | 'y2ValueFormatter'> = this.host,
  ): string | number | undefined {
    return callerFormatterCell(formatters.formatter, { value, surface: 'export', ...metadata }) ??
      callerFormatterCell(this.#resolveValueFormatter(metadata.axis, formatters), value, 'table', metadata.axis);
  }

  /** The `'spoken'` surface, for the live announcement a keyboard user hears. Falls back to the
   *  legacy `valueFormatter` (mapped to its `'table'` context, matching `formatTableValue()`/
   *  `formatExportValue()`), then the locale number format. */
  formatSpokenValue(
    value: number,
    metadata: LyraChartFormatterMetadata = {},
  ): string {
    return (
      callerFormatterText(this.host.formatter, { value, surface: 'spoken', ...metadata }) ??
      callerFormatterText(this.#resolveValueFormatter(metadata.axis), value, 'table', metadata.axis) ??
      this.formatSummaryValue(value)
    );
  }

  tableStackAxes(): ('y' | 'y2')[] {
    const type = this.model.type();
    if (!this.host.stackTotals || (type !== 'bar' && type !== 'line')) return [];
    const present = new Set<'y' | 'y2'>();
    for (const dataset of this.model.effectiveData().datasets) {
      const axis = chartDatasetAxis(dataset);
      if (this.model.view.stacked(axis) && !chartBandLowerValues.has(dataset)) present.add(axis);
    }
    return (['y', 'y2'] as const).filter((axis) => present.has(axis));
  }

  tableStackTotalLabel(axis: 'y' | 'y2', axisCount: number): string {
    if (axisCount === 1) return this.model.view.localize('chartTotal');
    const axisLabel = axis === 'y2'
      ? this.host.y2Label ?? this.model.view.localize('chartSecondaryAxis')
      : this.host.yLabel ?? this.model.view.localize('chartPrimaryAxis');
    // An empty axis title keeps the plain total heading.
    if (axisLabel === '') return this.model.view.localize('chartTotal');
    return this.model.view.localize('chartAxisTotal', undefined, { axis: axisLabel });
  }

  accessibleName(fallback: string): string {
    const host = this.host.getAttribute('aria-label');
    return host === '' ? '' : normalizeLabel(host) ?? (this.host.label === '' ? '' : normalizeLabel(this.host.label) ?? fallback);
  }
}
