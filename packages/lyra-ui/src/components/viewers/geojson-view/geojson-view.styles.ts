import { css, type CSSResultGroup } from 'lit';
import { focusRingShorthandInset } from '../../../internal/interactive-control.styles.js';
import { viewerErrorStyles } from '../viewer-frame.js';

export const styles: CSSResultGroup = [
  viewerErrorStyles,
  css`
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

  .empty-note {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
  }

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
`,
];
