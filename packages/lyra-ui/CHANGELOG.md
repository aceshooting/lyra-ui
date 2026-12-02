# Changelog

## 34.0.0

### Major Changes

- c14069c: Align strict TypeScript declarations with component behavior. Supported resets accept explicit `undefined`, and nullable attribute reads require narrowing after attribute removal. Custom catalog rows, swatches, marks, list items and virtual overlay positions accept explicit `undefined` in supported optional fields. Framework bindings accept the setter reset values for heatmap sizing, image crop editing, avatar limits and currency catalogs. Currency pickers reuse validated catalog snapshots when they are assigned again.
- fdb3e08: `lyraThemeBootstrapPlugin()` now type-checks as a Vite `Plugin` under `exactOptionalPropertyTypes`. The `LyraThemeBootstrapPlugin` declaration widens its development-server request `url` and its `configResolved` `base` and `build` members to accept a property that is present but `undefined`, as Node's `IncomingMessage` and Vite's resolved config declare them.

  Applications that call `lyraThemeBootstrapPlugin()` inside `defineConfig` can keep their existing configuration. Implementations and local declarations of `LyraThemeBootstrapPlugin` must accept `undefined` for those members.

  In the Chromium quick benchmark, the 10,000-document filter took 112.6 ms median on the candidate and 96.3 ms on 33.11.0. An independent comparison with the same package and fixture bytes measured 128.7 ms and 129.2 ms respectively. Both runs retained all 10,000 documents and rendered 100 of the 1,000 matches. The closed combobox's update time at the 95th percentile increased by 1.3 ms for 1,000 options in the first run and by 0.1 ms in the repeat.

### Minor Changes

- 5cbb5df: Add `overlay-meta` to `lr-app-rail-item` so compact navigation can show a count or status indicator in the icon tile. The same meta content describes the native navigation control in both presentations.
- bd8fd00: Add per-edge logical padding properties to `lr-code-editor`. The textarea and caret measurement use the same padding, line numbers follow the block edges, and the existing scalar token remains the fallback.
- Expose command palette search text through `query` and `lr-query-change`. Use `manual-filter` to display externally ranked commands in the supplied order.

  Query events and manual filtering bring the layout bundle to 433,293 gzip bytes. Its ceiling rounds up to 433,344 bytes.
- 6b87240: Add a `proportionFormatter` to context meter legends for custom formatting of the painted segment share.
- 1586320: Add `granularity` to `lr-date-picker` for period filters. `week` selects the whole week of the effective first day of the week, previews the hovered row, and lets a week number pick its row; the value is the week's first and last day (`YYYY-MM-DD/YYYY-MM-DD`). `month` opens on the months view and commits `YYYY-MM`; `year` opens on the years view and commits `YYYY`, both without drilling down to days. Every pick goes through the cancelable `lr-change-request`. The default `day` granularity is unchanged.

  Add `caption-layout` to `lr-date-picker`: `dropdown` replaces the days-view title with month and year selects, and `dropdown-months` or `dropdown-years` shows just one of them. The selects move the visible month without changing the value, list years from `min` to `max` (up to 100 years either side when unbounded), disable months and years with no selectable day, and use the locale's month names and numerals. The default `label` title now shows a caret and is described to assistive technology as choosing the month and year (new `datePickerTitleDescription` string, translated in every bundled locale).

  The date-input field also accepts week, month and year granularity. Typed values and calendar picks use the same period representation. Choosing a calendar caption now emits `lr-view-change` with the displayed date, and an explicitly bounded year dropdown covers the entire requested range.

  The shared period field and calendar controls bring the date-input route to 43,876 marginal gzip bytes and the forms bundle to 315,608 gzip bytes. Their ceilings round up to 43,904 and 315,648 bytes. Together with the time-strip and playback updates, the packed core measures 6,166,596 raw bytes across 12 files. Its ceiling rounds up to 6,166,656 bytes.
