import { readCanvasRgba, resolveCanvasColor } from '../../../internal/canvas-color.js';
import { pickReadableForeground } from '../../../internal/readable-foreground.js';
import { finiteRange } from '../../../internal/numbers.js';
import type { CanonicalMapDataLayer, CanonicalPointIcon, NormalizedClusterOptions } from './map-data-layer-model.js';
import {
  clusterColorExpression,
  heatmapColorExpression,
  heatmapWeightExpression,
  lineColorExpression,
  lineOpacityExpression,
  mutedCategoryOpacityExpression,
  pointColorExpression,
  pointRadiusExpression,
  stepExpression,
  stringMatchExpression,
  zoomPaintValue,
} from './map-data-layers.js';
import { EMPTY_HIDDEN_CATEGORIES } from './map-legend-model.js';
import { dataLayerColor, resolvedMapPaintColor, resolvedLayerColor, resolvedClusterStrokeColor } from './map-paint-color.js';
import { ON_TONE_TOKEN } from './map-readers.js';
import type { MapHost, MapServices } from './map-session-context.js';
import type { MapGeometryLayers } from './map-generated-layers.js';

const DEFAULT_HEATMAP_RADIUS = 30;
const DEFAULT_HEATMAP_INTENSITY = 1;
const POINT_ICON_RASTER_SIZE = 64;

function rasterPointIcon(host: Element, icon: CanonicalPointIcon, color: string): ImageData | undefined {
  try {
    const canvas = host.ownerDocument.createElement('canvas');
    canvas.width = canvas.height = POINT_ICON_RASTER_SIZE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const Path = host.ownerDocument.defaultView?.Path2D;
    if (!context || !Path) return undefined;
    const [x, y, width, height] = icon.viewBox;
    const scale = POINT_ICON_RASTER_SIZE / Math.max(width, height);
    context.translate((POINT_ICON_RASTER_SIZE - width * scale) / 2, (POINT_ICON_RASTER_SIZE - height * scale) / 2);
    context.scale(scale, scale);
    context.translate(-x, -y);
    const path = new Path(icon.path);
    if (icon.mode !== 'stroke') {
      context.fillStyle = color;
      context.fill(path);
    }
    if (icon.mode !== 'fill' && icon.strokeWidth > 0) {
      context.strokeStyle = color;
      context.lineWidth = icon.strokeWidth;
      context.lineCap = icon.lineCap;
      context.lineJoin = icon.lineJoin;
      context.stroke(path);
    }
    return context.getImageData(0, 0, POINT_ICON_RASTER_SIZE, POINT_ICON_RASTER_SIZE);
  } catch {
    return undefined;
  }
}

const HEATMAP_RAMP_TOKENS: readonly (readonly [number, string])[] = Object.freeze([
  [0.25, '--lr-color-brand'],
  [0.5, '--lr-color-success'],
  [0.75, '--lr-color-warning'],
  [1, '--lr-color-danger'],
]);

function resolvedClusterCountColor(host: Element, color: string | undefined): string | undefined {
  return resolvedMapPaintColor(host, color, false);
}

type Session = Pick<MapServices, 'map' | 'layers' | 'paint'>;

function lineOpacity(session: Session, host: MapHost, line: CanonicalMapDataLayer['line']): number | unknown[] {
  if (!line) return 1;
  const categorical = line.colors.length || line.dash?.[0] === 'match' || line.dash?.[0] === 'case' || line.categoryOpacities.length;
  return lineOpacityExpression(line.field ?? line.opacityField, line.opacityField, line.opacity, line.categoryOpacities,
    categorical ? host.hiddenCategories : EMPTY_HIDDEN_CATEGORIES, session.paint.hiddenOpacity);
}

export function lineColor(host: Element, layer: CanonicalMapDataLayer): string | unknown[] {
  const fallback = resolvedLayerColor(host, layer.strokeColor ?? layer.color, layer.tone);
  const line = layer.line;
  if (line?.field && line.colors.length) {
    return pointColorExpression(line.field,
      line.colors.map(([key, color]) => [key, resolvedLayerColor(host, color, layer.tone)] as const), fallback);
  }
  if (!line?.field || line.stops.length < 2) return fallback;
  return lineColorExpression(
    line.field,
    line.stops.map(([value, color]) => [value, resolvedLayerColor(host, color, layer.tone)] as const),
    fallback,
  );
}

