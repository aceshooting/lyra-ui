# @aceshooting/lyra-docs

## 0.12.1

### Patch Changes

- 3c52d42: In `lr-docx-editor`, pressing Ctrl+Z or Command+Z while a rich paste is still loading now undoes the paste and keeps the text you typed before it. Redo restores the paste.
- 3c52d42: In `lr-xlsx-editor`, cutting or pasting while keyboard focus is on a row number or column heading no longer changes the previous cell. Selecting a whole row still lets you edit that row.

## 0.12.0

### Minor Changes

- d5d6507: TypeScript now recognizes imports of the published CSS files without extra declarations from a bundler. The stylesheet paths and contents stay the same.
- b90aea5: - `<lr-docx-editor>` takes `readonly`, as an attribute and a property, like `<lr-xlsx-editor>` and every other field. Before: `read-only`/`readOnly`. After: `readonly`. The old names still work and warn in development, but setting the `readOnly` property now sets the `readonly` attribute, not `read-only`: change a selector such as `lr-docx-editor[read-only]` to `lr-docx-editor[readonly]`.
- 5f96e1f: Upgrade `@aceshooting/lyra-ui` alongside this package: the peer dependency is now `^39.0.0`.
- 0fc996a: - The DOCX editor is built from `@docx-editor.dev/core` 2.46.0 instead of 2.45.1.
- 1bf2fa5: `<lr-docx-editor>` cleans web content that is pasted or dropped into a document: SVG and remote images, unsafe links and embedded document parts that the editor would refuse to open are left out. Dropped content lands where it is dropped, and the selected text stays.

  - **Breaking:** links other than HTTP(S) without credentials, `mailto:` and places in the same document are no longer active in an opened document. This includes `tel:`, `ftp:` and relative links, and no option turns them on again. Migration: give a link that readers must open an absolute `https://` address.
  - A document is refused when an editor control cannot be loaded, instead of opening with missing controls.
  - A double click on Delete image or on a table button, or a second Enter in an image dialog, no longer shows an error for an edit that worked.
  - `<lr-docx-editor>`: when the command palette, the find bar or a document panel cannot be loaded, it is announced, and the next request loads it again.
  - `<lr-docx-editor>` and `createDocxSession()`: when the code for a batch of edits cannot be loaded, `applyEdits()` returns `unsupported` and the document stays open; before, it was lost.
  - `<lr-docx-editor>`: `save()` and `exportBytes()` right after a paste wait for the pasted content. Several pastes and drops are inserted in their order, each at its place, also when typing or a batch of edits follows at once. If content is lost because it cannot be prepared or the document keeps changing, the next save returns `save-failed` once. Content that the document refuses at its place, for example in a locked place, is left out, and saving goes on. Pasted content never replaces text that was typed or selected after the paste.
  - `<lr-docx-editor>`: a command that is called while pasted content goes in returns `busy`, so it cannot change another place than the selected one.
  - `<lr-docx-editor>`: a request that is aborted in or after `lr-before-open`, or that names a file that is refused, no longer closes a document with unsaved changes, also while a picture is inserted or replaced. An edit made after `lr-before-open` refuses the request with `stale-revision`.
  - `<lr-docx-editor>`: `lr-ready` and `lr-error` are no longer left out when an `lr-change` listener edits or exports the new document at once.
  - `<lr-docx-editor>`: a file that an `lr-before-open` listener opens is no longer replaced by the file that was asked for first.
  - `previewEdits()` refuses to move blocks while changes are tracked, as `applyEdits()` does.
  - A photo whose metadata stands between or after its scans can be inserted; the metadata is removed.
  - Embedded SVG pictures in DOCX files are checked across inline styles, stylesheets and all SVG parts under `word/`, and a document with a picture that breaks the rules, or with a `.svgz` picture, is refused as a whole. This can happen when an SVG picture combines masks, clips, filters, markers or patterns with CSS variables, nested rules or ambiguous URLs; valid part names that differ only in spaces or contain `[1]`, `#1` or `=` are accepted.
  - The notice of the package lists the four engine files that the build changes.
  - `<lr-docx-editor>`: a chart with more than 16 series or 500 points is no longer painted without the rest of its data. Up to 64 series and 2,000 points are painted; a larger chart, or one that combines several chart kinds, keeps the placeholder.
  - `<lr-docx-editor>`: a percentage-stacked chart keeps the placeholder. Before, it was painted with its raw values, so the proportions were wrong.
  - `<lr-docx-editor>`: turning tracked changes on or off, or deciding on a change, no longer clears a comment that is not sent yet.
  - `<lr-docx-editor>`: pasted web content that is nested deeper than the editor reads goes in as plain text. Before, the text below that depth was missing.
  - `previewEdits()` shows the text of every block of a move, also after blocks with very many formatting changes, and shows a move to the end in the order that `applyEdits()` leaves.
  - `readFragment()` no longer reports a table as truncated when its whole text fits, and reading a table no longer expires the paragraph ids that were read before.
  - `createDocxSession()`: `open()` returns `aborted` and leaves the session idle when the request is aborted while its source is read.
  - `<lr-docx-editor>`: a table divider ends where the pointer is released, and after a click without a move it can be dragged at once.
  - `<lr-docx-editor>`: in columns of different widths, text after a page break takes the width of the first column. Before, it could run into the next column.
- 05b7cae: - `lyra-ui-migrate --origin=lyra-v38` renames more by itself: the removed names of `lr-live-chat`, `read-only` of `lr-docx-editor`, and deprecated type names in imports (the local name stays). It renames an event listener only if just the name of the event changed and no other component sends that event. It changes an attribute, a property or a listener only where the code proves which element it is, and reports the others with file and line.
  - `lyra-ui-migrate --origin=lyra-v38` reports every import from `@aceshooting/lyra-3d/graph-gl2` that no longer exists.
  - `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input`: writing `value` in an `lr-change-request` listener cancels the change, as on `lr-input`. The clear button of `lr-recurrence-input` asks before `input` and `lr-input`. The migration tool now reports both.
  - `lr-json-schema-viewer` reads the note about keywords that are not shown from `schemaViewerOmittedKeywords`, no longer from `schemaViewerIssueInfo`. The migration tool now reports an override of the old key.
  - `<lr-docx-editor>`: removing the attribute `file-actions` brings back New, Open and Save. An empty value still hides them.
- 71d8b9e: `<lr-xlsx-editor>` shows numbers and dates at the end of the cell. Cut and paste count cells they cannot change and report why. Cells read from a session have a field `numeric`, which is true while a number or a date is shown, also as the result of a formula.
- 76a72d9: Saving in `<lr-xlsx-editor>` leaves the active cell or formula field open and saves the last applied contents. Edits made during a save are kept. Setting `activeSheet` applies open text first. After an edit during a save, `acknowledgeSaved()` returns `stale-save` and the workbook still counts as changed. A copied formula follows the cell where it is pasted. For example, `=A1+B1` becomes `=A2+B2` one row below. References with `$` keep their fixed parts and a cut formula keeps its text. Text such as `2.1.12` becomes a date only in locales that write dates with dots, so version numbers stay text in English.
- bd68798: New experimental `<lr-xlsx-editor>`, a spreadsheet editor for `.xlsx`, `.xlsm`, `.xltx` and `.xltm` files. Import `@aceshooting/lyra-docs/xlsx/editor`; it needs no stylesheet. It edits cells in a grid and in a formula bar, with several sheets, undo and redo, copy and paste, and keyboard use. Only edited cells change; existing styles, charts, comments, macros and custom data are kept. A save can also add a date format, and it updates what the file stores about formulas and their calculation. Formulas are kept and can be written, but not calculated: a spreadsheet program calculates them when it opens the saved file. Macros are kept and never run. `@aceshooting/lyra-docs/xlsx` has the same editing without a user interface: `createXlsxSession()`, `inspectXlsxPackage()` and `fetchXlsxBytes()`.

### Patch Changes

- dca4e9b: - The section navigation example keeps headings visible when links wrap. The tour guide explains which element carries the dialog role and accessible name for each step.
  - The DOCX editor reference now lists the return types of the command menu and editing methods separately.
- 454c7ce: - `lr-docx-editor` no longer replaces unsaved text without `lr-before-open` or the discard question while the page of a single-page document is still blank on screen. A document that is really empty is still replaced without a question.
  - `lr-docx-editor` sends `lr-change` for every state, also when a part of the editor fails while it follows the document. The failure is reported to the page's error handler.
- 454c7ce: Opening and editing DOCX documents with many charts is faster: charts that did not change are not read again.
- 705432a: In happy-dom, `FormErrorSummaryController` can connect to a form and read its labels. The DOCX editor keeps its mount when siblings change. You can import `@aceshooting/lyra-docs/docx` and `@aceshooting/lyra-3d/graph-layout` when `AbortSignal` inherits its `aborted` getter.
- 346b723: Respect canceled clicks, key presses and pastes in form controls, navigation and document editing. Keep the current selection, popup or form value when a listener refuses a change.

  Report restored date and time values as input, and commit task list edits on blur even when the editor started without focus.
- 1627a82: - A delayed DOCX paste respects edits and selection changes made while it waits for the editor.
  - Tool approval callbacks and event listeners receive separate copies of the arguments so their edits cannot change what runs.
