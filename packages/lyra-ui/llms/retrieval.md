## Current event migration

Listen for `lr-entity-select` from community cards and relationship paths, and for
`lr-selection-change` from retrieval results and the source picker. Dashboard events are
`lr-metric-change-request`, `lr-slice-change-request` and `lr-run-activate`. Disclosure controls emit
`lr-toggle` with `expanded` and, for an item, `itemId`; the older component-specific event names are
no longer emitted. The composite panels (`lr-entity-dossier`, `lr-memory-panel`,
`lr-provenance-panel`, `lr-retrieval-trace`) emit only `lr-retrieval-disclosure-change`. The `lyra-v25` migration profile reports detail or event-reach changes that
cannot be rewritten mechanically.

## Breaking changes in 23.0.0

Retrieval components now use only their canonical density and visibility properties: use `size="s"`
instead of `compact`, and the documented `without-*` properties instead of the former positive or
`hide-*` aliases. Graph data and selection use `edges`, `selectedEdgeIds`, and `dimmedEdgeIds`;
use `edge-distance`, `with-edge-labels`, and explorer `query`. Source-card headings use `heading`;
native `title` remains an independent browser tooltip.

Listen for `lr-edge-enter`/`lr-edge-leave` with `edgeId`, `lr-community-activate`,
`lr-toggle` for chunk disclosures, and `lr-retrieval-disclosure-change` for memory disclosures; the aliases removed in that release are no
longer emitted. Graph and explorer use `lr-node-activate`/`lr-edge-activate`. Style graph
nodes and edges with `--lr-graph-node-fill` and `--lr-graph-edge-color`; the old token fallbacks are removed.

## `lr-graph`

Both SVG and canvas expose up to 200 entries in the screen-reader data list. Source pagination registers when the navigator first renders. For server-rendered pager markup, import the pagination entry before rendering. Set `--lr-graph-spatial-control-hover-bg` to customize the hovered control background.

**Optional WebGL engine:** `engine: Engine3dPreference = 'builtin'` accepts `'builtin'`
or `'webgl'`; invalid values normalize to `'builtin'`. The 3D view lazily requests
`@aceshooting/lyra-3d/graph` when WebGL is selected; 2D ignores this preference. Failure falls
back to built-in spatial rendering and then the paginated list. Localized feedback accompanies
`lr-engine-fallback` with `{ from, to, reason }`; reasons are `'unavailable'`, `'unsupported'`,
`'context-lost'` or `'error'`. Re-assigning the current `engine` value retries a failed 3D
renderer without refreshing data (it never re-queries `graphSource`).

**Custom 3D bodies:** `nodeRenderer: LyraGraphNodeRenderer | null | undefined = undefined`
(property only) supplies a synchronous mesh callback for local `view="3d" engine="webgl"` scenes.
`LyraGraphNodeRenderContext` contains frozen `{ id, index, node? }`; `index` is the filtered render
row, and `node` is present for record inputs. Typed columns supply identity/index without record
materialization. Return `null`/`undefined` for the standard body, or `LyraGraphNodeMesh` with
non-indexed Float32Array `positions` (9 values per triangle), `normals` (one outward unit XYZ
normal per triangle), and optional sRGB RGBA `color` in [0,1]. Vertices fit the unit sphere;
triangles have consistent outward winding and nonzero area. Geometry uses the graph's world axes,
scaled by the existing node radius, with flat face lighting. The optional color inherits the
resolved node fill when omitted. The **Custom spatial nodes** story shows a tetrahedron.

Geometry is copied without changing caller buffers. Limits are 64 triangles per custom node,
16,384 custom rows and 65,536 triangles per scene, with a 4 MiB per-owner mesh payload ceiling.
Mixed-scene storage preflight can refuse a smaller scene when combined staging/sorting costs
exceed its bounds. The callback runs in cancellable scheduled slices; each callback itself is
trusted synchronous application code. Promise results, accessors, shared/resizable buffers and
invalid geometry are refused; plain mesh records and Float32Arrays from another realm (an iframe)
are admitted. Assign a new callback identity to refresh captured application data;
hover, selection, theme and camera changes preserve the admitted geometry. Reset with `null` or
`undefined`. Source-provider, builtin, 2D and list branches retain standard nodes and show a
localized availability notice without invoking the callback. Keyboard/list identities and labels
remain available. Custom bodies use exact triangle picks with their original node id; their
irregular silhouette has no ordinary circular hit padding. Authored alpha zero removes body picks;
positive-alpha bodies remain pickable when dimmed to zero. Forced colors uses accessible paint.

A rejected batch keeps standard nodes and emits noncancelable `lr-node-render-error` with
`LyraGraphNodeRenderErrorDetail { reason: 'callback' | 'invalid' | 'budget'; nodeId?: string }` once
for that callback/model generation. Exceptions are represented by localized text. The visible
`custom-node-notice` part reports refusal or availability. Renderer failures retain the existing
`lr-engine-fallback` chain.

**Optional halo:** `glow: boolean = false` (reflected attribute `glow`) enables static WebGL
postprocessing. It follows the same explicit 3D/WebGL preference and adds no request or render
target while unset. It leaves picks and the component's separate label canvas unchanged. The
**Spatial glow** story provides an on/off control. Enabled glow adds two offscreen blur passes
and a scene capture; it has an 8 CSS-pixel radius and 0.6 strength. Half-resolution attachments
have at most 1,048,576 pixels each and a 16 MiB combined color/depth storage estimate, excluding
driver overhead; resizing can temporarily retain two sets. Forced colors suppresses it; reduced
motion keeps a static halo. Builtin/list alternatives show a localized `glow-notice`. Genuine
current effect failures enter the existing renderer fallback chain.

`graphColumns: LyraGraphColumns | undefined` (property only) replaces local arrays in 3D/list;
`graphSource` remains authoritative. Columns support 200,000 nodes and 1,000,000 edges.
Required `ids` supplies string node IDs; optional Float32Array columns are `x`, `y`, `z`, `size`;
optional `edgeCurvature` is a Float32Array with one signed curvature per source edge, before filtering.
optional Uint16Array columns are `category`, `edgeCategory`. Required Uint32Array `source` and
`target` contain node indices. Optional `categories`/`labels` are string arrays. Validation
checks lengths, coordinates and indices; coordinates are bounded to ±10,000,000 graph units.
Assign a new immutable object after changes. Column edge IDs are `column-edge-${row}`.
Built-in/list alternatives page all admitted rows in groups of 200. Columns in 2D report invalid
data rather than displaying stale arrays: the error part replaces the loading state at once and is
announced assertively whenever columns become unusable (invalid data, or a switch to 2D). The
`ids`, `labels` and `categories` arrays are copied once, by index, at admission (labels capped at
4 MiB in total), so later reads, iterators or proxies cannot change admitted text; a column that
throws while being read is rejected.

A node-link diagram whose default 2D force layout uses `d3-force`. Set `view="3d"` for an
orbitable perspective view of real x/y/z positions, or `view="list"` for a visible, paginated
list of all admitted graph items. The 3D and list views require no optional peer.

**Complete graph provider:** `graphSource: GraphSource | undefined` (attribute: false)
takes precedence over `nodes` and `edges`; an invalid defined source fails visibly, including one
that replaces a working source (the previous source's records are cleared, not kept). Setting
`undefined` restores the current legacy arrays. `GraphSource` is
`LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }>`; see the
[shared graph-source protocol](shared/events-and-types.md). Record keys are `node:<id>` or
`edge:<id>`, and source edges require explicit IDs. Reassign the source, even the same object,
or call `requestUpdate()` to refresh. The global record navigator remains available beside a
bounded diagram of at most 500 nodes and 1,000 edges, with up to 32 reserved active/focused keys.
Provider totals describe the complete source; scene coverage is disclosed separately, and
`fit()` frames only the current scene.

`sourcePage: number = 0` (attribute `source-page`) is the zero-based global record page;
`sourcePageSize: number = 100` (attribute `source-page-size`) normalizes to 1–500, and changing
its effective size resets page zero. Readonly `sourceTotal: number | null` reports the exact
active node/edge query total after a successful current response, or `0` for an empty composed
filter; otherwise `null` without a current response.
`revealSourceKey(key: string): Promise<boolean>` clears query filters, uses provider `locate`,
and reveals and focuses a canonical row without selecting or activating it. It returns false
when the source/key is invalid or absent, the target row cannot be found after paging, or work
is superseded.

Spatial rendering and layered layout load only when selected. After changing `view` to a spatial
view or selecting `layout="layered"`, await `updateComplete` to include that module's loading;
the existing asynchronous d3 data-readiness contract is unchanged. Node and edge snapshots retain
the existing 10,000-entry and 50,000-nested-value safety ceilings, so richer records can reach the
nested-value ceiling earlier. The visible limit notice reports retained and source counts. Narrow
or aggregate data before binding when the complete graph exceeds admission.

**Spatial view:** `view: LyraGraphView = '2d'` accepts `'2d' | '3d' | 'list'`. Invalid runtime
values normalize to `'2d'`. The default retains the existing 2D SVG/canvas behavior and adds no
controls. Spatial/list mode adds a toolbar with 3D/List, fit, orbit and zoom controls. All items
remain reachable in the visible list, 200 per page, with Previous/Next controls; this is pagination,
not truncation. If canvas creation fails, the component displays and announces a localized error
and shows that list. Communities remain available in the list; 3D does not paint community hulls.

`LyraGraphNode.position?: LyraGraphPosition` supplies readonly `{ x, y, z }` coordinates in graph
units. All three must be finite own data properties; inherited or accessor-backed values are not
read. Coordinates clamp to ±1,000,000. Missing/invalid positions receive deterministic spherical
placement keyed by node id, with genuine z separation. Inputs are never moved or modified. In 3D,
`renderer`, `layout`, `chargeStrength`, `edgeDistance` and `seed` have no effect: there is no force
solver, settling animation, auto-rotation or inertia. The built-in renderer uses original perspective math
and a Canvas 2D raster surface, with near-plane clipping, depth-ordered node/edge segments and
frontmost picking. Adaptive edge subdivision approximates crossings; this is not a mesh renderer or
a guarantee of perfect translucent intersections. Use modest graphs, typically low hundreds;
the 2D canvas capacity claim below does not apply to 3D.

`LyraGraphEdge.curvature?: number` bends ordinary 3D edges along a quadratic curve. Its signed
value is the midpoint deflection divided by endpoint distance, clamped to `[-1, 1]`.
Unset, non-number and nonfinite local values mean a straight edge. Typed `edgeCurvature` columns
and provider scenes reject nonfinite values; provider accessors and non-number values are also
rejected. Finite values clamp without changing caller data. The perpendicular is the endpoint
direction crossed with the least-aligned world axis (ties X, then Y, then Z);
reversing endpoints reverses the bend. Camera movement does not change that world orientation.
Self-loops and dangling stubs keep their existing shape; 2D ignores curvature.

Curves use 16 strokes. Labels use the curve midpoint, arrows follow the endpoint tangent, and
dash patterns continue across segments. Initial fitting and explicit `fit()` include analytic
curve extrema, which can extend beyond node-coordinate bounds; existing camera limits can still
prevent full containment. Changing curvature alone does not refit the camera. Typed columns render
curves with the optional WebGL engine; their fallback remains the paginated list. Local records and
provider scenes also support curves in the built-in renderer. In the companion, each curved edge
reserves 16 strokes plus its directed arrow against the existing 2,000,000-primitive ceiling.

**DAG preprocessing:** import `@aceshooting/lyra-3d/graph-layout` explicitly to compute a directed
acyclic graph's positions before assigning them. The helper is independent of the renderer;
`lr-graph` keeps the supplied positions and its existing 3D, Fit and List controls. There is no
new layout selector. Keep original node-row order when mapping xyz results back to ids:

```ts
import type { LyraGraph, LyraGraphNode } from '@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js';

function createDagUpdates(graph: LyraGraph) {
  let pending: AbortController | undefined;
  let generation = 0;
  let disposed = false;
  return {
    async replace(nodes: readonly LyraGraphNode[], source: Uint32Array, target: Uint32Array) {
      if (disposed) return;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      const revision = ++generation;
      const current = () => !disposed && !controller.signal.aborted && revision === generation;
      try {
        const { layoutGraphDagAsync } = await import('@aceshooting/lyra-3d/graph-layout');
        if (!current()) return;
        const result = await layoutGraphDagAsync({ nodeCount: nodes.length, source, target },
          { direction: 'y', layerGap: 100, nodeGap: 50 }, { signal: controller.signal });
        if (!current()) return;
        graph.nodes = nodes.map((node, row) => ({ ...node, position: {
          x: result.positions[row * 3]!,
          y: result.positions[row * 3 + 1]!,
          z: result.positions[row * 3 + 2]!,
        } }));
        await graph.updateComplete;
        if (current() && graph.isConnected) graph.fit();
      } catch (error) {
        if (current()) throw error;
      }
    },
    dispose() { disposed = true; generation++; pending?.abort(); },
  };
}
```

Assign matching edge records separately, use `view="3d"`, and call the returned `dispose()` when
the owning view disconnects. Handle replacement errors with application-localized status while
retaining the previous graph. Do not mutate endpoint columns while a request is pending. Returned
positions and ranks are owned buffers; coordinates use Float32 precision. The synchronous helper
accepts up to 10,000 nodes/100,000 edges; the cancellable asynchronous helper accepts up to
200,000 nodes/1,000,000 edges through bounded main-thread tasks, not a worker. These are helper
admission ceilings, not renderer capacity claims.

Both helpers reject cycles rather than reversing edges. The six directions are `x`, `-x`, `y`,
`-y`, `z` and `-z`; default layer/node gaps are 100/50 world units. The helper rejects coordinates
outside ±10,000,000 world units; local `LyraGraphNode.position` retains its separate ±1,000,000
limit, so choose gaps and graph depth that fit the target component. The **Retrieval / Graph /
Directed acyclic layout** story shows axis replacement, cancellation, strict cycle refusal,
empty-data fallback and signed curvature on parallel directed links.

`camera?: LyraGraphCamera` (property only) accepts readonly `{ yaw, pitch, distance, target }`,
where `target: LyraGraphPosition`, yaw/pitch use radians and distance uses graph units. Without an
input, the initial spatial scene is fitted. Camera inputs are copied; invalid fields use safe
defaults, pitch stays away from the poles, and distance stays positive. Gesture changes update
internal state and emit `lr-camera-change` with `{ camera }`, a copied immutable snapshot, at most
once per frame. Camera property assignments are silent. `minZoom`/`maxZoom` bound user dolly
relative to the fitted distance. `fit({ padding })` and `focusNode(id, { zoom })` act immediately
in 3D, including with reduced motion. `focusNode` reveals a node's page in list view; it retains
the existing contract of not moving DOM focus. `focusNodeId` still centers and paints the focus
halo. The toolbar emits `lr-graph-view-change` with `{ view }` after a user switch; property assignments
are silent.

Drag to orbit; Shift-drag pans. Wheel zoom is active only while the canvas has focus or an active
gesture. With canvas focus, arrows orbit (horizontal keys honor RTL), Shift-arrows pan, +/- zoom,
and Home fits. Native toolbar buttons offer the same camera operations. Node activation, expansion,
hover, edge activation and controlled selection use the existing events. Spatial/list
`lr-node-activate` adds `z` and returns world x/y/z; 2D still returns its unchanged local x/y.
The visible list provides native keyboard activation, with repeated Enter/Space expanding a node.

`getNodePosition3d(id): LyraGraphPosition | undefined` returns immutable world coordinates in
spatial/list mode, or undefined for a missing/hidden node or 2D view. `getNodePosition(id)` continues
returning x/y, now world x/y for spatial/list modes. `getNodeScreenPosition(id)` returns projected
CSS `{ x, y }` relative to the host border-box top-left; add the host's `getBoundingClientRect()`
left/top for viewport overlays. It returns undefined in list view, for missing/hidden nodes or
points behind the spatial near plane, and while the 3D surface has no visible box. Screen coordinates may lie outside the viewport; world
coordinates must never be passed directly to a viewport-positioned popover.

Spatial parts: `spatial-toolbar`, `spatial-control`, `spatial-canvas`, `spatial-instructions`,
`spatial-list`, `spatial-list-item`, `spatial-page-count`, and `spatial-pagination`. The existing
node fill, edge color, type palette and dimmed-opacity CSS properties apply; per-node SVG parts
remain 2D SVG-only. The allocated canvas box determines spatial projection and resizes live.

```js
import '@aceshooting/lyra-ui/components/lr-graph.js';
const graph = document.querySelector('lr-graph');
graph.view = '3d';
graph.nodes = [
  { id: 'near', label: 'Near', position: { x: 60, y: 0, z: 100 } },
  { id: 'far', label: 'Far', position: { x: -60, y: 0, z: -100 } },
];
graph.edges = [{ source: 'near', target: 'far', directed: true }];
```

A zero-width canvas edge paints neither a stroke nor an arrowhead; its relationship remains in the
nonvisual topology summary.

When a public node or link collection exceeds the snapshot limit, `[part="limit"]` reports the
retained and supplied counts with localized text. The notice clears after a complete assignment.

In both renderers, roving navigation transfers real focus through nodes, operable edges, then
community hulls; zero-width, fully transparent, and dangling edges remain outside that focus order.

**Properties:**

- `nodes: LyraGraphNode[] = []` (attribute: false) — readonly `LyraGraphNode { id: string; label?: string;
accessibleLabel?: string; description?: string; radius?: number; color?: string; type?: string;
expandable?: boolean; communityId?: string; position?: LyraGraphPosition }`;
  `accessibleLabel` supplies richer spoken text than the visible label, while `description` renders
  as the preferred bounded tooltip/summary text in both renderers. `radius` is clamped to `[6, 24]` (an unset/non-finite value
  falls back to the midpoint, `15`) so a node can never render invisibly small or absurdly large.
  `type` is a key into `nodeTypes` (matched by `LyraNodeTypeStyle.id`); unknown/absent renders as an
  untyped default circle with the token fill, but an unmatched `type` still participates in
  `hiddenTypes` filtering by its raw string value
- `nodeTypes: LyraNodeTypeStyle[] = []` (attribute: false) — readonly `LyraNodeTypeStyle { id: string; label: string;
color?: string; shape?: 'circle' | 'square' | 'diamond' }`, one entry per `LyraGraphNode.type` value:
  `label` feeds the spoken "typed node" summary, and `shape`/`color` drive rendering per node.
  Per-node fill resolution precedence is `LyraGraphNode.color` (most specific) > the matched
  `LyraNodeTypeStyle.color` > an ordered categorical fallback palette assigned by the type's index among
  the label-bearing `nodeTypes` entries, matching `lr-graph-legend`'s rows (`--lr-graph-cat-1` through
  `-8`, wrapping every 8 entries) > the untyped
  `--lr-graph-node-fill` default; both data-driven color sources are sanitized the same way as
  `LyraGraphNode.color` itself. A typed node with no matching `nodeTypes` entry renders as a plain
  circle with the untyped default fill
- `hiddenTypes: string[] = []` (attribute: false) — hides nodes whose raw `type` is listed and every
  incident edge from rendering, layout, keyboard navigation, the data-list alternative, and the
  accessible counts. Hidden positions are retained by id, so showing a type restores its prior
  layout even when no matching `nodeTypes` entry exists
