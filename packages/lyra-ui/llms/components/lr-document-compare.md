<!-- GENERATED from llms/viewers/lr-document-compare.md -->

# `lr-document-compare`

- **Import** `import '@aceshooting/lyra-ui/components/lr-document-compare.js';` (stable alias, registers tag)
- **Class** `LyraDocumentCompare`, unregistered from `@aceshooting/lyra-ui/components/viewers/document-compare/document-compare.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `shiki` only for extra features — see `llms/peers.md`
- **Themeable via** 9 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-document-compare`

Comparison surface for two document versions, using `lr-diff-view` for textual diffs and
`lr-document-preview` for side-by-side rendered content. The default entry registers
`lr-document-preview` the first time `view="side-by-side"` renders it;
`updateComplete` waits for that registration and the child's first render.

A nonempty host `aria-label` makes the host the sole named semantic owner: the host takes the
viewer's role through `ElementInternals` and the shadow owner drops its role and name. With an explicitly empty
host label, the shadow comparison group keeps `role="group"` and an empty name; when the attribute
is absent, it uses the localized comparison label. Dynamic host-label changes update that ownership.

**Properties:**

- `oldVersion?: DocumentCompareVersion`, `newVersion?: DocumentCompareVersion` (attribute: false) —
  the before/after inputs. `DocumentCompareVersion` extends `DocumentRef`
  (`id`, `name`, `mimeType?`, `uri?`, `version?`) with `text?: string` for diff mode and
  `highlights?: LyraHighlight[]` for its own preview pane. Each assignment becomes a frozen
  snapshot: own string `id` and `name` are required or that pane is unset; valid string optional
  fields are retained and other values are omitted. Its highlights use the shared snapshot too, so
  mutation requires reassigning a new object; re-assigning the same object is a no-op.
- `view: 'diff' | 'side-by-side' = 'diff'` (reflected) — one inline text diff or two rendered
  preview panes. Invalid property or attribute values normalize to `diff` and repair the reflected
  attribute.
- `diffLayout: 'unified' | 'split' = 'unified'` (attribute `diff-layout`, reflected) — forwarded
  to `lr-diff-view` in diff mode. Invalid property or attribute values normalize to `unified` and
  repair the reflected attribute.
- `copyable: boolean = false` (reflected) — forwards the opt-in diff copy action (deliberately
  default-off like the other inspection viewers, contrasting with code/log components that default
  copy on and opt out via `without-copy`).
- `language: string = ''`, `languages?: Record<string, ShikiLanguageInput>` (the latter
  attribute: false) — optional syntax highlighting forwarded to the diff. A runtime non-string
  `language` is treated as `''` without coercion.
- `languageLoaders?: LyraDiffView['languageLoaders']` (attribute: false) and
  `contextLines?: number` (attribute `context-lines`) — forwarded to the diff view: lazy grammar
  loaders, and how many unchanged lines stay visible around each change (unset shows every line).
- `activeHighlightId: string | null = null` (attribute `active-highlight-id`) — the highlight id
  marked active in both side-by-side preview panes.
- `withoutSyncScroll: boolean = false` (attribute `without-sync-scroll`) — by default either
  side-by-side pane's scroll fraction is proportionally mirrored to the other; `without-sync-scroll`
  turns that off.
- `anchor: LyraAnchor | string | null = null` (attribute: false) — jumps the diff view, or both
  side-by-side preview panes, to the target. Re-assigning the identical object or id does not jump
  again; call `scrollToAnchor()` for a repeat jump.
- `maxHeight: string = ''` (attribute `max-height`) — a CSS length (e.g. `"30rem"`) that overrides
  `--lr-document-compare-pane-max-height` declaratively, giving each `view="side-by-side"` pane its
  maximum block size before it scrolls internally. The value is sanitized as a CSS length, so an
  invalid one is ignored and the token default applies; the unset default `''` also defers to the
  token, so setting nothing preserves existing behaviour. In `view="diff"` it caps the diff view's
  own block size instead.

The composed diff uses the default 5,000-line limit per input. Use standalone `lr-diff-view`
when setting a different `max-lines`. Side-by-side image previews use the version name as image
alternative text. Standalone `lr-document-preview` also exposes custom `alt` and image zoom.

**Exported types:** `DocumentCompareVersion`; `LyraDocumentCompareView = 'diff' |
'side-by-side'`; `DocumentComparePaneSide = 'old' | 'new'`.

**Synchronized anchors:** activating a region highlight whose normalized id exists in the opposite
preview's trimmed, nonempty, first-wins highlight projection scrolls that pane to its corresponding
highlight, while the original `lr-highlight-activate`
continues bubbling unchanged. The shared `anchor` property drives both panes. In diff mode, split
columns already share one scroll container.

**Methods:** `scrollToAnchor(target)` jumps the diff view (a `line-range` anchor indexes its rendered
lines) or both side-by-side panes, resolving whether any found the target. `search(query)`,
`searchNext()`, `searchPrevious()` and `clearSearch()` forward to the diff view; side by side,
`search()` resolves `0`.

**Events:** `lr-copy` fires only after clipboard fulfillment (`detail: { ok: true, text }`). A
clipboard failure bubbles `lr-copy-error`
(`detail: { ok: false, text, reason, error }`) unchanged from `lr-diff-view`. Also emits
`lr-download` (`detail: { src, filename }`), `lr-highlight-activate` (`detail: { highlightId }`), and
`lr-render-error` (`detail: { error }`). In diff mode, `lr-search-change` and `lr-anchor-result`
(`detail: { found }`) bubble from the internal `lr-diff-view`; the diff view reports no text
selections, so the compare view does not emit `lr-text-select`. Side by side,
an `anchor` assignment or `scrollToAnchor()` emits one `lr-anchor-result` for the pair of panes
(`found` when either pane found the target). Pane events bubble unchanged from the pane's
`lr-document-preview`; to tell the side, look for the `[part="pane-old"]` or `[part="pane-new"]`
element in `event.composedPath()`. When both versions share one name, the two panes are
named by the localized old/new version names so the regions stay distinguishable.

**Slots:** none.

**CSS parts:** `base`, `diff`, `diff-base`, `panes`, `pane-old`, `pane-new`, `pane-header`, `pane-empty`, `error`
(the notice that a part of the comparison could not be loaded).
In diff mode, `diff` styles the child host. Use `diff-base` to style the element that owns
the scrollbar, for example `lr-document-compare::part(diff-base) { max-block-size: 30rem; }`.

**Themeable custom properties:** `--lr-document-compare-pane-max-height` (default
`var(--lr-size-24rem)`) — maximum block size of a `side-by-side` pane before it scrolls internally.
