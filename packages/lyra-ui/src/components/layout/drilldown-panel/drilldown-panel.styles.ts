import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { focusRingInset } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    overflow-wrap: break-word;
  }
  [part="base"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-drilldown-panel-gap, var(--lr-space-m));
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  /* no-hover-state: the surface takes focus only by script, when a focused breadcrumb path is
     cleared, and is not a pointer target. The ring stays inside it so an ancestor cannot clip it. */
  [part="base"]:focus-visible {
    ${focusRingInset}
  }
  [part="breadcrumb"] {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  lr-breadcrumb-item {
    /* The private default behind the item's public colour, so a consumer --lr-breadcrumb-item-color
       on this panel or an ancestor still wins. */
    --_lr-breadcrumb-item-color: var(--lr-color-brand);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="content"] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="tabs"] {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="category"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-drilldown-panel-category-gap, var(--lr-space-s));
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }
  [part="evidence-item"],
  [part="document-item"],
  [part="entity-item"] {
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="pagination"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-drilldown-panel-pagination-gap, var(--lr-space-xs));
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="pagination-summary"] {
    flex: 1 1 var(--lr-size-12rem);
    min-inline-size: 0;
  }
  [part="limit"] {
    min-inline-size: 0;
    max-inline-size: 100%;
    margin: 0;
    color: var(--lr-color-text-quiet);
  }
  ::slotted([slot="runs"]) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: break-word;
  }
`;
