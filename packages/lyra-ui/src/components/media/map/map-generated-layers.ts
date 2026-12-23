import type { Feature } from 'geojson';
import type { LyraMapFeatureRequirements, MapLibreGeoJsonSource, MapLibreMapCapability } from './map-loader.js';
import { mapOwnValue } from './map-readers.js';
import type { MapOwnedOverlaySnapshot } from './map-overlay-admission.js';
import type { MapLayerOrderGroup } from './map-layer-order.js';
import type { buildMapExternalLayers } from './map-external-layer-builder.js';
import type { CanonicalMapChoropleth, CanonicalMapDataLayer, CanonicalMapExternalLayer, CanonicalPointIcon, NormalizedClusterOptions } from './map-data-layer-model.js';
import type { MapBasemapOrder, MapBasemapOrderDraft } from './map-basemap-order.js';
import type { CanonicalGeoJsonProjection } from './map-geojson-diff.js';
import type { LyraMapSourceDataDiff } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { layerRuntime, loadedLayerEngine, EMPTY_CANONICAL_MAP_DATA_LAYERS } from './map-layer-inputs.js';

/** Immutable descriptor projection used exclusively after a layer reaches the map boundary. */
export interface MapLayerIdentityDraft {
  readonly geojson: Map<string, string>;
  readonly external: Map<string, string>;
  nextGeojson: number;
  nextExternal: number;
  externalStyle: number;
}

declare module './map-session-context.js' {
  interface MapServices {
    readonly layers: MapGeneratedLayers;
    readonly fill: MapChoropleth;
    readonly symbols: MapGeometryLayers;
  }
}

type LayerSession = Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'styleLoaded'
  | 'fill' | 'layers' | 'model' | 'paint' | 'readiness' | 'resources' | 'state' | 'symbols' | 'view'>;

export class MapGeneratedLayers {
  constructor(private readonly session: LayerSession, private readonly host: MapHost) {}

  committedDataLayers: readonly CanonicalMapDataLayer[] = EMPTY_CANONICAL_MAP_DATA_LAYERS;
  committedExternalLayers: readonly CanonicalMapExternalLayer[] = [];
  groupOrderActive = false;
  basemapOrder?: MapBasemapOrder;
  readonly plannedDataLayerIds = new Map<string, string>();
  sourceIds = new Map<string, string>();
  shapes = new Map<string, string>();
  appliedGeoJson = new Map<string, CanonicalGeoJsonProjection>();
  readonly sourceDataRevisions = new WeakMap<MapLibreGeoJsonSource, number>();
  nextId = 0;
  externalIdStyle = -1;
  externalIdCounter = 0;
  readonly externalSourceIds = new Map<string, string>();
  readonly appliedGeoLabels = new Map<string, string>();
  readonly appliedLayerPaintKeys = new Map<string, string>();
  readonly appliedRowRanges = new Map<string, string>();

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

  getClusterLeaves(
    sourceId: string,
    clusterId: number,
    options: { readonly limit?: number | undefined; readonly offset?: number | undefined } = {},
  ): Promise<Feature[]> {
    const engine = loadedLayerEngine();
    return engine ? engine.layers.getClusterLeaves(this, this.session, this.host, sourceId, clusterId, options) : Promise.resolve([]);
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
    this.sourceDataRevisions.set(source, (this.sourceDataRevisions.get(source) ?? 0) + 1);
    readiness.invalidate();
    source.updateData(diff);
    readiness.check();
    return true;
  }

  generatedFeatureRequirements(): LyraMapFeatureRequirements {
    return loadedLayerEngine()?.layers.generatedFeatureRequirements(this.session) ?? { sources: {}, layers: [] };
  }

  externalLayerInput(
    build: typeof buildMapExternalLayers | undefined,
    owned: MapOwnedOverlaySnapshot,
    identities: MapLayerIdentityDraft,
  ): ReturnType<typeof buildMapExternalLayers> {
    return loadedLayerEngine()?.layers.externalLayerInput(this.session, this.host, build, owned, identities) ?? { sources: [], layers: [], hits: new Map() };
  }

  dataLayerOrderGroups(
    owned: MapOwnedOverlaySnapshot,
    external: ReturnType<typeof buildMapExternalLayers>,
    identities: MapLayerIdentityDraft,
  ): readonly MapLayerOrderGroup[] {
    return loadedLayerEngine()?.layers.dataLayerOrderGroups(this, this.session, owned, external, identities) ?? [];
  }

  nativeLayerOrder(map: MapLibreMapCapability): string[] {
    const layers = mapOwnValue(map.getStyle?.(), 'layers');
    if (!Array.isArray(layers)) return [];
    return layers.map(layer => mapOwnValue(layer, 'id')).filter((id): id is string => typeof id === 'string');
  }

  applyDataLayerOrder(groups: readonly MapLayerOrderGroup[], current: () => boolean, basemap?: MapBasemapOrderDraft): void {
    loadedLayerEngine()?.layers.applyDataLayerOrder(this, this.session, groups, current, basemap);
  }

  applyDataLayers(transactionCurrent?: () => boolean): void {
    const engine = loadedLayerEngine();
    if (!engine) { void this.session.model.canonicalDataLayers; return; }
    engine.layers.applyDataLayers(this, this.session, this.host, transactionCurrent);
  }

  paintDataLayer(sourceId: string, layer: CanonicalMapDataLayer): void {
    loadedLayerEngine()?.layers.paintDataLayer(this, this.session, this.host, sourceId, layer);
  }

  styleProvidesGlyphs(): boolean {
    return loadedLayerEngine()?.layers.styleProvidesGlyphs(this.session) ?? false;
  }