- 05b7cae: The link rules now always judge the address that the browser opens, and count SVG references the way it resolves them. This applies to `lr-markdown`, the document, notebook, OpenAPI and ebook viewers, icons, and links pasted into the DOCX editor.

  `lr-ebook-viewer`: SVG animations keep running for positions, sizes, transforms, plain colours, outlines, text size, blur, stroke widths, opacity, visibility and stop colours; animations of other attributes are left out. References in SVG drawings must be written plainly, as `url(#id)`; `var()` still works in `fill`, `stroke` and functions such as `blur(var(--size))`. The same now holds for `mask`, `clip-path`, `filter` and `backdrop-filter` in the `style` attribute of any other element; masks made of pictures and gradients stay.
- f95d954: A refused request changes nothing any more, and more changes by the user send their event:

  - `lr-lightbox` returns to the item before when `lr-show` is refused after a click on a slotted item. An accepted click that opens the viewer at another item sends `lr-index-change` and `lr-item-change`.
  - `lr-data-grid` keeps a column width that the application set while it refused the end of a resize drag.
  - `lr-export-button` keeps the focus in the menu when `lr-hide` is refused after a choice, and a refused opening no longer decides which entry the next opening focuses.
  - `lr-gantt` sends `lr-task-toggle` for each row that `*` expands.
  - `lr-xlsx-editor`: after a refused cut the cells paste as copied ones, so their formulas follow, and a refused paste no longer enlarges the grid. Showing another sheet always sends `lr-selection-change`.
  - `lr-live-chat` sends `lr-live-dashboard` also for a dashboard from `toolResultView`, a scripted step or an opened conversation.
- f95d954: In scaled containers, chat transcripts keep the reading position and align unread markers and scroll targets with messages. Tables hide columns according to the space available. Table and grid column edges and grid drag previews follow the pointer. The spreadsheet editor scrolls the active cell into view.
- 0bc646b: The document editor says when pasted or dropped content was left out, such as a picture that it does not support, and its style and font lists say when the document has more entries than they show.
- 0fc996a: - The footnote and endnote shortcuts of the DOCX editor (Ctrl/Cmd+Alt+F and Ctrl/Cmd+Alt+D) keep selected text and add the note after it. They replaced the selected text before.
- 0fc996a: - Escape pressed while the command palette of the DOCX editor still loads cancels it. The palette opened afterwards before, on top of what the reader did next.
- Updated dependencies [75896e6]
- Updated dependencies [66bca30]
- Updated dependencies [9c637b4]
- Updated dependencies [8a4a430]
- Updated dependencies [346b723]
- Updated dependencies [71d8b9e]
- Updated dependencies [346b723]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [f7043d6]
- Updated dependencies [6dce7f5]
- Updated dependencies [8ab519a]
- Updated dependencies [f8237af]
- Updated dependencies [823771b]
- Updated dependencies [823771b]
- Updated dependencies [997fafc]
- Updated dependencies [64c759b]
- Updated dependencies [c6764f0]
- Updated dependencies [d5d6507]
- Updated dependencies [8a4a430]
- Updated dependencies [1a0239b]
- Updated dependencies [7bbf153]
- Updated dependencies [8a4a430]
- Updated dependencies [c6f424c]
- Updated dependencies [ef313f2]
- Updated dependencies [5b4b574]
- Updated dependencies [454c7ce]
- Updated dependencies [50cf1a5]
- Updated dependencies [8a4a430]
- Updated dependencies [24049cd]
- Updated dependencies [de95203]
- Updated dependencies [7951e38]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [4d64575]
- Updated dependencies [f7043d6]
- Updated dependencies [dca4e9b]
- Updated dependencies [266c35e]
- Updated dependencies [ae10c7d]
- Updated dependencies [64c759b]
- Updated dependencies [4532d38]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [c6764f0]
- Updated dependencies [999bc6a]
- Updated dependencies [75896e6]
- Updated dependencies [c6764f0]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [f7043d6]
- Updated dependencies [7561cc7]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [2011cc6]
- Updated dependencies [f95d954]
- Updated dependencies [0fc996a]
- Updated dependencies [50cf1a5]
- Updated dependencies [f95d954]
- Updated dependencies [d5d6507]
- Updated dependencies [f95d954]
- Updated dependencies [f95d954]
- Updated dependencies [454c7ce]
- Updated dependencies [d008332]
- Updated dependencies [5f96e1f]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [454c7ce]
- Updated dependencies [1a0239b]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [9a2ace6]
- Updated dependencies [d5d6507]
- Updated dependencies [2d51e82]
- Updated dependencies [1ba893e]
- Updated dependencies [346b723]
- Updated dependencies [c0f5bfc]
- Updated dependencies [f7043d6]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [15bc3d0]
- Updated dependencies [9b0818c]
- Updated dependencies [9b0818c]
- Updated dependencies [f3a5a63]
- Updated dependencies [c3ffca4]
- Updated dependencies [315a8ce]
- Updated dependencies [dc2bb22]
- Updated dependencies [346b723]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [9f3dd05]
- Updated dependencies [e02d188]
- Updated dependencies [f7043d6]
- Updated dependencies [fab2e13]
- Updated dependencies [64c759b]
- Updated dependencies [0bc646b]
- Updated dependencies [f95d954]
- Updated dependencies [2011cc6]
- Updated dependencies [1aa8112]
- Updated dependencies [454c7ce]
- Updated dependencies [8a4a430]
- Updated dependencies [25c8704]
- Updated dependencies [f7043d6]
- Updated dependencies [ef313f2]
- Updated dependencies [11a1c87]
- Updated dependencies [6e599a2]
- Updated dependencies [f7043d6]
- Updated dependencies [454c7ce]
- Updated dependencies [11c0413]
- Updated dependencies [7bbf153]
- Updated dependencies [e02d188]
- Updated dependencies [346b723]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [454c7ce]
- Updated dependencies [2011cc6]
- Updated dependencies [31dbe96]
- Updated dependencies [2011cc6]
- Updated dependencies [454c7ce]
- Updated dependencies [31dbe96]
- Updated dependencies [2011cc6]
- Updated dependencies [29035f1]
- Updated dependencies [64c759b]
- Updated dependencies [1de24c9]
- Updated dependencies [8a4a430]
- Updated dependencies [705432a]
- Updated dependencies [8a4a430]
- Updated dependencies [346b723]
- Updated dependencies [454c7ce]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [e463c93]
- Updated dependencies [231ad09]
- Updated dependencies [c192324]
- Updated dependencies [454c7ce]
- Updated dependencies [7bbf153]
- Updated dependencies [94ef073]
- Updated dependencies [94ef073]
- Updated dependencies [a33dedb]
- Updated dependencies [94e7718]
- Updated dependencies [94e7718]
- Updated dependencies [6cf99bc]
- Updated dependencies [11c0413]
- Updated dependencies [f3a5a63]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [bd68798]
- Updated dependencies [454c7ce]
- Updated dependencies [7bbf153]
- Updated dependencies [1ba893e]
- Updated dependencies [c6764f0]
- Updated dependencies [454c7ce]
- Updated dependencies [05b7cae]
- Updated dependencies [346b723]
- Updated dependencies [a7aacc8]
- Updated dependencies [31dbe96]
- Updated dependencies [454c7ce]
- Updated dependencies [94ef073]
- Updated dependencies [929fc1e]
- Updated dependencies [8a4a430]
- Updated dependencies [0fc996a]
- Updated dependencies [d5d6507]
- Updated dependencies [454c7ce]
- Updated dependencies [f5d16a5]
- Updated dependencies [7bbf153]
- Updated dependencies [7bbf153]
- Updated dependencies [0b03ecc]
- Updated dependencies [f7043d6]
- Updated dependencies [8a4a430]
- Updated dependencies [9f3dd05]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [f1bbd93]
- Updated dependencies [454c7ce]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [6c9c504]
- Updated dependencies [64c759b]
- Updated dependencies [de4175a]
- Updated dependencies [64c759b]
- Updated dependencies [7105276]
- Updated dependencies [1b9bbae]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [230d611]
- Updated dependencies [346b723]
- Updated dependencies [0bc646b]
- Updated dependencies [d5d6507]
- Updated dependencies [64c759b]
- Updated dependencies [a8886d8]
- Updated dependencies [64c759b]
- Updated dependencies [e02d188]
- Updated dependencies [8a4a430]
- Updated dependencies [dc2bb22]
- Updated dependencies [7561cc7]
- Updated dependencies [c6764f0]
- Updated dependencies [454c7ce]
- Updated dependencies [ac6f367]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [f95d954]
- Updated dependencies [c6364cf]
- Updated dependencies [64c759b]
- Updated dependencies [346b723]
- Updated dependencies [9a2ace6]
- Updated dependencies [dc2bb22]
- Updated dependencies [dc2bb22]
- Updated dependencies [454c7ce]
- Updated dependencies [1691ef4]
- Updated dependencies [58f34fa]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [94ef073]
- Updated dependencies [e964835]
- Updated dependencies [997fafc]
- Updated dependencies [346b723]
- Updated dependencies [75b1301]
- Updated dependencies [f7043d6]
- Updated dependencies [454c7ce]
- Updated dependencies [c6764f0]
- Updated dependencies [2011cc6]
- Updated dependencies [454c7ce]
- Updated dependencies [823771b]
- Updated dependencies [8a4a430]
- Updated dependencies [48932f2]
- Updated dependencies [9f3dd05]
- Updated dependencies [5b4b574]
- Updated dependencies [0bc646b]
- Updated dependencies [1b7263c]
- Updated dependencies [d5d6507]
- Updated dependencies [7bbf153]
- Updated dependencies [6d5f133]
- Updated dependencies [f61d576]
- Updated dependencies [1603a65]
- Updated dependencies [f95d954]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [c6764f0]
- Updated dependencies [9b0818c]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [d008332]
- Updated dependencies [f7043d6]
- Updated dependencies [64c759b]
- Updated dependencies [f95d954]
- Updated dependencies [e287060]
- Updated dependencies [64c759b]
- Updated dependencies [6f9b054]
- Updated dependencies [40d6e0b]
- Updated dependencies [f7043d6]
- Updated dependencies [7561cc7]
- Updated dependencies [2722086]
- Updated dependencies [4f4e54a]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [71d9e1c]
- Updated dependencies [d5cc3d9]
- Updated dependencies [7bbf153]
- Updated dependencies [9b0818c]
- Updated dependencies [f95d954]
- Updated dependencies [31dbe96]
- Updated dependencies [31dbe96]
- Updated dependencies [64c759b]
- Updated dependencies [346b723]
- Updated dependencies [71d8b9e]
- Updated dependencies [8a4a430]
- Updated dependencies [64c759b]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [8a4a430]
- Updated dependencies [454c7ce]
- Updated dependencies [a49339a]
- Updated dependencies [dc2bb22]
- Updated dependencies [d5d6507]
- Updated dependencies [7bbf153]
- Updated dependencies [9f3dd05]
- Updated dependencies [454c7ce]
- Updated dependencies [f95d954]
- Updated dependencies [9c637b4]
- Updated dependencies [64c759b]
- Updated dependencies [31dbe96]
- Updated dependencies [7bbf153]
- Updated dependencies [64c759b]
- Updated dependencies [3b335b6]
- Updated dependencies [7efd865]
- Updated dependencies [64c759b]
- Updated dependencies [75896e6]
- Updated dependencies [64c759b]
- Updated dependencies [7bbf153]
- Updated dependencies [0e35229]
- Updated dependencies [64c759b]
- Updated dependencies [8a4a430]
- Updated dependencies [346b723]
- Updated dependencies [d7e794b]
- Updated dependencies [14111d5]
- Updated dependencies [14111d5]
- Updated dependencies [fb10ca8]
- Updated dependencies [0fc996a]
- Updated dependencies [0fc996a]
- Updated dependencies [5b4b574]
- Updated dependencies [9f3dd05]
- Updated dependencies [c6764f0]
- Updated dependencies [8a4a430]
- Updated dependencies [1b94cd6]
- Updated dependencies [d5d6507]
- Updated dependencies [a1b1d2b]
- Updated dependencies [1603a65]
- Updated dependencies [f7043d6]
- Updated dependencies [9a2ace6]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [71d8b9e]
- Updated dependencies [db0d9a4]
- Updated dependencies [5f96e1f]
- Updated dependencies [bd68798]
- Updated dependencies [f7043d6]
- Updated dependencies [8c6011c]
- Updated dependencies [823771b]
- Updated dependencies [f7043d6]
- Updated dependencies [5f96e1f]
- Updated dependencies [7951e38]
- Updated dependencies [f7043d6]
- Updated dependencies [2011cc6]
- Updated dependencies [1ba831c]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [e261695]
- Updated dependencies [5f96e1f]
- Updated dependencies [2011cc6]
- Updated dependencies [c0c3bf7]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [064d522]
- Updated dependencies [d4b5df1]
- Updated dependencies [5f96e1f]
- Updated dependencies [e261695]
- Updated dependencies [71d8b9e]
- Updated dependencies [e261695]
- Updated dependencies [e261695]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [1ba831c]
- Updated dependencies [e75f9ad]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [588e312]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [f7043d6]
- Updated dependencies [1bf2fa5]
- Updated dependencies [604bcbd]
- Updated dependencies [026530a]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1bf2fa5]
- Updated dependencies [1067af1]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [346b723]
- Updated dependencies [346b723]
- Updated dependencies [a244f7d]
- Updated dependencies [c412d23]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [2011cc6]
- Updated dependencies [823771b]
- Updated dependencies [c0c3bf7]
- Updated dependencies [2519655]
- Updated dependencies [7951e38]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [bd68798]
- Updated dependencies [fef5e98]
- Updated dependencies [66bca30]
- Updated dependencies [9f3dd05]
- Updated dependencies [d5e114c]
- Updated dependencies [10f3ed0]
- Updated dependencies [f7043d6]
- Updated dependencies [346b723]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [05b7cae]
- Updated dependencies [3e0d31e]
- Updated dependencies [4f64f95]
- Updated dependencies [9b0818c]
- Updated dependencies [1067af1]
- Updated dependencies [1067af1]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [a87fd43]
- Updated dependencies [39c579c]
- Updated dependencies [bd68798]
- Updated dependencies [0222de2]
- Updated dependencies [63d2248]
- Updated dependencies [3a810c6]
- Updated dependencies [7b138e1]
- Updated dependencies [1ba831c]
- Updated dependencies [3912c20]
- Updated dependencies [b56e605]
- Updated dependencies [6e1c5ac]
- Updated dependencies [7557714]
- Updated dependencies [13cdcc6]
- Updated dependencies [71d8b9e]
- Updated dependencies [bd68798]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [83d8f0e]
- Updated dependencies [d957d12]
- Updated dependencies [c9b52ac]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [db0d9a4]
- Updated dependencies [f3b1b13]
- Updated dependencies [71d8b9e]
- Updated dependencies [71d8b9e]
- Updated dependencies [50cf1a5]
- Updated dependencies [df51b43]
- Updated dependencies [a244f7d]
- Updated dependencies [f7043d6]
- Updated dependencies [1ba831c]
- Updated dependencies [346b723]
- Updated dependencies [7ec072d]
- Updated dependencies [f7043d6]
- Updated dependencies [a09523f]
- Updated dependencies [9b0818c]
- Updated dependencies [1834ede]
- Updated dependencies [346b723]
- Updated dependencies [f7043d6]
- Updated dependencies [e2ba14c]
- Updated dependencies [05b7cae]
- Updated dependencies [27a74fb]
- Updated dependencies [df51b43]
- Updated dependencies [25dc805]
- Updated dependencies [441b9a7]
- Updated dependencies [2011cc6]
- Updated dependencies [2011cc6]
- Updated dependencies [9f3dd05]
- Updated dependencies [1ba831c]
- Updated dependencies [0bc646b]
- Updated dependencies [33b85d0]
- Updated dependencies [346b723]
- Updated dependencies [a33dedb]
- Updated dependencies [454c7ce]
- Updated dependencies [d5d6507]
- Updated dependencies [5f96e1f]
- Updated dependencies [f7043d6]
- Updated dependencies [f7043d6]
- Updated dependencies [823771b]
- Updated dependencies [c6764f0]
- Updated dependencies [823771b]
- Updated dependencies [7bbf153]
- Updated dependencies [823771b]
- Updated dependencies [8a4a430]
  - @aceshooting/lyra-ui@39.0.0

