<!-- GENERATED from llms/viewers/lr-dataset-viewer.md -->

# `lr-dataset-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-dataset-viewer.js';` (stable alias, registers tag)
- **Class** `LyraDatasetViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/dataset-viewer/dataset-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `papaparse` — see `llms/peers.md`
- **Themeable via** 13 parts, 9 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-dataset-viewer-max-height`; `body`: `--lr-dataset-viewer-max-height`; `cell-highlight-action`: `--lr-dataset-viewer-cell-action-hover-bg`; `header-row`: `--lr-dataset-viewer-header-row-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-dataset-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Set `--lr-dataset-viewer-bg`, `--lr-dataset-viewer-border` and `--lr-dataset-viewer-radius` on the frame. `--lr-dataset-viewer-header-row-bg` sets the column heading background.

Fetches tab-, pipe-, or delimiter-separated text (using the optional `papaparse` peer), Apache
Parquet datasets (`.parquet` / `application/vnd.apache.parquet`, using a built-in lazy Parquet
reader that supports uncompressed, Snappy, and gzip pages without requiring `papaparse`), or reads
a host-owned `dataSource`, and renders a virtualized, accessible table (a `role="table"` container
with a sticky `role="row"` header, composed with `<lr-virtual-list item-role="row">` for the
body). The document registry matches `application/vnd.apache.parquet`, `lyra:dataset`, and `.tsv`,
`.psv`, `.dat`, and `.parquet` filenames.

With the default `scroll-mode="self"`, the capped `body` becomes a named keyboard scroll region
(named by the localized `datasetViewerLabel`, "Dataset", so it never repeats the region's `name`)
while its rows exceed the cap, and adds no tab stop
otherwise.

Adopts `DocumentAnchorTarget`: a `cell-range` anchor addresses the raw file grid, 1-based, with the
header row always occupying row 1 (this component always parses with a header row, so the first row
is never part of the virtualized body); `scrollToAnchor()` scrolls the addressed row into view via
the virtualized list's `active-item-id`. `highlights` paint as a `part="cell-highlight"` cell wrapping a
focusable `part="cell-highlight-action"` native button, keeping the ARIA table tree intact. A jump
whose document is replaced by a concurrent `src`, `table`, or `dataSource` reassignment mid-flight reports `found: false`
rather than a phantom success, and a header-row target scrolls with the same
`prefers-reduced-motion`-gated smooth behavior every other row uses.

Use unqualified ranges such as `A1:B3`. A named `sheet` or a prefix such as `Two!A1`
makes a jump return `false` and prevents the highlight from painting.

**Properties:** `src: string = ''`, `name: string = ''`, `maxHeight: string = ''` (attribute
`max-height`), and `scrollMode: DatasetViewerScrollMode = 'self'` (attribute `scroll-mode`,
reflected). Invalid CSS `max-height` values, declaration breaks, and `url()` are ignored.
`scrollMode='self'` preserves contained horizontal scrolling and applies `maxHeight`.
`scrollMode='page'` removes intervening scroll containers and the height cap, so a populated table's
sticky header follows the page scrollport while rows continue below it, windowed against the
page's own (window) scroll. The border and rounded
header corners remain; a wide dataset can overflow its host in page mode.
Unsupported attribute and untyped property values normalize to `'self'`.
`[part='table']` is named by `name` plus the localized row count, or by the localized row count
alone; it never copies the host's `aria-label`. A non-empty host `aria-label` makes the host itself
the viewer's region; otherwise `name` (or an explicitly empty host label) names a persistent
`role="region"` landmark on `[part='base']` in _every_ fetch state — idle, loading, empty, error, loaded — so a landmark-navigating screen-reader user reaches the
viewer before it has any rows, not only after a successful non-empty load. With neither set,
`[part='base']` stays a plain wrapper rather than an unnamed region. The outer region carries the
plain display name while the inner `[part='table']` keeps the richer row-count caption; the two are
complementary, matching `lr-csv-viewer`/`lr-archive-viewer`'s base-vs-content split.
`anchorKinds: readonly LyraAnchorKind[] = ['cell-range']` (this viewer's supported `LyraAnchor.kind`
values for the shared anchor-target contract).

Input properties and legacy limits:

- `maxRows: number = 10000` (attribute `max-rows`) — data rows, excluding the separate header;
  effective range 1–100,000.
- `maxColumns: number = 1000` (attribute `max-columns`) — fields; effective range 1–10,000.
- `maxBytes: number = 26214400` (attribute `max-bytes`) — source bytes, default 25 MiB;
  effective range 1–262,144,000 bytes (250 MiB).
- `table: DatasetTable | undefined` (property only, default `undefined`) — an already parsed
  `{ fields: string[]; rows: Record<string, string>[] }` table, with the header in `fields` rather
  than in `rows`. Field names must be unique strings. Runtime scalar cell values are normalized to
  strings, with `null` and `undefined` becoming empty text.

- `dataSource: DatasetViewerSource | undefined` (property only, default `undefined`) — a host-owned
  logical source, described below; `DatasetViewerSource = LyraTabularSource`.

Limits truncate finite fractions and clamp to their effective ranges; non-finite inputs use the
stated defaults. The limits and `table` can be set in any order. In-memory input bypasses fetching
and PapaParse, takes precedence over `src` even when empty, and setting it to `undefined` restores
the configured URL source. Admission reads own data properties, rejecting accessors in those fields
without invoking them, and accepts only string, number, boolean, `null` or `undefined` cells. The
table, rows and records are frozen snapshots. Reassigning the accepted caller object or getter
snapshot is a no-op while effective limits are unchanged; replace the outer table after caller
mutation. Limit changes revalidate the current snapshot. Refused input is not copied: it is judged
again as it is when the limits change. Byte admission counts the UTF-8 text of cells and field
names; the independent 1,000,000-cell budget includes the header. Malformed or over-limit input
displays a localized error and emits `lr-render-error`.

Changing a limit while a `src` document is loaded applies it to the bytes already read, without a new
request. This also holds when a row or column limit refused the document. The source is requested
again only if it was not read completely, such as after a failed request or a file larger than
`maxBytes`, or after the viewer was disconnected.

**Host-owned source input:** A defined `dataSource` takes precedence over `table` and `src`,
bypassing file fetching and parsing. Invalid defined sources show a localized error and emit
`lr-render-error`; they do not fall back to legacy input. Setting `dataSource = undefined` cancels
source work and restores the current `table` or URL input, loading it again because the source
replaced the loaded document. Source pages never overwrite the
legacy `table` getter. The source remains host-owned by identity rather than being cloned. After
changing its data or revision, reassign it (the same identity is accepted) or call the viewer's
unnamed `requestUpdate()`. Source replacement, refresh and locale changes invalidate stale reads,
search results and navigation. Unrelated presentation updates reuse source data.

The source supplies `revision`, full logical body `rowCount`, `columnCount` and `columnAt(index)`
returning `{ key, label }`, plus either synchronous scalar `cellAt(row, column)` or asynchronous
`readCells(request)`. Requests carry revision, locale, an `AbortSignal`, and an absolute zero-based
rectangle; return exactly its requested rows and columns. Accepted cells are strings, finite
numbers, booleans, `null` or `undefined`, with nullish values displaying empty text.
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
row `0` appears at display row 2. The same mapping applies in both `scrollMode` values.

In source mode, `search(query)` delegates to the source's global search capability rather than
scanning loaded rectangles or an admitted prefix. The viewer requests at most 1,000 hits and keeps
`matchCount` equal to retained, cursor-addressable hits. A larger known provider total does not
replace that count; `matchCountExact` is true only for exhaustive, fully retained results. Without
that capability, a nonempty query returns 0 with `matchCountExact: false` and `part="search-status"`
shows the localized `sourceSearchUnavailable` message. This adds no local search toolbar or event
fields. `searchNext()`/`searchPrevious()` report whether the target was actually revealed;
`clearSearch()` cancels pending search and dependent navigation.
`LyraTabularHit` coordinates use zero-based body `row` (or -1 for labels) and zero-based `column`.

`DatasetViewerSource` is available from the component entry and package root. The component entry also
re-exports `LyraSourceCell`, `LyraTabularColumn`, `LyraTabularHit`, `LyraTabularReadRequest`,
`LyraSourceSearchRequest` and `LyraSourceSearchResult`. Shared contracts can be imported with
`import type` from `@aceshooting/lyra-ui/data-sources.js`.

Both body rows and columns are windowed. Header and body share the visible column window, with
`aria-colindex` retaining each cell's full-grid position. Search and anchors reveal offscreen
columns before navigating; admitted row/column counts and raw-grid anchor coordinates remain
complete. This also applies to the page scroll mode.

**Methods:** With `dataSource` undefined, `search(query)` resolves the match count via a
case-insensitive substring search over header fields followed by every body cell's raw string
value, ordered row then column (empty/whitespace query behaves like
`clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through matches (wrapping,
resolving `false` when there are none); `clearSearch()` clears the query, matches, and cursor. A
newer jump from search navigation, `scrollToAnchor()` or `clearSearch()` supersedes one still
resolving. When a limit change or a disconnect drops the loaded table, its matches drop with it and
the query runs again after the next load.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-render-error` with `detail.error` when fetching, parsing, in-memory admission, or
data-source validation/read/search fails.
`lr-viewer-diagnostic` reports up to 100 recoverable PapaParse errors in one
`detail.diagnostic` (`code: 'delimited-parse-diagnostic'`, `source: 'papaparse'`,
`severity: 'warning'`, `fatal: false`, `cause: errors`) while the partial table remains rendered.
Exceeding that diagnostic budget is a resource-limit error. Valid single-column files do not
generate an undetectable-delimiter diagnostic. Delimiter detection examines at most the first
10 rows within the first MiB of text, so a single oversized row cannot force a full scan per
candidate delimiter.
`lr-highlight-activate` (`detail: { highlightId }`) — a `highlights` cell was clicked or activated via
Enter/Space. `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
`scrollToAnchor()` call. `lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) — from
search/navigation/clear, canonical source reset, and effective-locale re-evaluation. `lr-text-select` is not part of this
grid viewer's event contract; its registry capabilities advertise `textSelect: false`.

**CSS parts:** `base` (a `role="region"` named by `name` in every fetch state, unless a non-empty
host `aria-label` makes the host the region), `body`, `table`, `header-row`, `header-cell`, `data-row`, `cell`,
`cell-highlight` (a `role="cell"` covered by a `highlights` entry; wraps the action button),
`cell-highlight-action` (the native button filling a highlighted cell — focusable, emits
`lr-highlight-activate` on click or Enter/Space; its complete accessible name uses the localized
`cellHighlightWithLabel` message with independent `{value}` and `{label}` placeholders), `spinner`,
`error`, `search-status` (global source-search unavailable notice), and `anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest anchor-jump
message; the spoken copy is appended to the shared document-level polite sink only while the viewer
and its composed ancestors are exposed to the accessibility tree). `data-row`, `cell`,
`cell-highlight` and `cell-highlight-action` render inside the internal `<lr-virtual-list>` and are
forwarded via `exportparts`, so `lr-dataset-viewer::part(cell)` reaches them from a consumer
stylesheet.

