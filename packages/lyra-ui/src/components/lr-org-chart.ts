export * from './data/org-chart/org-chart.class.js';
import { LyraOrgChart } from './data/org-chart/org-chart.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('org-chart', LyraOrgChart);
