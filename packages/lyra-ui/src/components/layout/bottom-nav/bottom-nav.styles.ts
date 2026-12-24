import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  :host(:not([inline])) {
    position: fixed;
    inset-inline: 0;
    inset-block-end: 0;
    z-index: var(--lr-bottom-nav-z-index, var(--lr-layer-sticky));
  }
  [part='base'] {
    /* One equal track per item, whatever its label length; an item hidden by CSS takes no track. */
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    padding-block: var(--lr-space-2xs) calc(var(--lr-space-2xs) + var(--lr-safe-area-bottom));
    padding-inline: var(--lr-safe-area-inline-start) var(--lr-safe-area-inline-end);
    border-block-start: var(--lr-border-width-thin) solid
      var(--lr-bottom-nav-border-color, var(--lr-color-border-subtle));
    background: var(--lr-bottom-nav-bg, var(--lr-color-surface));
  }
  @media print {
    :host {
      display: none;
    }
  }
`;
