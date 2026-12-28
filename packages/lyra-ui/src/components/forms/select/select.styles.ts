import { css, type CSSResultGroup } from 'lit';
import {
  formControlFieldTransition,
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import {
  formControlChrome,
  formControlLabelPlacement,
} from '../../../internal/form-control/chrome.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  focusRingOutlineFrom,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import {
  listboxControlCommon,
  listboxGlassStyles,
  listboxOptionChrome,
  listboxPopupStyles,
  listboxUnknownValueStyles,
} from '../../../internal/listbox-field.styles.js';
import { anchoredPopupOpen, anchoredPopupReveal } from '../../../internal/overlay-surface.styles.js';

export const styles: CSSResultGroup = [
  formControlChrome,
  formControlLabelPlacement,
  formControlRequiredMarker,
  listboxControlCommon,
  listboxPopupStyles,
  css`
    :host {
      display: block;
      --_lr-select-trigger-padding: var(--lr-form-control-padding-block)
        var(--lr-form-control-padding-inline);
      --_lr-select-trigger-min-height: var(--lr-form-control-height);
      --_lr-select-font-size: var(--_lr-field-font-size, var(--lr-form-control-font-size));
      --_lr-select-expand-size: min(
        var(--lr-size-1-75rem),
        max(0px, calc(var(--lr-form-control-height) - 2 * var(--lr-form-control-padding-block) - 2 * var(--lr-border-width-thin)))
      );
      --_lr-select-gap: var(--lr-space-xs);
      --_lr-select-radius: var(--lr-form-control-radius);
      --_lr-select-tag-padding: var(--lr-size-0-1rem) var(--lr-size-0-4rem);
      --_lr-select-tag-font-size: var(--lr-font-size-sm);
      --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
      --_lr-form-control-transition: var(
        --_lr-motion-transition,
        var(--lr-form-control-transition, none)
      );
    }
    [part~='tag'],
    [part~='option'] {
      --_lr-unknown-value-border-style: var(--lr-select-unknown-value-border-style, dashed);
      --_lr-unknown-value-border-color: var(
        --lr-select-unknown-value-border-color,
        var(--lr-color-border)
      );
    }
    :host([size='2xs']),
    :host([size='xs']) {
      --_lr-select-expand-size: var(--lr-size-1rem);
      --_lr-select-tag-padding: 0 var(--lr-size-0-25rem);
      --_lr-select-tag-font-size: var(--lr-font-size-2xs);
    }
    :host([size='s']),
    :host([size='small']) {
      --_lr-select-expand-size: var(--lr-size-1-25rem);
      --_lr-select-tag-padding: var(--lr-size-0-05rem) var(--lr-size-0-3125rem);
      --_lr-select-tag-font-size: var(--lr-font-size-xs);
    }
    :host([size='l']),
    :host([size='large']) {
      --_lr-select-tag-padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
      --_lr-select-tag-font-size: var(--lr-font-size-md-sm);
    }
    :host([size='xl']) {
      --_lr-select-tag-padding: var(--lr-size-0-25rem) var(--lr-size-0-625rem);
      --_lr-select-tag-font-size: var(--lr-font-size-m);
    }

    [part='form-control'] {
      inline-size: 100%;
      min-inline-size: 0;
    }

    :host([pill]) {
      --_lr-select-radius: var(--lr-radius-pill);
    }
    :host([filled]) [part='trigger'] {
      background: var(--lr-select-trigger-fill, var(--lr-color-surface-raised));
      border-color: var(--lr-select-trigger-border-color, transparent);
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
      gap: var(--lr-select-gap, var(--_lr-select-gap));
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: var(
        --lr-select-trigger-height,
        var(--lr-select-trigger-min-height, var(--_lr-select-trigger-min-height))
      );
      block-size: var(--lr-select-trigger-height, auto);
      padding: var(--lr-select-trigger-padding, var(--_lr-select-trigger-padding));
      border: var(--lr-border-width-thin) solid
        var(--lr-select-trigger-border-color, var(--lr-color-border));
      border-radius: var(--lr-select-radius, var(--_lr-select-radius));
      background: var(--lr-select-trigger-fill, var(--lr-color-surface));
      color: inherit;
      font: inherit;
      font-family: var(--lr-select-font-family, inherit);
      font-size: var(--lr-select-font-size, var(--_lr-select-font-size));
      text-align: start;
      cursor: pointer;
      ${formControlFieldTransition}
    }
    [part='trigger']:focus-visible {
      ${focusRing}
      ${focusRingOutlineFrom('--lr-form-control-focus-outline')}
    }
    @media (forced-colors: active) {
      [part='trigger']:focus-visible {
        ${focusRing}
      }
    }
    [part='trigger']:focus {
      ${formControlFocusHalo}
    }
    :where([part='trigger']):hover:where(:not(:disabled)) {
      background: var(--lr-select-trigger-hover-bg, var(--lr-color-brand-quiet));
      border-color: var(
        --lr-select-trigger-hover-border-color,
        var(--lr-select-trigger-border-color, var(--lr-color-border))
      );
    }
    :where([part='trigger']):active:where(:not(:disabled)) {
      background: var(
        --lr-select-trigger-active-bg,
        ${activeFill('var(--lr-select-trigger-hover-bg, var(--lr-color-brand-quiet))')}
      );
    }

    :host([appearance='filled']) [part='trigger'] {
      background: var(--lr-select-trigger-fill, var(--lr-color-surface-raised));
      border-color: var(--lr-select-trigger-border-color, transparent);
    }
    :host([appearance='filled-outlined']) [part='trigger'] {
      background: var(--lr-select-trigger-fill, var(--lr-color-surface-raised));
    }
    :host([appearance='plain']) [part='trigger'] {
      background: var(--lr-select-trigger-fill, transparent);
      border-color: var(--lr-select-trigger-border-color, transparent);
    }
    :host([appearance='accent']) [part='trigger'] {
      background: var(--lr-select-trigger-fill, var(--lr-color-brand));
      border-color: var(--lr-select-trigger-border-color, transparent);
      color: var(--lr-color-on-brand);
    }
    :host([appearance='accent']) [part='trigger'] :is(.trigger-label[data-placeholder], [part='expand-icon'], [part='start'], [part='end']) {
      color: inherit;
    }
    :host([appearance='accent']) [part~='tag'] {
      background: color-mix(in srgb, currentColor 20%, transparent);
      color: var(--lr-select-tag-color, var(--lr-color-on-brand));
    }
    :host([appearance='accent']) :is([part~='tag__remove-button'], [part='clear-button']),
    :host([appearance='accent']) :is([part~='tag__remove-button'], [part='clear-button']):hover:where(:not(:disabled)),
    :host([appearance='accent']) [part='clear-button']:active:where(:not(:disabled)),
    :host([appearance='accent']) [part='trigger'] [part='unknown-value'] {
      color: var(--lr-color-on-brand);
    }
    :host([appearance='accent']) [part='clear-button']:hover:where(:not(:disabled)) {
      background: color-mix(in srgb, currentColor 16%, transparent);
    }
    :host([appearance='accent']) [part='clear-button']:active:where(:not(:disabled)) {
      background: ${activeFill('color-mix(in srgb, currentColor 16%, transparent)')};
    }

    :host(:is([appearance='filled'], [appearance='filled-outlined'], [filled], [appearance='plain']))
      :where([part='trigger']):hover:where(:not(:disabled)) {
      background: var(--lr-select-trigger-hover-bg, var(--lr-color-brand-quiet));
      border-color: var(
        --lr-select-trigger-hover-border-color,
        var(--lr-select-trigger-border-color, transparent)
      );
    }
    :host([appearance='filled-outlined']) :where([part='trigger']):hover:where(:not(:disabled)) {
      border-color: var(
        --lr-select-trigger-hover-border-color,
        var(--lr-select-trigger-border-color, var(--lr-color-border))
      );
    }
    :host(:is([appearance='filled'], [appearance='filled-outlined'], [filled], [appearance='plain']))
      :where([part='trigger']):active:where(:not(:disabled)) {
      background: var(
        --lr-select-trigger-active-bg,
        ${activeFill('var(--lr-select-trigger-hover-bg, var(--lr-color-brand-quiet))')}
      );
    }
    :host([appearance='accent']) :where([part='trigger']):hover:where(:not(:disabled)) {
      background: var(
        --lr-select-trigger-hover-bg,
        ${hoverFill('var(--lr-select-trigger-fill, var(--lr-color-brand))')}
      );
      border-color: var(
        --lr-select-trigger-hover-border-color,
        var(--lr-select-trigger-border-color, transparent)
      );
    }
    :host([appearance='accent']) :where([part='trigger']):active:where(:not(:disabled)) {
      background: var(
        --lr-select-trigger-active-bg,
        ${activeFill('var(--lr-select-trigger-hover-bg, var(--lr-select-trigger-fill, var(--lr-color-brand)))')}
      );
    }
    :host([open]) [part='trigger'] {
      border-color: var(--lr-select-open-border-color, var(--lr-color-brand));
      box-shadow: var(--lr-select-open-shadow, var(--_lr-form-control-focus-shadow, none));
    }
    :host(:disabled) [part='trigger'] {
      ${disabledControl}
    }

    [part='start'],
    [part='end'] {
      pointer-events: none;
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
        var(--lr-border-width-thin) + var(--lr-form-control-padding-inline) + var(--_lr-select-start-inset, 0px)
      );
      margin-inline-end: calc(
        var(--lr-select-expand-size, var(--_lr-select-expand-size)) + var(--lr-border-width-thin) +
          var(--lr-form-control-padding-inline) + var(--_lr-select-end-inset, 0px)
      );
      padding-block: var(--lr-form-control-padding-block);
      pointer-events: none;
    }
    [part~='tag'] {
      display: inline-flex;
      align-items: center;
      max-inline-size: min(100%, var(--tag-max-size, var(--lr-size-12rem)));
      padding: var(--lr-select-tag-padding, var(--_lr-select-tag-padding));
      border-radius: var(--lr-select-tag-radius, var(--lr-radius));
      background: var(--lr-select-tag-bg, var(--lr-color-brand-quiet));
      color: var(--lr-select-tag-color, var(--lr-color-text));
      font-size: var(--lr-select-tag-font-size, var(--_lr-select-tag-font-size));
      line-height: var(--lr-line-height-none);
      pointer-events: auto;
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
      ${interactiveTransition}
      ${iconCentring}
    }
    [part~='tag__remove-button']:hover:where(:not(:disabled)) {
      color: var(--lr-color-text);
      background: var(--lr-select-tag-remove-hover-bg, color-mix(in srgb, currentColor 16%, transparent));
    }
    [part~='tag__remove-button']:active:where(:not(:disabled)) {
      background: ${activeFill('var(--lr-select-tag-remove-hover-bg, color-mix(in srgb, currentColor 16%, transparent))')};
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
      ${iconHitTarget}
      padding: var(--lr-space-2xs);
      border: none;
      border-radius: var(--lr-select-radius, var(--_lr-select-radius));
      background: none;
      color: var(--lr-color-text-quiet);
      font: inherit;
      line-height: var(--lr-line-height-none);
      cursor: pointer;
      ${interactiveTransition}
      ${iconCentring}
    }
    .control[data-clearable] > [part='tags'] {
      margin-inline-end: calc(
        var(--lr-select-expand-size, var(--_lr-select-expand-size)) +
          var(--lr-icon-button-size) + var(--lr-border-width-thin) + var(--_lr-select-end-inset, 0px)
      );
    }
    .control[data-clearable] [part='trigger'] {
      padding-inline-end: var(--lr-icon-button-size);
    }
    [part='clear-button']:hover:where(:not(:disabled)) {
      color: var(--lr-color-text);
    }
    [part='clear-button']:active:where(:not(:disabled)) {
      color: var(--lr-color-text);
      background: ${activeFill('var(--lr-color-surface)')};
    }
    [part='clear-button']:focus-visible {
      ${focusRing}
    }
    [part='clear-button']:disabled {
      ${disabledControl}
    }

    [part='expand-icon'] {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--lr-color-text-quiet);
      min-inline-size: min(
        var(--lr-icon-button-size),
        var(--lr-select-expand-size, var(--_lr-select-expand-size))
      );
      min-block-size: min(
        var(--lr-icon-button-size),
        var(--lr-select-expand-size, var(--_lr-select-expand-size))
      );
      line-height: var(--lr-line-height-none);
    }

    [part='listbox'] {
      position: absolute;
      font-family: var(--lr-select-font-family, inherit);
      ${anchoredPopupReveal}
      --_lr-select-popup-transition: var(
        --_lr-motion-duration,
        var(--hide-duration, var(--lr-transition-fast))
      );
      transition: opacity var(--_lr-select-popup-transition),
        transform var(--_lr-select-popup-transition),
        visibility var(--_lr-select-popup-transition);
    }
    :host([hoist]) [part='listbox'] {
      position: fixed;
    }
    :host([open]) [part='listbox'][data-positioned] {
      ${anchoredPopupOpen}
      --_lr-select-popup-transition: var(
        --_lr-motion-duration,
        var(--show-duration, var(--lr-transition-fast))
      );
    }
    :host(:disabled) [part='listbox'] {
      visibility: hidden;
      opacity: 0;
      pointer-events: none;
      transition: none;
    }

    [part='option'] {
      min-inline-size: 0;
      max-inline-size: 100%;
      font-size: var(--lr-select-option-font-size, inherit);
      cursor: pointer;
      ${interactiveTransition}
    }
    :host(:where([size='2xs'], [size='xs'], [size='s'], [size='small'], [size='l'], [size='large'], [size='xl'])) [part='option'] {
      font-size: var(--lr-select-option-font-size, var(--lr-form-control-font-size));
    }

    [part='option'][aria-selected='true'] {
      background: var(--lr-select-option-selected-bg, transparent);
      border-color: var(--lr-select-option-selected-border-color, var(--lr-color-brand));
      color: var(--lr-select-option-selected-color, var(--lr-color-brand));
      font-weight: var(--lr-select-option-selected-font-weight, var(--lr-font-weight-semibold));
    }
    [part='option']:where(:not([aria-disabled='true'])):hover,
    [part='option'][data-active] {
      background: var(--lr-select-option-active-bg, var(--lr-color-brand-quiet));
    }
    [part='option']:where(:not([aria-disabled='true'])):active {
      background: ${activeFill('var(--lr-select-option-active-bg, var(--lr-color-brand-quiet))')};
    }

    [part='option-badge'] {
      flex: 0 0 auto;
      margin-inline-start: auto;
      padding: 0 var(--lr-space-xs);
      border-radius: var(--lr-radius-pill);
      background: var(--lr-select-option-badge-bg, var(--lr-color-brand-quiet));
      color: var(--lr-color-text);
      font-size: var(--lr-font-size-xs);
      font-style: normal;
    }

    .virtual-spacer {
      flex: 0 0 auto;
      pointer-events: none;
    }

    [part='option-label'] {
      max-inline-size: 100%;
      overflow-wrap: anywhere;
    }
    [part='option-sub'],
    .group-label {
      overflow-wrap: anywhere;
    }
  `,
  listboxOptionChrome,
  listboxUnknownValueStyles,
  css`
    @media (forced-colors: active) {
      :host(:is([filled], [appearance='filled'], [appearance='accent'], [appearance='plain'])) [part='trigger'] {
        border-color: ButtonText;
      }
      [part~='tag']:not([data-unknown-value]),
      [part='option-badge'] {
        border: var(--lr-border-width-thin) solid CanvasText;
      }
      [part='option']:is([aria-selected='true'], [data-active]):where(:not([aria-disabled='true'])) [part='option-badge'],
      [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active) [part='option-badge'] {
        background: Canvas;
        color: CanvasText;
        border-color: HighlightText;
      }
      [part='option']:is([aria-selected='true'], [data-active]):where(:not([aria-disabled='true'])) [part='unknown-value'],
      [part='option']:where(:not([aria-disabled='true'])):is(:hover, :active) [part='unknown-value'],
      [part='option'][aria-disabled='true'] [part='unknown-value'] {
        color: inherit;
      }
      [part='option'][aria-disabled='true'] [part='option-badge'] {
        background: Canvas;
        color: GrayText;
        border-color: GrayText;
      }
      :host(:disabled) :is([part='trigger'], [part~='tag']) {
        border-color: GrayText;
      }
      :host(:disabled) :is([part~='tag'], [part~='tag__remove-button'], [part='clear-button']),
      :host(:disabled) [part='trigger'] [part='unknown-value'] {
        background-color: Canvas;
        color: GrayText;
      }
    }
  `,
  formControlInvalidBorder(css`[part='trigger']`),
  formControlTouchFontFloor(
    css`[part='trigger']`,
    css`var(--lr-select-font-size, var(--_lr-select-font-size))`,
  ),
  listboxGlassStyles,
];
