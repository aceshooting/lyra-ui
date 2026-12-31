import { html, noChange, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { renderMissingNotice } from '../../../internal/missing-notice.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { styleMap } from '../../../internal/style-map.js';
import type { DataGridBody } from './data-grid-body.js';
import type { DataGridCells } from './data-grid-cells.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type { DataGridEditingBridge } from './data-grid-editing-bridge.js';
import type { DataGridHeader } from './data-grid-header.js';
import type { DataGridClipboardController, DataGridSelectionBridge } from './data-grid-io.js';
import { formatDelimitedRows } from './data-grid-io.js';
import type { DataGridCopyOptions, DataGridKey, DataGridPinSide } from './data-grid-types.js';
import { arrayHasKey } from './data-grid-support.js';
import type { DataGridProjection, GridFocus, GridHost, GridServices } from './data-grid-projection.js';
import type { AnnouncementSinkController } from '../../../internal/announcer.js';
import type { DataGridServerController } from './data-grid-server.js';
import type { DataGridViewport } from './data-grid-viewport.js';

/** Only grids opting into the columns menu render, and so register, its dropdown, items and trigger. */
const DATA_GRID_MENU_CHILDREN = {
  dropdown: () => import('../../lr-dropdown.js'),
  'dropdown-item': () => import('../../lr-dropdown-item.js'),
  button: () => import('../../lr-button.js'),
};

const PATCH_FLUSH_PROPERTIES = [
  'sort',
  'filters',
  'query',
  'searchTerm',
  'groupBy',
  'childRows',
  'columns',
  'rowKey',
  'maxRows',
  'paginate',
  'page',
  'pageSize',
] as const;

const PAGE_CLAMP_PROPERTIES = [
  'data',
  'filters',
  'query',
  'searchTerm',
  'groupBy',
  'unknownTotal',
  'pageSize',
  'total',
  'server',
  'dataSource',
] as const;

/** Host surface needed by the `<lr-data-grid>` shell and lifecycle coordinator. */
export interface DataGridShellHost<Row> extends GridHost<Row> {
  readonly label: string | null;
  readonly striped: boolean;
  readonly cellSelection: boolean;
  readonly hasUpdated: boolean;
}

/** Collaborators orchestrated across `<lr-data-grid>` lifecycle hooks and top-level render. */
export interface DataGridShellDeps<Row> {
  readonly services: GridServices<Row>;
  readonly cursor: GridFocus<Row>;
  readonly model: DataGridProjection<Row>;
  readonly viewport: DataGridViewport<Row>;
  readonly tracks: DataGridColumns<Row>;
  readonly selection: DataGridSelectionBridge<Row>;
  readonly cells: DataGridCells<Row>;
  readonly headerView: DataGridHeader<Row>;
  readonly bodyView: DataGridBody<Row>;
  readonly clipboard: DataGridClipboardController<Row>;
  readonly serverLoader: DataGridServerController<Row>;
  readonly editing: DataGridEditingBridge<Row>;
  readonly liveText: () => string;
  readonly dragGhost: () => string;
  readonly resetOverlayState: () => void;
  readonly formatLocaleNumber: (value: number) => string;
  readonly announce: (text: string) => void;
  readonly handleColumnsChange: () => void;
  readonly hasPendingRowPatches: () => boolean;
  readonly materializeRowPatches: () => void;
  readonly flushInitialSelectedRows: () => void;
  readonly consumeContentRefresh: () => boolean;
  readonly consumeChromeOnlyUpdate: () => boolean;
  readonly setChromeOnlyRender: (value: boolean) => void;
  readonly isMounting: () => boolean;
  readonly markMounted: () => void;
}

function isSelectionOnlyChange(changed: PropertyValues): boolean {
  if (changed.size === 0) return false;
  for (const key of changed.keys()) {
    if (key !== 'selectedRowKeys' && key !== 'selectedKeys') return false;
  }
  return true;
}

/** Fast-paths pure `striped` toggles and flat in-place selection updates without a full render. */
export function shouldUpdateDataGrid<Row>(
  host: DataGridShellHost<Row>,
  changed: PropertyValues,
  contentRefreshPending: boolean,
  bodyView: DataGridBody<Row>,
): boolean {
  if (host.hasUpdated && !contentRefreshPending) {
    if (changed.size === 1 && changed.has('striped')) {
      host.toggleAttribute('striped', Boolean(host.striped));
      return false;
    }
    if (
      host.selectionMode !== 'none' &&
      !host.childRows &&
      !host.groupBy &&
      !host.error &&
      !host.loading &&
      isSelectionOnlyChange(changed) &&
      bodyView.patchSelectionInPlace()
    ) {
      return false;
    }
  }
  return true;
}

/** Ensures all lazily loaded internal controller chunks are started for the current host flags. */
function ensureDataGridLazyChunks<Row>(deps: Pick<DataGridShellDeps<Row>, 'bodyView' | 'tracks' | 'headerView' | 'selection'>): void {
  deps.bodyView.ensureChunks();
  deps.tracks.ensureGestures();
  deps.headerView.ensurePanels();
  deps.selection.ensure();
}

/** Runs the `<lr-data-grid>` pre-render reconciliation pipeline. */
export function reconcileDataGridWillUpdate<Row>(
  host: DataGridShellHost<Row>,
  changed: PropertyValues,
  deps: DataGridShellDeps<Row>,
): void {
  const contentRefresh = deps.consumeContentRefresh();
  const chromeOnly =
    deps.consumeChromeOnlyUpdate() && host.hasUpdated && changed.size === 0 && !contentRefresh;
  deps.setChromeOnlyRender(chromeOnly);
  if (deps.hasPendingRowPatches() && (contentRefresh || PATCH_FLUSH_PROPERTIES.some((key) => changed.has(key)))) {
    deps.materializeRowPatches();
  }
  ensureDataGridLazyChunks(deps);

  if (changed.has('columns')) deps.model.pruneFooters();
  deps.viewport.beginRender(contentRefresh);
  if (contentRefresh) {
    deps.model.epoch += 1;
  }
  if (host.hasUpdated && changed.has('loading') && host.loading) {
    deps.announce(deps.services.localize('loading'));
  }
  deps.serverLoader.reconcileBeforeUpdate(changed);
  deps.tracks.reconcileGestures(changed);
  if (changed.has('columns')) deps.handleColumnsChange();
  deps.headerView.reconcilePanels();
  deps.viewport.reconcileRowMeasurementCache(changed, contentRefresh, deps.bodyView.holdLit);

  if (!host.hasUpdated) deps.flushInitialSelectedRows();

  deps.selection.reconcile(changed);

  if (host.paginate && PAGE_CLAMP_PROPERTIES.some((key) => changed.has(key))) {
    host.page = deps.model.safePage;
  }

  deps.serverLoader.reconcileMatchCount(changed, Boolean(deps.cells.renderedDisplayVersion));
  deps.cells.followRovingCell();
  deps.editing.reconcile();

  // Always retain one roving tab stop, falling back to the header when a load fails.
  deps.cursor.row = host.error && !host.loading ? -1 : finiteInteger(
    deps.cursor.row,
    -1,
    -1,
    Math.max(-1, deps.model.displayCount - 1),
  );
  deps.cursor.column = finiteInteger(
    deps.cursor.column,
    0,
    0,
    Math.max(0, deps.model.visibleColumns.length - 1),
  );
  deps.cells.keepTabStopMounted();
}

/** Runs the `<lr-data-grid>` post-render synchronization pipeline. */
export function runDataGridUpdated<Row>(
  host: DataGridShellHost<Row>,
  changed: PropertyValues,
  deps: DataGridShellDeps<Row>,
): void {
  if (host.withColumnsMenu) ensureLazyChildren(host, DATA_GRID_MENU_CHILDREN, true);
  if (host.paginate || host.error) ensureLazyChildren(host, 'data-grid', true);
  ensureDataGridLazyChunks(deps);
  deps.cells.recordRender();
  deps.headerView.syncManagedOverlay();
  deps.serverLoader.afterUpdate(changed);
  deps.viewport.syncBodyWidthAfterUpdate(changed);
  deps.bodyView.syncFastPool(deps.cells.rowToKeep);
  deps.cells.restoreFocus();
  deps.editing.afterUpdate();
  deps.tracks.syncWidths();
  deps.tracks.syncResizeHandleValues(changed, deps.isMounting());
  deps.viewport.finishRender();
  deps.markMounted();
}

/** Connects scroll fast-paths, resumes observers after reconnect, and wakes server/editing loaders. */
export function connectDataGrid<Row>(
  host: DataGridShellHost<Row>,
  deps: DataGridShellDeps<Row>,
  requestUpdate: () => void,
): void {
  deps.viewport.onFastScroll = () => {
    deps.cells.keepTabStopMounted();
    return deps.bodyView.syncFastPoolOnScroll();
  };
  deps.viewport.onInlineScroll = () => deps.tracks.syncInlineScrollTranslation();
  deps.tracks.onInlineFastPool = () => { deps.bodyView.syncFastPoolOnScroll(); };
  // Reconnect can reuse rendered rows without a Lit update. Rebind the observer in the new realm here.
  if (host.hasUpdated) {
    deps.bodyView.resume();
    deps.viewport.resume();
    deps.headerView.closeColumnsMenu();
    // Without an update either: code that could not be loaded before gets another try.
    ensureDataGridLazyChunks(deps);
  }
  deps.serverLoader.connect();
  // The next update loads the editing module, or re-attaches its listeners after a move.
  if (host.hasUpdated && deps.editing.enabled) requestUpdate();
}

/** Rebinds realm-owned styles, observers, and pools when the grid is adopted into another document. */
export function adoptDataGrid<Row>(
  host: DataGridShellHost<Row>,
  sink: AnnouncementSinkController,
  deps: DataGridShellDeps<Row>,
): void {
  sink.adopted();
  deps.editing.adoptStyles();
  deps.bodyView.adoptStyles();
  deps.headerView.adoptStyles();
  deps.clipboard.invalidate();
  deps.viewport.detach();
  deps.bodyView.detach();
  if (host.isConnected && host.hasUpdated) {
    deps.bodyView.resume();
    deps.viewport.resume();
  }
}

/** Moves focus to the grid's current roving header or body cell stop. */
export function focusDataGrid<Row>(
  host: DataGridShellHost<Row>,
  deps: Pick<DataGridShellDeps<Row>, 'cursor' | 'model'>,
  options: FocusOptions,
): void {
  const row = deps.cursor.row;
  const focusedColumn = deps.cursor.column;
  // A group row renders one spanning cell at column 0, whichever column the roving stop left.
  const column = deps.model.displayItemAt(row)?.kind === 'group' ? 0 : focusedColumn;
  const selector =
    row < 0
      ? `[role="columnheader"][data-column-position="${focusedColumn}"]`
      : `[role="gridcell"][data-row-position="${row}"][data-column-position="${column}"]`;
  host.renderRoot?.querySelector<HTMLElement>(selector)?.focus(options);
}

/** Copies the loaded selected rows, or all processed rows when nothing is selected, and returns the row count. */
export function copyDataGridRows<Row>(
  host: DataGridShellHost<Row>,
  deps: Pick<DataGridShellDeps<Row>, 'services' | 'model' | 'clipboard'>,
  options: DataGridCopyOptions,
): number {
  const selected = host.selectedRowKeys.length > 0;
  const rowsToCopy = selected ? host.selectedRows : host.getProcessedRows();
  if (selected && rowsToCopy.length === 0) return 0;
  const format = options.format ?? 'tsv';
  const text = formatDelimitedRows(
    deps.model,
    rowsToCopy,
    {
      ...options,
      delimiter: options.delimiter || (format === 'csv' ? ',' : '\t'),
    },
    deps.services.effectiveLocale,
  );
  void deps.clipboard.copyAndReport(text);
  return rowsToCopy.length;
}

/** Collects every expandable tree, detail, and group key for `expandAllRows()`. */
export function collectExpandableDataGridKeys<Row>(
  host: DataGridShellHost<Row>,
  model: DataGridProjection<Row>,
): DataGridKey[] {
  const keys: DataGridKey[] = [];
  for (const row of model.allSourceRows) {
    if (model.childrenFor(row).length > 0 || host.rowDetail) {
      keys.push(model.keyForRow(row));
    }
  }
  model.appendGroupKeys(keys);
  return keys;
}

/** Appends a single row/group key when not already expanded. */
export function withExpandedDataGridKey(
  current: readonly DataGridKey[],
  key: DataGridKey,
): readonly DataGridKey[] {
  return arrayHasKey(current, key) ? current : [...current, key];
}

/** Returns an updated column-pinning map when `columnId` exists, or `undefined` otherwise. */
export function nextPinnedColumnMap<Row>(
  model: DataGridProjection<Row>,
  current: ReadonlyMap<string, DataGridPinSide>,
  columnId: string,
  side: DataGridPinSide,
): Map<string, DataGridPinSide> | undefined {
  if (!model.orderedColumns.some(({ id }) => id === columnId)) return undefined;
  return new Map(current).set(columnId, side);
}

/** Returns an updated column-visibility map when `columnId` exists, or `undefined` otherwise. */
export function nextVisibleColumnMap<Row>(
  model: DataGridProjection<Row>,
  current: ReadonlyMap<string, boolean>,
  columnId: string,
  visible: boolean,
): Map<string, boolean> | undefined {
  if (!model.orderedColumns.some(({ id }) => id === columnId)) return undefined;
  return new Map(current).set(columnId, visible);
}

/** Tears down overlays, async loaders, pools, and cached projections on disconnect. */
export function disconnectDataGrid<Row>(deps: DataGridShellDeps<Row>): void {
  deps.cells.focusCellGeneration += 1;
  deps.clipboard.invalidate();
  deps.headerView.disconnect();
  deps.serverLoader.disconnect();
  deps.tracks.disconnect();
  deps.selection.disconnect();
  deps.resetOverlayState();
  deps.editing.disconnect();
  deps.tracks.dragSession = undefined;
  deps.viewport.pendingVirtualScroll = undefined;
  deps.viewport.detach();
  deps.bodyView.detach();
  deps.cells.detach();
  // The projection that shows them goes with the caches.
  deps.materializeRowPatches();
  deps.model.clearCaches();
}

/** Awaits Lit's update promise plus any lazy sub-tags and lazily loaded controller chunks. */
export async function awaitDataGridUpdateComplete<Row>(
  host: DataGridShellHost<Row>,
  baseUpdate: Promise<boolean>,
  nextUpdate: () => Promise<boolean>,
  deps: Pick<DataGridShellDeps<Row>, 'editing' | 'bodyView' | 'headerView' | 'tracks' | 'selection'>,
): Promise<boolean> {
  let result = await awaitLazyChildren(host, baseUpdate);
  for (;;) {
    const pending = [
      deps.editing.pendingLoad,
      ...deps.bodyView.pendingLoads,
      deps.headerView.pendingOverlayLoad,
      deps.headerView.pendingPanelsLoad,
      deps.headerView.pendingToolbarLoad,
      deps.tracks.pendingGesturesLoad,
      deps.selection.pendingLoad,
    ].filter((load): load is Promise<void> => load !== undefined);
    if (pending.length === 0) break;
    await Promise.all(pending);
    // The parts just loaded can contain children that register on demand.
    result = await awaitLazyChildren(host, nextUpdate());
  }
  return result;
}

/** Renders the top-level `<lr-data-grid>` frame, table, scroll body, overlays, pager, and live mirror. */
export function renderDataGridShell<Row>(
  host: DataGridShellHost<Row>,
  deps: DataGridShellDeps<Row>,
  chromeOnly: boolean,
): TemplateResult {
  const accessibleName = hostAriaLabel(host) ?? (host.label || undefined);
  const displayCount = deps.model.displayCount;
  const detailCount = host.rowDetail
    ? (deps.viewport.detailRowOffsets(deps.model.displayItems)[displayCount] ?? 0)
    : 0;
  // The header is row one and the footer, when present, the last row.
  const rowCount = Math.max(1, displayCount + detailCount) + 1 + (deps.bodyView.hasFooter ? 1 : 0);
  const columnCount = deps.model.ariaColumnCount;
  const role = deps.bodyView.isTreeGrid ? 'treegrid' : 'grid';
  const treeProjection = deps.model.sourceProjection();
  const dragGhost = deps.dragGhost();
  return html`
    <div
      part="data-grid"
      @dragover=${(event: DragEvent) => {
        if (deps.tracks.dragSession) deps.tracks.positionDragGhost(event.clientX, event.clientY);
      }}
    >
      ${deps.headerView.renderToolbar()}
      <div
        part="table"
        style=${styleMap({
          '--data-grid-columns': deps.tracks.gridTemplate,
          '--data-grid-min-inline-size': deps.tracks.gridMinInlineSize,
        })}
        role=${role}
        aria-label=${accessibleName ?? nothing}
        aria-multiselectable=${host.cellSelection && host.selectionMode !== 'single'
          ? 'true'
          : deps.model.selectionEnabled
            ? host.selectionMode === 'multiple'
              ? 'true'
              : 'false'
            : nothing}
        aria-busy=${host.loading ? 'true' : 'false'}
        aria-rowcount=${rowCount}
        aria-colcount=${columnCount}
        data-tree-truncated=${treeProjection.truncated && host.childRows ? 'true' : nothing}
      >
        ${chromeOnly ? noChange : deps.headerView.renderHeader()}
        <div
          part="body"
          class=${deps.model.visibleColumns.length > 50 && displayCount > 0 && (!host.error || host.loading)
            ? 'column-windowed'
            : nothing}
          role="rowgroup"
          tabindex="-1"
          @scroll=${deps.viewport.onBodyScroll}
          @pointerdown=${deps.bodyView.onBodyPointerDown}
          @focusin=${deps.cells.onBodyCellEvent}
          @click=${deps.cells.onBodyCellEvent}
          @contextmenu=${deps.cells.onBodyCellEvent}
          @keydown=${deps.cells.onBodyCellEvent}
        >
          ${chromeOnly ? noChange : deps.bodyView.renderBodyContent()}
        </div>
        ${chromeOnly ? noChange : deps.bodyView.renderFooter(rowCount)}
      </div>
      ${treeProjection.truncated && host.childRows
        ? html`<div part="tree-limit">
            ${deps.services.localize('dataGridTreeLimitReached')}
          </div>`
        : nothing}
      ${treeProjection.truncated && !host.childRows
        ? html`<div part="row-limit">
            ${deps.services.localize('dataGridRowLimit', undefined, {
              count: deps.formatLocaleNumber(deps.services.rowLimit),
              pluralCount: deps.services.rowLimit,
            })}
          </div>`
        : nothing}
      ${deps.editing.pasteNotice ? html`<div part="paste-limit">${deps.editing.pasteNotice}</div>` : nothing}
      ${host.loading
        ? html`
            <div part="loading-overlay">
              <slot name="loading">${deps.services.localize('loading')}</slot>
            </div>
          `
        : nothing}
      ${renderMissingNotice(host)}${deps.bodyView.renderPager()}
      <div part="live-region" class="sr-only" aria-hidden="true">${deps.liveText()}</div>
      ${deps.model.selectionEnabled
        ? html`<span id="select-row-label" hidden>${deps.services.localize('select')}</span>`
        : nothing}
      ${dragGhost
        ? html`<div part="drag-ghost">${dragGhost}</div>`
        : nothing}
    </div>
  `;
}
