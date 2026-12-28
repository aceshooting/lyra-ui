import type { Feature } from 'geojson';
import { getOwnDataDescriptor, isPlainDataRecord, MISSING_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { litDevWarnings } from '../../../internal/dev-warning.js';
import type { LyraMapFeatureRequirements, MapLibreGeoJsonSource } from './map-loader.js';
import { mapOwnValue } from './map-readers.js';
import { loadMapOwnedFeatureRuntime } from './map-feature-loader.js';
import type { MapOwnedOverlaySnapshot, LyraMapOverlayLayer } from './map-overlay-admission.js';
import type { MapLayerOrderGroup } from './map-layer-order.js';
import type { buildMapExternalLayers } from './map-external-layer-builder.js';
import type { CanonicalMapDataLayer } from './map-data-layer-model.js';
import { boundedOwnArrayLength, isUnsafeDescriptor, optionalDescriptorValue } from './map-descriptor-values.js';
import type { MapBasemapOrderDraft } from './map-basemap-order.js';
import type { CanonicalGeoJsonProjection } from './map-geojson-diff.js';
import { isFiniteCoordinate } from './map-fit.js';
import { paintColorCache, resolvedMapPaintColor, resolvedLayerColor } from './map-paint-color.js';
import type { LyraMapStyleValue } from './map-style-override-admission.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { layerRuntime } from './map-layer-inputs.js';
import type { MapGeneratedLayers, MapLayerIdentityDraft } from './map-generated-layers.js';

/** Stops an asynchronous map update that a newer one replaced. */
function requireCurrentUpdate(current: () => boolean): void {
  if (!current()) throw new DOMException('Map update superseded.', 'AbortError');
}

/**
 * Every layer suffix one `dataLayers` entry can own, across all kinds.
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
  if (!DEV_DIAGNOSTICS || !projection.hasUntileableProperties || !litDevWarnings()) return;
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

type LayerSession = Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'styleLoaded'
  | 'fill' | 'layers' | 'model' | 'paint' | 'readiness' | 'resources' | 'state' | 'symbols' | 'view'>;

/** Whether a style declares an own, readable PBF glyph URL or native font-file source. */
function styleHasTextFonts(style: unknown): boolean {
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

function styleProvidesGlyphs(session: LayerSession): boolean {
  try {
    const live = (session.map as { getStyle?: () => unknown } | undefined)?.getStyle?.();
    if (styleHasTextFonts(live)) return true;
  } catch {
    // A peer that cannot report its style yet falls back to the declarative specification.
  }
  return styleHasTextFonts(session.view.activeMapStyle);
}

function resolveDataLayerSourceId(
  layers: MapGeneratedLayers,
  session: LayerSession,
  layer: CanonicalMapDataLayer,
  identities?: MapLayerIdentityDraft,
): string {
  const publicSourceId = layer.sourceId;
  const planned = identities?.geojson ?? layers.plannedDataLayerIds;
  const applied = layers.sourceIds.get(publicSourceId);
  const pending = planned.get(publicSourceId);
  const appliedShape = layers.shapes.get(publicSourceId);
  const changedShape = appliedShape !== undefined && appliedShape !== dataLayerShape(layer);
  const retained = changedShape ? (pending !== applied ? pending : undefined) : applied ?? pending;
  if (retained) return retained;
  let sourceId: string;
  do {
    sourceId = `lr-data-layer-${identities ? identities.nextGeojson++ : layers.nextId++}`;
  } while (
    session.map?.getSource(sourceId) ||
    DATA_LAYER_SUFFIXES.some((suffix) => session.map?.getLayer(`${sourceId}${suffix}`))
  );
  planned.set(publicSourceId, sourceId);
  return sourceId;
}

async function getClusterLeaves(
  layers: MapGeneratedLayers,
  session: LayerSession,
  host: MapHost,
  sourceId: string,
  clusterId: number,
  options: { readonly limit?: number | undefined; readonly offset?: number | undefined } = {},
): Promise<Feature[]> {
  const { view } = session;
  const map = session.map;
  if (!map || !session.styleLoaded || !host.isConnected || typeof sourceId !== 'string' ||
    !Number.isSafeInteger(clusterId) || clusterId < 0) return [];
  try {
    const { limit = 100, offset = 0 } = options;
    if (!Number.isSafeInteger(limit) || limit <= 0 || !Number.isSafeInteger(offset) || offset < 0) return [];
    const publicId = sourceId.trim();
    const layer = session.model.canonicalDataLayers.find(entry => entry.sourceId === publicId);
    const resolved = layers.sourceIds.get(publicId);
    if (!layer?.cluster || !resolved || layers.shapes.get(publicId) !== dataLayerShape(layer)) return [];
    const source = map.getSource(resolved);
    const lookup = source?.getClusterLeaves;
    if (!source || typeof lookup !== 'function') return [];
    const projection = layers.appliedGeoJson.get(resolved);
    if (projection && projection !== layer.geojsonProjection) return [];
    const revision = layers.sourceDataRevisions.get(source);
    const connection = session.connection;
    const generation = session.styleGeneration;
    const style = view.activeMapStyle;
    const dataLayers = host.dataLayers;
    const leaves = await new Promise<Feature[] | undefined>((resolve, reject) => {
      const pending = lookup.call(source, clusterId, limit, offset, (error, result) => {
        if (error == null) resolve(result);
        else reject(error);
      });
      if (pending) void pending.then(resolve, reject);
    });
    if (!host.isConnected || !session.styleLoaded || session.map !== map ||
      session.connection !== connection || session.styleGeneration !== generation ||
      view.activeMapStyle !== style || host.dataLayers !== dataLayers ||
      layers.sourceIds.get(publicId) !== resolved || map.getSource(resolved) !== source ||
      layers.appliedGeoJson.get(resolved) !== projection || layers.sourceDataRevisions.get(source) !== revision) return [];
    return Array.isArray(leaves) ? structuredClone(leaves.slice(0, limit)) : [];
  } catch {
    return [];
  }
}

function generatedFeatureRequirements(session: LayerSession): LyraMapFeatureRequirements {
  const { model } = session;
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
      if (layer.label || layer.point?.image || (cluster && styleProvidesGlyphs(session)) || (layer.point?.iconField && layer.point.icons.length)) {
        add(source, ['symbol']);
      }
    }
  }
  return { sources, layers };
}

