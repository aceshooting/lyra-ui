import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import {
  isPlainDataRecord,
  readOwnArrayLength,
} from '../../../internal/data-descriptors.js';
import { mapOwnValue } from './map-readers.js';
import { loadMapDataLayerRuntime, loadMapDrawingRuntime, loadMapOwnedFeatureRuntime } from './map-feature-loader.js';
import type { MapOwnedFeatureInput } from './map-owned-feature-input.js';
import type { LyraMapImage } from './map-image-admission.js';
import type { CanonicalMapChoropleth, CanonicalMapDataLayer, CanonicalMapExternalLayer } from './map-data-layer-model.js';
import type { LyraMapStyleOverride } from './map-style-override-admission.js';
import { type CanonicalMapMarker, EMPTY_CANONICAL_MAP_MARKERS, projectMapMarkers } from './map-marker-projection.js';
import type { GeoJsonProjectionCache } from './map-geojson-diff.js';
import type { LyraMapOverlays, LyraMapOverlayGroup, LyraMapOverlayGroupOptions } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

/** The loaded data-layer runtime. Only paths holding a projected row or choropleth reach it, and a
 *  projection exists only once the runtime has loaded. */
export const layerRuntime = (): NonNullable<typeof loadMapDataLayerRuntime.loaded> => loadMapDataLayerRuntime.loaded!;

/** The shared layer/resource/paint/hit-test engine, loaded with data-layer, owned-feature, or drawing runtimes. */
export const loadedLayerEngine = () =>
  loadMapDataLayerRuntime.loaded?.layerEngine ??
  loadMapOwnedFeatureRuntime.loaded?.layerEngine ??
  loadMapDrawingRuntime.loaded?.layerEngine;

/** Whether a list value has rows to project; an empty or non-array value needs no runtime. */
export function listRequested(value: unknown): boolean {
  try {
    return Array.isArray(value) && (readOwnArrayLength(value) ?? 0) > 0;
  } catch {
    return true;
  }
}

/** The admitted form of the default, empty `overlays`, `images` and `styleOverrides`. */
export const NO_OWNED_FEATURES: MapOwnedFeatureInput = Object.freeze({
  overlays: Object.freeze({ sources: Object.freeze([]), layers: Object.freeze([]) }),
  images: Object.freeze([]), styleOverrides: Object.freeze([]),
});

/** Conservatively true unless every input is an empty plain default, which needs no admission. */
export function ownedFeaturesRequested(overlays: unknown, images: unknown, styleOverrides: unknown): boolean {
  try {
    const empty = (value: unknown): boolean => Array.isArray(value) && Object.getPrototypeOf(value) === Array.prototype && readOwnArrayLength(value) === 0;
    return !(isPlainDataRecord(overlays) && Object.getPrototypeOf(overlays) === Object.prototype && Reflect.ownKeys(overlays).length === 0 &&
      empty(images) && empty(styleOverrides));
  } catch { return true; }
}

/** Marks a group change as an `overlays` change, so it takes the same update path. */
const OVERLAY_GROUP_CHANGE = Object.freeze({});

export const EMPTY_CANONICAL_MAP_DATA_LAYERS: readonly CanonicalMapDataLayer[] = Object.freeze([]);

export const UNPROJECTED_MAP_VALUE = Symbol('unprojected-map-value');

declare module './map-session-context.js' {
  interface MapServices { readonly model: MapLayerInputs; }
}

type Session = Pick<MapServices, 'engine' | 'pendingLoads' | 'trackFeatureLoad' | 'view'>;

export class MapLayerInputs {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  geoJsonRefreshRequested = false;
  refreshingGeoJson = false;
  geoJsonCache?: GeoJsonProjectionCache;
  readonly overlayGroups = new Map<string | symbol, { readonly order: number; readonly sequence: number; readonly group: LyraMapOverlayGroup }>();
  #overlayGroupSequence = 0;
  #overlayGroupRevision = 0;
  #ownedInputCache?: { readonly key: readonly unknown[]; readonly value: { readonly overlays: LyraMapOverlays; readonly images: readonly LyraMapImage[]; readonly styleOverrides: readonly LyraMapStyleOverride[] } };

