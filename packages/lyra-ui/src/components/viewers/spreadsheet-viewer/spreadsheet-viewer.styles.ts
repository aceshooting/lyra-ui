import { delimitedGridStyles, tableCellHighlightStyles } from '../table-viewer-shared.styles.js';
import { viewerEmptyNoteStyles, viewerErrorStyles } from '../viewer-frame.js';
import { css, type CSSResultGroup } from 'lit';

export const styles: CSSResultGroup = [
  css`
  :host {
    display: block;
    min-inline-size: 0;
  }
  ${delimitedGridStyles(css`--lr-spreadsheet-viewer-max-height`, css`--lr-spreadsheet-viewer-sticky-header-offset`)}
  /* The height the viewer has reaches the sheet through the tab group and its panel as a chain of
     flex columns, so only the sheet scrolls, under a max-height as well as under fill. */
  :host(:not([scroll-mode='page'])) [part='tabs'],
  :host(:not([scroll-mode='page'])) [part='tabs']::part(body) {
    display: flex;
    flex-direction: column;
  }
  :host(:not([scroll-mode='page'])) [part='tabs'],
  :host(:not([scroll-mode='page'])) [part='tabs']::part(panel) {
    flex: 1 1 auto;
    min-block-size: 0;
  }
  [part='base'] {
    background: var(--lr-spreadsheet-viewer-bg, transparent);
    border: var(--lr-spreadsheet-viewer-border, none);
    border-radius: var(--lr-spreadsheet-viewer-radius, 0);
  }
  [part='header-row'] {
    background: var(--lr-spreadsheet-viewer-header-row-bg, var(--lr-color-surface));
  }
  lr-virtual-list::part(data-row) {
    contain: layout style;
  }
  ${tableCellHighlightStyles({
    tag: 'spreadsheet-viewer',
    color: css`var(--lr-spreadsheet-viewer-highlight-color, var(--_lr-spreadsheet-viewer-highlight-color, var(--lr-color-brand)))`,
    padding: css`var(--lr-space-2xs) var(--lr-space-xs)`,
    outlineOffset: css`var(--lr-spreadsheet-viewer-highlight-outline-offset, calc(-1 * var(--lr-border-width-medium)))`,
    cellCursor: false,
  })}
`,
  viewerEmptyNoteStyles,
  viewerErrorStyles,
];
