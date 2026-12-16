import { css } from 'lit';
import { activeFill } from './interactive-control.styles.js';

/**
 * The surface chrome of an overlay panel anchored inside a map (`lr-map` anchor slot and
 * `lr-map-anchor`): sizing against the placement's published available space, border, radius,
 * surface, text and elevation. The caller owns position, z-index, display and overflow, which
 * differ per surface.
 */
export const mapOverlayPanel = css`
  box-sizing: border-box;
  inline-size: max-content;
  max-inline-size: var(--lr-positioner-available-inline-size, calc(100% - var(--lr-space-s) - var(--lr-space-s)));
  max-block-size: var(--lr-positioner-available-block-size, calc(100% - var(--lr-space-s) - var(--lr-space-s)));
  border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  border-radius: var(--lr-radius);
  background: var(--lr-color-surface-overlay);
  color: var(--lr-color-text);
  box-shadow: var(--lr-shadow-m);
  white-space: normal;
  text-transform: none;
  letter-spacing: normal;
  overflow-wrap: anywhere;
`;

/** The stacking order shared by every map overlay panel, including the rank of sibling anchors. */
export const mapOverlayPanelLayer = css`
  position: absolute;
  z-index: calc(var(--lr-layer-content) + 1 + var(--_lr-map-anchor-rank, 0));
`;

/** Resting chrome of a panel close button, excluding the hit target and focus ring the caller composes. */
export const mapOverlayCloseButton = css`
  padding: 0;
  border: 0;
  border-radius: var(--lr-radius);
  background: transparent;
  color: var(--lr-color-text-quiet);
  font: inherit;
  /* An inherited tall line-height would grow the glyph's line box past the hit-area square. */
  line-height: var(--lr-line-height-none, 1);
  cursor: pointer;
`;

/** Declarations for the hover state of a panel close button. */
export const mapOverlayCloseButtonHover = css`
  background: var(--lr-map-popup-close-button-hover-bg, var(--lr-color-brand-quiet));
  color: var(--lr-map-popup-close-button-hover-color, var(--lr-color-brand));
`;

/** Declarations for the pressed state of a panel close button. */
export const mapOverlayCloseButtonActive = css`
  background: var(--lr-map-popup-close-button-active-bg, ${activeFill('var(--lr-map-popup-close-button-hover-bg, var(--lr-color-brand-quiet))')});
  color: var(--lr-map-popup-close-button-active-color, var(--lr-color-brand));
`;

/** Surface overrides shared by the standalone and slotted map anchors. */
export const mapAnchorSurface = css`
  z-index: var(--lr-map-anchor-z-index, calc(var(--lr-layer-content) + 1 + var(--_lr-map-anchor-rank, 0)));
  color: var(--lr-map-anchor-color, var(--lr-color-text));
  background: var(--lr-map-anchor-bg, var(--lr-color-surface-overlay));
  border-radius: var(--lr-map-anchor-radius, var(--lr-radius));
  box-shadow: var(--lr-map-anchor-shadow, var(--lr-shadow-m));
`;

/** Logical placement of a close action inside its anchor's positioned surface. */
export const mapAnchorClosePlacement = css`
  position: var(--lr-map-anchor-close-position, relative);
  inset-block-start: var(--lr-map-anchor-close-inset-block-start, auto);
  inset-inline-end: var(--lr-map-anchor-close-inset-inline-end, auto);
  inline-size: var(--lr-map-anchor-close-inline-size, auto);
  block-size: var(--lr-map-anchor-close-block-size, auto);
  z-index: var(--lr-map-anchor-close-z-index, auto);
`;
