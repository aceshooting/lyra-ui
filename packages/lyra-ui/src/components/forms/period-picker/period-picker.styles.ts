import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { css } from 'lit';
import {
  activeFill,
  disabledControl,
  focusRing,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { anchoredPopupOpen, overlaySurface, overlaySurfaceControlEdge } from '../../../internal/overlay-surface.styles.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';

export const styles = css`
  :host {
    display: block;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-16rem);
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
    box-sizing: border-box;
    border: none;
    border-radius: var(--_lr-period-picker-radius);
    background: none;
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
    ${interactiveTransition}
  }

  [part='previous'],
  [part='next'] {
    flex: none;
    padding: var(--lr-space-xs);
    font-size: var(--lr-size-1-1rem);
    line-height: var(--lr-line-height-none);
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
    gap: var(--lr-space-xs);
    justify-content: space-between;
    min-inline-size: min(100%, var(--lr-period-picker-trigger-min-inline-size, var(--lr-size-8rem)));
    padding: var(--lr-space-xs) var(--lr-space-s);
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='label'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    box-sizing: border-box;
    padding: var(--lr-space-s);
    max-inline-size: min(
      var(--lr-popover-viewport-clamp),
      var(--lr-positioner-available-inline-size, var(--lr-size-28rem)),
      var(--lr-size-28rem)
    );
    max-block-size: var(--lr-positioner-available-block-size, 100vb);
    overflow: auto;
    color: var(--lr-color-text);
    ${overlaySurface}
    ${overlaySurfaceControlEdge}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    ${anchoredPopupOpen}
  }

  [part='granularities'] {
    display: flex;
    flex: 1 1 var(--lr-size-8rem);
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
    display: flex;
    flex: 999 1 auto;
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
  .endpoints label {
    display: grid;
    gap: var(--lr-space-2xs);
    flex: 1 1 var(--lr-size-8rem);
    min-inline-size: 0;
  }
  .endpoints input {
    box-sizing: border-box;
    min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size);
    inline-size: 100%;
    font: inherit;
    color: inherit;
    background: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--_lr-period-picker-radius);
  }
  .endpoints input:hover {
    border-color: var(--lr-color-brand);
  }
  .endpoints input:focus-visible {
    ${focusRing}
  }
  [part='apply'] {
    align-self: flex-end;
    justify-content: center;
    padding: var(--lr-space-xs) var(--lr-space-m);
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-brand);
  }

  @container ${compactContainerQuery} {
    [part='base'] {
      gap: 0;
    }
    [part='trigger'] {
      flex: 1 1 auto;
      min-inline-size: 0;
      padding-inline: var(--lr-space-xs);
    }
  }

  @media (forced-colors: active) {
    :where([part='previous'], [part='next'], [part='trigger'], [part~='granularity'], [part='apply']):hover:not(:disabled) {
      outline: var(--lr-border-width-thin) dashed Highlight;
    }
    [part~='granularity-pressed'] {
      color: HighlightText;
      background: Highlight;
    }
  }
`;
