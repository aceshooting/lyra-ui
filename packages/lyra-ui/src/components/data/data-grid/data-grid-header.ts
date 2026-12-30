import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { chevronIcon, searchIcon } from '../../../internal/icons.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import type { DataGridColumn, DataGridFilter } from './data-grid-types.js';
import { DataGridLazyPart } from './data-grid-lazy-part.js';
import { DataGridLazySheet, GRID_CONTROL_SHEETS } from './data-grid-lazy-sheet.js';
import { renderDataGridToolbar } from './data-grid-toolbar.js';
import { valueControl, checkableControl, normalizePinSide } from './data-grid-support.js';
import type { GridHost, DataGridProjection, GridServices, GridFocus, GridColumnState } from './data-grid-projection.js';
import type { DataGridViewport } from './data-grid-viewport.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type { DataGridSelectionAccess } from './data-grid-io.js';
import type { DataGridCells } from './data-grid-cells.js';
import type { HeaderOverlayController, HeaderPanelUtils } from './data-grid-header-panels.js';

type HeaderPanelsModule = typeof import('./data-grid-header-panels.js');

const HEADER_PANEL_UTILS: HeaderPanelUtils = Object.freeze({
  html,
  nothing,
  live,
  liveBooleanProperty,
  stopChildEvent,
  checkableControl,
});

/** Header and toolbar controls, loading search, filter, menu and overlay panels on demand. */
export class DataGridHeader<Row> {
  constructor(
    readonly host: GridHost<Row>,
    readonly services: GridServices<Row>,
    readonly settings: GridColumnState,
    readonly cursor: GridFocus<Row>,
    readonly model: DataGridProjection<Row>,
    private readonly viewport: DataGridViewport<Row>,
    readonly tracks: DataGridColumns<Row>,
    private readonly selection: DataGridSelectionAccess<Row>,
    readonly cells: DataGridCells<Row>,
    private readonly announce: (text: string) => void,
    private readonly loadPanels = (): Promise<HeaderPanelsModule> => import('./data-grid-header-panels.js'),
  ) {
    this.#toolbarSheet = new DataGridLazySheet(host, GRID_CONTROL_SHEETS.toolbar, () => this.#needsToolbar, () => services.requestRender());
  }

