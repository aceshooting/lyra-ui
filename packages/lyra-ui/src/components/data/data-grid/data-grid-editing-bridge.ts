import { css, html, nothing } from 'lit';
import { live } from 'lit/directives/live.js';
import {
  captureFocusContinuity,
  mayRestoreHostFocus,
  shadowFocusTarget,
} from '../../../internal/active-element.js';
import { callerFormatted } from '../../../internal/caller-format.js';
import { formatCsvNumber, localeDecimalMark, UNSAFE_LEADING } from '../../../internal/csv.js';
import { formControlTouchFontFloor } from '../../../internal/form-control/touch-font-floor.styles.js';
import { activeTint, focusRingOffsetInsetOffset } from '../../../internal/interactive-control.styles.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isHandledOrComposingKey, isRepeatedActivationKey } from '../../../internal/key-guards.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { NESTED_INTERACTIVE_SELECTOR } from '../../../internal/nested-interactive.js';
import { finiteInteger } from '../../../internal/numbers.js';
import type { DataGridCells } from './data-grid-cells.js';
import type { DataGridColumns } from './data-grid-columns.js';
import type { DataGridEditingAccess, DataGridEditingController } from './data-grid-editing.js';
import type { DataGridEditingKit } from './data-grid-editing-kit.js';
import { columnValue } from './data-grid-processing.js';
import type { DataGridProjection, GridHost, GridServices } from './data-grid-projection.js';
import {
  freezeSnapshot,
  isElementValue,
  isKey,
  keysEqual,
  safeText,
  typedKey,
} from './data-grid-support.js';
import type { DataGridCellAddress, DataGridCellRange, DataGridKey } from './data-grid-types.js';

/** Helpers already loaded by the grid chunk, handed to the lazy editing chunk instead of imported by it. */
const DATA_GRID_EDITING_KIT: DataGridEditingKit = Object.freeze({
  html,
  nothing,
  live,
  liveBooleanProperty,
  css,
  activeTint,
  focusRingOffsetInsetOffset,
  formControlTouchFontFloor,
  captureFocusContinuity,
  mayRestoreHostFocus,
  shadowFocusTarget,
  callerFormatted,
  finiteInteger,
  isHandledOrComposingKey,
  isRepeatedActivationKey,
  columnValue,
  freezeSnapshot,
  isElementValue,
  isKey,
  formatCsvNumber,
  localeDecimalMark,
  keysEqual,
  safeText,
  typedKey,
  nestedInteractiveSelector: NESTED_INTERACTIVE_SELECTOR,
  unsafeLeading: UNSAFE_LEADING,
});

export interface EditingBridgeHost<Row> extends GridHost<Row> {
  readonly editable: boolean;
  readonly cellSelection: boolean;
  readonly undoLimit: number;
  cellRange: DataGridCellRange | null;
}

export interface EditingBridgeHooks<Row> {
  readonly loadModule: () => Promise<typeof import('./data-grid-editing.js')>;
  readonly sourceRows: () => readonly Row[];
  readonly setData: (rows: readonly Row[]) => void;
  readonly focusedRow: () => number;
  readonly focusedColumn: () => number;
  readonly bodyElement: () => HTMLElement | undefined;
  readonly copyText: (text: string) => Promise<boolean>;
  readonly announce: (text: string) => void;
  readonly isMounting: () => boolean;
  readonly setUserCellRange: (range: DataGridCellRange | null) => void;
}

/** Coordinates lazy loading, lifecycle hooks, and host access for {@link DataGridEditingController}. */
export class DataGridEditingBridge<Row> {
  controller?: DataGridEditingController<Row>;
  pendingLoad?: Promise<void>;
  /** The limit that the last paste exceeded, until another paste is accepted. */
  private pasteLimit?: number;
  /** Report a failed import once. Retry after both editable and cell-selection turn off and one turns on again, and after a reconnect. */
  #attempted = false;

  constructor(
    private readonly host: EditingBridgeHost<Row>,
    private readonly services: GridServices<Row>,
    private readonly model: DataGridProjection<Row>,
    private readonly tracks: DataGridColumns<Row>,
    private readonly cells: DataGridCells<Row>,
    private readonly hooks: EditingBridgeHooks<Row>,
  ) {}

  get enabled(): boolean {
    return this.host.editable || this.host.cellSelection;
  }

  get active(): DataGridEditingController<Row> | undefined {
    return this.enabled ? this.controller : undefined;
  }

  get canUndo(): boolean {
    return this.active?.canUndo ?? false;
  }

  get canRedo(): boolean {
    return this.active?.canRedo ?? false;
  }

  get editingCell(): DataGridCellAddress | null {
    return this.active?.editingCell ?? null;
  }

  /** Why the last paste was refused, or an empty string. */
  get pasteNotice(): string {
    return this.active && this.pasteLimit !== undefined ? this.pasteLimitText(this.pasteLimit) : '';
  }

  private pasteLimitText(limit: number): string {
    return this.services.localize('largeDataLimit', undefined, {
      limit: getNumberFormat(this.services.effectiveLocale).format(limit),
    });
  }

  loadDefaultModule(): Promise<typeof import('./data-grid-editing.js')> {
    return import('./data-grid-editing.js');
  }