**Exports:** `DatasetTable` is `{ fields: string[]; rows: Record<string, string>[] }`;
`DatasetViewerScrollMode` is `'self' | 'page'`.

**Themeable custom properties:** `--lr-dataset-viewer-max-height` (default `var(--lr-size-20rem)`) — maximum block
size of `[part="body"]`; also settable via the `max-height` property, which writes this token inline.
Page scroll mode deliberately ignores this cap.
`--lr-dataset-viewer-sticky-header-offset` (default `0`) — distance the sticky header row pins below the
top edge of the page scrollport under `scroll-mode="page"`, such as the height of an app shell's own sticky
top bar; ignored in `self` mode, where the header pins at the top of the viewer's own scrolling body.
`--lr-dataset-viewer-highlight-color` (default `var(--lr-color-brand)`) — the outline color of a
`cell-highlight` cell. The cell matching `activeHighlightId` receives a private warning-color
default because a `[data-active]` selector can't be chained onto the `::part(cell-highlight)` the
cell reaches this component's stylesheet through. An inherited or direct public value remains
authoritative across that boundary.
`--lr-dataset-viewer-header-row-bg` (default `var(--lr-color-brand-quiet)`) — background of the
sticky header row, independent of the highlight outline above.

**Optional peer dependency:** `papaparse` (for delimited text formats; `.parquet` uses a built-in
lazy-loaded reader supporting uncompressed, Snappy, and gzip pages and fails closed with the
localized error state on unsupported codecs such as ZSTD or on malformed/over-limit files).

Remote resources use `maxBytes`. By default, a quote-aware scan stops before PapaParse at 10,000
data rows and 1,000 fields in any row; `maxRows` and `maxColumns` configure those limits. The
1,000,000 aggregate-cell ceiling (including the header) and 100-parser-diagnostic budget remain
independent. Streaming record callbacks enforce the same ceilings again. Exceeding a ceiling
surfaces the localized `documentPreviewResourceTooLarge` message instead of a partial table.
The fetched-text path yields between dialect detection, structural admission and materialization;
each parse pass remains synchronous.

**Pointer-state tokens:** `--lr-dataset-viewer-cell-action-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-dataset-viewer-cell-action-active-bg`.
