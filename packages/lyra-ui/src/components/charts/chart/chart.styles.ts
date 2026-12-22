import { activeFill, focusRing, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { css } from 'lit';
import { chartBaseGrid, chartLegendPositionStyles, chartNoticeText } from './chart-surface.styles.js';

export const styles = css`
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

  ${chartLegendPositionStyles('warning')}

  [part='data-table-button'] {
    font: inherit;
    color: inherit;
    border: 0;
    border-radius: var(--lr-radius);
    background: transparent;
    padding: var(--lr-space-2xs);
    ${iconHitTarget}
    cursor: pointer;
    transition: var(--lr-transition-interactive);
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
    font: inherit;
    font-size: var(--lr-font-size-xs);
    padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    ${iconHitTarget}
    display: inline-flex;
    align-items: center;
    justify-content: center;
    max-inline-size: calc(100% - var(--lr-space-xs) - var(--lr-space-xs));
    white-space: normal;
    overflow-wrap: anywhere;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part='reset-zoom-button']:hover {
    background: var(--lr-chart-reset-zoom-button-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='reset-zoom-button']:active {
    background: var(
      --lr-chart-reset-zoom-button-active-bg,
      ${activeFill('var(--lr-chart-reset-zoom-button-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part='reset-zoom-button']:focus-visible {
    ${focusRing}
  }

  [part='data-table-toggle']:hover {
    background: var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='data-table-toggle']:active {
    background: var(
      --lr-chart-data-table-toggle-active-bg,
      ${activeFill('var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  ${forcedColorsInteractiveOutline("[part='data-table-button'], [part='reset-zoom-button']")}
`;
