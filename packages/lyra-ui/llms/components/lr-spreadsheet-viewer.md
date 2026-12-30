<!-- GENERATED from llms/viewers/lr-spreadsheet-viewer.md -->

# `lr-spreadsheet-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-spreadsheet-viewer.js';` (stable alias, registers tag)
- **Class** `LyraSpreadsheetViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/spreadsheet-viewer/spreadsheet-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** any one of `fflate` + `saxes`; `xlsx` — see `llms/peers.md`
- **Themeable via** 14 parts, 10 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-spreadsheet-viewer-max-height`; `body`: `--lr-spreadsheet-viewer-max-height`; `cell-highlight-action`: `--lr-spreadsheet-viewer-cell-action-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-spreadsheet-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Replacing a workbook or switching data sources opens the first sheet. A changed language or limit keeps the open sheet. Writing `src` while `workbook` or `dataSource` supersedes it neither reloads nor changes the open sheet. A cell range without a sheet name uses the active sheet. A sheet with a blank name is labelled by its position on its tab and by the localized viewer name on its table.

Set `--lr-spreadsheet-viewer-bg`, `--lr-spreadsheet-viewer-border` and `--lr-spreadsheet-viewer-radius` on the frame. `--lr-spreadsheet-viewer-header-row-bg` sets the column heading background.

Setting `scrollMode` to `page` (attribute `scroll-mode="page"`, reflected) lets the page scroll both axes, keeps the header sticky and ignores `max-height`. The default `self` uses the viewer’s own scrollport.

Fetches `.xlsx`, `.xlsm`, `.xlsb`, `.ods`, and `.xls` workbooks with the optional `xlsx` (SheetJS)
peer, falling back to a built-in `.xlsx`/`.xlsm` reader on the optional `fflate` and `saxes` peers
when SheetJS cannot load, or reads a host-owned `dataSource`. Multiple worksheets render through a
`<lr-tab-group>` switcher, and body rows use `<lr-virtual-list>`.

Adopts `DocumentAnchorTarget`: a `cell-range` anchor addresses one sheet's cells, 1-based, with
its header row included. In a loaded file, references count as in the workbook: `B6` is the cell the
workbook calls B6, also when the table starts at A2 or C5. A range that does not reach the used
range of the sheet is not found and marks nothing. In `workbook` and `dataSource` input, `A1` is the first cell of the
supplied rows. The target sheet comes from the anchor's own `sheet` field (falling
back to a `Sheet!`-prefixed `range`, then the active sheet); `scrollToAnchor()` switches
`<lr-tab-group>`'s active tab first when needed, then scrolls the addressed row/column into view.
`highlights` paint as `part="cell-highlight"` cells, each with a focusable
`part="cell-highlight-action"` button. A jump whose workbook is replaced by a
concurrent `src`, `workbook`, or `dataSource` reassignment mid-flight reports `found: false` rather than a phantom success.

**Properties:** `src: string = ''` and `name: string = ''`. `maxHeight: string = ''` (attribute
`max-height`) is a CSS length that caps the scrollable body — setting it writes
`--lr-spreadsheet-viewer-max-height` inline on `[part="base"]`; invalid CSS `max-height` values are
ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and `[part="body"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set (ignored under `scroll-mode="page"`); both single-sheet and tabbed workbooks grow their virtualized row list into that allocation without mounting every row. Give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`. `anchorKinds: readonly LyraAnchorKind[] = ['cell-range']` (this viewer's supported
`LyraAnchor.kind` values for the shared anchor-target contract). The shared anchor-target inputs
`anchor: LyraAnchor | null`, `highlights: LyraHighlight[]` and `activeHighlightId: string | null`
are inherited from `DocumentAnchorTarget`.

Input properties and legacy limits:

- `maxRows: number = 10000` (attribute `max-rows`) — rows per sheet, including its header;
  effective range 1–100,000. For fetched ZIP workbooks, this also bounds the total row elements
  encountered across inspected archive parts before SheetJS parsing; a part encoded as UTF-16 is
  refused because it cannot be measured that way.
- `maxColumns: number = 1000` (attribute `max-columns`) — columns per sheet;
  effective range 1–10,000.
- `maxBytes: number = 26214400` (attribute `max-bytes`) — source bytes, default 25 MiB;
  effective range 1–262,144,000 bytes (250 MiB).
- `workbook: SpreadsheetViewerWorkbook | undefined` (property only, default `undefined`) —
  `{ sheets: { name: string; rows: unknown[][] }[] }`. Each grid includes its header row and
  accepts string, number, boolean, `null` or `undefined` cells.

- `dataSource: SpreadsheetViewerSource | undefined` (property only, default `undefined`) — a host-owned
  logical source, described below; `SpreadsheetViewerSource = LyraWorkbookSource`.

Limits truncate finite fractions and clamp to their effective ranges; non-finite inputs use the
stated defaults. The limits and `workbook` can be set in any order. In-memory input bypasses
fetching and SheetJS, takes precedence over `src` even when empty, and setting it to `undefined`
restores the configured URL source. Admission reads own data properties and rejects accessors in
those fields without invoking them. The workbook, sheet records and row arrays are frozen snapshots.
Reassigning the accepted caller object or getter snapshot is a no-op while effective limits are
unchanged; replace the outer workbook after caller mutation. Limit changes revalidate the current
snapshot. Refused input is not copied: it is judged again as it is when the limits change. Byte
admission counts UTF-8 cell text and sheet names, with nullish cells contributing empty text.
Workbooks remain bounded to 256 sheets and 1,000,000 aggregate cells, counting headers. Malformed or
over-limit input displays a localized error and emits `lr-render-error`.

Changing a limit while a `src` document is loaded applies it to the bytes already read, without a new
request. This also holds when a row or column limit refused the document. The source is requested
again only if it was not read completely, such as after a failed request or a file larger than
`maxBytes`, or after the viewer was disconnected.

**Host-owned source input:** A defined `dataSource` takes precedence over `workbook` and `src`,
bypassing file fetching and parsing. Invalid defined sources show a localized error and emit
`lr-render-error`; they do not fall back to legacy input. Setting `dataSource = undefined` cancels
source work and restores the current `workbook` or URL input. Source pages never overwrite the
legacy `workbook` getter. The source remains host-owned by identity rather than being cloned. After
changing its data or revision, reassign it (the same identity is accepted) or call the viewer's
unnamed `requestUpdate()`. Source replacement, refresh and locale changes invalidate stale reads,
search results and navigation. Unrelated presentation updates reuse source data.

The source supplies a `revision` and at most 256 sheet descriptors with unique nonempty `key`
and `name` values and a `data: LyraTabularSource` for each sheet. Sheet keys and names are each
limited to 65,536 UTF-16 units. Each descriptor's fields are read once per binding; a `sheets`
value that is not an array is invalid input (`documentPreviewFailedToLoad`), not a resource limit.
A whitespace-only sheet name shows its one-based position on its tab, and its table takes the
viewer's label, as in the in-memory workbook. Each sheet exposes full logical
body `rowCount`, `columnCount`, separate `columnAt(index)` labels, and either scalar `cellAt` or
asynchronous rectangular `readCells`. Only the active sheet's cells are read for viewport
rendering. Read requests carry revision, locale and an `AbortSignal`; replies must match the
requested rectangle. Cells are strings, finite numbers, booleans, `null` or `undefined`, with
nullish values displaying empty text.
Logical body rows are not truncated by `maxRows` or materialized as a complete array. Each active
source's `columnCount` must fit `maxColumns` (default 1,000, effective hard maximum 10,000); an
oversized column count is an error. Reads remain bounded to at most 500 rows, 100 columns and
10,000 cells per rectangle, with two retained rectangles. Each scalar's display text and each
column key/label is limited to 65,536 UTF-16 units. Retained cell and column metadata text shares a
2,000,000-unit ceiling.
Malformed or oversized replies fail visibly instead of silently clipping source values.

Only source mode uses fixed row boxes and matching virtual-list row geometry, both resolved live
from `--lr-size-3rem` (3rem, or 48px at a 16px root font). Oversized cell display stays within that
row box without changing the source scalar. Legacy file and in-memory rows keep their automatic
heights. Column windows retain absolute `aria-colindex` values; anchors still use one-based display
coordinates and can reveal unloaded rows and offscreen columns.
Source column labels always occupy display row 1; hit `row: -1` addresses those labels and body
row `0` appears at display row 2. Source search hits use stable `sheetKey` values; existing anchors
continue to use sheet names in `sheet` or a `Sheet!` range prefix. There is no headerless source
option.

In source mode, `search(query)` delegates to the source's global search capability rather than
scanning loaded rectangles or an admitted prefix. The viewer requests at most 1,000 hits and keeps
`matchCount` equal to retained, cursor-addressable hits. A larger known provider total does not
replace that count; `matchCountExact` is true only for exhaustive, fully retained results. Without
that capability, a nonempty query returns 0 with `matchCountExact: false` and `part="search-status"`
shows the localized `sourceSearchUnavailable` message. This adds no local search toolbar or event
fields. `searchNext()`/`searchPrevious()` report whether the target was actually revealed;
`clearSearch()` cancels pending search and dependent navigation.
Global search comes from `LyraWorkbookSource.search`, not a fanout over sheet search callbacks;
its `LyraWorkbookHit` records include `sheetKey`, zero-based body `row` (or -1 for labels), and
zero-based `column`.

`SpreadsheetViewerSource` is available from the component entry and package root. The component entry also
re-exports `LyraSourceCell`, `LyraTabularColumn`, `LyraTabularHit`, `LyraTabularReadRequest`,
`LyraSourceSearchRequest` and `LyraSourceSearchResult` plus `LyraWorkbookHit`. Shared contracts can be imported with
`import type` from `@aceshooting/lyra-ui/data-sources.js`.

Body rows and columns are windowed, with the header using the same column window and
`aria-colindex` preserving full-sheet positions. Search and anchors switch sheets and reveal
offscreen columns before navigating. Public counts and raw-grid coordinates still describe the
complete admitted sheet.

**Exports:** `SpreadsheetViewerWorkbook` is the exact workbook type above, available from the
component entry and as a type export from the package root. Its declared arrays are mutable types;
the viewer's admitted runtime snapshot is frozen.

**Methods:** With `dataSource` undefined, `search(query)` resolves the match count across every
sheet's stringified cell values,
ordered sheet then row then column, switching tabs as navigation crosses sheets (empty/whitespace
query behaves like `clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through
matches (wrapping, resolving `false` when there are none); `clearSearch()` clears the query,
matches, and active match index (this grid paints no search marks). A newer jump from search
navigation, `scrollToAnchor()`, or a sheet tab supersedes one still resolving, which then resolves
`false`. `scrollToAnchor(target): Promise<boolean>` jumps to a `cell-range` anchor or a
`highlights` entry by id.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-render-error` with `detail.error` when fetching, parsing, in-memory admission, or
data-source validation/read/search fails.
`lr-highlight-activate` (`detail: { highlightId }`) — a `highlights` cell was clicked or activated via
Enter/Space. `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
`scrollToAnchor()` call. `lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) — from
search/navigation/clear, canonical source reset, and effective-locale re-evaluation. `lr-text-select` is not part of this
grid viewer's event contract; its registry capabilities advertise `textSelect: false`.

**CSS parts:** `base`, `body` (the scrollable wrapper around the fetched-state content, capped by
`max-height`), `tabs`, `sheet`, `header-row`, `data-row`, `cell`, `cell-highlight` (a
structural cell covered by a `highlights` entry), `cell-highlight-action` (the native button
filling a highlighted cell; focusable and emits `lr-highlight-activate`; its complete accessible
name uses the localized `cellHighlightWithLabel` message with independent `{value}` and `{label}`
placeholders), `rows`, `spinner`, `error` (also the notice, above the content, that a
part of the viewer could not be loaded), `search-status` (global source-search unavailable notice), and `anchor-live-region` (an aria-hidden, non-live shadow
mirror of the latest anchor-jump message; the spoken copy is appended to the shared document-level
polite sink only while the viewer and its composed ancestors are exposed to the accessibility tree).
`data-row`, `cell`, `cell-highlight`, and `cell-highlight-action` are rendered inside the internal
`<lr-virtual-list>` and forwarded via
`exportparts`, so `lr-spreadsheet-viewer::part(cell)` reaches them from a consumer stylesheet.
For file and workbook input the spinner always includes visible localized loading text alongside
its decorative ring; the text remains understandable without CSS or animation and the ring stops
under reduced motion. A `dataSource` loading notice is the same localized text without a ring.

**Themeable custom properties:** `--lr-spreadsheet-viewer-highlight-color` (default
`var(--lr-color-brand)`) — the outline color of a `cell-highlight` cell. The cell matching
`activeHighlightId` receives a private warning-color default because a `[data-active]` selector
can't be chained onto the `::part(cell-highlight)` the cell reaches this component's stylesheet
through. An inherited or direct public value remains authoritative across that boundary.
`--lr-spreadsheet-viewer-highlight-outline-offset` (default
`calc(-1 * var(--lr-border-width-medium))`) — the outline offset of a highlighted cell.
`--lr-spreadsheet-viewer-max-height` (default `none`) — maximum block size of `[part="body"]`
before it scrolls internally. `[part="sheet"]` scrolls the rows and columns below the sticky header
and caps at the same token, or at `var(--lr-size-20rem)` while it is unset. With several sheets, a set token
limits the tabs and the sheet together; while it is unset, the tabs sit above a sheet of up to
`var(--lr-size-20rem)`. The sheet is a tab stop only while it can be scrolled. The token is also settable via the `maxHeight` property, which writes this token
inline on `[part="base"]`.
`--lr-spreadsheet-viewer-sticky-header-offset` (default `0`) — distance the sticky header row pins below the
top edge of the page scrollport under `scroll-mode="page"`, such as the height of an app shell's own sticky
top bar; ignored in `self` mode, where the header pins at the top of the viewer's own scrolling body.

**Optional peer dependency:** install `xlsx` with `pnpm add https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`. The official CDN matches the
`.xlsx`, `.xlsm`, `.xlsb`, `.ods`, and `.xls` MIME types and filename extensions.

**Built-in `.xlsx` reader:** where a registry cannot install the SheetJS tarball, install the
npm-published `fflate` and `saxes` peers instead (`pnpm add fflate saxes`). The viewer uses that
reader only when the `xlsx` peer fails to load, so installing SheetJS keeps its rendering unchanged;
the reader and both peers load lazily on the first such workbook. It reads shared, inline and
formula-result strings, numbers, booleans, error codes and dates selected by built-in or custom
number formats (1900 and 1904 date systems) across every worksheet in workbook order; chart sheets
render empty. Other number formats (percent, currency, padded codes) render as plain numbers, a
merged range shows its value in its first cell, and formulas show their cached results. Each sheet
starts at its declared `<dimension>` origin when that precedes every value. It applies the same
`maxBytes`, archive admission, `maxRows`, `maxColumns`, 256-sheet and 1,000,000-cell limits, refuses
a part that inflates more than 250 times its compressed size past 1 MiB, more than 100 MiB inflated
in total, a document type declaration or more than 1,000,000 shared strings. A legacy binary `.xls`
without SheetJS shows `spreadsheetViewerUnavailable`; a malformed package shows
`documentPreviewFailedToLoad`, and an exceeded limit `documentPreviewResourceTooLarge`. With
neither SheetJS nor both of these peers the viewer shows `spreadsheetViewerUnavailable`. In
development it prints one console warning only when neither reader can read a workbook; a missing
SheetJS peer alone stays silent. The autoloader accepts either peer set:
`optionalPeers: ['xlsx']` or `optionalPeers: ['fflate', 'saxes']`.

Importing `components/lr-spreadsheet-viewer.js` (this component's own registration entry) loads
`<lr-spreadsheet-viewer>`'s class module immediately. A granular consumer (not importing the
`all.js` compatibility bundle) who wants that deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/spreadsheet-viewer/spreadsheet-viewer-register.js`, which
installs the same registration lazily and exports `SPREADSHEET_VIEWER_TAG`
(`'lr-spreadsheet-viewer'`) as a stable reference to the tag it eventually registers.

Fetched cells render through their workbook number formats: date and time cells localize with the
effective locale, other formatted numbers (percent, currency, zero-padded codes) show the
workbook's formatted text, and General numbers use locale digits without grouping at up to 15
significant digits (magnitudes below 1e-18 use scientific notation). A non-finite number (`NaN`,
`Infinity`) renders as a blank cell and matches no search. The built-in reader treats an empty
shared-string value as a blank cell and reads shared-string indices and number-format ids as
decimal digits only.

Remote resources use `maxBytes`. By default, each sheet's used range is bounded to 10,000 rows
and 1,000 columns; `maxRows` and `maxColumns` configure those limits. Every workbook remains
bounded to 256 sheets and 1,000,000 aggregate cells in those ranges, checked before grid expansion.
In-memory row limits apply per sheet. Fetched ZIP workbooks additionally enforce `maxRows` across
row elements encountered by the archive-wide XML admission scan. Archive-entry, expanded-byte,
aggregate-cell and XML-node budgets also remain in force (raising `maxBytes` or `maxRows` raises the
archive expansion and XML-node ceilings proportionally while keeping hard bounds). Exceeding a
ceiling surfaces the localized `documentPreviewResourceTooLarge` message instead of the workbook.
ZIP input must be an Office Open XML (`.xlsx`, `.xlsm`, `.xlsb`) or OpenDocument Spreadsheet
(`.ods`) workbook: other OpenDocument and Numbers packages are refused, `.ods` `table-row` and
`table-cell` counts are bounded alongside XML nodes (a repeated row or cell counts once while it is
empty, and once per repeat when it has content), and binary (`.bin`) parts count against the
cell ceiling by size. A `.xls` file may also hold UTF-8 markup or delimited text, as many exports
do, in UTF-8, a one-byte encoding, or UTF-16: its rows and cells are counted before SheetJS reads
it. Other text formats that share the extension (SYLK, DIF, RTF, dBASE) are not supported and show
the normal load failure, `documentPreviewFailedToLoad`. A binary `.xls` file is opened by a bounded reader
of this library, which hands only its workbook records to SheetJS. The sheet limit applies before the
worksheets of an Office Open XML workbook are read, and one that lists a worksheet twice shows the load
failure. Without SheetJS, `.xls`, `.xlsb`, and `.ods` fail closed with
`spreadsheetViewerUnavailable`. The fetched-workbook path yields after archive admission before
SheetJS parsing, and between sheet projections; each parse/projection pass remains synchronous.

**Pointer-state tokens:** `--lr-spreadsheet-viewer-cell-action-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-spreadsheet-viewer-cell-action-active-bg`.
