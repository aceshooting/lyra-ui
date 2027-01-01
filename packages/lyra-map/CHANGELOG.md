# @aceshooting/lyra-map

## 2.4.1

### Patch Changes

- 258cb66: Removing a map while its workers are still busy no longer reports "Actor removed" as an uncaught error. This showed up in Firefox browser tests that remove or reconnect a map with GeoJSON sources. Code that waits for a worker request still receives the `AbortError`.

## 2.4.0

### Minor Changes

- d5d6507: TypeScript now recognizes imports of the published CSS files without extra declarations from a bundler. The stylesheet paths and contents stay the same.
- da27ab3: - The renderer is generated from MapLibre GL JS 6.23.1 instead of 6.22.0. Each style change and each removed map now frees all of its textures, framebuffers and buffers, and ground fog also shows on the globe with terrain.
- 1bf2fa5: - A map scene and custom 3D layers recover after the browser drops and restores the WebGL context, and a failed frame leaves the map's own WebGL state as it was. For this, `createSceneBridge()` and `createSceneLayer()` also listen for `webglcontextlost` and `webglcontextrestored` on the map that you pass. A MapLibre map accepts both. They are optional for a wrapper of your own: if its `on()` throws on these names, the scene follows the events of the canvas, as before.
  - Replacing the style or removing the map stops pending scene work, workers and their blob URLs.
  - A scene repaints when terrain data arrives, and fractional pixel ratios no longer count as a size mismatch.
  - `@aceshooting/lyra-map/pmtiles` checks the archive header and limits TileJSON to 64 levels and 50,000 nodes. A tile address can omit the extension. If present, it must be mvt, pbf, mlt, png, jpg, jpeg, webp or avif. The byte limit `maxTileJsonBytes` applies before the tile addresses are checked.
  - The Vite plugin leaves server and SSR builds alone and keeps separate state per environment.
  - After a worker script fails to load, the next map starts new workers instead of waiting for the dead ones. An uncaught error in a worker that already works is reported and no longer stops it.
  - TileJSON is checked when a source loads: malformed fields, bounds far outside the world and tile addresses with one of these schemes make the source fail: `javascript:`, `vbscript:`, `file:`, `data:`, `blob:`, `about:`, `mailto:`, `tel:`, `sms:`, `ws:`, `wss:` and `ftp:`. Only a raster source with its `tiles` in the style may use base64 `data:` images (PNG, JPEG, WebP or AVIF). Any other scheme that is followed by `://` is kept for `transformRequest` or `addProtocol()`.
  - A style is limited to 100,000 values and 256 levels. The inline `data` of its sources does not count toward the 100,000 values; all of it together may hold 5,000,000.
  - The code that reports completed frames loads only when a scene uses it.
  - When several `setStyle()` calls overlap, only the last one is applied, also when the style URLs load out of order. A canceled style URL reports no error.
  - A `setStyle()` call made inside `transformStyle`, or by a listener of a style error, is the one that is applied.
  - TileJSON tile addresses treat only plain placeholders such as `{z}` as template tokens.
  - A style that a `setStyle()` call inside its own `transformStyle` replaces no longer reports a validation error, also with `diff: false` and for the first style.
  - When a `setStyle()` call made from the `style.load` event of another style fails, the map keeps the address of the style that it shows.
  - When a style change is stopped halfway, the map keeps the address of the style that it shows.
  - A `setStyle()` call with `transformStyle` that waits for the first style no longer replaces the style of a newer call, and the map keeps the address of the first style in the meantime.
  - Removing a map with a default `transformStyle` cancels a style URL that is still loading.
  - A style object can be changed right after it is passed to the map, also when the map has no loaded style yet; the map shows it as it was.
  - `prepareFeatures()` releases its abort listener also when the options object gets another signal in the meantime.
  - PMTiles: tile addresses of an archive URL that ends in a slash keep that slash, and TileJSON offers no zoom above the `maxZoom` option. An archive without a zoom level up to `maxZoom` fails with `invalid-response`.
  - When the code that reports completed frames cannot be loaded, the scene reports `engine` once and its completion port does nothing. Before it has loaded, the port has the same limits as after, and a scene that ends while it loads leaves no listener.
  - After a scene layer is removed, `pick()`, `items()` and `setInteraction()` no longer reach it when another layer takes its id.

