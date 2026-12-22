import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';
import { mapAnchorClosePlacement, mapAnchorSurface, mapOverlayPanel, mapOverlayPanelLayer, mapOverlayCloseButton, mapOverlayCloseButtonHover, mapOverlayCloseButtonActive } from '../../../internal/map-overlay-panel.styles.js';
import { focusRing, focusRingOffsetInset, iconHitTarget } from '../../../internal/interactive-control.styles.js';

export const styles = css`
  /* The host never generates a box, so application layout cannot become the containing block of
     the panel, which is positioned inside the owning map. The hidden attribute still removes it. */
  :host {
    display: contents !important;
  }
  :host([hidden]) {
    display: none !important;
  }
  /* The safe-area fence of this anchor inside the map allocation; placement writes its insets. */
  .fence {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  /* Placement writes position and coordinates. The rank orders the overlapping anchors of one map;
     a z-index authored on the part replaces it. Its size never tracks anything but the available
     space placement publishes, which it measures against. */
  [part~='base'] {
    ${mapOverlayPanelLayer}
    ${mapOverlayPanel}
    ${mapAnchorSurface}
    inline-size: var(--lr-map-anchor-inline-size, max-content);
    min-inline-size: min(var(--lr-map-anchor-min-inline-size, 0px), var(--lr-positioner-available-inline-size, calc(100% - var(--lr-space-s) - var(--lr-space-s))));
    max-inline-size: min(var(--lr-map-anchor-max-inline-size, var(--lr-positioner-available-inline-size, calc(100% - var(--lr-space-s) - var(--lr-space-s)))), var(--lr-positioner-available-inline-size, calc(100% - var(--lr-space-s) - var(--lr-space-s))));
    max-block-size: min(var(--lr-map-anchor-max-block-size, var(--lr-positioner-available-block-size, calc(100% - var(--lr-space-s) - var(--lr-space-s)))), var(--lr-positioner-available-block-size, calc(100% - var(--lr-space-s) - var(--lr-space-s))));
    backdrop-filter: var(--lr-map-anchor-backdrop-filter, none);
    -webkit-backdrop-filter: var(--lr-map-anchor-backdrop-filter, none);
    display: flex;
    overflow: var(--lr-map-anchor-overflow, hidden);
  }
  /* Placement and close state must survive consumer display rules on the public part. */
  [part~='base']:where([hidden]) {
    display: none !important;
  }
  [part~='base']:where([data-arrow]) {
    overflow: visible;
  }
  /* The pointer is two stacked triangles: a border-colored one the size of the arrow, and the
     surface-colored one inset by the border width (45-degree sides, so the apex retreats by
     border x sqrt(2)) that also erases the panel border where the pointer joins it. The arrow sits
     past the panel's border box, so it needs no per-placement or per-direction rules: the
     controller writes the physical left offset and which edge it hangs from. */
  [part~='arrow'] {
    --_lr-map-anchor-arrow-size: var(--lr-map-anchor-arrow-size, var(--lr-size-0-375rem));
    --_lr-map-anchor-arrow-border: var(--lr-border-width-thin);
    --_lr-map-anchor-arrow-inner: calc(var(--_lr-map-anchor-arrow-size) - 0.4142 * var(--_lr-map-anchor-arrow-border));
    position: absolute;
    width: calc(2 * var(--_lr-map-anchor-arrow-size));
    height: var(--_lr-map-anchor-arrow-size);
    pointer-events: none;
    visibility: hidden;
  }
  [part~='arrow']::before,
  [part~='arrow']::after {
    content: '';
    position: absolute;
  }
  [part~='arrow']::before {
    inset: 0;
    background: var(--lr-color-border-subtle);
  }
  [part~='arrow']::after {
    inline-size: calc(2 * var(--_lr-map-anchor-arrow-inner));
    block-size: var(--_lr-map-anchor-arrow-inner);
    inset-inline-start: calc(var(--_lr-map-anchor-arrow-size) - var(--_lr-map-anchor-arrow-inner));
    background: var(--lr-map-anchor-bg, var(--lr-color-surface-overlay));
  }
  [part~='arrow']:where([data-side='bottom']) {
    bottom: calc(-1 * (var(--_lr-map-anchor-arrow-size) + var(--_lr-map-anchor-arrow-border)));
    visibility: inherit;
  }
  [part~='arrow']:where([data-side='bottom'])::before {
    clip-path: polygon(0 0, 100% 0, 50% 100%);
  }
  [part~='arrow']:where([data-side='bottom'])::after {
    inset-block-start: calc(-1 * var(--_lr-map-anchor-arrow-border));
    clip-path: polygon(0 0, 100% 0, 50% 100%);
  }
  [part~='arrow']:where([data-side='top']) {
    top: calc(-1 * (var(--_lr-map-anchor-arrow-size) + var(--_lr-map-anchor-arrow-border)));
    visibility: inherit;
  }
  [part~='arrow']:where([data-side='top'])::before {
    clip-path: polygon(50% 0, 100% 100%, 0 100%);
  }
  [part~='arrow']:where([data-side='top'])::after {
    inset-block-end: calc(-1 * var(--_lr-map-anchor-arrow-border));
    clip-path: polygon(50% 0, 100% 100%, 0 100%);
  }
  [part~='body'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    overflow: var(--lr-map-anchor-body-overflow, auto);
    overscroll-behavior: contain;
    padding: var(--lr-map-anchor-padding, var(--lr-space-m));
    padding-inline-end: calc(var(--lr-map-anchor-padding, var(--lr-space-m)) + var(--lr-map-anchor-close-reservation, 0px));
  }
  :host([fill]) [part~='body'] {
    display: flex;
    flex-direction: column;
    overflow: var(--lr-map-anchor-body-overflow, clip);
    padding-inline-end: var(--lr-map-anchor-padding, var(--lr-space-m));
  }
  :host([fill]) [part~='body'] ::slotted(*) {
    flex: 1 1 auto;
    min-block-size: 0;
  }
  /* The body takes a tab stop only while it overflows, so keyboard users can scroll long details. */
  [part~='body']:focus-visible {
    ${focusRing}
    ${focusRingOffsetInset}
  }
  /* Its own column at the block-start, inline-end corner, so content never renders under it. */
  [part~='close-button'] {
    ${iconHitTarget}
    min-inline-size: max(var(--lr-size-24px), var(--lr-map-anchor-close-inline-size, var(--lr-icon-button-size)));
    min-block-size: max(var(--lr-size-24px), var(--lr-map-anchor-close-block-size, var(--lr-icon-button-size)));
    flex: none;
    align-self: flex-start;
    display: inline-flex;
    ${mapAnchorClosePlacement}
    margin: var(--lr-map-anchor-close-margin, var(--lr-space-xs));
    ${mapOverlayCloseButton}
    border-radius: var(--lr-map-anchor-close-radius, var(--lr-radius));
    color: var(--lr-map-anchor-close-color, var(--lr-color-text-quiet));
    transition: var(--lr-transition-interactive);
    ${iconCentring}
  }
  [part~='close-button']:where(:hover) {
    ${mapOverlayCloseButtonHover}
  }
  [part~='close-button']:where(:active) {
    ${mapOverlayCloseButtonActive}
  }
  [part~='close-button']:focus-visible {
    ${focusRing}
    ${focusRingOffsetInset}
  }
  [part~='close-icon'] {
    display: inline-flex;
    font-size: var(--lr-font-size-lg);
  }
  @media (forced-colors: active) {
    /* Forced colors strip decorative backgrounds, so paint the clipped pointer triangles in system colors. */
    [part~='arrow']::before {
      forced-color-adjust: none;
      background: CanvasText;
    }
    [part~='arrow']::after {
      forced-color-adjust: none;
      background: Canvas;
    }
    /* Forced colors flatten the hover and pressed fills, so the close button gets a system edge. */
    [part~='close-button']:where(:hover:not(:focus-visible)) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    /* The whole edge is set, so a keyboard or touch press without hover still draws it inside. */
    [part~='close-button']:where(:active:not(:focus-visible)) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
