<!-- GENERATED from llms/retrieval/lr-neighbor-list.md -->

# `lr-neighbor-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-neighbor-list.js';` (stable alias, registers tag)
- **Class** `LyraNeighborList`, unregistered from `@aceshooting/lyra-ui/components/retrieval/neighbor-list/neighbor-list.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 14 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-neighbor-list`

Arrow keys, Home and End move between rows. Inline arrows switch between navigation and expansion. Source pagination registers on first use. For server-rendered pager markup, import the pagination entry before rendering. Set `--lr-neighbor-list-node-hover-bg` to customize the hovered control background.

One entity's relationship rows: relation, direction, neighbor, with per-row navigate and
expand-in-graph affordances. Never computes neighbors itself (the host derives rows from its own
graph data) and never mutates a graph.

A non-string `relation` renders empty and a blank or non-string neighbor `label` falls back to the
node id, instead of throwing or printing a coerced value. A `types` entry without a nonblank `label`
is ignored, so a later valid entry with the same `id` names the type, or the raw `type` shows.

With `graphSource` unset, the `limit` part reports retained/source relationship-row counts when input admission omits
rows. Virtualization covers the retained rows; it does not recover omitted source rows.

**Full-source neighborhood:** `graphSource: NeighborListSource | undefined`
(attribute: false) takes precedence over `rows`; invalid defined providers fail visibly.
Setting `undefined` restores the latest legacy rows. `NeighborListSource` aliases the public
`GraphSource` contract. This adapter queries its `records` only; it never requests a graph scene,
scans adjacency or copies the complete neighborhood.

```ts
import type { NeighborListSource, NeighborSourceDirection } from
  "@aceshooting/lyra-ui/components/retrieval/neighbor-list/neighbor-list.class.js";
import type { LyraGraphSourceQuery, LyraGraphSourceSummary } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`centerKey: string | null = null` (attribute: false) is a canonical `'node:' + originalId` key;
null shows a localized choose-center state with no query. Nonblank canonical node keys are at most
65,536 UTF-16 units. `sourceDirection: NeighborSourceDirection = 'both'` (`source-direction`)
accepts `'in' | 'out' | 'both'`; removing the attribute restores `'both'`, while an unsupported
value still fails the source query visibly. Property-only
`sourceNodeTypes: readonly string[] = []` accepts at most 500 input entries, then deduplicates/sorts
nonblank type IDs, each at
most 65,536 UTF-16 units and together at most 2,000,000 units. Invalid scopes fail visibly.
Scope/page-size changes return to page 1.

`sourcePageNumber: number = 1` (`source-page-number`) is one-based;
`sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500. Readonly
`sourceTotal: number | null` reports the authoritative matching neighborhood count after success,
or `null` without a source/center or while unavailable. A total shrink receives at most one
corrective last-page request. Pager navigation reaches the complete matching domain with at most
500 current native-button rows, independent of the legacy `virtualizeAt` threshold.

Source and `records` revisions must agree and remain immutable (nonempty string or finite number).
`records.query({ revision, locale, signal, pageNumber, pageSize, query })` receives
`{ kind: 'nodes', search: '', centerKey, direction: sourceDirection, nodeTypes: sourceNodeTypes }`.
It returns `{ rows, total, summary: { nodes, edges } }`; all counts are safe nonnegative integers,
with `total <= summary.nodes`. Each row is `{ key, order, value: { kind: 'node', value: node } }`,
where `key === 'node:' + node.id`, `order` is a safe canonical source ordinal, and page keys/orders
are unique. Returned rows exactly fill the requested in-bounds page. Closed own-data node
snapshots retain only `id`, optional `label`, `accessibleLabel` and `type`; strings are at most
65,536 units each and the page's projected text shares a 2,000,000-unit bound. Malformed/oversized
pages fail atomically. Group/facet metadata is not accepted. The provider owns full-source
indexing, order, neighborhood membership and summary truth beyond bounded consistency checks.

Source mode presents node neighbors without invented relation, per-row direction or group headers;
`groupByRelation` and legacy relation/direction/type-degree chrome do not apply. `expandable`
retains the native expand button. Activation emits unchanged `lr-entity-select { entityId }` and
`lr-node-expand { nodeId }` with original entity IDs, excluding the canonical `'node:'` prefix.

`revealSourceKey(key: string): Promise<boolean>` uses `records.locate(key, query, context)` to
find a matching global node, loads its page and focuses its exact row. It emits no select/expand
event. Invalid, absent, failed, superseded or disconnected requests resolve `false`; a same-page
reveal preserves live row/expand actions without another page query. Global lookup is required by
the records contract, but ordinary paging/reveal does not enumerate other pages or request scenes.

