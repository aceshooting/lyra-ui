# WebGL 3D views (`@aceshooting/lyra-3d`)

The companion, its engines and the component integrations have shipped; the
[package README](../../packages/lyra-3d/README.md) documents the entry points and the engine contract.
This page keeps the boundaries, the targets and the open work.

Real-GPU measurements met the 10k-node/30k-edge, 100k-point and 1M-point rendering targets on the
measured hardware and scenes. The recorded heap figures exclude worker, native and GPU allocations.

## Objective and boundaries

Add GPU-rendered views in an optional companion that only the applications using them install. The
model is `lr-map`: the tag stays in Lyra UI and its engine loads on demand from an optional companion.

- `@aceshooting/lyra-3d` holds WebGL engines only, one
  [entry point](../../packages/lyra-3d/README.md#entry-points) per engine, so an application loads only
  what it uses.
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
- Maps: `lr-map` already renders with WebGL through `@aceshooting/lyra-map`. Only
  [georeferenced models](geospatial-scenes.md#p1) use this package.

## Decisions the components rely on

- A canvas cannot switch between WebGL and 2D contexts, so a fallback renders a fresh canvas. Camera
  values keep the `lr-graph` convention, so a camera survives the fall back to Canvas 3D.
- Items are indices into component-owned order; the component maps ids, resolves tokens and passes
  plain values, so engines never read Lyra UI styles or internals.
- Engines mount on first visibility and are disposed on disconnect (WebGL context budget).
- The `engine` property (`'builtin' | 'webgl'`, default `'builtin'`) is the opt-in; `renderer` keeps its
  2D meaning.
- `lr-model-viewer` has no built-in renderer, so it always loads its engine and falls back to its text
  alternative and download link. `lr-map`'s `engine` stays a strict choice; these components treat
  `webgl` as a preference with a fallback.
- Large graphs and point sets use the typed-column input, which has its own ceiling; the limits of
  `nodes`, `edges` and `points` stay unchanged.

## Targets and budgets

- Graph: 10k nodes and 30k edges at 60 fps on the reference hardware; 100k nodes later.
- Points: 100k points at 60 fps on the reference hardware.
- Model viewer: models up to the documented byte ceiling load progressively without blocking input.
- Three.js never reachable from any Lyra UI entry point; the size gates enforce it per entry point.
  Numeric limits live in the executable budget configuration, not here.
- Initial render, layout convergence, interaction latency and retained memory measured per the
  roadmap's performance gates, with raw results and variability kept. Headless CI renders WebGL in
  software unless a GPU configuration is proven, so frame-rate targets also need real-GPU runs.

## Open work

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
