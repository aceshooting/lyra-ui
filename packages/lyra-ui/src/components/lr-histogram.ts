export type {} from './lr-skeleton.js';
export * from './charts/chart/histogram.class.js';
import { LyraHistogram } from './charts/chart/histogram.class.js';
import { defineElement } from '../internal/prefix.js';
import { registerChartLazyChildren } from './charts/chart/chart-lazy-children.js';
import { defineLazyChildren } from '../internal/lazy-children.js';

registerChartLazyChildren();
defineLazyChildren('histogram', { 'lite-chart': () => import('./lr-lite-chart.js') });
defineElement('histogram', LyraHistogram);
