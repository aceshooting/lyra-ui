import { css, unsafeCSS, type CSSResult } from 'lit';
import { forcedColorsPart } from './forced-colors.styles.js';
import { disabledControl } from './interactive-control.styles.js';
import { glassSurface } from './glass-surface.styles.js';
import { glassScrollLayerStyles } from './glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from './glass-independent-root.styles.js';
import { formControlListboxOptionSizes, formControlTextWrap } from './form-control.styles.js';
import { overlaySurface, overlaySurfaceControlEdge } from './overlay-surface.styles.js';

/** Shared trigger-chrome fragments for listbox-backed form fields (`lr-select`, `lr-combobox`). */
export const listboxControlCommon = css`
  @media (prefers-reduced-motion: reduce) {
    :host {
      --_lr-form-control-transition: none;
    }
  }
  [part="start"][hidden],
  [part="end"][hidden] {
    display: none;
  }
  [part~="tag-overflow"] {
    color: var(--lr-color-text-quiet);
    white-space: nowrap;
  }
  [part="tag-label"] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="expand-icon"] svg {
    transform: rotate(90deg);
  }
`;

/** Shared popup container, width-sync sizing, reduced-motion, and base option row layout. */
export const listboxPopupBase = css`
  /* @internalcssprop --lr-overlay-stack-index - Leased by the overlay stack manager.
     @internalcssprop --lr-positioner-available-block-size - Written by the popup positioner.
     @internalcssprop --lr-positioner-available-inline-size - Written by the popup positioner. */
  [part="listbox"][hidden] {
    display: none;
  }
  [part="listbox"] {
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    box-sizing: border-box;
    max-block-size: min(
      var(--lr-size-18rem),
      var(--lr-positioner-available-block-size, var(--lr-size-18rem))
    );
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
    inline-size: max-content;
    ${overlaySurface}
    ${overlaySurfaceControlEdge}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
  }
  :host(:not([sync="width"]):not([sync="both"])) [part="listbox"] {
    min-inline-size: min(
      var(--lr-size-12rem),
      var(--lr-positioner-available-inline-size, var(--lr-size-12rem))
    );
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-size-28rem),
      var(--lr-positioner-available-inline-size, 100vw)
    );
  }
  :host([sync="width"]) [part="listbox"],
  :host([sync="both"]) [part="listbox"] {
    max-inline-size: var(--lr-positioner-available-inline-size, 100vw);
  }
  @media (prefers-reduced-motion: reduce) {
    [part="listbox"] {
      transition: none !important;
    }
  }
  [part="option"] {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: var(--lr-space-xs);
    inline-size: 100%;
    border: var(--lr-border-width-thin) solid transparent;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
  }
  ${formControlListboxOptionSizes}
`;

/** Shared option adornments, group heading, form-control wrap, glass surface, and forced-colors selection. */
export const listboxOptionChrome = css`
  [part="option"][aria-disabled="true"] {
    ${disabledControl}
  }
  [part="option-dot"] {
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    border-radius: 50%;
    flex: 0 0 auto;
  }
  [part="option-start"],
  [part="option-end"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    max-inline-size: 40%;
    overflow: hidden;
  }
  [part="option-start"] > *,
  [part="option-end"] > * {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="option-label"] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  [part="option-sub"] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  .group-label {
    padding: var(--lr-space-xs) var(--lr-space-s) 0;
    font-size: var(--lr-size-0-6875rem);
    font-weight: var(--lr-font-weight-bold);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-04em);
    color: var(--lr-color-text-quiet);
  }
  [part="form-control"],
  [part="form-control-label"],
  [part~="hint"],
  [part="error"] {
    ${formControlTextWrap}
  }
  ${glassScrollLayerStyles}
  ${glassIndependentRootStyles}
  ${glassSurface('[part="listbox"]', css`var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high)))`, undefined, true)}
  ${forcedColorsPart(
    "[part='option']:is([aria-selected='true'], [data-active]), [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active)"
  )}
  @media (forced-colors: active) {
    [part='option']:is([aria-selected='true'], [data-active]) [part='option-sub'],
    [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active) [part='option-sub'] {
      color: inherit;
    }
  }
`;

/**
 * Shared chrome for unmatched committed values (`[data-unknown-value]` tags, synthetic listbox
 * options, and `[part='unknown-value']` badges). `prefix` names the component token prefix
 * (`'select'` or `'combobox'`).
 */
export function listboxUnknownValueStyles(prefix: string): CSSResult {
  const tokenPrefix = unsafeCSS(prefix);
  return css`
    [part~='tag'][data-unknown-value] [part='tag__content'] {
      font-style: italic;
    }
    [part~='tag'][data-unknown-value] {
      border: var(--lr-border-width-thin)
        var(--lr-${tokenPrefix}-unknown-value-border-style, dashed)
        var(--lr-${tokenPrefix}-unknown-value-border-color, var(--lr-color-border));
    }
    [part~='option'][data-unknown-value] [part='option-label'] {
      font-style: italic;
    }
    [part~='option'][data-unknown-value] {
      border: var(--lr-border-width-thin)
        var(--lr-${tokenPrefix}-unknown-value-border-style, dashed)
        var(--lr-${tokenPrefix}-unknown-value-border-color, var(--lr-color-border));
    }
    [part='unknown-value'] {
      flex: 0 0 auto;
      margin-inline-start: var(--lr-space-2xs);
      font-size: var(--lr-size-0-6875rem);
      font-style: normal;
      font-weight: var(--lr-font-weight-normal);
      color: var(--lr-color-text-quiet);
      white-space: nowrap;
    }
    [part~='tag'] [part='unknown-value'] {
      color: inherit;
    }
  `;
}
