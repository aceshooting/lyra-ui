import { formControlActionRow, activeFill, activeTint, disabledControl, focusRing, formControlIconHitTarget, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  formControlTextDirection,
  formControlFocusHalo,
  formControlFieldTransition,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { dataStateRetryStyles } from '../../../internal/data-state-renderer.styles.js';
import {
  listboxControlCommon,
  listboxGlassStyles,
  listboxOptionChrome,
  listboxPopupBase,
} from '../../../internal/listbox-field.styles.js';

export const styles: CSSResultGroup = [css`
  ${formControlTextDirection}
  :host {
    display: block;
    /* Two-value shorthand, block axis first. Only the INLINE half is this component's own per-tier
       geometry; the BLOCK half is the shared ladder's --lr-form-control-padding-block at every
       tier, since that axis pays for the trigger's height floor -- see the [part='combobox']
       comment below. */
    --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block)
      var(--lr-space-s);
    /* Height and text size come from the one shared form-control ladder (internal/sizes.styles.ts)
       rather than a sixth private copy. The ladder matches both spellings of every tier, so
       size="small" and size="s" resolve identically with no per-component alias rules. */
    --_lr-combobox-trigger-min-height: var(--lr-form-control-height);
    --_lr-combobox-font-size: var(--lr-form-control-font-size);
    --_lr-combobox-tag-padding: var(--lr-size-0-1rem) var(--lr-size-0-4rem);
    --_lr-combobox-tag-font-size: var(--lr-font-size-sm);
    /* The decorative indicator fits the row's content box; explicit expand-size overrides
       remain authoritative and can grow the row. */
    --_lr-combobox-expand-size: min(
      var(--lr-size-1-75rem),
      max(0px, calc(var(--lr-form-control-height) - 2 * var(--lr-form-control-padding-block) - 2 * var(--lr-border-width-thin)))
    );
    /* Gap and radius do not vary by size tier, so each is declared once here rather than per
       :host([size='...']) block -- mirrors lr-button's --lr-button-gap/--lr-button-radius. */
    --_lr-combobox-gap: var(--lr-space-xs);
    --_lr-combobox-radius: var(--lr-form-control-radius);
    /* Fill/border pair swapped per appearance below, as
       lr-input/lr-textarea/lr-otp-input/lr-time-input do -- a property re-pointed on :host, never a
       :host([appearance='...']) [part='combobox'] rule. That form is (0,3,0), out-ranking every
       [part='combobox'] state rule ([part='combobox']:focus-within is (0,2,0)), so
       appearance="filled" reinstated its transparent border over the focus rule's brand one,
       leaving no visible focus indicator (WCAG 2.4.7; the focus rule's only outline is the
       forced-colors 'solid transparent' hook, and [part='combobox-input'] carries outline: none).
       Re-pointing a property cannot regress that way -- no [part] rule out-ranks another. */
    --_lr-combobox-fill: var(--lr-color-surface);
    --_lr-combobox-border-color: var(--lr-color-border);
    /* Same re-pointing pattern for the text color: only the accent tier below overrides it, so
       every other appearance keeps the ambient inherited color exactly as before. */
    --_lr-combobox-text-color: inherit;
    /* The shared field focus halo (internal/form-control.styles.ts). Only this private copy is
       declared; the PUBLIC name stays undeclared, so a value set on :root or any ancestor still
       reaches this row. */
    --_lr-form-control-focus-shadow: var(
      --lr-form-control-focus-shadow,
      var(--lr-combobox-trigger-shadow, none)
    );
    --_lr-form-control-transition: var(--lr-form-control-transition, none);
    /* --lr-combobox-trigger-height is deliberately undeclared: read only through the two var()
       fallbacks on [part='combobox'] below, so any declared value (even 'auto') dead-arms them and
       makes --lr-combobox-trigger-min-height dead code. The per-tier floor then falls out of the
       fallback, and any override pins an exact height. */
  }
  :host([pill]) {
    --_lr-combobox-radius: var(--lr-radius-pill);
  }
  :host([appearance="filled"]) {
    --_lr-combobox-fill: var(--lr-color-surface-raised);
    --_lr-combobox-border-color: transparent;
  }
  :host([appearance="filled-outlined"]) {
    --_lr-combobox-fill: var(--lr-color-surface-raised);
  }
  /* Ported from lr-select's own [appearance='plain']/[appearance='accent'] trigger rules
     (select.styles.ts), adapted to this component's private-custom-property-on-:host pattern
     rather than a [part='combobox'] rule -- see the comment above for why that form is required
     here. */
  :host([appearance="plain"]) {
    --_lr-combobox-fill: transparent;
    --_lr-combobox-border-color: transparent;
  }
  :host([appearance="accent"]) {
    --_lr-combobox-fill: var(--lr-color-brand);
    --_lr-combobox-border-color: transparent;
    --_lr-combobox-text-color: var(--lr-color-on-brand);
  }
  /* The quiet-text tokens below are too low-contrast on the loud brand fill, so placeholder,
     expand icon, start/end adornments and tags ride the trigger's own on-brand text color instead
     -- the same treatment lr-select applies to its own trigger children. */
  :host([appearance="accent"]) [part="start"],
  :host([appearance="accent"]) [part="end"],
  :host([appearance="accent"]) [part="expand-icon"],
  :host([appearance="accent"]) [part="clear-button"],
  :host([appearance="accent"]) [part="spinner"],
  :host([appearance="accent"]) [part="unknown-value"],
  :host([appearance="accent"]) [part="combobox-input"]::placeholder {
    color: inherit;
  }
  /* The default hover steps quiet text up to --lr-color-text, which is dark on the brand fill:
     the accent clear button keeps the on-brand color and takes a currentColor tint instead. */
  :host([appearance="accent"]) [part="clear-button"]:where(:not(:disabled)):hover {
    color: inherit;
    background: color-mix(in srgb, currentColor 16%, transparent);
    border-radius: var(--lr-radius);
  }
  :host([appearance="accent"]) [part="clear-button"]:where(:not(:disabled)):active {
    background: ${activeTint('currentColor')};
  }
  /* [part~=] because the "+N" overflow indicator carries two names ('tag tag-overflow'); matches
     lr-select's identical selector for the same reason. */
  :host([appearance="accent"]) [part~="tag"] {
    background: color-mix(in srgb, currentColor 20%, transparent);
    color: inherit;
  }
  /* What remains per tier is this component's own geometry -- the selected-tag chip and the
     decorative expand glyph -- not a form-control height/text ladder, so not part of the shared
     one. Each tier matches both spellings because the shared ladder accepts size="small", and tags
     silently ignoring it would be worse than never accepting it. */
  :host([size="2xs"]) {
    --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block)
      var(--lr-space-2xs);
    --_lr-combobox-tag-padding: 0 var(--lr-size-0-25rem);
    --_lr-combobox-tag-font-size: var(--lr-font-size-2xs);
    --_lr-combobox-expand-size: var(--lr-size-1rem);
  }
  :host([size="xs"]) {
    --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block)
      var(--lr-space-xs);
    --_lr-combobox-tag-padding: 0 var(--lr-size-0-25rem);
    --_lr-combobox-tag-font-size: var(--lr-font-size-2xs);
    --_lr-combobox-expand-size: var(--lr-size-1rem);
  }
  :host([size="s"]),
  :host([size="small"]) {
    --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block)
      var(--lr-space-xs);
    --_lr-combobox-tag-padding: var(--lr-size-0-05rem) var(--lr-size-0-3125rem);
    --_lr-combobox-tag-font-size: var(--lr-font-size-xs);
    --_lr-combobox-expand-size: var(--lr-size-1-25rem);
  }
  :host([size="l"]),
  :host([size="large"]) {
    --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block)
      var(--lr-space-m);
    --_lr-combobox-tag-padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
    --_lr-combobox-tag-font-size: var(--lr-font-size-md-sm);
  }
  :host([size="xl"]) {
    --_lr-combobox-trigger-padding: var(--lr-form-control-padding-block)
      var(--lr-space-l);
    --_lr-combobox-tag-padding: var(--lr-size-0-25rem) var(--lr-size-0-625rem);
    --_lr-combobox-tag-font-size: var(--lr-font-size-m);
  }
  ${formControlChrome}
  ${formControlLabelPlacement}

  ${formControlRequiredMarker}

  /* min-block-size is a border-box floor, so it sets the height only while the row's content stays
     under it -- and that content includes the search input, whose line-height: normal follows
     whatever font the ambient stack resolves; system-ui differs per machine, so any tier reaching
     the floor renders differently on each. Keeping block padding on the shared ladder and zeroing
     the input's UA block padding below holds content under the floor at every tier, which is what
     lines this trigger up with lr-input/lr-select/lr-button in a toolbar row -- the promise
     sizes.styles.ts makes. */
  [part='combobox'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-combobox-gap, var(--_lr-combobox-gap));
    inline-size: 100%;
    min-block-size: var(
      --lr-combobox-trigger-height,
      var(
        --lr-combobox-trigger-min-height,
        var(--_lr-combobox-trigger-min-height)
      )
    );
    box-sizing: border-box;
    /* Pinned only when --lr-combobox-trigger-height is set; 'auto' otherwise, so the row grows to
       fit its content (and a wrapping tag row in multiple mode). */
    block-size: var(--lr-combobox-trigger-height, auto);
    padding: var(
      --lr-combobox-trigger-padding,
      var(--_lr-combobox-trigger-padding)
    );
    /* The public arm the private pair above never had: a consumer value wins, and with nothing set
       the per-appearance private default resolves exactly as before. Read through an inline
       fallback rather than declared on :host, so an ancestor value is never shadowed. */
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
  [part="combobox"]:focus-within {
    /* The open/focused edge, now a real hook rather than a hardcoded brand token -- the one state
       this row had no way to retheme without a ::part rule. The forced-colors outline below and the
       halo are additive: neither replaces this border. */
    border-color: var(--lr-combobox-open-border-color, var(--lr-color-brand));
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }
  :host(:disabled) [part="combobox"] {
    /* Shared library-wide disabled-state token; still 0.5 by fallback, so no visual change here. */
    ${disabledControl}
  }

  [part="start"],
  [part="end"] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    color: var(--lr-color-text-quiet);
  }

  .control-contents {
    display: contents;
  }
  ${listboxControlCommon}

  [part="tags"] {
    display: contents;
  }
  /* [part~=] because the "+N" overflow indicator carries two names ('tag tag-overflow'); state
     lives in the part name because a state selector after ::part() never matches. */
  [part~="tag"] {
    display: inline-flex;
    min-inline-size: 0;
    max-inline-size: min(100%, var(--tag-max-size, var(--lr-size-12rem)));
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-combobox-tag-padding, var(--_lr-combobox-tag-padding));
    font-size: var(
      --lr-combobox-tag-font-size,
      var(--_lr-combobox-tag-font-size)
    );
    background: var(--lr-combobox-tag-bg, var(--lr-color-brand-quiet));
    color: var(--lr-combobox-tag-color, var(--lr-color-text));
    border-radius: var(--lr-combobox-tag-radius, var(--lr-radius));
  }
  /* A committed value with no matching option/row (a stale value, or a programmatic assignment
     that never matched anything): render distinguishably rather than leaking a bare, unexplained
     label -- mirrors lr-model-select's dashed/italic stale-value treatment. Never shown while a
     source fetch is still loading or for an allowCustomValue commit -- see isUnknownValue(). */
  [part="combobox-input"][data-unknown-value] {
    font-style: italic;
  }
  [part="tag"][data-unknown-value] [part="tag__content"] {
    font-style: italic;
  }
  [part="tag"][data-unknown-value] {
    border: var(--lr-border-width-thin)
      var(--lr-combobox-unknown-value-border-style, dashed)
      var(--lr-combobox-unknown-value-border-color, var(--lr-color-border));
  }
  /* The synthetic listbox row for an unmatched committed value (withUnknownOption): the same
     dashed and italic treatment the trigger and tags already use, so they read as one thing. */
  [part~="option"][data-unknown-value] [part="option-label"] {
    font-style: italic;
  }
  [part~="option"][data-unknown-value] {
    border: var(--lr-border-width-thin)
      var(--lr-combobox-unknown-value-border-style, dashed)
      var(--lr-combobox-unknown-value-border-color, var(--lr-color-border));
  }
  [part="unknown-value"] {
    flex: 0 0 auto;
    margin-inline-start: var(--lr-space-2xs);
    font-size: var(--lr-size-0-6875rem);
    font-style: normal;
    font-weight: var(--lr-font-weight-normal);
    color: var(--lr-color-text-quiet);
    white-space: nowrap;
  }
  /* Quiet text on the tag's quiet brand fill falls below text contrast at this badge size, so the
     badge inside a tag takes the tag's own text color. */
  [part~="tag"] [part="unknown-value"] {
    color: inherit;
  }
  /* Keeps the full target inside the tag's layout box without overhanging adjacent tags or controls
     under coarse pointers (matching lr-chip's [part='remove-button'] contract). */
  [part~="tag__remove-button"] {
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

  [part="combobox-input"] {
    flex: 1 1 var(--lr-size-6ch);
    min-inline-size: var(--lr-size-4ch);
    /* 0, not the UA's 1px default -- the same neutralisation lr-input applies to its
       [part='input']. The trigger row already owns this control's block padding; leaving the UA's
       on too spent two more pixels of the floor's budget at every tier, which pushed the dense
       tiers over their floor and handed the rendered height to the ambient font. */
    padding-block: 0;
    border: none;
    outline: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: var(--lr-combobox-input-text-align, start);
  }
  :host(:not([dir='auto' i]):dir(ltr)) input[part="combobox-input"][dir='auto'] {
    text-align: var(--lr-combobox-input-text-align, left);
  }
  :host(:not([dir='auto' i]):dir(rtl)) input[part="combobox-input"][dir='auto'] {
    text-align: var(--lr-combobox-input-text-align, right);
  }

  [part="combobox-input"]::placeholder {
    color: var(--lr-color-text-quiet);
  }

  .clear-action { ${formControlActionRow} }
  [part="clear-button"],
  [part="expand-icon"] {
    flex: 0 0 auto;
    display: inline-flex;
    border: none;
    background: none;
    color: var(--lr-color-text-quiet);
    padding: var(--lr-space-xs);
    ${iconCentring}
  }
  /* Keeps its compact box rather than the interactive floor below: a decorative indicator nobody
     taps directly should not push every tier's trigger row taller. The row itself opens the listbox
     via onComboMouseDown. */
  [part="expand-icon"] {
    box-sizing: border-box;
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
  /* Unlike [part='expand-icon'], [part='clear-button'] is a real focusable <button>
     (combobox.class.ts's @click), so it takes the shared icon-button hit-area floor instead of
     the capped box above -- but capped by the tier's own --lr-form-control-height (never below the
     24px WCAG 2.5.8 minimum), matching lr-input's/lr-date-input's own clear-button ladder so a
     compact combobox row does not get forced to the full 40px floor. */
  [part="clear-button"] {
    cursor: pointer;
    ${interactiveTransition}
    font: inherit;
    ${formControlIconHitTarget}
    /* Again after the font shorthand above, which resets line-height. */
    ${iconCentring}
  }
  /* Decorative and aria-hidden: the listbox loading row and the busy request carry the meaning,
     so the glyph takes no pointer feedback. */
  [part="spinner"] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--lr-size-1em);
    block-size: var(--lr-size-1em);
    color: var(--lr-color-text-quiet);
    /* The motion scope collapses durations to near zero; an infinite spin at that duration would
       strobe, so a reduced-motion scope drops the animation itself. */
    animation: var(--_lr-motion-animation, lr-combobox-spin var(--lr-duration-ambient) var(--lr-easing-linear) infinite);
  }
  [part="spinner"] svg {
    inline-size: 100%;
    block-size: 100%;
  }
  @keyframes lr-combobox-spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part="spinner"] {
      animation: none;
    }
    [part="listbox"],
    :host([open]) [part="listbox"][data-positioned] {
      transition: none !important;
      transform: none;
    }
  }
  /* Mirrors <lr-input>'s [part='clear-button']:hover -- the same quiet-to-full text token step, so
     mouse users get the feedback keyboard users get from the focus ring below. */
  [part="clear-button"]:where(:not(:disabled)):hover {
    color: var(--lr-color-text);
  }
  /* Pressed adds what hover cannot: hover already spent the colour step (quiet -> full text), so
     the press is a background pad mixed off the row's own surface, stronger by construction since
     --lr-color-mix-active is the larger of the two shared knobs. */
  [part="clear-button"]:where(:not(:disabled)):active {
    background: ${activeFill('var(--lr-color-surface)')};
    border-radius: var(--lr-radius);
  }
  /* Mirrors <lr-chip>'s [part='remove-button']:hover -- a currentColor-derived tint rather than a
     fixed token, since this part's rest color is 'inherit' (the tag's text color), not a quiet
     token to darken. */
  [part~="tag__remove-button"]:where(:not(:disabled)):hover {
    background: color-mix(in srgb, currentColor 16%, transparent);
  }
  /* Same currentColor idiom as the hover above, taken to the shared pressed strength -- 22% against
     the hover's 16%. */
  [part~="tag__remove-button"]:where(:not(:disabled)):active {
    background: ${activeTint('currentColor')};
  }
  /* Both buttons render natively disabled while the combobox is readonly or disabled, and a
     disabled button still matches :hover: no pointer cursor or hover/press paint then. */
  [part="clear-button"]:disabled,
  [part~="tag__remove-button"]:disabled {
    cursor: default;
  }
  :host(:disabled) [part="clear-button"],
  :host(:disabled) [part~="tag__remove-button"] {
    cursor: not-allowed;
  }
  [part="clear-button"]:focus-visible,
  [part~="tag__remove-button"]:focus-visible {
    ${focusRing}
  }

  ${listboxPopupBase}
  [part="listbox"] {
    position: fixed;
    font-family: var(--lr-combobox-font-family, inherit);
    box-shadow: var(--lr-combobox-shadow, var(--lr-overlay-shadow-anchored, var(--lr-shadow-m)));
    /* Retain layout during the outgoing transition. Once it settles, hidden removes the
       closed popup from layout so its stale position cannot enlarge an ancestor's scroll area. */
    visibility: hidden;
    opacity: 0;
    /* A data-lr-motion="reduce" scope drops the offset and outranks --hide-duration. */
    transform: var(--_lr-motion-transform, translateY(var(--lr-size-neg-0-25rem)));
    /* One shorthand-valued private property per state: --lr-transition-fast is a full
       duration-plus-easing value, so it is only valid inside the transition shorthand. */
    --_lr-combobox-popup-transition: var(--_lr-motion-transition, var(--hide-duration, var(--lr-transition-fast)));
    transition: opacity var(--_lr-combobox-popup-transition),
      transform var(--_lr-combobox-popup-transition),
      visibility var(--_lr-combobox-popup-transition);
  }
  [part="option"] {
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="option"],
  .group-label,
  .loading,
  .empty,
  .source-error {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  :host([open]) [part="listbox"][data-positioned] {
    visibility: visible;
    opacity: 1;
    /* Not translateY(0): an identity transform would still make the open listbox a containing
       block for fixed-position content inside it. */
    transform: none;
    --_lr-combobox-popup-transition: var(--_lr-motion-transition, var(--show-duration, var(--lr-transition-fast)));
  }

  [part="option"][aria-selected="true"] {
    /* Per-component indirection (var() fallbacks to the shared brand tokens leave unset rendering
       unchanged), so a consumer can retheme just the selected row without hijacking
       --lr-color-brand library-wide. */
    background: var(--lr-combobox-option-selected-bg, transparent);
    border-color: var(
      --lr-combobox-option-selected-border-color,
      var(--lr-color-brand)
    );
    color: var(--lr-combobox-option-selected-color, var(--lr-color-brand));
    font-weight: var(
      --lr-combobox-option-selected-font-weight,
      var(--lr-font-weight-semibold)
    );
  }
  /* Must stay AFTER the [aria-selected='true'] rule above: all four are (0,2,0) on the same row, so
     source order alone decides the background. Reversed, the selected rule's
     --lr-combobox-option-selected-bg (transparent by default) swallowed hover, press and
     [data-active] -- the aria-activedescendant highlight -- so an arrow-keyed selected option
     showed nothing. The selected row keeps its affordance either way: that rule paints
     border-color/color/font-weight. */
  [part="option"]:where(:not([aria-disabled="true"])):hover,
  [part="option"][data-active] {
    background: var(
      --lr-combobox-option-active-bg,
      var(--lr-color-brand-quiet)
    );
  }
  /* Mixing the hover tint itself, not the bare token, keeps a consumer who retinted
     --lr-combobox-option-active-bg in charge of both states: the pressed row is always their
     colour, one shared step further toward the text colour. */
  [part="option"]:where(:not([aria-disabled="true"])):active {
    background: ${activeFill('var(--lr-combobox-option-active-bg, var(--lr-color-brand-quiet))')};
  }
  ${listboxOptionChrome}
  [part="option-icon"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
  }
  [part="option-badge"] {
    flex: 0 0 auto;
    padding: 0 var(--lr-space-xs);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-combobox-option-badge-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-xs);
  }
  [part="option-overflow"],
  [part="option-html-fallback"],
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
  [part="source-error-row"] {
    padding: var(--lr-space-xs) var(--lr-space-s);
  }
  ${dataStateRetryStyles}
  ${forcedColorsInteractiveOutline('[part="clear-button"]:not(:disabled), [part~="tag__remove-button"]:not(:disabled)')}

  @media (forced-colors: active) {
    :host([appearance="filled"]) [part="combobox"],
    :host([appearance="accent"]) [part="combobox"],
    :host([appearance="plain"]) [part="combobox"] {
      border-color: ButtonText;
    }
    [part~="tag"]:not([data-unknown-value]),
    [part="option-badge"] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    :host(:disabled) [part="combobox"],
    :host(:disabled) [part~="tag"] {
      border-color: GrayText;
    }
    [part="option"][aria-selected="true"]:where(:not([aria-disabled="true"])),
    [part="option"][data-active]:where(:not([aria-disabled="true"])),
    [part="option"][aria-selected="true"]:hover:not([aria-disabled="true"]),
    [part="option"][aria-selected="true"]:active:not([aria-disabled="true"]),
    [part="option"][data-active]:hover:not([aria-disabled="true"]),
    [part="option"][data-active]:active:not([aria-disabled="true"]),
    [part="option"]:where(:not([aria-disabled="true"])):hover,
    [part="option"]:where(:not([aria-disabled="true"])):active {
      forced-color-adjust: none;
      background-color: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    [part="option"]:is([aria-selected="true"], [data-active], :hover, :active):where(:not([aria-disabled="true"])) :is([part="option-sub"], [part="option-icon"]) {
      color: inherit;
    }
    [part="option"]:is([aria-selected="true"], [data-active], :hover, :active):where(:not([aria-disabled="true"])) [part="option-badge"] {
      background: Canvas;
      color: CanvasText;
      border-color: HighlightText;
    }
    [part="option"][aria-disabled="true"] {
      background-color: Canvas;
      border-color: transparent;
      color: GrayText;
      opacity: 1;
    }
    [part="option"][aria-disabled="true"][aria-selected="true"] {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part="option"][aria-disabled="true"] :is([part="option-sub"], [part="option-icon"]) {
      color: inherit;
    }
    [part="option"][aria-disabled="true"] [part="option-badge"] {
      background: Canvas;
      color: GrayText;
      border-color: GrayText;
    }
  }

  ${formControlInvalidBorder(css`[part="combobox"]`)}
  ${formControlTouchFontFloor(css`[part="combobox-input"]`)}
`, listboxGlassStyles];
