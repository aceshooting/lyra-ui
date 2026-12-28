import { css } from 'lit';
import { focusRing, focusRingOffset, focusRingShorthand, iconHitTarget } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: inline-block;
    max-inline-size: 100%;
  }
  :host([data-empty]) {
    display: none;
  }
  [part="trigger"] {
    position: relative;
    display: block;
    ${iconHitTarget}
    color: inherit;
    text-decoration: none;
    cursor: pointer;
    border-radius: var(--lr-radius);
    transition: var(--lr-transition-interactive);
  }
  [part="trigger"]:hover {
    filter: brightness(1.08);
  }
  [part="trigger"]:active {
    filter: brightness(0.94);
  }
  [part="trigger"]:focus-visible {
    ${focusRingShorthand}
  }
  :host([data-active]) [part="trigger"] {
    ${focusRing}
  }
  ::slotted(img),
  [part="thumbnail-image"] {
    display: block;
    max-inline-size: 100%;
    block-size: auto;
  }
  slot[name="caption"] {
    display: none;
  }
  [part="play-button"] {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }
  [part="play-glyph"] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--lr-icon-button-size);
    block-size: var(--lr-icon-button-size);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-lightbox-control-bg, var(--controls-background, var(--lr-color-neutral)));
    color: var(--lr-lightbox-control-color, var(--controls-color, var(--lr-color-on-neutral)));
  }
  /* Forced colors drop the brightness filter and the pill fill, so hover gets an outline, the
     current item a Highlight ring and the play pill an edge of its own. */
  @media (forced-colors: active) {
    :where([part="trigger"]):hover {
      outline: var(--lr-border-width-thin) dashed Highlight;
      ${focusRingOffset}
    }
    :where([part="trigger"]):active:where(:not(:focus-visible)) {
      outline: var(--lr-border-width-medium) double Highlight;
      ${focusRingOffset}
    }
    :host([data-active]) [part="trigger"] {
      outline-color: Highlight;
    }
    [part="play-glyph"] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
`;
