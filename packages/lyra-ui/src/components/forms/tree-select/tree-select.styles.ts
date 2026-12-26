import { css, type CSSResultGroup } from 'lit';
import {
  activeFill,
  disabledControl,
  disclosureChevron,
  focusRing,
  focusRingOutlineFrom,
  hoverFill,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  forcedColorsInteractiveOutline,
  forcedColorsPart,
} from '../../../internal/forced-colors.styles.js';
import {
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import {
  formControlChrome,
  formControlLabelPlacement,
} from '../../../internal/form-control/chrome.styles.js';
import {
  anchoredPopupOpen,
  anchoredPopupReveal,
  overlaySurface,
  overlaySurfaceControlEdge,
} from '../../../internal/overlay-surface.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: block;
    min-inline-size: 0;
    --_lr-tree-select-trigger-padding: var(--lr-form-control-padding-block)
      var(--lr-form-control-padding-inline);
    --_lr-tree-select-trigger-min-height: var(--lr-form-control-height);
    --_lr-tree-select-font-size: var(--lr-form-control-font-size);
    --_lr-tree-select-expand-size: min(
      var(--lr-size-1-75rem),
      max(
        0px,
        calc(
          var(--lr-form-control-height) - 2 * var(--lr-form-control-padding-block) - 2 *
            var(--lr-border-width-thin)
        )
      )
    );
    --_lr-tree-select-gap: var(--lr-space-xs);
    --_lr-tree-select-radius: var(--lr-form-control-radius);
    --_lr-tree-select-tag-padding: var(--lr-size-0-1rem) var(--lr-size-0-4rem);
    --_lr-tree-select-tag-font-size: var(--lr-font-size-sm);
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-tree-select-indent: var(--lr-tree-select-indent, var(--lr-size-1-25rem));
  }

  :host([size='2xs']),
  :host([size='xs']) {
    --_lr-tree-select-expand-size: var(--lr-size-1rem);
    --_lr-tree-select-tag-padding: 0 var(--lr-size-0-25rem);
    --_lr-tree-select-tag-font-size: var(--lr-font-size-2xs);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-tree-select-expand-size: var(--lr-size-1-25rem);
    --_lr-tree-select-tag-padding: var(--lr-size-0-05rem) var(--lr-size-0-3125rem);
    --_lr-tree-select-tag-font-size: var(--lr-font-size-xs);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-tree-select-tag-padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
    --_lr-tree-select-tag-font-size: var(--lr-font-size-md-sm);
  }
  :host([size='xl']) {
    --_lr-tree-select-tag-padding: var(--lr-size-0-25rem) var(--lr-size-0-625rem);
    --_lr-tree-select-tag-font-size: var(--lr-font-size-m);
  }

  ${formControlChrome}
  ${formControlLabelPlacement}
  ${formControlRequiredMarker}

  [part='form-control'] {
    inline-size: 100%;
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-16rem);
  }

  [part='form-control'],
  [part~='form-control-label'],
  [part~='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }

  :host([pill]) {
    --_lr-tree-select-radius: var(--lr-radius-pill);
  }

  .control {
    position: relative;
    display: grid;
    inline-size: 100%;
    min-inline-size: 0;
  }

  .control > [part='trigger'],
  .control > [part='tags'] {
    grid-area: 1 / 1;
  }

  [part='trigger'] {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-tree-select-gap, var(--_lr-tree-select-gap));
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(
      --lr-tree-select-trigger-min-height,
      var(--_lr-tree-select-trigger-min-height)
    );
    box-sizing: border-box;
    padding: var(
      --lr-tree-select-trigger-padding,
      var(--_lr-tree-select-trigger-padding)
    );
    border: var(--lr-border-width-thin) solid
      var(--lr-tree-select-trigger-border-color, var(--lr-color-border));
    border-radius: var(--lr-tree-select-radius, var(--_lr-tree-select-radius));
    background: var(--lr-tree-select-trigger-fill, var(--lr-color-surface));
    color: inherit;
    font: inherit;
    font-size: var(--lr-tree-select-font-size, var(--_lr-tree-select-font-size));
    text-align: start;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }

  [part='trigger']:focus-visible {
    ${focusRing}
    ${focusRingOutlineFrom('--lr-form-control-focus-outline')}
  }
  [part='trigger']:focus {
    ${formControlFocusHalo}
  }

  :where([part='trigger']):hover:where(:not(:disabled)) {
    background: var(--lr-tree-select-trigger-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(
      --lr-tree-select-trigger-hover-border-color,
      var(--lr-tree-select-trigger-border-color, var(--lr-color-border))
    );
  }
  :where([part='trigger']):active:where(:not(:disabled)) {
    background: var(
      --lr-tree-select-trigger-active-bg,
      ${activeFill('var(--lr-tree-select-trigger-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }

  :host([appearance='filled']) [part='trigger'] {
    background: var(--lr-tree-select-trigger-fill, var(--lr-color-surface-raised));
    border-color: var(--lr-tree-select-trigger-border-color, transparent);
  }
  :host([appearance='filled-outlined']) [part='trigger'] {
    background: var(--lr-tree-select-trigger-fill, var(--lr-color-surface-raised));
  }
  :host([appearance='plain']) [part='trigger'] {
    background: var(--lr-tree-select-trigger-fill, transparent);
    border-color: var(--lr-tree-select-trigger-border-color, transparent);
  }
  :host([appearance='accent']) [part='trigger'] {
    background: var(--lr-tree-select-trigger-fill, var(--lr-color-brand));
    border-color: var(--lr-tree-select-trigger-border-color, transparent);
    color: var(--lr-color-on-brand);
  }

  :host([appearance='accent']) [part='trigger'] .trigger-label[data-placeholder],
  :host([appearance='accent']) [part='trigger'] [part='expand-icon'],
  :host([appearance='accent']) [part='trigger'] [part='start'],
  :host([appearance='accent']) [part='trigger'] [part='end'] {
    color: inherit;
  }
  :host([appearance='accent']) [part~='tag'] {
    background: color-mix(in srgb, currentColor 20%, transparent);
    color: var(--lr-tree-select-tag-color, var(--lr-color-on-brand));
  }
  :host([appearance='accent']) [part~='tag__remove-button'],
  :host([appearance='accent']) [part~='tag__remove-button']:hover:where(:not(:disabled)),
  :host([appearance='accent']) [part='clear-button'],
  :host([appearance='accent']) [part='clear-button']:hover:where(:not(:disabled)),
  :host([appearance='accent']) [part='clear-button']:active:where(:not(:disabled)) {
    color: var(--lr-color-on-brand);
  }
  :host([appearance='accent']) [part='clear-button']:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, currentColor 16%, transparent);
  }
  :host([appearance='accent']) [part='clear-button']:active:where(:not(:disabled)) {
    background: ${activeFill('color-mix(in srgb, currentColor 16%, transparent)')};
  }

  :host([appearance='filled']) :where([part='trigger']):hover:where(:not(:disabled)),
  :host([appearance='filled-outlined']) :where([part='trigger']):hover:where(:not(:disabled)),
  :host([appearance='plain']) :where([part='trigger']):hover:where(:not(:disabled)) {
    background: var(--lr-tree-select-trigger-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(
      --lr-tree-select-trigger-hover-border-color,
      var(--lr-tree-select-trigger-border-color, transparent)
    );
  }
  :host([appearance='filled-outlined']) :where([part='trigger']):hover:where(:not(:disabled)) {
    border-color: var(
      --lr-tree-select-trigger-hover-border-color,
      var(--lr-tree-select-trigger-border-color, var(--lr-color-border))
    );
  }
  :host([appearance='filled']) :where([part='trigger']):active:where(:not(:disabled)),
  :host([appearance='filled-outlined']) :where([part='trigger']):active:where(:not(:disabled)),
  :host([appearance='plain']) :where([part='trigger']):active:where(:not(:disabled)) {
    background: var(
      --lr-tree-select-trigger-active-bg,
      ${activeFill('var(--lr-tree-select-trigger-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  :host([appearance='accent']) :where([part='trigger']):hover:where(:not(:disabled)) {
    background: var(
      --lr-tree-select-trigger-hover-bg,
      ${hoverFill('var(--lr-tree-select-trigger-fill, var(--lr-color-brand))')}
    );
    border-color: var(
      --lr-tree-select-trigger-hover-border-color,
      var(--lr-tree-select-trigger-border-color, transparent)
    );
  }
  :host([appearance='accent']) :where([part='trigger']):active:where(:not(:disabled)) {
    background: var(
      --lr-tree-select-trigger-active-bg,
      ${activeFill('var(--lr-tree-select-trigger-hover-bg, var(--lr-tree-select-trigger-fill, var(--lr-color-brand)))')}
    );
  }

  :host([open]) [part='trigger'] {
    border-color: var(--lr-tree-select-open-border-color, var(--lr-color-brand));
    box-shadow: var(--lr-tree-select-open-shadow, var(--_lr-form-control-focus-shadow, none));
  }
  :host([readonly]) [part='trigger'] {
    cursor: default;
  }
  :host(:disabled) [part='trigger'] {
    ${disabledControl}
  }

  [part='start'],
  [part='end'] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    color: var(--lr-color-text-quiet);
    pointer-events: none;
  }
  [part='start'][hidden],
  [part='end'][hidden] {
    display: none;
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

  [part='end']:not([hidden]),
  [part='end'][hidden] + [part='expand-icon'] {
    margin-inline-start: auto;
  }

  [part='expand-icon'] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--lr-color-text-quiet);
    min-inline-size: min(var(--lr-icon-button-size), var(--_lr-tree-select-expand-size));
    min-block-size: min(var(--lr-icon-button-size), var(--_lr-tree-select-expand-size));
    line-height: var(--lr-line-height-none);
    transition: var(--_lr-motion-animation, transform var(--lr-transition-fast));
  }
  [part='expand-icon'] svg {
    transform: rotate(90deg);
  }
  :host([open]) [part='expand-icon'] {
    transform: rotate(180deg);
  }

  [part='tags'] {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }
  .control > [part='tags'] {
    z-index: var(--lr-layer-content);
    align-self: center;
    margin-inline-start: calc(
      var(--lr-border-width-thin) + var(--lr-form-control-padding-inline) +
        var(--_lr-tree-select-start-inset, 0px)
    );
    margin-inline-end: calc(
      var(--_lr-tree-select-expand-size) + var(--lr-border-width-thin) +
        var(--lr-form-control-padding-inline) + var(--_lr-tree-select-end-inset, 0px)
    );
    padding-block: var(--lr-form-control-padding-block);
    pointer-events: none;
  }

  [part~='tag'] {
    display: inline-flex;
    align-items: center;
    box-sizing: border-box;
    max-inline-size: min(100%, var(--lr-tree-select-tag-max-size, var(--lr-size-12rem)));
    padding: var(--lr-tree-select-tag-padding, var(--_lr-tree-select-tag-padding));
    border-radius: var(--lr-tree-select-tag-radius, var(--lr-radius));
    background: var(--lr-tree-select-tag-bg, var(--lr-color-brand-quiet));
    color: var(--lr-tree-select-tag-color, var(--lr-color-text));
    font-size: var(--lr-tree-select-tag-font-size, var(--_lr-tree-select-tag-font-size));
    line-height: var(--lr-line-height-none);
    pointer-events: auto;
  }
  [part~='tag-overflow'] {
    white-space: nowrap;
  }
  [part='tag-label'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part~='tag__remove-button'] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    margin-block: calc(var(--lr-space-2xs) * -1);
    margin-inline-end: calc(var(--lr-space-xs) * -1);
    padding: var(--lr-space-2xs);
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part~='tag__remove-button']:hover:where(:not(:disabled)) {
    color: var(--lr-color-text);
    background: var(
      --lr-tree-select-tag-remove-hover-bg,
      color-mix(in srgb, currentColor 16%, transparent)
    );
  }
  [part~='tag__remove-button']:active:where(:not(:disabled)) {
    background: ${activeFill(
      'var(--lr-tree-select-tag-remove-hover-bg, color-mix(in srgb, currentColor 16%, transparent))',
    )};
  }
  [part~='tag__remove-button']:focus-visible {
    ${focusRing}
  }
  [part~='tag__remove-button']:disabled {
    ${disabledControl}
  }

  [part='clear-button'] {
    position: absolute;
    z-index: var(--lr-layer-content);
    inset-inline-end: 0;
    inset-block-start: 50%;
    transform: translateY(-50%);
    display: inline-flex;
    box-sizing: border-box;
    ${iconHitTarget}
    padding: var(--lr-space-2xs);
    border: none;
    border-radius: var(--lr-tree-select-radius, var(--_lr-tree-select-radius));
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  .control[data-clearable] > [part='tags'] {
    margin-inline-end: calc(
      var(--_lr-tree-select-expand-size) + var(--lr-icon-button-size) +
        var(--lr-border-width-thin) + var(--_lr-tree-select-end-inset, 0px)
    );
  }
  .control[data-clearable] [part='trigger'] {
    padding-inline-end: var(--lr-icon-button-size);
  }
  [part='clear-button']:hover:where(:not(:disabled)) {
    color: var(--lr-color-text);
    background: var(--lr-tree-select-clear-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='clear-button']:active:where(:not(:disabled)) {
    color: var(--lr-color-text);
    background: ${activeFill('var(--lr-tree-select-clear-hover-bg, var(--lr-color-brand-quiet))')};
  }
  [part='clear-button']:focus-visible {
    ${focusRing}
  }
  [part='clear-button']:disabled {
    ${disabledControl}
  }

  /* @internalcssprop --lr-overlay-stack-index - Leased by the overlay stack manager.
     @internalcssprop --lr-positioner-available-block-size - Written by the popup positioner.
     @internalcssprop --lr-positioner-available-inline-size - Written by the popup positioner. */
  [part='popup'][hidden] {
    display: none;
  }
  [part='popup'] {
    position: fixed;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    min-inline-size: min(
      var(--lr-size-12rem),
      var(--lr-positioner-available-inline-size, var(--lr-size-12rem))
    );
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-positioner-available-inline-size, 100vw)
    );
    max-block-size: min(
      var(--lr-tree-select-popup-max-height, var(--lr-size-20rem)),
      var(--lr-positioner-available-block-size, var(--lr-size-20rem))
    );
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high)));
    ${overlaySurface}
    ${overlaySurfaceControlEdge}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    ${anchoredPopupReveal}
    transition: var(
      --_lr-motion-animation,
      opacity var(--lr-transition-fast),
      transform var(--lr-transition-fast)
    );
  }
  :host([open]) [part='popup'][data-positioned] {
    ${anchoredPopupOpen}
  }
  :host(:disabled) [part='popup'] {
    visibility: hidden;
    opacity: 0;
    pointer-events: none;
    transition: none;
  }

  [part='search'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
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
    min-block-size: var(--lr-form-control-height);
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
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part='search-clear']:hover:where(:not(:disabled)) {
    color: var(--lr-color-text);
    background: var(--lr-tree-select-search-clear-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='search-clear']:active:where(:not(:disabled)) {
    color: var(--lr-color-text);
    background: ${activeFill(
      'var(--lr-tree-select-search-clear-hover-bg, var(--lr-color-brand-quiet))',
    )};
  }
  [part='search-clear']:focus-visible {
    ${focusRing}
  }

  [part='load-error'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
    background: var(--lr-color-danger-quiet);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  [part='load-error-icon'] {
    display: inline-flex;
    flex: 0 0 auto;
  }
  [part='load-error-text'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='retry-button'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-2xs);
    flex: 0 0 auto;
    ${iconHitTarget}
    padding-inline: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid currentColor;
    border-radius: var(--lr-radius);
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  [part='retry-button']:hover:where(:not(:disabled)) {
    background: var(
      --lr-tree-select-retry-hover-bg,
      color-mix(in srgb, currentColor 12%, transparent)
    );
  }
  [part='retry-button']:active:where(:not(:disabled)) {
    background: ${activeFill(
      'var(--lr-tree-select-retry-hover-bg, color-mix(in srgb, currentColor 12%, transparent))',
    )};
  }
  [part='retry-button']:focus-visible {
    ${focusRing}
  }

  [part='tree'] {
    position: relative;
    flex: 1 1 auto;
    overflow-y: auto;
    overflow-x: hidden;
    padding: var(--lr-tree-select-popup-padding, var(--lr-space-xs));
    outline: none;
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  }

  [part~='node'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    box-sizing: border-box;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius);
    background: transparent;
    color: inherit;
    font-size: var(--lr-font-size-sm);
    text-align: start;
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  [part~='node']:focus-visible {
    ${focusRing}
  }
  [part~='node'][aria-selected='true'],
  [part~='node'][aria-checked='true'] {
    background: var(--lr-tree-select-node-selected-bg, transparent);
    border-color: var(--lr-tree-select-node-selected-border-color, var(--lr-color-brand));
    color: var(--lr-tree-select-node-selected-color, var(--lr-color-brand));
    font-weight: var(--lr-font-weight-semibold);
  }
  [part~='node']:where(:not([aria-disabled='true'])):hover,
  [part~='node'][data-active] {
    background: var(--lr-tree-select-node-active-bg, var(--lr-color-brand-quiet));
  }
  [part~='node']:where(:not([aria-disabled='true'])):active {
    background: ${activeFill('var(--lr-tree-select-node-active-bg, var(--lr-color-brand-quiet))')};
  }
  [part~='node'][aria-disabled='true'] {
    ${disabledControl}
  }

  [part='indentation'] {
    flex: 0 0 auto;
    inline-size: calc(var(--_lr-tree-select-depth, 0) * var(--_lr-tree-select-indent));
  }

  [part='toggle'] {
    display: inline-flex;
    flex: 0 0 auto;
    inline-size: var(--lr-size-1-5rem);
    block-size: var(--lr-size-1-5rem);
    border-radius: var(--lr-radius-xs);
    color: var(--lr-color-text-quiet);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part='toggle']:hover {
    color: var(--lr-color-text);
    background: var(
      --lr-tree-select-toggle-hover-bg,
      color-mix(in srgb, currentColor 12%, transparent)
    );
  }
  [part='toggle']:active {
    background: ${activeFill(
      'var(--lr-tree-select-toggle-hover-bg, color-mix(in srgb, currentColor 12%, transparent))',
    )};
  }
  [part='toggle-placeholder'] {
    flex: 0 0 auto;
    inline-size: var(--lr-size-1-5rem);
    block-size: var(--lr-size-1-5rem);
  }

  ${disclosureChevron({
    glyph: "[part='toggle-icon']",
    expanded: "[part~='node'][aria-expanded='true'] [part='toggle-icon']",
    collapsedRtl: ":host(:dir(rtl)) [part~='node'][aria-expanded='false'] [part='toggle-icon']",
  })}
  [part='toggle-icon'] {
    transition: var(--_lr-motion-animation, transform var(--lr-transition-fast));
  }

  @keyframes lr-tree-select-spin {
    to {
      transform: rotate(360deg);
    }
  }
  [part='spinner'] {
    display: inline-flex;
    animation: var(--_lr-motion-animation, lr-tree-select-spin 0.8s linear infinite);
  }

  [part~='checkbox'] {
    display: inline-flex;
    flex: 0 0 auto;
    inline-size: var(--lr-size-1rem);
    block-size: var(--lr-size-1rem);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
    color: var(--lr-color-on-brand);
    box-sizing: border-box;
    ${iconCentring}
  }
  [part~='checkbox--checked'],
  [part~='checkbox--indeterminate'] {
    border-color: var(--lr-color-brand);
    background: var(--lr-color-brand);
  }
  [part='checkbox-icon'] {
    display: inline-flex;
    font-size: var(--lr-font-size-xs);
  }

  [part='node-content'] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  [part='node-label'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='node-description'] {
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-normal);
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
  }
  [part~='node'][data-active] [part='node-description'],
  [part~='node']:where(:not([aria-disabled='true'])):hover [part='node-description'],
  [part~='node']:where(:not([aria-disabled='true'])):active [part='node-description'] {
    color: inherit;
  }
  [part='check-icon'] {
    display: inline-flex;
    flex: 0 0 auto;
    margin-inline-start: auto;
    color: var(--lr-color-brand);
  }

  [part='empty'] {
    padding: var(--lr-space-m);
    text-align: center;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }

  @container (max-width: 24rem) {
    [part='load-error'] {
      flex-wrap: wrap;
    }
    [part~='tag'] {
      max-inline-size: 100%;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='popup'],
    [part='expand-icon'],
    [part='toggle-icon'],
    [part='trigger'],
    [part~='node'],
    [part='toggle'],
    [part='clear-button'],
    [part~='tag__remove-button'],
    [part='search-clear'],
    [part='retry-button'] {
      transition: none;
    }
    [part='spinner'] {
      animation: none;
    }
  }

`, glassIndependentRootStyles, ...glassSurfaceFor("[part='popup']"), css`
  ${formControlInvalidBorder(css`[part='trigger']`)}
  ${formControlTouchFontFloor(
    css`[part='trigger']`,
    css`var(--lr-tree-select-font-size, var(--_lr-tree-select-font-size))`,
  )}
  ${formControlTouchFontFloor(css`[part='search-input']`, css`var(--lr-font-size-sm)`)}

  @media (hover: none), (pointer: coarse) {
    [part='search-input'] {
      min-block-size: max(var(--lr-form-control-height), var(--_lr-touch-target-min));
    }
    [part='toggle'],
    [part='toggle-placeholder'] {
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--_lr-touch-target-min);
      inline-size: var(--_lr-touch-target-min);
      block-size: var(--_lr-touch-target-min);
    }
  }

  ${forcedColorsPart(
    "[part~='node']:is([aria-selected='true'], [aria-checked='true'], [data-active]), [part~='node']:where(:not([aria-disabled='true'])):is(:hover, :active)",
  )}
  ${forcedColorsInteractiveOutline(
    "[part='trigger']:not(:disabled), [part='clear-button']:not(:disabled), [part~='tag__remove-button']:not(:disabled), [part='search-clear']:not(:disabled), [part='retry-button']:not(:disabled)",
  )}

  @media (forced-colors: active) {
    [part='trigger']:focus-visible {
      ${focusRing}
    }
    :host([appearance='filled']) [part='trigger'],
    :host([appearance='accent']) [part='trigger'],
    :host([appearance='plain']) [part='trigger'] {
      border-color: ButtonText;
    }
    [part~='tag'] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    :host(:disabled) [part='trigger'],
    :host(:disabled) [part~='tag'] {
      border-color: GrayText;
    }
    [part~='checkbox'] {
      background-color: Canvas;
      border-color: CanvasText;
      color: CanvasText;
    }
    [part~='node']:is([aria-selected='true'], [aria-checked='true'], [data-active])
      [part~='checkbox'],
    [part~='node']:where(:not([aria-disabled='true'])):is(:hover, :active)
      [part~='checkbox'] {
      background-color: Canvas;
      border-color: HighlightText;
      color: CanvasText;
    }
    [part~='checkbox--checked'],
    [part~='checkbox--indeterminate'],
    [part~='node']:is([aria-selected='true'], [aria-checked='true'], [data-active])
      [part~='checkbox--checked'],
    [part~='node']:is([aria-selected='true'], [aria-checked='true'], [data-active])
      [part~='checkbox--indeterminate'],
    [part~='node']:where(:not([aria-disabled='true'])):is(:hover, :active)
      [part~='checkbox--checked'],
    [part~='node']:where(:not([aria-disabled='true'])):is(:hover, :active)
      [part~='checkbox--indeterminate'] {
      forced-color-adjust: none;
      background-color: Highlight;
      border-color: HighlightText;
      color: HighlightText;
    }
    [part~='node']:is([aria-selected='true'], [aria-checked='true'], [data-active])
      :is([part='node-description'], [part='check-icon'], [part='toggle']),
    [part~='node']:where(:not([aria-disabled='true'])):is(:hover, :active)
      :is([part='node-description'], [part='check-icon'], [part='toggle']) {
      color: inherit;
    }
    [part~='node']:is([aria-selected='true'], [aria-checked='true'], [data-active])
      [part='toggle']:is(:hover, :active),
    [part~='node']:where(:not([aria-disabled='true'])):is(:hover, :active)
      [part='toggle']:is(:hover, :active) {
      color: inherit;
      background-color: transparent;
    }
  }
`];
