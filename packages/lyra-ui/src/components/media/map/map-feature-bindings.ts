import { getInheritedPropertyDescriptor, isPlainDataRecord } from '../../../internal/data-descriptors.js';
import type { MapLibreMapCapability } from './map-loader.js';
import {
  MapFeatureStateRouter,
  type MapFeatureStateRoute,
  type LyraMapFeatureOrigin,
  type LyraMapFeatureStateTarget,
} from './map-feature-state-router.js';
import type { MapFeatureStateRoutes } from './map-feature-state-routes.js';
import type { LyraMapFeatureState, MapFeatureStatePeer } from './map-feature-state.js';
import { mapOwnValue } from './map-readers.js';
import {
  projectMapBasemapInteractions,
  expandMapStyleLayerTargets,
  type LyraMapInteractionOptions,
  type CanonicalMapInteraction,
  type LyraMapStyleLayer,
  type LyraMapStyleSource,
} from './map-interaction-options.js';
import { loadMapFeatureStateRuntime, loadMapOwnedFeatureRuntime } from './map-feature-loader.js';
import type { MapOwnedFeatureInput } from './map-owned-feature-input.js';
import type { MapOwnedOverlaySnapshot } from './map-overlay-admission.js';
import type { buildMapExternalLayers } from './map-external-layer-builder.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { QUERYABLE_DATA_LAYER_SUFFIXES, dataLayerShape } from './map-generated-layers.js';
import type { AppliedMapInteraction } from './map-pointer-interaction.js';

export const EMPTY_STYLE_LAYERS: readonly LyraMapStyleLayer[] = Object.freeze([]);

export const EMPTY_STYLE_SOURCES: readonly LyraMapStyleSource[] = Object.freeze([]);

/**
 * Feature-state identity of a native source: its GeoJSON `data` object by reference when the
 * descriptor holds one (large data is never serialized), otherwise the serialized descriptor.
 * The second member is the rest of the descriptor and the source layers, compared as text.
 */
function sourceIdentity(source: Readonly<Record<string, unknown>>, layers: readonly string[]): [unknown, string] {
  const data = source['data'];
  if (typeof data !== 'object' || data === null) return [JSON.stringify(source), JSON.stringify(layers)];
  const { data: _data, ...rest } = source;
  return [data, JSON.stringify([rest, layers])];
}

function featureStatePeer(map: MapLibreMapCapability): map is MapLibreMapCapability & MapFeatureStatePeer {
  try {
    return ['setFeatureState', 'removeFeatureState'].every(key => {
      const descriptor = getInheritedPropertyDescriptor(map, key);
      return descriptor && Object.hasOwn(descriptor, 'value') && typeof descriptor.value === 'function';
    });
  } catch { return false; }
}

declare module './map-session-context.js' {
  interface MapServices { readonly state: MapFeatureBindings; }
}

type Session = Pick<MapServices, 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded' | 'drawing' | 'fill'
  | 'layers' | 'model' | 'pointer' | 'readiness' | 'resources' | 'trackFeatureLoad' | 'view'>;

export class MapFeatureBindings {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  /** Hit-target routing over the accepted routes, so every hit can name its target. */
  readonly router = new MapFeatureStateRouter();
  /** Desired feature state, created by the first write once its runtime has loaded. */
  routes?: MapFeatureStateRoutes;
  /** `loading` while the state runtime imports; `failed` until a new style or connection. */
  load?: 'loading' | 'failed';
  requested = false;
  #routingAvailable = true;
  stateRoutes: readonly MapFeatureStateRoute[] = [];
  readonly sourceIdentities = new Map<string, { readonly data: unknown; readonly shape: string; readonly token: object }>();

