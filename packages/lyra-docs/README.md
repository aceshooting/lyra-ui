# @aceshooting/lyra-docs

[![Coverage](https://img.shields.io/endpoint?url=https://aceshooting.github.io/lyra-ui/badges/coverage-lyra-docs.json)](https://codecov.io/gh/aceshooting/lyra-ui)

`@aceshooting/lyra-docs` is a public, experimental companion package for the
native Lyra DOCX editor. It ships an internal engine derived from the Apache-2.0
source of `@docx-editor.dev/core@2.43.0`, with document features loaded on demand.
Existing document viewers, including `<lr-docx-viewer>`, remain in `@aceshooting/lyra-ui`.

The editor supports opening local DOCX files, caller-provided bytes or an
explicitly requested URL, a blank document, paragraph and text formatting, command search, bounded find and replace-one,
body outline and checks, bounded fragment reads and atomic formatting batches for
agents, selected image and table tools, comments and bounded tracked text review, and
explicit save receipts. The supported inputs and actions are
documented here; they do not establish general Word compatibility or a broader
format support commitment.

Install the package with its `@aceshooting/lyra-ui` peer:

```sh
pnpm add @aceshooting/lyra-docs @aceshooting/lyra-ui
```

## Imports

Use the smallest entry point for each job. Import the registration and static
stylesheet explicitly when using the custom element:

```ts
import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-docs/docx/editor';
import '@aceshooting/lyra-docs/docx/editor.css';
```

The imports provide:

| Entry point | Provides |
| --- | --- |
| `@aceshooting/lyra-docs` | Nothing; each format lives on its own subpath |
| `@aceshooting/lyra-docs/docx` | `createDocxSession`, `fetchDocxBytes`, the command catalog, the fragment, batch and remote limits, and public session, snapshot, result, and editor types |
| `@aceshooting/lyra-docs/docx/editor` | Registers `<lr-docx-editor>` |
| `@aceshooting/lyra-docs/docx/editor.class` | Exports `LyraDocxEditor` without registering its tag |
| `@aceshooting/lyra-docs/docx/editor.css` | Static stylesheet for the engine document surface |

The CSS entry is an explicit static import. Load it in the host document before
opening a file. Load `@aceshooting/lyra-ui/theme.css` first so the editor and its
Lyra controls inherit the public theme. The engine is dynamically loaded on the
first open, so importing the session API or registering the custom element does
not initialize it. Package admission and the controls that only appear in an open
document (color, chart, checkbox and text-area controls) also load with the first open.
The npm package includes the generated engine, stylesheet and WASM asset; consumers
do not install an engine peer or download source during installation. Tables, notes,
content controls, drawings, comments, TOC editing and rich HTML paste prepare their
required modules before the corresponding document or command is processed.
The upstream framework adapters and private engine entry points are not public Lyra APIs.
See [NOTICE](NOTICE) for source provenance, modifications and reproduction inputs.

## Custom element

The toolbar has **New**, **Open**, and **Save**, plus **Bold**, **Italic**,
**Underline**, **Strikethrough**, **Superscript**, **Subscript**, **Clear formatting**,
**Undo**, and **Redo**. Its editing tools also support paragraph styles, alignment,
bullet and numbered lists, indent and outdent, line spacing, font family and size, text
color and highlight, page breaks, hyperlinks, and find/replace-one.

**Search commands** (Ctrl+K or Command+K from the document or command trigger)
searches a fixed command catalog with localized labels and availability explanations. Formatting
commands retain the original selection while the palette has focus. Actions
that need entered values remain in their tool panels. Escape closes the palette. **Find**
(Ctrl+F or Command+F from the document) shows clickable numbered excerpts and the current match.
**Replace and advance** replaces one selected match, refreshes the bounded results,
and advances when the fresh match order can be established. Focus stays in the find bar, so the
next Enter replaces again rather than typing into the document. Truncated results or
ambiguous changes require choosing a match again; it does not replace every occurrence.

Custom toolbars can import `DOCX_COMMAND_CATALOG`, `buildDocxCommandAction`, and the
`DocxCommandDescriptor` type from `@aceshooting/lyra-docs/docx`. The catalog contains
localization keys, groups, shortcut hints, actions, and host intents. Check each
action with `session.can()` before offering it, and execute it through the normal
revision and retained-selection contracts.

**Outline**, **Document checks**, and **Review** open on-demand panels. Outline links to
qualified body headings. Checks reports skipped heading levels, missing inline
image descriptions, missing first-row table header flags, and content it could not
check. These are bounded metadata checks, not accessibility certification. Review
shows copied comments and revisions, with explicit author and comment fields,
reply/resolve/reopen/delete controls, and accept/reject for supported tracked text.
Unsupported or orphaned review records remain visible without edit actions.
Refresh a panel after editing; its location identifiers expire with the revision.

Text color and highlight are Word-style panels: a palette of Word's standard colors (or
its highlight colors), **Automatic color** or **No highlight**, and for text an inline
custom color picker. Clicking a swatch, or pressing Enter or Space on one, applies it and closes
the panel; each committed custom color applies and keeps it open; Escape closes without editing,
and the panel reopens on the last applied color. Because the engine
cannot report the current run color, each trigger's bar shows the last applied value, as
Word's split color buttons do. The host owns saved bytes and
durable storage. Changes do not send document bytes. A save is explicit, and the
host must persist its receipt and acknowledge that receipt before the editor
clears its dirty state:

```js
import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-docs/docx/editor';
import '@aceshooting/lyra-docs/docx/editor.css';

const editor = document.querySelector('lr-docx-editor');
if (!editor) throw new Error('DOCX editor is not mounted');

editor.addEventListener('lr-save', async event => {
  const { receipt } = event.detail;
  await persistDocument(receipt.bytes);
  const acknowledged = editor.acknowledgeSaved(receipt);
  if (!acknowledged.ok) throw new Error(`Save acknowledgement failed: ${acknowledged.code}`);
});

const opened = await editor.open(file);
if (!opened.ok) console.error(opened.code);
```

`save()` and the Save button emit `lr-save` with a receipt containing the saved
bytes and document revision. Persist those bytes first, then pass the same
receipt object to `acknowledgeSaved()`. Only the latest receipt for the current
revision can clear dirty state. There is no background save or per-keystroke
byte payload.

Use `exportBytes({ expectedRevision, signal })` for a preview, download or transformation
that needs the current DOCX bytes without requesting persistence. It returns
`Promise<DocxResult<Uint8Array>>`, emits no `lr-save`, and creates no save receipt.
Export leaves the revision, dirty state and any outstanding Save receipt intact, including
when export fails or is canceled. Both options are optional. Export shares Save's
serialization barrier, so another export or save can return `busy` until it settles.
The returned byte array belongs to the caller. The session exposes the same method.

The `read-only` property is applied when the next document is opened. It stays
fixed for that session; changing the property does not alter an already open
session. Read-only sessions still allow selection, focus, and export.

Scalar formatting values are reported in the session snapshot when the public
engine can derive them. Missing, mixed, or unavailable scalar values are
`null`; color is `null` because the editor derives formatting from
`getSelectionFormatting()`, whose result does not include color. Although
`snapshot().formatting` exposes color, the editor does not consume it for this
contract. `bulletList` and `numberedList` remain booleans from the engine's
`isActive` query, so `false` may include a mixed selection; the API does not
invent a mixed state for lists. The editor does not infer color from the last
action. Paragraph style and font catalogs are read only when requested (for
example, when a picker opens), not on each keystroke. A style action must refer
to a style present in the open document.

The editor ships English defaults. Install `@aceshooting/lyra-translations` at the same
version as `@aceshooting/lyra-ui` to load an editor catalog. For example, this import
registers the French editor messages for elements with an effective locale of `fr`.

```js
import '@aceshooting/lyra-translations/fr/docx-editor.js';
```

Importing the full locale (`@aceshooting/lyra-translations/fr.js`) also registers the
editor family. Applications using a lazy import can load the family after mounting.
Per-instance `.strings` entries take precedence over the registered catalog.

The component's localizable messages include these keys through Lyra's inherited
`strings` property:

```text
docxEditorLabel, docxEditorToolbar, docxEditorNew, docxEditorOpen, docxEditorSave,
docxEditorBold, docxEditorItalic, docxEditorUnderline, docxEditorStrikethrough,
docxEditorSuperscript, docxEditorSubscript, docxEditorClearFormatting,
docxEditorIndentIncrease, docxEditorIndentDecrease, docxEditorLineSpacing,
docxEditorPageBreak, docxEditorZoom, docxEditorZoomFit, docxEditorChart, docxEditorHighlight, docxEditorNoHighlight,
docxEditorCustomColor, docxEditorColor* (DarkRed, Red, Orange, Yellow, LightGreen,
Green, BrightGreen, LightBlue, Turquoise, Blue, DarkBlue, Teal, Purple, Pink, Violet,
DarkYellow, Black, Gray, DarkGray, LightGray), docxEditorUndo,
docxEditorRedo, docxEditorUntitled, docxEditorIdle, docxEditorOpening,
docxEditorReady, docxEditorUnsaved, docxEditorSaving, docxEditorError,
docxEditorErrorTooLarge, docxEditorErrorExternal, docxEditorErrorInvalid,
docxEditorErrorMount, docxEditorErrorEngine, docxEditorErrorFetch,
docxEditorDisconnected, docxEditorShortcut, docxEditorDiscardQuestion,
docxEditorDiscard, docxEditorKeep, docxEditorFormatting,
docxEditorParagraphStyle, docxEditorAlignment, docxEditorAlignLeft,
docxEditorAlignCenter, docxEditorAlignRight, docxEditorAlignJustify,
docxEditorLists, docxEditorBullets, docxEditorNumbering,
docxEditorFontFamily, docxEditorFontSize, docxEditorTextColor,
docxEditorAutomaticColor, docxEditorLink,
docxEditorLinkUrl, docxEditorLinkHint, docxEditorLinkText,
docxEditorApplyLink, docxEditorRemoveLink,
docxEditorTable, docxEditorInsertTable, docxEditorTableRows,
docxEditorTableColumns, docxEditorTableSizeHint, docxEditorTableStale,
docxEditorTableDimensions, docxEditorTableCell, docxEditorTableRowAbove,
docxEditorTableRowBelow, docxEditorTableColumnLeft, docxEditorTableColumnRight,
docxEditorTableDeleteRow, docxEditorTableDeleteColumn, docxEditorTableDelete,
docxEditorImage, docxEditorResizeImage, docxEditorResizeImageWithSize, docxEditorDescribeImage,
docxEditorDeleteImage, docxEditorImageWidth, docxEditorImageHeight,
docxEditorImageRatio, docxEditorImageSizeHint, docxEditorImageTitle,
docxEditorImageDescription, docxEditorImageDescriptionHint,
docxEditorImageStale, docxEditorImageDimensions, docxEditorImageApply,
docxEditorPreviousImage, docxEditorNextImage, docxEditorNoImage,
docxEditorInsertImage, docxEditorReadingImage, docxEditorInsertingImage,
docxEditorImageInserted, docxEditorImageInsertSizeHint,
docxEditorImageInsertRatioUnavailable, docxEditorImageInsertMetadataHint,
docxEditorImageInsertScopeHint, docxEditorImageInsertLimit,
docxEditorImageInsertInvalid, docxEditorImageInsertUnsupported,
docxEditorImageInsertStale, docxEditorImageInsertRefused,
docxEditorCancel, docxEditorFind, docxEditorFindQuery,
docxEditorFindSubmit, docxEditorMatchCase, docxEditorWholeWord,
docxEditorFindCount, docxEditorFindSelectMatch, docxEditorFindTruncated, docxEditorPrevious,
docxEditorNext, docxEditorReplacement, docxEditorReplace,
docxEditorReplaced, docxEditorEditUnavailable,
docxEditorCommands, docxEditorCommand*, docxEditorReason*,
docxEditorFindCurrent, docxEditorFindResults, docxEditorFindMatch, docxEditorReplaceAdvance,
docxEditorOutline, docxEditorOutlineEmpty, docxEditorOutlineHeading,
docxEditorChecks, docxEditorChecksScope, docxEditorChecksEmpty, docxEditorCheck*,
docxEditorCapability*, docxEditorQueryTruncated, docxEditorRefresh, docxEditorClosePanel,
docxEditorPanelRefreshHint, docxEditorReview*, docxEditorTableFormat*, docxEditorTableHeader*,
docxEditorTableVertical, docxEditorTableTop, docxEditorTableMiddle, docxEditorTableBottom,
docxEditorTableShading, docxEditorTableClearShading, docxEditorTableWidth*, docxEditorTableBorder*,
docxEditorTableApplyAlignment, docxEditorTableApplyShading, docxEditorTableApplyWidth, docxEditorTableApplyBorders,
docxEditorReplaceImage, docxEditorReplacingImage, docxEditorImageReplaced, docxEditorReplaceImageHint,
docxEditorReplaceImageStale, docxEditorReplaceImageRefused
```

Press **Alt+F10** to move focus from the document to the toolbar. The arrow keys
move between enabled formatting controls (with RTL-aware direction); **Home**
and **End** move to the first and last control. While no formatting control is enabled, Alt+F10
moves to the first enabled file button, else to the first navigation button. **Escape** closes an
open tooltip, panel, picker list or the command palette first; the next Escape closes the dirty
replacement prompt or returns focus from the toolbar to the document. Holding Escape, or pressing it
with a modifier, closes neither the prompt nor the toolbar behind a popup. Dismissing the native
Open picker returns lost focus to the Open button, else to another file button or the command button.

The table controls insert a rectangular table with a default of 2 rows and 2
columns. Both dimensions accept whole numbers from 1 to 20. When a table cell
is selected, contextual buttons insert a row above/below or a column left/right,
or delete the current row, column or table. Displayed row and column coordinates
start at one; the session snapshot uses zero-based coordinates. Contextual
availability is advisory: unsupported table topology can still be refused on
execution, with the localized editing message.

The insertion dialog retains its original selection. Changing the document or
selection invalidates that intent: close the dialog and reopen it at the desired
caret. Cancel and Escape return to the insert trigger; successful insertion
returns to the document, unless focus has moved elsewhere during closing.
Composition keystrokes remain native. The table controls and native engine table
insertion labels use the current scoped strings without replacing the mount.
Table parts include `table-tools`, `table-insert-popover`, `table-insert-trigger`,
`table-fields`, `table-rows`, `table-columns`, `table-hint`,
`table-dialog-actions`, `table-insert-apply`, `table-insert-cancel`,
`table-context`, `table-actions`, and `table-button`.

**Insert image** opens a local file picker at the original supported paragraph
caret, including bounded styled paragraphs and plain table-cell boundaries. Choose
a PNG, JPEG, or single-frame GIF of up to 4 MiB. A JPEG's APP1
camera metadata (EXIF and XMP, which can include location) is removed before
insertion; EXIF orientation is therefore not applied. The file name and declared file type do not
supply image metadata or establish its format. The dialog offers width and
height in points, the original aspect ratio, and optional title and description.
Defaults use encoded dimensions at 96 pixels per inch, scaled proportionally
to keep both dimensions between 1 and 1440 points. If that ratio cannot fit,
enter both sizes independently. Dimensions retain full precision. Title and
description start empty; description supports ordinary line breaks.

The picker, read and draft retain one original caret. Cancel, Escape, changed
selection, replacement and disconnect discard pending drafts; a late file read
cannot retarget insertion. Insert closes the dialog immediately, while insertion
activity disables editing, navigation and save. There is no post-dispatch Cancel
button. A refusal requires a new caret/file intent. Successful insertion adds
one undo unit. Imported documents must satisfy the bounded insertion profile;
availability before selecting a file is advisory.

**Previous image** and **Next image** select eligible body images in document
order, wrapping at either end. From a text caret, Next selects the first and
Previous the last. These navigation controls are available in ready documents,
including read-only documents, and report when no image is available for the
tools. Navigation changes selection without changing document content or history;
selecting the sole already selected target is unchanged. Use **Alt+F10** and the
toolbar's arrow keys to reach them without a pointer.

**Replace image** opens a local PNG/JPEG/static-GIF picker for the selected
eligible picture. It replaces only the encoded raster: layout dimensions, inner
shape dimensions, title, and description remain unchanged. The picker retains
the original image, revision and selection lease. A changed or disconnected
document refuses a late result; successful replacement adds one undo unit.

Word bar, column, line and area charts are painted from the document's own cached
values with Lyra's `<lr-lite-chart>`, in Office's default series colors, over the engine's
chart placeholder (`[part="chart"]`, with `data-chart-type`). The painting follows scroll
and zoom, is decorative (inert and hidden from assistive technology, like the placeholder
it covers), and never edits the chart: chart parts are preserved on save. Pie, scatter,
and other chart kinds keep the placeholder. At most 32 charts, 16 series and 500 points
per chart are read; chart parts over 2 MiB are not painted.

Selecting an editable image paints a frame with eight resize handles over it. Drag a
corner to scale proportionally or an edge to change one axis; hold Shift to invert that
choice. The live size is shown while dragging, Escape or a lost pointer cancels, and
release commits one undoable resize through the same bounded 1–1440 pt path as the
dialog. Read-only documents and unsupported images show no handles.

Selected image context adds **Resize image**, **Image description**, and **Delete
image** icon controls. Resize and Description open separate dialogs with one Apply
and Cancel each. Dimensions start from the actual committed values in points;
the initial aspect-ratio option uses the captured original dimensions when either
axis changes. Turn it off to edit the axes independently. Description reads the
complete bounded title and multiline description only when its dialog opens;
empty fields clear existing text. Neither field supplies the control's accessible
name.

Each dialog retains its original image selection. Changing the document or
selection disables Apply; close and reopen the dialog after selecting the desired
image. Cancel and Escape return to that dialog's trigger. Successful Apply returns
to the document unless focus moved elsewhere during closing. An unchanged Apply
closes without adding a revision, dirty transition, or history entry. Context and
availability are advisory; unsupported canonical content can still be refused on
Apply. The exact scope and limits are in **Selected existing image actions** below.

### Events

| Event | Detail and behavior |
| --- | --- |
| `lr-new-request`, `lr-open-request` | Cancelable; `{ source, currentRevision }` for New or Open from the toolbar or command palette. `source` is `'toolbar'` or `'command-palette'`. Fires before the dirty-document prompt or native picker, including for clean documents. |
| `lr-before-open` | Cancelable; `{ kind, currentRevision }` before replacing a document with unsaved content. Call `preventDefault()` to veto a programmatic New or Open. |
| `lr-paint` | `{ revision, pageIndexes }` after painted paragraph indexes are updated. |
| `lr-ready` | `{ revision }` for the opened document. |
| `lr-change` | `{ snapshot }`, where the snapshot may be `null` after disconnect or an aborted open. It never includes document bytes. |
| `lr-selection-change` | `{ selection }` with selection kind and version. |
| `lr-error` | `{ code }`, a normalized refusal without document contents or engine error text; `destroyed` when the session is lost while the editor stays connected. |
| `lr-save` | `{ receipt }`, including the bytes that the host must persist. |

Events raised by the editor's own buttons, fields, pickers, panels and charts stay inside it;
events from icons that the application slots in pass through.

New and Open from the toolbar or command palette first emit their request event. A host can
call `preventDefault()` to show its own template chooser or file picker, then call `open()` or
`newDocument()` when the user chooses. Those public methods do not emit request events, so
they do not recursively invoke the chooser. A listener that replaces the document or disconnects
the editor also prevents the old command from continuing.

Set `file-actions="open save"` to keep only Open and Save in the toolbar, or `file-actions=""`
to hide the whole group. Tokens are separated by whitespace; unknown and repeated tokens are
ignored, and visible controls keep New, Open, Save order. Removing the attribute restores all
three. This controls toolbar visibility; command-palette actions and programmatic methods remain
available. The native file input remains available for an accepted Open request.

Without a canceled request, New and Open show an in-editor confirmation when the current
document has unsaved content. A new blank document starts clean, and an edited document
reduced to one empty page is replaced without asking. Programmatic `newDocument()` and `open()` do not show that
confirmation; use the cancelable `lr-before-open` event to apply a host policy.

The component exposes `snapshot()`, `open(input, options)`, `openUrl(url, options)`,
`newDocument(options)`, `can(action)`, `execute(action, options)`,
`paragraphStyles()`, `fontFamilies()`, `imageDescription()`, `selectImage(direction)`,
`canInsertImage()`, `insertImage(source, options)`, `canReplaceImage()`,
`replaceImage(bytes, options)`, `outline()`, `selectionBlock(options)`, `inspectDocument()`, `review()`,
`selectOutlineItem(id, options)`, `selectDiagnostic(id, options)`,
`selectReviewItem(id, options)`, `readFragment(request)`,
`selectFragmentBlock(id, options)`, `applyEdits(steps, options)`, `find(query, options)`,
`selectMatch(id, options)`, `replaceMatch(id, text, options)`, `save(options)`, `exportBytes(options)`,
`acknowledgeSaved(receipt)`, `openCommands()`, and `focusEditor()`. The editing and search
methods use the same action, result, revision, and bounds contract described
in the session API below. `open()` accepts a `Uint8Array` or `File`;
`newDocument()` opens a blank document. These methods return `DocxResult`
values except `snapshot()`; `open()`, `newDocument()`, `save()`, and `exportBytes()` return
`Promise<DocxResult<...>>`; image insertion and replacement are also asynchronous.
`applyEdits()` returns a `Promise<DocxBatchResult>`; see
[Fragments and edit batches](#fragments-and-edit-batches).

### Loading from a URL

The element never fetches on its own. `openUrl(url, { signal, name })` is an explicit,
opt-in download for hosts that hold a document URL:

```js
const opened = await editor.openUrl('/files/report.docx', { name: 'Report.docx' });
if (!opened.ok) console.error(opened.code);
```

The URL may be relative (resolved against the document's base URL), `https:`, `http:`,
`blob:` or `data:`; other schemes, such as `javascript:` or `file:`, and an `https:` or `http:`
URL that names no host are refused with `invalid-option` before any request. So are options other
than a plain object holding an `AbortSignal` `signal` and a string `name`; refused options leave
a source that is already loading alone. The request uses the owner window's `fetch()` with
same-origin credentials. The response is read with the 16 MiB input ceiling, checked from
`Content-Length` first and again while streaming, with at most 65,536 body chunks; a larger
body is cancelled and refused with `resource-limit`. Network errors, non-OK statuses and
malformed responses return `fetch-failed`. Downloaded bytes then pass the same admission
checks as `open()`, including the dirty-document veto. A newer `open()`, `openUrl()`,
`newDocument()` or a disconnect cancels a pending download, which then settles as
`aborted` without an error; so does aborting `signal`. Failures show the editor's localized
error state and `lr-error`; server responses and network messages are never displayed.
Hosts that need other credentials, headers or caching fetch the bytes themselves and call
`open()`.

Session API users can call `fetchDocxBytes(url, { signal, baseUrl, fetch })` from
`@aceshooting/lyra-docs/docx` for the same bounded download, then pass the bytes to
`session.open({ kind: 'docx', bytes })`. `baseUrl` resolves a relative URL; a page served from its
own custom scheme (`app://host/`) may also fetch URLs on exactly that origin. `fetch` selects
the requesting realm's implementation. `DOCX_REMOTE_LIMITS` reports the byte and chunk
ceilings.

### Styling hooks

The component reserves its `document` slot for its own stable light-DOM mount.
Do not provide content in that slot or move, remove, or reuse the mount. The
engine needs a connected, empty element in the document's light DOM; Shadow DOM
mounts are unsupported. Render `<lr-docx-editor>` itself outside other components'
shadow roots too: there, every open is refused with `invalid-mount` and a message saying so.
The engine also works only in the document that loaded this package. To edit inside an
`<iframe>`, load the package in that frame; an editor moved there from another window's
bundle refuses to open with `invalid-mount`.

Common formatting, alignment, list, insertion and history actions use icons with localized
accessible names and keyboard/hover tooltips. Commands, Outline, Checks, Review and Replace
image form the document-tools group. The replacement action stays present and disabled until
an eligible image is selected. Document tools share the editing tools' control height.

| Property | Attribute | Default | Placement |
| --- | --- | --- | --- |
| `documentToolsPlacement: 'separate' \| 'first-row'` | `document-tools-placement` | `'separate'` | Above the toolbar, or after insertion tools in the first row, in both DOM and keyboard order |
| `toolbarLayout: 'auto' \| 'single-row' \| 'two-rows'` | `toolbar-layout` | `'auto'` | Fit both tool groups on one row when their content fits, force a scrollable row, or keep two rows |
| `density: 'default' \| 'compact'` | `density` | `'default'` | Normal toolbar sizes or compact tools, without shrinking dialog content |
| `fileActions: string` | `file-actions` | `'new open save'` | Visible file controls in the toolbar |
| `toolbarPlacement: 'inline' \| 'layout'` | `toolbar-placement` | `'inline'` | Toolbar and document together, or independently allocated by the editor's parent layout |

These properties reflect to their attributes; removing an attribute restores its default. `readOnly` (`read-only`) and `zoom` also reflect. This editor places the document tools in the first row.

```html
<lr-docx-editor document-tools-placement="first-row"></lr-docx-editor>
```

The default `toolbar-layout="auto"` places both toolbar groups on one row whenever their
content fits the allocated toolbar width. When it does not fit, formatting moves below the
first row and its groups wrap. The decision follows the rendered tools, including density,
font sizes and file-action visibility, instead of a fixed desktop breakpoint.
`toolbar-layout="two-rows"` always separates the groups. `toolbar-layout="single-row"`
keeps them together and scrolls horizontally when needed; keyboard focus reveals offscreen
actions. Contextual image and table actions retain their localized names and tooltips.
The `toolbar-first-row` part exposes the actual first-row container for styling and measurement.
Its allocation follows the toolbar area's width, including in page-wide layout mode.

Use `density="compact"` for smaller toolbar controls and gaps. Dialog fields and panel actions
retain their normal sizes. The following host properties customize tools without overriding
shared theme tokens throughout the editor:

| CSS property | Controls |
| --- | --- |
| `--lr-docx-editor-tool-size` | Toolbar control height and width of icon-only tools |
| `--lr-docx-editor-tool-icon-size` | Toolbar glyph size |
| `--lr-docx-editor-tool-gap` | Space between adjacent tools |
| `--lr-docx-editor-group-gap` | Space separating tool groups |
| `--lr-docx-editor-paragraph-style-inline-size` | Paragraph-style field width |
| `--lr-docx-editor-font-family-inline-size` | Font-family field width |
| `--lr-docx-editor-font-size-inline-size` | Font-size field width |

```html
<lr-docx-editor density="compact" toolbar-layout="auto"
  document-tools-placement="first-row" file-actions="open save"></lr-docx-editor>
```

Set `--lr-docx-editor-tool-border` on the editor to change the resting border color of its
quiet and filled icon tools, including the document tools.

```css
lr-docx-editor {
  --lr-docx-editor-tool-border: transparent;
}
```

Leaving the property unset preserves the inherited button theme. Hover, pressed and focus
feedback remain active. Mixed-state outlines and text actions inside panels or dialogs keep
their own borders.

Replace a toolbar glyph with a decorative SVG or icon assigned to its named slot:

```html
<lr-docx-editor>
  <lr-icon slot="bold-icon" path="M6 4h7a4 4 0 0 1 0 8H6z M6 12h8a4 4 0 0 1 0 8H6z"></lr-icon>
</lr-docx-editor>
```

Icon slots: `new-icon`, `open-icon`, `save-icon`, `commands-icon`, `outline-icon`,
`checks-icon`, `review-icon`, `undo-icon`, `redo-icon`,
`bold-icon`, `italic-icon`, `underline-icon`, `strikethrough-icon`, `superscript-icon`,
`subscript-icon`, `clear-formatting-icon`, `text-color-icon`, `highlight-icon`,
`indent-increase-icon`, `indent-decrease-icon`, `line-spacing-icon`, `page-break-icon`,
`alignment-left-icon`,
`alignment-center-icon`, `alignment-right-icon`, `alignment-justify-icon`,
`list-bullet-icon`, `list-numbered-icon`, `link-icon`, `find-icon`,
`image-insert-icon`, `image-replace-icon`, `table-insert-icon`, `table-format-icon`, `image-previous-icon`, `image-next-icon`,
`image-resize-icon`, `image-description-icon`, `image-delete-icon`,
`table-row-above-icon`, `table-row-below-icon`, `table-column-left-icon`,
`table-column-right-icon`, `table-delete-row-icon`, `table-delete-column-icon`, and
`table-delete-table-icon`.
The editor owns each button's localized name, tooltip, pressed state and action;
slotted icons must not contain focusable or interactive content. History and image
navigation icons mirror with the reading direction; alignment icons remain physical. Import
`@aceshooting/lyra-ui/components/lr-icon.js` when using the icon element separately.

### Page-wide toolbar layout

`toolbar-placement="layout"` makes `toolbar-area` and `workspace` independent items in the
parent's grid or flex layout. This lets the toolbar span the page while the document sits between
host-owned side panels. The editor keeps ownership of its controls, tooltips, retained selection
and document mount. Alt+F10, toolbar navigation, icon slots and the normal event/save contracts
continue to apply.

Set the grid areas and any surrounding borders on the two exposed parts. The editor uses
`display: contents` in this mode. The workspace carries the editor’s accessible name and the
toolbar carries its localized name.

Place the editor and side panels in the document’s light DOM. In this example, the editor
comes first in source order so keyboard users reach its toolbar before the side panels.

```html
<div class="docx-analysis">
  <lr-docx-editor
    id="analysis-editor"
    aria-label="Document editor"
    toolbar-placement="layout"
    document-tools-placement="first-row"
    zoom="fit"
  ></lr-docx-editor>
  <aside class="filters" aria-label="Document filters">
    <h2>Document filters</h2>
    <p>Your application's filter controls go here.</p>
  </aside>
  <aside class="results" aria-label="Document results">
    <h2>Document results</h2>
    <p>Your application's document analysis goes here.</p>
  </aside>
</div>
```

```css
.docx-analysis {
  display: grid;
  grid-template-columns: minmax(0, 14rem) minmax(0, 1fr) minmax(0, 18rem);
  grid-template-areas: "tools tools tools" "filters document results";
  align-items: start;
  gap: var(--lr-space-m);
  min-inline-size: 0;
}
.docx-analysis lr-docx-editor {
  --lr-docx-editor-tool-border: transparent;
}
.docx-analysis lr-docx-editor::part(toolbar-area) { grid-area: tools; }
.docx-analysis lr-docx-editor::part(workspace) { grid-area: document; }
.docx-analysis lr-docx-editor::part(toolbar-first-row) { gap: var(--lr-space-s); }
.docx-analysis .filters { grid-area: filters; min-inline-size: 0; }
.docx-analysis .results { grid-area: results; min-inline-size: 0; }
@media (max-width: 60rem) {
  .docx-analysis {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "tools" "document" "filters" "results";
  }
}
```

```js
import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-docs/docx/editor';
import '@aceshooting/lyra-docs/docx/editor.css';

const editor = document.querySelector('#analysis-editor');
if (!editor) throw new Error('DOCX editor is not mounted');
const opened = await editor.newDocument();
if (!opened.ok) console.error(opened.code);
```

The built-in New and Open controls work in this layout too. Use the existing `lr-save` receipt
handler to persist changes. `zoom="fit"`
follows the document workspace allocation independently of the wider toolbar.

### Document allocation and zoom

Set `--lr-docx-editor-viewport-bg` on the editor to style the scrolling area around the pages, for example `lr-docx-editor { --lr-docx-editor-viewport-bg: transparent; }`. The default is `--lr-color-neutral-fill-quiet`, with a fallback of `#f5f5f5` when the theme is absent. Direct session hosts can set the same property on their mount. The document paper stays white in light and dark themes and preserves authored text colors.

Documents open at 100% scale. The status bar's **Zoom** select (and the reflected
`zoom` property: `fit` or a factor from 0.25 to 4) changes the page scale without
changing the document; `fit` follows the available width, which suits phones. At a
fixed zoom a narrower allocation scrolls horizontally inside the document viewport;
the toolbar and dialogs still adapt to the available width.
The document viewport scrolls within a maximum block size of `30rem`, using
`--lr-size-30rem` when available. Set `--lr-docx-editor-document-max-block-size`
to a valid CSS length on the component to change that allocation. Direct session
hosts can set the same inherited property on their mount. For a component in a bounded
application layout, allocate its block size and set the maximum to `100%`; the toolbar
and status remain outside the scrollable document. Set it to `none` to
let the document grow with its content; image selection still works, while
bringing an offscreen target into view then depends on the host's scroll layout.

| Parts | Purpose |
| --- | --- |
| `base`, `toolbar`, `file-actions`, `format-actions` | Editor surface and toolbar groups |
| `toolbar-area`, `workspace` | Independently placeable toolbar and named document regions in layout mode |
| `toolbar-first-row` | Actual file/history/insertion row, including document tools with first-row placement |
| `new-button`, `open-button`, `save-button`, `format-button`, `file-input` | File and formatting controls; `format-button` identifies its command with `data-command` |
| `confirm`, `discard-button`, `keep-button` | Dirty-document replacement confirmation |
| `editing-tools`, `paragraph-style`, `alignment-actions`, `list-actions`, `edit-button` | Paragraph and text formatting controls; `edit-button` identifies its action with `data-edit` |
| `font-family`, `font-size` | Font controls |
| `text-color`, `text-color-popover`, `text-color-fields`, `text-color-swatches`, `text-color-custom`, `color-auto` | Text color trigger (its bar shows the last applied color), palette, custom picker and Automatic |
| `highlight`, `highlight-popover`, `highlight-fields`, `highlight-swatches`, `highlight-none` | Highlight trigger, Word highlight palette and No highlight |
| `line-spacing`, `line-spacing-popover`, `line-spacing-options`, `line-spacing-option` | Line spacing trigger and multiples (`data-value`) |
| `link-popover`, `link-trigger`, `link-fields`, `link-href`, `link-text`, `link-actions`, `link-apply`, `link-remove`, `link-cancel` | Hyperlink editor and actions |
| `image-insert-trigger`, `image-insert-dialog`, `image-insert-file`, `image-insert-fields`, `image-insert-width`, `image-insert-height`, `image-insert-ratio`, `image-insert-title`, `image-insert-description`, `image-insert-hint`, `image-insert-actions`, `image-insert-apply`, `image-insert-cancel`, `image-insert-status` | Local image picker, original-caret draft, dimensions, metadata, actions and refusal feedback |
| `image-tools`, `image-previous`, `image-next`, `image-navigation-status`, `image-delete` | Image navigation, no-image feedback, and deletion; the resize trigger's name and tooltip carry the selected dimensions |
| `image-frame`, `image-handle`, `image-size` | Selected-image frame, pointer resize handles (`data-handle`), and the live size while dragging |
| `image-resize-popover`, `image-resize-trigger`, `image-resize-fields`, `image-width`, `image-height`, `image-ratio`, `image-resize-hint`, `image-resize-actions`, `image-resize-apply`, `image-resize-cancel` | Image dimensions dialog and original aspect-ratio option |
| `image-description-popover`, `image-description-trigger`, `image-description-fields`, `image-title`, `image-description`, `image-description-hint`, `image-description-actions`, `image-description-apply`, `image-description-cancel` | Bounded title and multiline description dialog |
| `find-toggle`, `find`, `find-query`, `find-match-case`, `find-whole-word`, `find-submit`, `find-count`, `find-previous`, `find-next`, `find-replace`, `find-replace-button` | Demand-driven find and replace-one controls |
| `commands-button`, `command-palette` | Command discovery trigger and searchable palette |
| `navigation-tools` | Compact document-tools group above the editing toolbar by default, or after insertion controls with first-row placement |
| `find-results`, `find-match`, `find-current` | Clickable bounded excerpts and current result |
| `document-panel-toggle`, `document-panel`, `document-panel-header`, `document-panel-heading`, `document-panel-refresh`, `document-panel-close`, `document-panel-content`, `document-panel-limit` | Outline, checks and review panel controls |
| `outline-toggle`, `checks-toggle`, `review-toggle` | Individual document-panel buttons; each also retains `document-panel-toggle` |
| `outline-items`, `document-target`, `inspection-scope`, `inspection-capabilities`, `inspection-items`, `diagnostic-target` | Heading and diagnostic navigation |
| `review-draft`, `review-author`, `review-text`, `review-submit`, `review-track`, `review-items`, `review-item-text`, `review-target`, `review-actions`, `review-reply`, `review-reply-cancel`, `review-decision`, `review-unsupported` | Review drafts, copied items and actions |
| `table-format-trigger`, `table-format-popover`, `table-format-fields`, `table-format-actions`, `table-header-on`, `table-header-off`, `table-vertical`, `table-alignment-apply`, `table-shading`, `table-shading-apply`, `table-shading-clear`, `table-width`, `table-width-apply`, `table-border-target`, `table-border-style`, `table-border-width`, `table-border-color`, `table-border-apply` | Explicit table and cell formatting |
| `image-replace-trigger`, `image-replace-file`, `image-replace-status` | Local image replacement picker and feedback |
| `document`, `chart` | Scrollable document surface and each chart painted from its cached values |
| `error`, `edit-error`, `status`, `filename`, `state`, `zoom` | Load/save or edit error, file name, editor state, and the page zoom select |

Import `@aceshooting/lyra-docs/docx/editor.css` to style engine content. It is
not injected into the page by the element.

## Session API

Use `createDocxSession` when the host needs to control its own UI. It claims one
connected, empty light-DOM mount for one session. The mount remains exclusively
owned until `destroy()`; removing or moving it destroys the session. Destruction
is terminal.

```ts
import { createDocxSession } from '@aceshooting/lyra-docs/docx';
import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-docs/docx/editor.css';

const mount = document.querySelector<HTMLElement>('#docx-mount');
if (!mount) throw new Error('DOCX mount is not present');

const created = createDocxSession({ mount });
if (!created.ok) throw new Error(`Could not create session: ${created.code}`);
const session = created.value;

try {
  const opened = await session.open({ kind: 'docx', bytes });
  if (!opened.ok) throw new Error(`Could not open document: ${opened.code}`);

  const saved = await session.save();
  if (!saved.ok) throw new Error(`Could not save document: ${saved.code}`);
  await persistDocument(saved.value.bytes);
  const acknowledged = session.acknowledgeSaved(saved.value);
  if (!acknowledged.ok) throw new Error(`Save acknowledgement failed: ${acknowledged.code}`);
} finally {
  session.destroy();
}
```

The session reports immutable state through `snapshot()` and `subscribe()`.
`open()` accepts a blank source or DOCX bytes. `can()` reports whether a
`DocxAction` is available; `await execute()` runs one string command or one parameterized
edit action and returns its result after required engine modules are ready.
Always await the returned promise before reading `ok` or issuing a dependent action.
A changed document, selection or command owner during preparation refuses the edit. `DocxCommand` is
`bold | italic | underline | strikethrough | superscript | subscript | undo | redo`;
parameterized actions are:

```ts
type DocxEdit =
  | { type: 'paragraph-style'; styleId: string }
  | { type: 'alignment'; value: 'left' | 'center' | 'right' | 'justify' }
  | { type: 'toggle-list'; kind: 'bullet' | 'numbered' }
  | { type: 'font-family'; family: string }
  | { type: 'font-size'; points: number }
  | { type: 'text-color'; color: string }
  | { type: 'highlight'; color: DocxHighlight } // Word names, e.g. 'yellow', 'darkCyan', or 'none'
  | { type: 'indent'; direction: 'increase' | 'decrease' }
  | { type: 'line-spacing'; multiple: number } // 1–5 in 0.05 steps
  | { type: 'clear-formatting' }
  | { type: 'page-break' }
  | { type: 'link'; href: string; text?: string }
  | { type: 'remove-link' }
  | DocxTableAction
  | { type: 'resize-image'; widthPoints: number; heightPoints: number }
  | { type: 'image-description'; title: string; description: string }
  | { type: 'delete-image' };
type DocxAction = DocxCommand | DocxEdit | DocxReviewAction;
interface DocxFormatting {
  readonly paragraphStyleId: string | null;
  readonly alignment: 'left' | 'center' | 'right' | 'justify' | null;
  readonly fontFamily: string | null;
  readonly fontSizePoints: number | null;
  readonly color: string | null;
  readonly bulletList: boolean;
  readonly numberedList: boolean;
}
```

The cached `snapshot()` includes immutable `formatting: DocxFormatting`.
Scalar fields are `null` when absent, mixed, or not derivable; the boolean list
fields come from `isActive`, where `false` can include a mixed selection.
`paragraphStyles()` returns `DocxResult<DocxParagraphStyles>` with
`{ items: { id, label, outlineLevel }[], truncated }`; `outlineLevel` is 1–9 or `null`,
resolved from the document's style and its bounded inheritance chain using the same
heading rules as fragment reads. Explicit body-text metadata suppresses an inherited
heading level. Without explicit outline metadata, the exact English names `Heading 1`
through `Heading 9` supply a fallback before following the parent style. Localized or
custom styles can declare outline metadata or inherit it; hosts can read the resolved
level instead of interpreting display labels. `fontFamilies()` returns
`DocxResult<DocxFontFamilies>` with `{ items: string[], truncated }`. Both are
on-demand. Search methods are:

```ts
find(query: string, options?: {
  matchCase?: boolean;
  wholeWord?: boolean;
  limit?: number;
}): DocxResult<DocxSearchResults>;
selectMatch(id: string, options?: { expectedRevision?: DocxRevision }): DocxResult<void>;
replaceMatch(
  id: string,
  text: string,
  options?: { expectedRevision?: DocxRevision },
): DocxResult<DocxRevision>;
```

Find returns at most 100 revision-scoped rows `{ id, text, before, after }`,
with at most 48 code units of context per side, plus the revision and a
`truncated` flag. Search uses literal text, not regular expressions; a later
query or committed edit invalidates earlier match ids. `selectMatch()` moves
to a result without dirtying the document. `replaceMatch()` replaces one
result as one undoable edit. Replace-all is not supported. Catalog enumeration
and search are demand-driven and do not run for ordinary typing.

`can()` temporarily reports `busy` for formatting/history actions while native input settles;
this prevents capability reads from committing queued typing. It otherwise validates the actual proposed edit, including that a paragraph style
exists in the current document and that a link meets the safe URL policy.
Links may target HTTP(S) without credentials, `mailto:`, or a same-document fragment, and
destinations are never fetched. Admission polices relationship targets only: a `HYPERLINK` field-code target is
not refused by this package, and the engine renders schemes other than HTTP(S), `mailto:`, `tel:` and `ftp:` inert. Family names are limited to 64
Unicode code points; font size is 1–1638 points in half-point steps; colors
are `#RRGGBB` or `auto`; style ids are limited to 128 code units; link URLs to
2048 and link/replacement text to 4096 code units. Catalogs cap at 256 styles
and 128 font choices. Search queries are 1–256 code units, and returned
matches are capped at 100. Invalid or over-limit arguments are refused before
calling the engine. Link destinations, link text, and replacement text must
contain valid XML 1.0 characters. TAB, LF, and CR are accepted; forbidden
control characters, U+FFFE/U+FFFF, and unpaired UTF-16 surrogates are refused
before the document changes.

### Outline, body checks, and review

Both the session and component provide these on-demand queries and navigation methods:

```ts
const outline = editor.outline();
if (outline.ok && outline.value.items[0]) {
  editor.selectOutlineItem(outline.value.items[0].id, {
    expectedRevision: outline.value.revision,
  });
}
const checks = editor.inspectDocument();
const review = editor.review();
```

Results are copied and revision-scoped. A new query replaces that query's previous
identifiers; any content edit invalidates them. `selectDiagnostic(locationId, options)`
and `selectReviewItem(id, options)` use the same optional `expectedRevision` guard.
Navigation does not edit or dirty the document. Queries neither save nor fetch,
and refuse `busy` or `composing` while native input cannot be inspected safely.
Read-only sessions may read reports and navigate.

`outline()` returns `{ revision, items, truncated }`, with at most 512 body headings.
Each item has `id`, `blockIndex`, `level` (1–9), `text` (at most 256 UTF-16 code units), and
`textTruncated`. The supported profile resolves direct outline levels and bounded
paragraph-style inheritance; it does not infer headings from font size or bold text.
Headings in cells, other stories, hidden content or complex revision/field structures
are outside this profile.

`selectionBlock({ expectedRevision })` returns `DocxResult<DocxSelectionBlock>` with
`{ revision, index }`. The optional revision guard can bind it to a previous outline or
fragment report. `index` is the zero-based top-level body element ordinal used by
`readFragment()`, or `null` when there is no mapped body selection. A text range follows
its semantic head, including a backward range; a selection within a table maps to the
outermost body table; a drawing selection maps to its host paragraph. Moving focus to a host control does not discard the semantic
selection. This query reads document state without scrolling, editing or saving.

A host can listen for `lr-selection-change`, schedule one read after synchronous
selection notifications settle, and use the last outline item whose `blockIndex` is at
or before the current block. Retry after a transient `busy` refusal: programmatic
navigation may emit the event before releasing its operation. Read a fresh outline after a content
revision changes. A truncated outline cannot reliably identify a section beyond its
reported headings. No heading is selected before the first heading or for a null index.
The query has the same readiness, composing, busy and stale-revision refusals as the other
document inspection methods.

`inspectDocument()` returns `{ revision, scope: 'body', diagnostics, capabilities,
truncated }`, with at most 256 diagnostics. Rules are `heading-level-skipped`,
`image-description-missing`, `table-header-missing`, and `unsupported-content`.
`heading-level-skipped` compares each heading with the previous body heading; the first may
use any level.
A diagnostic has copied substitution `data` and a nullable `locationId`; a null
location must not be presented as a navigable target. Inspection bounds include
128 canonical parts, 20,000 nodes, depth 64, 64 attributes per element, one million
text/attribute code units. Exhausting a traversal bound refuses the query;
exhausting a result count sets `truncated`. The table-header check qualifies at
most 4,000 cells per table; larger or complex tables produce an
`unsupported-content` coverage limitation. It checks the first row's repeating-header
flag, not the table's complete accessible semantics.

Capability rows identify `body-headings`, `inline-image-descriptions`, and
`simple-table-headers`, with inspected `count` and `refused` indicators. Their
`preserved`, `renderable`, and `editable` fields are **`unverified`**: these queries
perform no round trip, rendering qualification or editing preflight. Counts do
not establish those capabilities or overall document accessibility.

`review()` returns `{ revision, items, truncated, hasUnsupported, trackingSupported,
enabled, author }`. At most 100 copied rows expose an opaque `id`, `kind`, text,
author, optional date/thread/resolved metadata, `readOnly`, `orphaned`, and
`navigable`. Row text is clipped to 4,096 UTF-16 code units, author to 128, and
date to 64; these display fields do not divide a surrogate pair. Derivation scans
at most 64 relevant parts, 30,000 nodes, depth 64, and one million text/attribute
code units. An exceeded traversal bound returns an empty, truncated report with
unsupported content indicated. Derivation keeps at most 1,000 review records;
excess records or more than 100 copied rows set `truncated`. Internal drawing,
XML and engine objects are never returned. Use `navigable` before offering a
location action and
`readOnly` before offering mutation controls.

Review edits use `execute()` and its existing revision/retained-selection options:

```ts
const report = editor.review();
if (report.ok) {
  const comment = report.value.items.find(item => item.kind === 'comment' && !item.readOnly);
  if (comment) await editor.execute({ type: 'review-decision', id: comment.id, decision: 'resolve' }, {
    expectedRevision: report.value.revision,
  });
}
// Refresh review() before another action that uses a review item id.
```

Use `{ type: 'add-comment', text, author }` for the current or retained selection,
`{ type: 'reply-comment', id, text, author }` for a current comment id, and
`{ type: 'track-changes', enabled, author }` to change tracking mode.
Authors are explicit, nonblank XML text of at most 128 UTF-16 code units; comment
text is nonblank XML text of at most 4,096. Neither is inferred from account data.
Comments support `resolve`, `reopen`, and `delete`; eligible text revisions support
`accept` and `reject`. Each committed content edit is undoable. Changing tracking
mode alone is session state, not a document edit.

Tracked acceptance/rejection is limited to uniquely addressed, unnested insertion
or deletion wrappers within one ordinary body paragraph. Moves, formatting and
paragraph-mark revisions, nested/ambiguous revisions, and revisions in other stories
remain `readOnly`; they are not silently accepted or discarded. Enabling tracking
also requires the report's bounded simple-body profile. This contract does not
qualify every native engine gesture or promise full Word review interoperability.

### Fragments and edit batches

These operations let an agent read and change a document in bounded pieces, without
complete document XML or engine snapshots in its context.

```ts
let fragment = session.readFragment({ maxBlocks: 16 });
while (fragment.ok) {
  for (const block of fragment.value.blocks) console.log(block.index, block.kind, block.text);
  if (fragment.value.next === null) break;
  fragment = session.readFragment({ start: fragment.value.next, maxBlocks: 16 });
}

const slice = session.readFragment({ start: 0, maxBlocks: 4 });
if (slice.ok) {
  const [title, intro] = slice.value.blocks;
  const result = await session.applyEdits([
    { edit: { type: 'paragraph-style', styleId: 'Heading1' }, target: title.id! },
    { edit: { type: 'alignment', value: 'justify' }, target: intro.id! },
  ], { expectedRevision: slice.value.revision });
  if (!result.ok) console.warn(`Step ${result.step ?? 'none'} refused: ${result.code}`);
}
```

`readFragment(request)` returns `{ revision, start, blockCount, next, truncated, blocks }`
for a contiguous slice of the body's top-level blocks. Start at a block index (`start`,
default 0) or at an `outlineItemId` from the latest `outline()`, never both, and pass an
optional `expectedRevision`. Only the requested blocks are visited; a start equal to
`blockCount` returns an empty slice and a larger one is refused. Each block has `index`,
`kind` (`paragraph`, `table` or `other`), the paragraph's direct `styleId`, a
`headingLevel` (1–9 from a direct or inherited outline level or a `heading N` style;
otherwise, or when the style chain is ambiguous, `null`), plain `text` and
`textTruncated`. Text joins runs, renders tabs and breaks as `\t` and `\n`, separates
table cells with tabs, rows with line breaks and a cell's paragraphs with spaces, and
omits deleted revision text and field instructions.

| Fragment bound | Limit |
| --- | ---: |
| Blocks per request (`maxBlocks`) | 1–64, default 16 |
| Text per request (`maxText`, UTF-16 code units) | 1–32,768, default 8,192 |
| Text per block | 4,096 |
| XML nodes visited per request | 20,000 |
| Top-level body blocks | 20,000 (more refuses `resource-limit`) |
| Block ids retained per revision | 4,096 |

Clipping never divides a surrogate pair and sets `truncated`. When the request's text
budget or node budget runs out, the slice ends at that block and `next` continues from the
following one, so a very large block never blocks progress. `id` is present only for
paragraphs; it is valid until the next content edit, can be passed to
`selectFragmentBlock(id, options)` to move the caret to the paragraph start without
editing, and can target a batch step. Reading more than 4,096 ids at one revision discards
earlier ones. Reads are refused with `busy` or `composing` while native input cannot be
inspected safely; read-only sessions may read and navigate.

`applyEdits(steps, { expectedRevision })` applies 1–32 ordered formatting steps, or one
body-block move, at the required revision as one change. A formatting step is `{ edit }`
or `{ edit, target }`:

```ts
type DocxParagraphEdit =
  | { type: 'paragraph-style'; styleId: string }
  | { type: 'alignment'; value: 'left' | 'center' | 'right' | 'justify' }
  | { type: 'line-spacing'; multiple: number };
type DocxBatchEdit =
  | DocxParagraphEdit
  | { type: 'move-blocks'; start: number; end: number; before: number }
  | 'bold' | 'italic' | 'underline' | 'strikethrough' | 'superscript' | 'subscript'
  | { type: 'font-family'; family: string }
  | { type: 'font-size'; points: number }
  | { type: 'text-color'; color: string }
  | { type: 'highlight'; color: DocxHighlight }
  | { type: 'clear-formatting' };
```

A targeted step moves the caret to the start of a paragraph block id read at the expected
revision, so it accepts only paragraph edits. An untargeted formatting step formats the
selection as the previous steps left it, which is the host's selection when no step is
targeted. Formatting edits have the same limits as `execute()`. Lists, indentation, links, page breaks, tables,
images, review actions and history commands are not batch steps; they remain single
`execute()` actions.

For a structural move, pass one untargeted step:

```js
const fragment = editor.readFragment({ maxBlocks: 8 });
if (fragment.ok && fragment.value.blockCount >= 4) {
  await editor.applyEdits([
    { edit: { type: 'move-blocks', start: 0, end: 2, before: 4 } },
  ], { expectedRevision: fragment.value.revision });
}
```

The source interval includes `start` and excludes `end`; `before` refers to the original
document order, before removing the source. All three are integer body-element ordinals
from the same revision. `before: blockCount` appends before the final section properties,
which cannot themselves be moved, or at the document end when no such properties exist.
A destination at either end of the source interval is a no-op: revision, dirty state, save
receipt and undo/redo history stay unchanged. A destination strictly inside it is refused.
A move cannot carry `target` or share a batch with another move or formatting step. Rich
runs, tables and numbering references remain attached to their blocks. Supported Word
comment, bookmark, move, permission and custom-XML ranges and complex fields must remain
intact. Moves that would split those ranges or fields, leave a table as the last body block,
move a locked content control, or encounter unsupported section properties
are refused before writing. A nontrivial move also requires editing mode: turn off Track
Changes first, or the move returns `unsupported`. One undo reverses the move while retaining earlier history.
The document stays mounted; text selection follows stable paragraph identities and the
viewport keeps its scroll offset subject to the browser's layout bounds.

The whole batch is validated before anything runs: shapes and limits, targets, and
paragraph style membership. Native input is then settled and every engine feature is
prepared; a change during that time refuses the batch with `stale-revision`. Formatting
writes then run synchronously inside one engine history group; a structural move commits
one native transaction. No input can interleave with those writes. On
success the result is `{ ok: true, value: revision }` with exactly one new revision, and one
undo normally reverts the whole batch; a batch that changes nothing returns the unchanged
revision. A refusal is `{ ok: false, code, step }`, where `step` is the zero-based index of
the failing step, or `null` when the batch as a whole was refused. If the engine refuses a
formatting step after earlier steps wrote, those writes are undone and the package is compared with a
structural digest taken before the batch; the document, revision, dirty state and save
receipt are then unchanged, while earlier ids and search results are invalidated and the
selection version advances. If the revert cannot be verified, the session fails closed with
`engine-failed` instead of exposing a partially edited document. The formatting digest visits at most
300,000 XML nodes (`DOCX_BATCH_LIMITS.fingerprintNodes`); a larger package refuses the batch
with `resource-limit` before writing. Because the revision is required, a retried batch
after a success is refused with `stale-revision` rather than applied twice. A targeted
batch restores the caret it moved; a retained host selection is released. Batches are
refused in read-only sessions. `DOCX_FRAGMENT_LIMITS` and `DOCX_BATCH_LIMITS` export these
bounds. A block move validates the body and commits one immutable part replacement; it
verifies the resulting native revision and part identity. A failure after that commit
fails closed with `engine-failed`, so a refused move cannot remain available in redo history.

Use `retainSelection()` when host controls need to preserve an editor selection
while focus moves outside the document surface. `focus()` returns focus to the
editing surface. `save()` returns bytes and a receipt; the session never writes
to storage on its own. Always destroy the session when finished.

### Annotating painted paragraphs

When the body can be inspected, each painted fragment of a top-level body paragraph
carries `data-lr-block-index`, the zero-based `index` returned by `readFragment()`
at the current revision. The attribute is omitted if the body exceeds the inspection
bound or its paragraph identities are ambiguous. Several fragments can share an index
when a paragraph spans pages. Duplicate paragraphs keep
distinct indexes even when their text is identical. Tables and other top-level blocks
occupy an index. Paragraphs inside tables, headers, footers and other stories have no
body paragraph index.

Listen for `lr-paint` on the editor. Its `DocxPaintDetail` contains the current
`revision` and sorted, zero-based `pageIndexes` for pages that have been painted,
repainted or evicted. The event is coalesced per animation frame and fires after
the paragraph attributes are available. Virtual pages contribute fragments only
while materialized. Replace retained ranges on paint, discard them on document
replacement, and resolve annotation targets against the new revision after an edit
can shift indexes. The editor never scrolls pages into view to produce annotations.

For an annotation within plain text, gather the actual painted text nodes for the
chosen block. This example highlights the first occurrence of a word in the paragraph
at body block index 1, including a word split across styled runs. It waits for a
complete matching text projection and leaves the editor selection alone.

```js
function wordRanges(editor, block, word) {
  if (block?.kind !== 'paragraph' || block.textTruncated) return [];
  const start = block.text.indexOf(word);
  if (start < 0 || !word.length) return [];
  const nodes = [];
  for (const fragment of editor.querySelectorAll(`[data-lr-block-index="${block.index}"]`)) {
    const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) nodes.push(walker.currentNode);
  }
  if (nodes.map(node => node.data).join('') !== block.text) return [];
  const ranges = [];
  let offset = 0;
  for (const node of nodes) {
    const from = Math.max(0, start - offset);
    const to = Math.min(node.length, start + word.length - offset);
    if (from < to) {
      const range = node.ownerDocument.createRange();
      range.setStart(node, from);
      range.setEnd(node, to);
      ranges.push(range);
    }
    offset += node.length;
  }
  return ranges;
}

let cached;
editor.addEventListener('lr-paint', ({ detail: { revision } }) => {
  if (cached?.revision.documentId !== revision.documentId || cached.revision.value !== revision.value) {
    const result = editor.readFragment({ start: 1, maxBlocks: 1, expectedRevision: revision });
    cached = result.ok ? result.value : undefined;
  }
  CSS.highlights.set('annotated-word', new Highlight(...wordRanges(editor, cached?.blocks[0], 'example')));
});
```

Style the highlight with `::highlight(annotated-word)`. Both the plain fragment
string and DOM text node offsets use UTF-16 code units. Layout run positions can
count graphemes, and drawings, tabs, field results and revision display can change
the visible text. A block index identifies the paragraph even when the text
representations differ. The package does not expose a general offset conversion for
those projections.

## Input and format limits

Admission checks run before DOCX bytes reach the document engine. Files beyond
any of these bounds are refused:

| Resource | Limit |
| --- | ---: |
| Input archive | 16 MiB (the largest package a save produces) |
| ZIP entries | 2,048 |
| Expanded size per entry | 16 MiB |
| Expanded archive total | 64 MiB |
| XML part | 16 MiB |
| XML nodes across the archive | 250,000 |
| XML nesting depth | 128 |
| Individual image | 4 MiB |
| Image width or height | 8,192 pixels |
| Pixels in one image | 16 million |
| Unique images | 256 |
| Pixels across unique images | 64 million |

The XML-node ceiling is lower than earlier editor releases; documents above 250,000 nodes now
return `resource-limit` before opening. The DOCX viewer uses the same package ceilings.

XML must be valid UTF-8. Only stored or deflated, unencrypted, non-ZIP64 DOCX
archives are accepted; an Info-ZIP Unicode path field must spell the entry name.
The parser rejects DTDs, processing instructions (except Office's inert `mso-*`
instructions in custom XML parts), `altChunk`, and ActiveX controls. OLE objects
and chart packages are kept as opaque parts. Embedded fonts are kept, and the engine
loads them through the browser's font loader under a private alias, never under the
document's family names. External
relationships are admitted only when the engine never fetches them: hyperlinks
(HTTP(S) without credentials, `mailto:`, fragments), the Word template a document
was created from, and linked pictures, which render as placeholders. Other
external targets are refused.

Every PNG, GIF or JPEG under `word/`, and every picture the document references,
must be a well-formed static image within the pixel limits (trailing bytes after
the end marker are tolerated). Referenced Windows metafiles (EMF, WMF and their
compressed forms) are kept and painted as placeholders; referenced SVG must pass
the XML checks, have an `<svg>` root in the SVG namespace, contain no HTML elements and refer
only to its own `#fragment` content; other formats that browsers would
sniff and decode (WebP, BMP, TIFF) are refused. Unreferenced package metadata,
such as the Word thumbnail, is never decoded.

The engine preservation corpus verifies that selected unknown OPC parts remain
byte-identical through edit, save, and reopen. That result applies to the tested
corpus only; it does not establish general preservation of arbitrary DOCX
extensions or compatibility with desktop word processors.

### Simple table actions

The session and element `execute()` APIs accept `insert-table` with integer
`rows` and `columns` from 1 to 20, `insert-table-row` with `where: 'above' | 'below'`,
`insert-table-column` with `where: 'left' | 'right'`, and `delete-table-row`,
`delete-table-column`, or `delete-table`. Each successful change is one undoable
engine command. The Lyra toolbar exposes these actions through the insertion
dialog and contextual table controls described above.

Lyra table commands require a collapsed body caret. New tables require a caret outside
an existing table. Row, column, and whole-table deletion operate only on ordinary
rectangular, unnested tables. Merge markers, nested tables, structural wrappers,
ambiguous structures, non-body selections, and cell rectangles are refused.
Growth is limited to 20 rows, 20 columns, and 400 cells; larger imported simple
tables may be reduced within the bounded inspection limits.

The **Format table** panel and `execute()` also expose:

| Action | Scope and values |
| --- | --- |
| `table-header-row` | `enabled: true` repeats the first row; `false` clears repeated-header flags. |
| `table-cell-alignment` | Current cell, `value`: `top`, `center`, or `bottom`. |
| `table-cell-shading` | Current cell, `color: '#RRGGBB'` or `null` to clear direct shading. |
| `table-cell-borders` | Current cell edges: `target` is `all`, `outside`, `inside`, `top`, `bottom`, `left`, or `right`. `style: 'none'` explicitly disables the selected border; otherwise supply `single`, `dashed`, `dotted`, `double`, `triple`, or `thick`, `widthPoints` (0.25–12 in eighth-point steps), and `color` (`#RRGGBB` or `auto`). `inside` has no edges for a collapsed single-cell caret. |
| `table-width` | `widthPoints` (15–1440 in twentieth-point steps), at least 15 per column; sets the total table width and distributes columns equally to the nearest twentieth of a point. |

These actions retain the original table selection and qualify the canonical
simple topology before dispatch. Identical committed formatting is a no-op;
a real change is one undo unit. Cell rectangles, merges and nested tables remain
unsupported. Table width intentionally replaces unequal column widths.

These bounds and simple-topology checks apply to the session/element actions and
Lyra toolbar controls. Core-owned table insertion furniture and native resize
gestures execute through the engine's own route and do not pass through these
Lyra guards. Their localized labels do not extend this qualification to those
mutations. The editor does not promise document-wide authoring bounds; native
gesture integration remains an open qualification requirement.

`snapshot().table` contains copied `rows`, `columns`, and zero-based `rowIndex` and
`columnIndex`, or `null` when the rendered selection context is unavailable. It
is advisory: neither a non-null context nor an enabled `can(tableAction)` proves
that canonical topology permits execution. Table availability reads are pure and
do not scan document trees. Execution performs the bounded canonical check and
can return `unsupported` or `resource-limit` even when `can()` reports enabled.
The target-table traversal has explicit limits; a cold engine ancestry index may
also traverse the admitted document body.

An explicit table command settles previously queued native text before checking
its final revision and selection guard. Thus a stale table request can return
`stale-revision` after a prior user typing change commits; the table is unchanged.
Invalid action fields are rejected before settlement. Retained selection leases
invalidated by that typing change return `stale-selection`. Reentrant edits are
blocked while the synchronous table command owns the input surface. Table
qualification does not save, finalize form values, or export the document.

### Selected existing image actions

The session and element accept `resize-image` with both `widthPoints` and
`heightPoints`, `image-description` with both `title` and `description`, and
`delete-image`. Each real change is one undoable command. Both dimensions must
be finite numbers from 1 to 1440 points, inclusive, independently rounded to
the nearest EMU (1 point = 12700 EMUs). Title is at most 256 UTF-16 code units
and description at most 2048; both must be valid XML 1.0 text. Empty strings
clear metadata. CR and CRLF are stored as LF. Invalid or over-limit arguments are refused before input
settlement or engine calls. Nothing else is coerced or truncated.

Typing while a picture is selected leaves the picture selected and the document unchanged.
Click in the text or use a horizontal arrow key to place the caret before typing.

This increment supports plain inline pictures in body paragraphs, including
paragraphs inside plain table cells: one visible inline raster image with positive
layout and inner shape extents and one internal PNG, JPEG, or static GIF media
relationship. The outer document layout extent determines actual size. Resizing
updates that extent and preserves the inner shape extent; their values need not
match. The markup Word writes around ordinary pictures qualifies: `wp:effectExtent`,
`wp14` anchor and edit ids, `a:extLst` extension records (preserved verbatim),
`cstate`, `bwMode="auto"`, empty fill and line, and aspect-ratio or arrowhead locks.
Paragraph and run style references qualify; documents containing hidden rules in
their styles part are refused, because inherited visibility cannot be established
safely. Images inside other stories, hyperlinks, tracked changes, content controls,
or text boxes are refused. Floating/wrapped drawings, hidden content, other enabled
picture/frame locks, crop, rotation, flips, effects, ambiguous or unknown drawing
structures, unavailable media, and over-limit imported metadata are preserved and
refused. This does not establish general image editing or the eligibility of every
ordinary-looking picture.

Execution uses bounded explicit inspection: at most 128 canonical parts,
20000 main-part nodes, depth 64, 64 attributes per element, and 512 nodes in
the selected drawing. Current raster bytes and content type must agree. The
qualifier never saves, fetches, decodes/re-encodes media, or repairs unsupported
content.

`snapshot().image` is `null` or an immutable copied pair `{ widthPoints,
heightPoints }` describing actual committed EMUs divided by 12700. It exposes
no media or drawing identifiers, XML, or engine objects. Image selection keeps
the existing `selection.kind: 'other'` vocabulary. `imageDescription()` returns
`DocxResult<Readonly<{ title: string; description: string }>>` from the settled
bounded cache, including for read-only sessions. `snapshot()`, `can(imageAction)`,
and `imageDescription()` do not settle native input or perform layout/canonical
reads. A queued input, save, or command can make the metadata read `busy`;
composition returns `composing`. Unsupported or over-limit metadata is refused,
never returned partially.

`selectImage('next' | 'previous')` returns `DocxResult<void>` and selects an
eligible body image through the public session or editor component. It wraps in
document order, permits read-only navigation, and returns `no-selection` when no
eligible target exists. It does not settle queued input or create a content edit.
Selecting a different target invalidates an earlier retained selection lease;
selecting the already selected singleton is a no-op. Drawing identities remain
private. Busy, composition, ownership, and terminal gates still apply.

Each navigation performs one bounded canonical traversal using the inspection
limits above, with at most 256 candidate drawings, 64 qualification attempts,
and 16 MiB of inspected unique media. Exceeding a bound returns `resource-limit`
before moving selection. Navigation does not expose an image inventory or use
DOM image order as selection authority.

Navigation also inspects at most 256 published layout pages and 20,000 layout
records. An image at an ambiguous line boundary may be unavailable to
Previous/Next. If its position cannot be resolved uniquely to its own image
line, navigation returns `unsupported` before changing selection or document
content; it does not skip to another target. This navigation restriction does
not change the eligibility of an already selected image for editing.

Image execution always captures the original image intent before explicitly
settling input. If that settlement changes the document revision or selection,
the image command refuses even when `expectedRevision` was omitted; earlier
typing may commit, but the image stays untouched. A retained lease also refuses
after reselection, including selecting A, then B, then A again. Released,
replaced, or foreign leases never fall back to the current image. Identical
committed dimensions or metadata are successful no-ops only for an eligible
live original intent, with no command dispatch or history/dirty/revision change.

These guards cover the Lyra session/element actions and contextual controls.
Native resize handles, paste/drop, floating layout, and broad
native gesture policy remain outside this selected-image contract. Local byte
insertion has the separate bounded contract below. The admission
input ceiling equals the 16 MiB export ceiling, so a saved package reopens. The package remains experimental.

### Local image insertion

The session and element expose `canInsertImage()` and asynchronous
`insertImage(source, options)`. Import `DocxImageSource` and
`DocxInsertImageOptions` from `@aceshooting/lyra-docs/docx`. Sources contain a
`Uint8Array` of encoded bytes, required `widthPoints` and `heightPoints`, and
optional `title` and `description`. Each dimension must be finite and between
1 and 1440 points; fractional values are preserved through the conversion
`Math.round(points * 12700)`. Title permits up to 256 UTF-16 code units and
description up to 2048. Both must be valid XML text with no carriage returns;
use LF for line breaks. Omitted metadata means empty text. A present `undefined`
value is invalid. No trimming or metadata inference occurs.

```ts
const availability = session.canInsertImage();
const revision = session.snapshot().revision;
if (availability.enabled && revision) {
  const lease = session.retainSelection();
  if (lease.ok) {
    try {
      const result = await session.insertImage({
        bytes: pngBytes,
        widthPoints: 120,
        heightPoints: 60,
        title: 'Overview',
        description: 'Two related measurements',
      }, { selection: lease.value, expectedRevision: revision });
      if (result.ok) console.log(result.value);
    } finally {
      lease.value.release();
    }
  }
}
```

The API copies only the visible byte range synchronously before its first await
or notification. It validates the encoded PNG, JPEG (after removing APP1
camera metadata), or single-frame GIF and also requires successful native decoding. Existing
image admission limits apply: 4 MiB encoded bytes, 8192 pixels per axis and
16 million pixels per image. `canInsertImage()` reads cached caret/lifecycle
state without reading bytes or validating the whole document.

Insertion accepts a bounded package grammar with ordinary styled body paragraphs
and plain rectangular, unnested tables up to 20 rows and 20 columns. Table and cell
properties are limited to the admitted width records. In cells, the original caret
must be at the paragraph start/end or an existing text-run boundary; an interior-run
caret refuses unchanged. No caret relocation or preparatory edit occurs.
Paragraph and character style references must resolve to public default styles or
bounded visible custom definitions. Missing/cyclic bases, hidden rules, unsupported
style constructs, auxiliary stories, fields, controls, tracked changes and a target
paragraph already containing an image refuse unchanged. Other package parts and
relationships still have to satisfy the narrow insertion grammar. Other plain body paragraphs may contain
supported inline pictures. A validated insertion commits only when its immediate
serialized package is at most 16 MiB and passes the existing admission and engine
ZIP reader. This bound applies to that committed revision; later edits and the
generic save policy are separate.

Options accept `expectedRevision`, an authentic retained `selection`, and a
native `AbortSignal`. Insertion retains the original document, revision and
caret through preparation; stale or released leases do not fall back to a live
caret, including A-to-B-to-A reselection. Before live dispatch cancellation can
refuse unchanged. After commit the returned success remains truthful even if a
subscriber replaces or destroys the editor. UI completion feedback and focus
are guarded by the original owner. During `activity: 'inserting-image'`, methods
that change selection, focus, package or save refuse `busy`; snapshots and pure
availability remain readable. No URL, preview, clipboard or drop insertion is
provided.

### Local image replacement

`canReplaceImage()` reports cached advisory availability for the selected image.
`replaceImage(bytes: Uint8Array, options?: DocxInsertImageOptions)` replaces that
original eligible inline raster with local PNG, JPEG or static GIF bytes. It uses
the insertion byte-copy, format, decode, cancellation, revision and selection-lease
rules, including APP1 removal from JPEG. `activity: 'replacing-image'` gates concurrent
editing, navigation and save. There is no URL, clipboard or drop input.

Replacement preserves the outer layout extent, inner shape extent, title and
description; replacement pixel dimensions do not infer new document dimensions.
Use separate explicit resize/description actions if those properties should change.
Preflight operates on an isolated candidate, qualifies the selected picture,
checks that dimensions and metadata stay equal, and admits the serialized package
within 16 MiB before live dispatch. Its bounded package scan permits opaque parts;
the preservation and one-undo round trips apply to the exercised fixtures, not to
arbitrary DOCX extensions. Unsupported pictures refuse without modification.

## Lifecycle and qualification

Disconnecting `<lr-docx-editor>` destroys its session, undo history, and
selection. Reconnecting does not restore them; reopen bytes retained by the
host. Moving or removing a session API mount also ends its session. There is no
Shadow DOM mount mode.

Native IME and touch behavior, font fidelity,
advanced editing, broader DOCX compatibility, Word and LibreOffice
interoperability, and collaboration still need qualification. The browser
checks cover Chromium, Firefox, and WebKit, with associated synthetic OOXML
preservation checks. Qualification covers the exercised actions and fixtures;
human input and assistive-technology review, real-document and font coverage,
external word-processor round trips, and retained-memory behavior remain open.
Performance runs record a fixed fixture and environment for comparison; they
do not support a general speed claim. Measurements, environment and bundle details are in the
[qualification record](https://github.com/aceshooting/lyra-ui/blob/main/docs/roadmap/document-editing-feasibility.md#bundle-and-performance-observations).

The package is public and independently versioned through Changesets.
See [LICENSE](LICENSE), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md), and
[`THIRD_PARTY_LICENSES/`](THIRD_PARTY_LICENSES/) for licensing details.
