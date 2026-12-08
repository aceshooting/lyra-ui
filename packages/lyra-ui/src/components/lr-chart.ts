export type {} from './lr-skeleton.js';
export type { RuntimeChart } from './charts/chart/chart-types.js';
export * from './charts/chart/chart.class.js';
import { LyraChart } from './charts/chart/chart.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('chart', {
  skeleton: () => import('./lr-skeleton.js'),
});
defineElement('chart', LyraChart);
