import { css } from 'lit';
import { emptyStateStyles, limitNoticeStyles } from '../../../internal/data-state-renderer.styles.js';
import {
  formControlFocusHalo,
  formControlLabelDisplay,
  formControlLabelTypography,
  formControlRequiredMarker,
  formControlSupportingTone,
  formControlTextDirection,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  focusRingInset,
  focusRingInwardOffset,
  focusRingOffsetInward,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { composeStyleGroup } from '../../../internal/layout-fragments.styles.js';
import {
  pickerLoadRetryStyles,
  pickerWebkitSearchResetStyles,
} from '../../../internal/picker-chrome.styles.js';

export const styles = composeStyleGroup(
  formControlTextDirection,
  formControlLabelDisplay,
  formControlRequiredMarker,
  formControlSupportingTone,
  limitNoticeStyles,
  emptyStateStyles,
  pickerWebkitSearchResetStyles,
  pickerLoadRetryStyles,
  css`
    :host {
      display: block;
      inline-size: 100%;
      --_lr-emoji-picker-item-size-default: var(--lr-icon-button-size);
      --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-lg);
      --_lr-emoji-picker-gap-default: var(--lr-space-2xs);
      --_lr-emoji-picker-control-gap-default: var(--lr-space-xs);
      --_lr-emoji-picker-radius-default: var(--lr-radius);
      --_lr-emoji-picker-item-radius-default: var(--lr-radius-xs);
      --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    }
    /* On the parts too, so a token set through ::part() counts there. */
    :host,
    [part~="form-control"],
    [part~="form-control-label"],
    [part~="error"],
    [part~="hint"],
    [part~="base"],
    [part~="search"],
    [part~="search-clear"],
    [part~="grid"],
    [part~="emoji"],
    [part~="virtual-items"] {
      --_lr-emoji-picker-item-size: var(--lr-emoji-picker-item-size, var(--_lr-emoji-picker-item-size-default));
      --_lr-emoji-picker-row-height-default: calc(max(var(--lr-icon-button-size), var(--_lr-emoji-picker-item-size)) + var(--lr-space-l));
      --_lr-emoji-picker-gap: var(--lr-emoji-picker-gap, var(--_lr-emoji-picker-gap-default));
      --_lr-emoji-picker-control-gap: var(--lr-emoji-picker-control-gap, var(--_lr-emoji-picker-control-gap-default));
      --_lr-emoji-picker-item-radius: var(--lr-emoji-picker-item-radius, var(--_lr-emoji-picker-item-radius-default));
    }
    :host([size='2xs']) {
      --_lr-emoji-picker-item-size-default: var(--lr-size-1-5rem);
      --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-sm);
    }
    :host([size='xs']) {
      --_lr-emoji-picker-item-size-default: var(--lr-size-1-75rem);
      --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-md-sm);
    }
    :host([size='s']),
    :host([size='small']) {
      --_lr-emoji-picker-item-size-default: var(--lr-size-2rem);
      --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-m);
    }
    :host([size='l']),
    :host([size='large']) {
      --_lr-emoji-picker-item-size-default: var(--lr-size-3rem);
      --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-xl);
    }
    :host([size='xl']) {
      --_lr-emoji-picker-item-size-default: var(--lr-size-3-5rem);
      --_lr-emoji-picker-glyph-size-default: var(--lr-font-size-2xl);
    }

    [part='form-control'] {
      display: flex;
      flex-direction: column;
      gap: var(--_lr-emoji-picker-control-gap);
    }
    [part='form-control-label'] {
      margin-block-end: calc(
        var(--lr-form-control-label-gap, var(--_lr-emoji-picker-control-gap)) -
          var(--_lr-emoji-picker-control-gap)
      );
      ${formControlLabelTypography({ color: css`var(--lr-color-text)`, weight: css`inherit` })}
    }
    :host([label-placement='start']) [part='form-control'] {
      row-gap: 0;
    }
    :host([label-placement='start']) [part='form-control'] > :is([part~='hint'], [part~='error']) {
      margin-block-start: var(--_lr-emoji-picker-control-gap);
    }

    [part='base'] {
      display: flex;
      flex-direction: column;
      gap: var(--_lr-emoji-picker-control-gap);
      border: var(--lr-border-width-thin) solid var(--lr-emoji-picker-border-color, var(--lr-color-border));
      border-radius: var(--lr-emoji-picker-radius, var(--_lr-emoji-picker-radius-default));
      padding: var(--lr-emoji-picker-padding, var(--lr-space-s));
      background: var(--lr-emoji-picker-bg, var(--lr-color-surface));
    }
    :host([frame='plain']) [part='base'] {
      padding: var(--lr-emoji-picker-padding, 0);
      background: transparent;
      border: none;
    }
    :host(:disabled) [part='base'] {
      ${disabledControl}
    }
    [part='search']:disabled,
    [part='search-clear']:disabled,
    [part='emoji']:disabled {
      cursor: not-allowed;
    }

    [part='search-wrapper'] {
      display: flex;
      align-items: center;
      gap: var(--lr-emoji-picker-search-clear-gap, var(--lr-space-xs));
    }
    [part='search'] {
      flex: 1 1 auto;
      min-inline-size: 0;
      min-block-size: var(--lr-emoji-picker-search-min-height, auto);
      padding-block: var(--lr-emoji-picker-search-padding-block, var(--lr-space-xs));
      padding-inline: var(--lr-emoji-picker-search-padding-inline, var(--lr-space-s));
      border: var(--lr-border-width-thin) solid
        var(--lr-emoji-picker-search-border-color, var(--lr-color-border));
      border-radius: var(--_lr-emoji-picker-item-radius);
      background: var(--lr-emoji-picker-search-fill, var(--lr-color-surface));
      color: var(--lr-color-text);
      font: inherit;
      font-size: var(--lr-emoji-picker-search-font-size, inherit);
      transition: var(--_lr-motion-animation, border-color var(--lr-transition-fast));
    }
    [part='search']:focus-visible {
      ${focusRing}
    }
    [part='search']:focus {
      ${formControlFocusHalo}
    }
    /* no-pressed-state: pressing a search field places a caret rather than activating a target. */
    [part='search']:hover:not(:disabled) {
      border-color: var(--lr-emoji-picker-search-hover-border-color, var(--lr-color-brand));
    }
    [part='search-clear'] {
      flex: 0 0 auto;
      display: inline-flex;
      ${iconHitTarget}
      border: 0;
      border-radius: var(--_lr-emoji-picker-item-radius);
      background: transparent;
      cursor: pointer;
      color: var(--lr-color-text-quiet);
      padding: var(--lr-space-xs);
      font: inherit;
      transition: var(
        --_lr-motion-animation,
        background-color var(--lr-transition-fast),
        color var(--lr-transition-fast)
      );
      ${iconCentring}
    }
    [part='search-clear']:not(:disabled):hover {
      color: var(--lr-color-text);
    }
    [part='search-clear']:not(:disabled):active {
      color: var(--lr-color-text);
      background: ${activeFill('var(--lr-color-surface)')};
    }
    [part='search-clear']:focus-visible {
      ${focusRingInset}
    }

    [part='grid'] {
      position: relative;
      display: flex;
      flex-wrap: wrap;
      gap: var(--_lr-emoji-picker-gap);
      max-block-size: var(--lr-emoji-picker-grid-max-height, var(--lr-size-16rem));
      overflow-block: auto;
      overflow-inline: hidden;
      scrollbar-gutter: var(--lr-theme-scrollbar-gutter, stable);
      scrollbar-color: var(--lr-theme-scrollbar-color, auto);
      scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    }

    [data-probe='root'] {
      position: absolute;
      inset-block-start: 0;
      inset-inline-start: 0;
      visibility: hidden;
      pointer-events: none;
    }
    [data-probe='item'],
    [data-probe='gap'],
    [data-probe='row'] {
      block-size: 0;
    }
    [data-probe='item'] {
      inline-size: var(--_lr-emoji-picker-item-size);
      min-inline-size: var(--lr-icon-button-size);
    }
    [data-probe='gap'] {
      inline-size: var(--_lr-emoji-picker-gap);
    }
    [data-probe='row'] {
      inline-size: var(--lr-emoji-picker-row-height, var(--_lr-emoji-picker-row-height-default));
    }

    [part='virtual-spacer'] {
      position: relative;
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: 100%;
    }
    [part='virtual-row'] {
      position: absolute;
      inset-inline: 0;
      inset-block-start: 0;
      min-block-size: var(--lr-emoji-picker-row-height, var(--_lr-emoji-picker-row-height-default));
    }
    [part='virtual-items'] {
      display: flex;
      gap: var(--_lr-emoji-picker-gap);
      min-block-size: var(--_lr-emoji-picker-item-size);
    }
    [part='virtual-label'] {
      block-size: var(--lr-space-l);
    }
    [part='group-label'] {
      flex-basis: 100%;
      padding-block: var(--lr-space-2xs);
      color: var(--lr-color-text-quiet);
      font-size: var(--lr-font-size-xs);
      font-weight: var(--lr-font-weight-semibold);
    }

    [part='emoji'] {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: var(--_lr-emoji-picker-item-size);
      block-size: var(--_lr-emoji-picker-item-size);
      ${iconHitTarget}
      border: none;
      border-radius: var(--_lr-emoji-picker-item-radius);
      background: transparent;
      color: var(--lr-color-text);
      font-size: var(--lr-emoji-picker-glyph-size, var(--_lr-emoji-picker-glyph-size-default));
      cursor: pointer;
      ${interactiveTransition}
    }
    [part='emoji']:hover:not(:disabled) {
      background: var(
        --lr-emoji-picker-hover-bg,
        var(--lr-emoji-picker-active-bg, var(--lr-color-brand-quiet))
      );
    }
    [part='emoji'][aria-selected='true'] {
      --_lr-emoji-picker-state-fill: var(--lr-emoji-picker-selected-bg, var(--lr-color-brand-quiet));
      background: var(--_lr-emoji-picker-state-fill);
      color: var(--lr-emoji-picker-selected-color, var(--lr-color-text));
      outline: var(--lr-border-width-thin) solid
        var(--lr-emoji-picker-selected-outline-color, var(--lr-color-brand));
      ${focusRingOffsetInward}
    }
    [part='emoji'][data-active] {
      --_lr-emoji-picker-state-fill: var(
        --lr-emoji-picker-keyboard-active-bg,
        var(--lr-emoji-picker-active-bg, var(--lr-color-brand-quiet))
      );
      background: var(--_lr-emoji-picker-state-fill);
      outline: var(--lr-border-width-thin) dotted
        var(--lr-emoji-picker-keyboard-active-outline-color, var(--lr-color-brand));
      ${focusRingOffsetInward}
    }
    [part='emoji']:active:not(:disabled) {
      background: var(
        --lr-emoji-picker-pressed-bg,
        ${activeFill('var(--lr-emoji-picker-hover-bg, var(--lr-emoji-picker-active-bg, var(--lr-color-brand-quiet)))')}
      );
      outline-color: var(--lr-emoji-picker-pressed-outline-color, var(--lr-color-brand));
      outline-style: double;
      outline-width: var(--lr-border-width-medium);
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='emoji']:is([aria-selected='true'], [data-active]):hover:not(:disabled) {
      background: var(--lr-emoji-picker-hover-bg, ${hoverFill('var(--_lr-emoji-picker-state-fill)')});
    }
    [part='emoji']:is([aria-selected='true'], [data-active]):active:not(:disabled) {
      background: var(--lr-emoji-picker-pressed-bg, ${activeFill('var(--_lr-emoji-picker-state-fill)')});
    }
    [part='emoji']:focus-visible {
      ${focusRingInwardOffset}
    }

    [part='empty'],
    [part='load-error'] {
      flex-basis: 100%;
      padding: var(--lr-space-m);
      text-align: center;
      color: var(--lr-color-text-quiet);
      font-size: inherit;
    }
    [part='load-error'] {
      color: var(--lr-color-danger);
    }
    .group {
      display: contents;
    }
    [part='load-retry'] {
      justify-self: center;
    }

    [part='form-control'],
    [part='form-control-label'],
    [part='hint'],
    [part='error'] {
      ${formControlTextWrap}
    }

    @media (forced-colors: active) {
      [part='emoji']:hover:not(:disabled, :focus-visible) {
        outline: var(--lr-border-width-thin) dashed Highlight;
        ${focusRingOffsetInward}
      }
      [part='emoji'][aria-selected='true']:not(:disabled),
      [part='emoji'][aria-selected='true']:hover:not(:disabled),
      [part='emoji']:is([aria-selected='true'], [data-active]):hover:not(:disabled),
      [part='emoji']:is([aria-selected='true'], [data-active]):active:not(:disabled) {
        forced-color-adjust: none;
        color: HighlightText;
        background: Highlight;
      }
      [part='emoji'][aria-selected='true']:not(:disabled, :focus-visible) {
        outline: var(--lr-border-width-medium) solid Highlight;
      }
      [part='emoji'][data-active]:not(:disabled, :focus-visible) {
        outline: var(--lr-border-width-thin) dotted Highlight;
      }
      /* Both are filled with Highlight here, so the pointer cue takes the text color of that fill. */
      [part='emoji']:where([aria-selected='true'], [data-active]):hover:not(:disabled, :focus-visible) {
        outline: var(--lr-border-width-thin) solid HighlightText;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
      [part='emoji']:active:not(:disabled) {
        forced-color-adjust: none;
        color: HighlightText;
        background: Highlight;
      }
      [part='emoji']:active:not(:disabled, :focus-visible) {
        outline: var(--lr-border-width-medium) double HighlightText;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
      [part='emoji']:is([aria-selected='true'], [data-active]:hover, :active):not(:disabled):focus-visible {
        outline-color: HighlightText;
      }
      :host(:disabled) [part='base'] {
        border-color: GrayText;
        opacity: 1;
      }
      [part='search-clear']:disabled {
        color: GrayText;
      }
      [part='emoji']:disabled {
        background: Canvas;
        color: GrayText;
        opacity: 1;
      }
      [part='emoji'][aria-selected='true']:disabled {
        outline: var(--lr-border-width-thin) solid GrayText;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
      }
      [part='search-clear']:hover:not(:disabled, :focus-visible) {
        outline: var(--lr-border-width-thin) dashed Highlight;
        ${focusRingOffsetInward}
      }
      [part='search-clear']:active:not(:disabled, :focus-visible) {
        outline: var(--lr-border-width-medium) double Highlight;
        ${focusRingOffsetInward}
      }
    }
  `,
  formControlTouchFontFloor(css`[part='search']`),
  formControlLabelPlacement,
);
