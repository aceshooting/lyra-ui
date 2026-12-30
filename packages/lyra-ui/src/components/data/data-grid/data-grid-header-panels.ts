import type { html as htmlFn, nothing as nothingVal, TemplateResult } from 'lit';
import type { live as liveFn } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { occurrenceKeys } from '../../../internal/render-keys.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { closeIcon, moreIcon } from '../../../internal/icons.js';
import { dataGridHeaderPanelStyles } from './data-grid-header-panels.styles.js';
import type { liveBooleanProperty as liveBooleanPropertyFn } from '../../../internal/native-boolean-property.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import type {
  activateNonmodalOverlay as activateNonmodalOverlayFn,
  OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import type { DataGridCells } from './data-grid-cells.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type {
  DataGridProjection,
  GridColumnState,
  GridFocus,
  GridHost,
  GridServices,
} from './data-grid-projection.js';
import {
  freezeSnapshot,
  safeText,
  valueControl,
} from './data-grid-support.js';
import type { DataGridColumn, DataGridFilter, DataGridPinSide } from './data-grid-types.js';

/** Adopts the column-menu and filter-panel stylesheet into the grid's shadow root. */
export function adoptHeaderPanelStyles(host: HTMLElement): void {
  if (host.shadowRoot) adoptStyles(host.shadowRoot, dataGridHeaderPanelStyles.cssText);
}

/** Static helpers shared from `DataGridHeader` so this lazy chunk creates minimal shared chunks. */
export interface HeaderPanelUtils {
  readonly html: typeof htmlFn;
  readonly nothing: typeof nothingVal;
  readonly live: typeof liveFn;
  readonly liveBooleanProperty: typeof liveBooleanPropertyFn;
  readonly stopChildEvent: (event: Event) => void;
  readonly checkableControl: (value: EventTarget | null | undefined) => HTMLInputElement | null;
}

/** Structural subset of `DataGridHeader` consumed by lazy header toolbar and panel helpers. */
export interface HeaderPanelOwner<Row> {
  readonly host: GridHost<Row>;
  readonly services: GridServices<Row>;
  readonly settings: GridColumnState;
  readonly cursor: GridFocus<Row>;
  readonly model: DataGridProjection<Row>;
  readonly tracks: DataGridColumns<Row>;
  readonly cells: DataGridCells<Row>;
  readonly filtersById: ReadonlyMap<string, DataGridFilter>;
  openColumnsPanel(): void;
  closeColumnsPanel(): void;
  toggleColumnPanel(id: string): void;
  applySearchTermChange(value: string | Event): void;
  filterPanelId(id: string): string;
  dismissUnavailablePanel(): void;
}

/** Manages the active non-modal header disclosure overlay (filter panel or per-column menu). */
export class HeaderOverlayController<Row> {
  private overlay?: OverlayHandle;
  #overlayOwner: string | null = null;
  #activateOverlay?: typeof activateNonmodalOverlayFn;
  pendingOverlayLoad?: Promise<void>;

  constructor(
    private readonly owner: HeaderPanelOwner<Row>,
    private readonly loadOverlay = (): Promise<{ readonly activateNonmodalOverlay: typeof activateNonmodalOverlayFn }> =>
      import('../../../internal/nonmodal-overlay-manager.js'),
  ) {}

