**Prepared whole-source data:** The full chart and its eight typed subclasses accept prepared
series/category summaries or a spatial source. Compatibility follows the effective type (`config.type` when supplied,
otherwise writable `type`), including after changing a typed tag's default:

| Effective type | Accepted prepared kind |
| --- | --- |
| `line` | `series` |
| `bar` | `series` or `categories` |
| `pie`, `doughnut`, `radar`, `polarArea` | `categories` |
| `scatter`, `bubble` | `spatial`, with linear scales; see the spatial contract below |

The following summary admission rules describe `series` and `categories`. A series descriptor supplies `revision`, series IDs/labels, whole-source `counts`
(`sourceCount`, `validCount`, `invalidCount`), full `xDomain`/`yDomain`, ordered `samples`, and an
exact `getPoint(ref, { signal })` reader. Samples carry `x`, `y`, original `sourceIndex` and
`breakBefore`; domains may be `null` for an all-invalid series. A category descriptor supplies
`revision`, whole-source `counts`, category IDs/labels, `categoryCounts`, aligned numeric series
values, and `aggregation: 'count' | 'sum' | 'mean' | 'host-defined'`. Category counts must conserve
the full valid observation count. Rendering and export do not enumerate or read the original
source. The generated accessible table and localized summary disclose that displayed values are
a summary and report whole-source valid/invalid counts. Series scales retain the supplied whole
domains; endpoint trend remains based on the original overview after an interior point reveal.

Admission copies the bounded summary and validates own data fields, unique IDs, safe counts,
finite domains/coordinates, sample order and gap flags. Sparse or accessor-backed descriptor
arrays are invalid; their accessors are not invoked. Each series/category collection admits at
most 1,000 entries before aggregate limits apply. IDs are limited to 256 UTF-16 units, labels to
1,024, and their combined metadata to 65,536. Malformed, incompatible or oversized summaries show
a localized visible error rather than falling back to legacy input or silently resampling.

`maxRecords` (normalized to 2–1,000) is a global peer-entry capacity across all series, not a
per-series sample target. Every line-gap separator consumes an entry. Series input requires
`maxRecords >= 5` and reserves two additional entries for an isolating separator and one exact
point: four overview points without gaps need at least six entries. Semantic samples including
the selected overlay stay within 9,000; rectangular generated-table data cells stay within 1,000,
including the overlay reservation across every series. Category values also share the global
peer-entry and rectangular-cell limits. An admitted descriptor reaches the plot and table without
a second sampling stage; line gaps stay disconnected.

The host owns the descriptor and its readers. After changing a host-authored descriptor or its
revision, assign `preparedData` again (the same identity is accepted) or call the chart's unnamed
`requestUpdate()`. The chart revalidates and captures a fresh bounded snapshot; unrelated
presentation changes reuse it. Setting `preparedData = null` cancels source work and restores the
current legacy inputs. Source replacement, explicit refresh, disconnect and adoption invalidate
pending readers; late replies cannot replace the current view. The chart retains one bounded
overview and one displayed refinement/overlay, while reader closures may retain host-owned source
data. These bounds do not release data retained by the host.

**Complete spatial scatter/bubble source:** supply `preparedData: LyraSpatialChartSource` to
`lr-chart`, `lr-scatter-chart` or `lr-bubble-chart` with an effective scatter/bubble type and
`scaleType: 'linear'` (the default). Other effective types, logarithmic scales and
`lr-lite-chart` reject this kind visibly; invalid spatial input never restores raw data silently.
`labels`, raw `datasets` and `config.data` are inactive. Effective `config.type` still has its
established precedence over writable `type`. Clearing `preparedData` restores the current raw
route. Existing series/category preparation and histogram distribution contracts are separate.

```ts
import type { LyraChartPreparedData } from
  "@aceshooting/lyra-ui/components/charts/chart/chart.class.js";
import type {
  LyraSpatialChartSource, LyraSpatialChartSeries, LyraSpatialChartPoint,
  LyraSpatialBounds, LyraSpatialBin, LyraChartSpatialPointSelectDetail,
  LyraSpatialBinSelectDetail,
} from "@aceshooting/lyra-ui/utilities/data-spatial.js";
```

