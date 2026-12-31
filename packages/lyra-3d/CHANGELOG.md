# @aceshooting/lyra-3d

## 3.0.0

### Major Changes

- a1b1d2b: 3D wheel zooming now zooms toward the pointer on the target plane by default instead of the viewport center.

  - `@aceshooting/lyra-3d/core`: added `zoomAt(camera, factor, point, viewport, constrain?)` and `Lyra3dZoomAnchor` (`'pointer' | 'center'`). `createLyra3dViewport` now defaults opt-in wheel zoom to `zoomAnchor: 'pointer'`, compensating for CSS transforms on ancestors and respecting built-in and `constrain` distance limits without sideways drift. Pass `zoomAnchor: 'center'` in `Lyra3dViewportOptions` to restore center-anchored wheel zoom.
  - `@aceshooting/lyra-3d/graph-gl2`: `createGraphGl2Engine` / `createEngine` now defaults opt-in wheel zoom to `zoomAnchor: 'pointer'`. Pass `zoomAnchor: 'center'` in `GraphGl2EngineOptions` to restore center-anchored wheel zoom.
  - `@aceshooting/lyra-ui` (`lr-graph`): focused wheel zoom in 3D views now zooms toward the pointer identically in both the built-in Canvas and WebGL renderers while respecting `minZoom`/`maxZoom` limits without sideways drift. Keyboard `+`/`-`, toolbar zoom buttons, programmatic camera methods, and wheel focus-ownership rules remain unchanged.
- b90aea5: - **Breaking:** `@aceshooting/lyra-3d/graph-gl2` exports only `createEngine()`, `createGraphGl2Engine()` and the `GraphGl2*` types. The shader, buffer, camera and label helpers behind them were never meant to be called directly. Before: importing such a helper. After: `createGraphGl2Engine()`.
- 3c7c593: Moved `three` (`>=0.188.0 <1`) from `dependencies` to an optional peer dependency (`peerDependencies` and `peerDependenciesMeta.three.optional: true`).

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
  - Repeated `webglcontextrestored` events no longer leak GPU objects.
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

### Patch Changes

- 31dbe96: - Graphs and other 3D views: a click or tap right after a resize, a data change or while the glow effect loads acts on the item you see at that place, and does nothing if the picture is no longer current. In the `graph-gl2` engine this also holds for `pick()`.
  - `lr-graph`: when the data changes while the graph is out of view or in a background tab, the former graph is released from memory at once. The new graph is drawn when it is visible again.
  - `lr-graph`: an SVG graph that you move in the page while its code still loads is drawn. Before, it could stay a placeholder.
- 454c7ce: Moving one node in a fully pinned graph updates that node and its adjacent edges. Changing only the background of a point scene keeps existing point colors and sizes.
- 705432a: In happy-dom, `FormErrorSummaryController` can connect to a form and read its labels. The DOCX editor keeps its mount when siblings change. You can import `@aceshooting/lyra-docs/docx` and `@aceshooting/lyra-3d/graph-layout` when `AbortSignal` inherits its `aborted` getter.
- 8a4a430: Releasing a pointer more than five pixels from its starting point no longer selects an item in a 3D view when the browser skips the last move event.
- 8d60961: - A 360 degree video keeps playing in the panorama when its size changes, as adaptive streams do at every quality step. It stopped with an error.
  - When data changes under a pointer that does not move, the 3D views report the item under it again. The highlight and tooltip stayed away until the pointer left the item. The point cloud and the three.js graph also look again after a new size.
  - `Lyra3dViewport.invalidate(true)` asks for this lookup in views of your own.
- 2011cc6: A click acts on what the canvas shows. New data reaches the canvas a frame later, or once it scrolls into view, and until then a click used to select an item that was not visible yet.

  - `lr-graph` in canvas and 3D views, and the graph, points, model and panorama engines of `lyra-3d`: a click, double click or new node drag counts for the item that is shown at that place, if the new data still has it there. Clicks also arrive when the data changes on every frame, or between press and release. A graph out of view lets go of data that was replaced. Nothing can be clicked in the `lyra-3d` engines before their first picture.
  - `lr-heatmap`: pointer hover, clicks and drag selection are ignored while the picture shows the cells from before a change, for example of the data, `max-cells` or `matrixSource`. A `fit-to-width` calendar finds the right date in the frame after its width changes.
