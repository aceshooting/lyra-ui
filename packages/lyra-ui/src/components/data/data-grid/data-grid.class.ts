import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { copyOutcome, reportCopyOutcome } from '../../../internal/record-copy-feedback.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { NESTED_INTERACTIVE_SELECTOR } from '../../../internal/nested-interactive.js';
import { downloadBlob, formatCsvNumber, localeDecimalMark, resolveCsvTextOptions, UNSAFE_LEADING } from '../../../internal/csv.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { CollectionSourceTracker } from '../../../internal/collection-source-tracker.js';
import { css, html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { booleanProperty, liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import { trueDefaultBooleanConverter, trueDefaultSpellcheckConverter as spellcheckConverter, blankNumberConverter } from '../../../internal/converters.js';
import { resolveCssTokenLength } from '../../../internal/css-token-length.js';
import {
  getOwnDataDescriptor,
  readOwnArrayLength,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chevronIcon } from '../../../internal/icons.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import {
  finiteCount,
  finiteDuration,
  finiteInteger,
  finiteRange,
} from '../../../internal/numbers.js';
import { pageSizeChoices } from '../../../internal/page-size.js';
import { DebounceController } from '../../../internal/debounce-controller.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { hostAriaLabel, srOnly } from '../../../internal/a11y.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import {
  writeClipboardText,
  type LyraClipboardWriteOutcome,
} from '../../../internal/clipboard.js';
import type { DataGridEditingAccess, DataGridEditingController } from './data-grid-editing.js';
import type { DataGridEditingKit } from './data-grid-editing-kit.js';
import { activeTint, focusRingOffsetInsetOffset } from '../../../internal/interactive-control.styles.js';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { columnId, columnValue, filterList, filterRows, finiteValue, rowsAsDelimited, searchRows } from './data-grid-processing.js';
// The registration entry supplies menu elements. Keep this class import type-only.
import type {} from '../../overlays/overlay/dropdown.class.js';
import type {} from '../../layout/menu/dropdown-item.class.js';
import { styles } from './data-grid.styles.js';
import type { DataGridCellAddress, DataGridCellRange } from './data-grid-types.js';
import type {
  DataGridAppearance,
  DataGridColumn,
  DataGridCopyOptions,
  DataGridCsvOptions,
  DataGridExportOptions,
  DataGridFacets,
  DataGridFilter,
  DataGridKey,
  DataGridPinSide,
  DataGridRequest,
  DataGridResponse,
  DataGridScrollOptions,
  DataGridSelectable,
  DataGridSize,
  DataGridSortingState,
  DataGridState,
  LyraDataGridEventMap,
  SortingState,
} from './data-grid-types.js';
import type { LyraPaginationFormat } from '../pagination/pagination.class.js';
import { captureFocusContinuity, mayRestoreHostFocus, safeDeepActiveElement, shadowFocusTarget } from '../../../internal/active-element.js';
import { isHandledOrComposingKey, isRepeatedActivationKey } from '../../../internal/list-navigation.js';
export * from './data-grid-types.js';
import {
  selectableConverter,
  boundedEntries,
  snapshotColumns,
  DATA_GRID_TREE_NODE_LIMIT,
  MAX_DATA_GRID_KEY_ENTRIES,
  REBIND_NO_SNAPSHOT,
  freezeSnapshot,
  sameFilterState,
  sameSortState,
  serializableFilterValue,
  isKey,
  snapshotKeys,
  keysEqual,
  typedKey,
  arrayHasKey,
  isElementValue,
  valueControl,
  safeText,
  snapshotCellRange,
} from './data-grid-support.js';
import { callerFormatted } from '../../../internal/caller-format.js';
import { DataGridProjection, pageDetail, type GridServices, type GridScroll, type GridFocus, type GridColumnState } from './data-grid-projection.js';
import { DataGridViewport } from './data-grid-viewport.js';
import { DataGridColumns } from './data-grid-columns.js';
import { DataGridSelection } from './data-grid-selection.js';
import { DataGridCells } from './data-grid-cells.js';
import { DataGridHeader } from './data-grid-header.js';
import { DataGridBody } from './data-grid-body.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dataGridColumnMenu, LYRA_DEFAULT_dataGridColumns, LYRA_DEFAULT_dataGridEditorNoValue, LYRA_DEFAULT_dataGridFilterColumn, LYRA_DEFAULT_dataGridPinEnd, LYRA_DEFAULT_dataGridPinStart, LYRA_DEFAULT_dataGridRowLimit, LYRA_DEFAULT_dataGridRowsPerPage, LYRA_DEFAULT_dataGridSelectPage, LYRA_DEFAULT_dataGridToggleRow, LYRA_DEFAULT_dataGridTreeLimitReached, LYRA_DEFAULT_dataGridUnpin, LYRA_DEFAULT_noColumns, LYRA_DEFAULT_resizeColumn } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_copied, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_exportFailed, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_resizeValuePixels, LYRA_DEFAULT_retry, LYRA_DEFAULT_search, LYRA_DEFAULT_select, LYRA_DEFAULT_tableLoadFailed, LYRA_DEFAULT_valueInvalid, LYRA_DEFAULT_viewerSearchMatchCount } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

function snapshotSort(sort: SortingState): SortingState {
  return freezeSnapshot(sort.map((item) => Object.freeze({ ...item })));
}

function snapshotFilters(filters: readonly DataGridFilter[]) {
  return freezeSnapshot(filters.map(({ id, value }) =>
    Object.freeze({ id, value: serializableFilterValue(value) })
  ));
}

// Only grids opting into the columns menu render, and so register, its dropdown, items and trigger.
const DATA_GRID_CHILDREN = {
  dropdown: () => import('../../lr-dropdown.js'),
  'dropdown-item': () => import('../../lr-dropdown-item.js'),
  button: () => import('../../lr-button.js'),
};

/** Helpers this module already loads, handed to the lazy editing chunk instead of imported by it. */
const DATA_GRID_EDITING_KIT: DataGridEditingKit = Object.freeze({
  html, nothing, live, liveBooleanProperty, css, activeTint, focusRingOffsetInsetOffset, formControlTouchFontFloor, requestThenCommit,
  captureFocusContinuity, mayRestoreHostFocus, shadowFocusTarget, callerFormatted, finiteInteger, isHandledOrComposingKey, isRepeatedActivationKey, columnValue, freezeSnapshot, isElementValue, isKey,
  formatCsvNumber, localeDecimalMark, keysEqual, safeText, typedKey, nestedInteractiveSelector: NESTED_INTERACTIVE_SELECTOR, unsafeLeading: UNSAFE_LEADING,
});

/**
 * `<lr-data-grid>` — a virtualized data grid for client or server data, with sorting, filtering,
 * grouping, trees, paging, pinning, resizing, reordering, selection, copying, and CSV export.
 * Mirrors the public `<wa-data-grid>` surface under the `lr-` prefix.
 *
 * A column `formatter` or `aggregatedFormatter` that throws renders the raw value as text, and
 * CSV/copy then uses the raw value.
 *
 * Arrays are shallow-reactive: reassign `data`, `columns`, and controlled state arrays after
 * changing them. Set `label` or a host `aria-label` to name the internal grid. Initial declarative
 * loading stays silent; each later transition into loading appends the localized loading text to
 * the document's shared light-DOM polite sink while the visible overlay remains non-live. Public
 * collections are clone-owned readonly snapshots. Nested rows are projected iteratively with a
 * maxRows-node/64-descendant-level budget (10,000 nodes by default) and a localized limit notice. Column identities use a
 * nonblank `id`, then a nonblank `field`, then stable definition-object occurrence; blank and
 * later-duplicate identities are omitted first-wins. With `rowKey`, malformed, blank, and later
 * duplicate row identities are omitted first-wins; without it, row object occurrence is stable
 * across reorder. `selectedRowKeys`/`expandedRowKeys` are the canonical controlled fields, while
 * mirrored `selectedKeys`/`expandedKeys` remain compatibility aliases.
 * The filter, all-columns, and per-column disclosures are mutually exclusive and register with
 * the shared topmost overlay router; Escape closes the active disclosure and returns focus to its
 * trigger.
 * Pagination uses one page-local ARIA row model in client and server modes: the header occupies
 * row one, current-page display and expanded-detail rows start at row two, a footer row (when any
 * column declares `footer`) is the last row, and `aria-rowcount` covers that current page plus the
 * header and footer. A server `total` drives `pageCount` and the pager but
 * does not inflate `aria-rowcount` without corresponding dataset-global `aria-rowindex` values.
 *
 * A separate `error` state reports a failed load: while `error` is set, the body's single row
 * becomes the built-in failed-load `<lr-empty>` (the same `error`-prefixed exported parts and
 * `[part='retry-button']` as `<lr-table>`), behind its own `error` slot -- `<thead>`/toolbar/pager
 * stay mounted around it. `loading` beats `error` beats every empty/no-columns/no-results branch,
 * matching `<lr-table>`'s own precedence.
 *
 * With `editable`, eligible cells (root data rows of columns with a `field` or `valueSetter` whose
 * `editable` is not `false`) open a native inline editor on Enter, F2, double-click or a typed
 * character; checkbox columns toggle instead. Every change -- editor, paste, cut, Delete/Backspace
 * clear, undo, redo -- is proposed through `lr-cell-edit-request` and commits by replacing the row
 * immutably in `data`; without `rowKey` the replacement keeps the original row's identity. With
 * `cell-selection`, Shift+Arrow, Shift+Home/End, Shift+click, a mouse or pen drag (touch keeps
 * scrolling) and Ctrl/Cmd+A select a cell range by row identity and column id; the native copy and cut events then write spreadsheet TSV plus an HTML
 * table, and paste reads TSV (or an HTML table) into the range. Formula-leading copied text is
 * escaped as in `copySelectedRows()`, and paste strips that apostrophe again. The editing code loads
 * on demand when either property is set: the grid renders read-only meanwhile, `updateComplete`
 * waits for the load, and editing methods are inert until then.
 *
 * Wide grids mount only the inline viewport plus overscan, pinned columns, and the focused column.
 * Above 50 columns, CSS-resolved widths stay stable while scrolling; newly mounted content fits
 * those widths. Column definitions/widths, row projection, allocation, font changes and explicit
 * refresh recalculate them. Header, body and footer share these tracks.
 * Expanded detail blocks remain part of their virtual row. `--max-height: none` explicitly opts
 * out of row virtualization. Columns retain at most 10,000 definitions.
 *
 * @customElement lr-data-grid
 * @slot empty - Content rendered when the source has no rows.
 * @slot loading - Content rendered over the grid while data is loading.
 * @slot no-results - Content rendered when active search or filters match no rows.
 * @slot error - Replaces the built-in failed-load state, including its retry button, while
 *   `error` is set.
 * @event lr-request - Fired when server data is requested. `detail` contains sort, filter, search,
 *   page, page-size, offset, and abort-signal state.
 * @event request - Mirrored server-data request event with the same detail as `lr-request`.
 * @event lr-cell-click - Fired when a data cell is activated with canonical `rowKey` and
 *   `columnId` identity.
 *   Clicking a supported interactive descendant, including its inner open-shadow native control,
 *   runs that control without also emitting lr-cell-click; passive cell content retains activation.
 * @event lr-cell-contextmenu - Fired before a native cell context menu. Cancelable; preventing
 *   default suppresses the native menu. Detail includes canonical `rowKey` and `columnId`.
 * @event lr-cell-edit-request - Cancelable proposal of cell value changes from the inline editor,
 *   a paste, a cut, a Delete/Backspace clear, undo or redo. Frozen `detail: { source, changes }`,
 *   each change `{ rowKey, columnId, row, previousValue, value }`. Vetoing it leaves `data` and the
 *   undo history unchanged; a listener that replaces `data`, disconnects the grid or turns
 *   `editable` off also retires the proposal.
 * @event lr-cell-edit - Fired after proposed cell changes replaced their rows in `data`. Frozen
 *   `detail: { source, changes, data }`; each change also carries the replacement `nextRow`.
 * @event lr-cell-edit-invalid - Proposed cell values failed conversion or column `validate`. Frozen
 *   `detail: { source, rejected }`, each `{ rowKey, columnId, value, message }`.
 * @event lr-cell-range-change - Fired after a user changes the cell range (`cell-selection`).
 *   Frozen `detail: { range }`; programmatic `cellRange` writes do not fire it.
 * @event lr-column-move - Fired while and after a user column move; `detail.finished` marks commit.
 * @event lr-column-pin - Fired after a user pins or unpins a column.
 * @event lr-column-resize - Fired while and after a user resize; `detail.finished` marks commit.
 *   Pointer cancellation or lost capture restores the pre-gesture width, reports that rollback as
 *   `finished: false` when a live resize occurred, and never emits a commit.
 * @event lr-column-visibility-change - Fired after a user changes column visibility.
 * @event lr-copy - A clipboard write fulfilled. Frozen detail: `{ ok: true, text }`.
 * @event lr-copy-error - A clipboard write failed. Frozen detail:
 *   `{ ok: false, text, reason, error }`.
 * @event lr-export-error - `exportDataAsCsv()` could not start its download. Frozen detail:
 *   `{ format: 'csv', error }`; the localized `exportFailed` text is announced.
 * @event lr-error - A clipboard write failed, or the on-demand editing module failed to load (the
 *   grid stays read-only); compatibility notification without raw error text, `detail: null`.
 * @event lr-data-error - Fired when a server request rejects; prior rows remain rendered. Does
 *   NOT set `error` itself -- `error` is a separate, host-controlled property (see `@slot error`),
 *   so a consumer that wants this rejection to replace the row content with the built-in
 *   failed-load state sets `error = true` from its own listener.
 * @event lr-retry-request - Cancelable retry proposal before the default retry action. `detail: null`.
 *   The built-in `[part='retry-button']` was activated, only rendered while
 *   `error` is set. Cancelable: the default action clears `error`; `preventDefault()` leaves it
 *   set instead.
 * @event lr-column-resize-request - Cancelable proposal of a committed column width (a keyboard
 *   step or a pointer drag's final width), fired before `lr-column-resize`. Frozen
 *   `detail: { columnId, columnKey, width }`. Preventing it keeps the previous width and discards a
 *   drag's live preview.
 * @event lr-filter-change - Fired after a user changes a column filter.
 * @event lr-search-change - Fired after a user edits or clears the built-in search box
 *   (`with-search`). Frozen `detail: { searchTerm }`; `searchTerm` and the first page are already
 *   applied. Programmatic `searchTerm` writes do not fire it.
 * @event lr-group-collapse - Fired after a user collapses a client-side group. Frozen detail:
 *   `{ key, columnId, value, rows }`.
 * @event lr-group-expand - Fired after a user expands a client-side group. Frozen detail:
 *   `{ key, columnId, value, rows }`.
 * @event lr-activate - Accepted pager activation, including the current page, with zero-based `{ value }`.
 * @event lr-before-page-change - Cancelable pager proposal with zero-based `{ page, pageSize, offset }`;
 *   `offset` is `page * pageSize`, the first row's zero-based index.
 * @event lr-row-select-request - Cancelable user selection proposal with readonly `{ selectedRowKeys }`,
 *   fired before `lr-row-select`. Vetoing it leaves the selection unchanged and suppresses `lr-row-select`.
 * @event lr-row-expand-request - Cancelable row expansion proposal with `{ row, rowKey, key, expanded }`,
 *   fired before `lr-row-expand` or `lr-row-collapse`. Vetoing it leaves the row unchanged.
 * @csspart page-summary - The localized range for the current page.
 * @csspart page-input - The compact pager's page-jump input.
 * @event lr-page-change - Fired after a user changes the zero-based page or page size, and after a
 *   user sort, filter or search resets a later page to the first. Frozen detail:
 *   `{ page, pageSize, offset }`, where `offset` is `page * pageSize`.
 * @event lr-row-collapse - Fired after a user collapses a tree row or row detail with canonical
 *   `rowKey` plus the mirrored `key` compatibility alias.
 * @event lr-row-expand - Fired after a user expands a tree row or row detail with canonical
 *   `rowKey` plus the mirrored `key` compatibility alias.
 * @event lr-row-select - Fired after a user changes selection, and after a client `data` refresh
 *   drops selected keys whose rows are gone, with canonical `selectedRowKeys` plus the mirrored
 *   `selectedKeys` compatibility alias.
 * @event lr-sort-request - Cancelable sort proposal, fired before `sort` commits. Frozen readonly
 *   `detail: { sort }`. Vetoing it leaves `sort` unchanged and suppresses `lr-sort-change`.
 * @event lr-sort-change - Fired after a user changes sorting, unless a preceding `lr-sort-request`
 *   was vetoed.
 * @event focus - Native focus relayed once from the toolbar search or active column-filter input.
 * @event blur - Native blur relayed once from the toolbar search or active column-filter input.
 * @csspart body - The sole vertical and horizontal scroll viewport; header and footer columns
 *   mirror its logical inline position.
 * @csspart cell - A data cell.
 * @csspart cell-selected - Added to a data cell's part list while it is inside the cell range.
 * @csspart cell-editing - Added to a data cell's part list while its inline editor is open.
 * @csspart cell-invalid - Added to an editing cell's part list while its draft is invalid.
 * @csspart cell-editor - The native inline editor control (`input` or `select`).
 * @csspart cell-editor-error - The validation message of an invalid inline editor draft.
 * @csspart column-menu - A per-column menu.
 * @csspart column-menu-button - A per-column menu trigger.
 * @csspart columns-menu - The all-columns visibility menu: the composed `<lr-dropdown>` itself,
 *   whose trigger and `role="menuitemcheckbox"` rows are its own children. It replaced a
 *   hand-rolled toggle button plus an inline `role="group"` checkbox panel, so a rule written
 *   against that former structure (`::part(columns-menu) > button`, a descendant
 *   `input[type=checkbox]`) no longer matches.
 * @csspart data-grid - The outer data-grid container.
 * @csspart drag-ghost - Preview that follows the pointer while a column is dragged, kept inside the grid box.
 * @csspart ellipsis - Omitted-page indicator in the pager.
 * @csspart empty - Empty-data state.
 * @csspart error-row - The single full-width row that replaces the body content while `error` is
 *   set.
 * @csspart error-cell - The cell inside `error-row` that holds the failed-load content.
 * @csspart error - The built-in `<lr-empty>` host rendered while `error` is set.
 * @csspart error-base - Exported from the built-in error `<lr-empty>`'s own `base` part.
 * @csspart error-icon - Exported from the built-in error `<lr-empty>`'s `icon` part.
 * @csspart error-heading - Exported from the built-in error `<lr-empty>`'s `heading` part.
 * @csspart error-description - Exported from the built-in error `<lr-empty>`'s `description` part.
 * @csspart error-actions - Exported from the built-in error `<lr-empty>`'s `actions` part.
 * @csspart retry-button - The built-in retry control rendered into the error state's `actions`.
 * @csspart expand-button - A tree/detail/group expand control, named by the constant
 *   `dataGridToggleRow` string (`Toggle row {row}`) in both states. The expanded state is reported
 *   once: on the owning `row`/`group-row` in a tree grid, otherwise on this button.
 * @csspart filter-button - A column filter trigger.
 * @csspart filter-panel - The active column filter editor.
 * @csspart filter-panel-clear - The button that clears the active column filter editor's value,
 *   replacing the native search-cancel glyph suppressed by its own reset; rendered only while it
 *   has a value.
 * @csspart first-button - First-page button.
 * @csspart first-icon - The first-page directional icon.
 * @csspart footer - Footer container.
 * @csspart footer-cell - A footer cell.
 * @csspart footer-row - Footer row.
 * @csspart group-count - Number of rows in a group.
 * @csspart group-row - A grouped row.
 * @csspart group-value - Group value and disclosure control.
 * @csspart header - Header row.
 * @csspart header-cell - A column header cell.
 * @csspart last-button - Last-page button.
 * @csspart last-icon - The last-page directional icon.
 * @csspart live-region - The visually-hidden, `aria-hidden` mirror of the last polite
 * announcement. The announcement itself lands in the shared light-DOM polite region
 * (`acquireAnnouncementSink()` in `internal/announcer.ts`), because a live region inside a shadow
 * root is not reliably announced; this part is a styling/inspection surface only.
 * @csspart loading-overlay - Visible, non-live loading-state overlay. The grid carries
 *   `aria-busy`; post-mount loading announcements use the shared light-DOM polite sink.
 * @csspart next-button - Next-page button.
 * @csspart next-icon - The next-page directional icon.
 * @csspart no-results - No-filter-results state.
 * @csspart page - A numbered page button.
 * @csspart page-current - The applied numbered page button, shown with a solid brand fill.
 * @csspart page-size - Page-size selector.
 * @csspart pager - Pagination controls.
 * @csspart pager-button - Shared part for every pager button.
 * @csspart pin-indicator - Pinned-column edge marker.
 * @csspart previous-button - Previous-page button.
 * @csspart previous-icon - The previous-page directional icon.
 * @csspart resize-handle - Pointer and keyboard column resize handle.
 * @csspart row - A data row.
 * @csspart row-detail - Expanded detail content.
 * @csspart search - Global row-search input.
 * @csspart search-wrapper - The row wrapper around `search` and `search-clear`.
 * @csspart search-clear - The button that clears the global row-search input, replacing the
 *   native search-cancel glyph suppressed by its own reset; rendered only while it has a value.
 * @csspart select-all-checkbox - Current-page select-all checkbox.
 * @csspart sort-indicator - Current sort-direction indicator.
 * @csspart sort-number - Multi-sort priority number.
 * @csspart table - Grid table wrapper.
 * @csspart toolbar - Search and column controls.
 * @csspart tree-limit - Localized notice rendered when nested input exceeds the maxRows node or
 *   64-descendant-level projection budget.
 * @csspart row-limit - Localized notice rendered when flat input exceeds maxRows rows.
 * @cssprop --lr-form-control-touch-font-size-min - Minimum font size of the inner text inputs under touch density.
 * @cssprop [--accent-color=var(--lr-color-brand)] - Accent used by focus and active states.
 * @cssprop [--background-color=var(--lr-color-surface)] - Grid background.
 * @cssprop [--border-color=var(--lr-color-border)] - Border color of the grid's controls (search,
 *   buttons, page size), and of its grid lines unless `--lr-data-grid-line-color` is set.
 * @cssprop [--lr-data-grid-line-color=var(--border-color,var(--lr-color-border-subtle))] - Color of
 *   the decorative grid lines: the outer edge, header, row, cell and footer separators, and the
 *   toolbar and pager rules. Defaults to the subtle tier so a theme can soften the grid without
 *   weakening its control boundaries.
 * @cssprop [--border-radius=var(--lr-radius)] - Outer and control corner radius. When unset, the
 *   outer frame uses --lr-radius-container and controls keep --lr-radius.
 * @cssprop [--border-width=var(--lr-border-width-thin)] - Grid and cell border width.
 * @cssprop [--cell-padding=var(--lr-space-m)] - Header, cell, and footer padding.
 * @cssprop [--lr-data-grid-cell-color=inherit] - Text colour of body cells.
 * @cssprop --lr-data-grid-cell-range-bg - Fill layered over cells inside the cell range; defaults
 *   to the pressed tint of the accent.
 * @cssprop [--lr-data-grid-cell-invalid-color=var(--lr-color-danger)] - Border of an invalid inline
 *   editor and colour of its validation message.
 * @cssprop [--lr-data-grid-cell-link-color=var(--lr-color-brand)] - Colour of anchors returned by
 *   a column formatter or row detail renderer. These render inside the grid's shadow root, beyond
 *   the reach of page CSS. Set `revert` to restore the user-agent default.
 * @cssprop [--lr-data-grid-cell-link-hover-color=var(--lr-data-grid-cell-link-color,var(--lr-color-brand))] -
 *   Colour of those anchors on hover, focus-visible, and active interaction.
 * @cssprop [--focus-ring=var(--lr-focus-ring-width) solid var(--lr-focus-ring-color)] - Focus ring.
 * @cssprop [--header-background=var(--lr-color-surface-raised)] - Header background.
 * @cssprop [--header-row-height=var(--lr-size-3-5rem)] - Header-row minimum height.
 * @cssprop [--header-text-color=var(--lr-color-text)] - Header foreground.
 * @cssprop [--indent-size=var(--lr-size-1-25rem)] - Tree-level indentation.
 * @cssprop [--max-height=var(--lr-size-30rem)] - Scroll viewport maximum height; `none` renders all.
 * @cssprop --lr-data-grid-control-active-bg - Pressed background for grid controls.
 * @cssprop --lr-data-grid-control-hover-bg - Hovered background for grid controls.
 * @cssprop --lr-data-grid-page-size-active-bg - Pressed page-size selector background.
 * @cssprop --lr-data-grid-row-active-bg - Pressed data-row background.
 * @cssprop --lr-data-grid-sortable-header-active-bg - Pressed sortable-header background.
 * @cssprop --lr-data-grid-sortable-header-hover-bg - Hovered sortable-header background.
 * @cssprop [--row-height=var(--lr-size-3-5rem)] - Estimated and minimum row height; overrides the
 *   size baseline and optional --lr-theme-table-row-height minimum, subject to the 24px and density target floors.
 * @cssprop --row-hover-background - Hovered-row background.
 * @cssprop [--selected-background=var(--lr-color-brand-quiet)] - Selected-row background.
 * @cssprop [--stripe-background=var(--lr-color-surface-raised)] - Alternating-row background.
 * @cssprop [--text-color=var(--lr-color-text)] - Grid foreground.
 * @cssprop [--transition-duration=var(--lr-duration-fast)] - Interaction transition duration.
 * @status stable
 * @since 4.0.0
 */
export class LyraDataGrid<Row = Record<string, unknown>> extends LyraElement<
  LyraDataGridEventMap<Row>
> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    copied: LYRA_DEFAULT_copied,
    copyFailed: LYRA_DEFAULT_copyFailed,
    dataGridColumnMenu: LYRA_DEFAULT_dataGridColumnMenu,
    dataGridColumns: LYRA_DEFAULT_dataGridColumns,
    dataGridEditorNoValue: LYRA_DEFAULT_dataGridEditorNoValue,
    dataGridFilterColumn: LYRA_DEFAULT_dataGridFilterColumn,
    dataGridPinEnd: LYRA_DEFAULT_dataGridPinEnd,
    dataGridPinStart: LYRA_DEFAULT_dataGridPinStart,
    dataGridRowLimit: LYRA_DEFAULT_dataGridRowLimit,
    dataGridRowsPerPage: LYRA_DEFAULT_dataGridRowsPerPage,
    dataGridSelectPage: LYRA_DEFAULT_dataGridSelectPage,
    dataGridToggleRow: LYRA_DEFAULT_dataGridToggleRow,
    dataGridTreeLimitReached: LYRA_DEFAULT_dataGridTreeLimitReached,
    dataGridUnpin: LYRA_DEFAULT_dataGridUnpin,
    exportFailed: LYRA_DEFAULT_exportFailed,
    loading: LYRA_DEFAULT_loading,
    noColumns: LYRA_DEFAULT_noColumns,
    noData: LYRA_DEFAULT_noData,
    noMatches: LYRA_DEFAULT_noMatches,
    resizeColumn: LYRA_DEFAULT_resizeColumn,
    resizeValuePixels: LYRA_DEFAULT_resizeValuePixels,
    retry: LYRA_DEFAULT_retry,
    search: LYRA_DEFAULT_search,
    select: LYRA_DEFAULT_select,
    tableLoadFailed: LYRA_DEFAULT_tableLoadFailed,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-request',
    'request',
    'lr-column-move',
    'lr-data-error',
    'lr-cell-click',
    'lr-cell-contextmenu',
  ]);
  /** `signal` is an `AbortSignal`, and `error`/`request` are an opaque rejection reason and an
   *  already-frozen `DataGridRequest` snapshot -- none of the three has a structural clone the
   *  generic event-detail snapshotter can produce, so their identity is preserved instead of
   *  being walked (which would otherwise omit the whole detail down to `null`). */
  // Preserve the three-event type for subclass overrides. The frozen runtime map also includes cell
  // events.
  protected static override readonly identityEventDetailProperties: Readonly<{
    'lr-request': readonly string[];
    request: readonly string[];
    'lr-data-error': readonly string[];
  }> = Object.freeze({
    'lr-request': Object.freeze(['signal']),
    request: Object.freeze(['signal']),
    'lr-data-error': Object.freeze(['error', 'request']),
    // The caller's row and value, the grid's frozen column record (its `editorOptions` included)
    // and the originating DOM event keep their identity.
    'lr-cell-click': Object.freeze(['row', 'value', 'column']),
    'lr-cell-contextmenu': Object.freeze(['row', 'value', 'column', 'originalEvent']),
  });
  static override styles = [LyraElement.styles, sizes, srOnly, styles];

  /** Bordered or borderless container treatment. */
  @property({ reflect: true }) appearance: DataGridAppearance = 'outlined';
  /** Dot path or callback returning nested child rows. */
  @property({ attribute: 'child-rows' }) childRows:
    | string
    | ((row: Row) => readonly Row[] | undefined)
    | null = null;
  /** The value each snapshotting collection setter last received. */
  readonly #assignedSources = new CollectionSourceTracker();

  #isRebind(name: string, value: unknown, current: unknown): boolean {
    return this.#assignedSources.isRebind(name, value, current);
  }

  #columnOrder: readonly string[] = Object.freeze([]);
  #columnOrderAssignment = 0;
  /** Clone-owned controlled column order; an empty array uses declaration order. */
  @property({ attribute: false })
  get columnOrder(): readonly string[] {
    return this.#columnOrder;
  }
  set columnOrder(value: readonly string[]) {
    const assignment = ++this.#columnOrderAssignment;
    if (this.#isRebind('columnOrder', value, this.#columnOrder)) return;
    const previous = this.#columnOrder;
    const next = boundedEntries(
      value,
      (id) => (typeof id === 'string' && id.trim() !== '' ? id : undefined),
      (id) => id
    );
    if (assignment !== this.#columnOrderAssignment) return;
    this.#columnOrder = next;
    this.requestUpdate('columnOrder', previous);
  }

  readonly #columnOccurrenceIds = new WeakMap<object, string>();
  #nextColumnOccurrenceId = 1;
  #columns: readonly DataGridColumn<Row>[] = Object.freeze([]);
  #columnsAssignment = 0;
  /** Clone-owned readonly column-definition sequence. Reassign to update.
   * @default [] */
  @property({ attribute: false })
  get columns(): readonly DataGridColumn<Row>[] {
    return this.#columns;
  }
  set columns(value: readonly DataGridColumn<Row>[]) {
    const assignment = ++this.#columnsAssignment;
    if (this.#isRebind('columns', value, this.#columns)) return;
    const previous = this.#columns;
    const next = snapshotColumns(value, (column) => {
      const current = this.#columnOccurrenceIds.get(column);
      if (current) return current;
      const identity = `column-occurrence-${this.#nextColumnOccurrenceId}`;
      this.#nextColumnOccurrenceId += 1;
      this.#columnOccurrenceIds.set(column, identity);
      return identity;
    });
    if (assignment !== this.#columnsAssignment) return;
    this.#columns = next;
    this.requestUpdate('columns', previous);
  }

  /** Maximum admitted rows, including tree descendants; bounded from 1 to 100,000.
   * Set before data, then reassign data to restore previously excluded rows. */
  @property({ converter: blankNumberConverter(10_000), attribute: 'max-rows' }) maxRows = 10_000;
  /** The caller's whole array while admission truncated it, so an edit keeps the rows past maxRows. */
  #dataSourceRows: unknown;
  #dataAdmissionLimit = 10_000;
  #data: readonly Row[] = Object.freeze([]);
  #dataAssignment = 0;
  /** Clone-owned readonly client rows or current server page. Row identities are preserved.
   * Admission inspects at most maxRows source positions, retaining own data properties only.
   * Set maxRows before assigning data; reassign the source to restore excluded rows.
   * @default [] */
  @property({ attribute: false, noAccessor: true })
  get data(): readonly Row[] {
    return this.#data;
  }
  set data(value: readonly Row[]) {
    const assignment = ++this.#dataAssignment;
    const limit = this.#services.rowLimit;
    if (this.#isRebind('data', value, this.#data) && this.#dataAdmissionLimit === limit) return;
    const previous = this.#data;
    const admitted: Row[] = [];
    let length = 0;
    try {
      if (Array.isArray(value)) {
        length = readOwnArrayLength(value) ?? 0;
        const end = Math.min(length, limit);
        for (let index = 0; index < end; index += 1) {
          const entry = getOwnDataDescriptor(value, String(index));
          if (entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
          const row = entry.value;
          if (row !== null && (typeof row === 'object' || typeof row === 'function')) admitted.push(row as Row);
        }
      }
    } catch { /* Keep the safely admitted prefix of a revoked or hostile array. */ }
    if (assignment !== this.#dataAssignment) return;
    this.#dataAdmissionLimit = limit;
    this.model.dataAdmissionTruncated = length > limit;
    this.#data = Object.freeze(admitted);
    this.#dataSourceRows = this.model.dataAdmissionTruncated ? value : undefined;
    this.requestUpdate('data', previous);
  }
  /** Async server loader. Providing one enables server behavior. A changed query aborts and
   * invalidates the previous request before waiting for `filterDebounce`; stale results cannot
   * replace the current query's rows, even when a loader ignores its abort signal. */
  @property({ attribute: false }) dataSource:
    | ((request: DataGridRequest) => Promise<DataGridResponse<Row>>)
    | null = null;
  #expandedRowKeys: readonly DataGridKey[] = Object.freeze([]);
  #expandedRowKeysAssignment = 0;
  /** Clone-owned controlled expanded tree/detail/group row keys. */
  @property({ attribute: false })
  get expandedRowKeys(): readonly DataGridKey[] {
    return this.#expandedRowKeys;
  }
  set expandedRowKeys(value: readonly DataGridKey[]) {
    const assignment = ++this.#expandedRowKeysAssignment;
    if (this.#isRebind('expandedRowKeys', value, this.#expandedRowKeys)) return;
    const previous = this.#expandedRowKeys;
    const next = snapshotKeys(value);
    if (assignment !== this.#expandedRowKeysAssignment) return;
    this.#expandedRowKeys = next;
    this.requestUpdate('expandedRowKeys', previous);
    this.requestUpdate('expandedKeys', previous);
  }
  /** Mirrored compatibility alias for `expandedRowKeys`. */
  @property({ attribute: false })
  get expandedKeys(): readonly DataGridKey[] {
    return this.expandedRowKeys;
  }
  set expandedKeys(value: readonly DataGridKey[]) {
    this.expandedRowKeys = value;
  }
  /** Delay before server search/filter requests. */
  @property({ converter: blankNumberConverter(250), attribute: 'filter-debounce' })
  filterDebounce = 250;
  /** Whether the client row projection omitted rows: more than maxRows total rows (roots plus
   *  nested children) or nesting deeper than 64 levels. The `tree-limit` notice renders then. */
  get dataTruncated(): boolean {
    return this.model.sourceProjection().truncated;
  }
  /** Number of rows after client search and filters, before paging. */
  get filteredCount(): number {
    return this.model.processedRows.length;
  }
  /** Keeps matching descendants and their ancestors during tree filtering. */
  @property({ type: Boolean, attribute: 'filter-from-leaf-rows' })
  filterFromLeafRows = false;
  #filters: readonly DataGridFilter[] = Object.freeze([]);
  #filterAssignment = 0;
  /** Clone-owned controlled per-column filters. Re-binding an equal value is not a change: the
   *  held value and its reference survive, nothing re-renders, and no server request is
   *  rescheduled, so a host that re-binds on every render cannot postpone the request forever.
   *  An array or `Set` value is copied as a frozen array of at most its first 10,000 positions. */
  @property({ attribute: false })
  get filters(): readonly DataGridFilter[] {
    return this.#filters;
  }
  set filters(value: readonly DataGridFilter[]) {
    const assignment = ++this.#filterAssignment;
    const previous = this.#filters;
    const next: DataGridFilter[] = [];
    for (const filter of boundedEntries(value, (entry) => entry as DataGridFilter | undefined)) {
      try {
        if (!filter || typeof filter.id !== 'string') continue;
        const filterRaw = filter.value;
        const list = filterList(filterRaw);
        const filterValue = list ? Object.freeze(list) : filterRaw;
        next.push(Object.freeze({ id: filter.id, value: filterValue }));
      } catch {
        // Keep later valid filters when a hostile record/getter fails.
      }
    }
    if (assignment !== this.#filterAssignment || sameFilterState(previous, next)) return;
    this.#filters = Object.freeze(next);
    this.requestUpdate('filters', previous);
  }
  #groupBy: string | readonly string[] | null = null;
  #groupByAssignment = 0;
  /** One or more field/column identifiers used to group client rows.
   * @default null */
  @property({ attribute: 'group-by' })
  get groupBy(): string | readonly string[] | null {
    return this.#groupBy;
  }
  set groupBy(value: string | readonly string[] | null) {
    const assignment = ++this.#groupByAssignment;
    if (this.#isRebind('groupBy', value, this.#groupBy)) return;
    const previous = this.#groupBy;
    const next =
      typeof value === 'string'
        ? value
        : isRuntimeArray(value)
        ? boundedEntries(value, (item) => (typeof item === 'string' ? item : undefined))
        : null;
    if (assignment !== this.#groupByAssignment) return;
    this.#groupBy = next;
    this.requestUpdate('groupBy', previous);
  }
  /** Accessible name used when host `aria-label` is absent. */
  @property() label: string | null = null;
  /** Shows the loading overlay. */
  @property({ type: Boolean, reflect: true }) loading = false;
  /** Reports a failed load: the body renders the built-in failed-load state (matching
   *  `<lr-table>`'s own `error` contract) instead of the row/empty content, behind an `error`
   *  slot. `loading` beats `error` beats the empty/no-columns/no-results branches, so a loading
   *  grid never flashes a stale failure and a failed grid never falls through to "no results"
   *  copy that hides the retry affordance. Host-controlled in every mode: a rejected internal
   *  `dataSource` request emits `lr-data-error` and keeps the prior rows but does not set this,
   *  so listen for that event and set `error` yourself. */
  @property({ type: Boolean, reflect: true }) error = false;
  /** Failed-load heading override. Omitted localizes `<lr-table>`'s own `tableLoadFailed`
   *  default. */
  @property({ attribute: 'error-heading' }) errorHeading?: string;
  /** Failed-load supporting copy. */
  @property({ attribute: 'error-description' }) errorDescription = '';
  /** Maximum simultaneous sorts; zero is unlimited. */
  @property({ converter: blankNumberConverter(0), attribute: 'max-multi-sort' }) maxMultiSort = 0;
  /** Zero-based page index. */
  @property({ converter: blankNumberConverter(0), reflect: true }) page = 0;
  /** Number of available pages. */
  get pageCount(): number {
    return this.model.safePageSize ? Math.ceil(this.model.pageItemCount / this.model.safePageSize) : 0;
  }

  /** Shows the localized range and exact item count alongside the page controls. */
  @property({ type: Boolean, attribute: 'pagination-with-summary' }) paginationWithSummary = false;
  /** Layout of the page controls. Compact includes a page-number field. */
  @property({ attribute: 'pagination-format' }) paginationFormat: LyraPaginationFormat = 'standard';
  /** Enables open-ended navigation when the server cannot supply a total. */
  @property({ type: Boolean, attribute: 'unknown-total' }) unknownTotal = false;
  /** Whether the server has another page when the total is unknown. */
  @property({ type: Boolean, attribute: 'has-next', converter: trueDefaultBooleanConverter }) hasNext = true;

  /** Rows per page. */
  @property({ converter: blankNumberConverter(20), attribute: 'page-size' }) pageSize = 20;
  /** Choices rendered by the page-size selector. */
  #pageSizeOptions: readonly number[] = Object.freeze([
    10, 20, 50, 100,
  ]);
  #pageSizeOptionsAssignment = 0;
  /** Clone-owned choices rendered by the page-size selector.
   * @default [10, 20, 50, 100] */
  @property({ attribute: false })
  get pageSizeOptions(): readonly number[] {
    return this.#pageSizeOptions;
  }
  set pageSizeOptions(value: readonly number[]) {
    const assignment = ++this.#pageSizeOptionsAssignment;
    if (this.#isRebind('pageSizeOptions', value, this.#pageSizeOptions)) return;
    const previous = this.#pageSizeOptions;
    const next = boundedEntries(value, (entry) => entry as number);
    if (assignment !== this.#pageSizeOptionsAssignment) return;
    this.#pageSizeOptions = next;
    this.requestUpdate('pageSizeOptions', previous);
  }
  /** Enables client slicing and pager controls. */
  @property({ type: Boolean, reflect: true }) paginate = false;
  /** Enables pinning unless a column overrides it. */
  @property({ type: Boolean, reflect: true }) pinnable = false;
  /** Enables column movement unless a column overrides it. */
  @property({ type: Boolean, reflect: true }) reorderable = false;
  /** Enables column resizing unless a column overrides it. */
  @property({ type: Boolean, reflect: true }) resizable = false;
  /** Callback assigning a class to each row. One that throws assigns none. */
  @property({ attribute: false }) rowClass:
    | ((row: Row) => string | null | undefined)
    | null = null;
  /** Callback rendering expandable detail content. One that throws renders an empty panel. */
  @property({ attribute: false }) rowDetail:
    | ((row: Row) => string | TemplateResult | Node)
    | null = null;
  /** Stable row identity: a dot path (`row-key="id"`), or a `(row) => key` callback as
   *  `<lr-table>` takes. A callback that throws or returns no string/finite-number key omits the
   *  row, like a missing path value. */
  @property({ attribute: 'row-key' }) rowKey:
    | string
    | ((row: Row) => DataGridKey | null | undefined)
    | null = null;
  /** Optional global-search matcher. */
  @property({ attribute: false }) searchFn:
    | ((value: unknown, term: string, row: Row) => boolean)
    | null = null;
  /** Controlled global search term. */
  @property({ attribute: false }) searchTerm = '';
  /** Forwarded to the toolbar search and column-filter inputs' native `spellcheck`. Defaults to
   *  `true`, matching the native element; `spellcheck="false"` is parsed as `false`. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  /** Forwarded to the same inputs' native `autocapitalize`. Empty string omits the attribute. */
  @property() override autocapitalize = '';
  /** Forwarded to the same inputs' native `autocorrect` (Safari/WebKit). Empty string omits the
   *  attribute. Named `autoCorrect` to dodge the `lib.dom.d.ts` collision, like `<lr-table>`. */
  @property({ attribute: 'autocorrect' }) autoCorrect = '';
  /** Row-selection behavior. A bare attribute means `multiple`. */
  @property({ reflect: true, converter: selectableConverter })
  selectable: DataGridSelectable = 'none';
  /** Alias of {@link selectable} using `<lr-table>`'s `selectionMode`/`selection-mode` spelling,
   *  so a consumer migrating between the two grid components doesn't need to remember that they
   *  chose different property names for the same row-selection concept. `selectable` remains the
   *  canonical spelling (mirrored from `<wa-data-grid>`, so it is never renamed); reading and
   *  writing `selectionMode` reads and writes `selectable` directly through the same underlying
   *  state -- there is no separate value to fall out of sync. The bare `''` attribute shorthand
   *  for `'multiple'` (`selectable`'s own convenience form) normalizes to `'multiple'` when read
   *  back through this alias. A removed or unrecognized value turns selection off, like `selectable`'s
   *  own attribute.
   * @default 'none'
   */
  @property({ attribute: 'selection-mode', converter: selectableConverter })
  get selectionMode(): 'none' | 'single' | 'multiple' {
    const mode: unknown = this.selectable;
    return mode === '' || mode === 'multiple' ? 'multiple' : mode === 'single' ? 'single' : 'none';
  }
  set selectionMode(value: 'none' | 'single' | 'multiple') {
    const mode: unknown = value;
    this.selectable = mode === 'single' || mode === 'multiple' ? mode : mode === '' ? 'multiple' : 'none';
  }
  /** Callback disabling selection for individual rows. */
  @property({ attribute: false }) selectableRows:
    | ((row: Row) => boolean)
    | null = null;
  #selectedRowKeys: readonly DataGridKey[] = Object.freeze([]);
  #selectionAssignment = 0;
  /** Clone-owned controlled selected row keys. */
  @property({ attribute: false })
  get selectedRowKeys(): readonly DataGridKey[] {
    return this.#selectedRowKeys;
  }
  set selectedRowKeys(value: readonly DataGridKey[]) {
    const assignment = ++this.#selectionAssignment;
    this.#pendingInitialSelectedRows = undefined;
    this.#assignSelectedRowKeys(value, assignment);
  }
  #assignSelectedRowKeys(value: readonly DataGridKey[], assignment: number): void {
    if (this.#isRebind('selectedRowKeys', value, this.#selectedRowKeys)) return;
    const previous = this.#selectedRowKeys;
    const next = snapshotKeys(value);
    if (assignment !== this.#selectionAssignment) return;
    this.#selectedRowKeys = next;
    this.requestUpdate('selectedRowKeys', previous);
    this.requestUpdate('selectedKeys', previous);
  }
  /** Mirrored compatibility alias for `selectedRowKeys`. */
  @property({ attribute: false })
  get selectedKeys(): readonly DataGridKey[] {
    return this.selectedRowKeys;
  }
  set selectedKeys(value: readonly DataGridKey[]) {
    this.selectedRowKeys = value;
  }
  readonly #selectedRowsFor = createInputMemo(
    (_rows: readonly Row[], keys: readonly DataGridKey[]): readonly Row[] => {
      const { byKey } = this.model.sourceProjection();
      const positions = this.model.sourceIndexMap();
      return freezeSnapshot(keys.flatMap(key => {
        const row = byKey.get(key);
        return row === undefined ? [] : [row];
      }).sort((left, right) => positions.get(left)! - positions.get(right)!));
    }
  );

  /** Selected rows, derived from `selectedRowKeys`. Assigning current source rows updates those keys;
   *  at most the first 100,000 own positions of the assigned array are read. */
  get selectedRows(): readonly Row[] {
    return this.#selectedRowsFor(this.model.allSourceRows, this.selectedKeys);
  }
  set selectedRows(next: readonly Row[]) {
    const assignment = ++this.#selectionAssignment;
    // The getter derives a fresh array, so only the last assigned value marks a rebind.
    if (this.#isRebind('selectedRows', next, REBIND_NO_SNAPSHOT)) {
      if (this.#pendingInitialSelectedRows)
        this.#pendingInitialSelectedRows.assignment = assignment;
      return;
    }
    const candidates = isRuntimeArray(next) ? next : [];
    // Lit can bind selectedRows before data or rowKey. Retry once in the first willUpdate after all
    // bindings settle, because pruning alone cannot recover lost keys. Later assignments remain
    // synchronously readable.
    if (!this.hasUpdated) this.#pendingInitialSelectedRows = { candidates, assignment };
    this.#resolveSelectedRowsAssignment(candidates, assignment);
  }
  /** @internal Raw `selectedRows` candidates from a setter call before this element's first
   *  update, re-resolved from `willUpdate()` once `data`/`rowKey` have settled for that update --
   *  see `selectedRows`'s setter doc. */
  #pendingInitialSelectedRows?: { candidates: readonly Row[]; assignment: number };
  #resolveSelectedRowsAssignment(candidates: readonly Row[], assignment: number): void {
    const source = this.model.allSourceRows;
    const sourceSet = new Set(source);
    const seen = new Set<Row>();
    const rows: Row[] = [];
    const single = this.selectionMode === 'single';
    try {
      if (isRuntimeArray(candidates)) {
        const rawLength = readOwnArrayLength(candidates);
        const length = Math.min(rawLength ?? 0, MAX_DATA_GRID_KEY_ENTRIES);
        for (let index = 0; index < length; index += 1) {
          if (!Object.hasOwn(candidates, index)) continue;
          // An element getter may reassign the selection; the newer assignment then wins.
          const row = candidates[index] as Row;
          if (assignment !== this.#selectionAssignment) return;
          if (!sourceSet.has(row) || seen.has(row)) continue;
          seen.add(row);
          rows.push(row);
          if (single) break;
        }
      }
    } catch {
      // Keep the admitted prefix when a hostile array or element throws.
    }
    const keys = rows.map((row) => this.model.keyForRow(row));
    if (assignment !== this.#selectionAssignment) return;
    this.#assignSelectedRowKeys(keys, assignment);
  }
  /** Uses server/event-driven loading and skips client processing. */
  @property({ type: Boolean, reflect: true }) server = false;
  /** Density on the shared Lyra size ladder. */
  @property({ reflect: true }) size: DataGridSize = 'm';
  #sort: SortingState = Object.freeze([]);
  #sortAssignment = 0;
  /** Clone-owned controlled multi-column sorting state. Like `filters`, re-binding an equal value
   *  is not a change and reschedules nothing. */
  @property({ attribute: false })
  get sort(): SortingState {
    return this.#sort;
  }
  set sort(value: SortingState) {
    const assignment = ++this.#sortAssignment;
    const previous = this.#sort;
    const next: DataGridSortingState[number][] = [];
    for (const item of boundedEntries(value, (entry) => entry as DataGridSortingState[number] | undefined)) {
      try {
        if (!item || typeof item.id !== 'string') continue;
        next.push(Object.freeze({ id: item.id, desc: Boolean(item.desc) }));
      } catch {
        // Keep later valid sort records when a hostile record/getter fails.
      }
    }
    if (assignment !== this.#sortAssignment || sameSortState(previous, next)) return;
    this.#sort = Object.freeze(next);
    this.requestUpdate('sort', previous);
  }
  /** Starts new sort cycles descending. */
  @property({ type: Boolean, attribute: 'sort-desc-first' }) sortDescFirst =
    false;
  /** Alternates client row backgrounds. */
  @property({ type: Boolean, reflect: true }) striped = false;
  /** Total server rows; `-1` derives the count from loaded data. */
  @property({ converter: blankNumberConverter(-1) }) total = -1;
  /** Shows a menu on each column. */
  @property({ type: Boolean, attribute: 'with-column-menu', reflect: true })
  withColumnMenu = false;
  /** Shows the all-columns visibility menu -- the library's own checkbox menu (`<lr-dropdown>`
   *  plus a `role="menuitemcheckbox"` row per column), which stays open across successive toggles
   *  so several columns can be shown or hidden in one visit. */
  @property({ type: Boolean, attribute: 'with-columns-menu', reflect: true })
  withColumnsMenu = false;
  /** Keeps a sorted column in ascending/descending states instead of removing its sort. */
  @property({ type: Boolean, attribute: 'without-sort-removal', reflect: true })
  withoutSortRemoval = false;
  /** Shows the global search field. */
  @property({ type: Boolean, attribute: 'with-search', reflect: true })
  withSearch = false;

  /** Enables inline editing of eligible cells: root data rows of columns with a `field` or a
   *  `valueSetter` whose `editable` is not `false`. Every change is proposed through the cancelable
   *  `lr-cell-edit-request` before it replaces `data`. */
  @property({ type: Boolean, reflect: true }) editable = false;
  /** Enables cell-range selection (Shift+Arrow, Shift+click, Ctrl/Cmd+A) and cell copy. */
  @property({ type: Boolean, reflect: true, attribute: 'cell-selection' }) cellSelection = false;
  /** Undo history depth, 0–1,000; 0 disables undo and redo. */
  // numeric-guard-exempt: the lazily loaded editing controller clamps it with finiteInteger() before use.
  @property({ converter: blankNumberConverter(100), attribute: 'undo-limit' }) undoLimit = 100;
  @state() private columnWidths = new Map<string, number>();
  @state() private columnVisibility = new Map<string, boolean>();
  @state() private columnPinning = new Map<string, DataGridPinSide>();
  @state() private activeFilterColumn: string | null = null;
  @state() private columnsMenuOpen = false;
  @state() private activeColumnMenu: string | null = null;
  @state() private liveText = '';
  @state() private bodyScrollTop = 0;
  /** The body owns horizontal scrolling. Translate its logical offset for the header and footer in
   * either direction. */
  @state() private bodyScrollInlineOffset = 0;
  @state() private viewportHeight = 0;
  @state() private focusedRow = -1;
  @state() private focusedColumn = 0;
  @state() private dragGhost = '';
  @state() private activeResizeColumn: string | undefined;

  @query('[part="body"]') private bodyElement?: HTMLElement;

  // Named Lit updates keep focus and layout changes out of the data refresh path.
  readonly #services = this.#createGridServices();
  readonly #settings = this.#createGridColumnState();
  readonly #scrollState = this.#createGridScroll();
  private readonly cursor = this.#createGridFocus();
  private readonly model = new DataGridProjection(this, this.#services, this.#settings);
  private readonly viewport = new DataGridViewport(this, this.#services, this.#scrollState, this.model);
  private readonly tracks = new DataGridColumns(this, this.#services,
    this.#settings, this.#scrollState, this.cursor, this.model, this.viewport,
  );
  private readonly selection = new DataGridSelection(this, this.#services, this.model);
  private readonly cells = new DataGridCells(this, this.#services,
    this.#scrollState, this.cursor, this.model, this.viewport, this.tracks, this.selection,
  );
  // @renderController DataGridHeader
  private readonly headerView = new DataGridHeader(this, this.#services,
    this.#settings, this.cursor, this.model, this.viewport, this.tracks, this.selection, this.cells,
  );
  // @renderController DataGridBody
  private readonly bodyView = new DataGridBody(this, this.#services,
    this.cursor, this.model, this.viewport, this.tracks, this.selection, this.cells,
  );

  #createGridServices(): GridServices<Row> {
    const grid = this;
    return {
      get rowLimit() { return Math.max(1, finiteCount(grid.maxRows, DATA_GRID_TREE_NODE_LIMIT, 100_000)); },
      get sortLimit() { return finiteCount(grid.maxMultiSort); },
      get effectiveDirection() { return grid.effectiveDirection; },
      get effectiveLocale() { return grid.effectiveLocale; },
      requestRender: () => super.requestUpdate(),
      localize: this.localize.bind(this),
      emit: this.emit.bind(this),
    };
  }

  #createGridColumnState(): GridColumnState {
    const grid = this;
    return {
      get visibility() { return grid.columnVisibility; },
      get pinning() { return grid.columnPinning; },
      get widths() { return grid.columnWidths; },
      set widths(value: Map<string, number>) { grid.columnWidths = value; },
      get filterId() { return grid.activeFilterColumn; },
      set filterId(value: string | null) { grid.activeFilterColumn = value; },
      get menuId() { return grid.activeColumnMenu; },
      set menuId(value: string | null) { grid.activeColumnMenu = value; },
      get resizeId() { return grid.activeResizeColumn; },
      set resizeId(value: string | undefined) { grid.activeResizeColumn = value; },
      get dragGhost() { return grid.dragGhost; },
      set dragGhost(value: string) { grid.dragGhost = value; },
      get chooserOpen() { return grid.columnsMenuOpen; },
      set chooserOpen(value: boolean) { grid.columnsMenuOpen = value; },
    };
  }

  #createGridScroll(): GridScroll {
    const grid = this;
    return {
      get body() { return grid.bodyElement; },
      get top() { return grid.bodyScrollTop; },
      set top(value: number) { grid.bodyScrollTop = value; },
      get inlineOffset() { return grid.bodyScrollInlineOffset; },
      set inlineOffset(value: number) { grid.bodyScrollInlineOffset = value; },
      get height() { return grid.viewportHeight; },
      set height(value: number) { grid.viewportHeight = value; },
    };
  }

  #createGridFocus(): GridFocus<Row> {
    const grid = this;
    return {
      get row() { return grid.focusedRow; },
      set row(value: number) { grid.focusedRow = value; },
      get column() { return grid.focusedColumn; },
      set column(value: number) { grid.focusedColumn = value; },
      get editor() { return grid.#editingActive; },
    };
  }

  #requestGeneration = 0;
  #requestController?: AbortController;
  #pendingServerMatchCount = false;
  #serverRequestInputs?: readonly unknown[];
  /** Debounce on the owning document's timer queue so teardown can cancel after adoption. willUpdate
   * checks pending before scheduling. */
  readonly #requestDebounce = new DebounceController<Window>(
    0,
    (owner) => {
      // loadServerData rechecks connection, realm and server mode when the debounce settles.
      void this.loadServerData(owner);
    },
    () => this.ownerDocument.defaultView,
  );
  #ownsLoadingState = false;
  #isMounting = true;
  /** A public keyless refresh also counts when coalesced with an unrelated view-state change. */
  private contentRefreshPending = false;
  /** JAWS with Firefox ignores shadow-root announcements. Use the shared light-DOM sink and keep the
   * shadow mirror aria-hidden. */
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });

  override connectedCallback(): void {
    super.connectedCallback();
    // Reconnect can reuse rendered rows without a Lit update. Rebind the observer in the new realm
    // here.
    if (this.hasUpdated) {
      this.viewport.resume();
      this.headerView.closeColumnsMenu();
    }
    if (this.dataSource || this.#replayServerRequest) this.#scheduleServerRequest(false);
    this.#replayServerRequest = false;
    // The next update loads the editing module, or re-attaches its listeners after a move.
    if (this.hasUpdated && this.#editingEnabled) super.requestUpdate();
  }

  /** A listener-driven server request was aborted or still debouncing when the grid disconnected. */
  #replayServerRequest = false;

  override disconnectedCallback(): void {
    this.#replayServerRequest =
      this.server &&
      !this.dataSource &&
      (this.#requestController !== undefined || this.#requestDebounce.pending);
    this.cells.focusCellGeneration += 1;
    this.#copyGeneration += 1;
    this.headerView.releaseOverlay();
    this.#requestGeneration += 1;
    this.#requestController?.abort();
    this.#requestController = undefined;
    this.#serverRequestInputs = undefined;
    if (this.#ownsLoadingState) this.loading = false;
    this.#ownsLoadingState = false;
    this.#cancelRequestTimer();
    this.tracks.cancelResize();
    this.activeFilterColumn = null;
    this.activeColumnMenu = null;
    this.columnsMenuOpen = false;
    this.editingController?.disconnect();
    this.headerView.closeColumnsMenu();
    this.dragGhost = '';
    this.tracks.dragSession = undefined;
    this.viewport.pendingVirtualScroll = undefined;
    this.viewport.detach();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sink.adopted();
    this.editingController?.adoptEditingStyles();
    this.#copyGeneration += 1;
    this.viewport.detach();
    if (this.isConnected && this.hasUpdated) this.viewport.resume();
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    // These two fields use TypeScript private because Lit calls this before super() returns.
    if (args[0] === undefined) {
      this.contentRefreshPending = true;
      this.editingController?.invalidateCutModel();
    }
    super.requestUpdate(...args);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);

    if (changed.has('columns')) this.model.pruneFooters();
    this.viewport.beginRender();
    const contentRefresh = this.contentRefreshPending;
    this.contentRefreshPending = false;
    if (contentRefresh) {
      this.model.epoch += 1;
    }
    if (this.hasUpdated && changed.has('loading') && this.loading) {
      this.announce(this.localize('loading'));
    }
    const sourceReplaced =
      changed.has('dataSource') && changed.get('dataSource') !== undefined;
    const serverDisabled = changed.has('server') && !this.model.usesServerData;
    if (
      (sourceReplaced || serverDisabled) &&
      !this.#matchesCurrentServerRequest() &&
      (this.#requestController || this.#requestDebounce.pending)
    ) {
      this.#requestGeneration += 1;
      this.#requestController?.abort();
      this.#requestController = undefined;
      this.#serverRequestInputs = undefined;
      this.#cancelRequestTimer();
      if (this.#ownsLoadingState) this.loading = false;
      this.#ownsLoadingState = false;
    }
    this.tracks.reconcileGestures(changed);
    if (changed.has('columns')) this.handleColumnsChange();
    this.headerView.reconcilePanels();
    this.viewport.reconcileRowMeasurementCache(changed, contentRefresh);

    if (!this.hasUpdated && this.#pendingInitialSelectedRows !== undefined) {
      const pending = this.#pendingInitialSelectedRows;
      this.#pendingInitialSelectedRows = undefined;
      if (pending.assignment === this.#selectionAssignment)
        this.#resolveSelectedRowsAssignment(pending.candidates, pending.assignment);
    }

    this.selection.reconcile(changed);

    if (
      this.paginate &&
      (changed.has('data') ||
        changed.has('filters') ||
        changed.has('searchTerm') ||
        changed.has('groupBy') ||
        changed.has('unknownTotal') ||
        changed.has('pageSize') ||
        changed.has('total') ||
        changed.has('server') ||
        changed.has('dataSource'))
    ) {
      this.page = this.model.safePage;
    }

    if (this.cells.renderedDisplayItems && (changed.has('filters') || changed.has('searchTerm'))) {
      this.#pendingServerMatchCount = this.model.usesServerData;
      if (!this.model.usesServerData) this.announce(this.localize('viewerSearchMatchCount', undefined, { count: this.filteredCount }));
    }
    if (this.#pendingServerMatchCount && !this.dataSource && this.model.usesServerData &&
      (changed.has('data') || changed.has('total')) && this.#matchesCurrentServerRequest()) this.#announceServerMatchCount();

    this.cells.followRovingCell();
    this.editingController?.reconcile();

    // Always retain one roving tab stop, falling back to the header when a load fails.
    this.focusedRow = this.error && !this.loading ? -1 : finiteInteger(
      this.focusedRow,
      -1,
      -1,
      Math.max(-1, this.model.displayItems.length - 1)
    );
    this.focusedColumn = finiteInteger(
      this.focusedColumn,
      0,
      0,
      Math.max(0, this.model.visibleColumns.length - 1)
    );
  }

  protected override firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    if (hostAriaLabel(this) == null && !this.label) {
      devWarnOnce(
        'lyra-data-grid-missing-accessible-name',
        '<lr-data-grid> has no accessible name: set `label` or a host `aria-label`.'
      );
    }
  }

  protected override async getUpdateComplete(): Promise<boolean> {
    let result = await awaitLazyChildren(this, super.getUpdateComplete());
    while (this.#editingLoad) {
      await this.#editingLoad;
      result = await super.getUpdateComplete();
    }
    return result;
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    if (this.withColumnsMenu) ensureLazyChildren(this, DATA_GRID_CHILDREN);
    if (this.paginate) ensureLazyChildren(this, 'data-grid');
    this.cells.recordRender();
    if (this.#editingEnabled) this.editingController?.hostUpdated();
    else this.editingController?.release();
    this.#ensureEditing();
    this.headerView.syncManagedOverlay();
    this.cells.restoreFocus();
    if (changed.has('dataSource') && this.dataSource)
      this.#scheduleServerRequest(false);
    const requestRelevant =
      changed.has('sort') ||
      changed.has('filters') ||
      changed.has('searchTerm') ||
      changed.has('page') ||
      changed.has('pageSize') ||
      changed.has('server');
    if (requestRelevant && (this.server || this.dataSource)) {
      const delayed = changed.has('filters') || changed.has('searchTerm');
      this.#scheduleServerRequest(delayed);
    }
    this.viewport.syncMeasuredBodyWidth();
    this.tracks.syncWidths();
    this.tracks.syncResizeHandleValues();
    this.viewport.finishRender();
    this.#isMounting = false;
  }

  /** Append to the light-DOM sink so identical consecutive announcements are read again. */
  private announce(text: string): void {
    this.sink.announcePolite(text);
    this.liveText = text;
  }

  /** Sizes one column to its rendered header and cell contents. */
  autoSizeColumn(columnId: string): void {
    const cells = this.tracks.renderedColumnElements(columnId);
    if (cells.length === 0) return;
    let width = 0;
    for (const cell of cells) width = Math.max(width, cell.scrollWidth);
    const entry = this.model.columnIndex.get(columnId);
    if (!entry) return;
    const { minimum, maximum } = this.tracks.boundsFor(entry.column);
    this.tracks.setColumnWidth(
      columnId,
      finiteRange(width, minimum, minimum, maximum),
      false
    );
  }

  /** Sizes every visible column to its rendered contents. */
  autoSizeColumns(): void {
    const widths = new Map<string, number>();
    for (const cell of this.renderRoot.querySelectorAll<HTMLElement>('[data-column-id]')) {
      const id = cell.getAttribute('data-column-id');
      if (id === null) continue;
      const previous = widths.get(id);
      widths.set(id, previous === undefined ? cell.scrollWidth : Math.max(previous, cell.scrollWidth));
    }
    if (widths.size === 0) return;
    let next: Map<string, number> | undefined;
    for (const { column, id } of this.model.visibleColumns) {
      const width = widths.get(id);
      if (width === undefined) continue;
      const { minimum, maximum } = this.tracks.boundsFor(column);
      next ??= new Map(this.columnWidths);
      next.set(id, finiteRange(width, minimum, minimum, maximum));
    }
    if (next) this.columnWidths = next;
  }

  /** Collapses every tree, detail, and group row without emitting user events. */
  collapseAllRows(): void {
    this.expandedKeys = [];
  }

  /** Collapses one tree/detail/group key without emitting a user event. */
  collapseRow(key: string | number): void {
    this.expandedKeys = this.expandedKeys.filter(
      (candidate) => !keysEqual(candidate, key)
    );
  }

  /** Copies selected rows, or all processed rows when nothing is selected, and returns the row count.
   *  A non-empty `delimiter` takes precedence over the default selected by `format`. */
  copySelectedRows(options: DataGridCopyOptions = {}): number {
    const rowsToCopy =
      this.selectedRows.length > 0
        ? this.selectedRows
        : this.getProcessedRows();
    const format = options.format ?? 'tsv';
    const text = this.#delimitedRows(rowsToCopy, {
      ...options,
      delimiter: options.delimiter || (format === 'csv' ? ',' : '\t'),
    });
    void this.#copyAndReport(text);
    return rowsToCopy.length;
  }

  /** Expands every expandable row without emitting user events. */
  expandAllRows(): void {
    const keys: DataGridKey[] = [];
    for (const row of this.model.allSourceRows) {
      if (this.model.childrenFor(row).length > 0 || this.rowDetail)
        keys.push(this.model.keyForRow(row));
    }
    this.model.appendGroupKeys(keys);
    this.expandedKeys = keys;
  }

  /** Expands one tree/detail/group key without emitting a user event. */
  expandRow(key: string | number): void {
    if (!arrayHasKey(this.expandedKeys, key))
      this.expandedKeys = [...this.expandedKeys, key];
  }

  /** Downloads processed rows as formula-safe delimited text (CSV by default). A `fileName`
   *  without an extension gets `.csv`. A download that cannot start fires `lr-export-error` and
   *  announces the localized `exportFailed` text. */
  exportDataAsCsv(options: DataGridExportOptions = {}): void {
    const text = this.getDataAsCsv(options);
    const ownerDocument = this.ownerDocument;
    if (!ownerDocument.defaultView) return;
    const name = options.fileName || 'data';
    try {
      downloadBlob(text, /\.[a-z\d]{1,5}$/iu.test(name) ? name : `${name}.csv`, 'text/csv;charset=utf-8', ownerDocument);
    } catch (error) {
      this.announce(this.localize('exportFailed'));
      this.emit('lr-export-error', Object.freeze({ format: 'csv' as const, error }));
    }
  }

  /** Moves focus to the grid's current roving stop. */
  override focus(options: FocusOptions = {}): void {
    if (this.deferFocusUntilRendered(options)) return;
    // A group row renders one spanning cell at column 0, whichever column the roving stop left.
    const column = this.model.displayItems[this.focusedRow]?.kind === 'group' ? 0 : this.focusedColumn;
    const selector =
      this.focusedRow < 0
        ? `[role="columnheader"][data-column-position="${this.focusedColumn}"]`
        : `[role="gridcell"][data-row-position="${this.focusedRow}"][data-column-position="${column}"]`;
    this.renderRoot?.querySelector<HTMLElement>(selector)?.focus(
      options
    );
  }

  /** Computes facets after every other column filter but before this column's own filter. */
  getColumnFacets(columnId: string): DataGridFacets {
    const uniqueValues = new Map<unknown, number>();
    if (this.model.usesServerData) return Object.freeze({ uniqueValues });
    const entry = this.model.columnIndex.get(columnId);
    if (!entry) return Object.freeze({ uniqueValues });
    const otherFilters = this.filters.filter(
      (filter) => filter.id !== columnId
    );
    const rows = searchRows(
      filterRows(
        this.model.canonicalRootRows,
        this.columns,
        otherFilters,
        this.effectiveLocale
      ),
      this.columns,
      this.searchTerm,
      this.effectiveLocale,
      this.searchFn
    );
    let minimum = Number.POSITIVE_INFINITY;
    let maximum = Number.NEGATIVE_INFINITY;
    for (const row of rows) {
      const value = columnValue(entry.column, row);
      uniqueValues.set(value, (uniqueValues.get(value) ?? 0) + 1);
      const number = finiteValue(value);
      if (number !== undefined) {
        minimum = Math.min(minimum, number);
        maximum = Math.max(maximum, number);
      }
    }
    return Number.isFinite(minimum) && Number.isFinite(maximum)
      ? Object.freeze({
          uniqueValues,
          minMax: Object.freeze([minimum, maximum] as const),
        })
      : Object.freeze({ uniqueValues });
  }

  /** Returns one column's current pin side. */
  getColumnPin(columnId: string): DataGridPinSide {
    if (this.columnPinning.has(columnId))
      return this.columnPinning.get(columnId) ?? false;
    return (
      this.model.columnIndex.get(columnId)?.column.pinned ??
      false
    );
  }

  /** Returns processed rows as formula-safe delimited text without downloading. */
  getDataAsCsv(options: DataGridCsvOptions = {}): string {
    return this.#delimitedRows(this.getProcessedRows(), options);
  }

  readonly #processedRowsFor = createInputMemo(freezeSnapshot<Row>);

  /** Returns all filtered and sorted rows before pagination, with each admitted source-row
   * occurrence retained once, matching facets, CSV, and rendered identity. */
  getProcessedRows(): readonly Row[] {
    return this.#processedRowsFor(this.model.processedRows);
  }

  /** Returns the current page (or all rows when pagination is off). */
  getVisibleRows(): readonly Row[] {
    return this.model.visibleRows();
  }

  /** Returns a serializable snapshot of the grid view state. */
  getState(): DataGridState {
    return Object.freeze({
      order: freezeSnapshot(this.columnOrder),
      widths: Object.freeze(Object.fromEntries(this.columnWidths)),
      visibility: Object.freeze(Object.fromEntries(this.columnVisibility)),
      pinning: Object.freeze(Object.fromEntries(this.columnPinning)),
      sort: snapshotSort(this.sort),
      filters: snapshotFilters(this.filters),
      search: this.searchTerm,
      selectedRowKeys: freezeSnapshot(this.selectedRowKeys),
      expandedRowKeys: freezeSnapshot(this.expandedRowKeys),
      selectedKeys: freezeSnapshot(this.selectedRowKeys),
      expandedKeys: freezeSnapshot(this.expandedRowKeys),
      page: this.model.safePage,
      pageSize: this.model.safePageSize,
    });
  }

  /** Reconciles column order, widths, visibility, and pinning with the current definitions. */
  handleColumnsChange(): void {
    const valid = new Set(
      this.columns.map((column, index) => columnId(column, index))
    );
    const natural = [...valid];
    const order = this.columnOrder.filter((id) => valid.has(id));
    const orderedIds = new Set(order);
    for (const id of natural) if (!orderedIds.has(id)) order.push(id);
    if (
      this.columnOrder.length > 0 &&
      order.join('\u0000') !== this.columnOrder.join('\u0000')
    ) {
      this.columnOrder = order;
    }
    const widths = [...this.columnWidths].filter(([id]) => valid.has(id));
    const visibility = [...this.columnVisibility].filter(([id]) =>
      valid.has(id)
    );
    const pinning = [...this.columnPinning].filter(([id]) => valid.has(id));
    if (widths.length !== this.columnWidths.size)
      this.columnWidths = new Map(widths);
    if (visibility.length !== this.columnVisibility.size)
      this.columnVisibility = new Map(visibility);
    if (pinning.length !== this.columnPinning.size)
      this.columnPinning = new Map(pinning);
  }

  /** Applies a requested zero-based page and emits `lr-page-change`. */
  handlePageChange(): void {
    this.applyPageChange(this.model.safePage);
  }

  private applyPageChange(value: number | Event): void {
    let requested: number;
    if (typeof value === 'number') requested = value;
    else
      requested = Number(
        valueControl(value?.currentTarget)?.value ?? this.model.safePage
      );
    const last = this.model.indeterminatePage ? Number.MAX_SAFE_INTEGER : Math.max(0, this.pageCount - 1);
    const next = finiteInteger(requested, this.model.safePage, 0, last);
    this.page = next;
    this.emit(
      'lr-page-change',
      pageDetail(next, this.model.safePageSize)
    );
  }

  #onPagerRequest(event: CustomEvent<{ page: number }>): void {
    event.stopPropagation();
    const { page, pageSize, paginate, hasNext, pageCount } = this;
    const { indeterminatePage } = this.model;
    const detail = pageDetail(event.detail.page - 1, this.model.safePageSize);
    if (this.emit('lr-before-page-change', detail, { cancelable: true }).defaultPrevented ||
      !this.isConnected || this.page !== page || this.pageSize !== pageSize || this.pageCount !== pageCount ||
      this.paginate !== paginate || this.hasNext !== hasNext || this.model.indeterminatePage !== indeterminatePage) event.preventDefault();
  }

  #onPagerChange(event: CustomEvent<{ page: number }>): void {
    event.stopPropagation();
    this.applyPageChange(event.detail.page - 1);
  }

  #onPagerActivate(event: CustomEvent<{ value: number }>): void {
    event.stopPropagation();
    this.emit('lr-activate', Object.freeze({ value: event.detail.value - 1 }));
  }

  /** Applies a search-input event or re-evaluates the current search term. */
  handleSearchTermChange(): void {
    this.headerView.applySearchTermChange(this.searchTerm);
  }

  /** Pins or unpins a column without emitting the user-only pin event. Accepts `'left'`/`'right'`
   *  (RTL-relative, not physical -- see `DataGridPinSide`) or their `'start'`/`'end'` aliases. */
  pinColumn(columnId: string, side: DataGridPinSide): void {
    if (!this.model.orderedColumns.some(({ id }) => id === columnId)) return;
    const next = new Map(this.columnPinning);
    next.set(columnId, side);
    this.columnPinning = next;
  }

  /** Forces the current server request. */
  async reload(): Promise<void> {
    const owner = this.ownerDocument.defaultView;
    if (!this.isConnected || !owner || !this.model.usesServerData) return;
    this.#cancelRequestTimer();
    await this.loadServerData(owner);
  }

  /** Restores column declaration order, widths, visibility, and pinning. */
  resetColumns(): void {
    this.columnOrder = [];
    this.columnWidths = new Map();
    this.columnVisibility = new Map();
    this.columnPinning = new Map();
  }

  /** Restores view state while intentionally preserving selection and the current page. */
  resetState(): void {
    this.resetColumns();
    this.sort = [];
    this.filters = [];
    this.searchTerm = '';
    this.expandedKeys = [];
  }

  /** Scrolls row `index` of `getVisibleRows()` (the current page when paginated) into the virtual
   *  viewport. */
  scrollToIndex(index: number, options: DataGridScrollOptions = {}): void {
    this.viewport.scrollToIndex(index, options);
  }

  /** Applies known fields from a partial serialized view state. A field of the wrong shape is
   *  ignored (a non-array key list keeps the current selection or expansion), and column maps are
   *  read only as own enumerable data properties named by known column ids. */
  setState(state: DataGridState): void {
    // Validate each persisted field independently. Ignore malformed values and preserve current state.
    const isRecord = (value: unknown): boolean => isSafeNonArrayObject(value);
    const isList = (value: unknown): boolean => isRuntimeArray(value);
    if (!isRecord(state)) return;
    const known = new Set(
      this.columns.map((column, index) => columnId(column, index))
    );
    const knownRecord = <T,>(entry: unknown): T | undefined =>
      isSafeNonArrayObject(entry) && typeof entry['id'] === 'string' && known.has(entry['id']) ? entry as T : undefined;
    if (isList(state.order))
      this.columnOrder = boundedEntries(state.order, (id) => (typeof id === 'string' && known.has(id) ? id : undefined));
    if (state.widths && isRecord(state.widths))
      this.columnWidths = this.#validColumnMap(state.widths, known, (width) =>
        finiteRange(width, 0, 0)
      );
    if (state.visibility && isRecord(state.visibility))
      this.columnVisibility = this.#validColumnMap(
        state.visibility,
        known,
        Boolean
      );
    if (state.pinning && isRecord(state.pinning))
      this.columnPinning = this.#validColumnMap(state.pinning, known, (side) =>
        side === 'left' ||
        side === 'right' ||
        side === 'start' ||
        side === 'end'
          ? side
          : false
      );
    if (isList(state.sort))
      this.sort = boundedEntries(state.sort, knownRecord<DataGridSortingState[number]>);
    if (isList(state.filters))
      this.filters = boundedEntries(state.filters, knownRecord<DataGridFilter>);
    if (typeof state.search === 'string') this.searchTerm = state.search;
    const selectedRowKeys = isList(state.selectedRowKeys)
      ? state.selectedRowKeys
      : isList(state.selectedKeys)
        ? state.selectedKeys
        : undefined;
    const expandedRowKeys = isList(state.expandedRowKeys)
      ? state.expandedRowKeys
      : isList(state.expandedKeys)
        ? state.expandedKeys
        : undefined;
    if (selectedRowKeys) this.selectedRowKeys = selectedRowKeys;
    if (expandedRowKeys) this.expandedRowKeys = expandedRowKeys;
    if (state.page !== undefined) this.page = finiteCount(state.page);
    if (state.pageSize !== undefined)
      this.pageSize = finiteCount(state.pageSize);
  }

  /** Reserves visible fixed columns and selection controls, then divides the remaining width
   * proportionally across flexible columns, preserving each column's min/max bounds. */
  sizeColumnsToFit(): void {
    const body = this.bodyElement;
    if (!body || this.model.visibleColumns.length === 0) return;
    const selectionWidth = this.model.selectionEnabled
      ? resolveCssTokenLength(this.viewport.computedToken('--lr-icon-button-size'), {
          host: this,
        }) ?? 0
      : 0;
    const visible = this.model.visibleColumns;
    const flexible = visible.filter(
      ({ column }) => finiteRange(column.flex ?? 1, 1, 0) > 0
    );
    if (flexible.length === 0) return;
    const measuredWidths = new Map(
      [...this.renderRoot.querySelectorAll<HTMLElement>('[role="columnheader"][data-column-id]')]
        .map((header) => [
          header.dataset['columnId'],
          resolveCssTokenLength(this.ownerDocument.defaultView?.getComputedStyle(header).width ?? '', { host: this }) ?? 0,
        ] as const)
    );
    const fixedWidth = visible.reduce((total, { column, id }) => {
      if (finiteRange(column.flex ?? 1, 1, 0) > 0) return total;
      const bounds = this.tracks.boundsFor(column);
      const explicit = this.columnWidths.get(id) ?? column.width;
      const fallback = explicit !== undefined && explicit > 0
        ? this.tracks.estimatedColumnWidth(column, id)
        : Number.isFinite(column.maxWidth) && column.maxWidth! > 0
          ? bounds.maximum
          : bounds.minimum || this.tracks.estimatedColumnWidth(column, id);
      return total + finiteRange(measuredWidths.get(id) || fallback, fallback, 0);
    }, 0);
    const available = Math.max(0, body.clientWidth - selectionWidth - fixedWidth);
    const flexValues = flexible.map(({ column }) =>
      finiteRange(column.flex ?? 1, 1, 0)
    );
    const flexScale = flexValues.reduce(
      (largest, value) => Math.max(largest, value),
      0
    );
    // Positive flex values guarantee a nonzero scale and total. scaledFlex follows flexible in order.
    const scaledFlex = flexValues.map((value) => value / flexScale);
    const totalFlex = scaledFlex.reduce((sum, value) => sum + value, 0);
    const next = new Map(this.columnWidths);
    for (const [index, { column, id }] of flexible.entries()) {
      const share = available * (scaledFlex[index]! / totalFlex);
      const { minimum, maximum } = this.tracks.boundsFor(column);
      next.set(id, finiteRange(share, minimum, minimum, maximum));
    }
    this.columnWidths = next;
  }

  /** Shows or hides one column without emitting the user-only visibility event. */
  toggleColumn(columnId: string, visible: boolean): void {
    if (!this.model.orderedColumns.some(({ id }) => id === columnId)) return;
    const next = new Map(this.columnVisibility);
    next.set(columnId, visible);
    // The update follows the focused column by id and clamps it; clamping here would hide the move.
    this.columnVisibility = next;
  }

  #validColumnMap<Value, Input>(
    record: Record<string, Input>,
    known: Set<string>,
    convert: (value: Input) => Value
  ): Map<string, Value> {
    const result = new Map<string, Value>();
    for (const id of known) {
      const descriptor = getOwnDataDescriptor(record, id);
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
        !descriptor.enumerable
      )
        continue;
      result.set(id, convert(descriptor.value as Input));
    }
    return result;
  }

  #delimitedRows(
    rows: readonly Row[],
    options: DataGridCsvOptions
  ): string {
    const active = this.model.visibleColumns.map(({ column, id }) => ({
      ...column,
      id,
      value: (row: Row): unknown => {
        const raw = columnValue(column, row);
        const formatted = callerFormatted(column.formatter, [raw, row], () => undefined);
        return typeof formatted === 'string' ? formatted : raw;
      },
      hidden: false,
    }));
    const { delimiter, decimal } = resolveCsvTextOptions(options, this.effectiveLocale);
    return rowsAsDelimited(rows, active, { ...options, delimiter, decimal });
  }

  /** Invalidate older copies on each write, disconnect or adoption before reporting or attempting
   * legacy fallback. */
  #copyGeneration = 0;

  async #copyAndReport(text: string): Promise<boolean> {
    const generation = ++this.#copyGeneration;
    const owner = this.isConnected ? this.ownerDocument.defaultView : null;
    const current = () =>
      generation === this.#copyGeneration && owner !== null && this.isConnected && this.ownerDocument.defaultView === owner;
    const outcome = await this.#writeClipboard(text, owner, current);
    reportCopyOutcome({
      emit: (name, detail) => this.emit(name, detail),
      announce: ok => { if (!this.#isMounting) this.announce(this.localize(ok ? 'copied' : 'copyFailed')); },
    }, outcome, current);
    return outcome.ok && current();
  }

  async #writeClipboard(
    text: string,
    owner: Window | null,
    current: () => boolean
  ): Promise<LyraClipboardWriteOutcome> {
    const ownerDocument = this.ownerDocument;
    const outcome = await writeClipboardText(owner, text);
    if (outcome.ok || !current() || !ownerDocument.body) return outcome;
    // The temporary clipboard field takes focus. Restore the original target after removal.
    const previous = safeDeepActiveElement(ownerDocument);
    const textarea = ownerDocument.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    ownerDocument.body.append(textarea);
    try {
      textarea.select();
      if (ownerDocument.execCommand?.('copy')) return copyOutcome('success', { text });
    } catch {
      // A throwing legacy command is one more failed copy, reported through `outcome`.
    } finally {
      textarea.remove();
      if (previous && previous !== ownerDocument.body && previous.isConnected && 'focus' in previous)
        (previous as HTMLElement).focus({ preventScroll: true });
    }
    return outcome;
  }

  #cancelRequestTimer(): void {
    // Cancel without disposing so a reparented grid can still queue requests.
    this.#requestDebounce.cancel();
  }

  #announceServerMatchCount(): void {
    this.#pendingServerMatchCount = false;
    if (!this.model.indeterminatePage && this.model.safeTotal >= 0) {
      this.announce(this.localize('viewerSearchMatchCount', undefined, { count: this.model.safeTotal }));
    }
  }

  #currentServerRequestInputs(): readonly unknown[] {
    return [this.ownerDocument, this.dataSource, this.server, this.sort, this.filters,
      this.searchTerm, this.model.safePage, this.model.safePageSize];
  }

  #matchesCurrentServerRequest(): boolean {
    const current = this.#currentServerRequestInputs();
    return this.#serverRequestInputs?.every((value, index) => Object.is(value, current[index])) ?? false;
  }

  #scheduleServerRequest(delayed: boolean): void {
    const owner = this.ownerDocument.defaultView;
    if (!this.isConnected || !owner || !this.model.usesServerData) return;
    // Preserve synchronous reloads through the reactive update for the same query. Explicit reload
    // always forces a new request.
    if (this.#matchesCurrentServerRequest()) return;
    // The new query owns the result immediately, including its debounce interval.
    this.#requestGeneration++;
    this.#requestController?.abort();
    this.#requestController = undefined;
    this.#serverRequestInputs = undefined;
    this.#requestDebounce.delayMs = delayed ? finiteDuration(this.filterDebounce, 250) : 0;
    this.#requestDebounce.push(owner);
  }

  private async loadServerData(owner: Window): Promise<void> {
    if (
      !this.isConnected ||
      this.ownerDocument.defaultView !== owner ||
      !this.model.usesServerData
    )
      return;
    this.#requestController?.abort();
    this.#serverRequestInputs = this.#currentServerRequestInputs();
    const AbortControllerCtor = (owner as Window & typeof globalThis)
      .AbortController;
    this.#requestController =
      typeof AbortControllerCtor === 'function'
        ? new AbortControllerCtor()
        : undefined;
    const generation = ++this.#requestGeneration;
    const request: DataGridRequest = Object.freeze({
      sort: snapshotSort(this.sort),
      filters: snapshotFilters(this.filters),
      search: this.searchTerm,
      page: this.model.safePage,
      pageSize: this.model.safePageSize,
      offset: this.model.safePage * this.model.safePageSize,
      signal: this.#requestController?.signal,
    });
    const current = (): boolean => generation === this.#requestGeneration
      && !request.signal?.aborted
      && this.isConnected
      && this.ownerDocument.defaultView === owner
      && this.#matchesCurrentServerRequest();
    const requestDetail = (): DataGridRequest =>
      Object.freeze({
        ...request,
        sort: snapshotSort(request.sort),
        filters: snapshotFilters(request.filters),
      });
    this.emit('lr-request', requestDetail());
    if (!current()) return;
    this.emit('request', requestDetail());
    if (!current()) return;
    if (!this.dataSource) return;
    this.#ownsLoadingState = true;
    this.loading = true;
    try {
      const response = await this.dataSource(request);
      if (!current()) return;
      this.data = Array.isArray(response.rows) ? response.rows : [];
      this.total = finiteCount(response.total);
      if (this.#pendingServerMatchCount) this.#announceServerMatchCount();
      this.loading = false;
      this.#ownsLoadingState = false;
    } catch (error) {
      if (!current()) return;
      this.loading = false;
      this.#ownsLoadingState = false;
      this.emit(
        'lr-data-error',
        Object.freeze({ error, request: requestDetail() })
      );
    }
  }

  private onPageSizeChange(event: Event): void {
    const control = valueControl(event.currentTarget);
    if (!control) return;
    const { page, pageSize, paginate } = this;
    const requestedSize = finiteCount(Number(control.value));
    const detail = pageDetail(0, requestedSize);
    if (this.emit('lr-before-page-change', detail, { cancelable: true }).defaultPrevented ||
      !this.isConnected || this.page !== page || this.pageSize !== pageSize || this.paginate !== paginate) {
      control.value = String(this.model.safePageSize);
      return;
    }
    this.pageSize = requestedSize;
    this.page = 0;
    this.emit(
      'lr-page-change',
      pageDetail(0, this.model.safePageSize)
    );
  }

  // ---- Editing, cell ranges and clipboard (lazy) ----------------------------------------------

  private editingController?: DataGridEditingController<Row>;
  #editingLoad?: Promise<void>;
  /** Report a failed import once. Retry after both editable and cell-selection turn off and one turns
   * on again. */
  #editingAttempted = false;

  get #editingEnabled(): boolean {
    return this.editable || this.cellSelection;
  }

  // @renderController DataGridEditingController
  private loadEditing(): Promise<typeof import('./data-grid-editing.js')> {
    return import('./data-grid-editing.js');
  }

  #createEditing(Controller: typeof DataGridEditingController): DataGridEditingController<Row> {
    return new Controller<Row>(this, this.#editingAccess(), DATA_GRID_EDITING_KIT);
  }

  /** Render read-only until editing loads. getUpdateComplete waits for the resulting render. */
  #ensureEditing(): void {
    if (!this.#editingEnabled) {
      this.#editingAttempted = false;
      return;
    }
    if (this.editingController || this.#editingAttempted || !this.isConnected) return;
    this.#editingAttempted = true;
    const load: Promise<void> = this.loadEditing().then(
      ({ DataGridEditingController }) => {
        this.editingController ??= this.#createEditing(DataGridEditingController);
        if (this.isConnected && this.#editingEnabled) super.requestUpdate();
      },
      () => {
        // Suppress stale failures and raw import errors. Another load may already have installed
        // editing.
        if (this.#editingLoad === load && !this.editingController && this.isConnected && this.#editingEnabled) this.emit('lr-error', null);
      },
    ).finally(() => {
      if (this.#editingLoad === load) this.#editingLoad = undefined;
    });
    this.#editingLoad = load;
  }

  #editingAccess(): DataGridEditingAccess<Row> {
    return {
      // A plain re-render: editor drafts and ranges are not content refreshes.
      requestRender: () => super.requestUpdate(),
      sourceRows: () => (Array.isArray(this.#dataSourceRows) ? this.#dataSourceRows as readonly Row[] : this.#data),
      setData: (rows) => { this.data = rows; },
      rowIdentity: (row) => this.model.rowIdentity(row),
      transferRowIdentity: (previous, next) => this.model.transferRowIdentity(previous, next),
      displayItems: () => this.model.displayItems,
      displayRowPosition: (key) => this.model.displayIndexes.get(`row:${typeof key}:${String(key)}`) ?? -1,
      visibleColumns: () => this.model.visibleColumns,
      column: (id) => this.model.columnIndex.get(id)?.column,
      columnLabel: (column, id) => this.tracks.labelFor(column, id),
      focusedRow: () => this.focusedRow,
      focusedColumn: () => this.focusedColumn,
      setFocusedCell: (row, column) => this.cells.setEditingFocus(row, column),
      focusCell: (row, column) => this.cells.focusCell(row, column),
      bodyElement: () => this.bodyElement,
      hasTextSelection: () => this.cells.hasTextSelection(),
      copyText: (text) => this.#copyAndReport(text),
      announce: (text) => this.announce(text),
      isMounting: () => this.#isMounting,
      invalidMessage: () => this.localize('valueInvalid'),
      emptyChoiceLabel: () => this.localize('dataGridEditorNoValue'),
      locale: () => this.effectiveLocale,
      direction: () => this.effectiveDirection,
      setUserCellRange: (range) => this.#setUserCellRange(range),
      emitEditRequest: (detail, init: { cancelable: true }) => this.emit('lr-cell-edit-request', detail, init),
      emitEdit: (detail) => { this.emit('lr-cell-edit', detail); },
      emitEditInvalid: (detail) => { this.emit('lr-cell-edit-invalid', detail); },
      emitCopy: (text) => { this.emit('lr-copy', Object.freeze({ ok: true as const, text })); },
    };
  }

  get #editingActive(): DataGridEditingController<Row> | undefined {
    return this.#editingEnabled ? this.editingController : undefined;
  }

  /** Whether `undo()` has a committed edit batch to revert. */
  get canUndo(): boolean {
    return this.#editingActive?.canUndo ?? false;
  }

  /** Whether `redo()` has a reverted edit batch to re-apply. */
  get canRedo(): boolean {
    return this.#editingActive?.canRedo ?? false;
  }

  /** The cell whose inline editor is open, or `null`. */
  get editingCell(): DataGridCellAddress | null {
    return this.#editingActive?.editingCell ?? null;
  }

  /** Forgets every undo and redo step. */
  clearEditHistory(): void {
    this.editingController?.clearHistory();
  }

  /** Reverts the last committed edit batch through `lr-cell-edit-request`; returns whether it did.
   *  Like every editing method, it acts once the editing module has loaded: set `editable`, then
   *  `await grid.updateComplete`. Before that it returns `false`. */
  undo(): boolean {
    return this.#editingActive?.replayHistory('undo') ?? false;
  }

  /** Re-applies the last undone edit batch through `lr-cell-edit-request`; returns whether it did. */
  redo(): boolean {
    return this.#editingActive?.replayHistory('redo') ?? false;
  }

  /** Opens the inline editor on a cell; returns whether it opened. */
  startEditing(rowKey: DataGridKey, columnId: string): boolean {
    return this.#editingActive?.startEditing(rowKey, columnId) ?? false;
  }

  /** Closes the inline editor, committing an edited draft unless `cancel` is set; untouched text
   *  commits nothing. Returns `false` when the draft was invalid and the editor stays open. Focus that was in the editor returns to its
   *  cell unless a listener or the caller already moved it elsewhere. */
  stopEditing(options: { readonly cancel?: boolean | undefined } = {}): boolean {
    return this.editingController?.stopEditing(options.cancel === true) ?? true;
  }

  /** Pastes spreadsheet TSV at the cell range or active cell; returns the committed cell count. */
  pasteText(text: string): number {
    return this.#editingActive?.pasteText(text) ?? 0;
  }

  /** Copies the cell range (or the active cell) as TSV through the asynchronous clipboard and
   *  returns the copied cell count; settles as `lr-copy` or `lr-copy-error`. */
  copySelectedCells(): number {
    return this.#editingActive?.copySelectedCells() ?? 0;
  }

  #cellRange: DataGridCellRange | null = null;
  /** Controlled-capable cell range (`{ anchor, focus }` cell addresses), resolved by identity in
   *  display order; `null` means the active cell alone. Requires `cell-selection` to render.
   *  @default null */
  @property({ attribute: false, noAccessor: true })
  get cellRange(): DataGridCellRange | null {
    return this.#cellRange;
  }
  set cellRange(value: DataGridCellRange | null) {
    const previous = this.#cellRange;
    this.#cellRange = snapshotCellRange(value);
    this.requestUpdate('cellRange', previous);
  }

  #setUserCellRange(range: DataGridCellRange | null): void {
    const previous = this.#cellRange;
    this.cellRange = range;
    if (previous === this.#cellRange || (previous && this.#cellRange && JSON.stringify(previous) === JSON.stringify(this.#cellRange))) return;
    this.emit('lr-cell-range-change', Object.freeze({ range: this.#cellRange }));
  }

  #renderPager(): TemplateResult | typeof nothing {
    if (!this.paginate) return nothing;
    const format = getNumberFormat(this.effectiveLocale, {
      maximumFractionDigits: 0,
    });
    const pageSizes = pageSizeChoices(this.pageSizeOptions, this.model.safePageSize);
    // Setting select.value before options render would lose the selection.
    return html`
      <div part="pager">
        <span class="page-size-wrapper">
          <select
            part="page-size"
            aria-label=${this.localize('dataGridRowsPerPage')}
            @input=${stopChildEvent}
            @change=${this.onPageSizeChange}
          >
            ${pageSizes.map(
              (value) =>
                html`<option value=${value} .selected=${booleanProperty(value === this.model.safePageSize)}>${format.format(value)}</option>`
            )}
          </select>
          <span class="page-size-chevron" aria-hidden="true"
            >${chevronIcon()}</span
          >
        </span>
        <lr-pagination
          exportparts="button:pager-button, first-button, previous-button, next-button, last-button, first-icon, previous-icon, next-icon, last-icon, page, page-current, ellipsis, page-input, summary:page-summary"
          with-edges .withSummary=${this.paginationWithSummary} .format=${this.paginationFormat} .page=${this.model.safePage + 1} .pageSize=${this.model.safePageSize}
          .total=${this.model.indeterminatePage ? -1 : this.model.pageItemCount} .hasNext=${this.hasNext}
          .strings=${this.strings} @lr-before-page-change=${this.#onPagerRequest}
          @lr-page-change=${this.#onPagerChange} @lr-activate=${this.#onPagerActivate}
        ></lr-pagination>
      </div>
    `;
  }

  protected override render(): TemplateResult {
    const accessibleName = hostAriaLabel(this) ?? (this.label || undefined);
    const detailCount = this.viewport.detailRowOffsets(this.model.displayItems)[this.model.displayItems.length] ?? 0;
    // The header is row one and the footer, when present, the last row.
    const rowCount = Math.max(1, this.model.displayItems.length + detailCount) + 1 + (this.bodyView.hasFooter ? 1 : 0);
    const columnCount = this.model.ariaColumnCount;
    const role = this.bodyView.isTreeGrid ? 'treegrid' : 'grid';
    const treeProjection = this.model.sourceProjection();
    return html`
      <div
        part="data-grid"
        @dragover=${(event: DragEvent) => {
          if (this.tracks.dragSession) this.tracks.positionDragGhost(event.clientX, event.clientY);
        }}
      >
        ${this.headerView.renderToolbar()}
        <div
          part="table"
          style=${styleMap({ '--data-grid-columns': this.tracks.gridTemplate, '--data-grid-min-inline-size': this.tracks.gridMinInlineSize })}
          role=${role}
          aria-label=${accessibleName ?? nothing}
          aria-multiselectable=${this.cellSelection && this.selectionMode !== 'single'
            ? 'true'
            : this.model.selectionEnabled
              ? this.selectionMode === 'multiple'
                ? 'true'
                : 'false'
              : nothing}
          aria-busy=${this.loading ? 'true' : 'false'}
          aria-rowcount=${rowCount}
          aria-colcount=${columnCount}
          data-tree-truncated=${treeProjection.truncated && this.childRows ? 'true' : nothing}
        >
          ${this.headerView.renderHeader()}
          <div
            part="body"
            class=${this.model.visibleColumns.length > 50 && this.model.displayItems.length > 0 && (!this.error || this.loading)
              ? 'column-windowed' : nothing}
            role="rowgroup"
            tabindex="-1"
            @scroll=${this.viewport.onBodyScroll}
            @focusin=${this.cells.onBodyCellEvent}
            @click=${this.cells.onBodyCellEvent}
            @contextmenu=${this.cells.onBodyCellEvent}
            @keydown=${this.cells.onBodyCellEvent}
          >
            ${this.bodyView.renderBodyContent()}
          </div>
          ${this.bodyView.renderFooter(rowCount)}
        </div>
        ${treeProjection.truncated && this.childRows
          ? html`<div part="tree-limit">
              ${this.localize('dataGridTreeLimitReached')}
            </div>`
          : nothing}
        ${treeProjection.truncated && !this.childRows
          ? html`<div part="row-limit">
              ${this.localize('dataGridRowLimit', undefined, {
                count: this.formatLocaleNumber(this.#services.rowLimit), pluralCount: this.#services.rowLimit,
              })}
            </div>`
          : nothing}
        ${this.loading
          ? html`
              <div part="loading-overlay">
                <slot name="loading">${this.localize('loading')}</slot>
              </div>
            `
          : nothing}
        ${this.#renderPager()}
        <div part="live-region" class="sr-only" aria-hidden="true">${this.liveText}</div>
        ${this.model.selectionEnabled
          ? html`<span id="select-row-label" hidden>${this.localize('select')}</span>`
          : nothing}
        ${this.dragGhost
          ? html`<div part="drag-ghost">${this.dragGhost}</div>`
          : nothing}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-data-grid': LyraDataGrid;
  }
}
