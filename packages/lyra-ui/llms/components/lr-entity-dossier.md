<!-- GENERATED from llms/retrieval/lr-entity-dossier.md -->

# `lr-entity-dossier`

- **Import** `import '@aceshooting/lyra-ui/components/lr-entity-dossier.js';` (stable alias, registers tag)
- **Class** `LyraEntityDossier`, unregistered from `@aceshooting/lyra-ui/components/retrieval/entity-dossier/entity-dossier.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecated property** `withoutFocusButton` / `without-focus-button` since `unreleased`; use property `without-focus`; removal not before `41.0.0` — Action-hiding booleans omit the redundant -button suffix.
- **Optional peers** none
- **Themeable via** 11 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-entity-dossier`

Only text `confidence` fields reach the stat (`variant` falls back to `neutral`, non-array `rows` to none). `.strings` overrides reach every composed child.

Entity detail surface: a persistent header (`lr-entity-card` + an optional confidence `lr-stat`)
above an `lr-tab-group` strip whose default tab labels are Relationships (`lr-neighbor-list`),
Retrieved chunks (`lr-chunk-inspector`, the supporting chunks), and Grounding
(`lr-provenance-panel`). Pure layout — never fetches, ranks, or mutates graph/document state.

Relationships is the initial tab. Retrieved chunks and Grounding register and mount their content
on the first selection of each tab. Their tab-panel shells exist from the start. Once mounted, the
contents stay in place across tab switches so disclosure and component state are retained. When
`confidence` is set, `lr-stat` registers lazily on first render.

**Properties:**

- `entity: LyraEntity | null = null` (attribute: false) — `lr-entity-card`'s own `LyraEntity`;
  `null`, or an entity with a blank `id`, renders the shared `lr-empty` `noData` state in place of
  the whole dossier
- `confidence: LyraEntityDossierConfidence | null = null` (attribute: false) —
  readonly `LyraEntityDossierConfidence { label: string; value: string; unit?: string; variant?:
LyraVariant; exactValue?: string; caption?: string; rows?: readonly StatRow[] }` (exported by this
  module; `LyraVariant`
  is the shared semantic variant vocabulary and `StatRow` is `lr-stat`'s row type). All
  caller-supplied domain data, never routed through
  `localize()`. `null` omits the stat entirely — no placeholder
- `neighbors: LyraNeighborRow[] = []` (attribute: false) — forwarded verbatim to
  `lr-neighbor-list.rows` (`{ relation: string; direction: 'in' | 'out' | 'both'; node: LyraEntity }`)
- `chunks: LyraChunk[] = []` (attribute: false) — forwarded to `lr-chunk-inspector.chunks`; the
  evidence for _this entity's own_ summary/properties
- `provenance: LyraProvenance | null = null` (attribute: false) — forwarded to
  `lr-provenance-panel.provenance`; deliberately a separate input from `chunks` (the broader
  grounding chain, which may span other entities/relationships/communities). When the two
  coincide, set `chunks` to the array and `provenance` to `{ chunks }` with the same array
- `types: LyraNodeTypeStyle[] = []` (attribute: false) — readonly `{ id: string; label: string; color?: string;
shape?: 'circle' | 'square' | 'diamond' }`, the `lr-graph.nodeTypes` entry shape; forwarded to both
  `lr-entity-card` and `lr-provenance-panel`
- `thresholds: { high: number; medium: number } = { high: 0.75, medium: 0.5 }` (attribute: false) —
  forwarded to both `lr-chunk-inspector` and `lr-provenance-panel`
- `groupByRelation: boolean = false` (attribute `group-by-relation`) — forwarded to `lr-neighbor-list`
- `expandable: boolean = false` — forwarded to `lr-neighbor-list`
- `withoutFocus: boolean = false` (attribute `without-focus`, reflected; legacy
  `withoutFocusButton` / `without-focus-button` deprecated) — forwarded to
  `lr-entity-card`.
- `headingLevel?: LyraHeadingLevel` (attribute `heading-level`) — forwarded to `lr-entity-card`'s
  title, so the entity heading can sit at the page's outline level; `'none'` drops its heading
  semantics. Unset, the card uses level 3.
- `communityLabel: string = ''` (attribute `community-label`) — forwarded to `lr-entity-card`
- `label: string | null = null` (attribute `label`) — names the overall dossier group after a
  host `aria-label`, before the localized Details fallback. It does not rename the tab strip.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — as a JS-only property while
  the host attribute is absent, names the internal `lr-tab-group` strip. A non-empty authored host
  `aria-label` names the dossier as a whole: the host is then the sole named owner, so neither
  the inner group nor the strip repeats it

**Events:**

- `lr-entity-select` carries `{ entityId, occurrenceIndex? }` from an entity card, neighbor, community member or path node.
- `lr-node-expand` carries `{ nodeId }` from a neighbor row.
- `lr-chunk-open` carries `{ chunkId, sourceId, anchor? }` from the Retrieved chunks inspector or
  the Grounding panel's chunks.
- `lr-tab-show` carries `{ name }`, where `name` is `relationships`, `chunks` or `provenance`. The
  detail also has `tabId`, a deprecated second spelling of `name`.
- `lr-tab-hide` carries `{ name }` for the outgoing tab, immediately before `lr-tab-show`.
- `lr-entity-open` carries `{ entityId }` when a provenance chip opens.
- `lr-drill` carries `{ communityId }` from a provenance community card.
- `lr-relation-activate` carries `{ relation, sourceNodeId?, targetNodeId?, occurrenceIndex }` from a provenance path edge.
- `lr-retrieval-disclosure-change` bubbles from the dossier with readonly `detail.origin`
of `'supporting'` or `'provenance'`, plus `kind`, `section`, `expanded`, and `chunkId` for a chunk.
The dossier no longer dispatches `lr-toggle`; a former `lr-toggle` listener moves here and reads
`origin` to identify the panel.

```ts
dossier.addEventListener('lr-retrieval-disclosure-change', ({ detail }) => {
  if (detail.kind === 'chunk') console.log(detail.origin, detail.chunkId, detail.expanded);
});
```

**Slots:** none.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
(`load-error` part), and its next update tries again.

**CSS parts:** `load-error`, `base` (root, or the empty state's wrapper), `empty` (shown when `entity` is `null`),
`header`, `entity-card`, `confidence` (only when `confidence` is set), `tabs`, `neighbor-list`,
`chunk-inspector`, `provenance-panel`, `limit` (localized notice in a tab whose `neighbors`,
`chunks` or `provenance` exceeds the collection input limit, or for `entity`, `confidence` or `types` above it).

**Themeable custom properties:** shared tokens only.

**Optional peer deps:** none.

**Known gotchas:**

- The active tab is internal `@state`, not a controlled property — `lr-tab-group` already owns it, and a
  stale public property re-bound on an unrelated re-render would fight the user's own click.
- Tab labels reuse each composed child's own `localize()` key (`neighborListLabel`,
  `chunkInspectorLabel`, `provenancePanelLabel`), so a locale only translates each string once.

---
