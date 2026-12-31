# @aceshooting/lyra-flags

## 4.0.0

### Major Changes

- e02d188: The types of `FLAG_LOADERS`, `FLAG_LOADERS_DETAILED`, `FLAG_LOADERS_COMPACT` and the result of `flagUrls()` are now readonly, and a lookup can be `undefined`. The tables were already frozen, and the detailed and compact ones hold only 65 codes, so such writes and calls compiled and then threw. Nothing changes at runtime.

  - Copy a table before you edit it: `const urls = { ...await flagUrls(), fr: '/local.svg' };`
  - Instead of `FLAG_LOADERS_COMPACT[code]()`, call `flagUrl(code, { variant: 'compact' })`, which falls back to the standard flag, or check the loader first: `await FLAG_LOADERS_COMPACT[code]?.()`.

  `@aceshooting/lyra-flags/flags/*` now serves only the `.svg` and `.webp` files. The generated loader modules in that folder were never documented: import from `@aceshooting/lyra-flags` or its `/standard`, `/compact` and `/detailed` entries.

## 3.0.1

### Patch Changes

- e5f579e: Hardens the companion packages and how they are assembled.

  `@aceshooting/lyra-cdn`: the loader reads its attributes from the marked or configuring script tag, whatever the case of `type="module"`, and never from an unrelated module script. `data-lyra-optional-peers` now also governs the companion elements and flag artwork, ignores the case of `all` and `none`, and treats a value that names no peer as the default. Companions load for a `start()` or `discover()` that runs before the document is ready. `stop()` also ends the language watch, a newer language ends an older catalog load, and a catalog request that fails is reported in the console. The bundle carries the compact locale catalogs that `@aceshooting/lyra-translations` publishes.

  `@aceshooting/lyra-flags` and `@aceshooting/lyra-ui`: the `flag-peer-bulk-standard.js` registration imports `@aceshooting/lyra-flags/standard/bulk`, so a bundler no longer emits one loader chunk per country beside the shared table. Every shipped flag is checked to be a passive drawing.

  `@aceshooting/lyra-ide`: references between companion modules in `custom-elements.json` now name the modules the manifest lists, and the editor data is validated and replaced as a whole.

  `@aceshooting/lyra-translations`: a refused assembly keeps the previous catalogs, a locale missing from the build is reported, and the freshness check reads catalogs as data instead of running them.

## 3.0.0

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

- 58641bb: Harden the document viewers (document preview and viewer, DOCX, ebook, email, GeoJSON, highlight layer, HTML, include, model, notebook, OpenAPI, page rail, PDF, PPTX, spreadsheet, SVG and XML), the shared internal core, overlay, form, collection, viewer-source, sanitizer and widget modules, and the lyra-gen, lyra-docs, lyra-3d, lyra-map, lyra-flags, lyra-cdn and lyra-translations companions. lyra-flags adds a `./package.json` export.

### Patch Changes

- 9ef6b88: Improve reliability, accessibility, localization, bundle splitting, and runtime performance across the component library and companion packages:

  - Harden EPUB XML preflight and archive reuse in `lr-ebook-viewer`, guard inherited direction/locale reads, repair form control validation/focus/readonly synchronization, and protect cross-realm DOM, observer, and revoked-Proxy paths.
  - Prevent ancestor text-wrap/transform bleed into overlay surfaces, avoid phantom empty layout gaps, improve quiet-text WCAG contrast on filled/tinted surfaces, preserve native modified-click link semantics, and add `[part="error"]` to `lr-openapi-viewer`.
  - Eliminate eager first-render layout flushes, scroll/resize layout thrashing, and per-item Intl/snapshot allocations; lazy-load conditional child components and hierarchy source runtimes; deduplicate shared listbox, hover-bridge, layout, and browser-registry internals.
  - Harden and optimize `@aceshooting/lyra-gen`, `@aceshooting/lyra-docs`, `@aceshooting/lyra-3d`, `@aceshooting/lyra-map`, `@aceshooting/lyra-flags`, and `@aceshooting/lyra-cdn`.

## 2.4.0

### Minor Changes

- e0691d4: Resolve compact flags for country tables with one shared URL table. The compact bulk peer uses WebP artwork where available and a standard SVG for the remaining flags.

## 2.3.2

### Patch Changes

- eb3ac64: The published `package.json` no longer carries the repository's internal `scripts`, `devDependencies` or package-manager pin, so consumers see only the fields that describe the package.

## 2.3.1

### Patch Changes

