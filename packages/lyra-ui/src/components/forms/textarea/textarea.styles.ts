import { visuallyHidden } from '../../../internal/a11y.js';
import { css } from 'lit';
import {
  formControlTextDirection,
  formControlFocusHalo,
  formControlFieldTransition,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';
import { disabledControl } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  ${formControlTextDirection}
  :host {
    display: block;
    /* Unsized, the host follows its content even inside a stretched grid/flex item; an explicit
       host size gives the chain below a definite size to fill. The chain must continue through
       [part="form-control"], [part~="textarea-wrapper"] and [part="textarea"] below or the fill
       breaks at whichever one is missing it. */
    --_lr-textarea-max-block-size: none;
    /* Geometry from the shared form-control ladder (internal/sizes.styles.ts, loaded ahead of this
       sheet by textarea.class.ts), so this field and lr-input share one scale. Its INLINE gutter
       is used on all four sides: the ladder's block padding is 0 at the two tightest tiers, where
       a row's height floor supplies the space -- a textarea has no floor and the first line would
       sit on the border. */
    --_lr-textarea-padding: var(--lr-form-control-padding-inline);
    --_lr-textarea-font-size: var(--lr-form-control-font-size);
    --_lr-textarea-radius: var(--lr-form-control-radius);
    /* Fill/border pair swapped per appearance below; the mapped default is outlined. */
    --_lr-textarea-fill: var(--_lr-form-control-fill);
    --_lr-textarea-border-color: var(--_lr-form-control-border-color);
    /* The shared field focus halo (internal/form-control.styles.ts). Only this private copy is
       declared; the PUBLIC name stays undeclared, so a value set on :root or any ancestor still
       reaches this field. */
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-form-control-transition: var(--lr-form-control-transition, border-color var(--lr-transition-fast));
  }
  /* Changes the private radius default rather than declaring border-radius on [part='textarea'],
     keeping one consumption point below and leaving a --lr-textarea-radius override
     authoritative. */
  :host([pill]) {
    --_lr-textarea-radius: var(--lr-radius-pill);
  }
    ${formControlAppearance}
  [part="form-control"] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    /* Fills an explicitly sized host and is content-sized otherwise. flex-direction: column keeps
       the label/error/hint/footer at their natural size while [part~="textarea-wrapper"] below
       grows to fill whatever is left. */
    block-size: 100%;
  }
  ${formControlChrome}
  ${formControlLabelPlacement}
  :host([hint-display='hidden']) [part~='hint']:not([hidden]) {
    ${visuallyHidden}
  }
  :host([input-dir='ltr']) [part='textarea'] {
    direction: ltr;
    text-align: start;
  }
  :host([input-dir='rtl']) [part='textarea'] {
    direction: rtl;
    text-align: start;
  }
  :host([input-dir='auto']) #textarea[part='textarea'][dir='auto']:dir(ltr) {
    direction: ltr;
    text-align: start;
  }
  :host([input-dir='auto']) #textarea[part='textarea'][dir='auto']:dir(rtl) {
    direction: rtl;
    text-align: start;
  }
  :host([input-dir='plaintext']) [part='textarea'] {
    unicode-bidi: plaintext;
    text-align: start;
  }

  ${formControlRequiredMarker}
  /* A column flex box: the native resize grip writes inline width/height onto the <textarea>
     itself, so the wrapper imposes no size and lets the field drive it -- except for the block
     axis, continued from [part="form-control"] above so an explicitly sized host can reach the
     textarea itself. flex/min-block-size: 0 let this item shrink inside the
     form-control column instead of being floored at the textarea's own intrinsic content size. */
  [part~='textarea-wrapper'] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: 0;
    block-size: 100%;
  }
  [part="textarea"] {
    display: block;
    /* Shrinkable inside the flex wrapper, so a resize="auto" height set inline by JS yields to a
       constraining parent instead of overflowing it. */
    flex: 0 1 auto;
    min-block-size: 0;
    inline-size: 100%;
    /* Continues the chain from [part~="textarea-wrapper"]; superseded by fitToContent()'s own
       inline style whenever resize="auto" is actively managing this element's height. The
       [data-auto-resize] max-block-size cap below is unaffected either way. */
    block-size: 100%;
    box-sizing: border-box;
    padding: var(--lr-textarea-padding, var(--_lr-textarea-padding));
    border: var(--lr-border-width-thin) solid
      var(--lr-textarea-border-color, var(--_lr-textarea-border-color));
    border-radius: var(--lr-textarea-radius, var(--_lr-textarea-radius));
    background: var(--lr-textarea-fill, var(--_lr-textarea-fill));
    color: var(--lr-color-text);
    font: inherit;
    font-family: var(--lr-textarea-font-family, inherit);
    font-size: var(--lr-textarea-font-size, var(--_lr-textarea-font-size));
    line-height: var(--lr-line-height-normal);
    /* Unset, the private transition eases the border color the hover below repaints, so this
       field's edge does not snap while lr-button/lr-icon-button ease. */
    ${formControlFieldTransition}
  }
  [part="textarea"][data-auto-resize] {
    max-block-size: var(
      --lr-textarea-max-block-size,
      var(--_lr-textarea-max-block-size)
    );
  }
  @media (prefers-reduced-motion: reduce) {
    :host {
      --_lr-form-control-transition: none;
    }
  }
  /* Brand edge plus the opt-in halo; :focus so a pointer focus reads too. */
  [part="textarea"]:focus {
    border-color: var(--lr-textarea-focus-border-color, var(--lr-color-brand));
    /* Transparent until forced colours paint it: there the brand border alone is too thin a
       focus cue, as in lr-combobox. */
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }
  /* The host's :disabled state blocks hover feedback, and the focused field keeps its own edge. */
  /* no-pressed-state: pressing inside a text surface places a caret, it actuates nothing. The
     mousedown matching :active is the same gesture that focuses the field, so a pressed treatment
     would flicker for one frame between the hover border and the focus ring; focus is this
     control's real acting-on-me state. */
  :host(:where(:not(:disabled))) [part="textarea"]:hover:where(:not(:focus)) {
    border-color: var(--lr-textarea-hover-border-color, var(--lr-color-brand));
  }
  [part="textarea"]:disabled {
    ${disabledControl}
  }
  [part="textarea"]::placeholder {
    color: var(--lr-textarea-placeholder-color, var(--lr-color-text-quiet));
  }

  [part="footer"] {
    display: flex;
    justify-content: flex-end;
    margin-block-start: var(--lr-space-xs);
  }
  [part="footer"][hidden] {
    display: none;
  }
  [part="count"] {
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  /* Inspection mirror only -- the visible [part='count'] carries the same text for sighted users,
     while the spoken copy is appended to the shared light-DOM polite sink. */
  .count-announcement {
    ${visuallyHidden}
  }
  [part="form-control"],
  [part="form-control-label"],
  [part~="hint"],
  [part="error"],
  [part="footer"] {
    ${formControlTextWrap}
  }
  ${formControlInvalidBorder(css`[part="textarea"]`)}
  ${formControlTouchFontFloor(css`[part="textarea"]`, css`var(--lr-textarea-font-size, var(--_lr-textarea-font-size))`)}
  @media (forced-colors: active) {
    /* no-pressed-state: pressing inside a text surface positions the caret; focus carries the acting state. */
    :host(:where(:not(:disabled))) [part="textarea"]:hover:where(:not(:focus)) {
      border-color: Highlight;
    }
    [part="textarea"]:focus {
      border-color: Highlight;
      outline-color: Highlight;
    }
    [part="textarea"]:disabled {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }
`;
