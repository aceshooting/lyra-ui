export type { MapLibreSourceDataDiff } from './media/map/map-loader.js';
export * from './media/map/map.class.js';
export type {} from './lr-skeleton.js';
import { LyraMap } from './media/map/map.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';

defineLazyChildren('map', {
  'context-menu': () => import('./lr-context-menu.js'),
  'menu-item': () => import('./lr-menu-item.js'),
  skeleton: () => import('./lr-skeleton.js'),
});
defineElement('map', LyraMap);