  setOverlayGroup(key: string, group: LyraMapOverlayGroup, options: LyraMapOverlayGroupOptions = {}): boolean {
    if (typeof key !== 'string' || !key || !isPlainDataRecord(group)) return false;
    const requestedOrder = mapOwnValue(options, 'order');
    const order = typeof requestedOrder === 'number' && Number.isFinite(requestedOrder) ? requestedOrder : 0;
    const previous = this.overlayGroups.get(key);
    if (previous?.group === group && previous.order === order) return true;
    this.overlayGroups.set(key, { order, sequence: previous?.sequence ?? this.#overlayGroupSequence++, group });
    this.overlayGroupsChanged();
    return true;
  }

  removeOverlayGroup(key: string): boolean {
    if (!this.overlayGroups.delete(key)) return false;
    this.overlayGroupsChanged();
    return true;
  }

  sameOwnedOverlayInput(overlays: unknown, images: unknown, styleOverrides: unknown): boolean {
    const current = this.ownedOverlayInput();
    return current.overlays === overlays && current.images === images && current.styleOverrides === styleOverrides;
  }

  ownedFeatureInputRequested(): boolean {
    if (this.overlayGroups.size > 0) return true;
    const { overlays, images, styleOverrides } = this.host;
    return ownedFeaturesRequested(overlays, images, styleOverrides);
  }

  overlayGroupsChanged(previousFrame?: unknown): void {
    this.#overlayGroupRevision += 1;
    this.#ownedInputCache = undefined;
    // Keep the latest frame available for a style replay. Lit retains the first previous
    // value across coalesced seeks, and a concurrent catalog change still wins.
    if (previousFrame) this.host.requestUpdate('playbackFrame', previousFrame);
    else this.host.requestUpdate('overlays', OVERLAY_GROUP_CHANGE);
  }

  /** `overlays`, `images` and `styleOverrides` with every group merged in; the properties
   *  themselves while no group is set. Stable until any of them changes. */
  ownedOverlayInput(): { readonly overlays: LyraMapOverlays; readonly images: readonly LyraMapImage[]; readonly styleOverrides: readonly LyraMapStyleOverride[] } {
    const { overlays, images, styleOverrides } = this.host;
    if (!this.overlayGroups.size) return { overlays, images, styleOverrides };
    const engine = loadedLayerEngine();
    if (!engine) return { overlays, images, styleOverrides };
    const revision = this.#overlayGroupRevision;
    const key = [overlays, images, styleOverrides, revision];
    const cached = this.#ownedInputCache;
    if (cached && cached.key.every((value, index) => value === key[index])) return cached.value;
    const groups = [...this.overlayGroups.values()].sort((a, b) => a.order - b.order || a.sequence - b.sequence).map(entry => entry.group);
    const value = engine.mergeOwnedOverlayGroups(overlays, images, styleOverrides, groups);
    if (revision === this.#overlayGroupRevision) this.#ownedInputCache = { key, value };
    return value;
  }

  #choroplethSource: unknown = UNPROJECTED_MAP_VALUE;
  choropleth: CanonicalMapChoropleth | undefined;
  dataLayersSource: unknown = UNPROJECTED_MAP_VALUE;
  #dataLayersBase = '';
  #dataLayersOrigin = '';
  externalLayers: readonly CanonicalMapExternalLayer[] = [];
  invalidModel = false;
  pendingDataLayerIssue = false;

  setStyleIssue(issue: boolean): void {
    const { view } = this.session;
    if (issue === view.styleIssue) return;
    view.styleIssue = issue;
    if (issue && this.host.isConnected) view.announcements.announceAssertive(view.localize('mapInitializationFailed'));
  }

  setDataLayerIssue(issue: boolean): void {
    const { view } = this.session;
    this.pendingDataLayerIssue = issue;
    view.scheduleAfterUpdate(() => {
      const next = this.pendingDataLayerIssue;
      if (next === view.dataLayerIssue) return;
      view.dataLayerIssue = next;
      if (next && this.host.isConnected) view.announcements.announceAssertive(view.localize('mapInitializationFailed'));
    }, 'map-data-layer-feedback');
  }
  /** The pending projection-runtime import for `dataLayers`/`choropleth`, until it settles. */
  load?: Promise<void>;
  loadFailed = false;

  /** Starts the projection runtime once; its arrival re-applies both inputs as a fresh assignment. */
  #requestRuntime(): void {
    const host = this.host;
    if (this.load || this.loadFailed) return;
    const finish = (): void => {
      if (this.load === load) this.load = undefined;
      if (listRequested(host.dataLayers)) host.requestUpdate('dataLayers', EMPTY_CANONICAL_MAP_DATA_LAYERS);
      if (isSafeNonArrayObject(host.choropleth)) host.requestUpdate('choropleth', null);
      if (host.isConnected) this.session.engine.tryConstructMap();
    };
    const load = this.load = this.session.pendingLoads.observeSettled(
      loadMapDataLayerRuntime(),
      finish,
      () => {
        this.loadFailed = true;
        this.setDataLayerIssue(true);
        finish();
      },
      () => { if (this.load === load) this.load = undefined; },
    );
    this.session.trackFeatureLoad(load);
  }

  /** Whether a requested `dataLayers` or `choropleth` cannot be shown because its runtime failed to load. */
  runtimeUnavailable(): boolean {
    return this.loadFailed && !loadMapDataLayerRuntime.loaded &&
      (listRequested(this.host.dataLayers) || isSafeNonArrayObject(this.host.choropleth));
  }

  /** Projects both inputs, which starts their runtime when needed; true while it is still loading. */
  runtimePending(): boolean {
    void this.canonicalDataLayers; void this.canonicalChoropleth;
    return this.load !== undefined;
  }
  dataLayers: readonly CanonicalMapDataLayer[] = EMPTY_CANONICAL_MAP_DATA_LAYERS;
  #markersSource: unknown = UNPROJECTED_MAP_VALUE;
  private markers: readonly CanonicalMapMarker[] = EMPTY_CANONICAL_MAP_MARKERS;

  /** A property assignment gets one descriptor projection; every subsequent map path uses it. */
  get canonicalChoropleth(): CanonicalMapChoropleth | undefined {
    const source = this.host.choropleth;
    if (Object.is(source, this.#choroplethSource)) return this.choropleth;
    const runtime = loadMapDataLayerRuntime.loaded;
    if (!runtime && isSafeNonArrayObject(source)) { this.#requestRuntime(); return undefined; }
    this.#choroplethSource = source;
    if (runtime) this.geoJsonCache ??= runtime.createGeoJsonProjectionCache();
    this.choropleth = runtime?.projectMapChoropleth(source, this.geoJsonCache);
    return this.choropleth;
  }

  get canonicalDataLayers(): readonly CanonicalMapDataLayer[] {
    const source = this.host.dataLayers;
    // Server rendering has no owner document; relative URLs then resolve against no base, and the
    // hydrated client re-projects once its document supplies one.
    const document = this.host.ownerDocument as Document | null | undefined;
    const base = document?.baseURI ?? '', origin = document?.defaultView?.origin ?? 'null';
    if (Object.is(source, this.dataLayersSource) && base === this.#dataLayersBase && origin === this.#dataLayersOrigin) return this.dataLayers;
    const runtime = loadMapDataLayerRuntime.loaded;
    // Until the projection runtime arrives the map shows no rows; its arrival re-runs this update.
    if (!runtime && listRequested(source)) { this.#requestRuntime(); return EMPTY_CANONICAL_MAP_DATA_LAYERS; }
    this.dataLayersSource = source;
    this.#dataLayersBase = base; this.#dataLayersOrigin = origin;
    if (runtime) this.geoJsonCache ??= runtime.createGeoJsonProjectionCache();
    const model = runtime?.projectMapDataLayers(source, base, origin, this.geoJsonCache) ?? { ok: true, geojson: EMPTY_CANONICAL_MAP_DATA_LAYERS, external: [] };
    this.invalidModel = !model.ok;
    if (model.ok) {
      this.dataLayers = model.geojson;
      this.externalLayers = model.external;
    }
    return this.dataLayers;
  }

  get canonicalMarkers(): readonly CanonicalMapMarker[] {
    const source = this.host.markers;
    if (Object.is(source, this.#markersSource)) return this.markers;
    this.#markersSource = source;
    this.markers = projectMapMarkers(source);
    return this.markers;
  }
}
