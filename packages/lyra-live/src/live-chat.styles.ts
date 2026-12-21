import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    block-size: var(--lr-live-chat-block-size, var(--lr-size-36rem));
    min-inline-size: 0;
    color: var(--lr-color-text);
    font: inherit;
    container: lr-live-chat / inline-size;
    contain-intrinsic-inline-size: var(--lr-live-chat-intrinsic-inline-size, var(--lr-size-20rem));
  }
  .base {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    min-block-size: 0;
    gap: var(--lr-space-xs);
  }
  .header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
  }
  .header-start { flex: 1 1 auto; }
  .split {
    flex: 1 1 auto;
    min-block-size: 0;
  }
  /* Lazily registered parts hold their place until defined: the split as its 40/60 columns, the
     controls as reserved blank boxes, the dialog and the steps not at all. */
  .split:not(:defined) { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
  lr-select:not(:defined),
  lr-input:not(:defined) { display: block; visibility: hidden; min-block-size: var(--lr-size-3rem); }
  lr-checkbox:not(:defined),
  lr-export-button:not(:defined) { display: inline-block; visibility: hidden; min-block-size: var(--lr-icon-button-size); min-inline-size: var(--lr-icon-button-size); }
  lr-dialog:not(:defined),
  lr-details:not(:defined) { display: none; }
  .view-pending {
    display: grid;
    place-items: center;
    min-block-size: var(--lr-size-10rem);
  }
  .conversation,
  .canvas-pane {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    block-size: 100%;
    min-block-size: 0;
    min-inline-size: 0;
    box-sizing: border-box;
    padding: var(--lr-space-xs);
  }
  .viewport {
    flex: 1 1 auto;
    min-block-size: var(--lr-size-10rem);
    --lr-chat-viewport-gap: var(--lr-live-chat-message-gap, var(--lr-space-m));
  }
  /* Room between each pane and the split divider. */
  .conversation { padding-inline-end: var(--lr-live-chat-divider-gap, var(--lr-space-m)); }
  .canvas-pane { padding-inline-start: var(--lr-live-chat-divider-gap, var(--lr-space-m)); }
  .text { white-space: pre-wrap; overflow-wrap: anywhere; }
  .status,
  .usage,
  .notices p {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  .steps { margin-block-end: var(--lr-space-xs); font-size: var(--lr-font-size-sm); }
  .steps ul { margin: 0; padding-inline-start: var(--lr-space-m); }
  .scripted-nav { display: flex; flex-wrap: wrap; gap: var(--lr-space-xs); }
  .steps li[data-state='error'] .step-state { color: var(--lr-color-danger); }
  .pickers,
  .key {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--lr-space-xs);
  }
  .pickers > *,
  .key > [data-control='key'] { flex: 1 1 var(--lr-size-10rem); min-inline-size: 0; }
  .settings,
  .notices { display: flex; flex-direction: column; gap: var(--lr-space-xs); }
  .error,
  .auth {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface-container-low);
  }
  .error { border-inline-start: var(--lr-size-3px) solid var(--lr-color-danger); }
  .error p,
  .auth p { margin: 0; flex: 1 1 auto; }
  .canvas {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-block-size: 0;
    overflow: auto;
    flex: 1 1 auto;
  }
  .canvas-header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
  }
  .canvas-title {
    margin: 0;
    flex: 1 1 auto;
    font-size: var(--lr-font-size-lg);
    overflow-wrap: anywhere;
  }
  .metrics,
  .model-tag { color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm); }
  .provisional {
    margin: 0;
    padding: var(--lr-space-2xs) var(--lr-space-s);
    border-inline-start: var(--lr-size-3px) solid var(--lr-color-warning);
    background: var(--lr-color-surface-container-low);
    font-size: var(--lr-font-size-sm);
  }
  .canvas-empty { color: var(--lr-color-text-quiet); }
  .data { overflow: auto; max-inline-size: 100%; }
  .data:focus-visible {
    outline: var(--lr-focus-ring-width) solid var(--lr-focus-ring-color);
    outline-offset: var(--lr-focus-ring-offset);
  }
  .data table { border-collapse: collapse; font-size: var(--lr-font-size-sm); }
  .data caption { text-align: start; font-weight: var(--lr-font-weight-semibold); padding-block-end: var(--lr-space-2xs); }
  .data th,
  .data td {
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border-block-end: var(--lr-size-1px) solid var(--lr-color-border-subtle);
    text-align: start;
  }
  .history-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--lr-space-2xs); }
  .history-item { display: flex; align-items: center; gap: var(--lr-space-xs); }
  [part~='history-open'] {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    align-items: start;
    min-block-size: var(--lr-icon-button-size);
    min-inline-size: 0;
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border: var(--lr-size-1px) solid transparent;
    border-radius: var(--lr-radius);
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part~='history-open']:hover { background: var(--lr-color-surface-container-high); }
  [part~='history-open']:active { background: color-mix(in srgb, var(--lr-color-surface-container-high), var(--lr-color-mix-partner) var(--lr-color-mix-active)); }
  [part~='history-open']:focus-visible {
    outline: var(--lr-focus-ring-width) solid var(--lr-focus-ring-color);
    outline-offset: var(--lr-focus-ring-offset);
  }
  .history-prompt { overflow-wrap: anywhere; }
  .history-meta { color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm); }
  @container lr-live-chat (max-width: 45rem) {
    .split:not(:defined) { grid-template-columns: minmax(0, 1fr); }
    .conversation,
    .canvas-pane { block-size: auto; padding-inline: var(--lr-space-xs); }
    .conversation { padding-block-end: var(--lr-live-chat-divider-gap, var(--lr-space-m)); }
    .canvas-pane { padding-block-start: var(--lr-live-chat-divider-gap, var(--lr-space-m)); }
    .viewport { min-block-size: var(--lr-size-16rem); }
  }
  @media (prefers-reduced-motion: reduce) {
    * { scroll-behavior: auto; }
  }
`;
