import { outlinedActionStyles } from '../../../internal/icon-action.styles.js';
import {
  activeFill,
  focusRingInsetOffset,
  focusRingOffset,
  focusRingShorthand,
} from '../../../internal/interactive-control.styles.js';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    ${blockHost}
    /* Consumer-tunable scroll cap; 'none' grows with the content like every other block-level
       component here until a caller opts into an internal scrollbar via the max-height
       attribute -- same rationale as lr-json-viewer's identical --_lr-json-viewer-max-height. */
    --_lr-diff-view-max-height: none;
    --_lr-diff-view-font: var(--lr-font-mono);
    --_lr-diff-view-add-background: var(--lr-color-success-quiet);
    --_lr-diff-view-add-color: var(--lr-color-success);
    --_lr-diff-view-remove-background: var(--lr-color-danger-quiet);
    --_lr-diff-view-remove-color: var(--lr-color-danger);
    --_lr-diff-view-fold-background: var(--lr-color-surface-raised);
    --_lr-diff-view-fold-color: var(--lr-color-text-quiet);
  }
  [part="base"] {
    position: relative;
    max-block-size: var(--lr-diff-view-max-height, var(--_lr-diff-view-max-height));
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius);
    background: var(--lr-color-surface);
    overflow: auto;
  }
  [part="base"].host-height-bounded {
    max-block-size: var(--lr-diff-view-max-height, 100%);
  }
  [part="base"].host-max-bounded {
    max-block-size: var(--lr-diff-view-max-height, inherit);
  }
  [part="base"]:focus-visible,
  [part="side"]:focus-visible { /* policy-allow(cross-root-part): row-projection="light" */
    ${focusRingInsetOffset}
  }
  /* Lines of code start at the left in every document, so whatever scrolls them does too: from the
     right, each long line would start outside the view, by its own distance. */
  [part="base"]:has(> pre),
  [part="side"] { /* policy-allow(cross-root-part): row-projection="light" */
    direction: ltr;
  }
  :is([part="base"] > :not(pre), [part="line"][data-type="fold"]) { /* policy-allow(cross-root-part): row-projection="light" */
    direction: var(--_lr-diff-view-direction);
  }
  pre {
    margin: 0;
    padding: var(--lr-space-s);
  }
  [part="limit"] {
    padding: var(--lr-space-m);
    color: var(--lr-color-text-quiet);
    overflow-wrap: anywhere;
  }
  .split-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--lr-space-s);
    align-items: start;
    padding: var(--lr-space-s);
  }
  .split-virtual-shell {
    padding: var(--lr-space-s);
  }
  .split-virtual-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--lr-space-s);
    align-items: start;
  }
  .split-virtual-cell {
    overflow-x: auto;
    overflow-y: hidden;
    min-inline-size: 0;
  }
  .diff-virtual-list {
    min-inline-size: 0;
    inline-size: 100%;
  }
  [part="side"] { /* policy-allow(cross-root-part): row-projection="light" */
    overflow-x: auto;
    overflow-y: hidden;
    min-inline-size: 0;
  }
  [part="line"] { /* policy-allow(cross-root-part): row-projection="light" */
    content-visibility: auto;
    contain-intrinsic-block-size: auto calc(var(--lr-font-size-sm) * var(--lr-line-height-snug));
    /* Here rather than on the ancestor pre element so layout="split" -- whose lines sit inside
       [part='side'], not a pre -- gets the same monospace typography as the default unified pre.
       font-family, font-size and line-height are all inheritable, so the move is visually identical
       for the unified layout: same computed values, set directly instead of inherited. */
    font-family: var(--lr-diff-view-font, var(--_lr-diff-view-font));
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-snug);
    white-space: pre-wrap;
    /* The base/side owns horizontal scrolling while each line owns its change-state background.
       Grow that painted box with an unbroken line, but keep short lines filling the scrollport. */
    inline-size: max-content;
    min-inline-size: 100%;
  }
  /* An empty split placeholder has no text to size it; keep it one line tall so the two
     sides stay row-aligned once content-visibility has painted the partner line. */
  [part="line"][data-type="empty"] { /* policy-allow(cross-root-part): row-projection="light" */
    min-block-size: calc(var(--lr-font-size-sm) * var(--lr-line-height-snug));
  }
  /* Highlighted markup carries each token's light color inline and its dark one in --shiki-dark
     and --shiki-dark-bg; on a dark palette the dark pair wins over the inline light color. */
  [part="base"][data-dark-theme="true"] [part="line"] span[style*='--shiki-dark'] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(--shiki-dark, inherit) !important;
    background-color: var(--shiki-dark-bg, transparent) !important;
  }
  ins,
  del {
    text-decoration: none;
  }
  [part="line"]:not([data-type="fold"]) { /* policy-allow(cross-root-part): row-projection="light" */
    /* Diffed source reads left-to-right whatever the document direction -- same rationale and fix
       shape as code-block.styles.ts's [part='pre']: without this an ancestor dir="rtl"
       bidi-reorders each line and right-aligns the block, making valid code look syntactically
       broken. isolate stops an RTL run inside a string or comment leaking out and reordering the
       code around it. [data-type='fold'] is excluded: it renders a localized message ("N unchanged
       lines"), not code, and must follow the ambient, possibly RTL, direction like ordinary UI
       text. */
    direction: ltr;
    unicode-bidi: isolate;
  }
  [part="line"][data-type="add"] { /* policy-allow(cross-root-part): row-projection="light" */
    background: var(
      --lr-diff-view-add-bg,
      var(--_lr-diff-view-add-background)
    );
    color: var(--lr-diff-view-add-color, var(--_lr-diff-view-add-color));
  }
  [part="line"][data-type="remove"] { /* policy-allow(cross-root-part): row-projection="light" */
    background: var(
      --lr-diff-view-remove-bg,
      var(--_lr-diff-view-remove-background)
    );
    color: var(--lr-diff-view-remove-color, var(--_lr-diff-view-remove-color));
  }
  [part="inline-add"] {
    background: color-mix(in srgb, var(--lr-diff-view-add-color, var(--_lr-diff-view-add-color)) 18%, transparent);
    color: var(--lr-color-text);
    border-radius: var(--lr-size-0-125rem);
  }
  [part="inline-remove"] {
    background: color-mix(in srgb, var(--lr-diff-view-remove-color, var(--_lr-diff-view-remove-color)) 18%, transparent);
    color: var(--lr-color-text);
    border-radius: var(--lr-size-0-125rem);
  }
  [part="line"][data-type="fold"] { /* policy-allow(cross-root-part): row-projection="light" */
    color: var(--lr-diff-view-fold-color, var(--_lr-diff-view-fold-color));
    background: var(
      --lr-diff-view-fold-bg,
      var(--_lr-diff-view-fold-background)
    );
    text-align: center;
  }
  /* --lr-diff-view-match-color, not the bare --lr-color-warning, so a consumer can retint a
     non-active search match without touching every warning-toned surface on the page reading that
     shared token -- as --lr-diff-view-active-match-color does below for the active match. */
  [part="line"][data-match] { /* policy-allow(cross-root-part): row-projection="light" */
    outline: var(--lr-border-width-thin) dashed var(--lr-diff-view-match-color, var(--lr-color-warning));
  }
  [part="line"][data-active-match] { /* policy-allow(cross-root-part): row-projection="light" */
    outline: var(--lr-border-width-medium) solid var(--lr-diff-view-active-match-color, var(--lr-color-warning));
  }
  /* Host-supplied highlights. Placed after the data-type add/remove rules above so an equal-specificity
     background tie resolves in the highlight's favor -- a highlighted added/removed line reads as
     highlighted, not as its change-state color. Each tone resolves into one private carrier so the
     row tint and the action button read from a single base, on the same quiet fill tokens used
     elsewhere in this family. Neutral takes --lr-color-surface-raised, not --lr-color-surface:
     tinting a row with the viewer's own background would render it unhighlighted. */
  [part="line"][data-highlight] { /* policy-allow(cross-root-part): row-projection="light" */
    --_lr-diff-view-highlight-background: var(
      --lr-diff-view-highlight-accent-bg,
      var(--lr-color-brand-quiet)
    );
    background: var(--_lr-diff-view-highlight-background);
  }
  [part="line"][data-highlight="success"] { /* policy-allow(cross-root-part): row-projection="light" */
    --_lr-diff-view-highlight-background: var(
      --lr-diff-view-highlight-success-bg,
      var(--lr-color-success-quiet)
    );
  }
  [part="line"][data-highlight="warning"] { /* policy-allow(cross-root-part): row-projection="light" */
    --_lr-diff-view-highlight-background: var(
      --lr-diff-view-highlight-warning-bg,
      var(--lr-color-warning-quiet)
    );
  }
  [part="line"][data-highlight="danger"] { /* policy-allow(cross-root-part): row-projection="light" */
    --_lr-diff-view-highlight-background: var(
      --lr-diff-view-highlight-danger-bg,
      var(--lr-color-danger-quiet)
    );
  }
  [part="line"][data-highlight="neutral"] { /* policy-allow(cross-root-part): row-projection="light" */
    --_lr-diff-view-highlight-background: var(
      --lr-diff-view-highlight-neutral-bg,
      var(--lr-color-surface-raised)
    );
  }
  [part="line"][data-active-highlight] { /* policy-allow(cross-root-part): row-projection="light" */
    outline: var(--lr-border-width-medium) solid var(--lr-diff-view-highlight-active-outline, var(--lr-color-brand));
    ${focusRingOffset}
  }
  /* policy-allow(cross-root-part): row-projection="light" */
  ${outlinedActionStyles('[part="line-highlight-action"]', {
    padding: 'var(--lr-size-0-125rem) var(--lr-space-xs)',
    radius: 'var(--lr-icon-button-radius, var(--lr-radius))',
    extra: 'border: var(--lr-icon-button-border, var(--lr-border-width-thin) solid var(--lr-color-border)); background: var(--lr-icon-button-bg, var(--lr-color-surface)); color: var(--lr-icon-button-color, var(--lr-color-text)); display: inline-block; margin-inline-start: var(--lr-space-xs); font-size: var(--lr-font-size-xs);',
    hoverBackground: 'var(--lr-diff-view-highlight-action-hover-bg, var(--_lr-diff-view-highlight-background))',
    activeBackground: `var(--lr-diff-view-highlight-action-active-bg, ${activeFill('var(--lr-diff-view-highlight-action-hover-bg, var(--_lr-diff-view-highlight-background))').cssText})`,
    hoverColor: 'var(--lr-diff-view-highlight-action-hover-color, var(--lr-icon-button-color, var(--lr-color-text)))',
    activeColor: 'var(--lr-diff-view-highlight-action-active-color, var(--lr-diff-view-highlight-action-hover-color, var(--lr-icon-button-color, var(--lr-color-text))))',
  })}
  /* Same box as the action above, so both sides of a split row have one height. */
  .line-highlight-space {
    display: inline-flex;
    align-items: center;
    visibility: hidden;
    min-block-size: var(--lr-icon-button-size);
    padding-block: var(--lr-size-0-125rem);
    border: var(--lr-icon-button-border, var(--lr-border-width-thin) solid transparent);
    border-inline-width: 0;
    font-size: var(--lr-font-size-xs);
  }
  .line-highlight-space::before {
    content: ' ';
  }
  [part="line-highlight-action"]:focus-visible { /* policy-allow(cross-root-part): row-projection="light" */
    ${focusRingShorthand}
  }
  ${outlinedActionStyles('[part="copy-button"]', {
    padding: 'var(--lr-size-0-125rem) var(--lr-space-s)',
    radius: 'var(--lr-icon-button-radius, var(--lr-radius))',
    extra: 'border: var(--lr-icon-button-border, var(--lr-border-width-thin) solid var(--lr-color-border)); background: var(--lr-icon-button-bg, var(--lr-color-surface)); color: var(--lr-icon-button-color, var(--lr-color-text)); position: sticky; inset-block-start: var(--lr-space-xs); z-index: var(--lr-layer-content); display: block; margin: var(--lr-space-xs); margin-inline-start: auto; font-size: var(--lr-font-size-xs);',
    hoverBackground: 'var(--lr-diff-view-copy-hover-bg, var(--lr-color-surface))',
    activeBackground: `var(--lr-diff-view-copy-active-bg, ${activeFill('var(--lr-diff-view-copy-hover-bg, var(--lr-color-surface))').cssText})`,
    hoverColor: 'var(--lr-diff-view-copy-hover-color, var(--lr-icon-button-color, var(--lr-color-text)))',
    hoverBorderColor: 'var(--lr-color-brand)',
    activeColor: 'var(--lr-diff-view-copy-active-color, var(--lr-diff-view-copy-hover-color, var(--lr-icon-button-color, var(--lr-color-text))))',
    activeBorderColor: 'var(--lr-color-brand)',
  })}
  @media (forced-colors: active) {
    [part='inline-add'] {
      text-decoration: underline;
    }
    [part='inline-remove'] {
      text-decoration: line-through;
    }
    [part='line'][data-highlight] { /* policy-allow(cross-root-part): row-projection="light" */
      outline: var(--lr-border-width-thin) solid Highlight;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='line'][data-active-highlight] { /* policy-allow(cross-root-part): row-projection="light" */
      outline-color: CanvasText;
    }
    [part='line-highlight-action']:where(:not(:disabled)):hover:not(:focus-visible) { /* policy-allow(cross-root-part): row-projection="light" */
      outline: var(--lr-border-width-thin) solid CanvasText;
      outline-offset: calc(-1 * var(--lr-border-width-thin));
    }
    [part='line-highlight-action']:where(:not(:disabled)):active:not(:focus-visible) { /* policy-allow(cross-root-part): row-projection="light" */
      outline: var(--lr-border-width-medium) double HighlightText;
      outline-offset: calc(-1 * var(--lr-border-width-medium));
    }
  }
`;
