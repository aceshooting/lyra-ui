# Changelog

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
