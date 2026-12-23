import type { Feature } from 'geojson';
import {
  getOwnDataDescriptor,
  isPlainDataRecord,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
  readOwnDataValue,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { isAbortError } from '../../../internal/resource-loader.js';
import type { MapLibreMapCapability } from './map-loader.js';
import { mapOwnValue } from './map-readers.js';
import { extendExtentWithGeoJson } from './map-camera.js';
import { isFiniteCoordinate } from './map-fit.js';
import { MapPaintBatch } from './map-paint-batch.js';
import type { MapCameraController } from './map-camera-controller.js';
import type { MapLayerPaint } from './map-layer-paint.js';
import { admitMapHitRules, mapLayerHittable, queryMapHit, type MapHitRule } from './map-hit-test.js';
import {
  MapFeatureStateRouter,
  type MapFeatureStateRoute,
  type LyraMapFeatureOrigin,
} from './map-feature-state-router.js';
import {
  projectMapBasemapInteractions,
  expandMapStyleLayerTargets,
  type LyraMapInteractionOptions,
  type CanonicalMapInteraction,
} from './map-interaction-options.js';
import { loadMapOwnedFeatureRuntime } from './map-feature-loader.js';
import type { MapOwnedFeatureInput } from './map-owned-feature-input.js';
import type { MapOwnedOverlaySnapshot, LyraMapOverlayLayer } from './map-overlay-admission.js';
import type { MapLayerOrderGroup } from './map-layer-order.js';
import type { buildMapExternalLayers } from './map-external-layer-builder.js';
import type { LyraMapStyleOverride } from './map-style-override-admission.js';
import type { MapBasemapOrderDraft } from './map-basemap-order.js';
import type { CanonicalMapDataLayer, CanonicalMapExternalLayer } from './map-data-layer-model.js';
import { isRuntimeArray } from './map-descriptor-values.js';
import { NO_OWNED_FEATURES, ownedFeaturesRequested, UNPROJECTED_MAP_VALUE } from './map-layer-inputs.js';
import { resolvedLayerColor } from './map-paint-color.js';
import { buildDerivedChoroplethLegend } from './map-choropleth-legend.js';
import {
  clearPaintColorCache,
  DATA_LAYER_SUFFIXES,
  dataLayerShape,
  generatedLayersEngine,
  QUERYABLE_DATA_LAYER_SUFFIXES,
  refreshThemePaintBatch,
  resolveStyleOverride,
} from './map-generated-layers-engine.js';
import * as choroplethEngine from './map-choropleth.js';
import * as geometryEngine from './map-geometry-layers.js';
import type { MapLayerIdentityDraft } from './map-generated-layers.js';
import type { MapFeatureBindings } from './map-feature-bindings.js';
import type { AppliedMapInteraction, MapPointerInteraction } from './map-pointer-interaction.js';
import type { MapResourceTransaction } from './map-resource-transaction.js';
import type { LyraMapFeature, LyraMapFeatureHit, LyraMapImage, LyraMapOverlays, LyraMapOverlayGroup } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

type EngineSession = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'drawing' | 'engine' | 'fill' | 'layers' | 'model' | 'paint' | 'pointer' | 'readiness' | 'resources'
  | 'state' | 'symbols' | 'trackFeatureLoad' | 'view'>;

const MAX_FEATURE_COORDINATES = 100_000;
const GEOMETRY_TYPES = new Set(['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon']);

function detachedGeometry(geometry: unknown): Feature['geometry'] | null {
  let budget = MAX_FEATURE_COORDINATES;
  let containers = MAX_FEATURE_COORDINATES;
  const elements = (value: unknown, map: (entry: unknown) => unknown, limit?: number): readonly unknown[] => {
    if (!isRuntimeArray(value) || --containers < 0) throw new TypeError('geometry');
    const length = readOwnArrayLength(value);
    if (length === undefined || (limit !== undefined && length > limit)) throw new TypeError('geometry');
    const copy: unknown[] = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = getOwnDataDescriptor(value, String(index));
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) throw new TypeError('geometry');
      copy.push(map(descriptor.value));
    }
    return Object.freeze(copy);
  };
  const positions = (value: unknown, depth: number): unknown => {
    if (depth === 0) {
      const length = isRuntimeArray(value) ? readOwnArrayLength(value) : undefined;
      if (length === undefined || length < 2 || length > 4 || (budget -= length) < 0) throw new TypeError('geometry');
      return elements(value, entry => {
        if (typeof entry !== 'number' || !Number.isFinite(entry)) throw new TypeError('geometry');
        return entry;
      });
    }
    return elements(value, entry => positions(entry, depth - 1));
  };
  const one = (value: unknown, nested: boolean): Feature['geometry'] => {
    const type = mapOwnValue(value, 'type') ?? (value as { type?: unknown } | null)?.type;
    if (type === 'GeometryCollection' && !nested) {
      const members = (value as { geometries?: unknown }).geometries;
      return Object.freeze({ type, geometries: elements(members, member => one(member, true)) }) as Feature['geometry'];
    }
    if (typeof type !== 'string' || !GEOMETRY_TYPES.has(type)) throw new TypeError('geometry');
    const depth = type === 'Point' ? 0 : type === 'MultiPoint' || type === 'LineString' ? 1
      : type === 'MultiPolygon' ? 3 : 2;
    return Object.freeze({ type, coordinates: positions((value as { coordinates?: unknown }).coordinates, depth) }) as Feature['geometry'];
  };
  try { return one(geometry, false); } catch { return null; }
}

function detachedMapFeature(raw: unknown, hit: LyraMapFeatureHit): LyraMapFeature {
  let geometry: unknown;
  try { geometry = (raw as { geometry?: unknown } | null)?.geometry; } catch { geometry = undefined; }
  return Object.freeze({ type: 'Feature', ...(hit.id === undefined ? {} : { id: hit.id }), properties: hit.properties,
    geometry: detachedGeometry(geometry) }) as LyraMapFeature;
}

