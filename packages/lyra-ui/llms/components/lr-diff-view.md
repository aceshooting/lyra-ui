<!-- GENERATED from llms/utility/lr-diff-view.md -->

# `lr-diff-view`

- **Import** `import '@aceshooting/lyra-ui/components/lr-diff-view.js';` (stable alias, registers tag)
- **Class** `LyraDiffView`, unregistered from `@aceshooting/lyra-ui/components/utility/diff-view/diff-view.class.js`
- **Family** `components/utility/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 9 parts, 28 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-diff-view-max-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-diff-view`

Its copy and highlight-action buttons read the shared `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color` and `--lr-icon-button-radius` tokens for their resting paint.

Set `copyable` by property or attribute to show the copy button. It defaults to false. Listen for `lr-copy-error` for
a clipboard failure.
Apply `max-height`, `context-lines`, `layout` and `copyable` directly to a standalone diff viewer.
An overflowing diff becomes a keyboard tab stop named by the host’s `aria-label` or the localized `diffViewLabel`.
The sides of a split diff retain their old and new content labels.
The `--lr-diff-view-copy-hover-bg`, `--lr-diff-view-copy-hover-color`, `--lr-diff-view-copy-active-bg`,
`--lr-diff-view-copy-active-color`, `--lr-diff-view-highlight-action-hover-bg`,
`--lr-diff-view-highlight-action-hover-color`, `--lr-diff-view-highlight-action-active-bg` and
`--lr-diff-view-highlight-action-active-color` tokens style its two actions.

A real two-string line diff (Myers' algorithm in linear space), rendered as interleaved unified-diff output — not diff-flavored syntax highlighting
over an already-formatted string (`<lr-code-block>`'s `language="diff"` only lexically colors a
string the consumer already unified-diffed; it has no two-string-compare entry point of its own).
First-party invention (no Web Awesome equivalent).

Adopts `DocumentAnchorTarget`: a `line-range` anchor's `start` (and, for `highlights`, the optional
`end`) addresses the 0-based index into the rendered diff's own op sequence — not an old-file/
new-file source line number, since those diverge on any insertion or deletion. `scrollToAnchor()`
resolves it, and both it and search navigation transparently expand (and, for a `highlights` range,
paint through) any `contextLines` fold currently hiding the target run instead of leaving it
inaccessible behind a static marker. `search()` is a locale-aware case-insensitive substring match
over each rendered line's own text, one match per line ordered by that same op index.

**Properties:**

- `oldText: string = ''` (attribute: false) — the "before" text. Default `''` renders an
  all-additions diff of `newText`.
- `newText: string = ''` (attribute: false) — the "after" text. Default `''` renders an
  all-removals diff of `oldText`.
