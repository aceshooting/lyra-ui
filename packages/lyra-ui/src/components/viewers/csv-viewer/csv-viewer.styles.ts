import { delimitedGridStyles, tableCellHighlightStyles } from '../table-viewer-shared.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }
  ${delimitedGridStyles(css`--lr-csv-viewer-max-height`, css`--lr-csv-viewer-sticky-header-offset`)}
  /* Under fill, the sheet and its row list flex into the filled body, and the list's own height
     cap yields to the allocation instead of trapping populated rows at the default or max-height. */
  :host([fill]:not([scroll-mode='page'])) [part='sheet'],
  :host([fill]:not([scroll-mode='page'])) [part='rows'] {
    flex: 1 1 0;
    min-block-size: 0;
  }
  :host([fill]:not([scroll-mode='page'])) [part='rows']::part(base) {
    block-size: 100%;
    max-block-size: none;
  }
  [part='base'] {
    background: var(--lr-csv-viewer-bg, transparent);
    border: var(--lr-csv-viewer-border, none);
    border-radius: var(--lr-csv-viewer-radius, 0);
  }
  [part='header-row'] {
    background: var(--lr-csv-viewer-header-row-bg, var(--lr-color-surface));
  }
  ${tableCellHighlightStyles({
    tag: 'csv-viewer',
    color: css`var(--lr-csv-viewer-highlight-color, var(--_lr-csv-viewer-highlight-color, var(--lr-color-brand)))`,
    padding: css`var(--lr-space-2xs) var(--lr-space-xs)`,
  })}
  .empty-note,
  [part='error'] {
    margin: 0;
    padding: var(--lr-space-m);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }
  [part='error'] {
    color: var(--lr-color-danger);
    text-align: center;
  }
`;
