import { css } from 'lit';
import { focusRingShorthandInset } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }

  [part='base'] {
    display: block;
    min-inline-size: 0;
    max-block-size: var(--lr-geojson-viewer-max-height, none);
    overflow-y: auto;
    overflow-x: hidden;
  }

  /* The danger tone every sibling document viewer gives its own failure text (lr-docx-viewer,
     lr-email-viewer, lr-html-viewer, lr-archive-viewer). Without it the text inherits the plain
     body colour, leaving a sighted user no signal that a parse or fetch failed. */
  .empty-note,
  [part='error'] {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
  }

  .empty-note { color: var(--lr-color-text-quiet); }

  /* A missing optional peer is a degraded-but-working state, not a failure -- the JSON fallback
     below it still renders the data -- so it takes the warning tone rather than danger. */
  [part='missing-library'] {
    margin: 0;
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    color: var(--lr-color-warning);
    font-size: var(--lr-font-size-md-sm);
  }

  [part='status'] {
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }

  [part='spinner'] {
    display: block;
    padding: var(--lr-space-l);
  }

  [part='metadata'] {
    direction: ltr;
    unicode-bidi: isolate;
    text-align: start;
    box-sizing: border-box;
    display: block;
    inline-size: 100%;
    max-inline-size: 100%;
    min-inline-size: 0;
    max-block-size: var(--lr-size-20rem);
    margin: 0;
    overflow: auto;
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-sm);
    white-space: pre;
  }

  /* no-hover-state: a scroll region is not a pointer target; the inset ring marks keyboard focus
     only, drawn inside the box so the clipping scroller cannot cut it off. */
  [part='base']:focus-visible,
  [part='metadata']:focus-visible {
    ${focusRingShorthandInset}
  }
`;