interface MapInteractionLookup {
  readonly rules: readonly AppliedMapInteraction[];
  readonly dataLayers: readonly CanonicalMapDataLayer[];
  readonly externalLayers: readonly CanonicalMapExternalLayer[];
  readonly byLayer: ReadonlyMap<string, AppliedMapInteraction>;
  readonly hitRules: readonly MapHitRule[];
  readonly zoomBySource: ReadonlyMap<string, { readonly minZoom: number; readonly maxZoom: number }>;
}

function getInteractionLookup(session: EngineSession, pointer: MapPointerInteraction): MapInteractionLookup {
  const { layers } = session;
  const rules = pointer.interactions, dataLayers = layers.committedDataLayers, externalLayers = layers.committedExternalLayers;
  const cached = pointer.lookupCache as MapInteractionLookup | undefined;
  if (cached && cached.rules === rules && cached.dataLayers === dataLayers && cached.externalLayers === externalLayers) return cached;
  const byLayer = new Map<string, AppliedMapInteraction>();
  for (const rule of rules) if (!byLayer.has(rule.layerId)) byLayer.set(rule.layerId, rule);
  const zoomBySource = new Map<string, { readonly minZoom: number; readonly maxZoom: number }>();
  for (const row of [...dataLayers, ...externalLayers]) if (!zoomBySource.has(row.sourceId)) zoomBySource.set(row.sourceId, row);
  const rawHitRules = rules.map(({ layerId, owner, interactive, priority }) => ({ layerId, owner, interactive, priority }));
  const admitted = admitMapHitRules(rawHitRules);
  const hitRules = admitted.status === 'ready' ? admitted.rules : Object.freeze(rawHitRules);
  const next = Object.freeze({ rules, dataLayers, externalLayers, byLayer, hitRules, zoomBySource });
  pointer.lookupCache = next;
  return next;
}

function queryInteractionHit(
  session: EngineSession,
  map: MapLibreMapCapability,
  pointer: MapPointerInteraction,
  eventPoint: unknown,
  current: () => boolean,
): {
  readonly status: 'hit' | 'none' | 'aborted';
  readonly hit?: LyraMapFeatureHit;
  readonly rule?: AppliedMapInteraction;
  readonly raw?: Feature;
} {
  const rules = pointer.interactions;
  if (rules.length === 0) return { status: 'none' };
  const lookup = getInteractionLookup(session, pointer);
  let features: unknown;
  let zoom = Number.NaN;
  try { zoom = map.getZoom(); } catch { /* An unknown zoom keeps every layer eligible. */ }
  const result = queryMapHit({
    getLayer: id => {
      const layer = map.getLayer(id);
      const rule = lookup.byLayer.get(id);
      const origin = rule?.origin;
      if (origin === 'data-layer' && Number.isFinite(zoom) && rule) {
        const row = lookup.zoomBySource.get(rule.source);
        if (row && (zoom < row.minZoom || zoom >= row.maxZoom)) return undefined;
      }
      return layer && mapLayerHittable(map, id, layer, zoom, origin === 'overlay' || origin === 'basemap') ? layer : undefined;
    },
    queryRenderedFeatures: (point, options) => {
      features = map.queryRenderedFeatures([point.x, point.y], { layers: [...options.layers] });
      return features;
    },
  }, eventPoint as { readonly x: number; readonly y: number }, lookup.hitRules, { current });
  if (!current()) return { status: 'aborted' };
  if (result.status !== 'hit' && result.status !== 'none') return { status: 'aborted' };
  if (result.status !== 'hit') return { status: 'none' };
  const rule = rules === lookup.rules ? lookup.byLayer.get(result.hit.layerId) : rules.find(row => row.layerId === result.hit.layerId);
  if (!rule) return { status: 'aborted' };
  const native = result.hit;
  const target = native.id === undefined ? undefined : session.state.router?.resolve({
    origin: rule.origin, source: rule.source, id: native.id, ...(rule.sourceLayer ? { sourceLayer: rule.sourceLayer } : {}),
  });
  const hit = Object.freeze({
    layerId: native.layerId, origin: rule.origin, source: rule.source, properties: native.properties,
    ...(native.id === undefined ? {} : { id: native.id }), ...(rule.sourceLayer ? { sourceLayer: rule.sourceLayer } : {}),
    ...(target ? { target } : {}),
  });
  const raw = mapOwnValue(features, String(result.featureIndex)) as Feature | undefined;
  return { status: 'hit', hit, rule, raw };
}

function sourceIdentity(source: Readonly<Record<string, unknown>>, layers: readonly string[]): [unknown, string] {
  const data = source['data'];
  if (typeof data !== 'object' || data === null) return [JSON.stringify(source), JSON.stringify(layers)];
  const { data: _data, ...rest } = source;
  return [data, JSON.stringify([rest, layers])];
}

function sourceToken(
  bindings: MapFeatureBindings,
  origin: LyraMapFeatureOrigin,
  source: string,
  data: unknown,
  shape: string,
): object {
  const key = JSON.stringify([origin, source]), previous = bindings.sourceIdentities.get(key);
  if (previous && Object.is(previous.data, data) && previous.shape === shape) return previous.token;
  const token = Object.freeze({}); bindings.sourceIdentities.set(key, { data, shape, token }); return token;
}

function basemapInteractionTargets(bindings: MapFeatureBindings, host: MapHost): readonly (CanonicalMapInteraction & { readonly layerId: string })[] | undefined {
  const opted = projectMapBasemapInteractions(host.interactiveBasemapLayers);
  if (!opted) return undefined;
  return expandMapStyleLayerTargets(opted, bindings.styleLayers, entry => entry)
    .map(({ layerId, entry }) => ({ layerId, interactive: entry.interactive, priority: entry.priority }));
}