## 0.11.0

### Minor Changes

- e23083a: - New `previewEdits()` on `lr-docx-editor` and the session checks an edit batch and returns its before and after values without changing the document. Helpers turn the result into input for `lr-change-review` and `lr-confirm-bar`, and keep only the approved steps.
  - New style properties: `--lr-docx-editor-border`, `--lr-docx-editor-radius`, `--lr-docx-editor-bg`, `--lr-docx-editor-status-bg`, `--lr-docx-editor-status-font-size`, `--lr-docx-editor-zoom-inline-size` and `--lr-docx-editor-toolbar-padding`. The toolbar compacts itself in short viewports, except for touch.
  - SVG pictures whose internal references form a cycle or multiply without bound are refused.
  - `open()`, `newDocument()`, `save()` and `exportBytes()` refuse unknown options and invalid input before they cancel or replace anything.
  - Focus returns to the editor after image and table actions and after a failed image replacement. Dragging an image can no longer give it an extreme size.
  - Charts follow their page when the document area is resized, and scrolling, long documents and paragraph changes need less work.
  - The table context reads as one sentence with correct plural forms. For custom strings, `docxEditorTableDimensions` now receives complete row and column phrases from the new `docxEditorTableRowCount` and `docxEditorTableColumnCount`, `docxEditorTableContext` joins them with the cell, and the unused `docxEditorFindMatch` and `docxEditorReplace` are gone.

## 0.10.3

### Patch Changes

- 316c4b2: Refuse a body-less remote DOCX response unless it declares a Content-Length within the byte ceiling, and keep engine test files out of the published package.

## 0.10.2

### Patch Changes

- 269cef7: Saving a DOCX preserves paragraph identifiers and language settings in legacy text box copies when their content and formatting match the displayed text box.
- 761d74b: Update the DOCX editor engine to 2.45.1 and align the ProseMirror view and transform versions used by the document and rich-text editors. The existing ProseMirror peer range remains supported.
- Upgrade `@aceshooting/lyra-ui` alongside this package. The peer dependency is now `^38.0.0`.

## 0.10.1

### Patch Changes

