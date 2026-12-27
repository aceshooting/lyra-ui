<!-- GENERATED from llms/conversation/lr-code-block-core.md -->

# `lr-code-block-core`

- **Import** `import '@aceshooting/lyra-ui/components/lr-code-block-core.js';` (stable alias, registers tag)
- **Class** `LyraCodeBlockCore`, unregistered from `@aceshooting/lyra-ui/components/conversation/code-block/code-block-core.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutCopyButton` / `without-copy-button` since `unreleased`; use property `without-copy`; removal not before `41.0.0` — Every component with a copy control uses the same name to remove it.
- **Optional peers** `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 21 parts, 43 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `body`: `--lr-code-block-max-height`, `--lr-theme-scrollbar-color`, `--lr-theme-scrollbar-gutter`, `--lr-theme-scrollbar-width`; `code`: `--lr-code-block-font`; `header`: `--lr-code-block-language-bg`; `language`: `--lr-code-block-language-bg`, `--lr-code-block-language-color`; `pre`: `--lr-code-block-font`, `--lr-code-block-tab-size`
- [Shared guides](../index.md#library-wide-topics)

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
an absent language selects plain text, and attribute-based emphasis clears. A removed property
reads `''`, and a later value resumes normal rendering. Highlighted gutter labels and locale-formatted line numbers follow live
`.strings` and inherited or explicit locale changes. Unrelated updates retain the existing
highlighted markup.

A `language` value absent from `languages` always renders the plain `<pre><code>` fallback — there is
no default/full-table highlighter here to fall back to, unlike `<lr-code-block>`'s dynamic-import
path for an unmapped language, and reports `:state(error)` with an `lr-load` whose `detail.highlighted` is `false`. That fallback is
the _default_ rendering path, not a degraded one, same as `<lr-code-block>`'s own plain-text
fallback. The custom states, `lr-load`, the `copy-button__*` parts and the syntax color properties
behave as described for `<lr-code-block>`. Everything else — `code`/`language`/
`filename`/`withoutCopy`/`collapsible`/`collapsed`/`maxHeight`, the copy button, the collapse header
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
- `withoutCopy: boolean = false` (attribute `without-copy`, reflected) — hides the
  copy-to-clipboard button. `withoutCopyButton` / `without-copy-button` is its deprecated alias.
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
  Reassigning the same array reference after mutating it in place is ignored; assign a new array to
  update highlights.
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

More properties: `label` (accessible name alias, identical to `<lr-code-block>`), `without-dedent`: see the component JSDoc.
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
fallback separately. `base` is a flex column and `body` grows to fill whatever block space an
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
