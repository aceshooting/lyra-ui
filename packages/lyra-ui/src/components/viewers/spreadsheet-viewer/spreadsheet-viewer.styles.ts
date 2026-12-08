import { delimitedGridStyles, tableCellHighlightStyles } from '../table-viewer-shared.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
  }
  ${delimitedGridStyles(css`--lr-spreadsheet-viewer-max-height`, css`--lr-spreadsheet-viewer-sticky-header-offset`)}
  /* Under fill, a lone sheet and its row list flex into the filled body, and the list's own height
     cap yields to the allocation instead of trapping populated rows at the default or max-height.
     A tabbed workbook keeps its capped list: its panels do not pass a definite size down. */
  :host([fill]:not([scroll-mode='page'])) [part='body'] > [part='sheet'],
  :host([fill]:not([scroll-mode='page'])) [part='body'] > [part='sheet'] > [part='rows'] {
    flex: 1 1 0;
    min-block-size: 0;
  }
  :host([fill]:not([scroll-mode='page'])) [part='body'] > [part='sheet'] > [part='rows']::part(base) {
    block-size: 100%;
    max-block-size: none;
  }
  [part='base'] {
    background: var(--lr-spreadsheet-viewer-bg, transparent);
    border: var(--lr-spreadsheet-viewer-border, none);
    border-radius: var(--lr-spreadsheet-viewer-radius, 0);
  }
  [part='header-row'] {
    background: var(--lr-spreadsheet-viewer-header-row-bg, var(--lr-color-surface));
    position: sticky;
    inset-block-start: 0;
    z-index: var(--lr-layer-content);
  }
  ${tableCellHighlightStyles({
    tag: 'spreadsheet-viewer',
    color: css`var(--lr-spreadsheet-viewer-highlight-color, var(--_lr-spreadsheet-viewer-highlight-color, var(--lr-color-brand)))`,
    padding: css`var(--lr-space-2xs) var(--lr-space-xs)`,
    outlineOffset: css`var(--lr-spreadsheet-viewer-highlight-outline-offset, calc(-1 * var(--lr-border-width-medium)))`,
    cellCursor: false,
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
