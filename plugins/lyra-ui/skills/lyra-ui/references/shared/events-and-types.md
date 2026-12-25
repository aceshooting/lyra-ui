# Events and TypeScript

## Events

Lyra-specific events are `lr-`-prefixed `CustomEvent`s (`lr-change`, `lr-input`, `lr-select`, …),
dispatched through `LyraElement`'s `protected emit<T>(name, detail?, options?)`: **bubbling,
composed, and non-cancelable by default**, with the payload on `event.detail`. A component that
offers a genuine veto point opts into `{ cancelable: true }` and checks `defaultPrevented` before
acting (as `lr-export-request` on `<lr-export-button>` does) — that is called out per component.
Value-changing form controls expose native `input`/`change` plus typed `lr-input`/`lr-change`
with `{ value, ... }` details. Input reports live edits; change reports commits; a discrete
selection reports both. Programmatic writes and form reset/restore are silent. Composite forms
publish their complete value and contain child notifications. Native input is an `Event` or
`InputEvent`, preserving editing metadata when applicable; native change is an `Event`. Read
structured values from the prefixed events. Known-date retains its documented native-event detail
for compatibility, and documented primitive exceptions keep their own event contract.

Non-form widgets may publish only `lr-change`; do not assume every interactive component supports
native form events. Submit/reset buttons have no value-edit quartet. Focus/blur bridges use native
`FocusEvent`. Each component section documents its exact event details and phases.
`preventDefault()` on a non-cancelable event does nothing.

The veto rule applies to Lyra-only request actions. Shared overlay `show`, `hide`, `after-show` and
`after-hide` lifecycle events, and native or upstream-pinned events, retain their own contracts.
Table resize notifications are always non-cancelable. `lr-tour-end` is a permanent,
non-cancelable after-close notification carrying `{ reason }`; `lr-tour-end-request` is the veto point.
Neither notification has a deprecation notice while the contract survives.

Every one of those names is also typed — per component through its own event map, and globally
through `@aceshooting/lyra-ui/events` for listeners on an ancestor, `document` or `window`. See
"TypeScript" below.

