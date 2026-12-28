# Composing a live dashboard

The [browser example](../examples/dashboard.ts) mounts ordinary application regions around an
existing `lr-dashboard-grid`, with two keyed `lr-gen-view` children containing a table and a
peer-free `lr-lite-chart`. It introduces no dashboard custom element. Supply translated labels,
a `HostQueryRegistry`, the authenticated query context and any durable layout adapter.

`dashboard-binding.js` is the browser integration entry; use its granular import rather than the
provider-neutral package root. `DashboardGridBinding` validates the layout and panel documents,
keeps the same panel elements when the grid moves or resizes, and maps pinning to the grid's
public `locked` cell property. Its optional `persist(next, previous, signal)` callback must
independently authorize the write and compare the previous revision atomically. A failed write
keeps the old layout. Disposal aborts pending saves and prevents late results from applying.

The portable layout state contains only its format version, revision and panel geometry. Query
results and runtime callbacks are not part of that state. Store allowed personal state separately
through the application persistence policy.

## Query and filter contract

The example calls the registered semantic query with `category`, `offset` and `limit` parameters.
The host applies filtering and paging and returns an array of records shaped as
`{ c0: string, c1: number }` in `DashboardQueryResult.data`. Category identifiers must be nonempty
and unique within a returned page. The example validates these records before updating either
tile. It caps requested pages at 100 records and retains only the current page.

The shared category filter resets the requested offset and updates both the table and chart from
the same authorized response. A table's independent local filter and the personal note remain
untouched. `bindDashboardSelection()` (also on the registration-free `dashboard-selection.js`
entry) uses the canonical chart activation event once and maps stable record identities to table
selection. `setKeys(keys)` changes the plotted projection while
preserving off-page selections; supply a complete `availableIds` set as its second argument only
when the host knows which records still exist.

`pageSize` chooses the requested page size. `totalRows`, when supplied, is a host-owned bound for
paging; it is not inferred from generated content. Without a total, a full page permits another
request and a shorter page ends forward paging. If a filter changes the applicable count, the
host should provide the corresponding count in its application integration.

The page label receives both the requested offset and the offset of the retained rows. When a
new page fails or is cancelled, this distinction prevents the old rows from being labelled as a
fresh result for the requested page. Loading, partial data, errors, freshness, source timestamps,
sampling and aggregation are exposed through translated status/provenance callbacks. Superseded
or cancelled requests cannot update either tile. A viewer-context reset clears query data, detail
content, selection, shared filters and transient bound note state.

## Typed values and source details

Table columns may opt into `format: { kind: 'number', maximumFractionDigits: 3 }`,
`format: { kind: 'date', timeZone: 'UTC' }`, or
`format: { kind: 'datetime', timeZone: 'UTC' }`. The number format accepts finite numeric data,
never numeric strings. Date columns accept strict `YYYY-MM-DD`; datetime columns require ISO
`YYYY-MM-DDTHH:mm:ss[.fraction]Z` or an explicit `±HH:mm` offset, with one to three
fractional-second digits when present. Calendar dates display in UTC and
instants normalize their offset to UTC before display. Invalid dates and mismatched types retain
their original scalar text; null displays empty. Unformatted columns retain scalar text.

A number format may add a display `style`: `decimal` (the default), `currency`, `percent` or
`unit`, with `notation` (`standard` or `compact`) and `minimumFractionDigits` /
`maximumFractionDigits` (0-20). A `currency` column takes a three-letter uppercase ISO 4217
`currency`, a `currencyKey` naming the row field (`c0`-`c15`) that holds each row's code, or both:
a row whose field holds a valid code uses it, otherwise the column `currency` applies, otherwise
the value displays as a plain number. `currencyDisplay` is `symbol`, `narrowSymbol`, `code` or
`name`. A `percent` column expects a ratio (`0.25` displays as 25%). A `unit` column requires a
`unit` from the same list the `format` objects of other roles accept, with an optional
`unitDisplay` (`short`, `long` or `narrow`). Currency fields belong only to currency columns and
unit fields only to unit columns; a contradictory format fails that table's preparation.
A number format may also name its own `locale`, a BCP 47 language tag such as `de-CH` (at most 35
characters, checked with `Intl.getCanonicalLocales` when the table is prepared), which formats that
column instead of the view locale, for instance Swiss francs in a page shown in English. It changes
the display only: sorting and exported values are unchanged, and an invalid tag fails that table's
preparation.

