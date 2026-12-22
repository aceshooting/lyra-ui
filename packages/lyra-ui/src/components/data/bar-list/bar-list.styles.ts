import { css } from 'lit';
import { overlaySurface } from '../../../internal/overlay-surface.styles.js';
import { focusRing, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';

export const styles = css`
  :host {
    ${blockHost}
  }

  [part='base'] {
    min-inline-size: 0;
    /* Respond to the allocation the list actually receives, not to the viewport. The intrinsic
       size keeps a shrink-to-fit flex or grid placement from collapsing to zero once inline-size
       containment removes content-based sizing. */
    container-type: inline-size;
    contain-intrinsic-inline-size: var(--lr-size-16rem);
    box-sizing: border-box;
  }

  [part='list'] {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) max-content;
    gap: var(--lr-space-2xs) var(--lr-space-s);
  }

  /* The bar and the label share the first grid cell, so the label reads over its own bar and the
     value keeps a column of its own at the row's end. */
  [part='row'] {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: subgrid;
    align-items: center;
    column-gap: var(--lr-space-s);
    min-inline-size: 0;
  }

  [part='bar'] {
    grid-row: 1;
    grid-column: 1;
    justify-self: start;
    block-size: var(--lr-bar-list-bar-size, var(--lr-size-2rem));
    position: relative;
    background-color: var(--_lr-bar-list-color, var(--lr-bar-list-bar-color, var(--lr-color-brand-fill-quiet)));
    border-radius: var(--lr-radius-xs);
    transition: inline-size var(--lr-transition-base);
  }

  [part='bar']:where([data-variant='neutral']) {
    background-color: var(--_lr-bar-list-color, var(--lr-color-neutral-fill-quiet));
  }
  [part='bar']:where([data-variant='brand']) {
    background-color: var(--_lr-bar-list-color, var(--lr-color-brand-fill-quiet));
  }
  [part='bar']:where([data-variant='success']) {
    background-color: var(--_lr-bar-list-color, var(--lr-color-success-fill-quiet));
  }
  [part='bar']:where([data-variant='warning']) {
    background-color: var(--_lr-bar-list-color, var(--lr-color-warning-fill-quiet));
  }
  [part='bar']:where([data-variant='danger']) {
    background-color: var(--_lr-bar-list-color, var(--lr-color-danger-fill-quiet));
  }

  [part='label'] {
    position: relative;
    grid-row: 1;
    grid-column: 1;
    min-inline-size: 0;
    padding-inline: var(--lr-space-xs);
    font-size: var(--lr-font-size-sm);
    text-align: start;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :where([part='row']:has([part='toggle'], [part='link'])) [part='label'] {
    z-index: var(--lr-layer-content);
    pointer-events: none;
  }

  [part='label'] ::slotted(*), [part='row'] [part='label']:where([data-tooltip]) {
    pointer-events: auto;
  }

  [part='label']:where([data-tooltip]) {
    justify-self: start;
    max-inline-size: 100%;
    box-sizing: border-box;
  }
  /* no-pressed-state: the label reveals a description on hover and focus without a press action. */
  [part='label']:where([data-tooltip]):hover { text-decoration: underline dotted; }
  [part='label']:focus-visible { ${focusRing} }

  .hint-anchor {
    position: relative;
    grid-column: 1;
    grid-row: 1;
    justify-self: start;
    min-inline-size: 0;
    max-inline-size: 100%;
    z-index: var(--lr-layer-content);
  }
  .hint-anchor:has(.hint-panel:not([hidden])) { z-index: var(--lr-layer-dropdown); }
  .hint-anchor [part='label'] { display: block; }
  .hint-panel {
    position: absolute;
    inset-inline-start: 0;
    inset-block-start: 100%;
    box-sizing: border-box;
    inline-size: max-content;
    max-inline-size: min(100cqi, var(--lr-size-24rem));
    overflow-wrap: anywhere;
    padding: var(--lr-space-xs) var(--lr-space-s);
    ${overlaySurface}
    box-shadow: var(--lr-overlay-shadow-anchored, var(--lr-shadow-m));
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-sm);
  }

  [part='value'] {
    grid-row: 1;
    grid-column: 2;
    font-size: var(--lr-font-size-sm);
    font-weight: var(--lr-font-weight-semibold);
    font-variant-numeric: tabular-nums;
    unicode-bidi: plaintext;
    text-align: end;
  }

  [part='label'] bdi,
  [part='label'] ::slotted(*) {
    color: var(--lr-color-text);
    text-shadow: var(--lr-size-1px) 0 var(--lr-color-surface),
      calc(-1 * var(--lr-size-1px)) 0 var(--lr-color-surface),
      0 var(--lr-size-1px) var(--lr-color-surface),
      0 calc(-1 * var(--lr-size-1px)) var(--lr-color-surface);
  }

  [part='marker'] {
    position: absolute;
    inset-block: 0;
    inset-inline-end: 0;
    box-sizing: border-box;
    border-inline-start: var(--lr-border-width-thin) solid currentColor;
    background-image: repeating-linear-gradient(135deg, transparent 0 var(--lr-size-3px), currentColor var(--lr-size-3px) var(--lr-size-4px));
  }

  [part='toggle'], [part='link'], [part='hint-trigger'] {
    box-sizing: border-box;
    ${iconHitTarget}
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='toggle'], [part='link'] {
    grid-column: 1 / -1;
    grid-row: 1;
    align-self: stretch;
    position: relative;
    background: transparent;
    border: var(--lr-border-width-medium) solid transparent;
    border-radius: var(--lr-radius-xs);
  }
  [part='link'] {
    display: block;
    text-decoration: none;
    color: inherit;
  }
  [part='link']:hover { border-color: var(--lr-color-border); }
  [part='link']:active { border-color: var(--lr-color-text); }
  /* A selected row keeps its selection edge under the pointer. */
  [part='toggle']:where(:not([aria-pressed='true'])):hover { border-color: var(--lr-color-border); }
  [part='toggle']:where(:not([aria-pressed='true'])):active { border-color: var(--lr-color-text); }
  [part='toggle']:where([aria-pressed='true']) {
    border-color: var(--lr-color-brand);
    border-inline-start-width: var(--lr-border-width-thick);
  }
  [part='toggle']:focus-visible, [part='link']:focus-visible, [part='hint-trigger']:focus-visible {
    ${focusRing}
  }

  [part='secondary'], [part='hint'] {
    grid-column: 1 / -1;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-sm);
  }
  [part='hint-trigger'] { inline-size: fit-content; padding-inline: var(--lr-space-xs); }
  [part='hint-trigger']:hover { background-color: var(--lr-color-neutral-fill-quiet); }
  [part='hint-trigger']:active { background-color: var(--lr-color-neutral-fill-normal); }

  [part='empty'] {
    margin: 0;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
    text-align: start;
  }

  /* In a narrow allocation a long label wraps instead of truncating, so the row stays readable. */
  @container ${compactContainerQuery} {
    [part='label'] {
      white-space: normal;
      overflow-wrap: anywhere;
    }
  }

  /* Opt-in at any width: long labels wrap instead of truncating. */
  :host([label-wrap]) [part='label'] {
    white-space: normal;
    overflow-wrap: anywhere;
  }

  @media (forced-colors: active) {
    [part='label'] bdi, [part='label'] ::slotted(*) {
      color: CanvasText;
      background-color: Canvas;
    }
    [part='marker'] {
      color: CanvasText;
      forced-color-adjust: none;
    }
    [part='toggle']:where([aria-pressed='true']) { border-color: Highlight; }
    [part='link']:hover:not(:focus-visible),
    [part='toggle']:where(:not([aria-pressed='true'])):hover:not(:focus-visible) {
      border-color: Highlight;
    }
    [part='link']:active:not(:focus-visible),
    [part='toggle']:where(:not([aria-pressed='true'])):active:not(:focus-visible) {
      border-color: Highlight;
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='hint-trigger']:hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid Highlight;
    }
    [part='hint-trigger']:active:not(:focus-visible) {
      outline: var(--lr-border-width-medium) solid Highlight;
    }
    [part='bar'] {
      forced-color-adjust: none;
      background: Canvas;
      border: var(--lr-border-width-thin) solid CanvasText;
      box-sizing: border-box;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    [part='bar'], [part='toggle'], [part='link'], [part='hint-trigger'] {
      transition: none;
    }
  }
`;
