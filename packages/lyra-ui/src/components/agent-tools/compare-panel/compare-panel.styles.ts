import { activeFill, disabledControl, focusRing, focusRingInset } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { wideContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsInteractiveOutline, forcedColorsPart, forcedColorsSelectedOutline } from '../../../internal/forced-colors.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    max-inline-size: 100%;
    ${inlineSizeContainer}
    --_lr-compare-panel-max-height: var(--lr-size-24rem);
  }

  [part="base"] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    gap: var(--lr-space-m);
    color: var(--lr-color-text);
  }
  /* no-hover-state: programmatic focus-repair target */
  [part="base"]:focus-visible {
    ${focusRing}
  }

  [part="prompt"] {
    padding: var(--lr-space-s) var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface-raised);
  }

  [part="panes"] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-space-m);
    align-items: stretch;
  }

  [part="pane-a"],
  [part="pane-b"] {
    flex: 1 1 0;
    min-inline-size: 0;
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    padding: var(--lr-space-m);
    max-block-size: var(
      --lr-compare-panel-max-height,
      var(--_lr-compare-panel-max-height)
    );
    overflow-x: hidden;
    overflow-y: auto;
  }
  [part="pane-a"]:focus-visible,
  [part="pane-b"]:focus-visible {
    ${focusRingInset}
  }

  [part="pane-header"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-02em);
  }

  [part="vote-bar"] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
  }

  [part="vote-button"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font: inherit;
    font-size: var(--lr-font-size-sm);
    border-radius: var(--lr-radius-pill);
    padding: var(--lr-space-xs) var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  [part="vote-button"]:where(:not(:disabled)):hover {
    background: var(--lr-color-brand-quiet);
  }
  /* Pressed pushes the hovered tint a further --lr-color-mix-active toward --lr-color-mix-partner,
     which follows the text colour, so it is a deeper step than hover in both themes, not a repeat.
     */
  [part="vote-button"]:where(:not(:disabled)):active {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }
  /* After the two arms above and at their own (0,2,0), so source order hands the cast vote its
     selected fill under the pointer -- the generic brand-quiet hover tint reads as unselected.
     Wrapping [data-selected] in :where() dropped this to (0,1,0) and inverted that: both pointer
     arms won and the documented --lr-compare-panel-selected-bg vanished under the pointer.
     The held state is restored by the rule below, not by yielding here. */
  [part="vote-button"][data-selected] {
    background: var(
      --lr-compare-panel-selected-bg,
      var(--lr-color-brand-quiet)
    );
    border-color: var(
      --lr-compare-panel-selected-border-color,
      var(--lr-color-brand)
    );
    color: var(--lr-compare-panel-selected-color, var(--lr-color-brand));
    font-weight: var(
      --lr-compare-panel-selected-font-weight,
      var(--lr-font-weight-semibold)
    );
  }
  /* The selected button's own held state, at (0,3,0) so it out-ranks the [data-selected] rule above.
     Re-clicking an already-voted button re-emits the cancelable lr-vote, which a host commonly
     answers by advancing to the next pair, so the press must land visibly; losing the hover tint
     there is the deliberate half of the trade. Mixes from --lr-compare-panel-selected-bg so
     a retinted selection gets a deeper tier of itself, not the stock token. */
  [part="vote-button"][data-selected]:where(:not(:disabled)):active {
    background: ${activeFill('var( --lr-compare-panel-selected-bg, var(--lr-color-brand-quiet) )')};
  }
  [part="vote-button"]:disabled {
    ${disabledControl}
  }
  [part="vote-button"]:focus-visible {
    ${focusRing}
  }

  /* The second selector matches the held rule's (0,3,0), or the press would drop the system fill
     while keeping HighlightText. */
  ${forcedColorsPart('[part="vote-button"][data-selected]:where(:not(:disabled)), [part="vote-button"][data-selected]:where(:not(:disabled)):active')}
  ${forcedColorsInteractiveOutline('[part="vote-button"]:not(:disabled, [data-selected])')}
  ${forcedColorsSelectedOutline('[part="vote-button"][data-selected]:not(:disabled)')}
  @media (forced-colors: active) {
    [part="vote-button"]:disabled {
      background: Canvas;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
    [part="vote-button"][data-selected]:disabled {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }

  @container ${wideContainerQuery} {
    [part="panes"] {
      flex-direction: column;
    }
    [part="pane-a"],
    [part="pane-b"] {
      flex-basis: auto;
    }
  }
`;
