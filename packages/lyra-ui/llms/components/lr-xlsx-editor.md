<!-- GENERATED from llms/viewers/lr-xlsx-editor.md -->

# `lr-xlsx-editor`

- **Import** `import '@aceshooting/lyra-docs/xlsx/editor';` (registers the tag; ships in `@aceshooting/lyra-docs`)
- **Class** `LyraXlsxEditor`, unregistered from `@aceshooting/lyra-docs/xlsx/editor.class`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `experimental` since `unreleased` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** `@aceshooting/lyra-docs` [CHANGELOG.md](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-docs/CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 24 parts, 6 custom properties — see `packages/lyra-docs/custom-elements.json`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-xlsx-editor`

Companion element from `@aceshooting/lyra-docs`: an in-browser editor for `.xlsx`, `.xlsm`, `.xltx` and `.xltm` workbooks with a cell grid, a formula bar and sheet tabs. The package root registers nothing; import `@aceshooting/lyra-docs/xlsx/editor`, which needs no stylesheet. Use `lr-spreadsheet-viewer` to show a workbook without editing it.

```ts
import '@aceshooting/lyra-ui/theme.css';
import '@aceshooting/lyra-docs/xlsx/editor';

const editor = document.querySelector('lr-xlsx-editor')!;
const opened = await editor.open(file); // a File or a Uint8Array
if (!opened.ok) console.log(opened.code);
editor.addEventListener('lr-save', async ({ detail: { receipt } }) => {
  await store(receipt.bytes);
  editor.acknowledgeSaved(receipt);
});
```

Only edited cells change; existing styles, charts, comments, macros and custom data are kept. A save
can also add a date format to the styles, and it updates the stored results and calculation settings of
formulas. Formulas are kept and can be written with English function names and commas, but
never calculated: a spreadsheet program calculates the results when it opens the saved file.
Macros are kept and never run.

These methods return `{ ok: true, value }` or `{ ok: false, code }`: `sheets()`, `readCells()`,
`setCells()`, `undo()`, `redo()`, `selectRange()`, `focusEditor()`, `acknowledgeSaved()`, and, as a
promise, `open()`, `openUrl()`, `save()` and `exportBytes()`. `snapshot()` returns the state itself, or
`null` while no workbook is open. `can()` returns `{ enabled, reason }`, and `close()` returns nothing.
`open()` and `openUrl()` keep the current workbook with its unsaved changes until the new one has been
read completely; a file that is refused or canceled changes nothing, and an edit in or after
`lr-before-open` refuses the new file with `stale-revision`. `save()` and `exportBytes()` leave
out text in a field that still has focus, and edits made while a save runs are kept but not part of it. `setCells()` changes all given cells or none; a
string is always text, so write a formula as `{ formula: 'SUM(A1:A3)' }` and a date as
`{ date: '2026-01-31' }`. `lr-open-request`, `lr-before-open` and `lr-cell-edit-request` are
cancelable. `createXlsxSession()` from `@aceshooting/lyra-docs/xlsx` has the same editing without a
user interface.

Merged cells other than the first, array formulas, pivot tables, table headers and locked cells
refuse an edit and show the reason. Rows, columns, sheets and formats cannot be changed, and fonts,
colors and charts are not shown. Signed files and Strict Open XML files open read-only. The ceilings
are 16 MiB, 200,000 cells, 100,000 rows and 1,000 columns per sheet.
