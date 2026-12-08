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
  [part="header"][hidden],
  [part="nav"][hidden] {
    display: none;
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
    min-block-size: var(--lr-size-10rem);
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
  ${viewerFillStyles('[part="container"]')}
`;
