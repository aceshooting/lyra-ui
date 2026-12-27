<!-- GENERATED from llms/retrieval/lr-ingestion-queue.md -->

# `lr-ingestion-queue`

- **Import** `import '@aceshooting/lyra-ui/components/lr-ingestion-queue.js';` (stable alias, registers tag)
- **Class** `LyraIngestionQueue`, unregistered from `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 24 parts, 5 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `list`: `--lr-ingestion-queue-max-height`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-ingestion-queue`

Controlled list of documents moving through an ingestion pipeline: stage badge, progress, chunk/
embedding counts, retry attempts, errors, and retry/cancel requests. Never ingests anything itself.

The default entry registers the internal `lr-virtual-list` and the source pager the first time the
queue virtualizes or pages a `dataSource`.

Nonstring failure details use the localized failed-stage label for row text and fresh failure
announcements. Omitted details stay omitted. Formatting uses the effective locale, and historical
failures remain silent on mount.

Assignment retains the first 10,000 queue items in a bounded readonly outer snapshot. Admitted
record identities feed a descriptor-safe copy of the closed row/document display fields rather
than a deep copy of arbitrary provider data, so nested input does not consume the shared
50,000-value deep-copy budget. Replace the collection to publish record changes. Normalized rows
are reused until the admitted items or the resolved localized failure label changes; replacing the
queue normalizes the new rows once and compares failures with the previous normalized rows.

A localized `[part="limit"]` note reports retained and assigned-source counts when the input
ceiling is exceeded on the legacy items route. Counts use the effective locale. Initial truncation is silent; a later
transition into input truncation is announced through the shared polite sink, separately from
failure announcements.

**Properties:**

- `items: IngestionQueueItem[] = []` (attribute: false) — `IngestionQueueItem { id: string;
document: DocumentRef; stage: IngestionStage; progress?: number; chunkCount?: number;
embeddedChunkCount?: number; attempts?: number; error?: string }` (exported here). `document` is
  **`DocumentRef` from `@aceshooting/lyra-ui/ai`** (`{ id, name, mimeType?, uri?, version? }`), not a
  divergent name/mimeType pair, so a caller can reuse the same list a `DocumentRef`-typed
  knowledge-base view already holds. `IngestionStage = 'queued' | 'uploading' | 'extracting' |
'chunking' | 'embedding' | 'indexing' | 'done' | 'failed' | 'cancelled' | 'custom'` — the first six are
  in-flight (in pipeline order), `'done'`, `'failed'` and `'cancelled'` are terminal, and `'custom'`
  opts into host presentation without implying a lifecycle state. `progress` is 0–100 _within the current
  stage_ (omitted/non-finite renders an indeterminate indicator, and it is meaningful during an
  active non-`'queued'` stage or when a valid custom stage opts into progress).
  `embeddedChunkCount` renders only alongside a defined `chunkCount`.
  `error` renders only while `stage === 'failed'`. A missing or unrecognized runtime stage renders
  as a localized neutral `unknown` state with no progress, retry, or cancel affordance, allowing a
  newer backend stage to fail safely. A blank `document.name` shows the localized "untitled source"
  in the row and its retry/cancel names. Controlled — pass a new array to update; mutating an array and assigning it again does not.
- `label?: string` — fallback name for the stable region; omission uses localized
  `ingestionQueueLabel`. A non-empty host `aria-label` makes the host the sole overall owner (the
  region omits its duplicate role/name); an explicitly empty host label stays empty
- `virtualizeAt: number = 100` (attribute `virtualize-at`) — item count above which the list renders
  through an internal `lr-virtual-list`. Exclusive, like every other `virtualize-at` in this family:
  exactly this many items still render as a plain list. Before 9.0.0 this was spelled
  `virtualizeThreshold`/`virtualize-threshold` _and_ compared inclusively (`>=`), so a migration
  that only renames the attribute shifts the switchover point by one item
- `announce: boolean = false` (reflected) — legacy items route opt-in: announce the failures the queue **already
  carries** the first time it mounts, instead of staying silent until a row fails later. The
  mount-time pass reuses the one announcement path a later failure takes — the same shared
  assertive light-DOM region, the same locale-aware conjunction list of the caller-supplied
  `item.error` strings, and the same `[part="failure-live"]` mirror — so an opted-in mount reads
  exactly what a live failure would. Set it where the queue is created in response to something
  the user just did: a retried ingestion run that mounts a fresh queue already holding
  `stage="failed"` rows would otherwise never speak them. Leave it unset for a queue that is part
  of the page a user is arriving on — those rows render in document order and repeating them is
  noise. Read once per element lifetime: a later reconnection or adoption stages the same rows
  again rather than replaying the announcement, and failures added or changed after mount announce
  either way. A queue carrying no `stage="failed"` row with an `error` announces nothing. Remove
  any host `role="status"`/`role="alert"` hand-added once it is set —
  otherwise the initial failures are announced twice, through the native role and again through
  the shared sink