- e5f579e: Generated views keep their `error` readiness after a failed render until an input is fixed, instead of returning to `loading`. The DevTools panel outlines a conditional element only while the view shows it, releases the inspected element of a rejected view, and forgets the records of a target replaced while the panel is outside the document. A stored dashboard record whose metadata is not an object is refused before its isolation checks run.

  In the 3D engines, a mount that cannot create its viewport can be retried, and graph and model engines keep their own copy of a style or visual state passed after mounting. Graph dragging stays accurate under a CSS transform, graph labels keep rendering after a resize, also when glow was on before the first frame, and extreme canvas sizes neither overflow nor lose the shorter edge. Panorama picks agree before and after a frame, and an object that claims another document or window no longer passes as panorama media. Model descriptors refuse hidden attributes and storage whose buffer reports another size; the real size counts toward the memory limit.

  In the document editor, Escape on a closed link tool closes its tooltip and then leaves the toolbar. A held or modified Escape no longer runs on into the discard prompt or the toolbar. Alt+F10 reaches the file or navigation tools while no formatting tool is enabled, and dismissing the native Open picker returns lost focus to the editor's controls. An SVG `url()` whose fragment follows a no-break space or another character that CSS does not treat as whitespace is refused as an external resource.

  In the map companion, a scene layer told of a style replacement during a WebGL context loss waits for the new style before it remounts.

  Turning off `coordinate-menu` on `<lr-map>` closes an open coordinate menu within the same update instead of scheduling another one.

  In the single-script build, the `optionalPeers` of one `start()` or `discover()` call apply to that scan only; a narrow or refused call no longer removes companion elements and flag artwork from a page that is already watched.
- 6cba24f: - `<lr-gen-devtools>` and generated boards read the shared size tokens and logical container queries; under forced colors the devtools buttons and tree rows outline hover and press without covering the focus ring.
  - The docx editor uses a logical container query and the shared font-weight token, gives its image handles a pressed state, and outlines hovered and pressed find results, outline targets and image handles under forced colors.
  - A selected `<lr-gen-devtools>` tree row shows a pressed state.
- 6cba24f: `lr-docx-editor` loads its command palette on first use. Search results and document targets have rounded corners, and the scrolling toolbars follow the theme scrollbar width and colour.
- e5f579e: Harden the DOCX editor's document checks, downloads, focus, keyboard and localization:

  - Document admission refuses SVG pictures that carry HTML elements, a root outside the SVG namespace, resource attributes such as `srcset` or `poster`, escaped CSS, or any `url()` that is not a `#fragment` of the same picture. Relationship parts are checked whatever the letter case of their path.
  - `fetchDocxBytes()` and `openUrl()` refuse URLs without a host and responses whose final URL cannot be parsed, and no longer wait on a body whose cancellation hangs. `openUrl()` validates its options before it cancels the current source, and judges custom-scheme pages by the owner window's location.
  - An open document with charts no longer measures its layout on every frame.
  - Color, highlight, line-spacing and link panels close when another document opens or the editor disconnects. An aborted open reports no `lr-error` and emits `lr-change` with a `null` snapshot, and a lost session is reported once.
  - Escape closes an open tooltip, panel, picker list or the command palette before it dismisses the discard prompt or leaves the toolbar. Alt+F10 and the Enter shortcuts of the tool fields ignore repeated, composing, modified and already handled keys.
  - Opening Review with the pointer moves focus to its heading. Refused color picks no longer move focus later, closing the link panel does not take focus from where the user moved it, replacing matches from the find bar keeps focus there instead of moving it into the document, and cancelling a reply keeps focus in Review.
  - Color palettes apply only from an enabled swatch, not from their padding, and reopen on the last applied color.
  - Events from the editor's own controls stay inside it; events from slotted icons pass through.
  - `strings` and `locale` reach every composed control, and open command palette rows follow a new catalog in the same update.
  - Forced-colors mode keeps the applied color bars, the current match and matched text visible, document targets follow the motion tokens, and Replace image shows its accepted formats in one tooltip.
  - Document operations accept a real `AbortSignal` from any realm and refuse signal-like objects with `invalid-option`. Plain options, arrays and image nodes from another realm are accepted.
  - Search, match selection and replacement return `busy` while native input settles or a save or command runs. Edit batches publish one state change after they commit, and text composition revokes retained selections.
  - Commands that use a retained selection are refused once that selection moves, but not when focus only moves to a toolbar.
  - Fragment text omits deleted, moved-away and compatibility-fallback content. Body checks accept any level for the first heading.
  - Image titles and descriptions store CR and CRLF as LF, so later image insertion keeps working.
  - Block moves that would leave a table as the last body block are refused.
  - Refused tracking changes keep the previous author, unchanged cell shading also compares the pattern, and charts read sparse indexes, multi-level categories and cell-linked titles correctly.
- Updated dependencies [e0aebd0]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [6ec91cf]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [01fc3aa]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [d7cf20f]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [ea999d8]
- Updated dependencies [d7cf20f]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [23bfe3d]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [d7cf20f]
- Updated dependencies [d7eded2]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
- Updated dependencies [71f4391]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [e5f579e]
- Updated dependencies [0506319]
- Updated dependencies [0506319]
- Updated dependencies [e5f579e]
  - @aceshooting/lyra-ui@37.0.0

## 0.10.0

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
- Updated dependencies [29b4d16]
- Updated dependencies [9768ad4]
- Updated dependencies [40a1e33]
- Updated dependencies [28c4cce]
- Updated dependencies [dc71eab]
- Updated dependencies [12a84ef]
- Updated dependencies [d760f85]
- Updated dependencies [d760f85]
- Updated dependencies [54a5606]
- Updated dependencies [9ef6b88]
- Updated dependencies [bd9cec1]
- Updated dependencies [58641bb]
- Updated dependencies [3fd5b6f]
- Updated dependencies [9a4acc3]
  - @aceshooting/lyra-ui@36.0.0

## 0.9.2

### Patch Changes

- 92840a8: Update the DOCX editor’s ZIP reader and writer to fflate 0.8.4. This fixes a decompression hang and improves compatibility with archives opened in Windows Explorer.

  The CDN bundle includes the updated DOCX engine, Chart.js 4.6.3 and Shiki 4.6.1. Its archive measures 17,575,087 bytes compressed and 66,245,669 bytes unpacked across 2,780 files.

## 0.9.1

### Patch Changes

- d1c8f9f: The DOCX editor now retries a format-panel or chart control whose lazy load failed (for example
  after a dropped connection) the next time it is needed, instead of leaving it blank for the life of
  the page. Opening a document waits on engine events with a coarse fallback check instead of a
  frame-rate poll, and its 30-second limit now applies to a stalled open rather than to the whole
  open, so a large document on a slow device or in a background tab is no longer failed while it is
  still opening.
- 1a9f73f: The DOCX editor's image dialogs stop re-aligning a focused field as soon as the user scrolls, touches, presses a pointer or presses a key, so a scroll right after focusing a field is no longer pulled back.

## 0.9.0

### Minor Changes

- e0691d4: Expose `--lr-docx-editor-viewport-bg` to style the scrolling area around document pages.

### Patch Changes

- e0691d4: Expose roving chip focus on suggestion chips. Preserve keyboard focus when controls disappear, respect event listeners that move focus, and track focus through application shadow roots. Keep rail flyouts open during overlapping hover and keyboard focus, and resolve referenced labels through composed content.
- 40935b2: Update the bundled DOCX editor engine to 2.43.0 and preserve on-demand loading for embedded drawings, tables, and other document features.
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [5536430]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d5c61d0]
- Updated dependencies [3586ca6]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [5536430]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [0e49577]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [5536430]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [d3fceee]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [59bf1f0]
- Updated dependencies [d3fceee]
- Updated dependencies [d3fceee]
- Updated dependencies [e0691d4]
- Updated dependencies [3586ca6]
- Updated dependencies [59bf1f0]
- Updated dependencies [e0691d4]
- Updated dependencies [e0691d4]
  - @aceshooting/lyra-ui@35.0.0

## 0.8.5

### Patch Changes

- Updated dependencies [5cbb5df]
- Updated dependencies [ece86cd]
- Updated dependencies [dccef6f]
- Updated dependencies [ece86cd]
- Updated dependencies [3beb2b7]
- Updated dependencies [1675eb5]
- Updated dependencies [bd8fd00]
- Updated dependencies
- Updated dependencies [e73b7a5]
- Updated dependencies [e56959e]
- Updated dependencies [fdf92a9]
- Updated dependencies [b99a014]
- Updated dependencies [6b87240]
- Updated dependencies [9461214]
- Updated dependencies [1586320]
- Updated dependencies [a0dcf8d]
- Updated dependencies
- Updated dependencies [e30e030]
- Updated dependencies [95067bb]
- Updated dependencies [a303d65]
- Updated dependencies [5ae7f63]
- Updated dependencies [c73af78]
- Updated dependencies [62e9327]
- Updated dependencies [fe0a70e]
- Updated dependencies [ece86cd]
- Updated dependencies [a3ce3fd]
- Updated dependencies [d03c22c]
- Updated dependencies
- Updated dependencies [a043e8b]
- Updated dependencies [43c9018]
- Updated dependencies [aa99437]
- Updated dependencies
- Updated dependencies
- Updated dependencies [c5bb38c]
- Updated dependencies [e495e20]
- Updated dependencies [bc50a56]
- Updated dependencies [fbb0007]
- Updated dependencies
- Updated dependencies [b13df28]
- Updated dependencies [8b8f4fb]
- Updated dependencies
- Updated dependencies [721b488]
- Updated dependencies [d3f45a2]
- Updated dependencies [1e2e8d3]
- Updated dependencies [e4f8677]
- Updated dependencies [c14069c]
- Updated dependencies [8e2d830]
- Updated dependencies [1c4da14]
- Updated dependencies [800c4d7]
- Updated dependencies [6327f06]
- Updated dependencies
- Updated dependencies [2f9195b]
- Updated dependencies [583fa8e]
- Updated dependencies
- Updated dependencies [ee11c13]
- Updated dependencies [d9ed037]
- Updated dependencies [b99722b]
- Updated dependencies [583fa8e]
- Updated dependencies [38a58ab]
- Updated dependencies [d0b9a11]
- Updated dependencies [b5e9f4b]
- Updated dependencies [fdb3e08]
- Updated dependencies [849a701]
  - @aceshooting/lyra-ui@34.0.0

