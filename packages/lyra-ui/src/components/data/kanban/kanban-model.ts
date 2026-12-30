import { PUBLIC_COLLECTION_ENTRY_LIMIT } from '../../../internal/collection-policy.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

/** One board column. `limit` is its work-in-progress limit, counted across every lane. */
export interface LyraKanbanColumn {
  readonly id: string;
  readonly label: string;
  /** Work-in-progress limit. A negative, fractional or non-finite value means no limit. */
  readonly limit?: number;
}

/** One swimlane: a horizontal band crossing every column. */
export interface LyraKanbanLane {
  readonly id: string;
  readonly label: string;
}

/** One card. Order within a cell follows the order of the `cards` array. */
export interface LyraKanbanCard {
  readonly id: string;
  /** Id of the column holding the card. */
  readonly column: string;
  /** Id of the lane holding the card. Ignored while the board has no lanes. */
  readonly lane?: string;
  /** Names the card visibly (by default) and in every announcement. */
  readonly label: string;
  readonly description?: string;
  /** A disabled card stays focusable but cannot be picked up. */
  readonly disabled?: boolean;
}

/** A card position: column, lane (`null` without lanes) and 0-based index in that cell. */
export interface LyraKanbanPlacement {
  readonly column: string;
  readonly lane: string | null;
  readonly index: number;
}

interface KanbanColumnModel {
  readonly id: string;
  readonly label: string;
  readonly limit: number | null;
}

interface KanbanLaneModel {
  readonly id: string | null;
  readonly label: string;
}

export interface KanbanModel {
  readonly columns: readonly KanbanColumnModel[];
  /** Always at least one entry; a board without lanes has one `null` lane. */
  readonly lanes: readonly KanbanLaneModel[];
  readonly hasLanes: boolean;
  /** Whether trailing lanes were left out to keep columns times lanes within the cell limit. */
  readonly lanesTruncated?: boolean;
  /** Committed cards per cell key, in array order. */
  readonly cells: ReadonlyMap<string, readonly LyraKanbanCard[]>;
  /** Every rendered card by id with its committed placement. */
  readonly placements: ReadonlyMap<string, LyraKanbanPlacement & { readonly card: LyraKanbanCard }>;
}

/** The stable key of the cell at `column` x `lane`. The trailing length keeps two pairs apart whose
 *  ids contain the separator. */
