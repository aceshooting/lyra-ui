import { css } from 'lit';
import { hoverBridgeGeometry } from '../../../internal/hover-bridge.styles.js';
import { visuallyHidden } from '../../../internal/a11y.js';
import { glassSurface } from '../../../internal/glass-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';
import { activeFill, focusRingShorthand, hoverFill, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }

  [part~='base'] {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-xs);
    box-sizing: border-box;
    max-inline-size: 100%;
    min-inline-size: var(--lr-icon-button-size);
    /* Every var() arm ends in a guaranteed-valid length, so the max() can never become invalid at
       computed-value time and drop the hit-area floor with it. The item does not compose the size
       ladder: that sheet carries attribute-keyed host rules this item has no property for. */
    min-block-size: max(
      var(
        --lr-navigation-menu-item-min-block-size,
        var(--lr-form-control-height-m, var(--lr-theme-form-control-height-m, var(--lr-size-2-5rem)))
      ),
      var(--lr-icon-button-size)
    );
    margin: 0;
    padding-block: 0;
    padding-inline: var(--lr-navigation-menu-item-padding-inline, var(--lr-space-l));
    border: 0;
    border-radius: var(--lr-radius);
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-navigation-menu-item-font-size, var(--lr-font-size-m));
    font-weight: var(--lr-navigation-menu-item-font-weight, var(--lr-font-weight-medium));
    text-align: start;
    text-decoration: none;
    overflow-wrap: break-word;
    cursor: pointer;
    ${interactiveTransition}
  }

  /* The collapsed menu's column: the whole row is the control, with the caret at the far end. */
  [part~='base']:where([data-layout='stacked']) {
    display: flex;
    inline-size: 100%;
    justify-content: flex-start;
  }

  [part~='base']:where([data-layout='stacked']) [part='expand-icon'] {
    margin-inline-start: auto;
  }

  [part~='base-current'] {
    color: var(--lr-navigation-menu-item-current-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
    font-weight: var(--lr-navigation-menu-item-current-font-weight, var(--lr-font-weight-semibold));
  }
  [part~='base-current']::after {
    content: '';
    position: absolute;
    pointer-events: none;
    inset-block-end: 0;
    inset-inline: var(--lr-navigation-menu-item-current-indicator-inset, var(--lr-space-s));
    block-size: var(--lr-navigation-menu-item-current-indicator-size, var(--lr-border-width-thick));
    border-radius: var(--lr-navigation-menu-item-current-indicator-radius, var(--lr-radius-pill));
    background: var(--lr-navigation-menu-item-current-indicator-color, currentColor);
  }
  [part~='base-current']:where([data-layout='stacked'])::after {
    inset-inline-start: 0;
    inset-inline-end: auto;
    inset-block: var(--lr-navigation-menu-item-current-indicator-inset, var(--lr-space-xs));
    inline-size: var(--lr-navigation-menu-item-current-indicator-size, var(--lr-border-width-thick));
    block-size: auto;
  }

  /* The open fill resolves once into a private so hover and press can mix from it. */
  [part~='base-open'] {
    --_lr-navigation-menu-item-open-bg: var(--lr-navigation-menu-item-open-bg, var(--lr-color-brand-quiet));
    background: var(--_lr-navigation-menu-item-open-bg);
  }

  [part~='base']:where(:hover) {
    background: var(--lr-navigation-menu-item-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-navigation-menu-item-hover-color, var(--_lr-glass-brand-text, var(--lr-color-brand)));
  }

  /* The unqualified pointer tokens still apply to an open trigger; unset, its feedback starts from
     the open fill rather than repainting the resting hover fill over it. */
  [part~='base-open']:where(:hover) {
    background: var(--lr-navigation-menu-item-hover-bg, ${hoverFill('var(--_lr-navigation-menu-item-open-bg)')});
  }

  [part~='base']:where(:active) {
    background: var(
      --lr-navigation-menu-item-active-bg,
      ${activeFill('var(--lr-navigation-menu-item-hover-bg, var(--lr-color-brand-quiet))')}
    );
    color: var(--lr-navigation-menu-item-active-color, var(--lr-color-text));
  }

  [part~='base-open']:where(:active) {
    background: var(--lr-navigation-menu-item-active-bg, ${activeFill('var(--_lr-navigation-menu-item-open-bg)')});
  }

  [part~='base']:where(:focus-visible) {
    ${focusRingShorthand}
  }

  [part='start'],
  [part='end'] {
    display: inline-flex;
    align-items: center;
    flex: none;
  }

  [part='label'] {
    min-inline-size: 0;
    overflow-wrap: break-word;
  }

  [data-compact='icons']:has(:is([part='start'], [part='end']):not([hidden])) [part='label'] {
    ${visuallyHidden}
  }
  [data-compact='labels']:has([part='label'][data-populated]) :is([part='start'], [part='end']) {
    display: none;
  }

  [part='start'][hidden],
  [part='end'][hidden],
  [part='expand-icon'][hidden] {
    display: none;
  }

  /* The shared chevron points to the inline end; the wrapper turns it down, and up while open. A
     vertical glyph needs no mirroring under RTL. */
  [part='expand-icon'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    rotate: 90deg;
    transition: rotate var(--lr-transition-base);
  }

  [part~='base-open'] [part='expand-icon'] {
    rotate: 270deg;
  }

  [part='panel'] {
    box-sizing: border-box;
    color: var(--lr-color-text);
  }

  [part='panel'][hidden] {
    display: none;
  }

  /* Floating layout. Fixed from the start rather than only once the positioner runs, so a panel
     revealed for its first measurement never occupies a box in normal flow. The positioner
     overwrites the physical top and left, which is why they are physical here (see overlay.styles.ts
     for the right-to-left over-constraint this avoids). */
  [part='panel']:where([data-layout='floating']) {
    position: fixed;
    top: 0;
    /* policy-allow(physical-css): must stay the same physical property the positioner overwrites
       through style.left; a logical inset would leave the opposite edge active under RTL. */
    left: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    ${overlaySurface}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    padding: var(--lr-navigation-menu-panel-padding, var(--lr-space-s));
    max-inline-size: min(
      var(--lr-navigation-menu-panel-max-inline-size, var(--lr-size-48rem)),
      var(--lr-positioner-available-inline-size, var(--lr-size-48rem))
    );
    max-block-size: var(--lr-positioner-available-block-size, var(--lr-size-48rem));
    overflow: auto;
    overscroll-behavior: contain;
  }

  /* Only present while one open panel resizes into another. A reduced-motion scope drops the
     transition itself, so it also wins over an authored switch duration. */
  [part='panel']:where([data-layout='floating'][data-morphing]) {
    overflow: hidden;
    transition: var(
      --_lr-motion-animation,
      inline-size var(--lr-navigation-menu-switch-duration, var(--lr-duration-base)) var(--lr-easing-standard),
      block-size var(--lr-navigation-menu-switch-duration, var(--lr-duration-base)) var(--lr-easing-standard)
    );
  }

  /* In-flow layout: the collapsed menu and an item with no owning menu. The rule on the start edge
     is decorative -- the panel is not a control -- so it takes the subtle border tier. */
  [part='panel']:where([data-layout='flow']) {
    position: static;
    margin-inline-start: var(--lr-navigation-menu-panel-indent, var(--lr-space-l));
    padding: var(--lr-navigation-menu-panel-padding, var(--lr-space-s));
    border-inline-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  .panel-content {
    min-inline-size: 0;
  }

  .hover-bridge {
    ${hoverBridgeGeometry}
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
  }

  @media (forced-colors: active) {
    [part='panel'] {
      border-color: CanvasText;
    }

    [part~='base-current'] {
      text-decoration: underline;
    }

    [part~='base-current']::after {
      forced-color-adjust: none;
      background: Highlight;
    }

    /* The open fill is forced away; keep the open trigger distinct without displacing a focus ring. */
    [part~='base-open']:where(:not(:focus-visible)) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
  ${forcedColorsInteractiveOutline('[part~="base"]')}

  ${glassScrollLayerStyles}
  ${glassIndependentRootStyles}
  ${glassSurface('[part="panel"]:where([data-layout="floating"])', css`var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high)))`, undefined, true)}
`;
