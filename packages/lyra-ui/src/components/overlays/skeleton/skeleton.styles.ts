import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-block;
    inline-size: var(--lr-skeleton-w, 100%);
    block-size: var(--lr-skeleton-h, var(--lr-size-1em));
  }
  [part~='indicator'] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
    background: var(--lr-skeleton-color, var(--color, var(--lr-color-neutral-fill-normal)));
    border-radius: var(--lr-skeleton-border-radius, var(--border-radius, var(--lr-radius)));
  }
  :host([shape='circle']) [part~='indicator'] {
    border-radius: 50%;
  }
  [part~='indicator'][data-effect='pulse'] {
    animation: var(--_lr-motion-animation, lr-skeleton-pulse var(--lr-transition-ambient) infinite);
  }
  /* The shared motion switch is none under a reduced-motion preference, and none is also a valid
     background-image: a stopped sheen leaves no static highlight band, as in the media query below. */
  [part~='indicator'][data-effect='sheen'] {
    background-image: var(
      --_lr-motion-animation,
      linear-gradient(
        90deg,
        var(--lr-skeleton-color, var(--color, var(--lr-color-neutral-fill-normal))) 0%,
        var(--lr-skeleton-sheen-color, var(--sheen-color, var(--lr-color-surface))) 50%,
        var(--lr-skeleton-color, var(--color, var(--lr-color-neutral-fill-normal))) 100%
      )
    );
    background-size: 200% 100%;
    animation: var(--_lr-motion-animation, lr-skeleton-sheen var(--lr-transition-ambient) infinite);
  }
  /* background-position percentages are physical, so the sheen always travels left-to-right; play
     the same keyframes backwards under RTL to sweep in the reading direction. animation-direction
     rather than a second animation-name leaves the reduced-motion 'animation: none !important'
     below in charge of disabling it. */
  :host(:dir(rtl)) [part~='indicator'][data-effect='sheen'] {
    animation-direction: reverse;
  }
  @keyframes lr-skeleton-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.4;
    }
  }
  @keyframes lr-skeleton-sheen {
    0% {
      background-position: 200% 0;
    }
    100% {
      background-position: -200% 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part~='indicator'] {
      animation: none !important;
    }
    [part~='indicator'][data-effect='sheen'] {
      background-image: none;
    }
  }
  /* Forced colors replace the background-only fill with the page background; an inset edge keeps
     the placeholder's extent visible. */
  @media (forced-colors: active) {
    [part~='indicator'] {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
