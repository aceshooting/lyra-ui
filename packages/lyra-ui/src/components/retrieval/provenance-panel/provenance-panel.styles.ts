import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { activeFill, disclosureChevron, focusRingInset, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { blockHost, limitNote } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    ${blockHost}
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }
  [part='section'] {
    min-inline-size: 0;
  }
  [part='header'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    box-sizing: border-box;
    ${iconHitTarget}
    inline-size: 100%;
    padding: var(--lr-space-xs) 0;
    border: none;
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border);
    background: transparent;
    color: var(--lr-color-text);
    font: inherit;
    font-weight: var(--lr-font-weight-semibold);
    text-align: start;
    cursor: pointer;
    ${interactiveTransition}
  }
  [part='header']:hover {
    background: var(--lr-provenance-panel-header-hover-bg, var(--lr-color-brand-quiet));
  }
  [part='header']:active {
    background: var(--lr-provenance-panel-header-active-bg, ${activeFill('var(--lr-provenance-panel-header-hover-bg, var(--lr-color-brand-quiet))')});
  }
  [part='header']:focus-visible {
    ${focusRingInset}
  }
  [part='header'] > span:not([part]) {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  ${disclosureChevron({
    glyph: "[part='toggle']",
    expanded: "[aria-expanded='true'] > [part='toggle']",
    collapsedRtl: ":host(:dir(rtl)) [aria-expanded='false'] > [part='toggle']",
  })}
  .stack {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
  }
  [part='count'] {
    flex-shrink: 0;
    color: var(--lr-color-text-quiet);
    font-weight: var(--lr-font-weight-medium);
  }
  [part='body'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
    padding-block-start: var(--lr-space-xs);
  }
  [part='body'][hidden] {
    display: none;
  }
  /* The body's own gap spaces the note, so the paragraph keeps no UA margin. */
  [part='limit'] {
    ${limitNote}
    margin: 0;
  }
  /* Line packing is consumer-tunable because it is unreachable otherwise: the row fills [part='body']'s
     inline size, so justifying the body cannot move the wrapped chip lines. */
  .entity-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: var(--lr-provenance-panel-entity-justify, flex-start);
    gap: var(--lr-space-xs);
  }
  ${forcedColorsInteractiveOutline("[part='header']")}
`;
