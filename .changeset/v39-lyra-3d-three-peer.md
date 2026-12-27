---
'@aceshooting/lyra-3d': major
---

Moved `three` (`>=0.188.0 <1`) from `dependencies` to an optional peer dependency (`peerDependencies` and `peerDependenciesMeta.three.optional: true`).

- Applications using only the zero-Three entries (`@aceshooting/lyra-3d/graph-gl2`, `@aceshooting/lyra-3d/graph-layout`, `@aceshooting/lyra-3d/xr`) no longer install `three`.
- Applications opting into Three.js-backed entries (`@aceshooting/lyra-3d/core`, `@aceshooting/lyra-3d/graph`, `@aceshooting/lyra-3d/points`, `@aceshooting/lyra-3d/panorama`, `@aceshooting/lyra-3d/model`, `@aceshooting/lyra-3d/map`) must install `three` (`>=0.188.0 <1`) alongside `@aceshooting/lyra-3d`.
- If you use `<lr-graph>` or `<lr-knowledge-graph-explorer>` with this package but without `three`, mark `three` as external in your bundler, for example `external: ['three']` in esbuild. Custom node meshes and glow then fall back to the built-in drawing.

Also changed in `@aceshooting/lyra-3d/graph-gl2`:

- **Breaking:** the class `Gl2LabelGrid` and the type `Gl2LabelCandidate` are no longer exported; they were internals of the label layout.
- **Breaking:** the wheel no longer zooms the graph by default. Pass `wheelZoom` to `createEngine()` or `createGraphGl2Engine()` (the new type `GraphGl2EngineOptions`); it receives the wheel event and returns true to zoom and keep the page from scrolling.
- **Breaking:** `GraphGl2Data` has no `pinned` field, and of the layout options only `seed`. Pin nodes with `setPins()`.
- **Breaking:** `GraphGl2Data` and `GraphGl2Appearance` have no `edgeLabels`, `withEdgeLabels`, `edgeLabelMinZoom`, `particlesPerEdge` and `particleSpeed` fields. This engine never drew edge labels or particles, so delete them; `@aceshooting/lyra-3d/graph` has the engine that does.
- The item under a pointer that comes to rest is always reported, also while earlier lookups are still running.
- A repeated `webglcontextrestored` event, or an engine disposed inside `wheelZoom`, no longer leaks GPU objects or a timer.
- Hits follow a new `pointSize` or `lineWidth` from `setStyle()` at once.

Changed in `@aceshooting/lyra-3d/panorama`:

- **Breaking:** a camera must be a plain object. An instance of a class with getters counts as the default view; pass `{ yaw: view.yaw, pitch: view.pitch, fieldOfView: view.fieldOfView }`.
