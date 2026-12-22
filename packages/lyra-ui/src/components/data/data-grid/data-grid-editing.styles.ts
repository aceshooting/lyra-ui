import type { CSSResult } from 'lit';
import type { DataGridEditingKit } from './data-grid-editing-kit.js';

let cached: CSSResult | undefined;

/**
 * Editing and cell-range styles, adopted into the grid's shadow root by the lazily loaded editing
 * controller, so a read-only grid never carries them. They read the private custom properties the
 * grid's own stylesheet declares on its host, and take `css` and the shared fragments from the grid
 * so this chunk imports nothing the grid already loaded.
 */
export function editingStyles({ css, activeTint, focusRingOffsetInsetOffset, formControlTouchFontFloor }: DataGridEditingKit): CSSResult {
  cached ??= css`
    /* Cell ranges paint as an inset layer over whatever fill the cell already has (stripe, selected
       row, the opaque base of a pinned cell), so the range never hides row state or lets scrolled
       content show through a sticky cell. */
    [part~="cell-selected"] {
      box-shadow: inset 0 0 0 100vmax var(
        --lr-data-grid-cell-range-bg,
        ${activeTint('var(--accent-color, var(--_lr-data-grid-accent-color))')}
      );
    }

    /* A pointer drag across cells selects cells, not text. */
    [part="body"][data-cell-dragging] {
      user-select: none;
    }

    [part~="cell-editing"] {
      flex-wrap: wrap;
      align-content: center;
      row-gap: var(--lr-space-2xs);
      padding-block: var(--lr-space-2xs);
    }

    [part="cell-editor"] {
      box-sizing: border-box;
      flex: 1 1 0;
      inline-size: 100%;
      min-inline-size: 0;
      min-block-size: calc(var(--row-height, var(--_lr-data-grid-row-height)) - var(--lr-space-xs));
      margin: 0;
      padding-inline: var(--lr-space-xs);
      border: var(--border-width, var(--lr-border-width-thin)) solid var(--border-color, var(--lr-color-border));
      border-radius: var(--border-radius, var(--lr-radius));
      background: var(--background-color, var(--lr-color-surface));
      color: inherit;
      font: inherit;
      transition: var(--lr-transition-interactive);
    }

    select[part="cell-editor"] option {
      background: var(--background-color, var(--_lr-data-grid-background-color));
      color: var(--text-color, var(--_lr-data-grid-text-color));
    }

    [part="cell-editor"]:hover {
      border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
      background: var(--_lr-data-grid-control-hover-fill);
    }

    [part="cell-editor"]:active {
      border-color: var(--accent-color, var(--_lr-data-grid-accent-color));
      background: var(--_lr-data-grid-control-active-fill);
    }

    [part="cell-editor"]:focus-visible {
      outline: var(--focus-ring, var(--_lr-data-grid-focus-ring));
      ${focusRingOffsetInsetOffset}
    }

    [part="cell-editor"][aria-invalid="true"] {
      border-color: var(--lr-data-grid-cell-invalid-color, var(--lr-color-danger));
    }

    [part="cell-editor-error"] {
      display: block;
      flex: 1 0 100%;
      color: var(--lr-data-grid-cell-invalid-color, var(--lr-color-danger));
      font-size: var(--lr-font-size-sm);
      white-space: normal;
    }

    @media (forced-colors: active) {
      [part~="cell-selected"] {
        box-shadow: none;
        outline: var(--lr-border-width-medium) solid Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
      [part="cell-editor"]:hover:not(:focus-visible) {
        outline: var(--lr-border-width-thin) solid Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-thin));
      }
      [part="cell-editor"]:active:not(:focus-visible) {
        outline: var(--lr-border-width-medium) double Highlight;
        outline-offset: calc(-1 * var(--lr-border-width-medium));
      }
    }

    ${formControlTouchFontFloor(css`[part="cell-editor"]`)}
  `;
  return cached;
}