function mutedPointOpacity(
  symbols: MapGeometryLayers,
  session: Session,
  host: MapHost,
  layerId: string,
  field: string | undefined,
): number | unknown[] | undefined {
  const muted = field ? host.hiddenCategories : EMPTY_HIDDEN_CATEGORIES;
  if (!muted.length) {
    if (!symbols.appliedPointMuting.delete(layerId)) return undefined;
    return 1;
  }
  symbols.appliedPointMuting.add(layerId);
  return mutedCategoryOpacityExpression(field!, muted, session.paint.hiddenOpacity);
}

export function paintPoints(symbols: MapGeometryLayers, session: Session, host: MapHost, sourceId: string, layer: CanonicalMapDataLayer): void {
  if (!session.map) return;
  const point = layer.point;
  const fallback = resolvedLayerColor(host, layer.strokeColor ?? layer.color, layer.tone);
  const color = pointColorExpression(
    point?.field,
    point?.field && point.colors.length
      ? point.colors.map(([value, paint]) => [value, resolvedLayerColor(host, paint, layer.tone)] as const)
      : [],
    fallback,
  );
  const id = `${sourceId}-circle`;
  session.paint.setPaint(id, 'circle-color', color);
  const opacity = mutedPointOpacity(symbols, session, host, id, point?.field);
  if (opacity !== undefined) {
    session.paint.setPaint(id, 'circle-opacity', opacity);
    session.paint.setPaint(id, 'circle-stroke-opacity', opacity);
  }
  if (!point && !symbols.appliedPointPaint.has(sourceId)) return;
  session.paint.setPaint(id, 'circle-radius', pointRadiusExpression(point?.radius ?? 5));
  session.paint.setPaint(id, 'circle-stroke-width', point?.strokeWidth ?? 0);
  session.paint.setPaint(id, 'circle-stroke-color', point?.strokeColor
    ? resolvedLayerColor(host, point.strokeColor, layer.tone) : fallback);
  if (point) symbols.appliedPointPaint.add(sourceId);
  else symbols.appliedPointPaint.delete(sourceId);
}

function pointIconColor(host: Element, layer: CanonicalMapDataLayer): string {
  const resolved = resolvedLayerColor(
    host, layer.point?.iconColor ?? `var(${ON_TONE_TOKEN[layer.tone ?? 'accent']})`, layer.tone,
  );
  return resolveCanvasColor(host, resolved, dataLayerColor(host, layer.tone));
}

export function resolvedClusterColorExpression(
  host: Element,
  layer: CanonicalMapDataLayer,
  cluster: NormalizedClusterOptions,
): unknown[] | string {
  const tone = layer.tone;
  return clusterColorExpression(
    cluster.colorSteps.map(([count, stepColor]) =>
      [count, resolvedLayerColor(host, stepColor, tone)] as const),
    () => resolvedLayerColor(host, layer.color, tone),
  );
}

function resolvedClusterCountColorExpression(
  host: Element,
  layer: CanonicalMapDataLayer,
  cluster: NormalizedClusterOptions,
): unknown[] | string {
  const explicit = resolvedClusterCountColor(host, cluster.countColor);
  if (explicit) return explicit;
  const tone = layer.tone;
  const onTone = resolvedLayerColor(host, `var(${ON_TONE_TOKEN[tone ?? 'accent']})`, tone);
  const candidates = [onTone, '#ffffff', '#000000'].flatMap((color) => {
    const rgba = readCanvasRgba(host.ownerDocument, color);
    return rgba ? [[color, rgba] as const] : [];
  });
  const readable = (fill: string): string => {
    const rgba = readCanvasRgba(host.ownerDocument, fill);
    const picked = rgba ? pickReadableForeground([rgba[0], rgba[1], rgba[2]], candidates) : undefined;
    return picked === undefined || picked === onTone ? onTone : resolvedMapPaintColor(host, picked, false) ?? onTone;
  };
  return clusterColorExpression(
    cluster.colorSteps.map(([count, stepColor]) =>
      [count, readable(resolvedLayerColor(host, stepColor, tone))] as const),
    () => readable(resolvedLayerColor(host, layer.color, tone)),
  );
}

