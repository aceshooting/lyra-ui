<!-- GENERATED from llms/retrieval/lr-knowledge-graph-explorer.md -->

# `lr-knowledge-graph-explorer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-knowledge-graph-explorer.js';` (stable alias, registers tag)
- **Class** `LyraKnowledgeGraphExplorer`, unregistered from `@aceshooting/lyra-ui/components/retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** `d3-drag`, `d3-force`, `d3-selection`, `d3-zoom`; `@aceshooting/lyra-3d` only for extra features — see `llms/peers.md`
- **Themeable via** 20 parts, 14 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `toolbar`: `--lr-knowledge-graph-explorer-toolbar-bg`, `--lr-knowledge-graph-explorer-toolbar-border`, `--lr-knowledge-graph-explorer-toolbar-border-block-end`, `--lr-knowledge-graph-explorer-toolbar-padding`, `--lr-knowledge-graph-explorer-toolbar-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-knowledge-graph-explorer`

The default details card and neighbor list register when the first selection needs them. For server-rendered detail markup, import the entity-card and neighbor-list entries before rendering. Set `--lr-knowledge-graph-explorer-source-action-hover-bg` to customize the hovered control background.

`engine: Engine3dPreference = 'builtin'` forwards the renderer preference to the composed graph.
`engine="webgl"` requests its companion for the 3D view. `lr-engine-fallback` bubbles unchanged
with `{ from, to, reason }`. `nodeRenderer: LyraGraphNodeRenderer | null | undefined = undefined`
and `glow: boolean = false` forward the same custom-body and static-halo preferences to the graph;
`nodeRenderer` is property-only and `glow` reflects its boolean attribute. The graph
`lr-node-render-error` event bubbles through with its sanitized reason and optional nodeId.

Orchestration-level knowledge-graph surface: the `lr-graph` canvas plus entity search, type filters,
neighborhood expansion, pinned nodes, path finding between pins, node selection, and a details
overlay. Composes `lr-graph`, `lr-graph-legend`, `lr-entity-card`, `lr-neighbor-list`,
`lr-path-strip`, and `lr-popover.showAt()`.

`renderer`, `view`, `fitTo`, `highlight` and `nodeLabels` read as their defaults when the
attribute is removed or holds an unsupported value. `strings` reaches every composed `lr-*` child.
Its search field, details popover and buttons keep their own events inside the explorer, and a
slotted element's `lr-hide` never closes the details. Disconnecting or adopting the explorer
closes the details popover but keeps the selection, so details reopen on reconnect. A `null`
`entityDetails`, `nodeTypes` or `path` reads as empty.

Removing `query` restores `''` and clears the search input, results and search
dimming; later queries work normally.
Path-node `lr-entity-select` is consumed by the explorer and enters the same selection, graph
focus and details flow as other entity activations, emitting one `lr-selection-change`.
`lr-relation-activate` continues to pass through unchanged. The canonical search event fields remain
`query`, `matchCount`, `matchCountExact`, and `activeIndex: -1`.

With `graphSource` unset, the `input-limit` part preserves the outer `nodes` and `edges` admission counts before the
bounded model is passed to the graph. Counts describe retained/source root entries, independently
of filtering, search limits and child rendering.

`view: LyraGraphView = '2d'` and `camera?: LyraGraphCamera` forward the graph's spatial/list
options. `nodes[].position` supplies real x/y/z coordinates. The default remains the existing 2D
view; spatial/list views need no d3 peer. Search, filtering, selection, pinning and neighborhood
controls work with all views. User toolbar changes update the explorer's `view` before
`lr-graph-view-change { view }` bubbles. `lr-camera-change { camera }` bubbles unchanged, and spatial
popovers use `getNodeScreenPosition()` so their viewport anchor follows the projected node after
orbit, pan, dolly or focus. Spatial node activation includes optional world `z`; it never substitutes
screen pixels for the existing event's coordinate domain.

**Complete graph provider:** `graphSource: KnowledgeGraphExplorerSource | undefined`
(attribute: false) takes precedence over legacy `nodes`/`edges`; invalid defined providers fail
visibly. Setting `undefined` restores the current legacy model and local search/details behavior.
`KnowledgeGraphExplorerSource` is exactly the public `GraphSource` alias, forwarded unchanged to
the existing single `lr-graph` child.

```ts
import type { KnowledgeGraphExplorerSource } from
  "@aceshooting/lyra-ui/components/retrieval/knowledge-graph-explorer/knowledge-graph-explorer.class.js";
