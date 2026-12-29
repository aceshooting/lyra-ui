import { iconAction, iconActionHover, iconActionActive } from '../../../internal/icon-action.styles.js';
import { activeFill, focusRing, focusRingInsetOffset, focusRingInwardOffset, focusRingOffsetInsetOffset, iconHitTarget } from '../../../internal/interactive-control.styles.js';
import { proseContentStyles } from '../../../internal/prose-content.styles.js';
import { highlightToneStyles } from '../../../internal/text-highlight.styles.js';
import { css } from 'lit';
import { blockHost } from '../../../internal/layout-fragments.styles.js';
import { iconCentring } from '../../../internal/icon-centring.styles.js';

export const styles = css`
  :host {
    ${blockHost}
    line-height: var(--lr-line-height-loose);
    /* Consumer-tunable scroll cap; 'none' grows with the content like every other block-level
       component here until a caller opts into an internal scrollbar via the max-height
       attribute -- same rationale as lr-json-viewer's/lr-diff-view's identical
       --_lr-json-viewer-max-height/--_lr-diff-view-max-height. */
    --_lr-markdown-max-height: none;
  }
  [part='content'] {
    /* A document-sized reading region, not an icon-sized target: no floor unless a consumer sets one,
       so a one-line reply keeps its own line box. */
    --_lr-markdown-content-min-size: var(--lr-markdown-content-min-size, 0);
    min-block-size: var(--_lr-markdown-content-min-size);
    min-inline-size: var(--_lr-markdown-content-min-size);
    max-inline-size: 100%;
    max-block-size: var(--lr-markdown-max-height, var(--_lr-markdown-max-height));
    overflow-inline: auto;
    /* Scrolls vertically whenever a block-size cap is in effect, whether set via
       --lr-markdown-max-height in CSS or through the max-height attribute. */
    overflow-block: auto;
    overflow-wrap: anywhere;
    font-size: var(--lr-markdown-font-size, inherit);
    line-height: var(--lr-markdown-line-height, inherit);
    color: var(--lr-markdown-color, inherit);
  }
  [part='content'][data-unsanitized] {
    /* Unsanitized content may carry positioned descendants; clip that trusted-content escape hatch
       to this surface rather than let it cover the surrounding app. Plain positioned HTML stays
       clipped here, but a Lyra anchored overlay authored inside the content (like lr-dialog) opens
       in the browser top layer and can paint over the app while it is open. */
    contain: paint;
  }
  [part='streaming-tail'] {
    /* Committing groups moves the remaining text below the viewport. Keep that text in the DOM
       without repeatedly laying out the entire pending suffix on every streaming frame. */
    content-visibility: auto;
    contain-intrinsic-block-size: auto var(--lr-size-24rem);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  /* no-hover-state: these parts are scrollable prose surfaces, not pointer targets. The focus ring
     tells a keyboard user which overflowing region the arrow keys will scroll; a mouse user
     already scrolls by pointing, and tinting a block of rendered Markdown under the pointer would
     read as a selection, not an affordance. */
  [part='content']:focus-visible,
  [part='code-block']:focus-visible,
  [part='math']:focus-visible,
  [part='table-wrapper']:focus-visible {
    ${focusRingInwardOffset}
  }
  [part='code-block']:focus-visible,
  [part='math']:focus-visible,
  [part='table-wrapper']:focus-visible {
    ${focusRingOffsetInsetOffset}
  }
  /* Shared by the streaming, still-loading and failure-fallback states. The template keeps its
     binding flush (markdown-shared.ts renderMarkdownContent), so this state shows exactly content. */
  [part='content'][data-fallback] {
    white-space: pre-wrap;
    font-family: inherit;
  }
  [part='content'] > :first-child {
    margin-block-start: 0;
  }
  [part='content'] > :last-child {
    margin-block-end: 0;
  }
  /* Shared prose typography, fed with this component's tokens. Markup without the renderer's parts
     (raw HTML headings, quotes, links and images, every rule and preformatted block) keeps the
     browser's own styles; paragraphs, lists and inline code are styled by tag. The heading-size
     fallbacks restate the browser's own h1-h4 scale, so an unset token keeps it; h5 and h6 keep the
     browser's sizes. */
  ${proseContentStyles("[part='content']", {
    linkColor: 'var(--lr-markdown-link-color, var(--lr-color-brand))',
    codeFill: 'var(--lr-markdown-code-bg, var(--lr-color-brand-quiet))',
    quoteBorderColor: 'var(--lr-markdown-blockquote-border-color, var(--lr-color-border-subtle))',
    quoteColor: 'var(--lr-markdown-blockquote-color, var(--lr-color-text-quiet))',
    blockGap: 'var(--lr-markdown-block-gap, var(--lr-space-s))',
    paragraphGap: 'var(--lr-markdown-paragraph-gap, var(--lr-markdown-block-gap, var(--lr-space-s)))',
    listGap: 'var(--lr-markdown-list-gap, var(--lr-markdown-block-gap, var(--lr-space-s)))',
    listIndent: 'var(--lr-markdown-list-indent, var(--lr-size-2-5rem))',
    headingMarginBlockStart: 'var(--lr-markdown-heading-margin-block-start, var(--lr-space-l))',
    headingMarginBlockEnd: 'var(--lr-markdown-heading-margin-block-end, var(--lr-markdown-block-gap, var(--lr-space-s)))',
    headingLineHeight: 'var(--lr-line-height-compact)',
    headingFontWeight: 'var(--lr-markdown-heading-font-weight, var(--lr-font-weight-bold))',
    headingLetterSpacing: 'var(--lr-markdown-heading-letter-spacing, inherit)',
    headingColor: 'var(--lr-markdown-heading-color, inherit)',
    headingFontSizes: [
      'var(--lr-markdown-heading-1-font-size, calc(var(--lr-size-1em) * 2))',
      'var(--lr-markdown-heading-2-font-size, var(--lr-size-1-5em))',
      'var(--lr-markdown-heading-3-font-size, calc(var(--lr-size-1em) * 1.17))',
      'var(--lr-markdown-heading-4-font-size, var(--lr-size-1em))',
    ],
    codeFont: 'var(--lr-markdown-font-mono, var(--lr-font-mono))',
    codeFontSize: 'var(--lr-markdown-code-font-size, var(--lr-size-0-875em))',
    codeColor: 'var(--lr-markdown-code-color, var(--lr-markdown-color, var(--lr-color-brand-on-quiet)))',
    codeBorder: 'var(--lr-markdown-inline-code-border, 0)',
    codeRadius: 'var(--lr-markdown-code-radius, calc(var(--lr-radius) * 0.5))',
    codePadding: 'var(--lr-markdown-code-padding, var(--lr-size-0-125rem) var(--lr-size-0-3125rem))',
  }, {
    heading: "[part='heading']", quote: "[part='blockquote']", link: "[part='link']", image: "[part='img']",
    preformatted: false, rule: false, tightListParagraphs: false,
  })}
  [part='content'] :where(blockquote[part='blockquote']) {
    margin-block: var(--lr-markdown-blockquote-margin-block, 0 var(--lr-markdown-block-gap, var(--lr-space-s)));
    margin-inline: var(--lr-markdown-blockquote-margin-inline, 0);
    padding-block: var(--lr-markdown-blockquote-padding-block, 0);
    padding-inline: var(--lr-markdown-blockquote-padding-inline, var(--lr-space-m) 0);
    border-inline-start-width: var(--lr-markdown-blockquote-border-width, var(--lr-border-width-thick));
    border-radius: var(--lr-markdown-blockquote-radius, 0);
    background: var(--lr-markdown-blockquote-bg, transparent);
  }
  ul > [part~='task-item'] {
    list-style: none;
  }
  [part~='task-checkbox'] {
    --_lr-markdown-task-box: var(--lr-markdown-task-checkbox-size, var(--lr-size-0-875em));
    appearance: none;
    display: inline-grid;
    place-content: center;
    inline-size: var(--_lr-markdown-task-box);
    block-size: var(--_lr-markdown-task-box);
    margin-block: 0;
    margin-inline: 0 var(--lr-space-s);
    vertical-align: middle;
    font-size: inherit;
    opacity: 1;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    border: var(--lr-border-width-thin) solid var(--lr-color-border);
    border-radius: var(--lr-radius-xs);
    background: var(--lr-color-surface);
  }
  ul > [part~='task-item'] > [part~='task-checkbox'],
  ul > [part~='task-item'] > p:first-child > [part~='task-checkbox'] {
    margin-inline-start: calc(-1 * (var(--_lr-markdown-task-box) + var(--lr-space-s)));
  }
  [part~='task-checkbox']:where(:checked) {
    background: var(--lr-color-brand);
    border-color: var(--lr-color-brand);
  }
  /* A check mark reads the same in both directions, so its strokes never mirror. */
  [part~='task-checkbox']:where(:checked)::before {
    content: '';
    direction: ltr;
    inline-size: var(--lr-size-0-3em);
    block-size: var(--lr-size-0-5em);
    border: 0 solid var(--lr-color-on-brand);
    border-inline-end-width: var(--lr-border-width-medium);
    border-block-end-width: var(--lr-border-width-medium);
    transform: translateY(-10%) rotate(45deg);
  }
  [part='code-block'] {
    font-family: var(--lr-markdown-font-mono, var(--lr-font-mono));
    line-height: var(--lr-markdown-code-block-line-height, var(--lr-line-height-normal));
    margin-block: 0 var(--lr-markdown-block-gap, var(--lr-space-s));
    padding: var(--lr-markdown-code-block-padding, var(--lr-space-s) var(--lr-space-m));
    border-radius: var(--lr-markdown-code-block-radius, var(--lr-radius));
    border: var(--lr-markdown-code-block-border-width, 0) solid var(--lr-markdown-code-block-border-color, var(--lr-color-border-subtle));
    color: var(--lr-markdown-code-block-color, var(--lr-markdown-color, var(--lr-color-brand-on-quiet)));
    background: var(--lr-markdown-code-block-bg, var(--lr-markdown-code-bg, var(--lr-color-brand-quiet)));
    white-space: pre;
    overflow-wrap: normal;
    /* The block axis is pinned beside the inline one: that avoids a spurious vertical scrollbar
       from sub-pixel content/box mismatches on uncapped horizontally scrolling blocks. */
    overflow-x: var(--lr-markdown-code-block-overflow, auto);
    overflow-y: var(--lr-markdown-code-block-overflow, hidden);
    overflow-inline: var(--lr-markdown-code-block-overflow, auto);
    overflow-block: var(--lr-markdown-code-block-overflow, hidden);
    /* Deliberately the *shared* --lr-code-block-* name, not a --lr-markdown- one: one tab width
       should reach every code surface in the library. A var() fallback rather than a :host
       declaration, so a page- or container-level value can reach it; lr-code-block repeats it for
       its own <pre>, being a sibling rather than an ancestor. Every code surface preserves
       lines and scrolls horizontally, so literal tab stops agree. */
    tab-size: var(--lr-code-block-tab-size, 2);
  }
  [part='content'] :where(pre[part~='code-block']:not([dir]), code:not([dir], pre *)) {
    direction: ltr;
    unicode-bidi: isolate;
    text-align: start;
  }
  [part='content'] :where(pre:not([part~='code-block'], [dir])) {
    unicode-bidi: plaintext;
  }
  [part='content'][data-fallback] :where(.fallback-code, .fallback-inline-code) {
    direction: ltr;
    unicode-bidi: isolate;
  }
  [part='content'][data-fallback] .fallback-code {
    display: block;
    text-align: start;
  }
  [part='content'] pre code,
  [part='code-block'] code {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font-size: var(--lr-markdown-code-block-font-size, var(--lr-font-size-sm));
    line-height: var(--lr-markdown-code-block-line-height, var(--lr-line-height-normal));
  }
  /*
   * Activates shiki's dual-themes dark variant for highlighted fenced blocks, as
   * code-block.styles.ts does for lr-code-block's pre. tokenizeMarkdownHighlight() renders each
   * token's light color inline and stashes the dark one in --shiki-dark/--shiki-dark-bg on the
   * same element; shiki's documented toggle reassigns color/background-color from those variables.
   * !important is required because an inline style attribute outranks an external stylesheet at
   * any specificity. The values are shiki theme data, not this library's design tokens -- the one
   * deliberate exception in this file.
   *
   * Gated on [data-dark-theme='true'], kept live by the shared ThemeWatcher off the resolved
   * --lr-color-text/--lr-color-surface rather than the OS-level prefers-color-scheme query, so a
   * consumer setting --lr-theme-color-* explicitly still gets the dark shiki palette.
   */
  [part='content'][data-dark-theme='true'] [part='code-block'].shiki,
  [part='content'][data-dark-theme='true'] [part='code-block'] span[style*='--shiki-dark'] {
    color: var(--shiki-dark, inherit) !important;
    background-color: var(--shiki-dark-bg, transparent) !important;
  }
  [part='link'] {
    text-decoration: var(--lr-markdown-link-text-decoration, underline);
    text-underline-offset: var(--lr-size-0-125rem);
  }
  /* no-pressed-state: a prose link navigates on activation; the hover colour is its only pointer
     feedback, matching the browser's own link behaviour. */
  [part='link']:hover {
    color: var(--lr-markdown-link-hover-color, var(--lr-markdown-link-color, var(--lr-color-brand)));
  }
  [part='link']:focus-visible {
    ${focusRing}
  }
  [part='table-wrapper'] {
    margin-block: 0 var(--lr-markdown-block-gap, var(--lr-space-s));
    overflow-x: auto;
    overflow-y: hidden;
    overflow-inline: auto;
    overflow-block: hidden;
  }
  [part='table'] {
    border-collapse: collapse;
    margin-block: 0 var(--lr-markdown-block-gap, var(--lr-space-s));
    inline-size: 100%;
  }
  [part='table-wrapper'] > [part='table'] {
    margin-block: 0;
    overflow-wrap: break-word;
    word-break: normal;
  }
  [part='table'] th,
  [part='table'] td {
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    padding: var(--lr-space-xs) var(--lr-space-s);
  }
  [part='table'] th:not([align]),
  [part='table'] td:not([align]) {
    text-align: start;
  }
  [part='table'] th {
    background: var(--lr-markdown-table-header-bg, var(--lr-color-brand-quiet));
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='math'][data-display='block'] {
    display: block;
    margin-block: var(--lr-space-s) var(--lr-space-s);
    white-space: pre;
    overflow-wrap: normal;
    overflow-x: auto;
    overflow-y: hidden;
    overflow-inline: auto;
    /* Paired with overflow-inline: pinning the block axis avoids a spurious vertical scrollbar
       from sub-pixel content/box mismatches on uncapped horizontally scrolling blocks. */
    overflow-block: hidden;
    text-align: center;
  }
  [part='math'][data-display='inline'] {
    display: inline-block;
  }
  ${highlightToneStyles('markdown', { neutralBackground: 'var(--lr-color-surface)' })}

  [part~='code-block-frame']:where([data-lr-code-chrome]) {
    margin-block: 0 var(--lr-markdown-block-gap, var(--lr-space-s));
    border: var(--lr-markdown-code-block-border-width, var(--lr-border-width-thin)) solid var(--lr-markdown-code-block-border-color, var(--lr-color-border-subtle));
    border-radius: var(--lr-markdown-code-block-radius, var(--lr-radius));
    overflow: clip;
  }
  [part~='code-block-frame']:where([data-lr-code-chrome]) > [part='code-block'] {
    margin: 0;
    border: 0;
    border-radius: 0;
  }
  /* A host renderer's output stands in for the hidden code block, at the same distance from its neighbours. */
  [data-lr-fence-output] {
    margin-block: 0 var(--lr-markdown-block-gap, var(--lr-space-s));
  }
  [part~='code-block-frame']:where([data-lr-code-chrome]) > [data-lr-fence-output] {
    margin-block-end: 0;
  }
  [part~='code-block-header']:where([data-lr-code-chrome]) {
    display: flex;
    align-items: center;
    gap: var(--lr-space-xs);
    min-inline-size: 0;
    padding-inline: var(--lr-space-s) var(--lr-space-2xs);
    background: var(--lr-markdown-code-header-bg, var(--lr-color-surface));
    color: var(--lr-markdown-code-header-color, var(--lr-color-text-quiet));
    border-block-end: var(--lr-border-width-thin) solid var(--lr-markdown-code-header-border-color, var(--lr-markdown-code-block-border-color, var(--lr-color-border-subtle)));
    font: var(--lr-font-size-xs)/var(--lr-line-height-normal) var(--lr-font);
    user-select: none;
  }
  [part~='code-block-language']:where([data-lr-code-chrome]) {
    flex: 0 1 auto;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    direction: ltr;
    unicode-bidi: isolate;
  }
  [part~='code-block-language']:where([data-lr-code-chrome])::before {
    content: attr(data-language);
  }
  [part~='code-block-copy']:where([data-lr-code-chrome]) {
    margin-inline-start: auto;
    ${iconHitTarget}
    ${iconAction}
    flex-shrink: 0;
    --_lr-icon-button-background-default: var(--lr-markdown-code-copy-bg, transparent);
    --_lr-icon-button-background-hover-default: var(--lr-markdown-code-copy-hover-bg, var(--lr-color-brand-quiet));
    --_lr-icon-button-color-hover-default: var(--lr-markdown-code-copy-hover-color, var(--lr-icon-button-color, var(--lr-color-brand)));
    --_lr-icon-button-color-active-default: var(
      --lr-markdown-code-copy-active-color,
      var(--lr-icon-button-hover-color, var(--lr-markdown-code-copy-hover-color, var(--lr-icon-button-color, var(--lr-color-brand))))
    );
    --_lr-icon-button-background-active-default: var(
      --lr-markdown-code-copy-active-bg,
      ${activeFill('var(--lr-icon-button-hover-bg, var(--lr-markdown-code-copy-hover-bg, var(--lr-color-brand-quiet)))')}
    );
    ${iconCentring}
  }
  [part~='code-block-copy']:where([data-lr-code-chrome]) svg {
    inline-size: var(--lr-size-1em);
    block-size: var(--lr-size-1em);
  }
  [part~='code-block-copy']:where([data-lr-code-chrome]:hover) {
    ${iconActionHover}
  }
  [part~='code-block-copy']:where([data-lr-code-chrome]:active) {
    ${iconActionActive}
  }
  [part~='code-block-copy']:where([data-lr-code-chrome]):focus-visible {
    ${focusRingInsetOffset}
  }
  [part~='code-block-copy-success']:where([data-lr-code-chrome]) {
    color: var(--lr-markdown-code-copy-success-color, var(--lr-color-success));
  }
  [part~='code-block-copy-error']:where([data-lr-code-chrome]) {
    color: var(--lr-markdown-code-copy-error-color, var(--lr-color-danger));
  }
  @media (forced-colors: active) {
    [part~='code-block-copy']:where([data-lr-code-chrome]) {
      border: var(--lr-border-width-thin) solid ButtonText;
    }
    [part~='code-block-copy']:where([data-lr-code-chrome]:hover, [data-lr-code-chrome]:active) {
      color: HighlightText;
    }
  }
`;
