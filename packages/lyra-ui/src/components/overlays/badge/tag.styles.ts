import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeWash, disabledControl, focusRing, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';

/**
 * The removable-tag surface layered on top of the shared badge stylesheet. Kept in its own module
 * rather than in badge.styles.ts so `<lr-badge>` never carries rules for a control it does not
 * render.
 */
export const styles = css`
  :host {
    /* Matched to the pill's own corner so retuning one retunes both -- mirrors <lr-chip>'s
       identical --lr-chip-radius reuse on its remove button. */
    --_lr-tag-remove-hover-background: color-mix(in srgb, currentColor 16%, transparent);
  }

  /* Both remove spellings reflect only their own attribute, so either one raises the surface to the
     remove button's hit target. */
  :host([with-remove]) [part~='base'],
  :host([removable]) [part~='base'] {
    min-block-size: max(var(--lr-badge-min-height, var(--_lr-badge-min-height)), var(--lr-icon-button-size));
  }

  /* Shoelace's variant="text" is a surface treatment rather than a semantic palette. The public
     token remains verbatim while the badge base derives neutral as its private tone. */
  :host([variant='text']),
  :host([variant='text']) [part~='base'] {
    --_lr-badge-fill: transparent;
    --_lr-badge-stroke: transparent;
    --_lr-badge-text: var(--lr-badge-ink, var(--_lr-badge-ink));
  }
  /* No fill to stand on, also with appearance="accent". */
  :host([variant='text']) [part='dot'] {
    --_lr-badge-dot-color: var(--lr-badge-ink, var(--_lr-badge-dot-ink));
  }

  /* The full hit target participates in layout so compact tags cannot overlap an adjacent target. */
  [part~='remove-button'] {
    flex: 0 0 auto;
    display: inline-flex;
    ${iconHitTarget}
    margin: 0;
    padding: 0;
    border: none;
    border-radius: var(--lr-tag-remove-radius, var(--lr-badge-radius, var(--_lr-badge-radius)));
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: var(--lr-size-0-75em);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }
  [part~='remove-button']:not(:disabled):hover {
    background: var(--lr-tag-remove-hover-bg, var(--_lr-tag-remove-hover-background));
  }
  /* Pressed deepens the hover's own scrim: currentColor mixed in again at the shared
     --lr-color-mix-active share, roughly doubling the hover tint. Toward currentColor rather than
     --lr-color-mix-partner because this button sits INSIDE the badge, whose variant may have
     painted a loud fill beneath it, and currentColor is then the pill's own ink -- guaranteed to
     contrast with that fill. --lr-color-mix-partner follows the PAGE text, which on a
     solid-appearance badge (light ink on a loud fill) points the opposite way: hovering would
     lighten while pressing darkened. Layering on the hover custom property also gives a retinted
     hover a matching press. */
  [part~='remove-button']:not(:disabled):active {
    background: ${activeWash('currentColor', 'var(--lr-tag-remove-hover-bg, var(--_lr-tag-remove-hover-background))')};
  }
  [part~='remove-button']:focus-visible {
    ${focusRing}
  }
  [part~='remove-button']:disabled {
    ${disabledControl}
  }
  [part~='remove-button'] svg {
    display: block;
  }

  ${forcedColorsInteractiveOutline("[part~='remove-button']:not(:disabled)")}
`;
