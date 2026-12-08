import { activeFill, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost, wrapGuard, plainFrameBase } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    padding: var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-container);
    /* The RESTING frame's own hook, matching the sibling lr-entity-card/lr-source-card cards this
       one renders alongside in a GraphRAG panel -- retinting that panel's cards must not stop at
       the two that happen to own a token. frame='plain' still wins below: it opts out of chrome
       entirely. */
    background: var(--lr-community-card-bg, var(--lr-color-surface));
    color: var(--lr-color-text);
    min-inline-size: 0;
    block-size: 100%;
    box-sizing: border-box;
  }
  /* Density escape -- same convention as sibling lr-entity-card's identical dense-size rule. Values
     sit behind inline var() fallbacks, not a :host declaration that every instance re-declares and
     so shadows any ancestor value; the fallbacks are the pre-existing values, so an unset card
     renders unchanged. MUST stay before frame='plain' below: both are :host([x]) [part='base'],
     equal specificity, so source order alone decides, and plain (no chrome at all) must win on a
     card that is both. */
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='base'] {
    padding: var(--lr-community-card-compact-padding, var(--lr-space-s));
    gap: var(--lr-community-card-compact-gap, var(--lr-space-xs));
  }
  /* Strips the card chrome for a card nested inside an already-bordered/backgrounded container --
     the same escape hatch as sibling lr-entity-card's identical frame='plain' rule. */
  :host([frame='plain']) [part='base'] {
    ${plainFrameBase}
  }
  [part='header'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
  }
  [part='title'] {
    flex: 1 1 auto;
    min-inline-size: 0;
  }
  [part='title'] button {
    display: block;
    box-sizing: border-box;
    ${wrapGuard}
    ${iconHitTarget}
    padding: 0;
    border: none;
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-m);
    font-weight: var(--lr-font-weight-semibold);
    text-align: start;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='title'] button:hover {
    text-decoration: underline;
  }
  /* The label already renders in --lr-color-text, which --lr-color-mix-partner tracks, so mixing
     the *text* would move nothing; the pressed signal is a wash mixed from the button's own
     transparent background instead. */
  [part='title'] button:active {
    text-decoration: underline;
    background: ${activeFill('transparent')};
  }
  [part='title'] button:focus-visible {
    ${focusRing}
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='title'] button {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='member-count'] {
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='actions'] {
    flex: 0 0 auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    max-inline-size: 100%;
  }
  [part='summary'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  [part='members'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
  }
  [part='member'],
  [part='overflow'] {
    box-sizing: border-box;
    ${iconHitTarget}
    max-inline-size: 100%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: var(--lr-radius-pill);
    background: transparent;
    padding: 0;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='member']:hover,
  [part='overflow']:hover {
    background: var(--lr-color-brand-quiet);
  }
  [part='member']:active,
  [part='overflow']:active {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }
  [part='member']:focus-visible,
  [part='overflow']:focus-visible {
    ${focusRing}
  }
  /* Forced colors replace the hover and press fills above with the system background, so a
     system-colour outline carries both states instead; a keyboard focus ring keeps precedence. */
  @media (forced-colors: active) {
    [part='member']:hover:not(:focus-visible),
    [part='overflow']:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
    }
    [part='member']:active:not(:focus-visible),
    [part='overflow']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid Highlight;
    }
  }
`;
