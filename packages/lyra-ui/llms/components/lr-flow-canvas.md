<!-- GENERATED from llms/data/lr-flow-canvas.md -->

# `lr-flow-canvas`

- **Import** `import '@aceshooting/lyra-ui/components/lr-flow-canvas.js';` (stable alias, registers tag)
- **Class** `LyraFlowCanvas`, unregistered from `@aceshooting/lyra-ui/components/data/flow-canvas/flow-canvas.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 41 parts, 19 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `connection-line`: `--lr-flow-canvas-connection-line-color`; `node`: `--lr-flow-canvas-node-hover-outline-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-flow-canvas`

Calls to `fit()` and `focusNode()` before layout or while hidden use the next measurable viewport. Edge captions use an ellipsis when the space between their cards is too narrow. The edge keeps its full accessible name.

A pannable/zoomable DAG workflow canvas: positions HTML node cards, draws SVG edges between their
handles, runs a shared layered auto-layout for unpositioned nodes, and owns all selection/drag/
connect interaction. Editor gestures are opt-in with `nodes-draggable`,
`connectable`, and `droppable`. The component snapshots model inputs instead of retaining mutable
caller aliases, and reports edit intent for the host to apply.

With `graphSource` unset, node cards and edges outside the visible viewport are culled. Active and selected nodes, active
and selected edge endpoints, connection targets and their incident edges remain available.
Keyboard navigation retains the complete model order and pans to reveal its destination. Panning
queries retained geometry indexes; companion snapshots contain the complete admitted model.
Viewport culling preserves existing collection-admission limits and controlled model semantics.
Without a measurable viewport, including during SSR, the complete model is rendered.

For legacy array inputs, input/output handle IDs are reserved only after their complete handle record is admitted; unreadable
optional labels cannot suppress a later valid handle with the same ID.

Legacy node metadata uses a shared 50,000-position inspection budget per node assignment, at most
10,000 own keys per record and 16 descendant levels. Cloned JSON references and cycles are shared
across node data roots and frozen; non-plain leaves remain opaque. The `input-limit` part reports
node/edge or metadata admission loss separately from `layout-limit`. JavaScript key enumeration
itself can still scale with an individual object's key count.

Anchored Lyra overlays in a node's slotted content (a node menu, a tooltip) resolve the `fixed`
strategy by default, because a node is translated inside a scaled, clipped world where an
`absolute` overlay could never extend past the canvas; a trapped `fixed` overlay opens in the
browser top layer where the native Popover API exists. An authored `positioning-strategy`, an
ancestor `--lr-positioning-strategy`, or `lr-flow-canvas::part(node) { --lr-positioning-strategy:
absolute }` still wins. Wheel and pointer gestures that start inside an open node overlay stay its
own: scrolling a long menu scrolls it instead of zooming the canvas, and pressing its chrome does
not drag the node.

Horizontal RTL reflects the coordinate plane while authored cards, generated `lr-flow-node` cards,
native portable fallback cards and SVG edge labels retain readable content. Explicit physical model
coordinates remain unchanged.

Flow records and companion payloads are readonly public contracts. Consumers that need the types
without registering a component can import them from the side-effect-free module:

```ts
import type {
  FlowEdge,
  FlowHandle,
  FlowLayoutChangeDetail,
  FlowNode,
  FlowRunDecoration,
  FlowRunDecorations,
  FlowStructureSnapshot,
} from "@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js";
```

**Complete workflow source:** `graphSource: FlowCanvasSource | undefined`
(attribute: false) takes precedence over `nodes`/`edges`. Only `undefined` restores the latest
legacy inputs; invalid defined providers fail visibly without falling back to those arrays.
Provider identity/revision is caller-owned; the canvas admits bounded records and scenes.

```ts
import "@aceshooting/lyra-ui/components/lr-flow-canvas.js";
import type { FlowCanvasSource } from
  "@aceshooting/lyra-ui/components/data/flow-canvas/flow-canvas.class.js";
import type { FlowNode, FlowEdge, FlowStructureSnapshot } from
  "@aceshooting/lyra-ui/components/data/flow-canvas/flow-types.js";
