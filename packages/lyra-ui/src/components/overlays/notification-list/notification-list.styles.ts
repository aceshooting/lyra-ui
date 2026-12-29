import { css } from 'lit';
import { activeFill, focusRing, focusRingInset, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }

  [part='base'] {
    background: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    overflow-wrap: anywhere;
  }

  :is([part='header'], [part~='item']) {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    justify-content: space-between;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-s) var(--lr-space-m);
  }

  [part='label'] {
    align-self: center;
  }

  /* no-hover-state: the label takes focus only by script, when the focused row or action goes away. */
  [part='label']:focus-visible {
    ${focusRing}
  }

  :is([part='label'], [part='title']) {
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='list'] {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  [part~='item'] {
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  /* Without avatars the wrapper leaves no box, so summary and actions are laid out by the row. */
  .body {
    display: contents;
  }

  [data-avatars] > [part~='item'] {
    flex-wrap: nowrap;
    gap: var(--lr-space-s);
  }

  [data-avatars] .body {
    flex: 1 1 0;
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    justify-content: space-between;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='avatar'] {
    flex: 0 0 auto;
    inline-size: var(--lr-avatar-size, var(--lr-size-2rem));
  }

  .summary {
    flex: 1 1 var(--lr-size-16rem);
    display: grid;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }

  :is(.subject, .actions, [part='metadata']) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  :is([part='excerpt'], [part='metadata'], [part='empty'], .limit, [part='limit']) {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }

  :is([part='excerpt'], [part='metadata']) {
    color: var(--_lr-notification-secondary-color, var(--lr-color-text-quiet));
  }

  [part='excerpt'] {
    margin: 0;
  }

  [part='empty'] {
    padding: var(--lr-space-s) var(--lr-space-m);
  }

  [part='load-error'] { padding: var(--lr-space-s) var(--lr-space-m); }

  .limit, [part='limit'] {
    margin: 0;
    padding: var(--lr-space-s) var(--lr-space-m);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  .more {
    padding: 0 var(--lr-space-m) var(--lr-space-s);
  }

  :host([row-activation]) [part~='item'] {
    position: relative;
    isolation: isolate;
    min-block-size: var(--lr-icon-button-size);
    ${interactiveTransition}
  }

  :host([row-activation]) [part~='item']:last-child,
  [part~='item']:last-child [part='item-action']::after {
    border-end-start-radius: var(--lr-radius);
    border-end-end-radius: var(--lr-radius);
  }

  /* no-transition-needed: the row paints the hover and press fill, and carries the transition. */
  [part='item-action'] {
    min-inline-size: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    text-decoration: none;
    cursor: pointer;
  }

  /* The overlay is the row's click target; the read action, a later sibling on the same layer, sits above it. */
  [part='item-action']::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-content);
  }

  :host([row-activation]) .actions {
    position: relative;
    z-index: var(--lr-layer-content);
  }

  :host([row-activation]) :is([data-read-one], [data-read-all])::part(base) {
    min-block-size: var(--lr-icon-button-size);
  }

  [part~='item']:has([part='item-action']:hover) {
    background: ${hoverFill('var(--lr-color-surface)')};
    --_lr-notification-secondary-color: var(--lr-color-text);
  }

  [part~='item']:has([part='item-action']:active) {
    background: ${activeFill('var(--lr-color-surface)')};
    --_lr-notification-secondary-color: var(--lr-color-text);
  }

  [part='item-action']:focus-visible {
    outline: none;
  }

  [part='item-action']:focus-visible::after {
    ${focusRingInset}
  }

  @media (forced-colors: active) {
    [part~='item']:has([part='item-action']:is(:hover, :active):not(:focus-visible)) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
