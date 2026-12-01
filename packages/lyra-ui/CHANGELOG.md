# Changelog

## 33.11.0

### Minor Changes

- 4fb655a: Add `bar-interaction="category"` to `lr-lite-chart`. Each rendered bar category gains one named keyboard button and a full-height pointer target. Handle `lr-category-activate` to select the category and use `categoryText` to customize its accessible name.
- 4fb655a: Add `snapshotPng({ includeLegend: true })` to append the chart’s formatted color key below the plot. The key wraps to the snapshot width and preserves hidden-series marks and reading direction.
- 4fb655a: Add `date-format` to `lr-date-input` for day-first, month-first, or year-first entry independent of the calendar language. Single dates and ranges support localized digits and submit ISO values. The default continues to follow the locale.
- 44a8d9c: Add position formatting, a secondary band lane, short segment labels and named point marks to `lr-time-strip`. Formatted positions appear in the axis, tooltip, accessible summary and table.

  Time-strip annotations and heatmap axis targets add rendering code to the data bundle. Category activation and keyed legend visibility grow the chart bundles. Editable date formats, fitted slider labels and playback transport controls increase the family bundles that compose them, and playback labels increase the localization bundle. These changes join the disclosure and span styling fixes in the registration bundles. Date formatting also brings the initial `lr-date-input` route to 40,670 marginal gzip bytes. Exceeded gzip ceilings advance to the next 64-byte boundaries.

  Time-strip annotations, chart interactions, date formats and playback controls bring the installed core bundle to 6,095,868 raw bytes across 12 JavaScript files. Its raw ceiling rounds up to 6,095,872 bytes.

  Editor data for chart selection, keyed legends, date formats, playback controls, time-strip annotations, chart PNG snapshots and grouped map legends brings the IDE archive to 2,029,151 packed bytes.

  Chart snapshots, keyed legends and category selection add 23,051 unpacked bytes to the chart modules and declarations. Including the playback control parts and forced-color stripe styles, the UI archive measures 26,694,232 unpacked bytes and the npm estimate measures 26,724,977. The four new chart files bring the UI inventory to 3,263 files, with seven additional files reserved for a component scaffold. The translated playback controls bring the locale archive to 2,095,579 packed and 9,207,184 unpacked bytes.
- 4fb655a: Keep chart legend selections across reordering with `datasetKeys` and `datumKeys`. Use stable IDs alongside translated or repeated labels, restore selections with `hiddenDatasetKeys` or `hiddenDatumKeys`, and read the complete keyed preference from the existing visibility request and change events.

  Generated views load keyed chart legends and fitted slider labels with their controls. With the 33.11.0 version stamp, lazy JavaScript measures 925,098 raw and 274,439 gzip bytes in gen-view and 1,119,575 raw and 324,189 gzip bytes in chat-composition. The four exceeded ceilings advance to 64-byte boundaries.

  Two seven-sample Chromium comparisons with 33.10.0 flagged different median timings. In the first, the 5,000-item ingestion queue’s wait for two animation frames rose from 19.1 to 31.8 ms and total time from 31.0 to 47.5 ms. On repeat, its total fell from 46.5 to 30.5 ms. The first run also saw a 3.5 ms increase in both frame wait and total for a 10,000-row table no-op, and a 3.8 ms increase in frame wait for a 1,000-point chart. Chart total time moved by less than 1 ms in both runs.

  On repeat, filtering 10,000 table rows took 46.5 ms versus 30.4 ms, including increases of 2.0 ms for the update, 4.4 ms for settling and 7.4 ms for frame wait. Both builds recorded samples near 30 and 47 ms. Updating 1,000 options took 1.1 ms longer in `lr-select` and 1.2 ms longer in `lr-combobox`. Their median totals moved by at most 0.2 ms. Neither run showed a material p95 slowdown. Render counts and formatter calls matched in every paired sample.
- 4fb655a: Capture a chart before it first scrolls into view with `await chart.snapshotPng()`. The method renders the current data and theme at the allocated plot size or supplied pixel dimensions. Chart.js-backed chart elements and box plots support the method. The existing `exportData('png')` continues to read the live canvas synchronously.

  Detached PNG rendering and optional legend drawing bring the charts bundle to 154,706 gzip bytes. Those modules and the grouped map legend styles also reach both full autoloader bundles and the SSR registration bundle. The four exceeded ceilings advance to the next 64-byte boundaries.
- 4fb655a: Add optional First, Previous, Next and Last buttons to `lr-sequence-playback` with `with-transport`. A manual transport action pauses playback and selects a frame through the existing seek contract. Set `before-first` to let First or Next enter the first frame from an overview.

### Patch Changes

- 44a8d9c: Apply `--lr-chart-tooltip-color` to Chart.js tooltip footers on charts and box plots, including after live theme changes. Explicit Chart.js footer colors keep their precedence.
- 4fb655a: Keep horizontal `lr-slider` mark labels inside the allocated track row in LTR and RTL. Thinning now accounts for the labels' fitted positions and gives the endpoints priority while ticks and handles stay at their numeric positions.

  Fit `lr-time-strip` tick labels between adjacent positions so their text stays legible in narrow layouts. Truncated labels retain their full text for assistive technology and the native tooltip.
- 44a8d9c: Forward host `focus()`, `blur()` and `click()` to the summary of `lr-details` and the disclosure buttons in `lr-activity-feed`, `lr-task-list`, `lr-thinking-panel`, `lr-tool-call-block`, `lr-source-list` and collapsible `lr-app-rail-group`. The same methods target the primary button in `lr-citation-badge` and `lr-entity-chip`.

  Preserve running-span stripes and status-specific bar styles in `lr-span-waterfall` and `lr-trace-tree` when forced colors are active.

  The forced-color stripe styles and explicit playback part names increase the measured size of their family and registration bundles. The six exceeded gzip ceilings advance to the next 64-byte boundaries.
- 4fb655a: Fix grouped `lr-map` legends in WebKit so each checkbox contains its label and swatch at its configured height. Column flow fills each group from top to bottom beneath a full-width heading.
- 4fb655a: Keep heatmap axis selection buttons inside their painted matrix label bands. Each active axis now reserves its resolved pointer target size in the grid, so adjacent headings and the first row of cells receive their own clicks and hover tooltips. Fitted matrices scroll horizontally when their column buttons require more room.

## 33.10.0

### Minor Changes

- 2516b98: Add keyed label slots to bar lists and a `hint-mode="tooltip"` option for row hints on hover and keyboard focus.

  The hint runtime loads only in tooltip mode. The granular initial route measures 32,564 gzip bytes with code splitting, and its complete bundle excludes the tooltip element and Floating UI.
- 2516b98: Add `lr-time-strip` for proportional intervals on a numeric axis, with labeled ticks and edges, keyboard inspection, a counted legend, and a table alternative.

  The new renderer and its helpers account for most of the registration bundle's increase from 1,656,091 to 1,660,112 gzip bytes alongside the table, tab and bar-list updates. The translated labels add 12,044 unpacked bytes across the existing catalogs.

  The installed core graph reaches 6,080,359 raw bytes across 12 files. The extra file is the on-demand bar-list hint runtime.

  A quick Chromium comparison against 33.9.0 produced matching functional results and work counts across all 15 workloads. Six update-phase p95 timings exceeded both the 15% and 1 ms thresholds. Ingestion queue progress took 6.2 ms longer, table filtering 5.0 ms longer, Chart.js assignment 4.8 ms longer, table sorting 2.4 ms longer, and table assignment and select metadata updates each took 1.4 ms longer. The affected workloads' p95 total time through paint changed by −0.4 to +0.3 ms.

  The table adds one attribute binding per rendered cell. In three interleaved replays, pooled update p95 for 10,000 rows moved from 6.5 to 6.4 ms for assignment, 16.5 to 16.4 ms for sorting, and 26.2 to 25.6 ms for filtering. An alternating-order replay of the same builds also kept ingestion queue, Chart.js, and select update timings within the comparison limits. Ingestion queue paint was slower in the reverse order, with a pooled median of 19.4 to 23.6 ms and pooled p95 total time of 62.8 to 62.9 ms.

  The separate A/B benchmark passed for button creation, data-grid assignment, and virtual-list assignment. Each 95% interval included zero.
- 2516b98: Add a wrapped layout for stacked table rows, with per-column control over line span and visible captions.

  The table also runs inside the agent-tools and retrieval bundles. Their gzip sizes grow by 194 and 185 bytes respectively, with the same module inventories.

### Patch Changes

- 2516b98: Keep plain and slotted bar-list labels readable over default, shared, variant, and per-row fills, including in forced-colors mode.
- 2516b98: Remove the browser’s default underline from link-backed tabs so they match button-backed tabs and retain the tab group’s selected indicator.

## 33.9.0

### Minor Changes

- ff70c10: Add category colors, optional keyed selection, rich secondary content, independent hints, and hatched subportions to `lr-bar-list`.

  Compared with 33.8.1, the standalone bar list entry grows from 30,892 to 33,236 gzip bytes.
- ff70c10: Add a `dayParts` callback to `lr-calendar` for styling individual month-view cells through CSS parts. The callback receives the local date and the same context as `dayContent`, including the ISO day key.
- ff70c10: Add optional week-number buttons to the calendar month grid. Enable `show-week-numbers` and listen for `lr-week-select` to receive the inclusive start and end dates of the displayed week.
- cd03276: `lr-lite-chart` supports SVG pie and doughnut charts without installing a charting peer. Use one series with a label and value for each slice. The chart exposes slice values in its data table and supports keyboard navigation and activation.

  Use `missingCategories` to mark a missing category once across the plot. An observed zero remains a value. Category bands can hide their visible label while retaining an accessible name, draw boundaries with a configurable line style, and describe the active category. Use a series’ `colors` array to assign colors to individual bars or slices.

  Compared with 33.8.1, the standalone Lite Chart entry grows from 76,828 to 79,896 gzip bytes. Importing all registrations adds 10,135 gzip bytes across this release. The four initial loader entry graphs change by at most nine gzip bytes.

  Two quick Chromium comparisons with 33.8.1 produced matching results and work counters for all 15 workloads. Document-library filtering took 7.6–8.0 ms longer at p95 in the paint phase, and filtering 10,000 table rows took 1.9–4.7 ms longer at p95 in the settling phase. For the table filter, p95 total time through paint went from 30.9 to 47.2 ms in the first run and from 56.7 to 47.2 ms on repeat. Its median total stayed within 0.2 ms of the baseline in each run. The table and document-library renderer modules match 33.8.1 byte for byte. Their production entry graphs differ in two generated English string modules and drop two warning modules. The measurements leave the source of the phase differences unresolved.

  Other threshold crossings occurred in one run each. They included table sort update and no-op timing, Chart.js assignment update and settling, and metadata updates for 1,000 select and combobox options. The separate A/B benchmark passed for button creation, data-grid assignment, and virtual-list assignment, with all three 95% intervals including zero.
- 7c8268a: Add proportion mode to `lr-context-meter` for part-to-whole breakdowns. The bar or ring scales to the sum of its segments, displays the observed total with an optional unit, and exposes a group whose breakdown includes each category’s count and share.

  The standalone context meter measures 39,258 gzip bytes. The data barrel measures 508,790 gzip bytes across the release. Context-meter composition also reaches the agent-tools and conversation barrels. The exceeded bundle ceilings round up to the next 64-byte boundary.

  The release candidate’s UI archive measures 26,582,433 unpacked bytes (26,613,179 in the npm estimate). Regenerated editor metadata brings the IDE archive to 2,022,016 packed bytes.

  Across this release, the installed core bundle measures 6,065,340 raw bytes across 11 files. The raw ceiling rounds up to 6,065,344 bytes.
