export type { Engine3dFallbackDetail, Engine3dPreference } from '../internal/engine-3d.js';
export type { LyraGraphColumns } from '../internal/typed-columns.js';
export type {} from './lr-skeleton.js';
export * from './retrieval/graph/graph.class.js';
import { LyraGraph } from './retrieval/graph/graph.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
defineLazyChildren('graph', {
  skeleton: () => import('./lr-skeleton.js'),
});
defineElement('graph', LyraGraph);
