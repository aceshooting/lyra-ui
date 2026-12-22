export { snapshotSceneModels } from './admission.js';
export {
  BorrowedRendererConstructionError,
  createBorrowedRendererEpoch,
  type BorrowedRendererEpoch,
  type BorrowedThreeHost,
} from './borrowed-renderer.js';
export {
  deriveModelLighting,
  type MapModelLighting,
  type MapModelLightingInput,
} from './camera-lighting.js';
export {
  createMapModelChannelWork,
  prepareMapModelChannels,
  type MapModelChannelInput,
  type MapModelChannelLimits,
  type MapModelChannelOptions,
  type MapModelPhysicalPrimitive,
  type MapModelPlacement,
  type MapModelPrimitiveKind,
  type PreparedMapModelChannels,
} from './model-geometry-channels.js';
export {
  patchModelMaterialShader,
  validateModelMaterialChannels,
  type MapGeographicShader,
  type MapModelMaterialChannelProfile,
  type MapModelMaterialInput,
  type MapModelShaderSource,
  type PatchedMapModelMaterialShader,
} from './model-material-adapter.js';
export {
  createModelPlacementTransform,
  normalizeOrientation,
  placeModelVertex,
  type ModelPlacementTransform,
} from './model-placement.js';
export {
  createOwnedGlEpoch,
  type GlHandleKind,
  type GlHandleSnapshot,
  type OwnedGlBudget,
  type OwnedGlEpoch,
  type OwnedGlEpochOptions,
  type OwnedGlLease,
  type ThreeGlEntry,
  type ThreePaintTarget,
} from './owned-gl-context.js';
export { createSceneResourceLedger } from './resource-ledger.js';
export type {
  AdmittedSceneModel,
  MapMatrix,
  MapQuaternion,
  MapVector3,
  ModelPlacementOptions,
  SceneAllocation,
  SceneReservation,
  SceneResourceLedger,
} from './types.js';
export {
  instantiatePreparedModel,
  prepareModelAsset,
  type ModelInstance,
  type ModelPreparationBudget,
  type ModelStorageLease,
  type ModelStorageReceipt,
  type ModelStorageRequest,
  type PreparedModelAsset,
} from '../model/model-asset.js';
export type {
  ModelAttributeDescriptor,
  ModelGeometryDescriptor,
  ModelMaterialDescriptor,
  ModelTextureDescriptor,
} from '../model/model-prepared-types.js';
