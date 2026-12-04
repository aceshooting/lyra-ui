---
'@aceshooting/lyra-gen': minor
---

Data export and printing now follow what the reader sees (fr_rAoA, fr_Mc0a, fr_SWXh4WEJ7cgal59_amQTqg, fr_IxUc0XqzIYO76PfnnmShTw, fr_tahZOpT8Jnk9bjU6O7eyXg).

- `exportViewData()` accepts a live `lr-gen-view` element in place of a view: `exportViewData(element)` exports its displayed snapshot (live data, query results, repeats, computes and state resolved; hidden nodes omitted). The two-argument `(view, state)` form is unchanged. The new `lr-gen-view.exportSnapshot()` returns that snapshot.
- `exportableNodes(viewOrElement, state?)` lists `{ nodeId, role, label, suggestedFilename }` for each node that yields rows.
- Default column headings are localized: `lr-gen-view.exportHeadings()` reads `genExport<Name>` strings (overridable through `.strings` or a registered locale), `exportViewData(element)` uses them, and `options.headings` still wins per key.
- Formatted table and data-grid columns carry their currency or unit in the header (`Price (EUR)`); cells stay raw numbers. The `map` export is one table with a `kind` column (`marker` or `region`).
- `exportPrintableHtml(element)` builds the printable page from a live view in the browser, with the same allowlist sanitization and no scripts, images or links; charts print as data tables.
- `toCsv({ locale })` no longer writes native digits, U+2212 or bidi marks: digits and sign are always ASCII and only the locale decimal comma is kept (fr_Mc0a).
