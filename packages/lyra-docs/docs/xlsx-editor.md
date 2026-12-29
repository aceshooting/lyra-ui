# Spreadsheet editor

`<lr-xlsx-editor>` opens, edits and saves `.xlsx`, `.xlsm`, `.xltx` and `.xltm` workbooks in the browser.
It is experimental: names and limits can change in a minor version.

It changes only the cells that are edited. The rest of the workbook, such as existing styles, charts, comments,
macros and custom data, is kept. A save can also change what depends on the edit: it adds a date format to
the styles for a date, removes the stored results of formulas and the list of their calculation order, and asks
for a new calculation when the file is opened. Formulas are kept and can be written, but never
calculated: a result that depends on an edit is calculated by a spreadsheet program when it opens the saved
file. Macros are kept and never run.

## Use

```ts
import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-docs/xlsx/editor';
```

```html
<lr-xlsx-editor file-actions="open save download"></lr-xlsx-editor>
```

```ts
const editor = document.querySelector('lr-xlsx-editor')!;
const opened = await editor.open(file); // a File or a Uint8Array
if (!opened.ok) console.log(opened.code);

editor.addEventListener('lr-save', async ({ detail: { receipt } }) => {
  await store(receipt.bytes);
  editor.acknowledgeSaved(receipt); // the workbook no longer counts as changed
});
```

| Entry point | Provides |
| --- | --- |
| `@aceshooting/lyra-docs/xlsx/editor` | Registers `<lr-xlsx-editor>` |
| `@aceshooting/lyra-docs/xlsx/editor.class` | `LyraXlsxEditor` without registering its tag |
| `@aceshooting/lyra-docs/xlsx` | The session without a user interface: `createXlsxSession`, `inspectXlsxPackage`, `fetchXlsxBytes`, limits and types |

The element needs no stylesheet of its own and works with a content security policy that forbids inline
styles. Translations are in the `xlsx-editor` family of `@aceshooting/lyra-translations`.

## Attributes and properties

| Name | Default | Meaning |
| --- | --- | --- |
| `readonly` | off | Refuse edits. Applies at once. |
| `label` | | Accessible name. A host `aria-label` wins. |
| `file-actions` | `open save` | Toolbar buttons: `open`, `save`, `download`. An empty value hides them. |
| `active-sheet` | `0` | Index of the shown sheet among the visible worksheets. |
| `without-formula-bar` | off | Hide the line with the contents of the active cell. |
| `max-rows`, `max-columns`, `max-cells`, `max-bytes` | ceilings below | Lower a limit for the next `open()`. |

## Methods

Except for `snapshot()`, `can()` and `close()`, methods return `{ ok: true, value }` or `{ ok: false, code }`, and never
throw for a refused request. `open()`, `openUrl()`, `save()` and `exportBytes()` return a promise of it. `snapshot()`
returns the current state, or `null` while no workbook is open, `can()` returns `{ enabled, reason }`, and `close()`
returns nothing.

- `open(input, { signal, name })`, `openUrl(url, { signal, name })`, `close()`
- `save()`, `exportBytes()`, `acknowledgeSaved(receipt)`
- `snapshot()`, `sheets()`, `readCells(range)`, `can(action)`
- `setCells(edits, { expectedRevision })`, `undo()`, `redo()`
- `selectRange(range)`, `focusEditor()`

`save()` and `exportBytes()` never touch a field that has focus: text that is still being typed stays open and is not in the
file, so a save on a timer or with a keyboard shortcut contains the last applied contents. Text whose field has lost focus
is in the file. Edits stay possible while a save runs. They are not part of it, and
`acknowledgeSaved()` then returns `stale-save`: the workbook still counts as changed.

`setCells()` changes all of the given cells or none, as one step to undo. A string is always text; write a
formula as `{ formula: 'SUM(A1:A3)' }` and a date as `{ date: '2026-01-31' }`. Rows, columns and sheets
count from zero.

