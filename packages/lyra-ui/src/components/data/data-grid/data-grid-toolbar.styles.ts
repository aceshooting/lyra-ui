import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { searchClearChrome, webkitSearchInputReset } from '../../../internal/data-search-chrome.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { focusRingInset, focusRingOffset, iconHitTarget } from '../../../internal/interactive-control.styles.js';

/**
 * Toolbar and search-field styles for `<lr-data-grid>`, adopted on demand when `withSearch` or
 * `withColumnsMenu` renders the toolbar.
 */
export const dataGridToolbarStyles = css`
  :where([part="search"]) {
    transition: var(--lr-transition-interactive);
  }
  [part="toolbar"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s);
    border-block-end: var(--_lr-dg-border);
  }
  [part="search-wrapper"] {
    display: flex;
    align-items: stretch;
    min-inline-size: min(var(--lr-size-20rem), 100%);
    flex: 1 1 var(--lr-size-12rem);
    gap: var(--lr-space-2xs);
  }
  [part="search"] {
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-s) var(--lr-space-m);
    border: var(--_lr-dg-border-w) solid var(--_lr-dg-border-color);
    border-radius: var(--_lr-dg-radius);
    background: var(--_lr-dg-bg);
    color: var(--_lr-dg-text);
    font: inherit;
  }
  [part="search"]::placeholder {
    color: var(--lr-color-text-quiet);
  }
  ${webkitSearchInputReset('[part="search"]')}
  [part="search-clear"] {
    ${iconHitTarget}
    ${searchClearChrome}
    border-radius: var(--_lr-dg-radius);
    color: var(--_lr-dg-text);
    ${iconCentring}
  }
  [part="search-clear"]:hover {
    background: var(--_lr-data-grid-control-hover-fill);
  }
  [part="search-clear"]:active {
    background: var(--_lr-data-grid-control-active-fill);
  }
  [part="search-clear"]:focus-visible {
    ${focusRingInset}
  }
  [part="search"]:hover {
    border-color: var(--_lr-dg-accent);
    background: var(--_lr-data-grid-control-hover-fill);
  }
  [part="search"]:active {
    border-color: var(--_lr-dg-accent);
    background: var(--_lr-data-grid-control-active-fill);
  }
  [part="search"]:focus-visible {
    outline: var(--_lr-dg-focus);
    ${focusRingOffset}
  }
  @container ${compactContainerQuery} {
    [part="toolbar"] {
      align-items: stretch;
      flex-direction: column;
    }
    /* The stacked toolbar is a column, so the wrapper's row-direction flex basis would become its
       height; the input keeps filling the wrapper's inline axis beside its clear button. */
    [part="search-wrapper"] {
      flex: 0 1 auto;
      min-inline-size: 0;
    }
  }
  ${forcedColorsInteractiveOutline('[part="search-clear"]')}
  ${formControlTouchFontFloor(css`[part="search"]`)}
`;
