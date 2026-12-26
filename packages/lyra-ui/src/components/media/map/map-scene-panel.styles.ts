import { css } from 'lit';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disabledControl, focusRing, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { mapOverlayPanel } from '../../../internal/map-overlay-panel.styles.js';

export const mapScenePanelStyles = css`
  [part='scene-panel'] {
    ${mapOverlayPanel}
    position: absolute;
    grid-row: 2;
    justify-self: start;
    inline-size: fit-content;
    max-inline-size: calc(100% - var(--lr-space-s) - var(--lr-space-s));
    inset-inline-start: var(--lr-space-s);
    inset-block-end: var(--lr-space-s);
    z-index: var(--lr-layer-content);
    max-block-size: 60%;
    min-inline-size: 0;
    overflow: auto;
    padding: var(--lr-space-s);
  }
  [part='scene-list'] { list-style: none; margin: var(--lr-space-s) 0; padding: 0; min-inline-size: 0; }
  [part='scene-list'] > li { min-inline-size: 0; margin-block: var(--lr-space-xs); }
  [part='scene-item'] { display: block; inline-size: 100%; text-align: start; }
  .scene-kind { display: block; color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm); }
  [part='scene-status'] { margin-block-start: var(--lr-space-xs); }
  [part='scene-pagination'] { display: flex; flex-wrap: wrap; align-items: center; gap: var(--lr-space-xs); }
  [part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button {
    ${iconHitTarget}
    position: relative;
    max-inline-size: 100%;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    /* map.styles.ts glassSurface owns resting, hover, active and forced-colors backgrounds. */
    color: var(--lr-color-text);
    font: inherit;
    text-align: start;
    white-space: normal;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  :is([part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button):where(:not(:disabled):hover) {
    --_lr-map-action-fill: var(--lr-map-action-hover-bg, var(--lr-color-surface-raised));
  }
  :is([part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button):where(:not(:disabled):active) {
    --_lr-map-action-fill: var(--lr-map-action-active-bg, ${activeFill('var(--lr-map-action-hover-bg, var(--lr-color-surface-raised))')});
  }
  :is([part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button):focus-visible {
    ${focusRing}
  }
  :is([part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button):where(:disabled) {
    ${disabledControl}
  }
  ${forcedColorsInteractiveOutline("[part='scene-toggle']:not(:disabled), button[part='scene-item']:not(:disabled), [part='scene-pagination'] button:not(:disabled)")}
  @media (forced-colors: active) {
    :is([part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button):where(:disabled) {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }
  }
`;
