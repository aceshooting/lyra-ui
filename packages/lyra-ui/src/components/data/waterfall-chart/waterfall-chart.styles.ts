import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import {
  activeFill,
  focusRing,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { blockHost, inlineSizeContainer, limitNote } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    block-size: var(--_lr-fill-block-size, auto);
  }

  [part='base'] {
    ${inlineSizeContainer}
    display: grid;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    box-sizing: border-box;
  }

  [part='header'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-xs) var(--lr-space-m);
    min-inline-size: 0;
  }

  [part='legend'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs) var(--lr-space-m);
    list-style: none;
    margin: 0;
    padding: 0;
    min-inline-size: 0;
  }

  [part='legend-item'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-xs);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text);
  }

  [part='legend-swatch'] {
    display: inline-flex;
    flex: none;
    inline-size: var(--lr-size-0-75rem);
    block-size: var(--lr-size-0-75rem);
    border-radius: var(--lr-radius-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    overflow: hidden;
  }

  .legend-swatch-svg {
    display: block;
    inline-size: 100%;
    block-size: 100%;
  }

  [part='legend-label'] {
    line-height: var(--lr-line-height-compact);
  }

  [part='table-toggle'] {
    ${iconHitTarget}
    ${interactiveTransition}
    --_lr-wf-toggle-bg: var(--lr-color-surface);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-medium);
    color: var(--lr-color-text);
    background: var(--_lr-wf-toggle-bg);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    cursor: pointer;
    white-space: nowrap;
  }

  [part='table-toggle']:where([aria-expanded='true']) {
    --_lr-wf-toggle-bg: var(--lr-color-surface-raised);
    border-color: var(--lr-color-brand);
  }

  [part='table-toggle']:hover {
    background: ${hoverFill('var(--_lr-wf-toggle-bg)')};
  }

  [part='table-toggle']:active {
    background: ${activeFill('var(--_lr-wf-toggle-bg)')};
  }

  [part='table-toggle']:focus-visible {
    ${focusRing}
  }

  [part='plot-frame'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-space-2xs);
    background: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-container);
    overflow: hidden;
  }

  [part='plot'] {
    display: block;
    inline-size: 100%;
    max-inline-size: 100%;
    block-size: auto;
    /* Keep SVG text-anchor physical while explicit RTL layout coordinates mirror the plot. */
    direction: ltr;
  }

  :host(:not([orientation='horizontal'])) [part='plot'] {
    block-size: var(--lr-waterfall-height, auto);
  }

  .bar-annotations {
    pointer-events: none;
  }

  .grid-line {
    stroke: var(--lr-color-border-subtle);
    stroke-width: 1;
  }

  [part='baseline'] {
    stroke: var(--lr-color-border-strong);
    stroke-width: 1.5;
  }

  .axis-tick-label {
    fill: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-2xs);
    font-variant-numeric: tabular-nums;
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part='connector'] {
    stroke: var(--lr-waterfall-connector-color, var(--lr-color-border-strong));
    stroke-width: 1.25;
    stroke-dasharray: 4 3;
    fill: none;
  }

  .pattern-ink {
    stroke: var(--lr-color-surface);
    fill: var(--lr-color-surface);
  }

  .bar-fill {
    transition: opacity var(--lr-transition-fast), stroke-width var(--lr-transition-fast);
  }

  .bar-fill-positive {
    fill: var(--_lr-waterfall-step-color, var(--lr-waterfall-positive-color, var(--lr-color-success)));
  }

  .bar-fill-negative {
    fill: var(--_lr-waterfall-step-color, var(--lr-waterfall-negative-color, var(--lr-color-danger)));
  }

  .bar-fill-subtotal,
  .bar-fill-total {
    fill: var(--_lr-waterfall-step-color, var(--lr-waterfall-total-color, var(--lr-color-brand)));
  }

  .bar-fill-neutral {
    fill: var(--_lr-waterfall-step-color, var(--lr-waterfall-neutral-color, var(--lr-color-neutral)));
  }

  .bar-pattern {
    opacity: 0.28;
    pointer-events: none;
  }

  .bar-outline {
    fill: none;
    stroke: transparent;
    stroke-width: 1.5;
    pointer-events: none;
  }

  [part~='bar'] {
    cursor: pointer;
    outline: none;
  }

  [part~='bar']:hover .bar-fill {
    opacity: var(--lr-opacity-muted);
  }

  [part~='bar']:hover .bar-outline {
    stroke: var(--lr-color-text);
  }

  [part~='bar']:active .bar-fill {
    opacity: var(--lr-opacity-disabled);
  }

  [part~='bar']:active .bar-outline {
    stroke: var(--lr-color-brand);
    stroke-width: 2;
  }

  [part~='bar']:focus-visible {
    ${focusRing}
  }

  [part~='bar-selected'] .bar-outline {
    stroke: var(--lr-color-text);
    stroke-width: 2;
  }

  [part='bar-label'] {
    fill: var(--lr-color-text);
    font-size: var(--lr-font-size-xs);
    unicode-bidi: plaintext;
  }

  [part='bar-value'] {
    fill: var(--lr-color-text);
    font-size: var(--lr-font-size-2xs);
    font-weight: var(--lr-font-weight-semibold);
    font-variant-numeric: tabular-nums;
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part='readout'] {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--lr-space-2xs) var(--lr-space-s);
    min-inline-size: 0;
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    background: var(--lr-color-surface-raised);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text);
    overflow-wrap: anywhere;
  }

  .readout-label {
    font-weight: var(--lr-font-weight-semibold);
  }

  .readout-meta,
  .readout-note {
    color: var(--lr-color-text-quiet);
  }

  .readout-value {
    font-variant-numeric: tabular-nums;
    font-weight: var(--lr-font-weight-medium);
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part='table-wrap'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-x: auto;
  }

  [part='table'] {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text);
  }

  [part='table'] caption {
    padding-block: var(--lr-space-2xs);
    text-align: start;
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text-quiet);
  }

  [part='table'] th,
  [part='table'] td {
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    text-align: start;
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    overflow-wrap: anywhere;
  }

  [part='table'] thead th {
    font-weight: var(--lr-font-weight-semibold);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
  }

  [part='table'] tbody th {
    font-weight: var(--lr-font-weight-medium);
  }

  [part='table'] td {
    font-variant-numeric: tabular-nums;
  }

  [part='table'] tbody tr[data-kind='subtotal'],
  [part='table'] tbody tr[data-kind='total'] {
    font-weight: var(--lr-font-weight-semibold);
  }

  [part='table'] tbody tr[data-selected] {
    background: var(--lr-color-brand-quiet);
  }

  .sr-only {
    ${visuallyHidden}
  }

  [part='empty'] {
    margin: 0;
    padding: var(--lr-space-m);
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
    background: var(--lr-color-surface-raised);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-container);
    text-align: start;
    overflow-wrap: anywhere;
  }

  [part='limit'] {
    ${limitNote}
  }

  @container ${compactContainerQuery} {
    [part='base'] {
      gap: var(--lr-space-xs);
    }

    [part='header'] {
      gap: var(--lr-space-xs);
    }

    [part='legend'] {
      gap: var(--lr-space-xs) var(--lr-space-s);
    }

    [part='table'] th,
    [part='table'] td {
      padding-block: var(--lr-space-2xs);
      padding-inline: var(--lr-space-xs);
    }
  }

  ${forcedColorsInteractiveOutline("[part='table-toggle']")}

  @media (forced-colors: active) {
    .pattern-ink {
      stroke: CanvasText;
      fill: CanvasText;
    }

    .bar-fill {
      forced-color-adjust: none;
      fill: Canvas;
      stroke: CanvasText;
      stroke-width: 1;
    }

    .bar-fill-total {
      fill: CanvasText;
    }

    .bar-pattern {
      forced-color-adjust: none;
      opacity: 1;
    }

    [part~='bar-selected'] .bar-fill {
      fill: Highlight;
      stroke: CanvasText;
      stroke-width: 2;
    }

    [part~='bar']:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
    }

    [part~='bar']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid Highlight;
    }

    [part~='bar']:focus-visible {
      outline-color: Highlight;
    }

    [part='table-toggle']:where([aria-expanded='true']) {
      border-color: Highlight;
    }

    [part='table'] tbody tr[data-selected] {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='table-toggle'],
    .bar-fill {
      transition: none;
    }
  }

  :host([data-lr-motion='reduce']) [part='table-toggle'],
  :host([data-lr-motion='reduce']) .bar-fill {
    transition: none;
  }
`;
