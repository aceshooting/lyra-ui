import { css } from 'lit';
import { focusRingShorthandInward, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import {
  mapOverlayCloseButton,
  mapOverlayCloseButtonActive,
  mapOverlayCloseButtonHover,
  mapOverlayPanel,
} from '../../../internal/map-overlay-panel.styles.js';

export const mapMarkerRuntimeStyles = css`
  .maplibregl-marker {
    color: var(--lr-color-brand);
    position: absolute;
    top: 0;
    /* policy-allow(physical-css): MapLibre projects marker transforms from the canvas top-left. */
    left: 0;
    inline-size: max-content;
    min-inline-size: var(--lr-size-1-5rem);
    min-block-size: var(--lr-size-1-5rem);
    box-sizing: border-box;
    will-change: transform;
  }
  .maplibregl-marker > svg {
    color: var(--_marker-color, inherit);
  }
  /* Interactive markers get role="button"/tabindex in configureMarkerInteraction() -- filter
     (not transform, which MapLibre owns inline for positioning) and outline keep the hover/focus
     affordance from fighting the marker's own placement. */
  .maplibregl-marker[role='button'] {
    cursor: pointer;
  }
  /* A halo, not brightness(): multiplying every channel leaves a pure black or white marker
     unchanged, while a drop-shadow follows any marker silhouette in any colour. */
  .maplibregl-marker:where([aria-current='location']),
  .maplibregl-marker[role='button']:hover {
    filter: drop-shadow(0 0 var(--lr-size-2px) var(--lr-map-marker-hover-halo-color, var(--lr-color-brand)));
  }
  .maplibregl-marker[role='button']:active {
    filter: drop-shadow(0 0 calc(2 * var(--lr-size-2px)) var(--lr-map-marker-hover-halo-color, var(--lr-color-brand)));
  }
  .maplibregl-marker:where([aria-current='location'])::after {
    content: '';
    position: absolute;
    inset: calc(-1 * var(--lr-size-2px));
    border: var(--lr-size-2px) solid var(--lr-color-brand);
    border-radius: var(--lr-radius-pill);
    box-shadow: 0 0 0 var(--lr-size-2px) var(--lr-color-surface);
    pointer-events: none;
  }
  .maplibregl-marker[role='button']:focus-visible {
    ${focusRingShorthandInward}
  }
  .maplibregl-popup {
    position: absolute;
    top: 0;
    /* policy-allow(physical-css): popup transforms share the peer's physical projection origin. */
    left: 0;
    z-index: var(--lr-layer-content);
    display: flex;
    will-change: transform;
    pointer-events: none;
    color: var(--lr-color-text);
    font-family: var(--lr-font);
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-normal);
  }
  .maplibregl-popup-anchor-top,
  .maplibregl-popup-anchor-top-left,
  .maplibregl-popup-anchor-top-right {
    flex-direction: column;
  }
  .maplibregl-popup-anchor-bottom,
  .maplibregl-popup-anchor-bottom-left,
  .maplibregl-popup-anchor-bottom-right {
    flex-direction: column-reverse;
  }
  .maplibregl-popup-anchor-left {
    flex-direction: row;
  }
  .maplibregl-popup-anchor-right {
    flex-direction: row-reverse;
  }
  /* MapLibre chooses anchors in physical viewport coordinates. Only the decorative tip needs a fixed direction. */
  :host(:dir(rtl)) :is(.maplibregl-popup-anchor-left, .maplibregl-popup-anchor-right) > .maplibregl-popup-tip { order: 1; }
  .maplibregl-popup-tip {
    direction: ltr;
    inline-size: 0;
    block-size: 0;
    border: var(--lr-size-0-625rem) solid transparent;
    z-index: var(--lr-layer-content);
  }
  :is(.maplibregl-popup-anchor-top, .maplibregl-popup-anchor-top-left, .maplibregl-popup-anchor-top-right) .maplibregl-popup-tip {
    border-block-start: none;
    border-block-end-color: var(--lr-color-surface-overlay);
  }
  :is(.maplibregl-popup-anchor-bottom, .maplibregl-popup-anchor-bottom-left, .maplibregl-popup-anchor-bottom-right) .maplibregl-popup-tip {
    border-block-end: none;
    border-block-start-color: var(--lr-color-surface-overlay);
  }
  :is(.maplibregl-popup-anchor-top, .maplibregl-popup-anchor-bottom, .maplibregl-popup-anchor-left, .maplibregl-popup-anchor-right) .maplibregl-popup-tip { align-self: center; }
  :is(.maplibregl-popup-anchor-top-left, .maplibregl-popup-anchor-bottom-left) .maplibregl-popup-tip { align-self: self-start; border-inline-start: none; }
  :is(.maplibregl-popup-anchor-top-right, .maplibregl-popup-anchor-bottom-right) .maplibregl-popup-tip { align-self: self-end; border-inline-end: none; }
  .maplibregl-popup-anchor-left .maplibregl-popup-tip { border-inline-start: none; border-inline-end-color: var(--lr-color-surface-overlay); }
  .maplibregl-popup-anchor-right .maplibregl-popup-tip { border-inline-end: none; border-inline-start-color: var(--lr-color-surface-overlay); }
  .maplibregl-popup-content {
    ${mapOverlayPanel}
    position: relative;
    inline-size: auto;
    max-inline-size: 100%;
    max-block-size: calc(100cqb - var(--lr-space-s) - var(--lr-space-s));
    overflow: auto;
    min-inline-size: var(--lr-icon-button-size);
    padding: var(--lr-space-m);
    padding-inline-end: calc(var(--lr-icon-button-size) + var(--lr-space-xs));
    pointer-events: auto;
  }
  .maplibregl-popup-close-button {
    position: absolute;
    inset-block-start: 0;
    inset-inline-end: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    ${iconHitTarget}
    ${mapOverlayCloseButton}
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }
  .maplibregl-popup-close-button:where(:hover) {
    ${mapOverlayCloseButtonHover}
  }
  .maplibregl-popup-close-button:where(:active) {
    ${mapOverlayCloseButtonActive}
  }
  .maplibregl-popup-close-button:where(:focus-visible) {
    ${focusRingShorthandInward}
  }
  @media (forced-colors: active) {
    .maplibregl-marker:where([aria-current='location'])::after {
      border-color: Highlight;
      box-shadow: none;
    }
    .maplibregl-popup-close-button:where(:hover:not(:focus-visible)) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    .maplibregl-popup-close-button:where(:active:not(:focus-visible)) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
