import { visuallyHidden } from '../../../internal/a11y.js';
import { activeFill, disabledControl, focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    /* Both knobs read the shared control ladder -- every tier, both the s/m/l and
       small/medium/large spellings, one selector list. The public --lr-pagination-* names come
       first so a consumer can retune this component alone; the fallbacks are the ladder's m tier,
       so this sheet stands alone. */
    --_lr-pagination-control-size: var(
      --lr-form-control-height,
      var(--lr-size-2-5rem)
    );
    --_lr-pagination-font-size: var(
      --lr-form-control-font-size,
      var(--lr-font-size-m)
    );
    --_lr-pagination-control-radius: var(--lr-radius);
    /* One knob for the icon / digit inset of the nav buttons and the page input, replacing a
       var(--lr-space-xs) at both sites. Uniform across tiers -- divergence would change the
       current rendering. --lr-pagination-control-size fixes the border-box footprint, so this
       moves the inset only, not the button size. */
    --_lr-pagination-control-padding: var(--lr-space-xs);
    /* Resting fill and border of every control, per appearance. Two properties rather than one
       rule per appearance keeps the consuming rule at a bare [part]'s weight: an
       :host([appearance=...]) [part=...] rule would land at (0,3,0) and out-rank the page-current
       chip and the hover/pressed rules, which sit at (0,1,0) and win on source order. */
    --_lr-pagination-control-bg-default: var(--lr-color-surface);
    --_lr-pagination-control-border-color-default: var(--lr-color-border);
  }
  :host([appearance="filled"]) {
    --_lr-pagination-control-bg-default: var(--lr-color-surface-raised);
    --_lr-pagination-control-border-color-default: transparent;
  }
  :host([appearance="filled-outlined"]) {
    --_lr-pagination-control-bg-default: var(--lr-color-surface-raised);
    --_lr-pagination-control-border-color-default: var(--lr-color-border);
  }
  :host([appearance="plain"]) {
    --_lr-pagination-control-bg-default: transparent;
    --_lr-pagination-control-border-color-default: transparent;
  }
  :host([appearance="accent"]) {
    --_lr-pagination-control-bg-default: var(--lr-color-brand-quiet);
    --_lr-pagination-control-border-color-default: var(--lr-color-brand);
  }
  [part~="base"] {
    /* Keep the hidden page mirror inside any ancestor scrollport. */
    position: relative;
    display: flex;
    align-items: center;
    /* Wrap rather than squeeze: when the summary's max-content and the controls no longer fit on
       one line, the controls move to their own line instead of crushing the summary to a sliver. */
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--lr-pagination-base-gap, var(--lr-space-m));
    min-inline-size: 0;
    font-size: var(--lr-pagination-font-size, var(--_lr-pagination-font-size));
  }
  [part="summary"] {
    flex: 1 1 auto;
    min-inline-size: 0;
    color: var(--lr-color-text-quiet);
    /* break-word, not anywhere: anywhere drops the min-content size to one glyph. */
    overflow-wrap: break-word;
  }
  [part="controls"] {
    display: flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    min-inline-size: 0;
    /* Stays at the inline end when it wraps onto its own line. */
    margin-inline-start: auto;
    align-items: center;
    gap: var(--lr-pagination-controls-gap, var(--lr-space-xs));
  }
  [part="pages"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-pagination-pages-gap, var(--lr-space-xs));
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  [part="pages"] > li {
    display: flex;
  }
  [part~="first-button"],
  [part~="previous-button"],
  [part~="next-button"],
  [part~="last-button"],
  [part~="ellipsis"],
  [part~="page"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    inline-size: max(
      var(--lr-pagination-control-size, var(--_lr-pagination-control-size)),
      var(--lr-icon-button-size)
    );
    min-inline-size: var(--lr-icon-button-size);
    block-size: max(
      var(--lr-pagination-control-size, var(--_lr-pagination-control-size)),
      var(--lr-icon-button-size)
    );
    min-block-size: var(--lr-icon-button-size);
    padding: var(
      --lr-pagination-control-padding,
      var(--_lr-pagination-control-padding)
    );
    border: var(--lr-border-width-thin) solid
      var(
        --lr-pagination-control-border-color,
        var(--_lr-pagination-control-border-color-default)
      );
    border-radius: var(
      --lr-pagination-control-radius,
      var(--_lr-pagination-control-radius)
    );
    background: var(
      --lr-pagination-control-bg,
      var(--_lr-pagination-control-bg-default)
    );
    color: var(--lr-pagination-control-color, var(--lr-color-text));
    font: inherit;
    text-decoration: none;
    cursor: pointer;
    /* Hover/active below repaint fill and border, so they ease like lr-button/lr-icon-button. */
    ${interactiveTransition}
  }
  /* A numbered page grows with its digits instead of clipping a four-digit page number; icon-only
     controls keep their square footprint. */
  [part~="page"] {
    inline-size: auto;
  }
  /* The applied page reads as a solid chip in every appearance. Declared after the control rule it
     overrides and at the same (0,1,0), so source order alone decides. */
  [part~="page-current"] {
    border-color: var(--lr-pagination-current-border-color, transparent);
    background: var(--lr-pagination-current-bg, var(--lr-color-brand));
    color: var(--lr-pagination-current-color, var(--lr-color-on-brand));
    font-weight: var(--lr-font-weight-bold);
  }
  [part~="ellipsis"] {
    color: var(--lr-color-text-quiet);
  }
  /* :where() zeroes every state qualifier, keeping this at (0,1,0) -- the weight of the :active
     rules below and the page-current arms after them, which win on source order alone.
     [part='page-input'] is deliberately absent: its resting rule sits further down (it needs the
     sizing tokens declared there) and at the same (0,1,0) would take background and border-color
     back, so its hover/press arms live beside it. */
  [part~="first-button"]:where(:hover):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="previous-button"]:where(:hover):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="next-button"]:where(:hover):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="last-button"]:where(:hover):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="ellipsis"]:where(:hover):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="page"]:where(:hover):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ):where(:not([part~="page-current"])) {
    background: var(--lr-pagination-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(
      --lr-pagination-hover-border-color,
      var(--lr-color-brand)
    );
  }
  /* Same selectors and zeroed specificity, one step further toward --lr-color-mix-partner (which
     follows the text colour) so the press reads deeper than the hover in either theme; the
     page-current :active arm below still wins on source order. */
  [part~="first-button"]:where(:active):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="previous-button"]:where(:active):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="next-button"]:where(:active):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="last-button"]:where(:active):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="ellipsis"]:where(:active):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ),
  [part~="page"]:where(:active):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ):where(:not([part~="page-current"])) {
    background: var(
      --lr-pagination-active-bg,
      ${activeFill('var(--lr-pagination-hover-bg, var(--lr-color-brand-quiet))')}
    );
    border-color: var(
      --lr-pagination-active-border-color,
      var(--lr-color-brand)
    );
  }
  /* Without its own :hover arm the current page's brand chip falls back to the rule above and
     lightens under the pointer, reading as not selected. Unset hooks start from the current-page
     tokens, so a themed current chip keeps its paint under the pointer. */
  [part~="page-current"]:where(:hover):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ) {
    background: var(
      --lr-pagination-current-hover-bg,
      var(--lr-pagination-current-bg, var(--lr-color-brand))
    );
    border-color: var(
      --lr-pagination-current-hover-border-color,
      var(--lr-pagination-current-border-color, transparent)
    );
  }
  /* Pressing the page you are on is a no-op but must still acknowledge the click: the chip deepens
     rather than lightening, so it never reads as deselected. MUST stay after the generic :active
     rule above -- both are (0,1,0) after :where(), so source order decides. */
  [part~="page-current"]:where(:active):where(:not(:disabled)):where(
      :not([aria-disabled="true"])
    ) {
    background: var(
      --lr-pagination-current-active-bg,
      ${activeFill('var(--lr-pagination-current-bg, var(--lr-color-brand))')}
    );
    border-color: var(
      --lr-pagination-current-active-border-color,
      var(--lr-pagination-current-border-color, transparent)
    );
  }
  [part~="first-button"]:where(:focus-visible),
  [part~="previous-button"]:where(:focus-visible),
  [part~="next-button"]:where(:focus-visible),
  [part~="last-button"]:where(:focus-visible),
  [part~="ellipsis"]:where(:focus-visible),
  [part~="page"]:where(:focus-visible),
  input[part="page-input"]:where(:focus-visible) {
    ${focusRing}
  }
  [part~="first-button"]:where(:disabled),
  [part~="previous-button"]:where(:disabled),
  [part~="next-button"]:where(:disabled),
  [part~="last-button"]:where(:disabled),
  [part~="ellipsis"]:where(:disabled),
  [part~="page"]:where(:disabled),
  input[part="page-input"]:where(:disabled) {
    ${disabledControl}
  }
  /* Link mode has no :disabled -- the anchors carry aria-disabled and lose their href instead, so
     the resting look follows that attribute. */
  [part~="button"]:where([aria-disabled="true"]) {
    ${disabledControl}
  }
  [part="first-icon"],
  [part="previous-icon"],
  [part="next-icon"],
  [part="last-icon"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: var(--lr-line-height-none);
  }
  /* The two chevrons of an edge control overlap slightly so they read as one doubled glyph, not
     two arrows. */
  [part="first-icon"] slot > svg + svg,
  [part="last-icon"] slot > svg + svg {
    margin-inline-start: var(--lr-size-neg-4px);
  }
  [part="first-icon"],
  [part="previous-icon"] {
    transform: rotate(180deg);
  }
  [part="next-icon"],
  [part="last-icon"] {
    transform: rotate(0deg);
  }
  :host(:dir(rtl)) [part="first-icon"],
  :host(:dir(rtl)) [part="previous-icon"] {
    transform: rotate(0deg);
  }
  :host(:dir(rtl)) [part="next-icon"],
  :host(:dir(rtl)) [part="last-icon"] {
    transform: rotate(180deg);
  }
  [part~="page-field"] {
    display: inline-flex;
    align-items: center;
    /* The page count's leading space collapses at the start of its flex item, so without a gap
       the input's border touched the "/ N" text. */
    gap: var(--lr-pagination-page-field-gap, var(--lr-space-2xs));
    color: var(--lr-color-text-quiet);
    white-space: nowrap;
  }
  [part="page-input"] {
    box-sizing: border-box;
    inline-size: max(
      var(--lr-pagination-control-size, var(--_lr-pagination-control-size)),
      var(--lr-icon-button-size),
      calc(var(--_lr-pagination-page-width) + var(--lr-space-l))
    );
    min-inline-size: var(--lr-icon-button-size);
  }
  /* The native field is drawn here; the localized lr-number-input draws its own frame and is only
     fed these values through its tokens below, so it never gains a second border or padding. */
  input[part="page-input"] {
    block-size: max(
      var(--lr-pagination-control-size, var(--_lr-pagination-control-size)),
      var(--lr-icon-button-size)
    );
    min-block-size: var(--lr-icon-button-size);
    padding: var(
      --lr-pagination-control-padding,
      var(--_lr-pagination-control-padding)
    );
    border: var(--lr-border-width-thin) solid
      var(
        --lr-pagination-control-border-color,
        var(--_lr-pagination-control-border-color-default)
      );
    border-radius: var(
      --lr-pagination-control-radius,
      var(--_lr-pagination-control-radius)
    );
    background: var(
      --lr-pagination-control-bg,
      var(--_lr-pagination-control-bg-default)
    );
    color: var(--lr-pagination-control-color, var(--lr-color-text));
    font: inherit;
    text-align: center;
    ${interactiveTransition}
  }
  input[part="page-input"] {
    appearance: textfield;
  }
  input[part="page-input"]::-webkit-inner-spin-button,
  input[part="page-input"]::-webkit-outer-spin-button {
    appearance: none;
    margin: 0;
  }
  /* The nav buttons' shared hover/:active fills, written HERE purely for source order: every
     native page-input rule has one specificity once :where() zeroes its state qualifier, and the resting
     block directly above declares background and (via the border shorthand) border-color, so
     placed earlier these lost both back and the field had no hover and no press. Keep them after
     it and before the [aria-invalid='true'] rule, which must stay last so a hovered out-of-range
     field keeps its danger border. */
  input[part="page-input"]:where(:hover):where(:not(:disabled)) {
    background: var(--lr-pagination-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(
      --lr-pagination-hover-border-color,
      var(--lr-color-brand)
    );
  }
  /* One step further toward --lr-color-mix-partner (which follows the text colour) than the hover
     arm above, matching the buttons' pressed treatment; after it, so a press reads deeper at their
     shared specificity. */
  input[part="page-input"]:where(:active):where(:not(:disabled)) {
    background: var(
      --lr-pagination-active-bg,
      ${activeFill('var(--lr-pagination-hover-bg, var(--lr-color-brand-quiet))')}
    );
    border-color: var(
      --lr-pagination-active-border-color,
      var(--lr-color-brand)
    );
  }
  /* :where() zeroes the [aria-invalid='true'] qualifier, leaving this at the same specificity as
     every other native page-input rule in this sheet; last of them, so it wins on source order. The
     scoped cssprop lets a consumer retint just the invalid state without hijacking the shared
     --lr-color-danger token used everywhere else. */
  input[part="page-input"]:where([aria-invalid="true"]) {
    border-color: var(--lr-pagination-invalid-border-color, var(--lr-color-danger));
  }
  lr-number-input[part="page-input"] {
    --lr-input-control-height: max(
      var(--lr-pagination-control-size, var(--_lr-pagination-control-size)),
      var(--lr-icon-button-size)
    );
    --lr-input-padding-block: 0;
    --lr-input-padding-inline: var(
      --lr-pagination-control-padding,
      var(--_lr-pagination-control-padding)
    );
    --lr-input-radius: var(
      --lr-pagination-control-radius,
      var(--_lr-pagination-control-radius)
    );
    --lr-input-fill: var(
      --lr-pagination-control-bg,
      var(--_lr-pagination-control-bg-default)
    );
    --lr-input-border-color: var(
      --lr-pagination-control-border-color,
      var(--_lr-pagination-control-border-color-default)
    );
    --lr-input-font-size: var(--lr-pagination-font-size, var(--_lr-pagination-font-size));
  }
  lr-number-input[part="page-input"]:where(:hover):where(:not(:disabled)) {
    --lr-input-fill: var(--lr-pagination-hover-bg, var(--lr-color-brand-quiet));
    --lr-input-border-color: var(
      --lr-pagination-hover-border-color,
      var(--lr-color-brand)
    );
  }
  lr-number-input[part="page-input"]:where(:active):where(:not(:disabled)) {
    --lr-input-fill: var(
      --lr-pagination-active-bg,
      ${activeFill('var(--lr-pagination-hover-bg, var(--lr-color-brand-quiet))')}
    );
    --lr-input-border-color: var(
      --lr-pagination-active-border-color,
      var(--lr-color-brand)
    );
  }
  lr-number-input[part="page-input"]:where([aria-invalid="true"]) {
    --lr-input-border-color: var(--lr-pagination-invalid-border-color, var(--lr-color-danger));
  }
  lr-number-input[part="page-input"]::part(input) {
    text-align: center;
  }
  /* The field's own error copy still names its input's error state for assistive technology; the
     visible message is the shared page-error part beside the field in both branches. */
  lr-number-input[part="page-input"]::part(error) {
    display: none;
  }
  .page-size-wrapper {
    position: relative;
    display: inline-flex;
    align-items: center;
    max-inline-size: 100%;
  }
  [part="page-size"] {
    box-sizing: border-box;
    max-inline-size: 100%;
    block-size: max(
      var(--lr-pagination-control-size, var(--_lr-pagination-control-size)),
      var(--lr-icon-button-size)
    );
    min-block-size: var(--lr-icon-button-size);
    min-inline-size: var(--lr-icon-button-size);
    padding-block: 0;
    padding-inline: var(--lr-space-s) var(--lr-space-l);
    border: var(--lr-border-width-thin) solid
      var(
        --lr-pagination-control-border-color,
        var(--_lr-pagination-control-border-color-default)
      );
    border-radius: var(
      --lr-pagination-control-radius,
      var(--_lr-pagination-control-radius)
    );
    background: var(
      --lr-pagination-control-bg,
      var(--_lr-pagination-control-bg-default)
    );
    color: var(--lr-pagination-control-color, var(--lr-color-text));
    font: inherit;
    appearance: none;
    -webkit-appearance: none;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="page-size"] option {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }
  /* Hover and press after the resting rule, at its (0,1,0) once :where() zeroes the state. */
  [part="page-size"]:where(:hover):where(:not(:disabled)) {
    background: var(--lr-pagination-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(
      --lr-pagination-hover-border-color,
      var(--lr-color-brand)
    );
  }
  [part="page-size"]:where(:active):where(:not(:disabled)) {
    background: var(
      --lr-pagination-active-bg,
      ${activeFill('var(--lr-pagination-hover-bg, var(--lr-color-brand-quiet))')}
    );
    border-color: var(
      --lr-pagination-active-border-color,
      var(--lr-color-brand)
    );
  }
  [part="page-size"]:where(:focus-visible) {
    ${focusRing}
  }
  [part="page-size"]:where(:disabled) {
    ${disabledControl}
  }
  .page-size-chevron {
    position: absolute;
    inset-inline-end: var(--lr-space-xs);
    display: inline-flex;
    color: var(--lr-color-text-quiet);
    line-height: var(--lr-line-height-none);
    pointer-events: none;
  }
  .page-size-chevron svg {
    transform: rotate(90deg);
  }
  [part="page-error"] {
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
  }
  [part="live-region"].sr-only {
    ${visuallyHidden}
  }
  ${forcedColorsPart('[part~="page-current"]:not(:disabled):not([aria-disabled="true"])')}
  ${forcedColorsInteractiveOutline(
    '[part~="first-button"]:not(:disabled):not([aria-disabled="true"]), [part~="previous-button"]:not(:disabled):not([aria-disabled="true"]), [part~="next-button"]:not(:disabled):not([aria-disabled="true"]), [part~="last-button"]:not(:disabled):not([aria-disabled="true"]), [part~="ellipsis"]:not(:disabled):not([aria-disabled="true"]), [part~="page"]:not([part~="page-current"]):not(:disabled):not([aria-disabled="true"]), input[part="page-input"]:not(:disabled), [part="page-size"]:not(:disabled)',
  )}
  @media (forced-colors: active) {
    :host(:is([appearance="filled"], [appearance="plain"])) :is(
      [part~="first-button"],
      [part~="previous-button"],
      [part~="next-button"],
      [part~="last-button"],
      [part~="ellipsis"],
      [part~="page"],
      input[part="page-input"],
      [part="page-size"]
    ):not(:disabled):not([aria-disabled="true"]) {
      border-color: ButtonText;
    }
    [part~="page-current"]:not(:disabled):not([aria-disabled="true"]),
    [part~="page-current"]:not(:disabled):not([aria-disabled="true"]):is(:hover, :active) {
      forced-color-adjust: none;
      transition: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    [part~="page-current"]:not(:disabled):not([aria-disabled="true"]):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
    input[part="page-input"]:where([aria-invalid="true"]) {
      border-style: dashed;
      border-width: var(--lr-border-width-medium);
      border-color: LinkText;
    }
    [part~="first-button"]:where(:disabled),
    [part~="previous-button"]:where(:disabled),
    [part~="next-button"]:where(:disabled),
    [part~="last-button"]:where(:disabled),
    [part~="ellipsis"]:where(:disabled),
    [part~="page"]:where(:disabled),
    input[part="page-input"]:where(:disabled),
    [part="page-size"]:where(:disabled),
    [part~="button"]:where([aria-disabled="true"]) {
      forced-color-adjust: auto;
      opacity: 1;
      background: Canvas;
      border-color: GrayText;
      color: GrayText;
    }
    [part~="page-current"]:is(:disabled, [aria-disabled="true"]):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  ${formControlTouchFontFloor(css`input[part="page-input"], [part="page-size"]`)}
`;