  #panels?: HeaderPanelsModule;
  #overlayController?: HeaderOverlayController<Row>;
  /** The code of the column menus, the columns menu and the filter panels. */
  readonly #panelsPart = new DataGridLazyPart<HeaderPanelsModule>({
    load: () => this.loadPanels(),
    connected: () => this.host.isConnected,
    features: () => [this.host.withColumnsMenu, this.host.withColumnMenu, this.#hasFilterableColumns],
    inUse: () => this.#panelOpen,
    arrived: (panels) => {
      this.#panels = panels;
      this.#overlayController ??= new panels.HeaderOverlayController<Row>(this);
      if (this.host.isConnected && this.#needsPanels) {
        panels.adoptHeaderPanelStyles(this.host);
        this.services.requestRender();
      }
    },
    missing: (retrying) => { if (!retrying) this.dismissUnavailablePanel(); },
  });
  readonly #toolbarSheet: DataGridLazySheet;

  get pendingPanelsLoad(): Promise<void> | undefined {
    return this.#panelsPart.pending;
  }

  get pendingToolbarLoad(): Promise<void> | undefined {
    return this.#toolbarSheet.pending;
  }

  get pendingOverlayLoad(): Promise<void> | undefined {
    return this.#overlayController?.pendingOverlayLoad;
  }

  get #needsToolbar(): boolean {
    return Boolean(this.host.withSearch || this.host.withColumnsMenu);
  }

  get #needsPanels(): boolean {
    return this.host.withColumnsMenu || this.host.withColumnMenu || this.#panelOpen || this.#hasFilterableColumns;
  }

  get #panelOpen(): boolean {
    return this.settings.filterId !== null || this.settings.menuId !== null;
  }

  get #hasFilterableColumns(): boolean {
    return this.model.memoize('hasFilterableColumns', [this.model.visibleColumns], () =>
      this.model.visibleColumns.some(({ column }) => column.filterable === true),
    );
  }

  /** Re-adopts loaded toolbar and header-panel sheets (including after cross-document adoption). */
  adoptStyles(): void {
    this.#toolbarSheet.adopt();
    if (this.#needsPanels && this.#panels) {
      this.#panels.adoptHeaderPanelStyles(this.host);
    }
  }

  /** Lazily loads toolbar styles, column/columns menu, filter-panel templates and overlay routing. */
  ensurePanels(requested = false): void {
    this.#toolbarSheet.ensure();
    if (this.#panels && this.#needsPanels && this.host.isConnected) this.#panels.adoptHeaderPanelStyles(this.host);
    this.#panelsPart.ensure(requested);
  }

  /** A reconnected grid asks for code that could not be loaded. */
  disconnect(): void {
    this.releaseOverlay();
    this.closeColumnsMenu();
    this.#panelsPart.renew();
    this.#toolbarSheet.disconnect();
  }

  /** Closes a panel whose code could not be loaded and says so. Its button tries again. */
  dismissUnavailablePanel(): void {
    if (this.settings.filterId === null && this.settings.menuId === null) return;
    this.settings.filterId = null;
    this.settings.menuId = null;
    if (this.host.isConnected) this.announce(this.services.localize('agentQuestionFormLoadFailed'));
  }

  syncManagedOverlay(): void {
    this.#overlayController?.syncManagedOverlay();
  }

  /** Closes the composed all-columns dropdown outright across disconnects and reconnects. */
  closeColumnsMenu(): void {
    const menu = this.host.renderRoot?.querySelector<HTMLElement & { open: boolean }>(
      '[part="columns-menu"]',
    );
    if (menu?.open) menu.open = false;
  }

  /** Mirror the dropdown's own open decision and close competing panels. */
  openColumnsPanel(): void {
    this.settings.chooserOpen = true;
    this.settings.filterId = null;
    this.settings.menuId = null;
  }

  closeColumnsPanel(): void {
    this.settings.chooserOpen = false;
  }

  #toggleFilterPanel(id: string): void {
    const next = this.settings.filterId === id ? null : id;
    this.settings.filterId = next;
    if (next !== null) {
      this.settings.chooserOpen = false;
      this.settings.menuId = null;
      this.ensurePanels(true);
    }
  }

  toggleColumnPanel(id: string): void {
    const next = this.settings.menuId === id ? null : id;
    this.settings.menuId = next;
    if (next !== null) {
      this.settings.chooserOpen = false;
      this.settings.filterId = null;
    }
  }

  applySearchTermChange(value: string | Event): void {
    const next =
      typeof value === 'string'
        ? value
        : valueControl(value?.currentTarget)?.value ?? (this.host.query ?? '');
    this.host.query = next;
    if (this.host.page !== 1) this.host.page = 1;
  }

  private onHeaderClick(event: MouseEvent, id: string): void {
    if (this.tracks.isHeaderControlEvent(event)) return;
    this.tracks.activateSort(id, event.shiftKey);
  }

  readonly #relayFocus = (event: FocusEvent): void => {
    relayNativeEvent(this.host, event);
  };

  readonly #onSearchInput = (event: Event): void => {
    event.stopPropagation();
    const before = this.host.query ?? '';
    const previousPage = this.host.page;
    this.applySearchTermChange(event);
    const current = this.host.query ?? '';
    if (current !== before) {
      this.services.emit('lr-search-change', Object.freeze({ query: current, searchTerm: current }));
      this.model.emitPageReset(previousPage);
    }
  };

  readonly #onClearSearch = (): void => {
    if (!(this.host.query ?? '')) return;
    const previousPage = this.host.page;
    const retainsFocus = captureFocusContinuity(this.host);
    this.applySearchTermChange('');
    this.services.emit('lr-search-change', Object.freeze({ query: '', searchTerm: '' }));
    this.model.emitPageReset(previousPage);
    if (retainsFocus()) this.host.renderRoot.querySelector<HTMLInputElement>('[part="search"]')?.focus();
  };

  renderToolbar(): TemplateResult | typeof nothing {
    if (!this.#needsToolbar || !this.#toolbarSheet.ready) return nothing;
    if (this.host.withColumnsMenu && !this.#panels) this.ensurePanels();
    return renderDataGridToolbar({
      withSearch: this.host.withSearch,
      searchQuery: this.host.query ?? '',
      searchLabel: this.services.localize('search'),
      clearLabel: this.services.localize('clear'),
      spellcheck: this.host.spellcheck,
      autocapitalize: this.host.autocapitalize,
      autoCorrect: this.host.autoCorrect,
      onSearchInput: this.#onSearchInput,
      onClearSearch: this.#onClearSearch,
      onFocusRelay: this.#relayFocus,
      columnsMenu:
        this.host.withColumnsMenu && this.#panels
          ? this.#panels.renderColumnsMenu(HEADER_PANEL_UTILS, this)
          : nothing,
    });
  }

  #renderSelectAllHeader(): TemplateResult | typeof nothing {
    if (!this.model.selectionEnabled) return nothing;
    if (this.host.selectionMode !== 'multiple') {
      return html`
        <div role="columnheader" aria-colindex="1" data-selection-cell>
          <span class="sr-only">${this.services.localize('select')}</span>
        </div>
      `;
    }
    const { total, selected } = this.selection.pageSelectAllState();
    return html`
      <div role="columnheader" aria-colindex="1" data-selection-cell>
        ${// live-binding-exempt: liveBooleanProperty() provides live() semantics with SSR-safe bare-attribute serialization
          html`
            <input
              part="select-all-checkbox"
              type="checkbox"
              aria-label=${this.services.localize('dataGridSelectPage')}
              .checked=${liveBooleanProperty(total > 0 && selected === total)}
              .indeterminate=${live(selected > 0 && selected < total)}
              ?disabled=${total === 0}
              @input=${stopChildEvent}
              @change=${(event: Event) => {
                const control = checkableControl(event.currentTarget);
                if (control) this.selection.selectCurrentPage(control.checked);
              }}
            />
          `}
      </div>
    `;
  }

  get filtersById(): ReadonlyMap<string, DataGridFilter> {
    return this.model.memoize('filtersById', [this.host.filters], () => {
      const index = new Map<string, DataGridFilter>();
      for (const filter of this.host.filters) if (!index.has(filter.id)) index.set(filter.id, filter);
      return index;
    });
  }

  /** The open filter panel's id, unique per declared column like the column menu's. */
  filterPanelId(id: string): string {
    return `filter-panel-${this.model.columnIndex.get(id)?.naturalIndex ?? 0}`;
  }

  #renderColumnMenu(
    column: DataGridColumn<Row>,
    id: string,
  ): TemplateResult | typeof nothing {
    if (!this.host.withColumnMenu) return nothing;
    if (!this.#panels) {
      this.ensurePanels();
      return nothing;
    }
    return this.#panels.renderColumnMenu(HEADER_PANEL_UTILS, this, column, id);
  }

  renderHeader(): TemplateResult {
    const selectionOffset = this.model.selectionEnabled ? 1 : 0;
    return html`
      <div
        part="header"
        role="row"
        aria-rowindex="1"
        style=${styleMap({
          '--data-grid-scroll-translation': this.tracks.bodyScrollTranslation,
          '--data-grid-body-inline-end-gutter': `${this.viewport.scrollbarGutter}px`,
        })}
      >
        ${this.#renderSelectAllHeader()}
        ${this.model.visibleColumns.length === 0 && !this.model.selectionEnabled
          ? html`
              <div role="columnheader" aria-colindex="1">
                ${this.services.localize('noColumns')}
              </div>
            `
          : nothing}
        ${this.tracks.windowColumns.map(({ column, id, position }) => {
          const sorting = this.tracks.sortFor(id);
          const sortable = this.tracks.isSortable(column);
          const direction = sorting.state?.desc ? 'descending' : 'ascending';
          const canResize = this.host.resizable || column.resizable;
          const canMove = this.host.reorderable || column.movable;
          const filterOpen = this.settings.filterId === id;
          // The state of the button describes a panel that exists, not one still loading.
          const filterShown = filterOpen && this.#panels !== undefined;
          let resizeValue = 0;
          let resizeAria: { readonly min: number; readonly max: number; readonly now: number } | undefined;
          if (canResize) {
            const resizeBounds = this.tracks.boundsFor(column);
            resizeValue = this.tracks.estimatedColumnWidth(column, id);
            resizeAria = this.tracks.resizeAriaValues(resizeValue, resizeBounds.minimum, resizeBounds.maximum);
          }
          return html`
            <div
              part="header-cell"
              role="columnheader"
              aria-colindex=${position + 1 + selectionOffset}
              aria-sort=${sortable ? (sorting.state && sorting.index === 0 ? direction : 'none') : nothing}
              tabindex=${this.cursor.row < 0 && this.cursor.column === position
                ? '0'
                : '-1'}
              data-focus-cell
              data-column-id=${id}
              data-column-position=${position}
              data-align=${column.align ?? 'start'}
              data-sortable=${sortable ? '' : nothing}
              data-filter-open=${filterOpen ? '' : nothing}
              data-pin=${normalizePinSide(this.host.getColumnPin(id)) || nothing}
              style=${styleMap(this.tracks.columnStyle(column, id))}
              .draggable=${Boolean(canMove) && this.tracks.canDrag}
              @focus=${() => {
                this.cursor.row = -1;
                this.cursor.column = position;
                // Column drags and menus are not offered without their code, so this is their retry.
                this.tracks.ensureGestures(true);
                this.ensurePanels(true);
              }}
              @click=${(event: MouseEvent) => this.onHeaderClick(event, id)}
              @keydown=${(event: KeyboardEvent) =>
                this.cells.onGridKeyDown(event, -1, position, undefined, column, id)}
              @dragstart=${(event: DragEvent) => this.tracks.onDragStart(event, id)}
              @dragend=${() => {
                this.tracks.dragSession = undefined;
                this.settings.dragGhost = '';
              }}
              @dragover=${(event: DragEvent) => {
                const session = this.tracks.dragSession;
                if (
                  session &&
                  this.tracks.canMove(session.sourceId) &&
                  this.tracks.canMove(id)
                )
                  event.preventDefault();
              }}
              @drop=${(event: DragEvent) => this.tracks.onDrop(event, id)}
            >
              <span class="header-label">${this.tracks.labelFor(column, id)}</span>
              ${sorting.state
                ? html`
                    <span part="sort-indicator" data-direction=${direction}
                      >${chevronIcon()}</span
                    >
                    ${this.host.sort.length > 1
                      ? html`<span part="sort-number"
                          >${getNumberFormat(this.services.effectiveLocale).format(
                            sorting.index + 1,
                          )}</span
                        >`
                      : nothing}
                  `
                : nothing}
              ${column.filterable
                ? html`
                    <button
                      part="filter-button"
                      type="button"
                      aria-label=${this.services.localize('dataGridFilterColumn', undefined, { column: this.tracks.labelFor(column, id) })}
                      aria-expanded=${filterShown ? 'true' : 'false'}
                      aria-controls=${filterShown ? this.filterPanelId(id) : nothing}
                      @click=${() => this.#toggleFilterPanel(id)}
                    >
                      ${searchIcon()}
                    </button>
                  `
                : nothing}
              ${this.#renderColumnMenu(column, id)}
              ${this.host.getColumnPin(id)
                ? html`<span part="pin-indicator" aria-hidden="true"></span>`
                : nothing}
              ${canResize && resizeAria
                ? html`
                    <span
                      part="resize-handle"
                      ?data-resizing=${this.settings.resizeId === id}
                      role="separator"
                      aria-orientation="vertical"
                      aria-label=${this.services.localize('resizeColumn', undefined, {
                        label: this.tracks.labelFor(column, id),
                      })}
                      aria-valuemin=${resizeAria.min}
                      aria-valuemax=${resizeAria.max}
                      aria-valuenow=${resizeAria.now}
                      aria-valuetext=${this.services.localize(
                        'resizeValuePixels',
                        undefined,
                        {
                          value: getNumberFormat(this.services.effectiveLocale).format(
                            resizeValue,
                          ),
                        },
                      )}
                      tabindex="0"
                      @pointerdown=${(event: PointerEvent) =>
                        this.tracks.onResizeStart(event, id)}
                      @dblclick=${() => this.host.autoSizeColumn(id)}
                      @keydown=${(event: KeyboardEvent) =>
                        this.tracks.onResizeKey(event, id, true)}
                    ></span>
                  `
                : nothing}
              ${filterOpen
                ? this.#panels
                  ? this.#panels.renderFilterPanel(HEADER_PANEL_UTILS, this, column, id, this.filtersById)
                  : (this.ensurePanels(), nothing)
                : nothing}
            </div>
          `;
        })}
      </div>
    `;
  }

  releaseOverlay(): void {
    this.#overlayController?.releaseOverlay();
  }

  reconcilePanels(): void {
    if (this.settings.filterId === null && this.settings.menuId === null) return;
    this.#overlayController?.reconcilePanels();
  }
}
