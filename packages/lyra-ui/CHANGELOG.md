# Changelog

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
