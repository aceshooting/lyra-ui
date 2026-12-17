import { MapPaintBatch } from './map-paint-batch.js';
import { isAbortError } from '../../../internal/resource-loader.js';
import { finiteRange } from '../../../internal/numbers.js';
import { loadMapOwnedFeatureRuntime } from './map-feature-loader.js';
import type { LyraMapStyleValue } from './map-style-override-admission.js';
import { ownerWindow, TONE_TOKEN, paintColorCache, resolvedMapPaintColor } from './map-paint-color.js';
import type { MapHost, MapServices } from './map-session-context.js';
import { ON_TONE_TOKEN } from './map-geometry-layers.js';

/** A CSS `<alpha-value>` token (a number or a percentage) clamped into `[0, 1]`, as the engine's
 *  opacity paint properties require; anything unparseable keeps `fallback`. */
function opacityToken(raw: string | undefined, fallback: number): number {
  const text = raw?.trim() ?? '';
  const value = Number.parseFloat(text);
  return finiteRange(text.endsWith('%') ? value / 100 : value, fallback, 0, 1);
}

const DEFAULT_FILL_OPACITY = 0.75;

const DEFAULT_HIDDEN_CATEGORY_OPACITY = 0.15;

const DRAWING_TOKENS = {
  'fill-opacity': '--lr-map-drawing-fill-opacity',
  'line-width': '--lr-map-drawing-stroke-width',
  'circle-radius': '--lr-map-drawing-vertex-radius',
  'line-dasharray': '--lr-map-drawing-preview-dash',
} as const;

/** Paint strings the engine cannot parse itself: theme tokens, `currentColor` and CSS Color 4/5
 *  functions. They resolve against the host, so they follow its theme. */