function externalLayerInput(
  session: LayerSession,
  host: MapHost,
  build: typeof buildMapExternalLayers | undefined,
  owned: MapOwnedOverlaySnapshot,
  identities: MapLayerIdentityDraft,
): ReturnType<typeof buildMapExternalLayers> {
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
    color: value => resolvedLayerColor(host, value, 'accent'),
    styleColor: value => {
      const color = resolvedMapPaintColor(host, value, true);
      if (!color) throw new Error('Map color could not be resolved.');
      return color;
    }, hidden: new Set(host.hiddenCategories),
    glyphs: styleProvidesGlyphs(session), mutedOpacity: session.paint.hiddenOpacity,
  });
}

function dataLayerOrderGroups(
  layers: MapGeneratedLayers,
  session: LayerSession,
  owned: MapOwnedOverlaySnapshot,
  external: ReturnType<typeof buildMapExternalLayers>,
  identities: MapLayerIdentityDraft,
): readonly MapLayerOrderGroup[] {
  const { model } = session;
  const groups: MapLayerOrderGroup[] = [];
  for (const row of model.canonicalDataLayers) {
    const native = resolveDataLayerSourceId(layers, session, row, identities);
    const suffixes = row.kind === 'heatmap' ? ['-heatmap'] : row.cluster
      ? ['-cluster', ...(styleProvidesGlyphs(session) ? ['-cluster-count'] : []), '-circle'] : ['-fill', '-line', '-circle'];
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

function applyDataLayerOrder(
  layers: MapGeneratedLayers,
  session: LayerSession,
  groups: readonly MapLayerOrderGroup[],
  current: () => boolean,
  basemap?: MapBasemapOrderDraft,
): void {
  const map = session.map;
  if (!map || !current()) return;
  const original = layers.nativeLayerOrder(map);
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
    const shown = layers.nativeLayerOrder(map);
    if (!current()) return;
    if (!sameOrder(shown, plan.order)) throw new Error('Map layer order was not applied.');
    basemap.commit(plan.order);
  } catch (error) {
    if (!current()) throw error;
    const shown = layers.nativeLayerOrder(map);
    if (!current()) throw error;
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
      const live = layers.nativeLayerOrder(map);
      if (!current() || !live.includes(id)) break;
      const before = original.slice(index + 1).find(value => live.includes(value));
      const restored = live.filter(value => value !== id);
      restored.splice(before === undefined ? restored.length : restored.indexOf(before), 0, id);
      try { map.moveLayer!(id, before); } catch { break; }
      if (!current() || !sameOrder(layers.nativeLayerOrder(map), restored)) break;
    }
    throw error;
  }
}

