import { MAX_CHART_INPUT_ENTRIES, admitChartArray, canonicalChartDatasetValues, canonicalChartDatasetDataValues, canonicalChartDataSnapshots, canonicalSeriesData, canonicalSeriesPoints, projectChartNumberData, appendChartSeries, projectChartDataConfiguration } from './chart-input-projection.js';
import { csvLines, csvRow, resolveCsvTextOptions, type LyraCsvTextOptions } from '../../../internal/csv.js';
import { chartBandLowerValues } from './chart-band.js';
import type { LyraChartConfiguration, LyraChartDataConfiguration, LyraChartPoint } from './chart-types.js';
import { chartDatasetValues, chartDatasetPeerValues } from './chart-dataset-values.js';
import type { ChartHost, LyraChartFormatterMetadata } from './chart-host.js';
import { type ChartModel, normalizedChartPoint, labelText } from './chart-model.js';
import type { ChartText } from './chart-text.js';

function appendDatasets(
  datasets: ChartHost['datasets'],
  domainLength: number,
  appendedValues: readonly (number | null)[],
  limit: number,
) {
  return datasets.map((series, index) => {
    if (canonicalSeriesPoints(series) !== undefined) return series;
    const current = canonicalSeriesData(series);
    const data = [
      ...current,
      ...Array.from({ length: Math.max(0, domainLength - current.length) }, () => null),
      appendedValues[index] ?? null,
    ];
    return appendChartSeries(series, data, limit);
  });
}

/** Return a replacement raw config only if it owns the appended labels or datasets. */
export function appendChartCategory(
  host: ChartHost, model: ChartModel, label: string, values: (number | null)[], maxPoints: number,
): LyraChartConfiguration | undefined {
  const requested = Number.isFinite(maxPoints) ? Math.max(0, Math.floor(maxPoints)) : 0;
  // Admission keeps the first 10,000 entries. Keep the newest on append so a full stream can advance.
  const limit = requested > 0
    ? Math.min(requested, MAX_CHART_INPUT_ENTRIES)
    : MAX_CHART_INPUT_ENTRIES;
  const appendedValues = projectChartNumberData(values) ?? Object.freeze([]);
  if (model.hasExplicitConfigData()) {
    const effective = model.effectiveData();
    let domainLength = effective.labels.length;
    for (const dataset of effective.datasets) {
      if (!model.isPointDataset(dataset)) {
        domainLength = Math.max(domainLength, chartDatasetValues(dataset).length);
      }
    }
    const labels = [
      ...effective.labels,
      ...Array.from({ length: Math.max(0, domainLength - effective.labels.length) }, () => ''),
      label,
    ];
    const effectiveConfig = model.view.config();
    const currentData = projectChartDataConfiguration(effectiveConfig?.data) ?? {};
    const explicitLabels = admitChartArray(currentData['labels']) !== undefined;
    const explicitDatasets = admitChartArray(currentData['datasets']) !== undefined;
    const nextLabels = labels.slice(-limit);

    if (!explicitLabels) host.labels = nextLabels.map(labelText);
    if (!explicitDatasets) {
      host.datasets = appendDatasets(host.datasets, domainLength, appendedValues, limit);
    }

    if (explicitLabels || explicitDatasets) {
      const nextData: Record<string, unknown> = { ...currentData };
      if (explicitLabels) nextData['labels'] = Object.freeze(nextLabels);
      if (explicitDatasets) {
        nextData['datasets'] = effective.datasets.map((dataset, index) => {
          if (model.isPointDataset(dataset)) return dataset;
          const current = chartDatasetValues(dataset);
          const peer = chartDatasetPeerValues(dataset);
          const padding = Array.from(
            { length: Math.max(0, domainLength - current.length) },
            () => null,
          );
          const data = [
            ...peer,
            ...padding,
            appendedValues[index] ?? null,
          ];
          const canonical = [...current, ...padding, appendedValues[index] ?? null];
          const nextData = Object.freeze(data.slice(-limit));
          const nextCanonical = canonical.slice(-limit);
          canonicalChartDatasetDataValues.set(nextData, Object.freeze(nextCanonical));
          const nextDataset = Object.freeze({ ...dataset, data: nextData });
          canonicalChartDatasetValues.set(nextDataset, Object.freeze(nextCanonical));
          return nextDataset;
        });
      }
      if (Array.isArray(nextData['datasets'])) Object.freeze(nextData['datasets']);
      canonicalChartDataSnapshots.add(nextData);
      return Object.freeze({ ...effectiveConfig, data: Object.freeze(nextData) as LyraChartDataConfiguration });
    }
    return undefined;
  }
  const currentLabels = model.canonicalLabels();
  let domainLength = currentLabels.length;
  for (const series of host.datasets) {
    if (canonicalSeriesPoints(series) === undefined) {
      domainLength = Math.max(domainLength, canonicalSeriesData(series).length);
    }
  }
  const labels = [
    ...currentLabels,
    ...Array.from({ length: Math.max(0, domainLength - currentLabels.length) }, () => ''),
    label,
  ];
  const datasets = appendDatasets(host.datasets, domainLength, appendedValues, limit);
  host.labels = labels.slice(-limit);
  host.datasets = datasets;
  return undefined;
}