function mapStateDefinitions(
  bindings: MapFeatureBindings,
  session: EngineSession,
  host: MapHost,
  owned: MapOwnedOverlaySnapshot,
): readonly MapFeatureStateRoute[] {
  const { pointer, model, drawing } = session;
  const routes: MapFeatureStateRoute[] = [], map = session.map;
  bindings.routingAvailable = true;
  let identityText = 0;
  if (!map) return routes;
  const generation = pointer.generation;
  const current = (): boolean => session.map === map && generation === pointer.generation && host.isConnected;
  const add = (origin: LyraMapFeatureOrigin, source: string, nativeSource: string, data: unknown, shape: string, sourceLayers?: readonly string[]): void => {
    identityText += typeof data === 'string' ? data.length : 0;
    if (routes.length >= 256 || identityText > 1048576) { bindings.routingAvailable = false; return; }
    routes.push({ origin, source, nativeSource, identity: sourceToken(bindings, origin, source, data, shape), ...(sourceLayers ? { sourceLayers } : {}) });
  };
  const choropleth = model.canonicalChoropleth;
  if (choropleth) add('choropleth', choropleth.sourceId, session.fill.sourceId ?? '', choropleth.geojson, 'geojson');
  for (const row of model.canonicalDataLayers) add('data-layer', row.sourceId, session.layers.sourceIds.get(row.sourceId) ?? '', row.geojson, dataLayerShape(row));
  for (const row of model.externalLayers) if (row.sourceLayer) {
    add('data-layer', row.sourceId, session.layers.externalSourceIds.get(row.sourceId) ?? '', JSON.stringify(row.source), row.sourceLayer, [row.sourceLayer]);
  }
  for (const source of owned.sources) {
    if (!bindings.routingAvailable) break;
    const type = source.source['type'];
    const layers = [...new Set(owned.layers.filter(row => row.layer['source'] === source.id)
      .map(row => row.layer['source-layer']).filter((value): value is string => typeof value === 'string'))].sort();
    if (type === 'geojson' || type === 'vector' && layers.length) add('overlay', source.id, source.id, ...sourceIdentity(source.source, layers), type === 'vector' ? layers : undefined);
  }
  const opted = basemapInteractionTargets(bindings, host);
  if (opted?.length && bindings.routingAvailable) {
    const nativeOwned = new Set([...routes.map(route => route.nativeSource), ...owned.sources.map(source => source.id), ...session.layers.externalSourceIds.values(), ...[...session.layers.externalSourceIds.values()].map(id => `${id}-hit-source`), ...(drawing.controller?.sourceId ? [drawing.controller.sourceId] : [])]);
    const style = map.getStyle?.() ?? session.view.activeMapStyle;
    if (!current()) return [];
    const sources = mapOwnValue(style, 'sources');
    const groups = new Map<string, Set<string>>();
    for (const option of opted) {
      const layer = map.getLayer(option.layerId);
      if (!current()) return [];
      const source = mapOwnValue(layer, 'source'), sourceLayer = mapOwnValue(layer, 'source-layer');
      if (!option.interactive || typeof source !== 'string' || nativeOwned.has(source)) continue;
      let group = groups.get(source); if (!group) groups.set(source, group = new Set());
      if (typeof sourceLayer === 'string') group.add(sourceLayer);
    }
    for (const [id, group] of groups) {
      if (!bindings.routingAvailable) break;
      const raw = mapOwnValue(sources, id);
      let snapshot: MapOwnedFeatureInput;
      const admit = loadMapOwnedFeatureRuntime.loaded?.snapshotMapOwnedFeatureInput;
      if (!admit) continue;
      try { snapshot = admit({ overlays: { sources: [{ id, source: raw }], layers: [] }, images: [], styleOverrides: [] }); }
      catch { if (!current()) return []; else continue; }
      if (!current()) return [];
      const source = (snapshot.overlays as MapOwnedOverlaySnapshot).sources[0]?.source;
      const type = source?.['type'], layers = [...group].sort();
      if (source && (type === 'geojson' || type === 'vector' && layers.length)) add('basemap', id, id, ...sourceIdentity(source, layers), type === 'vector' ? layers : undefined);
    }
  }
  return bindings.routingAvailable ? routes : [];
}

function prepareStateRetirement(
  bindings: MapFeatureBindings,
  session: EngineSession,
  host: MapHost,
  owned: MapOwnedOverlaySnapshot,
): void {
  const { pointer } = session;
  const generation = pointer.generation, map = session.map;
  const desired = mapStateDefinitions(bindings, session, host, owned);
  if (generation !== pointer.generation || map !== session.map) return;
  for (const old of bindings.stateRoutes) {
    const next = desired.find(route => route.origin === old.origin && route.source === old.source);
    if (!next || next.identity !== old.identity) bindings.routes?.invalidateNative(old.origin, old.nativeSource);
  }
  const keys = new Set(desired.map(route => JSON.stringify([route.origin, route.source])));
  for (const key of bindings.sourceIdentities.keys()) if (!keys.has(key)) bindings.sourceIdentities.delete(key);
}

