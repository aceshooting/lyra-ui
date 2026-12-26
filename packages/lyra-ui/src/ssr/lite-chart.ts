import { liteChartParts, type LiteChartPart } from '../components/charts/chart/lite-chart-plot.js';
import * as annotations from '../components/charts/chart/lite-chart-annotations.js';
import * as categoryBands from '../components/charts/chart/lite-chart-category-bands.js';
import * as polar from '../components/charts/chart/lite-chart-polar.js';
import * as prepared from '../components/charts/chart/lite-chart-prepared.js';
import * as scatter from '../components/charts/chart/lite-chart-scatter.js';

// A browser fetches the plot parts on first use; a synchronous server template cannot wait. Only the
// parts that draw SVG marks or describe the data matter here.
const parts: Partial<Record<LiteChartPart, unknown>> = { annotations, categoryBands, polar, prepared, scatter };
for (const [name, loaded] of Object.entries(parts)) {
  Object.assign(liteChartParts[name as LiteChartPart], { loaded, pending: Promise.resolve(loaded) });
}

export * from '../components/lr-lite-chart.js';
