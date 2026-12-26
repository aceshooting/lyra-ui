import { css } from 'lit';
import { forcedColorsInteractiveOutline } from './forced-colors.styles.js';
import { iconCentring } from './icon-centring.styles.js';
import {
  activeFill,
  activeFillTowardText,
  disabledControl,
  focusRing,
  focusRingOffsetInward,
  hoverFillTowardText,
  iconHitTarget,
  interactiveTransition,
} from './interactive-control.styles.js';

/**
 * Shared Constructable Stylesheet suppressing native WebKit search field cancel and decoration
 * chrome on picker filter inputs so themed clear buttons own the surface consistently.
 */
export const pickerWebkitSearchResetStyles = css`
  [part='search']::-webkit-search-cancel-button,
  [part='search']::-webkit-search-decoration,
  [part='search-input']::-webkit-search-cancel-button,
  [part='search-input']::-webkit-search-decoration {
    appearance: none;
    -webkit-appearance: none;
    display: none;
  }
`;

/**
 * Shared Constructable Stylesheet for embedded picker filter rows (`[part='search']`,
 * `[part='search-icon']`, `[part='search-input']`, `[part='search-clear']`) used by
 * `lr-tree-select` and `lr-transfer-list`. Adopting sheets map their component-scoped clear hover
 * token onto `--_lr-picker-search-clear-hover-bg` on `:host`.
 */
export const pickerSearchBoxStyles = css`
  [part='search'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    padding: var(--lr-space-xs);
    border-block-end: var(--lr-border-width-thin) solid
      var(--_lr-picker-search-border-color, var(--lr-color-border));
  }
  [part='search-icon'] {
    display: inline-flex;
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
    margin-inline-start: var(--lr-space-2xs);
  }
  [part='search-input'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: var(--lr-form-control-height, var(--lr-size-2-5rem));
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--lr-font-size-sm);
    outline: none;
  }
  [part='search-input']:focus-visible {
    ${focusRing}
    border-radius: var(--lr-radius-xs);
  }
  [part='search-input']:disabled {
    ${disabledControl}
  }
  [part='search-clear'] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    padding: var(--lr-space-2xs);
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: var(--lr-color-text-quiet);
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }
  [part='search-clear']:hover:where(:not(:disabled)) {
    color: var(--lr-color-text);
    background: var(--_lr-picker-search-clear-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='search-clear']:active:where(:not(:disabled)) {
    color: var(--lr-color-text);
    background: ${activeFill('var(--_lr-picker-search-clear-hover-bg, var(--lr-color-brand-quiet))')};
  }
  [part='search-clear']:focus-visible {
    ${focusRing}
  }
  [part='search-clear']:disabled {
    ${disabledControl}
  }
  ${forcedColorsInteractiveOutline("[part='search-clear']:not(:disabled)")}
`;

/**
 * Shared Constructable Stylesheet for picker catalog reload buttons (`[part='load-retry']`) used
 * by `lr-locale-picker` and `lr-emoji-picker`, including forced-colors hover and active outlines.
 */
export const pickerLoadRetryStyles = css`
  [part='load-retry'] {
    ${iconHitTarget}
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='load-retry']:where(:hover:not(:disabled)) {
    background: ${hoverFillTowardText('var(--lr-color-surface)')};
  }
  [part='load-retry']:where(:active:not(:disabled)) {
    background: ${activeFillTowardText('var(--lr-color-surface)')};
  }
  [part='load-retry']:focus-visible {
    ${focusRing}
  }
  [part='load-retry']:where(:disabled) {
    ${disabledControl}
  }
  @media (forced-colors: active) {
    [part='load-retry']:hover:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      ${focusRingOffsetInward}
    }
    [part='load-retry']:active:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      ${focusRingOffsetInward}
    }
  }
`;

/** Shared theme scrollbar hooks for scrollable picker viewports (`tree`, `list-viewport`). */
export const pickerPopupScrollbarStyles = css`
  [part='tree'],
  [part='list-viewport'] {
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  }
`;
