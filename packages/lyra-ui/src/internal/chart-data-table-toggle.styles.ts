import { css } from 'lit';
import { visuallyHidden } from './a11y.styles.js';
import { forcedColorsInteractiveOutline } from './forced-colors.styles.js';
import {
  activeFill,
  focusRing,
  focusRingShorthand,
  iconHitTarget,
  interactiveTransition,
} from './interactive-control.styles.js';

/**
 * Shared Constructable Stylesheet for accessible chart data tables (`[part='data-table']`) used
 * across `lr-chart`, `lr-lite-chart`, `lr-box-plot`, and `lr-histogram`.
 */
export const chartDataTableBaseStyles = css`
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
`;

/**
 * Shared Constructable Stylesheet for `[part='data-table-toggle']` adopted across all chart
 * surfaces (`chart`, `lite-chart`, `box-plot`, `chart-surface`). Component stylesheets with
 * dedicated `--lr-<chart>-data-table-toggle-*` hooks map them onto `--_lr-chart-toggle-*` so hover,
 * active, focus, and forced-colors states share one compiled stylesheet singleton.
 */
export const chartDataTableToggleStyles = css`
  [part='data-table-toggle'] {
    grid-area: table-toggle;
    align-self: flex-start;
    font: inherit;
    font-size: var(--lr-font-size-xs);
    ${iconHitTarget}
    padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
    border: var(--lr-border-width-thin) solid
      var(--_lr-chart-toggle-border-color, var(--lr-chart-data-table-toggle-border-color, var(--lr-color-border)));
    border-radius: var(--lr-radius);
    background: var(--_lr-chart-toggle-bg, var(--lr-chart-data-table-toggle-bg, var(--lr-color-surface)));
    color: var(--_lr-chart-toggle-color, var(--lr-chart-data-table-toggle-color, var(--lr-color-text)));
    inline-size: var(--_lr-chart-toggle-inline-size, var(--lr-chart-data-table-toggle-inline-size, auto));
    justify-self: var(--_lr-chart-toggle-justify, var(--lr-chart-data-table-toggle-justify, auto));
    max-inline-size: 100%;
    white-space: normal;
    overflow-wrap: break-word;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='data-table-toggle']:hover {
    background: var(
      --_lr-chart-toggle-hover-bg,
      var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet))
    );
  }
  [part='data-table-toggle']:active {
    background: var(
      --_lr-chart-toggle-active-bg,
      var(
        --lr-chart-data-table-toggle-active-bg,
        ${activeFill('var(--_lr-chart-toggle-hover-bg, var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet)))')}
      )
    );
  }
  [part='data-table-toggle']:focus-visible {
    ${focusRingShorthand}
  }
  ${forcedColorsInteractiveOutline("[part='data-table-toggle']:not(:disabled)")}
`;

/**
 * Shared Constructable Stylesheet for `[part='reset-zoom-button']` on zoomable chart surfaces
 * (`lr-chart` and `lr-lite-chart`). Kept separate from `chartDataTableToggleStyles` so non-zoomable
 * surfaces such as `lr-box-plot` never adopt reset-zoom rules.
 */
export const chartResetZoomButtonStyles = css`
  [part='reset-zoom-button'] {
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
    cursor: pointer;
    ${interactiveTransition}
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
  ${forcedColorsInteractiveOutline("[part='reset-zoom-button']")}
`;