```json
{ "key": "c1", "label": "Revenue", "sortable": true,
  "format": { "kind": "number", "style": "currency", "currencyKey": "c2", "maximumFractionDigits": 0 } }
```

Formatted columns sort by the raw value, never the displayed text: numbers compare numerically and
valid dates by their instant, so `200 €` sorts before `1 000 €`.

`exportViewData()` and `toCsv()` export the raw numbers too. A column with one fixed `currency` or
`unit` names it in its header (`Revenue (EUR)`). A `currencyKey` column keeps its plain label and is
followed by a `Revenue (Unit)` column (the `unit` export heading) holding each row's effective code:
the row's valid code, else the column `currency`, else empty, the same precedence as the display.
When the `currencyKey` field is itself an exported column and holds the effective code of every row,
no companion column is added. One missing or invalid code there brings the companion back, so each
amount keeps its currency. A number column with an explicit
`style` aligns at the inline end.

Table columns also take an optional `wrap` of `wrap` or `nowrap` (the `lr-table` column `wrap`). A
column without it keeps each value on one line (`nowrap`) when it has a `format` or its rows hold
only numbers, so short figures never break mid-value in a narrow panel; other columns keep the
table's own wrapping, and an explicit `wrap` always wins. A long text column that should wrap
inside a narrow panel sets `"wrap": "wrap"`:

```json
{ "caption": "Countries", "columns": [{ "key": "c0", "label": "Country", "wrap": "wrap" },
  { "key": "c1", "label": "Population", "sortable": true }], "rows": [{ "c0": "Luxembourg", "c1": 660809 }] }
```

