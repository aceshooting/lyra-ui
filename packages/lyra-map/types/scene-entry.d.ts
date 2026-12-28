import type { CustomLayerInterface, MapFeaturePreparationOptions, MapFeatureRequirements } from '@aceshooting/lyra-map';
import type { MapCustom3dLayer, MapLayerItem, MapLayerPick, MapPosition } from './scene.js';

type NativeSceneLayer = Pick<CustomLayerInterface, 'id' | 'type' | 'renderingMode' | 'render' | 'prerender'> & {
  onAdd?(map: SceneBridgeNativeMap, gl: WebGL2RenderingContext): void;
  onRemove?(map: SceneBridgeNativeMap, gl: WebGL2RenderingContext): void;
};

/** A marker with resolved presentation values; rgba alpha already includes authored opacity. */
export interface SceneMarker {
  readonly id: string;
  readonly position: MapPosition;
  readonly acceptedPositionRevision: number;
  readonly radiusCss: number;
  readonly rgba: readonly [red: number, green: number, blue: number, alpha: number];
}

/** An owned immutable packet; replace its identity whenever accepted input changes. */
export interface SceneRenderInput {
  readonly acceptedSceneRevision: number;
  readonly presentationRevision: number;
  /** Required field; undefined keeps nonempty input pending until allocation is available. */
  readonly allocation: {
    readonly revision: number;
    readonly width: number;
    readonly height: number;
    readonly pixelRatio: number;
    readonly padding: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
  } | undefined;
  readonly reducedMotion: boolean;
  readonly markers: readonly SceneMarker[];
}

/** Marker installation state does not assert completed visibility or whole-scene readiness. */
export interface SceneBridgeStatus {
  readonly state: 'pending' | 'installed' | 'empty' | 'unavailable';
  readonly acceptedSceneRevision: number;
  readonly presentationRevision: number;
  readonly allocationRevision: number | undefined;
  readonly markerInstallationRevision: number;
  readonly code?: 'engine' | 'limit' | 'render' | 'context-lost';
}

/** Callbacks are synchronous; capture returns the same packet identity until it is replaced. */
export interface SceneBridgeHost {
  readonly signal: AbortSignal;
  readonly isCurrent: () => boolean;
  readonly captureRenderInput: () => SceneRenderInput;
  readonly subscribeRenderInput: (changed: () => void) => () => void;
  readonly onState: (status: SceneBridgeStatus) => void;
  readonly onError: (code: NonNullable<SceneBridgeStatus['code']>) => void;
}

/** The public native map operations borrowed by the bridge. */
export interface SceneBridgeNativeMap {
  addLayer(layer: NativeSceneLayer, beforeId?: string): unknown;
  removeLayer(id: string): unknown;
  getLayer(id: string): object | undefined;
  getCanvas(): HTMLCanvasElement;
  isStyleLoaded(): boolean | void;
  /** Required only for qualified completed-frame observations. */
  loaded?(): boolean;
  /** Required only for qualified completed-frame observations. */
  isMoving?(): boolean;
  triggerRepaint(): void;
  getCenter(): { readonly lng: number; readonly lat: number };
  getZoom(): number;
  getPitch(): number;
  getBearing(): number;
  getTerrain(): { readonly source: string } | null;
  getProjection(): unknown;
  /**
   * The scene also asks for `webglcontextlost` and `webglcontextrestored`. A map that throws on either name still
   * works: the scene then only hears of context loss from the canvas.
   */
  on(type: 'move' | 'resize' | 'terrain' | 'projectiontransition' | 'sourcedata' | 'data' | 'dataloading' | 'styledata' | 'style.load' | 'render',
    listener: (event: { readonly sourceId?: string }) => void): unknown;
  off(type: 'move' | 'resize' | 'terrain' | 'projectiontransition' | 'sourcedata' | 'data' | 'dataloading' | 'styledata' | 'style.load' | 'render',
    listener: (event: { readonly sourceId?: string }) => void): unknown;
  prepareFeatures?(requirements: MapFeatureRequirements, options?: MapFeaturePreparationOptions): Promise<void>;
}

/** Lifecycle controls; native rendering and resource authority remain internal. */
export interface SceneBridge {
  /** Call before replacing the native map style. */
  invalidateStyle(): void;
  requestFrame(): void;
  setVisible(visible: boolean): void;
  /** Idempotent; call before removing the native map. */
  dispose(): void;
}

export type SceneCompletionPhase = 'pending' | 'resolved' | 'unavailable';
export type SceneCompletionToken = object;

