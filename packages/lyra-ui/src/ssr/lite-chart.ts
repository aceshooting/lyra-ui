import { liteChartParts, type LiteChartPart } from '../components/charts/chart/lite-chart-plot.js';
import * as annotations from '../components/charts/chart/lite-chart-annotations.js';
import * as categoryBands from '../components/charts/chart/lite-chart-category-bands.js';
import * as polar from '../components/charts/chart/lite-chart-polar.js';
import * as scatter from '../components/charts/chart/lite-chart-scatter.js';

// A browser fetches these plot parts on first use; a synchronous server template cannot wait.
const parts: Record<LiteChartPart, unknown> = { annotations, categoryBands, polar, scatter };
for (const [name, loaded] of Object.entries(parts)) {
  Object.assign(liteChartParts[name as LiteChartPart], { loaded, pending: Promise.resolve(loaded) });
}

export * from '../components/lr-lite-chart.js';
