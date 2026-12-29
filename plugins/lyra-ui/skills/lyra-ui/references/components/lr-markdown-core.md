<!-- GENERATED from llms/conversation/lr-markdown-core.md -->

# `lr-markdown-core`

- **Import** `import '@aceshooting/lyra-ui/components/lr-markdown-core.js';` (stable alias, registers tag)
- **Class** `LyraMarkdownCore`, unregistered from `@aceshooting/lyra-ui/components/conversation/markdown/markdown-core.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `dompurify`, `marked`; `katex`, `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 24 parts, 76 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `code-block`: `--lr-code-block-tab-size`, `--lr-markdown-code-bg`, `--lr-markdown-code-block-color`, `--lr-markdown-code-block-font-size`, `--lr-markdown-code-block-line-height`, `--lr-markdown-code-block-overflow`, `--lr-markdown-code-block-padding`, `--lr-markdown-code-block-radius`; `content`: `--lr-markdown-font-mono`, `--lr-markdown-max-height`; `table`: `--lr-markdown-table-header-bg`
- [Shared guides](../index.md#library-wide-topics)

---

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
The property then reads `''`. Later source text renders normally.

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
`streamingRender: MarkdownStreamingRender = 'progressive'` (attribute `streaming-render`, not reflected),
`codeBlockHeader: boolean = false` (attribute `code-block-header`),
`withoutSyntaxHighlighting: boolean = false` (attribute `without-syntax-highlighting`),
`languages: Readonly<Record<string, ShikiLanguageSource>> = {}` (attribute: false) —
required, unlike `<lr-markdown>`'s optional `languages?:`; empty (the default) means every fenced
block stays unhighlighted permanently. Each value is either an already-resolved grammar or a lazy
loader (`() => Promise<ShikiLanguageInput | { default: ShikiLanguageInput }>`, e.g.
`() => import('@shikijs/langs/bash')`). Successful loads are shared per key. A later request retries
a failed load; `headingAnchors: boolean = false` (attribute `heading-anchors`),
`fenceRenderers?: MarkdownFenceRenderers` (attribute: false) — the same per-language fence renderers
as `<lr-markdown>`, the diagram helper included,
`math: boolean = false`, `mathFilter?: MarkdownMathFilter` (attribute: false), `maxHeight: string = ''` (attribute `max-height`) — same CSS-length scroll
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
`<lr-markdown>`'s own.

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
`--lr-markdown-heading-margin-block-end`,
`--lr-markdown-heading-1-font-size`,
`--lr-markdown-heading-2-font-size`, `--lr-markdown-heading-3-font-size`,
`--lr-markdown-heading-4-font-size`,
`--lr-markdown-heading-font-weight`, `--lr-markdown-heading-color` (default `inherit`, so headings take the content colour), `--lr-markdown-heading-letter-spacing` (default `inherit`), `--lr-markdown-code-color` (inline `code` text colour, default `var(--lr-markdown-color, var(--lr-color-brand-on-quiet))`), `--lr-markdown-code-block-border-color` (default `var(--lr-color-border-subtle)`) and `--lr-markdown-code-block-border-width` (default `0` on the plain fenced block, `var(--lr-border-width-thin)` on the framed block with a header), `--lr-markdown-link-color`, `--lr-markdown-link-hover-color`,
`--lr-markdown-link-text-decoration`,
`--lr-markdown-blockquote-border-color`, `--lr-markdown-blockquote-border-width`,
`--lr-markdown-blockquote-bg`, `--lr-markdown-blockquote-padding-block`,
`--lr-markdown-blockquote-padding-inline`, `--lr-markdown-blockquote-margin-block`,
`--lr-markdown-blockquote-margin-inline`, `--lr-markdown-blockquote-radius`,
`--lr-markdown-blockquote-color`,
`--lr-markdown-list-indent`).
`--lr-markdown-max-height` (default `none` — cap on `[part="content"]`'s block size; the
`maxHeight` property sets this token inline) and its code-surface tokens —
`--lr-markdown-code-bg` (default `var(--lr-color-brand-quiet)`, shared by inline `code` and the
fenced `code-block` surface), `--lr-markdown-code-padding`/`--lr-markdown-code-radius`/
`--lr-markdown-code-font-size` (inline `code` span padding/radius/font-size, defaulting to
`var(--lr-size-0-125rem) var(--lr-size-0-3125rem)`/`calc(var(--lr-radius) * 0.5)`/`var(--lr-size-0-875em)`),
`--lr-markdown-inline-code-border` (inline `code` span border shorthand, default `0`),
`--lr-markdown-code-block-overflow` (one `overflow` keyword for both axes of the fenced block; unset,
a long line scrolls inline), `--lr-markdown-code-block-color` (plain fenced code text color, defaulting to
`var(--lr-markdown-color, var(--lr-color-brand-on-quiet))`), and `--lr-markdown-code-block-padding`/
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
(default `var(--lr-color-surface)`), `--lr-markdown-code-header-color`
(default `var(--lr-color-text-quiet)`), and `--lr-markdown-code-header-border-color`
(default `var(--lr-markdown-code-block-border-color, var(--lr-color-border-subtle))`).

**Shared icon-button tokens:** the code-block action buttons read the shared tokens `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color` and `--lr-icon-button-radius`. `--lr-markdown-code-copy-hover-bg` and `--lr-markdown-code-copy-active-bg` set the fenced copy button's hovered and pressed backgrounds. `--lr-markdown-code-copy-hover-color` (default `var(--lr-color-brand)`) and `--lr-markdown-code-copy-active-color` set its glyph color in those states, and `--lr-markdown-code-copy-success-color` / `--lr-markdown-code-copy-error-color` (defaults `var(--lr-color-success)` / `var(--lr-color-danger)`) its copy feedback.

Further custom properties:

- `--lr-markdown-color` (default `inherit`): Text color of the rendered content.
- `--lr-markdown-font-size` (default `inherit`): Font size of the rendered content; headings and code scale from it.
- `--lr-markdown-line-height` (default `var(--lr-line-height-loose)`): Line height of the rendered body text.
- `--lr-markdown-list-gap` (default `var(--lr-markdown-block-gap)`): Space after each list.
- `--lr-markdown-paragraph-gap` (default `var(--lr-markdown-block-gap)`): Space after each paragraph.
