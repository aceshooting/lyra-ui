import { css } from 'lit';
import { focusRing } from '../../../internal/interactive-control.styles.js';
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

  :is([part='excerpt'], [part='metadata'], [part='empty']) {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }

  [part='excerpt'] {
    margin: 0;
  }

  [part='empty'] {
    padding: var(--lr-space-s) var(--lr-space-m);
  }
`;
