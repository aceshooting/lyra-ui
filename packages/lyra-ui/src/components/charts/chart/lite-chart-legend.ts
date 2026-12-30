import { html, nothing, type TemplateResult } from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { formatFastPlainInteger } from '../../../internal/intl-number-fast.js';
import { finiteAdd, finiteRange } from '../../../internal/numbers.js';
import { styleMap } from '../../../internal/style-map.js';
import { isolateHtml, type ChartTextDirection } from './chart-bidi.js';
import type { LyraChartLegendDisplay } from './chart-host.js';
import type { LiteChartHost, LyraLiteChartNumericData } from './lite-chart-host.js';
import type { InteractiveMark, LiteChartModel } from './lite-chart-model.js';

export interface LiteChartLegendOptions {
  readonly direction: ChartTextDirection;
  readonly locale: string;
  readonly legendDisplay: LyraChartLegendDisplay;
  readonly legendText?: (label: string, datasetIndex: number) => string;
  readonly marks: readonly InteractiveMark[];
  readonly legendIndexes: readonly number[];
  readonly focusMark: (ordinal: number) => void;
  readonly toggleDatasets: (indexes: readonly number[]) => void;
  readonly localize: (
    key: 'chartLegend' | 'chartSeriesLabel' | 'chartValuePercentageLabel',
    values?: Record<string, string>,
  ) => string;
}

/** The text after a legend label. `whole` text already contains the label. */
interface LegendSecondaryText {
  readonly text: string;
  readonly whole?: boolean;
}

const LABEL_SLOT = '\ufffc';

/** The shared "label: value (percentage)" message, without the label that the legend draws itself.
 *  A translation that does not start with the label is kept whole. */
function valuePercentageText(
  localize: LiteChartLegendOptions['localize'],
  label: string,
  value: string,
  percentage: string,
): LegendSecondaryText {
  const message = localize('chartValuePercentageLabel', { label: LABEL_SLOT, value, percentage });
  return message.startsWith(LABEL_SLOT)
    ? { text: message.slice(LABEL_SLOT.length).replace(/^\s*[:：]?\s*/u, '') }
    : { text: message.replaceAll(LABEL_SLOT, () => label), whole: true };
}

/** A legend entry's label with its optional secondary text. */
function renderLegendText(label: string, secondary: LegendSecondaryText | undefined, direction: ChartTextDirection) {
  return html`${secondary?.whole ? nothing : label}${secondary
    ? html`<span part="legend-text">${isolateHtml(secondary.text, direction)}</span>`
    : nothing}`;
}

function normalizedShares(values: readonly number[]): readonly number[] {
  let maxMagnitude = 0;
  for (const value of values) {
    const mag = Math.abs(value);
    if (Number.isFinite(mag) && mag > maxMagnitude) maxMagnitude = mag;
  }
  if (!maxMagnitude) return values.map(() => 0);
  let scaledTotal = 0;
  for (const value of values) {
    const mag = Math.abs(value);
    if (Number.isFinite(mag)) scaledTotal += mag / maxMagnitude;
  }
  return values.map((value) => (Number.isFinite(value) ? (Math.abs(value) / maxMagnitude) / scaledTotal : 0));
}

function formatLegendSecondaryText(options: {
  readonly display: LyraChartLegendDisplay;
  readonly value: number;
  readonly percentage: number;
  readonly locale: string;
  readonly label: string;
  readonly seriesLabel: string;
  readonly datasetIndex: number;
  readonly index?: number;
  readonly axis?: 'y';
  readonly formatter: LiteChartHost['formatter'];
  readonly legendText?: (label: string, index: number) => string;
  readonly legendTextIndex: number;
  readonly localize: LiteChartLegendOptions['localize'];
}): LegendSecondaryText | undefined {
  const { display, value, percentage, locale, label, seriesLabel, datasetIndex, index, axis, formatter, legendText, legendTextIndex, localize } = options;
  if (display === 'label') return undefined;
  const percentText = () => getNumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(percentage);
  if (display === 'percentage') return { text: percentText() };
  const formatted = callerFormatterText(formatter, {
    value,
    surface: 'legend',
    datasetIndex,
    ...(index === undefined ? {} : { index }),
    ...(index === undefined ? {} : { label }),
    seriesLabel,
    ...(axis === undefined ? {} : { axis }),
    percentage,
  }) ?? callerFormatterText(legendText, label, legendTextIndex);
  if (display === 'value') {
    return { text: formatted ?? formatChartValue(value, locale) };
  }
  if (display === 'value-percentage') {
    return valuePercentageText(localize, label, formatted ?? formatChartValue(value, locale), percentText());
  }
  return formatted === undefined ? undefined : { text: formatted };
}

