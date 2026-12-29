import { activeFill, disabledControl, focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { anchoredPopupOpen, anchoredPopupReveal, overlaySurface, overlaySurfaceControlEdge } from '../../../internal/overlay-surface.styles.js';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import {
  formControlFocusHalo,
  formControlInvalidBorder,
  formControlRequiredMarker,
  formControlRowActionFill,
  formControlRowFill,
  formControlTextWrap,
  formControlTouchFontFloor,
} from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';
import { formControlAppearance } from '../../../internal/form-control/appearance.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

const rowFill = formControlRowFill(css`--lr-date-input-control-height`);
const rowActionFill = formControlRowActionFill(css`--lr-date-input-control-height`);

export const styles: CSSResultGroup = [css`
  :host {
    display: block;
    --_lr-date-input-padding-block: var(--lr-form-control-padding-block);
    --_lr-date-input-padding-inline: var(--lr-form-control-padding-inline);
    --_lr-date-input-font-size: var(--_lr-field-font-size, var(--lr-form-control-font-size));
    --_lr-date-input-gap: var(--lr-space-xs);
    --_lr-date-input-radius: var(--lr-form-control-radius);
    /* Fill/border pair swapped per appearance, as in lr-input/lr-textarea/lr-otp-input/
       lr-time-input. Re-points a :host property, not a repaint from
       :host([appearance='…']) [part='input-wrapper']: at (0,3,0) that out-ranks the (0,2,0)
       :focus-within rule, so appearance="filled" killed the focus indicator (WCAG 2.4.7 -- the row
       has no outline, [part='input'] sets outline: none). No [part] rule out-ranks another. */
    --_lr-date-input-fill: var(--_lr-form-control-fill);
    --_lr-date-input-border-color: var(--_lr-form-control-border-color);
    /* Same re-pointing pattern for the text color. Every appearance, accent's quiet brand tint
       included, keeps the ambient inherited color. */
    --_lr-date-input-text-color: inherit;
    /* The shared field focus halo (internal/form-control.styles.ts). Only this private copy is
       declared; the PUBLIC name stays undeclared, so a value set on :root or any ancestor still
       reaches this row. */
    --_lr-form-control-focus-shadow: var(--lr-form-control-focus-shadow, none);
    /* Six values from the one shared form-control ladder (internal/sizes.styles.ts), so
       --lr-theme-form-control-height-* retunes this control and every sibling field together. The
       ladder matches both spellings of every tier, so size="small" resolves with no per-component
       alias rule. */
    --_lr-date-input-control-min-height: var(--lr-form-control-height);
    /* --lr-date-input-control-height is deliberately undeclared: any value, 'auto' included,
       deadens the var() fallback arms on [part='input-wrapper'] below and makes
       --lr-date-input-control-min-height dead code -- the lr-select trap. Undeclared, the per-tier
       floor falls out of the fallback and setting this consumer-facing hatch pins an exact height,
       safely even below 24x24: the toggle keeps its minimum target and overflows a
       short row (WCAG 2.2 SC 2.5.8). */
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="input"],
  [part~="input-wrapper"],
  [part~="clear-button"],
  [part~="expand-button"] {
    --_lr-date-input-resolved-font-size: var(--lr-date-input-font-size, var(--_lr-date-input-font-size));
    --_lr-date-input-resolved-radius: var(--lr-date-input-radius, var(--_lr-date-input-radius));
  }
  :host([pill]) {
    --_lr-date-input-radius: var(--lr-radius-pill);
  }
  [part="date-input"],
  [part="base"] {
    ${blockHost}
  }
`,
  formControlAppearance,
  formControlChrome,
  formControlLabelPlacement,
  formControlRequiredMarker,
  css`  [part='input-wrapper'] {
    display: flex;
    align-items: center;
    gap: var(--lr-date-input-gap, var(--_lr-date-input-gap));
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    min-block-size: var(
      --lr-date-input-control-height,
      var(
        --lr-date-input-control-min-height,
        var(--_lr-date-input-control-min-height)
      )
    );
    /* Pinned only when --lr-date-input-control-height is set; otherwise 'auto', so the row grows
       to fit its content and the calendar toggle's full touch target. */
    block-size: var(--lr-date-input-control-height, auto);
    padding-inline: var(--lr-date-input-padding-inline, var(--_lr-date-input-padding-inline));
    /* The public arm the private pair above never had -- the radius beside them has always had
       one. A consumer value wins; with nothing set the per-appearance private default resolves
       exactly as before. Inline fallbacks, never :host declarations, so an ancestor value is never
       shadowed. */
    border: var(--lr-border-width-thin) solid
      var(--lr-date-input-border-color, var(--_lr-date-input-border-color));
    border-radius: var(--_lr-date-input-resolved-radius);
    background: var(--lr-date-input-fill, var(--_lr-date-input-fill));
    color: var(--lr-date-input-color, var(--_lr-date-input-text-color));
  }
  [part="input-wrapper"]:focus-within {
    border-color: var(
      --lr-date-input-focus-border-color,
      var(--lr-color-brand)
    );
    /* Transparent until forced colours paint it: there the brand border alone is too thin a
       focus cue, as in lr-combobox. */
    outline: var(--lr-border-width-medium) solid transparent;
    ${formControlFocusHalo}
  }
  :host(:disabled) [part="input-wrapper"] {
    ${disabledControl}
  }
  /* The lr-input allocation: a small basis rather than the native field's size-derived intrinsic
     width, so the field gives up its slack before an adornment is clipped. */
  [part="input"] {
    flex: 1 1 var(--lr-size-4ch);
    min-inline-size: 0;
    ${rowFill}
    padding-block: var(--lr-date-input-padding-block, var(--_lr-date-input-padding-block));
    border: none;
    outline: none;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--_lr-date-input-resolved-font-size);
  }
  /* Keep the authored numeric order visible with Arabic-Indic digits and neutral separators. */
  [part="input"]:where([data-explicit-format]:not(:placeholder-shown)) {
    direction: ltr;
    unicode-bidi: isolate-override;
    text-align: match-parent;
  }
  [part="form-control-input"],
  [part="segment"] {
    display: contents;
  }
  [part="input"]::placeholder {
    color: var(--lr-date-input-placeholder-color, var(--lr-color-text-quiet));
  }
  /* A 4-character floor only while an adornment is shown, so two long adornments cannot squeeze
     the field out; without one the field must still yield to the clear and calendar actions. The
     field sits inside display: contents wrappers, hence the :has() on the row. */
  :where([part="input-wrapper"]:has(> [part="start"]:not([hidden]), > [part="end"]:not([hidden])))
    [part="input"] {
    min-inline-size: min(var(--lr-size-4ch), 100%);
  }
  /* Content-sized up to the 40% cap: a 40% basis reserved that share for a three-letter
     adornment in a wide row and clipped it in a narrow one. */
  [part="start"],
  [part="end"] {
    flex: 0 1 auto;
    display: inline-flex;
    min-inline-size: 0;
    max-inline-size: 40%;
    align-items: center;
    color: var(--lr-color-text-quiet);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* Icon or image adornments keep their size: only text content shrinks and ellipsizes, so an
     icon is never clipped by a long neighbouring adornment. */
  [part="start"]:where([data-textless]),
  [part="end"]:where([data-textless]) {
    flex-shrink: 0;
  }
  /* The part is a flex container, so its own text-overflow never fires on slotted content: each
     slotted adornment carries its own shrinkable block, the lr-input pattern. */
  [part="start"] ::slotted(*),
  [part="end"] ::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="clear-button"],
  [part="expand-button"] {
    flex: 0 0 auto;
    display: inline-flex;
    border: none;
    background: none;
    cursor: pointer;
    color: var(--lr-date-input-action-color, var(--lr-color-text-quiet));
    padding: var(--lr-space-xs);
    /* Inline actions fit inside the selected control's border box. Keep a physical 24px floor
       even when the smallest tier, or an exact-height override, is shorter than that target. */
    --_lr-date-input-action-size: max(var(--lr-size-24px), min(var(--lr-icon-button-size), calc(var(--lr-form-control-height) - 2 * var(--lr-border-width-thin))));
    min-inline-size: var(--_lr-date-input-action-size);
    min-block-size: var(--_lr-date-input-action-size);
    ${rowActionFill}
    font-size: var(--lr-font-size-m);
    ${iconCentring}
    ${interactiveTransition}
  }
  [part='expand-icon'],
  [part='clear-button'] > span {
    display: inline-flex;
    align-items: center;
  }
  [part="clear-button"]:hover:not(:disabled),
  [part="expand-button"]:hover:not(:disabled) {
    color: var(--lr-date-input-action-hover-color, var(--lr-color-text));
    background: var(--lr-date-input-action-hover-bg, transparent);
    border-radius: var(
      --lr-date-input-action-hover-radius,
      var(--_lr-date-input-resolved-radius)
    );
  }
  /* Hover already spent the colour step (quiet -> full text), so the press is a background pad
     mixed off the row's --lr-color-surface toward the text colour -- darkening a light field and
     lightening a dark one, not depending on a filter's direction. */
  [part="clear-button"]:active:not(:disabled),
  [part="expand-button"]:active:not(:disabled) {
    color: var(
      --lr-date-input-action-active-color,
      var(--lr-date-input-action-hover-color, var(--lr-color-text))
    );
    background: var(
      --lr-date-input-action-active-bg,
      ${activeFill('var(--lr-date-input-action-hover-bg, var(--lr-color-surface))')}
    );
    border-radius: var(
      --lr-date-input-action-active-radius,
      var(--_lr-date-input-resolved-radius)
    );
  }
  [part="clear-button"]:focus-visible,
  [part="expand-button"]:focus-visible {
    ${focusRing}
  }
  /* Forced colors drop the hover and press fills, so both states take system colours instead. */
  ${forcedColorsPart('[part="clear-button"]:hover:not(:disabled, :focus-visible), [part="expand-button"]:hover:not(:disabled, :focus-visible)')}
  @media (forced-colors: active) {
    [part="clear-button"]:hover:active:not(:disabled):not(:focus-visible),
    [part="clear-button"]:active:not(:disabled):not(:focus-visible),
    [part="expand-button"]:hover:active:not(:disabled):not(:focus-visible),
    [part="expand-button"]:active:not(:disabled):not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
    :host(:disabled) [part="input-wrapper"],
    [part="clear-button"]:disabled,
    [part="expand-button"]:disabled {
      opacity: 1;
      color: GrayText;
    }
    :host(:disabled) [part="input-wrapper"] {
      border-color: GrayText;
    }
  }
  [part="clear-button"]:disabled,
  [part="expand-button"]:disabled {
    cursor: not-allowed;
  }
  :host([readonly]:not(:disabled)) [part="clear-button"],
  :host([readonly]:not(:disabled)) [part="expand-button"] {
    cursor: default;
  }
  [part="popup"] {
    position: fixed;
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--lr-color-surface-container-high));
    ${overlaySurface}
    ${overlaySurfaceControlEdge}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    max-block-size: var(--lr-positioner-available-block-size, 100vb);
    overflow: auto;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-positioner-available-inline-size, var(--lr-size-28rem)),
      var(--lr-size-28rem)
    );
    /* Retain layout during the outgoing transition. Once it settles, [hidden] removes the
       closed popup from layout so its stale fixed-position box cannot enlarge an ancestor's
       scrollable overflow. */
    ${anchoredPopupReveal}
    /* A duration token, not the --lr-transition-fast shorthand, which is invalid here. */
    transition-duration: var(--_lr-motion-duration, var(--hide-duration, var(--lr-duration-fast)));
    /* A closing popup stays visible through its exit; it must not take presses meanwhile. */
    pointer-events: none;
  }
  [part="popup"]:where([data-two-months], [data-side-presets]) {
    inline-size: max-content;
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-positioner-available-inline-size, 100vi)
    );
  }
  [part="date-picker"]::part(base) {
    background: transparent;
    border: none;
    border-radius: inherit;
  }
  :host([open]) [part="popup"][data-positioned] {
    ${anchoredPopupOpen}
    transition-duration: var(--_lr-motion-duration, var(--show-duration, var(--lr-duration-fast)));
    pointer-events: auto;
  }
  @media (prefers-reduced-motion: reduce) {
    [part="popup"] {
      transition: none !important;
    }
  }

  [part="form-control"],
  [part="form-control-label"],
  [part="hint"],
  [part="error"] {
    ${formControlTextWrap}
  }

  ${formControlInvalidBorder(css`[part="input-wrapper"]`)}
  ${formControlTouchFontFloor(css`[part="input"]`, css`var(--_lr-date-input-resolved-font-size)`)}
`, glassScrollLayerStyles, glassIndependentRootStyles, ...glassSurfaceSheet];
