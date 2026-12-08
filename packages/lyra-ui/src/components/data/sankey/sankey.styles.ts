import { css } from 'lit';

export const styles = css`
  /* The viewBox follows this rendered box, so one user unit is one CSS pixel. */
  [part='plot'] {
    block-size: var(--_lr-fill-stretch, var(--lr-sankey-height, clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem))));
  }

  .node-shape,
  .link-shape {
    vector-effect: non-scaling-stroke;
    pointer-events: fill;
  }

  .node-shape {
    fill: var(--_lr-sankey-mark-color);
  }

  .link-shape {
    fill: color-mix(in oklab, var(--_lr-sankey-mark-color) 35%, var(--lr-color-surface));
  }

  [part='node']:where(:hover, :focus-visible) .node-shape,
  [part='link']:where(:hover, :focus-visible) .link-shape {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-border-width-thin);
  }

  [part='node']:active .node-shape,
  [part='link']:active .link-shape {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-focus-ring-width);
  }

  .mark-label-box {
    overflow: hidden;
    pointer-events: none;
  }

  [part='node-label'],
  [part='link-label'] {
    box-sizing: border-box;
    max-inline-size: var(--lr-sankey-label-max-size, 100%);
    padding-inline: var(--lr-space-2xs);
    color: var(--lr-color-text);
    paint-order: stroke fill;
    -webkit-text-stroke: var(--lr-size-2px) var(--lr-color-surface);
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-compact);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part='node-label'] {
    font-weight: var(--lr-font-weight-semibold);
    unicode-bidi: isolate;
    margin-inline-end: auto;
    text-align: start;
  }

  [part='node-label']:where([data-align='end']) {
    margin-inline: auto 0;
    text-align: end;
  }

  [part='link-label'] {
    margin-inline: auto;
    text-align: center;
    unicode-bidi: plaintext;
  }

  @media (forced-colors: active) {
    .node-shape {
      forced-color-adjust: none;
      fill: CanvasText;
    }

    .link-shape {
      forced-color-adjust: none;
      fill: Canvas;
      stroke: CanvasText;
    }

    [part='node']:where(:hover, :focus-visible, :active) .node-shape,
    [part='link']:where(:hover, :focus-visible, :active) .link-shape {
      stroke: Highlight;
    }

    /* The halo only separates text from ribbons; on a Canvas plate it would thicken the glyphs. */
    [part='node-label'],
    [part='link-label'] {
      color: CanvasText;
      background: Canvas;
      -webkit-text-stroke: 0;
    }
  }
`;
