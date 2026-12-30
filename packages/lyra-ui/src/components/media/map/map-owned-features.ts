export { MapBasemapOrder } from './map-basemap-order.js';
export { planMapLayerOrder } from './map-layer-order.js';
export { MapExternalSourceEffects } from './map-external-source-effects.js';
import { getInheritedPropertyDescriptor, getOwnDataDescriptor, isPlainDataRecord } from '../../../internal/data-descriptors.js';
import { isAbortError } from '../../../internal/resource-loader.js';
import { loadMapImageRuntime, loadMapStyleOverrideRuntime } from './map-resource-feature-loaders.js';
import { admitMapImages, MAP_IMAGE_LIMITS, type LyraMapImage } from './map-image-admission.js';
import type { prepareMapImages, PreparedMapImage } from './map-images.js';
import type { MapLibreMapCapability } from './map-loader.js';
import { failMapResources as failed, type MapOwnedFeatureInput } from './map-owned-feature-input.js';
import { admitMapOverlays, type MapOwnedOverlaySnapshot } from './map-overlay-admission.js';
import { MapOwnedResources, sameSnapshot, type MapOwnedResourcePeer, type MapOwnedSourceChange } from './map-owned-resources.js';
import { expandMapStyleOverrides, projectMapStyleOverrides, type LyraMapStyleValue } from './map-style-override-admission.js';
import type { LyraMapStyleLayer } from './map-interaction-options.js';
import type { MapStyleOverridePeer, MapStyleOverrides } from './map-style-overrides.js';
import { planMapSourceUpdate } from './map-source-updates.js';

import { MapImageProvider } from './map-image-provider.js';

// Admission runs here too, so a map without overlays, images or overrides never loads it.
export { snapshotMapOwnedFeatureInput } from './map-owned-feature-input.js';
export { projectMapStyleOverrides };
export interface MapOwnedFeatureContext {
  readonly owner: Element;
  readonly signal: AbortSignal;
  readonly isCurrent: () => boolean;
  readonly isGeneratedLayer: (id: string) => boolean;
  readonly resolve: (value: LyraMapStyleValue, property: string) => unknown;
  readonly beforeSourceChange?: (change: MapOwnedSourceChange) => void;
  /** The current basemap layers that `styleOverrides` selectors match against. */
  readonly styleLayers?: () => readonly LyraMapStyleLayer[];
}
interface CachedImage { readonly descriptor: LyraMapImage; readonly image: PreparedMapImage; }
function aborted(): never { throw new DOMException('Map resource work was cancelled.', 'AbortError'); }
/** Field-wise comparison of admitted descriptors; it never serializes the inline SVG markup. */
function sameImage(left: LyraMapImage, right: LyraMapImage): boolean {
  const a = left.source, b = right.source;
  return left.id === right.id && left.width === right.width && left.height === right.height &&
    left.pixelRatio === right.pixelRatio && (left.sdf === true) === (right.sdf === true) &&
    (a.kind === 'svg' ? b.kind === 'svg' && a.markup === b.markup : b.kind === 'url' && a.url === b.url);
}

/**
 * Overlay layers whose paint values resolve through the element (theme tokens, modern color
 * functions) before they reach the engine. Unchanged layers keep their admitted identity, so a
 * theme that resolves to the same colors leaves every native layer in place.
 */
function resolveOverlayPaint(overlays: MapOwnedOverlaySnapshot, resolve: MapOwnedFeatureContext['resolve']): MapOwnedOverlaySnapshot {
  let changed = false;
  const layers = overlays.layers.map(entry => {
    const paint = entry.layer['paint'];
    if (!isPlainDataRecord(paint)) return entry;
    let differs = false;
    const resolved: Record<string, unknown> = {};
    for (const [property, value] of Object.entries(paint)) {
      const next = resolve(value as LyraMapStyleValue, property);
      if (!sameSnapshot(next, value)) differs = true;
      resolved[property] = next;
    }
    if (!differs) return entry;
    changed = true;
    return Object.freeze({ ...entry, layer: Object.freeze({ ...entry.layer, paint: Object.freeze(resolved) }) });
  });
  return changed ? Object.freeze({ sources: overlays.sources, layers: Object.freeze(layers) }) : overlays;
}