export function resolvedHeatmapColorExpression(host: Element, layer: CanonicalMapDataLayer): unknown[] {
  const tone = layer.tone;
  const authored = (layer.heatmap?.stops ?? []).map(
    ([density, color]) => [density, resolvedLayerColor(host, color, tone)] as const,
  );
  return heatmapColorExpression(
    authored,
    () => HEATMAP_RAMP_TOKENS.map(([density, token]) =>
      [density, resolvedLayerColor(host, `var(${token})`, tone)] as const),
  );
}

export function applyGeometryLayers(symbols: MapGeometryLayers, session: Session, host: MapHost, sourceId: string, layer: CanonicalMapDataLayer): void {
  const { paint } = session;
  if (!session.map) return;
  const tone = layer.tone;
  const color = resolvedLayerColor(host, layer.color, tone);
  const stroke = resolvedLayerColor(host, layer.strokeColor ?? layer.color, tone);
  const fillId = `${sourceId}-fill`;
  const lineId = `${sourceId}-line`;
  const circleId = `${sourceId}-circle`;
  const width = zoomPaintValue(layer.line?.width, 2, 0, 200);
  if (!session.map.getLayer(fillId)) {
    session.map.addLayer({
      id: fillId,
      type: 'fill',
      source: sourceId,
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': color, 'fill-opacity': paint.fillOpacity },
    });
  }
  if (!session.map.getLayer(lineId)) {
    session.map.addLayer({
      id: lineId,
      type: 'line',
      source: sourceId,
      filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
      paint: {
        'line-color': lineColor(host, layer), 'line-width': width,
        ...(layer.line ? { 'line-opacity': lineOpacity(session, host, layer.line) } : {}),
        ...(layer.line?.dash ? { 'line-dasharray': layer.line.dash } : {}),
      },
    });
  }
  if (!session.map.getLayer(circleId)) {
    session.map.addLayer({
      id: circleId,
      type: 'circle',
      source: sourceId,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-color': stroke, 'circle-radius': 5 },
    });
  }
  if (layer.line?.dash || session.map.getPaintProperty?.(lineId, 'line-dasharray') != null) {
    paint.setPaint(lineId, 'line-dasharray', layer.line?.dash ?? null);
  }
  paint.setPaint(lineId, 'line-width', width);
  paintGeometryLayers(symbols, session, host, sourceId, layer, true);
}

export function paintGeometryLayers(
  symbols: MapGeometryLayers,
  session: Session,
  host: MapHost,
  sourceId: string,
  layer: CanonicalMapDataLayer,
  applyLineOpacity = false,
): void {
  const { paint } = session;
  if (!session.map) return;
  const tone = layer.tone;
  const color = resolvedLayerColor(host, layer.color, tone);
  paint.setPaint(`${sourceId}-fill`, 'fill-color', color);
  paint.setPaint(`${sourceId}-fill`, 'fill-opacity', paint.fillOpacity);
  const lineId = `${sourceId}-line`;
  paint.setPaint(lineId, 'line-color', lineColor(host, layer));
  if (applyLineOpacity || layer.line) {
    paint.setPaint(lineId, 'line-opacity', lineOpacity(session, host, layer.line));
  }
  paintPoints(symbols, session, host, sourceId, layer);
}

export function paintPointImage(symbols: MapGeometryLayers, session: Session, host: MapHost, sourceId: string, layer: CanonicalMapDataLayer): void {
  const image = layer.point?.image;
  if (!image || !symbols.pointImages) return;
  const border = image.border ? resolvedLayerColor(host, image.border, layer.tone) : undefined;
  if (!symbols.pointImages.configure(sourceId, !!layer.cluster, image, border)) return;
  const id = `${sourceId}-point-image`;
  const opacity = mutedPointOpacity(symbols, session, host, id, layer.point?.field);
  if (opacity !== undefined) session.paint.setPaint(id, 'icon-opacity', opacity);
}

export function removePointIcons(symbols: MapGeometryLayers, session: Session, sourceId: string): void {
  const applied = symbols.appliedPointIcons.get(sourceId);
  if (!applied || !session.map) return;
  const id = `${sourceId}-point-icon`;
  if (session.map.getLayer(id)) session.paint.removeLayer(id);
  for (const { id: imageId } of applied.icons) {
    if (session.map.hasImage?.(imageId)) session.map.removeImage?.(imageId);
  }
  symbols.appliedPointIcons.delete(sourceId);
  symbols.appliedPointMuting.delete(id);
}

