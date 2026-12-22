import { defineConfig, type Plugin } from 'vite';
import * as lyraMap from '@aceshooting/lyra-map';
import { Map, Style, addProtocol, removeProtocol, prepareStyle, type MapFeatureRequirements } from '@aceshooting/lyra-map';
import {
  createPmtilesProtocolHandler,
  parsePmtilesUrl,
  registerPmtilesProtocol,
  PmtilesProtocolError,
  DEFAULT_PMTILES_PROTOCOL,
  DEFAULT_MAX_TILE_BYTES,
  DEFAULT_MAX_TILEJSON_BYTES,
  type PmtilesArchive,
  type PmtilesProtocolRegistration,
  type ParsedPmtilesUrl
} from '@aceshooting/lyra-map/pmtiles';
import { NavigationControl } from '@aceshooting/lyra-map/controls/navigation';
import { lyraMapWorkerPlugin, workerBridgeToken } from '@aceshooting/lyra-map/vite';
import { createSceneBridge, type SceneBridge, type SceneBridgeHost, type SceneBridgeNativeMap,
  type SceneRenderInput, type SceneMarker, type SceneBridgeStatus, createSceneLayer, type SceneLayer, type SceneLayerHost,
  type SceneLayerNativeMap, type SceneLayerState, type SceneLayerCode, type MapCustom3dLayer, type MapLayerContext,
  type MapLayerFrame, type MapLayerInstance, type MapLayerItem, type MapLayerPick, type MapPosition } from '@aceshooting/lyra-map/scene';
// @ts-expect-error The optional entry exports the bridge factory, not resource allocation helpers.
import { planSceneAllocations } from '@aceshooting/lyra-map/scene';
// @ts-expect-error Ledger construction remains an internal implementation detail.
import { createSceneResourceLedger } from '@aceshooting/lyra-map/scene';
// @ts-expect-error The public entry does not export a projection origin implementation.
import { projectionOriginFor } from '@aceshooting/lyra-map/scene';
// @ts-expect-error Snapshot compiler implementation is not a scene entry runtime export.
import { compileProjectionSnapshot } from '@aceshooting/lyra-map/scene';
// @ts-expect-error Projection evaluation implementation is not a scene entry runtime export.
import { evaluateSceneProjection } from '@aceshooting/lyra-map/scene';
// @ts-expect-error Chart evaluation implementation is not a scene entry runtime export.
import { evaluateSceneChartBoundary } from '@aceshooting/lyra-map/scene';
void [planSceneAllocations, createSceneResourceLedger, projectionOriginFor, compileProjectionSnapshot,
  evaluateSceneProjection, evaluateSceneChartBoundary];

