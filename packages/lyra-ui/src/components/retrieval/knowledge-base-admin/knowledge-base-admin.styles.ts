import { activeFill, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost, wrapGuard } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  [part='input-limit'] {
    margin: 0;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
  }

  :host {
    ${blockHost}
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
  }

  [part='heading'] {
    ${wrapGuard}
    margin: 0;
    font-size: var(--lr-font-size-lg);
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='tabs'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  [part='tab'] {
    box-sizing: border-box;
    ${iconHitTarget}
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: none;
    border-block-end: var(--lr-border-width-medium) solid transparent;
    background: transparent;
    color: var(--lr-color-text-quiet);
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }

  /* Reserves the selected weight's width so switching tabs never shifts the neighbours. */
  [part='tab']::after {
    content: attr(data-label);
    content: attr(data-label) / '';
    block-size: 0;
    overflow: hidden;
    visibility: hidden;
    font-weight: var(--lr-font-weight-semibold);
  }

  /* Pointer feedback is a fill wash on every tab. Only an unselected tab also moves its label to
     the full text colour: the :where() arm keeps the selected tab on its own scoped colour, so a
     consumer's selected tint survives hover and press. */
  [part='tab']:hover {
    background: ${hoverFill('transparent')};
  }

  [part='tab']:active {
    background: ${activeFill('transparent')};
  }

  [part='tab']:is(:hover, :active):where(:not([aria-selected='true'])) {
    color: var(--lr-color-text);
  }

  [part='tab']:focus-visible {
    ${focusRing}
  }

  /* Colors route through scoped cssprops so a consumer can retint just the selected tab without
     hijacking the shared --lr-color-brand and --lr-color-text tokens used everywhere else. */
  [part='tab']:where([aria-selected='true']) {
    border-block-end-color: var(--lr-knowledge-base-admin-tab-selected-border-color, var(--lr-color-brand));
    color: var(--lr-knowledge-base-admin-tab-selected-color, var(--lr-color-text));
    font-weight: var(--lr-font-weight-semibold);
  }

  /* Forced colours turn the transparent resting underline into a visible system-colour line on
     every tab, so the resting edge takes the page colour and only the selected tab keeps a
     Highlight underline. Pointer feedback becomes a system outline the focus ring still outranks. */
  @media (forced-colors: active) {
    [part='tab'] {
      border-block-end-color: Canvas;
    }
    [part='tab']:where([aria-selected='true']) {
      border-block-end-color: Highlight;
    }
    [part='tab']:is(:hover, :active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }

  [part='panel'] {
    min-inline-size: 0;
  }
`;
