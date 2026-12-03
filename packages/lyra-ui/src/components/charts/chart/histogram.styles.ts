import { css } from 'lit';
export { styles } from './chart.styles.js';

/** The Chart.js description already carries the summary, so its opted-out notice is removed. */
export const histogramStyles = css`
  :host([without-limit-summary]) [part~='notices'] > [part~='limit'] {
    display: none;
  }
`;
