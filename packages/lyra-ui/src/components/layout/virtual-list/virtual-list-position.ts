import {
  isIndexedSource, keyOfIdentity, type VirtualListKey, type VirtualListMeasurementsController,
} from './virtual-list-measurements.js';
import { indexOfSourceKey, sourceRowLoading } from '../../../internal/virtual-list-source.js';
import type { LyraVirtualListSource } from './virtual-list-types.js';

interface PositionDeps<T> {
  readonly source: () => LyraVirtualListSource<T>;
  readonly hasKeyFunction: () => boolean;
  readonly identityAt: (index: number) => string;
  readonly indexOfId: (id: VirtualListKey) => number;
  readonly physicalScroll: (offset: number, viewport: number) => number;
}

interface PositionRow {
  readonly index: number;
  readonly identity: string;
}

/** What a scroll to a row shows at the edge of the view. */
interface RowEdge {
  /** The start of the row at the start of the view, below what covers it, or else the end at the end. */
  readonly atStart: boolean;
  readonly inset: number;
}

/** A jump and the row it goes to. */
export interface RowJump extends PositionRow {
  readonly align: 'start' | 'end' | 'auto';
  readonly activeItemId?: VirtualListKey | undefined;
  /** The row is a placeholder, so neither its key nor its height is final. */
  readonly loading: boolean;
}

/** A jump whose position is still corrected. */
export interface PendingJump<T> extends RowJump {
  index: number;
  identity: string;
  loading: boolean;
  source: LyraVirtualListSource<T>;
  keyFunction?: ((item: T, index: number) => string | number) | undefined;
  lastMeasurementGeneration: number;
  /** The list has no layout box yet. */
  waitsForBox?: boolean;
  /** The place of the row is final, so the jump is only kept in case the browser drops its scroll, or
   *  adds a step of the one before. */
  recovery?: boolean;
}

/** Knows the row the list is heading for or holding, and finds it again while the rows change. */
export class ListPosition<T> {
  /** The row of the last jump, once nothing has to correct its position. */
  aim: RowJump | undefined;
  #rows: readonly { readonly row: PositionRow; readonly offset: number }[] = [];
  #top = 0;
  #interrupted: RowJump | undefined;
  #edge: RowEdge = { atStart: true, inset: 0 };
  #beyond: number | undefined;
  #goal = 0;

  constructor(
    private readonly measurements: VirtualListMeasurementsController<T>,
    private readonly deps: PositionDeps<T>,
  ) {}

  /** A jump to row `index` as it is now. */
  jumpTo(index: number, align: RowJump['align'], activeItemId?: VirtualListKey): RowJump {
    return { index, identity: this.deps.identityAt(index), align, activeItemId, loading: this.rowLoading(index) };
  }

  /** The position that shows row `index` at an edge of the view. */
  edgeOf(index: number, { atStart, inset }: RowEdge, viewport: number): number {
    return atStart ? this.measurements.offsetAt(index) - inset : this.measurements.rowBottomAt(index) - viewport;
  }

  /** Where the scrollbar ends after a scroll to it. The length of a very long list changes that too. An outer scroller can also end before the list starts. */
  #goalOf(index: number, viewport: number): number {
    const source = this.deps.source();
    const total = this.measurements.offsetAt(isIndexedSource(source) ? source.count : source.length);
    const goal = Math.min(total - viewport + (this.#beyond ?? 0), this.edgeOf(index, this.#edge, viewport));
    return this.deps.physicalScroll(this.#beyond === undefined ? Math.max(0, goal) : goal, viewport);
  }

  /** Notes a scroll to row `index`. `beyond` is how much further than the end of the list an outer scroller goes. */
  sent(index: number, edge: RowEdge, viewport: number, beyond: number | undefined): void {
    this.#edge = edge;
    this.#beyond = beyond;
    this.#goal = this.#goalOf(index, viewport);
  }

  /** Which edge the last scroll used, including the choice made for automatic alignment. */
  get alignsEnd(): boolean {
    return !this.#edge.atStart;
  }

  /** Whether the last scroll would have to end somewhere else to show row `index`. */
  goalMoved(index: number, viewport: number): boolean {
    return Math.abs(this.#goalOf(index, viewport) - this.#goal) > 0.5;
  }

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
    this.#interrupted = onItsWay && this.#keyed ? jump : undefined;
    const placed = (row: PositionRow) => ({ row, offset: this.measurements.offsetAt(row.index, Infinity) });
    this.#rows = !this.#keyed ? [] : drawn.map(placed)
      .filter(({ row, offset }) => offset < top + height && offset + this.measurements.rowHeightOf(row.identity) > top);
    if (jump && this.#keyed && !this.#rows.length) this.#rows = [placed(jump)];
  }

  forget(): void {
    this.#rows = [];
    this.#interrupted = undefined;
  }

  /** After the change: the jump to go on with, or else the position to scroll to. */
  take(): { readonly jump?: RowJump | undefined; readonly target?: number | undefined } {
    const jump = this.#interrupted;
    const index = jump ? this.#rowOf(jump) : -1;
    const target = this.target;
    this.forget();
    return jump && index >= 0 ? { jump: { ...jump, index } } : { target };
  }

  #identityAt(index: number): string | undefined {
    const source = this.deps.source();
    return index >= 0 && index < (isIndexedSource(source) ? source.count : source.length) ? this.deps.identityAt(index) : undefined;
  }

  /** Where the row of a jump is now, or -1. The key of a row that is still loading does not tell. */
  #rowOf({ index, identity, activeItemId }: RowJump): number {
    if (activeItemId !== undefined) return this.deps.indexOfId(activeItemId);
    return this.#identityAt(index) === identity ? index : this.#indexOf(identity);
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

  /** Where the row of a jump that is on its way is after a change of the list, or -1. */
  follow(jump: RowJump, replaced: boolean): number {
    // A row that was still loading gets its own key with its data.
    const loads = jump.loading && jump.activeItemId === undefined && this.#identityAt(jump.index) !== undefined;
    return replaced && !loads ? this.#rowOf(jump) : jump.index;
  }

  /** `take()` gives this jump back, so that the list goes to its row at once. */
  interrupt(jump: RowJump | undefined): void {
    this.aim = this.#interrupted = jump;
  }

  /** The row a pending jump aims at, or -1 once it is gone. */
  find(jump: PendingJump<T>): number {
    const source = this.deps.source();
    const indexed = isIndexedSource(source);
    let index = jump.activeItemId !== undefined
      ? this.deps.indexOfId(jump.activeItemId)
      : indexed || this.measurements.uniformUnkeyed ? jump.index : this.measurements.identityIndices.get(jump.identity) ?? -1;
    const identity = this.#identityAt(index);
    if (identity !== jump.identity) {
      if (jump.loading && identity !== undefined && index === jump.index) {
        // A row that was still loading gets its own key with its data.
        jump.identity = identity;
      } else {
        // An indexed source can change in place.
        if (!indexed) return -1;
        if (jump.activeItemId === undefined) index = this.#indexOf(jump.identity);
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
