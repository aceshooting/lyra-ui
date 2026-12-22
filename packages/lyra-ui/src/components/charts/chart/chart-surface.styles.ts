import { visuallyHidden } from '../../../internal/a11y.js';
import { activeFill, focusRing, focusRingOffset, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { css, unsafeCSS, type CSSResult } from 'lit';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorLegendSwatchStyles } from './chart-forced-colors.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const chartDataTableStyles = css`
  [part='data-table'] {
    grid-area: table;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-x: auto;
    overflow-y: hidden;
    overflow-inline: auto;
    overflow-block: hidden;
  }
  [part='data-table'][data-visually-hidden] {
    ${visuallyHidden}
  }
  [part='data-table'] table {
    border-collapse: collapse;
    inline-size: 100%;
    overflow-wrap: break-word;
    word-break: normal;
  }
  [part='data-table'] caption {
    padding-block-end: var(--lr-space-2xs);
    text-align: start;
  }
  [part='data-table'] :is(th, td) {
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    text-align: start;
  }
  [part='data-table'] thead th {
    white-space: nowrap;
  }
  [part='data-table-toggle'] {
    grid-area: table-toggle;
    align-self: flex-start;
    font: inherit;
    font-size: var(--lr-font-size-xs);
    ${iconHitTarget}
    padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
    border: var(--lr-border-width-thin) solid var(--_lr-chart-toggle-border-color, var(--lr-chart-data-table-toggle-border-color, var(--lr-color-border)));
    border-radius: var(--lr-radius);
    background: var(--_lr-chart-toggle-bg, var(--lr-chart-data-table-toggle-bg, var(--lr-color-surface)));
    color: var(--_lr-chart-toggle-color, var(--lr-chart-data-table-toggle-color, var(--lr-color-text)));
    inline-size: var(--_lr-chart-toggle-inline-size, var(--lr-chart-data-table-toggle-inline-size, auto));
    justify-self: var(--_lr-chart-toggle-justify, var(--lr-chart-data-table-toggle-justify, auto));
    max-inline-size: 100%;
    white-space: normal;
    overflow-wrap: break-word;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part='data-table-toggle']:hover {
    background: ${hoverFill('var(--_lr-chart-toggle-bg, var(--lr-chart-data-table-toggle-bg, var(--lr-color-surface)))')};
  }
  [part='data-table-toggle']:active {
    background: ${activeFill('var(--_lr-chart-toggle-bg, var(--lr-chart-data-table-toggle-bg, var(--lr-color-surface)))')};
  }
  [part='data-table-toggle']:focus-visible {
    ${focusRing}
  }
  ${forcedColorsInteractiveOutline("[part='data-table-toggle']")}
