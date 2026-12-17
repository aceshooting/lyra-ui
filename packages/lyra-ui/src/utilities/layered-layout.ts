/**
 * The shared layered-DAG layout used by `<lr-flow-canvas>`, reusable by any other
 * layered-diagram consumer.
 */
export { layeredLayout } from '../internal/layered-layout.js';
export type {
  LayeredLayoutEdge,
  LayeredLayoutNode,
  LayeredLayoutOptions,
  LayeredLayoutResult,
} from '../internal/layered-layout.js';
