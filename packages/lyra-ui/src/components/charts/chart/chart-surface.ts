import { admitChartArray, chartRecordValue } from './chart-input-projection.js';
import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { finiteAdd } from '../../../internal/numbers.js';
import { chartBandLowerValues, chartBandSwatchOpacity } from './chart-band.js';
import { hasSlottedChartDataTable } from './chart-data-table.js';
import { SR_ONLY_SAMPLED_ROW_CAP, subsampleRowIndexes } from './chart-table-sampling.js';
import { forcedColorEncoding, forcedColorsActive, type ForcedColorEncodingName } from './chart-forced-colors.js';
import { normalizeHiddenDatasets } from './chart-legend-visibility.js';
import { type IsolatableMessage, isolatedMessage, type ChartTextDirection, isolateHtml } from './chart-bidi.js';
import type { LyraChartDatasetConfiguration, LyraChartPoint } from './chart-types.js';
import { chartDatasetValues, chartDatumNumericValue, chartDatasetValue } from './chart-dataset-values.js';
import type { formatPreparedSeriesSummary } from './chart-prepared-data.js';
import type { ChartHost, LyraChartFormatterMetadata } from './chart-host.js';
import { type ChartModel, type ChartDatum, type EffectiveChartData, normalizedChartPoint, labelText, chartDatasetBoolean, chartDatasetAxis } from './chart-model.js';
import type { ChartText } from './chart-text.js';
import type { ChartPaint } from './chart-paint.js';
import type { ChartSpatialPlot } from './chart-spatial-plot.js';
import type { ChartInteraction } from './chart-interaction.js';

/** One legend button's source dataset, label and summed value with the scale its share needs. */
interface LegendEntry {
  index: number;
  datasetIndex: number;
  dataset: EffectiveChartData['datasets'][number];
  label: string;
  value: number | undefined;
  valueScale: number;
  scaledValue: number;
}

/** Build the accessible description, tabular alternative and interactive legend. */
export class ChartSurface {
  constructor(
    private readonly host: ChartHost,
    private readonly model: ChartModel,
    private readonly text: ChartText,
    private readonly paint: ChartPaint,
    private readonly interaction: ChartInteraction,
    private readonly spatialPlot: () => ChartSpatialPlot | undefined,
    private readonly controls: {
      visible(): boolean;
      unavailable(): boolean;
      legend(): boolean;
      preparedPending(): boolean;
      legendPosition(): 'top' | 'right' | 'bottom' | 'left';
      toggleDataset(index: number): void;
      toggleDatum(index: number): void;
      summary(): string | undefined;
      dependencies(): readonly unknown[];
      formatPreparedSummary?: () => typeof formatPreparedSeriesSummary | undefined;
    },
  ) {}

  descriptionMemo?: { keys: readonly unknown[]; value: string };
  /** Legend entries and their total, rebuilt only when an input that reaches them changes. */
  legendMemo?: { keys: readonly unknown[]; entries: LegendEntry[]; maximum: number; total: number };

  chartDescription(): string {
    const { host, model } = this;
    if (host.description) return host.description;
    const effective = model.effectiveData();
    const keys = [effective, model.dataTableSample(effective), model.view.locale(), host.strings,
      model.type(), model.effectiveIndexAxis(), model.view.direction(), host.formatter, host.valueFormatter, host.y2ValueFormatter,
      host.annotations, this.hasCustomDataTable(), ...this.controls.dependencies()];
    if (
      this.descriptionMemo?.keys.length === keys.length &&
      this.descriptionMemo.keys.every((key, index) => Object.is(key, keys[index]))
    ) {
      return this.descriptionMemo.value;
    }
    const value = this.#buildChartDescription(effective);
    this.descriptionMemo = { keys, value };
    return value;
  }

