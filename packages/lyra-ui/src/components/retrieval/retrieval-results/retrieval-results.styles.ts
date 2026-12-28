import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='error'] {
    padding: var(--lr-space-m);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  /* Two rendering paths, one presentation. Ungrouped and below 'virtualize-at', rows commit into
     this component's own shadow root and a plain [part~='x'] selector matches. Grouped mode, and
     any list past the threshold, virtualize: the same template becomes <lr-virtual-list>'s
     .renderItem and Lit commits it in *its* shadow root, so every row-level part also needs
     lr-virtual-list::part(x), which crosses that one boundary. Pairing follows
     <lr-ingestion-queue>'s own dual-path rows.

     Both flat and virtualized rows draw one full-width separator below the chunk and any trailing
     metadata. The nested <lr-chunk-inspector>'s own chunk divider is suppressed in both paths so
     rows never stack two parallel borders. */
  [part='row'],
  lr-virtual-list::part(row) {
    display: flex;
    align-items: flex-start;
    gap: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    padding-block: var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  lr-chunk-inspector::part(chunk),
  lr-virtual-list::part(chunk) {
    border-block-end: none;
  }
  /* The group header is <lr-virtual-list>'s own "group" part -- this component passes .groups, not
     a renderGroup callback -- re-exported here as "group-header". The list already gives it the
     surface/quiet/semibold treatment but has no opinion on the boundary to the first row beneath
     it, which this component draws with the same separator its rows use. */
  lr-virtual-list::part(group) {
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part~='select'],
  lr-virtual-list::part(select) {
    flex: 0 0 auto;
    margin-block-start: var(--lr-space-2xs);
  }
  [part~='row-body'],
  lr-virtual-list::part(row-body) {
    flex: 1 1 auto;
    min-inline-size: 0;
    /* A border rather than a background-color change: this row's text -- the nested
       lr-chunk-inspector's quiet-toned score in particular -- is sized and colored for the page's
       default surface, and a tinted background can drop it below the required contrast ratio. */
    border-inline-start: var(--lr-retrieval-results-selected-width, var(--lr-space-2xs)) solid transparent;
    padding-inline-start: var(--lr-space-xs);
  }
  /* A second part token rather than the row's data-selected attribute: Shadow Parts forbids an
     attribute selector after ::part(), so ::part(row-body)[data-selected] is invalid CSS and the
     rule would drop entirely while virtualized. data-selected stays on the element for consumers
     selecting within their own tree. */
  [part~='row-body-selected'],
  lr-virtual-list::part(row-body-selected) {
    border-inline-start-color: var(--lr-retrieval-results-selected-border-color, var(--lr-color-brand));
  }
  [part~='metadata'],
  lr-virtual-list::part(metadata) {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs) var(--lr-space-s);
    margin: var(--lr-space-2xs) 0 0;
    padding: 0;
    font-size: var(--lr-font-size-2xs);
    color: var(--lr-color-text-quiet);
  }
  [part~='metadata-entry'],
  lr-virtual-list::part(metadata-entry) {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs);
  }
  /* The <dt>/<dd> carry their own part names: ::part() matches one element and takes no descendant
     combinator -- ::part(metadata-entry) dt reaches nothing. */
  [part~='metadata-term'],
  lr-virtual-list::part(metadata-term) {
    /* The key keeps its width beside a long value; only one wider than the row breaks, and the
       value then moves below it. */
    flex-shrink: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-weight: var(--lr-font-weight-medium);
  }
  [part~='metadata-value'],
  lr-virtual-list::part(metadata-value) {
    flex: 1 1 0;
    margin: 0;
    overflow-wrap: anywhere;
  }
  [part='load-more-row'] {
    display: flex;
    justify-content: center;
    padding: var(--lr-space-s);
  }
  [part='load-more'] {
    ${iconHitTarget}
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-brand);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    padding: var(--lr-space-2xs) var(--lr-space-m);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='load-more']:hover {
    background: var(--lr-color-brand-quiet);
  }
  [part='load-more']:active {
    background: ${activeFill('var(--lr-color-brand-quiet)')};
  }
  [part='load-more']:focus-visible {
    ${focusRing}
  }
  [part='empty'],
  [part='spinner'] {
    padding: var(--lr-space-l);
  }
  [part='limit'] {
    margin: 0;
    padding: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }
  [part='source-status'], [part='source-selection-status'] {
    margin: 0;
    padding: var(--lr-space-s);
    overflow-wrap: anywhere;
  }
  [part='source-pagination'] {
    display: block;
    min-inline-size: 0;
    padding: var(--lr-space-s);
  }
  ${outlinedActionStyles(":is([part='source-retry'], [part='source-selection-retry'])", {
    padding: 'var(--lr-space-xs) var(--lr-space-s)',
  })}
  ${forcedColorsInteractiveOutline("[part='load-more']")}
`;
