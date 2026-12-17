import { isSafeNonArrayObject as isChartRecord } from '../../../internal/object-guards.js';
import { admitChartArray, copyChartArrayEntries, canonicalChartDatasetValues, canonicalChartDatasetDataValues, chartRecordValue, projectChartDatum } from './chart-input-projection.js';
import { property } from 'lit/decorators.js';
import { MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';

// Reads numeric values, labels and stacks out of Chart.js-shaped datasets.

/** Converts only primitive chart values, so description/export paths never invoke an opaque datum. */
function chartNumericValue(value: unknown): number | undefined {
  const numeric =
    typeof value === 'number'
      ? value
      : typeof value === 'string' || typeof value === 'bigint'
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(numeric) ? numeric : undefined;
}

/**
 * Chart.js passes partial parsed values such as `{ y }` and radial `{ r }` into callbacks. Read
 * those compatibility shapes through own descriptors so a hostile datum cannot re-enter later
 * formatting, table, tooltip, or total paths through a getter.
 */
export function chartDatumNumericValue(value: unknown): number | undefined {
  const projected = projectChartDatum(value);
  if (isChartRecord(projected)) {
    for (const property of ['y', 'r', 'x'] as const) {
      const descriptor = chartRecordValue(projected, property);
      if (
        descriptor !== MISSING_OWN_DATA_DESCRIPTOR &&
        descriptor !== UNSAFE_OWN_DATA_DESCRIPTOR &&
        typeof descriptor.value === 'number' &&
        Number.isFinite(descriptor.value)
      ) {
        return descriptor.value;
      }
    }
  }
  return chartNumericValue(projected);
}

/** Reads a Chart.js dataset field without invoking a caller or plugin accessor. */
export function chartDatasetValue(dataset: unknown, property: PropertyKey): unknown {
  if (!isChartRecord(dataset)) return undefined;
  const descriptor = chartRecordValue(dataset, property);
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    ? undefined
    : descriptor.value;
}

/** Every chart-owned later read uses this bounded descriptor copy rather than a data source array. */
export function chartDatasetValues(dataset: unknown): readonly unknown[] {
  if (isChartRecord(dataset)) {
    const snapshot = canonicalChartDatasetValues.get(dataset);
    if (snapshot) return snapshot;
  }
  const data = chartDatasetValue(dataset, 'data');
  const admission = admitChartArray(data);
  if (!admission) return Object.freeze([]);
  return canonicalChartDatasetDataValues.get(admission.source) ?? copyChartArrayEntries(admission);
}

/** The peer payload stays opaque, but append cloning needs its admitted source identity. */
export function chartDatasetPeerValues(dataset: unknown): readonly unknown[] {
  const data = chartDatasetValue(dataset, 'data');
  // Every explicit configuration dataset was projected by `projectChartDatasetConfiguration()`,
  // which records this provenance for each admitted data array and drops any other `data` value.
  return typeof data === 'object' && data !== null && canonicalChartDatasetDataValues.has(data)
    ? data as readonly unknown[]
    : Object.freeze([]);
}

/** The Chart.js dataset `stack` group id, or `undefined` for a series that never set
 *  `LyraChartSeries.stack` -- every such series shares that one implicit group, so a chart that never sets `stack` sums all series together. */
export function chartDatasetStack(dataset: unknown): string | undefined {
  const value = chartDatasetValue(dataset, 'stack');
  return typeof value === 'string' ? value : undefined;
}
