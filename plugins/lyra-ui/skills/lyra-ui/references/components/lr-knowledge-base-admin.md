<!-- GENERATED from llms/retrieval/lr-knowledge-base-admin.md -->

# `lr-knowledge-base-admin`

- **Import** `import '@aceshooting/lyra-ui/components/lr-knowledge-base-admin.js';` (stable alias, registers tag)
- **Class** `LyraKnowledgeBaseAdmin`, unregistered from `@aceshooting/lyra-ui/components/retrieval/knowledge-base-admin/knowledge-base-admin.class.js`
- **Family** `components/retrieval/` [siblings](../index.md)
- **Status** `stable` since `6.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md); family-wide breaking-change summaries: [retrieval](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/retrieval.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 8 parts, 2 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `tab`: `--lr-knowledge-base-admin-tab-selected-border-color`, `--lr-knowledge-base-admin-tab-selected-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-knowledge-base-admin`

Tabbed operations shell composing `lr-knowledge-base` and `lr-ingestion-queue`. It forwards source
and ingestion actions under namespaced events; host-owned controls such as chunking, embedding,
permissions, and connector settings go in the `settings` slot. Its `.strings` overrides reach both composed
children, and tab arrow keys another handler already `preventDefault()`ed do not move the tab.
Only the active child view is mounted. With its corresponding provider unset, if the shell's own
admission truncates the source or ingestion array, an `input-limit` note for the active tab reports
the original assigned count; it does not infer that count from the already-truncated child input. Initial and reconnect notes
are quiet, and later changed omissions are politely announced.

The default entry registers `lr-ingestion-queue` the first time its tab opens.

**Provider forwarding:** `dataSource: KnowledgeBaseSource | undefined` and
`ingestionSource: IngestionQueueSource | undefined` are property-only inputs
(attribute: false). `dataSource` supplies the Sources tab's `lr-knowledge-base.dataSource`;
`ingestionSource` supplies the Ingestion tab's `lr-ingestion-queue.dataSource`. Each takes
precedence over its matching legacy `sources`/`ingestionItems` array. Set that provider to
`undefined` to restore the current retained legacy collection and its original admission-loss
notice. Defined invalid providers keep the child's source-authoritative failure behavior when
activated; the shell does not replace them with the legacy array.

```ts
import "@aceshooting/lyra-ui/components/lr-knowledge-base-admin.js";
import type { KnowledgeBaseSource } from
  "@aceshooting/lyra-ui/components/retrieval/knowledge-base/knowledge-base.class.js";
import type { IngestionQueueSource } from
  "@aceshooting/lyra-ui/components/retrieval/ingestion-queue/ingestion-queue.class.js";

