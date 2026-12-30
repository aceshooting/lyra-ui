import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='source-summary'], [part='source-status'] {
    margin-block: var(--lr-space-xs);
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
  }
  [part='source-retry'] {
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
  [part='source-retry']:hover { background: var(--lr-color-brand-quiet); }
  [part='source-retry']:active { background: ${activeFill('var(--lr-color-brand-quiet)')}; }
  [part='source-retry']:focus-visible { ${focusRing} }
  [data-source-key] { min-inline-size: 0; overflow-wrap: anywhere; }
  /* Every row rule below has an lr-virtual-list::part(x) twin because rows render through two
     paths: at or below virtualize-at, renderNeighborRow()'s result lands in this component's own
     shadow root and the plain [part=] selector matches; above it, the same content becomes
     <lr-virtual-list>'s .renderItem and lands in *its* shadow root, which only ::part() reaches.
     Dropping either unstyles one path.

     [part='row'] is the one name shared with lr-virtual-list's own per-row wrapper -- hence
     renderItem returns only the row's *content*: a nested second part="row" would match ::part(row)
     too (part~= semantics, any depth), doubling this rule's padding and divider border on every
     virtualized row. */
  [part='row'],
  lr-virtual-list::part(row) {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    padding-block: var(--lr-space-xs);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }
  [part='node-label'],
  lr-virtual-list::part(node-label) {
    flex: 1 1 auto;
    overflow-wrap: anywhere;
    display: flex;
    align-items: baseline;
    gap: var(--lr-space-xs);
    ${iconHitTarget}
    padding: var(--lr-size-2px) 0;
    border: none;
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    text-align: start;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='node-label']:focus-visible,
  lr-virtual-list::part(node-label):focus-visible {
    ${focusRing}
  }
  [part='node-label']:hover,
  lr-virtual-list::part(node-label):hover {
    background: var(--lr-neighbor-list-node-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='node-label']:active,
  lr-virtual-list::part(node-label):active {
    background: ${activeFill('var(--lr-neighbor-list-node-hover-bg, var(--lr-color-brand-quiet))')};
  }
  [part='direction'],
  lr-virtual-list::part(direction) {
    display: inline-flex;
    /* The icon stands on the text's baseline; lower it to the middle of the letters. */
    translate: 0 calc(var(--lr-size-1em) * 0.2);
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
  }
  /* Outgoing points toward the neighbour, which follows the relation in reading order. */
  :host(:dir(rtl)) [part='direction'],
  :host(:dir(rtl)) lr-virtual-list::part(direction) {
    transform: scaleX(-1);
  }
  [part='relation'],
  lr-virtual-list::part(relation) {
    flex: 0 1 auto;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
  }
  [part='node-meta'],
  lr-virtual-list::part(node-meta) {
    /* A flex item's default min-inline-size is auto, a content-based minimum. Where the host's
       width resolves intrinsically (as a flex/grid item -- a common sidebar/detail-panel layout)
       rather than against a definite available width, that minimum -- node-meta's nowrap text --
       propagates up through row and host and grows the layout past its container instead of
       eliding. Pinning it to 0 keeps node-meta and its containers out of that contribution, so
       overflow/text-overflow can clip. */
    min-inline-size: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='expand-button'],
  lr-virtual-list::part(expand-button) {
    flex: 0 0 auto;
    display: inline-flex;
    /* Give the icon button the shared minimum interactive target size. */
    ${iconHitTarget}
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: var(--lr-color-text-quiet);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
    ${iconCentring}
  }
  [part='expand-button']:hover,
  lr-virtual-list::part(expand-button):hover {
    background: ${hoverFill('transparent')};
  }
  [part='expand-button']:active,
  lr-virtual-list::part(expand-button):active {
    background: ${activeFill('transparent')};
  }
  [part='expand-button']:focus-visible,
  lr-virtual-list::part(expand-button):focus-visible {
    ${focusRing}
  }
  /* Virtualized, the groups property's relation headers render through lr-virtual-list's own
     "group" part (re-exported here as "group-header"), not this component's [part='group-header'],
     so both need the same presentation or the headers change the moment the list crosses
     virtualize-at. Only typography is shared: virtual-list positions and inline-pads its own
     labels. */
  [part='group-header'],
  lr-virtual-list::part(group) {
    padding-block: var(--lr-space-xs);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-semibold);
    text-transform: uppercase;
  }
  [part='limit'] {
    ${noticeText}
  }
  /* Forced colours replace the hover and pressed fills with the system background, so pointer
     feedback on every row action and the retry action becomes a system outline the focus ring
     still outranks. */
  @media (forced-colors: active) {
    :is([part='node-label'], [part='expand-button'], [part='source-retry']):is(:hover, :active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    /* Only user-action pseudo-classes may follow ::part(), so the virtualized twins list each one. */
    lr-virtual-list::part(node-label):hover,
    lr-virtual-list::part(expand-button):hover {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    lr-virtual-list::part(node-label):active,
    lr-virtual-list::part(expand-button):active {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    /* Same specificity as the pointer outlines above, so declared after them the focus ring still
       outranks hover and press on a virtualized row, as :not(:focus-visible) does on a plain one. */
    lr-virtual-list::part(node-label):focus-visible,
    lr-virtual-list::part(expand-button):focus-visible {
      ${focusRing}
    }
  }
`;