/** Resolve theme paint and re-admit its final bytes before any peer work. */
export function resolveMapOwnedOverlayPaint(overlays: MapOwnedOverlaySnapshot,
  resolve: MapOwnedFeatureContext['resolve']): MapOwnedOverlaySnapshot {
  const admitted = admitMapOverlays(resolveOverlayPaint(overlays, resolve));
  if (!admitted.ok) failed();
  return admitted.overlays;
}

/**
 * The admitted paint of `overlays.layers` as text, so the element can discover the theme tokens it
 * names without snapshotting overlay source data. Empty for unusable input.
 */
export function overlayPaintText(overlays: unknown): string {
  try {
    if (!isPlainDataRecord(overlays)) return '';
    const layers = getOwnDataDescriptor(overlays, 'layers');
    if (typeof layers !== 'object' || layers.value === undefined) return '';
    const admitted = admitMapOverlays({ layers: layers.value });
    return admitted.ok ? JSON.stringify(admitted.overlays.layers.map(entry => entry.layer['paint'] ?? null)) : '';
  } catch { return ''; }
}

function imageUsage(images: ReadonlyMap<string, CachedImage>) {
  let encodedBytes = 0, decodedPixels = 0, backingPixels = 0;
  for (const { image } of images.values()) {
    // Older injected preparers without accounting are conservatively charged a whole batch.
    encodedBytes += image.encodedBytes ?? MAP_IMAGE_LIMITS.totalBytes;
    decodedPixels += image.decodedPixels ?? MAP_IMAGE_LIMITS.totalPixels;
    backingPixels += image.width * image.height;
  }
  return { count: images.size, encodedBytes, decodedPixels, backingPixels };
}

/** Image fetching, sanitizing and rasterizing load only once admitted images need preparing. */
const prepareOnDemand: typeof prepareMapImages = async (value, context, services) =>
  (loadMapImageRuntime.loaded ?? await loadMapImageRuntime()).prepareMapImages(value,
    { ...context, fetchController: new AbortController() }, services);

