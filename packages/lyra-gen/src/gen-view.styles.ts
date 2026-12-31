import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    color: var(--lr-color-text);
    font: inherit;
  }
  [part='surface'] { min-inline-size: 0; overflow-wrap: anywhere; }
  /* A table scrolls sideways when it is narrow: "anywhere" would let its columns shrink to single letters. */
  :where([data-gen-type='table']) { overflow-wrap: break-word; }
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
  :where([data-gen-type='row']:not([hidden]) > [data-gen-type='stat'], [data-gen-type='row']:not([hidden]) > [part='node'] > [data-gen-type='stat']) {
    align-self: stretch;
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
  [part='loading'], [part='error'], [part='empty'], [part='limit'] {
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
  [part='edit-controls'] {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
  }
  [part~='edit-action'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    padding-inline: var(--lr-space-xs);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text);
    background: transparent;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part~='edit-action'] > [aria-hidden] {
    display: inline-flex;
  }
  [part~='edit-move-earlier'] > [aria-hidden] {
    transform: rotate(-90deg);
  }
  [part~='edit-move-later'] > [aria-hidden] {
    transform: rotate(90deg);
  }
  [part~='edit-action']:hover:not(:disabled) {
    background: var(--lr-color-surface-container-high);
  }
  [part~='edit-action']:active:not(:disabled) {
    background: color-mix(in srgb, var(--lr-color-surface-container-high), var(--lr-color-mix-partner) var(--lr-color-mix-active));
  }
  [part~='edit-action']:disabled {
    opacity: var(--lr-opacity-disabled);
    cursor: not-allowed;
  }
  [part~='edit-action']:focus-visible,
  [part='edit-title-input']:focus-visible {
    outline: var(--lr-focus-ring);
    outline-offset: var(--lr-focus-ring-offset);
  }
  [part='edit-title-input'] {
    box-sizing: border-box;
    min-block-size: var(--lr-icon-button-size);
    min-inline-size: var(--lr-size-8rem);
    max-inline-size: 100%;
    padding-inline: var(--lr-space-xs);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text);
    background: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
  }
  /* no-pressed-state: pressing the text field places the caret and raises its focus ring. */
  [part='edit-title-input']:hover {
    border-color: var(--lr-color-border-strong);
  }
  @media (prefers-reduced-motion: reduce) {
    [part~='edit-action'] { transition: none; }
  }
  @media (forced-colors: active) {
    [part~='edit-action'] {
      border: var(--lr-border-width-thin) solid ButtonText;
      background: ButtonFace;
      color: ButtonText;
    }
    [part~='edit-action']:disabled {
      border-color: GrayText;
      color: GrayText;
    }
    [part~='edit-action']:hover:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part~='edit-action']:active:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='edit-title-input'] {
      border: var(--lr-border-width-thin) solid FieldText;
      background: Field;
      color: FieldText;
    }
  }
`;
