import { css } from 'lit';
import { visuallyHidden } from '../../../internal/a11y.js';
import { tightContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import {
  activeFill,
  focusRing,
  focusRingInset,
  focusRingOffset,
  focusRingOutline,
  hoverFill,
  iconHitTarget,
  interactiveTransition,
} from '../../../internal/interactive-control.styles.js';
import { specialistTokens } from '../../../internal/specialist-host-tokens.styles.js';

export const styles = css`
  ${specialistTokens}

  :host {
    display: block;
    min-inline-size: 0;
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-20rem);
    color: var(--lr-color-text);
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
    box-sizing: border-box;
    padding: var(--lr-flame-graph-padding, var(--lr-space-s));
    background: var(--lr-flame-graph-bg, var(--lr-color-surface));
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-container);
    overflow-wrap: anywhere;
  }

  [part='toolbar'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--lr-space-xs) var(--lr-space-s);
    min-inline-size: 0;
  }

  [part='breadcrumb'] {
    min-inline-size: 0;
    flex: 1 1 auto;
  }

  .breadcrumb-list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs);
    list-style: none;
    margin: 0;
    padding: 0;
    min-inline-size: 0;
  }

  .breadcrumb-entry {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
    max-inline-size: 100%;
  }

  .breadcrumb-separator {
    color: var(--lr-color-text-quiet);
    user-select: none;
  }

  [part~='breadcrumb-item'],
  [part='reset-button'],
  [part='table-toggle'] {
    ${iconHitTarget}
    ${interactiveTransition}
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--lr-space-2xs);
    max-inline-size: 100%;
    box-sizing: border-box;
    padding: var(--lr-space-2xs) var(--lr-space-s);
    font: inherit;
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-compact);
    color: var(--lr-color-text);
    background-color: var(--lr-color-surface-raised);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    cursor: pointer;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  [part~='breadcrumb-item']:hover,
  [part='reset-button']:hover,
  [part='table-toggle']:hover {
    background-color: ${hoverFill('var(--lr-color-surface-raised)')};
  }

  [part~='breadcrumb-item']:active,
  [part='reset-button']:active,
  [part='table-toggle']:active {
    background-color: ${activeFill('var(--lr-color-surface-raised)')};
  }

  [part~='breadcrumb-item']:focus-visible,
  [part='reset-button']:focus-visible,
  [part='table-toggle']:focus-visible {
    ${focusRing}
  }

  [part~='breadcrumb-item'] {
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part~='breadcrumb-item-current'] {
    font-weight: var(--lr-font-weight-semibold);
    border-color: var(--lr-color-border-strong);
  }

  [part='controls'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }

  [part='match-summary'] {
    display: inline-flex;
    align-items: center;
    padding: var(--lr-space-2xs) var(--lr-space-s);
    font-size: var(--lr-font-size-xs);
    font-weight: var(--lr-font-weight-medium);
    font-variant-numeric: tabular-nums;
    color: var(--lr-color-text);
    background-color: var(--lr-color-surface-raised);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-pill);
  }

  [part='stage'] {
    position: relative;
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow: hidden;
    border-radius: var(--lr-radius-xs);
  }

  [part='canvas'] {
    display: block;
    inline-size: 100%;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    /* Keep the canvas text layout direction fixed while explicit RTL horizontal coordinates mirror bars. */
    direction: ltr;
    cursor: pointer;
    border-radius: var(--lr-radius-xs);
  }

  [part='canvas']:hover {
    ${focusRingOutline(
      'var(--lr-flame-graph-hover-ring-color, var(--lr-flame-graph-focus-ring-color, var(--lr-focus-ring-color)))',
    )}
    ${focusRingOffset}
  }

  [part='canvas']:active {
    ${focusRingOutline('var(--lr-flame-graph-focus-ring-color, var(--lr-focus-ring-color))')}
    ${focusRingOffset}
  }

  [part='canvas']:focus-visible {
    ${focusRingInset}
  }

  [part='tooltip'] {
    position: absolute;
    inset-block-start: var(--_lr-flame-tooltip-y, var(--lr-space-xs));
    inset-inline-start: var(--_lr-flame-tooltip-x, var(--lr-space-xs));
    z-index: var(--lr-layer-content);
    max-inline-size: calc(100% - var(--lr-space-m));
    box-sizing: border-box;
    padding: var(--lr-space-xs) var(--lr-space-s);
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-snug);
    font-variant-numeric: tabular-nums;
    color: var(--lr-flame-graph-tooltip-color, var(--lr-color-text));
    background: var(--lr-flame-graph-tooltip-bg, var(--lr-color-surface-overlay));
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    box-shadow: var(--lr-shadow-s);
    pointer-events: none;
    overflow-wrap: anywhere;
    unicode-bidi: isolate;
  }

  [part='tooltip'] strong {
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part='details'] {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--lr-space-xs) var(--lr-space-m);
    min-inline-size: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    font-size: var(--lr-font-size-xs);
    font-variant-numeric: tabular-nums;
    color: var(--lr-color-text);
    background: var(--lr-color-surface-raised);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
  }

  .details-name {
    font-family: var(--lr-font-mono);
    font-weight: var(--lr-font-weight-semibold);
    min-inline-size: 0;
    overflow-wrap: anywhere;
    direction: ltr;
    unicode-bidi: isolate;
  }

  .details-metrics {
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
    unicode-bidi: isolate;
  }

  [part='limit'],
  [part='notice'],
  [part='table-limit'] {
    margin: 0;
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }

  [part='empty'] {
    padding: var(--lr-space-l) var(--lr-space-m);
    text-align: center;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
    background: var(--lr-color-surface-raised);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
  }

  [part='table-wrap'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-x: auto;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
  }

  [part='table'] {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: var(--lr-font-size-xs);
    font-variant-numeric: tabular-nums;
  }

  [part='table'] th,
  [part='table'] td {
    padding: var(--lr-space-xs) var(--lr-space-s);
    text-align: start;
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
    vertical-align: middle;
  }

  [part='table'] th {
    font-weight: var(--lr-font-weight-semibold);
    background: var(--lr-color-surface-raised);
    color: var(--lr-color-text);
    white-space: nowrap;
  }

  [part='table'] tbody tr:last-child td {
    border-block-end: 0;
  }

  [part='table-row-button'] {
    ${iconHitTarget}
    ${interactiveTransition}
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    max-inline-size: 100%;
    box-sizing: border-box;
    padding: var(--lr-space-2xs) var(--lr-space-xs);
    font-family: var(--lr-font-mono);
    font-size: inherit;
    text-align: start;
    color: var(--lr-color-text);
    background-color: transparent;
    border: var(--lr-border-width-thin) solid transparent;
    border-radius: var(--lr-radius-xs);
    cursor: pointer;
    overflow-wrap: anywhere;
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part='table-row-button']:hover {
    background-color: ${hoverFill('var(--lr-color-surface)')};
    border-color: var(--lr-color-border);
  }

  [part='table-row-button']:active {
    background-color: ${activeFill('var(--lr-color-surface)')};
    border-color: var(--lr-color-border-strong);
  }

  [part='table-row-button']:focus-visible {
    ${focusRingInset}
  }

  .sr-only {
    ${visuallyHidden}
  }

  @container ${tightContainerQuery} {
    [part='base'] {
      padding: var(--lr-space-xs);
      gap: var(--lr-space-xs);
    }

    [part='toolbar'] {
      flex-direction: column;
      align-items: stretch;
    }

    [part='controls'] {
      justify-content: flex-start;
    }

    [part='details'] {
      flex-direction: column;
      align-items: flex-start;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part~='breadcrumb-item'],
    [part='reset-button'],
    [part='table-toggle'],
    [part='table-row-button'] {
      transition: none;
    }
  }

  :host([data-lr-motion='reduce']) [part~='breadcrumb-item'],
  :host([data-lr-motion='reduce']) [part='reset-button'],
  :host([data-lr-motion='reduce']) [part='table-toggle'],
  :host([data-lr-motion='reduce']) [part='table-row-button'] {
    transition: none;
  }

  ${forcedColorsInteractiveOutline(
    "[part~='breadcrumb-item'], [part='reset-button'], [part='table-toggle'], [part='table-row-button']",
  )}

  @media (forced-colors: active) {
    [part~='breadcrumb-item-current'],
    [part~='breadcrumb-item-current']:hover,
    [part~='breadcrumb-item-current']:active {
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
      border-color: CanvasText;
    }

    [part~='breadcrumb-item-current']:focus-visible {
      outline-color: HighlightText;
    }

    [part='canvas']:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
    }

    [part='canvas']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid Highlight;
    }

    [part='canvas']:focus-visible {
      outline-color: Highlight;
    }
  }
`;