### Patch Changes

- f1bbd93: Large GeoJSON sources reach the map worker in less time and with less work on the page's thread.
- 8a4a430: Map workers now report message encoding and decoding failures to the caller and release pending requests. Preparing a style resolves layer references once across all workers.
- 1b9bbae: `lr-av-player` reports cue failures during playback and drops notices for sources that have already changed.

  Maps apply zoom limits to archives with an unspecified maximum and handle style changes while the previous style is still loading.

  Context menus keep the latest opening request while their dropdown loads and track form anchors even when fields share names with browser methods. Sheets and graphs keep keyboard focus on the intended control. Form summaries omit fields with no matching form.
- 1ba893e: - PMTiles: TileJSON from your own `getTileJson()` offers no zoom above 30 when `maxZoom` is 30 or not set. Higher tiles were refused.
- 454c7ce: Terrain sampling now takes the next batch from the waiting points without scanning every point already processed.

## 2.3.2

### Patch Changes

- 5f54ad8: Update the bundled `earcut` to 3.3.0 and `zustand` to 5.1.1.

## 2.3.1

### Patch Changes

- 316c4b2: Add a `default` condition beside `import` in every export entry, filter the Vite plugin transform to modules carrying the worker bridge marker, and track the reviewed changed-source list in a fixture the build rewrites.

## 2.3.0

### Minor Changes

- 761d74b: Update the modular renderer to MapLibre GL JS 6.22.0, the style specification to 27.6.0, the GeoJSON tiler to 7.1.1, the vector tile encoder to 4.3.5, the MapLibre tile codec to 1.6.0 and Earcut to 3.2.5. The renderer loads ground fog with the sky programs and shares the new worker layer constructors with the main style factory. Generated JavaScript omits build paths and duplicate documentation while retaining license and tree-shaking annotations. The public declarations still include API documentation.

## 2.2.2

### Patch Changes

- e5f579e: Generated views keep their `error` readiness after a failed render until an input is fixed, instead of returning to `loading`. The DevTools panel outlines a conditional element only while the view shows it, releases the inspected element of a rejected view, and forgets the records of a target replaced while the panel is outside the document. A stored dashboard record whose metadata is not an object is refused before its isolation checks run.

  In the 3D engines, a mount that cannot create its viewport can be retried, and graph and model engines keep their own copy of a style or visual state passed after mounting. Graph dragging stays accurate under a CSS transform, graph labels keep rendering after a resize, also when glow was on before the first frame, and extreme canvas sizes neither overflow nor lose the shorter edge. Panorama picks agree before and after a frame, and an object that claims another document or window no longer passes as panorama media. Model descriptors refuse hidden attributes and storage whose buffer reports another size; the real size counts toward the memory limit.

  In the document editor, Escape on a closed link tool closes its tooltip and then leaves the toolbar. A held or modified Escape no longer runs on into the discard prompt or the toolbar. Alt+F10 reaches the file or navigation tools while no formatting tool is enabled, and dismissing the native Open picker returns lost focus to the editor's controls. An SVG `url()` whose fragment follows a no-break space or another character that CSS does not treat as whitespace is refused as an external resource.

  In the map companion, a scene layer told of a style replacement during a WebGL context loss waits for the new style before it remounts.

  Turning off `coordinate-menu` on `<lr-map>` closes an open coordinate menu within the same update instead of scheduling another one.

  In the single-script build, the `optionalPeers` of one `start()` or `discover()` call apply to that scan only; a narrow or refused call no longer removes companion elements and flag artwork from a page that is already watched.
