import { createInputMemo } from '../../../internal/input-memo.js';
import { finiteCount } from '../../../internal/numbers.js';
import type { DataGridEditingController } from './data-grid-editing.js';
import { applyCellPatches } from './data-grid-io.js';
import type {
  DataGridProjection,
  GridColumnState,
  GridFocus,
  GridHost,
  GridScroll,
  GridServices,
} from './data-grid-projection.js';
import { DATA_GRID_TREE_NODE_LIMIT, freezeSnapshot } from './data-grid-support.js';
import type {
  DataGridCellAddress,
  DataGridCellPatch,
  DataGridKey,
  DataGridPinSide,
} from './data-grid-types.js';

export const DATA_GRID_IMMUTABLE_EVENTS = Object.freeze([
  'lr-request',
  'request',
  'lr-column-move',
  'lr-data-error',
  'lr-cell-click',
  'lr-cell-contextmenu',
]);

export const DATA_GRID_IDENTITY_EVENT_PROPERTIES: Readonly<{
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

const EMPTY_ROWS: readonly never[] = Object.freeze([]);

/** Live host state read and written by the grid service adapters. */
export interface GridAdapterTarget<Row> {
  readonly rawData: () => readonly Row[];
  readonly maxRows: () => number;
  readonly maxMultiSort: () => number;
  readonly effectiveDirection: () => 'ltr' | 'rtl';
  readonly effectiveLocale: () => string;
  readonly requestRender: () => void;
  readonly localize: GridHost<Row>['localize'];
  readonly emit: GridHost<Row>['emit'];
}

/** Reactive column state accessors shared with `DataGridProjection`, `DataGridColumns`, and `DataGridHeader`. */
export interface GridColumnStateAccess {
  getVisibility(): Map<string, boolean>;
  setVisibility(value: Map<string, boolean>): void;
  getPinning(): Map<string, DataGridPinSide>;
  setPinning(value: Map<string, DataGridPinSide>): void;
  getWidths(): Map<string, number>;
  setWidths(value: Map<string, number>): void;
  getFilterId(): string | null;
  setFilterId(value: string | null): void;
  getMenuId(): string | null;
  setMenuId(value: string | null): void;
  getResizeId(): string | undefined;
  setResizeId(value: string | undefined): void;
  getDragGhost(): string;
  setDragGhost(value: string): void;
  getChooserOpen(): boolean;
  setChooserOpen(value: boolean): void;
}

/** Reactive scroll-field accessors shared with `DataGridViewport` and `DataGridBody`. */
export interface GridScrollAccess {
  readonly getBody: () => HTMLElement | undefined;
  readonly getTop: () => number;
  readonly setTop: (value: number) => void;
  readonly getInlineOffset: () => number;
  readonly setInlineOffset: (value: number) => void;
  readonly getHeight: () => number;
  readonly setHeight: (value: number) => void;
  readonly notify: (name: PropertyKey, previous: unknown) => void;
}

/** Reactive focus and active-editor accessors shared across grid controllers. */
export interface GridFocusAccess<Row> {
  readonly getRow: () => number;
  readonly setRow: (value: number) => void;
  readonly getColumn: () => number;
  readonly setColumn: (value: number) => void;
  readonly getEditor: () => DataGridEditingController<Row> | undefined;
}

/** Builds the shared `GridServices` facade bound to the host element. */
export function createGridServices<Row>(target: GridAdapterTarget<Row>): GridServices<Row> {
  return {
    get rawData() { return target.rawData(); },
    get rowLimit() { return Math.max(1, finiteCount(target.maxRows(), DATA_GRID_TREE_NODE_LIMIT, 100_000)); },
    get sortLimit() { return finiteCount(target.maxMultiSort()); },
    get effectiveDirection() { return target.effectiveDirection(); },
    get effectiveLocale() { return target.effectiveLocale(); },
    requestRender: target.requestRender,
    localize: target.localize,
    emit: target.emit,
  };
}

/** Builds the shared `GridColumnState` facade bound to host reactive state. */
export function createGridColumnState(access: GridColumnStateAccess): GridColumnState {
  return {
    get visibility() { return access.getVisibility(); },
    set visibility(value) { access.setVisibility(value); },
    get pinning() { return access.getPinning(); },
    set pinning(value) { access.setPinning(value); },
    get widths() { return access.getWidths(); },
    set widths(value) { access.setWidths(value); },
    get filterId() { return access.getFilterId(); },
    set filterId(value) { access.setFilterId(value); },
    get menuId() { return access.getMenuId(); },
    set menuId(value) { access.setMenuId(value); },
    get resizeId() { return access.getResizeId(); },
    set resizeId(value) { access.setResizeId(value); },
    get dragGhost() { return access.getDragGhost(); },
    set dragGhost(value) { access.setDragGhost(value); },
    get chooserOpen() { return access.getChooserOpen(); },
    set chooserOpen(value) { access.setChooserOpen(value); },
  };
}

/** Builds the shared `GridScroll` facade that coordinates silent and reactive scroll updates. */
export function createGridScroll(access: GridScrollAccess): GridScroll {
  const write = (
    name: 'bodyScrollTop' | 'bodyScrollInlineOffset' | 'viewportHeight',
    read: () => number,
    assign: (value: number) => void,
    value: number,
  ): void => {
    const previous = read();
    assign(value);
    if (previous !== value) access.notify(name, previous);
  };
  return {
    get body() { return access.getBody(); },
    get top() { return access.getTop(); },
    set top(value: number) { write('bodyScrollTop', access.getTop, access.setTop, value); },
    get inlineOffset() { return access.getInlineOffset(); },
    set inlineOffset(value: number) {
      write('bodyScrollInlineOffset', access.getInlineOffset, access.setInlineOffset, value);
    },
    get height() { return access.getHeight(); },
    set height(value: number) { write('viewportHeight', access.getHeight, access.setHeight, value); },
    setSilent(name, value) {
      if (name === 'bodyScrollTop') access.setTop(value);
      else if (name === 'bodyScrollInlineOffset') access.setInlineOffset(value);
      else access.setHeight(value);
    },
    notifyScroll: access.notify,
  };
}

/** Builds the shared `GridFocus` facade bound to host roving-focus coordinates. */
export function createGridFocus<Row>(access: GridFocusAccess<Row>): GridFocus<Row> {
  return {
    get row() { return access.getRow(); },
    set row(value: number) { access.setRow(value); },
    get column() { return access.getColumn(); },
    set column(value: number) { access.setColumn(value); },
    get editor() { return access.getEditor(); },
  };
}

/** Tracks pending O(1) `updateCells()` row replacements and lazily resolves `selectedRows`. */
export class DataGridRowPatchStore<Row> {
  #pending?: Map<DataGridKey, Row>;
  #version = 0;

  get hasPending(): boolean {
    return this.#pending !== undefined && this.#pending.size > 0;
  }

  record(key: DataGridKey, nextRow: Row): void {
    (this.#pending ??= new Map()).set(key, nextRow);
    this.#version += 1;
  }

  clear(): void {
    if (!this.#pending) return;
    this.#pending = undefined;
    this.#version += 1;
  }

  /** Flushes pending O(1) cell patches into a replacement frozen `data` snapshot. */
  materialize(current: readonly Row[], model: DataGridProjection<Row>): readonly Row[] {
    const patches = this.#pending;
    if (!patches || patches.size === 0) return current;
    this.#pending = undefined;
    this.#version += 1;
    const next = current.map((row) => {
      const key = model.rowIdentity(row);
      return key !== undefined && patches.has(key) ? patches.get(key)! : row;
    });
    return Object.freeze(next);
  }

  readonly #selectedRowsMemo = createInputMemo(
    (
      _rows: readonly Row[],
      keys: readonly DataGridKey[],
      _patchVersion: number,
      model: DataGridProjection<Row>,
    ): readonly Row[] => {
      if (keys.length === 0) return EMPTY_ROWS;
      if (keys.length === 1) {
        const key = keys[0]!;
        const row = this.#pending?.get(key) ?? model.sourceProjection().byKey.get(key);
        return row === undefined ? EMPTY_ROWS : Object.freeze([row]);
      }
      const { byKey } = model.sourceProjection();
      const matched: Row[] = [];
      for (let index = 0; index < keys.length; index += 1) {
        const row = byKey.get(keys[index]!);
        if (row !== undefined) matched.push(row);
      }
      if (matched.length <= 1) return matched.length === 0 ? EMPTY_ROWS : Object.freeze(matched);
      const positions = model.sourceIndexMap();
      matched.sort((left, right) => positions.get(left)! - positions.get(right)!);
      return freezeSnapshot(matched);
    },
  );

  /** Resolves selected rows in O(1) for 0–1 keys without flushing patches or indexing all rows. */
  resolveSelectedRows(
    model: DataGridProjection<Row>,
    keys: readonly DataGridKey[],
    materialize: () => void,
  ): readonly Row[] {
    if (keys.length === 0) return EMPTY_ROWS;
    // Applied before the memo reads its inputs: it replaces the rows they are compared by.
    if (keys.length > 1 && this.hasPending) materialize();
    return this.#selectedRowsMemo(model.allSourceRows, keys, this.#version, model);
  }

  /** Applies targeted cell patches via `applyCellPatches()` while keeping full-data fallback intact. */
  updateCells(
    host: GridHost<Row>,
    model: DataGridProjection<Row>,
    editingCell: DataGridCellAddress | null,
    options: {
      readonly sourceRows: () => readonly Row[];
      readonly hasTruncatedSource: boolean;
      readonly patchCellText: (pos: number, id: string, text: string, title?: string, align?: string) => boolean;
      readonly materialize: () => void;
      readonly setData: (rows: readonly Row[]) => void;
      readonly requestRender: () => void;
    },
    patches: readonly DataGridCellPatch[],
  ): number {
    return applyCellPatches(
      {
        host,
        model,
        editingCell,
        hasTruncatedSource: options.hasTruncatedSource,
        patchCellText: options.patchCellText,
        recordRowPatch: (key, nextRow) => { this.record(key, nextRow); },
        applyFullDataPatch: (updated) => {
          options.materialize();
          const base = options.sourceRows();
          options.setData(
            base.map((row) => {
              const key = model.rowIdentity(row);
              return key !== undefined && updated.has(key) ? updated.get(key)! : row;
            }),
          );
        },
        requestRender: options.requestRender,
      },
      patches,
    );
  }
}
