import { activeFill, focusRing, focusRingInset, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    block-size: var(--lr-canvas-reserved-height, var(--lr-size-24rem));
    /* Capture the shared host setting before composed Lyra hosts establish their own fallback. */
    --_lr-knowledge-graph-explorer-detail-clamp: var(
      --lr-popover-viewport-clamp
    );
  }
  :host([fill]) {
    block-size: 100%;
    min-block-size: 0;
  }
  :host([fill]) [part='graph'] {
    flex: 1 1 0;
    block-size: auto;
    min-block-size: 0;
  }
  /* Makes an explicit host height actually bound the explorer. Without this chain the column sized
     itself from content alone -- chiefly the composed graph's intrinsic svg/canvas aspect ratio --
     so a host height left a dead gap or was overflowed. Same block-size: 100% propagation
     lr-multi-split and lr-widget use; min-block-size: 0 lets the graph shrink past its intrinsic
     size rather than forcing the column taller than its allocation. Once the results and the graph
     reach their floors below, the column scrolls instead of squeezing either away. */
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    block-size: 100%;
    min-block-size: 0;
    overflow-x: clip;
    overflow-y: auto;
  }
  /* Only the results and the graph give up space; other rows keep their content size. */
  [part='base'] > * {
    flex-shrink: 0;
  }
  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-knowledge-graph-explorer-toolbar-gap, var(--lr-space-s));
    padding: var(--lr-knowledge-graph-explorer-toolbar-padding, 0);
    background: var(--lr-knowledge-graph-explorer-toolbar-bg, transparent);
    border: var(--lr-knowledge-graph-explorer-toolbar-border, 0);
    border-block-end: var(--lr-knowledge-graph-explorer-toolbar-border-block-end, var(--lr-knowledge-graph-explorer-toolbar-border, 0));
    border-radius: var(--lr-knowledge-graph-explorer-toolbar-radius, 0);
  }
  [part='search'] {
    flex: 1 1 var(--lr-size-12rem);
    min-inline-size: 0;
    --lr-input-fill: var(--lr-knowledge-graph-explorer-search-bg);
    --lr-input-border-color: var(--lr-knowledge-graph-explorer-search-border-color);
    --lr-input-padding-inline: var(--lr-knowledge-graph-explorer-search-padding-inline);
    --lr-input-padding-block: var(--lr-knowledge-graph-explorer-search-padding-block);
    --lr-input-radius: var(--lr-knowledge-graph-explorer-search-radius);
  }
  [part='source-clear'] {
    ${iconHitTarget}
    padding: var(--lr-space-2xs) var(--lr-space-s);
    font: inherit;
    color: var(--lr-color-text);
    background: var(--lr-color-surface-raised);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='source-clear']:hover { background: var(--lr-knowledge-graph-explorer-source-action-hover-bg, var(--lr-color-brand-quiet)); }
  /* Pressed mixes from the configured hover fill, so a retinted hover keeps its hue while held. */
  [part='source-clear']:active { background: ${activeFill('var(--lr-knowledge-graph-explorer-source-action-hover-bg, var(--lr-color-brand-quiet))')}; }
  [part='source-clear']:focus-visible { ${focusRing} }
  [part='source-status'] { overflow-wrap: anywhere; margin-block: var(--lr-space-xs); }
  [part='search-results'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-size-2px);
    flex-shrink: 1;
    /* One result row stays visible however little room is left. */
    min-block-size: var(--lr-icon-button-size);
    max-block-size: var(--lr-size-12rem);
    overflow-y: auto;
    overflow-x: clip;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
  }
  [part='search-result'] {
    display: block;
  }
  [part='search-result'] button {
    display: block;
    inline-size: 100%;
    ${iconHitTarget}
    text-align: start;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: none;
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    overflow-wrap: anywhere;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='search-result'] button:hover {
    background: ${hoverFill('transparent')};
  }
  [part='search-result'] button:active {
    background: ${activeFill('transparent')};
  }
  [part='search-result'] button:focus-visible {
    ${focusRingInset}
  }
  [part='search-empty'] {
    padding: var(--lr-space-xs) var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='pinned'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
  }
  [part='pinned-heading'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  /* Type filters are a consumer-data-driven list (nodeTypes) with no library-imposed size limit;
     uncapped it floors at full content height (browser-default flex-item min-height: auto) and
     starves 100% of the shrinkage onto [part='graph'] below, the part set up to shrink. Same
     max-block-size + overflow-y pattern as [part='search-results'] above. */
  [part='legend'] {
    flex: 0 1 auto;
    max-block-size: var(--lr-size-12rem);
    overflow-y: auto;
    overflow-x: clip;
  }
  /* The row's own explicit block-size below is the reservation contract itself (host/graph
     height, or an author --lr-canvas-reserved-height) -- flex-grow: 0 keeps it AT that size
     instead of stretching into whatever the toolbar, search results, pinned row and path strip
     leave over; flex-shrink: 1 still lets it shrink below that reservation when the host is too
     short to fit it, down to a usable floor (or the whole reservation, when that is smaller).
     block-size mirrors graph.styles.ts's own host rule: --_lr-graph-requested-height (set from the
     normalized height property, see willUpdate()) is the private fallback beneath the
     author-facing --lr-canvas-reserved-height, so an explicit outer reservation still wins. */
  [part='graph'] {
    display: block;
    inline-size: 100%;
    flex: 0 1 auto;
    min-block-size: min(
      var(--lr-size-6rem),
      var(--lr-canvas-reserved-height, var(--_lr-graph-requested-height, var(--lr-size-24rem)))
    );
    block-size: var(
      --lr-canvas-reserved-height,
      var(--_lr-graph-requested-height, var(--lr-size-24rem))
    );
  }
  [part='detail-popover'] {
    position: absolute;
  }
  [part='detail-popover']:not(:defined) {
    display: none;
  }
  [part='detail-card'] {
    max-inline-size: min(
      var(--_lr-knowledge-graph-explorer-detail-clamp),
      var(--lr-size-24rem)
    );
  }
  [part='input-limit'],
  [part='details-limit'],
  [part='search-limit'],
  p[part='path'] {
    ${noticeText}
  }
  /* Forced colours replace the hover and pressed fills with the system background, so pointer
     feedback on the explorer's own buttons becomes a system outline the focus ring still outranks. */
  @media (forced-colors: active) {
    :is([part='source-clear'], [part='search-result'] button):is(:hover, :active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