function configureMapInteractions(
  bindings: MapFeatureBindings,
  session: EngineSession,
  host: MapHost,
  owned: MapOwnedOverlaySnapshot,
  external: ReturnType<typeof buildMapExternalLayers>,
): void {
  const { pointer, model, fill } = session;
  const generation = pointer.generation, map = session.map;
  const current = (): boolean => generation === pointer.generation && map === session.map && host.isConnected;
  const routes = mapStateDefinitions(bindings, session, host, owned);
  if (!current()) return;
  const router = bindings.router ??= new MapFeatureStateRouter();
  const states = bindings.routes;
  if (states ? states.configure(routes).accepted && router.configure(routes) : router.configure(routes)) bindings.stateRoutes = routes;
  else {
    bindings.routingAvailable = false;
    states?.configure([]); router.configure([]); bindings.stateRoutes = [];
    if (bindings.requested) { session.view.featureStateIssue = true; session.readiness.fail(); }
  }
  const rules: AppliedMapInteraction[] = [];
  const add = (layerId: string, origin: LyraMapFeatureOrigin, source: string, options: LyraMapInteractionOptions, sourceLayer?: string, cluster = false): void => {
    rules.push({ layerId, owner: origin === 'basemap' ? 'basemap' : 'overlay', origin, source,
      interactive: options.interactive ?? true, priority: options.priority ?? 0, ...(sourceLayer ? { sourceLayer } : {}), ...(cluster ? { cluster } : {}) });
  };
  const choropleth = model.canonicalChoropleth;
  if (choropleth && fill.fillLayerId) add(fill.fillLayerId, 'choropleth', choropleth.sourceId, choropleth);
  for (const row of model.canonicalDataLayers) {
    const native = session.layers.sourceIds.get(row.sourceId); if (!native) continue;
    for (const suffix of QUERYABLE_DATA_LAYER_SUFFIXES) add(`${native}${suffix}`, 'data-layer', row.sourceId, row, undefined, suffix === '-cluster');
  }
  for (const [layerId, hit] of external.hits) {
    const row = model.externalLayers.find(entry => entry.sourceId === hit.sourceId);
    if (row) add(layerId, 'data-layer', row.sourceId, { ...row, interactive: row.interactive && !(row.category && host.hiddenCategories.includes(row.category)) }, hit.sourceLayer);
  }
  for (const row of owned.layers) {
    const source = row.layer['source'], sourceLayer = row.layer['source-layer'];
    if (typeof source === 'string') add(row.layer.id, 'overlay', source, row, typeof sourceLayer === 'string' ? sourceLayer : undefined);
  }
  const opted = basemapInteractionTargets(bindings, host);
  if (opted) for (const row of opted) {
    if (session.drawing.controller?.ownsLayer(row.layerId) === true || rules.some(rule => rule.layerId === row.layerId)) continue;
    const layer = map?.getLayer(row.layerId);
    if (!current()) return;
    const source = mapOwnValue(layer, 'source'), sourceLayer = mapOwnValue(layer, 'source-layer');
    if (typeof source === 'string' && !routes.some(route => route.origin !== 'basemap' && route.nativeSource === source)) add(row.layerId, 'basemap', source, row, typeof sourceLayer === 'string' ? sourceLayer : undefined);
  }
  if (current()) pointer.interactions = Object.freeze(rules);
}

