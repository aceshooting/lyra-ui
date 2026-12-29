<!-- GENERATED from llms/data/lr-data-view.md -->

# `lr-data-view`

- **Import** `import '@aceshooting/lyra-ui/components/lr-data-view.js';` (stable alias, registers tag)
- **Class** `LyraDataView`, unregistered from `@aceshooting/lyra-ui/components/data/data-view/data-view.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `36.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `xlsx` only for extra features — see `llms/peers.md`
- **Themeable via** 10 parts, 1 custom property — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-data-view`

Import `@aceshooting/lyra-ui/components/lr-data-view.js` to show one dataset as a table, a bar chart or a pie chart from icon-only header toggles, with a value-column picker and a download menu that follows the active view. It composes `lr-widget`, `lr-table`, `lr-lite-chart` (peer-free SVG), `lr-select` and `lr-export-button`; everything but the widget registers on first use, so a panel that never leaves its table never loads the chart.

```ts
html`<lr-data-view label="Sales by region" value-column="revenue"
  .columns=${[
    { id: 'region', label: 'Region' },
    { id: 'revenue', label: 'Revenue', format: (value) => `€${value}` },
    { id: 'margin', label: 'Margin %', additive: false },
  ]}
  .rows=${[{ region: 'North', revenue: 1200, margin: 12 }, { region: 'South', revenue: 800, margin: -3 }]}
  @lr-data-view-change=${(event) => console.log(event.detail.view)}>
</lr-data-view>`;
```

`LyraDataViewColumn` is `{ id, label?, type?: 'text' | 'number', additive?: boolean, format?: (value) => string }`. Each column reads its row's own data property `id`. Without `type`, a column is numeric when at least one cell is present and all present cells are finite numbers (`null`, `undefined` and `''` are missing); strings are never parsed. The label column is `labelColumn` or the first non-numeric column, and the other numeric columns are the value choices (`numericColumns`). The table end-aligns and locale-formats every numeric column other than the label column, including on an all-numeric dataset that has no label column and therefore no chart.

A chart is offered only when the data suits it (`availableViews`). The bar chart needs a label column and a value column with a finite value; negatives are fine. The pie chart needs an additive column (`additive` not `false`) whose finite values are non-negative and have a finite positive total. Missing and non-finite values are skipped, never drawn as zero. Each chart plots `valueColumn` when it suits that chart, else its first suitable column. In a chart view with two or more suitable columns, the `column-picker` lists only those. Beyond `maxSlices` the pie keeps the largest slices, largest first, and adds one localized "Others" slice (`dataViewOthers`) holding the rest. The toggles render only when two or more views are available.

`view` is the requested view and the component never rewrites it. While the data or `views` rule it out, the table shows (`activeView`), and the chart returns when the data suits it again. Toggling and picking go through cancelable requests; programmatic writes are silent. A committed toggle is announced through the shared live region, and focus stays on the pressed toggle. Events of the composed children stay inside the component; requests and export events from content slotted into `empty` or `actions` (for example a nested `lr-widget`) pass through untouched. `.strings` overrides are forwarded to every composed child.

Downloads: the data as CSV or an Excel workbook (XLSX) in every view, with the raw cell values of every column (never `format`; a `Date` as ISO 8601 text, an invalid one empty), and the active chart as SVG or PNG. The SVG download is the chart's standalone form (`exportStandaloneSvg()` on `lr-lite-chart`): live colors and fonts are resolved into it, so the file renders the same in any viewer. PNG first tries the chart's `exportData('png')` and awaits `snapshotPng()` when the synchronous result is empty. An SVG or PNG download requested while an update is pending waits for it, so data changed just before the click exports the newly rendered chart; a download in a document without a browsing context fails with `lr-export-error`. A failed download fires `lr-export-error` and uses the localized `exportFailed` announcement. `exportData('csv' | 'svg', { delimiter, decimal, lineEnding, standalone })` returns the same text synchronously. SVG is `''` while the table shows or an update is pending; pass `standalone: false` for the chart's raw rendered markup. Rows and columns are read, never mutated.

Sorting, pagination controls, multiple series and chart styling stay with `lr-table` and `lr-lite-chart`; compose those directly when a panel needs them.

**Properties:**

- `rows: readonly LyraDataViewRow[] = []` (attribute: false) — records, at most 10,000, with a
  `limit` notice when more are assigned; assign a new array to publish a change
- `columns: readonly LyraDataViewColumn[] = []` (attribute: false) — display order; blank and repeated
  ids are skipped, first wins. At most 1,000 entries are read, with a `limit` notice when more are assigned
- `views: readonly LyraDataViewKind[] = ['table', 'bar', 'pie']` — attribute: a space-separated
  list; the table stays the fallback even when omitted. An assigned array is read once through its
  own data entries (no getters or iterators) into a frozen, deduplicated subset in table, bar, pie
  order; unknown entries are skipped and a non-array or unreadable value offers every view.
  Mutating the assigned array afterwards changes nothing: assign a new array
- `view: LyraDataViewKind = 'table'` (reflected) — the requested view, `'table' | 'bar' | 'pie'`;
  an unknown value becomes `'table'` and the attribute is repaired to match
- `activeView: LyraDataViewKind` (read-only) — `view` when available, else `'table'`
- `availableViews: readonly LyraDataViewKind[]` (read-only) — offered and suited to the data
- `numericColumns: readonly string[]` (read-only) — ids of the value choices
- `resolvedValueColumn: string | undefined` (read-only) — the column the active chart plots
- `labelColumn: string | null = null` (attribute `label-column`)
- `valueColumn: string | null = null` (attribute `value-column`) — updated by a committed pick
- `maxSlices: number = 6` (attribute `max-slices`) — pie slices including "Others", clamped 2–50
- `label: string = ''`, `sublabel: string = ''`, `headingLevel: LyraHeadingLevel | null = null`
  (attribute `heading-level`) — the panel title, also the start of each chart's accessible name
- `chartHeight: string = ''` (attribute `chart-height`) — explicit chart height. When unset, `--lr-data-view-chart-height` defaults to `var(--lr-size-16rem)`.
- `expandable: boolean = false` — shows the widget’s fullscreen control.
- `filename: string = 'data'` — download base name, without extension
- `delimiter: LyraDataViewDelimiter = ','` — CSV separator: `','`, `';'`, `'\t'` (attribute `tab`)
  or `'auto'` (`';'` where the locale writes a decimal comma)
- `bom: boolean = false` — prepends a UTF-8 byte-order mark to the CSV download
- `withoutExport: boolean = false` (attribute `without-export`, reflected) — removes the download menu

**Events:** `lr-data-view-change-request` (cancelable) and `lr-data-view-change`, `detail: { view, previousView }`; `lr-data-view-column-change-request` (cancelable) and `lr-data-view-column-change`, `detail: { column, previousColumn }`; `lr-export-request` (cancelable, `detail: { format, view }` with `format` `'csv' | 'xlsx' | 'svg' | 'png'`), `lr-export-complete` (`detail: { format }`) and `lr-export-error` (`detail: { format, error }`).

The named `actions` slot places custom controls before the download button. The `empty` slot supplies a message for an empty dataset. Both can change after mount.

The table shell renders on the server. Fitted chart geometry and the default export control become available after hydration.

### CSS parts

`base` is the composed `lr-widget` and `view` wraps the active view. `table` is the `lr-table`, `chart` the `lr-lite-chart`, `toolbar` the row above a chart holding the `column-picker` (`lr-select`), and `export` the header's `lr-export-button`. The `empty` part exposes custom empty content. A `limit` notice below the active view says
when `rows` or `columns` exceed their limit; views and downloads then hold only the first entries.

When the code of a part it uses cannot be loaded, the component shows and announces a notice
(`load-error` part), and its next update tries again.

### Localization

`dataViewTable`, `dataViewBarChart` and `dataViewPieChart` name the toggles; `dataViewViewChanged` (`Showing {view}`) is the announcement; `dataViewValueColumn` labels the picker; `dataViewOthers` names the grouped slice; `dataViewExportCsv`, `dataViewExportXlsx`, `dataViewExportSvg` and `dataViewExportPng` label the download formats. All are translated in every catalog.

When a signed or non-additive selection only suits bars, the pie chooses its first suitable column. Switching back restores the bar selection.

The XLSX choice loads the optional `xlsx` peer on demand. Workbook cells preserve finite numbers and booleans. Missing and non-finite numbers stay blank, and formula-looking strings remain literal text. Workbook export accepts up to 250,000 cells including headers, 32,767 UTF-16 code units per text cell, and 4,000,000 text code units in total. Exceeding a limit reports an export error before serialization. Install the supported SheetJS release with `pnpm add https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. An unavailable writer shows a localized export error. To supply an application-specific download, cancel `lr-export-request` for `xlsx`.

For spreadsheet-compatible CSV files, set `delimiter="auto"` to use the effective locale’s separator and decimal mark. The synchronous `exportData('csv', options)` method accepts shared delimiter, decimal and line-ending options. Both APIs export only the configured columns and each row’s own data fields.
