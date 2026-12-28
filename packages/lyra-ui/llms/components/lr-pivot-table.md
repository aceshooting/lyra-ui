<!-- GENERATED from llms/data/lr-pivot-table.md -->

# `lr-pivot-table`

- **Import** `import '@aceshooting/lyra-ui/components/lr-pivot-table.js';` (stable alias, registers tag)
- **Class** `LyraPivotTable`, unregistered from `@aceshooting/lyra-ui/components/data/pivot-table/pivot-table.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `36.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 38 parts, 12 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-pivot-table`

A read-only cross-tab (BI pivot table) that aggregates host records into row and column dimensions
and measures, with subtotals, grand totals, collapsible row groups, sorting by a measure, an optional
field builder, and CSV/TSV export and clipboard copy. Everything runs in the browser; there is no
server engine and no optional peer. Import the types from the registration entry or the package
root:
`LyraPivotField { readonly id: string; readonly label?: string; readonly type?: 'string' | 'number' | 'date'; readonly timeZone?: string; readonly accessor?: (record) => unknown; readonly format?: (value: unknown) => string; readonly order?: 'asc' | 'desc' | 'source' }`,
`LyraPivotMeasure { readonly id: string; readonly aggregation: 'sum' | 'count' | 'avg' | 'min' | 'max' | 'distinct'; readonly field?: string; readonly label?: string; readonly format?: Intl.NumberFormatOptions }`,
`LyraPivotSort { readonly measure: string; readonly direction: 'asc' | 'desc' }`,
`LyraPivotConfigDetail { readonly rows: readonly string[]; readonly columns: readonly string[]; readonly measures: readonly LyraPivotMeasure[]; readonly field: string }`,
`LyraPivotSortDetail { readonly sort: LyraPivotSort | null }`,
`LyraPivotToggleDetail { readonly key: string; readonly path: readonly unknown[]; readonly expanded: boolean }`,
`LyraPivotExportFormat` (`'csv' | 'tsv'`) and `LyraPivotZone` (`'fields' | 'rows' | 'columns' | 'values'`).

| Property | Attribute | Purpose |
| --- | --- | --- |
| `data` | — | `readonly unknown[]`, default `[]`. The records; never mutated. Assign a new array to re-aggregate. |
| `fields` | — | `readonly LyraPivotField[]`, default `[]`. `accessor` defaults to the record's own property named `id`, or a getter of that name in its class (a plain value on a prototype is not read); `type: 'date'` groups into calendar days in `timeZone` (default `'UTC'`); `type: 'number'` groups and orders numeric strings as numbers. |
| `rows` | — | `readonly string[]`, default `[]`. Row field ids, outermost first; at most 32 are nested (later ids are ignored). |
| `columns` | — | `readonly string[]`, default `[]`. Column field ids, outermost first; at most 32 are nested (later ids are ignored). |
| `measures` | — | `readonly LyraPivotMeasure[]`, default `[]`. Empty counts records. |
| `sort` | — | `LyraPivotSort \| null`, default `null`. Orders row members within each parent by that measure's row total. |
| `collapsedKeys` | — | `readonly string[]`, default `[]`. Keys of collapsed row groups, stable across data changes. |
| `label` | `label` | Names the table and its scroll region. A host `aria-label` wins. |
| `withBuilder` | `with-builder` | Shows the field builder. Defaults to `false`; reflects. |
| `maxRenderedRows` | `max-rendered-rows` | Most row members rendered (the grand-total row is extra). Defaults to `500`; at least 1. |
| `maxRenderedColumns` | `max-rendered-columns` | Most value columns rendered, counting each measure. The grand-total columns always render. Defaults to `100`; at least 1. |

Arrays (`data`, `fields`, `rows`, `columns`, `measures`, `collapsedKeys`) are read through their own
data properties only: an accessor-backed entry is skipped, and a revoked proxy or unreadable array
counts as empty. At most 10,000 entries of each config array are read, and with that many
`collapsedKeys` closing another group is announced as not applied. Each property of a field,
measure or sort object is read once, and one that throws reads as missing. A zero aggregate is
always `0`, never `-0`, so `min` and `max` do not depend on which zero came first.

**Methods:** `exportData(format: 'csv' | 'tsv', options?: LyraCsvTextOptions): string`
serializes the rendered grid: one header row per column field plus a measure row, one leading column
per row field, raw numbers, and guarded spreadsheet formulas. CSV accepts the `delimiter`,
`decimal`, and `lineEnding` options. `delimiter: 'auto'` uses the effective locale's decimal
mark to choose a separator. TSV keeps its tab separator and accepts the same decimal and
line-ending options.
`copy(format = 'tsv'): Promise<LyraClipboardWriteOutcome>` writes it to the clipboard.

**Events:** `lr-pivot-config-request` (cancelable, `{ rows, columns, measures, field }`) and
`lr-pivot-config-change`; `lr-pivot-sort-request` (cancelable, `{ sort }`) and `lr-pivot-sort-change`;
`lr-pivot-toggle-request` (cancelable, `{ key, path, expanded }`) and `lr-pivot-toggle`; `lr-copy`
(`{ ok: true, text }`), or `lr-copy-error` (`{ ok: false, text, reason, error }`).

**CSS parts:** `base`, `builder`, `zone`, `zone-drop-target`, `zone-label`, `zone-list`,
`zone-empty`, `chip`, `chip-dragging`, `chip-label`, `aggregations`, `aggregation-field`,
`aggregation-label`, `aggregation`, `scroller`, `table`, `corner`,
`row-fields-header`, `column-header`, `column-header-subtotal`, `column-header-total`,
`measure-header`, `measure-header-sorted`, `sort-button`, `sort-icon`, `row`, `row-group`,
`row-total`, `row-header`, `row-header-total`, `toggle`, `toggle-icon`, `row-label`, `cell`,
`cell-total`, `cell-empty`, `limit`, `empty`.

**CSS custom properties:** `--lr-pivot-table-max-block-size` (default `none`),
`--lr-pivot-table-border-color` (`var(--lr-color-border-subtle)`), `--lr-pivot-table-cell-padding`
(`var(--lr-space-xs) var(--lr-space-s)`), `--lr-pivot-table-header-bg`
(`var(--lr-color-surface-raised)`), `--lr-pivot-table-surface` (`var(--lr-color-surface)`),
`--lr-pivot-table-total-bg` (`var(--lr-color-neutral-fill-quiet)`), `--lr-pivot-table-indent`
(`var(--lr-space-m)`), `--lr-pivot-table-control-hover-bg` (`var(--lr-color-brand-quiet)`),
`--lr-pivot-table-chip-bg` (`var(--lr-color-surface)`), `--lr-pivot-table-chip-hover-bg`
(`var(--lr-color-surface-raised)`), `--lr-pivot-table-chip-dragging-bg`
(`var(--lr-color-brand-fill-quiet)`) and `--lr-pivot-table-zone-drop-bg`
(`var(--lr-color-brand-quiet)`).

Aggregation: missing values (`null`, `undefined`, `NaN` and the empty string) are skipped by every
aggregation and grouped into one localized `(blank)` member, ordered last, also under a measure sort.
`sum`, `avg`, `min` and `max` read finite numbers only; numeric strings, infinities and bigints are
skipped whatever the field's `type`, and a cell where nothing qualifies is empty instead of showing a
zero. `count` without a `field` counts records; with one it counts present values. `distinct` counts
distinct present values (Dates by exact time). Totals and subtotals aggregate the underlying records,
so an average total is the average of the records. Only a sum whose true total lies beyond the number
range saturates, in whatever order the records come. Members sort ascending (numbers numerically, text
with the locale's collation) unless the field's `order` says otherwise. At most 100,000 records are
aggregated, with a localized note. Records times measures, and row and column members times measures, are also
limited (about 16 million each): past that the last measures are left out whole, with a note, and the totals of the
others stay exact.

Members keep `1` and `'1'` apart and fold `-0` into `0`. In a `type: 'number'` field numeric strings
join the equal number, and other text keeps its own member after the numbers. Dates (a
`type: 'date'` field, or any Date object) group into calendar days. An instant (a Date, epoch
milliseconds, or a string with an offset) falls on its day in the field's `timeZone`, an IANA name that
defaults to `'UTC'`; an unknown zone also means UTC. An ISO date or date-time string without an offset
keeps the day it spells. The label names that day wherever the viewer is. Dates built from local
parts, such as `new Date(2025, 1, 1)`, need `timeZone` set to the zone they were built in, for example
`Intl.DateTimeFormat().resolvedOptions().timeZone`. A `format` callback receives the day as a Date at
midnight UTC. Group by month or year with an `accessor`.

Validation: fields without a nonblank string id, repeated ids, unknown or repeated `rows`/`columns`
ids (a field listed in both keeps its row placement), measures with an unknown aggregation or field,
and `sum`/`avg`/`min`/`max`/`distinct` measures without a field are skipped. A throwing accessor
reads as a missing value; non-object records are skipped.

The table is a native `<table>` with one header row per column field plus a measure row, and one
row-header column indented by depth. Every data cell carries a `headers` list naming its row, its
ancestor rows, every column level and its measure; ids are generated, never taken from your data.
Group rows show their subtotals and a disclosure button with `aria-expanded`; with at least two
column fields, every outer column member also gets a subtotal column. The disclosure buttons share
one tab stop: ArrowUp/ArrowDown and Home/End move between them, ArrowRight expands, ArrowLeft
collapses or moves to the parent (swapped under right-to-left layout), and Enter or Space toggles.
The measure headers of the grand-total column sort the rows (none, ascending, descending) and carry
`aria-sort`. The header row and row-header column stay pinned inside the table's own scroller, which
becomes a labelled, keyboard-scrollable region while it overflows; a narrow allocation scrolls there
instead of widening the page. Numbers format with the element's locale and each measure's `format`
(counts default to whole numbers, other values to at most two fraction digits). Member labels use
the field's `format`, else the locale's number or medium date format (localized words for booleans),
inside `<bdi>`.

Every user change is proposed first. Unless a request listener calls `preventDefault()`, the table
assigns a NEW value to `rows`/`columns`/`measures`, `sort` or `collapsedKeys` (your arrays are never
mutated) and fires the settled event. A host that prevents a request can apply it itself by
assigning the property, now or after saving. A listener that disconnects the table or reassigns the
property cancels the proposal. Builder proposals carry only the valid ids.

With `with-builder`, the field builder lists Fields, Rows, Columns and Values as chips with one tab
stop. Arrow keys move between chips (left and right within an area, swapped under right-to-left
layout; up and down to the neighbouring area). Control or Command with ArrowUp or ArrowDown moves a
chip to the previous or next area; with ArrowLeft or ArrowRight it reorders the chip within its
area. Delete or Backspace removes it. A field moved into Values becomes a `sum` (number fields) or
`count` measure with id `<field>:<aggregation>`, and shows in Fields again. Each area is a `listbox`
of `option` chips, so screen readers pass the keys through; the Values area adds one labelled
aggregation `<select>` per field-backed measure beside its chips. Removing the measure `sort` refers
to also clears `sort` and fires `lr-pivot-sort-change`. Chips also drag by mouse, pen or touch, so a
touch that starts on a chip moves it instead of scrolling the page; Escape, a cancelled
pointer, a lost capture, turning `with-builder` off, or a change that removes the dragged chip
abandons the drag. When a change removes the focused chip or disclosure button, focus moves to the
same field's chip (else a neighbour) or to the nearest visible parent group, unless focus has
already moved to another control. Each applied change is announced through the shared
polite live region, and a prevented one the host did not apply is announced as not applied.

For a visible copy control, compose `lr-copy-button` and let the table supply the text:

```html
<lr-copy-button id="copy" copy-label="Copy table"></lr-copy-button>
<lr-pivot-table id="sales" label="Revenue by region"></lr-pivot-table>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-pivot-table.js';
  import '@aceshooting/lyra-ui/components/lr-copy-button.js';
  const table = document.querySelector('#sales');
  table.fields = [
    { id: 'region', label: 'Region' },
    { id: 'year', label: 'Year', type: 'number' },
    { id: 'revenue', label: 'Revenue', type: 'number' },
  ];
  table.data = [
    { region: 'North', year: 2024, revenue: 120 },
    { region: 'South', year: 2025, revenue: 95 },
  ];
  table.rows = ['region'];
  table.columns = ['year'];
  table.measures = [{ id: 'revenue', field: 'revenue', aggregation: 'sum' }];
  document.querySelector('#copy').valueProvider = () => table.exportData('tsv');
</script>
```