- `withoutAnnouncements: boolean = false` (reflected, attribute `without-announcements`) —
  suppresses the assertive failure announcements (later failures and the mount-time failures
  `announce` would speak), for an application that reports failures itself. The rows, their
  visible error text and the `[part="failure-live"]` mirror are unchanged, and the polite
  source-status and input-limit announcements still speak

Queue item ids must be nonblank and unique. Malformed rows and later duplicates are omitted
first-wins before empty state, counts, virtualization, failure announcements, rendering, or actions.

**Custom stages and row actions:** the item additionally accepts
`customStage?: IngestionQueueStagePresentation` and `actions?: readonly IngestionQueueAction[]`.
These types and `IngestionItemActionEventDetail` are exported from
`@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.

`customStage` is read only for `stage: 'custom'`. It contains nonblank caller-owned `id: string`
and `label: string`, optional `variant?: LyraVariant` (default/fallback `'neutral'`), and
`showProgress?: boolean` (default `false`). The label is escaped caller-localized text.
`showProgress: true` uses the existing 0–100 `item.progress` indicator, indeterminate when omitted
or nonfinite. Invalid custom metadata renders the existing inert localized **Unknown stage**
with no progress or actions. Standard stages ignore `customStage` entirely. A valid custom stage
does not imply failure, completion, cancellation, transport work or automatic announcements.
Include `'custom'` when exhaustively switching on `IngestionStage`.

Omit `actions` to retain the existing stage-derived Retry/Cancel buttons; set `[]` to hide them.
An explicit list **replaces**, rather than extends, those defaults in list order:

- `{ readonly type: 'retry' | 'cancel'; readonly disabled?: boolean }` keeps the built-in localized
  label/icon and event. Retry still requires `'failed'`; Cancel still requires a known queued or
  active stage. The descriptor cannot grant lifecycle eligibility.
- `{ readonly type: 'custom'; readonly id: string; readonly label: string; readonly disabled?: boolean }`
  renders a native button with caller-localized text and a localized document-context accessible
  name. It emits only `lr-item-action`; a custom ID named `retry` does not emit `lr-retry`.

`disabled: true` gates the native button and activation. Unknown/unconfigured stages stay
actionless. Invalid explicit lists fail closed to no actions rather than restoring defaults;
invalid entries are omitted while later valid entries inside the inspected prefix survive. A
wrong-typed `disabled` value omits that descriptor instead of enabling it.
Projection reads own data fields, copies/freezes the admitted presentation and actions, and
inspects only the first 32 action positions. Built-ins deduplicate by type, custom actions by
custom ID, with the first valid identity retained. Custom stage/action text shares a 65,536
UTF-16-unit optional-presentation allowance; source rows share their existing total row-text
allowance with these fields. Action-prefix truncation displays localized `item-action-limit`
with retained/assigned counts and a development diagnostic.

Hosts own authorization, confirmation, execution and publishing new availability through a new
`items` array or source revision/result. Activation rechecks the current row occurrence, action,
stage, disabled state, source and connection; stale same-ID replacements cannot emit an old
action. Removing a focused action repairs focus to a surviving same-row action, a nearby row
action or the list, while preserving a newer outside focus move. No new slot, callback,
async-action protocol or menu/roving-key contract is introduced.

```ts
import '@aceshooting/lyra-ui/components/lr-ingestion-queue.js';
import type { IngestionQueueItem } from '@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js';

