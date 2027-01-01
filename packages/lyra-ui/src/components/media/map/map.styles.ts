import { activeFill, focusRingInset, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { glassHostStyles, glassSurfaceRules, glassSurfaceStyles } from '../../../internal/glass-surface.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: block;
    position: relative;
    inline-size: 100%;
    block-size: var(--lr-map-height, var(--lr-size-24rem));
  }
  [part='initialization-placeholder'] { position: absolute; inset: 0; pointer-events: none; background: var(--lr-map-initialization-placeholder-bg, transparent); }
  /* lr-skeleton's own host display is inline-block; the token only takes it out of the layout. */
  .initialization-skeleton { display: var(--lr-map-initialization-skeleton-display, inline-block); inline-size: 100%; block-size: 100%; }
  .initialization-controls {
    position: absolute; inset: 0; display: grid; grid-template-rows: auto 1fr auto; pointer-events: none;
    /* App chrome that owns part of a map edge pushes every corner control stack inward by the same
       logical inset, before and after construction. */
    padding-block: calc(var(--_lr-map-controls-inset-block-start, var(--lr-map-controls-inset-block-start, 0px))) calc(var(--_lr-map-controls-inset-block-end, var(--lr-map-controls-inset-block-end, 0px)));
    padding-inline: calc(var(--_lr-map-controls-inset-inline-start, var(--lr-map-controls-inset-inline-start, 0px))) calc(var(--_lr-map-controls-inset-inline-end, var(--lr-map-controls-inset-inline-end, 0px)));
  }
  .initialization-row { display: grid; grid-template-columns: minmax(0, max-content) minmax(0, max-content); justify-content: space-between; min-inline-size: 0; }
  .initialization-row-top { grid-row: 1; }
  .initialization-row-bottom { grid-row: 3; }
  .initialization-corner { position: relative; display: flex; flex-direction: column; min-inline-size: 0; gap: var(--lr-map-control-corner-gap, 0); }
  .initialization-row-bottom .initialization-corner { justify-content: flex-end; }
  .initialization-corner-left { grid-column: 1; align-items: flex-start; }
  .initialization-corner-right { grid-column: 2; align-items: flex-end; }
  /* One corner's own direction and inset, from its row edge and its column's map edge, before
     construction. The left corners are the start corners (mirrored under RTL). */
  .initialization-row-top .initialization-corner-left {
    flex-direction: var(--lr-map-controls-top-left-direction, var(--lr-map-control-corner-direction, column));
    padding-block-start: calc(var(--lr-map-controls-top-left-inset-block, 0px));
    padding-inline-start: calc(var(--lr-map-controls-top-left-inset-inline, 0px));
  }
  .initialization-row-top .initialization-corner-right {
    flex-direction: var(--lr-map-controls-top-right-direction, var(--lr-map-control-corner-direction, column));
    padding-block-start: calc(var(--lr-map-controls-top-right-inset-block, 0px));
    padding-inline-end: calc(var(--lr-map-controls-top-right-inset-inline, 0px));
  }
  .initialization-row-bottom .initialization-corner-left {
    flex-direction: var(--lr-map-controls-bottom-left-direction, var(--lr-map-control-corner-direction, column));
    padding-block-end: calc(var(--lr-map-controls-bottom-left-inset-block, 0px));
    padding-inline-start: calc(var(--lr-map-controls-bottom-left-inset-inline, 0px));
  }
  .initialization-row-bottom .initialization-corner-right {
    flex-direction: var(--lr-map-controls-bottom-right-direction, var(--lr-map-control-corner-direction, column));
    gap: var(--lr-map-controls-bottom-right-gap, var(--lr-map-control-corner-gap, 0));
    padding-block-end: calc(var(--lr-map-controls-bottom-right-inset-block, 0px));
    padding-inline-end: calc(var(--lr-map-controls-bottom-right-inset-inline, 0px));
  }
  /* Covers the whole placeholder: any press on it starts the map, and the label stays centered. */
  [part='initialization-activate'] {
    ${iconHitTarget}
    position: absolute; inset: 0; z-index: var(--lr-layer-content); pointer-events: auto;
    display: grid; place-items: center; padding: var(--lr-space-m);
    border: 0; background: transparent; color: var(--lr-color-text); font: inherit; cursor: pointer;
    overflow-wrap: anywhere;
    ${interactiveTransition}
  }
  [part='initialization-activate']::after {
    content: ''; position: absolute; inset: 0; pointer-events: none;
    background: ${hoverFill('transparent')};
    opacity: 0;
  }
  [part='initialization-activate']:where(:hover)::after { opacity: 1; }
  [part='initialization-activate']:where(:active)::after {
    opacity: 1; background: ${activeFill('transparent')};
  }
  [part='initialization-activate']:focus-visible { ${focusRingInset} }
  /* Hiding the visible prompt keeps the covering button and its localized accessible name. */
  .activate-label { display: var(--lr-map-initialization-activate-label-display, inline); position: relative; padding: var(--lr-space-xs) var(--lr-space-s); border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius-button); background: var(--lr-color-surface); }
  /* The fill comes from the shared control material below, so loading and installed controls match. */
  [part~='initialization-control'] {
    --_lr-map-control-gap: var(--lr-map-control-gap, var(--lr-space-xs));
    --_lr-map-control-size: var(--lr-map-control-size, var(--lr-icon-button-size));
    position: relative; flex-shrink: 0; margin: var(--_lr-map-control-gap);
    inline-size: var(--_lr-map-control-size); block-size: var(--_lr-map-control-size);
    border: var(--lr-map-control-border, var(--lr-border-width-thin) solid var(--lr-color-border));
    border-radius: var(--lr-map-control-radius, var(--lr-radius-button));
    box-shadow: var(--lr-map-control-shadow, none);
    color: var(--lr-map-control-color, var(--lr-color-text));
  }
  /* NavigationControl stacks zoom-in, zoom-out and compass vertically, so its placeholder matches
     three stacked buttons and any group gaps rather than one square button. */
  [part~='initialization-navigation'] {
    display: var(--lr-map-navigation-display, block);
    margin: var(--lr-map-navigation-margin, var(--_lr-map-control-gap));
    block-size: calc(3 * var(--_lr-map-control-size) + 2 * var(--lr-map-control-group-gap, 0px));
  }
  [part~='initialization-attribution'] {
    position: var(--lr-map-attribution-position, relative);
    inset-block: var(--lr-map-attribution-inset-block, auto);
    inset-inline: var(--lr-map-attribution-inset-inline, auto);
    margin: var(--lr-map-attribution-margin, var(--_lr-map-control-gap));
  }
  [part~='initialization-geolocate'] {
    display: var(--lr-map-geolocate-display, block);
    margin: var(--lr-map-geolocate-margin, var(--_lr-map-control-gap));
  }
  [part~='initialization-scale'] {
    display: var(--lr-map-scale-display, block);
    margin: var(--lr-map-scale-margin, var(--_lr-map-control-gap));
  }
  [part='base'] {
    position: relative;
    inline-size: 100%;
    block-size: 100%;
  }
  [data-coordinate-menu]:not(:defined) {
    display: none;
  }
  lr-skeleton {
    --lr-skeleton-w: 100%;
    --lr-skeleton-h: 100%;
  }
  [part='container'] {
    position: absolute;
    /* policy-allow(physical-css): canvas placement follows physical DOM rectangle coordinates. */
    left: var(--_lr-map-canvas-left, 0);
    top: var(--_lr-map-canvas-top, 0);
    width: var(--_lr-map-canvas-width, 100%);
    height: var(--_lr-map-canvas-height, 100%);
    overflow: hidden;
    container-type: size;
  }
  /* Mirrors docx-viewer.styles.ts's identical [part='error'] treatment for the same
     missing-optional-peer-dependency failure shape. */
  [part='error'], [part='configuration-error'] {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-danger);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
  }
  /* The map container is absolutely positioned, so in-flow messages would paint underneath the
     canvas. Configuration errors therefore float over the map as one stacked banner on a surface. */
  .configuration-errors {
    position: absolute;
    inset-inline: var(--lr-space-s);
    inset-block-start: var(--lr-space-s);
    z-index: calc(var(--lr-layer-content) + 1);
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    pointer-events: none;
  }
  .configuration-errors > :is([part='configuration-error'], [part='limit'], [part='error']) {
    margin: 0;
    padding: var(--lr-space-s) var(--lr-space-m);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface-overlay);
    overflow-wrap: anywhere;
    pointer-events: auto;
  }
  /* The anchor slot's wrapper. place() writes position and the coordinates; the surface mirrors a
     marker popup, and the layer sits above the legend and controls so anchored content is never
     covered by them. Its size never depends on the placement's published available-size variables:
     the placement observes this element, and a size that tracked them would loop. */
  .anchor-boundary { position: absolute; inset: 0; pointer-events: none; }
  /* Placement and close state must survive consumer display rules on the public part. */

  [part~='initialization-control'] {
    --_lr-map-control-fill: var(--lr-map-control-bg, var(--lr-color-surface));
    --_lr-glass-surface-fill: var(--_lr-map-control-fill, var(--lr-color-surface));
  }
`, glassSurfaceStyles, glassSurfaceRules('[part~="initialization-control"]'), glassHostStyles, css`
  @media (forced-colors: active) {
    [part='initialization-activate']:where(:not(:disabled):not(:focus-visible)):is(:hover, :active) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`];
