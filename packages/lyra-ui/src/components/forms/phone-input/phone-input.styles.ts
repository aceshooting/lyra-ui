import { css, type CSSResultGroup } from 'lit';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import {
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlLabelDisplay,
  formControlLabelTypography,
  formControlRequiredMarker,
  formControlRowFill,
  formControlSupportingText,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';
import { activeFill, disabledControl, focusRingInset, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

const rowFill = formControlRowFill(css`--lr-phone-input-control-height`);

export const styles: CSSResultGroup = [
  css`
  :host {
    ${blockHost}
    --_lr-phone-input-padding-block-default: var(--lr-form-control-padding-block);
    --_lr-phone-input-font-size-default: var(--lr-theme-form-control-font-size, var(--lr-font-size-md-sm));
    --_lr-phone-input-flag-size-default: var(--lr-font-size-lg);
    --_lr-phone-input-glyph-size-default: var(--lr-font-size-md-sm);
    --_lr-phone-input-gap-default: var(--lr-space-xs);
    --_lr-phone-input-radius-default: var(--lr-form-control-radius);
    /* The floor's six values come from the ONE shared form-control ladder
       (internal/sizes.styles.ts), not a private copy, so retuning
       --lr-theme-form-control-height-* moves this control and every sibling field together. The
       ladder matches both spellings of every tier, so size="small" resolves with no alias rule. */
    --_lr-phone-input-control-min-height-default: var(--lr-form-control-height);
    /* --lr-phone-input-control-height is intentionally NOT declared here -- as in
       lr-input/lr-select/lr-combobox/lr-date-input, it is a consumer-facing exact-height escape
       hatch read only through the var() fallback on [part='input-wrapper'] below, and any value
       here would make that fallback arm unreachable. */
    /* The shared field focus halo (internal/form-control.styles.ts). Only this private copy is
       declared; the PUBLIC name stays undeclared, so a value set on :root or any ancestor still
       reaches this row. */
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    /* Fill/border pair swapped per appearance below. */
    --_lr-phone-input-fill-default: var(--_lr-form-control-fill);
    --_lr-phone-input-border-color-default: var(--_lr-form-control-border-color);
  }
`,
  formControlAppearance,
  css`  :host([pill]) {
    --_lr-phone-input-radius-default: var(--lr-radius-pill);
  }
  /* What remains per tier is this component's own glyph geometry: padding follows the shared
     form-control ladder above so the country-selector action and sibling fields resolve to one
     outer height, and both spellings of a tier still match for the glyph values. */
  :host([size='2xs']) {
    --_lr-phone-input-font-size-default: var(--lr-font-size-2xs);
    --_lr-phone-input-flag-size-default: var(--lr-font-size-sm);
    --_lr-phone-input-glyph-size-default: var(--lr-font-size-2xs);
  }
  :host([size='xs']) {
    --_lr-phone-input-font-size-default: var(--lr-font-size-xs);
    --_lr-phone-input-flag-size-default: var(--lr-font-size-md-sm);
    --_lr-phone-input-glyph-size-default: var(--lr-font-size-xs);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-phone-input-font-size-default: var(--lr-font-size-sm);
    --_lr-phone-input-flag-size-default: var(--lr-font-size-m);
    --_lr-phone-input-glyph-size-default: var(--lr-font-size-sm);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-phone-input-font-size-default: var(--lr-font-size-lg);
    --_lr-phone-input-flag-size-default: var(--lr-font-size-xl);
    --_lr-phone-input-glyph-size-default: var(--lr-font-size-lg);
  }
  :host([size='xl']) {
    --_lr-phone-input-font-size-default: var(--lr-font-size-xl);
    --_lr-phone-input-flag-size-default: var(--lr-font-size-2xl);
    --_lr-phone-input-glyph-size-default: var(--lr-font-size-xl);
  }

  [part='form-control'] {
    min-inline-size: 0;
  }

  [part='form-control-label'] {
    ${formControlLabelTypography({ color: css`var(--lr-color-text)` })}
    display: block;
    margin-block-end: var(--lr-form-control-label-gap, var(--lr-space-xs));
  }
`,
  formControlRequiredMarker,
  formControlLabelDisplay,
  css`
  [part='input-wrapper'] {
    display: flex;
    align-items: center;
    min-inline-size: 0;
    inline-size: 100%;
    min-block-size: var(--lr-phone-input-control-height, var(--lr-phone-input-control-min-height, var(--_lr-phone-input-control-min-height-default)));
    block-size: var(--lr-phone-input-control-height, auto);
    font-size: var(--lr-phone-input-font-size, var(--_lr-field-font-size, var(--_lr-phone-input-font-size-default)));
    /* Resting edge and fill as inline var() fallbacks, never :host declarations, so an ancestor or
       :root value still wins -- the same quartet lr-input/lr-textarea already publish. */
    border: var(--lr-border-width-thin) solid
      var(--lr-phone-input-border-color, var(--_lr-phone-input-border-color-default));
    border-radius: var(--lr-phone-input-radius, var(--_lr-phone-input-radius-default));
    background: var(--lr-phone-input-fill, var(--_lr-phone-input-fill-default));
    color: var(--lr-color-text);
  }

  [part='input-wrapper']:focus-within {
    border-color: var(--lr-phone-input-focus-border-color, var(--lr-color-brand));
    /* Transparent until forced colours paint it: there the brand border alone is too thin a
       focus cue, as in lr-combobox. */
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }

  /* :host(:disabled), not :host([disabled]): a form-associated custom element (FormAssociated
     mixin -> static formAssociated = true) matches :disabled/:enabled like a native control, from
     its own disabled content attribute *or* an ancestor <fieldset disabled>'s cascade. The
     attribute selector caught only the first, leaving a fieldset-disabled field's wrapper at full
     opacity with a normal cursor while effectiveDisabled correctly gated the controls inside. */
  :host(:disabled) [part='input-wrapper'] {
    ${disabledControl}
  }

  [part='country-prefix'] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    padding-inline-start: var(--lr-space-s);
  }

  /* Keeps the real native <select> (irreplaceable popup, keyboard type-ahead and mobile pickers)
     stretched invisibly over a compact decorative trigger, so the closed control never clips a
     long localized country name nor repeats the calling code beside it. */
  [part='country'] {
    position: relative;
    display: inline-flex;
    align-items: stretch;
    flex: 0 0 auto;
    align-self: stretch;
    min-block-size: var(--lr-icon-button-size);
    border-inline-end: var(--lr-border-width-thin) solid var(--lr-color-border);
  }

  [part='country-select'] {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    padding: 0;
    border: none;
    appearance: none;
    opacity: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }

  [part='country-select']:disabled {
    cursor: not-allowed;
  }

  /* The browser still paints the invisible select's popup from these options; with no explicit
     surface/text pairing it falls back to UA colors -- a white panel in dark themes. */
  [part='country-select'] option {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }

  [part='country-trigger'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-phone-input-gap, var(--_lr-phone-input-gap-default));
    padding-inline: var(--lr-space-s);
    border-start-start-radius: var(--lr-phone-input-radius, var(--_lr-phone-input-radius-default));
    border-end-start-radius: var(--lr-phone-input-radius, var(--_lr-phone-input-radius-default));
    ${interactiveTransition}
  }

  [part='country-select']:not(:disabled):hover + [part='country-trigger'] {
    background: var(--lr-phone-input-country-hover-bg, var(--lr-color-brand-quiet));
  }

  /* The press lands on the invisible <select> over the trigger, so the pressed tint runs through
     the same sibling combinator as the hover above -- :active on [part='country-trigger'] itself
     would never match, it is not the pressed element. Mixing the hover tint one shared step toward
     the text colour keeps a --lr-phone-input-country-hover-bg override in charge of both states. */
  [part='country-select']:not(:disabled):active + [part='country-trigger'] {
    background: ${activeFill('var(--lr-phone-input-country-hover-bg, var(--lr-color-brand-quiet))')};
  }

  /* The wrapper's focus-within ring marks the whole field; this inner ring marks that keyboard
     focus sits on the invisible country select rather than the telephone input. */
  [part='country-select']:focus-visible + [part='country-trigger'] {
    ${focusRingInset}
  }

  [part='flag'] {
    font-size: var(--lr-phone-input-flag-size, var(--_lr-phone-input-flag-size-default));
  }

  [part='country-code'] {
    font-size: var(--lr-phone-input-font-size, var(--_lr-field-font-size, var(--_lr-phone-input-font-size-default)));
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='country-code'][data-placeholder] {
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-normal);
  }

  [part='expand-icon'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-phone-input-glyph-size, var(--_lr-phone-input-glyph-size-default));
    line-height: var(--lr-line-height-none);
  }

  [part='expand-icon'] svg {
    transform: rotate(90deg);
  }

  [part='input']:focus {
    outline: none;
  }

  /* Keeps the calling code and national number together in left-to-right dialing order even when
     the surrounding row mirrors under RTL, so the calling code stays beside the digits and never
     jams against the country divider. */
  .number-field {
    display: flex;
    flex: 1 1 auto;
    align-items: center;
    min-inline-size: 0;
    ${rowFill}
    direction: ltr;
  }

  [part='calling-code'] {
    flex: 0 0 auto;
    padding-inline-start: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    direction: ltr;
    font-size: var(--lr-phone-input-font-size, var(--_lr-field-font-size, var(--_lr-phone-input-font-size-default)));
    unicode-bidi: isolate;
  }

  [part='input'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    inline-size: 100%;
    align-self: stretch;
    padding-block: var(--lr-phone-input-padding-block, var(--_lr-phone-input-padding-block-default));
    padding-inline: var(--lr-space-s);
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: start;
  }

  [part='input']::placeholder {
    color: var(--lr-phone-input-placeholder-color, var(--lr-color-text-quiet));
  }

  [part='end'] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    padding-inline-end: var(--lr-space-s);
  }
`,
  formControlSupportingText,
  css`
  @media (forced-colors: active) {
    :host(:disabled) :is([part='input-wrapper'], [part='country-trigger'], [part='calling-code'], [part='input']) {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
    /* Forced colors flattens the background tint to Canvas, so the invisible select's hover/press
       target needs a geometry cue and system color to stay distinguishable. */
    [part='country-select']:not(:disabled, :focus-visible):hover + [part='country-trigger'] {
      outline-color: Highlight;
      outline-style: dashed;
      outline-width: var(--lr-border-width-thin);
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }

    [part='country-select']:not(:disabled, :focus-visible):active + [part='country-trigger'] {
      outline-color: Highlight;
      outline-style: solid;
      outline-width: var(--lr-border-width-thick);
      outline-offset: calc(-1 * var(--lr-border-width-thick));
    }
  }

  [part='form-control'],
  [part='form-control-label'],
  [part='hint'],
  [part='error'] {
    ${formControlTextWrap}
  }
  ${formControlInvalidBorder(css`[part='input-wrapper']`, css`--lr-phone-input-invalid-border-color`)}
  ${formControlTouchFontFloor(css`[part='input']`)}
`,
  formControlLabelPlacement,
];
