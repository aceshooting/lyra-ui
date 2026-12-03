# @aceshooting/lyra-3d

## 1.2.4

### Patch Changes

- e0691d4: Fit gauge and progress-ring values to their openings, align bar-list scales across rows, and mark clipped category boundaries. Chart and graph labels stay readable over data fills. Sankey, chord and choropleth labels use the available plot space and support a maximum label size.
- e0691d4: Use the most recent report when an intersection observer delivers multiple visibility changes in one batch.

## 1.2.3

### Patch Changes

- e56959e: Respect changes made by form event listeners during token entry, date selection, and time picker transitions. Keep period picker navigation within the offered granularities. Preserve keyboard and pointer behavior when a popover loses focus, a picked element is removed, or a graph renderer is replaced.

  Restore trace and span activation after reconnect, handle heatmap reveals requested before the first render, and preserve the canvas viewport when minimap coordinates are unavailable. Skip unreadable annotation arrays while retaining valid image markup. Paint single-click pen marks in previews and exports, and release failed PDF page elements when they scroll out of the virtual list.

  Preserve focus when carousel resizing removes a navigation button or an application moves focus during prompt reordering. Restore focus when a prompt queue inside a shadow root is disabled. Ignore negative split-panel snap distances. Render spatial bubble radii in canvas and PNG output, keep cross-page PDF selections readable, announce the current flow node name after a keyboard connection, and emit the final seek once when a step listener seeks again.

  Load interleaved glTF and GLB data when the final row omits unused padding.

  The interaction and rendering fixes add 300 gzip bytes to complete browser registration and 296 to server registration. Initial marginal transfers measure 19,555 gzip bytes for popover focus restoration and 27,977 for the time picker. The affected bundle ceilings use the next 64-byte boundary.

  The unpacked package estimate is 27,010,164 bytes against a 27,010,176-byte ceiling. The installed core bundle grew by 1,018 raw bytes to 6,192,144 bytes across 13 JavaScript files. Its raw-size ceiling is 6,192,192 bytes.
- d9ed037: Keep model loading, page thumbnails, and document jumps attached to the current source. Name lightbox thumbnail triggers and document how to preserve their links without client JavaScript. Accept a null model camera reset in TypeScript and let the viewer own its initial fit. Skip loading the video thumbnail parser after the thumbnail source is retired.

## 1.2.2

### Patch Changes

- c773d53: The README documents the `worker-src` directive the module workers need and that a blocked worker falls back to the main thread.
- eb3ac64: The published `package.json` no longer carries the repository's internal `scripts`, `devDependencies` or package-manager pin, so consumers see only the fields that describe the package.

## 1.2.1

### Patch Changes

- 8db6263: - `lr-env-list` renders the first 500 entries; `[part="limit"]` counts every entry not shown.
  - `lr-file-input` renders the first 200 held files; new `[part="file-more"]` counts the rest.
  - `lr-agent-eval-dashboard` renders at most 100 metric cards (plus the active one); new `[part="metrics-limit"]` note.
  - `lr-path-strip` and `lr-graph-legend` render at most 200 elements or types; new `[part="limit"]` note.
  - `lr-email-viewer` renders the first 200 attachments with a new `[part="attachments-limit"]` note, and `[part="to"]` ends with a `+N` count of recipients past the position ceiling.
  - `lr-xml-viewer` renders at most 256 attributes per element row; new `[part="attribute-more"]` `+N` marker.
  - `lr-highlight-layer` reads at most 1,000 rectangle positions per item.
  - New `omittedViews` on `lr-widget` and `omittedCells` on `lr-dashboard-grid` report input positions beyond their admission limits.
  - `lr-accordion` no longer re-checks item availability for attribute changes inside an item's content.
  - 3D engines (`lr-embedding-explorer`, `lr-chart` 3D, `lr-model-viewer`, panorama media) share the realm's theme watcher, restyle when a stylesheet or contrast preference changes, and skip pushing an unchanged style; ancestor fence observation shares one observer per root.
  - Map point-icon and image rasterization and the panorama media probe create their readback canvas contexts with `willReadFrequently`.

## 1.2.0

### Minor Changes

- ee377e2: Add signed curvature for 3D graph edges, including typed columns, provider scenes, built-in rendering and the optional WebGL companion. Curved paths retain edge identities and support continuous dashes, tangent arrows, midpoint labels and curve-aware fitting. Existing straight edges and 2D behavior remain unchanged.

  The curved-edge renderer and guides measure 147,026 packed and 601,579 unpacked companion bytes. The affected archive limits advance only to the next 64-byte boundary.
