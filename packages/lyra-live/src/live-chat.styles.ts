import { css } from 'lit';

// Generous corners that a host theme with small radii cannot collapse; each has a public override.
const radius = css`var(--lr-live-chat-radius, max(var(--lr-radius-container), var(--lr-size-0-75rem)))`;
const bubbleRadius = css`var(--lr-live-chat-bubble-radius, max(var(--lr-radius-container), var(--lr-size-1-25rem)))`;
const composerRadius = css`var(--lr-live-chat-composer-radius, max(var(--lr-radius-container), var(--lr-size-1-5rem)))`;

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
    gap: var(--lr-space-s);
  }
  .header {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    padding-block: var(--lr-space-s);
    border-block-end: var(--lr-size-1px) solid var(--lr-color-border-subtle);
  }
  .header { justify-content: space-between; }
  .header-start,
  .header-end,
  .scripted-nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }
  .header-start { gap: var(--lr-space-xs); }
  .header-end { margin-inline-start: auto; }
  .header-start ::slotted(*) { flex: 0 1 auto; min-inline-size: 0; }
  /* Compact bar: denser segments, gaps and actions keep one row down to 320px (the coarse-pointer floor still applies). */
  .header[data-compact] {
    --lr-icon-button-size-scope: var(--lr-size-2rem);
    --lr-segmented-segment-padding: var(--lr-space-2xs) var(--lr-space-xs);
  }
  .header[data-compact],
  .header[data-compact] :is(.header-start, .header-end) { gap: var(--lr-space-2xs); }
  /* In a narrow chat every control has its full size in one row; BarFit moves the rest into the menu. */
  .header[data-panes]:not([data-tight]),
  .header[data-panes]:not([data-tight]) .header-start { flex-wrap: nowrap; }
  .header[data-panes]:not([data-tight]) :is(.header-start, .header-end) { flex: none; }
  .header[data-panes] .header-start { gap: var(--lr-space-s); }
  /* Settings, or the menu that holds it, stands out while a key is missing. */
  .live-icon-btn[data-attention] {
    --lr-icon-button-bg: var(--lr-color-brand);
    --lr-icon-button-color: var(--lr-color-on-brand);
    --lr-icon-button-hover-bg: color-mix(in oklab, var(--lr-color-brand), var(--lr-color-mix-partner) var(--lr-color-mix-hover));
    --lr-icon-button-hover-color: var(--lr-color-on-brand);
  }
  /* One height for the mode switch and the icon actions, so the whole row centers on one line. */
  .modes { flex: 0 1 auto; min-inline-size: 0; --lr-segmented-track-height: var(--lr-icon-button-size); }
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
  .live-select:not(:defined),
  .live-input:not(:defined) { display: block; visibility: hidden; min-block-size: var(--lr-size-3rem); }
  .pickers .live-select:not(:defined) { display: inline-block; min-block-size: var(--lr-icon-button-size); min-inline-size: var(--lr-size-8rem); }
  /* Segments as large as the icon actions; the frame around them does not make the bar higher. */
  .panes {
    flex: none;
    margin-block: calc(-1 * (var(--lr-size-0-125rem) + var(--lr-border-width-thin)));
    --lr-segmented-track-padding: var(--lr-size-0-125rem);
    --lr-segmented-segment-min-size: var(--lr-icon-button-size);
  }
  .panes:not(:defined) { visibility: hidden; min-block-size: var(--lr-icon-button-size); }
  .modes:not(:defined) { display: inline-block; visibility: hidden; min-block-size: var(--lr-icon-button-size); min-inline-size: var(--lr-size-10rem); }
  .live-checkbox:not(:defined),
  .live-export:not(:defined) { display: inline-block; visibility: hidden; min-block-size: var(--lr-icon-button-size); min-inline-size: var(--lr-icon-button-size); }
  .live-icon-btn:not(:defined) { display: inline-block; visibility: hidden; min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size); }
  .live-button:not(:defined) { display: inline-flex; align-items: center; min-block-size: var(--lr-icon-button-size); }
  .chips:not(:defined),
  .quick-tools:not(:defined) { display: block; visibility: hidden; min-block-size: var(--lr-icon-button-size); }
  .message:not(:defined) { display: block; }
  .working:not(:defined) { display: block; min-block-size: var(--lr-size-1-5rem); }
  .live-dialog:not(:defined),
  .live-tooltip:not(:defined),
  .live-dropdown-item:not(:defined),
  .steps:not(:defined) { display: none; }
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
  .foot { display: contents; }
  /* Room between each pane and the split divider. */
  .conversation { padding-inline-end: var(--lr-live-chat-divider-gap, var(--lr-space-m)); }
  .canvas-pane { padding-inline-start: var(--lr-live-chat-divider-gap, var(--lr-space-m)); }
  .text { white-space: pre-wrap; overflow-wrap: anywhere; }
  /* Modern chat look: rounded user bubbles, unboxed assistant replies, a rounded composer card. */
  .message {
    --lr-chat-message-user-bubble-radius: ${bubbleRadius};
    --lr-chat-message-user-bubble-padding: var(--lr-space-s) var(--lr-space-m);
  }
  /* Replies sit in a start-side neutral bubble; a transparent fill gives the unboxed look. */
  .message[message-role='assistant'] {
    --lr-chat-message-width: fit-content;
    --lr-chat-message-max-width: 85%;
    --lr-chat-message-bubble-border-width: 0;
    --lr-chat-message-bubble-bg: var(--lr-live-chat-assistant-bubble-bg, var(--lr-color-neutral-fill-quiet));
    --lr-chat-message-assistant-bubble-radius: ${bubbleRadius};
    --lr-chat-message-assistant-bubble-padding: var(--lr-space-s) var(--lr-space-m);
  }
  @media (forced-colors: active) {
    .message[message-role='assistant'] { --lr-chat-message-bubble-border-width: var(--lr-border-width-thin); }
  }
  /* Quiet text alone is too faint on the reply fill; halfway to the body color keeps it muted and legible. */
  .message[message-role='assistant']::part(status-text),
  .message[message-role='assistant'] :is(.usage, .status) {
    color: color-mix(in oklab, var(--lr-color-text-quiet), var(--lr-color-text));
  }
  /* Copy: revealed on hover or keyboard focus, always shown without hover; its space stays reserved. */
  .copy:not(:defined) { display: inline-block; min-inline-size: var(--lr-icon-button-size); min-block-size: var(--lr-icon-button-size); }
  .message .copy {
    opacity: 0;
    transition: opacity var(--lr-transition-fast);
  }
  .message:hover .copy,
  .message:focus-within .copy { opacity: 1; }
  @media (hover: none) {
    .message .copy { opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    .message .copy { transition: none; }
  }
  .message .working { display: block; margin-block: var(--lr-space-2xs); }
  [part~='composer'] {
    flex: 0 0 auto;
    --lr-chat-composer-radius: ${composerRadius};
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
  .pickers .live-select { max-inline-size: var(--lr-size-16rem); min-inline-size: 0; }
  .picker-label { color: var(--lr-color-text-quiet); }
  .message[message-role='user'] {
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
  /* Scripted choices, examples and quick tools: the transcript's last row. */
  .transcript-chips {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    font-size: var(--lr-font-size-m);
    /* Full-question chips wrap: a bubble corner (still a pill on one line), room off the curve, two lines at most. */
    --lr-suggestion-chips-chip-radius: ${bubbleRadius};
    --lr-suggestion-chips-chip-padding-inline: var(--lr-space-m);
    --lr-suggestion-chips-chip-max-inline-size: 100%;
    --lr-suggestion-chips-label-lines: 2;
  }
  /* Each chip, like each message (dir=auto), follows its own text direction inside a mirrored layout. */
  .transcript-chips :is(.chips, .quick-tools)::part(chip-label) { unicode-bidi: plaintext; }
  .steps {
    display: block;
    inline-size: fit-content;
    max-inline-size: 100%;
    margin-block-end: var(--lr-space-xs);
    font-size: var(--lr-font-size-sm);
    --lr-details-radius: ${radius};
    --lr-details-filled-bg: var(--lr-color-surface-container-low);
    --lr-details-summary-hover-bg: var(--lr-color-surface-container);
    --lr-details-summary-font-weight: var(--lr-font-weight-medium);
    --lr-details-spacing: var(--lr-space-xs);
  }
  .dashboard-card {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-xs);
    margin-block: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: ${radius};
    background: var(--lr-color-surface-container-lowest);
  }
  .dashboard-card .live-button { min-inline-size: 0; max-inline-size: 100%; --lr-button-label-wrap: normal; }
  .dashboard-title { min-inline-size: 0; font-weight: var(--lr-font-weight-medium); overflow-wrap: anywhere; }
  .canvas-title:focus-visible {
    outline: var(--lr-focus-ring-width) solid var(--lr-focus-ring-color);
    outline-offset: calc(-1 * var(--lr-focus-ring-width));
  }
  .settled { display: flow-root; }
  /* The headline says what happens; "Responding…" would not be true yet. */
  .message[data-awaiting]::part(footer) { display: none; }
  /* The dots stay until the activity has loaded, in exactly the room of its headline. */
  .message[data-awaiting] .working {
    display: flex;
    inline-size: var(--lr-size-20rem);
    block-size: 1lh;
    min-block-size: 0;
    margin: 0;
    font-size: var(--lr-font-size-sm);
    line-height: inherit;
  }
  .steps ul { margin: 0; padding-inline-start: var(--lr-space-m); }
  .steps li { overflow-wrap: anywhere; }
  .steps .step-summary {
    display: block;
    margin-block-start: var(--lr-space-2xs);
    color: color-mix(in oklab, var(--lr-color-text-quiet), var(--lr-color-text));
    overflow-wrap: anywhere;
  }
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
  .auth,
  .approval {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: ${radius};
    background: var(--lr-color-surface-container-low);
  }
  .error { border-inline-start: var(--lr-size-3px) solid var(--lr-color-danger); }
  .approval {
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-inline-start: var(--lr-size-3px) solid var(--lr-color-brand);
  }
  .approval-body {
    flex: 1 1 var(--lr-size-12rem);
    min-inline-size: 0;
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
  }
  .approval-args {
    margin: 0;
    font-family: var(--lr-font-mono, monospace);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
    unicode-bidi: isolate;
  }
  .approval-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs);
  }
  .auth-dialog .auth {
    flex-direction: column;
    align-items: stretch;
    padding: 0;
    background: none;
  }
  .error p,
  .auth p,
  .approval p { margin: 0; flex: 1 1 auto; }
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
    border-radius: ${radius};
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
  .history-item > .live-button { flex: none; }
  [part~='history-open'] {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    align-items: start;
    min-block-size: var(--lr-icon-button-size);
    min-inline-size: 0;
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    border: var(--lr-size-1px) solid transparent;
    border-radius: ${radius};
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
  @media (forced-colors: active) {
    [part~='auth-prompt'],
    .error,
    .provisional {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    .error,
    .provisional {
      border-inline-start-width: var(--lr-size-3px);
    }
    .live-icon-btn[data-attention] {
      --lr-icon-button-bg: Highlight;
      --lr-icon-button-color: HighlightText;
      outline: var(--lr-size-2px) solid Highlight;
      outline-offset: var(--lr-size-1px);
    }
    [part~='history-open']:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part~='history-open']:active:not(:focus-visible) {
      border-color: Highlight;
      outline: var(--lr-border-width-thin) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  .history-prompt { overflow-wrap: anywhere; }
  .history-meta { color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm); }
  @container lr-live-chat (max-width: 45rem) {
    .split:not(:defined) { grid-template-columns: minmax(0, 1fr); }
    .conversation,
    .canvas-pane { padding-inline: var(--lr-space-xs); }
    .base:not([data-pane]) :is(.conversation, .canvas-pane) { block-size: auto; }
    .base:not([data-pane]) .conversation { padding-block-end: var(--lr-live-chat-divider-gap, var(--lr-space-m)); }
    .base:not([data-pane]) .canvas-pane { padding-block-start: var(--lr-live-chat-divider-gap, var(--lr-space-m)); }
    .base:not([data-pane]) .viewport { min-block-size: var(--lr-size-16rem); }
  }
  /* Narrow: conversation and dashboard share the first row, both laid out, so that each keeps its place and
     its charts; everything below the conversation is in the second, and the composer ends at the bottom. */
  .base[data-pane] {
    box-sizing: border-box;
    gap: var(--lr-space-2xs);
    padding-block-end: max(env(safe-area-inset-bottom, 0px), var(--_lr-covered, 0px));
  }
  .base[data-pane] .split { flex: 1 1 0; block-size: auto; }
  .base[data-pane] .split::part(base) {
    display: grid;
    grid-template: minmax(0, 1fr) auto / minmax(0, 1fr);
    block-size: 100%;
    overflow: hidden auto;
  }
  .base[data-pane] .split::part(divider) { display: none; }
  .base[data-pane] .split::part(start),
  .base[data-pane] .conversation {
    display: grid;
    grid-template-rows: subgrid;
    grid-template-columns: minmax(0, 1fr);
    grid-row: 1 / -1;
    grid-column: 1;
    row-gap: 0;
    block-size: auto;
    overflow: visible;
    padding-block: 0;
  }
  .base[data-pane] .foot { display: flex; flex-direction: column; min-inline-size: 0; }
  .base[data-pane] .foot > *,
  .base[data-pane] .notices:not(:has(p)) ::slotted(*) { margin-block-start: var(--lr-space-xs); }
  .base[data-pane] .viewport { min-block-size: 0; }
  .base[data-pane] .viewport::part(scroll),
  .base[data-pane] .canvas { overscroll-behavior: contain; }
  .base[data-pane] .split::part(end) { grid-row: 1; grid-column: 1; }
  .base[data-pane='chat'] .split::part(end),
  .base[data-pane='dashboard'] .viewport { visibility: hidden; }
  .base[data-pane][data-empty] .split::part(end) { display: none; }
  .base[data-pane='chat'] .split:not(:defined) .canvas-pane { display: none; }
  @media (prefers-reduced-motion: reduce) {
    * { scroll-behavior: auto; }
  }
`;
