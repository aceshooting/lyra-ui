import { html, nothing, type TemplateResult } from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { renderDataState } from '../../../internal/data-state-renderer.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { LyraSize } from '../../../internal/variants.js';
import type { TableActions } from './table-actions.js';
import type { TableFilterBarOptions } from './table-filter.js';
import type { TableEditing } from './table-editing.js';
import type { TableNavigation } from './table-navigation.js';
import {
  renderTableEmptyState,
  renderTableGrid,
  renderTableShell,
  renderTableSpinner,
  type TableRenderHost,
  type TableShellHost,
} from './table-render.js';
import type { TableResize } from './table-resize.js';
import {
  isCompactEmptySize,
  type LyraTableEventMap,
  type TableLoadingAppearance,
  type TABLE_OVERRIDE_MESSAGE_KEYS,
} from './table-support.js';
import type { TableRowSlots, TableView } from './table-view.js';

/** Host surface needed to compose the top-level `<lr-table>` template. */
export interface TableHostRenderTarget<T> extends TableRenderHost<T>, TableShellHost {
  readonly rows: readonly T[];
  readonly rowsTruncated: boolean;
  readonly loading: boolean;
  readonly loadingAppearance: TableLoadingAppearance;
  error: boolean;
  readonly errorHeading?: string;
  readonly errorDescription: string;
  readonly emptyHeading?: string;
  readonly emptyDescription: string;
  readonly emptySize?: LyraSize;
  readonly emptyColumnsHeading?: string;
  readonly emptyColumnsDescription: string;
  readonly filterLabel?: string;
  readonly filterPlaceholder?: string;
  readonly revealColumnsLabel?: string;
  readonly columnsHideLabel?: string;
  readonly moreLabel?: string;
  readonly loadingMoreLabel?: string;
}

/** Collaborators and derived values passed from `LyraTable.render()` to `renderTableHost()`. */
export interface TableHostRenderDeps<T, K extends string | number> {
  readonly view: TableView<T>;
  readonly rowSlots: TableRowSlots;
  readonly navigation: TableNavigation<T>;
  readonly editing: TableEditing<T>;
  readonly resize: TableResize<T>;
  readonly actions: TableActions<T, K>;
  readonly captionId: string;
  readonly hostAccessibleLabel: string | null;
  readonly selectedKeys: ReadonlySet<string | number>;
  readonly expandedKeys: ReadonlySet<string | number>;
  readonly editingCell: { rowKey: string; columnKey: string } | null;
  readonly stacked: boolean;
  readonly effectiveLayout: 'auto' | 'fixed';
  readonly effectiveSkeletonRows: number;
  readonly retainsRowsDuringLoad: boolean;
  readonly rowDomReusable: () => boolean;
  readonly priorityToggleAvailable: boolean;
  readonly pageCount: number;
  readonly serverUnknownTotal: boolean;
  readonly pageSizeSelectorNeeded: boolean;
  readonly normalizedPageSize: number;
  readonly matchingTotalItems: number;
  readonly localizedOverride: (key: keyof typeof TABLE_OVERRIDE_MESSAGE_KEYS, override: string | undefined) => string;
  readonly emit: LyraElement<LyraTableEventMap<T, K>>['emit'];
  readonly localize: LyraElement<LyraTableEventMap<T, K>>['localize'];
  readonly effectiveLocale: string;
  readonly formatLocaleNumber: (value: number) => string;
  readonly loadingText: () => string;
  readonly loadingMoreText: () => string;
  readonly renderFilterBar?: (options: TableFilterBarOptions) => TemplateResult;
  readonly controlsReady: boolean;
}

const BLOCK_REFRESHING_ROW_EVENT: EventListenerObject & { readonly capture: true } = {
  capture: true,
  handleEvent(event: Event): void {
    event.preventDefault();
    event.stopImmediatePropagation();
  },
};

function emptyCompactFor(size: LyraSize | undefined, branchDefault: boolean): boolean {
  return size === undefined ? branchDefault : isCompactEmptySize(size);
}

function renderErrorContent<T, K extends string | number>(
  host: TableHostRenderTarget<T>,
  deps: TableHostRenderDeps<T, K>,
  compactDefault: boolean,
): unknown {
  return renderDataState(
    host as unknown as LyraElement<LyraTableEventMap<T, K>>,
    {
      loading: false,
      error: true,
      empty: false,
      errorHeading: deps.localizedOverride('tableLoadFailed', host.errorHeading),
      errorDescription: host.errorDescription,
      compact: emptyCompactFor(host.emptySize, compactDefault),
      onRetry: () => {
        host.error = false;
      },
      emitRetryRequest: (detail, init: { cancelable: true }) => deps.emit('lr-retry-request', detail, init),
    },
    'error',
    'lr-retry-request',
  );
}

