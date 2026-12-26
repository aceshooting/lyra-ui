import { forcedColorsPart } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, focusRingInset, focusRingShorthandInward, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { glassSurface } from '../../../internal/glass-surface.styles.js';

export const styles = css`
  :host {
    display: block;
    position: relative;
    inline-size: 100%;
    block-size: var(--lr-map-height, var(--lr-size-24rem));
  }
  [part='initialization-placeholder'] { position: absolute; inset: 0; pointer-events: none; background: var(--lr-map-initialization-placeholder-bg, transparent); }
  /* lr-skeleton's own host display is inline-block; the token only takes it out of the layout. */
  .initialization-skeleton { display: var(--lr-map-initialization-skeleton-display, inline-block); inline-size: 100%; block-size: 100%; }
  .initialization-controls { position: absolute; inset: 0; box-sizing: border-box; display: grid; grid-template-rows: auto 1fr auto; pointer-events: none; }
  /* App chrome that owns part of a map edge pushes every corner control stack inward by the same
     logical inset, before and after construction. */
  .initialization-controls, .maplibregl-control-container {
    padding-block: calc(var(--_lr-map-controls-inset-block-start, var(--lr-map-controls-inset-block-start, 0px))) calc(var(--_lr-map-controls-inset-block-end, var(--lr-map-controls-inset-block-end, 0px)));
    padding-inline: calc(var(--_lr-map-controls-inset-inline-start, var(--lr-map-controls-inset-inline-start, 0px))) calc(var(--_lr-map-controls-inset-inline-end, var(--lr-map-controls-inset-inline-end, 0px)));
  }
  .initialization-row { display: grid; grid-template-columns: minmax(0, max-content) minmax(0, max-content); justify-content: space-between; min-inline-size: 0; }
  .initialization-row-top { grid-row: 1; }
  .initialization-row-bottom { grid-row: 3; }
  .initialization-corner { display: flex; flex-direction: column; min-inline-size: 0; gap: var(--lr-map-control-corner-gap, 0); }
  .initialization-row-bottom .initialization-corner { justify-content: flex-end; }
  .initialization-corner-left { grid-column: 1; align-items: flex-start; }
  .initialization-corner-right { grid-column: 2; align-items: flex-end; }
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
    position: relative; flex-shrink: 0; box-sizing: border-box; margin: var(--lr-map-control-gap, var(--lr-space-xs));
    inline-size: var(--lr-map-control-size, var(--lr-icon-button-size)); block-size: var(--lr-map-control-size, var(--lr-icon-button-size));
    border: var(--lr-map-control-border, var(--lr-border-width-thin) solid var(--lr-color-border));
    border-radius: var(--lr-map-control-radius, var(--lr-radius-button));
    box-shadow: var(--lr-map-control-shadow, none);
    color: var(--lr-map-control-color, var(--lr-color-text));
  }
  /* NavigationControl stacks zoom-in, zoom-out and compass vertically, so its placeholder matches
     three stacked buttons and any group gaps rather than one square button. */
  [part~='initialization-navigation'] {
    display: var(--lr-map-navigation-display, block);
    margin: var(--lr-map-navigation-margin, var(--lr-map-control-gap, var(--lr-space-xs)));
    block-size: calc(3 * var(--lr-map-control-size, var(--lr-icon-button-size)) + 2 * var(--lr-map-control-group-gap, 0px));
  }
  [part~='initialization-geolocate'] {
    display: var(--lr-map-geolocate-display, block);
    margin: var(--lr-map-geolocate-margin, var(--lr-map-control-gap, var(--lr-space-xs)));
  }
  [part~='initialization-scale'] {
    display: var(--lr-map-scale-display, block);
    margin: var(--lr-map-scale-margin, var(--lr-map-control-gap, var(--lr-space-xs)));
  }
  [part='base'] {
    position: relative;
    inline-size: 100%;
    block-size: 100%;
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
  /* MapLibre creates these nodes inside the container above, so inside this shadow root: page-level
     peer CSS cannot reach them, and the wrapper owns their layout and interaction rules. */
  .maplibregl-canvas-container {
    inline-size: 100%;
    block-size: 100%;
  }
  .maplibregl-canvas {
    position: absolute;
    inset-block-start: 0;
    inset-inline-start: 0;
  }
  .maplibregl-canvas-container.maplibregl-interactive {
    cursor: grab;
    user-select: none;
  }
  .maplibregl-canvas-container.maplibregl-interactive:active {
    cursor: grabbing;
  }
  .maplibregl-canvas-container.maplibregl-touch-zoom-rotate,
  .maplibregl-canvas-container.maplibregl-touch-zoom-rotate .maplibregl-canvas {
    touch-action: pan-x pan-y;
  }
  .maplibregl-canvas-container.maplibregl-touch-drag-pan,
  .maplibregl-canvas-container.maplibregl-touch-drag-pan .maplibregl-canvas {
    touch-action: pinch-zoom;
  }
  .maplibregl-canvas-container.maplibregl-touch-zoom-rotate.maplibregl-touch-drag-pan,
  .maplibregl-canvas-container.maplibregl-touch-zoom-rotate.maplibregl-touch-drag-pan .maplibregl-canvas {
    touch-action: none;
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
  .configuration-errors > [part='configuration-error'] {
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
  [part='anchor']:where([hidden]) { display: none !important; }

  /* MapLibre's attribution control is generated in the same shadow-local container: anchored over
     the map, on Lyra's own surface, typography, and interaction tokens. */
  .maplibregl-control-container {
    position: absolute;
    inset: var(--_lr-map-canvas-inset-top, 0) var(--_lr-map-canvas-inset-right, 0)
      var(--_lr-map-canvas-inset-bottom, 0) var(--_lr-map-canvas-inset-left, 0);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto 1fr auto;
    pointer-events: none;
  }
  .map-control-row {
    display: grid;
    grid-template-columns: minmax(0, max-content) minmax(0, max-content);
    justify-content: space-between;
    align-items: var(--lr-map-control-row-align, stretch);
    min-inline-size: 0;
    pointer-events: none;
  }
  .map-control-row-top { grid-row: 1; }
  .map-control-row-bottom { grid-row: 3; }
  .maplibregl-ctrl-top-left,
  .maplibregl-ctrl-top-right,
  .maplibregl-ctrl-bottom-left,
  .maplibregl-ctrl-bottom-right {
    position: relative;
    min-inline-size: 0;
    display: flex;
    flex-direction: var(--lr-map-control-corner-direction, column);
    gap: var(--lr-map-control-corner-gap, 0);
    align-items: flex-start;
    max-inline-size: 100%;
    z-index: var(--lr-layer-content);
    pointer-events: none;
  }
  .maplibregl-ctrl-top-right,
  .maplibregl-ctrl-bottom-right {
    align-items: flex-end;
  }
  /* One corner's own direction and inset, from its row edge and its column's map edge, before and
     after construction. The left corners are the start corners (mirrored under RTL). */
  :is(.maplibregl-ctrl-top-left, .initialization-row-top .initialization-corner-left) {
    flex-direction: var(--lr-map-controls-top-left-direction, var(--lr-map-control-corner-direction, column));
    padding-block-start: calc(var(--lr-map-controls-top-left-inset-block, 0px));
    padding-inline-start: calc(var(--lr-map-controls-top-left-inset-inline, 0px));
  }
  :is(.maplibregl-ctrl-top-right, .initialization-row-top .initialization-corner-right) {
    flex-direction: var(--lr-map-controls-top-right-direction, var(--lr-map-control-corner-direction, column));
    padding-block-start: calc(var(--lr-map-controls-top-right-inset-block, 0px));
    padding-inline-end: calc(var(--lr-map-controls-top-right-inset-inline, 0px));
  }
  :is(.maplibregl-ctrl-bottom-left, .initialization-row-bottom .initialization-corner-left) {
    flex-direction: var(--lr-map-controls-bottom-left-direction, var(--lr-map-control-corner-direction, column));
    padding-block-end: calc(var(--lr-map-controls-bottom-left-inset-block, 0px));
    padding-inline-start: calc(var(--lr-map-controls-bottom-left-inset-inline, 0px));
  }
  :is(.maplibregl-ctrl-bottom-right, .initialization-row-bottom .initialization-corner-right) {
    flex-direction: var(--lr-map-controls-bottom-right-direction, var(--lr-map-control-corner-direction, column));
    padding-block-end: calc(var(--lr-map-controls-bottom-right-inset-block, 0px));
    padding-inline-end: calc(var(--lr-map-controls-bottom-right-inset-inline, 0px));
  }
  .maplibregl-ctrl-top-left { grid-column: 1; }
  .maplibregl-ctrl-top-right { grid-column: 2; }
  .maplibregl-ctrl-bottom-left { grid-column: 1; justify-content: flex-end; }
  .maplibregl-ctrl-bottom-right { grid-column: 2; justify-content: flex-end; }
  .maplibregl-ctrl {
    box-sizing: border-box;
    /* The corner shrinks to fit, so this percentage resolves against the control's own width.
       The floor keeps a control at least as wide as its content when a part changes its margin;
       wrapping controls such as attribution still narrow to the map. */
    min-inline-size: min-content;
    max-inline-size: calc(100% - 2 * var(--lr-map-control-gap, var(--lr-space-xs)));
    flex-shrink: 0;
    margin: var(--lr-map-control-gap, var(--lr-space-xs));
    pointer-events: auto;
    transform: translate(0);
  }
  .maplibregl-ctrl-attrib {
    position: relative;
    padding: var(--lr-map-attribution-padding, 0 var(--lr-space-xs));
    border: var(--lr-map-attribution-border, none);
    border-radius: var(--lr-map-attribution-radius, var(--lr-radius));
    background: var(--lr-color-surface);
    color: var(--lr-map-attribution-color, var(--lr-color-text-quiet));
    box-shadow: var(--lr-map-attribution-shadow, none);
    backdrop-filter: var(--lr-map-attribution-backdrop-filter, var(--lr-map-control-backdrop-filter, none));
    font-family: var(--lr-map-attribution-font-family, inherit);
    font-size: var(--lr-map-attribution-font-size, var(--lr-font-size-xs));
    line-height: var(--lr-map-attribution-line-height, inherit);
  }
  /* The shared control ceiling stays the outer bound, so a wide token never escapes the map. */
  .maplibregl-ctrl.maplibregl-ctrl-attrib {
    margin: var(--lr-map-attribution-margin, var(--lr-map-control-gap, var(--lr-space-xs)));
    max-inline-size: min(var(--lr-map-attribution-max-inline-size, 100%), calc(100% - 2 * var(--lr-map-control-gap, var(--lr-space-xs))));
  }
  .maplibregl-ctrl-group {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--lr-map-control-group-gap, 0);
    inline-size: fit-content;
    border: var(--lr-map-control-group-border, var(--lr-map-control-border, var(--lr-border-width-thin) solid var(--lr-color-border)));
    border-radius: var(--lr-map-control-group-radius, var(--lr-map-control-radius, var(--lr-radius)));
    box-shadow: var(--lr-map-control-group-shadow, var(--lr-map-control-shadow, var(--lr-shadow)));
    backdrop-filter: var(--lr-map-control-backdrop-filter, none);
    color: var(--lr-map-control-color, var(--lr-color-text));
  }
  .maplibregl-ctrl[part~='navigation'] {
    display: var(--lr-map-navigation-display, flex);
    margin: var(--lr-map-navigation-margin, var(--lr-map-control-gap, var(--lr-space-xs)));
  }
  .maplibregl-ctrl[part~='geolocate-control'] {
    display: var(--lr-map-geolocate-display, flex);
    margin: var(--lr-map-geolocate-margin, var(--lr-map-control-gap, var(--lr-space-xs)));
  }
  .maplibregl-ctrl-group button {
    display: grid;
    place-items: center;
    /* An explicit --lr-map-control-size is the exact size, below the icon-button floor too, so every
       native control in a group and the geolocate button beside it match. */
    min-inline-size: var(--lr-map-control-size, var(--lr-icon-button-size));
    min-block-size: var(--lr-map-control-size, var(--lr-icon-button-size));
    inline-size: var(--lr-map-control-size, auto);
    block-size: var(--lr-map-control-size, auto);
    padding: var(--lr-space-xs);
    border: var(--lr-map-control-button-border, 0);
    border-radius: var(--lr-map-control-button-radius, inherit);
    background: var(--lr-map-control-button-bg, transparent);
    box-shadow: var(--lr-map-control-button-shadow, none);
    color: inherit;
    font: inherit;
    cursor: pointer;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  /* The group's outer corners stay on its first and last buttons, so a fill never squares the end
     of a pill whose inner corners --lr-map-control-button-radius has squared. */
  .maplibregl-ctrl-group button:where(:first-child) {
    border-start-start-radius: var(--lr-map-control-button-first-radius, inherit);
    border-start-end-radius: var(--lr-map-control-button-first-radius, inherit);
  }
  .maplibregl-ctrl-group button:where(:last-child) {
    border-end-start-radius: var(--lr-map-control-button-last-radius, inherit);
    border-end-end-radius: var(--lr-map-control-button-last-radius, inherit);
  }
  .maplibregl-ctrl-group button:where(:not(:first-child)) {
    border-block-start: var(--lr-map-control-divider, var(--lr-map-control-button-border, var(--lr-border-width-thin) solid var(--lr-color-border)));
  }
  /* The native controls own their pointer tokens; the action tokens style scene, pick and drawing actions only. */
  .maplibregl-ctrl-group button:hover:where(:not(:disabled)) {
    background: var(--lr-map-control-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-brand);
  }
  .maplibregl-ctrl-group button:active:where(:not(:disabled)) {
    background: var(--lr-map-control-active-bg, ${activeFill('var(--lr-map-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  .maplibregl-ctrl-group button:focus-visible {
    ${focusRingShorthandInward}
  }
  .maplibregl-ctrl-group button:disabled {
    ${disabledControl}
  }
  .map-scene-control-icon {
    display: block;
    inline-size: var(--lr-size-1em);
    block-size: var(--lr-size-1em);
    margin-inline: auto;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .maplibregl-ctrl-group button:where([aria-pressed='true'], [aria-pressed='mixed']) {
    --_map-scene-control-fill: var(--lr-map-control-pressed-bg, var(--lr-color-brand-quiet));
    background: var(--_map-scene-control-fill);
    color: var(--lr-map-control-pressed-color, var(--lr-color-brand));
  }
  /* The pressed text colour outranks the resting hover colour, so a hovered pressed control keeps it. */
  .maplibregl-ctrl-group button:where([aria-pressed='true'], [aria-pressed='mixed']):hover:where(:not(:disabled)) {
    background: var(--lr-map-control-hover-bg, ${hoverFill('var(--_map-scene-control-fill)')});
    color: var(--lr-map-control-pressed-color, var(--lr-color-brand));
  }
  .maplibregl-ctrl-group button:where([aria-pressed='true'], [aria-pressed='mixed']):active:where(:not(:disabled)) {
    background: var(--lr-map-control-active-bg, ${activeFill('var(--_map-scene-control-fill)')});
    color: var(--lr-map-control-pressed-color, var(--lr-color-brand));
  }
  .maplibregl-ctrl-icon {
    position: relative;
    display: block;
    inline-size: var(--lr-size-1em);
    block-size: var(--lr-size-1em);
    font-size: var(--lr-font-size-lg);
  }
  .maplibregl-ctrl-icon::before,
  .maplibregl-ctrl-compass .maplibregl-ctrl-icon::after {
    content: '';
    position: absolute;
    inset: 0;
    background: currentColor;
    mask-position: center;
    mask-size: contain;
    mask-repeat: no-repeat;
  }
  .maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon::before {
    mask-image: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Cpath d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/%3E%3C/svg%3E');
  }
  .maplibregl-ctrl-zoom-out .maplibregl-ctrl-icon::before {
    mask-image: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Cpath d="M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/%3E%3C/svg%3E');
  }
  .maplibregl-ctrl-compass .maplibregl-ctrl-icon::before {
    mask-image: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Cpath d="M12 2 18 12H6Z"/%3E%3C/svg%3E');
  }
  .maplibregl-ctrl-compass .maplibregl-ctrl-icon::after {
    mask-image: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Cpath d="m12 22 6-10H6Z"/%3E%3C/svg%3E');
    opacity: var(--lr-opacity-disabled);
  }
  .maplibregl-ctrl-geolocate .maplibregl-ctrl-icon::before {
    mask-image: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Ccircle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2"/%3E%3Ccircle cx="12" cy="12" r="2"/%3E%3Cpath d="M12 2v4m0 12v4M2 12h4m12 0h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/%3E%3C/svg%3E');
  }
  .maplibregl-ctrl-scale {
    position: relative;
    box-sizing: border-box;
    display: var(--lr-map-scale-display, inline-flex);
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--lr-map-scale-min-inline-size, max-content);
    padding-block: var(--lr-map-scale-padding-block, var(--lr-space-2xs));
    padding-inline: var(--lr-map-scale-padding-inline, var(--lr-space-xs));
    border: var(--lr-map-scale-border, none);
    border-radius: var(--lr-map-scale-radius, 0);
    background: var(--lr-color-surface);
    color: var(--lr-map-scale-color, var(--lr-color-text));
    block-size: var(--lr-map-scale-block-size, auto);
    box-shadow: var(--lr-map-scale-shadow, none);
    backdrop-filter: var(--lr-map-scale-backdrop-filter, var(--lr-map-control-backdrop-filter, none));
    font-family: var(--lr-map-scale-font-family, var(--lr-font));
    font-size: var(--lr-map-scale-font-size, var(--lr-font-size-xs));
    line-height: var(--lr-map-scale-line-height, normal);
    font-variant-numeric: var(--lr-map-scale-font-variant-numeric, var(--lr-map-tabular-nums, tabular-nums));
    text-align: center;
    white-space: nowrap;
  }
  .maplibregl-ctrl.maplibregl-ctrl-scale {
    margin: var(--lr-map-scale-margin, var(--lr-map-control-gap, var(--lr-space-xs)));
  }
  /* The ruler sits in flow below the label, pulled over the block-end and inline padding to the
     padding box edge, so hiding it (display: none) also removes the room it needed. */
  .maplibregl-ctrl-scale::after {
    content: '';
    display: var(--lr-map-scale-bar-display, block);
    align-self: flex-start;
    margin-block: var(--lr-map-scale-padding-block, var(--lr-space-2xs)) calc(-1 * var(--lr-map-scale-padding-block, var(--lr-space-2xs)));
    margin-inline-start: calc(-1 * var(--lr-map-scale-padding-inline, var(--lr-space-xs)));
    box-sizing: border-box;
    inline-size: var(--_lr-map-scale-width, calc(100% + 2 * var(--lr-map-scale-padding-inline, var(--lr-space-xs))));
    block-size: var(--lr-space-xs);
    border: var(--lr-border-width-medium) solid currentColor;
    border-block-start: 0;
    pointer-events: none;
  }
  .maplibregl-ctrl-attrib a {
    display: inline-flex;
    align-items: center;
    min-inline-size: var(--lr-size-24px);
    min-block-size: var(--lr-size-24px);
    padding: var(--lr-map-attribution-link-padding, 0);
    color: var(--lr-map-attribution-link-color, var(--lr-map-attribution-color, var(--lr-color-text-quiet)));
    text-decoration: none;
  }
  .maplibregl-ctrl-attrib a:hover {
    text-decoration: underline;
  }
  .maplibregl-ctrl-attrib a:focus-visible {
    ${focusRing}
  }
  .maplibregl-ctrl-attrib-inner {
    display: var(--lr-map-attribution-content-display, flex);
    flex-wrap: wrap;
    align-items: center;
    column-gap: var(--lr-map-attribution-link-gap, 0);
    row-gap: var(--lr-map-attribution-link-row-gap, 0);
    overflow-wrap: anywhere;
  }
  .maplibregl-ctrl-attrib-button {
    display: none;
    position: absolute;
    inset-block-start: 0;
    inset-inline-end: 0;
    inline-size: var(--lr-map-attribution-toggle-size, var(--lr-map-control-size, var(--lr-icon-button-size)));
    block-size: var(--lr-map-attribution-toggle-size, var(--lr-map-control-size, var(--lr-icon-button-size)));
    padding: 0;
    border: 0;
    border-radius: var(--lr-map-attribution-toggle-radius, var(--lr-map-control-radius, var(--lr-radius-pill)));
    background: transparent;
    color: var(--lr-map-control-color, var(--lr-color-text));
    cursor: pointer;
    place-items: center;
    ${interactiveTransition}
  }
  .maplibregl-ctrl-attrib-button::before {
    content: '';
    display: block;
    inline-size: var(--lr-map-attribution-toggle-icon-size, var(--lr-size-1rem));
    block-size: var(--lr-map-attribution-toggle-icon-size, var(--lr-size-1rem));
    background: currentColor;
    mask: url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"%3E%3Ccircle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/%3E%3Cpath d="M12 10v7m0-10v.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/%3E%3C/svg%3E') center / contain no-repeat;
  }
  .maplibregl-ctrl-attrib.maplibregl-compact {
    position: relative;
    display: var(--lr-map-attribution-compact-display, block);
    align-items: center;
    min-block-size: var(--lr-map-attribution-toggle-size, var(--lr-map-control-size, var(--lr-icon-button-size)));
    padding: var(--lr-map-attribution-compact-padding, var(--lr-map-attribution-padding, 0 var(--lr-space-xs)));
    padding-inline-end: var(--lr-map-attribution-compact-padding-inline-end, var(--lr-map-attribution-toggle-size, var(--lr-map-control-size, var(--lr-icon-button-size))));
  }
  .maplibregl-ctrl-attrib.maplibregl-compact:where(.maplibregl-compact-show) {
    gap: var(--lr-map-attribution-compact-gap, 0);
    padding: var(--lr-map-attribution-expanded-padding, var(--lr-map-attribution-compact-padding, var(--lr-map-attribution-padding, 0 var(--lr-space-xs))));
    padding-inline-end: var(--lr-map-attribution-expanded-padding-inline-end, var(--lr-map-attribution-compact-padding-inline-end, var(--lr-map-attribution-toggle-size, var(--lr-map-control-size, var(--lr-icon-button-size)))));
  }
  .maplibregl-ctrl-attrib.maplibregl-compact .maplibregl-ctrl-attrib-inner {
    display: none;
  }
  .maplibregl-ctrl-attrib.maplibregl-compact .maplibregl-ctrl-attrib-button {
    display: grid;
    position: var(--lr-map-attribution-toggle-position, absolute);
    flex: 0 0 auto;
    order: var(--lr-map-attribution-toggle-order, 0);
  }
  .maplibregl-ctrl-attrib.maplibregl-compact-show .maplibregl-ctrl-attrib-inner {
    display: var(--lr-map-attribution-content-display, flex);
    position: var(--lr-map-attribution-popover-position, static);
    inset-block-end: var(--lr-map-attribution-popover-inset-block-end, auto);
    inset-inline-end: var(--lr-map-attribution-popover-inset-inline-end, auto);
    inline-size: var(--lr-map-attribution-popover-inline-size, auto);
    max-inline-size: var(--lr-map-attribution-popover-max-inline-size, none);
    max-block-size: var(--lr-map-attribution-popover-max-block-size, none);
    white-space: var(--lr-map-attribution-content-white-space, normal);
    overflow: var(--lr-map-attribution-popover-overflow, visible);
    padding: var(--lr-map-attribution-popover-padding, 0);
    border: var(--lr-map-attribution-popover-border, none);
    border-radius: var(--lr-map-attribution-popover-radius, var(--lr-map-attribution-radius, var(--lr-radius)));
    background: var(--lr-map-attribution-popover-bg, transparent);
    box-shadow: var(--lr-map-attribution-popover-shadow, none);
    backdrop-filter: var(--lr-map-attribution-popover-backdrop-filter, none);
  }
  /* The expanded credits already show the open state, so the open toggle rests transparent like the
     zoom and geolocate buttons beside it; --lr-map-attribution-toggle-open-bg opts into a fill. Hover
     and press match those native controls. */
  .maplibregl-ctrl-attrib:where([open]) .maplibregl-ctrl-attrib-button {
    --_map-attrib-fill: var(--lr-map-attribution-toggle-open-bg, transparent);
    background: var(--_map-attrib-fill);
  }
  .maplibregl-ctrl-attrib-button:hover {
    background: var(--lr-map-control-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-brand);
  }
  .maplibregl-ctrl-attrib-button:active {
    background: var(--lr-map-control-active-bg, ${activeFill('var(--lr-map-control-hover-bg, var(--lr-color-brand-quiet))')});
  }
  .maplibregl-ctrl-attrib-button:focus-visible {
    ${focusRingShorthandInward}
  }
  /* Remove the native <summary> disclosure marker (the stray "▼") on the compact-toggle button. */
  .maplibregl-ctrl-attrib summary {
    list-style: none;
    appearance: none;
    -webkit-appearance: none;
  }
  .maplibregl-ctrl-attrib summary::-webkit-details-marker {
    display: none;
  }
  .maplibregl-ctrl-attrib summary::marker {
    content: '';
  }

  /* One material for chrome: only control surfaces read the public control fill. */
  ${glassSurface('.maplibregl-ctrl-group, .maplibregl-ctrl-scale, .maplibregl-ctrl-attrib, .map-layers-control, [part~="initialization-control"]', css`var(--_lr-map-control-fill, var(--lr-color-surface))`)}
  .maplibregl-ctrl-group, .maplibregl-ctrl-scale, .maplibregl-ctrl-attrib, .map-layers-control, [part~='initialization-control'] {
    --_lr-map-control-fill: var(--lr-map-control-bg, var(--lr-color-surface));
  }
  .maplibregl-ctrl-group {
    --_lr-map-control-fill: var(--lr-map-control-group-bg, var(--lr-map-control-bg, var(--lr-color-surface)));
  }
  .maplibregl-ctrl-scale {
    --_lr-map-control-fill: var(--lr-map-scale-bg, var(--lr-map-control-bg, var(--lr-color-surface)));
  }
  @media (forced-colors: active) {
    .maplibregl-ctrl-attrib-button {
      color: ButtonText;
    }
    .maplibregl-ctrl-attrib-button::before {
      forced-color-adjust: none;
    }
    .maplibregl-ctrl-group button:where(:not(:disabled):not(:focus-visible)):is(:hover, :active),
    .maplibregl-ctrl-attrib-button:where(:not(:focus-visible)):is(:hover, :active),
    [part='initialization-activate']:where(:not(:disabled):not(:focus-visible)):is(:hover, :active) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  ${forcedColorsPart(".maplibregl-ctrl-group button:is([aria-pressed='true'], [aria-pressed='mixed']), .maplibregl-ctrl-attrib[open] .maplibregl-ctrl-attrib-button")}
`;