/** Renders the slice legend for pie and doughnut charts, honoring formatter, legendText, and legendDisplay. */
function renderLiteChartSliceLegend(
  host: LiteChartHost,
  model: LiteChartModel,
  options: Pick<LiteChartLegendOptions, 'direction' | 'locale' | 'legendDisplay' | 'legendText' | 'marks' | 'focusMark' | 'localize'>,
) {
  const series = model.datasets[0];
  if (!series) return nothing;
  let numberFormat: Intl.NumberFormat | undefined;
  return options.marks.map(({ index, label, value }, ordinal) => {
    const displayLabel = normalizeLabel(label)
      ?? (formatFastPlainInteger(options.locale, index + 1) ?? (numberFormat ??= getNumberFormat(options.locale)).format(index + 1));
    const secondary = formatLegendSecondaryText({
      display: options.legendDisplay,
      value: value ?? 0,
      // A sampled chart lists only some slices, but each keeps its share of the whole series.
      percentage: model.sliceShare(0, value ?? 0)?.percentage ?? 0,
      locale: options.locale,
      label: displayLabel,
      seriesLabel: series.label,
      datasetIndex: 0,
      index,
      formatter: host.formatter,
      legendText: options.legendText,
      legendTextIndex: index,
      localize: options.localize,
    });
    return html`<button type="button" part="legend-item" @click=${() => options.focusMark(ordinal)}>
      <span part="legend-swatch" aria-hidden="true" data-encoding=${model.legendEncoding(index)}
        style=${styleMap({ backgroundColor: model.sliceColor(index, series) })}></span>
      ${renderLegendText(displayLabel, secondary, options.direction)}
    </button>`;
  });
}

interface CartesianLegendGroup {
  readonly label: string;
  readonly indexes: number[];
  readonly primaryIndex: number;
  readonly total: number;
}

// Cartesian totals describe the whole column, independent of the visible window. The model
// owns frozen array snapshots, but a typed column can change in place between renders.
const columnTotals = new WeakMap<LyraLiteChartNumericData, number>();

function columnTotal(data: LyraLiteChartNumericData): number {
  const cached = columnTotals.get(data);
  if (cached !== undefined) return cached;
  let sum = 0;
  for (let i = 0; i < data.length; i += 1) {
    const value = data[i];
    if (typeof value === 'number' && Number.isFinite(value)) sum = finiteAdd(sum, value);
  }
  if (Array.isArray(data) && Object.isFrozen(data)) columnTotals.set(data, sum);
  return sum;
}

function buildCartesianLegendGroups(
  model: LiteChartModel,
  legendIndexes: readonly number[],
  fallbackSeriesLabel: () => string,
  needsTotals: boolean,
): CartesianLegendGroup[] {
  const groups: CartesianLegendGroup[] = [];
  const byGroupKey = new Map<string, CartesianLegendGroup>();
  const stream = model.activeStream();
  for (const datasetIndex of legendIndexes) {
    if (model.boundOnly(datasetIndex) || model.seriesLegendOmitted(datasetIndex)) continue;
    const series = model.seriesMeta(datasetIndex)!;
    let sum = 0;
    if (needsTotals) {
      if (stream) {
        const count = stream.count;
        for (let i = 0; i < count; i += 1) {
          const value = stream.valueAt(datasetIndex, i);
          if (value !== null) sum = finiteAdd(sum, value);
        }
      } else if (model.type === 'scatter') {
        const count = model.seriesLength(datasetIndex);
        for (let i = 0; i < count; i += 1) sum = finiteAdd(sum, model.scatterPointAt(datasetIndex, i)?.y ?? 0);
      } else {
        sum = columnTotal(model.datasets[datasetIndex]!.data);
      }
    }
    const groupKey = model.seriesLegendGroup(datasetIndex);
    if (groupKey !== undefined) {
      const existing = byGroupKey.get(groupKey);
      if (existing) {
        existing.indexes.push(datasetIndex);
        (existing as { total: number }).total = finiteAdd(existing.total, sum);
        continue;
      }
      const created: CartesianLegendGroup = {
        label: groupKey,
        indexes: [datasetIndex],
        primaryIndex: datasetIndex,
        total: sum,
      };
      byGroupKey.set(groupKey, created);
      groups.push(created);
      continue;
    }
    groups.push({
      label: normalizeLabel(series.label) ?? fallbackSeriesLabel(),
      indexes: [datasetIndex],
      primaryIndex: datasetIndex,
      total: sum,
    });
  }
  return groups;
}

