<!-- GENERATED from llms/conversation/lr-markdown.md -->

# `lr-markdown`

- **Import** `import '@aceshooting/lyra-ui/components/lr-markdown.js';` (stable alias, registers tag)
- **Class** `LyraMarkdown`, unregistered from `@aceshooting/lyra-ui/components/conversation/markdown/markdown.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `marked`; `katex`, `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 24 parts, 76 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `code-block`: `--lr-code-block-tab-size`, `--lr-markdown-code-bg`, `--lr-markdown-code-block-color`, `--lr-markdown-code-block-font-size`, `--lr-markdown-code-block-line-height`, `--lr-markdown-code-block-overflow`, `--lr-markdown-code-block-padding`, `--lr-markdown-code-block-radius`; `content`: `--lr-markdown-font-mono`, `--lr-markdown-max-height`; `table`: `--lr-markdown-table-header-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-markdown`

Assign new `languages` or `languageLoaders` maps to update available grammars. The component preserves the identity of a supplied concrete map.
Math rendering caps explicit sizes at 20 em and macro expansion at 1,000. Targeted HTML forms receive the same `rel` protection as links.

Sanitized Markdown-to-HTML rendering (GFM tables, fenced code blocks, links, blockquotes) built on
two optional peer dependencies — `marked` (parsing) and `dompurify` (sanitizing) — both lazy-loaded
independently on first connect and cached per page, so every `<lr-markdown>`
instance on a page shares one load. `heading`/`code`/`blockquote`/`table`/`link`/`image` tokens are
rendered through a `marked` renderer override that injects `part="..."` attributes directly into the
produced HTML in a single pass (no second DOM walk after insertion).

Removing `content` clears the document and its empty-document tab stop, including while streaming.
The property then reads `''`. Later source text renders normally.

If an instance disconnects and reconnects before that shared promise settles, only the current
connection applies the result and reparses; the stale connection callback is generation-guarded.

To warm that shared cache before the first Markdown instance connects, await the stable public
entry point. This keeps the default lazy behavior for apps that do not need it while letting a
route or startup boundary render from an already-settled cache. The helper is exported by both
the full and core granular entries:

```ts
import { preloadMarkdown } from "@aceshooting/lyra-ui/components/lr-markdown.js";

await preloadMarkdown();
```

Fenced code blocks are also syntax-highlighted via the same optional `shiki` peer `<lr-code-block>`
uses, on unless `without-syntax-highlighting` is set. This is a pure upgrade, not a separate opt-in: it's
already transparently gated by whether `shiki` is installed at all, so an app that never installs the
peer sees plain output. The very first render of any content
is always plain text/code; highlighting arrives as an asynchronous
upgrade one render later once shiki resolves and the block's language is tokenized. While
`streaming`, a code block is highlighted once, when its closing fence has arrived. With
`streaming-render="plain"`, no highlighting is attempted until streaming ends.

Highlighted blocks follow the page's resolved theme. Shiki emits both palettes at once, so
`[part="content"]` carries `data-dark-theme="true"` whenever the component's own resolved
`--lr-color-text` is lighter than its `--lr-color-surface`, and the stylesheet then paints each
token from `--shiki-dark`/`--shiki-dark-bg` rather than the light inline color. It keys off the
resolved tokens rather than `prefers-color-scheme`, so an app theming with `--lr-theme-color-*`
independently of the OS setting gets the dark palette too — the same mechanism `<lr-code-block>`
uses for its own `[part="body"]`.

**Properties:**

- `content: string = ''` — the Markdown source to render
- `tabSize: number = 4` (attribute `tab-size`) — tab-stop width used to expand tabs in leading
  indentation before parsing. Values are finite-integer guarded and clamped to `[1, 32]` at use;
  invalid values fall back to `4`. This is separate from `--lr-code-block-tab-size`, which controls
  how tabs already inside rendered code are displayed.
- `marked: LyraMarkedParser | undefined` (readonly, no attribute) — this instance's peer-neutral,
  configurable `marked.Marked` parser. It is `undefined` while the optional peer is still resolving
  or unavailable. Each element owns an isolated parser, so `marked.use(...extensions)` affects only
  that element; call `renderMarkdown()` after configuring it. The peer-neutral type deliberately
  models Lyra's stable `defaults`/`use()`/`parse()` surface; consumers using version-specific Marked
  tokenizers, constructors, or helpers should type that local reference with their installed
  `marked` version.
- `htmlMode: 'sanitize' | 'escape' | 'trusted' = 'sanitize'` (attribute `html-mode`) — controls raw
  authored HTML. `sanitize` passes the complete rendered document through DOMPurify and fails closed
  to plain text if the peer is unavailable; it also removes authored form controls (`form`,
  `button`, `select`, `option`, `optgroup`, `datalist`, `textarea`, keeping their text) and the
  `form`/`formaction`/`formenctype`/`formmethod`/`formnovalidate`/`formtarget` attributes, keeps
  only disabled checkboxes among `<input>` elements (an image input becomes its alt text), so
  untrusted content cannot submit a request to the page's origin; `escape` displays raw HTML source as text while ordinary
  Markdown still renders; `trusted` renders raw HTML without sanitization and is only for trusted
  content. In escape mode, a consumer `renderer.text` or `renderer.html` override replaces the
  escaping and is the consumer's responsibility.