`LyraSpatialChartSource` extends `LyraSpatialPointSource<LyraSpatialChartPoint>` with
`kind: 'spatial'`, readonly `series`, and optional `radiusDomain`. It supplies immutable `revision`
(nonempty string at most 256 UTF-16 units or finite number), safe nonnegative global `count`, and
complete `bounds: { minX, maxX, minY, maxY } | null`; bounds are finite/ordered and null exactly for
an empty source. Methods/metadata and returned payload fields must be own data properties:
`query({ signal, bounds, maxPoints, maxBins })` returns `{ points, bins, matchedCount }`, and
`getPoint(id, { signal })` returns an exact original point or `null`. Both accept synchronous or
PromiseLike results. Indexing, aggregation and provider backing storage remain host-owned.

A `LyraSpatialChartPoint` is `{ id, sourceIndex, seriesId, x, y, radius?, label? }`. ID is globally
unique across series, nonblank and at most 256 UTF-16 units. Original `sourceIndex` is a safe
zero-based index below `count`; x/y are finite within global bounds. Required `seriesId` names one
of 1–1,000 declared `LyraSpatialChartSeries { id, label, color? }` records. Series IDs are unique,
nonblank and at most 256 units, labels at most 1,024, optional scalar colors at most 256, and all
series metadata together at most 65,536. Point labels are at most 1,024 units. Every declared
series gets a stable dataset/legend position, including empty series; no per-series population is
inferred from representatives. Source colors/labels govern these datasets; missing colors use the
existing series palette. Bounded duplicate/conflicting records reject, while global uniqueness
and complete-source consistency remain provider obligations.

A `LyraSpatialBin` is `{ bounds, count }` with positive safe count. All bin counts sum exactly to
`matchedCount <= source.count`, accounting for every matching observation across all series.
Representatives are point overlays of that same population and never increase the total. Bins
can leave spatial holes but cannot overlap interiors; normal-axis ownership is half-open with
inclusive final viewport edges. Representatives must belong to a bin and cannot outnumber its
population. Empty/collapsed global axes retain their exact semantics; no artificial domain extent
is added. The summary exposes global count/bounds, current viewport count/bounds and, for bubbles,
the complete radius domain. It distinguishes complete all-series density from bounded overlays.

Bubble sources require an own `radiusDomain`: finite nonnegative `{ min, max }` for a nonempty
source, exactly `null` for an empty source. Every bubble point requires finite nonnegative
`radius` within that complete domain; missing radius rejects instead of borrowing a raw-point
default. Scatter permits absent/null radius metadata and absent radius; a supplied radius requires
a valid containing domain. Scatter still paints ordinary markers. Semantic radius, including very
large finite values, remains unchanged in events/table/export; only bubble paint radius is bounded
to finite plot geometry. Density count controls its separate fill, never bubble radius.

`viewport: LyraSpatialBounds | null = null` (property only) uses global bounds when null. An explicit
viewport must lie within them with positive span on each noncollapsed global axis; collapsed axes
stay exactly collapsed. `selectedPointId: string = ''` (property only) controls one exact overlay,
independently of imperative reveal. For normalized `M = maxRecords` (default/maximum 1,000), spatial
mode requires `M >= 3`. Two exact slots fit inside M; the remaining `A = M - 2` permits
`ceil(A / 2)` bins and `A - ceil(A / 2)` representatives: default 499 + 499 + two exact slots.
Unused quotas are not borrowed. Exact selected/revealed points deduplicate against representatives
and each other. The source is never width-resampled after admission. Per-query metadata is at most
997,000 UTF-16 units; series metadata, current/pending responses, exact records and bounded intent
strings share the existing 2,000,000-unit envelope. Query and exact lookup each allow one physically
unsettled call plus only the latest desired intent; ignored abort holds its permit until settlement.
No full point array, per-cell occupancy map or all-ID index is retained.

Source geometry uses private normalized linear peer axes to handle extreme finite coordinates
without overflow; displayed ticks, formatters, semantic data, table and events retain original
units. A collapsed axis paints at its center with its actual coordinate as the tick. Source data,
axes, linear type and x/y orientation cannot be overridden by geometry-changing raw config.
`zoomable` updates the semantic viewport on each axis selected by `zoom-axis` and queries that viewport. The default x-only mode preserves y. `resetZoom()` sets viewport null. Programmatic viewport
supports both axes; no pan interface is added.

`hiddenDatasets`/legend toggles hide declared-series point overlays only. Complete all-series density
and its counts remain unchanged, and the summary/legend explains this distinction. Hidden or
outside-viewport exact records can stay retained without drawing. The bounded table/CSV include
admitted records from hidden series; spoken table text marks those point series hidden.
`revealSourcePoint(id: string): Promise<boolean>` directly resolves an exact original ID, minimally
pans an explicit viewport while preserving its representable size, then makes that point keyboard
current and focuses the canvas. Null viewport stays global. It does not select, change controlled
visibility or emit activation. Hidden-series, missing, invalid, disconnected, canceled, obsolete or
unrepresentable-pan targets resolve `false`. The existing `LyraSeriesPointRef` overload remains for
ordered-series data and returns false for spatial input.

