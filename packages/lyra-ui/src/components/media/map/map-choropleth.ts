import type { MapLibreGeoJsonSource } from './map-loader.js';
import type { CanonicalChoroplethNoData, CanonicalMapChoropleth } from './map-data-layer-model.js';
import { CHOROPLETH_LOG_INTERPOLATION_BASE } from './map-choropleth-legend.js';
import { resolvedMapPaintColor, resolvedLayerColor } from './map-paint-color.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { warnOnUntileableProperties } from './map-generated-layers-engine.js';
import type { MapChoropleth } from './map-generated-layers.js';

/** MapLibre expression that is true for a feature carrying a numeric `field` value. */
function choroplethHasValueExpression(field: string): unknown[] {
  return ['==', ['typeof', ['get', field]], 'number'];
}

type Session = Pick<MapServices, 'map' | 'layers' | 'model' | 'paint' | 'state'>;

export function applyChoropleth(fill: MapChoropleth, session: Session, host: MapHost): void {
  const { layers } = session;
  if (!session.map) return;
  session.paint.syncPaintTheme();
  const choropleth = session.model.canonicalChoropleth;
  if (!choropleth) {
    removeChoropleth(fill, session);
    return;
  }
  const { geojson, geojsonProjection, stops } = choropleth;
  const sourceId = resolveChoroplethSourceId(
    fill,
    session,
    choropleth.sourceId,
    Boolean(choropleth.noData?.strokeColor && choropleth.noData.strokeWidth),
  );
  const fillLayerId = `${sourceId}-fill`;

  if (fill.sourceId && fill.sourceId !== sourceId) {
    removeChoropleth(fill, session);
  }

  warnOnUntileableProperties(geojsonProjection, 'choropleth');
  const existingSource = session.map.getSource(sourceId) as MapLibreGeoJsonSource | undefined;
  if (existingSource) {
    layers.pushGeoJson(existingSource, sourceId, geojson, geojsonProjection);
  } else {
    session.map.addSource(sourceId, { type: 'geojson', data: geojson });
    layers.appliedGeoJson.set(sourceId, geojsonProjection);
  }
  fill.sourceId = sourceId;

  if (stops.length === 0) return;

  const { geojson: _geojson, geojsonProjection: _projection, ...paint } = choropleth;
  const paintKey = JSON.stringify(paint);
  if (fill.paintKey === paintKey && session.map.getLayer(fillLayerId)) return;
  const colorExpr = choroplethColorExpression(host, choropleth);
  const outlineExpr = choroplethOutlineExpression(host, choropleth, colorExpr);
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
  syncNoDataOutline(fill, session, host, choropleth, sourceId);
  fill.paintKey = paintKey;
  fill.fillLayerId = fillLayerId;
}

export function choroplethColorExpression(host: Element, choropleth: CanonicalMapChoropleth): unknown[] {
  const { field, stops } = choropleth;
  const resolvedStops = stops.map(
    ([value, color]) => [value, resolvedLayerColor(host, color, undefined)] as const,
  );
  let colorExpr: unknown[];
  if (choropleth.interpolation === 'step') {
    const base =
      choropleth.stepBaseColor
        ? resolvedLayerColor(host, choropleth.stepBaseColor, undefined)
        : resolvedStops[0]![1];
    colorExpr = ['step', ['get', field], base];
    for (const [value, color] of resolvedStops) colorExpr.push(value, color);
  } else {
    const interpolationExpr =
      choropleth.interpolation === 'logarithmic'
        ? ['exponential', CHOROPLETH_LOG_INTERPOLATION_BASE]
        : ['linear'];
    colorExpr = ['interpolate', interpolationExpr, ['get', field]];
    for (const [value, color] of resolvedStops) colorExpr.push(value, color);
  }

  const noData = choropleth.noData;
  if (!noData) return colorExpr;
  return ['case', choroplethHasValueExpression(field), colorExpr, noDataColor(host, noData)];
}

