# Changelog

## 36.0.1

### Patch Changes

- 8ab25b6: Resetting a restored `lr-split-panel` with a double-click or Enter now moves the pane to its default position and updates the separator's accessible value.

  In two pre-release browser benchmark runs, queue update p95 rose from 12.4 to 14.9 ms and from 16.3 to 20.7 ms. Queue progress and table filtering also had higher total p95 times in the first run. Their totals matched 36.0.0 within 0.2 ms in the second run, which recorded slower document-library paint, table sorting and table assignment. Both candidates loaded the same module bytes as 36.0.0 for these workloads and recorded identical operation counts.

## 36.0.0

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

### Minor Changes

- 9ef6b88: Improve reliability, accessibility, localization, bundle splitting, and runtime performance across the component library and companion packages:

  - Harden EPUB XML preflight and archive reuse in `lr-ebook-viewer`, guard inherited direction/locale reads, repair form control validation/focus/readonly synchronization, and protect cross-realm DOM, observer, and revoked-Proxy paths.
  - Prevent ancestor text-wrap/transform bleed into overlay surfaces, avoid phantom empty layout gaps, improve quiet-text WCAG contrast on filled/tinted surfaces, preserve native modified-click link semantics, and add `[part="error"]` to `lr-openapi-viewer`.
  - Eliminate eager first-render layout flushes, scroll/resize layout thrashing, and per-item Intl/snapshot allocations; lazy-load conditional child components and hierarchy source runtimes; deduplicate shared listbox, hover-bridge, layout, and browser-registry internals.
  - Harden and optimize `@aceshooting/lyra-gen`, `@aceshooting/lyra-docs`, `@aceshooting/lyra-3d`, `@aceshooting/lyra-map`, `@aceshooting/lyra-flags`, and `@aceshooting/lyra-cdn`.

### Patch Changes

- 29b4d16: Harden the chart and conversation families and the remaining agent-tools dialogs:

  - `lr-tool-select-dialog`, `lr-tool-timeline` and `lr-trace-tree` keep slotted content after server rendering, keep a single keyboard tab stop, and avoid quadratic work on large inputs.
  - `lr-chart`, `lr-box-plot`, `lr-scatter-chart`, `lr-histogram`, `lr-lite-chart` and `lr-chart-3d` release snapshot plugins and listeners, keep picking correct on appended rows, avoid blank plots after a loading mount, keep RTL labels apart, guard invalid slider bounds, and no longer schedule redundant updates.
  - Chat composer, message, viewport, checkpoint, code block, markdown, message actions and feedback, model select, prompt queue and related conversation parts fix validation, SSR, prefix, focus, highlight-race, observer-leak and anchor-scroll defects, and gain forced-colors, focus-ring, hit-target and narrow-layout fixes.