  resolveDataLayerSourceId(layer: CanonicalMapDataLayer, identities?: MapLayerIdentityDraft): string {
    return loadedLayerEngine()!.layers.resolveDataLayerSourceId(this, this.session, layer, identities);
  }
}

type ChoroplethSession = Pick<MapServices, 'map' | 'layers' | 'model' | 'paint' | 'state'>;

export class MapChoropleth {
  constructor(private readonly session: ChoroplethSession, private readonly host: MapHost) {}

  sourceId?: string;
  fillLayerId?: string;
  noDataOutlineId?: string;
  noDataOutlineField?: string;
  paintKey?: string;

  applyChoropleth(): void {
    const engine = loadedLayerEngine();
    if (!engine) { void this.session.model.canonicalChoropleth; return; }
    engine.choropleth.applyChoropleth(this, this.session, this.host);
  }

  colorExpression(choropleth: CanonicalMapChoropleth): unknown[] {
    return loadedLayerEngine()!.choropleth.choroplethColorExpression(this.host, choropleth);
  }

  outlineExpression(choropleth: CanonicalMapChoropleth, colorExpr: unknown[]): unknown[] | undefined {
    return loadedLayerEngine()?.choropleth.choroplethOutlineExpression(this.host, choropleth, colorExpr);
  }

  syncNoDataOutline(choropleth: CanonicalMapChoropleth, sourceId: string): void {
    loadedLayerEngine()?.choropleth.syncNoDataOutline(this, this.session, this.host, choropleth, sourceId);
  }

  resolveSourceId(sourceId: string, withOutline = false): string {
    return loadedLayerEngine()!.choropleth.resolveChoroplethSourceId(this, this.session, sourceId, withOutline);
  }

  removeChoropleth(): void {
    loadedLayerEngine()?.choropleth.removeChoropleth(this, this.session);
  }

  forgetApplied(): void {
    this.sourceId = undefined;
    this.fillLayerId = undefined;
    this.noDataOutlineId = undefined;
    this.paintKey = undefined;
  }
}

type GeometrySession = Pick<MapServices, 'map' | 'layers' | 'paint'>;

export class MapGeometryLayers {
  constructor(private readonly session: GeometrySession, private readonly host: MapHost) {}

  nextPointIconId = 0;
  appliedPointPaint = new Set<string>();
  appliedPointMuting = new Set<string>();
  pointImages?: import('./map-point-images.js').MapPointImages;
  appliedPointIcons = new Map<string, {
    signature: string;
    color: string;
    icons: readonly { id: string; icon: CanonicalPointIcon }[];
  }>();

  applyGeometryLayers(sourceId: string, layer: CanonicalMapDataLayer): void {
    loadedLayerEngine()?.geometry.applyGeometryLayers(this, this.session, this.host, sourceId, layer);
  }

  paintGeometryLayers(sourceId: string, layer: CanonicalMapDataLayer, applyLineOpacity = false): void {
    loadedLayerEngine()?.geometry.paintGeometryLayers(this, this.session, this.host, sourceId, layer, applyLineOpacity);
  }

  paintPointImage(sourceId: string, layer: CanonicalMapDataLayer): void {
    loadedLayerEngine()?.geometry.paintPointImage(this, this.session, this.host, sourceId, layer);
  }

  removePointIcons(sourceId: string): void {
    loadedLayerEngine()?.geometry.removePointIcons(this, this.session, sourceId);
  }

  applyPointIcons(sourceId: string, layer: CanonicalMapDataLayer): void {
    loadedLayerEngine()?.geometry.applyPointIcons(this, this.session, this.host, sourceId, layer);
  }

  paintPointIcons(sourceId: string, layer: CanonicalMapDataLayer): void {
    loadedLayerEngine()?.geometry.paintPointIcons(this, this.session, this.host, sourceId, layer);
  }

  applyClusterLayers(sourceId: string, layer: CanonicalMapDataLayer, cluster: NormalizedClusterOptions): void {
    loadedLayerEngine()?.geometry.applyClusterLayers(this, this.session, this.host, sourceId, layer, cluster);
  }

  paintClusterLayers(sourceId: string, layer: CanonicalMapDataLayer, cluster: NormalizedClusterOptions): void {
    loadedLayerEngine()?.geometry.paintClusterLayers(this, this.session, this.host, sourceId, layer, cluster);
  }

  applyHeatmapLayer(sourceId: string, layer: CanonicalMapDataLayer): void {
    loadedLayerEngine()?.geometry.applyHeatmapLayer(this.session, this.host, sourceId, layer);
  }

  paintHeatmapLayer(sourceId: string, layer: CanonicalMapDataLayer): void {
    loadedLayerEngine()?.geometry.paintHeatmapLayer(this.session, this.host, sourceId, layer);
  }

  lineColor(layer: CanonicalMapDataLayer): string | unknown[] {
    return loadedLayerEngine()!.geometry.lineColor(this.host, layer);
  }

  paintPoints(sourceId: string, layer: CanonicalMapDataLayer): void {
    loadedLayerEngine()?.geometry.paintPoints(this, this.session, this.host, sourceId, layer);
  }

  clusterColorExpression(layer: CanonicalMapDataLayer, cluster: NormalizedClusterOptions): unknown[] | string {
    return loadedLayerEngine()!.geometry.resolvedClusterColorExpression(this.host, layer, cluster);
  }

  heatmapColorExpression(layer: CanonicalMapDataLayer): unknown[] {
    return loadedLayerEngine()!.geometry.resolvedHeatmapColorExpression(this.host, layer);
  }
}
