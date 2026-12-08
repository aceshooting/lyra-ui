import { css } from 'lit';

/**
 * Full-viewport polygon clipped to the quad spanning a trigger and its anchored popup, driven by
 * the viewport-pixel coordinates written by `positioner.ts`. Kept in its own sheet so only
 * hover-bridge overlays import the positioner's private coordinate properties.
 */
/* policy-allow(physical-css): the quad's coordinates come from getBoundingClientRect() in
   viewport pixels, which no logical property can express. */
export const hoverBridgeGeometry = css`
  /* @internalcssprop --lr-positioner-hover-bridge-top-left-x - Written by positioner.ts.
     @internalcssprop --lr-positioner-hover-bridge-top-left-y - Written by positioner.ts.
     @internalcssprop --lr-positioner-hover-bridge-top-right-x - Written by positioner.ts.
     @internalcssprop --lr-positioner-hover-bridge-top-right-y - Written by positioner.ts.
     @internalcssprop --lr-positioner-hover-bridge-bottom-right-x - Written by positioner.ts.
     @internalcssprop --lr-positioner-hover-bridge-bottom-right-y - Written by positioner.ts.
     @internalcssprop --lr-positioner-hover-bridge-bottom-left-x - Written by positioner.ts.
     @internalcssprop --lr-positioner-hover-bridge-bottom-left-y - Written by positioner.ts. */
  position: fixed;
  inset: 0;
  clip-path: polygon(
    var(--lr-positioner-hover-bridge-top-left-x, 0) var(--lr-positioner-hover-bridge-top-left-y, 0),
    var(--lr-positioner-hover-bridge-top-right-x, 0) var(--lr-positioner-hover-bridge-top-right-y, 0),
    var(--lr-positioner-hover-bridge-bottom-right-x, 0) var(--lr-positioner-hover-bridge-bottom-right-y, 0),
    var(--lr-positioner-hover-bridge-bottom-left-x, 0) var(--lr-positioner-hover-bridge-bottom-left-y, 0)
  );
`;