/** Renders the built-in legend (polar slices, cartesian series/groups/dashes, and timeComparison bands). */
export function renderLiteChartLegend(
  host: LiteChartHost,
  model: LiteChartModel,
  options: LiteChartLegendOptions,
): TemplateResult | typeof nothing {
  const { direction, locale, legendDisplay, legendText, marks, legendIndexes, focusMark, toggleDatasets, localize } = options;
  if (model.polar) {
    if (!model.datasets[0] || marks.length === 0) return nothing;
    return html`<div part="legend" role="group" aria-label=${localize('chartLegend')}>
      ${renderLiteChartSliceLegend(host, model, { direction, locale, legendDisplay, legendText, marks, focusMark, localize })}
    </div>`;
  }
  const hidden = model.seriesVisibility().hidden;
  const needsTotals =
    legendDisplay !== 'label' &&
    (legendDisplay !== 'auto' || host.formatter !== undefined || legendText !== undefined);
  const groups = buildCartesianLegendGroups(model, legendIndexes, () => localize('chartSeriesLabel'), needsTotals);
  const shares = needsTotals ? normalizedShares(groups.map((group) => group.total)) : [];
  const prepared = model.prepared;
  const bandItems: TemplateResult[] = [];
  if (
    model.type === 'line' &&
    host.timeComparison &&
    host.timeAxis &&
    prepared?.kind === 'series' &&
    Array.isArray(host.timeComparison.bands)
  ) {
    // The same bands as in the plot: a hidden series takes its bands along.
    for (const band of host.timeComparison.bands.slice(0, prepared.series.length)) {
      if (!band || !('legend' in band) || band.legend !== true) continue;
      const label = normalizeLabel(band.label);
      if (!label) continue;
      const lowIndex = prepared.series.findIndex((entry) => entry.id === band.lower);
      const highIndex = prepared.series.findIndex((entry) => entry.id === band.upper);
      if (lowIndex < 0 || highIndex < 0 || hidden.has(lowIndex) || hidden.has(highIndex)) continue;
      const lowSeries = model.datasets[lowIndex];
      if (!lowSeries) continue;
      const color = model.colorFor(lowIndex, lowSeries);
      const opacity = finiteRange(band.opacity ?? 0.2, 0.2, 0, 1);
      bandItems.push(html`<span part="legend-item" data-legend-band>
        <span
          part="legend-swatch"
          aria-hidden="true"
          data-encoding="band"
          data-band=""
          style=${styleMap({
            '--_lr-chart-swatch-color': color,
            '--_lr-chart-swatch-opacity': String(opacity),
          })}
        ></span>
        ${label}
      </span>`);
    }
  }

  if (groups.length === 0 && bandItems.length === 0) return nothing;

  return html`<div part="legend" role="group" aria-label=${localize('chartLegend')}>
    ${groups.map((group, ordinal) => {
      const i = group.primaryIndex;
      const s = model.seriesMeta(i)!;
      const visible = group.indexes.some((index) => !hidden.has(index));
      const color = model.colorFor(i, s);
      const dash = model.type === 'line' ? model.seriesDashPattern(i) : undefined;
      const encoding = model.legendEncoding(i);
      const secondary = formatLegendSecondaryText({
        display: legendDisplay,
        value: group.total,
        percentage: shares[ordinal] ?? 0,
        locale,
        label: group.label,
        seriesLabel: s.label,
        datasetIndex: i,
        axis: 'y',
        formatter: host.formatter,
        legendText,
        legendTextIndex: i,
        localize,
      });
      return html`
        <button type="button" part=${visible ? 'legend-item' : 'legend-item legend-item-hidden'}
          aria-pressed=${String(visible)} @click=${() => toggleDatasets(group.indexes)}>
          <span
            part="legend-swatch" aria-hidden="true"
            data-encoding=${encoding}
            data-dash=${dash ?? nothing}
            style=${styleMap(dash !== undefined ? { '--_lr-chart-swatch-color': color } : { backgroundColor: color })}
          ></span>
          ${renderLegendText(group.label, secondary, direction)}
        </button>
      `;
    })}
    ${bandItems}
  </div>`;
}
