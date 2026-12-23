import { css, unsafeCSS } from 'lit';
import { tag } from '../../../internal/prefix.js';
import { visuallyHidden } from '../../../internal/a11y.js';
import { raiseWhileOverlayOpen } from '../../../internal/open-overlay-raise.styles.js';
import { focusRingInwardOffset } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    /* Consumer-tunable viewport height, same pattern as --lr-chart-height -- a virtualized list
       needs a bounded scroll extent, not a collapse to 0. */
    --_lr-virtual-list-height: var(--lr-size-24rem);
  }
  [part="base"] {
    position: relative;
    min-inline-size: 0;
    block-size: var(--lr-virtual-list-height, var(--_lr-virtual-list-height));
    /* Rows inherit overflow-wrap: anywhere below; content opting out with white-space: nowrap
       stays reachable through this scrollport. */
    overflow-x: auto;
    overflow-y: auto;
    /* A fast fling must not scroll the page behind this list at either end. */
    overscroll-behavior: contain;
    /* Opt-in theme-level scrollbar hooks -- each reads --lr-theme-scrollbar-* directly, with this
       viewport's own previous literal ('auto') as the fallback, so a consumer who never sets the
       --lr-theme-* input on an ancestor sees no change. */
    scrollbar-width: var(--lr-theme-scrollbar-width, auto);
    scrollbar-gutter: var(--lr-theme-scrollbar-gutter, auto);
    scrollbar-color: var(--lr-theme-scrollbar-color, auto);
  }
  /* An external scrollElement hands the scrollport to a consumer-owned ancestor: this element
     stops scrolling and grows to the list's whole virtual extent, so the ancestor's own scrollbar
     spans the full list and [part="sticky-group"] sticks to that ancestor's scrollport instead of
     this one. Horizontal scrolling of content that opted out of wrapping becomes the ancestor's job
     too, because CSS cannot leave one axis visible while the other scrolls. */
  [part="base"][data-external-scroll] {
    block-size: auto;
    overflow: visible;
  }
  /* [part="base"] carries tabindex="0" whenever it owns the scrollport, so mouse users need a hint
     it is interactive. A plain border color, not the focus ring's brand color, keeps the ring
     distinct; inward offset for the reason above. Suppressed under an external scrollElement, where
     the element is neither focusable nor scrollable and this outline would promise both. */
  /* no-pressed-state: the scroll port activates nothing, and :active matches the ancestors of
     whatever was pressed, so clicking any row would flash this outline around the entire list. */
  [part="base"]:hover {
    outline-width: var(
      --lr-virtual-list-hover-outline-width,
      var(--lr-theme-scroll-region-hover-outline-width, var(--lr-border-width-thin))
    );
    outline-style: var(--lr-virtual-list-hover-outline-style, solid);
    outline-color: var(
      --lr-virtual-list-hover-outline-color,
      var(--lr-theme-scroll-region-hover-outline-color, var(--lr-color-border-strong))
    );
    outline-offset: var(
      --lr-virtual-list-hover-outline-offset,
      calc(-1 * var(--lr-border-width-thin))
    );
  }
  /* After the hover rule so a hovered, keyboard-focused list keeps the full focus ring. */
  [part="base"]:focus-visible {
    /* Inward: the outward ring every other component uses is clipped along the scrolling edges by
       this element's own overflow:auto. */
    ${focusRingInwardOffset}
  }
  /* Under an external scrollElement this element is neither focusable nor scrollable (see the
     template), so the hover hint above would advertise an interactivity it no longer has. Only the
     style is reset: the three scoped hover custom properties stay inert rather than overridden, so a
     consumer theming them sees the same values return the moment the list owns its scrollport again. */
  /* no-pressed-state: this rule REMOVES the hover treatment rather than adding one, so there is no
     pointer feedback here for a pressed state to follow through on. */
  [part="base"][data-external-scroll]:hover {
    outline-style: none;
  }
  [part="spacer"] {
    position: relative;
    min-inline-size: 0;
    inline-size: 100%;
  }
  [part="row"] {
    position: absolute;
    inset-inline-start: 0;
    inset-block-start: 0;
    min-inline-size: 0;
    inline-size: 100%;
    box-sizing: border-box;
    /* Caller-supplied renderItem content: a wrapping opportunity keeps a long unbroken value from
       widening the list or staying at the fallback auto-row estimate. A consumer opts out with
       white-space: nowrap for horizontal scrolling. */
    overflow-wrap: anywhere;
    /* Row positions update via this transform on every scroll-driven re-render -- the compositor
       hint avoids a full repaint per frame, and style containment isolates recycled rows without
       hiding horizontal scrollable overflow from [part="base"]. */
    contain: style;
    will-change: transform;
    /* A row is a transformed box inside a clipping scroller, so an absolute overlay in it is always
       clipped: fixed (which escapes into the top layer) is the only default that works here. A
       private default tier behind --lr-positioning-strategy, so every authored value still wins. */
    --_lr-positioning-strategy-default: fixed;
  }
  slot[data-gallery-cell]::slotted(*) {
    box-sizing: border-box;
    block-size: 100%;
  }
  /* The row announced as current (aria-current) also paints a marker; set the token to transparent to opt out. */
  [part="row"][aria-current="true"] {
    background: var(--lr-virtual-list-active-row-bg, color-mix(in srgb, currentColor 8%, transparent));
  }
  /* Forced colors replace that tint with the page background. The row holds caller content with
     its own colours, so the current row gets a system-colour edge rather than a repainted fill. */
  @media (forced-colors: active) {
    [part="row"][aria-current="true"] {
      outline: var(--lr-border-width-medium) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
  /* will-change: transform makes each row its own stacking context and rows carry no z-index, so
     they paint in DOM order: anything overflowing a row (an lr-menu popup, a tooltip, an outward
     focus ring) paints under the following rows however high its own z-index, which only orders
     siblings within that row.

     lr-dropdown[open] joins :focus-within because a measurement/render pass after the menu moves
     focus can transiently drop focus to <body> with the fixed popup still open. The value matches
     [part='group'] below rather than exceeding it, so both share a layer and DOM order decides:
     groups render first, so an active row wins. */
  ${raiseWhileOverlayOpen('[part="row"]', 'var(--lr-layer-content)')}
  /* Engines without the native Popover API: a row holding an open dropdown stops being a
     containing block, so its fixed menu lays out against the viewport and the scroller no longer
     clips it. !important because the row offset is an inline transform, which outranks every
     normal stylesheet declaration. The row stays a stacking context (position + z-index), so it is
     raised to the popover layer: the menu now extends past the list, where later page content at a
     positive z-index would otherwise paint over it and take its clicks. */
  [part="base"][data-lr-no-top-layer] [part="row"]:has(${unsafeCSS(tag('dropdown'))}[open]) {
    transform: none !important;
    will-change: auto;
    inset-block-start: var(--_lr-virtual-list-row-offset);
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-popover));
  }
  /* Callback content stamped into this shadow root can opt into these generic mark/link hooks. */
  [part="row"] [data-lr-virtual-list-mark] mark {
    background: var(
      --lr-virtual-list-row-mark-bg,
      revert
    );
    color: var(
      --lr-virtual-list-row-mark-color,
      revert
    );
    border-radius: var(
      --lr-virtual-list-row-mark-radius,
      0
    );
    padding: var(--lr-virtual-list-row-mark-padding, 0);
  }
  [part="row"] [data-lr-virtual-list-link] a:where(:any-link) {
    color: var(--lr-virtual-list-row-link-color, revert);
  }
  [part="group"] {
    position: absolute;
    inset-inline: 0;
    inset-block-start: 0;
    z-index: var(--lr-layer-content);
    padding: var(--lr-space-xs) var(--lr-space-s);
    background: var(--lr-color-surface);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-size-0-875em);
    font-weight: var(--lr-font-weight-semibold);
    pointer-events: none;
  }
  /* Pinned copy of the group the viewport is inside. position: sticky is inert on the group markers
     and rows -- they are absolutely positioned and transform-offset by the windowing math -- so
     this is a separate in-flow layer. Inside [part='spacer'], not beside it: the spacer's height
     comes from the offsets array and its rows are absolutely positioned, so an in-flow child moves
     nothing, while an in-flow sibling would consume flow height at the top of the scroll container
     and push every row down. Sticking works because the scrollport is [part='base'] and the spacer
     spans the whole scrollable extent. z-index matches [part='group'] and a focused [part='row']
     rather than exceeding it: this renders after both, so DOM order already paints it on top. */
  [part="sticky-group"] {
    position: sticky;
    inset-block-start: 0;
    z-index: var(--lr-layer-content);
    background: var(--lr-virtual-list-sticky-group-bg, var(--lr-color-surface));
    /* An inert, aria-hidden copy of a real row: pointer input passes through so it never creates a
       mouse-only action while its semantic/keyboard owner is virtualized. */
    pointer-events: none;
  }
  /* Under an external scrollElement the band pins below an application's own sticky top bar. The
     class resolves the same property for the group shown, the push-out and scroll targets, so the
     two stay in step; a list scrolling its own viewport never offsets the band. */
  [part="base"][data-external-scroll] [part="sticky-group"] {
    inset-block-start: max(0px, var(--lr-virtual-list-sticky-header-offset, 0px));
  }
  /* Nothing to pin above the first group. The band stays in the DOM so its height stays measurable
     (the scroll inset is sized from it) -- visibility, not display, since a display: none box has
     no height to measure. */
  [part="sticky-group"][data-inactive] {
    visibility: hidden;
  }
  .sr-only {
    ${visuallyHidden}
  }
  :host([loading]) [part="base"] {
    cursor: progress;
  }
`;