declare const map: Map;
declare const style: Style;
const requirements: MapFeatureRequirements = {
  sources: { points: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
  layers: [{ id: 'points', source: 'points', type: 'circle' }]
};
const ready: Promise<void> = map.prepareFeatures(requirements, { signal: new AbortController().signal });
const added: Promise<Map> = map.addPreparedFeatures({
  sources: requirements.sources, layers: [{ layer: { id: 'prepared', type: 'circle', source: 'points' } }]
});
const synchronous: Map = map.addSource('sync', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
const warmed: Promise<void> = prepareStyle({ version: 8, sources: {}, layers: [] });
const changed: Promise<boolean> = style.setState({ version: 8, sources: {}, layers: [] });
map.addControl(new NavigationControl());
const workerPlugin = lyraMapWorkerPlugin() satisfies Plugin;
workerPlugin.config().build.modulePreload satisfies false;
defineConfig({ plugins: [workerPlugin] });
void [ready, added, synchronous, warmed, changed];

declare const sceneMap: SceneBridgeNativeMap;
declare const mapWithoutPreparation: Omit<Map, 'prepareFeatures' | 'addPreparedFeatures'>;
declare const sceneHost: SceneBridgeHost;
declare const sceneInput: SceneRenderInput;
declare const sceneMarker: SceneMarker;
declare const sceneStatus: SceneBridgeStatus;
const sceneBridge: SceneBridge = createSceneBridge(sceneMap, sceneHost);
const onNativeRender = () => { sceneBridge.requestFrame(); };
sceneMap.on('render', onNativeRender);
sceneMap.off('render', onNativeRender);
createSceneBridge(map, sceneHost);
createSceneBridge(mapWithoutPreparation, sceneHost);
sceneBridge.requestFrame();
sceneBridge.setVisible(false);
sceneBridge.invalidateStyle();
sceneBridge.dispose();
// @ts-expect-error Native authority is not part of the scene bridge lifecycle port.
sceneBridge.authority;
// @ts-expect-error A caller cannot run arbitrary GL work through the scene bridge.
sceneBridge.run(() => {});
void [sceneInput, sceneMarker, sceneStatus];

const markerInput: SceneMarker = { id: 'marker', position: { lngLat: [6, 49] },
  acceptedPositionRevision: 1, radiusCss: 6, rgba: [0.2, 0.4, 0.8, 0.5] };
const pendingInput: SceneRenderInput = { acceptedSceneRevision: 1, presentationRevision: 1,
  allocation: undefined, reducedMotion: false, markers: [markerInput] };
// @ts-expect-error The allocation field is required even while its value is unavailable.
const missingAllocation: SceneRenderInput = { acceptedSceneRevision: 1, presentationRevision: 1,
  reducedMotion: false, markers: [] };
// @ts-expect-error Presentation resolves a complete RGBA tuple before publishing a marker.
const missingAlpha: SceneMarker['rgba'] = [0.2, 0.4, 0.8];
void [pendingInput, missingAllocation, missingAlpha];

// The custom 3D layer bridge accepts the native map and a trusted factory.
const customLayer: MapCustom3dLayer = {
  id: 'cone', label: 'Coverage cone',
  create(context: MapLayerContext): MapLayerInstance {
    const origin = context.geographic.frameFor({ lngLat: [6, 49], altitude: 100 });
    return {
      render(frame: MapLayerFrame) { frame.geographic.shader(origin); },
      dispose() { void context.gl.isContextLost(); },
      pick: async (): Promise<MapLayerPick | null> => null
    };
  }
};
const sceneLayerHost: SceneLayerHost = { signal: new AbortController().signal,
  onState(state: SceneLayerState, code?: SceneLayerCode) { void [state, code]; } };
const sceneLayer: SceneLayer = createSceneLayer(map, customLayer, sceneLayerHost);
const picked: Promise<MapLayerPick | null> = sceneLayer.pick([1, 2]);
sceneLayer.invalidateStyle(); sceneLayer.styleReady(); sceneLayer.setVisible(true); sceneLayer.requestFrame();
const layerItems: readonly MapLayerItem[] = sceneLayer.items();
const position: MapPosition = { lngLat: [0, 0], altitudeReference: 'terrain' };
declare const layerMap: SceneLayerNativeMap;
createSceneLayer(layerMap, customLayer, { signal: new AbortController().signal });
// @ts-expect-error A layer descriptor needs an accessible label.
createSceneLayer(map, { id: 'x', create: customLayer.create }, sceneLayerHost);
sceneLayer.dispose();
void [picked, layerItems, position];

import { createFakeMap, FakeMarker, createFakeLyraMapHost } from '@aceshooting/lyra-map/testing';
const fake = createFakeMap({ center: [2, 45], zoom: 4 });
new FakeMarker().setLngLat(fake.getCenter()).addTo(fake);
const fakeHost = createFakeLyraMapHost({ document, map: fake });
document.body.append(fakeHost);
fakeHost.addEventListener('lr-map-draw-complete', () => fakeHost.closeAnchor());
void fake.prepareFeatures({ layers: [] }, { signal: new AbortController().signal });
const bridgeToken: '__LYRA_MODULAR_WORKER_BRIDGE__' = workerBridgeToken;
void bridgeToken;

// Domain descriptor interfaces have named fields and do not require a string index signature.
interface SourceDescriptor { readonly id: string; readonly source: { readonly data: unknown } }
interface LayerDescriptor { readonly layer: { readonly id: string }; readonly interactive?: boolean }
interface OverlayGroup {
  readonly sources?: readonly SourceDescriptor[] | undefined;
  readonly layers?: readonly LayerDescriptor[] | undefined;
}
declare const group: OverlayGroup;
fakeHost.setOverlayGroup('selection', group);
const typedHost = createFakeLyraMapHost<OverlayGroup>({ document });
typedHost.setOverlayGroup('selection', group);
const selectedLayer: string | undefined = typedHost.overlays.layers?.[0]?.layer.id;
void selectedLayer;

const parsedPmtiles: ParsedPmtilesUrl = parsePmtilesUrl('pmtiles://https://tiles.example.com/world.pmtiles/2/1/3', {
  allowedOrigins: ['https://tiles.example.com']
});
const archive: PmtilesArchive = {
  async getHeader() { return { minZoom: 0, maxZoom: 14 }; },
  async getZxy() { return { data: new ArrayBuffer(0) }; }
};
const pmtilesHandler = createPmtilesProtocolHandler({
  allowedOrigins: ['https://tiles.example.com'],
  getArchive: () => archive
});
addProtocol(DEFAULT_PMTILES_PROTOCOL, pmtilesHandler);
removeProtocol(DEFAULT_PMTILES_PROTOCOL);
const pmtilesRegA: PmtilesProtocolRegistration = registerPmtilesProtocol(lyraMap, {
  allowedOrigins: ['https://tiles.example.com'],
  maxTileBytes: DEFAULT_MAX_TILE_BYTES,
  maxTileJsonBytes: DEFAULT_MAX_TILEJSON_BYTES,
  getArchive: () => archive
});
const pmtilesRegB: PmtilesProtocolRegistration = registerPmtilesProtocol({ addProtocol, removeProtocol }, {
  baseUrl: 'https://app.example.com/',
  getArchive: () => archive
});
pmtilesRegA.dispose();
pmtilesRegB.dispose();
void [parsedPmtiles, PmtilesProtocolError];
