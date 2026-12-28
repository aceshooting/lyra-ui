---
'@aceshooting/lyra-3d': major
---

Moved `three` (`>=0.188.0 <1`) from `dependencies` to an optional peer dependency (`peerDependencies` and `peerDependenciesMeta.three.optional: true`).

- Applications using only the zero-Three entries (`@aceshooting/lyra-3d/graph-gl2`, `@aceshooting/lyra-3d/graph-layout`, `@aceshooting/lyra-3d/xr`) no longer install `three`.
- Applications opting into Three.js-backed entries (`@aceshooting/lyra-3d/core`, `@aceshooting/lyra-3d/graph`, `@aceshooting/lyra-3d/points`, `@aceshooting/lyra-3d/panorama`, `@aceshooting/lyra-3d/model`, `@aceshooting/lyra-3d/map`) must install `three` (`>=0.188.0 <1`) alongside `@aceshooting/lyra-3d`.
- If you use `<lr-graph>` or `<lr-knowledge-graph-explorer>` with this package but without `three`, mark `three` as external in your bundler, for example `external: ['three']` in esbuild. Custom node meshes and glow then fall back to the built-in drawing.

Also changed in `@aceshooting/lyra-3d/graph-gl2`:

- **Breaking:** the wheel no longer zooms the graph by default. Pass `wheelZoom` to `createEngine()` or `createGraphGl2Engine()` (the new type `GraphGl2EngineOptions`); it receives the wheel event and returns true to zoom and keep the page from scrolling.
- **Breaking:** `GraphGl2Data` has no `pinned` field, and of the layout options only `seed`. Pin nodes with `setPins()`.
- **Breaking:** `GraphGl2Data` and `GraphGl2Appearance` have no `edgeLabels`, `withEdgeLabels`, `edgeLabelMinZoom`, `particlesPerEdge` and `particleSpeed` fields. This engine never drew edge labels or particles, so delete them; `@aceshooting/lyra-3d/graph` has the engine that does.
- **Breaking:** `labels` needs one string per node, `''` for a node without a label. A list of another length, or more than 4,194,304 UTF-16 code units in total, throws a `RangeError`, and only the first 256 code units of a label are shown.
- **Breaking:** `spatialAppearance` has the new type `GraphGl2SpatialAppearance` without `nodeMeshes`, and a list with a mesh in it throws. This engine never drew custom meshes: remove the field, or use `@aceshooting/lyra-3d/graph`.
- Curved edges have the bow that `edgeCurvatures` describes, the same as in `/graph`. It was four times too flat and could point another way. `fit()` keeps curves in view.
- Self-loops are drawn and can be hit.
- The edge named by `state.focus` has the focus color and is two pixels wider.
- Selected and hovered edges are two pixels wider than their own width, as in `/graph`, also in graphs with thousands of edges. A selected edge was at least 3 pixels wide and a hovered one no wider than before.
- Dangling stubs have the shape they have in `/graph`: twice as long, toward the other vertical side, with dashes of 4 and gaps of 4.
- `edgeDashes` draws whole patterns, fractions and lengths above 255, not only the first two lengths.
- Translucent nodes and edges have their own opacity. Before, the page showed through an opaque background.
- `setCamera()`, `fit()` and `focus()` are no longer reported to the host when they follow a drag or a wheel turn within one frame.
- The item under a pointer that comes to rest is always reported, also while earlier lookups are still running.
- A repeated `webglcontextrestored` event, or an engine disposed inside `wheelZoom`, no longer leaks GPU objects or a timer.
- White nodes and edges are white. White, and other colors with full green and blue and at least half red, was drawn black or dark.
- An edge that passes behind the camera is drawn up to the camera, also when its other end is very far behind it. Before, it vanished or flipped.
- Hits follow a new `pointSize` or `lineWidth` from `setStyle()` at once.
- A pointer at rest is looked up again after new data, pins, size or style, so the reported hover is the item now under it.
- Arrows, dashes and line widths no longer depend on perspective or on other, curved edges, and arrows of curved edges end at their node.

Changed in all engines that orbit:

- Dragging the view or a node up and down follows the pointer when the camera is tilted. It stood still at 45 degrees and ran backwards beyond.
- A resize never asks for a larger canvas than the documented limits, not even for a moment.

Changed in `@aceshooting/lyra-3d/panorama`:

- **Breaking:** a camera must be a plain object. A field that is a getter or is inherited, as in many camera classes, counts as its default (yaw 0, pitch 0, field of view 75); pass `{ yaw: view.yaw, pitch: view.pitch, fieldOfView: view.fieldOfView }`.

Changed in `@aceshooting/lyra-3d/model`:

- PLY files whose coordinates, normals or texture coordinates mix number types keep their values. Before, every field was stored in the type of the first one, so a `uchar` x cut a `float` y.

Changed in `@aceshooting/lyra-3d/points`:

- A prepared XR presentation whose canvas moved to another document or window ends with `aborted` and no longer requests a session from the former window.
