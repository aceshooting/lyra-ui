export * from './layout/drilldown-panel/drilldown-panel.class.js';
export type {} from './lr-breadcrumb.js';
export type {} from './lr-breadcrumb-item.js';
export type {} from './lr-tab-group.js';
export type {} from './lr-tab.js';
export type {} from './lr-tab-panel.js';
export type {} from './lr-button.js';
export type {} from './lr-empty.js';
import { LyraDrilldownPanel } from './layout/drilldown-panel/drilldown-panel.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Navigation, tab, pagination, and empty-state chrome register when their branches first render.
defineLazyChildren('drilldown-panel', {
  breadcrumb: () => import('./lr-breadcrumb.js'),
  'breadcrumb-item': () => import('./lr-breadcrumb-item.js'),
  'tab-group': () => import('./lr-tab-group.js'),
  tab: () => import('./lr-tab.js'),
  'tab-panel': () => import('./lr-tab-panel.js'),
  button: () => import('./lr-button.js'),
  empty: () => import('./lr-empty.js'),
});
defineElement('drilldown-panel', LyraDrilldownPanel);
