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
structured values from the prefixed events. Documented primitive exceptions keep their own event contract.

Non-form widgets may publish only `lr-change`; do not assume every interactive component supports
native form events. Submit/reset buttons have no value-edit quartet. Focus/blur bridges use native
`FocusEvent`. Each component section documents its exact event details and phases.
`preventDefault()` on a non-cancelable event does nothing.

The veto rule applies to Lyra-only request actions. Shared overlay `show`, `hide`, `after-show` and
`after-hide` lifecycle events, and native or upstream-pinned events, retain their own contracts.
Table resize notifications are always non-cancelable. `lr-tour-end` is a permanent,
non-cancelable after-close notification carrying `{ reason }`; `lr-close-request` is the veto point.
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
  Their maps cover every tag in `keyof LyraComponentTypeMap`, including registration aliases. See
  [runtime-and-component-contracts.md](./runtime-and-component-contracts.md) for each map and a generic
  lookup that keeps a wrapper's tag and props in sync.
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
  composed `CustomEvent`; the `window` style events do not bubble and are not composed. Use
  `instanceof` to match the event name and narrow `detail`.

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
- **Style events on `window`.** The style functions, the page bootstrap and `lr-style-panel` dispatch
  `lr-style-change` (`detail: { style, changed }`) and `lr-style-fallback`
  (`detail: { axis, requested, applied, error? }`). Their classes are `LyraStyleChangeEvent` and
  `LyraStyleFallbackEvent`; `@aceshooting/lyra-ui/theme.js` exports `LyraStyleEventMap`.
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
`pagination.hasNext`, `table.hasNext` and `data-grid.hasNext` report availability when a server total is unknown.
`accordion-item.isTabbable` is a property-only internal state, with no public attribute.
`number-input.withNativeSpinButtons` opts into browser spin chrome (superseding the deprecated
true-default inverse `withoutSpinButtons`). `agent-workspace.withoutImages` and
`map.refreshExpiredTiles` are `true` by default. The true-default properties above accept the literal HTML value `"false"`.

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
  query positions. `pageNumber` is one-based (reading `page`, its zero-based predecessor, throws); `locate` returns a zero-based index or `null`.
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
counted `dataSource`. The table shows the current batch, `sourcePageNumber` is inactive, and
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

<!-- focused-exported-contracts:start -->
## Exported TypeScript contracts

These public interfaces and helpers are grouped by capability across two focused guides:

- [Data, preparation and AI contracts](./data-and-ai-contracts.md) — `data-sources.js`,
  `utilities/data-preparation.js`, and `@aceshooting/lyra-ui/ai` adapter, runtime and snapshot types.
- [Runtime, theme, testing and component contracts](./runtime-and-component-contracts.md) —
  autoloader, framework declarations (`custom-elements-jsx`, `vue`, `svelte`, `framework-types`),
  SSR, testing helpers, theme APIs, scoped registries and component supporting types.
<!-- focused-exported-contracts:end -->
