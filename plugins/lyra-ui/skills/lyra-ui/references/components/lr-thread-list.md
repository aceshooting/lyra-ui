<!-- GENERATED from llms/conversation/lr-thread-list.md -->

# `lr-thread-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-thread-list.js';` (stable alias, registers tag)
- **Class** `LyraThreadList`, unregistered from `@aceshooting/lyra-ui/components/conversation/thread-list/thread-list.class.js`
- **Family** `components/conversation/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 48 parts, 44 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `search-input`: `--lr-thread-list-search-hover-border-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-thread-list`

Date groups depend on the reader's day and time zone, so server-rendered markup lists the threads without date headings; they appear right after hydration.

For the row actions and search clear button, set `--lr-icon-button-radius` for the corners. The fill, border and foreground use these tokens in resting, hover and pressed states respectively.

- `--lr-icon-button-bg`, `--lr-icon-button-border`, `--lr-icon-button-color`
- `--lr-icon-button-hover-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-hover-color`
- `--lr-icon-button-active-bg`, `--lr-icon-button-active-border`, `--lr-icon-button-active-color`

A blank or unavailable group label falls back to the default group name. When an adornment callback throws, the group still renders its label and rows. The list registers its pagination control when a provider is present and its error control when an error is displayed. For server-rendered markup that needs these child definitions on the server, import their granular entries. Await the list’s `updateComplete` on the client before using either control.

The conversation sidebar: a grouped, searchable list of chat sessions with pin/archive/delete/rename
affordances. _Data mode_ (at least one valid `threads` record, or no valid records with nothing
slotted) renders every row as a `lr-conversation-item` inside an internal `lr-virtual-list` — virtualized by
construction, scroll position and per-row state survive a `threads` replacement; zero rows renders
the built-in empty state. _Slotted mode_ (no valid `threads` records _and_ real slotted content) renders
host-supplied `lr-conversation-item`s from the default slot as-is: no grouping, virtualization, or
row actions in that mode. No thread CRUD or persistence — every mutation
(`lr-thread-pin`/`-archive`/`-delete`/`-rename`) is a controlled event carrying the _requested_ new
state; the host mutates `threads`.

With `dataSource` unset, `threads` retains the first 10,000 identities. Structural group headings do not consume that
allowance; every admitted thread remains addressable through the internal virtual list.
Use the full-source provider route below for larger sidebar collections.

A localized `threadListInputLimit` notice in `part="limit"` discloses entries omitted from the
original assignment. It describes input admission independently of search matches and the visible
virtual window. Rebinding the retained snapshot preserves the notice; a fresh input below the
limit clears it. Initial mounting and reconnecting are quiet; later changed input loss is
politely announced.

A conversation row with `slot=""` belongs to the default slot exactly like a row with no slot
attribute, including after reconnect. Named slots retain their distinct roles.

ArrowUp/ArrowDown/Home/End navigation skips rows that are disabled, hidden, `aria-hidden`, or
`inert` (including an inert ancestor introduced by `wrapRow`). Arrow navigation continues through
the complete item model at a virtual-window edge and mounts the next available row before moving
focus. Home/End always resolve the first/last thread from that complete model, even when focus
starts in a middle window; group records, collapsed-group contents, and unavailable endpoint rows
are skipped rather than becoming false boundaries.

**Dragging managed rows.** Set `rows-draggable` (or `rowsDraggable = true`) to enable native
drag-and-drop for rows rendered from `threads` or `dataSource`. The default is off. Slotted
conversation items remain caller-owned. A managed row's native transfer carries its exact ID as
`application/x-lyra-thread-id` and `text/plain` with `effectAllowed = 'copyMove'`. Read the
custom format in the application's drop handler and use the ID to apply the drop. The list
continues to handle selection, rename, and row actions as usual.

**Full-source paging:** `dataSource: ThreadListSource | undefined` (attribute:
false) takes display precedence over `threads` and the default slot. An invalid defined provider
fails visibly; setting `undefined` restores the current legacy data/slotted precedence.
`sourcePageNumber: number = 1` (`source-page-number`) is one-based, and `sourcePageSize: number = 100`
(`source-page-size`) normalizes to 1–500. Readonly `sourceTotal: number | null` is the exact global
current-query record count before group collapse, or `null` before success and without a source.
Query/page-size changes return to page 1; collapse changes preserve the current record page.
An out-of-range page receives at most one corrective last-page request.
The built-in pager proposes a page with cancelable `lr-source-page-change-request` (`detail: { pageNumber }`,
one-based); `preventDefault()` skips the write. Every component-owned `sourcePageNumber` write (an
accepted pager request, the reset to page 1, the provider's last-page correction, or the jump to
the page holding `activeConversationId`) then fires `lr-source-page-change` (`detail: { pageNumber }`), so
a controlled `.sourcePageNumber=${state.pageNumber}` binding can follow it; host assignments never fire it, and
one that replaces a component write before it is reported silences that report.

```ts
import type { ThreadListSource, ThreadListSourceQuery } from
  "@aceshooting/lyra-ui/components/conversation/thread-list/thread-list.class.js";