import type { GraphSource } from
  "@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js";
import type { LyraGraphSourceQuery, LyraGraphSourceSummary } from
  "@aceshooting/lyra-ui/data-sources.js";
```

The child owns global record pages, accepted bounded diagram scenes, camera/focus and bounded
exact selection lookup; the explorer adds no second source controller or loaded graph cache.
The source has immutable `revision`, same-revision `records` with `query`/`lookup`/`locate`, required
`scene(request)` and optional `overview(request)`. Record/scene summaries report complete
`{ nodes, edges }` counts. Global record keys are `'node:' + node.id` and `'edge:' + edge.id`, with
explicit stable edge IDs; user event payloads keep original entity/edge IDs. Full-source record
navigation is separate from the bounded accepted canvas scene: a source does not imply every
record is drawn simultaneously or that a global minimap is available. Source editing remains
read-only; existing editing/drag mutation controls do not become provider write operations.

`sourcePageNumber: number = 1` (`source-page-number`) is the child's one-based global record page;
`sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500, and size changes reset to
page 1. Readonly `sourceTotal: number | null` is the exact active filtered node/edge record total,
distinct from the complete graph summary. It is null without an accepted current total, without a
source, or for an invalid type catalog. The child retains at most 500 page records, diagram scenes
of at most 500 nodes/1,000 edges, and at most 32 active/focused lookup reservations. Lookup for
explorer selection shares that child lane rather than enumerating the graph. Source pagination,
node/edge kind and incident/global navigation remain available in the child.

The explorer toolbar is the sole search input in source mode; its legacy local match list is
absent. `query` supplies global provider search, with at most 65,536 UTF-16 units forwarded.
Toolbar query/type changes reset the child to global node scope rather than leaving an unrelated
edge/incident filter active. `lr-search-change` waits for the latest user query's accepted exact
source total, not a page-local count. It retains `{ query, matchCount, matchCountExact: true,
activeIndex: -1 }`; empty query reports zero. Direct controlled query assignments remain silent.

When `hiddenTypes` is nonempty, configured `nodeTypes` must describe the provider's complete type
catalog, with at most 500 canonical nonblank IDs, each at most 65,536 UTF-16 units and together at
most 2,000,000. The source query receives the positive complement of those IDs. With no hidden
types, no positive filter applies and unknown provider types remain navigable. A partial catalog
cannot represent a correct hidden-type complement. Hiding every configured type intentionally
suppresses/revokes record, scene and neighbor requests and reports zero scoped matches; it never
sends an empty positive array as a false claim that the entire graph is empty. The complete source
summary stays distinct. `source-status` explains all-hidden/invalid catalog state and `source-clear`
clears hidden types to restore the unfiltered scope. Existing `lr-hidden-types-change` reports
user commits; controlled assignments remain silent.

Controlled `selectedNodeId` resolves an off-scene original ID through exact lookup without moving
the record page, opening details or emitting selection. Only a current authoritative global
absence proof clears it silently. User entity activation resolves the exact original ID, updates
selection and emits the existing `lr-selection-change` once, then requires an accepted scene and
real mounted list-row or projected camera anchor before opening the details popover. Reentrant
selection listeners can revoke that continuation. The details `lr-neighbor-list` binds its source
only after actual opening and is synchronously unbound on close/source change; hidden closed
details do not fetch neighbors. Unknown degree is omitted unless `entityDetails` supplies it,
rather than inferred from the partial scene. Pins and `path` remain bounded host configuration;
the explorer does not look up every configured ID or compute a full graph traversal.