const THEME_PAINT_COLOR = /^\s*(?:var\(|currentcolor\s*$|(?:color-mix|color|oklch|oklab|lch|lab|hwb|light-dark)\()/iu;

/** Author token for the temporary drawing's color; the accent tone when unset. */
export const DRAWING_COLOR_TOKEN = '--lr-map-drawing-color';

declare module './map-session-context.js' {
  interface MapServices { readonly paint: MapLayerPaint; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'styleLoaded'
  | 'engine' | 'fill' | 'layers' | 'model' | 'readiness' | 'resources' | 'view'>;

export class MapLayerPaint {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  fillOpacity = DEFAULT_FILL_OPACITY;
  hiddenOpacity = DEFAULT_HIDDEN_CATEGORY_OPACITY;
  drawingPaint: Record<string, LyraMapStyleValue> = {};
  private paintThemeKey?: string;
  #paintThemeSources?: readonly unknown[];
  #paintThemeTokens: string[] = [];
  syncPaintTheme(): boolean {
    const host = this.host;
    const { model } = this.session;
    // The ownership runtime is part of the key: override tokens are discovered once it can admit them.
    const owned = model.ownedOverlayInput();
    const sources = [host.dataLayers, host.choropleth, owned.styleOverrides, owned.overlays, loadMapOwnedFeatureRuntime.loaded];
    if (!this.#paintThemeSources || sources.some((source, index) => source !== this.#paintThemeSources![index])) {
      this.#paintThemeSources = sources;
      const tokens = new Set([...Object.values(TONE_TOKEN), ...Object.values(ON_TONE_TOKEN),
        '--lr-map-choropleth-fill-opacity', '--lr-map-hidden-category-opacity', DRAWING_COLOR_TOKEN, ...Object.values(DRAWING_TOKENS)]);
      const inputs = JSON.stringify([model.canonicalDataLayers.map(({geojson: _geojson, geojsonProjection: _projection, ...paint}) => paint),
        [model.canonicalChoropleth?.stops, model.canonicalChoropleth?.stepBaseColor, model.canonicalChoropleth?.noData],
        loadMapOwnedFeatureRuntime.loaded?.projectMapStyleOverrides(owned.styleOverrides),
        model.externalLayers.map(({ source: _source, ...paint }) => paint)]);
      const overlayPaint = loadMapOwnedFeatureRuntime.loaded?.overlayPaintText(owned.overlays) ?? '';
      for (const match of overlayPaint.matchAll(/var\(\s*(--[\w-]+)/g)) tokens.add(match[1]!);
      for (const match of inputs.matchAll(/var\(\s*(--[\w-]+)/g)) tokens.add(match[1]!);
      this.#paintThemeTokens = [...tokens];
    }
    const style = ownerWindow(host)?.getComputedStyle(host);
    if (!style) return false;
    const tokens = new Set(this.#paintThemeTokens);
    const values = [style.color, style.colorScheme];
    const tokenValues = new Map<string, string>();
    for (const token of tokens) {
      const value = style.getPropertyValue(token).trim(); values.push(token, value); tokenValues.set(token, value);
      if (tokens.size < 512) for (const match of value.matchAll(/var\(\s*(--[\w-]+)/g)) tokens.add(match[1]!);
    }
    const key = JSON.stringify(values);
    if (this.paintThemeKey === key) return false;
    this.paintThemeKey = key;
    this.fillOpacity = opacityToken(tokenValues.get('--lr-map-choropleth-fill-opacity'), DEFAULT_FILL_OPACITY);
    this.hiddenOpacity = opacityToken(tokenValues.get('--lr-map-hidden-category-opacity'), DEFAULT_HIDDEN_CATEGORY_OPACITY);
    const drawingPaint: Record<string, LyraMapStyleValue> = {};
    for (const [property, token] of Object.entries(DRAWING_TOKENS)) {
      const raw = tokenValues.get(token);
      if (!raw) continue;
      if (property === 'line-dasharray') {
        const dash = raw.split(/\s+/u).map(Number);
        if (dash.length === 2 && dash.every(value => Number.isFinite(value) && value > 0)) drawingPaint[property] = dash;
      } else {
        const value = Number(raw);
        if (Number.isFinite(value) && value >= 0) drawingPaint[property] = property === 'fill-opacity' ? Math.min(1, value) : value;
      }
    }
    this.drawingPaint = drawingPaint;
    paintColorCache.delete(host);
    this.session.layers.appliedLayerPaintKeys.clear();
    this.session.fill.paintKey = undefined;
    return true;
  }

  /** Repaints token-derived and visibility-derived MapLibre values without touching sources,
   *  layers, or map geometry -- which is exactly what a theme change and a `hiddenCategories`
   *  change each need. */
  readonly mapPaintBatch = new MapPaintBatch();
  #batchActive = false;

  withMapPaintBatch(apply: () => void): boolean {
    const { host, session } = this;
    const { resources, view } = session;
    const map = session.map;
    if (!map || !session.styleLoaded || !host.isConnected) return false;
    const style = session.styleGeneration, connection = session.connection, generation = resources.generation;
    const styleInput = view.activeMapStyle, data = host.dataLayers, choropleth = host.choropleth, hidden = host.hiddenCategories;
    const current = () => host.isConnected && session.map === map && session.styleLoaded && session.styleGeneration === style &&
      session.connection === connection && resources.generation === generation && view.activeMapStyle === styleInput &&
      host.dataLayers === data && host.choropleth === choropleth && host.hiddenCategories === hidden;
    const previous = this.#batchActive; this.#batchActive = true;
    try { this.mapPaintBatch.run(map, style, current, apply); return true; }
    catch (error) {
      // A native callback may supersede the batch after only its first write. Clear every
      // success cache and let the next current transaction supply missing paint and repaint.
      session.layers.appliedLayerPaintKeys.clear(); session.fill.paintKey = undefined;
      if (isAbortError(error)) {
        // This scheduler keeps the first callback for its key. Read the latest owner when it
        // runs, rather than capturing a generation that another deferred request can replace.
        view.scheduleAfterUpdate(() => {
          if (host.isConnected && session.map && session.styleLoaded) void resources.reconcileGeneratedLayers();
        }, 'map-paint-reconcile');
      } else if (current()) session.engine.failInitialization('initialization-failed');
      return false;
    } finally { this.#batchActive = previous; }
  }

  removeLayer(id: string): void {
    this.mapPaintBatch.invalidate(id);
    this.session.map?.removeLayer(id);
  }

  setPaint(id: string, property: string, value: unknown): void {
    if (this.#batchActive) this.mapPaintBatch.write(id, property, value);
    else this.withMapPaintBatch(() => { this.mapPaintBatch.write(id, property, value); });
  }

  drawingThemePending = false;
  refreshThemePaint(): boolean {
    const { model, resources } = this.session;
    if (model.externalLayers.length || resources.externalStarted || resources.optionalStarted ||
      model.ownedFeatureInputRequested()) {
      paintColorCache.delete(this.host);
      this.session.layers.appliedLayerPaintKeys.clear(); this.session.fill.paintKey = undefined;
      this.drawingThemePending = true;
      void resources.reconcileGeneratedLayers();
      return true;
    }
    this.withMapPaintBatch(() => this.refreshThemePaintBatch());
    return false;
  }

  private refreshThemePaintBatch(): void {
    const session = this.session;
    const { resources, model, layers } = session;
    paintColorCache.delete(this.host);
    if (!session.map || !session.styleLoaded) return;
    if (resources.preparingFeatures) {
      if (model.externalLayers.length || resources.externalStarted) {
        layers.appliedLayerPaintKeys.clear();
      }
      return;
    }
    session.readiness.invalidate();
    const fillOpacity = this.fillOpacity;
    if (session.fill.fillLayerId) {
      const choropleth = model.canonicalChoropleth;
      if (choropleth && choropleth.stops.length > 0) {
        const fill = session.fill.colorExpression(choropleth);
        this.setPaint(session.fill.fillLayerId, 'fill-color', fill as never);
        if (choropleth.noData?.strokeColor) {
          this.setPaint(session.fill.fillLayerId, 'fill-outline-color', (session.fill.outlineExpression(choropleth, fill) ?? null) as never);
          if (session.fill.sourceId) session.fill.syncNoDataOutline(choropleth, session.fill.sourceId);
        }
      }
      this.setPaint(session.fill.fillLayerId, 'fill-opacity', fillOpacity);
    }
    const dataLayersBySourceId = new Map(
      model.canonicalDataLayers.map((layer) => [layer.sourceId, layer]),
    );
    for (const [publicSourceId, sourceId] of layers.sourceIds) {
      const dataLayer = dataLayersBySourceId.get(publicSourceId);
      if (!dataLayer) continue;
      // Re-runs the entry's own kind rather than assuming fill/line/circle: a clustered or heatmap
      // entry never created those, and MapLibre reports a paint write to a layer that does not
      // exist as an error event on this component's own handler.
      layers.paintDataLayer(sourceId, dataLayer);
      const {geojson: _geojson, geojsonProjection: _projection, ...paint} = dataLayer;
      layers.appliedLayerPaintKeys.set(sourceId, JSON.stringify(paint));
    }
  }

  resolveStyleOverride(value: LyraMapStyleValue, property: string): LyraMapStyleValue {
    if (!/(?:-color|-gradient)$/u.test(property)) return value;
    const resolve = (entry: LyraMapStyleValue): LyraMapStyleValue => {
      if (typeof entry === 'string' && THEME_PAINT_COLOR.test(entry)) {
        // Engines parse only sRGB notations, so tokens and modern color functions resolve against
        // this host and convert to sRGB; the theme watcher re-resolves them after a theme change.
        const color = resolvedMapPaintColor(this.host, entry, true);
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
}