- 5afdde7: Add the granular graph-layout entry point with deterministic directed acyclic graph layouts, six axis directions, strict cycle errors and owned position buffers. The asynchronous helper supports cancellation and bounded main-thread work for larger inputs.

  Document standalone engine and lr-graph compositions that preserve supplied positions, cancel superseded requests and retain accessible list views.
- 1186a68: Add an explicit XR support query and optional prepared immersive presentation for eligible unlabeled 3D points scenes. Entry uses a user gesture, preserves current state for inline recovery, and reports fixed failure codes. Browser and headset availability remain runtime requirements.

  Make ordinary point-label cleanup idempotent and complete every independent resource release even when an earlier cleanup step fails.
- cfc6524: Add bounded custom XYZ triangle bodies and optional static glow to WebGL graph views. Graph and knowledge-graph components accept a synchronous `nodeRenderer`, retain semantic list/keyboard alternatives, and report sanitized custom-mesh refusals. The companion owns admitted geometry, exact triangle picks, mixed depth composition and bounded image-space halo resources; both features remain disabled by default.

### Patch Changes

- 62602a0: Depend on three.js ^0.187.0. Prepared OBJ and PLY models continue to match the native three.js loaders' geometry, including line elements and polygon triangulation.

## 1.1.0

### Minor Changes

- 8b60e43: Add cancellable asynchronous model loading with owned input snapshots, bounded preparation, worker fallback, and atomic scene replacement. Keep synchronous model loading available and load format-specific parsers on demand.

  Update point and graph visual state through affected attribute ranges, make fallback graph layout resumable within an iteration, and reduce temporary XYZ parsing allocations while preserving rendering and deterministic layout results.

  Reuse resolved style-color conversions within each paint. Convert admitted double-precision mesh attributes to finite GPU-compatible storage before installation, preserving cancellation and the previously installed model on failure.

  Asynchronous preparation improves scheduling and cancellation opportunities, not necessarily total throughput. The large-GLB synchronous admission comparison measured medians of 44–49 ms versus about 12 ms in 1.0.0. A control reproduced comparable slow calls without receipt storage, and profiling associated slower calls with major garbage collection; the complete cost has not been isolated. Shared resumable validation and owned snapshots preserve the same refusal and ownership contracts, with this measured synchronous throughput limitation.

  The optional 3D companion now ships 163 files, including separate preparation, worker, and format-decoder modules. Update its file ceiling to that exact inventory and its exceeded packed and unpacked byte ceilings to the next 64-byte boundary. Runtime sources, tests, source maps, and fixtures remain excluded from the archive.

  Sparse hover and focus changes now update only affected point and graph paint rows, without rewriting geometry. In three runs of 200 changes on a 1M-point scene, median per-run state CPU p50/p95 improved from 120.9/124.7 ms to 0.1/0.2 ms; uploaded attribute data fell from 3.2 GB to 4.8 KB per run. Pixel and buffer output matched the published release exactly.

  Dense updates retain additional linear state-comparison and exact change-tracking work to support sparse uploads and unchanged-state no-ops. Median synchronous select-all control costs were 26.6→34.5 ms for 100k points, and 27.4→38.3 ms (spatial), 36.7→46.7 ms (translucent), 27.8→37.8 ms (labels), and 27.8→36.0 ms (stationary particles) for graphs with 10k nodes and 30k edges. The labeled-graph style control measured 38.4→49.1 ms. Dense control timings include the same caller array/set construction in both versions; they are not isolated engine-only or GPU durations. These are medians of three control observations, with exact output parity preserved.

  The model entry loads format parsers on demand. In three paired Chromium cold-document runs against published @aceshooting/lyra-3d 1.0.0, XYZ requested no Three format loaders; OBJ requested only OBJLoader, and subsequent GLB loading added GLTFLoader. Rendered pixels and public positions matched exactly. Initial requested JavaScript, including shared chunks, decreased from 700,186 to 651,041 bytes (7.0%); summed per-chunk gzip estimates decreased from 181,525 to 170,847 bytes (5.9%). After XYZ, OBJ and GLB had all loaded, cumulative JavaScript was 708,388 bytes versus 700,186 (gzip estimate 188,615 versus 181,525).

  This reduces initial bytes, but does not establish faster startup or loading. Median engine readiness increased 138.8 → 163.2 ms; load-to-progress times increased 11.0 → 14.9 ms for XYZ, 5.2 → 11.8 ms for OBJ and 12.5 → 25.4 ms for GLB. GLB progress-to-framebuffer-capture increased 22.1 → 32.3 ms. Median navigation-to-ready was 207.6 → 221.9 ms. These three-trial browser wall times include module loading, application scheduling and rendering work; the complete candidate also includes admission and preparation changes, so the differences do not isolate parser CPU or lazy-loading overhead. Fresh documents shared the browser process and OS caches; gzip sizes are artifact estimates, and no p95 or allocation improvement is claimed.

  The asynchronous model-loading campaign passed 42 browser cases using hardware rendering: XYZ, binary PLY and OBJ at 100k and 1M source vertices, using workers and the main-thread fallback, plus trusted cancellation tests. Observed output counts, bounds, coordinate samples, rendering and picks passed. All six cancellations rejected before commit and preserved the prior scene.

  For 100k XYZ cancellation, median browser event-to-handler delay was 0.7ms with workers and 6.7ms with fallback; abort-to-rejection was 0.3ms in both modes. These are three descriptive samples per mode, exclude automation transport overhead and are not latency guarantees.

  Responsiveness still has limits: 8 of 18 successful 100k loads had main-thread tasks of 51–74ms overlapping commit. Worker-mode examples occurred after the worker returned its result; the trace does not establish their parser cause. At 1M, XYZ/PLY tasks reached 253–283ms. These results do not establish an entirely jank-free loading path or a blanket performance improvement.

  Heap observations cover sampled, instrumented main-realm JavaScript memory; worker, GPU and whole-process peaks are not measured. Disposal observations likewise do not prove complete native-resource reclamation.

