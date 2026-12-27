import { css, type CSSResultGroup } from 'lit';
import { glassSurfaceFor } from '../../../internal/glass-surface.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  disabledControl,
  focusRing,
  focusRingRoom,
  hoverFill,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: none;
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
    pointer-events: none;
    --_lr-action-bar-inset-i: var(--lr-action-bar-inset-inline, var(--lr-space-m));
    --_lr-action-bar-offset-fixed: var(--lr-action-bar-offset, var(--lr-space-l));
    --_lr-action-bar-offset-sticky: var(--lr-action-bar-offset, var(--lr-space-m));
  }
  /* On the parts too, so a token set through ::part() counts there. */
  :host,
  [part~="actions"],
  [part~="end"] {
    --_lr-action-bar-sub-gap: var(--lr-action-bar-gap, var(--lr-space-xs));
  }

  :host([open]) {
    display: flex;
    justify-content: center;
  }

  :host([open]:not([sticky])) {
    position: fixed;
    inset-inline-start: max(var(--_lr-action-bar-inset-i), var(--lr-safe-area-inline-start));
    inset-inline-end: max(var(--_lr-action-bar-inset-i), var(--lr-safe-area-inline-end));
    inset-block-end: max(var(--_lr-action-bar-offset-fixed), var(--lr-safe-area-bottom));
    inset-block-start: auto;
    z-index: var(--lr-action-bar-z-index, var(--lr-layer-popover));
  }

  :host([open][placement='top']:not([sticky])) {
    inset-block-end: auto;
    inset-block-start: max(var(--_lr-action-bar-offset-fixed), var(--lr-safe-area-top));
  }

  :host([open][sticky]) {
    position: sticky;
    inset-block-end: var(--_lr-action-bar-offset-sticky);
    inset-block-start: auto;
    z-index: var(--lr-action-bar-z-index, var(--lr-layer-sticky));
    padding-inline: var(--lr-action-bar-inset-inline, var(--lr-space-s));
  }

  :host([open][sticky][placement='top']) {
    inset-block-end: auto;
    inset-block-start: var(--_lr-action-bar-offset-sticky);
  }

  [part='toolbar'] {
    position: relative;
    pointer-events: auto;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    inline-size: fit-content;
    max-inline-size: min(100%, var(--lr-action-bar-max-inline-size, var(--lr-size-48rem)));
    min-inline-size: 0;
    gap: var(--lr-action-bar-gap, var(--lr-space-s));
    padding: var(--lr-action-bar-padding, max(var(--lr-space-xs), ${focusRingRoom}) var(--lr-space-s));
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--lr-color-surface-container-high));
    ${overlaySurface}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-compact);
    animation: var(
      --_lr-motion-animation,
      lr-action-bar-enter var(--_lr-motion-duration, var(--lr-duration-fast)) var(--lr-easing-standard)
    );
  }

  :host([placement='top']) [part='toolbar'] {
    animation-name: var(--_lr-motion-animation, lr-action-bar-enter-top);
  }

  [part='toolbar']:focus-visible {
    ${focusRing}
  }

  [part='count'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
    padding-inline: var(--lr-space-xs) var(--lr-space-s);
    border-inline-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    font-weight: var(--lr-font-weight-semibold);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow-wrap: anywhere;
  }

  [part='actions'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--_lr-action-bar-sub-gap);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  [part='end'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--_lr-action-bar-sub-gap);
    margin-inline-start: auto;
    min-inline-size: 0;
    max-inline-size: 100%;
  }


  ::slotted(*) {
    max-inline-size: 100%;
  }

  [part='clear-button'] {
    --_lr-clear-bg: var(--lr-icon-button-bg, transparent);
    --_lr-clear-surface: var(--lr-icon-button-bg, var(--lr-overlay-surface, var(--lr-color-surface-container-high)));
    --_lr-clear-hover-border: var(--lr-icon-button-hover-border, var(--lr-icon-button-border, 0));
    --_lr-clear-hover-color: var(--lr-icon-button-hover-color, var(--lr-color-text));
    --_lr-clear-hover-bg: var(
      --lr-icon-button-hover-bg,
      var(
        --lr-action-bar-clear-hover-bg,
        ${hoverFill('var(--_lr-clear-surface)')}
      )
    );
    --_lr-clear-active-bg: var(
      --lr-icon-button-active-bg,
      ${activeFill(
        'var(--lr-icon-button-hover-bg, var(--lr-action-bar-clear-hover-bg, var(--_lr-clear-surface)))',
      )}
    );
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: var(--lr-icon-button-border, 0);
    border-radius: var(--lr-icon-button-radius, var(--lr-radius-xs));
    background: var(--_lr-clear-bg);
    color: var(--lr-icon-button-color, var(--lr-color-text-quiet));
    font: inherit;
    cursor: pointer;
    ${iconHitTarget}
    ${iconCentring}
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }

  [part='clear-button']:where(:not(:disabled):not([aria-disabled='true'])):hover {
    border: var(--_lr-clear-hover-border);
    background: var(--_lr-clear-hover-bg);
    color: var(--_lr-clear-hover-color);
  }

  [part='clear-button']:where(:not(:disabled):not([aria-disabled='true'])):active {
    border: var(--lr-icon-button-active-border, var(--_lr-clear-hover-border));
    background: var(--_lr-clear-active-bg);
    color: var(--lr-icon-button-active-color, var(--_lr-clear-hover-color));
  }

  [part='clear-button']:focus-visible {
    ${focusRing}
  }

  [part='clear-button']:disabled,
  [part='clear-button'][aria-disabled='true'] {
    ${disabledControl}
  }

  [part='clear-icon'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: var(--lr-font-size-m);
    line-height: var(--lr-line-height-none);
  }

  @keyframes lr-action-bar-enter {
    from {
      opacity: 0;
      transform: translateY(var(--lr-space-xs));
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @keyframes lr-action-bar-enter-top {
    from {
      opacity: 0;
      transform: translateY(calc(-1 * var(--lr-space-xs)));
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  @container (max-width: 24rem) {
    [part='toolbar'] {
      inline-size: 100%;
      padding: var(--lr-action-bar-padding, max(var(--lr-space-xs), ${focusRingRoom}));
    }

    [part='count'] {
      border-inline-end: 0;
      padding-inline-end: var(--lr-space-xs);
      white-space: normal;
    }

    [part='end'] {
      margin-inline-start: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='toolbar'] {
      animation: none;
    }
  }

`, ...glassSurfaceFor("[part='toolbar']"), css`
  @media (forced-colors: active) {
    [part='toolbar'] {
      border: var(--lr-border-width-thin) solid CanvasText;
      background: Canvas;
      color: CanvasText;
    }

    [part='clear-button']:where(:not(:disabled):not([aria-disabled='true'])):hover,
    [part='clear-button']:where(:not(:disabled):not([aria-disabled='true'])):active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
    }

    [part='clear-button']:where(:not(:disabled):not([aria-disabled='true'])):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }

    [part='clear-button']:where(:not(:disabled):not([aria-disabled='true'])):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`];
