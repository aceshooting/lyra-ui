import { css, type CSSResultGroup } from 'lit';
import { emptyStateStyles, limitNoticeStyles } from '../../../internal/data-state-renderer.styles.js';
import {
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextDirection,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import {
  formControlChrome,
  formControlLabelPlacement,
} from '../../../internal/form-control/chrome.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  focusRingInset,
  hoverFill,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import {
  listboxControlCommon,
  listboxGlassStyles,
} from '../../../internal/listbox-field.styles.js';
import {
  anchoredPopupOpen,
  anchoredPopupReveal,
  overlaySurfaceControlEdge,
  overlaySurfaceFill,
} from '../../../internal/overlay-surface.styles.js';
import { pickerLoadRetryStyles } from '../../../internal/picker-chrome.styles.js';

export const styles: CSSResultGroup = [
  formControlTextDirection,
  formControlChrome,
  formControlLabelPlacement,
  formControlRequiredMarker,
  limitNoticeStyles,
  emptyStateStyles,
  listboxControlCommon,
  pickerLoadRetryStyles,
  css`
    :host {
      ${blockHost}
      --_lr-locale-picker-trigger-padding-default: var(--lr-space-xs) var(--lr-space-s);
      --_lr-locale-picker-trigger-min-height-default: var(--lr-form-control-height);
      --_lr-locale-picker-font-size-default: var(--lr-form-control-font-size);
      --_lr-locale-picker-expand-size-default: var(--lr-size-1-75rem);
      --_lr-locale-picker-gap-default: var(--lr-space-xs);
      --_lr-locale-picker-radius-default: var(--lr-form-control-radius);
    }
    :host([size='2xs']) {
      --_lr-locale-picker-trigger-padding-default: var(--lr-size-0-0625rem) var(--lr-space-2xs);
      --_lr-locale-picker-expand-size-default: var(--lr-size-1rem);
    }
    :host([size='xs']) {
      --_lr-locale-picker-trigger-padding-default: var(--lr-size-0-125rem) var(--lr-space-xs);
      --_lr-locale-picker-expand-size-default: var(--lr-size-1rem);
    }
    :host([size='s']),
    :host([size='small']) {
      --_lr-locale-picker-trigger-padding-default: var(--lr-space-xs) var(--lr-space-xs);
      --_lr-locale-picker-expand-size-default: var(--lr-size-1-25rem);
    }
    :host([size='l']),
    :host([size='large']) {
      --_lr-locale-picker-trigger-padding-default: var(--lr-space-s) var(--lr-space-m);
    }
    :host([size='xl']) {
      --_lr-locale-picker-trigger-padding-default: var(--lr-space-m) var(--lr-space-l);
    }

    [part='trigger'] {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--lr-locale-picker-gap, var(--_lr-locale-picker-gap-default));
      inline-size: 100%;
      min-block-size: var(
        --lr-locale-picker-trigger-height,
        var(--lr-locale-picker-trigger-min-height, var(--_lr-locale-picker-trigger-min-height-default))
      );
      block-size: var(--lr-locale-picker-trigger-height, auto);
      padding: var(--lr-locale-picker-trigger-padding, var(--_lr-locale-picker-trigger-padding-default));
      border: var(--lr-border-width-thin) solid
        var(--lr-locale-picker-trigger-border-color, var(--lr-color-border));
      border-radius: var(
        --lr-locale-picker-trigger-radius,
        var(--lr-locale-picker-radius, var(--_lr-locale-picker-radius-default))
      );
      background: var(--lr-locale-picker-trigger-fill, var(--lr-color-surface));
      color: var(--lr-locale-picker-color, inherit);
      font: inherit;
      font-family: var(--lr-locale-picker-font-family, inherit);
      font-size: var(--lr-locale-picker-font-size, var(--_lr-locale-picker-font-size-default));
      box-shadow: var(--lr-locale-picker-trigger-shadow, none);
      /* Resolved here, like the plain paint below, so a value set through ::part() counts. */
      --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, var(--lr-locale-picker-trigger-shadow, none));
      text-align: start;
      cursor: pointer;
      ${interactiveTransition}
    }
    [part='trigger']:focus-visible {
      ${focusRing}
    }
    [part='trigger']:focus {
      ${formControlFocusHalo}
    }
    [part='trigger']:where(.flag-only) {
      --_lr-locale-picker-compact-size: max(
        var(--lr-size-24px),
        var(--lr-locale-picker-trigger-height, var(--lr-locale-picker-trigger-min-height, var(--_lr-locale-picker-trigger-min-height-default)))
      );
      inline-size: var(--_lr-locale-picker-compact-size);
      block-size: var(--_lr-locale-picker-compact-size);
      min-inline-size: min(var(--lr-icon-button-size), var(--_lr-locale-picker-compact-size));
      min-block-size: min(var(--lr-icon-button-size), var(--_lr-locale-picker-compact-size));
      justify-content: center;
      padding: var(--lr-locale-picker-trigger-padding, 0);
    }
    /* Without its flag the square would be blank, so the label shows. */
    [part='trigger'].flag-only:where(:has(> :is([data-error], [data-unresolved]))) {
      inline-size: auto;
      padding-inline: var(--lr-space-s);
    }
    [part='trigger-flag']:where([data-error], [data-unresolved]) + .sr-only {
      position: static;
      inline-size: auto;
      block-size: auto;
      clip-path: none;
    }
    :where([part='trigger']):hover:where(:not(:disabled)) {
      background: var(--lr-locale-picker-trigger-hover-bg, var(--lr-color-brand-quiet));
      border-color: var(
        --lr-locale-picker-trigger-hover-border-color,
        var(--lr-locale-picker-trigger-border-color, var(--lr-color-border))
      );
    }
    :where([part='trigger']):active:where(:not(:disabled)) {
      background: ${activeFill('var(--lr-locale-picker-trigger-hover-bg, var(--lr-color-brand-quiet))')};
    }

    :host([appearance='filled']) [part='trigger'] {
      background: var(--lr-locale-picker-trigger-fill, var(--lr-color-surface-raised));
      border-color: var(--lr-locale-picker-trigger-border-color, transparent);
    }
    :host([appearance='filled-outlined']) [part='trigger'] {
      background: var(--lr-locale-picker-trigger-fill, var(--lr-color-surface-raised));
    }
    :host([appearance='accent']) [part='trigger'] {
      background: var(--lr-locale-picker-trigger-fill, var(--lr-color-brand));
      border-color: var(--lr-locale-picker-trigger-border-color, transparent);
      color: var(--lr-locale-picker-color, var(--lr-color-on-brand));
    }
    :host([appearance='accent']) [part='trigger'] [part='expand-icon'] {
      color: inherit;
    }
    :host([appearance='plain']) [part='trigger'] {
      --_lr-locale-picker-plain-base: var(--lr-locale-picker-trigger-fill, var(--lr-icon-button-bg, var(--lr-color-surface)));
      --_lr-locale-picker-plain-fill: var(--lr-locale-picker-trigger-fill, var(--lr-icon-button-bg, transparent));
      --_lr-locale-picker-plain-edge: var(--lr-locale-picker-trigger-border-color, transparent);
      --_lr-locale-picker-plain-hover-fill: var(
        --lr-locale-picker-trigger-hover-bg,
        var(--lr-icon-button-hover-bg, ${hoverFill('var(--_lr-locale-picker-plain-base)')})
      );
      --_lr-locale-picker-plain-hover-edge: var(
        --lr-locale-picker-trigger-hover-border-color,
        var(--_lr-locale-picker-plain-edge)
      );
      --_lr-locale-picker-plain-active-fill: var(
        --lr-icon-button-active-bg,
        ${activeFill('var(--lr-locale-picker-trigger-hover-bg, var(--lr-icon-button-hover-bg, var(--_lr-locale-picker-plain-base)))')}
      );
      background: var(--_lr-locale-picker-plain-fill);
      border-color: var(--_lr-locale-picker-plain-edge);
    }
    :host(:is([appearance='filled'], [appearance='filled-outlined']))
      :where([part='trigger']):hover:where(:not(:disabled)) {
      background: var(--lr-locale-picker-trigger-hover-bg, var(--lr-color-brand-quiet));
      border-color: var(
        --lr-locale-picker-trigger-hover-border-color,
        var(--lr-locale-picker-trigger-border-color, transparent)
      );
    }
    :host([appearance='filled-outlined']) :where([part='trigger']):hover:where(:not(:disabled)) {
      border-color: var(
        --lr-locale-picker-trigger-hover-border-color,
        var(--lr-locale-picker-trigger-border-color, var(--lr-color-border))
      );
    }
    :host(:is([appearance='filled'], [appearance='filled-outlined']))
      :where([part='trigger']):active:where(:not(:disabled)) {
      background: ${activeFill('var(--lr-locale-picker-trigger-hover-bg, var(--lr-color-brand-quiet))')};
    }
    :host([appearance='accent']) :where([part='trigger']):hover:where(:not(:disabled)) {
      background: var(--lr-locale-picker-trigger-hover-bg, ${hoverFill('var(--lr-locale-picker-trigger-fill, var(--lr-color-brand))')});
      border-color: var(
        --lr-locale-picker-trigger-hover-border-color,
        var(--lr-locale-picker-trigger-border-color, transparent)
      );
    }
    :host([appearance='accent']) :where([part='trigger']):active:where(:not(:disabled)) {
      background: ${activeFill('var(--lr-locale-picker-trigger-hover-bg, var(--lr-locale-picker-trigger-fill, var(--lr-color-brand)))')};
    }
    :host([appearance='plain']) :where([part='trigger']):hover:where(:not(:disabled)) {
      background: var(--_lr-locale-picker-plain-hover-fill);
      border-color: var(--_lr-locale-picker-plain-hover-edge);
    }
    :host([appearance='plain']) :where([part='trigger']):active:where(:not(:disabled)) {
      background: var(--_lr-locale-picker-plain-active-fill);
    }
    :host([open]) [part='trigger'] {
      border-color: var(--lr-locale-picker-open-border-color, var(--lr-color-brand));
      ${formControlFocusHalo}
    }
    :host(:disabled) [part='trigger'] {
      ${disabledControl}
    }

    [part='trigger-flag'] {
      flex: 0 0 auto;
      font-size: var(--lr-locale-picker-trigger-flag-size, inherit);
    }

    [part='expand-icon'] {
      flex: 0 0 auto;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--lr-color-text-quiet);
      min-inline-size: min(var(--lr-icon-button-size), var(--lr-locale-picker-expand-size, var(--_lr-locale-picker-expand-size-default)));
      min-block-size: min(var(--lr-icon-button-size), var(--lr-locale-picker-expand-size, var(--_lr-locale-picker-expand-size-default)));
      line-height: var(--lr-line-height-none);
    }

    [part='listbox'] {
      position: fixed;
      z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
      max-block-size: min(var(--lr-size-18rem), var(--lr-positioner-available-block-size, var(--lr-size-18rem)));
      overflow-block: auto;
      overflow-inline: hidden;
      inline-size: max-content;
      min-inline-size: min(
        var(--lr-locale-picker-listbox-min-inline-size, var(--lr-size-12rem)),
        var(--lr-popover-viewport-clamp),
        var(--lr-positioner-available-inline-size, var(--lr-size-28rem)),
        var(--lr-size-28rem)
      );
      max-inline-size: min(
        var(--lr-popover-viewport-clamp),
        var(--lr-positioner-available-inline-size, var(--lr-size-28rem)),
        var(--lr-size-28rem)
      );
      padding: var(--lr-locale-picker-listbox-padding, var(--lr-space-xs));
      ${overlaySurfaceFill}
      ${overlaySurfaceControlEdge}
      /* Resolved here, so a value set through ::part() counts. */
      --_lr-locale-picker-listbox-fill: var(
        --lr-locale-picker-listbox-bg,
        var(--lr-overlay-surface, var(--lr-color-surface-container-high))
      );
      background: var(--_lr-locale-picker-listbox-fill);
      --_lr-glass-surface-fill: var(--_lr-locale-picker-listbox-fill);
      border-color: var(--lr-locale-picker-listbox-border-color, var(--lr-overlay-border, var(--_lr-overlay-edge, var(--lr-color-border))));
      border-radius: var(
        --lr-locale-picker-radius,
        var(--lr-overlay-radius, var(--_lr-locale-picker-radius-default))
      );
      box-shadow: var(--lr-locale-picker-shadow, var(--lr-overlay-shadow-anchored, var(--lr-shadow-m)));
      font-family: var(--lr-locale-picker-font-family, inherit);
      ${anchoredPopupReveal}
    }
    :host([open]) [part='listbox'] {
      ${anchoredPopupOpen}
    }

    [part='search-input'] {
      position: sticky;
      inset-block-start: 0;
      z-index: var(--lr-layer-content);
      inline-size: 100%;
      min-inline-size: var(--lr-icon-button-size);
      min-block-size: max(var(--lr-icon-button-size), var(--lr-form-control-height));
      margin-block-end: var(--lr-space-xs);
      padding: var(--lr-space-xs) var(--lr-space-s);
      border: var(--lr-border-width-thin) solid var(--lr-color-border);
      border-radius: var(--lr-locale-picker-radius, var(--_lr-locale-picker-radius-default));
      background: var(--lr-color-surface);
      color: var(--lr-color-text);
      font: inherit;
      text-align: start;
      ${interactiveTransition}
    }
    /* no-pressed-state: pressing this text filter places a caret or selects text; it does not
       activate an option. Keyboard engagement is shown by the focus ring below. */
    [part='search-input']:where(:hover:not(:disabled)) {
      border-color: var(--lr-color-brand);
    }
    [part='search-input']:focus-visible {
      ${focusRingInset}
    }
    [part='empty'] {
      font-size: inherit;
      padding: var(--lr-space-s);
      text-align: start;
    }

    [part='option'] {
      display: flex;
      align-items: center;
      gap: var(--lr-locale-picker-gap, var(--_lr-locale-picker-gap-default));
      inline-size: 100%;
      min-block-size: max(var(--lr-size-3rem), var(--lr-form-control-height-m), var(--lr-form-control-height));
      padding: var(--lr-space-s);
      border: var(--lr-border-width-thin) solid transparent;
      border-radius: var(--lr-locale-picker-radius, var(--_lr-locale-picker-radius-default));
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
      ${interactiveTransition}
    }
    [part='option']:hover,
    [part='option'][data-active] {
      background: var(--lr-locale-picker-option-active-bg, var(--lr-color-brand-quiet));
    }
    [part='option']:active {
      background: ${activeFill('var(--lr-locale-picker-option-active-bg, var(--lr-color-brand-quiet))')};
    }
    [part='option'][aria-selected='true'] {
      border-color: var(--lr-locale-picker-option-selected-border-color, var(--lr-color-brand));
      color: var(--lr-locale-picker-option-selected-color, var(--lr-color-brand));
      font-weight: var(--lr-locale-picker-option-selected-font-weight, var(--lr-font-weight-semibold));
    }
    @media (forced-colors: active) {
      :where([part='trigger']):hover:where(:not(:disabled, :focus-visible)) {
        outline: var(--lr-border-width-thin) dashed Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
      }
      :where([part='trigger']):active:where(:not(:disabled)),
      [part='trigger']:focus-visible:active:where(:not(:disabled)) {
        outline: var(--lr-border-width-medium) double Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
      [part='option']:hover:where(:not(:focus-visible)),
      [part='option'][data-active] {
        outline: var(--lr-border-width-thin) dashed Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
      }
      [part='option']:active:where(:not(:focus-visible)) {
        outline: var(--lr-border-width-medium) double Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
      [part='option'][aria-selected='true'] {
        border-color: Highlight;
        border-style: double;
      }
    }
    [part='option-flag'] {
      flex: 0 0 auto;
    }
    /* Keep a column for alignment while any row has a flag or is still loading one. */
    [part='listbox']:where(:not(:has([part='option-flag']:not([data-unresolved], [data-error])))) [part='option-flag'] {
      display: none;
    }
    [part='option-label'] {
      display: flex;
      flex-direction: column;
      min-inline-size: 0;
      overflow: hidden;
    }
    [part='option-label'] span:first-child {
      overflow-wrap: anywhere;
      white-space: normal;
    }
    [part='option-tag'] {
      font-size: var(--lr-font-size-xs);
      color: var(--lr-color-text-quiet);
    }
    [part='option']:is(:hover, :active, [data-active]) [part='option-tag'] {
      color: var(--lr-color-text);
    }

    [part='load-status'] {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--lr-space-xs);
      margin-block-start: var(--lr-space-xs);
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-sm);
      overflow-wrap: anywhere;
    }
    [part='load-status'][data-failed] {
      color: var(--lr-color-danger);
    }

    [part='form-control'],
    [part='form-control-label'],
    [part='hint'],
    [part='error'] {
      ${formControlTextWrap}
    }
  `,
  formControlInvalidBorder(css`[part='trigger']`),
  formControlTouchFontFloor(css`[part='search-input']`),
  listboxGlassStyles,
];