import type { LyraPageSource, LyraPageResult, LyraSourceRecord } from
  "@aceshooting/lyra-ui/data-sources.js";
```

`ThreadListSource` is `LyraPageSource<LyraChatThread, ThreadListSourceQuery>`. The provider has an
immutable `revision` (nonempty string or finite number), `query({ revision, locale, signal, pageNumber,
pageSize, query })`, `lookup(keys, context)`, and `locate(key, query, context)`. Query returns
`{ rows, total, groups? }`; records have `{ key, order, value }`, where `key === value.id`, `order`
is a safe stable canonical source ordinal and `value` is a complete `LyraChatThread`. Counts are
safe nonnegative integers; page keys/orders must be unique and the response must contain exactly
the requested in-bounds row count. Lookup returns complete globally present requested records,
omitting absent keys; locate returns the absolute current-query record index or `null`.

The forwarded `ThreadListSourceQuery` contains `{ search, withArchived, grouping,
collapsedGroupIds, filter, groupBy, getGroupLabel, groupOrder }`. The provider applies search,
filtering, ordering and grouping globally before paging. Grouped responses require
`groups: [{ key, label, startIndex, itemCount }]`: global nonoverlapping intervals covering the
page, including the header of a group that began on an earlier page. At most 500 records plus
500 structural headings are modeled. Collapsed rows retain their original record positions and
actionable heading; collapse does not redefine the global total or page boundaries. Complete-group
callbacks/adornments are not computed from partial pages. Row rendering hooks continue to receive
the original provider record identity. Per-record display strings share a 65,536 UTF-16-unit bound;
keys/group text are each at most 65,536 units and share a 2,000,000-unit admission budget.
Malformed or oversized pages show a localized failure without clipping records.

`activeConversationId` uses global `locate` once per active/query binding, then scrolls the bounded
page's matching row into view. Manual paging preserves the controlled active ID without repeatedly
jumping back; clearing/restoring that ID locates again. Arrow/Home/End navigation addresses the
current page's virtual item model; global paging and active-ID lookup reach other logical pages.
Source `lr-filter-change` reports the provider's full matching `total`, not the loaded row count.
Existing controlled thread-action IDs and group-toggle/veto contracts remain unchanged.

The provider remains host-owned by identity. Reassign even the same object, or call a keyless
`requestUpdate()`, after revision/state changes. Named presentation changes reuse the accepted
page. Replacement, refresh, disconnect and adoption revoke obsolete requests/actions/reveals.
Each page/lookup/locate lane allows one physically unsettled provider call and only the latest
queued intent; an ignored abort holds its physical permit until settlement. Only bounded current
and in-progress pages are modeled, without a full-source search corpus or thread index. Provider
storage/indexing and complete-source consistency remain host obligations.

Loading uses `source-status`; `source-pagination` contains the global pager. Provider errors reuse
the existing localized `error` surface/slot and cancelable `lr-retry-request`; its default retries
the current provider page and clears the host error, while `preventDefault()` vetoes it. Existing
row and group parts remain applicable. The following array admission and local grouping details
apply with `dataSource` unset; row presentation/actions apply to provider rows as well.

**Exported source query declaration:**

`ThreadListSourceQuery {
  readonly search: string;
  readonly withArchived: boolean;
  readonly grouping: ThreadListGrouping;
  readonly collapsedGroupIds: readonly string[];
  readonly filter: LyraThreadList['filter'];
  readonly groupBy: LyraThreadList['groupBy'];
  readonly getGroupLabel: LyraThreadList['getGroupLabel'];
  readonly groupOrder: LyraThreadList['groupOrder'];
}`

**Exported types:** `LyraChatThread { id: string; title: string; excerpt?: string; timestamp?: Date |
string | number; pinned?: boolean; archived?: boolean; status?: ConversationItemStatus; statusLabel?:
string; elapsed?: number }` (the last three set the same properties of the row's
`<lr-conversation-item>`); `ThreadRowAction = 'pin' | 'archive' |
'delete'`; `ThreadListGrouping = 'date' | 'custom' | 'none'`; `ThreadBucketKey = 'pinned' |
'today' | 'yesterday' | 'previous7' | 'previous30' | `month:${string}` | 'archived'`;
`ThreadGroupContext { id: string; threads: readonly LyraChatThread[]; bucket?: ThreadBucketKey;
date?: Date }`; and `ThreadGroupToggleDetail { groupId: string; expanded?: boolean }` (the shared
payload type for the `lr-group-toggle-request`/`lr-group-toggle` pair; this component supplies
`expanded` on emitted events, though the type keeps it optional). `LyraThreadList` and
`LyraThreadListEventMap` are exported alongside them. The class
module, normal and stable tag-shaped registration entries, conversation family entry, and package
root all retain this complete thread-list surface; the former `ChatThread` name is not retained.
Data-mode thread ids must be nonempty, nonblank, and unique, and every row must have a string
`title`; invalid rows and later duplicates are omitted with the first valid occurrence winning
before the mode is selected, so focus, actions, slot ownership, and emitted `conversationId`
values remain unambiguous.

Display fields are captured when `threads` is assigned. After a change, create and assign a new
collection; changing an assigned record or mutating the assigned array does not update the view.
`filter`, `groupBy`, row callbacks, and group contexts receive the original source records. A `filter` that throws counts as no match for that row. The built-in search ignores case and accents.

**Properties:** `threads: LyraChatThread[] = []` (attribute: false). `activeConversationId: string = ''`
(attribute `active-conversation-id`) — data mode:
marks the matching row `active`/`aria-current` and scrolls it into view. `searchable: boolean =
false` (reflected) — shows the built-in search field, including a `part="clear-button"` icon button
that appears next to it once it has a value (never when empty), clears it on click, fires the same
`lr-filter-change`/`lr-query-change` event typing already fires, and returns focus to the field. Its
accessible name is the localized `clear` message (the same key `<lr-input>`'s own clear button
uses). `size: LyraSize = 'm'` (reflected) — shared density tier for the search field and data-mode
rows, on the six-step ladder (`2xs`/`xs`/`s`/`m`/`l`/`xl`; `small`/`medium`/`large` remain
accepted). Invalid values and attribute removal restore `m`. Slotted rows retain their own size.
The search gutter and clear button keep their own independent custom properties. `filter?: (thread, query) => boolean`
(attribute: false) — overrides the default case-insensitive `title` + `excerpt` substring match.
`grouping: ThreadListGrouping = 'date'` — data mode: bucket rows under localized date headers
(Pinned/Today/Yesterday/Previous 7 days/Previous 30 days/one bucket per month/Archived; a future
timestamp counts as Today, a missing or invalid one files under Previous 30 days), use the
arbitrary grouping callbacks below, or render a flat list. `groupBy?: (thread: LyraChatThread) => string`
(attribute: false) derives each group id in `grouping="custom"`; rows whose callback throws or
returns a malformed or blank ID are omitted from that grouped view, and omitting the callback leaves
custom mode flat. `getGroupLabel?: (context: ThreadGroupContext) => string` (attribute: false) supplies the
plain-text accessible/visible label; `renderGroupAdornment?: (context) => TemplateResult` supplies
separate rich content beside the toggle without nesting it inside the button. Both are re-invoked
when the threads, grouping inputs, locale or the callback itself change, or on `requestUpdate()`;
other updates (selection, size, label) reuse the built item model. `groupOrder?: string[] | ((a: string, b:
string) => number)` (attribute: false) supplies an explicit order or comparator; ids omitted from an
array follow in first-seen order. `collapsedGroupIds: string[] = []` (attribute: false) is the
collapsed state for both date and custom groups, **self-managed by default**: activating the
built-in group toggle updates this array directly. A collapsed group's header remains in the
virtual list while its conversation rows are removed from the virtual-list item/measurement set.
Prevent the default of the cancelable `lr-group-toggle-request` event (see **Events** below) to
veto that write and keep this property fully controlled instead. Group headers and threads use separate
internal key namespaces, so every public `activeConversationId` remains a raw thread id — even a value such as
`group:today` cannot collide with the `today` group header. `rowActions: ThreadRowAction[] = []`
(attribute: false, each `'pin' | 'archive' | 'delete'`) —
data mode only: built-in icon buttons rendered into each row's `actions` slot. Their accessible
names combine the localized action with the thread title (or the ID when the title is blank).
Override the `conversationActionWithTitle` string to change how the action and title are combined.
`withArchived: boolean
= false` (attribute `with-archived`, reflected) — data mode: include `archived` threads (in their own
trailing group). `withoutRename: boolean = false` (attribute `without-rename`, reflected) — forwarded to
each data-mode row, turning its inline rename off. `withoutPinIcon: boolean = false` (attribute
`without-pin-icon`, reflected) — data mode: omits the `pin-icon` indicator; each pinned row keeps a
visually hidden "Pinned" label, so its accessible name is unchanged. `withoutGroupIcon: boolean =
false` (attribute `without-group-icon`, reflected) — data mode: omits the decorative `group-icon`
chevron from group headers and their sticky copy; the toggle keeps `aria-expanded`. Row density
already follows `size`, which is forwarded to every row.
`stickyGroups: boolean = false` (attribute `sticky-groups`, reflected) — data mode: pins
the current date/custom group's header to the top of the scroll viewport while its rows are in view,
pushing it off as the next group's header arrives. Group headers are ordinary virtualized rows, so
this renders an `aria-hidden` copy of the header into the internal `lr-virtual-list`'s sticky layer:
the real row keeps the `role="heading"`/`aria-level` semantics and its interactive toggle. The
pinned copy is inert, pointer-transparent presentation content: its toggle and adornments do not
receive interaction, and it adds no second tab stop. Default `false` pins no header; `grouping="none"` has no
headers to pin, so it is a no-op there. `label?: string` — accessible name for the list region.
Omitting it uses the localized `threadListLabel`; an explicit empty string intentionally leaves the
list unnamed. `error: boolean = false` (reflected) — data mode only: reports a failed thread-list
load. While set, the built-in `<lr-empty>` failed-load state (matching `<lr-table>`'s own `error`
contract) replaces the virtual list/empty state; `error` beats the built-in empty state.
`errorHeading?: string` (`error-heading`) — failed-load heading override; omitted localizes the
same `tableLoadFailed` default `<lr-table>` uses. `errorDescription: string = ''`
(`error-description`) — failed-load supporting copy. `wrapRow?: (thread: LyraChatThread, row: TemplateResult) =>
TemplateResult` (attribute: false) — data mode only: wraps each row's built-in
`lr-conversation-item` with host-supplied content that has no home in the item's own `label`/`excerpt`/`meta`/`actions` surface (e.g. a leading purpose
icon — the item has no default slot to receive one); unset renders the built-in row unwrapped.
`renderActions?: (thread: LyraChatThread) => TemplateResult` (attribute: false) — data mode only:
appends host-supplied content (re-invoked per row on every render, e.g. an `lr-dropdown` containing `lr-menu` with custom
actions) after the built-in `rowActions` output in each row's `actions` slot; events it fires reach
the host normally and never trigger `lr-select`. Overlays returned here resolve the `fixed`
strategy inside the virtual row by default (an explicit `positioning-strategy`/`hoist` or an
ancestor `--lr-positioning-strategy` still wins), and a trapped `fixed` menu opens at full size
outside the list, in the browser top layer where the native Popover API exists, in left-to-right
and right-to-left documents, with no consumer CSS. A promoted menu whose trigger scrolls out of the
list is hidden until the trigger returns. Where the Popover API is absent, the row holding an open
`lr-dropdown` stops transforming while it is open, so its menu is still not clipped. While such a
menu is open its row carries `row-item-base-menu-open` (see the parts below) and keeps its built-in
hover tint. Arrow, Home and End keys a returned control already handled (`lr-menu` moving between
its own items, a dropdown trigger opening its menu) stay with that control rather than also moving
focus to another row. Unset renders only the built-in
`rowActions`.
`renderStart?: (thread: LyraChatThread) => TemplateResult` (attribute: false) — renders non-interactive
start-side content in each virtualized row. Return an empty template to omit the leading space.
`renderExcerpt?: (thread: LyraChatThread) => TemplateResult`
(attribute: false) — renders rich content into the row item's own `excerpt` slot, winning over the
plain-string `excerpt` property (e.g. a server-highlighted search-match snippet), while leaving the
built-in label layout and inline-rename affordance untouched. `<mark>` descendants returned by this
hook receive the default, component-themeable highlight treatment documented below.
`renderMeta?: (thread: LyraChatThread) => TemplateResult | string | typeof nothing | null | undefined`
(attribute: false) — appends structured metadata in the row's meta region. Return `nothing`,
`undefined`, `null`, an empty string, or an empty template (including one that interpolates only an
empty mapped list) to omit the custom metadata wrapper.
Built-in pin metadata still appears where applicable.
`renderRowContent?: (thread: LyraChatThread) => TemplateResult` (attribute: false) — replaces the
conversation item's label/excerpt/meta content area with custom non-interactive row content.
`renderExcerpt`, `renderMeta` and the "Pinned" status do not render beside it, so include what the
row needs.
Excerpt, meta and row-content output is part of the row's accessible name, so keep it short,
non-focusable text; without `renderRowContent`, a pinned row adds the localized "Pinned" status (the `pin-icon` part is a
named image) to that name. `renderStart` output stays out of the name.
`formatDate?: (date: Date) => string` (attribute: false) — overrides month-group date formatting;
a formatter that throws, or returns `null`/`undefined`, falls back to the localized month label.
Use `getGroupLabel` for every date/custom group label. When `wrapRow` is set, its
returned content is placed inside the library-owned `row-wrapper` part; that wrapper surrounds the
complete built-in row, including built-in `rowActions` and appended `renderActions` content inside
the conversation item's `actions` slot. Use `row-wrapper` for whole-row layout, `row-actions` for
the callback-output region, and the `row-item-*` parts for the conversation item's own internals.
With `wrapRow` unset, no wrapper element or `row-wrapper` part is rendered. A row render hook
(`renderStart`, `renderExcerpt`, `renderMeta`, `renderRowContent`, `renderActions`) that throws
omits only its own output for that row, and a throwing `wrapRow` leaves that row unwrapped inside
its `row-wrapper`.

**Methods:**

- `itemElement(conversationId)` — the rendered `lr-conversation-item` for one thread's
  `conversationId` (data mode) or one slotted item's own `conversation-id` (slotted mode), or
  `null` when it is not currently rendered: filtered out by `withArchived`/search, windowed out of
  the virtualized viewport, removed from `threads`, or never present

`itemElement()` reads the DOM as it stands, so `await threadList.updateComplete` first and treat `null` as
"not rendered right now" — in particular, a data-mode row can exist in `threads` yet still return
`null` while it is scrolled outside the virtualized window.

**Slots:** default — slotted mode only: host-supplied `lr-conversation-item`s, rendered in order.
`empty` — replaces the built-in empty state. `error` — replaces the built-in failed-load state,
including its retry button, while `error` is set.

**Events:** data mode: `lr-select` (`detail: { conversationId }`), `lr-thread-pin`
(`detail: { conversationId, pinned }` — the requested new state), `lr-thread-archive`
(`detail: { conversationId, archived }`), `lr-thread-delete` (`detail: { conversationId }`, no
built-in confirmation), `lr-thread-rename` (`detail: { conversationId, label }`, correlated and
re-emitted from the owned row), `lr-filter-change` (`detail: { query, matchCount }`). Slotted mode
instead emits `lr-query-change` (`detail: { query }`) and never claims a match count it cannot own. Both
details also carry `text`, a deprecated copy of `query`.
`lr-group-toggle-request` (`detail: { groupId, expanded }`, cancelable) — proposed before a
custom/date group's collapse state changes; calling `preventDefault()` skips the built-in
`collapsedGroupIds` write and suppresses the following `lr-group-toggle`, leaving the group's
collapse state fully controlled. `lr-group-toggle` (`detail: { groupId, expanded }`) — the
change was accepted and, unless `lr-group-toggle-request` was prevented, already applied to
`collapsedGroupIds`; native group buttons provide Enter/Space activation and explicit
`aria-expanded="true"|"false"` regardless. A consumer that already listens for `lr-group-toggle`
and reassigns `collapsedGroupIds` itself keeps working unchanged: this component's own write, when
it happens, always precedes that listener in the same synchronous dispatch, so the host's own
assignment simply wins last. `searchable` only: `blur`/`focus` (no detail) — re-dispatched from
the internal search `<input>`'s own `blur`/`focus`, bubbling and composed unlike the native events,
which are neither. `lr-retry-request` (`detail: null`, cancelable) — the built-in `[part='retry-button']`
was activated, only rendered while `error` is set or a `dataSource` page fails; the default action clears `error`,
`preventDefault()` leaves it set instead. `dataSource` only: `lr-source-page-change-request`
(`detail: { pageNumber }`, cancelable) and `lr-source-page-change` (`detail: { pageNumber }`), described under
**Full-source paging**.
- `lr-thread-drag-start` (cancelable) carries `ThreadRowDragDetail` with `conversationId` and
  `dataTransfer`. The native transfer is already populated. The listener can customize it
  synchronously or cancel the drag with `preventDefault()`.
- `lr-thread-drag-end` carries the same detail shape when the original managed row receives the
  native drag-end event. The ID is the one captured at drag start. The native transfer's
  `dropEffect` reports the browser's final operation.
**CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `search`/`search-input` (the search field wrapper and `<input
type="search">`), `clear-button` (clears the search field; rendered only while it has a value,
mirroring `<lr-input>`'s own `clearable` contract's part name), `list` (the list region), `empty`,
`limit` (original thread input-loss notice),
`error` (the built-in `<lr-empty>` host rendered while `error` is set, with `error-base`/
`error-icon`/`error-heading`/`error-description`/`error-actions` exported from its own parts, plus
`retry-button` for the built-in retry control), `viewport` (the actual internal virtual-list
scroll container, suitable for scrollbar styling; it honors the theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks, each
defaulting to `auto`, so one ancestor declaration retunes it with every other internal scroller), `row-action` (a built-in pin/archive/delete icon
button), `pin-icon` (the small pin indicator on a pinned row), `group-header`, `group-toggle` (named
by its visible group label while `aria-expanded` reports the state),
`group-label`, `group-adornment`, `group-icon`, `group-icon-collapsed`, `group-sticky` (`sticky-groups` only: the pinned copy of the current
group's header, exported from the internal `lr-virtual-list`'s sticky layer — it wraps a visual
copy of the `group-header`/`group-label`/`group-icon` markup, so those parts style the real header
row and the pinned copy alike; the copy has no `group-toggle` or `group-adornment`, and the band
itself is where a shadow or bottom border belongs), `row` (all exported across the internal `lr-virtual-list` shadow
boundary), `row-wrapper` (the wrapper around `wrapRow` output, only present when `wrapRow` is set;
row-only — group headers are never passed through `wrapRow`, so they never carry it), and
`row-start`/`row-excerpt`/`row-content`/`row-meta`/`row-actions` (the library-owned wrappers around
their corresponding render-hook output; inherited fonts, layout values, and theme custom properties
reach callback-rendered descendants through these parts). `row-excerpt` wraps `renderExcerpt`
output, which is slotted into the row item's own `excerpt` slot.

With `dataSource` set, additional CSS parts are `source-status` (provider loading text) and `source-pagination` (the
provider page-navigation host).

Data mode additionally forwards each row `<lr-conversation-item>`'s own parts under a `row-item-`
prefix: `row-item-base`, `row-item-base-menu-open`, `row-item-active-indicator`, `row-item-select-button`, `row-item-start`, `row-item-content`,
`row-item-label`, `row-item-label-input`, `row-item-rename-button`, `row-item-excerpt`,
`row-item-meta`, `row-item-status`, `row-item-timestamp`, `row-item-actions`.

**Row menu-open state:** `row-item-base-menu-open` is carried by `row-item-base` while a menu that
`renderActions` opened from that row (`lr-dropdown`, `lr-popover`, `lr-context-menu` or a picker (`lr-select`, `lr-combobox`, `lr-color-picker`, `lr-date-input`, `lr-time-input`, `lr-export-button`)) is open,
however it was opened. That menu sits in the browser top layer, where Chromium and WebKit stop
matching `:hover` and `:focus-within` on the row while the pointer or keyboard focus is inside it.
A menu trigger revealed on row hover or focus must key on this state too, or it hides while its own
menu is open — and a `display`-based reveal hides the menu with it, because an open menu is
concealed once its trigger stops being measurable. `::part()` cannot be followed by a descendant,
so carry the reveal to `row-actions` through an inherited custom property:

```css
lr-thread-list::part(row-item-base):hover,
lr-thread-list::part(row-item-base):focus-within,
lr-thread-list::part(row-item-base-menu-open) {
  --app-row-actions-opacity: 1;
}
lr-thread-list::part(row-actions) {
  opacity: var(--app-row-actions-opacity, 0);
}
```

**Themeable excerpt highlights:** `<mark>` descendants returned by `renderExcerpt` use
`--lr-thread-list-excerpt-highlight-bg` (default `var(--lr-color-warning-quiet)`),
`--lr-thread-list-excerpt-highlight-color` (default `currentColor`, inheriting the excerpt text color),
`--lr-thread-list-excerpt-highlight-radius` (default `var(--lr-radius-xs)`), and
`--lr-thread-list-excerpt-highlight-padding` (default `0`). These properties inherit through the
internal virtual-list's generic mark hook, so set them on `lr-thread-list` or any ancestor. They do not style
marks returned by `renderRowContent` or any other hook.

**Sticky group header:** `--lr-thread-list-group-header-bg` (default `var(--lr-color-surface)`) keeps
the pinned header opaque over scrolled rows.

**Group header density:** `--lr-thread-list-group-header-padding` (default `var(--lr-space-xs)
var(--lr-space-s)`), `--lr-thread-list-group-toggle-font-size` (default `var(--lr-size-1em)`),
`--lr-thread-list-group-toggle-color` (default `var(--lr-color-text-quiet)`),
`--lr-thread-list-group-letter-spacing` (default `inherit`), and
`--lr-thread-list-group-text-transform` (default `inherit`) — applied so the toggle and its sticky
copy match — plus `--lr-thread-list-group-toggle-font-weight` (default
`var(--lr-font-weight-semibold)`) and `--lr-thread-list-group-toggle-min-block-size` (default
`var(--lr-icon-button-size)`).

**Excerpt line clamping:** `--lr-thread-list-excerpt-lines` (default `1`) caps the visible line
count of data-mode row excerpts (plain `excerpt` and populated `renderExcerpt` output) with
ellipsis truncation while leaving empty excerpts collapsed.

**Themeable control states:** `--lr-thread-list-group-toggle-hover-bg` (default
`var(--lr-color-surface-raised)`), `--lr-thread-list-group-toggle-hover-color` (default
`var(--lr-color-text)`), `--lr-thread-list-group-toggle-active-bg` (default `color-mix(in oklab,
var(--lr-thread-list-group-toggle-hover-bg, var(--lr-color-surface-raised)),
var(--lr-color-mix-partner) var(--lr-color-mix-active))`), and
`--lr-thread-list-group-toggle-active-color` (default
`var(--lr-thread-list-group-toggle-hover-color, var(--lr-color-text))`) style group-toggle hover
and pressed states. `--lr-thread-list-row-action-hover-bg` (default
`var(--lr-icon-button-hover-bg, var(--lr-color-surface-raised))`), `--lr-thread-list-row-action-hover-color`
(default `var(--lr-icon-button-hover-color, var(--lr-color-text))`), `--lr-thread-list-row-action-active-bg`
(default `var(--lr-icon-button-active-bg, color-mix(in oklab, var(--lr-thread-list-row-action-hover-bg,
var(--lr-icon-button-hover-bg, var(--lr-color-surface-raised))), var(--lr-color-mix-partner)
var(--lr-color-mix-active)))`), and `--lr-thread-list-row-action-active-color` (default
`var(--lr-icon-button-active-color, var(--lr-thread-list-row-action-hover-color,
var(--lr-icon-button-hover-color, var(--lr-color-text))))`) do the same for row actions. Row actions
and the search clear button otherwise read the shared `--lr-icon-button-*` tokens (`bg`, `border`,
`color`, `radius` and their `-hover`/`-active` states), so an icon-button theme reaches them too.
Under forced colors a hovered or pressed row action paints `Highlight`/`HighlightText`.

**Themeable search geometry:** `--lr-thread-list-search-padding` (default `var(--lr-space-s)`) is
the gutter around the search row and `--lr-thread-list-search-gap` (default `var(--lr-space-xs)`)
the gap between the field and its clear button; neither follows `size`.
`--lr-thread-list-search-border-block-end` (default
`var(--lr-border-width-thin) solid var(--lr-color-border-subtle)`) is the divider below the row, as a
full border shorthand; `none` removes it.
`--lr-thread-list-search-min-height` and `--lr-thread-list-search-font-size` are unset while `size`
is — the field is then as tall as its own text and inherits the ambient text size — and a tier
resolves them to that tier's shared form-control height and font size.
`--lr-thread-list-search-padding-inline` (default `var(--lr-space-s)`),
`--lr-thread-list-search-padding-block` (default `var(--lr-space-xs)`) and
`--lr-thread-list-search-radius` (default `var(--lr-radius)`) are replaced by the tier's shared
form-control values when `size` is set. `--lr-thread-list-search-clear-size` (default
`var(--lr-icon-button-size)`) is the clear button's box; it never follows `size`, because that button is
a tap target floored at `--lr-icon-button-size` rather than a text box, so only a larger value changes it.
`--lr-thread-list-search-bg` (default
`var(--lr-color-surface)`), `--lr-thread-list-search-border-color` (default `var(--lr-color-border)`)
and `--lr-thread-list-search-color` (default `var(--lr-color-text)`) paint the search field. Every one of these wins over
the tier, so a consumer can take a tier and then move one value.
`--lr-thread-list-search-hover-border-color` (default `var(--lr-color-brand)`) is the hovered search
field's edge.

**Keep the two prefixes straight — they are different surfaces.** The `row-*` parts wrap _this_
component's own render-callback output (`wrapRow`, `renderStart`, `renderExcerpt`,
`renderRowContent`, `renderMeta`, `renderActions`); the `row-item-*` parts are the row item's
_internals_. Row density
in particular lives in `row-item-base`'s padding and `row-item-label`'s font size, so
`::part(row-item-base)` is the supported way to build a dense sidebar.

For plain row density, use `size="s"` — the list forwards its size to each data-mode row. The `row-item-*` parts remain the lever for tuning beyond it (a different font
size, a different padding ratio):

```css
lr-thread-list::part(row-item-base) {
  padding-block: 0.25rem;
}
lr-thread-list::part(row-item-label) {
  font-size: 0.8125rem;
}
```

Do **not** reach for `::part(row) { --lr-theme-space-s: … }` instead. A part is not a theme scope,
so the input does not re-derive the spacing of the components nested in the row; and a scope there
would be a whole-subtree retheme that shrinks everything inside the row, including the items of a
`renderActions` menu, below the accessible touch-target minimum. The `row-item-*` parts exist so row
density can be tuned without that blast radius.

**Sizing:** the internal list fills whatever height this component is given, with no consumer CSS —
`[part='viewport']` is the real scroll container, and it falls back to `lr-virtual-list`'s own `24rem`
default only when the container has no resolvable height. This is deliberately _not_ implemented by
setting `--lr-virtual-list-height: 100%`: that percentage resolves against this host, which is a flex
item, so in an auto-height container it chains to `auto` and the viewport either collapses to zero
(with no rows) or grows to the full un-virtualized content height (with rows) — defeating
virtualization in both directions. Instead the list host is made a column flex container, which turns
the shipped `24rem` into a _flex-basis_: it grows to fill a bounded pane, shrinks below `24rem` in a
short one, and falls back to exactly `24rem` in an auto-height container.

`sticky-groups` keeps the current date group's header visible while scrolling through a long sidebar;
style the pinned band with `lr-thread-list::part(group-sticky)`.

```html
<lr-thread-list searchable sticky-groups></lr-thread-list>
<script type="module">
  const list = document.querySelector("lr-thread-list");
  list.threads = threads;
  list.activeConversationId = activeThreadId;
  list.rowActions = ["pin", "archive", "delete"];
  list.addEventListener("lr-select", (e) => openThread(e.detail.conversationId));
</script>
```

Composed with `lr-multi-split` (or `lr-app-rail` + `lr-responsive-panel`): thread-list in the start
pane driving `activeConversationId`, `lr-chat-viewport` + `lr-chat-composer` in the main pane.
