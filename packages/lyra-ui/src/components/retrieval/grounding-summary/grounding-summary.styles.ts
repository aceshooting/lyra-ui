import { css } from 'lit';
import { blockHost, wrapGuard, limitNote } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    box-sizing: border-box;
    inline-size: 100%;
  }
  [part="base"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
  }
  [part="stats"] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-m);
  }
  [part="stats"] > lr-stat {
    flex: 1 1 var(--lr-size-10rem);
    min-inline-size: 0;
  }
  [part="warnings"] {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: baseline;
    row-gap: var(--lr-space-xs);
    padding: var(--lr-space-s) var(--lr-space-m);
    border-inline-start: var(--lr-border-width-thick) solid
      var(--lr-color-warning);
    border-radius: var(--lr-radius);
    background: var(--lr-color-warning-quiet);
  }
  [part="warnings-heading"] {
    ${wrapGuard}
    margin: 0;
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text);
  }
  [part="warnings-count"] {
    margin-inline-start: var(--lr-space-xs);
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-medium);
  }
  [part="warnings-list"],
  [part="warnings-limit"] {
    grid-column: 1 / -1;
  }
  [part="warnings-list"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    margin: 0;
    padding-inline-start: var(--lr-space-l);
  }
  [part="warning"] {
    ${wrapGuard}
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text);
  }
  [part="evidence"] {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: baseline;
    row-gap: var(--lr-space-s);
  }
  [part="evidence-heading"] {
    ${wrapGuard}
    margin: 0;
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    text-transform: uppercase;
    letter-spacing: var(--lr-size-0-04em);
    color: var(--lr-color-text-quiet);
  }
  [part="evidence-count"] {
    margin-inline-start: var(--lr-space-xs);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  [part="evidence-list"],
  [part="limit"] {
    grid-column: 1 / -1;
  }
  [part="evidence-list"] {
    display: block;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  [part="evidence-item"] {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    padding-block: var(--lr-space-xs);
  }
  [part="evidence-item"] + [part="evidence-item"] {
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part="evidence-label"] {
    ${wrapGuard}
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text);
  }
  [part="evidence-span"] {
    ${wrapGuard}
    font-size: var(--lr-font-size-sm);
    font-family: var(--lr-font-mono);
    color: var(--lr-color-text-quiet);
  }
  [part="limit"],
  [part="warnings-limit"] {
    ${limitNote}
  }
`;