function reconcileGeneratedLayers(
  tx: MapResourceTransaction,
  session: EngineSession,
  host: MapHost,
): Promise<void> {
  const { model, view, readiness, state, fill, paint, drawing, engine } = session;
  const map = session.map;
  if (!map || !session.styleLoaded) return Promise.resolve();
  if (model.runtimePending()) return Promise.resolve();
  if (view.dataLayerIssue || model.pendingDataLayerIssue) model.dataLayersSource = UNPROJECTED_MAP_VALUE;
  tx.cancelPreparation();
  if (session.map !== map || !host.isConnected) return Promise.resolve();
  readiness.invalidate();
  let finish!: () => void;
  const work = new Promise<void>(resolve => { finish = resolve; });
  tx.featureWork = work;
  tx.finishWork = finish;
  const generation = tx.generation;
  const connection = session.connection;
  const styleGeneration = session.styleGeneration;
  const style = view.activeMapStyle;
  const dataLayers = host.dataLayers;
  const choropleth = host.choropleth;
  const { overlays, images, styleOverrides } = model.ownedOverlayInput();
  const imageProvider = host.imageProvider;
  const hiddenCategories = host.hiddenCategories;
  const interactiveBasemapLayers = host.interactiveBasemapLayers;
  const interactionInputs = [map, connection, styleGeneration, style, dataLayers, choropleth, images,
    imageProvider, styleOverrides, interactiveBasemapLayers, hiddenCategories];
  let ownedInput!: MapOwnedFeatureInput;
  let externalInput!: ReturnType<typeof buildMapExternalLayers>;
  let orderGroups: readonly MapLayerOrderGroup[] | undefined;
  let basemapOrderDraft: MapBasemapOrderDraft | undefined;
  let retainGroupOrder = false;
  let mutationStarted = false;
  let preparedExternal = false;
  let finishApplication: (() => void) | undefined;
  let settleApplication: (() => void) | undefined;
  let rejectApplication: (() => void) | undefined;
  const identities: MapLayerIdentityDraft = {
    geojson: new Map(session.layers.plannedDataLayerIds), external: new Map(session.layers.externalSourceIds),
    nextGeojson: session.layers.nextId, nextExternal: session.layers.externalIdCounter, externalStyle: session.layers.externalIdStyle,
  };
  const controller = new AbortController();
  tx.abort = controller;
  tx.preparingFeatures = true;
  const current = (): boolean => host.isConnected && session.map === map &&
    generation === tx.generation && connection === session.connection &&
    styleGeneration === session.styleGeneration && style === view.activeMapStyle &&
    dataLayers === host.dataLayers && choropleth === host.choropleth &&
    model.sameOwnedOverlayInput(overlays, images, styleOverrides) && imageProvider === host.imageProvider &&
    interactiveBasemapLayers === host.interactiveBasemapLayers &&
    ((!externalInput?.sources.length && !tx.externalStarted) || hiddenCategories === host.hiddenCategories);
  const apply = (): void => {
    if (!current() || controller.signal.aborted) return;
    mutationStarted = true;
    session.layers.plannedDataLayerIds.clear(); for (const [key, value] of identities.geojson) session.layers.plannedDataLayerIds.set(key, value);
    session.layers.externalSourceIds.clear(); for (const [key, value] of identities.external) session.layers.externalSourceIds.set(key, value);
    session.layers.nextId = identities.nextGeojson; session.layers.externalIdCounter = identities.nextExternal; session.layers.externalIdStyle = identities.externalStyle;
    state.prepareStateRetirement(ownedInput.overlays as MapOwnedOverlaySnapshot);
    if (!current() || controller.signal.aborted) return;
    const next = model.canonicalChoropleth;
    const nextId = next ? fill.resolveSourceId(next.sourceId) : undefined;
    if (fill.sourceId && fill.sourceId !== nextId) fill.removeChoropleth();
    if (!paint.withMapPaintBatch(() => {
      if (tx.rebuildLayers) {
        fill.applyChoropleth();
        session.layers.applyDataLayers(current);
        tx.rebuildLayers = false;
      } else {
        session.layers.applyDataLayers(current);
        fill.applyChoropleth();
      }
    })) return;
    const complete = (): void => {
      if (!current() || controller.signal.aborted) return;
      if (orderGroups) { session.layers.applyDataLayerOrder(orderGroups, current, basemapOrderDraft); if (!current()) return; session.layers.groupOrderActive = retainGroupOrder; }
      if (!current()) return;
      session.layers.committedDataLayers = model.dataLayers;
      session.layers.committedExternalLayers = model.externalLayers;
      model.setDataLayerIssue(false);
      state.configureMapInteractions(ownedInput.overlays as MapOwnedOverlaySnapshot, externalInput);
      if (!current() || controller.signal.aborted) return;
      state.replayFeatureStates(map, current, controller.signal);
      if (!current() || controller.signal.aborted) return;
      tx.abort = undefined;
      tx.preparingFeatures = false;
      tx.retainedOverlayInteractions = false;
      tx.committedInputs = interactionInputs;
      drawing.sync(); session.pointer.syncCursor();
      if (paint.drawingThemePending && current()) {
        paint.drawingThemePending = false;
        drawing.controller?.repaint();
      }
      if (!current()) return;
      engine.flushMapLoad(map);
      finish();
      readiness.check();
    };
    finishApplication = complete;
    const completeResources = (): void => { if (preparedExternal) settleApplication?.(); else complete(); };
    const admittedOverlays = ownedInput.overlays as { readonly sources: readonly unknown[]; readonly layers: readonly unknown[] };
    if (!tx.optionalStarted && !tx.externalStarted && externalInput.sources.length === 0 && admittedOverlays.sources.length === 0 && admittedOverlays.layers.length === 0 &&
      (ownedInput.images as readonly unknown[]).length === 0 && (ownedInput.styleOverrides as readonly unknown[]).length === 0) {
      try { complete(); } catch { fail(); } return;
    }
    tx.optionalStarted = true;
    const failure = (): void => {
      if (preparedExternal) rejectApplication?.();
      else if (current() && !controller.signal.aborted) fail();
    };
    const external = tx.externalStarted || externalInput.sources.length > 0;
    if (external) tx.externalStarted = true;
    const reconcileOwned = ({ MapOwnedFeatures }: NonNullable<typeof loadMapOwnedFeatureRuntime.loaded>): void => {
      if (!current() || controller.signal.aborted) return;
      const owned = tx.ownedFeatures ??= new MapOwnedFeatures();
      const applyOwned = (): Promise<void> => owned.reconcile(map, styleGeneration, ownedInput, {
        owner: host, signal: controller.signal, isCurrent: current,
        beforeSourceChange: change => { state.routes?.refreshNative('overlay', change.id); },
        isGeneratedLayer: id => tx.externalFeatures?.ownsLayer(id) === true || id === fill.fillLayerId || id === fill.noDataOutlineId || [...session.layers.sourceIds.values()]
          .some(sourceId => DATA_LAYER_SUFFIXES.some(suffix => id === `${sourceId}${suffix}`)),
        resolve: (value, property) => paint.resolveStyleOverride(value, property),
        styleLayers: () => state.styleLayers,
      });
      if (external) {
        const applyExternal = (): Promise<void> => (tx.externalFeatures ??= new MapOwnedFeatures()).reconcile(map, styleGeneration,
          { overlays: { sources: externalInput.sources, layers: externalInput.layers }, images: [], styleOverrides: [] }, {
          owner: host, signal: controller.signal, isCurrent: current, isGeneratedLayer: () => false,
          beforeSourceChange: change => { state.routes?.refreshNative('data-layer', change.id); },
          resolve: value => value,
        });
        const iconSymbols = model.externalLayers.some(row => Boolean(row.style?.iconIds.length));
        const run = iconSymbols
          ? applyOwned().then(() => current() && !controller.signal.aborted ? applyExternal() : undefined)
          : applyExternal().then(() => current() && !controller.signal.aborted ? applyOwned() : undefined);
        void run.then(completeResources).catch(failure);
      } else void applyOwned().then(completeResources).catch(failure);
    };
    const runtime = loadMapOwnedFeatureRuntime.loaded;
    if (runtime) reconcileOwned(runtime);
    else session.pendingLoads.observe(
      loadMapOwnedFeatureRuntime(),
      (loaded) => { try { reconcileOwned(loaded); } catch { failure(); } },
      () => { failure(); },
      () => { finish(); },
    );
  };
  const fail = (): void => {
    if (!current()) return;
    tx.preparingFeatures = false;
    tx.retainedOverlayInteractions = false;
    finish();
    if (!mutationStarted && engine.mapLoadEmitted && !engine.pendingMapLoad) {
      model.dataLayers = session.layers.committedDataLayers;
      model.externalLayers = session.layers.committedExternalLayers;
      model.setDataLayerIssue(true);
      readiness.check();
      return;
    }
    readiness.fail();
    if (!engine.mapLoadEmitted || engine.pendingMapLoad) { engine.failInitialization('initialization-failed'); return; }
    view.scheduleAfterUpdate(() => {
      if (current()) engine.failInitialization('initialization-failed');
    }, `map-feature-failure-${generation}`);
  };
  const begin = (input: MapOwnedFeatureInput): void => {
    paint.syncPaintTheme();
    if (!current() || controller.signal.aborted) { finish(); return; }
    const runtime = loadMapOwnedFeatureRuntime.loaded;
    const owned = runtime ? runtime.resolveMapOwnedOverlayPaint(input.overlays as MapOwnedOverlaySnapshot,
      (value, property) => paint.resolveStyleOverride(value, property)) : input.overlays as MapOwnedOverlaySnapshot;
    ownedInput = { ...input, overlays: owned };
    const reserved = new Set([...owned.sources.map(source => source.id), ...owned.layers.map(entry => entry.layer.id)]);
    for (const row of model.canonicalDataLayers) {
      const id = session.layers.resolveDataLayerSourceId(row, identities);
      if (reserved.has(id) || DATA_LAYER_SUFFIXES.some(suffix => reserved.has(`${id}${suffix}`))) throw new Error('Map resource identity conflicts.');
    }
    externalInput = session.layers.externalLayerInput(runtime?.buildMapExternalLayers, owned, identities);
    if (!current() || controller.signal.aborted) { finish(); return; }
    const overrideOrders = (ownedInput.styleOverrides as readonly LyraMapStyleOverride[]).some(entry => entry.before !== undefined);
    retainGroupOrder = overrideOrders || model.canonicalDataLayers.some(row => row.before !== undefined) ||
      model.externalLayers.some(row => row.before !== undefined) || owned.layers.some(row => row.before !== undefined);
    if (session.layers.groupOrderActive || retainGroupOrder) {
      if (!runtime || typeof map.getStyle !== 'function' || typeof map.moveLayer !== 'function') throw new Error('Map layer order is unavailable.');
      orderGroups = session.layers.dataLayerOrderGroups(owned, externalInput, identities);
      if (overrideOrders || session.layers.basemapOrder?.active) {
        const owner = session.layers.basemapOrder ??= new runtime.MapBasemapOrder();
        const generated = new Set(orderGroups.flatMap(group => group.layerIds));
        basemapOrderDraft = owner.stage(session.layers.nativeLayerOrder(map), ownedInput.styleOverrides as readonly LyraMapStyleOverride[], state.styleLayers,
          id => generated.has(id) || id === fill.fillLayerId || id === fill.noDataOutlineId || tx.ownedFeatures?.ownsLayer(id) === true ||
            tx.externalFeatures?.ownsLayer(id) === true || drawing.controller?.ownsLayer(id) === true);
      }
      const planned = basemapOrderDraft ? basemapOrderDraft.plan(session.layers.nativeLayerOrder(map), orderGroups)
        : runtime.planMapLayerOrder(session.layers.nativeLayerOrder(map), orderGroups);
      if (!planned.valid) throw new Error('Map layer order is invalid.');
      if (DEV_DIAGNOSTICS && planned.diagnostics.some(issue => issue.code === 'missing-anchor')) devWarnOnce('lyra-map-missing-layer-anchor', `<${host.localName}>: a missing layer anchor appends its group.`);
      if (!current()) { finish(); return; }
      const allGroups = [...orderGroups, ...(basemapOrderDraft?.groups ?? [])];
      const anchors = new Map(allGroups.map(group => [group.id, group.layerIds[0]!]));
      for (const group of allGroups) for (const id of group.layerIds) if (!anchors.has(id)) anchors.set(id, group.layerIds[0]!);
      const translate = (entry: LyraMapOverlayLayer): LyraMapOverlayLayer => entry.before && anchors.has(entry.before)
        ? { ...entry, before: anchors.get(entry.before)! } : entry;
      ownedInput = { ...ownedInput, overlays: { sources: owned.sources, layers: owned.layers.map(translate) } };
      externalInput = { ...externalInput, layers: externalInput.layers.map(translate) };
    }
    const preflight = (): void => {
      const finalOwned = ownedInput.overlays as MapOwnedOverlaySnapshot;
      if (externalInput.sources.length || finalOwned.sources.length || finalOwned.layers.length) {
        if (!runtime) throw new Error('Map resources are unavailable.');
        runtime.snapshotMapOwnedFeatureInput({ overlays: {
          sources: [...finalOwned.sources, ...externalInput.sources], layers: [...finalOwned.layers, ...externalInput.layers],
        }, images: ownedInput.images, styleOverrides: ownedInput.styleOverrides });
      }
      if (model.canonicalDataLayers.some(row => row.placementRequested) && typeof map.setLayerZoomRange !== 'function') {
        throw new Error('Map layer bounds are unavailable.');
      }
      const retainInteractions = tx.committedInputs?.every((input, index) => input === interactionInputs[index]) === true &&
        tx.ownedFeatures?.canRetainInteractions(map, styleGeneration, ownedInput.overlays as MapOwnedOverlaySnapshot) === true;
      if (!current() || controller.signal.aborted) return;
      tx.retainedOverlayInteractions = retainInteractions;
    };
    const prepare = (): Promise<void> | undefined => {
      if (!current() || controller.signal.aborted || typeof map.prepareFeatures !== 'function') return;
      const requirements = session.layers.generatedFeatureRequirements();
      const signature = JSON.stringify([
        Object.values(requirements.sources ?? {}).map(source => (source as { type: string; cluster?: boolean }).type),
        (requirements.layers ?? []).map(layer => (layer as { type: string }).type),
      ]);
      if (signature === tx.preparedSignature) return;
      return map.prepareFeatures(requirements, { signal: controller.signal }).then(() => {
        if (current() && !controller.signal.aborted) tx.preparedSignature = signature;
      });
    };
    if (externalInput.sources.length || tx.externalStarted) {
      if (!runtime) throw new Error('Map resources are unavailable.');
      const effects = tx.externalSourceEffects ??= new runtime.MapExternalSourceEffects();
      const revisions = new Map(model.externalLayers.filter(row => row.kind === 'canvas').map(row =>
        [identities.external.get(row.sourceId)!, row.redrawRevision ?? 0] as const));
      const live = () => host.isConnected && session.map === map && session.styleGeneration === styleGeneration &&
        session.connection === connection && view.activeMapStyle === style;
      void effects.reconcile(map, styleGeneration, externalInput.sources, revisions, {
        owner: host, signal: controller.signal, isCurrent: current, isLive: live,
        canPauseCanvas: id => {
          void model.canonicalDataLayers;
          return !model.invalidModel && model.externalLayers.some(row =>
            row.kind === 'canvas' && session.layers.externalSourceIds.get(row.sourceId) === id && row.source['animate'] === false);
        },
        retire: () => { if (live()) engine.failInitialization('initialization-failed'); },
      }, () => new Promise<void>((resolve, reject) => {
        const aborted = (): void => { reject(new Error('Map resource application was superseded.')); };
        const clear = (): void => { controller.signal.removeEventListener('abort', aborted); };
        preparedExternal = true;
        settleApplication = () => { clear(); resolve(); };
        rejectApplication = () => { clear(); reject(new Error('Map resources could not be applied.')); };
        controller.signal.addEventListener('abort', aborted, { once: true });
        if (controller.signal.aborted) { clear(); aborted(); return; }
        try { apply(); } catch (error) { clear(); reject(error); }
      }), async sources => {
        externalInput = { ...externalInput, sources };
        preflight();
        await prepare();
      }).then(() => { if (current() && !controller.signal.aborted) finishApplication?.(); }).catch(() => {
        if (current() && !controller.signal.aborted) fail();
      });
      return;
    }
    preflight();
    if (!current() || controller.signal.aborted) { finish(); return; }
    const preparation = prepare();
    if (preparation) void preparation.then(apply).catch(() => { if (current() && !controller.signal.aborted) fail(); });
    else apply();
  };
  try {
    const geojson = model.canonicalDataLayers;
    if (model.invalidModel || model.runtimeUnavailable() || geojson.some(layer => layer.invalidLabel) ||
      (geojson.some(layer => layer.label !== undefined) && !session.layers.styleProvidesGlyphs())) throw new Error('Map labels or sources are unavailable.');
    const runtime = loadMapOwnedFeatureRuntime.loaded;
    if (runtime) begin(runtime.snapshotMapOwnedFeatureInput({ overlays, images, styleOverrides }));
    else if (!model.externalLayers.length && !session.layers.groupOrderActive && !geojson.some(layer => layer.before !== undefined) &&
      !ownedFeaturesRequested(overlays, images, styleOverrides) && !projectMapBasemapInteractions(interactiveBasemapLayers)?.length) begin(NO_OWNED_FEATURES);
    else session.pendingLoads.observe(
      loadMapOwnedFeatureRuntime(),
      (loaded) => {
        if (!current() || controller.signal.aborted) { finish(); return; }
        try { begin(loaded.snapshotMapOwnedFeatureInput({ overlays, images, styleOverrides })); }
        catch { fail(); }
      },
      () => { fail(); },
      () => { finish(); },
    );
  } catch { fail(); }
  return work;
}