- d84c719: Validate constrained message, notebook, form, calendar, formatter and provider inputs before rendering or emitting state. Preserve documented fallbacks for unknown lookup keys and reject forged restored files. Bound signature restoration by inspected input positions.

  Validate map resource metadata before rendering, keep explicit source and protocol registration authoritative, and preserve arbitrary valid sprite identifiers across worker transport. Unknown flag codes now consistently resolve to undefined across package entry points.

## 2.3.0

### Minor Changes

- 70ddaac: Expose the standard-tier-only `flagUrls()` bulk resolver from the `./standard` entry point.

## 2.2.0

### Minor Changes

- bd0f05f: `createFlagUrlResolver()` is now exported from `@aceshooting/lyra-flags/standard`, not only from the
  package root.
  
  2.1.0 shipped two things that solved two different problems and could not be used together. The
  tier-committed entry points (`./standard`, `./compact`, `./detailed`) import only their own generated
  loader map, which is what closes the "importing the peer at all makes the whole three-tier lazy-chunk
  graph reachable" problem. But each exported only `flagUrl` and its tier's `FLAG_LOADERS`;
  `createFlagUrlResolver()` lived solely on the root, which statically imports all three tiers' maps so
  the root `flagUrl()` can honour a per-call `variant`. Taking the bulk path therefore meant reaching
  back through the root and re-acquiring exactly the cost the per-tier entries exist to avoid.
  
  The three-tier import was never needed for the bulk path: `flagUrls()` reads `flags/eager.js`, which
  is standard-tier-only by construction — `createFlagUrlResolver()`'s own doc comment says so. The
  coupling was inherited purely from sharing a module with the variant-aware `flagUrl()`.
  
  A consumer measured the difference on a real 12-route production build with a 156-country flag
  column, swapping only the resolver registration: 10,168,801 bytes of assets via `./standard` against
  25,983,335 bytes via the root — +15.8 MB of flag assets no route renders (+65 SVGs, the whole
  detailed tier; +31 WebPs, the whole compact tier). The bulk path's real win, 344 JS chunks collapsing
  to 226 as the per-code loader chunks become one eager map, was completely swamped by it.
  
  `@aceshooting/lyra-ui` gains a matching `flag-peer-bulk-standard.js` registration entry, so a
  tier-committed consumer can take the bulk path without re-reaching the root.

## 2.1.0

### Minor Changes

- a44e6e1: Added a first-class bulk-resolution path for `<lr-flag>`, for a page that renders most/all flags at
  once (a country table, a full locale picker) instead of independently resolving each instance:
  
  - `@aceshooting/lyra-flags` gained `createFlagUrlResolver()`, a `flagUrl`-shaped resolver factory
    backed by one shared `flagUrls()` fetch instead of a fresh per-code lazy resolution per call.
  - `@aceshooting/lyra-ui` gained `flag-peer-bulk.js` (`components/media/flag/flag-peer-bulk.js`), an
    opt-in alternative peer-registration entry point to the default `flag-peer.js` — import one or the
    other, never both. Only worthwhile when the page renders most/all flags; `flag-peer.js` remains
    the right default for a handful of flags. `fidelity="compact"/"detailed"` on individual elements
    still resolves correctly either way — only the standard tier is bulk-fetched.
- a44e6e1: Added `./standard`, `./compact`, and `./detailed` package entry points, each exporting a
  tier-committed `flagUrl(code)` with the same shape as the package root's, minus `options.variant`.
  The root's `flagUrl()` statically imports all three tiers' generated loader maps so it can honour a
  per-call `variant`, so a bundler may include all three tiers' reachable chunks even when an app only
  ever requests one fidelity. A consumer whose whole app is pinned to one `fidelity` (no per-instance
  switching) can import the matching entry instead — `./standard` imports only `flags/generated.js`;
  `./compact`/`./detailed` add only their own tier's generated map, never the other's — excluding the
  unused tier(s) from the reachable graph. Register one with `<lr-flag>`'s `setFlagUrlResolver()`
  instead of importing `flag-peer.js` (which always registers the full three-tier resolver).

## 2.0.0

### Major Changes

- e7d8b83: Version 2.0.0 marks the `lr-*` era of the flags package, released alongside
  `@aceshooting/lyra-ui` 4.0.0's public-prefix rename: the package description, README, and
  JSDoc now reference `<lr-flag>` (formerly `<lyra-flag>`). The package's own exports
  (`flagUrl()`), file layout, and SVG assets are unchanged — upgrading requires no code
  changes beyond using lyra-ui 4.0.0's `<lr-flag>` tag itself.

## 1.4.0

### Minor Changes

