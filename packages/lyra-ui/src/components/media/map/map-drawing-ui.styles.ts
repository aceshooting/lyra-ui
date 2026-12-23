import { css } from 'lit';
import { activeFill, disabledControl, focusRing, hoverFill, iconHitTarget } from '../../../internal/interactive-control.styles.js';

export const mapDrawingUiStyles = css`
  [part='drawing-handles'] { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  [part='drawing-vertex'] {
    ${iconHitTarget}
    position: absolute; transform: translate(-50%, -50%); pointer-events: auto;
    display: grid; place-items: center; touch-action: none; padding: 0; border: 0; background: transparent; color: var(--lr-color-text); cursor: grab;
  }
  [part='drawing-vertex'] > span.drawing-vertex-dot { inline-size: var(--lr-space-s); block-size: var(--lr-space-s); border-radius: var(--lr-radius-pill); background: var(--lr-map-drawing-color, var(--lr-color-brand)); border: var(--lr-border-width-thin) solid var(--lr-color-surface); }
  [part='drawing-vertex']:where(:not(:disabled):hover) > span.drawing-vertex-dot { background: var(--lr-map-drawing-vertex-hover-bg, ${hoverFill('var(--lr-map-drawing-color, var(--lr-color-brand))')}); }
  [part='drawing-vertex']:where(:not(:disabled):active) { cursor: grabbing; }
  [part='drawing-vertex']:where(:not(:disabled):active) > span.drawing-vertex-dot { background: var(--lr-map-drawing-vertex-active-bg, ${activeFill('var(--lr-map-drawing-vertex-hover-bg, var(--lr-map-drawing-color, var(--lr-color-brand)))')}); }
  [part='drawing-vertex']:focus-visible { ${focusRing} }
  [part='drawing-vertex']:where(:disabled) { ${disabledControl} }
  [part='drawing-measurements'] { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: var(--lr-layer-content); }
  [part='drawing-measurement'] {
    position: absolute; transform: translate(-50%, -50%); white-space: nowrap; unicode-bidi: plaintext;
    padding: 0 var(--lr-space-2xs); border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface); color: var(--lr-color-text); font-size: var(--lr-font-size-sm);
    font-variant-numeric: var(--lr-map-tabular-nums, tabular-nums);
    box-shadow: var(--lr-shadow-s);
  }
  [part='drawing-measurement'][data-kind='length'] { transform: translate(-50%, calc(var(--lr-space-s) + 50%)); }
  [part='drawing-measurement'][data-kind='area'] { font-weight: var(--lr-font-weight-semibold); }
  [part='drawing-summary'] { position: relative; align-self: center; unicode-bidi: plaintext; padding: var(--lr-space-xs) var(--lr-space-s); border-radius: var(--lr-radius-button); background: var(--lr-color-surface); color: var(--lr-color-text); font-variant-numeric: var(--lr-map-tabular-nums, tabular-nums); }
  [part='drawing-status'] { position: relative; border-radius: var(--lr-radius-button); color: var(--lr-color-text); background: var(--lr-color-surface); padding: var(--lr-space-xs); overflow-wrap: anywhere; font-variant-numeric: var(--lr-map-tabular-nums, tabular-nums); }
  @media (forced-colors: active) {
    [part='drawing-vertex'] > span.drawing-vertex-dot {
      forced-color-adjust: none;
      background: CanvasText;
      border-color: Canvas;
    }
    [part='drawing-vertex']:where(:not(:disabled)):is(:hover, :active) > span.drawing-vertex-dot {
      background: Highlight;
    }
  }
`;
