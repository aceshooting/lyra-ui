import { html, nothing, type TemplateResult } from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { renderChartDataTableToggle, renderChartDataTruncation } from '../../../internal/chart-data-table.js';
import { publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { formatPlainList } from '../../../internal/intl-cache.js';
import { finiteRange } from '../../../internal/numbers.js';
import { styleMap } from '../../../internal/style-map.js';
import { isolateHtml, type ChartTextDirection } from './chart-bidi.js';
import {
  chartChromeLegendPlacement,
  type LyraChartChromeLegendPosition,
} from './chart-chrome.js';
import type { LiteChartCanvasGeometry } from './lite-chart-canvas-fast.js';
import { renderCartesianPlot } from './lite-chart-cartesian.js';
import type { LiteChartHost } from './lite-chart-host.js';
import { overridesSharedInputLimit, type LiteChartInputs } from './lite-chart-inputs.js';
import { renderLiteChartLegend } from './lite-chart-legend.js';
import {
  MAX_SCROLL_CONTENT_WIDTH,
  type InteractiveMark,
  type LiteChartModel,
} from './lite-chart-model.js';
import type { LiteChartPlot } from './lite-chart-plot.js';
import type { LiteChartTable } from './lite-chart-table.js';
import type { LiteChartZoom } from './lite-chart-zoom.js';

const EMPTY_MARKS: readonly InteractiveMark[] = Object.freeze([]);

/** The messages that the helpers of this component look up through its `localize`. The closed set keeps
 *  other messages out of the default strings of the component. */
export type LiteChartMessageKey =
  | 'chart'
  | 'chartCategory'
  | 'chartData'
  | 'chartDataSampled'
  | 'chartInputLimit'
  | 'chartLegend'
  | 'chartPlotSampled'
  | 'chartPreparedUnavailable'
  | 'chartSeriesLabel'
  | 'chartTotal'
  | 'chartValuePercentageLabel'
  | 'liteChartInputLimitFirst'
  | 'liteChartInputLimitLast'
  | 'liteChartZoomSampled'
  | 'loading'
  | 'resetZoom';

export function liteChartInputLimitMessage(
  host: LiteChartHost,
  model: LiteChartModel,
  inputs: LiteChartInputs,
  renderMessageLocale: string,
  localize: (key: LiteChartMessageKey) => string,
): string {
  if (model.preparedActive || (!inputs.datasetsTruncated && !inputs.labelsTruncated)) {
    if (model.polar || (model.preparedActive && !model.prepared)) return '';
    const categories = model.type !== 'scatter' && model.prepared?.kind !== 'series';
    const cut = publicCollectionTruncation(host, 'annotations')
      || (categories && (publicCollectionTruncation(host, 'categoryBands') || publicCollectionTruncation(host, 'missingCategories')));
    return cut ? localize('chartInputLimit') : '';
  }
  const newest = inputs.admission.endsWith(':newest');
  if (
    overridesSharedInputLimit(
      host.strings,
      renderMessageLocale,
      newest ? 'liteChartInputLimitLast' : 'liteChartInputLimitFirst',
    )
  ) {
    return localize('chartInputLimit');
  }
  return newest ? localize('liteChartInputLimitLast') : localize('liteChartInputLimitFirst');
}

export function liteChartZoomSamplingHint(
  host: LiteChartHost,
  model: LiteChartModel,
  hasCustomDataTable: boolean,
): boolean {
  return (
    (host.zoomable || host.withOverview) &&
    model.zoomSupported &&
    !hasCustomDataTable &&
    model.generatedDataIsSampled()
  );
}

export function liteChartDataTruncationMessage(
  host: LiteChartHost,
  model: LiteChartModel,
  hasCustomDataTable: boolean,
  localize: (key: LiteChartMessageKey) => string,
): string {
  if (liteChartZoomSamplingHint(host, model, hasCustomDataTable)) {
    return localize('liteChartZoomSampled');
  }
  if (model.generatedDataIsSampled()) {
    return localize(hasCustomDataTable ? 'chartPlotSampled' : 'chartDataSampled');
  }
  return model.generatedDataIsSampled(model.recordSample()) ? localize('chartPlotSampled') : '';
}

type LiteChartTemplateHost = LiteChartHost & {
  readonly label: string | null;
  readonly withLegend: boolean;
  readonly legendPosition: LyraChartChromeLegendPosition;
  readonly dataTableToggle: boolean;
};

export interface LiteChartTemplateContext {
  readonly host: LiteChartTemplateHost;
  readonly model: LiteChartModel;
  readonly plot: LiteChartPlot;
  readonly table: LiteChartTable;
  readonly zoom?: LiteChartZoom;
  readonly direction: ChartTextDirection;
  readonly locale: string;
  readonly hostAccessibleLabel: string | null;
  readonly plotWidth: number;
  readonly plotHeight: number;
  readonly awaitingFitMeasurement: boolean;
  readonly canvasEligible: boolean;
  readonly setCanvasGeometry: (geometry: LiteChartCanvasGeometry | undefined) => void;
  readonly dataTableId: string;
  readonly dataTableVisible: boolean;
  readonly hasCustomDataTable: boolean;
  readonly dataTruncation: string;
  readonly zoomSamplingHint: boolean;
  readonly inputLimit: string;
  readonly description: string;
  readonly plotFailure: string;
  readonly localize: (key: LiteChartMessageKey, values?: Record<string, string>) => string;
  readonly onSvgFocusIn: (event: FocusEvent) => void;
  readonly onSvgPointerMove: (event: PointerEvent) => void;
  readonly onSvgClick: (event: MouseEvent) => void;
  readonly onSvgKeyDown: (event: KeyboardEvent) => void;
  readonly onCanvasPointerLeave: () => void;
  readonly onClearTimeReading: () => void;
  readonly onClearFocusRing: () => void;
  readonly onHideCrosshair: () => void;
  readonly onResetZoom: () => void;
  readonly onToggleDataTable: () => void;
  readonly onDataTableSlotChange: () => void;
  readonly onFocusMark: (ordinal: number) => void;
  readonly onToggleDatasets: (indexes: readonly number[]) => void;
}

export function renderLiteChartTemplate(ctx: LiteChartTemplateContext): TemplateResult {
  const { host, model, zoom, direction } = ctx;
  const recordSample = model.recordSample();
  const h = finiteRange(ctx.plotHeight || 200, 200, 0, MAX_SCROLL_CONTENT_WIDTH);
  const measuredWidth = finiteRange(ctx.plotWidth || 400, 400, 0, MAX_SCROLL_CONTENT_WIDTH);
  const canvasActive = ctx.canvasEligible && !ctx.awaitingFitMeasurement;
  const renderedPlot = model.polar
    ? {
        width: measuredWidth,
        canvasGeometry: undefined,
        content: ctx.awaitingFitMeasurement ? nothing : ctx.plot.renderPolarPlot(measuredWidth, h),
      }
    : model.type === 'scatter'
      ? ctx.plot.renderScatterPlot(measuredWidth, h, ctx.awaitingFitMeasurement, canvasActive)
      : renderCartesianPlot(ctx.plot, measuredWidth, h, ctx.awaitingFitMeasurement, canvasActive);
  ctx.setCanvasGeometry(canvasActive ? renderedPlot.canvasGeometry : undefined);
  const showCanvas =
    ctx.canvasEligible && (ctx.awaitingFitMeasurement || renderedPlot.canvasGeometry !== undefined);
  const seriesList = model.activeStream()?.seriesMetaList() ?? model.datasets;
  const datasetLabels = recordSample.seriesIndexes
    .filter((datasetIndex) => !model.boundOnly(datasetIndex))
    .map((datasetIndex) => normalizeLabel(seriesList[datasetIndex]!.label))
    .filter((label): label is string => label !== undefined);
  const chartLabel =
    ctx.hostAccessibleLabel === ''
      ? ''
      : (normalizeLabel(ctx.hostAccessibleLabel) ??
          (normalizeLabel(host.label) ||
            formatPlainList(ctx.locale, datasetLabels, { type: 'conjunction' }) ||
            ctx.localize('chart')));
  const marksForA11y = showCanvas ? EMPTY_MARKS : model.interactiveMarks();
  const showTableTotals = model.type === 'bar' && host.stacked && host.tableTotals;
  const tableSample = ctx.hasCustomDataTable ? undefined : model.tableSample();
  const zoomEnabled = host.zoomable && model.zoomSupported;
  const resettable = (host.zoomable || host.withOverview) && model.zoomSupported && model.zoomResettable;
  const overview =
    model.polar || !zoom
      ? nothing
      : zoom.renderOverview(model.recordCount(), zoom.bounds.x, zoom.bounds.width);
  const zoomRange = model.zoomWindow();
  const legend = host.withLegend
    ? renderLiteChartLegend(host, model, {
        direction,
        locale: ctx.locale,
        legendDisplay: host.legendDisplay,
        legendText: host.legendText,
        marks: marksForA11y,
        legendIndexes: recordSample.legendIndexes,
        focusMark: ctx.onFocusMark,
        toggleDatasets: ctx.onToggleDatasets,
        localize: ctx.localize,
      })
    : nothing;

  return html`
    <div
      part="base"
      data-legend-position=${legend !== nothing ? chartChromeLegendPlacement(host.legendPosition) : nothing}
      ?data-table-toggle=${host.dataTableToggle}
      ?data-overview=${overview !== nothing}
      ?data-zoom-chrome=${(host.zoomable || host.withOverview) && model.zoomSupported}
      @keydown=${zoom ? zoom.onKeyDown : nothing}
    >
      <svg
        @focusin=${ctx.onSvgFocusIn}
        @pointerdown=${zoomEnabled && zoom ? zoom.onPointerDown : nothing}
        @pointermove=${ctx.onSvgPointerMove}
        @pointerup=${zoomEnabled && zoom ? zoom.onPointerUp : nothing}
        @pointercancel=${zoomEnabled && zoom ? zoom.onPointerCancel : nothing}
        @lostpointercapture=${zoomEnabled && zoom ? zoom.onPointerCancel : nothing}
        @click=${ctx.onSvgClick}
        @dblclick=${zoomEnabled && zoom ? zoom.onDoubleClick : nothing}
        @pointerleave=${showCanvas
          ? ctx.onCanvasPointerLeave
          : ctx.plot.comparisonBounds
            ? ctx.onClearTimeReading
            : nothing}
        @keydown=${ctx.onSvgKeyDown}
        @focusout=${() => {
          ctx.onClearFocusRing();
          if (showCanvas) ctx.onHideCrosshair();
          if (ctx.plot.comparisonBounds) ctx.onClearTimeReading();
        }}
        ?data-zoomable=${zoomEnabled}
        ?data-forced-colors=${model.forcedColors()}
        viewBox="0 0 ${renderedPlot.width} ${h}"
        style=${styleMap(!model.polar && host.layout === 'scroll' ? { 'inline-size': `${renderedPlot.width}px` } : {})}
        role="group"
        aria-label=${chartLabel}
        aria-describedby=${ctx.description ? ctx.plot.descriptionId : nothing}
        tabindex=${!ctx.awaitingFitMeasurement && !showCanvas && marksForA11y.length ? '-1' : '0'}
      >
        ${ctx.plot.renderForcedColorPatterns()}
        ${renderedPlot.content}
      </svg>
      ${showCanvas
        ? html`<canvas part="plot-canvas" aria-hidden="true" @contextrestored=${() => host.requestUpdate()}></canvas><div part="canvas-crosshair" aria-hidden="true" hidden></div>`
        : nothing}
      ${overview}
      ${resettable
        ? html`<button part="reset-zoom-button" type="button" @click=${ctx.onResetZoom}><span>${ctx.localize('resetZoom')}</span></button>`
        : nothing}
      ${ctx.plot.comparisonBounds && !host.withoutTooltip
        ? html`<output part="time-readout" aria-live="off" id=${ctx.plot.comparisonOutputId}></output>`
        : nothing}
      <lr-live-region part="live-region"></lr-live-region>
      ${ctx.description ? html`<p part="description" id=${ctx.plot.descriptionId} class="sr-only">${ctx.description}</p>` : nothing}
      ${model.pending ? html`<p part="description">${ctx.localize('loading')}</p>` : nothing}
      ${model.failed ? html`<p part="description error">${ctx.localize('chartPreparedUnavailable')}</p>` : nothing}
      ${ctx.plotFailure ? html`<p part="description error">${ctx.plotFailure}</p>` : nothing}
      ${ctx.inputLimit || ctx.dataTruncation
        ? html`<div class="notices">
            ${ctx.inputLimit ? html`<p part="limit">${ctx.inputLimit}</p>` : nothing}
            ${renderChartDataTruncation(ctx.dataTruncation, ctx.zoomSamplingHint)}
          </div>`
        : nothing}
      ${renderChartDataTableToggle(
        host.dataTableToggle,
        ctx.dataTableVisible,
        ctx.dataTableId,
        host.dataTableToggle ? ctx.localize('chartData') : '',
        ctx.onToggleDataTable,
      )}
      <div
        id=${ctx.dataTableId}
        part="data-table"
        ?data-visually-hidden=${!ctx.dataTableVisible}
      >
        <slot name="data-table" @slotchange=${ctx.onDataTableSlotChange}></slot>
        ${zoomRange && !ctx.hasCustomDataTable && zoom
          ? html`<p part="zoom-range" class=${ctx.dataTableVisible ? nothing : 'sr-only'}
              >${zoom.rangeText(zoomRange.start, zoomRange.end)}</p>`
          : nothing}
        ${ctx.hasCustomDataTable
          ? nothing
          : model.prepared?.kind !== 'series' &&
              model.type !== 'scatter' &&
              (model.polar ||
                tableSample!.missing.size > 0 ||
                seriesList.length > 1 ||
                seriesList.some((series) => model.displaysGaps(series)))
            ? html`<table part="table" class=${ctx.dataTableVisible ? nothing : 'sr-only'}>
                <caption>${ctx.localize('chartData')}</caption>
                <thead>
                  <tr>
                    <th scope="col">${ctx.localize('chartCategory')}</th>
                    ${tableSample!.seriesIndexes.map((datasetIndex) => {
                      const series = seriesList[datasetIndex]!;
                      return html`<th scope="col">${isolateHtml(
                        normalizeLabel(series.label) ?? ctx.localize('chartSeriesLabel'),
                        direction,
                      )}</th>`;
                    })}
                    ${showTableTotals ? html`<th scope="col">${ctx.localize('chartTotal')}</th>` : nothing}
                  </tr>
                </thead>
                <tbody>
                  ${ctx.table.renderDataTableRows()}
                </tbody>
              </table>`
            : html`<ul
                part="data-list"
                class=${ctx.dataTableVisible ? nothing : 'sr-only'}
                aria-label=${ctx.localize('chartData')}
              >
                ${ctx.table.renderDataList()}
              </ul>`}
      </div>
      ${legend}
    </div>
  `;
}