- `copyable: boolean = false` (reflected) — shows a copy-to-clipboard button for the full
  unified-diff text. Deliberately opt-in (`false` by default) like the other inspection viewers
  (`lr-document-compare`, `lr-json-viewer`, `lr-xml-viewer`, `lr-tool-result-view`), contrasting
  with code/log components (`lr-code-block`, `lr-stack-trace`, `lr-commit-card`, `lr-env-list`,
  `lr-terminal`, `lr-log-viewer`) where copy is on by default and opts out via `without-copy`.
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"20rem"`); once set, the
  view scrolls internally past this height instead of growing the page. Invalid values are ignored.
  With more than 200 lines, only the lines near the visible area are mounted while the view has a
  bounded height or sits in a scrolling container. When the page itself scrolls, every line is
  mounted, so set a `max-height` or `with-windowing` for large diffs.
- `withWindowing: boolean = false` (attribute `with-windowing`, reflected) — with more than 200 lines, mounts
  only those near the visible area also while the page scrolls. The browser's find-in-page and
  `querySelectorAll()` then see only the mounted lines. Printing mounts every line; this was checked in
  Chromium and Firefox, not in Safari.
- `layout: 'unified' | 'split' = 'unified'` (reflected) — `'unified'` (the default) renders a single interleaved `<pre>`; `'split'` renders two side-by-side `[part="side"]` columns derived from
  the same diff alignment. Unsupported attributes and untyped property writes normalize to
  reflected `unified`.
- `language: string = ''` — a shiki-recognized language id. Highlighting activates only when this
  has a matching entry in `languages` or `languageLoaders` — there is deliberately no default full-table
  `lr-code-block`-style fallback, so this component never reaches shiki's ~200-language
  dynamic-import table.
- `languages?: Readonly<Record<string, ShikiLanguageInput>>` (attribute: false) — resolved grammar
  definitions.
- `languageLoaders?: Readonly<Record<string, ShikiLanguageLoader>>` (attribute: false) — lazy
  grammar loaders. Concrete `languages` entries take priority on duplicate keys. Only the requested
  loader runs; unused loader entries stay unresolved. Unset preserves concrete-grammar behavior.
  Assign new map objects after editing entries.
- `contextLines: number | undefined` (attribute: `context-lines`) — keeps this many unchanged
  lines around each change and collapses longer unchanged runs into a localized fold marker. The
  default `undefined` shows every line; negative and non-finite values also disable folding.
- `maxLines: number = 5000` (attribute `max-lines`) — maximum logical lines accepted on either
  side. Larger input renders the localized `diffViewTooLarge` fallback without computing or
  highlighting the diff. `Infinity` relaxes this line-count ceiling, but the fixed aggregate
  character and comparison-work ceilings remain in force. Every value, including `Infinity`,
  also enforces a hard 10,000-diff-operation render ceiling: at most 10,000 unified lines or
  20,000 split cells, including empty cells. Larger diffs show the localized `limit` fallback.
  Offscreen rows use `content-visibility: auto` to defer paint.
- `anchorKinds: readonly LyraAnchorKind[] = ['line-range']` (this viewer's supported
  `LyraAnchor.kind` values for the shared anchor-target contract).

Grammar entries are read from own enumerable data fields into a bounded frozen map. A getter,
unreadable field, non-enumerable field, or malformed proxy branch is skipped without preventing a
later valid grammar from being used; grammar values themselves remain opaque to the component.
Non-enumerable names do not consume language slots, but every inspected name counts toward the
20,000 structural ceiling.

Syntax highlighting accepts up to 8,192 UTF-16 code units on each input, inclusive. If either side
exceeds that ceiling, both sides use plain text with a localized `[part="limit"]` notice when
`language` is set. This highlighting fallback preserves admitted source text; the separate input,
comparison, and diff-operation limits still apply. The fine-grained highlighter path does not
import the default full-language-table loader.

**Methods:** `search(query)` resolves the match count via a case-insensitive substring match over
each rendered line's own text, ordered by `line-range` op index (empty/whitespace query behaves like
`clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through matches (wrapping,
resolving `false` when there are none); `clearSearch()` clears the query, matches, and painted
marks. `scrollToAnchor(target)` (inherited from `DocumentAnchorTarget`) resolves a `line-range`
anchor or a `highlights` id string.

Search/navigation work belongs to the compared inputs and current host lifecycle. If a
`lr-search-change` listener clears or replaces the search, or the compared source, connection or
document changes before scrolling, a superseded `search()` resolves zero and superseded
`searchNext()`/`searchPrevious()` resolves `false`. Retired work does not scroll a revealed fold or
borrow a newer search's active match. A fresh search can navigate the current source normally.

**Events:**

- `lr-copy` (`detail: LyraClipboardWriteSuccess`, `{ ok: true; text: string }`) — the frozen full
  unified-diff outcome, fired only after the owning browsing context's clipboard write fulfills.
- `lr-copy-error` (`detail: LyraClipboardWriteFailure`) — the frozen failure outcome contains
  `ok: false`, the text, a `LyraCopyErrorReason`, and the original error. The reason is
  `'unsupported' | 'denied' | 'failed'`.
- `lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) — from
  search/navigation/clear, and effective-locale re-evaluation. Search accepts at most 4,096 query
  code units, scans at most 4,000,000 line code units, and retains at most 10,000 matches;
  `matchCountExact=false` identifies a ceiling-truncated lower bound.
- `lr-highlight-activate` (`detail: { highlightId }`) — a `highlights` entry's
  `[part="line-highlight-action"]` button was clicked or activated via Enter/Space.
- `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
  `scrollToAnchor()` call.

The copy button stays in its resting state until `writeText()` resolves. Success renders and
announces localized `copied`; failure renders and announces localized `copyFailed`. A newer
activation, source-text change, `copyable`/`maxLines` transition, disconnect, or document adoption
retires an older pending outcome, so stale writes cannot confirm or fail a hidden or replaced diff.

**Slots:** none.

**CSS parts:** `base` (the root wrapper), `line` (a single line; carries
`data-type="equal"|"add"|"remove"|"empty"|"fold"` — `"empty"` is an unbalanced-replace placeholder cell in
`layout="split"` and never carries a `+`/`-` prefix; `"fold"` is the localized unchanged-lines
marker — plus `data-match`/`data-active-match` while a search result covers it, and
`data-highlight` (the resolved tone, default `accent`) with `data-active-highlight` while a
`highlights` entry covers it; an added or removed line wraps its text in `<ins>`/`<del>` so assistive
technology exposes the change), `inline-add` / `inline-remove` (the words that a changed line adds or loses), `line-highlight-action` (the focusable button a resolved
`highlights` entry adds to the line it first covers; emits `lr-highlight-activate`), `copy-button`
(the copy affordance, only rendered while `copyable`; it stays pinned at the top while the view
scrolls), `limit` (the localized input/render-limit fallback or syntax-highlighting ceiling
notice), `side` (one column in `layout="split"`, `data-side="old"|"new"`; while only the lines near the visible area are
mounted, one cell of a row, a named group instead of a region), `anchor-live-region`
(an aria-hidden, non-live shadow mirror of the latest anchor-jump message; the spoken copy is
appended to the shared document-level polite sink only while the viewer and its composed ancestors
are exposed to the accessibility tree).

