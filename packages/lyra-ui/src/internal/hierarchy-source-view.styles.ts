import { css } from 'lit';
import { forcedColorsInteractiveOutline, forcedColorsPart } from './forced-colors.styles.js';
import { iconCentring } from './icon-centring.styles.js';
import { activeFill, focusRing, hoverFill } from './interactive-control.styles.js';

/** Flat hierarchy chrome shared by the source adapters. */
export const hierarchySourceStyles = css`
  .source-tree { display: flex; flex-direction: column; min-inline-size: 0; block-size: var(--lr-size-20rem); max-block-size: 100%; }
  [part~='source-list'] { --lr-virtual-list-height: 100%; display: block; min-block-size: 0; block-size: var(--lr-size-20rem); flex: 1; min-inline-size: 0; }
  [part~='source-row'] {
    display: flex; align-items: center; min-inline-size: 0;
    min-block-size: var(--lr-icon-button-size); gap: var(--lr-space-xs);
    padding-inline-start: calc(var(--source-depth) * var(--lr-space-m));
    padding-inline-end: var(--lr-space-xs); cursor: pointer;
    color: var(--lr-color-text); --_source-row-fill: var(--lr-color-surface); background: var(--_source-row-fill);
    transition: var(--lr-transition-interactive);
  }
  /* The shared hover and press steps from the row's own fill; a host maps its public row tokens onto
     --_source-row-hover-fill / --_source-row-active-fill, which stay invalid (so the mix applies)
     while those tokens are unset. */
  [part~='source-row']:where(:hover):where(:not([aria-disabled='true'])) { background: var(--_source-row-hover-fill, ${hoverFill('var(--_source-row-fill)')}); }
  [part~='source-row']:where(:active):where(:not([aria-disabled='true'])) { background: var(--_source-row-active-fill, ${activeFill('var(--_source-row-fill)')}); }
  [part~='source-row']:where([aria-selected='true']) { --_source-row-fill: var(--lr-color-brand-fill-quiet); }
  [part~='source-row']:where([aria-disabled='true']) { cursor: default; opacity: var(--lr-opacity-disabled); }
  [part~='source-row']:where(:focus-visible), .source-tree:where(:focus-visible), [part~='source-toggle']:where(:focus-visible) {
    ${focusRing}
  }
  [part~='source-label'] { display: flex; align-items: center; flex-wrap: wrap; gap: var(--lr-space-xs); min-inline-size: 0; overflow-wrap: anywhere; }
  [part~='source-toggle'] {
    font: inherit; color: inherit; background: transparent; border: 0; cursor: pointer;
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size); flex-shrink: 0;
    transition: var(--lr-transition-interactive);
  }
  [part~='source-toggle']:where(:hover):where(:not(:disabled)) { background: var(--lr-color-neutral-fill-quiet); }
  [part~='source-toggle']:where(:active):where(:not(:disabled)) { background: ${activeFill('var(--lr-color-neutral-fill-quiet)')}; }
  [part~='source-toggle']:where(:disabled) { cursor: default; opacity: var(--lr-opacity-disabled); }
  /* The retry button carries the same part and shows text. */
  [part~='source-row'] > [part~='source-toggle'] { display: inline-flex; padding: 0; ${iconCentring} }
  .source-toggle-space { inline-size: var(--lr-icon-button-size); flex-shrink: 0; }
  [part~='source-status'], [part~='source-error'] { padding: var(--lr-space-xs); overflow-wrap: anywhere; }
  [part~='source-error'] { color: var(--lr-color-danger); }
  /* A host marks its current row with [data-active]; it takes the same fill as a selected one. */
  ${forcedColorsPart("[part~='source-row']:is([aria-selected='true'], [data-active]):where(:not([aria-disabled='true']))")}
  ${forcedColorsInteractiveOutline("[part~='source-row']:not([aria-selected='true'], [data-active], [aria-disabled='true']), [part~='source-toggle']:where(:not(:disabled))")}
  @media (forced-colors: active) {
    [part~='source-row'][aria-disabled='true'] {
      background: Canvas;
      color: GrayText;
      opacity: 1;
    }
    [part~='source-row']:where([aria-disabled='true']:not(:focus-visible)):where([aria-selected='true'], [data-active]) {
      outline: var(--lr-border-width-thin) solid GrayText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part~='source-row']:is([aria-selected='true'], [data-active]):where(:not([aria-disabled='true'])) :is([part~='source-toggle'], [part~='source-label']) {
      color: inherit;
    }
    /* The toggle lies on that fill, so its own states are drawn in the text color. */
    [part~='source-row']:is([aria-selected='true'], [data-active]):where(:not([aria-disabled='true'])) [part~='source-toggle'] {
      background: transparent;
      outline-color: HighlightText;
    }
  }
`;
