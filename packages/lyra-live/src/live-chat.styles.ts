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
    /* Generous corners that a host theme with small radii cannot collapse; each has a public override. */
    --_lr-live-radius: var(--lr-live-chat-radius, max(var(--lr-radius-container), var(--lr-size-0-75rem)));
    --_lr-live-bubble-radius: var(--lr-live-chat-bubble-radius, max(var(--lr-radius-container), var(--lr-size-1-25rem)));
    --_lr-live-composer-radius: var(--lr-live-chat-composer-radius, max(var(--lr-radius-container), var(--lr-size-1-5rem)));
  }
  .base {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    min-block-size: 0;
    gap: var(--lr-space-s);
  }
  .header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    padding-block-end: var(--lr-space-s);
    border-block-end: var(--lr-size-1px) solid var(--lr-color-border-subtle);
  }
  .header-start { flex: 1 1 0; }
  .modes { flex: 0 1 auto; min-inline-size: 0; }
  .split {
    flex: 1 1 auto;
    min-block-size: 0;
    /* A hairline between the panes; the divider shows its hover color only when pointed at. */
    --lr-split-panel-divider-width: var(--lr-size-1px);
    --lr-split-panel-divider-color: var(--lr-color-border-subtle);
  }
  /* Lazily registered parts hold their place until defined: the split as its 40/60 columns, the
     controls as reserved blank boxes, the dialog and the steps not at all. */
  .split:not(:defined) { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
  lr-select:not(:defined),
  lr-input:not(:defined) { display: block; visibility: hidden; min-block-size: var(--lr-size-3rem); }
  .pickers lr-select:not(:defined) { display: inline-block; min-block-size: var(--lr-icon-button-size); min-inline-size: var(--lr-size-8rem); }
  lr-segmented:not(:defined) { display: inline-block; visibility: hidden; min-block-size: var(--lr-icon-button-size); min-inline-size: var(--lr-size-10rem); }
  lr-checkbox:not(:defined),
  lr-export-button:not(:defined) { display: inline-block; visibility: hidden; min-block-size: var(--lr-icon-button-size); min-inline-size: var(--lr-icon-button-size); }
  lr-dialog:not(:defined),
  lr-details:not(:defined) { display: none; }
  /* Sign-in must stay reachable while its dialog loads: the content shows in place until then. */
  .auth-dialog:not(:defined)[data-open] { display: flex; flex-direction: column; gap: var(--lr-space-xs); }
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
    padding: var(--lr-space-s);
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
  /* Modern chat look: rounded user bubbles, unboxed assistant replies, a rounded composer card. */
  lr-chat-message {
    --lr-chat-message-user-bubble-radius: var(--_lr-live-bubble-radius);
    --lr-chat-message-user-bubble-padding: var(--lr-space-s) var(--lr-space-m);
  }
  lr-chat-message[message-role='assistant'] {
    --lr-chat-message-max-width: 100%;
    --lr-chat-message-bubble-border-width: 0;
    --lr-chat-message-bubble-bg: transparent;
    --lr-chat-message-assistant-bubble-padding: var(--lr-space-2xs) 0;
  }
  lr-chat-message lr-typing-indicator { display: block; margin-block: var(--lr-space-2xs); }
  [part~='composer'] {
    flex: 0 0 auto;
    --lr-chat-composer-radius: var(--_lr-live-composer-radius);
    --lr-chat-composer-padding: var(--lr-space-s);
    --lr-chat-composer-shadow: var(--lr-shadow-xs);
    --lr-chat-composer-action-radius: var(--lr-radius-pill);
  }
  .pickers {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }
  .pickers lr-select { max-inline-size: var(--lr-size-16rem); min-inline-size: 0; }
  .picker-label { color: var(--lr-color-text-quiet); }
  lr-chat-message[message-role='user'] {
    --lr-chat-message-width: fit-content;
    --lr-chat-message-max-width: 85%;
  }
  .data-note {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    text-align: center;
  }
  .status,
  .usage,
  .notices p {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  .chips,
  .quick-tools { flex: 0 0 auto; }
  /* The composer card's top row: Back and Start over beside the choices, examples or quick tools. */
  .composer-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  .composer-top .chips,
  .composer-top .quick-tools {
    flex: 1 1 auto;
    min-inline-size: 0;
    font-size: var(--lr-font-size-m);
    --lr-suggestion-chips-chip-padding-inline: var(--lr-space-s);
  }
  .steps {
    display: block;
    inline-size: fit-content;
    max-inline-size: 100%;
    margin-block-end: var(--lr-space-xs);
    font-size: var(--lr-font-size-sm);
    --lr-details-radius: var(--_lr-live-radius);
    --lr-details-filled-bg: var(--lr-color-surface-container-low);
    --lr-details-summary-hover-bg: var(--lr-color-surface-container);
    --lr-details-summary-font-weight: var(--lr-font-weight-medium);
    --lr-details-spacing: var(--lr-space-xs);
  }
  .steps ul { margin: 0; padding-inline-start: var(--lr-space-m); }
  .scripted-nav { display: flex; flex: 0 0 auto; gap: var(--lr-space-2xs); }
  .steps li[data-state='error'] .step-state { color: var(--lr-color-danger); }
  .settings {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
    min-inline-size: min(var(--lr-size-20rem), 100%);
  }
  .key {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: var(--lr-space-xs);
  }
  .key > [data-control='key'] { flex: 1 1 var(--lr-size-10rem); min-inline-size: 0; }
  .key > [data-control='remember'] { flex-basis: 100%; }
  .settings .notice {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  .notices { display: flex; flex-direction: column; gap: var(--lr-space-2xs); }
  .notices:not(:has(p)) { display: contents; }
  .error,
  .auth {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: var(--_lr-live-radius);
    background: var(--lr-color-surface-container-low);
  }
  .error { border-inline-start: var(--lr-size-3px) solid var(--lr-color-danger); }
  .auth-dialog .auth {
    flex-direction: column;
    align-items: stretch;
    padding: 0;
    background: none;
  }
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
  /* Export data matches the outlined lr-buttons beside it instead of its brand-colored label. */
  lr-export-button {
    --lr-export-button-color: var(--lr-color-text);
    --lr-export-button-border: var(--lr-color-border);
  }
  lr-export-button::part(trigger) { font-weight: var(--lr-font-weight-semibold); }
  .canvas-actions {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    margin-inline-start: auto;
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
    border-radius: var(--lr-radius-xs);
    padding: var(--lr-space-2xs) var(--lr-space-s);
    border-inline-start: var(--lr-size-3px) solid var(--lr-color-warning);
    background: var(--lr-color-surface-container-low);
    font-size: var(--lr-font-size-sm);
  }
  .canvas-empty { color: var(--lr-color-text-quiet); }
  .data {
    overflow: auto;
    max-inline-size: 100%;
    border: var(--lr-size-1px) solid var(--lr-color-border-subtle);
    border-radius: var(--_lr-live-radius);
  }
  .data:focus-visible {
    outline: var(--lr-focus-ring-width) solid var(--lr-focus-ring-color);
    outline-offset: var(--lr-focus-ring-offset);
  }
  .data table { inline-size: 100%; border-collapse: separate; border-spacing: 0; font-size: var(--lr-font-size-sm); }
  .data caption {
    text-align: start;
    font-weight: var(--lr-font-weight-semibold);
    padding: var(--lr-space-s) var(--lr-space-s) var(--lr-space-xs);
  }
  .data th,
  .data td {
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-size-1px) solid var(--lr-color-border-subtle);
    text-align: start;
    white-space: nowrap;
  }
  .data th {
    background: var(--lr-color-surface-container-low);
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-semibold);
  }
  .data tbody tr:nth-child(even) td { background: var(--lr-color-surface-container-lowest); }
  .data tbody tr:last-child td { border-block-end: 0; }
  .data [data-numeric] { text-align: end; font-variant-numeric: tabular-nums; }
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
    border-radius: var(--_lr-live-radius);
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
