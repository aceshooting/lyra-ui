import { viewerFillStyles } from '../../internal/viewer-fill.styles.js';
import { css, unsafeCSS, type CSSResult } from 'lit';

/**
 * A column divider the last column drops: renderCell() zeroes the private width there, because the
 * frame already draws the table's inline-end edge.
 */
export const tableColumnDivider = css`
  border-inline-end: var(--_lr-table-column-divider, var(--lr-border-width-thin)) solid var(--lr-color-border-subtle);
`;
import { forcedColorsInteractiveOutline } from '../../internal/forced-colors.styles.js';
import { activeFill, focusRingShorthandInsetOffset, iconHitTarget, interactiveTransition } from '../../internal/interactive-control.styles.js';

/**
 * Grid chrome shared by the csv and spreadsheet viewers; `maxHeightToken` names the viewer's own
 * max-height custom property. The body caps at that token (uncapped by default) and the composed
 * row list shrinks to its content up to the same token (the default list cap when unset).
 * `stickyHeaderOffsetToken` names the viewer's page-mode header inset (default 0).
 */
export function delimitedGridStyles(maxHeightToken: CSSResult, stickyHeaderOffsetToken: CSSResult): CSSResult {
  return css`
  [part='base'],
  [part='body'],
  [part='sheet'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }
  [part='body'] {
    overflow-y: auto;
    overflow-x: hidden;
    max-block-size: var(${maxHeightToken}, none);
  }
  ${viewerFillStyles('[part="body"]', '[fill]:not([scroll-mode="page"])')}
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
  /* The body caps the vertical axis and the sheet owns horizontal overflow; both axes stay pinned
     non-visible because pinning only overflow-x forces overflow-y to auto (phantom scrollbar). */
  [part='sheet'] {
    overflow-x: auto;
    overflow-y: hidden;
  }
  [part='header-row'] {
    display: grid;
    min-inline-size: max-content;
    align-items: center;
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font-weight: var(--lr-font-weight-semibold);
    border-block-end: var(--lr-border-width-medium) solid var(--lr-color-border-subtle);
  }
  [part='cell'],
  lr-virtual-list::part(cell) {
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    ${tableColumnDivider}
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text);
  }
  /* Data rows render inside lr-virtual-list's shadow root, so ::part() reaches one boundary in. */
  lr-virtual-list::part(data-row) {
    display: grid;
    min-inline-size: max-content;
    align-items: center;
  }
  [part='header-row'] { flex-shrink: 0; }
  [part='rows'] {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
    min-inline-size: max-content;
  }
  [part='rows']::part(base) {
    block-size: auto;
    max-block-size: var(${maxHeightToken}, var(--lr-size-20rem));
    min-block-size: 0;
  }
  :host([scroll-mode='page']) :is([part='body'], [part='sheet']),
  :host([scroll-mode='page']) [part='rows']::part(base) {
    max-block-size: none;
    overflow: visible;
  }
  /* The page scrollport's top edge can sit under an app shell's own sticky bar, so page mode pins
     the header the viewer's offset token below it; a self-scrolling body pins at its own edge. */
  :host([scroll-mode='page']) [part='header-row'] {
    position: sticky;
    inset-block-start: var(${stickyHeaderOffsetToken}, 0);
    z-index: var(--lr-layer-content);
  }
`;
}

export interface TableCellHighlightOptions {
  /** Outline color: the viewer's own `var()` hook chain. */
  color: CSSResult;
  /** Padding of the nested action button (the highlighted cell itself has none). */
  padding: CSSResult;
  /** Outline offset; defaults to inset by the medium border width. */
  outlineOffset?: CSSResult;
  /** Sets `cursor: pointer` on the structural highlighted cell. */
  cellCursor?: boolean;
  /** Component tag without the prefix (for example `csv-viewer`), naming the action's state tokens. */
  tag: string;
}

/** Highlighted-cell outline and its nested action button, shared by the three table viewers. */
export function tableCellHighlightStyles({
  color,
  padding,
  outlineOffset = css`calc(-1 * var(--lr-border-width-medium))`,
  cellCursor = true,
  tag,
}: TableCellHighlightOptions): CSSResult {
  const hover = unsafeCSS(`--lr-${tag}-cell-action-hover-bg`);
  const active = unsafeCSS(`--lr-${tag}-cell-action-active-bg`);
  const cursor = cellCursor ? css`cursor: pointer;` : css``;
  return css`
  /* Body highlights render in lr-virtual-list's shadow root, so they use ::part(); a [data-active]
     selector cannot chain onto ::part(), so renderCell() sets a private active default inline and
     the public hook stays an inheritable input that wins over it. */
  /* no-hover-state: pointer feedback belongs to the nested [part='cell-highlight-action'], sized to
     cover this cell edge to edge, so a second treatment here would double-tint one gesture. */
  [part~='cell-highlight'],
  lr-virtual-list::part(cell-highlight) {
    outline: var(--lr-border-width-medium) solid ${color};
    outline-offset: ${outlineOffset};
    ${cursor}
    padding: 0;
  }
  [part='cell-highlight-action'],
  lr-virtual-list::part(cell-highlight-action) {
    all: unset;
    /* policy-allow(redundant-box-sizing): 'all: unset' above resets the shared border-box */
    box-sizing: border-box;
    display: block;
    inline-size: 100%;
    ${iconHitTarget}
    padding: ${padding};
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='cell-highlight-action']:hover,
  lr-virtual-list::part(cell-highlight-action):hover {
    background: var(${hover}, var(--lr-color-brand-quiet));
  }
  [part='cell-highlight-action']:active,
  lr-virtual-list::part(cell-highlight-action):active {
    background: var(${active}, ${activeFill('var(' + hover.cssText + ', var(--lr-color-brand-quiet))')});
  }
  [part='cell-highlight-action']:focus-visible,
  lr-virtual-list::part(cell-highlight-action):focus-visible {
    /* The action fills a clipping cell, so the ring is drawn fully inside it. */
    ${focusRingShorthandInsetOffset}
  }
  ${forcedColorsInteractiveOutline("[part='cell-highlight-action'], lr-virtual-list::part(cell-highlight-action)")}
  @media (forced-colors: active) {
    [part~='cell-highlight'],
    lr-virtual-list::part(cell-highlight) {
      outline-color: Highlight;
    }
  }
`;
}
