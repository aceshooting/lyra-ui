import { normalizeLabel } from '../../../internal/accessible-name.js';
import { html, nothing, type TemplateResult } from 'lit';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { callerFormatterText, formatChartValue } from '../../../internal/chart-number-format.js';
import { finiteAdd } from '../../../internal/numbers.js';
import { type ChartTextDirection, isolateHtml, isolatedMessage, type IsolatableMessage } from './chart-bidi.js';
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
    numberFormat: Intl.NumberFormat,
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
    }) ?? callerFormatterText(this.host.tableCellFormatter, value, context) ??
      formatChartValue(value, this.model.view.locale(), numberFormat);
  }

  #totalAt(index: number, seriesIndexes: readonly number[]): number | null {
    let total = 0;
    let hasValue = false;
    for (const seriesIndex of seriesIndexes) {
      // Sampled series indexes come from seriesVisibility() over these same displayDatasets.
      const series = this.model.datasets[seriesIndex]!;
      const value = series.data[index];
      if (value == null || !Number.isFinite(value)) continue;
      total = finiteAdd(total, value);
      hasValue = true;
    }
    return hasValue ? total : null;
  }

  // Share interpolation data between the spoken and visible summaries.
  #markSummary(
    index: number,
    marks: readonly InteractiveMark[],
  ): IsolatableMessage | undefined {
    const { model } = this;
    const mark = marks[index];
    if (!mark) return undefined;
    if (mark.value === null) return {
      format: values => model.view.localize('liteChartCustomMarkSummary', undefined, values),
      values: { content: model.categoryGapText(mark.index),
        index: getNumberFormat(model.view.locale()).format(index + 1),
        total: getNumberFormat(model.view.locale()).format(marks.length) },
      isolated: ['content'],
    };
    const series = normalizeLabel(model.datasets[mark.datasetIndex]?.label) ?? model.view.localize('chartSeriesLabel');
    const custom = callerFormatterText(this.host.formatter, {
      value: mark.value,
      surface: 'spoken',
      datasetIndex: mark.datasetIndex,
      index: mark.index,
      label: mark.label,
      seriesLabel: series,
      axis: 'y',
    }) ?? model.resolvePointText(mark.label, mark.value, mark.datasetIndex, mark.index);
    if (custom) {
      return {
        format: (values) => model.view.localize('liteChartCustomMarkSummary', undefined, values),
        values: {
          content: custom,
          index: getNumberFormat(model.view.locale()).format(index + 1),
          total: getNumberFormat(model.view.locale()).format(marks.length),
        },
        isolated: ['content'],
      };
    }
    return {
      format: (values) => model.view.localize('liteChartMarkSummary', undefined, values),
      values: {
        series,
        label: mark.label,
        value: formatChartValue(mark.value, model.view.locale()),
        index: getNumberFormat(model.view.locale()).format(index + 1),
        total: getNumberFormat(model.view.locale()).format(marks.length),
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
    if (this.table.visible() || this.model.datasets.length < 2 || this.table.slotted()) {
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
    const direction: ChartTextDirection = model.view.direction() === 'rtl' ? 'rtl' : 'ltr';
    const tableNumberFormat = getNumberFormat(model.view.locale());
    const showTableTotals = model.type === 'bar' && this.host.stacked && this.host.tableTotals;
    return this.rows = recordSample.rowIndexes.map(
      (index) => {
        const label = normalizeLabel(model.labelText(index)) ?? '';
        if (recordSample.missing.has(index)) {
          const columns = recordSample.seriesIndexes.length + Number(showTableTotals);
          return html`<tr><th scope="row">${isolateHtml(columns
            ? label || tableNumberFormat.format(index + 1) : model.categoryGapText(index), direction)}</th>
            ${columns ? html`<td colspan=${columns}>${model.view.localize('noData')}</td>` : nothing}</tr>`;
        }
        return html`<tr>
        <th scope="row">${isolateHtml(
          label || tableNumberFormat.format(index + 1),
          direction,
        )}</th>
        ${recordSample.seriesIndexes.map((datasetIndex) => {
          const series = model.datasets[datasetIndex]!;
          const value = series.data[index];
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
                tableNumberFormat,
              ), direction)}</td>`;
        })}
        ${showTableTotals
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
                    tableNumberFormat,
                  ), direction)}</td>`;
            })()
          : nothing}
      </tr>`;
      },
    );
  }

  listMemo?: { marks: readonly InteractiveMark[]; visible: boolean; value: TemplateResult[] };

  /** The data-list items, rebuilt only when the marks or visibility change, not per arrow key. */
  dataListItems(marks: readonly InteractiveMark[]): TemplateResult[] {
    const visible = this.table.visible();
    const memo = this.listMemo;
    if (memo?.marks === marks && memo.visible === visible) return memo.value;
    const value = marks.map((_mark, index) => html`<li>${visible
      ? this.#markListItem(index, marks)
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
