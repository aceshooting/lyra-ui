import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { css, type CSSResultGroup } from 'lit';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    /* Backdrop scrim color, component-specific so a host can retheme it without a raw literal in
       the public API -- same rationale as lr-dialog's own --lr-dialog-overlay-color. */
    --_lr-tour-backdrop-color: var(--lr-color-overlay);
    --_lr-tour-spotlight-radius: var(--lr-radius);
    --_lr-tour-spotlight-ring-color: var(--lr-color-brand);
    --_lr-tour-spotlight-ring-width: var(--lr-border-width-medium);
    --_lr-tour-popover-max-width: var(--lr-size-22rem);
    position: fixed;
    inset: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-modal));
    display: none;
    pointer-events: none;
  }
  :host([open]) {
    display: block;
  }
  [part="backdrop"] {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: auto;
  }
  [part="backdrop"] .scrim {
    fill: var(--lr-tour-backdrop-color, var(--_lr-tour-backdrop-color));
  }
  [part="backdrop"] .cutout {
    rx: var(--lr-tour-spotlight-radius, var(--_lr-tour-spotlight-radius));
  }
  [part="spotlight"] {
    position: fixed;
    box-sizing: border-box;
    pointer-events: none;
    border: var(
        --lr-tour-spotlight-ring-width,
        var(--_lr-tour-spotlight-ring-width)
      )
      solid
      var(--lr-tour-spotlight-ring-color, var(--_lr-tour-spotlight-ring-color));
    border-radius: var(
      --lr-tour-spotlight-radius,
      var(--_lr-tour-spotlight-radius)
    );
  }
  [part="spotlight"][hidden] {
    display: none;
  }
  [part="popover"] {
    position: fixed;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-tour-popover-max-width, var(--_lr-tour-popover-max-width)),
      var(--lr-positioner-available-inline-size, 100vw)
    );
    max-block-size: var(--lr-positioner-available-block-size, 90vh);
    --_lr-overlay-surface: var(--lr-color-surface-container-highest);
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-highest)));
    ${overlaySurface}
    color: var(--lr-color-text);
    /* Modal tier, not the anchored-panel tier the popover name suggests: it sits on the modal
       layer above a full-viewport backdrop scrim, and centers itself like a dialog when
       unanchored, so it needs separation a menu beside live page content does not. */
    box-shadow: var(--lr-overlay-shadow-modal, var(--lr-shadow-l));
    pointer-events: auto;
    overflow: clip;
  }
  .popover-content {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-m);
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: 0;
    padding: var(--lr-space-l);
    overflow: auto;
  }
  [part="popover"][data-unanchored] {
    inset: 0;
    margin: auto;
    inline-size: fit-content;
    block-size: fit-content;
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-tour-popover-max-width, var(--_lr-tour-popover-max-width))
    );
  }
  [part="heading"] {
    font-weight: var(--lr-font-weight-semibold);
    font-size: var(--lr-font-size-lg);
    overflow-wrap: anywhere;
  }
  [part="body"] {
    color: var(--lr-color-text);
    overflow-wrap: anywhere;
  }
  [part="progress"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part="progress-text"] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  .dots {
    display: inline-flex;
    flex-wrap: wrap;
    min-inline-size: 0;
    align-items: center;
    gap: var(--lr-space-xs);
  }
  [part="progress-dot"] {
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    border-radius: var(--lr-radius-pill);
    background: var(--lr-color-border);
  }
  [part="progress-dot"][data-current] {
    background: var(--lr-tour-progress-dot-current-bg, var(--lr-color-brand));
  }
  [part="footer"] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-space-s);
  }
  [part="previous-button"],
  [part="skip-button"],
  [part="next-button"] {
    font: inherit;
    font-size: var(--lr-font-size-md-sm);
    padding: var(--lr-space-xs) var(--lr-space-m);
    border-radius: var(--lr-radius);
    cursor: pointer;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    transition: var(--lr-transition-interactive);
  }
  [part="previous-button"],
  [part="skip-button"],
  [part="next-button"] {
    ${iconHitTarget}
  }
  [part="previous-button"] {
    margin-inline-end: auto;
  }
  [part="previous-button"]:disabled {
    ${disabledControl}
  }
  [part="next-button"] {
    background: var(--lr-color-brand);
    color: var(--lr-color-on-brand);
    border-color: var(--lr-color-brand);
  }
  /* :where() leaves only :hover, so this is (0,1,0) -- the same weight as the pressed rule below,
     which therefore wins on source order while the button is held. */
  :where([part="previous-button"]):hover:where(:not(:disabled)),
  :where([part="skip-button"]):hover {
    background: var(--lr-tour-button-hover-bg, var(--lr-color-brand-quiet));
  }
  :where([part="previous-button"]):active:where(:not(:disabled)),
  :where([part="skip-button"]):active {
    background: var(--lr-tour-button-active-bg, ${activeFill('var(--lr-tour-button-hover-bg, var(--lr-color-brand-quiet))')});
  }
  /* A background mix, not filter: brightness(): a filter multiplies every channel of the subtree,
     dragging this button's own --lr-color-on-brand label along with the fill and moving neither
     once the brand token was themed pure white or pure black. Mixing toward
     --lr-color-mix-partner, which tracks the text color, always moves, and moves only the fill. */
  [part="next-button"]:hover {
    background: var(--lr-tour-next-button-hover-bg, ${hoverFill('var(--lr-color-brand)')});
  }
  [part="next-button"]:active {
    background: var(--lr-tour-next-button-active-bg, ${activeFill('var(--lr-tour-next-button-hover-bg, var(--lr-color-brand))')});
  }
  [part="previous-button"]:focus-visible,
  [part="skip-button"]:focus-visible,
  [part="next-button"]:focus-visible {
    ${focusRing}
  }
  @media (prefers-reduced-motion: no-preference) {
    [part="popover"] {
      animation: var(--_lr-motion-animation, lr-tour-popover-in var(--lr-transition-base) both);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    [part="popover"] {
      animation: none;
    }
  }
`, glassScrollLayerStyles, glassIndependentRootStyles, ...glassSurfaceSheet, css`
  [part="popover"] > .glass-scroll-layer {
    position: absolute;
    inset: 0;
    inline-size: 100%;
    block-size: 100%;
    transform: none;
  }
  :host(:dir(rtl)) [part="popover"] > .glass-scroll-layer {
    transform: none;
  }
  [part="popover"] > .glass-scroll-layer::before {
    inline-size: 100%;
    block-size: 100%;
  }
  @media (forced-colors: active) {
    [part="spotlight"] {
      border-color: Highlight;
    }
    [part="progress-dot"] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    [part="progress-dot"][data-current] {
      forced-color-adjust: none;
      background: Highlight;
      border-color: Highlight;
    }
    [part="next-button"],
    [part="next-button"]:hover,
    [part="next-button"]:active {
      forced-color-adjust: none;
      background-color: Highlight;
      border-color: Highlight;
      color: HighlightText;
    }
    [part="next-button"]:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
    [part="next-button"]:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
  }
  ${forcedColorsInteractiveOutline('[part="previous-button"]:not(:disabled), [part="skip-button"]')}
  @keyframes lr-tour-popover-in {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }
`];