- `edges: LyraGraphEdge[] = []` (attribute: false) — readonly `LyraGraphEdge { id?: string; source: string; target:
string; width?: number; label?: string; accessibleLabel?: string; description?: string; directed?:
boolean; color?: string; dash?: number[]; curvature?: number }` (source/target are node ids). `directed` adds an
  arrowhead; `color` and `dash` style the individual stroke; `label` provides a spoken-name and SVG
  tooltip fallback and is drawn as visible edge text only with `withEdgeLabels`; `accessibleLabel` and `description`
  can override the spoken name and tooltip independently. `width` is normalized before reaching
  SVG, canvas paint, or canvas picking: negative values clamp to `0`, while a non-finite or unset
  value uses `1.5`. A zero-width or fully transparent edge remains in the nonvisual topology
  summary but is excluded from pointer picking and keyboard navigation, so invisible geometry never
  becomes an operable control. An edge whose `source` id doesn't resolve to a real node is still dropped entirely
  (there's no position to draw a stub from). An edge whose `target` id doesn't resolve instead renders
  as a short, dashed, non-interactive stub off `source`'s own position
  (`[part='link'][data-dangling]`, `aria-hidden="true"`) rather than being silently dropped — e.g. for
  a wiki-style `[[link]]` reference to a not-yet-created node. A dangling stub is excluded from
  `d3-force`'s own simulation input and from click/keyboard interaction. The graph data type is `LyraGraphEdge`; the old
  `LyraGraphLink` type was removed in 23.0.0
- `fitTo: 'none' | 'container' = 'none'` (attribute `fit-to`) — where the drawing space comes from.
  `'none'` uses the requested `width`/`height` below, unchanged. `'container'` measures the host's own
  content box and feeds that to the SVG `viewBox`, the layout's centring force,
  `focusNode()`/`fit()`'s camera math and the loading skeleton, so the drawing always matches the box
  it is rendered into and no host-side `ResizeObserver` is needed. The first measurement is taken
  synchronously before the first paint, with the host's own height already applied, so the first
  painted frame is already the right size; every later one arrives on the component's own
  host-resize watcher and is rounded to whole CSS pixels, so sub-pixel jitter changes nothing. A resize re-centres the running layout in place (`forceCenter`
  plus a low-alpha restart) and never rebuilds the simulation, so settled node positions, pins and an
  in-flight drag all survive it. Works in both renderers and across a renderer switch. While
  `'container'` is in effect the measured box wins over `width`/`height`; it falls back to them when
  the box is unmeasurable (detached, `display: none`, or a realm with no `ResizeObserver`). It does
  **not** change how the host itself is sized — an outer `block-size`,
  `--lr-canvas-reserved-height` and `height` still do that, and `'container'` simply follows
  whichever of them won
- `width: number | string = 800` — a number of CSS pixels, or a CSS length in `px`, `rem`, `em`,
  `vw` or `vh` resolved to pixels when the drawing space is laid out (`rem` against the root font
  size, `em` against the element's own); any other value uses the default. Ignored while `fitTo` is
  `'container'`
- `height: number | string = 600` — the same forms as `width`; also sizes the rendered host itself (see
  `--lr-canvas-reserved-height`'s entry below) whenever neither that nor an explicit outer
  `block-size` overrides it. Only the drawing space is ignored while `fitTo` is `'container'`; the
  host sizing above still applies
- `chargeStrength: number = -300` (attribute `charge-strength` — live-reactive, see gotchas)
- `edgeDistance: number = 100` (attribute `edge-distance` — live-reactive, see gotchas).
- `minZoom: number = 0.1` (attribute `min-zoom`)
- `maxZoom: number = 8` (attribute `max-zoom`)
- `label: string | null = null` (attribute `label`) — optional graph name. Naming precedence is
  an authored host `aria-label` (including an explicitly empty value), then `label`, then the JS-only
  compatibility `accessibleLabel`, then the localized graph name/count fallback.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — setting the JS property while
  the host attribute and `label` are absent names the SVG/canvas owner. Authored host `aria-label` presence,
  including an explicitly empty value, instead makes the host the sole named graph owner; the
  inner renderer drops its parallel role/name, and the 3D surface keeps only its localized
  `graphView3d` purpose name. Removing the attribute restores the inner owner and its localized
  node/edge-count fallback. The 3D surface follows the same `label`-first precedence as the 2D view.
- `seed?: number` — when set, seeds each node's initial x/y deterministically
  (keyed by node **id**, not array index/order) instead of `forceSimulation()`'s own random start,
  and settles the simulation synchronously instead of animating the settle (same effect
  `prefers-reduced-motion` has, see gotchas)
- `withEdgeLabels: boolean = false` (attribute `with-edge-labels`) — draws each resolved
  (non-dangling) edge's `label` as visible SVG text (`[part="link-label"]`) at the segment midpoint.
  Off by default: `LyraGraphEdge.label` stays spoken/tooltip-only, matching pre-existing behavior, unless
  this is set.
- `edgeLabelMinZoom: number = 0.6` (attribute `edge-label-min-zoom`) — below this zoom scale, every
  drawn edge label is hidden (toggled via a `data-edge-labels-hidden` attribute on the zoomed `<g>`,
  not a Lit re-render, so it tracks pan/zoom smoothly). Ignored entirely when `withEdgeLabels` is
  `false`
- `nodeLabels?: 'always' | 'zoom' | 'none'` (attribute `node-labels`) — node-label visibility.
  `'always'` draws every node's label unconditionally; `'zoom'` hides them below the same
  canvas-declutter zoom threshold (toggled via a
  `data-node-labels-hidden` attribute on the zoomed `<g>` for `renderer="svg"`, mirroring
  `withEdgeLabels`/`edgeLabelMinZoom`'s own mechanism — not a Lit re-render); `'none'` never renders
  them. Left unset (the default), each renderer keeps its own exact pre-existing behavior —
  `'always'` for `renderer="svg"`, `'zoom'` for `renderer="canvas"` — so this is purely additive
- `layout: 'force' | 'layered' = 'force'` — `'force'` runs the `d3-force` simulation described
  throughout this section, unchanged. `'layered'` swaps in a deterministic Sugiyama-lite layered
  layout instead (longest-path layering, barycenter crossing reduction, cycle-safe — back edges are
  reversed only for layering, never mutating caller data): after the layout module loads, positions
  are computed synchronously with no settle animation, sized from each node's own radius and spaced by `edgeDistance` (the
  layer gap) and a fixed 12px in-layer gap. Node drag is disabled in this mode (dragging would fight
  a computed layout) and `chargeStrength` becomes a documented no-op; pan/zoom, keyboard roving,
  `focusNode()`/`fit()`, hulls, edge labels, and `hiddenTypes` filtering all work identically to
  force mode. Switching `layout` at runtime repositions every node without a tween. The layering
  algorithm itself lives in the standalone, dependency-free `layeredLayout()` export
  (`@aceshooting/lyra-ui/utilities/layered-layout`), reusable by any other layered-diagram consumer
- `renderer: 'svg' | 'canvas' = 'svg'` — a removed or unsupported value resolves to `'svg'`, as an
  unsupported `fitTo` resolves to `'none'`, `selectionMode` to `'none'`, and `nodeLabels` to unset.
  `'canvas'` swaps the per-node/per-link SVG DOM for a single
  DPR-aware `<canvas>`; every event/method/property behaves identically to `'svg'`, with hit-testing
  resolved via an offscreen color-picking canvas instead of DOM event targets. Trade-offs: no
  `::part(node)`/`::part(link)` styling (pixels, not elements — theme via cssprops instead), no
  native SVG `<title>` tooltip (replaced by `part="tooltip"`), no per-item hover/press tint (hover
  still emits its events and shows the tooltip), and a drawn focus ring instead of a
  CSS one. Keyboard roving/announcements use one stable offscreen `part="cursor-item"`
  button in a semantic cursor list; `aria-posinset`/`aria-setsize` expose the logical position/count,
  and arrows/Home/End reach every navigable node, link, and hull beyond the data-list cap. The canvas repaints a non-color dashed/ring focus cue for the
  currently focused node, link, or hull and uses a system color under forced colors. In both renderers, node, link, and community-hull picking keeps at
  least 24 CSS px of screen-space geometry as the viewport zoom changes; this enlarges interaction
  only, not the visible marks. Every data-driven and token-derived canvas color is resolved through
  the live computed CSS cascade before painting, so CSS-wide keywords such as `inherit`/`unset`,
  custom-property references, and modern color functions reach Canvas as concrete colors.
  Prefer this renderer for large admitted graphs. Visual painting is culled to the viewport, and
  force simulation pauses while the graph is offscreen. SVG cursor movement retains the existing
  item markup; it does not rebuild every node and link template.

In 2D, a camera request made before the first render or while hidden waits for a measurable viewport. A newer camera request supersedes the pending request.

**Methods:** `focusNode(id, options?: { zoom? })` and `fit(options?: { padding?: number })` control the
camera; `getNodePosition(id)` returns the current `{ x, y }` in graph-local drawing coordinates, or
`undefined` when the id is not currently simulated.

**Events:** `lr-node-activate` (`detail: { nodeId, x, y, z? }`, where `x` and `y` are the clicked node's current
local drawing coordinates in 2D; spatial/list activation uses world x/y/z), `lr-edge-activate` (`detail: { sourceNodeId, targetNodeId,
edgeId? }`; the optional `edgeId` is the stable `LyraGraphEdge.id` supplied by the caller), `lr-node-enter`/
`lr-node-leave` (`detail: { nodeId }`, hover start/end), and `lr-edge-enter`/`lr-edge-leave`
(`detail: { sourceNodeId, targetNodeId, edgeId? }`). The SVG suppresses new hover during a drag, pan, or camera tween.
Leaving an already-hovered node or edge still ends its hover. Canvas emits hover events on hit-identity changes and exit.
Other events include
`lr-node-expand` (`detail: { nodeId }`, a node was double-activated — native `dblclick`, or two
Enter/Space activations within 500ms — regardless of `LyraGraphNode.expandable`), `lr-community-activate`
(`detail: { communityId }`, a hull was activated by pointer or keyboard), `lr-selection-change`
(`detail: { selectedNodeIds, selectedEdgeIds }`, a controlled selection intent), `lr-viewport-change`
(`detail: { zoom, x, y }`, as on `lr-flow-canvas`; a frame-coalesced 2D camera/layout signal),
`lr-camera-change` (`detail: { camera: LyraGraphCamera }`, a copied immutable spatial camera after a gesture, fit or focus,
coalesced to one event per frame), and `lr-graph-view-change` (`detail: { view: LyraGraphView }`, a user toolbar view switch).
Direct camera and view property assignments are silent.
With `engine="webgl"`, `lr-engine-fallback` (`detail: { from, to, reason }`, frozen; `reason` is
`'unavailable'`, `'unsupported'`, `'context-lost'` or `'error'`) reports each step down the fallback chain.
Also `lr-node-render-error` (`detail: LyraGraphNodeRenderErrorDetail { reason, nodeId? }`) when a custom
`nodeRenderer` mesh batch is refused; the reason is sanitized and the node keeps its default body.

**Slots:** none.

**CSS parts:** `base`, `svg`, `node`, `link`, `arrowhead` (the marker path shared by directed links),
`label` (`renderer="svg"` only; not rendered at all when `nodeLabels` is `'none'`), `link-label` (a
drawn edge label, only rendered when `withEdgeLabels` is set),
`expand-indicator` (the "+" badge on a node with `expandable: true`), `focus-halo` (the persistent
ring tracking `focusNodeId`'s node), `hull` (a community hull), `community-label`,
`live-region`, `limit` (shown when node or link snapshots truncate), `data-list` (the first 200 node/link/community data records in original order,
including inert links, with a localized shown/total notice when capped), `empty`, `error` (neutral visible message shown instead of the graph when
the optional `d3-force`/`d3-drag`/`d3-zoom`/`d3-selection` peers fail to load; that transition is
announced through a shared assertive light-DOM region — distinct from the empty state, which means
the peers loaded fine but `nodes` is empty),
`canvas`/`tooltip`/`cursor-items`/`cursor-item`
(`renderer="canvas"` only — the drawing surface, its hover tooltip replacing the SVG `<title>`, and
the offscreen keyboard-roving items), `spatial-toolbar` (3D/list view and camera controls),
`spatial-control` (each toolbar or pagination button), `spatial-canvas` (the 3D drawing and camera
interaction surface), `spatial-instructions` (camera keyboard instructions), `spatial-list` (the
visible paginated fallback), `spatial-list-item` (each activatable node, edge or community),
`spatial-page-count` (localized total and page status), `spatial-pagination` (page controls),
`custom-node-notice` (custom body availability/refusal), `glow-notice` (halo availability), `engine-notice` (why the 3D
engine fell back and what is shown instead), and `loading` (status text while the spatial view or its optional engine loads).
The source toolbar exposes `source-kind`, `source-search`, `search-clear`, `source-direction`, `source-action`, and `source-incident`.

Source-mode parts: `source-navigator` (global query, record list and pagination), `source-row`
(a mounted record activation button), `source-row-active` (the navigator's roving tab stop),
`source-status` (loading, unavailable-record or error text), and `source-coverage` (full-source
totals and current diagram coverage).

**Themeable custom properties:** `--lr-canvas-reserved-height` (default
`var(--lr-size-24rem)`) sets the host block size and is shared with the optional pre-upgrade
reservation stylesheet. Below it in the fallback chain, the normalized `height` property sizes the
host too (through a private, not-directly-settable custom property) — setting
`--lr-canvas-reserved-height` always overrides `height`, and an explicit outer `block-size` still
wins over both. `--lr-graph-node-fill` (set inline per-node from `LyraGraphNode.color`,
falls back to `--lr-color-brand`) and `--lr-graph-edge-color` (set inline per-edge from
`LyraGraphEdge.color`, falling back to `--lr-color-border`). Also uses `--lr-color-text` +
`--lr-font` (label text), `--lr-focus-ring-*` (node/link `:focus-visible` outline).
The ordered categorical fallback palette for a typed node with no `LyraNodeTypeStyle.color` is
`--lr-graph-cat-1` (default `var(--lr-theme-graph-cat-1,#8250df)`),
`--lr-graph-cat-2` (default `var(--lr-theme-graph-cat-2,#bf3989)`),
`--lr-graph-cat-3` (default `var(--lr-theme-graph-cat-3,#0a7d91)`),
`--lr-graph-cat-4` (default `var(--lr-theme-graph-cat-4,#57606a)`),
`--lr-graph-cat-5` (default `var(--lr-theme-graph-cat-5,#b083f5)`),
`--lr-graph-cat-6` (default `var(--lr-theme-graph-cat-6,#f470b8)`),
`--lr-graph-cat-7` (default `var(--lr-theme-graph-cat-7,#52d6e8)`), and
`--lr-graph-cat-8` (default `var(--lr-theme-graph-cat-8,#c9d1d9)`). Assignment follows the type's
index among label-bearing `nodeTypes` entries (the legend's row order) and wraps every eight entries; the `--lr-theme-graph-cat-*` inputs are the
preferred theme-level overrides.
`--lr-graph-edge-label-halo` (default `var(--lr-color-surface)`) — the legibility halo painted
behind a drawn `[part="link-label"]` (via `paint-order: stroke`).
`--lr-graph-focus-halo-color` (default `var(--lr-color-brand)`) — `[part="focus-halo"]` and canvas keyboard-focus cue stroke.
`--lr-graph-selected-color` (default `var(--lr-color-success)`) — selected node/link stroke.
`--lr-graph-dimmed-opacity` (default `0.35`) — opacity of a node/link listed in
`dimmedNodeIds`/`dimmedEdgeIds`.
`--lr-graph-hull-fill` (default `var(--lr-color-brand)`) — community hull fill/stroke color
(overridden inline per hull from `LyraGraphCommunity.color`).
`--lr-graph-hull-opacity` (default `0.12`) — hull element opacity (composites fill+stroke as one).
Under `renderer="canvas"` these five are resolved from computed style and cached until relevant
inputs change (there are no per-node elements to inherit them), so they must be set on or above
the `<lr-graph>` host itself.
The canvas repaints when inherited theme inputs change (including ancestor class/data attributes,
adopted stylesheets, and media-query theme transitions); a host does not need to reassign `nodes`
to make new token values visible.

**Optional peer deps:** `d3-force`, `d3-drag`, `d3-zoom`, `d3-selection` (all four required
together; lazy-`import()`ed once per page, and a failed load is retried by the next graph). Each loaded
module is validated for the named callable capabilities the graph uses; a missing package or malformed
module fails closed through the localized `part="error"` alert. Install with
`pnpm add d3-force d3-drag d3-zoom d3-selection`.

```html
<lr-graph style="display:block;height:500px"></lr-graph>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-graph.js";

  const g = document.querySelector("lr-graph");
  g.nodes = [
    {
      id: "a",
      label: "A",
      accessibleLabel: "Source document A",
      description: "The source document",
    },
    { id: "b", label: "B", description: "The cited document" },
  ];
  g.edges = [
    {
      id: "citation-a-b",
      source: "a",
      target: "b",
      label: "cites",
      accessibleLabel: "Document A cites document B",
      description: "Citation relationship",
      directed: true,
      color: "var(--lr-color-brand)",
      dash: [6, 3],
    },
  ];
  g.addEventListener("lr-node-activate", (e) => console.log(e.detail.nodeId));
  g.addEventListener("lr-edge-activate", (e) =>
    console.log(e.detail.edgeId, e.detail.sourceNodeId, e.detail.targetNodeId)
  );
</script>
```

**Known gotchas:**

- per-tick full re-render is expensive: every d3-force tick (up to ~300 by default,
  continuously while dragging via `alphaTarget(0.3)`) writes node/link positions straight onto the
  already-rendered DOM via `setAttribute()` rather than reassigning `simNodes`/`simLinks` (that
  reassignment — and the Lit re-render/`applyInteractions()` re-scan it used to force on every tick —
  now only happens once per structural `nodes`/`edges` change). Still a noticeable cost building up
  the initial layout or while a node is actively being dragged, just no longer once per tick on an
  otherwise-settled graph.
- `chargeStrength`/`edgeDistance` **are** live-reactive post-mount now (retuned on the existing
  force objects and the simulation nudged via `alpha(0.3).restart()`) — no need to also touch
  `nodes`/`edges` to see the effect.
- `width`/`height` are also live-reactive post-mount: changing either re-centers the `forceCenter`
  force on the new midpoint and nudges the simulation via `alpha(0.1).restart()`, in addition to
  resizing the rendered `viewBox` — both branches apply independently, so setting `width` and
  `chargeStrength` in the same synchronous batch retunes both, not just one. A relative size (`em`,
  `rem`, `vw`, `vh`) is resolved again after a reparent, an adoption or a theme change.
- zoom is bounded via `minZoom`/`maxZoom` (`d3-zoom`'s `.scaleExtent(...)`, live-reactive in both SVG and canvas); in the
  2D view, pan/zoom/drag are still pointer-only with no keyboard equivalent (the 3D view's camera keys are listed above). Links (`<line part="link">`) are now
  keyboard-operable too (`tabindex="0"`, `role="button"`, `aria-label`, Enter/Space), matching nodes.
- while the `d3-force`/`d3-drag`/`d3-zoom`/`d3-selection` peers are resolving, the host shows an
  unannounced decorative `<lr-skeleton>` sized to `width`/`height` plus an ordinary visually hidden,
  localized loading label; the graph host itself carries `aria-busy="true"`. If the peers fail to
  load (for example, because they are not installed), the graph fails closed with a localized
  neutral `part="error"` message and announces the transition through a shared assertive light-DOM
  region instead of leaving an empty SVG.
- `LyraGraphNode.color`, node-type colors, `LyraGraphEdge.color`, and community colors are accepted only
  when the browser parses them as CSS `color`; declaration breaks and `url()` paint servers are
  ignored in favor of the normal token/palette fallback. `LyraGraphEdge.dash` is used only when every
  entry is finite and non-negative; an empty or invalid array falls back to a solid line rather
  than partially applying malformed SVG stroke data.
- a structural `nodes`/`edges` change now carries over each already-settled node's position (and any
  in-progress drag) by id when rebuilding the simulation, instead of discarding every node's (x, y)
  and re-running the whole ~300-tick random-start settle from scratch — only genuinely new ids get a
  fresh start. Handy for a streaming/incrementally-updated graph, whose existing layout no longer
  jumps every time a node/edge is appended.
- under `prefers-reduced-motion: reduce`, or whenever `seed` is set, the simulation converges
  synchronously (ticked in a loop down to `alphaMin` before first paint) instead of animating over
  ~300 rendered frames; user-initiated motion (dragging a node) is unaffected either way.
- in canvas mode, `pointercancel`, lost pointer capture, and disconnect all release a live node's
  force pin and reset the simulation target; a canceled drag never leaves the node pinned.
- With no authored host `aria-label`, the SVG/canvas carries `role="group"` and the localized
  node/link-count name (e.g. "Node-link diagram with 5 nodes and 4 links"). An authored host label
  moves that one graph role/name to the host instead of duplicating it. Node `<text part="label">`s
  stay `aria-hidden="true"` because each node control already owns its label.
- `nodeTypes` and `withEdgeLabels` are live-reactive post-mount: either changing re-scans/rebinds the
  cached per-node and per-edge DOM element arrays, alongside the existing `simNodes`/`simLinks`
  structural-change trigger — no need to also touch `nodes`/`edges` to see a type/shape/color or
  edge-label change take effect.
- when `withEdgeLabels` is `false` (the default), a resolved edge renders as a bare `<line
part="link">` with no extra wrapping element, so existing consumers who never set it see
  byte-for-byte identical link DOM; setting it wraps each link's `<line>` and its
  `[part="link-label"]` `<text>` together. `edgeLabelMinZoom`'s hide/show gate is applied once at
  mount (against d3-zoom's known identity transform) as well as on every subsequent pan/zoom, so
  labels never wrongly start visible before the first user gesture.

**Selection & focus:** `selectionMode: 'none' | 'single' | 'multiple' = 'none'` (attribute
`selection-mode`) gates click/keyboard selection; the component never mutates
`selectedNodeIds: string[] = []` / `selectedEdgeIds: string[] = []` (both attribute: false) itself,
only emits `lr-selection-change` (`detail: { selectedNodeIds, selectedEdgeIds }`) — the host assigns them back,
mirroring `lr-heatmap`'s `selectedCell` contract. In `'none'`, a controlled selection still paints
`data-selected` and reads as `aria-current="true"`; in `'single'`, activating the selected item clears
it, except as the second press of the double-activate expand gesture (Enter auto-repeat never counts). `dimmedNodeIds: string[] = []` / `dimmedEdgeIds:
string[] = []` (both attribute: false) are the same controlled shape for dimming instead of
selecting — the component never assigns either itself, only renders `data-dimmed` on the matching
`[part="node"]`/`[part="link"]`, themed via `--lr-graph-dimmed-opacity` (default `0.35` — visible out
of the box with no host styling required); a host typically computes the set from a
`lr-node-enter`/`lr-edge-enter` hover (the complement of the hovered id's neighbor set) and assigns
it back — `lr-knowledge-graph-explorer`'s own `highlight` property is exactly this composition,
built-in. Empty (the default) renders every node/edge at full opacity, unchanged from today.

Selection changes are compared by their canonical id lists, so adding a duplicate or blank id
announces nothing, and a non-array value assigned from untyped code reads as an empty selection.
The double-activation expand gesture is keyed by node id: a node reorder between the two presses
emits no `lr-node-expand`. When a re-render replaces the focused item's element (a `nodeTypes`
shape, `renderer`, `withEdgeLabels` or `nodeLabels` change) focus returns to the same item only if
it was lost; removing every node moves focus to the empty state. A keyboard move whose focus
lands after an update never pulls focus back from elsewhere on the page.

An activation listener that replaces controlled selection, active graph data, view, renderer,
selection mode, hidden types or the host connection retires the originating action: it emits no later selection proposal from that
activation. A subsequent activation uses the current graph normally. This applies to both array
and column inputs; it does not make selection uncontrolled.

`nodes`, `edges`, `nodeTypes`, and `communities` use nonblank first-wins identities before lookup,
layout, rendering, selection, or events. An edge uses its explicit `id`, or `source->target` when
`id` is omitted; a blank explicit `id` is invalid, while distinct explicit ids deliberately allow
parallel edges between the same endpoints. Retained identity spelling is not trimmed or rewritten.
Community `memberIds` and controlled id arrays follow the same nonblank first-wins rule.
`communities: LyraGraphCommunity[] = []` (attribute: false) draws one translucent convex-hull blob per
entry behind edges/nodes. Each entry is `LyraGraphCommunity { id: string; label?: string; memberIds:
string[]; color?: string }`; membership is the union of `memberIds` and nodes whose `communityId`
matches the entry id. `focusNodeId: string | null = null` (attribute `focus-node-id`) tracks a persistent
focus ring (`[part="focus-halo"]`) around one node;
`focusNode(id, options?)` and `fit(options?)` are the imperative camera-tween counterparts (pan/zoom
to a node, or to fit the whole graph), both resolving once the tween settles. `lr-viewport-change`
(`detail: { zoom, x, y }`, the live d3-zoom camera transform) fires at most once per animation frame,
coalescing every source that can move a rendered node's screen position — a pan/zoom gesture, a
`focusNode()`/`fit()` tween, and every simulation tick — so a consumer anchoring its own UI (e.g. a
details popover) to a node's `getBoundingClientRect()` can re-read it from this event instead of
polling its own `requestAnimationFrame` loop. The tween duration reads `--lr-transition-base` in
either CSS time unit (`180ms`, `0.3s`). A `fit()` whose nodes are all removed mid-tween, or a
`focusNode()` whose node is removed, settles to `false` without moving the camera; a camera call
deferred while the host is unmeasurable settles once it is measured, even with no drawable graph.
In `renderer="canvas"`, pointer math accounts for ancestor CSS transforms (as `getNodeScreenPosition()`
does), a node drag never also pans, a node drag in either renderer ends any running camera tween (as a pan does), and a new canvas surface starts from its own identity camera.
In the 3D view, the WebGL companion fits the first non-empty scene it receives and a `fit()` waits for
the current data to reach it; a context-lost companion is never driven while the builtin renderer
stands in. Hits, Shift-pan and screen positions account for ancestor transforms, the builtin
backing store is capped by pixel area, and labels that are not own string data fall back to the id.
The companion's style follows the host's `data-lr-motion` scope and `dir`, and both canvases
re-resolve after a device-pixel-ratio change. Engine-reported positions are admitted only as own
finite numbers within the authored-position bounds. Custom-node and glow notices are announced
independently. Edges without an `id` whose `source->target` collides with an explicit id get a
disambiguated identity that never collides with any other edge.

---

## `lr-node-palette`

The first replacement of `items` confirms or expires a keyboard reorder. Disconnecting expires it. Set `--lr-node-palette-item-hover-bg` to customize the hovered control background.

Its native search field turns spelling checks and autocorrection off and honors the shared `--lr-input-*` search hooks and `--lr-icon-button-*` action hooks listed in the component reference.

The searchable, categorized node library for workflow editors: drag an item onto a canvas, or place
it by keyboard. Never creates nodes or touches a canvas's data itself — the drop/place handshake ends
at `lr-node-add`/`lr-palette-place`; the host mutates `nodes`. Fully decoupled from
`lr-flow-canvas` (no `for` resolution, unlike the other three companions) — it only needs to agree
with a `droppable` canvas on the `FLOW_PALETTE_MIME_TYPE` drag payload shape.

For `lr-palette-place`, create the node and assign the updated array to the target canvas's public
`nodes` property. Updating a captured local array alone does not update an already rendered canvas.

**Properties:**

- `items: LyraPaletteItem[] = []` (attribute: false) — `LyraPaletteItem { type: string; label: string;
description?: string | undefined; category?: string | undefined; keywords?: string[] | undefined;
icon?: unknown; disabled?: boolean | undefined }`;
  `type` is the `FlowNode.type` a placement/drop creates, `category` groups items under
  first-appearance-ordered headings (a blank or whitespace-only `category` stays in the
  uncategorized group), `disabled` renders an item visible but not draggable/placeable.
  A non-array value is treated as empty. Rows require nonblank string `type` and `label` values;
  malformed optional `description`, `category`, `keywords`, or `disabled` values omit only that row,
  preserving later valid entries. At most 10,000 positions are examined through own data
  descriptors; accessor-backed rows are omitted without reserving later valid rows. The frozen
  projection drives display while `lr-select.detail.item` retains the original admitted identity. Assign a new array to update; mutating an array and assigning it again does not.
- `label?: string` — accessible name for the listbox (the search field keeps its localized
  search name); omission uses the localized palette label. An omitted, empty, or whitespace-only value uses that fallback without changing
  the raw property readback
- `reorderable: boolean = false` (reflected) — opts into Ctrl/Cmd+ArrowUp/ArrowDown keyboard
  reordering of the catalog. With reordering off, plain arrows move focus and Ctrl/Cmd+Arrow stays available to the browser
- `accessibleLabel: string | null = null` (attribute `aria-label`) — as a JS-only property while
  the host attribute is absent, overrides the listbox name. Authored host `aria-label` instead
  names the component as a whole (including explicit-empty/dynamic values) and is not cloned onto
  the listbox, which retains the distinct `label`/localized name

**Events:** `lr-palette-place` (`detail: { type }`, a pointer click or Enter/Space — the
click/keyboard alternative to dragging), `lr-select` (`detail: { item }`, carrying the original item
after placement when the palette is still connected and its `items` collection is still current), `lr-reorder`
(`detail: { type, category, fromIndex, toIndex }`, only while `reorderable`), `focus`/`blur`
(realm-correct native `FocusEvent`s relayed exactly once from the internal search field, preserving
`relatedTarget` while bubbling and crossing the shadow boundary).

`lr-reorder` is a _request_, the same host-applies-the-mutation contract `lr-tree`'s identical
`reorderable`/`lr-reorder` pair already uses: Ctrl/Cmd+ArrowUp/ArrowDown on the focused item asks to
move it past its neighbour **inside its own category group**, so a reorder can never turn into a
recategorization, and nothing is emitted at a group boundary. `category` is `null` for the
uncategorized bucket; `fromIndex`/`toIndex` index into `items` itself, so applying the move is a
plain splice-and-reassign. The palette never reorders `items` on its own, so nothing consults
`defaultPrevented` and the event is not cancelable. The new position is announced only once the
re-rendered group order confirms the host applied it.

A disabled item never requests a reorder, placement or drag, and neither does an item a handler
still references after `items` or the filter changed but before the re-render. Arrow keys on a
pointer-focused disabled row move to the neighbouring enabled rows. A pending arrow-key focus move
is dropped when a newer move starts, the palette disconnects or is adopted, or focus deliberately
moves elsewhere first. The search field's native `input` events stay inside the component, and
search case folding uses the same resolved Intl locale as the item text, so a registered catalog
tag that is not a valid BCP 47 locale still filters.

**Slots:** `header` (content above the search field, e.g. a heading or tabs), `footer` (content
below the list).

**CSS parts:** `base`, `search-field` (wrapper around the search input and its clear button),
`search`, `search-clear` (clears the query; rendered only while the field has text), `list` (the
listbox), `group-header`, `item`, `item-icon`, `item-label`, `item-description`, `empty`
(no-results message), `live-region` (result-count announcement).

**Themeable custom properties:** `--lr-node-palette-search-min-height` (default
`var(--lr-icon-button-size)`), `--lr-node-palette-search-font-size` (default `inherit`),
`--lr-node-palette-search-padding-inline` (default `var(--lr-space-s)`),
`--lr-node-palette-search-padding-block` (default `var(--lr-space-xs)`) and
`--lr-node-palette-search-radius` (default `var(--lr-radius)`) size the built-in search field; point
the height at a `--lr-form-control-height-*` tier to match it to a themed search field. The height
hook can only raise the field — the shared tappable-target minimum stays underneath it, so no tier
can shrink it past the WCAG floor. The trailing inline gutter is reserved for the overlaid
`search-clear` button and is not a knob. When a component-specific geometry hook is unset, the
field also honors the matching `--lr-input-*` and `--lr-form-control-*` hooks. The clear action
honors the shared `--lr-icon-button-*` paint hooks.
The search field accepts `--lr-input-fill`, `--lr-input-border-color`,
`--lr-input-focus-border-color`, `--lr-input-placeholder-color`,
`--lr-input-action-color`, and `--lr-input-action-hover-color`. The clear action accepts
`--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`, and
`--lr-icon-button-radius` for its resting, hover, and pressed paint.

**Optional peer deps:** none.

```html
<lr-node-palette id="palette"></lr-node-palette>
<lr-flow-canvas id="canvas" droppable style="height:480px"></lr-flow-canvas>
<script>
  document.getElementById("palette").items = [
    { type: "http-request", label: "HTTP Request", category: "Actions" },
    { type: "transform", label: "Transform", category: "Actions" },
  ];
  document.getElementById("canvas").addEventListener("lr-node-add", (e) => {
    console.log("drop payload type:", e.detail.type, e.detail.position);
  });
</script>
```

**Known gotchas:**

- A drag from this palette carries `FLOW_PALETTE_MIME_TYPE` as its `DataTransfer` type — only a
  `droppable` `lr-flow-canvas` (or a host reimplementing the same MIME type) accepts it.
- Clicking or activating an item by keyboard fires `lr-palette-place`/`lr-select` immediately, no
  drag required — the host decides where the new node lands (there's no pointer position to derive
  one from on a keyboard placement).

---

## `lr-graph-legend`

Set `--lr-graph-legend-item-hover-bg` to customize the hovered control background.

A node-type legend for a paired `lr-graph`: one swatch + label + count row per node type, doubling
as visibility filters. Never reads or writes a graph directly — the host forwards `types` in from
`graph.nodeTypes` and `hiddenTypes` back out to `graph.hiddenTypes` on `lr-visibility-change`, the
same event-decoupled contract every sibling in this family follows.

**Properties:**

- `types: LyraNodeTypeStyle[] = []` (attribute: false) — `{ id: string; label: string; color?:
string; shape?: 'circle' | 'square' | 'diamond' }`, the shared `lr-graph.nodeTypes` entry shape. A color is used only
  when valid for CSS `color`; declaration breaks and `url()` fall back to the categorical palette.
  Rows require nonblank string `id` and `label` values, with later duplicate ids omitted first-wins
- `counts?: Record<string, number>` (attribute: false) — optional per-type count shown alongside the
  label; values are rendered as finite nonnegative integers (invalid or negative values become zero)
- `hiddenTypes: string[] = []` (attribute: false) — the legend updates this itself on an accepted
  toggle (unless an `lr-visibility-change-request` listener cancels or reassigns it); a host may
  also bind it and reassign it from `lr-visibility-change`
- `withoutInteraction: boolean = false` (attribute `without-interaction`, reflected) — renders plain,
  non-interactive rows instead of the default toggle `<button>` rows.
- `label?: string` — fallback accessible name for the `role="group"` wrapper; omitted, the localized
  default applies, while an explicitly empty `label` stays empty. A non-empty host
  `aria-label` makes the host the sole overall owner (the wrapper omits its duplicate role/name);
  an explicitly empty host label stays empty on the wrapper

**Events:** cancelable `lr-visibility-change-request` (`detail: { hiddenTypes }`, a frozen complete
next array) fires before a toggle changes state or announces it. Preventing it suppresses all three.
`lr-visibility-change` (`detail: { hiddenTypes }`, the complete updated array) fires after an
accepted assignment and announcement.

**Slots:** none.

**CSS parts:** `base`, `item` (a `<button>`, or a plain `<div>` while `without-interaction` is set), `swatch`,
`label`, `count`, `live-region` (the visually hidden filter-toggle announcement), `limit` (a localized
note when more than the first 200 valid types are supplied; only those 200 render as rows).

**Themeable custom properties:** `--lr-graph-legend-hidden-color` (default
`var(--lr-color-text-quiet)`) — text color of a filtered-out (hidden) row's `label`/`count`,
independent of the shared quiet-text token so a host can retint "hidden" rows without repainting
every other quiet-text surface; `--lr-graph-legend-hidden-swatch-opacity` (default `0.5`) controls
only that row's decorative swatch opacity. Also paints `--lr-graph-cat-1` through `-8` live, exactly
as `lr-graph` paints untyped-color nodes, so a theme switch repaints both alike, plus shared tokens.

**Optional peer deps:** none.

```html
<lr-graph-legend id="legend"></lr-graph-legend>
<lr-graph id="graph" style="height:480px"></lr-graph>
<script>
  const graph = document.getElementById("graph");
  const legend = document.getElementById("legend");
  legend.types = [
    { id: "person", label: "Person", color: "#0969da" },
    { id: "org", label: "Organization" },
  ];
  legend.addEventListener("lr-visibility-change", (e) => {
    legend.hiddenTypes = e.detail.hiddenTypes;
    graph.hiddenTypes = e.detail.hiddenTypes;
  });
</script>
```

**Known gotchas:**

- Ships no coupling to `lr-graph`'s optional `d3-force`/`d3-drag`/`d3-zoom`/`d3-selection` peers —
  `types`/`counts`/`hiddenTypes` are plain data the host derives from a graph, never a live reference
  to one.
- Blank type ids and later duplicates are omitted first-wins. An entry without a nonblank string
  label is omitted without claiming its id, so a later valid entry with that id still renders.
  `hiddenTypes` is likewise projected to nonblank first occurrences before visibility checks or
  change events.
- Assigning `hiddenTypes` from an `lr-visibility-change-request` listener resolves the request,
  even when it writes back the current array.

---

## `lr-entity-card`

Property values are read as own data; nested objects and null-prototype values format through the bounded value formatter. At most 500 properties render; a longer set adds a localized `limit` part notice. `.strings` overrides reach every composed child.

A dossier card for one knowledge-graph entity: type badge, description, key/value property rows,
degree, community chip, plus a built-in "focus in graph" action. Never fetches or focuses a graph
itself — `lr-entity-select` is a request a host routes into `lr-graph`'s own
`focusNode(id, options?)`.

The host `aria-level` attribute overrides the internal title heading live. Changing or removing it
updates that heading without another property change; omission, an empty or an out-of-range override
uses level 3. `headingLevel?: LyraHeadingLevel` (attribute `heading-level`, `'1'`-`'6'` or `'none'`)
is the spelling the other retrieval panels use and wins whenever it is set; `'none'` keeps the
visible title without heading semantics.

**Properties:**

- `entity: LyraEntity | null = null` (attribute: false) — `LyraEntity { id: string; label: string;
type?: string; description?: string; properties?: Record<string, string | number>; degree?:
number; communityId?: string }`; field names deliberately mirror `lr-graph`'s `LyraGraphNode`
  additions, so a graph node adapts into a `LyraEntity` with no mapping table; `null` renders the
  empty state
- `types: LyraNodeTypeStyle[] = []` (attribute: false) — the same `lr-graph.nodeTypes`/
  `lr-graph-legend.types` entry shape, resolving `entity.type` to a label/color for the badge
- `communityLabel: string = ''` (attribute `community-label`) — override text for the community chip
- `withoutFocusButton: boolean = false` (attribute `without-focus-button`) — hides the built-in
  focus action, for pages with no graph.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the root padding and row gap for dense contexts (a dossier rendered in a
  sidebar, a result list) — the same convention as this component's sibling `lr-community-card`.
  Purely a density knob: the border and background stay. `m` (the default) and larger keep the full
  card padding.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`). `'card'` (the default) keeps the bordered, filled, padded box;
  `'plain'` removes the border, background, padding and corner radius, so a card nested inside a
  container that already draws a border doesn't double it. `plain` wins over the dense `size` tier
  when both are set — there is nothing left to tighten. The exported alias `EntityCardAppearance` is retained as a
  name for the same union.

**Events:** `lr-entity-select` (`detail: { entityId }`, the built-in focus button was activated).

**Slots:** default (extra body content below the property rows, e.g. a `lr-neighbor-list`),
`actions` (extra header actions alongside the built-in focus button).

**CSS parts:** `base`, `header`, `type-badge`, `title` (`role="heading" aria-level="3"` by default),
`description`, `properties`, `property` (one key/value row), `degree`, `community`, `actions`,
`focus-button`, `limit` (localized `role="note"` notice shown when `properties` has more than 500
entries), `empty` (shown when `entity` is `null`).

**Themeable custom properties:** `--lr-entity-card-bg` (default `var(--lr-color-surface)`) —
`[part='base']`'s RESTING background, the companion to the dense `size` tier's levers below;
`frame='plain'` still drops the fill entirely. `--lr-entity-card-compact-padding` (default
`var(--lr-space-s)`) — `[part='base']`'s padding while `size` is `s` or smaller;
`--lr-entity-card-compact-gap` (default `var(--lr-space-xs)`) — the gap between `[part='base']`'s
rows at that size. Both apply only in the dense tier, so a dense card can be tuned without re-pointing shared spacing tokens for
everything else. Otherwise shared tokens; a data-driven `entity.type` color is applied as
sanitized inline `--lr-badge-*` overrides on the type badge only (the one "type color is
data-driven by design" exception this library already grants graph nodes) — every other color comes
from tokens.

**Optional peer deps:** none.

```html
<lr-entity-card id="card"></lr-entity-card>
<script>
  document.getElementById("card").entity = {
    id: "e1",
    label: "Ada Lovelace",
    type: "person",
    description: "Mathematician",
    properties: { born: 1815 },
    degree: 4,
  };
  document
    .getElementById("card")
    .addEventListener("lr-entity-select", (e) =>
      graph.focusNode(e.detail.entityId)
    );
</script>
```

**Known gotchas:**

- The type badge's data-driven background uses a 12% quiet-tint mix against
  `--lr-color-surface`, while its text continues to use `--lr-color-text`. Treat the percentage as
  an implementation detail; override the documented nested badge properties together when a
  product palette needs a different contrast-qualified treatment.
- A blank `entity.id` renders the empty state. Blank/later duplicate `types[].id` entries cannot
  become badge lookup owners.

---

## `lr-entity-chip`

A held Space key is consumed on every auto-repeat but opens only once. Non-text `text`, `type` and `typeLabel` values are ignored.

An inline `@entity` mention for agent prose: flow content, keyboard-focusable, with a hover or
keyboard-focus preview popover (the focused control matches `:focus-visible` and no pointer press preceded it). The knowledge-graph sibling of `lr-citation-badge`, reusing its interaction
contract wholesale. Carries ids through events only — no entity data resolution, no navigation.

Removing `text` or `type` leaves the property readback as `null` and treats it as absent when
deriving the button name. Explicit empty strings stay empty, and later valid values restore the
corresponding label/type text.

**Properties:**

- `entityId: string = ''` (attribute `entity-id`)
- `text: string = ''` — the chip's visible text
- `type: string = ''` (reflected) — lets a host theme per type from CSS, e.g.
  `lr-entity-chip[type='person'] { --lr-entity-chip-color: ... }`
- `typeLabel?: string` (attribute `type-label`) — optional spoken/visible type qualifier

The internal button always derives its own localized accessible name from `text` and optional
`typeLabel`/`type`. Blank or whitespace-only `text` uses the localized “Untitled entity” fallback
before the type template is composed, so it never produces a leading punctuation fragment such as
`, person`. An authored host `aria-label` intentionally names only the custom-element boundary;
it is not copied onto the shadow button because host naming does not cross that boundary.

**Methods:**

- `focus(options?: FocusOptions)` and `blur()` move focus to and from the chip button.
- `click()` activates the rendered chip button and emits `lr-entity-select`.
- A blank entity ID disables focus and activation.

**Events:** `lr-entity-select` (`detail: { entityId }`, click, or Enter while focused),
`lr-entity-open` (`detail: { entityId }`, dblclick, or Space while focused).

**Slots:** default — rich preview content (typically a compact `lr-entity-card`), shown in a
floating popover on hover or keyboard focus (the focused control matches `:focus-visible` and no pointer press preceded it). No content means no popover and no hover affordance at all.

**CSS parts:** `base` (the clickable `<button>`), `label`, `popover`.

**Themeable custom properties:** `--lr-entity-chip-color` (default `var(--lr-color-brand)`,
text/accent color), `--lr-entity-chip-bg` (default `var(--lr-color-brand-quiet)`),
`--lr-entity-chip-border` (default `transparent`, the chip's `--lr-border-width-thin` outline).

The anchored detail popover is a floating surface and paints from the **shared overlay-surface family**:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border-subtle)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.

`--lr-positioning-strategy` — the preview popover reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-entity-chip>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset entity chip beneath it.

**Optional peer deps:** none.

```html
<p>
  …first described by
  <lr-entity-chip entity-id="e1" text="Ada Lovelace" type="person">
    <lr-entity-card without-focus-button></lr-entity-card> </lr-entity-chip
  >.
</p>
```

**Known gotchas:**

- Reuses `lr-citation-badge`'s exact "real preview content" detection (an assigned element with no
  other `slot`, or non-whitespace text) to decide whether a popover exists at all.
- Preview content is supplementary and inert. Disable interactive actions on a slotted
  `lr-entity-card` as shown above, and handle the chip's own `lr-entity-select`/`lr-entity-open`
  events for navigation.
- A blank `entityId` disables the chip and cannot produce an activation/open event.
- An open popover participates in shared Escape ordering even while only hovered, deferring to a
  genuinely topmost overlay opened on top of it.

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
Scope/page-size changes reset page zero.

`sourcePage: number = 0` (`source-page`) is zero-based;
`sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500. Readonly
`sourceTotal: number | null` reports the authoritative matching neighborhood count after success,
or `null` without a source/center or while unavailable. A total shrink receives at most one
corrective last-page request. Pager navigation reaches the complete matching domain with at most
500 current native-button rows, independent of the legacy `virtualizeAt` threshold.

Source and `records` revisions must agree and remain immutable (nonempty string or finite number).
`records.query({ revision, locale, signal, page, pageSize, query })` receives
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

**CSS parts:** `base` (the stable root; it owns `role="group"` and the fallback name unless a
non-empty host `aria-label` owns the component, while a nested `role="list"` owns the rows below
`virtualizeAt`), `group-header` (only when `groupByRelation`; above
`virtualizeAt` this is the internal virtual-list's own group label, re-exported under the same
name), `row` (`role="listitem"`; above `virtualizeAt` this is the internal virtual-list's own row
wrapper, re-exported under the same name), `direction` (`aria-hidden` glyph; mirrors under RTL so an outgoing arrow points toward the neighbour), `relation`,
`node-label`, `node-meta` (secondary type/degree text, when present), `expand-button` (only when
`expandable`), `limit` (input-admission notice), `empty` (shown when `rows` is empty). Every part presents identically either side of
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

## `lr-path-strip`

Focus on a node survives clearing the path (it moves to the region) and repopulating it. The `limit` notice's total includes entries dropped at the collection boundary. `.strings` overrides reach the scroller.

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

## `lr-community-card`

A cluster/community summary card (GraphRAG community report): label, LLM summary excerpt, member
count, member chips with overflow, and a drill-in action. Doesn't own community rendering on the
graph or membership fetching — `lr-drill` asks the host to load members/subgraph.

**Properties:**

- `community: LyraCommunity | null = null` (attribute: false) — `LyraCommunity { id: string; label:
string; summary?: string; memberCount?: number }`; `memberCount` is a non-negative safe-integer
  total for paged data and is authoritative only when it is at least `members.length`; a smaller or
  invalid total cannot contradict the known rendered records; `null` renders the empty state
- `members: LyraEntity[] = []` (attribute: false) — rendered as chips, up to `maxMembers`
- `maxMembers: number = 8` (attribute `max-members`) — remaining members collapse into a "+N"
  overflow chip
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) omits the summary excerpt and member chips, and tightens `[part='base']`'s
  padding/gap — same convention as the sibling `lr-entity-card`'s `size`.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`), the same property this component's sibling `lr-entity-card`
  carries. `'card'` (the default) keeps the bordered, filled, padded box; `'plain'` removes the
  border, background, and padding, so a card nested inside a container that already draws a border
  doesn't double it. The exported alias `CommunityCardAppearance` is retained as a name for the same
  union.

**Events:** `lr-drill` (`detail: { communityId }`, the drill button, header, or overflow chip — all three
mean "show me this whole community"), `lr-entity-select` (`detail: { entityId }`, a member chip was
activated).

**Slots:** `actions` — extra header actions alongside the built-in drill button.

The host `aria-level` attribute overrides the title heading level live; removing it restores 3, and
an out-of-range value uses 3. `headingLevel?: LyraHeadingLevel` (attribute `heading-level`,
`'1'`-`'6'` or `'none'`) wins whenever it is set; `'none'` keeps the title button without heading
semantics.

**CSS parts:** `base`, `header`, `title` (`role="heading" aria-level="3"` by default, wrapping a `<button>`),
`member-count`, `summary` and `members` (both omitted while `size` is `s` or smaller), `member`,
`overflow` (the "+N" chip button), `drill-button`, `actions`, `empty` (shown when `community` is
`null`).

**Themeable custom properties:** `--lr-community-card-bg` (default `var(--lr-color-surface)`) —
`[part='base']`'s RESTING background, so a panel retinting its `lr-entity-card`/`lr-source-card`
siblings can retint this card with it; `frame='plain'` still drops the fill entirely.
`--lr-community-card-compact-padding` (default `var(--lr-space-s)`) and
`--lr-community-card-compact-gap` (default `var(--lr-space-xs)`) — `[part='base']` padding/gap
while `size` is `s` or smaller. Otherwise shared tokens.

**Optional peer deps:** none.

```html
<lr-community-card></lr-community-card>
<script>
  document.querySelector("lr-community-card").community = {
    id: "c1",
    label: "Early computing pioneers",
    summary: "A cluster of 19th-century mathematicians and engineers.",
    memberCount: 12,
  };
</script>
```

**Known gotchas:**

- `memberCount` (not `members.length`) is the authoritative displayed count whenever it's larger —
  useful when the host sends only a preview slice of members alongside the real total.
- A blank community id renders the empty state. Members with blank ids and later duplicates are
  omitted first-wins before count fallback, overflow, rendering, or events.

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
- `virtualizeAt: number = 50` (attribute `virtualize-at`)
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

**CSS parts:** `base` (the result wrapper; it is the `role="group"` named by `label` only for a
standalone, populated inspector, and carries neither role nor name in the empty state, when
`ordinalIndex` is set, or when a non-empty host `aria-label` makes the host the owner), `chunk` (one chunk row; carries `role="listitem"` only
below `virtualize-at` — while virtualized the surrounding `lr-virtual-list` row supplies that role
instead), `chunk-current` (additional part on the row matching `activeChunkId`), `score` (visible
percent text), `score-current` (additional part on the current row's score line), `score-bar`
(`aria-hidden` track), `score-fill` (tone-mapped fill), `score-fill-success` /
`score-fill-warning` / `score-fill-danger` (additional part on the fill, one per scoring tier),
`open-button`, `title` (the `<span>` inside `open-button` carrying the visible title text), `text`
(omitted while `size` is `s` or smaller), `text-clamped` (additional part on a `text` preview that
is still collapsed; dropped once expanded), `toggle` ("Show more"/"Show less", omitted while `size`
is `s` or smaller),
`empty` (shown when `chunks` is empty).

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
`::part(chunk)[data-active]` is invalid CSS — Shadow Parts forbids an attribute selector after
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

## `lr-source-picker`

A checkbox tree/list scoping which sources ground the next answer: tri-state folders, select-all,
type icons, search. **Not `FormAssociated`, deliberately**: this is a scoping panel, not a form
control — the selection is immediate app state consumed by the next retrieval call, exactly the
stance `lr-tool-select-dialog` already takes.

Toggling search retains the query and selected source IDs. Re-enabling a retained filter repairs the
active tree row so one visible usable Tab stop remains whenever rows are visible; focus already in
the tree follows that repair, while focus outside is preserved. The default entry registers
`lr-input`, `lr-checkbox`, and `lr-empty` lazily on first render of the state that uses them;
`updateComplete` waits for that registration and each child's first render. For server-rendered
child markup, import those child entries before rendering.

**Properties:**

- `sources: LyraSourceEntry[] = []` (attribute: false) — `LyraSourceEntry { id: string; label:
string; mimeType?: string; name?: string; children?: LyraSourceEntry[] }`; flat (no `children`) or
  a tree — presence of `children` makes a row a group/folder with tri-state select. Input is
  rendered with a file badge for leaf rows only: a leaf without `name` uses its `label` as the
  filename fallback, while group rows pass no filename. Set `name: ''` on a leaf to suppress a
  label-derived badge token.
  normalized once into a deterministic nonblank first-id-wins model with identity/cycle detection,
  a depth ceiling of 64 and a 2,000-node ceiling; blank/whitespace ids, duplicate ids, and other
  rejected/truncated input fail closed with localized visible status rather than recursing or
  exposing ambiguous controls. A nonempty raw payload with no valid root entries renders a localized
  invalid-value error rather than the ordinary no-data state
- `selectedSourceIds: string[] = []` (attribute: false) — controlled; blank ids, duplicates, and ids
  that are not leaves in the current `sources` tree are pruned, and the host assigns updates back from
  `lr-selection-change`
- `withoutSelectAll: boolean = false` (attribute `without-select-all`) — omits the header control
  that otherwise selects or clears every leaf source — only the leaves matching the filter while one
  is active, leaving hidden selections untouched.
- `withoutSearch: boolean = false` (attribute `without-search`) — omits the built-in source filter.
- `readonly: boolean = false` (reflected) — locks selection changes while keeping search, folder
  expansion, and keyboard inspection usable; disables the built-in select-all checkbox and
  suppresses `lr-selection-change-request` and `lr-selection-change` from user toggles. While set,
  `[part="tree"]` gets `aria-describedby` pointing at visually hidden text (localized
  `sourcePickerReadonlyDescription`, English "Read-only. Selection cannot be changed.") so assistive
  technology announces that the still-checkable rows cannot be changed; the description is absent
  otherwise.
- `label?: string` — fallback name for the source tree; omission uses the localized picker label,
  while an empty or whitespace-only string falls back to the localized name too
- `accessibleLabel: string | null = null` (attribute `aria-label`) — as a JS-only property while
  the host attribute is absent, overrides the tree name. Authored host `aria-label` instead names
  the picker as a whole (including explicit-empty/dynamic values) and is not cloned onto the tree,
  which retains the distinct `label`/localized name
- `size?: LyraSize` (reflected) — opt-in density tier forwarded to the composed filter `lr-input`,
  on the library's one six-step ladder (`2xs`/`xs`/`s`/`m`/`l`/`xl`, or `small`/`medium`/`large`).
  Forwarding is the only way to reach that field, which resolves its tier inside its own shadow
  root. With no `size` the field keeps its own `m` default; an unsupported value normalizes to the
  omitted state and removes the attribute

**Events:** `lr-selection-change-request` (`detail: { selectedSourceIds, previousSelectedSourceIds }`)
is dispatched before a user toggle (row click, Space or Enter, or select-all) commits; toggling an
empty folder, select-all with no target leaf, or any control while `readonly` is set changes nothing
and dispatches neither event. Cancelable:
`preventDefault()` keeps the current selection, select-all checkbox included, and emits no
`lr-selection-change`; a listener may instead resolve it by assigning a new `selectedSourceIds`
array itself, which also suppresses the built-in commit. A `sources` reassignment that prunes the
selection does not ask. `lr-selection-change` (`detail: { selectedSourceIds }`, the complete updated leaf-id
array, fired after every toggle including select-all. Also fired when a `sources` reassignment
prunes a previously-selected id that is no longer a valid leaf. Not fired when a consumer sets
`selectedSourceIds` directly; that assignment is normalized silently). The select-all checkbox's and the filter field's
`lr-checkbox-toggle-request`, native `input`/`change`, `lr-input`/`lr-change`, the filter's
`lr-change-request`/`lr-clear`/`lr-input-settled`, `lr-invalid`, and both controls' relayed
bubbling `focus`/`blur` stay inside the component, so an ancestor cannot veto the filter's commit
and desynchronize it from the tree; `lr-selection-change` is the host-level report.

**Slots:** none.

**CSS parts:** `base`, `search` (the built-in filter `lr-input`, omitted while `without-search` is
set), `select-all` (omitted while `without-select-all` is set), `select-all-control` (the shared `lr-checkbox` semantic
owner), `summary` ("{selected} of {total} selected"), `tree`
(`role="tree"`), `item` (`role="treeitem"`; selection appears only through tri-state
`aria-checked` — `"true"`, `"false"`, or `"mixed"` — and intentionally has no duplicate
`aria-selected` state), `disclosure` (a folder row's pointer-only expand/collapse chevron, rotated when expanded and
mirrored under RTL; the surrounding treeitem owns keyboard expansion),
`checkbox` (tri-state box: a check when selected, a dash when mixed), `icon` (the `lr-file-icon` type
badge), `label`, `empty` (an `lr-empty`: `noData` when `sources` is empty, `noMatches` when a filter
empties the tree), `error` (a nonempty raw
payload containing no valid roots), `limit` (`role="note"`; localized `sourcePickerLimit` message when the bounded
normalizer omitted sources or the public `sources` snapshot dropped entries — for example a folder
whose `children` exceed the 10,000-entry snapshot ceiling — also announced politely once it appears
after mount; when nothing renderable survived it replaces the `empty`/`error` state). Post-mount no-match and recovery transitions announce through the shared
light-DOM polite sink; positive matches announce a localized count. The shadow messages are visible
mirrors, never live regions.

**Themeable custom properties:** `--lr-source-picker-checked-bg` — the background of a fully-checked
selection control: the `select-all` pill (whose resting default is `var(--lr-color-brand-quiet)`) and
a fully-selected entry's `[part='checkbox']` (whose resting default is `var(--lr-color-brand)`). The
two keep their distinct defaults while it is unset; setting it unifies both.
`--lr-source-picker-checked-border-color` (default `var(--lr-color-brand)`) — the border color of every
checked _or_ mixed selection control. `--lr-source-picker-mixed-bg` (default
`color-mix(in srgb, var(--lr-color-brand) 50%, var(--lr-color-surface))`) — the background of a
partially-selected entry's `[part='checkbox']`, so a tri-state folder reads as distinct from a fully
selected one. All three are inline `var()` fallbacks at the point of use rather than `:host`
declarations, so each can be set on the element _or on any ancestor_:
`::part(checkbox)[aria-checked='true']` is invalid CSS — Shadow Parts forbids an attribute selector
after `::part()` — which previously left re-pointing the library-wide `--lr-color-brand` token as
the only lever, repainting every other brand surface with it. `--lr-source-picker-indent-size`
(default `var(--lr-size-1-25rem)`) — the indent step added to `[part='item']`'s
`padding-inline-start` per nesting level; the total indent is capped at `--lr-size-8rem` so a deeply
nested tree cannot push its labels out of view. The component writes each row's own depth inline as
the plain number `--lr-source-picker-depth`, which is indent plumbing rather than a retheming knob —
set the step, not the depth. Plus shared tokens otherwise.

**Optional peer deps:** none.

```html
<lr-source-picker></lr-source-picker>
<script>
  const picker = document.querySelector("lr-source-picker");
  picker.sources = [
    {
      id: "folder-1",
      label: "Reports",
      children: [{ id: "doc-1", label: "Q3.pdf", mimeType: "application/pdf" }],
    },
  ];
  picker.addEventListener(
    "lr-selection-change",
    (e) => (retrievalScope = e.detail.selectedSourceIds)
  );
</script>
```

**Known gotchas:**

- Deliberately not form-associated — `lr-selection-change` is the only wiring; there's no
  `name`/`value`/`FormData` participation the way a genuine form control would have.
- Selection, filtering and projection all consume the same bounded normalized tree. Repeated ids
  use the first depth-first occurrence; cyclic/repeated object identities are skipped.
- An active filter shows every matching folder open whatever its stored expansion: the expand key
  moves into a shown folder's first child, the collapse key moves to the parent, and the disclosure
  chevron does nothing until the filter is cleared, which restores the stored expansion.
- When the focused search field or select-all control is removed (`without-search`,
  `without-select-all`, or a `sources` change), focus moves to the next remaining control, then to
  `[part="base"]`, which shows a focus ring for keyboard users.

**Pointer-state tokens:** `--lr-source-picker-item-hover-bg`, `--lr-source-picker-item-active-bg`.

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

**CSS parts:** `base`, `section`, `header` (a section's disclosure `<button>`), `toggle` (the header's
chevron; rotated while expanded, mirrored under RTL), `count` (a section's
full item-count badge), `body` (stable `aria-controls` target; heavy rows mount only while expanded),
`limit` (localized notice above 500 rows per section), `entity-row` (the wrapping row of entity chips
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

## `lr-mind-map`

The `disclosure` part shows a plus on collapsed parents and a minus on expanded parents.

A radial expandable topic tree (NotebookLM Mind Maps): a spatial overview of a topic hierarchy where
activating a topic drills in or hands the topic to the chat. Hierarchy, not network — no cross-links,
no force simulation, no communities, no edge labels (that's `lr-graph`). Zero-dependency SVG; the
radial layout is closed-form arithmetic, in its own `mind-map-layout.ts` module, mirroring
`lr-word-cloud`'s dependency-free precedent.

**Complete source topics:** `treeSource: MindMapSource | undefined`
(attribute: false) takes precedence over `topics`. Invalid defined sources fail visibly without
legacy fallback; only `undefined` restores the current legacy topics and their expansion state.

```ts
import "@aceshooting/lyra-ui/components/lr-mind-map.js";
import type { MindMapSource, LyraTopic } from
  "@aceshooting/lyra-ui/components/retrieval/mind-map/mind-map.class.js";
import type { LyraHierarchySource, LyraHierarchyQuery, LyraHierarchyRow } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`MindMapSource = LyraHierarchySource<LyraTopic, LyraHierarchyQuery>`; its exact shared protocols
are in [shared source contracts](shared/events-and-types.md). The provider implements
`project({ revision, locale, signal, query, state, action })`, with fixed query
`{ search: '', hiddenKinds: [] }`. Revision is a nonempty string or finite number. A projection
supplies a nonempty immutable `state` token of at most 65,536 UTF-16 units, global logical `total`,
a complete visible-preorder `rows` view and optional `focusIndex`. `rows.count <= total`, and the view is either indexed
`count`/`itemAt`/`keyAt`/`indexOfKey`, or ranged `count`/`read`/`indexOfKey` with exact in-bounds
reads and direct key resolution. Provider preorder, parent keys, one-based `level`, `position`
and `setSize`, `childCount`, `expanded`, `selected`, optional `disabled` and `selectionState`
remain authoritative. This route never reads nested `value.children`, seeds expansion from
`expandDepth`, or applies local expansion overrides.

The semantic tree navigator reaches the complete provider-visible preorder, with global
Home/End, Up/Down, RTL-aware expansion/parent keys and disabled-row handling.
`revealSourceKey(key: string): Promise<boolean>` asks the provider to reveal any logical key and
focuses its returned `focusIndex`; false means unset/invalid/absent/disabled, failed focus
transfer or superseded work. Reveal, refresh and reconnect emit no topic event.

The SVG is a bounded view of one connected represented subtree drawn from ready mounted
navigator rows, at most 301. Its local root is the first represented row whose parent is absent
from that mounted set. Only exact represented parent links join the subtree; omitted ancestors
and other disconnected branches are not fabricated. The local root need not be the global root.
The navigator keeps full global depth/sibling metadata even when ancestry lies outside the cache.
The diagram uses provider child counts and expansion flags, so a clipped parent is still a parent.
A localized `limit` notice reports diagram nodes shown versus the complete visible-preorder
count, rather than implying the SVG contains the full source. `source-diagram` has a bounded
`var(--lr-size-20rem)` block size; the global navigator remains available with that view.
No full-source layout or second provider collection is built.

Only own data fields `id` and `label` are projected; `id` must be nonblank and equal `row.key`,
nonstring labels normalize to empty text, and accessor-backed/oversized fields fail visibly.
Each normalized row's key, parent key, id and label share a 65,536 UTF-16-unit budget; retained
rows, focused reserve and pending admission share a 2,000,000-unit payload ceiling. Four 100-row
pages retain at most 400 rows plus one focused row; at most 301 navigator rows mount and at most
two physical range reads run. Projection work permits one physical call plus only the latest
queued intent. Ignored aborts keep physical permits until settlement; providers should settle
promptly after cancellation. Diagram rows reference only current normalized mounted rows and
bounded geometry; provider storage/index construction remains caller-owned.

Accepted current user parent expansion emits the existing `lr-topic-toggle { topicId, expanded }`;
accepted current leaf selection emits `lr-topic-select { topicId }`, always with the original key.
Source activations delegate provider actions instead of mutating legacy expansion state. Diagram
keyboard navigation delegates to the global navigator. Loading, failure and obsolete actions
cannot emit events against a replacement row, even if it reuses the key. Source parts are
`source-list`, `source-row`, `source-toggle`, `source-label`, `source-status`, `source-error` and
`source-diagram`; localized loading, complete visible/logical counts, empty and projection/row
failure with retry are distinct states.

Reassign even the same source or call a keyless `requestUpdate()` after revision/state changes.
Named local paints, resize and direction changes reuse admitted rows; effective locale/revision
changes request a new projection. Replacement, superseding project/reveal, unset, disconnect and
adoption revoke old diagram rows, navigation callbacks and actions; reconnect requests current
input. The accepted request's original revision/signal remains authoritative during normalization,
so a reentrant source change cannot finish an obsolete display record.

The following array admission, initial-depth expansion and 500-node sampling rules apply with
`treeSource` unset.

**Properties:**

- `topics: readonly LyraTopic[] = []` (attribute: false) — `LyraTopic { id: string; label: string; children?:
readonly LyraTopic[] }`; a single root sits at the center, multiple roots hang off an implicit center hub.
  Assignment copies own data fields without invoking accessors, inspecting at most 50,000 source
  positions breadth-first and retaining at most 64 descendant levels. Invalid entries consume
  the inspection allowance. Shared occurrences keep the existing depth-first first-ID layout
  behavior
- `label?: string` — accessible name for the SVG group and the implicit hub's text; omission uses
  the localized mind-map label, while an explicit empty string stays empty
- `expandDepth: number = 1` (attribute `expand-depth`) — initial expansion depth (root + first
  ring); expansion state afterward is component-managed per topic id and survives `topics`
  reassignment

With `treeSource` unset, above 500 currently-visible nodes (per the current expand/collapse state),
the SVG and the
parallel sr-only tree both render a deterministic, connectivity-preserving, subtree-size-weighted
sample instead of every node: a kept node's parent, if any, is always kept too (no floating nodes
with a dangling connector or a gap in the `role="tree"` walk), and a larger branch keeps
proportionally more of its own nodes than a small one, sampled evenly across a wide/flat branch's
own child list rather than dropping its tail outright. A surviving node keeps the position the
full layout gave it. A localized "showing N of M" notice appears in `[part="limit"]`.

The legacy `input-limit` part reports omitted branches even when collapsed. Unseen descendant
totals are not counted; the render-decimation notice describes only the retained hierarchy.

**Events:** `lr-topic-select` (`detail: { topicId }`, a _leaf_ topic was activated),
`lr-topic-toggle` (`detail: { topicId, expanded }`, a parent topic was activated, or auto-expanded by
keyboard descent).

**Slots:** none.

**CSS parts:** `base`, `svg` (the single-tab-stop focus target), `node`, `node-label`, `disclosure` (the plus or minus on a topic with children), `link`
(parent-child connector), `focus-ring` (keyboard focus ring), `limit` (the "showing N of M"
render-cap notice, present above 500 legacy visible nodes and always in source mode),
`input-limit` (legacy input-admission notice), `live-region` (visually hidden
announcement region), `empty` (shown when legacy `topics` is empty).
Source-mode parts: `source-diagram` (the bounded connected subtree), `source-list` (the global
virtualized navigator), `source-row` (a hierarchy row with global position metadata),
`source-toggle` (expand, collapse or retry action), `source-label` (topic label), `source-status`
(loading, empty and global-count status), and `source-error` (failure and retry status).

**Themeable custom properties:** `--lr-mind-map-ring-gap` (default `6rem`, radius step per depth
ring, read on each relayout: connect, resize, `dir`/`lang`, data or expansion change; a zero,
negative or unresolvable length uses the default). `--lr-mind-map-link-color` (default `var(--lr-color-border)`) and `--lr-mind-map-link-width` (default `1.5`) style the links; `--lr-mind-map-node-fill` (default `var(--lr-color-brand)`) fills each topic circle. `--lr-mind-map-node-hover-halo` (default `var(--lr-color-brand-quiet)`) — stroke color of
the halo drawn around a topic node's dot on `:hover`, giving mouse users the same "this is
clickable" feedback keyboard users already get from the drawn `focus-ring` part.
`--lr-mind-map-label-halo` (default `var(--lr-color-surface)`) — halo stroke behind topic labels.
`--lr-mind-map-source-block-size` (default `20rem`) — block size of the source-mode diagram box; the diagram scales to fit it and scrolls when it still overflows.

**Optional peer deps:** none.

```html
<lr-mind-map style="height:480px" expand-depth="2"></lr-mind-map>
<script>
  document.querySelector("lr-mind-map").topics = [
    {
      id: "root",
      label: "Computing history",
      children: [
        {
          id: "people",
          label: "People",
          children: [{ id: "ada", label: "Ada Lovelace" }],
        },
        { id: "machines", label: "Machines" },
      ],
    },
  ];
</script>
```

**Known gotchas:**

- With `treeSource` unset, a user's explicit expand/collapse only ever overrides the `depth < expandDepth` default in the
  direction chosen — reassigning `topics` (even with the same ids) never silently discards that
  override.
- Node-position transitions use `--lr-transition-base`, which already collapses to near-zero under
  `prefers-reduced-motion: reduce` globally, so expansion snaps rather than tweening for a
  reduced-motion user with no extra branching in this component.
- Legacy topic ids must be nonblank and unique across the complete hierarchy. Later depth-first duplicates
  and their subtrees are omitted before layout, navigation, expansion state, rendering, or events.

---

## `lr-citation-badge`

A whitespace-only `label` counts as absent. Under forced colors, hover and press draw a system outline.

An inline `[n]` citation marker with a hover or keyboard-focus preview popover (the focused control matches `:focus-visible` and no pointer press preceded it) and confidence/verification-status
coloring. First-party invention (no Web Awesome equivalent). Meant to sit inline in a chat message's
text, each badge carrying a `source-id` that matches a corresponding `<lr-source-card>` shown
elsewhere on the page (a sibling component in this family) — this component never imports or knows
anything about `<lr-source-card>`, it only carries the id through its event details.

**Properties:**

- `index: number = 1` — the citation number shown, e.g. `3` renders as `[3]`.
- `status: CitationBadgeStatus = 'default'` (reflected) — one of `'default' | 'high' | 'medium' |
'low' | 'verified' | 'unverified'`; drives the badge's color and (unless `label` is set) part of
  its accessible name.
- `sourceId: string = ''` (attribute `source-id`) — id of a corresponding `<lr-source-card>`,
  echoed back verbatim in both events; never read or validated by this component.
- `href: string = ''` — optional direct link target for the citation's source, carried into
  `lr-citation-open`'s detail as-is; this component never navigates.
- `label: string = ''` — adds caller-supplied context to the localized citation-button name while
  retaining the visible citation number (for example, `"Citation 3, Annual report"`). Authored host
  `aria-label` independently names the component and is not cloned onto that nested button. Host
  naming does not cross the shadow boundary, so the button retains its own localized
  citation/index/status name.
- `rovingTabIndex?: number` (attribute: false) — optional tab index for the internal citation
  button when a parent owns keyboard movement across a list; unset keeps its normal Tab stop.

**Methods:**

- `focus(options?: FocusOptions)` and `blur()` move focus to and from the citation button.
- `click()` activates the rendered citation button and emits `lr-citation-activate`.

**Events:**

- `lr-citation-activate` (`detail: { sourceId: string; index: number }`) — fires on click, or on
  Enter while focused (native `<button>` behavior, no listener needed for the Enter case). The
  lightweight "jump to this source" signal.
- `lr-citation-open` (`detail: { sourceId: string; index: number; href?: string }`) — fires on
  dblclick, or on Space while focused. A distinct "full preview" signal; `href` is `undefined` when
  the `href` prop isn't set. A double-click also fires two `lr-citation-activate` events (one per
  constituent click, standard browser `dblclick` behavior) in addition to the one `lr-citation-open`.

**Slots:** default — rich preview/tooltip content (e.g. a filename + excerpt), shown in a floating
popover on hover or keyboard focus (the focused control matches `:focus-visible` and no pointer press preceded it). This is _not_ the badge's visible content (the badge always renders
`[index]`); nothing renders at all (no hover affordance) when this slot is empty.
When populated, the button carries `aria-describedby` referencing the same-shadow-tree popover,
which owns `role="tooltip"` whether currently shown or hidden.

**CSS parts:** `base` (the clickable `<button>`), `bracket` (each of the two literal `[`/`]` glyphs),
`index` (the citation number), `popover` (the floating preview panel, only meaningful while open).

**Themeable custom properties:** `--lr-citation-badge-accent` / `--lr-citation-badge-bg` /
`--lr-citation-badge-border`. Their private defaults follow `status`, but an inherited or direct
public value remains authoritative in every status. Shared tokens include
`--lr-color-text-quiet`, `--lr-color-text`, `--lr-color-success` / `-success-quiet`,
`--lr-color-warning` / `-warning-quiet`, `--lr-color-danger` / `-danger-quiet`, `--lr-radius`,
`--lr-space-s`/`-m`, `--lr-transition-interactive`, `--lr-focus-ring-*`.

> Retheming a group of badges from outside `<lr-citation-badge>` (e.g. per-source or
> per-confidence colors)? Set the component hooks above on their ancestor wrapper. Use
> `--lr-theme-*` instead only when changing a shared semantic palette input for the entire subtree.

The anchored source-preview popover is a floating surface and paints from the **shared overlay-surface family**:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border-subtle)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` (default `var(--lr-radius-container)`) is the matching corner radius.

`--lr-positioning-strategy` — the source-preview popover reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-citation-badge>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset citation badge beneath it.

**Optional peer deps:** none.

```html
<p>
  Revenue grew 12% year over year
  <lr-citation-badge index="1" status="verified" source-id="doc-1">
    <strong>annual_report.pdf</strong> — "Revenue grew 12% year over year,
    driven primarily by..." </lr-citation-badge
  >.
</p>
<script type="module">
  document.addEventListener("lr-citation-activate", (e) => {
    document
      .querySelector(`lr-source-card[source-id="${e.detail.sourceId}"]`)
      ?.scrollIntoView({ block: "center" });
  });
</script>
```

The popover is positioned with the same internal `place()` helper (`top-start` placement) that
`<lr-tool-call-chip>` uses for its own detail tooltip, and never traps focus — it's supplementary
preview content, not a modal, so Tab continues past the badge normally even while the popover happens
to be visible from a mouse hover. Hovering and keyboard focus are tracked as independent "keep it
open" reasons (mirroring `<lr-toast-item>`'s hovering/focused pair), so the pointer leaving while
the badge still holds keyboard focus doesn't schedule a hide the focus is still holding open;
pointer or scripted focus neither opens nor holds the popover. There's a
200ms grace period before a hover/focus-out actually hides the popover, so moving the pointer from
the badge onto the popover to keep reading it doesn't make it vanish mid-move (the panel is `inert`,
so its preview is for reading, not selecting or copying); Escape and blur (Tab away) close it
immediately instead, with no delay.

Status coloring follows a semantic scheme: `verified`/`high` use the success tones (a claim that's
been checked, or the model is confident in); `medium`/`low` use warning tones; `unverified` uses the
_danger_ tone — deliberately distinct from `low`, since "hasn't been checked at all" is a different
(arguably riskier) claim than "checked but uncertain". `default` renders as plain neutral text with
no background tint, for citations that carry no confidence/verification signal at all.

**Known gotchas:**

- Enter and Space are given distinct meanings (Enter = activate via native `<button>` click, Space =
  open) — Space's native click-on-keyup is preempted with `preventDefault()` on keydown (auto-repeats
  of a held Space included) so it fires `lr-citation-open` once instead of triggering an
  `lr-citation-activate`.
- Escape closes the popover through the shared overlay stack, which lets only the topmost overlay
  act on it, so a surrounding `<lr-dialog>` stays open. The key event is not stopped: application
  `keydown` listeners still receive it.
- An open popover participates in shared Escape ordering even while only hovered, deferring to a
  genuinely topmost overlay opened on top of it.
- The preview slot's presence is tracked in JS (`hasPreviewSlot`), not via CSS `:empty` — the
  `[part="popover"]` always contains a literal `<slot>` child, so `:empty` would never match even
  with nothing assigned.

---

## `lr-source-list` / `lr-source-card`

A collapsible "Sources" panel for one chat message (`lr-source-list`) that groups a set of
`lr-source-card` entries. First-party invention (no Web Awesome equivalent). Cards are meant to be
direct light-DOM children of the list (plain composition — no `.items` array prop, the same shape
`<lr-multi-split>`'s panels take), though `lr-source-card` renders and functions fine standalone.

### `lr-source-list`

A list writes item roles onto its children only while connected. A slotted card whose `source-id` was removed reports `itemId: ''` and its `lr-toggle` is still contained.

**Properties:**

- `expanded: boolean = false` (reflected) — whether the card list is currently shown. Starts
  collapsed by default so a message's sources don't eat vertical space until asked for.
- `label?: string` — header text used when `label-plural` isn't set, e.g. `"Sources"`.
- `labelPlural: string = ''` (attribute `label-plural`) — fully consumer-built, already-pluralized
  header summary, e.g. `"3 sources"` or `"1 source"`; this component never counts or pluralizes on
  its own. Takes precedence over `label` when both are set. If neither is set, the header falls back
  to the localized `sourceListDefaultLabel` string (English default: `"Sources"`). A blank or
  non-text `label-plural` falls back to `label`, and a blank or non-text `label` to that default.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the header and list padding/gap, for a panel rendered repeatedly down a
  message transcript — same convention as this list's own slotted `lr-source-card` children's
  `size`. Purely a density knob: the outer border and surface stay, so pair it with
  `frame="plain"` to remove card chrome.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`). `'card'` (the default) keeps the bordered, filled outer
  container. `'plain'` removes that outer border, background, and corner radius so a list nested
  inside existing message chrome does not double it. Plain preserves the header/list divider and
  whichever regular or dense padding applies.

**Getters:** `sourceCount: number` — read-only, live-updated count of the currently-slotted children,
handy for building a `label-plural` string reactively, e.g. `` list.labelPlural = `${list.sourceCount} sources` ``.

**Methods:** `focus(options?)` and `blur()` move focus to or from the header.
`click()` activates the header and emits `lr-toggle` with the new `expanded` state.

**Events:** `lr-toggle` carries `{ expanded }` for the list header or `{ expanded, itemId }`
for a slotted source card's disclosure. The list re-emits one card toggle at its boundary.

**Slots:** default — `<lr-source-card>` elements, neutral `<div>`/`<span>` wrappers, or
author-owned `role="listitem"` entries. When every assigned child is one of those list-compatible
forms, `[part="list"]` supplies `role="list"` and neutral, unroled children temporarily receive
`role="listitem"`. Native controls and children with another explicit or native semantic role retain
their own semantics; their presence omits list/listitem roles rather than creating an invalid ARIA
list context. When every assigned child returns to this list-compatible allowlist, the
list/listitem semantics return. Items forwarded through a wrapper's `<slot>` count as assigned
children: they take the same roles, their author role changes are observed, and a forwarded
card's toggle is re-emitted at the list boundary.

**CSS parts:** `base` (outer container), `header` (the clickable `<button>` toggling `expanded`),
`toggle` (the chevron indicator inside the header), `list` (wrapper around the default slot, `hidden`
while collapsed).

**Themeable custom properties:** `--lr-source-list-compact-header-padding` (default
`var(--lr-space-2xs) var(--lr-space-s)`) and `--lr-source-list-compact-header-gap` (default
`var(--lr-space-2xs)`) — `[part="header"]` padding/gap while `size` is `s` or smaller;
`--lr-source-list-compact-gap` (default `var(--lr-space-2xs)`) and
`--lr-source-list-compact-list-padding` (default `var(--lr-space-s)`) — `[part="list"]` gap/padding
at that size. All four are inline `var()`
fallbacks at their point of use, so any can be set on the element or an ancestor. Otherwise shared
tokens — `--lr-color-border`, `--lr-color-surface`,
`--lr-color-text`, `--lr-color-brand` / `-brand-quiet`, `--lr-radius-container`,
`--lr-space-2xs`/`-xs`/`-s`/`-m`, `--lr-transition-interactive`, `--lr-focus-ring-*`.

**Optional peer deps:** none.

### `lr-source-card`

Removing the `source-id` attribute restores `''`, so `lr-toggle` reports `itemId: ''`; `lr-open` reports `href: undefined` once `href` is removed.

The excerpt toggle’s accessible name combines its visible localized text with the source title.

**Properties:**

- `sourceId: string = ''` (attribute `source-id`) — stable identifier matching a
  `<lr-citation-badge>` elsewhere on the page.
- `heading: string = ''` — the source's display title, e.g. a filename, rendered as the `title`
  button's text. Falls back to `"Untitled source"` when empty.
- `page?: string | number` — optional page reference, e.g. `12` or `"iv"`, rendered as-is (never
  parsed/validated as a number), appended to the title as `" — p. {page}"`. A blank string or a
  non-finite number adds no page reference.
- `href?: string` — optional URL, echoed back (unopened) in `lr-open`'s detail.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the root padding and row gap, for the dense citation lists these cards
  usually render in. Purely a density knob: the border and background stay. `m` (the default) and
  larger keep the full card padding.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`). `'card'` (the default) keeps the bordered, filled, padded box;
  `'plain'` removes the border, background, padding and corner radius, so a card inside a
  `<lr-source-list>` (or any container already drawing its own border/dividers) doesn't double it.
  `plain` wins over the dense `size` tier when both are set — nothing left to tighten. The title and toggle keep
  their brand color and hover underline under `plain`, since neither ever depended on the card
  chrome. Use the shared `LyraFrame` type when authoring this property.
- `disabled: boolean = false` (reflected) — turns off this card's OWN controls. The `title` button
  and the "Show more"/"Show less" `toggle` both render `disabled`, so neither one can emit `lr-open`
  or `lr-toggle` and neither remains in the tab order, and the card paints at
  `--lr-opacity-disabled` with a `not-allowed` cursor on both. The one `lr-toggle` a disabled card
  can still emit is the automatic collapse when the `full` slot empties while expanded — that
  reports a state change the card genuinely made, exactly as it does when enabled. Both buttons
  carry the native `:disabled`, so `::part(title):disabled` / `::part(toggle):disabled` restyle the
  disabled affordance from outside. Every self-rendered sub-control is
  gated, not just the primary one: a card whose title is inert but whose disclosure toggle still
  expands reads as half-broken rather than disabled. Slotted `excerpt`/`full` content stays yours
  to disable. Not form-associated, so an ancestor `<fieldset disabled>` does not cascade here.
- `aria-pressed` and `aria-current` (attributes only) — forwarded reactively onto the `title`
  button, the control that carries this card's action, the same mechanism `<lr-button>` and
  `<lr-icon-button>` use. `aria-pressed` accepts `'true' | 'false' | 'mixed'`; `aria-current`
  accepts `'page' | 'step' | 'location' | 'date' | 'time' | 'true' | 'false'`. Anything outside
  those sets is dropped rather than passed through. The `toggle` button never receives either — it
  already owns `aria-expanded` for its own disclosure state, and two conflicting state claims on
  one control is worse than one. This is what lets a single-select citation list announce which
  source is the active one.

**Methods:** `focus(options?)`, `blur()` and `click()` act on the title button; `click()` opens the
source (`lr-open`). A disabled card takes no focus and ignores `click()`.

**Events:**

- `lr-toggle` (`detail: { expanded: boolean; itemId: string }`) — the per-card "Show
  more"/"Show less" toggle was activated, or the `full` slot emptied while expanded. Unrelated to the parent `lr-source-list`'s own
  expand/collapse, which only ever hides/shows the _set_ of cards, never a single card's own content.
- `lr-open` (`detail: { sourceId: string; href?: string }`) — the title was activated. This
  component never navigates on its own (a controlled component, the same convention
  `<lr-tool-call-chip>`'s `lr-tool-call-chip-select` follows); a listener decides what "open"
  means.

**Slots:** `excerpt` (a short preview; when left empty, the `excerpt` part collapses away entirely —
its wrapper is `hidden`, not just visually empty), `full` (the complete source text/chunk, hidden
behind the "Show more"/"Show less" toggle — when left empty, no toggle renders at all; removing all
`full`-slotted content while expanded auto-collapses it back). A slot forwarded from a wrapper's
`<slot>` counts only for the content actually assigned to it, never its fallback. Server-rendered
output keeps the `excerpt` wrapper visible until the browser can tell whether it has content.

**CSS parts:** `base` (outer container), `title` (the clickable title/page heading, a `<button>`),
`excerpt` (wrapper around the `excerpt` slot, `hidden` when the slot has no assigned content), `full`
(wrapper around the `full` slot, `hidden` while collapsed), `toggle` (the "Show more"/"Show less"
button — only rendered when the `full` slot has content).

**Themeable custom properties:** `--lr-source-card-bg` (default `var(--lr-color-surface)`) —
`[part='base']`'s RESTING background, the companion to the dense `size` tier's levers below;
`frame='plain'` still drops the fill entirely. `--lr-source-card-compact-padding` (default
`var(--lr-space-xs)`) —
`[part='base']`'s padding while `size` is `s` or smaller; `--lr-source-card-compact-gap` (default
`var(--lr-space-2xs)`) — the gap between `[part='base']`'s rows at that size. Both apply only in
the dense tier, so a dense citation list can be tuned without re-pointing shared spacing tokens
elsewhere. Plus shared tokens — `--lr-color-border-subtle`, `--lr-color-surface`,
`--lr-color-text` / `-text-quiet`, `--lr-color-brand`, `--lr-radius-container`, `--lr-space-xs`/`-s`,
`--lr-focus-ring-*`. When disabling the card moves keyboard focus onto `[part="base"]`, the base
shows an inset focus ring.

**Optional peer deps:** none.

```html
<lr-source-list label-plural="2 sources">
  <lr-source-card source-id="doc-1" heading="annual_report.pdf" page="12">
    <span slot="excerpt">Revenue grew 12% year over year...</span>
    <span slot="full"
      >Revenue grew 12% year over year, driven primarily by...</span
    >
  </lr-source-card>
  <lr-source-card source-id="doc-2" heading="q3_notes.md">
    <span slot="excerpt">No matching full-text chunk for this source.</span>
  </lr-source-card>
</lr-source-list>
<script type="module">
  // Elsewhere, a <lr-citation-badge>'s activation handler can scroll to and
  // highlight the matching card -- neither component needs extra API surface
  // for that, only source-id to be targeted by:
  document.addEventListener("lr-citation-activate", (e) => {
    const card = document.querySelector(
      `lr-source-card[source-id="${e.detail.sourceId}"]`
    );
    card?.scrollIntoView({ block: "center" });
  });
</script>
```

`lr-source-list` removes the card list from the accessibility tree (not just visually hides it)
while collapsed, via the native `hidden` attribute on `[part="list"]` — a screen reader user tabbing
past the header never lands on off-screen source cards they can't currently see. Both components
track slot presence in JS state (`slottedCount` on the list, `hasFullSlot` on the card) rather than
relying on CSS `:empty`, since a `[part]` wrapper always contains a literal `<slot>` child regardless
of assigned content. The list also reconciles its count in `firstUpdated()` as a fallback for
slot-forwarding scenarios or engines that don't fire `slotchange` for content already present at
parse time; the card reads its `excerpt`/`full` presence from light DOM before its first render,
resolving forwarding slots to their assigned content, and again on every `slotchange`.

**Known gotchas:**

- `lr-source-list` does not automatically build an “N sources” plural summary: provide
  `labelPlural` when that is wanted. Its no-label fallback is localized through
  `sourceListDefaultLabel`, and a per-instance `.strings` override reaches the rendered header.
- `lr-source-card`'s own expand/collapse (`full` slot, `lr-toggle` event) is completely
  independent of the parent list's `expanded`/`lr-toggle` — collapsing the list doesn't reset an
  individual card's `fullExpanded` state, and there is no cross-talk between the two components at
  all beyond DOM nesting.
- `lr-source-card` uses `heading` for the rendered title. The native host `title` attribute remains
  an independent browser tooltip and does not update the heading.

**Pointer-state tokens:** `--lr-source-list-header-hover-bg` (default `var(--lr-color-brand-quiet)`) and `--lr-source-list-header-active-bg`.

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
  grounding chain, which may span other entities/relationships/communities). Pass the same array to
  both when the two genuinely coincide
- `types: LyraNodeTypeStyle[] = []` (attribute: false) — readonly `{ id: string; label: string; color?: string;
shape?: 'circle' | 'square' | 'diamond' }`, the `lr-graph.nodeTypes` entry shape; forwarded to both
  `lr-entity-card` and `lr-provenance-panel`
- `thresholds: { high: number; medium: number } = { high: 0.75, medium: 0.5 }` (attribute: false) —
  forwarded to both `lr-chunk-inspector` and `lr-provenance-panel`
- `groupByRelation: boolean = false` (attribute `group-by-relation`) — forwarded to `lr-neighbor-list`
- `expandable: boolean = false` — forwarded to `lr-neighbor-list`
- `withoutFocusButton: boolean = false` (attribute `without-focus-button`) — forwarded to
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
- `lr-tab-show` carries `{ tabId }`, where `tabId` is `relationships`, `chunks` or `provenance`.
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

**CSS parts:** `base` (root, or the empty state's wrapper), `empty` (shown when `entity` is `null`),
`header`, `entity-card`, `confidence` (only when `confidence` is set), `tabs`, `neighbor-list`,
`chunk-inspector`, `provenance-panel`.

**Themeable custom properties:** shared tokens only.

**Optional peer deps:** none.

**Known gotchas:**

- The active tab is internal `@state`, not a controlled property — `lr-tab-group` already owns it, and a
  stale public property re-bound on an unrelated re-render would fight the user's own click.
- Tab labels reuse each composed child's own `localize()` key (`neighborListLabel`,
  `chunkInspectorLabel`, `provenancePanelLabel`), so a locale only translates each string once.

---

## `lr-grounding-summary`

Claim-level grounding scorecard for one generated answer: supported/unsupported claim counts,
citation coverage, optional confidence, warnings, and evidence citations linking back to their exact
spans. Consumes `GroundingAssessment` from `@aceshooting/lyra-ui/ai` directly. Pure projection +
event conduit — never fetches or computes an assessment. Composes `lr-stat` for every numeric display
and `lr-citation-badge` for each evidence entry.

**Properties:**

- `assessment: GroundingAssessment | null = null` (attribute: false) — **`GroundingAssessment`,
  imported from `@aceshooting/lyra-ui/ai`**: `{ supportedClaims: number;
unsupportedClaims: number; coverage: number; confidence?: number; warnings?: string[];
claims?: GroundedClaim[] }`, where `coverage` and `confidence` are 0–1 fractions (a non-finite
  `confidence` omits its stat). `null` renders
  the empty state
- `citations: Citation[] = []` (attribute: false) — **`Citation` from `@aceshooting/lyra-ui/ai`**:
  `{ id: string; chunkId?: string; sourceId?: string; span?: { start: number; end: number };
label?: string; quote?: string }` (`quote` is forwarded to the composed claim evidence). Independent of `assessment`; empty omits the whole evidence section. Each entry
  renders as an `lr-citation-badge` whose `index` is its 1-based position and whose `source-id` is
  `citation.sourceId ?? ''`; the visible label and span are not repeated in the badge's preview. A
  `span` that is `null` or not a `{ start, end }` pair of finite numbers is treated as absent — the
  citation stays in the list
  Evidence badges share one Tab stop; ArrowUp/ArrowDown/Home/End move among them. A focused badge
  still activates and opens its preview with its existing keys. Assign a new array to update; mutating an array and assigning it again does not.
- `thresholds: LyraScoreThresholds = { high: 0.8, medium: 0.5 }` (attribute: false) —
  readonly `LyraScoreThresholds { high: number; medium: number }`, with both
  0–1 fractions,
  applied to both `coverage` and `confidence`: `>= high` → `success` tone, `>= medium` → `warning`,
  below → `danger`
- `label?: string` — fallback name for the stable group, using localized
  `groundingSummaryLabel` when omitted. A non-empty host `aria-label` makes the host the sole overall
  owner (the group omits its duplicate role/name); an explicitly empty host label stays empty
- `withoutClaims: boolean = false` (attribute `without-claims`, reflected) — omits the
  `assessment.claims` detail that otherwise renders through `lr-claim-evidence`, keeping the
  aggregate scorecard only.
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — shared semantic heading
  level used by both warnings and evidence sections; `'none'` keeps the visual text without
  exposing a heading role, and invalid untyped values fall back to level 3

Direct citations and `assessment.claims` are keyed independently by nonblank `id` before counts,
rendering, or events. Usable display fields are captured once while emitted selected claim/citation
objects retain their original identity. Malformed rows and later duplicate ids are omitted; the
first valid occurrence wins.

At most 500 citations render as `evidence-item` rows; a `citations` array past that length still
reports its true count in `evidence-count` but renders a localized `limit` notice after the list
rather than mounting an unbounded number of rows. The full citation set is still forwarded to the
composed `lr-claim-evidence` for claim-to-citation lookup, which applies its own render cap.
Warnings follow the same 500-item budget: `warnings-count` reports every warning and a localized
`warnings-limit` note (`groundingSummaryWarningsLimit`) follows a capped `warnings-list`.

`thresholds` is read only through own data properties: an accessor-backed, throwing or revoked-proxy
object falls back to the default tiers instead of failing the render. Composed `lr-stat`,
`lr-citation-badge`, `lr-claim-evidence` and `lr-empty` children receive this component's
`.strings` overrides. When an update removes the focused evidence badge or claims detail (removed
citations, `without-claims`, a cleared `assessment`), focus moves to the same or nearest remaining
badge, else to the programmatically focusable `base`; focus that already moved elsewhere stays put.

**Events:** `lr-citation-select` (`detail: CitationSelectEventDetail` from
`@aceshooting/lyra-ui/ai` = `{ citation: Citation }`) — emitted when an evidence badge is activated
— and `lr-citation-open` (same detail) when its full-preview affordance is triggered (double-click,
or Space), including from a nested claim's badge. The inner `lr-citation-badge`'s generic
`lr-citation-activate`/`lr-citation-open` are stopped at this composition boundary; these richer
events exist because a bare `sourceId`/`index` pair cannot identify the exact evidence span. The
summary emits `lr-claim-select` (`detail: { claim }`) when a claim is activated.

**Slots:** none.

**CSS parts:** `base` (the `role="group"` root unless a non-empty host label owns the component),
`stats` (the claim-count/coverage/confidence `lr-stat`
row), `warnings` (omitted when there are none), `warnings-heading`, `warnings-count`,
`warnings-list` (a `<ul>`), `warning` (one `<li>`), `evidence` (omitted when `citations` is empty),
`evidence-heading` (a real `h1`–`h6`, or a `<span>` under `heading-level="none"`), `evidence-count`, `evidence-list` (a `<ul role="list">` so
its semantics survive list-style resets),
`evidence-item` (one `<li>` containing a badge + always-visible label/span text),
`evidence-label` (omitted when `Citation.label` is unset), `evidence-span` (the formatted
`Citation.span` range, omitted when unset), `limit` (localized notice shown when `citations` exceeds
the 500-citation render ceiling), `warnings-limit` (localized notice shown when warnings exceed the
500-item render ceiling), `claims` (the claim/evidence region), `empty`
(shown when `assessment` is `null`).

**Themeable custom properties:** shared tokens only.

**Optional peer deps:** none.

---

## `lr-ingestion-queue`

Controlled list of documents moving through an ingestion pipeline: stage badge, progress, chunk/
embedding counts, retry attempts, errors, and retry/cancel requests. Never ingests anything itself.

The default entry registers the internal `lr-virtual-list` and the source pager the first time the
queue virtualizes or pages a `dataSource`.

Nonstring failure details use the localized failed-stage label for row text and fresh failure
announcements. Omitted details stay omitted. Formatting uses the effective locale, and historical
failures remain silent on mount.

Assignment retains the first 10,000 queue items in a bounded readonly outer snapshot. Admitted
record identities feed a descriptor-safe copy of the closed row/document display fields rather
than a deep copy of arbitrary provider data, so nested input does not consume the shared
50,000-value deep-copy budget. Replace the collection to publish record changes. Normalized rows
are reused until the admitted items or the resolved localized failure label changes; replacing the
queue normalizes the new rows once and compares failures with the previous normalized rows.

A localized `[part="limit"]` note reports retained and assigned-source counts when the input
ceiling is exceeded on the legacy items route. Counts use the effective locale. Initial truncation is silent; a later
transition into input truncation is announced through the shared polite sink, separately from
failure announcements.

**Properties:**

- `items: IngestionQueueItem[] = []` (attribute: false) — `IngestionQueueItem { id: string;
document: DocumentRef; stage: IngestionStage; progress?: number; chunkCount?: number;
embeddedChunkCount?: number; attempts?: number; error?: string }` (exported here). `document` is
  **`DocumentRef` from `@aceshooting/lyra-ui/ai`** (`{ id, name, mimeType?, uri?, version? }`), not a
  divergent name/mimeType pair, so a caller can reuse the same list a `DocumentRef`-typed
  knowledge-base view already holds. `IngestionStage = 'queued' | 'uploading' | 'extracting' |
'chunking' | 'embedding' | 'indexing' | 'done' | 'failed' | 'cancelled' | 'custom'` — the first six are
  in-flight (in pipeline order), `'done'`, `'failed'` and `'cancelled'` are terminal, and `'custom'`
  opts into host presentation without implying a lifecycle state. `progress` is 0–100 _within the current
  stage_ (omitted/non-finite renders an indeterminate indicator, and it is meaningful during an
  active non-`'queued'` stage or when a valid custom stage opts into progress).
  `embeddedChunkCount` renders only alongside a defined `chunkCount`.
  `error` renders only while `stage === 'failed'`. A missing or unrecognized runtime stage renders
  as a localized neutral `unknown` state with no progress, retry, or cancel affordance, allowing a
  newer backend stage to fail safely. A blank `document.name` shows the localized "untitled source"
  in the row and its retry/cancel names. Controlled — pass a new array to update; mutating an array and assigning it again does not.
- `label?: string` — fallback name for the stable region; omission uses localized
  `ingestionQueueLabel`. A non-empty host `aria-label` makes the host the sole overall owner (the
  region omits its duplicate role/name); an explicitly empty host label stays empty
- `virtualizeAt: number = 100` (attribute `virtualize-at`) — item count above which the list renders
  through an internal `lr-virtual-list`. Exclusive, like every other `virtualize-at` in this family:
  exactly this many items still render as a plain list. Before 9.0.0 this was spelled
  `virtualizeThreshold`/`virtualize-threshold` _and_ compared inclusively (`>=`), so a migration
  that only renames the attribute shifts the switchover point by one item
- `announce: boolean = false` (reflected) — legacy items route opt-in: announce the failures the queue **already
  carries** the first time it mounts, instead of staying silent until a row fails later. The
  mount-time pass reuses the one announcement path a later failure takes — the same shared
  assertive light-DOM region, the same locale-aware conjunction list of the caller-supplied
  `item.error` strings, and the same `[part="failure-live"]` mirror — so an opted-in mount reads
  exactly what a live failure would. Set it where the queue is created in response to something
  the user just did: a retried ingestion run that mounts a fresh queue already holding
  `stage="failed"` rows would otherwise never speak them. Leave it unset for a queue that is part
  of the page a user is arriving on — those rows render in document order and repeating them is
  noise. Read once per element lifetime: a later reconnection or adoption stages the same rows
  again rather than replaying the announcement, and failures added or changed after mount announce
  either way. A queue carrying no `stage="failed"` row with an `error` announces nothing. Remove
  any host `role="status"`/`role="alert"` hand-added once it is set —
  otherwise the initial failures are announced twice, through the native role and again through
  the shared sink
- `withoutAnnouncements: boolean = false` (reflected, attribute `without-announcements`) —
  suppresses the assertive failure announcements (later failures and the mount-time failures
  `announce` would speak), for an application that reports failures itself. The rows, their
  visible error text and the `[part="failure-live"]` mirror are unchanged, and the polite
  source-status and input-limit announcements still speak

Queue item ids must be nonblank and unique. Malformed rows and later duplicates are omitted
first-wins before empty state, counts, virtualization, failure announcements, rendering, or actions.

**Custom stages and row actions:** the item additionally accepts
`customStage?: IngestionQueueStagePresentation` and `actions?: readonly IngestionQueueAction[]`.
These types and `IngestionItemActionEventDetail` are exported from
`@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.

`customStage` is read only for `stage: 'custom'`. It contains nonblank caller-owned `id: string`
and `label: string`, optional `variant?: LyraVariant` (default/fallback `'neutral'`), and
`showProgress?: boolean` (default `false`). The label is escaped caller-localized text.
`showProgress: true` uses the existing 0–100 `item.progress` indicator, indeterminate when omitted
or nonfinite. Invalid custom metadata renders the existing inert localized **Unknown stage**
with no progress or actions. Standard stages ignore `customStage` entirely. A valid custom stage
does not imply failure, completion, cancellation, transport work or automatic announcements.
Include `'custom'` when exhaustively switching on `IngestionStage`.

Omit `actions` to retain the existing stage-derived Retry/Cancel buttons; set `[]` to hide them.
An explicit list **replaces**, rather than extends, those defaults in list order:

- `{ readonly type: 'retry' | 'cancel'; readonly disabled?: boolean }` keeps the built-in localized
  label/icon and event. Retry still requires `'failed'`; Cancel still requires a known queued or
  active stage. The descriptor cannot grant lifecycle eligibility.
- `{ readonly type: 'custom'; readonly id: string; readonly label: string; readonly disabled?: boolean }`
  renders a native button with caller-localized text and a localized document-context accessible
  name. It emits only `lr-item-action`; a custom ID named `retry` does not emit `lr-retry`.

`disabled: true` gates the native button and activation. Unknown/unconfigured stages stay
actionless. Invalid explicit lists fail closed to no actions rather than restoring defaults;
invalid entries are omitted while later valid entries inside the inspected prefix survive. A
wrong-typed `disabled` value omits that descriptor instead of enabling it.
Projection reads own data fields, copies/freezes the admitted presentation and actions, and
inspects only the first 32 action positions. Built-ins deduplicate by type, custom actions by
custom ID, with the first valid identity retained. Custom stage/action text shares a 65,536
UTF-16-unit optional-presentation allowance; source rows share their existing total row-text
allowance with these fields. Action-prefix truncation displays localized `item-action-limit`
with retained/assigned counts and a development diagnostic.

Hosts own authorization, confirmation, execution and publishing new availability through a new
`items` array or source revision/result. Activation rechecks the current row occurrence, action,
stage, disabled state, source and connection; stale same-ID replacements cannot emit an old
action. Removing a focused action repairs focus to a surviving same-row action, a nearby row
action or the list, while preserving a newer outside focus move. No new slot, callback,
async-action protocol or menu/roving-key contract is introduced.

```ts
import '@aceshooting/lyra-ui/components/lr-ingestion-queue.js';
import type { IngestionQueueItem } from '@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js';

const item: IngestionQueueItem = {
  id: 'document-1', document: { id: 'document-1', name: 'Notes.txt' }, stage: 'custom',
  customStage: { id: 'paused', label: 'Paused' },
  actions: [{ type: 'custom', id: 'resume', label: 'Resume' }],
};
const queue = document.querySelector('lr-ingestion-queue')!;
queue.items = [item];
queue.addEventListener('lr-item-action', ({ detail }) => {
  // The host authorizes/executes this intent and publishes the resulting items.
  console.log(detail.itemId, detail.actionId);
});
```

**Provider pages:**

- `dataSource: IngestionQueueSource | undefined` (attribute: false) —
  `IngestionQueueSource = LyraPageSource<IngestionQueueItem, IngestionQueueSourceQuery>`, exported
  by `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `LyraPageSource` is exported by `@aceshooting/lyra-ui/data-sources.js`. The query is one frozen
  empty object (`readonly [key: string]: never`); the provider owns queue order and exact total.
  A present source takes precedence over `items`, including invalid sources, which fail visibly.
  Setting `undefined` restores the existing items route and virtualization defaults.
- `sourcePage: number = 0` (attribute `source-page`) — zero-based provider page, normalized to a
  finite nonnegative safe offset for the effective page size.
- `sourcePageSize: number = 100` (attribute `source-page-size`) — normalized to 1–500; an effective
  size change resets page zero. Pages above `virtualizeAt` use the existing virtual list.
- `readonly sourceTotal: number | null` — null without a source, while pending or after failure;
  otherwise the exact global queue total, including settled zero. The compact child pager uses
  one-based pages and unknown total `-1`, disables navigation pending/error, and contains its
  events. A valid stale page corrects once and synchronizes `sourcePage`.

Only the current bounded page is retained; source mode never normalizes the legacy inventory.
Closed row/document display fields are frozen copies with at most 65,536 aggregate UTF-16 text
units per row. Required malformed records reject the whole page, rather than silently dropping
rows; source getters are not invoked and arbitrary nested fields are not traversed. Existing stage,
fallback text and action semantics apply. Historical failures stay quiet on page changes, refresh
and reconnect even with `announce`; loading/errors use localized source status announcements.

Same-source assignment or keyless `requestUpdate()` refreshes source/revision. Named paints and
string overrides reuse the current page; reconnect replays the current bounded request. A detached
queue defers source and page changes to its next connection, so a same-task DOM move loads the
latest page; a real disconnect or adoption releases the provider binding and its rows. Changes to
source, revision, refresh intent or connection revoke obsolete work, and a change made while the
queue is rebinding (for example from a provider abort listener) is applied rather than dropped. Requests receive an abort
signal and stale results cannot publish; the provider owns callback execution cost and cooperation
with cancellation. Rapid changes retain bounded active work and latest intent, without page history
or a complete queue cache.

Only current settled source rows can emit the existing retry/cancel details below. Pending,
replaced, removed or disconnected source controls cannot act on stale rows. Provider-load failure
shows `source-status` with a `source-retry` button: it reloads only the current failed page, emits
no row `lr-retry`, and obsolete load-retry controls are inert. `source-pagination` styles navigation.
Custom actions use the same `lr-item-action` contract in both routes. Provider mode adds no
separate event, table or CSV export.

**Events:**

- `lr-retry` (`detail: IngestionRetryEventDetail` = `RetryEventDetail & { itemId: string }` =
  `{ attempt: number; messageId?: string; itemId: string }`) — `attempt` is the attempt about to be
  made: the displayed nonnegative finite-integer `item.attempts` value plus one (invalid, negative,
  or fractional inputs are normalized first). Only offered on `'failed'` rows.
- `lr-cancel` (`detail: IngestionCancelEventDetail` = `CancelEventDetail & { itemId: string }` =
  `{ reason?: string; itemId: string }`) — this component never supplies `reason` itself. Only
  offered on non-terminal rows (`'queued'` plus the five active stages).
- `lr-item-action` (`detail: IngestionItemActionEventDetail` = readonly
  `{ itemId: string; actionId: string }`) — an enabled current custom action was activated.
  Bubbling, composed and non-cancelable, with frozen detail; this is controlled host intent and
  performs no default domain operation.

Both `RetryEventDetail` and `CancelEventDetail` come from `@aceshooting/lyra-ui/ai`.

**Slots:** none.

**CSS parts:** `base`, `list`, `item`, `item-header`, `item-name`, `item-meta`, `item-stage` (the
per-item stage label), `item-progress`,
`item-chunk-count`, `item-embedding-status` (the "N of M chunks embedded" text, only once both
`chunkCount` and `embeddedChunkCount` are set), `item-attempts` (only once `attempts > 0`),
`item-error` (only for `stage="failed"` with `error` set), `failure-live` (the visually hidden,
`aria-hidden` mirror of the last announced batch of fresh failures), `item-actions`,
`retry-button`, `cancel-button`, `item-action-button` (a custom native action), `item-action-limit`
(the action-prefix truncation note), `empty`, `limit` (the input-retention notice),
`source-status`, `source-retry`, `source-pagination`.

`failure-live` is a styling and inspection surface and carries no live-region role of its own. The
announcement itself goes to the library's shared **light-DOM** assertive region, appended to the
consumer's `<body>` and marked `data-lr-live-region="assertive"`, because a live region inside a
shadow root is not reliably announced (JAWS with Firefox ignores one outright). What is announced
is unchanged: only failures added or transitioned _after_ mount, so historical failed rows stay
visible without being re-announced. Read that document-level region rather than
`::part(failure-live)`.

In virtualized mode (above `virtualizeAt`) the rows live in the internal
`lr-virtual-list`'s shadow root, and `item`, `item-header`, `item-name`, `item-progress`,
`item-meta`, `item-stage`, `item-chunk-count`, `item-embedding-status`, `item-attempts`, `item-error`,
`item-actions`, `retry-button`, `cancel-button`, `item-action-button` and `item-action-limit` are
forwarded out through `exportparts`, so every
documented row part remains reachable as `lr-ingestion-queue::part(...)` above and below the
virtualization threshold.

**Themeable custom properties:** `--lr-ingestion-queue-max-height` (default `none`) — non-virtualized
mode only: caps how tall the list grows before it scrolls internally. No effect once virtualized —
retheme the internal list via `lr-virtual-list { --lr-virtual-list-height: … }` instead.

**Optional peer deps:** none.

**Pointer-state tokens:** `--lr-ingestion-queue-action-hover-color` (default `var(--lr-color-brand)`), `--lr-ingestion-queue-action-active-bg`, `--lr-ingestion-queue-cancel-hover-color` (default `var(--lr-color-danger)`), `--lr-ingestion-queue-cancel-active-bg`.

---

## `lr-knowledge-base`

Its icon actions honor the shared `--lr-icon-button-*` action hooks listed in the component reference.

Controlled source list for a retrieval knowledge base: sync status, indexing health, permissions, and
per-row create/sync/pause/delete requests. Composes `lr-table`, `lr-badge`, `lr-stat`, and a per-row
`lr-dropdown` containing `lr-menu`. Never syncs or indexes anything itself.

**Full-source inventory:** `dataSource: KnowledgeBaseSource | undefined`
(attribute: false) takes precedence over `sources`. Only `undefined` restores the current legacy
array; invalid defined providers, including untyped null, fail visibly. The provider stays
caller-owned by identity, with an immutable revision and records for that revision.
`sourcePage: number = 0` (`source-page`) is zero-based; `sourcePageSize: number = 100`
(`source-page-size`) normalizes to 1–500. Readonly `sourceTotal: number | null` is the accepted
global total, or null outside source mode and while the current provider page is pending or failed.
Page indices truncate/clamp to a safe nonnegative offset; nonfinite page/size inputs use 0/100.
Page-size and accepted sort changes reset page zero. An out-of-range page receives at most one
corrective last-page request; controlled page writes and correction emit no user page event.
The table's compact server pagination navigates global pages; its internal one-based page-change
event is consumed to update `sourcePage`. Legacy `sources` longer than one 100-row page get the
table's client pagination, and switching between the two routes shows the incoming route's own
page. The per-row `lr-dropdown` lifecycle events (`lr-show`, `lr-after-show`, `lr-hide`,
`lr-after-hide`) stay inside the component; a menu whose row is no longer current does not open.

```ts
import "@aceshooting/lyra-ui/components/lr-knowledge-base.js";
import type { KnowledgeBaseSource, KnowledgeBaseSourceQuery, KnowledgeBaseSourceSummary,
  KnowledgeSource } from
  "@aceshooting/lyra-ui/components/retrieval/knowledge-base/knowledge-base.class.js";
import type { LyraPageSource, LyraPageResult, LyraSourceRecord } from
  "@aceshooting/lyra-ui/data-sources.js";

declare const provider: KnowledgeBaseSource;
const inventory = document.querySelector('lr-knowledge-base')!;
inventory.dataSource = provider;
```

**Exported source declarations:**

`KnowledgeBaseSource = LyraPageSource<KnowledgeSource, KnowledgeBaseSourceQuery, KnowledgeBaseSourceSummary>`.

`KnowledgeBaseSourceQuery {
  readonly sortKey: string | null;
  readonly sortDir: 'asc' | 'desc';
}`

`KnowledgeBaseSourceSummary {
  readonly total: number;
  readonly synced: number;
  readonly syncing: number;
  readonly attention: number;
}`

`query({ revision, locale, signal, page, pageSize, query })` returns a promise for
`{ rows, total, summary }`; each row is `{ key, order, value: KnowledgeSource }`.
The revision is a nonempty string or finite number. Counts/orders are safe nonnegative integers,
`key === value.id` is nonblank, and keys/orders are unique within a page. Rows must exactly fill
the requested in-bounds page, including its short final page; rejected or duplicate records fail
the response rather than being omitted. `order` is stable canonical source order, independent
of query sorting. The shared page-source contract also requires `lookup(keys, context)` and
`locate(key, query, context)`; this component uses only `query` and exposes no selection/lookup UI.
Query ordering describes the complete inventory; the component does not sort or filter an
accepted page locally.

The required summary describes the complete inventory on every page, even with `withoutSummary`.
`summary.total` must equal the response `total`; every count is at most total, and
`synced + syncing <= total`. Attention counts each source with sync status `'error'` or indexing
health `'degraded'`/`'failed'`, and may overlap synced or syncing. For example, total 10, synced 8,
syncing 2 and attention 4 is valid. Loaded-page category counts cannot exceed the corresponding
global counts. Empty total requires all counts zero. Missing, malformed or inconsistent summaries
fail visibly; page rows never supply a substitute global summary. These checks detect local
contradictions but cannot verify unseen provider records.

Only the current page, at most 500 projected rows, is retained; historic pages and the complete
inventory are not cached. There is one physical page request plus the latest queued intent;
an aborted provider call keeps its permit until it settles, including when it ignores abort.
Providers should settle promptly after cancellation. The fixed display fields are `id`, `name`,
`type`, `syncStatus`, `indexingHealth`, `permission`, `documentCount`, `lastSyncedAt` and
`errorMessage`, read as own data properties without enumerating extra fields. Accessor-backed,
oversized or invalid required fields fail the page. Their text shares a 65,536 UTF-16-unit budget
per row; individual page metadata strings are at most 65,536 units and share a 2,000,000-unit
page metadata budget. Source enums must match the declared unions and optional `documentCount`
must be a safe nonnegative integer. Blank string names retain the untitled-source presentation;
invalid string dates retain “never synced”, while valid Date values are copied into owned dates.

The source-only sortable headers are `name`, `sync`, `health` and `permission`; `actions` stays
unsortable. Query sort state starts at `{ sortKey: null, sortDir: 'asc' }`, and again for each
newly assigned provider. The table's original
cancelable `lr-sort-request { phase: 'request', sortKey, sortDir }` and accepted
`lr-sort { phase: 'commit', sortKey, sortDir }` bubble once with their frozen readonly detail.
A veto prevents a query change. Only a current accepted commit updates the global server order
and resets page zero; synchronous source/page replacement prevents an obsolete commit from
changing the replacement view. These headers remain unsortable in the legacy route.

Pending and failed pages clear accepted rows/counts and show localized `source-status`, including
with `withoutSummary`; they do not paint invented zeros, stale stats or successful-empty copy.
A successful empty result keeps the toolbar and existing empty state. Current page failures use
the nested table's error/retry surface; `error`, `errorHeading`, `errorDescription` and the `error`
slot keep their existing precedence. The canonical cancelable `lr-retry-request` is proposed once;
a veto prevents both refresh and error clearing. An accepted current provider-failure retry clears
the host error and retries that page; an external-error-only retry just clears the host error.
Retained old retry controls cannot refresh a replacement source. Initial failure is quiet;
later page failures have one localized light-DOM announcement owned by the table.

Open row menus belong to the particular admitted row and current page. Page/sort/revision/source
replacement, refresh, disconnect and adoption close/release them; retained callbacks cannot act
on a replacement record that happens to reuse the same ID. Existing sync/pause/delete requests
retain original source IDs and remain host-owned actions. Create remains independent of a loaded
row and available unless `withoutCreate` is set. Reassign even the same provider,
or call a keyless `requestUpdate()`, after revision/state changes. Ordinary named presentation
updates reuse admitted data unless revision or effective locale has changed. Reconnect requests
the current source anew; obsolete replies and controls cannot publish rows or actions.

The following array normalization and unknown-enum fallback rules apply with `dataSource` unset;
row presentation, action enablement and host error contracts apply to both routes.

**Properties:**

- `sources: readonly KnowledgeSource[] = []` (attribute: false) — `KnowledgeSource { id: string; name: string;
type?: string; syncStatus: KnowledgeSourceSyncStatus; indexingHealth?: KnowledgeSourceIndexingHealth;
permission?: KnowledgeSourcePermission; documentCount?: number; lastSyncedAt?: Date | string;
errorMessage?: string }` (all four types exported here), where
  `KnowledgeSourceSyncStatus = 'idle' | 'syncing' | 'paused' | 'synced' | 'error'`,
  `KnowledgeSourceIndexingHealth = 'healthy' | 'degraded' | 'failed' | 'unknown'` (absent is treated
  as `'unknown'`), and `KnowledgeSourcePermission = 'owner' | 'editor' | 'viewer' | 'restricted'`.
  `type` is a free-form connector kind (`'drive'`, `'notion'`, `'upload'`, `'url'`, …) rendered
  as-is. `lastSyncedAt` follows this library's `Date | string` timestamp convention (a `Date` or an
  ISO-8601 string); absent, unparseable or any other value (`null`, a number, a boolean)
  renders "never synced". With `dataSource` unset, a
  `syncStatus`, `indexingHealth` or
  `permission` outside these unions renders a neutral localized "Unknown" badge, offers no "Sync now",
  and is left out of the synced/syncing/needs-attention counts. `errorMessage` shows only while
  `syncStatus === 'error'`. `id`/`name` follow `DocumentRef`'s spirit, but a source is a _connector
  feeding_ documents, not a document, so the rest of the fields are its own
- `label?: string` — heading text and the table's accessible name; omission uses the localized
  knowledge-base label. An explicit empty string keeps the visible heading empty while the nested
  table still takes the localized default as its accessible name
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — semantic level of the
  heading; `'none'` keeps the visible text without heading semantics.
- `withoutSummary: boolean = false` (attribute `without-summary`, reflected) — hides the aggregate
  total/synced/syncing/needs-attention row.
- `withoutCreate: boolean = false` (attribute `without-create`, reflected) — hides the "Add source"
  affordance, e.g. for a read-only or permission-gated view.
- `error: boolean = false` (reflected) — reports a failed source-list load. Forwarded to the nested
  `lr-table`, whose own built-in failed-load state (with retry button) replaces the source rows
  while it's set; `error` beats the empty state, matching `lr-table`'s own precedence
- `errorHeading?: string` (attribute `error-heading`) — failed-load heading override, forwarded to
  the nested table. Omitted localizes the table's own `tableLoadFailed` default
- `errorDescription: string = ''` (attribute `error-description`) — failed-load supporting copy,
  forwarded to the nested table

With `dataSource` unset, source ids must be nonblank and unique. Malformed rows and later duplicates
are omitted first-wins before summary totals, empty state, table rows, or source actions. A retained source whose `name` is
missing, blank, or nonstring uses the localized “untitled source” label in both the row and its action
names. Row action triggers stay mounted; their three menu items mount only while the dropdown is
open and clear after it closes.

**Events:** `lr-source-create` (`detail: null` — nothing exists yet to reference),
`lr-source-sync` (`detail: { sourceId: string }`), `lr-source-pause` (`detail: { sourceId: string }`),
`lr-source-delete` (`detail: { sourceId: string }`, no built-in confirmation, matching
`lr-thread-list`'s `lr-thread-delete`). These were spelled `lr-kb-create`/`-sync`/`-pause`/`-delete`
before 9.0.0 — the library's only abbreviated event prefix. `<lr-knowledge-base-admin>` already
re-emitted them under the `lr-source-*` names, so a host listening on the admin shell needs no
change; a host listening directly on `<lr-knowledge-base>` renames its four listeners.
`lr-retry-request` (`detail: null`, cancelable) proposes a retry when the nested table's built-in
retry button is activated. Preventing it keeps both the parent and table in the error state.
Without a veto, the default action clears `error` and, for a current provider failure, retries its
page. This component contains the nested table request and re-proposes its own canonical request,
so hosts receive the parent event once.
In source mode, `lr-sort-request` is the original cancelable table proposal with frozen
`TableSortRequestDetail { phase: 'request', sortKey, sortDir }`; `sortDir` is `'asc' | 'desc'`.
`lr-sort` is the accepted, noncancelable table commit with frozen
`TableSortCommitDetail { phase: 'commit', sortKey, sortDir }`. Preventing the request suppresses
the commit and leaves the current source sort unchanged. With no source provider, the table's
page and sort events stay inside `lr-knowledge-base`.

**Slots:** `error` — replaces the nested table's built-in failed-load state, including its retry
button, while the host error or a current provider failure is shown.

**CSS parts:** `base`, `toolbar` (heading + "Add source" row), `heading` (the heading text),
`create-button` (omitted while `without-create` is set), `summary` (omitted while `without-summary`
is set or the accepted current collection is empty; provider pending/failure uses `source-status`),
`summary-stat`, `source-status` (localized provider loading/failed-summary status), `table`, `name-cell`, `source-name`, `source-type` (omitted when `type` is
unset), `sync-cell`, `sync-badge`, `sync-timestamp`, `sync-error`, `health-cell`, `health-badge`,
`document-count` (omitted when unset), `permission-badge` (omitted when `permission` is unset),
`actions-menu`, `actions-trigger` (the kebab `<button>`), `error-row`, `error-cell`, `error` (the
nested table's built-in `lr-empty` host), `error-base`, `error-icon`, `error-heading`,
`error-description`, `error-actions`, `retry-button`.

The row and error-state parts — `name-cell`, `source-name`, `source-type`, `sync-cell`, `sync-badge`,
`sync-timestamp`, `sync-error`, `health-cell`, `health-badge`, `document-count`,
`permission-badge`, `actions-menu`, `actions-trigger`, `error-row`, `error-cell`, `error`,
`error-base`, `error-icon`, `error-heading`, `error-description`, `error-actions`, and
`retry-button` — are forwarded from the composed table through `[part="table"]`/`exportparts`, so
they are styleable as `lr-knowledge-base::part(actions-trigger)`. `actions-trigger` is the forwarded
kebab button: it inherits the row font, has the shared `--lr-icon-button-size` minimum hit area
(40px by default), and keeps independent hover, pressed, and focus treatment.

**Themeable custom properties:** the row action trigger accepts
`--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`, and
`--lr-icon-button-radius` for its resting, hover, and pressed paint; other styling uses shared
tokens.

**Optional peer deps:** none.

**Known gotchas:**

- `permission` is rendered informationally only — the per-row action menu is never gated by it.
  Authorization enforcement is the host's concern.
- "Sync now" is disabled while `syncStatus === 'syncing'` or unrecognized (not on `'error'` rows, so
  re-running a failed sync is one click); "Pause sync" is enabled only while `'syncing'`.
- The inner `lr-table`'s own `lr-row-activate` is deliberately stopped from propagating — this component
  exposes no row-click/selection semantics, only the per-row action menu.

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

Removing `query` retains `null` property readback while clearing the search input, results
and search dimming; an explicitly empty value remains empty and later queries work normally.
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

`sourcePage: number = 0` (`source-page`) is the child's zero-based global record page;
`sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500, and size changes reset page
zero. Readonly `sourceTotal: number | null` is the exact active filtered node/edge record total,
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
  `edges` in the legacy route; source mode leaves unknown degree omitted.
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
  the pointer-hovered node (falling back to selection while nothing is hovered); `'none'` forwards
  empty arrays regardless of search/selection state, for a host driving dimming its own way
- `label?: string` — fallback name for the root group; omission uses localized
  `graphExplorerLabel`. A non-empty host `aria-label` makes the host the sole overall owner; an
  explicitly empty host label stays empty on the group

**Methods:** `fit(options?: { padding?: number })` frames every currently visible node in the composed
graph (forwards to `lr-graph.fit()`); `resetView()` is `fit()` with the default padding, for a
reset-view action; `focusNode(id, options?: { zoom? }): Promise<boolean>` centers a visible node
without selecting it or opening the details popover (resolves `false` for an unknown or
filtered-out id). None change `selectedNodeId` or filters. In source mode,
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
  `preventDefault()` to veto the legend change, or assign a new `hiddenTypes` array to resolve it.
  Any assignment counts, including writing back the current array itself.
- `lr-hidden-types-change` (`detail: { hiddenTypes: string[] }`) — a node type's visibility changed
  via the composed legend. Follows the same self-toggle-then-emit contract as `lr-pin-change`/
  `lr-search-change`, so reassigning back is optional.
- `lr-camera-change` (`detail: { camera: LyraGraphCamera }`) — bubbles unchanged from the graph;
  spatial detail popovers follow the newly projected node position.
- `lr-graph-view-change` (`detail: { view: LyraGraphView }`) — bubbles from the graph toolbar after the
  explorer updates its own view. Direct view and camera property assignments are silent.
- `lr-search-change` (`detail: { query: string; matchCount: number; matchCountExact: boolean; activeIndex: number }`) —
  the user typed in the toolbar's search box. `query` is the canonical `LyraSearchChangeDetail`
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
  `lr-relation-activate` (`detail: { relation, sourceNodeId?, targetNodeId?, occurrenceIndex }`, from `lr-path-strip`).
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
while `path` is non-empty), `detail-popover`, `detail-card`.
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
its pressed state mixes from the same value. Retheme the composed graph through `lr-graph`'s own custom properties — `--lr-graph-node-fill`,
`--lr-graph-edge-color`, `--lr-graph-cat-1` through `-8`, `--lr-graph-edge-label-halo`,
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

## `lr-memory-panel`

Agent working-memory surface: short-term context and long-term memories, each with confidence and
optional grounding provenance, and add/remove/forget actions gated behind an explicit confirmation.
Composes `lr-provenance-panel` (per-item provenance, behind a disclosure toggle) and `lr-confirm-bar`
(every confirmation). The default entry registers each on first use: the provenance panel when a
disclosure first opens, the confirmation bar when a confirmation first starts. For server-rendered
markup of those states, import their entries before rendering.

**Properties:**

- `shortTerm: LyraMemoryItem[] = []` / `longTerm: LyraMemoryItem[] = []` (both attribute: false) —
  `LyraMemoryItem { id: string; text: string; confidence?: number; provenance?: LyraProvenance }`
  (exported here). `text` renders as plain text. `confidence` is 0–1; omit it and the confidence
  indicator is omitted entirely rather than showing 0%/unknown. `provenance` reuses
  `lr-provenance-panel`'s own `LyraProvenance` shape verbatim (`{ entities?; relationships?;
communities?; chunks? }`); omit it and the disclosure toggle is omitted entirely. Both arrays are
  controlled and never mutated here — approving an action only fires the matching event. Assign a new array to update; mutating an array and assigning it again does not.
- `types: LyraNodeTypeStyle[] = []` (attribute: false) — readonly `{ id: string; label: string; color?: string;
shape?: 'circle' | 'square' | 'diamond' }`, forwarded verbatim to every expanded item's
  `lr-provenance-panel`
- `thresholds: { high: number; medium: number } = { high: 0.75, medium: 0.5 }` (attribute: false) —
  confidence-tier boundaries (reusing `lr-citation-badge`'s high/medium/low confidence vocabulary and
  success/warning/danger tones), also forwarded as the provenance relevance tiers
- `headingLevel: LyraHeadingLevel = '3'` (attribute `heading-level`) — semantic level of the
  section headings; `'none'` keeps the visible text without heading semantics.
- `label?: string` — fallback name for the stable overall group; omission uses the localized memory
  panel label. A non-empty host `aria-label` makes the host the sole overall owner; an explicitly
  empty host label stays empty
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens each `item`'s padding; `m` and larger keep the full padding. A removed or unrecognized value falls back to `m`.
- `frame: LyraFrame = 'card'` (reflected) — container treatment. `'card'` keeps each memory item's bordered, filled box; `'plain'` removes the border, background and corner radius from every `item`, for use inside an already-bordered container. A removed or unrecognized value falls back to `card`.

Each memory list is canonicalized independently by nonblank `id`. Malformed rows and later
duplicates are omitted first-wins before empty state, focus/disclosure state, confirmations, counts,
rendering, or actions. Rows whose `text` is missing, nonstring, blank, or whitespace-only are also
omitted without hiding later valid memories.

At most 500 items per section render as `item` rows; a section's list past that length renders a
localized `limit` notice after that section's list rather than mounting an unbounded number of rows.
Short-term Add and Remove actions share one Tab stop. Inline arrows switch between the two actions,
and Up/Down and Home/End move between rows within the current column. Long-term Remove actions share
one Tab stop and use the same row keys. Expand buttons remain reachable by Tab.
A sole promotion button uses the visible `memoryPanelAdd` label as its accessible name. When
several promotion buttons are present, each name starts with that label and includes the item's
text. Repeated or visually blank text adds a row number using `memoryPanelAddPosition` with
`{index}`. `memoryPanelAddWithContext` with `{label}` continues to supply the accessible
description. Scope exact-name queries to the memory row or match the full action-plus-item name.

**Events:**

- `lr-add` (`detail: LyraMemoryAddDetail` = `{ memory: LyraMemoryItem }`) — a pending "promote to
  long-term" was approved; the short-term item as-is. Only offered on short-term items.
- `lr-remove` (`detail: LyraMemoryRemoveDetail` = `{ memoryId: string; scope: 'short-term' | 'long-term' }`)
  — a pending per-item removal was approved. Offered on every item.
- `lr-forget` (`detail: null`) — the pending "forget all long-term memories" bulk action was
  approved. Only rendered while `longTerm` is non-empty.
- `lr-retrieval-disclosure-change` bubbles from the memory panel with readonly `kind`, `expanded`,
  `memoryId` and `scope`. A nested provenance disclosure includes `section`, plus `chunkId` when
  `kind` is `'chunk'`. The panel no longer dispatches `lr-toggle`; a
  former listener narrows on `detail.kind` and reads `memoryId` and `scope` for the owning row.
- The expanded item's other `lr-provenance-panel` events cross the panel and are part of its
  typed event map: `lr-entity-select`,
  `lr-entity-open`, `lr-drill` and `lr-relation-activate` (details as on
  `lr-provenance-panel`). The owning `[part="item"]` — `data-id`, `data-scope` — is on the
  event's `composedPath()`.
- `lr-chunk-open` is re-emitted by the memory panel with the owning memory added:
  `detail: { memoryId, scope, chunkId, sourceId, anchor? }` (readonly).

```ts
memoryPanel.addEventListener('lr-retrieval-disclosure-change', ({ detail }) => {
  if (detail.kind === 'chunk') console.log(detail.scope, detail.memoryId, detail.chunkId);
});
```

**Slots:** none.

**CSS parts:** `base`, `empty` (the all-empty `lr-empty`, shown when both lists are empty),
`section` (one of the two, carries `data-scope`), `section-header`, `heading` (a section's visible
heading text), `section-empty`, `list` (`role="list"`, omitted while that section is empty), `item`
(`role="listitem"`, carries `data-id`/`data-scope` and a stable `tabindex="-1"` so focus has
somewhere to land after a confirmation resolves), `item-row`, `item-text`, `confidence` (carries
`data-tone`; omitted when `confidence` is unset), `expand-toggle` / `item-body` (both omitted when
`provenance` is unset; `item-body` is `hidden` while collapsed and mounts its `lr-provenance-panel`
only while expanded), `item-actions`, `add-button`,
`remove-button`, `forget-all-button`, `forget-all-confirm` (the `lr-confirm-bar` that replaces
`forget-all-button` while the bulk confirmation is pending), `limit` (localized notice shown when a
section's items exceed the 500-item render ceiling).

**Keyboard/focus contract:** activating an action from the keyboard replaces that control with an
`lr-confirm-bar`, and focus moves into the bar (landing on Deny, the safe action) rather than
falling to `<body>` when the control unmounts. Cancelling — Escape or Deny — returns focus to the
control the confirmation replaced: the row's own action for a per-item confirmation, and
`forget-all-button` for the bulk one. This holds through a controlled `shortTerm`/`longTerm`
replacement that closes an open confirmation, unless focus has meanwhile moved to another control.
Escape only stops propagating when it actually closed a confirmation, so it never blocks an
enclosing dialog for nothing; an Escape that ends IME composition, carries Alt/Ctrl/Meta or was
already `preventDefault()`ed does not cancel, and arrow roving likewise ignores an already-handled
key. Disconnecting closes an open confirmation. `.strings` reaches the composed confirmation bars
and provenance panels.

**Themeable custom properties:** `--lr-memory-panel-confidence-success-color` (default
`var(--lr-color-success)`), `--lr-memory-panel-confidence-warning-color` (default
`var(--lr-color-warning)`), `--lr-memory-panel-confidence-danger-color` (default
`var(--lr-color-danger)`) — text color of an item's `confidence` indicator, one per confidence
tier (`high`/`medium`/`low` against `thresholds`, the same tiering `lr-chunk-inspector` uses for
its score bar). Plus shared tokens otherwise.

**Optional peer deps:** none.

**Known gotchas:**

- At most one confirmation is pending at a time — starting a new action (same item or not) silently
  cancels whichever confirmation was already open.
- `remove` (one item, either list) and `forget` (the whole long-term list) are deliberately distinct
  actions; there is no per-item forget and no bulk remove.

**Pointer-state tokens:** `--lr-memory-panel-button-hover-bg` (default `var(--lr-color-brand-quiet)`) and `--lr-memory-panel-button-active-bg` for the add, remove and forget-all buttons; `--lr-memory-panel-expand-toggle-hover-bg` (default `transparent`) and `--lr-memory-panel-expand-toggle-active-bg` for the expand toggle.

---

## `lr-retrieval-results`

Orchestration-level ranked-chunk surface: takes raw `RetrievalChunk[]` and adds identity
canonicalization, optional source grouping, multi-selection, pagination/infinite loading, and a
compact/expanded switch. Each row wraps exactly one chunk in an internal `lr-chunk-inspector` (fed
a single-element array), reusing its score bar, tier coloring, title+page rendering, and expandable
text verbatim. Large sets window through an internal `lr-virtual-list`.

The default entry registers that `lr-virtual-list` and the source pager the first time the list
virtualizes or pages a `dataSource`.

With `dataSource` unset, assignment retains the first 10,000 chunks in a bounded readonly outer snapshot. Admitted record
identities feed a descriptor-safe copy of the closed display schema, including source fields and
score breakdowns; `metadata` remains opaque and a locator receives its own bounded snapshot. This
avoids applying the shared 50,000-value deep-copy budget to arbitrary nested provider data. Replace
the collection to publish record changes. Canonical records, id/order indexes, and the sorted/grouped
projection are reused across selection and presentation changes. Replace a custom grouping callback
when its behavior changes, or issue a keyless `requestUpdate()` to refresh its projection.

A non-array `chunks`, `selectedChunkIds` or `groupOrder` reads as empty. `sort`, `grouping` and
`presentation` read as `'score'`, `'none'` and `'expanded'` when the attribute is removed or holds
an unsupported value; a removed `active-chunk-id` or `error-text` reads as `''`. Clearing or
replacing `dataSource` with an invalid provider drops the previous provider's selection resolution,
so no stale selection failure appears.

A localized `[part="limit"]` note reports retained and assigned-source counts above the input
ceiling, using the effective locale. Initial truncation is silent; a later transition into input
truncation is announced politely. Virtualization continues to window the admitted result set.

**Full-source paging:** `dataSource: RetrievalResultsSource | undefined`
(attribute: false) supplies the complete logical collection while retaining only bounded pages.
A defined source takes display precedence over `chunks`; an invalid defined source fails visibly.
Setting `undefined` restores the current legacy chunks. `sourcePage: number = 0` (`source-page`)
is zero-based; `sourcePageSize: number = 100` (`source-page-size`) normalizes to 1–500.
Readonly `sourceTotal: number | null` reports the exact current-query total after success, or
`null` before success and without a source. Query/page-size changes reset page zero. A total shrink
receives at most one corrective request for the last valid page.

```ts
import type { RetrievalResultsSource, RetrievalResultsSourceQuery } from
  "@aceshooting/lyra-ui/components/retrieval/retrieval-results/retrieval-results.class.js";
import type { LyraPageSource, LyraPageResult, LyraSourceRecord } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`RetrievalResultsSource` is `LyraPageSource<RetrievalChunk, RetrievalResultsSourceQuery>`.
The immutable provider `revision` is a nonempty string or finite number. `query({ revision,
locale, signal, page, pageSize, query })` returns `{ rows, total, groups? }`, where each row is
`{ key, order, value }`, `value` is a complete `RetrievalChunk`, and `order` is its stable canonical
source order. Counts/orders are safe nonnegative integers; page keys/orders are unique and the
returned row count must exactly fill the requested in-bounds page. `lookup(keys, context)` returns
canonical records for globally present requested IDs, omitting absent ones;
`locate(key, query, context)` returns an absolute current-query index or `null`.

The forwarded query is `{ sort, withoutDedupe, grouping, groupBy, groupLabel, groupOrder }`.
The provider applies sorting, deduplication and grouping to the complete collection before paging;
local callbacks never compute a global group from a partial page. Grouped responses require
`groups: [{ key, label, startIndex, itemCount }]` with globally positioned, nonoverlapping intervals
covering the page. At most 500 records and 500 intersecting groups are admitted. Each record's
required rendered strings share a 65,536 UTF-16-unit limit; locator paths have at most 500 segments.
Malformed or oversized pages fail without silently clipping full chunk text; an accessor-backed record
field, optional ones included, fails its page rather than reading as absent. Keys/group text are
bounded to 65,536 units each and share a 2,000,000-unit admission budget.

With `withoutDedupe: false`, page `key` must equal canonical `value.id`. With `withoutDedupe: true`,
distinct occurrence keys may show repeated canonical IDs, while selection still uses `value.id`.
Canonical `lookup` must always return `key === value.id`; page occurrence keys never become selected
IDs. Provider order is preserved in the visible page.

Selecting a row beyond the 10,000-id ceiling is refused and announced politely with the localized `retrievalResultsSelectionLimit` message; a refused toggle leaves the selection unchanged, emits nothing and returns its checkbox to unchecked. Up to 10,000 explicit `selectedChunkIds` resolve globally in sequential batches of at most 500;
blanks/duplicates normalize before lookup. Off-page IDs remain selected while unresolved, and only
a successful global absence proof removes an ID. Complete canonical records are ordered by
provider `order`, independently of page/query order. The selected-record cache and pending user
transaction survive paging, query changes and page retry. Selection failure exposes a separate
retry without emitting a partial selection. External assignment and reconnect/adoption
reconciliation are silent. A user toggle emits `lr-selection-change`
only after the current complete selection resolves.

Source selection event arrays and closed projected record fields are frozen; each record's
`metadata` remains an opaque reference to the provider-owned value. The component neither deeply
clones nor freezes that metadata graph. Legacy selection events retain their whole-detail detached,
deeply frozen snapshot and its existing bounded failure behavior, including `null` on exhaustion.
This source identity policy applies to `lr-selection-change`. `lr-chunk-open` retains its
existing detail. Source mode suppresses `lr-load-more` and ignores legacy `hasMore`.

The source remains host-owned by identity. Reassign even the same provider, or call a keyless
`requestUpdate()`, to refresh its revision/cache. Named presentation changes reuse accepted data.
Source replacement, refresh, disconnect and adoption revoke obsolete effects. Each page, selection
and locate lane allows one physically unsettled provider call and only the latest queued intent;
ignored aborts retain their permit until settlement. Only the current page/groups, explicit
selected-record cache and bounded in-progress results are retained, with no full-source corpus.
`activeChunkId` uses global `locate` once per active/query binding; subsequent manual paging wins
until that binding changes. Expansion is bounded to the current page. Source-only parts are
`source-status`, `source-retry`, `source-pagination`, `source-selection-status` and
`source-selection-retry`, alongside existing row/chunk/metadata parts.

The following array processing and sort/group fallback rules describe the legacy route;
presentation properties also apply to provider rows.

**Exported source query declaration:**

`RetrievalResultsSourceQuery {
  readonly sort: 'score' | 'none';
  readonly withoutDedupe: boolean;
  readonly grouping: RetrievalResultsGrouping;
  readonly groupBy: LyraRetrievalResults['groupBy'];
  readonly groupLabel: LyraRetrievalResults['groupLabel'];
  readonly groupOrder: LyraRetrievalResults['groupOrder'];
}`

**Properties:**

- `chunks: RetrievalChunk[] = []` (attribute: false) — **`RetrievalChunk`, imported from
  `@aceshooting/lyra-ui/ai`**: `{ id: string; text: string; score: number;
source: DocumentRef; metadata?: Record<string, unknown>; rank?: number; locator?: DocumentLocator;
queryId?: string; stage?: string; traceId?: string; scores?: RetrievalScoreBreakdown }`. The raw,
  unsorted/ungrouped result set; host-owned. Blank ids and later duplicate ids are omitted
  first-wins before sorting, grouping, selection, rendering, or events. Internally mapped to
  `lr-chunk-inspector`'s flatter `LyraChunk` via `source.id → sourceId`, `source.name → title`, and
  `locator → anchor`; a `page`-kind `locator` additionally supplies the inspector's visible `page`.
  Nothing is ever guessed from `metadata` — a chunk with no `locator` simply leaves `anchor`/`page`
  unset. Assign a new array to update; mutating an array and assigning it again does not.
- `selectedChunkIds: string[] = []` (attribute: false) — controlled selection by chunk `id`. Blank
  ids, duplicates, and ids absent from the canonical chunk model are pruned in the legacy route;
  source mode resolves presence globally as described above. The component updates
  its own copy on toggle _then_ emits `lr-selection-change`; reassign to control
- `withoutSelection: boolean = false` (attribute `without-selection`, reflected) — omits the per-row
  `lr-checkbox`.
- `withoutDedupe: boolean = false` (attribute `without-dedupe`, reflected) — retained for
  compatibility in the legacy route, where malformed, blank, and later duplicate chunk ids are
  always omitted first-wins. Source mode supports distinct occurrence keys as described above.
- `sort: 'score' | 'none' = 'score'` — `'score'` sorts descending; `'none'` preserves given order
- `grouping: 'source' | 'custom' | 'none' = 'none'` — `'source'` buckets rows under a header per
  `source.id` (the header text is that source's `name`, or a localized "untitled source" when it has
  none); `'custom'` buckets them under whatever key `groupBy` returns; `'none'` is a flat ranked
  list. Buckets appear in order of first appearance in the already-`sort`ed list, so with the default
  `sort="score"` that is best-scoring-chunk order, and with `sort="none"` it is the order the chunks
  arrived in. Grouping **always** virtualizes, regardless of `virtualizeAt`
- `groupBy?: (chunk: RetrievalChunk) => string` (attribute: false) — `grouping="custom"` only: the
  group id for each chunk (a date bucket, a relevance tier, a domain-specific bucket). Left unset,
  `'custom'` degrades to the same flat list `'none'` renders rather than inventing a key, so the
  built-in identity/sort/virtualization pipeline stays usable either way. The same escape hatch
  `lr-thread-list` already exposes
- `groupLabel?: (id: string, chunks: RetrievalChunk[]) => string` (attribute: false) —
  `grouping="custom"` only: the group's header text. Left unset, the group id is shown verbatim
- `groupOrder?: string[] | ((a: string, b: string) => number)` (attribute: false) —
  `grouping="custom"` only: explicit group-id order, or a comparator over the first-seen ids. Ids an
  array omits follow after the listed ones in their own first-seen order, never dropped
- `presentation: 'compact' | 'expanded' = 'expanded'` — `'expanded'` shows each chunk's full row
  (score bar, text preview with its own toggle) plus any `metadata`; `'compact'` shows title + score
  bar only and omits `metadata` entirely
- `thresholds: { high: number; medium: number } = { high: 0.75, medium: 0.5 }` (attribute: false) —
  forwarded to every per-row `lr-chunk-inspector`
- `virtualizeAt: number = 50` (attribute `virtualize-at`) — row count (after identity
  canonicalization, before grouping) above which rendering switches to the internal
  `lr-virtual-list`
- `activeChunkId: string = ''` (attribute `active-chunk-id`) — the chunk currently open in a viewer; forwarded
  to each row and to the virtual list (which scrolls the matching row into view)
- `loading: boolean = false` (reflected)
- `hasMore: boolean = false` (attribute `has-more`, reflected) — while virtualized, forwarded to the
  virtual list so scroll-near-bottom fires `lr-load-more`; otherwise shows the built-in footer button.
  Inactive with `dataSource` set
- `errorText: string = ''` (attribute `error-text`; spelled plain `error` before 9.0.0) — non-empty
  replaces the whole result view with a neutral visible message. Caller-supplied text is not
  localized (app/network data, not library copy). A new non-empty value is announced through a
  shared assertive light-DOM region; initial and reconnect content is not replayed
- `announce: boolean = false` (reflected) — opt-in: announce the state the panel is **already
  presenting** the first time it mounts, rather than only announcing later transitions into it.
  Urgency follows the state, exactly as the live path does and in the same branch order the panel
  renders: a non-empty `errorText` wins and is announced verbatim through the shared assertive
  light-DOM region, otherwise a panel that is neither `loading` nor holding any chunk announces the
  localized empty-result message through the shared polite region. A panel still `loading`, or one
  already showing chunks, announces nothing — rendered results are ordinary content read in
  document order. The announcement is deferred one frame past the first update so the shared region
  exists before its text lands, and any live transition arriving first retires the pending
  mount-time announcement so nothing is read twice. Set it where the panel is rendered in response
  to a retrieval the user just ran and nothing else reports the outcome; leave it unset for a panel
  that is part of the page a user is arriving on. Read once, when the panel first mounts: a later
  reconnection or adoption stages the existing state again rather than replaying it, and later
  transitions are announced either way. Remove any host `role="status"`/`role="alert"` hand-added
  once it is set — otherwise the initial state is announced twice,
  through the native role and again through the shared sink
- `label?: string` — fallback name for the populated result group; omission uses localized
  `chunkInspectorLabel`. A non-empty host `aria-label` makes the host the sole overall owner; an
  explicitly empty host label stays empty

When a later update enters the settled empty state — including a completed loading cycle that
found no results — the localized empty message is announced through the shared polite light-DOM
region. Initial empty content, loading intermediates, and reconnects are not replayed.

**Events:**

- `lr-selection-change` (`detail: { selectedChunkIds: string[]; chunks: RetrievalChunk[] }`) — the
  _complete_ updated selection, both as ids and as
  exactly one canonical record per id, so a host needn't re-look-up ids against its own copy on every
  toggle. This derived detail is always canonicalized nonblank/first-wins regardless of the legacy
  `without-dedupe` switch. It is the only host-level report of a row toggle: the row checkbox's
  `lr-checkbox-toggle-request`, native `input`/`change`, and `lr-input`/`lr-change` stay inside the
  component.
- `lr-load-more` (`detail: null`) — from the virtual list's scroll-near-bottom detection while
  virtualized, or the `[part="load-more"]` button otherwise. Only fires while `hasMore` is true and
  `loading` is false.
- `lr-chunk-open` (`detail: { chunkId, sourceId, anchor? }`) — forwarded verbatim from a row's
  `lr-chunk-inspector`; the event a host routes into `lr-document-viewer`. A row's
  `lr-toggle` and the virtual list's scroll events stay inside: the component keeps each
  row's "Show more" state itself, so it survives scrolling a virtualized row out and back and a
  re-sort.

**Slots:** none.

**CSS parts:** `base`, `error` (neutral visible message while `errorText` is non-empty), `spinner`
(initial-load `lr-spinner`, while `loading` and `chunks` is still empty), `empty` (when `chunks` is
empty and neither `errorText` nor `loading` is set), `row` (a plain element in this shadow root below the
virtualization threshold; exported from the internal `lr-virtual-list`'s own `row` part while
virtualized — `::part(row)` reaches it either way), `group-header` (exported from the virtual list's
`group` part; grouped/virtualized mode only), `select` (per-row `lr-checkbox`, omitted while
`without-selection` is set), `row-body` (carries `data-selected`), `row-body-selected` (additional part
on a selected `row-body`), `metadata` (a `<dl>`; omitted when the chunk has none or while
`presentation="compact"`; at most 32 entries, each value formatted within the same bounds as a
`lr-retrieval-search` filter value), `metadata-entry`, `metadata-term` (the `<dt>` carrying a metadata key),
`metadata-value` (the `<dd>` carrying its value), `load-more-row`, `load-more`, `limit` (the
input-retention notice).
Source-mode parts: `source-status` (page loading or failure text), `source-retry` (page retry),
`source-pagination` (provider page navigation), `source-selection-status` (canonical selected-record
lookup loading or failure), and `source-selection-retry` (retrying that lookup).

The per-row `lr-chunk-inspector`'s own parts are forwarded onward under a `chunk-` prefix —
`chunk`, `chunk-current`, `chunk-score`, `chunk-score-current`, `chunk-score-bar`,
`chunk-score-fill`, `chunk-score-fill-success`, `chunk-score-fill-warning`,
`chunk-score-fill-danger`, `chunk-open-button`,
`chunk-title`, `chunk-text`, `chunk-text-clamped`, `chunk-toggle`. Those elements sit two shadow
hops deep while virtualized, so this forwarding is the only way to reach them.

Selection state is exposed as the additional `row-body-selected` part name rather than through the
`data-selected` attribute, because Shadow Parts forbids an attribute selector after `::part()`:
`::part(row-body)[data-selected]` is invalid CSS, and while virtualized `::part()` is the only way
in. `data-selected` is unchanged. A state part is a second token in the same `part` attribute, so
a `[part~="…"]` (not `[part="…"]`) selector is the one that matches inside a tree. The `<dt>`/`<dd>`
carry their own part names for the same class of reason — `::part()` matches a single element and
cannot be followed by a descendant combinator, so `::part(metadata-entry) dt` reaches nothing.

**Themeable custom properties:** `--lr-retrieval-results-selected-border-color` (default
`var(--lr-color-brand)`) — the inline-start border color marking a selected row body
(`::part(row-body-selected)`). `--lr-retrieval-results-selected-width` (default `var(--lr-space-2xs)`)
sets that stripe's inline size, so a density retune of the spacing scale need not move it. A
border rather than a fill by design: the row's own text (the nested chunk inspector's quiet-toned
score line in particular) is sized and colored for the page's default surface, and a tinted
background can drop it below the required contrast ratio, while a border-only indicator carries no
such risk — so recoloring this hook is contrast-safe. It is an inline `var()` fallback at the point
of use rather than a `:host` declaration, so it can be set on the element _or on any ancestor_:
`::part(row-body)[data-selected]` is invalid CSS — Shadow Parts forbids an attribute selector after
`::part()` — which previously left re-pointing the library-wide `--lr-color-brand` token as the only
lever, repainting every other brand surface with it. Plus shared tokens otherwise.

**Optional peer deps:** none.

**Known gotchas:**

- While virtualized, each row's content lives inside `lr-virtual-list`'s shadow root, not this
  component's.
- Below the virtualization threshold, scroll-near-bottom isn't a meaningful gesture, so a
  `[part="load-more"]` button takes its place (replaced by a spinner while `loading`).
- Source-group fallback labels are re-evaluated when the effective locale or a `.strings`
  override changes; a cached grouping never leaves the previous localized “untitled source” text.

---

## `lr-retrieval-search`

Query bar for a retrieval/RAG surface: query text, an active filter/scope chip row, a
vector/keyword/hybrid mode selector, and loading/error/empty feedback. Emits `RetrievalQuery` on
submit. Fully controlled; performs no retrieval itself. Composes `lr-input type="search"`,
`lr-segmented`, `lr-chip`/`lr-chip-group`, `lr-spinner`, and a compact `lr-empty`. The query field,
the mode selector and the submit button are all left on the shared `--lr-form-control-height` ladder
at the same size tier, so the toolbar row renders as one flush line.

**Properties:**

- `query: string = ''` — the query text. The internal `lr-input` updates it optimistically as the
  user types and reports it through `lr-input`; a host reassignment always wins
- `mode: LyraRetrievalMode = 'hybrid'` — `LyraRetrievalMode = RetrievalQuery['mode'] = 'vector' |
'keyword' | 'hybrid'`, re-exported here rather than redefined
- `withoutMode: boolean = false` (reflected, attribute `without-mode`) — omits the mode selector for
  a plain text search or filter; `mode` still travels in the `lr-search` detail
- `filters: Record<string, unknown> = {}` (attribute: false) — arbitrary metadata filters, rendered
  as removable `"{key}: {value}"` chips. A non-record runtime value normalizes to an empty record.
  Controlled
- `scope: string[] = []` (attribute: false) — source-scope ids/labels this query is restricted to,
  rendered as removable chips alongside `filters`. A non-array runtime value normalizes empty;
  blank entries and duplicates are omitted first-wins. Controlled
- `loading: boolean = false` (reflected) — host-driven busy flag; this component cannot know when a
  request resolves
- `errorText: string = ''` (attribute `error-text`) — last failed search's message, shown verbatim
  (caller-owned text, not localized) in a neutral visible region. A new non-empty value is announced
  through a shared assertive light-DOM region when it is presented: an error set while `loading`
  is announced once `loading` ends; initial and reconnect content is not replayed. A removed
  attribute or a non-string reads as `''`, as does a removed or non-string `query`
- `empty: boolean = false` (reflected) — host-driven "the last completed search returned zero
  results"; never inferred, since this component holds no results data (see `lr-retrieval-results`).
  A later transition into the settled empty state announces the localized “No matches” heading
  through the shared polite light-DOM region; initial and reconnect content is not replayed
- `announce: boolean = false` (reflected) — opt-in: announce the state the search bar is **already
  presenting** the first time it mounts, rather than only announcing later transitions into it.
  Urgency follows the state, in the same branch order the row renders: `loading` wins and announces
  nothing, then a non-empty `errorText` is announced verbatim through the shared assertive light-DOM
  region, otherwise an `empty` search announces the localized “No matches” text through the shared
  polite region. A search that has settled on neither state announces nothing. The announcement is deferred one frame past the first update so the shared region exists
  before its text lands, and any live transition arriving first retires the pending mount-time
  announcement so nothing is read twice. Set it where the search is rendered in response to a query
  the user just ran and nothing else reports the outcome; leave it unset for a search that is part
  of the page a user is arriving on, whose visible error or empty state is already read in document
  order. Read once, when the search first mounts: a later reconnection or adoption stages the
  existing state again rather than replaying it, and later transitions are announced either way.
  Remove any host `role="status"`/`role="alert"` hand-added once it
  is set — otherwise the initial state is announced twice, through the native role and again
  through the shared sink
- `placeholder?: string` — query-field placeholder. Omission uses the localized generic "Search"
  placeholder; an explicit empty string suppresses that fallback
- `label?: string` — fallback name for the `role="search"` landmark; omission uses the localized
  retrieval-search label, while an explicit empty string stays empty
- `accessibleLabel: string | null = null` (attribute `aria-label`) — as a JS-only property while
  the host attribute is absent, overrides the search-landmark name. A non-empty authored host
  `aria-label` makes the host the sole overall owner, so the inner shell omits its duplicate
  role/name; an explicitly empty host label stays empty on the search landmark
- `size?: LyraSize` (reflected) — opt-in density tier for the whole query row, on the library's one
  six-step ladder (`2xs`/`xs`/`s`/`m`/`l`/`xl`, or `small`/`medium`/`large`). It is one property for
  all three controls deliberately: the query field, the mode selector and the submit button share
  the row's baseline, and sizing one of them alone is what makes the row ragged. With no `size` each
  control keeps its own `m` default, exactly what the row rendered before; an unsupported value
  normalizes to the omitted state and removes the attribute

**Events:**

- `lr-input` (`detail: { value: string }`) — the user edited or cleared the query; `query` already
  holds the value. The field's native `input`/`change`, `lr-change-request`, `lr-change`,
  `lr-input-settled`, `lr-invalid` and `lr-clear` stay inside.
- `lr-mode-change` (`detail: { mode: LyraRetrievalMode }`) — the user picked a retrieval mode; `mode`
  already holds it.
- `lr-search` (`detail: RetrievalQuery` from `@aceshooting/lyra-ui/ai` = `{ text: string;
filters?: Record<string, unknown>; mode: 'vector' | 'keyword' | 'hybrid'; scope?: string[] }`) —
  Enter in the query field, or the submit button while not `loading`.
- `lr-cancel` (`detail: CancelEventDetail` from `@aceshooting/lyra-ui/ai` = `{ reason?: string }`) —
  either the button was clicked while `loading` (`detail: {}`), or a new submission superseded an
  in-flight one (`detail: { reason: 'superseded' }`, fired immediately _before_ the new `lr-search`).
- `lr-filters-change` (`detail: RetrievalFiltersChangeDetail` = `{ filters: Record<string, unknown>;
scope: string[] }`) — a chip's remove button was activated; the complete already-updated next
  state, not a delta. The component updates its own copy first, then emits; reassign to control.

**Slots:** none.

**CSS parts:** `base` (the `role="search"` landmark unless a non-empty host label owns the
component), `row`, `query`, `mode` (omitted while `withoutMode` is set), `submit` (reads
"Search" while idle, "Cancel" while `loading`), `filters` (omitted entirely when both `filters` and
`scope` are empty; the composed `lr-chip-group` renders the one named "Active filters" group
inside its own shadow root), `spinner` (only while `loading`), `error` (neutral visible message, only when
`errorText` is non-empty and not `loading`), `empty` (only when `empty` and neither `loading` nor
`errorText`).

**Themeable custom properties:** `--lr-retrieval-search-submit-min-height` (default
`var(--lr-icon-button-size)`, raised to the tier's shared form-control height when `size` is set) is
the submit button's minimum height; the shared tappable-target minimum always stays underneath it,
so the smallest tiers cannot shrink the button below the WCAG floor. Everything else is shared
tokens.

**Optional peer deps:** none.

**Known gotchas:**

- Submitting while `loading` is already true **supersedes** the in-flight request: `lr-cancel` fires
  immediately before the new `lr-search`. Clicking the submit button (rather than pressing Enter)
  while `loading` only emits `lr-cancel` and does not resubmit.
- Long unbroken filter keys, values, and scope labels are contained within the search allocation;
  the removable chip label truncates while its remove action remains available.
- Filter values use a cycle-aware formatter bounded to 128 visited values, six nesting levels,
  32 entries per container and 256 characters per string. Cycles use the localized invalid-value
  sentinel and budget/depth truncation uses the localized `valueTruncated` sentinel in both SSR
  and browser rendering. Accessor-backed metadata is never invoked.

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
on any ancestor_: `::part(evidence-row)[data-active]` is invalid CSS — Shadow Parts forbids an
attribute selector after `::part()` — so marking the active stage previously meant overriding the
library-wide `--lr-color-brand` token and repainting every other brand surface with it. Unset, it
falls back to that token, so rendering is unchanged. Plus shared tokens otherwise.

**Optional peer deps:** none.

**Known gotchas:**

- Every stage starts collapsed; expansion state is internal `@state` keyed by stage id, not a
  controlled property. A stage's evidence (text, chunk inspector, metadata) is mounted only while
  it is expanded.
- Per-instance `.strings` reach the internal timeline and every evidence inspector. Only the
  inspector's own `lr-chunk-open` becomes `lr-stage-chunk-action`.

## `lr-rag-answer`

At most 500 answer citations and 500 data-driven sources render; a longer list adds a localized `limit` part notice after it. An `assessment` with none of its documented fields counts as no assessment. A source `mimeType` renders only when it is non-blank text. A JS-only `accessibleLabel` names the article without removing its role; a whitespace-only host label counts as absent. The generated source list's own `lr-toggle` stays inside, while an `lr-toggle` from a source card slotted into `sources` reaches host listeners. `.strings` overrides reach every composed child.

The `empty` CSS part exposes the empty-state container.

Controlled grounded-answer surface combining sanitized Markdown, citation badges, grounding
assessment, and expandable source previews. It performs no model call, retrieval, citation parsing,
or source fetching. The default entry registers `lr-markdown`, `lr-empty`, `lr-citation-badge`,
`lr-source-list`, `lr-source-card`, `lr-spinner`, `lr-button`, and `lr-grounding-summary` lazily
on first render of the state that uses them; `updateComplete` waits for that registration and each
child's first render. For server-rendered child markup, import those child entries before
rendering.

**Properties:** `answer: string = ''`; `citations: Citation[] = []` (attribute: false);
`sources: DocumentRef[] = []` (attribute: false); `assessment: GroundingAssessment | null = null`
(attribute: false); `loading: boolean = false` (reflected); `errorText: string = ''` (attribute `error-text`;
neutral visible caller text; new non-empty values announce through a shared assertive light-DOM
region, while initial and reconnect content is not replayed — spelled plain `error` before 9.0.0);
`announce: boolean = false` (reflected) — opt-in: announce the error the answer already carries
the first time it mounts, through the same shared assertive light-DOM region and the same verbatim
caller-supplied text a later `errorText` change takes. Set it where the answer is rendered in
response to a request the user just made and nothing else reports the failure; leave it unset for
an answer that is part of the page a user is arriving on, whose error text is already read in
document order. Read once, when the answer first mounts: a later reconnection or adoption stages
the existing error again rather than replaying it, and later `errorText` changes are announced
either way. An answer with no error announces nothing. Remove any host
`role="status"`/`role="alert"` hand-added once it is set — otherwise
the initial error is announced twice, through the native role and again through the shared sink;
`withoutSources: boolean = false` (attribute `without-sources`, reflected — omits the source section);
`withoutClaims: boolean = false` (attribute `without-claims`, reflected — stops claim-level details
from reaching the grounding summary); `headingLevel: LyraHeadingLevel = '3'` (attribute
`heading-level` — level of the Citations and Sources headings, also forwarded to the grounding
summary; `'none'` keeps the visible text without heading semantics); `label?: string` (omission uses the localized answer label; an explicit
empty string stays empty); `accessibleLabel: string | null = null` (attribute
`aria-label`). The same `<article>` remains the semantic shell in `idle`, `loading`, `answer`, and
`error` states. With no non-empty host `aria-label` it owns the article role/name; a non-empty host
label makes the host the sole overall owner, while an explicitly empty host label stays empty on
the article. The normalized state gives `errorText` precedence over a conflicting `loading`
flag; `aria-busy="true"` and the spinner appear exactly in the resulting `loading` state, including
while a partial property or slotted answer is streaming.

`citations`, `sources`, and nested `assessment.claims` are canonicalized independently by nonblank
`id`. Malformed rows and later duplicates are omitted first-wins before empty state, child
composition, counts, rendering, lookup, or actions.

**Events:** `lr-citation-select` (`{ citation, section: 'answer' | 'grounding', action: 'activate'
| 'open' }`), `lr-claim-select` (`{ claim }`), `lr-open` (`{ sourceId, href }`, a generated source
card's title was activated), and `lr-retry`. When `assessment` is present, grounding summary is
the single citation presentation/action owner; the answer-level duplicate citation row is omitted.
Both child badge signals (`lr-citation-activate` and `lr-citation-open`) are stopped at the answer
boundary and translated into that one section- and action-qualified `lr-citation-select` contract;
a double-click reports two `activate`s then one `open`, so a host that only wants the open
ignores the `activate`s. The generated source cards' and the source list's `lr-toggle` and
the Markdown renderer's housekeeping events stay inside.

**Slots:** `answer` replaces the data-driven Markdown body; `sources` replaces the data-driven
source list. Either slot renders from its assigned content without requiring the corresponding
`answer` or `sources` data property; a slotted answer remains visible while `loading`.

**CSS parts:** `base`, `answer`, `empty` (an `lr-empty` with a localized idle heading when no answer or evidence exists),
`loading`, `error` (neutral visible error message), `retry`,
`grounding`, `citations`, `citation-list`, `sources`, `source-list`, `section-heading`, `limit`
(localized `role="note"` notice shown when the answer citations or the data-driven sources exceed 500
rows).

## `lr-embedding-explorer`

The list view accepts `--lr-embedding-explorer-row-selected-bg` and `--lr-embedding-explorer-page-disabled-bg`. The cluster legend exposes `legend-item`, `legend-swatch` and `legend-label` through a display-only graph legend.

Accessible embedding projection viewer with a dependency-free SVG default. Coordinates are
projected by the host; the component normalizes them, colors clusters and emits selection events.

`engine: Engine3dPreference = 'builtin'` accepts `'builtin'` or `'webgl'`; invalid values use
`'builtin'`. WebGL lazily requests `@aceshooting/lyra-3d/points`; failure falls back to the
built-in view and then the text alternative. `lr-engine-fallback` carries `{ from, to, reason }`,
with reason `'unavailable'`, `'unsupported'`, `'context-lost'` or `'error'`. Source mode retains
its density renderer and reports unsupported fallback when WebGL is requested.

`pointColumns: LyraPointColumns | null = null` (property only) replaces `points`; non-null
`source` wins over both. Columns support 1,000,000 rows with required string `ids`, Float32Array
`x`/`y`, optional Float32Array `z`, optional Uint16Array `cluster`, and optional string arrays
`clusters`/`labels`. Publish changes with a new immutable object; column arrays remain caller-owned.
Validation occurs once per assignment. Empty or invalid columns do not restore stale arrays.
Built-in/text alternatives page 200 rows; WebGL renders every admitted row. `lr-point-select`
retains the point payload and adds `id` and admitted row `index` (`sourceIndex` in source mode).
Additional parts: `engine`, `engine-notice`, `rows`, `row`, `pagination`, `page-button`.
Assigning `pointColumns` while the explorer is disconnected supersedes any interrupted `points`
scan, so reconnecting does not restart it. `strings` reaches the composed cluster legend, and
points and rows stay interactive after the explorer is adopted into another document.

**Complete spatial source:** `source: LyraSpatialPointSource<EmbeddingPoint & LyraSpatialPoint>
| null = null` (attribute: false) takes precedence over `points` without copying the complete
population. Setting `null` or `undefined` restores the legacy point-array route. `viewport: LyraSpatialBounds
| null = null` (attribute: false) uses `{ minX, maxX, minY, maxY }`; `null` shows the complete global
domain. Source storage, indexing and aggregation remain host-owned.

```ts
import type { EmbeddingPoint } from
  "@aceshooting/lyra-ui/components/retrieval/embedding-explorer/embedding-explorer.class.js";
import type {
  LyraSpatialBounds, LyraSpatialPoint, LyraSpatialBin, LyraSpatialQuery,
  LyraSpatialPointSource, LyraSpatialBinSelectDetail,
} from "@aceshooting/lyra-ui/utilities/data-spatial.js";
```

The provider has immutable `revision`, safe nonnegative integer `count`, and complete global
`bounds: LyraSpatialBounds | null`; bounds are null exactly for an empty source. Revision is a
nonempty string of at most 256 UTF-16 units or a finite number. `query({ signal, bounds, maxPoints,
maxBins })` returns `{ points, bins, matchedCount }`; `getPoint(id, { signal })` returns the exact
original point or `null`. Both methods may return values or PromiseLike results. Source metadata,
methods and payload fields must be own data properties; accessor-backed or sparse replies reject.
Unknown point fields are excluded from the closed projection.

Each exact/representative point supplies `{ id, sourceIndex, x, y, label?, sourceId?, cluster? }`.
`sourceIndex` is a safe original zero-based index below `count`, independent of the representative
array position; coordinates are finite and within global bounds. IDs are globally unique,
nonblank and at most 256 UTF-16 units; `label` is at most 1,024 units, `sourceId` and string `cluster`
at most 256 units, and numeric clusters must be finite. Query representatives and exact lookups
must agree within a revision. Admission detects bounded duplicate/conflicting identities; global
uniqueness and unseen data truth remain provider obligations.

Each `LyraSpatialBin` has `{ bounds, count }` with positive safe `count`. Bin counts sum exactly
to `matchedCount <= source.count`, covering every match in the current viewport. Representative
points overlay that population and never add to its total. Bins may leave spatial holes but cannot
overlap in their interiors; normal-axis ownership is half-open with inclusive final viewport
edges. Representatives must belong to a bin and cannot outnumber its population. Collapsed global
axes stay exactly collapsed and project at the center; a noncollapsed axis requires a positive
viewport span contained in the global domain. No fabricated domain expansion is applied.

Source mode requires normalized `maxRenderedPoints >= 3`, including for an empty source;
smaller budgets show an error. The default remains 1,000 and ceiling 10,000. Two slots within that
budget are reserved for independent controlled-selected and imperative-revealed exact points.
For `A = maxRenderedPoints - 2`, `maxBins = ceil(A / 2)` and `maxPoints = A - maxBins`: default
499 bins + 499 representatives + two exact slots. Unused capacity is not borrowed. Exact overlays
deduplicate against representatives and each other. Each query admits at most 997,000 UTF-16
metadata units; current/pending queries, exact records and bounded intent/revision strings share
a 2,000,000-unit envelope. No full point array or all-ID map is retained.

`revealSourcePoint(id: string): Promise<boolean>` resolves an exact original ID, minimally pans an
explicit viewport while preserving its representable span/clamping to global bounds, waits for
current query/rendering and focuses that point. A null viewport stays global. It leaves
`selectedPointId` unchanged and emits no selection. Missing, invalid, obsolete, disconnected or
unrepresentable-pan requests resolve `false`. Selected and revealed records have independent slots;
a selected record may remain retained outside the visible viewport. Accessible point ordinals use
original `sourceIndex + 1`, not representative order.

**Events:** `lr-point-select` retains `{ point }` for exact original immutable point data, including ID and
sourceIndex. Activating a density bin emits noncancelable `lr-spatial-bin-select` with frozen
`LyraSpatialBinSelectDetail { revision, bounds, count }`, never an exact-point event. Source mode
adds `bin` and `error` parts; `limit` reports the complete global count/domain and current viewport
count/domain with density and overlay counts distinguished. Visible retained point overlays use
a shared color per cluster, and the legend lists those cluster names with matching swatches.
With `engine="webgl"`, `lr-engine-fallback` (`detail: { from, to, reason }`, frozen; `reason` is
`'unavailable'`, `'unsupported'`, `'context-lost'` or `'error'`) reports each step down the fallback chain.

Reassign even the same source, or call a keyless `requestUpdate()`, after revision/state changes.
Named style/strings updates reuse admitted data. Replacement, refresh, disconnect and adoption
revoke older controls, reveal promises and visible effects. Query and exact lookup each allow one
physically unsettled call plus only the latest desired intent; ignored aborts hold that lane until
settlement. Providers should honor the abort signal. The following sampling and last-completed-view
activation behavior describes the legacy route with `source` null.

**Properties:** `points: EmbeddingPoint[] = []` (attribute: false), where each point is `{ id, x,
y, label?, sourceId?, cluster? }`; `selectedPointId: string = ''` (attribute
`selected-point-id`; a removed attribute or non-string selects nothing); `height: string = '360px'`
(removing the attribute restores `360px`; any CSS length valid for `block-size`,
including `auto` for `viewBox`-derived aspect-ratio sizing; it is the fallback behind
`--lr-embedding-explorer-height`, so a consumer value of that property wins, and a value the browser
cannot parse falls back to `auto`);
`label: string | null = null` names the plot after an authored host `aria-label` and before the JS-only
`accessibleLabel: string | null = null` compatibility property and localized fallback. As a JS-only property with no host
attribute or `label`, `accessibleLabel` names the plot. A non-blank authored host `aria-label` governs the plot name too, so a competing internal generic label is not exposed; an empty or whitespace-only value falls through to the next name, ending at the localized default. Non-finite
coordinates are omitted.
`maxRenderedPoints: number = 1000` (attribute `max-rendered-points`) controls the evenly sampled
point budget. Finite values clamp to 1–10,000; invalid values use 1,000. A selected point outside
the sample is additionally retained. Replace `points` to change the owned input.
Blank point ids and later duplicates are also omitted first-wins before empty state, roving focus,
selection, rendering, or events.
Pointer and programmatic focus synchronize the single roving tab stop, and every point keeps at
least a 24×24 CSS px pointer target at narrow allocations without enlarging its marker. Optional
cluster membership is exposed as each option's description and in a visible text legend, so the
grouping never depends on color alone.
Above `maxRenderedPoints` (1,000 by default), the plot renders a deterministic, evenly spaced sample of the whole array
(spanning the full input, not a leading run) instead of every point, keeping DOM node and listener
count bounded. This index sample does not guarantee spatial extrema or every cluster. A localized
"showing N of M" notice appears in `[part="limit"]`. Bounds and the cluster legend derive from the
admitted snapshot; a selected point in that snapshot is drawn even when the render sample skipped
it. An assignment too large for one collection snapshot (10,000 entries / 50,000 values) first
selects a bounded set of evenly spaced candidate identities across its whole length, then resolves
each candidate's first valid occurrence in cancelable chunks. The notice counts the full input,
but bounds, clusters, and selectable identities remain limited to that admitted snapshot.
The last completed view stays visible with `aria-busy` until the replacement is ready; activating
one of its points still emits that displayed point. Keep pending source arrays and records stable,
or reassign/explicitly call `requestUpdate()` to restart inspection. Replacement and disconnect
cancel unfinished work, and reconnect resumes from the current source.

**Events:** `lr-point-select` (`{ point, id, index }`), activated by click or Enter/Space (not on key repeat).

When a focused Previous or Next button becomes disabled at a page boundary, focus moves to
an available pager control.

**CSS parts:** `base`, `plot`, `point`, `legend`, `legend-item`, `legend-swatch`, `legend-label`,
`limit` (the "showing N of M" sampling notice), `empty`.
Spatial-source parts: `bin` (a focusable density region, separate from representative point
overlays) and `error` (invalid or unavailable spatial-source feedback).
WebGL parts (with `engine="webgl"`): `engine` (the canvas container), `engine-notice` (localized
loading or fallback feedback), `rows` (the paginated text alternative) with one focusable `row` per
point, and `pagination` with its `page-button` previous and next actions.

**Themeable custom properties:** `--lr-embedding-explorer-selected-stroke` (default
`var(--lr-color-brand)`) — stroke color of the selected point; `--lr-embedding-explorer-height`
(default `360px`) — the `block-size` of `[part="plot"]`; when unset, the `height` property supplies it. A consumer's
own `::part(plot) { block-size: ... }` rule still overrides it, and the narrow-allocation
`min-block-size` floor still raises it. Unspecified clusters cycle through the canonical
`--lr-color-chart-1`, `--lr-color-chart-2`, `--lr-color-chart-3`, `--lr-color-chart-4`,
`--lr-color-chart-5`, `--lr-color-chart-6`, `--lr-color-chart-7`, and `--lr-color-chart-8` palette,
including its dark and forced-color values.
Plus shared tokens.

## `lr-knowledge-base-admin`

Tabbed operations shell composing `lr-knowledge-base` and `lr-ingestion-queue`. It forwards source
and ingestion actions under namespaced events; host-owned controls such as chunking, embedding,
permissions, and connector settings go in the `settings` slot. Its `.strings` overrides reach both composed
children, and tab arrow keys another handler already `preventDefault()`ed do not move the tab.
Only the active child view is mounted. With its corresponding provider unset, if the shell's own
admission truncates the source or ingestion array, an `input-limit` note for the active tab reports
the original assigned count; it does not infer that count from the already-truncated child input. Initial and reconnect notes
are quiet, and later changed omissions are politely announced.

The default entry registers `lr-ingestion-queue` the first time its tab opens.

**Provider forwarding:** `dataSource: KnowledgeBaseSource | undefined` and
`ingestionSource: IngestionQueueSource | undefined` are property-only inputs
(attribute: false). `dataSource` supplies the Sources tab's `lr-knowledge-base.dataSource`;
`ingestionSource` supplies the Ingestion tab's `lr-ingestion-queue.dataSource`. Each takes
precedence over its matching legacy `sources`/`ingestionItems` array. Set that provider to
`undefined` to restore the current retained legacy collection and its original admission-loss
notice. Defined invalid providers keep the child's source-authoritative failure behavior when
activated; the shell does not replace them with the legacy array.

```ts
import "@aceshooting/lyra-ui/components/lr-knowledge-base-admin.js";
import type { KnowledgeBaseSource } from
  "@aceshooting/lyra-ui/components/retrieval/knowledge-base/knowledge-base.class.js";
import type { IngestionQueueSource } from
  "@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js";

declare const inventoryProvider: KnowledgeBaseSource;
declare const queueProvider: IngestionQueueSource;
const admin = document.querySelector('lr-knowledge-base-admin')!;
admin.dataSource = inventoryProvider;
admin.ingestionSource = queueProvider;
```

The shell stores provider references by identity without inspecting their revision, methods,
rows or totals, querying them or cloning them. An inactive assignment only stores the reference;
it neither reads that provider nor refreshes the active child. Only the mounted active child
receives its matching provider and owns validation, requests, bounded page data, loading, errors,
retry and global totals, as described by [knowledge-base](components/lr-knowledge-base.md) and
[ingestion-queue](components/lr-ingestion-queue.md). The shell adds no `sourcePage`, `sourcePageSize` or
`sourceTotal` API and keeps no page cache or inactive child instance.

An active provider assignment, including the same reference, synchronously forwards one refresh;
the following shell render does not repeat that assignment. A keyless `admin.requestUpdate()`
refreshes only the current child once. Named heading/label/slot paints and re-picking the active
tab do not refresh providers. To use a repeated `lr-activate` as a refresh intent, explicitly call
`requestUpdate()` in the host. Locale changes follow the active child's locale-dependent refresh
contract. Reassign or explicitly refresh after changing provider revision/state.

Switching tabs disconnects the old child and cancels its authority; returning mounts a new child
at its documented default page zero. Page navigation state does not persist across tab switches.
If a previous same-provider page call ignores abort, the remounted child's replacement page call
waits for it to settle instead of overlapping it. Providers should settle promptly after
cancellation. Different provider identities retain independent request capacity.

A defined provider suppresses only its active collection's legacy `input-limit` notice. The
inactive provider/collection is not inspected to compute that notice, and both parent-owned
legacy collections remain intact. Source/ingestion actions are forwarded only from the current
active child with their existing names, original IDs and bounded immutable detail. Provider
replacement, refresh, tab change, disconnect and adoption revoke old action callbacks, including
retained controls that reuse an ID. Ingestion retry/cancel keep their existing namespaced detail
and non-cancelable notification semantics; the shell never performs the operation itself.

**Properties:** `sources: readonly KnowledgeSource[] = []` (attribute: false); `ingestionItems:
readonly IngestionQueueItem[] = []` (attribute: false); `activeTab: 'sources' | 'ingestion' = 'sources'`;
`label?: string` (the visible heading and the tablist's distinct accessible name; omission uses the
localized admin label, while an explicit empty string empties and hides the heading and the
tablist keeps the localized name; a non-empty host `aria-label` names the tablist instead, while
the visible heading keeps showing `label`); `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`, the
nested source inventory's heading sits one level below; `'none'` removes heading semantics from
both);
`withoutIngestion: boolean = false` (attribute `without-ingestion`). If ingestion is active when it
becomes hidden, `activeTab`
normalizes to `'sources'`, emits `lr-tab-change`, and moves focus to the Sources tab when needed.
An invalid runtime or authored `activeTab` value follows the same fallback instead of leaving every
tab and panel inactive.

**Events:** `lr-tab-change` (`{ activeTab }`, emitted only for a distinct accepted selection),
`lr-source-create`, `lr-source-sync`, `lr-source-pause`,
`lr-source-delete`, `lr-ingestion-retry`, and `lr-ingestion-cancel` (the latter four preserve the
correlated ids/details from their composed primitives).
`lr-activate` (`detail: { value: 'sources' | 'ingestion' }`, bubbling, composed, non-cancelable)
fires on **every** user activation of an available tab — a click, or an Arrow/Home/End key —
whether or not `activeTab` actually moved. `value` is the activated tab, the same identity
`lr-tab-change` reports under the key `activeTab`. It reports that the user picked a tab and gates
nothing. Use it for the repeat pick `lr-tab-change` deliberately stays silent for — "refresh that
queue" is a real intent — which from the keyboard is otherwise unobservable, because Home on an
already-first active tab (or End on an already-last one) activates a tab and produces no click at
all. When an activation _does_ move the tab, `lr-tab-change` is emitted first. The normalization
that moves an invalid or newly-hidden tab back to Sources is not a user activation and fires only
`lr-tab-change`.

**Slots:** `settings` — host-owned KB configuration controls.

**CSS parts:** `base`, `heading`, `tabs`, `tab`, `panel`, `settings`, `input-limit`.

**Themeable custom properties:** `--lr-knowledge-base-admin-tab-selected-border-color` (default
`var(--lr-color-brand)`) and `--lr-knowledge-base-admin-tab-selected-color` (default
`var(--lr-color-text)`) — the bottom-border and text color of the selected `[part="tab"]`. State
hooks: inline `var()` fallbacks at the point of use rather than `:host` declarations, so either can
be set on the element _or on any ancestor_. The selected text color also holds under hover and
press, where every tab shows a fill wash; a consumer's own `::part(tab)` rule wins over all of
these, as outer `::part()` rules always do. Under forced colors only the selected tab keeps a
`Highlight` underline. They exist because
`::part(tab)[aria-selected='true']` is invalid CSS — Shadow Parts forbids an attribute selector after
`::part()`. Left unset, rendering is unchanged.

**Optional peer deps:** none.

## `lr-claim-evidence`

When the focused claim disappears, focus moves to the active surviving claim, or to the region when none remain. `.strings` overrides reach the composed badges and empty state.

Controlled claim-by-claim grounding audit relating `GroundedClaim[]` to complete `Citation[]`
records. Dangling citation ids are ignored rather than rendered as invented evidence.

**Properties:** `claims: GroundedClaim[] = []` and `citations: Citation[] = []` (attribute: false);
`selectedClaimId: string = ''` (attribute `selected-claim-id`, the claim marked `aria-pressed` and
`claim-selected`; every claim's evidence renders regardless); `label?: string` (fallback name for
the overall claim region; omission uses the localized default and an explicit empty string clears
it; a non-empty host `aria-label` makes the host the sole overall owner, while an explicitly empty
host label stays empty on the region).
`GroundedClaim = { id, text, status, citationIds, answerRange?, confidence?, explanation? }`, with
`status: 'supported' | 'partially-supported' | 'unsupported' | 'contradicted'`. Claim confidence
is clamped to 0–1 for localized percent display. `Citation` is the shared AI citation record
(`id`, source/chunk ids, label, locator/ranges, quote, metadata).

Claims and citations are canonicalized independently by nonblank `id`. Malformed rows and later
duplicates are omitted first-wins before empty state, controlled selection, evidence lookup,
rendering, or events. An unrecognized runtime claim status renders as localized “Unknown” with
the neutral treatment instead of asserting that evidence is unsupported.

At most 500 claims render as `claim` rows; a `claims` array past that length renders a localized
`limit` notice after the list rather than mounting an unbounded number of rows.
Claim selection buttons share one Tab stop and move with ArrowUp/ArrowDown/Home/End; each claim's
evidence citation badges keep their own keyboard access.

- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller
  `xs`/`2xs`) tightens the `claim-trigger` padding and column gap, for dense evidence lists — the
  same convention as `lr-source-card`'s/`lr-entity-card`'s `size`. Purely a density knob: each
  claim's border and background stay. `m` (the default) and larger keep the full claim-trigger
  padding.
- `frame: LyraFrame = 'card'` (reflected) — container treatment, in the library-wide `frame`
  vocabulary (`'card' | 'plain'`). `'card'` (the default) keeps each claim's bordered, filled box;
  `'plain'` removes the border, background, and corner radius from every `claim` row, so claims
  nested inside an already-bordered container don't double the frame. `claim-trigger` keeps its
  padding and gap under `plain`, so the dense `size` tiers still tighten it.

**Events:** `lr-claim-select` (`{ claim }`), `lr-citation-select` (`{ citation }`) and
`lr-citation-open` (`{ citation }`). A nested `lr-citation-badge`'s activation and its distinct
`lr-citation-open` (double-click, or Space) are contained and translated to these two events, each
carrying the complete citation record.

**CSS parts:** `base`, `list`, `claim`, `claim-selected`, `claim-trigger`, `status`, `claim-text`,
`confidence`, `explanation`, `evidence`, `limit` (localized notice shown when `claims` exceeds the
500-claim render ceiling), `empty`.

**Themeable custom properties:** `--lr-claim-evidence-compact-padding` (default
`var(--lr-space-xs)`) — `[part='claim-trigger']`'s padding while `size` is `s` or smaller;
`--lr-claim-evidence-compact-gap` (default `var(--lr-space-xs)`) — the gap between
`[part='claim-trigger']`'s columns at that size. Both apply only in the dense tier.
Otherwise shared tokens only.

Selection is controlled: activation emits the complete claim but does not assign
`selectedClaimId`. Evidence preserves `citations` order and silently skips dangling ids.
**Slots:** none. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-claim-evidence.js";
```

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

## `lr-rag-eval-dashboard`

At most 500 metric controls render (the active metric is always one of them); a longer list adds a localized `metrics-limit` part notice. Latest metric cards are computed in one pass over the admitted runs. Removing the `chart-height` attribute restores `220px`. The trend chart's `lr-datum-activate`, `lr-point-activate` and `lr-category-activate` stay inside. When a focused run, metric or slice control, or the trend chart holding focus, disappears, focus moves to a surviving control (its own group first), or to the region. `.strings` overrides reach every composed child.

Controlled RAG evaluation overview with latest metric cards, per-metric trends, evaluation slices,
and run history. The host computes metrics and owns evaluation execution. Metric cards show
localized no-data text if no run in the current slice provides a finite measurement. The default
entry registers `lr-lite-chart`, `lr-stat`, and `lr-empty` lazily on first render of the state that
uses them; `updateComplete` waits for that registration and each child's first render. For
server-rendered child markup, import those child entries before rendering.

**Properties:** `metrics: LyraRagEvaluationMetric[] = []` and
`runs: LyraRagEvaluationRun[] = []`
(attribute: false); `metricId: string = ''` (attribute `metric-id`; the first metric is used when
unset, while an id that matches no metric selects none, renders no chart and shows the localized
`metric-unavailable` state); `slice: string = ''`;
`headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`, the run-history heading sits one
level below; `'none'` keeps the visible text without heading semantics); `label?: string` (visible heading and
fallback overall-region name; a non-empty host `aria-label` makes the host the sole overall owner,
while an explicitly empty host label stays empty on the region);
`withoutChart: boolean = false` (attribute `without-chart`, reflected — omits the trend chart);
`chartHeight: string = '220px'` (attribute `chart-height`).

`LyraRagEvaluationMetric = { id, label, category, format? }`, where category is
`'retrieval' | 'generation' | 'system' | custom-string` and format is `'number' | 'percent'`; a
percent value is a fraction shown as-is, so 1.5 reads 150% and -0.2 reads -20%, matching the chart.
`LyraRagEvaluationRun = { id, label, metrics: Record<string, number>; slice?, timestamp?, metadata? }`.
The bounded run-history buttons share one Tab stop and move with ArrowUp/ArrowDown/Home/End;
activation still emits the existing run events.

Metrics and runs are canonicalized independently by nonblank `id`. Malformed rows and later
duplicates are omitted first-wins before metric fallback, slice derivation/filtering, cards, charts,
history, counts, rendering, or actions. A metric row needs string `label` and `category` values; a
blank or non-string run `slice` adds no slice control.

At most the 500 most recent of the currently filtered runs (the array end is newest) render as
`run` buttons and feed the trend chart; a filtered set past that length renders a localized
`limit` notice after the run history rather than mounting an unbounded number of rows.
Input admission itself retains the newest bounded run tail and reports any earlier loss in
`input-limit`. Latest metric cards still consider every admitted filtered run, including a finite
metric outside the 500-row history window. Slice controls are capped at 500 including All: at most
499 named slices, reserving the selected slice when it exists. `slices-limit` reports the displayed
and full admitted slice counts. Run, metric, and slice projections are reused across presentation
updates; localized formatting remains live. Initial and reconnect omission notes are quiet;
later changed omissions are politely announced.

**Events:** `lr-metric-change-request` (`{ metricId }`), `lr-slice-change-request` (`{ slice }`) and
`lr-run-activate` (frozen `{ runId, run }`). All are controlled intents; the component does not mutate the
corresponding selection properties.

**CSS parts:** `base`, `heading`, `slices`, `slice`, `slice-selected`, `metrics`, `metric`,
`metric-selected`, `metric-category` (the caller-supplied category rendered visibly on each metric),
`chart`, `metric-unavailable` (an unmatched controlled `metricId`), `runs`, `runs-heading`, `run`,
`limit` (localized notice that only the most recent 500
filtered runs are shown), `metrics-limit` (localized notice that only the first 500 metric controls
are shown), `input-limit`, `slices-limit`, `empty`.

**Themeable custom properties:** `--lr-rag-eval-dashboard-selected-border-color` (default
`var(--lr-color-brand)`) — border color shared by the controlled active slice and metric.

All numbers use `effectiveLocale`. The chart is built from the
filtered run order; the host computes every metric and owns evaluation execution.
**Slots:** none. **Optional peer deps:** none.

```ts
import "@aceshooting/lyra-ui/components/lr-rag-eval-dashboard.js";
```

**Pointer-state tokens:** `--lr-rag-eval-dashboard-item-hover-bg` (default `var(--lr-color-surface-raised)`) and `--lr-rag-eval-dashboard-item-active-bg` for the slice, metric and run buttons.

## `lr-research-progress`

The default `limit` notice says that some earlier steps are not shown, without a count; an override of `researchProgressLimit` still receives `{count}`.

The shared `--lr-progress-track-color`, `--lr-progress-track-radius`, `--lr-progress-indicator-color`, and `--lr-progress-indicator-variant-color` hooks control the progress track and indicator.

`lr-research-progress` presents a read-only ordered list of host-owned research steps and an
aggregate completion progressbar. Each step has a stable `id`, visible `label`, optional
`description`. It retains native progress and list markup so a small progress display need not
load full control components. Its track and fill honor `--lr-progress-track-color`,
`--lr-progress-track-radius`, and `--lr-progress-indicator-color`; percentage formatting shares the
progress controls’ locale behavior. Shared row styling and status helpers keep its presentation aligned
with neighboring agent-work lists. Each step also has a
`status` of `pending`, `running`, `completed`, `failed`, or `incomplete` (a step that stopped
without finishing, such as a cancelled run; it shows the localized `statusIncomplete` text and is not
counted as completed; `cancelled` maps to this state), and an optional
nonnegative finite `sources` count. Source counts are displayed as supplied. The
shared success spellings `success`, `done`, and `complete` map to `completed`, and `error` maps to
`failed`. An unrecognized status renders as localized neutral “Unknown” rather than dropping the
step. The component keeps its research-specific status wording and `.strings` overrides. The
component does not search or infer state. Assign a new `.steps` array after host updates. The
component snapshots collection data, omits blank or duplicate identities after the first valid
record, and renders at most 100 steps: running and failed steps always stay, the newest others fill the rest, and a `role="note"` limit notice reports the cut. An assignment over the shared collection limits keeps its newest steps, and the same notice reports that loss. `label` sets the visible group heading and names the group
unless a non-empty host `aria-label` owns it; the progressbar is always named from the label (the
localized default for an empty one). The `headingLevel` property and `heading-level` attribute
(`'2'` by default; `'none'` keeps the text without heading semantics) set the heading's level.
- `size: LyraSize = 'm'` (reflected) — density on the shared size scale. `s` (and the smaller `xs`/`2xs`) tightens the `base` padding; `m` and larger keep the full padding.
- `frame: LyraFrame = 'card'` (reflected) — container treatment. `'card'` keeps the panel's bordered box; `'plain'` removes the border, corner radius and padding from `base`, for use inside an already-bordered container.

**CSS parts:**

| Part | Purpose |
| --- | --- |
| `base` | Semantic group containing the progress and step list. |
| `label` | Visible group heading. |
| `progress` | Aggregate completion progressbar. |
| `progress-label` | Localized completion percentage. |
| `list` | Ordered list of research steps. |
| `step` | One host-supplied step, keyed by `data-step-id`. |
| `step-label` | Host-supplied step label. |
| `step-copy` | Step label and optional description. |
| `description` | Optional host-supplied step description. |
| `status` | Localized controlled status. |
| `sources` | Localized source count for a step. |
| `empty` | Empty state. |
| `limit` | Notice that more than 100 valid steps were supplied, or that the assignment lost steps. |

```ts
import '@aceshooting/lyra-ui/components/lr-research-progress.js';
import type { ResearchStep } from '@aceshooting/lyra-ui/components/retrieval/research-progress/research-progress.class.js';

const steps: ResearchStep[] = [
  { id: 'search', label: 'Search the library', status: 'completed', sources: 8 },
  { id: 'synthesize', label: 'Synthesize findings', status: 'running' },
];
element.steps = steps;
```

## Consumer integration notes

- **Explorer legend:** observe `lr-hidden-types-change` on
  `lr-knowledge-graph-explorer` for an accepted visibility change. A visibility proposal can be
  vetoed through `lr-visibility-change-request` on the nested legend or on a separately owned legend.
- **Projected records:** `lr-memory-panel` and `lr-claim-evidence` capture usable display/action
  fields when their collections are assigned. Unsafe or malformed branches are omitted while valid
  siblings remain; selected/action event details retain the original record where that identity is
  part of the public contract. Reassign a new collection to update the rendered projection.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-retrieval-chunk-inspector-chunk-inspector-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/chunk-inspector/chunk-inspector.class.js`.
  `LyraChunk {
    id: string;
    text: string;
    score: number;
    sourceId: string;
    title?: string;
    page?: string | number;
    anchor?: LyraChunkAnchor;
  }`

- **`components-retrieval-citation-badge-citation-badge-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/citation-badge/citation-badge.class.js`.
  `CitationActivateDetail {
    sourceId: string;
    index: number;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/citation-badge/citation-badge.class.js`.
  `CitationOpenDetail {
    sourceId: string;
    index: number;
    href?: string;
  }`

- **`components-retrieval-community-card-community-card-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/community-card/community-card.class.js`.
  `LyraCommunity {
    id: string;
    label: string;
    summary?: string;
    memberCount?: number;
  }`

- **`components-retrieval-embedding-explorer-embedding-explorer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/embedding-explorer/embedding-explorer.class.js`.
  `EmbeddingPoint {
    id: string;
    x: number;
    y: number;
    z?: number;
    label?: string;
    sourceId?: string;
    cluster?: string | number;
  }`

- **`components-retrieval-entity-card-entity-card-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/entity-card/entity-card.class.js`.
  `LyraEntity {
    id: string;
    label: string;
    type?: string;
    description?: string;
    properties?: Readonly<Record<string, string | number>>;
    degree?: number;
    communityId?: string;
  }`

- **`components-retrieval-entity-dossier-entity-dossier-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/entity-dossier/entity-dossier.class.js`.
  `LyraEntityDossierConfidence {
    readonly label: string;
    readonly value: string;
    readonly unit?: string;
    readonly variant?: LyraVariant;
    readonly exactValue?: string;
    readonly caption?: string;
    readonly rows?: readonly StatRow[];
  }`

- **`components-retrieval-graph-legend-graph-legend-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/graph-legend/graph-legend.class.js`.
  `LyraGraphLegendVisibilityDetail {
    hiddenTypes: string[];
  }`

- **`components-retrieval-graph-graph-loader-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3DragBehavior<ElementType extends Element, Datum> {
    on(type: 'start' | 'drag' | 'end', listener: (event: {
      active: number;
      x: number;
      y: number;
      sourceEvent?: unknown;
      subject?: Datum;
      container?: ElementType;
    }) => void): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ForceCenter {
    initialize?(nodes: D3SimulationNodeDatum[]): void;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ForceCollide<Node extends D3SimulationNodeDatum> {
    radius(value: number | ((node: Node) => number)): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ForceLink<Node extends D3SimulationNodeDatum, Link extends D3SimulationLinkDatum<Node>> {
    distance(value: number | ((link: Link) => number)): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ForceManyBody<Node extends D3SimulationNodeDatum> {
    strength(value: number | ((node: Node) => number)): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3Modules {
    forceSimulation<Node extends D3SimulationNodeDatum, Link extends D3SimulationLinkDatum<Node>>(nodes: Node[]): D3Simulation<Node, Link>;
    forceLink<Node extends D3SimulationNodeDatum, Link extends D3SimulationLinkDatum<Node>>(links: Link[]): D3ForceLink<Node, Link>;
    forceManyBody<Node extends D3SimulationNodeDatum>(): D3ForceManyBody<Node>;
    forceCenter(x?: number, y?: number): D3ForceCenter;
    forceCollide<Node extends D3SimulationNodeDatum>(): D3ForceCollide<Node>;
    drag<ElementType extends Element, Datum>(): D3DragBehavior<ElementType, Datum>;
    zoom<ElementType extends Element, Datum>(): D3ZoomBehavior<ElementType, Datum>;
    zoomIdentity: D3ZoomTransform;
    zoomTransform(node: Element): D3ZoomTransform;
    select<ElementType extends Element, Datum>(node: ElementType): D3Selection<ElementType, Datum>;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3Selection<ElementType extends Element, Datum> {
    call(behavior: unknown): this;
    node?(): ElementType | null;
    datum?(): Datum;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3Simulation<Node extends D3SimulationNodeDatum, Link extends D3SimulationLinkDatum<Node>> {
    force(name: string, force: D3ForceLink<Node, Link> | D3ForceManyBody<Node> | D3ForceCollide<Node> | D3ForceCenter): this;
    on(type: 'tick', listener: () => void): this;
    alphaTarget(value: number): this;
    restart(): this;
    stop(): this;
    alpha(): number;
    alpha(value: number): this;
    alphaMin(): number;
    tick(iterations?: number): this;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3SimulationLinkDatum<Node extends D3SimulationNodeDatum> {
    source: Node | string | number;
    target: Node | string | number;
    index?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3SimulationNodeDatum {
    index?: number;
    x?: number;
    y?: number;
    vx?: number;
    vy?: number;
    fx?: number | null;
    fy?: number | null;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ZoomBehavior<ElementType extends Element, Datum> {
    scaleExtent(extent: [number, number]): this;
    filter?(predicate: (event: { readonly type: string; readonly button?: number; readonly ctrlKey?: boolean }) => boolean): this;
    on(type: 'start' | 'end', listener: () => void): this;
    on(type: 'zoom', listener: (event: {
      transform: D3ZoomTransform;
    }) => void): this;
    transform(selection: D3Selection<ElementType, Datum>, transform: D3ZoomTransform): void;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `D3ZoomTransform {
    readonly k: number;
    readonly x: number;
    readonly y: number;
    translate(x: number, y: number): D3ZoomTransform;
    scale(k: number): D3ZoomTransform;
    toString(): string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `loadD3(): Promise<D3Modules | null>`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph-loader.js`.
  `loadD3Modules(importForce?: () => Promise<unknown>, importDrag?: () => Promise<unknown>, importZoom?: () => Promise<unknown>, importSelection?: () => Promise<unknown>): Promise<D3Modules | null>`

- **`components-retrieval-graph-graph-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/lr-graph.js`.
  `LyraGraphNodeRenderContext {
    readonly id: string;
    readonly index: number;
    readonly node?: Readonly<LyraGraphNode>;
  }`
  `LyraGraphNodeMesh {
    readonly positions: Float32Array;
    readonly normals: Float32Array;
    readonly color?: readonly [number, number, number, number];
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphPosition {
    readonly x: number;
    readonly y: number;
    readonly z: number;
  }`
  World coordinates in graph units; supplied through `LyraGraphNode.position` for the 3D view.
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphCamera {
    readonly yaw: number;
    readonly pitch: number;
    readonly distance: number;
    readonly target: LyraGraphPosition;
  }`
  Orbit angles use radians; `distance` and `target` use graph units. Camera property assignments
  are silent; `lr-camera-change` carries a copied immutable camera after camera actions.
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphCommunity {
    readonly id: string;
    readonly label?: string;
    readonly memberIds: readonly string[];
    readonly color?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphEdge {
    readonly id?: string;
    readonly source: string;
    readonly target: string;
    readonly width?: number;
    readonly curvature?: number;
    readonly label?: string;
    readonly accessibleLabel?: string;
    readonly description?: string;
    readonly directed?: boolean;
    readonly color?: string;
    readonly dash?: readonly number[];
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraGraphNode {
    readonly id: string;
    readonly position?: LyraGraphPosition;
    readonly label?: string;
    readonly accessibleLabel?: string;
    readonly description?: string;
    readonly radius?: number;
    readonly color?: string;
    readonly type?: string;
    readonly expandable?: boolean;
    readonly communityId?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`.
  `LyraScoreThresholds {
    readonly high: number;
    readonly medium: number;
  }`

- **`components-retrieval-ingestion-queue-ingestion-queue-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionCancelEventDetail extends CancelEventDetail {
    itemId: string;
    // Inherited from CancelEventDetail.
    reason?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionQueueItem {
    id: string;
    document: DocumentRef;
    stage: IngestionStage;
    progress?: number;
    chunkCount?: number;
    embeddedChunkCount?: number;
    attempts?: number;
    error?: string;
    customStage?: IngestionQueueStagePresentation;
    actions?: readonly IngestionQueueAction[];
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionQueueStagePresentation {
    readonly id: string;
    readonly label: string;
    readonly variant?: LyraVariant;
    readonly showProgress?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionQueueAction =
    | { readonly type: 'retry' | 'cancel'; readonly disabled?: boolean }
    | { readonly type: 'custom'; readonly id: string; readonly label: string; readonly disabled?: boolean }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionItemActionEventDetail {
    readonly itemId: string;
    readonly actionId: string;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionQueueSourceQuery {
    readonly [key: string]: never;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `IngestionRetryEventDetail extends RetryEventDetail {
    itemId: string;
    // Inherited from RetryEventDetail.
    attempt: number;
    messageId?: string;
  }`

- **`components-retrieval-knowledge-base-knowledge-base-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/knowledge-base/knowledge-base.class.js`.
  `KnowledgeSource {
    id: string;
    name: string;
    type?: string;
    syncStatus: KnowledgeSourceSyncStatus;
    indexingHealth?: KnowledgeSourceIndexingHealth;
    permission?: KnowledgeSourcePermission;
    documentCount?: number;
    lastSyncedAt?: Date | string;
    errorMessage?: string;
  }`

- **`components-retrieval-memory-panel-memory-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js`.
  `LyraMemoryAddDetail {
    memory: LyraMemoryItem;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js`.
  `LyraMemoryExpandDetail {
    memoryId: string;
    scope: MemoryScope;
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js`.
  `LyraMemoryItem {
    id: string;
    text: string;
    confidence?: number;
    provenance?: LyraProvenance;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/memory-panel/memory-panel.class.js`.
  `LyraMemoryRemoveDetail {
    memoryId: string;
    scope: MemoryScope;
  }`

- **`components-retrieval-mind-map-mind-map-layout-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/mind-map/mind-map.class.js`.
  `LyraTopic {
    id: string;
    label: string;
    children?: readonly LyraTopic[];
  }`

- **`components-retrieval-neighbor-list-neighbor-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/neighbor-list/neighbor-list.class.js`.
  `LyraNeighborRow {
    relation: string;
    direction: 'in' | 'out' | 'both';
    node: LyraEntity;
  }`

- **`components-retrieval-node-palette-node-palette-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/node-palette/node-palette.class.js`.
  `LyraPaletteItem {
    type: string;
    label: string;
    description?: string | undefined;
    category?: string | undefined;
    keywords?: string[] | undefined;
    icon?: unknown;
    disabled?: boolean | undefined;
  }`

- **`components-retrieval-provenance-panel-provenance-panel-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/provenance-panel/provenance-panel.class.js`.
  `LyraProvenance {
    readonly entities?: readonly LyraEntity[];
    readonly relationships?: readonly Readonly<{
      path: readonly LyraPathElement[];
    }>[];
    readonly communities?: readonly LyraCommunity[];
    readonly chunks?: readonly LyraChunk[];
  }`

- **`components-retrieval-rag-answer-rag-answer-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/rag-answer/rag-answer.class.js`.
  `LyraRagCitationSelectDetail extends CitationSelectEventDetail {
    section: 'answer' | 'grounding';
    action: 'activate' | 'open';
    // Inherited from CitationSelectEventDetail.
    citation: Citation;
  }`

- **`components-retrieval-rag-eval-dashboard-rag-eval-dashboard-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/rag-eval-dashboard/rag-eval-dashboard.class.js`.
  `LyraRagEvaluationMetric {
    id: string;
    label: string;
    category: LyraRagEvaluationMetricCategory;
    format?: LyraRagEvaluationMetricFormat;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/rag-eval-dashboard/rag-eval-dashboard.class.js`.
  `LyraRagEvaluationRun {
    id: string;
    label: string;
    metrics: Record<string, number>;
    slice?: string;
    timestamp?: string;
    metadata?: Record<string, unknown>;
  }`

- **`components-retrieval-retrieval-compare-retrieval-compare-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-compare/retrieval-compare.class.js`.
  `RetrievalComparisonSet {
    id: string;
    label: string;
    chunks: RetrievalChunk[];
  }`

- **`components-retrieval-retrieval-results-retrieval-results-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-results/retrieval-results.class.js`.
  `RetrievalResultsSelectDetail {
    chunkIds: string[];
    chunks: RetrievalChunk[];
  }`

- **`components-retrieval-retrieval-search-retrieval-search-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-search/retrieval-search.class.js`.
  `RetrievalFiltersChangeDetail {
    filters: Record<string, unknown>;
    scope: string[];
  }`

- **`components-retrieval-retrieval-trace-retrieval-trace-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-trace/retrieval-trace.class.js`.
  `RetrievalStageEvidence {
    text?: string;
    chunks?: RetrievalChunk[];
    metadata?: Record<string, unknown>;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/retrieval-trace/retrieval-trace.class.js`.
  `RetrievalStage {
    id: string;
    kind: RetrievalStageKind;
    label?: string;
    startMs: number;
    endMs?: number;
    status: 'pending' | 'running' | 'success' | 'error' | 'denied' | 'incomplete' | 'unknown';
    detail?: string;
    evidence?: RetrievalStageEvidence;
  }`

- **`components-retrieval-source-card-source-card-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/source-card/source-card.class.js`.
  `SourceCardExpandDetail {
    sourceId: string;
    expanded: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/retrieval/source-card/source-card.class.js`.
  `SourceCardOpenDetail {
    sourceId: string;
    href?: string;
  }`

- **`components-retrieval-source-list-source-list-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/source-list/source-list.class.js`.
  `SourceListToggleDetail {
    expanded: boolean;
    itemId?: string;
  }`

- **`components-retrieval-source-picker-source-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/retrieval/source-picker/source-picker.class.js`.
  `LyraSourceEntry {
    id: string;
    label: string;
    mimeType?: string;
    name?: string;
    children?: readonly LyraSourceEntry[];
  }`

- **`optional-renderer-column-contracts`** — Shared fallback event data and immutable typed-column inputs.
  Import these interfaces with `import type` from `@aceshooting/lyra-ui`; importing types does not
  load a renderer. `LyraPointColumns` is also exported by
  `@aceshooting/lyra-ui/components/lr-embedding-explorer.js`.
  `Engine3dFallbackDetail {
    readonly from: Engine3dRenderer;
    readonly to: Engine3dRenderer;
    readonly reason: Engine3dFallbackReason;
  }`
  `Engine3dRenderer` is `'webgl' | 'builtin' | 'list'`; `Engine3dFallbackReason` is
  `'unavailable' | 'unsupported' | 'context-lost' | 'error'`.
  `LyraGraphColumns {
    readonly ids: readonly string[];
    readonly x?: Float32Array;
    readonly y?: Float32Array;
    readonly z?: Float32Array;
    readonly size?: Float32Array;
    readonly category?: Uint16Array;
    readonly categories?: readonly string[];
    readonly labels?: readonly string[];
    readonly source: Uint32Array;
    readonly target: Uint32Array;
    readonly edgeCategory?: Uint16Array;
    readonly edgeCurvature?: Float32Array;
  }`
  `LyraPointColumns {
    readonly ids: readonly string[];
    readonly x: Float32Array;
    readonly y: Float32Array;
    readonly z?: Float32Array;
    readonly cluster?: Uint16Array;
    readonly clusters?: readonly string[];
    readonly labels?: readonly string[];
  }`
  Publish column changes by assigning a new immutable column object. Row-aligned columns share
  identities; graph source/target columns index node rows. SharedArrayBuffer-backed columns are
  unsupported by the optional WebGL engines. Input admission limits do not promise rendering throughput.
