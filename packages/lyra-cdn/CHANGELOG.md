# @aceshooting/lyra-cdn

## 39.0.5

No changes in this release.

## 39.0.4

No changes in this release.

## 39.0.3

No changes in this release.

## 39.0.2

No changes in this release.

## 39.0.1

No changes in this release.

## 39.0.0

### Major Changes

- 6a5bb83: `start()` of `lyra-ui.loader.js` loads the catalog of the page language and follows later changes of `lang`, as the automatic start does. A page that calls `start()` itself and sets another `lang` now shows translated texts; set `lang="en"` to keep English.

### Minor Changes

- d5d6507: TypeScript now recognizes imports of the published CSS files without extra declarations from a bundler. The stylesheet paths and contents stay the same.
- 1bf2fa5: - `<lr-xlsx-editor>` loads when it first appears, and `lyra-docs-xlsx.js` exports the XLSX functions of `@aceshooting/lyra-docs`.
  - New stylesheets, the same files as in `@aceshooting/lyra-ui`: `preferences.css`, `tokens-root.css`, `reservations.css`, `palette.css`, `looks/shadcn.css`, `looks/material.css`, `looks/data.css`, `looks/terminal.css`, `looks/high-contrast.css` and `surfaces/glass.css`.
  - `start()` and `discover()` also accept a document that is not HTML, such as an XHTML or SVG page.
  - The `data-lyra-*` options of the loader's script tag also apply in an XHTML or SVG page.

  `start()` and `discover()` work for the document of a same-origin frame in every browser, for core components and companion elements: the loader runs a copy of itself in the frame. Before, the elements stayed empty in Chromium. A frame whose `Content-Security-Policy` or `sandbox` refuses the script is reported with a clear message. A frame that is removed during a scan gives an empty list, and `stop()` in the page leaves a watch that the frame runs itself alone; each of the two watches uses its own options, also for elements that are added later. Frames with XHTML or SVG content work in WebKit too, unless the loader's tag has `integrity`: that call fails with a message. There the loader adds an inline script, so a frame whose policy refuses inline scripts must accept the `nonce` of the loader's tag. A frame of another origin, whose `contentDocument` is `null`, gives an empty list and leaves the page and its watch alone.

### Patch Changes

- 8a4a430: Calling `stop()` now settles a pending `start()` on a same-origin frame with an empty list even while its component or locale chunks are still loading.
- da27ed7: Locale slices take less space by grouping message keys with common prefixes. Each npm slice still loads independently. The CDN shares identical key lists across locales and inlines small helpers to reduce requests.

## 38.4.0

No changes in this release.

## 38.3.0

No changes in this release.

## 38.2.0

No changes in this release.

## 38.1.1

No changes in this release.

## 38.1.0

### Patch Changes

- 316c4b2: Smoke-test the standalone phone-number entry and the opt-in autoload lifecycle events.

## 38.0.0

### Major Changes

- **Breaking change.** The single-script build includes Lyra UI 38. Links in `lr-pptx-viewer` and `lr-notebook-viewer` now emit `lr-link-activate` without opening a page. Inspect `event.detail.href` before opening the destination. Use `links="off"` to disable links or `links="native"` for trusted documents to open HTTP(S) links in a new tab unless the event is canceled.

### Minor Changes

- `lr-openapi-viewer` supports larger references, with a default download limit of 25 MiB. Set `max-bytes` to change it.
- `lr-input` and its number, native time and recurrence variants explain validation errors in the field’s locale.

## 37.0.0

### Patch Changes

- e5f579e: Generated views keep their `error` readiness after a failed render until an input is fixed, instead of returning to `loading`. The DevTools panel outlines a conditional element only while the view shows it, releases the inspected element of a rejected view, and forgets the records of a target replaced while the panel is outside the document. A stored dashboard record whose metadata is not an object is refused before its isolation checks run.

  In the 3D engines, a mount that cannot create its viewport can be retried, and graph and model engines keep their own copy of a style or visual state passed after mounting. Graph dragging stays accurate under a CSS transform, graph labels keep rendering after a resize, also when glow was on before the first frame, and extreme canvas sizes neither overflow nor lose the shorter edge. Panorama picks agree before and after a frame, and an object that claims another document or window no longer passes as panorama media. Model descriptors refuse hidden attributes and storage whose buffer reports another size; the real size counts toward the memory limit.

  In the document editor, Escape on a closed link tool closes its tooltip and then leaves the toolbar. A held or modified Escape no longer runs on into the discard prompt or the toolbar. Alt+F10 reaches the file or navigation tools while no formatting tool is enabled, and dismissing the native Open picker returns lost focus to the editor's controls. An SVG `url()` whose fragment follows a no-break space or another character that CSS does not treat as whitespace is refused as an external resource.

  In the map companion, a scene layer told of a style replacement during a WebGL context loss waits for the new style before it remounts.

  Turning off `coordinate-menu` on `<lr-map>` closes an open coordinate menu within the same update instead of scheduling another one.

  In the single-script build, the `optionalPeers` of one `start()` or `discover()` call apply to that scan only; a narrow or refused call no longer removes companion elements and flag artwork from a page that is already watched.
