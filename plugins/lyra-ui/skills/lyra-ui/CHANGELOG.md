# Changelog

## 38.3.0

### Minor Changes

- 35ab860: `lr-agent-workspace` loads its message, composer, empty-state and Markdown parts when it first renders. Importing the workspace therefore no longer registers `lr-chat-message`, `lr-chat-composer`, `lr-message-parts`, `lr-empty`, `lr-markdown` or `lr-markdown-core` at once: a page that also uses one of these tags in its own markup imports that tag's entry.
- f50a3bb: `lr-document-viewer`: the new `suppress-download` attribute leaves out the viewer's download action, for pages where readers may view a document but not export it.
- f8866c7: Add the zero-Three.js raw WebGL2 `@aceshooting/lyra-3d/graph-gl2` graph engine and use it as the default `<lr-graph engine="webgl">` backend when custom node renderers and glow are not requested.
- 35ab860: Large data sets draw and update with less work, and several components load less code up front:

  - `lr-chart` and `lr-lite-chart` update prepared series in place instead of rebuilding them, and dense line series draw through a canvas path.
  - `lr-graph` loads its 2D canvas, SVG and 3D code only for the view in use. `focusNode()` and `fit()` called before that code has loaded still apply once it has. `edges` keeps up to 20,000 entries (was 10,000).
  - `lr-tree`, `lr-file-tree`, `lr-json-viewer`, `lr-data-grid`, `lr-trace-tree`, `lr-span-waterfall` and `lr-task-list` read each source record fewer times.
  - While a chart's data table is hidden, a chart with thousands of values gives assistive technology an evenly spread sample of 64 rows. Set `with-data-table` for the full table.
  - `lr-tab-group` no longer keeps a stale scroll fade after folding tabs into its overflow menu.
- f50a3bb: `attachMentionTrigger()` accepts a list of trigger options, so one `lr-mention-popover` can serve `/`, `@` and `{{` together. Each trigger has its own candidates, terminators and closing text, and the one nearest before the caret opens the list. The new `wordStart` option opens it only where the trigger starts a word, so links, paths and addresses stay plain text. `items` also accepts a function, called each time the trigger opens the list, for candidates that load on first use.
- 35ab860: Viewers open more formats, also through `lr-document-viewer`:

  - `lr-dataset-viewer`: Apache Parquet (uncompressed, Snappy and gzip pages), without a peer dependency.
  - `lr-email-viewer`: Outlook `.msg`, without a peer dependency.
  - `lr-image-viewer`: `.tiff` and `.tif`, with buttons to change page.
  - `lr-spreadsheet-viewer`: `.xlsm`, `.xlsb` and `.ods`.

  `lr-archive-viewer` and `lr-pptx-viewer` accept `max-bytes`, from 1 to 250 MiB (default 25 MiB), and `lr-pptx-viewer` decodes embedded media as slides are shown.
- 35ab860: Three new components:

  - `lr-barcode` draws Code 128, EAN-13, EAN-8, UPC-A, Code 39, ITF-14 and Codabar symbols as SVG, on the server too. A value the symbology cannot encode shows an error state instead of an unscannable code.
  - `lr-sheet` is a sheet that slides from any edge and snaps to detents by drag, keyboard or `snapTo()`, modal or not.
  - `lr-masonry` lays out items of different heights in balanced or sequential columns.
- b608514: `<lr-table recycle-rows>` lets rows entering the page reuse the elements of rows leaving it, so sorting, filtering and paging large tables create far fewer elements. It is off by default; turn it on when custom cell templates bind all of their state.

### Patch Changes

- adf5318: Long and live charts use less processor time:

  - `lr-lite-chart` no longer copies every retained point and label when `appendData()` adds one to a chart that is `zoomable` or shows an overview strip.
  - `lr-lite-chart` lays its plot out once per update instead of twice when the first or last category label changes.
- 45689f5: Smoother interaction with much content on the page:

  - Panning or zooming `lr-flow-canvas` and dragging the divider of `lr-split-panel` no longer restyle everything inside them on every frame.
  - Charts with calendar axes, calendars, date pickers and pivot tables that use a `time-zone` remember its offsets instead of asking the browser for each date again.
