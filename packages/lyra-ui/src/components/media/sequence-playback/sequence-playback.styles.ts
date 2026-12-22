import { activeFill, disabledControl, focusRingShorthand, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-s);
    /* Derived from --lr-icon-button-size (0.35 * 2.5rem = 0.875rem, the prior bare literal) so the
       play/pause SVG icon tracks the button's own token instead of drifting from it -- icons
       render at width/height: 1em, so this font-size sets their pixel size. */
    --_lr-sequence-playback-icon-size: calc(var(--lr-icon-button-size) * 0.35);
  }
  [part="base"] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-s);
  }
  [part="base"]:where(.with-value, .with-transport, .with-time, .with-rate) {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  :host([full-width]) {
    display: flex;
  }
  :host([full-width]) [part="base"],
  :host([full-width]) [part="slider"] {
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  :where(.with-value, .with-transport, .with-time, .with-rate) [part="slider"] {
    margin: 0;
    inline-size: 100%;
    min-inline-size: 0;
    box-sizing: border-box;
  }
  [part="value"] {
    grid-column: 2;
    min-inline-size: var(--lr-sequence-playback-value-min-width, 0);
    overflow-wrap: anywhere;
    unicode-bidi: plaintext;
    font-family: var(--lr-sequence-playback-value-font-family, inherit);
    font-size: var(--lr-sequence-playback-value-font-size, var(--lr-font-size-sm));
    font-weight: var(--lr-sequence-playback-value-font-weight, inherit);
    font-variant-numeric: tabular-nums;
    text-align: var(--lr-sequence-playback-value-text-align, inherit);
    color: var(--lr-color-text);
  }
  .meta {
    grid-column: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  [part="time"] {
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
    color: var(--lr-color-text);
    /* Clock digits read left to right in every direction, matching native media controls. */
    direction: ltr;
    unicode-bidi: isolate;
  }
  .rate-wrapper {
    position: relative;
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="rate"] {
    min-inline-size: min(100%, var(--lr-icon-button-size));
    min-block-size: var(--lr-icon-button-size);
    max-inline-size: 100%;
    box-sizing: border-box;
    appearance: none;
    padding-inline: var(--lr-space-s) var(--lr-space-l);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="rate"] option {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }
  [part="rate"]:hover {
    background: var(--lr-sequence-playback-rate-hover-bg, var(--lr-color-brand-quiet));
  }
  [part="rate"]:active {
    background: var(
      --lr-sequence-playback-rate-active-bg,
      ${activeFill('var(--lr-sequence-playback-rate-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }
  [part="rate"]:focus-visible {
    ${focusRingShorthand}
  }
  .rate-chevron {
    position: absolute;
    inset-inline-end: var(--lr-space-xs);
    display: inline-flex;
    color: var(--lr-color-text-quiet);
    line-height: var(--lr-line-height-none);
    pointer-events: none;
  }
  .rate-chevron svg {
    transform: rotate(90deg);
  }
  @media (forced-colors: active) {
    [part="rate"]:where(:not(:focus-visible)):hover {
      outline: var(--lr-border-width-thin) solid Highlight;
    }
    [part="rate"]:where(:not(:focus-visible)):active {
      outline: var(--lr-border-width-medium) double Highlight;
    }
  }
  [part="transport"] {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs);
  }
  :where([part~="first-button"], [part~="previous-button"]) .icon,
  :host(:dir(rtl)) :where([part~="last-button"], [part~="next-button"]) .icon {
    transform: scaleX(-1);
  }
  :host(:dir(rtl)) :where([part~="first-button"], [part~="previous-button"]) .icon {
    transform: none;
  }
  [part="play-button"], [part~="transport-button"] {
    /* Already exactly the shared floor (2.5rem/40px) through inline-size/block-size for this
       circular button's shape -- min-inline-size/min-block-size are added alongside at the same
       value, not swapped in, so the floor is explicit and resolves through the shared token like
       every other icon-button, without disturbing the fixed circle. */
    inline-size: var(--lr-icon-button-size);
    block-size: var(--lr-icon-button-size);
    ${iconHitTarget}
    border-radius: 50%;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    cursor: pointer;
    display: inline-flex;
    font-size: var(
      --lr-sequence-playback-icon-size,
      var(--_lr-sequence-playback-icon-size)
    );
    ${interactiveTransition}
    ${iconCentring}
  }
  .icon {
    display: flex;
  }
  [part="play-button"]:hover:where(:not(:disabled)), [part~="transport-button"]:hover:where([aria-disabled="false"]) {
    border-color: var(--lr-sequence-playback-play-button-hover-border-color, var(--lr-color-brand));
  }
  [part="play-button"]:active:where(:not(:disabled)), [part~="transport-button"]:active:where([aria-disabled="false"]) {
    border-color: var(
      --lr-sequence-playback-play-button-active-border-color,
      var(--lr-color-brand)
    );
    background: var(
      --lr-sequence-playback-play-button-active-bg,
      ${activeFill('var(--lr-color-surface)')}
    );
  }
  [part="play-button"]:disabled, [part~="transport-button"]:where([aria-disabled="true"]) {
    ${disabledControl}
  }
  [part="play-button"]:focus-visible, [part~="transport-button"]:focus-visible {
    ${focusRingShorthand}
  }
  /* Forced colors flatten the border tint and pressed fill above into the system palette, so an
     enabled button's hover and press get a system-colour outline instead. */
  @media (forced-colors: active) {
    [part="play-button"]:where(:not(:disabled):not(:focus-visible)):is(:hover, :active),
    [part~="transport-button"]:where([aria-disabled="false"]:not(:focus-visible)):is(:hover, :active) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: var(--lr-border-width-thin);
    }
  }
  [part="slider"] {
    accent-color: var(--lr-color-brand);
    cursor: pointer;
  }
  /* :where() zeroes the wrapped selectors' contribution, leaving :hover at (0,1,0) -- the same
     weight as the :active rule below. Unwrapped this rule sits at (0,3,0) and out-ranks that
     source-later pressed rule, so the slider would show no press. */
  /* A native range input's visible ink is drawn by the UA from accent-color, not background, so
     the interaction states move accent-color. filter: brightness() bought the same visual by
     multiplying every channel of the subtree: it did nothing to a pure white or pure black accent,
     and it dimmed/lit the input's own focus ring along with the track. */
  :where([part="slider"]):hover:where(:not(:disabled)) {
    accent-color: ${hoverFill('var(--lr-color-brand)')};
  }
  :where([part="slider"]):active:where(:not(:disabled)) {
    accent-color: ${activeFill('var(--lr-color-brand)')};
  }
  [part="slider"]:disabled {
    ${disabledControl}
  }
  [part="slider"]:focus-visible {
    ${focusRingShorthand}
  }
`;
