export type {} from './lr-widget.js';
export type {} from './lr-table.js';
export type {} from './lr-lite-chart.js';
export type {} from './lr-select.js';
export type {} from './lr-export-button.js';
export * from './data/data-view/data-view.class.js';
import './lr-widget.js';
import { LyraDataView } from './data/data-view/data-view.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// The table, chart, picker and download menu register when a view first renders them.
defineLazyChildren('data-view', {
  table: () => import('./lr-table.js'),
  'lite-chart': () => import('./lr-lite-chart.js'),
  select: () => import('./lr-select.js'),
  'export-button': () => import('./lr-export-button.js'),
});
defineElement('data-view', LyraDataView);