- e5f579e: Hardens scene layers, terrain sampling, prepared layers and style preparation.

  Scene bridge: terrain sampling no longer saves and restores the full WebGL state for fence polls and buffer readback, and cancelling a sample batch does no GL work. Disposing, hiding or replacing a bridge from inside a native callback defers the cleanup until that callback returns. A refused terrain registration keeps the previous packet's registrations, a restored context waits for a pending style, and visibility tracking follows the canvas when another document adopts it.

  Custom layers: a failed installation is reported once instead of being retried on every frame, a preparation that fails after its style changed releases everything it created, native lookups that throw stay isolated, and an unusable pixel ratio falls back to one. An invalid `setInteraction()` value keeps the last accepted state. The `SceneBridge` type no longer lists `setInteraction()`: the bridge never had that method, so a call always threw. `SceneLayer` still has it.

  Prepared layers now always land directly beneath their anchor when anchored and unanchored layers are mixed, and `@aceshooting/lyra-map/testing` uses the same order and refuses the same unknown anchors and cycles. Style requirements are copied with cycle, depth and accessor checks before an empty style is created, and a superseded style diff no longer records its URL or fonts.

  Scene descriptors created in another window are accepted, and marker, terrain-point and resource accounting is now incremental, so large packets no longer cost quadratic time.
- 0506319: Update the map style specification dependency to 27.4.0 and refresh its bundled notice.

## 2.2.1

### Patch Changes

- fbae3ab: Update the map style specification dependency to 27.2.0 and refresh its bundled notice.

## 2.2.0

### Minor Changes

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

## 2.1.1

### Patch Changes

- Updates the `@maplibre/maplibre-gl-style-spec` dependency to 27.1.0.
- 7772f97: Preserve coordinates and timestamps in geolocation and out-of-bounds events, and include the browser's error code and message when geolocation fails.

## 2.1.0

### Minor Changes

- e0691d4: Add a renderer-free testing entry for map state, cameras, overlays, controls and host interactions in Node and jsdom.
- d3fceee: Model the keyed overlay-group contract in the fake map host of `@aceshooting/lyra-map/testing`: `setOverlayGroup()`, `removeOverlayGroup()` and merged `overlays`, `images` and `styleOverrides` in the real order.
- 40935b2: Update the modular renderer to MapLibre GL JS 6.20.0 and its GeoJSON tiler to 7.0.1. The renderer supports additional layer blend modes and data-driven fill extrusion opacity, and avoids duplicate clusters at the antimeridian.

  The installed MapLibre v6 example now emits 2,835,820 raw bytes across 35 files.

## 2.0.5

### Patch Changes

- 278fa49: The map worker plugin now type-checks in Vite 8 and Vite Plus configurations. Its declaration describes the hooks it implements, so each application can use its own Vite types.

## 2.0.4

### Patch Changes

- 85a83ca: Update the bundled MapLibre tile codec (`@maplibre/mlt`) from 1.3.0 to 1.4.0. The build emits one additional engine module, bringing the map archive to 694 files. The npm companion and the single-script CDN distribution include the refreshed runtime.

## 2.0.3

### Patch Changes

- 83d57fd: The README documents the Content Security Policy directives needed for the worker, styles, tiles, glyphs, sprites and control icons, with a minimal example policy.
- ae5bd50: Update the map style specification dependency to 27.0.0 and refresh its bundled notice.
- 404b4e4: The Vite worker plugin inserts the emitted worker reference verbatim, so a reference id containing `$` sequences no longer corrupts the built worker URL.
- eb3ac64: The published `package.json` no longer carries the repository's internal `scripts`, `devDependencies` or package-manager pin, so consumers see only the fields that describe the package.

## 2.0.2

### Patch Changes

- 1dc5edc: Update the map style specification dependency to 26.11.0 and refresh its bundled notice.

  The renderer adds two style specification helpers and drops the former extension helper, bringing the map archive to 693 files. The archive file limit increases by one.

## 2.0.1

### Patch Changes

