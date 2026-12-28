import { createGraphGl2Engine, type GraphGl2EngineOptions } from './graph-gl2-engine.js';

export {
  createGraphGl2Engine,
  type GraphGl2Appearance,
  type GraphGl2Data,
  type GraphGl2DecorationData,
  type GraphGl2Engine,
  type GraphGl2EngineOptions,
  type GraphGl2NodeLabelsMode,
  type GraphGl2SpatialAppearance,
} from './graph-gl2-engine.js';

export function createEngine(options?: GraphGl2EngineOptions) {
  return createGraphGl2Engine(options);
}