/** Capture the formatter references before walking any caller-provided values. */
export function exportChartCsv(
  host: ChartHost, model: ChartModel, text: ChartText, options: LyraCsvTextOptions,
): string {
  const csv = resolveCsvTextOptions(options, model.view.locale());
  const formatters = { formatter: host.formatter, valueFormatter: host.valueFormatter, y2ValueFormatter: host.y2ValueFormatter };
  const formatValue = (value: number, metadata: LyraChartFormatterMetadata): string | number =>
    text.formatExportValue(value, metadata, formatters) ?? value;
  if (model.spatialActive) {
    // The formatter can synchronously replace preparedData and retire the spatial binding.
    const series = model.spatial.binding?.chart?.series ?? [];
    return model.view.spatialTools().spatialCsv(series, model.spatialPoints(), model.spatial.result?.bins ?? [], (value, record, column) => {
      const datasetIndex = 'seriesId' in record ? series.findIndex(entry => entry.id === record.seriesId) : undefined;
      return formatValue(value, {
        datasetIndex,
        ...('sourceIndex' in record ? { index: record.sourceIndex, label: record.label } : {}),
        ...(column === 'x' || column === 'y' || column === 'radius' ? { statistic: column === 'radius' ? 'r' : column } : {}),
      });
    }, csv);
  }
  const effective = model.effectiveData();
  const columns = effective.datasets.map((dataset, datasetIndex) => {
    const values = chartDatasetValues(dataset);
    const label = model.datasetLabel(dataset, datasetIndex);
    const points = values
      .map(normalizedChartPoint)
      .filter((point): point is LyraChartPoint => point !== null);
    return {
      dataset,
      label,
      band: chartBandLowerValues.get(dataset),
      point: model.isPointDataset(dataset),
      numericBand: chartBandLowerValues.has(dataset) && values.some(value => normalizedChartPoint(value) !== null),
      radius: points.some((point) => point.r != null),
      pointLabel: points.some((point) => point.label != null),
      colorValue: points.some((point) => point.colorValue != null),
    };
  });
  const header = csvRow([
    'label',
    ...columns.flatMap((column) =>
      column.band
        ? [...(column.numericBand ? [`${column.label} x`] : []), `${column.label} lower`, `${column.label} upper`]
        : column.point
        ? [
            `${column.label} x`,
            `${column.label} y`,
            ...(column.radius ? [`${column.label} r`] : []),
            ...(column.pointLabel ? [`${column.label} label`] : []),
            ...(column.colorValue ? [`${column.label} color`] : []),
          ]
        : [column.label]
    ),
  ], csv);
  let rowCount = effective.labels.length;
  for (const dataset of effective.datasets) {
    rowCount = Math.max(rowCount, chartDatasetValues(dataset).length);
  }
  const exportCell = (value: unknown,
    metadata: LyraChartFormatterMetadata): unknown => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return value ?? '';
    return formatValue(value, metadata);
  };
  const rows = Array.from({ length: rowCount }, (_, index) => {
    const firstPoint = effective.datasets
      .map((dataset) => normalizedChartPoint(chartDatasetValues(dataset)[index]))
      .find((point): point is LyraChartPoint => point !== null);
    const label = labelText(effective.labels[index]) || firstPoint?.label || '';
    return csvRow([
      label,
      ...columns.flatMap((column, datasetIndex) => {
        const value = chartDatasetValues(column.dataset)[index];
        // Keep unformatted export cells numeric.
        const axis = text.datasetValueAxis(column.dataset);
        const metadata = {
          datasetIndex,
          index,
          label: label || undefined,
          seriesLabel: column.label,
          ...(axis === undefined ? {} : { axis }),
        } satisfies LyraChartFormatterMetadata;
        if (column.band) {
          const point = normalizedChartPoint(value);
          return [...(column.numericBand ? [exportCell(point?.x, { ...metadata, statistic: 'x' })] : []),
            exportCell(column.band[index], { ...metadata, statistic: 'min' }),
            exportCell(point?.y ?? value, { ...metadata, statistic: 'max' })];
        }
        if (!column.point) return [exportCell(value, metadata)];
        const point = normalizedChartPoint(value);
        if (!point) {
          return ['', '', ...(column.radius ? [''] : []), ...(column.pointLabel ? [''] : []), ...(column.colorValue ? [''] : [])];
        }
        return [
          exportCell(point.x, { ...metadata, statistic: 'x' }),
          exportCell(point.y, { ...metadata, statistic: 'y' }),
          ...(column.radius
            ? [point.r == null ? '' : exportCell(point.r, { ...metadata, statistic: 'r' })]
            : []),
          ...(column.pointLabel ? [point.label ?? ''] : []),
          ...(column.colorValue
            ? [point.colorValue == null ? '' : exportCell(point.colorValue, { ...metadata, statistic: 'color' })]
            : []),
        ];
      }),
    ], csv);
  });
  return csvLines([header, ...rows], csv);
}
