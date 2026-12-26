import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css, type CSSResultGroup } from 'lit';
import {
  activeFill,
  disabledControl,
  focusRing,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { overlaySurface, overlaySurfaceControlEdge } from '../../../internal/overlay-surface.styles.js';
import { glassScrollLayerStyles } from '../../../internal/glass-scroll-layer.styles.js';
import { glassIndependentRootStyles } from '../../../internal/glass-independent-root.styles.js';
import { glassSurfaceSheet } from '../../../internal/glass-surface.styles.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';

export const styles: CSSResultGroup = [css`
  :host {
    display: inline-block;
    min-inline-size: 0;
    max-inline-size: 100%;
    --_lr-period-picker-radius: var(--lr-period-picker-radius, var(--lr-radius));
    --_lr-period-picker-hover-bg: var(--lr-period-picker-hover-bg, var(--lr-color-brand-quiet));
    --_lr-period-picker-pressed-bg: var(--lr-period-picker-pressed-bg, var(--lr-color-brand-quiet));
    --_lr-period-picker-pressed-color: var(--lr-period-picker-pressed-color, var(--lr-color-brand));
  }

  [part='base'] {
    display: flex;
    align-items: center;
    gap: var(--lr-period-picker-gap, var(--lr-space-2xs));
    min-inline-size: 0;
  }

  [part='previous'],
  [part='next'],
  [part='trigger'],
  [part~='granularity'],
  [part='apply'] {
    display: inline-flex;
    align-items: center;
    ${iconHitTarget}
    border: none;
    border-radius: var(--_lr-period-picker-radius);
    background: none;
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }

  [part='previous'],
  [part='next'],
  [part='trigger'] {
    min-block-size: max(var(--lr-icon-button-size), var(--lr-period-picker-control-min-block-size, 0px));
  }

  [part='previous'],
  [part='next'] {
    flex: none;
    padding: var(--lr-space-xs);
    font-size: var(--lr-size-1-1rem);
    ${iconCentring}
  }

  [part='previous-icon'],
  [part='next-icon'],
  [part='caret'] {
    display: inline-flex;
  }

  /* Rotate the wrapping part, never the glyph: previous points toward the start side. */
  [part='previous-icon'] {
    transform: rotate(180deg);
  }
  :host(:dir(rtl)) [part='previous-icon'] {
    transform: none;
  }
  :host(:dir(rtl)) [part='next-icon'] {
    transform: rotate(180deg);
  }

  [part='trigger'] {
    flex: 0 1 auto;
    inline-size: var(--lr-period-picker-trigger-inline-size, auto);
    gap: var(--lr-period-picker-trigger-gap, var(--lr-space-xs));
    justify-content: space-between;
    min-inline-size: min(100%, var(--lr-period-picker-trigger-min-inline-size, var(--lr-size-8rem)));
    padding: var(--lr-space-xs) var(--lr-space-s);
    font-size: var(--lr-period-picker-trigger-font-size, inherit);
    font-weight: var(--lr-period-picker-trigger-font-weight, var(--lr-font-weight-semibold));
  }

  [part='label'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: var(--lr-period-picker-label-white-space, nowrap);
    overflow-wrap: anywhere;
    line-height: var(--lr-period-picker-label-line-height, inherit);
  }

  [part='caret'] {
    flex: none;
    transform: rotate(90deg);
    font-size: var(--lr-size-0-8rem);
  }

  :where([part='previous'], [part='next'], [part='trigger'], [part~='granularity'], [part='apply']):hover:not(:disabled) {
    background: var(--_lr-period-picker-hover-bg);
  }
  :where([part='previous'], [part='next'], [part='trigger'], [part~='granularity'], [part='apply']):active:not(:disabled) {
    background: ${activeFill('var(--_lr-period-picker-hover-bg)')};
  }
  [part='previous']:focus-visible,
  [part='next']:focus-visible,
  [part='trigger']:focus-visible,
  [part~='granularity']:focus-visible,
  [part='apply']:focus-visible {
    ${focusRing}
  }
  :where([part='previous'], [part='next'], [part='trigger'], [part='apply']):disabled {
    ${disabledControl}
  }

  [part='popup'] {
    position: fixed;
    inset-block-start: 0;
    inset-inline-start: 0;
    z-index: var(--lr-overlay-stack-index, var(--lr-layer-dropdown));
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--lr-space-s);
    padding: var(--lr-space-s);
    inline-size: max-content;
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-positioner-available-inline-size, 100vi),
      var(--lr-period-picker-popup-max-inline-size, var(--lr-size-36rem))
    );
    max-block-size: var(--lr-positioner-available-block-size, 100vb);
    overflow: auto;
    color: var(--lr-color-text);
    --_lr-glass-surface-fill: var(--lr-overlay-surface, var(--_lr-overlay-surface, var(--lr-color-surface-container-high)));
    ${overlaySurface}
    ${overlaySurfaceControlEdge}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    /* No transform here: the dialog mounts only while open and never animates in, and any
       transform would make it the containing block of the composed date picker's fixed-position
       dropdowns. */
  }

  /* Reserve the available width before flex wrapping measures a narrow calendar grid. */
  [part='popup']:has([part='panel']) {
    inline-size: 100vi;
  }

  [part='granularities'] {
    display: flex;
    flex: 1 1 max-content;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }

  [part~='granularity'] {
    justify-content: flex-start;
    padding: var(--lr-space-xs) var(--lr-space-s);
    text-align: start;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  [part~='granularity-pressed'] {
    background: var(--_lr-period-picker-pressed-bg);
    color: var(--_lr-period-picker-pressed-color);
    font-weight: var(--lr-font-weight-semibold);
  }
  :where([part~='granularity-pressed']):hover {
    background: var(--lr-period-picker-hover-bg, ${hoverFill('var(--_lr-period-picker-pressed-bg)')});
  }
  :where([part~='granularity-pressed']):active {
    background: ${activeFill('var(--lr-period-picker-hover-bg, var(--_lr-period-picker-pressed-bg))')};
  }

  [part='panel'] {
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-period-picker-panel-min-inline-size, var(--lr-size-20rem));
    display: flex;
    flex: 999 1 var(--lr-period-picker-panel-min-inline-size, var(--lr-size-20rem));
    flex-direction: column;
    align-items: stretch;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }

  .endpoints {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
  }
  .endpoints > * {
    flex: 1 1 auto;
    min-inline-size: 0;
  }

  [part='apply'] {
    align-self: flex-end;
    justify-content: center;
    padding: var(--lr-space-xs) var(--lr-space-m);
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-brand);
  }

  @container ${compactContainerQuery} {
    .endpoints {
      flex-direction: column;
    }
    [part='apply'] {
      align-self: stretch;
    }
  }

`, glassScrollLayerStyles, glassIndependentRootStyles, ...glassSurfaceSheet, css`
  /* The layer has no size; take back the flex gap after it. */
  .glass-scroll-layer { margin-inline-end: calc(-1 * var(--lr-space-s)); }
  @media (forced-colors: active) {
    :where([part='previous'], [part='next'], [part='trigger'], [part~='granularity'], [part='apply']):hover:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :where([part='previous'], [part='next'], [part='trigger'], [part~='granularity']:not([part~='granularity-pressed']), [part='apply']):active:not(:disabled, :focus-visible) {
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
    [part~='granularity-pressed']:not(:disabled),
    [part~='granularity'][part~='granularity-pressed']:not(:disabled):is(:hover, :active) {
      forced-color-adjust: none;
      color: HighlightText;
      background: Highlight;
    }
    [part~='granularity-pressed']:not(:disabled):active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) double CanvasText;
      outline-offset: var(--lr-border-width-thin);
    }
    :where([part='previous'], [part='next'], [part='trigger'], [part~='granularity'], [part='apply']):disabled {
      forced-color-adjust: auto;
      opacity: 1;
      background: Canvas;
      color: GrayText;
    }
    [part~='granularity-pressed']:disabled:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`];