  /** Render read-only until editing loads; host `getUpdateComplete` awaits `pendingLoad`. */
  ensure(): void {
    if (!this.enabled) {
      this.#attempted = false;
      return;
    }
    if (this.controller || this.#attempted || !this.host.isConnected) return;
    this.#attempted = true;
    const load: Promise<void> = this.hooks.loadModule().then(
      ({ DataGridEditingController }) => {
        this.controller ??= new DataGridEditingController<Row>(
          this.host,
          this.#createAccess(),
          DATA_GRID_EDITING_KIT,
        );
        if (this.host.isConnected && this.enabled) this.services.requestRender();
      },
      () => {
        // Nothing was reported for a detached grid, so its reconnect may try again.
        if (this.pendingLoad === load && !this.host.isConnected) this.#attempted = false;
        // Suppress stale failures and raw import errors. Another load may already have installed editing.
        if (this.pendingLoad === load && !this.controller && this.host.isConnected && this.enabled) {
          this.services.emit('lr-editing-error', null);
        }
      },
    ).finally(() => {
      if (this.pendingLoad === load) this.pendingLoad = undefined;
    });
    this.pendingLoad = load;
  }

  disconnect(): void {
    this.#attempted = false;
    this.controller?.disconnect();
  }

  adoptStyles(): void {
    this.controller?.adoptEditingStyles();
  }

  invalidateCutModel(): void {
    this.controller?.invalidateModel();
  }

  reconcile(): void {
    this.controller?.reconcile();
  }

  afterUpdate(): void {
    if (this.enabled) this.controller?.hostUpdated();
    else this.controller?.release();
    this.ensure();
  }

  clearHistory(): void {
    this.controller?.clearHistory();
  }

  undo(): boolean {
    return this.active?.replayHistory('undo') ?? false;
  }

  redo(): boolean {
    return this.active?.replayHistory('redo') ?? false;
  }

  startEditing(rowKey: DataGridKey, columnId: string): boolean {
    return this.active?.startEditing(rowKey, columnId) ?? false;
  }

  stopEditing(cancel: boolean): boolean {
    return this.controller?.stopEditing(cancel) ?? true;
  }

  pasteText(text: string): number {
    return this.active?.pasteText(text) ?? 0;
  }

  copySelectedCells(): number {
    return this.active?.copySelectedCells() ?? 0;
  }

  #createAccess(): DataGridEditingAccess<Row> {
    return {
      requestRender: () => this.services.requestRender(),
      sourceRows: () => this.hooks.sourceRows(),
      setData: (rows) => this.hooks.setData(rows),
      rowIdentity: (row) => this.model.rowIdentity(row),
      rowForKey: (key, rowKey) => this.model.sourceProjection(rowKey).byKey.get(key),
      flatRootRow: (key) => (this.host.childRows ? undefined : (this.model.sourceProjection().byKey.get(key) ?? null)),
      transferRowIdentity: (previous, next) => this.model.transferRowIdentity(previous, next),
      displayItemAt: (position) => this.model.displayItemAt(position),
      displayPositionOf: (cell) => this.cells.displayPositionOf(cell),
      displayCount: () => this.model.displayCount,
      displayVersion: () => this.model.displayVersion,
      displayRowPosition: (key) =>
        this.model.displayIndexes.get(`row:${typeof key}:${String(key)}`) ?? -1,
      visibleColumns: () => this.model.visibleColumns,
      column: (id) => this.model.columnIndex.get(id)?.column,
      columnLabel: (column, id) => this.tracks.labelFor(column, id),
      focusedRow: () => this.hooks.focusedRow(),
      focusedColumn: () => this.hooks.focusedColumn(),
      setFocusedCell: (row, column) => this.cells.setEditingFocus(row, column),
      focusCell: (row, column) => this.cells.focusCell(row, column),
      bodyElement: () => this.hooks.bodyElement(),
      hasTextSelection: () => this.cells.hasTextSelection(),
      copyText: (text) => this.hooks.copyText(text),
      announce: (text) => this.hooks.announce(text),
      setPasteLimit: (limit) => {
        if (limit !== this.pasteLimit) {
          this.pasteLimit = limit;
          this.services.requestRender();
        }
        if (limit !== undefined) this.hooks.announce(this.pasteLimitText(limit));
      },
      isMounting: () => this.hooks.isMounting(),
      invalidMessage: () => this.services.localize('valueInvalid'),
      emptyChoiceLabel: () => this.services.localize('dataGridEditorNoValue'),
      locale: () => this.services.effectiveLocale,
      direction: () => this.services.effectiveDirection,
      setUserCellRange: (range) => this.hooks.setUserCellRange(range),
      emitEditRequest: (detail, init: { cancelable: true }) =>
        this.services.emit('lr-cell-edit-request', detail, init),
      emitEdit: (detail) => {
        this.services.emit('lr-cell-edit', detail);
      },
      emitEditInvalid: (detail) => {
        this.services.emit('lr-cell-edit-invalid', detail);
      },
      emitCopy: (text) => {
        this.services.emit('lr-copy', Object.freeze({ ok: true as const, text }));
      },
    };
  }
}