/** Coordinates admitted resources and portable image preparation for one component owner. */
export class MapOwnedFeatures {
  readonly #resources = new MapOwnedResources();
  readonly #provider = new MapImageProvider();
  #overrides?: MapStyleOverrides;
  #cache = new Map<string, CachedImage>();
  #peer?: MapLibreMapCapability;
  #resourcePeer?: MapOwnedResourcePeer;
  #overridePeer?: MapStyleOverridePeer;
  #abort?: AbortController;
  #epoch = 0;
  #hasResources = false;
  #committedResources?: { readonly map: MapLibreMapCapability; readonly style: unknown;
    readonly overlays: MapOwnedOverlaySnapshot; readonly images: readonly PreparedMapImage[]; readonly layerIds: readonly string[] };
  #interactionResources?: { readonly map: MapLibreMapCapability; readonly style: unknown;
    readonly overlays: MapOwnedOverlaySnapshot };
  #hasOverrides = false;
  #overriding = false;
  #disposing = false;

  constructor(private readonly prepareImages: typeof prepareMapImages = prepareOnDemand) {}

  ownsLayer(id: string): boolean { return this.#resources.ownsLayer(id); }
  ownsGeoJsonSource(id: string): boolean { return this.#resources.ownsGeoJsonSource(id); }

  /** Advance the geometry of a private drawing or playback source only if the previous
   * frame is still the one installed. All structural changes go through reconcile. */
  updateGeometry(map: MapLibreMapCapability, style: unknown, id: string, previousData: unknown,
    data: unknown, isCurrent: () => boolean): boolean {
    const committed = this.#committedResources, epoch = this.#epoch;
    if (!committed || this.#abort || this.#disposing || committed.map !== map ||
        !Object.is(committed.style, style) || !previousData) return false;
    const previous = committed.overlays.sources.find(row => row.id === id);
    if (!previous || previous.source['data'] !== previousData || previous.source['type'] !== 'geojson') return false;
    const admitted = admitMapOverlays({ sources: [{ id, source: { type: 'geojson', data } }] });
    if (!admitted.ok) return false;
    const next = admitted.overlays.sources[0]!;
    const current = () => epoch === this.#epoch && this.#committedResources === committed && isCurrent();
    if (!this.#resources.updateGeometry(previous, next, current)) {
      if (this.#committedResources === committed) {
        this.#interactionResources = undefined;
        this.#committedResources = undefined;
      }
      return false;
    }
    const sources = committed.overlays.sources.map(row => row === previous ? next : row);
    const overlays = Object.freeze({ sources: Object.freeze(sources), layers: committed.overlays.layers });
    this.#committedResources = { ...committed, overlays };
    this.#interactionResources = this.#committedResources;
    return true;
  }

  /** A GeoJSON data refresh can keep the committed hit routes while preparation waits. */
  canRetainInteractions(map: MapLibreMapCapability, style: unknown, overlays: MapOwnedOverlaySnapshot): boolean {
    const committed = this.#interactionResources;
    if (!committed || committed.map !== map || !Object.is(committed.style, style) ||
      !sameSnapshot(committed.overlays.layers, overlays.layers) || committed.overlays.sources.length !== overlays.sources.length) return false;
    try {
      return overlays.sources.every((next, index) => {
        const previous = committed.overlays.sources[index]!;
        if (previous.id !== next.id) return false;
        if (sameSnapshot(previous.source, next.source)) return true;
        return previous.source['type'] === 'geojson' && next.source['type'] === 'geojson' &&
          planMapSourceUpdate(map.getSource(next.id), previous.source, next.source) !== undefined;
      });
    } catch { return false; }
  }

  /** Installs, replaces or removes the lazy `imageProvider` for one live engine. */
  configureImageProvider(map: MapLibreMapCapability | undefined, provider: unknown, owner: Element, onBudgetExceeded?: () => void): void {
    this.#provider.configure(map, provider, {
      owner, prepare: this.prepareImages, onBudgetExceeded,
      ownedIds: () => this.#cache,
      ownedUsage: () => imageUsage(this.#cache),
    });
  }

  cancel(): void {
    const abort = this.#abort;
    this.#abort = undefined; this.#epoch += 1;
    this.#resources.cancel(); this.#provider.cancelOwnedUpdate();
    if (this.#overriding) this.#overrides?.reset();
    abort?.abort();
  }

  /** The engine must be removed first: retained pixels can still belong to its image atlas. */
  dispose(): void {
    if (this.#disposing) return;
    this.#disposing = true;
    try {
      this.#provider.dispose(); this.cancel(); this.#resources.dispose(); this.#overrides?.reset(); this.#cache.clear();
      this.#peer = undefined; this.#resourcePeer = undefined; this.#overridePeer = undefined;
      this.#hasResources = false; this.#hasOverrides = false; this.#committedResources = undefined;
      this.#interactionResources = undefined;
    } finally { this.#disposing = false; }
  }

  async reconcile(map: MapLibreMapCapability, style: unknown, input: MapOwnedFeatureInput, context: MapOwnedFeatureContext): Promise<void> {
    if (this.#disposing) aborted();
    const previous = this.#abort;
    const controller = new AbortController(); this.#abort = controller;
    const epoch = ++this.#epoch;
    const current = (): boolean => {
      try { return this.#epoch === epoch && this.#abort === controller && !controller.signal.aborted &&
        !context.signal.aborted && context.isCurrent() && this.#epoch === epoch && this.#abort === controller &&
        !controller.signal.aborted && !context.signal.aborted; } catch { return false; }
    };
    const check = (): void => { if (!current()) aborted(); };
    const cancel = (): void => {
      controller.abort();
      if (this.#epoch === epoch) { this.#resources.cancel(); if (this.#overriding) this.#overrides?.reset(); }
    };
    context.signal.addEventListener('abort', cancel, { once: true });
    this.#resources.cancel();
    previous?.abort(); this.#provider.cancelOwnedUpdate();
    const created: PreparedMapImage[] = []; let transferred = false;
    let imageUpdate: ReturnType<MapImageProvider['beginOwnedUpdate']> | undefined;
    try {
      check();
      const overlays = admitMapOverlays(input.overlays);
      const images = admitMapImages(input.images);
      const overrides = projectMapStyleOverrides(input.styleOverrides);
      check();
      if (!overlays.ok || !images.ok || !overrides) failed();
      const overlaySnapshot = resolveMapOwnedOverlayPaint(overlays.overlays, context.resolve);
      check();
      const hasResources = overlays.overlays.sources.length > 0 || overlays.overlays.layers.length > 0 || images.images.length > 0;
      const hasOverrides = overrides.length > 0;
      if (!hasResources && !hasOverrides && !this.#hasResources && !this.#hasOverrides) return;
      if (hasOverrides && !this.#overrides) {
        // Basemap override ownership loads once an override is requested, before any native
        // mutation, so a slow or failed load never leaves resources applied without overrides.
        const runtime = loadMapStyleOverrideRuntime.loaded ?? await loadMapStyleOverrideRuntime();
        check();
        this.#overrides ??= new runtime.MapStyleOverrides();
      }
      this.#bind(map);
      imageUpdate = this.#provider.beginOwnedUpdate(images.images.map(descriptor => descriptor.id));
      const desired = new Map<string, CachedImage>();
      const changed = images.images.filter(descriptor => {
        const cached = this.#cache.get(descriptor.id);
        if (cached !== undefined && sameImage(cached.descriptor, descriptor) && cached.image.image) { desired.set(descriptor.id, cached); return false; }
        return true;
      });
      if (changed.length > 0) {
        // Reserve known backing sizes before a concurrent provider can spend them.
        const usage = imageUsage(desired);
        usage.count += changed.length;
        for (const entry of changed) usage.backingPixels += entry.width * entry.height;
        if (!imageUpdate.budget(usage)) failed();
        const prepared = await this.prepareImages(changed, { owner: context.owner, signal: controller.signal, isCurrent: current });
        if (prepared.ok) created.push(...prepared.images);
        check();
        if (!prepared.ok || prepared.images.length !== changed.length) failed();
        for (let index = 0; index < changed.length; index += 1) {
          const descriptor = changed[index]!; const image = prepared.images[index];
          if (!image || image.id !== descriptor.id) failed();
          desired.set(descriptor.id, { descriptor, image });
        }
      }
      if (!imageUpdate.budget(imageUsage(desired))) failed();
      check();
      const desiredImages = images.images.map(descriptor => desired.get(descriptor.id)!.image);
      const committed = this.#committedResources;
      const unchanged = committed?.map === map && Object.is(committed.style, style) &&
        sameSnapshot(committed.overlays, overlaySnapshot) &&
        committed.images.length === desiredImages.length && committed.images.every((image, index) => image === desiredImages[index]) &&
        sameSnapshot(committed.layerIds, this.#resourcePeer!.layerIds());
      check();
      if ((hasResources || this.#hasResources) && !unchanged) {
        if (typeof map.getStyle !== 'function' || typeof map.moveLayer !== 'function') failed();
        if (images.images.length > 0 || this.#cache.size > 0) {
          if (typeof map.hasImage !== 'function' || typeof map.addImage !== 'function' || typeof map.removeImage !== 'function') failed();
        }
        // An ID that `images` now owns replaces its lazily provided copy instead of colliding.
        imageUpdate.detach(); check();
        transferred = true; this.#hasResources = true; this.#committedResources = undefined;
        const result = await this.#resources.reconcile(this.#resourcePeer!, style, overlaySnapshot, desiredImages, {
            isCurrent: current,
            beforeMutation: () => {
              check();
              this.#interactionResources = undefined;
              imageUpdate!.beforeNativeMutation(); check();
            },
            // Release the native lease before callback-queued work runs, not after this await.
            afterMutation: (safeToRestore, committed) => {
              imageUpdate!.settleNative(safeToRestore, committed);
              // Record the committed catalog at the native boundary, before any await can cancel.
              if (committed && this.#peer === map) { this.#cache = desired; this.#hasResources = hasResources; }
            },
            beforeSourceChange: context.beforeSourceChange,
            prepare: async (requirements, signal) => {
              if (typeof map.prepareFeatures === 'function') await map.prepareFeatures(requirements, { signal });
            },
          });
        check();
        if (!result.ok) failed();
        const layerIds = this.#resourcePeer!.layerIds(); check();
        this.#cache = desired; this.#hasResources = hasResources;
        imageUpdate.commit(); check();
        this.#committedResources = { map, style, overlays: overlaySnapshot, images: desiredImages, layerIds };
        this.#interactionResources = this.#committedResources;
      }
      if (hasOverrides || this.#hasOverrides) {
        if (typeof map.getPaintProperty !== 'function' || typeof map.getLayoutProperty !== 'function' ||
          typeof map.setLayoutProperty !== 'function' || typeof map.triggerRepaint !== 'function') failed();
        // Created above for requested overrides; earlier overrides created it when they were applied.
        const owner = this.#overrides;
        if (!owner) failed();
        this.#overriding = true;
        const result = (() => {
          try {
            const targets = expandMapStyleOverrides(overrides, context.styleLayers?.() ?? []);
            if (!targets) failed();
            return owner.reconcile(this.#overridePeer!, style, targets, {
              isOwned: id => this.#resources.ownsLayer(id) || context.isGeneratedLayer(id),
              resolve: (value, detail) => context.resolve(value, detail.property),
            });
          } finally { this.#overriding = false; }
        })();
        check();
        if (!result.accepted || result.diagnostics.some(entry => entry.code !== 'external-change' && entry.code !== 'missing-layer')) failed();
        this.#hasOverrides = hasOverrides;
      }
    } catch (error) {
      if (!current() || isAbortError(error)) aborted();
      failed();
    } finally {
      const restorationFailed = imageUpdate?.rollback() === false && current();
      context.signal.removeEventListener('abort', cancel);
      if (!transferred) for (const image of created) image.dispose();
      if (this.#abort === controller) this.#abort = undefined;
      if (restorationFailed) failed();
    }
  }

  #bind(map: MapLibreMapCapability): void {
    if (this.#peer === map) return;
    this.#peer = map;
    // Optional setters are data methods, never native accessors with side effects. Capture their
    // receiver once so registry guards directly bracket the callback-capable invocation.
    const nativeMethod = (key: string): ((...args: unknown[]) => unknown) | undefined => {
      const descriptor = getInheritedPropertyDescriptor(map, key);
      return descriptor && Object.hasOwn(descriptor, 'value') && typeof descriptor.value === 'function'
        ? (...args) => Reflect.apply(descriptor.value as (...values: unknown[]) => unknown, map, args) : undefined;
    };
    const setPaintProperty = nativeMethod('setPaintProperty'), setLayoutProperty = nativeMethod('setLayoutProperty');
    const setFilter = nativeMethod('setFilter'), setLayerZoomRange = nativeMethod('setLayerZoomRange'), triggerRepaint = nativeMethod('triggerRepaint');
    this.#resourcePeer = {
      getSource: id => map.getSource(id), getLayer: id => map.getLayer(id),
      layerIds: () => {
        const layers = map.getStyle!().layers;
        if (!Array.isArray(layers) || layers.length > 20_000) failed();
        return layers.map(layer => layer.id);
      },
      // Native sources may update their options; retain the immutable journal and opaque payload identities.
      addSource: (id, source) => map.addSource(id, { ...source }), removeSource: id => map.removeSource(id),
      planSourceUpdate: (id, previous, next, checkCurrent) => planMapSourceUpdate(map.getSource(id), previous, next, checkCurrent),
      addLayer: (layer, before) => map.addLayer(layer, before), removeLayer: id => map.removeLayer(id),
      moveLayer: (id, before) => map.moveLayer!(id, before),
      ...(setPaintProperty ? { setPaintProperty } : {}), ...(setLayoutProperty ? { setLayoutProperty } : {}),
      ...(setFilter ? { setFilter } : {}), ...(setLayerZoomRange ? { setLayerZoomRange } : {}),
      ...(triggerRepaint ? { triggerRepaint } : {}),
      hasImage: id => map.hasImage!(id), addImage: (id, image, options) => map.addImage!(id, image, options),
      removeImage: id => map.removeImage!(id),
    };
    this.#overridePeer = {
      getLayer: id => map.getLayer(id), getPaintProperty: (id, property) => map.getPaintProperty!(id, property),
      getLayoutProperty: (id, property) => map.getLayoutProperty!(id, property),
      setPaintProperty: (id, property, value) => map.setPaintProperty(id, property, value),
      setLayoutProperty: (id, property, value) => map.setLayoutProperty!(id, property, value),
      triggerRepaint: () => map.triggerRepaint!(),
    };
  }
}

export { buildMapExternalLayers } from './map-external-layer-builder.js';
export { mapLayerEngine as layerEngine } from './map-resource-engine.js';