- 55c733d: - **Breaking:** `lr-agent-workspace` stops the generic control-state events of its built-in children (native `input` and `change`, `lr-change`, `lr-invalid`, disclosure and show/hide events) at its boundary. Child intents such as `lr-load-more`, chunk, citation and tool activation, clipboard and export events keep bubbling out of the host.
    - Migration: listen on the workspace's own events, or read the composer's state through the workspace properties instead of a `change` listener above the host.
  - **Breaking:** `lr-prompt-input` and `lr-model-settings-panel` keep their embedded pickers' request and popup events inside; `lr-prompt-input` also keeps the pickers' `lr-input` from reaching the host as its own.
    - Migration: an `lr-input` listener above `lr-prompt-input` now hears only the prompt's own input; observe the model or voice choice through the host's documented properties and events.
  - **Breaking:** `lr-geojson-viewer` keeps every `lr-map-*` event of its internal map inside the viewer.
    - Migration: render `lr-map` directly when an application needs its map events.
  - **Breaking:** `lr-markdown` routes only unmodified primary link activations.
    - Migration: listen for `click` directly to handle modified or previously canceled link clicks.
  - **Breaking:** `lr-notebook-viewer` no longer loads remote images from markdown cells and keeps nested markdown link activations from reaching the host. No option restores remote image loading.
  - **Breaking:** `lr-archive-viewer` no longer shows the "File"/"Folder" text beside every entry; it stays available to assistive technology through the new `entry-kind` part.
    - Migration: override the visually hidden `::part(entry-kind)` styles to show the text again.
  - `lr-tree` and `lr-file-tree` with a `treeSource` let keys a row does not handle, such as Escape and application shortcuts, reach document and ancestor listeners, so an enclosing dialog or drawer closes on Escape.
  - Editor data and the manifest list the defaults of accessor-backed attributes, such as `lr-chat-composer`'s `actions-layout` and `status`, `lr-audio-visualizer`'s `mode` and `state`, and every `autocorrect`.
  - `@aceshooting/lyra-map`: update the style-spec dependency to 26.9.0; the third-party notices name the installed version.

## 2.0.0

### Major Changes

- e49aab5: Update the modular renderer to MapLibre GL JS 6.19.0. Maps can use the new line,
  fill and raster blend modes, read their request transform with `getTransformRequest()`,
  and supply a Trusted Types policy with `setTrustedTypesPolicy()`. Globe camera math
  loads when a style requests the globe or vertical perspective projection.

  Update direct gesture-handler construction, custom handler animation results, and calls to
  low-level feature query and painter methods as described in the Lyra Map 2.x migration guide.
  Sandboxed pages can use modular workers when the server permits cross-origin module requests.
  The `lr-map` component supports both Lyra Map 1.x (from 1.5.2) and 2.x.

  Load geolocation controls without worker codecs or unused projection solvers.

## 1.5.2

### Patch Changes

- a7eeb1d: Preserve scene-completion observations with the native default overdraw setting and sky rendering before custom layers. Malformed frame flags and actual drawing after the custom layer still prevent an observation.

  The native-frame correction adds 98 unpacked archive bytes with no added files. Its unpacked package ceiling advances to the next 64-byte boundary above the measured archive; the compressed size and file-count limits stay unchanged.
- 9c67698: Prevent a scene replacement from reporting an installed state after a failed native callback retires its layer. Validate the native installation lifetime during reconciliation and commit so later accepted input can recover with a drawable scene.

  The lifetime guards add 204 unpacked runtime bytes to the map archive. Its unpacked size ceiling moves to the next 64-byte boundary above the measured 4,308,548 bytes; compressed size and file-count limits stay unchanged.

## 1.5.1

### Patch Changes

- 2060c47: Update the map style-spec dependency and refresh browser testing, DOM, and AI integration tooling. Preserve accurate coverage for unexecuted callbacks when merging results with the updated browser test runner.

  Keep the supported PapaParse peer range when refreshing development dependencies.

  The updated map style specification adds OKLCH color parsing and interpolation. Its verified archive grows by 2,185 compressed bytes and 5,365 unpacked bytes, with the same 677 files. Advance only the exceeded map size limits to the next 64-byte boundaries.
- 57fb2a3: Refresh dependency versions and generated package artifacts. Qualify the latest optional peers while preserving supported consumer ranges, and update the map style specification dependency to 26.6.0. Rebuild the document engine with Vite 8.3.8 and the reviewed ProseMirror model 1.25.13 dependency.

  Retain coverage counter safeguards and the dev-server dependency security patch with the upgraded test runner.

  The map dependency rebuild changes the archive from 1,051,147 to 1,051,391 packed bytes while reducing unpacked bytes from 4,295,831 to 4,295,701, with the same 677 files. Advance only the exceeded packed ceiling to the next 64-byte boundary, 1,051,392 bytes.
