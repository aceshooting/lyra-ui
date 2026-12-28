import { css } from 'lit';
import {
  chartDataTableBaseStyles,
  chartDataTableToggleStyles,
  chartResetZoomButtonStyles,
} from '../../../internal/chart-data-table-toggle.styles.js';
import {
  activeFill,
  focusRing,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { composeStyleGroup, inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';
import { forcedColorLegendSwatchStyles } from './chart-forced-colors.js';
import { chartLegendButtonStyles, chartLegendPositionStyles, chartNoticeText } from './chart-surface.styles.js';

export const styles = composeStyleGroup(
  chartLegendButtonStyles,
  forcedColorLegendSwatchStyles,
  chartDataTableBaseStyles,
  chartDataTableToggleStyles,
  chartResetZoomButtonStyles,
  css`
    :host {
      display: block;
      position: relative;
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: var(--_lr-chart-resolved-height);
      block-size: var(--_lr-fill-block-size, auto);
      ${inlineSizeContainer}
      --_lr-chart-grid-color: var(--lr-color-border-subtle);
      --_lr-chart-tick-color: var(--lr-color-text-quiet);
      --_lr-chart-tick-font-size: var(--lr-font-size-2xs);
      --_lr-chart-legend-color: var(--lr-color-text);
      --_lr-chart-tooltip-bg: var(--lr-color-surface);
      --_lr-chart-tooltip-color: var(--lr-color-text);
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~='base'],
    [part='plot-canvas'],
    [part='loading'] {
      --_lr-chart-resolved-height: var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px)));
    }
    [part='loading'] {
      inline-size: 100%;
      block-size: var(--_lr-chart-resolved-height);
    }
    [part='base'] {
      --_lr-lite-chart-overview-space: calc(0px);
      --_lr-lite-chart-reset-space: calc(0px);
      position: relative;
      inline-size: 100%;
      block-size: 100%;
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: var(--_lr-fill-track, auto);
      grid-template-areas:
        'plot'
        'notice'
        'legend'
        'table';
    }
    :host([layout='scroll']) [part='base'] {
      overflow-x: auto;
      overflow-y: hidden;
    }
    svg,
    [part='plot-canvas'] {
      grid-area: plot;
      display: block;
      inline-size: 100%;
      block-size: var(--_lr-fill-stretch, var(--_lr-chart-resolved-height));
      min-block-size: var(--lr-icon-button-size);
    }
    svg {
      overflow: hidden;
    }
    [part='plot-canvas'] {
      pointer-events: none;
    }
    [part='canvas-crosshair'] {
      grid-area: plot;
      align-self: start;
      justify-self: left;
      inline-size: var(--lr-border-width-thin);
      margin-block-start: var(--_lr-lite-chart-reset-space);
      background: var(--lr-color-text);
      pointer-events: none;
      will-change: transform;
    }
    [part='category-band'] {
      pointer-events: none;
    }
    [part='category-band-fill'] {
      pointer-events: all;
    }
    [part='category-band-edge'] {
      fill: none;
      stroke: var(--lr-chart-category-band-edge-color, var(--lr-color-text-quiet));
      stroke-width: var(--lr-border-width-thin);
    }
    [part='category-band-label'] {
      font-size: var(--lr-chart-tick-font-size, var(--_lr-chart-tick-font-size));
      font-family: var(--lr-font);
    }
    [part='grid-line'] {
      stroke: var(--lr-chart-grid-color, var(--_lr-chart-grid-color));
      stroke-width: var(--lr-border-width-thin);
    }
    [part='annotation'] {
      pointer-events: none;
    }
    [part='annotation'] line {
      stroke: var(--_lr-lite-chart-annotation-ink);
      stroke-width: var(--lr-border-width-medium);
    }
    [part='annotation'] rect {
      fill: color-mix(in srgb, var(--_lr-lite-chart-annotation-ink) 18%, transparent);
    }
    [part='annotation'] text {
      font-size: var(--lr-font-size-xs);
    }
    [part='category-band-label'],
    [part='annotation'] text {
      fill: var(--lr-color-text);
      stroke: var(--lr-color-surface);
      stroke-width: var(--lr-border-width-medium);
      stroke-linejoin: round;
      paint-order: stroke fill;
      unicode-bidi: plaintext;
    }
    :where(svg[data-forced-colors]) :is([part='category-band-label'], [part='annotation'] text) {
      fill: CanvasText;
      stroke: Canvas;
      forced-color-adjust: none;
    }
    [part='axis-label'] {
      fill: var(--lr-chart-tick-color, var(--_lr-chart-tick-color));
      font-size: var(--lr-chart-tick-font-size, var(--_lr-chart-tick-font-size));
      font-family: var(--lr-font);
    }
    [part='axis-title'] {
      fill: var(--lr-chart-tick-color, var(--_lr-chart-tick-color));
      font-size: var(--lr-font-size-xs);
      font-weight: var(--lr-font-weight-semibold);
      font-family: var(--lr-font);
    }
    [part='axis-label'],
    [part='axis-title'] {
      unicode-bidi: plaintext;
    }
    [part='bar'],
    [part='slice'],
    [part='point'] {
      cursor: pointer;
    }
    :where([part='bar']) {
      stroke: var(--lr-lite-chart-bar-stroke, none);
      stroke-width: var(--lr-lite-chart-bar-stroke-width, 0);
    }
    [data-mark-hit-target] {
      cursor: pointer;
      fill: transparent;
      pointer-events: all;
    }
    :where(svg:not([data-forced-colors])) :where([part='bar'], [part='point'], [part='slice']):hover,
    :where(svg:not([data-forced-colors])) :where(.mark-hit-group):hover :is([part='bar'], [part='point']) {
      fill: ${hoverFill('currentColor')};
    }
    :where(svg:not([data-forced-colors])) :where([part='bar'], [part='point'], [part='slice']):active,
    :where(svg:not([data-forced-colors])) :where(.mark-hit-group):active :is([part='bar'], [part='point']) {
      fill: ${activeFill('currentColor')};
    }
    :where(svg[data-forced-colors]) :where([part='bar'], [part='point'], [part='slice']):hover,
    :where(svg[data-forced-colors]) :where(.mark-hit-group):hover :is([part='bar'], [part='point']) {
      stroke: Highlight;
      stroke-width: var(--lr-border-width-medium);
    }
    :where(svg[data-forced-colors]) :where([part='bar'], [part='point'], [part='slice']):active,
    :where(svg[data-forced-colors]) :where(.mark-hit-group):active :is([part='bar'], [part='point']) {
      stroke: ButtonText;
      stroke-width: var(--lr-border-width-thick, var(--lr-border-width-medium));
    }
    [part='point'] {
      r: var(--_lr-lite-chart-point-r, var(--lr-lite-chart-point-radius, var(--lr-size-4px)));
    }
    :where(.mark-hit-group:hover) [part='point'],
    [part='point']:where(:focus, [data-selected]) {
      r: var(
        --lr-lite-chart-point-active-radius,
        var(--_lr-lite-chart-point-r, var(--lr-lite-chart-point-radius, var(--lr-size-4px)))
      );
    }
    :is([part='slice'], [part='bar'], [part='point'])[data-selected] {
      stroke: var(--lr-lite-chart-selected-outline-color, var(--lr-color-brand));
      stroke-width: var(--lr-lite-chart-selected-outline-width, var(--lr-border-width-medium));
    }
    :is([part='slice'], [part='bar'], [part='point']):focus-visible {
      ${focusRing}
    }
    :where([part='category-target']:focus-visible) [data-mark-hit-target],
    :where(.mark-hit-group[data-focus-visible]) [data-mark-hit-target] {
      stroke: var(--lr-focus-ring-color);
      stroke-width: var(--lr-focus-ring-width);
    }
    /* no-pressed-state: this marker describes a missing category and has no activation action. */
    [part='category-gap']:hover,
    [part='category-gap']:focus-visible {
      stroke: var(--lr-focus-ring-color);
      stroke-width: var(--lr-focus-ring-width);
    }
    [part='category-gap'],
    [part='gap-mark'] {
      fill: var(--lr-lite-chart-gap-color, var(--lr-color-neutral-fill-quiet));
    }
    :where(svg[data-forced-colors]) :is([part='category-gap'], [part='gap-mark']) {
      fill: none;
      stroke: GrayText;
      stroke-dasharray: 2 2;
      pointer-events: all;
    }
    [part='line'] {
      fill: none;
      stroke-width: var(--lr-border-width-medium);
    }
    [part='bar'],
    [part='line'],
    [part='slice'],
    [part='point'],
    pattern {
      forced-color-adjust: none;
    }
    foreignObject {
      pointer-events: none;
    }
    [part='center'] {
      display: grid;
      align-content: center;
      justify-items: center;
      block-size: 100%;
      text-align: center;
      overflow: hidden;
      overflow-wrap: anywhere;
    }
    [part='legend'] {
      grid-area: legend;
      display: flex;
      flex-wrap: wrap;
      gap: var(--lr-chart-legend-gap, var(--lr-space-s));
      justify-content: var(--lr-chart-legend-justify, center);
      flex: 0 0 auto;
      margin-block-start: var(--lr-chart-legend-margin-block-start, 0);
      padding-block: var(--lr-chart-legend-padding, var(--lr-space-xs));
    }
    [part~='legend-item'] {
      font-size: var(--lr-chart-legend-font-size, var(--lr-font-size-xs));
    }
    [part='legend-swatch'] {
      inline-size: var(--lr-chart-legend-swatch-size, var(--lr-size-0-7em));
      block-size: var(--lr-chart-legend-swatch-size, var(--lr-size-0-7em));
      border-radius: var(--lr-chart-legend-swatch-radius, var(--lr-radius-xs));
      flex: 0 0 auto;
    }
    [part='legend-swatch']:where([data-encoding='band']) {
      background-color: color-mix(
        in srgb,
        var(--_lr-chart-swatch-color)
          calc(var(--_lr-chart-swatch-opacity, var(--lr-chart-band-opacity, 0.2)) * 100%),
        transparent
      );
      box-shadow: inset 0 0 0 var(--lr-border-width-thin) var(--_lr-chart-swatch-color);
    }
    [part='legend-swatch']:where([data-dash]) {
      inline-size: var(--lr-chart-legend-swatch-dash-width, var(--lr-space-m));
      block-size: var(--lr-border-width-medium);
      border-radius: 0;
      background: repeating-linear-gradient(
        to right,
        var(--_lr-chart-swatch-color) 0 var(--lr-size-4px),
        transparent var(--lr-size-4px) var(--lr-size-0-375rem)
      );
    }
    span[part='legend-item'] {
      cursor: default;
      pointer-events: none;
    }
    @media (forced-colors: active) {
      [part='legend-swatch']:where([data-encoding='band']) {
        forced-color-adjust: none;
        box-shadow: inset 0 0 0 var(--lr-border-width-thin) CanvasText;
      }
      [part='legend-swatch']:where([data-dash]) {
        forced-color-adjust: none;
      }
    }
    [part='legend-text'] {
      margin-inline-start: var(--lr-space-2xs);
      color: var(--lr-chart-tick-color, var(--_lr-chart-tick-color));
    }
    .notices {
      grid-area: notice;
    }
    /* Empty grid tracks keep a row gap, so spacing lives on the parts that render instead. */
    .notices,
    [part='data-table-toggle'],
    [part='data-table']:not([data-visually-hidden]) {
      margin-block-start: var(--lr-space-xs);
    }
    [part='limit'],
    [part='data-truncation'] {
      ${chartNoticeText}
    }
    [part='time-readout'] {
      grid-column: 1 / -1;
      min-inline-size: 0;
      max-inline-size: 100%;
      overflow-wrap: anywhere;
      font-size: var(--lr-font-size-xs);
      color: var(--lr-color-text-quiet);
    }
    /* The zoom hint of a sampled resting window is guidance, not a warning. */
    [part='data-truncation']:where([data-hint]) {
      color: var(--lr-color-text-quiet);
    }
    [part='base']:where([data-table-toggle]) {
      grid-template-areas:
        'plot'
        'notice'
        'legend'
        'table-toggle'
        'table';
    }
    [part='data-table-toggle'] {
      --_lr-chart-toggle-border-color: var(--lr-lite-chart-data-table-toggle-border-color);
      --_lr-chart-toggle-bg: var(--lr-lite-chart-data-table-toggle-bg);
      --_lr-chart-toggle-color: var(--lr-lite-chart-data-table-toggle-color);
      --_lr-chart-toggle-inline-size: var(--lr-lite-chart-data-table-toggle-inline-size);
      --_lr-chart-toggle-justify: var(--lr-lite-chart-data-table-toggle-justify);
      --_lr-chart-toggle-hover-bg: var(--lr-lite-chart-data-table-toggle-hover-bg);
      --_lr-chart-toggle-active-bg: var(--lr-lite-chart-data-table-toggle-active-bg);
    }
    /* Zoom: horizontal touch drags select a range while vertical drags keep scrolling the page. */
    svg[data-zoomable] {
      touch-action: pan-y;
      user-select: none;
      -webkit-user-select: none;
    }
    /* The selection band follows the pointer or keys directly, so it never animates. */
    [part='zoom-selection'] {
      fill: var(
        --lr-lite-chart-zoom-selection-fill,
        color-mix(in srgb, var(--lr-color-brand) 18%, transparent)
      );
      stroke: var(--lr-lite-chart-zoom-selection-border-color, var(--lr-color-brand));
      stroke-width: var(--lr-border-width-thin);
      pointer-events: none;
      transition: none;
    }
    :where(svg[data-forced-colors]) [part='zoom-selection'] {
      fill: Highlight;
      fill-opacity: 0.25;
      stroke: Highlight;
      stroke-width: var(--lr-border-width-medium);
      forced-color-adjust: none;
    }
    /* The reset control sits in a row the plot reserves above itself, at the plot's inline end. */
    [part='reset-zoom-button'] {
      grid-area: plot;
      align-self: start;
      justify-self: end;
      position: relative;
      block-size: var(--lr-icon-button-size);
      max-inline-size: 100%;
      white-space: nowrap;
    }
    [part='reset-zoom-button'] > span {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    [part='base'][data-overview] {
      --_lr-lite-chart-overview-space: calc(var(--lr-icon-button-size) + var(--lr-space-xs));
    }
    [part='base'][data-zoom-chrome] {
      --_lr-lite-chart-reset-space: calc(var(--lr-icon-button-size) + var(--lr-space-xs));
    }
    [part='base']:is([data-overview], [data-zoom-chrome]) > :is(svg, [part='plot-canvas']) {
      margin-block: var(--_lr-lite-chart-reset-space) var(--_lr-lite-chart-overview-space);
      block-size: calc(
        var(
            --_lr-fill-stretch,
            calc(
              var(--_lr-chart-resolved-height) + var(--_lr-lite-chart-overview-space) +
                var(--_lr-lite-chart-reset-space)
            )
          ) - var(--_lr-lite-chart-overview-space) - var(--_lr-lite-chart-reset-space)
      );
    }
    [part='overview'] {
      grid-area: plot;
      align-self: end;
      justify-self: left;
      position: relative;
      block-size: var(--lr-icon-button-size);
      max-inline-size: 100%;
      border: var(--lr-border-width-thin) solid var(--lr-color-border);
      border-radius: var(--lr-radius-xs);
      background: var(--lr-color-surface);
      touch-action: pan-y;
      user-select: none;
      -webkit-user-select: none;
      cursor: pointer;
      ${interactiveTransition}
    }
    :where([part='overview']:not([data-forced-colors])):hover {
      border-color: var(--lr-color-border-strong);
    }
    :where([part='overview']:not([data-forced-colors])):active {
      border-color: var(--lr-color-text-quiet);
    }
    [part='overview-track'] {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      min-block-size: 0;
      pointer-events: none;
    }
    [part='overview-line'] {
      fill: none;
      stroke: var(--lr-lite-chart-overview-line-color, var(--lr-color-text-quiet));
      stroke-width: var(--lr-border-width-thin);
      vector-effect: non-scaling-stroke;
    }
    [part='overview-window'] {
      --_lr-lite-chart-overview-window-fill: var(
        --lr-lite-chart-overview-window-fill,
        color-mix(in srgb, var(--lr-color-brand) 18%, transparent)
      );
      position: absolute;
      inset-block: 0;
      border: var(--lr-border-width-medium) solid
        var(--lr-lite-chart-overview-window-border-color, var(--lr-color-brand));
      background: var(--_lr-lite-chart-overview-window-fill);
      cursor: grab;
      /* no-transition-needed: the press must land in the same frame as the drag it starts */
      transition: none;
    }
    :where([part='overview']:not([data-forced-colors])) [part='overview-window']:hover {
      background: ${hoverFill('var(--_lr-lite-chart-overview-window-fill)')};
    }
    :where([part='overview']:not([data-forced-colors])) [part='overview-window']:active {
      background: ${activeFill('var(--_lr-lite-chart-overview-window-fill)')};
      cursor: grabbing;
    }
    [part~='overview-handle'] {
      --_lr-lite-chart-overview-handle-bg: var(
        --lr-lite-chart-overview-window-border-color,
        var(--lr-color-brand)
      );
      position: absolute;
      inset-block-start: 50%;
      translate: -50% -50%;
      z-index: var(--lr-layer-content);
      ${iconHitTarget}
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: ew-resize;
      /* no-transition-needed: the press must land in the same frame as the drag it starts */
      transition: none;
    }
    [part~='overview-handle']::before {
      content: '';
      inline-size: var(--lr-size-0-5rem);
      block-size: var(--lr-size-1-5rem);
      border: var(--lr-border-width-thin) solid var(--lr-color-surface);
      border-radius: var(--lr-radius-pill);
      background: var(--_lr-lite-chart-overview-handle-bg);
    }
    :where([part='overview']:not([data-forced-colors])) [part~='overview-handle']:hover::before {
      background: ${hoverFill('var(--_lr-lite-chart-overview-handle-bg)')};
    }
    :where([part='overview']:not([data-forced-colors])) [part~='overview-handle']:active::before {
      background: ${activeFill('var(--_lr-lite-chart-overview-handle-bg)')};
    }
    [part='overview-window']:focus-visible,
    [part~='overview-handle']:focus-visible {
      ${focusRing}
    }
    :where([part='overview'][data-forced-colors]) {
      border-color: CanvasText;
      background: Canvas;
      forced-color-adjust: none;
    }
    :where([part='overview'][data-forced-colors]):hover {
      border-color: Highlight;
    }
    :where([part='overview'][data-forced-colors]):active {
      border-color: ButtonText;
    }
    :where([part='overview'][data-forced-colors]) [part='overview-line'] {
      stroke: CanvasText;
    }
    :where([part='overview'][data-forced-colors]) [part='overview-window'] {
      border-color: Highlight;
      background: transparent;
    }
    :where([part='overview'][data-forced-colors]) [part='overview-window']:hover {
      border-color: ButtonText;
    }
    :where([part='overview'][data-forced-colors]) [part='overview-window']:active {
      border-color: CanvasText;
      cursor: grabbing;
    }
    :where([part='overview'][data-forced-colors]) [part~='overview-handle']::before {
      border-color: Canvas;
      background: Highlight;
    }
    :where([part='overview'][data-forced-colors]) [part~='overview-handle']:hover::before {
      background: ButtonText;
    }
    :where([part='overview'][data-forced-colors]) [part~='overview-handle']:active::before {
      background: CanvasText;
    }
    [part='zoom-range'] {
      margin: 0;
      padding-block: var(--lr-space-2xs);
      font-size: var(--lr-font-size-sm);
      color: var(--lr-color-text-quiet);
    }
  `,
  chartLegendPositionStyles('notice', false),
  chartLegendPositionStyles('notice', true)
);