- f3b1b13: The WebGL2 graph engine draws edge curvatures of 0.0001 and less as curves, like the other graph engine. They were straight, which showed on very long edges.
- 7951e38: Work that finishes late no longer acts on something that has ended or changed:

  - `lr-push-to-talk` sends no more audio after a recording was cancelled or the control was disabled or removed. A normal stop still delivers the last part.
  - `lr-qr-code` and `lr-image-viewer` report no failure for a value or source that was replaced meanwhile.
  - `lr-alert`: `show()` and `hide()` called before the first render give way to a later call, and their promises also settle when the alert is removed.
  - `lr-selection-toolbar` reports no copy after it closed, and a late failure no longer marks a newer selection. `lr-json-viewer` and `lr-log-viewer` report no copy after copying was switched off or the copied content is gone. In a live log, a copied line that is still in a new `entries` array is confirmed on its new row.
  - `lr-live-chat` starts no tool, opens no stored conversation and downloads no picture for a conversation that was closed or replaced.
  - The WebGL2 graph cancels its frames in the window it is shown in.

## 2.1.0

### Minor Changes

- f8866c7: Add the zero-Three.js raw WebGL2 `@aceshooting/lyra-3d/graph-gl2` graph engine and use it as the default `<lr-graph engine="webgl">` backend when custom node renderers and glow are not requested.

## 2.0.3

### Patch Changes

- 0857930: Depend on three.js ^0.188.0.

## 2.0.2

### Patch Changes

- 316c4b2: Rename the engine-internal presentation storage report type so it no longer shares a name with the presentation-work storage interface.

## 2.0.1

### Patch Changes

- e5f579e: Generated views keep their `error` readiness after a failed render until an input is fixed, instead of returning to `loading`. The DevTools panel outlines a conditional element only while the view shows it, releases the inspected element of a rejected view, and forgets the records of a target replaced while the panel is outside the document. A stored dashboard record whose metadata is not an object is refused before its isolation checks run.

  In the 3D engines, a mount that cannot create its viewport can be retried, and graph and model engines keep their own copy of a style or visual state passed after mounting. Graph dragging stays accurate under a CSS transform, graph labels keep rendering after a resize, also when glow was on before the first frame, and extreme canvas sizes neither overflow nor lose the shorter edge. Panorama picks agree before and after a frame, and an object that claims another document or window no longer passes as panorama media. Model descriptors refuse hidden attributes and storage whose buffer reports another size; the real size counts toward the memory limit.

  In the document editor, Escape on a closed link tool closes its tooltip and then leaves the toolbar. A held or modified Escape no longer runs on into the discard prompt or the toolbar. Alt+F10 reaches the file or navigation tools while no formatting tool is enabled, and dismissing the native Open picker returns lost focus to the editor's controls. An SVG `url()` whose fragment follows a no-break space or another character that CSS does not treat as whitespace is refused as an external resource.

  In the map companion, a scene layer told of a style replacement during a WebGL context loss waits for the new style before it remounts.

  Turning off `coordinate-menu` on `<lr-map>` closes an open coordinate menu within the same update instead of scheduling another one.

  In the single-script build, the `optionalPeers` of one `start()` or `discover()` call apply to that scan only; a narrow or refused call no longer removes companion elements and flag artwork from a page that is already watched.