- 303f750: Release map, visibility and canvas observers when scene bridge construction fails during listener registration or input subscription. Failed construction no longer retains callbacks for a bridge the caller never received. Keep releasing the remaining observers and graphics resources when one listener removal throws, preserving the original construction error.

  The required cleanup increases the map archive from 1,051,117 to 1,051,147 packed bytes and from 4,295,602 to 4,295,831 unpacked bytes, with the same 677 files. Advance only the exceeded archive ceilings to the next 64-byte boundaries, 1,051,200 and 4,295,872 bytes.

  The packed MapLibre consumer, including the scene-report validation and native-control guards, measures 2,525,671 raw bytes across 52 emitted files. Set its raw limit to the next 64-byte boundary, 2,525,696 bytes; retain its existing dependency and file checks.

## 1.5.0

### Minor Changes

- e93aebb: Add `createSceneLayer(map, layer, host)` to `@aceshooting/lyra-map/scene` for trusted custom 3D layers. A layer's `create(context)` receives the map's WebGL2 context and geographic services, and each frame provides projection matrices, a shader prelude for Mercator and globe, tile-local encoding and sea-level or terrain-relative altitude resolution through the engine's elevation query. The returned handle reinstalls a fresh instance after style replacement and WebGL context restoration, disposes on removal or signal abort, reports `loading`, `ready` and `unavailable` states, and forwards picking to the current instance. The scene entry now also exports the `MapCustom3dLayer`, `MapLayerContext`, `MapLayerFrame`, `MapLayerInstance` and geographic frame types. The default map entry does not load the bridge.

## 1.4.0

### Minor Changes

- 42909df: Update the renderer engine to MapLibre GL JS 6.16.0, rebuilt from the reviewed 6.16.0 source with the same asynchronous feature preparation and shared module worker.

  - The `transformStyle` map option applies a style transformation from construction on, and later `setStyle()` calls reuse it unless they pass their own.
  - `setMaxBounds()` can constrain one axis only: use `-Infinity` and `Infinity` for an unconstrained longitude range with finite latitude limits.
  - Maps keep loading after a mobile browser shuts down their background workers. On return to the foreground the workers are pinged and, if they do not answer, restarted. Each map then rebuilds its style and fires `webglcontextlost` and `webglcontextrestored`, as after a WebGL context loss. The rebuilt style exists when `webglcontextrestored` fires and keeps images added with `addImage()`. Liveness checks are answered without waiting for pending feature preparation.
  - `importScriptInWorkers()` loads each URL once and loads it again into replacement workers. The `GlobalDispatcher`, `GlobalDispatcherEventType`, `CustomMessageHandler` and `MessageHandler` types are exported.
  - Fixes: a resize between WebGL context loss and its event no longer shrinks the map to one pixel; expired vector tiles reloaded with an unchanged ETag no longer fail; `font-faces` characters keep their glyphs after a glyph range downloads; a constant `line-dasharray` without dash positions no longer throws; `GeoJSONSource.getBounds()` accepts `null` geometries and `updateData()` no longer applies a queued update to a feature that a later call adds again; images added with `addImage()` appear in tiles reloaded across 180°; vector tiles past the source maxzoom load when slicing leaves a one-point line; terrain no longer draws flat at the DEM source's minzoom; `queryRenderedFeatures()` finds all of a GeoJSON polygon whose ring is not closed.
  - The vector tile encoder is updated to 4.3.3.
- 302a6a0: Add the optional `@aceshooting/lyra-map/scene` entry for owned geographic circle markers, with immutable render inputs and explicit visibility, style and disposal lifecycle controls. Terrain sampling retains the full GL state profile. Installation status describes the accepted marker layer without asserting completed terrain sampling or visible pixels.

### Patch Changes

- ee377e2: Avoid requesting an unsupported fog matrix when drawing globe terrain. Globe terrain continues to render without fog, while Mercator terrain retains its existing fog calculation.

