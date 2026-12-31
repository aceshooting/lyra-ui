<!-- GENERATED from llms/retrieval/lr-graph.md -->

# `lr-graph`

- **Import** `import '@aceshooting/lyra-ui/components/lr-graph.js';` (stable alias, registers tag)
- **Class** `LyraGraph`, unregistered from `@aceshooting/lyra-ui/components/retrieval/graph/graph.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** `d3-drag`, `d3-force`, `d3-selection`, `d3-zoom`; `@aceshooting/lyra-3d` only for extra features — see `llms/peers.md`
- **Themeable via** 44 parts, 18 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `focus-halo`: `--lr-graph-focus-halo-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-graph`

Both SVG and canvas expose up to 200 entries in the screen-reader data list. Source pagination registers when the navigator first renders. For server-rendered pager markup, import the pagination entry before rendering. Set `--lr-graph-spatial-control-hover-bg` to customize the hovered control background.

**Optional WebGL engine:** `engine: Engine3dPreference = 'builtin'` accepts `'builtin'`
or `'webgl'`; invalid values normalize to `'builtin'`. The 3D view lazily requests
`@aceshooting/lyra-3d/graph-gl2` when WebGL is selected, or `@aceshooting/lyra-3d/graph`, which needs
`three`, for custom node meshes or glow; 2D ignores this preference. Failure falls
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
[shared graph-source protocol](../shared/events-and-types.md). Record keys are `node:<id>` or
`edge:<id>`, and source edges require explicit IDs. Reassign the source, even the same object,
or call `requestUpdate()` to refresh. The global record navigator remains available beside a
bounded diagram of at most 500 nodes and 1,000 edges, with up to 32 reserved active/focused keys.
Provider totals describe the complete source; scene coverage is disclosed separately, and
`fit()` frames only the current scene.

`sourcePageNumber: number = 1` (attribute `source-page-number`) is the one-based global record page;
`sourcePageSize: number = 100` (attribute `source-page-size`) normalizes to 1–500, and changing
its effective size returns to page 1. Readonly `sourceTotal: number | null` reports the exact
active node/edge query total after a successful current response, or `0` for an empty composed
filter; otherwise `null` without a current response.
`revealSourceKey(key: string): Promise<boolean>` clears query filters, uses provider `locate`,
and reveals and focuses a canonical row without selecting or activating it. It returns false
when the source/key is invalid or absent, the target row cannot be found after paging, or work
is superseded.

Spatial rendering and layered layout load only when selected. After changing `view` to a spatial
view or selecting `layout="layered"`, await `updateComplete` to include that module's loading;
the existing asynchronous d3 data-readiness contract is unchanged. Node and edge snapshots retain
at most 10,000 nodes and 20,000 edges, and 160,000 nested values each, so richer records can reach the
nested-value ceiling earlier. The visible limit notice reports retained and source counts. Narrow
or aggregate data before binding when the complete graph exceeds admission.

**Spatial view:** `view: LyraGraphView = '2d'` accepts `'2d' | '3d' | 'list'`. Invalid runtime
values normalize to `'2d'`. The default retains the existing 2D SVG/canvas behavior and adds no
controls. Spatial/list mode adds a toolbar with 3D/List, fit, orbit and zoom controls. All items
remain reachable in the visible list, 200 per page, with Previous/Next controls; this is pagination,
not truncation. If canvas creation fails or the 3D drawing code cannot load, the component displays and announces a localized error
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

Drag to orbit; Shift-drag pans. Wheel zoom is active only while the 3D surface has focus or an active
gesture and zooms toward the pointer on the target plane in both the built-in Canvas and WebGL
renderers (respecting `minZoom`/`maxZoom` limits without sideways drift). With canvas focus, arrows
orbit (horizontal keys honor RTL), Shift-arrows pan, +/- zoom toward the center, and Home fits.
Native toolbar buttons and programmatic camera calls also keep zooming toward the center. Node
activation, expansion,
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

The 3D surface always keeps at least half of the host's block size, also in a small host such as 320 by
240 px. The toolbar and the text around the surface (instructions and notices) share the rest and scroll
when they do not fit; below `20rem` of block size the toolbar is one scrolling row. Every control stays
reachable by Tab and touch at its normal hit area. A host with an automatic block size uses `24rem` in 3D.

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
  as a short, dashed, non-interactive stub off `source`'s own position, with either renderer
  (as `[part='link'][data-dangling]`, `aria-hidden="true"`, in SVG) rather than being silently dropped — e.g. for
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
  (non-dangling) edge's `label` as visible text (SVG `[part="link-label"]`, or canvas text) at the segment midpoint.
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
- `layout: 'force' | 'layered' | 'preset' = 'force'` — `'force'` runs the `d3-force` simulation described
  throughout this section, unchanged. `'layered'` swaps in a deterministic Sugiyama-lite layered
  layout instead (longest-path layering, barycenter crossing reduction, cycle-safe — back edges are
  reversed only for layering, never mutating caller data): after the layout module loads, positions
  are computed synchronously with no settle animation, sized from each node's own radius and spaced by `edgeDistance` (the
  layer gap) and a fixed 12px in-layer gap. `'preset'` places nodes directly at their caller-supplied
  `x`/`y` coordinates without importing `d3-force` or `d3-drag` (loading only `d3-zoom` and
  `d3-selection`), enabling instant 2D rendering of pre-computed large graphs. Node drag is disabled in `'layered'` and `'preset'` modes (dragging would fight
  a computed or caller-owned layout) and `chargeStrength` becomes a documented no-op; pan/zoom, keyboard roving,
  `focusNode()`/`fit()`, hulls, edge labels, and `hiddenTypes` filtering all work identically to
  force mode. Switching `layout` at runtime repositions every node without a tween. The layering
  algorithm itself lives in the standalone, dependency-free `layeredLayout()` export
  (`@aceshooting/lyra-ui/utilities/layered-layout.js`), reusable by any other layered-diagram consumer
- `renderer: 'svg' | 'canvas' = 'svg'` — a removed or unsupported value resolves to `'svg'`, as an
  unsupported `fitTo` resolves to `'none'`, `selectionMode` to `'none'`, and `nodeLabels` to unset.
  `'canvas'` swaps the per-node/per-link SVG DOM for a single
  DPR-aware `<canvas>`; every event/method/property behaves identically to `'svg'`, with hit-testing
  resolved via an offscreen color-picking canvas instead of DOM event targets, and confirmed against
  the geometry of the item found. Trade-offs: no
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
the optional `d3-force`/`d3-drag`/`d3-zoom`/`d3-selection` peers or the graph's own code fail to load; that transition is
announced through a shared assertive light-DOM region — distinct from the empty state, which means
the code loaded fine but `nodes` is empty),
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
`source-status` (loading, unavailable-record or error text), `load-error` (shown while the code of
the page controls cannot be loaded), and `source-coverage` (full-source totals and current diagram
coverage).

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
Under `renderer="canvas"` these six are resolved from computed style and cached until relevant
inputs change (there are no per-node elements to inherit them), so they must be set on or above
the `<lr-graph>` host itself.
The canvas repaints when inherited theme inputs change (including ancestor class/data attributes,
adopted stylesheets, and media-query theme transitions); a host does not need to reassign `nodes`
to make new token values visible.

**Optional peer deps:** `d3-force`, `d3-drag`, `d3-zoom`, `d3-selection` (all four required
together for `layout="force"`; `layout="preset"` loads only `d3-zoom` and `d3-selection`;
lazy-`import()`ed once per page, and a failed load is retried by the next graph). Each loaded
module is validated for the named callable capabilities the graph uses; a missing package or malformed
module fails closed through the localized `part="error"` alert. Code of the graph itself that cannot
load (offline, or a page older than the deployment) shows and announces "The graph view could not be
loaded." there instead, and the next graph update or reconnect tries it again. Install with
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
In multiple mode each list holds up to 10,000 distinct ids. At that limit Ctrl/Meta activation
still fires the activation event but skips a proposal that would add another id to the full list.
You can still remove a selection or replace it with a plain click.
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
to a node, or to fit the whole graph); `focusNode()` resolves once the tween settles, `fit()` returns nothing. `lr-viewport-change`
(`detail: { zoom, x, y }`, the live d3-zoom camera transform) fires at most once per animation frame,
coalescing every source that can move a rendered node's screen position — a pan/zoom gesture, a
`focusNode()`/`fit()` tween, and every simulation tick — so a consumer anchoring its own UI (e.g. a
details popover) to a node's `getBoundingClientRect()` can re-read it from this event instead of
polling its own `requestAnimationFrame` loop. The tween duration reads `--lr-transition-base` in
either CSS time unit (`180ms`, `0.3s`). A `fit()` whose nodes are all removed mid-tween stops, and a
`focusNode()` whose node is removed settles to `false` without moving the camera; a camera call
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
