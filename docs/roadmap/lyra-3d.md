# WebGL 3D views (`@aceshooting/lyra-3d`)

Status (2026-10-25): the shared foundation, four companion engines and component integrations
are implemented, including graph and point views, 360° image/video modes, the model viewer and
its document-viewer integration. Integrated browser, package and fallback checks have passed on
previous candidates. Real-GPU measurements on an integrated candidate met the 10k-node/30k-edge,
100k-point and 1M-point rendering targets. Additional initial-render, graph-convergence,
input-to-draw and retained main-isolate heap observations are recorded for the 10k-node/30k-edge
and 100k-point workloads. These results describe the measured hardware and scenes; the heap
measurements exclude worker, native and GPU allocations. Version 1.0.0 was published with
[Lyra UI 30.0.0](https://github.com/aceshooting/lyra-ui/releases/tag/lyra-ui%4030.0.0) from commit
`578919f6a61a31612a0382c02cbae84202466837`, following versioned release qualification. Later
changes need their own qualification. The optional WebGL views retain their documented built-in
or text alternatives.

Curved edges, DAG layouts, custom node bodies, optional glow, map placement and initial
`@aceshooting/lyra-3d/xr` support (`prepareXrPresentation()`) shipped in `lyra-3d` 1.2.x; earlier
1.0.0–1.1.0 delivery records are [archived](../archive/roadmap/lyra-3d.md).

## Objective and boundaries

Add GPU-rendered views in an optional companion that only the applications using them install. The
model is `lr-map`: the tag stays in Lyra UI and its engine loads on demand from an optional companion.

- `@aceshooting/lyra-3d` holds WebGL engines only, one entry point per engine, so an application
  loads only what it uses:

  | Entry point | Used by |
  |---|---|
  | `@aceshooting/lyra-3d/graph` | `lr-graph`, `lr-knowledge-graph-explorer` (3D force graph) |
  | `@aceshooting/lyra-3d/points` | `lr-embedding-explorer`, the 3D scatter chart, point-cloud files |
  | `@aceshooting/lyra-3d/panorama` | `lr-image-viewer` (360° photos), `lr-video` (360° video) |
  | `@aceshooting/lyra-3d/model` | `lr-model-viewer` (glTF/GLB, STL, OBJ, PLY, XYZ, PCD) |

  Three.js and all 3D code live there and are never reachable from any Lyra UI entry point.
- Components stay Lyra UI tags. An application opts in per element; the component then loads the
  engine on demand. Without the opt-in nothing changes and nothing new is downloaded.
- Selection, events, getters, the keyboard model, localization, accessibility, loading and error
  states and the list or text fallback keep one implementation in the component; engines only
  render, lay out and pick.
- Fallback chain: the WebGL engine, then the component's built-in renderer where one exists (Canvas
  3D for `lr-graph`, the SVG scatter for `lr-embedding-explorer`, the flat image or video), then the
  list or text alternative. A missing companion, missing WebGL or a lost context falls back the same
  way, with a localized notice.
- Clean-room: behavior-only reference to existing open-source 3D libraries; no dependency on their
  wrapper packages and no copied source.

Not in scope:

- Moving the existing graph, flow-canvas and mind-map code out of Lyra UI. An earlier version of
  this plan proposed it; it is withdrawn. Those engines already load on demand, so a move would not
  reduce any application's download, while every graph, flow and mind-map user would face a
  migration.
- 3D bar and pie charts (perspective distorts the values they encode), volume rendering, and AR/VR beyond the optional immersive 3D points presentation.
- Maps: `lr-map` already renders with WebGL through `@aceshooting/lyra-map`; see
  [map-adoption.md](map-adoption.md).

## Engine contract

One small interface shared by every entry point; per-engine data and camera types:

- `mount(container, host)`: the engine owns its own canvas inside a container the component owns
  (a canvas cannot switch between WebGL and 2D contexts, so a fallback renders a fresh canvas).
- `setData(data, revision)`, `setStyle(style)`, `setCamera(camera)`, `resize(w, h)`, `dispose()`;
  optional `setState` (selected, dimmed, hover, focus), `fit`, `focus`, `pick`, `project`,
  `positionOf`.
- The engine reports back through the host: `hover`, `pick`, `camera` (at most once per frame),
  `progress` (file loads) and `lost` (context loss or error, which moves down the fallback chain).
  The component turns these into its existing events.