export function cellKey(column: string, lane: string | null): string {
  return `${column}\u0000${lane ?? ''}\u0000${column.length}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  try {
    const value = record[key];
    return typeof value === 'string' ? value : undefined;
  } catch {
    return undefined;
  }
}

function nonBlank(value: string | undefined): value is string {
  if (value === undefined || value.length === 0) return false;
  const first = value.charCodeAt(0);
  // Only printable ASCII is known to be no white space without a trim.
  return (first > 32 && first < 127) || value.trim() !== '';
}

const modelColumnCounts = new WeakMap<KanbanModel, Map<string, number>>();

/** @internal A finite whole number at or above zero, otherwise no limit. */
export function columnLimit(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function admitList<T>(source: unknown, admit: (record: Record<string, unknown>) => T | null, id: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const entry of isRuntimeArray(source) ? (source as readonly unknown[]) : []) {
    if (!isRecord(entry)) continue;
    const item = admit(entry);
    if (!item || seen.has(id(item))) continue;
    seen.add(id(item));
    out.push(item);
  }
  return out;
}

/** The card's spoken and default visible name: its label, or its id when the label is blank. */
export function cardLabel(card: LyraKanbanCard): string {
  const label = readString(card as unknown as Record<string, unknown>, 'label');
  return nonBlank(label) ? label : card.id;
}

/**
 * Admits the caller's collections. The first column, lane and card per id wins; a record without
 * a nonblank string id is skipped; a card naming an unknown column (or, with lanes, an unknown
 * lane) is not placed. A blank label falls back to the id. The leading lanes that keep columns times
 * lanes within the collection entry limit (always at least one) are admitted.
 */
export function buildKanbanModel(columns: unknown, lanes: unknown, cards: unknown): KanbanModel {
  const columnList = admitList<KanbanColumnModel>(columns, (record) => {
    const id = readString(record, 'id');
    if (!nonBlank(id)) return null;
    const label = readString(record, 'label');
    let limit: unknown;
    try {
      limit = record['limit'];
    } catch {
      limit = undefined;
    }
    return { id, label: nonBlank(label) ? label : id, limit: columnLimit(limit) };
  }, (column) => column.id);
  const laneList = admitList<KanbanLaneModel & { id: string }>(lanes, (record) => {
    const id = readString(record, 'id');
    if (!nonBlank(id)) return null;
    const label = readString(record, 'label');
    return { id, label: nonBlank(label) ? label : id };
  }, (lane) => lane.id);
  const laneLimit = Math.max(1, Math.floor(PUBLIC_COLLECTION_ENTRY_LIMIT / Math.max(1, columnList.length)));
  const lanesTruncated = laneList.length > laneLimit;
  if (lanesTruncated) laneList.length = laneLimit;
  const hasLanes = laneList.length > 0;
  const laneModels: readonly KanbanLaneModel[] = hasLanes ? laneList : [{ id: null, label: '' }];
  const cells = new Map<string, LyraKanbanCard[]>();
  const counts = new Map<string, number>();
  // Nested lookup avoids per-card string concatenation (`cellKey`) across thousands of cards.
  const cellByCol = new Map<string, LyraKanbanCard[]>();
  const cellByColLane = hasLanes ? new Map<string, Map<string, LyraKanbanCard[]>>() : undefined;
  for (const column of columnList) {
    counts.set(column.id, 0);
    if (cellByColLane) {
      const byLane = new Map<string, LyraKanbanCard[]>();
      cellByColLane.set(column.id, byLane);
      for (const lane of laneList) {
        const list: LyraKanbanCard[] = [];
        cells.set(cellKey(column.id, lane.id), list);
        byLane.set(lane.id, list);
      }
    } else {
      const list: LyraKanbanCard[] = [];
      cells.set(cellKey(column.id, null), list);
      cellByCol.set(column.id, list);
    }
  }
  const placements = new Map<string, LyraKanbanPlacement & { card: LyraKanbanCard }>();
  if (isRuntimeArray(cards) && columnList.length > 0) {
    const source = cards as readonly unknown[];
    let lastColId: string | undefined;
    let lastCell: LyraKanbanCard[] | undefined;
    for (let index = 0; index < source.length; index += 1) {
      const entry = source[index];
      if (typeof entry !== 'object' || entry === null) continue;
      const record = entry as Record<string, unknown>;
      let id: unknown;
      let column: unknown;
      let laneRaw: unknown;
      try {
        id = record['id'];
        column = record['column'];
        if (cellByColLane) laneRaw = record['lane'];
      } catch {
        continue;
      }
      if (typeof id !== 'string' || !nonBlank(id) || typeof column !== 'string' || placements.has(id)) continue;
      let cell: LyraKanbanCard[] | undefined;
      let lane: string | null = null;
      if (cellByColLane) {
        if (typeof laneRaw !== 'string') continue;
        cell = cellByColLane.get(column)?.get(laneRaw);
        lane = laneRaw;
      } else {
        cell = column === lastColId ? lastCell : cellByCol.get(column);
        if (cell) {
          lastColId = column;
          lastCell = cell;
        }
      }
      if (!cell) continue;
      const card = entry as LyraKanbanCard;
      placements.set(id, { card, column, lane, index: cell.length });
      cell.push(card);
    }
    for (const column of columnList) {
      if (cellByColLane) {
        let total = 0;
        for (const list of cellByColLane.get(column.id)!.values()) total += list.length;
        counts.set(column.id, total);
      } else {
        counts.set(column.id, cellByCol.get(column.id)!.length);
      }
    }
  }
  const model: KanbanModel = { columns: columnList, lanes: laneModels, hasLanes, lanesTruncated, cells, placements };
  modelColumnCounts.set(model, counts);
  return model;
}

/** Number of placed cards in `column` across every lane. */
export function columnCount(model: KanbanModel, column: string): number {
  const cached = modelColumnCounts.get(model);
  if (cached) return cached.get(column) ?? 0;
  let count = 0;
  for (const lane of model.lanes) count += model.cells.get(cellKey(column, lane.id))?.length ?? 0;
  return count;
}

/** The cells with `cardId` moved from its committed placement to `to` (index clamped). */
export function previewCells(
  model: KanbanModel,
  cardId: string,
  to: LyraKanbanPlacement,
): ReadonlyMap<string, readonly LyraKanbanCard[]> {
  const from = model.placements.get(cardId);
  const targetKey = cellKey(to.column, to.lane);
  if (!from || !model.cells.has(targetKey)) return model.cells;
  const cells = new Map(model.cells);
  const sourceKey = cellKey(from.column, from.lane);
  const source = cells.get(sourceKey)!.slice();
  source.splice(from.index, 1);
  cells.set(sourceKey, source);
  const target = sourceKey === targetKey ? source : cells.get(targetKey)!.slice();
  target.splice(Math.max(0, Math.min(to.index, target.length)), 0, from.card);
  cells.set(targetKey, target);
  return cells;
}

/**
 * The caller's `cards` array with `cardId` moved to `to`: a new array whose moved entry is a shallow
 * copy carrying the new column (and lane), every other entry, including skipped invalid records,
 * kept by reference and in order. The source array is never mutated. Only the admitted entry is
 * replaced, so a repeated reference to the same object stays in the array; a skipped record
 * carrying the moved card's id is kept after the moved entry, so the moved card stays the one
 * admitted when the result is assigned back.
 */
export function applyKanbanMove(
  source: readonly unknown[],
  model: KanbanModel,
  cardId: string,
  to: LyraKanbanPlacement,
): unknown[] {
  const from = model.placements.get(cardId);
  if (!from) return source.slice();
  // Read the two insertion neighbours directly, skipping the card at its old position.
  const target = model.cells.get(cellKey(to.column, to.lane)) ?? [];
  const sameCell = from.column === to.column && from.lane === to.lane;
  const position = Math.max(0, Math.min(to.index, target.length - (sameCell ? 1 : 0)));
  const neighbour = (index: number) => target[sameCell && index >= from.index ? index + 1 : index];
  const before = neighbour(position);
  const after = neighbour(position - 1);
  // A spread alone drops a class's id and label getters.
  const moved = { ...from.card, id: cardId, column: to.column };
  if (!Object.hasOwn(moved, 'label')) moved.label = cardLabel(from.card);
  if (model.hasLanes && to.lane !== null) moved.lane = to.lane;
  const result = source.slice();
  const admitted = result.indexOf(from.card);
  if (admitted >= 0) result.splice(admitted, 1);
  let at: number;
  if (before !== undefined) at = result.indexOf(before);
  else if (after !== undefined) at = result.indexOf(after) + 1;
  else at = result.length;
  const insertAt = at < 0 ? result.length : at;
  // Skipped records with the moved card's id that would now precede it move to just after it, in
  // their order; every admitted entry keeps its place.
  const shadowed: unknown[] = [];
  const kept: unknown[] = [];
  for (let index = 0; index < insertAt; index += 1) {
    const entry = result[index];
    if (isRecord(entry) && readString(entry, 'id') === cardId) shadowed.push(entry);
    else kept.push(entry);
  }
  return [...kept, moved, ...shadowed, ...result.slice(insertAt)];
}