- e5f579e: Hardens the shared viewport and the points and panorama engines. Pointer picking, hover and panning now map client coordinates into the viewport's layout size, so they stay accurate under a CSS transform such as `scale()`. The backing store lowers its device pixel ratio when needed so that neither edge exceeds 8192 device pixels or the GPU's reported limits and its area stays within 33,554,432 device pixels; CSS sizes and coordinates are unchanged. Style palettes are read as at most 256 own data entries without running getters, iterators or array species, an overlong font family falls back to the default, and engines keep their own copy of the style they were given.

  Points label text keeps rendering correctly after a resize or device pixel ratio change, the label pass skips rows without text, segment lines are built without an interleaved copy, and point sizes share the admitted column. Label, axis and tick arrays are read by index as own data elements, never through custom iterators, with each axis and tick field read once. A mount whose setup throws releases its viewport, and an immersive presentation's inline return survives a context loss while it waits for a nonzero size and reports `restored()` once. Immersive support and sessions are taken from the window that owns the engine's canvas.

  Panorama pointer picks bring the field of view and hotspots up to date first and stop after a media failure, unchanged visual state no longer repaints every hotspot, and hotspot positions are computed once per revision. In a browser, panorama media is recognised by its platform interface, so media from another window is accepted and look-alike objects are refused; video observation follows the document presenting the canvas and keeps scheduling when that document has no window.

  Worker tasks report a throwing kernel factory, update or output post through `onError` in both worker and main-thread modes instead of throwing or retrying a deterministic failure on the main thread.

  In the graph engine, superseding a glow setup during `mount()` no longer tears the engine down, and a mount retired while it builds leaves no observer behind. A restored WebGL context resumes force layout only when the loss interrupted it, malformed layout frames stop layout instead of corrupting the scene, and a throwing decoration build releases everything it created. Spatial edges now show keyboard focus, dashed edges keep their own pattern, storage refusals carry `reason: 'budget'`, and `fit()` before mounting honors the pending point size. Pins, labels, dash patterns and orbit inputs are read once without running custom iterators, and label, fit and DAG passes do less work on large graphs.

  In the model engine, the format decoders now always read the variant that admission checked: short and indented ASCII STL files load, and a solid name with control characters that could disguise a binary face count is refused. Strided glTF accessors load when the last row has no padding or a row crosses a stride boundary, and many accessors over one strided view no longer multiply its memory. Materials that reuse a glTF texture share one descriptor. Empty PCD clouds load, OBJ sections of different primitive kinds keep their own materials, and OBJ sections that mix faces, lines and points, colored and uncolored vertices, or incomplete face references are refused as `unsupported`.

  Point colors outside the displayable range are clamped instead of failing the load, drawables without vertices are no longer items, and an item's position is the center of its own geometry without its child nodes. A failed `mount()` can be retried, a throwing `progress` listener no longer reports a model failure, and caller data that disposes the engine or supplies a newer revision while being read cannot install stale work. Aborting from inside a preparation step releases everything that step built, and worker results are validated for hidden members, shadowed array storage and projective matrices. Decoding, validation and preparation process values in blocks, which greatly reduces their overhead on large models.

  The internal map rendering layer tracks deleted framebuffers and failed state changes, refuses malformed arguments and storage detached during a reservation, reads each budget lease once, accepts glTF strides up to 252 elements, and can finish an interrupted renderer teardown after a context loss.

## 2.0.0

### Major Changes