declare const inventoryProvider: KnowledgeBaseSource;
declare const queueProvider: IngestionQueueSource;
const admin = document.querySelector('lr-knowledge-base-admin')!;
admin.dataSource = inventoryProvider;
admin.ingestionSource = queueProvider;
```

The shell stores provider references by identity without inspecting their revision, methods,
rows or totals, querying them or cloning them. An inactive assignment only stores the reference;
it neither reads that provider nor refreshes the active child. Only the mounted active child
receives its matching provider and owns validation, requests, bounded page data, loading, errors,
retry and global totals, as described by [knowledge-base](./lr-knowledge-base.md) and
[ingestion-queue](./lr-ingestion-queue.md). The shell adds no `sourcePageNumber`, `sourcePageSize` or
`sourceTotal` API and keeps no page cache or inactive child instance.

An active provider assignment, including the same reference, synchronously forwards one refresh;
the following shell render does not repeat that assignment. A keyless `admin.requestUpdate()`
refreshes only the current child once. Named heading/label/slot paints and re-picking the active
tab do not refresh providers. To use a repeated `lr-activate` as a refresh intent, explicitly call
`requestUpdate()` in the host. Locale changes follow the active child's locale-dependent refresh
contract. Reassign or explicitly refresh after changing provider revision/state.

Switching tabs disconnects the old child and cancels its authority; returning mounts a new child
at its documented default page 1. Page navigation state does not persist across tab switches.
If a previous same-provider page call ignores abort, the remounted child's replacement page call
waits for it to settle instead of overlapping it. Providers should settle promptly after
cancellation. Different provider identities retain independent request capacity.

A defined provider suppresses only its active collection's legacy `input-limit` notice. The
inactive provider/collection is not inspected to compute that notice, and both parent-owned
legacy collections remain intact. Source/ingestion actions are forwarded only from the current
active child with their existing names, original IDs and bounded immutable detail. Provider
replacement, refresh, tab change, disconnect and adoption revoke old action callbacks, including
retained controls that reuse an ID. Ingestion retry/cancel keep their existing namespaced detail
and non-cancelable notification semantics; the shell never performs the operation itself.

**Properties:** `sources: readonly KnowledgeSource[] = []` (attribute: false); `ingestionItems:
readonly IngestionQueueItem[] = []` (attribute: false); `activeTab: 'sources' | 'ingestion' = 'sources'`;
`label?: string` (the visible heading and the tablist's distinct accessible name; omission uses the
localized admin label, while an explicit empty string empties and hides the heading and the
tablist keeps the localized name; a non-empty host `aria-label` names the tablist instead, while
the visible heading keeps showing `label`); `headingLevel: LyraHeadingLevel = '2'` (attribute `heading-level`, the
nested source inventory's heading sits one level below; `'none'` removes heading semantics from
both);
`withoutIngestion: boolean = false` (attribute `without-ingestion`). If ingestion is active when it
becomes hidden, `activeTab`
normalizes to `'sources'`, emits `lr-tab-change`, and moves focus to the Sources tab when needed.
An invalid runtime or authored `activeTab` value follows the same fallback instead of leaving every
tab and panel inactive.

**Events:** `lr-tab-change` (`{ value }`, emitted only for a distinct accepted selection; the detail
also has `activeTab`, a deprecated second spelling of `value`),
`lr-source-create`, `lr-source-sync`, `lr-source-pause`,
`lr-source-delete`, `lr-ingestion-retry`, and `lr-ingestion-cancel` (the latter five preserve the
correlated ids/details from their composed primitives), and `lr-ingestion-item-action`
(`{ itemId, actionId }`), the `lr-item-action` of a custom action in `ingestionItems` or in the rows of
`ingestionSource`.
`lr-activate` (`detail: { value: 'sources' | 'ingestion' }`, bubbling, composed, non-cancelable)
fires on **every** user activation of an available tab — a click, or an Arrow/Home/End key —
whether or not `activeTab` actually moved. `value` is the activated tab, the same field and
identity `lr-tab-change` reports. It reports that the user picked a tab and gates
nothing. Use it for the repeat pick `lr-tab-change` deliberately stays silent for — "refresh that
queue" is a real intent — which from the keyboard is otherwise unobservable, because Home on an
already-first active tab (or End on an already-last one) activates a tab and produces no click at
all. When an activation _does_ move the tab, `lr-tab-change` is emitted first. The normalization
that moves an invalid or newly-hidden tab back to Sources is not a user activation and fires only
`lr-tab-change`.

**Slots:** `settings` — host-owned KB configuration controls.

**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `heading`, `tabs`, `tab`, `panel`, `settings`, `input-limit`.

**Themeable custom properties:** `--lr-knowledge-base-admin-tab-selected-border-color` (default
`var(--lr-color-brand)`) and `--lr-knowledge-base-admin-tab-selected-color` (default
`var(--lr-color-text)`) — the bottom-border and text color of the selected `[part="tab"]`. State
hooks: inline `var()` fallbacks at the point of use rather than `:host` declarations, so either can
be set on the element _or on any ancestor_. The selected text color also holds under hover and
press, where every tab shows a fill wash; a consumer's own `::part(tab)` rule wins over all of
these, as outer `::part()` rules always do. Under forced colors only the selected tab keeps a
`Highlight` underline. They exist because
`::part(tab)[aria-selected='true']` is invalid CSS — Shadow Parts forbids an attribute selector after
`::part()`. Left unset, rendering is unchanged.

**Optional peer deps:** none.