- d06fbd5: `<lr-data-grid>` `selectedRows`, `copySelectedRows()` and `getColumnFacets()` now return the current rows after an `updateCells()` call that patched cells in place, instead of the rows from before the patch.
- 45689f5: CSV and Excel exports write a `Date` as ISO 8601 text (`2026-12-22T09:30:00.000Z`) and an invalid one as an empty cell. `lr-export-button`, `lr-data-view` and the CSV helpers used the browser's long local text, which spreadsheets do not read as a date.
- 1c75045: Large collections respond faster:

  - `lr-data-grid` prepares only the rows on screen when an editable or custom-formatted grid is sorted, filtered or edited, and sorts by several plain columns in one fast pass per column.
  - `lr-document-library` reuses the row elements of the page it replaces when a search, tag filter or sort brings in other documents.
- 45689f5: `lr-gauge`: in the radial and ring shapes, a `label` of several words that is too long for one line ("Budget used", "On-time delivery") takes two lines instead of being cut, and the value moves up to make room. Each line is its own element with the `label` part. A label that still does not fit is shortened as before, with the full text in the tooltip.
- 82c0f3a: `updateComplete` on `lr-graph` with a `graphSource` now also waits for the list pager when the view that contains it loads on demand.
- 677fcf0: Large views do less work on each update:

  - Panning `lr-map` with hundreds of markers no longer recalculates the style of every marker element at full cost. In a test with 500 markers this took about a tenth of the earlier CPU time.
  - Elements inside a component are sized with `border-box` directly instead of inheriting it from their parent. An element that inherited `content-box` from a parent restyled through `::part()` now keeps `border-box`.
  - Assigning a list that already holds the component's own entries, such as `feed.entries = [...feed.entries, next]`, copies only the new entries.
  - A message added to a long conversation no longer searches the whole page for an open modal dialog.
- 56b850a: - `lr-span-waterfall` and `lr-trace-tree` with over 1,000 rows no longer jump to the end in Chromium browsers when a scroll moves far through the list.
  - `updateComplete` on `lr-data-grid` now also waits for the controls of the columns menu when the menu loads on demand.
- 82c0f3a: Calling `playTrack()` on `lr-map` from the last progress event of a track now plays it again from the start. Before, the track jumped to its first point and stayed there.
- 45689f5: `lr-openapi-viewer`: generated request samples keep path parameters as `{id}` instead of `%7Bid%7D`. The curl sample then carries `--globoff`, so curl does not expand the braces.
- 2c48181: Labels of adjacent `lr-radio-button` elements stay on one line. Joining the buttons made the second and later ones one border width too narrow, so a short label could wrap and make its button taller.
- 35ab860: `lr-spreadsheet-viewer` opens legacy `.xls` workbooks that carry an embedded theme package, and `.xlsb`/`.xlsx` workbooks with a Power Pivot data model or printer settings; both were refused as malformed archives. `lr-archive-viewer` lists ZIP files whose entry names use code page 437 instead of UTF-8. `lr-document-preview` lays out a text file above 256 KiB in blocks, so a file of several megabytes no longer freezes the page.
- 1dd84d2: The `[lr-runtime-duplicate]` and `[lr-runtime-diagnostic-unavailable]` console warnings now appear only in development builds, like every other Lyra diagnostic. Production bundles no longer carry their code or text. Check for duplicate copies of the package with a development build.
- b0c0811: An SVG `<slot>` element inside a component's light DOM no longer throws a `TypeError` when the component watches that content for its accessible name.
- 35ab860: - `lr-span-waterfall` and `lr-task-list` compute the initial virtualized window accurately before the first scroll event, and `lr-transcript-feed` avoids a redundant follow-up render when updating entries.
  - `lr-table` moves focus to its empty-state heading instead of dropping to `document.body` when `rows` empties while `[part='more-button']` owns focus.
  - `lr-lite-chart` trims oversized per-point `colors` arrays in lockstep with capped typed series under `retain: 'oldest'`, keeps uniformly styled inline `slot="center"` phrasing on a single line during SVG/PNG export, and aligns Canvas 2D scatter keyboard crosshairs to each point's actual `x` value.
  - `lr-dataset-viewer` parses Parquet `LogicalType.UUID` from Thrift field `14` (leaving 16-byte `JSON` values intact) and rejects negative `uncompressed_page_size` headers before accumulating the uncompressed-bytes limit.
  - `lr-image-viewer` schedules TIFF loading after `updated()` so an unfetchable relative `.tif` URL never triggers a synchronous reactive state write during update.
  - `lr-rich-text-editor` preserves the caret inside the active table cell after table insertion, row/column edits, and header toggles, and keeps selection inside the list after task/bullet/ordered list conversions.
  - `lr-map` marks feature-state routing unavailable when route configuration fails so the localized feature-state error notice is preserved until a valid configuration restores it.
  - `lr-kanban` defers ResizeObserver-driven windowed cell updates to the next animation frame so resizing windowed columns never triggers a synchronous `ResizeObserver` loop error.