  /** The all-columns dropdown owns Escape, light dismiss and focus return. Registering it here would
   * activate two overlays for one panel. */
  get #currentPanel(): string | null {
    if (this.owner.settings.filterId !== null) return `filter:${this.owner.settings.filterId}`;
    if (this.owner.settings.menuId !== null) return `column:${this.owner.settings.menuId}`;
    return null;
  }

  #overlayElements(ownerKey: string): {
    readonly panel: HTMLElement | null;
    readonly trigger: HTMLElement | null;
  } {
    const separator = ownerKey.indexOf(':');
    const kind = ownerKey.slice(0, separator);
    const columnIdValue = ownerKey.slice(separator + 1);
    const header = [...this.owner.host.renderRoot.querySelectorAll<HTMLElement>(
      '[part~="header-cell"][data-column-id]',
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

  #dismissPanel(ownerKey: string): void {
    if (ownerKey.startsWith('filter:') && this.owner.settings.filterId === ownerKey.slice(7)) {
      this.owner.settings.filterId = null;
    } else if (ownerKey.startsWith('column:') && this.owner.settings.menuId === ownerKey.slice(7)) {
      this.owner.settings.menuId = null;
    }
  }

  /** Without the overlay code, Escape and an outside press could not close the panel. */
  #dismissUnmanagedPanel(): void {
    const ownerKey = this.#currentPanel;
    if (ownerKey === null) return;
    const { panel, trigger } = this.#overlayElements(ownerKey);
    const active = shadowFocusTarget(this.owner.host);
    if (active && panel?.contains(active)) trigger?.focus();
    this.owner.dismissUnavailablePanel();
  }

  syncManagedOverlay(): void {
    const ownerKey = this.#currentPanel;
    if (
      ownerKey !== null &&
      ownerKey === this.#overlayOwner &&
      this.overlay?.isActive() &&
      this.#overlayElements(ownerKey).panel
    ) return;
    this.overlay?.deactivate({ restoreFocus: ownerKey === null });
    this.overlay = undefined;
    this.#overlayOwner = null;
    if (ownerKey === null || !this.owner.host.isConnected) return;
    const { panel } = this.#overlayElements(ownerKey);
    if (!panel) return;
    if (!this.#activateOverlay) {
      if (!this.pendingOverlayLoad) {
        const load: Promise<void> = this.loadOverlay()
          .then(
            ({ activateNonmodalOverlay }) => {
              this.#activateOverlay = activateNonmodalOverlay;
              if (this.owner.host.isConnected && this.#currentPanel !== null) {
                this.syncManagedOverlay();
              }
            },
            () => this.#dismissUnmanagedPanel(),
          )
          .finally(() => {
            if (this.pendingOverlayLoad === load) this.pendingOverlayLoad = undefined;
          });
        this.pendingOverlayLoad = load;
      }
      return;
    }
    this.#overlayOwner = ownerKey;
    this.overlay = this.#activateOverlay({
      host: this.owner.host,
      panel: () => this.#overlayElements(ownerKey).panel,
      onEscape: () => this.#dismissPanel(ownerKey),
      restoreFocusTo: () => this.#overlayElements(ownerKey).trigger,
    });
  }

  releaseOverlay(): void {
    this.overlay?.deactivate({ restoreFocus: false });
    this.overlay = undefined;
    this.#overlayOwner = null;
  }

  reconcilePanels(): void {
    const { host, settings, model, cursor, cells } = this.owner;
    const currentVisibleColumns = model.visibleColumns;
    const activeFilterEntry =
      settings.filterId !== null
        ? currentVisibleColumns.find((entry) => entry.id === settings.filterId)
        : undefined;
    const dismissedFilter =
      settings.filterId !== null &&
      (!activeFilterEntry || activeFilterEntry.column.filterable !== true)
        ? settings.filterId
        : null;
    const dismissedColumnMenu =
      settings.menuId !== null &&
      (!host.withColumnMenu || !currentVisibleColumns.some((entry) => entry.id === settings.menuId))
        ? settings.menuId
        : null;
    if (dismissedFilter !== null || dismissedColumnMenu !== null) {
      const active = shadowFocusTarget(host);
      let focusInDismissed = false;
      if (active) {
        const owners: string[] = [];
        if (dismissedFilter !== null) owners.push(`filter:${dismissedFilter}`);
        if (dismissedColumnMenu !== null) owners.push(`column:${dismissedColumnMenu}`);
        for (const ownerKey of owners) {
          const { panel, trigger } = this.#overlayElements(ownerKey);
          if ((panel && panel.contains(active)) || (trigger && trigger.contains(active))) {
            focusInDismissed = true;
            break;
          }
        }
      }
      if (dismissedFilter !== null) settings.filterId = null;
      if (dismissedColumnMenu !== null) settings.menuId = null;
      if (focusInDismissed) {
        cursor.row = -1;
        cells.restoreCellFocus = true;
      }
    }
  }
}

function commitFilterValue<Row>(h: HeaderPanelOwner<Row>, id: string, value: string): void {
  const next = h.host.filters.filter((filter) => filter.id !== id);
  if (value) next.push({ id, value });
  h.host.filters = next;
  const previousPage = h.host.page;
  h.host.page = 1;
  h.services.emit(
    'lr-filter-change',
    Object.freeze({
      filters: freezeSnapshot(
        next.map((filter) => Object.freeze({ ...filter })),
      ),
    }),
  );
  h.model.emitPageReset(previousPage);
}

function userPinColumn<Row>(h: HeaderPanelOwner<Row>, id: string, side: DataGridPinSide): void {
  h.host.pinColumn(id, side);
  h.services.emit('lr-column-pin', Object.freeze({ columnId: id, side }));
}

function userToggleColumn<Row>(h: HeaderPanelOwner<Row>, id: string, visible: boolean): void {
  h.host.toggleColumn(id, visible);
  h.services.emit(
    'lr-column-visibility-change',
    Object.freeze({ columnId: id, visible }),
  );
}