## 0.8.4

### Patch Changes

- 2e7fcd7: The DOCX editor's image layers, frames and tool swatches are positioned through the CSSOM from their first render, so they apply under a `style-src` Content-Security-Policy without `'unsafe-inline'`.
- 8620688: `fetchDocxBytes()` and `<lr-docx-editor>.openUrl()` now accept relative and absolute URLs on the page's own custom-scheme origin (such as `app://host/files/a.docx`); other origins and credentialed URLs stay refused.
- eb3ac64: The published `package.json` no longer carries the repository's internal `scripts`, `devDependencies` or package-manager pin, so consumers see only the fields that describe the package.

## 0.8.3

### Patch Changes

- Updated dependencies [d02b1b6]
- Updated dependencies [22a4f2f]
- Updated dependencies [6dc25b2]
- Updated dependencies [53802fc]
- Updated dependencies [5b4d9ac]
- Updated dependencies [6dc25b2]
- Updated dependencies [3cbc444]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [e4f09a0]
- Updated dependencies [7f10f6e]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [6756f15]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [599ae22]
- Updated dependencies [e2ef760]
- Updated dependencies [1fa99d5]
- Updated dependencies [91a6b10]
- Updated dependencies [52a9ecf]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [6dc25b2]
- Updated dependencies [52a9ecf]
- Updated dependencies [6dc25b2]
- Updated dependencies [f920ad2]
- Updated dependencies [72f11d6]
  - @aceshooting/lyra-ui@33.0.0

## 0.8.2

### Patch Changes

- a2491ab: `lr-docx-editor`'s command palette keeps **New** and **Open** available when the document
  selection settles after the palette opens, such as a caret that lands late from the click before
  Ctrl+K. Those commands replace the whole document, so only selection-bound commands are disabled as
  stale, and choosing **Open** reaches the native file picker.
- afb2b75: Keep modified arrow shortcuts available while focus is in the DOCX editor's formatting toolbar. Plain arrow navigation and Alt+F10 still operate the toolbar.

  Reuse owned response storage when the received document bytes fill it exactly.
- b183985: - Every public property, attribute and method of every component now reaches `custom-elements.json`, editor hover data and the generated references with a description. Members whose meaning the platform fixes (form lifecycle callbacks, constraint validation, focus and selection passthroughs, native editing hints) share one library-wide description; everything else is documented where it is declared.
  - `lr-chart`'s `config` merge contract and `lr-lite-chart`'s `layout` modes are now documented on the public members instead of being lost from the manifest.
  - Member documentation states current behavior instead of comparing it with earlier releases.
- f92b674: - `lr-knowledge-base`, `lr-document-library` and `lr-neighbor-list` keep their nested table's or pager's `lr-before-page-change` inside, and `lr-document-library` and `lr-tool-param-form` keep their embedded pickers' `lr-change-request` inside, so a host listener for those shared names no longer sees or vetoes internal picks. `lr-docx-editor` likewise contains its toolbar pickers' `lr-change-request`.
  - A `focus()` queued before a component's first render is cancelled by a later `blur()` and never steals focus that moved elsewhere in the meantime; a failed first render no longer adds an unhandled rejection.
  - `lr-checkpoint` and `lr-conversation-item` forward host `focus()` and `blur()` to the button they already forward `click()` to.
  - `lr-help` names its popup with the trigger's label (or the localized "Details") instead of the generic "Popover".
  - `lr-dropdown` treats the popover-only `trigger="hover-card"` keyword as `hover focus`, so its trigger keeps menu `aria-haspopup`/`aria-expanded`.
- 7f71f81: - `lr-diff-view` no longer paints a highlight whose start lies outside the diff on the last line; painting and `scrollToAnchor()` now agree.
  - `lr-email-viewer` shows a localized note instead of a blank body when an HTML-only message sanitizes to nothing.
  - `lr-include` resolves a same-page `#id` inside the shadow root that contains it before falling back to the document.
  - `lr-format-bytes` and `formatBytes()` show a value that rounds up to the next unit step on that unit (`1 MB`, not `1,000 kB`).
  - `lr-image-comparer` drops a pending keyboard change when it is disconnected.
  - `lr-model-viewer` keeps the loaded model when only `name` changes and the detected format stays the same.
  - `lr-word-cloud` keeps words legible in a narrow host (scrolls instead of shrinking) via the new `--lr-word-cloud-legible-font-size` token.
  - `lyra-docs` and `lyra-gen` publish a `custom-elements.json` for `lr-docx-editor` and `lr-gen-view`.
- Updated dependencies [d72f7b0]
- Updated dependencies [7f5ec4a]
- Updated dependencies [d7c393e]
- Updated dependencies [844a92c]
- Updated dependencies [6962da4]
- Updated dependencies [6962da4]
- Updated dependencies [6962da4]
- Updated dependencies [b42179f]
- Updated dependencies [6962da4]
- Updated dependencies [6962da4]
- Updated dependencies [dba234e]
- Updated dependencies [afb2b75]
- Updated dependencies [5bb1448]
- Updated dependencies [f226c9b]
- Updated dependencies [8e9ad29]
- Updated dependencies [67673cb]
- Updated dependencies [c768915]
- Updated dependencies [71a8b37]
- Updated dependencies [376f3e2]
- Updated dependencies [8e9ad29]
- Updated dependencies [c768915]
- Updated dependencies [96166b2]
- Updated dependencies [376f3e2]
- Updated dependencies [c768915]
- Updated dependencies [96166b2]
- Updated dependencies [376f3e2]
- Updated dependencies [8e9ad29]
- Updated dependencies [376f3e2]
- Updated dependencies [f226c9b]
- Updated dependencies [67673cb]
- Updated dependencies [8e9ad29]
- Updated dependencies [71a8b37]
- Updated dependencies [8e9ad29]
- Updated dependencies [8e9ad29]
- Updated dependencies [71a8b37]
- Updated dependencies [8e9ad29]
- Updated dependencies [c768915]
- Updated dependencies [8e9ad29]
- Updated dependencies [8e9ad29]
- Updated dependencies [cb9fb3d]
- Updated dependencies [d72f7b0]
- Updated dependencies [8e9ad29]
- Updated dependencies [376f3e2]
- Updated dependencies [376f3e2]
- Updated dependencies [376f3e2]
- Updated dependencies [7e55a01]
- Updated dependencies [b68579a]
- Updated dependencies [5026900]
- Updated dependencies [0a87a8b]
- Updated dependencies [d72f7b0]
- Updated dependencies [14a0730]
- Updated dependencies [600bf98]
- Updated dependencies [369dc81]
- Updated dependencies [81bd291]
- Updated dependencies [921d77a]
- Updated dependencies [8b312f4]
- Updated dependencies [6fb4cdf]
- Updated dependencies [7d210b5]
- Updated dependencies [d266133]
- Updated dependencies [44b9c4f]
- Updated dependencies [7f31eef]
- Updated dependencies [59cb878]
- Updated dependencies [9ba9cca]
- Updated dependencies [9ba9cca]
- Updated dependencies [0e15a2a]
- Updated dependencies [70a9046]
- Updated dependencies [0e15a2a]
- Updated dependencies [0e15a2a]
- Updated dependencies [70a9046]
- Updated dependencies [0e15a2a]
- Updated dependencies [0e15a2a]
- Updated dependencies [5cbe812]
- Updated dependencies [70a9046]
- Updated dependencies [0d12725]
- Updated dependencies [2a6d019]
- Updated dependencies [7386ae0]
- Updated dependencies [2a6d019]
- Updated dependencies [55c733d]
- Updated dependencies [2a6d019]
- Updated dependencies [55c733d]
- Updated dependencies [2a6d019]
- Updated dependencies [55c733d]
- Updated dependencies [181418d]
- Updated dependencies [55c733d]
- Updated dependencies [3814758]
- Updated dependencies [23afcda]
- Updated dependencies [b183985]
- Updated dependencies [17a0be0]
- Updated dependencies [b183985]
- Updated dependencies [8db6263]
- Updated dependencies [23afcda]
- Updated dependencies [ee5dc18]
- Updated dependencies [ee5dc18]
- Updated dependencies [3bd1aa6]
- Updated dependencies [8db6263]
- Updated dependencies [88f2a91]
- Updated dependencies [e75ecdd]
- Updated dependencies [e75ecdd]
- Updated dependencies [4b94b62]
- Updated dependencies [4b94b62]
- Updated dependencies [4b94b62]
- Updated dependencies [17a0be0]
- Updated dependencies [181418d]
- Updated dependencies [e75ecdd]
- Updated dependencies [17a0be0]
- Updated dependencies [e0ab518]
- Updated dependencies [c6489ec]
- Updated dependencies [fdb38b1]
- Updated dependencies [3f4a1ef]
- Updated dependencies [e87ee1d]
- Updated dependencies [2a4a51c]
- Updated dependencies [76d8604]
- Updated dependencies [81f9ed8]
- Updated dependencies [f7fc46c]
- Updated dependencies [a3635b5]
- Updated dependencies [a9446ce]
- Updated dependencies [f92b674]
- Updated dependencies [5608cb5]
- Updated dependencies [d8397b8]
- Updated dependencies [1e2bd68]
- Updated dependencies [ce63ef5]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [d8c0eb1]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [7f71f81]
- Updated dependencies [150dd68]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [d8c0eb1]
- Updated dependencies [ef57ee6]
- Updated dependencies [723f026]
- Updated dependencies [fff6b42]
- Updated dependencies [e4d6610]
- Updated dependencies [fff6b42]
- Updated dependencies [fff6b42]
- Updated dependencies [180a4ba]
- Updated dependencies [52e8c37]
  - @aceshooting/lyra-ui@32.0.0