## 38.2.0

### Minor Changes

- ae950e9: Picking a gemstone accent now recolours charts as well. With `data-lr-accent` set to a gemstone other than the default Emerald (and `accents.css` loaded), series 1 is the accent's loud brand fill and the other seven are generated per accent and per mode: each is at least 3:1 against every built-in surface and stays separable under protanopia, deuteranopia and tritanopia. Apps that have not picked a gemstone keep their chart colours, because Emerald, `none` and custom accent colours leave the default series alone. An explicit `data-lr-chart-palette`, or chart inputs written through `setLyraStyle()` / `applyLyraStyleScope()`, wins over the accent on the same element and in every accent region inside it; forced colours keep their system colours. `lr-chart` and `lr-lite-chart` repaint on an accent change.
- 11614f9: `downloadBlob()` (`utilities/download.js`) also accepts a `Blob`/`File` or a typed array, exported as the `DownloadContent` type; with a Blob, `mime` may be omitted to keep the Blob's own type. Applications with their own Blob download helper can switch to it.
- fa07ad6: `lr-dock-panel` adds `--lr-dock-panel-bg`, `--lr-dock-panel-border` and `--lr-dock-panel-content-overflow`, and `lr-responsive-panel` adds `--lr-responsive-panel-docked-block-size` and `--lr-responsive-panel-body-overflow`. Defaults keep today's rendering. Set the overflow to `hidden` (and the docked block size to `100%` on the responsive panel) so a slotted child with `block-size: 100%` owns scrolling without `::part()` overrides.
- fa07ad6: `lr-time-strip` adds `withoutLegend` (`without-legend`, reflected, default `false`), matching `lr-heatmap`: the kind legend is not built or rendered, while segment colors, names, the summary and the data table stay.

### Patch Changes

- fa07ad6: `theme.css` and `theme-core.css` now declare the chart colour roles `--lr-color-chart-*` at the theme scopes, with their dark and forced-colours values, generated from the canonical tokens, so application CSS can read them from any element as `llms/tokens.md` describes. Chart hosts still resolve their own copy, and the adopted token layer is unchanged. The graph and terminal palettes remain component-scoped; `llms/tokens.md` now says so.
- fa07ad6: `lyra-ui check-tokens` accepts every `--lr-theme-*` hook a shipped component reads, including `--lr-theme-icon-stroke-width`, `--lr-theme-progress-ring-track-width` and `--lr-theme-swatch-picker-fill-size`. The design-token public property list now derives these hooks from the source, and `llms/tokens.md` lists them under *Component theme inputs*.
- e4a8ec3: Typing survives a host that writes every reported value back, as controlled bindings do. While focus is inside `lr-number-input` (localized or `decimal-separator="any"`), `lr-duration-input`, `lr-time-input`, `lr-phone-input`, `lr-date-input`, `lr-date-time-input` or `lr-known-date`, writing the value the field already holds now keeps the unfinished text instead of clearing it. A different value, a write after blur and a form reset still replace it. `lr-color-picker` no longer ends a drag or a held key on such a write, and an `input` listener on `lr-prompt-input` reads the typed text instead of the text before it.
- a711389: Fixes for numeric sorting, streamed messages, canvas graph picking and chart gestures.

  - `<lr-data-grid>` sorts numbers and bigints by value in a column with no `sortFn`, and with `sortFn: 'alphanumeric'` or `'alphanumericCaseSensitive'`. Decimals, negative numbers and exponents used to be ordered by their digits, so 1.5 came before 1.25 and -5 before -10.
  - `<lr-message-parts>` and `<lr-agent-workspace>` leave a finished part or message alone while another one streams. Its renderers no longer run and its events no longer fire for every token, and its state, such as a search in a tool result, stays.
  - `<lr-graph renderer="canvas">` reports a hit only when the pointer is inside the item. The edge of a node, link or community could select an unrelated item elsewhere in the graph.
  - `<lr-lite-chart>` keeps a zoom, pan or range gesture, a pending range selection and a pending `revealSourcePoint()` when an ancestor's class or style changes, and no longer renders again unless the change alters a font it measures or forced colors. The point list of a prepared series follows new `strings` or a new `locale` at once.