- Add experimental `<lr-element-picker>`, which lets a user pick an element on the page the way browser developer tools do. While `active`, a non-interactive outline and a label tooltip follow the deepest element under the pointer, through open shadow roots and slots. A click, a tap or Enter dispatches `lr-element-pick` with `{ element, rect, label }`; Escape dispatches `lr-element-pick-cancel`. Arrow keys move to the parent, first child and siblings in the composed tree. `exclude` takes a selector whose matches are transparent to picking, and labels never include form-control values.

  Add `deepElementFromPoint(x, y, { exclude, root })` and `composedParentElement(element)` at `@aceshooting/lyra-ui/utilities/element-from-point.js`. Unlike `document.elementFromPoint()`, the hit test descends through open shadow roots and reports slotted content where it renders.
- Add opt-in markup to `lr-image-editor`. Set `tools` (`pen rect arrow redact`, typed as the exported `LyraImageEditorTool`) to show a labelled toolbar of tool toggles plus Undo and Redo, with roving arrow-key focus that skips unavailable buttons and follows right-to-left layouts. Draw with a pointer, or on the focused canvas with Enter, the arrow keys and Escape; `pointercancel` discards an unfinished stroke. `annotations` holds the markup as frozen plain JSON in source-image pixels, so shapes follow rotation, flips, straightening and crop. `lr-annotation-change` reports drawing, `undo()`, `redo()` and `reset()`. `exportBlob()` and the Export image button flatten the markup into the pixels, and redactions are always painted fully opaque, so the hidden pixels are replaced in the file. Markup colours come from `--lr-image-editor-markup-color` and `--lr-image-editor-redact-color`. Forced-colours previews use the system highlight colour. New tool, description, history and keyboard-help strings are translated in every bundled locale. Editors without `tools` or `annotations` are unchanged.

  Replacing or clearing the image source discards its markup history, even after a reset or undo left the canvas empty. Annotations assigned with the new source provide its starting state.
- 43c9018: Allow dialog, drawer, popover and tooltip focus-return targets to be resolved at close time so focus can return to an element replaced while the overlay was open.
- Add `<lr-period-picker>`, a dashboard period navigator: previous and next buttons around a trigger naming the current period (`‹ November 2026 ›`). The trigger opens a dialog listing All time, Yearly, Monthly, Weekly, Daily and Custom range beside a matching date picker. `value` is a compact period string (`month:2026-11`, `week:2026-11-23`, `custom:2026-01-05/2026-03-01`, `all`) and `period` the resolved `{ granularity, start, end }`. Steps move by the period's own length within `min`/`max`, `to-date` clamps the current period to today, `formatLabel` replaces the label, and every step or pick dispatches a cancelable `lr-change-request` before `lr-change`. `parsePeriodValue()`, `formatPeriodValue()` and `shiftPeriod()` are exported for persistence and server code.

  Custom ranges can also be typed into the two date fields. The calendar and fields share a draft, and Apply commits a complete range within the configured bounds.

  Switching from Yearly to Monthly opens the month grid. Recreating the embedded calendar on a granularity change brings the CDN and manual autoloaders to 1,942,409 and 1,942,278 gzip bytes. Their ceilings round up to 1,942,464 and 1,942,336 bytes.
- `lr-reorder-list`: a `controlled` list can now render one window of a longer sequence and still move
  its edge rows into the neighbouring window. `has-previous` and `has-next` keep the edge row's move
  control and Ctrl/Cmd+Arrow enabled toward rows the list does not render; such a move emits
  `lr-reorder-request` with the moved row's `value` and `crossWindow` (`'previous'` or `'next'`), and
  once the host shows the window that now holds the row, the list returns focus to it and announces
  its position. `window-start` offsets the emitted indexes and the announced position to the whole
  sequence, and `total-count` supplies the announced total; without it a windowed list announces the
  position alone through the new `reorderItemMovedPosition` string. Lists that set none of these
  behave exactly as before.
- `<lr-sequence-playback>` gains an opt-in time mode. A positive `duration-ms` makes the slider scrub a continuous `current-time-ms` position that playback advances in real time, with a localized elapsed/total readout (the new `time` part, `m:ss` or `h:mm:ss`) that is also the slider's value text. Arrow keys seek by `seek-step-ms`, Page Up/Down by a larger step and Home/End to the ends. `playback-rate` scales playback in both modes, and `with-rate` adds a rate choice (the new `rate` part) from `rates` (default `[0.5, 1, 1.5, 2]`). New `lr-sequence-seek` (`{ timeMs }`) and `lr-sequence-rate` (`{ rate }`) events and a `seek()` method complete the surface. `bindSequencePlayback()` now tracks the clock position continuously, forwards seeks and rate choices to the clock, and reports the clock's rate. Without `duration-ms` the control behaves exactly as before.

  A clock with a nonzero duration can play and seek in time mode even when its item index is empty.
