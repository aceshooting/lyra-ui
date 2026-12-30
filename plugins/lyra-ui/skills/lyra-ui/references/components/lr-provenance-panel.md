<!-- GENERATED from llms/retrieval/lr-provenance-panel.md -->

# `lr-provenance-panel`

- **Import** `import '@aceshooting/lyra-ui/components/lr-provenance-panel.js';` (stable alias, registers tag)
- **Class** `LyraProvenancePanel`, unregistered from `@aceshooting/lyra-ui/components/retrieval/provenance-panel/provenance-panel.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 10 parts, 3 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `header`: `--lr-provenance-panel-header-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-provenance-panel`

An entity `label` or `type` that is not text is ignored instead of coerced. `.strings` overrides reach every composed child.

The grounding breakdown for one answer: a sectioned disclosure panel (Entities / Relationships /
Communities / Text chunks) composing this family's own pieces. The chat ↔ graph ↔ document glue
component. Pure projection + event conduit: no fetching, no graph/viewer imports, no persistence.

Malformed type rows are ignored during lookup, preserving valid later matching records and the
existing immutable collection ownership.
When relationship rows are reordered, focus follows the same surviving relationship path. The
default entry registers `lr-entity-chip`, `lr-path-strip`, `lr-community-card`,
`lr-chunk-inspector`, and `lr-empty` lazily on first render of the section or empty state that uses
them; `updateComplete` waits for that registration and each child's first render. For
server-rendered child markup, import those child entries before rendering.

**Properties:**

- `provenance: LyraProvenance | null = null` (attribute: false) — `LyraProvenance { entities?:
LyraEntity[]; relationships?: { path: LyraPathElement[] }[]; communities?: LyraCommunity[]; chunks?:
LyraChunk[] }`; each present array renders through the matching sibling component (`lr-entity-
chip` row, one `lr-path-strip` per relationship, `lr-community-card`, `lr-chunk-inspector`);
  `null` or every section empty renders the overall empty state. Non-array nested collections are
  treated as empty; malformed relationship records and blank/later-duplicate entity, community, or
  chunk ids are omitted without hiding valid neighboring records
- `types: LyraNodeTypeStyle[] = []` (attribute: false) — forwarded to the Entities section's chips
- `thresholds: { high: number; medium: number } = { high: 0.75, medium: 0.5 }` (attribute: false) —
  forwarded to the Text chunks section's `lr-chunk-inspector`
- `label?: string` — fallback name for the stable overall group; omission uses the localized panel
  label. A non-empty host `aria-label`
  makes the host the sole overall owner; an explicitly empty host label stays empty

**Events:**

- `lr-entity-select` carries `{ entityId, occurrenceIndex? }` from a chip, community member or path node. Only path nodes supply `occurrenceIndex`.
- `lr-entity-open` carries `{ entityId }` on a chip double-click or Space.
- `lr-drill` carries `{ communityId }` from a community title, drill button or overflow chip.
- `lr-relation-activate` carries `{ relation, sourceNodeId?, targetNodeId?, occurrenceIndex }` from a path edge.
- `lr-chunk-open` carries `{ chunkId, sourceId, anchor? }` from the chunk inspector.
- `lr-retrieval-disclosure-change` is a bubbling, composed notification with readonly
`{ kind: 'section', section, expanded }` or `{ kind: 'chunk', section: 'chunks', chunkId, expanded }`.
`section` is `'entities' | 'relationships' | 'communities' | 'chunks'`. The panel no longer
dispatches `lr-toggle`; a former listener narrows on `detail.kind`.

```ts
panel.addEventListener('lr-retrieval-disclosure-change', ({ detail }) => {
  if (detail.kind === 'chunk') console.log(detail.chunkId, detail.expanded);
  else console.log(detail.section, detail.expanded);
});
```

**Slots:** none.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `section`, `header` (a section's disclosure `<button>`), `toggle` (the header's
chevron; rotated while expanded, mirrored under RTL), `count` (a section's
full item-count badge), `body` (stable `aria-controls` target; heavy rows mount only while expanded),
`limit` (localized notice above 500 rows per section, or when `provenance` or `types` exceeds the collection input
limit), `entity-row` (the wrapping row of entity chips
inside the entities section), `empty` (shown when every section is empty).

**Themeable custom properties:** `--lr-provenance-panel-entity-justify` (default `flex-start`) —
main-axis packing of the entity-chip row; `center` centers every line, the wrapped final one
included. Justifying `::part(body)` cannot do this, because the row fills the body's inline size.
Plus shared tokens.

**Optional peer deps:** none.

```html
<lr-provenance-panel></lr-provenance-panel>
<script>
  document.querySelector("lr-provenance-panel").provenance = {
    entities: [{ id: "e1", label: "Ada Lovelace", type: "person" }],
    chunks: [
      { id: "c1", text: "Revenue grew 12%…", score: 0.91, sourceId: "doc-1" },
    ],
  };
</script>
```

**Known gotchas:**

- Composes `lr-entity-chip`, `lr-path-strip`, `lr-community-card`, and `lr-chunk-inspector`
  directly rather than reimplementing their rendering — events from those inner components (e.g.
  `lr-entity-select`, `lr-chunk-open`) still bubble/compose up through this panel's light DOM
  for the host to handle in one place.
- The four sections are derived once per `provenance` assignment, so toggling a section header
  never rebuilds the chunk inspector's input.

**Pointer-state tokens:** `--lr-provenance-panel-header-hover-bg` (default `var(--lr-color-brand-quiet)`) and `--lr-provenance-panel-header-active-bg`.

---