- e4a8ec3: `lr-data-grid` commits nothing when an inline editor closes on untouched text. A number under the default text editor stays a number, a date keeps its time of day, and a value refreshed while the editor was open is no longer overwritten.
- e4a8ec3: `lr-date-time-input` with `time-zone` counts `step` on that zone's wall clock. Whole hours are valid in half-hour zones such as Asia/Kolkata, and a daily step keeps its clock time across daylight-saving changes.
- fa07ad6: The `lr-dialog` reference explains that the mapped `--width` alias is read before `--lr-dialog-width`, so a global `lr-dialog { --width: … }` beats a per-dialog `--lr-dialog-width`.
- e4a8ec3: `lr-gantt` keeps acting on the focused task when new data inserts, removes or reorders rows, instead of on the row that took its place. A picked-up or dragged bar follows refreshed dates: a change made so far carries over, and dropping the bar untouched requests nothing.
- 11614f9: `npx lyra-ui init-agents` writes its AGENTS.md/CLAUDE.md block with a blank line inside each marker, so Markdown formatters (Prettier, oxfmt) leave it unchanged and a refresh no longer breaks a project's format check.
- fa07ad6: `lr-lite-chart` releases the category-axis band below the plot when nothing paints in it: when `axes` hides the x axis (`'y'` or `'none'`), or when `axisLabelText` returns `null` (or empty text) for every rendered tick and there is no `xLabel`. Bars then reach the bottom edge, so `axes="none"` with `without-value-axis` gives a compact bar strip. Accessible names, the data table and category activation keep the effective labels.
- e4a8ec3: `lr-rich-text-editor` keeps the caret, the selection, undo history and the pending `change` event when a host writes the current value back, as controlled bindings do on every `input`. A write that changes the content still clears undo history.
- e4a8ec3: `lr-scheduler` drags stay under the pointer while the time grid or the page scrolls, so the requested time is the one shown under it.
- 44668d0: With Shiki 4.7, a language that `languages` loads on demand under a name of your own (`{ 'my-json': () => import('shiki/langs/json.mjs') }`) is highlighted again instead of staying plain text. Earlier Shiki 4 versions keep working.
- c21e184: Components that resolve theme values in script (charts, code blocks, `lr-markdown`, `lr-heatmap`, `lr-qr-code` and others) now re-read them after they update or move inside a parent that has not rendered its slot yet. A chart moved into a newly created panel, as `lr-gen-view` does between dashboards, kept its fallback grid, label and series colors until something else redrew it.

## 38.1.1

### Patch Changes

- 905dc6c: Document the `@aceshooting/lyra-live` companion in the package READMEs and the shipped agent guides: what it adds (`<lr-live-chat>`, provider connectors, agent loop, server handler, `lyra-live/1` wire protocol) and where to start.

## 38.1.0

### Minor Changes

- 1eb2499: `lr-chat-viewport` fires `lr-reach-start` and `lr-reach-end` when the view arrives at either edge of the transcript, in slotted and virtual mode, so history can load on demand without re-requesting while prepended content keeps the view at the start.
- 1eb2499: `lr-context-meter` accepts `thresholds` in capacity mode: segments without their own `tone` take the variant matching the used amount, with the same rule as `lr-gauge`.
- 1eb2499: `lr-todo-list` emits `lr-toggle` with `{ expanded }` when the user opens or closes it, and exposes the completed marker as the `done` part.
- dcb0910: Add the `@aceshooting/lyra-ui/utilities/download.js` subpath exporting `downloadBlob`, and export `AnnouncementSinkController` from `utilities/announcer.js` and the `utilities` barrel, so companion packages can start downloads and manage live-region handles without deep imports. The existing `export-button/csv.js` and root exports are unchanged.

