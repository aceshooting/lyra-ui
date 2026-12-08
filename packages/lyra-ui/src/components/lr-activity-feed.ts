export type {} from './lr-virtual-list.js';
export * from './agent-tools/activity-feed/activity-feed.class.js';
import './lr-live-region.js';
import { LyraActivityFeed } from './agent-tools/activity-feed/activity-feed.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('activity-feed', {
  'virtual-list': () => import('./lr-virtual-list.js'),
});
defineElement('activity-feed', LyraActivityFeed);