- 8e2d830: Add `navigationRuns` to `lr-subagent-panel` for nested run navigation with native links, structural rows, and current-page indication. Each row can include status, task, model, progress, and a short detail.

  The additional renderer increases the compressed agent-tools bundle and the registration bundles that include it. Their five size limits move to the next 64-byte boundary above the measured size.

  The installed core fixture grows by 2,497 raw bytes, with all of the increase in its entry chunk. The UI package estimate is 27,008,397 unpacked bytes across 3,304 files. The installed-core and unpacked-package limits round up to the next 64-byte boundary.
- 2f9195b: Add opt-in native dragging for managed thread-list rows. Drop handlers can read the thread ID from the native data transfer, and applications can observe the drag lifecycle without taking over row selection or actions.
- Add packed lanes for overlapping `lr-time-strip` segments, centered interval annotations, and visible labels above or below the track for axis marks. Segments and kinds can set an edge color and add a labeled hatch over their fill. The hatch appears in the legend and remains visible in forced colors.

  The additional time-strip rendering, keyboard navigation and optional empty axis bring the data bundle to 519,198 gzip bytes. The time-strip, clock playback and date field updates reach the registration bundles. Their exceeded gzip ceilings round up to 64-byte boundaries. These rendering changes and external command palette search bring the installed core bundle to 6,100,272 raw bytes across 12 files, an increase of 4,404 bytes.

  In the first Chromium quick comparison with 33.11.0, filtering 10,000 documents took 21.0 ms at p95 for two animation-frame callbacks after settling, up from 16.7 ms. This was the only slowdown above the benchmark threshold across 150 comparisons. The same workload's total p95 fell from 113.2 to 104.2 ms, and both versions rendered 100 rows. The final comparison flagged different frame waits. Median paint for a 5,000-item queue rose from 24.7 to 29.1 ms, and median paint for a 10,000-row table filter rose from 13.4 to 21.2 ms (p95, 19.8 to 23.1 ms). The table filter’s no-op median rose from 17.1 to 22.3 ms for paint and from 17.4 to 22.5 ms overall. All workload counts matched in both runs.

  Set `with-empty-axis` to show the clock ticks and track for a valid domain with zero intervals.

  In a later Chromium run against 33.11.0, end-to-end p95 for filtering 10,000 documents rose from 82.5 to 113.3 ms, while the median moved from 80.2 to 80.3 ms. For 10,000 table rows, p95 rose from 31.1 to 46.7 ms and the median held at 31.0 ms. Chart label-only no-op p95 rose from 23.1 to 34.0 ms, and the 1,000-option select metadata update's p95 rose from 5.8 to 8.6 ms. These p95s are the maxima of seven samples. Functional counters matched in every workload.

  A subsequent Chromium comparison found two p95 increases of 1.6 ms. Updating a 10,000-row table sort took 9.1 ms compared with 7.5 ms, and updating metadata for a 1,000-option select took 8.2 ms compared with 6.6 ms. Neither median crossed the timing threshold, and the functional counters matched across all 15 workloads.

  In the final Chromium comparison with 33.11.0, filtering 10,000 documents increased update p95 from 107.6 to 126.4 ms, total p95 from 115.4 to 144.1 ms, and median paint from 8.7 to 11.2 ms. Median total time moved from 112.7 to 113.2 ms. Sorting 10,000 table rows increased median update time from 7.1 to 8.3 ms. For a 1,000-point chart, a no-op update spent longer waiting for paint at the median (17.1 to 31.9 ms), accounting for most of the total increase (17.8 to 32.8 ms). The chart made zero additional table formatter calls. Functional counters matched across all 15 workloads.

### Patch Changes

