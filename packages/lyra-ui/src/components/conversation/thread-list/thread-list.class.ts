import { createInputMemo } from '../../../internal/input-memo.js';
import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraPageSource } from '../../../data-sources.js';
import type { SourcePageState } from '../../../internal/source-page-controller.js';
import {
  normalizeSourcePageNumber,
  rejectZeroBasedPage,
  normalizeSourcePageSize,
  sourcePageNumberOfRecord,
  SourceQueryInputs,
} from '../../../internal/source-paging.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { announceVia } from '../../../internal/live-region-announcement.js';
import { syncInputLimit } from '../../../internal/input-limit-announcement.js';
import {
  collectionSupport,
  observeOwnedCollectionWrites,
  publicCollectionTruncation,
} from '../../../internal/collection-snapshot.js';
import { tag } from '../../../internal/prefix.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { hasSlotContent } from '../../../internal/slot-content.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import type { LyraConversationItem } from '../conversation-item/conversation-item.class.js';
import type {
  LyraVirtualList,
  LyraVirtualListGroup,
} from '../../layout/virtual-list/virtual-list.class.js';
import { setVirtualListRecycledContent } from '../../../internal/virtual-list-composition.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import { styles } from './thread-list.styles.js';
import { contextualSizes } from '../../../internal/contextual-vocabulary.styles.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import {
  canonicalThreads,
  ThreadListPageController,
  type ThreadListItem,
  type ThreadListModel,
} from './thread-list-source.js';
import { startOfLocalDay } from '../../../internal/group-by-recency.js';
import { requiredSizeConverter, type LyraSize } from '../../../internal/variants.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraChatThread, ThreadListGrouping } from './thread-list-types.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { lyraLocaleCatalogVersion } from '../../../internal/localization-runtime.js';
import {
  ThreadListModelCache,
  threadListItemKey,
  type ThreadGroupContext,
  type ThreadListGroupItem,
  type ThreadNamedBucketKey,
  type ThreadRowAction,
} from './thread-list-model.js';
import {
  ThreadListInteractionController,
  type ThreadRowDragDetail,
} from './thread-list-interaction.js';
import {
  renderThreadListDataContent,
  renderThreadListGroupHeader,
  renderThreadListRow,
  renderThreadListSearch,
} from './thread-list-templates.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_archiveConversation, LYRA_DEFAULT_conversationActionWithTitle, LYRA_DEFAULT_deleteConversation, LYRA_DEFAULT_pinConversation, LYRA_DEFAULT_searchThreads, LYRA_DEFAULT_threadGroupArchived, LYRA_DEFAULT_threadGroupPinned, LYRA_DEFAULT_threadGroupPrevious30Days, LYRA_DEFAULT_threadGroupPrevious7Days, LYRA_DEFAULT_threadGroupToday, LYRA_DEFAULT_threadGroupYesterday, LYRA_DEFAULT_threadListEmpty, LYRA_DEFAULT_threadListInputLimit, LYRA_DEFAULT_threadListLabel, LYRA_DEFAULT_threadListMatchAnnounce, LYRA_DEFAULT_unarchiveConversation, LYRA_DEFAULT_unpinConversation } from '../../../internal/default-strings/conversation.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_clear, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_retry, LYRA_DEFAULT_tableLoadFailed } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

// Provider mode registers the pager, and a failed load the error view, the first time each renders.
const THREAD_LIST_CHILDREN = {
  pagination: () => import('../../lr-pagination.js'),
  empty: () => import('../../lr-empty.js'),
};

export type { LyraChatThread, ThreadBucketKey, ThreadListGrouping } from './thread-list-types.js';
export type { ThreadGroupContext, ThreadRowAction } from './thread-list-model.js';
export type { ThreadRowDragDetail } from './thread-list-interaction.js';

const NO_STRINGS: readonly string[] = Object.freeze([]);
const NO_ROW_ACTIONS: readonly ThreadRowAction[] = Object.freeze([]);

/** Global provider query; callbacks are applied by the provider, never to a partial page. */
export interface ThreadListSourceQuery {
  readonly search: string;
  readonly withArchived: boolean;
  readonly grouping: ThreadListGrouping;
  readonly collapsedGroupIds: readonly string[];
  readonly filter: LyraThreadList['filter'];
  readonly groupBy: LyraThreadList['groupBy'];
  readonly getGroupLabel: LyraThreadList['getGroupLabel'];
  readonly groupOrder: LyraThreadList['groupOrder'];
}
export type ThreadListSource = LyraPageSource<LyraChatThread, ThreadListSourceQuery>;

/** Payload shared by the `lr-group-toggle-request`/`lr-group-toggle` pair. */
export interface ThreadGroupToggleDetail {
  groupId: string;
  /** Whether the group is shown in the resulting (on `lr-group-toggle-request`, the proposed)
   *  state. Always present on events this component dispatches. */
  expanded?: boolean;
}

/** Payload shared by the `lr-source-page-change-request`/`lr-source-page-change` pair. */
export interface ThreadListSourcePageChangeDetail {
  /** Source record page, from 1: proposed on the request, applied on the change. */
  readonly pageNumber: number;
}

export interface LyraThreadListEventMap {
  'lr-source-page-change-request': CustomEvent<ThreadListSourcePageChangeDetail>;
  'lr-source-page-change': CustomEvent<ThreadListSourcePageChangeDetail>;
  'lr-select': CustomEvent<{ conversationId: string }>;
  'lr-thread-drag-start': CustomEvent<ThreadRowDragDetail>;
  'lr-thread-drag-end': CustomEvent<ThreadRowDragDetail>;
  'lr-thread-pin': CustomEvent<{ conversationId: string; pinned: boolean }>;
  'lr-thread-archive': CustomEvent<{
    conversationId: string;
    archived: boolean;
  }>;
  'lr-thread-delete': CustomEvent<{ conversationId: string }>;
  'lr-thread-rename': CustomEvent<{ conversationId: string; label: string }>;
  'lr-filter-change': CustomEvent<{
    query: string;
    /** @deprecated Read `query`, which has the same value. */
    text: string;
    matchCount: number;
  }>;
  'lr-query-change': CustomEvent<{
    query: string;
    /** @deprecated Read `query`, which has the same value. */
    text: string;
  }>;
  'lr-group-toggle-request': CustomEvent<ThreadGroupToggleDetail>;
  'lr-group-toggle': CustomEvent<ThreadGroupToggleDetail>;
  /** The built-in `[part='retry-button']` was activated, only rendered while `error` is set or a `dataSource` page fails.
   *  Cancelable: the default action clears `error`; `preventDefault()` leaves it set instead. */
  'lr-retry-request': CustomEvent<null>;
  blur: FocusEvent;
  focus: FocusEvent;
}

