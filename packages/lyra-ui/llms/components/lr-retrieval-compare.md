<!-- GENERATED from llms/retrieval/lr-retrieval-compare.md -->

# `lr-retrieval-compare`

- **Import** `import '@aceshooting/lyra-ui/components/lr-retrieval-compare.js';` (stable alias, registers tag)
- **Class** `LyraRetrievalCompare`, unregistered from `@aceshooting/lyra-ui/components/retrieval/retrieval-compare/retrieval-compare.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `7.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 19 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `chunk`: `--lr-retrieval-compare-chunk-hover-bg`, `--lr-retrieval-compare-selected-border-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-retrieval-compare`

Side-by-side retrieval/reranking workbench showing effective rank, top-k Jaccard overlap, and
dense/sparse/rerank/final score breakdowns.

**Properties:** `sets: RetrievalComparisonSet[] = []` (attribute: false), where
`RetrievalComparisonSet = { id: string; label: string; chunks: RetrievalChunk[] }`;
`topK: number = 10` (attribute `top-k`, finite integer clamped to 1–100);
`selectedChunkId: string = ''` (attribute `selected-chunk-id`; a removed attribute or non-string
selects nothing); `headingLevel: LyraHeadingLevel =
'3'` (attribute `heading-level`, each set heading; `'none'` keeps the visible text without heading
semantics; a set with a blank or missing label gets neither a heading nor a section name); `label?: string` (fallback name for the overall comparison region; a non-empty host `aria-label` makes the host the sole overall
owner, while an explicitly empty host label stays empty on the region).
`RetrievalChunk` is the shared AI record carrying id/text/score/source plus optional rank, locator,
trace metadata, and `scores?: { dense?, sparse?, rerank?, final }`.
Each set's chunk buttons share one Tab stop and move with ArrowUp/ArrowDown/Home/End (a key an
earlier listener already handled is left alone); the selected chunk remains controlled by
`selectedChunkId`. While the `sets` grid overflows inline it takes its own Tab stop, so columns
without a focusable result stay scrollable from the keyboard. Within equal ranks, a non-finite
score orders as zero, as it is displayed.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the compared `chunk` buttons' padding; `m` and larger keep the full padding. A removed attribute or unsupported value reads and reflects as `m`.
- `frame: LyraFrame = 'card'` (reflected) — container treatment. `'card'` keeps each compared chunk's bordered, filled button; `'plain'` removes the border, background and corner radius from every `chunk`, for use inside an already-bordered container. A removed attribute or unsupported value reads and reflects as `'card'`.

Set ids and each set's nested chunk ids are canonicalized independently. Malformed/blank rows and
later duplicates are omitted first-wins before empty state, overlap/count calculations, ranking,
controlled selection, rendering, or events.

**Events:** `lr-chunk-select` (`{ setId, chunk, chunkId, sourceId }`; `chunkId`/`sourceId` match `lr-chunk-open` on the sibling retrieval components).

**CSS parts:** `base`, `overlap`, `sets`, `set`, `set-heading`, `chunks`, `chunk`,
`chunk-selected`, `chunk-rank`, `chunk-title`, `chunk-text`, `scores`, `score`, `empty`,
`input-limit`, `result-limit`, `pagination`, `page-status`, `page-button`.

Chunks are ordered by effective rank, then score, then input order before the top-k slice. Overlap
is pairwise Jaccard similarity across those visible chunk ids on the current page. Internal pages
contain at most eight sets, so at most 28 overlap pairs are computed. Localized first/previous/next/
last controls reach every admitted set. `input-limit` discloses input admission loss, while each
`result-limit` reports visible top-k rows against that set's retained result count. Ranking and
overlap projections are reused for presentation-only updates. Selection is controlled. A result
button is named by its rank and source title (a blank name shows the localized "untitled source");
its text and scores are the button's description.
**Slots:** none. **Optional peer deps:** none.

**Themeable custom properties:** `--lr-retrieval-compare-selected-border-color` (default
`var(--lr-color-brand)`) — the border color marking a selected `[part~="chunk-selected"]` row, the
same escape-hatch pattern as `lr-retrieval-results`'s `--lr-retrieval-results-selected-border-color`.

```ts
import "@aceshooting/lyra-ui/components/lr-retrieval-compare.js";
```

**Pointer-state tokens:** `--lr-retrieval-compare-chunk-hover-bg` (default `var(--lr-color-surface-raised)`) and `--lr-retrieval-compare-chunk-active-bg`.
