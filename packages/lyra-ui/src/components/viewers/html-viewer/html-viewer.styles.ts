import { css } from 'lit';
import { viewerFillStyles } from '../../../internal/viewer-fill.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { focusRingShorthandInset } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part="body"] {
    /* A lower cap wins over the minimum. */
    min-block-size: min(var(--lr-size-10rem), var(--lr-html-viewer-max-height, var(--lr-size-10rem)));
    max-block-size: var(--lr-html-viewer-max-height, none);
    overflow: auto;
    padding: var(--lr-space-m);
  }
  [part="html"] {
    display: block;
    max-inline-size: 100%;
    contain: paint;
    overflow-x: auto;
    overflow-wrap: anywhere;
  }
  /* no-hover-state: a scroll region is not a pointer target; the inset ring marks keyboard focus
     only, drawn inside the box so the clipping frame cannot cut it off. */
  [part="body"]:focus-visible,
  [part="html"]:focus-visible {
    ${focusRingShorthandInset}
  }
  [part="html"] img {
    max-inline-size: 100%;
    block-size: auto;
  }
  .empty-note,
  [part="error"] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
  }
  [part="error"] {
    color: var(--lr-color-danger);
  }
  ${viewerFillStyles('[part="body"]')}
`;
