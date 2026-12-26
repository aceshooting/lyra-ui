import { html, nothing, type TemplateResult } from 'lit';
import { isolateHtml, type ChartTextDirection } from './chart-bidi.js';
import { hasSlottedChartDataTable } from './chart-data-table.js';
import { chartDatasetValues, chartDatumNumericValue } from './chart-dataset-values.js';
import type { ChartHost } from './chart-host.js';
import { labelText, normalizedChartPoint, type ChartModel } from './chart-model.js';
import type { ChartText } from './chart-text.js';

/**
 * The error and the plain data table of a chart whose canvas code could not be fetched. That code
 * also holds the full table, so this one uses only what the chart itself already loaded.
 */
export function renderChartUnavailable(host: ChartHost, model: ChartModel, text: ChartText): TemplateResult {
  const { view } = model;
  const effective = model.effectiveData();
  const direction: ChartTextDirection = view.direction() === 'rtl' ? 'rtl' : 'ltr';
  const { semanticRows, semanticSeries } = model.dataTableSample(effective);
  const values = semanticSeries.map((series) => chartDatasetValues(effective.datasets[series]!));
  return html`
    <div part="error">${view.localize('chartRenderUnavailable')}</div>
    <div part="data-table">
      <slot name="data-table" @slotchange=${() => host.requestUpdate('dataTableSlot', null)}></slot>
      ${hasSlottedChartDataTable(host) ? nothing : html`<table>
        <caption>${text.accessibleName(view.localize('chartData'))}</caption>
        <thead><tr>
          <th scope="col">${view.localize('chartCategory')}</th>
          ${semanticSeries.map((series) => html`<th scope="col">${isolateHtml(model.datasetLabel(effective.datasets[series]!, series), direction)}</th>`)}
        </tr></thead>
        <tbody>${semanticRows.map((row) => html`<tr>
          <th scope="row">${isolateHtml(labelText(effective.labels[row]) ||
            view.localize('chartPointLabel', undefined, { n: text.formatSummaryValue(row + 1) }), direction)}</th>
          ${semanticSeries.map((series, column) => {
            const datum = values[column]![row];
            const missing = !normalizedChartPoint(datum) && chartDatumNumericValue(datum) === undefined;
            return html`<td>${missing ? view.localize('noData') : isolateHtml(text.datumDisplayValue(datum, {
              surface: 'table', ...text.sourceDatumFormatterMetadata(series, row, effective),
            }), direction)}</td>`;
          })}
        </tr>`)}</tbody>
      </table>`}
    </div>
  `;
}
