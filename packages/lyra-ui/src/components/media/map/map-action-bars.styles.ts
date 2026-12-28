import { css } from 'lit';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { glassSurfaceRules } from '../../../internal/glass-surface.styles.js';
import { activeFill, disabledControl, focusRing, iconHitTarget } from '../../../internal/interactive-control.styles.js';

export const mapActionBarsStyles = css`
  [part='pick-controls'], [part='drawing-controls'] {
    position: relative;
    grid-area: 3 / 1;
    margin-inline: var(--lr-space-s);
    z-index: calc(var(--lr-layer-content) + 1);
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
    pointer-events: none;
  }
  /* no-transition-needed: the drawing and pick controls are the one map surface that stays free of animation under every motion preference. */
  [part='pick-center'], [part='pick-cancel'], [part='drawing-add'], [part='drawing-undo'], [part='drawing-complete'], [part='drawing-cancel'], [part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button {
    ${iconHitTarget}
    position: relative;
    pointer-events: auto;
    max-inline-size: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-button);
    background: var(--lr-color-surface);
    --_lr-glass-surface-fill: var(--_lr-map-action-fill, var(--lr-color-surface));
    color: var(--lr-color-text);
    font: inherit;
    cursor: pointer;
  }
  :is([part='pick-center'], [part='pick-cancel'], [part='drawing-add'], [part='drawing-undo'], [part='drawing-complete'], [part='drawing-cancel'], [part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button):where(:not(:disabled):hover) {
    --_lr-map-action-fill: var(--lr-map-action-hover-bg, var(--lr-color-surface-raised));
  }
  :is([part='pick-center'], [part='pick-cancel'], [part='drawing-add'], [part='drawing-undo'], [part='drawing-complete'], [part='drawing-cancel'], [part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button):where(:not(:disabled):active) {
    --_lr-map-action-fill: var(--lr-map-action-active-bg, ${activeFill('var(--lr-map-action-hover-bg, var(--lr-color-surface-raised))')});
  }
  :is([part='pick-center'], [part='pick-cancel'], [part='drawing-add'], [part='drawing-undo'], [part='drawing-complete'], [part='drawing-cancel'], [part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button):focus-visible { ${focusRing} }
  :is([part='pick-center'], [part='pick-cancel'], [part='drawing-add'], [part='drawing-undo'], [part='drawing-complete'], [part='drawing-cancel'], [part='scene-toggle'], button[part='scene-item'], [part='scene-pagination'] button):where(:disabled) { ${disabledControl} }
  [part='drawing-summary'], [part='drawing-status'], [part='drawing-measurement'] {
    color: var(--lr-color-text);
    background: var(--lr-color-surface);
    --_lr-glass-surface-fill: var(--_lr-map-action-fill, var(--lr-color-surface));
    font-variant-numeric: var(--lr-map-tabular-nums, tabular-nums);
  }
  [part='drawing-summary'] { position: relative; align-self: center; unicode-bidi: plaintext; padding: var(--lr-space-xs) var(--lr-space-s); border-radius: var(--lr-radius-button); }
  [part='drawing-status'] { position: relative; border-radius: var(--lr-radius-button); padding: var(--lr-space-xs); overflow-wrap: anywhere; }
  /* Pick and drawing bars and the scene panel all join one grid that reserves the native corner
     control rows, so none of them paints over attribution, scale, zoom or the legend. */
  [part='base']:has(> :is([part='pick-controls'], [part='drawing-controls'], [part='scene-panel'])) {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) fit-content(60%) auto;
    row-gap: var(--lr-space-xs);
    padding-block: calc(var(--lr-space-s) + var(--_lr-map-controls-top, 0px) + var(--_lr-map-controls-inset-block-start, var(--lr-map-controls-inset-block-start, 0px)))
      calc(var(--lr-space-s) + var(--_lr-map-controls-bottom, 0px) + var(--_lr-map-controls-inset-block-end, var(--lr-map-controls-inset-block-end, 0px)));
    padding-inline: calc(var(--_lr-map-controls-inset-inline-start, var(--lr-map-controls-inset-inline-start, 0px))) calc(var(--_lr-map-controls-inset-inline-end, var(--lr-map-controls-inset-inline-end, 0px)));
  }
  [part='base']:has(> :is([part='pick-controls'], [part='drawing-controls'], [part='scene-panel']))
    > :is([part='legend'], [part='legend-stack'], [part='scene-panel']) {
    position: relative;
    inset: auto;
    grid-column: 1;
    align-self: end;
    margin-inline: var(--lr-space-s);
    min-block-size: 0;
    max-block-size: 100%;
  }
  /* The legend keeps its authored edges and caps. Its edge offsets count from the map, so the
     margins are what they need beyond the room that the padding above already reserves. */
  [part='base']:has(> :is([part='pick-controls'], [part='drawing-controls'], [part='scene-panel']))
    > :is([part='legend'], [part='legend-stack']) {
    --_lr-map-legend-grid-top: calc(var(--_lr-map-legend-block-start) - var(--lr-space-s) - var(--_lr-map-controls-top, 0px) - var(--_lr-map-controls-inset-block-start, var(--lr-map-controls-inset-block-start, 0px)));
    --_lr-map-legend-grid-bottom: max(0px, var(--_lr-map-legend-block-end) - var(--lr-space-s) - var(--_lr-map-controls-bottom, 0px) - var(--_lr-map-controls-inset-block-end, var(--lr-map-controls-inset-block-end, 0px)));
    --_lr-map-legend-grid-start: calc(var(--_lr-map-legend-inline-start) - var(--_lr-map-controls-inset-inline-start, var(--lr-map-controls-inset-inline-start, 0px)));
    --_lr-map-legend-grid-end: calc(var(--_lr-map-legend-inline-end) - var(--_lr-map-controls-inset-inline-end, var(--lr-map-controls-inset-inline-end, 0px)));
    margin-block: var(--_lr-map-legend-grid-top) var(--_lr-map-legend-grid-bottom);
    margin-inline: var(--_lr-map-legend-grid-start) var(--_lr-map-legend-grid-end);
    max-inline-size: var(--lr-map-legend-max-inline-size, calc(100% - var(--_lr-map-legend-grid-start) - var(--_lr-map-legend-grid-end)));
    max-block-size: min(var(--lr-map-legend-max-block-size, 100%), 100% - var(--_lr-map-legend-grid-top) - var(--_lr-map-legend-grid-bottom));
  }
  [part='base']:has(> :is([part='pick-controls'], [part='drawing-controls'], [part='scene-panel'])) > :is([part='legend'], [part='legend-stack']):where([data-placement^='top']) { align-self: start; }
  [part='base']:has(> :is([part='pick-controls'], [part='drawing-controls'], [part='scene-panel'])) > :is([part='legend'], [part='legend-stack']):where([data-placement='start'], [data-placement='end']) { align-self: center; }
  [part='base']:has(> :is([part='pick-controls'], [part='drawing-controls'], [part='scene-panel'])) > :is([part='legend'], [part='legend-stack']):where([data-placement$='-end'], [data-placement='end']) { justify-self: end; }
  [part='base']:has(> :is([part='pick-controls'], [part='drawing-controls'], [part='scene-panel'])) > :is([part='legend'], [part='legend-stack']):where([data-placement='top'], [data-placement='bottom']) { justify-self: center; }
  ${glassSurfaceRules('[part="drawing-summary"], [part="drawing-status"], [part="drawing-measurement"], [part="pick-center"], [part="pick-cancel"], [part="drawing-add"], [part="drawing-undo"], [part="drawing-complete"], [part="drawing-cancel"], [part="scene-toggle"], button[part="scene-item"], [part="scene-pagination"] button')}
  @media (forced-colors: active) {
    :is(
      [part='scene-toggle'],
      button[part='scene-item'],
      [part='scene-pagination'] button,
      [part='pick-center'],
      [part='pick-cancel'],
      [part='drawing-add'],
      [part='drawing-undo'],
      [part='drawing-complete'],
      [part='drawing-cancel']
    ):where(:not(:disabled):not(:focus-visible)):is(:hover, :active) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;

export function adoptMapActionBarStyles(shadowRoot: ShadowRoot | null): void {
  if (shadowRoot) adoptStyles(shadowRoot, mapActionBarsStyles.cssText);
}