export function applyPointIcons(symbols: MapGeometryLayers, session: Session, host: MapHost, sourceId: string, layer: CanonicalMapDataLayer): void {
  const map = session.map;
  const point = layer.point;
  const signature = JSON.stringify([point?.iconField, point?.iconSize, point?.icons]);
  if (symbols.appliedPointIcons.get(sourceId)?.signature === signature) {
    paintPointIcons(symbols, session, host, sourceId, layer);
    return;
  }
  removePointIcons(symbols, session, sourceId);
  if (!point?.iconField || !point.icons.length || !map ||
    typeof map.addImage !== 'function' || typeof map.hasImage !== 'function' ||
    typeof map.updateImage !== 'function' || typeof map.removeImage !== 'function') return;
  const color = pointIconColor(host, layer);
  const icons: { id: string; icon: CanonicalPointIcon }[] = [];
  const applied = { signature: '', color, icons };
  symbols.appliedPointIcons.set(sourceId, applied);
  for (const icon of point.icons) {
    const raster = rasterPointIcon(host, icon, color);
    if (!raster) continue;
    let id: string;
    do { id = `lr-point-icon-${symbols.nextPointIconId++}`; } while (map.hasImage(id));
    icons.push({ id, icon });
    map.addImage(id, raster, { pixelRatio: 2 });
  }
  if (!icons.length) return;
  map.addLayer({ id: `${sourceId}-point-icon`, type: 'symbol', source: sourceId,
    filter: layer.cluster
      ? ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'point_count']]]
      : ['==', ['geometry-type'], 'Point'],
    layout: {
      'icon-image': stringMatchExpression(['get', point.iconField], icons.map(({ id, icon }) => [icon.value, id] as const), ''),
      'icon-size': point.iconSize / (POINT_ICON_RASTER_SIZE / 2),
      'icon-allow-overlap': true, 'icon-ignore-placement': true,
    },
  });
  paintPointIcons(symbols, session, host, sourceId, layer);
  if (icons.length === point.icons.length) applied.signature = signature;
}

export function paintPointIcons(symbols: MapGeometryLayers, session: Session, host: MapHost, sourceId: string, layer: CanonicalMapDataLayer): void {
  const applied = symbols.appliedPointIcons.get(sourceId);
  if (!applied) return;
  const iconLayerId = `${sourceId}-point-icon`;
  const opacity = mutedPointOpacity(symbols, session, host, iconLayerId, layer.point?.iconField);
  if (opacity !== undefined) session.paint.setPaint(iconLayerId, 'icon-opacity', opacity);
  const color = pointIconColor(host, layer);
  if (color === applied.color) return;
  const updates: { id: string; raster: ImageData }[] = [];
  for (const { id, icon } of applied.icons) {
    const raster = rasterPointIcon(host, icon, color);
    if (!raster) return;
    updates.push({ id, raster });
  }
  for (const { id, raster } of updates) session.map?.updateImage?.(id, raster);
  applied.color = color;
}

export function applyClusterLayers(
  symbols: MapGeometryLayers,
  session: Session,
  host: MapHost,
  sourceId: string,
  layer: CanonicalMapDataLayer,
  cluster: NormalizedClusterOptions,
): void {
  if (!session.map) return;
  const stroke = resolvedClusterStrokeColor(host, cluster.strokeColor, layer);
  const clusterId = `${sourceId}-cluster`;
  const countId = `${sourceId}-cluster-count`;
  const circleId = `${sourceId}-circle`;
  const clusterColor = resolvedClusterColorExpression(host, layer, cluster);
  const clusterRadius = stepExpression(['get', 'point_count'], cluster.radiusSteps);
  const countColor = resolvedClusterCountColorExpression(host, layer, cluster);
  const countHaloColor = resolvedClusterCountColor(host, cluster.countHaloColor);
  if (!session.map.getLayer(clusterId)) {
    session.map.addLayer({
      id: clusterId,
      type: 'circle',
      source: sourceId,
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': clusterColor,
        'circle-radius': clusterRadius,
        'circle-stroke-width': 1,
        'circle-stroke-color': stroke,
      },
    });
  }
  if (session.layers.styleProvidesGlyphs() && !session.map.getLayer(countId)) {
    session.map.addLayer({
      id: countId,
      type: 'symbol',
      source: sourceId,
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-size': 12,
        ...(cluster.countFont ? { 'text-font': [...cluster.countFont] } : {}),
      },
      paint: {
        'text-color': countColor,
        ...(countHaloColor ? {
          'text-halo-color': countHaloColor,
          'text-halo-width': cluster.countHaloWidth,
        } : {}),
      },
    });
  }
  if (!session.map.getLayer(circleId)) {
    session.map.addLayer({
      id: circleId,
      type: 'circle',
      source: sourceId,
      filter: ['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'point_count']]],
      paint: { 'circle-color': stroke, 'circle-radius': 5 },
    });
  }
  paintClusterLayers(symbols, session, host, sourceId, layer, cluster);
}

