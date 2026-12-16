## Migrating removed conversation aliases

The aliases removed in 23.0.0 no longer control rendering. Use the documented `without-*` controls
for features enabled by default; for example, replace `copyable="false"` with
`without-copy-button`, `gfm="false"` with `without-gfm`, and `submit-on-enter="false"` with
`without-enter-submit`. Use `code-block-header`, `actions-placement`, `attachments-placement`,
`with-archived`, `with-timestamps`, and `readonly` for their respective controls. Conversation-item
density uses `size="s"`.

Style composed controls through `copy-button-control`, `edit-button-control`, and
`regenerate-button-control`. Use the documented `-bg` and `-color` tokens and the
`--lr-typing-indicator-*` namespace. The old double-underscore parts and replaced tokens have no effect.

Use `size` for thread-list density, native host `aria-label` for message-parts naming, and the
canonical request and activation events described in each component section.

## `lr-markdown`

Assign new `languages` or `languageLoaders` maps to update available grammars. The component preserves the identity of a supplied concrete map.
Math rendering caps explicit sizes at 20 em and macro expansion at 1,000. Targeted HTML forms receive the same `rel` protection as links.

Sanitized Markdown-to-HTML rendering (GFM tables, fenced code blocks, links, blockquotes) built on
two optional peer dependencies — `marked` (parsing) and `dompurify` (sanitizing) — both lazy-loaded
independently via `markdown-loader.ts`'s `loadMarkdownDeps()` on first connect, cached per page the
same way `chart-core-loader.ts`/`map-loader.ts` cache their load promise so every `<lr-markdown>`
instance on a page shares one load. `heading`/`code`/`blockquote`/`table`/`link`/`image` tokens are
rendered through a `marked` renderer override that injects `part="..."` attributes directly into the
produced HTML in a single pass (no second DOM walk after insertion).

Removing `content` clears the document and its empty-document tab stop, including while streaming.
The property keeps Lit's `null` readback after removal; an explicitly empty attribute remains an
empty string. Later source text renders normally.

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
upgrade one render later once shiki resolves and the block's language is tokenized. In plain
streaming mode (`streaming-render="plain"`), no highlighting is attempted while `streaming` is
`true` — it applies once the stream settles, adding no per-chunk cost while content arrives; in
`streaming-render="progressive"`, settled blocks can be highlighted while the mutable tail stays
unhighlighted.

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
  `<image>`/`<feImage>` are removed, and `<video>` loses its `poster`. `sanitize` mode always removes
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
  (unwrapped to their content) and `<area>` elements (removed). Sanitization itself is unchanged.
  Images are governed by `withoutImages`, not by this list. Changing it re-renders.
  `<lr-markdown link-schemes="https"></lr-markdown>` keeps only `https:` links;
  `link-schemes="https relative"` also keeps same-site paths.
- A direct `<script type="text/markdown">` can supply the initial document through the first
  render. Assigning `content`, including an empty string, takes precedence on every connection.
- `internalLinkPrefix: string = ''` (attribute `internal-link-prefix`) — when set, a rendered link
  whose `href` _attribute_ (not the browser-resolved `.href` property) starts with this prefix is
  routed through `lr-link-activate` on an unmodified primary click. Modified clicks and clicks
  already handled by another listener keep their normal behavior. An empty prefix disables routing.
- `headingOffset: number = 0` (attribute `heading-offset`) — added to every rendered heading's
  source `token.depth` before emitting `<h${depth}>` (e.g. `heading-offset="2"` renders a source `#`
  as `<h3>`); clamped to `[1, 6]` so a source `######` with a positive offset stays at `<h6>` rather
  than overflowing past the HTML heading levels. `0` (the default) preserves the original
  `<h${token.depth}>` output
- `streaming: boolean = false` (reflected) — marks the host `aria-busy="true"` while partial Markdown
  is still arriving and lets consumers target `lr-markdown[streaming]`. `streamingRender` selects
  the streaming presentation. Setting `streaming=false` parses and renders the latest complete
  content; busy state also remains true while parser dependencies are loading
- `streamingRender: MarkdownStreamingRender = 'plain'` (attribute `streaming-render`,
  not reflected), where `MarkdownStreamingRender = 'plain' | 'progressive'`. The default `plain`
  preserves the existing behavior of showing accumulated source text while streaming. In
  `progressive` mode, completed top-level blocks render as Markdown as they settle and only the
  trailing in-progress block remains plain text. Settled block nodes keep their identity as new
  chunks arrive, and syntax highlighting is deferred until a block settles. An unterminated fenced
  block is shown as an open, unhighlighted code block. The final full-document parse still runs
  when streaming ends, including reference links that need content from later blocks. Custom block
  tokenizers, block extensions, parser hooks, pedantic mode, and asynchronous parser configuration
  use plain streaming; inline extensions and renderer overrides remain supported. A text tail
  follows the surrounding direction, while its open-fence preview uses code direction. Work is
  bounded per animation frame; after 2,000 settled groups the remaining source stays plain until
  completion. Large code blocks defer highlighting until completion. The offscreen plain-text tail
  uses native rendering containment: its complete text stays in the DOM, but its height is estimated
  until it is revealed, then remembered by the browser. The scroll extent can adjust as pending text
  comes into view or becomes settled Markdown. This applies to both Markdown variants.
  Known limits of progressive mode: an in-progress list or table stays plain text until another
  block follows it (and a code fence inside it reads in page direction until then); raw HTML or a
  consumer renderer override that leaves an element open, and a reference definition whose title is
  still open, hold rendering until they close; the `<mark>` highlight fallback (browsers without the
  CSS Custom Highlight API) repaints at settle; producers should stream raw Markdown rather than
  pre-closing open constructs, because a later edit that is not an append rebuilds from the first
  changed block. With `<lr-streaming-text>`, use `content-mode="markdown"` so auto-detection does
  not replace the displayed reply mid-stream. During a progressive stream `getHeadingTree()` returns
  the headings of settled blocks.
- `codeBlockHeader: boolean = false` (attribute `code-block-header`) — adds a language label and
  an icon-only native copy button to the first 200 non-empty built-in code blocks, fenced or
  indented. It copies source text without the renderer's terminal newline, preserving leading tabs
  whenever they match the displayed code after expansion. Custom code renderers and pre-escaped
  code bypass it. Plain streaming defers headers until settle; progressive streaming adds them
  to committed blocks. The button has a localized accessible
  name and native pointer title, with no custom tooltip on keyboard focus. In sanitize mode enabling
  the header also removes authored style elements and their CSS text to prevent visual copy
  deception. Trusted mode provides no such guarantee.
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
- `headingAnchors: boolean = false` (attribute `heading-anchors`) — stamps a computed
  GitHub-slugger-style slug as `id` on every rendered heading.
- `math: boolean = false` — renders `$inline$` and `$$block$$` TeX via the optional `katex` peer,
  lazy-loaded the same way as `marked`/`dompurify`/`shiki`. Inline delimiters follow pandoc's rule:
  the opening `$` must be followed by a non-space, and the closing `$` must follow a non-space and
  not precede a digit, so prose such as `$500 and $200` stays text. `\$` escapes a literal dollar.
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
  fallback matrix below), or `math` is set but the `katex` peer isn't installed. Listeners can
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
  code-block copy chrome. Both bubble and are composed. A failed write emits `lr-error` with null
  detail before `lr-copy-error`. If an outcome listener disconnects the
  element, disables the header, or starts another copy, superseded feedback is canceled.
**Slots:** none — content comes from the `content` property, not light-DOM children.

**CSS parts:** `content` (the wrapper around the rendered or plain-text-fallback output; respects
`max-height`; carries `data-fallback` while showing the plain-text fallback — still-loading peers
or a failed render — so a consumer can target `lr-markdown [part='content'][data-fallback]` to
style it distinctly), `anchor-live-region` (the aria-hidden, non-live shadow mirror of the latest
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
The `streaming-tail` part marks the stable text node used by progressive streaming updates.

Prefer tokens over part rules for routine prose and code styling: `--lr-markdown-block-gap`
(default `var(--lr-space-s)` — space after every paragraph, list, heading, blockquote, code block
and table), `--lr-markdown-heading-margin-block-start` (default `var(--lr-space-l)` — space before
every heading; a leading heading keeps none), `--lr-markdown-heading-1-font-size` (default
`calc(var(--lr-size-1em) * 2)`),
`--lr-markdown-heading-2-font-size` (default `var(--lr-size-1-5em)`),
`--lr-markdown-heading-3-font-size` (default `calc(var(--lr-size-1em) * 1.17)`) and
`--lr-markdown-heading-4-font-size` (default `var(--lr-size-1em)`) — together these restate the
browser scale — `--lr-markdown-heading-font-weight`
(default `var(--lr-font-weight-bold)`), `--lr-markdown-heading-color` (default `inherit`, so
headings take the content colour), `--lr-markdown-link-color` (default `var(--lr-color-brand)`)
and `--lr-markdown-link-hover-color` (default the link colour), `--lr-markdown-blockquote-border-color`
(default `var(--lr-color-border-subtle)`), `--lr-markdown-blockquote-color` (default
`var(--lr-color-text-quiet)`) and `--lr-markdown-list-indent` (default `var(--lr-size-2-5rem)`).
`--lr-markdown-paragraph-gap` and `--lr-markdown-list-gap` (both default `--lr-markdown-block-gap`)
split the space after paragraphs and after lists from the shared rhythm, and
`--lr-markdown-font-size` and `--lr-markdown-color` (default `inherit`), together with
`--lr-markdown-line-height` (default `var(--lr-line-height-loose)`), set the rendered prose's body
type and colour without a host rule.
The `code-block` and `inline-code` surfaces have `--lr-markdown-code-block-padding`,
`--lr-markdown-code-block-radius`, `--lr-markdown-code-block-bg`, `--lr-markdown-code-padding`,
`--lr-markdown-code-radius` and `--lr-markdown-code-bg` (all listed below);
`--lr-markdown-code-color` (default `inherit`) colours inline `code` text only, and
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
take precedence when specified. `--lr-markdown-code-copy-hover-color` (default `var(--lr-color-brand)`)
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
radius), `--lr-markdown-code-block-padding` (default `var(--lr-space-s) var(--lr-space-m)` — the
fenced `code-block` surface's padding), `--lr-markdown-code-block-radius` (default `var(--lr-radius)`
— the fenced `code-block` surface's border radius), `--lr-markdown-table-header-bg` (default
`var(--lr-color-brand-quiet)` — background of every rendered `[part="table"]` header cell),
`--lr-markdown-task-checkbox-size` (default `var(--lr-size-0-875em)` — checkbox and aligned gutter),
`--lr-markdown-code-header-bg` (default `var(--lr-color-surface)`),
`--lr-markdown-code-header-color` (default `var(--lr-color-text-quiet)`),
`--lr-code-block-tab-size` (default `2` — tab
width inside a rendered fenced or indented `code-block`), plus shared tokens
`--lr-space-xs/-s/-m/-l`, `--lr-color-brand-quiet`, `--lr-color-brand`,
`--lr-color-border-subtle` (blockquote bar and table cell rules), `--lr-color-text-quiet`,
`--lr-radius`.

**Optional peer deps:** `marked`, `dompurify` (both lazy-loaded via `markdown-loader.ts`'s
`loadMarkdownDeps()`, mirroring `chart-core-loader.ts`'s two-independent-optional-peers shape). Each half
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

Progressive rendering and code-copy chrome are opt-in; the following keeps completed Markdown
blocks visible while text streams and adds a source language label plus localized copy button to
settled code blocks:

````html
<lr-markdown id="reply" streaming streaming-render="progressive" code-block-header></lr-markdown>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-markdown.js";

  const reply = document.querySelector("#reply");
  reply.content = ['A settled paragraph.', '', '```js', 'const answer = 42;', '```'].join('\n');
  reply.streaming = false;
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

## `lr-markdown-core`

For a complete conversation shell with this renderer, see the core registration under `lr-agent-workspace` below.

Assign a new `languages` map to update available grammars.
Math rendering caps explicit sizes at 20 em and macro expansion at 1,000. Targeted HTML forms receive the same `rel` protection as links.

A build-lean sibling of `<lr-markdown>` above, for a consumer whose `languages` map already covers
every language it will ever render — mirrors `<lr-code-block-core>`'s relationship to
`<lr-code-block>`. The full `<lr-markdown>` module references `loadShikiHighlighter()` for languages
absent from its explicit map. That loader includes the default ~200-language dynamic-import table,
whose bundled lookup table a bundler cannot statically narrow away.
This component's own module never imports or calls that function; it only calls
`loadShikiHighlighterCore(languages)`, so a consumer importing this entry point instead of
`components/lr-markdown.js` gets a build genuinely free of shiki's full language table.

Direction behaves exactly as described for `<lr-markdown>` (**Direction** above). Plain fences accept
`--lr-markdown-code-block-bg` in both palettes.

Removing `content` clears the document and its empty-document tab stop, including while streaming.
The property keeps Lit's `null` readback after removal; an explicitly empty attribute remains an
empty string. Later source text renders normally.

A fenced code block whose language isn't a key in `languages` always renders the plain-text fallback
— there is no default/full-table highlighter here to fall back to, the same default (not degraded)
rendering path as `<lr-code-block-core>`'s identical contract. A block that _is_ highlighted follows the
page's resolved theme through the same `[part="content"][data-dark-theme="true"]` hook `<lr-markdown>`
documents above, painting each token from `--shiki-dark`/`--shiki-dark-bg` on a dark palette. Every other capability — GFM tables and task-list presentation (task items expose `task-item`/`task-item-checked` and `task-checkbox`, task-only lists carry `task-list`, and wide tables scroll inside `part="table-wrapper"`),
links, blockquotes, images, LTR-isolated code, progressive streaming and opt-in code-block chrome,
heading anchors, `getHeadingTree()`, `fragment`/`text-quote` anchor-target
support (`highlights`, `activeHighlightId`, `scrollToAnchor()`, the `lr-highlight-activate`/
`lr-text-select`/`lr-anchor-result` events), math via the optional `katex` peer, the sanitize/
`htmlMode`/streaming fallback matrix and known gotchas — is identical to `<lr-markdown>`; see that
section above for the full write-up of shared behavior.

During progressive streaming, the complete plain-text tail stays in the DOM; its offscreen height
is estimated until revealed, so the scroll extent can adjust as pending text comes into view or
becomes settled Markdown.

**Properties:** `content: string = ''`, `tabSize: number = 4` (attribute `tab-size`) — the same
finite-integer-guarded leading-indentation expansion used by `<lr-markdown>`; finite values are
clamped to `[1, 32]` (`0` becomes `1`, `33` becomes `32`), and only non-finite values (`NaN`,
`Infinity`) fall back to `4`, independently of rendered code's
`--lr-code-block-tab-size`; `marked: LyraMarkedParser | undefined` (readonly, no attribute) — this
instance's isolated peer-neutral configurable parser; `htmlMode: 'sanitize' | 'escape' | 'trusted' =
'sanitize'` (attribute `html-mode`), `withoutGfm: boolean = false` (attribute `without-gfm`),
`withoutImages: boolean = false` (attribute `without-images`), `linkTarget: string | null = '_blank'` (attribute
`link-target`), `linkSchemes?: string` (attribute `link-schemes`, the same narrowed link allowlist),
`internalLinkPrefix: string = ''` (attribute `internal-link-prefix`),
`headingOffset: number = 0` (attribute `heading-offset`), `streaming: boolean = false` (reflected),
`streamingRender: MarkdownStreamingRender = 'plain'` (attribute `streaming-render`, not reflected),
`codeBlockHeader: boolean = false` (attribute `code-block-header`),
`withoutSyntaxHighlighting: boolean = false` (attribute `without-syntax-highlighting`),
`languages: Readonly<Record<string, ShikiLanguageSource>> = {}` (attribute: false) —
required, unlike `<lr-markdown>`'s optional `languages?:`; empty (the default) means every fenced
block stays unhighlighted permanently. Each value is either an already-resolved grammar or a lazy
loader (`() => Promise<ShikiLanguageInput | { default: ShikiLanguageInput }>`, e.g.
`() => import('@shikijs/langs/bash')`). Successful loads are shared per key. A later request retries
a failed load, `headingAnchors: boolean = false` (attribute `heading-anchors`),
`math: boolean = false`, `maxHeight: string = ''` (attribute `max-height`) — same CSS-length scroll
cap on `[part="content"]` as `<lr-markdown>`'s own; plus the same inherited anchor-target properties as `<lr-markdown>`:
`highlights: readonly LyraHighlight[] = []` (attribute: false), `activeHighlightId: string | null = null`
(attribute `active-highlight-id`), `anchor: LyraAnchor | string | null = null` (attribute: false),
and `anchorKinds: readonly ('fragment' | 'text-quote')[] = ['fragment', 'text-quote']`.
The same 1,000,000-code-unit/20,000-node corpus ceiling, 4,096-code-unit quote-field ceiling,
4,000,000-code-unit work ceiling, 10,000-record admission ceiling, 1,000-candidate window, and
100-painted-highlight limit documented for `<lr-markdown>` apply here too, including active-first
retention from anywhere in the admitted snapshot.
The same syntax-highlighting admission, source-size and cache bounds documented above also apply.

**Methods:** `renderMarkdown(): void` — immediately reruns the current content through the parse,
sanitize, highlight, and fallback pipeline after changing this instance's `marked` configuration;
safely no-ops while the parser is unresolved. `refreshTheme(): void` re-reads the resolved theme
for syntax highlighting. `getHeadingTree()` — same contract as
`<lr-markdown>`'s own. `LyraMarkdownCore.getMarked(): Marked` and
`LyraMarkdownCore.updateAll(): void` provide the same variant-scoped compatibility-parser contract
as the full class; the core route exports its own `Marked` alias.

**Events:** `lr-link-activate`, `lr-render-error`, `lr-highlight-activate`, `lr-text-select`,
`lr-anchor-result`, `lr-content-settled`, `lr-copy`, `lr-copy-error` — identical detail shapes to
`<lr-markdown>`'s own. A failed clipboard write emits generic `lr-error` (with `null` detail) before
`lr-copy-error`, matching `<lr-markdown>`.

**Slots:** none — content comes from the `content` property, not light-DOM children.

**CSS parts:** `anchor-live-region` (the aria-hidden, non-live shadow mirror of the latest
anchor-jump message), `content` (respects `max-height`), `heading`, `paragraph`, `list`, `task-item`,
`code-block`, `code-block-header`, `code-block-language`, `code-block-copy`, `inline-code`, `link`,
`table-wrapper`, `table`, `blockquote`, `img`, `math`, `task-list`, `task-item-checked`,
`task-checkbox`, `code-block-frame`, `code-block-copy-success`, `code-block-copy-error`,
`streaming-tail` — identical to `<lr-markdown>`'s own parts.

**Themeable custom properties:** identical to `<lr-markdown>`'s own tokens, including
`--lr-markdown-content-min-size`, the three `--lr-markdown-code-copy-bg*` state tokens and the prose
tokens (`--lr-markdown-block-gap`, `--lr-markdown-heading-margin-block-start`,
`--lr-markdown-heading-1-font-size`,
`--lr-markdown-heading-2-font-size`, `--lr-markdown-heading-3-font-size`,
`--lr-markdown-heading-4-font-size`,
`--lr-markdown-heading-font-weight`, `--lr-markdown-heading-color` (default `inherit`, so headings take the content colour), `--lr-markdown-code-color` (inline `code` text colour, default `inherit`), `--lr-markdown-code-block-border-color` (default `var(--lr-color-border-subtle)`) and `--lr-markdown-code-block-border-width` (default `0` on the plain fenced block, `var(--lr-border-width-thin)` on the framed block with a header), `--lr-markdown-link-color`, `--lr-markdown-link-hover-color`,
`--lr-markdown-blockquote-border-color`, `--lr-markdown-blockquote-color`,
`--lr-markdown-list-indent`).
`--lr-markdown-max-height` (default `none` — cap on `[part="content"]`'s block size; the
`maxHeight` property sets this token inline) and its code-surface tokens —
`--lr-markdown-code-bg` (default `var(--lr-color-brand-quiet)`, shared by inline `code` and the
fenced `code-block` surface), `--lr-markdown-code-padding`/`--lr-markdown-code-radius` (inline
`code` span padding/radius, defaulting to `var(--lr-size-0-125rem) var(--lr-size-0-3125rem)`/
`calc(var(--lr-radius) * 0.5)`), and `--lr-markdown-code-block-padding`/
`--lr-markdown-code-block-radius` (the fenced `code-block` surface's padding/radius, defaulting to
`var(--lr-space-s) var(--lr-space-m)`/`var(--lr-radius)`), `--lr-markdown-code-block-font-size`/
`--lr-markdown-code-block-line-height` (the fenced code's type, defaulting to
`var(--lr-font-size-sm)`/`var(--lr-line-height-normal)`) — plus `--lr-code-block-tab-size` (default
`2` — tab width inside a rendered fenced or indented `code-block`), with exactly the mechanics
described under `<lr-markdown>` above: the same property name and default that
`<lr-code-block>`/`<lr-code-editor>` read, declared as a `var()` fallback at the point of use rather
than on `:host` so a page- or container-level value reaches it, and carried here in its own right
because this element is a **sibling** of `<lr-code-block>` rather than an ancestor of it. Markdown and standalone code blocks preserve lines and scroll horizontally. `--lr-markdown-font-mono` is the monospace stack used by
rendered code and defaults to `var(--lr-font-mono)`.

**Optional peer deps:** `marked`, `dompurify` (both lazy-loaded, same as `<lr-markdown>`), `katex`
(for `math`). Does _not_ depend on the full `shiki` package's default entry point — only
`shiki/core`, `shiki/engine/javascript` (the default), and
`shiki/themes/github-{light,dark}.mjs`, the same fine-grained subset `<lr-code-block-core>` depends
on.

````ts
import { html } from "lit";
import python from "shiki/langs/python.mjs";
import "@aceshooting/lyra-ui/components/lr-markdown-core.js";

const view = html`<lr-markdown-core
  .content=${"# Report\n\n```python\nprint('hi')\n```\n\n```bash\necho hi\n```"}
  .languages=${{ python, bash: () => import("shiki/langs/bash.mjs") }}
></lr-markdown-core>`;
````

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

The Markdown part set also includes `task-list`, `task-item`, `task-item-checked`,
`task-checkbox`, `table-wrapper`, `code-block-frame`, `code-block-copy-success`,
`code-block-copy-error` and `streaming-tail`. `codeBlockHeader: boolean = false`
(attribute `code-block-header`) enables the code-block header. Successful and
failed writes pass through as `lr-copy` and `lr-copy-error`, carrying the immutable clipboard
outcome, bubbling and composed.

The shared `--lr-markdown-task-checkbox-size` hook defaults to `var(--lr-size-0-875em)` and
keeps the box and list gutter aligned. Header hooks are `--lr-markdown-code-header-bg`
(default `var(--lr-color-surface)`) and `--lr-markdown-code-header-color`
(default `var(--lr-color-text-quiet)`).

**Shared icon-button tokens:** the code-block action buttons read the shared tokens `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color` and `--lr-icon-button-radius`. `--lr-markdown-code-copy-hover-bg` and `--lr-markdown-code-copy-active-bg` set the fenced copy button's hovered and pressed backgrounds. `--lr-markdown-code-copy-hover-color` (default `var(--lr-color-brand)`) and `--lr-markdown-code-copy-active-color` set its glyph color in those states, and `--lr-markdown-code-copy-success-color` / `--lr-markdown-code-copy-error-color` (defaults `var(--lr-color-success)` / `var(--lr-color-danger)`) its copy feedback.

Further custom properties:

- `--lr-markdown-color` (default `inherit`): Text color of the rendered content.
- `--lr-markdown-font-size` (default `inherit`): Font size of the rendered content; headings and code scale from it.
- `--lr-markdown-line-height` (default `var(--lr-line-height-loose)`): Line height of the rendered body text.
- `--lr-markdown-list-gap` (default `var(--lr-markdown-block-gap)`): Space after each list.
- `--lr-markdown-paragraph-gap` (default `var(--lr-markdown-block-gap)`): Space after each paragraph.

## `lr-chat-message`

For the collapse button, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

Customize the appearance with `--lr-chat-message-retry-color`, `--lr-chat-message-retry-border-color` and `--lr-chat-message-retry-hover-bg`.

A role-based message bubble _shell_ for a chat/agent conversation surface. It renders none of the
message content itself — the default slot carries whatever a consumer wants to display (plain text,
a `<lr-markdown>`, a custom template, anything) and this component only supplies the surrounding
chrome: alignment/coloring by `messageRole`, an avatar/badges header row, an optional collapse toggle, an
attachments strip, and a status-aware footer (a live-updating status dot + text, the formatted
`timestamp`, a built-in retry affordance for `status="failed"`, and an `actions` slot for everything
else). No built-in copy button is rendered — slot a copy control into `actions` and fire
`lr-copy` (fulfilled-only frozen `detail: { ok: true, text }`) from it if you want one (matching
`<lr-code-block>`'s copy-affordance contract for anything listening at the conversation-surface
level).

Compose `lr-copy-button` in `actions` with its `value` set to the intended message source. The shell
does not infer that source or write the clipboard itself; the composed control emits success only
after the write fulfills.

**Properties:**

- `messageRole: ChatMessageRole = 'assistant'` (`'user' | 'assistant' | 'system'`, attribute
  `message-role`, reflected) — identifies the author without colliding with the platform `role`
  attribute. The role-owning internal article receives the localized author name directly through
  `aria-label`; a host `aria-label` overrides it by attribute presence (including an explicitly
  empty override). Styling keys off the same reflected `message-role` host attribute; a bare `role="assistant"`
  is never an authoring API.
- `status: ChatMessageStatus = 'sent'` (`'sending' | 'sent' | 'failed' | 'streaming'`, reflected) —
  drives the footer's status dot/text, `status="failed"`'s danger treatment on the bubble, and the
  built-in retry button
- `timestamp?: LyraTimestamp` (`Date | string | number`, attribute: false) — normalizes through the
  ECMAScript TimeClip domain; invalid or throwing input is treated as unset (no timestamp rendered)
- `formatTimestamp?: (date: Date) => string` (attribute: false) — overrides the default
  `hour:minute` (`Intl.DateTimeFormat`, runtime locale) rendering of `timestamp`; a formatter that
  throws, or returns `null`/`undefined`, falls back to the default
- `collapsible: boolean = false` (reflected) — shows the built-in collapse/expand toggle in the header
- `collapsed: boolean = false` (reflected) — whether the message body is hidden; effective whenever
  set, independent of `collapsible` (which only controls whether the toggle button itself is
  rendered) — mirrors `lr-widget`'s identical `collapsible`/`collapsed` pair
- `attachmentsPlacement: ChatMessageAttachmentsPlacement = 'after'` (`'before' | 'after'`,
  attribute `attachments-placement`) — places the `attachments` slot before or after the message
  body; both the visual and reading order follow it.
- `actionsPlacement: ChatMessageActionsPlacement = 'inside'` (`'inside' | 'outside'`, attribute
  `actions-placement`, reflected) — `'outside'` renders the `actions` slot's content as a sibling
  immediately after `[part="bubble"]` instead of nested inside `[part="footer"]`'s own
  padding/background box, for an action row that must sit visually outside the bubble's chrome.
  `ChatMessageActionsPosition` remains exported as the same union.
- `messageId: string = ''` (attribute `message-id`, reflected) — optional stable application id,
  included in `lr-message-retry` detail. The built-in retry control is named from the localized
  author role via `conversationActionWithTitle` (never `messageId`).
- `avatarPlacement: ChatMessageAvatarPlacement = 'top'` (`'top' | 'start' | 'end'`, attribute
  `avatar-placement`, reflected) — `'top'` keeps `[part="avatar"]` in the header row above the body;
  `'start'`/`'end'` move it into its own column of `[part="bubble"]` beside the body at the inline
  start/end (mirrored under RTL). When the message has both an avatar and a visible header, the
  badges and collapse toggle align to the avatar's block midpoint. Any other value behaves as
  `'top'`.
- `announceStatus: boolean = true` (attribute `announce-status`, reflected; `announce-status="false"`
  in markup turns it off) — whether status transitions are announced through the shared live region
  (see "Accessibility of `status`" below). Off, neither the failure nor the streaming-complete
  announcement fires; the visible `[part="status-text"]` is unchanged. Use it when the application
  announces each finished reply with its own text.

**Events:** `lr-message-retry` (`detail: { messageId?: string }`; fired by the built-in retry button,
only rendered when `status="failed"`). `lr-toggle-request` is cancelable and carries
`{ expanded: boolean }` (`ChatMessageToggleDetail`) — `expanded` is the proposed state; preventing
it vetoes the built-in collapse/expand transaction. `lr-toggle` carries that same detail after the
accepted state is committed.

**Slots:** default (the message body), `avatar` (an avatar/icon for the message author), `badges`
(small status/metric chips — e.g. token count, latency, model name — entirely app-supplied), `actions`
(action controls such as copy/retry, rendered at the end of the footer), `attachments` (file/image
attachment chips, rendered below the message body), `failure` (only meaningful while
`status="failed"`: host-supplied content — typically a `role="alert"` banner plus its own retry
control — that replaces the built-in status text, retry button, and live-region announcement
entirely; unset, `status="failed"` renders the built-in status text and retry button)

**CSS parts:** `bubble`, `header` (hidden entirely when nothing is in it), `avatar`, `badges`,
`collapse-button` (only rendered when `collapsible`; named by the constant `toggleMessage` string,
`Toggle message`, while `aria-expanded` reports the state), `body` (hidden while `collapsed`),
`attachments`, `footer` (hidden entirely when nothing is in it), `status-indicator` (a small
decorative `aria-hidden` dot, absent while `status="sent"`), `status-text` (the visible text twin of
`status-indicator`), `timestamp`, `retry-button` (only rendered when `status="failed"` and the
`failure` slot is empty), `actions` (rendered inside the footer by default; a sibling immediately
after `bubble` when `actions-placement="outside"`), `failure` (`display: contents` wrapper for the
`failure` slot; contributes no box when the slot is empty)

**Themeable custom properties:** `--lr-chat-message-max-width` (default `80%` — the bubble's max
inline size; component-specific, no shared width token exists), `--lr-chat-message-width` (default
`auto` — the bubble's inline size; `fit-content` shrinks each bubble to its content, still capped by
`--lr-chat-message-max-width` and still aligned to its role's side, so a one-word user message renders
a compact end-aligned bubble), four role-scoped bubble color properties:

- `--lr-chat-message-bubble-bg` (default `var(--lr-color-surface)`) — bubble fill for every role
  except `user`.
- `--lr-chat-message-bubble-color` (default `var(--lr-color-text)`) — bubble text color for those
  same roles.
- `--lr-chat-message-user-bubble-bg` (default `var(--lr-color-brand-quiet)`) — bubble fill for
  `message-role="user"`.
- `--lr-chat-message-user-bubble-color` (default `var(--lr-color-text)`) — bubble text color for
  `message-role="user"`.

Prefer these over re-pointing the shared token a default happens to reference.
`[part='collapse-button']` reads the shared `--lr-icon-button-*` tokens (`bg`, `color`, `radius` and
their `-hover`/`-active` states) first. Overriding
`--lr-color-surface-raised` on the host also retints `[part='collapse-button']:hover` within this same
component, and which shared token backs each role's fill is not a stable contract — it changed
between 4.x and 5.0.0, which silently turned one consumer's inner-surface scrim into the whole
bubble (near-black text on `rgba(0,0,0,0.22)`, visible only by eye). These four are that stable
contract.

Three border properties cover every role:

- `--lr-chat-message-bubble-border-width` (default `var(--lr-border-width-thin)`) — the border width
  for every role and status; `0` removes the border everywhere.
- `--lr-chat-message-bubble-border-color` (default `var(--lr-color-border-subtle)`) — the border
  color for every role except `user`.
- `--lr-chat-message-user-bubble-border-color` (default `transparent`) — the border color for
  `message-role="user"`.

`status="failed"`/`"streaming"` keep painting their own `--lr-chat-message-failed-border-color` /
`--lr-chat-message-streaming-border-color` over a recolored resting border.

```html
<!-- Plain-text assistant reply with a side avatar: no border, no fill -->
<lr-chat-message
  message-role="assistant"
  avatar-placement="start"
  style="--lr-chat-message-bubble-border-width: 0; --lr-chat-message-bubble-bg: transparent;"
>
  <span slot="avatar" aria-hidden="true">A</span>
  Reply text
</lr-chat-message>
```

Two matching geometry properties cover the bubble's box:

- `--lr-chat-message-bubble-padding` (default `var(--lr-space-m)`) — the bubble's padding.
- `--lr-chat-message-bubble-radius` (default `var(--lr-radius)`) — the bubble's corner radius.
  Bubble-only by design: `[part='collapse-button']` and `[part='retry-button']` keep reading the
  shared `--lr-radius`, so a rounder bubble never desyncs those controls from the rest of the
  library.
- `--lr-chat-message-user-bubble-padding` and `--lr-chat-message-user-bubble-radius` override those
  values for user messages. `--lr-chat-message-assistant-bubble-padding` and
  `--lr-chat-message-assistant-bubble-radius` apply to assistant messages.
  `--lr-chat-message-system-bubble-padding` and `--lr-chat-message-system-bubble-radius` apply to
  system messages. Each falls back to the matching shared bubble property.

**Prefer these to a `::part(bubble)` padding/radius override.** A consumer `::part()` rule wins only
for the CSS properties it actually declares; changing padding or radius does not erase unrelated
role/status colors or borders. The named hooks are the stable, narrow geometry contract and can be
set once above a whole transcript. They are consumed as inline `var()` fallbacks rather than
declared on `:host`, so the host cannot shadow an inherited value.

Plus shared tokens `--lr-space-xs/-m`, `--lr-color-border-subtle`, `--lr-color-surface`,
`--lr-color-brand-quiet`, `--lr-color-brand`, `--lr-color-text-quiet`, `--lr-color-danger`,
`--lr-color-danger-quiet`, `--lr-radius`, `--lr-icon-button-size`, `--lr-focus-ring-*`,
`--lr-transition-interactive`, and `--lr-transition-ambient` (default `1.8s ease-in-out`) — the
streaming-indicator pulse animation's cycle, the same shared compound token
`<lr-typing-indicator>` uses.

`[part=bubble]`'s background resolves through `--lr-color-surface`. If your own panel/container
background already maps to that same token, override `[part=bubble]`'s background explicitly (e.g.
via `::part(bubble)`) so message bubbles stay visually distinct from the surrounding panel.

> Retheming a bubble from outside `<lr-chat-message>` (e.g. per-thread or per-role colors)?
> Set `--lr-theme-*` on the ancestor wrapper, not `--lr-*` directly — see `llms/shared.md`'s
> "Theming and design tokens" section for why a `--lr-*` override on a wrapper only reaches that
> wrapper's _direct_ children, not a nested `<lr-*>` host's shadow DOM.

**Optional peer deps:** none. The status-transition announcements described below go through the
document's shared live region; no element is rendered per message.

```html
<lr-chat-message message-role="assistant" status="streaming">
  <span slot="avatar">🤖</span>
  <span slot="badges">gpt-5.4 · 1.2s</span>
  <lr-markdown content="Here's what I found…"></lr-markdown>
  <button slot="actions">Copy</button>
</lr-chat-message>
<script>
  document
    .querySelector("lr-chat-message")
    .addEventListener("lr-message-retry", () => resend());
</script>
```

Accessibility of `status`: the current status is always available as plain visible text
(`[part="status-text"]`), never color alone. A transition _to_ `"failed"`, or _from_ `"streaming"` to
`"sent"` (a stream finishing), is additionally announced through the document's shared live region —
`"failed"` announces assertively (`"Message failed to send."`), a streaming→sent completion announces
politely (`"Message complete."`) — so a screen-reader user not currently focused on this message
still learns about it. No other status transition is announced (e.g. `streaming`→`sending`, or
`sending`→`sent` without having passed through `streaming`, produce no announcement).
`announce-status="false"` (`announceStatus = false`) turns off both announcements.

**Known gotchas:**

- mounting a message with `status="failed"` (or any other non-`"sent"` status) already set does
  **not** announce anything — only a genuine _later_ transition (`changed.get('status') !==
undefined`, i.e. not the very first update) triggers the live-region announcement.
- `lr-message-retry` carries `{ messageId?: string }`; the field is the component's `messageId` when set,
  and is omitted otherwise.
- the header/footer/avatar/badges/attachments/actions wrappers are shown/hidden via the `hidden`
  attribute, not conditional templating. Slot presence is tracked by `SlotPresenceController`
  (seeded from light-DOM children on first browser update and refreshed on `slotchange` and light-DOM
  mutations), while `failure` suppresses the built-in failed UI only once slot presence is resolved.
- `messageRole` reflects as `message-role`, which is also the host selector used by component
  styling. Never use `[role="user"]` as author state.

**Additional API surface:**

- `--lr-chat-message-system-color` — System-message text color. Default: `var(--lr-color-text-quiet)`.
- `--lr-chat-message-streaming-border-color` — Streaming bubble border. Default: `var(--lr-color-brand)`.
- `--lr-chat-message-failed-border-color` — Failed bubble border. Default: `var(--lr-color-danger)`.
- `--lr-chat-message-failed-bg` — Failed bubble fill. Default: `var(--lr-color-danger-quiet)`.
- `--lr-chat-message-failed-color` — Failed bubble text color, for every role. Default:
  `var(--lr-color-text)`. It pairs with `--lr-chat-message-failed-bg`, so a light role text color
  (e.g. white `--lr-chat-message-user-bubble-color` on a dark brand fill) never lands on the pale
  failed fill; restyle both together.
- `--lr-chat-message-footer-color` — Default footer text. Default: `var(--lr-color-text-quiet)`.
- `--lr-chat-message-user-footer-color` — User-message footer text. Default: `var(--lr-color-text)`.
- `--lr-chat-message-failed-footer-color` — Failed-message footer text. Default: `var(--lr-color-danger)`.
- `--lr-chat-message-indicator-color` — Default status indicator. Default: `var(--lr-color-text-quiet)`.
- `--lr-chat-message-streaming-indicator-color` — Streaming indicator. Default: `var(--lr-color-brand)`.
- `--lr-chat-message-failed-indicator-color` — Failed indicator. Default: `var(--lr-color-danger)`.
- `--lr-chat-message-failed-status-color` — Failed status text. Default: `var(--lr-color-danger)`.

---

## `lr-typing-indicator`

A purely presentational "assistant is responding" presence cue — no events, no interactivity. A
consumer mounts it while a response is being generated and removes (or hides) it once real content
arrives. Three visual variants share one component rather than three separate tags, since callers
pick between them along a single axis (how the surrounding surface wants the cue to read) and
nothing else about the component differs: `dots` (default, three dots with a staggered bounce — the
classic "typing…" affordance for a standalone status line), `pulse` (a single breathing dot, a
quieter cue for a tight space, e.g. next to an avatar), `cursor` (a blinking vertical bar, meant to
sit inline at the tail end of streamed text still being appended to).

Removing `label` restores the localized thinking name while preserving an explicit host
`aria-label`. Later label assignments remain reactive.

`label-placement="after"` additionally renders `label` (or its localized "Thinking…" fallback)
visibly next to the animated shape, in a new `part="label"` element, mirroring `<lr-spinner>`'s own
`labelPlacement` vocabulary. The default, `"none"`, is screen-reader-only rendering: a single `.sr-only` text node, no
visible twin. That visible `part="label"` node is itself `aria-hidden="true"`: the host's own
`aria-label` already carries the identical string as the accessible name, so the visible copy is
never exposed as a second, redundant accessibility-tree node for the same text.

**Properties:**

- `shape: TypingIndicatorShape = 'dots'` (`'dots' | 'pulse' | 'cursor'`, reflected)
- `label: string = ''` — caller-supplied accessible name. Empty or whitespace-only values use the
  localized “Thinking…” fallback; an explicit host `aria-label`, including `aria-label=""`, wins.
  The status is not re-announced on every animation frame, only on mount and on later label changes
- `labelPlacement: TypingIndicatorLabelPlacement = 'none'` (`'none' | 'after'`, attribute
  `label-placement`, reflected) — where the accessible label renders. `'none'` (default) keeps
  `label` screen-reader-only. `'after'` also renders it visibly next to the animated shape.
- `size: TypingIndicatorSize = 'm'` (reflected) — visual size on the library-wide ladder;
  `TypingIndicatorSize` is an alias of the shared `LyraSize`, so it accepts `2xs`/`xs`/`s`/`m`/`l`/
  `xl` plus the `small`/`medium`/`large` spellings of `s`/`m`/`l`. A presence cue has three usefully
  distinguishable sizes rather than six, so the ladder renders as three tiers: `2xs`/`xs`/`s`/
  `small` are compact (for dense layouts, e.g. inline with a message bubble), `m`/`medium` is the
  default standalone status-line size, and `l`/`large`/`xl` are roomy. Every accepted value matches a
  rule — none is silently inert

**Events:** none — purely presentational.

**Slots:** none.

**CSS parts:** `base` (the decorative, `aria-hidden`, wrapper around the animated shape), `dot`
(each of the three dots in the `dots` variant), `pulse` (the single pulsing dot in the `pulse`
variant), `cursor` (the blinking bar in the `cursor` variant), `label` (the visible, `aria-hidden`,
label, rendered only while `label-placement="after"`)

**Themeable custom properties:** `--lr-typing-indicator-dot-size` (default `var(--lr-space-s)`, i.e.
`0.5rem`; `0.375rem` on the compact tier, `var(--lr-space-m)` on the roomy one),
`--lr-typing-indicator-gap` (default `var(--lr-space-xs)`, i.e. `0.25rem`; `0.1875rem` compact,
`var(--lr-space-s)` roomy),
`--lr-inline-cursor-width` (shared inline-cursor hook; default `var(--lr-size-0-125rem)`, compact
`0.09375rem`, roomy `0.1875rem`), `--lr-inline-cursor-height` (shared inline-cursor hook; default
`var(--lr-size-1em)`, unaffected by `size`),
`--lr-typing-indicator-dot-stagger-1` (default `600ms`, second dot),
`--lr-typing-indicator-dot-stagger-2` (default `1200ms`, third dot), and
`--lr-typing-indicator-duration` (default `var(--lr-transition-ambient)`, i.e. `1.8s ease-in-out`) —
the compound duration/timing-function token every variant uses as its animation cycle.
`--lr-typing-indicator-duration` is a dedicated alias: it defaults to the library-wide
`--lr-transition-ambient` token (shared by every other ambient-looping component), but overriding
it retimes only this component, leaving `--lr-transition-ambient` itself — and anything else keyed
off it — untouched.

**Optional peer deps:** none.

```html
<lr-typing-indicator label="Assistant is responding…"></lr-typing-indicator>
<lr-typing-indicator
  label-placement="after"
  label="Assistant is responding…"
></lr-typing-indicator>
<lr-typing-indicator shape="pulse" size="s"></lr-typing-indicator>
<lr-typing-indicator shape="cursor"></lr-typing-indicator>
<lr-typing-indicator
  style="--lr-typing-indicator-duration: 900ms ease-in-out; --lr-typing-indicator-dot-stagger-1: 300ms; --lr-typing-indicator-dot-stagger-2: 600ms"
></lr-typing-indicator>
```

Accessibility: since this indicator typically mounts and unmounts around a real generation lifecycle
(appears when a response starts, disappears once one arrives), it announces its label once per
mount (and again when `label` changes) through the document's shared polite announcement sink — a
live region that already exists before the text arrives. `role="status"` plus an accessible name
derived from `label` is set both as `aria-label` on the host _and_ as a visually-hidden text node
(`.sr-only`) in the shadow tree, so the name survives even if only one of the two is picked up by a
given assistive-tech/browser pairing. The animated shape itself is `aria-hidden="true"` — it's
decorative; `label` is the entire accessible content, nothing narrates individual animation frames.

**Known gotchas:**

- under `prefers-reduced-motion: reduce`, every variant collapses to its plain, fully-visible resting
  state (`opacity: 1`, no transform, `animation: none !important`) rather than freezing on whatever
  frame the animation happened to be on — notably relevant for `cursor`, which would otherwise risk
  freezing on its invisible ("off") blink half. An application motion preference
  (`data-lr-motion="reduce"` from `preferences.css`) leaves the same fully-visible resting state,
  and under `forced-colors: active` every shape paints in the system `CanvasText` colour.
- `--lr-typing-indicator-duration` (like the `--lr-transition-ambient` token it aliases by default) is a
  compound `duration timing-function` value and cannot be divided with `calc()`. When retiming it,
  override both stagger properties alongside it to preserve the default one-third/two-thirds dot
  phasing, as shown above.
- the compact tier (`2xs`/`xs`/`s`/`small`) shrinks the dot size, gap, and cursor width, but **not**
  `--lr-inline-cursor-height` (still `1em` at any size) — the cursor bar's height is meant to track
  surrounding text size via `1em`, not the component's own `size` property.
- the six-step ladder collapses onto three rendered tiers here, so `2xs` and `s` look identical, as
  do `l` and `xl`. That is deliberate: six distinguishable dot diameters do not exist inside a `1em`
  line box, and accepting a value no selector matches would leave it quietly rendering at the
  default tier.

---

## `lr-chat-composer`

Whitespace-only name overrides use the same fallback as an omitted name.

Plain Enter submits once per keypress. Browser shortcuts, Shift+Enter and IME composition keep their native behavior. The selection accessors return `null` before the textarea is available.

The message input for a chat/agent conversation surface: an auto-resizing `<textarea>` plus a
built-in send/stop button. Deliberately no label/hint/error chrome — a composite chat-input
control, not a labeled form field; wrap it in your own layout for that context. **Form-associated**
via the shared `FormAssociated` mixin (same shape as
`<lr-date-input>`) — `name: string = ''`, `value: string = ''`, `disabled: boolean = false`
(reflected), `required: boolean = false` (reflected) are all inherited, along with
`defaultValue: string = ''`, `customError: string | null = null` (`custom-error`), readonly
`effectiveDisabled: boolean`, `form: HTMLFormElement | null = null`, readonly `labels: NodeList`,
`validity: ValidityState`, `validationMessage: string`, and `willValidate: boolean`, plus
`getForm()`, `checkValidity()`/`reportValidity()`, and `setCustomValidity()`, so it participates in
native `<form>` submission/validation/reset like any other text control.

The inner textarea mirrors `required` through native `required`/`aria-required`. Its
`aria-invalid` remains false until the textarea has been blurred, then follows the host's
`ElementInternals` validity as `value` or `required` changes. Calling `reportValidity()` or attempting submission also
reveals the invalid state. A direct `checkValidity()` keeps the field pristine, and `form.reset()`
clears the touched presentation. A disabled composer, also one in a disabled fieldset, matches
`:state(disabled)` and, like a read-only one, reports no `aria-invalid="true"` for a custom error it keeps.

**Properties (own):**

- `placeholder: string = ''`
- `minRows: number = 1` (attribute `min-rows`) — floored to `1` at render time
- `maxRows: number = 8` (attribute `max-rows`) — floored to at least `minRows`.
  An empty draft stays at `minRows` even when its placeholder wraps.
- `status: ChatComposerStatus = 'idle'` (reflected) — `'idle' | 'sending' | 'streaming'`; drives the
  built-in button's icon/label (send vs. stop) and whether Enter still submits. Invalid direct or
  attribute values normalize and reflect as `idle`.
- `frame: ChatComposerFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`; `ChatComposerFrame` is an alias of the shared `LyraFrame`).
  `'plain'` drops `[part="base"]`'s border, background, padding and corner radius so a composer
  docked inside a chat panel, dialog footer or toolbar that already draws its own border doesn't
  double it. Named `frame`, not `appearance`: `appearance` is the library's vocabulary for how a
  _control fills itself_, and one property name cannot mean both. The focus affordance is swapped,
  not dropped — see **Known gotchas**
- `actionsLayout: ChatComposerActionsLayout = 'inline'` (reflected, attribute `actions-layout`) —
  `'inline' | 'stacked' | 'below'`. `'inline'` (the default) keeps a single flex row.
  `'stacked'` arranges the `start` and `end` action slots as a compact one-column rail (`start`
  above `end`) beside a `textarea` that spans both rows — for a multi-row composer (a taller
  `min-rows`) where stretching the action buttons across the row's full height would otherwise look
  wrong. `'below'` gives the `textarea` its own full-width line and puts `start` and `end` on one
  row beneath it, `start` at the inline start and `end` at the inline end (also while `start` is
  empty; mirrored under RTL) — the usual phone-width chat input with attach buttons. `min-rows`/
  `max-rows` growth and inner scrolling are unchanged in every layout. Layout
  only; slot content, empty-slot hiding and the built-in button are unchanged. Invalid direct or
  attribute values normalize and reflect as `'inline'`.
- `toolbarPlacement: ChatComposerToolbarPlacement = 'above'` (reflected, attribute
  `toolbar-placement`) — `'above' | 'actions'`. By default the toolbar remains above attachments
  and the input row. With `actionsLayout='below'`, `'actions'` places it between `start` and `end`
  below the textarea, while attachments stay above the textarea. Inline and stacked layouts retain
  the upper toolbar. Bottom controls use native Tab order: textarea, start, toolbar, end; callers
  own keyboard behavior inside their toolbar controls. Long toolbar content stays in a bounded
  wrapping/scrolling region so start and send remain visible at narrow widths and in RTL. Live
  placement changes retain the textarea, draft, selection and focused caller controls. Invalid or
  removed placement values normalize and reflect as `'above'`.
- `toolbarAlign: ChatComposerToolbarAlign = 'start'` (attribute `toolbar-align`, reflected) —
  `'start' | 'end'` for the bottom toolbar. With `actions-layout="below"` and
  `toolbar-placement="actions"`, `end` places the toolbar next to the end actions in either
  writing direction. Wrapping, horizontal scrolling, and Tab order are preserved. Invalid or
  removed values reset to `'start'`.
- `withoutEnterSubmit: boolean = false` (reflected, attribute `without-enter-submit`) — when set,
  Enter always inserts a newline instead of submitting.
- `submitDisabled: boolean = false` (reflected, attribute `submit-disabled`) — consumer-controlled
  validation gate; while idle, disables the built-in Send button and suppresses Enter/click
  submission without disabling the textarea or a busy-state Stop action
- `withoutStop: boolean = false` (reflected, attribute `without-stop`) — when set, busy states keep
  a disabled Send button instead of exposing a Stop action.
- `readOnly: boolean = false` (attribute `readonly`, reflected) — native read-only editing state;
  intrinsic required/length constraints are barred while set
- `minLength?: number` (attribute `minlength`) and `maxLength?: number` (attribute `maxlength`) —
  forwarded native text-length constraints; invalid/unset values impose no bound
- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the internal textarea;
  wins over placeholder and the localized composer label. A host `aria-describedby` describes it.
- `spellcheck: boolean = true` — forwarded to the internal `<textarea>`
- `autocapitalize: string = ''` — forwarded to the internal `<textarea>`; empty omits the attribute
- `autocorrect: boolean = true` — forwarded to the internal `<textarea>` and reflected canonically
  as `autocorrect="on"|"off"`; JavaScript writes also accept legacy `'off'`/`'false'` strings
- `wrap: 'hard' | 'soft' | 'off' = 'soft'`, `autocomplete: string = ''`, `inputMode: string = ''`
  (attribute `inputmode`), and `enterKeyHint: string = ''` (attribute `enterkeyhint`) — forwarded to
  the native textarea
- `input: HTMLTextAreaElement | null` — readonly reference to the rendered native textarea
- `selectionStart: number | null`, `selectionEnd: number | null`, and `selectionDirection:
'forward' | 'backward' | 'none' | null` — native selection getters/setters

**Methods (own):** `focus(options?)`, `blur()`, `select()`, `setSelectionRange()`, and
`setRangeText()` forward to the textarea; `click()` focuses it when the composer is not effectively
disabled. Selection methods are safe to call before the textarea renders.
`setRangeText()` synchronizes reactive/form value and auto-sizing.
`checkValidity()`/`reportValidity()` remain inherited; `resetValidity()` clears consumer custom
validity and recomputes the current intrinsic constraints.

**Events:**

- `input` / `change` — one realm-correct native event relayed from the textarea per native edit or
  commit; `focus` / `blur` similarly preserve `relatedTarget`
- `lr-input` (`detail: { value }`) — fired on every user-driven edit of the textarea, not a
  programmatic `.value` assignment
- `lr-change` (`detail: { value }`) — paired with the native `change` event
- `lr-submit` (`detail: { value }`) — fired by Enter (unless `without-enter-submit`) or the built-in
  button while `status="idle"` and `submitDisabled` is false. `detail.value` is always the exact, untrimmed current value;
  trimming is left to the consumer. Submitting does **not** clear `value`
- `lr-stop` (no detail) — fired by the built-in button while `status` is `"sending"` or
  `"streaming"`
- `lr-invalid` (no detail) — one bubbling/composed, cancelable alias when native validity fails;
  preventing it also prevents the native `invalid` event that produced it

**Slots:** `toolbar` (auxiliary controls, e.g. a model or provider picker, rendered inside the
frame above the chips tray and input row by default, or between start/end below the textarea with
`toolbar-placement="actions"` and `actions-layout="below"`, sharing `[part="base"]`'s
`:focus-within` affordance),
`start` (content at the logical start of the input/action layout, e.g. an attach-file trigger button), `end` (overrides the
built-in send/stop button entirely when it has assigned content), `chips` (an attachment tray
rendered above the input row).

**CSS parts:** `base`, `toolbar`, `chips`, `row`, `start`, `textarea`, `end`, `send-glyph`,
`stop-glyph`, `action-button`

**Themeable custom properties:** `--lr-chat-composer-busy-bg` (default `var(--lr-color-text-quiet)`)
— `[part="action-button"]`'s background while `status` is `"sending"` or `"streaming"` (the busy/stop
treatment). Scoped separately from the shared `--lr-color-text-quiet` token, which
`[part="textarea"]`'s placeholder color also reads — overriding this cssprop recolors only the busy
button, not the placeholder too (the same shared-token-collision fix `<lr-chat-message>`'s own
user-bubble background pair documents). `--lr-chat-composer-bg` (default
`var(--lr-color-surface)`), `--lr-chat-composer-border-color` (default `var(--lr-color-border)`) and
`--lr-chat-composer-radius` (default `var(--lr-radius)`) retune `[part="base"]`'s card chrome so a
composer docked into a themed panel can match it. `--lr-chat-composer-padding` defaults to
`var(--lr-space-s)` and `frame="plain"` sets the padding to zero.
`--lr-chat-composer-gap` (default `var(--lr-space-xs)`) spaces visible sections stacked inside
`base`, including the toolbar when it sits above the draft.
`--lr-chat-composer-chips-gap` (default `var(--lr-space-xs)`) sets the CSS gap inside the chips
tray. Set it to `var(--lr-space-2xs)` to compact attachments, or supply two values for the gap
between wrapped chip rows and the gap between chips on a row. Toolbar items use
`var(--lr-space-xs)` in both toolbar placements. Spacing inside the draft and action row follows
its own layout. `--lr-chat-composer-focus-shadow`
(default `inset 0 calc(-1 * var(--lr-focus-ring-width)) 0 0 var(--lr-focus-ring-color)`) is the
`frame="plain"` focus underline painted on `[part="base"]:focus-within` — override it to reshape the
underline, or set it to `none` to cede focus chrome entirely to a wrapper you draw yourself. The focused card uses `--lr-chat-composer-focus-border-color`, which defaults to `var(--lr-color-brand)`.
`frame="plain"` removes the border, radius and fill outright. Plus shared tokens
`--lr-space-xs`, `--lr-space-s`,
`--lr-color-border`, `--lr-color-surface`, `--lr-color-brand`, `--lr-color-on-brand`,
`--lr-color-text-quiet`, `--lr-radius`, `--lr-icon-button-size`, `--lr-transition-fast`,
`--lr-opacity-disabled`, `--lr-focus-ring-width`, `--lr-focus-ring-color`, `--lr-focus-ring-offset`.

`--lr-chat-composer-shadow` (default `none`) styles the card in both resting and focused states.
The plain frame uses its separate focus underline. For the built-in action button,
`--lr-chat-composer-action-bg` and `--lr-chat-composer-action-color` default to brand and on-brand
colors for Send. `--lr-chat-composer-busy-color` (on-brand) pairs with `--lr-chat-composer-busy-bg`
for Stop. `--lr-chat-composer-action-radius` defaults to `--lr-radius` and
`--lr-chat-composer-action-size` defaults to automatic sizing with the shared icon-button minimum.
Both apply to Send and Stop. `--lr-chat-composer-send-glyph-offset-inline` and
`--lr-chat-composer-send-glyph-offset-block` (both default `0`) optically nudge the send glyph, for
example to centre the paper plane in a round button; the inline offset is logical (positive moves
toward the inline end) and mirrors with the glyph in RTL, so no `:dir(rtl)` rule is needed. `--lr-chat-composer-action-hover-bg` and
`--lr-chat-composer-action-active-bg` default to a tint of the current action fill. The
`--lr-chat-composer-action-hover-color`, `--lr-chat-composer-action-active-color`,
`--lr-chat-composer-action-disabled-bg`, and `--lr-chat-composer-action-disabled-color` overrides
default to the current action paint. Disabled buttons keep their opacity treatment.

**Optional peer deps:** none.

```html
<lr-chat-composer
  id="composer"
  name="message"
  placeholder="Message the assistant…"
  min-rows="1"
  max-rows="8"
></lr-chat-composer>
<script type="module">
  const composer = document.getElementById("composer");
  composer.addEventListener("lr-submit", (e) => {
    sendMessage(e.detail.value);
    composer.value = ""; // the composer never clears itself
    composer.status = "sending";
  });
  composer.addEventListener("lr-stop", () => stopGeneration());
</script>
```

Auto-resize (`resizeTextarea()`) reads the textarea's own _computed_ line-height/padding/border at
call time rather than assuming a fixed px-per-row constant, so it stays correct under a consumer's
own font-size/line-height overrides; it grows between `min-rows` and `max-rows`, then switches to
internal scrolling (`overflow-y: auto`) past `max-rows`. A `ResizeObserver` on the textarea itself
also re-runs this fit (one animation frame later, to avoid a `ResizeObserver`-loop console error)
whenever the textarea's own _width_ changes — a sidebar collapsing, a responsive breakpoint, a
window resize — even though `value`/`min-rows`/`max-rows` never did, since the same text now wraps
across a different number of lines. Enter-to-send only fires while
`without-enter-submit` is unset (the default): plain Enter submits and prevents the default newline;
Shift+Enter always inserts a newline regardless of `without-enter-submit`; an IME composition step
(checked via `isComposing`, with `keyCode === 229` as a defense-in-depth fallback for browsers that
report `isComposing` inconsistently) is never treated as a submit trigger; and while `status` isn't
`"idle"`, Enter is left alone to insert a newline instead of resubmitting — the textarea itself is
**not** auto-disabled during `sending`/`streaming`, so a user can keep composing their next message
while a previous one is in flight. While idle, `submitDisabled` suppresses Enter/click submission
and disables only the built-in Send button; editing and busy-state Stop behavior remain available.

**Known gotchas:**

- `lr-submit` never clears `value` — the consumer must clear it once a submission is actually
  accepted, so a failed send can leave the text in place for retry.
- While `status !== 'idle'`, only the built-in button's behavior changes (it emits `lr-stop`
  instead of `lr-submit`); the textarea keeps accepting input and Enter keeps inserting newlines
  rather than being blocked.
- Auto-resize requires a concrete, unitless `line-height` on the textarea (the component sets
  `line-height: 1.5` in its own styles) — the UA default of `normal` has no single resolved px
  figure to measure rows against, so overriding `line-height` to a keyword breaks row sizing.
- The `end` slot fully replaces the built-in action button rather than rendering alongside it —
  once it has assigned content, the library's send/stop icon, its `aria-label`, and its
  `status`-driven busy styling all disappear, so a custom end control needs its own send/stop
  handling.
- `[part="toolbar"]`/`[part="chips"]`/`[part="start"]` are hidden via a JS-tracked `[hidden]`
  attribute rather than a CSS `:empty` selector, because each always contains a literal `<slot>`
  child regardless of assigned content.
- Under `frame="card"` the only focus affordance is a border-color shift on `[part="base"]`
  (the internal `<textarea>` sets `outline: none`). `frame="plain"` removes that border, so it
  swaps in a different affordance rather than losing focus visibility: an underline across the whole
  input row, drawn as an inset `box-shadow` from `--lr-focus-ring-width`/`--lr-focus-ring-color`,
  reachable as one unit through `--lr-chat-composer-focus-shadow`, so it costs no layout. If you
  restyle `[part="base"]` under `plain` and want to draw your own focus cue instead (e.g. on a
  wrapper you place the composer inside), set `--lr-chat-composer-focus-shadow: none` rather than
  fighting the default with a higher-specificity override.
- `actions-layout="stacked"` and `actions-layout="below"` only change `[part="row"]`'s layout (a
  CSS grid instead of a flex row); they do not change which slot content is hidden or when the
  built-in button replaces `end`. `reservations.css` reserves the taller resting footprint of
  `below` (for the default `min-rows="1"`) before upgrade, so no `::part(row)` grid or hand-written
  reservation is needed.

---

## `lr-stream-status`

The interrupted state’s Resume control accepts the shared `--lr-button-*` tokens and exposes the operable button through `::part(resume)`.

A compact status indicator for a single streaming connection (SSE, WebSocket, long-poll, …), with
built-in heartbeat-aware stall detection. First-party invention (no Web Awesome equivalent). The
host drives `connectionState` for `idle`/`connecting`/`streaming`/`interrupted`, and calls the imperative
`recordActivity()` method on every _semantic_ frame received while streaming — a real content
chunk, never a transport-level keep-alive ping. This component has no payload-inspection logic of
its own: "ignore heartbeats" is entirely call-site discipline, which is exactly why a connection
that's only sending keep-alives (no real content) for longer than `stall-threshold-ms` correctly
reads as stalled.

**Properties:**

- `connectionState: StreamConnectionState = 'idle'` (attribute `connection-state`, reflected) —
  host-owned transport state (`'idle' | 'connecting' | 'streaming' | 'interrupted'`). Invalid attribute or property
  writes normalize to `idle`.
- `phase: StreamStatusPhase` (readonly) — effective state: `connectionState`, or component-owned
  `'stalled'` while an active stream has exceeded its inactivity threshold
- `stallThresholdMs: number = 10000` (attribute `stall-threshold-ms`) — how long `phase` may stay
  `'streaming'` with no `recordActivity()` call before the component auto-transitions to
  `'stalled'`. A non-finite or `<= 0` value disables the stall timer entirely (arming becomes a
  no-op, so the phase will never auto-stall). Changing this value while already `'streaming'`
  re-arms the timer immediately against the new value, rather than waiting for the next
  `recordActivity()` call or phase change.

- `resumable: boolean = false` — shows a built-in resume action only while interrupted.
- `disabled: boolean = false` — disables that resume action.

An interrupted connection disarms the stall timer. `lr-resume` (`detail: null`, bubbling and
composed) requests host-managed resume; the component never reconnects or changes state in response
to the click. The host must update `connectionState` after handling the request; a focused resume
button hands focus to the `base` container as it unmounts.

**Methods:**

- `recordActivity(): void` — call on every semantic (non-heartbeat) frame received while
  streaming.
  - While `phase === 'streaming'`: (re)arms the stall timer, pushing the stall deadline
    `stallThresholdMs` further out.
  - While `phase === 'stalled'`: recovers — the effective phase becomes `'streaming'` again (firing
    `lr-recover` and arming the timer fresh, via the same transition handling a direct host
    transport transition would also go through).
  - While `phase` is `'idle'`, `'connecting'`, or `'interrupted'`: a no-op. Safe to call defensively before formally
    flipping to `'streaming'`; it never throws or starts a timer early.
- `markStalled(): void` — installs the component-owned stalled override for an active streaming
  connection; no-op in other transport states or when already stalled

**Events:** `lr-stall` (`detail: null`) — fires whenever the effective phase transitions into
`'stalled'`, whether timer-driven or via `markStalled()`. `lr-recover` (`detail: null`) — fires
whenever the effective phase transitions out of `'stalled'`, whether via `recordActivity()` or a
host transport transition. Neither fires for a same-value
reassignment, and neither fires for whatever phase the element happens to _mount_ with — only a
later change counts as a transition.
`lr-resume` (`detail: null`) requests host-managed resume of an interrupted, resumable connection; it does not resume transport itself.
**Slots:** default (custom copy shown only while the readonly `phase` is `'stalled'`, e.g. "Taking longer than
usual…" — falls back to a built-in default message when nothing is slotted), `actions` (a
stop/retry button row; always present in the template regardless of `phase` — its wrapper's
visibility is driven purely by whether anything is slotted into it, not by `phase`)

**CSS parts:** `base`, `indicator`, `phase` (persistent localized effective-state text), `message`,
`actions`, `resume` (built-in interrupted resume button)

**Themeable custom properties:** `--lr-color-text-quiet` (idle dot color),
`--lr-color-brand` (connecting/streaming dot color), `--lr-color-warning` (stalled/interrupted dot color,
message text color, stalled border), `--lr-color-warning-quiet` (stalled background tint),
`--lr-space-s` / `--lr-space-xs` (base gap, stalled padding, actions gap), `--lr-radius`
(base corner radius), `--lr-transition-base` (background/border-color transitions and the
dot's color/opacity transitions), and `--lr-transition-ambient` (the streaming pulse cycle).
The phase defaults flow through `--lr-stream-status-dot-color` and
`--lr-stream-status-dot-opacity`; setting either custom property on the element or an ancestor
wins through the shadow cascade and is the supported per-instance override. The stalled row's own
longhands are indirected the same way: `--lr-stream-status-stalled-bg` (falls back to
`--lr-color-warning-quiet`) and `--lr-stream-status-stalled-border-color` (falls back to
`--lr-color-warning`) retheme the `base` part's background/border while stalled, and
`--lr-stream-status-message-color` (also falling back to `--lr-color-warning`) rethemes both the
`phase` and `message` parts' stalled text color independently of the border — the text and border
currently share a default value but are separate hooks, so overriding one never moves the other.

**Optional peer deps:** none.

```html
<lr-stream-status connection-state="streaming" stall-threshold-ms="8000">
  <span slot="actions"><button>Stop</button></span>
</lr-stream-status>
```

```ts
const status = document.querySelector("lr-stream-status")!;
status.addEventListener("lr-stall", () => console.warn("stream stalled"));
status.addEventListener("lr-recover", () => console.info("stream recovered"));

// on every real content chunk from the transport (never on a keep-alive ping):
status.recordActivity();
```

Internally, the inactivity timer runs only while `phase === 'streaming'`. It's (re)armed whenever
`connectionState` transitions to `'streaming'` (or `recordActivity()` recovers from
`'stalled'`) and on every subsequent `recordActivity()` call while already streaming; it's disarmed
the instant the effective phase becomes anything else, including a host-driven transport transition away from
`'streaming'` — so a stale timer can never fire a stall transition after the host has already moved
on. The live region announces the localized phase text politely after mount. For transitions
into and out of a stall it uses dedicated announcements. Entering `'stalled'` announces
"Connection stalled." with `mode="assertive"` (a stall can need the user's attention before they
give up and navigate away). Leaving `'stalled'` always announces with `mode="polite"` (good news
doesn't need to interrupt), but the _wording_ depends on the destination phase: "Connection
restored." only when leaving `'stalled'` for `'streaming'` (a genuine recovery, typically via
`recordActivity()`); a neutral "No longer stalled." when the destination is `'idle'`/`'connecting'`/`'interrupted'`
instead (the host gave up on the stream, which is not the same thing as it recovering — a
screen-reader user must not be told the opposite of what a sighted user sees). Calling
`recordActivity()` itself never announces anything, no
matter how often the host calls it — only the phase _transition_ announces, exactly once. The
decorative indicator dot is `aria-hidden` (a color/motion cue only) and only pulses while
`connection-state="streaming"` and not stalled; `'stalled'` is styled as a warning tone, not danger, since a stall is usually
recoverable — a host that wants to escalate after N stalls can scope its own CSS off
the `lr-stall` event, or stop rendering this component and show its own danger-styled error state
instead. The pulse animation is suppressed under `prefers-reduced-motion: reduce`.

**Known gotchas:**

- `recordActivity()` is a plain instance method, not a reactive property — there's nothing to bind
  to in a template; call it directly from streaming/application code on every real chunk received.
- Never call `recordActivity()` for a heartbeat/keep-alive ping. This component has no
  payload-inspection logic of its own, so a connection that's only sending pings (no real content)
  for longer than `stall-threshold-ms` is _supposed_ to read as stalled — that's the entire
  point of the API.
- Setting `stallThresholdMs` to `0`, a negative number, or a non-finite value disables the stall
  timer outright; the component stays `'streaming'` until the host changes `connectionState` or
  explicitly calls `markStalled()`.
- `phase` is readonly. Call `markStalled()` for a semantic stall detected outside the inactivity
  timer; writing an own `phase` property is unsupported and cannot replace component-owned state.
- reconnecting the element while still `phase === 'streaming'` (e.g. a drag-and-drop reparent that
  keeps the same instance) automatically re-arms the stall timer in `connectedCallback` —
  `disconnectedCallback` always disarms it, and disconnect/reconnect fire back-to-back with no
  `updated()` cycle in between, so nothing else would otherwise notice.
- The `actions` slot's wrapper is always present in the DOM and toggled with the `hidden` attribute
  based on slotted content, not gated by `phase` — content placed there is visible regardless of
  the current phase.

---

## `lr-conversation-item`

For the rename button, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

Set `disabled` to disable selection and renaming. Disabling a row discards an open rename draft.

Customize the appearance with `--lr-conversation-item-hover-bg` and, for the press of an inactive row, `--lr-conversation-item-pressed-bg`, which by default mixes from the hover background.

A selectable row representing one chat session in a history sidebar list. Usable standalone or as the
`renderItem()` payload of `<lr-virtual-list>`; has no dependency on that (or any) other component.
First-party invention (no Web Awesome equivalent).

Inline rename keeps IME composition keys in the editor; ordinary Enter commits and Escape cancels
after composition.

**Properties:**

- `conversationId: string = ''` (attribute `conversation-id`) — stable domain identity carried by
  both selection and rename details. Native `id` remains ordinary document/CSS/ARIA identity.
- `label: string = ''` — the session's visible label. Falls back to "Untitled conversation" when
  empty (display only — the property itself is never mutated by that fallback). Native `title`
  remains available for tooltip semantics.
- `excerpt: string = ''` — a short preview snippet of the last message. Omit for no excerpt line.
  Ignored entirely once the `excerpt` slot has assigned content.
- `timestamp?: LyraTimestamp` (attribute: false) — accepts a `Date`, ISO/date string, or epoch-ms
  number; invalid and TimeClip-out-of-range input is treated as unset (no `<time>` rendered).
- `formatTimestamp?: (date: Date) => string` (attribute: false) — overrides the default absolute-time
  rendering (clock time for same-day timestamps, otherwise a calendar date). Not a fuzzy "2 hours ago"
  relative string — bucketed relative grouping is a list-level concern, not this row's job. A
  server-rendered timestamp switches to the reader's day and time zone right after hydration.
- `active: boolean = false` (reflected) — whether this is the currently-selected/open session; drives
  the brand-quiet background treatment.
- `disabled: boolean = false` (reflected) — disables selection, inline rename, and slotted actions.
- `withoutRename: boolean = false` (attribute `without-rename`, reflected) — turns off inline
  rename: the rename button never renders and the row can never enter its editing state; setting it
  while a rename is already in progress cancels that edit (discards the draft, like Escape) rather
  than leaving it stranded and still committable.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) gives the tighter row padding and gaps of the dense history sidebars these rows
  usually render in; `m` and larger keep the full row padding. The dense tier tightens
  `[part='base']`'s padding to `var(--lr-space-xs) var(--lr-space-s)` and its gap to
  `var(--lr-space-2xs)`, and collapses `[part='content']`'s inter-line gap to `0`. Deliberately
  changes nothing else: it does **not** shrink `[part='rename-button']` below the shared
  `--lr-icon-button-size` target floor, hide the excerpt, or reduce the excerpt/timestamp font
  sizes — so a row carrying a rename button or slotted `actions` still floors at roughly that icon
  size plus the dense padding, while a row with `without-rename` and no actions collapses much
  further.
- `spellcheck: boolean = true` — forwarded to the in-place rename `<input>`; `spellcheck="false"` is
  parsed as false (not Lit's default boolean-attribute behavior)
- `autocapitalize: string = ''` — forwarded to the in-place rename `<input>`; empty omits the attribute
- `autocorrect: boolean = true` — forwarded canonically as `autocorrect="on"|"off"`; JavaScript
  writes also accept legacy `'off'`/`'false'` strings and normalize reads to boolean.

**Methods:** `click()` activates the selectable row like its internal button; while an inline rename
is active, it forwards to the label input instead and does not re-select the conversation.
`focus(options?)` and `blur()` target the same element: the rename input while renaming, otherwise
the selectable row.

**Events:** `lr-select` (`detail: { conversationId }`; fires from the selectable region on click or
Enter/Space while not renaming), `lr-rename` (`detail: { conversationId, label }`; a controlled
rename request that never mutates `label`, and is omitted for an empty or unchanged trimmed draft),
plus bubbling/composed native `blur` and `focus` `FocusEvent`s relayed from the rename input.

**Slots:**

- `actions` — overflow/icon-button controls rendered at the trailing edge of the row (e.g. a
  pin/delete control); only visually shown once it actually has assigned elements. The only slot that
  may hold focusable content.
- `start` — non-interactive leading content (avatar, purpose icon, status dot), rendered inside the
  selectable region before the label/excerpt content.
- `content` — replaces the built-in label + excerpt + meta content area with host-supplied
  non-interactive row content. Provide visible text to name the selectable row, or supply a host
  `aria-label` for content with no accessible text.
- `excerpt` — full override of the excerpt presentation (e.g. a search-hit snippet with `<mark>`);
  wins over the `excerpt` property whenever it has assigned content.
- `meta` — small, non-focusable structured fields below the label/excerpt (a day label, cost, request
  count); entirely app-supplied, this component computes none of it.

`start`/`content`/`excerpt`/`meta` must all stay non-focusable — see the `role="button"` note below.

**CSS parts:** `base`, `base-menu-open` (state alias on `base` while a menu opened from the
`actions` slot is open), `active-indicator` (decorative, rendered only while `active`),
`select-button`, `start`, `content`, `label`, `label-input`, `rename-button`, `excerpt`, `meta`, `timestamp`,
`actions`. `rename-button` reads the shared `--lr-icon-button-*` tokens (`bg`, `color`, `radius` and
their `-hover`/`-active` states), like `lr-thread-list`'s row actions beside it.

**Custom state:** `menu-open` — the host matches `:state(menu-open)` while an `lr-dropdown`,
`lr-popover`, `lr-context-menu` or a picker (`lr-select`, `lr-combobox`, `lr-color-picker`,
`lr-date-input`, `lr-time-input`, `lr-export-button`) opened from the `actions` slot is open (including one composed
inside another component's shadow root), however it was opened; `[part="base"]` then also carries
`base-menu-open`, and the row keeps its hover tint (an `active` row keeps its active tint). The menu
sits in the browser top layer, where Chromium and WebKit stop matching `:hover` and `:focus-within`
on the row while the pointer or focus is inside it, so a hover- or focus-revealed actions trigger
must key on this state as well:

```css
lr-conversation-item .row-menu {
  opacity: 0;
}
lr-conversation-item:is(:hover, :focus-within, :state(menu-open)) .row-menu {
  opacity: 1;
}
```

**Themeable custom properties:** `--lr-conversation-item-active-bg` (default
`var(--lr-color-brand-quiet)`) — the row's background while `active`. `--lr-conversation-item-active-color`
(default `var(--lr-color-text)`) — the text color of `[part='excerpt']` and `[part='timestamp']`
while `active`. Both are declared as inline `var()` fallbacks at the point of use and never on
`:host`, so either can be set on the element _or on any ancestor_ (a thread-list wrapper, a page
theme layer); `::part(base)[active]` is not valid CSS — Shadow Parts forbids an attribute selector
after `::part()` — so the only previous lever was overriding the library-wide `--lr-color-brand-quiet`
token and repainting everything else reading it. Unset, each falls back to exactly the token its rule
used before.

**These two are a contrast-sensitive pair — override them together, never one alone.** The
`-active-color` hook exists precisely because the quiet text tone only reaches about 4.25:1 against
the default active background; keep any override at 4.5:1 or better against it. And note that
`[part='label']` is _not_ restyled by the pair — it keeps `--lr-color-text` regardless — so a dark
custom active background needs its own label color set alongside them, or the label drops below
contrast while the excerpt stays legible.

`--lr-conversation-item-active-indicator-color` (default `var(--lr-color-brand)`) controls the
decorative `active-indicator` part's color. `--lr-conversation-item-active-indicator-width`
(default `var(--lr-size-2px)`) controls its inline width. `--lr-conversation-item-active-indicator-inset-inline`
(default `0 auto`) controls its logical inline insets; set `auto 0` to move the indicator to
inline-end. The indicator is `aria-hidden`, occupies the full row block-size, and is absent while
the row is inactive.

`--lr-conversation-item-compact-padding` (default `var(--lr-space-xs) var(--lr-space-s)`) —
`[part='base']`'s padding while `size` is `s` or smaller. `--lr-conversation-item-compact-gap`
(default `var(--lr-space-2xs)`) — `[part='base']`'s gap at that size. Like the active-state pair,
both are inline `var()` fallbacks at the point of use and never declared on `:host`, so a surrounding
list can retune every row at once from an ancestor. `[part='content']`'s gap collapses to a flat `0`
at the dense size with no hatch of its own — there is no smaller step left to retune to. The dense
`[part='base']` rule is ordered _before_ `:host([active]) [part='base']` (equal specificity), so a
row that is both dense and active keeps the active background and the promoted excerpt/timestamp
contrast.

`--lr-conversation-item-align` (default `flex-start`) controls the cross-axis `align-items` of both
`[part='base']` and `[part='select-button']`. `flex-start` — the default — suits the
common multi-line row (a title plus an `excerpt`): centering that layout against a single-line
trailing action would misalign the title's own baseline. Set it to `center` for a row that is
reliably single-line (no excerpt, no wrapping title) alongside a taller trailing action (e.g. an
`actions` control), where centered alignment reads better. It is not the default because switching
it would misalign every existing multi-line row.

Plus shared tokens — `--lr-space-xs/-s/-m`, `--lr-radius`,
`--lr-transition-interactive`, `--lr-color-text/-text-quiet/-brand/-brand-quiet/-surface`,
`--lr-focus-ring-width/-color/-offset`, `--lr-icon-button-size`.

**Optional peer deps:** none.

```html
<lr-conversation-item
  conversation-id="sess_123"
  label="Q3 roadmap planning"
  excerpt="Let's revisit the timeline for the launch…"
>
  <button slot="actions" aria-label="Delete conversation">✕</button>
</lr-conversation-item>
<script type="module">
  const item = document.querySelector("lr-conversation-item");
  item.timestamp = session.updatedAt;
  item.active = session.id === currentSessionId;
  item.addEventListener("lr-select", (e) => openSession(e.detail.conversationId));
  item.addEventListener("lr-rename", (e) => renameSession(e.detail.conversationId, e.detail.label));
</script>
```

`role="button"` lives on `[part="select-button"]`, so the row has
valid semantics both standalone and inside a larger history-list layout: it activates one current
session rather than being a listbox option, so it requires no particular owner role. Selection is
conveyed via `aria-current="true"` while `active`, not `aria-selected`. Because `role="button"`
forbids focusable descendants (axe-core's `nested-interactive` rule), the rename button and the
`actions` slot are rendered as DOM _siblings_ of `[part="select-button"]` inside `[part="base"]`, not nested
inside it — the same constraint the in-place rename `<input>` runs into one level deeper, which is
why `[part="select-button"]` sheds its `role`/`tabindex`/`aria-current`/`aria-label` entirely for the
duration of an edit rather than just visually swapping content (a row mid-edit _is_ a text field).

**Known gotchas:**

- Both `lr-select` and `lr-rename` carry the stable `conversationId`; do not overload native `id`
  as domain identity.
- Renaming is a controlled interaction: committing `lr-rename` never updates `label` locally: the
  consumer must apply the new label once it's actually persisted.
- An empty or unchanged (post-trim) rename draft is treated as an implicit cancel — no `lr-rename`
  fires, and the row silently reverts to showing `label`.
- Rename is triggered only by the dedicated pencil-icon button, never a double-click on the label —
  double-click has no keyboard/screen-reader equivalent and would also swallow the row's own
  single-click `lr-select`.
- Without a host `aria-label`, `[part="select-button"]` is named from its visible content in reading
  order — `start`, title, excerpt, `meta` and timestamp — so an unread badge or the time is read with
  the title. A host `aria-label` replaces that name; keep it in sync with the visible title.
- While renaming, `[part="select-button"]` has no `role`/`tabindex`/`aria-current`/`aria-label` at all — a
  screen reader briefly stops announcing it as a button for the duration of the edit.
- Setting `withoutRename = true` mid-rename silently discards the in-progress draft (no `lr-rename`
  fires) — a consumer turning rename off (e.g. in response to some other row entering rename
  mode) should not expect the previous edit to be committed first.
- The dense `size` is a spacing knob only — it never lowers the rename button's `--lr-icon-button-size`
  floor. A dense row that still shows a rename button (or slotted `actions` at the same floor)
  therefore bottoms out at roughly that icon size plus the dense padding, not at the text height.
  Lowering `--lr-icon-button-size` at an ancestor is the explicit, informed opt-out of the
  target-size floor; a density flag deliberately won't do it silently on your behalf.

---

## `lr-model-select`

Set `searchable` with `allow-custom` omitted to filter options by model ID or label and commit only enabled catalog choices. The selected model stays visible across filtered pages and a localized announcement reports the match count. For a provider with more than 1,024 models, listen to `lr-input` events with a defined `detail.query`, search the full catalog in the host or provider, and assign up to 1,024 matching rows to `.catalog`. Discard stale asynchronous responses when a newer query arrives. The empty query requests the initial page.

Popup sizing uses the available space reported by `--lr-positioner-available-block-size` and `--lr-positioner-available-inline-size`.

`--lr-model-select-trigger-hover-bg` and `--lr-model-select-trigger-active-bg` set the trigger background on hover and press.

While typing, `lr-input` includes the exact draft string in `detail.query`, including an empty string.
Its `value` and `inCatalog` fields describe the committed selection. Enter commits the active enabled
suggestion or the trimmed draft. Escape or leaving the control dismisses the draft. Picking the
current model closes the list without emitting a change.

The field label accepts `--lr-form-control-label-font-size`,
`--lr-form-control-label-font-weight`, and `--lr-form-control-label-color`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

The model list follows the [shared surface treatment](shared/styles-and-tokens.md);
its editing field retains an opaque fill.

A provider/model picker that renders as a closed dropdown when a fixed `catalog` is available, or as a
filterable free-text combobox when it isn't (or when `allow-custom` explicitly permits typing something
outside the catalog). Form-associated (hand-rolled internals via `attachInternals()` directly, not the
shared `FormAssociated` mixin — same reasoning as `lr-combobox`/`lr-select`: see the shared-foundation
notes). Built on the same trigger-button/`aria-activedescendant` listbox technique `<lr-select>` uses
and the filter-as-you-type suggestion-popup technique `<lr-combobox>` uses, without composing either
element. First-party invention (no Web Awesome equivalent).
Session-history/autofill restoration synchronously restores the model id and form entry without
emitting `lr-change`.

Removing `label`, `hint`, or `error-text` clears that optional copy in both catalog and free-text
modes. Removed string properties retain `null` readback, and later assignments restore their
content.

Composing key events (`isComposing` or legacy `keyCode === 229`) remain with the catalog query or
custom-value editor: they do not navigate options, commit a selection or custom value, or close the
popup. Ordinary keyboard behavior resumes after composition.

In catalog (closed-dropdown) mode the trigger has `<lr-select>`'s type-ahead: printable keystrokes
accumulate into one search that resets after 500 ms without typing, and the next enabled row whose
label starts with it (after the active row while the list is open, after the committed row while it
is closed, wrapping) becomes the active row while open or is committed, with `lr-change`, while
closed. Space joins a search already in progress; otherwise it keeps its activation meaning.
Opening the closed dropdown starts on the committed row, and keyboard navigation scrolls only the
listbox to keep the active row visible; a catalog refresh keeps the active row by id.

When `catalog`/`allowCustom` replaces a focused trigger with the free-text input or vice versa,
focus follows the available replacement. If the new owner is disabled or inert, focus returns to
the available element that led into the picker, or to the stable `form-control` owner when no
return target exists. This repair emits no action/value events and never overrides a newer external
focus move.

**Exported types:**

- `LyraCatalogEntry { id: string; label: string; disabled?: boolean }` — the shared minimum row
  vocabulary. `disabled` marks a row non-actionable: `aria-disabled="true"` replaces its
  selected/active affordances, activating it (click or keyboard) commits nothing and changes no
  state, and arrow-key/Home/End active-descendant navigation steps past it instead of landing on
  it. Omitted or `false` renders the row normally.
- `LyraCatalog<T extends LyraCatalogEntry = LyraCatalogEntry> = readonly string[] | readonly T[]`
  — a homogeneous catalog shared by model-select, voice-picker, and composed controls. String
  shorthand uses the same string for both id and label; readonly tuples/arrays are accepted. Ids
  must be nonempty and unique and object rows require a nonblank string label: malformed rows and
  later duplicates are omitted first-wins before mode selection, rendering, focus reconciliation,
  selection, or preview lookup. Like the international pickers' catalogs, at most the first 1,024
  entries are read, and only through own data properties: a row whose `id` or `label` is an
  accessor is omitted without running it.
- `LyraModelCatalogEntry extends LyraCatalogEntry { icon?: string }` — one model row. An
  optional literal `icon` (for example, an emoji) renders decoratively before `label`; it does not
  change the option's accessible name.

**Properties:**

- `provider: string = ''` — informational only (e.g. `'ollama'`); rendered as a small leading badge.
- `catalog?: LyraCatalog<LyraModelCatalogEntry>` (attribute: false) — the full model list. Omit (or
  leave empty) to fall back to plain free-text entry. Ids use the shared unique, nonempty,
  first-wins catalog rule above. The array is clone-owned, bounded, and frozen; reassign a new
  catalog array after changing its rows. Admission retains the first 1,024 source rows within the
  shared 50,000-value deep snapshot budget; normalization examines that admitted prefix. The
  localized `limit` part reports omitted input through `catalogPickerInputLimit`. A synthetic row
  for a committed value outside the catalog can still be appended. Closed listboxes contain no
  option rows after their exit transition; trigger labels and free-text behavior remain available.
- `allowCustom: boolean = false` (attribute `allow-custom`, reflected) — let the user type/commit a
  value that isn't in `catalog`, even when `catalog` is non-empty.
- `searchable: boolean = false` (reflected) — opens the filterable combobox input while still
  committing only enabled `catalog` choices when `allowCustom` is `false`.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-select>`'s
  `top-layer`: shows the open listbox in the browser top layer, placed `fixed`, so it paints above a
  sibling surface stacked higher than a `z-index`ed fixed or sticky header, toolbar or rail it sits
  in. Without the native Popover API it keeps its ordinary `z-index` stacking. Changes apply live
  while open.
- `label: string | null = ''` — optional visible title above the control, rendered alongside the `label`
  slot in a `[part="form-control-label"]` `<label>` paired with the active control's id. A host
  `aria-label` remains the authoritative override by presence; otherwise either visible-label
  source names the control through the native label association. Leaving both sources empty keeps
  the original `aria-label || placeholder || 'Model'` accessible-name chain untouched.
- `hint: string | null = ''` — hint text below the field. Unset (the default): no hint chrome renders.
- `errorText: string | null = ''` (attribute `error-text`) — error text below the field (overridden by
  slotted `error` content). Unset (the default): no error chrome renders.
- `placeholder: string = ''`
- `spellcheck: boolean = true` — forwarded to the free-text mode's native `<input>`; no effect in
  closed-dropdown mode (no native text input there). `spellcheck="false"` is parsed as `false` (a
  custom converter, not Lit's presence-based `type: Boolean`, so the literal attribute string is
  honored — matches `<lr-textarea>`/`<lr-date-input>`).
- `autocapitalize: string = ''` — forwarded to the free-text mode's native `<input>`; empty omits
  the attribute.
- `autocorrect: boolean = true` — forwarded to the free-text mode's native `<input>` as
  `autocorrect="on"|"off"`; the attribute is omitted until `autocorrect` is written or set.
- `autocomplete: string = 'off'`, `inputMode: string = ''` (attribute `inputmode`), and
  `enterKeyHint: string = ''` (attribute `enterkeyhint`) — forwarded to the free-text input;
  they have no effect in closed-dropdown mode
- `name: string = ''` (reflected)
- `disabled: boolean = false` (reflected)
- `readonly: boolean = false` (reflected) — prevents user typing and catalog
  commits while retaining focus, popup navigation, selection/copy, submission/reset, and programmatic
  writes.
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`)
- `open: boolean = false` (reflected)
- `size: LyraSize = 'm'` (reflected) — visual size on the library-wide ladder: `2xs`/`xs`/`s`/`m`/
  `l`/`xl`, plus `small`/`medium`/`large` as accepted spellings of `s`/`m`/`l`, so markup migrated
  from Web Awesome or Shoelace needs no attribute rewrite. It scales
  `[part="trigger"]`/`[part="combobox"]`'s padding/min-height/font-size through the shared
  `--lr-form-control-*` knobs, so a model select sits at the same height as the `lr-select`,
  `lr-input` or `lr-button` beside it in a toolbar row at every tier, plus `[part="expand-icon"]`'s
  box size (see the themeable custom properties below).
- `value: string` — getter/setter (hand-rolled, not the `FormAssociated` mixin); the current model id,
  `''` when nothing is selected. Writing it calls `internals.setFormValue()` synchronously. A named,
  untouched model-select contributes `''` to `FormData` instead of omitting its key.
- `defaultValue: string = ''` (attribute `value`, reflected) — the current reset default. The live
  `value` is non-reflecting and dirty, so changing the default/attribute cannot overwrite it until
  `form.reset()` restores the current default.
- `customError: string | null = null` (attribute `custom-error`) — reflected consumer validation
  message.
- `form: HTMLFormElement | null = null` — browser-resolved owner (and an assignable external owner);
  readonly `labels: NodeList`, `validity: ValidityState`, `validationMessage: string`,
  `willValidate: boolean`, and `effectiveDisabled: boolean` expose the native FACE state.
- `input: HTMLInputElement | null` — readonly native input reference in free-text mode; `null` in
  closed-dropdown mode and before render.
- `selectionStart: number | null`, `selectionEnd: number | null`, and `selectionDirection:
LyraModelSelectSelectionDirection | null` — native caret/selection state in free-text mode;
  getters return `null` and setters are inert when no text input is rendered.

**Methods:** `click()` (override) — forwards to whichever internal control the active mode renders,
since `HTMLElement.prototype.click()` is otherwise a no-op on a custom element with no native click
semantics of its own (mirrors `<lr-button>`'s identical host `click()` forwarding, so a generic
form-automation helper or another component calling `.click()` on the host actually opens the picker
instead of silently doing nothing). Closed-dropdown mode forwards a real `.click()` to the trigger
`<button>`, whose own `@click` handler opens it. Free-text mode forwards `.click()` to the combobox
`<input>`, then explicitly calls `.focus()`: unlike a genuine pointer click,
`HTMLElement.click()` never moves focus (that's a `mousedown` side effect the browser applies only
to real pointer interaction), and this mode's open behavior is wired to the input's `focus` event
(`onInputFocus`), not a `click` handler on the input itself.

`focus(options?)` and `blur()` forward to the active semantic control in either rendering mode.
If a catalog/`allowCustom` update replaces that control while it owns focus, focus follows from the
closed trigger to the free-text input (or back again). A newer external focus destination is never
overridden.

`select()` and `setSelectionRange()` forward to the native input in free-text mode.
`setRangeText()` applies the native range edit and silently synchronizes `value`, the form entry,
and validity; none of these editing methods has an effect in closed-dropdown mode or before render.

`getForm()` returns the browser-resolved owning form. `checkValidity()` / `reportValidity()` behave
as on any form-associated control.
`setCustomValidity(message: string)` is the standard channel for a server-side rejection ("that
model was retired by the provider") that no client-side constraint can express: a non-empty
`message` raises `customError` and becomes `validationMessage`, so the control fails
`checkValidity()`, blocks submission, and matches `:state(invalid)`; `''` clears it. Clearing
restores the control's own computed validity rather than forcing it valid — a `required` picker with
no value stays `valueMissing` — and the custom error survives every intrinsic recomputation in
between (each `value`/`required` change) and a `form.reset()`, matching a native control. The
message is caller-supplied content, used verbatim and never localized.

**Mode switching:** `closedMode` (private) is `true` whenever `!searchable &&
normalizedCatalog.length > 0 && !allowCustom` — a non-empty `catalog` with `allowCustom` and
`searchable` left `false` renders the closed dropdown
trigger-button UI (`[part="trigger"]`, `role="combobox"` on a `<button>`, no typing). Any other
combination (`catalog` empty/unset, or `allowCustom` true) renders the free-text `<input>` UI
(`[part="combobox"]`/`[part="combobox-input"]`) with live substring filtering against the catalog (id or
label, case-insensitive). The mode is re-evaluated on every render, so toggling `allowCustom` or clearing
`catalog` at runtime switches modes live, repositioning the shared `[part="listbox"]` popover against
whichever element is the active anchor. Replacing `catalog` while free-text mode remains open
refilters suggestions without erasing the user's current draft; controlled `value` changes and
actual mode switches still rebase the input to the committed value.

A `value` that isn't present in `catalog` (e.g. a model id saved from a provider whose live catalog has
since changed) is never silently dropped: it's appended to the rendered option list as a synthetic,
visually-distinct row (dashed border, italic label, "not in catalog" badge) computed fresh from
`catalog` + `value` on every access, without ever mutating the `catalog` property itself.

**Events:**

- `lr-input` (`detail: { value: string; inCatalog: boolean; query?: string }`) — reports the
  committed value. Free-text edits include the exact draft in `query`. Commit events omit `query`.
- `lr-change` (`detail: { value: string; inCatalog: boolean }` — fired when a value is selected
  from the listbox or committed in free-text mode; `inCatalog` reflects whether that value was
  actually present in `normalizedCatalog`, so a consumer can flag a freshly-typed custom value
  distinctly from a real catalog pick)
- `change` (`Event`, no detail) — an owner-realm native event fired on a committed value alongside
  `lr-change`, mirroring `<lr-select>`/`<lr-combobox>`'s value-change pair so native form bindings
  and framework `v-model` handlers behave consistently across the picker family.
- `input` — a payload-preserving owner-realm `InputEvent` for each free-text edit, and a plain
  owner-realm `Event` fired immediately before `change` when either mode commits a value.
- `blur` / `focus` (no detail) — one owner-realm native `FocusEvent` re-dispatched from the active
  control in either mode (the closed trigger button or free-text input), retaining `relatedTarget`
  and bubbling/composed unlike the shadow-internal original.
- `lr-invalid` (no detail) — the single bubbling/composed alias of a failed native validity check.
- `lr-change-request` (frozen `detail: { value: string; inCatalog: boolean }`, **cancelable**) —
  fired before a listbox pick or free-text commit changes `value`. `preventDefault()` keeps the
  current value and the open popup; a listener that disables, detaches, makes read-only or
  re-values the picker also stops the commit. Programmatic `value` writes never request.
- `lr-show` / `lr-hide` (no detail) — fired before the listbox opens or closes, however `open`
  changed after the first render (trigger, keyboard, Escape, outside press or a property/attribute
  write). Both are cancelable, except the close that disabling the picker forces; a vetoed write
  leaves the reflected `open` attribute in step with the kept state.
- `lr-after-show` / `lr-after-hide` (no detail) — the opened listbox finished its transition, or the
  closed one finished and left layout.

**Slots:** `label` (custom visible label content), `hint` (custom hint content), `error` (custom
error content).

**The required marker and barred validity.** With `required` set and either visible-label source
non-empty,
`[part="form-control-label"]` paints the library's shared required marker — the same `::after` rule
every labelled control in the library uses, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it here
exactly as they do on `lr-input` (see `llms/shared.md` → "The required-field marker"). With no visible label there
is nothing to mark and no stray glyph is rendered. Correspondingly, while the picker is barred from
constraint validation — its own `disabled` or `readonly`, or an ancestor `<fieldset disabled>` — it
reports no violation and publishes neither `:state(invalid)` nor
`:state(user-invalid)`, matching native `:invalid`. `required`/`optional` keep publishing. A disabled
picker matches `:state(disabled)`.

**Shared field tokens.** `--lr-form-control-touch-font-size-min` (default `16px`; `0px` disables
it) floors the font size of the editable text surface under a coarse or hover-less pointer so
mobile Safari does not zoom on focus. `--lr-form-control-invalid-border-color` (default
`var(--lr-color-danger)`) paints the resting border while the field matches
`:state(user-invalid)`, the same shared token every field-shaped control honours.

**CSS parts:** `limit` (input-loss notice), `form-control` (the complete label, control, hint, error, and listbox frame),
`form-control-label` (the `<label>` element containing the `label` property and slot), `trigger` (closed-dropdown mode's
`<button role="combobox">`, also its positioning anchor), `combobox` (free-text mode's input
container, also its positioning anchor), `combobox-input` (the free-text `<input>`),
`provider-badge` (the optional leading `provider` label), `listbox` (the options popover, shared by
both modes), `option`, `option-icon` (an object-shaped catalog row's optional decorative leading
icon), `option-label`, `option-badge` (the "not in catalog" badge on a synthetic stale-value row),
`empty` (the no-matching-models message), `expand-icon` (the dropdown chevron, present in both modes), `hint` (the hint
message), `error` (the error message)

The listbox and option rows share `--lr-select-listbox-padding`, `--lr-select-option-padding`,
`--lr-select-option-min-block-size` and `--lr-select-option-radius` with `lr-select` and `lr-combobox`.
Unset, the popup keeps its existing padding and radius.

**Themeable custom properties:** `--lr-model-select-trigger-padding` (default
`var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline)`) —
`[part="trigger"]`/`[part="combobox"]`'s padding shorthand. `--lr-model-select-trigger-min-height`
(default `var(--lr-form-control-height)`) — their block-size floor, and
`--lr-model-select-trigger-height` (unset by default) — an _exact_ block size that both floors and
caps them, taking precedence over the floor, for pixel-matching a sibling field in the same toolbar
row. `--lr-model-select-font-size` (default `var(--lr-form-control-font-size)`) — their font size.
`--lr-model-select-trigger-padding`, `--lr-model-select-trigger-min-height` and
`--lr-model-select-font-size` are indirections onto the shared `--lr-form-control-*` scale rather
than literal values: the public property surface is unchanged, but the numbers come from the one
ladder every other control sizes against, so a tier is restated in exactly one place.
`--lr-model-select-expand-size` (default `var(--lr-size-1-75rem)`) — `[part="expand-icon"]`'s
decorative box size (clamped against `--lr-icon-button-size` via `min()`); this one is a glyph box
rather than a control metric, so the shared ladder has no equivalent and its per-tier values stay
local. `size` is the primary lever; override a cssprop directly only to retune a single element or
step outside the scale entirely. `--lr-model-select-gap` (default `var(--lr-space-xs)`) controls the
child gap in the trigger, combobox, and option rows; `--lr-model-select-radius` (default
`var(--lr-form-control-radius)`) controls the corner radius of the trigger, combobox, listbox, and option rows.
Both remain inheritable fallback arms, so set them on an ancestor to retheme a group without
changing unrelated controls. `--lr-model-select-trigger-border-color` (default
`var(--lr-color-border)`) and `--lr-model-select-trigger-fill` (default `var(--lr-color-surface)`)
control the trigger/combobox's resting border and background, independent of the open-state border
below. `--lr-model-select-trigger-hover-border-color` (default
`var(--lr-model-select-trigger-border-color)`) retints the trigger border while the pointer is over it,
leaving the resting border unchanged when left unset. `--lr-model-select-open-border-color` (default
`var(--lr-color-brand)`) controls the trigger border while the listbox is open. The shared field
halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow` while the trigger or
combobox is focused — one name for every field-shaped control in the library, so a halo is
configured once instead of per component. It is additive: the focus outline is the accessibility
answer to focus and is never replaced by it. A synthetic stale-value row has independent
`--lr-model-select-option-synthetic-border-style` (default `dashed`) and
`--lr-model-select-option-synthetic-border-color` (default `var(--lr-color-border)`) hooks.
`--lr-model-select-option-synthetic-font-style` (default `italic`) styles its label.
`--lr-model-select-option-active-bg` (default `var(--lr-color-brand-quiet)`) — background of a
hovered or keyboard-active `[part="option"]` row; declared as a `var()` fallback at the point of
use, not on `:host`, so it isn't tied to `size`. The selected row
(`[part="option"][aria-selected="true"]`) has the matching set
`--lr-model-select-option-selected-bg` (default `transparent`),
`--lr-model-select-option-selected-border-color` and `--lr-model-select-option-selected-color` (both
`var(--lr-color-brand)`), and `--lr-model-select-option-selected-font-weight`
(`var(--lr-font-weight-semibold)`), all inline `var()` fallbacks so the selected row is rethemeable
without hijacking `--lr-color-brand`. `--lr-model-select-option-disabled-opacity` (default `var(--lr-opacity-disabled)`)
— opacity of an option row whose catalog entry sets `disabled`. `--lr-model-select-max-inline-size` (default
`var(--lr-size-24rem)`) publishes the host's own width ceiling, which was previously a hard-wired
literal: set a length to retune it, or `none` to let the control fill its container the way
`lr-select` does. Like every other name here it is read as a `var()` fallback and never declared on
`:host`, so a value set on `:root` or any ancestor still reaches it. Plus shared tokens —
`--lr-space-xs/-s`, `--lr-color-border/-surface/-brand/-brand-quiet/-text-quiet`,
`--lr-color-border-subtle` (the `provider-badge` separator), `--lr-radius`,
`--lr-shadow`, `--lr-focus-ring-width/-color/-offset`, `--lr-icon-button-size`,
`--lr-transition-fast`, `--lr-opacity-disabled`.

The listbox is a floating surface and paints from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` reaches it only as the middle arm of
`--lr-model-select-radius`, which still wins when set; left unset, the listbox keeps the component's own radius default. The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this listbox belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` — the listbox reads the same cascading `absolute`/`fixed`
override documented on `<lr-popover>` each time it is positioned, falling back to its existing
`fixed` default when no recognized value is set. `<lr-model-select>` has no per-instance
`positioning-strategy` property; set the token on `:root`, a theme, or an ancestor to retune its
listbox along with the other floating surfaces.

**Optional peer deps:** none.

```html
<lr-model-select provider="openai" value="gpt-4o" placeholder="Choose a model…"></lr-model-select>

<!-- No fixed catalog yet: falls back to free-text entry -->
<lr-model-select provider="ollama" placeholder="Type a model id…" allow-custom></lr-model-select>
<script type="module">
  const select = document.querySelector("lr-model-select");
  select.catalog = [
    { id: "gpt-4o", label: "GPT-4o", icon: "✦" },
    { id: "gpt-4o-mini", label: "GPT-4o mini" },
  ];
  select.addEventListener("lr-change", (e) => setModel(e.detail.value, e.detail.inCatalog));
</script>
```

**Known gotchas:**

- `catalog` must be homogeneous — an array of plain strings, or an array of `{ id, label, icon? }`
  objects, not a mix; `LyraCatalog<T>` is a union of two readonly array _types_, not an array of a
  union item type.
- The synthetic "not in catalog" row only ever appears when `catalog` is non-empty and `value` isn't one
  of its ids — with no `catalog` at all, there's no catalog list to diff `value` against, so no badge.
- `value`/form-association here is hand-rolled via `attachInternals()` directly, not the shared
  `FormAssociated` mixin — mirrors `lr-combobox`/`lr-select`'s identical divergence.
- A visible `error-text` or populated `error` slot sets `aria-invalid="true"` on the trigger or
  free-text input immediately. Native constraint failures appear after interaction.
- In free-text mode, the input's displayed text is `query` only while `open`; while closed it shows the
  committed value's label — so setting `.value` programmatically doesn't require also touching the live
  typed text.
- `hint`/`errorText` mirror `<lr-select>`'s identical chrome, including the `aria-describedby` wiring
  to the rendered `hint`/`error` ids — set on whichever element (`trigger` or `combobox-input`) owns
  `role="combobox"` for the active mode.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

---

## `lr-streaming-text`

In Markdown mode, `lr-render-error` bubbles from the renderer with the original `{ error }` detail.

A token-coalescing incremental text renderer for streaming assistant output, with an optional
blinking cursor and auto-detected Markdown rendering. First-party invention (no Web Awesome
equivalent). The host is expected to assign the _entire_ current text on every update to `content`,
not a delta — this component does no accumulation or ordering of its own.

**Direction.** Markdown mode inherits `<lr-markdown>`'s code direction (see its **Direction**
paragraph), including the isolated fenced runs and code spans of the streaming plain-text view,
and the forwarded `code-block`/`inline-code` parts accept an outer `direction` override once the
content has settled. In plain mode, the first strong character sets the direction of the text,
including text that contains literal fences. Use `content-mode="markdown"` to give code its own
left-to-right direction inside mixed-direction content.

**Properties:**

- `content: string = ''` — the full current text so far.
- `streaming: boolean = false` (reflected) — shows the blinking cursor after the rendered text;
  reflects so a host can also target `lr-streaming-text[streaming]` in CSS.
- `coalesceMs: number = 50` (attribute `coalesce-ms`) — trailing-edge coalesce window, in ms, for
  `content` updates (see prose below).
- `contentMode: StreamingTextContentMode = 'auto'` (attribute `content-mode`, reflected) — `auto`
  detects Markdown in the displayed content. Explicit `plain` and `markdown` skip autodetection.
  Returning to `auto` checks the current displayed text, as do invalid modes.
- `languages?: Readonly<Record<string, ShikiLanguageInput>>` (property only) — forwarded verbatim to
  the composed `<lr-markdown>`'s own `languages`, the same fine-grained language-grammar scoping
  `<lr-code-block>`/`<lr-markdown>` support. Unset leaves the composed element's own default
  untouched when `languageLoaders` is unset.
- `languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>>` (property only) — lazy grammar
  loaders forwarded separately from concrete `languages` to the composed Markdown element.
  Concrete entries win on duplicate keys; only requested loaders execute. The composed element
  reuses its combined map until either property receives a new map object.

The rest of `<lr-markdown>`'s configuration surface (along with `.strings` overrides) forwards verbatim too, each defaulting to
exactly `<lr-markdown>`'s own default so leaving it unset renders with `<lr-markdown>`'s defaults:

- `tabSize: number = 4` (attribute `tab-size`) — forwarded to the composed `<lr-markdown>`'s own
  `tabSize`.
- `htmlMode: 'sanitize' | 'escape' | 'trusted' = 'sanitize'` (attribute `html-mode`) — forwarded to
  the composed `<lr-markdown>`'s own `htmlMode`.
- `withoutGfm: boolean = false` (attribute `without-gfm`) — forwarded to the composed
  `<lr-markdown>`'s own `withoutGfm`.
- `withoutImages: boolean = false` (attribute `without-images`) — forwarded to the composed
  `<lr-markdown>`'s own `withoutImages`; set it when streaming untrusted language-model output so
  an answer's images render as alt text instead of loading.
- `linkTarget: string | null = '_blank'` (attribute `link-target`) — forwarded to the composed
  `<lr-markdown>`'s own `linkTarget`; the composed element always applies its own
  `rel="noopener noreferrer"` guard whenever a `target` is emitted, including a forwarded
  non-default value, and never a bare `opener`.
- `linkSchemes?: string` (attribute `link-schemes`) — forwarded to the composed `<lr-markdown>`'s
  own `linkSchemes`; `link-schemes="https"` keeps only `https:` links in streamed model output and
  renders every other link as plain text.
- `internalLinkPrefix: string = ''` (attribute `internal-link-prefix`) — forwarded to the composed
  `<lr-markdown>`'s own `internalLinkPrefix`.
- `headingOffset: number = 0` (attribute `heading-offset`) — forwarded to the composed
  `<lr-markdown>`'s own `headingOffset`.
- `streamingRender: MarkdownStreamingRender = 'plain'` (attribute `streaming-render`, not reflected)
  — forwarded as `streamingRender` to control progressive rendering.
- `codeBlockHeader: boolean = false` (attribute `code-block-header`) — forwarded as
  `codeBlockHeader` to enable the code label and source-copy action. See the
  `<lr-markdown>` **Properties** section for both options.
  Use `streaming-render="progressive"` with `content-mode="markdown"`: in `auto` mode the element
  switches from plain text to Markdown when detection first succeeds, which replaces the displayed
  reply once, mid-stream.
- `withoutSyntaxHighlighting: boolean = false` (attribute `without-syntax-highlighting`) —
  forwarded to the composed `<lr-markdown>`'s own `withoutSyntaxHighlighting`.
- `headingAnchors: boolean = false` (attribute `heading-anchors`) — forwarded to the composed
  `<lr-markdown>`'s own `headingAnchors`.
- `math: boolean = false` — forwarded to the composed `<lr-markdown>`'s own `math`; the transitive
  `katex` peer is requested only once this is set.
- `maxHeight: string = ''` (attribute `max-height`) — forwarded to the composed `<lr-markdown>`'s
  own `maxHeight`.

**Exported helper:** `looksLikeMarkdown(text: string): boolean` — runs a fixed, ordered list of
lightweight regexes (ATX heading, fenced code block, `**bold**`, `_italic_`, inline code, bullet
list item, numbered list item, `[text](url)` link, blockquote) against the whole string and returns
`true` on the first match. Used internally in `contentMode="auto"`; exported standalone
so the heuristic is directly testable without going through the component's render cycle. None of
the patterns need to be airtight — a false positive just routes ordinary prose harmlessly through
`<lr-markdown>`; a false negative just shows literal `**`/backticks/etc. as plain text until more
of the stream arrives.

**Events:** `lr-content-settled` (`detail: null`, composed, bubbling) — fired once newly-coalesced
`content` actually reaches the rendered DOM. In `markdown` mode (forced or auto-detected) this
element does not emit the event itself; the composed `<lr-markdown>` it delegates rendering to
already emits its own `lr-content-settled` at its own settle point, and — being composed — that
event bubbles out through this element unmodified, so exactly one event per settle reaches a
listener either way. A consumer composing this element inside a free-form container (e.g.
`<lr-thinking-panel>`'s default slot) can listen for it to drive auto-scroll, since this component
renders into its own shadow root and a plain light-DOM `MutationObserver` on the container can
never see that update happen. See `<lr-thinking-panel>`'s own reference at `llms/components/lr-thinking-panel.md`.
The forwarded Markdown surface also emits `lr-copy` and `lr-copy-error` for code-block clipboard
outcomes. With `internal-link-prefix` set, its intercepted links also pass through
`lr-link-activate` (`detail: { href: string }`); navigation is prevented. `lr-render-error`
(`detail: { error: unknown }`) reports a Markdown rendering failure.

**Slots:** none — content renders from `content`, not a slot.

**CSS parts:** `base`, `cursor` (only rendered while `streaming` is `true`), plus every part
`<lr-markdown>` documents forwarded verbatim (no aliasing — none collides with `base`/`cursor`)
from the composed `<lr-markdown>` in Markdown mode via `exportparts`: `content`, `heading`,
`paragraph`, `list`, `task-item`, `code-block`, `code-block-header`, `code-block-language`,
`code-block-copy`, `inline-code`, `link`, `table-wrapper`, `table`, `blockquote`, `img`, `math`,
`task-list`, `task-item-checked`, `task-checkbox`, `code-block-frame`, `code-block-copy-success`,
`code-block-copy-error`, `streaming-tail`. A
host-level `lr-streaming-text::part(link)`/`::part(img)` rule reaches the rendered `<a>`/`<img>`
exactly as the same rule does applied directly to `<lr-markdown>`.

**Themeable custom properties:** `--lr-inline-cursor-width` (default
`var(--lr-size-0-125rem)`, the shared inline cursor width), `--lr-inline-cursor-height` (default
`var(--lr-size-1em)`, so the bar tracks surrounding text). These are shared with
`<lr-typing-indicator>`, inherit from ancestors, and use local fallbacks only at the point of use; plus shared
`--lr-space-xs` (cursor's `margin-inline-start`) and `--lr-transition-ambient` (blink animation
cycle length).

**Optional peer deps:** the registration entry imports and auto-registers `<lr-markdown>` (the host
does not register it separately), so its optional-peer module graph includes `marked`, `dompurify`,
`shiki`, and `katex`. The runtime matrix is narrower: `content-mode="plain"` and auto-detected plain text
stay on the peer-free plain-text path; Markdown rendering lazy-loads `marked` plus the default
`dompurify` sanitizer and falls back to readable plain text if either is unavailable. Fenced code
can additionally use `shiki`, whose absence only leaves code unhighlighted. The composed Markdown
implementation contains the opt-in `katex` loader; this wrapper forwards its own `math` property
(default `false`) to the composed element verbatim, so `katex` is requested only once a consumer
sets `math` here.

```html
<lr-streaming-text
  id="out"
  coalesce-ms="80"
  streaming
  streaming-render="progressive"
  code-block-header
></lr-streaming-text>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-streaming-text.js";

  const out = document.getElementById("out");
  let text = "";
  for await (const token of tokenStream) {
    text += token;
    out.content = text; // always the full string so far, never a delta
  }
  out.streaming = false; // forces the final chunk through immediately; cursor disappears
</script>
```

Token-by-token streaming can update `content` far faster than a human can usefully perceive a
re-render, so updates use a shared coalescing timer. Within any `coalesce-ms` window, only the
_last_ `content` value
assigned actually reaches the rendered DOM. Two cases always bypass the throttle and flush
immediately: the very first `content` assignment after mount, and any transition of `streaming`
between `true` and `false` in _either_ direction — so the final chunk of a finished stream can
never be left stranded mid-window, and a stream restarting on a reused element can never keep
showing the previous stream's stale final content for the length of the window.

Rendering itself is never reimplemented here: Markdown mode composes `<lr-markdown>` directly,
forwarding this component's own `streaming` through as that component's `streaming` hint prop,
  `streamingRender`, `codeBlockHeader`, `languages` verbatim, and the rest of `<lr-markdown>`'s
  configuration surface verbatim too (`tabSize`, `htmlMode`, `withoutGfm`, `withoutImages`, `linkTarget`, `linkSchemes`,
  `internalLinkPrefix`, `headingOffset`, `withoutSyntaxHighlighting`, `headingAnchors`, `math`, `maxHeight` —
  see **Properties** above); plain-text mode
renders into a `white-space: pre-wrap` span instead. The
blinking cursor degrades
to a static, always-visible bar under `prefers-reduced-motion: reduce`. In plain-text mode it sits
inline at the tail of the final character; in Markdown mode it renders as its own trailing block
below the rendered content instead of attempting to splice into whatever nested block Markdown
happens to end with.

**Known gotchas:**

- `content` must always be the complete string so far, never a delta — this component does no
  accumulation of its own.
- Only the very _first_ `content` assignment after mount bypasses `coalesceMs` unconditionally —
  every later assignment is throttled normally except when it lands in the same update as a
  `streaming` transition (either `true → false` or `false → true`), which also forces an immediate
  flush.
- `content-mode="plain"` forces plain text even if the text obviously contains Markdown syntax;
  `content-mode="markdown"` forces the Markdown path.
- It does not announce anything to assistive tech itself — a host that needs streamed text
  announced needs `<lr-live-region>` for that (e.g. composed inside `<lr-chat-message>`).
- Removing the `content` attribute, or assigning `null`/`undefined`, renders empty text; the
  property keeps the assigned value. Content assigned while the element is detached renders when
  it reconnects.

---

## `lr-streaming-text-core`

In Markdown mode, `lr-render-error` bubbles from the renderer with the original `{ error }` detail.

A build-lean `<lr-streaming-text>` variant for a consumer whose fenced-code `languages` map already
covers every language it will ever stream, or who never renders fenced code at all. Every
capability — token coalescing, `contentMode` auto-detection, the blinking cursor, the
`lr-content-settled` event, the `languages` property, and the full forwarded Markdown configuration
surface (`tabSize`, `htmlMode`, `withoutGfm`, `withoutImages`, `linkTarget`, `linkSchemes`, `internalLinkPrefix`, `headingOffset`,
`withoutSyntaxHighlighting`, `headingAnchors`, `math`, `maxHeight`) — is identical to `<lr-streaming-text>`;
only which Markdown element Markdown mode composes differs: this variant renders
`<lr-markdown-core>` (`components/lr-markdown-core.js`) instead of `<lr-markdown>`, so importing this
entry point instead of `components/lr-streaming-text.js` never references `<lr-markdown>`'s ~200-language
dynamic-import table at all. A fenced code block whose language is absent from both `languages` and `languageLoaders`
renders the plain-text fallback — there is no default/full-table highlighter here to fall back to,
mirroring `<lr-markdown-core>`'s own contract.

Direction behaves exactly as described for `<lr-streaming-text>` (**Direction** above).

**Properties:** `content: string = ''` — the full current text so far, identical contract to
`<lr-streaming-text>`'s own; `streaming: boolean = false` (reflected); `coalesceMs: number = 50`
(attribute `coalesce-ms`) — same trailing-edge coalesce window described in
`llms/components/lr-streaming-text.md`; `contentMode: StreamingTextContentMode = 'auto'` (attribute
`content-mode`, reflected) — `auto`
uses `looksLikeMarkdown`, `plain`/`markdown` force their named paths; `languages?:
Readonly<Record<string, ShikiLanguageInput>>` (property only) — forwarded verbatim to the composed
`<lr-markdown-core>`'s own `languages` instead of `<lr-markdown>`'s (defaulting the composed
element's own `languages` to `{}` when unset, unlike the full variant's `undefined`).
`languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>>` adds lazy loaders with the same
concrete-grammar priority and combined-map reuse as `<lr-streaming-text>`. The rest of
`<lr-markdown-core>`'s configuration surface forwards verbatim too, sharing the same properties,
attribute names, and defaults described under `<lr-streaming-text>`'s own **Properties** above:
`tabSize: number = 4` (attribute `tab-size`); `htmlMode: 'sanitize' | 'escape' | 'trusted' =
'sanitize'` (attribute `html-mode`); `withoutGfm: boolean = false` (attribute `without-gfm`);
`withoutImages: boolean = false` (attribute `without-images`); `linkTarget: string | null = '_blank'`
(attribute `link-target`, still guarded by the composed element's own
`rel="noopener noreferrer"` whenever a `target` is emitted); `linkSchemes?: string` (attribute
`link-schemes`); `internalLinkPrefix: string = ''`
(attribute `internal-link-prefix`); `headingOffset: number = 0` (attribute `heading-offset`);
`streamingRender: MarkdownStreamingRender = 'plain'` (attribute `streaming-render`, not reflected);
`codeBlockHeader: boolean = false` (attribute `code-block-header`); `withoutSyntaxHighlighting: boolean = false` (attribute
`without-syntax-highlighting`); `headingAnchors: boolean = false` (attribute `heading-anchors`);
`math: boolean = false`; `maxHeight: string = ''` (attribute `max-height`). All are forwarded to
the composed `<lr-markdown-core>`, with matching behavior and defaults. `streamingRender` controls
progressive output, and `codeBlockHeader` enables the localized
code label and source-copy action.

**Exported helper:** `looksLikeMarkdown(text: string): boolean` — the same standalone heuristic
`<lr-streaming-text>` exports and documents, in `llms/components/lr-streaming-text.md`; both tags
share one implementation.

**Events:** `lr-content-settled` (`detail: null`, composed, bubbling) — identical contract to
`<lr-streaming-text>`'s own, including the markdown-mode double-fire avoidance (here the composed
`<lr-markdown-core>` emits it instead of `<lr-markdown>`).
The forwarded Markdown surface also emits `lr-copy` and `lr-copy-error` for code-block clipboard
outcomes. With `internal-link-prefix` set, its intercepted links also pass through
`lr-link-activate` (`detail: { href: string }`); navigation is prevented. `lr-render-error`
(`detail: { error: unknown }`) reports a Markdown rendering failure.

**Slots:** none — content renders from `content`, not a slot.

**CSS parts:** `base`, `cursor` (only rendered while `streaming` is `true`), plus every part
`<lr-markdown-core>` documents forwarded verbatim from the composed `<lr-markdown-core>` in
Markdown mode via `exportparts`: `content`, `heading`, `paragraph`, `list`, `task-item`,
`code-block`, `code-block-header`, `code-block-language`, `code-block-copy`, `inline-code`, `link`,
`table-wrapper`, `table`, `blockquote`, `img`, `math`, `task-list`, `task-item-checked`,
`task-checkbox`, `code-block-frame`, `code-block-copy-success`, `code-block-copy-error`,
`streaming-tail` — the identical forwarded list
`<lr-streaming-text>` documents, since `<lr-markdown>` and `<lr-markdown-core>` share the same
documented part vocabulary.

**Themeable custom properties:** `--lr-inline-cursor-width` (default `var(--lr-size-0-125rem)`) and
`--lr-inline-cursor-height` (default `var(--lr-size-1em)`) — the same shared inline-cursor tokens
`<lr-streaming-text>`/`<lr-typing-indicator>` use, plus the same `--lr-space-xs`/
`--lr-transition-ambient` fallbacks described in `llms/components/lr-streaming-text.md`.

Every other capability — token coalescing mechanics, the first-assignment/`streaming`-transition
immediate-flush rules, the reduced-motion cursor degradation, and the known gotchas — is identical
to `<lr-streaming-text>`; see `llms/components/lr-streaming-text.md` for the full write-up of
shared behavior.

```html
<lr-streaming-text-core id="out" streaming></lr-streaming-text-core>
<script type="module">
  import typescript from "shiki/langs/typescript.mjs";
  const out = document.getElementById("out");
  out.languages = { typescript };
  out.content = "```typescript\nconst x = 1;\n```";
</script>
```

---

## `lr-generation-metrics`

For the stop button, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

A compact, ticking status readout shown alongside an in-progress AI response: elapsed time, token
count, and token-throughput, plus a built-in Stop button. First-party invention (no Web Awesome
equivalent). Renders as e.g. `12.3s · 340 tokens · 27 tok/s [Stop]`.

The host handles `lr-stop` by stopping its own producer and setting `status` to `complete`; a
focused Stop button hands focus to the `base` readout as it unmounts. A
restart supplies a fresh `startedAt`, resets its token count, and retires the previous producer
timer. The live example wires this lifecycle on mount, so its first Stop and every Restart take
effect immediately.

**9.0 identity migration:** `lr-generation-status` → `lr-generation-metrics`,
`LyraGenerationStatus` → `LyraGenerationMetrics`, and `LyraGenerationStatusEventMap` →
`LyraGenerationMetricsEventMap`. The old tag, class, event-map name, registration route, and
generated framework members are removed rather than retained as aliases.

**Properties:**

- `status: GenerationMetricsStatus = 'idle'` (`'idle' | 'running' | 'complete'`, reflected) —
  generation lifecycle. `idle` is never-started/reset; `running` ticks and is the only state that
  exposes Stop; `complete` freezes the final metrics. Shared success spellings `success`, `done`,
  and `completed` normalize to `complete`. The setter accepts `GenerationMetricsStatusInput`,
  exported from the component class and package root; the getter returns `GenerationMetricsStatus`.
  Invalid attribute or property writes normalize to `idle`.
- `startedAt?: number` (attribute `started-at`) — epoch-ms timestamp of when generation began.
  Optional — when unset, or set to a value that fails to parse as a finite number (e.g. an ISO-8601
  date string, which `type: Number` conversion turns into `NaN`), while `status` is `running`, this
  component captures `Date.now()` itself the moment `status` becomes `running` and counts from there
  instead — an invalid value is treated identically to "unset", never rendered as literal `"NaNs"`.
  Server-rendered markup shows zero for a running clock until it hydrates.
- `tokenCount?: number` (attribute `token-count`) — finite values are rounded to a non-negative
  integer; unset/non-finite values omit the `tokens` segment entirely.
- `tokensPerSecond?: number` (attribute `tokens-per-second`) — finite values are clamped to zero or
  above; unset/non-finite values derive from `token-count`/elapsed time once one second has elapsed.
- `withoutStop: boolean = false` (attribute `without-stop`, **not reflected**) — hides the built-in
  Stop button, for a host that renders its own cancel control. A plain presence attribute, so
  `?without-stop=${hidden}` works in a Lit template.

**Events:** `lr-stop` (`detail: null`) — fired when the built-in Stop button is clicked while
`status="running"`.

**Slots:** none.

**CSS parts:** `base`, `elapsed` (always rendered, reads `"0.0s"` while idle), `tokens` (only
rendered for a finite `token-count`), `throughput` (only rendered when
a value is available, host-supplied or derived), `stop-button` (only rendered while `without-stop`
is unset and `status="running"`)

**Themeable custom properties:** shared tokens only — `--lr-color-text-quiet` (base readout and
tokens/throughput text color), `--lr-color-text` (the elapsed segment's higher-contrast color,
and the stop-button's icon color), `--lr-space-s` (stop-button margin), `--lr-icon-button-size`
(stop-button minimum sizing; the full shared hit floor applies), `--lr-color-border`/`-surface`/`-brand`
(stop-button border/background/hover), `--lr-focus-ring-width`/`-color`/`-offset`,
`--lr-transition-interactive`.

**Optional peer deps:** none.

```html
<lr-generation-metrics
  status="running"
  started-at="1732000000000"
  token-count="340"
></lr-generation-metrics>
<script type="module">
  document
    .querySelector("lr-generation-metrics")
    .addEventListener("lr-stop", () => {
      controller.abort(); // stop the host's own generation
    });
</script>
```

This is deliberately a _different_ concern than `<lr-stream-status>`: that component is about
transport/connection health (idle/connecting/streaming/stalled, heartbeat-aware stall detection),
while this one is a user-facing metrics readout for a generation both components' hosts typically
already know is healthily in progress. Neither imports or depends on the other; compose both side
by side rather than picking one. A finite `tokens-per-second`, when supplied directly, is clamped
non-negative and used;
when omitted, this component derives a live figure from `token-count` divided by elapsed seconds,
but only once at least one full second of elapsed time has accumulated (dividing by a sub-second
window can produce wildly-swinging early readings, e.g. 3 tokens in 40ms reading as "75 tok/s").
Entering `complete` freezes the elapsed clock for a completed-state summary; entering `idle` resets
it to zero. Sub-minute elapsed values use one decimal place until the rounding boundary at 59.95s;
minute values use localized whole minutes and seconds. Token counts use locale-aware plural rules.
Throughput below 10 uses up to one fractional digit and higher values round to whole tokens/sec.

This readout ticks roughly once per second while running, which is exactly the kind of
high-frequency update `<lr-live-region>`/`Announcer` exists to _prevent_ from being read aloud
verbatim — this component therefore carries no `role="status"`/`aria-live` of its own and never
announces anything. A host that wants generation-start/-end announced should pair this with
something that announces state _transitions_ instead. The Stop button gets a normal, always-present
`aria-label="Stop generating"`, no different from any other icon-only button in this library.

**Known gotchas:**

- The Stop button is on by default; `without-stop` is the only way to hide it (a presence
  attribute, not reflected).
- The derived `tokens-per-second` figure only appears once `elapsedMs >= 1000`; before that, the
  `throughput` part simply doesn't render — supply `tokens-per-second` yourself for a stable figure
  from the very first tick.
- Entering `complete` freezes the elapsed display; entering `idle` resets it to `"0.0s"`.
- `started-at` only re-baselines the ticker at the moment it's read: mounting the component with
  `status="running"` but no `started-at` captures `Date.now()` at that first update, not at
  whatever earlier instant generation may actually have begun.

---

## `lr-code-block`

Assign new `languages` or `languageLoaders` maps to update available grammars. The component preserves the identity of a supplied concrete map.

Fenced code display with optional lazy syntax highlighting and a copy button. Mirrors Web Awesome's
`wa-code-highlighter`. It lazily loads the optional `shiki` peer for syntax highlighting and
includes a compact GreyCat/GCL grammar because
Shiki does not bundle one. It falls back to a plain `<pre><code>` when that peer isn't installed or
`language` is unset/unrecognized. That
fallback is the _default_ rendering path, not a degraded one: unhighlighted code is perfectly usable,
and it's what every instance renders at zero extra bytes until shiki resolves.

**Direction.** Inside a right-to-left document `::part(body)` computes `direction: ltr`, so code
reads left-to-right and its scroll area opens at the start of the code; as a result, under
`dir="rtl"` the vertical scrollbar, when present, sits on the physical right. `::part(language)` is
a left-to-right isolate, and `::part(filename)` wraps the file name in a first-strong `<bdi>` (its
`textContent` is unchanged). The header row and copy button follow the page direction; the
line-number gutter belongs to the body, so it sits at the physical left. An outer `lr-code-block::part(body) { direction: rtl }` rule restores
right-to-left code. Bidi formatting characters inside code are rendered as authored.

Removing `code`, `language`, or `highlight-lines` treats that input as absent: source becomes empty,
an absent language selects plain text, and attribute-based emphasis clears. Removal preserves Lit's
`null` property readback; an explicitly empty attribute stays an empty string, and a later value
resumes normal rendering. Highlighted gutter labels and locale-formatted line numbers follow live
`.strings` and inherited or explicit locale changes. Unrelated updates retain the existing
highlighted markup.

Syntax highlighting accepts source up to 8,192 UTF-16 code units, inclusive. Larger source remains
fully readable as plain text; when `language` is set, a localized `[part="limit"]` notice explains
the fallback, and no loading skeleton appears. Changing `highlightLines`, `highlights`, or
`activeHighlightId` patches the existing line state without tokenizing the source again. Moving
through an activatable gutter reuses the source lines and updates the previous and next tab stops.

**Properties:**

- `code: string = ''` — the raw source text
- `language: string = ''` — a shiki-recognized language id or alias (e.g. `"javascript"`, `"python"`,
  `"json"`); when unset, or when shiki doesn't recognize it, the code renders as plain unhighlighted
  text regardless of whether shiki itself is available. Shiki's bundled catalog covers most common
  programming, markup, data, and configuration languages, including Python, C, C++, C#, Java,
  JavaScript, TypeScript, HTML, CSS, JSON, SQL, Go, Rust, YAML, Markdown, and shell scripts. Lyra
  also includes a built-in GreyCat grammar; use `"gcl"` or `"greycat"` for GreyCat source.
- `filename: string = ''` — shown in the header, when set
- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the internal focusable code-body
  region; otherwise a localized filename/language description is generated
- `collapsible: boolean = false` (reflected) — shows the collapse/expand chevron button
- `collapsed: boolean = false` (reflected) — only has a visible effect while `collapsible` is also
  true
- `wrap: boolean = false` (reflected) — wraps long lines instead of scrolling horizontally, in plain
  and highlighted rendering alike.
- Light-DOM source: with an empty `code`, the element's own text (text nodes, `<script
  type="text/plain">` or `<template>`; children with a `slot` attribute are skipped) is the source,
  dedented, and edits are followed. `withoutDedent: boolean = false` (attribute `without-dedent`,
  reflected) keeps it as written except the newline right after the opening tag. A non-empty `code`
  wins and is never dedented.
- Aliases: `label` (accessible name; host `aria-label` wins) and `without-copy`
  (= `without-copy-button`; `withoutCopy: boolean = false`, reflected whichever spelling set it).
- `withoutCopyButton: boolean = false` (attribute `without-copy-button`, reflected) — hides the
  copy-to-clipboard button, which is shown by default.
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"20rem"`); once set, the
  code scrolls internally past this height instead of growing the page
- `lineNumbers: boolean = false` (attribute `line-numbers`, reflected) — displays one-based line
  numbers for both highlighted output and the plain-text fallback
- `highlightLines: string = ''` (attribute `highlight-lines`) — comma-separated 1-based inclusive
  line ranges (e.g. `"3-5,7"`) to visually emphasize. Declarative sugar over `highlights` — merges
  with, and renders identically to, any `line-range` entries there. Malformed segments are ignored
  while valid segments still apply.
- `activatableLines: boolean = false` (attribute `activatable-lines`) — turns the
  (`lineNumbers`-gated) gutter into a roving-tabindex group of buttons emitting `lr-line-activate`.
  Has no effect while `lineNumbers` is unset. If controlled `code` shrinks while a line owns
  focus, focus follows the clamped surviving line; moving focus elsewhere during that update wins.
- `highlights: readonly LyraHighlight[] = []` (attribute: false) — host-supplied highlights to paint over the
  code (the shared anchor-target `LyraHighlight` contract from `internal/document-anchors.ts`). Only
  `line-range` anchors are meaningful here — every other `LyraAnchor` kind is ignored.
- `activeHighlightId: string | null = null` (attribute `active-highlight-id`) — the `highlights`
  entry, if any, currently treated as active (`data-active` on its lines).
- `anchorKinds: LyraAnchor['kind'][] = ['line-range']` — readonly, for the shared anchor-target
  contract.
- `languages?: Readonly<Record<string, ShikiLanguageInput>>` (attribute: false) — a map of language
  id to a resolved shiki grammar (e.g. `{ bash: bashGrammar }` from a module-scope
  `import bash from 'shiki/langs/bash.mjs'`). When `language`
  matches a key here, highlighting uses that grammar via a fine-grained `createHighlighterCore()`
  highlighter, bypassing the default ~200-language dynamic-import path (`loadShikiHighlighter()`)
  for that language — an additive, opt-in escape hatch for a build scoped to just the languages a
  consumer actually needs. A `language` absent from both this map and `languageLoaders` falls back
  to the default dynamic-import path unchanged. For a TypeScript annotation, use
  `import type { ShikiLanguageInput } from
  '@aceshooting/lyra-ui/components/lr-code-block.js'` for resolved-grammar annotations.
  The type-only granular import emits no registration side effect.
  The map key need not be the grammar module's own registered name or one of its declared
  aliases — Lyra derives the Shiki `langAlias` mapping this needs automatically, so a key such as
  `tsx` reusing a differently-named grammar (e.g. TypeScript's own module, to avoid bundling a
  second near-identical grammar) still highlights under that key, for a lazy loader entry too.

- `languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>>` (attribute: false) — lazy
  grammar loaders, e.g. `{ bash: () => import('shiki/langs/bash.mjs') }`. Concrete `languages`
  entries take priority for the requested language; otherwise only its loader executes. Leaving
  this unset preserves the concrete-grammar and default highlighter paths. `ShikiLanguageLoader`
  is exported from the same entry and returns
  `Promise<ShikiLanguageInput | { default: ShikiLanguageInput }>`; assign new map objects after edits.

- Global grammar registry — `registerCodeGrammar(name, grammarOrLoader, { aliases? })` and
  `unregisterCodeGrammar(name)` (root barrel, or
  `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`) register a
  Shiki grammar object or a lazy loader (`() => import('shiki/langs/rust.mjs')`) once for every
  `lr-code-block` and `lr-code-block-core` on the page. A per-element `languages` or
  `languageLoaders` entry wins for the same language. Names and aliases are case-insensitive; an
  alias already held by another grammar moves to the new one, and `unregisterCodeGrammar()` removes
  the name with its aliases. Blocks already showing that language re-highlight on register and
  unregister (they subscribe while connected only), so registration may happen after render. A
  rejected loader leaves the localized plain-text fallback with `:state(error)`. Invalid names
  (1-64 characters of letters, digits and `. _ + # -`), aliases or sources throw `TypeError`.
  Migrating a `wa-code-highlighter` app that calls the global `registerCodeGrammar()` is a call-site
  rename of the import.

- `copyAppearance: 'text' | 'icon' = 'text'` (attribute `copy-appearance`, reflected) — how the
  header's copy control presents itself. `'text'` is the labelled button this component has always
  rendered; `'icon'` swaps the visible label for a compact glyph and promotes the same localized
  Copy/Copied/failure string to the control's accessible name

The collapse control keeps the constant `codeBlockToggle` name (`Toggle code`) in both states and
reports its state through `aria-expanded`.
A synchronous write to `collapsed` in an `lr-toggle-request` listener owns the state change.

**Methods:** `scrollToAnchor(target)` — resolves a `line-range` anchor (or a `highlights` id string
resolving to one) by scrolling its start line into view within `[part="body"]`; resolves `false`
when the anchor isn't a `line-range`, the id isn't found, or the start line is out of bounds.
`refreshTheme(): void` re-reads the resolved theme for syntax highlighting.

**Events:** `lr-copy` (frozen `detail: { ok: true, text }` — fires only after the raw `code` value
was written successfully), `lr-error` (`detail: null` — generic notification when clipboard writing
fails; `lr-copy-error` carries the full failure), `lr-load` (`detail: { highlighted: boolean }` —
`true` when the grammar loaded and the code was highlighted, fired again whenever new highlighted
output replaces the old; `false` once when no grammar exists for the current `language` and the code
renders as plain text, alongside `:state(error)`; unlike `wa-error`, a missing grammar never fires
`lr-error`), `lr-copy-error` (frozen `detail: { ok: false, text, reason, error }`, where `reason` is
`'unsupported' | 'denied' | 'failed'`), `lr-toggle-request` (cancelable;
`detail: { expanded }` is the proposed next state; canceling leaves the host `collapsed` property
unchanged),
`lr-toggle` (`detail: { expanded: boolean }` — the committed state after the request is accepted),
`lr-line-activate` (`detail: { line: number }` — a gutter line number was activated while
`activatableLines` is set),
`lr-text-select` (`detail: { text, anchor, rects }` — a text selection inside the code body ended;
`anchor` is a `line-range` anchor covering the selected lines)

**Slots:** default — the code as light-DOM text when `code` is empty (read as source, not
projected; see light-DOM source above). `header-actions` — extra controls for the header row, rendered after the copy control.
Their presence alone is enough to render the header, and appending or removing such a child at any
time brings the header into existence or retires it (the host's own light DOM is observed; no
property write is needed).

**CSS parts:** `base`, `header`, `filename`, `language`,
`copy-button` (the copy control, a composed `<lr-icon-button>` as of 16.0.0; it also carries
`copy-button-text` or `copy-button-icon` for the active `copyAppearance`, so match it by token —
`[part~="copy-button"]` — not by exact value), `copy-button-text` / `copy-button-icon` (the copy
control in each appearance), `copy-button-control` (the copy control's own native `<button>`;
`copy-button__button` is the same node), `copy-button__copy-icon` / `copy-button__success-icon` /
`copy-button__error-icon` (the icon-appearance glyph at rest, after a successful copy and after a
failed one), `copy-button__feedback` (visually hidden, `aria-hidden` mirror of the copy outcome text,
empty at rest),
`header-actions` (the wrapper around the `header-actions` slot; it carries the `hidden` attribute
and computes to `display: none` whenever nothing is assigned, so an empty slot contributes no
header gap — a rule that sets `display` on it must qualify itself with `:not([hidden])`),
`toggle`, `body`, `pre`, `limit` (the syntax-highlighting ceiling notice),
`code`, `line-highlight` (a line marked by `highlightLines` or a `line-range` entry in `highlights`),
`line-button` (a gutter line-number button, only rendered while `activatableLines` and `lineNumbers`
are both set)

The full highlighter loads when a language needs a bundled grammar. Numbered lines keep the same
spacing when the gutter becomes interactive. Highlighted lines have a visible edge and a localized description. Active lines announce their
active state. Copy actions announce the localized clipboard result.

**Border reaches the composed copy control the same way background/color/radius do.** This
component paints no resting border of its own, so it relays no `--_lr-icon-button-border-default`
into the copy control's private fallback tier — but that absence is not a gap. The public
`--lr-icon-button-border` (and its `-hover`/`-active` variants) is the FIRST arm of the token
chain, resolved by ordinary custom-property inheritance regardless of whether this component
relays a default for that same property, so setting it on this element or an ancestor reaches the
copy control exactly as the background/color/radius tokens do. A component with no resting
border simply has no default to relay, which is different from border theming being broken. Size
remains the one exception that does not cross this way: use `--lr-theme-icon-button-size`, never
`--lr-icon-button-size`, as noted above.

**Custom states:** `:state(loading)` (a `language` is set and its grammar or the highlighter is
still loading), `:state(error)` (no grammar exists for the current `language`; plain text renders),
`:state(highlighted)` (the code is rendered with syntax highlighting). None applies while
`language` is unset or the source exceeds the highlighting ceiling.

**Syntax colors:** `--comment-color`, `--keyword-color`, `--operator-color`, `--string-color`,
`--constant-color`, `--function-color`, `--type-color`, `--variable-color`, `--property-color`,
`--tag-color`, `--selector-color`, `--inserted-color` and `--deleted-color` recolor highlighted
tokens of that category in both the light and dark themes. Each is unset by default, which keeps
the Shiki theme's own token color. Tokens are classified from their TextMate scopes; the plain-text
fallback has no tokens to recolor.

```css
lr-code-block { --keyword-color: var(--lr-color-brand); --string-color: var(--lr-color-success); }
```

**Themeable custom properties:** `--lr-code-block-padding` controls code padding, `--lr-code-block-radius`
controls the frame corners, and `--lr-code-block-header-bg`, `--lr-code-block-header-color` and
`--lr-code-block-line-number-color` set the header background, filename color and gutter color.
`--lr-code-block-border` (default `var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`)
and `--lr-code-block-bg` (default `var(--lr-color-surface)`; highlighted code paints its theme
background over it) style the frame; `--lr-code-block-header-padding` (default `var(--lr-space-xs)
var(--lr-space-s)`) and `--lr-code-block-header-border` (default `var(--lr-border-width-thin) solid
var(--lr-color-border-subtle)`, the rule under the header) style the header.
`--lr-code-block-toggle-bg`, `--lr-code-block-toggle-hover-bg`, and `--lr-code-block-toggle-active-bg`
style the disclosure. `--lr-code-block-gutter-bg`, `--lr-code-block-gutter-hover-bg`, and
`--lr-code-block-gutter-active-bg` style the line buttons. Each token applies to its own state.
`--lr-code-block-toggle-color` (default `var(--lr-color-text-quiet)`), `--lr-code-block-toggle-hover-color`
(default `var(--lr-color-brand)`) and `--lr-code-block-toggle-active-color` (default
`var(--lr-code-block-toggle-hover-color)`) set the disclosure glyph color at rest, hovered and
pressed; `--lr-code-block-gutter-hover-color` (default `inherit`, so it keeps the line-number color)
sets the hovered line button's text color.
`--lr-code-block-max-height` (default `none` — an independently
settable scroll cap; a `max-height` attribute writes the same property inline on `body` and wins),
`--lr-code-block-font` (default
`var(--lr-font-mono)`, the library's shared monospace stack), `--lr-code-block-tab-size` (default `2` — tab width for the
rendered code, applied to `[part='pre']`), `--lr-code-block-line-height` (default
`var(--lr-line-height-normal)`, applied to the pre element with the gutter's minimum row height
preserved for numbered lines), `--lr-code-block-active-line-outline-color` (default
`var(--lr-color-brand)` — the outline around the line marked active by `active-highlight-id`),
`--lr-code-block-highlighted-line-bg` (default `var(--lr-color-warning-quiet)` — the background of a
line marked by `highlight-lines` or a `line-range` entry in `highlights`, in both the light and
dark-theme rendering paths), `--lr-code-block-language-bg` (default `var(--lr-color-brand-quiet)`)
and `--lr-code-block-language-color` (default `var(--lr-color-brand)`) — the header `language` pill's
background and text color, independent of the active-line outline above — plus shared tokens
`--lr-color-border-subtle`, `--lr-radius`,
`--lr-color-surface`, `--lr-space-xs/-s/-m`, `--lr-font`, `--lr-color-text-quiet`,
`--lr-color-text`, `--lr-color-brand`/`-brand-quiet`, `--lr-transition-interactive`,
`--lr-focus-ring-width/-color/-offset`. `body`, the scroll container, also honors the opt-in
theme-level `--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color`
hooks (defaults `auto`/`auto`/`auto`, matching its previous unconditional `scrollbar-width: auto`) — set
any of them on `:root` or any ancestor for one declaration to retheme every internal scroll container in the library, including
`lr-table`, `lr-virtual-list`, `lr-scroller`, `lr-carousel`, and `lr-code-editor`.

`base` is a flex column and `body` grows to fill whatever block space an explicitly sized host
(`block-size: 100%` in a bounded parent, a pixel size, or a flex/grid allocation) gives it, still
capped by `--lr-code-block-max-height` and still independently scrollable. An unsized host stays
content-sized, including inside a grid/flex item stretched to a taller row.

`--lr-code-block-tab-size` carries the same default as `--lr-code-editor-tab-size`, so the editable
and read-only code surfaces agree on what a literal tab looks like. It is declared as a `var()`
fallback **at the point of use, not on `:host`** — a `:host` rule is re-stamped on every instance and
shadows any inherited value, so a page- or container-level declaration could never reach it. It is
also never written as an inline `tab-size`: `shiki` puts its own `style` attribute on the highlighted
`<pre>`, and an inline declaration is the one thing a host override cannot beat. `<lr-markdown>` and
`<lr-markdown-core>` carry the same fallback for their own `code-block` part because they are
**sibling** custom elements rather than descendants of this one — no single declaration covers both.
Both surfaces preserve lines with `white-space: pre` and scroll horizontally, keeping tab stops consistent.

`--lr-code-block-active-line-outline-color` retints just the active line's outline and leaves every
other `--lr-color-brand` surface in the component — hover states, the focus
ring — alone. It too is an inline `var()` fallback rather than a `:host` declaration, deliberately,
so it inherits: set it on the element, on an ancestor, or at the theme level.
`--lr-code-block-language-bg`/`--lr-code-block-language-color` retint the header language pill on
their own, independent of both the active-line outline and the hover/focus states.

`--lr-code-block-highlighted-line-bg` follows the same pattern: an inline `var()` fallback (not a
`:host` declaration) so it inherits, retinting just the highlighted-line background and leaving every
other `--lr-color-warning-quiet` surface alone.

**Optional peer deps:** `shiki` — requested only when syntax highlighting is used and shared by
code blocks on a page. Languages load on demand. If the peer or requested language is unavailable,
every instance retains a readable plain-text fallback; install it with `pnpm add shiki` to enable
highlighting.

```ts
import { html } from "lit";
import "@aceshooting/lyra-ui/components/lr-code-block.js";

const view = html`<lr-code-block
  language="typescript"
  filename="sum.ts"
  collapsible
  max-height="20rem"
  .code=${`export function sum(a: number, b: number) {\n  return a + b;\n}`}
  @lr-copy=${(e) => console.log("copied", e.detail.text)}
></lr-code-block>`;
```

Set `line-numbers` when source context benefits from numbered lines. The option does not change the
raw `code` value or the `lr-copy` event payload.

A decorative `<lr-skeleton shape="rect">` placeholder (with its own announcements disabled and
`aria-busy="true"` on the host) stands in only while shiki itself is loading for the very first time
on the page and `language` is set — it is
deliberately _not_ shown again for a later per-language grammar fetch (that's typically fast, and the
plain-text fallback already reads fine as a placeholder for it). Internally, a shiki `transformer`
(`partTransformer`) rewrites shiki's generated `<pre>`/`<code>` nodes in a single pass to carry this
component's own `part="pre"`/`part="code"` hooks and strips shiki's default `tabindex="0"` from
`<pre>`, since `[part="body"]` is already the single scrollable/focusable region (`role="group"`,
`tabindex="0"`) for the code area. Dark mode is handled via shiki's own "dual themes" feature: every
token carries its light color as a plain inline `color`/`background-color` and its dark color in
`--shiki-dark`/`--shiki-dark-bg` custom properties. The component watches its resolved Lyra theme
tokens and sets `data-dark-theme="true"` on the code body when the effective surface is dark; an
`!important` state rule then activates Shiki's dark values. This follows explicit Lyra theme
overrides instead of consulting `prefers-color-scheme` directly. Shiki's generated colors are the
one deliberate exception to every other color being a `--lr-*` token.

**Known gotchas:**

- The default JavaScript highlighting engine needs no extra Content-Security-Policy source. The opt-in
  `createShikiOnigurumaEngine()` fetches `onig.wasm` from the package's own location (add that
  origin to `connect-src`) and compiles it, which needs `'wasm-unsafe-eval'` in `script-src`.
- The copy button is on by default; hide it with the `without-copy-button` presence attribute
  (`?without-copy-button=${hidden}` works in a Lit template).
- if `code` or `language` changes while highlighting is loading, only the result matching the
  current values is rendered.
- a malformed `code`/`language` combination that makes shiki's `codeToHtml()` throw falls back to
  plain text silently, not a blank code block.
- the "Copied!" label appears only after clipboard fulfillment and reverts to "Copy" after 1500ms.
  Rejection or an unavailable clipboard instead shows the localized failure state and emits
  `lr-error` plus `lr-copy-error`; the helper resolves the clipboard from the element's current
  `ownerDocument`, including after adoption.

---

## `lr-code-block-core`

Assign a new `languages` map to update available grammars. The component takes a snapshot of the supplied map.

A build-lean sibling of `<lr-code-block>` above, for a consumer whose `languages` map already
covers every language it will ever render. Where `<lr-code-block>` can call
`loadShikiHighlighter()` — the default ~200-language dynamic-import table loader, whose bundled
lookup table a bundler can't statically narrow away even when a consumer never actually uses it —
this component's own module never imports or calls that function at all. It only ever calls
`loadShikiHighlighterCore(languages)` (shiki's "fine-grained bundle" recipe: `createHighlighterCore()`
plus the JavaScript engine by default, seeded with the resolved grammars in `languages`; a lazy grammar
is loaded only when requested), so a consumer
importing this entry point instead of `components/lr-code-block.js` gets a build genuinely free of shiki's full
language table.

Direction behaves exactly as described for `<lr-code-block>` (**Direction** above).

Removing `code`, `language`, or `highlight-lines` treats that input as absent: source becomes empty,
an absent language selects plain text, and attribute-based emphasis clears. Removal preserves Lit's
`null` property readback; an explicitly empty attribute stays an empty string, and a later value
resumes normal rendering. Highlighted gutter labels and locale-formatted line numbers follow live
`.strings` and inherited or explicit locale changes. Unrelated updates retain the existing
highlighted markup.

A `language` value absent from `languages` always renders the plain `<pre><code>` fallback — there is
no default/full-table highlighter here to fall back to, unlike `<lr-code-block>`'s dynamic-import
path for an unmapped language, and reports `:state(error)` with an `lr-load` whose `detail.highlighted` is `false`. That fallback is
the _default_ rendering path, not a degraded one, same as `<lr-code-block>`'s own plain-text
fallback. The custom states, `lr-load`, the `copy-button__*` parts and the syntax color properties
behave as described for `<lr-code-block>`. Everything else — `code`/`language`/
`filename`/`withoutCopyButton`/`collapsible`/`collapsed`/`maxHeight`, the copy button, the collapse header
toggle, the loading-skeleton behavior while the fine-grained highlighter resolves — matches
`<lr-code-block>` exactly, including its CSS parts, themeable custom properties, and stylesheet
(this component reuses `code-block.styles.ts` directly). Its inclusive syntax-highlighting ceiling
of 8,192 UTF-16 code units also matches: larger source stays fully readable as plain text with a
localized `limit` notice when `language` is set, without a loading skeleton. Highlight changes
patch existing lines without retokenizing, and gutter navigation reuses the source lines.

**Properties:**

- `code: string = ''` — the raw source text.
- `language: string = ''` — a shiki-recognized language id or alias; when unset, or when it isn't a
  key in `languages`, the code renders as plain unhighlighted text — this component has no
  default/full-table highlighter to fall back to.
- `filename: string = ''` — shown in the header, when set.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — names the internal focusable code-body
  region; otherwise a localized filename/language description is generated.
- `collapsible: boolean = false` (reflected) — shows the collapse/expand chevron button.
- `collapsed: boolean = false` (reflected) — only has a visible effect while `collapsible` is also
  true.
- `withoutCopyButton: boolean = false` (attribute `without-copy-button`, reflected) — hides the
  copy-to-clipboard button.
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"20rem"`); once set, the
  code scrolls internally past this height instead of growing the page.
- `lineNumbers: boolean = false` (attribute `line-numbers`, reflected) — displays one-based line
  numbers for highlighted and plain output.
- `highlightLines: string = ''` (attribute `highlight-lines`) — comma-separated 1-based inclusive
  line ranges (e.g. `"3-5,7"`) to visually emphasize. Declarative sugar over `highlights` — merges
  with, and renders identically to, any `line-range` entries there. Malformed segments are ignored
  while valid segments still apply.
- `activatableLines: boolean = false` (attribute `activatable-lines`) — turns the
  (`lineNumbers`-gated) gutter into a roving-tabindex group of buttons emitting `lr-line-activate`.
  Has no effect while `lineNumbers` is unset. If controlled `code` shrinks while a line owns
  focus, focus follows the clamped surviving line; moving focus elsewhere during that update wins.
- `highlights: readonly LyraHighlight[] = []` (attribute: false) — host-supplied highlights to paint over the
  code. Only `line-range` anchors are meaningful here — every other `LyraAnchor` kind is ignored.
- `activeHighlightId: string | null = null` (attribute `active-highlight-id`) — the `highlights`
  entry, if any, currently treated as active (`data-active` on its lines).
- `anchorKinds: LyraAnchor['kind'][] = ['line-range']` — readonly, for the shared anchor-target
  contract, identical to `<lr-code-block>`.
- `languages: Readonly<Record<string, ShikiLanguageSource>> = {}` (attribute: false) — grammar definitions this
  instance can highlight, e.g. `{ json: jsonGrammar }` (import from `shiki/langs/<name>.mjs`), or a
  lazy loader per key, e.g. `{ bash: () => import('@shikijs/langs/bash') }`. Concurrent requests
  share a load per highlighter and key. Successful loads are cached, and a later request retries
  a failure. Unused loaders do not run. Empty
  (the default) never highlights at all — every `language` renders the plain-text fallback, and so
  does a key whose lazy loader rejects.
  If `languages` changes while highlighting is loading, only results for the current map can update
  the displayed code. For a
  TypeScript annotation, use `import type { ShikiLanguageSource } from
'@aceshooting/lyra-ui/components/lr-code-block-core.js'`; the type-only
  granular import emits no registration side effect. Grammars registered with
  `registerCodeGrammar()` (see `<lr-code-block>`) also count as supplied here; an entry in this map
  wins for the same language.
- `copyAppearance: 'text' | 'icon' = 'text'` (attribute `copy-appearance`, reflected) — identical to
  `<lr-code-block>`'s own property: `'text'` is the labelled button, `'icon'` swaps the visible label
  for a compact glyph and promotes the same localized string to the control's accessible name

The collapse control keeps the constant `codeBlockToggle` name (`Toggle code`) in both states and
reports its state through `aria-expanded`.
A synchronous write to `collapsed` in an `lr-toggle-request` listener owns the state change.

More properties: `label` (accessible name alias, identical to `<lr-code-block>`), `without-copy`: see the component JSDoc. `without-dedent`: see the component JSDoc.
`wrap`: see the component JSDoc.

**Methods:** `scrollToAnchor(target)` — resolves a `line-range` anchor (or a `highlights` id string
resolving to one) by scrolling its start line into view within `[part="body"]`; resolves `false`
when the anchor isn't a `line-range`, the id isn't found, or the start line is out of bounds.
`refreshTheme(): void` re-reads the resolved theme for syntax highlighting.
Identical behavior to `<lr-code-block>`'s own method.

**Events:** the same fulfilled-only `lr-copy`, generic `lr-error`, full `lr-copy-error`, cancelable
`lr-toggle-request`, committed `lr-toggle`, `lr-load`, and `lr-line-activate` contracts as
`<lr-code-block>` (`lr-load` carries `detail: { highlighted }` once highlighting settles for the
current `language`); `lr-text-select` (`detail: { text, anchor, rects }` — a text selection inside
the code body ended; `anchor` is a `line-range` anchor covering the selected lines).

**Slots:** default (light-DOM code fallback when `.code` is unset) and `header-actions` — identical to `<lr-code-block>`'s own slots.

**CSS parts:** `base`, `header`, `filename`, `language`, `copy-button`, `copy-button-text`,
`copy-button-icon`, `copy-button-control`, `header-actions`, `toggle`, `body`, `pre`, `code`, `line-highlight`, `line-button`, `limit` —
identical set to `<lr-code-block>`.

Further CSS parts: `copy-button__button`: Alias of `copy-button-control`. `copy-button__copy-icon`:
The copy glyph at rest while `copyAppearance` is `'icon'`. `copy-button__error-icon`: The error
glyph after a failed copy while `copyAppearance` is `'icon'`. `copy-button__feedback`: Visually
hidden, `aria-hidden` mirror of the copy outcome text; empty at rest. `copy-button__success-icon`:
The check glyph after a successful copy while `copyAppearance` is `'icon'`.

**Themeable custom properties:** identical to `<lr-code-block>`, including `--lr-code-block-padding`,
`--lr-code-block-radius`, `--lr-code-block-border`, `--lr-code-block-bg`,
`--lr-code-block-header-bg`, `--lr-code-block-header-padding`, `--lr-code-block-header-border`,
`--lr-code-block-header-color` and `--lr-code-block-line-number-color`, and the `--lr-code-block-toggle-bg*` and
`--lr-code-block-gutter-bg*` state tokens. `--lr-code-block-max-height`
(independently settable; an authored `max-height` attribute wins inline),
`--lr-code-block-font`, `--lr-code-block-tab-size` (default `2`, applied to `[part='pre']`),
`--lr-code-block-line-height` (default `var(--lr-line-height-normal)`),
`--lr-code-block-active-line-outline-color` (default `var(--lr-color-brand)`),
`--lr-code-block-highlighted-line-bg` (default `var(--lr-color-warning-quiet)`),
`--lr-code-block-language-bg` (default `var(--lr-color-brand-quiet)`), and
`--lr-code-block-language-color` (default `var(--lr-color-brand)`), plus the same shared
tokens, including the `--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks `body` honors —
this component reuses `<lr-code-block>`'s stylesheet, so both share exactly the same scroll
container. The last five are inline `var()` fallbacks at the point of use rather than `:host`
declarations, so a page-, container-, or theme-level value reaches them; see `<lr-code-block>` above
for the full rationale, including why `<lr-markdown>`/`<lr-markdown-core>` must declare the tab-size
fallback separately. `base` is a flex column and `body` grows to fill whatever block space a
explicitly sized host gives it too, identically to `<lr-code-block>` above.

More themeable custom properties: `--comment-color`: Color of highlighted comments and quotes. Unset
keeps the theme color. `--constant-color`: Color of highlighted numbers, booleans, constants and
entities. Unset keeps the theme color. `--deleted-color`: Color of highlighted deleted diff lines.
Unset keeps the theme color. `--function-color`: Color of highlighted functions and decorators.
Unset keeps the theme color. `--inserted-color`: Color of highlighted inserted diff lines. Unset
keeps the theme color. `--keyword-color`: Color of highlighted keywords, storage modifiers, doctypes
and headings. Unset keeps the theme color. `--operator-color`: Color of highlighted operators and
punctuation. Unset keeps the theme color. `--property-color`: Color of highlighted properties, keys
and attribute names. Unset keeps the theme color. `--selector-color`: Color of highlighted CSS
selectors. Unset keeps the theme color. `--string-color`: Color of highlighted strings, regular
expressions, links and raw text. Unset keeps the theme color. `--tag-color`: Color of highlighted
markup tags. Unset keeps the theme color. `--type-color`: Color of highlighted types, classes and
built-ins. Unset keeps the theme color. `--variable-color`: Color of highlighted variables and
interpolations. Unset keeps the theme color.

**Optional peer deps:** `shiki` (specifically its `shiki/core`, `shiki/engine/javascript` (the default), and `shiki/themes/github-{light,dark}.mjs` subpaths — never
`shiki`'s main entry point, which is what carries the ~200-language table this component exists to
avoid). Building the
fine-grained highlighter is cached per `languages` object identity. A bounded weak cache also shares
recently used equivalent, deeply frozen plain grammar maps, including the detached snapshots owned
by separate component instances. Grammar contents and property/array order must agree completely;
mutable or unusual inputs keep identity-only caching. Highlighters returned by the public loader
can therefore be shared across equivalent frozen maps. Passing a stable module-level `languages`
constant also avoids repeated component snapshots.

```ts
import { html } from "lit";
import jsonGrammar from "shiki/langs/json.mjs";
import "@aceshooting/lyra-ui/components/lr-code-block-core.js";

const languages = { json: jsonGrammar };
const view = html`<lr-code-block-core
  language="json"
  .languages=${languages}
  .code=${'{"ok": true}'}
></lr-code-block-core>`;
```

**Known gotchas:**

- there is no default highlighter and no dynamic-import fallback table — a `language` you haven't
  added to `languages` will never highlight, no matter how common that language is elsewhere. Reach
  for `<lr-code-block>` instead if you need to support an open-ended set of languages without
  pre-declaring each one.
- Pass a stable, module-level `languages` constant to avoid repeated snapshots on parent renders.
  Equivalent frozen maps can share a recently used highlighter, but that bounded weak reuse is an
  optimization: callers must not depend on distinct frozen map objects producing distinct cores.

---

**State tokens:** `--lr-code-block-toggle-hover-bg` and `--lr-code-block-toggle-active-bg` set the disclosure control's hovered and pressed backgrounds; `--lr-code-block-gutter-hover-bg` and `--lr-code-block-gutter-active-bg` do the same for the line buttons. `--lr-code-block-toggle-color` (default `var(--lr-color-text-quiet)`), `--lr-code-block-toggle-hover-color` (default `var(--lr-color-brand)`) and `--lr-code-block-toggle-active-color` set the disclosure glyph color per state, and `--lr-code-block-gutter-hover-color` (default `inherit`) the hovered line button's text.

## `lr-model-settings-panel`

`readonly` locks both controls. `size` sets the shared picker and slider size, with a default of `m`.
The panel supplies localized field labels and a model placeholder. Use the standalone controls for custom validation text or field labels.

When an updated temperature range or step corrects the current value, the panel emits `lr-change` after rendering the corrected slider. `--lr-model-settings-panel-bg`, `--lr-model-settings-panel-border-color`, `--lr-model-settings-panel-radius` and `--lr-model-settings-panel-padding` style its frame.

A fixed composition of `<lr-model-select>` and `<lr-slider>` into one agent-configuration card:
pick a provider's model, then tune its sampling temperature. First-party invention (no Web Awesome
equivalent). Not a generic layout shell — it exists so a consumer doesn't have to re-wire the same
two child `lr-change` events into one combined settings object by hand every time this pairing
comes up.

Every prop here is a plain pass-through to (or mirror of) the matching child control's own prop of
the same/similar name — see `lr-model-select` and `lr-slider` themselves for the exact semantics
of `catalog`/`allowCustom` and `temperatureMin`/`temperatureMax`/`temperatureStep`.

**Properties:**

- `provider: string = ''` — informational provider badge, passed straight through to the internal
  `lr-model-select`.
- `catalog?: LyraCatalog<LyraModelCatalogEntry>` (attribute: false, JS-only) — a readonly string
  catalog or readonly object-row catalog (every entry must be one shape or the other, never mixed);
  passed straight through to the internal `lr-model-select`, with the shared unique, nonempty,
  first-wins catalog projection also used for this panel's `inCatalog` event field. The array is
  clone-owned, bounded, and frozen; reassign a new catalog array after changing its rows.
- `model: string = ''` — the current model id.
- `allowCustom: boolean = false` (attribute `allow-custom`) — lets the model control accept a value
  outside `catalog`; passed straight through.
- `temperature: number = 1` — the current sampling temperature. `1` is the midpoint of the default
  `[0, 2]` range and matches both OpenAI's and Anthropic's own provider default; reassign it yourself
  if your provider differs.
- `temperatureMin: number = 0` (attribute `temperature-min`)
- `temperatureMax: number = 2` (attribute `temperature-max`)
- `temperatureStep: number = 0.1` (attribute `temperature-step`)
- `layout: 'vertical' | 'compact' = 'vertical'` (reflected) — `vertical` stacks full-width rows with
  visible labels; `compact` runs the same two rows side by side with a smaller, uppercase temperature
  caption, for toolbars/sidebars where the vertical layout's height doesn't fit.
- `disabled: boolean = false` (reflected) — disables the panel as a unit by forwarding to _both_
  internal `lr-model-select` and `lr-slider`; a wrapping `<fieldset disabled>` alone would not
  reach either, since a form-associated control's own `disabled` IDL property/attribute is never
  mutated by fieldset cascading.
- `readonly: boolean = false` (reflected) — makes both internal controls read-only.
- `size: LyraSize = 'm'` (reflected) — shared size tier forwarded to both internal controls.

The panel snapshots `catalog` before forwarding it to the model picker. Its own deep input budget
can omit rows before the child reaches its catalog ceiling. A localized `catalogPickerInputLimit`
notice in the panel's `part="limit"` discloses that outer loss from the original assignment,
independently of the child's notice. Rebinding the retained snapshot preserves it; a fresh input
below the limit clears it. Initial mounting and reconnecting are quiet; later changed input loss
is politely announced.

**Events:** `lr-change` — `detail: { model: string; inCatalog: boolean; temperature: number }`.
Fires whenever _either_ child control's own `lr-change` fires, and always carries the full current
settings snapshot, not just whichever field actually changed. `inCatalog` is recomputed fresh from
`catalog`/`model` on every emission (mirroring `lr-model-select`'s own `effectiveEntries` logic)
rather than cached from the last child event, so it's still correct even when `model` was just
assigned directly instead of via the child's own event. The nested selector's native `focus` and
`blur` events, its `lr-change-request` and its `lr-show`/`lr-hide`/`lr-after-show`/`lr-after-hide`
popup lifecycle remain contained at that child boundary; the panel does not declare or relay them.

**Slots:** none — this is a fixed two-control composition, not a generic layout shell.

**CSS parts:** `base`, `model-row`, `model-select`, `model-label` (forwarded visible internal
selector label), `temperature-row`, `temperature-label`, `temperature-value`, `limit` (outer catalog
input-loss notice)

**Themeable custom properties:** `--lr-model-settings-panel-bg` (default `var(--lr-color-surface)`),
`--lr-model-settings-panel-border-color` (default `var(--lr-color-border-subtle)`),
`--lr-model-settings-panel-radius` (default `var(--lr-radius)`), and
`--lr-model-settings-panel-padding` (default `var(--lr-space-l)`, or `var(--lr-space-m)` in `layout="compact"`)
style the panel frame;
`--lr-model-settings-panel-max-inline-size` — the card's own width
ceiling (default `var(--lr-size-28rem)`). Set a length to retune it, or `none` for a full-width
card. `layout="compact"` uncaps the card by default and reads the same name, so a length narrows a
compact card too. The panel also sets `--lr-model-select-max-inline-size: none` on its own
`[part="model-row"]`, so the nested selector fills the row rather than stopping at its standalone
24rem ceiling — set that name on the row to re-cap it. Otherwise it consumes shared tokens
`--lr-space-l/-m/-s/-xs`, `--lr-color-border-subtle`, `--lr-radius`, `--lr-color-surface`,
`--lr-color-text`, `--lr-color-text-quiet`.

**Optional peer deps:** none — it composes the library's own `<lr-model-select>` and `<lr-slider>`
internally (both imported unconditionally as side effects, not optional).

```html
<lr-model-settings-panel provider="OpenAI" model="gpt-4o" temperature="0.7"></lr-model-settings-panel>

<lr-model-settings-panel layout="compact"></lr-model-settings-panel>
<script type="module">
  const [panel, compactPanel] = document.querySelectorAll("lr-model-settings-panel");
  panel.catalog = ["gpt-4o", "gpt-4o-mini", "gpt-4.1"];
  panel.addEventListener("lr-change", (e) => console.log(e.detail));
  compactPanel.catalog = catalog;
</script>
```

The internal `lr-slider` renders with its own value readout suppressed (`.withValue=${false}`);
the current temperature is instead shown via this component's own `[part="temperature-value"]` span,
which formats `temperature` through the cached `Intl.NumberFormat` for the effective locale with up
to 20 fractional digits, matching `lr-slider`'s own numeric readout. For example, `temperature="0.7"`
under `locale="de-DE"` displays `0,7`. When the full decimal expansion would exceed 24 characters —
reachable only through an extreme `temperatureMin`/`temperatureMax`/`temperatureStep` combination —
the readout switches to bounded scientific notation at up to 6 significant digits instead, so
`1e308` renders as `7E+307` rather than a 300-digit string that would overflow the label.

The panel's own `temperature` property mirrors the nested slider's _live_ value on every one of its
`lr-input` events (drag/key-repeat), not just its committed `lr-change` — so `temperature` (and
the visible readout) tick continuously during a drag, but the panel's own `lr-change` event only
fires once the slider's own `lr-change` commits (pointerup/keyup) or the model changes; reading
`.temperature` mid-drag will already reflect the live position even though no `lr-change` has fired
yet for it.

**Known gotchas:**

- `catalog` is JS-only (`attribute: false`) — set it via a property binding (`.catalog=`), never as
  an HTML attribute, same requirement as the underlying `lr-model-select`.
- `layout="compact"` removes the host's own `max-inline-size` cap (`28rem` in `vertical` layout)
  entirely, so a compact panel can grow as wide as its container/flex context allows.
- The nested `lr-model-select`'s own `max-inline-size` (sized for a standalone dropdown) is
  overridden to `100%`/`none` inside `[part="model-row"]` so it fills the card's full width — a
  detail only worth knowing if you're targeting `lr-model-select` internals with your own CSS
  through this component.

---

## `lr-audio-visualizer`

Whitespace-only name overrides use the same fallback as an omitted name.

A presentational, canvas-drawn voice-activity visualization (bars or waveform) — the
LiveKit-BarVisualizer counterpart for this library. Driven by a `MediaStream` (lazily wired to a
WebAudio `AnalyserNode`), a numeric `level` for hosts that already compute levels (e.g.
`<lr-push-to-talk>`'s `lr-level`), or `state` alone for an ambient animation when no real signal
exists. A real signal (`stream` or `level`) always drives amplitude regardless of
`prefers-reduced-motion`; only the signal-less ambient animation is throttled under reduced motion.

**Properties:** `stream: MediaStream | null = null` (attribute: false) — a live capture stream, lazily
wired to a WebAudio `AnalyserNode`; `level: number | null = null` — a pre-computed 0–1 amplitude for
hosts that already have one (e.g. `lr-push-to-talk`'s `lr-level` detail); `state: 'idle' |
'listening' | 'thinking' | 'speaking' = 'idle'` (reflected) — drives the signal-less ambient
animation and per-state coloring; `mode: AudioVisualizerMode = 'bars'` (`'bars' | 'waveform'`,
reflected); `barCount: number = 5` (attribute `bar-count`, normalized to an integer in `[1, 64]`);
`gain: number = 1` — multiplier applied to the resolved amplitude, with a non-finite value treated
as `1`; `label?: string` — accessible-name override. Omitting it auto-generates "Voice activity:
{state}"; an explicit empty string suppresses that default and renders an empty accessible name, so the host
becomes `role="presentation"` instead of an unnamed image.
`level` is clamped to `[0, 1]`; after gain,
waveform and bar values are clamped to `[-1, 1]` and `[0, 1]` respectively. Invalid `state` or
`mode` attribute/property writes normalize to `idle` and `bars` respectively.

**Methods:** `refreshTheme()` re-reads themeable custom properties after a runtime theme change (the
canvas resolves token values at paint time and cannot inherit `var()` directly). Canvas-bound
colors are materialized through a live DOM probe, so `currentColor` and inherited expressions
resolve in the component's theme scope while invalid values fall back safely. Assigning a detached
or empty `MediaStream` tears down the prior analyser transaction immediately and draws from
`level`/ambient state; late setup from an older stream cannot replace the current source.

**Events:** none — purely presentational.

**Slots:** none.

**CSS parts:** `base` (the root wrapper) and `canvas` (the drawing surface, `aria-hidden`). The host
supplies `role="img"` only while an author has not supplied a role; an authored role is preserved,
and removing it restores `img`. If observation cannot be established, it draws eagerly; otherwise
it waits for a valid observer entry and pauses offscreen.

**Themeable custom properties:** `--lr-audio-visualizer-color` (default `var(--lr-color-brand)` —
active bar/waveform color), `--lr-audio-visualizer-quiet-color` (default
`var(--lr-color-brand-border-normal)` — inactive/idle color, chosen for WCAG 1.4.11 non-text
contrast against `--lr-color-surface`), and `--lr-audio-visualizer-height` (default
`var(--lr-size-3rem)` — the host's block size). `--lr-audio-visualizer-ambient-duration` (default
`var(--lr-duration-ambient)`) is the time-only `ms`/`s` duration of one signal-less ambient pulse
or sweep. It retimes this visualizer alone; compound transition values and invalid values fall back
to the shared duration, while reduced-motion ambient output remains static.

## `lr-branch-picker`

For the previous and next buttons, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

Set `disabled` to disable both chevrons and their toolbar actions while preserving the current position.

The "‹ Version 2 of 5 ›" navigator across regenerated/edited variants of one message. Pure controlled: it
never mutates its own `index` — the same contract `<lr-pagination>` already establishes for
`page`. The host listens for `lr-branch-change`, swaps the displayed branch content, and applies
the new `index` back. Renders nothing at all while `count < 2`, so a host can bind it unconditionally
on every message regardless of whether that message actually has multiple branches yet.

**Properties:** `index: number = 0` (reflected) and `count: number = 1` (reflected) — the current
0-based branch and the total branch count. `disabled: boolean = false` (reflected) — disables both
chevrons and toolbar actions while preserving position. `label?: string` — accessible name for the group.
Omitting it localizes the default `branchPickerLabel` message; an explicit empty string suppresses
that default and renders no label.

**Methods:** `focus(options?)` forwards to the currently enabled chevron (falling back to the first
rendered chevron), `blur()` blurs both chevrons, `click()` activates that same enabled target, and
`getToolbarActions()` returns the ordered logical actions used by an enclosing message toolbar.

**Events:** `lr-branch-change` — a branch navigation was requested. `detail: { index }`, always a
valid target (never past either bound); the consumer applies `index` after switching the displayed
branch content. When an applied index disables the focused chevron, the opposite chevron takes
focus. `lr-toolbar-actions-change` is the no-detail coordination event emitted when the
provider's logical toolbar actions change availability or order.

**CSS parts:** `base` (the group wrapper, `role="group"`), `previous-button`, `next-button`,
`previous-glyph` and `next-glyph` (the chevron inside each button — target these to swap the
arrow without restyling the button), and `position` (the visible "Version 2 of 5" text).

## `lr-message-actions`

Set `disabled` to disable all built-in controls and make slotted actions inert.

The per-message action toolbar for `lr-chat-message`'s `actions` slot: opt-in built-ins (copy /
regenerate / edit / feedback) that emit intent events, plus a default slot for custom controls (e.g.
a slotted `lr-branch-picker`). `role="toolbar"` with WAI-ARIA APG roving-tabindex; ArrowLeft/
ArrowRight (RTL-aware) plus Home/End move focus across every stop — built-ins and slotted controls
alike. Composite controls expose ordered logical actions through the exported
`LyraToolbarActionProvider` protocol, so implementation nodes stay private while the toolbar can
focus and set each logical tab stop. Providers announce order/availability changes with
`lr-toolbar-actions-change`; plain authored controls remain observed in light DOM.
Disabled, hidden, `aria-hidden`, `aria-disabled`, inert, or no-longer-actionable controls (including
controls beneath an unavailable ancestor) are excluded before the usable roving fallback is chosen.
Those states and `tabindex` are observed live, not only at mount/slot assignment; former stops are
cleared immediately. Slotted custom elements contribute their actual composed action targets rather
than their host merely because it has a `focus()` method; multiple nested actions (for example both
feedback thumbs or branch-picker buttons) remain distinct stops. If the focused action is removed or
becomes unavailable, focus moves to the nearest survivor or the stable toolbar, without overriding a
newer external focus move. Keyboard movement starts from the action that actually received the event,
even after a controlled state write changed the remembered stop.

ArrowLeft/ArrowRight/Home/End from a slotted feedback comment editor, or any slotted text field,
remain native editing keys, and a key a slotted control already handled (`preventDefault()`, as an
open `lr-menu` does) stays with it. Items of a slotted composite widget (an open menu, a listbox)
are never toolbar stops. Roving navigation still operates on the actual toolbar and thumb actions.

**Properties:** `controls: MessageActionControl[] = []` (attribute: false) —
`MessageActionControl = 'copy' | 'regenerate' | 'edit' | 'feedback'` (exported here); which built-ins
render, in that order. Duplicate names are omitted first-wins before rendering, roving focus, or
intent events, so each built-in can occur at most once. `copyText: string = ''`
(attribute `copy-text`) — required for the `copy` built-in to render at all. `tooltip:
LyraCopyButtonTooltip = 'full'`, `copyLabel?: string` (attribute `copy-label`) and
`successLabel?: string` (attribute `success-label`) — forwarded unchanged to the `copy` built-in's
`lr-copy-button`, with that component's meanings: `tooltip="copy"` keeps only the copy feedback,
`"none"` disables the tooltip. Unset labels keep the copy button's localized Copy/Copied; an
explicit empty string suppresses that fallback. `feedbackRating:
MessageFeedbackValue = null` (attribute `feedback-rating`) — forwarded to the embedded, thumbs-only
`lr-message-feedback` (its `detail`/`detailFor` are never forwarded, so its detail panel never
opens). `feedbackPending: boolean` (read-only, nonreflecting) — true only while the current built-in
feedback control awaits settlement; it has no `feedback-pending` attribute or change event.
`revealOnInteraction: boolean = false` (reflected, attribute `reveal-on-interaction`) — hides
the bar until the closest `lr-chat-message` ancestor is hovered, or the toolbar contains focus. It
also stays revealed while an `lr-dropdown`, `lr-popover`, `lr-context-menu` or a picker (`lr-select`, `lr-combobox`, `lr-color-picker`, `lr-date-input`, `lr-time-input`, `lr-export-button`) opened
from a slotted control is open, since that menu sits in the browser top layer, where focus inside it does not
count as focus within the toolbar in Chromium and WebKit.
`disabled: boolean = false` (reflected) — disables all built-in controls and marks slotted actions
inert. `label?: string` — accessible name override for the toolbar. Omitting it localizes the default
`messageActionsLabel` message; an explicit empty string suppresses that default and renders no
label. `accessibleLabel: string | null =
null` (attribute `aria-label`) — overrides the toolbar's computed accessible name, winning over
`label` and the localized default; attribute-reflects from a host-level `aria-label`.

**Themeable custom properties:** `--lr-message-actions-gap` sets the spacing between toolbar controls
(default `var(--lr-space-2xs)`).

**Methods:** `finalizePendingSubmit(submissionId: string): boolean` and
`revertPendingSubmit(submissionId: string): boolean` settle only the current built-in feedback
request. Both return `false` for blank, stale, mismatched, removed, or replaced requests.

**Events:** `lr-regenerate`/`lr-edit` — a built-in was activated, `detail: null`. `lr-copy` —
frozen `detail: { ok: true, text }`, emitted only after the embedded `lr-copy-button`'s clipboard
write fulfills (bubbles/composed already, not re-emitted). A failed write surfaces generic
`lr-error` (`detail: null`) plus `lr-copy-error` with frozen
`detail: { ok: false, text, reason, error }`; `reason` is `'unsupported' | 'denied' | 'failed'`.
`lr-feedback-change`/`lr-feedback-submit-request` — bubble unchanged from the embedded, thumbs-only
`lr-message-feedback`; the frozen submit detail includes its `submissionId`, which is the value to
pass to either settlement method. A colliding event from an
arbitrary slotted child is contained at that slot boundary rather than being mistaken for a
built-in action.

Composite toolbar providers must expose nonblank action ids that are unique within that provider;
invalid actions and later duplicates are omitted before roving focus ownership.
**Slots:** default — additional controls (e.g. `lr-copy-button`, `lr-icon-button`,
`lr-branch-picker`) appended after the built-ins; they participate in the toolbar's arrow-key
navigation. A standalone `lr-toggle` (pin, read aloud) is a `LyraToolbarActionProvider` and joins the
toolbar's single roving stop through its internal button; an `lr-toggle-group` slotted here keeps its
own tab stop, and its toggles contribute no actions while grouped.

**CSS parts:** `base` (the toolbar, `role="toolbar"`), `copy-button` (the embedded
`lr-copy-button`), `regenerate-button`, `edit-button`,
`regenerate-button-control` / `edit-button-control` (each built-in action's own native `<button>` —
as of 16.0.0 both are composed `<lr-icon-button>`s, so `--lr-icon-button-*` retunes them and the
toolbar's roving tab stop is leased on the native control rather than the host), and `feedback` (the
embedded `lr-message-feedback`).

The toolbar has no `size`/`compact` property: every built-in's hit area is `<lr-icon-button>`'s
shared `--lr-icon-button-size` floor (2.25rem/36px), same as everywhere else in the library. For a
dense action row, lower `--lr-icon-button-size-scope` or `--lr-theme-icon-button-size` (not `--lr-icon-button-size`, which every
`LyraElement` re-declares on its own `:host` and so never reaches a composed child) on this element
or an ancestor, or reach a built-in's composed native control directly through
`::part(regenerate-button-control)` / `::part(edit-button-control)`. A coarse-pointer/no-hover
media rule then floors the rendered hit area at 2.75rem/44px regardless of how far a dense-row
override lowered it, so the shrink is safe on a touch device.

## `lr-message-feedback`

For the feedback buttons, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

The feedback control registers `lr-chip` when it first renders reasons. Await `updateComplete` before using a rendered chip. Server renderers can import the chip entry to include its shadow content.

Thumbs up/down for one assistant message, with an optional inline detail step (categorical reason
chips + a free-text comment) that opens as a disclosure directly below the thumbs. Emits; never
persists — a host reflects a previously-recorded rating back via `rating` (+ `disabled` for a
read-only display). Activating the pressed thumb while its detail panel is open toggles it off to
`null`. If an applicable panel was closed without changing the rating (for example with Escape),
activating the still-pressed thumb reopens it with the surviving draft. A thumbs-only control always
uses the ordinary re-activate-to-clear toggle.

Asynchronous finalization or reversion preserves focus on an outside control. Settlement retains the
existing thumb/submit fallback when focus remains within the feedback or was lost as its pending
controls became disabled.

**Properties:** `rating: MessageFeedbackValue = null` (`'up' | 'down' | null`, reflected),
`detail?: MessageFeedbackDetailConfiguration` (attribute: false) — one configuration with optional
`reasons?: readonly { id, label }[]`, `commentable?: boolean`,
`reasonSelection?: MessageFeedbackReasonSelection`, and `commentMaxLength?: number`; omit it for
thumbs-only feedback.
The record and nested reasons are a bounded clone-owned frozen snapshot; malformed, empty, blank,
and later duplicate reason ids are omitted first-wins before selection and submission. Create and
reassign a new detail record after changes.
`MessageFeedbackReasonSelection = 'multiple' | 'single'`; omitted or invalid selection mode uses
`'multiple'`. Single mode permits zero or one selected reason: activating another chip replaces
the selection, and activating the selected chip clears it. Chips retain optional pressed-button
semantics in a named group with a localized description, rather than becoming required radio
buttons. Replacing multiple mode with single mode retains the most recently selected still-valid
reason; removed reasons are pruned silently. `reasonIds` remains an array in submitted details.

`commentMaxLength` bounds the **raw draft** in UTF-16 code units, like native `maxlength`:
fractions truncate, zero permits only an empty draft, and absent, negative, nonfinite or nonnumeric
values impose no bound. An astral character counts as two units; whitespace counts before the
existing submission trim. The normalized limit reaches the native textarea. A script-written
oversized draft or a draft exceeding a newly reduced limit is preserved. Submission is refused
before creating a transaction or emitting `lr-feedback-submit-request`, and a localized
`comment-error` is linked to the actual textarea with `aria-describedby` and `aria-invalid`.
Correcting the length or removing the limit/comment field clears that length error. Replacing
`detail` also retires old pending submission IDs; stale settlement cannot apply the old policy.
Reason labels and submitted comment text remain caller content. The library localizes the
single-selection description and length error through `feedbackSingleReasonDescription` and
`feedbackCommentTooLong`.

```ts
import '@aceshooting/lyra-ui/components/lr-message-feedback.js';

const feedback = document.querySelector('lr-message-feedback')!;
feedback.detail = {
  reasonSelection: 'single', commentable: true, commentMaxLength: 500,
  reasons: [{ id: 'incorrect', label: 'Incorrect' }, { id: 'unclear', label: 'Unclear' }],
};
```

`detailFor: 'none' | 'up' | 'down' | 'both' = 'down'` (attribute `detail-for`) selects which rating
owns that one detail panel. `disabled: boolean = false` (reflected) makes a recorded rating read-only, and
`pending: boolean = false` (reflected) — set automatically when a submit listener prevents the
submission while host persistence is unresolved; all feedback controls are disabled and the panel
reports busy until that state is resolved.

When the optional comment textarea renders, `spellcheck: boolean = true`,
`autocapitalize: string = ''`, `autocorrect: boolean = true`, and
`wrap: MessageFeedbackWrap = 'soft'` forward to it; they have no effect without that textarea.
`MessageFeedbackWrap` is `'soft' | 'hard' | 'off'`, the native textarea wrap vocabulary.

**Methods:** `focus()` focuses the thumb matching the current `rating` (the up thumb when `null`);
`blur()` blurs whichever internal thumb or open detail-panel control currently holds focus; `click()` activates that same thumb when enabled.
`getToolbarActions()` returns the ordered logical thumb actions used by an enclosing toolbar.
`finalizePendingSubmit(submissionId?: string): boolean` completes a prevented submit after persistence succeeds, closing the
panel, announcing success, and returning focus to the active thumb.
`revertPendingSubmit(submissionId?: string): boolean` releases
the pending state after failure without clearing the draft or announcing success, restoring the
prior rating, panel state, selected reasons, and comment draft. A detail-panel submit remains open for retry, while a thumbs-only
submit remains panel-free; it likewise accepts an optional `submissionId` and returns `boolean`. The event
supplies a nonblank, never-reused id; a later/current settlement must use that exact id. Legacy
no-argument settlement remains available only for the first transaction that has never been
invalidated; stale or mismatched settlements return `false`.

**Slots:** none.

**Events:** `lr-feedback-change` — `detail: { rating: 'up' | 'down' | null }`, fired when a thumb's
provisional rating changes or clears. `lr-feedback-submit-request` — cancelable
`detail: { rating: 'up' | 'down' | null; reasonIds: string[]; comment: string; submissionId: string }`, fired for every
terminal thumbs-only choice/clear and by the detail panel's submit button. The pending transaction
is installed before dispatch, so even a synchronous listener may finalize/revert it safely. The
event detail is frozen.
`preventDefault()` holds the panel/control in `pending` and delays
success announcement/focus until `finalizePendingSubmit(detail.submissionId)`; call
`revertPendingSubmit(detail.submissionId)` on failure. The no-argument form is only the documented
legacy first-transaction path.
When uncanceled it retains the synchronous close/announce/focus behavior. The optional comment
`<textarea>`'s native `focus` and `blur` are re-dispatched as bubbling, composed host events.
`lr-toolbar-actions-change` is the no-detail coordination event emitted when the provider's logical
toolbar actions change availability or order.
**CSS parts:** `base` (the root), `thumbs` (wrapper around both thumb buttons), `up-button`,
`down-button`, `panel` (the inline detail disclosure, only rendered when `reasons` is non-empty or
`commentable` is set), `reasons` (the reason-chip group), `comment` (the comment `<textarea>`),
`comment-error` (the localized oversized-comment error), and
`submit-button`. The thumbs read the shared `--lr-icon-button-*` tokens (`bg`, `color`, `radius` and
their `-hover`/`-active` states), matching the `lr-icon-button` actions beside them in
`lr-message-actions`.

**Themeable custom properties:** six pressed-state hooks, three per thumb —
`--lr-message-feedback-up-active-color` (default `var(--lr-color-success)`),
`--lr-message-feedback-up-active-bg` (default `var(--lr-color-success-quiet)`),
`--lr-message-feedback-up-active-border-color` (default `var(--lr-color-success)`), and the thumbs-down
trio `--lr-message-feedback-down-active-color`, `--lr-message-feedback-down-active-bg`,
`--lr-message-feedback-down-active-border-color` (defaulting to `var(--lr-color-danger)`,
`var(--lr-color-danger-quiet)`, `var(--lr-color-danger)`). Each styles the glyph, background, and
border of its thumb only while that thumb is pressed. All six are declared as inline `var()`
fallbacks at the point of use and never on `:host`, so each can be set on the element _or on any
ancestor_ — a whole transcript's feedback controls retint from one declaration. That shape is
required because `::part(up-button)[aria-pressed='true']` is invalid CSS (Shadow Parts forbids an
attribute selector after `::part()`), which previously left overriding the library-wide
`--lr-color-success`/`--lr-color-danger` tokens as the only lever, repainting every other element
reading them. Unset, each falls back to exactly the token its rule used before.
The submit button takes `--lr-message-feedback-submit-bg` (default `var(--lr-color-brand)`),
`--lr-message-feedback-submit-color` (default `var(--lr-color-on-brand)`),
`--lr-message-feedback-submit-border-color` (default `var(--lr-color-border)`),
`--lr-message-feedback-submit-hover-bg` and `--lr-message-feedback-submit-active-bg` (each defaulting to
its own fill mixed by the hover or press step); the comment field's hover edge is
`--lr-message-feedback-comment-hover-border-color` (default `var(--lr-color-brand)`).

## `lr-push-to-talk`

`--lr-push-to-talk-trigger-hover-bg` and `--lr-push-to-talk-trigger-active-bg` set the trigger background on hover and press.

In hold mode, a primary pointer press starts capture and releasing that pointer ends it, including outside the trigger. A click-only activation from assistive technology starts capture with one activation and stops it with the next. Modified keyboard shortcuts leave capture unchanged.

A mic capture button owning the full `getUserMedia` + `MediaRecorder` lifecycle: permission request,
recording, optional chunked streaming, teardown. The one place in this library that touches the
microphone — no SDK, no LiveKit/ElevenLabs import, native browser APIs only. `mode="hold"` (the
default) is a press-and-hold gesture; `mode="toggle"` is click-to-start/click-to-stop, its label
naming the next action. Escape cancels the in-progress take in either mode; an idle Escape is left to
enclosing overlays. A host `aria-describedby` describes the trigger.

For example, `<lr-push-to-talk><span slot="microphone-icon">MIC</span></lr-push-to-talk>` replaces
the idle microphone glyph. Use `recording-icon` separately for the recording state.

While recording, the optional elapsed timer uses the effective locale's decimal digits, suppresses
grouping, and pads its seconds field to two locale-aware digits.

**Properties:** `mode: PushToTalkMode = 'hold'` (`'hold' | 'toggle'`, reflected; invalid writes
normalize to `hold`), `timesliceMs: number = 0` (attribute
`timeslice-ms`) — `> 0` passes a timeslice to `MediaRecorder.start()` and emits `lr-record-chunk` per
slice. Set `stream-only` (`streamOnly`, default `false`) to deliver chunks without retaining a
recording. In this mode the default interval is one second and the stop event carries an empty Blob.
The recorder snapshots both options at the start of a take. Other properties include `mimeType: string = ''` (attribute `mime-type`) — a `MediaRecorder` MIME type, `deviceId:
string = ''` (attribute `device-id`) — a specific input device, `audioConstraints?:
PushToTalkAudioConstraints` (attribute: false) — merged into the `getUserMedia` audio constraints;
it deliberately excludes `deviceId`, whose single authority is the dedicated property,
`levelEvents: boolean = false` (attribute `level-events`) — opt in to `lr-level`, `maxDurationMs:
number = 0` (attribute `max-duration-ms`) — auto-stop cap, `0` disables it, `withoutTimer: boolean =
false` (attribute `without-timer`) — hides the elapsed timer, `disabled: boolean = false` (reflected), plus two getter-only
properties: `state: PushToTalkState` (`'idle' | 'requesting' | 'denied' | 'recording' | 'error'`,
mirrored to `data-state`) and `stream: MediaStream | null` (the live capture stream, assignable straight onto
`lr-audio-visualizer.stream`).

A host `aria-label` names the internal trigger by attribute presence; an explicitly empty value is
preserved instead of being replaced by the generated Hold/Start/Stop label.

`levelEvents`, `maxDurationMs`, and `withoutTimer` stay reactive during an active recording: changing
them starts or stops their audio-analysis, deadline, or elapsed-time work immediately. A changed
maximum remains measured from the original recording start rather than granting a fresh duration;
setting it to `0` removes the deadline.

Audio-level analysis is optional: if its audio context or analysis nodes cannot initialize,
recording continues without `lr-level` events. Any partially initialized audio context is closed.

**Methods:** `start()`, `stop()`, and `cancel()` drive the capture lifecycle imperatively (mirroring
the pointer/keyboard gestures).

After permission is requested, only a still-active control in the same document may begin
recording; otherwise any stream returned later is immediately stopped. In hold mode, a later held
press in that document can take over one pending permission request, and a held press while
stopping begins after the prior take ends. Only one capture runs at a time.

**Slots:** `microphone-icon` replaces the default mic glyph. `recording-icon` replaces the default
recording-state pulse glyph. Both are
decorative inside the named trigger: their flattened content is inert and hidden from accessibility
APIs, so do not place a second interactive control there.

**Events:** `lr-record-start` (`detail: { stream: MediaStream }`), `lr-record-chunk` (`detail: { blob:
Blob }`, with `stream-only` or `timeslice-ms > 0`), `lr-record-stop` (`detail: { blob: Blob; durationMs: number
}`), `lr-record-cancel` (`detail: null`), `lr-record-error`
(`detail: { error: DOMException | Error }`, covering permission, recorder construction/start, and
recorder runtime failures), `lr-level`
(`detail: { level: number }` — 0–1 amplitude, opt-in via `level-events`), and `lr-record-state-change`
(`detail: { state: 'idle' | 'requesting' | 'denied' | 'recording' | 'error' }`).

**CSS parts:** `trigger` (the capture button), `icon`, `pulse` (rendered only while recording),
`timer` (the localized `M:SS` elapsed-time readout, only while recording and `without-timer` is unset), and `status`
(visible status text for the `requesting`/`denied`/`error`/unsupported states).

**Themeable custom properties:** `--lr-push-to-talk-size` (default `var(--lr-size-3rem)`) — the
trigger button's preferred inline and block size; the shared `--lr-icon-button-size` remains its
minimum hit-area floor even when this value is smaller. `--lr-push-to-talk-recording-color` (default
`var(--lr-color-danger)`) remains the established aggregate fallback for the recording trigger's
border and foreground and the pulse-ring border. Retune those independently with
`--lr-push-to-talk-trigger-recording-border-color`,
`--lr-push-to-talk-trigger-recording-color`, and
`--lr-push-to-talk-pulse-recording-border-color`, each defaulting through
`var(--lr-push-to-talk-recording-color, var(--lr-color-danger))`. All four are inline `var()`
fallbacks at the point of use rather than `:host` declarations, so each can be set on the element or
on an ancestor without repainting every other danger-toned surface. `::part(trigger)[data-state='recording']`
is invalid CSS (Shadow Parts forbids an attribute selector after `::part()`), which is why these
recording-state hooks exist.

**Additional API surface:**

- `blur()` — Forwards host blur to the internal push-to-talk control.
- `focus()` — Forwards host focus to the internal push-to-talk control.
- `click()` — Programmatically starts or stops a take, mirroring a real pointer/keyboard
  activation: in `mode="toggle"` it forwards to the trigger's native `click()`; otherwise it calls
  `stop()` while `state` is `recording` or `start()` otherwise. A no-op while `disabled` or
  unsupported.

## `lr-transcript-feed`

When `max-rendered-entries` hides earlier entries, `::part(window-notice)` displays a localized count and exposes the number in `data-omitted`. The scroll region uses `transcriptFeedRegion` for its name. The log retains its caller-supplied or localized transcript label.

Customize the jump button with `--lr-transcript-feed-jump-bg`, `--lr-transcript-feed-jump-hover-bg`, `--lr-transcript-feed-jump-color`, `--lr-transcript-feed-jump-border`, `--lr-transcript-feed-jump-radius` and `--lr-transcript-feed-jump-shadow`.

Live captions for an in-progress voice session: speaker-grouped entries, interim-vs-final styling
with in-place upgrades keyed by `id`, and a stick-to-bottom auto-scroll with release, the same
`follow`/`lr-follow-change` contract `<lr-terminal>` uses. Live captions only — recorded-media
transcript sync is a separate concern.

`entries` retains the newest 10,000 records within the shared 50,000-value deep snapshot budget.
The visible `limit` part discloses omitted input through `transcriptFeedInputLimit`, with `count`
and `total` placeholders. Final-caption replay suppression keeps up to 10,000 recent IDs, always
preserving currently retained captions. An ID evicted from that history may be announced if later
reintroduced.

Activating the focused jump action resumes follow and transfers focus to the scroll base when the
action disappears, unless a newer outside focus move takes precedence.

**Properties:** `entries: LyraTranscriptEntry[] = []` (attribute: false) — `LyraTranscriptEntry { id:
string; speaker?: string; text: string; interim?: boolean; timestamp?: LyraTimestamp }` (exported by
this module; `LyraTimestamp = Date | string | number`, normalized through Date/TimeClip). Reconciled
keyed by nonempty, nonblank, first-wins `id` via Lit's `repeat()`; rows whose required `text` is not
a string are omitted before rendering or announcement. A
same-`id` entry with new `text` replaces in place, and a same-`id` entry whose `interim` flips from
`true` to unset/`false` moves from the interim area into the `role="log"` region and announces
exactly once. A collection with no valid entry renders the empty state. Interim entries render
_after_ the log container — visible, but structurally outside
it — so per-token mutations are never spoken by assistive tech. That announcement does **not** come
from the shadow `role="log"` region, which is explicitly `aria-live="off"`: a live region inside a
component's own shadow root is not reliably announced (JAWS with Firefox ignores one outright).
Each newly final entry's `text` is announced once through the shared light-DOM polite live region
instead, the same route `<lr-chat-viewport>` and `<lr-terminal>` take. The entries a feed is
_mounted_ with are treated as existing transcript rather than newly spoken captions, so the first
render only records them. `follow: boolean = true`
(reflected), `withTimestamps: boolean = false` (attribute `with-timestamps`), `formatTimestamp?:
(date: Date) => string` (attribute: false; a formatter that throws, or returns `null`/`undefined`,
falls back to the built-in short time), `maxRenderedEntries: number = 500` (attribute
`max-rendered-entries`) — `0` explicitly renders every entry; a positive value keeps only the newest N,
`sessionId: string = ''` (attribute `session-id`) — changing session identity clears finalized-ID
announcement history and treats the new session's current entries as a silent baseline,
`label?: string` — accessible name for the `role="log"` region. Omitting it uses the localized
`transcriptFeedLabel`; an explicit empty string intentionally leaves the role unnamed. `accessibleLabel: string | null = null`
(attribute `aria-label`) — overrides the log's computed accessible name, winning over `label` and
the localized default; attribute-reflects from a host-level `aria-label`.

**Methods:** `scrollToBottom()` re-engages `follow` and instantly scrolls to the current latest
entry. The built-in jump action delegates to this method. Setting `follow` from `false` to `true`
directly scrolls to the latest entry the same way, without waiting for a new entry.

**Slots:** `empty` — custom empty state (default: the localized "No transcript yet").

**Events:** `lr-follow-change` — `detail: { following }`, fired when a user scroll changes follow
state or the built-in jump action re-engages it. Direct `follow` assignments and
`scrollToBottom()` calls are controlled input and do not echo an event.

**CSS parts:** `window-notice` (count of omitted items), `base` (the scroll container), `log` (the `role="log"` region wrapping final entries
only), `entry`, `speaker` (omitted for a row repeating the previous row's speaker), `text`
(`dir="auto"`), `timestamp` (only while `with-timestamps`), `interim` (present alongside `entry` on
an interim row), `interim-area` (the wrapper holding interim rows, rendered only while at least one
interim entry exists), `jump-button` (shown only while `follow` is `false`), `empty`, and `limit`
(input-loss notice).

## `lr-handoff-divider`

Customize the appearance with `--lr-handoff-divider-gap`, `--lr-handoff-divider-bg`, `--lr-handoff-divider-color`, `--lr-handoff-divider-border-color`, `--lr-handoff-divider-radius` and `--lr-handoff-divider-padding-inline`.

A labeled semantic separator marking control transfer between agents in a transcript ("Transferred
to Research Agent"), with an optional agent avatar. Purely presentational: no events, no
interactivity, no restore semantics. It never announces itself: like other transcript content it is
silent on mount, so a live container such as `<lr-chat-viewport live="polite">` announces a newly
appended handoff.

**Properties:** `toAgent: string = ''` (attribute `to-agent`), `fromAgent: string = ''` (attribute
`from-agent`), and `label: string = ''`. With both agent names the localized text is “Transferred
from {from} to {to}”; `label` overrides it. An explicit host `aria-label`, including an empty one,
wins for the separator.

**Slots:** `avatar` — the incoming agent's `<lr-avatar>` (or icon), hidden entirely while empty.

**CSS parts:** `base` (the separator root, `role="separator"`), `line` (each of the two flanking
rules), `chip` (the visual `aria-hidden` chip wrapping the avatar and label), `avatar` (wrapper
around the `avatar` slot, only shown while the slot has content), and `label`.

## `lr-chat-viewport`

The transcript scroll container: owns stick-to-bottom behavior while an answer streams, the "jump to
latest" pill, and the unread divider. Two supported content shapes, auto-detected: ordinary element
children (typically `lr-chat-message`s — _slotted mode_), or exactly one `lr-virtual-list`
(_virtual mode_, detected by its `scrollToIndex()`/`scrollContainer` API, so custom prefixes and
other realms work). In virtual mode this component defers all scrolling to the slotted list's own
`scrollToIndex()` and follows its content extent (`items` or `source`) as rows are appended or grow.
The viewport owns no message array. A slotted virtual-list's `items` binding retains its first
10,000 identities; provide a bounded newest chronological window or an indexed `source` to expose
a larger or latest stream.
Logical count changes update following and unread counts even after the virtual list reaches
its capped native scroll extent. Reconnecting refreshes the unread count, while growth preserves
an explicitly released follow state.
Follow/release state machine: while `follow` is engaged, content growth re-scrolls to the end;
release happens only on a user-intent gesture (wheel, touchmove, scrollbar-drag, or
PageUp/ArrowUp/Home/Shift+Space while the log region has focus) that leaves the
view more than `bottomThreshold` from the end — a scroll caused by this component's own programmatic
scrolling, or by a layout shift, never releases it. Reaching the bottom again by any means re-engages
`follow`. The shadow `role="log"` always remains `aria-live="off"`, which avoids announcing every
streaming token. Consumers that append complete messages at an announcement-safe cadence can opt
into `polite` or `assertive`; each newly appended direct child's accessibility-exposed text is then
copied to the matching shared light-DOM announcement sink in the component's `ownerDocument`.
Hidden, inert, `aria-hidden`, and CSS-hidden content is omitted. Existing declarative children stay
silent on mount, and appending the same text again creates another announcement. `off` acquires no
sink and produces no announcements.

**Host layout contract.** The host is a flex column (`display: flex; flex-direction: column`), and
`[part="base"]` and `[part="scroll"]` grow with `flex: 1` inside it. Do not override the host's
`display`, and give the viewport a bounded block size: an explicit height, a definite-height
flex/grid track, or a positioned container. With `display: block` (or an unbounded parent) the
transcript grows with its content and nothing scrolls, without any error. This applies to both
slotted and virtual mode.

**Properties:** `follow: boolean = true` (reflected) — component-managed stick-to-bottom state,
host-writable: setting `true` scrolls to the end and re-engages following, setting `false` releases
it. `bottomThreshold: number = 24` (attribute `bottom-threshold`) — px distance from the end still
counted as "at bottom," in both modes. While `follow` is released, the browser's native scroll
anchoring keeps the reading position when content above it changes. `jumpIconOnly: boolean = false`
(attribute `jump-icon-only`) renders a down chevron with a localized accessible name and, when
there are unread messages, a localized unread count as its accessible description.
`unreadStartIndex: number | null = null` (attribute `unread-start-index`) —
index of the first unread item (element-child index in slotted mode, `items` index in virtual mode);
`null` disables both the divider and the pill's unread count. `live: 'off' | 'polite' | 'assertive' =
'off'` (reflected) — policy for the shared light-DOM announcement sink; the internal log itself
remains non-live. Keep `off` for token-by-token streaming and opt in only when complete messages are
appended as direct children at an announcement-safe cadence, or use `liveSettle` for streamed
replies. `liveSettle: number | null = null` (attribute `live-settle`) — announce-when-settled delay
in ms. While `null`, each appended direct child is announced once at append time. When set and
`live` is `polite` or `assertive`, a newly appended child is instead announced once, with its final
accessibility-exposed text, after that text has stayed unchanged for at least the delay and the child
no longer reports work in progress: `aria-busy="true"` or `status="streaming"` on the child, or an
`aria-busy="true"`, `status="streaming"` or `streaming` descendant (such as a streaming
`lr-streaming-text`). The text is sampled every delay, so text rendered in a child's own shadow
root is followed too; the announcement lands between one and two delays after the last change.
Values below `50` are raised to `50`; a non-finite value uses `1000`. A child removed before it
settles, or that never gains text, is not announced. Changing `live`, switching between eager
and settled mode, or disconnecting drops pending announcements from the old session. An `lr-chat-message` moving from
`streaming` to `sent` still makes its own short "Message complete." announcement; the settled
announcement follows with the reply text.
`label?: string` — accessible name
for the log region. Omitting it localizes the default `chatViewportLabel` message; an explicit
empty string suppresses that default and renders no label. `accessibleLabel: string | null =
null` (attribute `aria-label`) — host `aria-label`, forwarded to the internal `role="log"` element
(an `aria-label` left on the host itself names nothing, since the log role lives inside the shadow
root); wins over `label` and the localized default.

**Methods:** `scrollToBottom(options?)` — scrolls to the end and re-engages `follow`; default
`smooth`, forced to `instant` under `prefers-reduced-motion`. `scrollToUnread(options?)` — scrolls the
unread divider to the top of the view, returning `false` when `unreadStartIndex` is `null`/out of
range; does not re-engage `follow`.

**Events:** `lr-follow-change` (`detail: { following: boolean }`) reports a reader's follow-state
change after mount: scrolling releases or resumes it, or the user activates the jump button. Direct
`follow` assignments and `scrollToBottom()` are controlled input and stay silent, the same contract as
`lr-transcript-feed`, `lr-terminal`, `lr-activity-feed` and `lr-thinking-panel`. It never fires for
the initial mount state.

Activating a focused jump-to-latest pill, or directly setting `follow = true`, transfers focus to
the transcript's stable scroll owner after the pill disappears: `[part="scroll"]` in slotted mode,
or the nested virtual list's real focus owner in virtual mode. Focus that moved elsewhere before the
update is preserved.

**Slots:** default — the transcript: ordinary element children, or exactly one `lr-virtual-list`.

Only a direct child `lr-virtual-list` selects virtual mode; bubbled list events from nested message
content are ignored. In slotted mode the visual unread divider remains an absolutely positioned
paint layer while a separate hidden semantic boundary is inserted immediately before the first
unread child, so DOM/accessibility order matches the visible boundary. Reordering an existing child
does not announce it again; only genuinely appended complete-message nodes do. A primary
`pointerdown` begins scrollbar-drag tracking only when the scroll container itself is the event
target, never for arbitrary descendant controls.

**CSS parts:** `base` (the positioning root), `scroll` (the scroll container, non-live `role="log"`,
`tabindex="0"`; in virtual mode it stops scrolling itself, keeps the role, and drops its tab stop), `content` (the
slotted-content wrapper the growth observers watch), `jump-pill` (the built-in jump-to-latest button,
absent while `follow` is engaged; it stacks above positioned message content, such as a box at
`--lr-layer-content`, and below a page's sticky bars and overlays), `unread-divider` (the "New messages" separator, slotted mode
only).

**Themeable custom properties:** `--lr-chat-viewport-padding` (default `var(--lr-space-m)`) —
padding of `[part="scroll"]` around the transcript, slotted mode only (in virtual mode the slotted
list owns its spacing). `--lr-chat-viewport-gap` (default `0`) — block-direction gap between slotted
messages. In slotted mode `[part="content"]` is a flex column, so adjacent message margins add up
rather than collapse. The unread divider is centred in the space above the first unread message.
`--lr-chat-viewport-content-max-inline-size` (default `none`) — maximum inline size of the
transcript column (`[part="content"]`), centred in the scroll container when narrower.

`--lr-chat-viewport-jump-bg` (surface), `--lr-chat-viewport-jump-hover-bg` (brand quiet),
`--lr-chat-viewport-jump-color` (text), `--lr-chat-viewport-jump-border` (thin solid border),
`--lr-chat-viewport-jump-radius` (pill), and `--lr-chat-viewport-jump-shadow` (medium shadow)
style the jump-to-latest button.

```html
<lr-chat-viewport
  style="--lr-chat-viewport-padding: 1rem; --lr-chat-viewport-gap: 0.75rem; --lr-chat-viewport-content-max-inline-size: 44rem"
>
  <lr-chat-message message-role="user">A</lr-chat-message>
  <lr-chat-message message-role="assistant">B</lr-chat-message>
</lr-chat-viewport>
```

Renders no messages and computes no unread state itself — the host supplies `unreadStartIndex`; no
virtualization of its own (`lr-virtual-list`); not a generic overflow surface (`lr-scroller`); no
message semantics (`lr-chat-message`).

**Sizing in virtual mode.** `[part='scroll']` steps aside and the slotted `lr-virtual-list`'s own
viewport becomes the real scroller, so it is given this component's full height — otherwise it would
scroll inside `lr-virtual-list`'s `24rem` default no matter how tall the viewport is. An explicit
`block-size` on the slotted list is what makes that resolvable: without it the list host is
auto-height, its own base percentage chains to `auto`, and the two size each other circularly.
`<lr-thread-list>` solves the same problem by turning the internal list's shipped `24rem` into a
flex-basis through `::part(base)`, which is not available here — that list lives in the _consumer's_
light DOM, and `::slotted()` cannot be followed by `::part()`. Virtual mode therefore inherits this
component's existing requirement of a height-bounded parent, exactly as slotted mode's own
`[part='scroll']` already does. A document-tree declaration on the list (a consumer's own rule or an
inline style) still wins over the built-in one.

```html
<lr-chat-viewport unread-start-index="12">
  <lr-chat-message message-role="user">…</lr-chat-message>
  <lr-chat-message message-role="assistant" status="streaming">
    <lr-streaming-text streaming></lr-streaming-text>
  </lr-chat-message>
</lr-chat-viewport>
<lr-chat-composer status="streaming"></lr-chat-composer>
<script type="module">
  const viewport = document.querySelector("lr-chat-viewport");
  viewport.querySelector("lr-streaming-text").content = partial;
  viewport.addEventListener("lr-follow-change", (e) => console.log(e.detail.following));
</script>
```

## `lr-suggestion-chips`

Call `focus(options?)` to focus the enabled roving chip or the first enabled chip.

Starter prompts (empty thread) and follow-up suggestions (after a response) as a horizontally
scrollable chip row; activation hands the prompt to the host, which decides whether to compose it
into an input or send it directly. Never writes into a composer or sends anything itself.
Streaming-friendly: chips render through a keyed `repeat()` on `suggestionId`, so replacing
follow-ups mid-conversation preserves focus on any chip whose identifier survives; when the focused
identifier disappears, focus repairs to the nearest surviving occurrence without overriding a newer
external focus move.

**Properties:** `suggestions: readonly LyraChatSuggestion[] = []` (attribute: false) —
`LyraChatSuggestion { suggestionId: string; label: string; icon?: string; iconName?: string; iconLibrary?: string; detail?: string; disabled?: boolean }`
(exported here). Identifiers must be nonempty and unique; invalid/later duplicates are omitted with
the first valid occurrence winning. The input is clone-owned, bounded, and frozen; reassign a new
array after changing the sequence or a row. Each chip can show one decorative icon before its
text, in increasing precedence: `icon`, an optional literal hint (for example, an emoji) rendered as
text, so SVG or other markup in it is shown verbatim and never parsed; `iconName` (with optional
`iconLibrary`, a registered `lr-icon` library; omitted uses the default set), rendered as an
`<lr-icon>`; or a light-DOM element assigned to the per-suggestion `icon-<suggestionId>` slot, such
as an inline `<svg>` or `<lr-icon>`. A slotted `<svg>` without its own `width` is sized to `1em`.
Icons are always `aria-hidden`; the chip's accessible name stays its `label`. `detail` is an
optional secondary line. `disabled` marks a suggestion non-actionable: its chip
renders a genuinely disabled `<button>` (no roving tab stop, no hover/press affordance), activating
it emits nothing, and arrow-key/Home/End roving navigation steps past it. Empty renders nothing at
all. `wrap: boolean = false`
(reflected) — wraps into multiple rows instead of a single horizontally scrollable line. `label?:
string` — accessible name for the group. Omitting it uses the localized `suggestionsLabel`; an
explicit empty string intentionally leaves the group unnamed. `disabled: boolean = false`
(reflected) — disables the entire row; re-enabling it restores the availability of each
suggestion. A non-array `suggestions` assignment renders nothing.

**Events:** `lr-suggestion-select` — `detail: { suggestionId, label }`.

**Slots:** `icon-<suggestionId>` — decorative icon for the suggestion with that `suggestionId`
(`slot="icon-a"` for `suggestionId: 'a'`); it replaces that suggestion's `iconName`/`icon`, and the
fallback returns when the slotted element is removed.

**CSS parts:** `base` (the labeled group), `row` (the flex container holding the chips, present in
both the wrapping and the scrolling layout), `chip` (each suggestion button), `chip-icon` (the
optional decorative icon wrapper: literal `icon`, `iconName` icon or slotted icon), `chip-label` (the primary text), `chip-detail` (the secondary
line, only rendered when `detail` is set).

**Themeable custom properties:** `--lr-suggestion-chips-justify` (default `flex-start`) — main-axis
packing of the chip row. Use `center` to center the chips under centered empty-state text: it centers
every line, the wrapped final one included, which styling `::part(base)` as a centered flex container
cannot do (once the chips wrap, the row fills the available inline size and each line packs to the
start). `--lr-suggestion-chips-hover-bg` (default `var(--lr-color-brand-quiet)`) — a `chip`'s
background on hover. `--lr-suggestion-chips-hover-border-color` (default `var(--lr-color-brand)`) — a
`chip`'s border color on hover. `--lr-suggestion-chips-hover-color` (default the chip's
`--lr-suggestion-chips-chip-color`) — a `chip`'s text color on hover and press. All of these are declared as `var()` fallbacks at the point of use, not
on `:host`. `--lr-suggestion-chips-disabled-opacity` (default `var(--lr-opacity-disabled)`) — opacity of a chip whose
suggestion sets `disabled`. `--lr-suggestion-chips-label-lines` (default `1`; `3` when `wrap` is
set) — how many lines a `chip-label` shows before it is clamped with an ellipsis, so full-question
starter prompts stay readable in a narrow chat column. `--lr-suggestion-chips-chip-max-inline-size`
(default `var(--lr-size-16rem)`) — each chip's maximum inline size; in a `wrap` row it is further
clamped to the row's inline size, so a chip never overflows its container. `--lr-suggestion-chips-gap`
(default `var(--lr-space-xs)`) — gap between chips. `--lr-suggestion-chips-chip-bg` (default
`var(--lr-color-surface)`), `--lr-suggestion-chips-chip-color` (default `var(--lr-color-text)`) and
`--lr-suggestion-chips-chip-border-color` (default `var(--lr-color-border)`) — a `chip`'s resting
background, text and border colors. `--lr-suggestion-chips-chip-radius` (default
`var(--lr-radius-pill)`) — corner radius. `--lr-suggestion-chips-chip-padding-inline` (default
`var(--lr-space-m)`) — inline padding. Plus shared tokens `--lr-space-xs/-m/-2xs`,
`--lr-color-border/-surface/-text/-text-quiet`, `--lr-radius-pill`, `--lr-font-size-xs`,
`--lr-focus-ring-width/-color/-offset`.

**Optional peer deps:** none.

Keyboard: roving tabindex across chips; ArrowLeft/ArrowRight (direction-aware) plus Home/End;
Enter/Space activate. Renders inside an internal `lr-scroller` (`orientation="horizontal"`,
`without-scrollbar`) unless `wrap` is set.

```html
<lr-suggestion-chips></lr-suggestion-chips>
<lr-chat-composer></lr-chat-composer>
<script type="module">
  const chips = document.querySelector("lr-suggestion-chips");
  const composer = document.querySelector("lr-chat-composer");
  chips.suggestions = followUps;
  chips.addEventListener("lr-suggestion-select", (e) => (composer.value = e.detail.label));
</script>
```

Vector icons per chip, by name or by slot:

```html
<lr-suggestion-chips id="starters">
  <svg slot="icon-chart" viewBox="0 0 8 8"><circle cx="4" cy="4" r="4"></circle></svg>
</lr-suggestion-chips>
<script type="module">
  document.querySelector("#starters").suggestions = [
    { suggestionId: "search", label: "Search the docs", iconName: "search" },
    { suggestionId: "chart", label: "Chart last week" },
  ];
</script>
```

## `lr-thread-list`

Date groups depend on the reader's day and time zone, so server-rendered markup lists the threads without date headings; they appear right after hydration.

For the row actions and search clear button, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

A blank or unavailable group label falls back to the default group name. When an adornment callback throws, the group still renders its label and rows. The list registers its pagination control when a provider is present and its error control when an error is displayed. For server-rendered markup that needs these child definitions on the server, import their granular entries. Await the list’s `updateComplete` on the client before using either control.

The conversation sidebar: a grouped, searchable list of chat sessions with pin/archive/delete/rename
affordances. _Data mode_ (at least one valid `threads` record, or no valid records with nothing
slotted) renders every row as a `lr-conversation-item` inside an internal `lr-virtual-list` — virtualized by
construction, scroll position and per-row state survive a `threads` replacement; zero rows renders
the built-in empty state. _Slotted mode_ (no valid `threads` records _and_ real slotted content) renders
host-supplied `lr-conversation-item`s from the default slot as-is: no grouping, virtualization, or
row actions in that mode. No thread CRUD or persistence — every mutation
(`lr-thread-pin`/`-archive`/`-delete`/`-rename`) is a controlled event carrying the _requested_ new
state; the host mutates `threads`.

With `dataSource` unset, `threads` retains the first 10,000 identities. Structural group headings do not consume that
allowance; every admitted thread remains addressable through the internal virtual list.
Use the full-source provider route below for larger sidebar collections.

A localized `threadListInputLimit` notice in `part="limit"` discloses entries omitted from the
original assignment. It describes input admission independently of search matches and the visible
virtual window. Rebinding the retained snapshot preserves the notice; a fresh input below the
limit clears it. Initial mounting and reconnecting are quiet; later changed input loss is
politely announced.

A conversation row with `slot=""` belongs to the default slot exactly like a row with no slot
attribute, including after reconnect. Named slots retain their distinct roles.

ArrowUp/ArrowDown/Home/End navigation skips rows that are disabled, hidden, `aria-hidden`, or
`inert` (including an inert ancestor introduced by `wrapRow`). Arrow navigation continues through
the complete item model at a virtual-window edge and mounts the next available row before moving
focus. Home/End always resolve the first/last thread from that complete model, even when focus
starts in a middle window; group records, collapsed-group contents, and unavailable endpoint rows
are skipped rather than becoming false boundaries.

**Dragging managed rows.** Set `rows-draggable` (or `rowsDraggable = true`) to enable native
drag-and-drop for rows rendered from `threads` or `dataSource`. The default is off. Slotted
conversation items remain caller-owned. A managed row's native transfer carries its exact ID as
`application/x-lyra-thread-id` and `text/plain` with `effectAllowed = 'copyMove'`. Read the
custom format in the application's drop handler and use the ID to apply the drop. The list
continues to handle selection, rename, and row actions as usual.

**Full-source paging:** `dataSource: ThreadListSource | undefined` (attribute:
false) takes display precedence over `threads` and the default slot. An invalid defined provider
fails visibly; setting `undefined` restores the current legacy data/slotted precedence.
`sourcePage: number = 0` (`source-page`) is zero-based, and `sourcePageSize: number = 100`
(`source-page-size`) normalizes to 1–500. Readonly `sourceTotal: number | null` is the exact global
current-query record count before group collapse, or `null` before success and without a source.
Query/page-size changes reset page zero; collapse changes preserve the current record page.
An out-of-range page receives at most one corrective last-page request.
The built-in pager proposes a page with cancelable `lr-source-page-change-request` (`detail: { page }`,
zero-based); `preventDefault()` skips the write. Every component-owned `sourcePage` write (an
accepted pager request, the page-zero reset, the provider's last-page correction, or the jump to
the page holding `activeConversationId`) then fires `lr-source-page-change` (`detail: { page }`), so
a controlled `.sourcePage=${state.page}` binding can follow it; host assignments never fire it, and
one that replaces a component write before it is reported silences that report.

```ts
import type { ThreadListSource, ThreadListSourceQuery } from
  "@aceshooting/lyra-ui/components/conversation/thread-list/thread-list.class.js";
import type { LyraPageSource, LyraPageResult, LyraSourceRecord } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`ThreadListSource` is `LyraPageSource<LyraChatThread, ThreadListSourceQuery>`. The provider has an
immutable `revision` (nonempty string or finite number), `query({ revision, locale, signal, page,
pageSize, query })`, `lookup(keys, context)`, and `locate(key, query, context)`. Query returns
`{ rows, total, groups? }`; records have `{ key, order, value }`, where `key === value.id`, `order`
is a safe stable canonical source ordinal and `value` is a complete `LyraChatThread`. Counts are
safe nonnegative integers; page keys/orders must be unique and the response must contain exactly
the requested in-bounds row count. Lookup returns complete globally present requested records,
omitting absent keys; locate returns the absolute current-query record index or `null`.

The forwarded `ThreadListSourceQuery` contains `{ search, withArchived, grouping,
collapsedGroupIds, filter, groupBy, getGroupLabel, groupOrder }`. The provider applies search,
filtering, ordering and grouping globally before paging. Grouped responses require
`groups: [{ key, label, startIndex, itemCount }]`: global nonoverlapping intervals covering the
page, including the header of a group that began on an earlier page. At most 500 records plus
500 structural headings are modeled. Collapsed rows retain their original record positions and
actionable heading; collapse does not redefine the global total or page boundaries. Complete-group
callbacks/adornments are not computed from partial pages. Row rendering hooks continue to receive
the original provider record identity. Per-record display strings share a 65,536 UTF-16-unit bound;
keys/group text are each at most 65,536 units and share a 2,000,000-unit admission budget.
Malformed or oversized pages show a localized failure without clipping records.

`activeConversationId` uses global `locate` once per active/query binding, then scrolls the bounded
page's matching row into view. Manual paging preserves the controlled active ID without repeatedly
jumping back; clearing/restoring that ID locates again. Arrow/Home/End navigation addresses the
current page's virtual item model; global paging and active-ID lookup reach other logical pages.
Source `lr-filter-change` reports the provider's full matching `total`, not the loaded row count.
Existing controlled thread-action IDs and group-toggle/veto contracts remain unchanged.

The provider remains host-owned by identity. Reassign even the same object, or call a keyless
`requestUpdate()`, after revision/state changes. Named presentation changes reuse the accepted
page. Replacement, refresh, disconnect and adoption revoke obsolete requests/actions/reveals.
Each page/lookup/locate lane allows one physically unsettled provider call and only the latest
queued intent; an ignored abort holds its physical permit until settlement. Only bounded current
and in-progress pages are modeled, without a full-source search corpus or thread index. Provider
storage/indexing and complete-source consistency remain host obligations.

Loading uses `source-status`; `source-pagination` contains the global pager. Provider errors reuse
the existing localized `error` surface/slot and cancelable `lr-retry-request`; its default retries
the current provider page and clears the host error, while `preventDefault()` vetoes it. Existing
row and group parts remain applicable. The following array admission and local grouping details
apply with `dataSource` unset; row presentation/actions apply to provider rows as well.

**Exported source query declaration:**

`ThreadListSourceQuery {
  readonly search: string;
  readonly withArchived: boolean;
  readonly grouping: ThreadListGrouping;
  readonly collapsedGroupIds: readonly string[];
  readonly filter: LyraThreadList['filter'];
  readonly groupBy: LyraThreadList['groupBy'];
  readonly getGroupLabel: LyraThreadList['getGroupLabel'];
  readonly groupOrder: LyraThreadList['groupOrder'];
}`

**Exported types:** `LyraChatThread { id: string; title: string; excerpt?: string; timestamp?: Date |
string | number; pinned?: boolean; archived?: boolean }`; `ThreadRowAction = 'pin' | 'archive' |
'delete'`; `ThreadListGrouping = 'date' | 'custom' | 'none'`; `ThreadBucketKey = 'pinned' |
'today' | 'yesterday' | 'previous7' | 'previous30' | `month:${string}` | 'archived'`;
`ThreadGroupContext { id: string; threads: readonly LyraChatThread[]; bucket?: ThreadBucketKey;
date?: Date }`; and `ThreadGroupToggleDetail { groupId: string; expanded?: boolean }` (the shared
payload type for the `lr-group-toggle-request`/`lr-group-toggle` pair; this component supplies
`expanded` on emitted events, though the type keeps it optional). `LyraThreadList` and
`LyraThreadListEventMap` are exported alongside them. The class
module, normal and stable tag-shaped registration entries, conversation family entry, and package
root all retain this complete thread-list surface; the former `ChatThread` name is not retained.
Data-mode thread ids must be nonempty, nonblank, and unique, and every row must have a string
`title`; invalid rows and later duplicates are omitted with the first valid occurrence winning
before the mode is selected, so focus, actions, slot ownership, and emitted `conversationId`
values remain unambiguous.

Display fields are captured when `threads` is assigned. After a change, create and assign a new
collection; changing an assigned record or mutating the assigned array does not update the view.
`filter`, `groupBy`, row callbacks, and group contexts receive the original source records. A `filter` that throws counts as no match for that row. The built-in search ignores case and accents.

**Properties:** `threads: LyraChatThread[] = []` (attribute: false). `activeConversationId: string = ''`
(attribute `active-conversation-id`) — data mode:
marks the matching row `active`/`aria-current` and scrolls it into view. `searchable: boolean =
false` (reflected) — shows the built-in search field, including a `part="clear-button"` icon button
that appears next to it once it has a value (never when empty), clears it on click, fires the same
`lr-filter-change`/`lr-query-change` event typing already fires, and returns focus to the field. Its
accessible name is the localized `clear` message (the same key `<lr-input>`'s own clear button
uses). `size: LyraSize = 'm'` (reflected) — shared density tier for the search field and data-mode
rows, on the six-step ladder (`2xs`/`xs`/`s`/`m`/`l`/`xl`; `small`/`medium`/`large` remain
accepted). Invalid values and attribute removal restore `m`. Slotted rows retain their own size.
The search gutter and clear button keep their own independent custom properties. `filter?: (thread, query) => boolean`
(attribute: false) — overrides the default case-insensitive `title` + `excerpt` substring match.
`grouping: ThreadListGrouping = 'date'` — data mode: bucket rows under localized date headers
(Pinned/Today/Yesterday/Previous 7 days/Previous 30 days/one bucket per month/Archived; a future
timestamp counts as Today, a missing or invalid one files under Previous 30 days), use the
arbitrary grouping callbacks below, or render a flat list. `groupBy?: (thread: LyraChatThread) => string`
(attribute: false) derives each group id in `grouping="custom"`; rows whose callback throws or
returns a malformed or blank ID are omitted from that grouped view, and omitting the callback leaves
custom mode flat. `getGroupLabel?: (context: ThreadGroupContext) => string` (attribute: false) supplies the
plain-text accessible/visible label; `renderGroupAdornment?: (context) => TemplateResult` supplies
separate rich content beside the toggle without nesting it inside the button. Both are re-invoked
when the threads, grouping inputs, locale or the callback itself change, or on `requestUpdate()`;
other updates (selection, size, label) reuse the built item model. `groupOrder?: string[] | ((a: string, b:
string) => number)` (attribute: false) supplies an explicit order or comparator; ids omitted from an
array follow in first-seen order. `collapsedGroupIds: string[] = []` (attribute: false) is the
collapsed state for both date and custom groups, **self-managed by default**: activating the
built-in group toggle updates this array directly. A collapsed group's header remains in the
virtual list while its conversation rows are removed from the virtual-list item/measurement set.
Prevent the default of the cancelable `lr-group-toggle-request` event (see **Events** below) to
veto that write and keep this property fully controlled instead. Group headers and threads use separate
internal key namespaces, so every public `activeConversationId` remains a raw thread id — even a value such as
`group:today` cannot collide with the `today` group header. `rowActions: ThreadRowAction[] = []`
(attribute: false, each `'pin' | 'archive' | 'delete'`) —
data mode only: built-in icon buttons rendered into each row's `actions` slot. Their accessible
names combine the localized action with the thread title (or the ID when the title is blank).
Override the `conversationActionWithTitle` string to change how the action and title are combined.
`withArchived: boolean
= false` (attribute `with-archived`, reflected) — data mode: include `archived` threads (in their own
trailing group). `withoutRename: boolean = false` (attribute `without-rename`, reflected) — forwarded to
each data-mode row, turning its inline rename off. `withoutPinIcon: boolean = false` (attribute
`without-pin-icon`, reflected) — data mode: omits the `pin-icon` indicator; each pinned row keeps a
visually hidden "Pinned" label, so its accessible name is unchanged. `withoutGroupIcon: boolean =
false` (attribute `without-group-icon`, reflected) — data mode: omits the decorative `group-icon`
chevron from group headers and their sticky copy; the toggle keeps `aria-expanded`. Row density
already follows `size`, which is forwarded to every row.
`stickyGroups: boolean = false` (attribute `sticky-groups`, reflected) — data mode: pins
the current date/custom group's header to the top of the scroll viewport while its rows are in view,
pushing it off as the next group's header arrives. Group headers are ordinary virtualized rows, so
this renders an `aria-hidden` copy of the header into the internal `lr-virtual-list`'s sticky layer:
the real row keeps the `role="heading"`/`aria-level` semantics and its interactive toggle. The
pinned copy is inert, pointer-transparent presentation content: its toggle and adornments do not
receive interaction, and it adds no second tab stop. Default `false` pins no header; `grouping="none"` has no
headers to pin, so it is a no-op there. `label?: string` — accessible name for the list region.
Omitting it uses the localized `threadListLabel`; an explicit empty string intentionally leaves the
list unnamed. `error: boolean = false` (reflected) — data mode only: reports a failed thread-list
load. While set, the built-in `<lr-empty>` failed-load state (matching `<lr-table>`'s own `error`
contract) replaces the virtual list/empty state; `error` beats the built-in empty state.
`errorHeading?: string` (`error-heading`) — failed-load heading override; omitted localizes the
same `tableLoadFailed` default `<lr-table>` uses. `errorDescription: string = ''`
(`error-description`) — failed-load supporting copy. `wrapRow?: (thread: LyraChatThread, row: TemplateResult) =>
TemplateResult` (attribute: false) — data mode only: wraps each row's built-in
`lr-conversation-item` with host-supplied content that has no home in the item's own `label`/`excerpt`/`meta`/`actions` surface (e.g. a leading purpose
icon — the item has no default slot to receive one); unset renders the built-in row unwrapped.
`renderActions?: (thread: LyraChatThread) => TemplateResult` (attribute: false) — data mode only:
appends host-supplied content (re-invoked per row on every render, e.g. an `lr-dropdown` containing `lr-menu` with custom
actions) after the built-in `rowActions` output in each row's `actions` slot; events it fires reach
the host normally and never trigger `lr-select`. Overlays returned here resolve the `fixed`
strategy inside the virtual row by default (an explicit `positioning-strategy`/`hoist` or an
ancestor `--lr-positioning-strategy` still wins), and a trapped `fixed` menu opens at full size
outside the list, in the browser top layer where the native Popover API exists, in left-to-right
and right-to-left documents, with no consumer CSS. A promoted menu whose trigger scrolls out of the
list is hidden until the trigger returns. Where the Popover API is absent, the row holding an open
`lr-dropdown` stops transforming while it is open, so its menu is still not clipped. While such a
menu is open its row carries `row-item-base-menu-open` (see the parts below) and keeps its built-in
hover tint. Arrow, Home and End keys a returned control already handled (`lr-menu` moving between
its own items, a dropdown trigger opening its menu) stay with that control rather than also moving
focus to another row. Unset renders only the built-in
`rowActions`.
`renderStart?: (thread: LyraChatThread) => TemplateResult` (attribute: false) — renders non-interactive
start-side content in each virtualized row. Return an empty template to omit the leading space.
`renderExcerpt?: (thread: LyraChatThread) => TemplateResult`
(attribute: false) — renders rich content into the row item's own `excerpt` slot, winning over the
plain-string `excerpt` property (e.g. a server-highlighted search-match snippet), while leaving the
built-in label layout and inline-rename affordance untouched. `<mark>` descendants returned by this
hook receive the default, component-themeable highlight treatment documented below.
`renderMeta?: (thread: LyraChatThread) => TemplateResult | string | typeof nothing | null | undefined`
(attribute: false) — appends structured metadata in the row's meta region. Return `nothing`,
`undefined`, `null`, an empty string, or an empty template (including one that interpolates only an
empty mapped list) to omit the custom metadata wrapper.
Built-in pin metadata still appears where applicable.
`renderRowContent?: (thread: LyraChatThread) => TemplateResult` (attribute: false) — replaces the
conversation item's label/excerpt/meta content area with custom non-interactive row content.
Excerpt, meta and row-content output is part of the row's accessible name, so keep it short,
non-focusable text; a pinned row adds the localized "Pinned" status (the `pin-icon` part is a
named image) to that name. `renderStart` output stays out of the name.
`formatDate?: (date: Date) => string` (attribute: false) — overrides month-group date formatting;
a formatter that throws, or returns `null`/`undefined`, falls back to the localized month label.
Use `getGroupLabel` for every date/custom group label. When `wrapRow` is set, its
returned content is placed inside the library-owned `row-wrapper` part; that wrapper surrounds the
complete built-in row, including built-in `rowActions` and appended `renderActions` content inside
the conversation item's `actions` slot. Use `row-wrapper` for whole-row layout, `row-actions` for
the callback-output region, and the `row-item-*` parts for the conversation item's own internals.
With `wrapRow` unset, no wrapper element or `row-wrapper` part is rendered. A row render hook
(`renderStart`, `renderExcerpt`, `renderMeta`, `renderRowContent`, `renderActions`) that throws
omits only its own output for that row, and a throwing `wrapRow` leaves that row unwrapped inside
its `row-wrapper`.

**Methods:**

- `itemElement(conversationId)` — the rendered `lr-conversation-item` for one thread's
  `conversationId` (data mode) or one slotted item's own `conversation-id` (slotted mode), or
  `null` when it is not currently rendered: filtered out by `withArchived`/search, windowed out of
  the virtualized viewport, removed from `threads`, or never present

`conversationId` is not a second identity scheme layered on top of the list — it is the same stable
id every row already carries on its own public `conversation-id` attribute/property, which every
row event (`lr-select`, `lr-thread-pin`, `lr-thread-archive`, `lr-thread-delete`,
`lr-thread-rename`) already keys off. `itemElement()` documents an accessor for it instead of a
consumer piercing this component's shadow root (and, in data mode, the nested internal
`lr-virtual-list`'s own shadow root) to walk rendered rows the way this component's own internals
do. It reads the DOM as it stands, so `await threadList.updateComplete` first and treat `null` as
"not rendered right now" — in particular, a data-mode row can exist in `threads` yet still return
`null` while it is scrolled outside the virtualized window.

**Slots:** default — slotted mode only: host-supplied `lr-conversation-item`s, rendered in order.
`empty` — replaces the built-in empty state. `error` — replaces the built-in failed-load state,
including its retry button, while `error` is set.

**Events:** data mode: `lr-select` (`detail: { conversationId }`), `lr-thread-pin`
(`detail: { conversationId, pinned }` — the requested new state), `lr-thread-archive`
(`detail: { conversationId, archived }`), `lr-thread-delete` (`detail: { conversationId }`, no
built-in confirmation), `lr-thread-rename` (`detail: { conversationId, label }`, correlated and
re-emitted from the owned row), `lr-filter-change` (`detail: { text, matchCount }`). Slotted mode
instead emits `lr-query-change` (`detail: { text }`) and never claims a match count it cannot own.
`lr-group-toggle-request` (`detail: { groupId, expanded }`, cancelable) — proposed before a
custom/date group's collapse state changes; calling `preventDefault()` skips the built-in
`collapsedGroupIds` write and suppresses the following `lr-group-toggle`, leaving the group's
collapse state fully controlled. `lr-group-toggle` (`detail: { groupId, expanded }`) — the
change was accepted and, unless `lr-group-toggle-request` was prevented, already applied to
`collapsedGroupIds`; native group buttons provide Enter/Space activation and explicit
`aria-expanded="true"|"false"` regardless. A consumer that already listens for `lr-group-toggle`
and reassigns `collapsedGroupIds` itself keeps working unchanged: this component's own write, when
it happens, always precedes that listener in the same synchronous dispatch, so the host's own
assignment simply wins last. `searchable` only: `blur`/`focus` (no detail) — re-dispatched from
the internal search `<input>`'s own `blur`/`focus`, bubbling and composed unlike the native events,
which are neither. `lr-retry-request` (`detail: null`, cancelable) — the built-in `[part='retry-button']`
was activated, only rendered while `error` is set; the default action clears `error`,
`preventDefault()` leaves it set instead. `dataSource` only: `lr-source-page-change-request`
(`detail: { page }`, cancelable) and `lr-source-page-change` (`detail: { page }`), described under
**Full-source paging**.
- `lr-thread-drag-start` (cancelable) carries `ThreadRowDragDetail` with `conversationId` and
  `dataTransfer`. The native transfer is already populated. The listener can customize it
  synchronously or cancel the drag with `preventDefault()`.
- `lr-thread-drag-end` carries the same detail shape when the original managed row receives the
  native drag-end event. The ID is the one captured at drag start. The native transfer's
  `dropEffect` reports the browser's final operation.
**CSS parts:** `base`, `search`/`search-input` (the search field wrapper and `<input
type="search">`), `clear-button` (clears the search field; rendered only while it has a value,
mirroring `<lr-input>`'s own `clearable` contract's part name), `list` (the list region), `empty`,
`limit` (original thread input-loss notice),
`error` (the built-in `<lr-empty>` host rendered while `error` is set, with `error-base`/
`error-icon`/`error-heading`/`error-description`/`error-actions` exported from its own parts, plus
`retry-button` for the built-in retry control), `viewport` (the actual internal virtual-list
scroll container, suitable for scrollbar styling; it honors the theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks, each
defaulting to `auto`, so one ancestor declaration retunes it with every other internal scroller), `row-action` (a built-in pin/archive/delete icon
button), `pin-icon` (the small pin indicator on a pinned row), `group-header`, `group-toggle` (named
by its visible group label while `aria-expanded` reports the state),
`group-label`, `group-adornment`, `group-icon`, `group-icon-collapsed`, `group-sticky` (`sticky-groups` only: the pinned copy of the current
group's header, exported from the internal `lr-virtual-list`'s sticky layer — it wraps a visual
copy of the `group-header`/`group-label`/`group-icon` markup, so those parts style the real header
row and the pinned copy alike; the copy has no `group-toggle` or `group-adornment`, and the band
itself is where a shadow or bottom border belongs), `row` (all exported across the internal `lr-virtual-list` shadow
boundary), `row-wrapper` (the wrapper around `wrapRow` output, only present when `wrapRow` is set;
row-only — group headers are never passed through `wrapRow`, so they never carry it), and
`row-start`/`row-excerpt`/`row-content`/`row-meta`/`row-actions` (the library-owned wrappers around
their corresponding render-hook output; inherited fonts, layout values, and theme custom properties
reach callback-rendered descendants through these parts). `row-excerpt` wraps `renderExcerpt`
output, which is slotted into the row item's own `excerpt` slot.

With `dataSource` set, additional CSS parts are `source-status` (provider loading text) and `source-pagination` (the
provider page-navigation host).

Data mode additionally forwards each row `<lr-conversation-item>`'s own parts under a `row-item-`
prefix: `row-item-base`, `row-item-base-menu-open`, `row-item-active-indicator`, `row-item-select-button`, `row-item-start`, `row-item-content`,
`row-item-label`, `row-item-label-input`, `row-item-rename-button`, `row-item-excerpt`,
`row-item-meta`, `row-item-timestamp`, `row-item-actions`.

**Row menu-open state:** `row-item-base-menu-open` is carried by `row-item-base` while a menu that
`renderActions` opened from that row (`lr-dropdown`, `lr-popover`, `lr-context-menu` or a picker (`lr-select`, `lr-combobox`, `lr-color-picker`, `lr-date-input`, `lr-time-input`, `lr-export-button`)) is open,
however it was opened. That menu sits in the browser top layer, where Chromium and WebKit stop
matching `:hover` and `:focus-within` on the row while the pointer or keyboard focus is inside it.
A menu trigger revealed on row hover or focus must key on this state too, or it hides while its own
menu is open — and a `display`-based reveal hides the menu with it, because an open menu is
concealed once its trigger stops being measurable. `::part()` cannot be followed by a descendant,
so carry the reveal to `row-actions` through an inherited custom property:

```css
lr-thread-list::part(row-item-base):hover,
lr-thread-list::part(row-item-base):focus-within,
lr-thread-list::part(row-item-base-menu-open) {
  --app-row-actions-opacity: 1;
}
lr-thread-list::part(row-actions) {
  opacity: var(--app-row-actions-opacity, 0);
}
```

**Themeable excerpt highlights:** `<mark>` descendants returned by `renderExcerpt` use
`--lr-thread-list-excerpt-highlight-bg` (default `var(--lr-color-warning-quiet)`),
`--lr-thread-list-excerpt-highlight-color` (default `currentColor`, inheriting the excerpt text color),
`--lr-thread-list-excerpt-highlight-radius` (default `var(--lr-radius-xs)`), and
`--lr-thread-list-excerpt-highlight-padding` (default `0`). These properties inherit through the
internal virtual-list's generic mark hook, so set them on `lr-thread-list` or any ancestor. They do not style
marks returned by `renderRowContent` or any other hook.

**Sticky group header:** `--lr-thread-list-group-header-bg` (default `var(--lr-color-surface)`) keeps
the pinned header opaque over scrolled rows.

**Group header density:** `--lr-thread-list-group-header-padding` (default `var(--lr-space-xs)
var(--lr-space-s)`), `--lr-thread-list-group-toggle-font-size` (default `var(--lr-size-1em)`) and
`--lr-thread-list-group-toggle-color` (default `var(--lr-color-text-quiet)`) — both set on the header,
so the toggle and its sticky copy match — plus `--lr-thread-list-group-toggle-font-weight` (default
`var(--lr-font-weight-semibold)`) and `--lr-thread-list-group-toggle-min-block-size` (default
`var(--lr-icon-button-size)`).

**Themeable control states:** `--lr-thread-list-group-toggle-hover-bg` (default
`var(--lr-color-surface-raised)`), `--lr-thread-list-group-toggle-hover-color` (default
`var(--lr-color-text)`), `--lr-thread-list-group-toggle-active-bg` (default `color-mix(in oklab,
var(--lr-thread-list-group-toggle-hover-bg, var(--lr-color-surface-raised)),
var(--lr-color-mix-partner) var(--lr-color-mix-active))`), and
`--lr-thread-list-group-toggle-active-color` (default
`var(--lr-thread-list-group-toggle-hover-color, var(--lr-color-text))`) style group-toggle hover
and pressed states. `--lr-thread-list-row-action-hover-bg` (default
`var(--lr-icon-button-hover-bg, var(--lr-color-surface-raised))`), `--lr-thread-list-row-action-hover-color`
(default `var(--lr-icon-button-hover-color, var(--lr-color-text))`), `--lr-thread-list-row-action-active-bg`
(default `var(--lr-icon-button-active-bg, color-mix(in oklab, var(--lr-thread-list-row-action-hover-bg,
var(--lr-icon-button-hover-bg, var(--lr-color-surface-raised))), var(--lr-color-mix-partner)
var(--lr-color-mix-active)))`), and `--lr-thread-list-row-action-active-color` (default
`var(--lr-icon-button-active-color, var(--lr-thread-list-row-action-hover-color,
var(--lr-icon-button-hover-color, var(--lr-color-text))))`) do the same for row actions. Row actions
and the search clear button otherwise read the shared `--lr-icon-button-*` tokens (`bg`, `border`,
`color`, `radius` and their `-hover`/`-active` states), so an icon-button theme reaches them too.
Under forced colors a hovered or pressed row action paints `Highlight`/`HighlightText`.

**Themeable search geometry:** `--lr-thread-list-search-padding` (default `var(--lr-space-s)`) is
the gutter around the search row and `--lr-thread-list-search-gap` (default `var(--lr-space-xs)`)
the gap between the field and its clear button; neither follows `size`.
`--lr-thread-list-search-min-height` and `--lr-thread-list-search-font-size` are unset while `size`
is — the field is then as tall as its own text and inherits the ambient text size — and a tier
resolves them to that tier's shared form-control height and font size.
`--lr-thread-list-search-padding-inline` (default `var(--lr-space-s)`),
`--lr-thread-list-search-padding-block` (default `var(--lr-space-xs)`) and
`--lr-thread-list-search-radius` (default `var(--lr-radius)`) are replaced by the tier's shared
form-control values when `size` is set. `--lr-thread-list-search-clear-size` (default
`var(--lr-icon-button-size)`) is the clear button's box; `--lr-thread-list-search-bg` (default
`var(--lr-color-surface)`), `--lr-thread-list-search-border-color` (default `var(--lr-color-border)`)
and `--lr-thread-list-search-color` (default `var(--lr-color-text)`) paint the search field; it never follows `size`, because that button is
a tap target floored at `--lr-icon-button-size` rather than a text box, so only a larger value changes it. Every one of these wins over
the tier, so a consumer can take a tier and then move one value.
`--lr-thread-list-search-hover-border-color` (default `var(--lr-color-brand)`) is the hovered search
field's edge.

**Keep the two prefixes straight — they are different surfaces.** The `row-*` parts wrap _this_
component's own render-callback output (`wrapRow`, `renderStart`, `renderExcerpt`,
`renderRowContent`, `renderMeta`, `renderActions`); the `row-item-*` parts are the row item's
_internals_. Row density
in particular lives in `row-item-base`'s padding and `row-item-label`'s font size, so
`::part(row-item-base)` is the supported way to build a dense sidebar.

For plain row density, use `size="s"` — the list forwards its size to each data-mode row. The `row-item-*` parts remain the lever for tuning beyond it (a different font
size, a different padding ratio):

```css
lr-thread-list::part(row-item-base) {
  padding-block: 0.25rem;
}
lr-thread-list::part(row-item-label) {
  font-size: 0.8125rem;
}
```

Do **not** reach for `::part(row) { --lr-theme-space-s: … }` instead. A part is not a theme scope,
so the input does not re-derive the spacing of the components nested in the row; and a scope there
would be a whole-subtree retheme that shrinks everything inside the row, including the items of a
`renderActions` menu, below the accessible touch-target minimum. The `row-item-*` parts exist so row
density can be tuned without that blast radius.

**Sizing:** the internal list fills whatever height this component is given, with no consumer CSS —
`[part='viewport']` is the real scroll container, and it falls back to `lr-virtual-list`'s own `24rem`
default only when the container has no resolvable height. This is deliberately _not_ implemented by
setting `--lr-virtual-list-height: 100%`: that percentage resolves against this host, which is a flex
item, so in an auto-height container it chains to `auto` and the viewport either collapses to zero
(with no rows) or grows to the full un-virtualized content height (with rows) — defeating
virtualization in both directions. Instead the list host is made a column flex container, which turns
the shipped `24rem` into a _flex-basis_: it grows to fill a bounded pane, shrinks below `24rem` in a
short one, and falls back to exactly `24rem` in an auto-height container.

`sticky-groups` keeps the current date group's header visible while scrolling through a long sidebar;
style the pinned band with `lr-thread-list::part(group-sticky)`.

```html
<lr-thread-list searchable sticky-groups></lr-thread-list>
<script type="module">
  const list = document.querySelector("lr-thread-list");
  list.threads = threads;
  list.activeConversationId = activeThreadId;
  list.rowActions = ["pin", "archive", "delete"];
  list.addEventListener("lr-select", (e) => openThread(e.detail.conversationId));
</script>
```

Composed with `lr-multi-split` (or `lr-app-rail` + `lr-responsive-panel`): thread-list in the start
pane driving `activeConversationId`, `lr-chat-viewport` + `lr-chat-composer` in the main pane.

## `lr-checkpoint`

Customize the checkpoint gap and restore button with `--lr-checkpoint-gap`, `--lr-checkpoint-button-bg`, `--lr-checkpoint-button-color`, `--lr-checkpoint-button-border-color`, `--lr-checkpoint-button-radius` and `--lr-checkpoint-button-padding-inline`; its hover and press with `--lr-checkpoint-button-hover-border-color`, `--lr-checkpoint-button-hover-color` and `--lr-checkpoint-button-active-bg` (by default mixed from `--lr-checkpoint-button-bg`). The confirm and cancel buttons take `--lr-checkpoint-confirm-bg`, `--lr-checkpoint-confirm-color`, `--lr-checkpoint-confirm-border-color`, `--lr-checkpoint-confirm-hover-bg`, `--lr-checkpoint-confirm-active-bg`, `--lr-checkpoint-cancel-bg`, `--lr-checkpoint-cancel-color`, `--lr-checkpoint-cancel-hover-bg` and `--lr-checkpoint-cancel-active-bg`. All three actions are at least `--lr-icon-button-size` in both axes.

An inline conversation restore point: a labeled marker between messages whose Restore affordance
confirms inline, then hands the host a `lr-restore` event. This component persists and restores
nothing itself — host state in, events out. Not a handoff or plain rule
(`lr-handoff-divider`/`lr-divider`); not branch navigation across regenerated variants
(`lr-branch-picker`); not recorded-run playback (`lr-sequence-playback`).

**Properties:** `checkpointId: string = ''` (attribute `checkpoint-id`) — opaque id echoed in the
`lr-restore` event detail. `label: string = ''` — checkpoint name; the localized `checkpointLabel`
fallback renders while empty. `timestamp?: LyraTimestamp` (`Date | string | number`, attribute:
false) — optional creation
time, rendered as `<time datetime>`, default `hour:minute` in `effectiveLocale`; invalid strings are
treated as unset. `formatTimestamp?: (date: Date) => string` (attribute: false) — overrides the
default rendering; a formatter that throws, or returns `null`/`undefined`, falls back to the
default. `withoutRestore: boolean = false` (attribute `without-restore`) — renders a
plain marker with no button.
`withoutRestoreConfirmation: boolean = false` (attribute `without-restore-confirmation`) — skips
the inline confirm step so Restore fires the event immediately.
`restoring: boolean = false` (reflected) — host-set busy state: the Restore button becomes
`aria-disabled="true"` with a spinner beside the localized "Restoring…" text, which is then also
its accessible name.

**Slots:** default — optional supplemental content under the marker row (e.g. what changed since
this point).

**Events:** `lr-restore` — `detail: { checkpointId, label }`; fired on Restore activation, after
the inline confirm unless `without-restore-confirmation` is set. Not cancelable.

**Methods:** `click()` forwards to the current Restore action only when restoration is available.
`focus(options?)` focuses the Confirm button while confirming, otherwise the Restore button (a call
before the first render is applied once it renders); `blur()` blurs whichever of them holds focus.
The confirm prompt names both Confirm and Cancel through `aria-describedby`; Escape/cancel restores
focus transactionally, and a same-turn controlled change that removes confirmation never lets a
stale focus continuation win.

**CSS parts:** `base` (`role="group"`), `line` (each of the two flanking rules), `icon` (bookmark
glyph), `label`, `timestamp`, `restore-button` (not rendered while `without-restore`), `confirm-group`,
`confirm-prompt`, `confirm-button`, `cancel-button`.

**Themeable custom properties:** `--lr-checkpoint-spin-duration` (default
`var(--lr-transition-ambient)`, the library's compound duration/timing-function token for infinite
"still alive" motion) — the restoring spinner's rotation cycle. Because that value carries a timing
function as well as a duration, it can only be spliced into the `animation` shorthand, never
assigned to `animation-duration` alone. The spinner stops outright under
`prefers-reduced-motion: reduce`.

```html
<lr-checkpoint checkpoint-id="ck_18" label="Before refactor"></lr-checkpoint>
<script type="module">
  const checkpoint = document.querySelector("lr-checkpoint");
  checkpoint.timestamp = t;
  checkpoint.addEventListener("lr-restore", (e) => restoreTo(e.detail.checkpointId));
</script>
```

## `lr-usage-badge`

Compact, static resource strip for one message or run — tokens in/out, cost, latency — with a
hover or keyboard-focus tooltip breakdown. Purely formatting: computes no counts, rates, or prices; every segment
is independently optional, and with nothing set, nothing renders at all (not even a focusable shell).
The tooltip reuses `lr-tool-call-chip`'s hover/keyboard-focus/Escape/`aria-describedby` contract
wholesale; focus of any kind describes the badge, and a host `aria-describedby` is merged with it.
Not `lr-context-meter` (occupancy of a fixed capacity); not `lr-generation-metrics` (live, with a
Stop button) — this is static after the fact.

Removing `cost-text` or `summary` safely omits that content; explicit empty values remain empty and
later values restore it. An open tooltip participates in shared Escape ordering even while only
hovered, and dismissal preserves focus elsewhere.

**Properties:** `tokensIn?: number` (attribute `tokens-in`) — input tokens, normalized to a
non-negative integer, locale-formatted; segment omitted while unset/non-finite. `tokensOut?: number`
(attribute `tokens-out`) — same rules. `costText: string = ''` (attribute `cost-text`) —
pre-formatted cost (e.g. `"$0.012"`), rendered verbatim. `latencyMs?: number` (attribute
`latency-ms`) — formatted with the shared duration algorithm (`820 -> "820ms"`, `1500 -> "1.5s"`), or
`formatLatency` when set. `formatLatency?: (ms: number) => string` — overrides the built-in duration
algorithm (which has no minutes/hours tier) in both the visible strip and the tooltip row; mirrors
`lr-activity-feed`'s `formatTimestamp` convention, including the fallback to the built-in text
when it throws or returns `null`/`undefined`. `abbreviate: boolean = false` (reflected) — token
counts render via `Intl.NumberFormat` `notation: 'compact'` (`12345 -> "12K"`); the tooltip always
shows full grouped figures. This badge has no density mode: use `abbreviate` for compact counts; a `compact` attribute is inert. `summary: string =
''` supplies visible fallback text when no built-in segment is present. `topLayer: boolean = false`
(attribute `top-layer`, reflected) — shows the open breakdown tooltip in the browser top layer,
placed `fixed`, so it paints above a sibling surface stacked higher than a `z-index`ed fixed or
sticky header, toolbar or rail it sits in; no DOM node moves, it leaves the top layer once it
closes, applies live while open, and without Popover API support keeps its ordinary `z-index`. The
tooltip stacks at the badge's leased `--lr-overlay-stack-index`, falling back to `--lr-layer-dropdown`.

**Slots:** `summary` — visible summary when no built-in segment is set (takes precedence over the
property); `details` — extra rows appended below the built-in tooltip breakdown (e.g. cache-read
tokens). Interactive descendants are inert because this is a tooltip, while their accessible text
is mirrored into the trigger description. Details without a visible summary remain non-focusable.

**CSS parts:** `base` (a focusable non-button `role="group"` only when content is both visible and
describable), `summary`, `tokens-in`, `tokens-out`, `cost`, `latency`, `tooltip`.

The anchored breakdown tooltip is a floating surface and paints from the **shared overlay-surface
family** (16.0.0): `--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`),
`--lr-overlay-border` (default `var(--lr-color-border-subtle)`) and `--lr-overlay-shadow-anchored` (default
`var(--lr-shadow-m)`). None is declared on `:host`, so one declaration on `:root` — or on any
ancestor, to scope it — retints this surface together with every other floating surface in the
library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.

`--lr-positioning-strategy` (16.0.0) — the breakdown tooltip reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-usage-badge>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset usage badge beneath it.

`--lr-usage-badge-hover-bg` (default `var(--lr-color-surface-raised)`) is the hover background of a
focusable badge.

```html
<lr-chat-message message-role="assistant" status="sent">
  <lr-usage-badge
    slot="badges"
    tokens-in="1204"
    tokens-out="386"
    cost-text="$0.012"
    latency-ms="2350"
  ></lr-usage-badge>
  <lr-markdown></lr-markdown>
</lr-chat-message>
<script type="module">
  document.querySelector("lr-chat-message lr-markdown").content = answer;
</script>
```

## `lr-widget-renderer`

An invalid document emits one `lr-render-error` after the previous content clears. Changing bindings on the same invalid document leaves that failure quiet. A successful render or a new document starts a new reporting interval.

Renders an agent-streamed version-two declarative JSON widget document through an immutable,
allowlisted `type -> lyra tag` registry. Mapped tags and children render declaratively, so populated
documents work during SSR without a global `document`; primitive mapped props remain property-only
and are assigned during hydration. Keyed reconciliation preserves the mapped element's focus,
scroll position, and internal state across streamed document updates. Updating a binding preserves
unrelated property values and event subscriptions on keyed elements. Built-in `row`/`col`/`text`
structural nodes render through ordinary nested templates. Not a
form runtime (no input/select/form types in the default registry), no expression language or
implicit state mutation, no remote widget/schema fetching, and it never renders arbitrary HTML or
navigates (no `href` props are allowlisted anywhere). Controlled state binding is deliberately
narrow: a versioned document may bind an allowlisted primitive prop to a JSON Pointer, and the host
must apply every requested change itself.

Default authoring diagnostics are silent outside Lit's development mode. An explicit expert
`ResolveContext.warn` callback remains active in every runtime; warning keys and the suppression cap
remain scoped to the current context generation. Runtime `lr-render-error` reporting is independent
of this development diagnostic policy.

`createWidgetDocument` validates authored trees immediately. To handle a received, untrusted
document, pass its envelope to the renderer's `document` boundary; malformed envelopes clear prior
output and emit `lr-render-error`. The malformed-stream example exercises this boundary.

**Exported types:**

- `LyraWidgetNode { readonly type: string; readonly id?: string; readonly props?:
Readonly<Record<string, unknown>>; readonly children?: readonly (LyraWidgetNode | string)[];
readonly slot?: string; readonly actionId?: string; readonly payload?: unknown }` — `id` is a stable public
  identity and reconciliation key. Bound/actionable nodes require a unique, nonempty id; other
  nodes fall back to a deterministic structural `nodePath`. `slot` is honored only when the parent
  type allowlists it, `actionId` arms the type's declared action trigger, and `payload` is echoed
  back in `lr-widget-action`.
- `LyraWidgetBinding { $bind: string; fallback?: string | number | boolean | null }` — an explicit JSON
  Pointer lookup used as an allowlisted prop value. `fallback` is used only when the pointer cannot
  resolve.
- `LyraWidgetDocument { readonly version: '2'; readonly root: LyraWidgetNode }` — the sole versioned tree source.
- `createWidgetDocument(root: LyraWidgetNode): LyraWidgetDocument` — creates an immediate frozen
  version-two snapshot for former unversioned tree assignments. Traversal uses the renderer's depth,
  node, per-node prop, and per-string length ceilings; malformed, cyclic, duplicate-id, or hostile
  structure throws `TypeError`. Node records, child arrays, prop records, and `{ $bind, fallback }`
  binding records (a string `fallback` bounded like any string prop) are copied and frozen, while
  opaque prop values and action payloads intentionally retain caller identity.

The `widget-renderer.class.js` class entry and stable `components/lr-widget-renderer.js` registration
entry expose `LyraWidgetRenderer`; its event-map type and stable authoring contracts remain available from
the curated package root: `LyraWidgetRendererEventMap`, `LyraWidgetNode`, `LyraWidgetBinding`,
`LyraWidgetDocument`, `createWidgetDocument`,
`LyraWidgetPropType`, `LyraWidgetInteraction`, `LyraWidgetTypeDefinition`,
`LyraWidgetTypeRegistry`, `createWidgetTypeRegistry`, `isWidgetTypeRegistry`, and
`DEFAULT_WIDGET_TYPE_REGISTRY`. Advanced consumers that need `resolveTree`, `ResolveContext`,
`ResolvedNode`, `ResolvedText`, or `ResolvedElement` import the explicit expert route
`@aceshooting/lyra-ui/components/conversation/widget-renderer/resolve.js`. Pointer-reading helpers
and the resolver's hard safety ceilings remain internal implementation details.

The expert route's exact resolver contracts are `ResolvedText { nodeKey: string; nodePath: string;
kind: 'text'; text: string; slot?: string }`, `ResolvedElement { nodeId?: string; nodeKey: string;
nodePath: string; kind: 'builtin-row' | 'builtin-col' | 'builtin-text' | 'mapped'; tag?: string;
interactive: boolean; props: Record<string, unknown>; actionEvent?: string; actionId?: string;
payload?: unknown; bindings: Array<{ prop: string; path: string; event?: string }>; children:
ResolvedNode[]; slot?: string }`, and `ResolveContext { registry: LyraWidgetTypeRegistry;
bindingState: unknown; warned: Set<string>; warn?: (message: string) => void }`.
`resolveTree(root: LyraWidgetNode | null | undefined, ctx: ResolveContext): ResolvedNode | null`
resolves one bounded snapshot; invalid structure returns `null`.

**Properties:**

- `document: LyraWidgetDocument | null = null` (property only) — the sole tree source. `null`
  renders an empty base; a present document with an invalid/missing root fails closed, clears prior
  output, and emits exactly one `lr-render-error`.
- `bindingState?: unknown` (property only) — explicit controlled binding state. `null` is a real
  state value, not an absence sentinel.
- `registry: LyraWidgetTypeRegistry = DEFAULT_WIDGET_TYPE_REGISTRY` (property only) — immutable
  per-instance registry; mutable structural `Map` values are rejected.

**Registry module (`widget-renderer/registry.js`):**
`createWidgetTypeRegistry(entries?: Iterable<readonly [string, LyraWidgetTypeDefinition]>):
LyraWidgetTypeRegistry` validates, snapshots, and freezes a unique-key registry;
`isWidgetTypeRegistry(value: unknown): value is LyraWidgetTypeRegistry` is its untyped-boundary
guard. `LyraWidgetTypeRegistry extends ReadonlyMap<string,
Readonly<LyraWidgetTypeDefinition>> {}` is an opaque branded snapshot, so a mutable structural
`Map` is not assignable. `LyraWidgetTypeDefinition { tag: string; interaction:
'none' | 'control'; props?:
Record<string, 'string' | 'number' | 'boolean'>; forcedProps?: Record<string, unknown>; slots?:
string[]; action?: { event: string }; bindings?: Record<string, { event: string }> }` — `tag` is
resolved prefix-aware, `props` is a prop allowlist (a prop absent here, or whose runtime type doesn't
match, is silently skipped — never assigned),
`forcedProps` always apply and are never overridable by `LyraWidgetNode.props`, `slots` allowlists child
`slot` names (a disallowed one renders unslotted rather than being dropped), and `action.event` is
the native/custom DOM event that arms `lr-widget-action` when a node also sets `actionId`.
`bindings?: Record<string, { event: string }>` maps an allowlisted prop to the control event that
requests its controlled update. `interaction` is explicit: actions/bindings require `control`, and
a control descendant under another control fails closed. `DEFAULT_WIDGET_TYPE_REGISTRY` is the
frozen built-in snapshot; there are no module-global register/clear/get mutation APIs.

**Built-in schema:** `text` (plain text node) and `row`/`col` (internal flex wrappers; props `gap:
's'|'m'|'l'`, `align: 'start'|'center'|'end'|'stretch'`, `justify:
'start'|'center'|'end'|'between'`) are structural and cannot be registered. The immutable
`DEFAULT_WIDGET_TYPE_REGISTRY` maps `card` →
`lr-card` (`appearance`), `badge` → `lr-badge` (`variant`), `button` → `lr-button` (`variant`,
`appearance`, `size`, `disabled`, `loading`; action: `click`), `stat` → `lr-stat` (`label`,
`value`, `unit`, `variant`, `caption`, `sub`), `result-card` → `lr-result-card` (`title`),
`result-field` → `lr-result-field` (`label`, `value`), `markdown` → `lr-markdown` (`content`),
`image` → `lr-media-card` (`src`, `alt`, `filename`; forced `{ kind: 'image' }`). The registration
entry defines seven of those mapped custom elements and `lr-widget-renderer`, and loads
`lr-markdown` the first time a rendered document contains a `markdown` node; it installs no mutable
module-global registry state.

**Events:** `lr-widget-action` — `detail: { actionId, payload, nodeId, nodeKey, nodePath }`, the single bubbling action
channel. `lr-render-error` — `detail: { error }`, the root or a reachable nested node was
structurally unusable (including a non-object node, invalid `props`/`children` shape, or a tree the
depth/size caps made empty). The rejected update clears prior rendered content and emits this event
once rather than throwing. `lr-widget-state-change` —
`detail: { path, value, nodeId, nodeKey, nodePath, prop }`, emitted when a bound mapped control
requests a controlled update; `value` is the control event detail's own field named after the bound
prop (so a `checked` binding reads `checked` from `{ checked, value }`), else its `value` field,
else the control's current property. The renderer never mutates caller data; assign a new `bindingState`
value to complete the update.

**CSS parts:** `base` (the root wrapper, `display: contents`), `row`, `col`, `text` (built-in
structural nodes only — a mapped lyra component exposes its own parts instead).

For predictable rendering, documents are limited to depth 32, 5,000 nodes, and 100 properties per
node. Content beyond those size limits is omitted or truncated; malformed documents fail closed,
clearing prior output and emitting `lr-render-error`. `document` is captured when assigned, so
mutate a copy and assign it to update; `bindingState` updates bindings without changing that
captured document or registry. Exported deterministic `nodeKey`/`nodePath` identity drives
reconciliation.

```ts
import { html } from "lit";
import {
  createWidgetDocument,
  createWidgetTypeRegistry,
  DEFAULT_WIDGET_TYPE_REGISTRY,
} from "@aceshooting/lyra-ui/components/lr-widget-renderer.js";
import "@aceshooting/lyra-ui/components/lr-sparkline.js";
import { tag } from "@aceshooting/lyra-ui/utilities/prefix.js";

const registry = createWidgetTypeRegistry([
  ...DEFAULT_WIDGET_TYPE_REGISTRY,
  [
    "sparkline",
    { tag: tag("sparkline"), interaction: "none", props: { data: "string" } },
  ],
]);
const widgetDocument = createWidgetDocument(msg.widget);
const view = html`<lr-widget-renderer
  .document=${widgetDocument}
  .registry=${registry}
  @lr-widget-action=${(event: CustomEvent) =>
    sendToAgent(event.detail.actionId, event.detail.payload)}
></lr-widget-renderer>`;
```

For a controlled binding, use a per-instance registry and apply the event's requested value back to
`bindingState` (this one-field example binds `/name`). The direct class route supplies the
default type mappings but defines only `lr-widget-renderer`; register every mapped custom element
you use yourself. The normal `components/lr-widget-renderer.js` entry also registers the eight default mapped
elements, so do not import it on this route.

```html
<lr-widget-renderer id="bound-widget"></lr-widget-renderer>
```

```js
import { LyraWidgetRenderer } from "@aceshooting/lyra-ui/components/conversation/widget-renderer/widget-renderer.class.js";
import { createWidgetDocument } from "@aceshooting/lyra-ui/components/conversation/widget-renderer/resolve.js";
import { createWidgetTypeRegistry } from "@aceshooting/lyra-ui/components/conversation/widget-renderer/registry.js";
import { defineElement, tag } from "@aceshooting/lyra-ui/utilities/prefix.js";
import "@aceshooting/lyra-ui/components/lr-input.js";

defineElement("widget-renderer", LyraWidgetRenderer);

const renderer = document.querySelector("#bound-widget");
renderer.registry = createWidgetTypeRegistry([
  [
    "bound-input",
    {
      tag: tag("input"),
      interaction: "control",
      props: { label: "string", value: "string" },
      bindings: { value: { event: "lr-input" } },
    },
  ],
]);
renderer.document = createWidgetDocument({
  type: "bound-input",
  id: "name",
  props: { label: "Name", value: { $bind: "/name", fallback: "" } },
});
renderer.bindingState = { name: "Ada" };
renderer.addEventListener("lr-widget-state-change", (event) => {
  renderer.bindingState = { name: event.detail.value };
});
```

**Optional peer deps:** none new — the normal registration entry directly imports seven of the
mapped components and loads `lr-markdown` on first use (`markdown` keeps its own
`marked`/`dompurify` optional-peer fallback). The manual class
route supplies the same default type mappings while leaving component registration under the
consumer's control.

## `lr-voice-picker`

Popup sizing uses the available space reported by `--lr-positioner-available-block-size` and `--lr-positioner-available-inline-size`.

`--lr-voice-picker-trigger-hover-bg` and `--lr-voice-picker-trigger-active-bg` set the trigger background on hover and press.

Picking the current voice closes the list without emitting a change. A rejected preview address or failed playback announces `voicePickerPreviewFailed`.

The field label accepts `--lr-form-control-label-font-size`,
`--lr-form-control-label-font-weight`, and `--lr-form-control-label-color`.

Visible `error-text` or slotted error content sets `aria-invalid="true"` on the current trigger
or free-text input while preserving the native validity of its value.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

Override `--lr-voice-picker-trigger-padding`, `--lr-voice-picker-font-size`, and `--lr-voice-picker-expand-size` for trigger spacing, text size, and the expand control’s minimum target cap.

The voice list follows the [shared surface treatment](shared/styles-and-tokens.md);
its editing field retains an opaque fill.

A TTS voice selector over a host-supplied `catalog`, mirroring `lr-model-select`'s
closed-dropdown/free-text-combobox dual mode, stale-value handling, and form-association verbatim
(see that section for the full mode-switching contract this one shares), extended with a
TTS-agnostic preview affordance. Each new target is event-first: its cancelable
`lr-preview-request` fires before that target can start. Left un-prevented, a `previewUrl` plays
through one internal native `<audio>` (validated by `safeMediaSrc()` first); `preventDefault()` or no
URL leaves playback to the host's own TTS. Requesting the same voice while it's already playing
internally stops it instead of re-requesting; requesting a different voice retires the old resource
and publishes its terminal change before dispatching the new request. Internal playback becomes
public only after the still-current `audio.play()` promise
fulfills; a rejected pending play emits neither a false start nor a false stop. Committed-value,
active-option, and catalog changes likewise retire an internal preview before the visible preview
control changes target; closing or filtering also retires a row-owned preview once no rendered
control represents it. Does not synthesize speech, fetch catalogs, or persist selection; not a
persona picker; `lr-model-select` stays for LLMs.

Removing `label`, `hint`, or `error-text` clears that optional copy in both catalog and free-text
modes. Removed string properties retain `null` readback, and later assignments restore their
content.

Composing key events (`isComposing` or legacy `keyCode === 229`) remain with the catalog query or
custom-value editor: they do not navigate options, commit a selection or custom value, or close the
popup. Ordinary keyboard behavior resumes after composition.

**Exported types:** `LyraVoiceCatalogEntry extends LyraCatalogEntry { language?: string;
description?: string; previewUrl?: string; icon?: string }` — `language`/`description` render as a
quiet `[part="option-meta"]` second line; `icon` is an optional literal icon hint (for example, an
emoji), rendered decoratively as the leading `[part="option-icon"]`, matching
`lr-model-select`'s identical `LyraModelCatalogEntry.icon` field. Voice catalogs use the shared
`LyraCatalog<LyraVoiceCatalogEntry>` homogeneous readonly union documented under `lr-model-select`,
including the shared `disabled` field: a disabled voice row cannot be selected by click or keyboard
and is stepped over by arrow-key/Home/End navigation, but its own `[part="option-preview"]` stays
independently clickable, since previewing a voice is a separate affordance from selecting it. The
public `size` property uses `LyraSize`, including the long-form aliases.
`LyraVoicePickerSelectionDirection = 'forward' | 'backward' | 'none'` is the native
selection direction exposed in free-text mode.

**Properties:** `provider: string = ''` — informational only (e.g. `'elevenlabs'`); rendered as a
small leading badge. `catalog?: LyraCatalog<LyraVoiceCatalogEntry>` (attribute: false) — the full
voice list; omit (or leave empty) to fall back to plain free-text entry; replacing it retires any
internal preview before the rendered candidate changes. Ids use the shared unique, nonempty,
first-wins catalog rule documented under `lr-model-select`, including preview lookup. Assignments
become bounded clone-owned frozen snapshots; create and reassign a new array after row changes.
Admission retains the first 1,024 source rows within the shared 50,000-value deep snapshot budget;
normalization examines that admitted prefix. The localized `limit` part reports omitted input
through `catalogPickerInputLimit`. A synthetic row for a committed value outside the catalog can
still be appended. Closed listboxes contain no option rows after their exit transition; trigger
labels and free-text behavior remain available.
`allowCustom: boolean = false` (attribute
`allow-custom`, reflected) — let the user type/commit a value that isn't in `catalog`.
`topLayer: boolean = false` (attribute `top-layer`, reflected) — shows the open listbox in the
browser top layer, with the same contract as `<lr-model-select>`'s `top-layer`.
`withoutPreview: boolean = false` (attribute `without-preview`, reflected) — renders no preview
affordances at all. `label: string | null = ''`,
`hint: string | null = ''`, `errorText: string | null = ''` (attribute `error-text`), `placeholder: string = ''`,
`spellcheck: boolean = true` (string-aware converter, same as `lr-model-select`), `autocapitalize:
string = ''`, `autocorrect: boolean = true`, `autocomplete: string = 'off'`,
`inputMode: string = ''` (attribute `inputmode`), `enterKeyHint: string = ''` (attribute
`enterkeyhint`), and `open: boolean = false` (reflected) — all mirror `lr-model-select`'s
identically-named properties. `size: LyraSize = 'm'` (reflected) selects the shared
`2xs`/`xs`/`s`/`m`/`l`/`xl` control ladder; `small`/`medium`/`large` render as aliases of
`s`/`m`/`l`. It scales both closed and free-text field chrome through the shared
`--lr-form-control-*` metrics. The separate preview button retains the library-wide 40px minimum
hit area at compact tiers and grows with `l`/`xl`.

`readonly: boolean = false` (reflected) mirrors `lr-model-select`: it blocks user typing and catalog
commits while preserving focus, popup navigation, selection/copy, reset, submission, programmatic
writes, and the preview actions.

The `label` property and `label` slot share one native label in the standard `form-control` frame.
Slotted label content participates in the accessible name in both closed-dropdown and free-text
modes; an explicit host `aria-label` remains the highest-precedence name.

**Form association:** hand-rolled via `attachInternals()`, mirroring `lr-model-select`: live,
non-reflecting `value: string = ''` (the current voice id), reflected
`defaultValue: string = ''` (attribute `value`, the current reset default), reflected
`customError: string | null = null` (`custom-error`), `name`, `disabled`
(reflected), and `required` (reflected — enforced via `internals.setValidity()`). Their exact
signatures are `name: string = ''`, `disabled: boolean = false`, and `required: boolean = false`.
It also exposes `form: HTMLFormElement | null = null`, readonly `labels: NodeList`, `validity:
ValidityState`, `validationMessage: string`, `willValidate: boolean`, and `effectiveDisabled:
boolean`, plus
`checkValidity()`/`reportValidity()` and `setCustomValidity(message: string)`. The last is the
standard channel for a server-side rejection ("that voice is not enabled for your account") no
client-side constraint can express: a non-empty `message` raises `customError` and becomes
`validationMessage`, so the control fails `checkValidity()`, blocks submission, and matches
`:state(invalid)`; `''` clears only that consumer layer, leaving a `required` picker with no value
still `valueMissing`. The custom error survives every intrinsic recomputation in between and a
`form.reset()`, matching a native control, and the message is used verbatim, never localized.
`getForm()` returns the browser-resolved owning form.

**Methods:** `click()` (override) — closed-dropdown mode forwards a real `.click()` to the trigger
`<button>`, whose own `@click` handler opens it; free-text mode forwards `.click()` to the combobox
`<input>` (so `click` listeners observe it) and then calls `.focus()` on it, since a synthetic
`.click()` on a text input never dispatches `focus` the way a real click's `mousedown` default
action does, and this mode's open behavior is wired to the input's native `focus` event, not a
`click` handler on the input itself. Mirrors `<lr-button>`'s host `click()` forwarding.
`focus(options?)` and `blur()` forward to whichever internal control the active mode renders.
In free-text mode, `input: HTMLInputElement | null`, `selectionStart: number | null`,
`selectionEnd: number | null`, and `selectionDirection: LyraVoicePickerSelectionDirection | null`
mirror the native input. `select()`, `setSelectionRange(start, end, direction?)`, and overloaded
`setRangeText(replacement[, start, end, selectMode])` likewise forward native editing operations;
`setRangeText()` synchronizes the picker `value`, form entry, and validity without emitting user
`input`/`change` events. Those text APIs return `null` or are no-ops in closed-dropdown mode and
before the input renders.

**Events:** `lr-input` (`detail: { value: string; inCatalog: boolean; query?: string }`) — reports
the committed value. Free-text edits include the exact draft in `query`, including an empty string.
Commit events omit `query`. Enter commits the active enabled suggestion or the trimmed draft.
Escape or leaving the control dismisses the draft.
`lr-change` — `detail: { value, inCatalog }`. Cancelable `lr-change-request` (frozen `{ value,
inCatalog }`) precedes each pick or free-text commit, and `lr-show`/`lr-hide` (cancelable, except a
close forced by disabling) plus `lr-after-show`/`lr-after-hide` report every listbox open and close
after the first render, exactly as on `lr-model-select`. `lr-preview-request` — `detail: {
voiceId, previewUrl? }`, cancelable. `lr-preview-change` — `detail: { voiceId }`, internal playback
started (`voiceId`, only after `play()` fulfills) or stopped (`null`); a pending rejection emits
neither. Plus owner-realm native `input`/`change` (retaining each free-text `InputEvent` payload)
and native `FocusEvent` `focus`/`blur` (retaining `relatedTarget`). The trigger/input, listbox popup,
and sibling preview control form one focus boundary, so
moving within them does not close or touch the picker and only leaving the component emits the
outer pair. One bubbling/composed `lr-invalid` alias fires when native validity fails.

**Slots:** `label` (custom visible label content), `hint`, `error`.

**The required marker and barred validity.** Identical to `lr-model-select`'s (see that section): a
`required` picker with a non-empty `label` paints the shared required marker on
`[part="form-control-label"]`, retunable or suppressible through
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset`; and while the picker is barred from
constraint validation (own `disabled` or `readonly`, or an ancestor `<fieldset disabled>`) it
reports no violation and publishes neither `:state(invalid)` nor
`:state(user-invalid)`. A disabled picker matches `:state(disabled)`.

**Shared field tokens.** As on `lr-model-select`: `--lr-form-control-touch-font-size-min` (default
`16px`; `0px` disables it) floors the editable text surface's font size under a coarse or
hover-less pointer, and `--lr-form-control-invalid-border-color` (default
`var(--lr-color-danger)`) paints the resting border while the field matches `:state(user-invalid)`.

**CSS parts:** `limit` (input-loss notice), `form-control` (the complete field frame), `form-control-label`, `trigger` (closed-dropdown mode), `combobox`/`combobox-input`
(free-text mode), `provider-badge`, `listbox`, `option`, `option-icon` (an object-shaped catalog
row's optional decorative leading icon), `option-label`, `option-meta` (the quiet
`language · description` second line), `option-badge` (the "not in catalog" badge on a synthetic
stale-value row), `option-preview` (a pointer-only per-row preview icon, `tabindex="-1"`,
`aria-hidden`), `preview-button` (the standalone, keyboard-reachable preview toggle beside the
trigger), `expand-icon`, `empty`, `hint`, `error`.

```html
<lr-voice-picker provider="elevenlabs" allow-custom></lr-voice-picker>
<script type="module">
  const picker = document.querySelector("lr-voice-picker");
  picker.catalog = voices;
  picker.addEventListener("lr-change", (e) => setVoice(e.detail.value));
  picker.addEventListener("lr-preview-request", (e) => {
    if (!e.detail.previewUrl) {
      e.preventDefault();
      playSample(e.detail.voiceId);
    }
  });
</script>
```

**Known gotchas:**

- Listbox options must not contain tab-focusable controls, so preview is accessible via the
  standalone `[part="preview-button"]` beside the trigger (previews the active option while open,
  else the committed value) — the per-row `[part="option-preview"]` icon is a pointer-only
  duplicate (`tabindex="-1"`, `aria-hidden="true"`).
- `catalog` must be homogeneous — the same shared `LyraCatalog<T>` constraint documented for
  `lr-model-select`.

**Additional API surface:**

- `--lr-voice-picker-max-inline-size` — The host's own width ceiling, previously a hard-wired
  literal. Set a length to retune it, or `none` to fill the container the way `lr-select` does.
  Default: `var(--lr-size-24rem)`.
- `--lr-voice-picker-trigger-min-height` — Trigger/combobox block-size floor, reading the shared
  form-control height ladder so retuning `--lr-theme-form-control-height-*` moves this control and
  every sibling field together. Default: `var(--lr-form-control-height)`.
- `--lr-voice-picker-trigger-height` — An _exact_ trigger/combobox height that both floors and caps
  the control, for pixel-matching a sibling field in the same toolbar row. Takes precedence over
  `--lr-voice-picker-trigger-min-height`. Unset by default.
- `--lr-voice-picker-trigger-padding` — Trigger/combobox padding shorthand. Default:
  `var(--lr-form-control-padding-block) var(--lr-form-control-padding-inline)`.
- `--lr-voice-picker-font-size` — Trigger/combobox text size. Default:
  `var(--lr-form-control-font-size)`.
- `--lr-voice-picker-expand-size` — Decorative chevron box size. Default:
  `var(--lr-size-1-75rem)`; compact `size` tiers reduce it, and `--lr-icon-button-size`
  bounds the rendered box.
- The `[part="preview-button"]` action follows whichever of those two names is in play, not just
  the exact height: `.control-row` is `align-items: stretch`, and stretch never applies to an item
  with a definite cross size, so an action that tracked only `--lr-voice-picker-trigger-height`
  would sit short and top-aligned beside a field whose floor had been raised. Its own WCAG
  hit-area floor (`--lr-icon-button-size`) still wins below that, so pinning a short field cannot
  shrink the action's hit area.
- `--lr-voice-picker-gap` — Gap between the field and preview action, and between trigger,
  combobox, and option children. Default: `var(--lr-space-xs)`.
- `--lr-voice-picker-radius` — Trigger, combobox, listbox, option, and preview-action corner radius.
  Default: `var(--lr-form-control-radius)`.
- `--lr-overlay-surface` — Shared floating-surface fill, on the listbox. Default:
  `var(--lr-color-surface-container-high)`.
- `--lr-overlay-border` — Shared floating-surface edge colour, on the listbox. Default:
  `var(--lr-color-border)` — the control tier, not the decorative `var(--lr-color-border-subtle)`
  floating panels default to, because the listbox belongs to the form control it opens from.
- `--lr-overlay-radius` — Shared floating-surface corner radius, reached only as the middle arm of
  `--lr-voice-picker-radius`, which still wins when set; left unset, the listbox keeps the
  component's own radius default.
- `--lr-overlay-shadow-anchored` — Elevation of the anchored listbox. Default: `var(--lr-shadow-m)`.
  None of the four is declared on `:host`, so one declaration on `:root` — or on any ancestor, to
  scope it — retints this listbox together with every other floating surface in the library.
- `--lr-positioning-strategy` — The listbox reads the same cascading `absolute`/`fixed` override
  documented on `<lr-popover>` each time it is positioned, falling back to its existing `fixed`
  default when no recognized value is set. `<lr-voice-picker>` has no per-instance
  `positioning-strategy` property; set the token on `:root`, a theme, or an ancestor to retune its
  listbox along with the other floating surfaces.
- `--lr-voice-picker-preview-active-border-color` — Active preview border. Default: `var(--lr-color-brand)`.
- `--lr-voice-picker-preview-active-color` — Active preview icon. Default: `var(--lr-color-brand)`.
- `--lr-voice-picker-trigger-border-color` — Resting trigger/combobox border color, independent of
  the open-state color below. Default: `var(--lr-color-border)`.
- `--lr-voice-picker-trigger-fill` — Resting trigger/combobox background. Default:
  `var(--lr-color-surface)`.
- `--lr-voice-picker-trigger-hover-border-color` — Trigger border color while the pointer is over
  it, or while it is pressed, independent of the resting border above. Default:
  `var(--lr-voice-picker-trigger-border-color)` (the resting border).
- `--lr-voice-picker-open-border-color` — Open trigger border color. Default: `var(--lr-color-brand)`.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` while the
  trigger or combobox is focused. One name for every field-shaped control in the library, so a halo
  is configured once instead of per component; additive to the existing focus outline. Default:
  `none`.
- `--lr-voice-picker-option-active-bg` — Active option fill. Default: `var(--lr-color-brand-quiet)`.
- `--lr-voice-picker-option-selected-border-color` — Selected option border. Default: `var(--lr-color-brand)`.
- `--lr-voice-picker-option-selected-color` — Selected option text. Default: `var(--lr-color-brand)`.
- `--lr-voice-picker-option-selected-bg` — Selected option fill. Default: `transparent`.
- `--lr-voice-picker-option-selected-font-weight` — Selected option label weight. Default: `var(--lr-font-weight-semibold)`.
- `--lr-voice-picker-option-synthetic-border-style` — Synthetic stale-value row border style. Default: `dashed`.
- `--lr-voice-picker-option-synthetic-border-color` — Synthetic stale-value row border color. Default: `var(--lr-color-border)`.
- `--lr-voice-picker-option-disabled-opacity` — Opacity of an option row whose catalog entry sets `disabled`. Default: `var(--lr-opacity-disabled)`.
- `--lr-voice-picker-option-synthetic-font-style` — Synthetic stale-value option-label font style. Default: `italic`.
- The preview button rests on `--lr-voice-picker-trigger-border-color` and `--lr-voice-picker-trigger-fill`, and takes `--lr-voice-picker-trigger-hover-border-color` on hover, so it follows the trigger beside it.
- `--lr-voice-picker-preview-hover-bg` — Preview hover fill. Default: `var(--lr-color-brand-quiet)`.
- `--lr-voice-picker-preview-hover-color` — Preview hover icon. Default: `var(--lr-color-brand)`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-agent-workspace`

Whitespace-only name overrides use the same fallback as an omitted name.

The built-in composer accepts `composerDisabled: boolean = false` (attribute `composer-disabled`). Generic control-state events of the built-in children (native `input` and `change`, `lr-change`, `lr-invalid`, disclosure `lr-toggle`/`lr-toggle-request`, `lr-show`/`lr-hide`) stop at the workspace boundary. Child intents such as `lr-load-more`, `lr-chunk-open`, `lr-claim-select`, `lr-citation-open`, `lr-citation-activate`, `lr-tool-activate`, `lr-tool-render-error`, clipboard and export events still bubble out of the host. Events from slotted content keep their normal propagation.

`headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`) sets the title level. Details headings use the next level up to six. Use `none` to omit heading semantics, or `label=""` to omit the visible title. Host `aria-labelledby` and `aria-describedby` name and describe the workspace region.

`--lr-agent-workspace-bg`, `--lr-agent-workspace-border-color`, `--lr-agent-workspace-radius` and `--lr-agent-workspace-padding` style the workspace frame.

Responsive, fully controlled shell for an AI conversation and its supporting run, tool, retrieval,
grounding, and context state: transcript + composer in the main pane, and a details pane composing
`lr-agent-run`, `lr-tool-timeline`, `lr-retrieval-results`, `lr-grounding-summary`, and
`lr-context-inspector`. Performs no network requests, model calls, retrieval, or persistence —
assign new data to the properties as the host receives updates.

`components/conversation/agent-workspace/agent-workspace-register.js` registers the conversation
shell and its ordinary message/composer children. Import the run, timeline, retrieval-results,
grounding-summary and context-inspector entries too when those panels can receive data. The default
entry registers each panel the first time the workspace has data for it.

For a text transcript with a bounded bundle, import this alternative once in the application:

```ts
import '@aceshooting/lyra-ui/components/conversation/agent-workspace/agent-workspace-core-register.js';
```

It registers the same `lr-agent-workspace` tag, with the same message identities, 500-message
window, slots, composer and lazy details panels. The built-in transcript renders each ordered text
part through `lr-markdown-core` and falls back to `message.text` when a message has no text parts.
Structured controls and reasoning parts require the standard entry or a slotted transcript.
Choose one workspace registration per custom element registry. The core entry omits the full
Markdown highlighter and rich message-parts renderer.

This is the single component that binds the most of the provider-neutral vocabulary exported from
`@aceshooting/lyra-ui/ai` at once; a host that already holds `ChatMessage[]`,
`AgentRun`, `RetrievalChunk[]`, `Citation[]`, and `GroundingAssessment` can wire this up with no
adapters.

**Properties (transcript):**

- `messages: ChatMessage[] = []` (attribute: false) — **`ChatMessage` from
  `@aceshooting/lyra-ui/ai`**: `{ id: string; role: ChatMessageRole; status?: ChatMessageStatus;
timestamp?: Date | string; text?: string; attachments?: DocumentRef[]; parts?: MessagePart[];
metadata?: Record<string, unknown> }`. Each entry renders as an `lr-chat-message` whose
  `role`/`status`/`timestamp` come straight across. A nonempty `parts` array renders in order through
  `lr-message-parts` and takes precedence over the legacy `text` shortcut; otherwise `text` renders
  as sanitized Markdown through `lr-markdown`. Replace the whole region with the `messages` slot for
  richer bodies. Within the admitted input tail, empty ids and later duplicates are omitted
  first-wins before the latest 500 valid identities are chosen. Host owns ordering, updates, and
  persistence
- `follow: boolean = true` (reflected) — forwarded to the internal `lr-chat-viewport`
- `unreadStartIndex: number | null = null` (attribute `unread-start-index`) — an index in the
  original assigned message array, translated into the retained rendered message window while
  preserving positions occupied by invalid or duplicate records

**Properties (details pane):**

- `run: AgentRun | null = null` (attribute: false) — **`AgentRun` from `@aceshooting/lyra-ui/ai`**:
  `{ id: string; status: AgentStatus; startedAt?: number; endedAt?: number; model?: string;
costEstimate?: number; steps: AgentStep[] }` (epoch-ms timestamps). `null` omits the run section
- `metrics: AgentRunMetric[] = []` (attribute: false) — `lr-agent-run`'s own
  `AgentRunMetric { id: string; label: string; value: string | number | bigint; format?: Intl.NumberFormatOptions; variant?: BadgeVariant }`.
  Numeric values use the effective locale.
- `runWithoutCancel: boolean = false` (attribute `run-without-cancel`) hides the run panel's Cancel action.
- `runWithoutRetry: boolean = false` (attribute `run-without-retry`) hides its Retry action.
- `tools: ToolTimelineEntry[] = []` (attribute: false) — `lr-tool-timeline`'s
  `ToolTimelineEntry extends ToolInvocation` (i.e. `{ id, name, args, status, result?, error? }` from
  `@aceshooting/lyra-ui/ai`) plus `{ startedAt?: number; endedAt?: number; retryCount?: number;
redactedFields?: string[]; needsApproval?: boolean; approved?: boolean }`
- `retrievalChunks: RetrievalChunk[] = []` (attribute: false) — **`RetrievalChunk` from
  `@aceshooting/lyra-ui/ai`**: `{ id, text, score, source: DocumentRef, metadata? }`, forwarded to
  `lr-retrieval-results`
- `selectedRetrievalChunkIds: string[] = []` (attribute: false) — controlled selection forwarded to
  `lr-retrieval-results.selectedChunkIds`
- `retrievalLoading: boolean = false` (attribute `retrieval-loading`), `retrievalHasMore: boolean =
false` (attribute `retrieval-has-more`), `retrievalErrorText: string = ''` (attribute
  `retrieval-error-text`, caller-supplied text) — all forwarded to `lr-retrieval-results`
- `groundingAssessment: GroundingAssessment | null = null` (attribute: false) — **`GroundingAssessment`
  from `@aceshooting/lyra-ui/ai`**: `{ supportedClaims, unsupportedClaims, coverage, confidence?,
warnings? }`
- `citations: Citation[] = []` (attribute: false) — **`Citation` from `@aceshooting/lyra-ui/ai`**,
  shown alongside the grounding summary
- `contextSegments: ContextInspectorSegment[] = []` (attribute: false) — `lr-context-inspector`'s
  `{ id: string; label: string; text: string; tokens: number; tone?: ContextMeterTone; citation?:
Citation; truncated?: boolean; omittedTokens?: number; redactions?: ContextInspectorRedaction[] }`
- `contextTotal: number = 0` (attribute `context-total`) — the overall context-window token budget
- `withoutDetails: boolean = false` (attribute `without-details`, reflected) — turns off the
  built-in details pane even when data is present.

**Properties (composer / chrome):**

- `withoutComposer: boolean = false` (attribute `without-composer`, reflected) — turns off the
  built-in plain-frame composer that renders when no `composer` slot is supplied. Its workspace-owned
  dock supplies the border and padding; a supplied `composer` slot keeps its own frame.
- `composerValue: string = ''` (attribute `composer-value`) — controlled composer value
- `composerStatus: ChatComposerStatus = 'idle'` (attribute `composer-status`) — `'idle' | 'sending' |
'streaming'`, `lr-chat-composer`'s own union; invalid values read as `idle` without rewriting the
  host attribute
- `composerPlaceholder?: string` (attribute `composer-placeholder`)
- `composerMinRows: number = 1` (attribute `composer-min-rows`), `composerMaxRows: number = 8`
  (attribute `composer-max-rows`)
- `composerSubmitDisabled: boolean = false` (`composer-submit-disabled`) gates Send while leaving
  editing and the busy Stop action available; `composerWithoutStop: boolean = false`
  (`composer-without-stop`) shows a disabled Send action instead of Stop while busy; and
  `composerWithoutEnterSubmit: boolean = false` (`composer-without-enter-submit`) makes plain Enter
  insert a newline.
- `composerReadOnly: boolean = false` (`composer-readonly`), `composerMinLength?: number`
  (`composer-minlength`) and `composerMaxLength?: number` (`composer-maxlength`) forward the native
  textarea's editing constraints.
- `composerSpellcheck: boolean = true` (`composer-spellcheck`; the attribute value `false` turns it off in any letter case),
  `composerAutocapitalize: string = ''` (`composer-autocapitalize`),
  `composerAutocorrect: boolean = true` (`composer-autocorrect`, accepts `off`/`false` writes),
  `composerWrap: 'hard' | 'soft' | 'off' = 'soft'` (`composer-wrap`),
  `composerAutocomplete: string = ''` (`composer-autocomplete`),
  `composerInputMode: string = ''` (`composer-inputmode`) and
  `composerEnterKeyHint: string = ''` (`composer-enterkeyhint`) forward native editing hints to the
  built-in composer. A slotted composer remains independently configured.
- `label?: string` — accessible name and visible heading; omission uses the localized default and an explicit empty string suppresses it
- `accessibleLabel: string | null = null` (attribute `aria-label`) — host-level accessible-name
  override for the internal `role="region"` root

**Events:**

- `lr-input` (`detail: { value: string }`) / `lr-submit` (`detail: { value: string }`) / `lr-stop`
  (`detail: null`) — forwarded from the built-in composer.
- `lr-message-retry` (`detail: { messageId: string }`) — a data-driven message's retry action.
- `lr-follow-change` (`detail: { following: boolean }`) — forwarded from the transcript viewport.
- `lr-retrieval-select` (`detail: RetrievalResultsSelectDetail` = `{ chunkIds: string[]; chunks:
RetrievalChunk[] }`) — forwarded from the built-in retrieval results.
- `lr-citation-select` (`detail: CitationSelectEventDetail` = `{ citation: Citation }`, from
  `@aceshooting/lyra-ui/ai`) — forwarded from the built-in grounding summary.
- `lr-tool-approval-decide-request` (`detail: ToolTimelineApprovalDetail` = `ToolApprovalEventDetail &
{ args?: unknown }` = `{ invocationId: string; approved: boolean; args?: unknown }`) — forwarded
  from the built-in tool timeline; `args` is present only on approval and may differ from what the
  entry originally proposed (the dialog's inline edit step). Call `preventDefault()` synchronously
  to hold the built-in dialog while persisting the decision.
- `lr-run-cancel` (`detail: { runId: string; reason?: string }`) / `lr-run-retry` (`detail: RetryEventDetail` =
  `{ attempt: number; messageId?: string }`, from `@aceshooting/lyra-ui/ai`) — forwarded from the
  built-in agent run. The distinct retry name prevents a rendered message or attachment retry from
  being mistaken for a whole-run retry.

The original `lr-link-activate` event from built-in Markdown bubbles through the workspace with
`detail: { href: string }`.

**Methods:** `finalizePendingApproval(): void` closes a vetoed approval in the built-in tool timeline
after persistence succeeds; `revertPendingApproval(): void` releases its pending state after a failed
save while retaining the open dialog and edited arguments for retry. Both forward to the built-in
timeline only and are no-ops when no timeline or pending decision exists, including when `details`
is replaced by a custom slot or `withoutDetails` is set. The host still owns `tools` updates.
These methods settle whichever approval is currently pending; an async host must discard stale
completions when it replaces the run or tools before persistence returns.

```ts
workspace.addEventListener('lr-tool-approval-decide-request', async (event) => {
  event.preventDefault();
  try {
    await persistDecision(event.detail);
    workspace.tools = applyDecision(workspace.tools, event.detail);
    workspace.finalizePendingApproval();
  } catch {
    workspace.revertPendingApproval();
  }
});
```

**Slots:** `messages` (replaces the data-driven transcript message list; assign ordinary messages
directly, or exactly one `lr-virtual-list` when the slot itself owns virtualization), `details` (replaces the
built-in run/tool/retrieval/grounding/context details pane while keeping the responsive shell),
`composer` (replaces the built-in plain-frame `lr-chat-composer`; supplied content keeps its own
frame), `header-actions` (model selection, settings, export controls).
Supplying `messages` or `details` suppresses evaluation and mounting of that region's built-in
fallback; removing the slot content restores it. Messages and tool calls retain a bounded newest
tail, while retrieval, context, and citation inputs retain a bounded prefix. Localized
`input-limit` notes disclose the original collection count when admission drops entries. Initial
and reconnect notices are quiet; a later changed omission is politely announced.

**CSS parts:** `base`, `header`, `heading`, `header-actions`, `body`, `conversation`, `viewport` (the
composed `lr-chat-viewport`), `messages`, `messages-empty`, `details`, `details-content`, `section`
(one run/tools/retrieval/grounding/context section), `section-heading`, `composer`,
`composer-input` (the composed `lr-chat-composer`), `message`, `input-limit` (original collection
admission-loss notes).

**Themeable custom properties:** `--lr-agent-workspace-radius`, `--lr-agent-workspace-bg`,
`--lr-agent-workspace-border-color`, and `--lr-agent-workspace-padding` style the workspace frame
(inheriting the radius, surface, subtle border, and zero padding fallbacks when unset), plus shared
tokens.

**Optional peer deps:** none of its own; the composed `lr-markdown` keeps its `marked`/`dompurify`
optional-peer fallback.

Every public data/value property is controlled: forwarded child intents bubble without mutating
`messages`, `composerValue`, selections, run state, or persistence-owned data inside the shell.

**Only the transcript scrolls.** `[part='base']` is a three-row grid — header, conversation,
composer — and only the middle row can shrink, so the composed `lr-chat-viewport` owns the
scrolling and the chrome rows stay put at their content size. The trade: give the workspace less
block-size than the chrome needs and the conversation row collapses to zero first, after which the
header or composer is clipped with no scrollbar. That takes unusually large slotted chrome — a very
tall `header-actions` toolbar, or a `composer` replacement much taller than the built-in one — and
the region that supplied it caps and scrolls itself through the public parts:

```css
lr-agent-workspace::part(header) {
  max-block-size: 4rem;
  overflow: auto;
}
```

The same applies to `::part(composer)`. Both declarations are needed: the cap keeps the grid track
inside the workspace, and `overflow` makes the capped region scrollable instead of spilling. No
component-owned custom property duplicates this, because a `::part()` rule from your tree already
wins over the shadow stylesheet regardless of specificity.

`streamingRender: MarkdownStreamingRender = 'plain'` (attribute `streaming-render`, not
reflected) forwards to each message's `lr-message-parts`. The legacy message text route is unchanged.

## `lr-message-parts`

Set `label` to name the message-part group. A non-empty host `aria-label` takes precedence (whitespace-only values fall through to `label`; an explicit empty value suppresses the default name). `.strings` forwards to built-in composed children. When `max-rendered-parts` hides earlier parts, `::part(window-notice)` displays a localized count and exposes the number in `data-omitted`. The Resume control accepts the shared `--lr-button-*` tokens and exposes the operable button through `::part(resume)`.

Ordered renderer for provider-neutral `MessagePart[]`: text, reasoning, tool call/result, citation,
attachment, data/widget, audio, and error parts can interleave without flattening stream order.
Built-in text and reasoning Markdown receives each part's `state === 'streaming'` hint and displays
accumulated plain text without parsing or highlighting by default. The `streaming-render` property
can opt those parts into progressive Markdown. Replacing that same-id part with `state: 'complete'`
parses and renders the final content.
Built-in reasoning, tool, citation, attachment, JSON, widget and retry-button renderers register
on first use. A localized loading placeholder is visible while the import is pending; a failed
import shows a localized error and emits `lr-render-error`. Text-only messages do not load those
renderer implementations. Audio uses the browser's native audio element. A custom `renderPart`
that replaces a part does not load that part's built-in renderer.
Citation badge ranks are precomputed in one linear pass per render, rather than rescanning and
allocating every preceding part for each citation in a citation-heavy or growing message.

Direction: built-in text and reasoning parts inherit `<lr-markdown>`'s code direction, so code reads
left-to-right inside a right-to-left document. `lr-message-parts` forwards no Markdown part, so that
nested code direction cannot be overridden from outside with `::part()`. In plain mode each text
and reasoning part uses its own first-strong text direction.

**Properties:** `parts: MessagePart[] = []` (attribute: false); `contentMode: MessagePartsContentMode =
'markdown'` (attribute `content-mode`, reflected) and `withoutReasoning: boolean = false` (attribute
`without-reasoning`, reflected) — omits reasoning parts;
`streamingRender: MarkdownStreamingRender = 'plain'` (attribute `streaming-render`, not reflected)
and `codeBlockHeader: boolean = false` (attribute `code-block-header`) — forwarded to built-in text
and reasoning Markdown parts while `contentMode="markdown"`. Progressive mode renders settled
blocks during a streaming part and preserves the `plain` fallback by default; the header adds the
source language label and localized copy action to built-in code blocks.
These settings do not replace the `MessagePart.state` lifecycle or affect `contentMode="plain"`.
The untrusted-content switches reach the same built-in Markdown parts, with `<lr-markdown>`'s own
defaults: `htmlMode: 'sanitize' | 'escape' | 'trusted' = 'sanitize'` (attribute `html-mode`),
`withoutImages: boolean = false` (attribute `without-images`), `linkTarget: string | null = '_blank'`
(attribute `link-target`), `linkSchemes?: string` (attribute `link-schemes`) and `maxHeight: string = ''`
(attribute `max-height`). For model-authored messages set `without-images` (and narrow
`link-schemes`) here instead of re-implementing text parts through `renderPart`:
`<lr-message-parts without-images link-schemes="https"></lr-message-parts>`.
`maxRenderedParts: number = 0` (attribute `max-rendered-parts`) — `0` (the default) renders every
part, unbounded, matching every prior release; a positive value windows rendering to the newest N
parts without touching the host's `parts` data. Citation ranks are unaffected by the window: they
are still derived from the full sequence first, in the same linear prepass, so a badge's number
stays stable even once an earlier citation rolls out of the rendered window. Opt in for a message
that can grow an unusually large number of interleaved parts (e.g. a long agentic run with many
tool-call/tool-result pairs), where unbounded live DOM can visibly stall the main thread.
`renderPart?: MessagePartRenderer` (attribute: false) — returning `undefined` for a part delegates
it to the built-in renderer, keeping every built-in affordance intact; any other return fully
replaces that part's built-in rendering, including every interactive affordance the built-in
renderer would otherwise wire up for it (the `error` part's retry button's `lr-part-retry`, a
`citation` part's activation `lr-citation-select`, and the composed `<lr-tool-call-chip>`/
`<lr-tool-result-view>`/`<lr-attachment-chip>`/`<lr-widget-renderer>` children's own events) — a
host overriding an interactive part type must reimplement whatever of that interaction it still
wants; `label?: string` (sets the group's accessible name, overridden by a host `aria-label` and
suppressed by an explicit empty string);
`toolDisplay: MessagePartsToolDisplay = 'chip'` (attribute `tool-display`, reflected, including the
default — every instance carries `tool-display="chip"` until set, like `content-mode="markdown"`).
`renderPart` is called exactly once per rendered part, in order, in both tool displays, and its
output is the host's own: it is never masked by `redactedFields`. A `renderPart` that throws falls back to the built-in rendering of that part.

`widgetRegistry: LyraWidgetTypeRegistry = DEFAULT_WIDGET_TYPE_REGISTRY` (property only) forwards
an immutable registry created by `createWidgetTypeRegistry()` to every built-in widget part.
`widgetBindingState?: unknown` (property only) forwards explicit controlled state; `null` is a real
value. This state takes a bounded, clone-owned snapshot on assignment. Handle
`lr-widget-state-change` and reassign the next state yourself. Parts share this state, so their
JSON Pointer bindings must refer to the intended host-owned paths. Registry entries only describe
allowed types: applications must still register custom mapped components using granular imports.
Widget documents are cached by the unique part id and their bounded snapshot content. Unrelated
text writes preserve the existing widget document, while a changed widget root invalidates it.
Removing a part, windowing it out, or disconnecting releases its cached document. This cache does
not change widget-v2 validation, identity rejection, or controlled-state ownership.


Unsupported direct or `content-mode` attribute values normalize and reflect as `markdown`;
unsupported `tool-display` values normalize and reflect as `chip`.

**Interruption.** `MessagePartState` also accepts `interrupted`, with optional
`interruption: { resumable: boolean; reason?: string }`. The accumulated content stays visible,
alongside localized interruption text and the host-provided reason. A resumable interrupted part
shows a resume button that emits controlled `lr-part-resume` (`{ part }`, clone-owned snapshot,
bubbling and composed). It does not mutate the part or reconnect. `disabled: boolean = false`
disables built-in retry and resume actions; custom renderers own their controls. Custom rendering
replaces interruption controls too. An interrupted tool result remains a separate visible part in
block display so its interruption and resume action stay reachable.

**Tool display.** `MessagePartsToolDisplay = 'chip' | 'block'` (exported from the class module).
`chip` (the default, unchanged) renders a `tool-call` part as `<lr-tool-call-chip>` and a
`tool-result` part as a separate `<lr-tool-result-view>`. `tool-display="block"` renders each
`tool-call` through one collapsed `<lr-tool-call-block>` (header `Used web_search`, status glyph,
duration; expanding shows arguments, error and result in place) and pairs it with its result:

- The first rendered, non-custom `tool-call` per non-blank `invocation.id` pairs with the first
  rendered, non-custom `tool-result` whose `invocationId` matches, wherever that result sits in the
  window (a result before its call still folds into the call's position). The folded result part
  renders nothing — no wrapper — but still counts toward `max-rendered-parts`.
- Everything else renders as in chip display: unpaired results, a result whose call is outside the
  rendered window, duplicate results after the first, and custom-rendered calls or results. A
  second call part with the same invocation id renders its own unpaired block.
- The block binds `name`, `displayName`, `callId` and `args` from the invocation, and `redactedFields` from the
  invocation-level paths described under redaction below; `result` from
  the paired part (else `invocation.result`); `error` from the paired part when it carries one (else
  `invocation.error`); and `durationMs = endedAt - startedAt` when both are set (else no duration).
  `expanded` is never bound, so a user-expanded block stays open across `parts` updates.
- Block status, first match wins: invocation `denied` → `denied`; invocation `incomplete` (a call
  that ended without a result, 21.1.0) → `incomplete`, whatever result part is paired; invocation
  `error` or a paired error result → `error`; a paired result still `streaming` → `running`; any paired result →
  `success`; otherwise the invocation's own status (an unknown value → `pending`), so a call still
  waiting on its result keeps showing `pending`/`running`.
- The tool-call wrapper stretches to the message width in block display.

**Display name in both displays** (21.1.0). An invocation's `displayName` (the application's own,
already-translated tool label) is bound to the chip's or the block's `displayName`, so the visible
and announced tool name is the translated one while `name` still selects the result renderer and
is still what `lr-tool-call-chip-select` and `lr-render-error` report. A non-string value is not
forwarded.

**Redaction in both displays.** An invocation's `redactedFields` (dotted paths rooted at
`args`/`result`/`error`, see `<lr-tool-call-block>`) masks every built-in rendering of its payload
with the localized `Value hidden`: in block display the block's details; in chip display, and for
unfolded results in block display, the chip's `summary` (the invocation error) and a standalone
result part's result and error text. The paths come from the first `tool-call` part for that
invocation id in the full `parts` sequence — for blocks too — so a windowed-out call still masks its
standalone result, and a later call part for the same id cannot unmask what the first one hid. With no `redactedFields` anywhere, nothing is cloned and every binding receives the
original reference.

`MessagePartRenderer = (part: MessagePart, index: number) => unknown`; `MessagePartsToolDisplay =
'chip' | 'block'`; `MessagePart` and its discriminated part shapes come from the
`@aceshooting/lyra-ui/ai` subpath. `MessagePartsToolDisplay` is exported from the component module
(`@aceshooting/lyra-ui/components/lr-message-parts.js`, or the side-effect-free
`message-parts.class.js`); it is not a package-root export. `MarkdownStreamingRenderMode = 'plain' | 'progressive'` is exported from the `lr-markdown` and
`lr-markdown-core` component modules. Tool results are a strict
success/error union: a success has `result` and cannot have `error`; an error has `error` and may
retain partial `result`. Audio is a single `{ type: 'audio'; src?; transcript?; mimeType? }` part,
and data parts carry exactly one of `data` or `widget`. Empty ids and later duplicate occurrences
are ignored so each rendered identity and announcement remains unambiguous.

**Events:** `lr-citation-select` (`{ citation }`), `lr-part-retry` (`{ part }`), `lr-part-resume` (`{ part }`). Composed child
events pass through unchanged: `lr-anchor-result`, `lr-citation-open`, `lr-copy`, `lr-copy-error`,
`lr-highlight-activate`, `lr-link-activate`, `lr-preview-request`, `lr-remove`, `lr-render-error`, `lr-retry`,
`lr-search-change`, `lr-text-select`, the cancelable `lr-toggle-request` and committed `lr-toggle`
(from reasoning panels and tool-call blocks), `lr-tool-call-chip-select`, `lr-widget-action`,
and `lr-widget-state-change`.
In block display, `lr-toggle` also arrives from tool-call blocks (`{ expanded, callId }`) and
`lr-render-error` from an expanded block carries `callId`; `lr-tool-call-chip-select` is not
emitted. Tool errors are never announced; only `error` parts are.

**CSS parts:** `window-notice` (count of omitted items), `base`, `part`, `part-streaming`, `part-interrupted`, `interruption`, `resume`, `text`, `reasoning`, `tool-call`, `tool-result`,
`tool-result-error`, `citation`, `attachment`, `data`, `audio`, `audio-control`,
`audio-transcript`, `error`, `retry`. Block display forwards five block parts:
`tool-block-header`, `tool-block-body`, `tool-block-args`, `tool-block-result`,
`tool-block-error`.

**Themeable custom properties:** `--lr-message-parts-streaming-color` (default
`var(--lr-color-text-quiet)`) controls a streaming wrapper's inherited text color.
`--lr-message-parts-audio-transcript-color` (default `var(--lr-color-text-quiet)`) controls an
audio transcript's text color. Error parts have separate
`--lr-message-parts-error-border-color` (default `var(--lr-color-danger)`),
`--lr-message-parts-error-bg` (default `var(--lr-color-danger-quiet)`), and
`--lr-message-parts-error-color` (default `var(--lr-color-danger)`) hooks. All five are inline
fallbacks, so setting one on an ancestor rethemes only that state longhand.

**Slots:** none. **Optional peer deps:** those of composed content only: Markdown can use
`marked`/`dompurify`, and code content can use `shiki`; every composed primitive retains its own
fallback.

Error parts remain ordinary visible content. After the initial baseline, each newly added error-part
`id` is also appended through the shared assertive light-DOM announcement sink, using the caller's
message or the localized fallback. Existing history and reconnect renders stay silent; removing an
error id and later adding it again creates a new announcement.

```ts
import "@aceshooting/lyra-ui/components/lr-message-parts.js";
```

```html
<lr-message-parts
  tool-display="block"
  streaming-render="progressive"
  code-block-header
></lr-message-parts>
```

**Additional API surface:**

- `lr-anchor-result` event — Passthrough from rendered Markdown.
- `lr-citation-open` event — Passthrough from a rendered citation's full-preview action.
- `lr-copy` event — Passthrough from rendered JSON content or a Markdown code-block header.
- `lr-copy-error` event — Passthrough from rendered JSON content or a Markdown code-block header.
- `lr-highlight-activate` event — Passthrough from rendered Markdown.
- `lr-link-activate` event — Passthrough from rendered Markdown.
- `lr-preview-request` event — Passthrough from a rendered attachment. Not cancelable.
- `lr-remove` event — Passthrough from a rendered attachment.
- `lr-render-error` event — Passthrough from rendered Markdown, tool-result, or widget content, or
  tool-call block (`callId` included).
- `lr-retry` event — Passthrough from a rendered attachment.
- `lr-search-change` event — Passthrough from rendered JSON content.
- `lr-text-select` event — Passthrough from rendered Markdown.
- `lr-toggle-request` event — Cancelable passthrough from a rendered reasoning panel or tool-call
  block, before its header activation commits.
- `lr-toggle` event — Passthrough from a rendered reasoning panel or tool-call block.
- `lr-tool-call-chip-select` event — Passthrough from a rendered tool-call chip.
- `lr-widget-action` event — Passthrough from a rendered declarative widget.
- `lr-widget-state-change` event — Passthrough from a rendered controlled widget.

`codeBlockHeader: boolean = false` (attribute `code-block-header`) forwards to both built-in
text and reasoning Markdown elements. A custom `renderPart` replaces the built-in renderer and
its header. `lr-copy-error` passes through the immutable failed clipboard outcome.

## `lr-prompt-input`

Whitespace-only name overrides use the same fallback as an omitted name.

In `readonly` mode the built-in pickers and prompt queue preserve their values; the source picker stays inspectable (search, folder expansion, and keyboard navigation remain usable) while blocking selection changes. Queue pagination and attachment previews remain available. When entering `readonly` hides the focused queue action, focus moves to the queue; when it hides the focused attachment button, focus moves to the editor.

An omitted attachment, attachment capability, source, selected source ID or queue item shows the localized `promptInputCollectionLimit` notice. Moving the caret away from a pending suggestion dismisses the popup without editing the draft. When a suggestion is inserted, the caret moves after it unless an event listener changes the textarea selection.

The composed prompt surface: chat composer, attachment controls/chips, model and voice pickers,
retrieval-source scope, mention/slash-command popup, and queued follow-up prompts. It performs no
upload, retrieval, or model call. It is deliberately not form-associated: the complete interaction
state includes attachments, source scope, model, voice, and queued turns rather than one successful
string form entry. Observe `lr-input` for controlled text and handle `lr-submit` as the submission
request. `label` names the prompt section; it is not generic field chrome.

`components/conversation/prompt-input/prompt-input-register.js` registers the composer and
attachments only. Import the model-select, voice-picker, source-picker, prompt-queue and
mention-popover entries when their corresponding data can be supplied (`mentionItems` and
`commandItems` need `components/lr-mention-popover.js`). The default entry registers those four and the
mention popover the first time `modelCatalog`, `voiceCatalog`, `sources`, `queue`, `mentionItems` or
`commandItems` renders them; `updateComplete` waits for that
registration.

**Properties:** `value: string = ''`; `status: 'idle' | 'sending' | 'streaming' = 'idle'`;
`placeholder: string = ''`; `disabled: boolean = false` (reflected); `readOnly: boolean = false`
(attribute `readonly`, reflected); `minLength?: number` (attribute `minlength`) and
`maxLength?: number` (attribute `maxlength`);
`withoutEnterSubmit: boolean = false` (attribute `without-enter-submit`);
`submitDisabled: boolean = false` (attribute `submit-disabled`), `withoutStop: boolean = false`
(attribute `without-stop`), `minRows: number = 1` (attribute `min-rows`) and `maxRows: number = 8`
(attribute `max-rows`), `frame: 'card' | 'plain' = 'card'` and `actionsLayout: 'inline' | 'stacked' | 'below' = 'inline'`
(attribute `actions-layout`) forward to the composed `lr-chat-composer` with its semantics.
`toolbarPlacement: ChatComposerToolbarPlacement = 'above'` (attribute `toolbar-placement`) forwards
`'above' | 'actions'` to that composer; `'actions'` takes effect with `actions-layout="below"`.
`toolbarAlign: ChatComposerToolbarAlign = 'start'` (attribute `toolbar-align`) forwards
`'start' | 'end'`; `'end'` places the bottom toolbar beside the composer's end actions.
A slotted `toolbar` child is forwarded to the composer's `toolbar` slot. The separate data-driven
model, voice and source controls remain above the composer regardless of toolbar placement;
`spellcheck: boolean = true` (string-aware true-default converter), `autocapitalize: string = ''`,
`autocorrect: boolean = true` (legacy string writes `'off'`/`'false'` normalize to `false`),
`wrap: 'hard' | 'soft' | 'off' = 'soft'`,
`autocomplete: string = ''`, `inputMode: string = ''` (attribute `inputmode`), and
`enterKeyHint: string = ''` (attribute `enterkeyhint`) forward unchanged to the composed native
textarea; empty string hints preserve the browser default.
Invalid `status` values read as `idle` without rewriting the host attribute.
`attachments: readonly LyraPromptInputAttachment[] = []` — `attachmentId` must be nonempty and
unique; malformed rows and later duplicates are omitted first-wins before rendering and attachment
events, and surviving chips reconcile by `attachmentId`. `attachmentCapabilities: readonly
LyraAttachmentCapability[] = ['files', 'image', 'audio']`, `mentionItems: readonly LyraPromptSuggestion[] =
[]`, `commandItems: readonly LyraPromptSuggestion[] = []`,
`modelCatalog?: LyraCatalog<LyraModelCatalogEntry>`,
`voiceCatalog?: LyraCatalog<LyraVoiceCatalogEntry>`,
`sources: readonly LyraSourceEntry[] = []`, `selectedSourceIds: readonly string[] = []`, and `queue:
readonly PromptQueueItem[] = []` (all attribute: false); `model: string = ''`; `voice: string = ''`;
`label?: string` — accessible name for the prompt section. Omitting it localizes the default
`promptInputLabel` message; an explicit empty string suppresses that default and renders no label.
`accessibleLabel: string | null = null` (attribute `aria-label`) — wins over `label` and the
localized default. A host `aria-describedby` describes the composed textarea.
Source roots and queued prompts require unique nonblank `id` values; malformed rows and later
duplicates are omitted first-wins before section gating and child forwarding, with queued rows
validated before deduplication. Selected source ids
use the same unique nonblank projection. A pick in the built-in model, voice or source picker
writes `model`, `voice` or `selectedSourceIds` before its change event, so a host rejects it by
reassigning the previous value.

Every array-valued property above is a bounded, frozen readonly snapshot, including
nested source children and queued attachments; `queue` preserves each admitted row's opaque
`metadata` identity while copying its closed schema once. Mutating a previously assigned collection has no
effect; create and reassign a new array after changes.

The outer snapshot can omit `modelCatalog`, `voiceCatalog`, `mentionItems`, or `commandItems`
before the corresponding child reaches its own input ceiling. The prompt's `part="limit"` uses
`promptInputInputLimit` to disclose that original assignment loss, including when no valid child
catalog remains to render. Rebinding a retained snapshot preserves the notice; a fresh input below
the limit clears it. Initial mounting and reconnecting are quiet; later changed input loss is
politely announced.

`LyraPromptSuggestion` extends `LyraMentionItem { suggestionId, label, description?, icon?, disabled? }`
with optional `insertText` (defaults to `label`). The selected occurrence's original, pre-filter `index`
is preserved in the event detail. `LyraPromptInputAttachment` replaces `DocumentRef.id` with
`attachmentId` and adds `file?`, `bytes?`, `status?: 'pending' | 'uploading' | 'error' | 'success'`,
and numeric `progress?`.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the composed chat input;
`select()` selects its native text surface. `click()` is inert while disabled. `input:
HTMLTextAreaElement | null`, `selectionStart: number | null`, `selectionEnd: number | null`, and
`selectionDirection: ChatComposerSelectionDirection | null` mirror the composed textarea.
`setSelectionRange(start, end, direction?)` and overloaded
`setRangeText(replacement[, start, end, selectMode])` use the same native range-editing contract;
`setRangeText()` synchronizes outer `value` without emitting `lr-input`. Selection and range calls
are no-ops before the textarea has rendered.

**Events:** native `input`, `change`, `focus`, and `blur` are each relayed once from the primary
textarea, paired with `lr-input` and `lr-change`; `lr-submit` (`{ value }`),
`lr-stop` (`null`), `lr-mention-select` (`{ suggestionId, index, label, trigger }`),
`lr-attachments-add` (`lr-attachment-trigger`'s `lr-files` detail: `{ capability, files, rejected,
remainingFiles, remainingTotalSize }`), `lr-attachment-remove` (`{ attachmentId }`),
`lr-model-change`/`lr-voice-change`
(`{ value, inCatalog }`), `lr-sources-change` (`{ selectedSourceIds }`), `lr-queue-change`
(`{ items, reason, itemId }`), `lr-send-now` (`{ item }`), `lr-camera-request`,
`lr-audio-request`, `lr-attachment-retry` (`{ attachmentId }`), and cancelable
`lr-attachment-preview-request` (`{ attachmentId, name, mimeType, src }`). Child events are stopped
and re-emitted from `lr-prompt-input`; the embedded model, voice and source pickers' own `lr-input`,
`lr-change-request`, `lr-selection-change-request` and popup lifecycle events stay inside it; all composed interactions are suppressed while `disabled`,
including a child event dispatched in the same turn that disables the host. The one deliberate
exception is the built-in voice picker's preview pair: its cancelable `lr-preview-request`
(`{ voiceId, previewUrl? }`) and `lr-preview-change` (`{ voiceId }`) reach the host unchanged, so a
host can play its own TTS preview (call `preventDefault()`) for catalog entries without a
`previewUrl`, including plain-string catalogs.

**Slots:** `controls`; `toolbar` (forwarded to the composer's `toolbar` slot); `start` (attachment-control content before the textarea); `chips`; `end`
(custom send/stop action); and `footer`. `start` replaces the default attachment trigger and `end`
replaces the built-in composer action.

**CSS parts:** `base`, `controls`, `sources`, `sources-summary`, `source-picker`, `queue`,
`composer`, `start`, `chips`, `footer`, `limit` (outer suggestion or catalog input-loss notice).

**Themeable custom properties:** `--lr-prompt-input-control-width` (default `var(--lr-size-12rem)`) is
the preferred width of each generated model, voice, and source control before wrapping.

An open mention or command popup remains open only while focus is in the primary textarea or that
popup; moving focus to another prompt control or outside closes it. Arrow keys move focus to the
active option. Enter or Tab accepting an option is handled before textarea submission. Escape
restores the textarea's prior ARIA and selection. If the popup closes, becomes unavailable, or its
input/items change before focus moves, no move occurs. Empty `chips` and `footer` wrappers are not rendered, so an absent optional region cannot
create phantom spacing.

**Optional peer deps:** none of its own.

```ts
import "@aceshooting/lyra-ui/components/lr-prompt-input.js";
```

## `lr-prompt-queue`

Whitespace-only name overrides use the same fallback as an omitted name.

Host `aria-labelledby` and `aria-describedby` name and describe the queue region. `--lr-prompt-queue-bg`, `--lr-prompt-queue-border-color`, `--lr-prompt-queue-radius` and `--lr-prompt-queue-padding` style each queued item.

Controlled editable queue of follow-up turns. Reordering, editing, and removal emit a complete
proposed queue; send-now emits the complete selected item.
Admission inspects at most 10,000 item positions and 10,000 attachment positions across one
assignment, including invalid positions. Internal pages contain at most 20 rows, with localized
first/previous/next/last controls reaching every admitted item. Each row previews at most 50
retained attachment names. Separate notices distinguish input loss from the attachment preview.

When a focused row action requests removal and the host applies the proposed queue, focus moves to
the equivalent action on the nearest surviving row. If the queue becomes empty, its stable region
receives focus. Removing an unfocused row does not move focus. An accepted Move up/down keeps focus on
the moved row's action, or its nearest enabled action once that one is disabled at the queue's edge.
Once the host applies a requested move or removal, the outcome is announced politely through the
shared live region: the new position (`reorderItemMoved`) or the removal and remaining count
(`promptQueueItemRemoved`). A host that rejects or reshapes the request is not announced.

**Properties:** `items: readonly PromptQueueItem[] = []` (attribute: false); `readonly: boolean = false`
(reflected) — renders each queued prompt as read-only text instead of an editor;
`disabled: boolean = false` (reflected);
`label?: string`; `accessibleLabel: string | null = null` (attribute `aria-label`);
`headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — the visible label's heading
level; `'none'` renders it as plain text.
`PromptQueueItem = { id: string; value: string; attachments?: readonly DocumentRef[]; createdAt?: number;
metadata?: Record<string, unknown> }`.

Item ids are occurrence identities. Empty ids and later duplicates are ignored before rendering or
proposing a mutation, preserving one unambiguous `itemId`. Attachment names render visibly for both
editable and read-only rows; the host `label` is also the visible queue heading. Omitting `label`
localizes the default `promptQueueLabel` message; an explicit empty string suppresses that default
and renders no heading element at all (`accessibleLabel` still overrides the region's accessible name
independently).

Supported item and attachment fields are read once when `items` is assigned; create and reassign a
new collection after changes, because changing an assigned record or reassigning the same mutated
array does not update the view. Rows or attachments without valid direct data are ignored. Duplicate IDs are resolved
after validation, so the first valid item wins. `metadata` is opaque and retains identity in
proposed queue/send-now payloads. Proposals contain the complete admitted queue in a frozen array;
unchanged frozen exported rows and attachment arrays are reused, including after the host accepts
a proposal. Send-now includes all retained attachments and the currently visible editor draft, even
while the host defers applying the edit proposal. In read-only mode it sends the displayed
controlled value. Draft text survives page navigation.

**Events:** `lr-queue-change` (`PromptQueueChangeDetail = { items, reason, itemId }`, with
`reason: 'edit' | 'remove' | 'reorder'`), `lr-send-now` (`{ item }`). The queue is controlled:
these events propose complete next values without mutating `items`.

**CSS parts:** `base`, `heading`, `list`, `item`, `value`, `editor`, `attachments`, `attachment`,
`actions`, `action`, `empty`, `input-limit`, `attachment-limit`, `pagination`, `page-status`,
`page-button`. Each `attachments` list is named `Attachments` for a single queued prompt and
`Attachments for prompt {index}` (`promptQueueItemAttachments`) while several are queued. Initial input-limit notes are quiet; later changed omissions and user page changes
are politely announced.

**Slots:** none. **Themeable custom properties:** `--lr-prompt-queue-bg` (default `var(--lr-color-surface)`),
`--lr-prompt-queue-border-color` (default `var(--lr-color-border-subtle)`),
`--lr-prompt-queue-radius` (default `var(--lr-radius)`), and `--lr-prompt-queue-padding` (default
`var(--lr-space-xs)`) style each queued item. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-prompt-queue.js";
```

## `lr-selection-toolbar`

Whitespace-only name overrides use the same fallback as an omitted name.

Copy announces its localized result. When two actions overlap, only the latest activation can update feedback or emit its completion events.

Nonmodal, Escape-dismissible text-selection toolbar carrying selected text plus a format-neutral
`DocumentLocator` into ask, quote, cite, and copy actions. The toolbar is positioned in viewport
coordinates; inside a transformed, filtered or contained ancestor (a per-message toolbar in a
virtualized transcript row) it is shown in the browser top layer where the native Popover API
exists, so it stays aligned with the selection and unclipped.

**Properties:** `open: boolean = false` (reflected); `text: string = ''`;
clone-owned `anchor: DocumentLocator | null = null`, `rect: DOMRectReadOnly | null = null`, and
clone-owned `actions: readonly SelectionAction[] = ['ask', 'quote', 'cite', 'copy']` (attribute: false);
`label?: string` — accessible name for the toolbar. Omitting it localizes the default
`selectionToolbarLabel` message; an explicit empty string suppresses that default and renders no
label. `accessibleLabel: string | null = null` (attribute `aria-label`) — wins over `label` and
the localized default.
`SelectionAction = 'ask' | 'quote' | 'cite' | 'copy'`. Duplicate built-in names are omitted
first-wins before rendering, roving focus, and action events. The anchor (including any path) and
actions are bounded frozen snapshots; reassign a new record or array after changes.

When a controlled `actions` refresh replaces the focused action, focus follows the same action id
through reordering, otherwise moves to the nearest surviving action, or to the stable toolbar when
the action set becomes empty. The same repair applies when a slotted action is removed or becomes
disabled, hidden, inert, `aria-disabled`, or no longer actionable. Availability and `tabindex`
changes are observed live, stale stops are cleared, and a newer focus destination is never
overridden. Observation is rebound to the current document realm when the toolbar is adopted.

**Events:** `lr-selection-action` (`SelectionActionDetail = { action, text, anchor }`);
`lr-dismiss` (`null`, Escape); `lr-copy` (frozen `{ ok: true, text }`, only after the clipboard
write fulfills); and, on failure, `lr-error` (`null`) plus frozen `lr-copy-error`
(`{ ok: false, text, reason, error }`). A failed copy does not emit the action event.
Detaching and later reinserting the same open instance re-establishes positioning, the top-layer
escape and Escape ownership, including a synchronous reparent and a detach that lasts past an
event-loop turn.

**CSS parts:** `toolbar`, `action`, `action-ask`, `action-quote`, `action-cite`, `action-copy`.

The four built-in actions are the shipped set, and `actions` only reorders or subsets them. A
product-specific fifth action ("translate", "define", "search web") goes in the `actions` slot
instead: slotted elements render after the built-ins **inside** the same `role="toolbar"` element
and join the same roving-tabindex group (Home/End/Arrow, RTL-mirrored; keys a slotted control
already handled, caret keys in a text field and items of a slotted menu or listbox are left to that
control), so adding one does not mean
reimplementing the toolbar's positioning, keyboard, and dismissal behavior. A slotted action brings
its own accessible name and click handling; this component only manages its tab stop, and re-derives
the group whenever the slot's assigned elements change. The group resolves actual composed action
targets through open shadow roots and forwarding slots; decorative wrappers are not accepted as
stops, while multiple actionable descendants remain independently arrow-reachable. Keyboard
movement starts from the action that received the event rather than stale controlled state.

`rect` is the sole public positioning input. Internal computed coordinates are intentionally
private so controlled rect updates cannot be silently overridden by stale authored CSS. The toolbar
repositions itself only for viewport resizes: reassign `rect` on `selectionchange` and whenever the
document or a scrolling ancestor (such as an `lr-chat-viewport` transcript) scrolls.
**Themeable custom properties:** `--lr-selection-toolbar-placement-gap` (default
`var(--lr-space-s)`) is the non-negative distance from the selection and from viewport edges while
the toolbar avoids collisions. It accepts unitless pixel values, `px`, `rem`, and `em` values, and
CSS length math (`calc()`, `min()`, `max()`, `clamp()`) resolved in its live theme scope. Percentages
have no placement-gap basis. Invalid values fall back to the default and negative values clamp to
`0`. Collision math uses the active
`visualViewport` bounds and offsets when available, including after visual-viewport changes.

The toolbar is a floating surface and paints from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border-subtle)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.

**Slots:** `actions` — extra actions rendered after the built-in ask/quote/cite/copy buttons,
inside the same `role="toolbar"` element and roving-tabindex group. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-selection-toolbar.js";
```

## `lr-realtime-session`

Whitespace-only name overrides use the same fallback as an omitted name.

Set `disabled` to disable the built-in session actions and capture. The `lr-mute-change` event requests a new mute state. Assign `muted` to apply it.
Supply `.captureOptions` with `mode`, `deviceId`, `mimeType`, `timesliceMs`, `streamOnly`, `levelEvents`, `maxDurationMs`, `withoutTimer` or `audioConstraints`.
Set `streamOnly: true` with a positive `timesliceMs` when chunks go to a transport during a long take: the recorder then keeps no copy, and `lr-record-stop` carries an empty Blob.
Supply `.transcriptOptions` with `follow`, `withTimestamps`, `formatTimestamp` or `maxRenderedEntries`. Replace either object to update its options. Omitted members use the child control’s defaults, except `levelEvents`, which defaults to `true` so `lr-level` keeps reaching the session; set it to `false` to stop level sampling.

Host `aria-labelledby` and `aria-describedby` name and describe the session region. The built-in capture control supports click-only start and stop in hold mode.

Provider-neutral realtime voice shell composing connection state, `lr-audio-visualizer`,
`lr-push-to-talk`, and `lr-transcript-feed`. Transport/authentication/playback remain host-owned.
When the shell's own admission drops older entries, its `input-limit` note reports the original
assigned count and retained count. The child transcript's smaller rendered window remains a
separate limit. Initial and reconnect notes are quiet; later changed omissions are politely
announced.

**Properties:** `state: RealtimeConnectionState = 'disconnected'` (reflected), where the closed set
is `'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'`; `voiceState:
AudioVisualizerState = 'idle'` (attribute `voice-state`); `level: number | null = null` (finite,
clamped by the composed visualizer); `stream: MediaStream | null = null`; `sessionId: string = ''`
(attribute `session-id`) — forwarded to the transcript feed so changing sessions resets finalized
entry announcement identity; `entries: LyraTranscriptEntry[] = []` (attribute: false);
`muted: boolean = false` (reflected);
`withoutCapture: boolean = false` (attribute `without-capture`, reflected) — hides native
push-to-talk capture and cancels a take in progress with `lr-record-cancel`; `label?: string` — accessible name for the session shell. Omitting it localizes the
default `realtimeSessionLabel` message; an explicit empty string suppresses that default and
renders no label. Invalid attribute or direct-property values for `state` and
`voiceState` normalize to their safe defaults (`'disconnected'` and `'idle'`) through the same
closed-set converter.

When a state transition removes a focused session action, focus moves to the replacement
connect/disconnect action. Setting `withoutCapture` applies that handoff only when the
capture control owned focus; a surviving built-in, slotted, or external focus destination is not
moved.

**Events:** session intents are `lr-connect`, `lr-disconnect`, `lr-mute-change` (`{ muted }`), and
`lr-interrupt`. The composed capture's complete public event surface bubbles through unchanged and
is also included in `LyraRealtimeSessionEventMap`: `lr-record-start` (`{ stream }`),
`lr-record-chunk` (`{ blob }`), `lr-record-stop` (`{ blob, durationMs }`), `lr-record-cancel` (no
detail), `lr-record-error` (`{ error }`), `lr-level` (`{ level }`), and
`lr-record-state-change` (`{ state }`). These are the child's original bubbling/composed events rather than
parent re-emissions;
normal Shadow DOM retargeting means a listener outside the session observes the session as `target`.
The composed transcript's internal `lr-follow-change` event is contained and is not part of this
session shell's public event surface.

**CSS parts:** `base`, `header`, `status`, `activity`, `controls`, `connect`, `disconnect`, `mute`,
`interrupt`, `capture`, `transcript`, `error`, `input-limit`.

Visible status and error text remain ordinary, non-live content. After the initial baseline,
non-error `state` transitions are appended to the shared polite light-DOM announcement sink and a
transition to `error` uses the shared assertive sink instead. Initial and reconnect renders stay
silent, and sinks follow the component's `ownerDocument` when it is adopted.

**Slots:** `controls` — provider-specific actions appended to the built-in session controls.
**Optional peer deps:** none. Transport, credentials, capture permission, and media playback
remain host-owned.

```ts
import "@aceshooting/lyra-ui/components/lr-realtime-session.js";
```

## Consumer integration notes

- **Markdown:** GFM task checkboxes stay disabled. When a checkbox has nonblank primary inline
  text, that primary inline text names the checkbox; nested-list text is excluded and an otherwise blank
  task receives no invented label. For an intercepted internal link that overlaps a highlight,
  `lr-highlight-activate` fires before `lr-link-activate` for pointer and Enter activation;
  external links keep their native navigation.
- **Catalog controls:** `lr-model-select` and `lr-voice-picker` reflect `readonly`. It blocks user
  typing and catalog commits without disabling focus, popup navigation, selection/copy, reset,
  submission, or programmatic writes; voice previews remain available. They are barred from native
  constraint validation while disabled, readonly, or disabled by a fieldset. Voice preview actions
  expose the shared hover/pressed fill and icon hooks in both standalone and catalog-row layouts.
- **Status values:** invalid direct or attribute status writes on `lr-chat-composer` normalize and
  reflect to `idle`. `lr-prompt-input` and `lr-agent-workspace` read invalid forwarded status as the
  safe `idle` state without rewriting their host attributes.
- **Feedback toolbar:** `lr-message-actions.feedbackPending` identifies a built-in feedback request
  awaiting settlement. Pass the frozen `submissionId` from `lr-feedback-submit-request` to
  `finalizePendingSubmit()` or `revertPendingSubmit()`. Logical toolbar actions may implement
  `releaseTabIndex()` to restore an unchanged authored tabindex when the toolbar stops managing it;
  a later author write is never overwritten.
- **Message content:** `MessagePartsContentMode` is exported. Unsupported direct or
  `content-mode` attribute values normalize and reflect as `markdown`.
- **Prompt queues:** items and attachments are captured on assignment; create and reassign a new
  collection after changes, because changing an assigned record or reassigning the same mutated
  array does not update the view.
  Invalid rows are ignored, and the first valid duplicate id wins. A suggestion popup stays open
  only while focus remains in its textarea or popup; accepting an option handles Enter or Tab before
  textarea submission.
- **Push-to-talk:** releasing hold mode while permission is pending leaves that request eligible
  only for the next same-document held press; otherwise a later grant is discarded. A held press
  during a stopping take starts after the current take ends. Disablement, disconnection, or a
  cross-document move prevents a later permission result from starting or finishing capture.
- **Code blocks:** malformed highlight-line segments are independently ignored while valid segments
  remain. When Shiki is unavailable, readable plain text remains available.
- **Threads:** `lr-thread-list` captures display fields when `threads` is assigned; its render,
  filter, and grouping callbacks receive the original records, so create and reassign a new
  collection to update. Changing an assigned record or reassigning the same mutated array does not
  update the view.
  Group toggles and row actions have independent hover/pressed background and foreground tokens.
- **Audio visualizer:** an author-supplied `role` wins; the component supplies `role="img"` only
  when absent. With a working observer it waits for its first valid visible entry and pauses
  offscreen; unavailable/broken observation renders eagerly. Canvas input is clamped after gain to
  `-1..1` for waveforms and `0..1` for bars.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-conversation-chat-message-chat-message-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/chat-message/chat-message.class.js`.
  `ChatMessageToggleDetail {
    expanded: boolean;
  }`

- **`components-conversation-chat-composer-chat-composer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/chat-composer/chat-composer.class.js`.
  `normalizeChatComposerStatus(value: unknown): ChatComposerStatus`

- **`components-conversation-checkpoint-checkpoint-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/checkpoint/checkpoint.class.js`.
  `CheckpointRestoreDetail {
    checkpointId: string;
    label: string;
  }`

- **`components-conversation-code-block-code-block-base-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-block.class.js`.
  `LyraCodeBlockLoadDetail {
    highlighted: boolean;
  }`

- **`components-conversation-code-block-code-block-shared-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-block.class.js`.
  `LyraCodeBlockToggleDetail {
    expanded: boolean;
  }`
  The `lr-toggle-request`/`lr-toggle` detail of `<lr-code-block>` and `<lr-code-block-core>`.

- **`components-conversation-code-block-code-grammar-registry-contracts`** — The library-level code grammar registry that `<lr-code-block>` consults.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`.
  `LyraCodeGrammarOptions {
    aliases?: readonly string[];
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`.
  `registerCodeGrammar(name: string, grammarOrLoader: ShikiLanguageSource, options?: LyraCodeGrammarOptions): void`
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`.
  `unregisterCodeGrammar(name: string): void`
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`.
  `getCodeGrammar(name: string): ShikiLanguageSource | undefined`

- **`components-conversation-code-block-code-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-loader.js`.
  `loadShikiHighlighter(): Promise<ShikiHighlighter | null>`
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-loader.js`.
  `loadShikiLanguage(hl: ShikiHighlighter, lang: string): Promise<boolean>`
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-loader.js`.
  `shikiHasLoadedLanguage(hl: ShikiHighlighter, lang: string): boolean`

- **`components-conversation-code-block-shiki-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-loader.js`.
  `loadShikiHighlighterCore(languages: Record<string, ShikiLanguageInput>): Promise<ShikiHighlighterCore | null>`
  Results are cached by map identity, with bounded weak reuse across equivalent deeply frozen plain
  grammar maps. Mutable maps and unusual grammar values retain identity-only caching. Every
  distinct active engine (see `setShikiCoreEngine()` below) gets its own cached core per
  `languages` object -- two engines never share one.
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  re-exported from `@aceshooting/lyra-ui/components/lr-markdown-core.js`) --
  `shiki-types.js` itself is an internal support module with no package subpath export.
  `setShikiCoreEngine(engine: ShikiEngineOption): void`
  Selects the regex-scanning engine every subsequent `loadShikiHighlighterCore()` call builds its
  `HighlighterCore` with. `'javascript'` is the default and requires no binary asset. A factory
  is called on first use per distinct `languages` object and may return its engine synchronously
  or via a promise. Custom grammars unsupported by the JavaScript engine use the existing plain-text
  fallback. For Oniguruma compatibility, explicitly import `createShikiOnigurumaEngine` from
  `@aceshooting/lyra-ui/components/conversation/code-block/shiki-oniguruma.js` and pass that
  factory to `setShikiCoreEngine()`. This replaces the former `'oniguruma'` string preset.
  The opt-in module owns the separate reviewed binary and fetches it only when called.
  Its license notices and version/hash provenance remain beside the packaged asset.
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`).
  `ShikiEngineOption = 'javascript' | ShikiRegexEngineFactory`
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`).
  `ShikiRegexEngineFactory = () => ShikiRegexEngine | Promise<ShikiRegexEngine>`
  A factory `setShikiCoreEngine()` accepts directly: called once per distinct `languages` object
  the first time it is used.
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`).
  `resolvedShikiLanguages(languages: Readonly<Record<string, ShikiLanguageSource>>): Record<string, ShikiLanguageInput>`
  The already-resolved subset of a `languages` map that may also contain lazy loaders -- the subset
  `loadShikiHighlighterCore()` seeds a `HighlighterCore` with at creation. Returns the same object
  unchanged when there is no loader, preserving identity-keyed core reuse for a caller that never
  uses one.
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`).
  `ensureShikiLanguageLoaded(core: ShikiHighlighterCore, key: string, source: ShikiLanguageSource): Promise<boolean>`
  Resolves one `languages` entry that may be a lazy loader, loading it into `core` via
  `HighlighterCore.loadLanguage()` the first time a given (core, key) pair is seen, memoized after
  that. Resolves to `true` immediately for an entry that is already a plain grammar. Never rejects:
  a loader that throws, or a `loadLanguage()` call that rejects, resolves to `false` instead.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-loader.js`.
  `normalizeShikiLanguage(lang: string): string`
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/code-loader.js`.
  Lyra re-exports `ShikiHighlighter` as a peer-neutral type from the package root; it does not add
  a runtime Shiki dependency.
  `ShikiHighlighter {
    codeToHtml(code: string, options: Record<string, unknown>): string;
    getLoadedLanguages(): string[];
    loadLanguage(language: string | ShikiLanguageInput): Promise<void>;
  }`
  Import: `@aceshooting/lyra-ui`.
  `ShikiLanguageRegistration {
    name: string;
    scopeName: string;
    displayName?: string;
    aliases?: string[];
    patterns?: unknown[];
    repository?: Record<string, unknown>;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-code-block.js`.
  `ShikiLanguageInput = ShikiLanguageRegistration | readonly ShikiLanguageRegistration[]`
  Import: `@aceshooting/lyra-ui/components/lr-code-block.js` or
  `@aceshooting/lyra-ui/components/lr-code-block-core.js`.
  `ShikiLanguageLoader = () => Promise<ShikiLanguageInput | { default: ShikiLanguageInput }>`
  Called at most once per highlighter/key pair, memoized, the first time that language is requested. May
  return either a grammar directly or an ES module namespace/default-export wrapper around one,
  matching a plain `() => import('@shikijs/langs/<name>')` call site verbatim.
  Import: `@aceshooting/lyra-ui/components/lr-code-block.js` or
  `@aceshooting/lyra-ui/components/lr-code-block-core.js`.
  `ShikiLanguageSource = ShikiLanguageInput | ShikiLanguageLoader`
  One `languages` map entry for core code-block and core Markdown consumers: either an
  already-resolved grammar (seeded eagerly into the `HighlighterCore` at creation) or a lazy
  `ShikiLanguageLoader`. Full code-block and Markdown expose concrete `languages` and separate
  `languageLoaders` maps.
  Import: `@aceshooting/lyra-ui/components/lr-code-block-core.js` (also
  `@aceshooting/lyra-ui/components/lr-markdown-core.js`).
  `ShikiRegexEngine {
    createScanner(patterns: readonly (string | RegExp)[]): unknown;
    createString(value: string): unknown;
  }`
  The peer-neutral regex-scanning capability `createHighlighterCore()`'s own `engine` option
  accepts; only ever forwarded through to shiki's own `createHighlighterCore()`, never called
  directly.

- **`components-conversation-conversation-item-conversation-item-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/conversation-item/conversation-item.class.js`.
  `ConversationItemRenameDetail {
    conversationId: string;
    label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/conversation-item/conversation-item.class.js`.
  `ConversationItemSelectDetail {
    conversationId: string;
  }`

- **`components-conversation-markdown-katex-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `KatexApi {
    renderToString(tex: string, options?: Record<string, unknown>): string;
  }`

- **`components-conversation-markdown-markdown-base-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `MarkdownVariantContext {
    readonly tag: 'lr-markdown' | 'lr-markdown-core';
    readonly connectedInstances: Set<MarkdownRuntimeBase>;
    readonly sharedParser: MarkdownParserController;
    readonly katexState: MarkdownKatexState;
  }`

- **`components-conversation-markdown-markdown-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js`.
  `getMarkdownDepsIfLoaded(): MarkdownDeps | undefined`
  Import: `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js`.
  `loadMarkdownAndSanitizer(importMarked?: () => Promise<unknown>, importDompurify?: () => Promise<unknown>): Promise<MarkdownDeps>`
  Import: `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js`.
  `loadMarkdownDeps(): Promise<MarkdownDeps>`
  Import: `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js`.
  `LyraMarkedParser {
    readonly defaults: Record<string, unknown>;
    use(...extensions: MarkedExtension[]): LyraMarkedParser;
    parse(source: string, options: Record<string, unknown> & {
      async: false;
    }): string;
    parse(source: string, options?: Record<string, unknown>): string | Promise<string>;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js`.
  `MarkdownDeps {
    marked: MarkedModule | undefined;
    DOMPurify: HtmlSanitizer | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js`.
  `MarkedExtension {
    renderer?: Partial<MarkedRenderer>;
    extensions?: unknown[];
    [key: string]: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js`.
  `MarkedModule {
    Marked: new () => LyraMarkedParser;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js`.
  `MarkedParserContext {
    parser: {
      parse(tokens: unknown[]): string;
      parseInline(tokens: unknown[], renderer?: unknown): string;
      textRenderer: unknown;
    };
    listitem(token: unknown): string;
    tablecell(token: unknown): string;
    tablerow(token: {
      text: string;
    }): string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/markdown/markdown-loader.js`.
  `MarkedRenderer {
    heading(this: MarkedParserContext, token: MarkedTokenBase & {
      depth: number;
    }): string;
    paragraph(this: MarkedParserContext, token: MarkedTokenBase): string;
    list(this: MarkedParserContext, token: {
      ordered: boolean;
      start: number;
      items: unknown[];
    }): string;
    code(this: MarkedParserContext, token: {
      lang?: string;
      text: string;
      escaped: boolean;
    }): string;
    codespan(this: MarkedParserContext, token: {
      text: string;
    }): string;
    blockquote(this: MarkedParserContext, token: MarkedTokenBase): string;
    table(this: MarkedParserContext, token: {
      header: Array<MarkedTokenBase & {
        align?: string | null;
      }>;
      rows: Array<Array<MarkedTokenBase & {
        align?: string | null;
      }>>;
    }): string;
    link(this: MarkedParserContext, token: MarkedTokenBase & {
      href: string;
      title?: string | null;
    }): string;
    image(this: MarkedParserContext, token: MarkedTokenBase & {
      href: string;
      title?: string | null;
    }): string;
    html(this: MarkedParserContext, token: {
      text: string;
    }): string;
  }`
  Import: `@aceshooting/lyra-ui/components/lr-markdown.js`.
  `preloadMarkdown(): Promise<MarkdownDeps>`

- **`components-conversation-markdown-markdown-shared-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui`.
  `MarkdownKatexState {
    getIfLoaded(): KatexApi | null;
    isConfirmedMissing(): boolean;
    startLoad(onResolved: () => void): void;
  }`
  Import: `@aceshooting/lyra-ui`.
  `PendingHighlight {
    key: string;
    lang: string;
    code: string;
  }`

- **`components-conversation-message-actions-toolbar-actions-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/message-actions/toolbar-actions.js`.
  `isLyraToolbarActionProvider(value: unknown): value is LyraToolbarActionProvider`
  Import: `@aceshooting/lyra-ui/components/conversation/message-actions/toolbar-actions.js`.
  `LyraToolbarAction {
    readonly id: string;
    readonly disabled: boolean;
    focus(options?: FocusOptions): void;
    setTabIndex(tabIndex: 0 | -1): void;
    releaseTabIndex?(): void;
    matchesEventPath(path: readonly EventTarget[]): boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/message-actions/toolbar-actions.js`.
  `LyraToolbarActionProvider {
    getToolbarActions(): readonly LyraToolbarAction[];
  }`

- **`components-conversation-message-feedback-message-feedback-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js`.
  `MessageFeedbackDetailConfiguration {
    readonly reasons?: readonly MessageFeedbackReason[];
    readonly commentable?: boolean;
    readonly reasonSelection?: MessageFeedbackReasonSelection;
    readonly commentMaxLength?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js`.
  `MessageFeedbackReason {
    readonly id: string;
    readonly label: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/message-feedback/message-feedback.class.js`.
  `MessageFeedbackSubmitDetail {
    rating: MessageFeedbackValue;
    reasonIds: string[];
    comment: string;
    readonly submissionId: string;
  }`

- **`components-conversation-model-select-model-select-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/model-select/model-select.class.js`.
  `LyraModelCatalogEntry extends LyraCatalogEntry {
    icon?: string;
    // Inherited from LyraCatalogEntry.
    id: string;
    label: string;
    disabled?: boolean;
  }`

- **`components-conversation-model-settings-panel-model-settings-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/model-settings-panel/model-settings-panel.class.js`.
  `ModelSettingsChangeDetail {
    model: string;
    inCatalog: boolean;
    temperature: number;
  }`

- **`components-conversation-prompt-input-prompt-input-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/prompt-input/prompt-input.class.js`.
  `LyraPromptInputAttachment extends Omit<DocumentRef, 'id'> {
    attachmentId: string;
    file?: File;
    bytes?: number;
    status?: LyraAttachmentUploadStatus;
    progress?: number;
    // Inherited from Omit<DocumentRef, 'id'>.
    name: string;
    mimeType?: string;
    uri?: string;
    version?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/prompt-input/prompt-input.class.js`.
  `LyraPromptSuggestion extends LyraMentionItem {
    insertText?: string;
    // Inherited from LyraMentionItem.
    readonly suggestionId: string;
    readonly label: string;
    readonly description?: string;
    readonly icon?: string;
    readonly disabled?: boolean;
  }`

- **`components-conversation-prompt-queue-prompt-queue-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/prompt-queue/prompt-queue.class.js`.
  `PromptQueueChangeDetail {
    items: PromptQueueItem[];
    reason: PromptQueueChangeReason;
    itemId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/conversation/prompt-queue/prompt-queue.class.js`.
  `PromptQueueItem {
    id: string;
    value: string;
    attachments?: readonly DocumentRef[];
    createdAt?: number;
    metadata?: Record<string, unknown>;
  }`

- **`components-conversation-selection-toolbar-selection-toolbar-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/selection-toolbar/selection-toolbar.class.js`.
  `SelectionActionDetail {
    readonly action: SelectionAction;
    readonly text: string;
    readonly anchor: DocumentLocator | null;
  }`

- **`components-conversation-streaming-text-streaming-text-base-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/streaming-text/streaming-text.class.js`
  (also re-exported from `@aceshooting/lyra-ui/components/conversation/streaming-text/streaming-text-core.class.js`)
  — `streaming-text-base.class.js` itself is an internal support module shared by both
  `<lr-streaming-text>` and `<lr-streaming-text-core>`, with no package subpath export of its own.
  `looksLikeMarkdown(text: string): boolean`

- **`components-conversation-suggestion-chips-suggestion-chips-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/suggestion-chips/suggestion-chips.class.js`.
  `LyraChatSuggestion {
    suggestionId: string;
    label: string;
    icon?: string;
    iconName?: string;
    iconLibrary?: string;
    detail?: string;
    disabled?: boolean;
  }`

- **`components-conversation-thread-list-thread-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/thread-list/thread-list.class.js`.
  `ThreadListSourcePageChangeDetail {
    page: number;
  }`
  `ThreadRowDragDetail {
    readonly conversationId: string;
    readonly dataTransfer: DataTransfer;
  }`

- **`components-conversation-transcript-feed-transcript-feed-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/transcript-feed/transcript-feed.class.js`.
  `LyraTranscriptEntry {
    id: string;
    speaker?: string;
    text: string;
    interim?: boolean;
    timestamp?: LyraTimestamp;
  }`

- **`components-conversation-voice-picker-voice-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/conversation/voice-picker/voice-picker.class.js`.
  `LyraVoiceCatalogEntry extends LyraCatalogEntry {
    language?: string;
    description?: string;
    previewUrl?: string;
    icon?: string;
    // Inherited from LyraCatalogEntry.
    id: string;
    label: string;
    disabled?: boolean;
  }`

- **`internal-catalog-picker-contracts`** — Shared utility contracts.
  Import: `@aceshooting/lyra-ui/components/conversation/model-select/model-select.class.js`.
  `LyraCatalogEntry {
    id: string;
    label: string;
    disabled?: boolean;
  }`

`MarkdownStreamingRender = 'plain' | 'progressive'` is the canonical streaming mode type;
`MarkdownStreamingRenderMode` remains an equivalent compatibility export.

Markdown, Markdown Core and Message Parts use `lr-link-activate`; thread-list retries use
`lr-retry-request`; and message feedback uses `lr-feedback-submit-request`.

- **`components-conversation-code-block-shiki-oniguruma-contracts`** — Explicit binary-backed regex engine.
  Import: `@aceshooting/lyra-ui/components/conversation/code-block/shiki-oniguruma.js`.
  `createShikiOnigurumaEngine(): Promise<ShikiRegexEngine>`
  Pass this factory to `setShikiCoreEngine()` before rendering a fine-grained highlighter that
  requires Oniguruma regex behavior. Importing the module performs no fetch; calling the factory
  loads the optional peer engine and the reviewed binary. It rejects if the peer or binary is
  unavailable; the highlighter loader preserves its existing plain-text fallback. This opt-in
  entry is independent of default component imports and does not register any custom elements.
