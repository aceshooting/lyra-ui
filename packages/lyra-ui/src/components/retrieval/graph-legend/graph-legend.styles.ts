import { activeFill, focusRing, hoverFill, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    max-inline-size: 100%;
  }
  [part~='item'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-size-2px) var(--lr-space-xs);
    border: none;
    border-radius: var(--lr-radius-xs);
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-snug);
  }
  button[part~='item'] {
    ${iconHitTarget}
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
    ${interactiveTransition}
  }
  button[part~='item']:hover {
    background: var(--lr-graph-legend-item-hover-bg, ${hoverFill('transparent')});
  }
  /* Pressed mixes from the hover fill a consumer set, so a custom hover colour is not lost on press. */
  button[part~='item']:active {
    background: ${activeFill('var(--lr-graph-legend-item-hover-bg, transparent)')};
  }
  button[part~='item']:focus-visible {
    ${focusRing}
  }
  /* Opacity dims only the decorative (aria-hidden) swatch; the text parts re-color through the
     quiet-text token instead, so a hidden item's label keeps AA contrast rather than fading toward
     the background -- opacity on the whole item drops label contrast below 4.5:1. */
  [part~='item'][data-hidden] [part='swatch'] {
    opacity: var(--lr-graph-legend-hidden-swatch-opacity, 0.5);
  }
  [part~='item'][data-hidden] [part='label'],
  [part~='item'][data-hidden] [part='count'] {
    color: var(--lr-graph-legend-hidden-color, var(--lr-color-text-quiet));
  }
  button[part~='item']:is(:hover, :active) [part='count'] {
    color: var(--lr-color-text);
  }
  button[part~='item'][data-hidden]:is(:hover, :active) [part='label'],
  button[part~='item'][data-hidden]:is(:hover, :active) [part='count'] {
    color: var(--lr-graph-legend-hidden-color, var(--lr-color-text));
  }
  [part='swatch'] {
    inline-size: var(--lr-size-0-75em);
    block-size: var(--lr-size-0-75em);
    flex: 0 0 auto;
    display: block;
    color: var(--lr-color-text);
  }
  [part='label'] {
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [part='count'] {
    color: var(--lr-color-text-quiet);
    font-variant-numeric: tabular-nums;
  }
  [part='limit'] {
    margin: 0;
    margin-block-start: var(--lr-space-xs);
    overflow-wrap: break-word;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
  }
  @media (forced-colors: active) {
    [part='swatch'] {
      forced-color-adjust: none;
    }
    /* Forced colours drop the hover and pressed fills, so pointer feedback becomes a system outline
       the focus ring still outranks. */
    button[part~='item']:is(:hover, :active):not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
  }
`;
