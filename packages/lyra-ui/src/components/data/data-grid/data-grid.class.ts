import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { createInputMemo } from '../../../internal/input-memo.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { CollectionSourceTracker } from '../../../internal/collection-source-tracker.js';
import type { PropertyValues, TemplateResult } from 'lit';
import { property, query as queryEl, state } from 'lit/decorators.js';
import {
  trueDefaultBooleanConverter,
  trueDefaultSpellcheckConverter as spellcheckConverter,
  blankNumberConverter,
  repairReflectedAttribute,
  declaredDefaultConverter,
  optionalStringConverter,
  viewAccessors,
} from '../../../internal/converters.js';
import { AutocorrectHint } from '../../../internal/autocorrect-hint.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { missingNoticeStyles } from '../../../internal/missing-notice.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { finiteCount } from '../../../internal/numbers.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { hostDirection } from '../../../internal/host-direction.styles.js';
import { devWarnOnce, warnDeprecatedUsage } from '../../../internal/dev-mode-attribute-warning.js';
import { frameConverter, type LyraFrame } from '../../../internal/variants.js';
// The registration entry supplies menu elements. Keep this class import type-only.
import type {} from '../../overlays/overlay/dropdown.class.js';
import type {} from '../../layout/menu/dropdown-item.class.js';
import { styles } from './data-grid.styles.js';
import type { DataGridCellAddress, DataGridCellPatch, DataGridCellRange } from './data-grid-types.js';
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
  DataGridState,
  LyraDataGridEventMap,
  SortingState,
} from './data-grid-types.js';
import type { LyraPaginationFormat } from '../pagination/pagination.class.js';
export * from './data-grid-types.js';
import {
  DATA_GRID_APPEARANCE,
  DATA_GRID_SIZE,
  normalizeSelectable,
  selectableConverter,
  boundedEntries,
  snapshotColumns,
  DATA_GRID_TREE_NODE_LIMIT,
  REBIND_NO_SNAPSHOT,
  freezeSnapshot,
  sameFilterState,
  sameSortState,
  snapshotKeys,
  keysEqual,
  snapshotCellRange,
} from './data-grid-support.js';
import { DataGridProjection, type GridColumnState, type GridFocus, type GridServices } from './data-grid-projection.js';
import { DataGridViewport } from './data-grid-viewport.js';
import { DataGridColumns } from './data-grid-columns.js';
import { DataGridCells } from './data-grid-cells.js';
import { DataGridHeader } from './data-grid-header.js';
import { DataGridBody } from './data-grid-body.js';
import {
  admitRows,
  applyGridState,
  collectAdmittedSelectedRows,
  computeColumnFacets,
  DataGridClipboardController,
  DataGridSelectionBridge,
  exportCsvFile,
  formatDelimitedRows,
  serializeGridState,
  snapshotFilterEntries,
  snapshotSortEntries,
} from './data-grid-io.js';
import { DataGridServerController } from './data-grid-server.js';
import { DataGridEditingBridge } from './data-grid-editing-bridge.js';
import {
  createGridScroll,
  DATA_GRID_IDENTITY_EVENT_PROPERTIES,
  DATA_GRID_IMMUTABLE_EVENTS,
  DataGridRowPatchStore,
} from './data-grid-host-adapters.js';
import {
  adoptDataGrid,
  awaitDataGridUpdateComplete,
  collectExpandableDataGridKeys,
  connectDataGrid,
  copyDataGridRows,
  disconnectDataGrid,
  focusDataGrid,
  nextPinnedColumnMap,
  nextVisibleColumnMap,
  reconcileDataGridWillUpdate,
  renderDataGridShell,
  runDataGridUpdated,
  shouldUpdateDataGrid,
  withExpandedDataGridKey,
  type DataGridShellDeps,
} from './data-grid-shell.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dataGridColumnMenu, LYRA_DEFAULT_dataGridEditorNoValue, LYRA_DEFAULT_dataGridFilterColumn, LYRA_DEFAULT_dataGridPinEnd, LYRA_DEFAULT_dataGridPinStart, LYRA_DEFAULT_dataGridRowLimit, LYRA_DEFAULT_dataGridRowsPerPage, LYRA_DEFAULT_dataGridSelectPage, LYRA_DEFAULT_dataGridToggleRow, LYRA_DEFAULT_dataGridTreeLimitReached, LYRA_DEFAULT_dataGridUnpin, LYRA_DEFAULT_noColumns, LYRA_DEFAULT_resizeColumn } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_clear, LYRA_DEFAULT_copied, LYRA_DEFAULT_copyFailed, LYRA_DEFAULT_dataGridColumns, LYRA_DEFAULT_exportFailed, LYRA_DEFAULT_largeDataLimit, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_noMatches, LYRA_DEFAULT_resizeValuePixels, LYRA_DEFAULT_retry, LYRA_DEFAULT_search, LYRA_DEFAULT_select, LYRA_DEFAULT_tableLoadFailed, LYRA_DEFAULT_valueInvalid, LYRA_DEFAULT_viewerSearchMatchCount } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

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
 * @event lr-request - Fired when server data is requested. `detail` contains sort, filter, query
 *   (also under the deprecated name `search`), page, page-size, offset, and abort-signal state.
 * @event request - Mirrored server-data request event with the same detail as `lr-request`.
 * @event lr-cell-click - Fired when a data cell is activated with canonical `rowKey` and
 *   `columnId` identity.
 *   Clicking a supported interactive descendant, including its inner open-shadow native control,
 *   runs that control without also emitting lr-cell-click; passive cell content retains activation.
 * @event lr-cell-contextmenu - Fired before a native cell context menu. Cancelable; preventing
 *   default suppresses the native menu. Detail includes canonical `rowKey` and `columnId`.
 * @event lr-cell-edit-request - Cancelable proposal of cell value changes from the inline editor,
 *   a paste, a cut, a Delete/Backspace clear, undo or redo. Frozen `detail: { source, changes }`,
 *   each change `{ rowKey, columnId, columnKey, row, previousValue, value }`. Vetoing it leaves `data` and the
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
 * @event lr-editing-error - The on-demand editing module failed to load. `detail: null`; the grid
 *   stays read-only until `editable` and `cellSelection` are both cleared and one is set again, or
 *   until the grid is connected again.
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
 *   (`with-search`). Frozen `detail: { query }` (`searchTerm` is a deprecated copy); `query` and
 *   the first page are already applied. Programmatic `query` writes do not fire it.
 * @event lr-group-collapse - Fired after a user collapses a client-side group. Frozen detail:
 *   `{ key, columnId, value, rows }`.
 * @event lr-group-expand - Fired after a user expands a client-side group. Frozen detail:
 *   `{ key, columnId, value, rows }`.
 * @event lr-activate - Accepted pager activation, including the current page, with one-based `{ value }`.
 * @event lr-before-page-change - Cancelable pager proposal with one-based `{ page, pageSize, offset }`;
 *   `offset` is `(page - 1) * pageSize`, the first row's zero-based index.
 * @event lr-row-select-request - Cancelable user selection proposal with readonly `{ selectedRowKeys }`,
 *   fired before `lr-row-select`. Vetoing it leaves the selection unchanged and suppresses `lr-row-select`.
 * @event lr-row-expand-request - Cancelable row expansion proposal with `{ row, rowKey, expanded }`
 *   (`key` is a deprecated copy of `rowKey`),
 *   fired before `lr-row-expand` or `lr-row-collapse`. Vetoing it leaves the row unchanged.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart page-summary - The localized range for the current page.
 * @csspart page-input - The compact pager's page-jump input.
 * @event lr-page-change - Fired after a user changes the one-based page or page size, and after a
 *   user sort, filter or search resets a later page to the first. Frozen detail:
 *   `{ page, pageSize, offset }`, where `offset` is `(page - 1) * pageSize`.
 * @event lr-row-collapse - Fired after a user collapses a tree row or row detail with canonical
 *   `rowKey` plus the mirrored `key` compatibility alias.
 * @event lr-row-expand - Fired after a user expands a tree row or row detail with canonical
 *   `rowKey` plus the mirrored `key` compatibility alias.
 * @event lr-row-select - Fired after a user changes selection, and after a client `data` refresh
 *   drops selected keys whose rows are gone, with canonical `selectedRowKeys` plus the mirrored
 *   `selectedKeys` compatibility alias.
 * @event lr-sort-request - Cancelable sort proposal, fired before `sort` commits. Frozen readonly
 *   `detail: { phase: 'request', sort, sortKey, sortDir }`. Vetoing it leaves `sort` unchanged and
 *   suppresses `lr-sort-change`.
 * @event lr-sort-change - Fired after a user changes sorting, unless a preceding `lr-sort-request`
 *   was vetoed. Frozen readonly `detail: { phase: 'commit', sort, sortKey, sortDir }`.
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
 * @csspart paste-limit - Localized notice that a paste over the clipboard limits was refused; the next accepted paste removes it.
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
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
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
    largeDataLimit: LYRA_DEFAULT_largeDataLimit,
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

  static {
    installServerControlSupport();
  }
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = DATA_GRID_IMMUTABLE_EVENTS;
  protected static override readonly identityEventDetailProperties = DATA_GRID_IDENTITY_EVENT_PROPERTIES;
  static override properties = {
    ...viewAccessors('selectedRows'),
  };

  static override styles = [LyraElement.styles, hostDirection, missingNoticeStyles, sizes, srOnly, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    appearance: [
      'frame',
      (value) => (value === 'plain' ? 'plain' : 'card'),
      (value) => (value === 'plain' ? 'plain' : 'outlined'),
    ],
    searchTerm: 'query',
  };

  #frame: LyraFrame = 'card';
  /** Container treatment (`'card'` bounded frame or `'plain'` borderless).
   * @default 'card' */
  @property({ reflect: true, converter: frameConverter })
  get frame(): LyraFrame {
    return this.#frame;
  }
  set frame(value: LyraFrame) {
    const previous = this.#frame;
    const next = frameConverter.normalizeReflected(this, 'frame', value);
    if (previous === next) return;
    this.#frame = next;
    this.requestUpdate('frame', previous);
  }

  #appearance: DataGridAppearance = 'outlined';
  /** Legacy container treatment alias.
   * @deprecated Use `frame` (`'card' | 'plain'`).
   * @default 'outlined' */
  @property({ reflect: true, useDefault: true, noAccessor: true, converter: DATA_GRID_APPEARANCE })
  get appearance(): DataGridAppearance {
    return this.#appearance;
  }
  set appearance(value: DataGridAppearance) {
    const previous = this.#appearance;
    const next = DATA_GRID_APPEARANCE.normalize(value);
    if (previous === next) return;
    this.#appearance = next;
    // Following `frame` writes the old attribute only where the page uses the old name already.
    const follows = (next === 'plain') === (this.#frame === 'plain') && !this.hasAttribute('appearance');
    const options = LyraDataGrid.getPropertyOptions('appearance');
    this.requestUpdate('appearance', previous, follows ? Object.create(options, { reflect: { value: false } }) : options);
  }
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
  readonly #rowPatches = new DataGridRowPatchStore<Row>();

  #materializeRowPatches(): void {
    this.#data = this.#rowPatches.materialize(this.#data);
  }

  /** Clone-owned readonly client rows or current server page. Row identities are preserved.
   * Admission inspects at most maxRows source positions, retaining own data properties only.
   * Set maxRows before assigning data; reassign the source to restore excluded rows.
   * @default [] */
  @property({ attribute: false, noAccessor: true })
  get data(): readonly Row[] {
    this.#materializeRowPatches();
    return this.#data;
  }
  set data(value: readonly Row[]) {
    const assignment = ++this.#dataAssignment;
    const limit = this.#services.rowLimit;
    if (!this.#rowPatches.hasPending && this.#isRebind('data', value, this.#data) && this.#dataAdmissionLimit === limit) return;
    const previous = this.#data;
    this.#rowPatches.clear();
    const { rows, truncated } = admitRows(value, limit);
    if (assignment !== this.#dataAssignment) return;
    this.#dataAdmissionLimit = limit;
    this.model.dataAdmissionTruncated = truncated;
    this.#data = rows;
    this.#dataSourceRows = truncated ? value : undefined;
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
  // numeric-guard-exempt: DataGridServerController clamps filterDebounce with finiteDuration() before scheduling timers.
  @property({ converter: blankNumberConverter(250), attribute: 'filter-debounce' })
  filterDebounce = 250;
  /** Whether the client row projection omitted rows: more than maxRows total rows (roots plus
   *  nested children) or nesting deeper than 64 levels. The `tree-limit` notice renders then. */
  get dataTruncated(): boolean {
    return this.model.sourceProjection().truncated;
  }
  /** Number of rows after client search and filters, before paging. */
  get filteredCount(): number {
    return this.model.processedCount;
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
    const next = snapshotFilterEntries(value);
    if (assignment !== this.#filterAssignment || sameFilterState(previous, next)) return;
    this.#filters = next;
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
  @property({ attribute: 'error-heading', converter: optionalStringConverter }) errorHeading?: string;
  /** Failed-load supporting copy. */
  @property({ attribute: 'error-description', converter: declaredDefaultConverter('') }) errorDescription = '';
  /** Maximum simultaneous sorts; zero is unlimited. */
  @property({ converter: blankNumberConverter(0), attribute: 'max-multi-sort' }) maxMultiSort = 0;
  /** One-based page index. */
  // numeric-guard-exempt: DataGridProjection.safePage clamps page with finiteInteger() before paging or requesting.
  @property({ converter: blankNumberConverter(1), reflect: true }) page = 1;
  /** Number of available pages. */
  get pageCount(): number {
    return this.model.safePageSize ? Math.ceil(this.model.pageItemCount / this.model.safePageSize) : 0;
  }

  /** Shows the localized range and exact item count alongside the page controls. */
  @property({ type: Boolean, attribute: 'pagination-with-summary' }) paginationWithSummary = false;
  /** Layout of the page controls. Compact includes a page-number field. */
  @property({ attribute: 'pagination-format', converter: declaredDefaultConverter('standard') }) paginationFormat: LyraPaginationFormat = 'standard';
  /** Enables open-ended navigation when the server cannot supply a total. */
  @property({ type: Boolean, attribute: 'unknown-total' }) unknownTotal = false;
  /** Whether the server has another page when the total is unknown. */
  @property({ type: Boolean, attribute: 'has-next', reflect: true, converter: trueDefaultBooleanConverter }) hasNext = true;

  /** Rows per page. */
  // numeric-guard-exempt: DataGridProjection.safePageSize clamps pageSize with finiteCount() before slicing or requesting.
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
  /** Controlled global search query. */
  @property({ converter: declaredDefaultConverter('') }) query = '';
  /** Controlled global search term.
   * @deprecated Use `query`. */
  @property({ attribute: false }) searchTerm = '';
  /** Forwarded to the toolbar search and column-filter inputs' native `spellcheck`. Defaults to
   *  `true`, matching the native element; `spellcheck="false"` is parsed as `false`. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  /** Forwarded to the same inputs' native `autocapitalize`. Empty string omits the attribute. */
  @property({ converter: declaredDefaultConverter('') }) override autocapitalize = '';
  private readonly autocorrectHint = new AutocorrectHint(this, '');
  /** Native autocorrection of the same inputs. Unset (`null`) by default, which leaves it to the
   *  browser and reads back as `true`.
   * @default true */
  @property()
  override get autocorrect(): boolean { return this.autocorrectHint.enabled; }
  override set autocorrect(next: boolean | 'on' | 'off' | null) { this.autocorrectHint.set(next); }
  /** @deprecated Use the boolean `autocorrect` property. The `autocorrect` attribute is unchanged.
   * @default '' */
  @property({ attribute: false })
  get autoCorrect(): string { return this.autocorrectHint.text; }
  set autoCorrect(next: string) {
    warnDeprecatedUsage(this, 'property', 'autoCorrect', 'autocorrect');
    this.autocorrectHint.set(next);
  }
  #selectable: DataGridSelectable = 'none';
  /** Row-selection behavior. A bare attribute means `multiple`.
   * @default 'none' */
  @property({ reflect: true, converter: selectableConverter })
  get selectable(): DataGridSelectable {
    return this.#selectable;
  }
  set selectable(value: DataGridSelectable) {
    const previous = this.#selectable;
    const next = normalizeSelectable(value);
    const serialized = next === 'none' ? undefined : next === 'single' ? 'single' : '';
    if (
      next === 'none' ||
      (this.hasAttribute('selectable') &&
        selectableConverter.fromAttribute!(this.getAttribute('selectable')) !== next)
    ) {
      repairReflectedAttribute(this, 'selectable', serialized);
    }
    if (previous === next) return;
    this.#selectable = next;
    this.requestUpdate('selectable', previous);
  }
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
  /** Selected rows, derived from `selectedRowKeys`. Assigning current source rows updates those keys;
   *  at most the first 100,000 own positions of the assigned array are read. */
  get selectedRows(): readonly Row[] {
    return this.#rowPatches.resolveSelectedRows(this.model, this.selectedKeys, () => {
      this.#materializeRowPatches();
    });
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
    const rows = collectAdmittedSelectedRows(
      candidates,
      this.model.allSourceRows,
      this.selectionMode === 'single',
      () => assignment === this.#selectionAssignment,
    );
    if (!rows) return;
    const keys = rows.map((row) => this.model.keyForRow(row));
    if (assignment !== this.#selectionAssignment) return;
    this.#assignSelectedRowKeys(keys, assignment);
  }
  /** Uses server/event-driven loading and skips client processing. */
  @property({ type: Boolean, reflect: true }) server = false;
  /** Density on the shared Lyra size ladder.
   * @default 'm' */
  @property({ reflect: true, converter: DATA_GRID_SIZE })
  size: DataGridSize = 'm';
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
    const next = snapshotSortEntries(value);
    if (assignment !== this.#sortAssignment || sameSortState(previous, next)) return;
    this.#sort = next;
    this.requestUpdate('sort', previous);
  }
  /** Starts new sort cycles descending. */
  @property({ type: Boolean, attribute: 'sort-desc-first' }) sortDescFirst =
    false;
  /** Alternates client row backgrounds. */
  @property({ type: Boolean, reflect: true }) striped = false;
  /** Total server rows; `-1` derives the count from loaded data. */
  // numeric-guard-exempt: DataGridProjection.safeTotal clamps total with finiteCount() before computing page counts and summaries.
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
  private bodyScrollTop = 0;
  /** The body owns horizontal scrolling. Translate its logical offset for the header and footer in
   * either direction. */
  private bodyScrollInlineOffset = 0;
  private viewportHeight = 0;
  private focusedRow = -1;
  @state() private focusedColumn = 0;
  @state() private dragGhost = '';
  @state() private activeResizeColumn: string | undefined;

  @queryEl('[part="body"]') private bodyElement?: HTMLElement;

  #createServices(): GridServices<Row> {
    const host = this;
    return {
      get rawData() { return host.#data; },
      get rowLimit() { return Math.max(1, finiteCount(host.maxRows, DATA_GRID_TREE_NODE_LIMIT, 100_000)); },
      get sortLimit() { return finiteCount(host.maxMultiSort); },
      get effectiveDirection() { return host.effectiveDirection; },
      get effectiveLocale() { return host.effectiveLocale; },
      requestRender: () => {
        this.chromeOnlyPending = false;
        super.requestUpdate();
      },
      requestChromeRender: () => {
        if (!this.isUpdatePending && this.hasUpdated) this.chromeOnlyPending = true;
        super.requestUpdate();
      },
      localize: this.localize.bind(this),
      emit: this.emit.bind(this),
    };
  }

  #createColumnState(): GridColumnState {
    const host = this;
    return {
      get visibility() { return host.columnVisibility; },
      set visibility(value) { host.columnVisibility = value; },
      get pinning() { return host.columnPinning; },
      set pinning(value) { host.columnPinning = value; },
      get widths() { return host.columnWidths; },
      set widths(value) { host.columnWidths = value; },
      get filterId() { return host.activeFilterColumn; },
      set filterId(value) { host.activeFilterColumn = value; },
      get menuId() { return host.activeColumnMenu; },
      set menuId(value) { host.activeColumnMenu = value; },
      get resizeId() { return host.activeResizeColumn; },
      set resizeId(value) { host.activeResizeColumn = value; },
      get dragGhost() { return host.dragGhost; },
      set dragGhost(value) { host.dragGhost = value; },
      get chooserOpen() { return host.columnsMenuOpen; },
      set chooserOpen(value) { host.columnsMenuOpen = value; },
    };
  }

  #createFocus(): GridFocus<Row> {
    const host = this;
    return {
      get row() { return host.focusedRow; },
      set row(value) {
        const previous = host.focusedRow;
        host.focusedRow = value;
        host.requestUpdate('focusedRow', previous);
      },
      setRowSilent: (value) => { host.focusedRow = value; },
      get column() { return host.focusedColumn; },
      set column(value) { host.focusedColumn = value; },
      get editor() { return host.editing.active; },
    };
  }

  // Named Lit updates keep focus and layout changes out of the data refresh path.
  readonly #services = this.#createServices();
  readonly #settings = this.#createColumnState();
  readonly #scrollState = createGridScroll({
    getBody: () => this.bodyElement,
    getTop: () => this.bodyScrollTop,
    setTop: (value) => { this.bodyScrollTop = value; },
    getInlineOffset: () => this.bodyScrollInlineOffset,
    setInlineOffset: (value) => { this.bodyScrollInlineOffset = value; },
    getHeight: () => this.viewportHeight,
    setHeight: (value) => { this.viewportHeight = value; },
    notify: (name, previous) => {
      this.chromeOnlyPending = false;
      super.requestUpdate(name, previous);
    },
  });
  private readonly cursor = this.#createFocus();
  private readonly model = new DataGridProjection(this, this.#services, this.#settings);
  private readonly viewport = new DataGridViewport(this, this.#services, this.#scrollState, this.model);
  private readonly tracks: DataGridColumns<Row> = new DataGridColumns(this, this.#services,
    this.#settings, this.#scrollState, this.cursor, this.model, this.viewport,
  );
  private readonly selection = new DataGridSelectionBridge(this, this.#services, this.model);
  private readonly cells = new DataGridCells(this, this.#services,
    this.#scrollState, this.cursor, this.model, this.viewport, this.tracks, this.selection,
  );
  // @renderController DataGridHeader
  private readonly headerView = new DataGridHeader(this, this.#services,
    this.#settings, this.cursor, this.model, this.viewport, this.tracks, this.selection, this.cells,
    (text) => this.announce(text),
  );
  // @renderController DataGridBody
  private readonly bodyView = new DataGridBody(this, this.#services,
    this.#scrollState, this.cursor, this.model, this.viewport, this.tracks, this.selection, this.cells,
  );
  private readonly clipboard = new DataGridClipboardController(
    this,
    this.#services,
    () => this.#isMounting,
    (text) => this.announce(text),
  );
  private readonly serverLoader = new DataGridServerController(
    this,
    this.#services,
    this.model,
    (text) => this.announce(text),
  );
  // @renderController DataGridEditingBridge
  private readonly editing: DataGridEditingBridge<Row> = new DataGridEditingBridge(
    this,
    this.#services,
    this.model,
    this.tracks,
    this.cells,
    {
      loadModule: () => this.loadEditing(),
      sourceRows: () => (Array.isArray(this.#dataSourceRows) ? this.#dataSourceRows as readonly Row[] : this.#data),
      setData: (rows) => { this.data = rows; },
      focusedRow: () => this.focusedRow,
      focusedColumn: () => this.focusedColumn,
      bodyElement: () => this.bodyElement,
      copyText: (text) => this.clipboard.copyAndReport(text),
      announce: (text) => this.announce(text),
      isMounting: () => this.#isMounting,
      setUserCellRange: (range) => this.#setUserCellRange(range),
    },
  );

  #isMounting = true;
  /** A public keyless refresh also counts when coalesced with an unrelated view-state change. */
  private contentRefreshPending = false;
  /** True only when a lazy control sheet triggered an update on an already-idle grid. */
  private chromeOnlyPending = false;
  private chromeOnlyRender = false;
  /** JAWS with Firefox ignores shadow-root announcements. Use the shared light-DOM sink and keep the
   * shadow mirror aria-hidden. */
  private readonly sink = new AnnouncementSinkController(this, { eager: ['polite'] });

  readonly #shellDeps: DataGridShellDeps<Row> = {
    services: this.#services,
    cursor: this.cursor,
    model: this.model,
    viewport: this.viewport,
    tracks: this.tracks,
    selection: this.selection,
    cells: this.cells,
    headerView: this.headerView,
    bodyView: this.bodyView,
    clipboard: this.clipboard,
    serverLoader: this.serverLoader,
    editing: this.editing,
    liveText: () => this.liveText,
    dragGhost: () => this.dragGhost,
    resetOverlayState: () => {
      this.activeFilterColumn = null;
      this.activeColumnMenu = null;
      this.columnsMenuOpen = false;
      this.dragGhost = '';
    },
    formatLocaleNumber: (value) => this.formatLocaleNumber(value),
    announce: (text) => this.announce(text),
    handleColumnsChange: () => this.handleColumnsChange(),
    hasPendingRowPatches: () => this.#rowPatches.hasPending,
    materializeRowPatches: () => this.#materializeRowPatches(),
    flushInitialSelectedRows: () => {
      if (this.#pendingInitialSelectedRows === undefined) return;
      const pending = this.#pendingInitialSelectedRows;
      this.#pendingInitialSelectedRows = undefined;
      if (pending.assignment === this.#selectionAssignment) {
        this.#resolveSelectedRowsAssignment(pending.candidates, pending.assignment);
      }
    },
    consumeContentRefresh: () => {
      const pending = this.contentRefreshPending;
      this.contentRefreshPending = false;
      return pending;
    },
    consumeChromeOnlyUpdate: () => {
      const pending = this.chromeOnlyPending;
      this.chromeOnlyPending = false;
      return pending;
    },
    setChromeOnlyRender: (value: boolean) => { this.chromeOnlyRender = value; },
    isMounting: () => this.#isMounting,
    markMounted: () => { this.#isMounting = false; },
  };

  override connectedCallback(): void {
    super.connectedCallback();
    connectDataGrid(this, this.#shellDeps, () => {
      this.chromeOnlyPending = false;
      super.requestUpdate();
    });
  }

  override disconnectedCallback(): void {
    disconnectDataGrid(this.#shellDeps);
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    adoptDataGrid(this, this.sink, this.#shellDeps);
  }

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    // These fields use TypeScript private because Lit calls this before super() returns.
    this.chromeOnlyPending = false;
    if (args[0] === undefined) {
      this.contentRefreshPending = true;
      this.editing?.invalidateCutModel();
    }
    super.requestUpdate(...args);
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    if (!shouldUpdateDataGrid(this, changed, this.contentRefreshPending, this.bodyView)) return false;
    return super.shouldUpdate(changed);
  }

  protected override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    reconcileDataGridWillUpdate(this, changed, this.#shellDeps);
  }

  protected override firstUpdated(changed: PropertyValues<this>): void {
    super.firstUpdated(changed);
    if (hostAriaLabel(this) == null && !this.label) {
      devWarnOnce(
        'lyra-data-grid-missing-accessible-name',
        '<lr-data-grid> has no accessible name: set `label` or a host `aria-label`.',
      );
    }
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitDataGridUpdateComplete(
      this,
      super.getUpdateComplete(),
      () => super.getUpdateComplete(),
      this.#shellDeps,
    );
  }

  protected override updated(changed: PropertyValues<this>): void {
    super.updated(changed);
    runDataGridUpdated(this, changed, this.#shellDeps);
  }

  /** Append to the light-DOM sink so identical consecutive announcements are read again. */
  private announce(text: string): void {
    this.sink.announcePolite(text);
    this.liveText = text;
  }

  /** Sizes one column to its rendered header and cell contents. */
  autoSizeColumn(columnId: string): void {
    this.tracks.autoSizeColumn(columnId);
  }

  /** Sizes every visible column to its rendered contents. */
  autoSizeColumns(): void {
    this.tracks.autoSizeColumns();
  }

  /** Collapses every tree, detail, and group row without emitting user events. */
  collapseAllRows(): void {
    this.expandedKeys = [];
  }

  /** Collapses one tree/detail/group key without emitting a user event. */
  collapseRow(key: string | number): void {
    this.expandedKeys = this.expandedKeys.filter(
      (candidate) => !keysEqual(candidate, key),
    );
  }

  /** Copies the loaded selected rows, or all processed rows when nothing is selected, and returns the
   *  row count. With a selection held entirely on other server pages it copies nothing and returns 0.
   *  A non-empty `delimiter` takes precedence over the default selected by `format`. */
  copySelectedRows(options: DataGridCopyOptions = {}): number {
    return copyDataGridRows(this, this.#shellDeps, options);
  }

  /** Expands every expandable row without emitting user events. */
  expandAllRows(): void {
    this.expandedKeys = collectExpandableDataGridKeys(this, this.model);
  }

  /** Expands one tree/detail/group key without emitting a user event. */
  expandRow(key: string | number): void {
    const next = withExpandedDataGridKey(this.expandedKeys, key);
    if (next !== this.expandedKeys) this.expandedKeys = next;
  }

  /** Downloads processed rows as formula-safe delimited text (CSV by default). A `fileName`
   *  without an extension gets `.csv`. A download that cannot start fires `lr-export-error` and
   *  announces the localized `exportFailed` text. */
  exportDataAsCsv(options: DataGridExportOptions = {}): void {
    exportCsvFile(
      this,
      this.#services,
      this.getDataAsCsv(options),
      options,
      (text) => this.announce(text),
    );
  }

  /** Moves focus to the grid's current roving stop. */
  override focus(options: FocusOptions = {}): void {
    if (this.deferFocusUntilRendered(options)) return;
    focusDataGrid(this, this.#shellDeps, options);
  }

  /** Computes facets after every other column filter but before this column's own filter. */
  getColumnFacets(columnId: string): DataGridFacets {
    this.#materializeRowPatches();
    return computeColumnFacets(this, this.model, columnId, this.effectiveLocale);
  }

  /** Returns one column's current pin side. */
  getColumnPin(columnId: string): DataGridPinSide {
    if (this.columnPinning.has(columnId))
      return this.columnPinning.get(columnId) ?? false;
    return this.model.columnIndex.get(columnId)?.column.pinned ?? false;
  }

  /** Returns processed rows as formula-safe delimited text without downloading. */
  getDataAsCsv(options: DataGridCsvOptions = {}): string {
    return formatDelimitedRows(
      this.model,
      this.getProcessedRows(),
      options,
      this.effectiveLocale,
    );
  }

  readonly #processedRowsFor = createInputMemo(freezeSnapshot<Row>);

  /** Returns all filtered and sorted rows before pagination, with each admitted source-row
   * occurrence retained once, matching facets, CSV, and rendered identity. */
  getProcessedRows(): readonly Row[] {
    this.#materializeRowPatches();
    return this.#processedRowsFor(this.model.processedRows);
  }

  /** Returns the current page (or all rows when pagination is off). */
  getVisibleRows(): readonly Row[] {
    this.#materializeRowPatches();
    return this.model.visibleRows();
  }

  /** Patches specific cell values in place in O(k), updating only affected mounted cell DOM nodes
   *  without running a full body template diff when sort, filters, search, grouping, trees, footers
   *  and rich formatters are unaffected. Like inline editing it reaches root data rows only: a patch
   *  for a nested tree row is skipped. Returns the number of applied patches. */
  updateCells(patches: readonly DataGridCellPatch[]): number {
    return this.#rowPatches.updateCells(
      this,
      this.model,
      this.editingCell,
      {
        sourceRows: () => (Array.isArray(this.#dataSourceRows) ? (this.#dataSourceRows as readonly Row[]) : this.#data),
        hasTruncatedSource: this.#dataSourceRows !== undefined,
        patchCellText: (pos, id, text, title, align) => this.bodyView.patchCellText(pos, id, text, title, align),
        materialize: () => this.#materializeRowPatches(),
        setData: (rows) => { this.data = rows; },
        requestRender: () => {
          this.chromeOnlyPending = false;
          super.requestUpdate();
        },
      },
      patches,
    );
  }

  /** Returns a serializable snapshot of the grid view state. */
  getState(): DataGridState {
    return serializeGridState(this, this.model, this.#settings);
  }

  /** Reconciles column order, widths, visibility, and pinning with the current definitions. */
  handleColumnsChange(): void {
    this.tracks.handleColumnsChange();
  }

  /** Applies a requested one-based page and emits `lr-page-change`. */
  handlePageChange(): void {
    this.applyPageChange(this.model.safePage);
  }

  private applyPageChange(value: number | Event): void {
    this.bodyView.applyPageChange(value);
  }

  /** Applies a search-input event or re-evaluates the current search query. */
  handleSearchTermChange(): void {
    this.headerView.applySearchTermChange(this.query ?? '');
  }

  /** Pins or unpins a column without emitting the user-only pin event. Accepts `'left'`/`'right'`
   *  (RTL-relative, not physical -- see `DataGridPinSide`) or their `'start'`/`'end'` aliases. */
  pinColumn(columnId: string, side: DataGridPinSide): void {
    const next = nextPinnedColumnMap(this.model, this.columnPinning, columnId, side);
    if (next) this.columnPinning = next;
  }

  /** Forces the current server request. */
  async reload(): Promise<void> {
    await this.serverLoader.reload();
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
    this.query = '';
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
    applyGridState(this, this.#settings, state);
  }

  /** Reserves visible fixed columns and selection controls, then divides the remaining width
   * proportionally across flexible columns, preserving each column's min/max bounds. */
  sizeColumnsToFit(): void {
    this.tracks.sizeColumnsToFit();
  }

  /** Shows or hides one column without emitting the user-only visibility event. */
  toggleColumn(columnId: string, visible: boolean): void {
    const next = nextVisibleColumnMap(this.model, this.columnVisibility, columnId, visible);
    // The update follows the focused column by id and clamps it; clamping here would hide the move.
    if (next) this.columnVisibility = next;
  }

  /** @internal */
  protected onPageSizeChange(event: Event): void {
    this.bodyView.onPageSizeChange(event);
  }

  // ---- Editing, cell ranges and clipboard (lazy) ----------------------------------------------

  private loadEditing(): Promise<typeof import('./data-grid-editing.js')> {
    return this.editing.loadDefaultModule();
  }

  /** Whether `undo()` has a committed edit batch to revert. */
  get canUndo(): boolean {
    return this.editing.canUndo;
  }

  /** Whether `redo()` has a reverted edit batch to re-apply. */
  get canRedo(): boolean {
    return this.editing.canRedo;
  }

  /** The cell whose inline editor is open, or `null`. */
  get editingCell(): DataGridCellAddress | null {
    return this.editing.editingCell;
  }

  /** Forgets every undo and redo step. */
  clearEditHistory(): void {
    this.editing.clearHistory();
  }

  /** Reverts the last committed edit batch through `lr-cell-edit-request`; returns whether it did.
   *  Like every editing method, it acts once the editing module has loaded: set `editable`, then
   *  `await grid.updateComplete`. Before that it returns `false`. */
  undo(): boolean {
    return this.editing.undo();
  }

  /** Re-applies the last undone edit batch through `lr-cell-edit-request`; returns whether it did. */
  redo(): boolean {
    return this.editing.redo();
  }

  /** Opens the inline editor on a cell; returns whether it opened. */
  startEditing(rowKey: DataGridKey, columnId: string): boolean {
    return this.editing.startEditing(rowKey, columnId);
  }

  /** Closes the inline editor, committing an edited draft unless `cancel` is set; untouched text
   *  commits nothing. Returns `false` when the draft was invalid and the editor stays open. Focus that was in the editor returns to its
   *  cell unless a listener or the caller already moved it elsewhere. */
  stopEditing(options: { readonly cancel?: boolean | undefined } = {}): boolean {
    return this.editing.stopEditing(options.cancel === true);
  }

  /** Pastes spreadsheet TSV at the cell range or active cell; returns the committed cell count. */
  pasteText(text: string): number {
    return this.editing.pasteText(text);
  }

  /** Copies the cell range (or the active cell) as TSV through the asynchronous clipboard and
   *  returns the copied cell count; settles as `lr-copy` or `lr-copy-error`. */
  copySelectedCells(): number {
    return this.editing.copySelectedCells();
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

  protected override render(): TemplateResult {
    return renderDataGridShell(this, this.#shellDeps, this.chromeOnlyRender);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-data-grid': LyraDataGrid;
  }
}
