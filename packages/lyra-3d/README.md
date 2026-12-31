# Lyra 3D

[![Coverage](https://img.shields.io/endpoint?url=https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-3d.json)](https://codecov.io/gh/aceshooting/lyra-ui)

`@aceshooting/lyra-3d` holds the WebGL engines behind Lyra UI's 3D views. A Lyra UI component that
supports one loads it on demand, only when an application opts in on that element, so an
application that never opts in never downloads three.js or any engine code. The components keep
selection, events, keyboard handling, localization, accessibility and their list or text fallback;
engines only render, lay out and pick.

```sh
# Zero-Three entries only (/graph-gl2, /graph-layout, /xr):
pnpm add @aceshooting/lyra-3d

# With Three.js-backed engines (/core, /graph, /points, /panorama, /model, /map):
pnpm add @aceshooting/lyra-3d three
```

`three` (`>=0.188.0 <1`) is an optional peer dependency, so applications using only the
zero-Three entries (`@aceshooting/lyra-3d/graph-gl2`, `@aceshooting/lyra-3d/graph-layout`,
`@aceshooting/lyra-3d/xr`) do not install three.js, and applications that also use three.js share
one copy across minor releases without duplicate bundling. Public boundaries inspect Three.js
objects using their structural brand flags (`isObject3D`, `isBufferGeometry`, `isMaterial`,
`isBufferAttribute`, and friends) rather than same-copy `instanceof` checks.

`<lr-graph>` and `<lr-knowledge-graph-explorer>` choose between `/graph-gl2` and `/graph` at run time, so a
bundler follows both. Without `three`, mark it as external, or the build fails to resolve it: esbuild
`external: ['three']`, webpack and Rspack `externals: { three: 'three' }`. The import then runs
only for custom node meshes or glow, which fall back to the built-in drawing.

## Entry points

| Entry point | Contents |
| --- | --- |
| `@aceshooting/lyra-3d/core` | The engine contract, renderer setup, orbit camera, GPU picking, style input and worker tasks shared by every engine |
| `@aceshooting/lyra-3d/graph` | Three.js graph rendering, worker-backed force layout, edge labels, particles, custom node meshes and optional glow |
| `@aceshooting/lyra-3d/graph-gl2` | Zero-Three raw WebGL2 instanced graph renderer for static or host-positioned graphs, with async PBO picking and a 2D label/focus overlay |
| `@aceshooting/lyra-3d/graph-layout` | Deterministic DAG preprocessing with synchronous and cancellable asynchronous helpers; no renderer import |
| `@aceshooting/lyra-3d/points` | Point clouds, line segments and axes in two or three dimensions |
| `@aceshooting/lyra-3d/panorama` | Equirectangular images or existing video elements, with camera controls and hotspots |
| `@aceshooting/lyra-3d/model` | Bounded model admission and rendering for glTF/GLB, OBJ, STL, PLY, XYZ and PCD |
| `@aceshooting/lyra-3d/map` | Georeferenced 3D model admission, ENU placement transforms, physical channel preparation, geographic shader patching, lighting and borrowed WebGL2 context epochs for map renderers |
| `@aceshooting/lyra-3d/xr` | Explicit immersive support query, fixed errors and presentation types; no renderer import |

Each engine entry point exports `createEngine()` and its data types. Graph, points and model
engines use the core orbit camera; panorama exports its own yaw/pitch/field-of-view camera.
Import an individual engine entry to avoid loading the other engines. Component integration and
accessible alternatives remain the responsibility of the host.

The panorama engine uses an already-loaded image or the host's existing video element; it does
not fetch media or create a second player. In a browser, media is recognised by its platform
interface, so canvases, bitmaps, images and videos from another window are accepted and look-alike
objects are refused whatever document they claim; dimensions come from the interface itself. Video
frame observation follows the visibility and window of the document presenting the canvas. The model engine accepts model bytes, rejects
external resources before parsing, and enforces the exported `MODEL_LIMITS`. Its `admitModel()`
helper reports admission failures through `ModelAdmissionError`; it does not fetch URLs.

The model engine also exposes `setDataAsync(data, revision, { signal }?)`, which always returns
a Promise. It snapshots the bytes synchronously, then prepares and validates the model with
bounded work, using a module worker when available and a main-thread fallback otherwise.
The Promise resolves after atomic installation, or after storing the owned candidate when called
before mounting. Preparation failure or cancellation retains the previously installed model.
Snapshot copying, native image decoding and GPU upload are separate costs; the Promise does not
make those native operations interruptible.
Bounded scheduling improves opportunities to handle input and cancellation; it does not guarantee
lower total loading time. Owned snapshots and validation also contribute to allocation and garbage
collection costs, particularly for large binary inputs.

`setData` and `admitModel` retain their synchronous admission errors. For `setDataAsync`, an
invalid input envelope or revision rejects without reserving a revision. Once the input snapshot
is accepted, the revision is reserved even if deeper validation later fails or the operation is
aborted. Retrying then requires a higher revision. Replacement, abort and disposal reject pending
async operations with `AbortError`; current preparation failures also use the existing host error
notification. Hosts supporting older companion versions should check whether `setDataAsync` is
callable and otherwise use `setData`.

PLY headers must use consistent LF or CRLF line endings, exact `ply` and `end_header` lines,
and no lone carriage returns. Header comments and metadata must not contain `end_header` text.
Both binary byte orders and ASCII bodies are supported. Double-precision mesh attributes are
rounded to finite Float32 values in bounded work before GPU installation. Values outside that
range are rejected without replacing the current model. OBJ
point (`p`) and line (`l`) records require single ASCII spaces between the directive and
references; repeated internal spaces and tabs are rejected. Positive and negative references
remain supported. These restrictions keep admission and format-loader token boundaries aligned.

Each OBJ object or group becomes one drawable, so it may hold only one kind of record: faces,
lines or points. Its faces and points must use vertices that all carry colors or all omit them,
and every corner of a face must supply the texture coordinate and normal references that its first
corner supplies. A vertex-only file whose first vertex has a color needs colors on all of them.
Other combinations are refused as `unsupported`. ASCII STL may be shorter than 84 bytes and may
start with whitespace; control characters in a solid name are refused. An empty PCD cloud loads as
an empty model. Strided glTF accessors may cross a stride boundary or omit the padding after the
last row. Drawables without vertices are not items, an item's position is the center of its own
geometry without its child nodes, and point colors outside 0 to 1 are clamped.

## Engine contract

Every engine reports `contract: 1`, and Lyra UI validates the loaded module structurally (the
version and the required methods) before using it, so this package never imports Lyra UI and the
two packages share no types. Items are indices into the order the component owns; the component
maps them to ids.

```ts
import { LYRA_3D_CONTRACT, type Lyra3dEngine, type Lyra3dHost } from '@aceshooting/lyra-3d/core';
```

- `mount(container, host)` creates the engine's own canvas inside the component's container and
  rejects with `Lyra3dUnsupportedError` (`code: 'webgl-unavailable'`) without WebGL2.
- `setData`, `setStyle`, `setCamera` (silent), `resize` and `dispose` are required; `setState`,
  `fit`, `focus`, `pick`, `project`, `positionOf` and `prepareXrPresentation` are optional.
- The engine calls the host's `hover`, `pick` and `camera` (at most once per animation frame),
  `progress` for file loads, and `lost` when its WebGL context is lost or it fails. It also calls
  `rendering({ software })` once after mounting, so a component can lower its detail when the
  browser only offers software rasterization, and `restored()` after a lost context came back.
  Software rendering counts as detected when the browser refuses a context without a major
  performance caveat or the renderer names a software rasterizer (`isSoftwareRendererName`).

Graph, points and panorama numeric columns require typed arrays backed by ordinary `ArrayBuffer`
objects. Shared-memory buffers are unsupported: admission rejects them before inspecting or copying
their elements. Accepted numeric columns are copied for the engine revision; application callbacks
and native media objects remain caller-owned integrations. Points label, axis and tick arrays are
read by index as own data elements, never through their iterators, and each axis or tick field is
read once; holes and accessor elements are rejected with a `RangeError`.

A panorama camera is a plain object too. A class instance with getters counts as the default view, so
copy its values: `engine.setCamera({ yaw: view.yaw, pitch: view.pitch, fieldOfView: view.fieldOfView })`.

Spatial graph presentation accepts `spatialAppearance.edgeCurvatures`, a `Float32Array` with one
finite signed value per edge. Admission owns a copy and clamps values to `[-1, 1]`; omitted or
zero values retain straight strokes. Nonzero ordinary edges reserve 16 stroke segments plus any
directed arrow. Self-loops and dangling stubs retain their existing shapes. The legacy graph
route without `spatialAppearance` keeps its cylinder rendering.

The quadratic bow is defined in world space: choose the positive axis least aligned with the
source-to-target direction (ties X, Y, Z), then cross that direction with the axis. Curvature
scales the midpoint displacement along this normal by the endpoint distance. Reversing an edge
reverses its bow; camera rotation does not change it. Labels use the curve midpoint and particles
advance in the curve parameter, without an arc-length speed guarantee. Derived curve positions
may extend beyond the node coordinate bounds. Explicit fit includes analytic curve extrema,
subject to the existing camera target and distance limits.

`setAppearance()` can replace spatial presentation, including curvature, without restarting
layout, moving the camera, changing pins or clearing selection. Omitting `spatialAppearance`
retains it; supplying one replaces that entire object, so omitting `edgeCurvatures` inside the
replacement clears curves. Invalid columns or expanded geometry above the 2,000,000 primitive
limit reject before replacing the accepted scene. Curves increase geometry and delivery cost;
their throughput depends on the scene and renderer.

## Raw WebGL2 graph engine (`graph-gl2`)

`@aceshooting/lyra-3d/graph-gl2` implements the shared engine contract directly on WebGL2 without
importing `three`, making it the default backend when `<lr-graph engine="webgl">` renders
positioned graphs that do not request custom 3D node meshes or glow:

- **Static / host-positioned scope:** `setData` accepts up to 200,000 nodes and 1,000,000 edges
  with optional `positions`, `sizes`, `categories`, `directed`, `labels`, `nodeLabels` and
  `spatialAppearance` (reusing the same column admission and size limits as `/graph`). When
  `positions` is omitted, deterministic initial coordinates are generated from `options.seed`;
  no force layout runs in `/graph-gl2`. Use `@aceshooting/lyra-3d/graph` when worker-backed
  force layout, edge labels, edge particles, custom `nodeMeshes`, or `setGlow()` are required.
  `nodeMeshes` with a mesh in it throws a `TypeError` here.
- **Paths:** curves, self-loops, dash patterns and `fit()` follow the same rules as in `/graph`.
- **Label limits:** `labels` needs one string per node (`''` for none), at most 4,194,304 UTF-16
  code units in total, and shows the first 256 of each. Another number of rows or more text throws
  a `RangeError`.
- **Updates and interaction:** `setAppearance` updates visual columns and label visibility
  without resetting the camera; `setPins` atomically validates and patches node coordinates in
  place via dirty texture rows. Primary drag orbits, Shift-drag or secondary-button drag pans
  with CSS-transform scale compensation, and wheel zooming is opt-in via
  `createGraphGl2Engine({ wheelZoom, zoomAnchor })` (or `createEngine({ wheelZoom, zoomAnchor })`)
  so page scrolling is preserved by default. Opt-in wheel zoom anchors on the pointer's point on
  the target plane by default (`zoomAnchor: 'pointer'`); pass `zoomAnchor: 'center'` to zoom
  toward the viewport center instead.
- **Picking, labels and resource caps:** Hover uses a half-resolution pick framebuffer with
  double-buffered async PBO/fence readbacks that cancel across pointer leave, drags, resizes and
  data/appearance changes. `engine.pick()` reads the drawn frame. Between `setData()` and the next
  frame it returns the row of that item in the new data, counted like the `item` of the `pick`
  callback. Node labels and WCAG focus rings draw on a hybrid 2D overlay using
  resolved styles, RTL alignment mirroring, and foreground-luminance halo contrast. Backing
  stores and the label canvas obey the same 8192-pixel / 33,554,432-pixel caps as `/core`.

## Optional immersive points presentation

The points engine implements `prepareXrPresentation(options?)` for a bounded 3D scene profile.
Other engines may omit this optional method. Importing the `xr` entry does not access browser
capabilities or load a renderer. Explicitly calling `isLyra3dXrSupported()` queries
`immersive-vr` support in a secure context; it does not request permission or create a session.
A positive result does not guarantee that a later request will succeed on a particular browser
or headset. A prepared points presentation queries support and requests its session from the
window that owns the engine's canvas (an iframe or pop-out window rather than the module's
global); a canvas whose document has no window reports `unavailable`. If the canvas moves to
another document or window after preparation starts, that preparation ends with `aborted`; prepare again.

Prepare the already-mounted engine before the entry gesture. Then call the prepared
presentation's `enter()` directly from that gesture, with no intervening `await`:

```ts
import { isLyra3dXrSupported, Lyra3dXrError } from '@aceshooting/lyra-3d/xr';

// engine, enterButton, exitButton and showMessage belong to the host application.
if (engine.prepareXrPresentation && await isLyra3dXrSupported()) {
  const showFailure = (error: unknown) => {
    showMessage(error instanceof Lyra3dXrError ? error.code : 'failed');
  };
  try {
    const presentation = await engine.prepareXrPresentation();
    enterButton.addEventListener('click', () => {
      void presentation.enter().catch(showFailure);
    });
    exitButton.addEventListener('click', () => {
      void presentation.exit().catch(showFailure);
    });
    // Call presentation.dispose() when the host removes these controls.
  } catch (error) {
    showFailure(error);
  }
}
```

Use fixed codes to select the host's localized messages. Codes are `unavailable`, `not-allowed`,
`busy`, `unsupported-scene`, `context-lost`, `failed` and `aborted`; platform error details are
not exposed. `onStateChange` receives `ready`, `requesting`, `presenting`, `ending` or `disposed`
transitions. The initial state is `ready`; the callback does not replay it. Explicit disposal
suppresses further callbacks. Each preparation permits one native entry attempt; prepare again
after completion rather than reusing it. A `busy` document refusal before an attempt leaves the
preparation ready. Disposing an unused preparation leaves inline rendering intact.

The current points profile accepts `mode: '3d'`, at most 100,000 points and 100,000 explicit
segments, plus the existing bounded axes and grids. Glow must be absent. Point, axis and tick
labels are drawn as world-space text in the container's computed direction, using the style's font
once every document font face has loaded; labels are never hidden to obtain entry. Unsupported
scenes, including labels whose fonts or text rendering cannot be prepared, reject preparation with
`unsupported-scene` before requesting a session and preserve the inline view.
Coordinates must be normal finite Float32 values or zero. Size, scale and coordinate-offset
limits can also reject an otherwise valid inline scene.

Native point diameters and stroke widths use 0.002 metres per configured size unit; inline sizes
remain CSS pixels. The scene fits inside a sphere of radius 0.75 metres, including glyph widths
and a numerical margin. Its centre is placed two metres ahead at the first valid viewer pose's
height and horizontal heading, preserving the semantic y-down orientation. This placement stays
fixed as the viewer moves. A vertical initial view uses the inline camera heading. Rendering uses
0.01–100 metre clipping; strokes crossing an eye's near plane are omitted.

Accepted data, style or visual-state changes end a requesting or presenting session and retain
the latest values for inline recovery. Invalid inputs retain their ordinary synchronous errors
and leave the presentation unchanged. Camera, fit, focus and resize calls update only the return
view. Changes to prepared scene facts require a fresh preparation before entry.

`enter()` resolves after binding and the first successful valid-pose submission. `exit()` resolves
after the old native ownership and renderer have retired; it does not certify replacement drawing.
The engine constructs a fresh inline viewport from its latest state and calls the host's
`restored()` only after a successful default-target draw. Zero-sized allocation waits for a
nonzero resize, and a context lost before that first draw waits for its restoration instead of
failing; `restored()` is still called once, after the draw. Recovery failure follows the ordinary `lost('error')` fallback. Disposing the
engine prevents reconstruction and further host callbacks. The host retains responsibility for
accessible controls and inline alternatives; this entry does not add component XR controls.

## Directed acyclic graph layouts

The granular `graph-layout` entry computes positions before rendering. It does not import three.js,
create an engine or change a component's layout mode. Directed cycles, including self-loops, cause
the synchronous helper to throw `GraphDagLayoutError` with code `cyclic-graph`; the asynchronous
helper rejects its promise with that error. Edges are never reversed to make a graph acyclic.

```ts
import { layoutGraphDag } from '@aceshooting/lyra-3d/graph-layout';

const input = {
  nodeCount: 4,
  source: new Uint32Array([0, 0, 1, 2]),
  target: new Uint32Array([1, 2, 3, 3]),
};
const { positions, ranks, layerCount } = layoutGraphDag(input, { direction: 'y' });
// ranks: [0, 1, 1, 2]; layerCount: 3.
// positions contains xyz triples in the original node-row order.
```

Longest-path ranks place sources before their targets. Nodes within each layer retain their
original row order on a centered grid; parallel edges do not change the layout. Directions are
`x`, `-x`, `y`, `-y`, `z` and `-z` (default `y`). `layerGap` defaults to 100 and `nodeGap` to 50;
each must be between 0.001 and 1,000,000 world units. Coordinates outside
±10,000,000 world units fail with `coordinate-range`, rather than being clamped. Results own their
`Float32Array` positions and `Uint32Array` ranks; Float32 rounding can reduce precision at large
coordinates. Input columns remain unchanged.

`layoutGraphDag` accepts up to 10,000 nodes and 100,000 edges. `layoutGraphDagAsync` accepts up to
200,000 nodes and 1,000,000 edges. Both require ordinary, non-shared, non-resizable Uint32Array
endpoint columns with equal lengths and valid node-row indices. The asynchronous helper copies
and validates columns in bounded main-thread tasks; keep the input columns unchanged until its
promise settles. It does not use a worker or promise a fixed completion time. Native buffer
allocation cannot be interrupted within a task.

An application can cancel superseded layouts before installing positions into a mounted graph
engine:

```ts
import { layoutGraphDagAsync, type GraphDagLayoutInput } from '@aceshooting/lyra-3d/graph-layout';
import type { GraphEngine } from '@aceshooting/lyra-3d/graph';

function dagUpdates(engine: GraphEngine) {
  let pending: AbortController | undefined;
  let generation = 0;
  let disposed = false;
  return {
    async replace(input: GraphDagLayoutInput) {
      if (disposed) return;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      const revision = ++generation;
      try {
        const result = await layoutGraphDagAsync(input, undefined, { signal: controller.signal });
        if (disposed || controller.signal.aborted || revision !== generation) return;
        engine.setData({ ...input, positions: result.positions }, revision);
        engine.fit?.();
      } catch (error) {
        if (controller.signal.aborted || revision !== generation) return;
        throw error; // The application presents a message using the stable error code.
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      generation++;
      pending?.abort();
      engine.dispose();
    },
  };
}
```

Supplied engine positions default to pinned; no competing force layout moves this geometry.
A rejected replacement keeps the previous scene. `onProgress`, when supplied as an execution
option beside `signal`, receives immutable phase and cumulative-operation snapshots. Abort or
throwing from the callback prevents completion, including during its final `complete` notification.

The [standalone example](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-3d/examples/graph-dag.ts) mounts the actual engine, observes allocation,
installs a small DAG and releases the engine, observer and pending request on disposal. Call its
`dispose()` when the application view disconnects, and retain an accessible list or text view.
The `lr-graph` Directed acyclic layout story demonstrates the same helper with immutable
`LyraGraphNode.position` records, curved parallel links and the component's existing Fit and List
controls. Component position limits still apply independently of the helper's world bounds.

## Custom graph nodes and glow

Spatial `GraphEngineData.spatialAppearance.nodeMeshes` accepts one `GraphNodeMesh | null`
per node. Import `GraphNodeMesh` and `GraphNodeMeshData` types from
`@aceshooting/lyra-3d/graph`. Each mesh supplies non-indexed Float32Array `positions` (9 floats
per triangle), Float32Array `normals` (one outward unit XYZ normal per triangle) and an optional
four-number sRGB RGBA `color`. Color omission inherits resolved node paint. A null row keeps its
standard glyph. For an admitted spatial graph, `engine.setNodeMeshes(rows)` replaces only these
bodies; `engine.setNodeMeshes(undefined)` clears them. It preserves topology, positions, layout,
pins, selection and camera. It is also preserved when `setAppearance` omits `spatialAppearance`;
a supplied whole appearance without `nodeMeshes` clears it.

Mesh-local vertices use the graph's XYZ/y-down world axes, lie inside the unit sphere and have
consistent outward winding. World-sized bodies multiply coordinates by half the existing node
diameter. CSS-sized bodies convert that radius at the node center using the full view; perspective
across the face still affects its silhouette. A CSS-sized center at or behind the near plane is
hidden, while world-sized faces clip by their actual vertices. Flat directional face lighting
makes geometry depth visible; forced colors uses accessible flat paint. Labels and focus rings
keep their existing semantic anchors.

Admission owns copies, rejects accessor-backed descriptors, wrong/shared/resizable buffers,
nonfinite coordinates, zero-area triangles and invalid normals/color. Joint limits are 64 faces
per node, 16,384 custom rows, 65,536 faces per scene and 4 MiB reserved mesh payload per owner.
Custom byte-addressable storage accounting is capped at 32 MiB CPU and 16 MiB GPU attributes,
including both host/engine mesh copies, mixed sorting, shared pick backing and staging. An atomic
replacement can retain two generations. These bounds exclude JS object metadata, driver storage
and the existing ordinary scene; ordinary current/candidate buffers are accounted separately.
They are allocation limits, rather than a total-process memory or frame-rate guarantee.

Positive-alpha custom faces pick their exact triangle silhouette and return the original node
row, including when visual dimming reaches zero. Authored alpha-zero bodies have no body pick.
Custom triangles share opaque depth testing and translucent primitive ordering with glyphs and
strokes. Translucent sorting retains the existing approximate ordering during movement and for
intersecting faces. Camera movement never re-runs the component callback or replaces immutable
local geometry. Direct engine users supply data; the component owns its application callback,
keyboard/list alternatives, localized refusal and `lr-node-render-error` event.

`await engine.setGlow(true)` enables a lazily imported static soft halo; false cancels setup and
releases attachments. The default is false, and setting it never changes id picking. Glow captures
the visual scene, blurs premultiplied linear RGBA in two passes, then composites a halo behind the
normal full-resolution base. It preserves transparent backgrounds and leaves the component's
separate label canvas unchanged. The fixed radius is 8 CSS pixels with strength 0.6. Three RGBA8
attachments are half-resolution or smaller, at most 2,048 per side and 1,048,576 pixels each;
combined color/depth storage is estimated at 16 MiB, or 32 MiB during bounded resize replacement,
excluding driver overhead. Software contexts retain the same resource limits. Forced colors
suppresses the effect, and reduced motion keeps it static. Real-GPU qualification is required
before making workload-specific performance claims.

Hosts with older companions can check `setNodeMeshes`/`setGlow` capability only when requesting
those optional features. The core viewport also exposes `setGlow(boolean)`; ordinary engines
keep it disabled. Current effect load/allocation/render failure reports the existing host
lost-error signal, so components use their normal fallback chain. A restored enabled effect must
be ready before the host receives `restored`.

Disabling glow, changing style, losing the context or disposing the engine while a glow setup
started by `mount()` is pending supersedes only that setup: the mount still completes and starts
layout. Budget refusals of custom replacement storage carry an own `reason: 'budget'` property,
like mesh admission budget errors.

After a lost WebGL context is restored, the graph engine resumes force layout only when the loss
interrupted a layout that had not settled; a converged layout keeps its coordinates. Layout frames
must hold exactly one finite xyz row per node, otherwise layout stops with the lost-error signal.
`setPins` reads each transaction field once and ignores a transaction whose field getter disposes
or replaces the graph. A spatial edge named by `state.focus` uses the focus color and a two-pixel
wider stroke, ahead of selection and hover. Label and dash rows are copied by index, so custom array
iterators are never invoked.

## Georeferenced 3D model placement on maps

The `@aceshooting/lyra-3d/map` entry exports the bounded primitives for admitting, transforming,
shading and rendering georeferenced 3D models inside a host map renderer's WebGL2 context without
creating a second renderer or disturbing the host's GL state:

- `snapshotSceneModels(input)` validates and copies up to 32 byte-backed model descriptors (within
  a 64 MiB combined encoded budget) without granting URL fetch authority, normalizing longitude
  into `[-180, 180)` and unit orientation quaternions.
- `createModelPlacementTransform(options)`, `placeModelVertex(point, options)` and
  `normalizeOrientation(q)` transform source-space vertices, normals and tangents (with root-to-leaf
  affine ancestry and `metersPerUnit` scaling) into local East-North-Up (ENU) meters without
  recentering, classifying mirrored transforms via `determinantSign`.
- `prepareModelAsset(input, options)` and `instantiatePreparedModel(asset, options)` own a shared,
  leased CPU model asset under a caller-supplied `ModelPreparationBudget`, while
  `prepareMapModelChannels(asset, placement, options)` and `createMapModelChannelWork(input)`
  produce normalized physical ENU vertex/index channels bounded by explicit vertex/index quotas
  and a `createSceneResourceLedger({ bytes })` budget.
- `validateModelMaterialChannels(input)` and `patchModelMaterialShader(source, frame, profile)`
  validate physical PBR/Phong mesh channels and patch pinned Three.js mesh shader sources for
  tile-space geographic projection and horizon occlusion.
- `deriveModelLighting(input)` derives a physical ENU camera eye vector from a trusted host
  Mercator or Mercator-globe perspective tile snapshot.
- `createOwnedGlEpoch(options)` and `createBorrowedRendererEpoch(host, budget)` (with
  `BorrowedRendererConstructionError`) guard handle budgets, GL state and recovery across context
  loss inside a host-owned WebGL2 context.

```ts
import {
  createSceneResourceLedger,
  prepareMapModelChannels,
  prepareModelAsset,
  snapshotSceneModels,
} from '@aceshooting/lyra-3d/map';

const [model] = snapshotSceneModels([
  {
    id: 'tower-1',
    label: 'Observation Tower',
    kind: 'model',
    position: { lngLat: [2.2945, 48.8584], altitude: 0, altitudeReference: 'terrain' },
    source: { format: 'glb', bytes },
    metersPerUnit: 1,
  },
]);
const ledger = createSceneResourceLedger({ bytes: 32 * 1024 * 1024 });
const budget = {
  reserve(request) {
    const reservation = ledger.reserve(model.id, [{ key: request.token, bytes: request.byteLength }]);
    return { key: request.token, release: () => reservation.release() };
  },
  admitCounts() {},
  noteNativeImage() {},
};
const asset = await prepareModelAsset(model.source, { budget, execution: 'local' });
const channels = await prepareMapModelChannels(
  asset,
  { metersPerUnit: model.metersPerUnit, orientation: model.orientation },
  { budget, limits: { vertices: 100_000, indices: 300_000 } },
);
// Dispose channels and asset when the model leaves the map scene.
channels.dispose();
asset.dispose();
```

## Core building blocks

- `createLyra3dViewport(container, host, options)` creates the renderer, a scene whose world
  group keeps Lyra UI's y-down convention, an orbit camera, pointer handling (drag to orbit,
  Shift-drag or a secondary button to pan, optional wheel zoom, hover and activation), on-demand
  rendering, resizing, context-loss recovery that re-applies renderer state, reduced-motion camera
  transitions and disposal that releases the WebGL context at once. The optional `primaryPan`
  callback is evaluated at each primary press; returning `true` enables primary-drag panning,
  while an omitted callback or `false` preserves orbiting. A renderer or picker failure stops
  interaction and reports `host.lost('error', 'Rendering failed.')` once; dispose that viewport
  before mounting a replacement. Application callback exceptions remain observable to the caller.
  Pointer positions are mapped from the canvas's on-screen box into the size passed to `resize()`,
  so picking, hover, panning and pointer-anchored wheel zoom stay accurate under a CSS transform
  such as `scale()`. Opt-in wheel zooming (`wheelZoom`) anchors on the pointer's target-plane
  point by default (`zoomAnchor: 'pointer'`), keeping the point under the pointer fixed and
  applying `constrain` before and after the target shift so distance limits produce no sideways
  drift; pass `zoomAnchor: 'center'` to zoom toward the viewport center instead. The backing
  store lowers its device pixel ratio when needed so that neither edge exceeds 8192 device pixels
  or the GPU's reported viewport, renderbuffer and texture limits, and its area stays within
  33,554,432 device pixels; CSS sizes and coordinates are unchanged.