**Themeable custom properties:** `--lr-diff-view-max-height` (default `none` — an independently
settable scroll cap on `[part="base"]`; the `maxHeight` property writes the same custom property
inline on `[part="base"]`), `--lr-diff-view-font` (default `var(--lr-font-mono)`),
`--lr-diff-view-match-color`/`--lr-diff-view-active-match-color` (default
`var(--lr-color-warning)` for both — outline of a line carrying a non-active/active search match),
`--lr-diff-view-highlight-accent-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-diff-view-highlight-success-bg` (default `var(--lr-color-success-quiet)`),
`--lr-diff-view-highlight-warning-bg` (default `var(--lr-color-warning-quiet)`),
`--lr-diff-view-highlight-danger-bg` (default `var(--lr-color-danger-quiet)`), and
`--lr-diff-view-highlight-neutral-bg` (default `var(--lr-color-surface-raised)`) —
background of a `highlights` line by tone,
`--lr-diff-view-highlight-active-outline` (default `var(--lr-color-brand)` — outline of the line
whose covering highlight is `activeHighlightId`), plus
shared tokens `--lr-color-border`/`-border-subtle`/`-surface`/`-success`/`-success-quiet`/`-danger`/
`-danger-quiet`/`-text`, `--lr-radius`, `--lr-space-xs`/`-s`, `--lr-font-size-sm`,
`--lr-line-height-snug`, `--lr-focus-ring-*`.

**Optional peer deps:** `shiki` (the same fine-grained `shiki/core`/`shiki/engine/javascript` subset
`lr-code-block-core` uses by default, never `shiki`'s full ~200-language
main entry point) — only loaded once both `language` and a matching `languages` or
`languageLoaders` entry are set;
unset/unmatched leaves the plain unhighlighted diff text untouched.

```html
<lr-diff-view copyable></lr-diff-view>
<script type="module">
  const diff = document.querySelector("lr-diff-view");
  diff.oldText = "line one\nline two\nline three";
  diff.newText = "line one\nline TWO\nline three\nline four";
  diff.addEventListener("lr-copy", (e) => console.log(e.detail.text));
  diff.addEventListener("lr-copy-error", (e) => {
    console.error(`Copy ${e.detail.reason}`, e.detail.error);
  });
</script>
```

The package root also exports the pure `computeLineDiff(oldLines: string[], newLines: string[]):
LyraDiffOp[]` helper (plus the `LyraDiffOp` type, `{ type: 'equal' | 'add' | 'remove'; text: string }`) — the
same line-diff function this component's own `render()`/copy handler call, exposed standalone so a
consumer can compute or unit-test the same alignment without instantiating the element at all.

**Known gotchas:**

- line splitting normalizes LF, CRLF, and lone CR endings before alignment and syntax-token indexing,
  so files that differ only by line-ending convention do not appear wholly changed.
- An empty document contains zero logical lines. A genuine trailing newline is still represented,
  so empty/one-sided diffs and copied unified text do not gain a phantom blank operation.
- the identical leading and trailing lines are matched directly; alignment of the lines between
  them uses Myers' algorithm: O((k+l)·d) time for `d` differing lines, with linear working
  memory. The 5,000-line per-side default, aggregate character ceiling, and a comparison-work
  ceiling on those changed lines bound pathological inputs, so two long files that differ in a few
  lines still diff; `Infinity` opts out of only the first of those limits.
- the computed `diffOps` state is cached and recomputed only when `oldText`, `newText`, or
  `maxLines` changes. Copy-confirmation and other unrelated renders reuse the cached alignment.
- Changing either `oldText` or `newText` clears any in-progress "Copied" feedback immediately.

**Additional API surface:**

- `--lr-diff-view-add-bg` — Added-line background.
- `--lr-diff-view-add-color` — Added-line text color.
- `--lr-diff-view-remove-bg` — Removed-line background.
- `--lr-diff-view-remove-color` — Removed-line text color.
- `--lr-diff-view-fold-color` — Fold-marker text color.
- `--lr-diff-view-fold-bg` — Fold-marker background.

---
