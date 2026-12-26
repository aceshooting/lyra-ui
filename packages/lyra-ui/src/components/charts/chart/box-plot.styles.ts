import { css } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { chartBaseGrid, chartLegendPositionStyles, chartNoticeText } from './chart-surface.styles.js';
import { activeFill } from '../../../internal/interactive-control.styles.js';

// Deliberately its own sheet rather than a wholesale re-export of
// `chart.styles.ts`: unlike `lr-histogram`, `LyraBoxPlot` doesn't extend
// `LyraChart`, has no `zoomable` property, and its `render()` never emits a
// `part="reset-zoom-button"` element — so that rule (and any other
// `lr-chart`-only chrome) has no home here.
export const styles = css`
  [part='base'] {
    ${chartBaseGrid('notice')}
  }

  [part='data-truncation'] {
    grid-area: notice;
    ${chartNoticeText}
  }
  ${chartLegendPositionStyles('notice')}

  [part='data-table-toggle'] {
    --_lr-chart-toggle-border-color: var(--lr-box-plot-data-table-toggle-border-color);
    --_lr-chart-toggle-bg: var(--lr-box-plot-data-table-toggle-bg);
    --_lr-chart-toggle-color: var(--lr-box-plot-data-table-toggle-color);
    --_lr-chart-toggle-inline-size: var(--lr-box-plot-data-table-toggle-inline-size);
    --_lr-chart-toggle-justify: var(--lr-box-plot-data-table-toggle-justify);
  }
  [part='data-table-toggle']:hover {
    background: var(
      --lr-box-plot-data-table-toggle-hover-bg,
      var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet))
    );
  }
  [part='data-table-toggle']:active {
    background: var(
      --lr-box-plot-data-table-toggle-active-bg,
      var(
        --lr-chart-data-table-toggle-active-bg,
        ${activeFill('var(--lr-box-plot-data-table-toggle-hover-bg, var(--lr-chart-data-table-toggle-hover-bg, var(--lr-color-brand-quiet)))')}
      )
    );
  }
  ${forcedColorsInteractiveOutline("[part='data-table-toggle']:not(:disabled)")}
`;
