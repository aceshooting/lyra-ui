import { css } from 'lit';
import { chartDataTableToggleStyles } from '../../../internal/chart-data-table-toggle.styles.js';
import { composeStyleGroup } from '../../../internal/layout-fragments.styles.js';
import { chartBaseGrid, chartLegendPositionStyles, chartNoticeText } from './chart-surface.styles.js';

// Deliberately its own sheet rather than a wholesale re-export of
// `chart.styles.ts`: unlike `lr-histogram`, `LyraBoxPlot` doesn't extend
// `LyraChart`, has no `zoomable` property, and its `render()` never emits a
// `part="reset-zoom-button"` element — so that rule (and any other
// `lr-chart`-only chrome) has no home here.
export const styles = composeStyleGroup(
  chartDataTableToggleStyles,
  css`
    [part='base'] {
      ${chartBaseGrid('notice')}
    }
    [part='data-truncation'] {
      grid-area: notice;
      ${chartNoticeText}
    }
    [part='data-table-toggle'] {
      --_lr-chart-toggle-border-color: var(--lr-box-plot-data-table-toggle-border-color);
      --_lr-chart-toggle-bg: var(--lr-box-plot-data-table-toggle-bg);
      --_lr-chart-toggle-color: var(--lr-box-plot-data-table-toggle-color);
      --_lr-chart-toggle-inline-size: var(--lr-box-plot-data-table-toggle-inline-size);
      --_lr-chart-toggle-justify: var(--lr-box-plot-data-table-toggle-justify);
      --_lr-chart-toggle-hover-bg: var(--lr-box-plot-data-table-toggle-hover-bg);
      --_lr-chart-toggle-active-bg: var(--lr-box-plot-data-table-toggle-active-bg);
    }
  `,
  chartLegendPositionStyles('notice')
);