- 7c8268a: Add an `uncertain` state to `lr-gauge`. It hatches the filled stroke in all three shapes, keeps threshold colors, and includes a localized uncertainty message in the accessible reading.

  The standalone gauge entry measures 30,170 gzip bytes with the target, threshold and uncertainty options. Its ceiling is 30,208 bytes. The localization entry measures 28,803 gzip bytes across the release.

  With the new gauge, context meter, calendar and to-do list messages, the release candidate’s translations archive measures 2,088,915 packed bytes and 9,189,821 unpacked bytes.
- ff70c10: Keep document text visible under default highlight and flash fills. Add independent inactive and active outline-width custom properties, and document the percentage coordinates used for rectangles and page regions.
- ff70c10: Add SVG path data support to `lr-icon-button`. The nested icon applies its normal source precedence, sizing, and color inheritance.
- cd03276: Linear gauges can show threshold ticks and a separate target. Set `targetKind` to `floor` or `ceiling` to describe a minimum or maximum to assistive technology. The target and thresholds follow the reading direction.

  `lr-category-bar` draws its ranges and marker on the same scale, including in right-to-left layouts. Separators no longer shift the visible boundary away from the range announced for the marker.
- ff70c10: Set `href` on `lr-tab` to give an enabled tab a native link destination, including in the overflow menu. The link retains tab selection and keyboard behavior and supports copying the URL and opening it in a new tab.
- cd03276: `lr-navigation-menu` accepts header controls in an `actions` slot outside its navigation list. Choose whether actions compact before or after navigation items with `auto-compact-actions`. The menu measures the available space and exposes `:state(actions-compact)` for styling action labels.
- ff70c10: Add width and whole-page fit modes and a compact icon toolbar to the PDF viewer.
- cd03276: Highlight a marker by setting `lr-map.selectedMarkerId` to its ID. The selected marker exposes its current-location state to assistive technology. Call `focusMarker(id)` to move keyboard focus to a marker and check its return value for success. Selection, focus, and camera movement can be controlled independently. Updating a marker’s color retains its element and focus.
- ff70c10: Add `lr-todo-list` for prioritized reminders, links and commands with a localized disclosure summary and completion state.

  The standalone to-do list entry measures 42,483 gzip bytes.

### Patch Changes

- ff70c10: Keep category-band labels inside the plot at both edges. A label can extend beyond its band, and labels wider than the plot use an ellipsis while retaining the full annotation name.

## 33.8.1

### Patch Changes

- ffe29c0: `lr-map` now honors `controls.attribution.initialExpanded` when credits first become compact, including after source credits load or the map narrows. Applying the preference is silent and subsequent native toggles still report the user's choice.

  `lr-tab-group.focusTab()` now returns `false` when the browser cannot focus the tab or its overflow trigger. A failed focus request preserves selection and the roving tab stop, so callers can focus a fallback control.

  Tracking the first compact layout and verifying native tab focus add 32–144 gzip bytes to seven bundles. Their size budgets advance to the next 64-byte boundary. The installed core bundle grows by 169 raw bytes across the same 11 files, and the map bundle grows by 220 raw bytes across the same 31 files. The updated runtime, declarations and guides bring the unpacked UI package estimate to 26,518,874 bytes.

  The generated editor metadata for these fixes brings the IDE archive measured by CI to 2,016,630 bytes. Its compressed-size budget advances by 64 bytes to 2,016,640.

  Across two Chromium comparisons with 33.8.0, the 1,000-point chart took 3.6–4.2 ms longer at the median to reach two animation frames after settling. Its total median stayed within 0.1 ms. The second run also measured higher p95 times for chart updates (21.9 to 28.0 ms), total chart time (63.5 to 76.6 ms), and 10,000-row table updates (4.1 to 5.4 ms). All 15 workloads produced the same outputs and work counts. The chart and table JavaScript matched the published bytes, so the cause of the timing differences remains unconfirmed.

## 33.8.0

### Minor Changes

- 94ebcdc: Set `binEdges` on `lr-histogram` to keep intervals fixed as samples change, or use `categoryColors` to assign colors to named categories. The built-in renderer supports `rounded-bars`.

  Tab groups in overflow-menu mode recalculate which tabs fit when tab padding, fonts, or projected content changes, even when the strip's width stays the same.

  `lr-segmented` updates its scroll fade when segment padding changes at a fixed track width.

  The histogram options and legend behavior bring the charts entry to 147,019 gzip bytes. The date input also uses the shared overflow observer. Its initial route measures 40,083 gzip bytes with a limit of 40,128 bytes.

  Across 15 Chromium benchmark workloads, outputs and deterministic work counts matched 33.7.0. The 5,000-item ingestion queue had a higher update p95 in both run orders (24.1 to 30.9 ms in reverse order). Total median time in that repeat was 46.7 ms on 33.7.0 and 46.1 ms on 33.8.0. The other timing differences did not repeat.
- 94ebcdc: `lr-image-editor` exposes the current edits through `editState`, emits `lr-change` when edits change, and supports `reset()`. Use `hasEdits()` to check for changes against the original or pass a saved edit snapshot as the baseline. Pass a separate source to `exportBlob()` to apply the same edits to a full-resolution original. Assign `undefined` to `previewCanvas` to return to the built-in preview, including in strict TypeScript projects.

  Use `cropRatios` to choose the available aspect ratios, including free crop, and enable `crop-box` to move and resize the crop on the preview. The editor also supports a draggable before-and-after divider, compact controls, a configurable preview resolution, and hiding the built-in presets. While you drag the crop box on a color-adjusted image, the editor draws the photo at up to 768 pixels on its longest edge and keeps the handles sharp. Releasing or cancelling restores the configured preview detail. Export retains the original pixel density.

  Set `cropBox` to false to compare a free crop while retaining its geometry for editing and export. Set it to true to resume editing, or assign undefined to restore automatic crop editing when Free is selected. The vignette inside the crop handles matches the exported crop.

  Listen for `lr-load` to reveal an external preview after its first completed draw, and `lr-error` to offer recovery if the current preview fails. Crop handles follow the canvas when it becomes visible or changes size. Choose individual looks with `builtinPresets` and set `export-src` to use the full-resolution original from both the built-in export button and `exportBlob()`.

  The editor controls and map playback features bring the media entry to 435,475 gzip bytes. With the chart, picker and localization updates included, the full registration bundle measures 1,607.8 KiB gzip. The affected component barrels, autoloaders and SSR entry were measured with the same build.

  The installed core bundle keeps the editing helpers in its existing JavaScript files. The packages include updated editor metadata, crop instructions, and free-ratio labels.
- 94ebcdc: Map playback preserves the full trail for tracks of up to 16,384 observations. Set `playbackPaint` to style the trail and moving head. Use `playbackFollowDuration` and `playbackFollowZoom` to control the follow camera. Read `playbackPlaying` for its current state and listen for `lr-map-playback-ended` when it reaches the final observation.

  Use `playbackFollowMinZoom` to zoom in on the route while preserving a closer view. For routes with multiple observations at the same instant, pass `{ allowEqualTimestamps: true }` to `setPlaybackTrack()`. The trail keeps the vertices in input order, and seeking to that instant selects the last observation in the group.

  Line data layers accept `opacityField` to look up opacity independently of the feature field used for color.

  The installed MapLibre 6 bundle measures 2,667,200 uncompressed bytes with the new playback and line rendering options.

### Patch Changes

- c0290f0: Compact date pickers keep two-digit days on one line. Time pickers size their popup to the columns, and reopening reveals the selected hour, minute, second and day period without moving the surrounding page. Built-in histograms honor `legend-position`, including logical placement in right-to-left layouts.

  Date and time picker shortcuts now respect canceled key events, input method composition and system shortcuts. In the time popup, these keys leave the focused option and wheel position intact.

  When a histogram uses `categoryColors`, hiding a category through its legend now follows the category across filtering and reordering. A category that disappears and returns retains the user's choice. Assigning `hiddenDatasets` explicitly still selects series by index.

  The transfer manager guide shows how to resume queued work without losing byte progress. The interface-composition skill covers separate keyboard controls for opening and selecting a virtualized result.

## 33.7.0

### Minor Changes

- With `optionalLooks: true`, the Vite theme bootstrap loads the saved Material, Data, Terminal, or High Contrast stylesheet before showing page content. The style panel and `selectLyraLook()` load another optional stylesheet when it is selected.

  The additional theme selection code and editable text direction styles increased the full UI bundle by 356 gzip bytes and the packed core registration bundle by 905 raw bytes across the same 11 files. The UI archive includes the optional stylesheet loader, and the IDE archive includes the updated component descriptions. The default classic bootstrap remains 18,184 raw bytes.
- Tab groups accept `--lr-tab-group-panel-padding-block-start` to set the space before panel content. The default uses `--lr-space-xs`.
- 85ebc44: `lr-navigation-menu` can show an icons-only or labels-only row before collapsing at its automatic breakpoint. Set `auto-compact="icons"` or `auto-compact="labels"` to choose the intermediate layout.

  `lr-transfer-manager` displays an optional `detail` line for each transfer. Its Clear finished action emits `lr-transfer-clear` with the IDs of completed, failed, and cancelled transfers so the application can update its queue.
- 85ebc44: `lr-image-editor` adds fine rotation with automatic zoom to keep the image corners filled, numeric inputs for every slider, named application presets, and a `previewCanvas` property for displaying the preview outside the controls.

  `lr-lightbox` supports details alongside slotted images, videos, and custom slides. The new `stage-overlay` slot keeps annotations or an interactive canvas over the active slide. Use `frame="plain"` and `without-controls` on `lr-pan-zoom` for a frameless viewer with keyboard navigation. An absolutely positioned `lr-video fit="contain"` now fits between its block insets.

  `lr-virtual-list` galleries support `cell-gap` in CSS pixels. Responsive column counts, aspect ratios, and scroll offsets account for the gutters. In light-DOM projection, cell content can use a percentage height to fill its allotted row.

  The gallery layout and localized media controls also reach consumers that embed these components, including the PDF viewer and Lyra Gen chat. The affected JavaScript entry budgets and the lazy chat bundle budgets use the new measurements rounded up to the next 64 bytes.

  The packed core registration bundle grew by 5,552 raw bytes across its existing 11 JavaScript files. The package budgets account for the additional runtime, declarations, editor data, documentation, and two translated labels.
- ad752f2: `lr-histogram` can render without loading Chart.js when `renderer="builtin"` is set. Use `zones` to color bins by threshold or `samples` to stack counts by category. Activating a bin reports its numeric interval so an application can filter the underlying records.

  Lyra elements infer event types for listener objects as well as callback functions. Native event names on components with an open event map use their DOM types, and both listener methods accept `null`.

  The built-in histogram and expanded lite chart grow the affected UI bundles and Lyra Gen’s lazy chart chunks. Their exceeded JavaScript budgets use measured sizes rounded up to the next 64 bytes.

  The UI package and IDE archive budgets also account for the new chart code, event declarations, and editor documentation.

  A paired Chromium benchmark against 33.6.0 took seven samples per workload. Assigning 1,000 chart points increased median update time from 18.5 to 21.3 ms and total p95 from 62.9 to 80.2 ms. Reassigning unchanged chart data increased the median two-frame wait from 22.0 to 27.5 ms. For 1,000 select options, a metadata update increased total p95 from 30.1 to 44.3 ms, with median total moving from 28.5 to 28.0 ms.

  Assigning 10,000 table rows increased update p95 from 5.9 to 8.1 ms. Updating metadata for 100 select options increased update p95 from 2.4 to 3.5 ms. Both workloads had lower total p95 times. Work counts and correctness assertions matched across all 105 paired samples.
