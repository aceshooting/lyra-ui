import { css } from 'lit';
import { searchClearChrome, webkitSearchInputReset } from '../../../internal/data-search-chrome.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { focusRingInset, focusRingOffset, iconHitTarget } from '../../../internal/interactive-control.styles.js';

/**
 * Per-column menu and filter-panel styles for `<lr-data-grid>`, bundled with and adopted by the
 * lazy `data-grid-header-panels.ts` chunk when column menus or column filters are enabled.
 */
export const dataGridHeaderPanelStyles = css`
  :where([part="filter-panel"] input[type="search"]) {
    transition: var(--lr-transition-interactive);
  }
  @media (prefers-reduced-motion: reduce) {
    :where([part="filter-panel"] input[type="search"]) {
      transition: none;
    }
  }
  [part="column-menu"],
  [part="filter-panel"] {
    display: flex;
    flex: 1 1 100%;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  [part="filter-panel"] input[type="search"] {
    box-sizing: border-box;
    flex: 1 1 0;
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-s) var(--lr-space-m);
    border: var(--border-width, var(--_lr-data-grid-border-width)) solid
      var(--border-color, var(--_lr-data-grid-border-color));
    border-radius: var(--border-radius, var(--_lr-data-grid-border-radius));
    background: var(--background-color, var(--_lr-data-grid-background-color));
    color: var(--text-color, var(--_lr-data-grid-text-color));
    font: inherit;
  }
  [part="filter-panel"] input[type="search"]::placeholder {
    color: var(--lr-color-text-quiet);
  }
  ${webkitSearchInputReset('[part="filter-panel"] input[type="search"]')}
  [part="filter-panel"] input[type="search"]:hover {
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(--_lr-data-grid-control-hover-fill);
  }
  [part="filter-panel"] input[type="search"]:active {
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(--_lr-data-grid-control-active-fill);
  }
  [part="filter-panel"] input[type="search"]:focus-visible {
    outline: var(--focus-ring, var(--_lr-data-grid-focus-ring));
    ${focusRingOffset}
  }
  [part="filter-panel-clear"] {
    ${iconHitTarget}
    ${searchClearChrome}
    border-radius: var(--border-radius, var(--_lr-data-grid-border-radius));
    color: var(--text-color, var(--_lr-data-grid-text-color));
    ${iconCentring}
  }
  [part="filter-panel-clear"]:hover {
    background: var(--_lr-data-grid-control-hover-fill);
  }
  [part="filter-panel-clear"]:active {
    background: var(--_lr-data-grid-control-active-fill);
  }
  [part="filter-panel-clear"]:focus-visible {
    ${focusRingInset}
  }
  /* The tracks do not grow for an open filter, so it takes a line of its own inside the cell. */
  :where([part~="header-cell"][data-filter-open]) {
    flex-wrap: wrap;
  }
  [part~="column-menu-button"] {
    ${iconHitTarget}
  }
  ${forcedColorsInteractiveOutline('[part="filter-panel-clear"]')}
  ${formControlTouchFontFloor(css`[part="filter-panel"] input[type="search"]`)}
`;
