import { css } from 'lit';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsHoverOutline, forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import {
  activeFill,
  disclosureChevron,
  focusRing,
  focusRingInset,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { blockHost, inlineSizeContainer, noticeText } from '../../../internal/layout-fragments.styles.js';
import { nativeSelectOption } from '../../../internal/native-control-surface.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    color: var(--lr-color-text);
    font-family: var(--lr-font);
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='aggregation'],
  [part~='scroller'],
  [part~='zone-list'] {
    --_lr-pt-border: var(--lr-pivot-table-border-color, var(--lr-color-border-subtle));
    --_lr-pt-chip-active: ${activeFill('var(--lr-pivot-table-chip-hover-bg, var(--lr-color-surface-raised))')};
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    ${inlineSizeContainer}
  }
  [part='limit'],
  [part='empty'] {
    ${noticeText}
  }

  /* The table scrolls inside its own box on both axes, so a narrow allocation never widens the
     page, and the pinned header row and row-header column stay in view. */
  [part='scroller'] {
    min-inline-size: 0;
    max-block-size: var(--lr-pivot-table-max-block-size, none);
    overflow-x: auto;
    overflow-y: auto;
    border: var(--lr-border-width-thin) solid var(--_lr-pt-border);
    border-radius: var(--lr-radius-container);
    background: var(--lr-pivot-table-surface, var(--lr-color-surface));
  }
  [part='scroller']:focus-visible {
    ${focusRingInset}
  }
  [part='table'] {
    border-collapse: separate;
    border-spacing: 0;
    min-inline-size: 100%;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: var(--lr-pivot-table-cell-padding, var(--lr-space-xs) var(--lr-space-s));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-pivot-table-border-color, var(--lr-color-border-subtle));
    border-inline-end: var(--lr-border-width-thin) solid var(--lr-pivot-table-border-color, var(--lr-color-border-subtle));
    white-space: nowrap;
    background: var(--lr-pivot-table-surface, var(--lr-color-surface));
  }
  thead {
    position: sticky;
    inset-block-start: 0;
    z-index: calc(var(--lr-layer-content) + 2);
  }
  thead th,
  thead td {
    background: var(--lr-pivot-table-header-bg, var(--lr-color-surface-raised));
    font-weight: var(--lr-font-weight-semibold);
    text-align: center;
  }
  [part='row-fields-header'],
  [part~='measure-header'] {
    text-align: end;
  }
  [part='row-fields-header'],
  [part='corner'] {
    text-align: start;
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-normal);
  }
  /* The row-header column pins to the inline-start edge, above the scrolling cells. */
  [part~='row-header'],
  [part='corner'],
  [part='row-fields-header'] {
    position: sticky;
    inset-inline-start: 0;
    z-index: var(--lr-layer-content);
  }
  thead [part='corner'],
  thead [part='row-fields-header'] {
    z-index: calc(var(--lr-layer-content) + 3);
  }
  [part~='row-header'] {
    padding-inline-start: calc(var(--lr-space-s) + var(--_lr-pivot-depth, 0) * var(--lr-pivot-table-indent, var(--lr-space-m)));
    text-align: start;
    font-weight: var(--lr-font-weight-normal);
    background: var(--lr-pivot-table-header-bg, var(--lr-color-surface-raised));
  }
  [part~='row-group'] > [part~='row-header'],
  [part~='row-header-total'] {
    font-weight: var(--lr-font-weight-semibold);
  }
  [part~='cell'] {
    text-align: end;
  }
  [part~='cell-total'],
  [part~='row-total'] > [part~='row-header'],
  [part~='column-header-total'],
  [part~='column-header-subtotal'] {
    background: var(--lr-pivot-table-total-bg, var(--lr-color-neutral-fill-quiet));
    font-weight: var(--lr-font-weight-semibold);
  }

  /* Disclosure and sort controls: text buttons sized to the shared hit area. */
  [part='toggle'],
  [part='sort-button'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-2xs, var(--lr-space-xs));
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    margin-block: calc(-1 * var(--lr-space-xs));
    padding: 0 var(--lr-space-2xs, var(--lr-space-xs));
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='sort-button'] {
    inline-size: 100%;
    justify-content: flex-end;
  }
  [part='toggle']:hover,
  [part='sort-button']:hover {
    background: var(--lr-pivot-table-control-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='toggle']:active,
  [part='sort-button']:active {
    background: ${activeFill('var(--lr-pivot-table-control-hover-bg, var(--lr-color-brand-quiet))')};
  }
  [part='toggle']:focus-visible,
  [part='sort-button']:focus-visible {
    ${focusRingInset}
  }
  ${disclosureChevron({
    glyph: "[part='toggle-icon']",
    expanded: "[part='toggle-icon'][data-expanded]",
    collapsedRtl: ":host(:dir(rtl)) [part='toggle-icon']:not([data-expanded])",
  })}
  [part='toggle-icon'] svg,
  [part='sort-icon'] svg {
    display: block;
  }
  [part='sort-icon'] {
    display: inline-flex;
    color: var(--lr-color-text-quiet);
  }
  [part='sort-icon'][data-dir='asc'] {
    transform: rotate(-90deg);
    color: inherit;
  }
  [part='sort-icon'][data-dir='desc'] {
    transform: rotate(90deg);
    color: inherit;
  }
  /* A leaf label sits where a group label does: an invisible chevron holds the glyph's place. */
  [part='row-label'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-2xs, var(--lr-space-xs));
    padding-inline-start: var(--lr-space-2xs, var(--lr-space-xs));
  }
  .indent {
    display: inline-flex;
    visibility: hidden;
  }

  /* Field builder: one labelled row per area, chips wrapping inside it. */
  [part='builder'] {
    position: relative;
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--lr-space-xs) var(--lr-space-s);
    align-items: center;
  }
  /* Each area is a real box (it can be styled and hit-tested) spanning both builder columns. */
  [part~='zone'] {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    gap: inherit;
    align-items: center;
    border-radius: var(--lr-radius);
    ${interactiveTransition}
  }
  [part='zone-label'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='zone-list'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    margin: 0;
    padding: var(--lr-space-2xs, var(--lr-space-xs));
    list-style: none;
    border: var(--lr-border-width-thin) dashed var(--_lr-pt-border);
    border-radius: var(--lr-radius);
    ${interactiveTransition}
  }
  [part='zone-empty'] {
    align-self: center;
    padding-inline: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    pointer-events: none;
  }
  [part~='zone-drop-target'] {
    background: var(--lr-pivot-table-zone-drop-bg, var(--lr-color-brand-quiet));
  }
  [part~='zone-drop-target'] [part='zone-list'] {
    background: var(--lr-pivot-table-zone-drop-bg, var(--lr-color-brand-quiet));
    border-style: solid;
    border-color: var(--lr-color-brand);
  }
  [part~='chip'] {
    --_lr-pivot-chip-fill: var(--lr-pivot-table-chip-bg, var(--lr-color-surface));
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    max-inline-size: 100%;
    padding: 0 var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-pill);
    background: var(--_lr-pivot-chip-fill);
    cursor: grab;
    user-select: none;
    /* A touch or pen press on a chip drags it; without this the browser pans and cancels the drag. */
    touch-action: none;
    overflow-wrap: break-word;
    ${interactiveTransition}
  }
  /* no-pressed-state: a press on a chip starts a drag, which the dragging paint already shows. */
  /* A dragged chip keeps its dragging fill under the pointer. */
  [part~='chip']:not([part~='chip-dragging']):hover {
    --_lr-pivot-chip-fill: var(--lr-pivot-table-chip-hover-bg, var(--lr-color-surface-raised));
  }
  [part~='chip']:focus-visible {
    ${focusRing}
  }
  [part~='chip-dragging'] {
    --_lr-pivot-chip-fill: var(--lr-pivot-table-chip-dragging-bg, var(--lr-color-brand-fill-quiet));
    border-color: var(--lr-color-brand);
    cursor: grabbing;
  }
  [part='chip-label'] {
    min-inline-size: 0;
  }
  [part='aggregations'] {
    grid-column: -2 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs) var(--lr-space-s);
    min-inline-size: 0;
  }
  [part='aggregation-field'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-xs);
    max-inline-size: 100%;
  }
  [part='aggregation-label'] {
    min-inline-size: 0;
    overflow-wrap: break-word;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='aggregation'] {
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
    color: inherit;
    font: inherit;
    font-size: var(--lr-font-size-sm);
    ${interactiveTransition}
  }
  ${nativeSelectOption("[part='aggregation']")}
  [part='aggregation']:hover {
    background: var(--lr-pivot-table-chip-hover-bg, var(--lr-color-surface-raised));
  }
  [part='aggregation']:active {
    background: var(--_lr-pt-chip-active);
  }
  [part='aggregation']:focus-visible {
    ${focusRing}
  }
  /* Narrow allocations stack each area's label above its chips. */
  @container ${mediumContainerQuery} {
    [part='builder'] {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (forced-colors: active) {
    [part~='measure-header-sorted'],
    [part~='chip-dragging'],
    [part~='zone-drop-target'] [part='zone-list'] {
      ${focusRingInset}
      outline-color: Highlight;
    }
    [part~='chip'] {
      border-color: CanvasText;
    }
  }
  ${forcedColorsInteractiveOutline("[part='toggle'], [part='sort-button'], [part='aggregation']")}
  ${forcedColorsHoverOutline("[part~='chip']:not([part~='chip-dragging'])")}
`;