- 9a4acc3: Harden public contracts, keyboard and accessibility behavior, security limits, lazy registration, and companion APIs for `36.0.0`.

  ### Breaking Changes & Migration Notes (`@aceshooting/lyra-ui`)

  - **Event detail types and immutability:**
    - `LyraToggleGroupEventMap['lr-change']`: `detail.previousValue` and `detail.option` are now required (`readonly string[]` and `LyraToggle`). Listeners can drop optional chaining; code constructing synthetic `lr-change` events must supply both fields.
    - `LyraRetrievalCompareEventMap['lr-chunk-select']`: `detail.chunkId` and `detail.sourceId` are now required (`string`). Synthetic producers must supply both fields.
    - `LyraDocumentViewerEventMap['lr-load']`: `detail` is now `PdfLoadDetail | PptxLoadDetail | NotebookLoadDetail | null` to match null-detail document renderers. Narrow `event.detail` for `null` before accessing payload fields.
    - `lr-rag-eval-dashboard` `lr-run-activate`: `detail` and `detail.run` are now frozen readonly snapshots (`LyraEventDetailSnapshot`). Clone before mutating inside event listeners.
  - **Snapshot properties, reflected attribute normalization, and clamping:**
    - `lr-known-date`: `parts` now returns a frozen snapshot (`Object.freeze`); assign a new object (`el.parts = { ...el.parts, day: '15' }`) instead of mutating in place. Clearing `min` or `max` removes the reflected attribute rather than reflecting `min=""` / `max=""`; update CSS selectors from `[min=""]` to `:not([min])`.
    - `lr-calendar-viewer` (`events`) and `lr-geojson-viewer` (`data`): converted to accessors that synchronously snapshot plain input data at assignment time (`lr-geojson-viewer` rejects own accessor getters without invoking them) and cancel superseded `src` fetches immediately. Pass plain objects and assign a new copy to update.
    - `lr-dataset-viewer`: admitted `table.rows` entries are frozen null-prototype objects (`Object.create(null)`), and empty `fields: []` short-circuits to empty rows. Use `Object.hasOwn(row, key)` or bracket access rather than `Object.prototype` methods directly on row objects.
    - `lr-random-content` (`animation`), `lr-resize-observer` (`box`), and `lr-transfer-manager` (`placement`): unsupported initial attribute values and programmatic assignments now normalize immediately on both property readback and the reflected host attribute (`'none'`, `'content-box'`, `'header'`).
    - `lr-pan-zoom`: out-of-range or non-finite `zoom` values clamp into `[minZoom, maxZoom]` on update for both `el.zoom` and the reflected `zoom` attribute. Set `minZoom`/`maxZoom` before (or in the same update as) assigning `zoom`.
    - `lr-export-button`: assigning `.rows` or `.columns` updates frozen snapshots synchronously without scheduling a redundant Lit render cycle.
  - **Lazy conditional child registration on granular entries:**
    - `lr-entity-dossier.js`, `lr-notification-list.js`, `lr-rag-eval-dashboard.js`, `lr-provenance-panel.js`, `lr-rag-answer.js`, and `lr-source-picker.js` now register their conditional child custom elements lazily via `defineLazyChildren(...)` on first render of the state that uses them (awaited by `updateComplete`; `HTMLElementTagNameMap` augmentations remain preserved). Consumers relying on synchronous transitive registration or server-rendering populated instances without the all-components entry should import the needed child entries explicitly.
  - **Keyboard, overlay, styling, and viewer contracts:**
    - `lr-page-rail`: `<button part="page">` now uses roving `tabindex` (`0` on the active/focused stop, `-1` on others); navigate between pages with Arrow/Home/End/Page keys or digit type-ahead.
    - `lr-json-viewer`: per-row `treeSource` copy buttons use `tabindex="-1"` integrated with roving keyboard focus (`ArrowRight`/`F2` from a row, `ArrowLeft` back to the row) rather than adding a Tab stop per mounted row; the toolbar copy button no longer stops `keydown` propagation.
    - `lr-mention-popover`: `[part="limit"]` now renders inside `[part="listbox"]` only while open (`role="option" aria-selected="false" aria-disabled="true"`), and `[part="option"]` transitions with `var(--lr-transition-interactive)`. Scope CSS and test selectors to `[part="listbox"] [part="limit"]` while open.
    - `lr-pdf-viewer`: `toolbar="compact"` buttons render centered inline SVG icons with localized `aria-label` names and no native `title` attributes instead of raw Unicode glyph text. Query compact toolbar controls by `part` or `aria-label`.
    - `lr-spreadsheet-viewer`: `fill` now propagates through `<lr-tab-group fill-body>` for tabbed workbooks; ensure parents hosting `<lr-spreadsheet-viewer fill>` supply a definite block size.
    - `lr-pptx-viewer`: a superseded `search()` promise now resolves `0` rather than returning a newer search's live count.
    - `lr-openapi-viewer`: `[part="base"]` now exposes `role="region"` and a localized default accessible name (`info.title` or `documentViewerLabel`) when no host `aria-label` is set; pass `aria-label=""` to suppress or `aria-label="..."` to override.
    - `lr-attachment-chip`: `--lr-attachment-chip-action-hover-bg` defaults to `color-mix(in srgb, var(--lr-color-text) var(--lr-color-mix-hover), transparent)` (12% theme hover mix). Set `--lr-attachment-chip-action-hover-bg: color-mix(in srgb, var(--lr-color-text) 8%, transparent)` to preserve the previous 8% fill.
    - Documented `@cssprop` default annotations on `lr-kbd`, `lr-lite-chart`, `lr-model-settings-panel`, `lr-prompt-input`, `lr-prompt-queue`, `lr-card`, and `lr-dataset-viewer` now match their rendered stylesheet fallbacks.
  - **Security and runtime limits:**
    - `styleMap()` (`@aceshooting/lyra-ui/utilities/style-map.js`): throws if non-empty static text precedes or follows `${styleMap(...)}` inside a `style` attribute. Move static declarations into the `styleMap({ ... })` object or a stylesheet.
    - Passive SVG sanitization (`lr-svg-viewer`, `lr-notebook-viewer`, `lr-icon`): rejects SVGs exceeding `100,000` elements or `256` levels of DOM nesting with `LyraResourceLimitError`.
    - Widget documents (`lr-widget-renderer`): `createWidgetDocument()` rejects `$bind` pointers over `16,384` characters (`TypeError`), `resolveTree()` returns `null` for over-length bindings, and `readWidgetPointer()` returns `undefined` for pointers exceeding `64` segments.
  - **Additive enhancements (`@aceshooting/lyra-ui`):**
    - `lr-duration-input` exposes reflected `appearance`, `pill`, `labelDisplay`, `:state(blank)`, and `data-invalid`.
    - `lr-retrieval-trace` discloses `stages` truncation via `<p part="limit" role="note">`.
    - `findUnscopedThemeInputs(root?)` is SSR-safe when `document` is undefined.

  ### Companion Package Changes & Migration Notes

  - **`@aceshooting/lyra-gen` (major):** `parseToolInput()` now rejects duplicate JSON keys and unsafe prototype keys (`__proto__`, `constructor`, `prototype`); `exportLyraTemplate()` explicitly rejects `visible`, `checks`, and `computes` directives while merging `defaults`, `hostOwned`, and `a11y.label`; `recovery: 'isolate'` refuses isolating a binding owner still referenced by a surviving node; expandable block roles reject unsupported directives (`reads`, `liveReads`, `dataQuery`, `itemReads`, `computes`); `subsetCatalog()` enforces target primitive dependencies for expandable blocks; `createSurfaceState`, `createSnapshot`, and `createAction` accept optional `limits`; `exportableNodes(source, options?)` adds a 2-argument overload; adds registration-free `@aceshooting/lyra-gen/devtools.class.js`.
  - **`@aceshooting/lyra-docs` (minor):** exports `DocxDocumentToolsPlacement`, `DocxEditorZoom`, `DocxFileRequestDetail`, `DocxToolbarDensity`, `DocxToolbarLayout`, and `DocxToolbarPlacement`; hardens SVG `<style>` inspection against comment/chunk splits, nested `<style>`, CSS backslash escapes, and `image-set(`; resets stale `imageReplacementIntent`; caps `AvailabilityMemo`; uses measured chart-title/legend sizing.
  - **`@aceshooting/lyra-3d` (major):** rejects `ResizableArrayBuffer`-backed typed arrays at engine admission boundaries and excludes unexported `dist/map/*` and `dist/model/model-asset.*` from the npm tarball; accepts cross-realm typed-array views; adds optional `direction?: 'ltr' | 'rtl'` on `Lyra3dStyle`; fixes worker fallback/error cleanup, panorama/points/graph/model admission and mount error recovery, XR allocations, reduced-motion graph settle, and glTF texture `colorSpace` caching.
  - **`@aceshooting/lyra-map` (minor):** adds `SceneLayer.setInteraction(state)` and `FakeMap.addPreparedFeatures()`; defaults omitted `host.reducedMotion` to the media query; narrows `package.json#sideEffects`; fixes `observeContextLoss()` reporting, `registerMarkers()` rollback, and failed async `setStyle` metadata restoration.
  - **`@aceshooting/lyra-flags` (major):** exported singleton maps (`FLAG_LOADERS`, `FLAG_LOADERS_DETAILED`, `FLAG_LOADERS_COMPACT`, `FLAG_URLS`) are now `Object.freeze()`d and `engines.node` is raised to `>=22`; adds `./standard/bulk` subpath export (`flagUrls`, `createFlagUrlResolver`).
  - **`@aceshooting/lyra-cdn` & `@aceshooting/lyra-translations` (patch):** removes global `ignoreAnnotations: true`, deduplicates `tslib`, adds atomic staging builds and `lint`/`test:coverage` scripts in `lyra-cdn`; hardens `compactCatalog()` string-literal parsing in `lyra-translations`.