const MAX_MERGED_OWNED_ROWS = 1024;
const MALFORMED_OWNED_INPUT = Object.freeze({ malformed: true });
const FUNCTION_SOURCE = Function.prototype.toString;
const ARRAY_CONSTRUCTOR_SOURCE = FUNCTION_SOURCE.call(Array);
const OVERLAY_KEYS: ReadonlySet<string> = new Set(['sources', 'layers']);
const OVERLAY_GROUP_KEYS: ReadonlySet<string> = new Set(['sources', 'layers', 'images', 'styleOverrides']);

type OwnedOverlayInput = {
  readonly overlays: LyraMapOverlays;
  readonly images: readonly LyraMapImage[];
  readonly styleOverrides: readonly LyraMapStyleOverride[];
};

function appendOwnedRows(into: unknown[], descriptor: ReturnType<typeof getOwnDataDescriptor>): boolean {
  if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) return true;
  if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return false;
  const value = descriptor.value;
  if (value === undefined) return true;
  if (!isRuntimeArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as object | null;
  const constructor = prototype ? readOwnDataValue(prototype, 'constructor') : undefined;
  if (typeof constructor !== 'function' || FUNCTION_SOURCE.call(constructor) !== ARRAY_CONSTRUCTOR_SOURCE) return false;
  const length = readOwnArrayLength(value);
  if (length === undefined || into.length + length > MAX_MERGED_OWNED_ROWS) return false;
  for (let index = 0; index < length; index += 1) {
    const row = getOwnDataDescriptor(value, String(index));
    if (row === MISSING_OWN_DATA_DESCRIPTOR || row === UNSAFE_OWN_DATA_DESCRIPTOR) return false;
    into.push(row.value);
  }
  return true;
}