- When the browser reports several visibility changes together, graphs use the latest state to resume 2D canvas draws and mount a newly visible 3D WebGL surface.
- ece86cd: Keep prepared spatial chart series, treemap categories, and time-strip kinds distinguishable under forced colors. Their legend swatches match the plot textures.
- dccef6f: Preserve the server-rendered chart configuration slot when the canvas renderer loads after hydration.
- ece86cd: Keep Chart.js animation disabled when `without-animation` or reduced motion applies, including when a chart supplies raw animation options.
- 3beb2b7: Add `--lr-chat-composer-chips-gap` to set the spacing between attachment chips independently of the composer sections. The tray and toolbar retain their existing spacing by default. `--lr-chat-composer-gap` spaces the visible sections stacked inside the composer.
- 1675eb5: Correct the app rail and tool result dialog examples so their granular imports register the displayed elements and the dialog renders Preview and JSON tabs. Document the app rail group's stable localized toggle name, the tool chip's invocation identifier, the supported timeline icon slots, and the independent Markdown streaming and code-copy options.
- e73b7a5: Keep focus with reordered relationship rows and move disabled sequence-strip focus to a reachable cell. Reveal OTP segments after native edits and align element-picker labels within the viewport.
- e56959e: Respect changes made by form event listeners during token entry, date selection, and time picker transitions. Keep period picker navigation within the offered granularities. Preserve keyboard and pointer behavior when a popover loses focus, a picked element is removed, or a graph renderer is replaced.

  Restore trace and span activation after reconnect, handle heatmap reveals requested before the first render, and preserve the canvas viewport when minimap coordinates are unavailable. Skip unreadable annotation arrays while retaining valid image markup. Paint single-click pen marks in previews and exports, and release failed PDF page elements when they scroll out of the virtual list.

  Preserve focus when carousel resizing removes a navigation button or an application moves focus during prompt reordering. Restore focus when a prompt queue inside a shadow root is disabled. Ignore negative split-panel snap distances. Render spatial bubble radii in canvas and PNG output, keep cross-page PDF selections readable, announce the current flow node name after a keyboard connection, and emit the final seek once when a step listener seeks again.

  Load interleaved glTF and GLB data when the final row omits unused padding.

  The interaction and rendering fixes add 300 gzip bytes to complete browser registration and 296 to server registration. Initial marginal transfers measure 19,555 gzip bytes for popover focus restoration and 27,977 for the time picker. The affected bundle ceilings use the next 64-byte boundary.

  The unpacked package estimate is 27,010,164 bytes against a 27,010,176-byte ceiling. The installed core bundle grew by 1,018 raw bytes to 6,192,144 bytes across 13 JavaScript files. Its raw-size ceiling is 6,192,192 bytes.
- fdf92a9: Keep pending ticker and tree completion events scoped to the connection that started them. Start number tickers when visibility observation is unavailable and clarify that restarting uses the configured delay. Schedule counters at their next displayed-unit boundary and stop step animations when the application requests reduced motion.
- b99a014: Respect shortcuts canceled by the application and share one global shortcut listener across rails and command palettes in the same window. Keep internal pagination and scroll events inside the neighbor list and remove empty headings from the app rail outline.
- 9461214: Keep localized action names aligned with the visible button text in change review, background runs, connector manager and source cards. Drop pending chat viewport announcements when their announcement session ends, skip Markdown autodetection in forced streaming-text modes, and reuse the research step projection across presentation changes.
- a0dcf8d: Keep unused render branches out of initial browser loads. Tool calls register argument and result views only for expanded sections that use them. Tool results register only the fallback or loading child they render. Evaluation examples load their own Markdown, code, grounding and tool-trace views, and a failed download only affects examples that need it. Entity dossiers mount evidence panels when first selected and retain their state across tab switches. Swatch pickers load the automatic gemstone glyph and animation only when an item uses them. Server rendering retains synchronous registrations through the same public component imports.

  Import standalone tool renderers where you use them. In the browser, `lr-tool-call-block.js` defers `lr-json-viewer.js` and `lr-tool-result-view.js`, and `lr-tool-result-view.js` defers `lr-copy-button.js`, `lr-json-viewer.js`, and `lr-skeleton.js`.
