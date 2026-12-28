import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';
import { chartNoticeText } from './chart-surface.styles.js';
export { styles } from './chart.styles.js';

/** An opted-out notice is removed only when the description of the plot already says the same. */
export const histogramStyles = css`
  lr-lite-chart[part='plot'] {
    block-size: var(--_lr-fill-block-size, auto);
  }
  :host([without-limit-summary]) [part~='notices'] > [part~='limit'] {
    ${visuallyHidden}
  }
  :host([without-limit-summary]) [part~='notices'] > [part~='limit'][data-described] {
    display: none;
  }
`;

/** Minimal host layout for the builtin-only `<lr-histogram-core>` wrapper. */
export const histogramCoreStyles = css`
  :host {
    display: block;
    position: relative;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: var(--lr-chart-height, var(--_lr-chart-height, var(--lr-size-280px)));
    block-size: var(--_lr-fill-block-size, auto);
    ${inlineSizeContainer}
  }
  [part='base'] {
    position: relative;
    inline-size: 100%;
    min-inline-size: 0;
    block-size: 100%;
    display: grid;
    grid-template-areas:
      'plot'
      'warning';
    grid-template-rows: var(--_lr-fill-track, auto);
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
  }
  lr-lite-chart[part='plot'] {
    grid-area: plot;
    position: relative;
    inline-size: 100%;
    min-inline-size: 0;
    block-size: var(--_lr-fill-block-size, auto);
  }
  [part='limit'] {
    grid-area: warning;
    ${chartNoticeText}
  }
  [part='error'] {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
`;
