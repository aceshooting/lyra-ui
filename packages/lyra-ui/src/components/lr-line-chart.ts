export type {} from './lr-skeleton.js';
export type { LyraChartType } from './charts/chart/chart.class.js';
export * from './charts/chart/line-chart.class.js';
import { LyraLineChart } from './charts/chart/line-chart.class.js';
import { defineElement } from '../internal/prefix.js';
import { registerChartLazyChildren } from './charts/chart/chart-lazy-children.js';
registerChartLazyChildren();
defineElement('line-chart', LyraLineChart);
