import { activeFill, focusRingShorthand, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { nativeControlSurface } from '../../../internal/native-control-surface.styles.js';

export const styles = css`
  :host {
    position: absolute;
    inset: 0;
    display: block;
    pointer-events: none;
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="rect"] {
    --_lr-hl-active-w: var(--lr-highlight-layer-active-outline-width, var(--lr-border-width-thick));
  }
  [part='base'] {
    position: absolute;
    inset: 0;
  }
  [part='rect'] {
    --_lr-highlight-layer-tone: var(--lr-color-brand);
    --_lr-highlight-layer-tint: color-mix(in srgb, var(--_lr-highlight-layer-tone) 20%, transparent);
    --_lr-highlight-layer-width: var(--lr-highlight-layer-outline-width, var(--lr-border-width-thin));
    --_lr-highlight-layer-background: var(
      --lr-highlight-layer-accent-bg,
      var(--_lr-highlight-layer-tint)
    );
    --_lr-highlight-layer-outline: var(
      --lr-highlight-layer-accent-outline,
      var(--_lr-highlight-layer-tone)
    );
    position: absolute;
    pointer-events: none;
    border-radius: var(--lr-radius-xs);
    background: var(--_lr-highlight-layer-background);
    outline: var(--_lr-highlight-layer-width) solid var(--_lr-highlight-layer-outline);
    outline-offset: calc(-1 * min(var(--_lr-highlight-layer-width), var(--lr-border-width-thin)));
  }
  [part='rect-target'] {
    position: absolute;
    z-index: var(--lr-layer-content);
    pointer-events: auto;
    cursor: pointer;
    transform: translate(-50%, -50%);
  }
  :where([part='rect-target']:hover, [part='rect-target']:active) + [part='rect'] {
    --_lr-highlight-layer-width: var(--lr-highlight-layer-outline-width, var(--lr-border-width-medium));
  }
  :where([part='rect-target']:active) + [part='rect'] {
    background: ${activeFill('var(--_lr-highlight-layer-background)')};
  }
  [part='rect']:where([data-tone='success']) {
    --_lr-highlight-layer-tone: var(--lr-color-success);
    --_lr-highlight-layer-background: var(
      --lr-highlight-layer-success-bg,
      var(--_lr-highlight-layer-tint)
    );
    --_lr-highlight-layer-outline: var(
      --lr-highlight-layer-success-outline,
      var(--_lr-highlight-layer-tone)
    );
  }
  [part='rect']:where([data-tone='warning']) {
    --_lr-highlight-layer-tone: var(--lr-color-warning);
    --_lr-highlight-layer-background: var(
      --lr-highlight-layer-warning-bg,
      var(--_lr-highlight-layer-tint)
    );
    --_lr-highlight-layer-outline: var(
      --lr-highlight-layer-warning-outline,
      var(--_lr-highlight-layer-tone)
    );
  }
  [part='rect']:where([data-tone='danger']) {
    --_lr-highlight-layer-tone: var(--lr-color-danger);
    --_lr-highlight-layer-background: var(
      --lr-highlight-layer-danger-bg,
      var(--_lr-highlight-layer-tint)
    );
    --_lr-highlight-layer-outline: var(
      --lr-highlight-layer-danger-outline,
      var(--_lr-highlight-layer-tone)
    );
  }
  [part='rect']:where([data-tone='neutral']) {
    --_lr-highlight-layer-tone: var(--lr-color-text-quiet);
    --_lr-highlight-layer-background: var(
      --lr-highlight-layer-neutral-bg,
      var(--_lr-highlight-layer-tint)
    );
    --_lr-highlight-layer-outline: var(
      --lr-highlight-layer-neutral-outline,
      var(--_lr-highlight-layer-tone)
    );
  }
  [part='rect']:where([data-active]) {
    --_lr-highlight-layer-width: var(--_lr-hl-active-w);
  }
  [part='rect-target']:focus-visible {
    ${focusRingShorthand}
  }
  [part='highlight-actions'] {
    position: absolute;
    z-index: var(--lr-layer-content);
    inset-inline: 0;
    inset-block-end: 0;
    display: grid;
    gap: var(--lr-space-xs);
    max-block-size: 50%;
    overflow-y: auto;
    padding: var(--lr-space-xs);
    /* The list is a scroll container: its own scrollbar and the gaps between actions must take
       the pointer so dragging and wheel scrolling reach the list rather than the page beneath. */
    pointer-events: auto;
  }
  [part='highlight-action'] {
    ${iconHitTarget}
    ${nativeControlSurface}
    background: var(--lr-highlight-layer-action-bg, var(--lr-color-surface));
    ${interactiveTransition}
    border-radius: var(--lr-radius-xs);
    overflow-wrap: anywhere;
    text-align: start;
    pointer-events: auto;
    cursor: pointer;
  }
  [part='highlight-action']:hover {
    background: var(--lr-highlight-layer-action-hover-bg, var(--lr-color-surface-raised));
  }
  [part='highlight-action']:active {
    background: var(--lr-highlight-layer-action-active-bg, ${activeFill('var(--lr-highlight-layer-action-hover-bg, var(--lr-color-surface-raised))')});
  }
  [part='highlight-action']:focus-visible {
    ${focusRingShorthand}
  }
  /* The action matching activeHighlightId carries aria-current; an outline (unlike a fill) also
     survives forced colors and leaves the hover and press fills untouched. */
  [part='highlight-action']:where([aria-current='true']) {
    outline: var(--lr-border-width-thick) solid var(--lr-highlight-layer-accent-outline, var(--lr-color-brand));
    outline-offset: calc(-1 * var(--lr-border-width-thick));
  }
  ${forcedColorsInteractiveOutline("[part='highlight-action']:not([aria-current='true'])")}
  [part='rect']:where([data-flash]) {
    background: var(
      --lr-highlight-layer-flash-bg,
      color-mix(in srgb, var(--lr-color-brand) 30%, transparent)
    );
    animation: var(--_lr-motion-animation, lr-highlight-layer-flash var(--lr-transition-ambient));
  }
  @keyframes lr-highlight-layer-flash {
    from {
      opacity: 1;
    }
    to {
      opacity: 0.45;
    }
  }
  /* The static flash also applies when the page opts into reduced motion via data-lr-motion. */
  [part='rect']:where([data-flash='reduced']) {
    animation: none;
    background: var(--_lr-highlight-layer-background);
    --_lr-highlight-layer-width: var(--_lr-hl-active-w);
  }
  @media (prefers-reduced-motion: reduce) {
    [part='rect']:where([data-flash]) {
      animation: none;
      background: var(--_lr-highlight-layer-background);
      --_lr-highlight-layer-width: var(--_lr-hl-active-w);
    }
  }
  @media (forced-colors: active) {
    [part='rect'] {
      forced-color-adjust: none;
      background: transparent;
      outline-color: Highlight;
    }
    [part='rect']:where([data-flash]) {
      animation: none;
      outline-style: dashed;
      --_lr-highlight-layer-width: var(--_lr-hl-active-w);
    }
  }
`;
