import { iconCentring } from '../../../internal/icon-centring.styles.js';
import { activeFill, focusRingOffset, focusRingShorthand, iconHitTarget, interactiveTransition } from '../../../internal/interactive-control.styles.js';
import { forcedColorsInteractiveOutline } from '../../../internal/forced-colors.styles.js';
import { css } from 'lit';

export const styles = css`
  .source-shell { min-inline-size: 0; }
  .source-shell .source-tree {
    --_lr-xml-viewer-source-max-h: var(--lr-xml-viewer-max-height, var(--lr-size-20rem));
    block-size: var(--_lr-xml-viewer-source-max-h);
    max-block-size: var(--_lr-xml-viewer-source-max-h);
  }
  /* The provider tree takes the same frame and type as the legacy base. */
  .source-shell .source-tree {
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-sm);
  }
  .source-shell [part~='source-list'] { block-size: 100%; }

  :host {
    display: block;
    min-inline-size: 0;
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    max-block-size: var(--lr-xml-viewer-max-height, none);
    overflow: auto;
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    font-family: var(--lr-font-mono);
    font-size: var(--lr-font-size-sm);
  }
  [part='base'].host-height-bounded {
    max-block-size: var(--lr-xml-viewer-max-height, 100%);
  }
  [part='base'].host-max-bounded {
    max-block-size: var(--lr-xml-viewer-max-height, inherit);
  }
  [part='toolbar'] {
    display: flex;
    justify-content: flex-end;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    background: var(--lr-color-surface);
  }
  [part='tree'] {
    padding: var(--lr-space-xs);
  }
  .legacy-virtual-list {
    min-inline-size: 0;
    inline-size: 100%;
  }
  [part='limit'],
  [part='search-status'] {
    margin: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    color: var(--lr-color-text-quiet);
  }
  .row {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: var(--lr-space-2xs);
    padding-block: var(--lr-size-0-125rem);
    min-inline-size: 0;
    border-radius: var(--lr-radius);
  }
  /* --lr-xml-viewer-match-color, not the bare --lr-color-warning, so a consumer retints this
     non-active search match without touching every warning-toned surface on the page reading that
     shared token -- as --lr-xml-viewer-active-match-color does below for the active match. */
  /* The element row a node-path anchor resolved to; search outlines below take precedence. */
  [part='node'][data-active], /* policy-allow(cross-root-part): row-projection="light" */
  [part='source-row']:has(.syntax[data-active]) {
    outline: var(--lr-border-width-medium) solid var(--lr-xml-viewer-active-attribute-color, var(--lr-color-brand));
    outline-offset: calc(-1 * var(--lr-border-width-medium));
  }
  [part='node'][data-match], /* policy-allow(cross-root-part): row-projection="light" */
  [part='source-row']:has([data-match]) {
    outline: var(--lr-border-width-thin) dashed var(--lr-xml-viewer-match-color, var(--lr-color-warning));
  }
  [part='node'][data-active-match], /* policy-allow(cross-root-part): row-projection="light" */
  [part='source-row']:has([data-active-match]) {
    outline: var(--lr-border-width-medium) solid var(--lr-xml-viewer-active-match-color, var(--lr-color-warning));
  }
  /* Host-supplied highlights. Each tone resolves into one private carrier so the row tint and the
     action button read from a single base -- the lr-archive-viewer/lr-docx-viewer shape, on the
     same quiet fill tokens, built to sit behind body text at an accessible contrast ratio. Neutral
     takes --lr-color-surface-raised, not --lr-color-surface: tinting a row with the viewer's own
     background would render it unhighlighted. */
  [part='node'][data-highlight], /* policy-allow(cross-root-part): row-projection="light" */
  [part='source-row']:has([data-highlight]) {
    --_lr-xml-viewer-highlight-background: var(
      --lr-xml-viewer-highlight-accent-bg,
      var(--lr-color-brand-quiet)
    );
    background: var(--_lr-xml-viewer-highlight-background);
  }
  [part='node'][data-highlight='success'], /* policy-allow(cross-root-part): row-projection="light" */
  [part='source-row']:has([data-highlight='success']) {
    --_lr-xml-viewer-highlight-background: var(
      --lr-xml-viewer-highlight-success-bg,
      var(--lr-color-success-quiet)
    );
  }
  [part='node'][data-highlight='warning'], /* policy-allow(cross-root-part): row-projection="light" */
  [part='source-row']:has([data-highlight='warning']) {
    --_lr-xml-viewer-highlight-background: var(
      --lr-xml-viewer-highlight-warning-bg,
      var(--lr-color-warning-quiet)
    );
  }
  [part='node'][data-highlight='danger'], /* policy-allow(cross-root-part): row-projection="light" */
  [part='source-row']:has([data-highlight='danger']) {
    --_lr-xml-viewer-highlight-background: var(
      --lr-xml-viewer-highlight-danger-bg,
      var(--lr-color-danger-quiet)
    );
  }
  [part='node'][data-highlight='neutral'], /* policy-allow(cross-root-part): row-projection="light" */
  [part='source-row']:has([data-highlight='neutral']) {
    --_lr-xml-viewer-highlight-background: var(
      --lr-xml-viewer-highlight-neutral-bg,
      var(--lr-color-surface-raised)
    );
  }
  [part='node'][data-active-highlight], /* policy-allow(cross-root-part): row-projection="light" */
  [part='source-row']:has([data-active-highlight]) {
    outline: var(--lr-border-width-medium) solid var(--lr-xml-viewer-highlight-active-outline, var(--lr-color-brand));
    ${focusRingOffset}
  }
  @media (forced-colors: active) {
    [part='node'][data-highlight], /* policy-allow(cross-root-part): row-projection="light" */
    [part='source-row']:has([data-highlight]) {
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='node'][data-active-highlight], /* policy-allow(cross-root-part): row-projection="light" */
    [part='source-row']:has([data-active-highlight]) {
      outline-color: CanvasText;
    }
  }
  [part='highlight-action'] { /* policy-allow(cross-root-part): row-projection="light" */
    ${iconHitTarget}
    margin-inline-start: var(--lr-space-xs);
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    color: var(--lr-color-text);
    cursor: pointer;
    font: inherit;
    font-size: var(--lr-font-size-xs);
    padding: var(--lr-size-0-125rem) var(--lr-space-xs);
    ${interactiveTransition}
  }
  [part='highlight-action']:hover { /* policy-allow(cross-root-part): row-projection="light" */
    background: var(--_lr-xml-viewer-highlight-background);
  }
  [part='highlight-action']:active { /* policy-allow(cross-root-part): row-projection="light" */
    background: ${activeFill('var(--_lr-xml-viewer-highlight-background)')};
  }
  [part='highlight-action']:focus-visible { /* policy-allow(cross-root-part): row-projection="light" */
    ${focusRingShorthand}
  }
  /* The one attribute an attribute-addressing node-path anchor resolved to, so a citation pointing
     at a single attribute value of a multi-attribute element stays identifiable. */
  [part='attribute'][data-active] { /* policy-allow(cross-root-part): row-projection="light" */
    outline: var(--lr-border-width-medium) solid var(--lr-xml-viewer-active-attribute-color, var(--lr-color-brand));
    border-radius: var(--lr-size-0-1875rem);
  }
  [part='tag'] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(--lr-xml-viewer-tag-color, var(--lr-color-brand));
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='attribute-name'] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(--lr-xml-viewer-attribute-name-color, var(--lr-color-chart-1));
  }
  [part='attribute-value'] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(--lr-xml-viewer-attribute-value-color, var(--lr-color-success));
    overflow-wrap: anywhere;
  }
  /* --lr-xml-viewer-match-bg indirection, same rationale as --lr-xml-viewer-match-color above. */
  [part='tag'][data-match], /* policy-allow(cross-root-part): row-projection="light" */
  [part='attribute-value'][data-match] { /* policy-allow(cross-root-part): row-projection="light" */
    background: var(--lr-xml-viewer-match-bg, var(--lr-color-warning-quiet));
    border-radius: var(--lr-size-0-1875rem);
  }
  [part='text'] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(--lr-color-text);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  [part='text'][data-match] { /* policy-allow(cross-root-part): row-projection="light" */
    background: color-mix(in srgb, var(--lr-xml-viewer-match-color, var(--lr-color-warning)) 30%, transparent);
    border-radius: var(--lr-size-0-1875rem);
  }
  [part='comment'], /* policy-allow(cross-root-part): row-projection="light" */
  [part='cdata'], /* policy-allow(cross-root-part): row-projection="light" */
  [part='pi'] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(--lr-color-text-quiet);
    font-style: italic;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
  .syntax {
    direction: ltr;
    unicode-bidi: isolate;
  }
  .preview {
    color: var(--lr-color-text-quiet);
    font-style: italic;
    margin-inline: var(--lr-space-xs);
  }
  [part='toggle'], /* policy-allow(cross-root-part): row-projection="light" */
  [part='toggle-placeholder'] { /* policy-allow(cross-root-part): row-projection="light" */
    /* Keep the glyph compact while the interactive box takes the shared minimum target size.
       --lr-icon-button-size is a floor, not a fixed size, so lowering it never squashes the
       chevron. */
    inline-size: var(--lr-size-1-25rem);
    block-size: var(--lr-size-1-25rem);
    ${iconHitTarget}
    flex: 0 0 auto;
    display: inline-flex;
    border: none;
    background: none;
    padding: 0;
    color: var(--lr-color-text-quiet);
    border-radius: var(--lr-radius);
    ${iconCentring}
  }
  [part='toggle'] { cursor: pointer; background: var(--lr-xml-viewer-action-bg, transparent); ${interactiveTransition} } /* policy-allow(cross-root-part): row-projection="light" */
  [part='toggle'] .chevron { /* policy-allow(cross-root-part): row-projection="light" */
    display: inline-flex;
    transform: rotate(0deg);
    transition: var(--_lr-motion-animation, transform var(--lr-transition-fast));
  }
  [part='toggle'][aria-expanded='true'] .chevron { /* policy-allow(cross-root-part): row-projection="light" */
    transform: rotate(90deg);
  }
  :host(:dir(rtl)) [part='toggle'][aria-expanded='false'] .chevron { /* policy-allow(cross-root-part): row-projection="light" */
    transform: rotate(180deg);
  }
  [part='toggle']:hover { /* policy-allow(cross-root-part): row-projection="light" */
    background: var(--lr-xml-viewer-action-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-brand);
  }
  [part='toggle']:active { /* policy-allow(cross-root-part): row-projection="light" */
    background: var(--lr-xml-viewer-action-active-bg, ${activeFill('var(--lr-xml-viewer-action-hover-bg, var(--lr-color-brand-quiet))')});
    color: var(--lr-color-brand);
  }
  [part='toggle']:focus-visible, /* policy-allow(cross-root-part): row-projection="light" */
  [part='copy-button']:focus-visible { /* policy-allow(cross-root-part): row-projection="light" */
    ${focusRingShorthand}
  }
  [part='copy-button'] { /* policy-allow(cross-root-part): row-projection="light" */
    ${iconHitTarget}
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius);
    background: var(--lr-xml-viewer-action-bg, var(--lr-color-surface));
    color: var(--lr-color-text-quiet);
    cursor: pointer;
    font: inherit;
    font-size: var(--lr-font-size-xs);
    padding: var(--lr-size-0-125rem) var(--lr-space-xs);
    ${interactiveTransition}
  }
  [part='copy-button']:hover { /* policy-allow(cross-root-part): row-projection="light" */
    background: var(--lr-xml-viewer-action-hover-bg, var(--lr-color-brand-quiet));
    color: var(--lr-color-brand);
  }
  /* Also the pressed state the row-reveal rule below needs: that rule only fades the button in, so
     the acknowledgement of the click itself lives here. */
  [part='copy-button']:active { /* policy-allow(cross-root-part): row-projection="light" */
    background: var(--lr-xml-viewer-action-active-bg, ${activeFill('var(--lr-xml-viewer-action-hover-bg, var(--lr-color-brand-quiet))')});
    color: var(--lr-color-brand);
  }
  /* policy-allow(cross-root-part): row-projection="light" */
  ${forcedColorsInteractiveOutline("[part='highlight-action'], [part='toggle'], [part='copy-button']")}
  .row [part='copy-button'] { /* policy-allow(cross-root-part): row-projection="light" */
    margin-inline-start: auto;
    opacity: 0;
  }
  /* Full specificity on both compounds, deliberately: this rule exists only to beat the (0,2,0)
     '.row [part=copy-button] { opacity: 0 }' resting rule above. :where() on either compound drops
     it to (0,1,0), so the resting rule wins from any source position and the button never fades
     in. */
  .row:hover [part='copy-button'], /* policy-allow(cross-root-part): row-projection="light" */
  .row:focus-within [part='copy-button'] { /* policy-allow(cross-root-part): row-projection="light" */
    opacity: 1;
  }
  /* No hover capability (touch) or an imprecise pointer: the button stays visible instead of
     depending on a hover/focus gesture the input can't perform, matching lr-json-viewer's
     identical per-row copy-button convention. */
  @media (hover: none), (pointer: coarse) {
    .row [part='copy-button'] { /* policy-allow(cross-root-part): row-projection="light" */
      opacity: 1;
    }
  }
  [part='error'] {
    color: var(--lr-color-danger);
    padding: var(--lr-space-l);
    text-align: center;
  }
  .empty-note {
    margin: 0;
    padding: var(--lr-space-l);
    color: var(--lr-color-text-quiet);
    text-align: center;
  }
  [part='spinner'] {
    padding: var(--lr-space-l);
    text-align: center;
    color: var(--lr-color-text-quiet);
  }
`;
