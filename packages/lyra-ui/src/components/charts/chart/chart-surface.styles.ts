import { css, unsafeCSS, type CSSResult, type CSSResultGroup } from 'lit';
import {
  chartDataTableBaseStyles,
  chartDataTableToggleStyles,
} from '../../../internal/chart-data-table-toggle.styles.js';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { errorStateStyles } from '../../../internal/data-state-renderer.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import {
  activeFill,
  focusRing,
  focusRingOffset,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';
import { composeStyleGroup, inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';
import { forcedColorLegendSwatchStyles } from './chart-forced-colors.js';

export const chartDataTableStyles: CSSResultGroup = [
  chartDataTableBaseStyles,
  chartDataTableToggleStyles,
];

export const chartLegendButtonStyles = css`
  [part~='legend-item'] {
    display: inline-flex;
    align-items: center;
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

export const chartSurfaceStyles = composeStyleGroup(
  chartLegendButtonStyles,
  forcedColorLegendSwatchStyles,
  chartDataTableBaseStyles,
  chartDataTableToggleStyles,
  errorStateStyles,
  css`
    :host {
      display: block;
      position: relative;
      inline-size: 100%;
      min-inline-size: 0;
      --_lr-chart-resolved-height: var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px)));
      min-block-size: var(--_lr-chart-resolved-height);
      block-size: var(--_lr-fill-block-size, auto);
      ${inlineSizeContainer}

      --_lr-chart-grid-color: var(--lr-color-border-subtle);
      --_lr-chart-tick-color: var(--lr-color-text-quiet);
      --_lr-chart-tick-font-size: var(--lr-font-size-xs);
      --_lr-chart-legend-color: var(--lr-color-text);
      --_lr-chart-tooltip-bg: var(--lr-color-surface);
      --_lr-chart-tooltip-color: var(--lr-color-text);
    }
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
        var(--_lr-chart-swatch-color)
          calc(var(--_lr-chart-swatch-opacity, var(--lr-chart-band-opacity, 0.2)) * 100%),
        transparent
      );
      box-shadow: inset 0 0 0 var(--lr-border-width-thin) var(--_lr-chart-swatch-color);
    }
    [part='plot'] {
      grid-area: plot;
      position: relative;
      inline-size: 100%;
      block-size: var(--_lr-fill-stretch, var(--_lr-chart-resolved-height));
      min-inline-size: 0;
    }
    lr-skeleton {
      --lr-skeleton-w: 100%;
      --lr-skeleton-h: var(--_lr-chart-resolved-height);
    }
    canvas {
      inline-size: 100% !important;
      block-size: 100% !important;
    }
    [part='canvas'] {
      ${iconHitTarget}
      transition: var(--_lr-motion-animation, outline-color var(--lr-transition-fast));
    }
    [part='canvas']:where(:not([data-non-interactive])):hover {
      outline: var(
          --lr-chart-canvas-hover-outline-width,
          var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))
        )
        solid
        var(
          --lr-chart-canvas-hover-outline-color,
          var(
            --lr-theme-scroll-region-hover-outline-color,
            var(--lr-chart-grid-color, var(--lr-color-border))
          )
        );
      ${focusRingOffset}
    }
    [part='canvas']:where(:not([data-non-interactive])):active {
      outline-color: ${activeFill(
        'var(--lr-chart-canvas-hover-outline-color, var(--lr-theme-scroll-region-hover-outline-color, var(--lr-chart-grid-color, var(--lr-color-border))))'
      )};
    }
    [part='canvas']:focus-visible {
      ${focusRing}
    }
  `
);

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
  const toggle = unsafeCSS(
    compactToggle === undefined ? '' : compactToggle ? '[data-table-toggle]' : ':not([data-table-toggle])'
  );
  const row = unsafeCSS(compactToggle === false ? '' : "'table-toggle'");
  const doubleRow = unsafeCSS(compactToggle === false ? '' : "'table-toggle table-toggle'");
  const compactRows = unsafeCSS(
    compactToggle === undefined ? `'legend' '${noticeArea}'` : `'${noticeArea}' 'legend'`
  );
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