- ad752f2: `lr-lite-chart` aligns categorical line points with bar centers by default when charts share a sync group. Set `category-alignment="edge"` or `"band"` to choose the positions explicitly.

  Use `null-style="gap-mark"` to distinguish missing observations from zero. Use `categoryBands` to label a range of categories with a shaded region in the plot or a strip above it.

  The legend can toggle series visibility without a charting dependency. Use `hiddenDatasets` and the legend visibility events to control the selection. The value axis rescales to visible data, and each series keeps its original color.

  The new Lite Chart behavior adds 7,197 raw bytes to the packed core registration bundle across the same 11 JavaScript files.
- 85ebc44: `lr-map` line data layers accept zoom stops for width and categorical opacity values keyed by the line's feature field. Call `getClusterLeaves(sourceId, clusterId, { limit, offset })` to page through the original point features of a clicked cluster with either map engine.

  The MapLibre v6 consumer bundle adds 1,641 raw bytes for these capabilities across the same 31 JavaScript files.
- 5b1dafe: `lr-grid-12` adds `lr-span-wide-*` at 110rem and `lr-span-2xl-*` at 150rem. Existing span classes keep their breakpoints.

  `lr-calendar` supports `without-navigation` for applications that control the displayed month with `viewDate`. Compact `lr-button` adornments now preserve fixed-size icons.

  `lr-table` cell templates support `.lr-visually-hidden` for screen-reader text. Use `--lr-table-group-footer-bg` and `--lr-table-group-footer-padding` to style subtotal rows independently.

  `lr-drop-zone` uses the standard text color for its overlay instruction and icon. Set `--lr-drop-zone-overlay-color` when supplying a custom background.

  The additional grid tiers add 115 gzip bytes to the standalone utilities stylesheet. The button, calendar, table, and drop-zone updates add 1,091 raw bytes to the packed core registration bundle across the same 11 JavaScript files. The affected JavaScript bundle ceilings, including Lyra Gen’s lazy component chunks, use the measured sizes rounded up to the next 64 bytes.
- 6f70355: `lr-map` can play, pause, and seek through a timestamped route. Set `playbackTrack` to observations with a time in milliseconds, longitude, and latitude. The map draws the trail and its current position. `lr-map-playback-progress` reports the current time and point index for synchronizing other content.

  `lr-pan-zoom` adds `centerView()`, point-anchored `zoomTo()`, and opt-in `click-to-zoom`. `lr-tab-group` adds `nav-start` and `nav-end` slots for content that shares space with the tab strip.

  Set `row-activation` on `lr-table` to show which rows can be opened by pointer or keyboard. Popup rows in `lr-select` follow the control’s size. `LyraVirtualList<T>` carries the item type through its data source, renderer, and key function.

  The select, table, tab-group, and pan-zoom changes add 5,397 raw bytes to the packed core bundle. Map playback and its clock add 10,448 raw bytes to the packed MapLibre v6 bundle. The respective ceilings are now 6,012,224 and 2,664,448 bytes.

  Route playback and anchored zoom grow the media and viewer bundles. Row activation and select sizing also reach Lyra Gen’s lazy component bundles, and the tab slots add to the layout bundle. The exceeded JavaScript ceilings use measured sizes rounded up to the next 64 bytes.
- 06c5f41: Use `getLyraEventTarget(event, LyraInput)` from `@aceshooting/lyra-ui/utilities/event-target.js` to read a form control’s value in a Lit event handler. The helper returns the event target when it matches the supplied constructor and returns `null` otherwise. It also works with other control constructors such as `LyraSwitch`.

  Applications using TypeScript’s `exactOptionalPropertyTypes` can pass `undefined` to optional configuration inputs, including `LyraToastOptions.icon` and the map attribution control’s `customAttribution`.

  `virtualAnchorFromRect()` omits `contextElement` when no element is supplied, so a presence check on the returned anchor correctly narrows it to an `Element`.

### Patch Changes

- Editable text in textareas, token drafts and inline edits, comboboxes, and emoji and locale search fields can follow the direction of their contents. An explicit left-to-right or right-to-left host direction takes precedence.
- The token input guide distinguishes committing a draft when `delimiter` is null from assigning a string to `value` or `defaultValue`. The page guide documents the mobile navigation toggle’s stable localized name and its `aria-expanded` state.
- The installed forms guide explains content-sized labels in compact toolbars and the touch font-size floor. Form control references link to both sections.
- 06c5f41: Compact `lr-toggle` controls and button-styled radio controls preserve the width of a single slotted icon, SVG, or image. Long text adornments still truncate to leave room for the label.

  The `lr-combobox` popup now follows the control’s size, including grouped options and changes made while the popup is open. Medium rows retain their existing spacing.

  `lr-file-input` uses the standard text color for its accept and reject instructions so they remain legible on the tinted drag target.

  `lr-source-card` initializes its slotted content without scheduling a second Lit render during hydration. `lr-source-list` counts forwarded items without an extra render. When `lr-map` follows a playback track, it applies camera movement after rendering so synchronous map events can update the view safely.

  Shared option sizing adds 130 gzip bytes to the standalone combobox bundle and 16 to select. The forms bundle adds 152 gzip bytes, and the full registration bundle grows by 42. The exceeded JavaScript ceilings use measured sizes rounded up to the next 64 bytes.

  The combined changes add 357 raw bytes to the packed core bundle and 122 to the packed MapLibre v6 bundle. Their JavaScript file counts are unchanged.
- 4efb299: The packaged `lyra-ui-migrate` command uses its bundled compatibility data without loading contributor tools or native parser bindings. It works in an application that installs only the published package.
- bb3375e: `lr-table` cell editors use a neutral border at rest and the brand color on visible focus. Customize these states with `--lr-table-cell-editor-border-color` and `--lr-table-cell-editor-focus-border-color`.

  `lr-map` preserves focus when a marker activation handler renders and focuses another control during an asynchronous update. The marker popup still opens.

  Chart legend text and its background now change together when switching themes, preserving contrast. Together with the cell-editor styles, this adds 80 raw bytes to the packed core registration bundle, which measures 6,005,688 bytes.

  With the chart legend contrast fix included, this build adds 21 gzip bytes to agent-tools, 19 to retrieval, and 27 to the server registration bundle. Lyra Gen’s lazy JavaScript also grew. The exceeded limits use measured sizes rounded up to the next 64 bytes.

## 33.6.0

### Minor Changes

- 40a23b8: `lr-map`'s attribution control accepts `attributionOrder: 'declared'` (type `LyraMapAttributionOrder`, `'length' | 'declared'`). Declared order lists `customAttribution` first in array order, then each style source's credit in source declaration order, dropping exact-markup and normalized-text duplicates, so a licence that requires one credit first (for example OpenStreetMap contributors before the tile provider) no longer depends on markup length or whitespace padding. `exportImage()` uses the same order. The default, `'length'`, keeps the renderer's shortest-markup-first order unchanged.
- 40a23b8: `lr-table` gains `groupHeaders` (attribute `group-headers`, default `true`). Set it to `false` to render `groupBy` groups with no header row before each group: rows keep their group order, client sorting still applies within each group, each `groupFooter` subtotal row still renders after its group's last row, and the column footers still render after the last group. This covers ledgers that need a subtotal after each group, such as weekly subtotals in a day-by-day payroll ledger followed by a monthly total.

### Patch Changes

- 0d6c6cf: `lr-file-input` recognizes `File` objects from DOM implementations without brand-checked accessors (happy-dom, jsdom) through the element's own and the global realm's `File` constructor, so selection, form restore and `relativePathOf(file)` work in those test environments; `relativePathOf(file)` also reads the path of any well-formed file-like object instead of returning `''`.
- 0d6c6cf: `lr-navigation-menu` with `mobile-breakpoint="auto"` measures its one-row size as the bar layout draws it, without the `collapsed` custom state, so application styles keyed on `:state(collapsed)` (icons shown only in the folded list, for example) no longer keep a menu folded once its expanded row fits.
- 3814a1a: `lr-page`'s stuck banner, header and subheader now stack on a new `--lr-layer-sticky` layer (theme input `--lr-theme-z-index-sticky`, default `100`), between `--lr-layer-content` and `--lr-layer-dropdown`. Positioned page content at the content layer, such as a linked `lr-stat`, no longer paints over the bars or takes their clicks when it scrolls under them. `lr-table`'s pinned header and footer rows now stack above sticky columns and positioned cell content scrolling underneath, and `lr-chat-viewport`'s jump pill stacks above positioned message content; both stay in the content tier, below the page's sticky bars.

## 33.5.0

### Minor Changes