### Patch Changes

- 1eb2499: `lr-chart` `appendData()` with `maxPoints` keeps array `color`, `pointColors`, `segmentColors` and `pointRadius` aligned with their data points when old categories are trimmed.
- 1eb2499: `lr-data-grid` `exportDataAsCsv()` adds `.csv` to a `fileName` without an extension, and a download that cannot start now fires `lr-export-error` and announces the localized export failure instead of failing silently.

## 38.0.0

### Major Changes

- 761d74b: **Breaking change.** Links in `lr-pptx-viewer` and `lr-notebook-viewer` now emit `lr-link-activate` by default without opening a destination. Inspect `event.detail.href` and ask the reader before opening it. Set `links="off"` to disable links or `links="native"` for trusted documents to open HTTP(S) links in a new tab unless the event is canceled. Neither viewer navigates the application page.

### Minor Changes

- 3b11b85: `lr-agent-run` documents its forwarded `elapsed-time` and `cost` parts.
- 761d74b: `lr-openapi-viewer` accepts larger generated references from both `spec` and `src`. The new `max-bytes` attribute controls the URL download limit, which defaults to 25 MiB. A localized message and `lr-error` event distinguish size limits from other load failures.

### Patch Changes

- 8788eaa: A seven-sample Chromium comparison with 37.0.0 flagged a slower median update when sorting 10,000 rows (5.2 to 7.1 ms) and higher p95 update times for dataset selection and chart assignment. With seven samples, p95 is the slowest sample. Two longer comparisons reversed the run order to check for timing variation. Across 100 samples per version the sort median moved from 15.75 to 16.1 ms, selection p95 from 4.1 to 3.9 ms and chart p95 from 39.7 to 40.6 ms. None of those changes met both regression thresholds of 15% and 1 ms in the combined measurements.

  A second seven-sample comparison flagged different operations. Across four longer runs with 140 samples per version, the p95 update for a 5,000-item queue rose from 35.2 to 36.4 ms. For 10,000 rows, median repaint time rose from 9.8 to 10.2 ms when assigning unchanged data and from 10.05 to 11 ms when filtering. All three increases stayed below 15%.

  In those four runs, two operations on 10,000 rows did exceed both thresholds at the 95th percentile. Assignment rose from 29.1 to 34.1 ms, including an increase from 0.4 to 2.9 ms while waiting for updates to settle. Filtering rose from 49.7 to 58.5 ms. Assignment exceeded both thresholds in two of the four runs and filtering in one. Median times changed by less than 0.5 ms for both operations.

  A seven-sample run on the 38.0.0 build flagged document filtering and queue updates. Across 140 samples per version from the packed libraries, filtering 10,000 documents took 161.4 ms at p95 in 37.0.0 and 157.2 ms in 38.0.0. Median paint time moved from 9.0 to 8.9 ms. Queue update p95 moved from 25.1 to 22.3 ms.

  Changing metadata for 1,000 combobox options took 31.7 ms at p95 in 37.0.0 and 44.5 ms in 38.0.0. Seven of the 140 baseline samples and eight of the 140 new samples took at least 40 ms, enough for that single extra sample to move p95 into the slower group. Measuring the combobox alone over 200 samples per version gave 44.3 and 44.6 ms at p95, with medians of 28.4 and 28.3 ms.
- f24ecfe: `lr-command-palette` keeps short keyboard shortcuts visible beside long labels and descriptions, including at fractional font sizes. Long shortcuts remain within the command row on narrow screens.
- 761d74b: Update the DOCX editor engine to 2.45.1 and align the ProseMirror view and transform versions used by the document and rich-text editors. The existing ProseMirror peer range remains supported.
- 761d74b: `lr-input` and its number, native time and recurrence variants now explain email, URL, length, range, step and pattern errors in the field's locale. A pattern can use the field's `title` as a format hint. Custom validity messages and inline error text remain under application control.
- f439689: `lr-lightbox-item` now loads the `srcset` candidate it documents when `src` is also set; `src` stays the link target and the fallback. `lr-section-nav` reads its sticky inset through its own document's window.
- 8788eaa: `lr-terminal` now keeps the latest line visible when following resumes before wrapped lines finish resizing.
- @aceshooting/lyra-translations@38.0.0

Older major versions: [release history archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog).