`;

export const chartLegendButtonStyles = css`
  [part~='legend-item'] {
    display: inline-flex;
    align-items: center;
    /* Both axes: a short series name leaves the swatch+label pair narrower than the min-inline-size
       hit-area floor below, and the default justify-content (normal => flex-start) dumped that
       slack on the trailing side. A long name is safe -- overflow-wrap below wraps it, leaving no
       slack and making this a no-op. */
    justify-content: center;
    ${iconHitTarget}
    min-block-size: var(--lr-chart-legend-item-min-height, var(--lr-icon-button-size));
    max-inline-size: 100%;
    border: 0;
    border-radius: var(--lr-radius);
    padding: var(--lr-chart-legend-item-padding, var(--lr-space-2xs));
    gap: var(--lr-space-2xs);
    /* no-transition-needed: theme changes must switch legend text and surface colors together to preserve contrast. */
    background: transparent;
    color: var(--lr-chart-legend-color, var(--_lr-chart-legend-color));
    font: inherit;
    line-height: var(--lr-chart-legend-item-line-height, inherit);
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  [part~='legend-item']:where(:hover) {
    background: var(--lr-chart-legend-item-hover-bg, var(--lr-color-brand-quiet));
  }
  /* Pressed: the quiet brand tint pushed further toward the text colour, so the mousedown that
     toggles the series reads as distinct from merely pointing at it. */
  [part~='legend-item']:where(:active) {
    background: var(
      --lr-chart-legend-item-active-bg,
      ${activeFill('var(--lr-chart-legend-item-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part~='legend-item']:where(:focus-visible) {
    ${focusRing}
  }
  [part~='legend-item']:where([part~='legend-item-hidden']) {
    text-decoration-line: line-through;
    text-decoration-thickness: var(--lr-border-width-medium);
  }
  ${forcedColorsInteractiveOutline("[part~='legend-item']")}
`;

export const chartSurfaceStyles = css`
  [part='legend'] {
    grid-area: legend;
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-chart-legend-gap, var(--lr-space-xs));
    justify-content: var(--lr-chart-legend-justify, normal);
    min-inline-size: 0;
    max-inline-size: 100%;
    margin-block-start: var(--lr-chart-legend-margin-block-start, 0);
    padding-block: var(--lr-chart-legend-padding, var(--lr-space-xs));
    font-size: var(--lr-chart-legend-font-size, inherit);
  }
  ${chartLegendButtonStyles}
  [part='legend-swatch'] {
    inline-size: var(--lr-chart-legend-swatch-size, var(--lr-space-s));
    block-size: var(--lr-chart-legend-swatch-size, var(--lr-space-s));
    flex: 0 0 auto;
    border-radius: var(--lr-chart-legend-swatch-radius, var(--lr-radius-xs));
  }
  /* A range band reads as a translucent fill inside a solid edge, like the band it names. */
  [part='legend-swatch']:where([data-band]) {
    background-color: color-mix(
      in srgb,
      var(--_lr-chart-swatch-color) calc(var(--_lr-chart-swatch-opacity, var(--lr-chart-band-opacity, 0.2)) * 100%),
      transparent
    );
    box-shadow: inset 0 0 0 var(--lr-border-width-thin) var(--_lr-chart-swatch-color);
  }
  ${forcedColorLegendSwatchStyles}

  :host {
    display: block;
    position: relative;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px)));
    block-size: var(--_lr-fill-block-size, auto);
    ${inlineSizeContainer}

    --_lr-chart-grid-color: var(--lr-color-border-subtle);
    --_lr-chart-tick-color: var(--lr-color-text-quiet);

    --_lr-chart-tick-font-size: var(--lr-font-size-xs);
    --_lr-chart-legend-color: var(--lr-color-text);
    --_lr-chart-tooltip-bg: var(--lr-color-surface);
    --_lr-chart-tooltip-color: var(--lr-color-text);
  }
  [part='plot'] {
    grid-area: plot;
    position: relative;
    inline-size: 100%;
    block-size: var(--_lr-fill-stretch, var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px))));
    min-inline-size: 0;
  }
  ${chartDataTableStyles}
  lr-skeleton {
    --lr-skeleton-w: 100%;
    --lr-skeleton-h: var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px)));
  }
  canvas {
    inline-size: 100% !important;
    block-size: 100% !important;
  }
  [part='canvas'] {
    ${iconHitTarget}
    transition: outline-color var(--lr-transition-fast);
  }
  [part='canvas']:where(:not([data-non-interactive])):hover {
    outline: var(--lr-chart-canvas-hover-outline-width, var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))) solid
      var(
        --lr-chart-canvas-hover-outline-color,
        var(--lr-theme-scroll-region-hover-outline-color, var(--lr-chart-grid-color, var(--lr-color-border)))
      );
    ${focusRingOffset}
  }
  [part='canvas']:where(:not([data-non-interactive])):active {
    outline-color: ${activeFill('var(--lr-chart-canvas-hover-outline-color, var(--lr-theme-scroll-region-hover-outline-color, var(--lr-chart-grid-color, var(--lr-color-border))))')};
  }
  [part='canvas']:focus-visible {
    ${focusRing}
  }
  [part='error'] {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
`;

/** Shared warning/truncation notice typography inside grid-based chart surfaces. */
export const chartNoticeText = css`
  margin: 0;
  padding: var(--lr-space-xs);
  color: var(--lr-color-warning);
  font-size: var(--lr-font-size-sm);
  overflow-wrap: anywhere;
`;

/** Shared `[part='base']` grid layout for grid-based chart surfaces; `noticeArea` names the notice row. */
export function chartBaseGrid(noticeArea: 'notice' | 'warning'): CSSResult {
  const area = unsafeCSS(noticeArea);
  return css`
    position: relative;
    inline-size: 100%;
    min-inline-size: 0;
    block-size: 100%;
    box-sizing: border-box;
    display: grid;
    grid-template-areas:
      'plot'
      'legend'
      '${area}'
      'table-toggle'
      'table';
    grid-template-columns: minmax(0, 1fr);
  `;
}

/** Legend-position grid areas shared by the grid-based chart surfaces; `noticeArea` names the notice row. */
export function chartLegendPositionStyles(noticeArea: 'notice' | 'warning', compactToggle?: boolean): CSSResult {
  const area = unsafeCSS(noticeArea);
  const toggle = unsafeCSS(compactToggle === undefined ? '' : compactToggle ? '[data-table-toggle]' : ':not([data-table-toggle])');
  const row = unsafeCSS(compactToggle === false ? '' : "'table-toggle'");
  const doubleRow = unsafeCSS(compactToggle === false ? '' : "'table-toggle table-toggle'");
  const compactRows = unsafeCSS(compactToggle === undefined ? `'legend' '${noticeArea}'` : `'${noticeArea}' 'legend'`);
  return css`
  [part='base']:where(${toggle}[data-legend-position='top']) {
    grid-template-rows: auto var(--_lr-fill-track, auto);
    grid-template-areas:
      'legend'
      'plot'
      '${area}'
      ${row}
      'table';
  }
  /* Column 1 vs column 2, not physical left vs right: a grid numbers columns along the inline axis,
     so this pair mirrors itself under dir=rtl. The host resolves every legend-position value
     (logical alias, physical edge, or auto) into the column that lands on the intended physical
     edge after that mirror -- see legendGridPlacement(). */
  [part='base']:where(${toggle}[data-legend-position='inline-start']) {
    grid-template-areas:
      'legend plot'
      '${area} ${area}'
      ${doubleRow}
      'table table';
    grid-template-columns:
      minmax(0, min(33cqi, var(--lr-chart-legend-side-max, var(--lr-size-15rem))))
      minmax(0, 1fr);
  }
  [part='base']:where(${toggle}[data-legend-position='inline-end']) {
    grid-template-areas:
      'plot legend'
      '${area} ${area}'
      ${doubleRow}
      'table table';
    grid-template-columns:
      minmax(0, 1fr)
      minmax(0, min(33cqi, var(--lr-chart-legend-side-max, var(--lr-size-15rem))));
  }
  @container ${mediumContainerQuery} {
    [part='base']:where(${toggle}[data-legend-position='inline-start']),
    [part='base']:where(${toggle}[data-legend-position='inline-end']) {
      grid-template-areas:
        'plot'
        ${compactRows}
        ${row}
        'table';
      grid-template-columns: minmax(0, 1fr);
    }
  }
`;
}
