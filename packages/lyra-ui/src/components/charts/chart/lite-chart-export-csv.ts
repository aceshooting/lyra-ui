import { callerFormatterCell } from '../../../internal/caller-format.js';
import { csvLines, csvRow, resolveCsvTextOptions, type LyraCsvTextOptions } from '../../../internal/csv.js';
import type { LiteChartHost } from './lite-chart-host.js';
import type { LiteChartModel } from './lite-chart-model.js';

/** Serializes `<lr-lite-chart>`'s effective series, scatter, or category data as spreadsheet-safe CSV. */
export function exportLiteChartCsv(
  host: LiteChartHost,
  model: LiteChartModel,
  options: LyraCsvTextOptions,
  context: {
    readonly locale: string;
    readonly refreshPreparedModel: () => void;
  },
): string {
  context.refreshPreparedModel();
  const csv = resolveCsvTextOptions(options, context.locale);
  const datasets = model.datasets;
  const formatter = host.formatter;
  const header = csvRow(['label', ...datasets.map((series) => series.label)], csv);
  if (model.prepared?.kind === 'series') {
    const rows: string[] = [];
    const pointLabels = model.prepared.series.map((series, datasetIndex) =>
      series.samples.map((point, index) => (point && point.y !== null ? model.datumLabel(datasetIndex, index) : '')));
    model.prepared.series.forEach((entry, datasetIndex) => entry.samples.forEach((point, index) => {
      if (!point || point.y === null) return;
      const label = pointLabels[datasetIndex]![index]!;
      const value = callerFormatterCell(formatter, {
        value: point.y,
        surface: 'export',
        datasetIndex,
        index,
        label,
        seriesLabel: entry.label,
        axis: 'y',
      }) ?? point.y;
      rows.push(csvRow([label, ...datasets.map((_series, position) => (position === datasetIndex ? value : ''))], csv));
    }));
    return csvLines([header, ...rows], csv);
  }
  if (model.type === 'scatter') {
    const scatterHeader = csvRow(['series', 'label', 'x', 'y'], csv);
    const rows: string[] = [];
    // A formatter can replace the data of the chart; the file keeps the data it started with.
    const labels = model.labels;
    datasets.forEach((series, datasetIndex) => {
      const length = Array.isArray(series.points) ? series.points.length : series.data.length;
      for (let index = 0; index < length; index++) {
        const point = model.scatterPointAt(datasetIndex, index, series, labels);
        if (!point) continue;
        const label = point.label ?? '';
        const xVal = callerFormatterCell(formatter, {
          value: point.x,
          surface: 'export',
          datasetIndex,
          index,
          label,
          seriesLabel: series.label,
          axis: 'x',
        }) ?? point.x;
        const yVal = callerFormatterCell(formatter, {
          value: point.y,
          surface: 'export',
          datasetIndex,
          index,
          label,
          seriesLabel: series.label,
          axis: 'y',
        }) ?? point.y;
        rows.push(csvRow([series.label, label, xVal, yVal], csv));
      }
    });
    return csvLines([scatterHeader, ...rows], csv);
  }
  const canonicalCategories = model.prepared?.kind === 'categories' ? model.prepared.series : undefined;
  const labels = Array.from({ length: model.recordCount() }, (_, index) => model.labelText(index));
  const rows = labels.map((label, index) =>
    csvRow([
      label,
      ...datasets.map((series, datasetIndex) => {
        const value = canonicalCategories ? canonicalCategories[datasetIndex]!.values[index] : series.data[index];
        return typeof value === 'number' && Number.isFinite(value)
          ? callerFormatterCell(formatter, {
              value,
              surface: 'export',
              datasetIndex,
              index,
              label,
              seriesLabel: series.label,
              axis: 'y',
            }) ?? value
          : '';
      }),
    ], csv),
  );
  return csvLines([header, ...rows], csv);
}
