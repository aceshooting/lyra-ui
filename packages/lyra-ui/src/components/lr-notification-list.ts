export type {} from './lr-badge.js';
export type {} from './lr-button.js';
export type {} from './lr-relative-time.js';
export * from './overlays/notification-list/notification-list.class.js';
import { LyraNotificationList } from './overlays/notification-list/notification-list.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('notification-list', {
  badge: () => import('./lr-badge.js'),
  button: () => import('./lr-button.js'),
  'relative-time': () => import('./lr-relative-time.js'),
});
defineElement('notification-list', LyraNotificationList);
