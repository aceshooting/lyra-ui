import { activeFill, focusRingShorthand, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { viewerFillStyles } from '../../../internal/viewer-fill.styles.js';
import { nativeControlSurface } from '../../../internal/native-control-surface.styles.js';

export const styles = css`
  :host {
    display: block;
    /* Lets the host shrink below the rendered SVG's intrinsic inline size in a narrower flex/grid
       track instead of forcing that track to overflow; [part='body']'s overflow:auto then scrolls
       within whatever allocation it gets. */
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part="body"] {
    display: flex;
    flex-wrap: wrap;
    align-items: safe center;
    justify-content: safe center;
    min-block-size: var(--lr-size-10rem);
    max-block-size: var(--lr-svg-viewer-max-height, none);
    box-sizing: border-box;
    overflow: auto;
    padding: var(--lr-space-m);
  }
  [part="svg"],
  [part="svg"] svg {
    display: flex;
    max-inline-size: 100%;
    max-block-size: 100%;
  }
  [part="svg"] svg {
    display: block;
  }
  .empty-note,
  [part="error"] {
    margin: 0;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
    text-align: center;
  }
  [part="error"] {
    color: var(--lr-color-danger);
  }
  .zoom-content {
    position: relative;
  }
  [part="highlight-layer"] {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  [part="region-highlight"] {
    --_lr-svg-viewer-highlight-color: var(
      --lr-svg-viewer-highlight-accent-color,
      var(--lr-color-brand)
    );
    position: absolute;
    box-sizing: border-box;
    pointer-events: none;
    border: var(--lr-border-width-thick) solid
      var(--_lr-svg-viewer-highlight-color);
    border-radius: var(--lr-radius-xs);
    ${interactiveTransition}
  }
  [part="region-highlight-target"] {
    position: absolute;
    z-index: var(--lr-layer-content);
    box-sizing: border-box;
    pointer-events: auto;
    cursor: pointer;
    transform: translate(-50%, -50%);
    ${iconHitTarget}
    border: 0;
    background: transparent;
  }
  [part="region-highlight"]:where([data-tone="success"]) {
    --_lr-svg-viewer-highlight-color: var(
      --lr-svg-viewer-highlight-success-color,
      var(--lr-color-success)
    );
  }
  [part="region-highlight"]:where([data-tone="warning"]) {
    --_lr-svg-viewer-highlight-color: var(
      --lr-svg-viewer-highlight-warning-color,
      var(--lr-color-warning)
    );
  }
  [part="region-highlight"]:where([data-tone="danger"]) {
    --_lr-svg-viewer-highlight-color: var(
      --lr-svg-viewer-highlight-danger-color,
      var(--lr-color-danger)
    );
  }
  [part="region-highlight"]:where([data-tone="neutral"]) {
    --_lr-svg-viewer-highlight-color: var(
      --lr-svg-viewer-highlight-neutral-color,
      var(--lr-color-neutral)
    );
  }
  [part="region-highlight-target"]:hover + [part="region-highlight"] {
    background: color-mix(
      in srgb,
      var(--_lr-svg-viewer-highlight-color) 20%,
      transparent
    );
  }
  /* Pressed, matching <lr-document-preview>'s region overlay: the hovered tint pushed toward the
     text colour, deepening the hue and -- the partner being opaque -- raising the tint's alpha, so
     a mousedown on the transparent target reads firmer than hover. */
  [part="region-highlight-target"]:active + [part="region-highlight"] {
    background: ${activeFill('color-mix( in srgb, var(--_lr-svg-viewer-highlight-color) 20%, transparent )')};
  }
  [part="region-highlight-target"]:focus-visible {
    ${focusRingShorthand}
  }
  [part="region-highlight"]:where([data-active]) {
    border-color: var(
      --lr-svg-viewer-active-border-color,
      var(--lr-color-warning, var(--lr-color-brand))
    );
    outline: var(--lr-border-width-thick) solid var(
      --lr-svg-viewer-active-border-color,
      var(--lr-color-warning, var(--lr-color-brand))
    );
    outline-offset: var(--lr-border-width-thick);
  }
  [part="highlight-actions"] {
    display: grid;
    gap: var(--lr-space-xs);
    inline-size: 100%;
  }
  [part="region-highlight-action"] {
    ${iconHitTarget}
    ${nativeControlSurface}
    box-sizing: border-box;
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    overflow-wrap: anywhere;
    text-align: start;
    border-radius: var(--lr-radius-xs);
    background: var(--lr-svg-viewer-action-bg, var(--lr-color-surface));
    cursor: pointer;
    ${interactiveTransition}
  }
  [part="region-highlight-action"]:hover {
    background: var(--lr-svg-viewer-action-hover-bg, var(--lr-color-surface-raised));
  }
  [part="region-highlight-action"]:active {
    background: var(--lr-svg-viewer-action-active-bg, ${activeFill('var(--lr-svg-viewer-action-hover-bg, var(--lr-color-surface-raised))')});
  }
  [part="region-highlight-action"]:focus-visible {
    ${focusRingShorthand}
  }
  /* The action matching activeHighlightId carries aria-current; an outline (unlike a fill) also
     survives forced colors, matching the active region's own outline. */
  [part="region-highlight-action"]:where([aria-current="true"]) {
    outline: var(--lr-border-width-thick) solid var(
      --lr-svg-viewer-active-border-color,
      var(--lr-color-warning, var(--lr-color-brand))
    );
    outline-offset: calc(-1 * var(--lr-border-width-thick));
  }
  ${viewerFillStyles('[part="body"]')}
`;
