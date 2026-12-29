import { css } from 'lit';
import { activeFill, focusRing, focusRingInset, focusRingOffsetInset, focusRingOutline, hoverFill } from '../../../internal/interactive-control.styles.js';
import { blockHost, noticeText } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  [part='source-status'] { overflow-wrap: anywhere; color: var(--lr-color-text-quiet); }
  [part='source-retry'], [part='source-exact'] {
    min-inline-size: var(--lr-icon-button-size);
    min-block-size: var(--lr-icon-button-size);
    max-inline-size: 100%;
    white-space: normal;
    overflow-wrap: anywhere;
    font: inherit;
    text-align: start;
    color: var(--lr-color-text);
    background: var(--lr-color-surface);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    padding: var(--lr-space-xs) var(--lr-space-s);
    margin-block-start: var(--lr-space-s);
    cursor: pointer;
    transition: var(--lr-transition-interactive);
  }
  [part='source-retry']:hover, [part='source-exact']:where(:not([aria-disabled='true'])):hover {
    background: ${hoverFill('var(--lr-color-surface)')};
  }
  [part='source-retry']:active, [part='source-exact']:where(:not([aria-disabled='true'])):active {
    background: ${activeFill('var(--lr-color-surface)')};
  }
  /* An unavailable or disabled exact item stays focusable for inspection but cannot be activated. */
  [part='source-exact'][aria-disabled='true'] {
    cursor: default;
    color: var(--lr-color-text-quiet);
  }
  [part='source-retry']:focus-visible, [part='source-exact']:focus-visible { ${focusRing} }
  /* Browsers show no title tooltip on keyboard focus, so the exact-item keys are spelled out
     below the button while it has keyboard focus; the text is its description either way. */
  .source-help { display: none; }
  [part='source-exact']:focus-visible + .source-help {
    display: block;
    margin-block-start: var(--lr-space-2xs);
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-sm);
    color: var(--lr-color-text-quiet);
  }
  :host {
    ${blockHost}
  }
  [part='base'] {
    position: relative;
    display: flex;
    align-items: stretch;
    gap: var(--lr-size-1px);
    block-size: var(--lr-sequence-strip-height, var(--lr-size-1-5rem));
  }
  /* At the 200-cell cap a 1px gap per cell would make the gaps alone more than half the 320px
     responsive baseline. Only that decorative spacing collapses; every semantic cell stays
     rendered, colored, named, and keyboard reachable. */
  [part='base'][data-dense] {
    gap: 0;
  }
  [part='cell'] {
    position: relative;
    flex: 1 1 0;
    min-inline-size: 0;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    cursor: pointer;
  }
  [part='cell']:where(:not([aria-disabled='true'])):hover {
    outline: var(--lr-border-width-thin) solid var(--lr-color-text-quiet);
    outline-offset: calc(-1 * var(--lr-border-width-thin));
  }
  [part='cell']:where(:not([aria-disabled='true'])):focus-visible {
    ${focusRingInset}
  }
  /* The pressed ring leaves the data color readable. */
  [part='cell']:where(:not([aria-disabled='true'])):active {
    ${focusRingOutline('var(--lr-color-text)')}
    ${focusRingOffsetInset}
  }
  [part='cell'][aria-disabled='true'] {
    cursor: default;
    opacity: var(--lr-sequence-strip-disabled-opacity, var(--lr-opacity-disabled));
  }
  /* The controlled selection reads as a persistent ring, not a colour change: a cell's background
     is data (its category colour), so tinting it would misreport the category. */
  [part='cell'][data-selected] {
    ${focusRingOutline('var(--lr-sequence-strip-selected-color, var(--lr-color-text))')}
    ${focusRingOffsetInset}
  }
  /* The selection ring above and the :hover/:focus-visible ring further up are both (0,2,0) with
     the same outline, so selection wins on source order -- correctly dropping hover, but it also
     dropped FOCUS, since those two differ only in colour. This (0,3,0) rule restates the colour
     channel alone. :active needs no companion: its declaration is byte-identical to the selection
     ring's. */
  [part='cell'][data-selected]:focus-visible {
    outline-color: var(--lr-sequence-strip-selected-focus-color, var(--lr-focus-ring-color));
  }
  /* Round the strip's outer ends via the first/last cell, not overflow:hidden on [part='base'] --
     that would clip [part='tooltip'], deliberately positioned outside the base's own box. */
  [part='cell']:first-child {
    border-start-start-radius: var(--lr-radius-xs);
    border-end-start-radius: var(--lr-radius-xs);
  }
  [part='cell']:last-of-type {
    border-start-end-radius: var(--lr-radius-xs);
    border-end-end-radius: var(--lr-radius-xs);
  }
  [part='marker'] {
    display: block;
    inline-size: 100%;
    block-size: var(--lr-size-2px);
    background: var(--lr-sequence-strip-marker-color, var(--lr-color-text));
  }
  [part='tooltip'] {
    position: absolute;
    inset-block-end: 100%;
    inset-inline-start: 50%;
    transform: translate(-50%, calc(-1 * var(--lr-size-6px)));
    inline-size: max-content;
    max-inline-size: min(var(--lr-size-20rem), 100%);
    padding: var(--lr-size-2px) var(--lr-size-6px);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    font-size: var(--lr-font-size-xs);
    overflow-wrap: anywhere;
    box-shadow: var(--lr-shadow-m);
    pointer-events: none;
    z-index: var(--lr-layer-content);
  }
  :host(:dir(rtl)) [part='tooltip'] {
    transform: translate(50%, calc(-1 * var(--lr-size-6px)));
  }
  /* Legend rows grow with the consumer's categories and labels grow with translation, so it wraps
     rather than overflowing, and each item keeps min-inline-size: 0 so a long label shrinks inside
     its own row instead of forcing the strip's allocation wider. */
  [part='legend'] {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--lr-space-2xs) var(--lr-space-s);
    margin-block-start: var(--lr-space-xs);
    font-size: var(--lr-font-size-xs);
    color: var(--lr-color-text-quiet);
  }
  [part='empty'],
  [part='bucket-summary'],
  [part='legend-limit'] {
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    font-variant-numeric: tabular-nums;
  }
  [part='legend-limit'] {
    unicode-bidi: isolate;
    direction: ltr;
  }
  [part='bucket-summary'] {
    margin-block-start: var(--lr-space-2xs);
    text-align: end;
  }
  [part='legend-item'] {
    display: inline-flex;
    align-items: center;
    gap: var(--lr-space-2xs);
    min-inline-size: 0;
  }
  [part='legend-swatch'],
  [part='legend-marker-swatch'] {
    flex: none;
    inline-size: var(--lr-sequence-strip-legend-swatch-size, var(--lr-size-0-625rem));
    block-size: var(--lr-sequence-strip-legend-swatch-size, var(--lr-size-0-625rem));
    border-radius: var(--lr-radius-xs);
  }
  /* The marker legend row stands for the marker on any cell, so its chip takes a neutral
     background rather than a category color and reproduces the cell's bottom bar as an inset
     shadow (same thickness, same --lr-sequence-strip-marker-color) -- the chip has no child to
     give the bar its own box. */
  [part='legend-marker-swatch'] {
    background: var(--lr-sequence-strip-legend-marker-bg, var(--lr-color-surface-raised));
    box-shadow: inset 0 calc(-1 * var(--lr-size-2px)) 0 0
      var(--lr-sequence-strip-marker-color, var(--lr-color-text));
  }
  [part='legend-label'] {
    min-inline-size: 0;
    overflow-wrap: anywhere;
  }
  @media (forced-colors: active) {
    [part='cell'] {
      forced-color-adjust: none;
      /* No inline borders: 200 cells would need more than the whole strip for them. */
      border-block: var(--lr-border-width-thin) solid CanvasText;
    }
    [part='cell'][data-selected] {
      outline-color: Highlight;
    }
    [part='cell']:where(:not([aria-disabled='true'])):focus-visible {
      outline-color: Highlight;
    }
    [part='marker'],
    [part='legend-swatch'],
    [part='legend-marker-swatch'] {
      forced-color-adjust: none;
    }
    [part='legend-swatch'],
    [part='legend-marker-swatch'] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
    /* Forced colors drop the hover and press fills of the source buttons; an outline replaces them. */
    :is([part='source-retry'], [part='source-exact']:where(:not([aria-disabled='true']))):hover:not(:focus-visible) {
      outline: var(--lr-border-width-thin) dashed Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    :is([part='source-retry'], [part='source-exact']:where(:not([aria-disabled='true']))):active:not(:focus-visible) {
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='source-exact'][aria-disabled='true'] {
      color: GrayText;
    }
    /* Forced colors drop the shadow that lifts the tooltip off the strip. */
    [part='tooltip'] {
      border: var(--lr-border-width-thin) solid CanvasText;
    }
  }
  [part='limit'] {
    ${noticeText}
  }
`;
