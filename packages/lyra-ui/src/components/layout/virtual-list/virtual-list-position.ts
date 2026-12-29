import {
  isIndexedSource, keyOfIdentity, type VirtualListKey, type VirtualListMeasurementsController,
} from './virtual-list-measurements.js';
import { indexOfSourceKey, sourceRowLoading } from './virtual-list-source.js';
import type { LyraVirtualListSource } from './virtual-list-types.js';

interface PositionDeps<T> {
  readonly source: () => LyraVirtualListSource<T>;
  readonly hasKeyFunction: () => boolean;
  readonly identityAt: (index: number) => string;
  readonly activeIndex: () => number;
}

interface PositionRow {
  readonly index: number;
  readonly identity: string;
}

/** A jump and the row it goes to. */
export interface RowJump extends PositionRow {
  readonly align: 'start' | 'end' | 'auto';
  readonly activeItemId?: VirtualListKey | undefined;
}

/** A jump whose position is still corrected. */
export interface PendingJump<T> extends RowJump {
  index: number;
  identity: string;
  /** The row is a placeholder, so neither its key nor its height is final. */
  loading: boolean;
  source: LyraVirtualListSource<T>;
  keyFunction?: ((item: T, index: number) => string | number) | undefined;
  lastMeasurementGeneration: number;
  /** The list has no layout box yet. */
  waitsForBox?: boolean;
  /** The place of the row is final, so the jump is only kept in case the browser drops its scroll. */
  recovery?: boolean;
}

/** Knows the row the list is heading for or holding, and finds it again while the rows change. */
export class ListPosition<T> {
  /** The row of the last jump, once nothing has to correct its position. */
  aim: RowJump | undefined;
  #rows: readonly { readonly row: PositionRow; readonly offset: number }[] = [];
  #top = 0;
  #interrupted: RowJump | undefined;

  constructor(
    private readonly measurements: VirtualListMeasurementsController<T>,
    private readonly deps: PositionDeps<T>,
  ) {}

  /** Only rows with keys of their own can be found again. */
  get #keyed(): boolean {
    const source = this.deps.source();
    if (!isIndexedSource(source)) return this.deps.hasKeyFunction();
    return !this.deps.hasKeyFunction() && !!source.keyAt && !!source.indexOfKey;
  }

  /** Before the rows change: notes those of `drawn` in view, and a jump that is still on its way. Right
   *  after an instant jump none of them is in view yet, and the row of the jump gives the position. */
  note(drawn: readonly PositionRow[], top: number, height: number, jump: RowJump | undefined, onItsWay: boolean): void {
    this.#top = top;
    this.#interrupted = onItsWay ? jump : undefined;
    const placed = (row: PositionRow) => ({ row, offset: this.measurements.offsetAt(row.index) });
    this.#rows = !this.#keyed ? [] : drawn.map(placed)
      .filter(({ row, offset }) => offset < top + height && this.measurements.rowBottomAt(row.index) > top);
    if (jump && this.#keyed && !this.#rows.length) this.#rows = [placed(jump)];
  }

  forget(): void {
    this.#rows = [];
    this.#interrupted = undefined;
  }

  /** After the change: the jump to go on with, or else the position to scroll to. */
  take(): { readonly jump?: RowJump | undefined; readonly target?: number | undefined } {
    const jump = this.#interrupted;
    const index = jump ? this.#indexOf(jump.identity) : -1;
    const target = this.target;
    this.forget();
    return jump && index >= 0 ? { jump: { ...jump, index } } : { target };
  }

  /** Where the row is now, or -1. */
  #indexOf(identity: string): number {
    if (!this.#keyed) return -1;
    const source = this.deps.source();
    return isIndexedSource(source)
      ? indexOfSourceKey(source, keyOfIdentity(identity))
      : this.measurements.identityIndices.get(identity) ?? -1;
  }

  /** The scroll position that leaves the first noted row that still exists where it was, if it has
   *  moved. It is negative while an outer scroller shows what stands before the list. */
  get target(): number | undefined {
    for (const { row, offset } of this.#rows) {
      const index = this.#indexOf(row.identity);
      if (index < 0) continue;
      const moved = this.measurements.offsetAt(index) - offset;
      return Math.abs(moved) < 0.5 ? undefined : this.#top + moved;
    }
    return undefined;
  }

  /** The row a pending jump aims at, or -1 once it is gone. */
  find(jump: PendingJump<T>): number {
    const source = this.deps.source();
    const indexed = isIndexedSource(source);
    let index = jump.activeItemId !== undefined
      ? this.deps.activeIndex()
      : indexed || this.measurements.uniformUnkeyed ? jump.index : this.measurements.identityIndices.get(jump.identity) ?? -1;
    const identity = index >= 0 && index < (indexed ? source.count : source.length) ? this.deps.identityAt(index) : undefined;
    if (identity !== jump.identity) {
      if (jump.loading && identity !== undefined) {
        // A row that was still loading gets its own key with its data.
        jump.identity = identity;
      } else {
        // An indexed source can change in place.
        index = indexed && jump.activeItemId === undefined ? this.#indexOf(jump.identity) : -1;
        if (index < 0) return -1;
        jump.index = index;
        jump.identity = this.deps.identityAt(index);
        jump.recovery = false;
        jump.lastMeasurementGeneration = -1;
      }
    }
    jump.loading = this.rowLoading(index);
    return index;
  }

  rowLoading(index: number): boolean {
    const source = this.deps.source();
    return !this.deps.hasKeyFunction() && isIndexedSource(source) && sourceRowLoading(source, index);
  }
}