function removeDataLayer(layers: MapGeneratedLayers, session: LayerSession, publicSourceId: string): void {
  const { symbols } = session;
  if (!session.map) return;
  const sourceId = layers.sourceIds.get(publicSourceId);
  if (!sourceId) return;
  session.state.routes?.refreshNative('data-layer', sourceId);
  symbols.pointImages?.remove(sourceId);
  symbols.removePointIcons(sourceId);
  symbols.appliedPointPaint.delete(sourceId);
  layers.appliedGeoLabels.delete(sourceId);
  layers.appliedRowRanges.delete(sourceId);
  for (const suffix of DATA_LAYER_SUFFIXES) {
    const layerId = `${sourceId}${suffix}`;
    symbols.appliedPointMuting.delete(layerId);
    if (session.map.getLayer(layerId)) session.paint.removeLayer(layerId);
  }
  if (session.map.getSource(sourceId)) session.map.removeSource(sourceId);
  layers.sourceIds.delete(publicSourceId);
  if (layers.plannedDataLayerIds.get(publicSourceId) === sourceId) layers.plannedDataLayerIds.delete(publicSourceId);
  layers.shapes.delete(publicSourceId);
  layers.appliedGeoJson.delete(sourceId);
  layers.appliedLayerPaintKeys.delete(sourceId);
}

function applyDataLayerRange(
  layers: MapGeneratedLayers,
  session: LayerSession,
  sourceId: string,
  layer: CanonicalMapDataLayer,
  current: () => boolean,
): void {
  const map = session.map;
  if (!map || !layer.placementRequested && !layers.appliedRowRanges.has(sourceId)) return;
  const changes: { id: string; min: number; max: number; oldMin: number; oldMax: number }[] = [];
  for (const suffix of DATA_LAYER_SUFFIXES) {
    const id = `${sourceId}${suffix}`, native = map.getLayer(id);
    requireCurrentUpdate(current);
    if (!native) continue;
    const min = Math.max(layer.minZoom, (suffix === '-label' && layer.label?.minZoom) || 0), max = layer.maxZoom;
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
    layers.appliedRowRanges.set(sourceId, `${layer.minZoom}:${layer.maxZoom}`);
  } catch (error) {
    for (const change of journal.reverse()) {
      if (!current()) break;
      try { map.setLayerZoomRange!(change.id, change.oldMin, change.oldMax); } catch { break; }
    }
    throw error;
  }
}

function applyGeoLabel(
  layers: MapGeneratedLayers,
  session: LayerSession,
  host: MapHost,
  sourceId: string,
  layer: CanonicalMapDataLayer,
  current: () => boolean,
): void {
  const { paint } = session;
  const map = session.map;
  if (!map) return;
  const check = (): void => requireCurrentUpdate(current);
  check();
  const id = `${sourceId}-label`;
  const existing = map.getLayer(id);
  check();
  if (!layer.label) {
    layers.appliedGeoLabels.delete(sourceId);
    if (existing) { paint.removeLayer(id); check(); }
    return;
  }
  const descriptor = layerRuntime().buildMapLabelLayer(id, sourceId, layer.label, value => resolvedLayerColor(host, value, layer.tone));
  const native: LyraMapOverlayLayer['layer'] = layer.cluster ? { ...descriptor, filter: ['all', ['!', ['has', 'point_count']], ['==', ['geometry-type'], 'Point']] } : descriptor;
  const key = JSON.stringify(native);
  if (layers.appliedGeoLabels.get(sourceId) === key) return;
  const previousKey = layers.appliedGeoLabels.get(sourceId);
  if (existing && previousKey && typeof map.setLayoutProperty === 'function' &&
    typeof map.setFilter === 'function' && typeof map.setLayerZoomRange === 'function') {
    const previous = JSON.parse(previousKey) as Record<string, unknown>;
    const shownMin = mapOwnValue(existing, 'minzoom'), shownMax = mapOwnValue(existing, 'maxzoom');
    const previousMin = isFiniteCoordinate(shownMin) ? shownMin : typeof previous['minzoom'] === 'number' ? previous['minzoom'] : 0;
    const previousMax = isFiniteCoordinate(shownMax) ? shownMax : layer.maxZoom;
    const journal: (() => void)[] = [];
    paint.mapPaintBatch?.invalidate(id);
    const write = (apply: () => void, restore: () => void): void => {
      requireCurrentUpdate(current);
      layers.appliedGeoLabels.delete(sourceId);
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
      paint.mapPaintBatch?.invalidate(id);
    }
  } else {
    if (existing) { paint.removeLayer(id); check(); }
    map.addLayer(native); paint.mapPaintBatch?.invalidate(id); check();
  }
  layers.appliedGeoLabels.set(sourceId, key);
}

