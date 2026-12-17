import type { MapLibreGeoJsonSource } from './map-loader.js';
import type { CanonicalChoroplethNoData, CanonicalMapChoropleth } from './map-data-layer-runtime.js';
import { CHOROPLETH_LOG_INTERPOLATION_BASE } from './map-choropleth-legend.js';
import { resolvedMapPaintColor, resolvedLayerColor } from './map-paint-color.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { warnOnUntileableProperties } from './map-generated-layers.js';

/** MapLibre expression that is true for a feature carrying a numeric `field` value. */
function choroplethHasValueExpression(field: string): unknown[] {
  return ['==', ['typeof', ['get', field]], 'number'];
}

declare module './map-session-context.js' {
  interface MapServices { readonly fill: MapChoropleth; }
}

type Session = Pick<MapServices, 'map' | 'layers' | 'model' | 'paint' | 'state'>;

export class MapChoropleth {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  // Tracks the currently-applied choropleth's sourceId/fillLayerId so a
  // clear (`choropleth = undefined`) or a sourceId change can remove the
  // previous layer/source instead of leaking it.
  sourceId?: string;
  fillLayerId?: string;
  noDataOutlineId?: string;
  #noDataOutlineField?: string;

  paintKey?: string;
  applyChoropleth(): void {
    const session = this.session;
    const { layers } = session;
    if (!session.map) return;
    session.paint.syncPaintTheme();
    const choropleth = session.model.canonicalChoropleth;
    if (!choropleth) {
      this.removeChoropleth();
      return;
    }
    const { geojson, geojsonProjection, stops } = choropleth;
    const sourceId = this.resolveSourceId(choropleth.sourceId, Boolean(choropleth.noData?.strokeColor && choropleth.noData.strokeWidth));
    const fillLayerId = `${sourceId}-fill`;

    if (this.sourceId && this.sourceId !== sourceId) {
      this.removeChoropleth();
    }

    warnOnUntileableProperties(geojsonProjection, 'choropleth');
    const existingSource = session.map.getSource(sourceId) as MapLibreGeoJsonSource | undefined;
    if (existingSource) {
      // Re-apply the data even if the color expression below ends up skipped:
      // `geojson` may have changed even though `sourceId`/`stops` didn't.
      layers.pushGeoJson(existingSource, sourceId, geojson, geojsonProjection);
    } else {
      // Use GeoJSON Feature.id for click events. Setting promoteId would require a duplicate
      // properties.id.
      session.map.addSource(sourceId, { type: 'geojson', data: geojson });
      layers.appliedGeoJson.set(sourceId, geojsonProjection);
    }
    this.sourceId = sourceId;

    // MapLibre reports an empty interpolation through ErrorEvent and skips the mutation. Leave any
    // existing fill intact until the next valid stops.
    if (stops.length === 0) return;

    const {geojson: _geojson, geojsonProjection: _projection, ...paint} = choropleth;
    const paintKey = JSON.stringify(paint);
    if (this.paintKey === paintKey && session.map.getLayer(fillLayerId)) return;
    const colorExpr = this.colorExpression(choropleth);
    const outlineExpr = this.outlineExpression(choropleth, colorExpr);
    if (session.map.getLayer(fillLayerId)) {
      session.paint.setPaint(fillLayerId, 'fill-color', colorExpr as never);
      session.paint.setPaint(fillLayerId, 'fill-opacity', session.paint.fillOpacity);
      session.paint.setPaint(fillLayerId, 'fill-outline-color', (outlineExpr ?? null) as never);
    } else {
      session.map.addLayer({
        id: fillLayerId,
        type: 'fill',
        source: sourceId,
        paint: {
          'fill-color': colorExpr as never,
          'fill-opacity': session.paint.fillOpacity,
          ...(outlineExpr ? { 'fill-outline-color': outlineExpr as never } : {}),
        },
      });
    }
    this.syncNoDataOutline(choropleth, sourceId);
    this.paintKey = paintKey;
    this.fillLayerId = fillLayerId;
  }

  colorExpression(choropleth: CanonicalMapChoropleth): unknown[] {
    const { field, stops } = choropleth;
    // `['step', input, base, threshold, color, …]` -- discrete bands, not a ramp. The base output
    // (values below the first threshold) defaults to the first stop's own color, so a legend whose
    // first band starts at the data minimum needs no extra configuration.
    const resolvedStops = stops.map(
      ([value, color]) => [value, resolvedLayerColor(this.host, color, undefined)] as const,
    );
    let colorExpr: unknown[];
    if (choropleth.interpolation === 'step') {
      const base =
        choropleth.stepBaseColor
          ? resolvedLayerColor(this.host, choropleth.stepBaseColor, undefined)
          : resolvedStops[0]![1];
      colorExpr = ['step', ['get', field], base];
      for (const [value, color] of resolvedStops) colorExpr.push(value, color);
    } else {
      // `stops` stay in the data's own units under either interpolation, so a consumer never has to
      // pre-transform values to log10 and then hand-relabel the legend back into real units.
      const interpolationExpr =
        choropleth.interpolation === 'logarithmic'
          ? ['exponential', CHOROPLETH_LOG_INTERPOLATION_BASE]
          : ['linear'];
      colorExpr = ['interpolate', interpolationExpr, ['get', field]];
      for (const [value, color] of resolvedStops) colorExpr.push(value, color);
    }

    // A feature whose value is missing, null or not a number would make the expression above fail
    // to evaluate and go unpainted, so an authored no-data paint takes those features instead.
    const noData = choropleth.noData;
    if (!noData) return colorExpr;
    return ['case', choroplethHasValueExpression(field), colorExpr, this.#noDataColor(noData)];
  }

  #noDataColor(noData: CanonicalChoroplethNoData): string {
    return resolvedLayerColor(this.host, noData.color, 'neutral');
  }

