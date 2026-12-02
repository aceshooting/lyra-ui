export * from './charts/chart/histogram.class.js';
import { LyraHistogram } from './charts/chart/histogram.class.js';
import { defineElement } from '../internal/prefix.js';
import './lr-chart.js';
import { defineLazyChildren } from '../internal/lazy-children.js';

defineLazyChildren('histogram', { 'lite-chart': () => import('./lr-lite-chart.js') });
defineElement('histogram', LyraHistogram);
