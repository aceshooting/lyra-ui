## `lr-path-strip`

Focus on a node survives clearing the path (it moves to the region) and repopulating it. The `limit` notice's total includes entries dropped at the collection boundary, and the notice also appears when no retained entry is valid. `.strings` overrides reach the scroller.

Set `--lr-path-strip-action-hover-bg` to customize the hovered control background.

A linear node → relation → node chain rendering "why A connects to B" (GraphRAG local-search
reasoning paths) as a compact, horizontally scrollable strip. One-dimensional and presentational: no
path finding, no branching, no per-element popovers.
Focus follows a surviving node or relationship when its position in the path changes.

**Properties:**

- `path: LyraPathElement[] = []` (attribute: false) — a flat alternating sequence:
  `{ kind: 'node'; node: LyraEntity } | { kind: 'edge'; relation: string; directed?: boolean;
reverse?: boolean }`
- `label?: string` — fallback name for the stable group. Omission uses the localized path label. A
  non-empty host `aria-label` makes
  the host the sole overall owner; an explicitly empty host label stays empty on the group

**Events:** `lr-entity-select` (`detail: { entityId, occurrenceIndex }`, a node element activated),
`lr-relation-activate` (`detail: { relation, sourceNodeId?, targetNodeId?, occurrenceIndex }`, an edge element activated —
source/target resolved from the adjacent node elements, `undefined` when the path is malformed at
that position. `occurrenceIndex` is the original supplied array position, so repeated entity ids
remain independently addressable).

**Slots:** none.

**CSS parts:** `base` (hosts the delegated roving-tabindex keydown handler), `node` (a `<button>`),
`relation` (a `<button>`), `arrow` (`aria-hidden`, logical — mirrors under RTL), `empty` (shown when
`path` is empty), `limit` (a localized note when the path has more than 200 valid elements; only the
first 200 render, navigate and emit events; the last rendered edge still reports the node that
follows it as `targetNodeId`).

**Themeable custom properties:** `--lr-path-strip-action-hover-bg` (default
`var(--lr-color-brand-quiet)`) — hover background of the node and relation controls; otherwise
shared tokens only.

**Optional peer deps:** none.

```html
<lr-path-strip></lr-path-strip>
<script>
  document.querySelector("lr-path-strip").path = [
    { kind: "node", node: { id: "a", label: "Ada Lovelace" } },
    { kind: "edge", relation: "wrote", directed: true },
    {
      kind: "node",
      node: { id: "b", label: "Notes on the Analytical Engine" },
    },
  ];
</script>
```

**Known gotchas:**

- Purely presentational rendering of a caller-supplied path — it never computes shortest paths or
  fetches relationship data itself, and never branches (one linear chain per instance).
- Blank node ids and blank relation labels are omitted. Repeated nonblank identities are deliberate
  path occurrences rather than duplicates; every event reports the supplied `occurrenceIndex`.

---
