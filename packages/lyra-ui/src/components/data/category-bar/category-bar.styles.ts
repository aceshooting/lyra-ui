import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    font-family: var(--lr-font);
    color: var(--lr-color-text);
  }

  [part='base'] {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
    /* Respond to the allocation the bar receives, not to the viewport. The intrinsic size keeps a
       shrink-to-fit flex or grid placement from collapsing to zero under inline-size containment. */
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-16rem);
    box-sizing: border-box;
  }

  .graphic {
    position: relative;
    /* Room above and below the bar for the marker, which is taller than the bar it points into. */
    padding-block: var(--lr-space-2xs);
  }

  [part='bar'] {
    position: relative;
    block-size: var(--lr-category-bar-size, var(--lr-size-0-5rem));
    overflow: hidden;
    border-radius: var(--lr-radius-pill);
  }

  [part='range'] {
    position: absolute;
    inset-block: 0;
    background: var(--_lr-category-bar-color);
  }

  /* Paint the divider within the following range. Its inset is on the shared scale, and
     limiting the paint to a fraction of the range keeps narrow categories visible. */
  [part='range'] + [part='range']::before {
    content: '';
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    inline-size: min(var(--lr-border-width-thin), 25%);
    background: var(--lr-color-surface);
  }

  [part='marker'] {
    position: absolute;
    inset-block: 0;
    inline-size: var(--lr-border-width-thick);
    margin-inline-start: calc(var(--lr-border-width-thick) / -2);
    background: var(--_lr-category-marker-color, var(--lr-category-bar-marker-color, var(--lr-color-text)));
    border-radius: var(--lr-radius-pill);
    box-shadow: 0 0 0 var(--lr-border-width-thin) var(--lr-color-surface);
    transition: inset-inline-start var(--lr-transition-base);
  }

  [part='marker-legend'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs) var(--lr-space-s);
    font-size: var(--lr-font-size-sm);
  }

  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }

  .legend-item i {
    flex: none;
    inline-size: var(--lr-size-0-5rem);
    block-size: var(--lr-size-0-5rem);
    background: var(--_lr-category-marker-color);
    border-radius: var(--lr-radius-pill);
  }

  [part='labels'] {
    position: relative;
    display: flex;
    min-inline-size: 0;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
    font-variant-numeric: tabular-nums;
  }

  [part='range-label'] {
    flex: none;
    inline-size: var(--_lr-category-bar-label-inline-size, auto);
    min-inline-size: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    text-align: start;
  }

  /* The end value follows the last range's start value in flow and is never wider than that
     range, so only that start value gives way: it truncates before the end value instead of under
     it, and earlier boundary values keep their positions. */
  [part='range-label']:nth-last-child(2) {
    flex: 0 1 var(--_lr-category-bar-label-inline-size, auto);
  }

  [part='range-label'][data-end] {
    max-inline-size: var(--_lr-category-bar-end-label-max-size, none);
  }

  [part='empty'] {
    margin: 0;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
    text-align: start;
  }

  /* In a narrow allocation only the scale's two ends keep their values; inner boundary values
     would otherwise collide. */
  @container ${compactContainerQuery} {
    [part='labels'] {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      column-gap: var(--lr-space-xs);
    }
    [part='range-label']:not(:first-child):not([data-end]) {
      position: absolute;
      visibility: hidden;
    }
    [part='range-label']:first-child,
    [part='range-label'][data-end] {
      position: static;
      inline-size: auto;
      text-overflow: ellipsis;
    }
    [part='range-label'][data-end] {
      max-inline-size: none;
      text-align: end;
    }
  }

  @media (forced-colors: active) {
    [part='bar'] {
      outline: var(--lr-border-width-thin) solid CanvasText;
    }
    [part='range'] {
      forced-color-adjust: none;
      background: Canvas;
    }
    [part='range'] + [part='range']::before {
      background: CanvasText;
    }
    [part='marker'] {
      forced-color-adjust: none;
      background: Highlight;
    }
    .legend-item i {
      forced-color-adjust: none;
      background: Highlight;
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='marker'] {
      transition: none;
    }
  }
`;