function applyDataLayerRendering(
  layers: MapGeneratedLayers,
  session: LayerSession,
  host: MapHost,
  sourceId: string,
  layer: CanonicalMapDataLayer,
  current: () => boolean,
): void {
  const { symbols } = session;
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
  if (layer.point?.image && session.map) {
    symbols.pointImages ??= new (layerRuntime().MapPointImages)(host, session.map, id => session.paint.removeLayer(id));
    symbols.paintPointImage(sourceId, layer);
  } else {
    symbols.pointImages?.remove(sourceId);
    symbols.appliedPointMuting.delete(`${sourceId}-point-image`);
  }
  requireCurrentUpdate(current);
  applyGeoLabel(layers, session, host, sourceId, layer, current);
}

function applyDataLayers(
  layers: MapGeneratedLayers,
  session: LayerSession,
  host: MapHost,
  transactionCurrent?: () => boolean,
): void {
  const { view, resources } = session;
  if (!session.map) return;
  const map = session.map, dataLayers = host.dataLayers, style = view.activeMapStyle, generation = resources.generation;
  const current = transactionCurrent ?? (() => host.isConnected && session.map === map && dataLayers === host.dataLayers &&
    style === view.activeMapStyle && generation === resources.generation);
  const check = (): void => requireCurrentUpdate(current);
  check();
  session.paint.syncPaintTheme();
  const list = session.model.canonicalDataLayers;
  const nextIds = new Set(list.map((layer) => layer.sourceId));
  for (const publicSourceId of layers.sourceIds.keys()) {
    if (!nextIds.has(publicSourceId)) removeDataLayer(layers, session, publicSourceId);
  }
  for (const layer of list) {
    check();
    const { sourceId: publicSourceId, geojson, geojsonProjection } = layer;
    const shape = dataLayerShape(layer);
    const appliedShape = layers.shapes.get(publicSourceId);
    const sourceId = resolveDataLayerSourceId(layers, session, layer);
    if (appliedShape !== undefined && appliedShape !== shape) removeDataLayer(layers, session, publicSourceId);
    warnOnUntileableProperties(geojsonProjection, publicSourceId);
    const cluster = layer.cluster;
    const existingSource = session.map.getSource(sourceId) as MapLibreGeoJsonSource | undefined;
    check();
    if (existingSource) {
      layers.pushGeoJson(existingSource, sourceId, geojson, geojsonProjection);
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
      layers.appliedGeoJson.set(sourceId, geojsonProjection);
    }
    check();
    const { geojson: _geojson, geojsonProjection: _projection, ...paint } = layer;
    const paintKey = JSON.stringify(paint);
    if (!existingSource || layers.appliedLayerPaintKeys.get(sourceId) !== paintKey) {
      applyDataLayerRendering(layers, session, host, sourceId, layer, current);
      check();
      applyDataLayerRange(layers, session, sourceId, layer, current);
      check();
      layers.appliedLayerPaintKeys.set(sourceId, paintKey);
    }
    layers.sourceIds.set(publicSourceId, sourceId);
    layers.shapes.set(publicSourceId, shape);
  }
}

