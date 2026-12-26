import { delimitedGridStyles, tableCellHighlightStyles } from '../table-viewer-shared.styles.js';
import { viewerEmptyNoteStyles, viewerErrorStyles } from '../viewer-frame.js';
import { css, type CSSResultGroup } from 'lit';

export const styles: CSSResultGroup = [
  css`
  :host {
    display: block;
    min-inline-size: 0;
  }
  ${delimitedGridStyles(css`--lr-csv-viewer-max-height`, css`--lr-csv-viewer-sticky-header-offset`)}
  [part='base'] {
    background: var(--lr-csv-viewer-bg, transparent);
    border: var(--lr-csv-viewer-border, none);
    border-radius: var(--lr-csv-viewer-radius, 0);
  }
  [part='header-row'] {
    background: var(--lr-csv-viewer-header-row-bg, var(--lr-color-surface));
  }
  lr-virtual-list::part(data-row) {
    contain: layout style;
  }
  ${tableCellHighlightStyles({
    tag: 'csv-viewer',
    color: css`var(--lr-csv-viewer-highlight-color, var(--_lr-csv-viewer-highlight-color, var(--lr-color-brand)))`,
    padding: css`var(--lr-space-2xs) var(--lr-space-xs)`,
  })}
`,
  viewerEmptyNoteStyles,
  viewerErrorStyles,
];