`revealSourceKey(key: string): Promise<boolean>` clears toolbar query/hidden types and delegates
global node/edge reveal to the sole child, without selection or detail activation. Keys retain the
canonical node/edge prefixes above. Missing, invalid, failed, obsolete, disconnected or unset-source
requests resolve `false`. Off-page list entity activation likewise clears toolbar scope before
its global focus/details flow. `fit`, `resetView` and `focusNode` retain the child's bounded current
scene semantics; they do not promise a full-source canvas fit.

Reassign even the same source, or call a keyless `requestUpdate()`, after revision/state changes.
Named presentation changes reuse accepted data. Source replacement/removal and lifecycle
transitions revoke obsolete controls, focus/selection continuations and popover/neighbor bindings.
Changed scope invalidates obsolete child requests and controls. The child's fixed page/scene/lookup scheduling keeps ignored-abort
physical calls occupied until settlement and coalesces newer intent. Existing original-ID
activation/expansion/path/pin/camera/view events keep their payloads and ownership; there is no
new source selection or editing event. `detail-neighbors` identifies the open-details neighborhood;
existing graph/legend/details parts remain applicable. The following local-array lookup/search
rules describe the legacy route unless a source qualification is stated.

**Properties:** (host-supplied data, identity-normalized before rendering)

- `nodes: LyraGraphNode[] = []`, `edges: LyraGraphEdge[] = []`, `nodeTypes: LyraNodeTypeStyle[] = []`,
  `communities: LyraGraphCommunity[] = []` (all attribute: false) — exactly `lr-graph`'s own types,
  projected through `lr-graph`'s shared nonblank, first-wins identity policy before derived lookups
  and forwarding: `LyraGraphNode { id: string; label?: string; accessibleLabel?: string;
  description?: string; radius?: number; color?: string; type?: string; expandable?: boolean;
  communityId?: string; position?: LyraGraphPosition }`, `LyraGraphEdge { id?: string; source: string; target: string; width?:
  number; label?: string; accessibleLabel?: string; description?: string; directed?: boolean;
  color?: string; dash?: number[] }` (source/target are node ids), `LyraNodeTypeStyle { id: string;
  label: string; color?: string; shape?: 'circle' | 'square' | 'diamond' }`, and
  `LyraGraphCommunity { id: string; label?: string; memberIds: string[]; color?: string }` — the full
  field-by-field semantics (color/shape resolution precedence, dangling-edge handling, hull
  membership, etc.) are documented in `llms/components/lr-graph.md`'s own **Properties** list.
- `entityDetails: Record<string, LyraKnowledgeGraphEntityDetails> = {}` (attribute: false) —
  `LyraKnowledgeGraphEntityDetails = Pick<LyraEntity, 'description' | 'properties' | 'degree'>`, i.e.
  `{ description?: string; properties?: Record<string, string | number>; degree?: number }`, keyed by
  node id. Merged onto the matching `LyraGraphNode` to build the entity shown in the details popover and
  neighbor rows. A node with no entry still renders: `degree` falls back to a live count derived from
  `edges` in the legacy route; source mode leaves unknown degree omitted;
  `description`/`properties` are omitted
- `path: LyraPathElement[] = []` (attribute: false) — host-supplied path-finding _result_, rendered
  via `lr-path-strip` (`{ kind: 'node'; node: LyraEntity } | { kind: 'edge'; relation: string;
directed?: boolean; reverse?: boolean }`). Empty renders no strip. The child registers on the
  first nonempty path; await `updateComplete` before accessing it. The `path` part shows localized
  loading or error status while unavailable. Clearing and replacing the path retries a failed load.

(self-managed but presettable/observable — this component toggles its own copy on interaction, the
same self-toggle-then-emit contract `lr-graph-legend` uses, so every feature works with zero host wiring)

