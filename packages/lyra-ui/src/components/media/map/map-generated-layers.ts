import type { Feature } from 'geojson';
import { getOwnDataDescriptor, isPlainDataRecord, MISSING_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { litDevWarnings } from '../../../internal/dev-warning.js';
import type { LyraMapFeatureRequirements, MapLibreGeoJsonSource, MapLibreMapCapability } from './map-loader.js';
import { mapOwnValue } from './map-readers.js';
import { loadMapOwnedFeatureRuntime } from './map-feature-loader.js';
import type { MapOwnedOverlaySnapshot, LyraMapOverlayLayer } from './map-overlay-admission.js';
import type { MapLayerOrderGroup } from './map-layer-order.js';
import type { buildMapExternalLayers } from './map-external-layer-builder.js';
import type { CanonicalMapExternalLayer } from './map-data-layer-model.js';
import type { CanonicalMapDataLayer } from './map-data-layer-runtime.js';
import { boundedOwnArrayLength, isUnsafeDescriptor, optionalDescriptorValue } from './map-descriptor-values.js';
import type { MapBasemapOrder, MapBasemapOrderDraft } from './map-basemap-order.js';
import type { CanonicalGeoJsonProjection } from './map-geojson-diff.js';
import { isFiniteCoordinate } from './map-fit.js';
import { resolvedMapPaintColor, resolvedLayerColor } from './map-paint-color.js';
import type { LyraMapSourceDataDiff } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { layerRuntime, EMPTY_CANONICAL_MAP_DATA_LAYERS } from './map-layer-inputs.js';

/** Stops an asynchronous map update that a newer one replaced. */
function requireCurrentUpdate(current: () => boolean): void {
  if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
}

/** Immutable descriptor projection used exclusively after a layer reaches the map boundary. */
export interface MapLayerIdentityDraft {
  readonly geojson: Map<string, string>;
  readonly external: Map<string, string>;
  nextGeojson: number;
  nextExternal: number;
  externalStyle: number;
}

/**
 * Every layer suffix one `dataLayers` entry can own, across all kinds.
 *
 * Single source of truth on purpose: removal, private-id collision avoidance and the click
 * hit-test all enumerate layer ids, and a new kind that taught only one of them about its suffix
 * would leak layers on removal, or report a click on its own layer as open water.
 */
export const DATA_LAYER_SUFFIXES = [
  '-fill',
  '-line',
  '-circle',
  '-point-icon',
  '-point-image',
  '-cluster',
  '-cluster-count',
  '-heatmap',
  '-label',
] as const;

/** Heatmaps have no queryable features. Cluster labels duplicate their circles and would hide them as
 * the topmost hit. */
export const QUERYABLE_DATA_LAYER_SUFFIXES = ['-fill', '-line', '-circle', '-cluster', '-point-icon', '-point-image', '-label'] as const;

/**
 * The rendering shape one entry asks for, as a comparable string. Two entries with the same shape
 * can reuse a source and its layers; a change means a full rebuild (see `shapes`).
 */
export function dataLayerShape(layer: CanonicalMapDataLayer): string {
  if (layer.kind === 'heatmap') return 'heatmap';
  const cluster = layer.cluster;
  if (!cluster) return 'auto';
  return `cluster:${cluster.radius}:${cluster.maxZoom}:${cluster.countFont?.join(',') ?? ''}`;
}

/**
 * Warns once per (source, property) when the descriptor metadata for a feature property carries
 * an integer too large to be tiled. The component never walks the peer-facing GeoJSON value here.
 */
export function warnOnUntileableProperties(
  projection: CanonicalGeoJsonProjection,
  sourceLabel: string,
): void {
  if (!DEV_DIAGNOSTICS || !litDevWarnings()) return;
  for (const feature of projection.diagnostics) {
    for (const [key, value] of feature.properties) {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      if (Math.abs(value) <= Number.MAX_SAFE_INTEGER) continue;
      const identity = feature.id ?? `index ${feature.index}`;
      if (DEV_DIAGNOSTICS) devWarnOnce(
        `lyra-map-untileable-property:${sourceLabel}:${key}`,
        `<lr-map>: feature ${String(identity)} in "${sourceLabel}" carries ${key}=${value}, which is `
          + 'too large to survive maplibre-gl\'s vector-tile encoding. Tiling happens in a worker, '
          + 'so the failure would reach you only as an opaque "Given varint doesn\'t fit into 10 '
          + 'bytes" error while the rest of the layer still paints. Carry a reduced figure in the '
          + 'feature and keep the exact value in your own data.'
      );
    }
  }
}

declare module './map-session-context.js' {
  interface MapServices { readonly layers: MapGeneratedLayers; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'styleLoaded'
  | 'fill' | 'model' | 'paint' | 'readiness' | 'resources' | 'state' | 'symbols' | 'view'>;

export class MapGeneratedLayers {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  committedDataLayers: readonly CanonicalMapDataLayer[] = EMPTY_CANONICAL_MAP_DATA_LAYERS;
  committedExternalLayers: readonly CanonicalMapExternalLayer[] = [];
  groupOrderActive = false;
  basemapOrder?: MapBasemapOrder;
  readonly plannedDataLayerIds = new Map<string, string>();
  // Maps the declarative public source id to the component-owned MapLibre id used for it. The
  // generated ids prevent a base style from being updated or removed merely because it happens to
  // use the same id as one of this component's data layers.
  sourceIds = new Map<string, string>();
  /** Changing layer kind or cluster settings requires rebuilding the affected source and layers.
   * MapLibre fixes clustering options at source creation. */
  shapes = new Map<string, string>();
  /** Last GeoJSON applied per resolved source id, so an update can be diffed against it rather
   *  than replacing the whole source. Holds a reference, not a copy -- it is only ever compared. */
  appliedGeoJson = new Map<string, CanonicalGeoJsonProjection>();
  readonly #sourceDataRevisions = new WeakMap<MapLibreGeoJsonSource, number>();
  nextId = 0;
  externalIdStyle = -1;
  externalIdCounter = 0;
  readonly externalSourceIds = new Map<string, string>();
  readonly appliedGeoLabels = new Map<string, string>();

  forgetApplied(): void {
    const { fill, symbols } = this.session;
    fill.forgetApplied();
    this.sourceIds.clear();
    this.shapes.clear();
    this.appliedLayerPaintKeys.clear();
    symbols.appliedPointPaint.clear();
    this.appliedGeoLabels.clear();
    symbols.appliedPointMuting.clear();
    this.appliedGeoJson.clear();
  }

  async getClusterLeaves(
    sourceId: string,
    clusterId: number,
    options: { readonly limit?: number | undefined; readonly offset?: number | undefined } = {},
  ): Promise<Feature[]> {
    const session = this.session;
    const { view } = session;
    const map = session.map;
    if (!map || !session.styleLoaded || !this.host.isConnected || typeof sourceId !== 'string' ||
      !Number.isSafeInteger(clusterId) || clusterId < 0) return [];
    try {
      const { limit = 100, offset = 0 } = options;
      if (!Number.isSafeInteger(limit) || limit <= 0 || !Number.isSafeInteger(offset) || offset < 0) return [];
      const publicId = sourceId.trim();
      const layer = session.model.canonicalDataLayers.find(entry => entry.sourceId === publicId);
      const resolved = this.sourceIds.get(publicId);
      if (!layer?.cluster || !resolved || this.shapes.get(publicId) !== dataLayerShape(layer)) return [];
      const source = map.getSource(resolved);
      const lookup = source?.getClusterLeaves;
      if (!source || typeof lookup !== 'function') return [];
      const projection = this.appliedGeoJson.get(resolved);
      if (projection && projection !== layer.geojsonProjection) return [];
      const revision = this.#sourceDataRevisions.get(source);
      const connection = session.connection;
      const generation = session.styleGeneration;
      const style = view.activeMapStyle;
      const dataLayers = this.host.dataLayers;
      const leaves = await new Promise<Feature[] | undefined>((resolve, reject) => {
        const pending = lookup.call(source, clusterId, limit, offset, (error, result) => {
          if (error == null) resolve(result);
          else reject(error);
        });
        if (pending) void pending.then(resolve, reject);
      });
      if (!this.host.isConnected || !session.styleLoaded || session.map !== map ||
        session.connection !== connection || session.styleGeneration !== generation ||
        view.activeMapStyle !== style || this.host.dataLayers !== dataLayers ||
        this.sourceIds.get(publicId) !== resolved || map.getSource(resolved) !== source ||
        this.appliedGeoJson.get(resolved) !== projection || this.#sourceDataRevisions.get(source) !== revision) return [];
      return Array.isArray(leaves) ? structuredClone(leaves.slice(0, limit)) : [];
    } catch {
      // A stale cluster can disappear before the engine's worker reads it.
      return [];
    }
  }

  /** Prefer updateData for stable IDs so only changed features are re-tiled. Fall back to setData for
   * unsafe IDs, inexpressible diffs or peers without incremental updates. */
  pushGeoJson(
    source: MapLibreGeoJsonSource,
    resolvedSourceId: string,
    geojson: unknown,
    projection: CanonicalGeoJsonProjection,
  ): void {
    const previous = this.appliedGeoJson.get(resolvedSourceId);
    if (previous === projection) return;
    const diff =
      typeof source.updateData === 'function' && previous !== undefined
        ? layerRuntime().buildProjectedGeoJsonPropertyDiff(previous, projection)
        : null;
    if (diff === null || typeof source.updateData !== 'function') source.setData(geojson);
    else if (diff.update.length > 0 || diff.add?.length || diff.remove?.length)
      source.updateData(diff);
    this.appliedGeoJson.set(resolvedSourceId, projection);
  }

  updateSourceData(sourceId: string, diff: LyraMapSourceDataDiff): boolean {
    const session = this.session;
    const { readiness } = session;
    if (!session.map || !session.styleLoaded || !this.host.isConnected || typeof sourceId !== 'string') return false;
    const publicId = sourceId.trim();
    const resolved = this.sourceIds.get(publicId) ??
      (session.model.canonicalChoropleth?.sourceId === publicId ? session.fill.sourceId : undefined) ??
      (session.resources.ownedFeatures?.ownsGeoJsonSource(publicId) ? publicId : undefined);
    if (!resolved) return false;
    const source = session.map.getSource(resolved) as MapLibreGeoJsonSource | undefined;
    if (typeof source?.updateData !== 'function') return false;
    this.appliedGeoJson.delete(resolved);
    this.#sourceDataRevisions.set(source, (this.#sourceDataRevisions.get(source) ?? 0) + 1);
    readiness.invalidate();
    source.updateData(diff);
    readiness.check();
    return true;
  }

  /** Source specifications and only the layer families this component is about to render. */
  generatedFeatureRequirements(): LyraMapFeatureRequirements {
    const { model } = this.session;
    const sources: Record<string, unknown> = {};
    const layers: { id: string; type: string; source: string }[] = [];
    const add = (source: string, types: readonly string[]): void => {
      for (const [index, type] of types.entries()) layers.push({ id: `${source}-${type}-${index}`, type, source });
    };
    const choropleth = model.canonicalChoropleth;
    if (choropleth) {
      sources['choropleth'] = { type: 'geojson', data: choropleth.geojson };
      if (choropleth.stops.length) add('choropleth', choropleth.noData?.strokeColor && (choropleth.noData.strokeWidth ?? 0) > 0 ? ['fill', 'line'] : ['fill']);
    }
    for (const [index, layer] of model.canonicalDataLayers.entries()) {
      const source = `data-${index}`;
      const cluster = layer.cluster;
      sources[source] = { type: 'geojson', data: layer.geojson,
        ...(cluster ? { cluster: true, clusterRadius: cluster.radius, clusterMaxZoom: cluster.maxZoom } : {}),
      };
      if (layer.kind === 'heatmap') add(source, ['heatmap']);
      else {
        add(source, cluster ? ['circle'] : ['fill', 'line', 'circle']);
        if (layer.label || layer.point?.image || (cluster && this.styleProvidesGlyphs()) || (layer.point?.iconField && layer.point.icons.length)) {
          add(source, ['symbol']);
        }
      }
    }
    return { sources, layers };
  }

  externalLayerInput(build: typeof buildMapExternalLayers | undefined, owned: MapOwnedOverlaySnapshot, identities: MapLayerIdentityDraft): ReturnType<typeof buildMapExternalLayers> {
    const session = this.session;
    const { resources } = session;
    if (identities.externalStyle !== session.styleGeneration) {
      identities.externalStyle = session.styleGeneration;
      identities.external.clear();
    }
    if (!build) return { sources: [], layers: [], hits: new Map() };
    const reserved = new Set([...owned.sources.map(source => source.id), ...owned.layers.map(layer => layer.layer.id)]);
    const available = (id: string, retained: boolean): boolean => !reserved.has(id) &&
      !reserved.has(`${id}-render`) && !reserved.has(`${id}-label`) && !reserved.has(`${id}-hit`) && !reserved.has(`${id}-hit-source`) &&
      ((!session.map?.getSource(`${id}-hit-source`) && !session.map?.getLayer(`${id}-hit`)) || resources.externalFeatures?.ownsLayer(`${id}-hit`) === true) &&
      (retained || (!session.map?.getSource(id) && !session.map?.getLayer(`${id}-render`) && !session.map?.getLayer(`${id}-label`)));
    return build(session.model.externalLayers, {
      nativeId: row => {
        const previous = identities.external.get(row.sourceId);
        if (previous && available(previous, resources.externalFeatures?.ownsLayer(`${previous}-render`) === true)) return previous;
        for (let index = 0; index < 512; index++) {
          const id = `lr-external-layer-${identities.nextExternal++}`;
          if (!available(id, false)) continue;
          identities.external.set(row.sourceId, id); return id;
        }
        throw new Error('Map source identity is unavailable.');
      },
      color: value => resolvedLayerColor(this.host, value, 'accent'),
      styleColor: value => {
        const color = resolvedMapPaintColor(this.host, value, true);
        if (!color) throw new Error('Map color could not be resolved.');
        return color;
      }, hidden: new Set(this.host.hiddenCategories),
      glyphs: this.styleProvidesGlyphs(), mutedOpacity: session.paint.hiddenOpacity,
    });
  }

  /** A shared logical view; native resource registries continue owning all mutations. */
  dataLayerOrderGroups(owned: MapOwnedOverlaySnapshot, external: ReturnType<typeof buildMapExternalLayers>, identities: MapLayerIdentityDraft): readonly MapLayerOrderGroup[] {
    const { model } = this.session;
    const groups: MapLayerOrderGroup[] = [];
    for (const row of model.canonicalDataLayers) {
      const native = this.resolveDataLayerSourceId(row, identities);
      const suffixes = row.kind === 'heatmap' ? ['-heatmap'] : row.cluster
        ? ['-cluster', ...(this.styleProvidesGlyphs() ? ['-cluster-count'] : []), '-circle'] : ['-fill', '-line', '-circle'];
      if (row.kind !== 'heatmap' && row.point?.iconField && row.point.icons.length) suffixes.push('-point-icon');
      if (row.point?.image) suffixes.push('-point-image');
      if (row.label) suffixes.push('-label');
      groups.push({ id: row.sourceId, layerIds: suffixes.map(suffix => `${native}${suffix}`), ...(row.before ? { before: row.before } : {}) });
    }
    for (const row of model.externalLayers) {
      const source = identities.external.get(row.sourceId);
      const layerIds = external.layers.filter(entry => entry.layer['source'] === source || entry.layer['source'] === `${source}-hit-source`).map(entry => entry.layer.id);
      groups.push({ id: row.sourceId, layerIds, ...(row.before ? { before: row.before } : {}) });
    }
    for (const entry of owned.layers) groups.push({ id: entry.layer.id, layerIds: [entry.layer.id], ...(entry.before ? { before: entry.before } : {}) });
    return groups;
  }

  nativeLayerOrder(map: MapLibreMapCapability): string[] {
    const layers = mapOwnValue(map.getStyle?.(), 'layers');
    if (!Array.isArray(layers)) return [];
    return layers.map(layer => mapOwnValue(layer, 'id')).filter((id): id is string => typeof id === 'string');
  }

  applyDataLayerOrder(groups: readonly MapLayerOrderGroup[], current: () => boolean, basemap?: MapBasemapOrderDraft): void {
    const map = this.session.map;
    if (!map || !current()) return;
    const original = this.nativeLayerOrder(map);
    if (!current()) return;
    const present = new Set(original);
    const active = groups.map(group => ({ ...group, layerIds: group.layerIds.filter(id => present.has(id)) })).filter(group => group.layerIds.length);
    const runtime = loadMapOwnedFeatureRuntime.loaded;
    if (!runtime) throw new Error('Map layer order is unavailable.');
    const plan = basemap ? basemap.plan(original, active) : runtime.planMapLayerOrder(original, active);
    if (!plan.valid || plan.operations.some(operation => operation.kind !== 'move') || plan.operations.length && !map.moveLayer) {
      throw new Error('Map layer order is unavailable.');
    }
    if (!basemap) {
      // Keep the established owned-only path: no per-move serialization of the native style.
      try {
        for (const operation of plan.operations) {
          if (!current()) return;
          map.moveLayer!(operation.id, operation.before);
          if (!current()) return;
        }
      } catch (error) {
        const members = new Set(active.flatMap(group => group.layerIds));
        for (let index = original.length - 1; index >= 0; index--) {
          if (!current()) break;
          const id = original[index]!;
          if (!members.has(id)) continue;
          try { map.moveLayer!(id, original[index + 1]); } catch { break; }
        }
        throw error;
      }
      return;
    }
    const sameOrder = (left: readonly string[], right: readonly string[]) => left.length === right.length && left.every((id, index) => id === right[index]);
    const advance = (order: string[], operation: (typeof plan.operations)[number]): void => {
      order.splice(order.indexOf(operation.id), 1);
      order.splice(operation.before === undefined ? order.length : order.indexOf(operation.before), 0, operation.id);
    };
    let attempted = 0;
    try {
      for (const operation of plan.operations) {
        if (!current()) return;
        attempted += 1;
        map.moveLayer!(operation.id, operation.before);
        if (!current()) return;
      }
      // One whole-style read for successful application, independent of the number of moves.
      const shown = this.nativeLayerOrder(map);
      if (!current()) return;
      if (!sameOrder(shown, plan.order)) throw new Error('Map layer order was not applied.');
      basemap.commit(plan.order);
    } catch (error) {
      if (!current()) throw error;
      const shown = this.nativeLayerOrder(map);
      if (!current()) throw error;
      // A throwing/no-op setter can leave a completed prefix. An unrecognized native order is
      // another writer's observable change: leave it intact rather than guessing a rollback.
      const prefix = [...original];
      let rollbackSafe = sameOrder(shown, prefix);
      for (const operation of plan.operations.slice(0, attempted)) {
        advance(prefix, operation);
        rollbackSafe ||= sameOrder(shown, prefix);
      }
      const members = new Set(plan.operations.slice(0, attempted).map(operation => operation.id));
      for (let index = original.length - 1; rollbackSafe && index >= 0; index--) {
        if (!current()) break;
        const id = original[index]!;
        if (!members.has(id)) continue;
        const live = this.nativeLayerOrder(map);
        if (!current() || !live.includes(id)) break;
        const before = original.slice(index + 1).find(value => live.includes(value));
        const restored = live.filter(value => value !== id);
        restored.splice(before === undefined ? restored.length : restored.indexOf(before), 0, id);
        try { map.moveLayer!(id, before); } catch { break; }
        if (!current() || !sameOrder(this.nativeLayerOrder(map), restored)) break;
      }
      throw error;
    }
  }

  readonly appliedLayerPaintKeys = new Map<string, string>();

  readonly appliedRowRanges = new Map<string, string>();

  /**
   * Applies every `dataLayers` entry as a GeoJSON source plus fill/line/circle
   * layers, reusing an existing source/layer in place (via `setData()`/
   * `setPaintProperty()`) when its id is already applied, and removing any
   * previously-applied id no longer present in `dataLayers` -- mirrors
   * `applyChoropleth()`'s add-or-update-in-place pattern above.
   */
  applyDataLayers(transactionCurrent?: () => boolean): void {
    const session = this.session;
    const { view, resources } = session;
    if (!session.map) return;
    const map = session.map, dataLayers = this.host.dataLayers, style = view.activeMapStyle, generation = resources.generation;
    const current = transactionCurrent ?? (() => this.host.isConnected && session.map === map && dataLayers === this.host.dataLayers &&
      style === view.activeMapStyle && generation === resources.generation);
    const check = (): void => requireCurrentUpdate(current);
    check();
    session.paint.syncPaintTheme();
    const layers = session.model.canonicalDataLayers;
    const nextIds = new Set(layers.map((layer) => layer.sourceId));
    for (const publicSourceId of this.sourceIds.keys()) {
      if (!nextIds.has(publicSourceId)) this.removeDataLayer(publicSourceId);
    }
    for (const layer of layers) {
      check();
      const { sourceId: publicSourceId, geojson, geojsonProjection } = layer;
      const shape = dataLayerShape(layer);
      const appliedShape = this.shapes.get(publicSourceId);
      // A source's cluster options cannot be mutated after `addSource()`, and a kind change swaps
      // the whole layer set, so a changed shape tears this entry down and rebuilds it (see
      // `shapes`). Every other update still reuses its source and layers.
      const sourceId = this.resolveDataLayerSourceId(layer);
      if (appliedShape !== undefined && appliedShape !== shape) this.removeDataLayer(publicSourceId);
      warnOnUntileableProperties(geojsonProjection, publicSourceId);
      const cluster = layer.cluster;
      const existingSource = session.map.getSource(sourceId) as MapLibreGeoJsonSource | undefined;
      check();
      if (existingSource) {
        this.pushGeoJson(existingSource, sourceId, geojson, geojsonProjection);
      } else {
        session.map.addSource(sourceId, {
          type: 'geojson',
          data: geojson,
          ...(cluster
            ? {
                cluster: true,
                clusterRadius: cluster.radius,
                clusterMaxZoom: cluster.maxZoom,
              }
            : {}),
        });
        check();
        this.appliedGeoJson.set(sourceId, geojsonProjection);
      }
      check();
      const { geojson: _geojson, geojsonProjection: _projection, ...paint } = layer;
      const paintKey = JSON.stringify(paint);
      if (!existingSource || this.appliedLayerPaintKeys.get(sourceId) !== paintKey) {
        this.#applyDataLayerRendering(sourceId, layer, current);
        check();
        this.#applyDataLayerRange(sourceId, layer, current);
        check();
        this.appliedLayerPaintKeys.set(sourceId, paintKey);
      }
      this.sourceIds.set(publicSourceId, sourceId);
      this.shapes.set(publicSourceId, shape);
    }
  }

  /** Apply bounds to every installed member, retaining native source and layer identity. */
  #applyDataLayerRange(sourceId: string, layer: CanonicalMapDataLayer, current: () => boolean): void {
    const map = this.session.map;
    if (!map || !layer.placementRequested && !this.appliedRowRanges.has(sourceId)) return;
    const changes: { id: string; min: number; max: number; oldMin: number; oldMax: number }[] = [];
    for (const suffix of DATA_LAYER_SUFFIXES) {
      const id = `${sourceId}${suffix}`, native = map.getLayer(id);
      requireCurrentUpdate(current);
      if (!native) continue;
      const min = Math.max(layer.minZoom, suffix === '-label' ? layer.label?.minZoom ?? 0 : 0), max = layer.maxZoom;
      const rawMin = mapOwnValue(native, 'minzoom'), rawMax = mapOwnValue(native, 'maxzoom');
      const oldMin = typeof rawMin === 'number' ? rawMin : 0, oldMax = typeof rawMax === 'number' ? rawMax : 24;
      if (min !== oldMin || max !== oldMax) changes.push({ id, min, max, oldMin, oldMax });
    }
    if (changes.length && typeof map.setLayerZoomRange !== 'function') throw new Error('Map layer bounds are unavailable.');
    const journal: typeof changes = [];
    try {
      for (const change of changes) {
        requireCurrentUpdate(current);
        journal.push(change);
        map.setLayerZoomRange!(change.id, change.min, change.max);
        requireCurrentUpdate(current);
      }
      this.appliedRowRanges.set(sourceId, `${layer.minZoom}:${layer.maxZoom}`);
    } catch (error) {
      for (const change of journal.reverse()) {
        if (!current()) break;
        try { map.setLayerZoomRange!(change.id, change.oldMin, change.oldMax); } catch { break; }
      }
      throw error;
    }
  }

  /**
   * Adds (or repaints, when already present) the layers one entry's kind calls for. Kept separate
   * from source management above so a theme change can re-run exactly the paint half of it without
   * touching sources, data, or map geometry.
   */
  #applyDataLayerRendering(sourceId: string, layer: CanonicalMapDataLayer, current: () => boolean): void {
    const { symbols } = this.session;
    if (layer.kind === 'heatmap') {
      symbols.applyHeatmapLayer(sourceId, layer);
      return;
    }
    const cluster = layer.cluster;
    if (cluster) {
      symbols.applyClusterLayers(sourceId, layer, cluster);
    } else {
      symbols.applyGeometryLayers(sourceId, layer);
    }
    requireCurrentUpdate(current);
    symbols.applyPointIcons(sourceId, layer);
    requireCurrentUpdate(current);
    if (layer.point?.image && this.session.map) {
      symbols.pointImages ??= new (layerRuntime().MapPointImages)(this.host, this.session.map, id => this.session.paint.removeLayer(id));
      symbols.paintPointImage(sourceId, layer);
    } else {
      symbols.pointImages?.remove(sourceId);
      symbols.appliedPointMuting.delete(`${sourceId}-point-image`);
    }
    requireCurrentUpdate(current);
    this.#applyGeoLabel(sourceId, layer, current);
  }

  /**
   * Rewrites only the token-derived paint of an already-applied entry, for the kind it was applied
   * with. Split from the add-or-update path above because a theme repaint must never query or
   * mutate map structure -- no `getLayer`, no `addLayer`, no source touch -- so that a retheme
   * cannot re-tile data or resurrect a layer a later reconciliation removed.
   */
  paintDataLayer(sourceId: string, layer: CanonicalMapDataLayer): void {
    const { symbols } = this.session;
    if (layer.kind === 'heatmap') {
      symbols.paintHeatmapLayer(sourceId, layer);
      return;
    }
    const cluster = layer.cluster;
    if (cluster) {
      symbols.paintClusterLayers(sourceId, layer, cluster);
    } else {
      symbols.paintGeometryLayers(sourceId, layer);
    }
    symbols.paintPointIcons(sourceId, layer);
    symbols.paintPointImage(sourceId, layer);
    if (layer.label && this.appliedGeoLabels.has(sourceId)) {
      const descriptor = layerRuntime().buildMapLabelLayer(`${sourceId}-label`, sourceId, layer.label, value => resolvedLayerColor(this.host, value, layer.tone));
      for (const [property, value] of Object.entries(descriptor['paint'] as Record<string, unknown>)) this.session.paint.setPaint(descriptor.id, property, value);
    }
  }

  #applyGeoLabel(sourceId: string, layer: CanonicalMapDataLayer, current: () => boolean): void {
    const { paint } = this.session;
    const map = this.session.map;
    if (!map) return;
    const check = (): void => requireCurrentUpdate(current);
    check();
    const id = `${sourceId}-label`;
    const existing = map.getLayer(id);
    check();
    if (!layer.label) {
      this.appliedGeoLabels.delete(sourceId);
      if (existing) { paint.removeLayer(id); check(); }
      return;
    }
    const descriptor = layerRuntime().buildMapLabelLayer(id, sourceId, layer.label, value => resolvedLayerColor(this.host, value, layer.tone));
    const native: LyraMapOverlayLayer['layer'] = layer.cluster ? { ...descriptor, filter: ['all', ['!', ['has', 'point_count']], ['==', ['geometry-type'], 'Point']] } : descriptor;
    const key = JSON.stringify(native);
    if (this.appliedGeoLabels.get(sourceId) === key) return;
    const previousKey = this.appliedGeoLabels.get(sourceId);
    if (existing && previousKey && typeof map.setLayoutProperty === 'function' &&
      typeof map.setFilter === 'function' && typeof map.setLayerZoomRange === 'function') {
      const previous = JSON.parse(previousKey) as Record<string, unknown>;
      // The native range actually shown, so a rollback restores it rather than the new `maxZoom`.
      const shownMin = mapOwnValue(existing, 'minzoom'), shownMax = mapOwnValue(existing, 'maxzoom');
      const previousMin = isFiniteCoordinate(shownMin) ? shownMin : typeof previous['minzoom'] === 'number' ? previous['minzoom'] : 0;
      const previousMax = isFiniteCoordinate(shownMax) ? shownMax : layer.maxZoom;
      const journal: (() => void)[] = [];
      // Paint written outside the batch makes its cached values stale for this layer.
      paint.mapPaintBatch.invalidate(id);
      const write = (apply: () => void, restore: () => void): void => {
        requireCurrentUpdate(current);
        // A callback may replace the proposal after changing native state; do not retain a success key.
        this.appliedGeoLabels.delete(sourceId);
        journal.push(restore); apply();
        requireCurrentUpdate(current);
      };
      try {
        for (const kind of ['layout', 'paint'] as const) {
          const before = (previous[kind] ?? {}) as Record<string, unknown>;
          const after = (native[kind] ?? {}) as Record<string, unknown>;
          for (const property of new Set([...Object.keys(before), ...Object.keys(after)])) {
            if (JSON.stringify(before[property]) === JSON.stringify(after[property])) continue;
            const setter = kind === 'layout' ? map.setLayoutProperty! : map.setPaintProperty;
            write(() => { setter.call(map, id, property, after[property] ?? null); },
              () => { setter.call(map, id, property, before[property] ?? null); });
          }
        }
        if (JSON.stringify(previous['filter']) !== JSON.stringify(native['filter'])) {
          write(() => { map.setFilter!(id, native['filter'] ?? null); }, () => { map.setFilter!(id, previous['filter'] ?? null); });
        }
        if (previous['minzoom'] !== native['minzoom']) {
          write(() => { map.setLayerZoomRange!(id, Math.max(layer.minZoom, layer.label!.minZoom), layer.maxZoom); },
            () => { map.setLayerZoomRange!(id, previousMin, previousMax); });
        }
        requireCurrentUpdate(current);
      } catch (error) {
        for (const restore of journal.reverse()) { if (!current()) break; try { restore(); } catch { break; } }
        throw error;
      } finally {
        paint.mapPaintBatch.invalidate(id);
      }
    } else {
      if (existing) { paint.removeLayer(id); check(); }
      map.addLayer(native); paint.mapPaintBatch.invalidate(id); check();
    }
    this.appliedGeoLabels.set(sourceId, key);
  }

  /** Whether a style declares an own, readable PBF glyph URL or native font-file source. */
  #styleHasTextFonts(style: unknown): boolean {
    try {
      if (!isPlainDataRecord(style)) return false;
      const glyphs = getOwnDataDescriptor(style, 'glyphs');
      if (isUnsafeDescriptor(glyphs)) return false;
      const glyphUrl = optionalDescriptorValue(glyphs);
      if (typeof glyphUrl === 'string' && glyphUrl.trim().length > 0) return true;
      const facesDescriptor = getOwnDataDescriptor(style, 'font-faces');
      if (isUnsafeDescriptor(facesDescriptor)) return false;
      const faces = optionalDescriptorValue(facesDescriptor);
      if (!isPlainDataRecord(faces)) return false;
      const families = Reflect.ownKeys(faces);
      if (families.length === 0 || families.length > 64) return false;
      let familyCount = 0;
      for (const family of families) {
        if (typeof family !== 'string' || !Object.getOwnPropertyDescriptor(faces, family)?.enumerable) continue;
        if (!family.trim()) return false;
        familyCount++;
        const declarationDescriptor = getOwnDataDescriptor(faces, family);
        if (isUnsafeDescriptor(declarationDescriptor)) return false;
        const declaration = optionalDescriptorValue(declarationDescriptor);
        if (typeof declaration === 'string') {
          if (!declaration.trim()) return false;
          continue;
        }
        const count = boundedOwnArrayLength(declaration, 257);
        if (count === undefined || count === 0 || count > 256) return false;
        for (let index = 0; index < count; index++) {
          const face = optionalDescriptorValue(getOwnDataDescriptor(declaration as object, String(index)));
          if (!isPlainDataRecord(face)) return false;
          const faceKeys = Reflect.ownKeys(face);
          if (faceKeys.length > 2 || faceKeys.some(key => key !== 'url' && key !== 'unicode-range')) return false;
          const url = optionalDescriptorValue(getOwnDataDescriptor(face, 'url'));
          if (typeof url !== 'string' || !url.trim()) return false;
          const rangeDescriptor = getOwnDataDescriptor(face, 'unicode-range');
          if (isUnsafeDescriptor(rangeDescriptor)) return false;
          if (rangeDescriptor === MISSING_OWN_DATA_DESCRIPTOR) continue;
          const ranges = optionalDescriptorValue(rangeDescriptor);
          const rangeCount = boundedOwnArrayLength(ranges, 65);
          if (rangeCount === undefined || rangeCount > 64) return false;
          for (let rangeIndex = 0; rangeIndex < rangeCount; rangeIndex++) {
            const range = optionalDescriptorValue(getOwnDataDescriptor(ranges as object, String(rangeIndex)));
            if (typeof range !== 'string') return false;
            const match = /^u\+(?:([0-9a-f]{1,6})(?:-([0-9a-f]{1,6}))?|([0-9a-f]{0,5}\?{1,6}))$/i.exec(range);
            if (!match) return false;
            if (match[3] !== undefined) {
              if (match[3].length > 6) return false;
            } else {
              const start = Number.parseInt(match[1]!, 16);
              const end = Number.parseInt(match[2] ?? match[1]!, 16);
              if (start > end || end > 0x10ffff) return false;
            }
          }
        }
      }
      return familyCount > 0;
    } catch {
      return false;
    }
  }

  /**
   * Whether the active style declares a text source. The live style resolves URL styles;
   * declarative styles also support native font files without a PBF glyph endpoint.
   */
  styleProvidesGlyphs(): boolean {
    try {
      const live = (this.session.map as { getStyle?: () => unknown } | undefined)?.getStyle?.();
      if (this.#styleHasTextFonts(live)) return true;
    } catch {
      // A peer that cannot report its style yet falls back to the declarative specification.
    }
    return this.#styleHasTextFonts(this.session.view.activeMapStyle);
  }

  /** Allocates a private source/layer namespace that cannot overwrite base-style resources. */
  resolveDataLayerSourceId(layer: CanonicalMapDataLayer, identities?: MapLayerIdentityDraft): string {
    const publicSourceId = layer.sourceId;
    const planned = identities?.geojson ?? this.plannedDataLayerIds;
    const applied = this.sourceIds.get(publicSourceId);
    const pending = planned.get(publicSourceId);
    const appliedShape = this.shapes.get(publicSourceId);
    const changedShape = appliedShape !== undefined && appliedShape !== dataLayerShape(layer);
    // Reserve the replacement before ordering/preparation; never reuse a retired worker identity.
    const retained = changedShape ? (pending !== applied ? pending : undefined) : applied ?? pending;
    if (retained) return retained;
    let sourceId: string;
    do {
      sourceId = `lr-data-layer-${identities ? identities.nextGeojson++ : this.nextId++}`;
    } while (
      this.session.map?.getSource(sourceId) ||
      DATA_LAYER_SUFFIXES.some((suffix) => this.session.map?.getLayer(`${sourceId}${suffix}`))
    );
    planned.set(publicSourceId, sourceId);
    return sourceId;
  }

  /** Removes one previously-applied `dataLayers` entry's source/layers, if present. */
  private removeDataLayer(publicSourceId: string): void {
    const session = this.session;
    const { symbols } = session;
    if (!session.map) return;
    const sourceId = this.sourceIds.get(publicSourceId);
    if (!sourceId) return;
    session.state.routes?.refreshNative('data-layer', sourceId);
    symbols.pointImages?.remove(sourceId);
    symbols.removePointIcons(sourceId);
    symbols.appliedPointPaint.delete(sourceId);
    this.appliedGeoLabels.delete(sourceId);
    this.appliedRowRanges.delete(sourceId);
    for (const suffix of DATA_LAYER_SUFFIXES) {
      const layerId = `${sourceId}${suffix}`;
      symbols.appliedPointMuting.delete(layerId);
      if (session.map.getLayer(layerId)) session.paint.removeLayer(layerId);
    }
    if (session.map.getSource(sourceId)) session.map.removeSource(sourceId);
    this.sourceIds.delete(publicSourceId);
    if (this.plannedDataLayerIds.get(publicSourceId) === sourceId) this.plannedDataLayerIds.delete(publicSourceId);
    this.shapes.delete(publicSourceId);
    this.appliedGeoJson.delete(sourceId);
    this.appliedLayerPaintKeys.delete(sourceId);
  }
}
