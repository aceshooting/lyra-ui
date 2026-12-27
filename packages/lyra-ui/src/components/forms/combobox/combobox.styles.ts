import { css, type CSSResultGroup } from 'lit';
import { dataStateRetryStyles } from '../../../internal/data-state-renderer.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import {
  formControlFieldTransition,
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextDirection,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import {
  formControlChrome,
  formControlLabelPlacement,
} from '../../../internal/form-control/chrome.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  activeTint,
  disabledControl,
  focusRing,
  formControlActionRow,
  formControlIconHitTarget,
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

export const styles: CSSResultGroup = [
  formControlTextDirection,
  formControlChrome,
  formControlLabelPlacement,
  formControlRequiredMarker,
  listboxControlCommon,
  listboxPopupStyles,
  dataStateRetryStyles,
  css`
    :host {
      display: block;
      --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block) var(--lr-space-s);
      --_lr-combobox-trigger-min-height: var(--lr-form-control-height);
      --_lr-combobox-font-size: var(--_lr-field-font-size, var(--lr-form-control-font-size));
      --_lr-combobox-tag-padding: var(--lr-size-0-1rem) var(--lr-size-0-4rem);
      --_lr-combobox-tag-font-size: var(--lr-font-size-sm);
      --_lr-combobox-expand-size: min(
        var(--lr-size-1-75rem),
        max(0px, calc(var(--lr-form-control-height) - 2 * var(--lr-form-control-padding-block) - 2 * var(--lr-border-width-thin)))
      );
      --_lr-combobox-gap: var(--lr-space-xs);
      --_lr-combobox-radius: var(--lr-form-control-radius);
      --_lr-combobox-fill: var(--lr-color-surface);
      --_lr-combobox-border-color: var(--lr-color-border);
      --_lr-combobox-text-color: inherit;
      --_lr-form-control-focus-shadow: var(
        --lr-form-control-focus-shadow,
        var(--lr-combobox-trigger-shadow, none)
      );
      --_lr-form-control-transition: var(--lr-form-control-transition, none);
      --_lr-unknown-value-border-style: var(--lr-combobox-unknown-value-border-style, dashed);
      --_lr-unknown-value-border-color: var(
        --lr-combobox-unknown-value-border-color,
        var(--lr-color-border)
      );
    }
    :host([pill]) {
      --_lr-combobox-radius: var(--lr-radius-pill);
    }
    :host([appearance='filled']) {
      --_lr-combobox-fill: var(--lr-color-surface-raised);
      --_lr-combobox-border-color: transparent;
    }
    :host([appearance='filled-outlined']) {
      --_lr-combobox-fill: var(--lr-color-surface-raised);
    }
    :host([appearance='plain']) {
      --_lr-combobox-fill: transparent;
      --_lr-combobox-border-color: transparent;
    }
    :host([appearance='accent']) {
      --_lr-combobox-fill: var(--lr-color-brand);
      --_lr-combobox-border-color: transparent;
      --_lr-combobox-text-color: var(--lr-color-on-brand);
    }
    :host([appearance='accent']) :is([part='start'], [part='end'], [part='expand-icon'], [part='clear-button'], [part='spinner'], [part='unknown-value']),
    :host([appearance='accent']) [part='combobox-input']::placeholder {
      color: inherit;
    }
    :host([appearance='accent']) [part='clear-button']:where(:not(:disabled)):hover {
      color: inherit;
      background: color-mix(in srgb, currentColor 16%, transparent);
      border-radius: var(--lr-radius);
    }
    :host([appearance='accent']) [part='clear-button']:where(:not(:disabled)):active {
      background: ${activeTint('currentColor')};
    }
    :host([appearance='accent']) [part~='tag'] {
      background: color-mix(in srgb, currentColor 20%, transparent);
      color: inherit;
    }

    :host([size='2xs']) {
      --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block) var(--lr-space-2xs);
      --_lr-combobox-tag-padding: 0 var(--lr-size-0-25rem);
      --_lr-combobox-tag-font-size: var(--lr-font-size-2xs);
      --_lr-combobox-expand-size: var(--lr-size-1rem);
    }
    :host([size='xs']) {
      --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block) var(--lr-space-xs);
      --_lr-combobox-tag-padding: 0 var(--lr-size-0-25rem);
      --_lr-combobox-tag-font-size: var(--lr-font-size-2xs);
      --_lr-combobox-expand-size: var(--lr-size-1rem);
    }
    :host([size='s']),
    :host([size='small']) {
      --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block) var(--lr-space-xs);
      --_lr-combobox-tag-padding: var(--lr-size-0-05rem) var(--lr-size-0-3125rem);
      --_lr-combobox-tag-font-size: var(--lr-font-size-xs);
      --_lr-combobox-expand-size: var(--lr-size-1-25rem);
    }
    :host([size='l']),
    :host([size='large']) {
      --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block) var(--lr-space-m);
      --_lr-combobox-tag-padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
      --_lr-combobox-tag-font-size: var(--lr-font-size-md-sm);
    }
    :host([size='xl']) {
      --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block) var(--lr-space-l);
      --_lr-combobox-tag-padding: var(--lr-size-0-25rem) var(--lr-size-0-625rem);
      --_lr-combobox-tag-font-size: var(--lr-font-size-m);
    }

    [part='combobox'] {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--lr-combobox-gap, var(--_lr-combobox-gap));
      inline-size: 100%;
      min-block-size: var(
        --lr-combobox-trigger-height,
        var(--lr-combobox-trigger-min-height, var(--_lr-combobox-trigger-min-height))
      );
      block-size: var(--lr-combobox-trigger-height, auto);
      padding: var(--lr-combobox-trigger-padding, var(--_lr-combobox-trigger-padding));
      border: var(--lr-border-width-thin) solid
        var(--lr-combobox-border-color, var(--_lr-combobox-border-color));
      border-radius: var(--lr-combobox-radius, var(--_lr-combobox-radius));
      background: var(--lr-combobox-fill, var(--_lr-combobox-fill));
      color: var(--lr-combobox-color, var(--_lr-combobox-text-color));
      font-family: var(--lr-combobox-font-family, inherit);
      font-size: var(--lr-combobox-font-size, var(--_lr-combobox-font-size));
      box-shadow: var(--lr-combobox-trigger-shadow, none);
      cursor: text;
      ${formControlFieldTransition}
    }
    [part='combobox']:focus-within {
      border-color: var(--lr-combobox-open-border-color, var(--lr-color-brand));
      outline: var(--lr-border-width-medium) solid transparent;
      ${formControlFocusHalo}
    }
    :host(:disabled) [part='combobox'] {
      ${disabledControl}
    }

    .control-contents,
    [part='tags'] {
      display: contents;
    }

    [part~='tag'] {
      display: inline-flex;
      min-inline-size: 0;
      max-inline-size: min(100%, var(--tag-max-size, var(--lr-size-12rem)));
      align-items: center;
      gap: var(--lr-space-xs);
      padding: var(--lr-combobox-tag-padding, var(--_lr-combobox-tag-padding));
      font-size: var(--lr-combobox-tag-font-size, var(--_lr-combobox-tag-font-size));
      background: var(--lr-combobox-tag-bg, var(--lr-color-brand-quiet));
      color: var(--lr-combobox-tag-color, var(--lr-color-text));
      border-radius: var(--lr-combobox-tag-radius, var(--lr-radius));
    }

    [part='unknown-value'] {
      flex: 0 0 auto;
      white-space: nowrap;
    }

    [part~='tag__remove-button'] {
      flex: 0 0 auto;
      display: inline-flex;
      ${iconHitTarget}
      margin: 0;
      border: none;
      border-radius: var(--lr-combobox-tag-radius, var(--lr-radius));
      background: none;
      cursor: pointer;
      color: inherit;
      padding: 0;
      font: inherit;
      font-size: var(--lr-font-size-m);
      ${interactiveTransition}
      ${iconCentring}
    }

    [part='combobox-input'] {
      flex: 1 1 var(--lr-size-6ch);
      min-inline-size: var(--lr-size-4ch);
      padding-block: 0;
      border: none;
      outline: none;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: var(--lr-combobox-input-text-align, start);
    }
    :host(:not([dir='auto' i]):dir(ltr)) input[part='combobox-input'][dir='auto'] {
      text-align: var(--lr-combobox-input-text-align, left);
    }
    :host(:not([dir='auto' i]):dir(rtl)) input[part='combobox-input'][dir='auto'] {
      text-align: var(--lr-combobox-input-text-align, right);
    }
    [part='combobox-input']::placeholder {
      color: var(--lr-color-text-quiet);
    }

    .clear-action {
      ${formControlActionRow}
    }
    [part='clear-button'],
    [part='expand-icon'] {
      flex: 0 0 auto;
      display: inline-flex;
      border: none;
      background: none;
      color: var(--lr-color-text-quiet);
      padding: var(--lr-space-xs);
      ${iconCentring}
    }
    [part='expand-icon'] {
      min-inline-size: min(
        var(--lr-icon-button-size),
        var(--lr-combobox-expand-size, var(--_lr-combobox-expand-size))
      );
      min-block-size: min(
        var(--lr-icon-button-size),
        var(--lr-combobox-expand-size, var(--_lr-combobox-expand-size))
      );
      padding: 0;
    }
    [part='clear-button'] {
      cursor: pointer;
      ${interactiveTransition}
      font: inherit;
      ${formControlIconHitTarget}
      ${iconCentring}
    }

    [part='spinner'] {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: var(--lr-size-1em);
      block-size: var(--lr-size-1em);
      color: var(--lr-color-text-quiet);
      animation: var(--_lr-motion-animation, lr-combobox-spin var(--lr-duration-ambient) var(--lr-easing-linear) infinite);
    }
    [part='spinner'] svg {
      inline-size: 100%;
      block-size: 100%;
    }
    @keyframes lr-combobox-spin {
      to {
        transform: rotate(360deg);
      }
    }

    [part='clear-button']:where(:not(:disabled)):hover {
      color: var(--lr-color-text);
    }
    [part='clear-button']:where(:not(:disabled)):active {
      background: ${activeFill('var(--lr-color-surface)')};
      border-radius: var(--lr-radius);
    }
    [part~='tag__remove-button']:where(:not(:disabled)):hover {
      background: color-mix(in srgb, currentColor 16%, transparent);
    }
    [part~='tag__remove-button']:where(:not(:disabled)):active {
      background: ${activeTint('currentColor')};
    }
    [part='clear-button']:disabled,
    [part~='tag__remove-button']:disabled {
      cursor: default;
    }
    :host(:disabled) [part='clear-button'],
    :host(:disabled) [part~='tag__remove-button'] {
      cursor: not-allowed;
    }
    [part='clear-button']:focus-visible,
    [part~='tag__remove-button']:focus-visible {
      ${focusRing}
    }

    [part='listbox'] {
      position: fixed;
      font-family: var(--lr-combobox-font-family, inherit);
      box-shadow: var(--lr-combobox-shadow, var(--lr-overlay-shadow-anchored, var(--lr-shadow-m)));
      visibility: hidden;
      opacity: 0;
      transform: var(--_lr-motion-transform, translateY(var(--lr-size-neg-0-25rem)));
      --_lr-combobox-popup-transition: var(--_lr-motion-transition, var(--hide-duration, var(--lr-transition-fast)));
      transition: opacity var(--_lr-combobox-popup-transition),
        transform var(--_lr-combobox-popup-transition),
        visibility var(--_lr-combobox-popup-transition);
    }
    [part='option'] {
      cursor: pointer;
      ${interactiveTransition}
    }
    [part='option'],
    .group-label,
    .loading,
    .empty,
    .source-error {
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
    :host([open]) [part='listbox'][data-positioned] {
      visibility: visible;
      opacity: 1;
      transform: none;
      --_lr-combobox-popup-transition: var(--_lr-motion-transition, var(--show-duration, var(--lr-transition-fast)));
    }

    [part='option'][aria-selected='true'] {
      background: var(--lr-combobox-option-selected-bg, transparent);
      border-color: var(--lr-combobox-option-selected-border-color, var(--lr-color-brand));
      color: var(--lr-combobox-option-selected-color, var(--lr-color-brand));
      font-weight: var(--lr-combobox-option-selected-font-weight, var(--lr-font-weight-semibold));
    }
    [part='option']:where(:not([aria-disabled='true'])):hover,
    [part='option'][data-active] {
      background: var(--lr-combobox-option-active-bg, var(--lr-color-brand-quiet));
    }
    [part='option']:where(:not([aria-disabled='true'])):active {
      background: ${activeFill('var(--lr-combobox-option-active-bg, var(--lr-color-brand-quiet))')};
    }

    [part='option-icon'] {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: 0 0 auto;
      color: var(--lr-color-text-quiet);
    }
    [part='option-badge'] {
      flex: 0 0 auto;
      padding: 0 var(--lr-space-xs);
      border-radius: var(--lr-radius-pill);
      background: var(--lr-combobox-option-badge-bg, var(--lr-color-brand-quiet));
      color: var(--lr-color-text);
      font-size: var(--lr-font-size-xs);
    }
    [part='option-overflow'],
    [part='option-html-fallback'],
    .loading {
      padding: var(--lr-space-s) var(--lr-space-m);
      font-size: var(--lr-font-size-sm);
      color: var(--lr-color-text-quiet);
    }
    .empty {
      padding: var(--lr-space-m);
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-md-sm);
    }
    [part='source-error-row'] {
      padding: var(--lr-space-xs) var(--lr-space-s);
    }
  `,
  listboxOptionChrome,
  listboxUnknownValueStyles,
  forcedColorsInteractiveOutline('[part="clear-button"]:not(:disabled), [part~="tag__remove-button"]:not(:disabled)'),
  css`
    @media (forced-colors: active) {
      :host(:is([appearance='filled'], [appearance='accent'], [appearance='plain'])) [part='combobox'] {
        border-color: ButtonText;
      }
      [part~='tag']:not([data-unknown-value]),
      [part='option-badge'] {
        border: var(--lr-border-width-thin) solid CanvasText;
      }
      :host(:disabled) :is([part='combobox'], [part~='tag']) {
        border-color: GrayText;
      }
      [part='option']:is([aria-selected='true'], [data-active], :hover, :active):where(:not([aria-disabled='true'])),
      [part='option']:is([aria-selected='true'], [data-active]):is(:hover, :active):not([aria-disabled='true']) {
        forced-color-adjust: none;
        background-color: Highlight;
        border-color: Highlight;
        color: HighlightText;
      }
      [part='option']:is([aria-selected='true'], [data-active], :hover, :active):where(:not([aria-disabled='true'])) :is([part='option-sub'], [part='option-icon']),
      [part='option'][aria-disabled='true'] :is([part='option-sub'], [part='option-icon']) {
        color: inherit;
      }
      [part='option']:is([aria-selected='true'], [data-active], :hover, :active):where(:not([aria-disabled='true'])) [part='option-badge'] {
        background: Canvas;
        color: CanvasText;
        border-color: HighlightText;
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
      [part='option'][aria-disabled='true'] [part='option-badge'] {
        background: Canvas;
        color: GrayText;
        border-color: GrayText;
      }
    }
  `,
  formControlInvalidBorder(css`[part='combobox']`),
  formControlTouchFontFloor(css`[part='combobox-input']`),
  listboxGlassStyles,
];