export function paintClusterLayers(
  symbols: MapGeometryLayers,
  session: Session,
  host: MapHost,
  sourceId: string,
  layer: CanonicalMapDataLayer,
  cluster: NormalizedClusterOptions,
): void {
  const { paint } = session;
  if (!session.map) return;
  const stroke = resolvedClusterStrokeColor(host, cluster.strokeColor, layer);
  const clusterId = `${sourceId}-cluster`;
  paint.setPaint(clusterId, 'circle-color', resolvedClusterColorExpression(host, layer, cluster));
  paint.setPaint(
    clusterId,
    'circle-radius',
    stepExpression(['get', 'point_count'], cluster.radiusSteps),
  );
  paint.setPaint(clusterId, 'circle-stroke-color', stroke);
  if (session.layers.styleProvidesGlyphs()) {
    paint.setPaint(
      `${sourceId}-cluster-count`,
      'text-color',
      resolvedClusterCountColorExpression(host, layer, cluster),
    );
    const countHaloColor = resolvedClusterCountColor(host, cluster.countHaloColor);
    paint.setPaint(
      `${sourceId}-cluster-count`,
      'text-halo-color',
      countHaloColor ?? null,
    );
    paint.setPaint(
      `${sourceId}-cluster-count`,
      'text-halo-width',
      countHaloColor ? cluster.countHaloWidth : null,
    );
  }
  paintPoints(symbols, session, host, sourceId, layer);
}

export function applyHeatmapLayer(session: Session, host: MapHost, sourceId: string, layer: CanonicalMapDataLayer): void {
  if (!session.map) return;
  const heatmapId = `${sourceId}-heatmap`;
  const options = layer.heatmap;
  const weight = heatmapWeightExpression(options);
  const color = resolvedHeatmapColorExpression(host, layer);
  const radius = zoomPaintValue(options?.radius, DEFAULT_HEATMAP_RADIUS, 1, 200);
  const intensity = zoomPaintValue(options?.intensity, DEFAULT_HEATMAP_INTENSITY, 0, 100);
  const opacity = finiteRange(options?.opacity ?? Number.NaN, 1, 0, 1);
  if (!session.map.getLayer(heatmapId)) {
    session.map.addLayer({
      id: heatmapId,
      type: 'heatmap',
      source: sourceId,
      paint: {
        ...(weight ? { 'heatmap-weight': weight } : {}),
        'heatmap-intensity': intensity,
        'heatmap-color': color,
        'heatmap-radius': radius,
        ...(options?.opacity === undefined ? {} : { 'heatmap-opacity': opacity }),
      },
    });
    return;
  }
  paintHeatmapLayer(session, host, sourceId, layer);
}

export function paintHeatmapLayer(session: Session, host: MapHost, sourceId: string, layer: CanonicalMapDataLayer): void {
  const { paint } = session;
  if (!session.map) return;
  const heatmapId = `${sourceId}-heatmap`;
  paint.setPaint(
    heatmapId,
    'heatmap-weight',
    heatmapWeightExpression(layer.heatmap) ?? 1,
  );
  paint.setPaint(
    heatmapId,
    'heatmap-intensity',
    zoomPaintValue(layer.heatmap?.intensity, DEFAULT_HEATMAP_INTENSITY, 0, 100),
  );
  paint.setPaint(heatmapId, 'heatmap-color', resolvedHeatmapColorExpression(host, layer));
  paint.setPaint(
    heatmapId,
    'heatmap-radius',
    zoomPaintValue(layer.heatmap?.radius, DEFAULT_HEATMAP_RADIUS, 1, 200),
  );
  paint.setPaint(
    heatmapId,
    'heatmap-opacity',
    finiteRange(layer.heatmap?.opacity ?? Number.NaN, 1, 0, 1),
  );
}