- `fitOrbitCamera`, `focusOrbitCamera`, `orbitBy`, `panBy`, `zoomBy`, `zoomAt` and
  `projectOrbitPoint` use the same camera fields (`yaw`, `pitch`, `distance`, `target`) and
  orientation convention as Lyra UI's built-in Canvas 3D renderer. `zoomAt(camera, factor, point,
  viewport, constrain?)` multiplies distance by `factor` while keeping the target-plane point
  under `point` fixed on screen, falling back to `zoomBy` at the viewport center or on non-finite
  or zero-size inputs, and avoiding sideways drift at built-in or `constrain` distance limits.
  World coordinates are bounded independently of camera
  distance, so fitting large scenes and narrow viewports can place the eye beyond the scene bounds.
- `createPickColors`, `createPickMaterial` and `Lyra3dIdPicker` implement GPU id picking: a pick
  costs about the same at any item count.
- `resolveLyra3dStyle` validates the plain style values (colors, palette, sizes, font, device
  pixel ratio, reduced motion, forced colors) a component resolves from its design tokens. The
  palette's first 256 own data entries are read by index, without getters, iterators or array
  species; a font family longer than 1024 characters falls back to the default. Engines keep their
  own copy of the style they were given, so later changes to the caller's object have no effect.
- `startLyra3dTask` runs an iterative kernel in a module worker and transfers typed-array outputs.
  When no worker can start, the same kernel runs on the main thread in short time slices. Create
  the worker at the call site so bundlers find it:

  ```ts
  startLyra3dTask({
    input,
    kernel: createLayoutKernel,
    worker: () => new Worker(new URL('./layout.worker.js', import.meta.url), { type: 'module' }),
    onOutput: (positions, done) => engine.applyPositions(positions, done),
  });
  ```

  The worker module calls `serveLyra3dTask(createLayoutKernel)`. Vite, webpack 5 and Rollup with
  a worker plugin handle this pattern without extra configuration. A kernel factory, `update()` or
  `step()` that throws, or an output that cannot be posted, ends the task and reaches `onError` in
  either mode; a throwing factory in the worker is reported rather than retried on the main thread,
  and `task.update()` never throws at its caller.

  Under a Content-Security-Policy the module workers (graph layout and model preparation) need
  `worker-src` to allow the origin that serves the package's worker files (`'self'` for a bundled
  application; `worker-src` falls back to `child-src`, then `script-src`). A blocked or failing worker
  is not an error: the same work runs on the main thread, only slower.

## TypeScript

The renderer-facing declarations in `./core` reference three.js types. Install `@types/three`
(an optional peer) to type-check code that uses them; the contract types need nothing else.

## License

MIT. three.js is MIT-licensed; see `THIRD_PARTY_NOTICES.md`.
