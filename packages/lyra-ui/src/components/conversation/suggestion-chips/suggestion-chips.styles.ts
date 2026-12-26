import { activeFill, focusRing, focusRingInset, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    max-inline-size: 100%;
  }
  [part='base'] {
    max-inline-size: 100%;
  }
  /* Line packing is consumer-tunable because it is otherwise unreachable: centering the chips under
     centered empty-state text needs the wrapped final line centered too, and ::part(base) can only
     center the row while it fits on one line. */
  .row {
    display: flex;
    justify-content: var(--lr-suggestion-chips-justify, flex-start);
    gap: var(--lr-suggestion-chips-gap, var(--lr-space-xs));
  }
  :host([wrap]) .row {
    flex-wrap: wrap;
  }
  [part~='chip'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    flex: 0 0 auto;
    max-inline-size: var(--lr-suggestion-chips-chip-max-inline-size, var(--lr-size-16rem));
    padding-inline: var(--lr-suggestion-chips-chip-padding-inline, var(--lr-space-m));
    padding-block: var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-suggestion-chips-chip-border-color, var(--lr-color-border));
    border-radius: var(--lr-suggestion-chips-chip-radius, var(--lr-radius-pill));
    background: var(--lr-suggestion-chips-chip-bg, var(--lr-color-surface));
    color: var(--lr-suggestion-chips-chip-color, var(--lr-color-text));
    font: inherit;
    text-align: start;
    cursor: pointer;
    min-block-size: var(--lr-size-2-5rem);
    ${interactiveTransition}
  }
  @media (hover: none), (pointer: coarse) {
    [part~='chip'] {
      min-inline-size: var(--_lr-touch-target-min);
      min-block-size: var(--_lr-touch-target-min);
    }
  }
  .content {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }
  [part='chip-icon'] {
    flex: none;
    line-height: var(--lr-line-height-compact);
  }
  /* A slotted inline SVG without its own width has no usable intrinsic size inside the
     shrink-to-fit chip, so it is sized to the text like the built-in lr-icon. */
  [part='chip-icon'] ::slotted(svg:not([width])) {
    inline-size: var(--lr-size-1em);
    block-size: var(--lr-size-1em);
    vertical-align: middle;
  }
  /* A wrapping row has a definite inline size to wrap within, so a chip never grows past it
     whatever the consumer cap: a full-question starter prompt wraps inside a narrow chat column
     instead of overflowing it. The scrolling row keeps the plain cap -- it scrolls instead. */
  :host([wrap]) [part~='chip'] {
    max-inline-size: min(var(--lr-suggestion-chips-chip-max-inline-size, var(--lr-size-16rem)), 100%);
  }
  [part~='chip']:where(:not(:disabled)):hover {
    background: var(--lr-suggestion-chips-hover-bg, var(--lr-color-brand-quiet));
    border-color: var(--lr-suggestion-chips-hover-border-color, var(--lr-color-brand));
    color: var(--lr-suggestion-chips-hover-color, var(--lr-suggestion-chips-chip-color, var(--lr-color-text)));
  }
  /* Mixes the SAME --lr-suggestion-chips-hover-bg the rule above uses, so a consumer retinting the
     hover fill gets a matching pressed step without a second custom property to keep in sync. */
  [part~='chip']:where(:not(:disabled)):active {
    background: ${activeFill('var(--lr-suggestion-chips-hover-bg, var(--lr-color-brand-quiet))')};
    border-color: var(--lr-suggestion-chips-hover-border-color, var(--lr-color-brand));
    color: var(--lr-suggestion-chips-hover-color, var(--lr-suggestion-chips-chip-color, var(--lr-color-text)));
  }
  /* A disabled suggestion keeps its own label/detail text (still the datum it always was) but
     loses the pointer cursor and every hover/press affordance that promises activation -- the
     hover/active rules above are gated on :not(:disabled) rather than overridden here, because CSS
     :hover still matches a natively disabled button. */
  [part~='chip']:disabled {
    cursor: not-allowed;
    opacity: var(--lr-suggestion-chips-disabled-opacity, var(--lr-opacity-disabled));
  }
  [part~='chip']:focus-visible {
    ${focusRing}
  }
  :host(:not([wrap])) [part~='chip']:focus-visible {
    ${focusRingInset}
  }
  [part='chip-label'] {
    display: -webkit-box;
    -webkit-line-clamp: var(--lr-suggestion-chips-label-lines, 1);
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    inline-size: 100%;
  }
  /* Starter prompts are often full questions; a wrapping row has room to show several lines. */
  :host([wrap]) [part='chip-label'] {
    -webkit-line-clamp: var(--lr-suggestion-chips-label-lines, 3);
  }
  [part='chip-detail'] {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    overflow-wrap: anywhere;
    inline-size: 100%;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }
  @media (forced-colors: active) {
    [part~='chip']:where(:not(:disabled)):hover {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    [part~='chip']:where(:not(:disabled)):active {
      forced-color-adjust: none;
      background: Highlight;
      border-color: HighlightText;
      color: HighlightText;
    }
    [part~='chip']:where(:not(:disabled)):is(:hover, :active) [part='chip-detail'] {
      color: inherit;
    }
    [part~='chip']:disabled {
      border-color: GrayText;
      color: GrayText;
    }
    [part~='chip']:disabled [part='chip-detail'] {
      color: GrayText;
    }
  }
`;
