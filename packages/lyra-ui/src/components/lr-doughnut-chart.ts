export type {} from './lr-skeleton.js';
export type { LyraChartType } from './charts/chart/chart.class.js';
export * from './charts/chart/doughnut-chart.class.js';
import { LyraDoughnutChart } from './charts/chart/doughnut-chart.class.js';
import { defineElement } from '../internal/prefix.js';
import { registerChartLazyChildren } from './charts/chart/chart-lazy-children.js';
registerChartLazyChildren();
defineElement('doughnut-chart', LyraDoughnutChart);
