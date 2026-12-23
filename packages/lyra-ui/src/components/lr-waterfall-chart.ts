export * from './data/waterfall-chart/waterfall-chart.class.js';
import { LyraWaterfallChart } from './data/waterfall-chart/waterfall-chart.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('waterfall-chart', LyraWaterfallChart);
