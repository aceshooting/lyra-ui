import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { chevronIcon, closeIcon } from '../../../internal/icons.js';
import { columnResizeAriaValues } from '../../../internal/column-resize.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import type {
  activateNonmodalOverlay as activateNonmodalOverlayFn,
  OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import type { DataGridColumn, DataGridFilter, DataGridPinSide } from './data-grid-types.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { freezeSnapshot, valueControl, checkableControl, safeText, normalizePinSide } from './data-grid-support.js';
import type { GridHost, DataGridProjection, GridServices, GridFocus, GridColumnState } from './data-grid-projection.js';
import type { DataGridViewport } from './data-grid-viewport.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type { DataGridSelection } from './data-grid-selection.js';
import type { DataGridCells } from './data-grid-cells.js';

/** Header and toolbar controls, including the mutually exclusive filter and column disclosures. */
export class DataGridHeader<Row> {
  constructor(
    private readonly host: GridHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly settings: GridColumnState,
    private readonly cursor: GridFocus<Row>,
    private readonly model: DataGridProjection<Row>,
    private readonly viewport: DataGridViewport<Row>,
    private readonly tracks: DataGridColumns<Row>,
    private readonly selection: DataGridSelection<Row>,
    private readonly cells: DataGridCells<Row>,
  ) {}

  private overlay?: OverlayHandle;
  #overlayOwner: string | null = null;
  #activateOverlay?: typeof activateNonmodalOverlayFn;
  pendingOverlayLoad?: Promise<void>;

