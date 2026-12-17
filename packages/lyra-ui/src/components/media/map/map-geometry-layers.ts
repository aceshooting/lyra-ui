import { readCanvasRgba, resolveCanvasColor } from '../../../internal/canvas-color.js';
import { pickReadableForeground } from '../../../internal/readable-foreground.js';
import { finiteRange } from '../../../internal/numbers.js';
import type { CanonicalMapDataLayer, CanonicalPointIcon, NormalizedClusterOptions } from './map-data-layer-runtime.js';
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
import type { LyraMapGeoJsonDataLayer } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

/** MapLibre's own `heatmap-radius` default. */
const DEFAULT_HEATMAP_RADIUS = 30;

/** MapLibre's own `heatmap-intensity` default. */
const DEFAULT_HEATMAP_INTENSITY = 1;

/** Fixed 2x atlas raster size; display size is controlled by point.iconSize, not device allocation. */
const POINT_ICON_RASTER_SIZE = 64;

function rasterPointIcon(host: Element, icon: CanonicalPointIcon, color: string): ImageData | undefined {
  try {
    const canvas = host.ownerDocument.createElement('canvas');
    canvas.width = canvas.height = POINT_ICON_RASTER_SIZE;
    // Read back as ImageData right after painting, so keep the surface CPU-backed.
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

/** Foreground pairing for each `tone`, used by the cluster count label so its text keeps its
 *  contrast against the cluster circle it sits on under any theme. `neutral` pairs with the loud
 *  neutral fill's foreground, which is also legible over `TONE_TOKEN`'s quieter neutral. */
export const ON_TONE_TOKEN: Record<NonNullable<LyraMapGeoJsonDataLayer['tone']>, string> = {
  accent: '--lr-color-on-brand',
  success: '--lr-color-on-success',
  warning: '--lr-color-on-warning',
  danger: '--lr-color-on-danger',
  neutral: '--lr-color-on-neutral',
};

/**
 * Default heatmap ramp, as `[density, token]` pairs resolved at apply time.
 *
 * Cool-to-hot through the shared semantic tones rather than an invented palette, so a rethemed
 * application rethemes the density surface with everything else — and so the surface speaks the
 * same colour vocabulary as `tone` on the layer beside it.
 */
const HEATMAP_RAMP_TOKENS: readonly (readonly [number, string])[] = Object.freeze([
  [0.25, '--lr-color-brand'],
  [0.5, '--lr-color-success'],
  [0.75, '--lr-color-warning'],
  [1, '--lr-color-danger'],
]);

/** Resolve a validated count color without replacing an invalid token with the circle's fill. */
function resolvedClusterCountColor(host: Element, color: string | undefined): string | undefined {
  return resolvedMapPaintColor(host, color, false);
}

declare module './map-session-context.js' {
  interface MapServices { readonly symbols: MapGeometryLayers; }
}

type Session = Pick<MapServices, 'map' | 'layers' | 'paint'>;

export class MapGeometryLayers {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  #nextPointIconId = 0;
  appliedPointPaint = new Set<string>();
  /** Layer ids whose paint currently carries a muting opacity, so the first paint after the last
   *  category is un-hidden can restore it -- and a layer that was never muted keeps its paint
   *  object free of the key entirely. Keyed by layer id, not source id, because one source's
   *  circle and point-icon layers mute independently on different fields. */
  appliedPointMuting = new Set<string>();
  pointImages?: import('./map-point-images.js').MapPointImages;
  appliedPointIcons = new Map<string, {
    signature: string;
    color: string;
    icons: readonly { id: string; icon: CanonicalPointIcon }[];
  }>();

  /** The pre-existing geometry split: polygons filled, lines/outlines stroked, points circled. */
  applyGeometryLayers(sourceId: string, layer: CanonicalMapDataLayer): void {
    const session = this.session;
    const { paint } = session;
    if (!session.map) return;
    const tone = layer.tone;
    const color = resolvedLayerColor(this.host, layer.color, tone);
    const stroke = resolvedLayerColor(this.host, layer.strokeColor ?? layer.color, tone);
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
          'line-color': this.lineColor(layer), 'line-width': width,
          ...(layer.line ? { 'line-opacity': this.#lineOpacity(layer.line) } : {}),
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
    this.paintGeometryLayers(sourceId, layer, true);
  }

  /** Paint-only half of `applyGeometryLayers`. See `paintDataLayer` for why the halves are split. */
  paintGeometryLayers(sourceId: string, layer: CanonicalMapDataLayer, applyLineOpacity = false): void {
    const { paint } = this.session;
    if (!this.session.map) return;
    const tone = layer.tone;
    const color = resolvedLayerColor(this.host, layer.color, tone);
    paint.setPaint(`${sourceId}-fill`, 'fill-color', color);
    paint.setPaint(`${sourceId}-fill`, 'fill-opacity', paint.fillOpacity);
    const lineId = `${sourceId}-line`;
    paint.setPaint(lineId, 'line-color', this.lineColor(layer));
    if (applyLineOpacity || layer.line) {
      paint.setPaint(lineId, 'line-opacity', this.#lineOpacity(layer.line));
    }
    this.paintPoints(sourceId, layer);
  }

  #lineOpacity(line: CanonicalMapDataLayer['line']): number | unknown[] {
    if (!line) return 1;
    const categorical = line.colors.length || line.dash?.[0] === 'match' || line.dash?.[0] === 'case' || line.categoryOpacities.length;
    return lineOpacityExpression(line.field ?? line.opacityField, line.opacityField, line.opacity, line.categoryOpacities,
      categorical ? this.host.hiddenCategories : EMPTY_HIDDEN_CATEGORIES, this.session.paint.hiddenOpacity);
  }

  private lineColor(layer: CanonicalMapDataLayer): string | unknown[] {
    const fallback = resolvedLayerColor(this.host, layer.strokeColor ?? layer.color, layer.tone);
    const line = layer.line;
    if (line?.field && line.colors.length) {
      return pointColorExpression(line.field,
        line.colors.map(([key, color]) => [key, resolvedLayerColor(this.host, color, layer.tone)] as const), fallback);
    }
    if (!line?.field || line.stops.length < 2) return fallback;
    return lineColorExpression(
      line.field,
      line.stops.map(([value, color]) => [value, resolvedLayerColor(this.host, color, layer.tone)] as const),
      fallback,
    );
  }

  /** Restore opacity to 1 after the last category is shown. Leave untouched layers at the peer default. */
  #mutedPointOpacity(layerId: string, field: string | undefined): number | unknown[] | undefined {
    const muted = field ? this.host.hiddenCategories : EMPTY_HIDDEN_CATEGORIES;
    if (!muted.length) {
      if (!this.appliedPointMuting.delete(layerId)) return undefined;
      return 1;
    }
    this.appliedPointMuting.add(layerId);
    const dim = this.session.paint.hiddenOpacity;
    return mutedCategoryOpacityExpression(field!, muted, dim);
  }

  private paintPoints(sourceId: string, layer: CanonicalMapDataLayer): void {
    const session = this.session;
    if (!session.map) return;
    const point = layer.point;
    const fallback = resolvedLayerColor(this.host, layer.strokeColor ?? layer.color, layer.tone);
    const color = pointColorExpression(
      point?.field,
      point?.field && point.colors.length
        ? point.colors.map(([value, paint]) => [value, resolvedLayerColor(this.host, paint, layer.tone)] as const)
        : [],
      fallback,
    );
    const id = `${sourceId}-circle`;
    session.paint.setPaint(id, 'circle-color', color);
    // Before the early return below: an un-mute must still land on a layer whose `point` options
    // were removed in the same update, which is the one case that return would otherwise skip.
    const opacity = this.#mutedPointOpacity(id, point?.field);
    if (opacity !== undefined) {
      session.paint.setPaint(id, 'circle-opacity', opacity);
      session.paint.setPaint(id, 'circle-stroke-opacity', opacity);
    }
    if (!point && !this.appliedPointPaint.has(sourceId)) return;
    session.paint.setPaint(id, 'circle-radius', pointRadiusExpression(point?.radius ?? 5));
    session.paint.setPaint(id, 'circle-stroke-width', point?.strokeWidth ?? 0);
    session.paint.setPaint(id, 'circle-stroke-color', point?.strokeColor
      ? resolvedLayerColor(this.host, point.strokeColor, layer.tone) : fallback);
    if (point) this.appliedPointPaint.add(sourceId);
    else this.appliedPointPaint.delete(sourceId);
  }

  /** Canvas keeps the previous paint (initially black) for invalid colors. Probe the resolved CSS value
   * before rasterizing an icon so it can fall back to the layer tone. */
  #pointIconColor(layer: CanonicalMapDataLayer): string {
    const resolved = resolvedLayerColor(
      this.host, layer.point?.iconColor ?? `var(${ON_TONE_TOKEN[layer.tone ?? 'accent']})`, layer.tone,
    );
    return resolveCanvasColor(this.host, resolved, dataLayerColor(this.host, layer.tone));
  }

  paintPointImage(sourceId: string, layer: CanonicalMapDataLayer): void {
    const image = layer.point?.image;
    if (!image || !this.pointImages) return;
    const border = image.border ? resolvedLayerColor(this.host, image.border, layer.tone) : undefined;
    if (!this.pointImages.configure(sourceId, !!layer.cluster, image, border)) return;
    const id = `${sourceId}-point-image`;
    const opacity = this.#mutedPointOpacity(id, layer.point?.field);
    if (opacity !== undefined) this.session.paint.setPaint(id, 'icon-opacity', opacity);
  }

  removePointIcons(sourceId: string): void {
    const session = this.session;
    const applied = this.appliedPointIcons.get(sourceId);
    if (!applied || !session.map) return;
    const id = `${sourceId}-point-icon`;
    if (session.map.getLayer(id)) session.paint.removeLayer(id);
    for (const { id: imageId } of applied.icons) {
      if (session.map.hasImage?.(imageId)) session.map.removeImage?.(imageId);
    }
    this.appliedPointIcons.delete(sourceId);
    this.appliedPointMuting.delete(id);
  }

  applyPointIcons(sourceId: string, layer: CanonicalMapDataLayer): void {
    const map = this.session.map;
    const point = layer.point;
    const signature = JSON.stringify([point?.iconField, point?.iconSize, point?.icons]);
    if (this.appliedPointIcons.get(sourceId)?.signature === signature) {
      this.paintPointIcons(sourceId, layer);
      return;
    }
    this.removePointIcons(sourceId);
    if (!point?.iconField || !point.icons.length || !map ||
      typeof map.addImage !== 'function' || typeof map.hasImage !== 'function' ||
      typeof map.updateImage !== 'function' || typeof map.removeImage !== 'function') return;
    const color = this.#pointIconColor(layer);
    const icons: { id: string; icon: CanonicalPointIcon }[] = [];
    // Track ownership before allocating so teardown can also clean up a partially failed peer call.
    // Only a complete atlas may reuse its signature on a later declarative update.
    const applied = { signature: '', color, icons };
    this.appliedPointIcons.set(sourceId, applied);
    for (const icon of point.icons) {
      const raster = rasterPointIcon(this.host, icon, color);
      if (!raster) continue;
      let id: string;
      do { id = `lr-point-icon-${this.#nextPointIconId++}`; } while (map.hasImage(id));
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
    if (icons.length === point.icons.length) applied.signature = signature;
  }

  paintPointIcons(sourceId: string, layer: CanonicalMapDataLayer): void {
    const applied = this.appliedPointIcons.get(sourceId);
    if (!applied) return;
    // Before the unchanged-color early return below, or a re-toggle at an unchanged theme would
    // silently never reach the muting write.
    const iconLayerId = `${sourceId}-point-icon`;
    const opacity = this.#mutedPointOpacity(iconLayerId, layer.point?.iconField);
    if (opacity !== undefined) this.session.paint.setPaint(iconLayerId, 'icon-opacity', opacity);
    const color = this.#pointIconColor(layer);
    if (color === applied.color) return;
    // Keep the previous palette intact when even one raster cannot be allocated.
    const updates: { id: string; raster: ImageData }[] = [];
    for (const { id, icon } of applied.icons) {
      const raster = rasterPointIcon(this.host, icon, color);
      if (!raster) return;
      updates.push({ id, raster });
    }
    for (const { id, raster } of updates) this.session.map?.updateImage?.(id, raster);
    applied.color = color;
  }

  /** Share the cluster step expression between installation and repaint. WebGL cannot resolve CSS
   * tokens, so resolve every break on the host. */
  private clusterColorExpression(
    layer: CanonicalMapDataLayer,
    cluster: NormalizedClusterOptions,
  ): unknown[] | string {
    const tone = layer.tone;
    return clusterColorExpression(
      cluster.colorSteps.map(([count, stepColor]) =>
        [count, resolvedLayerColor(this.host, stepColor, tone)] as const),
      () => resolvedLayerColor(this.host, layer.color, tone),
    );
  }

  /** Follow the cluster fill breaks. Without countColor, prefer the on-tone token at 4.5:1 contrast,
   * then the better of white and black. */
  private clusterCountColorExpression(
    layer: CanonicalMapDataLayer,
    cluster: NormalizedClusterOptions,
  ): unknown[] | string {
    const host = this.host;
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

  /**
   * The three layers native MapLibre clustering needs: an aggregate circle over the clustered
   * points, its count label, and the points that stayed unclustered.
   *
   * No fill/line layer is created here — MapLibre's clustering keeps point features only, so those
   * two would be permanently empty while still occupying ids the click hit-test walks.
   */
  applyClusterLayers(
    sourceId: string,
    layer: CanonicalMapDataLayer,
    cluster: NormalizedClusterOptions,
  ): void {
    const session = this.session;
    if (!session.map) return;
    const stroke = resolvedClusterStrokeColor(this.host, cluster.strokeColor, layer);
    const clusterId = `${sourceId}-cluster`;
    const countId = `${sourceId}-cluster-count`;
    const circleId = `${sourceId}-circle`;
    const clusterColor = this.clusterColorExpression(layer, cluster);
    const clusterRadius = stepExpression(['get', 'point_count'], cluster.radiusSteps);
    const countColor = this.clusterCountColorExpression(layer, cluster);
    const countHaloColor = resolvedClusterCountColor(this.host, cluster.countHaloColor);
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
    // A text layer needs glyphs from the style itself. Adding one against a style that declares
    // none paints nothing and emits peer errors on every render, so the count is simply omitted
    // there -- the graduated circle still carries the magnitude, and the count stays available on
    // `lr-map-click`.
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
    this.paintClusterLayers(sourceId, layer, cluster);
  }

  /** Paint-only half of `applyClusterLayers`. */
  paintClusterLayers(
    sourceId: string,
    layer: CanonicalMapDataLayer,
    cluster: NormalizedClusterOptions,
  ): void {
    const { paint } = this.session;
    if (!this.session.map) return;
    const stroke = resolvedClusterStrokeColor(this.host, cluster.strokeColor, layer);
    const clusterId = `${sourceId}-cluster`;
    paint.setPaint(clusterId, 'circle-color', this.clusterColorExpression(layer, cluster));
    paint.setPaint(
      clusterId,
      'circle-radius',
      stepExpression(['get', 'point_count'], cluster.radiusSteps),
    );
    paint.setPaint(clusterId, 'circle-stroke-color', stroke);
    // Gated on the same glyph condition that decided whether to add the layer at all, rather than
    // on a `getLayer` probe: a repaint must not query map structure (see `refreshThemePaint`).
    if (this.session.layers.styleProvidesGlyphs()) {
      paint.setPaint(
        `${sourceId}-cluster-count`,
        'text-color',
        this.clusterCountColorExpression(layer, cluster),
      );
      const countHaloColor = resolvedClusterCountColor(this.host, cluster.countHaloColor);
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
    this.paintPoints(sourceId, layer);
  }

  /** The single `heatmap` layer `kind: 'heatmap'` renders, in place of the geometry split. */
  applyHeatmapLayer(sourceId: string, layer: CanonicalMapDataLayer): void {
    if (!this.session.map) return;
    const heatmapId = `${sourceId}-heatmap`;
    const options = layer.heatmap;
    const weight = heatmapWeightExpression(options);
    const color = this.heatmapColorExpression(layer);
    const radius = zoomPaintValue(options?.radius, DEFAULT_HEATMAP_RADIUS, 1, 200);
    const intensity = zoomPaintValue(options?.intensity, DEFAULT_HEATMAP_INTENSITY, 0, 100);
    const opacity = finiteRange(options?.opacity ?? Number.NaN, 1, 0, 1);
    if (!this.session.map.getLayer(heatmapId)) {
      this.session.map.addLayer({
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
    this.paintHeatmapLayer(sourceId, layer);
  }

  /** Paint-only half of `applyHeatmapLayer`. */
  paintHeatmapLayer(sourceId: string, layer: CanonicalMapDataLayer): void {
    const { paint } = this.session;
    if (!this.session.map) return;
    const heatmapId = `${sourceId}-heatmap`;
    // `?? 1` rather than a skip: an update that DROPS `weightField` has to put the layer back on
    // MapLibre's own uniform weight, and leaving the previous expression in place would keep
    // weighting by a property the consumer no longer asked for.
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
    paint.setPaint(heatmapId, 'heatmap-color', this.heatmapColorExpression(layer));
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

  /** A single positive-density stop interpolates against the added transparent floor. A lone zero-
   * density stop needs the default ramp. Resolve CSS colors before handing them to WebGL. */
  private heatmapColorExpression(layer: CanonicalMapDataLayer): unknown[] {
    const tone = layer.tone;
    const authored = (layer.heatmap?.stops ?? []).map(
      ([density, color]) => [density, resolvedLayerColor(this.host, color, tone)] as const,
    );
    return heatmapColorExpression(
      authored,
      () => HEATMAP_RAMP_TOKENS.map(([density, token]) =>
        [density, resolvedLayerColor(this.host, `var(${token})`, tone)] as const),
    );
  }
}
