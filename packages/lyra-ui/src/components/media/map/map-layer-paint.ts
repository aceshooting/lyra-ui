import type { MapPaintBatch } from './map-paint-batch.js';
import { finiteRange } from '../../../internal/numbers.js';
import { loadMapOwnedFeatureRuntime } from './map-feature-loader.js';
import type { LyraMapStyleValue } from './map-style-override-admission.js';
import { ON_TONE_TOKEN, ownerWindow, TONE_TOKEN } from './map-readers.js';
import { loadedLayerEngine } from './map-layer-inputs.js';
import type { MapHost, MapServices } from './map-session-context.js';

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

/** Author token for the temporary drawing's color; the accent tone when unset. */
export const DRAWING_COLOR_TOKEN = '--lr-map-drawing-color';

declare module './map-session-context.js' {
  interface MapServices { readonly paint: MapLayerPaint; }
}

type Session = Pick<MapServices, 'connection' | 'map' | 'styleGeneration' | 'styleLoaded'
  | 'engine' | 'fill' | 'layers' | 'model' | 'paint' | 'readiness' | 'resources' | 'state' | 'symbols' | 'view'>;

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
    const owned = model.ownedOverlayInput();
    const sources = [host.dataLayers, host.choropleth, owned.styleOverrides, owned.overlays, loadMapOwnedFeatureRuntime.loaded];
    if (!this.#paintThemeSources || sources.some((source, index) => source !== this.#paintThemeSources![index])) {
      this.#paintThemeSources = sources;
      const tokens = new Set([...Object.values(TONE_TOKEN), ...Object.values(ON_TONE_TOKEN),
        '--lr-map-choropleth-fill-opacity', '--lr-map-hidden-category-opacity', DRAWING_COLOR_TOKEN, ...Object.values(DRAWING_TOKENS)]);
      const inputs = JSON.stringify([model.canonicalDataLayers.map(({ geojson: _geojson, geojsonProjection: _projection, ...paint }) => paint),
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
    loadedLayerEngine()?.clearPaintColorCache(host);
    this.session.layers.appliedLayerPaintKeys.clear();
    this.session.fill.paintKey = undefined;
    return true;
  }

  mapPaintBatch?: MapPaintBatch;
  batchActive = false;

  withMapPaintBatch(apply: () => void): boolean {
    return loadedLayerEngine()?.runPaintBatch(this, this.session, this.host, apply) ?? false;
  }

  removeLayer(id: string): void {
    this.mapPaintBatch?.invalidate(id);
    this.session.map?.removeLayer(id);
  }

  setPaint(id: string, property: string, value: unknown): void {
    if (this.batchActive) this.mapPaintBatch?.write(id, property, value);
    else this.withMapPaintBatch(() => { this.mapPaintBatch?.write(id, property, value); });
  }

  drawingThemePending = false;
  refreshThemePaint(): boolean {
    const { model, resources } = this.session;
    if (model.externalLayers.length || resources.externalStarted || resources.optionalStarted ||
      model.ownedFeatureInputRequested()) {
      loadedLayerEngine()?.clearPaintColorCache(this.host);
      this.session.layers.appliedLayerPaintKeys.clear(); this.session.fill.paintKey = undefined;
      this.drawingThemePending = true;
      void resources.reconcileGeneratedLayers();
      return true;
    }
    this.withMapPaintBatch(() => this.refreshThemePaintBatch());
    return false;
  }

  private refreshThemePaintBatch(): void {
    loadedLayerEngine()?.refreshThemePaintBatch(this.session, this.host);
  }

  resolveStyleOverride(value: LyraMapStyleValue, property: string): LyraMapStyleValue {
    const engine = loadedLayerEngine();
    return engine ? engine.resolveStyleOverride(this.host, value, property) : value;
  }
}
