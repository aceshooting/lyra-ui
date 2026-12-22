import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.js';
import { disabledControl } from '../../../internal/interactive-control.styles.js';
import {
  formControlTextDirection, formControlFocusHalo, formControlFieldTransition, formControlInvalidBorder,
  formControlRequiredMarker, formControlTextWrap, formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';

export const inputFrame = css`
  ${formControlTextDirection}
  :host {
    display: block;
    /* Geometry from the shared form-control ladder (internal/sizes.styles.ts, pulled in ahead of
       this sheet by input.class.ts): one scale across lr-button/lr-input/lr-select/lr-combobox/
       lr-date-input, replacing five drifting copies whose l and xl tiers overshot their floor by
       2px and 5px. The ladder matches both tier spellings in one selector list, so size="small"
       is size="s" for free. */
    --_lr-input-padding-block-default: var(--lr-form-control-padding-block);
    --_lr-input-padding-inline-default: var(--lr-form-control-padding-inline);
    --_lr-input-font-size-default: var(--lr-form-control-font-size);
    --_lr-input-control-min-height-default: var(--lr-form-control-height);
    /* --lr-input-control-height is deliberately NOT declared: it is read only through the two var()
       fallbacks on [part~='input-wrapper'] below, and declaring any value (even 'auto') would make
       those arms unreachable, turning --lr-input-control-min-height into dead code. Undeclared, the
       per-tier floor falls out of the fallback and setting it from anywhere pins an exact height.
       */
    /* The adornment gap is deliberately NOT from the ladder: it does not vary by tier there either,
       and the ladder's value is tuned for a button's icon-beside-label spacing, tighter than a text
       field wants between an adornment and the caret. */
    --_lr-input-gap-default: var(--lr-space-xs);
    --_lr-input-radius-default: var(--lr-form-control-radius);
    /* Fill/border pair swapped per appearance below; the default is outlined, so an element whose
       appearance attribute has not reflected yet still paints the correct border-only box. */
    --_lr-input-fill-default: var(--_lr-form-control-fill);
    --_lr-input-border-color-default: var(--_lr-form-control-border-color);
    /* The shared field focus halo (internal/form-control.styles.ts). Only this private copy is
       declared; the PUBLIC name stays undeclared, so a value set on :root or any ancestor still
       reaches this field. */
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
    /* Pinned only when --lr-input-control-height is set; 'auto' otherwise, so the row keeps growing
       to fit its own content. */
    block-size: var(--lr-input-control-height, auto);
    padding-inline: var(--lr-input-padding-inline, var(--_lr-input-padding-inline-default));
    border: var(--lr-border-width-thin) solid var(--lr-input-border-color, var(--_lr-input-border-color-default));
    border-radius: var(--lr-input-radius, var(--_lr-input-radius-default));
    background: var(--lr-input-fill, var(--_lr-input-fill-default));
  }
  [part~='input-wrapper'] {
    ${formControlFieldTransition}
  }
  @media (prefers-reduced-motion: reduce) {
    :host {
      --_lr-form-control-transition: none;
    }
  }
  [part~='input-wrapper']:focus-within {
    border-color: var(--lr-input-focus-border-color, var(--lr-color-brand));
    /* Transparent until forced colours paint it: there the brand border alone is too thin a
       focus cue, as in lr-combobox. */
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }
  /* :host(:disabled), not :host([disabled]) -- lr-input is form-associated (FormAssociated mixin),
     so the UA matches :disabled from its own disabled attribute *or* an ancestor <fieldset
     disabled>'s cascade; the attribute selector caught only the first, leaving a fieldset-disabled
     field's whole wrapper chrome (adornments, password-toggle/clear buttons, border) at full
     opacity with a normal cursor. Dims the wrapper as one unit rather than [part='input'] alone: a
     per-element opacity compounds with an ancestor's, doubly fading the text against the buttons
     beside it. Same fix as lr-date-input and lr-radio. */
  :host(:disabled) [part~='input-wrapper'] {
    ${disabledControl}
  }
  /* A small basis, not auto: a native field's intrinsic width comes from its size attribute, not
     its value, so an auto basis made a 4-digit number claim ~20 characters and clip a short end
     unit (kWh) in proportion. The field now takes what the adornments leave and gives it back
     first; only then do the adornments (capped at 50% below) shrink and ellipsize. Shrink-to-fit
     sizing still reads the intrinsic width. */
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
  /* Numeric content renders dir="ltr" so digits and signs keep their order; the token lets an
     application choose the inline direction (and with it the start edge) of that content. */
  [part='input'][dir='ltr'] {
    direction: var(--lr-input-number-direction, ltr);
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
  ${formControlInvalidBorder(css`[part~='input-wrapper']`)}
  ${formControlTouchFontFloor(css`[part='input']`, css`var(--lr-input-font-size, var(--_lr-input-font-size-default))`)}
`;
