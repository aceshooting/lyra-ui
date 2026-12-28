import { createInputMemo } from '../../../internal/input-memo.js';
import { applyCellPatches } from './data-grid-io.js';
import type {
  DataGridProjection,
  GridHost,
  GridScroll,
} from './data-grid-projection.js';
import { freezeSnapshot } from './data-grid-support.js';
import type {
  DataGridCellAddress,
  DataGridCellPatch,
  DataGridKey,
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

/** Tracks pending O(1) `updateCells()` row replacements and lazily resolves `selectedRows`. */
export class DataGridRowPatchStore<Row> {
  /** Each replacement keeps the row of `data` it stands for: a key can name another row by the time it is applied. */
  #pending?: Map<DataGridKey, { readonly origin: Row; readonly row: Row }>;
  /** The projection whose keys the pending replacements use. */
  #projection?: unknown;
  #version = 0;

  get hasPending(): boolean {
    return this.#pending !== undefined && this.#pending.size > 0;
  }

  #record(key: DataGridKey, previous: Row, row: Row): void {
    this.#pending ??= new Map();
    this.#pending.set(key, { origin: this.#pending.get(key)?.origin ?? previous, row });
    this.#version += 1;
  }

  /** Whether the pending replacements belong to an earlier projection, which no longer shows them. */
  #outdated(model: DataGridProjection<Row>): boolean {
    return this.hasPending && model.sourceProjection() !== this.#projection;
  }

  clear(): void {
    if (!this.#pending) return;
    this.#pending = undefined;
    this.#version += 1;
  }

  /** Flushes pending O(1) cell patches into a replacement frozen `data` snapshot. */
  materialize(current: readonly Row[]): readonly Row[] {
    const patches = this.#pending;
    if (!patches || patches.size === 0) return current;
    this.#pending = undefined;
    this.#version += 1;
    const replaced = new Map([...patches.values()].map(({ origin, row }) => [origin, row]));
    return Object.freeze(current.map((row) => replaced.get(row) ?? row));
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
        const row = this.#pending?.get(key)?.row ?? model.sourceProjection().byKey.get(key);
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
    if (this.hasPending && (keys.length > 1 || this.#outdated(model))) materialize();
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
    if (this.#outdated(model)) options.materialize();
    this.#projection = model.sourceProjection();
    return applyCellPatches(
      {
        host,
        model,
        editingCell,
        hasTruncatedSource: options.hasTruncatedSource,
        patchCellText: options.patchCellText,
        recordRowPatch: (key, previous, nextRow) => { this.#record(key, previous, nextRow); },
        applyFullDataPatch: (replaced) => {
          options.materialize();
          options.setData(options.sourceRows().map((row) => replaced.get(row) ?? row));
        },
        requestRender: options.requestRender,
      },
      patches,
    );
  }
}
