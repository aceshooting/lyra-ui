import { normalizeLabel } from '../../../internal/accessible-name.js';
import { html, nothing, type TemplateResult } from 'lit';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { formatFastPlainInteger } from '../../../internal/intl-number-fast.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { finiteAdd } from '../../../internal/numbers.js';
import { type ChartTextDirection, isolateHtml, isolatedMessage, type IsolatableMessage } from './chart-bidi.js';
import { SR_ONLY_SAMPLED_ROW_CAP, subsampleRowIndexes } from './chart-table-sampling.js';
import type { LiteChartHost, LyraLiteChartTableCellContext } from './lite-chart-host.js';
import type { LiteChartModel, InteractiveMark } from './lite-chart-model.js';

/** Shared table and list descriptions and deferred streamed rows for assistive technology. */
export class LiteChartTable {
  constructor(
    private readonly host: LiteChartHost,
    private readonly model: LiteChartModel,
    private readonly table: { visible(): boolean; slotted(): boolean; refresh(): void },
  ) {}

  #formatCell(
    value: number,
    context: LyraLiteChartTableCellContext,
    getTableNumberFormat: () => Intl.NumberFormat,
  ): string {
    return callerFormatterText(this.host.formatter, {
      value,
      surface: 'table',
      datasetIndex: context.datasetIndex ?? undefined,
      index: context.index,
      label: context.label,
      seriesLabel: context.seriesLabel ?? undefined,
      axis: 'y',
      ...(context.kind === 'total' ? { statistic: 'total' as const } : {}),
      ...(context.datasetIndex === null ? {} : this.model.sliceShare(context.datasetIndex, value)),
    }) ?? callerFormatterText(this.host.tableCellFormatter, value, context) ??
      formatChartValue(value, this.model.view.locale(), getTableNumberFormat);
  }

  #totalAt(index: number, seriesIndexes: readonly number[]): number | null {
    let total = 0;
    let hasValue = false;
    for (const seriesIndex of seriesIndexes) {
      const value = this.model.seriesValueAt(seriesIndex, index);
      if (value == null || !Number.isFinite(value)) continue;
      total = finiteAdd(total, value);
      hasValue = true;
    }
    return hasValue ? total : null;
  }

  /** The caller's spoken text for one observation, from `formatter` or the older `pointText`. */
  spokenText(datasetIndex: number, index: number, label: string, seriesLabel: string, value: number): string | undefined {
    return callerFormatterText(this.host.formatter, {
      value,
      surface: 'spoken',
      datasetIndex,
      index,
      label,
      seriesLabel,
      axis: 'y',
      ...this.model.sliceShare(datasetIndex, value),
    }) ?? this.model.resolvePointText(label, value, datasetIndex, index);
  }

  // Share interpolation data between the spoken and visible summaries.
  #markSummary(
    index: number,
    marks: readonly InteractiveMark[],
  ): IsolatableMessage | undefined {
    const { model } = this;
    const mark = marks[index];
    if (!mark) return undefined;
    const locale = model.view.locale();
    const formatCount = (count: number) =>
      formatFastPlainInteger(locale, count) ?? getNumberFormat(locale).format(count);
    if (mark.value === null) return {
      format: values => model.view.localize('liteChartCustomMarkSummary', undefined, values),
      values: { content: model.categoryGapText(mark.index),
        index: formatCount(index + 1),
        total: formatCount(marks.length) },
      isolated: ['content'],
    };
    const series = normalizeLabel(model.seriesMeta(mark.datasetIndex)?.label) ?? model.view.localize('chartSeriesLabel');
    const custom = this.spokenText(mark.datasetIndex, mark.index, mark.label, series, mark.value);
    if (custom) {
      return {
        format: (values) => model.view.localize('liteChartCustomMarkSummary', undefined, values),
        values: {
          content: custom,
          index: formatCount(index + 1),
          total: formatCount(marks.length),
        },
        isolated: ['content'],
      };
    }
    return {
      format: (values) => model.view.localize('liteChartMarkSummary', undefined, values),
      values: {
        series,
        label: mark.label,
        value: formatChartValue(mark.value, locale),
        index: formatCount(index + 1),
        total: formatCount(marks.length),
      },
      isolated: ['series', 'label', 'value'],
    };
  }

  rows?: TemplateResult[];
  #deferredRows?: TemplateResult[];
  #cancelDeferred?: () => void;
  #generation = 0;
  streaming = false;

  clearDeferred(): void {
    this.#generation++;
    this.#cancelDeferred?.();
    this.#cancelDeferred = undefined;
    this.#deferredRows = undefined;
  }

  deferRows(): void {
    const seriesCount = this.model.activeStream()?.seriesCount ?? this.model.datasets.length;
    if (this.table.visible() || seriesCount < 2 || this.table.slotted()) {
      this.clearDeferred();
      return;
    }
    const view = this.host.ownerDocument?.defaultView;
    if (!this.host.isConnected || !view || this.#cancelDeferred || !this.rows) return;
    const generation = ++this.#generation;
    this.#deferredRows = this.rows;
    const refresh = (): void => {
      if (generation !== this.#generation || !this.host.isConnected || this.host.ownerDocument.defaultView !== view) return;
      this.#generation++;
      this.#cancelDeferred = undefined;
      this.#deferredRows = undefined;
      this.rows = undefined;
      this.table.refresh();
    };
    if (view.requestIdleCallback && view.cancelIdleCallback) {
      const handle = view.requestIdleCallback(refresh, { timeout: 250 });
      this.#cancelDeferred = () => view.cancelIdleCallback(handle);
    } else {
      const handle = view.setTimeout(refresh, 0);
      this.#cancelDeferred = () => view.clearTimeout(handle);
    }
  }

  renderDataTableRows(): TemplateResult[] {
    const { model } = this;
    if (!this.table.visible() && this.#deferredRows) return this.#deferredRows;
    if (this.rows) return this.rows;
    const recordSample = model.tableSample();
    const rowIndexes =
      !this.table.visible() &&
      !model.preparedActive &&
      model.generatedDataIsSampled(recordSample) &&
      recordSample.rowCount * Math.max(1, recordSample.seriesCount) > 2_000
        ? subsampleRowIndexes(recordSample.rowIndexes, SR_ONLY_SAMPLED_ROW_CAP)
        : recordSample.rowIndexes;
    const direction: ChartTextDirection = model.view.direction() === 'rtl' ? 'rtl' : 'ltr';
    const locale = model.view.locale();
    let tableNumberFormat: Intl.NumberFormat | undefined;
    const getTableNumberFormat = () => (tableNumberFormat ??= getNumberFormat(locale));
    const formatRowIndex = (rowIndex: number) =>
      formatFastPlainInteger(locale, rowIndex) ?? getTableNumberFormat().format(rowIndex);
    const showTableTotals = model.type === 'bar' && this.host.stacked && this.host.tableTotals;
    return this.rows = rowIndexes.map(
      (index) => {
        const label = normalizeLabel(model.labelText(index)) ?? '';
        if (recordSample.missing.has(index)) {
          const columns = recordSample.seriesIndexes.length + Number(showTableTotals);
          return html`<tr><th scope="row">${isolateHtml(columns
            ? label || formatRowIndex(index + 1) : model.categoryGapText(index), direction)}</th>${columns ? html`<td colspan=${columns}>${model.view.localize('noData')}</td>` : nothing}</tr>`;
        }
        return html`<tr><th scope="row">${isolateHtml(
          label || formatRowIndex(index + 1),
          direction,
        )}</th>${recordSample.seriesIndexes.map((datasetIndex) => {
          const series = model.seriesMeta(datasetIndex)!;
          const value = model.seriesValueAt(datasetIndex, index);
          return html`<td>${isolateHtml(value == null || !Number.isFinite(value)
            ? (value === null && model.displaysGaps(series) ? model.view.localize('noData') : '')
            : this.#formatCell(
                value,
                {
                  kind: 'value',
                  datasetIndex,
                  index,
                  label,
                  seriesLabel: series.label,
                },
                getTableNumberFormat,
              ), direction)}</td>`;
        })}${showTableTotals
          ? (() => {
              const total = this.#totalAt(index, recordSample.seriesIndexes);
              return html`<td>${isolateHtml(total == null
                ? ''
                : this.#formatCell(
                    total,
                    {
                      kind: 'total',
                      datasetIndex: null,
                      index,
                      label,
                      seriesLabel: null,
                    },
                    getTableNumberFormat,
                  ), direction)}</td>`;
            })()
          : nothing}</tr>`;
      },
    );
  }

  listMemo?: { marks: readonly InteractiveMark[]; visible: boolean; value: TemplateResult[] };
  sampledListMemo?: { sample: object; value: TemplateResult[] };

  /** Renders the accessible data list, bounding hidden sampled lists on dense charts to avoid thousands of sr-only DOM nodes. */
  renderDataList(): TemplateResult[] {
    const { model } = this;
    if (!this.table.visible() && !model.preparedActive) {
      const sample = model.tableSample();
      if (
        model.generatedDataIsSampled(sample) &&
        sample.rowCount * Math.max(1, sample.seriesCount) > 2_000 &&
        sample.rowIndexes.length > SR_ONLY_SAMPLED_ROW_CAP
      ) {
        if (this.sampledListMemo?.sample === sample) return this.sampledListMemo.value;
        const rows = subsampleRowIndexes(sample.rowIndexes, SR_ONLY_SAMPLED_ROW_CAP);
        const marks: InteractiveMark[] = [];
        for (const index of rows) {
          if (sample.missing.has(index)) {
            marks.push({ datasetIndex: -1, index, label: model.labelText(index), value: null });
            continue;
          }
          for (const datasetIndex of sample.seriesIndexes) {
            const value = model.type === 'scatter'
              ? model.scatterPointAt(datasetIndex, index)?.y
              : model.seriesValueAt(datasetIndex, index);
            if (value == null || !Number.isFinite(value)) continue;
            if (model.type === 'bar' && this.host.skipZero && value === 0) continue;
            marks.push({ datasetIndex, index, label: model.datumLabel(datasetIndex, index), value });
          }
        }
        const value = marks.map((_mark, idx) => html`<li>${this.markAnnouncement(idx, marks)}</li>`);
        this.sampledListMemo = { sample, value };
        return value;
      }
    }
    this.sampledListMemo = undefined;
    return this.dataListItems(model.listedMarks());
  }

  /** The data-list items, rebuilt only when the marks or visibility change, not per arrow key. */
  dataListItems(marks: readonly InteractiveMark[]): TemplateResult[] {
    const visible = this.table.visible();
    const memo = this.listMemo;
    if (memo?.marks === marks && memo.visible === visible) return memo.value;
    const value = marks.map((_mark, index) => html`<li>${visible
      ? html`<bdi dir="auto">${this.#markListItem(index, marks)}</bdi>`
      : this.markAnnouncement(index, marks)}</li>`);
    if (this.model.prepared?.kind === 'series' && this.host.nullStyle === 'gap-mark') {
      const sample = this.model.tableSample();
      for (const datasetIndex of sample.seriesIndexes) {
        const series = this.model.prepared.series[datasetIndex];
        for (const index of sample.rowIndexes) {
          if (series?.samples[index]?.y === null) value.push(html`<li>${this.model.gapLabel(datasetIndex, index)}</li>`);
        }
      }
    }
    this.listMemo = { marks, visible, value };
    return value;
  }

  markAnnouncement(index: number, marks: readonly InteractiveMark[] = this.model.interactiveMarks()): string {
    const summary = this.#markSummary(index, marks);
    return summary ? summary.format(summary.values) : '';
  }

  // Only visible values need isolation.
  #markListItem(index: number, marks: readonly InteractiveMark[]) {
    const summary = this.#markSummary(index, marks);
    if (!summary) return '';
    return isolatedMessage(summary.format, summary.values, summary.isolated);
  }
}