## 0.8.1

### Patch Changes

- e49aab5: Update the bundled DOCX editor to 2.38.0, including the text shaper and metafile decoder. Preserve on-demand feature loading for chart paste, shape formatting and table-of-contents edits.

  Keep focus in the document when selecting an inline picture and dismiss an open image dialog on a document press. Allow image insertion in a final table when the editor adds its trailing caret paragraph.

## 0.8.0

### Minor Changes

- fe6ba7d: Use `exportBytes()` on the DOCX editor or headless session to serialize a revision to caller-owned bytes while preserving its dirty state and any existing save receipt.
- fe6ba7d: Choose visible file buttons with `file-actions`. Intercept New and Open from the toolbar or command palette with cancelable `lr-new-request` and `lr-open-request` events, including when the document is clean.
- fe6ba7d: Style the Outline, Checks and Review buttons independently with the `outline-toggle`, `checks-toggle` and `review-toggle` parts. Shared styles still apply through `document-panel-toggle`.
- fe6ba7d: Place the DOCX editor toolbar across a page grid with `toolbar-placement="layout"`. Position the `toolbar-area` and `workspace` parts independently. Set `document-tools-placement="first-row"` to put the document tools after the insertion controls in visual and keyboard order.
- fe6ba7d: Expose the current body block index on painted DOCX paragraph fragments and emit `lr-paint` when materialized pages change.
- fe6ba7d: Read `outlineLevel` from the paragraph style catalog to identify heading levels from document-authored style metadata and inheritance.
- fe6ba7d: Use `selectionBlock()` to locate the active end of a body selection and `blockIndex` on outline items to match headings to the same zero-based body block positions.
- fe6ba7d: Fit toolbar groups to their actual available width with `toolbar-layout`, and size toolbar controls with `density="compact"` or dedicated tool properties without shrinking dialog content.
- fe6ba7d: Set `--lr-docx-editor-tool-border` to style toolbar icon borders together. Dialog buttons and mixed-state outlines retain their own borders.
- fe6ba7d: Use the `move-blocks` edit with `applyEdits()` to move a body block range by revision-scoped index in a single undoable step.

### Patch Changes

- fe6ba7d: Include document editor translations in full locale imports and expose a `docx-editor` family for applications that load editor messages separately.
- fe6ba7d: Apply fit and numeric zoom during the pending editor update so a synchronous selection change can render in the same pass.
- fe6ba7d: Preserve selected document text when using paragraph-style typeahead in WebKit.
- fe6ba7d: Match the height of Commands, Outline, Checks, Review and Replace image to the other toolbar controls.
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
- Updated dependencies [fe6ba7d]
  - @aceshooting/lyra-ui@31.2.0

## 0.7.2

### Patch Changes

- b43b4dc: Refresh workspace dependencies, including DOMPurify 3.4.18, and rebuild the reviewed DOCX engine against fast-xml-parser 5.12.1 and fast-xml-builder 1.3.2.
- 57fb2a3: Refresh dependency versions and generated package artifacts. Qualify the latest optional peers while preserving supported consumer ranges, and update the map style specification dependency to 26.6.0. Rebuild the document engine with Vite 8.3.8 and the reviewed ProseMirror model 1.25.13 dependency.

  Retain coverage counter safeguards and the dev-server dependency security patch with the upgraded test runner.

  The map dependency rebuild changes the archive from 1,051,147 to 1,051,391 packed bytes while reducing unpacked bytes from 4,295,831 to 4,295,701, with the same 677 files. Advance only the exceeded packed ceiling to the next 64-byte boundary, 1,051,392 bytes.
- f80f5ec: Return a structured fetch failure when a custom fetch adapter supplies a malformed response or throwing metadata accessors. Release unread response bodies even when the adapter omits the required array-buffer capability.
- Updated dependencies [47d5ced]
- Updated dependencies [fceec2c]
- Updated dependencies [c3498de]
- Updated dependencies [44b9773]
- Updated dependencies [5e894d7]
- Updated dependencies [53874fa]
- Updated dependencies [3b2998e]
- Updated dependencies [5cc0590]
- Updated dependencies [a0d873c]
- Updated dependencies [33515ec]
- Updated dependencies [f9b769c]
- Updated dependencies [e69c1a0]
- Updated dependencies [f044d39]
- Updated dependencies [411cb01]
- Updated dependencies [055fb82]
- Updated dependencies [fdee86f]
- Updated dependencies [926d1b0]
- Updated dependencies [2dbef4f]
- Updated dependencies [eb64a53]
- Updated dependencies [88c0382]
- Updated dependencies [43c4859]
- Updated dependencies [a182932]
- Updated dependencies [4decda0]
- Updated dependencies [5d47cee]
- Updated dependencies [71b8079]
- Updated dependencies [81b0923]
- Updated dependencies [d77a865]
- Updated dependencies [b23677f]
- Updated dependencies [a1dadb4]
- Updated dependencies [7b61dc8]
- Updated dependencies [4e1f338]
- Updated dependencies [707146a]
- Updated dependencies [11cb9f6]
- Updated dependencies [5236f0d]
- Updated dependencies [6a59684]
- Updated dependencies [c6fde08]
- Updated dependencies [bc213b1]
- Updated dependencies [ec87368]
- Updated dependencies [26bef2a]
- Updated dependencies [a1dadb4]
- Updated dependencies [5363490]
- Updated dependencies [ddac560]
- Updated dependencies [7a85d8d]
- Updated dependencies [2391e13]
- Updated dependencies [2f03bb2]
- Updated dependencies [ddf7081]
- Updated dependencies [04fb410]
- Updated dependencies [fed2225]
- Updated dependencies [a7a5763]
- Updated dependencies [e52be70]
- Updated dependencies [e104409]
- Updated dependencies [29cb92f]
- Updated dependencies [7bf8abe]
- Updated dependencies [474c4cb]
- Updated dependencies [524f2f4]
- Updated dependencies [b5c8da4]
- Updated dependencies [7378f05]
- Updated dependencies [65c60d4]
- Updated dependencies [644b1f2]
- Updated dependencies [bdb0150]
- Updated dependencies [644b1f2]
- Updated dependencies [a76b936]
- Updated dependencies [79d296f]
- Updated dependencies [2229e1a]
- Updated dependencies [50f634b]
- Updated dependencies [88e7806]
- Updated dependencies [2060c47]
- Updated dependencies [b43b4dc]
- Updated dependencies [ccb0d35]
- Updated dependencies [57fb2a3]
- Updated dependencies [f7ccc57]
- Updated dependencies [d531e88]
- Updated dependencies [fbbfdda]
- Updated dependencies [f916304]
- Updated dependencies [7b1badf]
- Updated dependencies [fdee86f]
- Updated dependencies [f282fc2]
- Updated dependencies [a49df38]
- Updated dependencies [353292c]
- Updated dependencies [922d2d3]
- Updated dependencies [52fafa4]
- Updated dependencies [45063a8]
- Updated dependencies [711b1fa]
- Updated dependencies [f4ffb25]
- Updated dependencies [40780b4]
- Updated dependencies [6218e9e]
- Updated dependencies [644b7ab]
- Updated dependencies [2170466]
- Updated dependencies [bac361a]
- Updated dependencies [d867044]
- Updated dependencies [6a24221]
- Updated dependencies [f251b0d]
- Updated dependencies [ee91edf]
- Updated dependencies [38b99fa]
- Updated dependencies [e868ed4]
- Updated dependencies [cf16424]
- Updated dependencies [ecaebc3]
- Updated dependencies [c8b457a]
- Updated dependencies [2479fe6]
- Updated dependencies [31a13bc]
- Updated dependencies [fbbfdda]
- Updated dependencies [5b86df0]
- Updated dependencies [4ba3e5e]
- Updated dependencies [2279caf]
  - @aceshooting/lyra-ui@31.0.0

## 0.7.1

### Patch Changes

- d90f34a: `<lr-docx-editor>` keeps a keyboard-focused image dialog field inside the dialog's scroll area in Firefox. Firefox can scroll the dialog again after focus has landed, toward a tall field such as the image description, which left the focused control outside the visible area; the editor now re-aligns it when that scroll arrives shortly after focus, without moving the page or the document viewport.
- Updated dependencies [8e590fc]
- Updated dependencies [b96b689]
- Updated dependencies [d90f34a]
- Updated dependencies [b96b689]
  - @aceshooting/lyra-ui@30.9.0

## 0.7.0

### Minor Changes