## 1.0.0

### Major Changes

- 5e6b131: Add the graph, points, panorama and model engine entrypoints to the optional 3D companion. Include bounded input admission, owned numeric snapshots, graph layout workers and packed-consumer coverage. Model imports validate supported file syntax before parsing, and numeric columns reject shared-memory backing.

  The archive file-count budget increases to 87 for the shared core and four engines: 41 JavaScript modules with matching declarations, plus five package, documentation and license files. The packed and unpacked byte ceilings remain unchanged.
- 166f12c: Introduce `@aceshooting/lyra-3d`, the optional companion that will hold the WebGL engines behind Lyra UI's 3D views, with `three` as a regular dependency.

  - `@aceshooting/lyra-3d/core` exports the engine contract (`contract: 1`, `Lyra3dHost`, `Lyra3dEngine`, `Lyra3dStyle`) and the shared engine core: a WebGL2 viewport with software-rendering detection, an orbit camera that uses Lyra UI's camera values with fit and focus, GPU id picking, style validation, resizing, context-loss recovery that re-applies renderer state, reduced-motion camera transitions, disposal that releases the WebGL context, and module-worker tasks with a main-thread fallback.
  - Lyra UI lists `@aceshooting/lyra-3d` as an optional peer dependency. Graph, embedding, chart, model and panorama views load the corresponding companion engines lazily when their WebGL rendering is opted into; built-in defaults and accessible alternatives remain available.

### Patch Changes

- e2701e9: Remove unreachable guards and fallbacks found while bringing the companion packages to full test coverage. Behavior is unchanged.
- 1c49a93: Reduce force-layout arithmetic overhead for ordinary coordinate and softening ranges while retaining robust handling of very large finite softening values.
- 8087f55: Keep paused panorama video textures current when seeking. Retire frame callbacks when a new seek starts, upload only readable media, and refresh once if the browser does not deliver a paused frame notification.
- 27d9e64: Refresh decoded paused video textures during requested panorama renders so a completed seek can replace an earlier uploaded frame without restarting playback or scheduling extra frames.
- 3cc71c2: Keep mention caret measurements explicitly text-only, avoid excessive backtracking when parsing malformed 3D color values, and escape embedded values when generating map modules.
- 96ac5e7: Move spatial graph projection, clipping and stroke expansion to vertex shaders so camera movement reuses geometry buffers. Opaque graphs use depth testing, while translucent graphs reuse painter order during small rotations and restore exact depth order once rotation settles. Keep mixed glyph and stroke batches visible across consecutive frames. Avoid empty label texture uploads and keep camera updates from animation callbacks rendering on consecutive frames.

  Resolve translucent CSS self-loop segment painter order from the current camera and viewport, including pan, zoom and resize.
