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
  @media (prefers-reduced-motion: reduce) {
    :where([part="search"]) {
      transition: none;
    }
  }
  [part="toolbar"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s);
    border-block-end: var(--border-width, var(--_lr-data-grid-border-width))
      solid var(--lr-data-grid-line-color, var(--border-color, var(--_lr-data-grid-line-color)));
  }
  [part="search-wrapper"] {
    display: flex;
    align-items: stretch;
    min-inline-size: min(var(--lr-size-20rem), 100%);
    flex: 1 1 var(--lr-size-12rem);
    gap: var(--lr-space-2xs);
  }
  [part="search"] {
    box-sizing: border-box;
    flex: 1 1 auto;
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
  [part="search"]::placeholder {
    color: var(--lr-color-text-quiet);
  }
  ${webkitSearchInputReset('[part="search"]')}
  [part="search-clear"] {
    ${iconHitTarget}
    ${searchClearChrome}
    border-radius: var(--border-radius, var(--_lr-data-grid-border-radius));
    color: var(--text-color, var(--_lr-data-grid-text-color));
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
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(--_lr-data-grid-control-hover-fill);
  }
  [part="search"]:active {
    border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
    background: var(--_lr-data-grid-control-active-fill);
  }
  [part="search"]:focus-visible {
    outline: var(--focus-ring, var(--_lr-data-grid-focus-ring));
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
