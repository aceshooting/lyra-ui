import { activeFill, disabledControl, focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    align-items: center;
    gap: var(--lr-space-xs);
  }
  :host([disabled]) {
    cursor: not-allowed;
  }
  [part='trigger'] {
    font: inherit;
    display: inline-flex;
    position: relative;
    inline-size: var(--lr-push-to-talk-size, var(--lr-size-3rem));
    block-size: var(--lr-push-to-talk-size, var(--lr-size-3rem));
    ${iconHitTarget}
    border-radius: 50%;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    cursor: pointer;
    touch-action: none;
    ${interactiveTransition}
    ${iconCentring}
  }
  [part='trigger']:focus-visible {
    ${focusRing}
  }
  [part='trigger']:disabled {
    ${disabledControl}
  }
  /* :where() leaves this at (0,1,0) so the pressed rule below -- same specificity, later in source
     order -- still wins during the hold. It buys nothing against a consumer's own
     ::part(trigger):hover: encapsulation context sorts before specificity, so an outer normal
     declaration wins whatever this rule weighs. */
  :where([part='trigger']):hover:where(:not(:disabled)) {
    background: var(--lr-push-to-talk-trigger-hover-bg, var(--lr-color-brand-quiet));
  }
  /* Press-and-hold is this component's entire interaction, so the pressed fill is the
     hold-registered signal, not decoration; it appears the instant the pointer goes down, before
     the recording state and its pulse ring have anything to show. */
  :where([part='trigger']):active:where(:not(:disabled)) {
    background: var(--lr-push-to-talk-trigger-active-bg,
      ${activeFill('var(--lr-push-to-talk-trigger-hover-bg, var(--lr-color-brand-quiet))')});
  }
  :host([data-state='recording']) [part='trigger'] {
    border-color: var(
      --lr-push-to-talk-trigger-recording-border-color,
      var(--lr-push-to-talk-recording-color, var(--lr-color-danger))
    );
    color: var(
      --lr-push-to-talk-trigger-recording-color,
      var(--lr-push-to-talk-recording-color, var(--lr-color-danger))
    );
  }
  [part='icon'] {
    display: inline-flex;
    line-height: var(--lr-line-height-none);
  }
  [part='pulse'] {
    display: grid;
    place-items: center;
    position: absolute;
    inset: calc(-1 * var(--lr-size-4px));
    border-radius: 50%;
    /* The aggregate recording color stays the shared fallback; the ring can be retinted
       independently of the trigger's border and foreground. */
    border: var(--lr-border-width-medium) solid
      var(
        --lr-push-to-talk-pulse-recording-border-color,
        var(--lr-push-to-talk-recording-color, var(--lr-color-danger))
      );
    pointer-events: none;
    /* The look of a still ring: the running pulse overrides it, and every reduced-motion path drops
       the pulse. */
    opacity: 0.6;
    animation: var(--_lr-motion-animation, lr-push-to-talk-pulse var(--lr-transition-ambient) infinite);
  }
  @keyframes lr-push-to-talk-pulse {
    0%,
    100% {
      transform: scale(0.9);
      opacity: 0.7;
    }
    50% {
      transform: scale(1.15);
      opacity: 0.2;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part='pulse'] {
      animation: none !important;
    }
  }
  [part='status'] {
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
    text-align: center;
  }
  [part='timer'] {
    font-size: var(--lr-font-size-sm);
    font-variant-numeric: tabular-nums;
    color: var(--lr-color-text-quiet);
  }
  @media (forced-colors: active) {
    :where([part='trigger']):hover:where(:not(:disabled)) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    :where([part='trigger']):active:where(:not(:disabled)) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: HighlightText;
      color: HighlightText;
    }
    :host([data-state='recording']) [part='trigger']:not(:disabled) {
      forced-color-adjust: none;
      background: Highlight;
      border-color: HighlightText;
      color: HighlightText;
    }
    [part='trigger']:disabled,
    :host([data-state='recording']) [part='trigger']:disabled {
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
    :host([data-state='recording']) [part='trigger']:disabled {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :host([data-state='recording']) [part='pulse'] {
      border-color: Highlight;
    }
  }
`;
