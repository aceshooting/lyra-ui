<!-- GENERATED from llms/viewers/lr-csv-viewer.md -->

# `lr-csv-viewer`

- **Import** `import '@aceshooting/lyra-ui/components/lr-csv-viewer.js';` (stable alias, registers tag)
- **Class** `LyraCsvViewer`, unregistered from `@aceshooting/lyra-ui/components/viewers/csv-viewer/csv-viewer.class.js`
- **Family** `components/viewers/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** `papaparse` — see `llms/peers.md`
- **Themeable via** 13 parts, 9 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-csv-viewer-max-height`; `body`: `--lr-csv-viewer-max-height`; `cell-highlight-action`: `--lr-csv-viewer-cell-action-hover-bg`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-csv-viewer`

For fetched `src` URLs, allow the source origin in CSP `connect-src`. An app-created object URL
requires `connect-src blob:`.

Set `--lr-csv-viewer-bg`, `--lr-csv-viewer-border` and `--lr-csv-viewer-radius` on the frame. `--lr-csv-viewer-header-row-bg` sets the column heading background.

Setting `scrollMode` to `page` (attribute `scroll-mode="page"`) lets the page scroll both axes, keeps the header sticky and ignores `max-height`. The default `self` uses the viewer’s own scrollport.

Fetches CSV text with the optional `papaparse` peer, or reads a host-owned `dataSource`, and
virtualizes body rows.

Adopts `DocumentAnchorTarget`: a `cell-range` anchor addresses the raw file grid, 1-based, with the
header row included unless `without-header-row` is set; `scrollToAnchor()` scrolls the addressed
row/column into view via the virtualized list's `active-item-id`. `highlights` paint as a focusable
`part="cell-highlight"`. A jump whose document is replaced by a concurrent `src`, `rows`, or
`dataSource` reassignment mid-flight reports `found: false` rather than a phantom success.

Use unqualified ranges such as `A1:B3`. A named `sheet` or a prefix such as `Two!A1`
makes a jump return `false` and prevents the highlight from painting.

**Properties:** `src: string = ''` and `name: string = ''`. `withoutHeaderRow: boolean = false`
(attribute `without-header-row`) renders the first parsed row as an ordinary data row instead of the
persistent header above the scrolling rows.
Host `aria-label` names both the viewer region and loaded table by attribute presence, including an
explicitly empty value; `name` and the localized label are fallbacks.
`maxHeight: string = ''` (attribute `max-height`) is a CSS length that caps the body allocation —
setting it writes `--lr-csv-viewer-max-height` inline on `[part="base"]`; invalid CSS `max-height`
values, declaration breaks, and `url()` are ignored. `fill: boolean = false` (reflected) fills a parent with a definite block size, such as a
dialog body or a sized flex column: the host takes `block-size: 100%`, the other rows keep their
own height, and `[part="body"]` takes the rest and becomes the single scroller, replacing the
`max-height` cap while set (ignored under `scroll-mode="page"`); give an auto-height parent a height, as with `lr-pdf-viewer`'s `fill`. `anchorKinds: readonly LyraAnchorKind[] =
['cell-range']` (this viewer's supported `LyraAnchor.kind` values for the shared anchor-target
contract).

Input properties and legacy limits:

- `maxRows: number = 10000` (attribute `max-rows`) — raw rows, including the first row whether it
  is displayed as a header or a body row; effective range 1–100,000.
- `maxColumns: number = 1000` (attribute `max-columns`) — columns in any row;
  effective range 1–10,000.
- `maxBytes: number = 26214400` (attribute `max-bytes`) — source bytes, default 25 MiB;
  effective range 1–262,144,000 bytes (250 MiB).
- `rows: unknown[][] | undefined` (property only, default `undefined`) — an already parsed grid,
  including its first row. `withoutHeaderRow` still controls whether that row is a header.

- `dataSource: CsvViewerSource | undefined` (property only, default `undefined`) — a host-owned
  logical source, described below; `CsvViewerSource = LyraTabularSource`.

Limits truncate finite fractions and clamp to their effective ranges; non-finite inputs use the
stated defaults. The limits and `rows` can be set in any order. In-memory input bypasses fetching
and PapaParse, takes precedence over `src` even when empty, and setting it to `undefined` restores
the configured URL source. Admission reads own data properties and rejects accessors in those fields
without invoking them; cells may be strings, numbers, booleans, `null` or `undefined`. The outer
grid and rows are frozen snapshots. Reassigning the accepted caller array or getter snapshot is a
no-op while effective limits are unchanged; replace the outer array after caller mutation. Limit
changes revalidate the current snapshot. Refused input is not copied: it is judged again as it is
when the limits change. Byte admission counts UTF-8 cell text, with nullish cells contributing empty
text; the independent 1,000,000-cell ceiling includes the first row. Malformed or over-limit input
displays a localized error and emits `lr-render-error`.

Changing a limit while a `src` document is loaded applies it to the bytes already read, without a new
request. This also holds when a row or column limit refused the document. The source is requested
again only if it was not read completely, such as after a failed request or a file larger than
`maxBytes`, or after the viewer was disconnected.

**Host-owned source input:** A defined `dataSource` takes precedence over `rows` and `src`,
bypassing file fetching and parsing. Invalid defined sources show a localized error and emit
`lr-render-error`; they do not fall back to legacy input. Setting `dataSource = undefined` cancels
source work and restores the current `rows` or URL input, loading it again because the source
replaced the loaded document. Source pages never overwrite the
legacy `rows` getter. The source remains host-owned by identity rather than being cloned. After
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
Source column labels are separate metadata: hit `row: -1` is the header and body row `0` appears
at display row 2 by default, or row 1 with `withoutHeaderRow`. Hidden header hits are omitted from
search results and make the retained count nonexact. Changing `withoutHeaderRow` in source mode
clears search results and pending navigation because displayed coordinates change; cached cells
remain available.

In source mode, `search(query)` delegates to the source's global search capability rather than
scanning loaded rectangles or an admitted prefix. The viewer requests at most 1,000 hits and keeps
`matchCount` equal to retained, cursor-addressable hits. A larger known provider total does not
replace that count; `matchCountExact` is true only for exhaustive, fully retained results. Without
that capability, a nonempty query returns 0 with `matchCountExact: false` and `part="search-status"`
shows the localized `sourceSearchUnavailable` message. This adds no local search toolbar or event
fields. `searchNext()`/`searchPrevious()` report whether the target was actually revealed;
`clearSearch()` cancels pending search and dependent navigation.
`LyraTabularHit` coordinates use zero-based body `row` (or -1 for labels) and zero-based `column`.

`CsvViewerSource` is available from the component entry and package root. The component entry also
re-exports `LyraSourceCell`, `LyraTabularColumn`, `LyraTabularHit`, `LyraTabularReadRequest`,
`LyraSourceSearchRequest` and `LyraSourceSearchResult`. Shared contracts can be imported with
`import type` from `@aceshooting/lyra-ui/data-sources.js`.

Body rows and columns are windowed. Header and body share the visible column window, with
`aria-colindex` preserving full-grid positions. Search and anchors reveal offscreen columns
before navigating; admitted row/column counts and raw-grid anchor coordinates remain complete.

**Methods:** With `dataSource` undefined, `search(query)` resolves the match count via a
case-insensitive substring match over
the same stringified cell values `cell()` renders, ordered row then column (empty/whitespace query
behaves like `clearSearch()`); `searchNext()`/`searchPrevious()` advance/step back through matches
(wrapping, resolving `false` when there are none); `clearSearch()` clears the query, matches, and
painted marks.

**Events:** `lr-load` carries a `null` detail and bubbles across shadow roots after the parsed document renders;
`lr-render-error` with `detail.error` when fetching, parsing, in-memory admission, or
data-source validation/read/search fails.
`lr-viewer-diagnostic` reports up to 100 recoverable PapaParse errors in one
`detail.diagnostic` (`code: 'delimited-parse-diagnostic'`, `source: 'papaparse'`,
`severity: 'warning'`, `fatal: false`, `cause: errors`) while the partial grid remains rendered.
Exceeding that diagnostic budget is a resource-limit error. Valid single-column files do not
generate an undetectable-delimiter diagnostic. Delimiter detection examines at most the first
10 rows within the first MiB of text, so a single oversized row cannot force a full scan per
candidate delimiter.
`lr-highlight-activate` (`detail: { highlightId }`) — a `highlights` cell was clicked or activated via
Enter/Space. `lr-anchor-result` (`detail: { found }`) — fired after an `anchor` assignment or a
`scrollToAnchor()` call. `lr-search-change` (`detail: { query, matchCount, matchCountExact, activeIndex }`) — from
search/navigation/clear, canonical source reset, and effective-locale re-evaluation. `lr-text-select` is not part of this
grid viewer's event contract; its registry capabilities advertise `textSelect: false`.

**CSS parts:** `base`, `body` (the capped content allocation), `sheet` (the named `role="table"`),
`header-row` (persistent above the scrolling rows), `data-row`, `cell`, `cell-highlight` (a structural
cell covered by a `highlights` entry), `cell-highlight-action` (the native button filling a
highlighted cell; emits `lr-highlight-activate`; its complete accessible name uses the localized
`cellHighlightWithLabel` message with independent `{value}` and `{label}` placeholders; this action,
not the structural `cell-highlight`, owns keyboard focus and its focus ring), `rows`,
`spinner`, `error`, `search-status` (global source-search unavailable notice), and `anchor-live-region` (an aria-hidden, non-live shadow mirror of the latest
anchor-jump message; the spoken copy is appended to the shared document-level polite sink only while
the viewer and its composed ancestors are exposed to the accessibility tree). `data-row`,
`cell`, `cell-highlight`, and `cell-highlight-action` are rendered inside the internal
`<lr-virtual-list>` and forwarded via `exportparts`, so
`lr-csv-viewer::part(cell)` reaches them from a consumer stylesheet.

**Themeable custom properties:** `--lr-csv-viewer-max-height` (default `none`) — maximum block size
allocated to `[part="body"]`; `[part="sheet"]` scrolls the rows and columns within it, below the
sticky header. While the token is unset the body is uncapped, but the table, header included, still
caps at `var(--lr-size-20rem)`; `fill` lifts both caps. The table is a tab stop only
while it can be scrolled. The token is also settable via the `maxHeight` property, which writes this token inline on
`[part="base"]`. `--lr-csv-viewer-sticky-header-offset` (default `0`) — distance the sticky header row pins below the
top edge of the page scrollport under `scroll-mode="page"`, such as the height of an app shell's own sticky
top bar; ignored in `self` mode, where the header pins at the top of the viewer's own scrolling body.
`--lr-csv-viewer-highlight-color` (default
`var(--lr-color-brand)`) — the outline color of a `cell-highlight` cell. The cell matching
`activeHighlightId` receives a private warning-color default because a `[data-active]` selector
can't be chained onto the `::part(cell-highlight)` the cell reaches this component's stylesheet
through. An inherited or direct public value remains authoritative across that boundary.

**Optional peer dependency:** install `papaparse` with `pnpm add papaparse`. The registry matches
`text/csv` and `.csv` filenames.

Importing `components/lr-csv-viewer.js` (this component's own registration entry) loads `<lr-csv-viewer>`'s class
module immediately. A granular consumer (not importing the `all.js` compatibility bundle) who wants
that deferred too can instead import
`@aceshooting/lyra-ui/components/viewers/csv-viewer/csv-viewer-register.js`, which installs the
same registration lazily and exports `CSV_VIEWER_TAG` (`'lr-csv-viewer'`) as a stable reference to
the tag it eventually registers.

Remote resources use `maxBytes`. By default, a quote-aware scan stops before PapaParse at 10,000
raw rows and 1,000 columns in any row; `maxRows` and `maxColumns` configure those limits. The
first row consumes the row budget whether displayed as the header or as a body row. The
1,000,000 aggregate-cell ceiling and 100-parser-diagnostic budget remain independent. Streaming
row callbacks enforce the same ceilings again. Exceeding a ceiling surfaces the localized
`documentPreviewResourceTooLarge` message instead of a partial grid. The fetched-text path yields
between dialect detection, structural admission and materialization; each parse pass remains
synchronous.

---

**Pointer-state tokens:** `--lr-csv-viewer-cell-action-hover-bg` (default `var(--lr-color-brand-quiet)`), `--lr-csv-viewer-cell-action-active-bg`.
