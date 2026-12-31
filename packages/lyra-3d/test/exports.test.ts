import {
  LYRA_3D_CONTRACT,
  createLyra3dViewport,
  fitOrbitCamera,
  resolveLyra3dStyle,
  startLyra3dTask,
  zoomAt,
  type Lyra3dEngine,
  type Lyra3dEngineModule,
  type Lyra3dHost,
  type Lyra3dOrbitCamera,
  type Lyra3dStyle,
  type Lyra3dZoomAnchor,
} from '@aceshooting/lyra-3d/core';

declare const container: HTMLElement;
declare const host: Lyra3dHost;
declare const style: Lyra3dStyle;

const contract: 1 = LYRA_3D_CONTRACT;
const zoomAnchor: Lyra3dZoomAnchor = 'pointer';
const viewport = createLyra3dViewport(container, host, { wheelZoom: (event) => event.ctrlKey, zoomAnchor });
const camera: Lyra3dOrbitCamera = fitOrbitCamera(null, { width: viewport.width, height: viewport.height });
const zoomedCamera: Lyra3dOrbitCamera = zoomAt(camera, 0.8, { x: 10, y: 20 }, { width: viewport.width, height: viewport.height });
viewport.transitionTo(zoomedCamera);
// @ts-expect-error zoomAnchor accepts only 'pointer' or 'center'.
const badZoomAnchor: Lyra3dZoomAnchor = 'origin';
void badZoomAnchor;
const pointSize: number = resolveLyra3dStyle(style).pointSize;
const task = startLyra3dTask({
  input: { steps: 1 },
  kernel: () => ({ step: () => ({ done: true, output: new Float32Array(1) }) }),
  onOutput: (output: Float32Array, done: boolean) => void [output, done],
});
task.stop();

const engineModule: Lyra3dEngineModule<{ readonly count: number }, Lyra3dOrbitCamera> = {
  createEngine(): Lyra3dEngine<{ readonly count: number }, Lyra3dOrbitCamera> {
    return {
      contract: LYRA_3D_CONTRACT,
      mount: async () => undefined,
      setData: () => undefined,
      setStyle: () => undefined,
      setCamera: () => undefined,
      resize: () => undefined,
      dispose: () => undefined,
    };
  },
};
void [contract, pointSize, engineModule];

import { createEngine as createGraphEngine, type GraphEngineData, type GraphLayoutInput, type GraphSpatialAppearance } from '@aceshooting/lyra-3d/graph';
const graphModule: Lyra3dEngineModule<GraphEngineData, Lyra3dOrbitCamera> = { createEngine: createGraphEngine };
const graphLayout: GraphLayoutInput = { nodeCount: 1, source: new Uint32Array(0), target: new Uint32Array(0) };
const graphAppearance: GraphSpatialAppearance | undefined = ({ ...graphLayout } as GraphEngineData).spatialAppearance;
void [graphModule, graphAppearance];

import { createEngine as createGraphGl2Engine, type GraphGl2Data, type GraphGl2SpatialAppearance } from '@aceshooting/lyra-3d/graph-gl2';
const graphGl2Module: Lyra3dEngineModule<GraphGl2Data, Lyra3dOrbitCamera> = { createEngine: createGraphGl2Engine };
const graphGl2Centered = createGraphGl2Engine({ wheelZoom: () => true, zoomAnchor: 'center' });
void [graphGl2Module, graphGl2Centered];
const gl2Appearance: GraphGl2SpatialAppearance = { sizeUnits: 'world' };
// @ts-expect-error Custom node meshes need the /graph engine.
const gl2Meshes: GraphGl2Data = { nodeCount: 1, source: new Uint32Array(), target: new Uint32Array(), spatialAppearance: { nodeMeshes: [null] } };
void [gl2Appearance, gl2Meshes];

import { createEngine as createPointsEngine, type PointsEngineData } from '@aceshooting/lyra-3d/points';
const pointsModule: Lyra3dEngineModule<PointsEngineData, Lyra3dOrbitCamera> = { createEngine: createPointsEngine };
void pointsModule;

import { createEngine as createPanoramaEngine, type PanoramaData, type PanoramaCamera } from '@aceshooting/lyra-3d/panorama';
const panoramaModule: Lyra3dEngineModule<PanoramaData, PanoramaCamera> = { createEngine: createPanoramaEngine };
void panoramaModule;

import { createEngine as createModelEngine, type ModelEngineData } from '@aceshooting/lyra-3d/model';
const modelModule: Lyra3dEngineModule<ModelEngineData, Lyra3dOrbitCamera> = { createEngine: createModelEngine };
void modelModule;

import {
  Lyra3dXrError,
  isLyra3dXrSupported,
  type Lyra3dXrErrorCode,
  type Lyra3dXrOptions,
  type Lyra3dXrPresentation,
  type Lyra3dXrState,
} from '@aceshooting/lyra-3d/xr';