- e30e030: Keep flow canvas node wrappers observed when selection or decoration changes. Retained nodes reuse their measured dimensions while removed nodes still release their observers.
- 95067bb: Apply rubric answers against the schema supplied in the same update and parse token input strings with the accompanying delimiter, regardless of binding order.
- a303d65: Account for app rail metadata, context meter formatting, heatmap labels, table and editor styles, and modal keyboard navigation in browser bundle and package size limits.
- 5ae7f63: Keep fractional rating symbols aligned with their outlines at every precision and available width.
- c73af78: Disabled segmented controls now leave the tab order. Opening a time picker inside a scaled container keeps the selected options visible. Vertical sliders fit long mark labels within the label column. Conversation drafts, editable table text, and command or catalog queries follow the direction of their text.
- 62e9327: Load the GeoJSON viewer’s nested map only after a document is accepted and MapLibre is available. The JSON fallback no longer loads the map implementation. Import the map registration explicitly when using a separate `<lr-map>` alongside the viewer.
- fe0a70e: Omit the caption gap for heatmap legend swatches with an explicitly empty label. The swatch keeps its formatted value as an accessible name.
- ece86cd: Load the histogram's SVG renderer only when selected in the browser, while keeping server-rendered SVG available. Builtin histograms honor synchronized categories, reference annotations, axis and grid visibility, tooltip suppression, and the legacy value formatter. Import `lr-lite-chart.js` directly when using a standalone lite chart or preloading its renderer.
- a3ce3fd: Review package and browser bundle limits for chart hydration, attachment chip spacing, draggable conversation threads and focus restoration when an overlay closes.
- d03c22c: Center icons in every icon-bearing button. Icon-only controls across the library (clear, remove, close, expand, stepper, navigation, playback and toolbar buttons) now share one centring rule, so their glyph sits exactly on the button's centre whatever the inherited line height. The built-in glyphs that were drawn off-centre in their viewBox (download, moon, play, folder, pin, trash, pencil, retry, thumbs, locks, and the `check`, `calendar`, `trash`, `moon` and `monitor` glyphs of `lr-icon`) are redrawn centred, `lr-tree-item`'s checkbox shows SVG tick and dash glyphs instead of text characters, and the `lr-pan-zoom` zoom steps and the `lr-image-viewer` rotate and annotate buttons draw SVG glyphs instead of the `−`, `+`, `↻` and `□` characters. Labelled actions keep their line box, so the `lr-pan-zoom` reset label never overlaps itself when it wraps.

  The shared centring styles and SVG glyphs, together with the fullscreen widget sizing styles, change the measured production bundles. The exceeded Lyra UI gzip ceilings advance to 64-byte boundaries.
