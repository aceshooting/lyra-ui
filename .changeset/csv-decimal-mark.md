---
'@aceshooting/lyra-ui': minor
---

CSV exports can write numbers with a decimal comma, so comma-decimal spreadsheets (French, German and similar locales) read them as numbers instead of text or dates. Previously `lr-export-button delimiter="auto"` switched to `;` for those locales but still wrote `1234.5`, which such a spreadsheet opens as text, and `12.5` as 12 May.

- `lr-export-button` adds `decimal` (`'.'`, `','` or `'auto'`, the effective locale's mark). Left unset it follows `delimiter`: with `delimiter="auto"` a decimal-comma locale now gets `1234,5` and `-12,5` under `;`. An explicit delimiter keeps writing `1234.5` unless `decimal` is set. `lr-context-inspector` forwards it as `exportDecimal` (attribute `export-decimal`).
- `exportData('csv', options)` on `lr-chart` (and `lr-histogram`), `lr-lite-chart`, `lr-box-plot` and `lr-heatmap`, and `getDataAsCsv()`, `exportDataAsCsv()` and `copySelectedRows()` on `lr-data-grid`, accept `delimiter: 'auto'` and `decimal: '.' | ',' | 'auto'` with the same defaults. Without these options their output is unchanged.
- `buildCsv()` accepts `decimal: ','`.

Numbers are written without digit grouping and keep JavaScript's exponent form for very large or very small magnitudes (`1,5e-7`). They stay plain numeric cells: a negative number is never prefixed as a formula, and strings are written as given. A comma-decimal number under a comma delimiter is quoted, so its cell is never split.
