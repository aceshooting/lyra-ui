export type {} from './lr-icon.js';
export * from './data/description-list/description-list.class.js';
import { LyraDescriptionList } from './data/description-list/description-list.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('description-list', {
  icon: () => import('./lr-icon.js'),
});
defineElement('description-list', LyraDescriptionList);
