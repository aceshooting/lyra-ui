import { css } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { searchClearChrome, webkitSearchInputReset } from '../../../internal/data-search-chrome.styles.js';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, focusRing, focusRingInset, iconHitTarget } from '../../../internal/interactive-control.styles.js';

/**
 * Filter-bar styles for `<lr-table>`. Part of the first display: a late sheet would render every cell again.
 */
export const tableFilterStyles = css`
  :where([part='filter']) {
    transition: var(--lr-transition-interactive);
  }
  [part='filter-label'] {
    display: flex;
    /* Opt-in stacked label: --lr-table-filter-wrap: wrap with a --lr-table-filter-basis lets the
       field drop under its label text once the row is too narrow for both. */
    flex-wrap: var(--lr-table-filter-wrap, nowrap);
    align-items: center;
    gap: var(--lr-table-filter-gap, var(--lr-space-s));
    padding: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }
  [part='filter'] {
    min-inline-size: 0;
    flex: 1 1 var(--lr-table-filter-basis, 0%);
    min-block-size: var(--lr-table-filter-height, var(--lr-input-control-min-height, auto));
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-table-filter-font-size, inherit);
  }
  [part='filter']:focus-visible {
    ${focusRing}
  }
  :where([part='filter']):hover {
    background: var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet));
  }
  :where([part='filter']):active {
    background: var(--lr-table-control-active-bg, ${activeFill('var(--lr-table-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='filter']::placeholder {
    color: var(--lr-color-text-quiet);
    opacity: 1;
  }
  ${webkitSearchInputReset("[part='filter'][type='search']")}
  [part='filter-clear'] {
    ${iconHitTarget}
    ${searchClearChrome}
    border-radius: var(--lr-radius-xs);
    color: var(--lr-color-text-quiet);
    ${iconCentring}
  }
  [part='filter-clear']:hover {
    color: var(--lr-color-text);
  }
  [part='filter-clear']:active {
    color: var(--lr-color-text);
    background: ${activeFill('var(--lr-color-surface)')};
  }
  [part='filter-clear']:focus-visible {
    ${focusRingInset}
  }
  @media (forced-colors: active) {
    :where([part='filter']),
    [part='filter-clear'] {
      transition: none;
    }
  }
  ${formControlTouchFontFloor(css`[part='filter']`)}
  ${forcedColorsInteractiveOutline("[part='filter'], [part='filter-clear']")}
`;