- e5f579e: Hardens the companion packages and how they are assembled.

  `@aceshooting/lyra-cdn`: the loader reads its attributes from the marked or configuring script tag, whatever the case of `type="module"`, and never from an unrelated module script. `data-lyra-optional-peers` now also governs the companion elements and flag artwork, ignores the case of `all` and `none`, and treats a value that names no peer as the default. Companions load for a `start()` or `discover()` that runs before the document is ready. `stop()` also ends the language watch, a newer language ends an older catalog load, and a catalog request that fails is reported in the console. The bundle carries the compact locale catalogs that `@aceshooting/lyra-translations` publishes.

  `@aceshooting/lyra-flags` and `@aceshooting/lyra-ui`: the `flag-peer-bulk-standard.js` registration imports `@aceshooting/lyra-flags/standard/bulk`, so a bundler no longer emits one loader chunk per country beside the shared table. Every shipped flag is checked to be a passive drawing.

  `@aceshooting/lyra-ide`: references between companion modules in `custom-elements.json` now name the modules the manifest lists, and the editor data is validated and replaced as a whole.

  `@aceshooting/lyra-translations`: a refused assembly keeps the previous catalogs, a locale missing from the build is reported, and the freshness check reads catalogs as data instead of running them.

## 36.2.0

No changes in this release.

## 36.1.0

No changes in this release.

## 36.0.1

No changes in this release.

## 36.0.0

### Patch Changes

- 58641bb: Harden the document viewers (document preview and viewer, DOCX, ebook, email, GeoJSON, highlight layer, HTML, include, model, notebook, OpenAPI, page rail, PDF, PPTX, spreadsheet, SVG and XML), the shared internal core, overlay, form, collection, viewer-source, sanitizer and widget modules, and the lyra-gen, lyra-docs, lyra-3d, lyra-map, lyra-flags, lyra-cdn and lyra-translations companions. lyra-flags adds a `./package.json` export.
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

## 35.4.0

### Patch Changes

- 92840a8: Update the DOCX editor’s ZIP reader and writer to fflate 0.8.4. This fixes a decompression hang and improves compatibility with archives opened in Windows Explorer.

  The CDN bundle includes the updated DOCX engine, Chart.js 4.6.3 and Shiki 4.6.1. Its archive measures 17,575,087 bytes compressed and 66,245,669 bytes unpacked across 2,780 files.

## 35.3.1

No changes in this release.

## 35.3.0

No changes in this release.

## 35.2.0

No changes in this release.

## 35.1.0

No changes in this release.

## 35.0.0

No changes in this release.

## 34.0.0

### Patch Changes

- 124c34c: Discover companion elements in open shadow roots through the same autoloader that upgrades core components. A companion load failure leaves other elements usable. Flag assets load when discovery finds a flag, so text-only locale pickers skip the flag resolver.
- 1675eb5: Document the utility stylesheet and class required to hide a container until its custom elements upgrade, and clarify how the loader clears cloak markers.

## 33.11.0

No changes in this release.

## 33.10.0

No changes in this release.

## 33.9.0

No changes in this release.

## 33.8.1

No changes in this release.

## 33.8.0

No changes in this release.

## 33.7.0

No changes in this release.

## 33.6.0

No changes in this release.

## 33.5.0

No changes in this release.

## 33.4.0

### Patch Changes

- eb3ac64: The published `package.json` no longer carries the repository's internal `scripts`, `devDependencies` or package-manager pin, so consumers see only the fields that describe the package.

## 33.3.0

### Minor Changes

- 8da89aa: The single-script-tag build now bundles everything: every optional peer (Chart.js and its plugins, PDF.js, MapLibre, Shiki, KaTeX, marked, DOMPurify, SheetJS, mammoth, PapaParse, ical.js, postal-mime, epub.js, the PowerPoint renderer, d3, qrcode, the emoji data and `libphonenumber-js`), the 80 locale catalogs, and the `@aceshooting/lyra-gen`, `@aceshooting/lyra-docs`, `@aceshooting/lyra-map`, `@aceshooting/lyra-3d` and `@aceshooting/lyra-flags` companions. Every component works from one script tag with no import map, and a page still fetches only the chunks it renders. The PDF.js, lyra-map, MapLibre and lyra-3d workers ship beside their chunks and are configured automatically, including cross-origin. The catalog for the document's `lang` (or its base language) loads automatically, `<lr-gen-view>`, `<lr-gen-devtools>` and `<lr-docx-editor>` load on first sight, and `<lr-flag>` resolves flags without a separate registration. New modules beside the loader: `dist/lyra-gen.js`, `dist/lyra-docs.js` and `dist/phone-numbers.js`, plus `docx-editor.css`. Bundled peers are enabled by default; `data-lyra-optional-peers` now narrows them (`none` disables them all). `THIRD_PARTY_NOTICES.md` is generated from the bundle graph.

## 33.2.0

No changes in this release.

## 33.1.0

No changes in this release.

## 33.0.0

### Minor Changes

- 6dc25b2: Ship the opt-in `accent-roles.css` stylesheet (per-role `data-lr-accent-*` remapping) alongside the other CDN stylesheets, exported as `@aceshooting/lyra-cdn/accent-roles.css`.

## 32.1.0

### Minor Changes

- cd597ad: Add `@aceshooting/lyra-cdn`: a companion package with a pre-bundled build of `@aceshooting/lyra-ui`. One `<script type="module">` tag loads Lyra with lit, tslib and Floating UI inlined into code-split chunks, no import map or build step required. The loader starts the autoloader on `DOMContentLoaded`, honours `data-lyra-autoload="false"`, reveals `lr-cloak` content once the first scan settles (cap: `data-lyra-cloak-timeout`, default 2000 ms), and ships the theme, density, accents, native and utilities stylesheets beside it. Optional peers and translation catalogs stay unbundled and fail closed.
