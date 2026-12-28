import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';
import { formControlActionRow, activeFill, focusRing, focusRingInsetOffset, focusRingOutlineFrom, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlTextDirection, formControlFieldTransition, formControlFocusHalo, formControlInvalidBorder, formControlLabelDisplay, formControlLabelTypography, formControlRequiredMarker, formControlSupportingTone, formControlTextWrap, formControlTouchFontFloor } from '../../../internal/form-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles: CSSResultGroup = [
  formControlTextDirection,
  formControlAppearance,
  css`  :host {
    ${blockHost}
    --_lr-token-input-min-input-inline-size: var(--lr-size-4rem);
    /* Two-value shorthand, block axis first: inline half is this component's denser ladder
       (per-tier blocks below), block half the shared form-control ladder so it cannot outgrow the
       height floor beside it -- see the [part='input-wrapper'] comment. */
    --_lr-token-input-padding: var(--lr-form-control-padding-block)
      var(--lr-space-xs);
    --_lr-token-input-font-size: var(--lr-theme-form-control-font-size, var(--lr-font-size-md-sm));
    --_lr-token-input-token-padding: var(--lr-space-2xs) var(--lr-space-xs);
    --_lr-token-input-gap: var(--lr-space-xs);
    --_lr-token-input-token-gap: var(--lr-space-2xs);
    --_lr-token-input-radius: var(--lr-form-control-radius);
    --_lr-token-input-token-radius: var(--lr-radius);
    /* The row's height floor is the one shared form-control ladder (internal/sizes.styles.ts), so
       --lr-theme-form-control-height-* retunes this control and every sibling field together; it
       matches both tier spellings, so size="small" needs no alias rule. */
    --_lr-token-input-control-min-height: var(--lr-form-control-height);
    /* --lr-token-input-control-height is deliberately not declared here, as in
       lr-input/lr-select/lr-combobox: an exact-height escape hatch read only through the var()
       fallback on [part='input-wrapper'] below. */
    /* The shared field focus halo (internal/form-control.styles.ts). Only this private copy is
       declared; the PUBLIC name stays undeclared, so a value set on :root or any ancestor still
       reaches this row. */
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    /* The shared opt-in field transition, resolved the same way as lr-input's. */
    --_lr-form-control-transition: var(--lr-form-control-transition, none);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='form-control'],
  [part~='input-wrapper'],
  [part~='input'],
  [part~='suggestions'],
  [part~='form-control-label'],
  [part~='clear-button'],
  [part~='token-label'],
  [part~='token-editor'] {
    --_lr-token-input-resolved-gap: var(--lr-token-input-gap, var(--_lr-token-input-gap));
    --_lr-token-input-resolved-radius: var(--lr-token-input-radius, var(--_lr-token-input-radius));
    --_lr-token-input-placeholder: var(--lr-token-input-placeholder-color, var(--lr-color-text-quiet));
  }
  :host([pill]) {
    --_lr-token-input-radius: var(--lr-radius-pill);
    --_lr-token-input-token-radius: var(--lr-radius-pill);
  }
  /* Inline padding, text size and chip padding stay this component's denser ladder: m runs 0.25rem
     and --lr-font-size-md-sm against the shared ladder's 0.75rem and --lr-font-size-m. The block
     half stays --lr-form-control-padding-block at every tier -- that axis pays for the height floor
     (see [part='input-wrapper']). Both tier spellings match, since the height ladder accepts
     size="small". */
  :host([size="2xs"]) {
    --_lr-token-input-padding: var(--lr-form-control-padding-block)
      var(--lr-size-0-0625rem);
    --_lr-token-input-font-size: var(--lr-font-size-2xs);
    --_lr-token-input-token-padding: 0 var(--lr-space-2xs);
  }
  :host([size="xs"]) {
    --_lr-token-input-padding: var(--lr-form-control-padding-block)
      var(--lr-size-0-125rem);
    --_lr-token-input-font-size: var(--lr-font-size-xs);
    --_lr-token-input-token-padding: var(--lr-size-1px) var(--lr-space-2xs);
  }
  :host([size="s"]),
  :host([size="small"]) {
    --_lr-token-input-padding: var(--lr-form-control-padding-block)
      var(--lr-space-xs);
    --_lr-token-input-font-size: var(--lr-font-size-sm);
    --_lr-token-input-token-padding: var(--lr-space-2xs) var(--lr-space-xs);
  }
  :host([size="l"]),
  :host([size="large"]) {
    --_lr-token-input-padding: var(--lr-form-control-padding-block)
      var(--lr-space-m);
    --_lr-token-input-font-size: var(--lr-font-size-lg);
    --_lr-token-input-token-padding: var(--lr-space-xs) var(--lr-space-s);
  }
  :host([size="xl"]) {
    --_lr-token-input-padding: var(--lr-form-control-padding-block)
      var(--lr-space-l);
    --_lr-token-input-font-size: var(--lr-font-size-xl);
    --_lr-token-input-token-padding: var(--lr-space-s) var(--lr-space-m);
  }
  [part="form-control"] {
    display: grid;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--_lr-token-input-resolved-gap);
  }
  [part="form-control-label"] {
    ${formControlLabelTypography({ size: css`inherit`, color: css`var(--lr-color-text)` })}
    /* --lr-form-control-label-gap replaces the row gap under the label; unset, the margin is zero. */
    margin-block-end: calc(
      var(--lr-form-control-label-gap, var(--_lr-token-input-resolved-gap)) -
        var(--_lr-token-input-resolved-gap)
    );
  }
  /* The required marker comes from the one shared sheet (internal/form-control.styles.ts), keeping
     its glyph, colour and spacing consumer-settable. */
`,
  formControlRequiredMarker,
  formControlLabelDisplay,
  css`  /* min-block-size is a FLOOR on a border-box, so it sets the height only while content stays
     under it -- and the content is the draft input, whose line-height: normal box is an
     ambient-font metric varying by machine. Hence shared-ladder block padding, not the denser
     inline one: with it and the zeroed input padding below, content is <= lr-input's at every tier
     (per-tier font-size never exceeds the ladder's), so this row's floor wins wherever lr-input's
     does and the two align in a toolbar. Widen past the ladder and the font decides the height. */
  [part~='input-wrapper'] {
    display: flex;
    flex-wrap: wrap;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-x: hidden;
    overflow-y: auto;
    align-items: center;
    gap: var(--_lr-token-input-resolved-gap);
    min-block-size: var(
      --lr-token-input-control-height,
      var(
        --lr-token-input-control-min-height,
        var(--_lr-token-input-control-min-height)
      )
    );
    block-size: var(--lr-token-input-control-height, auto);
    padding: var(--lr-token-input-padding, var(--_lr-token-input-padding));
    font-size: var(
      --lr-token-input-font-size,
      var(--_lr-field-font-size, var(--_lr-token-input-font-size))
    );
    /* Resting edge and fill as inline var() fallbacks, never :host declarations, so an ancestor or
       :root value still wins -- the same quartet lr-input/lr-textarea already publish. */
    border: var(--lr-border-width-thin) solid
      var(--lr-token-input-border-color, var(--_lr-form-control-border-color));
    border-radius: var(--_lr-token-input-resolved-radius);
    background: var(--lr-token-input-fill, var(--_lr-form-control-fill));
    ${formControlFieldTransition}
  }
  [part~="input-wrapper"]:focus-within {
    border-color: var(
      --lr-token-input-focus-border-color,
      var(--lr-color-brand)
    );
    ${focusRing}
    /* Opt-in replacement for the focus outline (for example with the shared halo). Forced colours
       below always restore the standard ring, so a visible indicator cannot be removed. */
    ${focusRingOutlineFrom('--lr-form-control-focus-outline')}
    ${formControlFocusHalo}
  }
  @media (forced-colors: active) {
    [part~="input-wrapper"]:focus-within {
      ${focusRing}
    }
  }
  /* padding-block: 0 replaces the UA's 1px default, as lr-input does on its [part='input']: the
     wrapper above owns this row's block padding, and the UA's spent two more pixels of the floor's
     budget per tier, pushing the dense tiers over their floor and handing the height to the
     font. */
  [part="input"] {
    flex: 1 1 var(--lr-token-input-input-inline-size, var(--lr-size-8rem));
    min-inline-size: var(
      --lr-token-input-min-input-inline-size,
      var(--_lr-token-input-min-input-inline-size)
    );
    padding-block: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
  }
  [part="input"]::placeholder {
    color: var(--_lr-token-input-placeholder);
  }
  /* Mirrors lr-combobox's [part='start']/[part='end'] wrappers: the span is always present so JS
     can toggle hidden -- and an author display rule beats the UA's [hidden] rule at any
     specificity, so declaring display here makes the override below required. */
  [part="start"],
  [part="end"] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    color: var(--lr-color-text-quiet);
  }
  /* The tokens stay direct flex items of the row; a consumer may override display to box them. */
  [part="tags"] {
    display: contents;
  }
  .clear-action { ${formControlActionRow} }
  [part="clear-button"] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    padding: var(--lr-space-2xs);
    border: 0;
    border-radius: var(--_lr-token-input-resolved-radius);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    line-height: var(--lr-line-height-none);
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }
  [part="clear-button"]:hover {
    color: var(--lr-color-text);
  }
  [part="clear-button"]:active {
    color: var(--lr-color-text);
    background: ${activeFill('var(--lr-color-surface)')};
  }
  [part="clear-button"]:focus-visible {
    ${focusRing}
  }
  [part~="token"] {
    display: inline-flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    align-items: center;
    gap: var(--lr-token-input-token-gap, var(--_lr-token-input-token-gap));
    padding: var(
      --lr-token-input-token-padding,
      var(--_lr-token-input-token-padding)
    );
    /* Its own radius and text hooks, defaulting like lr-select's and lr-combobox's chips rather
       than to the field's corner, so one selected-value chip reads the same in all three. */
    border-radius: var(--lr-token-input-token-radius, var(--_lr-token-input-token-radius));
    background: var(--lr-token-input-token-bg, var(--lr-color-brand-quiet));
    color: var(--lr-token-input-token-color, var(--lr-color-text));
  }
  [part~="token"] > span:first-child {
    min-inline-size: 0;
  }
  /* Same reachability rule as lr-combobox's [part='tag-label']: the ellipsis needs a
     non-wrapping line to fire, and overflow-wrap: anywhere would break the token mid-word. */
  [part~="token"] > span:first-child,
  [part~="token-label"] {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="previous-page"], [part="next-page"] {
    ${iconHitTarget}
    padding-inline: var(--lr-space-xs);
    border: 0;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  :is([part="previous-page"], [part="next-page"]):where([aria-disabled="false"]):hover {
    background: var(--lr-color-brand-quiet);
  }
  :is([part="previous-page"], [part="next-page"]):where([aria-disabled="false"]):active {
    background: var(--lr-color-brand);
    color: var(--lr-color-on-brand);
  }
  :is([part="previous-page"], [part="next-page"]):focus-visible { ${focusRing} }
  :is([part="previous-page"], [part="next-page"]):where([aria-disabled="true"]) {
    cursor: default;
    opacity: var(--lr-opacity-disabled);
  }
  [part~="remove"] {
    display: inline-flex;
    flex: 0 0 auto;
    ${iconHitTarget}
    border: 0;
    padding: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    /* Hover/active below only repaint background, so that is all this needs; without it this
       button's fill snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
    ${iconCentring}
  }
  [part~="remove"]:not(:disabled):hover {
    background: var(
      --lr-token-input-remove-hover-bg,
      var(--lr-token-input-action-hover-bg, var(--lr-color-brand-quiet))
    );
  }
  [part~="remove"]:not(:disabled):active {
    background: var(
      --lr-token-input-remove-active-bg,
      ${activeFill('var( --lr-token-input-remove-hover-bg, var(--lr-token-input-action-hover-bg, var(--lr-color-brand-quiet)) )')}
    );
  }
  /* The token clips its overflow for the ellipsis, so its actions draw their rings inside. */
  [part~="remove"]:focus-visible {
    ${focusRingInsetOffset}
  }
  [part~="remove"][aria-disabled="true"] {
    cursor: default;
    opacity: var(--lr-opacity-disabled);
  }
  [part~="remove"]:disabled {
    cursor: default;
  }
  [part~="remove"][aria-disabled="true"]:hover,
  [part~="remove"][aria-disabled="true"]:active {
    background: transparent;
  }
  /* Only rendered while [editable] is set, so a non-editable token row keeps its plain,
     non-focusable text span and its current metrics. */
  [part~="token-label"] {
    align-content: center;
    ${iconHitTarget}
    border-radius: var(--_lr-token-input-resolved-radius);
    cursor: pointer;
    /* Hover/active below only repaint background, so that is all this needs; without it this
       token's fill snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
  }
  :host(:where(:not(:disabled):not([readonly]))) [part~="token-label"]:hover {
    background: var(
      --lr-token-input-edit-hover-bg,
      var(--lr-token-input-action-hover-bg, var(--lr-color-brand-quiet))
    );
  }
  :host(:where(:not(:disabled):not([readonly]))) [part~="token-label"]:active {
    background: var(
      --lr-token-input-edit-active-bg,
      ${activeFill('var( --lr-token-input-edit-hover-bg, var(--lr-token-input-action-hover-bg, var(--lr-color-brand-quiet)) )')}
    );
  }
  [part~="token-label"]:focus-visible {
    ${focusRingInsetOffset}
  }
  :host(:disabled) [part~="token-label"],
  :host([readonly]) [part~="token-label"] {
    cursor: default;
  }
  [part="token-editor"] {
    inline-size: var(--lr-token-input-editor-inline-size, var(--lr-size-6rem));
    max-inline-size: 100%;
    border: 0;
    outline: 0;
    padding: 0;
    background: transparent;
    color: inherit;
    font: inherit;
  }
  [part="token-editor"]::placeholder {
    color: var(--_lr-token-input-placeholder);
  }
`,
  formControlSupportingTone,
  css`  /* :host(:disabled), not :host([disabled]) -- only the pseudo-class matches an ancestor
     <fieldset disabled> cascade (see effectiveDisabled in token-input.class.ts), which the
     attribute selector misses. Mirrors lr-select/lr-combobox. */
  :host(:disabled) {
    opacity: var(--lr-opacity-disabled);
  }
  /* Dimmed once, by the host. */
  :host(:disabled) :is([part="previous-page"], [part="next-page"], [part~="remove"]) {
    opacity: 1;
  }
  [part="form-control-label"],
  [part="hint"],
  [part="error"] {
    ${formControlTextWrap}
  }
  ${formControlInvalidBorder(css`[part~="input-wrapper"]`, css`--lr-token-input-invalid-border-color`)}
  ${formControlTouchFontFloor(css`[part="input"], [part="token-editor"]`)}
  /* Chips are told apart from the row only by their fill, which forced colors replace; a system
     colour edge keeps each one visible without changing its size. */
  ${forcedColorsInteractiveOutline('[part="clear-button"]:not(:disabled), [part="previous-page"]:not([aria-disabled="true"]), [part="next-page"]:not([aria-disabled="true"]), [part~="remove"]:not(:disabled):not([aria-disabled="true"]), :host(:not(:disabled):not([readonly])) [part~="token-label"]')}
  @media (forced-colors: active) {
    [part~="token"] {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host(:state(user-invalid):where(:not([open]))) [part~="input-wrapper"]:where(:not(:focus-within)) {
      border-style: dashed;
      border-width: var(--lr-border-width-medium);
      border-color: LinkText;
    }
    :host(:disabled) {
      opacity: 1;
    }
    :host(:disabled) [part~="input-wrapper"] {
      border-color: GrayText;
      color: GrayText;
    }
    :host(:disabled) [part~="token"] {
      outline-color: GrayText;
      color: GrayText;
    }
    :is([part="previous-page"], [part="next-page"]):where([aria-disabled="true"]),
    [part~="remove"]:is(:disabled, [aria-disabled="true"]),
    [part="clear-button"]:disabled {
      opacity: 1;
      color: GrayText;
    }
  }
`,
  formControlLabelPlacement,
];
