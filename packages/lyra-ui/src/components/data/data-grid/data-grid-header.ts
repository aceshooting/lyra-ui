import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { chevronIcon } from '../../../internal/icons.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import type { DataGridColumn, DataGridFilter } from './data-grid-types.js';
import { valueControl, checkableControl, normalizePinSide } from './data-grid-support.js';
import type { GridHost, DataGridProjection, GridServices, GridFocus, GridColumnState } from './data-grid-projection.js';
import type { DataGridViewport } from './data-grid-viewport.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type { DataGridSelectionAccess } from './data-grid-io.js';
import type { DataGridCells } from './data-grid-cells.js';
import type { HeaderOverlayController, HeaderPanelUtils } from './data-grid-header-panels.js';

type HeaderPanelsModule = typeof import('./data-grid-header-panels.js');
type ToolbarModule = typeof import('./data-grid-toolbar.js');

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
  ) {}

  #panels?: HeaderPanelsModule;
  #overlayController?: HeaderOverlayController<Row>;
  pendingPanelsLoad?: Promise<void>;
  #toolbar?: ToolbarModule;
  pendingToolbarLoad?: Promise<void>;

  get pendingOverlayLoad(): Promise<void> | undefined {
    return this.#overlayController?.pendingOverlayLoad;
  }

  get #needsToolbar(): boolean {
    return Boolean(this.host.withSearch || this.host.withColumnsMenu);
  }

  get #needsPanels(): boolean {
    if (
      this.host.withColumnsMenu ||
      this.host.withColumnMenu ||
      this.settings.filterId !== null ||
      this.settings.menuId !== null
    ) {
      return true;
    }
    return this.model.memoize('hasFilterableColumns', [this.model.visibleColumns], () =>
      this.model.visibleColumns.some(({ column }) => column.filterable === true),
    );
  }

  /** Re-adopts loaded toolbar and header-panel sheets (including after cross-document adoption). */
  adoptStyles(): void {
    if (this.#needsToolbar && this.#toolbar) {
      this.#toolbar.adoptDataGridToolbarStyles(this.host);
    }
    if (this.#needsPanels && this.#panels) {
      this.#panels.adoptHeaderPanelStyles(this.host);
    }
  }

  /** Lazily loads toolbar, column/columns menu, filter-panel templates and overlay routing. */
  ensurePanels(): void {
    this.ensureToolbar();
    if (!this.#needsPanels || !this.host.isConnected) return;
    if (this.#panels) {
      this.#panels.adoptHeaderPanelStyles(this.host);
      return;
    }
    if (this.pendingPanelsLoad) return;
    const load: Promise<void> = import('./data-grid-header-panels.js')
      .then(
        (mod) => {
          this.#panels = mod;
          this.#overlayController ??= new mod.HeaderOverlayController<Row>(this);
          if (this.host.isConnected && this.#needsPanels) {
            mod.adoptHeaderPanelStyles(this.host);
            this.services.requestRender();
          }
        },
        () => undefined,
      )
      .finally(() => {
        if (this.pendingPanelsLoad === load) this.pendingPanelsLoad = undefined;
      });
    this.pendingPanelsLoad = load;
  }

  private ensureToolbar(): void {
    if (!this.#needsToolbar || !this.host.isConnected) return;
    if (this.#toolbar) {
      this.#toolbar.adoptDataGridToolbarStyles(this.host);
      return;
    }
    if (this.pendingToolbarLoad) return;
    const load: Promise<void> = import('./data-grid-toolbar.js')
      .then(
        (mod) => {
          this.#toolbar = mod;
          if (this.host.isConnected && this.#needsToolbar) {
            mod.adoptDataGridToolbarStyles(this.host);
            this.services.requestRender();
          }
        },
        () => undefined,
      )
      .finally(() => {
        if (this.pendingToolbarLoad === load) this.pendingToolbarLoad = undefined;
      });
    this.pendingToolbarLoad = load;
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
    if (!this.#needsToolbar) return nothing;
    if (!this.#toolbar) {
      this.ensureToolbar();
      return nothing;
    }
    if (this.host.withColumnsMenu && !this.#panels) this.ensurePanels();
    this.#toolbar.adoptDataGridToolbarStyles(this.host);
    return this.#toolbar.renderDataGridToolbar({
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
        <div role="columnheader" aria-colindex="1">
          <span class="sr-only">${this.services.localize('select')}</span>
        </div>
      `;
    }
    const { total, selected } = this.selection.pageSelectAllState();
    return html`
      <div role="columnheader" aria-colindex="1">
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
              .draggable=${Boolean(canMove)}
              @focus=${() => {
                this.cursor.row = -1;
                this.cursor.column = position;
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
              <span>${this.tracks.labelFor(column, id)}</span>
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
                      aria-expanded=${filterOpen ? 'true' : 'false'}
                      aria-controls=${filterOpen ? this.filterPanelId(id) : nothing}
                      @click=${() => this.#toggleFilterPanel(id)}
                    >
                      <span aria-hidden="true">⌕</span>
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
