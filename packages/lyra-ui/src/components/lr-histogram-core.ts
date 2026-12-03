export * from './charts/chart/histogram-core.class.js';
import { LyraHistogramCore } from './charts/chart/histogram-core.class.js';
import { defineElement } from '../internal/prefix.js';
import './lr-lite-chart.js';

defineElement('histogram-core', LyraHistogramCore);