- `withoutImages: boolean = false` (attribute `without-images`) — the untrusted-content switch for
  images, in every `htmlMode`. The scheme allowlist alone still admits any `http(s)`, relative or
  `data:` image, so untrusted Markdown (a streamed language-model answer, for example) can make the
  page request an arbitrary URL as soon as it renders. With `without-images`, every Markdown image
  renders as its alt text, exactly like a refused URL, and the finished HTML is enforced too:
  raw-HTML `<img>` and `<input type="image">` become their alt text, `<picture>` sources and SVG
  `<image>`/`<feImage>` are removed, MathML `<mglyph>` becomes its alt text, `<audio>` and `<video>`
  lose their sources, tracks and `poster`, a table its `background`, and an
  SVG shape any attribute that names an external resource, such as `mask`. An SVG element other than a
  link keeps `href` and `xlink:href` only for a `#fragment` of the same document. `sanitize` mode always removes
  authored `<style>` elements; `trusted` mode does not inspect authored CSS. Changing it
  re-renders. Pair it with the default `sanitize` mode for language-model output:
  `<lr-markdown without-images></lr-markdown>`.
- `withoutGfm: boolean = false` (attribute `without-gfm`) — disables GitHub-flavored Markdown
  (tables, strikethrough, autolinks, task lists), which is on by default.
  GFM task-list checkboxes stay disabled. Unordered tasks replace their bullets and align their
  text with ordinary sibling items; ordered tasks keep their numerals. The hooks are `task-list`,
  `task-item`, `task-item-checked` and `task-checkbox`. A task-only unordered list carries
  `role="list"`. The checkbox has a visible token-based border and checked fill. A task's primary inline text supplies its
  accessible name; nested task text is excluded, and a blank task receives no generated name.
- `linkTarget: string | null = '_blank'` (attribute `link-target`) — `target` applied to every
  rendered `<a>`, with `rel="noopener noreferrer"` always added alongside it whenever a `target` is
  emitted. `'_blank'` (the default) preserves the original output; a falsy value (`null`, or the
  empty string via `link-target=""`) omits `target`/`rel` entirely instead of always defaulting to
  `_blank`, so rendered links open in the same tab
