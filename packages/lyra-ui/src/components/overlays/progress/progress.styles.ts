import { progressTrackPaint, progressIndicatorPaint } from '../../../internal/progress-track.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    color: var(--lr-color-brand);
    /* Palette slot: the color the active 'variant' contributes to the indicator, from the shared
       semantic grid's loud fill ('variants', imported alongside this sheet in the class file's
       static styles). It sits *inside* the two consumer-facing override names below, so an
       explicit --lr-progress-indicator-color or the upstream --indicator-color alias still wins
       outright. The standalone brand default is what this indicator rendered before variants. */
    --_lr-progress-indicator-variant-color: var(--lr-color-brand);
    /* The track-thickness size ladder's private default. The unconditional value here IS the 'm'
       tier (1rem, unchanged from before the size property existed); the tiered rules below only
       override it for every other step. See the size property's own doc comment in
       progress-bar.class.ts. */
    --_lr-progress-track-height: var(--lr-size-1rem);
  }
  /* [variant] is always present ('variant' reflects its 'brand' default on first render), but the
     bare :host default above still guards a not-yet-updated element. */
  :host([variant]) {
    --_lr-progress-indicator-variant-color: var(--lr-color-fill-loud);
  }
  /* The neutral row's loud tier follows the brand in the default look (it is the primary-action
     colour), so a neutral indicator painted from it read as brand; neutral is the quiet text grey. */
  :host([variant='neutral']) {
    --_lr-progress-indicator-variant-color: var(--lr-color-text-quiet);
  }
  /* The track-thickness size ladder. Both spellings of every non-'m' tier are matched, matching
     internal/sizes.styles.ts's own convention; 'm'/'medium' need no rule of their own since the
     unconditional --_lr-progress-track-height above already IS that tier. */
  :host([size='2xs']) {
    --_lr-progress-track-height: var(--lr-size-0-25rem);
  }
  :host([size='xs']) {
    --_lr-progress-track-height: var(--lr-size-0-375rem);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-progress-track-height: var(--lr-size-0-625rem);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-progress-track-height: var(--lr-size-1-25rem);
  }
  :host([size='xl']) {
    --_lr-progress-track-height: var(--lr-size-1-5rem);
  }
  /* Served markup already has the track, so the room reservations.css keeps for it would come on top. */
  :host(:not(:defined)) {
    display: block !important;
  }
  :host(:not(:defined))::after {
    content: none !important;
  }
  [part~="base"] {
    display: block;
  }
  [part="track"] {
    overflow: hidden;
    inline-size: 100%;
    block-size: var(
      --lr-progress-track-height,
      var(
        --lr-progress-height,
        var(--track-height, var(--height, var(--_lr-progress-track-height)))
      )
    );
    ${progressTrackPaint}
  }
  [part="indicator"] {
    block-size: 100%;
    border-radius: inherit;
    ${progressIndicatorPaint}
    transition: var(--_lr-motion-animation, inline-size var(--lr-transition-base));
  }
  /* Still (no animation): full length and dimmed, so it never reads as a value; keyframes restore the sweep. */
  :host([indeterminate]) [part="indicator"] {
    inline-size: 100%;
    opacity: 0.4;
    animation: var(--_lr-motion-animation, lr-progress-slide
      var(--lr-progress-duration, var(--lr-transition-ambient)) infinite
      alternate);
  }
  [part="label"] {
    display: flex;
    min-inline-size: 0;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--lr-space-s);
    overflow-wrap: anywhere;
    margin-block-end: var(--lr-space-xs);
    color: var(
      --lr-progress-label-color,
      var(--label-color, var(--lr-color-text))
    );
    font-size: var(--lr-font-size-sm);
  }
  /* Server markup, slots not resolved: a row gap before a zero-height last line takes the place of
     the margin, and flex only applies it when real content forms a line above. */
  [part="label"][data-unresolved] {
    margin-block-end: 0;
    row-gap: var(--lr-space-xs);
  }
  [part="label"][data-unresolved]::after {
    content: '';
    flex: 0 0 100%;
  }
  @keyframes lr-progress-slide {
    from {
      inline-size: 40%;
      opacity: 1;
      transform: translateX(-100%);
    }
    to {
      inline-size: 40%;
      opacity: 1;
      transform: translateX(250%);
    }
  }
  /* The determinate fill mirrors for free -- a block box anchors to the inline-start edge, the
     physical right under RTL -- but translateX is physical, so the indeterminate sweep needs
     mirrored keyframes to travel end-to-start: right-anchored there, just-off-screen is +100%
     (right) through -250% (left). */
  :host([indeterminate]:dir(rtl)) [part="indicator"] {
    animation-name: var(--_lr-motion-animation, lr-progress-slide-rtl);
  }
  @keyframes lr-progress-slide-rtl {
    from {
      inline-size: 40%;
      opacity: 1;
      transform: translateX(100%);
    }
    to {
      inline-size: 40%;
      opacity: 1;
      transform: translateX(-250%);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part="indicator"] {
      animation: none !important;
    }
  }
  /* Forced colors: the shared track and indicator paints above already draw the track's one inset
     edge and the indicator's Highlight fill. */