/**
 * `<lr-thread-list>` — the conversation sidebar: a grouped, searchable list of chat sessions with
 * pin/archive/delete/rename affordances. *Data mode* (non-empty `threads`, or empty `threads` with
 * nothing slotted) renders every row as a `<lr-conversation-item>` inside an internal
 * `<lr-virtual-list>` — virtualized by construction, scroll position and per-row state survive a
 * `threads` replacement; zero rows renders the built-in empty state. *Slotted mode* (empty `threads`
 * *and* real slotted content) renders host-supplied `<lr-conversation-item>`s from the default slot
 * as-is: no grouping, virtualization, or row actions in that mode — those are data-mode-only by design
 * (shadow DOM cannot inject group headers between slotted children).
 *
 * No thread CRUD or persistence: every mutation (`lr-thread-pin`/`-archive`/`-delete`/`-rename`) is
 * a controlled event carrying the *requested* new state — the host mutates `threads`.
 * Data-mode thread `id` values must be nonempty, nonblank, and unique. Untyped invalid rows and
 * later duplicates are omitted deterministically, so focus, virtualization, actions, and emitted
 * `conversationId` values all resolve to the first valid occurrence.
 * Arrow/Home/End navigation skips unavailable rows, including a row placed below an `inert`
 * ancestor by `wrapRow`. Arrow navigation continues through the complete item model at a virtual
 * window edge; Home/End always resolve the first/last complete-model thread even from a middle
 * window, mounting candidates until an available row can receive focus.
 *
 * Data mode: a host needing content with no home in `lr-conversation-item`'s own
 * `label`/`excerpt`/`meta`/`actions` surface sets `wrapRow` to wrap the already-built row. For
 * common row composition, `renderStart`, `renderExcerpt`, `renderMeta`, and `renderRowContent`
 * provide focused virtualized render hooks -- `renderExcerpt` renders into the row item's own
 * `excerpt` slot (winning over the plain-string `excerpt` property) for rich per-row content such
 * as a highlighted search snippet. Excerpt, meta and row-content output joins the row's
 * content-derived accessible name, as does a pinned row's localized "Pinned" status; `renderStart`
 * output stays out of it. A host needing a fully custom
 * `actions` surface itself — beyond `rowActions`'s closed `pin | archive | delete` set, e.g. a
 * `<lr-dropdown>` + `<lr-menu>` with Rename/Delete — sets `renderActions` instead; its content is appended after any
 * built-in `rowActions` output in the same slot, and `wrapRow` continues to compose around the result.
 * A row hook that throws omits only its own output for that row; a throwing `wrapRow` leaves that
 * row unwrapped inside its `row-wrapper`.
 *
 * Public collection properties take bounded, detached readonly sequences. Thread display fields
 * are projected from own data descriptors once per assignment; callbacks retain the caller's
 * exact source thread identity. Create a new collection and reassign it after changes; mutating
 * the assigned array does not update the view.
 *
 * A separate `error` state reports a failed load: while `error` is set, the built-in `<lr-empty>`
 * failed-load state (the same `error`-prefixed exported parts and `[part='retry-button']` as
 * `<lr-table>`) replaces the virtual list/empty state, behind its own `error` slot. `error` beats
 * the built-in empty state, matching `<lr-table>`'s own precedence.
 *
 * With dataSource, the provider owns global search, filtering, ordering and group metadata.
 * Source pages contain at most 500 records plus their intersecting group headings. sourceTotal
 * counts all matching records before collapse; collapsedGroupIds hides only the current page's
 * members and keeps their headings actionable. Group-label callbacks are passed to the provider;
 * renderGroupAdornment is legacy-only because it requires a complete group array. Row render
 * hooks still receive the original provider record identity. Source record display text is
 * bounded to 65,536 aggregate UTF-16 units; malformed pages fail visibly without partial rows.
 * Active IDs use provider locate to navigate once without scanning; clearing/restoring an ID
 * starts a new lookup. Manual page changes do not reapply an unchanged active ID. Provider search
 * events report the authoritative global record count after success. Same-source assignment or
 * requestUpdate() refreshes; named paints retain the page. Removing dataSource restores threads
 * and default-slot behavior. Source retry preserves the existing cancelable retry event.
 *
 * @customElement lr-thread-list
 * @slot - Slotted mode only: host-supplied `lr-conversation-item`s, rendered in order. Each
 *   top-level assigned element that doesn't already carry an explicit `role` is given
 *   `role="listitem"`, since `[part="list"]` is `role="list"` in this mode and `lr-conversation-item`
 *   deliberately doesn't self-apply that role (see its own class doc).
 * @slot empty - Replaces the built-in empty state.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart source-status - Provider loading text.
 * @csspart source-pagination - Provider record-page navigation.
 * @slot error - Replaces the built-in failed-load state, including its retry button, while `error`
 *   is set.
 * @event lr-select - `detail: { conversationId }` -- a row was activated (data mode only).
 * @event lr-thread-pin - `detail: { conversationId, pinned }` -- the requested new state.
 * @event lr-thread-archive - `detail: { conversationId, archived }` -- the requested new state.
 * @event lr-thread-delete - `detail: { conversationId }` -- no built-in confirmation.
 * @event lr-thread-rename - `detail: { conversationId, label }`, re-emitted from the row's
 *   correlated `lr-rename` request (data mode only).
 * @event lr-filter-change - `detail: { query, matchCount }` -- data-mode query plus owned results. The
 *   deprecated `text` repeats `query`.
 * @event lr-query-change - `detail: { query }` -- slotted-mode query request; the host owns results. The
 *   deprecated `text` repeats `query`.
 * @event lr-group-toggle-request - `detail: { groupId, expanded }` is a cancelable proposal before a
 *   custom/date group's collapse state changes. Calling `preventDefault()` skips the built-in
 *   `collapsedGroupIds` write below and suppresses the following `lr-group-toggle`, leaving the
 *   group's collapse state fully controlled -- the host must then reassign `collapsedGroupIds`
 *   itself, mirroring `<lr-chat-message>`'s and `<lr-code-block>`'s own
 *   `lr-toggle-request`/`lr-toggle` pairs.
 * @event lr-group-toggle - `detail: { groupId, expanded }` -- a custom/date group's collapse-state
 *   change was accepted and, unless `lr-group-toggle-request` was prevented, already applied to
 *   `collapsedGroupIds`. A host that already listens here and reassigns `collapsedGroupIds` itself
 *   keeps working unchanged: this component's own write, when it happens, always precedes that
 *   listener in the same synchronous event dispatch, so the host's own assignment simply wins last.
 * @event {FocusEvent} blur - `searchable`: re-dispatched from the internal search `<input>`'s own `blur` --
 *   bubbling and composed (unlike the native event, which is neither), so a listener above the
 *   shadow boundary can observe it.
 * @event {FocusEvent} focus - `searchable`: re-dispatched from the internal search `<input>`'s own `focus`,
 *   for the same reason as `blur`.
 * @event lr-source-page-change-request - `detail: { pageNumber }` (from 1) is a cancelable proposal
 *   from the built-in `[part='source-pagination']` before `sourcePageNumber` changes. Calling
 *   `preventDefault()` skips the built-in `sourcePageNumber` write and the following
 *   `lr-source-page-change`, leaving the page fully controlled.
 * @event lr-source-page-change - `detail: { pageNumber }` (from 1) -- `sourcePageNumber` was changed by
 *   the component rather than by the host: an accepted pagination request, the reset to page 1
 *   after a query input changes, the provider's correction of an out-of-range page, or the jump
 *   to the page holding `activeConversationId`. A host assignment never fires it.
 * @event lr-thread-drag-start - Cancelable native drag proposal from a managed row with `rows-draggable`.
 *   `detail: { conversationId, dataTransfer }`. The native transfer already contains the exact ID
 *   under `application/x-lyra-thread-id` and `text/plain`. Vetoing cancels the native drag.
 * @event lr-thread-drag-end - The original row received the native drag-end event.
 *   `detail: { conversationId, dataTransfer }` retains the drag-start conversation identity.
 * @event lr-retry-request - Cancelable retry proposal before the default retry action. `detail: null`.
 *   The built-in `[part='retry-button']` was activated, only rendered while
 *   `error` is set or a `dataSource` page fails. Cancelable: the default action clears `error`; `preventDefault()` leaves it
 *   set instead.
 * @csspart base - The root.
 * @csspart search - The search field wrapper.
 * @csspart search-input - The `<input type="search">`.
 * @csspart clear-button - Clears the search field. Rendered only while it has a value.
 * @csspart list - The list region.
 * @csspart empty - The empty/no-matches state.
 * @csspart limit - Original thread input-loss notice.
 * @csspart error - The built-in `<lr-empty>` host rendered while `error` is set.
 * @csspart error-base - Exported from the built-in error `<lr-empty>`'s own `base` part.
 * @csspart error-icon - Exported from the built-in error `<lr-empty>`'s own `icon` part.
 * @csspart error-heading - Exported from the built-in error `<lr-empty>`'s own `heading` part.
 * @csspart error-description - Exported from the built-in error `<lr-empty>`'s own `description` part.
 * @csspart error-actions - Exported from the built-in error `<lr-empty>`'s own `actions` part.
 * @csspart retry-button - The built-in retry control rendered into the error state's `actions`.
 * @csspart viewport - The real scroll container, exported from the internal `lr-virtual-list`. It
 *   fills this component's height with no consumer CSS (and falls back to `lr-virtual-list`'s own
 *   24rem `--lr-virtual-list-height` default when the container has no resolvable height). It
 *   honors the theme-level `--lr-theme-scrollbar-width`, `--lr-theme-scrollbar-gutter` and
 *   `--lr-theme-scrollbar-color` hooks (each defaulting to `auto`), like every internal scroller.
 * @csspart row-action - A built-in pin/archive/delete icon button (data mode, when `rowActions` includes it).
 * @csspart pin-icon - The small pin indicator shown in a pinned row's `meta` slot (data mode).
 * @csspart group-header - A date/custom group header in data mode.
 * @csspart group-sticky - `sticky-groups` only: the pinned copy of the current group's header,
 *   exported from the internal `lr-virtual-list`'s sticky layer. It repeats the `group-header`,
 *   `group-label`, and `group-icon` visuals but is `aria-hidden`, inert, and pointer-transparent;
 *   the real row remains the sole `group-toggle`. Style this part for the pinned band itself, e.g.
 *   a shadow or a border under the band.
 * @csspart group-toggle - The controlled group expand/collapse button, named by its visible group
 *   label while `aria-expanded` reports the state.
 * @csspart group-label - The group label inside `group-toggle`.
 * @csspart group-adornment - Optional rich `renderGroupAdornment` output beside the toggle.
 * @csspart group-icon - The decorative expand/collapse glyph.
 * @csspart group-icon-collapsed - The glyph for a collapsed group.
 * @csspart row - Exported from the internal `lr-virtual-list`'s `row` part (data mode).
 * @csspart row-wrapper - The wrapper around `wrapRow` output (data mode, only when `wrapRow` is
 *   set). Row-only: group headers are never passed through `wrapRow`, so they never carry it.
 * @csspart row-start - The wrapper around `renderStart` output.
 * @csspart row-excerpt - The wrapper around `renderExcerpt` output, slotted into the row item's own
 *   `excerpt` slot.
 * @csspart row-content - The wrapper around `renderRowContent` output.
 * @csspart row-meta - A wrapper around built-in or `renderMeta` metadata.
 * @csspart row-actions - The wrapper around built-in and `renderActions` output.
 * @csspart row-item-base - Data mode: the row `<lr-conversation-item>`'s own `base` part — the box
 *   whose padding sets row height. `row-item-*` parts are the item's *internals*; the `row-*` parts
 *   above wrap this component's own callback output and are a different surface. Styling row
 *   density here replaces the older `::part(row) { --lr-theme-*: … }` workaround, which retheme'd
 *   the whole row subtree (`renderActions` popups included).
 * @csspart row-item-base-menu-open - Data mode: state alias on `row-item-base` while a menu that
 *   `renderActions` opened from that row is open (the row item's own `base-menu-open`). Key a
 *   hover- or focus-revealed row-menu trigger on it as well as on `:hover`/`:focus-within`, e.g.
 *   `::part(row-item-base-menu-open) { --app-row-actions-opacity: 1; }` read by
 *   `::part(row-actions)`: the open menu sits in the browser top layer, where Chromium and WebKit
 *   stop matching `:hover` and `:focus-within` on the row while the pointer or focus is inside it.
 *   The row also keeps its built-in hover tint while the menu is open.
 * @csspart row-item-active-indicator - Data mode: the row item's decorative active indicator,
 *   exported from `lr-conversation-item`.
 * @csspart row-item-select-button - Data mode: the row item's selectable button-like region.
 * @csspart row-item-start - Data mode: the row item's `start` wrapper.
 * @csspart row-item-content - Data mode: the row item's label/excerpt content column.
 * @csspart row-item-label - Data mode: the row item's visible label.
 * @csspart row-item-label-input - Data mode: the row item's in-place rename `<input>`.
 * @csspart row-item-rename-button - Data mode: the row item's pencil/rename affordance.
 * @csspart row-item-excerpt - Data mode: the row item's excerpt line.
 * @csspart row-item-meta - Data mode: the row item's `meta` wrapper.
 * @csspart row-item-status - Data mode: the row item's status glyph and elapsed time.
 * @csspart row-item-timestamp - Data mode: the row item's `<time>` element.
 * @csspart row-item-actions - Data mode: the row item's `actions` wrapper.
 * @cssprop [--lr-thread-list-search-hover-border-color=var(--lr-color-brand)] - Border color of the
 *   hovered `[part="search-input"]`.
 * @cssprop [--lr-thread-list-search-padding=var(--lr-space-s)] - Gutter around the built-in search
 *   field. Deliberately not tiered by `size`, which sizes the field itself.
 * @cssprop [--lr-thread-list-search-border-block-end=var(--lr-border-width-thin) solid var(--lr-color-border-subtle)] -
 *   Divider below the built-in search field, as a full border shorthand; `none` removes it.
 * @cssprop [--lr-thread-list-search-gap=var(--lr-space-xs)] - Gap between the search field and its
 *   clear button.
 * @cssprop [--lr-thread-list-search-min-height] - Minimum row height of the search field. Unset
 *   while `size` is, so the field is exactly as tall as its own text plus padding; a `size` tier
 *   resolves it to that tier's shared form-control height.
 * @cssprop [--lr-thread-list-search-font-size] - Text size of the search field. Unset while `size`
 *   is, so the field inherits the ambient text size; a `size` tier resolves it to that tier's
 *   shared form-control font size.
 * @cssprop [--lr-thread-list-search-padding-inline=var(--lr-space-s)] - Inline gutter of the search
 *   field. A `size` tier replaces the default with that tier's shared form-control inline gutter.
 * @cssprop [--lr-thread-list-search-padding-block=var(--lr-space-xs)] - Block gutter of the search
 *   field. A `size` tier replaces the default with that tier's shared form-control block gutter.
 * @cssprop [--lr-thread-list-search-radius=var(--lr-radius)] - Corner radius of the search field. A
 *   `size` tier replaces the default with that tier's shared form-control radius.
 * @cssprop [--lr-thread-list-search-bg=var(--lr-color-surface)] - Fill of the search field.
 * @cssprop [--lr-thread-list-search-border-color=var(--lr-color-border)] - Border color of the search field.
 * @cssprop [--lr-thread-list-search-color=var(--lr-color-text)] - Text color of the search field.
 * @cssprop [--lr-thread-list-search-clear-size=var(--lr-icon-button-size)] - Box size of the search
 *   field's clear button. Deliberately not tiered by `size`: it is a tap target floored at
 *   `--lr-icon-button-size`, not a text box, so only a larger value changes it.
 * @cssprop [--lr-thread-list-group-header-bg=var(--lr-color-surface)] - Group header background; sticky headers stay opaque so scrolled rows never show through.
 * @cssprop [--lr-thread-list-group-header-padding=var(--lr-space-xs) var(--lr-space-s)] - Group header padding.
 * @cssprop [--lr-thread-list-group-toggle-font-size=var(--lr-size-1em)] - Group label font size, set on
 *   the header so the toggle and its `sticky-groups` copy match. Row density follows `size`.
 * @cssprop [--lr-thread-list-group-toggle-font-weight=var(--lr-font-weight-semibold)] - Group-toggle font weight.
 * @cssprop [--lr-thread-list-group-toggle-color=var(--lr-color-text-quiet)] - Group label colour at rest
 *   (set on the header, inherited by the toggle).
 * @cssprop [--lr-thread-list-group-letter-spacing=inherit] - Group label letter spacing (applies to
 *   both normal and sticky group headers).
 * @cssprop [--lr-thread-list-group-text-transform=inherit] - Group label text transform (applies to
 *   both normal and sticky group headers).
 * @cssprop [--lr-thread-list-excerpt-lines=1] - Maximum number of visible lines for a data-mode row
 *   excerpt before ellipsis truncation.
 * @cssprop [--lr-thread-list-group-toggle-min-block-size=var(--lr-icon-button-size)] - Group-toggle
 *   minimum block size.
 * @cssprop [--lr-thread-list-group-toggle-hover-bg=var(--lr-color-surface-raised)] - Group-toggle hover background.
 * @cssprop [--lr-thread-list-group-toggle-hover-color=var(--lr-color-text)] - Group-toggle hover foreground.
 * @cssprop [--lr-thread-list-group-toggle-active-bg=color-mix(in oklab, var(--lr-thread-list-group-toggle-hover-bg, var(--lr-color-surface-raised)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Group-toggle pressed background.
 * @cssprop [--lr-thread-list-group-toggle-active-color=var(--lr-thread-list-group-toggle-hover-color, var(--lr-color-text))] - Group-toggle pressed foreground.
 * @cssprop [--lr-thread-list-row-action-hover-bg=var(--lr-icon-button-hover-bg, var(--lr-color-surface-raised))] - Row-action hover background.
 * @cssprop [--lr-thread-list-row-action-hover-color=var(--lr-icon-button-hover-color, var(--lr-color-text))] - Row-action hover foreground.
 * @cssprop [--lr-thread-list-row-action-active-bg=var(--lr-icon-button-active-bg, color-mix(in oklab, var(--lr-thread-list-row-action-hover-bg, var(--lr-icon-button-hover-bg, var(--lr-color-surface-raised))), var(--lr-color-mix-partner) var(--lr-color-mix-active)))] - Row-action pressed background.
 * @cssprop [--lr-thread-list-row-action-active-color=var(--lr-icon-button-active-color, var(--lr-thread-list-row-action-hover-color, var(--lr-icon-button-hover-color, var(--lr-color-text))))] - Row-action pressed foreground.
 *   Row actions and the search clear button otherwise read the shared `--lr-icon-button-*` tokens.
 * @cssprop [--lr-thread-list-excerpt-highlight-bg=var(--lr-color-warning-quiet)] -
 *   Background of `<mark>` descendants returned by `renderExcerpt`.
 * @cssprop [--lr-thread-list-excerpt-highlight-color=currentColor] - Foreground of `<mark>`
 *   descendants returned by `renderExcerpt`.
 * @cssprop [--lr-thread-list-excerpt-highlight-radius=var(--lr-radius-xs)] - Corner radius of
 *   `<mark>` descendants returned by `renderExcerpt`.
 * @cssprop [--lr-thread-list-excerpt-highlight-padding=0] - Padding of `<mark>` descendants
 *   returned by `renderExcerpt`.
 * @cssprop --lr-icon-button-bg - Resting background of the search clear button.
 * @cssprop --lr-icon-button-active-bg - Pressed background of the search clear button.
 * @cssprop --lr-icon-button-hover-bg - Hover background of the search clear button.
 * @cssprop --lr-icon-button-border - Resting border of the row actions and the search clear button.
 * @cssprop --lr-icon-button-active-border - Pressed border of the row actions and the search clear button.
 * @cssprop --lr-icon-button-hover-border - Hover border of the row actions and the search clear button.
 * @cssprop --lr-icon-button-color - Resting foreground of the search clear button.
 * @cssprop --lr-icon-button-active-color - Pressed foreground of the search clear button.
 * @cssprop --lr-icon-button-hover-color - Hover foreground of the search clear button.
 * @cssprop --lr-icon-button-radius - Corner radius of the search clear button.
 * @status stable
 * @since 4.0.0
 */
