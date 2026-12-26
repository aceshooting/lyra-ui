import { getInheritedPropertyDescriptor, isPlainDataRecord } from '../../../internal/data-descriptors.js';
import type { MapLibreMapCapability } from './map-loader.js';
import type {
  MapFeatureStateRouter,
  MapFeatureStateRoute,
  LyraMapFeatureStateTarget,
} from './map-feature-state-router.js';
import type { MapFeatureStateRoutes } from './map-feature-state-routes.js';
import type { LyraMapFeatureState, MapFeatureStatePeer } from './map-feature-state.js';
import { mapOwnValue } from './map-readers.js';
import type { LyraMapStyleLayer, LyraMapStyleSource } from './map-interaction-options.js';
import { loadMapFeatureStateRuntime } from './map-feature-loader.js';
import type { MapOwnedOverlaySnapshot } from './map-overlay-admission.js';
import type { buildMapExternalLayers } from './map-external-layer-builder.js';
import { loadedLayerEngine } from './map-layer-inputs.js';
import type { MapHost, MapServices } from './map-session-context.js';

export const EMPTY_STYLE_LAYERS: readonly LyraMapStyleLayer[] = Object.freeze([]);

export const EMPTY_STYLE_SOURCES: readonly LyraMapStyleSource[] = Object.freeze([]);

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

type Session = Pick<MapServices, 'connection' | 'map' | 'pendingLoads' | 'styleGeneration' | 'styleLoaded'
  | 'drawing' | 'engine' | 'fill' | 'layers' | 'model' | 'paint' | 'pointer' | 'readiness' | 'resources'
  | 'state' | 'symbols' | 'trackFeatureLoad' | 'view'>;

export class MapFeatureBindings {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  /** Hit-target routing over the accepted routes, created lazily when interactions are configured. */
  router?: MapFeatureStateRouter;
  /** Desired feature state, created by the first write once its runtime has loaded. */
  routes?: MapFeatureStateRoutes;
  /** `loading` while the state runtime imports; `failed` until a new style or connection. */
  load?: 'loading' | 'failed';
  requested = false;
  routingAvailable = true;
  stateRoutes: readonly MapFeatureStateRoute[] = [];
  readonly sourceIdentities = new Map<string, { readonly data: unknown; readonly shape: string; readonly token: object }>();
  styleLayers: readonly LyraMapStyleLayer[] = EMPTY_STYLE_LAYERS;
  styleSources: readonly LyraMapStyleSource[] = EMPTY_STYLE_SOURCES;
  #repaintScheduled = false;
  #repaintDeferred = false;
  #repaintToken = 0;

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
    const isCurrent = () => this.host.isConnected && this.session.map === map && generation === pointer.generation && !this.host.isUpdatePending;
    if (!this.#repaintScheduled) {
      readiness.invalidate();
      this.replayFeatureStates(map, isCurrent, undefined, false);
      readiness.check();
      this.#repaintScheduled = true;
      const token = ++this.#repaintToken;
      queueMicrotask(() => {
        if (token !== this.#repaintToken) return;
        this.#repaintScheduled = false;
        if (!this.#repaintDeferred) return;
        this.#repaintDeferred = false;
        if (!isCurrent()) return;
        try { map.triggerRepaint?.(); } catch {
          if (isCurrent()) { this.session.view.featureStateIssue = true; readiness.fail(); }
        }
        readiness.check();
      });
      return;
    }
    this.replayFeatureStates(map, isCurrent, undefined, true);
  }

  replayFeatureStates(map: MapLibreMapCapability, current: () => boolean, signal?: AbortSignal, deferRepaint = false): void {
    const { view, readiness } = this.session;
    if (!this.requested || !current()) return;
    if (!this.routingAvailable) { view.featureStateIssue = true; readiness.fail(); return; }
    const states = this.routes;
    const result = states && featureStatePeer(map) ? states.replay(map, this.session.styleGeneration, signal, current) : undefined;
    if (!current()) return;
    if (!result?.accepted || result.diagnostics.length) {
      view.featureStateIssue = true; readiness.fail(); return;
    }
    view.featureStateIssue = false;
    if (result.applied) {
      if (deferRepaint) {
        if (!this.#repaintDeferred) {
          this.#repaintDeferred = true;
          readiness.invalidate();
        }
      } else {
        this.#repaintDeferred = false;
        try { map.triggerRepaint?.(); } catch { if (current()) { view.featureStateIssue = true; readiness.fail(); } }
      }
    }
  }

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

  clearEmptyInteractions(): void {
    this.#repaintScheduled = false;
    this.#repaintDeferred = false;
    this.#repaintToken += 1;
    this.routingAvailable = true;
    for (const old of this.stateRoutes) this.routes?.invalidateNative(old.origin, old.nativeSource);
    this.sourceIdentities.clear();
    this.routes?.configure([]);
    this.router?.configure([]);
    this.stateRoutes = [];
    this.session.pointer.interactions = Object.freeze([]);
  }

  prepareStateRetirement(owned: MapOwnedOverlaySnapshot): void {
    loadedLayerEngine()?.bindings.prepareStateRetirement(this, this.session, this.host, owned);
  }

  configureMapInteractions(owned: MapOwnedOverlaySnapshot, external: ReturnType<typeof buildMapExternalLayers>): void {
    loadedLayerEngine()?.bindings.configureMapInteractions(this, this.session, this.host, owned, external);
  }
}
