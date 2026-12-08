import { iconAction, iconActionHover, iconActionActive } from '../../../internal/icon-action.styles.js';
import { iconHitTarget, focusRing } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { blockHost, wrapGuard } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
  }
  [part='source-status'] {
    margin: 0;
    overflow-wrap: anywhere;
    color: var(--lr-color-text-quiet);
  }
  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-s);
  }
  [part='heading'] {
    ${wrapGuard}
    margin: 0;
    font-size: var(--lr-font-size-lg);
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text);
  }
  [part='create-button'] {
    flex: 0 0 auto;
  }
  [part='summary'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
  }
  [part='summary-stat'] {
    flex: 1 1 var(--lr-size-8rem);
    min-inline-size: 0;
  }
  [part='table'] {
    inline-size: 100%;
    font: inherit;
  }
  [part='table']::part(name-cell),
  [part='table']::part(sync-cell),
  [part='table']::part(health-cell) {
    display: flex;
    flex-direction: column;
    gap: var(--lr-size-0-125rem);
  }
  [part='table']::part(source-name) {
    ${wrapGuard}
    font-weight: var(--lr-font-weight-medium);
    color: var(--lr-color-text);
  }
  [part='table']::part(source-type),
  [part='table']::part(sync-timestamp),
  [part='table']::part(document-count) {
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  [part='table']::part(sync-error) {
    ${wrapGuard}
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-danger);
  }
  [part='table']::part(sync-badge),
  [part='table']::part(health-badge) {
    align-self: flex-start;
  }
  [part='table']::part(actions-menu) {
    display: flex;
    justify-content: flex-end;
    font: inherit;
  }
  [part='table']::part(actions-trigger) {
    ${iconHitTarget}
    ${iconAction}
    --_lr-icon-button-color-default: var(--lr-color-text-quiet);
    --_lr-icon-button-color-hover-default: var(--lr-color-text);
    --_lr-icon-button-color-active-default: var(--lr-color-text);
    ${iconCentring}
  }
  [part='table']::part(actions-trigger):hover {
    ${iconActionHover}
  }
  [part='table']::part(actions-trigger):active {
    ${iconActionActive}
  }
  [part='table']::part(actions-trigger):focus-visible {
    ${focusRing}
  }
`;
