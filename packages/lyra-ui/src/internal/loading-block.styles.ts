import { css } from 'lit';

/**
 * A size-stable loading placeholder block shared by the data-display components that offer a
 * `loading` state (`lr-stat`, `lr-lite-chart`). The block is decorative: callers render it
 * `aria-hidden` and announce the busy state through `aria-busy` on the host. It pulses with the
 * ambient transition token and holds still under `prefers-reduced-motion`.
 */
export const loadingBlockStyles = css`
  .lr-loading-block {
    display: block;
    box-sizing: border-box;
    background: var(--lr-skeleton-color, var(--lr-color-neutral-fill-normal));
    border-radius: var(--lr-skeleton-border-radius, var(--lr-radius));
    animation: lr-loading-block-pulse var(--lr-transition-ambient) infinite;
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
`;
