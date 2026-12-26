import { css, type CSSResultGroup } from 'lit';
import {
  chartDataTableToggleStyles,
  chartResetZoomButtonStyles,
} from '../../../internal/chart-data-table-toggle.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import {
  activeFill,
  focusRing,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { chartBaseGrid, chartLegendPositionStyles, chartNoticeText } from './chart-surface.styles.js';

export const styles: CSSResultGroup = [
  chartDataTableToggleStyles,
  chartResetZoomButtonStyles,
  css`
    [part='base'] {
      ${chartBaseGrid('warning')}
      /* The plot row (first unless the legend sits on top) takes what a maximized surface leaves. */
      grid-template-rows: var(--_lr-fill-track, auto);
      align-items: start;
    }
    .config-slot {
      display: none;
    }
    [part='notices'] {
      grid-area: warning;
      display: grid;
      gap: var(--lr-space-2xs);
    }
    [part='feature-warning'],
    [part='data-truncation'],
    [part='limit'] {
      ${chartNoticeText}
    }
    [part='data-table-button'] {
      font: inherit;
      color: inherit;
      border: 0;
      border-radius: var(--lr-radius);
      background: transparent;
      padding: var(--lr-space-2xs);
      ${iconHitTarget}
      cursor: pointer;
      ${interactiveTransition}
    }
    [part='data-table-button']:hover {
      background: var(--lr-chart-data-table-button-hover-bg, var(--lr-color-brand-quiet));
    }
    [part='data-table-button']:active {
      background: var(
        --lr-chart-data-table-button-active-bg,
        ${activeFill('var(--lr-chart-data-table-button-hover-bg, var(--lr-color-brand-quiet))')}
      );
    }
    [part='data-table-button']:focus-visible {
      ${focusRing}
    }
    [part='center'] {
      position: absolute;
      transform: translate(-50%, -50%);
      pointer-events: none;
      text-align: center;
    }
    [part='center']:where([data-fitted]) {
      overflow: hidden;
      overflow-wrap: anywhere;
    }
    [part='reset-zoom-button'] {
      position: absolute;
      inset-block-start: var(--lr-space-xs);
      inset-inline-end: var(--lr-space-xs);
      max-inline-size: calc(100% - var(--lr-space-xs) - var(--lr-space-xs));
      white-space: normal;
      overflow-wrap: anywhere;
    }
  `,
  chartLegendPositionStyles('warning'),
  forcedColorsInteractiveOutline("[part='data-table-button']"),
];