`open()` and `openUrl()` keep the current workbook, with its unsaved changes and undo history, until the new one has
been read completely. A file that is refused changes nothing. If the current workbook is changed in an
`lr-before-open` listener or after it, it stays open and the code is `stale-revision`. A request that is aborted before
the new workbook is shown keeps the current one too, even after `lr-change` has announced `null`; a second `lr-change`
then brings its snapshot back. While `lr-change` announces `null`, the editor answers as without a workbook: every
method that needs one returns `not-ready`. `lr-ready` is sent once for each workbook that opens.

## Events

| Event | Cancelable | When |
| --- | --- | --- |
| `lr-open-request` | yes | The Open button was used |
| `lr-before-open` | yes | A workbook was recognized; the detail has its kind and whether it has macros |
| `lr-cell-edit-request` | yes | The user is about to change cells |
| `lr-cell-edit` | | The user changed cells |
| `lr-sheet-change`, `lr-selection-change` | | The user moved to another sheet, cell or range |
| `lr-ready`, `lr-change`, `lr-error`, `lr-save` | | State of the workbook |

Undo, redo and `setCells()` do not send `lr-cell-edit-request`. Use `lr-change` to follow every change.

## Keyboard

| Keys | Action |
| --- | --- |
| Arrow keys, Home, End, Page Up, Page Down | Move between cells |
| Shift with arrow keys | Select a range |
| Enter, F2 or typing | Edit the cell |
| Escape | Keep the old contents |
| Delete, Backspace | Clear the selected cells |
| Ctrl/Command+C, X, V | Copy, cut and paste |
| Ctrl/Command+Z, Ctrl/Command+Shift+Z, Ctrl+Y | Undo and redo |
| Ctrl/Command+Page Up, Page Down | Other sheet |
| Alt+Enter in the formula bar | Line break |
| Alt+F10 | Move to the toolbar |

The copy and cut keys write to the clipboard asynchronously, so a paste in the same moment can still read the older
clipboard; a cut sends `lr-cell-edit` with the source `cut` after the write, and a plain copy sends no event, only
the announcement "Copied!".

The references of a copied formula follow it to the cell where it is pasted, except the parts with `$`. A cell whose
reference would leave the sheet is refused. A cut formula keeps its text; when the
application refuses the cut, the cells count as copied. A date typed or pasted with dots, such as
`25.12.2026`, is read as a date only where the locale writes dates with dots; `2026-12-25` works everywhere.

Text with a line break is edited in the formula bar, because the field in a cell has one line.

## Limits

A workbook can have up to 16 MiB, 200,000 cells, 100,000 rows and 1,000 columns per sheet. One change can have
up to 10,000 cells. The history keeps 100 steps.

These cells and files cannot be edited, and the editor says why:

- cells inside a merged area other than its first, cells of array formulas, data tables and pivot tables,
  header and total cells of tables, and locked cells of a protected sheet;
- files with a digital signature and files in the Strict Open XML format, which open read-only;
- `.xls`, `.xlsb`, `.ods` and files with a password, which do not open.

A paste, a cut or a clear changes the cells that can be edited and counts the others, with the reason. A paste that
reaches past the last row or column a sheet can have changes nothing.

Formulas use English function names and commas. References to other workbooks, servers and programs are
refused, as are dynamic arrays, table references and references over several sheets.

Not supported yet:

- Rows, columns and sheets cannot be added, removed, moved, resized or renamed. Formats cannot be changed.
- Fonts, colors, borders, alignment, charts and pictures are kept in the file but not shown. Numbers and
  dates are always at the end of the cell, other contents at the start.
- Merged areas are not drawn as one cell, and frozen rows scroll. Frozen columns stay in place while they take at
  most half of the width.
- Hidden rows, columns and sheets are kept and not shown.
- A picture or linked data type inside a cell shows its stored text, often `#VALUE!`, and stays in the file until
  that cell is changed.
