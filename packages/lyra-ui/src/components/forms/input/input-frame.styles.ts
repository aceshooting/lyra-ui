import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.js';
import { disabledControl } from '../../../internal/interactive-control.styles.js';
import {
  formControlFocusHalo, formControlFieldTransition,
  formControlRequiredMarker, formControlTextWrap, formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';

export const inputFrame = css`
  :host {
    display: block;
    --_lr-input-padding-block-default: var(--lr-form-control-padding-block);
    --_lr-input-padding-inline-default: var(--lr-form-control-padding-inline);
    --_lr-input-font-size-default: var(--lr-form-control-font-size);
    --_lr-input-control-min-height-default: var(--lr-form-control-height);
    --_lr-input-gap-default: var(--lr-space-xs);
    --_lr-input-radius-default: var(--lr-form-control-radius);
    --_lr-input-fill-default: var(--_lr-form-control-fill);
    --_lr-input-border-color-default: var(--_lr-form-control-border-color);
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-form-control-transition: var(--lr-form-control-transition, none);
  }
  ${formControlAppearance}
  :host([pill]) {
    --_lr-input-radius-default: var(--lr-radius-pill);
  }
  ${formControlChrome}
  ${formControlLabelPlacement}
  :host([hint-display='hidden']) [part~='hint'] {
    ${visuallyHidden}
  }

  ${formControlRequiredMarker}
  [part~='input-wrapper'] {
    display: flex;
    align-items: center;
    gap: var(--lr-input-gap, var(--_lr-input-gap-default));
    inline-size: 100%;
    box-sizing: border-box;
    min-block-size: var(--lr-input-control-height, var(--lr-input-control-min-height, var(--_lr-input-control-min-height-default)));
    block-size: var(--lr-input-control-height, auto);
    padding-inline: var(--lr-input-padding-inline, var(--_lr-input-padding-inline-default));
    border: var(--lr-border-width-thin) solid var(--lr-input-border-color, var(--_lr-input-border-color-default));
    border-radius: var(--lr-input-radius, var(--_lr-input-radius-default));
    background: var(--lr-input-fill, var(--_lr-input-fill-default));
    ${formControlFieldTransition}
  }
  @media (prefers-reduced-motion: reduce) {
    :host {
      --_lr-form-control-transition: none;
    }
  }
  [part~='input-wrapper']:focus-within {
    border-color: var(--lr-input-focus-border-color, var(--lr-color-brand));
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }
  :host(:disabled) [part~='input-wrapper'] {
    ${disabledControl}
  }
  [part='input'] {
    flex: 1 1 var(--lr-size-4ch);
    min-inline-size: 0;
    box-sizing: border-box;
    padding-block: var(--lr-input-padding-block, var(--_lr-input-padding-block-default));
    border: none;
    outline: none;
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    font-family: var(--lr-input-font-family, inherit);
    font-variant-numeric: var(--lr-input-font-variant-numeric, inherit);
    font-size: var(--lr-input-font-size, var(--_lr-input-font-size-default));
    line-height: var(--lr-input-line-height, inherit);
    text-align: var(--lr-input-text-align, inherit);
  }
  [part='input'][dir='ltr'] {
    direction: var(--lr-input-number-direction, ltr);
  }
  :host([dir='ltr' i]) input[part='input'][dir='auto'] {
    direction: ltr;
  }
  :host([dir='rtl' i]) input[part='input'][dir='auto'] {
    direction: rtl;
  }
  :host(:not([dir='auto' i]):dir(ltr)) input[part='input'][dir='auto'] {
    text-align: var(--lr-input-text-align, left);
  }
  :host(:not([dir='auto' i]):dir(rtl)) input[part='input'][dir='auto'] {
    text-align: var(--lr-input-text-align, right);
  }
  :host([input-dir='ltr']) input[part='input'][data-input-dir='ltr'] {
    direction: ltr;
  }
  :host([input-dir='rtl']) input[part='input'][data-input-dir='rtl'] {
    direction: rtl;
  }
  :host([input-dir='plaintext']) input[part='input'][data-input-dir='plaintext'][dir='auto'] {
    unicode-bidi: plaintext;
    text-align: var(--lr-input-text-align, start);
  }
  [part='input']::placeholder {
    color: var(--lr-input-placeholder-color, var(--lr-input-action-color, var(--lr-color-text-quiet)));
  }

  [part='form-control'],
  [part='form-control-label'],
  [part~='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }
  /* Keyed on [data-user-invalid] instead of :host(:state(user-invalid)) so toggling unrelated
     CustomStateSet tokens (such as :state(blank) on every .value write) does not invalidate the
     entire shadow tree in Chromium; :state(user-invalid) stays published on ElementInternals. */
  :host(:where(:not([open]))) [part~='input-wrapper'][data-user-invalid]:where(:not(:focus-within)) {
    border-color: var(--lr-form-control-invalid-border-color, var(--lr-color-danger));
  }
  ${formControlTouchFontFloor(css`[part='input']`, css`var(--lr-input-font-size, var(--_lr-input-font-size-default))`)}
`;
