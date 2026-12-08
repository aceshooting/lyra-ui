import { focusRingInset, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    /* Shrinkable in a flex or grid track, so the base below scrolls instead of the host
       overflowing its container at the legibility floor. */
    ${blockHost}
    /* Categorical palette for words with no explicit color/group, cycled by index and reused
       per-group once a group's first color is assigned. Data-driven, so retheme-able custom
       properties rather than literals in word-cloud.class.ts, as with lr-heatmap's
       --lr-heatmap-scale-lo/-hi. */
    --_lr-word-cloud-color-1-default: var(--lr-color-brand);
    --_lr-word-cloud-color-2-default: var(--lr-color-success);
    --_lr-word-cloud-color-3-default: var(--lr-color-warning);
    --_lr-word-cloud-color-4-default: var(--lr-color-danger);
    --_lr-word-cloud-color-5-default: var(--lr-color-chart-1);
    --_lr-word-cloud-color-6-default: var(--lr-color-chart-2);
    --_lr-word-cloud-color-7-default: var(--lr-color-chart-3);
    --_lr-word-cloud-color-8-default: var(--lr-color-chart-4);
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    block-size: 100%;
    /* A host narrower than the legible floor scrolls rather than shrinking the words further.
       overflow-y is pinned: one non-visible axis would otherwise compute the other to auto and
       make the base a block-axis scroller. */
    overflow-x: auto;
    overflow-y: hidden;
  }
  svg {
    display: block;
    /* The drawing takes the block space the summary, legend and limit rows leave, shrinking in a
       definite-height host (down to the hit-target floor below) instead of pushing them past
       the base. */
    flex: 1 1 auto;
    inline-size: 100%;
    block-size: auto;
    ${iconHitTarget}
    /* Never narrower than the width at which the smallest word still renders at the legible floor
       (or its own size when that is smaller), and never wider than the natural layout. */
    min-inline-size: max(
      var(--lr-icon-button-size),
      min(
        var(--_lr-word-cloud-natural-width),
        calc(var(--lr-word-cloud-legible-font-size, var(--lr-font-size-2xs)) * var(--_lr-word-cloud-floor-scale))
      )
    );
    cursor: pointer;
  }
  /* Both outlines are drawn inside the SVG box: it spans the horizontally scrolling base, which
     clips anything painted outside it. */
  svg:hover {
    outline: var(--lr-border-width-thin) solid var(--lr-color-border-strong);
    outline-offset: calc(-1 * var(--lr-border-width-thin));
  }
  svg:focus-visible {
    ${focusRingInset}
  }
  [part='word'] {
    pointer-events: none;
    font-family: var(--lr-font);
    font-weight: var(--lr-font-weight-semibold);
    text-anchor: middle;
    dominant-baseline: middle;
    transition: text-decoration-color var(--lr-transition-fast);
    text-decoration: underline transparent;
  }
  [part='word'][data-hovered] {
    text-decoration-color: currentColor;
  }
  [part='focus-ring'] {
    fill: none;
    stroke: var(--lr-focus-ring-color);
    stroke-width: var(--lr-focus-ring-width);
    pointer-events: none;
  }
  [part='focus-ring'][data-pressed] {
    stroke-width: var(--lr-border-width-thick);
    stroke-dasharray: var(--lr-size-4px) var(--lr-size-2px);
  }
  [part='summary'],
  [part='error'],
  [part='empty'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-md-sm);
  }
  [part='summary'],
  [part='error'] {
    overflow-wrap: anywhere;
  }
  [part='legend'] {
    display: flex;
    flex-wrap: wrap;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-space-s);
    align-items: center;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  [part='legend-item'] {
    display: inline-flex;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
    gap: var(--lr-space-2xs);
  }
  [part='legend-swatch'] {
    inline-size: var(--lr-size-0-75rem);
    block-size: var(--lr-size-0-75rem);
    border-radius: var(--lr-radius-xs);
    flex: none;
  }
  [part='legend-label'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  [part='limit'],
  [part='legend-limit'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    font-variant-numeric: tabular-nums;
    text-align: end;
  }
  @media (prefers-reduced-motion: reduce) {
    [part='word'] {
      transition: none !important;
    }
  }
  @media (forced-colors: active) {
    [part='legend-swatch'] {
      forced-color-adjust: none;
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    /* The legend maps each group to its authored colour, so the words keep theirs too; repainting
       them CanvasText left a coloured legend keyed to colours no word carried. */
    [part='word'] {
      forced-color-adjust: none;
    }
    [part='focus-ring'] {
      stroke: Highlight;
    }
    [part='focus-ring'][data-pressed] {
      fill: Highlight;
      fill-opacity: 0.2;
    }
  }
`;