- a043e8b: `lr-map` now moves stable-id features incrementally. When every previous and next feature of a `dataLayers` or `choropleth` collection has a unique `id`, a replaced geometry object (a moved point, a reshaped polygon or a new geometry type) reaches MapLibre as that feature's `newGeometry` in `updateData()`, alongside any property changes, additions and removals, instead of a whole-source `setData()`. Missing or duplicate ids, a changed `bbox`, a geometry that becomes null, or a geometry mutated in place still replace the source exactly as before. The exported `MapLibreGeoJsonDiff` type and the `buildGeoJsonPropertyDiff()` signature are unchanged; a returned `update` entry may additionally carry `newGeometry` at runtime.
- aa99437: Keep passive tooltip scroll regions out of the Tab order inside dialogs and drawers.
- Audit `lr-period-picker` as static-safe for server rendering, and drop an unused internal period helper from the shipped files.
- c5bb38c: Keep the lite chart's server-rendered SVG marks and axis labels in place while the browser waits for the chart's first usable size measurement.
- e495e20: Preserve focus moved by application listeners during keyboard navigation, popup placement, and removal of focused controls. Highlight navigation follows the requested item through a reorder, removing the last focused combobox tag returns to the editor, and a context menu closes when its anchor is removed even without ResizeObserver.
- bc50a56: The Portuguese (Portugal) catalog labels `lr-map`'s next scene page control "Página seguinte da cena" instead of the Brazilian "Próxima página da cena".
- fbb0007: Keep large ratings inside narrow allocations and preserve pointer access to every symbol when the scale wraps.
- b13df28: Account for the browser and server registration entries, shared renderer modules, and deferred gemstone finishes in the measured package and installed core bundle limits. The UI archive contains 3,304 files.
- 8b8f4fb: Update bundle limits for chart annotations, forced-colors rendering, form and focus behavior, and the separate browser and server registration paths. Generated views retain their existing optional dependency inventory.
- 721b488: Share reactive property setup and mapped grammar loading across Markdown and code block variants. Preserve the full renderer’s bundled language fallback and the core renderer’s fine-grained grammar loading.
- d3f45a2: Share dialog ARIA ownership across the tool approval, result, and selection dialogs, Git status labels and glyphs across the file tree and commit card, and retrieval-chunk adaptation across results and trace.
- 1e2e8d3: Keep span-waterfall axis labels fitted when their intrinsic widths change, and reuse each window's bar geometry for rendering and keyboard navigation.
- e4f8677: Revalidate stepper destinations after change requests and report the transition between rendered steps. Keep week input values and form submissions aligned with the calendar after inherited locale changes.
- 1c4da14: Reuse sankey, chord, and choropleth mark and table projections during pointer, keyboard, and table disclosure interactions.
- 800c4d7: Add table tokens for expanded detail cell backgrounds, pagination padding, and the hover fills and top borders of the Load more and Reveal columns buttons. Existing table styles remain the defaults.
- 6327f06: Document that `lr-table`'s `unknown-total` pager renders previous/next around a page-number field, matching `lr-pagination`'s indeterminate mode.
- Restore saved v1 style records that carry `version: 1`. The no-flash bootstrap, `getLyraStyle()` and `parseLyraStyleRecord()` previously ignored such a record and fell back to System mode and the Emerald accent; they now read its mode, accent, surface and tokens exactly as they read a v1 record without a version, with the same validation. Records with any other unknown version still restore the defaults.
- 583fa8e: Reuse time-strip interval geometry and formatted positions while inspecting segments. Pointer movement leaves the data table and static plot layers alone, and changes to the data, formatter, and locale still refresh them.
- ee11c13: Project bounded time-wheel options once per grid and selection. Keep keyboard scrolling inside the active column.
- d9ed037: Keep model loading, page thumbnails, and document jumps attached to the current source. Name lightbox thumbnail triggers and document how to preserve their links without client JavaScript. Accept a null model camera reset in TypeScript and let the viewer own its initial fit. Skip loading the video thumbnail parser after the thumbnail source is retired.
- b99722b: Contain long tooltip text while its arrow is visible, scale wide video thumbnails to the player, and keep both category bar endpoints readable in narrow layouts. Resizable dashboard cells reserve space for the grip so it cannot cover corner controls.
- 583fa8e: Remove empty legend space from time strips, empty header and title space from widgets, and empty heading and body rows from tour steps.
- 38a58ab: Keep checkpoint confirmation copy, compact model settings, and retrieval evidence disclosure labels inside narrow panels. Preserve a voice preview's playing color and border while hovered or pressed.
- d0b9a11: Keep customized hover colors as the basis for pressed feedback on the accent select trigger, signature clearing, retrieval actions and viewer actions. Explicit pressed color overrides still take precedence.
- b5e9f4b: Preserve the system selection outline in plain evidence and comparison rows under forced colors, and restore hover and press feedback to plain comparison rows.
- 849a701: `lr-widget` keeps a header without slotted actions or view toggles on one row: a long `label` truncates with an ellipsis, shows its full text as a tooltip, and the collapse and fullscreen buttons stay at the inline end without shrinking. Headers with slotted actions or view toggles still wrap as before. The collapse and fullscreen glyphs are now exactly centred in their buttons.

  A fullscreen `lr-widget` now gives the visual in its body the full height as well as the width: `lr-chart`, `lr-lite-chart` and the chart family, `lr-table` (whose rows scroll inside it), `lr-heatmap`, `lr-treemap`, `lr-sankey`, `lr-funnel` and `lr-gauge` grow to fill the panel, and return to their previous size when it is restored.
- @aceshooting/lyra-translations@34.0.0

Older major versions: [release history archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog).