- `hiddenTypes: string[] = []` (attribute: false) — forwarded to both `lr-graph.hiddenTypes` and
  `lr-graph-legend.hiddenTypes`; hidden nodes are also excluded from explorer search results,
  neighbor rows, and activation
- `selectedNodeId: string | null = null` (attribute `selected-node-id`) — drives
  `lr-graph.selectedNodeIds`; legacy selection drives the details popover, while controlled source
  selection resolves silently and user activation opens it. `null` shows no selection and keeps
  the popover closed
- `pinnedNodeIds: string[] = []` (attribute: false) — exactly two pinned nodes reveals the "Find
  path" action
- `query: string = ''` — the filter applied to the visible node
  set, driving `[part="search-results"]` and the search-match dimming forwarded to `lr-graph`. A node
  matches when the query appears in **any** name it can be known by — its `id`, its `label` or its
  `accessibleLabel` — each folded with the active locale, so a node named only through
  `accessibleLabel` is findable by the very name the search results, pinned chips and details
  popover already display for it, and a node carrying both a `label` and an `accessibleLabel` matches
  either. Presettable, so a host can deep-link straight into a filtered view; the toolbar's search
  box keeps it up to date afterwards. A missing or nonstring `label`/`accessibleLabel` is skipped
  while the node's valid string id remains searchable.

(presentation)

- `renderer: 'svg' | 'canvas' = 'svg'` — forwarded to `lr-graph.renderer`
- `fitTo: 'none' | 'container' = 'none'` (attribute `fit-to`) — forwarded to `lr-graph.fitTo`.
  `'container'` makes the composed graph draw at exactly the pane this component's own layout gave
  it — the reservation minus whatever the toolbar, search results, pinned row and path strip take,
  which is not derivable from `height` — and follow it live as the explorer is resized. `'none'`
  keeps forwarding the requested `width`/`height` below unchanged. See `fitTo`'s own entry in
  `llms/components/lr-graph.md`
- `fill: boolean = false` (reflected) — fills a parent with a definite block size (such as a dialog
  body, sized flex column, or grid cell): the host takes `block-size: 100%`, toolbar/result/pinned/
  path rows keep their height, and `[part="graph"]` flex-fills the remaining space (`flex: 1 1 0;
  block-size: auto; min-block-size: 0`) without `::part()` reach-ins. Pair with `fit-to="container"`
  to have the composed graph's drawing space track that flexed height automatically.
- `withoutLegend: boolean = false` (attribute `without-legend`, reflected) — omits the composed
  `lr-graph-legend` type-filter bar while keeping programmatic `hiddenTypes`, search, graph styling
  and details intact.
- `width: number | string = 800`, `height: number | string = 600` — a number of CSS pixels, or a
  CSS length in `px`, `rem`, `em`, `vw` or `vh` that the composed graph resolves to pixels; any other
  value uses the default. `height` also sizes the composed graph's own rendered box
  (`[part="graph"]`) once the explorer's own layout gives it room, the same fallback chain
  `lr-graph.height` uses on its own host
- `nodeLabels?: 'always' | 'zoom' | 'none'` (attribute `node-labels`) — forwarded to
  `lr-graph.nodeLabels`. Unset (the default) leaves the composed `lr-graph` to apply its own
  per-renderer default — see `nodeLabels`'s own entry in `llms/components/lr-graph.md`
- `highlight: 'selection' | 'hover' | 'none' = 'selection'` — what drives the dimming forwarded to
  `lr-graph`'s `dimmedNodeIds`/`dimmedEdgeIds`, on top of the always-active search-match dimming:
  `'selection'` dims by the selected node's immediate neighborhood; `'hover'` additionally dims by
  the pointer-hovered node while nothing is selected; `'none'` forwards
  empty arrays regardless of search/selection state, for a host driving dimming its own way
- `label?: string` — fallback name for the root group; omission uses localized
  `graphExplorerLabel`. A non-empty host `aria-label` makes the host the sole overall owner; an
  explicitly empty host label stays empty on the group