## 1.3.1

### Patch Changes

- 074e36a: Prepare map feature families from an isolated metadata snapshot without traversing GeoJSON coordinates, properties, or unused layer payloads. Full style replacement continues to snapshot the complete style.

## 1.3.0

### Minor Changes

- ffb5c06: Add bounded, cancellable prepared source and layer mutations with best-effort rollback, and reset worker bridge tracking for watch rebuilds.

### Patch Changes

- e2701e9: Remove unreachable guards and fallbacks found while bringing the companion packages to full test coverage. Behavior is unchanged.
- 6da5b00: Keep an unused modular renderer import free of worker asset warnings. The Vite plugin supplies the actual worker URL only for configured map consumers; constructing a map without worker setup still reports the configuration error.
- 3cc71c2: Keep mention caret measurements explicitly text-only, avoid excessive backtracking when parsing malformed 3D color values, and escape embedded values when generating map modules.
- d84c719: Validate constrained message, notebook, form, calendar, formatter and provider inputs before rendering or emitting state. Preserve documented fallbacks for unknown lookup keys and reject forged restored files. Bound signature restoration by inspected input positions.

  Validate map resource metadata before rendering, keep explicit source and protocol registration authoritative, and preserve arbitrary valid sprite identifiers across worker transport. Unknown flag codes now consistently resolve to undefined across package entry points.

## 1.2.0

### Minor Changes

- 5112ff8: Update the renderer engine to MapLibre GL JS 6.15.0, rebuilt from the reviewed 6.15.0 source with the same asynchronous feature preparation and shared module worker.

  - New upstream APIs are exported: `addProjection()`, `removeProjection()`, the built-in `identity` projection and the `{bbox}` tile URL token for maps in a custom planar coordinate reference system (experimental), plus the `CRS`, `TileMatrixSet` and `DragRotateOptions` types.
  - The `dragRotate` map option accepts `{around: 'pointer'}` to rotate and tilt around the point under the pointer, and `{around: 'center', movement: 'circular' | 'linear'}`, which replaces the now-deprecated `aroundCenter` option.
  - Tiles load faster because point labels in the tile buffer, which the neighbouring tile draws, are skipped; vertical labels rendered with `font-faces` use OpenType vertical forms.
  - Fixes: maps no longer stop loading tiles in Safari 26.6 and later after the page was in the background; the camera no longer drops to sea level while terrain under the centre loads; terrain finds its DEM data when the DEM source's maxzoom is below the terrain tile zoom; `load` and `idle` no longer fire early when one tile fails; Brahmic-script labels (Devanagari, Thai, Telugu) no longer mix fonts or drop letters with a glyphs URL; line layers no longer show a grid along tile borders in overzoomed tiles with extents above 4096; globe dragging keeps full precision; `setWorkerUrl()` no longer misreads a `.cjs` marker in a query or fragment.
  - The popup close button is built without `innerHTML`.
  - The GeoJSON tiling dependency is updated to 6.3.0, so a feature without coordinates appears once `updateData()` gives it some.

## 1.1.0

### Minor Changes

- cb8c8c5: Refresh dependency resolutions and security overrides, and bound nested pattern processing and numeric formatting in development dependencies. The dependency upgrade command now refreshes transitive dependencies and verifies that required security patches are installed.

  Update the map renderer's GeoJSON tiling dependency, including its optional `worldCoordinates` option and clipping fixes.

  Refresh the document editor's bundled numeric parsing dependency for corrected nonnumeric and leading-zero handling.

## 1.0.0

- Initial modular renderer based on MapLibre GL JS 6.14.0, with dynamically loaded source, layer, projection and terrain features.
- Prepare imperative mutations with `Map.prepareFeatures()` and standalone styles with `prepareStyle()`.
- Preserve synchronous map mutations after preparation and guard asynchronous style changes against replacement and disposal.
- Share feature modules between the renderer and its module worker. Configure the Vite worker plugin or provide an explicit worker URL.
- Export the renderer API, individual controls, stylesheet and worker, with TypeScript declarations and source provenance.