function hasOnlyKeys(record: object, allowed: ReadonlySet<string>): boolean {
  return Object.keys(record).every(key => allowed.has(key));
}

function mergeOwnedOverlayGroups(
  overlays: unknown,
  images: unknown,
  styleOverrides: unknown,
  groups: readonly LyraMapOverlayGroup[],
): OwnedOverlayInput {
  try {
    if (!isPlainDataRecord(overlays) || !hasOnlyKeys(overlays, OVERLAY_KEYS)) throw new TypeError('overlays');
    const sources: unknown[] = [], layers: unknown[] = [], imageRows: unknown[] = [], overrideRows: unknown[] = [];
    const field = (value: unknown) => value === undefined ? MISSING_OWN_DATA_DESCRIPTOR
      : { value, writable: false, enumerable: true, configurable: false };
    if (!appendOwnedRows(sources, getOwnDataDescriptor(overlays, 'sources')) ||
      !appendOwnedRows(layers, getOwnDataDescriptor(overlays, 'layers')) ||
      !appendOwnedRows(imageRows, field(images)) || !appendOwnedRows(overrideRows, field(styleOverrides)) ||
      images === undefined || styleOverrides === undefined) throw new TypeError('base');
    for (const group of groups) {
      if (!isPlainDataRecord(group) || !hasOnlyKeys(group, OVERLAY_GROUP_KEYS) ||
        !appendOwnedRows(sources, getOwnDataDescriptor(group, 'sources')) ||
        !appendOwnedRows(layers, getOwnDataDescriptor(group, 'layers')) ||
        !appendOwnedRows(imageRows, getOwnDataDescriptor(group, 'images')) ||
        !appendOwnedRows(overrideRows, getOwnDataDescriptor(group, 'styleOverrides'))) throw new TypeError('group');
    }
    return Object.freeze({
      overlays: Object.freeze({ sources: Object.freeze(sources), layers: Object.freeze(layers) }) as unknown as LyraMapOverlays,
      images: Object.freeze(imageRows) as readonly LyraMapImage[],
      styleOverrides: Object.freeze(overrideRows) as readonly LyraMapStyleOverride[],
    });
  } catch {
    const malformed = MALFORMED_OWNED_INPUT as unknown;
    return Object.freeze({ overlays: malformed as LyraMapOverlays, images: malformed as readonly LyraMapImage[],
      styleOverrides: malformed as readonly LyraMapStyleOverride[] });
  }
}