function noDataColor(host: Element, noData: CanonicalChoroplethNoData): string {
  return resolvedLayerColor(host, noData.color, 'neutral');
}

export function choroplethOutlineExpression(
  host: Element,
  choropleth: CanonicalMapChoropleth,
  colorExpr: unknown[],
): unknown[] | undefined {
  if (choropleth.noData?.strokeWidth !== undefined) return undefined;
  const stroke = choropleth.noData?.strokeColor;
  if (!stroke) return undefined;
  const resolved = resolvedMapPaintColor(host, stroke, true);
  if (!resolved) return undefined;
  return ['case', choroplethHasValueExpression(choropleth.field), colorExpr, resolved];
}

export function syncNoDataOutline(
  fill: MapChoropleth,
  session: Session,
  host: Element,
  choropleth: CanonicalMapChoropleth,
  sourceId: string,
): void {
  const { paint } = session;
  const map = session.map;
  if (!map) return;
  const { strokeWidth, strokeColor } = choropleth.noData ?? {};
  const color = strokeWidth && strokeColor ? resolvedMapPaintColor(host, strokeColor, true) : undefined;
  if (fill.noDataOutlineId && (!color || fill.noDataOutlineField !== choropleth.field)) {
    if (map.getLayer(fill.noDataOutlineId)) paint.removeLayer(fill.noDataOutlineId);
    fill.noDataOutlineId = undefined;
  }
  if (!color || !strokeWidth) return;
  const id = `${sourceId}-no-data-outline`;
  if (fill.noDataOutlineId === id && map.getLayer(id)) {
    paint.setPaint(id, 'line-color', color);
    paint.setPaint(id, 'line-width', strokeWidth);
    return;
  }
  const order = session.layers.nativeLayerOrder(map);
  const fillIndex = order.indexOf(`${sourceId}-fill`);
  map.addLayer({ id, type: 'line', source: sourceId,
    filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['!', choroplethHasValueExpression(choropleth.field)]] as never,
    paint: { 'line-color': color, 'line-width': strokeWidth, 'line-opacity': 1 },
  }, fillIndex < 0 ? undefined : order[fillIndex + 1]);
  fill.noDataOutlineId = id;
  fill.noDataOutlineField = choropleth.field;
}

export function resolveChoroplethSourceId(
  fill: MapChoropleth,
  session: Session,
  sourceId: string,
  withOutline = false,
): string {
  const dataSourceIds = new Set(session.model.canonicalDataLayers.map((layer) => layer.sourceId));
  let resolved = sourceId;
  for (let attempt = 0; attempt < 512; attempt += 1) {
    const sourceTaken = resolved !== fill.sourceId && Boolean(session.map?.getSource(resolved));
    const fillId = `${resolved}-fill`;
    const fillTaken = fillId !== fill.fillLayerId && Boolean(session.map?.getLayer(fillId));
    const outline = `${resolved}-no-data-outline`;
    const outlineTaken = withOutline && outline !== fill.noDataOutlineId && Boolean(session.map?.getLayer(outline));
    if (!dataSourceIds.has(resolved) && !sourceTaken && !fillTaken && !outlineTaken) return resolved;
    resolved = `lr-choropleth-${resolved}`;
  }
  throw new Error('Map source namespace is unavailable.');
}

export function removeChoropleth(fill: MapChoropleth, session: Session): void {
  const { paint } = session;
  if (!session.map || !fill.sourceId) return;
  session.state.routes?.refreshNative('choropleth', fill.sourceId);
  if (fill.noDataOutlineId && session.map.getLayer(fill.noDataOutlineId)) paint.removeLayer(fill.noDataOutlineId);
  if (fill.fillLayerId && session.map.getLayer(fill.fillLayerId)) {
    paint.removeLayer(fill.fillLayerId);
  }
  if (session.map.getSource(fill.sourceId)) {
    session.map.removeSource(fill.sourceId);
  }
  session.layers.appliedGeoJson.delete(fill.sourceId);
  fill.forgetApplied();
}