/** Renders the all-columns visibility dropdown menu. */
export function renderColumnsMenu<Row>(u: HeaderPanelUtils, h: HeaderPanelOwner<Row>): TemplateResult {
  const { html, stopChildEvent } = u;
  const label = h.services.localize('dataGridColumns');
  const keys = occurrenceKeys(h.model.orderedColumns, ({ id }) => id);
  return html`
    <lr-dropdown without-arrow
      part="columns-menu"
      positioning-strategy="fixed"
      aria-label=${label}
      stay-open-on-select
      .strings=${h.host.strings}
      .open=${h.settings.chooserOpen}
      @lr-show=${(event: Event) => {
        event.stopPropagation();
        h.openColumnsPanel();
      }}
      @lr-after-show=${stopChildEvent}
      @lr-hide=${stopChildEvent}
      @lr-after-hide=${(event: Event) => {
        event.stopPropagation();
        h.closeColumnsPanel();
      }}
      @lr-select=${stopChildEvent}
    >
      <lr-button slot="trigger" appearance="outlined" .strings=${h.host.strings}>${label}</lr-button>
      ${repeat(h.model.orderedColumns, (_, index) => keys[index], ({ column, id }) => {
        const visible = h.settings.visibility.get(id) ?? column.hidden !== true;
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
            userToggleColumn(h, value, checked);
          }}
          >${h.tracks.labelFor(column, id)}</lr-dropdown-item
        >`;
      })}
    </lr-dropdown>
  `;
}

/** Renders a per-column menu trigger and open menu panel. */
export function renderColumnMenu<Row>(
  u: HeaderPanelUtils,
  h: HeaderPanelOwner<Row>,
  column: DataGridColumn<Row>,
  id: string,
): TemplateResult {
  const { html, nothing, liveBooleanProperty, stopChildEvent, checkableControl } = u;
  const open = h.settings.menuId === id;
  const pinAllowed = h.host.pinnable || column.pinnable;
  const visible = h.settings.visibility.get(id) ?? column.hidden !== true;
  const label = h.tracks.labelFor(column, id);
  const menuId = `column-menu-${h.model.columnIndex.get(id)!.naturalIndex}`;
  const menuLabel = h.services.localize('dataGridColumnMenu', undefined, { label });
  return html`
    <div part="column-menu">
      <button
        part="column-menu-button"
        type="button"
        aria-label=${menuLabel}
        aria-controls=${open ? menuId : nothing}
        aria-expanded=${open ? 'true' : 'false'}
        @click=${() => h.toggleColumnPanel(id)}
      >
        <span aria-hidden="true">${moreIcon()}</span>
      </button>
      ${open
        ? html`
            <div id=${menuId} role="group" aria-label=${menuLabel}>
              ${pinAllowed
                ? html`
                    <button type="button" data-column-action="pin-start" @click=${() => userPinColumn(h, id, 'left')}>
                      ${h.services.localize('dataGridPinStart', undefined, { label })}
                    </button>
                    <button type="button" data-column-action="pin-end" @click=${() => userPinColumn(h, id, 'right')}>
                      ${h.services.localize('dataGridPinEnd', undefined, { label })}
                    </button>
                    <button type="button" data-column-action="unpin" @click=${() => userPinColumn(h, id, false)}>
                      ${h.services.localize('dataGridUnpin', undefined, { label })}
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
                          const control = checkableControl(event.currentTarget);
                          if (control) userToggleColumn(h, id, control.checked);
                        }}
                      />
                      ${label}
                    </label>
                  `}
            </div>
          `
        : nothing}
    </div>
  `;
}

/** Renders an open per-column filter editor panel. */
export function renderFilterPanel<Row>(
  u: HeaderPanelUtils,
  h: HeaderPanelOwner<Row>,
  column: DataGridColumn<Row>,
  id: string,
  filtersById: ReadonlyMap<string, DataGridFilter>,
): TemplateResult {
  const { html, nothing, live } = u;
  const relayFocus = (event: FocusEvent): void => {
    relayNativeEvent(h.host, event);
  };
  const onFilterInput = (event: Event): void => {
    event.stopPropagation();
    const control = valueControl(event.currentTarget);
    if (control) commitFilterValue(h, id, control.value);
  };
  const onClearFilterInput = (): void => {
    if (!h.filtersById.has(id)) return;
    const retainsFocus = captureFocusContinuity(h.host);
    commitFilterValue(h, id, '');
    if (retainsFocus()) {
      h.host.renderRoot
        .querySelector<HTMLInputElement>('[part="filter-panel"] input[type="search"]')
        ?.focus();
    }
  };
  return html`
    <div part="filter-panel" id=${h.filterPanelId(id)}>
      <input
        type="search"
        aria-label=${h.services.localize('dataGridFilterColumn', undefined, { column: h.tracks.labelFor(column, id) })}
        spellcheck=${h.host.spellcheck}
        autocapitalize=${h.host.autocapitalize || nothing}
        autocorrect=${h.host.autoCorrect || nothing}
        .value=${live(safeText(filtersById.get(id)?.value))}
        @input=${onFilterInput}
        @focus=${relayFocus}
        @blur=${relayFocus}
      />
      ${filtersById.has(id)
        ? html`<button
            part="filter-panel-clear"
            type="button"
            aria-label=${h.services.localize('clear')}
            @click=${onClearFilterInput}
          >
            <span aria-hidden="true" inert>${closeIcon()}</span>
          </button>`
        : nothing}
    </div>
  `;
}