For event-detail compatibility fields removed in the v23-to-v24 upgrade,
use step 7 of the [archived migration checklist](https://github.com/aceshooting/lyra-ui/blob/main/docs/archive/llms/shared/v23-to-v24-migration.md#migrate-a-project-in-reviewable-steps).
Those nested detail fields are separate from deprecated event names and are not automatic renames.

## TypeScript

### Optional fields with `exactOptionalPropertyTypes`

Public option objects such as `LyraToastOptions` and `LyraMapControls` accept explicit
`undefined` for optional inputs that use the same behavior as omission. Pass the result of an
optional lookup directly, including for nested options such as
`LyraMapControls.attribution.customAttribution`:

```ts
import { toast, type LyraToastOptions } from "@aceshooting/lyra-ui/components/overlays/toast/toaster.js";
import type { LyraMapControls } from "@aceshooting/lyra-ui/components/lr-map.js";

function notifySaved(icon: LyraToastOptions["icon"]) {
  toast({ message: "Saved", icon });
}

function mapControls(customAttribution: string | undefined): LyraMapControls {
  return { attribution: { customAttribution } };
}
```

The same rule applies to optional fields of custom country, currency, time zone and unit catalog
rows, palette entries, slider mark labels, and optional dimensions on virtual overlay anchors.
An explicit `undefined` also clears supported writable overrides such as
`toolSelectDialog.searchPlaceholder`, `table.rowKey`, and `imageEditor.cropBox`.

Required inputs such as `LyraToastOptions.message` still need a value of their declared type.

### Reading a control in a Lit event handler

Accept an `Event` in the template listener and pass the component class to
`getLyraEventTarget()`. The return type follows that class, so the same helper gives you
`LyraInput.value` as a string and `LyraSwitch.checked` as a boolean. Importing each class from
its registration entry also defines the tag.

```ts
import { html } from "lit";
import { LyraInput } from "@aceshooting/lyra-ui/components/lr-input.js";
import { LyraSwitch } from "@aceshooting/lyra-ui/components/lr-switch.js";
import { getLyraEventTarget } from "@aceshooting/lyra-ui/utilities/event-target.js";

export function fields(saveName: (name: string) => void, saveEnabled: (enabled: boolean) => void) {
  return html`
    <lr-input label="Name" @lr-input=${(event: Event) => {
      const input = getLyraEventTarget(event, LyraInput);
      if (input) saveName(input.value);
    }}></lr-input>
    <lr-switch @change=${(event: Event) => {
      const control = getLyraEventTarget(event, LyraSwitch);
      if (control) saveEnabled(control.checked);
    }}>Enabled</lr-switch>
  `;
}
```

The helper checks the browser-visible `event.target` with `instanceof` and returns `null`
on a mismatch. A delegated listener can match a bubbling child. To handle only a listener's
own visible target, also check `event.target === event.currentTarget`. Across a shadow boundary
the browser can present the outer host as the target. The check also works for scoped subclasses.
When a component comes from another window or package copy, use its defining class.
For a generic component such as `LyraDataGrid`, check the shape of application-defined row data
before reading its fields. The constructor establishes the element class alone.

An inline `if (event.target instanceof LyraInput)` provides the same narrowing. To read
the element bearing the Lit binding, use `if (event.currentTarget instanceof LyraInput)`
inside the synchronous handler.

### Event types and listeners

- **Per-component event maps.** Both `addEventListener` and `removeEventListener` infer the
  event from the element’s `Lyra<Name>EventMap`. This works for function listeners and
  objects with a `handleEvent` method. Import the tag’s registration entry to bring its
  `HTMLElementTagNameMap` declaration into scope:
  ```ts
  import "@aceshooting/lyra-ui/components/lr-rating.js";
  const rating = document.querySelector("lr-rating");
  rating?.addEventListener("lr-change", event => console.log(event.detail.value.toFixed(1)));
  ```
  A literal tag name also gives `document.createElement("lr-rating")` its component type.
  For a class selector or a framework ref, supply `LyraRating` as the element type.
  An annotation such as `HTMLElement` discards the component-specific overloads.
- **Generics.** Row/item-carrying components are generic over their data type
  (`LyraTable<T>`, `LyraTableEventMap<T>`, …); annotate the element to keep `detail` payloads typed.
- **Setting object properties from templates** requires a property binding, never an attribute —
  see "Framework integration".
- **Framework template declarations are opt-in.** Import exactly the declaration entry your
  compiler uses once in its type graph:
  ```ts
  import type {} from "@aceshooting/lyra-ui/custom-elements-jsx"; // React 19 / JSX
  import type {} from "@aceshooting/lyra-ui/vue";
  import type {} from "@aceshooting/lyra-ui/svelte";
  ```
  Generated from the Custom Elements Manifest, these declarations type properties, attribute
  aliases, events, refs and CSS custom properties. On `lr-multi-split` this includes the
  launcher ID (`for`) and element reference (`trigger`).
  Each adapter uses declaration merging, emits empty JavaScript and registers no tags.
  The four maps below cover every tag in `keyof LyraComponentTypeMap`, including registration
  aliases. Each example defines a local alias for the imported interface and a generic lookup.
  Use the lookup to keep a wrapper's tag and props in sync.
- **Delegated listeners.** Import `@aceshooting/lyra-ui/events` once in your entry point or an
  included declaration file. It extends `GlobalEventHandlersEventMap` with `LyraGlobalEventMap`,
  so listeners on ancestors, `document` and `window` infer the event type.

  ```ts
  import "@aceshooting/lyra-ui/events";

  document.addEventListener("lr-sort", (event) => event.detail); // typed on document
  ```

  This is opt-in. On a table, `table.addEventListener('lr-sort', …)` always uses
  `LyraTableEventMap` through the `LyraElement` override.
- **Event aliases.** `@aceshooting/lyra-ui/events` exports `LyraGlobalEventMap` for typed helpers
  and a type per event. For example, `LyraSortEvent` unions the `lr-sort` entries of document-library,
  eval-dataset, eval-result, knowledge-base and table. The module emits only `export {};`, so
  these aliases have no runtime constructor for `new` or `instanceof`.
- **`instanceof` narrowing.** `@aceshooting/lyra-ui/event-classes` exports a class per Lyra event,
  such as `LyraStepChangeEvent` for `lr-step-change`. Each extends `LyraEvent`, a bubbling,
  composed `CustomEvent`. Use `instanceof` to match the event name and narrow `detail`.

  ```ts
  import { LyraChangeEvent } from "@aceshooting/lyra-ui/event-classes";

  document.addEventListener("lr-change", (event) => {
    if (event instanceof LyraChangeEvent) event.detail; // typed
  });
  ```

  Constructors take `(detail, options?)` with `LyraEventOptions { cancelable?: boolean }`.
  Use `new LyraChangeEvent(detail, { cancelable })` for tests or re-dispatch. Classes are
  tree-shakable and side-effect free. Components never import them. Their names match the
  aliases in `@aceshooting/lyra-ui/events`, so choose one subpath per file. Events from elements
  adopted by another window retain its `CustomEvent` constructor and still match.
- **Shared names.** Global entries for `lr-select`, `lr-selection-change` and other shared names
  union the dispatchers' types. To access more than their common `detail` fields, index one
  component's map.

  ```ts
  import type { LyraCommandPaletteEventMap } from "@aceshooting/lyra-ui/components/layout/command-palette/command-palette.class.js";

  type PaletteSelect = LyraCommandPaletteEventMap["lr-select"]; // the precise detail
  ```

  Native `blur`, `change`, `focus` and `input` keep their DOM types globally. Components type
  re-emitted events in their own maps.

**Boolean attributes.** False-default `with-*` and `without-*` names describe feature options.
Native passthrough and observable state keep their own vocabulary: `spellcheck` follows browser
semantics; `follow` on activity-feed, agent-workspace, chat-viewport, terminal, thinking-panel and
transcript-feed is the current scroll-follow state; `map.legendOpen` is disclosure state;
`poll-status.active` is runtime activity; `callout.open` is its current visibility; and
`pagination.hasNext` and `table.hasNext` report availability when a server total is unknown.
`accordion-item.isTabbable` is a property-only internal state, with no public attribute.
`number-input.withoutSpinButtons` intentionally hides duplicate browser spin chrome beside the
component's own steppers; its presence-based `true` default accepts the literal HTML value
`"false"`. These true-default properties remain intentional and accept that literal value.

### Large collection sources

Use `@aceshooting/lyra-ui/data-sources.js` for the type-only collection protocols, and
`@aceshooting/lyra-ui/utilities/data-preparation.js` for staged numeric preparation. Import the
specific component's registration separately and check its documented source property before
binding a provider. A protocol declaration does not imply that every component accepts it.
Legacy arrays, rolling windows, file previews and display caps retain their documented limits;
a capped prefix does not provide access to a million-record source.

The host owns each source and its indexes, storage and query work. Keep its revision, counts,
records and returned projections immutable for a request snapshot. Revisions are nonempty strings
or finite numbers; where present, counts, offsets and record orders are nonnegative safe integers.
Nonempty keys identify logical records, and a counted record's `order` is canonical source order
independent of query sorting. Cursor records instead carry only key/value identity.
A provider can generate or fetch a requested window without allocating an array for the entire collection.
Arbitrary work inside a host callback remains the host's responsibility.

For components that document these protocols, replace the source, reassign the same source, or
call keyless `requestUpdate()` to refresh. A changed revision becomes observable at that explicit
update; it is not polled. Source replacement, rebind, refresh, disconnect and document adoption
invalidate pending work and source-derived caches. Providers should settle promptly on
`context.signal` cancellation. Cancellation is advisory: a late reply must still belong to the
current source identity, revision and request before it can update the view. Page/query changes
invalidate their dependent work; unrelated presentation updates do not imply a full-source read.

Choose the access shape that matches the host's data:

- `LyraRangeSource<T>` reads exactly the requested in-bounds range. `LyraIndexedView<T>` also
  accepts the existing `LyraVirtualListIndexedSource<T>` for direct indexed access. Key lookup is
  optional for a generic range; `LyraHierarchyView<T>` requires direct key lookup so navigation
  does not scan the collection.
- `LyraPageSource<T, Q, Summary>` supplies globally queried pages, stable-key lookup and absolute
  query positions. `page` is zero-based; `locate` returns a zero-based index or `null`.
  `total` describes every query match, not loaded rows; group ranges describe the globally
  ordered query and facets describe the full source catalogue. A declared `Summary` is required
  in each result, while the default `undefined` summary can be omitted.
- `LyraCursorSource<T, Q>` supplies unknown-total continuation batches without `total`, `order`,
  lookup or locate. Its nonempty `scope` is an identity namespace; a compatible scope keeps keys
  meaningful across query/revision changes. `query(request: LyraCursorRequest<Q>)` receives
  `{ scope, revision, locale, signal, query, cursor, limit }` and resolves `LyraCursorResult<T>`:
  `{ rows: readonly LyraCursorRecord<T>[]; nextCursor: string | null }`, where each record is
  readonly `{ key: string; value: T }`. `cursor: null` starts a query and `nextCursor: null` ends
  continuation; nonempty string tokens remain opaque and may continue an empty/short batch. They do
  not promise another record or a total. The provider applies the full query before paging.
- `LyraTabularSource` has separate column metadata and zero-based body rows, using either
  `cellAt` or bounded rectangular `readCells`. `LyraWorkbookSource` names sheets separately.
  Search results use a bounded hit list, `total: null` when the global total is unknown, and
  `exhaustive: true` only when every matching hit is included. A header hit has `row: -1`.
- `LyraHierarchySource<T, Q, Summary>` returns an immutable visible-preorder projection with
  an opaque `state` token. `rows.count` is the visible logical count; `total` also includes
  collapsed nodes. Row `level`/`position` are one-based and `setSize` is the exact sibling
  count. Optional search and copy capabilities address the full requested source/scope, rather
  than only mounted rows.
- `LyraGraphSource<N, E>` separates full record paging from bounded scenes and optional overview
  bins. Global node/edge totals, scene coverage and displayed counts have distinct meanings;
  a neighborhood or aggregate scene is not a complete graph layout.

Cursor binding is supported by **`lr-document-library.cursorSource` only**; the type declaration
does not enable it on other provider components. Choose exactly one of that input and its
counted `dataSource`. The table shows the current batch, `sourcePage` is inactive, and
`sourceTotal` remains `null`, including at the end. No facet catalogue, match total, absolute
membership or global selection is inferred from batches. Selected IDs are explicit unverified
intent; page selection preserves off-page IDs and the host validates them before mutations. A
different scope clears prior intent; assign the new `cursorSource` before restoring selected IDs.

The document cursor adapter bounds requests to 1–500 rows (default 100), scope/string-revision/
token text to 8,192 UTF-16 units, and visited request-cursor history to 32 entries including current.
Previous refetches; Start over discards history. It retains no old page rows, persisted tokens or
prefetch work. `LyraCursorSourceStatus` and the frozen `LyraCursorNavigationState` expose only
`status`, `canGoBack`, `canGoForward`, `atEnd` and `historyTruncated`; tokens never enter public
navigation state or events. User search edits emit `lr-query-change` without a match count;
existing counted `lr-filter-change` keeps its numeric contract. Source reassignment, refresh,
query/locale/limit change or reconnect starts at `null`; named visual paints do not refetch.
Callbacks must settle promptly on abort because the physical query permit is held until actual
settlement. See [document-library](../components/lr-document-library.md) for row/input admission bounds,
retry semantics, method results, selection binding order and navigation parts.

Numeric helpers inspect all source positions in bounded chunks. Preparation has total O(n)
source-read work per pass, plus reducer work, even though each chunk and the retained result are
bounded. The default `batchSize` is 2,048 and its maximum is 8,192; it must be a positive safe
integer, with larger safe integers clamped. Helpers yield between chunks and check aborts around
asynchronous work and before publication. Each read must return an actual array of exactly the
requested size. Sparse holes are invalid positions; explicit own `undefined` may be classified by
a generic category selector. Observed count/revision changes, malformed replies, callback errors
and finite-sum overflow reject preparation. Payload immutability and replayability remain host
obligations. Results and nested result containers are frozen; source storage is not copied
wholesale or frozen. Scratch storage is bounded by a chunk and the output budgets. Series handles
retain their readers for exact lookup; other helper results contain no reader handles. Output
budget options require positive safe integers (series points require at least four), with larger
safe integers clamped to their documented maxima.

`counts.sourceCount` always counts original positions, `validCount` accepted observations, and
`invalidCount` the remainder. Displayed samples, categories, bins, words and waveform buckets
are separate summary sizes. An empty/all-invalid numeric domain is `null`. Preparation limits
do not change a component's own accepted input budget; check the component's documented route
before passing a prepared result.

- `prepareLyraSeriesData` scans each series once. Finite x/y pairs contribute full domains and
  counts; null/nonfinite/missing coordinates are invalid and remain gaps. The overview retains
  first/last valid points and index-partition y extrema in source order, preserving original x
  and `sourceIndex`. `breakBefore` is true on the first sample and whenever invalid positions
  occur between retained samples, including omitted segments. This overview can omit valid
  segments and is not an exact reconstruction. `maxPointsPerSeries` defaults to 500, requires
  at least 4 and clamps to 1,000. Requested capacity across all series must fit 9,000 samples;
  excess series/capacity rejects. Inputs must share a revision and have unique IDs; the series
  list must be nonempty, although a reader may have zero positions. IDs are nonblank and at
  most 256 UTF-16 code units, labels at most 1,024, with 65,536 combined metadata units.
  The result intentionally retains readers and their backing storage: `getPoint` reads exactly
  one original position, returning a valid pair or `null`, and rejects unknown/out-of-range
  references. The helper does not implement optional `queryRange`; hosts may provide indexed
  refinement for `[startIndex, endIndex)` separately.
- `prepareLyraCategoryData` scans once into at most 1,000 declared unique categories and one
  result series, using the same ID/label/metadata limits as series preparation. `count` ignores
  `valueOf` entirely; `sum` and `mean` require an own synchronous numeric `valueOf` callback.
  Null/non-string/empty/over-256-unit category IDs and nonfinite amounts are invalid.
  Unknown remaining IDs map to `otherCategoryId` only when that ID names a declared category;
  otherwise they are invalid.
  Other is a real aggregate with its own `categoryCounts`, not a sampled remainder. Means divide
  each category's accepted sum by its accepted count; empty categories have value zero. Selectors
  return scalar values and their computation cost is host-owned. The helper does not build an
  unbounded category-frequency map or accept `host-defined` as a reducer option.
- `prepareLyraHistogram` uses one pass for explicit finite strictly increasing edges, or two
  replayable passes for automatic `binCount` edges. There are at most 1,000 bins. Bins are
  half-open except the inclusive final upper edge, and `sum(binCounts) + belowCount + aboveCount`
  equals `validCount`. Every finite observation contributes, including explicit-edge outliers;
  the observed `domain` includes those outliers. Constant data gets a finite nonzero display
  interval while its observed domain stays unchanged. Empty/all-invalid automatic results have
  no edges or bins; explicit edges remain with zero bin counts. Unrepresentable distinct edges
  reject.
- `prepareLyraWordCloud` selects exact global top-K from an already aggregated weighted catalog,
  with `maxWords` default/maximum 150. Ties favor earlier source positions. IDs must be globally
  unique by host contract; bounded duplicate detection covers only retained candidates. Blank
  or over-256-unit IDs/text and negative/nonfinite weights are invalid. `totalWeight` includes
  every valid observation; `retainedWeight` covers only selected words. Chosen text exceeding
  16,384 UTF-16 units rejects; lower `maxWords` to reduce the result. The bounded heap adds
  O(n log K) reducer work; this helper does not tokenize or compute arbitrary word frequencies.
- `prepareLyraWaveform` scans once into positional interval maxima, with `maxBuckets`
  default/maximum 65,536. Finite amplitudes clamp to [0, 1]; invalid positions keep their time
  slots and contribute no peak. Each `[startIndex, endIndex)` interval covers original positions.
  `sampleCount` equals `sourceCount`. `firstAmplitude`/`lastAmplitude` refer to original
  endpoints, with `null` for invalid/absent endpoints. `duration` must be finite, nonnegative
  and describe the summarized media interval.

For example, a replayable reader can generate a million logical values while allocating only
the requested chunk. The resulting histogram is a full-source distribution with 100 displayed
bins; it is not a million-element array.

```ts
import { prepareLyraHistogram } from '@aceshooting/lyra-ui/utilities/data-preparation.js';
import type { LyraIndexedInput } from '@aceshooting/lyra-ui/utilities/data-preparation.js';

const input: LyraIndexedInput<number> = {
  revision: 'measurements-1',
  count: 1_000_000,
  read(start, count, { signal }) {
    signal.throwIfAborted();
    return Array.from({ length: count }, (_, offset) => (start + offset) % 100);
  },
};
const abort = new AbortController();
const distribution = await prepareLyraHistogram(input, {
  binCount: 100,
  signal: abort.signal,
});
console.log(distribution.counts.sourceCount, distribution.binCounts.length);
```

## Exported TypeScript contracts

These public interfaces and helpers are grouped by capability.

- **`data-sources-contracts`** — Public collection contracts from `data-sources.js`. These are type-only protocols; each component documents which source inputs it accepts. Inherited fields are repeated to show the complete effective request/row shape.

  `LyraSourceRevision = string | number`
  `LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
}`
  `LyraSourceRecord<T> {
  readonly key: string;
  readonly value: T;
  readonly order: number;
}`
  `LyraSourceSearchRequest extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly query: string;
  readonly limit: number;
}`
  `LyraSourceSearchResult<Hit> {
  readonly hits: readonly Hit[];
  readonly total: number | null;
  readonly exhaustive: boolean;
}`
  `LyraSourceRangeRequest extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly offset: number;
  readonly limit: number;
}`
  `LyraRangeSource<T> {
  readonly count: number;
  read(request: LyraSourceRangeRequest): Promise<readonly T[]>;
  indexOfKey?(key: string, context: LyraSourceContext): Promise<number | null>;
}`
  `LyraIndexedView<T> = LyraVirtualListIndexedSource<T> | LyraRangeSource<T>`
  `LyraHierarchyView<T> =
  | (LyraVirtualListIndexedSource<T> & {
      keyAt(index: number): string;
      indexOfKey(key: string | number): number;
    })
  | (LyraRangeSource<T> & {
      indexOfKey(key: string, context: LyraSourceContext): Promise<number | null>;
    })`
  `LyraSourceSummary<S> = [S] extends [undefined]
  ? { readonly summary?: undefined }
  : { readonly summary: S }`
  `LyraSourceCell = string | number | boolean | null | undefined`
  `LyraTabularColumn { readonly key: string; readonly label: string; }`
  `LyraTabularHit {
  readonly row: number;
  readonly column: number;
}`
  `LyraTabularReadRequest extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly row: number;
  readonly rowCount: number;
  readonly column: number;
  readonly columnCount: number;
}`
  `LyraTabularSourceBase {
  readonly revision: LyraSourceRevision;
  readonly rowCount: number;
  readonly columnCount: number;
  columnAt(index: number): LyraTabularColumn;
  rowKeyAt?(index: number): string;
  indexOfRowKey?(key: string): number;
  search?(request: LyraSourceSearchRequest): Promise<LyraSourceSearchResult<LyraTabularHit>>;
}`
  `LyraTabularSource = LyraTabularSourceBase & (
  | { cellAt(row: number, column: number): LyraSourceCell; readCells?: never }
  | { cellAt?: never; readCells(request: LyraTabularReadRequest): Promise<readonly (readonly LyraSourceCell[])[]> }
)`
  `LyraWorkbookHit extends LyraTabularHit {
  readonly row: number;
  readonly column: number;
  readonly sheetKey: string;
}`
  `LyraWorkbookSource {
  readonly revision: LyraSourceRevision;
  readonly sheets: readonly {
    readonly key: string;
    readonly name: string;
    readonly data: LyraTabularSource;
  }[];
  search?(request: LyraSourceSearchRequest): Promise<LyraSourceSearchResult<LyraWorkbookHit>>;
}`
  `LyraSourceFacet {
  readonly values: readonly { readonly key: string; readonly label: string; readonly count?: number }[];
  readonly total: number;
  readonly unavailableSelected: readonly string[];
}`
  `LyraSourceGroup {
  readonly key: string;
  readonly label: string;
  readonly startIndex: number;
  readonly itemCount: number;
}`
  `LyraPageRequest<Q> extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly page: number;
  readonly pageSize: number;
  readonly query: Q;
}`
  `LyraPageResult<T, Summary = undefined> = {
  readonly rows: readonly LyraSourceRecord<T>[];
  readonly total: number;
  readonly groups?: readonly LyraSourceGroup[];
  readonly tags?: LyraSourceFacet;
} & LyraSourceSummary<Summary>`
  `LyraPageSource<T, Q, Summary = undefined> {
  readonly revision: LyraSourceRevision;
  query(request: LyraPageRequest<Q>): Promise<LyraPageResult<T, Summary>>;
  lookup(keys: readonly string[], context: LyraSourceContext): Promise<readonly LyraSourceRecord<T>[]>;
  locate(key: string, query: Q, context: LyraSourceContext): Promise<number | null>;
}`
  `LyraHierarchyRow<T> {
  readonly key: string;
  readonly value: T;
  readonly parentKey: string | null;
  readonly level: number;
  readonly position: number;
  readonly setSize: number;
  readonly childCount: number;
  readonly expanded: boolean;
  readonly selected: boolean;
  readonly disabled?: boolean;
  readonly selectionState?: 'none' | 'partial' | 'all';
}`
  `LyraHierarchyAction =
  | { readonly type: 'reset' }
  | { readonly type: 'toggle'; readonly key: string; readonly expanded: boolean }
  | { readonly type: 'reveal'; readonly key: string }
  | { readonly type: 'select'; readonly key: string; readonly selected: boolean; readonly scope: 'item' | 'subtree' }`
  `LyraHierarchyRequest<Q> extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly query: Q;
  readonly state: string | null;
  readonly action: LyraHierarchyAction;
}`
  `LyraHierarchyProjection<T, Summary = undefined> = {
  readonly state: string;
  readonly total: number;
  readonly rows: LyraHierarchyView<LyraHierarchyRow<T>>;
  readonly focusIndex?: number;
} & LyraSourceSummary<Summary>`
  `LyraHierarchySource<T, Q, Summary = undefined> {
  readonly revision: LyraSourceRevision;
  project(request: LyraHierarchyRequest<Q>): Promise<LyraHierarchyProjection<T, Summary>>;
  search?(request: LyraSourceSearchRequest): Promise<LyraSourceSearchResult<{ readonly key: string }>>;
  copy?(request: LyraSourceContext & {
    readonly key: string | null;
    readonly scope: 'node' | 'subtree' | 'document';
    readonly maxBytes: number;
  }): Promise<string>;
}`
  `LyraInspectionNode {
  readonly name: string;
  readonly kind: 'object' | 'array' | 'scalar' | 'element' | 'attribute' | 'text' | 'comment' | 'processing-instruction';
  readonly value?: string;
  readonly path: string;
}`
  `LyraHierarchyQuery {
  readonly search: string;
  readonly hiddenKinds: readonly string[];
}`
  `LyraTraceSourceSummary { readonly startMs: number; readonly endMs: number; }`
  `LyraTaskSourceSummary { readonly total: number; readonly completed: number; }`
  `LyraSourceBounds { readonly x: number; readonly y: number; readonly width: number; readonly height: number; }`
  `LyraGraphSourceQuery {
  readonly kind: 'nodes' | 'edges';
  readonly search: string;
  readonly centerKey: string | null;
  readonly direction: 'in' | 'out' | 'both';
  readonly nodeTypes: readonly string[];
}`
  `LyraGraphRecord<N, E> =
  | { readonly kind: 'node'; readonly value: N }
  | { readonly kind: 'edge'; readonly value: E }`
  `LyraGraphSourceSummary { readonly nodes: number; readonly edges: number; }`
  `LyraGraphSceneRequest extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly mode: 'neighborhood' | 'viewport';
  readonly centerKey: string | null;
  readonly bounds: LyraSourceBounds | null;
  readonly nodeLimit: number;
  readonly edgeLimit: number;
  readonly includeKeys: readonly string[];
}`
  `LyraGraphScene<N, E> {
  readonly nodes: readonly { readonly key: string; readonly value: N; readonly position?: { readonly x: number; readonly y: number; readonly z?: number } }[];
  readonly edges: readonly { readonly key: string; readonly value: E; readonly source: string; readonly target: string }[];
  readonly total: LyraGraphSourceSummary;
  readonly coverage: 'complete' | 'neighborhood' | 'aggregate';
  readonly worldBounds: LyraSourceBounds | null;
}`
  `LyraGraphOverview {
  readonly bounds: LyraSourceBounds;
  readonly bins: readonly { readonly bounds: LyraSourceBounds; readonly count: number }[];
}`
  `LyraGraphSource<N, E> {
  readonly revision: LyraSourceRevision;
  readonly records: LyraPageSource<LyraGraphRecord<N, E>, LyraGraphSourceQuery, LyraGraphSourceSummary>;
  scene(request: LyraGraphSceneRequest): Promise<LyraGraphScene<N, E>>;
  overview?(request: LyraSourceContext & { readonly limit: number }): Promise<LyraGraphOverview>;
}`
  `LyraCursorRecord<T> {
  readonly key: string;
  readonly value: T;
}`
  `LyraCursorRequest<Q> extends LyraSourceContext {
  readonly revision: LyraSourceRevision;
  readonly locale: string;
  readonly signal: AbortSignal;
  readonly scope: string;
  readonly query: Q;
  readonly cursor: string | null;
  readonly limit: number;
}`
  `LyraCursorResult<T> {
  readonly rows: readonly LyraCursorRecord<T>[];
  readonly nextCursor: string | null;
}`
  `LyraCursorSource<T, Q> {
  readonly revision: LyraSourceRevision;
  readonly scope: string;
  query(request: LyraCursorRequest<Q>): Promise<LyraCursorResult<T>>;
}`
  `LyraCursorSourceStatus = 'idle' | 'loading' | 'ready' | 'error'`
  `LyraCursorNavigationState {
  readonly status: LyraCursorSourceStatus;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  readonly atEnd: boolean;
  readonly historyTruncated: boolean;
}`

- **`utilities-data-preparation-contracts`** — Public staged numeric helpers and result contracts from `utilities/data-preparation.js`. Preparation reads the full immutable source in bounded chunks; retained summaries are distinct from source counts. Inherited fields are repeated for reference. Defaulted options may be omitted.

  `LyraSourceValue<T> = T | PromiseLike<T>`
  `LyraSourceRequest { readonly signal: AbortSignal; }`
  `LyraIndexedInput<T> {
  readonly revision: LyraSourceRevision;
  readonly count: number;
  read(start: number, count: number, request: LyraSourceRequest): LyraSourceValue<readonly T[]>;
}`
  `LyraPreparationOptions {
  readonly signal?: AbortSignal;
  readonly batchSize?: number;
}`
  `LyraObservationCounts {
  readonly sourceCount: number;
  readonly validCount: number;
  readonly invalidCount: number;
}`
  `LyraNumericDomain { readonly min: number; readonly max: number; }`
  `LyraSeriesObservation { readonly x: number; readonly y: number | null; }`
  `LyraSeriesSample extends LyraSeriesObservation {
  readonly x: number;
  readonly y: number | null;
  readonly sourceIndex: number;
  readonly breakBefore: boolean;
}`
  `LyraPreparedSeries {
  readonly id: string;
  readonly label: string;
  readonly counts: LyraObservationCounts;
  readonly xDomain: LyraNumericDomain | null;
  readonly yDomain: LyraNumericDomain | null;
  readonly samples: readonly LyraSeriesSample[];
}`
  `LyraSeriesRangeRequest extends LyraSourceRequest {
  readonly signal: AbortSignal;
  readonly seriesId: string;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly maxPoints: number;
}`
  `LyraSeriesPointRef { readonly seriesId: string; readonly sourceIndex: number; }`
  `LyraPreparedSeriesData {
  readonly kind: 'series';
  readonly revision: LyraSourceRevision;
  readonly series: readonly LyraPreparedSeries[];
  getPoint(ref: LyraSeriesPointRef, request: LyraSourceRequest): LyraSourceValue<LyraSeriesObservation | null>;
  queryRange?(request: LyraSeriesRangeRequest): LyraSourceValue<readonly LyraSeriesSample[]>;
}`
  `LyraPreparedCategoryData {
  readonly kind: 'categories';
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly categories: readonly { readonly id: string; readonly label: string }[];
  readonly categoryCounts: readonly number[];
  readonly series: readonly { readonly id: string; readonly label: string; readonly values: readonly number[] }[];
  readonly aggregation: 'count' | 'sum' | 'mean' | 'host-defined';
}`
  `LyraHistogramDistribution {
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly domain: LyraNumericDomain | null;
  readonly edges: readonly number[];
  readonly binCounts: readonly number[];
  readonly belowCount: number;
  readonly aboveCount: number;
}`
  `LyraWeightedWord { readonly id: string; readonly text: string; readonly weight: number; }`
  `LyraPreparedWordCloud {
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly totalWeight: number;
  readonly retainedWeight: number;
  readonly words: readonly LyraWeightedWord[];
}`
  `LyraPreparedWaveform {
  readonly revision: LyraSourceRevision;
  readonly counts: LyraObservationCounts;
  readonly sampleCount: number;
  readonly duration: number;
  readonly buckets: readonly { readonly startIndex: number; readonly endIndex: number; readonly maxAmplitude: number }[];
  readonly firstAmplitude: number | null;
  readonly lastAmplitude: number | null;
}`
  `countPreparedSeriesEntries(data: Pick<LyraPreparedSeriesData, 'series'>): number`
  `prepareLyraSeriesData(
  series: readonly { readonly id: string; readonly label: string; readonly input: LyraIndexedInput<LyraSeriesObservation> }[],
  options: LyraPreparationOptions & { readonly maxPointsPerSeries?: number | undefined; readonly maxTotalEntries?: number | undefined } = {},
): Promise<LyraPreparedSeriesData>`
  `prepareLyraCategoryData<T>(
  input: LyraIndexedInput<T>,
  options: LyraPreparationOptions & {
    readonly categories: readonly { readonly id: string; readonly label: string }[];
    readonly seriesId: string;
    readonly seriesLabel: string;
    readonly categoryOf: (value: T, sourceIndex: number) => string | null;
    readonly otherCategoryId?: string;
  } & (
    | { readonly aggregation: 'count'; readonly valueOf?: (value: T, sourceIndex: number) => unknown }
    | { readonly aggregation: 'sum' | 'mean'; readonly valueOf: (value: T, sourceIndex: number) => number | null }
  ),
): Promise<LyraPreparedCategoryData>`
  `prepareLyraHistogram(
  input: LyraIndexedInput<number>,
  options: LyraPreparationOptions & ({ readonly edges: readonly number[] } | { readonly binCount: number }),
): Promise<LyraHistogramDistribution>`
  `prepareLyraWordCloud(
  input: LyraIndexedInput<LyraWeightedWord>,
  options: LyraPreparationOptions & { readonly maxWords?: number } = {},
): Promise<LyraPreparedWordCloud>`
  `prepareLyraWaveform(
  input: LyraIndexedInput<number>,
  options: LyraPreparationOptions & { readonly duration: number; readonly maxBuckets?: number },
): Promise<LyraPreparedWaveform>`

- **`ai-adapters-a2ui-contracts`**
  `A2UiAdapterLimits {
  maxComponents: number;
  maxDepth: number;
  maxOutputNodes: number;
  maxChildrenPerComponent: number;
  maxNodes: number;
  maxBytes: number;
  maxStringCharacters: number;
}`
  `A2UiLikeAction {
  id: string;
  payload?: unknown;
}`
  `A2UiLikeComponent {
  id: string;
  type: string;
  props?: Record<string, unknown>;
  text?: string;
  children?: string[];
  action?: A2UiLikeAction;
}`
  `A2UiLikeSurface {
  surfaceId?: string;
  rootId: string;
  components: A2UiLikeComponent[];
  data?: unknown;
}`
  `A2UiAdapterResult {
  readonly version: '2';
  readonly root: LyraWidgetNode;
  readonly bindingState?: unknown;
}`
  `adaptA2UiSurface(surface: unknown, typeMap: unknown, limits: LimitOverrides<A2UiAdapterLimits> = {}): A2UiAdapterResult | null`

- **`ai-adapters-ag-ui-contracts`**
  `AgUiAdapterLimits {
  maxBufferedTools: number;
  maxBufferedMessages: number;
  maxToolArgumentBytes: number;
  maxTextDeltaCharacters: number;
  maxDepth: number;
  maxNodes: number;
  maxBytes: number;
  maxStringCharacters: number;
}`
  `AgUiLikeEvent {
  type: string;
  eventId?: string;
  runId?: string;
  messageId?: string;
  role?: string;
  delta?: unknown;
  toolCallId?: string;
  toolCallName?: string;
  result?: unknown;
  message?: string;
  code?: string;
  snapshot?: unknown;
  messages?: unknown[];
  name?: string;
  value?: unknown;
  activityType?: string;
  content?: unknown;
  replace?: boolean;
  patch?: unknown[];
}`
  `AgUiCustomEvent {
  name: string;
  value: unknown;
}`
  `AgUiCustomEventTarget {
  messageId: string;
  partId: string;
}`
  `AgUiAdapterOptions {
  customEventTarget?: (event: AgUiCustomEvent) => AgUiCustomEventTarget | null;
}`

- **`ai-adapters-ai-sdk-contracts`**
  `adaptAiSdkMessage(message: unknown, limits?: LimitOverrides<AiSdkAdapterLimits>): ChatMessage | null`
  `AiSdkAdapterLimits {
  maxParts: number;
  maxDepth: number;
  maxNodes: number;
  maxBytes: number;
  maxStringCharacters: number;
}`
  `AiSdkLikeMessage {
  id: string;
  role: string;
  parts?: unknown[];
  metadata?: Record<string, unknown>;
}`

- **`ai-runtime-contracts`**
  `AgentStreamLimits {
  maxMessages: number;
  maxPartsPerMessage: number;
  maxTools: number;
  maxDeltaCharacters: number;
  maxTextCharactersPerPart: number;
  maxIdentifierCharacters: number;
  maxStatusMessageCharacters: number;
  maxPatchOperations: number;
  maxSnapshotDepth: number;
  maxSnapshotNodes: number;
  maxSnapshotBytes: number;
  maxRetainedBytes: number;
}`
  `AgentStreamState {
  generation: number;
  cursor: number;
  limits: Readonly<AgentStreamLimits>;
  runId?: string;
  interruption?: MessagePartInterruption;
  status: AgentStatus;
  messages: ChatMessage[];
  tools: ToolInvocation[];
  sharedState: unknown;
  error?: { message: string; code?: string };
}`
  `applySharedStatePatch(value: unknown, patch: readonly JsonPatchOperation[], limits: LimitOverrides<AgentStreamLimits> = {}): unknown`
  `createAgentStreamState(limits?: LimitOverrides<AgentStreamLimits>): AgentStreamState`
  `parseJsonPatch(value: unknown, limits: LimitOverrides<AgentStreamLimits> = {}): JsonPatchOperation[] | null`
  `reduceAgentStreamEvents(state: AgentStreamState, events: readonly AgentStreamEvent[]): AgentStreamState`
  `reduceAgentStream(state: AgentStreamState, event: AgentStreamEvent): AgentStreamState`

- **`ai-snapshot-contracts`**
  `LimitOverrides<Limits> = { [Key in keyof Limits]?: Limits[Key] | undefined }`. Omitted and
  undefined overrides use the default limit. Import from `@aceshooting/lyra-ui/ai`.
  `createProviderSnapshotBudget(limits: LimitOverrides<ProviderSnapshotLimits> = {}): ProviderSnapshotBudget`
  `ProviderSnapshotBudget {
  readonly limits: Readonly<ProviderSnapshotLimits>;
  bytes: number;
  nodes: number;
}`
  `ProviderSnapshotLimits {
  maxDepth: number;
  maxNodes: number;
  maxBytes: number;
  maxStringCharacters: number;
}`
  `resolveProviderSnapshotLimits(limits: LimitOverrides<ProviderSnapshotLimits> = {}): Readonly<ProviderSnapshotLimits>`
  `snapshotProviderValue<T = unknown>(value: unknown, budget: ProviderSnapshotBudget = createProviderSnapshotBudget()): ProviderSnapshotResult<T>`

- **`ai-types-contracts`**
  `AgentRun {
  id: string;
  status: AgentStatus;
  startedAt?: number;
  endedAt?: number;
  model?: string;
  costEstimate?: number;
  steps: readonly AgentStep[];
}`
  `AgentStatus {
  kind: AgentStatusKind;
  message?: string;
}`
  `AgentStep {
  id: string;
  kind: string;
  label: string;
  status: AgentStatus;
  startedAt?: number;
  endedAt?: number;
}`
  `AttachmentMessagePart {
  type: 'attachment';
  document: DocumentRef;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `AudioMessagePart {
  type: 'audio';
  src?: string;
  transcript?: string;
  mimeType?: string;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `CancelEventDetail {
  reason?: string;
}`
  `ChatMessage {
  id: string;
  role: ChatMessageRole;
  status?: ChatMessageStatus;
  timestamp?: Date | string;
  text?: string;
  attachments?: readonly DocumentRef[];
  parts?: readonly MessagePart[];
  metadata?: Record<string, unknown>;
}`
  `Citation {
  id: string;
  chunkId?: string;
  sourceId?: string;
  span?: { start: number; end: number };
  label?: string;
  locator?: DocumentLocator;
  answerRange?: { start: number; end: number };
  quote?: string;
  metadata?: Record<string, unknown>;
}`
  `CitationMessagePart {
  type: 'citation';
  citation: Citation;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `CitationSelectEventDetail {
  citation: Citation;
}`
  `DataMessagePart {
  type: 'data';
  name?: string;
  data: unknown;
  widget?: never;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `DocumentRef {
  id: string;
  name: string;
  mimeType?: string;
  uri?: string;
  version?: string;
}`
  `ErrorMessagePart {
  type: 'error';
  message: string;
  code?: string;
  retryable?: boolean;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ExportEventDetail {
  format: string;
}`
  `GroundedClaim {
  id: string;
  text: string;
  status: GroundedClaimStatus;
  citationIds: readonly string[];
  answerRange?: { start: number; end: number };
  confidence?: number;
  explanation?: string;
}`
  `GroundingAssessment {
  supportedClaims: number;
  unsupportedClaims: number;
  coverage: number;
  confidence?: number;
  warnings?: readonly string[];
  claims?: readonly GroundedClaim[];
}`
  `MessagePartBase {
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ReasoningMessagePart {
  type: 'reasoning';
  text: string;
  collapsed?: boolean;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `RetrievalChunk {
  id: string;
  text: string;
  score: number;
  source: DocumentRef;
  metadata?: Record<string, unknown>;
  rank?: number;
  locator?: DocumentLocator;
  queryId?: string;
  stage?: string;
  traceId?: string;
  scores?: RetrievalScoreBreakdown;
}`
  `RetrievalProgressEventDetail {
  queryId: string;
  stage: string;
  progress?: number;
}`
  `RetrievalQuery {
  text: string;
  filters?: Record<string, unknown>;
  mode: 'vector' | 'keyword' | 'hybrid';
  scope?: string[];
}`
  `RetrievalScoreBreakdown {
  dense?: number;
  sparse?: number;
  rerank?: number;
  final: number;
}`
  `RetryEventDetail {
  attempt: number;
  messageId?: string;
}`
  `RunLifecycleEventDetail {
  runId: string;
  status: AgentStatus;
}`
  `TextMessagePart {
  type: 'text';
  text: string;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ToolApprovalEventDetail {
  invocationId: string;
  approved: boolean;
}`
  `ToolCallMessagePart {
  type: 'tool-call';
  invocation: ToolInvocation;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ToolInvocation {
  id: string;
  name: string;
  displayName?: string;
  args: Record<string, unknown>;
  status: ToolStatus;
  result?: unknown;
  error?: string;
  startedAt?: number;
  endedAt?: number;
  redactedFields?: readonly string[];
}`
  `ToolResultErrorMessagePart {
  error: string;
  result?: unknown;
  type: 'tool-result';
  invocationId: string;
  name?: string;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `ToolResultSuccessMessagePart {
  result: unknown;
  error?: never;
  type: 'tool-result';
  invocationId: string;
  name?: string;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `WidgetMessagePart {
  type: 'data';
  name?: string;
  data?: never;
  widget: unknown;
  id: string;
  state?: MessagePartState;
  interruption?: MessagePartInterruption;
  metadata?: Record<string, unknown>;
}`
  `MessagePartInterruption {
  resumable: boolean;
  reason?: string;
}`

- **`autoloader-contracts`**
  `AutoloaderErrorEventDetail {
  readonly error: unknown;
  readonly tag: AutoloadableTagName;
  readonly optionalPeers: readonly string[];
}`
  `AutoloaderEventDetail {
  readonly tag: AutoloadableTagName;
  readonly optionalPeers: readonly string[];
}`
  `AutoloaderOptions {
  readonly optionalPeers?: AutoloaderOptionalPeers;
  readonly events?: boolean;
  readonly maxConcurrency?: number;
  readonly maxElements?: number;
  readonly maxRoots?: number;
  readonly maxDepth?: number;
  readonly maxWork?: number;
}`
  `AutoloaderTraversalErrorEventDetail {
  readonly limit: RenderedTreeTraversalLimit;
  readonly maximum: number;
  readonly error: Error;
}`
  `discover(root?: LyraDefinitionRoot | undefined, options?: AutoloaderOptions): Promise<readonly AutoloadableTagName[]>`
  `start(root?: LyraDefinitionRoot | undefined, options?: AutoloaderOptions): Promise<readonly AutoloadableTagName[]>`
  `stop(): void`

- **`custom-elements-jsx-contracts`** — React 19 JSX props by tag.
  `type ButtonProps = LyraReactIntrinsicElements['lr-button']` resolves to `LyraButtonReactProps`,
  including the JSX tag's event handlers and ref.

  `type LyraReactIntrinsicElements = import('@aceshooting/lyra-ui/custom-elements-jsx').LyraReactIntrinsicElements`

  `type LyraReactIntrinsicElementsEntry<Tag extends keyof LyraReactIntrinsicElements> = LyraReactIntrinsicElements[Tag]`

- **`internal-ansi-contracts`**
  `AnsiStyles {
  bold: boolean;
  dim: boolean;
  italic: boolean;
  underline: boolean;
  inverse: boolean;
  fg?: string;
  bg?: string;
}`

- **`internal-canvas-color-contracts`**
  `resolveCanvasColor(scope: Element, color: string, fallback: string): string`
  `resolveCanvasColors(scope: Element, colors: Iterable<string>, fallback: string): string[]`

- **`internal-document-tokens-contracts`**
  `adoptLyraTokens(root: Document | ShadowRoot): void`
  Adopts the document token layer into a document or shadow root. Idempotent; see "Application
  shadow roots" in the styles and tokens guide for when a root needs it.

- **`internal-theme-scopes-contracts`**
  `findUnscopedThemeInputs(root?: Document | DocumentFragment | Element): Element[]`
  Lists elements that set an inline `--lr-theme-*` input the layer consumes without being a theme
  scope. Reads inline styles only and logs nothing.

- **`internal-localization-runtime-contracts`**
  `getLyraLocaleDirection(locale: string): LyraLocaleDirection`
  `getLyraLocale(): string`
  `getRegisteredLyraLocaleKeys(locale: string): readonly string[]`
  `getRegisteredLyraLocales(): readonly string[]`
  `registerLyraLocale(locale: string, strings: LyraLocaleStrings, meta?: LyraLocaleMeta): void`
  `resolveLyraDirection(host: Element): 'ltr' | 'rtl'`
  `resolveLyraLocale(host: Element): string`
  `setLyraLocale(locale: string): void`
  `subscribeLyraLocaleRegistry(listener: () => void): () => void`
  `registerLyraLocaleDelta(locale: string, parent: string, strings: LyraLocaleStrings, meta?: LyraLocaleMeta): void`

- **`internal-localization-types-contracts`**
  `LyraLocaleMeta {
  dir?: LyraLocaleDirection;
  name?: string;
}`

- **`internal-localization-contracts`**
  `resolveLyraString(host: Element, key: string, overrides?: LyraLocaleStrings, fallback?: string, values?: Record<string, string | number>): string`

- **`locale-names-contracts`**
  `localeNativeName(id: string): string | undefined`
  `localeEnglishName(id: string): string | undefined`
  `localeDefaultRegion(id: string): string | undefined`

- **`internal-node-type-style-contracts`**
  `LyraNodeTypeStyle {
  readonly id: string;
  readonly label: string;
  readonly color?: string;
  readonly shape?: 'circle' | 'square' | 'diamond';
}`

- **`internal-registered-animation-contracts`**
  `RegisteredAnimationSpec {
  keyframes: Keyframe[];
  rtlKeyframes?: Keyframe[] | undefined;
  durationProperties: readonly string[];
  easingProperties?: readonly string[] | undefined;
  fallbackDuration?: number | undefined;
  fallbackEasing?: string | undefined;
  options?: KeyframeAnimationOptions | undefined;
}`

- **`internal-text-viewer-target-contracts`**
  `LyraSearchChangeDetail {
  query: string;
  matchCount: number;
  matchCountExact: boolean;
  activeIndex: number;
}`
  `LyraTextViewerTarget {
  search(query: string): Promise<number>;
  searchNext(): Promise<boolean>;
  searchPrevious(): Promise<boolean>;
  clearSearch(): void;
  highlights: readonly LyraHighlight[];
  activeHighlightId: string | null;
  anchor: LyraAnchor | string | null;
  readonly anchorKinds: readonly LyraAnchorKind[];
  scrollToAnchor(target: LyraAnchor | string): Promise<boolean>;
}`

- **`internal-text-quote-contracts`**
  The searchable text scope a text viewer builds for `search()` and quote anchors; a viewer subclass
  returns it from its protected `buildTextScope()` hook. `truncated` means later content was not
  indexed, so a match count is only a lower bound.

  `TextOffsetMapping {
  text: string;
  expansions: Uint32Array | number[];
}`
  `TextQuoteScope {
  text: string;
  segments: TextQuoteSegment[];
  truncated: boolean;
  globalNormalization?: TextOffsetMapping;
}`

- **`ssr-contracts`**
  `buildLyraSsrStaticSafety(tags: readonly string[], tagCapabilities: Readonly<Record<string, LyraSsrTagCapabilities>>, auditedStaticSafeTags: readonly string[]): LyraSsrStaticSafetyResult`
  Fail-closed classifier behind `LYRA_SSR_STATIC_SAFETY`/`getLyraSsrStaticSafety`: a tag present in
  neither a non-empty `tagCapabilities` entry nor `auditedStaticSafeTags` is reported in the result's
  `unaudited` list instead of silently defaulting to `'static-safe'`. Pure and fixture-friendly --
  `scripts/check-ssr.mjs` calls it with the real inventory, tests call it with small fixture lists.
  `deriveLyraSsrStaticSafety(capabilities: LyraSsrTagCapabilities): LyraSsrStaticSafety`
  Derives static safety from one tag's capability record: any `'after-hydration'`/`'client-only'`
  entry makes it `'hydration-required'`; an empty record defaults to `'static-safe'`. That empty-
  record default is only valid for a record already known to reflect a completed review (as
  `LYRA_SSR_TAG_CAPABILITIES` entries do) -- `buildLyraSsrStaticSafety()` does not rely on it for a
  tag missing from that record entirely, which it instead routes through `auditedStaticSafeTags`.
  `diagnoseLyraHydration(root?: ParentNode): Promise<readonly LyraHydrationDiagnostic[]>`
  `getLyraSsrMode(tagName: string): LyraSsrMode | undefined`
  `getLyraSsrStaticSafety(tagName: string): LyraSsrStaticSafety | undefined`
  Returns the static-safety classification for a `render-and-hydrate` Lyra tag, or `undefined` for a
  tag outside that tier. See "SSR and declarative shadow DOM" above for the full write-up.
  `LyraHydrationDiagnostic {
  element: Element;
  tag: string;
  mode: LyraSsrMode;
  status: LyraHydrationStatus;
  error?: unknown;
}`
  `LyraLitElementRendererConstructor {
  new (tagName: string): object;
  readonly prototype: object;
  matchesClass(constructor: CustomElementConstructor, tagName: string, attributes: Map<string, string>): boolean;
}`
  `LyraSsrClientRenderReason {
  code: LyraSsrClientRenderReasonCode;
  detail: string;
}`
  `LyraSsrStaticSafetyResult {
  classification: Readonly<Record<string, LyraSsrStaticSafety>>;
  unaudited: readonly string[];
}`
  Return shape of `buildLyraSsrStaticSafety()`: `classification` holds one entry per classified tag
  (a tag absent from it was neither capability-bearing nor audited), and a non-empty `unaudited`
  means the check must fail closed.
  `lyraSsrElementRenderers<T extends LyraLitElementRendererConstructor>(litElementRenderer: T): [typeof LyraSsrFallbackRenderer, T]`

- **`svelte-contracts`** — Look up Svelte attributes in `LyraSvelteElements` and the
  concrete element for `bind:this` in `LyraElementTagNameMap`. For example,
  `type Field = LyraElementTagNameMap['lr-input']` and
  `type FieldProps = LyraSvelteElements['lr-input']` resolve to `LyraInput` and
  `LyraInputSvelteProps`. The instance type is `LyraComponentTypeMap[Tag]['element']`.

  `type LyraElementTagNameMap = import('@aceshooting/lyra-ui/svelte').LyraElementTagNameMap`

  `type LyraElementTagNameMapEntry<Tag extends keyof LyraElementTagNameMap> = LyraElementTagNameMap[Tag]`

  `type LyraSvelteElements = import('@aceshooting/lyra-ui/svelte').LyraSvelteElements`

  `type LyraSvelteElementsEntry<Tag extends keyof LyraSvelteElements> = LyraSvelteElements[Tag]`

- **`testing-theme-bootstrap-contracts`** — Run the first-paint script in a synthetic document.
  Import: `@aceshooting/lyra-ui/testing`.
  `RunLyraThemeBootstrapOptions extends Omit<LyraThemeBootstrapOptions, 'themeColorMeta'> {
    defaults?: LyraThemeBootstrapOptions['defaults'];
    storage?: LyraThemeBootstrapOptions['storage'];
    storageKey?: LyraThemeBootstrapOptions['storageKey'];
    restore?: LyraThemeBootstrapOptions['restore'];
    stored?: unknown;
    readStorage?: ((key: string) => string | null) | undefined;
    storageDenied?: boolean | undefined;
    systemDark?: boolean | undefined;
  }`
  `runLyraThemeBootstrap({ stored, readStorage, storageDenied, systemDark, ...bootstrapOptions }?: RunLyraThemeBootstrapOptions): Record<string, string>`

- **`testing-event-factory-contracts`**
  `createLyraEvent<Tag extends keyof LyraTagEventTypes, Name extends LyraFactoryEventName<Tag>>(tag: Tag, name: Name, detail?: LyraFactoryDetail<LyraTagEventTypes[Tag][Name]>): LyraTagEventTypes[Tag][Name]`
  See "Constructing a validated test event: `createLyraEvent()`" above for the full contract.

- **`testing-happy-dom-shims-contracts`**
  `installHappyDomFormAssociatedShims(): void`
  `installHappyDomShadowFocusShim(): () => void`
  `flattenCascadeLayers(css: string): string`
  `installHappyDomAriaControlsShim(proto: object | undefined = globalThis.Element?.prototype): void`
  `installHappyDomCascadeLayerShim(proto: SheetTextMethods | undefined = globalThis.CSSStyleSheet?.prototype, misbehaves: () => boolean = cascadeLayerRulesDropped): () => void`
  `installHappyDomResponseBytesShim(proto: BytesBody | undefined = globalThis.Response?.prototype as BytesBody | undefined): () => void`
  `installHappyDomShims(): void`
  `installStubInternalsForTest(host: Element): StubElementInternals`
  `StubElementInternals {
  form: HTMLFormElement | null;
  labels: NodeList;
  states: Set<string>;
  validity: { valid: boolean };
  validationMessage: string;
  willValidate: boolean;
  setFormValue(value: string | File | FormData | null, state?: string | FormData | null): void;
  checkValidity(): boolean;
  reportValidity(): boolean;
  setValidity(flags?: Partial<ValidityStateFlags>, message?: string, anchor?: HTMLElement): void;
}`

- **`testing-jsdom-shims-contracts`**
  `JsdomAdoptedStyleSheetsTargets {
  documentPrototype?: object;
  shadowRootPrototype?: object;
  styleSheetPrototype?: object;
  isJsdom?: () => boolean;
}`
  `installJsdomAdoptedStyleSheetsShim(targets?: JsdomAdoptedStyleSheetsTargets): () => void`
  `JsdomFormAssociatedTargets {
  internalsPrototype?: object;
  elementPrototype?: object;
  isJsdom?: () => boolean;
}`
  `installJsdomFormAssociatedShim(targets?: JsdomFormAssociatedTargets): () => void`
  `installJsdomShims(options?: JsdomShimOptions): () => void`
  `JsdomShimOptions { browserApis?: boolean | undefined }`
  `installJsdomBrowserApiShims(window?: object): () => void`
  See "jsdom: `installJsdomShims()`" above for the full contract.

- **`testing-interaction-drivers-contracts`**
  `typeIntoControl(control: LyraInput | LyraNumberInput | LyraNativeTimeInput | LyraRecurrenceInput | LyraTextarea | LyraDateTimeInput, text: string): Promise<void>`
  `typeIntoSearch(host: HTMLElement & { updateComplete: Promise<unknown>; renderRoot?: ParentNode; effectiveDisabled?: boolean }, text: string): Promise<void>`
  `chooseFiles(control: LyraFileInput, files: readonly File[]): Promise<void>`
  `chooseRadio(group: LyraRadioGroup, value: string): Promise<void>`
  `setChecked(checkbox: LyraCheckbox, checked: boolean): Promise<void>`
  `chooseOption(owner: LyraOptionListElement, value: string): Promise<void>`
  `submitConfirmDecision(owner: LyraConfirmBar | LyraToolApprovalDialog, decision: ApprovalDecision): Promise<void>`
  `toggleSwitch(switchEl: LyraSwitch): Promise<void>`
  `activateStep(stepper: LyraStepper, target: number | string): Promise<void>`
  `chooseSwatch(picker: LyraSwatchPicker, value: string): Promise<void>`
  `chooseCurrency(picker: LyraCurrencyPicker, code: string): Promise<void>`
  `PopoverDriverOptions {
  timeoutMs?: number;
}`
  `ClosePopoverOptions {
  via?: 'escape' | 'trigger';
  timeoutMs?: number;
}`
  `openPopover(popover: LyraPopover, options: PopoverDriverOptions = {}): Promise<void>`
  `closePopover(popover: LyraPopover, options: ClosePopoverOptions = {}): Promise<void>`
  See "Driving a component's real activation path: interaction drivers" above for the full contract.

- **`testing-wait-for-mount-contracts`**
  `waitForLyraElement<T extends Element = HTMLElement>(selector: string, options: WaitForLyraElementOptions<T> = {}): Promise<T>`
  `WaitForLyraElementOptions {
  root?: Node & ParentNode;
  match?: (element: T) => boolean;
  timeoutMs?: number;
}`
  `waitForToast(match?: ToastMatch, options: Omit<WaitForLyraElementOptions<LyraToastItem>, 'match'> = {}): Promise<LyraToastItem>`
  See "Awaiting a lazily registered mount: `waitForLyraElement()` and `waitForToast()`" above for the
  full contract.

- **`theme-gemstones-data-contracts`**
  `GemstoneAccent {
  key: GemstoneKey;
  fill: string;
  deep: string;
}`

- **`theme-gemstones-contracts`**
  `gemstoneGlyph(color = 'currentColor'): TemplateResult`
  `gemstoneSelectedGlyphStyles: CSSResult` — the shared "selected" halo/shine presentation for a
  rendered `gemstoneGlyph()`, applied via the `data-lr-gemstone-selected` boolean attribute on the
  element wrapping the glyph. `lr-swatch-picker mode="gemstone"` includes this exact stylesheet in
  its own `static styles` for its checked swatch's automatic glyph rather than keeping a private
  copy, so a glyph rendered anywhere else on the page can match it exactly by consuming the same
  export and attribute.

- **`theme-theme-contracts`**
  `createLyraThemeBootstrap(options?: LyraThemeBootstrapOptions): string`
  `LyraStyleCookieStorage {
    type: 'cookie';
    domain?: string | undefined;
    path?: string | undefined;
    sameSite?: 'Strict' | 'Lax' | 'None' | undefined;
    secure?: boolean | undefined;
    maxAge?: number | undefined;
  }`
  `LyraStyleStorageAdapter { get(key: string): string | null; set?(key: string, value: string): void }`
  `LyraThemeBootstrapOptions {
  storage?: LyraStyleCookieStorage | undefined;
  themeColorMeta?: LyraThemeColorMeta | undefined;
  defaults?: Pick<LyraStyleChoices, LyraStyleAxis | 'surfaceOpacity'> | undefined;
  storageKey?: string;
  restore?: LyraStyleRestore;
}`
  `LyraThemeColorMeta = boolean | 'surface' | { readonly token: string }`
  `LyraStyleRestore = 'all' | LyraStyleAxis | readonly ('all' | LyraStyleAxis)[]`
  `LyraStyleStartOptions {
  storage?: LyraStyleCookieStorage | LyraStyleStorageAdapter | undefined;
  themeColorMeta?: LyraThemeColorMeta | undefined;
  defaults?: Pick<LyraStyleChoices, LyraStyleAxis | 'surfaceOpacity'> | undefined;
  storageKey?: string;
  restore?: LyraStyleRestore;
}`
  `LyraThemeSemanticRole = 'brand' | 'success' | 'warning' | 'danger' | 'neutral'`
  `LyraThemeAccentValue = string | null | { light?: string | null; dark?: string | null }`
  `LyraThemeAccent = string | null | Partial<Record<LyraThemeSemanticRole, LyraThemeAccentValue>>`
  ``LyraThemeTokenName = `--lr-theme-${string}```
  `LyraThemeTokenValue = string | { light?: string | null; dark?: string | null }`
  `LyraThemeTokens = Readonly<Record<LyraThemeTokenName, LyraThemeTokenValue>>`
  `LyraStyleOptions {
  contrast?: LyraContrastPreference | undefined;
  motion?: LyraMotionPreference | undefined;
  shape?: LyraShapePresetName | null | undefined;
  elevation?: LyraElevationPresetName | null | undefined;
  typography?: LyraTypographyPresetName | 'automatic' | undefined;
  chartPalette?: LyraChartPaletteName | 'automatic' | undefined;
}`
  `LyraStyleAxis = 'look' | 'surface' | 'density' | 'mode' | 'accent' | keyof LyraStyleOptions`
  `LyraStyleField = LyraStyleAxis | 'accentBackground' | 'overrides' | 'surfaceOpacity'`
  `LyraLookId = 'lyra' | 'shadcn' | 'material' | (string & {})`
  `LyraSurface = 'solid' | 'glass'`
  `LyraDensity = 'compact' | 'comfortable' | 'touch'`
  `LyraMode = 'light' | 'dark' | 'system' | 'unset'`
  `LyraAccentName = 'emerald' | 'peridot' | 'topaz' | 'ruby' | 'tourmaline' | 'amethyst' | 'aquamarine' | 'sapphire' | 'hematite'`
  `LyraAccent = LyraAccentName | LyraThemeAccent`
  `LyraAccentBackground = string | { light?: string | null; dark?: string | null } | null`
  `StyleModeColorInput = LyraAccentBackground | { readonly light?: string | null | undefined; readonly dark?: string | null | undefined }`
  `StyleAccentInput = LyraAccent | { readonly [role in LyraThemeSemanticRole]?: StyleModeColorInput }`
  `StyleTokenInputs = LyraThemeTokens | { readonly [name: LyraThemeTokenName]: Exclude<StyleModeColorInput, null> }`
  `applyLyraStyleScope(element: Element, choices: LyraStyleScopeChoices | null): void`
  `defineLyraLook<const Look extends LyraLook>(look: Look): Readonly<Look>`
  `getLyraStyle(): Readonly<LyraStyle>`
  `exportLyraStyle(): string`
  `importLyraStyle(json: string): Readonly<LyraStyle>`
  `lyraThemeBootstrap: string`
  `LYRA_LOOKS: readonly LyraLookEntry[]`
  `LyraLookEntry {
  readonly id: LyraLookId;
  readonly name: string;
  readonly labelKey?: LyraMessageKey;
  readonly optional: boolean;
  readonly stylesheet: string | null;
}`
  `LyraLook {
  readonly id: LyraLookId;
  readonly tokens: LyraThemeTokens;
}`
  `lyraStyleAttributes(style: { readonly [Field in keyof LyraStyle]?: LyraStyle[Field] | undefined }): Readonly<Record<string, string>>`
  `LyraStyleChangeDetail {
  readonly style: Readonly<LyraStyle>;
  readonly changed: readonly (LyraStyleField | 'resolvedMode')[];
}`
  `LyraStyleFallback {
  readonly axis: 'look' | 'surface' | 'density' | 'accent';
  readonly requested: string;
  readonly applied: string | null;
  readonly error: Error;
}`
  `getLyraStyleFallbacks(): readonly LyraStyleFallback[]`
  `retryLyraStyle(axis?: LyraStyleFallback['axis']): Promise<readonly LyraStyleFallback[]>`
  `LyraStyleChoices {
  contrast?: LyraContrastPreference | undefined;
  motion?: LyraMotionPreference | undefined;
  shape?: LyraShapePresetName | null | undefined;
  elevation?: LyraElevationPresetName | null | undefined;
  typography?: LyraTypographyPresetName | 'automatic' | undefined;
  chartPalette?: LyraChartPaletteName | 'automatic' | undefined;
  look?: LyraLookId | LyraLook | null | undefined;
  surface?: LyraSurface | null | undefined;
  density?: LyraDensity | null | undefined;
  mode?: LyraMode | null | undefined;
  accent?: StyleAccentInput | undefined;
  accentName?: LyraAccentName | null | undefined;
  accentBackground?: StyleModeColorInput | undefined;
  overrides?: StyleTokenInputs | null | undefined;
  surfaceOpacity?: number | null | undefined;
}`
  A mode-specific color input may omit or pass `undefined` for `light` or `dark`.
  The same applies to colors in semantic accent maps and in theme token overrides. The style APIs
  normalize these inputs before publishing a `LyraStyle`.
  `LyraStyle {
  readonly contrast?: LyraContrastPreference | undefined;
  readonly motion?: LyraMotionPreference | undefined;
  readonly shape?: LyraShapePresetName | null | undefined;
  readonly elevation?: LyraElevationPresetName | null | undefined;
  readonly typography?: LyraTypographyPresetName | 'automatic' | undefined;
  readonly chartPalette?: LyraChartPaletteName | 'automatic' | undefined;
  readonly look: LyraLookId;
  readonly lookForm: 'stylesheet' | 'runtime';
  readonly surface: LyraSurface;
  readonly density: LyraDensity;
  readonly mode: LyraMode;
  readonly accent: LyraAccent;
  readonly accentName: LyraAccentName | null;
  readonly accentBackground: LyraAccentBackground;
  readonly overrides?: LyraThemeTokens;
  readonly surfaceOpacity: number;
  readonly resolvedMode: 'light' | 'dark' | null;
}`
  `LyraStyleScopeChoices {
  contrast?: LyraContrastPreference | undefined;
  motion?: LyraMotionPreference | undefined;
  shape?: LyraShapePresetName | null | undefined;
  elevation?: LyraElevationPresetName | null | undefined;
  typography?: LyraTypographyPresetName | 'automatic' | undefined;
  chartPalette?: LyraChartPaletteName | 'automatic' | undefined;
  look?: LyraLookId | LyraLook | undefined;
  surface?: LyraSurface | undefined;
  density?: LyraDensity | undefined;
  mode?: 'light' | 'dark' | 'system' | undefined;
  accent?: StyleAccentInput | undefined;
  accentName?: LyraAccentName | null | undefined;
  accentBackground?: StyleModeColorInput | undefined;
  overrides?: StyleTokenInputs | undefined;
  surfaceOpacity?: number | undefined;
}`
  `parseLyraStyleRecord(value: unknown): Readonly<LyraStyle>`
  `resetLyraStyle(fields?: readonly LyraStyleField[]): Readonly<LyraStyle>`
  `setLyraStyle(choices: LyraStyleChoices, options?: Pick<LyraStyleStartOptions, 'themeColorMeta' | 'storage' | 'storageKey'>): Readonly<LyraStyle>`
  `selectLyraStyle(choices: LyraStyleChoices): Promise<Readonly<LyraStyle>>`
  `selectLyraStyleDefaults(fields?: readonly LyraStyleField[]): Promise<Readonly<LyraStyle>>`
  `selectLyraLook(look: LyraLookId): LyraStyleChangeDetail | null | Promise<LyraStyleChangeDetail | null>`
  `startLyraStyle(options?: LyraStyleStartOptions): Readonly<LyraStyle>`

- **`vue-contracts`** — Vue's global component declarations by tag.
  `type Button = LyraVueGlobalComponents['lr-button']` resolves to `LyraButtonVueProps`,
  a constructor type for template checking. Its `$props` and `$emit` metadata exist only
  in the type system.

  `type LyraVueGlobalComponents = import('@aceshooting/lyra-ui/vue').LyraVueGlobalComponents`

  `type LyraVueGlobalComponentsEntry<Tag extends keyof LyraVueGlobalComponents> = LyraVueGlobalComponents[Tag]`

- **`components-agent-tools-background-runs-background-runs-contracts`** — `components/agent-tools/background-runs/background-runs.class.js`.
  `BackgroundRun {
  id: string;
  label: string;
  description?: string;
  status: BackgroundRunStatus;
}`

- **`components-agent-tools-change-review-change-review-contracts`** — `components/agent-tools/change-review/change-review.class.js`.
  `ChangeReviewFile {
  id: string;
  path: string;
  previousPath?: string;
  hunks: readonly ChangeReviewHunk[];
}`
  `ChangeReviewHunk {
  id: string;
  label?: string;
  before: string;
  after: string;
  decision?: ChangeReviewDecision;
}`

- **`components-agent-tools-connector-manager-connector-manager-contracts`** — `components/agent-tools/connector-manager/connector-manager.class.js`.
  `AgentConnector {
  id: string;
  name: string;
  description?: string;
  kind: AgentConnectorKind;
  status: AgentConnectorStatus;
  error?: string;
}`

- **`components-agent-tools-permission-rules-permission-rules-contracts`** — `components/agent-tools/permission-rules/permission-rules.class.js`.
  `PermissionRule {
  id: string;
  label: string;
  description?: string;
  scope: string;
  decision: PermissionRuleDecision;
}`

- **`components-agent-tools-tool-approval-dialog-tool-approval-dialog-contracts`** — `components/agent-tools/tool-approval-dialog/tool-approval-dialog.class.js`.
  `LyraToolApprovalDialogCloseDetail {
  reason: ToolApprovalDialogCloseReason;
}`

- **`components-agent-tools-tool-param-form-tool-param-types-contracts`** — `components/agent-tools/tool-param-form/tool-param-types.ts`, re-exported by `components/agent-tools/tool-param-form/tool-param-form.class.js`.
  String choices use either an `enum` of stored strings or titled `anyOf` entries in array items. Titles are already-localized caller data; `const` is the stored value. See the tool parameter form guide for the flat schema limits and validation behavior.

  `ToolParamEnumItems {
  readonly type?: 'string';
  readonly enum?: readonly string[];
  readonly anyOf?: readonly ToolParamEnumOption[];
}`
  `ToolParamEnumOption {
  readonly const: string;
  readonly title: string;
}`

- **`components-agent-tools-tool-result-dialog-tool-result-dialog-contracts`** — `components/agent-tools/tool-result-dialog/tool-result-dialog.class.js`.
  `LyraToolResultDialogCloseDetail {
  reason: ToolResultDialogCloseReason;
}`

- **`components-agent-tools-tool-select-dialog-tool-select-dialog-contracts`** — `components/agent-tools/tool-select-dialog/tool-select-dialog.class.js`.
  `LyraToolSelectDialogCloseDetail {
  reason: ToolSelectDialogCloseReason;
}`

- **`components-layout-command-palette-command-palette-contracts`** — `components/layout/command-palette/command-palette.class.js`.
  `LyraCommandPaletteCloseDetail {
  reason: LyraCommandPaletteCloseReason;
}`

- **`components-layout-responsive-panel-responsive-panel-contracts`** — `components/layout/responsive-panel/responsive-panel.class.js`.
  `LyraResponsivePanelCloseDetail {
  reason: LyraResponsivePanelCloseReason;
}`

- **`components-media-lightbox-lightbox-contracts`** — `components/media/lightbox/lightbox.class.js`.
  `LyraLightboxCloseDetail {
  reason: LyraLightboxCloseReason;
}`

- **`components-overlays-callout-callout-contracts`** — `components/overlays/callout/callout.class.js`.
  `LyraCalloutCloseDetail {
  reason: 'close-button';
}`

- **`components-overlays-dialog-dialog-contracts`** — `components/overlays/dialog/dialog.class.js`.
  `LyraDialogCloseDetail {
  reason: DialogCloseReason;
}`

- **`components-retrieval-research-progress-research-progress-contracts`** — `components/retrieval/research-progress/research-progress.class.js`.
  `ResearchStep {
  id: string;
  label: string;
  description?: string;
  status: ResearchStepStatus;
  sources?: number;
}`

- **`components-viewers-document-viewer-document-viewer-contracts`** — `components/viewers/document-viewer/document-viewer.class.js`.
  `LyraDocumentViewerCloseDetail {
  reason: DocumentViewerCloseReason;
}`

- **`theme-chart-palette-contracts`** — `theme/chart-palette.js`.
  The explicit mode chooses the fallback palette (default `lyra`). A scope resolves live chart tokens for SVG/canvas; `null` uses DOM-free palette data. Scale positions clamp to 0–1, non-finite values use zero, and 0.5 returns the middle stop. Sampling uses sRGB interpolation; DOM-free non-hex colors fall back to the nearest stop. Domain normalization remains caller-owned.

  `LyraChartPaletteOptions {
  readonly mode: LyraChartPaletteMode;
  readonly palette?: LyraChartPaletteName;
}`
  `resolveLyraChartPalette(scope: Element | null, options: LyraChartPaletteOptions): LyraChartPalette`
  `sampleLyraChartScale(scope: Element | null, scale: LyraChartScale, position: number): string`

- **`theme-look-css-contracts`** — `theme/look-css.js`.
  Serialize a validated look without DOM access or global registration. Install the returned CSS alongside `theme.css` in each relevant tree. Optional `modeAliases` enables `.light`/`.dark` below that look; explicit Lyra mode attributes take precedence.

  `lyraLookCss(input: LyraLook, options?: LyraLookCssOptions): string`
  `LyraLookCssOptions {
  readonly modeAliases?: boolean;
}`

- **`theme-options-charts-contracts`** — `theme/options/charts.js`.
  Choose `lyra`, `shadcn`, or `material` palettes in light/dark mode. Categorical colors identify series; three-stop sequential/diverging scales encode magnitude in labeled or bounded fills and are not foreground/text contrast guarantees. Token maps provide both modes. Series cues cycle through eight marker/dash combinations; finite indices are floored and clamped to zero, non-finite indices use zero. Pair cues with visible labels and accessible data.

  `getLyraChartPaletteTokens(name: LyraChartPaletteName): LyraThemeTokens`
  `getLyraChartSeriesCue(index: number): LyraChartSeriesCue`
  `LyraChartPalette {
  readonly categorical: readonly string[];
  readonly sequential: LyraChartScale;
  readonly diverging: LyraChartScale;
}`
  `LyraChartSeriesCue {
  readonly marker: LyraChartMarker;
  readonly dash: readonly number[];
}`

- **`theme-preferences-contracts`** — `theme/preferences.js`.
  Contrast accepts `system` or `more`; motion accepts `system` or `reduce`. Omitted fields inherit. Attribute serialization validates input and works during SSR. Applying preferences replaces the helper-owned scope values; omitted fields or `null` restore prior values while preserving intervening application writes. Reads return requested and effective values; SSR defaults are system requests with false effective flags. Persistence is application-owned.

  `applyLyraPreferences(scope: Element, preferences: LyraPreferences | null): void`
  `getLyraPreferences(scope?: Element): ResolvedLyraPreferences`
  `lyraPreferenceAttributes(preferences: LyraPreferences): Partial<Record<'data-lr-contrast' | 'data-lr-motion', string>>`
  `LyraPreferences {
  contrast?: LyraContrastPreference;
  motion?: LyraMotionPreference;
}`
  `ResolvedLyraPreferences {
  contrast: LyraContrastPreference;
  motion: LyraMotionPreference;
  increasedContrast: boolean;
  reducedMotion: boolean;
}`

- **`utilities-scoped-registry-loader-contracts`** — `utilities/scoped-registry-loader.js`.
  Optional catalog-driven loading of requested full tags and their registration dependencies into one native scope. Unknown tags or unsupported environments reject the promise. This does not register global tags or install peer integration bridges; supply optional peers separately. The explicit registry helper does not import this catalog.

  `loadScopedRegistry(tags: readonly string[], options?: {
    document?: Document;
}): Promise<LyraScopedRegistry>`

- **`utilities-scoped-registry-contracts`** — `utilities/scoped-registry.js`.
  Native, document-bound isolation with class-only definitions. Unsupported/SSR environments report false from feature detection and throw on creation; no polyfill or global fallback is installed. Same-constructor definitions are idempotent; conflicts, unknown template tags, and cross-document usage fail. See [native scoped registry composition](imports-and-registration.md#optional-native-scoped-registries) for parser, Lit creation-scope, and shadow-root usage.

  `createScopedRegistry<Definitions extends LyraScopedDefinitions>(definitions: Definitions, options?: {
    document?: Document;
}): LyraScopedRegistry<Definitions>`
  `LyraScopedCreationScope {
  importNode<T extends Node>(node: T, deep?: boolean): T;
}`
  `LyraScopedRegistry<Definitions extends LyraScopedDefinitions = LyraScopedDefinitions> {
  readonly registry: CustomElementRegistry;
  readonly creationScope: LyraScopedCreationScope;
  createElement<Name extends keyof Definitions & string>(name: Name): InstanceType<Definitions[Name]>;
  createElement(name: string): LyraElement<any>;
  attachShadow(host: HTMLElement, options?: ShadowRootInit): ShadowRoot;
  define(name: string, constructor: LyraScopedElementConstructor): void;
}`
  `supportsScopedRegistries(): boolean`

- **`framework-types-contracts`** — The opt-in, type-only component metadata map from
  `@aceshooting/lyra-ui/framework-types`. Its keys are the complete supported tag space, including
  registration aliases. The generated per-component references document individual members;
  indexed types retain the exact component-specific unions without copying them into application
  declarations. Importing these types does not register components or load framework wrappers.

  `LyraComponentTypeMap = import('@aceshooting/lyra-ui/framework-types').LyraComponentTypeMap`

  `LyraComponentTypeMapEntry<Tag extends keyof LyraComponentTypeMap> = LyraComponentTypeMap[Tag]`

  Each entry exposes these exact indexed contracts:

  - `LyraComponentTypeMap[Tag]['element']` — the component's concrete element class.
  - `LyraComponentTypeMap[Tag]['properties']` — optional property bindings, with manifest overrides
    for properties whose framework input differs from the class member type.
  - `LyraComponentTypeMap[Tag]['events']` — the component event map; components without events use
    an empty object.
  - `LyraComponentTypeMap[Tag]['eventNames']` — documented event-name literals, or `never`.
  - `LyraComponentTypeMap[Tag]['cssNames']` — supported CSS custom-property names, or `never`.
  - `LyraComponentTypeMap[Tag]['attributeAliases']` — optional native/dashed attribute bindings,
    each with its corresponding component property's value type.

  ```ts
  import type { LyraComponentTypeMap } from "@aceshooting/lyra-ui/framework-types";

  type Tag = keyof LyraComponentTypeMap;
  type ElementFor<T extends Tag> = LyraComponentTypeMap[T]["element"];
  type BindingsFor<T extends Tag> = LyraComponentTypeMap[T]["properties"];
  type ButtonBindings = BindingsFor<"lr-button">;
  type ButtonElement = ElementFor<"lr-button">;
  ```

Native `focus` and `blur` bridges preserve `FocusEvent.relatedTarget` and bubble across boundaries
once on command-palette, conversation-item, thread-list, message-feedback, known-date, table,
eval-dataset, prompt-studio, tool-approval-dialog, tool-param-form and tool-select-dialog.
Read native focus properties instead of custom `detail`. For value changes, use `lr-input`
and `lr-change` for typed `{ value }` details. Known-date also keeps its native-event detail
compatibility fields.
