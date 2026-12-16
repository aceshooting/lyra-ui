import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--lr-color-text);
    font: inherit;
  }
  [part='surface'] { min-inline-size: 0; overflow-wrap: anywhere; }
  [part='node'] { display: contents; }
  [data-gen-type] { min-inline-size: 0; max-inline-size: 100%; }
  :where([data-gen-type='stack']:not([hidden]), [data-gen-type='form']:not([hidden])) {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
  }
  :where([data-gen-type='row']:not([hidden])) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-m);
  }
  :where([data-gen-type='board']):has(> [data-gen-board-grid]) {
    container: lr-gen-board / inline-size;
    contain-intrinsic-inline-size: var(--lr-gen-board-intrinsic-inline-size, var(--lr-size-20rem));
  }
  :where([data-gen-board-grid]) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--lr-space-m);
    align-items: stretch;
  }
  :where([data-gen-type='metric-row']:not([hidden])) {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--lr-size-8rem)), 1fr));
    gap: var(--lr-space-s);
  }
  :where([data-gen-board-grid] > [data-gen-panel-span='full']) {
    grid-column: 1 / -1;
  }
  @container lr-gen-board (inline-size >= 36rem) {
    :where([data-gen-board-grid]) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    :where([data-gen-board-grid] > [data-gen-panel-span='2']) {
      grid-column: span 2;
    }
  }
  @container lr-gen-board (inline-size >= 54rem) {
    :where([data-gen-board-grid]) {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  :where(h2[data-gen-type='heading']) {
    font-size: var(--lr-gen-heading-font-size, var(--lr-font-size-lg));
    font-weight: var(--lr-gen-heading-font-weight, var(--lr-font-weight-semibold));
    line-height: var(--lr-line-height-snug);
    margin: var(--lr-gen-heading-margin, 0);
  }
  :where(p[data-gen-type='text']) {
    font-size: var(--lr-gen-text-font-size, var(--lr-font-size-m));
    margin: var(--lr-gen-text-margin, 0);
  }
  [part='loading'], [part='error'], [part='empty'] {
    padding: var(--lr-space-m);
    margin: 0;
    color: var(--lr-color-text-quiet);
  }
  [part='isolated'] {
    box-sizing: border-box;
    margin: 0;
    padding: var(--lr-space-s) var(--lr-space-m);
    border: var(--lr-border-width-thin) dashed var(--lr-color-border);
    border-radius: var(--lr-radius);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    pointer-events: none;
  }
  [part='loading'] { min-block-size: var(--lr-gen-loading-block-size, var(--lr-icon-button-size)); }
`;