const xrSupport: Promise<boolean> = isLyra3dXrSupported();
const xrStates: readonly Lyra3dXrState[] = ['ready', 'requesting', 'presenting', 'ending', 'disposed'];
const xrCodes: readonly Lyra3dXrErrorCode[] = ['unavailable', 'not-allowed', 'busy', 'unsupported-scene', 'context-lost', 'failed', 'aborted'];
const xrOptions: Lyra3dXrOptions = { onStateChange: (state: Lyra3dXrState) => { void state; } };
const xrErrorCode: Lyra3dXrErrorCode = new Lyra3dXrError('aborted').code;
const xrPresentation: Lyra3dXrPresentation = {
  state: 'ready', enter: async () => undefined, exit: async () => undefined, dispose: () => undefined,
};
const xrEntry: Promise<void> = xrPresentation.enter();
const xrExit: Promise<void> = xrPresentation.exit();
const xrDispose: void = xrPresentation.dispose();
const xrEngine = createPointsEngine();
if (xrEngine.prepareXrPresentation) {
  const preparation: Promise<Lyra3dXrPresentation> = xrEngine.prepareXrPresentation(xrOptions);
  void preparation;
}

// @ts-expect-error Native request features are not presentation options.
const xrNativeOptions: Lyra3dXrOptions = { requiredFeatures: ['local-floor'] };
// @ts-expect-error The lifecycle is a closed platform-independent vocabulary.
const xrInvalidState: Lyra3dXrState = 'active';
// @ts-expect-error Native sessions are not exposed by a prepared presentation.
const xrSession = xrPresentation.session;
// @ts-expect-error Native renderers are not exposed by a prepared presentation.
const xrRenderer = xrPresentation.renderer;
// @ts-expect-error Failure codes are closed rather than arbitrary platform messages.
const xrInvalidCode: Lyra3dXrErrorCode = 'NotAllowedError';
void [xrSupport, xrStates, xrCodes, xrErrorCode, xrEntry, xrExit, xrDispose,
  xrNativeOptions, xrInvalidState, xrSession, xrRenderer, xrInvalidCode];

import {
  BorrowedRendererConstructionError,
  createBorrowedRendererEpoch,
  createMapModelChannelWork,
  createModelPlacementTransform,
  createOwnedGlEpoch,
  createSceneResourceLedger,
  deriveModelLighting,
  instantiatePreparedModel,
  normalizeOrientation,
  patchModelMaterialShader,
  placeModelVertex,
  prepareMapModelChannels,
  prepareModelAsset,
  snapshotSceneModels,
  validateModelMaterialChannels,
  type AdmittedSceneModel,
  type BorrowedRendererEpoch,
  type BorrowedThreeHost,
  type MapGeographicShader,
  type MapModelLighting,
  type MapModelLightingInput,
  type MapModelMaterialChannelProfile,
  type MapModelMaterialInput,
  type MapQuaternion,
  type MapVector3,
  type ModelInstance,
  type ModelPlacementTransform,
  type ModelPreparationBudget,
  type OwnedGlBudget,
  type OwnedGlEpoch,
  type PatchedMapModelMaterialShader,
  type PreparedMapModelChannels,
  type PreparedModelAsset,
  type SceneResourceLedger,
} from '@aceshooting/lyra-3d/map';

const admittedModels: readonly AdmittedSceneModel[] = snapshotSceneModels([]);
const orientation: MapQuaternion = normalizeOrientation([0, 0, 0, 1]);
const placementTransform: ModelPlacementTransform = createModelPlacementTransform({ metersPerUnit: 1, orientation });
const placedPoint: MapVector3 = placeModelVertex([1, 2, 3], { metersPerUnit: 1 });
const ledger: SceneResourceLedger = createSceneResourceLedger({ bytes: 1024 });
declare const lightingInput: MapModelLightingInput;
const lighting: MapModelLighting = deriveModelLighting(lightingInput);
declare const mapBudget: ModelPreparationBudget;
declare const modelAsset: PreparedModelAsset;
declare const modelInstance: ModelInstance;
const assetPromise: Promise<PreparedModelAsset> = prepareModelAsset({ format: 'gltf', bytes: new Uint8Array([1]) }, { budget: mapBudget, execution: 'local' });
const instancePromise: Promise<ModelInstance> = instantiatePreparedModel(modelAsset, { budget: mapBudget });
const channelWork = createMapModelChannelWork({ instance: modelInstance, placement: { metersPerUnit: 1 }, budget: mapBudget, limits: { vertices: 10, indices: 10 } });
const channelsPromise: Promise<PreparedMapModelChannels> = prepareMapModelChannels(modelAsset, { metersPerUnit: 1 }, { budget: mapBudget, limits: { vertices: 10, indices: 10 } });
declare const materialInput: MapModelMaterialInput;
const materialProfile: MapModelMaterialChannelProfile = validateModelMaterialChannels(materialInput);
declare const geoShader: MapGeographicShader;
const patchedShader: PatchedMapModelMaterialShader = patchModelMaterialShader({ vertexShader: '', fragmentShader: '' }, geoShader, materialProfile);
declare const borrowedHost: BorrowedThreeHost;
declare const glBudget: OwnedGlBudget;
const borrowedEpoch: BorrowedRendererEpoch = createBorrowedRendererEpoch(borrowedHost, glBudget);
const glEpoch: OwnedGlEpoch = createOwnedGlEpoch({ epoch: 1, gl: borrowedHost.gl, canvas: borrowedHost.canvas, isCurrent: () => true, budget: glBudget });
const constructionError: BorrowedRendererConstructionError = new BorrowedRendererConstructionError(borrowedEpoch);
void [admittedModels, placementTransform, placedPoint, ledger, lighting, assetPromise, instancePromise,
  channelWork, channelsPromise, patchedShader, glEpoch, constructionError];
