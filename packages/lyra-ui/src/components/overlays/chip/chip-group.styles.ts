import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
  }
  [part='base'] {
    display: flex;
    flex-wrap: var(--lr-chip-group-wrap, var(--_lr-chip-group-wrap, wrap));
    align-items: center;
    /* Falls back straight to the design token, not a private intermediate -- this file declares
       no other :host-level privates, so there is nothing else for a private custom property to
       stay consistent with (see --lr-chip-group-overflow-expanded-color below for the same
       shape). Unset, this renders byte-identical to the previously-hardcoded value. */
    gap: var(--lr-chip-group-gap, var(--lr-space-xs));
  }
  :host([wrap='nowrap']) [part='base'] {
    --_lr-chip-group-wrap: nowrap;
  }
  /* The overflow collapse writes a COMPONENT-OWNED 'hidden' on slotted children
     (setManagedHidden()), so the UA's normal-weight '[hidden] { display: none }' is not enough:
     CSS Cascade 5 ranks an outer-tree author rule above this shadow rule at equal weight, so a
     consumer's own 'lr-chip-group > * { display: inline-flex }' would re-reveal exactly the
     children the '+N' pill is standing in for. An lr-* child is already covered by its own
     :host([hidden]) reset, but this slot documents any content. 'until-found' is carved out so a
     find-in-page reveal still works, matching every other ::slotted([hidden]) override here. */
  ::slotted([hidden]:not([hidden='until-found' i])) {
    display: none !important;
  }
  /* Local pill styling rather than a real <lr-chip> in the shadow DOM: keeps the group
     self-contained instead of depending on chip.class.ts's internal shape, the way this family's
     overlay-shaped components duplicate rather than nest one another. */
  [part='overflow-indicator'] {
    display: inline-flex;
    align-items: center;
    box-sizing: border-box;
    ${iconHitTarget}
    justify-content: center;
    padding: var(--lr-size-0-25rem) var(--lr-space-s);
    border: var(--lr-border-width-thin) dashed var(--lr-chip-group-overflow-border-color, var(--lr-color-border));
    border-radius: var(--lr-radius-pill);
    --_lr-chip-group-overflow-fill: var(--lr-chip-group-overflow-bg, var(--lr-color-surface));
    background: var(--_lr-chip-group-overflow-fill);
    color: var(--lr-chip-group-overflow-color, var(--lr-color-text-quiet));
    font: inherit;
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
    line-height: var(--lr-line-height-snug);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    ${interactiveTransition}
  }
  /* Dashed border marks a structural more affordance, distinct at a glance from the
     solid-bordered real chips beside it. */
  [part='overflow-indicator']:hover {
    border-color: var(--lr-chip-group-overflow-hover-border-color, var(--lr-color-brand));
    color: var(--lr-chip-group-overflow-hover-color, var(--lr-color-text));
    background: var(--lr-chip-group-overflow-hover-bg, var(--_lr-chip-group-overflow-fill));
  }
  /* Pressed adds the fill hover leaves alone, a step further in rather than a restatement. The
     surface mixes toward --lr-color-mix-partner, which follows the text colour, so the tint
     darkens on light themes and lightens on dark. Border and text are restated, not inherited,
     because keyboard activation (Space/Enter on the focused indicator) raises :active with no
     :hover. */
  [part='overflow-indicator']:active {
    border-color: var(--lr-chip-group-overflow-hover-border-color, var(--lr-color-brand));
    color: var(--lr-chip-group-overflow-hover-color, var(--lr-color-text));
    background: var(--lr-chip-group-overflow-active-bg, ${activeFill('var(--lr-chip-group-overflow-hover-bg, var(--_lr-chip-group-overflow-fill))')});
  }
  [part='overflow-indicator']:focus-visible {
    ${focusRing}
  }
  /* The :where() zeroes the [aria-expanded='true'] qualifier, holding this at (0,1,0) -- below
     the (0,2,0) :hover and :active rules above, so pointer feedback still reads while the picker
     is open. Colour and border style route through scoped cssprops, as lr-widget's
     [aria-pressed='true'] does, so a consumer can retint or reshape the expanded state alone. */
  [part='overflow-indicator']:where([aria-expanded='true']) {
    border-style: var(--lr-chip-group-overflow-expanded-border-style, solid);
    color: var(--lr-chip-group-overflow-expanded-color, var(--lr-color-text));
  }

  @media (prefers-reduced-motion: reduce) {
    [part='overflow-indicator'] {
      transition: none !important;
    }
  }
  ${forcedColorsInteractiveOutline("[part='overflow-indicator']")}
`;
