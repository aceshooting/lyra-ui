import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { nativeSearchStyles } from '../../../internal/native-search.styles.js';
import { activeFill, disabledControl, focusRingInset, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { css, type CSSResultGroup } from 'lit';

export const styles: CSSResultGroup = [
  css`
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    block-size: 100%;
    min-block-size: 0;
  }
  [part='search-field'] {
    position: relative;
    display: flex;
    min-inline-size: 0;
    --_search-end-padding: calc(var(--lr-icon-button-size) + var(--lr-space-2xs));
  }
  /* On the parts too, so a token set through ::part() counts there. */
  [part~='search-field'],
  [part~='search'] {
    --_search-height: max(var(--lr-icon-button-size), var(--lr-node-palette-search-min-height, var(--lr-input-control-height, var(--lr-input-control-min-height, var(--lr-form-control-height, var(--lr-icon-button-size))))));
    --_search-padding-block: var(--lr-node-palette-search-padding-block, var(--lr-input-padding-block, var(--lr-form-control-padding-block, var(--lr-space-xs))));
    --_search-padding-inline: var(--lr-node-palette-search-padding-inline, var(--lr-input-padding-inline, var(--lr-form-control-padding-inline, var(--lr-space-s))));
    --_search-radius: var(--lr-node-palette-search-radius, var(--lr-input-radius, var(--lr-form-control-radius, var(--lr-radius))));
    --_search-font-size: var(--lr-node-palette-search-font-size, var(--lr-input-font-size, var(--lr-form-control-font-size, inherit)));
  }
`,
  nativeSearchStyles,
  css`  [part='list'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-size-2px);
    overflow-y: auto;
    overflow-x: clip;
    min-inline-size: 0;
    flex: 1 1 auto;
    min-block-size: 0;
  }
  [part='group-header'] {
    padding: var(--lr-space-2xs) var(--lr-space-s);
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-medium);
    color: var(--lr-color-text-quiet);
    text-transform: uppercase;
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='item'] {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    row-gap: var(--lr-size-2px);
    ${iconHitTarget}
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-radius: var(--lr-radius);
    cursor: grab;
    ${interactiveTransition}
  }
  [part='item'][aria-disabled='true'] {
    ${disabledControl}
  }
  /* :where() zeroes the wrapped attribute-selector and pseudo-class, leaving :hover/:focus-visible
     alone at (0,1,0). Unwrapped, [part='item']:not([aria-disabled='true']):hover is (0,3,0) and
     out-ranks the source-later :active rule below, leaving a dragged item with no pressed fill. */
  /* --lr-color-neutral-fill-quiet, not --lr-color-border: a draggable palette item's own
     hover/press fill is a neutral tint on top of the surface it sits on, not a border color
     borrowed as a fill -- the same class of fix as this release's lr-avatar/lr-skeleton/lr-empty
     sweep. */
  :where([part='item']):hover:where(:not([aria-disabled='true'])),
  :where([part='item']):focus-visible:where(:not([aria-disabled='true'])) {
    background: var(--lr-node-palette-item-hover-bg, var(--lr-color-neutral-fill-quiet));
  }
  /* These items are drag sources (cursor: grab above), so the press is the moment the drag starts:
     deeper fill plus the grabbing cursor. Same :where() shape as the hover rule, so the two tie at
     (0,1,0) and source order hands this one the press. */
  :where([part='item']):active:where(:not([aria-disabled='true'])) {
    background: ${activeFill('var(--lr-node-palette-item-hover-bg, var(--lr-color-neutral-fill-quiet))')};
    cursor: grabbing;
  }
  [part='item']:focus-visible {
    ${focusRingInset}
  }
  [part='item-icon'] {
    grid-column: 1;
    grid-row: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: var(--lr-size-1-25rem);
    margin-inline-end: var(--lr-space-xs);
  }
  /* The icon spans the description row only when one renders; otherwise an empty implicit row
     would take a share of the row's free space and pull the label above the icon's centre. */
  [part='item']:has(> [part='item-description']) > [part='item-icon'] {
    grid-row: 1 / span 2;
  }
  [part='item-label'],
  [part='item-description'] {
    grid-column: 2;
  }
  [part='item-label'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-weight: var(--lr-font-weight-medium);
  }
  [part='item-description'] {
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='empty'] {
    padding: var(--lr-space-m);
    color: var(--lr-color-text-quiet);
    text-align: center;
  }
  ${forcedColorsInteractiveOutline("[part='item']:not([aria-disabled='true'])")}
`,
];
