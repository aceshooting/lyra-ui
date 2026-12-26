import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host { ${blockHost} }
  /* Positioned so the visually hidden table stays inside the figure. Long names and values wrap
     rather than widening a narrow allocation. */
  figure { position: relative; margin: 0; display: grid; gap: var(--lr-space-s); min-inline-size: 0; max-inline-size: 100%; overflow-wrap: anywhere; }
  figure > * { min-inline-size: 0; max-inline-size: 100%; }
  [part='empty'] { margin: 0; }
  figcaption:empty { display: none; }
  svg { display: block; inline-size: 100%; max-block-size: var(--lr-size-30rem); }
  rect { stroke: var(--lr-color-border); }
  /* font-size and stroke-width come from the text element in viewBox user units. */
  text { font-weight: var(--lr-font-weight-semibold); font-family: var(--lr-font); fill: var(--lr-color-text); stroke: var(--lr-color-surface);
    paint-order: stroke fill; }
  [part='legend'] { display: flex; flex-wrap: wrap; align-items: center; gap: var(--lr-space-xs); font-variant-numeric: tabular-nums; }
  .ramp { inline-size: var(--lr-size-4rem); block-size: var(--lr-space-xs);
    background: linear-gradient(to right, var(--lr-color-chart-sequential-1), var(--lr-color-chart-sequential-2), var(--lr-color-chart-sequential-3)); }
  :host(:dir(rtl)) .ramp { transform: scaleX(-1); }
  table { border-collapse: collapse; table-layout: fixed; inline-size: 100%; }
  th, td {
    padding: var(--lr-space-xs);
    text-align: start;
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    overflow-wrap: anywhere;
  }
  td { font-variant-numeric: tabular-nums; }
  @media not (forced-colors: active) { .accessible-table { ${visuallyHidden} } }
  @media (forced-colors: active) {
    /* The ramp has one color here, so the table is always shown and has nothing to disclose. */
    [part='data-table-toggle'] { display: none; }
    rect { fill: Canvas; stroke: CanvasText; }
    rect[data-valued] { fill: Highlight; }
    text { fill: CanvasText; stroke: Canvas; }
    .ramp { forced-color-adjust: none; background: Highlight; }
  }
`;