- 9768ad4: Harden the remaining conversation components: `lr-push-to-talk`, `lr-realtime-session` and `lr-stream-status` repair invalid reflected attributes written after mount, and push-to-talk releases the microphone even when the recorder throws on stop; `lr-selection-toolbar` stays visible and promoted after being moved while open; `lr-streaming-text`, `lr-suggestion-chips`, `lr-thread-list` and `lr-transcript-feed` tolerate empty or non-array inputs and failing callbacks, keep keyboard navigation, locale updates and sticky headers working in large and provider-backed thread lists, and show `Date` timestamps; `lr-typing-indicator`, `lr-usage-badge`, `lr-voice-picker` and `lr-widget-renderer` fix hydration naming, detached announcements, disabled previews, bound control values and stale render errors; `lr-bar-list` releases its hint tooltip cleanly and keeps the selected border on hover.
- 40a1e33: `lr-pagination`, `lr-radial-bar`, `lr-sankey`, `lr-sequence-strip` and `lr-sparkline` handle blank `aria-label`s, forced-colors paint, hydration, keyboard boundaries and hostile inputs more robustly; the localized pagination page field draws one control-sized frame with a single error message, and `lr-sparkline` gains an `unavailable` custom state that resizes the host to its message.
- 28c4cce: `lr-stat`, `lr-table`, `lr-tile-map`, `lr-time-strip`, `lr-timeline`, `lr-timeline-item`, `lr-todo-list`, `lr-tree`, `lr-tree-item`, `lr-treemap` and `lr-word-cloud` fix accessibility, layout, RTL and forced-colors gaps: a loading stat no longer exposes a stale unit or value; tables keep grid roles when stacked and stop taking focus back when an editor closes; tile maps draw every custom square with locale names and gain an `empty` part; time strips keep focus when emptied; timelines and items accept Dates from other windows and ignore invalid timestamps; tree keyboard and collapse-all focus recovery is more reliable; the todo list gains a `limit` notice part; and the word cloud repairs invalid attributes and keeps outlines visible inside its scrolling area.
- dc71eab: Harden data components: `lr-calendar`, `lr-category-bar`, `lr-chord`, `lr-choropleth` and `lr-condition-builder` keep keyboard focus when controls are disabled or removed, normalize selected dates, stop clipping labels under enlarged text and overflowing narrow layouts, and the condition builder shows every validation issue and adds a styleable `limit` part; `lr-context-meter`, `lr-data-grid`, `lr-description-list`, `lr-document-library` and `lr-env-list` handle hostile or oversized input safely, keep a correct grid tab stop, ARIA row model, selection-mode fallback and contained child events, and stop swatches from loading remote resources; `lr-file-tree` and the flow components fix RTL focus centering and empty state, companion placement, source-mode card state, cross-document interaction and hostile data handling; `lr-flow-run-status`, `lr-funnel`, `lr-gauge`, `lr-graph-query-builder` and `lr-heatmap` harden labels, validation, focus, forced colors, RTL and malformed input, and do less redundant rendering work.
- 12a84ef: Harden the form controls:

  - `lr-button`, `lr-checkbox`, `lr-checkbox-group` and `lr-code-editor`: author `aria-label`s survive external labels, safe `href`s act as links immediately, checkboxes in a disabled group look disabled, groups adopt late-defined options, disabled controls never report `aria-invalid`, and the code editor leaves modifier+Tab to the browser.
  - `lr-color-picker`, `lr-combobox`, `lr-option`, `lr-country-picker` and `lr-currency-picker`: stale readonly and validity states, tag focus, duplicate-valued rows, slotted label/hint/error precedence and currency sub-lines are fixed.
  - `lr-date-input`, `lr-date-picker`, `lr-date-time-input`, `lr-emoji-picker` and `lr-icon-button`: typed drafts, RTL carets, relative presets, contained events, native validity anchoring, visual-row arrow keys, SVG naming and the badge pulse are fixed.
  - `lr-input`, `lr-number-input`, `lr-duration-input`, `lr-native-time-input` and `lr-recurrence-input`: invalid styling, empty state, stepper/keypad/preset edits, vetoable preset picks, negative zero, word time separators, RTL durations and evening daylight-saving transitions are fixed.
  - `lr-time-input`, `lr-locale-picker`, `lr-otp-input`, `lr-period-picker` and `lr-phone-input`: focus, tab stops, active rows and native control text stay in step with state.
  - `lr-radio`, `lr-radio-button`, `lr-radio-group`, `lr-select` and `lr-rubric-form`: button-style labels follow `size`, cleared custom errors stay cleared, select chips and restore state match the selection, and the rubric form re-localizes its messages and contains child events.