- 9f3afbe: Corrects the README and inline JSDoc's description of `flagUrl()`/`flagUrls()`'s code-splitting
  behavior: earlier wording claimed a production bundler ships only the specific flags an app
  references (e.g. "referencing 2 codes shipped ~28 KB total, not all 249"). That's true of what the
  _browser fetches at runtime_, but a bundler may still emit the complete reachable lazy-chunk graph
  at build time since every supported code has a literal loader import. Docs now recommend a literal
  `@aceshooting/lyra-flags/flags/<code>.svg` subpath import (or copying only the required assets)
  when the deployment artifact itself must be pruned to a small allowlist. No runtime behavior
  change. Also refreshes package metadata (`keywords`, `homepage`, `packageManager`, `svgo`
  devDependency).

## 1.3.0

### Minor Changes

- 144ad8f: Add a `compact` flag tier and expose three fidelity tiers via `variant`.

  `@aceshooting/lyra-flags`: the ~65 emblem flags now ship a tiny WebP raster at
  `flags/compact/<code>.webp` (~1–3 KB) alongside the standard vector and the pristine `detailed`
  original. `flagUrl(code, { variant: 'compact' | 'standard' | 'detailed' })` selects a tier,
  code-split per flag _and_ per tier so a bundled app ships only the tiers it actually uses. The
  `standard` tier was also re-derived from the pristine originals so every flag is now under 80 KB
  (no fidelity loss perceptible at card/row scale).

  `@aceshooting/lyra-ui`: `<lr-flag>` gains a `variant="compact" | "standard" | "detailed"`
  property — a tiny raster for icon-scale use (menu items, language selectors), the default
  icon-optimized vector for card/row sizes, or the pristine full-detail vector for hero display.
  The `detailed` boolean is deprecated but kept working as an alias for `variant="detailed"`.

## 1.2.0

### Minor Changes

- da766cb: Fixed 65 of 249 flags being wildly oversized (up to 759 KB raw for a single icon) due to unsimplified
  vector detail in their source art (a national coat of arms, seal, or emblem kept at full illustrative
  complexity — up to 1,533 `<path>` elements for a 24px icon). Each of those 65 codes now ships two
  variants:

  - **Default** (unchanged call sites — `flagUrl(code)`, `<lr-flag country="...">`): an SVGO-optimized
    version tuned for icon-scale rendering, ~65% smaller on average for the 65 affected codes (the worst
    case, `sv`, goes from 759 KB to 194 KB), with no visible fidelity loss at icon scale — verified by
    rendering compact vs. detailed side-by-side at both 24px and 160px.
  - **Detailed** (opt-in, new): the pristine, unmodified original — `flagUrl(code, { variant: 'detailed'
})`, or `detailed` on `<lr-flag>` (see the `@aceshooting/lyra-ui` changeset). A safe no-op for the
    other 184 codes, which were never large enough to need optimizing.

  Also exports `FLAG_LOADERS_DETAILED` (same lazy, code-split shape as `FLAG_LOADERS`, scoped to the 65
  codes with a detailed variant) and adds a `pnpm run optimize` maintenance script
  (`scripts/optimize-flags.mjs`, idempotent) for regenerating the compact/detailed split if a
  newly-added flag turns out to need it.

  No breaking changes — `flagUrl()`'s new second parameter is optional.

## 1.1.0

### Minor Changes

- c033ec0: `@aceshooting/lyra-flags`: `flagUrl(code)` is now genuinely code-split per flag — each code is
  its own dynamically-`import()`ed chunk, so using it (directly, or via `<lr-flag
country=...>`/`<lr-flag language=...>`) only ever fetches the flags actually requested at
  runtime, not all 249. This makes `flagUrl()` `async` (**breaking**: `Promise<string | undefined>`
  instead of `string`). `FLAG_URLS` (the old synchronous, eager, all-249-at-once map) is no longer
  exported from the package root — the equivalent for a consumer that genuinely wants every flag up
  front (e.g. a flag-picker listing every country) is the new `flagUrls()` (`async`, resolves the
  full map). `FLAG_LOADERS` (the new lazy per-code map `flagUrl()` is built on) is exported directly
  for consumers that want the per-code laziness without going through `flagUrl()`.

  `@aceshooting/lyra-ui`: `<lr-flag>` transparently picks up the lazy-loading fix — no changes
  needed at call sites using `country`/`language`. Also adds a new `src` property: a pre-resolved
  flag image URL that takes precedence over `country`/`language` and skips the peer-package lookup
  (and its loading-skeleton round trip) entirely, for consumers who already have a flag's URL at
  build time (e.g. via `import frUrl from '@aceshooting/lyra-flags/flags/fr.svg?url'`).

## 1.0.0

### Major Changes

- 99fb0e0: Added several new components