function zoomIntoCluster(
  camera: MapCameraController,
  session: Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'styleLoaded' | 'layers' | 'model' | 'pointer'>,
  host: MapHost,
  publicSourceId: string,
  hit: Feature | undefined,
): void {
  const { model, layers } = session;
  const map = session.map;
  const layer = model.canonicalDataLayers.find((entry) => entry.sourceId === publicSourceId);
  if (!map || !layer?.cluster?.zoomOnClick) return;
  const clusterId = hit?.properties?.['cluster_id'];
  const geometry = hit?.geometry;
  if (typeof clusterId !== 'number' || geometry?.type !== 'Point') return;
  const [lng, lat] = geometry.coordinates;
  const resolvedId = layers.sourceIds.get(publicSourceId);
  const source = resolvedId === undefined ? undefined : map.getSource(resolvedId);
  if (!source || typeof source.getClusterExpansionZoom !== 'function') return;
  const token = ++camera.clusterZoomToken;
  const connection = session.connection, style = session.styleGeneration;
  let eased = false;
  const ease = (zoom: unknown): void => {
    if (eased || token !== camera.clusterZoomToken || session.map !== map || !isFiniteCoordinate(zoom)) return;
    if (!host.isConnected || session.connection !== connection || session.styleGeneration !== style ||
      !session.styleLoaded || session.pointer.blocked()) return;
    if (model.canonicalDataLayers.find((entry) => entry.sourceId === publicSourceId) !== layer ||
      layers.sourceIds.get(publicSourceId) !== resolvedId || map.getSource(resolvedId!) !== source) return;
    eased = true;
    host.easeTo({ center: [lng!, lat!], zoom });
  };
  try {
    const pending = source.getClusterExpansionZoom(clusterId, (error, zoom) => {
      if (!error) ease(zoom);
    });
    if (pending && typeof (pending as Promise<number>).then === 'function') {
      (pending as Promise<number>).then(ease, () => undefined);
    }
  } catch {
    // A cluster that disappeared between the hit test and the lookup is not an error to surface.
  }
}

function runPaintBatch(
  paint: MapLayerPaint,
  session: Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'styleLoaded' | 'engine' | 'fill' | 'layers' | 'resources' | 'view'>,
  host: MapHost,
  apply: () => void,
): boolean {
  const { resources, view } = session;
  const map = session.map;
  if (!map || !session.styleLoaded || !host.isConnected) return false;
  const style = session.styleGeneration, connection = session.connection, generation = resources.generation;
  const styleInput = view.activeMapStyle, data = host.dataLayers, choropleth = host.choropleth, hidden = host.hiddenCategories;
  const current = () => host.isConnected && session.map === map && session.styleLoaded && session.styleGeneration === style &&
    session.connection === connection && resources.generation === generation && view.activeMapStyle === styleInput &&
    host.dataLayers === data && host.choropleth === choropleth && host.hiddenCategories === hidden;
  const batch = paint.mapPaintBatch ??= new MapPaintBatch();
  const previous = paint.batchActive;
  paint.batchActive = true;
  try { batch.run(map, style, current, apply); return true; }
  catch (error) {
    session.layers.appliedLayerPaintKeys.clear(); session.fill.paintKey = undefined;
    if (isAbortError(error)) {
      view.scheduleAfterUpdate(() => {
        if (host.isConnected && session.map && session.styleLoaded) void resources.reconcileGeneratedLayers();
      }, 'map-paint-reconcile');
    } else if (current()) session.engine.failInitialization('initialization-failed');
    return false;
  } finally { paint.batchActive = previous; }
}

export const mapLayerEngine = Object.freeze({
  layers: generatedLayersEngine,
  choropleth: choroplethEngine,
  geometry: geometryEngine,
  bindings: { prepareStateRetirement, configureMapInteractions },
  reconcileGeneratedLayers,
  queryInteractionHit,
  detachedMapFeature,
  resolvedLayerColor,
  buildDerivedChoroplethLegend,
  mergeOwnedOverlayGroups,
  extendExtentWithGeoJson,
  zoomIntoCluster,
  runPaintBatch,
  resolveStyleOverride,
  clearPaintColorCache,
  refreshThemePaintBatch,
});
