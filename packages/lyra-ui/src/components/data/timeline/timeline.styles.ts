import { focusRing } from '../../../internal/interactive-control.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: block;
    min-inline-size: 0;
    /* Private properties carry orientation into every slotted <lr-timeline-item>'s own stylesheet
       by custom-property inheritance across the slot boundary -- no JS coordination.
       --_lr-timeline-item-direction drives an item's [part~='base'] flex-direction; the other three
       are companions, so [part='track'] (always the *opposite* axis from [part~='base']) and
       [part='content'] (which logical padding side reaches into the inter-item gap) follow with no
       conditional logic -- consumed by timeline-item.styles.ts. flex-direction: row is inherently
       the CSS *inline* axis and column the *block* axis, so no RTL override is needed: a row flex
       container already reverses its visual child order under dir="rtl". */
    --_lr-timeline-item-direction: row; /* vertical (default): marker beside content */
    --_lr-timeline-item-track-direction: column; /* opposite axis, for [part='track'] */
    /* 1 on the axis that holds the gap; the item multiplies it by --lr-timeline-gap where it paints. */
    --_lr-timeline-item-gap-block-end: 1;
    --_lr-timeline-item-gap-inline-end: 0;
    /* Set by some layouts only; a timeline inside an item must not inherit them. */
    --_lr-timeline-item-opposite-basis: initial;
    --_lr-timeline-item-opposite-align: initial;
    --_lr-timeline-item-rail-gap-block: initial;
    --_lr-timeline-item-rail-gap-inline: initial;
    --_lr-timeline-item-max-inline-size: initial;
    --_lr-timeline-item-content-align: initial;
    --_lr-timeline-item-track-justify: initial;
    --_lr-timeline-item-rail-position: initial;
    --_lr-timeline-item-rail-inline: initial;
    --_lr-timeline-item-rail-block: initial;
    --_lr-timeline-item-rail-bg: initial;
    --_lr-timeline-item-rail-halves: initial;
    --_lr-timeline-item-rail-visibility: initial;
    --_lr-timeline-item-rail-visibility-center: initial;
    --_lr-timeline-item-track-pad: initial;
    --_lr-timeline-item-base-display: initial;
    --_lr-timeline-item-track-col: initial;
    --_lr-timeline-item-cv: initial;
    --_lr-timeline-alt-content-col: initial;
    --_lr-timeline-alt-opposite-col: initial;
    --_lr-timeline-alt-flip-content-col: initial;
    --_lr-timeline-alt-flip-opposite-col: initial;
    --_lr-timeline-alt-flip-content-align: initial;
    --_lr-timeline-alt-flip-opposite-align: initial;
  }
  /* An orientation="auto" timeline carries data-effective-orientation (set from its measured inline
     size), so every horizontal rule also matches an auto timeline currently running as a row. */
  :host(:is([orientation='horizontal'], [data-effective-orientation='horizontal'])) {
    --_lr-timeline-item-direction: column; /* marker above content */
    --_lr-timeline-item-track-direction: row;
    --_lr-timeline-item-gap-block-end: 0;
    --_lr-timeline-item-gap-inline-end: 1;
    --_lr-timeline-item-opposite-basis: auto; /* the opposite content sits above the marker */
    --_lr-timeline-item-opposite-align: start;
    --_lr-timeline-item-rail-gap-block: 0;
    --_lr-timeline-item-rail-gap-inline: 1;
    --_lr-timeline-item-max-inline-size: none;
  }

  /* The frame is the container the allocation-driven layouts query. It only becomes one when a
     layout needs it, because inline-size containment would collapse a shrink-to-fit host. */
  .frame {
    display: block;
    min-inline-size: 0;
  }
  :host([marker-placement='alternate']) .frame {
    ${inlineSizeContainer}
  }

  /* marker-placement="end": the marker follows the content. row-reverse is inline-logical, so the
     sides swap again under RTL without an override. */
  :host([marker-placement='end']:not([orientation='horizontal'], [data-effective-orientation='horizontal'])) [part~='base'] {
    --_lr-timeline-item-direction: row-reverse;
    --_lr-timeline-item-content-align: end;
    --_lr-timeline-item-opposite-align: start;
  }

  /* marker-alignment="center": the marker centers on the item's full height and the rail halves
     run above and below it as one line. */
  :host([marker-alignment='center']:not([orientation='horizontal'], [data-effective-orientation='horizontal'])) [part~='base'] {
    --_lr-timeline-item-track-justify: center;
    --_lr-timeline-item-rail-position: absolute;
    --_lr-timeline-item-rail-inline: 100%;
    --_lr-timeline-item-rail-block: auto;
    --_lr-timeline-item-rail-gap-block: 0;
    --_lr-timeline-item-rail-bg: transparent;
    --_lr-timeline-item-rail-halves: '';
    --_lr-timeline-item-rail-visibility-center: visible;
    --_lr-timeline-item-track-pad: var(--_lr-timeline-item-gap-block-end);
  }

  /* marker-placement="alternate": three equal columns, rail in the middle, content on alternating
     sides. Narrower than 30em every item falls back to the start layout. The even-numbered items
     read the flip values through their own :host(:nth-of-type(even)) rule. */
  @container (inline-size >= 30em) {
    :host([marker-placement='alternate']:not([orientation='horizontal'], [data-effective-orientation='horizontal'])) [part~='base'] {
      --_lr-timeline-item-base-display: grid;
      --_lr-timeline-item-track-col: 2;
      --_lr-timeline-alt-content-col: 3;
      --_lr-timeline-alt-opposite-col: 1;
      --_lr-timeline-alt-flip-content-col: 1;
      --_lr-timeline-alt-flip-opposite-col: 3;
      --_lr-timeline-alt-flip-content-align: end;
      --_lr-timeline-alt-flip-opposite-align: start;
    }
  }

  [part~='base'] {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    margin: 0;
    padding: 0;
  }

  /* Isolate slotted items from base-only time-extent variables so extent writes never cascade
     style invalidation through thousands of slotted timeline items. */
  slot {
    --_lr-timeline-trailing-extent: initial;
    --_lr-timeline-content-height: initial;
  }

  /* Large vertical flow timelines defer off-screen item rendering via content-visibility while
     retaining focusability, find-in-page, and accessibility tree membership. */
  :host(:not([scale='time']):not([orientation='horizontal'], [data-effective-orientation='horizontal'])) [part~='base'][data-large] {
    --_lr-timeline-item-cv: auto;
  }

  /* scale="time": items sit at their true proportion of the range, not evenly spaced, so the shape
     of the history shows. Absolute positioning needs a definite extent -- percentages against an
     auto-sized track resolve to zero -- hence tokenized --lr-timeline-time-extent, not content
     height. collision controls whether nearby markers overlap, fan into lanes, or collapse into
     count actions. */
  :host([scale='time']) [part~='base'] {
    position: relative;
    display: block;
    block-size: var(--lr-timeline-time-extent, var(--lr-size-20rem));
    margin-block-end: var(--_lr-timeline-trailing-extent, 0);
  }
  :host([scale='time']:is([orientation='horizontal'], [data-effective-orientation='horizontal'])) [part~='base'] {
    block-size: var(--_lr-timeline-content-height, auto);
    inline-size: var(--lr-timeline-time-extent, var(--lr-size-20rem));
  }
  /* The horizontal axis: it ends before the scrollport does, so the latest item, which starts at
     100%, is in view. */
  :host([scale='time']:is([orientation='horizontal'], [data-effective-orientation='horizontal'])) slot {
    display: block;
    position: relative;
    margin-inline-end: min(var(--lr-size-8rem), 50%);
  }
  /* box-sizing does not cross the slot boundary -- a slotted node keeps the outer tree's value,
     which is the UA's content-box unless the author set otherwise. Every definite size below
     ('inline-size: 100%', and the stack rule's 'calc(100% - indent)') would therefore allocate
     100% to the item's CONTENT box and let its own padding/border overflow the host, with nothing
     to absorb it: these items are absolutely positioned, so no flex or grid shrink applies. An
     <lr-timeline-item> is already border-box through its own :host reset; this covers the rest. */
  :host([scale='time']) ::slotted(*) {
    position: absolute;
    box-sizing: border-box;
    contain: layout style;
    inset-block-start: var(--_lr-timeline-item-offset, 0%);
    inset-inline-start: 0;
    inline-size: 100%;
  }
  /* collision="stack": coincident items step along the CROSS axis (inline when the timeline runs
     vertically) so they stop covering one another. applyCollisionLanes() writes the lane index per
     item; the step is tokenized so a consumer can widen it for larger markers. Only the inline
     start moves, and the item keeps its inline size minus the indent, so a stack stays inside the
     host -- which holds for a padded or bordered item only because the rule above makes every
     slotted item border-box. */
  :host([scale='time'][collision='stack']) ::slotted(*) {
    --_lr-timeline-lane-indent: calc(
      var(--_lr-timeline-item-lane, 0) * var(--lr-timeline-collision-offset, var(--lr-space-l))
    );
    inset-inline-start: var(--_lr-timeline-lane-indent);
    inline-size: calc(100% - var(--_lr-timeline-lane-indent));
  }
  /* Horizontal timelines run along the inline axis, so their cross axis is the block axis. */
  :host([scale='time'][collision='stack']:is([orientation='horizontal'], [data-effective-orientation='horizontal'])) ::slotted(*) {
    inset-inline-start: var(--_lr-timeline-item-offset, 0%);
    inset-block-start: var(--_lr-timeline-lane-indent);
    inline-size: auto;
  }
  /* Horizontal runs along the inline axis, so the offset moves to inset-inline-start -- a logical
     property, so an RTL timeline reverses for free, the same reasoning as the orientation
     properties above. */
  :host([scale='time']:is([orientation='horizontal'], [data-effective-orientation='horizontal'])) ::slotted(*) {
    inset-block-start: 0;
    inset-inline-start: var(--_lr-timeline-item-offset, 0%);
    inline-size: auto;
    /* An item can be as wide as the room up to the end of the scrollport. */
    margin-inline-end: calc(-1 * min(var(--lr-size-8rem), 100%));
  }

  :host([scale='time'][collision='cluster'])
    ::slotted([data-lr-timeline-cluster-hidden]) {
    display: none !important;
  }

  :host([scale='time'][collision='cluster']:is([orientation='horizontal'], [data-effective-orientation='horizontal']))
    [part~='base'] {
    min-block-size: max(
      var(--lr-icon-button-size),
      var(--lr-timeline-cluster-size, var(--lr-size-2rem))
    );
  }

  :host(:is([orientation='horizontal'], [data-effective-orientation='horizontal'])) [part~='base'] {
    flex-direction: row;
    /* Mirrors <lr-tab-group>: a horizontal timeline becomes a horizontally-scrollable strip rather
       than breaking layout. overflow-y is pinned explicitly because the overflow spec forces an
       unset axis to 'auto' once the other is non-'visible', showing a phantom scrollbar from
       sub-pixel rounding even when nothing overflows block-wise. */
    overflow-x: auto;
    overflow-y: hidden;
    /* Room for the active marker's outer ring, which the scrollport would otherwise clip. */
    padding: calc(var(--lr-space-2xs) + var(--lr-border-width-medium));
  }
  /* The strip becomes keyboard-reachable (tabindex 0 instead of -1) only while it genuinely
     overflows, because its items are passive and nothing inside it is tabbable -- see
     timeline.class.ts's syncScrollTabStop(). A focusable box owes a visible focus indicator.
     no-hover-state: a scroll container is not a pointer target -- it has no cursor: pointer and
     nothing of its own to paint, and tinting the whole strip under the pointer would suggest a
     selection a timeline cannot make. */
  [part~='base']:focus-visible {
    ${focusRing}
  }
  /* The shared edge fade is for the horizontal strip only; a vertical base never scrolls sideways. */
  :host(:not([orientation='horizontal'], [data-effective-orientation='horizontal'])) [part~='base'] {
    mask-image: none;
  }

  /* Matches by role, not tag name (<lr-timeline-item> sets role="listitem" in connectedCallback),
     so the selector survives any registered tag prefix -- <lr-breadcrumb>'s ::slotted
     structural-position technique. Suppresses the last item's trailing rail (nothing left to
     connect to) with no JS coordination; consumed by <lr-timeline-item>'s [part~='rail'] rule. */
  ::slotted([role='listitem']:last-child) {
    --_lr-timeline-item-rail-visibility: hidden;
  }
`;