function paintDataLayer(
  layers: MapGeneratedLayers,
  session: LayerSession,
  host: MapHost,
  sourceId: string,
  layer: CanonicalMapDataLayer,
): void {
  const { symbols } = session;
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
  if (layer.label && layers.appliedGeoLabels.has(sourceId)) {
    const descriptor = layerRuntime().buildMapLabelLayer(`${sourceId}-label`, sourceId, layer.label, value => resolvedLayerColor(host, value, layer.tone));
    for (const [property, value] of Object.entries(descriptor['paint'] as Record<string, unknown>)) session.paint.setPaint(descriptor.id, property, value);
    // The next update compares with the colors that are shown now.
    const applied = JSON.parse(layers.appliedGeoLabels.get(sourceId)!) as Record<string, unknown>;
    layers.appliedGeoLabels.set(sourceId, JSON.stringify({ ...applied, paint: descriptor['paint'] }));
  }
}

const THEME_PAINT_COLOR = /^\s*(?:var\(|currentcolor\s*$|(?:color-mix|color|oklch|oklab|lch|lab|hwb|light-dark)\()/iu;

export function resolveStyleOverride(host: Element, value: LyraMapStyleValue, property: string): LyraMapStyleValue {
  if (!/(?:-color|-gradient)$/u.test(property)) return value;
  const resolve = (entry: LyraMapStyleValue): LyraMapStyleValue => {
    if (typeof entry === 'string' && THEME_PAINT_COLOR.test(entry)) {
      const color = resolvedMapPaintColor(host, entry, true);
      if (!color) throw new Error('Map color could not be resolved.');
      return color;
    }
    if (Array.isArray(entry)) return entry[0] === 'literal' ? entry : entry.map(resolve);
    if (entry !== null && typeof entry === 'object') return Object.fromEntries(
      Object.entries(entry).map(([key, child]) => [key, resolve(child as LyraMapStyleValue)]),
    );
    return entry;
  };
  return resolve(value);
}

export function clearPaintColorCache(host: Element): void {
  paintColorCache.delete(host);
}

export function refreshThemePaintBatch(session: LayerSession, host: MapHost): void {
  const { resources, model, layers, paint } = session;
  paintColorCache.delete(host);
  if (!session.map || !session.styleLoaded) return;
  if (resources.preparingFeatures) {
    if (model.externalLayers.length || resources.externalStarted) {
      layers.appliedLayerPaintKeys.clear();
    }
    return;
  }
  session.readiness.invalidate();
  const fillOpacity = paint.fillOpacity;
  if (session.fill.fillLayerId) {
    const choropleth = model.canonicalChoropleth;
    if (choropleth && choropleth.stops.length > 0) {
      const fill = session.fill.colorExpression(choropleth);
      paint.setPaint(session.fill.fillLayerId, 'fill-color', fill as never);
      if (choropleth.noData?.strokeColor) {
        paint.setPaint(session.fill.fillLayerId, 'fill-outline-color', (session.fill.outlineExpression(choropleth, fill) ?? null) as never);
        if (session.fill.sourceId) session.fill.syncNoDataOutline(choropleth, session.fill.sourceId);
      }
    }
    paint.setPaint(session.fill.fillLayerId, 'fill-opacity', fillOpacity);
  }
  const dataLayersBySourceId = new Map(
    model.canonicalDataLayers.map((layer) => [layer.sourceId, layer]),
  );
  for (const [publicSourceId, sourceId] of layers.sourceIds) {
    const dataLayer = dataLayersBySourceId.get(publicSourceId);
    if (!dataLayer) continue;
    paintDataLayer(layers, session, host, sourceId, dataLayer);
    const { geojson: _geojson, geojsonProjection: _projection, ...paintSpec } = dataLayer;
    layers.appliedLayerPaintKeys.set(sourceId, JSON.stringify(paintSpec));
  }
}

export const generatedLayersEngine = Object.freeze({
  styleProvidesGlyphs,
  resolveDataLayerSourceId,
  getClusterLeaves,
  generatedFeatureRequirements,
  externalLayerInput,
  dataLayerOrderGroups,
  applyDataLayerOrder,
  applyDataLayers,
});
