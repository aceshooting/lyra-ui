import { css } from 'lit';
import { activeFill, focusRingInset } from '../../../internal/interactive-control.styles.js';
import { blockHost, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    --_lr-mind-map-ring-gap: var(--lr-size-6rem);
  }
  [part="base"] {
    display: block;
  }
  [part="source-diagram"] {
    block-size: var(--lr-mind-map-source-block-size, var(--lr-size-20rem));
    min-inline-size: 0;
    overflow: auto;
  }
  [part="source-diagram"]:focus-visible {
    ${focusRingInset}
  }
  [part="source-diagram"] [part="base"] {
    block-size: 100%;
  }
  [part="svg"] {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }
  [part="svg"]:focus-visible {
    outline: none;
  }
  [part="link"] {
    stroke: var(--lr-mind-map-link-color, var(--lr-color-border));
    stroke-width: var(--lr-mind-map-link-width, 1.5);
  }
  [part="node"] {
    cursor: pointer;
    transition: transform var(--lr-transition-base);
  }
  .node-hit {
    fill: none;
    /* WebKit skips a fully transparent stroke, and a zero-length line, in native pointer targeting. */
    stroke: var(--lr-color-text);
    stroke-opacity: 0.001;
    stroke-width: var(--lr-icon-button-size);
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
    pointer-events: stroke;
  }
  [part="node"] circle {
    fill: var(--lr-mind-map-node-fill, var(--lr-color-brand));
    stroke: transparent;
    stroke-width: var(--lr-border-width-thick);
    transition: stroke var(--lr-transition-fast);
  }
  [part="node"]:hover circle {
    stroke: var(--lr-mind-map-node-hover-halo, var(--lr-color-brand-quiet));
  }
  /* Pressed is the same halo pushed one step toward --lr-color-mix-partner, so it stays whatever
     hue a consumer set --lr-mind-map-node-hover-halo to while reading as visibly held. */
  [part="node"]:active circle {
    stroke: ${activeFill('var(--lr-mind-map-node-hover-halo, var(--lr-color-brand-quiet))')};
  }
  [part="disclosure"] { fill: none; stroke: var(--lr-color-surface); pointer-events: none; }
  [part="node-label"] {
    fill: var(--lr-color-text);
    font-size: var(--lr-font-size-sm);
    paint-order: stroke;
    stroke: var(--lr-mind-map-label-halo, var(--lr-color-surface));
    stroke-width: var(--lr-border-width-thick);
  }
  [part="focus-ring"] {
    fill: none;
    stroke: var(--lr-focus-ring-color);
    stroke-width: var(--lr-focus-ring-width);
    pointer-events: none;
  }
  [part="svg"]:not(:focus-visible) [part="focus-ring"] {
    display: none;
  }
  [part="empty"] {
    padding: var(--lr-space-m);
    color: var(--lr-color-text-quiet);
  }
  [part='input-limit'],
  [part='limit'] {
    ${noticeText}
  }
  /* Forced colours repaint author strokes, so the hover and press halo and the focus ring take
     Highlight against the ButtonText nodes rather than merging with them. */
  @media (forced-colors: active) {
    [part="node"] circle {
      fill: ButtonText;
    }
    [part="node"]:is(:hover, :active) circle,
    [part="focus-ring"] {
      stroke: Highlight;
    }
  }
`;
