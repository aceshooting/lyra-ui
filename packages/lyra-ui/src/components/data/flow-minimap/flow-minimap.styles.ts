import { plainFrameSurface } from '../../../internal/layout-fragments.styles.js';
import { activeFill, focusRingInset, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { flowStatusPaint } from '../../../internal/flow-status.styles.js';

export const styles: CSSResultGroup = [flowStatusPaint, css`
  :host {
    display: block;
    inline-size: var(--lr-flow-minimap-inline-size, var(--lr-size-12rem));
    min-inline-size: 0;
    max-inline-size: 100%;
    block-size: var(--lr-flow-minimap-block-size, var(--lr-size-8rem));
  }
  [part='base'] {
    position: relative;
    inline-size: 100%;
    block-size: 100%;
    /* The same decorative frame edge as lr-flow-controls and lr-flow-run-status. */
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    overflow: hidden;
  }
  /* Chrome-less escape, mirroring the shared LyraFrame vocabulary's frame="plain" (lr-flow-controls,
     lr-flow-run-status): a minimap embedded in a host toolbar or panel that already draws its own
     border/background doubles the frame. Only the box decoration goes -- overflow: hidden stays,
     since it clips the map/viewport geometry rather than decorating the surface. */
  :host([frame='plain']) [part='base'] {
    ${plainFrameSurface}
  }
  [part='map'],
  .viewport-layer {
    transform: translateZ(0);
  }
  .viewport-layer {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    pointer-events: none;
  }
  [part='map'] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    cursor: pointer;
    /* Hover/active below only repaint background, so that is all this needs; without it this
       map's fill snaps while lr-button/lr-icon-button ease. */
    ${interactiveTransition}
  }
  /* Mouse-hover cue matching the cursor: pointer affordance above -- the reveal-button/copy-button/
     sources-summary brand-quiet tint the library uses for a clickable surface with no dedicated
     icon of its own. */
  [part='map']:hover,
  [part='base']:hover [part='map'] {
    background: var(--lr-flow-minimap-hover-bg, var(--lr-color-brand-quiet));
  }
  /* Clicking the map recenters the canvas viewport, and that jump is the only confirmation -- the
     pressed fill says the click landed on the map rather than on the viewport rect drawn over it.
     */
  [part='map']:active,
  [part='base']:active [part='map'] {
    background: var(--lr-flow-minimap-active-bg, ${activeFill('var(--lr-flow-minimap-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='base'][data-locked] [part='map'] {
    cursor: default;
  }
  [part='base'][data-locked] [part='map']:hover,
  [part='base'][data-locked] [part='map']:active,
  [part='base'][data-locked]:hover [part='map'],
  [part='base'][data-locked]:active [part='map'] {
    background: transparent;
  }
  [data-mirrored] > svg {
    transform: scaleX(-1);
  }
  [part='node'] {
    fill: var(--_lr-flow-status-paint, var(--lr-flow-status-color, var(--lr-color-border-strong)));
  }
  /* The run status is the only thing a minimap node shows, so forced colours keep its authored
     fill, edge it in CanvasText, and give each status its own outline pattern as a non-colour cue. */
  @media (forced-colors: active) {
    [part='base']:not([data-locked]):hover [part='map']:not(:focus-visible),
    [part='base']:not([data-locked]) [part='map']:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='base']:not([data-locked]):active [part='map']:not(:focus-visible),
    [part='base']:not([data-locked]) [part='map']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part='node'] {
      forced-color-adjust: none;
      stroke: CanvasText;
      stroke-width: 1;
      vector-effect: non-scaling-stroke;
    }
    [part='node'][data-status='running'] {
      stroke-dasharray: 4 2;
    }
    [part='node'][data-status='error'] {
      stroke-width: 3;
    }
    [part='node'][data-status='denied'] {
      stroke-dasharray: 1 2;
    }
  }
  [part='aggregate-bin'] {
    fill: var(--lr-color-brand-quiet);
    stroke: var(--lr-color-border-strong);
    vector-effect: non-scaling-stroke;
  }
  [part='source-unavailable'] {
    position: absolute;
    inset-inline: var(--lr-space-s);
    inset-block-end: var(--lr-space-s);
    color: var(--lr-color-text);
    background: var(--lr-color-surface);
    font-size: var(--lr-font-size-xs);
    overflow-wrap: anywhere;
    pointer-events: none;
  }
  [part='viewport'] {
    --_lr-flow-minimap-viewport: var(--lr-flow-minimap-viewport-color, var(--lr-color-brand));
    fill: color-mix(in srgb, var(--_lr-flow-minimap-viewport) 15%, transparent);
    stroke: var(--_lr-flow-minimap-viewport);
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
    pointer-events: none;
  }
  [part='viewport-hit-area'] {
    fill: transparent;
    stroke: transparent;
    pointer-events: all;
    cursor: grab;
  }
  [data-viewport-control]:hover [part='viewport'] {
    fill: color-mix(in srgb, var(--_lr-flow-minimap-viewport) 25%, transparent);
    stroke-width: 3;
  }
  /* The rect is a grab handle, so its pressed state is also its dragging state and stays applied
     for the whole gesture. Both channels step past the hover values and the cursor flips to
     grabbing, matching the [data-panning] treatment lr-flow-canvas gives its own background. */
  [data-viewport-control]:has([part='viewport-hit-area']:active) [part='viewport'] {
    fill: color-mix(in srgb, var(--_lr-flow-minimap-viewport) 40%, transparent);
    stroke-width: 4;
  }
  [part='viewport-hit-area']:active {
    cursor: grabbing;
  }
  /* Inset: [part='base'] clips with overflow: hidden, so an outward ring vanishes wherever the
     viewport rectangle meets or overflows the map edge. */
  [part='viewport-hit-area']:focus-visible {
    ${focusRingInset}
  }
  [part='base'][data-locked] [part='viewport-hit-area'] {
    cursor: default;
    pointer-events: none;
  }
  [part='base'][data-locked] [data-viewport-control]:hover [part='viewport'] {
    fill: color-mix(in srgb, var(--_lr-flow-minimap-viewport) 15%, transparent);
    stroke-width: 2;
  }
`];
