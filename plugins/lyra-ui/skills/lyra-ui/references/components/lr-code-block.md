<!-- GENERATED from llms/conversation/lr-code-block.md -->

# `lr-code-block`

- **Import** `import '@aceshooting/lyra-ui/components/lr-code-block.js';` (stable alias, registers tag)
- **Class** `LyraCodeBlock`, unregistered from `@aceshooting/lyra-ui/components/conversation/code-block/code-block.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutCopyButton` / `without-copy-button` since `unreleased`; use property `without-copy`; removal not before `41.0.0` — Every component with a copy control uses the same name to remove it.
- **Optional peers** `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 21 parts, 43 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `body`: `--lr-code-block-max-height`, `--lr-theme-scrollbar-color`, `--lr-theme-scrollbar-gutter`, `--lr-theme-scrollbar-width`; `code`: `--lr-code-block-font`; `header`: `--lr-code-block-language-bg`; `language`: `--lr-code-block-language-bg`, `--lr-code-block-language-color`; `pre`: `--lr-code-block-font`, `--lr-code-block-tab-size`
- [Shared guides](../index.md#library-wide-topics)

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
an absent language selects plain text, and attribute-based emphasis clears. A removed property
reads `''`, and a later value resumes normal rendering. Highlighted gutter labels and locale-formatted line numbers follow live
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
- Alias: `label` (accessible name; host `aria-label` wins).
- `withoutCopy: boolean = false` (attribute `without-copy`, reflected) — hides the
  copy-to-clipboard button, which is shown by default. `withoutCopyButton` / `without-copy-button` is
  its deprecated alias.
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
  `line-range` anchors are meaningful here — every other `LyraAnchor` kind is ignored. Reassigning
  the same array reference after mutating it in place is ignored; assign a new array to update
  highlights.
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
copy control exactly as the background/color/radius tokens do. Size
remains the one exception that does not cross this way: use `--lr-theme-icon-button-size`, never
`--lr-icon-button-size`.

**Custom states:** `:state(loading)` (a `language` is set and its grammar or the highlighter is
still loading), `:state(error)` (no grammar exists for the current `language`; plain text renders),
`:state(highlighted)` (the code is rendered with syntax highlighting). None applies while
`language` is unset or the source exceeds the highlighting ceiling.

**Syntax colors:** `--comment-color`, `--keyword-color`, `--operator-color`, `--string-color`,
`--constant-color`, `--function-color`, `--type-color`, `--variable-color`, `--property-color`,
`--tag-color`, `--selector-color`, `--inserted-color` and `--deleted-color` recolor highlighted
tokens of that category in both the light and dark themes. Each is unset by default, which keeps
the Shiki theme's own token color. Tokens are classified from their TextMate scopes; the plain-text
fallback has no tokens to recolor, and code with brackets nested more than 200 deep keeps the theme's
colors.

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
hooks (defaults `auto`/`auto`/`auto`) — set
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
(`codeBlockLineTransformer`) rewrites shiki's generated `<pre>`/`<code>` nodes in a single pass to carry this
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

- The default JavaScript highlighting engine needs no extra Content-Security-Policy source. Without a
  grammar map, `agda`, `emacs-lisp` and `verse` load Shiki's own WebAssembly engine the first time one
  of them is shown, because the JavaScript engine cannot run them, colors them incompletely or takes
  seconds to start; that needs `'wasm-unsafe-eval'` in `script-src`, and without it their code stays
  plain text. The opt-in
  `createShikiOnigurumaEngine()` fetches `onig.wasm` from the package's own location (add that
  origin to `connect-src`) and compiles it, which needs `'wasm-unsafe-eval'` in `script-src`.
- The copy button is on by default; hide it with the `without-copy` presence attribute
  (`?without-copy=${hidden}` works in a Lit template).
- if `code` or `language` changes while highlighting is loading, only the result matching the
  current values is rendered.
- a malformed `code`/`language` combination that makes shiki's `codeToHtml()` throw falls back to
  plain text silently, not a blank code block.
- the "Copied!" label appears only after clipboard fulfillment and reverts to "Copy" after 1500ms.
  Rejection or an unavailable clipboard instead shows the localized failure state and emits
  `lr-error` plus `lr-copy-error`; the helper resolves the clipboard from the element's current
  `ownerDocument`, including after adoption.

---
