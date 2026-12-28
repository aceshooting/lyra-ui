import { css, type CSSResultGroup } from 'lit';
import { themedScrollbar } from './themed-scrollbar.styles.js';
import { forcedColorsPart } from './forced-colors.styles.js';
import { disabledControl } from './interactive-control.styles.js';
import { glassSurfaceFor } from './glass-surface.styles.js';
import { glassScrollLayerStyles } from './glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from './glass-independent-root.styles.js';
import { formControlListboxOptionSizes, formControlTextWrap } from './form-control.styles.js';
import { overlaySurface, overlaySurfaceControlEdge } from './overlay-surface.styles.js';

/** Shared trigger-chrome rules for listbox-backed form fields (`lr-select`, `lr-combobox`, `lr-tree-select`, `lr-locale-picker`). */
export const listboxControlCommon = css`
  [part='start'],
  [part='end'] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    color: var(--lr-color-text-quiet);
  }
  [part='end']:not([hidden]),
  [part='end'][hidden] + [part='expand-icon'] {
    margin-inline-start: auto;
  }
  .trigger-label {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .trigger-label[data-placeholder] {
    color: var(--lr-color-text-quiet);
  }
  [part~='tag-overflow'] {
    color: var(--lr-color-text-quiet);
    white-space: nowrap;
  }
  [part='tag-label'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='expand-icon'] svg {
    transform: rotate(90deg);
  }
`;

/** Shared popup container, width-sync sizing, and base option row layout without size-tier rules. */
const listboxPopupChrome = css`
  /* @internalcssprop --lr-overlay-stack-index - Leased by the overlay stack manager.
     @internalcssprop --lr-positioner-available-block-size - Written by the popup positioner.
     @internalcssprop --lr-positioner-available-inline-size - Written by the popup positioner. */
  [part='listbox'] {
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    max-block-size: min(
      var(--lr-size-18rem),
      var(--lr-positioner-available-block-size, var(--lr-size-18rem))
    );
    overflow-y: auto;
    overflow-x: hidden;
    ${themedScrollbar()}
    inline-size: max-content;
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--lr-color-surface-container-high));
    ${overlaySurface}
    ${overlaySurfaceControlEdge}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
  }
  :host(:not([sync='width']):not([sync='both'])) [part='listbox'] {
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
  :host([sync='width']) [part='listbox'],
  :host([sync='both']) [part='listbox'] {
    max-inline-size: var(--lr-positioner-available-inline-size, 100vw);
  }
  [part='option'] {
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
`;

/** Shared Constructable Stylesheet group combining popup container chrome and option size tiers. */
export const listboxPopupStyles: CSSResultGroup = [
  listboxPopupChrome,
  formControlListboxOptionSizes,
];

/** Single-sheet view combining popup container chrome and option size tiers for legacy template composition. */
export const listboxPopupBase = css`
  ${listboxPopupChrome}
  ${formControlListboxOptionSizes}
`;

/** Shared option adornments, group heading, form-control wrap, and forced-colors selection. */
export const listboxOptionChrome = css`
  [part='option'][aria-disabled='true'] {
    ${disabledControl}
  }
  [part='option-dot'] {
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    border-radius: 50%;
    flex: 0 0 auto;
  }
  [part='option-start'],
  [part='option-end'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    max-inline-size: 40%;
    overflow: hidden;
  }
  [part='option-start'] > *,
  [part='option-end'] > * {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='option-label'] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  [part='option-sub'] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  /* Quiet text is below 4.5:1 on the highlighted row's fill. */
  [part='option']:where(:not([aria-disabled='true'])):is([data-active], :hover, :active) [part='option-sub'] {
    color: var(--lr-color-text);
  }
  .group-label {
    padding: var(--lr-space-xs) var(--lr-space-s) 0;
    font-size: var(--lr-size-0-6875rem);
    font-weight: var(--lr-font-weight-bold);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-04em);
    color: var(--lr-color-text-quiet);
  }
  [part='form-control'],
  [part='form-control-label'],
  [part~='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }
  ${forcedColorsPart(
    "[part='option']:is([aria-selected='true'], [data-active]):where(:not([aria-disabled='true'])), [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active)"
  )}
  @media (forced-colors: active) {
    [part='option']:is([aria-selected='true'], [data-active]) [part='option-sub'],
    [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active) [part='option-sub'],
    [part='option'][aria-disabled='true'] [part='option-sub'] {
      color: inherit;
    }
    [part='option'][aria-disabled='true'] {
      background-color: Canvas;
      border-color: transparent;
      color: GrayText;
      opacity: 1;
    }
    [part='option'][aria-disabled='true'][aria-selected='true'] {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;

/**
 * Shared Constructable Stylesheet for unmatched/stale committed values in listbox fields
 * (`lr-select`, `lr-combobox`). Adopting sheets bind `--_lr-unknown-value-border-style` and
 * `--_lr-unknown-value-border-color` to their component-scoped public hooks
 * on the tag and the option, so a token set through `::part()` counts there.
 */
export const listboxUnknownValueStyles = css`
  .trigger-label[data-unknown-value],
  [part='combobox-input'][data-unknown-value],
  [part~='tag'][data-unknown-value] [part='tag__content'],
  [part~='option'][data-unknown-value] [part='option-label'] {
    font-style: italic;
  }
  [part~='tag'][data-unknown-value],
  [part~='option'][data-unknown-value] {
    border: var(--lr-border-width-thin)
      var(--_lr-unknown-value-border-style, dashed)
      var(--_lr-unknown-value-border-color, var(--lr-color-border));
  }
  [part='unknown-value'] {
    margin-inline-start: var(--lr-space-2xs);
    font-size: var(--lr-size-0-6875rem);
    font-style: normal;
    font-weight: var(--lr-font-weight-normal);
    color: var(--lr-color-text-quiet);
  }
  [part~='tag'] [part='unknown-value'] {
    color: inherit;
  }
`;

/** Shared glass Constructable Stylesheet group for scrolling `[part="listbox"]` popups. */
export const listboxGlassStyles: CSSResultGroup = [
  glassScrollLayerStyles,
  glassIndependentRootStyles,
  ...glassSurfaceFor('[part="listbox"]', true),
];