  setFeatureState(target: LyraMapFeatureStateTarget, patch: LyraMapFeatureState): boolean {
    if (!this.#canWrite()) return false;
    const states = this.runtime();
    if (!states) return false;
    const accepted = states.set(target, patch).accepted;
    if (accepted) { this.requested = true; this.flushFeatureState(); }
    return accepted;
  }

  getFeatureState(target: LyraMapFeatureStateTarget): LyraMapFeatureState | undefined {
    return this.routes?.get(target);
  }

  removeFeatureState(target: LyraMapFeatureStateTarget, key?: string): boolean {
    if (!this.#canWrite()) return false;
    const states = this.runtime();
    if (!states) return false;
    const accepted = states.remove(target, key).accepted;
    if (accepted) { this.requested = true; this.flushFeatureState(); }
    return accepted;
  }

  /** The desired-state owner, configured with the accepted routes. Without its runtime, the first
   * call starts that load once and returns undefined. */
  private runtime(): MapFeatureStateRoutes | undefined {
    if (this.routes) return this.routes;
    const runtime = loadMapFeatureStateRuntime.loaded;
    if (runtime) {
      const states = new runtime.MapFeatureStateRoutes();
      states.configure(this.stateRoutes);
      return this.routes = states;
    }
    if (this.load) return undefined;
    this.load = 'loading';
    this.session.trackFeatureLoad(this.session.pendingLoads.observeSettled(
      loadMapFeatureStateRuntime(),
      () => { this.load = undefined; },
      () => {
        this.load = 'failed';
        if (this.host.isConnected) this.session.view.featureStateIssue = true;
      },
      () => { if (this.load === 'loading') this.load = undefined; },
    ));
    return undefined;
  }

  #canWrite(): boolean {
    const session = this.session;
    const { pointer } = session;
    const map = session.map, generation = pointer.generation;
    return Boolean(map && this.host.isConnected && session.styleLoaded && !session.resources.preparingFeatures &&
      !this.host.isUpdatePending && featureStatePeer(map) && session.map === map && generation === pointer.generation && !this.host.isUpdatePending);
  }

  private flushFeatureState(): void {
    const { pointer, readiness } = this.session;
    const map = this.session.map, generation = pointer.generation;
    if (!map) return;
    readiness.invalidate();
    this.replayFeatureStates(map, () => this.host.isConnected && this.session.map === map && generation === pointer.generation && !this.host.isUpdatePending);
    readiness.check();
  }

  replayFeatureStates(map: MapLibreMapCapability, current: () => boolean, signal?: AbortSignal): void {
    const { view, readiness } = this.session;
    if (!this.requested || !current()) return;
    if (!this.#routingAvailable) { view.featureStateIssue = true; readiness.fail(); return; }
    const states = this.routes;
    const result = states && featureStatePeer(map) ? states.replay(map, this.session.styleGeneration, signal, current) : undefined;
    if (!current()) return;
    if (!result?.accepted || result.diagnostics.length) {
      view.featureStateIssue = true; readiness.fail(); return;
    }
    view.featureStateIssue = false;
    if (result.applied) {
      try { map.triggerRepaint?.(); } catch { if (current()) { view.featureStateIssue = true; readiness.fail(); } }
    }
  }

  #sourceToken(origin: LyraMapFeatureOrigin, source: string, data: unknown, shape: string): object {
    const key = JSON.stringify([origin, source]), previous = this.sourceIdentities.get(key);
    if (previous && Object.is(previous.data, data) && previous.shape === shape) return previous.token;
    const token = Object.freeze({}); this.sourceIdentities.set(key, { data, shape, token }); return token;
  }

  /** Explicit `interactiveBasemapLayers` ids, then every current style layer a selector matches. */
  #basemapInteractionTargets(): readonly (CanonicalMapInteraction & { readonly layerId: string })[] | undefined {
    const opted = projectMapBasemapInteractions(this.host.interactiveBasemapLayers);
    if (!opted) return undefined;
    return expandMapStyleLayerTargets(opted, this.styleLayers, entry => entry)
      .map(({ layerId, entry }) => ({ layerId, interactive: entry.interactive, priority: entry.priority }));
  }

  styleLayers: readonly LyraMapStyleLayer[] = EMPTY_STYLE_LAYERS;
  styleSources: readonly LyraMapStyleSource[] = EMPTY_STYLE_SOURCES;

  /** Records the basemap catalog when a style becomes ready, before generated resources exist. */
  captureStyleCatalog(map: MapLibreMapCapability): void {
    let layers: LyraMapStyleLayer[] = [], sources: LyraMapStyleSource[] = [];
    try {
      const style = map.getStyle?.();
      const rawLayers = mapOwnValue(style, 'layers'), rawSources = mapOwnValue(style, 'sources');
      if (Array.isArray(rawLayers)) for (const layer of rawLayers.slice(0, 4096)) {
        const id = mapOwnValue(layer, 'id'), type = mapOwnValue(layer, 'type');
        const source = mapOwnValue(layer, 'source'), sourceLayer = mapOwnValue(layer, 'source-layer');
        if (typeof id !== 'string' || typeof type !== 'string') continue;
        layers.push(Object.freeze({ id, type, ...(typeof source === 'string' ? { source } : {}),
          ...(typeof sourceLayer === 'string' ? { sourceLayer } : {}) }));
      }
      if (isPlainDataRecord(rawSources)) for (const id of Object.keys(rawSources).slice(0, 1024)) {
        const type = mapOwnValue(mapOwnValue(rawSources, id), 'type');
        if (typeof type === 'string') sources.push(Object.freeze({ id, type }));
      }
    } catch { layers = []; sources = []; }
    this.styleLayers = layers.length ? Object.freeze(layers) : EMPTY_STYLE_LAYERS;
    this.styleSources = sources.length ? Object.freeze(sources) : EMPTY_STYLE_SOURCES;
  }

