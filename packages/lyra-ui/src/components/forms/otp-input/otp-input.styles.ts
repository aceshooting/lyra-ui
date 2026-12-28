import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';
import { iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlLabelTypography, formControlRequiredMarker, formControlSupportingText, formControlLabelDisplay, formControlTouchFontFloor } from '../../../internal/form-control.styles.js';

export const styles: CSSResultGroup = [
  formControlAppearance,
  css`  :host {
    ${blockHost}
    --_lr-otp-input-mask-char-default: '•';
    --_lr-otp-input-segment-fill-default: var(--_lr-form-control-fill);
    --_lr-otp-input-segment-border-color-default: var(--_lr-form-control-border-color);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='segments'],
  [part~='segment'] {
    --_lr-otp-input-segment-border: var(--lr-otp-input-segment-border-color, var(--_lr-otp-input-segment-border-color-default));
    --_lr-otp-input-invalid-border: var(--lr-otp-input-invalid-border-color, var(--lr-form-control-invalid-border-color, var(--lr-color-danger)));
    --_lr-otp-input-segment-size: var(--segment-size, var(--lr-otp-input-segment-size));
    --_lr-otp-input-radius-base: var(--segment-border-radius, var(--lr-form-control-radius, var(--lr-radius)));
    --_lr-otp-input-segment-radius-default: var(--_lr-otp-input-radius-base);
  }
  :host([appearance='contained']),
  :host([appearance='contained']) [part~='segment'] {
    --_lr-otp-input-segment-fill-default: transparent;
    --_lr-otp-input-segment-border-color-default: transparent;
    --_lr-otp-input-segment-radius-default: 0;
  }
  [part~='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  /* The sibling label rule; the column gap already supplies 2xs of the label gap (default xs). */
  [part~='label'] {
    ${formControlLabelTypography({ color: css`var(--lr-color-text)` })}
    margin-block-end: calc(var(--lr-form-control-label-gap, var(--lr-space-xs)) - var(--lr-space-2xs));
    overflow-wrap: anywhere;
  }
`,
  formControlRequiredMarker,
  css`
  /* One real <input> stretched invisibly across the presentational segments: the native
     integration point for SMS autofill, IME composition, mobile keyboards and selection, while the
     fixed-cell key/paste handlers map editing intents into the visual model. It also keeps the
     control to the single tab stop the WAI-ARIA text-input pattern expects. */
  [part~='segments'] {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--segment-gap, var(--lr-space-xs));
    inline-size: fit-content;
    ${iconHitTarget}
    max-inline-size: 100%;
    overflow-inline: auto;
    overflow-block: hidden;
  }
  :host([appearance='contained']) [part~='segments'] {
    gap: 0;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--_lr-otp-input-radius-base);
    background: var(--lr-color-surface-raised);
    transition: var(--_lr-motion-animation, border-color var(--lr-transition-fast));
  }
  /* The contained row is the only visible edge, so it is the one that steps under the pointer. */
  /* no-pressed-state: a press focuses the overlaid native input, and the focused segment then
     paints its own active ring, as on the segment hover rule below. */
  :host([appearance='contained']:not(:disabled, [data-invalid])) [part~='segments']:hover {
    border-color: var(--lr-otp-input-hover-border-color, var(--lr-color-brand));
  }
  [part='control'] {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    margin: 0;
    padding: 0;
    border: none;
    background: none;
    /* Transparent rather than hidden: a hidden input cannot take focus or show a native autofill
       affordance; opacity: 0 keeps it a real, focusable text field. */
    color: transparent;
    caret-color: transparent;
    font: inherit;
    letter-spacing: 0;
    opacity: 0;
    cursor: text;
  }
  /* :disabled, not [disabled] -- only the native pseudo-class tracks disablement cascaded from an
     ancestor <fieldset disabled>, which never touches this element's own attribute. */
  :host(:disabled) [part='control'] {
    cursor: not-allowed;
  }

  [part~='segment'] {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    inline-size: var(--_lr-otp-input-segment-size);
    block-size: var(--_lr-otp-input-segment-size);
    padding: 0;
    border: var(--lr-border-width-thin) solid var(--_lr-otp-input-segment-border);
    border-radius: var(--lr-otp-input-segment-radius, var(--_lr-otp-input-segment-radius-default));
    background: var(--lr-otp-input-segment-fill, var(--_lr-otp-input-segment-fill-default));
    color: var(--lr-color-text);
    font-variant-numeric: tabular-nums;
    font-size: var(--_lr-field-font-size, var(--lr-form-control-font-size, var(--lr-theme-form-control-font-size, var(--lr-font-size-m))));
    line-height: var(--lr-line-height-snug);
    transition: var(--_lr-motion-animation, border-color var(--lr-transition-fast), box-shadow var(--lr-transition-fast));
  }
  /* State in the part name -- ::part(segment)[data-active] never matches. Before the active rule:
     like every field's invalid edge, this one yields to the focused segment's own edge. */
  [part~='invalid'] {
    border-color: var(--_lr-otp-input-invalid-border);
  }
  [part~='active'] {
    border-color: var(--lr-otp-input-active-border-color, var(--lr-focus-ring-color));
    /* Transparent until forced colours paint it: there the brand border alone is too thin a
       focus cue, as in lr-combobox. */
    outline: var(--lr-border-width-medium) solid transparent;
    /* Inset: the segment row scrolls (overflow clips both axes), so an outer ring would be cut off
       on the row's edge segments. */
    box-shadow: inset 0 0 0 var(--lr-focus-ring-width) var(--lr-otp-input-active-ring-color, var(--lr-focus-ring-color));
  }
  /* Hover steps the segment borders like the sibling text fields. The native input overlays the
     whole row, so the pointer is over the field, never one segment: every idle segment steps
     together. The active and invalid segments keep their own edge, and the contained appearance
     has no segment border to step. */
  /* no-pressed-state: a press focuses the overlaid native input, and the focused segment then
     paints its own active ring, as on the sibling text fields. */
  :host(:where(:not(:disabled, [appearance='contained']))) [part~='field']:hover [part~='segment']:where(:not([part~='active'], [part~='invalid'])) {
    border-color: var(--lr-otp-input-hover-border-color, var(--lr-color-brand));
  }
  /* The contained row has no per-segment edges, so its invalid edge is the row's own. */
  :host([appearance='contained']) [part~='invalid']:not([part~='active']) {
    border-color: var(--_lr-otp-input-segment-border);
  }
  :host([appearance='contained'][data-invalid]) [part~='segments'] {
    border-color: var(--_lr-otp-input-invalid-border);
  }
  :host(:disabled) [part~='segment'] {
    opacity: var(--lr-opacity-disabled);
  }

  [part~='segment-literal'] {
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
    user-select: none;
  }

  /* Display-only masking: the real characters stay in value and in the input the screen reader
     reads, like a password field's dots. Generated content, not rendered text, so the glyph cannot
     reach an accessible name -- the segment boxes are aria-hidden and ::after content is not
     exposed to assistive technology anyway. placeholder-mask is the same glyph in a still-empty
     segment, so the field reads as a fixed-length code before any entry. */
  [part~='masked']::after,
  [part~='placeholder-mask']::after {
    content: var(--mask-char, var(--lr-otp-input-mask-char, var(--_lr-otp-input-mask-char-default)));
  }
  /* An unentered glyph is a placeholder, so it sits quieter than an entered character. */
  [part~='placeholder-mask'] {
    color: var(--lr-otp-input-placeholder-color, var(--lr-color-text-quiet));
  }
`,
  formControlSupportingText,
  css`
  @media (forced-colors: active) {
    /* no-pressed-state: pressing focuses the overlaid native input; the active segment carries the focus ring. */
    :host([appearance='contained']:not(:disabled, [data-invalid])) [part~='segments']:hover,
    :host(:where(:not(:disabled, [appearance='contained']))) [part~='field']:hover [part~='segment']:where(:not([part~='active'], [part~='invalid'])) {
      border-color: Highlight;
    }
    [part~='active'] {
      border-color: Highlight;
      outline-color: Highlight;
      /* Inside: the scrolling row clips an outer outline. */
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    :host(:where(:not([appearance='contained']))) [part~='invalid']:where(:not([part~='active'])),
    :host([appearance='contained'][data-invalid]) [part~='segments'] {
      border-style: dashed;
      border-color: LinkText;
    }
    :host(:disabled) [part~='segment'],
    :host(:disabled[appearance='contained']) [part~='segments'] {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }
`,
  formControlLabelDisplay,
  css`  ${formControlTouchFontFloor(css`[part='control']`)}
`,
  formControlLabelPlacement,
];