**Events:** Canvas keyboard navigation visits visible points, then density bins, using arrows/Home/End and
RTL-aware horizontal movement; Enter/Space activates the current bounded item. Point hits win over
density underneath. Exact/representative point activation emits noncancelable immutable
`lr-spatial-point-select` with `LyraChartSpatialPointSelectDetail`, shaped as `{ revision, point }`, preserving
original ID/sourceIndex/series/x/y/radius/label. Only admitted
representatives additionally emit `lr-point-activate`/`lr-datum-activate` with declared-series index
and current plotted point offset. Exact-only overlays do not invent plotted-record events.
Bin activation emits noncancelable immutable `lr-spatial-bin-select` with
`LyraSpatialBinSelectDetail { revision, bounds, count }`; bins never synthesize point events. `selectedPointId` stays controlled and programmatic writes are silent.

The generated long-form table uses one data cell per distinct admitted point or bin, plus its row
header; bins + points + exact overlays stay within M and the existing 1,000-cell bound. Point text
includes original source position/coordinates/radius; bin text includes count and bounds. Existing
data-table disclosure, fallback and slot behavior apply. Spatial `exportData('csv')` synchronously
exports only this bounded admitted snapshot, with header
`kind,seriesId,seriesLabel,id,sourceIndex,label,x,y,radius,minX,maxX,minY,maxY,count`.
Point rows leave bin fields blank; bin rows leave point fields blank. Hidden-series records remain
included. Numeric precision stays unlocalized by default; existing export formatters receive
original values and source index/label metadata for points, and strings remain formula-safe. No provider reads or full raw-source CSV is
implied. PNG follows the current rendered plot.

Same-reference `preparedData` assignment or keyless `requestUpdate()` refreshes the immutable
source; named presentation changes reuse accepted results. Replacement, type/budget/viewport
changes and lifecycle cancellation revoke obsolete requests/actions/reveals. Disconnect/adoption
clear ownership and reconnect uses current input. Provider closures may retain their own storage.
Appending remains inactive while preparedData is supplied.

**Exported spatial declarations:**

Inherited fields are repeated below to show each complete effective contract.

`LyraSpatialBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}`

`LyraSpatialPoint {
  readonly id: string;
  readonly sourceIndex: number;
  readonly x: number;
  readonly y: number;
}`

`LyraSpatialBin {
  readonly bounds: LyraSpatialBounds;
  readonly count: number;
}`

`LyraSpatialQuery<T extends LyraSpatialPoint> {
  readonly points: readonly T[];
  readonly bins: readonly LyraSpatialBin[];
  readonly matchedCount: number;
}`

`LyraSpatialPointSource<T extends LyraSpatialPoint> {
  readonly revision: LyraSourceRevision;
  readonly count: number;
  readonly bounds: LyraSpatialBounds | null;
  query(request: LyraSourceRequest & {
    readonly bounds: LyraSpatialBounds;
    readonly maxPoints: number;
    readonly maxBins: number;
  }): LyraSourceValue<LyraSpatialQuery<T>>;
  getPoint(id: string, request: LyraSourceRequest): LyraSourceValue<T | null>;
}`

`LyraSpatialChartPoint extends LyraSpatialPoint {
  readonly seriesId: string;
  readonly radius?: number;
  readonly label?: string;
  readonly id: string;
  readonly sourceIndex: number;
  readonly x: number;
  readonly y: number;
}`

`LyraSpatialChartSource extends LyraSpatialPointSource<LyraSpatialChartPoint> {
  readonly kind: 'spatial';
  readonly series: readonly LyraSpatialChartSeries[];
  readonly radiusDomain?: LyraNumericDomain | null;
  readonly revision: LyraSourceRevision;
  readonly count: number;
  readonly bounds: LyraSpatialBounds | null;
  query(request: LyraSourceRequest & {
    readonly bounds: LyraSpatialBounds;
    readonly maxPoints: number;
    readonly maxBins: number;
  }): LyraSourceValue<LyraSpatialQuery<LyraSpatialChartPoint>>;
  getPoint(id: string, request: LyraSourceRequest): LyraSourceValue<LyraSpatialChartPoint | null>;
}`

`LyraChartSpatialPointSelectDetail {
  readonly revision: LyraSourceRevision;
  readonly point: LyraSpatialChartPoint;
}`
