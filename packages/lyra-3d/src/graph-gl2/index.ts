import { createGraphGl2Engine, type GraphGl2EngineOptions } from './graph-gl2-engine.js';

export {
  buildOrbitViewProj,
  createGraphGl2Engine,
  type GraphGl2Appearance,
  type GraphGl2Data,
  type GraphGl2DecorationData,
  type GraphGl2Engine,
  type GraphGl2EngineOptions,
  type GraphGl2NodeLabelsMode,
} from './graph-gl2-engine.js';
export {
  EdgeDataTexture,
  GL2_EDGE_DANGLING,
  GL2_EDGE_DIRECTED,
  GL2_FLOATS_PER_ITEM,
  GL2_ITEMS_PER_ROW,
  GL2_STATE_DIMMED,
  GL2_STATE_FOCUS,
  GL2_STATE_HOVER,
  GL2_STATE_SELECTED,
  GL2_TEX_WIDTH,
  NodeDataTexture,
  packEdgeFlags,
  packRgb24,
} from './gl2-data-texture.js';
export { Gl2LabelOverlay, Gl2TextWidthCache, type Gl2LabelDrawInput } from './gl2-labels.js';
export { Gl2Picker, decodeGl2PickPixel } from './gl2-picking.js';
export {
  EDGE_FRAGMENT_SHADER,
  EDGE_LINE_FRAGMENT_SHADER,
  EDGE_LINE_VERTEX_SHADER,
  EDGE_VERTEX_SHADER,
  NODE_FRAGMENT_SHADER,
  NODE_VERTEX_SHADER,
  compileGl2Program,
  specializeGl2Shader,
  type CompiledGl2Program,
} from './gl2-shaders.js';

export function createEngine(options?: GraphGl2EngineOptions) {
  return createGraphGl2Engine(options);
}
