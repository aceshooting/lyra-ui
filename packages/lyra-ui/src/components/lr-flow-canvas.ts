export * from './data/flow-canvas/flow-canvas.class.js';
export type {} from './lr-empty.js';
import { LyraFlowCanvas } from './data/flow-canvas/flow-canvas.class.js';
import { defineElement } from '../internal/prefix.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import './lr-flow-node.js';

defineLazyChildren('flow-canvas', {
  empty: () => import('./lr-empty.js'),
});
defineElement('flow-canvas', LyraFlowCanvas);