- Items are indices into component-owned order; the component maps ids once per model.
- The component resolves tokens through computed style and passes plain values (colors, palette,
  sizes, font, device pixel ratio, reduced motion, forced colors), so engines never read Lyra UI
  styles or internals.
- The component validates the loaded module (a `contract` version and required methods) before use,
  as `lr-map` does, through the shared optional-peer loader, which allows a retry after a failed load.
- Mount lazily on first visibility; dispose on disconnect (WebGL context budget).
- Camera values keep the existing `lr-graph` convention, so a camera round-trips when the chain
  falls back from WebGL to Canvas 3D.

## Opt-in

A new `engine` property (`'builtin' | 'webgl'`, default `'builtin'`) on each component that gains a
WebGL engine, normalized like `view` and switchable while connected. `renderer` keeps its 2D meaning.
`lr-model-viewer` has no built-in renderer, so it always loads its engine and falls back to its text
alternative and download link. `lr-map`'s `engine` stays a strict choice; these components treat
`webgl` as a preference with a fallback, and the docs say so.

## Large data input

The shared public-collection snapshot admits at most 10,000 array entries and 50,000 nested values,
which cannot carry 30k edges or 100k points. Phase 0 adds a documented large-data input for the
WebGL views: typed columns (ids, coordinates, sizes, categories, edge index pairs) admitted without
per-item object snapshots, with an explicit ceiling, validation and the same events reporting ids.
The existing `nodes`, `edges` and `points` properties and their limits stay unchanged.

## Versioning

- `@aceshooting/lyra-3d` versions independently of the fixed `lyra-ui`/`lyra-ide`/
  `lyra-translations` group, like `@aceshooting/lyra-map`, and declares the Lyra UI range it
  supports. Lyra UI lists it as an optional peer.
- Every opt-in and the new `lr-model-viewer` are additive; they ship in 30.0.0 together with the
  release's breaking changes.
- A new npm package uses the protected first-publication bootstrap. After it exists on npm,
  configure its trusted publisher for subsequent releases.

## Targets and budgets

- Graph: 10k nodes and 30k edges at 60 fps on the reference hardware; 100k nodes later.
- Points: 100k points at 60 fps on the reference hardware.
- Model viewer: models up to the documented byte ceiling load progressively without blocking input.
- Three.js never reachable from any Lyra UI entry point; the size gates enforce it per entry point.
  Numeric limits live in the executable budget configuration, not here.
- Initial render, layout convergence, interaction latency and retained memory measured per the
  roadmap's performance gates, with raw results and variability kept. Headless CI renders WebGL in
  software unless a GPU configuration is proven, so frame-rate targets also need real-GPU runs.

## Delivery sequence

Each phase requires its own public contract, JSDoc, `llms/` documentation, stories, manifest and
editor data, and three-engine tests (Chromium, Firefox, WebKit). Accessibility, localization and RTL
apply from the first interactive increment. Phases 0 to 6 ship together as lyra-ui 30.0.0 with
lyra-3d 1.0.0.

Phases 0 to 6 (specification, foundation, graph, points, panorama, model viewer and release
qualification) are complete; their checklists are [archived](../archive/roadmap/lyra-3d.md#delivery-phases-100).

### Later (lyra-3d 2.x)

- [ ] 100k graph nodes with progressive layout and a real-GPU performance gate. The groundwork is
  `packages/lyra-3d/src/graph/presentation-work.ts` and `graph/presentation-roots.ts`: they prepare a
  complete replacement graph in bounded steps, then swap it in at once. No entry reaches them yet. Next:
  connect them to `graph/engine.ts`, then measure. Split `presentation-work.ts` as part of that work.
- [ ] [Georeferenced models on `lr-map`](geospatial-scenes.md#p1), built on `packages/lyra-3d/src/map/`.
- [ ] Expand optional WebXR presentation beyond unlabeled 3D points, only on demand and separately
  qualified.

## Risks

- WebGL context loss, driver variance and WebKit differences; mitigated by the fallback chain.
- Worker and bundler configuration burden for consumers, as with the map companion.
- Accessibility regression if engines leak into selection or keyboard handling; the contract keeps
  those in the components.
- Untrusted model files: parser hardening, byte ceilings and no external resource loading.
- Dependency licensing and size of Three.js and its loaders; verify each exact dependency and notice.
- Headless CI renders WebGL in software, so frame-rate targets need measurement on real GPU hardware.
