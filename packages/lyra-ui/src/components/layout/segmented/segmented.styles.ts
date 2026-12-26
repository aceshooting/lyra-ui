import { forcedColorsInteractiveOutline, forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRingInsetOffset, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.styles.js';
import { formControlTextWrap } from '../../../internal/form-control.styles.js';
import { formControlChrome, formControlLabelPlacement } from '../../../internal/form-control/chrome.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: inline-flex;
    /* Lets the host shrink below its row's max-content width as a flex/grid item in a narrow
       consumer layout; flex items' default min-width:auto would otherwise force the scroll
       container wide. */
    min-inline-size: 0;
    max-inline-size: 100%;
    /* One ladder for the whole library (internal/sizes.styles.ts): track floor, segment padding
       and segment font size are the tier's own --lr-form-control-* values, so a toolbar of
       same-size controls shows this one flush beside them, as the class doc promises. No
       :host([size=...]) blocks of its own; that private scale had drifted. */
    --_lr-segmented-track-min-height: var(--lr-form-control-height);
    --_lr-segmented-segment-padding: var(--lr-form-control-padding-block)
      var(--lr-form-control-padding-inline);
    --_lr-segmented-font-size: var(--lr-form-control-font-size);
    --_lr-segmented-segment-min-block-default: var(--lr-size-24px);
  }
  @media (hover: none), (pointer: coarse) {
    :host {
      --_lr-segmented-segment-min-block-default: var(--_lr-touch-target-min);
    }
  }
  `, formControlChrome, css`
  [part="form-control"] {
    position: relative;
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  `, formControlLabelPlacement, css`
  :host([label-placement='start']) [part="form-control"] {
    flex: 1 1 auto;
  }
  [part="form-control-label"], [part="hint"] {
    ${formControlTextWrap}
  }
  :host(:not([label-display='visible'])) [part="form-control-label"] {
    ${visuallyHidden}
  }
  [part="base"] {
    display: inline-flex;
    flex-wrap: nowrap;
    overflow-x: auto;
    overflow-y: hidden;
    min-inline-size: 0;
    /* --lr-segmented-track-height is deliberately NEVER declared: an exact-height hatch only
       works as an undeclared sentinel, letting the fallback arm below reach the per-size
       --lr-segmented-track-min-height floor. Declaring it auto on :host would be a valid value
       that always wins, making that floor dead code. */
    min-block-size: var(
      --lr-segmented-track-height,
      var(
        --lr-segmented-track-min-height,
        var(--_lr-segmented-track-min-height)
      )
    );
    block-size: var(--lr-segmented-track-height, auto);
    /* Undeclared background is byte-identical to today's absent one (initial value, transparent);
       set --lr-segmented-track-bg to tint the track without a ::part(base) rule. */
    background: var(--lr-segmented-track-bg, transparent);
    border: var(--lr-border-width-thin) solid
      var(--lr-segmented-track-border-color, var(--lr-color-border));
    border-radius: var(--lr-segmented-track-radius, var(--lr-radius));
    padding: var(--lr-segmented-track-padding, var(--lr-size-0-125rem));
    gap: var(--lr-segmented-track-gap, var(--lr-size-0-125rem));
  }
  /* The overrides raise the 24px target floor independently per axis; a smaller value cannot lower it. */
  [part="segment"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: max(
      var(--lr-size-24px),
      var(--lr-segmented-segment-min-inline-size, var(--lr-segmented-segment-min-size, var(--lr-size-24px)))
    );
    min-block-size: max(
      var(--lr-size-24px),
      var(
        --lr-segmented-segment-min-block-size,
        var(--lr-segmented-segment-min-size, var(--_lr-segmented-segment-min-block-default))
      )
    );
    border: var(--lr-segmented-segment-border, none);
    border-radius: var(
      --lr-segmented-segment-radius,
      calc(var(--lr-form-control-radius) * 0.7)
    );
    background: transparent;
    color: var(--lr-segmented-color, var(--lr-color-text-quiet));
    font: inherit;
    font-size: var(--lr-segmented-font-size, var(--_lr-segmented-font-size));
    padding: var(
      --lr-segmented-segment-padding,
      var(--_lr-segmented-segment-padding)
    );
    cursor: pointer;
    /* layout="scroll" keeps every label on one line; the multi-row layouts restore normal below. */
    white-space: nowrap;
    /* Shared transition tokens flatten under prefers-reduced-motion. */
    ${interactiveTransition}
  }
  [part="segment-icon"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    margin-inline-end: var(--lr-segmented-icon-gap, var(--lr-space-xs));
    inline-size: var(--lr-segmented-icon-size, auto);
    block-size: var(--lr-segmented-icon-size, var(--lr-size-1em));
    max-inline-size: var(--lr-segmented-icon-size, var(--lr-size-2-5rem));
    background: var(--lr-segmented-icon-bg, transparent);
    color: var(--lr-segmented-icon-color, inherit);
    border-radius: var(--lr-segmented-icon-radius, 0);
    /* The single-line rule is for the label; icon content keeps its own wrapping inside its
       bounded box instead of overflowing onto the label. */
    white-space: normal;
  }
  [part="segment-label"] {
    display: inline-grid;
    align-items: center;
    min-inline-size: 0;
  }
  .segment-label-text,
  .segment-label-reserve {
    grid-area: 1 / 1;
    min-inline-size: 0;
  }
  .segment-label-reserve {
    visibility: hidden;
    pointer-events: none;
    user-select: none;
    font-weight: var(
      --lr-segmented-selected-font-weight,
      var(--lr-font-weight-semibold)
    );
  }
  .segment-label-reserve::after {
    content: attr(data-label);
  }
  :host([icon-placement='end']) [part="segment-icon"] {
    margin-inline: var(--lr-segmented-icon-gap, var(--lr-space-xs)) 0;
  }
  :host([icon-only]) [part="segment-label"] {
    ${visuallyHidden}
  }
  :host([icon-only]) [part="segment-icon"] {
    margin-inline: 0;
  }
  :host([full-width]) {
    display: flex;
  }
  :host([full-width]) [part="form-control"],
  :host([layout='grid']) [part="form-control"] {
    flex: 1 1 auto;
  }
  :host([full-width]) [part="segment"] {
    flex: 1 0 auto;
  }
  [part="segment"][aria-disabled="true"] {
    ${disabledControl}
  }
  /* Reads its own prop, not the --lr-color-text token the selected state shares, so recoloring
     the selected pill never repaints hovered-unselected segments. :where() zeroes the wrapped
     selectors, leaving (0,1,0) from :hover alone -- tying with the pressed rule below, which wins
     on source order while a segment is held. */
  :where([part="segment"]):hover:where(
      :not([aria-disabled="true"]):not([aria-checked="true"])
    ) {
    color: var(--lr-segmented-hover-color, var(--lr-color-text));
    /* Both unset fall back to the segment's own resting values (transparent, no shadow), so
       exposing these two hooks changes nothing about today's hover paint. */
    background: var(--lr-segmented-hover-bg, transparent);
    box-shadow: var(--lr-segmented-hover-shadow, none);
  }
  /* Hover lifts only the label colour here, so pressed adds a surface to be a visible step past
     it: the segment's transparent fill mixed toward --lr-color-mix-partner at
     --lr-color-mix-active alpha over whatever track colour the theme uses. Same :not() guards and
     zeroed specificity as the hover rule it twins. */
  :where([part="segment"]):active:where(
      :not([aria-disabled="true"]):not([aria-checked="true"])
    ) {
    background: var(
      --lr-segmented-active-bg,
      ${activeFill('var(--lr-segmented-hover-bg, transparent)')}
    );
    color: var(
      --lr-segmented-active-color,
      var(--lr-segmented-hover-color, var(--lr-color-text))
    );
  }
  /* The scrolling track clips both axes and its padding is thinner than the ring, so the ring is
     drawn inside the segment. */
  [part="segment"]:focus-visible {
    ${focusRingInsetOffset}
  }
  /* Inline var() fallbacks, not :host-declared properties: :host is re-declared per size tier and
     would shadow any value a consumer sets on an ancestor, which is exactly what these hooks
     exist to allow. Unset, each falls back to the token the rule used before the hooks existed.
     */
  [part="segment"][aria-checked="true"] {
    /* Inverted by default: the checked segment is filled with the text colour and labelled in the
       surface colour. A surface-coloured pill on a surface-coloured card or dialog was about 1:1
       with its container in every look and mode; the text/surface pairing is the one the theme
       already guarantees to be legible, so the state is distinguishable without relying on the
       shadow (WCAG 1.4.11). */
    background: var(--lr-segmented-selected-bg, var(--lr-color-text));
    color: var(--lr-segmented-selected-color, var(--lr-color-surface));
    font-weight: var(
      --lr-segmented-selected-font-weight,
      var(--lr-font-weight-semibold)
    );
    /* Smallest step in the scale: the checked segment is a thumb lifted a hair off its own track,
       the shallowest resting chrome the library has. */
    box-shadow: var(--lr-segmented-selected-shadow, var(--lr-shadow-xs));
  }
  /* Opt-in multi-row layouts. Neither scrolls, so the edge fade (keyed on the scroll observer's
     attributes) is switched off explicitly rather than trusted to stay unset, and the exact-height
     hatch yields so added rows can grow the track. */
  :host([layout='grid']) {
    display: flex;
  }
  :host([layout='wrap']) [part="base"],
  :host([layout='grid']) [part="base"] {
    overflow: visible;
    block-size: auto;
    -webkit-mask-image: none;
    mask-image: none;
  }
  :host([layout='wrap']) [part="base"] {
    flex-wrap: wrap;
  }
  :host([layout='grid']) [part="base"] {
    display: grid;
    grid-template-columns: repeat(var(--lr-segmented-columns, 3), minmax(0, 1fr));
  }
  :host([layout='wrap']) [part="segment"],
  :host([layout='grid']) [part="segment"] {
    max-inline-size: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  /* label-break="word": text wraps only between words. Each segment's floor is its longest word
     (min-content, never below the hit-area floor), and grid tracks may grow to it, so a word
     is never split; the track overflows only when a single word is wider than the host. */
  :host([layout='wrap'][label-break='word']) [part="segment"],
  :host([layout='grid'][label-break='word']) [part="segment"] {
    overflow-wrap: normal;
    word-break: normal;
    min-inline-size: max(
      min-content,
      var(--lr-size-24px),
      var(--lr-segmented-segment-min-inline-size, var(--lr-segmented-segment-min-size, var(--lr-size-24px)))
    );
  }
  :host([layout='wrap'][label-break='word']) [part="segment-label"],
  :host([layout='wrap'][label-break='word']) .segment-label-text,
  :host([layout='wrap'][label-break='word']) .segment-label-reserve,
  :host([layout='grid'][label-break='word']) [part="segment-label"],
  :host([layout='grid'][label-break='word']) .segment-label-text,
  :host([layout='grid'][label-break='word']) .segment-label-reserve {
    min-inline-size: auto;
  }
  :host([layout='grid'][label-break='word']) [part="base"] {
    grid-template-columns: repeat(var(--lr-segmented-columns, 3), minmax(min-content, 1fr));
  }
  ${forcedColorsPart('[part="segment"][aria-checked="true"]:not([aria-disabled="true"])', { insetFocus: true })}
  ${forcedColorsInteractiveOutline('[part="segment"]:not([aria-checked="true"]):not([aria-disabled="true"])')}
  @media (forced-colors: active) {
    [part="segment"][aria-disabled="true"] {
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }
    [part="segment"][aria-checked="true"][aria-disabled="true"] {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`];
