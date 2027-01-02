# Changelog

## 39.0.5

### Patch Changes

- 274055c: `lr-transfer-manager` keeps focus on the same action when a queue or page size change moves a transfer across pages. Enter acts on that transfer. Hydration reuses the pager controls.

  These fixes raise five gzip limits and the packed `all.js` limit. DOMPurify 3.5.3 adds 1,032 bytes to the packed map. The UI version changes chunk hashes, so five Live gzip limits rise 64 bytes each to retain a 32-byte reserve.

  Chromium p95 rose for select updates and table sorts in one run, chart settling and document painting in another. Median time to filter 10,000 documents rose from 48.5 to 62.9 ms. Matching code apart from asset names suggests timing variation.

## 39.0.4

### Patch Changes

- 3c52d42: Reordering a focused accordion heading keeps keyboard focus on it. Moving it to another accordion hands focus to a nearby heading in the original group, and each group keeps a single tab stop.
- 3c52d42: The canvas crosshair in `lr-lite-chart` stays over the mark that Enter activates when the chart resizes or its data changes. It disappears when the chart is emptied.
- 3c52d42: After an invalid date, retyping the previous valid date and pressing Enter now clears the error and lets the form submit.
- 3c52d42: When `lr-file-input` switches to single-file mode, a folder still being read can no longer replace the file you choose next.
- 1043e7f: In `lr-data-grid`, holding Enter keeps the newly opened editor active and holding F2 toggles a checkbox only once. If an invalid draft loses focus, the grid keeps any new editor opened by the `lr-cell-edit-invalid` listener.
- 1043e7f: `lr-map` discards pending pointer positions when input is cancelled or disabled, even if the map is enabled again before the next frame. Picking the center with the keyboard no longer reports a selection if pick mode ends while the map projects the center.
- 1043e7f: The Back row in a drilldown menu now follows changes to its parent’s label while the submenu is open. Submenus and menu links also update their accessible names when an `aria-labelledby` target changes or is replaced.
- 1043e7f: Keep an open modal keyboard-accessible when a shadow layout moves it between slots.

  Dialogs and drawers now honour a `returnFocusTo` change made in the same update as closing.
- 1043e7f: Holding Enter to choose an option in `lr-combobox` no longer submits the form. In `lr-select`, a held key opens or activates the control once. Repeating arrow keys still navigate the list.
- 3c52d42: Reordering tabs in `lr-tab-group` keeps keyboard focus on the moved tab, including when manual activation leaves a different panel selected.
- 1043e7f: Holding Enter to open a table cell editor no longer commits the edit immediately. Escape in an always-visible editor now reaches the surrounding dialog or popover.
- 3c52d42: Clicking between time segments now starts a fresh edit when you return to the hour. Leaving an unfinished 12-hour entry restores the displayed hour to match the submitted time.
- 3c52d42: Return keyboard focus to the original control after dismissing consecutive toasts. When a toast's message and urgency change together, send only the updated message to the new live region.
- 3c52d42: Keyboard navigation continues from the focused `lr-tree-item` when you move it or its parent to a new position in the same tree.

## 39.0.3

### Patch Changes

- 2950707: A submenu that Escape closes right after a click opened it stays closed, so a second Escape closes the menu itself. A click or a key press now ends a hover that was still waiting to open a submenu.

## 39.0.2

### Patch Changes

- e49af96: - `<lr-style-panel>` preloads each launcher popover's lazy child controls before revealing the popover, keeping trigger focus and `aria-expanded` accurate while loading, cancelling cleanly on a second click, Escape, or disconnect, opening and retrying on import failure, and allowing trigger clicks to bubble normally. `<lr-date-input>`, `<lr-period-picker>`, `<lr-document-viewer>`, `<lr-knowledge-graph-explorer>`, `<lr-map>` coordinate menus, and `<lr-transfer-manager>` likewise wait for their lazy popup or panel children before revealing them.
  - `<lr-table>` keeps select-editor width sizers hidden from first paint and waits for both lazy layout stylesheets (`controls` and `editing`) before measuring priority columns, re-measuring when a late sheet arrives.
  - Document token fallback loading is scoped to the document and shadow roots that actually need the fallback layer, so components in documents or shadow roots backed by a static stylesheet no longer wait for an unrelated root's fallback fetch.
  - `<lr-combobox>` preserves user-typed input and filter queries when an ancestor capture-phase `input` listener triggers a synchronous update before the target `input` handler runs.

## 39.0.1

### Patch Changes

- 5d385ef: `reservations.css` reserves the size set through `--lr-flag-size` for an `<lr-flag>` that is not loaded yet. It reserved one line of text, and the page moved when the flag appeared.
- b066e8b: A popover that closes when the user makes a choice in a combobox, select or picker inside it returns focus to its trigger again. Focus was lost to the page in 39.0.0.

  The gzip limits of the entry points with overlays grow by one or two 64-byte steps for this fix.

## 39.0.0

### Major Changes

- c3ffca4: - Moving between fields inside `lr-prompt-studio` no longer relays `blur` and `focus` on the host. To save edits made inside the studio, listen for `lr-change` and read `detail.messages` and `detail.variables`.
  - Field errors in `lr-tool-param-form` stay with their fields even when a top-level property name matches the path notation of a nested field.
  - `lr-mention-popover` keeps a click with the suggestion that was displayed. `lr-context-inspector` and `lr-tool-result-view` report copy failures through `lr-copy-error` without a second generic error.
  - `lr-source-list` preserves an author-set `role` attribute on a slotted item when that item leaves the list. `lr-document-preview` paints regions from the latest highlight assignment.
- f7043d6: - `lr-kanban` has at most 10,000 cells (columns times lanes). With more, it shows the leading lanes that fit, with a notice, and moves no card. Before, a board with many columns and lanes could exhaust the browser. Cards no longer appear twice or disappear when ids contain a NUL character, and a label of only Unicode white space falls back to the id.
  - `lr-knowledge-graph-explorer` no longer blocks the page when `path` or the selection changes while the element is outside the document. **Pin** is disabled once 10,000 nodes are pinned, and a node that the pointer left no longer stays highlighted after a change of `highlight`.
  - `lr-heatmap`: an empty `matrixSource` clears the picture of the previous one, a moved or hidden legend no longer leaves a blank canvas, a failed cell read keeps its error when the overview arrives later, and `toggleRowSelection()` and `toggleColumnSelection()` do nothing with a `matrixSource`.
  - `lr-gantt`: `scrollToTask()` reaches bars in later lanes of a resource, a following `scrollToDate()` wins, and a press ends when `editable` or `view` changes.
  - `lr-pagination`: `page` wins over `offset` in the same update also when its value does not change. A page-size request is dropped when a listener changes `total` so that the proposed page no longer fits.
  - `lr-graph-query-builder` disables a type picker once the query holds 500 types. Before, it reported a change without adding the type.
  - `lr-embedding-explorer` with `engine="webgl"` says when it shows only a sample of `points`, and is busy while it takes the sample.
  - `lr-chunk-inspector` and `lr-graph-legend`: a toggle works when `expandedChunkIds` or `hiddenTypes` already holds 10,000 ids. The oldest id that is not in the current list makes room.
  - `lr-knowledge-base-admin` keeps a valid `activeTab` that follows an invalid one in the same update.
- f5d16a5: Breaking: `lr-log-viewer` rows are now `<div>` elements instead of `<button>`, and `aria-expanded` moved from `[part="row"]` to the new `[part="expand-button"]` disclosure button so row text can be selected.

  Added: `lr-log-viewer` shows dates, deeper details and selectable text.

  - `timestamp-format="datetime"` adds the date to the timestamps and the copied text. A timestamp is now a `<time>` element with the exact moment in `datetime`.
  - `max-field-depth` and `max-field-rows` set how much of nested `fields` the details show.
  - The text of a row can be selected. The details have their own disclosure button, `[part="expand-button"]`, and the message is no longer part of a button's name. A click, Enter or Space on the row works as before; `[part="row"]` is now a `<div>`, and `aria-expanded` is on the disclosure button.

  Fixed:

  - With `wrap`, a long source name wraps, and a message without enough room starts on its own line instead of shrinking to nothing.
  - Line breaks inside a string value are visible in the details.
  - A value cut at the depth limit no longer hides the contents of the values after it.
  - Copy and export include every item of a long array instead of the first 200.
  - The time and the source of a row keep enough contrast while the pointer is over it.
- c6364cf: Added to `lr-openapi-viewer`:

  - `focusSearch()` and `[part="search-input"]` for the search field. The search also covers the description of an operation and the names of the component schemas it refers to.
  - **Breaking (types):** each entry of `LyraOpenapiOperationRequest.parameters` can also carry the `schema`, `style` and `explode` of the document, with the defaults of the specification filled in, typed as the new exported `LyraOpenapiOperationParameter` instead of the inline `{ name, location, value }` object. The deprecated alias `OpenapiOperationRequest` remains exported. Code that reads only `{ name, location, value }` keeps working.
  - `indent-json` shows a complete JSON answer indented. Values stay as they were sent.
  - `hash-history="push"` adds a history entry for each operation or tag the reader opens, so the Back button returns to the previous one.
  - A generated `python` sample. JavaScript, Python and curl samples contain the server address, required query and header parameters, authorization headers with placeholders, and a request body. Without a server in the document they still target `example.invalid`.
- e287060: - Moving a short event in `lr-scheduler` now keeps its duration, even when it takes less than one slot. Use the requested start and end when saving a move. Creating and resizing still require a full slot. Moves also preserve elapsed time when the clocks go back and the end reads earlier than the start.
  - Changing the scheduler view, date or time zone cancels a press or drag on the previous view.
  - `lr-gantt` honors `scrollToDate()` and `scrollToTask()` on first render, and honors scroll, expand and collapse methods called with new `tasks`. Keyboard navigation and reassignment keep the focused bar in view even when several bars overlap.
  - `lr-gantt` and `lr-kanban` keep visible rows and cards in view after filtering or showing a hidden panel.
  - `lr-kanban` and `lr-radial-bar` report omitted data. Boards whose `columns` or `lanes` were truncated at the collection limit prevent moves.
  - `lr-heatmap` clears the previous picture after a failed matrix read. Its accessible selection now matches the visible selection on calendar gaps.
  - `lr-pagination` keeps the supplied offset in control when the page size changes after hydration.
  - `lr-pivot-table` refuses moves into a full field list without losing the field.
  - `lr-knowledge-base` shows a notice if a row badge or menu fails to load and clears it after recovery.
- a1b1d2b: 3D wheel zooming now zooms toward the pointer on the target plane by default instead of the viewport center.

  - `@aceshooting/lyra-3d/core`: added `zoomAt(camera, factor, point, viewport, constrain?)` and `Lyra3dZoomAnchor` (`'pointer' | 'center'`). `createLyra3dViewport` now defaults opt-in wheel zoom to `zoomAnchor: 'pointer'`, compensating for CSS transforms on ancestors and respecting built-in and `constrain` distance limits without sideways drift. Pass `zoomAnchor: 'center'` in `Lyra3dViewportOptions` to restore center-anchored wheel zoom.
  - `@aceshooting/lyra-3d/graph-gl2`: `createGraphGl2Engine` / `createEngine` now defaults opt-in wheel zoom to `zoomAnchor: 'pointer'`. Pass `zoomAnchor: 'center'` in `GraphGl2EngineOptions` to restore center-anchored wheel zoom.
  - `@aceshooting/lyra-ui` (`lr-graph`): focused wheel zoom in 3D views now zooms toward the pointer identically in both the built-in Canvas and WebGL renderers while respecting `minZoom`/`maxZoom` limits without sideways drift. Keyboard `+`/`-`, toolbar zoom buttons, programmatic camera methods, and wheel focus-ownership rules remain unchanged.
- 1603a65: `AgUiStreamAdapter` shows the output of AG-UI tool calls: it reads `content` of `TOOL_CALL_RESULT`, and `result` when there is no `content`. In a `MESSAGES_SNAPSHOT`, messages with the role `developer` now have the role `system`, no longer `assistant`. Tool messages are no longer messages of the assistant: they become the result or error of the call with the same id, and are left out without one. The calls of an assistant message are `tool-call` parts, with the status `pending` while the snapshot has no result, and user messages with several entries keep their texts.
- 1bf2fa5: Event names and safer defaults in the agent, conversation, viewer and media components:

  - **Breaking:** `lr-tool-timeline` reports an opened and a closed review as `lr-approval-open` and `lr-approval-close`, the names `lr-approval-queue` already uses. `lr-tool-approval-open` and `lr-tool-approval-close` never fire any more. The details are the same, and `reason` has the exported type `ToolTimelineApprovalCloseReason`. Reason: a page with both elements needs one listener.
    - Before: `timeline.addEventListener('lr-tool-approval-close', save)`
    - After: `timeline.addEventListener('lr-approval-close', save)`
  - **Breaking:** `lr-tool-call-chip` fires only `lr-tool-call-chip-select` when it is activated, no longer `lr-tool-activate` as well. Its detail still includes `invocationId`. `lr-tool-timeline` keeps its own `lr-tool-activate`. Reason: one activation is one event.
    - Before: `chip.addEventListener('lr-tool-activate', (event) => open(event.detail.invocationId))`
    - After: `chip.addEventListener('lr-tool-call-chip-select', (event) => open(event.detail.invocationId))`
  - **Breaking:** `lr-tool-result-dialog` reports a committed maximize or restore as `lr-maximize-change` instead of `lr-after-maximize-change`, with the same detail. The cancelable `lr-maximize-change-request` is unchanged. Reason: `lr-after-*` means the end of a show or hide transition everywhere else.
    - Before: `dialog.addEventListener('lr-after-maximize-change', save)`
    - After: `dialog.addEventListener('lr-maximize-change', save)`
  - **Breaking:** `lr-mcp-app` speaks the public MCP Apps protocol by default: `protocol` is `'mcp-apps'` instead of `'legacy'`. An app written against Lyra's own envelope gets no answer until you set `protocol="legacy"`, which keeps the old behavior: `lr-mcp-tool-call`, `lr-mcp-send-message` and `postToolResult()`. With the default, the app asks through `lr-mcp-request`, limited to the grants in `hostCapabilities`. Reason: an app built with the public SDK works without a setting.
    - Before: `<lr-mcp-app></lr-mcp-app>`
    - After, to keep the old protocol: `<lr-mcp-app protocol="legacy"></lr-mcp-app>`
  - **Breaking:** `lr-agent-workspace` loads no images in its built-in messages. The new `withoutImages` property (`without-images`) has the meaning it has on `lr-message-parts` and `lr-markdown`, and is on by default here: an image shows as its alternative text. Reason: built-in messages often come from a model and should not load external images by default.
    - Before: `<lr-agent-workspace></lr-agent-workspace>`
    - After, to load images in messages you trust: `<lr-agent-workspace without-images="false"></lr-agent-workspace>`
  - **Breaking:** `lr-comment-thread` fires a cancelable `lr-thread-resolve-request` before the user resolves or reopens the thread, and `lr-thread-resolve` after it happened. A listener that calls `preventDefault()` on `lr-thread-resolve` no longer stops the change. Reason: a listener for the plain name could save a state that another listener then refused.
    - Before: `thread.addEventListener('lr-thread-resolve', (event) => event.preventDefault())`
    - After: `thread.addEventListener('lr-thread-resolve-request', (event) => event.preventDefault())`
  - **Breaking:** `lr-pdf-viewer` fires its cancelable annotation events as `lr-annotation-create-request`, `lr-annotation-update-request` and `lr-annotation-delete-request` instead of `lr-annotation-create`, `lr-annotation-update` and `lr-annotation-delete`. The details are the same. A listener on an old name is never called, so its `preventDefault()` silently stops working and the viewer applies the change: rename every such listener. `lr-annotation-change`, and `lr-annotation-create` of `lr-image-viewer`, are unchanged. Reason: the same name was a request in one viewer and a finished change in the other.
    - Before: `viewer.addEventListener('lr-annotation-create', (event) => event.preventDefault())`
    - After: `viewer.addEventListener('lr-annotation-create-request', (event) => event.preventDefault())`
  - `without-images` on `lr-markdown`, `lr-markdown-core`, `lr-streaming-text`, `lr-streaming-text-core` and `lr-message-parts` also drops the `background` attribute of a table and SVG attributes that name an external resource, such as `mask`. On `lr-message-parts` it also covers image widgets, which show their file name.
- 1bf2fa5: Several events and properties have one name and one meaning in 39.0.0.

  - **Provider pages count from 1, under a new name.** `sourcePage` (`source-page`, first page `0`) is now `sourcePageNumber` (`source-page-number`, first page `1`) on `lr-document-library`, `lr-eval-dataset`, `lr-eval-result`, `lr-flow-canvas`, `lr-graph`, `lr-ingestion-queue`, `lr-knowledge-base`, `lr-knowledge-graph-explorer`, `lr-neighbor-list`, `lr-retrieval-results`, `lr-test-results` and `lr-thread-list`. The provider is the `dataSource`, or the `graphSource` of `lr-flow-canvas`, `lr-graph`, `lr-knowledge-graph-explorer` and `lr-neighbor-list`; `lr-knowledge-base-admin` has `dataSource` and `ingestionSource`. The provider request field `page` (type `LyraPageRequest`) is `pageNumber`, and so is the detail of `lr-source-page-change-request` and `lr-source-page-change`. Before: `query: ({ page, pageSize }) => load(page * pageSize, pageSize)`. After: `query: ({ pageNumber, pageSize }) => load((pageNumber - 1) * pageSize, pageSize)`. Add 1 to a number that you stored. Reading `page` from the request or the event detail throws, so old code cannot skip or repeat a page unnoticed. Reason: every other page number in the library starts at 1.
  - **`lr-point-activate` is removed from the charts.** On `lr-chart`, `lr-bar-chart`, `lr-bubble-chart`, `lr-doughnut-chart`, `lr-histogram`, `lr-histogram-core`, `lr-line-chart`, `lr-pie-chart`, `lr-polar-area-chart`, `lr-radar-chart`, `lr-scatter-chart`, `lr-lite-chart` and `lr-box-plot`, listen for `lr-datum-activate`: it has the same detail and adds `kind`. Reason: each activation fired two events.
  - **`lr-lite-chart` asks with `lr-zoom-request` and reports with `lr-zoom`.** Before: `preventDefault()` on `lr-zoom` kept the window. After: call it on `lr-zoom-request`. `lr-zoom` follows once `xRange` holds the new window and is not cancelable. Reason: requests and notifications have separate names everywhere else.
  - **`lr-log-viewer` uses the shared copy and export events.** `lr-log-copy` is `lr-copy` (`{ ok: true, text, entry }`) after a success and `lr-copy-error` (`{ ok: false, text, reason, error, entry }`) after a failure; `LyraLogCopyDetail` now types only the first and `LyraLogCopyErrorDetail` the second. `lr-log-export` is `lr-export-request`, with the same cancelable detail.
  - **`lr-chip` fires `lr-change` instead of `lr-chip-change`,** with the same detail. An `lr-chip-group` that manages the selection stops the event of its chips, so a listener on the group gets only the event of the group.
  - **`lr-tour` asks once before it ends.** `lr-tour-end-request` is removed; call `preventDefault()` on `lr-close-request`, which carries the same `{ reason }`.
  - **`lr-poll-due` of `lr-poll-status` always has a detail.** An automatic poll carries `{ manual: false }` instead of `null`. Before: `event.detail?.manual === true`. After: `event.detail.manual`. A check for `detail === null` no longer matches.

  Development builds log a warning for a listener on a removed event, for a write to `sourcePage`, and for a provider that returns the same rows for two different pages. Code that supports both majors can test for the new name, `'sourcePageNumber' in element`.
- 1bf2fa5: Changes in the shared entry points. `npx --package @aceshooting/lyra-ui@39 lyra-ui-migrate --origin=lyra-v38 src` rewrites or reports the names below.

  - `selectLyraLook()` always returns a promise of the style in effect, as `selectLyraStyle({ look })` does, and rejects when the stylesheet fails to load; it returned a change record, null, or a promise of either, and null also stood for a failed download. Before: `const change = await selectLyraLook('material'); if (change) save(change.style.look)`. After: `try { save((await selectLyraLook('material')).look) } catch { showLoadError() }`. When a newer choice replaces this one, the promise resolves with the style in effect at that moment (the newer look, or the previous one while the newer stylesheet loads), so its `look` is not the one you asked for. The list of changed fields is in the `lr-style-change` event on `window`.
  - The entries of `lr-docx-viewer`, `lr-email-viewer`, `lr-calendar-viewer` and `lr-spreadsheet-viewer`, the family entry `components/viewers` and the package root no longer export the functions that load an optional package: `loadDocxDeps`, `getDocxDepsIfLoaded`, `clearDocxDepsCache`, `loadMammothAndSanitizer`, `loadEmailDeps`, `loadEmailAndSanitizer`, `getEmailDepsIfLoaded`, `clearEmailDepsCache`, `loadIcal`, `loadIcalDeps`, `clearIcalCache`, `loadSheetJs`, `loadSheetJsCached` and `clearSheetJsCache`. Import the package itself: `await import('xlsx')` instead of `await loadSheetJs()`. The viewers load their packages as before, and the types stay.
  - `localeNativeName()` from the package root and from `components/media/flag/language-map.js` is named `languageNativeName()`. The function with the same name in `@aceshooting/lyra-ui/locale-names.js` keeps its name. The two gave different answers for an unknown tag, and an editor offered both.
  - `@aceshooting/lyra-ui/all.js` now registers all 367 components, as `ssr/all.js` does. It left out `lr-chart` and its eight typed charts, `lr-box-plot`, `lr-histogram`, `lr-map`, `lr-graph`, `lr-knowledge-graph-explorer` and `lr-geojson-viewer`, which then stayed empty without an error. You can delete their separate imports.
    - In a standalone bundle, `all.js` loads about 662 KiB more JavaScript (2,997 KiB gzip, up from 2,335 KiB in 38.4.0). To keep the bundle small, import individual components such as `@aceshooting/lyra-ui/components/lr-button.js`.
    - No optional package has to be installed. A production build with Vite, esbuild or webpack works without them (webpack prints a warning for each), and the elements show their fallback. A bundler that stops at a missing package needs these installed or marked as external, in addition to the ones `all.js` already names: `chart.js`, `chartjs-plugin-annotation`, `chartjs-plugin-datalabels`, `chartjs-plugin-zoom`, `@sgratzl/chartjs-chart-boxplot`, `d3-drag`, `d3-force`, `d3-selection`, `d3-zoom`, `maplibre-gl` and `@aceshooting/lyra-map`.
    - If you define one of these tags yourself, import the components you need one by one instead of `all.js`.
    - `LYRA_SSR_SUPPORT_MATRIX.registrations.all` reads 'complete-inventory' instead of 'root-included'.
- 1bf2fa5: Clearer values and events in the form controls.

  - **`lr-tree-select`: `value` holds the whole selection with `multiple`.** It is now an array there, as on `lr-select` and `lr-combobox`; before, it was only the first selected value, and assigning an array cleared the selection. `defaultValue` and `detail.value` of `lr-input` and `lr-change` follow the same rule. Both properties accept a string or an array. In single mode, `value`, `defaultValue` and `detail.value` still read as a string, and `values` is unchanged. In TypeScript, `value` in `LyraTreeSelectValueDetail` is now `string | readonly string[]`: check for an array before you use it as a string, or read `detail.values`, which is always an array.

    ```ts
    // before, with a, b and c selected
    tree.value; // 'a'
    // after
    tree.value; // ['a', 'b', 'c']
    tree.value[0]; // 'a'
    ```

  - **`lr-editable`: `lr-cancel` has `detail.draft` instead of `detail.previousValue`.** The field held the text that the user discarded, not an earlier value, so a shared undo or audit handler recorded text that was never saved. `detail.value` is the restored value, and `lr-submit` is unchanged. The new type is `LyraEditableCancelDetail`.

    ```ts
    // before
    el.addEventListener('lr-cancel', (event) => keepDraft(event.detail.previousValue));
    // after
    el.addEventListener('lr-cancel', (event) => keepDraft(event.detail.draft));
    ```

  - **`lr-transfer-list` fires each native event before its `lr-` event**, as the other form controls do. The order was `lr-transfer`, `lr-input`, `input`, `lr-change`, `change`; it is now `lr-transfer`, `input`, `lr-input`, `change`, `lr-change`. Only code that listens to both events of a pair can notice.

  - **`lr-file-input`: `label` and `hint` are strings with the default `''`**, as on the other form controls. The default of `label` was `undefined`. TypeScript no longer accepts `null` for either, nor `undefined` for `label`. Set `''` to clear them.

    ```ts
    // before
    if (input.label === undefined) input.label = 'Files';
    // after
    if (!input.label) input.label = 'Files';
    ```

  - **`lr-native-time-input`: `min` and `max` accept only strings in TypeScript.** A number was never a valid time limit.

    ```ts
    // before: compiled, without a valid limit
    field.min = 9;
    // after
    field.min = '09:00';
    ```

  - **`lr-known-date`: `hint` and `error-text` are shown together with content in the `hint` and `error` slots.** Before, slotted content replaced them. A field that fills a slot must leave the matching property unset. The browser's own validation message still gives way to slotted error text.
- bd68798: Breaking changes. After upgrading, run `npx --package @aceshooting/lyra-ui@39 lyra-ui-migrate --origin=lyra-v38 --diff src` to see the edits and reports for the names, events, parts, properties and exports below, and run it again without `--diff` to write the edits. Put your own source directories in place of `src`. It cannot find a missing registration import: `npx --package @aceshooting/lyra-ui lyra-ui check-usage --check-imports src` lists those (without the flag it does not look for them).

  - `lr-sheet`, `lr-tool-approval-dialog`, `lr-tool-result-dialog` and `lr-tool-select-dialog` dispatch `lr-close-request` with `{ reason }` instead of `lr-request-close` with `{ source }`; for a user's own dismissal the reasons are 'escape', 'backdrop', 'close-button' (sheet and result dialog) and 'drag' (sheet). `lr-sheet` now also asks for `hide()`, `close()` and `open = false`, with 'api' or the reason that the application passed; a guard that must not stop those checks `reason` first.
  - `lr-dialog` and `lr-drawer` no longer dispatch `lr-request-close`, and `preventDefault()` on their `lr-hide` no longer keeps them open. Move every such guard, for example one for unsaved changes, to the cancelable `lr-close-request`, or the dialog closes anyway. It carries `{ reason }`: 'escape', 'backdrop' and 'close-button' replace the sources 'keyboard', 'overlay' and 'close-button', and `close()`, `hide()` and `open = false` ask with 'api'. A declarative footer close sends 'close-action'. To keep an old `lr-request-close` guard limited to built-in dismissals, check for 'escape', 'backdrop' or 'close-button'. The types `LyraDialogRequestCloseDetail` and `LyraDialogRequestCloseSource` are gone; use `DialogCloseReason`.
  - `lr-dialog`, `lr-drawer`, `lr-lightbox`, `lr-sheet`, `lr-alert`, `lr-toast-item` and `lr-command-palette`: `lr-hide` is a notification that cannot be vetoed; `preventDefault()` belongs on `lr-close-request`. Its detail is `{ reason }`; it was `{ source }` on dialog, drawer and lightbox, and null on the others. The types `LyraDialogHideDetail` and `LyraLightboxHideDetail` changed with it. On `lr-command-palette`, `lr-hide` fires after the close (with `open` false and `query` empty; read `query` in `lr-close-request`), and removing an open palette from the document closes it with the new reason `'unmount'` (added to `LyraCommandPaletteCloseReason`).
  - `lr-action-bar`: `lr-show` fires before the bar opens and can be canceled; it was a notification after opening, so code that reads `open` in the listener must move to the new `lr-after-show`. `lr-clear` is a notification that cannot be vetoed; veto with the new `lr-clear-request`. `lr-hide` carries `{ reason }` instead of null, and the new `lr-close-request` can keep the bar open.
  - The exported type `LyraSheetCloseSource` has the values 'escape', 'backdrop', 'close-button', 'drag', 'api' and 'unmount' and accepts any other string that `close(reason)` got, so a map of reasons needs a default; and `LyraSheetRequestCloseDetail` has the field reason.
  - `lr-responsive-panel`: the exported type `LyraResponsivePanelShape` has the new value 'popover'. Add it to a `switch` or a record that handles every shape. `LyraResponsivePanelNarrowShape` has only the four earlier values.
  - `lr-checkbox`, `lr-checkbox-group`, `lr-chip`, `lr-radio`, `lr-radio-button`, `lr-switch`, `lr-toggle` and `lr-toggle-group` dispatch the cancelable `lr-change-request`, with the same detail, instead of an event named after each component. The old names are gone: `lr-checkbox-toggle-request`, `lr-checkbox-group-toggle-request`, `lr-chip-toggle-request`, `lr-radio-select-request` (radio and radio button), `lr-switch-toggle-request`, `lr-toggle-toggle-request` and `lr-toggle-group-toggle-request`.
  - A checkbox or toggle inside its group asks the group directly, so one user action raises one `lr-change-request` and one `lr-change`, from the group, also for a capturing listener on an ancestor. `lr-country-picker`, `lr-currency-picker`, `lr-time-zone-picker`, `lr-unit-picker` and `lr-period-picker` likewise keep their inner control's `lr-change-request` inside.
  - The password reveal members, icon slots (`show-password-icon`, `hide-password-icon`) and parts (`password-toggle`, `password-toggle-button`) exist on `lr-input` only; `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input` no longer have them.
  - type is fixed on `lr-number-input` (number), `lr-native-time-input` (time) and `lr-recurrence-input` (text): an assigned value is ignored, with one development warning when it differs, and the type attribute is no longer reflected, so select these fields by tag name in CSS instead of by [type].
  - `LyraNumberInput` and `LyraRecurrenceInput` no longer extend `LyraInput`, so instanceof `LyraInput` is false for them and they no longer load the `lr-input` class.
  - `lr-recurrence-input` also loses keypad, `keypadCommit` (`keypad-commit`), mask, `formatValue`, `parseValue` and `noSpinButtons` (`no-spin-buttons`), which worked there before; use `lr-input` if a text field needs them. Its parts `keypad`, `keypad-key` and `keypad-output` are gone too, and `--lr-keypad-key-min-size` is no longer in its type map. `lr-number-input` loses `keypadCommit`, mask, `formatValue` and `parseValue`, which had no effect there, and keeps keypad and `noSpinButtons`.
  - `lr-scheduler`: `lr-range-change` carries start and end as Date values with an exclusive end, plus `startDay` and `endDay` as ISO dates of the same bounds (`endDay` is the day after the last visible one).
  - `lr-gantt` dispatches its cancelable proposals as `lr-task-move-request`, `lr-task-resize-request` and `lr-task-progress-request`, with the same detail. `lr-task-move`, `lr-task-resize` and `lr-task-progress` never fire any more, so a listener that saves an edit or vetoes it must move.
  - `lr-scheduler` dispatches its cancelable proposals as `lr-event-create-request`, `lr-event-move-request` and `lr-event-resize-request`, with the same detail. `lr-event-create`, `lr-event-move` and `lr-event-resize` never fire any more.
  - `lr-data-grid`: `page` starts at 1, like `lr-table` and `lr-pagination`; it started at 0, so `page="1"` was the second page and is now the first. The page in `lr-before-page-change` and `lr-page-change` and the value in `lr-activate` start at 1 too; so does the page in the request that `dataSource`, `lr-request`, `request` and `lr-data-error` carry (the types `DataGridRequest`, `DataGridPageDetail` and `DataGridDataErrorDetail`), so a back end that counts from 0 needs `page - 1`. `offset` in that request is still the number of rows before the page.
  - `lr-data-grid`: a view state saved by an earlier version with `getState()` holds a page that starts at 0. Add 1 to its page before you pass it to `setState()`, or the grid opens one page too early. A state that `getState()` returns now has `formatVersion: 2`; one without `formatVersion` is an earlier one. `setState()` ignores the field and converts nothing.
  - `lr-data-grid`: a row whose `columns` use a formatter is exactly as high as `--row-height`; it was one pixel taller.
  - `lr-docx-viewer`, `lr-email-viewer` and `lr-html-viewer`: links defaults to 'event' instead of 'off'. Safe links become focusable and dispatch the cancelable `lr-link-activate`. Set `links="off"` to keep them inert.
  - `lr-native-time-input`: appearance defaults to 'outlined' instead of 'filled-outlined', like `lr-input`. Set `appearance="filled-outlined"` to keep the old look.
  - `lr-alert`: the default variant is named 'brand' instead of 'primary'; `lr-menu-item` and `lr-dropdown-item`: the default variant is named 'neutral' instead of 'default', and the type `MenuItemVariant` no longer contains 'default'. The old values are still accepted, but the property and its reflected attribute now read as the new name, so change selectors and comparisons that use the old one.
  - `lr-country-picker`, `lr-currency-picker`, `lr-emoji-picker`, `lr-time-zone-picker` and `lr-unit-picker`: the detail of `lr-load-error` is `{ error }` instead of null.
  - `lr-signature-pad`: the detail of `lr-change` is `{ value }`, the PNG data URL or an empty string, instead of null.
  - `lr-openapi-viewer`: the request passed to `operationFetcher` has `LyraOpenapiOperationParameter` objects in its parameters, with schema, style and explode.
  - `lr-lite-chart` and `lr-data-view`: `exportData('svg')` returns a standalone document, the one that `exportStandaloneSvg()` of the chart returns; pass `{ standalone: false }` for the raw markup. SVG and PNG exports return an empty string until the chart has rendered and its export code has loaded, so await `updateComplete` before you export.
  - Importing `lr-bar-chart`, `lr-bubble-chart`, `lr-doughnut-chart`, `lr-histogram`, `lr-line-chart`, `lr-pie-chart`, `lr-polar-area-chart`, `lr-radar-chart` or `lr-scatter-chart` no longer registers `<lr-chart>`. Import `@aceshooting/lyra-ui/components/lr-chart.js` where you use that element.
  - These entries register the elements they render inside themselves only when they first need them, or no longer: `lr-dialog` and `lr-drawer` (no longer register `lr-icon-button`), `lr-attachment-trigger` (renders its menu on first open), `lr-agent-run`, `lr-condition-builder`, `lr-context-inspector`, `lr-document-library`, `lr-document-preview`, `lr-drilldown-panel`, `lr-entity-card`, `lr-entity-dossier`, `lr-eval-dataset`, `lr-eval-result`, `lr-flag`, `lr-flow-canvas`, `lr-graph`, `lr-grounding-summary`, `lr-knowledge-base`, `lr-knowledge-base-admin`, `lr-knowledge-graph-explorer`, `lr-locale-picker`, `lr-message-actions`, `lr-openapi-viewer`, `lr-pdf-viewer`, `lr-prompt-input`, `lr-retrieval-results`, `lr-retrieval-search`, `lr-spreadsheet-viewer`, `lr-streaming-text`, `lr-streaming-text-core`, `lr-style-panel`, `lr-table`, `lr-tool-param-form` and `lr-widget-renderer`. If your own markup uses such an inner element, for example `<lr-empty>` or `<lr-badge>`, import its own entry. An element that is not registered stays empty, without an error. In Node, each entry that loads an inner element later registers it at once, so a server render is complete.
  - `lr-table`: a new `selectionMode` or `maxSelected` that cuts the selection no longer fires `lr-selection-change`; only user actions do. Read `selectedRowKeys` after you change them.
  - `lr-table`: `selectedRowKeys` and `expandedRowKeys` read as frozen arrays instead of Sets and accept any iterable.
  - `lr-data-grid`, `lr-env-list` and `lr-pivot-table`: a failed copy fires only `lr-copy-error`, no longer `lr-error` as well.
  - `lr-data-grid`: a failure to load the editing module fires the new `lr-editing-error` event instead of `lr-error`.
  - `lr-diff-view`, `lr-json-viewer`, `lr-xml-viewer`, `lr-diagram-viewer` and `lr-document-compare`: a failed copy fires only `lr-copy-error`, no longer `lr-error` as well. `lr-copy-button` and `lr-code-block` keep both events.
  - `lr-tool-timeline` and `lr-agent-workspace`: approve and deny proposals fire `lr-approval-decision-request`, the event `lr-approval-queue` already uses, instead of `lr-tool-approval-decide-request`; `preventDefault()` on the old name no longer holds a decision.
  - `lr-eval-run`: approve and deny proposals in a tool trace fire `lr-approval-decision-request` with `exampleId` in the detail, instead of `lr-example-tool-approval-decide-request`.
  - `lr-artifact-panel`, `lr-commit-card`, `lr-context-inspector`, `lr-markdown`, `lr-markdown-core`, `lr-message-actions`, `lr-message-parts`, `lr-selection-toolbar`, `lr-stack-trace`, `lr-terminal`, `lr-tool-call-block` and `lr-tool-result-view`: a failed copy fires only `lr-copy-error`, no longer `lr-error` as well (`LyraMessagePartsEventMap` no longer has the key `lr-error`). `lr-code-block` and `lr-code-block-core` still fire both.
  - `lr-dock-panel` no longer fires `lr-resize-input`. Listen for `lr-resize` on the panel and check `event.target === panel` before reading `event.detail.extent`. Unlike `lr-resize-input`, `lr-resize` fires before checking whether another listener changed `extent`, `collapsed`, or `resizeDisabled`; coordinate listeners before saving `extent` (or listen for `lr-resize-change` for committed resizes).
  - `lr-split-panel` no longer fires `lr-reposition-request`; veto a step with `preventDefault()` on `lr-resize-request`. `lr-reposition` is unchanged.
  - The event classes of the removed events are gone from `@aceshooting/lyra-ui/events` and `/event-classes`: LyraCheckboxGroupToggleRequestEvent, LyraCheckboxToggleRequestEvent, LyraChipToggleRequestEvent, LyraExampleToolApprovalDecideRequestEvent, LyraRadioSelectRequestEvent, LyraRepositionRequestEvent, LyraRequestCloseEvent, LyraResizeInputEvent, LyraSwitchToggleRequestEvent, LyraToggleGroupToggleRequestEvent, LyraToggleToggleRequestEvent, LyraToolApprovalDecideRequestEvent. Import the class of the event that replaces each one, such as `LyraChangeRequestEvent`, or `LyraCloseRequestEvent` for `LyraRequestCloseEvent`. Gone the same way: LyraPointActivateEvent (use LyraDatumActivateEvent), LyraChipChangeEvent (LyraChangeEvent), LyraTourEndRequestEvent (LyraCloseRequestEvent), LyraLogExportEvent (LyraExportRequestEvent), LyraLogCopyEvent (LyraCopyEvent and LyraCopyErrorEvent), LyraToolApprovalOpenEvent and LyraToolApprovalCloseEvent (LyraApprovalOpenEvent and LyraApprovalCloseEvent), and LyraAfterMaximizeChangeEvent (LyraMaximizeChangeEvent). The same holds for the renamed proposals of `lr-gantt` and `lr-scheduler`: LyraTaskMoveEvent, LyraTaskProgressEvent, LyraTaskResizeEvent, LyraEventCreateEvent, LyraEventMoveEvent and LyraEventResizeEvent. Of `lr-pdf-viewer`, LyraAnnotationDeleteEvent and LyraAnnotationUpdateEvent are gone; use LyraAnnotationDeleteRequestEvent and LyraAnnotationUpdateRequestEvent.
  - The optional-peer loader subpaths chart-core-loader, chart-feature-loader, code-loader, markdown-loader, map-loader, graph-loader and pptx-loader are no longer exported, and viewer entries, `components/viewers` and the package root no longer export the 14 optional-peer loader functions (`loadDocxDeps`, `getDocxDepsIfLoaded`, `clearDocxDepsCache`, `loadMammothAndSanitizer`, `loadEmailDeps`, `loadEmailAndSanitizer`, `getEmailDepsIfLoaded`, `clearEmailDepsCache`, `loadIcal`, `loadIcalDeps`, `clearIcalCache`, `loadSheetJs`, `loadSheetJsCached`, `clearSheetJsCache`); use `preloadCharts()` or `preloadMarkdown()`, or import the peer package itself.
  - `lr-markdown`, `lr-markdown-core` and the package root export the types MarkdownDeps and MarkedModule, the result of `preloadMarkdown()`; the Markdown class modules export the Marked types of the marked property.
  - `lr-box-plot`, its class module and the package root export the type ChartJsModule, which `loadBoxPlotAndRegister()` names.
  - `lr-map` and its class module export the type MapLibreGeoJsonDiff beside MapLibreSourceDataDiff.
  - Classes that extend `LyraElement`: the protected members `beginAbortableLoad`, `endAbortableLoad`, `resumeInterruptedLoad` and `effectiveIntlLocale` still work but are deprecated, and are removed no earlier than 41.0.0. Use an `AbortController` of your own, and `effectiveLocale` with `Intl`.
  - `lr-tour`: opening asks with a cancelable `lr-show`. An application-wide `lr-show` listener that calls `preventDefault()` now also keeps a tour closed; check the event target there.
  - `lr-widget-renderer`: images inside `markdown` nodes show their alternative text instead of loading, because the documents often come from a model. An `image` node still loads any address. To show Markdown images again, filter the `markdown` entry out of `DEFAULT_WIDGET_TYPE_REGISTRY`, add your own, and pass the list to `createWidgetTypeRegistry()`, which refuses duplicate keys.
  - `lr-input`, `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input`: writing `value` in an `lr-change-request` listener, even the same value, now cancels the change, like `preventDefault()`; the written value stays. The clear button of `lr-input` and `lr-recurrence-input` sends `lr-change-request` before `input` and `lr-input` instead of after them.
  - `lr-dialog`, `lr-drawer`, `lr-lightbox`, `lr-tool-approval-dialog`, `lr-tool-result-dialog`, `lr-tool-select-dialog`, `lr-attachment-trigger` (`::part(menu)`) and `lr-style-panel` (`layout="launcher"` popups and select options) render their inner parts when they first open. Code or tests that look up a part before opening get null; open it first. `lr-dialog` and `lr-drawer` render at once when `with-label` or `with-footer` is set.
  - `lr-notification-list`: a list with more than 200 items renders the first 200 and a "Show more" button that adds 200 at a time. Before, it rendered every item. Code that looks up items in its shadow root must read your own data.
  - `lr-rating`: the element no longer has `aria-required`, which is not allowed on a slider. With `required`, its `aria-description` says that a value is required.
  - `lr-button`: a button that is not a link is at least 24px wide, and 44px on touch screens. Set `--lr-button-min-inline-size: 0` for the old width.
  - `lr-command-palette`, `lr-tour` and the popup of `lr-tree-select` are translucent on pages without a Lyra theme stylesheet. To keep them opaque, set `data-lr-surface="solid"` on the element itself or call `setLyraStyle({ surface: 'solid' })`. To use the attribute on an ancestor, load `theme.css`, `theme-core.css` or `surfaces/glass.css`.
  - Under the reduced-motion setting of the operating system, and on an element with `data-lr-motion="reduce"`, the parts of every element have no transition at all. A `::part()` transition of your own has no effect there, and `transitionend` does not fire; do not wait for it.
  - `lyra-ui-migrate` no longer renames `<wa-dialog>`, `<wa-drawer>`, `<wa-lightbox>`, `<wa-tag-input>`, `<wa-video-playlist>`, `<wa-mutation-observer>` and `<sl-mutation-observer>`. It reports them, because a `wa-hide` guard must move to `lr-close-request` by hand (and the last four have frozen arrays or empty-selection change events). `<wa-lightbox-item>` waits for its parent: rename the lightbox, its import and its events, then run the tool again. The same now holds for the items of an accordion, breadcrumb, carousel, toast, tree or radio group that you rename by hand; before, the tool renamed only the items, and neither library renders such mixed markup.
  - `lr-input`, `lr-combobox`, `lr-date-input`, `lr-time-input`, `lr-tree-select`, `lr-color-picker` and `lr-tab-group`: a property set from code no longer writes the old attribute name. The first five reflect `with-clear`, not `clearable`; color-picker reflects `without-format-toggle`, not `no-format-toggle`; tab-group reflects `without-panels`, not `no-panels`. Change selectors such as `lr-input[clearable]`. An attribute you wrote yourself stays. Both names are one value now, so setting either to false turns the feature off.
  - `lr-combobox`: a selected tag is as high as its remove button, 36px and 44px on touch screens, so the buttons of neighboring tags no longer overlap. Leave room for a taller field when values are selected.
  - `lr-file-input`: when both `multiple` and `directory` become false, the next update silently keeps only the first file. Await `updateComplete` before reading `files`.
  - `lr-map`: a style whose `glyphs` or `font-faces` use a custom URL scheme, `data:` or `blob:` no longer loads those label fonts, and the labels do not appear; a development warning names the setting. If a `dataLayers` entry has a `label` and the style has no other font source, the whole map fails to initialize. Serve the fonts over HTTP(S), or remove the `label`.
  - `lr-openapi-viewer`: links in the descriptions of a `spec` or `src` document dispatch the cancelable `lr-link-activate` and no longer open by themselves. `links="native"` opens them in a new tab, as before. Images in descriptions are not shown, and no option brings them back.
  - `lr-document-viewer`: links in the output of a custom renderer work only for HTTP(S), `mailto:`, a plain `#fragment` and a same-origin `blob:` with `download`. HTTP(S) links dispatch `lr-link-activate`, also those with `download`, which the browser followed before. `links="off"` blocks `mailto:` and `blob:` too.
  - `lr-spreadsheet-viewer`: `.xls` files that hold SYLK, DIF, RTF or dBASE data show the load error. Text and UTF-16 `.xls` files still open, within the row and cell limits.
  - `lr-tour`: the padding, the gap and the scrolling of the step panel moved from `::part(popover)` to the new `::part(popover-content)`. Set them there.
  - `lr-style-panel`: a panel in another document, such as an iframe or a popup, styles only that document and saves nothing.
  - `lr-transcript-feed`: from 201 entries on, only the rows near the visible area are in the DOM; the limit was 1000. Browser search and code that looks up rows find only those.
  - `lr-phone-input` and `lr-date-time-input`: the message for an invalid value uses the string keys `phoneInputInvalid` and `dateTimeInputInvalid` (default English texts changed to "Enter a valid phone number.", also the new `invalidText` default on `lr-phone-input`, and "Enter a valid date and time."). A translation or override of `valueInvalid` no longer reaches them. `lr-json-schema-viewer` now reads omitted-keywords text from `schemaViewerOmittedKeywords` instead of `schemaViewerIssueInfo`.
  - `lr-app-rail-item`: while a current item is pressed, `--lr-app-rail-item-active-color` now wins over `--lr-app-rail-item-current-color`.
  - Locale messages: Norwegian `no` is now the same language tag as `nb`, also with a region. Messages registered for both become one catalog, the last write wins, and `createLocaleLoader()` throws when it gets both. Merge them under `nb`, or keep the second set under a tag such as `nb-x-general`.
  - `lr-gauge` with the neutral variant, and neutral highlights in `lr-svg-viewer` and `lr-document-preview`, are grey instead of the brand color in the default look: they use `--lr-color-neutral-on-normal` (gauge) and `--lr-color-neutral-border-normal` (highlights). To get the old look back, set `--lr-gauge-neutral-fill`, `--lr-svg-viewer-highlight-neutral-color` and `--lr-document-preview-highlight-neutral-color` to `var(--lr-color-neutral)`.
  - `createScopedRegistry()`: a library component whose template needs an `lr-*` element that the registry lacks no longer throws while it renders. It renders without that element and names it once with `console.error`, so tests that wait for the exception must look for that message. Add the missing class to the registry, or later with `define()`; components on the page then use it. Your own templates and `createElement()` still throw. In a scoped registry, `lr-alert.toast()` requires `lr-toast` in that scope and `createDiagramFenceRenderer()` requires `lr-diagram-viewer` (neither registers globally any more). In a scope from `loadScopedRegistry()`, `createElement()` narrows its TypeScript return type to the tag's class when imported; declare variables reused across tags as `LyraElement`.
  - TypeScript: `appearance` of `lr-callout` has the type of what it returns, `undefined` while it is unset. Code that reads it into a variable without `undefined` needs a default or a check.
  - `lr-pptx-viewer`: SVG pictures in a presentation now require the optional `dompurify` peer. Without it, a placeholder is shown instead. Install `dompurify` (and list it in `optionalPeers` with the autoloader) if your presentations include SVG pictures.
  - `lr-email-viewer`: `detail.blob.type` in `lr-attachment-open` is now `application/octet-stream` for everything except raster images, audio and video. Read `detail.attachment.mimeType` instead to identify the attachment type.
  - `lr-ebook-viewer`: SVG pictures in a book now load from `data:` URLs. If your page sets a Content Security Policy, allow `data:` in `img-src`.
  - `lr-docx-viewer`: document size limits now apply to the converted document too, and an embedded Mammoth style map inside a `.docx` file is no longer applied. The viewer has no option for a style map: if you rely on one, convert the file yourself and show the HTML in `lr-html-viewer`. Offer the original file when a converted document exceeds the limit.
  - `lr-pdf-viewer`: images above 160,000,000 pixels are omitted from the page, and images above 67,108,864 pixels are scaled down. Offer a download of the original PDF if readers need full-resolution scans.
  - `lr-sparkline`: with `fill-style="gradient"`, `::part(fill)` is now a `<g>` wrapper instead of the area `<path>`. A plain CSS `fill` rule on `::part(fill)` no longer colors gradient areas. Set `--lr-sparkline-fill-color` (or `--fill-color`) instead.
  - `lr-stream-status` and `lr-message-parts`: `::part(resume)` now styles only the button, not the wrapper element around it. Move margin and placement rules for the wrapper to the new `::part(resume-host)`.
  - `lr-step` and `lr-stepper`: when both prefixed and unprefixed custom properties are set, the prefixed tokens (`--lr-stepper-marker-size`, `--lr-stepper-connector-*`, `--lr-stepper-step-gap`, `--lr-step-pulse-color`) now win. Set the prefixed token directly, or remove the conflicting prefixed value where you want an unprefixed one to apply.
  - `lr-chip`: a toggleable or removable chip whose `--lr-chip-height` is below `--lr-icon-button-size` now adds vertical margin for its hit target: together the difference between the two sizes, 12px (20px on touch) for a 24px chip. Lower `--lr-icon-button-size` alongside `--lr-chip-height` under `@media (pointer: fine)` to keep dense mouse rows.
  - `lr-budget-meter`: `frame="plain"` no longer has padding. Set `padding: var(--lr-space-s)` on `lr-budget-meter[frame='plain']::part(base)` to restore the earlier spacing (`var(--lr-space-xs)` for `size="s"` and smaller).
  - `lr-style-panel`: custom controls in `slot="end"` of `layout="launcher"` no longer get a built-in fallback for `--lr-icon-button-size-scope`. Set `--lr-style-panel-launcher-size` or supply your own fallback where the slotted control reads that token.
  - `lr-tree-select`, `lr-transfer-list`, `lr-key-value-input` and `lr-search-query-input`: the deprecated `error-text` slot is now hidden whenever the `error` slot has content, instead of rendering both together. Move all slotted error content into `slot="error"`.
  - `lr-filter-bar`: relayed `focus` and `blur` events from controls inside the bar no longer leave the element. Listen for `focusin` and `focusout` instead.
  - `lr-model-settings-panel`: clamping a programmatic `temperature` write no longer emits `lr-change`. Await `updateComplete` and read `temperature` before storing the value.
  - `lr-comment-thread`: disabling the thread, making it readonly, or (for Resolve) clearing `allowResolve` inside an `lr-thread-resolve-request` listener now aborts the resolution. Move saving-state updates to `lr-thread-resolve`.
  - `lr-otp-input`: rewriting `value` inside an `input` or `lr-input` listener no longer fires `lr-complete` or submits the form. Trigger completion or form submission yourself after rewriting `value`.
  - `lr-checkbox`, `lr-switch`, `lr-toggle`, `lr-radio` and `lr-radio-button`: changing `value` inside an `lr-change-request` listener now drops the user's choice. Wait for `lr-change` before updating `value`.
  - `lr-popover`, `lr-dropdown`, `lr-tooltip` and `lr-context-menu`: disabling the element in an `lr-show` listener stops it from opening, and `lr-hide` is no longer cancelable while it is disabled. Do not rely on `preventDefault()` on `lr-hide` to hold a disabled overlay open.
  - `lr-split-panel`: a divider position written by an `lr-resize` or `lr-reposition` listener is no longer saved to `storage-key` or reported by `lr-resize-change` or `lr-reset`. Persist and handle that overridden position in your listener.
  - `lr-claim-evidence`: unselected claims now render at most 20 citations initially and up to 500 when selected or expanded. Read your own data instead of querying rendered citations in the DOM.
  - `lr-tree-select`: rows are no longer rendered while the popup is closed. Open the popup before querying rendered rows, or read your own data instead.
  - `lr-chat-viewport`: a slotted `lr-virtual-list` with keys now keeps its reading position automatically when older rows are prepended while `follow` is off. Remove code that manually adjusts `scrollTop` after loading older messages.
  - `lr-data-grid`: a paste exceeding 1,000,000 characters or 100,000 cells is now refused as a whole with a notice instead of pasting a truncated prefix. Split larger pastes or import bulk data through code.
  - `lr-log-viewer`: with `regex`, overly complex bounded-repeat patterns and searches exceeding one second now fall back to plain-text search with the invalid-pattern notice. Simplify complex patterns or narrow the log set before searching.
  - `lr-tool-param-form`: submissions exceeding 50,000 entries (including schema defaults) now fail validation instead of submitting truncated data. Keep form payloads within 50,000 entries.
  - `lr-tool-param-form`: when a top-level property name collides with a nested path (such as `a.b` beside `b` inside `a`), the nested error key now uses JSON path notation (`'["a","b"]'`). Read colliding nested errors by their JSON path key.
  - `lr-tool-param-form`: a schema `pattern` with a named backreference (`\k<name>`) is now refused and its field fails validation, as one with a numbered backreference (`\1`) already did. Validate such a rule in your own application code.
  - `lr-highlight-layer`: `items` now enforces an aggregate 50,000-value limit in addition to item and per-item rectangle limits, setting `itemsTruncated` to `true` when truncated. Check `itemsTruncated` and page or filter dense highlight sets.
  - `lr-markdown`, `lr-markdown-core`, `lr-streaming-text` and `lr-streaming-text-core`: with `math`, a `$` directly after a digit or a cased letter no longer starts a formula. Add a space before `$` (for example `Let $x$`) where a formula follows text or digits.
  - `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`: a pending `scrollToAnchor()` call now resolves `false` if you replace the document afterward. Assign the new file or data before calling `scrollToAnchor()`.
  - `lr-lite-chart`: on a canvas plot with multiple series, `ArrowUp` and `ArrowDown` now move between series instead of categories. Use `ArrowLeft` and `ArrowRight` for categories, and update keyboard tests or help text.
  - `lr-stepper`: a clickable `<lr-step aria-hidden="true">` no longer renders `::part(button)` or `:state(clickable)` and ignores clicks. Remove `aria-hidden="true"` from interactive steps, or use `hidden` to omit a step.
  - `FormErrorSummaryController`: `onChange` for a form reset now runs just after `form.reset()` returns instead of synchronously inside the reset event. Read `controller.errors` directly if you need the cleared state in the same call stack.
  - TypeScript (`lr-data-grid` event construction): constructing `lr-sort-request` or `lr-sort-change` now requires `phase`, `sortKey` and `sortDir`, constructing `lr-cell-edit-request` or `lr-cell-edit` requires `columnKey`, and `DataGridRequest` requires `query`. Pass those fields in code or test fixtures that build these objects (listeners need no change).
  - TypeScript (renamed event detail fields): constructing `lr-filter-change`, `lr-query-change` or `lr-search` (`lr-table`, `lr-document-library`, `lr-thread-list`, `lr-search-query-input`), `lr-selection-change` (`lr-bar-list`), `lr-tab-show` (`lr-entity-dossier`) or `lr-tab-change` (`lr-knowledge-base-admin`) now requires `query`, `selectedKey`, `name` or `value` beside the deprecated field. Pass both fields when constructing these events in TypeScript (listeners need no change).
  - Built-in English count and unit strings changed across components (for example "Pending approvals: 1" instead of "1 pending approvals", `"{hue}°"` instead of `"{hue} degrees"`, and `"{value} px"` instead of `"{value} pixels"`). Update tests that compare exact English strings.
  - `llms/shared.md` is now an index linking to the full topic guides under `llms/shared/*.md`, while existing anchors still work. Update tools or scripts that read full guide text from `llms/shared.md` to read `llms/shared/*.md`.
- f7043d6: Charts and tree items behave as documented in more cases.

  - The type `LyraBoxPlotPointDetail` is gone together with `lr-point-activate`. Type an `lr-datum-activate` listener of `lr-box-plot` with `LyraBoxPlotEventMap['lr-datum-activate']`.
  - `lr-scatter-chart` no longer fails when you remove `color-label`. The localized name comes back.
  - `lr-lite-chart` keeps what an `lr-zoom-request` listener changes. If the listener replaces `xRange`, the type or the data, or removes the chart, the proposed window is dropped and `lr-zoom` does not fire.
  - The overview strip of `lr-lite-chart` follows `reverse-categories`: the sparkline, the window, dragging and the arrow keys match the plot.
  - `snapshotPng()` of `lr-lite-chart` keeps canvas marks on their axes when you ask for another aspect ratio.
  - A scatter `lr-lite-chart` no longer handles Escape or `resetZoom()` as a zoom reset.
  - `lr-chart` with `zoomable` or `data-labels` stays correct while `appendData()` streams with `maxPoints`: a zoom completes, and new points get their labels.
  - `lr-chart-3d` with `engine="webgl"` fits the scene to the real size of the chart when it opens.
  - `ChartHit` and `RuntimeChart` can be imported from the class module of `lr-chart`.
  - A server-rendered `lr-tree-item` inside another component, such as a card in the label of an outer item, stays visible.
- f7043d6: Fixes in `lr-data-grid`, `lr-document-library` and elements with a page source.

  Change that can need an edit in your application:

  - `lr-data-grid`: groups whose value or column id contains `:` or `\`, and groups of symbols, have new keys in `expandedRowKeys` and `getState()`. Two different groups could share one key and opened together. Drop such saved keys; all others still match.

  Fixes:

  - `lr-data-grid`: `updateCells()` writes to the row it patched, also when `rowKey` changes right after, when two rows share a key, after `requestUpdate()` and after a reconnect. The change was lost or reached another row.
  - `lr-data-grid`: after `updateCells()`, other cells of the row that read the patched field are up to date: computed values, `cellAlign`, `cellTitle`, formatters, the row class, footers and the sort order.
  - `lr-data-grid`: `updateCells()` skips nested tree rows, which it never could write, and no longer counts them.
  - `lr-data-grid`: `copySelectedRows()` copies nothing and returns 0 when all selected rows are on other server pages. It copied the whole loaded page.
  - `lr-document-library`: a checkbox that would select more than 10,000 documents stays unchecked and says why. In a library with a provider the loaded rows were replaced by an error.
  - Elements with a page source, such as `lr-document-library`, `lr-knowledge-base` and `lr-eval-dataset`: a request that is rejected without a reason shows the error and the retry button. It looked like an empty result.
- f7043d6: - `lr-pivot-table` no longer reads plain values that a record inherits from its prototype. Copy them into the record or set an `accessor` on the field. Class getters are still read.
  - `LyraLogFilterChangeDetail` of `lr-log-viewer` requires `query` beside the deprecated `search`. TypeScript code that builds this detail, such as a test fixture, passes both. Listeners need no change.
- f7043d6: - `lr-animation`: an exit with "Up" or "Down" in its name, such as `fadeOutUp`, `bounceOutDown` or `slideOutUp`, leaves in the direction that it names. Before, it left the opposite way. To keep the earlier movement, use the name with the other word.
  - `lr-heatmap`: `cellGapX`, `cellGapY` and `cellRadius` are `undefined` until you set them, instead of 1, 1 and 0, and `undefined` or a removed attribute unsets them again. An unset gap is painted as before. Read `heatmap.cellGapX ?? 1` where you calculate with it.
  - `lr-heatmap`: with `row-label-width="auto"` or `col-label-height="auto"` and only blank labels, no space is kept for the labels. It was at least 60px wide or 20px high.
  - `lr-heatmap`: with `matrixSource`, the keyboard cursor stays visible on a selected cell, and cells without data have a border in forced colors.
- f7043d6: - `lr-agent-workspace`, `lr-condition-builder`, `lr-graph-query-builder`, `lr-rubric-form` and `lr-style-panel`: relayed `focus` and `blur` events of the elements inside stay inside; use `focusin` and `focusout`. `lr-retrieval-results` does the same with `focus`, `blur` and `lr-invalid` of its row checkboxes, and `lr-model-settings-panel` with `lr-filter`, `lr-clear` and `lr-invalid` of its model picker.
  - `lr-pagination`: `focus` and `blur` fire only when the focus enters or leaves the pager, no longer when it moves between two of its controls.
  - `lr-attachment-trigger`: the menu, with `::part(menu)`, is rendered at its first opening.
  - `lr-graph-query-builder`: the fields are inside the new `::part(form-control)`, so a `gap` or a layout on `::part(base)` no longer reaches them. A type filter without options and without selected types is not rendered.
- 1ba831c: - **Breaking:** `lr-dialog` and `lr-drawer` no longer register `lr-icon-button`. Import `@aceshooting/lyra-ui/components/lr-icon-button.js` where you use that element.
  - **Breaking:** the close button of `lr-dialog` and `lr-drawer` is one native `<button>`. It carries the parts `close-button`, `close-button__base`, `close-button-control` and `close-button__button`, so a rule that styled the wrapper and the control apart now reaches the same element. Its size, its colors and the `--lr-dialog-close-*`, `--lr-drawer-close-*` and `--lr-icon-button-*` tokens work as before.
  - **Breaking:** while a dialog, drawer or other modal surface is open, the page is locked with `overflow: hidden` on `<body>` when `<html>` has `overflow: visible` and no scrollbar width has to be compensated for. Before, it was always on `<html>`. Code that reads `document.documentElement.style.overflow` to detect the lock should also read `document.body`. Opening and closing a dialog takes about half the style work.
  - An input, a checkbox or a dialog with `aria-describedby` loads the code that forwards the description when the first one appears on the page, and renders once it is there.
  - `lr-button` no longer writes its unset boolean attributes while it mounts.
  - In 23 components with native fields, including `lr-table`, `lr-pagination`, `lr-date-picker` and `lr-tool-select-dialog`, the code that preserves text and choices entered before hydration loads only on server-rendered pages. Edited fields keep the latest change even if that code fails to load.
- 1bf2fa5: - **Breaking:** `lr-log-viewer`: with `regex`, a search pattern may now hold one open-ended quantifier (`+`, `*` or `{n,}`) instead of three, because several of them can freeze the page on a long line. A pattern over the limit shows the invalid-pattern notice and is searched as plain text. Bound the others: write `user=\w{1,40} status=\d+` instead of `user=\w+ status=\d+`. Check saved searches too.
- 1067af1: - `lr-color-picker` and `lr-tree-select`: `preventDefault()` on `lr-hide` no longer keeps a popup open that has to close. For both, that is a popup that could not be placed, or a control that is disabled or readonly; on `lr-tree-select`, removing it from the document forces it closed too. A closing by the user can still be canceled.
  - `lr-command-palette`: `lr-hide` fires after the close, as in the dialogs. A listener finds `open` false and `query` empty; read `query` in `lr-close-request`.
  - `lr-command-palette`: an open palette that is removed from the page closes and fires `lr-hide` and `lr-close` with the new reason `'unmount'`. It stayed open before and was open again when you put it back. Moving it within one task still keeps it open. The type `LyraCommandPaletteCloseReason` has the new value too: add it to a `switch` or a record that handles every reason.
  - `lr-phone-input`: the default message for an invalid number, also the default of `invalidText`, is "Enter a valid phone number." instead of "The value is invalid." `lr-date-time-input` says "Enter a valid date and time." Update tests that compare the text.
- f7043d6: - In forced colors, hovering and pressing a button shows an outline in the shared agent actions (for example in `lr-agent-run` and `lr-commit-card`), `lr-json-schema-viewer`, `lr-docx-viewer`, `lr-highlight-layer`, `lr-openapi-viewer`, `lr-page-rail`, `lr-pdf-viewer`, `lr-xml-viewer`, `lr-trace-tree` and the rows of every component with a `treeSource`.
  - In forced colors, disabled buttons and fields of `lr-pdf-viewer`, `lr-openapi-viewer`, `lr-tool-param-form`, `lr-entity-chip` and `lr-embedding-explorer` use the gray of the system without extra dimming. A disabled current row of a `treeSource` in `lr-trace-tree` and `lr-span-waterfall` no longer looks enabled, and the focus ring of the current row stays visible.
  - `lr-notebook-viewer`: in forced colors the active highlight has a thicker outline than the others.
  - `lr-pdf-viewer`: the chosen annotation tool changes its fill under the pointer.
  - `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`: the button of a highlighted cell no longer reaches past its column.
  - `lr-ingestion-queue`: `--lr-ingestion-queue-max-height` no longer cuts a virtualized list, as documented. Set `--lr-virtual-list-height` on `::part(list)` for that one.
  - `lr-xml-viewer`: `lr-render-error` also fires when the code for `treeSource` cannot be loaded.
  - `lr-progress-bar` and `lr-progress-ring`: an invalid `size` becomes `m`, and a `<form>` in an unrelated slot (even with fields named like DOM properties) no longer contributes to the bar's accessible name.
- f7043d6: Types that promised too much. `LANGUAGE_TO_COUNTRY` is a `Partial<Record<string, string>>`, because a language without an entry reads as `undefined`; use `languageToCountry(tag)` or test the value. `target` of `LyraDropZoneFilesEvent` is `EventTarget | null`, because the `lr-files` event of a file control inside the zone reaches the same listener; read `event.currentTarget` in the listener, or keep a reference to the zone.

  Fixes:

  - `lr-image-editor`: a document with more than 1,000 shapes no longer loses the rest, redactions included, when you assign `annotations`. A list of more than 100,000 shapes throws a `RangeError`.
  - `lr-image-editor`: a redaction or other shape that you left unfinished disappears from the preview when its tool is removed or the crop box, the split comparison or another preview canvas takes over, so the preview no longer shows a box that the export lacks. The Export button finishes a shape started with the keyboard.
  - `lr-image-editor` names its preview while the crop box makes it focusable, also with `alt=""`.
  - `lr-file-input` rejects the files of a selection past the 10,000 it can hold, instead of reporting them as accepted and leaving them out of the form.
  - `lr-file-input` and `lr-attachment-trigger` no longer let the `input` event of the native file picker out.
  - `lr-lightbox`: `lr-index-change` and `lr-item-change` name the same slide when a listener changes `index`; an edited caption or a lower `max-zoom` no longer leaves the zoom button out of step; and caption text that is edited in place is shown.
  - `lr-image-viewer` shows TIFF pages with separate CMYK or grayscale planes in their real colours, and the keyboard no longer finishes a region that the pointer is still drawing.
  - `lr-file-icon` and `getFileTypeMetadata()` recognize a MIME type with a space before its parameters.
- c0c3bf7: **Breaking:** the native `input` and `change` events of `lr-known-date` no longer carry a `detail` of their own, like those of every other field. Before: `field.addEventListener('change', (event) => save(event.detail.value))`. After: `field.addEventListener('lr-change', (event) => save(event.detail.value))`, or read `field.value` in the native listener.
- f7043d6: - In `lr-filter-bar`, use a string array for `defaultValue` on a `checkbox-menu` or a multiple `combobox`. Use a string for `text`, `select`, `date`, `date-range` and a single-value `combobox`. The wrong shape is a type error and is ignored. Previously, `reset()` could store a value the control could not show. Use `defaultValue: 'x'` instead of `['x']` for a text filter. The `chip` and `custom` types still accept a string, a string array or a boolean.
  - `lr-filter-bar`: `filters` reads as `readonly LyraFilterBarFilterDefinition[]`, no longer as the type of the assigned tuple, because invalid and repeated definitions are left out and the array is frozen. Find a definition by its `filterId`. In `LyraFilterBarValueFor`, a `combobox` whose `multiple` is a `boolean` variable gives `string | readonly string[]`; narrow it with `typeof value === 'string'`.
  - `LyraFilterBarComboboxDefinition` is a union. Use an intersection to add fields in place of extending or merging the interface. When setting a default, branch on a dynamic `multiple` flag so each definition has the matching default.
  - `lr-filter-bar`: a callback of a replaced custom filter no longer changes a pending edit of the new one.
  - `computeMasonryLayout()` places every height of a dense array and stops only at 10,000 missing entries. It reads own data fields of a plain object, so a class instance gives an empty layout; pass a plain copy.
  - `lr-dock-panel`: when you replace `lr-resize-input` with `lr-resize`, ignore events from elements inside the panel, for example with `event.target === panel`; an `lr-split-panel` there fires `lr-resize` with another detail.
  - An inline `lr-responsive-panel` that closes with focus inside returns focus to its opener. Move focus before closing to send it elsewhere.
  - `lr-menubar-item` and `lr-menu-item` attach a menu that is defined later in a scoped registry, and a definition of another library copy no longer locks the page.
  - `lr-menu`: choosing a radio item looks at the items that are in the menu at that moment, so a radio that a listener moved to another menu keeps its state, and a radio item with a submenu keeps its choice for later.
  - `lr-drilldown-panel` also shows the property limit when none of the first 128 properties of an entity is usable.
- 1ba831c: Markdown renders while it streams. `streamingRender` (`streaming-render`) of `lr-markdown`,
  `lr-markdown-core`, `lr-streaming-text`, `lr-streaming-text-core`, `lr-message-parts` and
  `lr-agent-workspace` now defaults to `progressive`; set `streaming-render="plain"` to keep the source as plain
  text until streaming ends.

  Progressive rendering itself is better:

  - the unfinished end of the text renders as Markdown instead of raw source, with lists, tables,
    emphasis, links and HTML that are not closed yet, and passes the same sanitizer;
  - a block keeps its elements, selection and focus when it settles, when its code is highlighted and
    when later text arrives;
  - an open code block already has its language label and copy button with `code-block-header`.

  The `streaming-tail` part now appears only while the end of a stream can only show as text.

  `lr-chat-viewport` follows growing content with one layout per frame instead of two.
- 6e1c5ac: - **Breaking:** a property set from code no longer writes the attribute of its old name; only the new name is reflected. An attribute that you write yourself stays. Change CSS selectors and `hasAttribute()` checks that use an old name:
    - `lr-sheet`: `modal`, `dismissible` and `show-handle` (now `non-modal`, `without-dismiss` and `without-handle`, with the opposite meaning).
    - `lr-dialog`, `lr-drawer` and `lr-app-rail`: `without-close-button` (now `without-close`).
    - `lr-action-bar`: `escape-clears` (now `without-escape-clears`, with the opposite meaning).
    - `lr-chat-message`: `announce-status` (now `without-announcements`, opposite); `lr-comment-thread`: `allow-reply` (now `without-reply`, opposite).
    - `lr-key-value-input` and `lr-transfer-list`: `allow-reorder` (now `reorderable`).
    - `lr-calendar`: `show-week-numbers` (now `with-week-numbers`); `lr-flame-graph` and `lr-waterfall-chart`: `show-table` (now `with-data-table`); `lr-waterfall-chart`: `show-values` and `show-connectors` (now `without-values` and `without-connectors`, opposite).
    - `lr-editable`: `show-controls` (now `with-controls`) and `select-on-focus` (now `without-select-on-focus`, opposite).
    - `lr-diagram-viewer`: `show-source` (now `with-source`); `lr-pptx-viewer`: `show-notes` (now `with-notes`).
    - `lr-pagination`: `hide-single-page` (now `without-single-page`); `lr-page`: `disable-navigation-toggle` (now `without-navigation-toggle`).
    - `lr-image-editor`: `density` (now `size`); `lr-sparkline`: `appearance` (now `fill-style`); `lr-bar-list`: `selected` (now `selected-key`).
    - `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input`: `clearable` (now `with-clear`); `lr-number-input`: `without-spin-buttons` (now `with-native-spin-buttons`, opposite).
  - `without-copy-button` on `lr-code-block`, `lr-code-block-core`, `lr-commit-card`, `lr-env-list`, `lr-stack-trace` and `lr-terminal`, and `hide-restore` on `lr-artifact-panel`, still follow the state of an element that uses the old property or attribute. Selectors for them keep working until the old names are removed; an element that uses only `without-copy` or `without-restore` does not get them. The same holds for `show-counts` on `lr-transfer-list`, `show-toolbar` on `lr-diagram-viewer` and `display-value` on `lr-barcode` beside `without-counts`, `without-toolbar` and `without-value-text`.
- 7557714: Breaking change: after `removeAttribute()`, a property of the type `string` is its default again, and no longer `null`. So `el.label` reads `''` and `el.headingLevel` its declared level. The sizes that take a number or a CSS length do the same: `width` and `height` of `lr-graph` and `lr-knowledge-graph-explorer`, `height` and `max-height` of `lr-mcp-app`, `gap` and `row-height` of `lr-dashboard-grid`, `thumb-width` of `lr-page-rail`, and both breakpoints of `lr-multi-split`. Code that compares such a property with `null` to see whether the attribute is there must use `!el.hasAttribute('label')`: `el.label === ''` is also true with `label=""`. An optional property (`string | undefined`, or an optional set of words such as `target` of `lr-breadcrumb-item`) reads `undefined`, as before the attribute was set. This holds for `label` where it is optional: compare with `undefined`, or test with `el.label == null` if the code must also run with 38. In many form controls and dialogs `label` reads `''` instead. Properties that also accept `null` keep reading `null`, such as `label` of `lr-avatar`; `label` of `lr-kanban` and `lr-pivot-table` reads `undefined`. So do `min`, `max` and `step` of `lr-input`, while a removed `step` of `lr-number-input` reads 1.

  Removing the `hotkey` attribute of `lr-command-palette` no longer switches its keyboard shortcut off, but restores `mod+k`. Set `hotkey=""` to switch it off.

  Two components work again after such a removal: `lr-button` without its `formaction`, `formenctype`, `formmethod` or `formtarget` submits as the form says (a `null` value counts as not set too), and `lr-scatter-chart` with a color scale renders without `color-label`.

  `lr-search-query-input` switches `spellcheck` and `autocorrect` off again when their attributes are removed.
- bd68798: - **Breaking:** `lr-code-block`, `lr-code-block-core` (`highlights`), `lr-code-editor` (`diagnostics`), `lr-highlight-layer` (`items`) and `lr-drilldown-panel` (`path`, `types`) ignore an array they have already taken in. If you change such an array in place and assign it again, nothing renders: assign a new array instead. Most other collection properties already work this way.
  - **Breaking:** changing `max-rows`, `max-columns` or `max-bytes` on `lr-csv-viewer`, `lr-spreadsheet-viewer` and `lr-dataset-viewer`, `max-contacts` on `lr-contact-viewer` or `max-events` on `lr-calendar-viewer` applies the limit to the file already loaded, with no new request. If you changed a limit to download the file again, assign a different `src` instead. A file that was refused as too large is still requested again.
  - Popups are placed once per opening, and showing a placed popup no longer renders its component again. This covers select, combobox, tree select, date and time inputs, search query input, popover and tooltip.
  - Charts draw once when they mount, after all the plugins they need have loaded. This lets the Chart.js entrance animation finish on `lr-chart`, its typed variants and `lr-histogram`.
  - Menus, menu bars and labels read far fewer styles to find accessible names and visibility. The names are unchanged.
  - Select, combobox, dropdown and chip group render once when they mount. A combobox does not render when its value is set to an equal list.
  - Text fields do not render when `autocorrect` is set to the value it has. Viewers do not render for a resize that changes nothing visible, and a video without a panorama does not render for panorama state.
  - An unchanged validation state is not handed to the browser again. A custom error that is already set on `lr-checkbox-group` does not render it again.
  - `lr-image-viewer` no longer dispatches `lr-load` after it was removed from the document. It dispatches it once it is back in the document.
- f7043d6: Breaking change in the types: `LyraMessagePartsEventMap` no longer has the key `lr-error`, which it took over from the Markdown event map. For a failed copy use `lr-copy-error`, whose detail has the text, the reason and the error, where `lr-error` had null.

  Fixes in the conversation components:

  - `lr-prompt-input`: typing in a field that you slot into `toolbar`, `start`, `chips` or `end` no longer overwrites the unsent prompt or submits it. The events of such a field now reach your listeners as its own, so check `event.target` when you listen for `lr-input` or `input` on the prompt.
  - `lr-prompt-input`: `setRangeText()` and the selection methods work on a `value` that you set just before.
  - `lr-prompt-input` and `lr-chat-composer`: when a listener for the native `input` or `change` event replaces the value, the value stays and `lr-input` or `lr-change` still reports the text of the user.
  - `lr-message-actions`: a failed copy no longer sends `lr-error` to capturing listeners either, and settling feedback returns false while the feedback control is still loading.
  - `lr-message-feedback`: with `keep-comment`, removing a rating without a panel clears the kept comment and reasons.
  - In `lr-markdown` and `lr-markdown-core`, a failed download of the code header module triggers `lr-render-error` once per stream. A fence shows its code while a replacement renderer is pending, and changing an object from `getHeadingTree()` no longer affects navigation.
- f7043d6: - **`lr-dropdown trigger="manual"` no longer opens with ArrowDown or ArrowUp.** `manual` now refuses every interaction, as the guide says and as clicks already did. Before: the arrow keys opened the menu. After: call `show()` from your own `keydown` listener to keep them. Reason: an application that decides itself when a menu opens could not prevent it.
  - `lr-popover` and `lr-dropdown` close on a press inside a form with a field named `hasAttribute`, and popovers, tooltips and their positioning accept a form with fields named like other DOM members as anchor, owner or boundary.
  - `lr-popover`, `lr-dropdown` and `lr-tooltip`: a write of `open` in a `lr-show` or `lr-hide` listener counts before the first render too, also together with `preventDefault()`. `hide(options)` uses the options as they were at the call.
  - `lr-popover`: Escape returns the focus also from a control inside the anchor, such as the button in an `lr-button`, or inside `interactionBoundary`. Focus inside the trigger stays there unless you set `returnFocusTo`. A shared `trigger="hover-card"` popover opens when `forElement` moves to an element that has keyboard focus.
  - `lr-tooltip`: setting or removing an empty `aria-label` updates the name or description of the trigger, content that is defined later names it too, and `full-width-trigger` stretches a trigger in the default slot.
  - `lr-dropdown` opens with the arrow keys when `lr-menu` is not defined yet.
  - A dialog or popup below an open tooltip or preview of `lr-usage-badge`, `lr-tool-call-chip`, `lr-app-rail-item`, `lr-bar-list`, `lr-citation-badge` or `lr-entity-chip` returns the focus when it closes.
  - `place()` keeps the options it was called with when you change or reuse the object.
  - An `anchor` that you assign to a document viewer just before you remove it waits until the viewer is in the page again. Before, it searched for five seconds and reported a result.
  - `lr-neighbor-list` and `lr-graph` no longer shift a clipped axis when they reveal an item.
  - Scrolling glass surfaces that were first shown with the solid surface get their blur after a switch to glass.
  - In forced colors, a disabled selected option of `lr-select` is no longer painted as an active selection, and the focus ring of a hovered `lr-popover` close button stays visible.
- f7043d6: Fixes in `lr-select`, `lr-combobox`, `lr-date-picker` and `lr-date-input`.

  Change that can need an edit in your application:

  - TypeScript code that constructs an `lr-filter` event for `lr-combobox` passes `{ query, value }` in its detail, and `{ query, searchTerm }` for the `lr-search-change` of `lr-data-grid`. Listeners need no change.

  Fixes:

  - `lr-select` and `lr-combobox`: the promise of `show()` or `hide()` called before the first render resolves. It stayed pending.
  - `lr-combobox multiple`: a selected empty value is submitted as soon as an option or source row with that value arrives, and no longer after it leaves.
  - `lr-combobox`: `.defaultValue` bound before `.multiple` in a template keeps all its values, as in `lr-select`.
  - `lr-date-picker`: `min-range` and `max-range` no longer disable days after a finished range without an end, such as `2026-03-16/`.
  - `lr-date-picker`: editing a time of such a range keeps its open end and fires `change`.
  - `lr-date-picker`: a preset button applies only the preset that it shows, not one that replaced it before the next render.
  - `lr-date-input`: `appliedPreset` is `undefined` after other code writes a different `value`.
  - `lr-date-input`: a value that your `input` listener writes while the calendar commits stays. The following `change` replaced it.
- 71d8b9e: Smaller fixes in charts, data views, conversations and dialogs.

  Changes that can need an edit in your application:

  - `lr-json-schema-viewer`: `JsonSchemaNode` now has the type of what the viewer already accepts. Every sub-schema (`properties`, `patternProperties`, `$defs`, `definitions`, `items`, `oneOf`, `anyOf`, `allOf`, `not`, `if`, `then`, `else`) can be a boolean, and `schema` can be set to `true` or `false`. TypeScript code that reads a sub-schema must handle a boolean.
  - `lr-chat-viewport`: with a slotted `lr-virtual-list`, a transcript with `unreadStartIndex` opens at its first unread row, as it already did without a virtual list. Leave `unreadStartIndex` unset to open at the end.
  - `lr-time-strip`: `--lr-time-strip-segment-separator` is drawn only between two segments that touch, no longer after the last one or before a gap.

  Fixes and additions:

  - `lr-dialog`, `lr-drawer` and the other surfaces that return focus: when the opener was removed while the surface was open, focus goes to the control that took its place, else to the nearest one around it. It was lost.
  - `lr-lite-chart`: on pie and doughnut charts a `formatter` receives `percentage` for the plot, the table and the spoken text too, not only for the legend.
  - `lr-agent-workspace`: new `fenceRenderers`, forwarded to the Markdown of every message.
  - `lr-data-grid`: `scrollToIndex()` called right after `--row-height` changed goes to the row you asked for. It stayed at the old position when rows had measured heights.
  - `lr-data-grid`: new column option `cellAlign(row)`, which aligns single cells in a column that mixes texts and numbers.
  - `lr-tree`: an expand or collapse that is in progress when the tree passes 500 nodes still sends its `lr-after-expand` or `lr-after-collapse`.
  - `lr-sparkline`: a `values` list that fails when it is read a second time no longer breaks rendering.
  - `lr-message-actions`: `lr-feedback-withdraw-request` is documented as cancelable, which it always was.
- df51b43: **Breaking:** `lr-spreadsheet-viewer` counts the cell references of `anchor`, `highlights` and `scrollToAnchor()` as the workbook does when it loads a file from `src`: `B6` is the workbook's B6. In a sheet whose table starts below or to the right of A1, they counted from the first used cell and marked another cell than the cited one. Migration: if you moved stored references to make up for this, store the workbook's own references again. References into `workbook` and `dataSource` input still count from their first row.
- f7043d6: Tables, timelines and lists behave as documented in more cases.

  - Many component properties that were accessors in the type declarations are fields. A subclass that overrides one with `get` and `set` no longer compiles; react to the change in `updated()` instead.
  - Code that builds `lr-table` events itself must pass the new detail fields: `columnId` and `finished` for `lr-column-resize`, `columnId` for `lr-column-resize-request`, `rowKey` and `columnId` for `lr-cell-edit`.
  - The filter of `lr-table` reads a nested value with `toJSON()` as JSON does, whatever the order of the row's fields.
  - When you reassign the same set of `selectedRowKeys` after changing `maxRows` or `maxSelected`, `lr-table` applies the new limits even if the smaller one stayed the same.
  - When keys of other pages already fill `maxRows`, `lr-table` keeps the row the user just selected or expanded.
  - A table inside a cell of another `lr-table` no longer takes over the background of the outer row, cell or header.
  - A horizontal `lr-timeline` with `scale="time"` and more than 128 items is as high as its tallest item.
  - An `lr-timeline-item` that moves to another time-scaled timeline and back gets its position again.
  - `--lr-timeline-gap`, `--lr-timeline-connector-gap` and the marker size and color properties of `lr-timeline-item` also work on the parts that use them, for example `::part(marker)`.
  - `lr-todo-list` shows its limit notice when all of the retained items are blank.
- 1ba831c: `lr-table` reuses row elements by default. When sorting, filtering or paging replaces rows, an entering row takes over the DOM of a leaving one, so far fewer elements are created.

  - A `<tr>` can therefore show another record later. Rows the user interacted with and rows returned by `rowElement()`, `cellElement()` or `expandedContentElement()` keep their own elements.
  - An `lr-table` whose body contains custom elements, images or other media behaves as before; `recycle-rows` still opts it in.
  - Set `without-row-reuse` when code changes elements inside native cells directly, or keeps rows it found with its own query.
- 1ba831c: Large data-driven trees mount only the rows near the viewport.

  `lr-tree` with more than 500 nodes in `data`, and `lr-file-tree` with a listing of more than 500 nodes, no longer create an element for every row. A tree of 5,000 open rows now needs about 2,500 DOM nodes instead of about 390,000. Keyboard navigation, selection, reordering, bulk operations, events and find-in-page still cover all rows.

  This affects code that queries, styles or observes every `lr-tree-item` of such a tree:

  - `querySelectorAll('lr-tree-item')` and a `MutationObserver` see only mounted rows. Use `selectedItems`, event details or your own data.
  - Rows are siblings: a branch item no longer contains its child rows, so a style or attribute on it does not reach them. `inert`, `hidden` and `aria-hidden` still exclude the subtree.
  - Events of a row that is not mounted come from the tree itself, with the same detail.
  - `select()`, `click()`, `expand()` and `collapse()` work on the item of a row that is not mounted, and a lazy row keeps its request there, also when the tree grows past 500 nodes while it loads. In an `lr-lazy-load` listener, check `item.loading` instead of `item.isConnected`.
  - Expanding and collapsing is not animated, and printing shows only the mounted rows.

  Set `without-windowing` on `lr-tree` or `lr-file-tree` to mount every row as before. Trees of up to 500 nodes and author-written `lr-tree-item` elements do not change.

  New: `lr-tree.revealNode(id)` opens the ancestors of a data row, scrolls to it and focuses it.
- f7043d6: `lr-document-viewer` now types the model and media details that its `lr-load` event already carries. Update exhaustive TypeScript handlers to handle `{ format }` for models and `{ duration, kind }` for audio and video.

  DOCX and PDF searches prioritize highlighting the active result. EPUB and PDF navigation no longer mixes results from different queries. Notebook search recognizes formatted words and character references, and a notebook assigned by a search reset listener stays visible.

  `lr-email-viewer` recipient limits account for groups separately from the sender. `lr-include` loads on first connection after `reload()` is called while disconnected. `lr-page-rail` waits until connected to track its viewer and accepts supplementary Unicode digits such as Adlam.

### Minor Changes

- 75896e6: - `lr-style-panel`: `openAccentPicker(anchor?)` opens the launcher's accent popover from code. With an anchor, such as the trigger of an overflow menu, the popover opens beside it and returns focus there, also while the panel itself is hidden. Calling it with a disconnected or non-visible anchor resolves to `false`, and the popover closes when its anchor or the panel leaves the document (`lr-hide` cannot be canceled when the anchor is removed).
  - The shine of a selected gemstone (`gemstoneSelectedGlyphStyles`, `lr-swatch-picker`, `accent-glow`) plays once and animates only opacity. It used to loop and repaint a filter on every frame. The halo stays as it was. Set `--lr-gemstone-selected-animation: lr-gemstone-selected-shine 1.8s infinite` to keep a loop for the automatic gemstone glyph.
- 9c637b4: `lr-activity-feed` entries can open in place. An entry takes `kind`, `status`, `durationMs`, `detail` and one level of `children`; `renderDetail` supplies rich content, `expandedEntryIds` holds the open entries and `lr-entry-toggle` reports a change by the user. `lr-tool-call-block` accepts `frame="plain"`, and its row then lines up with `lr-thinking-panel frame="plain"` and with these entries.
- 6dce7f5: `lr-budget-meter`: `frame="plain"` has no padding any more, so the bar lines up with the content around it. The new `without-status` leaves out the visible warning, reached and over-budget texts and keeps them in the meter's accessible description.
- 7951e38: `lr-chat-viewport` can be moved from code: `scrollToTop()` goes to the start of the transcript and `scrollToMessage()` to a message, given as an element, its id or its index. Both scroll only the transcript, never the page, work with a slotted `lr-virtual-list`, and release `follow` (`scrollToMessage()` returns `false` and keeps `follow` active when the target cannot be found).
- 4532d38: `lr-code-block`, `lr-markdown` and `lr-code-editor` highlight most languages with JavaScript instead of WebAssembly.

  Like `lr-code-block-core`, these components use Shiki's JavaScript regex engine by default. Languages using that engine work under a Content Security Policy without `'wasm-unsafe-eval'`. `agda`, `emacs-lisp` and `verse` keep Shiki's WebAssembly engine, which loads only when one of them is shown. `setShikiCoreEngine()` now also applies to these components when it is called before the first highlighted code.

  In Safari, the first highlighted block of a language with a large grammar, such as TypeScript, appears sooner with `lr-code-block-core` and `lr-markdown-core` too. A block whose grammar takes longer than half a second to prepare no longer stays plain or loses the colours of its last part.

  Code with brackets nested more than 200 deep blocks the page for a much shorter time in `lr-code-block`. It keeps its theme colours, but the per-category custom properties such as `--keyword-color` do not apply to it.
- 999bc6a: `lr-chat-composer`: `--lr-chat-composer-chips-max-block-size` limits the height of the attachment tray. Chips that do not fit scroll inside it, and an added or focused chip is scrolled into view.
- 75896e6: `lr-chat-composer` can keep its toolbar on one row and its chips beside the draft.

  - `toolbar-overflow="collapse"` first shows toolbar buttons that have an icon without their label, then moves trailing controls that still do not fit into a popup behind a "More" button. The controls stay the same elements, and Send and Stop are never moved.
  - `chips-placement="inline"` puts the chips beside the draft while all of them fit, and together above it otherwise.
  - `--lr-chat-composer-textarea-padding-inline` and `--lr-chat-composer-textarea-line-height` set the side padding and the line height of the draft.
  - `lr-button` and `lr-toggle` with an icon in `start` show only the icon while they have a `data-compact` attribute. The label stays the accessible name.

  Without these settings nothing changes.
- d5d6507: Icons that were text characters are now drawn and look the same with every font: in `lr-data-grid`, `lr-calendar`, `lr-scheduler`, `lr-tree`, `lr-transfer-manager`, `lr-subagent-panel`, `lr-test-results`, `lr-neighbor-list`, `lr-zoomable-frame`, `lr-openapi-viewer` and the number pad of `lr-input` and `lr-number-input`. `pencilIcon` is now part of `utilities/icons.js`.
- 2d51e82: With `block-when-disabled` set, a disabled `lr-drop-zone` prevents a dropped file from replacing the page. Text and link drags stay native.
- e02d188: The optional peer `@aceshooting/lyra-flags` can be version 3 or 4.
- fab2e13: Added: `lr-flow-canvas` options for reading a run.

  - `initial-min-zoom` sets the lowest zoom of the first framing. A longer graph starts at its first layer instead of being shrunk.
  - `pan-while-readonly` keeps dragging, the wheel and the arrow keys for moving over a `readonly` graph; zoom and editing stay locked.
  - `without-edge-selection` leaves edges out of the arrow-key order and of pointer selection.
  - The list presentation has a `[part="list-layer"]` for the nodes of one layer. They stand side by side where each has at least `--lr-flow-canvas-list-item-size` (20rem).

  Fixed:

  - The state from `decorations` is part of the accessible name of a node, on the canvas and in the list. Override the wording with the new message `flowNodeWithStatus`.
  - A predecessor is named by its visible `data.label` before its `accessibleLabel`, so a long accessible name does not repeat in later nodes.
  - The viewport of a `readonly` canvas leaves the tab order when a node can take focus and `pan-while-readonly` is off.
- 346b723: More layout can be set by token instead of a `::part()` rule. Without the tokens nothing changes.

  - `lr-app-rail`: `--lr-app-rail-footer-max-block-size` and `--lr-app-rail-footer-overflow`; `lr-app-rail-item`: `--lr-app-rail-item-padding-inline-start` and `--lr-app-rail-item-padding-inline-end`.
  - `lr-dialog`: `--lr-dialog-radius`, `--lr-dialog-close-size` and `--lr-dialog-close-radius`.
  - `lr-details`: `--lr-details-content-display`, `--lr-details-content-gap`, `--lr-details-content-overflow`, and `--lr-details-header-actions-align`, `-justify` and `-padding-inline`.
  - `lr-tab-group`: `--lr-tab-group-gap`, `--lr-tab-group-tablist-gap`, and `--lr-tab-group-block-size`, which set to `auto` keeps the natural height for an outer scroller.
  - `lr-menu-item`: `--lr-menu-item-icon-inline-size`, the icon column apart from the glyph.
  - `lr-markdown` and `lr-markdown-core`: `--lr-markdown-inline-code-border`, `--lr-markdown-heading-letter-spacing` and `--lr-markdown-code-block-overflow`.
  - Alignment and spacing: `--lr-callout-align`, `--lr-confirm-bar-justify`, `--lr-confirm-bar-compact-inline-size`, `--lr-reorder-item-align`, `--lr-reorder-item-move-button-margin-block-start`, `--lr-stepper-justify`, `--lr-control-group-justify`, `--lr-widget-body-gap`, `--lr-pan-zoom-content-inline-size`, `--lr-context-meter-gap`, `--lr-context-meter-legend-item-gap`, `--lr-context-meter-legend-margin-block-start` and `--lr-context-meter-legend-value-color`.
- bd68798: `lr-docx-viewer` opens Word 97 to 2003 `.doc` files, `lr-pptx-viewer` opens PowerPoint 97 to 2003 `.ppt`, `.pps` and `.pot` files, and `lr-svg-viewer` draws `.emf` and `.wmf` metafiles and `.vsdx` and `.vsdm` Visio drawings. Each format has a small built-in reader that loads only when such a file is opened and needs no optional peer. The readers show text, pictures and basic layout; `lr-pptx-viewer` also draws the EMF and WMF pictures of `.pptx` slides; each viewer's documentation lists what is left out. `lr-document-viewer` picks these viewers by file type and extension.
- 0fc996a: - `lr-live-chat` shows what happens before the first words of a reply. A headline names the running tool or says that the model thinks, with the seconds since the question. Below it the tool steps appear with their result and time, a failed one in words too, in a window of four lines that scrolls. When the reply begins, the block folds into the closed list of tools.
  - New settings: `activity` (`steps`, `line`, `dots` for the earlier look, `none`), `activity-rows`, `activity-reasoning-lines`, `activity-after` (`collapse`, `open`, `hide`) and `without-activity-time`. `toolLabel` may return `null` to keep a tool out of the transcript.
  - New setting `reasoning` (`off` by default, `titles`, `summary`): in browser mode the element asks the provider for the model's reasoning. A server and a `transport` you pass keep their own option.
  - `@aceshooting/lyra-ui/utilities/follow-tail.js` exports `FollowTailController`, which keeps a scroller at its newest entry until the reader scrolls up.
- de4175a: `lr-markdown` with `math`: a `$` directly after a digit or a letter no longer starts a formula, so `10$ et 20$` and `US$5` stay text. A formula may still directly follow Chinese, Japanese, Thai or Arabic text. The new `mathFilter` property decides for each formula whether to keep its source text, for example for shell variables. `lr-markdown-core` and `lr-streaming-text` have it too.
- 230d611: - `attachMentionTrigger()` with `requireMatches` moves focus from a textarea into the list again when an arrow key changes the highlighted option.
  - `attachMentionTrigger()` has the option `escapeDoubling`. Set it to `false` for a syntax in which any `escape` right before the trigger makes it plain text, also a doubled one.
- dc2bb22: `lr-pagination` suits cursor-based data better. With an unknown total, `max-page` limits the page field to the pages the application can load: a higher number is marked invalid with a visible message, while the next button still follows `has-next`. The new `without-jump` leaves out the page field, so only the previous and next buttons remain.
- dc2bb22: `lr-responsive-panel shape="popover"` shows the overlay beside the control named by `for` or `anchor`: non-modal, without backdrop, focus trap or scroll lock, closed by Escape or a press outside. `placement` and `distance` work as on `lr-popover`. `narrow-shape` with `narrow-breakpoint` turns it into a modal shape, such as `bottom-sheet`, on a narrow viewport. The content stays mounted and keeps its state and focus through every change.
- 454c7ce: `lr-prompt-input` takes `toolbar-overflow="collapse"` like `lr-chat-composer`: toolbar controls that do not fit on one row turn compact and then move into a popup behind one button. A component that forwards its own slot to `toolbar` can let its controls fold too: it forwards a second slot to `toolbar-overflow`.
- 1b7263c: - `lr-radio` keeps its height and its place in the line when it is checked. An inherited line height no longer makes it taller than its own control, so two options side by side stay level.
  - `lr-checkbox` no longer moves in its line when it is checked.
  - The `--lr-layer-*` stacking scale is part of the stable token subset: application headers and overlays can read it.
  - The `lr-dialog` and `lr-drawer` pages say that `data-lr-surface="solid"` on a wrapper or on `<html>` needs `theme.css` or `theme-core.css`.
- d008332: `@aceshooting/lyra-ui/utils/safe-pattern.js` exports `compileSafePattern()`, the pattern matcher behind the form checks. Its cost stays proportional to the text, whatever the pattern. The schema checks of `@aceshooting/lyra-gen` now use it instead of a copy of their own.
- 71d8b9e: - Text entered into a server-rendered form control before its script arrives is no longer erased. Hydration keeps the text, caret and focus, and the component reports it like ordinary typing: value, `FormData`, validity, dirty state and the `input` event. This covers native text fields, checkboxes, ranges, selects and file pickers inside components. A different value the application assigned before the first update still wins.
  - `lr-textarea`, `lr-chat-composer`, `lr-markdown-editor` and `lr-code-editor` show their value in the server-rendered text field when the page uses `lyraSsrElementRenderers`. The field was empty until hydration.
  - `lr-segmented` and every other component whose data is a property show data assigned after the definition loads but before the first update. A first browser render that does not fit the server markup now renders on the client instead of leaving the element on its server markup.
  - `lr-radio` and `lr-radio-button` render on the server, with the selection, size and disabled state of their `lr-radio-group`.
  - `lr-progress-bar` renders and hydrates like `lr-progress-ring`. Its empty label row no longer takes 4px until hydration.
  - `reservations.css` reserves the size of `lr-radio`, `lr-radio-button` and `lr-progress-bar`.
- a49339a: New CSS custom properties replace common `::part()` rules. Unset, nothing changes.

  - `lr-stat`: `--lr-stat-row-label-color` and `--lr-stat-row-value-color` colour the breakdown rows. `--lr-stat-label-margin-block-start`, `--lr-stat-sub-margin-block-start`, `--lr-stat-caption-margin-block-start` and `--lr-stat-rows-margin-block-start` add space above one part.
  - `lr-markdown` and `lr-markdown-core`: `--lr-markdown-link-text-decoration`, `--lr-markdown-heading-margin-block-end`, `--lr-markdown-blockquote-margin-block` and `--lr-markdown-blockquote-margin-inline`.
  - `lr-knowledge-graph-explorer`: `--lr-knowledge-graph-explorer-toolbar-border-block-end` draws a line below the toolbar only.
  - `lr-details`: `--lr-details-summary-margin-block-end` adds space below the summary.
  - `lr-map`: `--lr-map-attribution-position`, `--lr-map-attribution-inset-block` and `--lr-map-attribution-inset-inline` place the credits. `--lr-map-controls-bottom-right-gap` spaces the bottom-right corner alone. `--lr-map-controls-bottom-left-attribution-expanded-visibility` can hide the bottom-left corner while credits in another corner are open. `--lr-map-attribution-margin` now also applies while the map loads.
- dc2bb22: `lr-subagent-panel` has a new `truncate` attribute. It keeps each run's label or link on one line and ends it with an ellipsis when it does not fit. It covers `runs` and `navigationRuns`. The full label stays in the accessible name, and a cut label shows it as a `title` under a mouse or pen pointer (not on touch).
- 9f3dd05: - A server-rendered `lr-tab-group` shows its active panel before hydration when only the group has `active`. It showed no panel until the script ran. An `active` tab, or else the first enabled tab, selects the panel when the group has no key; such a group showed no panel after hydration either.
  - `lr-tab-group` has a new `static-fallback` attribute for server-rendered pages that must work without JavaScript. Tabs with an `href` are real links in the server output, and all panels show one under the other where scripting is off. Hydration then turns the links into the usual tabs.
- 454c7ce: `lr-tab-group`: Tab moves from the tabs straight to the first control in the shown panel. The panel itself is a tab stop only while it holds nothing that takes the focus.
- 9c637b4: `lr-table` keeps keyboard focus when the row of a focused button, link or other control is removed, also by a reload with `loading`: it goes to the same control of the next row, else of the row before, else to a row, the empty state or the table. It also returns to a row or control that a reload or a new order moved. A control that is disabled, that leaves its row or whose expanded content closes hands the focus to its row. `<div part="cell-actions">` in `cell()` now docks action buttons in one row at the inline end; the second part name `cell-actions-confirm` keeps an inline confirmation within a bounded width.
- 75896e6: `lr-conversation-item` can show what a session is doing in the background: `status` (`running`, `waiting` or `error`), `status-label` and `elapsed`. `lr-thread-list` takes the same three fields on each `LyraChatThread` and exposes the part `row-item-status`. The new token `--lr-thread-list-search-border-block-end` sets or removes the divider below its search field.
- 346b723: New component `lr-transcript-minimap`: a narrow column of marks beside an `lr-chat-viewport`, one for each turn. It shows which turns are in view, previews a turn on hover or keyboard focus, and scrolls the viewport to it.

  `lr-chat-viewport.observeVisibleRange(callback)` reports the first and last message in view and every change of them.
- d7e794b: - `lr-transfer-manager` never moves keyboard focus onto cancel, remove or a custom action when the focused action or its row disappears. It goes to pause, resume or retry, or else to the row itself.
  - `lr-transfer-manager` keeps byte amounts, rates and remaining times readable in a page of the other direction.
  - `lr-transfer-manager` has the slot `icon-<id>` for a decorative icon before a transfer's name.
  - `lr-transfer-manager`: `with-pagination` shows one page of rows at a time, with `page`, `page-size` and `lr-page-change`. `page-size` also sets how many rows "Show more" adds.
  - `lr-transfer-manager`: `announce: true` on a transfer announces its other status changes too, and `announce: false` silences it.
  - `lr-transfer-manager`: `actions-icon-only` shows the built-in actions of the rows as icons.
- 0fc996a: `lr-tree` with more than about 100 items written in markup opens, closes and updates faster. Rows outside the view are laid out only when they come near it, also when the items are nested in a few folders; until now that needed more than 100 top-level items or `expandAll()`. Items also read their label once less when they are added.
- d5d6507: TypeScript now recognizes imports of the published CSS files without extra declarations from a bundler. The stylesheet paths and contents stay the same.
- 71d8b9e: Small additions that replace application workarounds.

  - `lr-tab-group`: `--lr-tab-group-tab-max-inline-size` caps the width of horizontal tabs; a longer label ends in an ellipsis. A label in a tab that is narrower than its text, for example with equal-width tabs, now also ends in an ellipsis instead of running into the next tab.
  - `lr-tab`: a closable tab shortens its label and keeps its close button in view, also in a vertical strip.
  - `lr-table`: `--lr-table-numeric-font-family` sets the font family of end-aligned body, footer, group-footer and row-total cells.
  - `lr-chat-viewport` keeps the reading position when its only child renders the whole transcript in its own open shadow root.
  - `reservations.css` reserves `lr-card` (padding, border, header and footer) and `lr-table` (header and one row), and reserves the height of `lr-stat` from the real line height of its label and value.
  - The `lr-map` documentation shows a round credits button that opens as a panel, and a scale without a ruler, with tokens only.
- f7043d6: - Forced colors follow one rule: an enabled selected or pressed control is filled with the selection color and draws its focus, hover and press outlines in the text color of that fill, and a disabled one has gray text and no fill. This now holds in `lr-compare-panel`, `lr-prompt-studio`, `lr-agent-eval-dashboard`, `lr-agent-trace`, `lr-approval-queue`, `lr-subagent-panel`, `lr-eval-dataset`, `lr-widget`, `lr-flow-canvas`, the playback control of `lr-map` and the `lr-gen-devtools` inspector. The color keys of the `lr-map` layer list stay visible.
  - `lr-drilldown-panel`: new `without-focus`, the name `lr-entity-card` and `lr-entity-dossier` use. `without-focus-button` still works and is deprecated.
  - Documented custom properties count when they are set with `::part()` on the part that uses them: in `lr-activity-feed`, `lr-code-block`, `lr-code-editor`, `lr-combobox`, `lr-flame-graph`, `lr-markdown`, `lr-message-actions`, `lr-reorder-item`, `lr-tree-select` and `lr-live-chat`.
  - `lr-code-block`: in a dark theme, a block without syntax colors keeps the colors set on its parts.
  - `lr-code-editor`: the line-number gutter has the same fill as the editor in every `appearance`, and covers the scrolled code with `appearance="plain"`.
  - `lr-color-picker`: only a swatch that is not available is dimmed; the swatches of a read-only picker keep their real color.
  - `lr-flame-graph`: the hover and focus outlines of the canvas are no longer cut off.
  - `lr-masonry`: a nested masonry with an empty or invalid `gap` uses its own default instead of the gap of the one around it.
  - `lr-subagent-panel`: hovering an action paints exactly `--lr-subagent-panel-hover-bg`, and pressing it goes one step further.
  - `lr-tab-group`: a served tab link shows its pressed fill.
- f7043d6: - `lr-comment-thread`: new cancelable events `lr-comment-submit-request`, `lr-comment-edit-request` and `lr-comment-delete-request`. After `preventDefault()` the text stays in place and nothing is announced. `lr-comment-submit`, `lr-comment-edit` and `lr-comment-delete` follow as before when no listener cancels.
  - `lr-knowledge-base-admin`: a custom action button of an ingestion item fires `lr-ingestion-item-action` with `{ itemId, actionId }`. Before, its activation did not leave the element.
  - `lr-claim-evidence`: a claim that is not selected and has more than 20 citations has a "Show more" button, `::part(evidence-toggle)`.
  - `lr-knowledge-graph-explorer`: `lr-node-enter`, `lr-node-leave`, `lr-edge-enter`, `lr-edge-leave` and `lr-viewport-change` of its graph are typed and documented. They already left the element.
  - `lr-graph-legend`, `lr-path-strip` and `lr-mind-map` keep their default name when `label` holds only spaces.
- 1bf2fa5: - `lr-chunk-inspector`, `lr-entity-card`, `lr-grounding-summary`, `lr-ingestion-queue`, `lr-knowledge-base`, `lr-memory-panel`, `lr-neighbor-list` and `lr-provenance-panel` show a message, with the part name `load-error`, when the code of an inner element cannot be loaded. Before, that place stayed empty.
  - `lr-entity-card` and `lr-entity-dossier`: use `without-focus`; `without-focus-button` is deprecated and keeps working until 41.0.0.
  - `lr-chart-3d`: use `selected-key` (`selectedKey`); `selected-id` (`selectedId`) is deprecated and keeps working until 41.0.0.
  - `lr-histogram-core`: the bar colors have their own tokens, `--lr-histogram-fill-color-1` to `--lr-histogram-fill-color-6`. The shorter `--fill-color-1` to `--fill-color-6` still work when they are not set.
  - `lr-lite-chart`: a server render contains the points of a scatter chart and its reference lines, and the browser keeps them when it hydrates the page.
  - `lr-lite-chart`: when the code for a scatter plot, an annotation or another plot part cannot load, the chart shows and announces a localized message (`part="error"`). The next chart update tries again.
  - `lr-lite-chart`: `legend-display="value-percentage"` uses the localized `chartValuePercentageLabel` message instead of fixed brackets.
  - `lr-box-plot` exports CSV rows with a blank category when you set `labels` to `null` or `undefined`.
  - `lr-graph`: when its own 2D, 3D or source code cannot load, the graph shows and announces a localized message instead of loading for ever, `updateComplete` resolves, and a later update tries again.
  - `lr-lite-chart`: the reading line of the canvas renderer is hidden while a pointer selects or moves a range.
  - `lr-retrieval-results`: the selection checkboxes appear in a long list that was first rendered while hidden.
  - If the rendering code for `lr-chart` or a typed chart fails to load, the chart displays and announces a localized message, keeps its data table and retries on the next update. If only the zoom, data-label or annotation code fails to load, the chart draws without that feature and says so. If the prepared data code fails to load, `revealSourcePoint()` resolves to `false`.
  - `lr-lite-chart`: when the canvas code cannot load, the marks are drawn as SVG instead of leaving the plot empty. When the zoom or time-axis code cannot load, the chart says so.
  - `lr-lite-chart`: bars with `bar-slot-width` stay aligned with their labels in dense charts and with `renderer="canvas"`; such a chart is drawn as SVG.
  - `lr-lite-chart`: under RTL, the arrow keys on a canvas scatter chart move in the direction of the key, as they do on the SVG chart.
  - `lr-flame-graph`: moving or reattaching the element repaints it with the current theme, and the search summary counts only the frames in the zoomed branch.
  - `lr-heatmap` and `lr-sequence-strip`: a failure to load the code for `matrixSource` or `source` is announced.
  - `lr-choropleth`: a map whose coordinates pass ±180° or ±90° by a rounding error is drawn instead of refused.
  - `lr-knowledge-graph-explorer`: when the code of the path or of the node details cannot load, it shows and announces a localized message (part `load-error`) that clears with the activation it belongs to, and the next path or node tries again.
  - `lr-heatmap` and `lr-sequence-strip`: when the code for a source cannot load, other updates no longer wait for another download. A new source, a reveal, a reconnection or Retry asks again.
  - `lr-chart` and its typed charts: from the assignment of `preparedData` on, `exportData()` no longer returns the preceding `labels` and `datasets`, also while the code for prepared data loads or after it failed to load. `snapshotPng()` rejects if that code fails to load.
  - `lr-heatmap`: when a `matrixSource` or its code cannot load, the message has a Retry button (`part="source-retry"`).
  - `lr-lite-chart`: on the canvas renderer, a missing value or a hidden series is no longer hovered or activated, and the arrow keys announce a missing value as "No data". Points are announced with the text of the value formatter, as on the SVG chart.
  - `lr-lite-chart`: the percentages in the legend of a pie or doughnut chart that shows a sample are shares of the whole data.
  - `prepareLyraSeriesData()` keeps the lowest and highest sample of a series when a total budget thins it, as long as the budget allows.
  - `lr-graph`: an arrow-key move that is still pending no longer takes the focus back from another control of the graph, such as the source search. A `revealSourceKey()` that waits for the source code yields to a later `sourcePageNumber` or `sourcePageSize`.
  - `lr-graph`: of several `revealSourceKey()` calls made while the source code loads, the last one wins, and a new `sourcePageSize` assigned meanwhile starts again at page 1.
  - `lr-knowledge-graph-explorer`: `updateComplete` settles while the element is detached, also when a path or details shown before are set again.
  - `lr-knowledge-graph-explorer`: details whose popover code arrives late do not open when a search has replaced their record.
  - `lr-knowledge-base`: a click on the actions of a row opens the menu also when its code is still loading, and a failed download is announced.
  - `lr-rag-answer`: when the focused citation or source disappears, keyboard focus moves to the same citation in the grounding summary, to its neighbor, or to the answer.
  - `lr-claim-evidence` initially shows up to 20 citations per claim. Selecting or expanding a claim shows up to 500, with a note when there are more.
  - `lr-grounding-summary` selects the last claim you activated and clears the selection when that claim leaves the list.
  - Retrieval components: a `label` that holds only spaces keeps the default name.
  - `lr-graph` with `layout="layered"`: a free node is never placed on a fixed node whose coordinate is close to the largest safe integer. The layout refuses a coordinate that leaves no room, as it does for larger ones. Nodes keep the whole gap where half a node is lost in rounding, and a graph of fixed nodes only is never refused for space that no free node needs.
  - `lr-knowledge-graph-explorer`: `revealSourceKey()` works when it is called before the source code has loaded, and yields to a search or type filter that changes meanwhile.
  - `lr-graph`: a `focusNode()` call in the 2D or 3D view that waits for the source code to load yields to a page, page size, search or type filter that changes meanwhile.
  - `lr-knowledge-graph-explorer` and `lr-graph`: a `sourcePageNumber` assigned before the source code has loaded is kept, also in the markup of the explorer. A new search or type filter starts at page 1.
  - `lr-knowledge-graph-explorer`: moving the element in the page keeps its `sourcePageNumber`. A source, page size, search or type filter that changed meanwhile still starts at page 1.
  - `lr-category-bar`: the first and last value of the scale stay readable in a wide bar when their range is very narrow.
  - Nested metadata in Hebrew or Arabic, for example in `lr-entity-card`, keeps the signs of a value such as C++ on the right side.
- a244f7d: `lr-highlight-layer` has a read-only property `itemsTruncated`. It is true when the last `items` assignment lost highlights or rectangles to a limit: 10,000 items, 1,000 rectangles in one item, or 50,000 values in total. The limits count positions before validation. An unreadable item also sets the flag.
- bd68798: Fewer forced layouts, and a 3D graph that stays visible in small hosts.

  - `lr-chat-viewport`: turning follow on or off forces fewer layouts.
  - `lr-graph` in 3D always gives its drawing at least half of the height, also in a small host such as 320 by 240 px; the toolbar and the text around the drawing scroll when they do not fit.
  - Scroll regions, scroll-edge fades, glass layers and open overlays measure together once per frame, so many components on a page no longer force one layout each. Their `tabindex`, `role` and edge attributes now appear just before the next paint instead of during the update.
  - Dialogs, drawers, sheets and the full-screen widget read geometry before they write while opening and closing.
- 346b723: `lr-menu` has `submenu-layout="drilldown"` for narrow panels and touch: a submenu opens in place of the rows, in the same panel, below a row that leads back (new text `menuBack`, translated in every catalog). Escape and the arrow key against the reading direction go one level up. The outermost menu decides for all its submenus, also inside `lr-dropdown` and `lr-context-menu`. Without it, submenus open beside their row as before.
- 3e0d31e: `lr-data-view`, `lr-document-library`, `lr-drilldown-panel`, `lr-entity-dossier`, `lr-filter-bar`, `lr-prompt-input`, `lr-rag-answer`, `lr-table` and `lr-widget-renderer` show a message when the code of an inner element cannot be loaded, and remove it when a later update loads the code. The message has the part name `load-error`.

  `lr-agent-workspace`, `lr-condition-builder`, `lr-data-grid`, `lr-knowledge-base-admin`, `lr-rag-eval-dashboard`, `lr-retrieval-search`, `lr-source-picker` and `lr-style-panel` show the same message.
- 1067af1: More options, and event details that match between components.

  New options:

  - `without-legend` hides the built-in legend of `lr-category-bar`, `lr-chord`, `lr-choropleth`, `lr-embedding-explorer`, `lr-knowledge-graph-explorer`, `lr-sankey`, `lr-tile-map`, `lr-treemap` and `lr-waterfall-chart`.
  - `lr-tile-map`: `data-table-toggle` lets readers show and hide the data table.
  - `lr-date-time-input`: `size`, `appearance`, `pill` and `with-clear` (also accepted as `clearable`) apply to both of its fields.
  - `label-display`: `lr-color-picker`, `lr-date-time-input`, `lr-editable`, `lr-emoji-picker`, `lr-file-input`, `lr-graph-query-builder`, `lr-known-date` and `lr-rubric-form`.
  - `label-placement`: `lr-date-time-input`, `lr-editable`, `lr-graph-query-builder`, `lr-known-date`, `lr-markdown-editor`, `lr-rich-text-editor` and `lr-rubric-form`.
  - `lr-copy-button`: `positioning-strategy="fixed"` lets the tooltip leave a clipped container, as `hoist` does.
  - `lr-transfer-list` and `lr-tree-select`: `accessibleLabel` is the property for `aria-label`.
  - `lr-streaming-text-core`: `mathFilter`, as on `lr-markdown-core`.

  New methods:

  - `resetValidity()` clears a custom error on `lr-checkbox-group`, `lr-graph-query-builder`, `lr-locale-picker`, `lr-rubric-form`, `lr-signature-pad` and `lr-tool-param-form`.
  - `blur()` of `lr-action-bar` and `lr-style-panel` removes focus from the control inside.

  Events:

  - `lr-data-grid`: `lr-sort-request` and `lr-sort-change` also carry `phase`, `sortKey` and `sortDir`, as on `lr-table`. Each change in `lr-cell-edit-request` and `lr-cell-edit` also carries `columnKey`.
  - `lr-table`: `lr-cell-edit` also carries `rowKey` and `columnId`, `lr-column-resize-request` carries `columnId`, and `lr-column-resize` carries `columnId` and `finished`, which is `false` during a drag.
  - `lr-agent-workspace`: `lr-render-error` reports a message that could not be rendered.
  - `lr-prompt-input`: `lr-preview-request` (cancelable) and `lr-preview-change` of the voice picker are documented and typed. They already reached listeners before.

  TypeScript:

  - These can be set to `null`: `name` of `lr-checkbox-group`, and `value` of `lr-graph-query-builder`, `lr-locale-picker`, `lr-rating`, `lr-rubric-form` and `lr-token-input`.
- 1067af1: More properties write their attribute when your code sets them. Each attribute worked in markup before. An element whose options you leave alone gets none of them. CSS selectors such as `lr-treemap[loading]` now also match an element whose property was set from code. Stored DOM snapshots can show the new attributes; update them.

  - `with-data-table` and `data-table-toggle`: `lr-chart` and the elements for its chart types (`lr-bar-chart`, `lr-bubble-chart`, `lr-doughnut-chart`, `lr-histogram`, `lr-line-chart`, `lr-pie-chart`, `lr-polar-area-chart`, `lr-radar-chart`, `lr-scatter-chart`), `lr-box-plot`, `lr-histogram-core`, `lr-lite-chart`, `lr-chord`, `lr-choropleth`, `lr-sankey` and `lr-treemap`; `lr-tile-map` with `with-data-table`.
  - `size`: `lr-chart` and the same elements for its chart types. `orientation`: `lr-carousel`.
  - `frame`, `actions-layout`, `toolbar-placement` and `toolbar-align`: `lr-prompt-input`.
  - `with-legend`: `lr-box-plot` and `lr-lite-chart`. `without-tooltip`: `lr-lite-chart`.
  - `loading`: `lr-chord`, `lr-choropleth`, `lr-sankey`, `lr-treemap` and `lr-command-palette`.
  - `searchable`: `lr-country-picker`, `lr-currency-picker`, `lr-locale-picker`, `lr-time-zone-picker` and `lr-unit-picker`.
  - `copyable`: `lr-diff-view` and `lr-document-compare`. `without-copy` and `without-toolbar`: `lr-log-viewer`. `readonly`: `lr-approval-queue`.
  - `lr-data-grid`: `hasNext = false` writes `has-next="false"`.
- 39c579c: Added three experimental peer-free components, opt-in Media Session API support across media players, and fixes across navigation contrast and CLI checks.

  Added:

  - `<lr-audio-player>` (`@status experimental`): peer-free accessible audio player with custom controls, configurable skip-backward/skip-forward intervals, playback-rate and volume controls, compact docked-bar mode, safe download and close actions, and built-in playlist support with synchronous track advancement and repeat modes.
  - `<lr-barcode-scanner>` (`@status experimental`): peer-free live camera and image-file barcode scanner with native `BarcodeDetector` support, a pluggable async `decoder` callback, built-in image upload and drag-and-drop fallback, and torch and camera-switch controls.
  - `<lr-org-chart>` (`@status experimental`): peer-free organization and reporting chart supporting hierarchical, flat `parentId`, and multi-root forest data, vertical and RTL-mirrored horizontal layouts, branch-shoulder assistant nodes, dotted-line reporting links, search filtering, bounded zoom/pan/fit controls, and an optional click-to-pan minimap.
  - Opt-in Media Session API integration (`mediaSession`) across `<lr-av-player>`, `<lr-video>`, `<lr-video-playlist>`, and `<lr-audio-player>`: disabled by default (`null`) with zero `navigator.mediaSession` writes until opted in via `true` or a `LyraMediaSessionConfig`, publishing sanitized metadata, finite position state, hardware/lock-screen action handlers, and coordinated ownership handoff.
  - `<lr-audio-waveform>`: added external host-owned `media` (`HTMLMediaElement | null`) binding that never pauses or modifies host media on swap or disconnect, controlled/presentational mode via writable `duration` and `currentTime` (`current-time`) with a cancelable `lr-seek-request` event, and `without-controls` to hide built-in playback chrome.

  Fixed:

  - `lr-app-rail-item`: light and dark hover and active states now use `--lr-color-brand-on-quiet` for current items so foreground contrast meets WCAG AA in both color schemes.
  - `lyra-ui-migrate`: accurately parses nested Lit template string interpolations when rewriting or reporting migrated markup.
  - `lyra-ui check-usage --check-peers`: classifies extra-feature optional peers (such as `dompurify` on a plain `lr-combobox` or `lr-map`) as non-failing advisories instead of missing required peers.
  - `lyra-ui check-tokens`: accepts documented runtime-published custom properties (`--lr-app-rail-inline-footprint` and `--lr-overlay-stack-index`) while continuing to report unknown token names.
- bd68798: New names. The old ones are deprecated and keep working until 41.0.0, unless a line says otherwise; `--origin=lyra-v38` rewrites or reports them.

  - `lr-sheet` has `without-handle`; `show-handle` is deprecated and keeps working until 41.0.0.
  - `lr-action-bar` has `without-escape-clears`; `escape-clears` is deprecated and keeps working until 41.0.0.
  - `lr-tool-approval-dialog` and `lr-tool-select-dialog` have a boolean autocorrect property that also accepts null for unset; the string `autoCorrect` property is deprecated until 41.0.0 and the autocorrect attribute is unchanged.
  - `lr-country-picker`: `without-flags` hides the flags; flags is deprecated and keeps working until 41.0.0.
  - `lr-transfer-list`: `without-counts` hides the counts in the pane headers; `show-counts` is deprecated and keeps working until 41.0.0.
  - `lr-table` (`lr-filter-change`) and `lr-document-library` (`lr-filter-change`, `lr-query-change`): the detail carries query; `filterText` and `searchTerm` are deprecated copies.
  - `lr-table` and `lr-data-grid`: autocorrect is a boolean property; the string property `autoCorrect` is deprecated, and the attribute is unchanged.
  - `lr-calendar`: `with-week-numbers` replaces `show-week-numbers`, which is deprecated.
  - `lr-waterfall-chart` and `lr-flame-graph`: `with-data-table` replaces `show-table`, which is deprecated.
  - `lr-env-list`: `without-copy` replaces `without-copy-button`, which is deprecated.
  - `lr-bar-list`: `selectedKey` (`selected-key`) replaces selected, which is deprecated, in the property and in the `lr-selection-change` detail.
  - `lr-log-viewer`: `without-timestamps` and `without-sources` replace `show-timestamps` and `show-sources`, which are deprecated.
  - `lr-waterfall-chart`: `without-values` and `without-connectors` replace `show-values` and `show-connectors`, which are deprecated.
  - `lr-table`: `without-group-headers` replaces `group-headers`, which is deprecated.
  - `lr-chat-composer` and `lr-prompt-input`: use the readonly, minlength and maxlength properties; `readOnly`, `minLength` and `maxLength` are deprecated.
  - `lr-agent-workspace`: use `composerReadonly`, `composerMinlength` and `composerMaxlength`; `composerReadOnly`, `composerMinLength` and `composerMaxLength` are deprecated.
  - `lr-thread-list`: `lr-filter-change` and `lr-query-change` carry query; text is deprecated.
  - `lr-eval-dataset` and `lr-prompt-studio`: autocorrect is a boolean property (null leaves it to the browser); the string property `autoCorrect` is deprecated.
  - `lr-artifact-panel`: use `without-restore`; `hide-restore` is deprecated.
  - `lr-code-block`, `lr-code-block-core`, `lr-commit-card`, `lr-stack-trace` and `lr-terminal`: use `without-copy`; `without-copy-button` is deprecated.
  - `lr-comment-thread`: use `without-reply`; `allow-reply` is deprecated and has the opposite meaning.
  - `lr-chat-message`: use `without-announcements`; `announce-status` is deprecated and has the opposite meaning.
  - `lr-entity-dossier`: the detail of `lr-tab-show` has name, as `lr-tab-hide` does; `tabId` is deprecated.
  - `lr-knowledge-base-admin`: the detail of `lr-tab-change` has value, as `lr-activate` does; `activeTab` is deprecated.
  - `lr-lite-chart`: use `scale-type` (`scaleType`); scale is deprecated.
  - `lr-sequence-playback`: use `interval-ms` (`intervalMs`); `autoplay-interval` (`autoplayInterval`) is deprecated.
  - `lr-barcode`: `without-value-text` hides the text below the bars; `display-value` is deprecated.
  - `lr-diagram-viewer`: `without-toolbar` hides the toolbar; `show-toolbar` is deprecated.
  - `lr-sheet`: `non-modal` (`nonModal`) and `without-dismiss` (`withoutDismiss`) replace modal and dismissible, which are deprecated and have the opposite meaning.
  - `lr-dialog`, `lr-drawer` and `lr-app-rail`: `without-close` (`withoutClose`) replaces `without-close-button`, which is deprecated.
  - `lr-tab-group`: `without-panels` (`withoutPanels`) replaces `no-panels`, which is deprecated.
  - `lr-section-nav`: `without-open-details` (`withoutOpenDetails`) replaces `open-details`, which is deprecated and has the opposite meaning.
  - `lr-sparkline`: `fill-style` (`fillStyle`) replaces appearance, which is deprecated.
  - `lr-number-input`: `with-native-spin-buttons` (`withNativeSpinButtons`) replaces `without-spin-buttons`, which is deprecated and has the opposite meaning.
  - `lr-gauge`: `with-thresholds` (`withThresholds`) replaces `show-thresholds`, which is deprecated.
  - `lr-key-value-input` and `lr-transfer-list`: reorderable replaces `allow-reorder`, which is deprecated.
  - `lr-gantt` and `lr-waterfall-chart`: `selected-key` (`selectedKey`) replaces `selected-id`, which is deprecated.
  - `lr-diagram-viewer`: `with-source` (`withSource`) replaces `show-source`, which is deprecated.
  - `lr-document-viewer`: `without-download` (`withoutDownload`) replaces `suppress-download`, which is deprecated.
  - `lr-editable`: `with-controls` (`withControls`) replaces `show-controls`, and `without-select-on-focus` (`withoutSelectOnFocus`) replaces `select-on-focus`, which has the opposite meaning. Both old names are deprecated.
  - `lr-pptx-viewer`: `with-notes` (`withNotes`) replaces `show-notes`, which is deprecated.
  - `lr-rich-text-editor`: `without-input-rules` (`withoutInputRules`) replaces `input-rules`, which is deprecated and has the opposite meaning.
  - `lr-table`: `query` replaces `filter-text` (`filterText`), which is deprecated.
  - `lr-document-library`, `lr-flame-graph` and `lr-log-viewer`: the search text is now `query`, as in `lr-table`, `lr-data-grid` and `lr-json-viewer`. `search-term` (`searchTerm`) and `search` are deprecated. The detail of `lr-filter-change` from `lr-log-viewer` has query too; search in it is a deprecated copy.
  - `lr-data-grid`: `frame` replaces appearance ('outlined' is `frame="card"`), and query replaces `searchTerm`, in the property and in the detail of `lr-search-change`. The request of `dataSource` and `lr-request` and the state of `getState()` and `setState()` have query beside search. In `lr-row-expand-request`, `lr-row-expand` and `lr-row-collapse`, `rowKey` replaces key. The old names are deprecated.
  - `lr-combobox`: the detail of `lr-filter` has query; value is deprecated and carries the same text.
  - `lr-search-query-input`: the detail of `lr-search` has query; value is deprecated there and carries the same text. `lr-input` and `lr-change` keep value.
  - `lr-pagination` has `without-single-page` and `lr-page` has `without-navigation-toggle`. `hide-single-page` and `disable-navigation-toggle`, the names Web Awesome uses, keep working and are not deprecated.
  - `lr-image-editor`: `size` (`'s'` for compact, `'m'` for default) replaces `density`, which is deprecated.
  - `lr-tour`: new `show()`, `hide()` and `close()`, and the events `lr-show`, `lr-after-show`, `lr-close-request`, `lr-hide`, `lr-close` and `lr-after-hide`. `preventDefault()` on `lr-close-request` keeps the tour open.
  - `lr-action-bar`: new `show()`, `hide()` and `close()`, and the events `lr-after-show`, `lr-close` and `lr-after-hide`.
  - `lr-help`: new `open`, `disabled`, `show()`, `hide()` and `toggle()`, and the events `lr-show`, `lr-after-show`, `lr-hide` and `lr-after-hide`. `lr-show` and `lr-hide` can be canceled.
  - `lr-menu-item` and `lr-dropdown-item`: new `start` and `end` slots and parts. The slots and parts icon, prefix and suffix keep working.
  - `lr-tree-select`, `lr-transfer-list`, `lr-key-value-input` and `lr-search-query-input` (experimental): `error` is the slot for error content, as in every other form control. The slot `error-text` is deprecated and shown only while `error` is empty; before, both were shown together.
- 71d8b9e: - `lr-lite-chart` loads the buffer behind `appendData()` when a chart first appends, or together with the canvas renderer. Until it has arrived, or when it cannot load, appended points are drawn by the normal update.
  - A Markdown document that was streamed no longer keeps the intermediate versions of its source in memory.
  - `lr-message-feedback` no longer loads the code that manages open popups.
- a244f7d: `@aceshooting/lyra-ui/event-classes` exports `LyraStyleChangeEvent` and `LyraStyleFallbackEvent` for the `lr-style-change` and `lr-style-fallback` events on `window`, and `@aceshooting/lyra-ui/events` has both in its global event map. `instanceof` is true for the events that the style functions, the page bootstrap and `lr-style-panel` dispatch. `theme.js` exports the type `LyraStyleEventMap`.
- 25dc805: `lr-json-viewer`, `lr-xml-viewer` and `lr-diff-view`: `with-windowing` mounts only the rows near the viewport of content with more than 200 visible rows also while the page scrolls. Without it, nothing changes. Printing mounts every row in Chromium and Firefox; Safari was not verified.
- 9f3dd05: A Vite plugin makes hydration work in builds that are split into chunks.

  Lit must find the support from `@aceshooting/lyra-ui/hydration.js` when it starts. A build that splits code into chunks can start Lit first, and server-rendered components are then rendered again instead of hydrated. Until now you copied a chunk rule from the guide into your configuration, which did not help when another page of the site used Lit without hydration. Add `lyraHydrationPlugin()` from `@aceshooting/lyra-ui/vite/hydration.js` to your Vite plugins instead, and remove the copied rule. The plugin keeps the order right on every page, leaves your chunk options and server builds alone, and also works with plain Rollup and Rolldown. The build warns if Lit is not part of it.
- 823771b: `lr-virtual-list`: the new `keep-position` keeps the rows in view where they are when rows are added or removed in front
  of them, also at the very start of the list. It needs `keyFunction`, or `keyAt` and `indexOfKey` for an indexed source.

  `lr-chat-viewport` does this by itself for a slotted `lr-virtual-list` while `follow` is off, as it does for slotted
  messages. Remove code that corrects `scrollTop` after loading older messages.

### Patch Changes

- 66bca30: `lr-tag` and other components that build their accessible name from slotted content do less work when that content changes. In a list of 200 removable tags an update takes less time than in 38.4.0.
- 8a4a430: Decorating an alert message or action bar count with an animation no longer delays the component's show lifecycle or the alert's auto-dismiss timer.
- 346b723: Grid cells stay aligned after columns are unpinned or removed. Gantt headers, bars and the splitter share the same width calculation, and bars and links stay inside the visible date range. Carousels can reach the last slide with a large scroll hint. Locale pickers load fallback language names in the browser only when needed.
- 71d8b9e: The eight corner rotations of `lr-animation` now differ from each other.

  `rotateInDownLeft`, `rotateInDownRight`, `rotateInUpLeft` and `rotateInUpRight`, and the same four `rotateOut` names, all played the plain 45 degree rotation. Each now swings around the bottom left or bottom right corner that it names, and the left and right ones turn opposite ways.
- 346b723: Scrolling past the end of the open `lr-app-rail` drawer no longer moves the page behind it.
- 64c759b: `lr-archive-viewer` keeps searches issued immediately after changing `src` for the incoming listing. `lr-ebook-viewer` and `lr-xml-viewer` clear whitespace-only searches. The XML viewer avoids collecting expansion paths during ordinary searches.
- 8a4a430: When archive searches overlap, `lr-archive-viewer` now resolves a superseded search to zero and returns the match count to the latest search.
- 8a4a430: `lr-background-runs`: clicking an action acts on the displayed runs even if the host reorders `runs` during the click, and large `runs` lists do less work when capped at the display limit.
- f7043d6: `lr-map` now counts resized images against the shared image budget and shows a notice when a provider image exceeds a limit. Map image decoding and exports without attribution use less memory.

  `lr-transfer-list` reports only moves that fit the selection limit. Hiding search restores both panes, and clearing a filter or resetting the form returns the affected lists to the top.

  `lr-tree-select` skips malformed children in a lazy load. If the branch exceeds the tree limits or reuses an existing node ID, the selector keeps the original choices and allows a retry. Reassigning the same loader keeps pending loads active. Clearing the active key in `lr-virtual-list` releases the previous lookup so a returning source can resolve the key at its new position.
- 8ab519a: `lr-button` now uses weak references while waiting for icon and description updates, so loading that code no longer keeps removed buttons alive.
- f8237af: - In right-to-left layouts the previous and next arrows of `lr-calendar` and `lr-scheduler` point the right way. The browser and the component both mirrored them, so they kept their left-to-right direction.
  - `lr-scheduler` keeps the title of a short event whole, and opens with the first business hour label fully visible.
- 823771b: Methods called right after you assign new data, or before the first render of an element in the page, now work on that data. This covers `scrollToIndex()` of `lr-virtual-list` and `lr-data-grid`, `editCell()`, `resetEditors()` and `resetCellEditor()` of `lr-table`, the scroll and expand methods of `lr-gantt`, the row and column selection of `lr-heatmap`, and `fit()` and `focusNode()` of `lr-graph`, `lr-knowledge-graph-explorer` and `lr-flow-canvas`.
- 823771b: A request that waits for an update or for code no longer acts after something newer has replaced it. Focus moves in charts, flow canvases, logs, comment threads, API references, mention lists and parameter forms leave the focus alone once the user or a listener has moved it. A menu or drawer that is still loading stays closed after a click elsewhere, Escape or a change of its capabilities. `lr-style-panel` drops a pick whose stylesheet arrives after the panel was disabled, even for a moment, and keeps no failure from the time it was out of the page. In a 3D graph and in document viewers, a newer camera or anchor call replaces an older one that is still waiting, a jump of `lr-document-compare` does not act on versions that replaced the compared ones, and `snapshotPng()` of `lr-chart` rejects if the chart was removed meanwhile.
- 997fafc: Cancel a drag when its target disappears or its starting position no longer fits the chart or control. Compatible live data updates still allow the drag to continue.
- 64c759b: Skip barcode decoding and result processing when a scan is canceled while its image or native detector loads.
- c6764f0: Carousels keep the requested slide in view when you turn looping on or off or scroll past the last slide. This fixes an unexpected second scroll in Firefox.
- d5d6507: `lr-chart` and the charts built on it draw once when `annotations` change and keep the zoom. Before, they drew twice and built the whole chart again. The chart's entrance animation therefore no longer plays again on such a change. In `lr-histogram` the tooltip under a resting pointer now stays open on such a change and shows the current values.
- 8a4a430: In `lr-chart-3d`, calling `focusRow()` just after selecting a row now keeps the cursor and table page on the requested row. Unfiltered charts also use less memory. In `lr-box-plot`, a legend click no longer hides a replacement series if the data changes during the click.

  `lr-scatter-chart` now renders points when `selectedPoints` or `pinnedPoints` is initially undefined.
- 1a0239b: A chart that shows only a part of its records no longer reports this to screen readers as a change when it first appears; the note stays visible, and a later change is still announced. The generated description of a scatter or bubble chart names at most 64 points per series, the same ones as the hidden data table.
- 7bbf153: Scatter charts with many points take new data faster.
- 8a4a430: `lr-chart` keeps the screen-reader table up to date during bounded streaming with `sync-group`. Assigning the current labels back before the next frame also preserves the pending canvas update.

  Legend buttons ignore a click if a capture listener replaces the plotted data or its keys before the visibility request.
- c6f424c: Removing the `type` attribute from a line, pie, doughnut, radar, polar area, scatter or bubble chart now restores that chart’s default type.
- ef313f2: `lr-lite-chart` and `lr-box-plot` wait until new data is drawn before letting a click or key press activate a replacement value.
- 5b4b574: `lr-chart` skips a second redraw when a bar chart or a prepared line chart resizes without changing the displayed data, visibility or styling.
- 454c7ce: Dragging a zoom selection over canvas bars keeps the painted bars in place until the range changes. Moving the overview window reuses totals for unchanged series. Changing a choropleth palette reuses label positions while the map and label dimensions stay the same.
- 50cf1a5: A zoomable chart no longer says that it is zoomed when it shows its full range: after a reset or new data within a quarter of a second of a wheel zoom, and after zooming out completely, there is no late `lr-zoom` event with the old state and no reset button. Charts work with `chartjs-plugin-zoom` 3.1.
- 8a4a430: - `lr-retrieval-results` uses one index for local chunk lookups and selection reports, reducing memory use for large lists.
- 24049cd: When a chat transcript resumes following new messages, it now searches the virtual list for a focus target only if the jump button had focus. The search stops at the first available target.
- de95203: - `lr-chat-viewport` keeps the reader's message in place again when all messages sit in a wrapper element, such as one centred column or one section per day, and when a "Show earlier" button or a date line comes before the first message.
  - `lr-chat-viewport` no longer adds its own correction to that of an application that scrolls the message back itself after adding history.
- 64c759b: Use the label, hint, and error slots on the collapsed compact time-zone trigger. A host `aria-label` still takes precedence.
- 8a4a430: Clear the scroll edge fade on `lr-segmented` when all options are removed.
- 4d64575: - Setting a checkbox group's value after removing its last option clears the former selection from form submission immediately. A color picker ignores presses on an outdated set of enabled swatches.
  - The migration tool flags direct writes such as `popover['anchor'] = point` for review. It now reuses the line index when reporting many collection or theme warnings in a file.
  - The weather history tool describes its daily limit consistently in Node and Rust. Start and end dates can be up to 92 days apart, which gives up to 93 daily rows including both dates.
- f7043d6: Queue edits, session controls, suggestion chips, selection actions and thread actions now respect changes made during input or click handling. Thread actions follow the supplied order. Escape cancels a held recording even when focus started in another field.

  In an open voice picker, Tab to the preview button and press ArrowUp or ArrowDown to browse samples, including disabled voices, without changing the selection. Transcript feeds keep announcement history bounded when final captions become interim again.

  Mind maps keep implicit hub state separate from real topics and clear outdated descriptions. Neighbor lists fall back to the node ID for blank provider labels and keep distinct relation groups together when their names sort equally.
- dca4e9b: - The section navigation example keeps headings visible when links wrap. The tour guide explains which element carries the dialog role and accessible name for each step.
  - The DOCX editor reference now lists the return types of the command menu and editing methods separately.
- 266c35e: More components keep, move and return the focus correctly when an application places them inside its own closed shadow root, among them `lr-menu`, `lr-menubar`, `lr-data-grid`, `lr-timeline`, `lr-navigation-menu`, `lr-context-menu`, `lr-tree`, `lr-accordion`, `lr-carousel`, `lr-chip-group`, `lr-tour`, `lr-toast-item`, `lr-app-rail`, `lr-date-input`, `lr-time-input`, `lr-color-picker` and `lr-widget`. They also no longer take the focus from a control the user chose meanwhile. `focus` and `blur` of `lr-zoomable-frame` name the related control there.
- ae10c7d: Focus handling now works when an application places the components inside its own closed shadow root:

  - `lr-dialog` returns the focus to the control that opened it.
  - `lr-comment-thread`, `lr-file-tree`, `lr-flow-canvas`, `lr-transfer-manager` and `lr-pdf-viewer` keep or restore the focus when the focused control is replaced, disabled or removed.
  - `lr-input` no longer takes the focus back from a control chosen before its first render.
- 64c759b: Both code block variants now scroll to the correct line immediately after clearing `code` or changing light DOM text. Streaming text reuses the Markdown detection rules across replies.
- 64c759b: Keep labels and data aligned with repeated values in a multiple combobox's selected rows and options, including while an empty value awaits its matching option.
- 64c759b: - `lr-comment-thread` keeps focus where the app moved it while opening an inline editor. Building a thread and handling failed avatar images also use fewer temporary collections.
- c6764f0: The migration and usage checks now distinguish shorthand bindings from placeholders inside attribute values. For example, migrating a component leaves `id=plot-{appearance}` intact.
- c6764f0: - `lr-condition-builder` reports limits on query lists, operators and options used by existing rows. It keeps valid rows when a limit is lowered after an update, even if the original input contained blank IDs. Changing an unrelated limit preserves the current value.
- 64c759b: `lr-condition-builder` ignores input from a removed condition or group while the new model is waiting to render. Those controls no longer trigger an extra `lr-input`.
- 64c759b: Keep the log viewer's export count in sync with its JSONL content when filters or limits change. Skip flame graph frames whose intervals round to zero width in keyboard navigation, search totals and the visible table.
- f7043d6: - `lr-conversation-item`: a rename is dropped when the row is given another conversation before the draft is saved. Before, the draft could be reported for the new conversation.
  - `lr-chat-viewport`: a transcript with a form whose fields are named like DOM members, such as `hasAttribute`, renders. The number on the jump button follows a message that leaves or joins the transcript by its `slot` alone.
  - `lr-code-block` and `lr-code-block-core`: a grammar registered for another language no longer discards one that is still loading, which left `lr-code-block-core` on its skeleton. Edits inside a `<template>` and a changed `slot` of a child are followed.
  - `lr-agent-workspace`: two tool calls whose `sourceKey` and `id` only look alike when joined are both shown.
  - `lr-audio-visualizer`: audio tracks that a stream gains or loses later are picked up.
  - `lr-model-select` and `lr-voice-picker`: a `label` or `placeholder` of spaces no longer leaves the field without an accessible name.
  - `lr-chat-composer`: a changed `wrap` fits the height to the draft again.
  - `lr-chat-message`: focus moves to the message also when a failure form with a field named `contains` disappears.
  - In `lr-comment-thread`, an `lr-thread-resolve-request` listener can stop a thread from being resolved or reopened by disabling the thread or making it read-only. Clearing `allowResolve` prevents resolving the thread but still allows reopening it.
  - `lr-generation-metrics`: removing `startedAt` during a run no longer loses the time since the last tick.
  - `lr-model-settings-panel`: a temperature too small for 20 decimals is shown in scientific notation instead of as 0.
- 7561cc7: The glass surfaces no longer guard their colours with `@supports (color: color-mix(...))`: Chrome 120, Firefox 125 and Safari 17, the oldest supported versions, all have `color-mix()`.
- 64c759b: Keep typing indicator announcements current when a native dialog opens while their live region is mounting.
- 64c759b: `lr-dashboard-grid` previews the same position and collisions it checks on release when widening a cell at the last column. A move or resize is discarded if the host changes the layout geometry just before release.
- 2011cc6: `lr-data-grid` keeps keyboard focus in the grid when a refresh fails or the rows are cleared.
  When a row moves or disappears, focus from its expand button or a button in a formatted cell
  follows the row or returns to the cell at its former position.
- f95d954: `lr-data-grid` with 80 or more rows keeps the focus and a text selection when its columns are assigned again, for example by an app that builds the column list on every render. The focus also stays when a column gets a formatter or is pinned while a cell is edited, and when the rows get a class or a detail view. After sorting, a focused row checkbox still belongs to the same row, so Space no longer selects another one.
- 0fc996a: The filter button in the column headers of `lr-data-grid` shows the library's own magnifier icon instead of a text character. It looks the same on every system and sits in the centre of the button.
- 50cf1a5: `<lr-data-grid>` centers the text of every cell in low rows. With a `--row-height` smaller than the text and its padding, the text of columns that are not pinned sat up to 9 px too low in Chromium and Firefox.
- f95d954: `lr-data-grid` with pinned columns shows all cells again after sideways scrolling. With a fixed row height and many rows, most cells between the pinned columns could stay blank.

  Pinned header and footer cells also stay above their column when a selection column scrolls away.

  In Firefox, a click on a pinned cell reaches that cell instead of the one scrolled under it.
- d5d6507: In `lr-data-grid`, keyboard focus stays on the same row when a focused action, detail button or selection checkbox disappears.
- f95d954: `lr-data-grid` with rows taller than `--row-height` keeps its scroll place when `rowClass`, `selectable`, `strings`, the columns or the width of the grid change. Before, it could jump by the height of a row or more.
- f95d954: `lr-data-grid` with a fixed row height and many rows scrolls sideways without dropped frames in Chromium. Vertical scrolling, sorting and filtering also take less time than in 38.4.0.
- 454c7ce: `lr-data-grid`: rows keep their height when `selectable` is turned on or off. With a small text or a small `--row-height`, the checkbox made each row a little taller, so a grid scrolled to its end moved.
- d008332: `lr-data-grid` with a visible vertical scrollbar no longer renders again right after its first display.
- 5f96e1f: A Node process that prepares chart or table data with `@aceshooting/lyra-ui/utilities/data-preparation.js` ends when its work is done. It stayed open before, because the channel that spreads the work over several turns kept it alive.
- 64c759b: `lr-date-time-input` keeps the selected instant when you temporarily erase part of the date and restore it during a repeated daylight-saving hour. Previously, restoring the same date could move the submitted time back an hour.
- 8a4a430: `diagnoseLyraHydration()` now reports a nested component whose first update is waiting for an unregistered shadow host. Previously that component could keep the whole page's diagnostics from returning.
- 64c759b: - `lr-diagram-viewer` now returns the result of each `copySource()` call independently of event listeners. Superseded calls resolve to `undefined`.
  - `lr-notebook-viewer` finds plain text across ANSI style changes and ignores malformed text arrays. Collapsed outputs no longer split every hidden line during rendering.
- 454c7ce: `lr-slider`, `lr-data-grid` and `lr-gantt` follow their own `dir` attribute in every part when the page also sets the opposite CSS `direction` on them.
- 1a0239b: A server-rendered `<lr-divider with-label>` keeps its label when the page becomes interactive; before, the browser replaced the label and its lines with new elements.
- 64c759b: Keep document library update dates unchanged when a local search filter edits its input date.
- 64c759b: Queued searches in `lr-document-compare` no longer run against a replacement diff. In `lr-pptx-viewer`, starting another search from a diagnostic listener preserves its matches, and each new search clears previous highlights only once.
- 9a2ace6: A draft typed in a table cell stays in its column, or is saved for that column, when the columns change places. Before, it could be saved in another column. The Gantt chart keeps the focused row in place while the window scrolls past it, shows the current-time line on time after a daylight-saving change, and removes it when its time is past the end. The Kanban board does not shift by one gap when the focused card leaves the view. The log viewer keeps the focus on the Copy button of an entry that scrolls away, and on its entry when a filter hides earlier ones. An SVG graph draws restored positions after a drag. A glass surface in a slot is measured when the wrapper around the slot turns to glass.
- 1ba893e: - `lr-gantt`: a drop requests no change when a listener of the same pointer or key event has just turned `editable` off.
  - `lr-chart`: a range band no longer joins the stack of a line whose `stack` is `lr-band-` and a number.
  - `lr-table`: the search passes the name of the field to `toJSON(key)`, as `JSON.stringify()` does, so a row no longer disappears from the results because of a nested value that depends on it. The name of a field that `toJSON()` leaves out no longer matches.
  - When a comment has more than 64 reactions, `lr-comment-thread` says it reads only the first 64, even if none of them can be shown.
  - `lr-context-meter`: many tiny bands take at most half of the used share of the track, so a large band stays visible in a narrow meter, also in forced colors, and the bar never looks fuller than it is. The seam between two bands no longer adds to their width.
- 346b723: Changed behavior: the Blob in `lr-attachment-open` of `lr-email-viewer` keeps its type only for raster images, audio and video. Any other attachment content has the type `application/octet-stream`; the declared type is in `detail.attachment.mimeType`, as before. `lr-ebook-viewer` treats the files of a book the same way, and its pictures and style sheets still show. SVG picture files of a book now use `data:` addresses, so a page with its own Content Security Policy needs `data:` in `img-src`. A chapter whose drawings copy themselves too often shows them empty instead of blocking the page.
- c0f5bfc: `lr-ebook-viewer`: a search that is cleared or replaced while its match is still opening keeps the place shown before. The book used to end at the dismissed match. A search that replaces it is no longer called off by the late position reports of the book, and a failure on the way back is reported with `lr-render-error`.
- f7043d6: Reduce memory use when migrating components with many slotted children and speed up scans of files with many templates or unrelated CSS rules.
- 8a4a430: When emoji data is already cached, `lr-emoji-picker` now keeps its server-rendered controls in place during hydration and fills the grid after the first update.
- 8a4a430: Keep evaluation dashboard run and metric actions tied to the currently visible records when a host updates them during a click.
- 8a4a430: `lr-export-button` ignores clicks on a format removed before the menu updates. A format that moved in the menu still works by its ID.

  `lr-diff-view` reuses line buffers when pairing edits and skips temporary arrays when indexing lines.
- 15bc3d0: - `lr-sparkline` with `fill-style="gradient"`: the `fill` part is now a group that holds the gradient and the area path. A fill color token set through `::part(fill)` colors the gradient; a plain `fill` property there changes only a solid area.
- 9b0818c: Markdown and highlighted code appear faster. `lr-markdown` and `lr-markdown-core` place the cleaned content directly in the page and keep focus and open details when a new render gives the same result. `lr-code-block` and `lr-code-block-core` read each line at most twice instead of four times.
- 9b0818c: Opening and closing menus and tooltips costs less. `lr-menu-item` and `lr-dropdown-item` with a plain text label no longer read their name again each time the menu opens or closes, and `lr-tooltip` reads unchanged content fewer times per opening.
- f3a5a63: - The color picker keeps its keyboard focus ring visible at the top corners of the grid.
  - Word clouds underline only the word under the pointer.
  - Toasts show their shadows when the stack fits on screen. Long stacks still scroll.
  - Time fields line up with date fields while respecting custom button sizes.
- 315a8ce: - `lr-agent-question` accepts empty object schemas without waiting for a previous form or retaining its load error.
  - `lr-details` and `lr-accordion-item` honor reversals and vetoes from listeners before the first render.
  - `lr-neighbor-list` keeps the focused row tabbable after End in a list of variable-height rows, and still has a tabbable row after the reader scrolls away from the focused row and leaves the list.
  - `lr-grounding-summary` marks the selected claim and clears it when the component is removed from the page and when the claim is no longer shown, also when the same data returns before the next render.
- dc2bb22: The whole height of `lr-input`, `lr-number-input`, `lr-duration-input`, `lr-phone-input` and `lr-date-input` takes a press when an exact control height is set. The text field, the password button, the step buttons and the date actions fill the row, so a tall touch-sized field has no strips at the top and bottom that do nothing.
- 346b723: A press at the top or bottom edge of a tall text field reaches the field, whatever makes the row tall: an exact or minimum control height, a large size, a touch screen or a tall icon or label inside. This covers `lr-input`, `lr-number-input`, `lr-duration-input`, `lr-phone-input`, `lr-date-input` and `lr-time-input` with their clear, step, password and picker buttons. In `lr-time-input` a press above or below the hours or minutes focuses them.
- 64c759b: File intake reads each file's size once per batch entry so the size checks and remaining byte allowance agree.
- 64c759b: File tree rows use the full path for both the visible and accessible label when a provider supplies a name containing only whitespace.
- 64c759b: Keep the reset value consistent across filter bar events when a listener replaces the value during reset. Removing a filter chip no longer formats the old chips again before updating.
- 64c759b: Ignore stale filter removals in the graph query builder and stale aggregation edits in the pivot table after the host replaces their data. Keep Kanban cards visible after moves when their IDs and labels come from class getters. Reduce repeated work in pivot field lists and Kanban keyboard navigation.
- 8a4a430: Update edge fades on `lr-otp-input` and `lr-segmented` and restore keyboard scrolling in expanded `lr-widget` bodies on the first layout pass. Scrolling no longer scans every observed child to refresh its size.
- 9f3dd05: `lr-context-inspector` loads its citation badge and empty state only when they appear.
- f7043d6: - Flame graphs preserve supplied frame IDs and respect focus or profile changes made by selection listeners. Zooming clears stale tooltips, and keyboard navigation stays usable for extremely small frames.
  - Flow canvases support forms in cards and overlays, keep connections within the current graph and offer a retry when list or editing code fails to load. List mode stays read-only while loading. Dragging a minimap back to the starting point restores the viewport.
  - Funnels report truncated input even when no retained stage can be displayed. Gantt previews leave undated tasks unscheduled, and milestone summaries show a consistent end date. Gauges honor a role assigned immediately after insertion.
- 64c759b: Flow controls and minimaps stop driving a previous canvas as soon as the target changes. Run status leaves the previous canvas’s labels and decorations alone. A partial wheel gesture stays with its original canvas. Fully visible flow diagrams reuse the ordered scene when the keyboard cursor moves.
- 0bc646b: `lr-tree`, `lr-task-list`, `lr-stepper`, `lr-neighbor-list`, `lr-knowledge-base-admin`, `lr-color-picker`, `lr-markdown-editor`, `lr-rich-text-editor` and the lyra-gen inspector keep keyboard focus when the focused row, step, button or panel goes away, also when several go at once. Focus moves to the next one left, else to the one before, else to the component. A closed tree branch hands it to its row. Focus you moved elsewhere stays there. In `lr-task-list`, the first row took over before; the tab stop a list starts with is unchanged.
- f95d954: Keyboard focus stays in place when the focused row, button or view disappears, is disabled or changes position. It goes to the next remaining row, else to the one before, or to the component when nothing is left, and never away from a field you use elsewhere. This covers the log, JSON and XML viewers, the image editor, charts, test results and lists. In `lr-waterfall-chart`, focus went back to the first item before; the tab stop a component starts with is unchanged.
- 2011cc6: - `lr-graph-query-builder`: when the last type that fits is added, the focus moves to its chip instead of getting lost.
  - `lr-data-grid`: a focused row checkbox keeps the focus when its row is far out of view and the columns, the row class or the selection mode change. Before, in a long grid, Space could then select a different row than the one whose checkbox had the focus.
  - `lr-knowledge-base`: a set `--lr-icon-button-color` now also applies to the row actions on hover and press.
  - `lyra-ui check-tokens` names a similar token only when it is close to the unknown one.
- 1aa8112: In forced colors the pointer outline is now visible on every control that is filled with the highlight color: the current breadcrumb of `lr-flame-graph`, the toolbar of `lr-image-viewer`, the highlight action of `lr-diff-view`, the header of `lr-activity-feed`, the selected days and months of `lr-date-picker` and the chosen granularity of `lr-period-picker`. The bands of an interactive `lr-context-meter` show hover and press there too.
- 454c7ce: - `lr-chat-composer`: disabling it while the focus is in its "More" popup moves the focus to the nearest control instead of losing it.
  - `lr-agent-question`: a key still held from the previous question no longer types into the next one.
  - `lr-checkbox-group`: an option leaves the value at once when an element around it moves out of the options.
  - `lr-radio`: a change of its `slot` attribute puts it into or out of its group at once.
  - `lr-accordion`: `collapseAll()` asks each open item once, also right after items were added.
  - `lr-condition-builder` and `lr-graph-query-builder` name their limit also when no entry of a cut list could be used, and a later field no longer hides an earlier cut.
- 8a4a430: Form controls now preserve native argument checks for `setAttribute`, `removeAttribute` and `toggleAttribute`. Calling `setAttribute('disabled')` without a value throws a `TypeError` and leaves the control unchanged.
- 25c8704: - If a new row and its defaults would exceed the form limit, `lr-tool-param-form` keeps existing entries, shows an error and sends no edit events.
  - A disabled approval queue or tool timeline no longer leaves the approval dialog waiting for a decision.
  - `lr-comment-thread` checks that an action is still allowed after the request. Disabling the thread for a moment keeps unsent drafts. A Restore button for a previous checkpoint cannot open confirmation for its replacement.
  - `lr-chat-viewport` and `lr-rubric-form` follow controls registered later in their own scope. Replacing a swatch palette no longer drops an immediate focus or click.
  - In dark mode, highlighted code lines keep their background behind the text in both code block variants. Charts ignore activation when the data has changed since the displayed marks were drawn.
  - `lr-data-grid` updates row keys, replaces formatted content with plain text and refreshes visible columns backed by the same data as a hidden column.
  - After server rendering, gauges preserve the supplied role and accessible name, and emoji grids reflow when shown or resized.
  - Date changes report the value from before the pick even when an input listener writes a new value. The keypad ignores extra digits in a full masked field.
  - Labels referenced by `aria-labelledby` include hidden details when an ancestor hides the label. A picker's own hidden option slot leaves its labels unchanged.
- f7043d6: Staged keypads respect password visibility and keep passwords out of announcements. Revealing a secret in a key-value editor affects only that row. Rebinding up to 10,000 complete entries preserves form data, and the editor reports incomplete snapshots before submission.

  Keypads count formatted input limits against the stored value. Duration and time fields revalidate unit and reset changes immediately, and time pickers offer seconds when the step grid requires them. Localized numbers keep invalid drafts through a language change.

  Keypads and locale pickers handle presses inside closed shadow roots. Locale pickers refresh their language list on reconnect. Emoji pickers offer a retry after a failed language reload, respect newer focus moves, and keep keyboard navigation available after filtering or scrolling.
- ef313f2: Canceling a click on a label or its enclosing form prevents the labeled control from taking focus or changing value.

  When child elements register late in a scoped registry, reorder lists update their move buttons, tables focus the empty heading after the last row disappears, and viewers apply translations and link settings.

  Accessible names from slotted content keep explicitly referenced text and omit hidden details inside visible labels.
- 11a1c87: - `lr-chat-viewport`: a transcript whose only row is a form with fields named `scrollToIndex` and `scrollContainer` is shown as an ordinary row. It was taken for a virtual list, and the viewport did not render.
  - `lr-section-nav`: a link to a form focuses it and scrolls to it, also when a field of the form is named like a DOM member, such as `focus`.
  - `lr-code-block` and `lr-code-block-core`: a block that is moved while the grammar of its language is replaced or removed follows the change. `lr-code-block-core` could stay on its loading skeleton. A `<template>` that is removed while `code` is set is no longer kept in memory.
- 6e599a2: In week mode, changing `firstDayOfWeek` on `lr-date-input` updates the submitted week before the next render.
- f7043d6: Gantt charts and schedulers place tasks and events that start together faster.
- 454c7ce: Charts and selection controls skip list formatting for a single label while keeping the same accessible name.
- 11c0413: Form controls keep what the user chose. A checkbox group submits exactly the options that are there after several changes in one step, and an option checked by the application wins over an older value or a restored one that still waited for its options. The color picker marks the swatch that was picked when several have the same color, and ignores a press that ends after the swatch under the pointer got another color. The key-value input keeps the line breaks of a value when its field is edited, and tells how many entries of a value or a paste did not fit. The search query input keeps unfinished text when new facets arrive with the value handed back. The phone input keeps the caret beside the same digit in every script. The tree select loads a branch again when it returns with its parent. A chip that leaves a chip group, loses its value, or is no longer managed because `selection` is `none` gets its own `toggleable` and `selected` state back. Code pasted into the rich text editor has no extra empty lines, and the suggestion popup stays at the caret in an enlarged panel.
- 7bbf153: The development build now warns when `lr-tree`, `lr-select`, `lr-combobox` or `lr-dashboard-grid` was moved into a frame or window without Lyra and creates child components there: "<lr-tree-item> elements are not registered in the requested owner document". The guide explains how to use Lyra in frames.
- e02d188: The React, Vue and Svelte types accept every value that a property setter accepts. Examples are a `Set` for `selectedRowKeys` and `expandedRowKeys` of `lr-table`, a boolean `schema` in `lr-json-schema-viewer`, `autocorrect={null}`, and `null` for `name` and `value` of form controls. The manifest gives `lr-rubric-form`, `lr-token-input` and `lr-transfer-list` a reset default of their own value type instead of an empty string.
- 8a4a430: At 10,000 selected nodes or edges, `lr-graph` skips additions to the full list that used to send a null `lr-selection-change` detail. You can still remove or replace selections. Graphs and legends also do less work when updating type colors and visibility.
- 8a4a430: `lr-knowledge-graph-explorer` now shows the current community name in source-backed details. `lr-embedding-explorer` ignores clicks and key presses on old WebGL list rows as soon as you replace the points. Both explorers reuse more of their existing data indexes.
- 454c7ce: Let a knowledge graph explorer center a node when focusNode() is called immediately before insertion.
- 2011cc6: `lr-knowledge-graph-explorer` asks before it clears filters. The button that shows all types sends `lr-hidden-types-change-request`. Opening an entity outside the filtered list first looks it up, then asks for the selection and the hidden types, and only then clears the search and shows the types, with their events. A refused selection or an unknown entity leaves the filters as they are, and changes that a listener makes meanwhile are kept. The list never asks the source for more than the current filters allow, so `focusNode()` resolves `false` in the list for an entity they leave out.
- 31dbe96: - Graphs and other 3D views: a click or tap right after a resize, a data change or while the glow effect loads acts on the item you see at that place, and does nothing if the picture is no longer current. In the `graph-gl2` engine this also holds for `pick()`.
  - `lr-graph`: when the data changes while the graph is out of view or in a background tab, the former graph is released from memory at once. The new graph is drawn when it is visible again.
  - `lr-graph`: an SVG graph that you move in the page while its code still loads is drawn. Before, it could stay a placeholder.
- 2011cc6: `lr-graph` with the canvas renderer starts a zoom or pan of a large graph from the picture already on screen instead of painting every node and link again, and paints again after the browser has restored a lost canvas.
- 454c7ce: SVG graphs keep their drawing in place while selection or dimming changes. Keyboard navigation and accessible selection states follow the same nodes and edges.
- 31dbe96: `updateComplete` of an `lr-graph` in the 3D view now also waits until the code that draws the view has loaded. It could resolve earlier, so `updateComplete` was no sign that the graph could already draw or answer a click.
- 2011cc6: `lr-graph` with the canvas renderer zooms large graphs with far fewer full repaints. Crossing the zoom level at which node labels appear or disappear, and zooming out while everything drawn is already painted, no longer repaint every node and link. Selecting a node of a dense graph now always shows its label, the keyboard focus ring follows the cursor while the view still moves, and leaving the 2D view frees the bitmaps of the last gesture.
- 29035f1: - In `lr-data-grid`, setting `frame` updates an existing `appearance` attribute, without adding one to pages that omit it.
  - `lr-locale-picker` shows no empty flag column when none of the flags can be loaded. When some load, the names stay in line.
  - `lr-image-editor`: assigning `editState` reports the change under that name to `willUpdate()` and `updated()` of a subclass, also when the edit is the same.
- 64c759b: Data grid `updateCells()` now refreshes custom filters, sort order and footer totals when they depend on a field patched in another column.
- 1de24c9: The migration and usage checks now print repeated warnings once with all their locations. JSON reports keep each occurrence. When migrating from Lyra 38, the tool uses the components it finds across the scanned files to narrow event warnings and keeps uncertain cases for review.
- 8a4a430: - `lr-stack-trace` ignores a frame activation from the previous trace while a replacement is rendering.
  - `lr-browser-frame` stops dispatching `lr-stop` as soon as `withoutControls` is set.
  - `lr-json-schema-viewer` ignores a node activation from the previous schema snapshot while a replacement is rendering.
- 705432a: In happy-dom, `FormErrorSummaryController` can connect to a form and read its labels. The DOCX editor keeps its mount when siblings change. You can import `@aceshooting/lyra-docs/docx` and `@aceshooting/lyra-3d/graph-layout` when `AbortSignal` inherits its `aborted` getter.
- 8a4a430: Reuse the resolved bins when stacking categorized samples in `lr-histogram` and `lr-histogram-core`, and skip per-bin interval lookups for default labels.
- 346b723: Respect canceled clicks, key presses and pastes in form controls, navigation and document editing. Keep the current selection, popup or form value when a listener refuses a change.

  Report restored date and time values as input, and commit task list edits on blur even when the editor started without focus.
- 454c7ce: Pointing at, moving to or selecting one item no longer renews the whole view:

  - `lr-flame-graph` paints only the outlines when the pointer or the keyboard moves to another frame.
  - `lr-heatmap` paints only around the old and the new cell when `selectedCell` changes. It still paints every cell when `cellColor` is set.
  - `lr-pivot-table` keeps the values of its table while the focus moves. A field's `format` function still runs with every move.
  - `lr-sankey`, `lr-treemap` and `lr-choropleth` keep their marks while only the tooltip changes.

  `lr-flame-graph` and `lr-heatmap` also paint again when a font finishes loading and when the browser restores a lost canvas.
- 8a4a430: After hydration, `lr-emoji-picker` keeps your scroll position when focus follows an emoji to a new row after the list changes.
- 64c759b: `diagnoseLyraHydration()` now skips form controls named `shadowRoot` when looking for open shadow roots. Multiple controls with that name could prevent the check from returning any results.
- e463c93: - `lyra-ui init-agents` works in projects where `.claude/skills` is a link to `.agents/skills`, or `.claude` a link to `.agents`. It replaced its own link with one that pointed to itself, so no agent could load the skills. Run it again to repair such a project.
  - `lyra-ui-migrate` and `lyra-ui init-agents` leave a file that is not UTF-8 unchanged and report it. They used to replace its accented characters. The migration report names it `FILE_ENCODING_REVIEW`, and `--check` fails until the file is converted.
  - The Vue guide and example show the `isCustomElement` option. Without it, Vue warns about each `lr-*` tag and `v-model` does nothing.
  - The `/lyra-ui:migrate` command says that `--diff` only shows the edits.
- 231ad09: Components keep settings supplied before their custom elements are registered. Radios and toggle groups preserve their selections, popovers respect separate groups, and the lightbox starts without announcing a navigation. Maps load the selected engine, push-to-talk honors toggle mode, and pages and responsive panels use the requested breakpoints.
- c192324: - Toolbars keep keyboard navigation working when a slotted form contains fields named `getAttribute` or `hasAttribute`.
  - The attachment trigger keeps keyboard focus when switching between one action and a menu.
  - A linked card inside another card handles its own clicks. Disabling the inner card also keeps those clicks off the outer card.
  - Looping carousels stop copying at a slide that cannot be copied, so the next slide never appears out of order.
  - An accordion stops closing other items when a collapse listener switches it to multiple mode.
  - Arrow keys, resizing and positioning follow the rendered text direction in app rails, split panes, carousels, navigation menus and dashboard grids.
  - PDF search waits for the matching text to render on a distant page and respects newer navigation.
  - Table viewers recalculate the visible columns after a reconnect or source error. Spreadsheet sheets starting beyond the read window report the existing size limits.
  - Migration review now catches popover anchor assignments in inline handlers and shorthand bindings.
  - Generated forms keep working when fields share names with browser methods. Changing a generated table's sort column restores the default direction when no direction was specified.
- 454c7ce: An `anchor` set together with a new document now also works in the calendar, contact, HTML and SVG viewers when `scrollToAnchor()` was called in between. A jump asked of a refused document no longer lands in the next one, and a jump is no longer lost when you set a property that the viewer does not use at that time. In `lr-document-compare`, a jump right after a new `anchor` or `view` reports one result and leaves folded lines folded, and setting the same `anchor` again jumps again. `lr-data-grid` keeps the focus in a group row when its checkbox goes away. The migration tool also reports quoted keys of `GraphGl2Data` objects.
- 7bbf153: In document viewers and `lr-av-player`, a `scrollToAnchor()` call made while no document is set now always waits for the first document that you set. Before, it could end when `src` was cleared and set again in one task, and in `lr-av-player` it always ended. In `lr-docx-viewer`, a call made while the former document is still on the page now reaches the document that replaces it.
- 94ef073: A table cell opened for editing by double-click keeps the typed text when the table renders again, also when the row gets a new value. The editor still closes when its row is removed.
- 94ef073: Enter in an untouched model or voice field keeps the chosen id instead of storing its display name. Message feedback keeps edited reasons after a failed removal of the rating. The date picker moves its Tab stop to a date set by the application. The key-value input reports entries that were cut from a JSON object or from .env text.
- a33dedb: - `lr-source-picker` and `lr-retrieval-results` report the final selection when a listener replaces the available items. Returning to local results also clears selections that only existed in the provider.
  - `lr-source-picker` keeps focus where a listener moved it and ignores bulk actions when the set of sources changed before activation.
  - `lr-graph-legend` ignores clicks on removed types and announces the current label for types that remain.
  - `lr-gauge` keeps an explicit `aria-label` even when it matches the caption at the time it is set.
- 94e7718: - `lr-otp-input` leaves a code unsubmitted when an input listener changes the required length, restores the form or moves the control before completion.
  - `lr-confirm-bar` keeps a replacement proposal undecided if returning focus after a deferred approval or denial changes the proposal.
- 94e7718: - `lr-image-editor` stops drawing at the same limit used when restoring annotations. Changing the source clears an unfinished shape from the preview.
  - `lr-data-grid` keeps a draft or undo from moving to a previously hidden duplicate row after a key change. Select edits retain the value's type when the options are reordered, and cancel if that option disappears.
- 6cf99bc: - `defineLyraLook()` preserves non-enumerable data and symbol keys on the frozen copy.
  - Radio menus honor submenu assignments changed by a selection listener.
  - The histogram and scatter plot guides explain exact bin boundaries and numeric labels.
- 11c0413: - Pressing Enter in an untouched model or voice picker keeps the selected ID when the catalog renames it.
  - A new video honors an explicit start time even when it matches the previous video's position.
  - The sequence strip restores keyboard focus when a summary fails to load, unless focus has moved elsewhere.
- f3a5a63: A click on an external label no longer activates `<lr-button>` when a later listener, for example one on the document, cancels it. An unsupported `size` on a checkbox group leaves the size of each checkbox alone.

  A searchable catalog picker in a scoped registry without `<lr-combobox>` names the missing element in `lr-load-error` and registers nothing on the page. The color picker follows the theme for `ButtonShadow` and for relative colors that contain a comment.
- f7043d6: - `lr-pdf-viewer`: search marks no longer cover the word they mark. The default colors are translucent, and an outline shows the active match. Use a translucent color for `--lr-pdf-viewer-search-match-bg` and `--lr-pdf-viewer-search-match-active-bg` too.
  - `lr-ebook-viewer`, `lr-html-viewer`, `lr-svg-viewer` and `lr-pptx-viewer`: a `max-height` below `10rem` is kept.
  - `lr-openapi-viewer`: the navigation keeps `--lr-openapi-viewer-navigation-max-block-size` in a narrow place too.
  - `lr-notebook-viewer`: a search for spaces only is a cleared search, which a language change no longer repeats.
  - `lr-attachment-trigger`: hover and press step from the colors set with `--lr-icon-button-bg`, `--lr-icon-button-hover-bg` and `--lr-icon-button-color`.
  - `lr-multi-split`: a pressed divider steps from `--lr-multi-split-divider-hover-color`.
  - `lr-av-player`: the current transcript cue keeps its own color under the pointer.
  - `lr-step`: marker size, connector and gap tokens count on `::part(step)`, `::part(marker)` and `::part(connector)`.
  - `lr-file-input`: `--lr-form-control-focus-shadow` counts on its parts.
  - `lr-lightbox-item`: the play glyph follows `--controls-background` and `--controls-color`.
  - `lr-flag`: `shape="circle"` stays round when only its height is set.
  - `lr-image-editor`: the focus ring of the comparison stays visible under the pointer.
  - Forced colors: `lr-audio-waveform`, `lr-page`, `lr-lightbox-item` and the close button of the active `lr-tab` show hover and press. Locked steps of `lr-stepper` are gray.
- f7043d6: - `lr-style-panel`: retrying a failed reset keeps every choice made since. A style pick whose stylesheet loads after the panel moved to another document no longer changes or reports anything there, and a failed pick is forgotten with the move.
  - `lr-tour`: a step whose distance, placement or padding changes while its positioning code loads still takes focus, and the tour ends with `unavailable` when that code cannot be loaded. Before, an invisible step could block the page. A tour that was open before its `steps` arrived sends `lr-after-show` and `lr-after-hide`.
  - `lr-transfer-manager`: the overall percentage is exact: 29 of 100 bytes is 29%, no longer 28%. A finished transfer whose own `statusText` is removed is announced with the words that replace it.
  - `lr-copy-button`: a click right after a new `value`, `from` or `valueProvider` reports the result of that copy.
  - `lr-diff-view`: in `layout="split"`, a highlight button no longer shifts one side against the other. A windowed split diff names the old and new side of each cell, and the cells have the part `side`. Text over the limits is refused without splitting all of it first.
  - `lr-mention-popover`: a click on a row of a closing list, or on a row that is no longer offered, selects nothing. `lr-mention-close` stays silent when a `lr-mention-select` listener closes the list.
  - `lr-export-button`: an export that the application takes over clears an earlier error also when it sets `loading` at once. Opening and closing the menu in one step sends no event and cannot open it. A format at any place of a sparse list is offered.
  - `lr-icon`: a page whose `<base>` points to another origin can use sprite sheets of its own origin.
  - `lr-counter`: a new `duration` that the date or `direction="up"` leaves unused no longer resets the running time or a pause.
  - `lr-number-ticker`: value changes during the delay no longer start the delay again.
  - `lr-random-content`: a sequence that wraps is returned, reported and announced in the order it is shown.
  - `lr-element-picker`: Enter or a click no longer picks a highlighted element that was excluded since.
  - `lr-intersection-observer`: a new `threshold` takes effect also when the array of the former one was changed.
  - `lr-json-viewer`: copying a row with the key `toolbar` no longer marks the button for the whole document as copied. Cleared data is released.
  - `lr-retrieval-results`: a long metadata key wraps inside its row.
- 454c7ce: - `lr-code-editor`: a caret move in wrapped text no longer measures every line number again.
  - `lr-transfer-list` and `lr-tree-select`: scrolling, clicking and arrow keys no longer search the whole list again.
  - `lr-tab-group`: changes inside a panel no longer wake the group.
  - `lr-date-picker`: a day hover no longer formats every year of the caption select again, nor does a range pick without `isDateDisabled`, `minRange` and `maxRange`.
- 7bbf153: `lr-zoomable-frame` no longer goes through its whole inline document at each zoom step. In time mode, `lr-sequence-playback` calls `valueFormatter` only while the text of the step is shown.
- 1ba893e: - `lr-lightbox`: with `min-zoom` above 1, the zoom button, the `zoomed` state and swiping match the image after a slide change, after reopening and after `without-zoom` is turned off. The zoom button then switches between the lowest zoom and one step above it; before, it could do nothing. A video or custom slide never counts as zoomed, so swiping works there.
- c6764f0: Pages with many components appear faster when a visitor prefers reduced motion, more contrast or forced colors.
- 454c7ce: Updates cost less. `lr-todo-list` no longer writes out every item to find its row again when the items at the start of the list are unchanged, and `lr-input`, `lr-number-input` and other controls without `aria-describedby` look for a description once per step of an update.
- 05b7cae: The link rules now always judge the address that the browser opens, and count SVG references the way it resolves them. This applies to `lr-markdown`, the document, notebook, OpenAPI and ebook viewers, icons, and links pasted into the DOCX editor.

  `lr-ebook-viewer`: SVG animations keep running for positions, sizes, transforms, plain colours, outlines, text size, blur, stroke widths, opacity, visibility and stop colours; animations of other attributes are left out. References in SVG drawings must be written plainly, as `url(#id)`; `var()` still works in `fill`, `stroke` and functions such as `blur(var(--size))`. The same now holds for `mask`, `clip-path`, `filter` and `backdrop-filter` in the `style` attribute of any other element; masks made of pictures and gradients stay.
- 346b723: Links inside SVG drawings and MathML formulas follow the same rules as other links. The `links` setting of the document, notebook and OpenAPI viewers covers them, and `internal-link-prefix` of `lr-markdown` routes them through `lr-link-activate`. With `without-images`, SVG elements other than links no longer load other files; `#fragment` references keep working.
- a7aacc8: Reduce the initial download for `lr-combobox` and `lr-select` by sharing option handling and rendering directly from the current listbox state.
- 31dbe96: Lists, tables and trees after a change of their data or styles:

  - `lr-bar-list`: when the focused row is removed right after it got the focus, or in a list rendered on the server, the focus goes to the next row.
  - `lr-table`: Tab reaches a row and a header also after a style sheet has hidden the one that was in the tab order.
  - `lr-data-grid`: a key press is no longer lost when the page changes `rowDetail` or `rowClass` during it. Grouped rows are sorted once instead of twice.
  - `lr-virtual-list`: with an indexed `source` that has `keyAt` but no `indexOfKey`, rows that moved keep their measured height, and `lr-load-more` also fires for other rows of the same number with the same last key.
  - `lr-virtual-list`: a smooth jump in a list with hundreds of thousands of rows ends at its row when many rows are added on the way.
  - `lr-task-list`: each of several tasks with the same `id` keeps its own height in a list of more than 1,000 tasks.
  - `lr-trace-tree`, `lr-span-waterfall`: the smooth scroll to a distant active span ends with the span in view, also when the rows on the way have different heights.
  - `lr-trace-tree`, `lr-span-waterfall`, and `lr-task-list` in Safari: the rows in view stay in place while the reader scrolls up into rows that were never shown.
  - `lr-tree`: the scrollbar of a large tree has its final length when `::part(toggle)` sets the size of the controls, also after a later change of that size.
  - `lr-csv-viewer`, `lr-dataset-viewer`, `lr-spreadsheet-viewer`: data that was refused because of a limit is shown once the limit is raised. The order of setting data and limits does not matter anymore.
- 454c7ce: An open `lr-combobox` or `lr-select` no longer stays invisible when it is closed and opened again in the same moment, or when a listener keeps it open, while its position is still being computed. An `lr-combobox` whose list cannot be placed now closes, as `lr-select` does, instead of staying open unseen.
- 94ef073: Lists keep up with changing data. The to-do list keeps the focus on the chosen item after its action. The sequence strip returns the focus after a new revision of its source. The tree select keeps the active row on its item while branches load, and closes a branch whose loaded items were replaced. The transfer list shows its rows after a long list shrank and grew again, and a Shift selection starts at the row that was chosen. The virtual list asks for more rows after a new array of the same or a smaller length (an unkeyed indexed source must change its length), and measures all group headers that stay on screen.
- 929fc1e: A visible `lr-lite-chart` now exports its SVG and PNG with the plotted data immediately after `updateComplete`, even before the browser reports the first plot size.
- 8a4a430: Clicking a legend entry while `lr-lite-chart` replaces its datasets no longer hides a series in the new chart.
- d5d6507: In development, `lr-live-chat` now warns once per page for each retired option. Replace `hide-history` with `without-history`, `hide-usage` with `without-usage` and `show-metrics` with `with-metrics`. The old names have no effect.
- 454c7ce: - The context inspector no longer shows "Copied" for content that has changed since, and `diagnoseLyraHydration()` reports a detached element with server markup instead of waiting for it.
  - Generated views send `lr-gen-warning` when a hidden repeat leaves out items.
- 7bbf153: Timelines with `collision="stack"`, the resource view of `lr-gantt` and `lr-scheduler` stay quick with much data: stacking many items at the same place, scrolling through resources and moving an event with the keyboard no longer go through all the data at each step.
- 7bbf153: - `lr-map`: the notices about too many markers or anchors appear only while a map is shown, and they come back when the map is created again, for example after a new `mapStyle`.
  - `lr-map`, `lr-chart` and `lr-lite-chart`: when you move one of them in the page or into another shadow root or document, its open panel, drawing or tooltip keeps its place above the page, still closes with Escape and keeps the focus.
- 0b03ecc: Removing the `center` attribute of `lr-map` restores the default coordinate pair `[0, 0]` even before the map loads.
- f7043d6: At high zoom, `lr-map` now shows ground tracks and reports a partial scene when elevated paths and arcs would exceed 262,144 pieces in total. The layers panel stays open when you press a choice inside a closed shadow root. Invalid legend entries leave room for valid labels, and the map announces when the saved category limit prevents a hide.

  Large maps release removed overlay data sooner and reuse marker positions during resizing. `lr-pdf-viewer.getOutline()` returns an empty list when the PDF outline cannot be read and stops looking up destinations after you switch documents.
- 8a4a430: Importing the package root now exposes `LyraMapImageExportError` without loading the map image capture code.
- 9f3dd05: `lr-map` can send the whole source when a change list would cost more. For automatic comparisons of 10,001 to 50,000 features, reuse at least half the feature objects. Larger collections exceed the automatic comparison limit.
- 64c759b: When map setup fails after the renderer becomes available, `lr-map` now removes it only once.
- 64c759b: `lr-map.fitToData()` now frames markers from adjacent world copies at their geographic longitudes. Updating a marker's label or color no longer asks the map to reposition it.
- f1bbd93: `lr-map` markers that only change position no longer have their name, language and popup attributes written again, so maps with many moving markers update faster.
- 454c7ce: Playback and drawing previews update the current map geometry without rebuilding unchanged layers. Replacing the map style restores the latest frame.
- 64c759b: In `lr-map`, a track leg spanning exactly 180° of longitude keeps its trail on the route the marker followed. GeoJSON updates use less temporary storage and replace the source when sending removed IDs would cost more than sending the remaining features.
- 8a4a430: `lr-markdown` and `lr-markdown-core` now highlight fences using mixed-case grammar keys such as `MyJson`. Distinct lazy grammar keys that differ only by case no longer share a load when there is no lowercase entry.
- 6c9c504: `lr-markdown` no longer freezes the page when a document's highlighted code is larger than the highlight cache, for example when a long answer is opened again or gets another code block. Code blocks that do not fit stay plain.
- 64c759b: `lr-markdown-editor` keeps spaces and line breaks around a URL when turning it into a link. Formatting a mix of plain lines and list items now gives each outer item one list marker.
- 64c759b: Masonry cards with their own text direction stay in the correct column. Reorder lists keep a move pending when it starts immediately after enabling controlled mode. Large lists allocate less temporary storage during moves, and scrollers skip redundant position reads.
- 7105276: - Dragging a time-range handle or pressing the track now follows the visible scale, including near either end and in right-to-left layouts.
  - The new `lr-tree.revealNode(id)` opens the ancestors and focuses the row unless the user moved focus during the refresh.
  - Editing outside the current Markdown selection no longer repeats an unchanged selection event.
- 1b9bbae: `lr-av-player` reports cue failures during playback and drops notices for sources that have already changed.

  Maps apply zoom limits to archives with an unspecified maximum and handle style changes while the previous style is still loading.

  Context menus keep the latest opening request while their dropdown loads and track form anchors even when fields share names with browser methods. Sheets and graphs keep keyboard focus on the intended control. Form summaries omit fields with no matching form.
- f7043d6: Sequence playback respects restarts from step listeners and keeps time accurately when switching between index and time modes. Playlist rows select the intended video even when the list changes during activation. Video previews follow horizontal scrolling and avoid duplicate thumbnail requests on reconnect. Zoomable frames release references to previous documents.

  Retrieval views render their empty states when data is initially undefined. Filtering the node palette from its search field skips a scan of the previous options.
- f7043d6: - `lr-attachment-chip`: a file set while its preview button is clicked is no longer reported with the URL of the previous file. A removed file is released from memory.
  - `lr-audio-waveform`: `currentTime` or `seek()` right after a new `src` or `data` moves the new clip instead of the old one. Without audio, `currentTime` and `duration` can be set in either order.
  - `lr-av-player`: a `mime-type` change that `kind` overrides no longer pauses playback or disables the timeline. The current cue of a slow cue source catches up during playback, and it is found again after a source change.
  - `lr-image-comparer`: a fractional `position` is also the value of its slider. Pointer edits still give whole numbers.
  - `lr-animation`: a form with fields named like DOM members, such as `animate`, is animated and accepted as `root`. Negative `iterations` play once, as documented.
- 346b723: The mention list now handles arrow keys immediately on opening and keeps the highlighted row when a fresh list has the same candidates. Returning to an active trigger after switching fields or windows asks for candidates again.
- 0bc646b: When the focused `lr-menu` item is removed, disabled or hidden, focus goes to the next item that can take it, else to the one before. It went back to the first item before; the item a menu starts with is unchanged. Items that arrive late no longer take the focus from a filter field in the menu header.
- d5d6507: Keyboard focus is no longer lost when the element that holds it goes away. `lr-menu` takes the focus back when an open submenu or its row is removed: it goes to the row, else to the nearest item left. A row that moves to another menu together with the focus keeps it, and a submenu of a closing dropdown gives none back. A menu that was empty gives the focus to its first item as soon as it has one again. `lr-neighbor-list` keeps the focus on a row when the list becomes short enough to show without virtual scrolling.
- 64c759b: Keep keyboard focus on a title moved within a menubar and skip unnecessary title checks during keyboard navigation.

  Reuse unfiltered command palette results and avoid rebuilding an index of all commands when search results change.
- a8886d8: - `lr-message-feedback`: a closed detail panel no longer adds to the width of the control, so other buttons of `lr-message-actions` stay in the same row.
  - `lr-message-feedback`: an error that appears or changes after mount is announced, and the submit button refers to it. It no longer marks the comment as invalid; only a comment over its length limit is.
  - `lr-message-actions`: `reveal-on-interaction` keeps the bar visible while the detail form of its feedback control is open.
- 64c759b: `lr-message-feedback` ignores a second thumb click during a submit or withdrawal request, even if a listener clears `pending`. `lr-message-actions` skips edit and regenerate requests when a click listener has already removed the action.
- e02d188: `lyra-ui-migrate` and the migration guide report more differences from Web Awesome and Shoelace. `<wa-tag-input>`, `<wa-video-playlist>`, `<wa-mutation-observer>` and `<sl-mutation-observer>` are now reported instead of renamed: their arrays are frozen, or their change event can report an empty selection. A write of `anchor` on `<wa-popover>` is reported, because a virtual element belongs on `virtualElement`. The advice for `wa-dialog`, `wa-drawer` and `wa-lightbox` says that the detail of `lr-hide` has `reason` and no `source`.
- 8a4a430: Changing `open` before the first render of a dialog, drawer, sheet, popover, dropdown or tooltip now supersedes a pending `show()`, `hide()` or `close()`. Reopened overlays stay visible and canceled transitions no longer emit stale completion events.
- dc2bb22: Mounted components update their text when the document language changes immediately before `setLyraLocale()`, even if the application has already read the new locale.
- 7561cc7: Overlays, toasts and `lr-virtual-list` rows no longer carry the code path for browsers without the native Popover API. Every supported browser (Chrome 120, Firefox 125, Safari 17 or later) has it. The check that told a native `:popover-open` selector from a polyfilled one and the replacement row positioning of `lr-virtual-list` are removed. Recovery after a failed `showPopover()` call stays.
- c6764f0: Allow `createLyraEvent()` to build typed events for `lr-native-time-input` and honor the cancelable flags for `lr-change-request` and `lr-invalid`.
- 454c7ce: `lr-navigation-menu` with `mobile-breakpoint="auto"`: a collapsed menu whose list is open now also measures its row again in Safari when a web font arrives late, and shows the bar if it fits.
- ac6f367: The End key of a long `lr-neighbor-list` now brings the last row into view. A key that a row of `lr-virtual-list` handles itself no longer cancels a running `scrollToIndex()`.
- 8a4a430: When a notification action fails to load, `lr-notification-list` shows the notice and retries on a later update.
- 8a4a430: Localized number inputs now read digits, separators, grouping and the minus sign from a single formatted sample when first using a locale.
- f95d954: Large virtual lists spend less time checking which rows need to rise above their neighbors when an overlay opens. Sticky cells in tables and data grids use the same check.
- 64c759b: `lr-otp-input` keeps the caret and empty cells in place when an input listener writes the same code back. Replacing an unfinished edit programmatically no longer emits a change for the replacement on blur.
- 346b723: `lr-dropdown`, `lr-popover` and `lr-tooltip` are exactly as tall as their trigger. In a flex toolbar with a loose line height the element used to be taller, which moved the trigger away from the controls beside it.
- 9a2ace6: - Live chat, both servers: the weather tools tell countries with similar names apart. "Republic of the Congo" no longer finds Kinshasa, and "Democratic Republic of the Congo" and "Republic of Korea" find their own places. "Republic of Georgia" and "Republic of Sudan" never mean the US states Georgia and South Dakota (SD).
  - `lyra-ui init-agents` also works when one skill directory is a link to another that does not exist yet.
- 454c7ce: Honor the uncertainty stripe color on a gauge fill and the size of a centered timeline marker when styled through their parts. Resolve empty canvas color variables consistently with CSS.
- 1691ef4: Map controls and legend groups now respect size, color and spacing tokens set on their parts. Toast items also accept the legacy show and hide durations on the toast surface.

  Charts reclaim the space of empty legends. Pressed controls keep a visible outline in forced colors on dialogs, drawers, emoji and time zone pickers, and toggles.
- 58f34fa: The previews in `lr-citation-badge`, `lr-entity-chip`, `lr-tool-call-chip` and `lr-app-rail-item` load without the code for moving, trapping and returning focus.
- 64c759b: - In `lr-pdf-viewer`, clicking overlapping highlights selects the last one in the list even when it is already active.
  - `lr-page-rail` ignores load and page changes from nested viewers when following a viewer without snapshots.
  - `lr-highlight-layer` stops accepting clicks and keyboard input as soon as you set `withoutInteraction`.
- 64c759b: Controls built with `FormAssociated(LitElement)` now emit `lr-invalid` when validation fails. Canceling the event suppresses the browser's validation UI.
- 94ef073: A video playlist no longer undoes the mute, volume, speed or caption choice of the viewer when a video finishes loading. A video given a new source together with a start position starts there. Sequence playback started from the overview reports its first step.
- e964835: Nonmodal popups load without the code that traps focus in a dialog. When a popup opens above a dialog, the dialog still keeps Tab and Shift+Tab inside it.
- 997fafc: Prepare large chart series faster by processing each batch of points together. Sampling, gaps and cancellation keep their existing behavior.
- 346b723: - `lr-pptx-viewer`: names in charts are shown as text, also in the box that appears on hover.
  - `lr-pptx-viewer`: SVG pictures in a presentation follow the same rules as in `lr-svg-viewer`. They need the optional `dompurify` peer; without it the placeholder for a missing picture is shown.
  - `lr-pptx-viewer`: the limits of a presentation now also apply to embedded fonts.
- 75b1301: `lyra-ui-migrate` keeps your variable when it renames a binding without a value. For example, Vue `:selected-id` becomes `:selected-key="selectedId"` on `lr-waterfall-chart`.

  When you move from Web Awesome or Shoelace, `lyra-ui-migrate` also renames the Svelte shorthand: `{appearance}` on `wa-sparkline` becomes `fill-style={appearance}`. A binding that sets a property, such as `.appearance` in Lit and Vue, gets the property name `fillStyle`. An upstream default is no longer added beside a Svelte shorthand, `v-bind:`, `v-model:` or Angular `[name]` binding of the same member.
- f7043d6: Adding or deleting a row or column in an `lr-rich-text-editor` table with merged cells now follows the visible rows and columns, so the text of other columns stays. A merged cell across the added or deleted row or column grows or shrinks and keeps its text. Deleting a column beside a short row keeps the remaining columns. A table that is already 12 columns wide, counting merged ones, takes no further column. Submitted HTML respects an empty link allowlist and changes to image settings made during edits.

  Large pastes use less memory, and replacing a document releases the previous selection and undo history. `lr-rubric-form` skips duplicate fields before processing their options and releases pending focus requests when removed.
- c6764f0: Pages with many tags, callouts or toasts respond faster when their texts change together: the remove button of `lr-tag` and the message observer of `lr-toast-item` follow new text with much less work, and `lr-callout` announces the changes of one moment together, in the same order as before. An `lr-callout` that closes or empties in the same moment is no longer announced. Its announcement now reaches the page a moment later in the same task: a test that reads the live region right after an `lr-callout` change must wait for it. An `lr-progress-bar` without slotted content appears faster.
- 2011cc6: - A set `--lr-icon-button-color` now also applies on hover and press in the conversation components, `lr-code-block`, `lr-markdown`, `lr-dialog`, `lr-drawer`, `lr-popover`, `lr-toast-item`, `lr-tool-result-dialog`, `lr-tool-select-dialog`, `lr-json-viewer`, `lr-poll-status`, `lr-flow-controls` and `lr-reorder-item`. The hover colour tokens still come first.
  - Searches find Greek words when the typed text ends in a capital sigma: viewers, `lr-diff-view`, `lr-terminal`, `lr-mention-popover`, `lr-emoji-picker`, `lr-node-palette` and `lr-eval-dataset`.
  - A `label` of white space only counts as no label in `lr-locale-picker`, `lr-emoji-picker`, `lr-search-query-input`, `lr-known-date`, `lr-widget` and `lr-dialog`, so the built-in name or the `heading` is used.
  - `lr-alert` and `lr-action-bar` finish opening and closing when a paused animation decorates one of their parts.
  - `lr-color-picker`: the focus ring of the slider handles is no longer cut off at the edge of the popup.
  - `lr-radial-bar`: the notice about omitted input has the CSS part `limit`.
- 454c7ce: `lr-prompt-input`: a capture listener hears `lr-mention-select` once, with its `trigger`, and only when the pick is inserted. It also heard the event of the inner list before, and `lr-mention-close`. `lr-menu`: a submenu that is removed no longer takes the focus when the user had already gone on after its focused element was removed, and focus on the page element itself counts as lost. `data-dialog` and `data-drawer`: a click event that is dispatched again opens the dialog of its latest element also when dialogs were replaced in between. `lr-mention-popover`: typing keeps the running placement of the open list, so the list no longer hides for a moment at each key, and the caret is measured once per key instead of up to six times, and not at all while the page scrolls.
- 823771b: Work that nobody waits for any more no longer reports anything. A viewer whose `src`, `code` or `format` changes while the former document loads does not fire `lr-load` or `lr-render-error` for that former document. Code for an optional part that fails to load after the part was turned off, such as map drawing, Markdown fences or a tool approval, shows no error and is requested again on the next use. A sequence strip or flow canvas whose code failed to load while it was out of the page loads it again when it returns. The autoloader skips elements that left its root before their turn.
- 8a4a430: Schedule a single countdown wake when poll status receives batched settings. Suppress stale refresh announcements when a due listener clears or restarts the countdown. Avoid sending unchanged aria-hidden mutations when random content advances.
- 48932f2: The migration tool preserves string quotes when adding or changing attributes and reports split opening tags for manual review. Its code-block warning names both public Shiki types. `check-usage` recognizes inherited locale and string overrides on companion elements. Both `check-usage` and `check-tokens` scan `.mjs`, `.cjs`, `.mts` and `.cts` files and continue past empty directories when other targets contain sources.
- 9f3dd05: Filled radar areas are now translucent, like filled line areas, so a later series no longer hides the earlier ones.

  This applies to `fill: true` on a series and to the chart-wide `area` attribute. Areas colored with `--fill-color-1` to `--fill-color-6` keep the exact color you set.
- 5b4b574: Pages with many `lr-radio-group` elements appear faster, and a changed value takes less work. A group no longer reads the rendered styles of all its options each time one of them connects, and it follows the size of its options only while button options can join.
- 0bc646b: `lr-radio-group` chooses its tab stop once after its options are placed, and its radios look up their group only when it matters, so forms with many radios appear sooner.
- d5d6507: Groups with many `lr-radio` options appear faster: an option that joins no longer makes the group visit all the others, and a plain text label is read once. With reduced motion, higher contrast or forced colors, every component gets its styles in one step.
- 7bbf153: `lr-map` keeps the latest data layers and restores feature selection when the browser recovers its WebGL context. If recovery takes longer than three seconds, the map shows a localized error and rejects pending readiness and idle waits. The notice clears when the context returns.
- 6d5f133: The audio waveform drops a seek if its listener replaces the clip or removes the waveform.
- f61d576: - `lr-table` handles clicks and keys inside forms whose controls have names such as `matches` or `closest`.
  - `lr-span-waterfall` and `lr-trace-tree` try to load the source view again when reconnected after a load failure.
  - `lr-scheduler` restores focus to a time slot in one render when a picked-up event disappears and the visible hours shrink.
- 1603a65: - `lr-data-grid` respects the requested initial page when loading rows from a server. Cell updates during a page or sort change leave rows from the other view intact when `rowKey` is a function.
  - `lr-document-library` returns to the first page when a local search, filter or sort changes.
  - `lr-graph` keeps the current zoom and pan when preset data changes. SVG hover follows the same node or edge across updates, and dragging a node moves it in large force layouts. In `lr-graph-legend`, a press on one type can no longer hide a replacement type.
  - `lr-flow-canvas` uses the first configured input when a connection ends on the body of a card. Connections also work with touch and inside closed shadow roots.
  - `lr-source-picker` and `lr-retrieval-results` ignore actions on rows that have disappeared and respect data replaced by selection listeners.
  - `lr-heatmap` keeps the keyboard cursor on a cell that remains available after a refresh. It and `lr-gauge` preserve an explicitly assigned role even when it matches the generated one. The heatmap also preserves an explicit accessible label in that case.
- f95d954: A refused request changes nothing any more, and more changes by the user send their event:

  - `lr-lightbox` returns to the item before when `lr-show` is refused after a click on a slotted item. An accepted click that opens the viewer at another item sends `lr-index-change` and `lr-item-change`.
  - `lr-data-grid` keeps a column width that the application set while it refused the end of a resize drag.
  - `lr-export-button` keeps the focus in the menu when `lr-hide` is refused after a choice, and a refused opening no longer decides which entry the next opening focuses.
  - `lr-gantt` sends `lr-task-toggle` for each row that `*` expands.
  - `lr-xlsx-editor`: after a refused cut the cells paste as copied ones, so their formulas follow, and a refused paste no longer enlarges the grid. Showing another sheet always sends `lr-selection-change`.
  - `lr-live-chat` sends `lr-live-dashboard` also for a dashboard from `toolResultView`, a scripted step or an opened conversation.
- 64c759b: Fix `lr-animation` so calling `start()` after `lr-cancel` plays the animation again. A listener can still cancel the new start.

  Keep a single visibility observer for the first slotted element. Adding another child no longer restarts a one-shot animation.
- 64c759b: Keep a reset or replacement draft intact when a listener handles a token proposal in `lr-token-input`. In `lr-transfer-list`, a click no longer checks a row if its focus listener disables the field.
- c6764f0: - `lr-lite-chart` now keeps labels and series aligned within the selected history limit when zoom, overview or retention settings change alongside an append or replacement. The notice describes which end of the history remains, including when the original input is no longer available.
- 9b0818c: - `lr-log-viewer` reports a batch cut by the retention limit even when none of the newest entries can be copied. Previously retained rows stay available.
- 64c759b: `lr-source-picker` and `lr-retrieval-results` now report the final selection when a selection listener replaces the rows and queues another refresh that keeps the remaining selection.
- 8a4a430: `lr-knowledge-base` rejects actions from a replaced source row even if its ID is reused. `lr-retrieval-search` ignores stale chip removals while replacement filters are rendering. `lr-retrieval-results` now sends each row only its own expansion state and reuses the displayed order for numbering and focus recovery.
- 64c759b: Optional components can retry a failed import even when the error message cannot be read. An older import or 3D engine failure no longer displaces a newer load after a reset.
- 64c759b: Lists in `lr-claim-evidence`, `lr-commit-card`, `lr-agent-eval-dashboard` and `lr-test-results` remain reachable by Tab after their host is shown or stops being inert, even if they last rendered while hidden or inert.
- f7043d6: The command line tools are safer and more exact:

  - `lyra-ui init-agents` replaces only its own block. If `AGENTS.md` has several start or end marker lines, it changes nothing and says so. A sentence that mentions a marker no longer counts as one.
  - `lyra-ui-migrate` refuses a `--report` path that is one of the scanned files, and a directory target now includes `.mts` and `.cts` files.
  - `registrations.json` lists the message keys a component inherits, for example `clear` for `lr-input`.
- 64c759b: Long task lists, trace trees and span waterfalls keep visible rows on screen when the list or its scrolling container is scaled.
- f95d954: In scaled containers, chat transcripts keep the reading position and align unread markers and scroll targets with messages. Tables hide columns according to the space available. Table and grid column edges and grid drag previews follow the pointer. The spreadsheet editor scrolls the active cell into view.
- 64c759b: Dropping an event immediately after a data change follows its new time and cancels the edit if it switched between timed and all-day. Scheduler resizes preserve the original start during a repeated hour. Change requests report the previous one-slot end for events without a valid end. Moving an overnight event from its second day keeps that segment in view in a narrow week. The scheduler also reuses day groups and keyboard order between layout changes.

  Gantt now caps deeply nested tasks in one pass over their parent chains, including lists that place children before their parents.
- 6f9b054: Fixed: `lr-json-schema-viewer` no longer shows the same text for schemas with a different meaning.

  - An empty `anyOf`, `oneOf` or `allOf` and a boolean `not`, `if`, `then` or `else` are shown as constraints.
  - A schema with `properties` but no `type` no longer shows "Type: object", because it also accepts other values.
  - A node with its own type and a `$ref` to `false` also shows "No value allowed".
  - A property called like a keyword, such as `not` or `items`, is shown as `properties/not`; a name with invisible characters, unusual spaces, commas or quotes is shown in quotes with those characters spelled out.
  - The list of omitted keywords begins with "Keywords not shown:" instead of "Note:". Override it with the new message `schemaViewerOmittedKeywords`.
- 40d6e0b: The documentation and the messages of the command-line tools name `--package @aceshooting/lyra-ui` in every `npx` command. The bare npm name `lyra-ui` belongs to an unrelated package.
- f7043d6: - Prevent `lr-toggle-group` from freezing the page when a toggle is waiting for a scoped definition.
  - Keep `lr-slider` range steps and submitted values in sync when stepping immediately after a value change. Resetting a form during `lr-time-range` input now cancels the pending keyboard change.
  - Keep `lr-swatch-picker` clicks and arrow keys tied to the visible swatch when the palette changes.
  - Release old paged token lists when `lr-token-input` is cleared and avoid measuring the same range edit twice in an auto-growing `lr-textarea`.
- 7561cc7: Text search, toasts, charts, gauges and theme mode changes no longer carry replacements for `Intl.Segmenter` and for media query `change` events, which every supported browser has.
- 2722086: Keep the value and form entry of `lr-search-query-input` in sync when a facet key changes case.
- 4f4e54a: In `lr-search-query-input`, moving focus from the field to a control in the `start` or `end` slot keeps the suggestions open without committing the edit or sending `blur`. Moving to a label or hint link leaves the field.
- 64c759b: `lr-segmented` keeps keyboard focus on the requested value when an `lr-change-request` listener reorders the segments. Recreating the same enabled segment in an `lr-change` listener preserves `lr-activate`. A replacement that only shares its value does not receive the activation.

  `lr-stepper` avoids repeated searches through the steps during navigation. `lr-accordion` reuses its list of available items when moving the tab stop.
- 8a4a430: `lr-sequence-playback` keeps advancing when an `lr-pause` listener restarts playback after reconnecting the element or moving it to another document.
- 71d9e1c: Server-rendered `lr-dialog` and `lr-drawer` now display buttons in the `header-actions` slot before JavaScript runs, even when the buttons are the only header content.

  Both components also handle a form used as a heading or label when its controls share names with DOM element methods.
- d5cc3d9: Hydration recovery loads on demand. Elements buffer early property writes and callbacks while it loads.
- 7bbf153: `lr-terminal` with a growing `content` reads only the added text, and an active search stays and counts the new matches. `lr-geojson-viewer` shows new `data` in the map that is already there instead of building a new one. `lr-image-editor` draws markup and moves crop handles without computing the adjusted picture again. A search that you start in an `lr-search-change` listener of `lr-terminal` wins over the older call. `lr-audio-waveform` keeps a requested position when the listener starts playback, `lr-av-player` no longer reports a cue of the next clip at the position of the former one, and `lr-sequence-playback` always reports the first step on leaving the overview.

  `lr-ebook-viewer`: a link that the reader follows while a search still runs is no longer overridden after two quick jumps. `lr-spreadsheet-viewer` opens workbooks with the same background picture on many sheets. Chart names with `&copy` and the like stay as written in `lr-pptx-viewer`.

  In a right-to-left page, counts and times without a translation keep their word order in `lr-kanban`, `lr-todo-list`, `lr-pagination`, `lr-scheduler`, `lr-audio-waveform` and the data list of `lr-lite-chart`.
- 9b0818c: Appending a message to a long conversation is faster when you reuse the records returned by the component. Lyra can now keep unchanged nested records, though the first copy of a large nested collection can take a little longer. Records with dates or shared children now reach the same limits as newly copied data.
- f95d954: Groups of sparklines read their writing direction before drawing. Live updates reuse unchanged coordinates and assemble line and bar paths in one pass. Short arrays with missing values keep every usable sample even when the data source allows only one read per entry.
- 31dbe96: Carousels open faster by skipping repeated slide measurements and loop setup when they are unnecessary.
- 31dbe96: Large trees with plain text labels open faster. Expanding or collapsing a folder keeps the selection and focus in place without rescanning every authored row.
- 64c759b: `lr-split-panel` leaves the new view's saved divider position intact when a resize listener changes `storage-key` during a keyboard step or reset.

  `lr-multi-split` also discards a pending resize when the storage key changes during the request or drag and skips saving a keyboard step or drag redirected by an `lr-resize` listener. Neither component saves the step if the listener disconnects it.
- 346b723: - `lr-spreadsheet-viewer`: resource limits now apply consistently across `.xls`, `.xlsx`, `.xlsm`, `.xlsb`, ODS and HTML spreadsheets before sheet parsing, workbooks with duplicate worksheet references fail to load, and a cell is limited to 1,000 comments.
- 8a4a430: Screen readers could announce untouched inputs, checkboxes, pickers, and other server-rendered fields as invalid before JavaScript ran. These fields now keep space for slotted errors without reporting an error just because the slot is present. An explicit `error-text` message still marks the field invalid, and errors supplied only through a slot take effect when the browser resolves it.

  Server-rendered `lr-time-range` handles and `lr-graph-query-builder` now reflect their actual validation state. A query with no starting node still reports an error on the group.
- 64c759b: Advance the video playlist to a surviving item when an ended listener removes a queued video.
- 64c759b: Replacing realtime transcript options can restore following after the reader scrolls away. Compact audio visualizers fit every configured bar. Disabling push-to-talk during a recording notification cancels the take without publishing stale start or level activity.
- 8a4a430: Keep source picker row clicks working when a refresh preserves the row's selection targets. Restore focus to the source list header when its focused contents collapse.

  Source cards no longer ask for a disclosure translation when there is no full content.
- 8a4a430: A clickable `lr-stepper` skips child steps marked `aria-hidden="true"` when assigning the tab stop and moving focus with the arrow keys. Clicks that start on an excluded step are ignored. Steps marked only with `aria-hidden="true"` keep their numbers and remain selectable by name.
- 454c7ce: `lr-style-panel` with `layout="launcher"`: icon buttons in the `end` slot get the size of the built-in buttons when a surrounding element sets `--lr-icon-button-size-scope`. They always got the touch-target minimum before. A control of your own in that slot that reads this token now gets a value only when you set a size, around the panel or with `--lr-style-panel-launcher-size`.
- d5d6507: Tab groups honor tabs that were just replaced, removed, enabled or disabled when you call `show()`. Carousels report a move made before the first render once the selected slide is ready. Reading pending terminal output no longer creates another element. A newer graph camera request now takes precedence while the spatial view loads, and tool timelines skip load warnings for results that have been removed.
- 7bbf153: `lr-tab-group` leaves its compact drawer as soon as the strip becomes vertical or switches to another overflow mode. `lr-gantt` reports the current visible dates even when the browser delays the next animation frame.
- f95d954: `lr-table` with `filterable` shows its filter field together with the rows, and draws the rows once instead of twice on first display.
- 64c759b: - `lr-table` now matches JSON escapes in mutable rows and frozen rows consistently. A query containing only combining marks also retains empty records.
  - `lr-data-view` ignores an open chart picker after a switch to the table, even before the next render.
  - `lr-pagination` disables Next at the largest safe page number when the total is unknown.
- 31dbe96: `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer` no longer make a jump in a document that you set after the `scrollToAnchor()` call; that call now resolves `false`. A changed limit, language or header setting keeps a running jump, also with `dataSource`. A jump asked of an empty viewer now waits for the first `dataSource` as well. With a `dataSource` workbook, `lr-spreadsheet-viewer` keeps the open sheet when its language or a limit changes.

  In `lr-calendar-viewer`, a search made after new `events` and an `anchor` were assigned in the same task wins again over that `anchor`, as the later request.
- 7bbf153: `lr-image-comparer` and `lr-tab-group` do less work while they move: dragging the divider recalculates fewer styles, and tab groups that switch together measure their strips once instead of one by one. The undocumented `--lr-comparer-position` is now set on the parts that move and no longer on the `base` part, so slotted content in `after` does not inherit it.
- 64c759b: `lr-csv-viewer` and `lr-dataset-viewer` now ignore highlights and reject jumps for ranges that name a sheet, such as `Two!A1`. Use `A1` to target the current table. Workbook searches in `lr-spreadsheet-viewer` now look up each result by sheet key without scanning every sheet.
- 3b335b6: `npx --package @aceshooting/lyra-ui lyra-ui check-usage` now reports removed events, bound properties and named slots in Lit, JSX, Vue, Svelte and Angular templates. It flags deprecated slots and suggests replacements where available. It also recognizes Svelte shorthand properties and camel-case property names.
- 7efd865: - `lr-include`, `lr-html-viewer`, `lr-email-viewer`, `lr-pptx-viewer` and the other viewers that show document text: a search step or a quote anchor scrolls to the match itself, also inside a long scrolling block, and leaves a match that already shows where it is.
  - The same viewers update their text highlights when only the locale changes.
  - `lr-text-select` fires again when the same text is selected after a selection of only spaces, and its text stays within the documented 4,096 characters.
  - `lr-pdf-viewer`: search, quote anchors and highlights work on pages with text items that hold only a soft hyphen.
- 64c759b: Keep one system color-scheme listener per window when a theme scope moves between documents and is applied again.
- 64c759b: Reuse formatted region values across tile map titles, legend endpoints, and the ranked table.
- 7bbf153: `<lr-lite-chart>` with `time-axis`: the time labels no longer overlap. A label moves inward only when it would leave the chart, and a chart whose labels are too wide for their places shows fewer of them.

  `<lr-menu-item>`: `click()` on a row of a submenu that is still being rendered sends `lr-select` as well as `lr-menu-item-change-request`.
- 0e35229: - `toast()` appears inside the open native dialog also when that dialog is part of a list row or a table cell and has lost the focus, so the toast's action stays reachable. A component inside such a dialog announces there too.
- 64c759b: `lr-toggle-group` honours clicks and `pressed` writes immediately after a toggle joins the group. Moving a toggle out and back in the same task also preserves its group membership. In single mode, `lr-change` now reports only the new choice. Assigning a single value also searches the options only once for a match.
- 8a4a430: When a tool review closes or a disclosure collapses, `lr-tool-timeline` immediately fills the freed space with the newest calls.
- 14111d5: `lr-tree` creates nested `lr-tree-item` elements faster and does less work when folders open or close. A folder no longer inspects its child items to keep its own name current, and child items no longer update when only the visibility of their folder's content changed.
- 14111d5: A server-rendered `lr-tree-item` with nested items hydrates in place. Its first render in the browser now repeats the served markup and the disclosure toggle follows in the next update. Before, the item logged a hydration mismatch and was rendered again.
- fb10ca8: A server-rendered `lr-tree-item` shows its slotted label before its script runs, and an open item also shows its nested items. Before, such rows were empty until then.
- 0fc996a: `lr-tree` with more than 100 rows keeps one scroll height. Rows not yet seen counted as 24 pixels high instead of their real height, so the scrollbar and the page below the tree moved while scrolling. The size, row height, control size, large text and descriptions now count, and the focus ring of such a row is no longer thinner at its corners. Printed pages now show the `icon` of every row in `data`; rows that had never been in view came out without it.
- 5b4b574: `lr-tree` does less work when you set `data` again, which helps pages with many small trees.
- 9f3dd05: `lr-tree` updates its rows with less work.
- c6764f0: A pristine `lr-tree-select` now follows changes to `defaultValue` and the `value` attribute after it narrows an array to one selection. An edited selection still survives default changes until the form resets.
- 8a4a430: Components with dynamic slotted content retain less memory and avoid redundant updates when slot contents change.
- 1b94cd6: - `lr-svg-viewer`: text that is turned inside its Visio shape is drawn turned and in its place.
  - Text files saved as UTF-16 with a byte order mark load in `lr-svg-viewer`, `lr-csv-viewer`, `lr-dataset-viewer`, `lr-xml-viewer`, `lr-html-viewer` and the other viewers that fetch text, and as an `lr-icon`, `lr-include` or map image source.
  - `lr-graph` and `lr-flow-canvas`: a `graphSource` whose `scene()` rejects without a reason shows the error and Retry.
  - Typing a letter or digit outside the basic Unicode plane, such as Adlam, moves to the matching option in `lr-select`, menus and pickers, starts editing a cell of `lr-data-grid`, and fills a cell of `lr-otp-input`.
- f7043d6: - `lr-confirm-bar`, `lr-tool-approval-dialog` and `lr-tool-timeline`: an answer counts only for the proposal that was on screen. When the tool name, heading, key or arguments change, the question starts over with new buttons, and focus moves from the old button to Deny. A decision is no longer taken over for a proposal that replaced the shown one, also when a `waitUntil()` promise settles later.
  - `lr-agent-question`, `lr-permission-grant`, `lr-compare-panel` and `lr-browser-frame`: a press on a question, permission, pair or controller that the page has just replaced does nothing until the new one is shown.
  - A mouse press or held key that began on one subject no longer answers the next one when the page replaces it meanwhile. This holds for `lr-permission-grant`, `lr-agent-question`, `lr-change-review`, `lr-compare-panel`, `lr-browser-frame`, `lr-artifact-panel` (restore), `lr-connector-manager` and `lr-checkpoint`. Focus moves to Deny in `lr-permission-grant`, to Decline in `lr-agent-question` and to the file header in `lr-change-review`; elsewhere it stays on the same choice.
  - `lr-confirm-bar`, `lr-tool-approval-dialog` and `lr-checkpoint`: a held Enter answers one question only, not also the one that appears next.
  - `lr-agent-question`: in a scoped registry without `lr-tool-param-form` it shows its notice and no longer updates without end. A `value` or `status` assigned without a change no longer counts for a later `request-id`.
  - `lr-context-inspector`: the text for the copy button is joined only when somebody copies.
  - `lr-approval-queue`: when the collection limits leave requests out, it shows and announces how many are shown, and no longer says that the queue is empty.
  - `lr-eval-dataset`: when an `lr-example-select-request` listener replaces the source, the old row is not selected.
  - `lr-activity-feed`, `lr-agent-run`, `lr-artifact-panel`, `lr-compare-panel`, `lr-confirm-bar`, `lr-task-list`, `lr-test-results` and `lr-trace-tree` in a scoped registry without `lr-live-region` still announce and no longer throw. `lr-eval-run` without `lr-tool-timeline` ignores `finalizePendingApproval()` and `revertPendingApproval()`.
  - `lr-budget-meter`: with `reached-at-limit`, whole numbers above 2^53 that differ are no longer taken as equal.
  - `lr-compare-panel`: a new `item-id` set by an `lr-vote-change` listener starts without the vote of the former pair.
  - `lr-result-card`, `lr-result-field`, `lr-tool-call-chip` and `lr-agent-run` notice when the text of a slotted text node changes.
  - `lr-prompt-studio`: events carry the full `messages` and `variables` also when both lists together are very large; the detail was `null` before.
  - `lr-json-schema-viewer`: a reference that passes through a schema with its own limits is no longer labelled "Any value allowed".
  - `lr-mcp-app`: metadata that changes from a map or set into an array of the same entries reloads the app.
  - `lr-span-waterfall`: a long list fills a tall, resized or already scrolled container before the first scroll.
  - `lr-stack-trace`: a frame whose end was cut off by a size limit appears as plain text, not with a shortened location.
- 9a2ace6: Approvals and lists stay with what the user saw when the content changes:

  - `lr-confirm-bar` with `escape-denies` denies one proposal per press of Escape, even if the key is held while the next one appears.
  - `lr-agent-question` gives the focus to Decline when a question that arrived as submitted becomes answerable, and `lr-change-review` gives it to the file header when the whole file is replaced.
  - `lr-todo-list` runs the item that was pressed when a refresh reorders items that look alike, and keeps the focus when another item with the same command arrives.
  - `lr-message-feedback` keeps edited reasons, and does not bring back cleared ones, when the reason labels change while the panel is closed.
  - Copy buttons in `lr-markdown` keep the focus on their own block when another block arrives above it, and report success only for the text that the block still has.
  - `lr-diff-view` shows a diff that replaced another one while its list was failing to load.
  - `lr-split-panel` no longer saves a drag under the `storage-key` of the next view.
  - `lr-tab-group` follows label text inside open shadow roots.
  - `lr-transcript-feed` stays in a long last entry when the feed grows past 200 entries, and `lr-chat-viewport` opens at the first unread message also when `lr-virtual-list` is defined later.
  - The AG-UI adapter completes the tool calls of a message snapshot when their results arrive as later events.
- f7043d6: - `lr-tool-approval-dialog`: an edited draft is not sent once another proposal, `readonly` or a closed dialog has taken its place.
  - `lr-tool-param-form`: when the filled-in defaults push the value past 50,000 entries, the form reports an error and submits nothing; it submitted a shortened value before. A property name that contains `.` or `[` no longer shares errors and drafts with a nested field whose path reads the same. An undeclared `required` property of a repeatable row has a visible error that takes focus. Large forms with many choices render faster.
  - `lr-tool-timeline`: a path added to a shared `redactedFields` list masks the value in every timeline that receives the record afterwards. Opened entries with equal timestamps keep the input order. The approval dialog loads only when an entry waits for a decision.
  - `lr-tool-result-view`: after `clearToolRenderers()`, a mounted view loads its renderer again at its next resolve.
  - `lr-tool-select-dialog`: a checkbox no longer selects a tool that a new `tools` array has just disabled.
  - `lr-terminal`: `replace()` always replaces the output, also with the text it was given last. Searching, highlighting and overwriting long output take less work.
  - `lr-task-list`: with a `treeSource` it no longer reacts to scrolling for the former `items`.
  - `lr-test-results`: large results use less memory and render faster.
- db0d9a4: The package installs fewer files. Server entry points share their component declarations, and component modules include more of their single-use stylesheets. Public import paths stay the same.
- 5f96e1f: `lr-box-plot` renders without category labels when `labels` is missing or cannot be read. It stopped rendering.
- f7043d6: A listener that cancels a user's click on a submit or reset button now always stops the form action. Changing `loading` updates the validity the form reads at once. Enter also submits through `lr-button` from fields associated with the form from outside, and a button in link mode is no longer taken for the default button.

  A checkbox group no longer submits an option that was just removed, and a value assigned after a form restore wins. A code editor with `wrap="hard"` no longer raises `formdata` events on the page.

  The color picker rejects colors with a second `/`, resolves `var()` and system colors anew for each document and theme, reports no change for a color a listener replaced, and ignores presses on a palette that was already replaced. An icon button repaints replaced bare SVG shapes and is no longer left without a name by hidden or inert text.

  The Markdown editor formats very large selections and an empty first line, and Code can be switched off again around text with backticks. A week with an impossible last day is rejected, and period objects with the granularity `range` keep their end.
- 8c6011c: - Server-rendered components stay complete when several updates wait for the hydration code, also when it loads late or not at all. Before, a component could go blank or show its controls twice.
  - `lr-video`: `play()`, `togglePlay()` and `toggle()` on a server-rendered player that has not hydrated yet wait for its first update and then start. `pause()` or a second toggle ends the request, and so does a source that differs by then. A player with `defer-hydration` is no longer rendered early.
  - `lr-tree`: `expandAll()` and `collapseAll()` called before the server-rendered items of a tree have hydrated act once they have.
- 823771b: Methods called right after new data, or before the first render, work on the new data:

  - `lr-log-viewer`: `exportJsonl()` contains only the entries that the current `levels`, `query`, `regex` and `max-entries` admit. Before, an export right after a change could contain entries that the new filter excludes. `entries` keeps to a `max-entries` that was just lowered.
  - `lr-terminal`: `getPlainText()`, the search methods, `scrollToAnchor()` and `scrollToBottom()` use the `content` and `max-scrollback` that were just set.
  - `lr-diff-view` and `lr-json-viewer`: the search methods search the texts, data and query that were just set. `scrollToAnchor()` of `lr-diff-view` finds a line of the new texts; before, it resolved `false`.
  - `lr-search-query-input`: `setRangeText()`, `select()` and `setSelectionRange()` act on a `value` or `tokens` set just before. Before, `setRangeText()` could replace the new value with an edit of the old one.
  - `lr-color-picker`: `getFormattedValue()` returns the color of a `value` set just before.
  - `lr-video`: `seek()` right after a source change starts the new source at that time.
  - `lr-audio-waveform`: `play()` and `toggle()` start a player that was just added to the page. A server-rendered one starts once it has hydrated.
  - `lr-accordion`, `lr-tab-group`, `lr-carousel` and `lr-segmented`: `expandAll()`, `collapseAll()`, `show()`, the slide methods and `scrollToValue()` find items added just before.
- f7043d6: Fixes in the charts, the timeline and the table.

  - On a canvas plot of `lr-lite-chart`, ArrowUp and ArrowDown move between the series, so every series can be reached and activated by key. Enter activates the mark that the pointer last reached.
  - A canvas plot of `lr-lite-chart` takes part in its `sync-group`, shows a texture per bar series in forced colors, draws no bar for zero in dense charts, and keeps edge-aligned bars on their ticks while data is appended.
  - `lr-lite-chart` ignores a click on a bar whose data was replaced since it was drawn, and a range set right after `resetZoom()` stays.
  - `lr-lite-chart` keeps the band of two visible series when another series is hidden, totals the plotted points in the legend of a scatter chart, and spreads very large values on a logarithmic scatter axis.
  - `lr-lite-chart` applies the shared limit on values to every series when only some of them are typed arrays.
  - `snapshotPng({ includeLegend: true })` shows the legend swatch of a dashed line.
  - In `lr-timeline` with `marker-alignment="center"`, forced colors no longer cover the markers, and connectors end outside large ordered markers.
  - Sortable headers of `lr-table` show the pointer cursor.
- 5f96e1f: `lr-carousel` no longer throws when a focus or blur listener removes it while it changes slides.
- 7951e38: A drag ends without a change, and its preview goes back, when the layout it started from changes or its handle disappears. New rows or tasks alone do not end it, and neither does an app that writes a reported width back.

  - `lr-gantt`: a bar drag ends when the scale, the range, the first day of the week, the table, the direction or the visible rows change. A bar picked up by keyboard is released when a collapsed parent hides it, so the chart takes clicks and keys again. A drag of the table splitter ends when the table goes away, the direction changes or the browser takes the pointer, and removing the chart during it restores the width.
  - `lr-data-grid`: hiding a dragged column, or loading, no longer leaves its floating label over the grid. A column resize ends when its column is hidden, the direction changes, or the grid starts loading or shows an error. A cell range drag stops, together with its scrolling, when cell selection is turned off, the grid loads or fails, or its first cell goes away.
  - `lr-table`: a column resize ends when the header row, the table or the rows go away, the rows stack, the direction changes, or the column gets another minimum or maximum width. A double-click editor closes when a spinner or an error replaces its row, and no longer opens again by itself.
  - `lr-diagram-viewer`: panning works again after the diagram was replaced or its source was shown during a pan, and `resetZoom()` during a pan stays at the origin.
  - `lr-app-rail`: a resize ends at the width it started from when `preferredMode`, `autoHide`, a breakpoint, `placement` or the direction changes.
  - `lr-pdf-viewer`: a line or rectangle keeps its place on the page when the zoom changes while it is drawn.
- f7043d6: The canvas renderer of `lr-lite-chart` matches its SVG renderer, and chart legends match their plots.

  - `lr-lite-chart` with canvas bars activates the bar under the pointer in grouped and stacked charts, keeps `colors` and the selection outline in dense charts, and places bars on their ticks with `category-alignment="edge"`.
  - Canvas scatter points are found at their new place after only `labels` changed.
  - Canvas lines, bars and points stay in place when the values span more than the largest number.
  - `lr-lite-chart` draws SVG marks when the browser gives no 2D context.
  - The CSV export of a scatter chart keeps the data it started with when a formatter replaces it.
  - Legend swatches of `lr-chart` use `--fill-color-N` and `--border-color-N` as the plot does, and the `color` of a spatial series.
  - `lr-histogram` and `lr-histogram-core` keep what a listener of `lr-legend-visibility-change-request` writes to the element.
  - A histogram with one right-closed interval and no upper bound is labeled with the lower edge that it counts.
  - `without-limit-summary` no longer removes the notice about dropped values for assistive technology.
  - Charts in a `sync-group` try again on the next pointer or focus visit when the synchronization code could not be loaded.
- 2011cc6: - `lr-box-plot` tells when boxes or labels were left out because of the input limit. Its CSV export holds the same retained boxes.
  - `lr-chart`, `lr-scatter-chart`, `lr-lite-chart`, `lr-histogram` and `lr-histogram-core` show their input limit notice for cut annotations too, `lr-chart` also for datum keys, and `lr-lite-chart` also for category bands and missing categories.
  - `lr-map` shows a notice in the new part `limit` when it leaves out markers after the first 2,000 or open `lr-map-anchor` children after the first 16.
  - `lr-pdf-viewer`, `lr-image-viewer`, `lr-document-preview`, `lr-svg-viewer`, `lr-notebook-viewer`, `lr-docx-viewer`, `lr-ebook-viewer` and `lr-xml-viewer` show how many highlights are drawn when there are more than the limit. `lr-pdf-viewer` also shows when annotations were left out or a new one could not be added.
- 1ba831c: When a line chart can update in place, `lr-chart` batches repeated assignments to `preparedData`. It draws the first
  replacement immediately and the latest of the others on the next frame. `prepareLyraSeriesData()`
  creates objects only for the points it may keep, so preparing a long series takes less time.
- f7043d6: Charts report and count what they show.

  - `lr-chart-3d` with `engine="webgl"`, `lr-chart` and `lr-box-plot` ignore a click on the plot while new data still waits to be drawn. Before, such a click could select a point of the new data.
  - The arrow keys and Enter on the canvas of `lr-chart` and `lr-box-plot` leave out hidden series and slices. They stay in the table and in the CSV export.
  - A legend button of `lr-chart` or `lr-box-plot` works before the plot is on the screen for the first time.
  - `stack-totals` of `lr-chart` no longer counts series of type `band`, and a band never stacks, even with its own `stack`.
  - `lr-chart` with only `labels` in `config.data` keeps the values of a sampled plot, and the lower bounds of bands in the table and the CSV export.
  - `lr-chart` with `sampling="none"` and a `sync-group` shares every bar and point it draws.
  - `lr-chart` with `index-axis="y"` and `zoom-axis="y"` brings the categories that sampling left out back into the plot and the table when you zoom in.
  - `--lr-chart-3d-control-hover-bg` also paints the selected row of `lr-chart-3d` under the pointer.
  - `preloadCharts()` reports the features that you asked for, also when you change the options object while it loads.
  - A vertical `lr-timeline` with `scale="time"` and more than 128 items makes room for a tall item anywhere on the axis.
- e261695: `lr-combobox`, `lr-tree-select` and `lr-date-input`: the clear button no longer takes focus back when a listener of the change moved it to another control.
- 5f96e1f: - Calling `click()` on a new `lr-conversation-item` or `lr-menu-item` before its first render no longer throws.
  - A `click()` on a connected component that has not rendered yet is no longer lost, for example on the `lr-button` actions of `confirm()`: it takes effect once the component has rendered, once for each call. A disabled component stays inert.
  - Such a waiting `click()` is dropped when the component is removed, also when it is inserted again before it renders, and when the component ignores clicks at the time of the call: in a disabled `fieldset`, `lr-export-button` with `loading`, or `lr-zoomable-frame` with `without-interaction`. An error that `click()` throws is reported as an ordinary error.
  - `lr-tab`: a `click()` before its group has rendered selects the tab. On a disabled tab `click()` sends no `click` event, like on a native button.
  - For controls whose `click()` moves focus or opens a popup, moving focus to another field can cancel a queued click. Examples include `lr-chat-composer`, `lr-tool-param-form`, `lr-color-picker`, `lr-combobox` and `lr-select`.
- 2011cc6: A click acts on what the canvas shows. New data reaches the canvas a frame later, or once it scrolls into view, and until then a click used to select an item that was not visible yet.

  - `lr-graph` in canvas and 3D views, and the graph, points, model and panorama engines of `lyra-3d`: a click, double click or new node drag counts for the item that is shown at that place, if the new data still has it there. Clicks also arrive when the data changes on every frame, or between press and release. A graph out of view lets go of data that was replaced. Nothing can be clicked in the `lyra-3d` engines before their first picture.
  - `lr-heatmap`: pointer hover, clicks and drag selection are ignored while the picture shows the cells from before a change, for example of the data, `max-cells` or `matrixSource`. A `fit-to-width` calendar finds the right date in the frame after its width changes.
- c0c3bf7: `lr-combobox` no longer renders a second time to collect unchanged options, even with `default-value`.
- f7043d6: Data components keep, copy and add up data correctly in more cases:

  - `lr-data-grid`: undo, redo and an open editor no longer write into another row after `rowKey` changed.
  - `lr-data-grid`: group sums and means of large numbers no longer collect rounding errors. For example, 9,000,000,000,000,000 + 1 − 9,000,000,000,000,000 is 1.
  - `lr-data-grid`: copying a block whose last row is one empty cell keeps that cell, so pasting it no longer fills the target with the cell above.
  - `lr-data-grid`: a select editor tells options such as `1` and `'1'` apart, both when it shows the value and when it writes the choice.
  - `lr-data-grid`: when a listener replaces the rows during a click, key press or context menu request, the event belongs to the row that was on screen, or to none if that row is gone.
  - `lr-condition-builder`: `lr-input` always carries the full value. With very many selected options its detail was `null`.
  - `lr-condition-builder`: a new condition or group never gets an id that a restored value already uses, which dropped the restored one.
  - `lr-condition-builder`: a value bound before `max-depth`, `max-conditions` or `fixed-combinator` in the same template keeps its groups and conditions.
  - `lr-calendar`: from a month outside `min` and `max`, the navigation button toward the range opens the nearest allowed month. Before, both buttons could be disabled.
  - `lr-calendar`: focus stays on the same event when events with the same day and title change their order.
  - `lr-choropleth`: overlapping polygons of one region stay filled where they overlap.
  - `lr-context-meter`: `aria-valuenow` no longer exceeds `aria-valuemax` for very large totals.
  - `lr-bar-list` and `lr-category-bar` show and announce a notice in the new part `limit` when entries beyond the first 10,000 were left out.
- f7043d6: Fixes in the data components.

  - `lr-log-viewer` finds plain search text anywhere in a long message or source. A regular expression still reads the first 4,096 characters of each.
  - The former names of the public interfaces of `lr-gantt`, `lr-scheduler`, `lr-tile-map`, `lr-time-strip`, `lr-masonry`, `lr-barcode`, `lr-video`, `lr-notification-list` and `lr-openapi-viewer`, such as `GanttResource`, remain available for extension with `declare module`.
  - `lr-gauge` with `uncertain` takes fill colors that are set through `::part(fill)`.
  - A linked `lr-stat` shows the exact values of its breakdown rows while the card link has keyboard focus.
  - The `jump-to-latest` button of `lr-log-viewer` and the current page of `lr-pagination` keep a custom resting or hover color.
  - The end handle of an `lr-scheduler` event shows hover and press.
  - In forced colors, `lr-sequence-strip` stays inside a narrow container, a selected `lr-scheduler` slot keeps a visible focus ring, and the controls of `lr-pivot-table` and `lr-table` show hover and press.
- f7043d6: Pivot table, scheduler, log viewer and sparkline keep their data, selection and keyboard focus right in more cases.

  - `lr-pivot-table` with many measures over many records or members no longer runs out of memory: past a fixed work limit the last measures are left out whole, with the note on hidden value columns. The totals that are shown stay exact, and the field builder keeps all measures.
  - `lr-pivot-table`: a `sort` that a request listener assigns while the sorted measure is removed stays. Changing an aggregation keeps the `id`, `field`, `label` and `format` of a measure whose class defines them as getters. An accessor that throws is not called a second time.
  - `lr-pivot-table` shows its record limit also when no record is left, and announces that a group stays open when `collapsedKeys` already holds 10,000 keys.
  - `lr-scheduler` shows an event shorter than a slot with its own times, side by side only with events that really overlap it.
  - `lr-scheduler`: turning `editable` off during a press no longer blocks the next one, and in the narrow layout the slot grid keeps its tab stop when an event key shows another day.
  - `lr-log-viewer` applies `query`, `regex` and `levels` written in the same turn as a click or key in its toolbar. The selection stays on its entry when the filter changes and ends when the entry is hidden, and only one match of the active row has the part `match-active`.
  - `lr-sparkline` skips accessor elements of `values`, as documented, instead of calling them.
  - `lr-log-viewer` keeps keyboard focus on its entry while you scroll it away or new entries push it out of view.
  - Long lists in `lr-kanban`, `lr-gantt`, `lr-trace-tree` and `lr-span-waterfall` no longer take focus from the focused row and give it back while you scroll far away from it. `lr-gantt` no longer scrolls back to that row.
- 064d522: - Disabled controls are dimmed once. The rows, search field and buttons of a disabled `lr-transfer-list`, the days, fields and time inputs of `lr-date-picker`, the send button of `lr-chat-composer` and the buttons of `lr-token-input` were dimmed twice.
  - With forced colors, disabled buttons and fields, and every other disabled part that shares the library's disabled style, use the gray of the system at full opacity, also for the text inside them and with `appearance="link"` or `appearance="accent"`, among them `lr-transfer-list`, `lr-tree-select`, `lr-input`, `lr-select`, `lr-button`, `lr-card` and `lr-details`. A disabled value of `lr-rating` stays dimmed, because gray already draws its empty stars.
  - `lr-dialog` and form controls with an external `<label>`: a line break and a block, flex, grid, list or table box in the heading or label separate the words of the name, and an SVG `<slot>` in it no longer stops the update.
  - `lr-markdown-editor` and `lr-mention-popover`: `selectionRect()` and the popup are at the caret with `wrap="off"`, next to a scrollbar and with a changed word break.
  - `createWidgetDocument()` reads an optional field set to `undefined` as absent, as `lr-widget-renderer` does.
- d4b5df1: - `lr-code-editor`: when the syntax highlighter or a grammar could not be loaded, the editor tries again on the next focus, on reconnect, and with later edits (at most every two seconds).
  - `lr-rich-text-editor` loads the link overlay on demand. Escape closes the link editor and returns focus to the text even while that code is loading or if it fails.
- 5f96e1f: `lr-virtual-list` without a `renderItem`, `lr-task-list` without `items` and `lr-agent-workspace` without `messages` render empty instead of throwing when an application binds `null` or `undefined`.
- e261695: `lr-export-button`: `aria-labelledby` on the element names its button.
- 71d8b9e: - Opening a modal `lr-dialog` or `lr-drawer` lays the page out once instead of twice. Locking the page scroll reads the root's padding only when a scrollbar has to be compensated for.
  - `lr-markdown` and `lr-markdown-core` localize the name of each table once while a long answer streams in, instead of every name again for each new table.
  - `lr-known-date` checks its visibility for an error announcement only when the error text changed, and an empty `lr-chat-viewport` measures nothing for the reading position.
  - Opening an `lr-dialog` without an `autofocus` control reads the computed style of each element at most once, apart from one later measurement of the panel, instead of walking the whole dialog twice.
- e261695: `lr-file-input`: an assignment to the readonly `dragging` property is ignored, as in `lr-drop-zone`. It no longer throws, so a binding that spreads every property works.
- e261695: `lr-file-tree`: when an `lr-file-select` listener sets `treeSource`, `lr-file-open` is no longer sent for the file of the earlier `nodes`.
- f7043d6: - `lr-bar-list`: with `hint-mode="tooltip"`, a click on the label text reaches the row's link or selection button. The hint opens while the pointer is over the label, so it does not cover the next row when you point elsewhere on the row.
  - `lr-calendar`: in the month view the days keep their minimum target size and never overlap; a calendar that is too narrow, such as one with week numbers on a phone, scrolls the weekday names and the days together. A wider one does not clip day content that reaches below the last week.
  - `lr-context-meter`: bands stay inside the track when many of them are zero or very small. In forced colors, toned bands and arcs and a selected legend row with a custom background use system colors.
  - `lr-data-grid`: with `striped`, a selected, hovered or pressed row looks the same on every row, and a grid inside another grid's row does not take the fill of that row. `--border-color`, `--header-background` and `--transition-duration` count when they are set on a part.
  - `lr-virtual-list`: `--lr-virtual-list-sticky-header-offset` counts when it is set on `::part(sticky-group)`, also in `em`.
  - `lr-map`: the legend keeps its edges and its height limit while picking, drawing or the scene panel is on. Legend patterns are centered in right-to-left pages and stay visible in forced colors.
  - `lr-map`: in forced colors the icons of the zoom, compass and location controls stay visible, a focused pressed control shows its focus ring, and a disabled pressed one no longer looks selected. The pressed color of these controls is mixed from `--lr-map-control-hover-bg`.
  - `lr-media-card`: the open button of a video stays inside a very narrow card.
  - `lr-app-rail`: an auto-hiding rail follows the pointer directly while it is resized.
  - `lr-breadcrumb-item`: the target stays at least 24px when a theme makes `--lr-icon-button-size` smaller.
  - `lr-dashboard-grid`: a colliding cell keeps its collision outline under the pointer.
  - `lr-command-palette`: a command icon of `0` is shown; `true` no longer shows as text.
  - `lr-agent-eval-dashboard`: the note about metrics without a card appears only when there are some, and counts the card of the active metric.
  - `lr-task-list`: a finished or waiting subtask no longer spins or takes the color of its running parent.
  - `lr-code-block`: a very long `language` is shortened instead of pushing the copy button out of the header.
  - `lr-markdown` and `lr-markdown-core`: a wide display formula can be focused and scrolled with the keyboard.
- f7043d6: - `lr-json-viewer`: an object that is used in several places is shown in full near the top, also when it is first met at the depth limit. Its two copies then count like two separate objects toward the limit on shown nodes. With windowed rows, a changed `aria-label` reaches them.
  - `lr-known-date`: focus stays in a field that an `lr-input` listener cleared.
  - `lr-tour`: it stays closed when an `lr-show` listener takes its steps away. When a listener moves on or ends the tour during `lr-tour-target-missing` or `lr-after-show`, each step and state is reported once and in order, and a tour that never came up reports neither `lr-after-show` nor `lr-after-hide`.
  - `lr-number-ticker`: `lr-finish` is no longer lost when the ticker is moved while its last value renders.
  - `lr-style-panel`: in another document, Reset and cleared choices also remove what the page had set in its own markup; a `data-theme` with a theme name of the page's own stays.
  - `lr-poll-status`: a refresh that an `lr-poll-due` listener paused or turned off is not announced.
  - `lr-json-viewer`, `lr-xml-viewer` and `lr-diff-view`: they no longer stay without rows when they are moved while the code of the list loads. When that code failed to load, a reconnect or new content asks for it again.
  - `lr-divider`: code for the label that failed to load is not asked for again on every update, only after a reconnect or for a new label.
  - `lr-diff-view`: of a search and an anchor jump, the newer one decides the position. The parts `inline-add` and `inline-remove` are documented, and forced colors mark them with a line under or through the words.
  - `lr-element-picker`: it picks elements of a closed shadow root that contains it, and it takes no input after `active` is turned off in the same task.
  - `lr-json-viewer`, `lr-poll-status`, `lr-random-content`, `lr-diff-view`, `lr-copy-button` and the search field of `lr-node-palette`: colors set with the `--lr-icon-button-*` tokens hold through hover and press.
  - `lr-document-preview` and `lr-document-viewer`: the pressed download link is mixed from its hover color, and the hover and press colors can be set on the part itself.
  - Forced colors: disabled icon buttons are gray instead of faded, `lr-known-date` with `appearance="filled"` has field borders, the checkboxes of a readonly `lr-source-picker` are not faded, and the source toggle of `lr-diagram-viewer` and the download links show hover and press.
- e75f9ad: - A form submitted as soon as a field is added now checks limits such as `pattern`, `type`, `minlength` and `min` before the first render. A server-rendered `lr-input` also uses the limits and pattern hint set while the page loads. `lr-textarea`, `lr-chat-composer` and `lr-markdown-editor` do the same with `minlength` and `maxlength`.
  - `lr-phone-input` validates and submits the number with the current adapter and country settings, even when the form is submitted in the same task that changes them.
- f7043d6: - `reduceAgentStream()` reports `invalid_stream_event` for a non-string message or tool `status` or part `state`. Before, an object threw an error and a list with one valid name was accepted.
  - `reduceAgentStream()` completes an interrupted message that has no `status`. Before, the stream went into the error state.
  - `<lr-trace-tree>`: a long tree fills a tall viewport at once, and again when the viewport grows. Before, rows stayed blank until the next scroll.
  - The autoloader no longer downloads a composed component that the application has registered already.
  - `createTimeIndex()`: `nearestIndex` is right for intervals so long that the fraction rounds to one half.
  - `<lr-spreadsheet-viewer>`: the names of highlighted cells follow when the message catalog of the current locale is replaced.
- 588e312: - `lr-combobox`: when it closes while `source` still searches for typed text, the late answer is dropped, the loading state ends, and a search that still waits for `source-delay` no longer starts. Opening it again loads the options for the current text and never shows those of the old one first.
- 1bf2fa5: - `lr-select`, `lr-combobox` and the pickers built on them: the second line of a hovered or active option has readable contrast on solid (not glass) surfaces, in light and dark mode.
  - `lr-search-query-input`: terms past `max-tokens` are no longer submitted, also before the next update and with the highest limit of 1000.
  - `lr-combobox`: with `server`, a request that a form reset, a disconnect or a change of mode cancels no longer leaves `loading` set. A search that starts during a form reset is kept.
  - `lr-input` and the fields built on it: a form reset inside an `lr-input-settled` listener ends the edit also when the value stays the same, so no `lr-change` follows.
  - `lr-recurrence-input`: `lr-change` reports a picked preset that breaks `pattern` as invalid also when an `lr-input` listener restored the old value.
  - `lr-date-time-input`: with a `step` that has fractions of a millisecond, the time field accepts the same values as the whole control.
  - `lr-transfer-list`: Alt+Up and Alt+Down first show an active row that is scrolled out of view, as Space and Enter do, and move it on the next press.
  - `lr-combobox`: `show()` and `hide()` in one task announce nothing instead of a lone `lr-hide`, and both promises settle.
  - `lr-log-viewer`: with `regex`, overly complex bounded-repeat patterns that can take excessive time on long lines show the invalid-pattern notice and are searched as plain text. Ordinary bounded patterns, such as one for an IP address, still work.
  - `lr-combobox`: a `hide()` promise no longer stays pending after disabling the combobox interrupted an earlier opening. When an `lr-show` or `lr-hide` listener reverses the request while the opposite transition still runs, that transition finishes and fires its `lr-after-hide` or `lr-after-show`.
  - `lr-number-input`, `lr-input` and the other text fields with `debounce`: when a step or edit is vetoed, `lr-input-settled` still reports the accepted value that was waiting before it.
  - `lr-input`, `lr-number-input`, `lr-native-time-input` and `lr-textarea`: setting `debounce` to `0` or removing it also drops a pending `lr-input-settled`. Before, it still fired.
  - `lr-tree-select`: in single mode `defaultValue` reports the first of `defaultValues` when they are set, the value a form reset restores.
  - `lr-table`: focus inside an end-aligned cell stays when a table with `stack="auto"` starts or stops stacking.
  - `lr-condition-builder`: the nested-group button, labels and announcements (`queryBuilderAddGroup`, `queryBuilderRemoveGroup`, `queryBuilderGroupLabel`, `queryBuilderGroupAdded`, `queryBuilderGroupRemoved`) are translated in every locale instead of always being English.
  - Translations include the workbook editor's formula help, the org chart's dotted-line relation and the word for a spreadsheet cell in Hausa and Igbo.
  - `lr-scheduler` and `lr-gantt`: with `editable`, clicking an event or a task bar with a mouse or pen selects it again. Until now only touch and the keyboard could select.
  - `lr-data-grid`: a failed load of an on-demand part no longer leaves the grid without an answer. A copy always ends in `lr-copy` or `lr-copy-error`, editing is tried again after a reconnect, and `error` and `groupBy` show their text at once, also in server-rendered markup. A checkbox or expand button used before the selection code has arrived takes effect when it does.
  - `lr-data-view`: SVG and PNG export of a visible chart works after the element moves in the document.
  - `lr-time-strip`: `auto-thin` keeps following the width of its container after a move.
  - `lr-tree-item`: children added after a move, or while the item was out of the document, are shown.
  - `lr-kanban`: lists that leave a windowed board are no longer kept in memory.
  - `lr-select`, `lr-tree-select`: when an `lr-show` or `lr-hide` listener reverses the request while the opposite transition still runs, that transition finishes and fires its `lr-after-hide` or `lr-after-show`. A `hide()` promise no longer stays pending after disabling the control interrupted an earlier opening.
  - `lr-tree-select`, `lr-search-query-input`: a popup whose positioning code cannot load closes instead of staying open unseen. `show()` settles, and Enter in the query input runs the search instead of picking an invisible suggestion.
  - `lr-tree-select`: the arrow key that enters an expanded branch reaches its first visible child while a filter hides earlier ones.
  - `lr-input` loads its keypad and mask formatting on demand. While they are unavailable, the field still parses typed text and applies `formatValue`. A failed load is tried again on focus or reconnect.
  - `lr-input`: with a `mask` whose literal text has letters or digits, such as `+1 (999) 999-9999`, a typed character equal to one of them is kept. With `mask`, `formatValue` or `parseValue`, text composed with an input method is formatted once the composition ends.
  - `lr-button`: the first Enter in a form with one native field submits once, through the button.
  - `lr-time-input`: the picker keeps to `min` and `max` with `step="any"`.
  - `lr-date-input`: a typed date that does not exist, such as "Feb 30, 2026", is rejected, also with a clock time or a time zone, and a pasted timestamp keeps the calendar day it is written with in every time zone. In a range, a clock time is no longer read as a date.
  - `lr-date-input`: a form no longer sends an open range such as `2026-01-05/` after `allowOpenBounds` is switched off or the `presets` that allowed it are removed.
  - `lr-date-picker`: Page Down moves to the last available day when `max` falls inside the next month.
  - `lr-time-zone-picker`: with `trigger-display="compact"`, the retry action works after the search filter failed to load.
  - `lr-rich-text-editor`: an editor that could not load tries again when it reconnects.
  - `lr-transfer-list`: `aria-activedescendant` no longer names a row scrolled out of a long list.
  - `lr-tree-select`, `lr-transfer-list`, `lr-key-value-input`, `lr-search-query-input`: a wrapper that forwards an empty `error` slot no longer hides the content of `error-text`. `lr-file-input`: the same for `dropzone` and the default slot.
  - `lr-date-input`: with `granularity="week"`, a changed `first-day-of-week` or `locale` moves the value to the new week at once. A form submitted in the same task no longer sends the old week or skips its limits.
  - `lr-textarea`, `lr-markdown-editor`, `lr-rich-text-editor`: `:state(blank)` matches from the first render. The text fields, `lr-code-editor`, `lr-date-input`, `lr-time-input`, `lr-otp-input`, `lr-phone-input`, `lr-select`, `lr-model-select` and `lr-voice-picker` drop their invalid look (`data-invalid`) in the same task as a form reset.
  - `lr-time-range`: `:state(disabled)` matches, also inside a disabled fieldset. `lr-checkbox`: an unknown `size` reads as `m`.
  - `lr-tree-select`: assigning a string, an array or `null` to `defaultValue` replaces `defaultValues`.
  - `lr-key-value-input`: `key-pattern` checks nested repetition such as `(a+)+` in linear time instead of ignoring it. Lookarounds and large counts are checked in linear time too. A pattern with a backreference is still ignored, and so is a counted group with thousands of copies.
  - `lr-log-viewer`: with `regex`, a search that takes longer than one second over all entries stops, shows the invalid-pattern notice and searches for the plain text. Before, a slow pattern could stop the page for minutes on a long log. One long line no longer takes more than a fraction of that second.
  - `lr-data-grid`: a paste of more than 1,000,000 characters or 100,000 cells is refused as a whole, with a message (part `paste-limit`). Before, a part of it was pasted without a word.
  - `lr-condition-builder`: the `limit` note also appears at the built-in limits of 200 conditions and 50 groups, where Add is disabled.
  - `lr-code-editor`: a list of more than 50 diagnostics ends with a row that says so (part `diagnostics-limit`).
  - `lr-country-picker`, `lr-currency-picker`, `lr-time-zone-picker`, `lr-unit-picker` and `lr-period-picker`: a capturing listener receives one `lr-change-request` for each choice, the picker's own. The inner control's request no longer reaches it first, so a once-only veto works, and drafting a custom range in `lr-period-picker` raises no request.
  - `typeIntoControl()` from `@aceshooting/lyra-ui/testing` stops when a listener refuses or replaces the date of an `lr-date-time-input`, instead of entering the new time beside the old date.
  - `lr-data-grid`: a column resize pressed, dragged or keyed before its code has loaded is applied when it arrives, and columns become draggable only from then on.
  - `lr-slider`: a value assigned before the definition survives a `min`, `max` or `step` assigned after it, and a reset right after the definition keeps a `value`, `minValue` or `maxValue` written after that reset.
  - Form controls: a write or form reset right after the definition is no longer undone by a value assigned before it, even when it repeats the default value. A value assigned before the definition also survives a `defaultValue` or `keys` assigned after it, and a setter's own writes to other properties are kept.
  - Form controls: `name`, `defaultValue` and `customError` assigned before the definition are kept in Chromium and Firefox too when the markup has the same attribute. This also covers `value` on `lr-model-select` and `lr-voice-picker`.
  - Form controls: a constraint such as `pattern`, `min` or `readonly` that changes right before the control gets a form, for example through its `form` attribute, counts for a submission in the same task.
  - Form controls: a required server-rendered field that was emptied or filled before its component arrived has the right validity at once.
  - `lr-token-input`, `lr-key-value-input`, `lr-date-input`, `lr-file-input`: their own limits (`minTags`, `maxTags`, `maxEntries`, `keyPattern`, `allowDuplicates`, `disabledDates`, `minRange` and others) also count for a form submission in the same task.
  - `lr-country-picker`, `lr-currency-picker`, `lr-time-zone-picker` and `lr-unit-picker`: `with-clear` (`withClear`) shows the clear button, as on `lr-select`. `clearable` stays as a second name.
  - `lr-key-value-input`: `spellcheck`, `autocapitalize` and `autocorrect` reach the key and value inputs.
  - `lr-code-editor`: a screen reader says the severity of warnings and notes in the diagnostic list, not only of errors.
  - `lr-country-picker`, `lr-currency-picker`, `lr-time-zone-picker`, `lr-model-select` and `lr-voice-picker`: on a Turkish or Azerbaijani page, a search with a plain `i` finds codes that contain an `I`, such as `INR` and `Europe/Istanbul`.
  - `lr-log-viewer`, `lr-flame-graph` and `lr-search-query-input`: a search reads `I`, `ı`, `İ` and `i` as the same letter, so `istanbul` finds `İstanbul` and `ığdır` finds `Iğdır`. `lr-search-query-input` also suggests a facet when the typed part of its label mixes ASCII and other letters, such as `işl` for `İşlem` or `grö` for `Größe`.
  - `lr-otp-input`, `lr-phone-input`, `lr-number-input` with `localized` and `lr-time-input` accept the decimal digits of every script in every page language, among them Arabic and Persian digits on a page in plain `ar`.
  - In `lr-input`, `lr-change` reports the value of the edit it ends.
  - `lr-date-input`, `lr-time-input` and `lr-color-picker`: an open popup moves to the other side of the field when the text direction changes.
  - `lr-data-grid`: a long word in a column header is cut with an ellipsis. Before, it pushed the filter and menu buttons out of the header cell, where they could not be clicked.
  - `lr-input`, `lr-date-input`, `lr-date-picker`, `lr-period-picker` and `lr-rubric-form` show a message and a Retry button (parts `load-error` and `load-retry`) when the keypad, calendar, time fields or category controls cannot be loaded.
  - `lr-tile-map`: in forced colors, where the data table is always shown, its toggle button is hidden.
  - `lr-waterfall-chart`: the compact spacing of narrow charts applies to the whole chart.
  - `lr-data-grid`: a paste no longer writes into new rows when a parser, a validator or a `lr-cell-edit-invalid` listener replaces the data while the pasted text is checked.
  - `lr-data-grid`: in a long grid, a row whose selection could not be applied shows an empty checkbox again, and the next click selects it.
  - `lr-data-grid`: a filter panel or column menu whose code cannot be loaded closes and says so, and its button works again. The filter button reports an open panel only when there is one.
  - `lr-scheduler`: an event that gets a new time while it is moved or resized keeps the change relative to its new time. Before, the request asked for a time based on the old one. The change ends when the event leaves the visible days or becomes an all-day event.
  - `lr-scheduler`: events outside the visible hours no longer use up the limit of 500 drawn events and hide the visible ones.
  - `lr-scheduler`: with `editable`, keyboard focus stays on its time slot when the view, the date or the visible hours change, and moves to the selected slot when its own is no longer shown. Before, it was lost or stayed on a cell of another day.
  - `lr-flow-canvas`: Delete and Backspace in the list presentation no longer ask to delete nodes that are selected on the hidden canvas.
  - `lr-color-picker`: without `opacity`, a typed or assigned color with alpha is painted opaque, as `value` reports it, and its palette entry is marked as selected.
  - `lr-color-picker`: a panel that cannot be placed after `lr-show` closes with `lr-hide` and `lr-after-hide`.
  - `lr-select`, `lr-combobox`: a change of content that a wrapper forwards into an `lr-option` no longer empties the list. In Safari a change of the text was enough.
  - `lr-accordion`, `lr-avatar-group`, `lr-chip-group`, `lr-dropdown`, `lr-icon-button`, `lr-menu`, `lr-menu-item`, `lr-popover`, `lr-responsive-panel`, `lr-source-list`, `lr-tooltip`: children stay known when a wrapper forwards content into them, or forwards them through more than one slot, and that content changes.
  - `lr-date-picker`, `lr-date-input`: a day follows content that a wrapper forwards into it, and has its plain name again when that content leaves.
  - `lr-button`, `lr-toggle`: a text that a wrapper forwards no longer gets the layout of a single icon.
  - `lr-select`: text and start or end content of an option that changed while the field was out of the document is shown when it is back, also while the list is closed.
  - `lr-thread-list`, `lr-widget`, `lr-button`: rows, a label or a start or end adornment that a wrapper forwards are shown, named and laid out also when they arrive or change later.
  - `lr-option`, `lr-checkbox`, `lr-switch`: the label follows text that is replaced behind two nested wrappers.
  - `lr-widget`: bare text that a wrapper forwards into the `label` slot names the widget.
  - `lr-responsive-panel`: bare text that a wrapper forwards into the `header` slot names the panel, and a later change of forwarded text updates the name; content behind a hidden forwarding slot does not.
  - `lr-menu-item`, `lr-menubar-item`: content behind a hidden forwarding slot in a closed shadow root is not part of the item's name.
  - `lr-chip`, `lr-tag`, `lr-spinner`, `lr-progress-bar`, `lr-progress-ring`, `lr-empty`, `lr-toast-item`, `lr-message-feedback`, `lr-known-date`: a name or an announcement leaves out content behind a hidden forwarding slot.
  - `lr-message-feedback`: a change of the text in the `error` slot is announced, also when a wrapper forwards the text.
  - `lr-tree-item`: a label that arrives late behind two nested wrappers names the item.
  - `lr-widget`: the fallback content of an empty forwarding slot no longer names the fullscreen dialog.
  - `lr-option` and other components that read their name from content also find content that a closed shadow root forwards.
  - `lr-filter-bar`: `--lr-filter-bar-control-font-size` and `--lr-filter-bar-control-height` also reach the Lyra form controls that a `custom` filter renders.
  - Form controls: `readonly`, a limit or another constraint written directly before a form submission counts for that submission.
  - `lr-code-editor`, `lr-markdown-editor`: an edit that arrives right after `readonly` or `disabled` was set is refused.
  - `lr-otp-input`: a code entered with an input method is accepted in browsers that send no further input event.
  - `lr-model-select`, `lr-voice-picker`: `:state(disabled)` follows a disabled `<fieldset>` at once. Before, it waited for the next render.
  - `lr-model-select`, `lr-voice-picker`, `lr-date-time-input`: a control whose value the browser restores no longer keeps the error look from before.
  - `lr-rating`: `label-placement="start"` puts the label of `with-label` beside the symbols, in line with other form fields, and `label-display="hidden"` hides it and keeps the accessible name.
  - `lr-date-time-input`: Enter in a date or time field submits the form, and the clock offers the times that `step` allows from `min`, for example 09:30 and 10:30.
  - `lr-model-select`, `lr-voice-picker` and the other pickers with free text: Enter in the closed field submits the form.
  - With `mask` or `parseValue`, `lr-input` keeps text typed into a server-rendered field.
  - `lr-input`, `lr-textarea`: when an `lr-input-settled` listener replaces the value, the replaced edit fires no `change`. `lr-recurrence-input`: `value` and `valid` of `lr-change` always describe the same expression.
  - `lr-prompt-input`: the first message about suggestions or catalog entries left out at an input limit is announced when the lists were complete before.
  - `lr-transfer-list`, `lr-tree-select`: after the list shrank, keys act on the row that is marked. In `lr-transfer-list`, Space and Enter first scroll back to an active row that is out of view.
  - `lr-tree-select`: the rows of a closed tree are not rendered, so a large tree is cheap until it opens.
  - In a document without a window, `label` and `defaultLabel` of `lr-option` follow its current text.
  - `lr-combobox`: the list shows the current text that a wrapper forwards into an option, also when it changed while the combobox was out of the document or was moved.
  - `lr-combobox`: closing the list ends a delayed or running server search and its loading state, and the next opening searches again. A form reset ends a search for empty or discarded text, and a search that an abort listener starts while `source` changes is kept.
  - `lr-combobox`: the `start` and `end` content of an option that changed while the combobox was out of the document is listed as it is now.
  - `lr-checkbox-group`, `lr-toggle-group`: a capturing listener on an ancestor gets one `lr-change` for each choice, the group's own.
  - `lr-checkbox`, `lr-switch`, `lr-toggle`, `lr-radio`: a choice is dropped when an `lr-change-request` listener changes the `value` of the control.
  - `lr-locale-picker`: choosing the current language again cancels one that is still loading.
  - `lr-date-picker`: a selected week stays seven days when `firstDayOfWeek` changes. `lr-period-picker`: a week at the first or last supported date stays inside the supported years.
  - `lr-search-query-input`: Backspace removes a term only when pressed without a modifier and not held down.
  - `lr-search-query-input`, `lr-key-value-input`: the focus stays where a change listener moved it. The checkbox of `lr-key-value-input` fires one `input` event.
  - `lr-rubric-form`: a blank label falls back to the key or value.
  - `lr-time-range`: a form reset reads a blank `start` or `end` attribute as 0 or 100, as the first render does.
  - `lr-combobox` and `lr-duration-input`: an unsupported `size`, `label-display` or `label-placement` attribute reads as the default instead of leaving the field without a size or layout.
  - `lr-combobox`: an option label inside a `<form>` whose controls share names with DOM properties is read correctly.
  - `typeIntoControl()` from `@aceshooting/lyra-ui/testing`: a listener can refuse the time of an `lr-date-time-input` on its own `beforeinput`, also when the date does not change.
  - Form controls: a value or checked state that a page assigns before the element is defined stays when the markup also has a `value` or `checked` attribute. The attribute replaced it before.
  - `lr-input`, `lr-checkbox`, `lr-chat-composer` and `lr-dialog`: a host `aria-describedby` that is set during the first update reaches the inner control.
  - `lr-select` and `lr-combobox`: text-only `lr-option` children share one mutation observer for each field.
  - `lr-tree`: in a tree of more than 500 nodes, `expandAll()` and `collapseAll()` no longer create an `<lr-tree-item>` for every branch outside the visible rows. The item in an event's `detail` is created when a listener reads it.
  - `lr-radio-group`: a `value`, also an empty one, is no longer replaced by the `checked` attribute of a radio that is defined after the group, for example when a server-rendered page hydrates.
  - `lr-data-grid`: a paste, an edit, a cut or an undo no longer overwrites a row that a listener, a parser or a validator refreshed in place with `requestUpdate()` while the change was checked.
  - `lr-data-grid`: a resize key pressed before the resize code has loaded no longer scrolls the grid, and it is dropped when the grid leaves the document. A grid removed by a listener of the first `lr-column-resize` of a drag gets its old column width back.
  - `lr-data-grid`: code of the grid that cannot be loaded is no longer requested again with every change of the data. A click on the control, focus on a column header, a reconnect or switching the feature off and on asks once more. A column can be resized again as soon as its code can be loaded.
  - `lr-tree`: an `expanded` set on an item right after its data was refreshed, for example in an `lr-expand` listener, is kept. Before, the next render could undo it.
  - `lr-tree`: `expandAll()` and `collapseAll()` right after new `data` act on that data, also before the first render. `expandAll()` goes on with the data that a listener assigns, for example a lazy branch filled at once in a tree of more than 500 nodes. It does not reopen a branch that a listener closed.
  - `lr-tree`: when a listener removes the tree, `expandAll()`, `collapseAll()` and `updateComplete` end, and no more row events are sent.
  - In windowed trees, `collapseAll()` sends collapse events even for open branches marked `hidden`.
  - `lr-tree`: an item kept from before no longer changes another branch that takes over its `id` after the data was cleared in the same task.
  - `lr-transfer-list`: in forced colors, a checked row of a disabled list has the disabled system color. It kept the highlight color before.
  - `lr-data-grid`: when a long grid is scrolled after the focus left it, Tab still reaches a cell. Before, no cell was a tab stop once the row of the last focused cell was scrolled away.
- f7043d6: Generated views, stored dashboards and the test helpers keep what was asked for.

  - `LyraGenScriptedConversation`: a run that an abort listener starts is no longer overwritten by the older one, and a dispose during a run always ends as `disposed`.
  - `createModelContext()` sets `truncated` when entries are left out or two shortened names collide, and returns the error of a snapshot that fails.
  - `DashboardStore` returns exactly the record it wrote, and `rollback()` checks the definition before it publishes it.
  - Provider tools with `output: 'root'` and `extraProperties` describe their whole input, not only `root`. `buildCatalogPrompt()` takes the names of such fields as `rootFields`.
  - `buildRefinementPrompt()` no longer shows the model properties that it may not write.
  - `<lr-gen-view>`: removing a property that belongs to a checked group sets the group again.
  - Identical queries share one request also when the keys of their parameters come in another order.
  - `parseReplayRecord()` refuses a source kind that is not a string.
  - `renderGenSnapshot()` reads each option once.
  - A `pattern` with a long quantifier is read whole, and patterns inside `properties` are checked under any property name.
  - Test helpers of lyra-ui: `typeIntoSearch()` stops when the field is replaced during `beforeinput`, and `waitForLyraElement()` follows elements of a scoped registry.
  - `lyraHydrationPlugin()` warns when Lit is external to the build.
- f7043d6: - `lr-graph` and `lr-knowledge-graph-explorer`: in the 3D view, dragging up and down with Shift follows the pointer when the camera is tilted. The view stood still at 45 degrees and ran backwards beyond.
- 1bf2fa5: Components work reliably inside a `<form>` even when form controls share names with DOM properties, without freezing, throwing errors, or disrupting modal overlays, announcements, computed labels, and keyboard navigation.

  - `lr-flow-canvas` and `lr-knowledge-graph-explorer` show a message, with the part name `load-error`, when the code of an inner element cannot be loaded.
  - In Node, most component entries also register the children they load on demand in a browser. For example, `lr-table` can render its pagination on the server without an extra import of `ssr/all.js`.
  - The autoloader applies `optionalPeers` to the elements inside a component too: `lr-dashboard-grid` no longer loads `lr-markdown` when its peers are not allowed.
  - A component first created in a document without a window, and then moved into a page, uses constructed stylesheets there. Its `<style>` elements stayed before, and a strict `style-src` policy blocked them.
  - `updateComplete` waits for an inner element that starts to load after the component settled, and a failed load no longer causes an unhandled rejection.
  - When one component's announcement callback throws, the other announcements of the same moment still report their result.
  - On a page in regional English such as `lang="en-US"`, and inside shadow trees, a component no longer sets up a language observer before a translation is registered.
  - Popups whose positioning code cannot load close instead of staying open and invisible, and open on the next use: `lr-model-select`, `lr-voice-picker`, `lr-citation-badge`, `lr-entity-chip`, `lr-tool-call-chip`, `lr-usage-badge`, `lr-app-rail-item` and `lr-popup`. `lr-popup` keeps `active`, which its owner controls.
  - Fields load external description support on demand. They apply `aria-describedby` while it loads and recheck references on focus if loading fails.
  - `lr-tree`, `lr-file-tree`, `lr-mind-map`, `lr-json-viewer` and `lr-xml-viewer`: when the code for `treeSource` cannot load, they show and announce it with a retry button instead of staying in the loading state.
  - `lr-json-viewer`, `lr-xml-viewer` and `lr-diff-view` render all rows when their virtual list cannot load. Before, the content stayed empty.
  - Components announce missing parts independently in each registry, including when details open. A notice disappears when its part loads or is no longer needed. Retry buttons follow the disabled state of their controls. You can retry loading the keypad in `lr-input`.
  - Server rendering: `lr-lite-chart` with `preparedData` and `lr-histogram-core` draw their marks on the server.

  In a scoped registry, a data tree, an unknown or created option, default dashboard cells and toasts now use the elements of the scope. Before, `<lr-tree>` failed there with a `data` array. A scoped hierarchy source and a scoped searchable picker no longer register `<lr-virtual-list>` or `<lr-combobox>` for the page.

  The autoloader, `allDefined()` and `diagnoseLyraHydration()` ignore SVG and MathML elements with the name of a component. `discover()` and `start()` of the autoloader give an empty list for the document of a removed frame; in Chromium they never finished. The events of the autoloader are instances of `LyraEvent` and of their event classes, such as `LyraAutoloadLoadedEvent`.

  Published stylesheets pre-expand forced-colors rules, reducing runtime CSS-helper code in component bundles. Production bundles can also omit the development warnings for deprecated names.

  - `serialize()` works for a form whose controls share names with DOM properties.
  - Scrollable areas inside components become keyboard-reachable also when their `overflow` changes through an inherited token, a media or container query or a `::part()` rule.
  - When the code that follows external labels could not be loaded, only a change that can matter for a label asks for it again, not every change of the page.
  - Server rendering: `components/lr-agent-workspace-core.js` renders its messages, composer and panels on the server, like `components/lr-agent-workspace.js`.
  - `lr-color-picker`, `lr-combobox`, `lr-locale-picker`, `lr-gantt` and `lr-heatmap` no longer carry English texts that they never show.
  - A removed frame can be collected while external label support is loading or has failed.
  - An element moved out of a removed iframe shows English messages that were registered in between.

  `createScopedRegistry()` accepts `LyraTreeItem` in TypeScript, and any subclass that overrides `emit()` with its own event names. Before, `lr-tree-item` was refused with a type error. In a scope from `loadScopedRegistry()`, `createElement()` returns the type of the component, for example `LyraTree` for `lr-tree`, when your program includes that type; otherwise `LyraElement`, as before. If one variable holds elements of several tags, declare it as `LyraElement`.

  In a scoped registry that lacks an element they load on demand, `lr-json-viewer`, `lr-xml-viewer`, `lr-diff-view`, `lr-message-parts`, `lr-attachment-trigger`, `lr-geojson-viewer`, `lr-pdf-viewer` and hierarchy sources no longer register it for the whole page, and no longer fail when the page defines it. They show their content without that part, or their load error; add the class to the registry to get it. A toast region created with `document.createElement()` works inside a root that has a scoped registry of its own.

  - The menu of `lr-attachment-trigger` opens in another document, such as a same-origin frame.
  - `lr-knowledge-base` loads row menus on demand and opens the last menu requested without waiting for status badges.
  - `lr-prompt-input` with its own `controls` no longer requests the code of the built-in ones.
  - `lr-agent-question`: Accept works again for a question without fields when the form of an earlier question could not load. `updateComplete` of such a question no longer waits for the earlier form.
  - A component in a scoped registry that lacks one of its inner elements says that the part could not be loaded, also when the page itself has or loads that element. Nothing is imported for the page.
  - `lr-json-viewer`, `lr-calendar-viewer`, `lr-contact-viewer` and `lr-tab-group` no longer throw when they move to another document, such as a same-origin frame, before their first render.
  - `lr-knowledge-graph-explorer`, `lr-tool-timeline`, `lr-eval-run` and `lr-phone-input` with `flags` take their parts from the scoped registry they are in and no longer register them for the whole page.
  - Code that runs inside a frame no longer takes the registry of that frame for a working one after the frame was removed.
  - A server-rendered field that the visitor changes while the page still loads code keeps the last change, also when that code cannot be loaded. A radio choice made before then also gives way to a newer choice of the application.
  - A stylesheet that carries the Lyra tokens only inside `@media print`, another condition that does not hold, or a rule that does not style the page root, no longer keeps the tokens away from the screen. Before, such a page had no `--lr-*` tokens at all.
  - A token stylesheet with a media query, such as `(min-width: 900px)`, applies as soon as the query matches, and the tokens that Lyra adds itself return when it stops to match. Before, they overrode the sheet until `adoptLyraTokens(document)` was called. This also holds when the media rule contains cascade layers or several rules, stands in another group, or comes from an `@import`.
  - The same holds inside the shadow root of an application component: a token stylesheet with a media query there is checked again when the query changes, not only when the next component connects.
  - When a token stylesheet loses its rules, or one from another origin is removed, Lyra adds its own tokens again as soon as the next component connects.
  - In a scoped registry without `lr-tree-item`, `lr-tree` with `data` no longer throws, and shows its rows as soon as the registry defines the item. In a registry made with `new CustomElementRegistry()`, a component no longer creates the version of the page for an element that the registry lacks; development builds name that element once on the console.
  - `lr-tree`: rows in the markup get their positions and a tab stop when `lr-tree-item` is defined after the tree. Before, the keyboard could not reach the tree until its next update.
  - In a scoped registry, an undefined element that the application makes with `document.createElement()` and puts into an `lr-table` cell is not reported as a missing part of the table. A part that was made with the page's registry is loaded for the page when the scope has its class.
  - An element that the page made and a component of a scoped registry shows in its first render keeps the definitions of the page, also in Firefox and Safari.
  - In a scoped registry without the elements they load on demand, `lr-streaming-text` shows plain text, `lr-phone-input` works without flags, and `lr-tool-timeline`, `lr-eval-run` and `lr-knowledge-graph-explorer` show their load error. All use the elements as soon as the registry defines them.
  - In a scoped registry, a component that is removed right after its first render and added again later still names a missing element on the console.
  - The manifest and the editor data give `min` and `max` of `lr-native-time-input` as strings, like the published types and the guide.
- f7043d6: - `lr-map-anchor`: a listener of `lr-map-anchor-dismiss-request` that sets `open` or `lngLat` abandons the close also when it sets the value back, for example by closing and reopening the anchor.
  - `lr-map`: `whenControlsReady()` rejects with `MapReadinessError` when the layers control cannot be loaded or installed; the next update tries again.
  - `lr-map`: the legend of a logarithmic choropleth shows the colors of the layer all along the bar, also for a wide range of values.
  - `lr-map`: a label with `anchor: undefined` or `offset: undefined` counts as one without that option. The whole layer update failed.
  - `lr-map`: with `drawing-sticky`, a `lr-map-draw-cancel` listener that arms another mode or opens another edit keeps it when an edit is cancelled.
  - `lr-map`: with `drawing-sticky`, Escape on a focused drawing vertex moves the focus to the map.
  - `lr-map`: after a theme change, labels take the colors of the next `dataLayers` also when these are the colors from before the change.
  - `lr-map`: an exported image lists the credits in the order of the map, the shortest markup first, unless `attributionOrder` is `'declared'`.
- 1bf2fa5: - `lr-video`: a volume, caption or speed chosen before hydration is kept.
  - `lr-flag`: a load failure is announced reliably by screen readers, also for the first failure on a page.
  - `lr-highlight-layer`: hit areas sized in container units follow the size of their container.
  - `lr-attachment-trigger`, `lr-av-player`, `lr-image-editor`, `lr-map`, `lr-document-compare`, `lr-document-preview`, `lr-document-viewer`, `lr-docx-viewer`, `lr-notebook-viewer`, `lr-openapi-viewer`, `lr-pdf-viewer`, `lr-pptx-viewer` and `lr-spreadsheet-viewer`: when the code of one of their parts cannot be loaded, they show and announce a message, and the next use tries again. The message goes away once the part is loaded or no longer needed. `lr-attachment-trigger`, `lr-document-compare` and `lr-image-editor` have a new part `error` for it.
  - `lr-attachment-trigger` loads its menu on first opening and leaves focus in a field the user moved to while it loaded.
  - `lr-dataset-viewer`: a Parquet column that is stored in several pages shows every row; before, later pages replaced the first rows and left the last ones empty. Booleans in version 2 data pages are read correctly.
  - `lr-dataset-viewer`, `lr-svg-viewer` and `lr-email-viewer`: Parquet files, Windows metafiles, Visio drawings and Outlook messages are recognized by their content, so an object URL or a download address without a file name works, also when the optional package for the other format is not installed.
  - `lr-spreadsheet-viewer`: a date before 1900 shows as a date; before, only its time was shown.
  - `lr-pptx-viewer`: a binary PowerPoint file opens without the optional renderer also when neither its address nor its type announces the format.
  - `lr-dataset-viewer`, `lr-image-viewer` and `lr-spreadsheet-viewer`: small Parquet, TIFF and spreadsheet files made to use very much memory are refused.
  - `lr-include`: `aria-label`, `title`, `alt` and `data-*` attributes that contain or begin with `url(`, for example "curl(1)", are kept.
  - `lr-icon` and `lr-icon-button`: limits on `<use>` references in slotted SVG are enforced consistently.
  - `lr-markdown`, `lr-markdown-core` and the components that use them: `without-images` also stops audio, video and MathML images from loading, and `link-schemes` also applies to MathML links.
  - `lr-image-viewer`: with `annotatable`, a click on an existing highlight activates it again instead of starting a new region.
  - `lr-pdf-viewer`: form fields and links of a page are read again after a failed read.
  - `lr-av-player` and `lr-video`: `play()` and `toggle()` on a player that was removed from the document no longer start playback nobody can see or stop. They resolve without playing, as in `lr-audio-waveform`.
  - `lr-av-player`: a listener of `lr-render-error` for a refused `src` can set another `src` and call `play()` right away.
  - `lr-video-playlist`: when an `ended` listener removes the playlist, the next video no longer starts.
  - `lr-archive-viewer`: when a changed `max-bytes` makes the archive fail to load, `searchNext()` and `searchPrevious()` no longer step through the matches of the earlier listing. The query is kept and runs again after a successful load.
  - `lr-csv-viewer` and `lr-dataset-viewer`: a search that an `lr-load` listener starts or clears during a reload stays; before, the earlier query came back over it.
  - `lr-notebook-viewer` and `lr-xml-viewer`: `clearSearch()` right after `search()` also stops the scroll to the match.
  - `lr-attachment-trigger`: its menu opens in a scoped element registry.
  - If the engine stylesheet fails to load, `lr-map` shows an error and `whenControlsReady()` rejects. A new style tries again.
  - `lr-map`: a `jumpTo()`, `flyTo()` or `fitBounds()` called while optional code loads no longer lands after a later camera command.
  - `lr-map`: a camera command that a listener calls while an older command runs no longer lands before a newer command.
  - `lr-ebook-viewer`: `links` and external-resource restrictions also apply to MathML links and inline SVG in chapters; pictures from the book still show.
  - `lr-spreadsheet-viewer`: a text file whose first column is called `ID` and is separated by semicolons opens. The entry that registers the element also shows `.xlsm`, `.xlsb` and `.ods` files in `lr-document-viewer`.
  - `lr-openapi-viewer`: a schema property called `__proto__` is shown and no longer changes its neighbors.
  - `lr-contact-viewer`: vCard 2.1 values marked `QUOTED-PRINTABLE` without `ENCODING=` are decoded. The same words inside a quoted parameter, or before another encoding, no longer make a line swallow the next one. A list such as `ENCODING=QUOTED-PRINTABLE,` is read to its last value, and an empty or broken `ENCODING` parameter after it ends the property at its own line.
  - `lr-dataset-viewer`: unsigned Parquet integers are no longer shown as negative numbers, and times before 1970 are no longer rounded up.
  - `lr-email-viewer`: names that contain a comma in quotes stay one recipient in Outlook messages, also with quotes in the middle of the name, escaped quotes or a quoted address. Angle brackets inside a quoted address stay in the address, and an inch mark at the end of a name is kept.
  - EMF pictures: text with negative character spacing keeps its width. Bitmaps with their own alpha mask, of any width and with 16 or 32 bits a pixel, keep their transparency.
  - `lr-document-viewer`: removing the `links` attribute gives the viewer inside its own default back.
  - `lr-document-viewer`: with `links="native"`, a link is no longer opened when a listener of `lr-link-activate` has replaced the document.
  - `lr-csv-viewer`: a cleared, empty or failed document releases the rows of the previous one.
  - `lr-diagram-viewer`: the button that switches between diagram and source is announced by the view that it shows next, without a contradicting pressed state.
  - In `lr-pdf-viewer`, `getOutline()` resolves with an empty list when the outline cannot be read.
  - `lr-icon`, `lr-image-viewer` and `lr-video`: the error page of a failed request, an answer that is no longer needed and a file that announces more than the size limit are no longer downloaded.
  - `lr-pptx-viewer`: when slide changes, anchor jumps and searches overlap, the one started last decides the slide, however long each takes. Scrolling by the reader counts too, and so does a slide chosen in an `lr-search-change` listener. A late failure of an older request no longer closes the presentation, and a search highlight that arrives late is dropped.
  - `lr-pptx-viewer`: when a listener of `lr-slide-change` chooses another slide during a search, the older match is no longer highlighted there. A slide event of the replaced presentation no longer fires `lr-slide-change` after new `data` or `src`.
  - `lr-map`: a camera session is not opened or continued while an accepted camera command still waits for its turn.
  - `lr-map`: camera commands keep their order when a listener of a running command completes the update of the map itself.
  - `lr-docx-viewer`: when anchor jumps, searches, search steps and highlight actions overlap, the one started last decides the place, however long the text code takes to load. An assigned `anchor` counts from its assignment. A search that a newer one replaces resolves `0` and fires no event, and a jump that was replaced or cleared no longer scrolls.
  - `lr-pdf-viewer`: a viewer with annotations or forms no longer freezes the browser tab when it is moved in the document while its pages are shown.
  - `lr-docx-viewer`, `lr-ebook-viewer`, `lr-email-viewer`, `lr-html-viewer` and `lr-openapi-viewer`: when a listener of `lr-link-activate` replaces the document, the link of the old document stays closed.
  - `lr-pdf-viewer`: a viewer that is moved in the document keeps its page, its form fields and the highlights of scanned pages, closes an open signature dialog and draws each page only once.
  - `lr-pdf-viewer`: when page changes, anchor jumps and searches overlap, the one started last decides the page, however long each takes. Scrolling by the reader counts too, also with the scrollbar or assistive technology, and so does a page chosen in an `lr-search-change` listener. A search that is still running when another document replaces its own resolves with 0, not with the matches of the new document.
  - `lr-pdf-viewer`: a jump to a quote also finds it when the text of its page arrives after the jump has started, and a jump to a quote or region stays there while the pages above it take their real height.
  - `lr-graph` and `lr-pdf-viewer`: when the page controls of a graph source or the signature dialog cannot be loaded, they show and announce a message. The next update, or asking for the signature again, tries again. `lr-graph` has a new part `load-error` for it.
- 604bcbd: `lr-calendar`, `lr-video-playlist`, `lr-notification-list`, `lr-graph-legend` and `lr-map`: secondary text (counts, durations, metadata, excerpts, days outside the month and hidden legend entries) switches to the normal text color while its row, day or entry is hovered or pressed. Before, it fell below a contrast of 4.5:1 in the light theme.
- 026530a: - `lr-thread-list`: End, Home and the arrow key from the search field reach their row also when a style sheet sets `scroll-behavior: smooth` on the `viewport` part. Before, the focus could stop at another row.
  - `lr-tree`, `lr-file-tree` and other components with a `treeSource`: `revealSourceKey()`, End, Home and the arrow keys reach their row also when a style sheet sets `scroll-behavior: smooth` on the list. Before, `revealSourceKey()` could return `false`.
  - `lr-log-viewer`: a smooth jump to the newest line ends when the viewer is removed, and the viewer follows the newest line again when it returns.
  - `lr-log-viewer`: a match that is revealed while the viewer is hidden is in view once it is shown. Completely new `entries` start at the first line.
  - `lr-log-viewer`: `data-lr-motion` is also respected when it is set outside the shadow root the viewer is in.
- 1bf2fa5: `npx --package @aceshooting/lyra-ui lyra-ui check-usage` reports the right line and column, and reads tags correctly, in files that have an emoji or another character outside the basic range in or after a comment.

  `npx --package @aceshooting/lyra-ui lyra-ui check-usage --check-imports` reports a tag that your code uses on its own when an imported component registers it only on first use, such as `<lr-spinner>` with only `lr-table` imported. `registrations.json` lists these tags in `lazyRegisters`.

  `lyra-ui-migrate` matches lowercase JSX and Svelte bindings (such as `<lr-table rows={records} />`) against properties for every `--origin=lyra-v*`, checks names imported from `all.js` or `ssr/all.js` like names from the package root, and leaves text inside CSS comments of `css` templates unchanged.

  `npx --package @aceshooting/lyra-ui lyra-ui check-usage` accepts `onlr-change` and the other event attributes in JSX and Svelte, and `ref` and `key` in Vue templates; it reported them as unknown attributes.

  `npx --package @aceshooting/lyra-ui lyra-ui check-usage --check-imports` knows what a family import such as `components/forms` registers. `all.js` no longer hides a missing import of another package, such as `<lr-live-chat>`, and `autoloader.js` counts only when the file uses its `start()`, `startLoader()` or `discover()`, or re-exports one of them. A dynamic import alone does not start it. `components/layout` also counts for the controls that it registers for `lr-filter-bar`, such as `<lr-select>`, and a script tag for `lyra.js` no longer counts, because that file registers nothing.

  `registrations.json` no longer says that `lr-menu-item.js` registers `<lr-menu>`; the new optional field `unregistered` names such tags. `integrations` now lists every published module that registers elements without being a component's own entry, such as `lr-agent-workspace-core.js`, not only three of them.

  `lyra-ui-migrate` reports a removed `::part()` name at its own column when the selector names several parts.

  `lyra-ui-migrate` recognizes a name in every fixed form: in parentheses, with `as const` or `satisfies`, in a template without parts and in a conditional. Before, renaming one slot could silently merge it with another whose name was written like that. If the other name is computed or can come from a spread, the slot stays as it is and is reported. Vue bindings with a modifier, such as `:slot.prop`, count too. The same holds for attributes and properties that a Svelte `{name}`, a Vue `v-model:name` or an Angular `[(name)]` also sets, for `exportparts`, and for one handler on an old and a new event name.

  `lyra-ui-migrate` reports an attribute or property instead of renaming it when a script in the same file also writes the new name, such as `setAttribute('search', …)` next to `removeAttribute('query')`. Renamed, the two would be one attribute, and its value could be lost.

  `lr-map` shows an error when the coordinate menu fails to load. Turning off `coordinate-menu` clears the error.

  `lyra-ui-migrate` adds `--origin=lyra-v38` to rewrite or report 38.4.0 to 39.0.0 upgrades (including companion names for `<lr-live-chat>`, `<lr-docx-editor>`, and `<lr-gen-view>`, removed slots, deprecated types, 1-based paging sites, reflected-attribute selectors, and project-wide informational `notes` that do not fail `--check`).
- 1bf2fa5: - `lr-env-list`, `lr-message-feedback`, `lr-notification-list`, `lr-pagination`, `lr-stream-status`, `lr-thread-list` and `lr-transfer-manager` show a message, with the part name `load-error`, when the code of an inner element cannot be loaded. Before, that place stayed empty.
  - `lr-filter-bar`: relayed `focus` and `blur` events of its controls stay inside the bar; use `focusin` and `focusout`. Native `input` and `change` still leave it.
  - `lr-step` and `lr-stepper`: when a prefixed and an unprefixed custom property are both set, the prefixed one (`--lr-stepper-marker-size`, `--lr-stepper-connector-*`, `--lr-stepper-step-gap`, `--lr-step-pulse-color`) now wins. Remove it where you want the unprefixed value.
  - `lr-model-settings-panel`: a temperature that the panel corrects after a write from the application no longer emits `lr-change`. This applies to a new range or step, and to a `temperature` outside the range: with the default range, `temperature = 5` becomes `2` silently. Before you store the value, await `updateComplete` and read `temperature`. A change by the user still emits `lr-change`.
  - `lr-export-button`: after `preventDefault()` on `lr-export-request` the format menu closes, focus returns to the trigger unless the listener moved it, and an earlier export error is cleared. The menu stayed open before.
  - `lr-selection-toolbar`: when it closes while one of its actions has focus, focus returns to the element that had it before.
  - `lr-tool-approval-dialog` and `lr-confirm-bar`: Approve is disabled until the arguments are visible. When the JSON viewer cannot be loaded they appear as plain text; arguments that have no text form keep Approve disabled. Before, a call could be approved with its arguments missing from the screen.
  - `lr-approval-queue`: when the review dialog cannot be loaded, the review closes with `lr-approval-close` reason `'load-failed'`, a message is shown and announced (part `load-error`), and opening the request again tries again. Before, the request could not be opened any more.
  - `lr-tool-param-form`: no `pattern` in a schema can freeze the page. Patterns with nested repetition, which were refused or slow, are now checked in linear time; patterns with backreferences are refused.
  - `lr-activity-feed`, `lr-agent-eval-dashboard`, `lr-agent-run`, `lr-context-inspector`, `lr-eval-dataset`, `lr-eval-result`, `lr-eval-run`, `lr-test-results`, `lr-tool-call-block`, `lr-tool-param-form` and `lr-tool-result-view`: when the code of a part cannot be loaded, they show and announce a message (part `load-error`), and the next update tries again.
  - `lr-task-list`, `lr-trace-tree` and `lr-span-waterfall`: when the code of the `treeSource` view cannot be loaded, they show and announce a message with a Retry button instead of staying empty.
  - `lr-task-list`: with `reorderable` and more than 1,000 tasks, the focused task keeps its focus and tab stop when it is scrolled away, and the arrow keys, Home and End reach every task.
  - `lr-trace-tree`: the scroll range of a long tree is right before the first scroll.
  - `lr-mcp-app`: a change inside a Map, Set, Date or Blob in the resource `metadata` reloads the app.
  - `lr-element-picker`: picking works on forms whose controls are named like DOM members, for example `children`.
  - `lr-filter-bar`, `lr-prompt-studio`, `lr-tool-param-form`, `lr-file-input`, `lr-video-playlist`, `lr-knowledge-graph-explorer` and the columns menu of `lr-data-grid`: when a row is added or removed above the focused one, focus and typed text stay with their row. Before, they moved to another row.
  - `lr-knowledge-graph-explorer`: when the focused search result or pin is removed, focus moves to its neighbour.
  - `lr-map`: a change of `anchor-close-appearance` keeps the focus on the close button.
  - `lr-agent-workspace`: when the conversation has more than 500 messages, a note (part `input-limit`) says that only the newest 500 are shown.
  - `lr-drilldown-panel`: an entity with more than 128 properties has a `limit` note.
  - `lr-transcript-feed` and `lr-activity-feed`: an entry whose id is only Unicode white space, such as a no-break space, is left out like one with a blank id.
  - `lr-agent-question`: a new `request-id` also clears a half-typed number and shown errors of the former question. `updateComplete` waits for the fields of a new schema.
  - `lr-eval-run`: opening and closing a review in the tool trace of an example no longer reaches `lr-approval-open` and `lr-approval-close` listeners of the page.
  - `lr-voice-picker`: a value that an `lr-preview-change` listener sets while another value is being written stays.
  - `lr-model-select` and `lr-voice-picker`: without a highlighted option there is no empty `aria-activedescendant` attribute.
  - A press outside a popover, select, dropdown or other popup that is open above a dialog, sheet, drawer, command palette or lightbox closes only the popup. Before, it also closed the surface below. Press again to close that one.
  - `lr-dialog`, `lr-drawer`: when they close above an `lr-sheet` or a native modal dialog, that surface takes focus, clicks and Escape again at once, not only after the exit animation.
  - `lr-dialog`, `lr-drawer`, `lr-lightbox`: when an `lr-show` listener removes them from the page, they stay closed and are not open when they come back.
  - `lr-dialog`, `lr-drawer`, `lr-sheet`, `lr-lightbox`, `lr-command-palette`, `lr-action-bar`, `lr-alert`: when an `lr-hide` listener opens them again, the old close reports nothing more, also when the listener closes them again or the overlay had been removed from the page.
  - `lr-flow-canvas` with `nodes-draggable` and `lr-dashboard-grid` with `cells-draggable`: a click on a label, a Lyra checkbox or switch, or an element with a click listener inside a card works. A drag starts after 4 pixels of movement in the canvas.
  - `lr-sheet`: a `label` of only spaces no longer leaves the dialog without a name, and close snap points such as 50.1 % and 50.4 % have their own slider value and announcement.
  - `lr-tab-group`: when an `lr-tab-group-select-request` listener removes or renames the requested tab, the current panel stays. Before, the group reported `lr-tab-hide` for it.
  - `lr-filter-bar` and other components that load parts on demand: `updateComplete` waits only for parts that this element contains, not for those of another instance.
  - `lr-known-date`, `lr-json-viewer`: an arrow key or Backspace that the page or an input method has already taken no longer moves the focus.
  - `lr-icon`: when its loading code cannot be downloaded, a named icon announces the error, as it does for a failed file.
  - `lr-relative-time`: with `sync`, it shows the current phrase at once when it returns to the page.
  - `lr-tab-group`, `lr-page`, `lr-responsive-panel`: a breakpoint in only `rem` or only `em` no longer rebuilds its observer on every update.
  - More size and color tokens can be set on individual parts with `::part()`, including `--lr-period-picker-radius` on the trigger of `lr-period-picker` and `--lr-tree-toggle-size` on the toggle of `lr-tree-item`. Set a size shared by several parts on the element itself. Examples include the row height of a virtual `lr-data-grid` and the font and line height of `lr-code-editor` (also on its part `editor`).
  - `lr-known-date`: a form reset removes `data-invalid` at once, not only after the next update.
  - `lr-responsive-panel`: a server-rendered panel in a narrow place keeps the presentation of the server for its first render also when the browser reports its size before that render.
  - Lingala: the messages for a cleared selection in `lr-action-bar`, `lr-flow-canvas` and `lr-tree-select` use the same word for the selection as the button that clears it.
  - `lr-dashboard-grid`: a cell no longer follows the pointer after the mouse button was released over content that stops the release event.
  - `lr-responsive-panel`: a server-rendered panel that gets wider while it hydrates no longer stays modal.
  - `lr-tab-group`: when a listener, also one of `lr-activate`, removes, hides, disables or deselects a link tab while it is being selected, its link is not followed.
  - `lr-flow-canvas`: a pan, node drag or connection drag ends when the content of a node stops the release event, or when the mouse moves with no button pressed.
  - `lr-dashboard-grid`: a cell press or resize that does not hold the pointer ends when the window loses focus.
  - Rows with a `NaN` key keep their elements when the list around them renders again.
  - `lr-filter-bar`: `--lr-filter-bar-control-font-size` also sizes `lr-time-input`, `lr-date-time-input`, `lr-period-picker`, `lr-country-picker`, `lr-currency-picker`, `lr-time-zone-picker`, `lr-model-select`, `lr-voice-picker` and `lr-otp-input` in a custom filter.
  - `lr-stepper`: `aria-labelledby` on the element names the step list, or the group or navigation landmark around `lr-step` children.
  - `lr-activity-feed`: when a new `renderText`, a new `virtualizeAt` or `requestUpdate()` removes the focused link or button of an entry, focus moves to the header instead of leaving the feed.
  - `lr-message-parts`: Retry and Resume buttons that would have the same accessible name also get their position, such as "(1 of 2)".
  - `lr-number-ticker`: a ticker that starts with `value` equal to `start-value` announces the next change. A `value` that changes together with `restart()` is announced too.
  - `lr-toast` in a scoped registry no longer removes a toast from its markup because the page, but not yet the scope, defines `lr-toast-item`.
  - Built-in English count texts are right for the number one too. Most of them put the number after a label, for example "Pending approvals: 1", "Rows: 1" and "Minimum number of characters: 1." instead of "1 pending approvals", "1 rows" and "Use at least 1 characters." Others are shorter: "240 px" and "120°". The number of decisions that need a review reads "2 to review". This covers `lr-approval-queue`, `lr-dataset-viewer`, `lr-tool-param-form`, `lr-tool-select-dialog`, `lr-eval-run`, `lr-ingestion-queue`, `lr-graph`, `lr-mind-map`, `lr-flow-canvas`, `lr-embedding-explorer`, `lr-neighbor-list`, `lr-heatmap`, `lr-word-cloud`, `lr-histogram`, `lr-key-value-input`, `lr-search-query-input`, `lr-env-list`, `lr-transfer-manager`, `lr-otp-input`, `lr-message-feedback`, `lr-color-picker`, `lr-policy-summary`, resize handles and the chart summaries. The translations are unchanged; a test that compares the old English text needs an update.
  - `lr-approval-queue` and `lr-tool-param-form` choose the plural form of an own count text by the number. Before, a text with `one` and `other` always used `other`.
  - `toast()` of an `lr-alert` in a scoped registry uses the `lr-toast` of that registry. Before, it registered `lr-toast` and `lr-toast-item` for the whole page. Without `lr-toast` in the registry the alert is removed, the promise settles, and the console names the missing element once.
  - `createDiagramFenceRenderer()` in a scoped registry shows the `lr-diagram-viewer` of that registry. Before, it registered the viewer for the whole page. Without the viewer in the registry the code block stays, and the console names the missing element once.
  - In Node, importing a component family such as `@aceshooting/lyra-ui/components/data` also registers the children that have server entries, including those a browser loads on demand.
- 1bf2fa5: - `lr-virtual-list`: a jump to a row ends on reader input, when the row or data disappears or when another jump starts. Page scrolls usually end it too. When replacing a smooth jump, a small step towards the new target or a same-task move towards the old one can count as part of the jump. The content height stays the same during a smooth jump, reduced motion overrides CSS `scroll-behavior: smooth` on internal scrollports, reduced-motion and instant jumps under CSS `scroll-behavior: smooth` no longer stall or lose their focused row, and once a page scroll has moved after an instant or reduced-motion jump, auto-height measurement anchoring ends the jump instead of canceling it.
  - `lr-virtual-list`, `lr-trace-tree`, `lr-span-waterfall`: a jump to a row whose data loads afterwards shows the whole row, not a place above it.
  - `lr-virtual-list`: replacing a focused row again and again no longer uses more memory.
  - `lr-page-rail`: when the document gets shorter during a jump to a page it no longer has, focus stays where it was.
  - `lr-virtual-list`: `scrollToIndex()` stops the smooth scroll of an earlier call also when its row is already in view, works on a list that is hidden at that moment (also when shown again in the same task), and takes `Infinity` as the last row. A list that is hidden and shown again keeps its place.
  - `lr-page-rail`: End and Page Down move the focus also when a style sheet sets `scroll-behavior: smooth` on the list.
  - `lr-sheet`: an open sheet that is moved in the page can again be closed with Escape or a click on the backdrop, and keeps focus and page scrolling locked. A sheet that closes during a drag opens at its snap point the next time.
  - `lr-virtual-list`: inside a closed shadow root, the focused row stays mounted while it is scrolled out of view and keeps the focus when rows change their order. The same applies to `lr-page-rail` and other components built on it.
  - `lr-agent-workspace`: a message with only `text` renders as it streams while its `status` is `'streaming'`; with the core entry, streaming text parts do too.
  - `lr-comment-thread`: focus and an open edit stay on their comment when another comment or reaction arrives before it.
  - `lr-chat-viewport`: a scroll up with the keyboard stops following also while an answer is streaming.
  - `lr-markdown`: changing options during streaming no longer shows old blocks above the new ones. Fence renderers whose module did not load report `lr-render-error` and are tried again with new content, with new renderers and when the element is inserted again, also when another view has loaded the module in the meantime.
  - `lr-message-parts`: a part renderer that did not load is tried again when a new part arrives, and server-rendered parts stay in place during hydration.
  - `lr-virtual-list`: a row with its own key no longer takes over the content elements of a row that scrolled away, so an open `<details>` or a typed value cannot appear in another row.
  - `lr-virtual-list`: a `ref()` or async directive in a row with its own key is told when the row scrolls away. `lr-page-rail` releases the thumbnail of such a page again.
  - `lr-virtual-list`: a render during `scrollToIndex()` no longer stops the scroll short of its row. In `lr-page-rail`, the End and PageDown keys reach their page in Safari again.
  - `lr-virtual-list`: when rows above the view turn out taller than estimated near the end of the list, the view keeps its place.
  - `lr-stepper`: hidden steps no longer count in the total after a step change.
  - `lr-help` now exposes `open`, `show()`, `hide()` and `toggle()`. The attribute follows the accepted state and successive toggles count before the first render.
  - `lr-message-actions`: the reveal has no transition with reduced motion.
  - A dialog, drawer, alert, timeline, maximized widget, date picker, time range or tree select inside another component no longer takes over internal styles from it.
  - Size tokens set through a part work again for `lr-button`, `lr-checkbox`, `lr-switch`, `lr-progress-ring`, `lr-help`, `lr-time-input` and the controls and legend of `lr-map`.
  - `lr-sheet`: `show(index)` called from an `lr-show` or `lr-close-request` listener now applies the snap point it asks for.
  - Names and announcements read from slotted content no longer contain extra spaces where a template split the text: `Files (${count})` is read as "Files (3)", not "Files ( 3 )".
  - `lr-lightbox`, `lr-tour`: when an `lr-hide` listener opens them again, they no longer report `lr-close` (and `lr-tour-end`) while they are open.
  - In a scoped element registry, `lr-streaming-text` uses Markdown once the renderer is registered in that scope.
  - `lr-tour`: `start()` called while an end is being proposed keeps the tour open and starts it at that step. Before, the tour reported `lr-tour-start` and then closed.
  - `lr-markdown`: when a new answer starts to stream before the streaming code has loaded, its text is shown at once. Replacing the text while it streams no longer hides a closing code fence. A `scrollToAnchor()` call that a newer one replaced no longer scrolls.
  - `lr-message-parts`: text and reasoning show their source text until the Markdown element has loaded, also when it cannot be loaded. In a scoped element registry it uses the elements of that registry and registers nothing globally.
  - `lr-prompt-input`: a value that a native `change` listener sets stays.
  - `lr-chat-viewport`: with `live-settle`, a message with `status="streaming"` is announced only when it ends, also after a long stream with a pause.
  - `lr-widget-renderer`: a button of a widget document reports no action before the button element has loaded, so a disabled one cannot be used.
  - `lr-json-viewer`, `lr-xml-viewer` and `lr-diff-view`: in a scoped element registry that has `lr-virtual-list`, they no longer register it globally.
  - `lr-stream-status`: a stream that stalls and recovers, or restarts, within one task is watched for the next stall again.
  - `lr-stream-status` and `lr-message-parts`: `::part(resume)` styles only the button, not also the element around it, so a border or padding is drawn once. The new part `resume-host` is the element around it: use it for a margin or the place of the button.
  - `lr-markdown`: when the code for progressive streaming cannot be loaded, the streamed text stays visible as plain text, `lr-render-error` is dispatched once and the code is not asked for again with every token.
  - `lr-markdown`: a view that was shown as plain text because its parser or sanitizer could not be loaded renders Markdown once the code is available.
  - If the selected text changes while quote support loads, `lr-markdown` skips the stale `lr-text-select` event.
  - A select, menu or other popup inside a dialog, sheet, tour or command palette paints its own surface level (`--lr-color-surface-container-high`) instead of the level of the dialog. This is visible only in themes where both levels differ; `--lr-overlay-surface` still sets both.
  - `lr-context-menu`: `--lr-context-menu-min-inline-size` no longer widens a popup that is opened inside the menu.
  - `lr-popover`, `lr-dropdown`, `lr-tooltip`, `lr-details`, `lr-time-input`, `lr-date-input` and `lr-context-menu`: a listener of the cancelable open or close event can ask for the opposite state. Before, `hide()` or `open = false` during `lr-show` was ignored and the element opened anyway, and the same happened to a reopening during `lr-hide`.
  - `lr-calendar`, `lr-flame-graph` and `lr-log-viewer`: when a listener of a change event changes the date, zoom, selection, row or following state again, screen readers hear one message, about the state that shows at the end. A change that the listener undoes in the log viewer is not announced.
  - `lr-sheet`: two `detents` that are 0.0001 apart are both kept, and a fast drag can move from one to the other.
  - `lr-sheet`: when a listener of `lr-snap-change` moves the sheet again or replaces `detents`, screen readers hear one size, the one that shows at the end.
  - `lr-context-menu`, `lr-color-picker` and `lr-time-input`: a listener of `lr-show` or `lr-hide` that removes the element closes it, whatever was asked before. Before, it could be open again after it was put back.
  - `lr-accordion-item`: a listener of `lr-expand` or `lr-collapse` can ask for the opposite state with `expand()`, `collapse()`, `toggle()` or `expanded`, and `toggle()` reverses what the listener asked for before it, as `expand()` and `collapse()` do.
  - `lr-date-input`: when a listener of `lr-show` or `lr-hide` writes `open` and then calls the opposite method, the last request decides. When it writes the state that is being requested, `lr-after-show` and `lr-after-hide` still follow.
  - `lr-tooltip` and `lr-popover`: when a listener of `lr-show` or `lr-hide` moves focus to the trigger or clicks it, they no longer open after `show-delay`.
  - `lr-dock-panel` and `lr-responsive-panel`: a method called in a listener of `lr-toggle-request`, `lr-toggle`, `lr-close-request` or `lr-close` is no longer ignored; the last request decides.
  - `lr-activity-feed`, `lr-thinking-panel`, `lr-task-list` and `lr-multi-split`: a listener of `lr-toggle-request` that writes the current state keeps it.
  - `lr-time-input`, `lr-tree-select`, `lr-color-picker`, `lr-date-input`, `lr-model-select` and `lr-voice-picker`: every opening that `lr-show` announced now reports `lr-hide`, also when the picker is disabled, readonly or removed or its popup cannot be placed. A removed `lr-color-picker` still closes without events.
  - `lr-popover`, `lr-dropdown`, `lr-tooltip` and `lr-context-menu`: setting `disabled` in a listener of `lr-show` keeps them closed, and in a listener of `lr-hide` they close even when the event is cancelled. `lr-hide` is not cancelable while they are disabled.
  - `lr-popover` and `lr-tooltip`: `showAt()` and `show({ returnFocusTo })` in a listener of `lr-show` set where the opening appears and where focus returns.
  - `lr-time-input` and `lr-date-input`: a listener of `lr-show` that moves the field to another document ends the opening.
  - `lr-chat-viewport`: adding a message to a long transcript no longer checks every earlier message again.
  - `lr-dialog`: when a script clicks somewhere else while the user presses the backdrop, only the popup that owns the press closes. Before, the dialog could close together with it.
  - `lr-popover`, `lr-tooltip` and `lr-sheet`: one that finishes opening below another popup no longer takes the focus out of it.
  - When a popup or dialog closes while a text tooltip is open below it, the focus goes to the next popup or, if the opener was removed, near its old place. Before, it could be lost.
  - The focus return after a popup or dialog has closed no longer takes the focus from a third-party modal, or from the trigger of a popup, that opened in the meantime.
  - `lr-tooltip`, `lr-popover` and `lr-help`: when the pointer leaves the trigger, or keyboard focus that opens them moves away, during `lr-show`, they close again. Before, they could stay open.
  - `lr-select`, `lr-combobox` and `lr-locale-picker`: when a listener of `lr-show` moves the focus away, the list still opens. Before, that blur closed it again.
  - `lr-virtual-list`: `scrollToIndex()` also works before the first render, for example in the task that adds the list. A smooth jump ends when the list is moved or removed, or gets another `scrollElement`. Before, an outer scroller went on to the target, and in Firefox a moved list did too. Reader input continues. Removing the list can also stop a script scroll that resembles a running or recently replaced smooth jump. A smooth jump that replaces another one also reaches its row when Chromium drops it after its first step, and in Safari it stops with the list on a busy page too. In Firefox, the list measures its rows again after the page has stopped such a jump.
- f7043d6: `lr-graph`: a node at a very large coordinate no longer freezes the canvas. A node replaced in the force layout keeps its place but none of the fields that the new record leaves out. A changed force or size settles a seeded or reduced-motion layout at once, so canvas hover keeps working. A second press on a selected edge clears it, also within half a second. A second finger no longer leaves a dragged canvas node pinned. The tooltip of a removed canvas node disappears. The canvas draws the dashed stub of an edge whose target is missing. Rows of the list view keep focus and activation with their record when the order changes. A camera that you assign after a gesture is not reported back by `lr-camera-change`. Activating a source row reports where the diagram draws the node, and proposes no selection when a listener has just changed the selection mode.
- 346b723: `lr-radio-group`, `lr-toggle-group` and `lr-accordion` no longer place their tab stop on an item with `visibility: hidden`. In a hidden group, an item that is set back to visible gets the stop. A radio group in a `<fieldset>` that was disabled at first can be reached with the keyboard once the fieldset is enabled, and toolbars notice when a fieldset around them enables or disables their slotted buttons.
- 346b723: `lr-menu`, `lr-menubar`, `lr-table` and the arrow-key lists inside other components pass over items that CSS hides with `display: none` or `visibility: hidden`. Such an item no longer takes the tab stop, and arrow keys no longer stop at it. Hiding an item this way also closes its open submenu.
- c412d23: Highlighted code keeps its lines, and compact fields their height.

  - `lr-diff-view` and `lr-code-block` show the right text on every highlighted line when the source has a lone carriage return as a line break. Before, the lines after it moved up.
  - Highlighting a source with many slow lines stops after about a second, or up to three when it has to be repeated, and leaves the rest plain. Before, only the time of each line was limited.
  - A language embedded in another one, such as a script in HTML, no longer stays plain when preparing it takes longer than half a second.
  - `lr-code-block` keeps its theme colours when highlighting runs out of time. Before, the whole block stayed plain. The per-category properties such as `--keyword-color` do not apply to such a block.
  - `lr-search-query-input`, and `lr-combobox` with a clear button, keep their row height at the sizes `2xs` and `xs`. They were taller than at size `s`, or grew by the border.
  - The buttons of a disabled `lr-search-query-input` are dimmed once, like the rest of the field, not twice.
- 5f96e1f: - Server-rendered fields keep their label, hint, error and required-field references after hydration. `lr-color-picker`, `lr-select`, `lr-time-input`, `lr-phone-input`, `lr-otp-input`, `lr-radio-group`, `lr-checkbox-group`, `lr-token-input`, `lr-emoji-picker`, `lr-transfer-list`, `lr-tree-select`, `lr-search-query-input`, `lr-key-value-input`, `lr-rubric-form`, `lr-known-date`, `lr-graph-query-builder`, `lr-stat` and `lr-message-feedback` could point `aria-labelledby` or `aria-describedby` at an id no element had, when the page and the server had generated a different number of ids. The ids of these fields are now constant within each shadow root.
- 2011cc6: - These components show a notice in the part `limit` when a collection they were given is larger than their input limit, instead of leaving out the rest silently: `lr-context-inspector`, `lr-change-review`, `lr-tool-select-dialog`, `lr-policy-summary`, `lr-commit-card`, `lr-agent-eval-dashboard`, `lr-eval-result`, `lr-prompt-studio`, `lr-provenance-panel`, `lr-entity-dossier`, `lr-community-card`, `lr-chunk-inspector`, `lr-knowledge-base`, `lr-notification-list` and `lr-message-parts`.
  - `lr-transfer-list`, `lr-tree-select`, `lr-sequence-strip`, `lr-condition-builder` (`fields` and their options) and `lr-graph-query-builder` (type options and saved queries) do the same for their own limits.
- 823771b: `scrollToAnchor()` called right after a new `src` or `data` jumps in the new document. Before, it resolved `false` in the PDF, PowerPoint, Word, email, notebook, GeoJSON, archive and e-book viewers and in `lr-av-player`. In `lr-xml-viewer`, a jump that was still looking for its target when `src` changed no longer lands in the new document.
- 2519655: - Repainting an `lr-chart` whose series use color tokens does less style work.
  - `lr-copy-button`: a `--lr-icon-button-color` set on `::part(base-control)` stays on hover and press.
  - `lr-app-rail` and other scrolling surfaces: the glass layer has its right size when `applyLyraStyleScope()`, or `data-lr-surface` on an element around them, switches them from solid to glass.
  - `lr-element-picker`: picking ends at once when `active` is set to `false`, so an Escape right after it reaches the page.
  - `lr-page`: in forced colors, the skip link shows that the pointer is on it.
  - `lr-chip-group`: with `selection="multiple"`, a chip with an empty `value` is not part of the selection. Before, `value` held an empty string that was lost when it was assigned again.
  - `lr-action-bar`: `clear()` returns `false` and fires no `lr-clear` when an `lr-close` listener moved the bar to another document.
- 7951e38: Work that finishes late no longer acts on something that has ended or changed:

  - `lr-push-to-talk` sends no more audio after a recording was cancelled or the control was disabled or removed. A normal stop still delivers the last part.
  - `lr-qr-code` and `lr-image-viewer` report no failure for a value or source that was replaced meanwhile.
  - `lr-alert`: `show()` and `hide()` called before the first render give way to a later call, and their promises also settle when the alert is removed.
  - `lr-selection-toolbar` reports no copy after it closed, and a late failure no longer marks a newer selection. `lr-json-viewer` and `lr-log-viewer` report no copy after copying was switched off or the copied content is gone. In a live log, a copied line that is still in a new `entries` array is confirmed on its new row.
  - `lr-live-chat` starts no tool, opens no stored conversation and downloads no picture for a conversation that was closed or replaced.
  - The WebGL2 graph cancels its frames in the window it is shown in.
- f7043d6: - `lr-rating`: a rating that a `lr-change-request` listener made impossible, for example with a smaller `max`, is dropped without `lr-input`, `lr-change` or `lr-activate`.
  - `lr-knowledge-base`: a summary whose counts cannot fit into the sources outside the page shows the load error instead of impossible totals.
  - `lr-search-query-input`: a word before a colon with more than 128 characters is text, so it stays in `value` and in the form. A long key no longer hides the value and the remove button of its token.
  - `lr-slider`: a long value beside the track wraps inside the control.
  - `lr-time-range`: handles always move in the direction of the value, also on the first step from an end, and their hit area stays inside the control.
  - `lr-checkbox` keeps its invalid border under the pointer.
  - `lr-select`: the documentation says that `selectedOptions` has no entry for a value without a matching option. Read such a value from `value`.
  - `FormErrorSummaryController` keeps its errors if a later listener cancels the reset. After a successful reset, `onChange` runs just after `form.reset()` returns or in a task after a click on a reset button.
  - Dropping a folder together with files no longer adds the folder itself as a file on systems where a folder has a size.
  - `findUnscopedThemeInputs()` also reports a form with a field named `style`.
- f7043d6: - `lr-known-date`: a part with a space or a sign, such as `' 2026'`, keeps its text and is bad input. It no longer gives a `value`.
  - `lr-animated-image`: assigning the same `src` loads the image again, as documented, so you can retry after `lr-error`.
  - `lr-menu-item`: `--submenu-offset` counts away from the parent also when the submenu opens on the other side for lack of room.
  - `lr-segmented`: `--lr-segmented-segment-min-inline-size` works with `label-break="word"`.
  - `lr-scroller`, `lr-split-panel`, `lr-stepper` and `lr-tab-group`: keys and scroll buttons follow the CSS `direction` property when it differs from `dir`.
  - `lr-multi-split`: a disabled split keeps the line between its other panes while one pane floats.
  - `lr-rubric-form`: the space between fields is back, and `--lr-form-control-label-gap` sets the space under the main label.
  - `lr-radio` keeps its invalid border under the pointer, and the selected button of `lr-period-picker` mixes its hover and pressed fill from `--lr-period-picker-pressed-bg`.
  - `lr-locale-picker`, `lr-radio` and `lr-emoji-picker` read more of their tokens when you set them through `::part()`. A pressed plain locale picker follows `--lr-icon-button-hover-bg`.
  - `lr-time-input`, `lr-key-value-input` and `lr-emoji-picker` dim their buttons once, not twice, while disabled.
  - `lr-avatar-group`: the focus ring of the "+N" button encloses the whole disc.
  - `lr-rich-text-editor`: the tick of a finished task looks the same in right-to-left text.
  - With forced colors, selected, pressed, focused, invalid and disabled states are easier to tell apart in the emoji, time, code, phone, radio, key-value, Markdown, rich text, rubric and image editors.
- f7043d6: Navigation, stepper, split and reorder components handle more page states correctly.

  - `lr-section-nav` works with a form as its container, whatever the names of its fields. It also follows `hidden` and `inert` on the elements around the container.
  - `lr-segmented` requests and reports an activation that comes right after a write to `value`. `scrollToValue()` ignores a segment that was just removed.
  - `lr-reorder-list` keeps the first of two rows with the same value as the owner of that value when a move passes the other. A move whose listener changes `controlled` is dropped.
  - `lr-page` returns focus to the control used last when a drawer opens after a refused toggle.
  - `lr-split-panel` opens at `default-position` when it was hidden at first and has a `primary` pane. A position that a listener of `lr-resize` or `lr-reposition` sets is no longer stored or reported as the resize of the user: `lr-resize-change` and `lr-reset` do not follow.
  - `lr-stepper` ignores the activation of a step that was just replaced or disabled. `data-stepper` buttons also work inside a closed shadow root, and a removed stepper no longer listens to the page. An `lr-step` that leaves its stepper becomes a plain standalone step.
  - `lr-tab-group` shows a tab without a panel once the external label of that tab gets text.
  - `lr-multi-split` restores a layout whose folded panel had no share, shares the space equally when the only panel with a size leaves, and keeps the options of a `collapsePane()` call when the caller changes the object later.
  - During server rendering, `lr-accordion-item`, `lr-timeline-item`, `lr-tab` and `lr-tab-panel` take their group state from their own component. An intervening custom element such as `lr-card` separates them from an outer group.
- fef5e98: - `lr-pagination` keeps the supplied offset in control when the page size changes, also when server markup arrives after the element is defined. An explicitly written `page` still wins.
  - `lr-scheduler`: changing `firstDayOfWeek`, `dayStartHour` or `dayEndHour` cancels an open press, drag or keyboard pick-up. Before, clicks and drags could stop working after a picked-up event left the visible hours or days.
  - `lr-file-tree`: `expandAll()` and `revealPath()` work right after `nodes` is assigned and before the first render.
  - `lr-data-view` (`rows`, `columns`) and `lr-time-strip` show a notice in the new part `limit` when they leave out data beyond an input limit.
  - `lr-gantt` (`resources`, `columns`), `lr-funnel` (`comparison`), `lr-category-bar` (`variants`), `lr-histogram` and `lr-histogram-core` (`zones`, `categoryColors`) show their `limit` notice for these inputs too, while the current view uses them.
- 66bca30: `lr-log-viewer`: Home, Page Up, the wheel and the other scroll inputs leave the end of a fast stream. Before, each new entry moved the view back to the end before the browser had started to scroll. After such an input, new entries now wait a moment before the view follows them. The button that jumps to the newest entry no longer starts a jump when the view already is at the end.
- 9f3dd05: `lr-log-viewer`: a scroll key, the wheel, a click or a touch during a smooth jump to the newest entry ends the jump and `follow` at once. Before, an entry that arrived right after it could pull the view back to the end or stop the reader's scroll. Ctrl+wheel no longer interrupts the jump.
- d5e114c: - `lr-transcript-feed`: the text a reader scrolled back to stays in place while new entries arrive and the oldest ones leave the feed.
  - `lr-chat-viewport` follows an `lr-virtual-list` whose code loads after the viewport.
  - `lr-kanban`: long columns and lanes no longer look empty after another column or lane is hidden, moved or inserted, and they keep their scroll position.
  - `lr-gantt`: the today line moves while the chart stays open, and the Today button and `T` go to the current day. Before, both kept the time at which the chart was opened.
  - `lr-calendar`: in the year view, the navigation button toward the range between `min` and `max` opens the nearest allowed year. Before, it did nothing when that year was further away.
  - `lr-data-grid`: fitting a column to its content, for example with a double-click on the resize handle, also makes a column narrower.
  - `lr-email-viewer` lists the Cc recipients of an `.eml` message after the To recipients, as it does for `.msg` files.
- 10f3ed0: - `lr-map` applies a pending camera assignment before a later command, even when a listener forces an earlier update to finish.
- f7043d6: - `lr-map-anchor`: the pointer keeps its distance from the coordinate when `--lr-map-anchor-arrow-size` changes while the panel is shown.
  - `lr-map`: the icons of a point layer that you add while its category is muted in the legend are muted from the start.
- 5f96e1f: Fixed: disabling an `lr-menubar-item` while its menu is open now also resets `aria-expanded` to `false`. The menu closed, but the title kept telling assistive technology that it was open.
- 05b7cae: - `lyra-ui-migrate --origin=lyra-v38` renames more by itself: the removed names of `lr-live-chat`, `read-only` of `lr-docx-editor`, and deprecated type names in imports (the local name stays). It renames an event listener only if just the name of the event changed and no other component sends that event. It changes an attribute, a property or a listener only where the code proves which element it is, and reports the others with file and line.
  - `lyra-ui-migrate --origin=lyra-v38` reports every import from `@aceshooting/lyra-3d/graph-gl2` that no longer exists.
  - `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input`: writing `value` in an `lr-change-request` listener cancels the change, as on `lr-input`. The clear button of `lr-recurrence-input` asks before `input` and `lr-input`. The migration tool now reports both.
  - `lr-json-schema-viewer` reads the note about keywords that are not shown from `schemaViewerOmittedKeywords`, no longer from `schemaViewerIssueInfo`. The migration tool now reports an override of the old key.
  - `<lr-docx-editor>`: removing the attribute `file-actions` brings back New, Open and Save. An empty value still hides them.
- 4f64f95: `lr-retrieval-results`, `lr-dashboard-grid` and `lr-message-actions` show and announce a message in the new part `load-error` when the code of an inner element cannot be loaded. Before, results, selection checkboxes, cells or actions were missing without a word. The message goes once the code has loaded.
- 9b0818c: - Show which inputs reached their limit in `lr-activity-feed`, `lr-agent-eval-dashboard`, `lr-rag-eval-dashboard`, `lr-context-inspector`, `lr-eval-result`, `lr-tool-select-dialog`, `lr-chunk-inspector`, `lr-community-card`, `lr-entity-dossier`, `lr-neighbor-list`, `lr-provenance-panel`, `lr-message-parts` and `lr-agent-workspace`.
  - `lr-prompt-studio` shows when it has shortened messages, variables or versions and disables Add message at 10,000 messages.
  - `lr-sequence-strip` reports the scan limit when no usable item or category survives. `lr-graph-query-builder` reports both choices and selected types when their retained counts differ.
  - `lr-chart` and `lr-lite-chart` skip notices for inputs the current chart type does not use.
  - When several inputs share the same translated notice, `lr-prompt-studio`, `lr-message-parts`, `lr-agent-workspace`, `lr-context-inspector`, `lr-eval-result`, `lr-tool-select-dialog`, `lr-chunk-inspector`, `lr-entity-dossier` and `lr-data-view` show it once. `lr-agent-workspace` announces only newly visible notices.
- 5f96e1f: - A closed `lr-tooltip` reads no styles when it mounts: it looks for the control inside its trigger, and reads its own content, when the trigger takes focus or the tooltip opens. Every `lr-copy-button` contains one. Until then the hidden popup keeps the `tooltip` role, also for content with controls; it becomes a `dialog` in the update that opens it. The tooltip listens for presses only while `trigger` contains `click`, and to its popup only while that is shown.
  - `lr-select`, `lr-combobox`, `lr-locale-picker`, `lr-dropdown`, `lr-menu`, `lr-copy-button`, `lr-confirm-bar`, `lr-tab-group` and `lr-flag` no longer create text nodes for the line breaks of their templates.
  - `lr-tab-group` binds its scroll buttons once the tab strip first overflows.
  - `lr-heatmap` no longer lays the page out again before each repaint, and `lr-app-rail` measures itself only for a resize that took place and places a new resize handle once.
- f7043d6: Navigation, carousel, dashboard and disclosure components handle late changes and listeners correctly in more cases:

  - `lr-carousel`: with `loop` and more than one slide per page, a page that runs past the last slide shows the real first slides there. Before, it showed copies that could not be used, or an empty space for slides that are never copied. Scrolling away from that page, in either direction, meets no empty space.
  - `lr-carousel`: `lr-slide-change` fires after the new slide is operable, so a listener can focus it.
  - `lr-app-rail-group`: items that are added to or taken out of an element inside the group follow the icon-only state.
  - `lr-app-rail-item`: a listener that disables the item in `lr-toggle-request` stops the toggle.
  - `lr-app-rail`: when `force-mode` is set before the first render, the last `lr-mode-change` names the mode that is shown.
  - `lr-card`: activating an actionable card inside another card no longer activates the outer card too.
  - `lr-command-palette`: a command or listener can close the palette and open it again. The new opening stays open.
  - `lr-dashboard-grid`: a cell with `locked` never moves, also through `resolveLyraDashboardPlacement()` and when it is locked during the same key press.
  - `lr-dashboard-grid`: when a listener replaces the cells during a move or resize, no `lr-layout-change` with the earlier cells follows. It still follows when a listener only applies the requested change or new labels.
  - `lr-accordion`: a single mode never ends with two open items when a listener opens one while another closes.
  - `lr-details` (`show()`, `hide()`) and `lr-accordion-item` (`expand()`, `collapse()`), and their after events, no longer wait for an animation that is paused, stands still or follows a scroll position.
- a87fd43: - A dialog or drawer that is added while another one is open no longer ignores `data-dialog="close"` and `data-drawer="close"` clicks until its first render.
- 0222de2: - After a right click, a middle click, a cancelled press or a release outside the window, the next click on the backdrop of a dialog or another modal closes it again. A quick second press no longer closes the dialog together with the popup above it.
  - Popups and tooltips inside a closed shadow root return the focus when they close, and one that is open below another no longer takes the focus out of it.
  - `lr-popover`, `lr-tooltip` and `lr-sheet`: an `autofocus` control in one that is open below another popup, such as the list of an `lr-select`, no longer takes the focus from the trigger of that popup, nor from an external modal.
  - A popup or dialog that closes while a tooltip is open above it, such as the tooltip of its close button, returns the focus at once.
  - The focus that a closing dialog or panel returns a moment later no longer leaves a modal that opened since, or comes back after you focused another control that was then removed.
- 63d2248: - `lr-locale-picker` and `lr-phone-input` no longer show the red text "Flag unavailable" beside a name when no flag resolver is registered or a flag cannot be loaded: the name stands alone. An `lr-locale-picker` with `trigger-display="flag"` shows the language name when there is no flag. A standalone `lr-flag` is unchanged.
- 3a810c6: Components including `lr-select`, `lr-combobox`, `lr-number-input` and `lr-tree` load less JavaScript initially by formatting plain numbers and lists without custom-option checks. The text stays the same in every locale.
- 7b138e1: - A button in a dialog, drawer, sheet, popover, lightbox or navigation menu that is pressed while the surface slides in now gets its click. The slide waits while the pointer is down, for two seconds at most. It stops exactly where the press found it, stays for a second quick press, and goes on at once when the pointer leaves the surface, goes into an embedded page or drags a link, and when the window loses the focus or is hidden.
  - `lr-toast-item` and `lr-action-bar` hold their slide for a press in the same way. Before, a click near the edge of a button could be lost while they slid in.
  - A press on plain text while a dialog, sheet or drawer closes leaves the focus where the press put it. Before, the focus still jumped to the control that had opened the surface. The same goes for a press in the page around the frame that the surface is in.
  - When a dialog, drawer or sheet closes inside a frame, focus stays on the page around the frame if it had already moved there before the close.
- 3912c20: The `raised` preset of `LYRA_ELEVATION_PRESETS` shows its shadows also on a page that loads `tokens-root.css` without `theme.css`. The shadows are black there unless `--lr-theme-shadow-color` is set.
- b56e605: - `lr-recurrence-input`: `valid` of a picked preset counts a `pattern` or another constraint set in the same task, and stays right when an `lr-input` listener picks another preset.
- 13cdcc6: - `lr-responsive-panel`, `lr-widget` in fullscreen and `lr-document-viewer`: a listener that opens the component again while it closes no longer loses the control that opened it. The focus returns there at the final close. `lr-document-viewer` also shows its dialog again. `lr-widget` also keeps the scroll position from before fullscreen.
  - `lr-av-player`, `lr-video` and `lr-audio-waveform` announce a failed source after `lr-render-error`, and only if the listener did not retry, set another source or remove the player.
- 71d8b9e: - `lr-virtual-list`, and the viewers and lists built on it, render for a new viewport height only when it changes which rows are shown.
  - `lr-flow-canvas` renders at most twice when it mounts, once for its content and once for the measured layout, and builds each node name once per render.
  - `lr-scroller` renders once when it mounts if its content fits.
  - Form controls build a validation message only for an invalid state, and once per update instead of twice.
  - Popups read the scroll containers they share with their anchor fewer times when they open.
  - Charts read their style once per draw instead of once per token.
  - `lr-json-viewer`, `lr-xml-viewer`, `lr-tile-map`, `lr-markdown-editor` and `lr-rich-text-editor` look up a text that repeats in every row or button once per render.
  - `lr-select` and `lr-combobox` with many options need about a quarter less memory and are ready sooner: an option draws its check icon only while it is selected.
- f7043d6: - `lr-progress-bar` and `lr-progress-ring` no longer throw when their label holds an SVG with an element named `slot`.
  - `lr-model-select` and `lr-voice-picker` with `allow-custom` never commit the typed id of a disabled entry, also when a `lr-change-request` listener disables it.
  - `toast()` keeps the placement and the action it was called with when you reuse the options object, and a `lr-toast-item` waits for a `lr-toast` that its own scoped registry defines later.
  - `data-dialog` and `data-drawer` buttons work inside a closed shadow root that holds the dialog or drawer.
  - `lr-dialog` and `lr-drawer` return focus to the first opener after a `lr-hide` listener reopened them. `prompt()` resolves with the value that `validate` accepted, also when a listener clears the field while the dialog closes.
  - `lr-action-bar` sends no `lr-clear` for a selection that a `lr-clear-request` or `lr-close` listener opened the bar for.
  - `lr-notification-list` ignores a read button that is still visible after `without-read-actions` was set.
  - `lr-empty` and `lr-app-rail-group` follow a heading `role` that is added or removed in place.
  - `lr-kbd`, `lr-empty`, `lr-badge` and other components that treat an empty default slot differently follow text that is written into an existing text node.
  - `lr-sheet`: a panel that you drag away leaves from where you release it, and the drag no longer sizes a sheet inside it.
  - A press on the first pixels of a button in a `lr-alert` that slides in counts.
  - Styles: a pressed close button of `lr-toast-item` and `lr-alert`, and an open `lr-navigation-menu-item`, keep the hover colour you set; an inline `lr-callout` follows `--lr-callout-gap`; the dot and the pulse ring of `lr-badge` and `lr-tag` follow colours set through `::part()`; and the dot of a `variant="text"` tag stays visible with `appearance="accent"`.
  - `lr-chip-group`: an `all-value` of spaces names no chip. `lr-qr-code` reports a value that is too long without loading the optional peer.
- f7043d6: - `setLyraStyle()` no longer throws when the accent changes from a map with a `{ light, dark }` pair to a map with as many other roles.
  - `lr-frame` utilities also size and crop the image inside a `<picture>`.
  - `defineLyraLook()` keeps further data fields of the definition, such as `name`, as its return type says.
  - `reservations.css` leaves undefined custom elements of other libraries alone when they have an `lr-` utility class.
  - `design-tokens.json` lists the emphasized easing with the CSS type `string`, like the other easings.
- f7043d6: - `lr-action-bar`: a text field keeps its own Tab stop, so the keyboard reaches every action next to it.
  - `lr-alert`: the promise of `toast()` settles when the alert moves to another toast region, and an open alert that waited in a full region counts down again.
  - `lr-callout` and `lr-dialog` follow a heading `role` that is added or removed in place. `lr-dialog` puts its body in the Tab order when text assigned directly to it grows.
  - `lr-context-menu`: `showAt()` before the first render opens the menu, and the menu closes when its anchor, moved into another shadow root, scrolls away.
  - `lr-chip`: a toggleable or removable chip with a `--lr-chip-height` below `--lr-icon-button-size` keeps the room of its target around the pill, so stacked targets no longer overlap.
- f7043d6: - A form with a field named like a member of its node, such as `contains`, `getRootNode`, `ownerDocument` or `nodeType`, no longer breaks focus handling, overlays, slot detection, names taken through `aria-labelledby`, reduced motion, 3D views, `setAnimation()` or `importNode()` of a scoped registry.
  - `lr-select` and `lr-combobox`: a `show()` that reverses a `hide()` right after the first opening of a new element settles.
  - `lr-chip` and `lr-tag`: the button name leaves out the remove and toggle buttons of a chip or tag that the label refers to, so two chips that name each other no longer build an ever longer name.
  - `lr-code-block`: a line whose highlight was cleared while the code was highlighted is no longer marked when the block returns to plain text.
  - `lr-drop-zone` and `lr-file-input` keep a file without a type that has the same name as a folder dropped with it.
  - `lr-flow-controls`, `lr-flow-minimap` and `lr-flow-run-status` find a canvas that a scoped registry defines later, and wait for it once.
  - `prepareLyraSeriesData()` with `maxTotalEntries` drops other samples of every series before the lowest or highest sample of one, in any order of the series.
  - `FormErrorSummaryController` keeps its errors when any listener cancels the reset, not only one that was added earlier, and ignores a control that belongs to another form through its `form` attribute.
- f7043d6: - `lr-checkbox`, `lr-radio`, `lr-switch` and `lr-callout` accept content with an SVG element named `slot`.
  - A name taken through `aria-labelledby` leaves out what a visible target hides, and the buttons of `lr-chip` and `lr-tag` follow changes of that target.
  - `lr-callout` and `lr-empty` announce the first reveal of content that a stylesheet hid when they were added.
  - `lr-model-select` and `lr-voice-picker` ask once to open or close when a listener repeats the request, and no longer select an option that a `lr-change-request` listener has just disabled or removed.
  - `lr-spreadsheet-viewer` finds a sheet whose quoted name in a cell range contains an apostrophe.
  - A form with a field named `id` can be assigned to the `form` property of a control, and `allDefined()` accepts a form with a field named `nodeType`.
  - Assigning a list again and again while an entry with a date stays in it, as in `lr-transcript-feed`, no longer keeps every earlier list in memory.
- f7043d6: Fixes in the popups and in the shared overlay code:

  - Dialogs, drawers and other modals stay usable when a component passes them on through two or more slots. Before, the modal became inert together with the page.
  - Popups report that they are open (`lr-after-show`, and the promise of `show()`) also when something in them has a paused CSS animation.
  - `data-dialog` and `data-drawer` buttons work inside a form whose fields are named like a DOM member, such as `hasAttribute`.
  - `lr-popover` and `lr-tooltip`: closing after `showAt()` and opening again in the same task opens at the trigger, not at the old point, and focus returns to the right element.
  - `lr-popover`: an opening closes again, instead of waiting without end, when its virtual element reports invalid geometry before the first placement. Popovers without a group no longer end up with two of them open when a `lr-hide` listener opens a third one.
  - `lr-tooltip`: `hide()` and `open = false` return focus to the `returnFocusTo` of a `showAt()` tooltip. Changing `trigger` drops a queued opening that the new value does not allow.
  - With `activateOverlay()`, Tab stays inside a modal when `onTab` closes the popup above it. An overlay that its own `beforeInitialFocus` or `preferredInitialFocus` closes no longer takes focus. `lockScroll` keeps its first value when you reuse the options object.
- f7043d6: - A look or override that gives a spacing, a control height or `--lr-theme-icon-button-size` for only one mode is also painted in the other mode before `theme.css` has loaded.
  - Popups inside a closed shadow root stay open when content slotted into that root is pressed.
  - `lr-key-value-input`: after a list that was too large to keep whole, the first edit by the user accepts the entries that are shown, so the form can be submitted. The note about the omitted entries stays.
- f7043d6: - `lr-sheet`: the content of a closing sheet can no longer be reached or activated.
  - `lr-toast`: `create()` rejects when the `icon` factory removes the region, and a toast that returned focus removes from the page no longer reports `lr-after-hide`.
  - `lr-transcript-feed` stays at the latest caption when `maxRenderedEntries` or `withTimestamps` changes while it follows.
  - `lr-path-strip` shows its limit notice when no retained entry is valid.
  - `lr-stream-status`: `--lr-stream-status-dot-opacity` also applies to the pulsing dot.
  - `lr-graph`: a selected edge without a width stays hidden in SVG, the hit area around nodes and edges reports hover and shows the hover and press colors, and the expansion badge no longer blocks clicks on its node.
- f7043d6: - Tokens set with `::part()` also count for the unknown-value border of `lr-select` and `lr-combobox`, the clear button of `lr-search-query-input`, the search row of `lr-transfer-list` and `lr-tree-select`, the preset colors of `lr-time-range` and `lr-date-picker`, the corners of a floating `lr-drawer`, and the button size of `lr-sequence-playback`, whose icon now scales with it.
  - `lr-dropdown`: with `sync="width"` or `sync="both"` the popup is as wide as a trigger of more than `20rem`.
  - `lr-drawer`: a drawer inside another drawer slides in from its own edge.
  - `lr-branch-picker`, `lr-thread-list`, `lr-lite-chart` and `lr-reorder-list` announce their changes in a scoped registry without `lr-live-region`.
  - `selectLyraLook()`: the `lr-style-change` event lists `look` when the call loads a stylesheet that failed before.
  - Clearing an accent or overrides also works when the page called `startLyraStyle()` or `setLyraStyle()` before `theme.css` had loaded.
  - A look or override with a `{ light, dark }` pair for a spacing, a control height or `--lr-theme-icon-button-size` uses the right value after a mode change, in style scopes and in `lyraLookCss()`. With only one of the two, both modes use it.
  - `resolveLyraChartPalette()` returns the system colors in forced-colors mode and respects a local `--lr-color-chart-*` value.
- 83d8f0e: - `lr-search-query-input`: text past `max-tokens` leaves the field on Enter, on search and when the field is left, so it shows what the form submits. A filter past the limit no longer takes the place of an earlier term.
  - `lr-search-query-input`: `tokens` and the form entry follow new `max-tokens` or `facets` at once. Enter in the same task no longer drops terms.
- d957d12: - `lr-video` plays when a form in one of its slots has a control named `getAttribute`. The lightbox item, the map and pan-zoom also accept such forms.
  - Enter in a text field uses an `<input type="image">` as the form's submit button when it comes first, also when it is outside the form, and submits nothing when that button is disabled.
  - `lr-xml-viewer`: a search made between two replacements of the XML no longer stays for the last document. A link to an attribute after the first 256 shows that attribute. Several highlights on one element each have their button. Copying a row named `document` no longer marks the button for the whole document as copied.
  - Search in logs, lists and pickers finds part of a Greek word that ends in a capital sigma.
  - Viewers report a file that is too large at once, also when the application still holds a copy of the response.
  - `lr-audio-waveform` shows fractions of a second for a `trim-step` such as 1.5.
  - `lr-embedding-explorer` moves to a point above, below or beside the view in cases where it stayed.
  - The start and end content of `lr-time-input`, `lr-date-input`, `lr-input` and `lr-toggle` shrinks or keeps its size correctly after an icon there is replaced by text in place.
  - `normalizeLyraSpans()` reads the records again on every call, also from a frozen array.
- c9b52ac: - `lr-popover`, `lr-color-picker` and `lr-period-picker`: one that opens right after a non-modal `lr-sheet`, before the sheet takes the focus, now gets its own initial focus.
  - The focus that a closing dialog or panel returns a moment later no longer comes back in an application inside a shadow root after another control there had the focus.
- f7043d6: `lr-select`: when an existing option's `value` changes to or from an empty string that is selected, the submitted form data and the `required` check follow at once. They kept the old state.

  `lr-select`: closing a list with `virtualize`, or opening it without a selection, no longer checks every option, so large lists open and close with less work.
- db0d9a4: `llms/shared.md` now links each section to its full text in `llms/shared/`. Existing anchors still work. Component references link to the topic list in `llms/index.md`. These changes save about 500 KB per installation.
- f3b1b13: - A dropped folder no longer takes a loose file of the same name with it when the browser reports more files than items. The browser has to return the file of an item for this; without it, a file of that name can still count as the folder.
  - `FormErrorSummaryController` keeps its errors when a reset is canceled after another reset listener disconnected the controller. After a reset that is not canceled, `onChange` follows once the event is over.
- 50cf1a5: Large pages need less work than in 38.4.0. In our benchmark, updates of a tree with 5,000 rows take 83 % less time, of a file tree 72 %, of a map with 20,000 points and 500 markers 45 %, of a transcript 30 %, of a table with 5,000 rows 29 % and of a data grid with 10,000 rows 28 %. Scatter charts take 37 % less time, menus 36 %, tooltips 33 %, drawers 30 % and callouts 27 %. Some first displays take longer, in most cases by less than 30 ms, because code now loads when it is first needed and streamed Markdown is formatted from the start. `<lr-code-block>` is ready only when its colors are shown, which took about 150 ms more in this benchmark.
- 346b723: - `lr-task-list`: a long list fills a tall viewport before the first scroll, and again when the viewport grows.
  - `lr-gantt`: a dragged bar lands where the pointer is released, also when the last movement arrives only with the release.
  - `lr-video`: `play()` and `togglePlay()` before the first render wait for the style sheets that the render waits for, so the player no longer stays without its styles.
  - `lr-heatmap`: a server-rendered heatmap that gets a `matrixSource` before it is taken over drops the role and label of the plain data.
- 7ec072d: - `lr-tree`: when a listener assigns new data during `collapseAll()`, the call follows the new rows and order, sends no events for rows that left, became leaves, became disabled, or closed, yields to a re-entrant `expandAll()`, and leaves data assigned in `lr-after-expand` or `lr-after-collapse` alone in both nested and windowed trees.
  - `lr-tree`: `expandAll()` and `collapseAll()` avoid extra render passes when an `lr-node-toggle` listener only writes the reported disclosure state back into `data`.
  - `lr-tree`: `lr-bulk-toggle` after `expandAll()` also names a lazy branch whose children a listener assigned at once.
- f7043d6: - `lr-otp-input` no longer fires `lr-complete`, or submits, for a code that your `input` or `lr-input` listener writes. Only the user's own edit completes the field.
  - `lr-markdown-editor`: a value that a `beforeinput` or `focus` listener writes during a formatting action stays as written, and a focus listener that moves focus away no longer gets the formatting in the other field.
  - `lr-markdown-editor`: `lr-selection-change` also fires when other text takes the selected range, and an editor in a scoped registry without `lr-markdown` shows the plain text with its notice until you define it.
  - `lr-tree`: `inert`, `hidden` and `aria-hidden` set on a branch that has scrolled out of a long tree now apply to its rows, and all folders follow an `expand-icon` or `collapse-icon` that changes in place.
  - `lr-word-cloud` activates a word only when the pointer was pressed on it, not one that replaced it before the release. It also says so when a sparse list was not read to its end.
  - `lr-waterfall-chart` shows its limit notice also when none of the steps it read can be drawn.
- a09523f: - `lr-phone-input`: a national number typed without its leading zero keeps the order of its digits. The caret stays behind the digit that was typed when the formatter adds a zero.
  - `lr-rich-text-editor`: lines written as `<div>`, `<section>` or another block without a counterpart in the editor stay separate paragraphs in a value, a paste and an insertion. Before, they ran together. The attributes of these blocks are still dropped. With `table` off, each cell of a table becomes a paragraph.
  - `lr-rich-text-editor`: typing `[ ] ` in front of an existing line keeps its links, formatting, line breaks and pictures, and `insertContent()` with several lines of plain text makes a paragraph of each line that is not empty, as a paste does.
  - `lr-search-query-input`: new `facets` or a new `max-tokens` during typing leave the unfinished text alone. Before, they turned a half-typed filter into a chip and removed a space at the end.
  - `lr-color-picker`: with `opacity` off, an enabled swatch is shown as selected before a disabled one that differs from it only in opacity.
  - `lr-checkbox-group`: an option that is added and checked in the same task is part of `value` and the form at once, and checking an option that has just arrived wins over a `value` that still waits for its options.
  - `lr-key-value-input`: a quoted value over several lines in pasted or assigned `.env` text is read in full.
  - In `lr-markdown` and `lr-markdown-core`, the copy button of a streaming code block preserves tabs and spaces even while the block is still arriving.
  - `lr-prompt-input`: a pick inserts nothing when the suggestions were replaced and the new ones are not shown yet.
  - `lr-diff-view`: a long comparison is no longer empty after a reconnect when the code of its list failed to load while it was away.
  - Search and anchor jumps to a text that starts in a scrolling box and ends after it scroll that box too.
  - `lr-markdown-editor` and `lr-mention-popover`: the reported place of the caret is right in an enlarged or reduced panel.
- 9b0818c: - When a component cannot copy input entries, it warns the developer once per property and reports how many entries it left out. This can happen when entries contain unsupported class instances or typed arrays. Users see a limit notice only when the component actually reached a limit.
- 1834ede: - `lr-scheduler`, `lr-chord`, `lr-sankey`, `lr-treemap` and `lr-choropleth` render when their data or `withDataTable` is still `undefined` at the first render. Before, they stayed blank.
  - A linked `lr-stat` inside a linked `lr-card` keeps Shift, Ctrl, Command and middle clicks on its content away from the card's link. A click on a disabled `lr-card` inside a linked `lr-stat` no longer follows the stat's link.
  - `lr-masonry`, `lr-time-range`, `lr-rating` and `lr-code-editor` follow a CSS `direction` that differs from the `dir` attribute.
- 346b723: Properties that code sets before a component is defined are kept in more cases. They win over an empty `name` or `custom-error` attribute and over an attribute value that the component normalizes. Value views such as `valueAsDate`, `valueAsNumber`, `selectedRows` and `selectedOptions` are applied too, and no longer stop working afterwards. `lr-input` loads its keypad and mask when they were set early. `lr-radio-group` keeps its `value` over a `checked` radio that is parsed later. After hydration, `lr-audio-visualizer`, `lr-graph` and `lr-typing-indicator` update the role and name that the server generated and leave authored ones alone.
- f7043d6: - `lr-highlight-layer`: Enter, Space and a click activate the highlight that was pressed, or none when it has just been removed. One unreadable record no longer discards the whole list.
  - `lr-document-preview`, `lr-document-compare`, `lr-page-rail` and `lr-terminal` keep the newer list when reading a computed highlight `id` assigns one.
  - `lr-diagram-viewer` follows edits inside its slotted script or text, and no longer draws again when they change while `code` is set.
  - `lr-dataset-viewer` shows the full Parquet date for years outside 0 to 9999.
  - `lr-csv-viewer` and `lr-archive-viewer` show the new words when you replace the messages of the current locale.
  - `lr-source-picker` keeps a tab stop in its tree when another locale filters out the active row.
  - `lr-source-list` keeps a role that you give an item just before you remove the list.
  - `lr-archive-viewer` and `lr-document-compare` let go of the previous archive list and of your source objects.
- e2ba14c: - `lr-pdf-viewer`: a jump to a quote that occurs on several pages waits for the text of a page that is still loading, instead of going to a page further away. If that text never arrives, the jump still reaches a match on another page. Setting `anchor` to `null` stops a jump that is waiting.
  - `lr-pptx-viewer`: clearing a search, or replacing it by one without a match, while it is still opening its slide keeps the slide shown before. `lr-page-change` and `lr-slide-change` name the slide that is shown when an `lr-page-viewer-state-change` listener chooses another one.
  - `lr-pptx-viewer`: when two thumbnail renders into the same container fail, the container gets its earlier content back without the preview of the first one.
  - `lr-spreadsheet-viewer`: a time in a workbook with the 1904 date system shows as a time, without "Jan 1, 1904".
  - `lr-spreadsheet-viewer`: a `dataSource` with several sheets keeps its tabs when the chosen sheet has no columns. Another tab starts at its first column, as does a source that gains or loses its tabs.
  - `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`: a table that is scrolled sideways no longer goes blank when its content is replaced or an ignored `src` changes, and an ignored `src` no longer clears the search.
  - `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`: a `dataSource` read that rejects without a reason shows the error instead of loading for ever.
- 05b7cae: `lr-pdf-viewer`: text can be selected and search results show again with PDF.js 6. The text layer had no size, so everything in it was cut off. The text also lies on the right place of rotated pages and of pages with a larger unit, and stays within a rotated page before its text is there.

  `lr-csv-viewer` and `lr-spreadsheet-viewer`: the rows stay visible when a wide table scrolls sideways, and a CSV table without a header row can now scroll sideways. The table scrolls in both directions in one place, so both scrollbars stay at its edges, and a jump to a cell in these viewers and in `lr-dataset-viewer` no longer stops with the row under the header, also after the header row is switched on or changes its height. With `max-height` and several sheets the sheet scrolls below its tabs instead of inside a second scroll area that hid the last rows. The table is a tab stop only while it can be scrolled.

  `lr-virtual-list`: jumps in a surrounding scroll element leave its `scroll-padding-block-start` free.
- 27a74fb: - `lr-docx-viewer`, `lr-email-viewer` and `lr-document-preview`: wide content scrolls inside the viewer in a narrow flex row or grid column, instead of widening it.
  - `lr-pdf-viewer`: the list of a drop-down form field uses the surface and text colours of its area, also in a dark area of a light page.
  - `npx --package @aceshooting/lyra-ui lyra-ui check-usage --check-imports` reports missing imports in a file that imports `start` from the autoloader and never calls it, also when the word `start` occurs elsewhere, such as in `slot="start"`.
  - Development builds name `source-page-number` when an element still has the removed `source-page` attribute.
  - `lr-ebook-viewer`: when location changes, chapter buttons, anchor jumps, searches and links inside the book overlap, the one started last decides the place, however long each takes. A late failure of an older one no longer shows an error, and a search that is still running when another book replaces its own resolves with 0.
  - `lr-archive-viewer`, `lr-calendar-viewer`, `lr-contact-viewer`, `lr-csv-viewer`, `lr-dataset-viewer`, `lr-email-viewer`, `lr-geojson-viewer`, `lr-html-viewer`, `lr-include`, `lr-pptx-viewer` and `lr-spreadsheet-viewer`: when anchor jumps, searches and search steps overlap, the one started last decides the place. A search without a match leaves an earlier jump alone, and a search that is replaced or cleared no longer scrolls.
  - `lr-csv-viewer`, `lr-dataset-viewer` and `lr-spreadsheet-viewer`: a search or search step in the same task as new content runs again on that content; before, the new content cleared it.
  - All viewers with an `anchor` property: `scrollToAnchor()` right after an assignment to `anchor` is no longer undone by that assignment, and an `anchor` set to `null` stops a jump that is about to run. A jump that a search, a page change or another move ends reports `lr-anchor-result` with `found: false`.
- df51b43: - `lr-pdf-viewer`: Delete annotation and the Delete key remove only the annotation that was shown and pressed. When the document or the active annotation was replaced at the same moment, they could remove another annotation, also one of the next document. A held Delete, Enter or Space key acts once.
  - `lr-pdf-viewer`: `search()`, `searchNext()` and `searchPrevious()` scroll to the active match when it is outside the visible part of its page.
  - `lr-image-viewer`: in a TIFF of several pages, a region with a `page` opens that page, a highlight with a `page` shows only there, and `lr-annotation-create` names the page of a new region.
  - `lr-openapi-viewer`: Try it sends a chosen option in full when it is longer than `max-body-length`; it was cut and could become another option. An option that is only a tab or spaces is sent too.
  - `lr-audio-waveform`: a position set together with new `data` is kept when `src` is cleared afterwards, and `play()` or `toggle()` right after a new `src` starts the new clip.
  - `lr-av-player`: replacing the clip together with its cues no longer reports a cue for the position of the old clip. A replaced clip ends its active cue with `lr-cue-change` (`cueId: null`, `index: -1`).
  - `lr-av-player` and `lr-sequence-playback`: a playback speed that is not in `rates` preserves the order of the other speeds.
  - `lr-attachment-trigger`: a click on a button whose action was replaced at the same moment no longer starts the other action.
  - `lr-map`: when a camera move hides a vertex of a drawing, the arrow keys keep moving the focused vertex and not the next one. The focused vertex also keeps its focus when the camera moves right after it was selected.
  - `lr-split-panel`: a position that the application sets while it refuses a drag step is no longer stored or reported with `lr-resize-change`.
  - `lr-tab-group`: a tab follows text that its label refers to through another `aria-labelledby`.
- 441b9a7: `lr-virtual-list`: with `scrollElement`, a jump to a row of a hidden list no longer moves the visible outer scroller. The list goes to the row once it is shown, unless the reader or the application scrolls first.
- 2011cc6: `lr-trace-tree`, `lr-span-waterfall`, `lr-task-list` and `lr-kanban`: long lists no longer show an empty area while scrolling when their rows have different heights, or when the rows change height because the list becomes wider or narrower. `lr-trace-tree` and `lr-task-list` also show the right rows at once in a place that was scrolled before.
- 2011cc6: `lr-timeline`: a horizontal timeline with `scale="time"` shows its latest item without scrolling, and with `collision="cluster"` it is as high as its items.

  `lr-diff-view`: in right-to-left pages, long lines start at the left edge like short ones.

  `lr-heatmap`: in right-to-left pages, cell buttons and tooltips are on the painted cells, and a matrix from `matrixSource` has the right size inside a scaled element.

  `lr-scheduler`: a narrow week shows all seven days on touch screens.
- 0bc646b: Form controls publish their validity states once per change instead of twice, so forms with many fields appear sooner.
- 33b85d0: When you set properties before registration, `lr-swatch-picker` renders gemstones supplied through `items`, `lr-heatmap` loads its `matrixSource` and `lr-sequence-strip` loads its `source`.
- 346b723: - `lr-docx-viewer`: the size limits now also apply to the converted document. A note, link address, style name or picture counts at every place that uses it, and a document over the limit shows the message that it is too large to preview. A Mammoth style map embedded in a file is no longer applied.
  - `lr-pdf-viewer`: images of more than 160,000,000 pixels are left out of their page. An A0 scan at 300 dpi is still shown. A picture is kept at up to 67,108,864 pixels, four times the largest page; a larger one is scaled down.
- a33dedb: - The PDF comment editor keeps your draft if a note changes or disappears. It also keeps the draft when you choose Edit again. Ending annotation mode prevents a pending deletion.
  - TIFF navigation respects the latest jump. Spreadsheet previews keep the last row of a table that starts below row one and fits the row limit. OpenAPI forms respect Boolean choices and send selected arrays as repeated fields.
  - The waveform can play a newly selected recording immediately. Pending seeks stay with their recording, and a video or audio player can restore the next clip's position when the previous cue ends.
  - Keyboard focus stays with the intended map vertex or returns to the canvas. A held press cannot start a different attachment action. Text jumps reveal right-to-left quotes and content in scrollable panes, and caret menus follow mixed-direction text and tall inputs.
- 454c7ce: Highlight notices in DOCX, ebook, notebook, PDF, SVG and XML viewers count usable matches. They also report when a search or drawing limit prevents more matches, without guessing how many remain.
- d5d6507: `scrollToAnchor()` and `search()` right after you set a new document no longer act on the former one. `lr-email-viewer` and `lr-calendar-viewer` (also with new `events`) now wait for the new content. `lr-document-compare` no longer drops a jump that follows a change of its view, versions or `anchor`, and that jump wins over the older `anchor`. A jump that was still looking for its place when `src` or `events` changed now ends in `lr-calendar-viewer`, `lr-contact-viewer`, `lr-html-viewer` and `lr-svg-viewer` instead of moving the new document, and in `lr-geojson-viewer` also after invalid `data`.
- 5f96e1f: `lr-email-viewer`, `lr-notebook-viewer` and `lr-xml-viewer` no longer report `lr-render-error` for a file that failed after its `src` was replaced. Search methods of `lr-email-viewer` and `lr-docx-viewer` called before the first render answer without a match instead of throwing.
- f7043d6: - OpenAPI search finds schemas in default responses and in fields named like example keywords. Calling `focusSearch()` before connection is safe. Try it ignores replaced forms, rejects blank required JSON fields and stops event streams at the exact byte limit.
  - In the PDF viewer, highlights stop when the document changes and deleting an annotation respects a new selection made by a change listener. Turning fields or links back on retries a failed read.
  - Hydration diagnostics handle detached elements before their first render and recognize globally registered elements inside scoped roots.
- c6764f0: When an indexed source changes, `lr-virtual-list` skips an extra pass over the visible row keys unless it has already requested more rows.
- 823771b: `offsetForIndex()` and `indexAtOffset()` of `lr-virtual-list` answer for the data you have just assigned, also before it renders. A jump that waits for new data gives way to a scroll made right before it starts, and `lr-heatmap` ignores `toggleRowSelection()` and `toggleColumnSelection()` when `multiple` is off at the call.
- 7bbf153: `lr-virtual-list` keeps its place more reliably when its rows change:

  - A scroll to `activeItemId` reaches its row when an indexed `source` gets rows in front of it meanwhile, also while its rows are still loading.
  - A smooth jump goes on to its row when `items` or `source` is replaced and the row has only moved. It stops when the row is gone, and the scrollbar then has the length of the new rows at once.
  - A smooth jump also ends at its row when `rowHeight`, `groups`, `keyFunction`, the columns of a grid or the height of the view change on the way.
  - A scroll with `behavior: 'instant'` that replaces a smooth one ends exactly at its row in Chromium, not up to a few dozen pixels beside it.
- 823771b: `lr-virtual-list` shows rows all the way during a smooth jump over rows of `row-height="auto"`. The list looked empty
  for a moment when the rows were shorter than the estimate, and then moved to the right row.
- 8a4a430: When a smooth scroll reaches the end of an ungrouped, auto-height `lr-virtual-list` in one large step, the last row now lines up with the bottom of the view as soon as it appears. It could jump on the next frame as the list measured its height.
- Updated dependencies [da27ed7]
- Updated dependencies [31dbe96]
- Updated dependencies [454c7ce]
- Updated dependencies [705432a]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [a1b1d2b]
- Updated dependencies [8d60961]
- Updated dependencies [b90aea5]
- Updated dependencies [2011cc6]
- Updated dependencies [f3b1b13]
- Updated dependencies [7951e38]
- Updated dependencies [3c7c593]
- Updated dependencies [bd68798]
  - @aceshooting/lyra-translations@39.0.0
  - @aceshooting/lyra-3d@3.0.0

Older major versions: [release history archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog).
