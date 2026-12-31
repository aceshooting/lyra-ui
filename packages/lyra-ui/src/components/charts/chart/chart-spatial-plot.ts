import type { LyraEmitArgs } from '../../../internal/lyra-element.js';
import { admitChartArray, chartRecordValue, projectChartPlugins } from './chart-input-projection.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraSpatialBin, LyraSpatialChartPoint } from '../../../utilities/data-spatial.js';
import { snapshotArrayStillAdmitted as chartArrayIsStillAdmitted } from '../../../internal/structured-snapshot.js';
import { html, nothing, type TemplateResult } from 'lit';
import { prefersReducedMotion } from '../../../internal/motion.js';
import { callerFormatterText } from '../../../internal/caller-format.js';
import { MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { forcedColorEncoding, forcedColorsActive } from './chart-forced-colors.js';
import { isolateCanvasLabel, type ChartTextDirection, isolateHtml } from './chart-bidi.js';
import type { ChartHit, RuntimeChart } from './chart-types.js';
import { chartKeyboardStep, spatialBinAt, spatialKeyboardItems } from './chart-spatial-model.js';
import {
  deepMerge,
} from './chart-config-merge.js';
import type { ChartHost, LyraChartFormatterContext, LyraChartEventMap } from './chart-host.js';
import { type ChartModel, type RuntimeChartConfiguration, chartCallbackIndexes } from './chart-model.js';
import type { ChartText } from './chart-text.js';
import type { ChartPaint } from './chart-paint.js';
import type { ChartLayout } from './chart-layout.js';

/** Render spatial bounds, point and bin hit targets from the lazily loaded spatial source. */
export class ChartSpatialPlot {
  constructor(
    private readonly host: ChartHost,
    private readonly model: ChartModel,
    private readonly text: ChartText,
    private readonly paint: ChartPaint,
    private readonly layout: ChartLayout,
    private readonly controls: {
      emit<K extends keyof LyraChartEventMap>(name: K, ...args: LyraEmitArgs<LyraChartEventMap, K>): Event;
      visible(): boolean;
      canvas(): HTMLCanvasElement | undefined;
      announce(value: string): void;
    },
  ) {}

  spatialKeyboardIndex = 0;
  spatialKeyboardFocused = false;
  #spatialGuard(member: () => boolean = () => true): (event?: Event) => boolean {
    const { model } = this;
    const binding = model.spatial.binding, result = model.spatial.result, owner = this.host.ownerDocument;
    const epoch = model.spatial.authority.epoch, generation = model.preparedGeneration;
    return event => {
      const target = event?.currentTarget as Element | null | undefined;
      return this.host.isConnected && this.host.ownerDocument === owner && model.spatialActive && generation === model.preparedGeneration &&
        binding === model.spatial.binding && result === model.spatial.result && epoch === model.spatial.authority.epoch &&
        !model.spatial.loading && !model.spatial.error && member() &&
        (!event || !!target?.isConnected && target.getRootNode() === this.host.renderRoot && target.ownerDocument === owner);
    };
  }
  #spatialPointText(point: LyraSpatialChartPoint): string {
    const series = this.model.spatial.binding!.chart!.series;
    const datasetIndex = series.findIndex(series => series.id === point.seriesId);
    const seriesLabel = normalizeLabel(series[datasetIndex]!.label) ?? this.model.view.localize('chartSeriesLabel');
    const coordinates = this.text.datumDisplayValue({ x: point.x, y: point.y, ...(point.radius === undefined ? {} : { r: point.radius }) },
      { surface: 'table', datasetIndex, index: point.sourceIndex, label: normalizeLabel(point.label), seriesLabel });
    return this.model.view.localize('chartSpatialPoint', undefined, { series: seriesLabel, id: point.id,
      sourceIndex: this.text.formatSummaryValue(point.sourceIndex), coordinates,
      hidden: this.model.view.hidden()?.includes(datasetIndex) ? this.model.view.localize('chartSpatialHidden') : '' });
  }
  #spatialBinText(bin: LyraSpatialBin): string {
    const format = (value: number) => this.text.formatSummaryValue(value);
    return this.model.view.localize('chartSpatialBin', undefined, { count: format(bin.count), minX: format(bin.bounds.minX), maxX: format(bin.bounds.maxX), minY: format(bin.bounds.minY), maxY: format(bin.bounds.maxY) });
  }
  #activateSpatialPoint(point: LyraSpatialChartPoint): void {
    const connection = this.connectionGeneration;
    const guard = this.#spatialGuard(() => this.model.spatialPoints().includes(point));
    const current = (): boolean => this.connectionGeneration === connection && guard();
    if (!current()) return;
    const binding = this.model.spatial.binding!, result = this.model.spatial.result!;
    this.controls.emit('lr-spatial-point-select', Object.freeze({ revision: binding.revision, point }));
    if (!current() || !result.points.includes(point)) return;
    const datasetIndex = this.model.spatial.binding!.chart!.series.findIndex(series => series.id === point.seriesId);
    const index = this.model.spatialSeriesPoints(true)[datasetIndex]!.indexOf(point);
    if (index < 0) return;
    const datum = { datasetIndex, index, label: point.label, value: Object.freeze({ x: point.x, y: point.y, ...(point.radius === undefined ? {} : { r: point.radius }), ...(point.label === undefined ? {} : { label: point.label }) }) };
    this.controls.emit('lr-datum-activate', { ...datum, kind: 'point' });
  }
  #activateSpatialBin(bin: LyraSpatialBin): void {
    if (this.#spatialGuard(() => this.model.spatial.result?.bins.includes(bin) === true)())
      this.controls.emit('lr-spatial-bin-select', Object.freeze({ revision: this.model.spatial.binding!.revision, bounds: bin.bounds, count: bin.count }));
  }
  spatialKeyboardItems(): readonly (LyraSpatialChartPoint | LyraSpatialBin)[] {
    return spatialKeyboardItems(this.model.spatialSeriesPoints(true), this.model.view.hidden() ?? [], this.model.spatial.result?.bins ?? []);
  }
  spatialKeyDown(event: KeyboardEvent): void {
    if (!this.#spatialGuard()()) return;
    const items = this.spatialKeyboardItems(); if (!items.length) return;
    const index = Math.min(this.spatialKeyboardIndex, items.length - 1);
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); if (event.repeat) return;
      const item = items[index]!; if ('id' in item) this.#activateSpatialPoint(item); else this.#activateSpatialBin(item);
      return;
    }
    const next = chartKeyboardStep(event.key, this.model.view.direction() === 'rtl', index, items.length);
    if (next === undefined) return;
    event.preventDefault(); this.spatialKeyboardIndex = next;
    this.showSpatialKeyboardCue();
    const item = items[next]!; this.controls.announce('id' in item ? this.#spatialPointText(item) : this.#spatialBinText(item));
  }
  renderSpatialTable(): TemplateResult {
    const { model } = this;
    return html`<table class=${this.controls.visible() ? nothing : 'sr-only'}><caption>${this.text.accessibleName(model.view.localize('chartData'))}</caption>
      <thead><tr><th scope="col">${model.view.localize('chartCategory')}</th><th scope="col">${model.view.localize('chartData')}</th></tr></thead><tbody>
      ${model.spatialPoints().map(point => { const current = this.#spatialGuard(() => model.spatialPoints().includes(point));
        return html`<tr><th scope="row">${isolateHtml(normalizeLabel(point.label) ?? point.id, model.view.direction())}</th><td><button part="data-table-button" type="button" tabindex=${this.controls.visible() ? '0' : '-1'} data-spatial-id=${point.id}
          @click=${(event: Event) => { if (current(event)) this.#activateSpatialPoint(point); }}>${this.#spatialPointText(point)}</button></td></tr>`; })}
      ${(model.spatial.result?.bins ?? []).map((bin, index) => { const current = this.#spatialGuard(() => model.spatial.result?.bins.includes(bin) === true);
        return html`<tr><th scope="row">${this.#spatialBinText(bin)}</th><td><button part="data-table-button" type="button" tabindex=${this.controls.visible() ? '0' : '-1'} aria-label=${this.#spatialBinText(bin)} data-spatial-bin=${index}
          @click=${(event: Event) => { if (current(event)) this.#activateSpatialBin(bin); }}>${this.text.formatSummaryValue(bin.count)}</button></td></tr>`; })}
      </tbody></table>`;
  }
  connectionGeneration = 0;

  showSpatialKeyboardCue(): void {
    this.spatialKeyboardFocused = true;
    this.host.chart?.render?.();
  }

  spatialDescription(): string {
    const { model } = this;
    const binding = model.spatial.binding, global = binding?.bounds, view = model.spatial.view;
    if (!global || !view) return model.view.localize('noData');
    const f = (value: number) => this.text.formatSummaryValue(value);
    const summary = model.view.localize('chartSpatialSummary', undefined, { count: f(binding.count), matchedCount: f(model.spatial.result?.matchedCount ?? 0),
      minX: f(global.minX), maxX: f(global.maxX), minY: f(global.minY), maxY: f(global.maxY),
      viewMinX: f(view.minX), viewMaxX: f(view.maxX), viewMinY: f(view.minY), viewMaxY: f(view.maxY) });
    const radius = binding.chart?.type === 'bubble' && binding.chart.radiusDomain;
    return [summary, ...(radius ? [model.view.localize('chartSpatialRadiusDomain', undefined, { min: f(radius.min), max: f(radius.max) })] : []), model.view.localize('chartSpatialDensityLegend')].join(model.view.localize('chartSummarySeparator'));
  }
  buildSpatialConfig(snapshotCanvas?: HTMLCanvasElement): RuntimeChartConfiguration {
    const { host, model } = this;
    const { spatialCoordinate, spatialOriginal, spatialPaintRadius } = model.view.spatialTools();
    const binding = model.spatial.binding, view = model.spatial.view;
    const series = binding?.chart?.series ?? [], groups = model.spatialSeriesPoints(true), bins = model.spatial.result?.bins ?? [];
    const current = this.#spatialGuard(), theme = this.paint.themeColors(), palette = this.paint.seriesPalette();
    const chartStyle = this.paint.chartStyleOptions(palette);
    const direction: ChartTextDirection = model.view.direction() === 'rtl' ? 'rtl' : 'ltr';
    const rtl = direction === 'rtl';
    const type = binding?.chart?.type ?? 'scatter';
    // Chart.js bubble parsing copies the per-point radius into the renderer's parsed data.
    const parsing = type === 'bubble';
    const forcedColors = forcedColorsActive(this.paint.ownerWindow);
    this.paint.forcedColorPatterns = new Map();
    // The legend falls back to the palette too.
    const color = (index: number) => {
      const fallback = palette[index % palette.length] ?? theme.tick;
      return this.paint.canvasTokens.resolve(series[index]?.color ?? fallback, fallback);
    };
    const datasets = series.map((entry, index) => {
      const paint = color(index);
      return {
        label: entry.label,
        borderColor: paint,
        backgroundColor: forcedColors ? this.paint.forcedColorPattern(index, paint) : paint,
        pointStyle: forcedColors ? forcedColorEncoding(index).pointStyle : undefined,
        borderWidth: groups[index]!.map(point => point.id === host.selectedPointId ? 3 : 1),
        data: groups[index]!.map(point => ({ x: spatialCoordinate(point.x, view!.minX, view!.maxX), y: spatialCoordinate(point.y, view!.minY, view!.maxY),
          ...(type === 'bubble' ? { r: spatialPaintRadius(point.radius!, snapshotCanvas?.width ?? this.controls.canvas()?.clientWidth ?? 0, snapshotCanvas?.height ?? this.controls.canvas()?.clientHeight ?? 0) } : {}) })),
      };
    });
    const toPixel = (chart: RuntimeChart, x: number, y: number) => {
      const area = chart.chartArea!;
      const normalizedX = spatialCoordinate(x, view!.minX, view!.maxX);
      return { x: area.left + (model.view.direction() === 'rtl' ? 1 - normalizedX : normalizedX) * area.width,
        y: area.bottom - spatialCoordinate(y, view!.minY, view!.maxY) * area.height };
    };
    const density = model.view.spatialTools().spatialDensityPlugin({
      current, groups, bins, toPixel, bubble: type === 'bubble', color: color(0),
      matchedCount: model.spatial.result?.matchedCount ?? 0,
      focused: () => this.spatialKeyboardFocused,
      items: () => this.spatialKeyboardItems(),
      index: () => this.spatialKeyboardIndex,
      focusColor: () => this.paint.canvasTokens.styleColor('--lr-focus-ring-color', theme.tick),
      focusWidth: () => this.paint.styleNumber('--lr-focus-ring-width', '--lr-border-width-medium', 2),
    });
    const pointFor = (context: { datasetIndex?: number; dataIndex?: number }) => {
      if (!current() || !Number.isSafeInteger(context.datasetIndex) || !Number.isSafeInteger(context.dataIndex)) return undefined;
      const point = groups[context.datasetIndex!]?.[context.dataIndex!];
      return current() && point && model.spatialPoints().includes(point) ? point : undefined;
    };
    const axis = (name: 'x' | 'y') => {
      const min = name === 'x' ? view?.minX : view?.minY, max = name === 'x' ? view?.maxX : view?.maxY;
      const label = name === 'x' ? host.xLabel : host.yLabel;
      return {
        ...this.paint.tickLabelIsolation(direction),
        display: this.paint.axisVisible(name),
        type: 'linear',
        ...(name === 'y' ? { position: rtl ? 'right' : 'left' } : {}),
        min: 0,
        max: 1,
        reverse: name === 'x' && rtl,
        title: { display: !!label, text: isolateCanvasLabel(label, direction), color: theme.tick },
        ...(min === max ? { afterBuildTicks: (scale: { ticks: { value: number }[] }) => { scale.ticks = [{ value: 0.5 }]; } } : {}),
        ticks: {
          color: theme.tick,
          font: { size: theme.tickFontSize },
          callback: (value: number) => {
            if (!current() || min === undefined || max === undefined || !Number.isFinite(value) || value < 0 || value > 1) return '';
            const original = spatialOriginal(value, min, max), formatted = this.text.formatValue(original, 'tick', { axis: name });
            return typeof formatted === 'string' ? formatted : this.text.formatSummaryValue(original);
          },
        },
        grid: {
          color: theme.grid,
          display: this.paint.gridAxisVisible(name),
          lineWidth: chartStyle.gridBorderWidth,
        },
        border: { width: chartStyle.gridBorderWidth },
      };
    };
    const generated: RuntimeChartConfiguration = { type, data: { labels: [], datasets }, plugins: [density, ...host.plugins], options: {
      responsive: true, maintainAspectRatio: false, animation: host.withoutAnimation || prefersReducedMotion(host) ? false : undefined,
      locale: model.view.locale(), indexAxis: 'x', parsing, scales: { x: axis('x'), y: axis('y') },
      onResize: (chart: RuntimeChart) => { if (current()) this.layout.updateChartArea(chart); },
      onClick: (event: { native?: Event; x?: number; y?: number }, _hits: unknown, chart: RuntimeChart) => {
        const connection = this.connectionGeneration;
        const stillCurrent = (): boolean => this.connectionGeneration === connection && current();
        if (!stillCurrent() || !view) return;
        let hits: unknown;
        try {
          hits = chart.getElementsAtEventForMode(event.native ?? event as unknown as Event, 'nearest', { intersect: true }, true);
        } catch { return; }
        if (!stillCurrent()) return;
        const admission = admitChartArray(hits);
        if (!admission || !stillCurrent()) return;
        const admitted = chartArrayIsStillAdmitted(admission);
        if (!admitted || !stillCurrent()) return;
        let hit: ChartHit | undefined;
        if (admission.length) {
          const first = chartRecordValue(admission.source, '0');
          if (first === MISSING_OWN_DATA_DESCRIPTOR || first === UNSAFE_OWN_DATA_DESCRIPTOR || !stillCurrent()) return;
          hit = chartCallbackIndexes(first.value);
          if (!hit || !stillCurrent()) return;
        }
        const point = hit && groups[hit.datasetIndex]?.[hit.index];
        if (point && !model.view.hidden()?.includes(hit!.datasetIndex)) { this.#activateSpatialPoint(point); return; }
        if (!chart.chartArea || typeof event.x !== 'number' || typeof event.y !== 'number') return;
        const bin = spatialBinAt(bins, event.x, event.y, (x, y) => toPixel(chart, x, y));
        if (bin) this.#activateSpatialBin(bin);
      },
      plugins: { legend: { display: false }, tooltip: { enabled: !host.withoutTooltip, backgroundColor: theme.tooltipBg,
        titleColor: theme.tooltipText, bodyColor: theme.tooltipText, footerColor: theme.tooltipText,
        callbacks: { title: (contexts: { datasetIndex?: number; dataIndex?: number }[]) => {
          const point = contexts[0] && pointFor(contexts[0]);
          if (!point) return '';
          const metadata: LyraChartFormatterContext = { value: point.y, surface: 'tooltip', datasetIndex: contexts[0]!.datasetIndex, index: point.sourceIndex, label: point.label, seriesLabel: series[contexts[0]!.datasetIndex!]!.label, axis: 'y' };
          return callerFormatterText(host.tooltipTitleFormatter, [metadata]) ?? point.label ?? point.id;
        },
          footer: (contexts: { datasetIndex?: number; dataIndex?: number }[]) => {
            const point = contexts[0] && pointFor(contexts[0]);
            return point ? callerFormatterText(host.tooltipFooterFormatter, [{ value: point.y, surface: 'tooltip', datasetIndex: contexts[0]!.datasetIndex, index: point.sourceIndex, label: point.label, seriesLabel: series[contexts[0]!.datasetIndex!]!.label, axis: 'y' }]) ?? '' : '';
          },
          label: (context: { datasetIndex?: number; dataIndex?: number }) => {
            const point = pointFor(context); if (!point) return '';
            const datasetIndex = context.datasetIndex!;
            const metadata = { datasetIndex, index: point.sourceIndex, label: point.label, seriesLabel: series[datasetIndex]!.label, axis: 'y' as const };
            return callerFormatterText(host.formatter, { value: point.y, surface: 'tooltip', ...metadata }) ?? callerFormatterText(host.valueFormatter, point.y, 'tooltip') ?? this.#spatialPointText(point);
          } } },
        zoom: host.zoomable && this.layout.supportsZoom ? { pan: { enabled: false }, zoom: { wheel: { enabled: true }, drag: { enabled: true }, pinch: { enabled: true }, mode: model.zoomMode,
          onZoomComplete: ({ chart }: { chart: Partial<RuntimeChart> & { scales: Partial<Record<'x' | 'y', { min: number; max: number }>>; isZoomedOrPanned?(): boolean } }) => {
            if (!current() || !view || this.layout.suppressZoomComplete) return;
            if (typeof chart.isZoomedOrPanned === 'function' && (chart !== host.chart || !chart.isZoomedOrPanned())) return;
            const next = { ...view };
            let range: { min: number; max: number } | undefined;
            for (const name of ['x', 'y'] as const) {
              if (!model.zoomMode.includes(name)) continue;
              const lower = name === 'x' ? 'minX' : 'minY', upper = name === 'x' ? 'maxX' : 'maxY';
              if (view[lower] === view[upper]) continue;
              const scale = chart.scales[name];
              if (!scale || !Number.isFinite(scale.min) || !Number.isFinite(scale.max)) return;
              const lo = Math.max(0, scale.min), hi = Math.min(1, scale.max);
              if (lo >= hi) return;
              next[lower] = spatialOriginal(lo, view[lower], view[upper]);
              next[upper] = spatialOriginal(hi, view[lower], view[upper]);
              range ??= { min: next[lower], max: next[upper] };
            }
            if (!range) return;
            host.viewport = Object.freeze(next);
            this.layout.zoomed = true; this.layout.notify({ zoomed: true, range });
          } }, limits: Object.fromEntries((['x', 'y'] as const).filter(name => model.zoomMode.includes(name)).map(name => {
            const min = name === 'x' ? view?.minX : view?.minY, max = name === 'x' ? view?.maxX : view?.maxY;
            if (min === undefined || max === undefined || min === max) return [name, { min: 0, max: 1 }];
            const bounds = model.zoomBounds(name, min, max);
            return [name, { min: spatialCoordinate(bounds.min, min, max), max: spatialCoordinate(bounds.max, min, max) }];
          })) } : undefined,
        datalabels: { display: false },
      },
    } };
    const config = model.view.config();
    if (!config) return generated;
    const merged = deepMerge(generated, config);
    if (generated.options['animation'] === false) merged.options['animation'] = false;
    const mergedPlugins = projectChartPlugins(merged.plugins).filter(plugin => plugin.id !== density.id);
    const requiredPlugins = [...host.plugins.filter(plugin => plugin.id !== density.id), density];
    merged.type = generated.type; merged.data = generated.data;
    merged.plugins = [
      ...mergedPlugins,
      ...requiredPlugins.filter((plugin) => !mergedPlugins.includes(plugin)),
    ];
    merged.options = { ...merged.options, scales: generated.options['scales'], indexAxis: 'x', parsing, onClick: generated.options['onClick'], onResize: generated.options['onResize'],
      plugins: generated.options['plugins'] };
    return merged;
  }
}
