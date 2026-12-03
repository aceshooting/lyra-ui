import { css } from 'lit';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';
import { visuallyHidden } from '../../../internal/a11y.js';

export const styles = css`
  ${specialistTokens}
  :host { display: block; min-inline-size: 0; }
  figure { margin: 0; display: grid; gap: var(--lr-space-s); }
  figcaption:empty { display: none; }
  svg { display: block; inline-size: 100%; max-block-size: var(--lr-size-30rem); }
  rect { stroke: var(--lr-color-border); }
  text { font: var(--lr-font-weight-semibold) var(--lr-size-0-4375rem) var(--lr-font); fill: var(--lr-color-text); stroke: var(--lr-color-surface);
    stroke-width: var(--lr-size-0-09375rem); paint-order: stroke fill; }
  [part='legend'] { display: flex; flex-wrap: wrap; align-items: center; gap: var(--lr-space-xs); font-variant-numeric: tabular-nums; }
  .ramp { inline-size: var(--lr-size-4rem); block-size: var(--lr-space-xs);
    background: linear-gradient(to right, var(--lr-color-chart-sequential-1), var(--lr-color-chart-sequential-2), var(--lr-color-chart-sequential-3)); }
  :host(:dir(rtl)) .ramp { transform: scaleX(-1); }
  table { border-collapse: collapse; inline-size: 100%; }
  th, td { padding: var(--lr-space-xs); text-align: start; }
  td { font-variant-numeric: tabular-nums; }
  @media not (forced-colors: active) { .accessible-table { ${visuallyHidden} } }
  @media (forced-colors: active) {
    rect { fill: Canvas; stroke: CanvasText; }
    rect[data-valued] { fill: Highlight; }
    text { fill: CanvasText; stroke: Canvas; }
    .ramp { background: Highlight; }
  }
`;
