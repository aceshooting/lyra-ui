import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { resolveChartTimeZone } from './lite-chart-calendar-ticks.js';
import { nearestTimeSample, type LyraLiteChartTimeComparison } from './lite-chart-time-comparison.js';
import type { LiteChartModel } from './lite-chart-model.js';

export { SourceRequestController } from '../../../internal/source-request-controller.js';
export { formatPreparedSeriesSummary } from './chart-prepared-data.js';
export { revealSeriesPoint } from './chart-prepared-reveal.js';
export { calendarTicks, resolveChartTimeZone } from './lite-chart-calendar-ticks.js';
export { timeBandPath } from './lite-chart-time-comparison.js';

/** Formats the shared readout text for pointer and keyboard time comparisons. */
export function formatTimeComparisonReading(
  model: LiteChartModel,
  timeComparison: LyraLiteChartTimeComparison,
  timeZone: string,
  time: number,
  locale: string,
): string {
  const series = model.prepared?.series;
  if (!series) return '';
  const rows = model.recordSample().seriesIndexes.filter(index => !model.boundOnly(index)).map(index => {
    const item = series[index]!;
    const tolerance = timeComparison.series?.[item.id]?.tolerance;
    const nearest = nearestTimeSample(item, time, typeof tolerance === 'number' && Number.isFinite(tolerance) ? Math.max(0, tolerance) : Infinity);
    return { id: item.id, label: item.label, sampleTime: nearest?.x ?? null, value: nearest?.y ?? null };
  });
  const formatted = callerFormatterText(timeComparison.format, time, rows);
  const dateLabel = formatted === undefined && Number.isFinite(new Date(time).getTime())
    ? getDateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: resolveChartTimeZone(timeZone) }).format(time)
    : '';
  return formatted ?? rows.map(row =>
    model.view.localize('liteChartBarLabel', undefined, {
      series: row.label,
      label: dateLabel || formatChartValue(time, locale),
      value: row.value === null ? model.view.localize('noData') : formatChartValue(row.value, locale),
    })).join(model.view.localize('chartSummarySeparator'));
}
