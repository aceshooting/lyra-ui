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
  /* Under fill, pass a definite flex height through the sheet tab group and active tab panel so
     the virtual row list fills the remaining block size without mounting every row. */
  :host([fill]:not([scroll-mode='page'])) [part='tabs'] {
    flex: 1 1 0;
    min-block-size: 0;
  }
  :host([fill]:not([scroll-mode='page'])) lr-tab-panel::part(base) {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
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
