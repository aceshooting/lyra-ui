import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    /* The owning slot supplies the size and scroll behavior in fill mode. Start fresh for nested panel hosts. */
    --_lr-tab-panel-block-size: initial;
    --_lr-tab-panel-overflow: initial;
  }
  :host([fill]) {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-block-size: 0;
  }
  :host(:not([active])) {
    display: none;
  }
  [part~='base'] {
    padding: var(--padding, 0);
    block-size: var(--_lr-tab-panel-block-size, auto);
    overflow: var(--lr-tab-panel-overflow, var(--_lr-tab-panel-overflow, visible));
    box-sizing: border-box;
  }
  :host([fill]) [part~='base'] {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    block-size: 100%;
    min-block-size: 0;
  }
`;
