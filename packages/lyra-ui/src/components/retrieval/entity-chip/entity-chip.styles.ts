import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { anchoredPreviewPanel } from '../../../internal/overlay-surface.styles.js';

export const styles = css`
  :host {
    display: inline;
    line-height: var(--lr-line-height-normal);
  }
  .wrapper {
    display: inline;
  }
  [part='base'] {
    display: inline-flex;
    align-items: center;
    /* Both axes: a short entity label is narrower than the min-inline-size hit-area floor below,
       and the default justify-content (normal => flex-start) left it hugging the leading edge of
       an otherwise symmetric pill. A no-op once the label fills the floor. */
    justify-content: center;
    ${iconHitTarget}
    max-inline-size: 100%;
    /* The target keeps its full size but contributes only one line to the surrounding prose. */
    margin-block: min(0px, calc((1lh - var(--lr-icon-button-size)) / 2));
    padding: 0 var(--lr-size-6px);
    --_lr-entity-chip-bg: var(--lr-entity-chip-bg, var(--lr-color-brand-quiet));
    --_lr-entity-chip-color: var(--lr-entity-chip-color, var(--lr-color-brand));
    --_lr-entity-chip-hover-bg: color-mix(in srgb, var(--_lr-entity-chip-color) 16%, var(--_lr-entity-chip-bg));
    border: var(--lr-border-width-thin) solid var(--lr-entity-chip-border, transparent);
    border-radius: var(--lr-radius-pill);
    background: var(--_lr-entity-chip-bg);
    color: var(--_lr-entity-chip-color);
    font: inherit;
    font-size: var(--lr-size-0-875em);
    font-weight: var(--lr-font-weight-medium);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    ${interactiveTransition}
  }
  /* A chip with no entity-id renders its button disabled -- the component's own nothing-to-select
     state, reachable by any consumer since entity-id is public. Untreated it was pixel-identical
     to a working chip: full opacity, hand cursor, full hover/press feedback for a control that
     cannot emit. :disabled not [disabled], because only the pseudo-class tracks a
     <fieldset disabled> cascade; every interactive rule below excludes it likewise. Matches
     lr-chip and lr-button. */
  [part='base']:disabled {
    ${disabledControl}
  }
  [part='base']:not(:disabled):hover {
    background: var(--_lr-entity-chip-hover-bg);
  }
  /* Pressed pushes the hovered fill one step further toward --lr-color-mix-partner, not a larger
     dose of the chip's own accent: that accent is already at 16%, and stepping it to
     --lr-color-mix-active (22%) is a six-point move nobody can see. Mixing toward the partner
     moves the fill whatever per-entity accent the chip was given. */
  [part='base']:not(:disabled):active {
    background: ${activeFill('var(--_lr-entity-chip-hover-bg)')};
  }
  [part='base']:focus-visible {
    ${focusRing}
  }
  /* A long unbroken name wraps inside the pill instead of overflowing a narrow prose column. */
  [part='label'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='popover'] {
    ${anchoredPreviewPanel}
  }
  /* Forced colors keep a transparent resting border invisible and replace the hover and press
     fills, so the pill gets a system-colour edge and its pointer states an edge and underline. */
  @media (forced-colors: active) {
    [part='base'] {
      border-color: CanvasText;
    }
    [part='base']:disabled {
      opacity: 1;
      border-color: GrayText;
      color: GrayText;
    }
    [part='base']:not(:disabled):hover {
      border-color: Highlight;
      text-decoration: underline;
    }
    [part='base']:not(:disabled):active {
      border-color: Highlight;
    }
    /* Pressing a focused chip keeps its focus ring, which this thinner outline would replace. */
    [part='base']:not(:disabled):not(:focus-visible):active {
      outline: var(--lr-border-width-thin) solid Highlight;
    }
  }
`;