### Patch Changes

- 9ef6b88: Improve reliability, accessibility, localization, bundle splitting, and runtime performance across the component library and companion packages:

  - Harden EPUB XML preflight and archive reuse in `lr-ebook-viewer`, guard inherited direction/locale reads, repair form control validation/focus/readonly synchronization, and protect cross-realm DOM, observer, and revoked-Proxy paths.
  - Prevent ancestor text-wrap/transform bleed into overlay surfaces, avoid phantom empty layout gaps, improve quiet-text WCAG contrast on filled/tinted surfaces, preserve native modified-click link semantics, and add `[part="error"]` to `lr-openapi-viewer`.
  - Eliminate eager first-render layout flushes, scroll/resize layout thrashing, and per-item Intl/snapshot allocations; lazy-load conditional child components and hierarchy source runtimes; deduplicate shared listbox, hover-bridge, layout, and browser-registry internals.
  - Harden and optimize `@aceshooting/lyra-gen`, `@aceshooting/lyra-docs`, `@aceshooting/lyra-3d`, `@aceshooting/lyra-map`, `@aceshooting/lyra-flags`, and `@aceshooting/lyra-cdn`.
- 58641bb: Harden the document viewers (document preview and viewer, DOCX, ebook, email, GeoJSON, highlight layer, HTML, include, model, notebook, OpenAPI, page rail, PDF, PPTX, spreadsheet, SVG and XML), the shared internal core, overlay, form, collection, viewer-source, sanitizer and widget modules, and the lyra-gen, lyra-docs, lyra-3d, lyra-map, lyra-flags, lyra-cdn and lyra-translations companions. lyra-flags adds a `./package.json` export.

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
