<!-- GENERATED from llms/retrieval/lr-retrieval-trace.md -->

# `lr-retrieval-trace`

- **Import** `import '@aceshooting/lyra-ui/components/lr-retrieval-trace.js';` (stable alias, registers tag)
- **Class** `LyraRetrievalTrace`, unregistered from `@aceshooting/lyra-ui/components/retrieval/retrieval-trace/retrieval-trace.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 19 parts, 1 custom property — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `evidence-row`: `--lr-retrieval-trace-active-border-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-retrieval-trace`

A stage whose `startMs` is not a finite number, or whose `endMs` is present but not finite, cannot be placed on the timeline and is omitted from the evidence list too. Evidence rows share the timeline's 500-row ceiling; a longer list adds the `limit` notice.

A retrieval pipeline's stage timeline (query rewriting, embedding, retrieval, reranking, filtering)
rendered through `lr-span-waterfall`, plus a disclosure list exposing each stage's evidence. Never
fetches, ranks, or computes retrieval results itself.

**Properties:**

- `stages: RetrievalStage[] = []` (attribute: false) — `RetrievalStage { id: string; kind:
RetrievalStageKind; label?: string; startMs: number; endMs?: number; status: LyraSpan['status'];
detail?: string; evidence?: RetrievalStageEvidence }` (exported
  here), where `RetrievalStageKind = 'query-rewrite' | 'embed' | 'retrieve' | 'rerank' | 'filter'`.
  `startMs`/`endMs` are milliseconds relative to the trace start (`endMs` absent while still
  running); `status` uses `LyraSpan.status`'s vocabulary verbatim; `label` overrides the localized
  default label for `kind`; `detail` is secondary text under the stage name. Pass in any order — the
  timeline sorts by `startMs`. Each stage projects to one `LyraSpan` with `kind` mapped
  `query-rewrite → 'llm'`, `embed → 'embedding'`, `retrieve → 'retriever'`,
  `rerank`/`filter` → `'tool'`. Without a `label` override, an unknown runtime kind uses a localized
  “Unknown stage” label and the generic `'tool'` span kind instead of aborting the trace.
  Stage ids must be nonempty, nonblank, and unique: invalid records and later duplicates are
  omitted first-wins before timeline, evidence, controlled state, counts, or event paths
- `RetrievalStageEvidence { text?: string; chunks?: RetrievalChunk[]; metadata?: Record<string,
unknown> }` — `chunks` is **`RetrievalChunk` from `@aceshooting/lyra-ui/ai`** verbatim, rendered
  through `lr-chunk-inspector` (`source.id → sourceId`, `source.name → title`, `locator → anchor`;
  page locators also supply the visible `page`); `text` is free-form (e.g. the rewritten query, an
  embedding model id; a non-text value is omitted); `metadata` renders as a plain key/value list (at
  most 32 entries, each value bounded and cycle-safe; a long unbroken key wraps beside its value).
  Malformed runtime chunk rows
  are omitted while valid neighboring chunks remain visible. A
  stage whose evidence has none of the three renders no disclosure row at all
- `activeStageId: string | null = null` (attribute `active-stage-id`) — controlled selection,
  forwarded verbatim to the internal `lr-span-waterfall`'s `activeSpanId`
- `label?: string` — accessible name for the timeline; omission keeps its localized default and an
  explicit empty string clears it. An authored host `aria-label` independently names the trace and is
  not cloned onto the timeline; explicit-empty/dynamic host changes preserve that single-owner
  distinction. Without a host label, `base` is a `role="group"` named by the localized
  `retrievalTraceLabel` ("Retrieval trace")
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the `evidence-toggle` and `evidence-body` padding; `m` and larger keep the full padding.
- `frame: LyraFrame = 'card'` (reflected) — container treatment. `'card'` keeps each `evidence-row`'s bordered box; `'plain'` removes the border and corner radius from every `evidence-row`, for use inside an already-bordered container.

**Events:**

- `lr-stage-select` carries `{ stageId }` when a timeline bar is activated.
- `lr-stage-chunk-action` carries `{ stageId, action: 'open', chunkId, sourceId, anchor? }` for opening a chunk or
  `{ stageId, action: 'expand', chunkId, expanded }` for a disclosure.
- `lr-retrieval-disclosure-change` bubbles from the trace with readonly `detail.kind`,
`stageId` and `expanded`. It covers the evidence button, timeline selection that expands a stage,
and disclosures of nested chunks, which also carry `chunkId`. The trace no longer
dispatches `lr-toggle`; a former listener narrows on `detail.kind`.

```ts
trace.addEventListener('lr-retrieval-disclosure-change', ({ detail }) => {
  if (detail.kind === 'chunk') console.log(detail.stageId, detail.chunkId, detail.expanded);
  else console.log(detail.stageId, detail.expanded);
});
```

**Slots:** none.

**CSS parts:** `base`, `empty` (an `lr-empty` with a localized heading when there are no stages), `timeline` (the internal `lr-span-waterfall`), `evidence-list` (omitted when
no stage has evidence), `evidence-row` (omitted for a stage with no evidence), `evidence-toggle`,
`evidence-toggle-icon`, `evidence-body` (hidden while collapsed), `evidence-text`,
`metadata`, `metadata-entry`, `metadata-term`, `metadata-value` (shared metadata-list parts;
the existing `evidence-metadata`, `evidence-metadata-row`, `evidence-metadata-key`, and
`evidence-metadata-value` tokens remain on the same elements),
`evidence-metadata` (a `<dl>`), `evidence-metadata-row` (one key/value pair), `evidence-metadata-key`
(`<dt>`), `evidence-metadata-value` (`<dd>`), `chunk-inspector` (the stage-owned inspector), `limit`
(localized `role="note"` notice shown when a `stages` assignment exceeds the shared collection
snapshot limits, or when more than 500 stages would render evidence rows).

**Themeable custom properties:** `--lr-retrieval-trace-active-border-color` (default
`var(--lr-color-brand)`) — the border color of the `[part='evidence-row']` whose stage matches
`activeStageId`, leaving every other row on the resting border token. It is an inline `var()`
fallback at the point of use rather than a `:host` declaration, so it can be set on the element _or
on any ancestor_. Plus shared tokens otherwise.

**Optional peer deps:** none.

**Known gotchas:**

- Every stage starts collapsed; expansion state is internal `@state` keyed by stage id, not a
  controlled property. A stage's evidence (text, chunk inspector, metadata) is mounted only while
  it is expanded.
- Per-instance `.strings` reach the internal timeline and every evidence inspector. Only the
  inspector's own `lr-chunk-open` becomes `lr-stage-chunk-action`.