import type { LyraGraphSource, LyraGraphSourceQuery, LyraGraphSourceSummary,
  LyraGraphOverview, LyraSourceBounds } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`FlowCanvasSource = LyraGraphSource<FlowNode, FlowEdge>`; the exact generic protocols are in
[shared source contracts](../shared/events-and-types.md). It provides `revision`, `records`,
`scene(request)` and optional `overview(request)`. Source and records revisions must agree and
be a nonempty string or finite number. `records` supplies `query`, `lookup` and `locate` for the
complete logical workflow, separately from the bounded positioned scene.

**Global record navigation:** `sourcePageNumber: number = 1` (`source-page-number`) is one-based;
`sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500. Readonly
`sourceTotal: number | null` is the accepted current record-query total, or null while unavailable
or without a source. Size/query changes return to page 1; an out-of-range page receives at most
one corrective last-page request and publishes the accepted corrected page. The navigator offers
nodes or edges, full-source search, incident-edge scope with in/out/both direction, endpoint
links, page entry/previous/next and global Home/End/Up/Down record navigation.

The navigator sends `LyraGraphSourceQuery`, initially
`{ kind: 'nodes', search: '', centerKey: null, direction: 'both', nodeTypes: [] }`.
Search is bounded to 65,536 UTF-16 units; these controls query the whole source rather than
filtering a loaded scene/page. `records.query({ revision, locale, signal, pageNumber, pageSize, query })`
returns `{ rows, total, summary: { nodes, edges } }`. Each row is `{ key, order, value }`, where
`value` is `{ kind: 'node', value: FlowNode }` or `{ kind: 'edge', value: FlowEdge }` and its key is
exactly `node:<id>` or `edge:<id>` with a nonblank original ID. Safe nonnegative canonical `order`
and keys are unique within a page; rows exactly fill the requested in-bounds page. The required
summary gives complete global node/edge counts; unfiltered total equals the matching summary
count, filtered/incident total cannot exceed it, and accepted scenes must agree with those counts.
Totals and summary counts are safe nonnegative integers.
Groups/tags are not accepted on this route. Invalid/duplicate/oversized responses fail atomically,
without local filtering, sorting or silent trimming. Record pages copy only bounded display fields
and edge endpoints; they do not materialize complete node metadata.

`revealSourceKey(key: string): Promise<boolean>` accepts canonical `node:<id>`/`edge:<id>`, clears
search/incident scope for that kind, uses global `locate`, loads the matching page and attempts to
focus its navigator row. It resolves false for unset/invalid/missing, failed or superseded work. This is
separate from synchronous `focusNode(id, options)`, which moves camera/focus only for a node
already known in the current scene and does not fetch globally. Reveal does not promise a camera
move or a new scene. Reveal, controlled paging/selection and rebind emit no activation or selection
event; actual row activation retains `lr-node-activate`/`lr-edge-activate` and selection payloads
with original IDs. Scene absence does not prove global record absence.

**Bounded scene and source geometry:** `scene` receives viewport bounds, at most 32 selected/focus
reservation keys, `nodeLimit: 500` and `edgeLimit: 1000`. It returns at most those exact node/edge
entries, global `total`, explicit `coverage: 'complete' | 'neighborhood' | 'aggregate'` and non-null
`worldBounds`. Requests include revision/locale/signal, `mode: 'viewport'`, `centerKey: null`,
`bounds` and `includeKeys`. Nodes require finite explicit entry positions inside authoritative world
bounds; an optional value position must agree. Position/world rectangle endpoints stay within ±1,000,000,
with nonnegative world dimensions and finite endpoints. Scene edge keys/endpoints must match
value IDs and resolve to nodes in that scene. Missing positions never trigger local auto-layout.
The record navigator announces changes to loading, errors and query results. A search or incident-edge scope shows the matching record count.
Endpoint actions identify the edge, the node and whether it is the source or target.
The same revision must keep world bounds and global totals consistent. `source-coverage` reports
shown versus global counts, rather than suggesting every record is drawn.

Source scenes preserve FlowNode type, accessible label, disabled state, input/output handles and
data, plus FlowEdge handles, label and tone. They read own data descriptors; accessors reject.
`data` accepts plain records/arrays of strings, finite numbers, booleans and null, with shared
references/cycles preserved in detached frozen copies. Opaque leaves such as functions or Dates
reject. Each container/handle collection allows at most 10,000 entries, descendant container depth
is at most 16, and metadata/handle inspection shares a 50,000-field scene budget. Each admitted
text/key is at most 65,536 UTF-16 units, with a 2,000,000-unit cumulative text ceiling per scene
or record-page response. Overflow fails the complete response without clipping. JavaScript's
eager own-key enumeration can still allocate/work in proportion to one input object's key count
before that object's entry limit is rejected; these bounds do not make provider work constant.

Provider-derived retained data covers the current record page (at most 500 rows), current scene
(at most 500 nodes/1,000 edges) and bounded geometry/overview. Controlled selection keeps its existing first-10,000
candidate-ID bound and preserves offscene IDs instead of pruning them by scene membership;
scene reservations are at most 32 keys. This route does not materialize the full provider workflow
or cache historic pages.
Page/locate work, scene and overview each keep their fixed request lanes, with one physical call
per lane and only the latest queued intent. Ignored aborts keep physical permits until settlement;
providers should settle promptly. Paging does not reset the camera or refetch an unchanged scene;
pan/zoom/resize changes the viewport scene without restarting the record query. Accepted overview
is reused across viewport changes.

Source mode disables model editing: drag/nudge/connect/drop/delete and full-array layout/model
mutations, including gestures started before the source was assigned. It does not force public
`readonly`; pan/zoom/navigation and minimap controls remain usable when unlocked. Public
`readonly` still locks viewport interaction and makes viewport-mutating methods inert. Source
mode emits no model-edit/layout event presenting a bounded scene as the complete workflow.
`fit()` frames accepted global world bounds; legacy `fit()` frames admitted node geometry.

Companion snapshots add optional
`source: Readonly<{ coverage: 'complete' | 'neighborhood' | 'aggregate'; total: LyraGraphSourceSummary;
worldBounds: LyraSourceBounds; overview: LyraGraphOverview | null }>` when accepted source bounds
are available. Their node/edge arrays remain bounded exact scene geometry. `locked` still means
public `readonly`. Optional `overview({ revision, locale, signal, limit: 1024 })` must describe
those exact world bounds with at most 1,024 finite contained nonoverlapping bins whose counts sum
to the global node total. Null/unavailable/rejected overview is distinct from accepted empty
bins; the minimap never invents a global overview from scene nodes. The frozen accepted overview
identity is shared across viewport notifications.

Reassign even the same source or call a keyless `requestUpdate()` after revision/state changes.
Named local presentation paints reuse accepted provider data unless source revision/effective
locale changed. Replacement, unset, disconnect and adoption revoke old provider callbacks, gestures
and effects; superseding query/reveal revokes obsolete record controls. Reconnect captures current
input. Source navigator/status parts are `source-navigator`, `source-controls`, `source-status`, `source-coverage`,
`source-records` and `source-record`. Loading, successful empty, missing record, record failure
and scene failure remain distinct localized states with current guarded retry controls. When a
record has focus, Up and Down move to the previous and next enabled records. Home and End move
to the first and last enabled records, including across pages. If a focused paging button
becomes disabled during a page change, the navigator keeps focus on an available page control.

The following array admission, legacy auto-layout and complete-model snapshot rules apply with
`graphSource` unset; source behavior is described above.

**Properties:**

- `nodes: readonly FlowNode[] = []` (attribute: false) — each record has readonly `id`, optional
  `type`, `position`, `data`, `accessibleLabel`, `inputs`, `outputs`, and `disabled`. A missing
  `position` opts into layered layout. String `data.label` and `data.description` feed the
  declarative fallback card. Assignment takes a detached, deeply frozen snapshot of plain
  arrays/records, omitting blank ids and later duplicates first-wins before layout, focus,
  selection, gestures, companion snapshots, and events. At most the first 10,000 source nodes are
  retained, with finite nested depth/entry budgets; reassign `nodes` after changes. Replacing the
  model cancels node-drag and connect gestures whose ids belonged to the old model and silently
  prunes selected ids that no longer exist. `disabled` marks a node non-actionable: it keeps its
  position and card content but cannot be selected/activated by click or keyboard, roving-tabindex
  navigation (arrow keys, Home/End) steps past it, it cannot be dragged even while
  `nodes-draggable`, and it is excluded from starting or receiving a new connection while
  `connectable` (an edge already touching it is left alone). Omitted or `false` renders the node
  normally.
- `edges: readonly FlowEdge[] = []` (attribute: false) — readonly `id`, `source`, `target`, optional
  handle ids, optional drawn `label`, and optional `tone: LyraVariant`. The canonical brand value is
  `brand`; the former `accent` value and `FlowEdgeTone` alias are not part of this contract. Blank
  ids and later duplicates are omitted first-wins before render, focus, selection, gestures,
  companion snapshots, and events. At most the first 10,000 source edges are retained, with finite
  nested depth/entry budgets; reassign `edges` after changes. Dangling endpoint references remain
  visible through the component's documented fail-closed edge-list/stub paths.
- `orientation: 'horizontal' | 'vertical' = 'horizontal'` (reflected) — downstream layout/handle axis
- `nodesDraggable: boolean = false` (attribute `nodes-draggable`)
- `connectable: boolean = false`
- `droppable: boolean = false` — accepts drops carrying the `FLOW_PALETTE_MIME_TYPE` payload a
  `lr-node-palette` drag sets, emitting `lr-node-add`. The decoded payload must be a plain record
  with a non-empty string `type`; text fields and total payload size are bounded.
- `readonly: boolean = false` (reflected) — freezes pan/zoom/drag/connect without touching the other
  gesture flags. Enabling it during a pan, node drag, pointer/keyboard connection, or palette drop
  cancels the active preview, rolls pan/node geometry back, clears transient state, and retires the
  window pointer listeners so a later release cannot commit. The legacy one-shot initial framing
  still applies to a `readonly` canvas, and waits until the canvas has a rendered size (a hidden tab or
  closed dialog is framed when it is first shown). Selection, `lr-node-activate`/`lr-edge-activate`
  and arrow-key navigation keep working, and the wheel and touch swipes scroll the page.
- `panWhileReadonly: boolean = false` (attribute `pan-while-readonly`, reflected) — keeps panning on a
  `readonly` canvas: dragging the background, the wheel (with Shift, or sideways on a trackpad) and
  the arrow keys on the viewport move over the graph and stop at its ends. The viewport is then a
  tab stop of its own, before the nodes. Zoom and editing stay
  locked. At an end the wheel scrolls the page; with `cooperativeGestures` a vertical wheel or swipe
  always does.
- `cooperativeGestures: boolean = false` (attribute `cooperative-gestures`, reflected) — shares
  scrolling with the page. The wheel zooms only while Ctrl or Meta is held; browsers that report a
  trackpad pinch as Ctrl+wheel keep pinch zoom. A vertical touch swipe scrolls the page, and a
  sideways one starts a pan. While `nodes-draggable` or `connectable` is set, nodes still take every
  touch drag. Unset, every vertical wheel over an unlocked canvas zooms it.
- `describePredecessors: boolean = false` (attribute `describe-predecessors`) — adds the nodes that
  lead directly to a node to its accessible name, for example “Node Merge, after Extract and Check”.
  A predecessor is named by its `data.label`, then its `accessibleLabel`, then its `id`, so a long
  `accessibleLabel` does not repeat in the names of later nodes. Names follow edge order in a localized `Intl.ListFormat` list; the first five are named and the
  rest counted (“and 2 more”). Repeated edges, loops and missing nodes are ignored. Edge names and
  selection announcements stay short.
- `withoutEdgeSelection: boolean = false` (attribute `without-edge-selection`) — leaves edges out of
  the arrow-key order and of pointer selection, so arrow keys, Home and End move between nodes only
  and `lr-edge-activate` does not fire. Each edge stays a named image, and `selectedEdgeIds` set by
  the application is still drawn.
- `presentation: FlowPresentation = 'canvas'` (`'canvas' | 'auto' | 'list'`) — see
  [list presentation](#list-presentation).
- `selectedNodeIds: readonly string[] = []`, `selectedEdgeIds: readonly string[] = []` (attribute:
  false) — seed or replace selection. Each assignment snapshots at most the first 10,000 ids,
  omits blank/later duplicates first-wins, and, with `graphSource` unset, prunes identities absent
  from the current canonical node/edge model. Reassign after changes. Activation and clear-selection gestures update frozen
  arrays before emitting `lr-selection-change`; model shrinkage prunes stale ids without claiming
  a user selection gesture occurred.
- `minZoom: number = 0.25` (attribute `min-zoom`), `maxZoom: number = 2` (attribute `max-zoom`)
- `initialMinZoom?: number` (attribute `initial-min-zoom`) — lowest zoom of the first automatic
  framing, kept within `minZoom` and `maxZoom`. A graph too long for it starts at its first layer
  instead of being shrunk until its cards are unreadable; combine it with `panWhileReadonly` on a
  `readonly` canvas. `fit()` still frames every node. Unset, the first framing shows every node.
- `grid: number = 8` — snap step in content px for drags/nudges/drop positions (`0` disables
  snapping); also the dotted background's base spacing
- `layerGap: number = 64` (attribute `layer-gap`), `nodeGap: number = 24` (attribute `node-gap`) —
  auto-layout layer/sibling spacing. The canvas measures rendered cards in layout space before its
  first pass; live changes to orientation, gaps, or card size trigger a new pass.
- `decorations: FlowRunDecorations | null = null` (attribute: false) — the state of a node, its
  `statusLabel` or the built-in status name, is part of the accessible name of its control (“Node
  Merge, Running”), so leave it out of `accessibleLabel`. Value:
  `Record<nodeOrEdgeId, FlowRunDecoration>`, where `FlowRunDecoration` has `status` plus optional
  `progress`, `durationMs`, and `detail`; assignment is detached, deeply frozen, bounded to 10,000
  keys plus finite nested depth/entry budgets, and invalid statuses and records with unreadable `status`, `progress`, `durationMs` or `detail` fields are omitted independently, retaining valid neighbors. Reassign the
  record after changes. Usually supplied by `lr-flow-run-status`.
- `accessibleLabel: string | null = null` (attribute `aria-label`)
- `viewport` (readonly getter) — a frozen `{ x, y, zoom }` snapshot

<a id="list-presentation"></a>**List presentation:** for a small graph at a narrow width.
`presentation="auto"` replaces the pan/zoom surface with a list while the canvas is narrower than
`--lr-flow-canvas-list-breakpoint` (default `var(--lr-size-30rem)`); `presentation="list"` always
does. The width is the canvas's own allocation, not the browser window's. The list needs no panning:

- Nodes appear in downstream order, layer by layer, in one ordered list. A connector marks each new
  layer, and every node shows what it follows (“After Extract and Check”), also as the description of
  its control.
- Nodes of one layer (`[part="list-layer"]`) stand side by side where each has at least
  `--lr-flow-canvas-list-item-size` (default `var(--lr-size-20rem)`); `100%` keeps one per line.
- The same cards are used, authored or built in, with run decorations but without connection
  handles. Selection, `lr-node-activate`, `lr-selection-change`, arrow keys, Home/End and
  `focusNode()` work as on the canvas. Focus stays on its node when the presentation changes.
- Edges are not drawn or focusable, so edge labels and `lr-edge-activate` are not available. Nodes
  cannot be dragged, connected or deleted.
- The canvas takes the height of its list; an explicit outer `block-size` makes it scroll inside.
  Overlay slots move above and below the list, and slotted `lr-flow-controls` and `lr-flow-minimap`
  are hidden.
- Every node is rendered, so keep it for small graphs. It does not apply while `graphSource` is set,
  whose record navigator already is a list.

For a canvas inside a page, combine them:
`<lr-flow-canvas readonly presentation="auto" cooperative-gestures describe-predecessors>`.

**Methods:** `setViewport({ x, y, zoom })`, `zoomIn()`, `zoomOut()`, `resetZoom()`,
`fit(options?: { padding?: number })` (frames legacy admitted nodes or source global world bounds),
`focusNode(id, options?: { zoom?: number; reveal?: boolean })` (pans/zooms to one currently known node and moves
focus onto it; `{ zoom }` sets the zoom, and `{ reveal: true }` keeps the zoom, pans only when the node
is outside the viewport and also works while `readonly`), `toContentPoint(clientX, clientY)` (maps a
pointer position to content coordinates, RTL-aware), `registerCompanion(cb: (snapshot:
FlowStructureSnapshot) => void): () => void` — the subscription `lr-flow-minimap` uses to read
live node/edge/viewport geometry without this canvas ever importing the minimap.
`revealSourceKey(key: string): Promise<boolean>` provides the global record navigation described above.
All viewport-mutating methods, including `focusNode()` without `reveal`, are inert while `readonly`.
To return focus to a step of a read-only graph, call `focusNode(id, { reveal: true })`. Coordinate mapping
and companion subscription remain available because neither mutates viewport or edit state.
Each companion observer receives its own deeply frozen `FlowStructureSnapshot`: readonly node and
edge geometry/status arrays (shared between observers and reused, by identity, across
viewport-only frames until the structure changes), viewport `{ x, y, zoom, width, height, minZoom, maxZoom }`, and the
effective `readonly` state (as the snapshot's `locked` key), `orientation`, `layerGap`, and `nodeGap`. Zoom bounds are finite, positive, and
sorted even when public inputs are invalid or reversed. Source snapshots additionally carry the
accepted `source` descriptor above; their scene arrays do not imply full-source coverage.

**Events:** `lr-node-activate` (`detail: { nodeId }`), `lr-edge-activate` (`detail: { edgeId,
sourceNodeId, targetNodeId }`),
`lr-selection-change` (`detail: { selectedNodeIds, selectedEdgeIds }`; only when the selection changes, so re-activating the sole selected item emits just its activate event), `lr-node-move` (`detail: { nodeId,
position, previous }`), `lr-connect` (`detail: { source, target, sourceHandle, targetHandle }`),
`lr-node-add` (`detail: { type, position }`, from a palette drop), `lr-selection-delete`
(`detail: { nodeIds, edgeIds }`; Delete/Backspace on an editable, non-`readonly` canvas only), `lr-viewport-change` (`detail: { x, y, zoom }`),
`lr-layout-change` (`detail: { positions, truncated }`, fired after an auto-layout pass places
previously unpositioned nodes). Every detail and nested coordinate/array is readonly and frozen.

**Slots:** default (consumer-authored cards matched by `node-id` and assigned to generated
`node-{id}` slots), `top-start`, `top-end`, `bottom-start`, `bottom-end`. Each rendered node has a
declarative shadow-DOM fallback card, so SSR and hydration do not depend on imperative light-DOM
card creation. An authored card replaces only its matching fallback; unmatched cards are unslotted
with a warning. Opposite-side companion slots share wrapping rails in narrow allocations. With
`graphSource` set, the rails sit over the viewport and never cover the source navigator, and
authored cards receive the same pushed node, selection and decoration state as in array mode.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `viewport`, `background`, `edges`, `edge`, `edge-label`, `edge-hit-area`,
`arrowhead`, `list`, `list-layer` (the nodes of one layer), `list-item` (carries `data-layer-start` when it opens a layer) and
`list-relation` (the list presentation), `stub`
(a dangling-edge stub line), `connection-line` (in-progress connect gesture), `node`, `empty`,
`node-control` (the native per-node roving/activation control), `live-region`, `edge-list` (a
visually hidden list only for dangling/unrenderable edges), `layout-limit` (a visible notice whose
announcement uses the shared light-DOM polite sink), `input-limit` (node/edge or metadata
admission notice), `overlay-rail`, and the
fallback-card parts `node-card`, `node-card-base`, `node-card-surface`, `node-card-header`,
`node-card-heading`, `node-card-status`, `node-card-progress`, `node-card-body`, `node-card-toolbar`,
`node-card-handle`, `node-card-handle-input`, and `node-card-handle-output`. A node whose `type`
normalizes to a safe part token also exposes `node-type-{value}`. A selected node wrapper carries
`data-selected`; its hidden `node-control` exposes the state as `aria-pressed`.

With `graphSource` set, additional CSS parts are `source-navigator` (complete-source record navigation), `source-controls`
(query and page controls), `source-records` (the bounded current page), `source-record` (one record
with incident-edge or endpoint actions), `source-status` (record/scene loading, failure and count
text), and `source-coverage` (accepted scene coverage relative to complete node/edge totals). `source-status` also appears, with a retry button
and an announcement, when the code for a source or for the automatic layout could not be loaded; the
canvas is then framed with the positions it has.

`live-region` is a visually hidden, `aria-hidden` mirror of the latest item/gesture message. The
actual messages are flushed to the document's shared light-DOM polite sink; mount is silent, and
identical repeated messages are appended as separate announcements.

**Themeable custom properties:** `--lr-canvas-reserved-height` (default
`var(--lr-size-24rem)`) controls the host's default block size and matches the pre-upgrade
reservation stylesheet; an explicit outer `block-size` still wins. `--lr-flow-canvas-list-breakpoint`
(default `var(--lr-size-30rem)`) is the width below which `presentation="auto"` shows the list; it is
read when the canvas is resized. `--lr-flow-canvas-grid-size`
(default: the finite `grid` property, or `8px`; dotted background spacing) can be set on the canvas
or a theme ancestor to override that property-derived fallback. Each edge tone colors its stroke
and the arrowhead marker it references:
`--lr-flow-canvas-edge-neutral-color` (default `var(--lr-color-border)`),
`--lr-flow-canvas-edge-brand-color` (default `var(--lr-color-brand)`),
`--lr-flow-canvas-edge-success-color` (default `var(--lr-color-success)`),
`--lr-flow-canvas-edge-warning-color` (default `var(--lr-color-warning)`), and
`--lr-flow-canvas-edge-danger-color` (default `var(--lr-color-danger)`).
`--lr-flow-canvas-connection-line-color` (default `var(--lr-color-brand)`) colors
`[part="connection-line"]`, the in-progress ghost path drawn while dragging a new connection from a
node's output handle, independent of a finished edge's own `-edge-*-color` tone above.
`--lr-flow-canvas-march-duration` (default
`var(--lr-duration-ambient)`, running-edge march animation duration; this is a time-only value, not
the `--lr-transition-ambient` duration/easing shorthand, because the animation supplies its own
`linear` timing function), and
`--lr-flow-canvas-node-selected-outline-color` (default `var(--lr-color-brand)`) controls the
selected-node outline. It is an inherited inline fallback, so it can be set on the canvas or a theme
ancestor without retinting the library-wide brand token. The same pattern applies to:
`--lr-flow-canvas-node-connect-invalid-outline-color` (default `var(--lr-color-danger)`) — outline of
a node that is an invalid connect-gesture drop target; `--lr-flow-canvas-node-connect-target-outline-color`
(default `var(--lr-color-brand)`) — outline of a node that is a valid connect-gesture drop target; and
`--lr-flow-canvas-drop-active-outline-color` (default `var(--lr-color-brand)`) — outline of the
viewport itself while a palette item is dragged over it (`droppable`). A fifth,
`--lr-flow-canvas-node-hover-outline-color` (default `var(--lr-color-border-strong)`) — the
mouse-hover preview of a node's own `:focus-visible` ring — exists for a different reason than the
four above. Set it to `transparent` to opt out of the hover treatment.

**Optional peer deps:** none.

```html
<lr-flow-canvas
  id="canvas"
  nodes-draggable
  connectable
  droppable
  style="height:480px"