- 2e61db6: Add opt-in bounded URL loading, fragment reads and atomic formatting batches. `<lr-docx-editor>.openUrl()` and `fetchDocxBytes()` download a document only when asked: relative, HTTP(S), `blob:` and `data:` URLs pass a scheme check before and after resolution, the response is read with the 16 MiB input ceiling and a chunk ceiling, and newer opens, disconnects and caller signals cancel the request. Failures report the new `fetch-failed` refusal or existing codes and show the localized error state without server messages.

  `readFragment()` copies a bounded slice of top-level body blocks (at most 64 blocks and 32,768 text code units per request) with revision-scoped paragraph ids for `selectFragmentBlock()` and batch targets. `applyEdits()` applies 1–32 paragraph and character formatting steps at a required expected revision as one revision and, normally, one undo step; a step the engine refuses reverts the earlier steps, verified against a structural package digest, and is reported by index. Existing APIs are unchanged; `DocxRefusalCode` gains `fetch-failed`.

### Patch Changes

- 15bd422: Upgrade the bundled document engine to 2.33.0 while preserving lazy feature loading and asynchronous command readiness. Documents gain upstream rendering and layout fixes, including SmartArt, drawing groups, diagonal cell borders, East Asian spacing and right-to-left layout. Rich paste in suggesting mode is admitted with the same captured routing as edit mode. The Ecma notice for the preset shape geometry the engine now bundles ships in `THIRD_PARTY_LICENSES`, and self-contained layout helpers load from their own distribution module so every engine module stays below 500 kB.
- Updated dependencies [630bae1]
- Updated dependencies [9a6b7bb]
- Updated dependencies [ee377e2]
- Updated dependencies [5afdde7]
- Updated dependencies [4bcb093]
- Updated dependencies [80e85b6]
- Updated dependencies [a1cde90]
- Updated dependencies [ee377e2]
- Updated dependencies [df2c163]
- Updated dependencies [6113927]
- Updated dependencies [4c6b8d9]
- Updated dependencies [8d430ea]
- Updated dependencies [5979980]
- Updated dependencies [7f8a11f]
- Updated dependencies [c77649c]
- Updated dependencies [36f1381]
- Updated dependencies [f0277da]
- Updated dependencies [cfc6524]
- Updated dependencies [6488a11]
- Updated dependencies [5481ded]
  - @aceshooting/lyra-ui@30.7.0

## 0.6.4

### Patch Changes

- 3ca0725: Index image relationships once per navigation query while preserving ambiguous-relationship, external-resource, and document-size refusals.
- Updated dependencies [d9fe8ee]
- Updated dependencies [6c9751f]
  - @aceshooting/lyra-ui@30.2.0

## 0.6.3

### Patch Changes

- e2701e9: Remove unreachable guards and fallbacks found while bringing the companion packages to full test coverage. Behavior is unchanged.
- Updated dependencies [bdc75cc]
- Updated dependencies [955817c]
- Updated dependencies [52792ec]
- Updated dependencies [7fa4f02]
- Updated dependencies [3c2bace]
- Updated dependencies [6e32333]
- Updated dependencies [30ca106]
- Updated dependencies [d60e64e]
- Updated dependencies [9c55bdd]
- Updated dependencies [d60e64e]
- Updated dependencies [afc026a]
- Updated dependencies [afc026a]
- Updated dependencies [2e3e192]
- Updated dependencies [5c4824f]
- Updated dependencies [afc026a]
- Updated dependencies [afc026a]
- Updated dependencies [38a734c]
- Updated dependencies [166f12c]
- Updated dependencies [daaf791]
- Updated dependencies [ff668f9]
- Updated dependencies [daaf791]
- Updated dependencies [631a5d5]
- Updated dependencies [7fa4f02]
- Updated dependencies [daaf791]
- Updated dependencies [6e32333]
- Updated dependencies [ba97350]
- Updated dependencies [7fa4f02]
- Updated dependencies [f5b4bde]
- Updated dependencies [c9a3891]
- Updated dependencies [5c66e18]
- Updated dependencies [aae417a]
- Updated dependencies [5b83018]
- Updated dependencies [3cc71c2]
- Updated dependencies [631a5d5]
- Updated dependencies [7fa4f02]
- Updated dependencies [1c49a93]
- Updated dependencies [d84c719]
- Updated dependencies [04a9d6f]
  - @aceshooting/lyra-ui@30.0.0

## 0.6.2

### Patch Changes

- cb8c8c5: Refresh dependency resolutions and security overrides, and bound nested pattern processing and numeric formatting in development dependencies. The dependency upgrade command now refreshes transitive dependencies and verifies that required security patches are installed.

  Update the map renderer's GeoJSON tiling dependency, including its optional `worldCoordinates` option and clipping fixes.

  Refresh the document editor's bundled numeric parsing dependency for corrected nonnumeric and leading-zero handling.
- Updated dependencies [cb8c8c5]
  - @aceshooting/lyra-ui@29.0.2

## 0.6.1

### Patch Changes

- 7459432: Upgrade the bundled document engine to 2.31.0 while preserving lazy feature loading and asynchronous command readiness. Keep shared bidirectional-text data in a separate distribution module.
- Updated dependencies [6590e5d]
  - @aceshooting/lyra-ui@29.0.1

## 0.6.0

### Minor Changes

- 919bd25: Load map and document editing features on demand while preserving their rendering capabilities.

  `lr-map` now defaults to the optional `@aceshooting/lyra-map` companion. Install the companion and configure `lyraMapWorkerPlugin()` from `@aceshooting/lyra-map/vite`, or provide an explicit worker URL. Applications retaining the full `maplibre-gl` engine must set `engine="maplibre"` before connecting the component and keep their existing worker configuration. Before imperative mutations on the modular engine, await `map.prepareFeatures()` with the required source and layer descriptors. Declarative map properties prepare their features automatically.

  The document editor now bundles its reviewed engine internally, so applications no longer need the `@docx-editor.dev/core` runtime peer. Import editor styles from `@aceshooting/lyra-docs/docx/editor.css`. Document editing commands now return promises: await `execute()` before reading the resulting revision or issuing a dependent command. Selection ownership remains held during feature loading, and commands from replaced or disconnected sessions cannot update the current editor.

  Table and data-grid collection setters now track caller identities weakly. Repeated bindings still preserve their owned snapshots, while original arrays and any rows excluded by the table's processing limit can be collected when no other owner retains them.

  Explicit option-label updates avoid unchanged option renders and state writes while preserving change notifications and accessible-label observation. Closed selects skip navigation scans when they have no active option or single-option shortcut. Sampled charts normalize only plotted values and reuse admitted semantic data while keeping full summaries and exports. Table filtering reuses per-query serialization bookkeeping without caching mutable row text across queries.

  Scroll-driven popup positioning now runs in the owning window's animation frame and cancels obsolete placements and queued work. Initial and resize positioning remain immediate. This prevents tooltip and arrow layout writes during Firefox scroll dispatch.

  Bundle limits account for the added map-engine selection and feature-loading adapter, frame-scheduled popup positioning, accessible-label updates, weak collection identity tracking, and chart/table preprocessing changes. Only the 28 breached JavaScript entry, component aggregate, and initial-route ceilings advance to their exact measured gzip sizes, with no added headroom. The increases range from 1 to 1,458 bytes; passing ceilings, CSS budgets, shell imports, optional-peer exclusions, and measurement settings remain unchanged.

### Patch Changes

- Updated dependencies [919bd25]
  - @aceshooting/lyra-ui@29.0.0

## 0.5.3

### Patch Changes

- 5027f69: Reduce unused document-engine code retained by production bundles through explicit lazy capability imports. Preserve editing, tables, review, image insertion, optional-capability fallbacks, and live engine bindings.
- Updated dependencies [21686f9]
- Updated dependencies [70ecffc]
  - @aceshooting/lyra-ui@28.2.0

## 0.5.2

### Patch Changes

- f919d8f: Update the exact optional DOCX engine peer to 2.30.0 and synchronize its bundled stylesheet, license notices, and installation documentation.
- Updated dependencies [91e0b33]
  - @aceshooting/lyra-ui@28.1.6

## 0.5.1

### Patch Changes

- 287505f: Update the optional DOCX engine to 2.29.0 and refresh its exact peer documentation, stylesheet, and third-party notices.
- Updated dependencies [53edd10]
  - @aceshooting/lyra-ui@28.1.3

## 0.5.0

### Minor Changes

- 07d9075: Add scoped command discovery, search excerpts, a document outline, bounded document checks, comments and qualified tracked-text review to the DOCX editor. Add table formatting, insertion into qualified styled paragraphs and table-cell boundaries, and byte-only image replacement that preserves picture geometry and descriptions. New reports use revision-scoped identifiers, and editing actions retain their original selection intent.

  Reuse graph hull paths and bounded heatmap label measurements during painting, with invalidation when geometry or text settings change.

  Keep command descriptions and shortcuts readable through command-palette highlight transitions.

  The production gzip cost is 376 bytes for the data family, 105 bytes for retrieval and 1 byte for layout. Complete registration adds 512 bytes; the standard and CDN autoloaders add 464 and 477 bytes, and SSR registration adds 496 bytes. Only these seven breached bundle ceilings move to their exact measured sizes, without extra allowance, for bounded text/path reuse and highlighted text contrast. Other bundle canaries and optional-peer exclusions remain unchanged.

### Patch Changes

- Updated dependencies [992d6a2]
- Updated dependencies [07d9075]
- Updated dependencies [c529f00]
- Updated dependencies [7a28693]
- Updated dependencies [7a28693]
- Updated dependencies [6ea4454]
- Updated dependencies [b582d6d]
  - @aceshooting/lyra-ui@28.1.1

