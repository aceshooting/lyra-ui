---
'@aceshooting/lyra-3d': major
---

Moved `three` (`>=0.188.0 <1`) from `dependencies` to an optional peer dependency (`peerDependencies` and `peerDependenciesMeta.three.optional: true`).

- Applications using only the zero-Three entries (`@aceshooting/lyra-3d/graph-gl2`, `@aceshooting/lyra-3d/graph-layout`, `@aceshooting/lyra-3d/xr`) no longer install `three`.
- Applications opting into Three.js-backed entries (`@aceshooting/lyra-3d/core`, `@aceshooting/lyra-3d/graph`, `@aceshooting/lyra-3d/points`, `@aceshooting/lyra-3d/panorama`, `@aceshooting/lyra-3d/model`, `@aceshooting/lyra-3d/map`) must install `three` (`>=0.188.0 <1`) alongside `@aceshooting/lyra-3d`.
- If you use `<lr-graph>` or `<lr-knowledge-graph-explorer>` with this package but without `three`, mark `three` as external in your bundler, for example `external: ['three']` in esbuild. Custom node meshes and glow then fall back to the built-in drawing.

Also changed in `@aceshooting/lyra-3d/graph-gl2`:

- **Breaking:** the class `Gl2LabelGrid` and the type `Gl2LabelCandidate` are no longer exported; they were internals of the label layout.
- **Breaking:** `style` of `Gl2LabelDrawInput` is a `ResolvedLyra3dStyle`. Pass the result of `resolveLyra3dStyle()` from `@aceshooting/lyra-3d/core` to `Gl2LabelOverlay`.
- **Breaking:** the wheel no longer zooms the graph by default. Pass `wheelZoom` to `createEngine()` or `createGraphGl2Engine()` (the new type `GraphGl2EngineOptions`); it receives the wheel event and returns true to zoom and keep the page from scrolling.
- **Breaking:** `GraphGl2Data` has no `pinned` field, and of the layout options only `seed`. Pin nodes with `setPins()`.
- **Breaking:** `GraphGl2Data` and `GraphGl2Appearance` have no `edgeLabels`, `withEdgeLabels`, `edgeLabelMinZoom`, `particlesPerEdge` and `particleSpeed` fields. This engine never drew edge labels or particles, so delete them; `@aceshooting/lyra-3d/graph` has the engine that does.
- The item under a pointer that comes to rest is always reported, also while earlier lookups are still running.
- A repeated `webglcontextrestored` event, or an engine disposed inside `wheelZoom`, no longer leaks GPU objects or a timer.
- White nodes and edges are white. White, and other colors with full green and blue and at least half red, was drawn black or dark.
- An edge that passes behind the camera is drawn up to the camera, also when its other end is very far behind it. Before, it vanished or flipped.
- Hits follow a new `pointSize` or `lineWidth` from `setStyle()` at once.
- A pointer at rest is looked up again after new data, pins, size or style, so the reported hover is the item now under it.
- Arrows, dashes and line widths no longer depend on perspective or on other, curved edges, and arrows of curved edges end at their node.

Changed in `@aceshooting/lyra-3d/panorama`:

- **Breaking:** a camera must be a plain object. A field that is a getter or is inherited, as in many camera classes, counts as its default (yaw 0, pitch 0, field of view 75); pass `{ yaw: view.yaw, pitch: view.pitch, fieldOfView: view.fieldOfView }`.