  private mapStateDefinitions(owned: MapOwnedOverlaySnapshot): readonly MapFeatureStateRoute[] {
    const session = this.session;
    const { pointer, model, drawing } = session;
    const routes: MapFeatureStateRoute[] = [], map = session.map;
    this.#routingAvailable = true;
    let identityText = 0;
    if (!map) return routes;
    const generation = pointer.generation;
    const current = (): boolean => session.map === map && generation === pointer.generation && this.host.isConnected;
    const add = (origin: LyraMapFeatureOrigin, source: string, nativeSource: string, data: unknown, shape: string, sourceLayers?: readonly string[]): void => {
      identityText += typeof data === 'string' ? data.length : 0;
      if (routes.length >= 256 || identityText > 1048576) { this.#routingAvailable = false; return; }
      routes.push({ origin, source, nativeSource, identity: this.#sourceToken(origin, source, data, shape), ...(sourceLayers ? { sourceLayers } : {}) });
    };
    const choropleth = model.canonicalChoropleth;
    if (choropleth) add('choropleth', choropleth.sourceId, session.fill.sourceId ?? '', choropleth.geojson, 'geojson');
    for (const row of model.canonicalDataLayers) add('data-layer', row.sourceId, session.layers.sourceIds.get(row.sourceId) ?? '', row.geojson, dataLayerShape(row));
    for (const row of model.externalLayers) if (row.sourceLayer) {
      add('data-layer', row.sourceId, session.layers.externalSourceIds.get(row.sourceId) ?? '', JSON.stringify(row.source), row.sourceLayer, [row.sourceLayer]);
    }
    for (const source of owned.sources) {
      if (!this.#routingAvailable) break;
      const type = source.source['type'];
      const layers = [...new Set(owned.layers.filter(row => row.layer['source'] === source.id)
        .map(row => row.layer['source-layer']).filter((value): value is string => typeof value === 'string'))].sort();
      if (type === 'geojson' || type === 'vector' && layers.length) add('overlay', source.id, source.id, ...sourceIdentity(source.source, layers), type === 'vector' ? layers : undefined);
    }
    const opted = this.#basemapInteractionTargets();
    if (opted?.length && this.#routingAvailable) {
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
        if (!this.#routingAvailable) break;
        const raw = mapOwnValue(sources, id);
        // Reuse the source admission boundary before retaining any peer-owned style data.
        let snapshot: MapOwnedFeatureInput;
        // A basemap opt-in loads the ownership runtime before routes are defined; without it, skip.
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
    return this.#routingAvailable ? routes : [];
  }

  prepareStateRetirement(owned: MapOwnedOverlaySnapshot): void {
    const { pointer } = this.session;
    const generation = pointer.generation, map = this.session.map;
    const desired = this.mapStateDefinitions(owned);
    if (generation !== pointer.generation || map !== this.session.map) return;
    for (const old of this.stateRoutes) {
      const next = desired.find(route => route.origin === old.origin && route.source === old.source);
      if (!next || next.identity !== old.identity) this.routes?.invalidateNative(old.origin, old.nativeSource);
    }
    const keys = new Set(desired.map(route => JSON.stringify([route.origin, route.source])));
    for (const key of this.sourceIdentities.keys()) if (!keys.has(key)) this.sourceIdentities.delete(key);
  }

  configureMapInteractions(owned: MapOwnedOverlaySnapshot, external: ReturnType<typeof buildMapExternalLayers>): void {
    const session = this.session;
    const { pointer, model, fill } = session;
    const generation = pointer.generation, map = session.map;
    const current = (): boolean => generation === pointer.generation && map === session.map && this.host.isConnected;
    const routes = this.mapStateDefinitions(owned);
    if (!current()) return;
    const states = this.routes;
    if (states ? states.configure(routes).accepted && this.router.configure(routes) : this.router.configure(routes)) this.stateRoutes = routes;
    else {
      states?.configure([]); this.router.configure([]); this.stateRoutes = [];
      if (this.requested) { session.view.featureStateIssue = true; session.readiness.fail(); }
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
      if (row) add(layerId, 'data-layer', row.sourceId, { ...row, interactive: row.interactive && !(row.category && this.host.hiddenCategories.includes(row.category)) }, hit.sourceLayer);
    }
    for (const row of owned.layers) {
      const source = row.layer['source'], sourceLayer = row.layer['source-layer'];
      if (typeof source === 'string') add(row.layer.id, 'overlay', source, row, typeof sourceLayer === 'string' ? sourceLayer : undefined);
    }
    const opted = this.#basemapInteractionTargets();
    if (opted) for (const row of opted) {
      if (session.drawing.controller?.ownsLayer(row.layerId) === true || rules.some(rule => rule.layerId === row.layerId)) continue;
      const layer = map?.getLayer(row.layerId);
      if (!current()) return;
      const source = mapOwnValue(layer, 'source'), sourceLayer = mapOwnValue(layer, 'source-layer');
      if (typeof source === 'string' && !routes.some(route => route.origin !== 'basemap' && route.nativeSource === source)) add(row.layerId, 'basemap', source, row, typeof sourceLayer === 'string' ? sourceLayer : undefined);
    }
    if (current()) pointer.interactions = Object.freeze(rules);
  }
}