- 8ec9bed: `lr-file-input` gains `relativePathOf(file)`, which returns the `/`-separated path of a file read out of a dropped folder relative to the drop root (starting with the folder's own name, like `photos/2024/beach.jpg`), so a folder drop no longer loses the files' structure. Any other file reports its `File.webkitRelativePath` — the native `directory` picker's equivalent path — or `''` for a loose file. The `File` objects and the form value are unchanged.
- 8ec9bed: `lr-table` gains `pageSizeOptions`, which opts its built-in pager into a page-size selector (re-exported as the `pagination-page-size` part). A choice is proposed through the existing cancelable `lr-before-page-change` and committed through `lr-page-change`, carrying the new `pageSize` and the page that keeps the current first row in view; client mode applies both, server mode leaves them controlled. While options are set, the pager stays visible whenever a smaller listed size would page the rows, so choosing a size that fits everything on one page can be undone. Unset (the default), nothing changes.

### Patch Changes

- `lr-map` no longer reports `aria-busy="true"` while its construction is merely deferred. An off-screen map at the default `initialization="visible"`, or an `initialization="interaction"` map still waiting for input, now reads `aria-busy="false"` on its host and `base` part until construction is admitted, even while the optional map peer prefetches in the background. From admission (scrolled into view, idle time, `eager`, or the first input) until the map is built it reads `"true"`, then `"false"`. An on-screen map stays busy from its first render, so readiness checks that wait for no busy element no longer hang on maps below the fold.
- `lr-flag` no longer reports `aria-busy="true"` indefinitely while it sits off-screen. Its resolved image loads lazily, so Firefox and Safari do not download it until it nears the viewport, and the host used to stay busy the whole time. The host now reads `aria-busy="false"` while the browser defers that image off-screen, and reads busy again from the moment it scrolls into view until the image loads. Resolving a flag through the peer package is still reported as busy. The `loading` property is unchanged and stays `true` until the image arrives, so `loading` together with `aria-busy="false"` identifies a deferred flag.
- 8ec9bed: `lr-icon-button`'s `flip` (including the direction-aware `flip="rtl"`) and `rotate` now also transform slotted custom icon content — an `<svg>`, an `lr-icon` or bare geometry — through the wrapper that holds the default slot, so an icon-only button with its own directional glyph mirrors under right-to-left without app code. A glyph rendered from `icon`/`src` is still transformed once, by the nested `lr-icon`.
- 8ec9bed: `lr-navigation-menu` with `mobile-breakpoint="auto"` no longer collapses while its items still fit on one row. The natural row size is now measured in the same layout pixels as the menu's content box, so an ancestor CSS `zoom` (common in desktop app shells) no longer collapses the menu early, or late below 1, nor makes it flap at the threshold. A collapsed menu also re-measures when its items' natural size shrinks without a resize (a stylesheet, token or icon settling after the first measurement) instead of staying collapsed until the next resize.

## 33.4.0

### Minor Changes

- 69267ad: `lr-badge` and `lr-tag` gain a `--lr-badge-font-family` token for the label font family (for example monospace version tags); unset, the label keeps inheriting the surrounding family.
- 64fce3d: `lr-button` gains `--lr-button-min-inline-size` (default `0`), a minimum inline size that grows the host, so action pairs such as Cancel and Save can share one width.
- 7dc5652: `lr-calendar` events accept a `textColor`, colored events without one get a readable derived text color, uncolored month-view events theme through `--lr-calendar-event-bg`/`--lr-calendar-event-color`, and a new `dayContent` renderer adds custom content under each month-view day number.
- f814f33: Add a host-only `valueFormatter` to `lr-category-bar` for caller-owned scale, marker and description text.
- 8620688: `lr-chart`, `lr-lite-chart`, `lr-box-plot` and `lr-heatmap`: `exportData('csv', options)` accepts `{ delimiter, lineEnding }` (exported as `LyraCsvTextOptions`); the default stays comma-separated with CRLF rows. `lr-context-inspector` gains `exportDelimiter`, `exportLineEnding` and `exportBom`, forwarded to its embedded `lr-export-button`.
- 8620688: `lr-chip` gains a `--lr-chip-font-family` token for the label font family (for example monospace code or version chips); unset, the label keeps inheriting the surrounding family.
- 8620688: `lr-color-picker` gains `frame="plain"`, which drops the inline panel's background, border and padding so it draws no second frame inside an `lr-popover` or card, plus `--lr-color-picker-padding` for the panel padding.
- 8620688: `lr-context-meter`: new `valueFormatter` (same shape as `lr-budget-meter`'s) formats the used/total summary, segment titles and legend values; a throwing formatter falls back to the locale number format.
- 9560a22: `lr-date-picker` gains `frame="plain"`, which drops its own background, border and padding so it draws no second frame inside an `lr-popover` or card, plus `--lr-date-picker-padding`, `--lr-date-picker-bg` and `--lr-date-picker-border-color` for restyling the default frame.
- 8620688: `lr-dialog` and `lr-drawer` gain `show({ returnFocusTo })` and a `returnFocusTo` property, so a dialog opened from a menu item or another element that will not be focusable at close returns focus to a chosen element instead of the page body.
- 390e827: `lr-drop-zone` gains `without-announcements`, which suppresses both drop-outcome announcements (the polite summary and the assertive rejection reasons) for applications that announce the outcome themselves, while the `lr-files` detail, the visible rejection list and the drag instruction stay unchanged.
- 8620688: `lr-emoji-picker` gains `frame="plain"`, which drops its own background, border and padding so it draws no second frame inside an `lr-popover` or card, plus `--lr-emoji-picker-padding`, `--lr-emoji-picker-bg` and `--lr-emoji-picker-border-color` for restyling the default frame.
- 109980e: `lr-empty` adds `focusHeading()` so an app can move focus to the empty state's heading after a view swap, and renders its heading wrapper as a neutral `<div>` that leaves heading semantics to a slotted `h1`–`h6` (or `role="heading"`) element instead of nesting it in a paragraph and a second heading.
- 2b27269: `lr-export-button` gains `delimiter` (`,`, `;`, tab or locale-aware `auto`) and `line-ending` (`lf`/`crlf`) for its built-in CSV download; defaults are unchanged.
- 8620688: `lr-file-input` gains `without-announcements`, which suppresses both selection-outcome announcements (the polite summary and the assertive rejection reasons) for applications that announce the outcome themselves, while the `lr-files` detail, the selected files, the visible rejection list and the drag instruction stay unchanged.
- 8620688: `lr-funnel`: new `valueFormatter` formats each stage's absolute value; a throwing formatter falls back to the locale number format.
- 3611519: `utilities.css` adds width-tiered spans for `lr-grid-12`: `lr-span-m-1` – `lr-span-m-12`, `lr-span-l-1` – `lr-span-l-12` and `lr-span-xl-1` – `lr-span-xl-12` re-span a child once the grid itself is at least 56rem, 80rem or 120rem wide. Each tier overrides the base `lr-span-n` and the smaller tiers, an unset tier keeps the next smaller one, and the 6-column and single-column collapse below 56rem is unchanged.
- 8620688: `lr-heatmap`: new `valueFormatter` formats the gradient legend endpoints, unlabeled `legendStops` entries, the value range in the accessible summary and the default cell text; a throwing formatter falls back to the default.
- f255f55: `lr-icon` gains built-in `sun`, `moon`, `monitor`, `gem` and `sliders-horizontal` glyphs for appearance launchers.
- 8620688: `lr-icon-button` gains `flip` and `rotate`, forwarded to its nested `lr-icon`; `flip="rtl"` mirrors a directional glyph such as a chevron only under a right-to-left direction. Unset, the glyph renders unchanged.
- 4faf040: `lr-icon` accepts `flip="rtl"`, which mirrors a directional glyph horizontally only while the icon's resolved direction is right-to-left and follows direction changes live.
- 8620688: `lr-ingestion-queue` gains `without-announcements`, which suppresses its assertive failure announcements for applications that report failures themselves, while the rows, their visible error text and the polite status announcements stay unchanged.
- 8620688: `lr-file-input` and `lr-emoji-picker` gain `label-placement="start"`, the shared inline-start label column of the other labelled form controls; unset, the label stays above the field.
- 7a12788: Add the shared `appearance` property to `lr-locale-picker` (default `outlined`, unchanged); `appearance="plain"` paints the trigger like a plain `lr-icon-button` so a flag-only language launcher matches neighbouring icon buttons.
- 15ac457: `lr-map-marker-activate` is now cancelable. The marker's popup toggles only after the event has been dispatched, synchronously, and `preventDefault()` vetoes it: the popup stays as it was and focus stays where it is. A listener that moves focus itself, such as to a rename field beside the map, keeps it; the popup still opens without taking focus, so hosts no longer need to wait animation frames. Enter and Space on a marker now toggle its popup exactly once (Space previously only emitted the event).
- 83d57fd: `lr-map` adds `refresh-expired-tiles` (default `true`); `refresh-expired-tiles="false"` keeps expired tiles and lets plain raster tiles load as images, and the map docs gain a Content Security Policy section listing the directives each map resource needs.
- 57cb2f1: `lr-markdown` and `lr-markdown-core` gain `--lr-markdown-heading-color`, `--lr-markdown-code-color` (inline code), `--lr-markdown-code-block-border-color` and `--lr-markdown-code-block-border-width` tokens; unset, rendering is unchanged.
- 83d57fd: `lr-navigation-menu` accepts `mobile-breakpoint="auto"`, which collapses the menu only when its items no longer fit on one row and expands it again once they fit with `--lr-navigation-menu-auto-collapse-margin` to spare, re-evaluating on resize, font loads and item or label changes.
- 071c653: `lr-popover` gains `show({ returnFocusTo })` and a `returnFocusTo` property, so a popover opened by code next to an element returns focus there on Escape, light dismiss and `hide()` without writing any ARIA on that element.
- 8620688: `lr-radial-bar`: new `valueFormatter` formats every value and maximum in the segment list; a throwing formatter falls back to the locale number format.
- 3167e8a: `lr-reorder-item` gains a `locked` boolean that pins a row at its index: it renders no move controls, ignores the keyboard shortcut and cannot be a move target, while other rows skip over it.
- 103680b: `lr-table` gains `groupFooter`, which renders a per-group subtotal row after each `groupBy` group, either by reusing every column's `footer(rows)` (`true`) or from a callback returning cells keyed by column.
- 3611519: `lr-table` adds `--lr-table-sticky-header-offset` and `--lr-table-sticky-footer-offset` (default `0`): under `scroll-mode="page"`, and under `"auto"` while the table keeps page flow, the sticky header row pins that far below the top of the page or outer scroller, and the `columns[].footer` row that far above its bottom, so an app shell's own sticky top bar no longer covers the header. A table that scrolls itself ignores both, since it pins at its own scrollport's edge.
- dccfcaa: The theme bootstrap and `startLyraStyle()` accept a per-axis restore policy (`restore: ['mode', 'accent']` or `data-lr-theme-restore="mode accent"`) that leaves unlisted style axes to the host, and the new `@aceshooting/lyra-ui/vite/theme-bootstrap.js` plugin serves, emits and references the classic `theme-bootstrap.js` asset for strict-CSP Vite apps.
- 8620688: `lr-toggle` gains `--lr-toggle-min-inline-size` (unset by default), a minimum inline size that can only raise the built-in conformant floor, so a row of toggles can share one width.
- 8620688: `lr-tooltip` gains `show({ returnFocusTo })` and a `returnFocusTo` property, matching `lr-popover`: Escape from actionable tooltip content, and any close of a `showAt()` tooltip, return focus to the chosen element.
- 8620688: `lr-docx-viewer`, `lr-pptx-viewer`, `lr-svg-viewer`, `lr-html-viewer`, `lr-csv-viewer`, `lr-spreadsheet-viewer` and `lr-model-viewer` gain `fill`, the same contract as `lr-pdf-viewer`'s: the viewer takes a definite parent's block size and its own scroll container takes the rest, replacing the `max-height` cap (the camera height for `lr-model-viewer`). Unset, each viewer keeps its content height.
- 3611519: `lr-csv-viewer`, `lr-spreadsheet-viewer` and `lr-dataset-viewer` add `--lr-csv-viewer-sticky-header-offset`, `--lr-spreadsheet-viewer-sticky-header-offset` and `--lr-dataset-viewer-sticky-header-offset` (default `0`): under `scroll-mode="page"` the sticky header row pins that far below the top of the page, so an app shell's own sticky top bar no longer covers it. The default `self` mode ignores the token.
- 3611519: `lr-virtual-list` adds `--lr-virtual-list-sticky-header-offset` (default `0`). Under an external `scrollElement` or the `Window`, the `sticky-group` band pins that far below the scroller's top edge, so it clears an application's own sticky top bar. The offset is resolved live (`px`, `rem`, `em`, CSS math), and the group shown, the push-out, and `scrollToIndex()`/`active-item-id` targets all account for it. A list scrolling its own viewport ignores it.

### Patch Changes

- c773d53: `lr-agent-run` hides its `actions` wrapper when nothing is slotted and neither Cancel nor Retry applies, so it no longer takes a gap in the header row.
- c773d53: `lr-agent-workspace` hides its header when the label is empty and there are no header actions or input-limit notices, instead of painting an empty padded, bordered row.
- 8620688: `lr-alert` and `lr-callout` centre a one-line message and the icon on the close control, while a wrapped message still starts at the top of the row.
- 8620688: `lr-alert` with `variant="neutral"` no longer paints its icon, outlined or plain text, countdown and accent fill in the brand colour; it uses the body text colour and the neutral fill, like `lr-callout`.
- 8620688: `lr-av-player` `seek()` and `currentTime` writes made right after a `src` change now apply to the new source instead of being discarded.
- 3611519: `lr-calendar` month-view day cells no longer carry an `aria-label` holding only the full date, which overrode the day number, event titles and "+N more" notice the cell shows (axe `label-content-name-mismatch`, WCAG 2.5.3). Each `gridcell` is now named from its content: the visible day number first, then a visually hidden full date, any `dayContent`, the event titles and the overflow notice. `dayContent` output is part of that name instead of an `aria-describedby` description, so it is not announced twice. Arrow-key navigation and the roving tab stop are unchanged.
- f283598: `lr-callout` with `variant="neutral"` no longer paints its text, border and accent fill in the brand colour: it now uses the body text colour, the neutral normal border and the neutral normal fill.
- 8620688: `lr-chart`, `lr-lite-chart` and `lr-box-plot`: a caller formatter (`formatter`, `valueFormatter`, the tooltip title/footer formatters, and lite-chart's `pointText`, `legendText`, `tableCellFormatter` and `tickFormat`) that throws or returns nothing now falls back to the next formatter or the default text instead of breaking the render, tooltip or export, and a non-string result is converted to text.
- 8620688: `lr-checkbox-group` keeps a `value` entry that no checkbox carries yet and checks the checkbox that later arrives with, or is given, that value, instead of dropping it.
- 8620688: `lr-chip-group` presses or releases a chip whose own `value` is assigned or changed after the group's `value`.
- 8620688: `lr-color-picker` discards a typed or rejected text draft on form reset instead of still showing it as invalid.
- c773d53: `lr-confirm-bar` drops its empty footer row once decided at every size, not only the dense ones, so the default bar no longer keeps an extra gap between the heading and the status. Slotted footer content stays.
- c773d53: The viewer, file-input, video, icon and code-block docs state the Content Security Policy directives each needs: `connect-src` for fetched sources, `img-src` for `blob:` and `data:` images, `worker-src` for the PDF.js worker, the ebook chapter resources, and `'wasm-unsafe-eval'` for the opt-in Oniguruma engine.
- 2e7fcd7: Components now render under a `style-src 'self'` Content-Security-Policy with no `'unsafe-inline'`. Per-instance styles, including the first render of every `styleMap()`, are written through the CSSOM instead of `style` attributes; `lr-lite-chart` hit targets, `lr-rating` symbols and the `lr-flag` loading skeleton take their static rules from component stylesheets; `confirm()`, `prompt()` and `lr-archive-viewer` adopt constructed stylesheets instead of appending `<style>` elements; the `lr-mcp-app` proxy frame resets its body margin through the CSSOM; and the dark-theme probe used by `lr-markdown` and `lr-code-block` no longer sets a `style` attribute. Shiki token colours and third-party document content still carry inline styles; the styles guide lists these exceptions.
- 3611519: `lr-date-picker` (and the `lr-date-input` popup) no longer hides custom day content from a day's accessible name. A day whose `dayContent` output or `day-YYYY-MM-DD` slot replaced the day number kept an `aria-label` holding only the full date, which overrode the text the cell shows (axe `label-content-name-mismatch`, WCAG 2.5.3). Such a day is now named from its visible content followed by a visually hidden full date; days showing the built-in number keep their full-date label.
- 8620688: `lr-dialog`, `lr-drawer`, `lr-tool-select-dialog` and `lr-tool-result-dialog` now reveal a slotted footer after server-rendered hydration instead of keeping it hidden, and a hydrated open `lr-tool-result-dialog` no longer fails its first update.
- 50453c9: `lr-drop-zone` now claims only file drags while enabled, so text and link drops into inputs inside its region (and every drop on a disabled zone) keep their native behavior, and its `for`/`target` overlay stays inside the viewport and is re-measured on scroll and resize during a drag.
- 8620688: `lr-ebook-viewer` shows a `location` assigned together with a new `src` in the new book, and `getToc()` and `search()` no longer read the previous book while the new one loads.
- 2f2f7ca: The optional `emoji-picker-element-data` peer range for `lr-emoji-picker` now starts at `^1.9.0`, the current release of the emoji dataset.
- c773d53: `lr-entity-card` hides its `actions` wrapper with `without-focus-button` and nothing slotted, so it no longer takes a gap in the header.
- 83d57fd: The theming guide states that no font files ship, that the default Geist/Inter stacks fall back to system fonts, and shows how to self-host fonts or set `--lr-theme-font-family-body` and `--lr-theme-font-family-mono`.
- 8620688: Under forced colors, the active quick-range preset of `lr-date-picker` and `lr-time-range`, the pressed before/after toggle of `lr-image-editor`, and the selected `lr-time-input` column option now paint with the system `Highlight`/`HighlightText` pair, so the active state stays visible.
- 8620688: `lr-activity-feed` falls back to its default time when `formatTimestamp` throws or returns nothing, instead of failing the entry render.
- 8620688: `lr-agent-run` falls back to its default cost text when `formatCost` throws or returns nothing, instead of failing the render.
- 8620688: `lr-chat-message` falls back to its default time when `formatTimestamp` throws or returns nothing, instead of failing the render.
- 8620688: `lr-checkpoint` falls back to its default time when `formatTimestamp` throws or returns nothing, instead of failing the render.
- 8620688: `lr-data-grid` renders the raw value as text when a column `formatter` or `aggregatedFormatter` throws, and CSV/copy uses the raw value, instead of failing the grid render.
- 8620688: `lr-slider` keeps its numeric `aria-valuetext`, tooltip and formatted readout when `valueFormatter` or `tooltipFormatter` throws, instead of failing the render.
- 8620688: `lr-thread-list` falls back to the localized month label when `formatDate` throws or returns nothing, instead of failing the render.
- 8620688: `lr-time-range` omits a handle's `aria-valuetext` when `valueFormatter` throws, instead of failing the render.
- 8620688: `lr-tool-timeline` falls back to its default time when `formatTimestamp` throws or returns nothing, instead of failing the entry render.
- 8620688: `lr-usage-badge` falls back to its built-in duration text when `formatLatency` throws or returns nothing, instead of failing the render.
- 8620688: `lr-heatmap`: a nullish `legendStops` entry, or one with neither a finite `value` nor a `label`, is skipped instead of rendering "NaN".
- 8620688: `lr-stepper`, `lr-toggle-group` and `lr-reorder-list` hydrate server-rendered children without a mismatch, projecting step numbers, the roving tab stop and move boundaries right after hydration; `lr-reorder-list` also no longer throws when it upgrades before its items.
- 8620688: `lr-widget` and `lr-table` restore a persisted `storage-key` preference right after hydrating server-rendered markup instead of before it, so the restored state no longer leaves stale server markup.
- 8620688: `lr-details`, `lr-accordion-item`, `lr-stat` and `lr-source-card` hydrate server-rendered markup with slotted content (a summary, label, start, caption, actions or full text) without a hydration mismatch or a stale fallback, and correct to the slotted layout right after hydration.
- 8620688: Icon-only controls built on the shared icon-action styles (`lr-zoomable-frame` zoom buttons and others), the `lr-lightbox` close, zoom and navigation buttons, and the `lr-map-anchor` and `lr-map` popup close buttons no longer grow past `--lr-icon-button-size` under a tall inherited line-height at large text sizes.
- 8620688: `lr-icon` sprite-sheet libraries now render a same-origin sheet on a page served from its own custom scheme (such as `app://host/icons.svg#home`).
- 8620688: `lr-image-viewer` `zoomIn()`, `zoomOut()` and `resetZoom()` now step from a `zoom`, `minZoom`, `maxZoom` or `zoomStep` assigned in the same task.
- 95c821c: Document that lr-input's date, datetime-local and time types follow the browser locale and point to lr-date-input and lr-time-input.
- c773d53: `lr-knowledge-base-admin` hides its `settings` wrapper while nothing is slotted there, so the layout no longer ends with an empty gap.
- 8620688: `lr-map`: without `countColor`, each cluster count now takes a readable foreground for its own circle fill (the on-tone color when it reaches 4.5:1 contrast, otherwise white or black), so counts stay legible over light `colorSteps` or `color` fills.
- 8620688: `lr-map` external data-layer tile, TileJSON and image URLs, relative or absolute, now resolve on the page's own custom-scheme origin (such as `app://host/tiles/{z}/{x}/{y}.pbf`); other origins and credentialed URLs stay refused.
- 8620688: `lr-map` image URL sources now load from the page's own custom-scheme origin (such as `app://host/sprites/pin.svg` in a desktop shell); other origins and credentialed URLs stay refused.
- c773d53: `lr-model-viewer` hides its footer when there is neither a download link nor a retry button, so no empty padded row is left at the bottom.
- 8620688: The `neutral` variant no longer paints in the brand colour in `lr-progress-bar` and `lr-progress-ring` indicators: they now use the quiet text grey (`--lr-color-text-quiet`).
- 83d57fd: `lr-page` no longer exposes an empty navigation landmark: while nothing is assigned to `navigation`, `navigation-header` or `navigation-footer`, its internal `<nav>` has no landmark role or name, and the named landmark returns as soon as content is assigned.
- c773d53: `lr-page` stretches a short main to the bottom of the page in the mobile view as it already did on desktop, and with `disable-navigation-toggle` the hidden toggle's container no longer leaves a gap after slotted header content.
- c773d53: `lr-page-rail` exposes no navigation landmark or accessible name while its page count is 0, so a loading rail no longer announces an empty navigation region.
- 8620688: `lr-pdf-viewer` no longer answers `getPageText()`, `goToPage()`, `getOutline()` or `renderPageThumbnail()` from the previous document after `src` changes and before the new one loads.
- 8620688: `lr-pdf-viewer` now accepts a `workerSrc` (or resolved worker module) on the page's own custom-scheme origin, so a bundler-emitted worker URL works in a desktop shell served from `app://host/`.
- 8620688: `lr-pptx-viewer` `goToSlide()` and `renderPageThumbnailToContainer()` no longer act on the previous presentation after `src` changes and before the new one mounts.
- eb3ac64: The published `package.json` no longer carries the repository's internal `scripts`, `devDependencies` or package-manager pin, so consumers see only the fields that describe the package.
- 6c8e1ae: Media sources and fetched resources now accept absolute URLs on the page's own custom-scheme origin (such as `app://host/assets/x.svg` in a desktop shell), so `lr-image`, `lr-avatar`, `lr-flag` and other resource-loading components render there; other origins, links and downloads, and `javascript:`/`vbscript:`/`file:`/`about:` URLs stay refused.
- 8620688: Hide the native scrollbar on a horizontal `lr-scroller` with `controls` (including the `lr-path-strip` breadcrumb strip), so the strip no longer shows two scroll affordances. Touch, wheel, trackpad and keyboard scrolling still work; vertical scrollers and scrollers without controls keep the browser scrollbar.
- 8620688: `lr-callout`, `lr-dialog`, `lr-drawer` and `lr-app-rail-group` no longer nest headings: when the heading (or dialog `label`) slot holds its own `h1`–`h6` or `role="heading"` element, the wrapper drops its heading role and level, and the dialog title wrapper is now a `div` so a slotted heading is valid markup.
- 8620688: A linked `lr-stat` forwards host `focus()` and `blur()` to its whole-card anchor, like `click()`; a `focus()` before the first render is applied once it has rendered.
- 8620688: `lr-step` applies a `focus()` called before its first render once it has rendered, and `blur()` releases its button.
- 8620688: `lr-step` with `variant="neutral"` no longer paints its marker and connector in the brand colour: it uses the neutral normal fill, border and on-fill text.
- 8620688: `lr-tab-group` keeps an `active` name assigned while it has no tabs and selects that tab once the tabs load, instead of falling back to the first tab.
- 45da3c3: `lr-toast-item` paints a neutral toast's icon in the quiet text tone (readable against the surface), adds an icon-only `--lr-toast-icon-color` hook, and centres a one-line message on the close control while wrapped messages stay top-aligned.
- 83d57fd: `lr-toast` exposes its stack as a labelled `region` landmark (localized "Notifications", overridable with a host `aria-label`) while it holds toasts, so visible toasts no longer sit outside every landmark; it is not a live region and an empty stack exposes no landmark.
- 8620688: `lr-toggle-group` holds a `value` assigned while its toggles still lack matching `value`s and applies it once a toggle carries one, instead of dropping it.
- 8620688: `lr-treemap`: nodes omitted for a missing or repeated `id` or an invalid leaf `value` now show a localized "The value is invalid." notice, or an error status when no node remains, instead of disappearing silently.
- 8620688: `lr-video-playlist` `goTo()`, `next()` and `previous()` now see videos appended or removed in the same task.

## 33.3.0

### Minor Changes

- 9a88b2e: Add an optional More menu to horizontal tab groups. Trailing tabs move into the menu when space runs out, and More shows the selected state when it represents the active tab.

  Let video players use the clip's aspect ratio and fit inside a height-bounded stage. `lr-video.play()` and mounted `lr-av-player.play()` and `toggle()` apply a pending source assignment before acting, so a clip can be switched and played in the same task.

  These additions increase the minified, gzip-compressed all-components build by 3,466 bytes. The layout family grows by 2,597 bytes for tab measurement and accessible overflow navigation. The media family grows by 673 bytes for player sizing and source synchronization. A granular tab-group import loads the popup positioning code when the menu first opens.

  The translated More label brings the unpacked translations package to 9,123,513 bytes. The IDE package with the new attributes and styling parts measures 1,978,341 bytes packed.
- 1dc5edc: Add `lr-image-editor` for photo adjustments, cropping, rotation, flipping, before-and-after comparison, and full-resolution image export. Add responsive columns to `lr-virtual-list`, a per-image details panel to data-backed lightboxes, and opt-in clearing and visible labels to ratings.

  The image editor, lightbox details and map styling bring the media barrel to 417,689 gzip bytes. The viewers barrel includes the map through the GeoJSON viewer and measures 496,491 bytes. Responsive virtual rows also ship with components that render virtual lists, including the PDF viewer. The JSON viewer used in the chat composition adds 609 gzip bytes to its lazy JavaScript. Rating labels and the additional English messages contribute to the overlays and localization bundles. The registration catalog includes the new editor tag, bringing the scoped loader’s initial route to 11,849 bytes. The 16 exceeded direct-entry ceilings and that initial-route ceiling advance to the next 64-byte boundary of their measured sizes.

  Bound pan-and-zoom image viewports to the available height so portraits fit and zoomed images stay scrollable. Add mouse dragging for overflowing images.

  Support clustered thumbnail markers, categorical line colors, and dash patterns on map data layers. Decorative overlay layers no longer intercept feature clicks. Map legend entries can omit their pattern, and empty map and word-cloud legends have a localized empty state.

  The image editor messages add 78,541 unpacked bytes across 75 existing media catalogs. The generated IDE archive for the new tag and expanded APIs measures 1,975,207 packed bytes. The exceeded unpacked translations and packed IDE limits advance to the next 64-byte boundary.
- 67e10e8: Add `lr-transfer-manager` for application-controlled upload and download queues. Display per-transfer and overall progress, live transfer rates and estimated completion times in an application header or a collapsible floating panel. Pause, resume, cancel and retry actions report eligible transfer IDs to the application.

  The new component adds registration code to the utility and full-library bundles, a tag entry to the CDN autoloader, and English messages to the shared localization bundle. The CDN autoloader's initial route measures 14,093 bytes gzip. Transfer messages across the locale catalogs bring the translations archive to 2,073,961 bytes packed and 9,121,822 bytes unpacked. Generated editor data brings the IDE archive to 1,977,010 bytes packed. The affected size limits use the next 64-byte boundary above each measurement.

### Patch Changes

- 8da89aa: The autoloader defines the children a tag composes before the tag itself, the same set the tag's granular `lr-<tag>.js` entry registers. Composites such as `<lr-copy-button>`, which reach into their `<lr-icon-button>` during their first update, no longer throw when loaded through `autoloader.js` or the CDN build. A child whose import fails is left to ordinary discovery, which reports and retries it once the host renders it.
- 5f8b392: Keep keyboard navigation and option activation in `lr-combobox` aligned with the rows shown in the popup. When only a loading or error message is visible, Enter can still commit typed text in `commit="text"` mode. Server searches that keep their options on screen continue to support keyboard selection.

  The full server-rendering entry includes this keyboard handling and measures 1,882,243 gzip bytes, 11 bytes above its previous reviewed measurement. Its size ceiling advances to the next 64-byte boundary.
- d109fb5: `lr-map` point image thumbnails no longer affect map readiness: a failure while placing thumbnails keeps the fallback circles instead of failing the map, and `whenIdle()` no longer waits for thumbnail downloads. Thumbnails are rasterized at the display's pixel density, up to 4×, so they stay sharp on high-density screens.
- d109fb5: `lr-image-editor` keeps its Preset and Aspect selects in sync with the applied settings after repeated rotations, moves the crop in the direction of the Crop X thumb in right-to-left layouts, and redraws the preview at most once per animation frame while a slider is dragged. `lr-lightbox` exports the `LyraLightboxDetailsPlacement` type for its `detailsPlacement` property.
- d109fb5: Hiding the current `lr-stepper` step now moves `active` to the next visible step (or the previous one when none follows) and fires `lr-step-change`, matching `lr-tab-group`. In a tab group with an overflow menu, the More button returns the tab stop to the selected tab once focus leaves the strip.
- efde51a: Honor the native `hidden` attribute on `lr-tab` descriptors. Hidden tabs stay out of the strip and keyboard navigation, and their paired panels remain available through `lr-tab-group.show(name)` or an explicit `active` selection.

  Child-mode steppers skip hidden steps during navigation, and carousels exclude hidden slides from pagination and the current-slide index. Both update when a child is hidden or revealed.

  Hidden-child navigation brings the layout family bundle to 422,280 bytes gzip. Tab groups also ship through the retrieval and viewer families. The affected family, full-library, autoloader and server bundle limits advance to the next 64-byte boundary above their measurements. Updated editor descriptions bring the IDE archive to 1,977,196 packed bytes.
- 029d3ee: Hide the native scrollbar on horizontal `lr-tab-group` strips that use built-in scroll controls. Touch, trackpad and keyboard scrolling still work. Vertical tablists and horizontal strips with `without-scroll-controls` or `no-scroll-controls` retain the browser scrollbar.

  The additional tab styles ship in the retrieval and viewer families, the CDN autoloader and the full server registration bundle. Each of those four gzip measurements crossed its previous limit by less than 64 bytes. Their updated limits use the next 64-byte boundary.
- d109fb5: `lr-transfer-manager` reports more accurate queue metrics. Failed and cancelled transfers leave the overall progress, so a queue with a cancelled item can reach 100 %. The overall remaining time counts only bytes still due from active and queued transfers. Remaining time appears only on active rows. Throughput and remaining time expire after ten seconds without a new snapshot, so a stalled connection reads as unknown rather than as its last speed. Rates scale from B/s to GB/s, hours keep one decimal, and the collapsed percentage rounds down so an unfinished queue never reads 100 %. Completion and failure of a transfer are now announced to assistive technology.
- d109fb5: `lr-video` with `fit="contain"` keeps full-width media with the controls below it when a narrow player sits in a parent without a set height, and `play()` no longer reloads the clip after an edit to a `<track>` attribute alone. `lr-combobox` clears a highlighted option when `loading` changes and hides it, so the highlight never returns on a different option.

## 33.2.0

### Minor Changes

- 8a8ecb0: Three new data components:

  - `<lr-bar-list>` ranks rows as horizontal DOM bars with a real label over each bar and a locale-formatted value at the row's end. It takes `items` (`label`, `value`, optional `variant`), `label`, `max`, `sort` (`descending` by default, `ascending` or `none`) and a host-only `valueFormatter`. Rows form a labeled list read as "label value"; the bars are decorative.
  - `<lr-radial-bar>` draws concentric SVG progress arcs, one ring per segment (`label`, `value`, optional `max` and `variant`), with an optional visible legend (`with-legend`) and a host `max`. Assistive technology reads a labeled list of "label: value of max".
  - `<lr-category-bar>` splits one bar into consecutive threshold ranges (`values`, optional `variants`) with an optional `marker` and boundary labels (`with-labels`). It is a labeled group whose text names the range the marker falls in, or lists every range.

  `<lr-sequence-strip>` gains a `label` property that names its list; a host `aria-label` still wins, and the generated category summary remains the name when neither is set.
- 83884b3: `<lr-calendar-viewer>` accepts already-loaded plain events through a new `events` property (`LyraCalendarViewerEventRecord[]`: `id`, `title`, ISO 8601 `start`/`end`, `allDay`, `location`, `description`). Records render as text, in array order, through the same model and bounds as a parsed `.ics` document, and need no `ical.js` peer. Invalid dates are ignored for that field only. While `events` is non-null it takes precedence over `src`.

  `<lr-geojson-viewer>` accepts an already-parsed GeoJSON `FeatureCollection`, `Feature` or geometry through a new `data` property. It is validated and bounded exactly like a fetched document, rendered from a private copy, and rejected with the same localized messages. While `data` is non-null it takes precedence over `src`.

### Patch Changes

- 83884b3: A property assigned to a Lyra element after it upgrades, but before its first update, is no longer overwritten by the value it was given while it was still undefined. A lazily registered child such as `<lr-table>`'s pager could otherwise keep a stale `total` of `0` after the table's rows arrived, leaving Next disabled, because the table does not assign a value that has not changed again.
- 83884b3: `<lr-radio-group>` now keeps a `value` assigned before its radios carry their own values and selects the matching radio once one arrives, instead of dropping it when the first radio connects. A user selection, a newer host value, a form reset or a restore still replaces the pending value.

  `<lr-context-meter shape="ring">` keeps its centre caption inside the ring's hole, and its ring circles no longer inherit the bar shape's band backgrounds, so a contrast check no longer reads an arc's tone as the caption's backdrop.

## 33.1.0

### Minor Changes

- 328e3cd: `lr-map` gains `anchorAvoidSides`, a list of `{ element, side }` obstacles that keeps anchors on a
  named side of each: `'block-end'` (below it), `'block-start'`, `'inline-start'` or `'inline-end'`
  (logical, so they follow RTL), or `'auto'`, the cheapest edge that `anchorAvoid` uses. Use it for
  chrome whose cheapest edge changes with its size, such as a floating search bar whose results list
  opens and would otherwise squeeze the anchored panel into a narrow column beside it. An element in
  both `anchorAvoid` and `anchorAvoidSides` takes its side from the latter; `anchorAvoid` itself is
  unchanged. The new `LyraMapAnchorAvoidObstacle` and `LyraMapAnchorAvoidSide` types are exported.
  `anchorAvoid`, `anchorAvoidSides` and `controlsAvoid` also no longer reserve space for an obstacle
  hidden with `visibility: hidden` (including an inherited one), and re-measure when an obstacle's own
  `style`, `class` or `hidden` attribute changes.
- 03bca9a: `utilities.css` adds `lr-button` and `lr-card`, light-DOM classes that give a plain `<a href>` or
  `<button>` the look of `<lr-button>` and any element the surface of `<lr-card>`, with nothing to
  hydrate. They read the same `--lr-button-*` and `--lr-card-*` hooks and theme tokens as the
  components. Variant comes from `lr-neutral|brand|success|warning|danger` and size from
  `lr-size-2xs` … `lr-size-xl`, on the element or an ancestor. Appearance comes from `lr-accent`,
  `lr-filled`, `lr-outlined`, `lr-filled-outlined` or `lr-plain` on the element. Hover, press, keyboard
  focus, `:disabled` and `aria-disabled="true"` states, RTL, dark scopes and reduced motion are covered.
  The variant classes also publish `--lr-variant-on-loud`. `lyra-ui-migrate` now rewrites Web Awesome's
  `wa-button`, `wa-accent`, `wa-filled`, `wa-outlined`, `wa-plain` and `wa-pill` classes to these
  counterparts instead of only reporting them.

### Patch Changes

- 328e3cd: Server-rendered components no longer render a second copy of their template when Lit's hydration support was not installed in time. A code-splitting bundler can move Lit into a shared chunk that evaluates before `@aceshooting/lyra-ui/hydration.js`, which left the server's declarative shadow root in place with a duplicate tree rendered in front of it. A component now detects a server-rendered shadow root that Lit cannot hydrate, discards the server markup and renders into the same shadow root, and the development build warns once naming the cause. The SSR guide adds a bundler recipe (one shared chunk for Lit and `hydration.js`, or `hydration.js` as a separate first script) so such pages hydrate instead of re-rendering.
- 29841f7: `lyraSsrElementRenderers()` now returns a fresh mutable array type instead of a readonly tuple, so the documented `render(template, { elementRenderers: lyraSsrElementRenderers(LitElementRenderer) })` call compiles under strict TypeScript against `@lit-labs/ssr`'s `RenderInfo` (it previously failed with TS4104). Each call returns a new array, so a caller that mutates it affects nobody else.

## 33.0.0

### Major Changes

- 6dc25b2: `lr-lightbox`: `lr-after-show` and `lr-after-hide` now fire once the open or close animation has
  finished, as on the other overlays, instead of straight after the render. Under
  `prefers-reduced-motion` or a zero `--show-duration`/`--hide-duration` they still follow the render
  directly. `show()`, `hide()` and `close()` resolve with the after-events, and a transition
  interrupted by the opposite one emits no after-event of its own. Migration: code that relied on
  `lr-after-hide` arriving while the surface was still fading (`data-closing` set) should listen for
  `lr-close` instead; code that waited for the motion separately can rely on the after-events.
- 6dc25b2: `--lr-overlay-radius` now defaults to `var(--lr-radius-container)` on every floating surface, as the
  shared overlay surface already resolved it. The fallbacks that still read `var(--lr-radius)` follow:
  the `lr-drawer` `floating` panel, the `lr-dialog` (and so `lr-drawer`) close button, the
  `lr-time-input` popup and `lr-toast-item` (whose `--lr-toast-item-radius` default is documented as
  `var(--lr-radius-container)` too). The documented default changes on every tag that listed
  `var(--lr-radius)`. Nothing changes unless a theme sets `--lr-theme-border-radius-container`, which
  these surfaces now follow. Migration: to keep the previous corners under such a theme, set
  `--lr-overlay-radius: var(--lr-radius)` (or the component's own radius hook) on the affected
  surfaces or an ancestor. `lr-tooltip` keeps `var(--lr-radius-xs)`; `lr-color-picker`,
  `lr-locale-picker`, `lr-model-select` and `lr-voice-picker` popups keep following their own
  component radius while `--lr-overlay-radius` is unset.
- 6dc25b2: `lr-table`: the `lr-page-change` detail type now declares `pageSize` and `offset` as required,
  `Readonly<{ page: number; pageSize: number; offset: number }>`, matching `lr-before-page-change` and
  `lr-pagination`. The runtime already sent both fields, so listeners are unaffected and can drop any
  fallback for the two fields. Migration: code that builds this detail itself (test mocks, `dispatchEvent`, typed
  event-map stubs) must now include `pageSize` and `offset` (`offset` is `(page - 1) * pageSize`);
  TypeScript reports every such site.
- 52a9ecf: `lr-copy-button`'s `feedback-duration` defaults to `1000` ms instead of `1500` ms, the default both
  Web Awesome's `wa-copy-button` and Shoelace's `sl-copy-button` use. A non-finite value now falls
  back to `1000`. The `wa-`/`sl-` migration no longer inserts `feedback-duration="1000"` on converted
  copy buttons, because the default already matches. Other built-in copy affordances keep their own
  feedback timing.

  ## Migration

  A copy button without `feedback-duration` now returns to its copy icon half a second sooner. To keep
  the previous timing, set `feedback-duration="1500"`. `npx lyra-ui-migrate --origin=lyra-v32 --check`
  reports each `.feedbackDuration` property read, write and binding on an `lr-copy-button`; search
  markup for `<lr-copy-button` elements without `feedback-duration` yourself.
- 6dc25b2: `--lr-form-control-label-gap` is now the one label-to-field gap in every placement. Besides the
  `label-placement="start"` column gap (default `var(--lr-space-m)`), it spaces a label above the
  field, in top placement and in a collapsed start row (default `var(--lr-space-xs)`; the control's
  own row gap in `lr-radio-group` and `lr-slider`, `0px` in `lr-checkbox-group`). It applies to every
  control that takes `label-placement`, plus `lr-segmented` and `lr-file-input`.
  `--lr-form-control-label-block-gap` is removed.

  ## Migration

  Run `npx lyra-ui-migrate --origin=lyra-v32` after upgrading: it rewrites every
  `--lr-form-control-label-block-gap` to `--lr-form-control-label-gap`. Then review where the
  start-column gap was set: a `--lr-form-control-label-gap` declared on a form or a shared ancestor
  now also spaces the top labels under it. Move that declaration onto the start-placed controls (for
  example `[label-placement='start'] { --lr-form-control-label-gap: … }`) when only the column should
  change, and drop a block-gap declaration that the rewrite now duplicates.
- 6dc25b2: `label-placement="start"` supports a content-sized label column:
  `--lr-form-control-label-inline-size: auto` makes the column as wide as the label text (never wider
  than the row), so the `::part(form-control-label)` flex override is no longer needed. The column
  token is now the label's flex basis, and the collapse below
  `--lr-form-control-label-collapse-inline-size` sets a full-row minimum instead of a full-row basis.
  The label is capped at the row's inline size, so a column token wider than the control no longer
  overflows it. This covers every control that takes `label-placement`.

  ## Migration

  Remove a `::part(form-control-label)` rule that only set `flex`, `flex-basis` or
  `min-inline-size` to size the start column, and set `--lr-form-control-label-inline-size: auto`
  instead. With a content-sized column the hint and error start at the row's inline-start edge rather
  than under the field. A label column wider than the control is now clamped to it.
- 6dc25b2: `lr-slider`'s label now uses the form-control label size: `--lr-form-control-label-font-size`
  defaults to `var(--lr-font-size-md-sm)` instead of `inherit`, so a slider label matches the
  `lr-input` and `lr-select` labels beside it.

  ## Migration

  A slider whose label should keep following the surrounding font size sets
  `--lr-form-control-label-font-size: 1em` on the slider (not `inherit`, which a custom property
  applies to itself). A slider that already set the token to `var(--lr-font-size-md-sm)` can drop it.
- 52a9ecf: `lr-timeline` accepts `orientation="auto"`, matching Web Awesome's `wa-timeline`. An auto timeline
  measures its own inline size and runs as a row while every item gets about 10em of it, and as a
  column otherwise, so the same markup stacks on a 320px phone or in a narrow pane with no breakpoint
  to author. It renders as a column until it has been measured, including server-rendered markup. The
  new read-only `effectiveOrientation` property reports the axis in effect, and while `auto` the host
  carries a matching `data-effective-orientation` attribute. A row mirrors under RTL like
  `horizontal`.

  ## Migration

  The `orientation` property's type is now `LyraTimelineOrientation`
  (`'vertical' | 'horizontal' | 'auto'`), so TypeScript code that switches over it exhaustively, or
  assigns it to a `LyraOrientation`, needs an `auto` branch or a read of `effectiveOrientation`
  instead. Markup that already set `orientation="auto"` used to fall back to a column and now adapts
  to its width; set `orientation="vertical"` to keep the column. `npx lyra-ui-migrate
  --origin=lyra-v32 --check` reports each `.orientation` property read, write and binding on an
  `lr-timeline`.
- 6dc25b2: `lr-token-input`'s `delimiter` is now a set of single-character delimiters, matching the upstream
  tag-input semantics: each character is a delimiter on its own, so `delimiter=";,"` splits a draft
  (and a string assigned to `value` or `defaultValue`) at every semicolon and every comma, and typing
  either one commits the draft. Characters are code points, so an emoji delimiter stays whole.
  `null`, `delimiter="none"` and `delimiter=""` still disable splitting.

  ## Migration

  A single-character delimiter behaves as before. A delimiter longer than one character used to
  match only as one whole string, and no keystroke committed it; it now splits at each of its
  characters. `npx lyra-ui-migrate --origin=lyra-v32 --check` reports each `.delimiter` property
  read, write and binding on an `lr-token-input`; search markup for `delimiter="` attributes longer
  than one character yourself. Where a token may contain one of those characters, use a single
  delimiter character that never appears in a token.

### Minor Changes

- d02b1b6: Add an opt-in Bootstrap Icons preset for `<lr-icon>` at
  `@aceshooting/lyra-ui/components/utility/icon/icon-library-bootstrap.js`.
  `registerBootstrapIconLibrary({ name?, basePath?, version? })` resolves `<name>.svg` from a pinned
  jsDelivr `bootstrap-icons` release, or from a self-hosted folder, and returns an unregister
  callback. Registering it as `'default'` keeps the icon names of migrated Shoelace markup rendering,
  since Bootstrap Icons is Shoelace's default vocabulary. The resolver validates names and fails
  closed with the localized icon alert before any request; downloads keep the existing byte cap,
  sanitizing and shared cache, and importing the module registers and fetches nothing.
  `createBootstrapIconResolver()`, `bootstrapIconMutator` and `BOOTSTRAP_ICONS_DEFAULT_VERSION` are
  exported for custom resolvers. The migration codemod's icon review now names the matching preset:
  Bootstrap Icons for `sl-icon`/`sl-icon-button`, Font Awesome for `wa-icon`.
- 22a4f2f: Add a library-level syntax grammar registry for `<lr-code-block>` and `<lr-code-block-core>`.
  `registerCodeGrammar(name, grammarOrLoader, { aliases? })` and `unregisterCodeGrammar(name)` are
  exported from the root barrel and from
  `@aceshooting/lyra-ui/components/conversation/code-block/code-grammar-registry.js`. A grammar object
  or lazy loader registered once serves every code block on the page; a per-element `languages` or
  `languageLoaders` entry still wins for the same language. Registering or removing a grammar
  re-highlights the connected blocks that show that language, a loader that fails leaves the localized
  plain-text fallback, and invalid names, aliases or sources throw a `TypeError` without registering
  anything.
- 6dc25b2: `lr-combobox`: an option returned by `dataSource` (or a `source` row) may carry `html`, rich markup
  rendered in place of the label text as the new `option-html` part. The markup always passes through
  the optional `dompurify` peer and a passive-content pass, and a superseded result is never applied.
  The text `label` stays the row's accessible name, filter text and committed text. When the peer is
  missing or fails, rows fail closed to their plain labels, the listbox shows the localized
  `comboboxRichContentUnavailable` note (`option-html-fallback` part) and the message is announced once.
- 53802fc: `lr-dialog` and `lr-drawer` open and close from markup alone. Activating any element with
  `data-dialog="open <id>"` opens the dialog with that `id`, and activating a descendant with
  `data-dialog="close"` closes the nearest owning dialog with the new `'close-action'` close reason;
  `lr-drawer` uses `data-drawer` the same way. Both run the ordinary cancelable lifecycle, ignore
  disabled, `aria-disabled` and inert actions, work across open shadow roots, and share one document
  listener that is removed when the last dialog or drawer disconnects. Markup migrated from Web
  Awesome that uses these attributes now works unchanged.
- 6dc25b2: `lr-lightbox` follow-ups:

  - Touch and pen swipes now follow the pointer: once a drag is clearly horizontal the slide moves with
    it, a release at least 50px toward an existing item moves there with the incoming slide continuing
    from the release point, and a shorter or mostly vertical drag, a drag past the first or last item
    without `loop` (followed with resistance) or a `pointercancel` settles the slide back. Directions
    reverse under RTL, and under reduced motion the slide does not follow the pointer. A swipe no longer
    starts on a form field or editable content, or when the `pointerdown` was already handled.
  - An `lr-lightbox-item` whose direct child is a `<template>` shows that template's content as a
    custom slide. The content is copied only while the slide is shown, into a light-DOM
    `<div slot="slide-content">` so page styles apply, and is removed on another slide or after the close
    motion; `width`/`height` keep its proportions and it cannot be zoomed. Slotted form fields and sliders
    in the lightbox keep their own arrow keys.
  - `with-thumbnails` now works with `imageSource`: the strip covers the 15 positions around the current
    image and reads only those descriptors. `LyraLightboxImage` gains an optional `thumbnail` used by the
    strip in `images` and `imageSource` modes.
  - Documented: `lr-item-change`, like `lr-index-change` and `lr-carousel`'s `lr-slide-change`, reports
    navigation (buttons, keys, swipes, thumbnails, `goTo()`/`next()`/`previous()`) and is not fired when
    `index` is written directly.
- e4f09a0: The `lyra-ui-migrate` codemod now rewrites more of a Web Awesome or Shoelace project:

  - Translation imports such as `@shoelace-style/shoelace/dist/translations/de-ch.js` become the matching `@aceshooting/lyra-translations/de-CH.js` catalog. The built-in `en` import is removed. A bare `pt` or `zh` loads `pt-BR` or `zh-CN` and is reported for review. A locale Lyra does not ship is reported and left unchanged.
  - Named imports of `serialize`, `registerIconLibrary`, `unregisterIconLibrary`, `setDefaultIconFamily`, `getDefaultIconFamily`, `getDefaultIconVariant`, `allDefined`, `setDefaultAnimation`, `setAnimation`, `getAnimation`, `getAnimationNames` and `getEasingNames` from the upstream `dist/utilities/*.js` modules are rewritten to their granular Lyra subpaths. A statement that also imports an unrecognized name stays in manual review, and the report names that symbol.
  - Mapped tags in `css` tagged templates, in `::slotted()`, and in selector strings passed to `querySelector()`, `querySelectorAll()`, `closest()` or `matches()` on an element are now renamed instead of only reported.
  - On a renamed Shoelace form control, `[data-user-invalid]`, `[data-invalid]`, `[data-user-valid]`, `[data-valid]`, `[data-required]` and `[data-optional]` selectors become the matching `:state()` selector when the Lyra control documents that state. Otherwise the codemod reports `VALIDATION_STATE_REVIEW`.
  - CSS rules keyed on an author's own `.wa-*` class or `#wa-*` id are no longer renamed as if they were tags.
  - `wa-rich-text-editor` (Web Awesome Pro) is now recognized and reported with its reason: Lyra UI has no rich-text editor counterpart.
- 7f10f6e: `lyra-ui-migrate` now rewrites upstream `--wa-*` and `--sl-*` design-token references to `--lr-*` tokens through a reviewed route table instead of only reporting them. Semantic colour roles, surface, text, border, overlay and focus colours, border widths, font families and weights, and spacing steps with the same resolved value (`--wa-space-m` becomes `--lr-space-l`) are rewritten silently. Type sizes, radii, line heights, shadows, durations, easing and Shoelace `-600` palette steps rewrite to the nearest role and report `UPSTREAM_TOKEN_APPROXIMATE_REVIEW`. Tokens with no equivalent, such as `--wa-space-2xl` (2.5rem), are left as-is and reported as `UPSTREAM_TOKEN_REVIEW` with the nearest alternatives. A token the file declares itself is never rewritten.
- 6dc25b2: `lr-number-ticker` settles early: on the first frame whose formatted text equals the formatted final
  value, it shows that value, leaves `:state(counting)` and emits `lr-finish`, instead of repainting the
  same text until `duration` ends. With the default ease-out curve, `lr-finish` now fires when the number
  visibly stops. A `value` change during a count still counts on from the number shown, and reduced
  motion turning on mid-count still settles at once.
- 6dc25b2: `@aceshooting/lyra-ui` now sets its `customElements` field to a slim Custom Elements Manifest, `custom-elements.slim.json` (also the `@aceshooting/lyra-ui/custom-elements.slim.json` export), so Storybook, wc-toolkit and analyzers discover every tag without installing `@aceshooting/lyra-ide`.

  - Per tag it lists attributes (name, `fieldName`, type, default), public fields and methods, events, slots, CSS parts, CSS properties and CSS states, flattened across superclasses, with module paths at the shipped `dist/` files and each tag's `components/lr-<tag>.js` definition.
  - Descriptions, status, `since`, deprecation records and the companion packages' tags stay in the full manifest, which `@aceshooting/lyra-ide` keeps publishing with `web-types.json` and the VS Code data; `@aceshooting/lyra-ui/custom-elements.json` still does not resolve.
  - The tarball grows by the one file (about 1.5 MB unpacked); the unpacked ceiling and the file-count derivation are raised by exactly that.
- 6dc25b2: `lr-step` adds `customStates` (attribute `custom-states`): a space-separated list of author-defined
  state names, each published as a CSS custom state, so `<lr-step custom-states="error">` can be styled
  with `lr-step:state(error)::part(marker)`. Names must be CSS identifiers; the step's own states
  (`active`, `completed`, `loading`, `disabled`, `locked`, `clickable`) cannot be overridden. The names
  are a styling hook only and change neither the status text nor the stepper's behavior.
- 599ae22: Components no longer bundle the document token layer's text. Load `theme.css`, or `tokens-root.css`
  (the layer alone) when a page does not use `theme.css`, with a `<link>` in `<head>` or a bundler CSS
  import: the layer then costs components no JavaScript, and its script is never requested. A
  code-splitting build of one standalone control is about 3.5 KB gzip smaller on its initial route;
  a bundle built without code splitting still inlines the layer module.

  Without either stylesheet, components still render correctly: the first registration imports the
  layer as a separate module and adopts it as before, and each component holds its first render until
  the layer has arrived, so nothing paints without its tokens. Later documents, iframes and
  application shadow roots are filled synchronously once it has loaded. The single-script CDN build
  emits the layer as its own chunk, fetched only when the page links no Lyra stylesheet.

  On such a page the first render therefore finishes one module request after connection rather than
  in the next microtask. Code that reads a component's shadow DOM, parts or rendered attributes must
  await the component's own `updateComplete` (a test fixture's wrapper element does not wait for its
  children); a page that loads the stylesheet first renders exactly as before.
- e2ef760: `lr-tooltip` accepts `fullWidthTrigger` (`full-width-trigger`), as `lr-popover` and `lr-dropdown` do, so a block trigger such as an actionable card in a grid cell fills its column and a truncated title inside it can ellipsize.
- 91a6b10: Add opt-in utility classes `lr-wrap-reverse`, `lr-justify-evenly`, `lr-self-baseline`, `lr-text-justify`, `lr-font-light`, `lr-tabular-nums`, `lr-zebra-rows` and `lr-hover-rows`, and teach `migrate-wa` to rewrite the matching Web Awesome classes instead of only reporting them.
- f920ad2: Remap any semantic colour role declaratively. Import the new opt-in `accent-roles.css` and set `data-lr-accent-neutral`, `data-lr-accent-success`, `data-lr-accent-warning` or `data-lr-accent-danger` to a gemstone (`emerald`, `peridot`, `topaz`, `ruby`, `tourmaline`, `amethyst`, `aquamarine`, `sapphire`, `hematite`), or to `none` to restore the look's own colours. The role then gets the same contrast-qualified light and dark ramp that `data-lr-accent` gives brand. The attributes work on any element and nest. They are theme scopes, they follow the nearest mode and they give way to system colours under forced colours. Brand and focus stay with `data-lr-accent`, and nothing changes without the attributes. `theme.css` and `theme-core.css` gain only the four scope selectors.
- 72f11d6: Add an opt-in Font Awesome preset for `<lr-icon>` at
  `@aceshooting/lyra-ui/components/utility/icon/icon-library-font-awesome.js`.
  `registerFontAwesomeIconLibrary({ name?, kitCode?, basePath?, version?, defaultFamily?, defaultVariant? })`
  resolves the free tier (`classic` solid/regular and `brands`) from a pinned release, and every Pro and
  Pro+ family (`duotone`, `sharp`, `sharp-duotone`, `jelly`, `utility`, …) through a kit code or a
  self-hosted copy. It honours `setDefaultIconFamily()` and the per-icon `family`/`variant`, and
  returns an unregister callback. The resolver validates names, families and variants and fails closed
  with the localized icon alert before any request is made; downloads keep the existing byte cap,
  sanitizing and shared cache. Importing the module registers and fetches nothing, so icons stay
  offline-first until the preset is registered. `createFontAwesomeIconResolver()`,
  `fontAwesomeIconFolder()`, `fontAwesomeIconMutator` and `FONT_AWESOME_DEFAULT_VERSION` are exported
  for custom resolvers.

### Patch Changes

- 5b4d9ac: The text fields and other controls built on the shared form-associated base now document the six validity custom states they already publish (`required`, `optional`, `valid`, `invalid`, `user-valid`, `user-invalid`) in the component manifest. This covers `lr-input`, `lr-number-input`, `lr-native-time-input`, `lr-textarea`, `lr-date-input`, `lr-time-input`, `lr-phone-input`, `lr-chat-composer`, `lr-known-date`, `lr-code-editor`, `lr-color-picker`, `lr-emoji-picker` and the country, currency, unit and time-zone pickers. With the states in the manifest, `lyra-ui-migrate` rewrites Shoelace selectors such as `sl-input[data-user-invalid]` to `lr-input:state(user-invalid)` instead of reporting them for review.
- 6dc25b2: Server-rendered pages keep their localized text through hydration. A component under an ancestor
  `lang` the server could not see (the server renderer gives a component no ancestors) now
  reproduces the server's text on its hydrating render and commits the inherited locale on the next
  update, instead of leaving the server's text in place while reporting the translated value. A
  server that renders with `setLyraLocale(requestLocale)` matching the page's `lang` serves
  translated text that hydration keeps with no flash.

  `lr-checkbox` now shows its slotted label in server-rendered markup, so a page whose JavaScript
  never runs still displays it; an empty label collapses after hydration as before. `lr-radio`
  renders its label the same way where its shadow root is rendered. Parts and slots are unchanged.
- 3cbc444: Lighter first paint for every component, and for form controls in particular. The full locale
  fallback chain (regional fallbacks, likely-subtags ranking, parent catalogs) is now installed by the
  first `registerLyraLocale()`/`registerLyraLocaleDelta()` call, so an application that renders only
  the built-in English messages no longer ships it; plural selection and number formatting still use
  the inherited locale, and an app that registers its catalogs before first render resolves exactly
  as before. Form controls watch for external `<label>` association with a small lean observer and
  load the indexed association observer only once a control has an associated label or a mutation
  could give it one. A label present when a control connects is applied in that control's first
  update, as before; label changes made before the observer chunk first loads are replayed with the
  same targeting when it arrives.
- 6756f15: Focus navigation and accessibility visibility now share one closed-details traversal helper, which trims a little shared code from every overlay and form-control bundle.
- 1fa99d5: `lr-tooltip` opened before its first render (an `open` attribute, or `open` set while that render is pending) classifies its content after the first update settles, so actionable content still renders the popup as a dialog without triggering Lit's change-in-update warning.
- @aceshooting/lyra-translations@33.0.0

Older major versions: [release history archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog).
