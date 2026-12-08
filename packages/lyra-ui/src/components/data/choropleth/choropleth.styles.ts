import { css } from 'lit';

export const styles = css`
  /* The viewBox follows this rendered box, so one user unit is one CSS pixel. */
  [part='plot'] {
    block-size: var(--lr-choropleth-height, clamp(var(--lr-size-12rem), 62.5cqi, var(--lr-size-30rem)));
  }

  .region-shape {
    fill: var(--_lr-choropleth-fill);
    stroke: var(--_lr-choropleth-stroke);
    stroke-width: var(--lr-border-width-thin);
    vector-effect: non-scaling-stroke;
    pointer-events: fill;
  }

  [part='region']:where(:hover, :focus-visible) .region-shape {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-border-width-medium);
  }

  [part='region']:active .region-shape {
    stroke: var(--lr-color-text);
    stroke-width: var(--lr-focus-ring-width);
  }

  .region-label-box {
    overflow: hidden;
    pointer-events: none;
  }

  [part='region-label'] {
    box-sizing: border-box;
    max-inline-size: var(--lr-choropleth-label-max-size, 100%);
    padding-inline: var(--lr-space-2xs);
    color: var(--lr-color-text);
    paint-order: stroke fill;
    -webkit-text-stroke: var(--lr-size-2px) var(--lr-color-surface);
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-compact);
    overflow: hidden;
    margin-inline: auto;
    text-align: center;
    text-overflow: ellipsis;
    unicode-bidi: plaintext;
    white-space: nowrap;
  }

  @media (forced-colors: active) {
    .region-shape {
      forced-color-adjust: none;
      fill: Canvas;
      stroke: CanvasText;
    }

    .region-shape:where([data-missing]) {
      stroke-dasharray: var(--lr-size-2px);
    }

    [part='region']:where(:hover, :focus-visible, :active) .region-shape {
      stroke: Highlight;
    }

    [part='region-label'] {
      color: CanvasText;
      background: Canvas;
      /* The Canvas backdrop supplies the contrast the halo gives over a filled region. */
      -webkit-text-stroke: 0;
    }
  }
`;
