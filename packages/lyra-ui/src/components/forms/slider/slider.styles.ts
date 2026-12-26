import { disabledControl, focusRing } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { formControlLabelTypography, formControlRequiredMarker, formControlSupportingTone, formControlLabelDisplay } from '../../../internal/form-control.styles.js';

export const styles = css`
  :host {
    /* Every dimension rides the shared size ladder (internal/sizes.styles.ts), so a slider lines
       up with an lr-input/lr-select/lr-button of the same size. */
    --_lr-slider-thumb-size: calc(var(--lr-form-control-height) * 0.4);
    --_lr-slider-track-thickness: calc(
      var(--lr-slider-thumb-size, var(--_lr-slider-thumb-size)) * 0.25
    );
    --_lr-slider-row-size: calc(var(--lr-form-control-height) * 0.6);
    display: flex;
    align-items: center;
    /* The hint is a full-basis flex item, wrapping onto its own line under the track row;
       without wrapping the whole control collapses into one over-long row. */
    flex-wrap: wrap;
    gap: var(--lr-slider-gap, var(--lr-space-s));
    inline-size: 100%;
    /* As a flex item the control may shrink in a squeezed row, but its automatic minimum (the
       longest label word, clamped by the max-inline-size below) keeps text wrapping at spaces
       instead of inside a word; unbroken content still wraps at the container edge. */
    min-inline-size: auto;
    max-inline-size: 100%;
  }
  [part~="base"] {
    --_lr-slider-base-inline-size: calc(var(--lr-size-4rem) + var(--_lr-slider-inline-reserve));
    position: relative;
    flex: 1 1 auto;
    inline-size: var(--_lr-slider-base-inline-size);
    min-inline-size: 0;
    block-size: var(--lr-slider-row-size, var(--_lr-slider-row-size));
  }
  [part~="base"],
  [part~="thumb"] {
    --_lr-slider-hit-size: max(
      var(--lr-size-28px),
      calc(var(--lr-slider-thumb-size, var(--_lr-slider-thumb-size)) * 1.75)
    );
    --_lr-slider-thumb-inline: var(--thumb-width, var(--thumb-size, var(--lr-slider-thumb-size, var(--_lr-slider-thumb-size))));
    --_lr-slider-thumb-block: var(--thumb-height, var(--thumb-size, var(--lr-slider-thumb-size, var(--_lr-slider-thumb-size))));
    --_lr-slider-inline-reserve: max(var(--_lr-slider-hit-size), var(--_lr-slider-thumb-inline));
    --_lr-slider-axis-half-reserve: calc(var(--_lr-slider-inline-reserve) / 2);
  }
  .track-axis {
    position: absolute;
    inset-block: 0;
    inset-inline: min(50%, var(--_lr-slider-axis-half-reserve));
  }
  [part="track"] {
    position: absolute;
    inset-inline: 0;
    inset-block-start: 50%;
    block-size: var(
      --track-size,
      var(
        --track-height,
        var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness))
      )
    );
    transform: translateY(-50%);
    border-radius: calc(
      var(
          --track-size,
          var(
            --track-height,
            var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness))
          )
        ) * 0.5
    );
    background: var(--lr-slider-track-bg, var(--track-color-inactive, var(--lr-color-border)));
  }
  [part="indicator"] {
    position: absolute;
    inset-block-start: 50%;
    block-size: var(
      --track-size,
      var(
        --track-height,
        var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness))
      )
    );
    transform: translateY(-50%);
    border-radius: calc(
      var(
          --track-size,
          var(
            --track-height,
            var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness))
          )
        ) * 0.5
    );
    background: var(--lr-slider-indicator-bg, var(--track-color-active, var(--lr-color-brand)));
    translate: var(--track-active-offset, 0) 0;
  }
  /* The offset follows the value axis: toward the inline end, which is physically left under RTL. */
  :host(:dir(rtl)) [part="indicator"] {
    translate: calc(-1 * var(--track-active-offset, 0px)) 0;
  }
  /* Tick marks for with-markers, painted in the surface color so they stay visible over both the
     unfilled track and the brand-colored indicator. */
  [part="markers"] {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  [part="marker"] {
    position: absolute;
    inset-block-start: 50%;
    inline-size: var(
      --marker-width,
      calc(
        var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness)) *
          0.5
      )
    );
    block-size: var(
      --marker-height,
      calc(
        var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness)) *
          1.5
      )
    );
    transform: translate(-50%, -50%);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-slider-marker-bg, var(--lr-color-surface));
  }
  /* Arbitrary-position marks: the tick reads like a with-markers tick, the label hangs below the
     track. The base reserves the label line so the scale never overlaps the content after it. */
  [part="marks"] {
    position: absolute;
    inset: 0;
    pointer-events: none;
    column-gap: var(--lr-slider-mark-label-gap, var(--lr-space-xs));
  }
  [part="mark"] {
    position: absolute;
    inset-block-start: 50%;
    inline-size: calc(var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness)) * 0.5);
    block-size: calc(var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness)) * 1.5);
    transform: translate(-50%, -50%);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-slider-mark-bg, var(--lr-slider-marker-bg, var(--lr-color-surface)));
  }
  [part~="mark-label"] {
    position: absolute;
    inset-block-start: calc(100% + var(--lr-space-2xs));
    color: var(--lr-slider-mark-label-color, var(--lr-color-text-quiet));
    font-size: var(--lr-slider-mark-label-font-size, var(--lr-font-size-xs));
    line-height: var(--lr-line-height-normal);
    white-space: nowrap;
  }
  [part~="mark-label-thinned"] {
    visibility: hidden;
  }
  [part~="base"][data-mark-labels] {
    margin-block-end: calc(
      var(--lr-slider-mark-label-font-size, var(--lr-font-size-xs)) * var(--lr-line-height-normal) +
        var(--lr-space-2xs)
    );
  }
  :host(:not([orientation="vertical"])) [part~="base"][data-mark-labels] {
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--_lr-slider-base-inline-size);
  }
  :host(:not([orientation="vertical"])) [part~="mark-label"] {
    /* The tick's logical position measured from the base edge, including the track inset.
       Clamp the centred label's translation so both edges stay within that base. */
    --_lr-slider-label-inset: min(50cqi, var(--_lr-slider-axis-half-reserve));
    --_lr-slider-label-anchor: calc(
      var(--_lr-slider-label-inset) +
        (100cqi - 2 * var(--_lr-slider-label-inset)) * var(--_lr-slider-mark-ratio)
    );
    --_lr-slider-label-shift: clamp(
      calc(-1 * var(--_lr-slider-label-anchor)),
      -50%,
      calc(100cqi - var(--_lr-slider-label-anchor) - 100%)
    );
    box-sizing: border-box;
    inline-size: max-content;
    max-inline-size: 100cqi;
    overflow: hidden;
    text-overflow: ellipsis;
    transform: translateX(var(--_lr-slider-label-shift));
  }
  :host(:dir(rtl)) [part="mark"] {
    transform: translate(50%, -50%);
  }
  :host(:dir(rtl):not([orientation="vertical"])) [part~="mark-label"] {
    transform: translateX(calc(-1 * var(--_lr-slider-label-shift)));
  }
  [part~="thumb"] {
    position: absolute;
    inset-block-start: 50%;
    inline-size: var(--_lr-slider-thumb-inline);
    block-size: var(--_lr-slider-thumb-block);
    border-radius: 50%;
    background: var(--lr-slider-thumb-bg, var(--lr-color-brand));
    border: var(--lr-slider-thumb-border-width, var(--lr-border-width-medium)) solid
      var(--lr-slider-thumb-border-color, var(--lr-color-surface));
    /* Resting chrome, not an overlay: a knob on its own track sits one step above it, not at the
       anchored-panel tier. The hover and press rings below stack on the same elevation. */
    --_lr-slider-thumb-shadow: var(--lr-slider-thumb-shadow, var(--lr-shadow-s));
    box-shadow: var(--_lr-slider-thumb-shadow);
    transition: var(--lr-transition-interactive), box-shadow var(--lr-transition-fast);
    transform: translate(-50%, -50%);
    cursor: grab;
    touch-action: none;
  }
  /* [part~='thumb'] rides a logical inset-inline-start:<pct>% set in render(), anchored to the
     box's start edge -- physically the right edge under :dir(rtl). The fixed -50% above assumes an
     LTR anchor, so it flips sign under RTL or the dot lands a full thumb-width off. Mirrors
     lr-time-range's handle rule. */
  :host(:dir(rtl)) [part~="thumb"],
  :host(:dir(rtl)) [part="marker"] {
    transform: translate(50%, -50%);
  }
  /* The dot is under the ~24px touch-target minimum at every tier, so a transparent ::before
     widens the hit/drag area instead of the thumb. Additive only:
     onPointerMove reads just [part="track"]'s rect and the pointer coordinate, and a pointerdown
     in the ::before still reports e.target as the thumb (pseudo-elements have no event target).
     Mirrors lr-time-range's handle::before. */
  [part~="thumb"]::before {
    content: "";
    position: absolute;
    inset-block-start: 50%;
    inset-inline-start: 50%;
    /* A floor, not a fixed size: the drag area never drops below 28px however small the tier
       makes the dot, and grows past it at larger tiers. */
    inline-size: var(--_lr-slider-hit-size);
    block-size: var(--_lr-slider-hit-size);
    transform: translate(-50%, -50%);
    border-radius: 50%;
  }
  /* Same logical-inset-vs-physical-transform mismatch as the thumb: centered on
     inset-inline-start: 50%, so its horizontal translate flips sign under RTL too or the drag hit
     zone detaches from the thumb. Mirrors lr-time-range's handle::before. Centered inside its own
     thumb in both orientations, so it does NOT vary with orientation. */
  :host(:dir(rtl)) [part~="thumb"]::before {
    transform: translate(50%, -50%);
  }
  [part~="thumb"]:focus-visible {
    ${focusRing}
  }
  /* Hover matches the focus-visible outline a keyboard user gets -- a soft ring, not a recolor,
     since the thumb already carries the indicator's brand color. Gated on
     :host(:not(:disabled):not([readonly])) like lr-radio's [part='circle'] hover rule, so a
     disabled or read-only thumb shows no feedback for a gesture that changes nothing. */
  :host(:not(:disabled):not([readonly])) [part~="thumb"]:hover {
    /* Same elevation tier as the resting thumb -- hover adds the ring, not height. */
    box-shadow: var(--_lr-slider-thumb-shadow),
      0 0 0 var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness))
        var(--lr-slider-thumb-hover-ring-color, var(--lr-color-brand-quiet));
  }
  :host(:not(:disabled):not([readonly])) [part~="thumb"]:active {
    box-shadow: var(--_lr-slider-thumb-shadow),
      0 0 0 var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness))
        var(
          --lr-slider-thumb-active-ring-color,
          var(--lr-slider-thumb-hover-ring-color, var(--lr-color-brand-quiet))
        );
    cursor: grabbing;
  }
  /* Live value bubble for with-tooltip, anchored at the handle point then moved to the requested
     physical side. The numeric property becomes a length via the 1px design token; Shoelace's
     length-valued --tooltip-offset stays a direct override. */
  [part~="tooltip"] {
    --_lr-slider-tooltip-offset: var(
      --tooltip-offset,
      calc(var(--lr-slider-tooltip-distance, 8) * var(--lr-size-1px))
    );
    --_lr-slider-tooltip-block-gap: calc(var(--_lr-slider-thumb-block) * 0.5 + var(--_lr-slider-tooltip-offset));
    --_lr-slider-tooltip-inline-gap: calc(var(--_lr-slider-thumb-inline) * 0.5 + var(--_lr-slider-tooltip-offset));
    position: absolute;
    inset-block-start: 50%;
    padding-block: var(--lr-space-2xs);
    padding-inline: var(--lr-space-xs);
    border-radius: var(--lr-radius);
    background: var(--lr-color-neutral);
    color: var(--lr-color-on-neutral);
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    display: none;
    transform: translate(var(--_lr-slider-tooltip-x), var(--_lr-slider-tooltip-y));
    transition: opacity var(--lr-transition-fast);
  }
  /* Each placement sets both axis offsets; RTL then overrides only the inline one and vertical
     orientation only the block one. The gaps run from the handle centre to the bubble edge. */
  [part~="tooltip"][data-placement="top"] {
    --_lr-slider-tooltip-x: -50%;
    --_lr-slider-tooltip-y: calc(-100% - var(--_lr-slider-tooltip-block-gap));
  }
  [part~="tooltip"][data-placement="bottom"] {
    --_lr-slider-tooltip-x: -50%;
    --_lr-slider-tooltip-y: var(--_lr-slider-tooltip-block-gap);
  }
  [part~="tooltip"][data-placement="left"] {
    --_lr-slider-tooltip-x: calc(-100% - var(--_lr-slider-tooltip-inline-gap));
    --_lr-slider-tooltip-y: -50%;
  }
  [part~="tooltip"][data-placement="right"] {
    --_lr-slider-tooltip-x: var(--_lr-slider-tooltip-inline-gap);
    --_lr-slider-tooltip-y: -50%;
  }
  /* The bubble is anchored by its inline-start edge, which is the physical right edge under RTL, so
     every placement starts from that edge there. */
  :host(:dir(rtl)) [part~="tooltip"]:is([data-placement="top"], [data-placement="bottom"]) {
    --_lr-slider-tooltip-x: 50%;
  }
  :host(:dir(rtl)) [part~="tooltip"][data-placement="left"] {
    --_lr-slider-tooltip-x: calc(-1 * var(--_lr-slider-tooltip-inline-gap));
  }
  :host(:dir(rtl)) [part~="tooltip"][data-placement="right"] {
    --_lr-slider-tooltip-x: calc(100% + var(--_lr-slider-tooltip-inline-gap));
  }
  [part~="tooltip-visible"] {
    display: block;
  }
  @starting-style {
    [part~="tooltip-visible"] {
      opacity: 0;
    }
  }
  [part="tooltip__arrow"] {
    position: absolute;
    inline-size: var(--lr-space-xs);
    block-size: var(--lr-space-xs);
    background: inherit;
    transform: rotate(45deg);
  }
  [data-placement="top"] [part="tooltip__arrow"] {
    inset-block-end: calc(var(--lr-space-xs) * -0.5);
    inset-inline-start: calc(50% - var(--lr-space-xs) * 0.5);
  }
  [data-placement="bottom"] [part="tooltip__arrow"] {
    inset-block-start: calc(var(--lr-space-xs) * -0.5);
    inset-inline-start: calc(50% - var(--lr-space-xs) * 0.5);
  }
  [data-placement="left"] [part="tooltip__arrow"] {
    inset-inline-end: calc(var(--lr-space-xs) * -0.5);
    inset-block-start: calc(50% - var(--lr-space-xs) * 0.5);
  }
  [data-placement="right"] [part="tooltip__arrow"] {
    inset-inline-start: calc(var(--lr-space-xs) * -0.5);
    inset-block-start: calc(50% - var(--lr-space-xs) * 0.5);
  }
  :host(:dir(rtl)) [data-placement="left"] [part="tooltip__arrow"] {
    inset-inline: calc(var(--lr-space-xs) * -0.5) auto;
  }
  :host(:dir(rtl)) [data-placement="right"] [part="tooltip__arrow"] {
    inset-inline: auto calc(var(--lr-space-xs) * -0.5);
  }
  [part~="label"],
  [part="references"] {
    flex: 1 0 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }
  [part~="label"] {
    ${formControlLabelTypography({ color: css`var(--lr-color-text)` })}
  }
  /* --lr-form-control-label-gap replaces the row gap under a label above the track; unset, the
     margin is zero and the row gap alone spaces them. */
  :host > :is([part~="label"], [part="label-row"]) {
    --_lr-slider-label-gap: calc(
      var(--lr-form-control-label-gap, var(--lr-slider-gap, var(--lr-space-s))) - var(--lr-slider-gap, var(--lr-space-s))
    );
    margin-block-end: var(--_lr-slider-label-gap);
  }
  [part="references"] {
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  [part~="label"][hidden],
  [part="references"][hidden] {
    display: none;
  }
  /* Accepts required and renders a visible label like every other field in the library, so it
     marks it the same way -- the [hidden] rule above keeps the marker from orphaning a stray
     glyph when no label is set. */
  ${formControlRequiredMarker}
  /* Each formatted value is its own first-strong bidi run, so a number-first string such as
     2.4 MiB/s or -3 keeps its order under an RTL base direction; range ends isolate separately. */
  [part~='tooltip__content'],
  [part='value'] [data-readout-end] {
    unicode-bidi: plaintext;
  }
  [part='value'] {
    flex: 0 0 auto;
    font-size: var(--lr-font-size-sm);
    font-family: var(--lr-slider-value-font-family, inherit);
    color: var(--lr-slider-value-color, var(--lr-color-text-quiet));
    white-space: var(--lr-slider-value-white-space, normal);
    /* The readout ticks as the thumb moves; tabular-nums holds its inline-size stable instead of
       jittering the layout beside it. */
    font-variant-numeric: tabular-nums;
    min-inline-size: var(--lr-size-2-5ch);
    text-align: end;
  }
  [part='label-row'] {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--lr-slider-gap, var(--lr-space-s));
    flex: 1 0 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part='label-row'] [part~='label'] {
    flex: 1 1 0;
  }
  [part='label-row'] [part='value'] {
    flex: 0 1 auto;
    margin-inline-start: auto;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }
  [part="error"],
  [part~="hint"] {
    /* Full basis so supporting text gets its own wrapped line under the track row, however wide
       the track and readout are. */
    flex: 1 0 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }
  ${formControlSupportingTone}
  [part="error"][hidden],
  [part~="hint"][hidden] {
    display: none;
  }
  /* label-placement="start": the shared label-column arithmetic (internal/form-control/chrome.styles.ts)
     applied to the host's own flex row, since the slider has no wrapper element. Horizontal only. */
  :host([label-placement='start']:not([orientation='vertical'])) {
    --_lr-label-column: var(--lr-form-control-label-inline-size, 30%);
    --_lr-label-gap: var(--lr-form-control-label-gap, var(--lr-space-m));
    --_lr-label-collapse: var(--lr-form-control-label-collapse-inline-size, var(--lr-size-20rem));
    column-gap: var(--_lr-label-gap);
  }
  /* A hidden label keeps the shared visually-hidden box; this rule would otherwise outrank it. */
  :host([label-placement='start']:not([orientation='vertical'], [label-display='hidden'])) > :is([part~='label'], [part='label-row']) {
    flex: 0 0 var(--_lr-label-column);
    box-sizing: border-box;
    min-inline-size: clamp(0px, (var(--_lr-label-collapse) - 100%) * 9999, 100%);
    max-inline-size: 100%;
    margin-block-end: clamp(0px, (var(--_lr-label-collapse) - 100%) * 9999, var(--_lr-slider-label-gap));
  }
  :host([label-placement='start']:not([orientation='vertical'])) > [part='references'] {
    flex: 0 0 100%;
    box-sizing: border-box;
  }
  :host([label-placement='start']:not([orientation='vertical'], [label-display='hidden']))
    > :is([part~='label']:not([hidden]), [part='label-row']) ~ :is([part='references'], [part='error'], [part~='hint']) {
    padding-inline-start: clamp(
      0px,
      (100% - var(--_lr-label-collapse)) * 9999,
      var(--_lr-label-column) + var(--_lr-label-gap)
    );
    box-sizing: border-box;
  }
  /* Vertical orientation, declared after every horizontal rule so the shared :host(:dir(rtl))
     transforms above never win by source order. The value axis moves to the block axis with the
     domain minimum at the block end -- the bottom in a horizontal writing mode. */
  :host([orientation="vertical"]) {
    display: inline-flex;
    flex-direction: column;
    inline-size: auto;
  }
  :host([orientation="vertical"]) [part~="base"] {
    flex: 0 0 auto;
    inline-size: var(--lr-slider-row-size, var(--_lr-slider-row-size));
    block-size: var(--lr-slider-track-length, var(--lr-size-10rem));
  }
  :host([orientation="vertical"]) .track-axis {
    inset-inline: 0;
    inset-block: min(50%, calc(max(var(--_lr-slider-hit-size), var(--_lr-slider-thumb-block)) / 2));
  }
  :host([orientation="vertical"]) [part="track"] {
    inset-inline: auto;
    inset-inline-start: 50%;
    inset-block: 0;
    inline-size: var(
      --track-size,
      var(
        --track-height,
        var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness))
      )
    );
    block-size: auto;
    transform: translateX(-50%);
  }
  :host([orientation="vertical"]) [part="indicator"] {
    /* Vertical values grow toward the block start, so a positive offset moves the indicator up. */
    translate: 0 calc(-1 * var(--track-active-offset, 0px));
    inset-block-start: auto;
    inset-inline-start: 50%;
    inline-size: var(
      --track-size,
      var(
        --track-height,
        var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness))
      )
    );
    transform: translateX(-50%);
  }
  :host([orientation="vertical"]) [part~="thumb"] {
    inset-block-start: auto;
    inset-inline-start: 50%;
    transform: translate(-50%, 50%);
  }
  :host([orientation="vertical"]) [part="marker"] {
    inset-block-start: auto;
    inset-inline-start: 50%;
    inline-size: var(
      --marker-width,
      calc(
        var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness)) *
          1.5
      )
    );
    block-size: var(
      --marker-height,
      calc(
        var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness)) *
          0.5
      )
    );
    transform: translate(-50%, 50%);
  }
  :host([orientation="vertical"]) [part="mark"] {
    inset-block-start: auto;
    inset-inline-start: 50%;
    inline-size: calc(var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness)) * 1.5);
    block-size: calc(var(--lr-slider-track-thickness, var(--_lr-slider-track-thickness)) * 0.5);
    transform: translate(-50%, 50%);
  }
  :host([orientation="vertical"]) [part~="mark-label"] {
    inset-block-start: auto;
    inset-inline-start: calc(100% + var(--lr-space-xs));
    max-inline-size: calc(var(--lr-size-4rem) - var(--lr-space-xs));
    overflow: hidden;
    text-overflow: ellipsis;
    transform: translateY(50%);
  }
  :host([orientation="vertical"]) [part~="base"][data-mark-labels] {
    margin-block-end: 0;
    margin-inline-end: var(--lr-size-4rem);
  }
  :host([orientation="vertical"]:dir(rtl)) [part="mark"] {
    transform: translate(50%, 50%);
  }
  :host([orientation="vertical"]) [part~="tooltip"] {
    inset-block-start: auto;
    inset-inline-start: 50%;
  }
  /* A vertical bubble is anchored by its block-end edge at the handle centre, not its block-start
     edge, so every block offset is measured from that edge instead. */
  :host([orientation="vertical"]) [part~="tooltip"][data-placement="top"] {
    --_lr-slider-tooltip-y: calc(-1 * var(--_lr-slider-tooltip-block-gap));
  }
  :host([orientation="vertical"]) [part~="tooltip"][data-placement="bottom"] {
    --_lr-slider-tooltip-y: calc(100% + var(--_lr-slider-tooltip-block-gap));
  }
  :host([orientation="vertical"]) [part~="tooltip"]:is([data-placement="left"], [data-placement="right"]) {
    --_lr-slider-tooltip-y: 50%;
  }
  :host([orientation="vertical"]) [part="error"],
  :host([orientation="vertical"]) [part~="hint"] {
    flex: 0 0 auto;
  }
  :host([orientation="vertical"]:dir(rtl)) [part="track"],
  :host([orientation="vertical"]:dir(rtl)) [part="indicator"] {
    transform: translateX(50%);
  }
  :host([orientation="vertical"]:dir(rtl)) [part~="thumb"],
  :host([orientation="vertical"]:dir(rtl)) [part="marker"] {
    transform: translate(50%, 50%);
  }
  :host(:disabled) {
    ${disabledControl}
  }
  :host(:disabled) [part~="thumb"] {
    cursor: not-allowed;
  }
  /* A read-only slider stays legible and focusable, unlike a disabled one, so only the drag
     affordance is withdrawn. */
  :host([readonly]) [part~="thumb"] {
    cursor: default;
  }
  @media (hover: none), (pointer: coarse) {
    :host {
      --_lr-slider-row-size: max(
        calc(var(--lr-form-control-height) * 0.6),
        var(--_lr-touch-target-min)
      );
    }
    [part~="base"],
    [part~="thumb"] {
      --_lr-slider-hit-size: max(
        var(--_lr-touch-target-min),
        calc(var(--lr-slider-thumb-size, var(--_lr-slider-thumb-size)) * 1.75)
      );
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part~="thumb"],
    [part~="tooltip"] {
      transition: none;
    }
  }
  /* Forced colors replace background-only fills and drop box-shadow, so paint the track, filled
     indicator, handle and tooltip with explicit system colors that stay legible in every state. */
  @media (forced-colors: active) {
    [part="track"] {
      forced-color-adjust: none;
      background-color: CanvasText;
    }
    :host(:not(:disabled)) [part="indicator"] {
      forced-color-adjust: none;
      background-color: Highlight;
    }
    [part~="thumb"] {
      forced-color-adjust: none;
      background-color: Canvas;
      border-color: ButtonText;
    }
    :host(:not(:disabled):not([readonly])) [part~="thumb"]:is(:hover, :active) {
      border-color: Highlight;
    }
    :host(:disabled) [part="indicator"] {
      forced-color-adjust: none;
      background-color: GrayText;
    }
    :host(:disabled) [part~="thumb"] {
      background-color: Canvas;
      border-color: GrayText;
    }
    [part~="tooltip"] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
  ${formControlLabelDisplay}
`;