/** Detached canonical geography; source capabilities never cross this boundary. */
export interface SceneCompletionTarget {
  readonly token: SceneCompletionToken;
  readonly acceptedPositionRevision: number;
  readonly position: {
    readonly lngLat: readonly [number, number];
    readonly altitude: number;
    readonly altitudeReference: 'sea-level' | 'terrain';
  };
}
export interface SceneCompletionMember {
  readonly id: string;
  readonly kind: 'marker' | 'path' | 'arc' | 'model';
  readonly rowToken: SceneCompletionToken;
  readonly target: SceneCompletionTarget | undefined;
}
/** Exhaustive accepted membership paired with the exact marker render input object. */
export interface SceneCompletionInput {
  readonly publicationToken: SceneCompletionToken;
  readonly stateToken: SceneCompletionToken;
  readonly phase: SceneCompletionPhase;
  readonly acceptedSceneRevision: number;
  readonly renderInput: SceneRenderInput;
  readonly members: readonly SceneCompletionMember[];
}
export interface SceneCompletionCameraFacts {
  readonly latitude: number;
  readonly zoom: number;
  readonly pitch: number;
  readonly explicitBounds: boolean;
  readonly explicitZoomLimits: boolean;
  readonly nativeBounds: boolean;
  readonly nativeMinZoom: number;
  readonly nativeMaxZoom: number;
  readonly terrain: boolean;
  readonly canPan: boolean;
  readonly canObserveMotion: boolean;
  readonly canStop: boolean;
  readonly moving: boolean;
  readonly hasProjection: boolean;
}
export interface SceneCompletionHost {
  captureInput(): SceneCompletionInput;
  subscribeInput(changed: () => void): () => void;
  claimPaintSerial(expected: SceneCompletionInput): number | undefined;
  captureCameraFacts(expected: SceneCompletionInput): SceneCompletionCameraFacts | undefined;
}
export interface SceneBridgeCameraProfile extends SceneCompletionCameraFacts {
  readonly width: number;
  readonly height: number;
  readonly nativeControlTransition: number;
  readonly padding: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
}
export interface SceneBridgeCompletedFrame {
  readonly stamp: {
    readonly ownerToken: object;
    readonly contextEpoch: number;
    readonly styleRevision: number;
    readonly samplingViewRevision: number;
    readonly layoutRevision: number;
    readonly allocationRevision: number;
    readonly acceptedSceneRevision: number;
    readonly installedSceneRevision: number;
    readonly placementRevision: number;
    readonly paintRevision: number;
    readonly paintFrameSerial: number;
  };
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  readonly padding: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
  readonly projectionTransition: number;
  readonly cameraProfile: SceneBridgeCameraProfile | undefined;
}
export interface SceneBridgeTargetProjection {
  readonly acceptedPositionRevision: number;
  readonly status: 'resolved' | 'terrain-pending' | 'terrain-unavailable' | 'model-pending' |
    'visibility-pending' | 'clipped' | 'occluded' | 'unavailable';
  readonly point?: readonly [number, number];
  readonly visible: boolean;
}
/** Observes genuine completed work; a port's existence does not establish native scope support. */
export interface SceneCompletionPort {
  watchTarget(id: string): () => void;
  subscribeCompletedFrames(listener: (frame: SceneBridgeCompletedFrame) => void): () => void;
  projectTarget(frame: SceneBridgeCompletedFrame, id: string): SceneBridgeTargetProjection | undefined;
  current(frame: SceneBridgeCompletedFrame, id: string, targetToken: SceneCompletionToken): boolean;
  requestFrame(): void;
}
export interface SceneBridgeWithCompletion extends SceneBridge {
  readonly completion: SceneCompletionPort;
}
export interface SceneBridgeHostWithCompletion extends SceneBridgeHost {
  readonly completion: SceneCompletionHost;
}

export declare function createSceneBridge(map: SceneBridgeNativeMap, host: SceneBridgeHostWithCompletion): SceneBridgeWithCompletion;
export declare function createSceneBridge(map: SceneBridgeNativeMap, host: SceneBridgeHost): SceneBridge;

/** `ready` follows the first completed frame of a mount epoch; it does not assert visible pixels. */
export type SceneLayerState = 'loading' | 'ready' | 'unavailable';
/** `invalid` descriptor, `engine` installation, `render` callback failure, lost WebGL context, or a layer report. */
export type SceneLayerCode = 'invalid' | 'engine' | 'render' | 'context-lost' | 'terrain' | 'resource';
export interface SceneLayerHost {
  /** Aborting disposes the layer. */
  readonly signal: AbortSignal;
  readonly onState?: (state: SceneLayerState, code?: SceneLayerCode) => void;
  /** Read once per frame; falls back to `(prefers-reduced-motion: reduce)` when omitted. */
  readonly reducedMotion?: () => boolean;
}
/** The native map operations borrowed by a custom scene layer. */
export interface SceneLayerNativeMap extends Pick<SceneBridgeNativeMap, 'addLayer' | 'removeLayer' | 'getLayer' | 'getCanvas' |
  'isStyleLoaded' | 'triggerRepaint' | 'getCenter' | 'getZoom' | 'on' | 'off' | 'prepareFeatures'> {
  getTerrain?(): object | null;
  /** Displayed terrain height in meters, including exaggeration, or null while unavailable. */
  queryTerrainElevation?(lngLat: [number, number]): number | null;
  getPixelRatio?(): number;
}
export interface SceneLayer {
  /** Call before replacing the native map style; the next `style.load` or `styleReady()` remounts. */
  invalidateStyle(): void;
  /** The replacement style finished loading without a native `style.load` event. */
  styleReady(): void;
  requestFrame(): void;
  setVisible(visible: boolean): void;
  /** Forwards hovered/focused item identifiers to the current instance and replays across remounts. */
  setInteraction(state: { readonly hoveredId?: string; readonly focusedId?: string }): void;
  /** Asks the current instance; a newer view, epoch or removal resolves null. */
  pick(point: readonly [x: number, y: number]): Promise<MapLayerPick | null>;
  items(): readonly MapLayerItem[];
  /** Idempotent; disposes the current instance and removes the native layer. */
  dispose(): void;
}
/**
 * Installs a trusted custom 3D layer through the native custom-layer support. Each mount epoch (first
 * install, style replacement, context restoration) calls `layer.create()` for a fresh instance and
 * disposes the previous one; after a lost context, `dispose()` runs without GL work.
 */
export declare function createSceneLayer(map: SceneLayerNativeMap, layer: MapCustom3dLayer, host: SceneLayerHost): SceneLayer;
