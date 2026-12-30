import { css, type CSSResultGroup } from 'lit';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';

export const styles: CSSResultGroup = [
  css`
  :host {
    position: fixed;
    /* The region's distance from the viewport edges. Each placement is its own region element, so
       a selector such as lr-toast[placement^='bottom'] scopes either token to one region. The
       device safe-area insets still win wherever they are larger. */
    inset-block-start: max(var(--lr-toast-inset-block, var(--lr-space-l)), var(--lr-safe-area-top));
    /* A fixed lr-bottom-nav publishes the height it covers, its own safe-area inset included. */
    inset-block-end: max(
      calc(var(--lr-toast-inset-block, var(--lr-space-l)) + var(--lr-bottom-nav-block-footprint, 0px)),
      var(--lr-safe-area-bottom)
    );
    inset-inline-start: max(
      var(--lr-toast-inset-inline, var(--lr-space-l)),
      var(--lr-safe-area-inline-start)
    );
    inset-inline-end: max(var(--lr-toast-inset-inline, var(--lr-space-l)), var(--lr-safe-area-inline-end));
    z-index: var(--lr-layer-toast);
    display: grid;
    pointer-events: none;
  }
  :host([popover]) {
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    inline-size: auto;
    block-size: auto;
    overflow: visible;
  }
  :host::backdrop {
    background: transparent;
    pointer-events: none;
  }
  [part="stack"] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-toast-gap, var(--gap, var(--lr-space-s)));
    inline-size: min(var(--lr-toast-width, var(--width, var(--lr-size-28rem))), 100%);
    min-inline-size: 0;
    max-inline-size: 100%;
    min-block-size: 0;
    max-block-size: 100%;
    overflow: visible;
    overscroll-behavior: contain;
  }
  [part="stack"]:where([data-overflows]) {
    overflow-x: hidden;
    overflow-y: auto;
  }
  ::slotted(*) {
    pointer-events: auto;
  }
  ::slotted([data-toast-queued]) {
    display: none !important;
    pointer-events: none;
  }

  /* Exact placement values: an absent or unrecognized one anchors like top-end, the property's own
     fallback, instead of leaving the stack stretched along the inline-start edge. */
  :host(:not([placement="bottom-start"], [placement="bottom-center"], [placement="bottom-end"])) [part="stack"] {
    align-self: start;
  }
  :host(:is([placement="bottom-start"], [placement="bottom-center"], [placement="bottom-end"])) [part="stack"] {
    align-self: end;
    flex-direction: column-reverse;
  }
  :host(:is([placement="top-start"], [placement="bottom-start"])) [part="stack"] {
    justify-self: start;
  }
  :host(:is([placement="top-center"], [placement="bottom-center"])) [part="stack"] {
    justify-self: center;
  }
  :host(:not([placement="top-start"], [placement="bottom-start"], [placement="top-center"], [placement="bottom-center"])) [part="stack"] {
    justify-self: end;
  }
`,
  glassIndependentRootStyles,
];