- d760f85: Harden the remaining form controls and the layout family:

  - `lr-signature-pad`, `lr-slider`, `lr-swatch-picker`, `lr-switch`, `lr-textarea`, `lr-time-range`, `lr-time-zone-picker`, `lr-toggle`, `lr-toggle-group`, `lr-token-input` and `lr-unit-picker` fix fieldset cascades, vertical tooltips, blank attribute defaults, disabled `aria-invalid`, forced-colors states, plural messages, lean-entry picker loading and popup strategy forwarding.
  - `lr-app-rail`, `lr-app-rail-item`, `lr-app-rail-group`, `lr-breadcrumb`, `lr-breadcrumb-item`, `lr-button-group`, `lr-card` and `lr-carousel` keep focus, names and descriptions current across replaced controls, slot changes and direction flips, and keep the active carousel slide when slides change.
  - `lr-command-palette`, `lr-control-group`, `lr-dashboard-grid`, `lr-accordion`, `lr-details`, `lr-dock-panel`, `lr-drilldown-panel`, `lr-filter-bar`, `lr-dropdown-item`, menus, menubars, `lr-multi-split`, navigation menus, `lr-page` and `lr-reorder-item` fix keyboard, focus, reconnect, reduced-motion, forced-colors and narrow-layout edge cases.
  - `lr-reorder-list`, `lr-responsive-panel`, `lr-scroller`, `lr-section-nav`, `lr-segmented`, `lr-split-panel`, `lr-step`, `lr-stepper`, `lr-tab-group` and `lr-tab-panel` handle hydration, hidden layouts, invalid attribute values and late element registration.
- d760f85: `lr-attachment-chip`, `lr-attachment-trigger`, `lr-av-player`, `lr-avatar`, `lr-avatar-group`, `lr-drop-zone`, `lr-file-icon`, `lr-file-input`, `lr-flag` and `lr-image-comparer` ignore unsafe preview URLs, keep status and descriptions available to assistive technology, restore defaults when attributes are removed, match MIME types case-insensitively, update file-input validation immediately, stop server-rendered flags sticking in loading, and fix forced-colors rendering.
- 54a5606: Harden the remaining media and layout components and keep the published API compatible:

  - `lr-tab`, `lr-virtual-list`, `lr-widget`, `lr-animated-image` and `lr-animation` fix focus return and restoration (virtual lists keep focus across long jumps without a re-entrant update), accessible names, forced-colors states, scroll restoration and reduced-motion playback.
  - `lr-image-editor`, `lr-image-viewer`, `lr-lightbox`, `lr-lightbox-item` and `lr-map-anchor` handle malformed input, unusual source states, pointer capture, focus repair, forced colors and right-to-left slide motion.
  - `lr-map`, `lr-media-card`, `lr-pan-zoom`, `lr-qr-code` and `lr-sequence-playback` fix focus-ring, forced-colors, keyboard and overflow issues, spurious zoom events and stale loading announcements.
  - `lr-video`, `lr-video-playlist`, `lr-zoomable-frame`, `lr-alert` and `lr-badge` keep their state, focus and semantics correct after load failures, user choices and vetoed transitions.
  - The published TypeScript surface of button, code editor, duration input, signature pad, word cloud, code block, accordion item, image comparer and gauge stays compatible; checkbox groups name options from an external label again and radios keep their reflected default value.
- bd9cec1: Overlay, retrieval, utility and tabular-viewer components are hardened: blank or malformed inputs fall back instead of producing empty controls, focus, hover and announcements stay consistent across reconnects, view switches and server rendering, listeners and timers are released on teardown, locale fallbacks never throw, long caller text wraps in narrow layouts, and documentation now matches runtime behaviour.
- 58641bb: Harden the document viewers (document preview and viewer, DOCX, ebook, email, GeoJSON, highlight layer, HTML, include, model, notebook, OpenAPI, page rail, PDF, PPTX, spreadsheet, SVG and XML), the shared internal core, overlay, form, collection, viewer-source, sanitizer and widget modules, and the lyra-gen, lyra-docs, lyra-3d, lyra-map, lyra-flags, lyra-cdn and lyra-translations companions. lyra-flags adds a `./package.json` export.
- 3fd5b6f: `lr-spreadsheet-viewer`, `lr-csv-viewer` and `lr-dataset-viewer` no longer read every visible column header from a `dataSource` again when a layout or state change leaves the visible column range unchanged.
- Updated dependencies [9ef6b88]
- Updated dependencies [58641bb]
- Updated dependencies [9a4acc3]
  - @aceshooting/lyra-3d@2.0.0
  - @aceshooting/lyra-flags@3.0.0
  - @aceshooting/lyra-translations@36.0.0

Older major versions: [release history archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog).
