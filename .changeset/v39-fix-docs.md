---
"@aceshooting/lyra-docs": minor
---

`<lr-docx-editor>` cleans web content that is pasted or dropped into a document: SVG and remote images, unsafe links and embedded document parts that the editor would refuse to open are left out. Dropped content lands where it is dropped, and the selected text stays.

- **Breaking:** links other than HTTP(S) without credentials, `mailto:` and places in the same document are no longer active in an opened document. This includes `tel:`, `ftp:` and relative links, and no option turns them on again. Migration: give a link that readers must open an absolute `https://` address.
- The new `<lr-xlsx-editor>` shows the formula when a workbook stores no calculated result.
- A document is refused when an editor control cannot be loaded, instead of opening with missing controls.
- A double click on Delete image or on a table button, or a second Enter in an image dialog, no longer shows an error for an edit that worked.
- `<lr-xlsx-editor>` escapes copied text that a spreadsheet program could read as a formula, including text from formula results.
- An SVG image that names its gradients or patterns in a `style` can no longer hide how often they are nested.
- `<lr-docx-editor>`: when the command palette, the find bar or a document panel cannot be loaded, it is announced, and the next request loads it again.
- `<lr-xlsx-editor>` and `createXlsxSession()` preserve namespace prefixes on cells. `save()` checks the rewritten parts and returns `save-failed` if they cannot be read back.
- `<lr-xlsx-editor>`: when `open()` or `openUrl()` is refused, for example by `max-rows`, the current workbook stays open with its unsaved changes and undo history. It is also kept, with the code `stale-revision`, when it is changed in or after `lr-before-open`, and when the request is aborted while `lr-change` announces the change.
- `<lr-xlsx-editor>`: a paste at the edge of the grid writes every cell. A paste past the last possible row or column is refused as a whole.
- Setting `readonly` on `<lr-xlsx-editor>` blocks edits immediately, even during `lr-cell-edit-request`.
- `<lr-xlsx-editor>`: `selectRange()` scrolls to a cell just below or above the visible rows, and selects every cell of the spare columns.
- `<lr-docx-editor>` and `createDocxSession()`: when the code for a batch of edits cannot be loaded, `applyEdits()` returns `unsupported` and the document stays open; before, it was lost.
- `<lr-docx-editor>`: `save()` and `exportBytes()` right after a paste wait for the pasted content. Several pastes and drops are inserted in their order, each at its place, also when typing or a batch of edits follows at once. If content is lost because it cannot be prepared or the document keeps changing, the next save returns `save-failed` once. Content that the document refuses at its place, for example in a locked place, is left out, and saving goes on. Pasted content never replaces text that was typed or selected after the paste.
- `<lr-docx-editor>`: a command that is called while pasted content goes in returns `busy`, so it cannot change another place than the selected one.
- `<lr-docx-editor>`: a request that is aborted in or after `lr-before-open`, or that names a file that is refused, no longer closes a document with unsaved changes, also while a picture is inserted or replaced. An edit made after `lr-before-open` refuses the request with `stale-revision`.
- `<lr-docx-editor>`: `lr-ready` and `lr-error` are no longer left out when an `lr-change` listener edits or exports the new document at once.
- `<lr-docx-editor>`: a file that an `lr-before-open` listener opens is no longer replaced by the file that was asked for first.
- `previewEdits()` refuses to move blocks while changes are tracked, as `applyEdits()` does.
- A photo whose metadata stands between or after its scans can be inserted; the metadata is removed.
- An SVG image can no longer hide the cost of masks, clips, filters, markers and patterns that a style applies, also to groups, to the points of a path and to copied shapes. An image that combines such parts with unusual styles, for example variables or nested rules, can be refused. So can an image with an address that browsers may read differently. Images whose part names differ only in spaces, or contain signs such as `[1]`, `#1` or `=`, are accepted.
- A document is refused when a compressed SVG (`.svgz`) is used as a picture, or when an SVG under `word/` breaks the rules for SVG images although nothing refers to it.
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
