import { css } from 'lit';
import { forcedColorsHoverOutline } from '../../../internal/forced-colors.styles.js';
import { focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { blockHost, noticeText, tintedQuietText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    color: var(--lr-color-text);
    font-family: var(--lr-font);
  }
  [part='base'] {
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
  }
  /* Columns sit side by side and the board scrolls inline once they reach their minimum width.
     Each column spans the header row plus one row per lane through a subgrid, so lane cells line
     up across columns. */
  [part='board'] {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(var(--lr-kanban-column-min-inline-size, var(--lr-size-16rem)), 1fr);
    grid-template-rows: auto repeat(var(--_lr-kanban-lanes, 1), auto);
    gap: var(--lr-kanban-gap, var(--lr-space-s));
    overflow-x: auto;
    padding: var(--lr-focus-ring-width);
  }
  [part~='column'] {
    display: grid;
    grid-row: 1 / -1;
    grid-template-rows: subgrid;
    gap: var(--lr-kanban-gap, var(--lr-space-s));
    min-inline-size: 0;
    padding: var(--lr-kanban-column-padding, var(--lr-space-s));
    border-radius: var(--lr-kanban-column-radius, var(--lr-radius-container));
    background: var(--lr-kanban-column-bg, var(--lr-color-neutral-fill-quiet));
    /* Quiet counts, lane labels and empty text sit on the column fill, not the page surface. */
    ${tintedQuietText}
    outline: var(--lr-border-width-thin) solid transparent;
    outline-offset: calc(-1 * var(--lr-border-width-thin));
  }
  [part~='column-over-limit'] {
    outline-color: var(--lr-kanban-over-limit-border-color, var(--lr-color-danger));
  }
  [part='column-header'] {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  [part='column-label'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: break-word;
  }
  [part='column-count'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
  }
  [part~='column-over-limit'] [part='column-count'] {
    color: var(--lr-kanban-over-limit-color, var(--lr-color-danger-on-quiet));
  }
  [part='limit-status'] {
    padding-inline: var(--lr-space-xs);
    border-radius: var(--lr-radius-pill);
    font-size: var(--lr-font-size-sm);
    color: var(--lr-kanban-over-limit-color, var(--lr-color-danger-on-quiet));
    background: var(--lr-kanban-over-limit-bg, var(--lr-color-danger-fill-quiet));
  }
  [part='cell'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
  }
  [part='lane-label'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: break-word;
  }
  [part='cards'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-kanban-gap, var(--lr-space-s));
    margin: 0;
    padding: 0;
    list-style: none;
  }
  /* A windowed cell scrolls on its own; spacer rows stand in for the cards outside the window, and
     the inline padding leaves room for the focus ring of the cards it clips. */
  [part='cards'].windowed {
    display: block;
    max-block-size: var(--lr-kanban-cell-max-block-size, var(--lr-size-32rem));
    overflow-y: auto;
    padding-inline: var(--lr-focus-ring-width);
  }
  [part='cards'] > .spacer {
    display: block;
  }
  /* The spacer between the kept card and the window counts one gap less than there are. */
  [part='cards'].windowed > [part~='card'] + [part~='card'],
  [part='cards'].windowed > [part~='card'] + .spacer + [part~='card'] {
    margin-block-start: var(--lr-kanban-gap, var(--lr-space-s));
  }
  /* Not in a windowed cell, which measures its cards: this would give some a placeholder height. */
  [part='cards'].large > [part~='card']:not([data-grabbed]) {
    content-visibility: auto;
    contain-intrinsic-block-size: auto var(--lr-size-4rem);
  }
  [part~='card'] {
    --_lr-kanban-card-fill: var(--lr-kanban-card-bg, var(--lr-color-surface));
    --_lr-kanban-card-edge: var(--lr-kanban-card-border-color, var(--lr-color-border));
    contain: layout style;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-kanban-card-padding, var(--lr-space-s));
    border: var(--lr-border-width-thin) solid var(--_lr-kanban-card-edge);
    border-radius: var(--lr-kanban-card-radius, var(--lr-radius));
    background: var(--_lr-kanban-card-fill);
    cursor: grab;
    overflow-wrap: break-word;
    user-select: none;
    ${interactiveTransition}
  }
  /* no-pressed-state: a press on a card starts a drag, which the grabbed paint already shows. */
  [part~='card']:where(:not([part~='card-disabled'])):where(:not([data-grabbed])):hover {
    --_lr-kanban-card-fill: var(--lr-kanban-card-hover-bg, var(--lr-color-surface-raised));
  }
  [part~='card']:focus-visible {
    ${focusRing}
  }
  [part~='card'][data-grabbed] {
    --_lr-kanban-card-fill: var(--lr-kanban-card-grabbed-bg, var(--lr-color-brand-fill-quiet));
    --_lr-kanban-card-edge: var(--lr-kanban-card-grabbed-border-color, var(--lr-color-brand));
    box-shadow: var(--lr-shadow-s);
    cursor: grabbing;
  }
  [part~='card-disabled'] {
    cursor: default;
    opacity: var(--lr-opacity-disabled);
  }
  [part='content'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs, var(--lr-space-xs));
    min-inline-size: 0;
  }
  [part='card-description'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='empty'] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='limit'] {
    ${noticeText}
  }
  /* Narrow allocations stack the columns; lane labels inside each cell keep the lanes legible. */
  @container ${mediumContainerQuery} {
    [part='board'] {
      grid-auto-flow: row;
      grid-auto-columns: auto;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: none;
      overflow-x: visible;
    }
    [part~='column'] {
      grid-row: auto;
      grid-template-rows: none;
    }
  }
  ${forcedColorsHoverOutline("[part~='card']:where(:not([part~='card-disabled'])):where(:not([data-grabbed]))")}
  @media (forced-colors: active) {
    [part~='card-disabled'] {
      opacity: 1;
      color: GrayText;
      border-color: GrayText;
    }
    [part~='card'][data-grabbed] {
      border-color: Highlight;
      border-width: var(--lr-focus-ring-width);
    }
    [part~='column-over-limit'] {
      outline-color: Mark;
    }
  }
`;