- `linkSchemes?: string` (attribute `link-schemes`) — narrows which link destinations may become
  anchors. A space- or comma-separated list of `http`, `https`, `blob`, `mailto` and `relative`
  (a URL with no scheme of its own: a path, query, fragment or scheme-relative `//host` URL, which
  inherits the page's scheme). Tokens are case-insensitive and may end in `:`. Unset (the default)
  keeps the standard allowlist below. Any other token (`data`, `javascript`, a typo) is ignored, so
  the list can only narrow that allowlist, never widen it; a list with no recognised token,
  including `link-schemes=""`, allows no link at all. A refused link fails closed: it renders as its
  plain text, never as an anchor. When set, it applies in every `htmlMode`, `trusted` included, to
  Markdown links and GFM autolinks and, after sanitization, to raw-HTML and SVG `<a>` elements
  (unwrapped to their content), `<area>` elements (removed) and MathML `href` (dropped). Sanitization itself is unchanged.
  Images are governed by `withoutImages`, not by this list. Changing it re-renders.
  `<lr-markdown link-schemes="https"></lr-markdown>` keeps only `https:` links;
  `link-schemes="https relative"` also keeps same-site paths.
- A direct `<script type="text/markdown">` can supply the initial document through the first
  render. Assigning `content`, including an empty string, takes precedence on every connection.
- `internalLinkPrefix: string = ''` (attribute `internal-link-prefix`) — when set, a rendered link
  whose `href` _attribute_ (not the browser-resolved `.href` property) starts with this prefix is
  routed through `lr-link-activate` on an unmodified primary click. Modified clicks and clicks
  already handled by another listener keep their normal behavior. Links in SVG (`href` or
  `xlink:href`) and MathML are routed too. An empty prefix disables routing.
- `headingOffset: number = 0` (attribute `heading-offset`) — added to every rendered heading's
  source `token.depth` before emitting `<h${depth}>` (e.g. `heading-offset="2"` renders a source `#`
  as `<h3>`); clamped to `[1, 6]` so a source `######` with a positive offset stays at `<h6>` rather
  than overflowing past the HTML heading levels. `0` (the default) preserves the original
  `<h${token.depth}>` output
- `streaming: boolean = false` (reflected) — marks the host `aria-busy="true"` while partial Markdown
  is still arriving and lets consumers target `lr-markdown[streaming]`. `streamingRender` selects
  the streaming presentation. Setting `streaming=false` parses and renders the latest complete
  content; busy state also remains true while parser dependencies are loading
- `streamingRender: MarkdownStreamingRender = 'progressive'` (attribute `streaming-render`,
  not reflected), where `MarkdownStreamingRender = 'plain' | 'progressive'`. The default
  `progressive` renders Markdown while it arrives; `plain` shows the accumulated source as text
  until streaming ends. In `progressive` mode a finished block keeps its nodes as new chunks
  arrive, so a selection or focus in it survives. The unfinished end shows as the Markdown it is
  becoming: open emphasis and code spans are closed, a half-written link shows its words, and
  markup that shows nothing yet (a lone bullet, half a tag, an image, a formula, a table without its
  delimiter row) waits for the next chunk. An open fenced block is an unhighlighted code block, with
  its header when `code-block-header` is set. Every intermediate state passes the same sanitizer as
  the final one. The final full-document parse still runs
  when streaming ends, including reference links that need content from later blocks. Custom block
  tokenizers, block extensions, parser hooks, pedantic mode, and asynchronous parser configuration
  use plain streaming; inline extensions and renderer overrides remain supported. Work is
  bounded per animation frame, and one long unfinished list or table is rendered again less often
  the longer it gets: every frame up to 2 KiB, then one frame later for each further 2 KiB, at most
  60. After 2,000 settled groups the remaining source shows as text until
  completion. Large code blocks defer highlighting until completion. Text of that kind, and a large
  source still being caught up with, is the `streaming-tail` part; offscreen, its height is estimated
  until it is revealed. This applies to both Markdown variants.
  Known limits of progressive mode: `fenceRenderers` are asked for a fenced block once it has
  settled; until then it shows as code. The `<mark>` highlight fallback (browsers without the
  CSS Custom Highlight API) repaints at settle; producers should stream raw Markdown rather than
  pre-closing open constructs, because a later edit that is not an append rebuilds from the first
  changed block. With `<lr-streaming-text>`, use `content-mode="markdown"` so auto-detection does
  not replace the displayed reply mid-stream. During a progressive stream `getHeadingTree()` returns
  the headings of settled blocks.
- `codeBlockHeader: boolean = false` (attribute `code-block-header`) — adds a language label and
  an icon-only native copy button to the first 200 non-empty built-in code blocks, fenced or
  indented. It copies source text without the renderer's terminal newline, preserving leading tabs
  whenever they match the displayed code after expansion. Custom code renderers and pre-escaped
  code bypass it. Plain streaming defers headers until settle; progressive streaming shows them
  on open blocks too. The button has a localized accessible
  name and native pointer title, with no custom tooltip on keyboard focus. Sanitize mode always
  removes authored style elements and their CSS text, which prevents visual copy deception. Trusted mode provides no such guarantee.
- `withoutSyntaxHighlighting: boolean = false` (attribute `without-syntax-highlighting`) — turns off
  fenced-code syntax highlighting. Unset (the default), eligible fenced blocks are upgraded via the
  optional `shiki` peer once it is available; set it to keep plain output even when `shiki` is
  installed. In progressive mode, a block can be highlighted after it settles; the mutable tail
  remains unhighlighted.
- `languages?: Readonly<Record<string, ShikiLanguageInput>>` (attribute: false) — explicit
  resolved grammars. Languages absent from both this map and `languageLoaders` use the full
  loader's built-in fallback. Replace the map identity when changing its grammars.
- `languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>>` (attribute: false) — lazy
  grammars such as `{ json: () => import('shiki/langs/json.mjs') }`. Only a matching fenced
  language invokes its loader; concrete `languages` entries take priority on duplicate keys.
  Unset preserves concrete-grammar readback and the default loader. Assign a new map object after
  edits; changing either map invalidates pending highlights and isolates cached output.
- `fenceRenderers?: MarkdownFenceRenderers` (attribute: false) — a map from fence language to a
  function that renders that fence instead of the code block, in lists and quotes too. Unset (the
  default) changes nothing. See **Rendering a fence yourself** below.
- `headingAnchors: boolean = false` (attribute `heading-anchors`) — stamps a computed
  GitHub-slugger-style slug as `id` on every rendered heading.
- `math: boolean = false` — renders `$inline$` and `$$block$$` TeX via the optional `katex` peer,
  lazy-loaded the same way as `marked`/`dompurify`/`shiki`. Inline delimiters follow pandoc's rule:
  the opening `$` must be followed by a non-space, and the closing `$` must follow a non-space and
  not precede a digit, so prose such as `$500 and $200` stays text. The opening `$` also must not
  follow a digit or a cased letter, so `10$ et 20$` and `US$5` stay text; a formula may still directly
  follow Chinese, Japanese, Thai or Arabic text. `\$` escapes a literal dollar.
- `mathFilter?: MarkdownMathFilter` (attribute: false) — `(tex: string, context: { display: boolean })
  => boolean`, asked for each formula while `math` is on. Return `false` to keep the source text, for
  example for shell variables such as `$HOME/$USER/bin`, which no delimiter rule can tell from TeX:
  `(tex) => !/^[A-Z_]{2,}\b/.test(tex)`. Synchronous and side-effect-free; a filter that throws accepts
  the formula. Keep the function stable, because assigning another one parses the document again.
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"20rem"`); once set,
  `[part="content"]` scrolls internally past this height instead of growing the page. Invalid
  values are ignored.
- `highlights: readonly LyraHighlight[] = []` (attribute: false) — host-supplied `text-quote` highlights;
  reassign the array after mutation so painting is refreshed.
- `activeHighlightId: string | null = null` (attribute `active-highlight-id`) — identifies the
  currently active entry in `highlights` for active paint and outline treatment.
- `anchor: LyraAnchor | string | null = null` (attribute: false) — declaratively applies an anchor
  or a highlight id through the same path as `scrollToAnchor()`; re-assigning the identical object or
  id (as a re-rendering parent template does) does nothing, so call `scrollToAnchor()` to re-run it.
- `anchorKinds: readonly ('fragment' | 'text-quote')[] = ['fragment', 'text-quote']` — the anchor kinds this
  component resolves for the shared anchor-target contract.

Text-quote resolution indexes at most 1,000,000 code units/20,000 text nodes per content
generation, accepts quote fields up to 4,096 code units, and scans at most 4,000,000 code units per
pass. It reuses that index across navigation and painting. Host-highlight admission retains at most
10,000 unique nonempty records after inspecting at most 10,001 inputs; rendering selects at most
1,000 candidates and paints at most 100, with an active entry anywhere in the admitted snapshot
placed first and preserved inside both ceilings.

Syntax highlighting admits the first 100 distinct language/code pairs in a document, or across a
progressive session. Each eligible block is limited to 8,192 UTF-16 code units, including its
terminal newline. Later or larger blocks remain readable plain code. Both Markdown tags share a
content-addressed cache, partitioned by the supplied `languages` map identity, with at most 100
entries and 2 MiB of retained key/output storage (two bytes per UTF-16 code unit); each entry is
limited to 512 KiB. Matching authored grammars share cached output across the full and core tags;
full-tag fallback languages do not populate the core tag's cache. When highlighted output exceeds
the byte budget, evicted blocks may remain plain instead of repeatedly tokenizing. Plain streaming
defers highlighting until completion; progressive streaming highlights settled blocks.

**Methods:**

- `renderMarkdown(): void` — immediately reruns the current content through the parse, selected
  HTML-mode, and fallback pipeline. Use it to refresh existing content after changing `marked` configuration;
  it safely no-ops while the optional parser is unresolved.
- `refreshTheme(): void` — re-reads the resolved light/dark theme for syntax highlighting.
- `getHeadingTree(): MarkdownHeadingItem[]` — returns the document-ordered heading outline
  (`{ id, label, level }[]`)
  computed on every parse, regardless of `headingAnchors`.
- `LyraMarkdown.getMarked(): Marked` — returns the variant's shared compatibility parser (`Marked`
  is the route's exported alias of `LyraMarkedParser`),
  whose configuration seeds instance parses. Await `preloadMarkdown()` first; otherwise this throws.
- `LyraMarkdown.updateAll(): void` — re-renders every connected full Markdown instance after shared
  compatibility-parser configuration changes. Prefer the instance `marked` parser for isolated
  configuration.

**Events:**

- `lr-link-activate` (`detail: { href: string }`) — fired, with navigation prevented, when a rendered
  link's `href` starts with `internal-link-prefix`; ordinary external links navigate normally and
  never fire this. If an intercepted link overlaps a painted highlight,
  `lr-highlight-activate` fires first for pointer and Enter activation.
- `lr-render-error` (`detail: { error: unknown }`) — rendering fell back to plain text (see the
  fallback matrix below), `math` is set but the `katex` peer isn't installed, the code for
  `codeBlockHeader` could not be loaded (blocks then show without a header; new settled content asks
  again), or a fence renderer threw or rejected (only that fence then shows its code block). Listeners can
  inspect the rendered fallback and assign new content or configuration to recover.
- `lr-highlight-activate` (`detail: { highlightId: string }`) — a painted `text-quote` highlight was clicked
- `lr-text-select` (`detail: { text: string; anchor: LyraAnchor | null; rects: DOMRect[] }`) — a text
  selection inside the rendered content ended; `anchor` is a `text-quote` anchor scoped to the
  rendered content, or `null` when the selection couldn't be anchored
- `lr-anchor-result` (`detail: { found: boolean }`) — fired after an `anchor` property assignment or
  a `scrollToAnchor()` call is applied (the shared anchor-target contract)
- `lr-content-settled` (`detail: null`, composed, bubbling) — fired whenever newly-rendered content
  actually reaches `[part="content"]`, including a transient plain-text fallback frame and a later
  async syntax-highlight upgrade, not only a final parsed render. Being composed, it crosses this
  element's own shadow boundary — a consumer composing `<lr-markdown>` inside a free-form container
  (e.g. `<lr-thinking-panel>`'s default slot) can listen for it to drive auto-scroll, since a
  light-DOM `MutationObserver` on that container can never see a property-driven update rendered
  entirely inside this element's own shadow root. See `<lr-thinking-panel>`'s own reference at `llms/components/lr-thinking-panel.md`.
- `lr-copy` and `lr-copy-error` — the fulfilled and failed clipboard outcomes from the optional
  code-block copy chrome. Both bubble and are composed. If an outcome listener disconnects the
  element, disables the header, or starts another copy, superseded feedback is canceled.
**Slots:** none — content comes from the `content` property, not light-DOM children.

**CSS parts:** `content` (the wrapper around the rendered or plain-text-fallback output; respects
`max-height`), `anchor-live-region` (the aria-hidden, non-live shadow mirror of the latest
anchor-jump message), `heading` (every rendered `<h1>`–`<h6>`, shifted by `heading-offset`),
`paragraph` (every rendered `<p>`), `list` (every rendered `<ul>`/`<ol>`),
`task-list` (an all-task list), `task-item` (each GFM task), `task-item-checked` (completed task),
`task-checkbox` (disabled state graphic), `code-block` (every rendered fenced/indented `<pre>`, isolated with LTR text
direction even inside an RTL document), `inline-code` (every rendered inline `<code>` span —
backtick spans, not fenced blocks; also isolated LTR), `link` (every rendered `<a>`),
`table-wrapper` (the logical inline-scroll container for wide tables), `table` (every rendered `<table>`),
`blockquote` (every rendered `<blockquote>`), `img` (every rendered `<img>`), `math` (a rendered
inline or block math span, carrying `data-display="inline"|"block"`), and, when
`code-block-header` is enabled, `code-block-frame`, `code-block-header`, `code-block-language`,
`code-block-copy`, `code-block-copy-success`, and `code-block-copy-error`. The language label uses
CSS-generated content, so headers add no text to selection or text-quote anchoring. With more than
one fenced block, each frame's group name and copy button carry the block's locale-formatted
ordinal (`codeRegionIndexed` "Code {index}", `codeRegionWithLanguageIndexed` "{language} code
{index}", `copyCodeIndexed` "Copy code {index}"); a single block keeps `codeRegion`,
`codeRegionWithLanguage` and `copyCode`. Each header
adds at most eight elements toward the normal 20,000-node traversal bound.
The `streaming-tail` part marks the end of a progressive stream while it can only show as text.

Prefer tokens over part rules for routine prose and code styling: `--lr-markdown-block-gap`
(default `var(--lr-space-s)` — space after every paragraph, list, heading, blockquote, code block
and table), `--lr-markdown-heading-margin-block-start` (default `var(--lr-space-l)` — space before
every heading; a leading heading keeps none), `--lr-markdown-heading-margin-block-end` (default
`var(--lr-markdown-block-gap)` — space after every heading; a closing heading keeps none), `--lr-markdown-heading-1-font-size` (default
`calc(var(--lr-size-1em) * 2)`),
`--lr-markdown-heading-2-font-size` (default `var(--lr-size-1-5em)`),
`--lr-markdown-heading-3-font-size` (default `calc(var(--lr-size-1em) * 1.17)`) and
`--lr-markdown-heading-4-font-size` (default `var(--lr-size-1em)`) — together these restate the
browser scale — `--lr-markdown-heading-font-weight`
(default `var(--lr-font-weight-bold)`), `--lr-markdown-heading-color` (default `inherit`, so
headings take the content colour), `--lr-markdown-heading-letter-spacing` (default `inherit`),
`--lr-markdown-link-color` (default `var(--lr-color-brand)`)
and `--lr-markdown-link-hover-color` (default the link colour), `--lr-markdown-link-text-decoration` (default `underline`),
`--lr-markdown-blockquote-border-color` (default `var(--lr-color-border-subtle)`),
`--lr-markdown-blockquote-border-width` (default `var(--lr-border-width-thick)`),
`--lr-markdown-blockquote-bg` (default `transparent`),
`--lr-markdown-blockquote-padding-block` (default `0`),
`--lr-markdown-blockquote-padding-inline` (default `var(--lr-space-m) 0`),
`--lr-markdown-blockquote-margin-block` (default `0 var(--lr-markdown-block-gap)`; a quote that
starts or ends the content keeps none on that side),
`--lr-markdown-blockquote-margin-inline` (default `0`),
`--lr-markdown-blockquote-radius` (default `0`),
`--lr-markdown-blockquote-color` (default
`var(--lr-color-text-quiet)`) and `--lr-markdown-list-indent` (default `var(--lr-size-2-5rem)`).
`--lr-markdown-paragraph-gap` and `--lr-markdown-list-gap` (both default `--lr-markdown-block-gap`)
split the space after paragraphs and after lists from the shared rhythm, and
`--lr-markdown-font-size` and `--lr-markdown-color` (default `inherit`), together with
`--lr-markdown-line-height` (default `var(--lr-line-height-loose)`), set the rendered prose's body
type and colour without a host rule.
The `code-block` and `inline-code` surfaces have `--lr-markdown-code-block-padding`,
`--lr-markdown-code-block-radius`, `--lr-markdown-code-block-bg`,
`--lr-markdown-code-block-color` (default `var(--lr-markdown-color, var(--lr-color-brand-on-quiet))`),
`--lr-markdown-code-padding`, `--lr-markdown-code-radius`,
`--lr-markdown-code-font-size` (default `var(--lr-size-0-875em)`), and `--lr-markdown-code-bg` (all listed below);
`--lr-markdown-code-color` (default `var(--lr-markdown-color, var(--lr-color-brand-on-quiet))`) colours inline `code` text only, and
`--lr-markdown-code-block-border-color` (default `var(--lr-color-border-subtle)`) and
`--lr-markdown-code-block-border-width` (default `0` on the plain fenced block,
`var(--lr-border-width-thin)` on the framed block with a header) draw the fenced block's edge;
`--lr-markdown-code-block-font-size` (default `var(--lr-font-size-sm)`) and
`--lr-markdown-code-block-line-height` (default `var(--lr-line-height-normal)`) set the fenced code's
type. Every token inherits, so
a chat bubble with a filled background sets `--lr-markdown-link-color` once on that bubble:

```css
lr-chat-message[message-role='user'] {
  --lr-markdown-block-gap: var(--lr-space-xs);
  --lr-markdown-link-color: var(--lr-color-on-brand);
}
```

Wide GFM tables scroll horizontally inside `table-wrapper`, a keyboard-focusable group named by
`markdownTableRegion` (English: "Table"), or by `markdownTableRegionIndexed` ("Table {index}")
when the document holds several tables. The label follows locale and `.strings` changes without
reparsing. Wrapped tables use word-safe wrapping and honor GFM physical alignment. Raw authored
HTML and custom-renderer tables remain unchanged unless they emit exactly `part="table-wrapper"`
and `role="group"`. Their intrinsic width may grow to fit the longest word; consumers can restore
letter wrapping with `::part(table) { overflow-wrap: anywhere }`, or Korean/CJK word grouping with
`::part(table) { word-break: keep-all }`.

**Direction.** Inside a right-to-left document, fenced, indented and inline code
(`::part(code-block)`, `::part(inline-code)`, and any other `code` outside a `pre` that has no
`dir`) computes `direction: ltr; unicode-bidi: isolate; text-align: start`, plain or highlighted; a
block's inner `<code>` inherits from its `pre`. Prose, list markers, block margins, table layout and
the code-block header still follow the page direction, and the rendered HTML carries no `dir`
attribute. An authored `pre` with neither `part="code-block"` nor `dir` gets
`unicode-bidi: plaintext`, so each line takes the direction of its first strong character (WebKit
resolves it once from the block's first strong character instead of per line), and an explicit
`dir` on authored `pre`/`code` always wins. Consumers restore right-to-left code with an
outer rule such as `lr-markdown::part(code-block), lr-markdown::part(inline-code) { direction: rtl }`
(the block's `<code>` follows its `pre`). The plain-text view shown while streaming, loading or
after a failure renders exactly `content`, isolating recognizable fenced runs as left-to-right
blocks and same-line code spans as left-to-right isolates. Those internal runs carry no part, so a
`::part()` override does not reach them. The recognition is a heuristic: indented (four-space)
code blocks, fences inside blockquotes or on a list-marker line, and code spans that cross a line
break are not isolated until the final parse; at most 128 fenced runs and 128 code spans are
isolated. In progressive streaming a text tail follows the page direction while an open-fence
preview uses code direction. Bidi formatting characters inside code (for example U+202E) are
rendered as authored, not neutralized.

**Themeable custom properties:** `--lr-markdown-content-min-size` sets the content minimum
on both logical axes (default `0`, so a one-line reply keeps its own line box). `--lr-markdown-code-copy-bg`,
`--lr-markdown-code-copy-hover-bg`, and `--lr-markdown-code-copy-active-bg` set the fenced copy
button background for its resting, hovered, and pressed states. Shared icon-button state tokens
take precedence when specified. `--lr-markdown-code-copy-hover-color` (default `var(--lr-icon-button-color, var(--lr-color-brand))`)
and `--lr-markdown-code-copy-active-color` (default `var(--lr-markdown-code-copy-hover-color)`) set
the copy glyph color while hovered and pressed, and `--lr-markdown-code-copy-success-color` /
`--lr-markdown-code-copy-error-color` (defaults `var(--lr-color-success)` / `var(--lr-color-danger)`)
its color after a successful or failed copy. `--lr-markdown-max-height` (default `none` — cap on
`[part="content"]`'s block size, past which the document scrolls internally; the `maxHeight`
property sets this token inline on `[part="content"]`), `--lr-markdown-font-mono` (default `var(--lr-font-mono)` — the
code/code-block font, resolving through the library's shared monospace stack so a
`--lr-theme-font-family-mono` override reaches it), `--lr-markdown-code-bg` (default
`var(--lr-color-brand-quiet)` — background shared by every inline `code` span and the fenced
`code-block` surface, so a consumer can retheme either or both together without repainting every
other surface that reads the shared brand-quiet token), `--lr-markdown-code-block-bg`
(overrides the background of plain fenced code independently, including in a dark palette), `--lr-markdown-code-padding` (default
`var(--lr-size-0-125rem) var(--lr-size-0-3125rem)` — inline `code` span padding),
`--lr-markdown-code-radius` (default `calc(var(--lr-radius) * 0.5)` — inline `code` span border
radius), `--lr-markdown-inline-code-border` (default `0` — inline `code` span border shorthand),
`--lr-markdown-code-block-overflow` (one `overflow` keyword for both axes of the fenced `code-block`;
unset, a long line scrolls inline), `--lr-markdown-code-block-padding` (default `var(--lr-space-s) var(--lr-space-m)` — the
fenced `code-block` surface's padding), `--lr-markdown-code-block-radius` (default `var(--lr-radius)`
— the fenced `code-block` surface's border radius), `--lr-markdown-table-header-bg` (default
`var(--lr-color-brand-quiet)` — background of every rendered `[part="table"]` header cell),
`--lr-markdown-task-checkbox-size` (default `var(--lr-size-0-875em)` — checkbox and aligned gutter),
`--lr-markdown-code-header-bg` (default `var(--lr-color-surface)`),
`--lr-markdown-code-header-color` (default `var(--lr-color-text-quiet)`),
`--lr-markdown-code-header-border-color` (default `var(--lr-markdown-code-block-border-color, var(--lr-color-border-subtle))`),
`--lr-code-block-tab-size` (default `2` — tab
width inside a rendered fenced or indented `code-block`), plus shared tokens
`--lr-space-xs/-s/-m/-l`, `--lr-color-brand-quiet`, `--lr-color-brand`,
`--lr-color-border-subtle` (blockquote bar and table cell rules), `--lr-color-text-quiet`,
`--lr-radius`.

**Optional peer deps:** `marked`, `dompurify` (both lazy-loaded on first
connect, or earlier with `preloadMarkdown()`). Each half
is loaded and caught independently — a consumer who installs only `marked` and explicitly sets
`html-mode="trusted"` (so `dompurify` is never needed) is a valid, supported combination. Also `shiki`,
the same optional peer `<lr-code-block>` uses, for the fenced-block syntax
highlighting — independent of the `marked`/`dompurify` pair, and its absence never blocks rendering
(fenced blocks simply stay unhighlighted). The readonly `marked` property becomes available only
after that lazy load resolves; each instance owns its configuration. Call `renderMarkdown()` after
`marked.use(...)` to refresh content that is already shown.

```html
<lr-markdown
  content="# Report&#10;&#10;See the [setup guide](/docs/setup) for details."
  internal-link-prefix="/docs/"
></lr-markdown>
<script>
  document
    .querySelector("lr-markdown")
    .addEventListener("lr-link-activate", (e) => {
      router.navigate(e.detail.href);
    });
</script>
```

Markdown renders while it streams. Set `code-block-header` to add a source language label and a
localized copy button. In this example, **Finish streaming** switches the live preview to its
final render.

````html
<lr-markdown id="reply" streaming code-block-header></lr-markdown>
<button type="button" id="finish-reply">Finish streaming</button>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-markdown.js";

  const reply = document.querySelector("#reply");
  reply.content = ['A settled paragraph.', '', '```js', 'const answer = 42;', '```'].join('\n');
  const finish = document.querySelector("#finish-reply");
  finish.addEventListener("click", () => {
    reply.streaming = false;
    finish.disabled = true;
  });
</script>
````

Rendering never ships unsanitized or broken markup silently. If `marked` fails to load, or throws
while parsing malformed input, the component falls back to plain text (`white-space: pre-wrap`, no
HTML parsing at all — the raw `content` string itself) and fires `lr-render-error`. In the default
`html-mode="sanitize"`, an unavailable or failed `dompurify` peer takes that same fail-closed path:
the component never renders `marked`'s raw HTML output when sanitization was requested. Use
`html-mode="escape"` when authored raw HTML should remain visible as text, or
`html-mode="trusted"` only for content whose complete HTML output is already trusted. Trusted
content is painted inside a clipped (`contain: paint`) surface, so plain positioned HTML in it stays
clipped to the component; Lyra anchored overlays authored inside it (like `lr-dialog`) open in the
browser top layer and can paint over the surrounding app while they are open. While the
optional peers are still resolving, the host carries `aria-busy="true"` (set/
cleared in `updated()` based on whether the deps have loaded) and shows the same plain-text fallback
rendering — there's no separate loading skeleton, since the un-rendered Markdown source is already
legible text in the meantime.

**Rendering a fence yourself.** `fenceRenderers` hands a fenced block to your code while the rest of
the document, its lists and its streaming stay in one element. For diagrams, the opt-in helper on its
own subpath shows a fence as an `<lr-diagram-viewer>`:

```js
import "@aceshooting/lyra-ui/components/lr-markdown.js";
import { createDiagramFenceRenderer } from "@aceshooting/lyra-ui/components/viewers/diagram-viewer/diagram-fence.js";

// Define the map once: a new function for a language runs again for every matching fence.
const fenceRenderers = { mermaid: createDiagramFenceRenderer() };
document.querySelector("lr-markdown").fenceRenderers = fenceRenderers;
```

`createDiagramFenceRenderer({ format?, label?, showToolbar? })` loads the viewer when the first closed
fence appears. It checks the source before the viewer is shown, so a fence that is unclosed, empty, too
large or not a supported diagram, or a missing `dompurify` peer, keeps the ordinary code block with no
error banner. The viewer's toolbar copies the source. For full Mermaid syntax, register your `mermaid`
module as described for `<lr-diagram-viewer>`. In a scoped registry the viewer comes from that registry:
add `lr-diagram-viewer` to it, or the code block stays and `console.error` names the missing element once.

A renderer of your own is a `MarkdownFenceRenderer`:
`(fence: MarkdownFence) => MarkdownFenceContent | PromiseLike<MarkdownFenceContent>`.

- It receives `MarkdownFence { readonly language: string; readonly source: string; readonly closed: boolean; readonly host: HTMLElement }`.
  `language` is the first word after the fence marker, as written; keys match it exactly, then in
  lower case. `source` is the complete text, with leading tabs expanded as in the code block.
  `closed` is `false` when the text ended before a closing fence, for example in an interrupted
  reply. `host` is the Markdown element.
- `MarkdownFenceContent` is a Lit template or a DOM node; `nothing`, `null` or `undefined` keeps the
  code block. The code block also shows while a promise is pending, and when the renderer throws or
  rejects, which fires `lr-render-error`.
- Renderers are not called for a fence that is still arriving: plain streaming calls them when the
  stream ends, progressive streaming when the block settles. A shown output keeps its element, state
  and focus while other content changes; it is built again only when its own source changes.
- `language` and `source` are untrusted document text, and your output is not sanitized. Bind them as
  text or properties; never insert `source` as HTML. The document itself is sanitized as before.
- The output renders in its own shadow root, so page and Markdown styles do not reach it. Use custom
  elements, or put a `<style>` in the template. Inherited properties and `--lr-*` tokens apply.
- The hidden code block stays in the document text: text quotes and highlights still resolve against
  the source, not the output, and `scrollToAnchor()` scrolls to the output. A highlight inside a
  replaced source is not painted. With `code-block-header`, the language and copy button stay above
  the output.
- The first 200 matching fences render; later ones, fences from a custom `code` renderer and
  indented code stay code blocks. Server rendering never calls a renderer.

**One tab width for every code surface.** `--lr-code-block-tab-size` is deliberately the same
property name and default (`2`) that `<lr-code-block>` and `<lr-code-editor>` use, so a consumer sets
tab width once for every code surface in the app. It is declared as a `var()` fallback **at the point
of use, never on `:host`** — a `:host` declaration is re-stamped on every instance and shadows any
inherited value, so a page- or container-level declaration could never reach it. This element carries
its own copy of that fallback rather than inheriting `<lr-code-block>`'s because the two are
**sibling** custom elements, not ancestor and descendant: no single declaration inside one of them
can cover the other. Both surfaces use `white-space: pre` and scroll horizontally, preserving the same tab stops.

**Known gotchas:**

- a malformed percent-escape or lone UTF-16 surrogate in a link's raw `href` makes the internal
  `encodeURI`-based validity guard throw, silently dropping just that anchor (the link text still
  renders, with no `href`) — mirrors `marked`'s own default `link()` renderer's defensive behavior.
- every rendered link/image `href`/`src` is additionally scheme-checked against the same allowlist
  `<lr-card>` uses for a navigation `href` (`http:`, `https:`, `blob:`, `mailto:`, and
  relative URLs — plus `data:` for images only; the `tel:`/`sms:` handoffs `<lr-button>` accepts on
  an author-written `href` are not admitted here), independently of `htmlMode` — `sanitize` and
  `escape` both reject a disallowed scheme (e.g. `javascript:`) by dropping the anchor/image and
  rendering only its text/alt content, exactly like the malformed-`href` case above; only
  `html-mode="trusted"` skips this check, consistent with its documented full bypass. The allowlist
  does not stop an allowed image URL from being fetched; set `without-images` for that. To narrow
  the link half of it (for example to `https:` only), set `link-schemes`.
- `target` is not in DOMPurify's default attribute allowlist (unlike `part`/`rel`/`class`, which
  already are), so sanitization is called with `ADD_ATTR: ['target']` — without that, every rendered
  link's `target` would be silently stripped by sanitization even though the anchor itself survives.
- a fresh internal `marked.Marked()` instance (with a fresh renderer) is built on every parse so
  the renderer's `link()` override always closes over the _current_ `linkTarget`. Each element's
  `el.marked` parser is isolated to that instance (seeded from `LyraMarkdown.getMarked()`'s shared
  defaults), and its current configured defaults are copied into that fresh instance on each pass,
  avoiding a stale closure while preserving `marked.use(...)` hooks and extensions.
- `internal-link-prefix` matching compares against the raw `href` _attribute_, not the resolved
  `.href` IDL property (always an absolute URL in the browser) — a prefix like `/docs/` matches a
  relative markdown link but would never match against the resolved property.
- rendered output goes through `unsafeHTML`; with `html-mode="trusted"` the component renders
  whatever HTML `marked` produces from `content` completely unsanitized, so untrusted `content`
  must never use trusted mode.

**Additional API surface:**

- `--lr-markdown-table-header-bg` — Background of every rendered `[part="table"]` header cell. Default: `var(--lr-color-brand-quiet)`.
- `--lr-markdown-highlight-accent-bg` — Accent highlight fill. Default: `var(--lr-color-brand-quiet)`.
- `--lr-markdown-highlight-success-bg` — Success highlight fill. Default: `var(--lr-color-success-quiet)`.
- `--lr-markdown-highlight-warning-bg` — Warning highlight fill. Default: `var(--lr-color-warning-quiet)`.
- `--lr-markdown-highlight-danger-bg` — Danger highlight fill. Default: `var(--lr-color-danger-quiet)`.
- `--lr-markdown-highlight-neutral-bg` — Neutral highlight fill. Default: `var(--lr-color-surface)`.
- `--lr-markdown-highlight-active-bg` — Active highlight fill. Default: `var(--lr-color-brand-quiet)`.
- `--lr-markdown-highlight-active-outline-color` — Active highlight outline. Default: `var(--lr-color-brand)`.

---

**Shared icon-button tokens:** the code-block action buttons read the shared tokens `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color` and `--lr-icon-button-radius` for their background, border, foreground and corner radius in the resting, hover and pressed states.