**Methods:** `fit(options?: { padding?: number })` frames every currently visible node in the composed
graph (forwards to `lr-graph.fit()`); `resetView()` is `fit()` with the default padding, for a
reset-view action; `focusNode(id, options?: { zoom? }): Promise<boolean>` centers a visible node
without selecting it or opening the details popover. A call just before insertion waits for the
first render if you append the element synchronously. It resolves `false` if the element stays
detached, the id is unknown or filtered out, or a later camera request supersedes it before
rendering. None change `selectedNodeId` or filters. In source mode,
`revealSourceKey(key: string): Promise<boolean>` reveals and focuses a global node or edge as
described above, after clearing the toolbar query and hidden types.

**Events:**

- `lr-selection-change-request` (`detail: { selectedNodeId: string | null, previousSelectedNodeId: string | null }`)
  — a user selection (graph node click, search result, neighbor row, path element or entity-card
  focus action) is about to change `selectedNodeId`, which still holds the previous id. Cancelable:
  `preventDefault()` keeps the current selection, opens no details and emits no
  `lr-selection-change`. A listener may instead resolve it by assigning `selectedNodeId` itself,
  which also suppresses the built-in commit. Closing the details popover and an invalidated
  selection clear without asking.
- `lr-selection-change` (`detail: { selectedNodeId: string | null, selectedNodeIds, selectedEdgeIds }`, the last two
  in `lr-graph`'s shape) — emitted after the explorer
  changes its own selection through search, graph, keyboard/neighborhood/path activation, or
  closing/invalidating the details selection. Clearing reports `null`. Direct host assignments to
  `selectedNodeId` remain silent, and one interaction emits at most once even when a composed
  child also reports its primitive click event.
- `lr-path-request` (`detail: { sourceNodeId: string; targetNodeId: string }`) — the "Find path" action was
  activated with exactly two nodes pinned. This component has no traversal algorithm; the host
  computes/fetches the path and assigns it back through `path`.
- `lr-pin-change-request` (`detail: { pinnedNodeIds: string[], previousPinnedNodeIds: string[] }`)
  — a pin toggle (details pin action or a pinned chip's remove button) is about to commit.
  Cancelable: `preventDefault()` keeps the current pins, announces nothing and emits no
  `lr-pin-change`. A listener may instead resolve it by assigning a new `pinnedNodeIds` array itself,
  which also suppresses the built-in commit. Any assignment counts, including writing back the
  current array itself. A listener that disconnects the explorer also cancels the commit.
- `lr-pin-change` (`detail: { pinnedNodeIds: string[] }`) — the complete updated array. Already
  self-applied before emitting, so reassigning back is optional.
- `lr-hidden-types-change-request` carries the proposed `{ hiddenTypes, previousHiddenTypes }`. Call
  `preventDefault()` to veto a change from the legend, the `source-clear` button or an entity opened
  from outside the filtered list, or assign a new `hiddenTypes` array to resolve it.
  Any assignment counts, including writing back the current array itself.
  For an entity from outside the list it comes after `lr-selection-change-request`. When only the types
  are refused, the entity is still selected and the types stay hidden, but a list that leaves the
  entity out cannot open its details.
- `lr-hidden-types-change` (`detail: { hiddenTypes: string[] }`) — the user changed which node
  types are hidden, in the same ways. Follows the same self-toggle-then-emit contract as `lr-pin-change`/
  `lr-search-change`, so reassigning back is optional.
- `lr-camera-change` (`detail: { camera: LyraGraphCamera }`) — bubbles unchanged from the graph;
  spatial detail popovers follow the newly projected node position.
- `lr-graph-view-change` (`detail: { view: LyraGraphView }`) — bubbles from the graph toolbar after the
  explorer updates its own view. Direct view and camera property assignments are silent.
- `lr-search-change` (`detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }`) —
  the user typed in the toolbar's search box, or opened an entity that is not in the source list, which clears
  the search once the selection is accepted. `query` is the canonical `LyraSearchChangeDetail`
  field name. `matchCount` is the same live node-filter total the result list and its live-region
  announcement compute in the legacy route (`0` while the query is empty). In source mode the
  event waits for the accepted global query total described above. `matchCountExact` is `true`
  for emitted accepted results.
  `activeIndex` is `-1`: this is a live node filter with no search cursor. The component
  has already applied the query to its own `query` property before emitting, so reassigning
  it back is optional and a direct host assignment stays silent.
- Bubbling straight through from composed children, unmodified: `lr-node-activate`
  (`detail: { nodeId, x, y, z? }`, world coordinates with z in spatial/list views), `lr-edge-activate` (`detail: { sourceNodeId, targetNodeId, edgeId? }`), `lr-community-activate`
  (`detail: { communityId }`), `lr-node-expand` (`detail: { nodeId }`, from `lr-graph` and/or `lr-neighbor-list`),
  `lr-relation-activate` (`detail: { relation, sourceNodeId?, targetNodeId?, occurrenceIndex }`, from `lr-path-strip`),
  `lr-node-enter` and `lr-node-leave` (`detail: { nodeId }`), `lr-edge-enter` and `lr-edge-leave`
  (`detail: { sourceNodeId, targetNodeId, edgeId? }`), and `lr-viewport-change` (`detail: { zoom, x, y }`).
- `lr-engine-fallback` (`detail: { from, to, reason }`) — forwarded from the graph when `engine="webgl"`
  steps down the fallback chain.
- `lr-node-render-error` (`detail: LyraGraphNodeRenderErrorDetail { reason, nodeId? }`) — forwarded from the graph when a
  custom `nodeRenderer` mesh batch is refused; the sanitized reason is `'callback'`, `'invalid'` or `'budget'`.

**Slots:** `details` — overrides the details popover's default content (an `lr-entity-card` with a
nested `lr-neighbor-list` and a pin toggle) entirely, including the two additive slots below.
Receives no data; an overriding consumer reads the selected entity from `selectedNodeId`/`nodes`
in the legacy route, or resolves the controlled original ID from its own provider in source mode. `detail-body` — additive content appended inside the default `lr-entity-card`'s body,
alongside its `lr-neighbor-list`; no effect while `details` is overridden. `detail-actions` —
additive content appended into the default `lr-entity-card`'s `actions` slot, beside its built-in
pin toggle; no effect while `details` is overridden.

**CSS parts:** `base` (`role="group"` unless a non-empty host label owns the component), `toolbar`,
`search` (the search `lr-input`), `legend` (the
composed `lr-graph-legend`), `search-results` (only while `query` is non-empty; at most 50 rows,
one tab stop moved with ArrowUp/ArrowDown/Home/End, while the announced count covers every match),
`search-result` (`role="listitem"` wrapping a `<button>`), `search-empty`, `search-limit` (a localized
shown/total notice when more than 50 nodes match), `input-limit` (outer node/edge admission notice),
`details-limit` (a localized shown/total notice when `entityDetails` is too large to keep), `pinned` (only while
`pinnedNodeIds` is non-empty), `pinned-heading`, `graph` (the composed `lr-graph`), `path` (only
while `path` is non-empty), `detail-popover`, `detail-card` (a localized message in its place when its code cannot load; the next node tries again),
`load-error` (a localized, announced message when the code of the details popover cannot load; the next activation tries again).
Source-mode parts: `source-status` (filter error or all-types-hidden feedback) and `source-clear`
(the action that clears hidden types). `detail-neighbors` is the details neighborhood;
its provider binding is active only while source-mode details are open.

**Themeable custom properties:** `--lr-canvas-reserved-height` (default
`var(--lr-size-24rem)`) sets the explorer's host block size and matches its pre-upgrade
reservation. The composed graph's own `[part="graph"]` box additionally falls back to the
explorer's `height` property (through a private custom property) beneath this same reservation
name, so setting `--lr-canvas-reserved-height` anywhere above the explorer overrides `height` for
the composed graph too. `--lr-knowledge-graph-explorer-source-action-hover-bg` (default
`var(--lr-color-brand-quiet)`) is the hover background of the source-mode `source-clear` action;
its pressed state mixes from the same value. Style the toolbar and its search field directly with
`--lr-knowledge-graph-explorer-toolbar-bg` (default `transparent`),
`--lr-knowledge-graph-explorer-toolbar-border` (default `0`),
`--lr-knowledge-graph-explorer-toolbar-border-block-end` (default `var(--lr-knowledge-graph-explorer-toolbar-border, 0)`; a line below the toolbar only),
`--lr-knowledge-graph-explorer-toolbar-padding` (default `0`),
`--lr-knowledge-graph-explorer-toolbar-radius` (default `0`),
`--lr-knowledge-graph-explorer-toolbar-gap` (default `var(--lr-space-s)`), and the search input
forwarding hooks `--lr-knowledge-graph-explorer-search-bg`,
`--lr-knowledge-graph-explorer-search-border-color`,
`--lr-knowledge-graph-explorer-search-padding-inline`,
`--lr-knowledge-graph-explorer-search-padding-block`, and
`--lr-knowledge-graph-explorer-search-radius` (unset by default so `<lr-input>` keeps its own
defaults). Retheme the composed graph through `lr-graph`'s own custom properties — `--lr-graph-node-fill`,
`--lr-graph-edge-color` (inherited directly by the inner `lr-graph` without host shadowing), `--lr-graph-cat-1` through `-8`, `--lr-graph-edge-label-halo`,
`--lr-graph-focus-halo-color`, `--lr-graph-selected-color`, `--lr-graph-dimmed-opacity`, and
`--lr-graph-hull-fill`/`-opacity` — documented in `llms/components/lr-graph.md`'s own
**Themeable custom properties** list.

**Optional peer deps:** `lr-graph`'s `d3-force`/`d3-drag`/`d3-zoom`/`d3-selection` set, transitively.

**Known gotchas:**

- The host defaults to `--lr-canvas-reserved-height` (`24rem`). An explicit height on the host
  bounds the whole explorer: `[part="base"]` fills it and
  `[part="graph"]` takes whatever the toolbar, search results, pinned row and path strip leave over,
  rather than the graph sizing itself from its own intrinsic aspect ratio. Within that allocation,
  the composed graph's own `height` property still contributes its configured block size (subject
  to `--lr-canvas-reserved-height` winning, and to flex-shrink if the host itself has no room to
  grow) — it is not purely cosmetic even though the host's own footprint is governed separately.
- A node's displayed name (search results, pinned chips, the details popover's accessible name)
  resolves `LyraGraphNode.label || LyraGraphNode.accessibleLabel || LyraGraphNode.id` — a node with
  only a spoken `accessibleLabel` (no visible `label`) still shows that text instead of falling
  straight through to its raw id.
- `lr-graph.getNodePosition()` and `lr-node-activate`'s `{ x, y }` are graph-_local_ drawing
  coordinates, never viewport pixels. For `renderer="svg"` this component resolves the real viewport
  rect from `event.composedPath()`'s `[part="node"]` element; for `renderer="canvas"` (no per-node
  DOM) it uses the click's `clientX`/`clientY`. While an svg-click popover stays open it re-anchors
  on every `lr-viewport-change` from the graph — no `requestAnimationFrame` polling loop.
- Selecting a node any _other_ way (search result, neighbor row, path element, keyboard Enter/Space
  on a graph node — which dispatches no native `click`) has no rect to read, so it calls
  `lr-graph.focusNode(id)` and anchors at the graph element's own bounding-box center instead; no
  continuous tracking applies on that legacy path. Source activation instead waits for the
  authoritative scene and real row/projected anchor described above.

---
