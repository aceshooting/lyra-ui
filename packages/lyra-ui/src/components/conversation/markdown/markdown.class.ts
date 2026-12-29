import { declaredDefaultConverter } from '../../../internal/converters.js';
import { acquireMappedShikiHighlighter } from '../../../internal/shiki/mapped-language.js';
import { combineShikiLanguageSources } from '../../../internal/shiki-language-sources.js';
import type { LyraClipboardWriteSuccess, LyraClipboardWriteFailure } from '../../../internal/clipboard.js';
import type { PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import type { LyraAnchorTargetEventMap } from '../../../internal/anchor-target.js';
import {
  getMarkdownDepsIfLoaded,
  type LyraMarkedParser,
} from './markdown-loader.js';
import {
  loadShikiHighlighter,
  loadShikiLanguage,
} from '../../../internal/shiki/full.js';
import {
  normalizeShikiLanguage,
  type ShikiHighlighter,
  type ShikiLanguageInput,
  type ShikiLanguageLoader,
  type ShikiLanguageSource,
} from '../../../internal/shiki/core.js';
import {
  createMarkdownKatexState,
  tokenizeMarkdownHighlight,
  type PendingHighlight,
  type MarkdownHeadingItem as SharedMarkdownHeadingItem,
} from './markdown-shared.js';
import {
  createMarkdownVariantContext,
  MarkdownRuntimeBase,
  type MarkdownStreamingRenderMode,
  type MarkdownHighlightAttempt,
  type MarkdownVariantContext,
} from './markdown-base.class.js';
import { styles } from './markdown.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_codeRegion, LYRA_DEFAULT_codeRegionIndexed, LYRA_DEFAULT_codeRegionWithLanguage, LYRA_DEFAULT_codeRegionWithLanguageIndexed, LYRA_DEFAULT_copyCode, LYRA_DEFAULT_copyCodeIndexed } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_copiedToClipboard, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_markdownTableRegion } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


/** Re-exported so `lr-markdown.ts`'s `export *` keeps exposing this from the same public path as
 *  before this type moved into the pair's shared module -- see `markdown-shared.ts`'s class doc. */
export type MarkdownHeadingItem = SharedMarkdownHeadingItem;
/** Peer-neutral public alias matching the upstream static `getMarked()` signature without
 *  importing the optional `marked` peer into the runtime graph. */
export type Marked = LyraMarkedParser;
export type { LyraMarkedParser, MarkedExtension, MarkedParserContext, MarkedRenderer } from './markdown-loader.js';
export type { MarkdownStreamingRenderMode };
export type { MarkdownStreamingRender } from './markdown-shared.js';
export type {
  MarkdownFence, MarkdownFenceContent, MarkdownFenceRenderer, MarkdownFenceRenderers, MarkdownMathFilter,
} from '../../../internal/markdown-render-types.js';

/** This variant's own `katex` resolution state -- see `createMarkdownKatexState()` for why
 *  `<lr-markdown-core>` deliberately owns a separate one rather than sharing this instance. */
const katexState = createMarkdownKatexState();

export interface LyraMarkdownEventMap extends LyraAnchorTargetEventMap {
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-content-settled': CustomEvent<null>;
  'lr-copy': CustomEvent<LyraClipboardWriteSuccess>;
  'lr-copy-error': CustomEvent<LyraClipboardWriteFailure>;
}

/**
 * `<lr-markdown>` — sanitized Markdown-to-HTML rendering (GFM tables,
 * fenced code blocks, links, blockquotes) built on the optional peer
 * dependencies `marked` (parsing) and `dompurify` (sanitizing), both
 * lazy-loaded via `markdown-loader.ts` on first connect.
 *
 * Rendering never ships unsanitized or broken markup silently:
 * - If `marked` fails to load, or throws while parsing malformed input, the
 *   component falls back to plain text (`white-space: pre-wrap`, no HTML
 *   parsing at all) and fires `lr-render-error`.
 * - If `htmlMode` is `sanitize` (the default) and `dompurify` fails to load, the
 *   component *also* falls back to plain text + `lr-render-error` — it
 *   never renders marked's raw HTML output when sanitization was requested
 *   (or defaulted to) but is unavailable, even though `marked` itself loaded
 *   fine.
 * - If `htmlMode` is explicitly `trusted`, marked's raw output renders as-is
 *   regardless of whether `dompurify` is installed — the consumer opted out
 *   of sanitization, so `dompurify`'s absence is irrelevant to that path.
 *
 * That same plain-text fallback rendering (`data-fallback` on the `content`
 * part) is also, unconditionally and by default, a brief *transient* state on
 * every connect, not just a failure path: `connectedCallback()`'s dynamic
 * `import()` of `marked`/`dompurify` (see `markdown-loader.ts`) is
 * asynchronous, so the very first paint of any `<lr-markdown>` on a page
 * shows plain text for at least one microtask — even when both peers are
 * already installed and load without error — until that import resolves and
 * a second render replaces it with the real Markdown output. Call `preloadMarkdown()` before
 * mounting the first instance to avoid that window; later instances always adopt its settled
 * shared dependency cache synchronously.
 * Disconnecting and reconnecting while the shared load is pending invalidates the earlier
 * connection's settlement callback, so the current connection parses only once.
 *
 * `heading`/`code`/`blockquote`/`table`/`link`/`image` tokens are rendered
 * through a `marked` renderer override that injects `part="..."` attributes
 * directly into the produced HTML — a single pass, not a second DOM walk
 * after insertion.
 *
 * GFM tables wrap cell text only between words. A table that cannot fit scrolls inline inside its
 * `table-wrapper`, a single keyboard tab stop that the arrow keys scroll. GFM column alignment is
 * applied. Raw HTML tables and tables from a custom `table` renderer are not wrapped.
 *
 * Direction: inside a right-to-left document, fenced, indented and inline code (`::part(code-block)`,
 * `::part(inline-code)` and any other `code` outside a `pre` that carries no `dir`) is laid out
 * left-to-right as an isolate starting at the inline start, and the plain-text view shown while
 * streaming, loading or after a failure isolates recognizable fenced runs and same-line code spans
 * the same way. Surrounding prose, block margins and headers still follow the page direction. An
 * authored `pre` without `part="code-block"` or `dir` takes each line's direction from its first
 * strong character, and an explicit `dir` on authored code always wins. An outer
 * `::part(code-block)`/`::part(inline-code)` rule can restore right-to-left code; it cannot reach
 * the plain-text view, whose code runs carry no part. Recognition in that view is a
 * heuristic: indented (four-space) code blocks, fences inside blockquotes or on a list-marker line,
 * and code spans crossing a line break are not isolated until the final parse. Bidi formatting
 * characters inside code are rendered as authored, not neutralized.
 *
 * Fenced code blocks are syntax-highlighted via the same optional `shiki` peer `<lr-code-block>`
 * uses (on unless `without-syntax-highlighting` — a pure upgrade gated by whether `shiki` is installed at
 * all, not a separate opt-in). `languages` supplies explicit grammars while the full loader
 * remains the fallback. The very first render of any content is always plain; highlighting arrives as an asynchronous upgrade one render later,
 * once shiki resolves. Plain streaming defers highlighting until completion; progressive streaming highlights settled blocks.
 * The default `streaming-render="progressive"` parses and sanitizes Markdown as it arrives. Blocks
 * that are finished keep their nodes across appended chunks, and the unfinished end shows as the
 * Markdown it is becoming: open emphasis is closed, a half-written link shows its words. Only the
 * end that cannot be parsed yet shows as text. `streaming-render="plain"` shows the source as text
 * until streaming ends.
 *
 * Highlighted blocks follow the page's resolved theme. Shiki emits both palettes at once, so
 * `[part="content"]` carries `data-dark-theme="true"` whenever the component's own resolved
 * `--lr-color-text` is lighter than its `--lr-color-surface`, and the stylesheet then paints each
 * token from `--shiki-dark`/`--shiki-dark-bg` instead of the light inline color. It keys off the
 * resolved tokens rather than `prefers-color-scheme`, so a consumer theming with
 * `--lr-theme-color-*` independently of the OS setting gets the dark palette too -- the same
 * mechanism `<lr-code-block>` uses for its own `[part="body"]`.
 *
 * When `heading-anchors` is set, every rendered heading's slug (computed via the shared
 * GitHub-slugger-style `Slugger`) is stamped as its `id`; `getHeadingTree()` computes that same
 * outline on every parse regardless of `heading-anchors`, so a host can build a table of contents
 * even while ids aren't in the DOM yet. `scrollToAnchor()` (from the adopted `DocumentAnchorTarget`
 * mixin) resolves `fragment` anchors against that outline and `text-quote` anchors via
 * `internal/text-quote.ts`'s shared scope/resolve helpers; `highlights` re-resolve by quote after
 * every render (never by node identity), so a highlight painted before a `streaming` update
 * finishes still finds its quote once the matching text arrives. Highlight painting uses
 * `internal/text-highlights.ts`'s `acquireHighlightHandle()` -- the CSS Custom Highlight API where
 * the browser supports it (no DOM mutation at all), a `<mark>`-wrap fallback otherwise. Quote
 * resolution indexes at most 1,000,000 code units/20,000 text nodes per content generation, bounds
 * each quote/context field to 4,096 code units and each pass to 4,000,000 scanned code units, and
 * paints at most 100 host highlights from a 1,000-entry candidate window while preserving the
 * active entry from the bounded host snapshot.
 *
 * `math` renders `$...$`/`$$...$$` TeX as MathML via the optional `katex` peer's
 * `renderToString(tex, { output: 'mathml' })` -- MathML Core renders natively and accessibly in
 * evergreen browsers with no extra stylesheet or webfont needing to cross the shadow boundary. A
 * missing `katex` peer renders the literal, unparsed TeX source (delimiters included) and fires one
 * `lr-render-error`.
 *
 * Migrating a `<wa-markdown><script type="text/markdown">...</script></wa-markdown>` usage: before
 * the first render, a direct `<script type="text/markdown">` child's text is read once and adopted as
 * `content` (leading/trailing whitespace trimmed) -- but only while `content` has never been
 * authored (no `content` attribute/property set, including an explicitly empty one). Setting
 * `content` -- then or later -- always wins; the script child is not re-read after that render, so
 * mutating its text in place has no effect. Prefer the reactive `content` property directly for
 * anything that updates after first connect.
 *
 * @customElement lr-markdown
 * @event lr-link-activate - Fired (and the click prevented) when a rendered
 *   link's `href` starts with `internal-link-prefix`. `detail: { href: string }`.
 *   Ordinary external links navigate normally
 *   (in `link-target`) and never fire this event.
 * @event lr-render-error - Fired whenever rendering falls back to plain
 *   text, `math` is set but the `katex` peer isn't installed, or a fence renderer throws or rejects
 *   (only that fence then shows its code block). `detail: { error: unknown }`.
 * @event lr-highlight-activate - A painted `text-quote` highlight was clicked.
 *   `detail: { highlightId }`.
 * @event lr-text-select - Fired on selection end inside the rendered content. `detail: { text,
 *   anchor, rects }`; `anchor` is a `text-quote` `LyraAnchor` scoped to the rendered content, or
 *   `null` if the selection couldn't be anchored.
 * @event lr-anchor-result - Fired after an `anchor` property assignment or a `scrollToAnchor()`
 *   call is applied. `detail: { found }`.
 * @event lr-content-settled - Fired whenever newly-rendered content actually reaches
 *   `[part="content"]` -- including a transient plain-text fallback frame and a later async
 *   syntax-highlight upgrade, not only a final parsed render. `detail: null`. Composed and
 *   bubbling, so a host composing this element inside a free-form container (e.g.
 *   `<lr-thinking-panel>`'s default slot) can listen for it to drive auto-scroll; see that
 *   component's own docs.
 * @csspart content - The wrapper around the rendered (or plain-text
 *   fallback) output; respects `max-height`. A non-empty document is always a tab stop
 *   (`role="document"`, `tabindex="0"`), deliberately not gated on overflow: it is the reading
 *   target that anchor links, find-in-content and screen-reader browse mode land on, and a
 *   streaming reply would otherwise gain and lose its stop as tokens arrive.
 * @csspart heading - Every rendered `<h1>`–`<h6>` (shifted by
 *   `heading-offset`).
 * @csspart paragraph - Every rendered `<p>`.
 * @csspart list - Every rendered `<ul>`/`<ol>`.
 * @csspart code-block - Every rendered fenced/indented `<pre>`. Each is a tab stop whether or
 *   not it overflows, like `table-wrapper`: both come from sanitized HTML re-rendered on every
 *   streamed chunk, where a per-block overflow measurement would re-run layout per token and
 *   move the reader's tab order under them.
 * @csspart code-block-header - Opt-in language and copy row above a built-in code block.
 * @csspart code-block-language - The source language label in the optional code-block header.
 * @csspart code-block-copy - The native source-copy button in the optional code-block header.
 * @csspart inline-code - Every rendered inline `<code>` span (backtick spans, not fenced blocks).
 * @csspart link - Every rendered `<a>`.
 * @csspart table - Every rendered `<table>`, inside `table-wrapper`.
 * @csspart blockquote - Every rendered `<blockquote>`.
 * @csspart img - Every rendered `<img>`.
 * @csspart math - A rendered inline or block math span (`data-display="inline"|"block"`).
 * @cssprop [--lr-markdown-content-min-size=0] - Minimum content size on both axes. Unset, short content keeps its own line box.
 * @cssprop [--lr-markdown-code-copy-bg=transparent] - Fenced copy control background at rest.
 * @cssprop [--lr-markdown-code-copy-hover-bg=var(--lr-color-brand-quiet)] - Fenced copy control hover background.
 * @cssprop --lr-markdown-code-copy-active-bg - Fenced copy control pressed background.
 * @cssprop [--lr-markdown-code-copy-hover-color=var(--lr-icon-button-color, var(--lr-color-brand))] - Fenced copy control glyph
 *   color while hovered.
 * @cssprop [--lr-markdown-code-copy-active-color=var(--lr-markdown-code-copy-hover-color)] - Fenced
 *   copy control glyph color while pressed.
 * @cssprop [--lr-markdown-code-copy-success-color=var(--lr-color-success)] - Fenced copy control color
 *   after a successful copy.
 * @cssprop [--lr-markdown-code-copy-error-color=var(--lr-color-danger)] - Fenced copy control color
 *   after a failed copy.
 * @cssprop [--lr-markdown-max-height=none] - Cap on `[part="content"]`'s block size, past which
 *   the document scrolls internally. The `maxHeight` property sets this token inline on
 *   `[part="content"]`.
 * @cssprop [--lr-markdown-font-mono=var(--lr-font-mono)] - Monospace family for rendered `<code>`
 *   inside `content`.
 * @cssprop [--lr-markdown-code-bg=var(--lr-color-brand-quiet)] - Background shared by every
 *   inline `code` span and the fenced `code-block` surface.
 * @cssprop [--lr-markdown-code-padding=var(--lr-size-0-125rem) var(--lr-size-0-3125rem)] - Padding
 *   of an inline `code` span.
 * @cssprop [--lr-markdown-code-radius=calc(var(--lr-radius) * 0.5)] - Border radius of an inline
 *   `code` span.
 * @cssprop [--lr-markdown-inline-code-border=0] - Border shorthand of an inline `code` span.
 * @cssprop [--lr-markdown-code-font-size=var(--lr-size-0-875em)] - Font size of an inline `code` span.
 * @cssprop [--lr-markdown-code-block-bg=var(--lr-markdown-code-bg, var(--lr-color-brand-quiet))] - Plain fenced code background.
 * @cssprop [--lr-markdown-code-block-color=var(--lr-markdown-color, var(--lr-color-brand-on-quiet))] - Text color of a plain fenced `code-block`.
 * @cssprop [--lr-markdown-code-block-padding=var(--lr-space-s) var(--lr-space-m)] - Padding of the
 *   fenced `code-block` surface.
 * @cssprop [--lr-markdown-code-block-radius=var(--lr-radius)] - Border radius of the fenced
 *   `code-block` surface.
 * @cssprop --lr-markdown-code-block-overflow - `overflow` keyword of a fenced `code-block`, for both axes.
 *   Unset, a long line scrolls inline and the block axis is hidden.
 * @cssprop [--lr-markdown-code-block-font-size=var(--lr-font-size-sm)] - Font size of the code
 *   inside a fenced `code-block`.
 * @cssprop [--lr-markdown-code-block-line-height=var(--lr-line-height-normal)] - Line height of a
 *   fenced `code-block` and the code inside it.
 * @cssprop [--lr-markdown-table-header-bg=var(--lr-color-brand-quiet)] - Background of every
 *   rendered `[part="table"]` header cell (`<th>`).
 * @cssprop [--lr-markdown-block-gap=var(--lr-space-s)] - Space after every rendered block
 *   (paragraph, list, heading, blockquote, code block, table).
 * @cssprop [--lr-markdown-paragraph-gap=var(--lr-markdown-block-gap)] - Space after each paragraph.
 * @cssprop [--lr-markdown-list-gap=var(--lr-markdown-block-gap)] - Space after each list.
 * @cssprop [--lr-markdown-font-size=inherit] - Font size of the rendered content; headings and code
 *   scale from it.
 * @cssprop [--lr-markdown-line-height=var(--lr-line-height-loose)] - Line height of the rendered body text.
 * @cssprop [--lr-markdown-color=inherit] - Text color of the rendered content.
 * @cssprop [--lr-markdown-heading-margin-block-start=var(--lr-space-l)] - Space before every heading;
 *   a leading heading keeps no space before it.
 * @cssprop [--lr-markdown-heading-margin-block-end=var(--lr-markdown-block-gap)] - Space after every heading;
 *   a heading that ends the content keeps no space after it.
 * @cssprop [--lr-markdown-heading-1-font-size=calc(var(--lr-size-1em) * 2)] - `<h1>` font size.
 * @cssprop [--lr-markdown-heading-2-font-size=var(--lr-size-1-5em)] - `<h2>` font size.
 * @cssprop [--lr-markdown-heading-3-font-size=calc(var(--lr-size-1em) * 1.17)] - `<h3>` font size.
 * @cssprop [--lr-markdown-heading-4-font-size=var(--lr-size-1em)] - `<h4>` font size.
 * @cssprop [--lr-markdown-heading-font-weight=var(--lr-font-weight-bold)] - Weight of every heading.
 * @cssprop [--lr-markdown-heading-color=inherit] - Text colour of every heading; unset, headings
 *   take the content colour (`--lr-markdown-color`).
 * @cssprop [--lr-markdown-heading-letter-spacing=inherit] - Letter spacing of every heading.
 * @cssprop [--lr-markdown-code-color=var(--lr-markdown-color, var(--lr-color-brand-on-quiet))] - Text colour of an inline `code` span; code inside a
 *   fenced block is unaffected.
 * @cssprop [--lr-markdown-code-block-border-color=var(--lr-color-border-subtle)] - Border colour of
 *   a fenced code block (the framed block with a header, or the plain block once a width is set).
 * @cssprop [--lr-markdown-code-block-border-width=0 (plain block) | var(--lr-border-width-thin) (framed block)] - Border width of a fenced code block.
 * @cssprop [--lr-markdown-link-color=var(--lr-color-brand)] - Rendered link colour.
 * @cssprop [--lr-markdown-link-hover-color=var(--lr-markdown-link-color)] - Rendered link colour on hover.
 * @cssprop [--lr-markdown-link-text-decoration=underline] - Text decoration of rendered links.
 * @cssprop [--lr-markdown-blockquote-border-color=var(--lr-color-border-subtle)] - Blockquote rule colour.
 * @cssprop [--lr-markdown-blockquote-border-width=var(--lr-border-width-thick)] - Blockquote inline-start rule width.
 * @cssprop [--lr-markdown-blockquote-bg=transparent] - Blockquote background fill.
 * @cssprop [--lr-markdown-blockquote-padding-block=0] - Blockquote block-axis padding.
 * @cssprop [--lr-markdown-blockquote-padding-inline=var(--lr-space-m) 0] - Blockquote inline-axis padding.
 * @cssprop [--lr-markdown-blockquote-margin-block=0 var(--lr-markdown-block-gap)] - Blockquote block-axis margin;
 *   a quote that starts or ends the content keeps no space on that side.
 * @cssprop [--lr-markdown-blockquote-margin-inline=0] - Blockquote inline-axis margin.
 * @cssprop [--lr-markdown-blockquote-radius=0] - Blockquote corner radius.
 * @cssprop [--lr-markdown-blockquote-color=var(--lr-color-text-quiet)] - Blockquote text colour.
 * @cssprop [--lr-markdown-list-indent=var(--lr-size-2-5rem)] - Inline-start indent of every list.
 * @cssprop [--lr-markdown-highlight-accent-bg=var(--lr-color-brand-quiet)] - Accent highlight fill.
 * @cssprop [--lr-markdown-highlight-success-bg=var(--lr-color-success-quiet)] - Success highlight fill.
 * @cssprop [--lr-markdown-highlight-warning-bg=var(--lr-color-warning-quiet)] - Warning highlight fill.
 * @cssprop [--lr-markdown-highlight-danger-bg=var(--lr-color-danger-quiet)] - Danger highlight fill.
 * @cssprop [--lr-markdown-highlight-neutral-bg=var(--lr-color-surface)] - Neutral highlight fill.
 * @cssprop [--lr-markdown-highlight-active-bg=var(--lr-color-brand-quiet)] - Active highlight fill.
 * @cssprop [--lr-markdown-highlight-active-outline-color=var(--lr-color-brand)] - Active
 *   highlight outline.
 * @cssprop [--lr-code-block-tab-size=2] - Tab width for a rendered fenced/indented `code-block`.
 *   Deliberately the same token (and default) `lr-code-block` and `lr-code-editor` use, so a
 *   consumer sets one tab width for every code surface — it is declared here rather than
 *   inherited because `lr-code-block` is a sibling element, not an ancestor. All code blocks preserve lines (`white-space: pre`) and scroll horizontally when needed.
 * @csspart task-list - A list consisting entirely of read-only task items.
 * @csspart task-item - A read-only task list item.
 * @csspart task-item-checked - Additional state token on a completed task item.
 * @csspart task-checkbox - The disabled checkbox of a task list item.
 * @csspart table-wrapper - The keyboard-focusable inline scroller around every rendered `<table>`
 *   (`role="group"`, named by the localized `markdownTableRegion` string, default "Table";
 *   with several tables each takes `markdownTableRegionIndexed`, "Table {index}"). A
 *   table wider than the component scrolls here instead of splitting words.
 * @cssprop [--lr-markdown-task-checkbox-size=var(--lr-size-0-875em)] - Checkbox size, including its aligned list gutter.
 * @csspart code-block-frame - The named group around a code header and its code block. With
 *   several blocks, the group and its copy button carry the block's ordinal
 *   (`codeRegionIndexed`/`codeRegionWithLanguageIndexed`, `copyCodeIndexed`).
 * @csspart code-block-copy-success - Additional copy-button token during successful confirmation.
 * @csspart code-block-copy-error - Additional copy-button token during failed confirmation.
 * @cssprop [--lr-markdown-code-header-bg=var(--lr-color-surface)] - Code header background.
 * @cssprop [--lr-markdown-code-header-color=var(--lr-color-text-quiet)] - Code header foreground.
 * @cssprop [--lr-markdown-code-header-border-color=var(--lr-markdown-code-block-border-color, var(--lr-color-border-subtle))] - Code header bottom border color.
 * @cssprop --lr-icon-button-bg - Code-block action button background in the resting state.
 * @cssprop --lr-icon-button-active-bg - Code-block action button background while pressed.
 * @cssprop --lr-icon-button-hover-bg - Code-block action button background on hover.
 * @cssprop --lr-icon-button-border - Code-block action button border in the resting state.
 * @cssprop --lr-icon-button-active-border - Code-block action button border while pressed.
 * @cssprop --lr-icon-button-hover-border - Code-block action button border on hover.
 * @cssprop --lr-icon-button-color - Code-block action button foreground in the resting state.
 * @cssprop --lr-icon-button-active-color - Code-block action button foreground while pressed.
 * @cssprop --lr-icon-button-hover-color - Code-block action button foreground on hover.
 * @cssprop --lr-icon-button-radius - Code-block action button corner radius.
 * @event lr-copy - Fired after a code-header clipboard write succeeds, with its immutable outcome.
 * @event lr-copy-error - Fired after a code-header clipboard write fails, with its immutable outcome.
 * @csspart streaming-tail - The unfinished end of a stream while it can only show as text.
 * @status stable
 * @since 4.0.0
 */
export class LyraMarkdown extends MarkdownRuntimeBase {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    codeRegion: LYRA_DEFAULT_codeRegion,
    codeRegionIndexed: LYRA_DEFAULT_codeRegionIndexed,
    codeRegionWithLanguage: LYRA_DEFAULT_codeRegionWithLanguage,
    codeRegionWithLanguageIndexed: LYRA_DEFAULT_codeRegionWithLanguageIndexed,
    copiedToClipboard: LYRA_DEFAULT_copiedToClipboard,
    copyCode: LYRA_DEFAULT_copyCode,
    copyCodeIndexed: LYRA_DEFAULT_copyCodeIndexed,
    copyFailed: LYRA_DEFAULT_copyFailed,
    markdownTableRegion: LYRA_DEFAULT_markdownTableRegion,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, srOnly];

  private static readonly variant = createMarkdownVariantContext(
    'lr-markdown',
    katexState
  );

  /** Returns the shared compatibility parser used as defaults by every `<lr-markdown>` instance.
   * Call `preloadMarkdown()` before first use when the optional parser peer is not warm yet. */
  static getMarked(): Marked {
    const parser = this.variant.sharedParser.get(
      getMarkdownDepsIfLoaded()?.marked
    );
    if (!parser) {
      throw new Error(
        'LyraMarkdown.getMarked() requires the optional `marked` peer; await preloadMarkdown() first.'
      );
    }
    return parser;
  }

  /** Re-renders every connected `<lr-markdown>` instance after shared parser configuration changes. */
  static updateAll(): void {
    for (const instance of this.variant.connectedInstances)
      instance.renderMarkdown();
  }

  /** The Markdown source to render. Removing the attribute clears the document and its tab stop. */
  @property({ converter: declaredDefaultConverter('') })
  override get content(): string { return this.source; }
  override set content(value: string) {
    this.mayAdoptScript = false;
    this.source = value;
  }
  private source = '';
  private mayAdoptScript = true;

  /** Explicit resolved grammars. Languages absent from both this map and `languageLoaders`
   * use the full loader's built-in fallback. Replace the map identity when changing grammars. */
  @property({ attribute: false }) override languages?: Readonly<Record<
    string,
    ShikiLanguageInput
  >>;

  /** Optional lazy grammar loaders, resolved only for a requested fence language. Concrete
   * `languages` entries take priority. Unset preserves concrete grammars and the default loader.
   * Assign a new map object after changing entries. */
  @property({ attribute: false }) languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>> | undefined;

  protected override willUpdate(changed: PropertyValues): void {
    this.seedFirstRenderState(() => {
      if (!this.mayAdoptScript) return;
      const script = this.querySelector(':scope > script[type="text/markdown"]');
      if (script) this.content = script.textContent.trim();
    });
    super.willUpdate(changed);
  }

  // Deliberately not tagged internal -- these implement MarkdownRuntimeBase's own abstract
  // markdownVariant/tokenizePendingHighlight members; stripping either leaves this concrete class's
  // shipped .d.ts looking like it never implemented them, breaking the package's own build (a
  // consumer's declaration check sees `error TS2654: Non-abstract class 'LyraMarkdown' is missing
  // implementations for ... 'markdownVariant', 'tokenizePendingHighlight'`).
  protected override get markdownVariant(): MarkdownVariantContext {
    return LyraMarkdown.variant;
  }

  protected override get highlightLanguageSources(): Readonly<Record<string, ShikiLanguageSource>> | undefined {
    return combineShikiLanguageSources(this.languages, this.languageLoaders);
  }

  protected override warmStreamingLanguage(lang: string): void {
    const normalizedLang = normalizeShikiLanguage(lang);
    const sources = this.highlightLanguageSources;
    const source = sources
      ? (Object.hasOwn(sources, normalizedLang) ? sources[normalizedLang] : undefined)
        ?? (Object.hasOwn(sources, lang) ? sources[lang] : undefined)
      : undefined;
    if (sources && source) {
      void acquireMappedShikiHighlighter(sources, normalizedLang, source, () => this.isConnected).catch(() => {});
      return;
    }
    void loadShikiHighlighter()
      .then((base) => (base && this.isConnected ? loadShikiLanguage(base, lang) : false))
      .catch(() => {});
  }

  protected override async tokenizePendingHighlight(
    pending: PendingHighlight,
    languages: Readonly<Record<string, ShikiLanguageInput>> | undefined,
    isCurrent: () => boolean
  ): Promise<MarkdownHighlightAttempt> {
    const normalizedLang = normalizeShikiLanguage(pending.lang);
    const sources = combineShikiLanguageSources(languages, this.languageLoaders);
    const source = sources
      ? (Object.hasOwn(sources, normalizedLang) ? sources[normalizedLang] : undefined)
        ?? (Object.hasOwn(sources, pending.lang) ? sources[pending.lang] : undefined)
      : undefined;
    let highlighter: ShikiHighlighter | null | undefined;
    if (sources && source) {
      highlighter = await acquireMappedShikiHighlighter(sources, normalizedLang, source, isCurrent);
    } else {
      const base = await loadShikiHighlighter();
      if (!isCurrent()) return undefined;
      if (!base) return null;
      const loaded = await loadShikiLanguage(base, pending.lang);
      if (!isCurrent()) return undefined;
      highlighter = loaded ? base : null;
    }
    if (!isCurrent()) return undefined;
    return highlighter
      ? tokenizeMarkdownHighlight(highlighter, pending)
      : highlighter;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-markdown': LyraMarkdown;
  }
}