export class LyraThreadList extends LyraElement<LyraThreadListEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    archiveConversation: LYRA_DEFAULT_archiveConversation,
    clear: LYRA_DEFAULT_clear,
    conversationActionWithTitle: LYRA_DEFAULT_conversationActionWithTitle,
    deleteConversation: LYRA_DEFAULT_deleteConversation,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    noMatches: LYRA_DEFAULT_noMatches,
    pinConversation: LYRA_DEFAULT_pinConversation,
    retry: LYRA_DEFAULT_retry,
    searchThreads: LYRA_DEFAULT_searchThreads,
    tableLoadFailed: LYRA_DEFAULT_tableLoadFailed,
    threadGroupArchived: LYRA_DEFAULT_threadGroupArchived,
    threadGroupPinned: LYRA_DEFAULT_threadGroupPinned,
    threadGroupPrevious30Days: LYRA_DEFAULT_threadGroupPrevious30Days,
    threadGroupPrevious7Days: LYRA_DEFAULT_threadGroupPrevious7Days,
    threadGroupToday: LYRA_DEFAULT_threadGroupToday,
    threadGroupYesterday: LYRA_DEFAULT_threadGroupYesterday,
    threadListEmpty: LYRA_DEFAULT_threadListEmpty,
    threadListInputLimit: LYRA_DEFAULT_threadListInputLimit,
    threadListLabel: LYRA_DEFAULT_threadListLabel,
    threadListMatchAnnounce: LYRA_DEFAULT_threadListMatchAnnounce,
    unarchiveConversation: LYRA_DEFAULT_unarchiveConversation,
    unpinConversation: LYRA_DEFAULT_unpinConversation,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze([
    'threads',
    'groupOrder',
    'collapsedGroupIds',
    'rowActions',
  ]);
  protected static override readonly identityCollectionProperties = Object.freeze(['threads']);

  static override styles = [LyraElement.styles, missingNoticeStyles, contextualSizes, srOnly, styles];

  private readonly inputLimitAnnouncements = new AnnouncementSinkController(this);
  private readonly hostDescription = new HostDescriptionController(this, () =>
    this.renderRoot.querySelector<HTMLElement>(
      this.dataMode ? '[part="base"][role="region"]' : '[part="list"][role="list"]',
    ),
  );
  private readonly modelCache = new ThreadListModelCache();
  private readonly sourcePageWrites = new VetoWriteGuard();
  private readonly collapsedGroupWrites = new VetoWriteGuard();
  private readonly interaction = new ThreadListInteractionController({
    element: this,
    getVirtualList: () => this.virtualListEl,
    isDataMode: () => this.dataMode,
    isSourceMode: () => this.sourceMode,
    getNormalizedThreads: () => this.normalizedThreads,
    getModelItems: () => this.model().items,
    hasRenderExcerpt: () => Boolean(this.renderExcerpt),
    areRowsDraggable: () => this.rowsDraggable,
    canUseThread: (thread) => this.canUseThread(thread),
    setHasDefaultSlotContent: (value) => {
      this.hasDefaultSlotContent = value;
    },
    emitDragStart: (detail, init: { cancelable: true }) =>
      this.emit('lr-thread-drag-start', detail, init),
    emitDragEnd: (detail) => {
      this.emit('lr-thread-drag-end', detail);
    },
  });

  private _dataSource?: ThreadListSource;
  private _sourcePageNumber = 1;
  private _size: LyraSize = 'm';
  private lifecycleGeneration = 0;
  private sourceEpoch = 0;
  private sourceSyncing = false;
  /** Set by a component-owned `sourcePageNumber` write; the first connected `updated()` reports it once.
   * It survives a move or adoption, and is dropped when the host assigns the page itself or source
   * mode ends. */
  private sourcePageChangePending = false;
  private sourceInputs?: readonly unknown[];
  private readonly sourceQueryInputs = new SourceQueryInputs();
  private sourceRequestVersion = 0;
  private sourceFilterIntent?: { text: string; version: number };
  private sourceActiveInputs?: readonly unknown[];
  private sourceActiveReveal?: { id: string; version: number };
  private readonly sourcePages = new ThreadListPageController<ThreadListSourceQuery>(this, () => {
    this.requestUpdate('sourceStateVersion', null);
  });
  private stickyGroupItems?: ReadonlyMap<string, ThreadListGroupItem>;
  private contentRefreshPending = false;
  private sourceStatusInitialized = false;
  private previousSourceStatus = '';

  constructor() {
    super();
    this.requestUpdate('size', undefined);
    observeOwnedCollectionWrites(this, 'collapsedGroupIds', () =>
      markVetoGuardWrite(this.collapsedGroupWrites),
    );
  }

  /** Full-source page provider, taking precedence over threads and the default slot. Present
   * invalid providers fail visibly. Reassign even the same source or call requestUpdate() to
   * refresh; undefined restores legacy data/slotted mode. */
  @property({ attribute: false })
  get dataSource(): ThreadListSource | undefined {
    return this._dataSource;
  }
  set dataSource(value: ThreadListSource | undefined) {
    const previous = this._dataSource;
    this._dataSource = value;
    this.sourceEpoch++;
    this.requestUpdate('dataSource', previous);
  }

  /** Source record page, from 1. Collapsing groups preserves this page and its record positions.
   * @default 1 */
  @property({ converter: blankNumberConverter(1), attribute: 'source-page-number' })
  get sourcePageNumber(): number {
    return this._sourcePageNumber;
  }
  set sourcePageNumber(value: number) {
    const previous = this._sourcePageNumber;
    this._sourcePageNumber = value;
    markVetoGuardWrite(this.sourcePageWrites);
    this.requestUpdate('sourcePageNumber', previous);
  }

  /** Source records per page, normalized to 1..500. Size changes return to page 1. */
  @property({ converter: blankNumberConverter(100), attribute: 'source-page-size' })
  sourcePageSize = 100;

  /** Exact current-query record count before group collapse, or null before success/without a source. */
  get sourceTotal(): number | null {
    return this.sourceMode ? (this.sourcePages.state.result?.total ?? null) : null;
  }

  /** At least one valid thread ⇒ data mode (the default slot is ignored). No valid threads and no
   *  slotted content ⇒ data mode with zero rows (the built-in empty state). No valid threads with
   *  slotted content ⇒ slotted mode. Thread ids must be nonempty and unique; invalid/later
   *  duplicate rows are omitted, first wins. Group headings do not consume the thread admission
   *  budget: all admitted threads remain addressable in the virtual list. The first 10,000 input records are retained,
   *  matching newest-first sidebar ordering. Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) threads: readonly LyraChatThread[] = [];

  /**
   * Data mode: marks the matching raw thread id `active`/`aria-current` and scrolls it into view.
   * Internal group and thread keys are separately namespaced, so ids such as `group:today` remain
   * ordinary thread ids rather than colliding with a group header.
   */
  @property({ attribute: 'active-conversation-id', converter: declaredDefaultConverter('') }) activeConversationId = '';

  /** Shows the built-in search field. */
  @property({ type: Boolean, reflect: true }) searchable = false;

  /** Shared size tier for the built-in search field and data-mode rows. Defaults to `m`.
   * Explicit `small`/`medium`/`large` spellings remain accepted; invalid or omitted writes
   * restore `m`. Slotted rows keep their own size.
   * @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize | undefined {
    return this._size;
  }
  set size(next: LyraSize | undefined) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    if (this.hasUpdated && !this.hasAttribute('size')) {
      this.setAttribute('size', normalized);
    }
    const previous = this._size;
    if (previous === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', previous);
  }

  /** Overrides the default case-insensitive `title` + `excerpt` substring match. */
  @property({ attribute: false }) filter?: (thread: LyraChatThread, query: string) => boolean;

  /** Data mode: bucket rows under localized date headers (a future timestamp counts as today, a
   *  missing or invalid one files under "Previous 30 days"), use `groupBy` with `'custom'`, or use
   *  `'none'` for a flat list in host order. */
  @property({ converter: declaredDefaultConverter('date') }) grouping: ThreadListGrouping = 'date';

  /** `grouping="custom"`: derives an arbitrary controlled nonblank group id for every visible
   * thread. Rows whose callback fails or returns an invalid id are omitted from the grouped view. */
  @property({ attribute: false }) groupBy?: (thread: LyraChatThread) => string;

  /** Returns the semantic string label for any date or custom group. Re-invoked when the threads,
   *  grouping inputs, locale or this callback change, or on `requestUpdate()`. */
  @property({ attribute: false }) getGroupLabel?: (context: ThreadGroupContext) => string;

  /** Renders optional rich content beside (never inside) a group toggle. Re-invoked like
   *  `getGroupLabel`. */
  @property({ attribute: false }) renderGroupAdornment?: (
    context: ThreadGroupContext
  ) => TemplateResult;

  /** `grouping="custom"`: explicit group-id order, or a comparator. Unlisted ids follow in their
   *  first-seen order when an array is supplied. */
  @property({ attribute: false }) groupOrder?:
    | readonly string[]
    | ((a: string, b: string) => number);

  /** Data mode: ids of date/custom groups whose rows are omitted from virtualization.
   *  Self-managed by default -- activating the built-in group toggle updates this array directly.
   *  Prevent the default of the cancelable `lr-group-toggle-request` event to veto that write and
   *  keep this property fully controlled instead. */
  @property({ attribute: false }) collapsedGroupIds: readonly string[] = [];

  /** Data mode only: built-in icon buttons rendered into each row's `actions` slot, in display order. */
  @property({ attribute: false }) rowActions: readonly ThreadRowAction[] = [];

  /** Opts managed array and provider rows into native drag-and-drop. Slotted rows stay caller-owned. */
  @property({ type: Boolean, attribute: 'rows-draggable' }) rowsDraggable = false;

  /** Data mode only: appended after any built-in `rowActions` buttons in the same row's `actions`
   *  slot -- the escape hatch for a fully custom per-row action surface. */
  @property({ attribute: false }) renderActions?: (thread: LyraChatThread) => TemplateResult;

  /** Data mode only: renders non-interactive content in the row's start slot, before its label
   *  and excerpt. An empty template omits the start wrapper. */
  @property({ attribute: false }) renderStart?: (thread: LyraChatThread) => TemplateResult;

  /** Data mode only: renders the row's meta content. Built-in pin metadata remains available when
   *  present. Empty text, empty templates, or a nullish value or `nothing` omit the custom wrapper. */
  @property({ attribute: false }) renderMeta?: (
    thread: LyraChatThread
  ) => TemplateResult | string | typeof nothing | null | undefined;

  /** Data mode only: renders the row's excerpt content into the row item's own `excerpt` slot,
   *  which wins over its plain-string `excerpt` property whenever it has assigned content. */
  @property({ attribute: false }) renderExcerpt?: (thread: LyraChatThread) => TemplateResult;

  /** Data mode only: replaces the conversation item's label/excerpt/meta content area with a
   *  host-rendered row body. */
  @property({ attribute: false }) renderRowContent?: (thread: LyraChatThread) => TemplateResult;

  /** Overrides the default locale-aware formatting used for month group dates.
   * A formatter that throws, or returns `null`/`undefined`, falls back to the default. */
  @property({ attribute: false }) formatDate?: (date: Date) => string;

  /** Data mode: include `archived` threads (in their own trailing group under `grouping="date"`). */
  @property({ type: Boolean, attribute: 'with-archived', reflect: true })
  withArchived = false;

  /** Forwarded to each data-mode row: turns off its inline rename. */
  @property({ type: Boolean, attribute: 'without-rename', reflect: true }) withoutRename = false;

  /** Data mode: omits the `pin-icon` indicator from pinned rows. Each pinned row keeps a visually
   *  hidden "Pinned" label in its `meta` slot, so assistive technology still hears the state. */
  @property({ type: Boolean, attribute: 'without-pin-icon', reflect: true }) withoutPinIcon = false;

  /** Data mode: omits the decorative `group-icon` chevron from group headers (and their
   *  `sticky-groups` copy). The group toggle keeps `aria-expanded`, so its state is unchanged. */
  @property({ type: Boolean, attribute: 'without-group-icon', reflect: true })
  withoutGroupIcon = false;

  /** Data mode only: pins the current date/custom group's header to the top of the scroll viewport
   *  while its rows are in view, pushing it off as the next group's header arrives. */
  @property({ type: Boolean, attribute: 'sticky-groups', reflect: true })
  stickyGroups = false;

  /** Accessible name for the list region. Optional. Omitting it localizes the default
   *  `threadListLabel` message; an explicit empty string renders no visible/accessible label. */
  @property({ converter: optionalStringConverter }) label?: string;

  /** Reports a failed thread-list load. While set, the built-in failed-load state replaces the
   *  virtual list/empty state; `error` beats the built-in empty state. */
  @property({ type: Boolean, reflect: true }) error = false;

  /** Failed-load heading override. Omitted localizes `<lr-table>`'s own `tableLoadFailed`
   *  default. */
  @property({ attribute: 'error-heading', converter: optionalStringConverter }) errorHeading?: string;

  /** Failed-load supporting copy. */
  @property({ attribute: 'error-description', converter: declaredDefaultConverter('') }) errorDescription = '';

  /** Data mode only: wraps each row's built-in `<lr-conversation-item>` with host-supplied
   *  content placed inside a library-owned `part="row-wrapper"` block `<div>`. */
  @property({ attribute: false }) wrapRow?: (
    thread: LyraChatThread,
    row: TemplateResult
  ) => TemplateResult;

  @state() private searchText = '';
  @state() private hasEmptySlot = false;
  @state() private hasDefaultSlotContent = false;
  /** False on a server and while its markup hydrates. Date groups depend on the reader's day and
   *  time zone, so threads stay ungrouped until a browser can place them. */
  @state() private clockReady = false;

  @query(tag('virtual-list')) private virtualListEl?: LyraVirtualList;
  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  @query('[part="search-input"]') private searchInputEl?: HTMLInputElement;

  private get inputLimitMessage(): string {
    if (this.sourceMode) return '';
    return publicCollectionTruncation(this, 'threads')
      ? this.localize('threadListInputLimit')
      : '';
  }

  private syncInputLimitAnnouncement(): void {
    const loss = this.sourceMode ? undefined : publicCollectionTruncation(this, 'threads');
    syncInputLimit(this.inputLimitAnnouncements, loss, this.inputLimitMessage);
  }

  private get sourceMode(): boolean {
    return this.dataSource !== undefined;
  }

  private get sourceFailed(): boolean {
    return this.sourceMode && !this.sourcePages.state.pending && !this.sourcePages.state.result;
  }

  private get sourceBlocked(): boolean {
    return (
      this.sourceMode &&
      (!this.isConnected || this.error || this.sourcePages.state.pending || this.sourceFailed)
    );
  }

  private get dataMode(): boolean {
    return this.sourceMode || this.normalizedThreads.length > 0 || !this.hasDefaultSlotContent;
  }

  private get canRecycleRowContent(): boolean {
    return (
      !this.wrapRow &&
      !this.renderStart &&
      !this.renderExcerpt &&
      !this.renderRowContent &&
      !this.renderMeta &&
      !this.renderActions &&
      !this.renderGroupAdornment
    );
  }

  private readonly onVirtualListRef = (element: Element | undefined): void => {
    if (element) setVirtualListRecycledContent(element, this.canRecycleRowContent);
  };

  private get normalizedThreads(): readonly LyraChatThread[] {
    return canonicalThreads(this.threads);
  }

  private get safeCollapsedGroupIds(): readonly string[] {
    return Array.isArray(this.collapsedGroupIds) ? this.collapsedGroupIds : NO_STRINGS;
  }

  private readonly normalizeRowActions = createInputMemo((source: readonly ThreadRowAction[]) =>
    [...new Set(source)].filter(action => action === 'pin' || action === 'archive' || action === 'delete'),
  );

  private get safeRowActions(): readonly ThreadRowAction[] {
    return Array.isArray(this.rowActions) ? this.normalizeRowActions(this.rowActions) : NO_ROW_ACTIONS;
  }

  /** @internal */
  protected get focusTaskGeneration(): number {
    return this.interaction.focusTaskGeneration;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // A component-owned page write that landed while detached is reported once reconnected.
    if (this.hasUpdated && this.sourcePageChangePending) {
      this.requestUpdate('sourceStateVersion', null);
    }
    if (this.hasUpdated) {
      if (this.sourceMode) {
        this.sourceActiveInputs = undefined;
        this.requestUpdate('sourceStateVersion', null);
      }
      this.syncInputLimitAnnouncement();
    }
  }

  override adoptedCallback(): void {
    this.lifecycleGeneration++;
    this.interaction.adopted();
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.inputLimitAnnouncements.adopted();
    this.sourcePages.adopted();
    this.sourceRequestVersion++;
    this.sourceActiveInputs = undefined;
    this.sourceFilterIntent = undefined;
  }

  override disconnectedCallback(): void {
    this.lifecycleGeneration++;
    this.sourceRequestVersion++;
    this.sourceActiveInputs = undefined;
    this.sourceActiveReveal = undefined;
    this.sourceFilterIntent = undefined;
    this.sourceStatusInitialized = false;
    this.previousSourceStatus = '';
    super.disconnectedCallback();
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    if (args[0] === undefined) {
      this.contentRefreshPending = true;
      this.sourceEpoch = (this.sourceEpoch ?? 0) + 1;
    }
    // Component writes run under `sourceSyncing` or set the flag again right after the write.
    if (args[0] === 'sourcePageNumber' && !this.sourceSyncing) this.sourcePageChangePending = false;
    if (
      args[0] === undefined ||
      [
        'dataSource',
        'sourcePageNumber',
        'sourcePageSize',
        'searchText',
        'withArchived',
        'grouping',
        'filter',
        'groupBy',
        'getGroupLabel',
        'groupOrder',
        'collapsedGroupIds',
      ].includes(String(args[0]))
    ) {
      this.syncSource();
    }
    super.requestUpdate(...args);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.syncSource();
    if (this.sourceMode) {
      this.acceptSourcePage();
      this.syncSourceActive();
    }
    // Keep explicit refresh authority when another property joins the same update.
    if (this.contentRefreshPending) this.modelCache.invalidate();
    this.contentRefreshPending = false;
    if (
      changed.has('threads') ||
      changed.has('searchText') ||
      changed.has('filter') ||
      changed.has('grouping') ||
      changed.has('groupBy') ||
      changed.has('groupOrder') ||
      changed.has('collapsedGroupIds') ||
      changed.has('withArchived')
    ) {
      this.interaction.invalidateFocusTask();
    }
    if (!this.hasUpdated) {
      this.seedFirstRenderState(() => {
        this.clockReady = true;
      });
      this.seedFirstRenderState(() => {
        this.hasEmptySlot = hasSlotContent(this, 'empty');
        this.interaction.syncSlottedContent();
      });
    } else if (changed.has('threads') || changed.has('dataSource')) {
      this.interaction.syncSlottedContent();
    }
    if (this.virtualListEl) {
      setVirtualListRecycledContent(this.virtualListEl, this.canRecycleRowContent);
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.sourcePageChangePending && this.isConnected && this.sourceMode) {
      this.sourcePageChangePending = false;
      this.emit('lr-source-page-change', rejectZeroBasedPage({ pageNumber: this.sourcePageNumber }));
    }
    ensureLazyChildren(this, THREAD_LIST_CHILDREN, true);
    this.syncInputLimitAnnouncement();
    const pending = this.sourceMode && this.sourcePages.state.pending && !this.error;
    const status = pending
      ? this.localize('loading')
      : this.sourceMode && !this.error && this.sourceFailed
        ? this.localize('tableLoadFailed')
        : '';
    if (this.sourceStatusInitialized && status && status !== this.previousSourceStatus) {
      this.inputLimitAnnouncements.announcePolite(status);
    }
    this.sourceStatusInitialized = true;
    this.previousSourceStatus = status;
    void this.interaction.observeRenderedExcerpts();
  }

  /** The rendered `<lr-conversation-item>` for one thread's `conversationId`, or `null` when it is
   *  not currently rendered. */
  itemElement(conversationId: string): LyraConversationItem | null {
    return this.interaction.itemElement(conversationId);
  }

  private syncSource(): void {
    if (!this.sourcePages || this.sourceSyncing) return;
    this.sourceSyncing = true;
    try {
      if (!this.sourceMode) {
        if (this.sourceInputs) {
          this.sourceRequestVersion++;
          this.interaction.invalidateFocusTask();
          this.sourcePages.bind(undefined);
        }
        this.sourcePageChangePending = false;
        this.sourceInputs = undefined;
        this.sourceQueryInputs.clear();
        this.sourcePages.clearPage();
        this.sourceActiveInputs = undefined;
        this.sourceActiveReveal = undefined;
        this.sourceFilterIntent = undefined;
        return;
      }
      const source = this.dataSource!;
      const size = normalizeSourcePageSize(this.sourcePageSize);
      let page = normalizeSourcePageNumber(this.sourcePageNumber, size);
      const queryInputs = [
        this.searchText,
        this.withArchived,
        this.grouping,
        this.filter,
        this.groupBy,
        this.getGroupLabel,
        this.groupOrder,
        size,
      ];
      if (this.sourceQueryInputs.changed(queryInputs) && this.hasUpdated) {
        if (this.sourcePageNumber !== 1) this.sourcePageChangePending = true;
        page = 1;
        this.sourcePageNumber = 1;
      }
      const revision = source.revision;
      const inputs = [
        source,
        revision,
        this.sourceEpoch,
        this.effectiveLocale,
        ...queryInputs,
        this.safeCollapsedGroupIds,
        page,
      ];
      if (this.sourceInputs && inputs.every((value, index) => value === this.sourceInputs![index])) {
        return;
      }
      this.sourceInputs = inputs;
      this.sourceRequestVersion++;
      this.interaction.invalidateFocusTask();
      this.sourcePages.clearPage();
      this.sourceActiveReveal = undefined;
      this.sourceFilterIntent = undefined;
      this.sourcePages.bind({
        source,
        revision,
        epoch: this.sourceEpoch,
        locale: this.effectiveLocale,
      });
      const query: ThreadListSourceQuery = Object.freeze({
        search: this.searchText,
        withArchived: this.withArchived,
        grouping: this.grouping,
        collapsedGroupIds: this.safeCollapsedGroupIds,
        filter: this.filter,
        groupBy: this.groupBy,
        getGroupLabel: this.getGroupLabel,
        groupOrder: this.groupOrder,
      });
      void this.sourcePages.request(query, page, size);
    } catch {
      this.sourcePages.bind(undefined);
      this.sourcePages.clearPage();
    } finally {
      this.sourceSyncing = false;
    }
  }

  private acceptSourcePage(): void {
    const result = this.sourcePages.state.result;
    if (!result || !this.sourcePages.acceptPage(result)) return;
    if (this.sourcePageNumber !== this.sourcePages.state.pageNumber) {
      this.sourceSyncing = true;
      this.sourcePageNumber = this.sourcePages.state.pageNumber;
      this.sourceSyncing = false;
      this.sourcePageChangePending = true;
      this.sourceInputs = this.sourceInputs
        ? [...this.sourceInputs.slice(0, -1), this.sourcePages.state.pageNumber]
        : undefined;
    }
    const intent = this.sourceFilterIntent;
    this.sourceFilterIntent = undefined;
    if (intent?.version === this.sourceRequestVersion) {
      const source = this.dataSource;
      const epoch = this.sourceEpoch;
      const state = this.sourcePages.state;
      const owner = this.ownerDocument;
      this.emit('lr-filter-change', { query: intent.text, text: intent.text, matchCount: result.total });
      if (
        !this.isConnected ||
        this.ownerDocument !== owner ||
        this.dataSource !== source ||
        this.sourceEpoch !== epoch ||
        this.sourceRequestVersion !== intent.version ||
        this.sourcePages.state !== state ||
        this.sourceBlocked
      ) {
        return;
      }
      this.announceMatchCount(result.total);
    }
    const reveal = this.sourceActiveReveal;
    this.sourceActiveReveal = undefined;
    if (reveal?.version === this.sourceRequestVersion) {
      this.revealSourceActive(reveal.id, reveal.version);
    }
  }

  private syncSourceActive(): void {
    if (!this.activeConversationId) {
      this.sourceActiveInputs = undefined;
      return;
    }
    if (!this.sourceMode || this.sourceBlocked) return;
    const source = this.dataSource!;
    const id = this.activeConversationId;
    const inputs = [
      source,
      source.revision,
      this.sourceEpoch,
      this.effectiveLocale,
      ...(this.sourceQueryInputs.current ?? []),
      id,
    ];
    if (
      this.sourceActiveInputs &&
      inputs.every((value, index) => value === this.sourceActiveInputs![index])
    ) {
      return;
    }
    this.sourceActiveInputs = inputs;
    const version = this.sourceRequestVersion;
    const owner = this.ownerDocument;
    void this.sourcePages.locate(id).then((index) => {
      if (
        index === null ||
        !this.isConnected ||
        this.ownerDocument !== owner ||
        !this.sourceMode ||
        this.dataSource !== source ||
        this.activeConversationId !== id ||
        this.sourceRequestVersion !== version
      ) {
        return;
      }
      const page = sourcePageNumberOfRecord(index, this.sourcePageSize);
      // Compare the page actually loaded: an unnormalized host value (-1, NaN) already resolves to it.
      if (page === this.sourcePages.state.pageNumber) {
        this.revealSourceActive(id, version);
        return;
      }
      this.sourcePageNumber = page;
      this.sourcePageChangePending = true;
      this.sourceActiveReveal = { id, version: this.sourceRequestVersion };
    });
  }

  private revealSourceActive(id: string, version: number): void {
    const owner = this.ownerDocument;
    void this.updateComplete.then(async () => {
      const list = this.virtualListEl;
      if (!list) return;
      await list.updateComplete;
      if (
        !this.isConnected ||
        this.ownerDocument !== owner ||
        !this.sourceMode ||
        this.sourceBlocked ||
        this.sourceRequestVersion !== version ||
        this.activeConversationId !== id ||
        list !== this.virtualListEl
      ) {
        return;
      }
      const index = this.model().items.findIndex(
        (item) => item.kind === 'thread' && item.thread.id === id,
      );
      if (index >= 0) list.scrollToIndex(index, { align: 'auto', behavior: 'auto' });
    });
  }

  private canUseThread(thread: LyraChatThread): boolean {
    if (!this.isConnected || this.error || this.sourceBlocked) return false;
    if (this.sourceMode !== this.sourcePages.sourceRowIdentities.has(thread)) return false;
    return this.model().items.some(item => item.kind === 'thread' && item.thread === thread);
  }

  private canUseGroup(item: ThreadListGroupItem): boolean {
    if (!this.isConnected || this.error) return false;
    if (this.sourceMode) return !this.sourceBlocked && this.model().items.includes(item);
    // Array mode rebuilds its items whenever an input changes, so the group is matched by id.
    return (
      !this.sourcePages.sourceGroupIdentities.has(item) &&
      this.model().items.some((entry) => entry.kind === 'group' && entry.id === item.id)
    );
  }

  private onSourcePage = (event: CustomEvent<{ page: number }>): void => {
    event.stopPropagation();
    if (!this.sourceMode || this.sourceBlocked) return;
    const owner = this.ownerDocument;
    const generation = this.lifecycleGeneration;
    const detail: ThreadListSourcePageChangeDetail = rejectZeroBasedPage({ pageNumber: event.detail.page });
    requestThenCommit({
      guard: this.sourcePageWrites,
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) =>
        this.emit('lr-source-page-change-request', requestDetail, init),
      commit: () => {
        if (
          !this.isConnected ||
          this.ownerDocument !== owner ||
          this.lifecycleGeneration !== generation ||
          !this.sourceMode ||
          this.sourceBlocked
        ) {
          return;
        }
        this.sourcePageNumber = detail.pageNumber;
        this.emit('lr-source-page-change', detail);
      },
    });
  };

  private currentSourceRetry(
    source: ThreadListSource | undefined,
    state: SourcePageState<LyraChatThread>,
  ): boolean {
    return (
      this.isConnected &&
      this.sourceMode &&
      this.dataSource === source &&
      this.sourcePages.state === state &&
      (this.error || this.sourceFailed)
    );
  }

  private retrySource(
    source: ThreadListSource | undefined,
    state: SourcePageState<LyraChatThread>,
  ): void {
    if (!this.currentSourceRetry(source, state)) return;
    this.error = false;
    this.sourceInputs = undefined;
    this.syncSource();
    this.requestUpdate('sourceStateVersion', null);
  }

  private toggleGroupCollapsed = (item: ThreadListGroupItem, collapsed: boolean): void => {
    if (!this.isConnected || !this.canUseGroup(item)) return;
    const owner = this.ownerDocument;
    const generation = this.lifecycleGeneration;
    const groupId = item.id;
    const detail: ThreadGroupToggleDetail = { groupId, expanded: !collapsed };
    requestThenCommit({
      guard: this.collapsedGroupWrites,
      requestDetail: detail,
      emitRequest: (requestDetail, init: { cancelable: true }) =>
        this.emit('lr-group-toggle-request', requestDetail, init),
      commit: () => {
        if (
          !this.isConnected ||
          this.ownerDocument !== owner ||
          this.lifecycleGeneration !== generation ||
          !this.canUseGroup(item)
        ) {
          return;
        }
        const next = new Set(this.safeCollapsedGroupIds);
        if (collapsed) next.add(groupId);
        else next.delete(groupId);
        this.collapsedGroupIds = [...next];
        this.emit('lr-group-toggle', detail);
      },
    });
  };

  private messageCatalogInputs(): readonly [string, string] {
    const locale = this.renderMessageLocale;
    return [locale, lyraLocaleCatalogVersion(locale)];
  }

  private setSearchText(text: string): void {
    this.interaction.invalidateFocusTask();
    this.searchText = text;
    if (this.sourceMode) {
      this.sourceFilterIntent = { text, version: this.sourceRequestVersion };
      return;
    }
    if (!this.dataMode) {
      this.emit('lr-query-change', { query: text, text });
      return;
    }
    const count = this.model().visible.length;
    this.emit('lr-filter-change', { query: text, text, matchCount: count });
    if (this.isConnected && this.dataMode && !this.sourceMode) {
      this.announceMatchCount(this.model().visible.length);
    }
  }

  private onSearchInput = (e: Event): void => {
    e.stopPropagation();
    this.setSearchText((e.target as HTMLInputElement).value);
  };

  private onClearSearch = (): void => {
    if (this.searchText === '') return;
    this.setSearchText('');
    this.searchInputEl?.focus();
  };

  private announceMatchCount(count: number): void {
    if (this.searchText.trim() === '') return;
    announceVia(
      this.liveRegion,
      this.inputLimitAnnouncements,
      this.localize('threadListMatchAnnounce', undefined, {
        count: getNumberFormat(this.effectiveLocale).format(count),
        pluralCount: count,
      }),
      'polite',
      {},
    );
  }

  private onSearchKeyDown = (e: KeyboardEvent): void => {
    this.interaction.handleSearchKeyDown(e);
  };

  private onSearchFocus = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onSearchBlur = (event: FocusEvent): void => {
    relayNativeEvent(this, event);
  };

  private onListKeyDown = (e: KeyboardEvent): void => {
    this.interaction.handleListKeyDown(e);
  };

  private onDefaultSlotChange = (e: Event): void => {
    this.interaction.handleDefaultSlotChange(e);
  };

  private stopEvent = (e: Event): void => {
    e.stopPropagation();
  };

  private stopRowFocus = (e: Event): void => {
    if (e.bubbles) e.stopPropagation();
  };

  private onEmptySlotChange = (): void => {
    this.hasEmptySlot = hasSlotContent(this, 'empty');
  };

  private onErrorRetry = (): void => {
    this.error = false;
  };

  private readonly formatRowAction = (action: string, title: string): string =>
    this.localize('conversationActionWithTitle', undefined, { action, title });

  private readonly onRowSelect = (event: Event, thread: LyraChatThread): void => {
    event.stopPropagation();
    if (event.target !== event.currentTarget || !this.canUseThread(thread)) return;
    this.emit('lr-select', { conversationId: thread.id });
  };

  private readonly onRowRename = (
    event: CustomEvent<{ conversationId: string; label: string } | null | undefined>,
    thread: LyraChatThread,
  ): void => {
    event.stopPropagation();
    const label = event.detail?.label;
    if (
      event.target !== event.currentTarget ||
      !this.canUseThread(thread) ||
      this.withoutRename ||
      typeof label !== 'string'
    ) {
      return;
    }
    this.emit('lr-thread-rename', { conversationId: thread.id, label });
  };

  private readonly onRowPin = (thread: LyraChatThread): void => {
    if (!this.canUseThread(thread) || !this.safeRowActions.includes('pin')) return;
    this.emit('lr-thread-pin', { conversationId: thread.id, pinned: !thread.pinned });
  };

  private readonly onRowArchive = (thread: LyraChatThread): void => {
    if (!this.canUseThread(thread) || !this.safeRowActions.includes('archive')) return;
    this.emit('lr-thread-archive', { conversationId: thread.id, archived: !thread.archived });
  };

  private readonly onRowDelete = (thread: LyraChatThread): void => {
    if (!this.canUseThread(thread) || !this.safeRowActions.includes('delete')) return;
    this.emit('lr-thread-delete', { conversationId: thread.id });
  };

  private readonly onRowDragStart = (event: DragEvent, thread: LyraChatThread): void => {
    this.interaction.startRowDrag(event, thread);
  };

  private readonly onRowDragEnd = (event: DragEvent): void => {
    this.interaction.finishRowDrag(event);
  };

  private renderItem = (item: unknown): unknown => {
    const listItem = item as ThreadListItem;
    if (listItem.kind === 'group') {
      return renderThreadListGroupHeader(listItem, {
        withoutGroupIcon: this.withoutGroupIcon,
        onToggle: this.toggleGroupCollapsed,
      });
    }
    return renderThreadListRow(listItem.thread, {
      activeConversationId: this.activeConversationId,
      size: this._size,
      strings: this.strings,
      withoutRename: this.withoutRename,
      withoutPinIcon: this.withoutPinIcon,
      rowsDraggable: this.rowsDraggable,
      rowActions: this.safeRowActions,
      renderStart: this.renderStart,
      renderExcerpt: this.renderExcerpt,
      renderRowContent: this.renderRowContent,
      renderMeta: this.renderMeta,
      renderActions: this.renderActions,
      wrapRow: this.wrapRow,
      labels: {
        pinned: () => this.localize('threadGroupPinned'),
        pinAction: () => this.localize('pinConversation'),
        unpinAction: () => this.localize('unpinConversation'),
        archiveAction: () => this.localize('archiveConversation'),
        unarchiveAction: () => this.localize('unarchiveConversation'),
        deleteAction: () => this.localize('deleteConversation'),
        formatAction: this.formatRowAction,
      },
      onStartDrag: this.onRowDragStart,
      onFinishDrag: this.onRowDragEnd,
      onSelect: this.onRowSelect,
      onRename: this.onRowRename,
      onPin: this.onRowPin,
      onArchive: this.onRowArchive,
      onDelete: this.onRowDelete,
    });
  };

  private readonly groupLabelForBucket = (key: ThreadNamedBucketKey): string => {
    switch (key) {
      case 'pinned':
        return this.localize('threadGroupPinned');
      case 'today':
        return this.localize('threadGroupToday');
      case 'yesterday':
        return this.localize('threadGroupYesterday');
      case 'previous7':
        return this.localize('threadGroupPrevious7Days');
      case 'previous30':
        return this.localize('threadGroupPrevious30Days');
      case 'archived':
        return this.localize('threadGroupArchived');
    }
  };

  private renderStickyGroup = (group: LyraVirtualListGroup): unknown => {
    const item = this.stickyGroupItems?.get(String(group.key));
    return item
      ? renderThreadListGroupHeader(item, {
          withoutGroupIcon: this.withoutGroupIcon,
          sticky: true,
          onToggle: this.toggleGroupCollapsed,
        })
      : nothing;
  };

  private model(): ThreadListModel {
    if (this.sourceMode) {
      return this.sourcePages.model(this.safeCollapsedGroupIds, this.stickyGroups, (items) =>
        this.modelCache.stickyAnchors(items),
      );
    }
    return this.modelCache.build({
      normalizedThreads: this.normalizedThreads,
      searchText: this.searchText,
      searchQuery: this.searchText.trim().toLocaleLowerCase(this.effectiveLocale),
      filter: this.filter,
      withArchived: this.withArchived,
      grouping: this.grouping,
      groupBy: this.groupBy,
      groupOrder: this.groupOrder,
      collapsedGroupIds: this.safeCollapsedGroupIds,
      getGroupLabel: this.getGroupLabel,
      renderGroupAdornment: this.renderGroupAdornment,
      formatDate: this.formatDate,
      stickyGroups: this.stickyGroups,
      effectiveLocale: this.effectiveLocale,
      strings: this.strings,
      today: this.clockReady ? startOfLocalDay(new Date()) : null,
      messageCatalogInputs: this.messageCatalogInputs(),
      groupLabel: this.groupLabelForBucket,
    });
  }

  override render(): TemplateResult {
    const override = this.getAttribute('aria-label');
    const label =
      override === ''
        ? ''
        : (normalizeLabel(override) ??
            (this.label === ''
              ? ''
              : (normalizeLabel(this.label) ?? this.localize('threadListLabel'))));
    return html`
      <div
        part="base"
        role=${this.dataMode ? 'region' : nothing}
        aria-label=${this.dataMode ? label : nothing}
      >
        ${this.searchable
          ? renderThreadListSearch({
              searchText: this.searchText,
              searchLabel: this.localize('searchThreads'),
              clearLabel: () => this.localize('clear'),
              onInput: this.onSearchInput,
              onKeyDown: this.onSearchKeyDown,
              onFocus: this.onSearchFocus,
              onBlur: this.onSearchBlur,
              onClear: this.onClearSearch,
            })
          : nothing}
        ${renderMissingNotice(this)}${this.inputLimitMessage ? html`<p part="limit">${this.inputLimitMessage}</p>` : nothing}
        ${this.dataMode ? this.renderDataList() : this.renderSlottedList(label)}
      </div>
    `;
  }

  private renderSlottedList(label: string): TemplateResult {
    return html`<div part="list" role="list" aria-label=${label} @keydown=${this.onListKeyDown}>
      <slot
        @slotchange=${this.onDefaultSlotChange}
        @lr-select=${this.stopEvent}
      ></slot>
    </div>`;
  }

  private renderDataList(): TemplateResult {
    const { visible, items, source, groups } = this.model();
    this.stickyGroupItems = this.modelCache.stickyItemsFor(groups);
    const provider = this.sourceMode;
    const retrySource = this.dataSource;
    const retryState = this.sourcePages.state;
    const failed = this.error || (provider && this.sourceFailed);
    const pending = provider && this.sourcePages.state.pending && !this.error;
    const hasStackedRowActions =
      this.safeRowActions.length > 0 &&
      (this.withoutRename ? 0 : 1) +
        this.safeRowActions.length +
        (this.renderActions ? 1 : 0) >=
        3;
    return renderThreadListDataContent({
      host: this,
      visibleCount: visible.length,
      items,
      source,
      groups,
      hasEmptySlot: this.hasEmptySlot,
      provider,
      failed,
      pending,
      hasStackedRowActions,
      searchText: this.searchText,
      errorHeading: this.errorHeading,
      errorDescription: this.errorDescription,
      stickyGroups: this.stickyGroups,
      withoutGroupIcon: this.withoutGroupIcon,
      activeConversationId: this.activeConversationId,
      sourcePageNumber: this.sourcePageNumber,
      sourcePageSize: this.sourcePageSize,
      sourceTotal: this.sourceTotal,
      sourceBlocked: this.sourceBlocked,
      strings: this.strings,
      renderItemDeps: [
        this.activeConversationId,
        this.size,
        this.withoutRename,
        this.withoutPinIcon,
        this.withoutGroupIcon,
        this.rowActions,
        this.rowsDraggable,
        this.renderStart,
        this.renderRowContent,
        this.renderExcerpt,
        this.renderMeta,
        this.renderActions,
        this.wrapRow,
        this.strings,
        this.effectiveLocale,
        ...this.messageCatalogInputs(),
      ],
      loadingLabel: () => this.localize('loading'),
      emptyLabel: () =>
        (this.searchText.trim()
          ? this.localize('noMatches')
          : this.localize('threadListEmpty')),
      renderItem: this.renderItem,
      renderStickyGroup: this.renderStickyGroup,
      itemKey: threadListItemKey,
      onListKeyDown: this.onListKeyDown,
      onRetry: provider ? () => this.retrySource(retrySource, retryState) : this.onErrorRetry,
      emitRetryRequest: (detail, init: { cancelable: true }) => {
        if (provider && !this.currentSourceRetry(retrySource, retryState)) {
          const event = new CustomEvent('lr-retry-request', init);
          event.preventDefault();
          return event;
        }
        return this.emit('lr-retry-request', detail, init);
      },
      onEmptySlotChange: this.onEmptySlotChange,
      onSourcePage: this.onSourcePage,
      onVirtualListRef: this.onVirtualListRef,
      stopEvent: this.stopEvent,
      stopRowFocus: this.stopRowFocus,
    });
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-thread-list': LyraThreadList;
  }
}
