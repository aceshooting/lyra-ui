export type {} from './conversation/markdown/markdown.class.js';
export { LyraWidgetRenderer } from './conversation/widget-renderer/widget-renderer.class.js';
export type { LyraWidgetRendererEventMap } from './conversation/widget-renderer/widget-renderer.class.js';
export { createWidgetDocument } from './conversation/widget-renderer/resolve.js';
export type {
  LyraWidgetBinding,
  LyraWidgetDocument,
  LyraWidgetNode,
} from './conversation/widget-renderer/resolve.js';
export {
  createWidgetTypeRegistry,
  isWidgetTypeRegistry,
} from './conversation/widget-renderer/registry.js';
export type {
  LyraWidgetInteraction,
  LyraWidgetPropType,
  LyraWidgetTypeDefinition,
  LyraWidgetTypeRegistry,
} from './conversation/widget-renderer/registry.js';
export { DEFAULT_WIDGET_TYPE_REGISTRY } from './conversation/widget-renderer/default-registry.js';
import { LyraWidgetRenderer } from './conversation/widget-renderer/widget-renderer.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
// Each built-in mapped widget registers the first time a rendered document uses it.
defineLazyChildren('widget-renderer', {
  card: () => import('./lr-card.js'),
  badge: () => import('./lr-badge.js'),
  button: () => import('./lr-button.js'),
  stat: () => import('./lr-stat.js'),
  'result-card': () => import('./lr-result-card.js'),
  'result-field': () => import('./lr-result-field.js'),
  'media-card': () => import('./lr-media-card.js'),
  markdown: () => import('./lr-markdown.js'),
});
defineElement('widget-renderer', LyraWidgetRenderer);
