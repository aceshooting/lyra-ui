import { isServer, nothing, type TemplateResult } from 'lit';
import { VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { DEV_DIAGNOSTICS, devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { litDevWarnings } from '../../../internal/dev-warning.js';
import type { CanonicalMapChoropleth } from './map-data-layer-model.js';
import { EMPTY_LEGEND_GRADIENT_TICKS } from './map-legend-model.js';
import type { DerivedChoroplethLegend } from './map-choropleth-legend.js';
import { loadedLayerEngine } from './map-layer-inputs.js';
import type { LyraMapLegendEntry, LyraMapChoroplethInterpolation } from './map-types.js';
import type { MapHost, MapServices } from './map-session-context.js';

type LegendRendererModule = typeof import('./map-legend-renderer.js');
let legendRendererModule: LegendRendererModule | undefined;
let legendRendererPromise: Promise<LegendRendererModule | undefined> | undefined;

export const EMPTY_DERIVED_LEGEND: DerivedChoroplethLegend = Object.freeze({
  rows: Object.freeze([]) as readonly LyraMapLegendEntry[],
  gradient: Object.freeze([]) as readonly (readonly [number, string])[],
  interpolation: 'linear',
  ticks: EMPTY_LEGEND_GRADIENT_TICKS,
});

declare module './map-session-context.js' {
  interface MapServices { readonly legend: MapLegendPanel; }
}

type Session = Pick<MapServices, 'connection' | 'model' | 'pointer' | 'trackUiLoad' | 'view'>;

export class MapLegendPanel {
  constructor(private readonly session: Session, private readonly host: MapHost) {}

  grouped = false;
  isLine = false;
  derivedLegend: DerivedChoroplethLegend = EMPTY_DERIVED_LEGEND;
  readonly openGuard = new VetoWriteGuard();
  readonly categoriesGuard = new VetoWriteGuard();
  source?: CanonicalMapChoropleth;
  locale?: string;
  noData?: string;
  gradientImage?: { stops: readonly (readonly [number, string])[]; interpolation?: LyraMapChoroplethInterpolation; image: string };

  warnOnLegendChoroplethMismatch(): void {
    if (!DEV_DIAGNOSTICS || !litDevWarnings() || this.isLine) return;
    const layer = this.session.model.canonicalChoropleth;
    const legend = this.host.legendGradient;
    if (!layer || legend.length === 0 || layer.stops.length === 0) return;
    const resolveColor = loadedLayerEngine()?.resolvedLayerColor;
    const sameLength = legend.length === layer.stops.length;
    const sameStops =
      sameLength &&
      Boolean(resolveColor) &&
      legend.every(([legendValue, legendColor], index) => {
        const layerStop = layer.stops[index];
        return (
          layerStop !== undefined &&
          layerStop[0] === legendValue &&
          resolveColor!(this.host, layerStop[1], undefined) ===
            resolveColor!(this.host, legendColor, undefined)
        );
      });
    if (sameStops) return;
    if (DEV_DIAGNOSTICS) devWarnOnce(
      'lyra-map-legend-choropleth-mismatch',
      `<${this.host.localName}>: legendGradient does not match choropleth.stops, so the visible key ` +
        'may misdescribe the map. Assign the same stops array to both, or derive both from one ' +
        'source.',
    );
  }

  describesLine(): boolean {
    const stops = this.host.legendGradient;
    if (stops.length < 2) return false;
    const resolveColor = loadedLayerEngine()?.resolvedLayerColor;
    if (!resolveColor) return false;
    return this.session.model.canonicalDataLayers.some((layer) => layer.kind === 'auto' && !layer.cluster && layer.line?.field &&
      !layer.line.colors.length && layer.line.stops.length === stops.length && layer.line.stops.every(([value, color], index) =>
        value === stops[index]![0] && resolveColor(this.host, color, layer.tone) ===
        resolveColor(this.host, stops[index]![1], layer.tone)));
  }

  get collapsed(): boolean {
    return this.host.legendCollapsible && !this.host.legendOpen;
  }

  legendLabel(): string {
    const raw = this.host.legendTitle;
    const custom = typeof raw === 'string' ? normalizeLabel(raw.slice(0, 256)) : undefined;
    return custom ?? this.session.view.localize('mapLegend');
  }

  hasDerivedLegend(): boolean {
    const derived = this.derivedLegend;
    return derived.rows.length > 0 || derived.gradient.length >= 2;
  }

  /** Both are asked again when the code cannot be loaded: the map may not need a legend any more. */
  renderRegion(hasCard: () => boolean, hasStack: () => boolean): TemplateResult | typeof nothing {
    const hasLegendCard = hasCard(), hasLegendStack = hasStack();
    const unused = !hasLegendCard && !hasLegendStack;
    if (unused || legendRendererModule) this.session.view.lazyParts.forget('legend');
    if (isServer || unused) return nothing;
    if (legendRendererModule) {
      return legendRendererModule.renderLegendRegion(this, this.session, this.host, hasLegendCard, hasLegendStack);
    }
    if (!legendRendererPromise) {
      legendRendererPromise = import('./map-legend-renderer.js').then(
        mod => { legendRendererModule = mod; return mod; },
        () => { legendRendererPromise = undefined; return undefined; },
      );
    }
    const load = this.session.view.lazyPart('legend', legendRendererPromise, () => hasCard() || hasStack()).then(mod => {
      if (mod && this.host.isConnected) this.host.requestUpdate('legendUiRevision', null);
    });
    this.session.trackUiLoad(load);
    return nothing;
  }
}