## 0.4.3

### Patch Changes

- be521ef: Allow fit-to-width document zoom to shrink to phone-sized allocations and update correctly as the editor resizes, without changing saved document content or explicit numeric zoom.
- Updated dependencies [be521ef]
  - @aceshooting/lyra-ui@28.1.0

## 0.4.2

### Patch Changes

- Updated dependencies [3160025]
- Updated dependencies [de6b148]
- Updated dependencies [9767b43]
- Updated dependencies [3e9e251]
- Updated dependencies [b6636b8]
- Updated dependencies [39b4dd0]
- Updated dependencies [4eadd60]
- Updated dependencies [5a25138]
- Updated dependencies [458b832]
- Updated dependencies [c4a8e96]
- Updated dependencies [bcd2daa]
- Updated dependencies [0a55cfb]
- Updated dependencies [bf50c85]
- Updated dependencies [b6636b8]
- Updated dependencies [0845756]
- Updated dependencies [0fea4be]
- Updated dependencies [081312e]
- Updated dependencies [c5ea949]
- Updated dependencies [bbcd486]
- Updated dependencies [8147014]
- Updated dependencies [95f07d1]
  - @aceshooting/lyra-ui@28.0.0

## 0.4.1

### Patch Changes

- fe2bb4e: The editor toolbar memoizes capability queries per published snapshot instead of re-querying the engine on every render, and its popover focus-return paths share one implementation. The contributor "Development checks" section moved out of the published README into the repository-only `CONTRIBUTING.md`. No API change.
- fe2bb4e: Components no longer read their own shadow root's focused element while disconnected. A Lit update queued before a host was removed now skips focus bookkeeping instead of reading `activeElement` on a detached host, which threw under Happy DOM and surfaced as an unhandled rejection.
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [902c90b]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [ee0b543]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [902c90b]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
- Updated dependencies [fe2bb4e]
  - @aceshooting/lyra-ui@27.0.0

## 0.4.0

### Minor Changes

- 61e6326: `@aceshooting/lyra-ui` is now a peer dependency (a caret range on the paired release) instead of an exact dependency, so the editor shares the application's copy. With Yarn or `--legacy-peer-deps`, add `@aceshooting/lyra-ui` to the application explicitly.

### Patch Changes

- 61e6326: Chart parts are parsed once per document instead of after every edit, documents without charts skip the scan, and one unreadable chart no longer hides the others.
- 61e6326: Insert image no longer refuses a valid image whose resulting document is between 4 and 16 MiB.
- 61e6326: lr-docx-editor: inner control events (`lr-input`, `lr-change`, `lr-show`, `lr-hide` and their `after` forms) no longer escape the editor, which emits only its documented events.
- 61e6326: Opening and searching documents now work on plain-HTTP origins, where `crypto.randomUUID()` is unavailable.
- 61e6326: lr-docx-editor: the toolbar has its own name (`docxEditorToolbar`), the document area is no longer a second named region and tab stop, and the Alt+F10 hint is an accessible description instead of a tooltip.
- 61e6326: lr-docx-editor: package admission, document parsing and the color, chart, checkbox and text-area controls now load with the first open instead of with the entry, so first paint carries about 66 KB gzip less and the session entry about 32 KB less.
- 61e6326: The docs now state that links accept HTTP(S) without credentials, which the editor has always allowed.
- 61e6326: lr-docx-editor: its strings now follow a `locale` property change in the same update and catalogs registered later for an explicit locale.
- 61e6326: lr-docx-editor: the resize label and size-limit error are interpolated (new `docxEditorResizeImageWithSize`; `docxEditorErrorTooLarge` takes `{size}` and `{elements}`), placement and missing-engine failures get `docxEditorErrorMount` and `docxEditorErrorEngine`, and the insert hint no longer calls camera photos unsupported.
- 61e6326: Referenced EMF and WMF pictures now stay placeholders, as documented, instead of being converted and painted; the README now describes how embedded fonts are loaded.
- 61e6326: The published JavaScript is compacted, and declaration files that no package entry can reach are no longer shipped.
- 61e6326: lr-docx-editor: a session lost while the editor stays connected now emits `lr-error` (`destroyed`), announces it and shows the disconnected message, and bulk changes to the editor's ancestors no longer end the session.
- 61e6326: lr-docx-editor: typing no longer flickers the formatting toolbar to disabled or moves its remembered tab stop, and render-time availability is queried once per state.
- 61e6326: lr-docx-editor: the zoom select now shows a custom factor and, for an out-of-range value, the 100% that is applied.
- d39225d: Share hardened DOCX ZIP admission and align document limits across the viewer and editor.
- Updated dependencies [cc8f525]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [6136f3d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [03c181a]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [cc8f525]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [6136f3d]
- Updated dependencies [d39225d]
- Updated dependencies [cc8f525]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [0316c30]
- Updated dependencies [0316c30]
- Updated dependencies [0316c30]
- Updated dependencies [6136f3d]
- Updated dependencies [0316c30]
- Updated dependencies [0316c30]
- Updated dependencies [6136f3d]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [6fdc856]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [1e5d01d]
- Updated dependencies [61b9c4a]
- Updated dependencies [6a4f511]
- Updated dependencies [6a4f511]
- Updated dependencies [6a4f511]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [893c2b4]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [40c3b8e]
- Updated dependencies [0929888]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [0e65173]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ce48b61]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [ffc4d9c]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [2b0d913]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [e8fd5c1]
- Updated dependencies [fb04d41]
- Updated dependencies [fb04d41]
- Updated dependencies [fb04d41]
- Updated dependencies [fb04d41]
- Updated dependencies [fb04d41]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [9b7a4fe]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [3f35470]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [53f2239]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [e7ac671]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [f121bc6]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [e99a312]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [bd49bfe]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [cdf247d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [8df769d]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [1a7c213]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [a5fbc9d]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [828ed78]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [3f8e400]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [6aeeff7]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [c1fb607]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [46ef508]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [03c181a]
- Updated dependencies [cc8f525]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
- Updated dependencies [d39225d]
  - @aceshooting/lyra-ui@26.0.0

## 0.3.1

### Patch Changes

- Updated dependencies [d6433a3]
  - @aceshooting/lyra-ui@25.7.1

## 0.3.0

### Minor Changes

- 15d6318: Update the optional document engine to `@docx-editor.dev/core@2.26.0`. The engine stays an exact peer pin, so install `@docx-editor.dev/core@2.26.0` alongside this release.

### Patch Changes

- Updated dependencies [4cd250f]
  - @aceshooting/lyra-ui@25.7.0

## 0.2.0

### Minor Changes

- f6b2c82: Open many more real Word documents. Admission now accepts HTTP links, the Word template reference, linked pictures (shown as placeholders), embedded fonts, OLE objects and chart packages, Office `mso-*` processing instructions in custom XML, Info-ZIP Unicode paths that match the entry name, EMF/WMF pictures, and thumbnails or pictures with trailing bytes. The input ceiling rises from 4 MiB to 16 MiB to match the export ceiling, so saved documents always reopen. Inserted JPEG photos keep their pixels but drop EXIF/XMP camera metadata instead of being refused.
- c92a233: Paint Word bar, column, line and area charts from the document's own cached values with `<lr-lite-chart>`, in Office's series colors, over the engine's chart placeholder; other chart kinds keep the placeholder and every chart part is preserved on save. Also: a composition abandoned by focus loss no longer keeps commands refused, open failures now name size, external-content or unsupported-content refusals, older Word picture outlines qualify for image editing, and a stale save receipt releases its bytes on the next edit.
- f6b2c82: Add strikethrough, superscript, subscript, clear formatting, highlight, indent and outdent, line spacing and page break to the editor and session API. Text color is now a Word-style panel with standard swatches, Automatic, and an inline custom picker whose trigger shows the last applied color, replacing the picker that applied black when the hue moved first. Engine overlays such as the retained selection now line up with the text instead of sitting one line above it.
- 27456ab: Resize a selected image by dragging its frame handles, and keep contextual image and table actions in compact icon buttons so a selected picture no longer makes the toolbar scroll.

  Pictures written by Word (effect extents, aspect locks, extension lists and similar markup) and pictures in plain table cells can now be resized, described and deleted. A new blank document starts clean, and replacing an untouched or emptied blank page no longer asks to discard changes.
- c92a233: Add page zoom: a status-bar select and a reflected `zoom` property (`fit` or a factor from 0.25 to 4). `fit` follows the available width, so phones no longer scroll a full-size page sideways. Toolbar tooltips no longer cover their own open panels, so Escape closes the panel at the first press.

### Patch Changes

- Updated dependencies [c92a233]
  - @aceshooting/lyra-ui@25.6.3

## 0.1.1

### Patch Changes

- c7bd8bd: Publish the first public experimental DOCX editor companion. It provides `<lr-docx-editor>` and `createDocxSession` for local DOCX editing, bounded text, table, and image actions, and explicit save receipts with host acknowledgement. The document engine remains an optional, lazy-loaded peer. See the README for supported inputs and limits; general Word compatibility is not promised.
- Updated dependencies [1e317df]
- Updated dependencies [f0864be]
- Updated dependencies [a0caec2]
  - @aceshooting/lyra-ui@25.6.2

## 0.1.0

Unpublished development baseline for the experimental `<lr-docx-editor>` component and
`createDocxSession` API. The supported inputs and actions are described in the README;
general Word compatibility is not promised.
