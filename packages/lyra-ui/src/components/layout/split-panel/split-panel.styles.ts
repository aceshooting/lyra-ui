import { forcedColorsDivider } from '../../../internal/forced-colors.styles.js';
import { activeFill, focusRing, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost, wrapGuard } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    ${blockHost}
    inline-size: 100%;
    block-size: 100%;
    min-block-size: 0;
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~='base'],
  [part~='divider'] {
    --_lr-split-panel-effective-divider-width: var(
      --lr-split-panel-divider-width,
      var(--divider-width, var(--lr-size-4px))
    );
    --_lr-split-panel-effective-divider-hit-area: var(
      --lr-split-panel-divider-hit-area,
      var(--divider-hit-area, var(--lr-space-m))
    );
    --_lr-split-panel-divider-floor: var(
      --lr-split-panel-divider-min-hit-area,
      var(--lr-icon-button-size)
    );
    --_lr-split-panel-effective-min: var(--lr-split-panel-min, var(--min, 0%));
    --_lr-split-panel-effective-max: var(--lr-split-panel-max, var(--max, 100%));
    --_lr-split-panel-divider-hit-slop: calc(
      (
          var(--_lr-split-panel-effective-divider-width) -
            max(var(--_lr-split-panel-divider-floor), var(--_lr-split-panel-effective-divider-hit-area))
        ) / 2
    );
  }

  [part~='base'] {
    position: relative;
    display: grid;
    grid-template-columns:
      minmax(0, var(--_lr-split-panel-start-position))
      minmax(0, calc(100% - var(--_lr-split-panel-start-position)));
    grid-template-rows: minmax(0, 1fr);
    inline-size: 100%;
    min-inline-size: 0;
    max-inline-size: 100%;
    block-size: 100%;
    min-block-size: 0;
  }

  [part~='base'][data-orientation='vertical'] {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows:
      minmax(0, var(--_lr-split-panel-start-position))
      minmax(0, calc(100% - var(--_lr-split-panel-start-position)));
  }

  /* overflow: auto, not hidden -- a scroll owner, not a clip box. The pane's track size is already
     pinned independently of content: both grid axes size from an explicit
     minmax(0, percentage-derived-length), never a content-based track function, and the explicit
     min-inline-size/min-block-size: 0 below overrides CSS Grid's content-based "automatic minimum
     size" (which applies only when a grid item's min-size computes to the initial auto keyword).
     So oversized content cannot fight the divider or grow the track; overflow only decides whether
     it stays reachable, and auto gives it an internal scrollbar. See split-panel.test.ts's
     block-overflow tests, which assert the sibling pane and divider are unmoved by scrolling. */
  [part~='panel'] {
    /* The position inherits, and only the tracks and the divider read it. Ending it here keeps a
       divider move from restyling everything slotted into both panes. */
    --_lr-split-panel-start-position: initial;
    min-inline-size: 0;
    min-block-size: 0;
    overflow: var(--lr-split-panel-panel-overflow, auto);
    overflow-wrap: break-word;
  }

  /* Stacked mode (below stack-breakpoint): the panes leave the grid for plain block flow at their
     natural block size, the host follows its content, and the divider is removed from layout. The
     template also makes the divider inert, so a ::part(divider) display override cannot bring
     back an interactive separator while stacked. */
  :host([stacked]) {
    block-size: auto;
  }

  [part~='base'][data-stacked] {
    display: block;
    block-size: auto;
  }

  [part~='base'][data-stacked] [part~='divider'] {
    display: none;
  }

  [part~='start'] {
    grid-column: 1;
    grid-row: 1;
  }

  [part~='end'] {
    grid-column: 2;
    grid-row: 1;
  }

  [part~='base'][data-orientation='vertical'] [part~='end'] {
    grid-column: 1;
    grid-row: 2;
  }

  ::slotted(*) {
    ${wrapGuard}
  }

  [part~='divider'] {
    position: absolute;
    inset-block: 0;
    inset-inline-start: var(--_lr-split-panel-start-position);
    z-index: var(--lr-layer-content);
    display: grid;
    place-items: center;
    inline-size: var(--_lr-split-panel-effective-divider-width);
    min-inline-size: var(--_lr-split-panel-effective-divider-width);
    block-size: 100%;
    min-block-size: var(--_lr-split-panel-divider-floor);
    margin-inline-start: calc(var(--_lr-split-panel-effective-divider-width) / -2);
    background: var(--lr-split-panel-divider-color, var(--lr-color-border));
    color: var(--lr-color-text);
    cursor: col-resize;
    touch-action: none;
    user-select: none;
    ${interactiveTransition}
  }

  /* Transparent hit slop preserves the visible divider width while maintaining Lyra's minimum
     interactive target. Generated content belongs to the divider's own hit-test box. */
  [part~='divider']::before {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline: var(--_lr-split-panel-divider-hit-slop);
  }

  [part~='base'][data-orientation='vertical'] [part~='divider'] {
    inset-block-start: var(--_lr-split-panel-start-position);
    inset-block-end: auto;
    inset-inline: 0;
    inline-size: 100%;
    min-inline-size: var(--_lr-split-panel-divider-floor);
    block-size: var(--_lr-split-panel-effective-divider-width);
    min-block-size: var(--_lr-split-panel-effective-divider-width);
    margin-block-start: calc(var(--_lr-split-panel-effective-divider-width) / -2);
    margin-inline-start: 0;
    cursor: row-resize;
  }

  [part~='base'][data-orientation='vertical'] [part~='divider']::before {
    inset-block: var(--_lr-split-panel-divider-hit-slop);
    inset-inline: 0;
  }

  /* --lr-split-panel-divider-hover-color and -active-color deliberately do not use the bare
     --lr-color-brand/--lr-color-border-strong tokens: the divider's drag-affordance accent is its
     own purpose that merely defaults to those colors. Mirrors lr-dock-panel's [part='handle']
     hover/active tokens. */
  /* A disabled divider can still hold programmatic focus; it keeps the focus ring below but never
     the engaged fill, which would advertise a resize it refuses. */
  [part~='divider']:where(:hover, :focus-visible):where(:not([aria-disabled='true'])) {
    background: var(--lr-split-panel-divider-hover-color, var(--lr-color-brand));
  }

  [part~='divider']:where(:active, [data-dragging]):where(:not([aria-disabled='true'])) {
    background: var(
      --lr-split-panel-divider-active-color,
      ${activeFill('var(--lr-split-panel-divider-hover-color, var(--lr-color-brand))')}
    );
  }

  [part~='divider']:where(:focus-visible) {
    ${focusRing}
  }

  [part~='divider']:where([aria-disabled='true']) {
    pointer-events: none;
    cursor: default;
    opacity: var(--lr-opacity-disabled);
  }

  .constraint-box {
    position: absolute;
    inset: 0;
    z-index: var(--lr-layer-base);
    visibility: hidden;
    pointer-events: none;
  }

  .constraint-min,
  .constraint-max {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
    block-size: 0;
  }

  .constraint-min {
    inline-size: var(--_lr-split-panel-effective-min);
  }

  .constraint-max {
    inline-size: var(--_lr-split-panel-effective-max);
  }

  [part~='base'][data-orientation='vertical'] .constraint-min,
  [part~='base'][data-orientation='vertical'] .constraint-max {
    inline-size: 0;
  }

  [part~='base'][data-orientation='vertical'] .constraint-min {
    block-size: var(--_lr-split-panel-effective-min);
  }

  [part~='base'][data-orientation='vertical'] .constraint-max {
    block-size: var(--_lr-split-panel-effective-max);
  }
  ${forcedColorsDivider("[part~='divider']", "[part~='divider']:is(:hover, :focus-visible, :active, [data-dragging]):not([aria-disabled='true'])")}

  /* Forced colors drop the faded opacity's meaning: a disabled divider reads GrayText instead. */
  @media (forced-colors: active) {
    [part~='divider'][aria-disabled='true'] {
      background-color: GrayText;
      opacity: 1;
    }
  }
`;