  /** Outline paint, or `undefined` when no-data features have no distinct outline. */
  outlineExpression(
    choropleth: CanonicalMapChoropleth,
    colorExpr: unknown[],
  ): unknown[] | undefined {
    if (choropleth.noData?.strokeWidth !== undefined) return undefined;
    const stroke = choropleth.noData?.strokeColor;
    if (!stroke) return undefined;
    const resolved = resolvedMapPaintColor(this.host, stroke, true);
    if (!resolved) return undefined;
    // Other features keep MapLibre's default outline, which is their own fill color.
    return ['case', choroplethHasValueExpression(choropleth.field), colorExpr, resolved];
  }

  syncNoDataOutline(choropleth: CanonicalMapChoropleth, sourceId: string): void {
    const { paint } = this.session;
    const map = this.session.map;
    if (!map) return;
    const { strokeWidth, strokeColor } = choropleth.noData ?? {};
    const color = strokeWidth && strokeColor ? resolvedMapPaintColor(this.host, strokeColor, true) : undefined;
    if (this.noDataOutlineId && (!color || this.#noDataOutlineField !== choropleth.field)) {
      if (map.getLayer(this.noDataOutlineId)) paint.removeLayer(this.noDataOutlineId);
      this.noDataOutlineId = undefined;
    }
    if (!color || !strokeWidth) return;
    const id = `${sourceId}-no-data-outline`;
    if (this.noDataOutlineId === id && map.getLayer(id)) {
      paint.setPaint(id, 'line-color', color);
      paint.setPaint(id, 'line-width', strokeWidth);
      return;
    }
    const order = this.session.layers.nativeLayerOrder(map);
    const fill = order.indexOf(`${sourceId}-fill`);
    map.addLayer({ id, type: 'line', source: sourceId,
      filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['!', choroplethHasValueExpression(choropleth.field)]] as never,
      paint: { 'line-color': color, 'line-width': strokeWidth, 'line-opacity': 1 },
    }, fill < 0 ? undefined : order[fill + 1]);
    this.noDataOutlineId = id;
    this.#noDataOutlineField = choropleth.field;
  }

  /**
   * Keeps the choropleth out of caller-controlled data-layer and existing native resource
   * namespaces, including registered overlays. Its own applied IDs remain reusable. Repeatedly
   * prefixing is intentional: a consumer may legitimately supply both `shared` and
   * `lr-choropleth-shared`, so a single conditional prefix is not sufficient.
   */
  resolveSourceId(sourceId: string, withOutline = false): string {
    const dataSourceIds = new Set(this.session.model.canonicalDataLayers.map((layer) => layer.sourceId));
    let resolved = sourceId;
    for (let attempt = 0; attempt < 512; attempt += 1) {
      const sourceTaken = resolved !== this.sourceId && Boolean(this.session.map?.getSource(resolved));
      const fillId = `${resolved}-fill`;
      const fillTaken = fillId !== this.fillLayerId && Boolean(this.session.map?.getLayer(fillId));
      const outline = `${resolved}-no-data-outline`;
      const outlineTaken = withOutline && outline !== this.noDataOutlineId && Boolean(this.session.map?.getLayer(outline));
      if (!dataSourceIds.has(resolved) && !sourceTaken && !fillTaken && !outlineTaken) return resolved;
      resolved = `lr-choropleth-${resolved}`;
    }
    throw new Error('Map source namespace is unavailable.');
  }

  /** Removes whatever choropleth layer/source is currently applied, if any. */
  removeChoropleth(): void {
    const session = this.session;
    const { paint } = session;
    if (!session.map || !this.sourceId) return;
    session.state.routes?.refreshNative('choropleth', this.sourceId);
    if (this.noDataOutlineId && session.map.getLayer(this.noDataOutlineId)) paint.removeLayer(this.noDataOutlineId);
    if (this.fillLayerId && session.map.getLayer(this.fillLayerId)) {
      paint.removeLayer(this.fillLayerId);
    }
    if (session.map.getSource(this.sourceId)) {
      session.map.removeSource(this.sourceId);
    }
    // Forget the tracked GeoJSON too: a re-added source starts from whatever `addSource` was given,
    // so diffing a later update against the torn-down source's data would skip real changes.
    session.layers.appliedGeoJson.delete(this.sourceId);
    this.forgetApplied();
  }

  forgetApplied(): void {
    this.sourceId = undefined;
    this.fillLayerId = undefined;
    this.noDataOutlineId = undefined;
    this.paintKey = undefined;
  }
}