Reassign even the same source, or call a keyless `requestUpdate()`, after revision/state changes.
Named presentation updates reuse accepted data. Replacement, scope/page changes, disconnect and
adoption revoke obsolete controls/reveals. Page/lookup/locate lanes allow one physical provider
call each and only the latest queued intent; ignored aborts occupy their permits until settlement.
Bounded current/in-progress pages are retained, with no complete neighbor index. `source-status`,
`source-retry` and `source-summary` expose localized choose/loading/error/empty and shown/global
count states. Existing `base`, `row`, `node-label` and `expand-button` parts apply to source rows.
The following relationship-array rules describe the legacy route.

**Properties:**

- `rows: LyraNeighborRow[] = []` (attribute: false) — `LyraNeighborRow { relation: string; direction:
'in' | 'out' | 'both'; node: LyraEntity }`
- `types: LyraNodeTypeStyle[] = []` (attribute: false) — `lr-graph` `nodeTypes` pass-through that names
  each node's type by its label, as `lr-entity-card` does; lr-knowledge-graph-explorer and
  lr-entity-dossier forward theirs
- `groupByRelation: boolean = false` (attribute `group-by-relation`) — inserts a `group-header` row per
  distinct `relation`
- `separateRelations: boolean = false` (attribute `separate-relations`) — keeps one row per distinct
  relationship (node id, relation and direction) instead of one row per neighbor node
- `expandable: boolean = false` — renders a per-row expand-in-graph icon button
- `virtualizeAt: number = 100` (attribute `virtualize-at`) — row count above which the list virtualizes
- `label?: string` — fallback name for the stable group. Omission uses the localized neighbor-list
  label. A non-empty host `aria-label` makes
  the host the sole overall owner; an explicitly empty host label stays empty on the group

**Events:** `lr-entity-select` (`detail: { entityId }`, a row's node button was activated),
`lr-node-expand` (`detail: { nodeId }`, a row's expand button was activated — deliberately the same
name and detail shape as `lr-graph`'s own event, so one host handler serves both).

**Slots:** none.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base` (the stable root; it owns `role="group"` and the fallback name unless a
non-empty host `aria-label` owns the component, while a nested `role="list"` owns the rows below
`virtualizeAt`), `group-header` (only when `groupByRelation`; above
`virtualizeAt` this is the internal virtual-list's own group label, re-exported under the same
name), `row` (`role="listitem"`; above `virtualizeAt` this is the internal virtual-list's own row
wrapper, re-exported under the same name), `direction` (`aria-hidden` glyph; mirrors under RTL so an outgoing arrow points toward the neighbour), `relation`,
`node-label`, `node-meta` (secondary type/degree text, when present), `expand-button` (only when
`expandable`), `limit` (input-admission notice for the rows or `types`), `empty` (shown when `rows` is empty). Every part presents identically either side of
`virtualizeAt`.
Source-mode parts: `source-status` (loading, failure, empty or missing-center feedback),
`source-summary` (exact neighborhood total and current page count), and `source-retry`
(the current failed request's retry action).

**Themeable custom properties:** `--lr-neighbor-list-node-hover-bg` (default
`var(--lr-color-brand-quiet)`) — the hovered `node-label` background; its pressed state mixes from
the same value. Plus shared tokens.

**Optional peer deps:** none.

```html
<lr-neighbor-list expandable group-by-relation></lr-neighbor-list>
<script>
  document.querySelector("lr-neighbor-list").rows = [
    {
      relation: "works_for",
      direction: "out",
      node: { id: "e2", label: "Analytical Engine Co." },
    },
  ];
</script>
```

**Known gotchas:**

- `lr-node-expand`'s detail shape is intentionally identical to `lr-graph`'s own event of the
  same name, so a single listener wired to both handles "expand this node's neighborhood" uniformly.
- A row is exactly one `[part="row"]` element in both rendering paths. Above `virtualizeAt` that
  element is the internal virtual-list's own row wrapper (the component renders only the row's
  content into it), so a `::part(row)` rule applies once, not twice.
- Rows are identified by node id: later rows repeating the same node id are omitted first-wins. Set `separate-relations` (`separateRelations: boolean = false`) to identify rows by node id, relation and direction instead, so each distinct relationship to the same neighbor appears once. Blank node ids are omitted either way.
- A missing, blank, or nonstring `node.type` is omitted from that row's secondary metadata instead
  of being passed to locale formatting; the neighbor label and any valid degree remain visible.

---
