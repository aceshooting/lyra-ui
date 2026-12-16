import { css } from 'lit';
import { focusRingShorthandInset } from '../../../internal/interactive-control.styles.js';
import { viewerFillStyles } from '../../../internal/viewer-fill.styles.js';
import { regionHighlightStyles } from '../region-highlight.styles.js';

const svgRegionHighlights = regionHighlightStyles('svg-viewer', {
  action: css`
    box-sizing: border-box;
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    overflow-wrap: anywhere;
    text-align: start;
  `,
});

export const styles = css`
  :host {
    display: block;
    /* Lets the host shrink below the rendered SVG's intrinsic inline size in a narrower flex/grid
       track instead of forcing that track to overflow; [part='body']'s overflow:auto then scrolls
       within whatever allocation it gets. */
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="body"] {
    display: flex;
    flex-wrap: wrap;
    align-items: safe center;
    justify-content: safe center;
    min-block-size: var(--lr-size-10rem);
    max-block-size: var(--lr-svg-viewer-max-height, none);
    box-sizing: border-box;
    overflow: auto;
    padding: var(--lr-space-m);
  }
  /* no-hover-state: a scroll region is not a pointer target; the inset ring marks keyboard focus
     only, drawn inside the body so the clipping frame cannot cut it off. */
  [part="body"]:focus-visible {
    ${focusRingShorthandInset}
  }
  [part="svg"],
  [part="svg"] svg {
    display: flex;
    max-inline-size: 100%;
    max-block-size: 100%;
  }
  [part="svg"] svg {
    display: block;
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
  ${svgRegionHighlights}
  ${viewerFillStyles('[part="body"]')}
`;