>
  <lr-flow-controls slot="bottom-start" for="canvas"></lr-flow-controls>
  <lr-flow-minimap slot="bottom-end" for="canvas"></lr-flow-minimap>
  <lr-flow-run-status slot="top-start" for="canvas"></lr-flow-run-status>
</lr-flow-canvas>
<script>
  const canvas = document.getElementById("canvas");
  canvas.nodes = [
    { id: "a", data: { label: "Fetch" } },
    { id: "b", data: { label: "Transform" } },
  ];
  canvas.edges = [{ id: "a-b", source: "a", target: "b" }];
  canvas.addEventListener("lr-node-move", (e) => {
    canvas.nodes = canvas.nodes.map((n) =>
      n.id === e.detail.nodeId ? { ...n, position: e.detail.position } : n
    );
  });
</script>
```

**Known gotchas:**

- `nodes` and `edges` are controlled inputs: move, connect, add, and delete events are requests the
  host applies back. Selection is hybrid state: `selectedNodeIds`/`selectedEdgeIds` accept external
  replacement, while node/edge activation and clear-selection gestures update them internally and
  emit `lr-selection-change`.
- Re-assigning the identical array or record to `nodes`, `edges`, `selectedNodeIds`,
  `selectedEdgeIds` or `decorations` is a no-op, so a parent re-render never cancels a drag or
  connection, re-runs layout, or resets selection. Assign a new array/record to change it.
- Auto-layout (via the dependency-free `layeredLayout()` util) only ever positions nodes that are
  missing an explicit `position`; a node the host has already positioned is left exactly where it is
  and, when its resolved center is nonnegative and within the safe-integer range, is used as a fixed
  anchor for the rest of the layout pass. Negative and larger finite coordinates remain rendered
  and caller-controlled but are omitted from the bounded utility's fixed-anchor input. The utility
  bounds virtual ordering work. If that ceiling is reached, the canvas renders a localized `layout-limit` status and sets
  `lr-layout-change.detail.truncated` to `true`; positions remain usable. Call the public utility
  directly with `maxVirtualWaypoints` when an application needs a different work ceiling.
- `droppable` only accepts drags carrying the exact `FLOW_PALETTE_MIME_TYPE` MIME type a
  `lr-node-palette` drag sets — the two components can never disagree on the payload shape because
  they share one exported constant.
- Pan/drag/zoom track the pointer's physical direction; under an RTL ancestor the pan and node-drag
  deltas are mirrored so content still visually follows the cursor, matching every other
  RTL-mirrored surface in this library. Node cards sit in the same physical coordinate plane as
  edges, `fit()`, drop points and `toContentPoint()` in both directions and orientations.
- Only a primary-button press (and only the first touch) starts a pan, node drag or connection;
  the click a browser synthesizes after a moved node drag is not an activation. An unreleased
  connection ends on Escape (wherever focus is; the key is then handled, so the selection and an
  enclosing overlay stay as they are) or when the window loses focus, which also abandons a pan or
  node drag whose pointer could not be captured. On a canvas that is both
  `nodes-draggable` and `connectable`, a press on an output handle starts a connection.
- The dotted `background` part always covers the viewport, whatever the pan and zoom; it follows
  them by background offset and size rather than being a fixed-size layer inside the world.
- `toContentPoint()` and emitted positions are always finite and never `-0`. Unpositioned node ids
  such as `__proto__` appear as own keys in `lr-layout-change` positions, and decorations are read
  only from the record's own keys.
- A whitespace-only `data.label` names a node by its id; a whitespace-only edge `label` draws no
  caption. A host `aria-describedby` reaches the focusable viewport, and `strings` overrides reach
  the default node cards.
- Focus on a node, edge or navigator control that an update removes or disables moves to the
  next available item (or the viewport) instead of the document. Keyboard connect mode ends when
  focus leaves the source node's control, and Ctrl/Cmd+Arrow does not move nodes while
  it is active. Escape inside a node's card content returns focus to that node.
- A drag passing over a node keeps the drop highlight; under forced colors the focused drop
  target keeps a system-colored focus indicator.

**Additional API surface:**

- `part="edge-hit-area"` — The transparent wide pointer target behind an edge.
- `part="node-control"` — The visually hidden, roving selection button for a node.
- `--lr-flow-canvas-node-selected-outline-color` — Outline color of a selected node. Default: `var(--lr-color-brand)`.
- `--lr-flow-canvas-node-disabled-opacity` — Opacity of a node whose `FlowNode` entry sets
  `disabled`. Default: `var(--lr-opacity-disabled)`.
- `--lr-flow-canvas-node-fallback-inline-size` / `--lr-flow-canvas-node-fallback-block-size` — card
  size assumed for layout and fitting before a node is measured. Defaults:
  `calc(var(--lr-size-10rem) + var(--lr-size-1rem))` / `var(--lr-size-4rem)`.

---
