import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import {
  getOwnDataDescriptor,
  isPlainDataRecord,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
  readOwnDataValue,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { mapOwnValue } from './map-readers.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import type { MapOwnedFeatureInput } from './map-owned-feature-input.js';
import type { LyraMapImage } from './map-image-admission.js';
import type { CanonicalMapExternalLayer } from './map-data-layer-model.js';
import type { CanonicalMapChoropleth, CanonicalMapDataLayer } from './map-data-layer-runtime.js';
import { isRuntimeArray } from './map-descriptor-values.js';
import type { LyraMapStyleOverride } from './map-style-override-admission.js';
import { type CanonicalMapMarker, EMPTY_CANONICAL_MAP_MARKERS, projectMapMarkers } from './map-marker-projection.js';
import type { LyraMapOverlays, LyraMapOverlayGroup, LyraMapOverlayGroupOptions } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

/** The loaded data-layer runtime. Only paths holding a projected row or choropleth reach it, and a
 *  projection exists only once the runtime has loaded. */
export const layerRuntime = (): NonNullable<typeof loadMapDataLayerRuntime.loaded> => loadMapDataLayerRuntime.loaded!;

/** Whether a `dataLayers` value has rows to project; an empty or non-array value needs no runtime. */
function dataLayersRequested(value: unknown): boolean {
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

/** Most rows one merged field may carry; every admission limit is lower, so a longer merge fails
 *  there anyway and the copy itself stays bounded. */
const MAX_MERGED_OWNED_ROWS = 1024;

/** What a malformed base or group merges into: a value every owned-resource admission rejects,
 *  so the whole input fails closed exactly as the same mistake does without any group. */
const MALFORMED_OWNED_INPUT = Object.freeze({ malformed: true });

const FUNCTION_SOURCE = Function.prototype.toString;

const ARRAY_CONSTRUCTOR_SOURCE = FUNCTION_SOURCE.call(Array);

const OVERLAY_KEYS: ReadonlySet<string> = new Set(['sources', 'layers']);

const OVERLAY_GROUP_KEYS: ReadonlySet<string> = new Set(['sources', 'layers', 'images', 'styleOverrides']);

type OwnedOverlayInput = { readonly overlays: LyraMapOverlays; readonly images: readonly LyraMapImage[]; readonly styleOverrides: readonly LyraMapStyleOverride[] };

/** Own data rows of one merge field appended to `into`; `false` for an accessor, a hole, a
 *  non-array value or a merge past the bound. An absent field contributes nothing. */
function appendOwnedRows(into: unknown[], descriptor: ReturnType<typeof getOwnDataDescriptor>): boolean {
  if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) return true;
  if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return false;
  const value = descriptor.value;
  if (value === undefined) return true;
  if (!isRuntimeArray(value)) return false;
  // Admission accepts only plain arrays from any realm; a copy must not launder a subclass.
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

/** Only the named own enumerable keys, read without invoking a trap that could throw past here. */
function hasOnlyKeys(record: object, allowed: ReadonlySet<string>): boolean {
  return Object.keys(record).every(key => allowed.has(key));
}

/** `overlays`, `images` and `styleOverrides` with every group appended, read descriptor-safely. */
function mergeOwnedOverlayGroups(overlays: unknown, images: unknown, styleOverrides: unknown,
  groups: readonly LyraMapOverlayGroup[]): OwnedOverlayInput {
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
    const { overlays, images, styleOverrides } = this.ownedOverlayInput();
    return ownedFeaturesRequested(overlays, images, styleOverrides);
  }

  overlayGroupsChanged(): void {
    this.#overlayGroupRevision += 1;
    this.host.requestUpdate('overlays', OVERLAY_GROUP_CHANGE);
  }

  /** `overlays`, `images` and `styleOverrides` with every group merged in; the properties
   *  themselves while no group is set. Stable until any of them changes. */
  ownedOverlayInput(): { readonly overlays: LyraMapOverlays; readonly images: readonly LyraMapImage[]; readonly styleOverrides: readonly LyraMapStyleOverride[] } {
    const { overlays, images, styleOverrides } = this.host;
    if (!this.overlayGroups.size) return { overlays, images, styleOverrides };
    const key = [overlays, images, styleOverrides, this.#overlayGroupRevision];
    const cached = this.#ownedInputCache;
    if (cached && cached.key.every((value, index) => value === key[index])) return cached.value;
    const groups = [...this.overlayGroups.values()].sort((a, b) => a.order - b.order || a.sequence - b.sequence).map(entry => entry.group);
    const value = mergeOwnedOverlayGroups(overlays, images, styleOverrides, groups);
    this.#ownedInputCache = { key, value };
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
      if (dataLayersRequested(host.dataLayers)) host.requestUpdate('dataLayers', EMPTY_CANONICAL_MAP_DATA_LAYERS);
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
      (dataLayersRequested(this.host.dataLayers) || isSafeNonArrayObject(this.host.choropleth));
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
    this.choropleth = runtime?.projectMapChoropleth(source);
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
    if (!runtime && dataLayersRequested(source)) { this.#requestRuntime(); return EMPTY_CANONICAL_MAP_DATA_LAYERS; }
    this.dataLayersSource = source;
    this.#dataLayersBase = base; this.#dataLayersOrigin = origin;
    const model = runtime?.projectMapDataLayers(source, base, origin) ?? { ok: true, geojson: EMPTY_CANONICAL_MAP_DATA_LAYERS, external: [] };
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