  #buildChartDescription(effective: EffectiveChartData): string {
    const { text } = this;
    if (this.model.spatialActive) return this.spatialPlot()?.spatialDescription() ?? '';
    if (this.model.prepared) {
      const specialized = this.controls.summary();
      if (specialized !== undefined) return specialized;
      const formatSummary = this.controls.formatPreparedSummary?.();
      if (!formatSummary) return '';
      return formatSummary({
        model: this.model.prepared,
        baseModel: this.model.baseModel,
        localize: this.model.view.localize,
        formatCount: (value) => text.formatSummaryValue(value),
        formatExtreme: (value, context) => text.formatSpokenValue(value, context),
      });
    }
    const sample = this.model.dataTableSample(effective);
    const detailRows = this.hasCustomDataTable()
      ? undefined
      : subsampleRowIndexes(sample.semanticRows, SR_ONLY_SAMPLED_ROW_CAP);
    const summaries = sample.semanticSeries.map((index) => {
      const dataset = effective.datasets[index]!;
      const seriesLabel = this.model.datasetLabel(dataset, index);
      const values = text.summarizeSeries(dataset);
      if (!values) return this.model.view.localize('chartSeriesNoData', undefined, { label: seriesLabel, });
      const trend =
        values.last > values.first
          ? this.model.view.localize('chartTrendIncreasing')
          : values.last < values.first
            ? this.model.view.localize('chartTrendDecreasing')
            : this.model.view.localize('chartTrendFlat');
      const rawValues = chartDatasetValues(dataset);
      const datumLabelAt = (rowIndex: number): string | undefined => {
        const datum = rawValues[rowIndex];
        return normalizedChartPoint(datum)?.label ??
          (labelText(effective.labels[rowIndex]) || undefined);
      };
      const summary = this.model.view.localize('chartSummary', undefined, {
        label: seriesLabel,
        count: text.formatSummaryValue(values.count),
        min: text.formatSpokenValue(values.min, {
          datasetIndex: index,
          index: values.minIndex,
          label: datumLabelAt(values.minIndex),
          seriesLabel,
          statistic: 'min',
        }),
        max: text.formatSpokenValue(values.max, {
          datasetIndex: index,
          index: values.maxIndex,
          label: datumLabelAt(values.maxIndex),
          seriesLabel,
          statistic: 'max',
        }),
        trend,
      });
      const pointDetails: string[] = [];
      if (detailRows) {
        for (let i = 0; i < detailRows.length; i += 1) {
          const rowIndex = detailRows[i]!;
          const point = rawValues[rowIndex];
          if (normalizedChartPoint(point)) {
            pointDetails.push(
              text.datumDisplayValue(point, {
                surface: 'spoken',
                datasetIndex: index,
                index: rowIndex,
                label: datumLabelAt(rowIndex),
                seriesLabel,
              }),
            );
          }
        }
      }
      return pointDetails.length
        ? [summary, ...pointDetails].join(this.model.view.localize('chartSummarySeparator'))
        : summary;
    });
    const base = summaries.length
      ? this.model.view.localize('chartSummaryWithData', undefined, {
          type: text.localizedChartType(),
          // Sentence separators vary by locale.
          summaries: summaries.join(this.model.view.localize('chartSummarySeparator')),
        })
      : this.model.view.localize('chartSummaryEmpty', undefined, { type: text.localizedChartType(), });
    const annotationLabels = this.paint.normalizedAnnotations()
      .map((entry) => entry.label?.trim())
      .filter((label): label is string => Boolean(label));
    return annotationLabels.length
      ? [base, ...annotationLabels].join(this.model.view.localize('chartSummarySeparator'))
      : base;
  }

  dataTruncationMessage(): string {
    const { model } = this;
    if (model.prepared) return this.host.zoomable && model.prepared.kind === 'series' && !Object.getOwnPropertyDescriptor(model.prepared.source, 'queryRange') ? model.view.localize('chartPreparedSummaryZoom') : '';
    if (!model.generatedDataIsSampled()) return '';
    const sample = model.dataTableSample();
    if (model.drawsAllCategoryMarks(sample)) {
      if (this.hasCustomDataTable()) return '';
      return model.view.localize('liteChartCustomMarkSummary', undefined, {
        content: model.view.localize('chartData'),
        index: this.text.formatSummaryValue(sample.rowIndexes.length * sample.seriesIndexes.length),
        total: this.text.formatSummaryValue(sample.rowCount * sample.seriesCount),
      });
    }
    return this.hasCustomDataTable() ? model.view.localize('chartPlotSampled') : model.view.localize('chartDataSampled');
  }

  renderDataTable(): TemplateResult {
    const { model } = this;
    if (model.spatialActive) return this.spatialPlot()?.renderSpatialTable() ?? html``;
    const effective = model.effectiveData();
    const direction: ChartTextDirection = model.view.direction() === 'rtl' ? 'rtl' : 'ltr';
    const sample = model.dataTableSample(effective);
    const stackAxes = this.text.tableStackAxes();
    return html`
      <table class=${this.controls.visible() ? nothing : 'sr-only'}>
        <caption>${this.text.accessibleName(model.view.localize('chartData'))}</caption>
        <thead>
          <tr>
            <th scope="col">${model.view.localize('chartCategory')}</th>
            ${sample.semanticSeries.map((index) => {
              const dataset = effective.datasets[index]!;
              return html`<th scope="col">${isolateHtml(model.datasetLabel(dataset, index), direction)}</th>`;
            })}
            ${stackAxes.map(
              (axis) =>
                html`<th scope="col">${this.text.tableStackTotalLabel(axis, stackAxes.length)}</th>`
            )}
          </tr>
        </thead>
        <tbody @click=${this.#onDataTableClick}>
          ${this.renderDataTableRows()}
        </tbody>
      </table>
    `;
  }

  dataTableRows?: TemplateResult[];
  deferredTableRows?: TemplateResult[];
  cancelDeferredTable?: () => void;
  #renderedTableDatums: ChartDatum[] = [];

  readonly #onDataTableClick = (event: MouseEvent): void => {
    const raw = event.target;
    if (!raw || typeof (raw as Node).nodeType !== 'number' || (raw as Node).nodeType !== 1) return;
    const button = (raw as Element).closest('[part="data-table-button"]');
    const cellAttr = button?.getAttribute('data-cell');
    if (cellAttr == null) return;
    const detail = this.#renderedTableDatums[Number(cellAttr)];
    if (detail) this.interaction.activateDatum(detail);
  };

  streamingTableUpdate = false;

  clearDeferredTable(): void {
    this.cancelDeferredTable?.();
    this.cancelDeferredTable = undefined;
    this.deferredTableRows = undefined;
  }

  /** Coalesce streamed hidden-table formatting until the browser has an idle opportunity. */
  deferStreamedTable(): void {
    if (this.controls.visible() || this.controls.unavailable()) { this.clearDeferredTable(); return; }
    const view = this.paint.ownerWindow as (Window & {
      requestIdleCallback?: (callback: () => void, options: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    }) | undefined;
    if (!this.host.isConnected || !view || this.controls.visible() || this.cancelDeferredTable || !this.dataTableRows) return;
    this.deferredTableRows = this.dataTableRows;
    const rows = this.deferredTableRows;
    const refresh = () => {
      if (this.deferredTableRows !== rows) return;
      this.cancelDeferredTable = undefined;
      this.deferredTableRows = undefined;
      this.dataTableRows = undefined;
      if (this.host.isConnected) this.host.requestUpdate('dataTableIdleRefresh', null);
    };
    if (view.requestIdleCallback && view.cancelIdleCallback) {
      const handle = view.requestIdleCallback(refresh, { timeout: 250 });
      this.cancelDeferredTable = () => view.cancelIdleCallback?.(handle);
    } else {
      const handle = view.setTimeout(refresh, 0);
      this.cancelDeferredTable = () => view.clearTimeout(handle);
    }
  }

  private renderDataTableRows(): TemplateResult[] {
    const { model, text } = this;
    if (!this.controls.visible() && !this.controls.unavailable() && this.deferredTableRows) return this.deferredTableRows;
    if (this.dataTableRows) return this.dataTableRows;
    const effective = model.effectiveData();
    const direction: ChartTextDirection = model.view.direction() === 'rtl' ? 'rtl' : 'ltr';
    const sample = model.dataTableSample(effective);
    const renderedRows = !this.controls.visible() && !this.controls.unavailable()
      ? subsampleRowIndexes(sample.semanticRows, SR_ONLY_SAMPLED_ROW_CAP)
      : sample.semanticRows;
    const valuesBySeries = new Map(sample.semanticSeries.map((index) =>
      [index, chartDatasetValues(effective.datasets[index]!)] as const,
    ));
    const stackAxes = text.tableStackAxes();
    const stackTotals = new Map(stackAxes.map((axis) => [axis, model.computeStackTotals(axis)]));
    // Resolve the total's scale from a stack member. Horizontal plots use x for values.
    const stackValueAxes = new Map(stackAxes.map((axis) => [
      axis,
      text.datasetValueAxis(
        effective.datasets.find((dataset) => chartDatasetAxis(dataset) === axis),
      ),
    ]));
    const tableDatums: ChartDatum[] = [];
    this.#renderedTableDatums = tableDatums;
    const visible = this.controls.visible();
    return this.dataTableRows = renderedRows.map(
      (index) => html`<tr><th scope="row">${isolateHtml(labelText(effective.labels[index]) ||
        sample.semanticSeries
          .map((datasetIndex) =>
            normalizedChartPoint(valuesBySeries.get(datasetIndex)![index]),
          )
          .find((point): point is LyraChartPoint => point !== null)?.label ||
        model.view.localize('chartPointLabel', undefined, {
          n: text.formatSummaryValue(index + 1),
        }), direction)}</th>${sample.semanticSeries.map((datasetIndex) => {
        const dataset = effective.datasets[datasetIndex]!;
        const datum = valuesBySeries.get(datasetIndex)![index];
        const point = normalizedChartPoint(datum);
        const value = point?.y ?? chartDatumNumericValue(datum);
        if (value === undefined) {
          return html`<td>${model.view.localize('noData')}</td>`;
        }
        const detail: ChartDatum = {
          datasetIndex,
          index,
          label: point?.label ?? (labelText(effective.labels[index]) || undefined),
          value: datum,
        };
        const cellId = tableDatums.push(detail) - 1;
        const axis = text.datasetValueAxis(dataset);
        const identity: LyraChartFormatterMetadata = {
          datasetIndex,
          index,
          label: detail.label,
          seriesLabel: model.datasetLabel(dataset, datasetIndex),
          ...(axis === undefined ? {} : { axis }),
        };
        const metadata = this.host.formatter ? text.withSliceShare(identity, effective) : identity;
        return html`<td><button part="data-table-button" type="button" tabindex=${visible ? '0' : '-1'} data-cell=${cellId}>${isolateHtml(text.bandRangeText(dataset, index, value,
            (number, statistic) => text.formatTableValue(number, { ...metadata, statistic })) ??
          (point
          ? text.datumDisplayValue(datum, {
              surface: 'table',
              ...metadata,
            })
          : text.formatTableValue(value, metadata)), direction)}</button></td>`;
      })}${stackAxes.map((axis) => {
        const total = stackTotals.get(axis)?.[index];
        return html`<td>${isolateHtml(total == null
          ? model.view.localize('noData')
          : text.formatTableValue(total, text.stackTotalMetadata({
              index,
              label: labelText(effective.labels[index]) || undefined,
              axis: stackValueAxes.get(axis),
            })), direction)}</td>`;
      })}</tr>`
    );
  }

  hasCustomDataTable(): boolean {
    return hasSlottedChartDataTable(this.host);
  }

  #legendMessage(
    label: string,
    value: number | undefined,
    percentage: number,
    metadata: LyraChartFormatterMetadata = {},
  ): string | IsolatableMessage {
    if (this.host.legendDisplay === 'label' || value === undefined) return label;
    // Expose the computed share to formatters in every legend mode.
    const enriched: LyraChartFormatterMetadata = { ...metadata, percentage };
    if (this.host.legendDisplay === 'value-percentage') {
      const formatted = this.text.formatValue(value, 'legend', enriched);
      const percentageText =
        getNumberFormat(this.model.view.locale(), { style: 'percent', maximumFractionDigits: 1 }).format(percentage);
      // A defined value guarantees a formatting fallback.
      return {
        format: (values) => this.model.view.localize('chartValuePercentageLabel', undefined, values),
        values: {
          label,
          value: typeof formatted === 'number' ? this.text.formatSummaryValue(formatted) : String(formatted),
          percentage: percentageText,
        },
        isolated: ['label', 'value', 'percentage'],
      };
    }
    const explicit = this.host.legendDisplay === 'value' || this.host.legendDisplay === 'percentage';
    const formatted = this.host.legendDisplay === 'percentage'
      ? getNumberFormat(this.model.view.locale(), { style: 'percent', maximumFractionDigits: 1 }).format(percentage)
      : this.text.formatValue(value, 'legend', enriched);
    return (!explicit && formatted === value) || formatted === undefined
      ? label
      : {
          format: (values) => this.model.view.localize('chartValueLabel', undefined, values),
          values: {
            label,
            value: typeof formatted === 'number' ? this.text.formatSummaryValue(formatted) : String(formatted),
          },
          isolated: ['label', 'value'],
        };
  }

  // Isolate number-first text without inserting control characters.
  private legendTextContent(
    label: string,
    value: number | undefined,
    percentage: number,
    metadata: LyraChartFormatterMetadata = {},
  ): string | TemplateResult {
    const message = this.#legendMessage(label, value, percentage, metadata);
    return typeof message === 'string'
      ? message
      : isolatedMessage(message.format, message.values, message.isolated);
  }

  private legendColor(
    dataset: LyraChartDatasetConfiguration,
    datasetIndex: number,
    palette: string[] = this.paint.seriesPalette(),
    datumIndex?: number,
    colorCache: Map<string, Map<string, string>> = new Map(),
  ): string {
    const fallback = palette[(datumIndex ?? datasetIndex) % palette.length] ?? 'transparent';
    const rawCandidate =
      chartDatasetValue(dataset, 'backgroundColor') ??
      chartDatasetValue(dataset, 'borderColor') ??
      chartDatasetValue(dataset, 'color');
    const array = admitChartArray(rawCandidate);
    const first = array?.length
      ? chartRecordValue(array.source, String((datumIndex ?? 0) % array.length)) : undefined;
    // An unsafe entry leaves the array itself, which fails the string check.
    const candidate =
      typeof first === 'object' ? first.value ?? rawCandidate : rawCandidate;
    if (typeof candidate !== 'string') return fallback;
    let cached = colorCache.get(candidate);
    if (!cached) {
      cached = new Map();
      colorCache.set(candidate, cached);
    }
    const resolved = cached.get(fallback) ?? this.paint.canvasTokens.resolve(candidate, fallback);
    cached.set(fallback, resolved);
    return resolved;
  }

  renderLegend(): TemplateResult | typeof nothing {
    const { host, model } = this;
    if (!this.controls.legend()) return nothing;
    const effective = model.effectiveData();
    if (!effective.datasets.length) return nothing;
    const sample = model.dataTableSample(effective);
    // Only slice charts support per-datum legends.
    const datumMode = host.legendMode !== 'dataset' && model.isSliceChart();
    if (!sample.semanticSeries.length ||
      (datumMode && (!sample.semanticRows.length || chartDatasetValue(effective.datasets[0], 'legend') === false))) return nothing;
    const keyField = datumMode ? 'datumKeys' : 'datasetKeys';
    const renderedKeys = host[keyField];
    const renderedPrepared = model.preparedActive ? model.preparedGeneration : undefined;
    const renderedSeries = model.view.rawDatasets();
    const seriesPalette = this.paint.seriesPalette();
    // The plot paints spatial series and raw configuration datasets without the public color properties.
    const themed = datumMode || (!model.spatialActive && !model.hasExplicitConfigDatasets());
    const fills = themed ? this.paint.seriesHookColors('--fill-color', seriesPalette) : seriesPalette;
    let borders: string[] | undefined;
    const paletteOf = (dataset: LyraChartDatasetConfiguration, band: boolean): string[] => {
      const type = chartDatasetValue(dataset, 'type') ?? model.type();
      return themed && !datumMode && !band && (type === 'line' || type === 'radar')
        ? borders ??= this.paint.seriesHookColors('--border-color', seriesPalette)
        : fills;
    };
    const forcedColors = forcedColorsActive(this.paint.ownerWindow);
    const hiddenDatums = new Set(model.hiddenDatumIndexes(sample.rowCount));
    const needValues = !model.spatialActive && host.legendDisplay !== 'label' &&
      (host.legendDisplay === 'value' || host.legendDisplay === 'percentage' ||
        host.legendDisplay === 'value-percentage' || host.formatter || host.valueFormatter || host.y2ValueFormatter);
    // Reuse projections and color probes within one render to avoid stale data or theme values.
    const colorCache = new Map<string, Map<string, string>>();
    const keys = [effective, sample, datumMode, needValues, host.strings, model.view.locale(), host.formatter, host.valueFormatter, host.y2ValueFormatter];
    const memo = this.legendMemo?.keys.every((key, index) => key === keys[index]) ? this.legendMemo : undefined;
    // A datum legend reuses the first series. A dataset legend visits each series once.
    const datumSource = !memo && needValues && datumMode ? chartDatasetValues(effective.datasets[0]) : undefined;
    const entries: LegendEntry[] = memo?.entries ?? (datumMode ? sample.semanticRows : sample.semanticSeries).map((index) => {
      const datasetIndex = datumMode ? 0 : index;
      const dataset = effective.datasets[datasetIndex]!;
      let value: number | undefined;
      let valueScale = 0;
      let scaledValue = 0;
      if (needValues) {
        const source = datumSource ?? chartDatasetValues(dataset);
        for (const row of datumMode ? [index] : sample.semanticRows) {
          const number = chartDatumNumericValue(source[row]);
          if (number !== undefined) {
            value = finiteAdd(value ?? 0, number);
            const nextScale = Math.max(valueScale, Math.abs(number));
            if (nextScale) scaledValue = scaledValue * (valueScale / nextScale) + number / nextScale;
            valueScale = nextScale;
          }
        }
      }
      const label = datumMode
        ? labelText(effective.labels[index]) || model.view.localize('chartPointLabel', undefined, { n: this.text.formatSummaryValue(index + 1) })
        : model.datasetLabel(dataset, datasetIndex);
      return { index, datasetIndex, dataset, label, value, valueScale, scaledValue };
    });
    // Preserve scale so sums above Number.MAX_VALUE remain distinguishable.
    const maximum = memo?.maximum ?? entries.reduce((largest, entry) => Math.max(largest, entry.valueScale), 0);
    let total = memo?.total ?? 0;
    if (!memo) {
      total = maximum ? entries.reduce((sum, entry) => sum + Math.abs(entry.scaledValue) * (entry.valueScale / maximum), 0) : 0;
      this.legendMemo = { keys, entries, maximum, total };
    }
    const controlledHidden = normalizeHiddenDatasets(
      model.view.hidden(),
      effective.datasets.length
    );
    const controlledHiddenSet = controlledHidden === undefined
      ? undefined
      : new Set(controlledHidden);
    return html`
      <div
        part="legend"
        role="group"
        data-position=${this.controls.legendPosition()}
        aria-label=${model.view.localize('chartLegend')}
      >
        ${entries.map(({ index, datasetIndex, dataset, label, value, valueScale, scaledValue }) => {
          // Legend actions write hiddenDatasets. Otherwise the data configuration owns visibility.
          const visible =
            datumMode ? !hiddenDatums.has(index) : controlledHiddenSet === undefined
              ? chartDatasetBoolean(dataset, 'hidden') !== true
              : !controlledHiddenSet.has(index);
          const encoding: ForcedColorEncodingName | undefined =
            forcedColors
              ? forcedColorEncoding(index).name
              : undefined;
          const band = !datumMode && chartBandLowerValues.has(dataset);
          const swatchColor = this.legendColor(
            dataset,
            datasetIndex,
            paletteOf(dataset, band),
            datumMode ? index : undefined,
            colorCache,
          );
          const bandOpacity = band ? chartBandSwatchOpacity((dataset as { readonly bandOpacity?: unknown }).bandOpacity) : undefined;
          return html`
            <button
              part=${visible ? 'legend-item' : 'legend-item legend-item-hidden'}
              type="button"
              aria-pressed=${visible ? 'true' : 'false'}
              @click=${() => {
                // Capture listeners can replace the source before the visibility request starts.
                if (host[keyField] !== renderedKeys || this.controls.preparedPending()) return;
                if (model.preparedActive) {
                  // Export can refresh the model before render. A direct canvas update reuses the legend.
                  if (renderedPrepared !== model.preparedGeneration && (!model.prepared || model.builtPrepared !== model.prepared)) return;
                } else if (!datumMode && model.view.streamBuffer()) {
                  // A queued append may shift categories without replacing the source series.
                  if (renderedSeries !== model.view.rawDatasets()) return;
                } else if (effective !== model.effectiveData()) return;
                if (datumMode) this.controls.toggleDatum(index);
                else this.controls.toggleDataset(index);
              }}
            >
              <span
                part="legend-swatch"
                aria-hidden="true"
                data-encoding=${encoding ?? nothing}
                data-band=${band ? '' : nothing}
                style=${styleMap({
                  [band ? '--_lr-chart-swatch-color' : 'background-color']: swatchColor,
                  '--_lr-chart-swatch-opacity': bandOpacity,
                })}
              ></span>
              <span>${this.legendTextContent(
                label,
                value,
                total ? Math.abs(scaledValue) * (valueScale / maximum) / total : 0,
                // Dataset entries aggregate rows and omit the row index.
                datumMode
                  ? this.text.sourceDatumFormatterMetadata(datasetIndex, index, effective)
                  : this.text.sourceDatumFormatterMetadata(index, undefined, effective),
              )}</span>
            </button>
          `;
        })}
      </div>
    `;
  }
}