const item: IngestionQueueItem = {
  id: 'document-1', document: { id: 'document-1', name: 'Notes.txt' }, stage: 'custom',
  customStage: { id: 'paused', label: 'Paused' },
  actions: [{ type: 'custom', id: 'resume', label: 'Resume' }],
};
const queue = document.querySelector('lr-ingestion-queue')!;
queue.items = [item];
queue.addEventListener('lr-item-action', ({ detail }) => {
  // The host authorizes/executes this intent and publishes the resulting items.
  console.log(detail.itemId, detail.actionId);
});
```

**Provider pages:**

- `dataSource: IngestionQueueSource | undefined` (attribute: false) —
  `IngestionQueueSource = LyraPageSource<IngestionQueueItem, IngestionQueueSourceQuery>`, exported
  by `@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js`.
  `LyraPageSource` is exported by `@aceshooting/lyra-ui/data-sources.js`. The query is one frozen
  empty object (`readonly [key: string]: never`); the provider owns queue order and exact total.
  A present source takes precedence over `items`, including invalid sources, which fail visibly.
  Setting `undefined` restores the existing items route and virtualization defaults.
- `sourcePageNumber: number = 1` (attribute `source-page-number`) — one-based provider page, normalized to a
  finite nonnegative safe offset for the effective page size.
- `sourcePageSize: number = 100` (attribute `source-page-size`) — normalized to 1–500; an effective
  size change returns to page 1. Pages above `virtualizeAt` use the existing virtual list.
- `readonly sourceTotal: number | null` — null without a source, while pending or after failure;
  otherwise the exact global queue total, including settled zero. The compact child pager uses
  one-based pages and unknown total `-1`, disables navigation pending/error, and contains its
  events. A valid stale page corrects once and synchronizes `sourcePageNumber`.

Only the current bounded page is retained; source mode never normalizes the legacy inventory.
Closed row/document display fields are frozen copies with at most 65,536 aggregate UTF-16 text
units per row. Required malformed records reject the whole page, rather than silently dropping
rows; source getters are not invoked and arbitrary nested fields are not traversed. Existing stage,
fallback text and action semantics apply. Historical failures stay quiet on page changes, refresh
and reconnect even with `announce`; loading/errors use localized source status announcements.

Same-source assignment or keyless `requestUpdate()` refreshes source/revision. Named paints and
string overrides reuse the current page; reconnect replays the current bounded request. A detached
queue defers source and page changes to its next connection, so a same-task DOM move loads the
latest page; a real disconnect or adoption releases the provider binding and its rows. Changes to
source, revision, refresh intent or connection revoke obsolete work, and a change made while the
queue is rebinding (for example from a provider abort listener) is applied rather than dropped. Requests receive an abort
signal and stale results cannot publish; the provider owns callback execution cost and cooperation
with cancellation. Rapid changes retain bounded active work and latest intent, without page history
or a complete queue cache.

Only current settled source rows can emit the existing retry/cancel details below. Pending,
replaced, removed or disconnected source controls cannot act on stale rows. Provider-load failure
shows `source-status` with a `source-retry` button: it reloads only the current failed page, emits
no row `lr-retry`, and obsolete load-retry controls are inert. `source-pagination` styles navigation.
Custom actions use the same `lr-item-action` contract in both routes. Provider mode adds no
separate event, table or CSV export.

**Events:**

- `lr-retry` (`detail: IngestionRetryEventDetail` = `RetryEventDetail & { itemId: string }` =
  `{ attempt: number; messageId?: string; itemId: string }`) — `attempt` is the attempt about to be
  made: the displayed nonnegative finite-integer `item.attempts` value plus one (invalid, negative,
  or fractional inputs are normalized first). Only offered on `'failed'` rows.
- `lr-cancel` (`detail: IngestionCancelEventDetail` = `CancelEventDetail & { itemId: string }` =
  `{ reason?: string; itemId: string }`) — this component never supplies `reason` itself. Only
  offered on non-terminal rows (`'queued'` plus the five active stages).
- `lr-item-action` (`detail: IngestionItemActionEventDetail` = readonly
  `{ itemId: string; actionId: string }`) — an enabled current custom action was activated.
  Bubbling, composed and non-cancelable, with frozen detail; this is controlled host intent and
  performs no default domain operation.

Both `RetryEventDetail` and `CancelEventDetail` come from `@aceshooting/lyra-ui/ai`.

**Slots:** none.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `list`, `item`, `item-header`, `item-name`, `item-meta`, `item-stage` (the
per-item stage label), `item-progress`,
`item-chunk-count`, `item-embedding-status` (the "Chunks embedded: N of M" text, only once both
`chunkCount` and `embeddedChunkCount` are set), `item-attempts` (only once `attempts > 0`),
`item-error` (only for `stage="failed"` with `error` set), `failure-live` (the visually hidden,
`aria-hidden` mirror of the last announced batch of fresh failures), `item-actions`,
`retry-button`, `cancel-button`, `item-action-button` (a custom native action), `item-action-limit`
(the action-prefix truncation note), `empty`, `limit` (the input-retention notice),
`source-status`, `source-retry`, `source-pagination`.

`failure-live` is a styling and inspection surface and carries no live-region role of its own. The
announcement itself goes to the library's shared **light-DOM** assertive region, appended to the
consumer's `<body>` and marked `data-lr-live-region="assertive"`, because a live region inside a
shadow root is not reliably announced (JAWS with Firefox ignores one outright). What is announced
is unchanged: only failures added or transitioned _after_ mount, so historical failed rows stay
visible without being re-announced. Read that document-level region rather than
`::part(failure-live)`.

In virtualized mode (above `virtualizeAt`) the rows live in the internal
`lr-virtual-list`'s shadow root, and `item`, `item-header`, `item-name`, `item-progress`,
`item-meta`, `item-stage`, `item-chunk-count`, `item-embedding-status`, `item-attempts`, `item-error`,
`item-actions`, `retry-button`, `cancel-button`, `item-action-button` and `item-action-limit` are
forwarded out through `exportparts`, so every
documented row part remains reachable as `lr-ingestion-queue::part(...)` above and below the
virtualization threshold.

**Themeable custom properties:** `--lr-ingestion-queue-max-height` (default `none`) — non-virtualized
mode only: caps how tall the list grows before it scrolls internally. No effect once virtualized —
retheme the internal list via `lr-ingestion-queue::part(list) { --lr-virtual-list-height: … }` instead.

**Optional peer deps:** none.

**Pointer-state tokens:** `--lr-ingestion-queue-action-hover-color` (default `var(--lr-color-brand)`), `--lr-ingestion-queue-action-active-bg`, `--lr-ingestion-queue-cancel-hover-color` (default `var(--lr-color-danger)`), `--lr-ingestion-queue-cancel-active-bg`.

---
