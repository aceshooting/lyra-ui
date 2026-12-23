import { activeFill, focusRing } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { compactContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { containerHost } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    ${containerHost}
  }

  [part='base'] {
    display: flex;
    flex-direction: column;
    gap: var(--lr-space-s);
    min-inline-size: 0;
  }

  [part='controls'] {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: var(--lr-space-xs);
  }

  [part='controls'] > * {
    /* The prompt-scoped width hook avoids an ancestor-wide generic control collision. Unlike
       lr-model-select's own min-inline-size, which resolves --lr-size-12rem directly, this needs
       the explicit fallback: an unset custom property makes var() invalid at computed-value time,
       invalidating the whole declaration -- min-inline-size and the flex-basis below would fall
       back to auto rather than merely omit the min/basis. --lr-size-12rem mirrors the
       min-inline-size lr-model-select's popover uses for the same one-control-row-item sizing. */
    min-inline-size: min(100%, var(--lr-prompt-input-control-width, var(--lr-size-12rem)));
    flex: 1 1 var(--lr-prompt-input-control-width, var(--lr-size-12rem));
  }

  [part='sources'] {
    inline-size: 100%;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
  }

  [part='sources-summary'] {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    list-style: none;
    /* The minimum target size excludes the padding, so the row keeps its full height. */
    box-sizing: content-box;
    min-block-size: var(--lr-icon-button-size);
    padding: var(--lr-space-xs) var(--lr-space-s);
    text-align: start;
    cursor: pointer;
    transition: background-color var(--lr-transition-fast), color var(--lr-transition-fast);
  }

  [part='sources-summary']::-webkit-details-marker {
    display: none;
  }
  .sources-marker {
    display: inline-flex;
    flex: none;
  }
  :host(:dir(rtl)) details:not([open]) .sources-marker {
    transform: scaleX(-1);
  }
  details[open] .sources-marker {
    transform: rotate(90deg);
  }

  [part='sources']:where([inert]) {
    opacity: var(--lr-opacity-disabled);
  }
  [part='sources']:where([inert]) summary {
    cursor: not-allowed;
  }
  [part='sources']:where(:not([inert])) [part='sources-summary']:hover {
    color: var(--lr-color-brand);
  }
  /* A disclosure control, so the press adds a fill on top of the hover recolor, mixed from
     [part='sources']'s surface -- what shows through the summary at rest. */
  [part='sources']:where(:not([inert])) [part='sources-summary']:active {
    color: var(--lr-color-brand);
    background: ${activeFill('var(--lr-color-surface)')};
  }

  [part='sources-summary']:focus-visible {
    ${focusRing}
  }

  [part='source-picker'] {
    padding: var(--lr-space-s);
    border-block-start: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
  }

  :host([readonly]) [part='queue']::part(actions),
  :host([readonly]) [part='chips'] ::part(retry-button) {
    display: none;
  }

  [part='chips'] {
    display: flex;
    flex-wrap: wrap;
    gap: var(--lr-space-xs);
  }

  [part='start'] {
    display: inline-flex;
  }

  @container ${compactContainerQuery} {
    [part='controls'] {
      flex-direction: column;
    }

    [part='controls'] > * {
      inline-size: 100%;
      /* [part='controls'] > * carries a row-mode flex: 1 1 <control-width> for the width
         basis. In a column flex container flex-basis sets the *block-size* basis instead, so
         without this reset that same declaration would balloon each control to the row-mode
         control-width value as a height once flex-direction flips to column here. */
      flex-basis: auto;
    }
  }

  [part='limit'] {
    margin: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }

  @media (forced-colors: active) {
    [part='sources']:where([inert]),
    [part='sources']:where([inert]) [part='sources-summary'] {
      color: GrayText;
      border-color: GrayText;
    }

    [part='sources']:where(:not([inert])) [part='sources-summary']:hover:not(:focus-visible) {
      color: Highlight;
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }

    [part='sources']:where(:not([inert])) [part='sources-summary']:active:not(:focus-visible) {
      color: Highlight;
      outline: var(--lr-border-width-medium) double Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
