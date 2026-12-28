import { css } from 'lit';
import { viewerFillStyles } from '../../../internal/viewer-fill.styles.js';
import { focusRingShorthandInset } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }
  [part="base"] {
    min-inline-size: 0;
  }
  [part="header"],
  [part="notice"],
  [part="nav"] {
    padding: var(--lr-space-s) var(--lr-space-m);
  }
  [part="header"],
  [part="name"],
  [part="error"] {
    overflow-wrap: anywhere;
  }
  [part="header"] {
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    font-weight: var(--lr-font-weight-semibold);
  }
  [part="notice"] {
    margin: 0;
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    color: var(--lr-color-warning);
    font-size: var(--lr-font-size-sm);
  }
  [part="nav"] {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-s);
  }
  [part="slide-count"] {
    min-inline-size: 0;
    overflow: hidden;
    color: var(--lr-color-text-quiet);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part="container"] {
    /* A lower cap wins over the minimum. */
    min-block-size: min(var(--lr-size-10rem), var(--lr-pptx-viewer-max-height, var(--lr-size-10rem)));
    max-block-size: var(--lr-pptx-viewer-max-height, none);
    overflow: auto;
    position: relative;
  }
  /* no-hover-state: an overflowing container is a keyboard scroll region, not a pointer target;
     the inset ring marks keyboard focus only, drawn inside so the frame cannot clip it. */
  [part="container"]:focus-visible {
    ${focusRingShorthandInset}
  }
  [part="error"] {
    padding: var(--lr-space-l);
    color: var(--lr-color-danger);
  }
  [part="notes"] {
    max-block-size: var(--lr-pptx-viewer-notes-max-height, var(--lr-size-10rem));
    overflow: auto;
    padding: var(--lr-space-s) var(--lr-space-m);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  /* no-hover-state: like the container, an overflowing notes region is a keyboard scroll region. */
  [part="notes"]:focus-visible {
    ${focusRingShorthandInset}
  }
  [part="notes-label"] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
  }
  [part="notes-text"],
  [part="notes-empty"],
  [part="notes-unavailable"] {
    margin: var(--lr-space-2xs) 0 0;
    overflow-wrap: anywhere;
  }
  /* Notes keep their authored line breaks; each paragraph takes its own direction. */
  [part="notes-text"] {
    white-space: pre-wrap;
    unicode-bidi: plaintext;
  }
  [part="notes-empty"],
  [part="notes-unavailable"] {
    color: var(--lr-color-text-quiet);
  }
  :host(:fullscreen) {
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
  }
  /* While presenting, the base holds focus for presenter keys: no UA outline, an inset keyboard ring. */
  [part="base"]:focus {
    outline: none;
  }
  /* no-hover-state: the presenting base is a key target, not a pointer target. */
  [part="base"]:focus-visible {
    ${focusRingShorthandInset}
  }
  ${viewerFillStyles('[part="container"]')}
  ${viewerFillStyles('[part="container"]', ':fullscreen')}
`;