Tables in narrow panels and with meaningful empty states take a few more bounded members.
A table column also takes `align` (`start` or `end`) and `priority` (`medium` or `low`, hidden first
when the table is too narrow; omitted means always visible); an explicit `align` beats the end
alignment of a styled number column. The table takes an initial sort, `sortKey` (a column `key`)
and `sortDir` (`asc` or `desc`), plus `emptyHeading` and `emptyDescription` for the no-rows state
and `errorHeading` and `errorDescription` for the state shown while `error` is true (text up to
256 and 512 characters, plain text only). `loading`, `error`, `errorHeading` and
`errorDescription` are host state (the role's `hostState`): prompts and model-facing schemas leave
them out unless asked with `includeHostState: true`, and views that set them keep validating. The initial sort is applied when the node appears or when
the authored sort changes, so a column the reader sorts later keeps its order across renders of
the view (the role's `initialProperties`; the same holds for the page size of a `data-grid`, a
closed `alert`, a folded `details` or `accordion-item`, and the value of a control the view does
not bind):

```json
{ "caption": "Hosts", "sortKey": "c1", "sortDir": "desc", "emptyHeading": "No hosts yet",
  "emptyDescription": "Add a host to see it here.",
  "columns": [{ "key": "c0", "label": "Host", "priority": "low" },
    { "key": "c1", "label": "Load", "sortable": true, "align": "end" }],
  "rows": [{ "c0": "web-1", "c1": 63 }] }
```

`data-grid` columns (from `dashboardCatalog()`) accept the same `format` object, keyed by their
`field`, plus optional integer `width` and `minWidth` in CSS pixels (48 to 960). The host maps each formatted
column to an `lr-data-grid` `formatter` in the view's locale, so the grid still searches, exports
and sorts the raw value (numbers numerically, dates chronologically), and a styled number column
aligns at the end unless the column sets its own `align`. `data-grid` also takes `sortKey` (a column
`field`) and `sortDir` as its initial sort, and the same host-state `loading`, `error`,
`errorHeading` and `errorDescription`; it has no
column `priority` or `wrap`, and its empty text is slot-only, so those stay unavailable:

```json
{ "label": "Orders", "searchTerm": "", "data": [{ "c0": "Acme", "c1": 1250, "c2": "USD" }],
  "columns": [{ "field": "c0", "label": "Customer", "width": 240 },
    { "field": "c1", "label": "Total", "sortable": true,
      "format": { "kind": "number", "style": "currency", "currency": "EUR", "currencyKey": "c2" } }] }
```

Formatting uses the generated view's inherited effective locale, including host locale changes,
except in a number column that names its own `locale`.
Rows and saved snapshots retain the raw numbers and ISO strings. Static SSR requires an explicit
`locale` option for formatted columns and uses the same formatter. Static Lit export currently
rejects formatted table and grid columns because that export has no host locale parameter.

Supply the example's `sources` option to render a source detail for each current numeric value.
It requires translated `label`, `unverified` and `citation(source)` strings, an
`available(source)` callback resolving the current viewer's access, and an `activate(source)`
callback opening the host's approved source view. There are no generated source URLs. The host
must independently reauthorize source activation. Missing, dangling or denied lineage renders the
translated unverified text without exposing the denied source label.

Each source detail uses the actual displayed response's `/index/c1` JSON Pointer. A new page or
shared filter replaces its source controls and resets the pointer to the returned page's local
index. Partial results retain citations only where that response supplies resolvable lineage;
global freshness metadata does not verify a value. Failed or cancelled requests retain sources
for the retained rows. Viewer resets and revocation clear the details with the rows; stale detached
controls cannot activate. Call `refreshSources()` after a source grant changes without a query
refresh. Availability is also checked again on every activation.

## Drilldown and return

Provide `authorizeDrilldown(recordId)` to enable row and chart activation as navigation. The host
checks every entry; an omitted callback leaves activation as selection, and a denied destination
keeps the overview visible with a translated status message. Destinations come from the current
validated records rather than arbitrary generated URLs.

The example uses `DashboardNavigation` for the parent frame and breadcrumbs. During drilldown,
the overview stays connected, hidden and inert, so its controls retain their edits and independent
filters. Pending query work is cancelled. Back reveals the same grid, restores scroll position
and returns focus to the original target or its surviving panel. The detail region contains plain
text for the authorized record. Disposal removes listeners and pending navigation work.

## Export

A `data-grid` with `sortKey` also needs `sort` in the properties of its mapping, or the export is refused.
`exportLyraTemplate()` requires an explicit mapping of public tags, imports and properties plus
host approval for each text/property literal. Actions and runtime bindings are omitted; missing
required values or names reject the export. Arbitrary host `prepareProperties` callbacks reject.
The canonical table adapter has a fixed reviewed export that creates the public table column
`cell` callbacks from admitted column keys; it never serializes a callback supplied by content.
The computed `timeZone` of a `format-date` node is exported only when the mapping lists `timeZone`
and the policy allows it; otherwise it is omitted with an `export.redacted` warning. A `tracker`
category that names a `variant` needs its live adapter, so that node rejects static export.
Some roles always set fixed properties: `alert` (`open`), `panel` (`expandable`, `collapsible`),
`rating`, `entity-card`, `graph`, `markdown`, `stream-status`, `generation-metrics` and
`number-input` (`value`). These are exported too, so the mapping has to list them and the policy has
to allow them; the export is rejected otherwise, because the result would not show the same thing.
The returned module exports `dashboardTemplate` and token-backed `dashboardStyles`.

The browser fixtures compile that module as an ES module and compare populated table cells,
chart inputs, literal text and structural styles against the generated view. These are bounded
synthetic workflows. Applications still qualify their own storage, authorization, data scale,
localization and assistive-technology behavior.

## Series colours and axis limits

One entity keeps one colour across a generated board through the shared `variant` vocabulary
(`neutral`, `brand`, `success`, `warning`, `danger`), never a raw colour or `var()` string. A dataset
of `series-chart`, `chart`, `radar-chart`, `horizontal-bar` and `bubble-chart` takes `variant`, which the
host maps to the theme token as that series' colour (slice charts colour per category, so a variant
on a `pie`, `doughnut` or `polarArea` dataset is ignored; a dataset without one keeps the automatic
palette). A `tracker` category takes `variant` the same way; its raw `color` token strings stay as a
deprecated alias, `variant` wins when both are set, and a category with neither is neutral:

```json
{ "label": "Temperature", "labels": ["Jan", "Feb"], "valueAxisGutter": 64, "maxLabels": 6,
  "datasets": [{ "label": "Paris", "data": [5, 6], "variant": "brand" },
    { "label": "Rome", "data": [8, 9], "variant": "danger" }] }
```

`series-chart` takes the same `valueAxisGutter` and `maxLabels` as `chart` (a number or `auto`):
a number `valueAxisGutter` is the least width in pixels of the value axis, so large tick labels
keep their room, and a number `maxLabels` thins the category labels evenly to at most that many
instead of truncating them. Radial and slice types and a horizontal chart's value axis ignore them.

A chart with several datasets always keeps its legend: `withoutLegend: true` on `series-chart`,
`donut-chart`, `radar-chart`, `horizontal-bar` or `bubble-chart`, or a missing `withLegend` on `chart`,
is overridden at render time, `validateView()` reports a `props.series-key` warning, and
`validateView(..., { normalize: true })` repairs the value.
