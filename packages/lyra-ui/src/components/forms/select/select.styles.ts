import { forcedColorsSelected } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, focusRingOutlineFrom, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { glassSurface } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import {
  formControlFocusHalo,
  formControlFieldTransition,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import {
  anchoredPopupOpen,
  anchoredPopupReveal,
  overlaySurface,
  overlaySurfaceControlEdge,
} from '../../../internal/overlay-surface.styles.js';

export const styles = css`
  :host {
    display: block;
    /* Geometry from the shared form-control ladder (internal/sizes.styles.ts, loaded by
       select.class.ts ahead of this sheet): one scale for
       lr-button/lr-input/lr-select/lr-combobox/lr-date-input. It matches both tier spellings, so
       size="small" is size="s". */
    --_lr-select-trigger-padding: var(--lr-form-control-padding-block)
      var(--lr-form-control-padding-inline);
    --_lr-select-trigger-min-height: var(--lr-form-control-height);
    --_lr-select-font-size: var(--lr-form-control-font-size);
    /* The decorative indicator fits the row's content box; explicit expand-size overrides
       remain authoritative and can grow the row. */
    --_lr-select-expand-size: min(
      var(--lr-size-1-75rem),
      max(0px, calc(var(--lr-form-control-height) - 2 * var(--lr-form-control-padding-block) - 2 * var(--lr-border-width-thin)))
    );
    /* The trigger's adornment gap deliberately skips the ladder: it does not vary by tier, and the
       ladder's value is tuned for button icon-beside-label spacing, tighter than a field wants. */
    --_lr-select-gap: var(--lr-space-xs);
    --_lr-select-radius: var(--lr-form-control-radius);
    /* The multiple-mode chip uses lr-combobox's per-tier chip geometry, so the same selected
       value reads the same in either field. */
    --_lr-select-tag-padding: var(--lr-size-0-1rem) var(--lr-size-0-4rem);
    --_lr-select-tag-font-size: var(--lr-font-size-sm);
    /* The shared field focus halo (internal/form-control.styles.ts). The PUBLIC name stays
       undeclared -- only this private copy of it is declared -- so a value set on :root or any
       ancestor still reaches this trigger, while the halo itself is painted in one place for every
       field-shaped control in the library. */
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    --_lr-form-control-transition: var(--lr-form-control-transition, none);
    /* --lr-select-trigger-height is deliberately undeclared: it is read only through the two var()
       fallbacks on [part='trigger'] below, so any declared value (even auto) dead-arms them -- how
       --lr-select-trigger-min-height became dead code. The per-tier floor then falls out of the
       fallback, and any override pins an exact height. */
  }
  /* Only the decorative expand glyph and the multiple-mode chip need per-tier rules -- they size
     an icon box and a chip, not the control row. Both tier spellings are matched as the ladder
     does, so size="small" cannot take the s tier's padding with the default chevron. */
  :host([size="2xs"]),
  :host([size="xs"]) {
    --_lr-select-expand-size: var(--lr-size-1rem);
    --_lr-select-tag-padding: 0 var(--lr-size-0-25rem);
    --_lr-select-tag-font-size: var(--lr-font-size-2xs);
  }
  :host([size="s"]),
  :host([size="small"]) {
    --_lr-select-expand-size: var(--lr-size-1-25rem);
    --_lr-select-tag-padding: var(--lr-size-0-05rem) var(--lr-size-0-3125rem);
    --_lr-select-tag-font-size: var(--lr-font-size-xs);
  }
  :host([size="l"]),
  :host([size="large"]) {
    --_lr-select-tag-padding: var(--lr-size-0-15rem) var(--lr-size-0-5rem);
    --_lr-select-tag-font-size: var(--lr-font-size-md-sm);
  }
  :host([size="xl"]) {
    --_lr-select-tag-padding: var(--lr-size-0-25rem) var(--lr-size-0-625rem);
    --_lr-select-tag-font-size: var(--lr-font-size-m);
  }
  ${formControlChrome}
  ${formControlLabelPlacement}

  ${formControlRequiredMarker}

  /* Pill only retunes the shared radius property, so [part='trigger'] stays the single place a
     radius is read and a consumer's --lr-select-radius override still wins. */
  :host([pill]) {
    --_lr-select-radius: var(--lr-radius-pill);
  }
  :host([filled]) [part="trigger"] {
    background: var(--lr-select-trigger-fill, var(--lr-color-surface-raised));
    border-color: var(--lr-select-trigger-border-color, transparent);
  }

  /* Positioning context for [part='clear-button'], a sibling not a child: the trigger is a
     <button>, and a nested button is invalid interactive content no keyboard or AT user could
     reach. display: block leaves the trigger's box, and its size/height contracts, unchanged. */
  .control {
    position: relative;
    display: grid;
  }

  .control > [part="trigger"],
  .control > [part="tags"] {
    grid-area: 1 / 1;
  }

  [part="trigger"] {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-select-gap, var(--_lr-select-gap));
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(
      --lr-select-trigger-height,
      var(--lr-select-trigger-min-height, var(--_lr-select-trigger-min-height))
    );
    box-sizing: border-box;
    block-size: var(--lr-select-trigger-height, auto);
    padding: var(
      --lr-select-trigger-padding,
      var(--_lr-select-trigger-padding)
    );
    /* Resting fill and edge, each an inline var() fallback rather than a :host declaration, so an
       ancestor or :root value still wins -- and restated in every appearance rule below, because
       those rules out-rank this one and a hook wired only here would be dead for five of the six
       treatments. */
    border: var(--lr-border-width-thin) solid
      var(--lr-select-trigger-border-color, var(--lr-color-border));
    border-radius: var(--lr-select-radius, var(--_lr-select-radius));
    background: var(--lr-select-trigger-fill, var(--lr-color-surface));
    color: inherit;
    font: inherit;
    font-size: var(--lr-select-font-size, var(--_lr-select-font-size));
    text-align: start;
    cursor: pointer;
  }
  [part="trigger"] {
    ${formControlFieldTransition}
  }
  @media (prefers-reduced-motion: reduce) {
    :host {
      --_lr-form-control-transition: none;
    }
  }
  [part="trigger"]:focus-visible {
    ${focusRing}
    /* Opt-in replacement for the keyboard outline (for example with the shared halo). Forced
       colours below always restore the standard ring, so a visible indicator cannot be removed. */
    ${focusRingOutlineFrom('--lr-form-control-focus-outline')}
  }
  @media (forced-colors: active) {
    [part="trigger"]:focus-visible {
      ${focusRing}
    }
  }
  /* The opt-in focus halo, on :focus rather than :focus-visible: the outline above is the
     accessibility answer to KEYBOARD focus and stays exactly as it was, while a halo a consumer
     deliberately configured should read on a pointer focus too. Unset it resolves to none, so this
     rule paints nothing by default. */
  [part="trigger"]:focus {
    ${formControlFocusHalo}
  }
  /* :where() keeps this at (0,1,0), as in lr-model-select/lr-attachment-trigger, so a consumer's
     ::part(trigger):hover ((0,1,1)) still wins without !important. */
  :where([part="trigger"]):hover:where(:not(:disabled)) {
    background: var(--lr-select-trigger-hover-bg, var(--lr-color-brand-quiet));
    /* Falls back to this control's own resting edge, so an unset hook leaves a hovered trigger
       painted exactly as it always was -- hover has never moved this border. */
    border-color: var(
      --lr-select-trigger-hover-border-color,
      var(--lr-select-trigger-border-color, var(--lr-color-border))
    );
  }
  /* Pressed: the hover's quiet brand tint carried further toward --lr-color-mix-partner (which
     follows the text colour), so the press reads deeper. Same :where() zeroing as the hover, so
     ::part(trigger):active still wins. */
  :where([part="trigger"]):active:where(:not(:disabled)) {
    background: var(
      --lr-select-trigger-active-bg,
      ${activeFill('var(--lr-select-trigger-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  /* Appearance treatments. outlined is the base rule above, so the other four restate only what
     changes: same box, border width and radius; only fill, border color and (for accent) text color
     move. */
  :host([appearance="filled"]) [part="trigger"] {
    background: var(--lr-select-trigger-fill, var(--lr-color-surface-raised));
    border-color: var(--lr-select-trigger-border-color, transparent);
  }
  :host([appearance="filled-outlined"]) [part="trigger"] {
    background: var(--lr-select-trigger-fill, var(--lr-color-surface-raised));
  }
  :host([appearance="plain"]) [part="trigger"] {
    background: var(--lr-select-trigger-fill, transparent);
    border-color: var(--lr-select-trigger-border-color, transparent);
  }
  :host([appearance="accent"]) [part="trigger"] {
    background: var(--lr-select-trigger-fill, var(--lr-color-brand));
    border-color: var(--lr-select-trigger-border-color, transparent);
    color: var(--lr-color-on-brand);
  }
  /* The quiet-text tokens below are far too low-contrast on the loud brand fill, so placeholder,
     expand icon and chips ride the on-brand text color. */
  :host([appearance="accent"])
    [part="trigger"]
    .trigger-label[data-placeholder],
  :host([appearance="accent"]) [part="trigger"] [part="expand-icon"],
  :host([appearance="accent"]) [part="trigger"] [part="start"],
  :host([appearance="accent"]) [part="trigger"] [part="end"] {
    color: inherit;
  }
  :host([appearance="accent"]) [part~="tag"] {
    background: color-mix(in srgb, currentColor 20%, transparent);
  }
  /* Every appearance restates the hover feedback: the treatments above out-specify the shared hover
     rule, so otherwise only outlined keeps a pointer affordance. :host([filled]) is listed for the
     same reason, not as a duplicate of :host([appearance='filled']) -- the boolean alias is pure
     CSS (select.class.ts never derives appearance from it) and its (0,3,0) fill rule out-ranks the
     shared (0,1,0) rules. */
  :host([appearance="filled"])
    :where([part="trigger"]):hover:where(:not(:disabled)),
  :host([appearance="filled-outlined"])
    :where([part="trigger"]):hover:where(:not(:disabled)),
  :host([filled]) :where([part="trigger"]):hover:where(:not(:disabled)),
  :host([appearance="plain"])
    :where([part="trigger"]):hover:where(:not(:disabled)) {
    background: var(--lr-select-trigger-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(
      --lr-select-trigger-hover-border-color,
      var(--lr-select-trigger-border-color, transparent)
    );
  }
  /* filled-outlined repeats, AFTER the group above, for one reason: it is the only treatment in
     that list whose resting edge is the shared border token rather than transparent, so its unset
     fallback has to be that token. Same specificity, later in source, so it wins for that one
     appearance and the group keeps the other three. */
  :host([appearance="filled-outlined"])
    :where([part="trigger"]):hover:where(:not(:disabled)) {
    border-color: var(
      --lr-select-trigger-hover-border-color,
      var(--lr-select-trigger-border-color, var(--lr-color-border))
    );
  }
  :host([appearance="filled"])
    :where([part="trigger"]):active:where(:not(:disabled)),
  :host([appearance="filled-outlined"])
    :where([part="trigger"]):active:where(:not(:disabled)),
  :host([filled]) :where([part="trigger"]):active:where(:not(:disabled)),
  :host([appearance="plain"])
    :where([part="trigger"]):active:where(:not(:disabled)) {
    background: var(
      --lr-select-trigger-active-bg,
      ${activeFill('var(--lr-select-trigger-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  /* The loud fill has no quieter tint to move to, so it shifts toward --lr-color-mix-partner, which
     follows the text colour -- darker in light, lighter in dark, always away from the fill. Same
     two shares as every other hovered/pressed surface, not the hand-written 12% this pair carried
     before 8.0.0. */
  :host([appearance="accent"])
    :where([part="trigger"]):hover:where(:not(:disabled)) {
    background: var(
      --lr-select-trigger-hover-bg,
      ${hoverFill('var(--lr-color-brand)')}
    );
    border-color: var(
      --lr-select-trigger-hover-border-color,
      var(--lr-select-trigger-border-color, transparent)
    );
  }
  :host([appearance="accent"])
    :where([part="trigger"]):active:where(:not(:disabled)) {
    background: var(
      --lr-select-trigger-active-bg,
      ${activeFill('var(--lr-color-brand)')}
    );
  }
  :host([open]) [part="trigger"] {
    border-color: var(--lr-select-open-border-color, var(--lr-color-brand));
    box-shadow: var(--lr-select-open-shadow, var(--_lr-form-control-focus-shadow, none));
  }
  :host(:disabled) [part="trigger"] {
    /* Shared library-wide disabled-state token -- see lr-combobox. */
    ${disabledControl}
  }

  /* Same start/end adornment wrapper convention as lr-combobox/lr-date-input --
     hidden (both the attribute and display:none) while nothing is slotted. */
  [part="start"],
  [part="end"] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    color: var(--lr-color-text-quiet);
    pointer-events: none;
  }
  [part="start"][hidden],
  [part="end"][hidden] {
    display: none;
  }

  .trigger-label {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Placeholder text (no value selected yet) renders quieter, matching a
     native <select>'s empty-option / combobox's placeholder styling. */
  .trigger-label[data-placeholder] {
    color: var(--lr-color-text-quiet);
  }
  /* In multiple mode the real focusable tags are a sibling layered over the trigger; the shared
     sr-only rule keeps this joined value available to assistive technology without painting a
     duplicate under the chips. */

  /* Multi-select chip row. Wraps rather than scrolls, so a long selection grows the trigger's
     block size instead of hiding chips behind an invisible scroll axis. */
  [part="tags"] {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }
  .control > [part="tags"] {
    z-index: var(--lr-layer-content);
    align-self: center;
    margin-inline-start: var(--lr-form-control-padding-inline);
    margin-inline-end: calc(
      var(--lr-select-expand-size, var(--_lr-select-expand-size)) +
        var(--lr-form-control-padding-inline)
    );
    padding-block: var(--lr-form-control-padding-block);
    pointer-events: none;
  }
  /* [part~=] because the overflow chip carries two names ('tag tag-overflow'); state lives in the
     part name because a state selector after ::part() never matches. */
  [part~="tag"] {
    display: inline-flex;
    align-items: center;
    box-sizing: border-box;
    max-inline-size: min(100%, var(--tag-max-size, var(--lr-size-12rem)));
    padding: var(--lr-select-tag-padding, var(--_lr-select-tag-padding));
    border-radius: var(--lr-select-tag-radius, var(--lr-radius));
    background: var(--lr-select-tag-bg, var(--lr-color-brand-quiet));
    color: var(--lr-select-tag-color, var(--lr-color-text));
    font-size: var(--lr-select-tag-font-size, var(--_lr-select-tag-font-size));
    line-height: var(--lr-line-height-none);
    pointer-events: auto;
  }
  [part="tag-label"] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part~="tag-overflow"] {
    color: var(--lr-color-text-quiet);
    white-space: nowrap;
  }

  [part~="tag__remove-button"] {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    margin-block: calc(var(--lr-space-2xs) * -1);
    margin-inline-end: calc(var(--lr-space-xs) * -1);
    padding: var(--lr-space-2xs);
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }
  /* A currentColor-derived tint, as on lr-combobox's tag remove button: the chip itself is
     brand-quiet, so a brand-quiet hover would not show on it. */
  [part~="tag__remove-button"]:hover {
    color: var(--lr-color-text);
    background: var(--lr-select-tag-remove-hover-bg, color-mix(in srgb, currentColor 16%, transparent));
  }
  [part~="tag__remove-button"]:active {
    background: ${activeFill('var(--lr-select-tag-remove-hover-bg, color-mix(in srgb, currentColor 16%, transparent))')};
  }
  [part~="tag__remove-button"]:focus-visible {
    ${focusRing}
  }
  [part~="tag__remove-button"]:disabled {
    ${disabledControl}
  }

  /* Sits in the trigger's reserved inline-end band (see .control[data-clearable] below), outboard
     of the expand icon: the trigger is a <button>, so the clear action is overlaid from the
     wrapper. Padding reserves the band rather than overlapping, keeping the trigger's content
     clear. */
  [part="clear-button"] {
    position: absolute;
    z-index: var(--lr-layer-content);
    inset-inline-end: 0;
    inset-block-start: 50%;
    transform: translateY(-50%);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    /* A real, independently-focusable control, so it takes the full shared icon-button hit-area
       floor rather than the capped decorative box [part='expand-icon'] uses. */
    ${iconHitTarget}
    padding: var(--lr-space-2xs);
    border: none;
    border-radius: var(--lr-select-radius, var(--_lr-select-radius));
    background: none;
    color: var(--lr-color-text-quiet);
    font: inherit;
    line-height: var(--lr-line-height-none);
    cursor: pointer;
    ${interactiveTransition}
  }
  .control[data-clearable] > [part="tags"] {
    margin-inline-end: calc(var(--lr-select-expand-size, var(--_lr-select-expand-size)) +
      var(--lr-icon-button-size) + var(--lr-border-width-thin));
  }
  .control[data-clearable] [part="trigger"] {
    padding-inline-end: var(--lr-icon-button-size);
  }
  /* Mirrors <lr-combobox>'s own [part='clear-button']:hover -- the same quiet-to-full text token
     step, so mouse users get the feedback keyboard users get from the focus ring below. */
  [part="clear-button"]:hover {
    color: var(--lr-color-text);
  }
  /* Pressed: the hover's quiet-to-full text step plus a fill, mixing the page surface toward
     --lr-color-mix-partner at the stronger active share -- mirrors <lr-input>'s
     clear-button/password-toggle. The button carries --lr-select-radius, so the fill lands as a
     rounded chip. */
  [part="clear-button"]:active {
    color: var(--lr-color-text);
    background: ${activeFill('var(--lr-color-surface)')};
  }
  [part="clear-button"]:focus-visible {
    ${focusRing}
  }
  [part="clear-button"]:disabled {
    ${disabledControl}
  }

  [part="end"][hidden] + [part="expand-icon"] {
    margin-inline-start: auto;
  }
  [part="expand-icon"] {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--lr-color-text-quiet);
    /* Same real-touch-target reasoning as lr-combobox's expand-icon. */
    min-inline-size: min(
      var(--lr-icon-button-size),
      var(--lr-select-expand-size, var(--_lr-select-expand-size))
    );
    min-block-size: min(
      var(--lr-icon-button-size),
      var(--lr-select-expand-size, var(--_lr-select-expand-size))
    );
    line-height: var(--lr-line-height-none);
  }
  [part="expand-icon"] svg {
    transform: rotate(90deg);
  }

  [part="listbox"][hidden] {
    display: none;
  }

  [part="listbox"] {
    position: absolute;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    box-sizing: border-box;
    max-block-size: min(
      var(--lr-size-18rem),
      var(--lr-positioner-available-block-size, var(--lr-size-18rem))
    );
    /* Per the CSS overflow spec, pinning one axis to a non-'visible' value forces the other to
       'auto', and an implicit overflow-x: auto risks a phantom horizontal scrollbar from sub-pixel
       rounding on a vertical-only listbox. Pin it explicitly -- same fix as lr-tab-group' tablist,
       opposite axis. */
    overflow-y: auto;
    overflow-x: hidden;
    /* Opt-in theme-level scrollbar hooks, read directly with this listbox's previous 'auto' as the
       fallback, so nothing changes until an ancestor or :root sets the --lr-theme-* input. */
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
    inline-size: max-content;
    padding: var(--lr-space-xs);
    /* The shared overlay-surface family (internal/overlay-surface.styles.ts): the listbox is a
       floating surface and retints with every other popup, not with the trigger it drops from. */
    ${overlaySurface}
    ${overlaySurfaceControlEdge}
    /* Anchored overlay: a positioner-placed listbox floating over page content, not a modal layer. */
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    /* Retain layout during the outgoing transition. Once it settles, hidden removes the
       closed popup from layout so its stale position cannot enlarge an ancestor's scroll area. */
    ${anchoredPopupReveal}
    --_lr-select-popup-transition: var(--hide-duration, var(--lr-transition-fast));
    transition: opacity var(--_lr-select-popup-transition),
      transform var(--_lr-select-popup-transition),
      visibility var(--_lr-select-popup-transition);
  }
  /* Content-sized default: at least readable (12rem), never a page-spanning wall of text (28rem).
     Scoped away from a width-synced listbox below, whose own inline size is the trigger's width --
     an intentional bound the content-based clamp would otherwise fight. Unset sync renders exactly
     what this part always rendered. */
  :host(:not([sync="width"]):not([sync="both"])) [part="listbox"] {
    min-inline-size: min(
      var(--lr-size-12rem),
      var(--lr-positioner-available-inline-size, var(--lr-size-12rem))
    );
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-size-28rem),
      var(--lr-positioner-available-inline-size, 100vw)
    );
  }
  /* place()'s sync writes the trigger's own width as an inline style, which already wins the
     cascade over this rule's max-inline-size -- this only keeps the available-space ceiling so an
     unusually wide trigger still can't push the listbox off-screen. No --lr-popover-viewport-clamp
     term here, matching lr-popup and lr-combobox: that ceiling exists for a free-floating surface
     that could be sized past the viewport, and a width-synced listbox is anchored to an element
     already on screen and measured against the space actually available beside it. */
  :host([sync="width"]) [part="listbox"],
  :host([sync="both"]) [part="listbox"] {
    max-inline-size: var(--lr-positioner-available-inline-size, 100vw);
  }
  :host([hoist]) [part="listbox"] {
    position: fixed;
  }
  :host([open]) [part="listbox"][data-positioned] {
    ${anchoredPopupOpen}
    --_lr-select-popup-transition: var(--show-duration, var(--lr-transition-fast));
  }
  /* A disabled form control cannot retain even the outgoing visibility frame of an ordinary
     close transition: fieldset-cascaded disablement uses :disabled too, unlike [disabled]. */
  :host(:disabled) [part="listbox"] {
    visibility: hidden;
    opacity: 0;
    pointer-events: none;
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    [part="listbox"] {
      transition: none !important;
    }
  }

  [part="option"] {
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: var(--lr-space-xs);
    inline-size: 100%;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius);
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }
  /* The medium listbox keeps its original row spacing. Other tiers use the select's resolved
     control geometry, including rows rendered under a group heading. */
  :host(:where([size="2xs"], [size="xs"], [size="s"], [size="small"], [size="l"], [size="large"], [size="xl"])) [part="option"] {
    min-block-size: var(--_lr-select-sized-option-min-height, var(--lr-size-24px));
    padding: var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline);
    font-size: var(--lr-form-control-font-size);
  }
  @media (hover: none), (pointer: coarse) {
    [part="listbox"] {
      --_lr-select-sized-option-min-height: max(var(--lr-size-24px), var(--_lr-touch-target-min));
    }
  }
  [part="option"][aria-selected="true"] {
    /* Per-component indirection (var() fallbacks to the shared brand tokens leave unset rendering
       unchanged), like the active-bg indirection below and lr-segmented's/lr-tab-group'
       selected-state tokens, so the selected row is rethemeable without hijacking --lr-color-brand.
       */
    background: var(--lr-select-option-selected-bg, transparent);
    border-color: var(
      --lr-select-option-selected-border-color,
      var(--lr-color-brand)
    );
    color: var(--lr-select-option-selected-color, var(--lr-color-brand));
    font-weight: var(
      --lr-select-option-selected-font-weight,
      var(--lr-font-weight-semibold)
    );
  }
  /* Must stay AFTER the [aria-selected='true'] rule above: all four are (0,2,0) on the same row, so
     source order alone decides the background. Reversed, the selected rule's
     --lr-select-option-selected-bg (transparent by default) swallowed hover, press and
     [data-active] -- the aria-activedescendant highlight -- so an arrow-keyed selected option
     showed nothing. The selected row keeps its affordance either way: that rule paints
     border-color/color/font-weight. */
  [part="option"]:where(:not([aria-disabled="true"])):hover,
  [part="option"][data-active] {
    /* Per-component indirection with a var() fallback to the shared brand-quiet token -- as in
       lr-command-palette/lr-notebook-viewer -- so this row state is rethemeable without hijacking
       --lr-color-brand-quiet. */
    background: var(--lr-select-option-active-bg, var(--lr-color-brand-quiet));
  }
  /* Pressed row. Pointer-down commits the selection and closes the listbox, so this is the last
     frame the user sees and has to read deeper than the hover it replaces. Mixes the same row tint
     (consumer override included) toward --lr-color-mix-partner. */
  [part="option"]:where(:not([aria-disabled="true"])):active {
    background: ${activeFill('var(--lr-select-option-active-bg, var(--lr-color-brand-quiet))')};
  }
  [part="option"][aria-disabled="true"] {
    ${disabledControl}
  }
  [part="option-dot"] {
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    border-radius: 50%;
    flex: 0 0 auto;
  }
  /* Cloned <lr-option> start/end adornments -- same shape as lr-combobox's identical parts, capped
     so one oversized adornment cannot take over the row. */
  [part="option-start"],
  [part="option-end"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    max-inline-size: 40%;
    overflow: hidden;
  }
  /* The part is a centred flex container, so a text child is clipped on both sides unless it
     carries its own shrinkable block with the ellipsis. */
  [part="option-start"] > *,
  [part="option-end"] > * {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="option-label"] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  [part="option-sub"] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  /* A committed value with no matching option (a stale value, or a programmatic assignment that
     never matched anything): render distinguishably rather than leaking a bare, unexplained label
     -- mirrors lr-model-select's dashed/italic stale-value treatment. */
  .trigger-label[data-unknown-value],
  [part~="tag"][data-unknown-value] [part="tag__content"] {
    font-style: italic;
  }
  [part~="tag"][data-unknown-value] {
    border: var(--lr-border-width-thin)
      var(--lr-select-unknown-value-border-style, dashed)
      var(--lr-select-unknown-value-border-color, var(--lr-color-border));
  }
  /* The synthetic listbox row for that same unmatched value (withUnknownOption): same dashed and
     italic treatment, so the row and the trigger read as one thing. */
  [part~="option"][data-unknown-value] [part="option-label"] {
    font-style: italic;
  }
  [part~="option"][data-unknown-value] {
    border: var(--lr-border-width-thin)
      var(--lr-select-unknown-value-border-style, dashed)
      var(--lr-select-unknown-value-border-color, var(--lr-color-border));
  }
  [part="option-badge"] {
    flex: 0 0 auto;
    margin-inline-start: auto;
    padding: 0 var(--lr-space-xs);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-select-option-badge-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-xs);
    font-style: normal;
  }
  [part="unknown-value"] {
    margin-inline-start: var(--lr-space-2xs);
    font-size: var(--lr-size-0-6875rem);
    font-style: normal;
    font-weight: var(--lr-font-weight-normal);
    color: var(--lr-color-text-quiet);
  }
  /* text-quiet on the tag's brand-quiet fill is ~4.3:1, under the WCAG AA 4.5:1 floor for this
     small text; inside a tag the badge inherits the tag's own full-strength text color instead,
     the same treatment lr-conversation-item and lr-trace-tree give quiet text on that fill. The
     italic label and dashed border still mark the value as unavailable. */
  [part~="tag"] [part="unknown-value"] {
    color: inherit;
  }

  [part="form-control"],
  [part="form-control-label"],
  [part~="hint"],
  [part="error"] {
    ${formControlTextWrap}
  }

  [part="option"] {
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part="option-label"] {
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }

  [part="option-sub"],
  .group-label {
    overflow-wrap: anywhere;
  }

  .group-label {
    padding: var(--lr-space-xs) var(--lr-space-s) 0;
    font-size: var(--lr-size-0-6875rem);
    font-weight: var(--lr-font-weight-bold);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-04em);
    color: var(--lr-color-text-quiet);
  }

  ${glassScrollLayerStyles}
  ${glassIndependentRootStyles}
  ${glassSurface('[part="listbox"]', css`var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high)))`, undefined, true)}
  ${forcedColorsSelected}
  ${formControlInvalidBorder(css`[part="trigger"]`)}
  ${formControlTouchFontFloor(css`[part="trigger"]`, css`var(--lr-select-font-size, var(--_lr-select-font-size))`)}
`;