/** Dispatches `<lr-table>` loading, error, empty, grid and shell states. */
export function renderTableHost<T, K extends string | number>(
  host: TableHostRenderTarget<T>,
  deps: TableHostRenderDeps<T, K>,
): TemplateResult {
  const skeletonLoading = host.loading && host.loadingAppearance === 'skeleton' && host.columns.length > 0;
  const refreshing = deps.retainsRowsDuringLoad;
  if (host.loading && !skeletonLoading && !refreshing) {
    return renderTableSpinner(deps.loadingText(), host.strings);
  }
  if (host.error && host.columns.length === 0) {
    return html`${renderErrorContent(host, deps, false)}`;
  }
  if (host.columns.length === 0) {
    return renderTableEmptyState(
      emptyCompactFor(host.emptySize, false),
      deps.localizedOverride('noColumns', host.emptyColumnsHeading),
      host.emptyColumnsDescription,
      false,
    );
  }
  const gridAriaLabel = deps.hostAccessibleLabel === '' ? '' : normalizeLabel(deps.hostAccessibleLabel) ?? nothing;
  if (!skeletonLoading && !host.error && deps.view.canonicalRowEntries().length === 0 && !host.filterable) {
    return renderTableEmptyState(
      emptyCompactFor(host.emptySize, false),
      deps.localizedOverride('noData', host.emptyHeading),
      host.emptyDescription,
      true,
    );
  }

  const focusedCol = deps.navigation.focusedColKey(deps.navigation.displayedColumnKeys());
  const focusedRow = deps.navigation.focusedRowKey();
  const hasColumnWidths = host.columns.some((col) => col.width || deps.resize.widths.has(col.key));
  const renderedEntries = deps.view.renderedEntries();
  const hasPagination = skeletonLoading || deps.pageCount > 1 || deps.serverUnknownTotal || deps.pageSizeSelectorNeeded;
  const renderErrorRow = (colspan: number): TemplateResult =>
    html`<tr part="error-row" role="row"
      ><td part="error-cell" role="gridcell" colspan=${colspan}>${renderErrorContent(host, deps, true)}</td></tr
    >`;

  const tableContent =
    renderedEntries.length === 0 && !skeletonLoading && !host.error
      ? renderTableEmptyState(
          emptyCompactFor(host.emptySize, true),
          deps.view.canonicalRowEntries().length > 0
            ? deps.localizedOverride('noMatches', host.emptyHeading)
            : deps.localizedOverride('noData', host.emptyHeading),
          host.emptyDescription,
          true,
        )
      : renderTableGrid(host, {
          view: deps.view,
          locale: deps.effectiveLocale,
          localize: (key, fallback, values) => deps.localize(key, fallback, values),
          captionId: deps.captionId,
          gridAriaLabel,
          selectedKeys: deps.selectedKeys,
          expandedKeys: deps.expandedKeys,
          stacked: deps.stacked,
          effectiveLayout: deps.effectiveLayout,
          hasColumnWidths,
          skeletonLoading,
          effectiveSkeletonRows: deps.effectiveSkeletonRows,
          refreshing,
          focusedCol,
          focusedRow,
          editingCell: deps.editingCell,
          renderedEntries,
          rowSlots: skeletonLoading || (host.error && !refreshing)
            ? deps.rowSlots.clear()
            : deps.rowSlots.assign(renderedEntries, deps.selectedKeys, deps.expandedKeys, deps.rowDomReusable),
          blockRefreshingRowEvent: BLOCK_REFRESHING_ROW_EVENT,
          onTableClick: deps.navigation.onClick,
          onTableKeyDown: deps.navigation.onKeyDown,
          onTableDoubleClick: deps.editing.onTableDoubleClick,
          onTableFocusIn: deps.editing.onFocusIn,
          onExpandToggleClick: deps.actions.onExpandToggleClick,
          renderedColumnWidth: (col) => deps.resize.renderedColumnWidth(col),
          renderEditSizer: (col) => deps.editing.renderSizer(col),
          renderResizeHandle: (col) => deps.resize.renderHandle(col),
          renderEditor: (row, col, rowKey, alwaysOn, errorId, rowName) =>
            deps.editing.renderEditor(row, col, rowKey, alwaysOn, errorId, rowName),
          renderErrorRow,
          controlsReady: deps.controlsReady,
        });

  return renderTableShell(host, {
    stacked: deps.stacked,
    skeletonLoading,
    refreshing,
    loadingText: deps.loadingText,
    filterLabel: () => deps.localizedOverride('tableFilterLabel', host.filterLabel),
    filterPlaceholder: () => deps.localizedOverride('tableFilterPlaceholder', host.filterPlaceholder),
    clearLabel: () => deps.localize('clear'),
    tableContent,
    rowLimitText: host.rowsTruncated
      ? deps.localize('tableRowLimit', undefined, {
          count: deps.formatLocaleNumber(host.rows.length),
          pluralCount: host.rows.length,
        })
      : undefined,
    showRevealColumns: deps.priorityToggleAvailable,
    revealTitle: () => (host.priorityColumnsVisible
      ? deps.localizedOverride('showFewerColumns', host.columnsHideLabel)
      : deps.localizedOverride('showAllColumns', host.revealColumnsLabel)),
    revealLabel: () => deps.localize('tableAdditionalColumns'),
    moreLabel: () => (host.loadingMore ? deps.loadingMoreText() : deps.localizedOverride('loadMore', host.moreLabel)),
    hasPagination,
    pageSize: deps.normalizedPageSize,
    paginationTotal: deps.serverUnknownTotal ? -1 : deps.matchingTotalItems,
    onFilterInput: deps.actions.onFilterInput,
    onClearFilter: deps.actions.onClearFilter,
    stopOwnedEvent: deps.editing.stopOwnedEvent,
    relayEditorFocusEvent: deps.editing.relayEditorFocusEvent,
    onToggleColumns: deps.actions.toggleColumns,
    onLoadMore: deps.actions.onLoadMore,
    onPaginationRequest: deps.actions.onPaginationRequest,
    onPaginationChange: deps.actions.onPaginationChange,
    onPageSizeRequest: deps.actions.onPageSizeRequest,
    onPageSizeChange: deps.actions.onPageSizeChange,
    renderFilterBar: deps.renderFilterBar,
    controlsReady: deps.controlsReady,
  });
}