`;

export const ringStyles = css`
  :host {
    display: inline-block;
    color: var(--lr-color-brand);
    /* Palette slot: the color the active 'variant' contributes to the indicator, from the shared
       semantic grid's loud fill ('variants', imported alongside this sheet in the class file's
       static styles). It sits *inside* the two consumer-facing override names below, so an
       explicit --lr-progress-ring-indicator-color or the upstream --indicator-color alias still
       wins outright. The standalone brand default is what this rendered before variants. */
    --_lr-progress-ring-indicator-variant-color: var(--lr-color-brand);
    /* The diameter size ladder's private default. The unconditional value here IS the 'm' tier
       (2.5rem, unchanged from before the size property existed); the tiered rules below only
       override it for every other step. See the size property's own doc comment in
       progress-ring.class.ts. */
    --_lr-progress-ring-size: var(--lr-size-2-5rem);
  }
  /* [variant] is always present ('variant' reflects its 'brand' default on first render), but the
     bare :host default above still guards a not-yet-updated element. */
  :host([variant]) {
    --_lr-progress-ring-indicator-variant-color: var(--lr-color-fill-loud);
  }
  /* The neutral row's loud tier follows the brand in the default look (it is the primary-action
     colour), so a neutral indicator painted from it read as brand; neutral is the quiet text grey. */
  :host([variant='neutral']) {
    --_lr-progress-ring-indicator-variant-color: var(--lr-color-text-quiet);
  }
  /* The diameter size ladder. Both spellings of every non-'m' tier are matched, matching
     internal/sizes.styles.ts's own convention; 'm'/'medium' need no rule of their own since the
     unconditional --_lr-progress-ring-size above already IS that tier. The label font follows the resolved diameter below. */
  :host([size='2xs']) {
    --_lr-progress-ring-size: var(--lr-size-1-25rem);
  }
  :host([size='xs']) {
    --_lr-progress-ring-size: var(--lr-size-1-75rem);
  }
  :host([size='s']),
  :host([size='small']) {
    --_lr-progress-ring-size: var(--lr-size-2-25rem);
  }
  :host([size='l']),
  :host([size='large']) {
    --_lr-progress-ring-size: var(--lr-size-3rem);
  }
  :host([size='xl']) {
    --_lr-progress-ring-size: var(--lr-size-3-5rem);
  }
  /* Resolved on the parts that use it, not on :host, so a size token set through ::part() counts. */
  [part~="base"],
  [part="label"] {
    --_lr-progress-ring-diameter: var(
      --lr-progress-ring-size,
      var(--size, var(--_lr-progress-ring-size))
    );
  }
  [part~="base"] {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--_lr-progress-ring-diameter);
    block-size: var(--_lr-progress-ring-diameter);
  }
  svg {
    inline-size: 100%;
    block-size: 100%;
    transform: rotate(-90deg);
  }
  circle {
    --_lr-progress-ring-track-w: var(
      --lr-progress-ring-track-width,
      var(--track-width, var(--lr-theme-progress-ring-track-width, var(--lr-size-4px)))
    );
    fill: none;
    stroke-linecap: round;
  }
  [part="track"] {
    stroke: var(
      --lr-progress-ring-track-color,
      var(--track-color, var(--lr-color-brand-quiet))
    );
    stroke-width: var(--_lr-progress-ring-track-w);
  }
  [part="indicator"] {
    stroke: var(
      --lr-progress-ring-indicator-color,
      var(
        --indicator-color,
        var(
          --lr-progress-ring-indicator-variant-color,
          var(--_lr-progress-ring-indicator-variant-color)
        )
      )
    );
    stroke-width: var(
      --lr-progress-ring-indicator-width,
      var(--indicator-width, var(--_lr-progress-ring-track-w))
    );
    transition: var(
      --_lr-motion-animation,
      stroke-dashoffset
        var(
          --_lr-motion-transition,
          var(
            --lr-progress-ring-indicator-transition-duration,
            var(--indicator-transition-duration, var(--lr-transition-base))
          )
        )
    );
  }
  /* Without the animation the indicator is the whole ring, dimmed; the keyframes restore the arc. */
  :host([indeterminate]) [part="indicator"] {
    transform-box: fill-box;
    transform-origin: center;
    stroke-dasharray: none;
    opacity: 0.4;
    animation: var(--_lr-motion-animation, lr-progress-ring-spin
      var(--lr-progress-duration, var(--lr-transition-ambient)) infinite);
  }
  [part="label"] {
    position: absolute;
    inline-size: 68%;
    max-block-size: 35%;
    line-height: var(--lr-line-height-compact);
    overflow: hidden;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--lr-color-text);
    font-size: min(var(--lr-font-size-sm), calc(var(--_lr-progress-ring-diameter) / 4));
  }
  @keyframes lr-progress-ring-spin {
    from {
      opacity: 1;
      stroke-dasharray: 264;
      transform: rotate(0);
    }
    to {
      opacity: 1;
      stroke-dasharray: 264;
      transform: rotate(360deg);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part="indicator"] {
      animation: none !important;
    }
  }
  @media (forced-colors: active) {
    [part="track"] {
      forced-color-adjust: none;
      stroke: GrayText;
    }
    [part="indicator"] {
      forced-color-adjust: none;
      stroke: Highlight;
    }
  }
`;
