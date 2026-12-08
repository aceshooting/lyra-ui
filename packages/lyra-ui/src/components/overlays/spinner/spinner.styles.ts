import { css } from 'lit';

export const styles = css`
  :host { display: inline-block; max-inline-size: 100%; color: var(--lr-color-brand); }
  [part~='base'] { display: inline-flex; align-items: center; justify-content: center; min-inline-size: 0; max-inline-size: 100%; }
  [part~='spinner-indicator'] {
    flex: none;
    inline-size: var(--lr-spinner-size, var(--lr-size-1-25rem));
    block-size: var(--lr-spinner-size, var(--lr-size-1-25rem));
    border: var(--lr-spinner-track-width, var(--track-width, var(--lr-border-width-medium))) solid
      var(--lr-spinner-track-color, var(--track-color, var(--lr-color-brand-quiet)));
    border-block-start-color: var(--lr-spinner-indicator-color, var(--indicator-color, var(--lr-color-brand)));
    border-radius: var(--lr-radius-pill);
    animation: var(--_lr-motion-animation, lr-spin var(--lr-spinner-duration, var(--speed, var(--lr-transition-ambient))) infinite);
  }
  /* 'after' renders the slotted label in flow next to the spinner. Every other placement sets the
     native hidden state on the wrapper, removing it from rendering and the accessibility tree. */
  :host([label-placement='after']) [part='label'] { display: inline-flex; flex: 1 1 auto; align-items: center; min-inline-size: 0; max-inline-size: 100%; overflow: hidden; overflow-wrap: break-word; margin-inline-start: var(--lr-space-2xs); color: var(--lr-color-text); font-size: var(--lr-font-size-sm); }
  :host([label-placement='after']) [part='label'] ::slotted(*) { min-inline-size: 0; max-inline-size: 100%; overflow-wrap: break-word; }
  @keyframes lr-spin { to { transform: rotate(1turn); } }
  @media (prefers-reduced-motion: reduce) { [part~='spinner-indicator'] { animation: none; } }
  /* Forced colors repaint both borders in one system colour, which would hide the moving segment. */
  @media (forced-colors: active) {
    [part~='spinner-indicator'] {
      forced-color-adjust: none;
      border-color: GrayText;
      border-block-start-color: Highlight;
    }
  }
`;
