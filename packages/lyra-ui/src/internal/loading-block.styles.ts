import { css } from 'lit';

/**
 * A size-stable loading placeholder block shared by the data-display components that offer a
 * `loading` state (`lr-stat`, `lr-lite-chart`). The block is decorative: callers render it
 * `aria-hidden` and announce the busy state through `aria-busy` on the host. It pulses with the
 * ambient transition token, holds still under `prefers-reduced-motion` and `data-lr-motion="reduce"`,
 * and stays outlined under forced colors.
 */
export const loadingBlockStyles = css`
  .lr-loading-block {
    display: block;
    box-sizing: border-box;
    background: var(--lr-skeleton-color, var(--lr-color-neutral-fill-normal));
    border-radius: var(--lr-skeleton-border-radius, var(--lr-radius));
    animation: var(--_lr-motion-animation, lr-loading-block-pulse var(--lr-transition-ambient) infinite);
  }
  @keyframes lr-loading-block-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.4;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .lr-loading-block {
      animation: none;
    }
  }
  /* Forced colors replace the background-only fill with the page background; an inset edge keeps
     the placeholder's extent visible. */
  @media (forced-colors: active) {
    .lr-loading-block {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
