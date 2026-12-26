interface LitWarningGlobal {
  litIssuedWarnings?: Set<string>;
}

const CHART_DE_DE_KEYS: readonly string[] = [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartPointLabel',
  'chartSummary',
  'chartSummaryEmpty',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendIncreasing',
  'chartTypeBar',
  'loading',
];

const CHART_AR_KEYS: readonly string[] = [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartSummary',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendIncreasing',
  'chartTypeBar',
  'chartValueLabel',
  'liteChartMarkSummary',
  'loading',
];

const CHART_AR_EG_KEYS: readonly string[] = [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartPointLabel',
  'chartSummary',
  'chartSummaryEmpty',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendFlat',
  'chartTypeBar',
  'loading',
];

const BOX_PLOT_DE_DE_KEYS: readonly string[] = [
  'chartLegend',
  'boxPlot',
  'boxPlotData',
  'boxPlotMax',
  'boxPlotMedian',
  'boxPlotMin',
  'boxPlotQ1',
  'boxPlotQ3',
  'boxPlotSeriesSummary',
  'boxPlotSummaryEmpty',
  'boxPlotSummaryWithData',
  'chartCategory',
  'chartPointLabel',
  'chartSeriesLabel',
  'chartSummarySeparator',
  'chartTrendFlat',
  'chartTrendIncreasing',
  'loading',
];

const BOX_PLOT_AR_EG_KEYS: readonly string[] = [
  'chartLegend',
  'boxPlot',
  'boxPlotData',
  'boxPlotMax',
  'boxPlotMedian',
  'boxPlotMin',
  'boxPlotQ1',
  'boxPlotQ3',
  'boxPlotSeriesSummary',
  'boxPlotSummaryEmpty',
  'boxPlotSummaryWithData',
  'chartCategory',
  'chartPointLabel',
  'chartSeriesLabel',
  'chartSummarySeparator',
  'chartTrendFlat',
  'loading',
];

function seedLocaleFallbacks(locale: string, keys: readonly string[]): void {
  const warnings = (globalThis as LitWarningGlobal).litIssuedWarnings;
  for (const key of keys) warnings?.add(`lyra-locale-fallback:${locale}:${key}`);
}

function seedStaleAttribute(tag: string, attribute: string): void {
  (globalThis as LitWarningGlobal).litIssuedWarnings?.add(
    `lyra-unknown-attribute:${tag}:${attribute}`,
  );
}

/**
 * Registers the expected English locale-fallback and stale-attribute dedupe keys
 * shared by the `<lr-chart>` test suites.
 */
export function registerChartTestLocaleFallbacks(): void {
  seedLocaleFallbacks('de-DE', CHART_DE_DE_KEYS);
  seedLocaleFallbacks('ar', CHART_AR_KEYS);
  seedLocaleFallbacks('ar-EG', CHART_AR_EG_KEYS);
  seedStaleAttribute('lr-chart', 'horizontal');
  seedStaleAttribute('lr-chart', 'annotations');
}

/**
 * Registers the expected English locale-fallback dedupe keys shared by the
 * `<lr-box-plot>` test suites.
 */
export function registerBoxPlotTestLocaleFallbacks(): void {
  seedLocaleFallbacks('de-DE', BOX_PLOT_DE_DE_KEYS);
  seedLocaleFallbacks('ar-EG', BOX_PLOT_AR_EG_KEYS);
}
