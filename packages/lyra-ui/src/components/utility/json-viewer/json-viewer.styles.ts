import { iconActionStyles } from '../../../internal/icon-action.styles.js';
import { activeFill, focusRingOffset, focusRingOutline, hoverFill } from '../../../internal/interactive-control.styles.js';
import { css } from 'lit';
import { mediumContainerQuery } from '../../../internal/container-breakpoints.styles.js';
import { inlineSizeContainer } from '../../../internal/layout-fragments.styles.js';

export const styles = css`
  :host {
    display: block;
    /* Consumer-tunable scroll cap; 'none' grows with the content like every other block-level
       component here until a caller opts into an internal scrollbar via the max-height
       attribute. */
    --_lr-json-viewer-max-height: none;
    /* A property rather than a bare font-family literal so a host page can retheme it -- same
       rationale as --lr-widget-overlay-color in widget.styles.ts; no shared --lr-* monospace token
       exists to resolve through. */
    --_lr-json-viewer-font: var(--lr-font-mono);
    --_lr-json-viewer-active-outline: var(--lr-focus-ring-color);
    --_lr-json-viewer-string-color: var(--lr-color-success);
    --_lr-json-viewer-number-color: var(--lr-color-brand);
    --_lr-json-viewer-boolean-color: var(--lr-color-warning);
    --_lr-json-viewer-null-color: var(--lr-color-text-quiet);
    font-family: var(--lr-json-viewer-font, var(--_lr-json-viewer-font));
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-loose);
    /* The shadow templates are indented for readability. A preserving white-space value
       inherited from an ancestor (a notebook output, a consumer pre-wrap container) would render
       that indentation. A :host declaration only replaces the inherited value; a rule written on
       lr-json-viewer itself still wins, and [part='value'] re-enables pre-wrap for values. */
    white-space: normal;
    /* The key/value layout responds to the viewer's own allocation (a tool-call panel, a phone
       column), not the viewport. Inline-size containment drops the content-based intrinsic size,
       so a shrink-to-fit parent gets the tokenized fallback instead of a zero-width viewer. */
    ${inlineSizeContainer}
  }
  .source-shell { min-inline-size: 0; }
  .source-shell .source-tree { block-size: var(--lr-json-viewer-max-height, var(--lr-size-20rem)); max-block-size: var(--lr-json-viewer-max-height, var(--lr-size-20rem)); }
  .source-shell [part~='source-list'] { block-size: 100%; }
  [part='search-status'] { padding: var(--lr-space-xs); color: var(--lr-color-text-quiet); }
  [part="base"] {
    display: block;
    max-block-size: var(
      --lr-json-viewer-max-height,
      var(--_lr-json-viewer-max-height)
    );
    overflow: auto;
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
  }
  [part="base"].host-height-bounded {
    max-block-size: var(--lr-json-viewer-max-height, 100%);
  }
  [part="base"].host-max-bounded {
    max-block-size: var(--lr-json-viewer-max-height, inherit);
  }
  [part="toolbar"] {
    position: sticky;
    inset-block-start: 0;
    z-index: var(--lr-layer-content);
    display: flex;
    justify-content: flex-end;
    padding: var(--lr-space-xs) var(--lr-space-s);
    border-block-end: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    background: var(--lr-color-surface);
  }
  [part="limit"] {
    margin: 0;
    padding: var(--lr-space-xs) var(--lr-space-s);
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-xs);
    overflow-wrap: anywhere;
  }
  [part="tree"] {
    padding: var(--lr-space-s);
    /* A JSON tree's key, colon, value, brackets and indentation read left-to-right whatever the
       document direction, like code and every JSON view (devtools, VS Code). Without this an
       ancestor dir="rtl" reverses each row to value-colon-key, right-aligns the tree and flips the
       chevrons, so the data reads backwards. RTL text inside a key/value still renders via the bidi
       algorithm; only the scaffolding is pinned. Matches code-block's [part='pre'] lock. */
    direction: ltr;
  }
  .legacy-virtual-list {
    min-inline-size: 0;
    inline-size: 100%;
  }
  .row {
    display: flex;
    flex-wrap: var(--_lr-json-viewer-row-wrap, nowrap);
    align-items: flex-start;
    gap: var(--lr-space-xs);
    row-gap: 0;
    min-inline-size: 0;
    border-radius: var(--lr-radius);
  }
  /* Stacked layout (layout='stacked', or layout='auto' in a container narrower than 30rem). The
     conditions below only switch private properties on the tree; the rules that read them are
     written once. A scalar row's value takes a full line of its own under its key, aligned with
     the key (past the toggle column), while the copy button stays on the key's line. */
  [part='tree'][data-layout='stacked'] {
    --_lr-json-viewer-row-wrap: wrap;
    --_lr-json-viewer-value-basis: 100%;
    --_lr-json-viewer-value-indent: calc(var(--lr-icon-button-size) + var(--lr-space-xs));
    --_lr-json-viewer-value-order: 1;
    --_lr-json-viewer-stacked-value-margin-start: 0;
    line-height: var(--lr-line-height-snug);
  }
  @container ${mediumContainerQuery} {
    [part='tree'][data-layout='auto'] {
      --_lr-json-viewer-row-wrap: wrap;
      --_lr-json-viewer-value-basis: 100%;
      --_lr-json-viewer-value-indent: calc(var(--lr-icon-button-size) + var(--lr-space-xs));
      --_lr-json-viewer-value-order: 1;
      --_lr-json-viewer-stacked-value-margin-start: 0;
      line-height: var(--lr-line-height-snug);
    }
  }
  /* Align the first line of row text with the centre of an icon-button-sized toggle or copy
     control without stretching text highlight/focus boxes or floating keys beside multi-line
     values. Stacked values start on the next flex line and clear the offset. */
  .row.has-control > :where([part='key'], .colon, [part='bracket'], .preview, [part='value']) { /* policy-allow(cross-root-part): row-projection="light" */
    margin-block-start: max(0px, calc((var(--lr-icon-button-size) - 1lh) / 2));
  }
  /* Only a value that follows a key stacks: a keyless root scalar has nothing to sit under. */
  [part='key'] ~ [part='value'] { /* policy-allow(cross-root-part): row-projection="light" */
    flex-basis: var(--_lr-json-viewer-value-basis, auto);
    order: var(--_lr-json-viewer-value-order, 0);
    margin-inline-start: var(--_lr-json-viewer-value-indent, 0);
  }
  .row.has-control > [part='key'] ~ [part='value'] { /* policy-allow(cross-root-part): row-projection="light" */
    margin-block-start: var(
      --_lr-json-viewer-stacked-value-margin-start,
      max(0px, calc((var(--lr-icon-button-size) - 1lh) / 2))
    );
  }
  .row:hover {
    background: var(--lr-json-viewer-row-hover-bg, var(--lr-color-brand-quiet));
  }
  /* Full specificity on both compounds, deliberately: this rule exists only to beat the resting
     '.row [part=copy-button] { opacity: 0 }' further down, which is (0,2,0). A :where() around
     either compound drops the selector to (0,1,0); the resting rule then wins from any source
     position and the button never fades in at all, on hover or on focus. */
  /* no-pressed-state: this only reveals the button; its own press fill comes from the shared icon action recipe below. */
  .row:hover [part="copy-button"], /* policy-allow(cross-root-part): row-projection="light" */
  .row:focus-within [part="copy-button"] { /* policy-allow(cross-root-part): row-projection="light" */
    opacity: 1;
  }
  ${iconActionStyles('[part="toggle"]', { // policy-allow(cross-root-part): row-projection="light"
    color: 'var(--lr-color-text-quiet)',
    hoverBackground: `var(--lr-json-viewer-toggle-hover-bg, ${hoverFill('var(--lr-color-brand-quiet)').cssText})`,
    hoverColor: 'var(--lr-json-viewer-toggle-hover-color, var(--lr-icon-button-color, var(--lr-color-brand)))',
    activeBackground: `var(--lr-json-viewer-toggle-active-bg, ${activeFill('var(--lr-icon-button-hover-bg, var(--lr-json-viewer-toggle-hover-bg, var(--lr-color-brand-quiet)))').cssText})`,
    activeColor: 'var(--lr-json-viewer-toggle-active-color, var(--lr-icon-button-hover-color, var(--lr-json-viewer-toggle-hover-color, var(--lr-icon-button-color, var(--lr-color-brand)))))',
  })}
  [part="toggle"] { /* policy-allow(cross-root-part): row-projection="light" */
    /* Compact glyph, while the interactive box keeps the shared minimum target size even in deeply
       nested rows. */
    inline-size: var(--lr-icon-button-size);
    block-size: var(--lr-icon-button-size);
    flex: 0 0 auto;
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  /* Keep the box rather than display:none so leaf/empty rows stay aligned with sibling rows that
     have a chevron, while negative block margins drop its icon-button-sized floor from leaf row
     height in every layout. The !important beats hostTokens' [hidden] guard locally. */
  [part="toggle"][hidden] { /* policy-allow(cross-root-part): row-projection="light" */
    display: inline-flex !important;
    visibility: hidden;
    margin-block: calc(var(--lr-icon-button-size) / -2);
  }
  [part="toggle"] .chevron { /* policy-allow(cross-root-part): row-projection="light" */
    display: inline-flex;
    transform: rotate(0deg);
    transition: var(--_lr-motion-animation, transform var(--lr-transition-fast));
  }
  [part="toggle"][aria-expanded="true"] .chevron { /* policy-allow(cross-root-part): row-projection="light" */
    transform: rotate(90deg);
  }
  /* No RTL chevron override: [part='tree'] above is pinned direction:ltr, so a collapsed row's
     chevron always points at the LTR-positioned children, to the right, as in an LTR document. */
  /* Stands in for [part='toggle'] on the closing-bracket row, so it matches the toggle's used
     inline-size: min-inline-size wins over the toggle's smaller inline-size, making the real box
     --lr-icon-button-size, not --lr-size-1-25rem. */
  .toggle-space {
    inline-size: var(--lr-icon-button-size);
    flex: 0 0 auto;
  }
  [part="key"] { /* policy-allow(cross-root-part): row-projection="light" */
    flex: 0 1 auto;
    min-inline-size: 0;
    overflow-wrap: anywhere;
    font-weight: var(--lr-font-weight-semibold);
    color: var(--lr-color-text);
  }
  .colon {
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
    margin-inline-end: var(--lr-space-xs);
  }
  [part="bracket"] { /* policy-allow(cross-root-part): row-projection="light" */
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
  }
  /* The --lr-json-viewer-match-bg indirection lets a consumer retheme this search-match highlight
     alone, without repainting every other warning-toned surface reading the shared
     --lr-color-warning-quiet token. */
  [part="key"][data-match], /* policy-allow(cross-root-part): row-projection="light" */
  [part="value"][data-match] { /* policy-allow(cross-root-part): row-projection="light" */
    background: var(--lr-json-viewer-match-bg, var(--lr-color-warning-quiet));
    border-radius: var(--lr-size-0-1875rem);
    box-shadow: 0 0 0 var(--lr-size-0-125rem)
      var(--lr-json-viewer-match-bg, var(--lr-color-warning-quiet));
  }
  [part="value"] { /* policy-allow(cross-root-part): row-projection="light" */
    min-inline-size: 0;
    overflow-wrap: anywhere;
    word-break: break-word;
    white-space: pre-wrap;
  }
  [part="value"][data-type="string"] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(
      --lr-json-viewer-string-color,
      var(--_lr-json-viewer-string-color)
    );
  }
  [part="value"][data-type="number"] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(
      --lr-json-viewer-number-color,
      var(--_lr-json-viewer-number-color)
    );
  }
  [part="value"][data-type="boolean"] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(
      --lr-json-viewer-boolean-color,
      var(--_lr-json-viewer-boolean-color)
    );
  }
  [part="value"][data-type="null"], /* policy-allow(cross-root-part): row-projection="light" */
  [part="value"][data-type="undefined"], /* policy-allow(cross-root-part): row-projection="light" */
  [part="value"][data-type="circular"] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(--lr-json-viewer-null-color, var(--_lr-json-viewer-null-color));
    font-style: italic;
  }
  [part="key"][data-active], /* policy-allow(cross-root-part): row-projection="light" */
  [part="value"][data-active] { /* policy-allow(cross-root-part): row-projection="light" */
    ${focusRingOutline('var( --lr-json-viewer-active-outline, var(--_lr-json-viewer-active-outline) )')}
    ${focusRingOffset}
  }
  .preview {
    flex: 0 0 auto;
    color: var(--lr-color-text-quiet);
    font-style: italic;
    margin-inline: var(--lr-space-xs);
  }
  ${iconActionStyles('[part="copy-button"]', { // policy-allow(cross-root-part): row-projection="light"
    color: 'var(--lr-color-text-quiet)',
    hoverBackground: `var(--lr-json-viewer-copy-hover-bg, ${hoverFill('var(--lr-color-brand-quiet)').cssText})`,
    hoverColor: 'var(--lr-json-viewer-copy-hover-color, var(--lr-icon-button-color, var(--lr-color-brand)))',
    activeBackground: `var(--lr-json-viewer-copy-active-bg, ${activeFill('var(--lr-icon-button-hover-bg, var(--lr-json-viewer-copy-hover-bg, var(--lr-color-brand-quiet)))').cssText})`,
    activeColor: 'var(--lr-json-viewer-copy-active-color, var(--lr-icon-button-hover-color, var(--lr-json-viewer-copy-hover-color, var(--lr-icon-button-color, var(--lr-color-brand)))))',
  })}
  [part="copy-button"] { /* policy-allow(cross-root-part): row-projection="light" */
    flex: 0 0 auto;
    margin-inline-start: auto;
    font-size: var(--lr-font-size-xs);
    line-height: var(--lr-line-height-none);
    padding: var(--lr-size-0-125rem) var(--lr-space-xs);
    transition: var(--_lr-motion-animation, var(--lr-transition-interactive));
  }
  /* Per-node copy buttons stay out of the way until the row is interacted with; the toolbar's own
     top-level copy button has no ancestor .row, so this rule never matches it. */
  .row [part="copy-button"] { /* policy-allow(cross-root-part): row-projection="light" */
    opacity: 0;
  }
  .row [part="copy-button"]:focus-visible { /* policy-allow(cross-root-part): row-projection="light" */
    opacity: 1;
  }
  @media (hover: none), (pointer: coarse) {
    .row [part="copy-button"] { /* policy-allow(cross-root-part): row-projection="light" */
      opacity: 1;
    }
  }
  @media (forced-colors: active) {
    [part="key"][data-match], /* policy-allow(cross-root-part): row-projection="light" */
    [part="value"][data-match] { /* policy-allow(cross-root-part): row-projection="light" */
      outline: var(--lr-border-width-thin) dashed Highlight;
    }
    [part="key"][data-active], /* policy-allow(cross-root-part): row-projection="light" */
    [part="value"][data-active] { /* policy-allow(cross-root-part): row-projection="light" */
      forced-color-adjust: none;
      background-color: Highlight;
      color: HighlightText;
      outline: var(--lr-border-width-medium) solid Highlight;
    }
  }
`;