  /** The all-columns dropdown owns Escape, light dismiss and focus return. Registering it here would
   * activate two overlays for one panel. */
  get #currentPanel(): string | null {
    if (this.settings.filterId !== null) return `filter:${this.settings.filterId}`;
    if (this.settings.menuId !== null) return `column:${this.settings.menuId}`;
    return null;
  }

  #overlayElements(owner: string): {
    readonly panel: HTMLElement | null;
    readonly trigger: HTMLElement | null;
  } {
    const separator = owner.indexOf(':');
    const kind = owner.slice(0, separator);
    const columnIdValue = owner.slice(separator + 1);
    const header = [...this.host.renderRoot.querySelectorAll<HTMLElement>(
      '[part~="header-cell"][data-column-id]'
    )].find((candidate) => candidate.getAttribute('data-column-id') === columnIdValue);
    if (!header) return { panel: null, trigger: null };
    if (kind === 'filter') {
      return {
        panel: header.querySelector<HTMLElement>('[part="filter-panel"]'),
        trigger: header.querySelector<HTMLElement>('[part="filter-button"]'),
      };
    }
    return {
      panel: header.querySelector<HTMLElement>('[part="column-menu"] [role="group"]'),
      trigger: header.querySelector<HTMLElement>('[part="column-menu-button"]'),
    };
  }

  #dismissPanel(owner: string): void {
    if (owner.startsWith('filter:') && this.settings.filterId === owner.slice(7)) {
      this.settings.filterId = null;
    } else if (owner.startsWith('column:') && this.settings.menuId === owner.slice(7)) {
      this.settings.menuId = null;
    }
  }

  syncManagedOverlay(): void {
    const owner = this.#currentPanel;
    if (
      owner !== null &&
      owner === this.#overlayOwner &&
      this.overlay?.isActive() &&
      this.#overlayElements(owner).panel
    ) return;
    this.overlay?.deactivate({ restoreFocus: owner === null });
    this.overlay = undefined;
    this.#overlayOwner = null;
    if (owner === null || !this.host.isConnected) return;
    const { panel } = this.#overlayElements(owner);
    if (!panel) return;
    if (!this.#activateOverlay) {
      if (!this.pendingOverlayLoad) {
        const load: Promise<void> = import('../../../internal/nonmodal-overlay-manager.js')
          .then(
            ({ activateNonmodalOverlay }) => {
              this.#activateOverlay = activateNonmodalOverlay;
              if (this.host.isConnected && this.#currentPanel !== null) {
                this.syncManagedOverlay();
              }
            },
            () => undefined,
          )
          .finally(() => {
            if (this.pendingOverlayLoad === load) this.pendingOverlayLoad = undefined;
          });
        this.pendingOverlayLoad = load;
      }
      return;
    }
    this.#overlayOwner = owner;
    this.overlay = this.#activateOverlay({
      host: this.host,
      panel: () => this.#overlayElements(owner).panel,
      onEscape: () => this.#dismissPanel(owner),
      restoreFocusTo: () => this.#overlayElements(owner).trigger,
    });
  }

  /** Closes the composed all-columns dropdown outright. `<lr-popover>` deliberately *suspends*
   *  rather than closes on disconnect, so a detached-and-reattached grid would otherwise come back
   *  with its menu still open -- and the mirrored `columnsMenuOpen` flag, already reset, would have
   *  committed its `.open` binding while detached, leaving Lit's dirty check with nothing to
   *  re-commit. Every transient menu on this grid closes across a reconnect; this keeps the one
   *  whose state now lives in a child element honouring that. */
  closeColumnsMenu(): void {
    const menu = this.host.renderRoot?.querySelector<HTMLElement & { open: boolean }>(
      '[part="columns-menu"]'
    );
    if (menu?.open) menu.open = false;
  }

  /** Mirror the dropdown's own open decision and close competing panels. */
  #openColumnsPanel(): void {
    this.settings.chooserOpen = true;
    this.settings.filterId = null;
    this.settings.menuId = null;
  }

  #toggleFilterPanel(id: string): void {
    const next = this.settings.filterId === id ? null : id;
    this.settings.filterId = next;
    if (next !== null) {
      this.settings.chooserOpen = false;
      this.settings.menuId = null;
    }
  }

  #toggleColumnPanel(id: string): void {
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
        : valueControl(value?.currentTarget)?.value ?? this.host.searchTerm;
    this.host.searchTerm = next;
    if (this.host.page !== 0) this.host.page = 0;
  }

  // The stylesheet hides the native search cancel button. Restore one-click clearing and return focus
  // to the input.
  #onClearSearch = (): void => {
    if (this.host.searchTerm === '') return;
    const previousPage = this.host.page;
    const retainsFocus = captureFocusContinuity(this.host);
    this.applySearchTermChange('');
    this.services.emit('lr-search-change', Object.freeze({ searchTerm: '' }));
    this.model.emitPageReset(previousPage);
    if (retainsFocus()) this.host.renderRoot.querySelector<HTMLInputElement>('[part="search"]')?.focus();
  };

  #onSearchInput = (event: Event): void => {
    event.stopPropagation();
    const before = this.host.searchTerm;
    const previousPage = this.host.page;
    this.applySearchTermChange(event);
    if (this.host.searchTerm !== before) {
      this.services.emit('lr-search-change', Object.freeze({ searchTerm: this.host.searchTerm }));
      this.model.emitPageReset(previousPage);
    }
  };

  private onHeaderClick(event: MouseEvent, id: string): void {
    if (this.tracks.isHeaderControlEvent(event)) return;
    this.tracks.activateSort(id, event.shiftKey);
  }

  #onFilterInput(event: Event, id: string): void {
    event.stopPropagation();
    const control = valueControl(event.currentTarget);
    if (!control) return;
    this.#commitFilterValue(id, control.value);
  }

  #commitFilterValue(id: string, value: string): void {
    const next = this.host.filters.filter((filter) => filter.id !== id);
    if (value) next.push({ id, value });
    this.host.filters = next;
    const previousPage = this.host.page;
    this.host.page = 0;
    this.services.emit(
      'lr-filter-change',
      Object.freeze({
        filters: freezeSnapshot(
          next.map((filter) => Object.freeze({ ...filter }))
        ),
      })
    );
    this.model.emitPageReset(previousPage);
  }

  #onClearFilterInput(id: string): void {
    if (!this.#filtersById.has(id)) return;
    const retainsFocus = captureFocusContinuity(this.host);
    this.#commitFilterValue(id, '');
    if (retainsFocus()) {
      this.host.renderRoot
        .querySelector<HTMLInputElement>('[part="filter-panel"] input[type="search"]')
        ?.focus();
    }
  }

  #userPinColumn(id: string, side: DataGridPinSide): void {
    this.host.pinColumn(id, side);
    this.services.emit('lr-column-pin', Object.freeze({ columnId: id, side }));
  }

  #userToggleColumn(id: string, visible: boolean): void {
    this.host.toggleColumn(id, visible);
    this.services.emit(
      'lr-column-visibility-change',
      Object.freeze({ columnId: id, visible })
    );
  }

  #relayEditorFocusEvent = (event: FocusEvent): void => {
    relayNativeEvent(this.host, event);
  };

  renderToolbar(): TemplateResult | typeof nothing {
    if (!this.host.withSearch && !this.host.withColumnsMenu) return nothing;
    return html`
      <div part="toolbar">
        ${this.host.withSearch
          ? html`
              <div part="search-wrapper">
                <input
                  part="search"
                  type="search"
                  .value=${live(this.host.searchTerm)}
                  aria-label=${this.services.localize('search')}
                  placeholder=${this.services.localize('search')}
                  spellcheck=${this.host.spellcheck}
                  autocapitalize=${this.host.autocapitalize || nothing}
                  autocorrect=${this.host.autoCorrect || nothing}
                  @input=${this.#onSearchInput}
                  @focus=${this.#relayEditorFocusEvent}
                  @blur=${this.#relayEditorFocusEvent}
                />
                ${this.host.searchTerm !== ''
                  ? html`<button
                      part="search-clear"
                      type="button"
                      aria-label=${this.services.localize('clear')}
                      @click=${this.#onClearSearch}
                    >
                      <span aria-hidden="true" inert>${closeIcon()}</span>
                    </button>`
                  : nothing}
              </div>
            `
          : nothing}
        ${this.host.withColumnsMenu ? this.#renderColumnsMenu() : nothing}
      </div>
    `;
  }

  // The grid owns column visibility so rejected menu requests preserve the checkmark.
  #renderColumnsMenu(): TemplateResult {
    const label = this.services.localize('dataGridColumns');
    return html`
      <lr-dropdown without-arrow
        part="columns-menu"
        positioning-strategy="fixed"
        aria-label=${label}
        stay-open-on-select
        .strings=${this.host.strings}
        .open=${this.settings.chooserOpen}
        @lr-show=${(event: Event) => {
          event.stopPropagation();
          this.#openColumnsPanel();
        }}
        @lr-after-show=${stopChildEvent}
        @lr-hide=${stopChildEvent}
        @lr-after-hide=${(event: Event) => {
          event.stopPropagation();
          this.settings.chooserOpen = false;
        }}
        @lr-select=${stopChildEvent}
      >
        <lr-button slot="trigger" appearance="outlined">${label}</lr-button>
        ${this.model.orderedColumns.map(({ column, id }) => {
          const visible = this.settings.visibility.get(id) ?? column.hidden !== true;
          return html`<lr-dropdown-item
            type="checkbox"
            value=${id}
            ?checked=${visible}
            ?disabled=${column.hideable === false}
            @lr-menu-item-change-request=${(event: Event) => {
              event.stopPropagation();
              event.preventDefault();
              const { value, checked } = (
                event as CustomEvent<{ value: string; checked: boolean }>
              ).detail;
              this.#userToggleColumn(value, checked);
            }}
            >${this.tracks.labelFor(column, id)}</lr-dropdown-item
          >`;
        })}
      </lr-dropdown>
    `;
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

  get #filtersById(): ReadonlyMap<string, DataGridFilter> {
    return this.model.memoize('filtersById', [this.host.filters], () => {
      const index = new Map<string, DataGridFilter>();
      for (const filter of this.host.filters) if (!index.has(filter.id)) index.set(filter.id, filter);
      return index;
    });
  }

  /** The open filter panel's id, unique per declared column like the column menu's. */
  private filterPanelId(id: string): string {
    return `filter-panel-${this.model.columnIndex.get(id)?.naturalIndex ?? 0}`;
  }

  #renderColumnMenu(
    column: DataGridColumn<Row>,
    id: string
  ): TemplateResult | typeof nothing {
    if (!this.host.withColumnMenu) return nothing;
    const open = this.settings.menuId === id;
    const pinAllowed = this.host.pinnable || column.pinnable;
    const visible = this.settings.visibility.get(id) ?? column.hidden !== true;
    const label = this.tracks.labelFor(column, id);
    const menuId = `column-menu-${this.model.columnIndex.get(id)!.naturalIndex}`;
    const menuLabel = this.services.localize('dataGridColumnMenu', undefined, { label });
    return html`
      <div part="column-menu">
        <button
          part="column-menu-button"
          type="button"
          aria-label=${menuLabel}
          aria-controls=${open ? menuId : nothing}
          aria-expanded=${open ? 'true' : 'false'}
          @click=${() => this.#toggleColumnPanel(id)}
        >
          <span aria-hidden="true">⋮</span>
        </button>
        ${open
          ? html`
              <div
                id=${menuId}
                role="group"
                aria-label=${menuLabel}
              >
                ${pinAllowed
                  ? html`
                      <button
                        type="button"
                        data-column-action="pin-start"
                        @click=${() => this.#userPinColumn(id, 'left')}
                      >
                        ${this.services.localize('dataGridPinStart', undefined, {
                          label,
                        })}
                      </button>
                      <button
                        type="button"
                        data-column-action="pin-end"
                        @click=${() => this.#userPinColumn(id, 'right')}
                      >
                        ${this.services.localize('dataGridPinEnd', undefined, { label })}
                      </button>
                      <button
                        type="button"
                        data-column-action="unpin"
                        @click=${() => this.#userPinColumn(id, false)}
                      >
                        ${this.services.localize('dataGridUnpin', undefined, { label })}
                      </button>
                    `
                  : nothing}
                ${column.hideable === false
                  ? nothing
                  // live-binding-exempt: liveBooleanProperty() provides live() semantics with SSR-safe bare-attribute serialization
                  : html`
                      <label data-column-visibility>
                        <input
                          type="checkbox"
                          .checked=${liveBooleanProperty(visible)}
                          @input=${stopChildEvent}
                          @change=${(event: Event) => {
                            const control = checkableControl(
                              event.currentTarget
                            );
                            if (control)
                              this.#userToggleColumn(id, control.checked);
                          }}
                        />
                        ${this.tracks.labelFor(column, id)}
                      </label>
                    `}
              </div>
            `
          : nothing}
      </div>
    `;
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
          const resizeBounds = this.tracks.boundsFor(column);
          const resizeValue = this.tracks.estimatedColumnWidth(column, id);
          const resizeAria = columnResizeAriaValues(resizeValue, resizeBounds.minimum, resizeBounds.maximum);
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
                            sorting.index + 1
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
                      aria-expanded=${this.settings.filterId === id
                        ? 'true'
                        : 'false'}
                      aria-controls=${this.settings.filterId === id ? this.filterPanelId(id) : nothing}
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
              ${canResize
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
                            resizeValue
                          ),
                        }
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
              ${this.settings.filterId === id
                ? html`
                    <div part="filter-panel" id=${this.filterPanelId(id)}>
                      <input
                        type="search"
                        aria-label=${this.services.localize('dataGridFilterColumn', undefined, { column: this.tracks.labelFor(column, id) })}
                        spellcheck=${this.host.spellcheck}
                        autocapitalize=${this.host.autocapitalize || nothing}
                        autocorrect=${this.host.autoCorrect || nothing}
                        .value=${live(safeText(
                          this.#filtersById.get(id)?.value
                        ))}
                        @input=${(event: Event) =>
                          this.#onFilterInput(event, id)}
                        @focus=${this.#relayEditorFocusEvent}
                        @blur=${this.#relayEditorFocusEvent}
                      />
                      ${this.#filtersById.has(id)
                        ? html`<button
                            part="filter-panel-clear"
                            type="button"
                            aria-label=${this.services.localize('clear')}
                            @click=${() => this.#onClearFilterInput(id)}
                          >
                            <span aria-hidden="true" inert>${closeIcon()}</span>
                          </button>`
                        : nothing}
                    </div>
                  `
                : nothing}
            </div>
          `;
        })}
      </div>
    `;
  }

  releaseOverlay(): void {
    this.overlay?.deactivate({ restoreFocus: false });
    this.overlay = undefined;
    this.#overlayOwner = null;
  }

  reconcilePanels(): void {
    const currentVisibleColumns = this.model.visibleColumns;
    const activeFilterEntry =
      this.settings.filterId !== null
        ? currentVisibleColumns.find((entry) => entry.id === this.settings.filterId)
        : undefined;
    const dismissedFilter =
      this.settings.filterId !== null &&
      (!activeFilterEntry || activeFilterEntry.column.filterable !== true)
        ? this.settings.filterId
        : null;
    const dismissedColumnMenu =
      this.settings.menuId !== null &&
      (!this.host.withColumnMenu || !currentVisibleColumns.some((entry) => entry.id === this.settings.menuId))
        ? this.settings.menuId
        : null;
    if (dismissedFilter !== null || dismissedColumnMenu !== null) {
      const active = shadowFocusTarget(this.host);
      let focusInDismissed = false;
      if (active) {
        const owners: string[] = [];
        if (dismissedFilter !== null) owners.push(`filter:${dismissedFilter}`);
        if (dismissedColumnMenu !== null) owners.push(`column:${dismissedColumnMenu}`);
        for (const owner of owners) {
          const { panel, trigger } = this.#overlayElements(owner);
          if ((panel && panel.contains(active)) || (trigger && trigger.contains(active))) {
            focusInDismissed = true;
            break;
          }
        }
      }
      if (dismissedFilter !== null) this.settings.filterId = null;
      if (dismissedColumnMenu !== null) this.settings.menuId = null;
      if (focusInDismissed) {
        this.cursor.row = -1;
        this.cells.restoreCellFocus = true;
      }
    }
  }
}
