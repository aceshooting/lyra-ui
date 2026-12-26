import { css, type CSSResultGroup } from 'lit';
import {
  forcedColorsDivider,
  forcedColorsInteractiveOutline,
} from '../../../internal/forced-colors.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';
import {
  activeFill,
  focusRing,
  focusRingInset,
  focusRingInwardOffset,
  iconHitTarget,
} from '../../../internal/interactive-control.styles.js';
import { overlaySurfaceFill } from '../../../internal/overlay-surface.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: none;
    position: fixed;
    inset: 0;
    /* @internalcssprop --lr-overlay-stack-index - Leased by the overlay stack manager. */
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-modal));
    pointer-events: none;
  }

  :host([open]),
  :host([data-closing]) {
    display: block;
  }

  dialog[part='base'] {
    display: none;
    position: fixed;
    inset: 0;
    box-sizing: border-box;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    inline-size: 100%;
    block-size: 100%;
    max-inline-size: none;
    max-block-size: none;
    overflow: visible;
    pointer-events: none;
    align-items: flex-end;
    justify-content: stretch;
  }

  dialog[part='base'][open],
  :host([data-closing]) dialog[part='base'] {
    display: flex;
  }

  dialog[part='base']::backdrop {
    background: transparent;
    pointer-events: none;
  }

  :host([placement='top']) dialog[part='base'] {
    align-items: flex-start;
    justify-content: stretch;
  }

  :host([placement='start']) dialog[part='base'] {
    align-items: stretch;
    justify-content: flex-start;
  }

  :host([placement='end']) dialog[part='base'] {
    align-items: stretch;
    justify-content: flex-end;
  }

  [part='backdrop'] {
    position: absolute;
    inset: 0;
    background: var(--lr-sheet-overlay-color, var(--lr-color-overlay));
    backdrop-filter: var(--lr-sheet-backdrop-filter, none);
    opacity: var(--_lr-sheet-backdrop-opacity, 1);
    pointer-events: auto;
    transition: var(
      --_lr-motion-animation,
      opacity
        var(--_lr-motion-duration, var(--lr-sheet-backdrop-duration, var(--lr-duration-fast)))
        var(--lr-easing-standard)
    );
  }

  [part='backdrop'][hidden] {
    display: none !important;
  }

  :host([data-dragging]) [part='backdrop'],
  :host([data-closing]) [part='backdrop'] {
    transition: none;
  }

  :host([data-closing]) [part='backdrop'] {
    pointer-events: none;
  }

  [part='panel'] {
    position: relative;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    inline-size: 100%;
    block-size: var(--_lr-sheet-drag-size, var(--_lr-sheet-size, 50%));
    max-inline-size: 100%;
    max-block-size: 100%;
    min-inline-size: 0;
    min-block-size: 0;
    --_lr-overlay-surface: var(--lr-color-surface-container-highest);
    --_lr-glass-surface-fill: var(
      --lr-sheet-bg,
      var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-highest)))
    );
    ${overlaySurfaceFill}
    background: var(
      --lr-sheet-bg,
      var(--lr-overlay-surface, var(--lr-color-surface-container-highest))
    );
    color: var(--lr-sheet-color, var(--lr-overlay-color, inherit));
    border-color: var(
      --lr-sheet-border-color,
      var(--lr-overlay-border, var(--lr-color-border-subtle))
    );
    border-start-start-radius: var(--lr-sheet-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    border-start-end-radius: var(--lr-sheet-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    border-end-start-radius: 0;
    border-end-end-radius: 0;
    border-block-end-width: 0;
    box-shadow: var(--lr-sheet-shadow, var(--lr-overlay-shadow-modal, var(--lr-shadow-l)));
    overflow: hidden;
    outline: none;
    pointer-events: auto;
    padding-block-end: var(--lr-safe-area-bottom);
    padding-inline: var(--lr-safe-area-inline-start) var(--lr-safe-area-inline-end);
    transition: var(
      --_lr-motion-animation,
      block-size var(--_lr-motion-duration, var(--lr-sheet-duration, var(--lr-duration-base)))
        var(--lr-easing-standard),
      inline-size var(--_lr-motion-duration, var(--lr-sheet-duration, var(--lr-duration-base)))
        var(--lr-easing-standard)
    );
  }

  :host([data-closing]) [part='panel'] {
    pointer-events: none;
  }

  :host([data-dragging]) [part='panel'] {
    transition: none;
  }

  :host([placement='top']) [part='panel'] {
    border-start-start-radius: 0;
    border-start-end-radius: 0;
    border-end-start-radius: var(--lr-sheet-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    border-end-end-radius: var(--lr-sheet-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    border-block-start-width: 0;
    border-block-end-width: var(--lr-border-width-thin);
    padding-block-start: var(--lr-safe-area-top);
    padding-block-end: 0;
  }

  :host([placement='start']) [part='panel'],
  :host([placement='end']) [part='panel'] {
    flex-direction: row;
    inline-size: var(--_lr-sheet-drag-size, var(--_lr-sheet-size, 50%));
    block-size: 100%;
    padding-block: var(--lr-safe-area-top) var(--lr-safe-area-bottom);
  }

  :host([placement='start']) [part='panel'] {
    border-start-start-radius: 0;
    border-end-start-radius: 0;
    border-start-end-radius: var(--lr-sheet-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    border-end-end-radius: var(--lr-sheet-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    border-inline-start-width: 0;
    border-block-end-width: var(--lr-border-width-thin);
    padding-inline: var(--lr-safe-area-inline-start) 0;
  }

  :host([placement='end']) [part='panel'] {
    border-start-start-radius: var(--lr-sheet-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    border-end-start-radius: var(--lr-sheet-radius, var(--lr-overlay-radius, var(--lr-radius-container)));
    border-start-end-radius: 0;
    border-end-end-radius: 0;
    border-inline-end-width: 0;
    border-block-end-width: var(--lr-border-width-thin);
    padding-inline: 0 var(--lr-safe-area-inline-end);
  }

  .sheet-content {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: 0;
    overflow: hidden;
  }

  [part='handle'] {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 0 0 auto;
    box-sizing: border-box;
    ${iconHitTarget}
    padding: var(--lr-space-xs);
    background: transparent;
    cursor: grab;
    touch-action: none;
    user-select: none;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }

  [part='handle']:hover {
    background: var(--lr-sheet-handle-hover-bg, var(--lr-color-brand-quiet));
  }

  [part='handle']:active {
    cursor: grabbing;
    background: var(
      --lr-sheet-handle-active-bg,
      ${activeFill('var(--lr-sheet-handle-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }

  [part='handle']:focus-visible {
    ${focusRingInset}
  }

  [part='handle-bar'] {
    display: block;
    flex: 0 0 auto;
    inline-size: var(--lr-sheet-handle-width, var(--lr-size-2-5rem));
    block-size: var(--lr-sheet-handle-height, var(--lr-size-4px));
    border-radius: var(--lr-radius-pill);
    background: var(--lr-sheet-handle-color, var(--lr-color-border-strong));
  }

  :host([placement='start']) [part='handle-bar'],
  :host([placement='end']) [part='handle-bar'] {
    inline-size: var(--lr-sheet-handle-height, var(--lr-size-4px));
    block-size: var(--lr-sheet-handle-width, var(--lr-size-2-5rem));
  }

  [part='header'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-sheet-spacing-block, var(--lr-space-m))
      var(--lr-sheet-spacing, var(--lr-space-l));
    border-block-end: var(--lr-border-width-thin) solid
      var(--lr-sheet-border-color, var(--lr-overlay-border, var(--lr-color-border-subtle)));
  }

  [part='title'] {
    flex: 1 1 0;
    min-inline-size: 0;
    margin: 0;
    font-family: var(--lr-font-heading);
    font-size: var(--lr-font-size-lg);
    font-weight: var(--lr-font-weight-semibold);
    line-height: var(--lr-line-height-snug);
    overflow-wrap: anywhere;
  }

  [part='header-actions'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    margin-inline-start: auto;
  }

  [part='header-actions'] ::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }

  [part='close-button'] {
    display: inline-flex;
    flex: 0 0 auto;
    margin-inline-start: auto;
    ${iconHitTarget}
    padding: var(--lr-space-xs);
    border: none;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-sheet-close-color, var(--lr-color-text-quiet));
    cursor: pointer;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
    ${iconCentring}
  }

  [part='header-actions'] + [part='close-button'] {
    margin-inline-start: 0;
  }

  [part='close-button']:hover {
    color: var(--lr-sheet-close-hover-color, var(--lr-color-brand));
    background: var(--lr-sheet-close-hover-bg, var(--lr-color-brand-quiet));
  }

  [part='close-button']:active {
    color: var(--lr-sheet-close-hover-color, var(--lr-color-brand));
    background: var(
      --lr-sheet-close-active-bg,
      ${activeFill('var(--lr-sheet-close-hover-bg, var(--lr-color-brand-quiet))')}
    );
  }

  [part='close-button']:focus-visible {
    ${focusRing}
  }

  [part='body'] {
    flex: 1 1 auto;
    min-inline-size: 0;
    min-block-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-sheet-spacing, var(--lr-space-l));
    overflow: auto;
    overflow-wrap: anywhere;
  }

  /* no-hover-state: body is a scroll container, not a pointer control */
  [part='body']:focus-visible {
    ${focusRingInwardOffset}
  }

  [part='footer'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-sheet-spacing-block, var(--lr-space-m))
      var(--lr-sheet-spacing, var(--lr-space-l));
    border-block-start: var(--lr-border-width-thin) solid
      var(--lr-sheet-border-color, var(--lr-overlay-border, var(--lr-color-border-subtle)));
    overflow-wrap: anywhere;
  }

  [part='footer'] ::slotted(*) {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }

  [part='footer'][hidden] {
    display: none !important;
  }

  @media (prefers-reduced-motion: reduce) {
    [part='panel'],
    [part='backdrop'],
    [part='handle'],
    [part='close-button'] {
      transition: none;
    }
  }

`, glassIndependentRootStyles, css`
  dialog[part='base']:modal {
    --_lr-glass-parent-opacity: initial !important;
    --_lr-glass-blocker: var(--_lr-surface-root-filter, initial) !important;
  }
`, ...glassSurfaceSheet, css`
  ${forcedColorsDivider(
    "[part='handle-bar']",
    "[part='handle']:is(:hover, :active, :focus-visible) [part='handle-bar']",
  )}
  ${forcedColorsInteractiveOutline("[part='handle'], [part='close-button']")}

  @media (forced-colors: active) {
    [part='panel'] {
      background: Canvas;
      color: CanvasText;
      border-color: CanvasText;
    }
  }
`];
