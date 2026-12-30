<!-- GENERATED from llms/retrieval/lr-chunk-inspector.md -->

# `lr-chunk-inspector`

- **Import** `import '@aceshooting/lyra-ui/components/lr-chunk-inspector.js';` (stable alias, registers tag)
- **Class** `LyraChunkInspector`, unregistered from `@aceshooting/lyra-ui/components/retrieval/chunk-inspector/chunk-inspector.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 4 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `open-button`: `--lr-chunk-inspector-action-hover-bg`; `score`: `--lr-chunk-inspector-current-color`; `toggle`: `--lr-chunk-inspector-action-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-chunk-inspector`

A ranked retrieved-chunks list: relevance score bars with tier tones, expandable chunk text, and the
deep-link event that lands a chunk in `lr-document-viewer`. Never fetches or ranks and never opens
documents itself. Blank chunk ids and later duplicates are omitted first-wins before sorting,
rendering, state, or events.

The default entry registers the internal `lr-virtual-list` the first time the chunk count passes
`virtualizeAt`.

**Properties:**

- `chunks: LyraChunk[] = []` (attribute: false) — `LyraChunk { id: string; text: string; score:
number; sourceId: string; title?: string; page?: string | number; anchor?: LyraChunkAnchor }`;
  blank ids and later duplicate ids are omitted first-wins before any derived path;
  `score` is 0–1, `title` falls back to a localized "untitled source", `anchor` (the same
  discriminated union `lr-document-viewer.anchor` accepts — page/text-quote/fragment/line-range/
  cell-range/cfi/time-range/region/node-path) is carried through `lr-chunk-open` verbatim; finite
  numeric `page` values are formatted with the effective locale in the visible title and open-button
  name, while string locators remain verbatim; a non-finite number adds no page suffix
- `thresholds: { high: number; medium: number } = { high: 0.75, medium: 0.5 }` (attribute: false) —
  score-bar tier cutoffs
- `sort: ChunkInspectorSort = 'score'` — `ChunkInspectorSort = 'score' | 'none'`, exported by this
  module. A removed or unrecognized `sort` attribute keeps the `score` order. The sorted view is memoized on the `chunks`/`sort` pair, so an unrelated update (a new
  `activeChunkId`, a new `size`) hands the internal `lr-virtual-list` the same array reference it
  already holds instead of forcing a full offset/identity rebuild
- `activeChunkId: string = ''` (attribute `active-chunk-id`)
- `expandedChunkIds: string[] = []` (attribute: false) — ids of the chunks whose text is expanded.
  The inspector updates its own copy on toggle _then_ emits `lr-toggle`; reassign to control
  (a composing list keeps expansion here across scrolling and re-sorting)
- `virtualizeAt: number = 50` (attribute `virtualize-at`) — row count above which rendering switches to the internal `lr-virtual-list`
- `size: LyraSize = 'm'` (reflected) — row density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) hides the text preview/toggle, rendering the title/score row only; `m` (the default)
  and larger render the full rows.
- `label?: string` — fallback name for the populated result group; omission uses the localized
  default and an explicit empty string clears it. A non-empty host `aria-label` makes the host the
  sole overall owner; an explicitly empty host label stays empty
- `ordinalIndex?: number` / `ordinalTotal?: number` (attribute: false) — optional one-based result
  position and count supplied by a containing results list. Standalone rows use their position in
  the sorted inspector list. The open-button name includes this ordinal, title, and score tier. Setting it marks the inspector as one row of that list, so it renders without its own
  group, list or listitem semantics.

In a standalone inspector with multiple chunks, the row actions share one Tab stop. Up/Down and
Home/End move between chunks, including rows outside the virtualized window. Inline arrows switch
between Open and Show more/less, following the reading direction.

**Events:** `lr-chunk-open` (`detail: { chunkId, sourceId, anchor? }`, a chunk's title/open button was
activated — the event a host routes into `lr-document-viewer`, setting `src` from `sourceId` and
`anchor` from the chunk's own), `lr-toggle` (`detail: { expanded, itemId }`, a chunk's text
toggle was activated, expanding or collapsing it). The internal virtual list's scroll and range
events stay inside the component.

A non-array `expandedChunkIds` (`null`, a bare string) expands nothing, and a toggle then starts a
fresh string-id array. A non-string or blank `title` uses the localized untitled-source name.
`thresholds` is read only through own data properties; an accessor-backed, throwing or revoked-proxy
object uses the default tiers. When an update unmounts the focused row action (a smaller `size`, a
removed chunk, emptied `chunks`), focus moves to the same chunk's remaining action, else the nearest
row's open button, else the programmatically focusable `base`; focus that already moved elsewhere
stays put.

**Slots:** none.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base` (the result wrapper; it is the `role="group"` named by `label` only for a
standalone, populated inspector, and carries neither role nor name in the empty state, when
`ordinalIndex` is set, or when a non-empty host `aria-label` makes the host the owner), `chunk` (one chunk row; carries `role="listitem"` only
below `virtualize-at` — while virtualized the surrounding `lr-virtual-list` row supplies that role
instead, and an embedded row with `ordinalIndex` set carries none), `chunk-current` (additional part on the row matching `activeChunkId`), `score` (visible
percent text), `score-current` (additional part on the current row's score line), `score-bar`
(`aria-hidden` track), `score-fill` (tone-mapped fill), `score-fill-success` /
`score-fill-warning` / `score-fill-danger` (additional part on the fill, one per scoring tier),
`open-button`, `title` (the `<span>` inside `open-button` carrying the visible title text), `text`
(omitted while `size` is `s` or smaller), `text-clamped` (additional part on a `text` preview that
is still collapsed; dropped once expanded), `toggle` ("Show more"/"Show less", omitted while `size`
is `s` or smaller),
`empty` (shown when `chunks` is empty), `limit` (localized notice shown when `chunks` or `expandedChunkIds` exceeds the collection input limit).

Every row-level part is reachable through `::part()` in both rendering paths: above
`virtualize-at` the row lives in the internal `lr-virtual-list`'s shadow root and its parts are
re-exported from there under the same names. Row _state_ is exposed as an additional part name
rather than as an attribute on the part, because Shadow Parts forbids an attribute selector after
`::part()` — `::part(chunk)[aria-current='true']` is invalid CSS. The equivalent attributes
(`aria-current`, `data-tone`, `data-clamped`) are still present on the elements. A state part is a
second token in the same `part` attribute, so a `[part~="…"]` (not `[part="…"]`) selector is the
one that matches inside a tree.

**Themeable custom properties:** `--lr-chunk-inspector-current-bg` (default
`var(--lr-color-brand-quiet)`) — the background of the chunk matching `activeChunkId`.
`--lr-chunk-inspector-current-color` (default `var(--lr-color-text)`) — the text color of that
chunk's `score` line (`::part(score-current)`). Both are inline `var()` fallbacks at the point of
use rather than `:host` declarations, so either can be set on the element _or on any ancestor_:
`::part(chunk)[aria-current='true']` is invalid CSS — Shadow Parts forbids an attribute selector after
`::part()` — which is why the current-chunk state is also published as its own part name
(`chunk-current`, `score-current`); either the custom properties or `::part(chunk-current)` will
retint it.

**They are a contrast-sensitive pair — override them together, never one alone.** The `-current-color`
hook exists precisely because the quiet token it replaces only reaches about 4.24:1 against the
current background; keep any override at 4.5:1 or better against `--lr-chunk-inspector-current-bg`.

**Pointer-state tokens:** `--lr-chunk-inspector-action-hover-bg` (default `transparent`) paints the
hovered `open-button` and `toggle` text actions; `--lr-chunk-inspector-action-active-bg` (default
`color-mix(in oklab, var(--lr-chunk-inspector-action-hover-bg, transparent), var(--lr-color-mix-partner) var(--lr-color-mix-active))`)
paints them while pressed.

Plus shared tokens otherwise.

**Optional peer deps:** none.

```html
<lr-chunk-inspector></lr-chunk-inspector>
<lr-document-viewer id="document-viewer"></lr-document-viewer>
<script>
  const inspector = document.querySelector("lr-chunk-inspector");
  const documentViewer = document.getElementById("document-viewer");
  const sourcesById = new Map([
    [
      "doc-1",
      {
        name: "Q3 report.pdf",
        mimeType: "application/pdf",
        src: "/reports/q3-report.pdf",
      },
    ],
  ]);
  inspector.chunks = [
    {
      id: "c1",
      text: "Revenue grew 12% year over year…",
      score: 0.91,
      sourceId: "doc-1",
      title: "Q3 report",
      page: 4,
      anchor: { kind: "page", page: 4 },
    },
  ];
  inspector.addEventListener("lr-chunk-open", (e) => {
    const source = sourcesById.get(e.detail.sourceId);
    if (!source) return;
    documentViewer.name = source.name;
    documentViewer.mimeType = source.mimeType;
    documentViewer.src = source.src;
    const anchor = e.detail.anchor ?? null;
    // An identical anchor is not re-applied; a repeat click on the same chunk jumps explicitly.
    if (anchor && documentViewer.anchor === anchor) void documentViewer.scrollToAnchor(anchor);
    else documentViewer.anchor = anchor;
    documentViewer.open = true;
  });
</script>
```

**Known gotchas:**

- `title` and `open-button` are split into two separate parts (rather than one dual-part-name
  element) because an exact-match `[part="..."]` CSS attribute selector cannot match a multi-token
  `part` attribute value.

---
