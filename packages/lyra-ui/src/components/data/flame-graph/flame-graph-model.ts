import { foldCase } from '../../../internal/search-haystack.js';
import { literalSetConverter } from '../../../internal/converters.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  isPlainDataRecord,
  readOwnArrayLength,
} from '../../../internal/data-descriptors.js';
import { finiteAdd, finiteNumber } from '../../../internal/numbers.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

/** Display orientation of `<lr-flame-graph>`: `'flame'` (bottom-up) or `'icicle'` (top-down). */
export type LyraFlameGraphMode = 'flame' | 'icicle';

const FLAME_GRAPH_MODES = ['flame', 'icicle'] as const;

export const flameGraphModeConverter = literalSetConverter<LyraFlameGraphMode>(FLAME_GRAPH_MODES, 'flame');

/** One hierarchical stack frame supplied to `<lr-flame-graph>`. */
export interface LyraFlameNode {
  readonly id?: string;
  readonly name: string;
  readonly value: number;
  readonly selfValue?: number;
  readonly baselineValue?: number;
  readonly category?: string;
  readonly detail?: string;
  readonly children?: readonly LyraFlameNode[];
}

/** Detached, frozen frame payload emitted by `<lr-flame-graph>` events. */
export interface LyraFlameFrameDetail {
  readonly id: string;
  readonly name: string;
  readonly value: number;
  readonly selfValue: number;
  readonly depth: number;
  readonly share: number;
  readonly baselineValue?: number;
  readonly delta?: number;
  readonly category?: string;
  readonly detail?: string;
}

/** Detail payload for `'lr-frame-zoom'`. `id` and `frame` are `null` when zoom resets to the root. */
export interface LyraFlameZoomDetail {
  readonly id: string | null;
  readonly frame: LyraFlameFrameDetail | null;
}

/** Detail payload for `'lr-frame-hover'`. `frame` is `null` when the pointer leaves the canvas. */
export interface LyraFlameHoverDetail {
  readonly frame: LyraFlameFrameDetail | null;
}

/** Custom events dispatched by `<lr-flame-graph>`. */
export interface LyraFlameGraphEventMap {
  'lr-frame-select': CustomEvent<LyraFlameFrameDetail>;
  'lr-frame-zoom': CustomEvent<LyraFlameZoomDetail>;
  'lr-frame-hover': CustomEvent<LyraFlameHoverDetail>;
}

/** Canonical flattened frame stored in a parsed `FlameTree`. */
export interface FlameFrame {
  readonly index: number;
  readonly id: string;
  readonly name: string;
  readonly value: number;
  readonly selfValue: number;
  readonly baselineValue: number | undefined;
  readonly delta: number | undefined;
  readonly category: string | undefined;
  readonly detail: string | undefined;
  readonly depth: number;
  readonly parentIndex: number;
  readonly childIndices: readonly number[];
  readonly subtreeSize: number;
  readonly start: number;
  readonly end: number;
  readonly nameLower: string;
  readonly categoryLower: string;
  readonly detailLower: string;
}

/** Canonical bounded flame-graph model built from caller `data`. */
export interface FlameTree {
  readonly frames: readonly FlameFrame[];
  /** Per-depth frame indices strictly sorted by `start` ascending and non-overlapping. */
  readonly rows: readonly (readonly number[])[];
  readonly byId: ReadonlyMap<string, number>;
  readonly rootIndex: number;
  readonly totalValue: number;
  readonly maxDepth: number;
  readonly truncated: boolean;
  readonly invalid: boolean;
}

/** Result of parsing untrusted caller `data`. */
export interface FlameParseResult {
  readonly tree: FlameTree | null;
  readonly truncated: boolean;
  readonly invalid: boolean;
}

/** Active zoom and search projection over a `FlameTree`. */
export interface FlameZoomView {
  readonly focusIndex: number;
  readonly focusStart: number;
  readonly focusEnd: number;
  readonly focusSpan: number;
  readonly isZoomed: boolean;
  readonly ancestors: readonly number[];
  readonly ancestorSet: ReadonlySet<number>;
  readonly query: string;
  readonly matches: ReadonlySet<number>;
  readonly matchedValue: number;
  readonly matchedFraction: number;
  readonly matchCount: number;
}

/** Summary row rendered inside the accessible table. */
export interface FlameSummaryRow {
  readonly index: number;
  readonly id: string;
  readonly name: string;
  readonly depth: number;
  readonly value: number;
  readonly selfValue: number;
  readonly share: number;
  readonly baselineValue: number | undefined;
  readonly delta: number | undefined;
  readonly matched: boolean;
}

/** Optional parser bounds used for safe truncation testing. */
export interface FlameBuildLimits {
  readonly maxFrames?: number;
  readonly maxDepth?: number;
}

export const FLAME_ROW_HEIGHT = 22;
const FLAME_ROW_GAP = 2;
export const FLAME_ROW_PITCH = FLAME_ROW_HEIGHT + FLAME_ROW_GAP;
export const FLAME_MIN_VISIBLE_PX = 0.75;

const DEFAULT_MAX_FRAMES = 50_000;
const DEFAULT_MAX_DEPTH = 128;
const DEFAULT_TABLE_ROWS = 200;

interface DraftNode {
  readonly rawId: string | undefined;
  readonly name: string;
  readonly value: number;
  readonly selfValue: number;
  readonly baselineValue: number | undefined;
  readonly delta: number | undefined;
  readonly category: string | undefined;
  readonly detail: string | undefined;
  readonly depth: number;
  readonly children: DraftNode[];
  subtreeSize: number;
}

function readSafeField(
  record: object,
  key: string,
): { readonly ok: boolean; readonly value: unknown } {
  const descriptor = getOwnDataDescriptor(record, key);
  if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return { ok: false, value: undefined };
  if (descriptor === MISSING_OWN_DATA_DESCRIPTOR) return { ok: true, value: undefined };
  return { ok: true, value: descriptor.value };
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function computeDelta(value: number, baselineValue: number | undefined): number | undefined {
  if (baselineValue === undefined) return undefined;
  if (!(baselineValue > 0)) return 1;
  const raw = (value - baselineValue) / baselineValue;
  if (Number.isFinite(raw)) return raw;
  return value >= baselineValue ? Number.MAX_VALUE : -1;
}

/** Deterministic FNV-1a 32-bit hash used for consistent frame coloring across redraws. */
export function hashFrameSeed(value: string): number {
  let hash = 2_166_136_261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

/**
 * Safely parses untrusted caller `data` into a bounded, cycle-free, normalized `FlameTree`.
 * Rejects revoked proxies, throwing accessors, non-plain prototypes, negative/non-finite values,
 * and cyclic references without throwing or hanging on sparse arrays.
 */
export function buildFlameTree(data: unknown, limits?: FlameBuildLimits): FlameParseResult {
  if (data === undefined || data === null) {
    return Object.freeze({ tree: null, truncated: false, invalid: false });
  }
  const maxFrames = Math.max(1, Math.trunc(finiteNumber(limits?.maxFrames ?? DEFAULT_MAX_FRAMES, DEFAULT_MAX_FRAMES)));
  const maxDepth = Math.max(0, Math.trunc(finiteNumber(limits?.maxDepth ?? DEFAULT_MAX_DEPTH, DEFAULT_MAX_DEPTH)));
  const workBudget = Math.max(maxFrames * 2, 1024);

  let truncated = false;
  let invalid = false;
  let collected = 0;
  let inspected = 0;
  const authoredIds = new Set<string>();
  const activeAncestors = new WeakSet<object>();

  const parseNode = (raw: unknown, depth: number): DraftNode | null => {
    if (!isPlainDataRecord(raw)) {
      invalid = true;
      return null;
    }
    if (activeAncestors.has(raw)) {
      invalid = true;
      return null;
    }

    const idField = readSafeField(raw, 'id');
    const nameField = readSafeField(raw, 'name');
    const valueField = readSafeField(raw, 'value');
    const selfField = readSafeField(raw, 'selfValue');
    const baselineField = readSafeField(raw, 'baselineValue');
    const categoryField = readSafeField(raw, 'category');
    const detailField = readSafeField(raw, 'detail');
    const childrenField = readSafeField(raw, 'children');

    if (
      !idField.ok ||
      !nameField.ok ||
      !valueField.ok ||
      !selfField.ok ||
      !baselineField.ok ||
      !categoryField.ok ||
      !detailField.ok ||
      !childrenField.ok
    ) {
      invalid = true;
      return null;
    }

    const rawValue = valueField.value;
    if (typeof rawValue !== 'number' || !Number.isFinite(rawValue) || rawValue < 0) {
      invalid = true;
      return null;
    }

    const rawId = normalizeOptionalString(idField.value);
    const name = normalizeOptionalString(nameField.value) ?? rawId ?? 'frame';
    const category = normalizeOptionalString(categoryField.value);
    const detail = normalizeOptionalString(detailField.value);

    let baselineValue: number | undefined;
    if (baselineField.value !== undefined) {
      if (typeof baselineField.value === 'number' && Number.isFinite(baselineField.value) && baselineField.value >= 0) {
        baselineValue = baselineField.value;
      } else {
        invalid = true;
      }
    }

    let explicitSelf: number | undefined;
    if (selfField.value !== undefined) {
      if (typeof selfField.value === 'number' && Number.isFinite(selfField.value) && selfField.value >= 0) {
        explicitSelf = selfField.value;
      } else {
        invalid = true;
      }
    }

    collected += 1;
    activeAncestors.add(raw);
    const children: DraftNode[] = [];

    if (childrenField.value !== undefined) {
      if (!isRuntimeArray(childrenField.value)) {
        invalid = true;
      } else {
        const length = readOwnArrayLength(childrenField.value);
        if (length === undefined) {
          invalid = true;
        } else if (length > 0 && depth >= maxDepth) {
          truncated = true;
        } else {
          for (let i = 0; i < length; i += 1) {
            if (collected >= maxFrames || inspected >= workBudget) {
              truncated = true;
              break;
            }
            inspected += 1;
            const entry = getOwnDataDescriptor(childrenField.value, String(i));
            if (entry === MISSING_OWN_DATA_DESCRIPTOR) continue;
            if (entry === UNSAFE_OWN_DATA_DESCRIPTOR) {
              invalid = true;
              continue;
            }
            const child = parseNode(entry.value, depth + 1);
            if (child) children.push(child);
          }
        }
      }
    }

    activeAncestors.delete(raw);

    let childSum = 0;
    let subtreeSize = 1;
    for (const child of children) {
      childSum = finiteAdd(childSum, child.value);
      subtreeSize += child.subtreeSize;
    }

    const effectiveValue = Math.max(rawValue, childSum);
    if (!Number.isFinite(effectiveValue) || !(effectiveValue > 0)) {
      collected -= subtreeSize;
      return null;
    }

    const selfValue = explicitSelf !== undefined
      ? Math.min(effectiveValue, explicitSelf)
      : Math.max(0, finiteNumber(effectiveValue - childSum, 0));

    if (rawId !== undefined) authoredIds.add(rawId);
    return {
      rawId,
      name,
      value: effectiveValue,
      selfValue,
      baselineValue,
      delta: computeDelta(effectiveValue, baselineValue),
      category,
      detail,
      depth,
      children,
      subtreeSize,
    };
  };

  const rootDraft = parseNode(data, 0);
  if (!rootDraft) {
    return Object.freeze({ tree: null, truncated, invalid });
  }

  const totalValue = rootDraft.value;
  const frames: FlameFrame[] = [];
  const rowLists: number[][] = [];
  const byId = new Map<string, number>();
  let nextSyntheticId = 0;
  let maxDepthObserved = 0;

  const allocateId = (preferred: string | undefined): string => {
    if (preferred !== undefined && !byId.has(preferred)) return preferred;
    while (authoredIds.has(`frame-${nextSyntheticId}`)) nextSyntheticId += 1;
    const synthetic = `frame-${nextSyntheticId}`;
    nextSyntheticId += 1;
    return synthetic;
  };

  const childBuffers: number[][] = [];

  const flatten = (draft: DraftNode, parentIndex: number, start: number, end: number): number => {
    const index = frames.length;
    const id = allocateId(draft.rawId);
    byId.set(id, index);
    if (draft.depth > maxDepthObserved) maxDepthObserved = draft.depth;

    const childIndices: number[] = [];
    childBuffers[index] = childIndices;

    const frame: FlameFrame = {
      index,
      id,
      name: draft.name,
      value: draft.value,
      selfValue: draft.selfValue,
      baselineValue: draft.baselineValue,
      delta: draft.delta,
      category: draft.category,
      detail: draft.detail,
      depth: draft.depth,
      parentIndex,
      childIndices,
      subtreeSize: draft.subtreeSize,
      start,
      end,
      nameLower: foldCase(draft.name),
      categoryLower: draft.category ? foldCase(draft.category) : '',
      detailLower: draft.detail ? foldCase(draft.detail) : '',
    };
    frames.push(frame);

    let row = rowLists[draft.depth];
    if (!row) {
      row = [];
      rowLists[draft.depth] = row;
    }
    row.push(index);

    let ratioSum = 0;
    for (const child of draft.children) {
      ratioSum += child.value / draft.value;
    }
    const divisor = ratioSum > 1 ? ratioSum : 1;
    const parentSpan = Math.max(0, end - start);
    let cursor = start;
    for (const child of draft.children) {
      const span = finiteNumber((child.value / draft.value / divisor) * parentSpan, 0);
      const childStart = cursor;
      const childEnd = Math.min(end, childStart + span);
      cursor = childEnd;
      const childIndex = flatten(child, index, childStart, childEnd);
      childIndices.push(childIndex);
    }

    return index;
  };

  flatten(rootDraft, -1, 0, 1);

  for (let i = 0; i < frames.length; i += 1) {
    Object.freeze(childBuffers[i]);
    Object.freeze(frames[i]);
  }
  const frozenRows = Object.freeze(rowLists.map((row) => Object.freeze(row)));

  const tree: FlameTree = Object.freeze({
    frames: Object.freeze(frames),
    rows: frozenRows,
    byId,
    rootIndex: 0,
    totalValue,
    maxDepth: maxDepthObserved,
    truncated,
    invalid,
  });

  return Object.freeze({ tree, truncated, invalid });
}

/** Whether a frame has positive width inside the current zoom interval. */
export function intersectsFlameInterval(frame: FlameFrame, start: number, end: number): boolean {
  return frame.end > frame.start && frame.end > start && frame.start < end;
}

/** Projects zoom focus, ancestor breadcrumbs, and non-overlapping search match share onto `tree`. */
export function buildFlameZoomView(
  tree: FlameTree,
  focusedId: string | undefined,
  search: string,
): FlameZoomView {
  let focusIndex = focusedId !== undefined && tree.byId.has(focusedId)
    ? tree.byId.get(focusedId)!
    : tree.rootIndex;
  // A positive child can round to a point at its parent's scale. Zoom to the nearest
  // representable ancestor so painting, hit testing and navigation share a real interval.
  let focusFrame = tree.frames[focusIndex]!;
  while (focusFrame.end <= focusFrame.start && focusFrame.parentIndex !== -1) {
    focusIndex = focusFrame.parentIndex;
    focusFrame = tree.frames[focusIndex]!;
  }
  const focusStart = focusFrame.start;
  const focusEnd = focusFrame.end;
  const focusSpan = Math.max(Number.MIN_VALUE, focusEnd - focusStart);

  const ancestors: number[] = [];
  let cursor = focusIndex;
  while (cursor !== -1) {
    ancestors.push(cursor);
    cursor = tree.frames[cursor]!.parentIndex;
  }
  ancestors.reverse();
  const ancestorSet = new Set<number>(ancestors.slice(0, -1));

  const query = foldCase(search.trim());
  const matches = new Set<number>();
  let matchCount = 0;
  let mergedSpan = 0;
  let currentStart = focusStart;
  let currentEnd = focusStart;

  if (query.length > 0) {
    // Preorder flattening visits increasing start coordinates with parents before children.
    for (const frame of tree.frames) {
      if (
        frame.nameLower.includes(query) ||
        frame.categoryLower.includes(query) ||
        frame.detailLower.includes(query)
      ) {
        matches.add(frame.index);
        if (frame.depth >= focusFrame.depth && intersectsFlameInterval(frame, focusStart, focusEnd)) {
          matchCount += 1;
          const start = Math.max(frame.start, focusStart);
          if (start >= currentEnd) {
            mergedSpan += currentEnd - currentStart;
            currentStart = start;
          }
          currentEnd = Math.max(currentEnd, Math.min(frame.end, focusEnd));
        }
      }
    }
  }
  mergedSpan += currentEnd - currentStart;
  const matchedFraction = Math.min(1, Math.max(0, mergedSpan / focusSpan));

  return Object.freeze({
    focusIndex,
    focusStart,
    focusEnd,
    focusSpan,
    isZoomed: focusIndex !== tree.rootIndex,
    ancestors: Object.freeze(ancestors),
    ancestorSet,
    query,
    matches,
    matchedValue: matchedFraction * focusFrame.value,
    matchedFraction,
    matchCount,
  });
}

/** Computes a frame's horizontal CSS-pixel bounds within `width`, or `null` if outside zoom view. */
export function frameHorizontalBounds(
  frame: FlameFrame,
  view: FlameZoomView,
  width: number,
  rtl: boolean,
): { readonly x: number; readonly w: number } | null {
  if (!(width > 0)) return null;
  if (view.ancestorSet.has(frame.index)) {
    return { x: 0, w: width };
  }
  const focusDepth = treeFocusDepth(view);
  if (frame.depth < focusDepth) return null;
  if (!intersectsFlameInterval(frame, view.focusStart, view.focusEnd)) return null;

  const u0 = Math.max(0, Math.min(1, (frame.start - view.focusStart) / view.focusSpan));
  const u1 = Math.max(0, Math.min(1, (frame.end - view.focusStart) / view.focusSpan));
  const w = (u1 - u0) * width;
  const x = rtl ? (1 - u1) * width : u0 * width;
  return { x, w };
}

function treeFocusDepth(view: FlameZoomView): number {
  return Math.max(0, view.ancestors.length - 1);
}

/** Returns the top CSS-pixel Y coordinate of a depth row for the selected display mode. */
export function frameRowY(
  depth: number,
  maxDepth: number,
  mode: LyraFlameGraphMode,
  rowPitch: number = FLAME_ROW_PITCH,
): number {
  return mode === 'icicle' ? depth * rowPitch : (maxDepth - depth) * rowPitch;
}

/**
 * O(log N) binary-search hit test per depth row for pointer coordinates `(x, y)` in CSS pixels.
 */
export function hitTestFlameFrame(
  tree: FlameTree,
  view: FlameZoomView,
  x: number,
  y: number,
  width: number,
  mode: LyraFlameGraphMode,
  rtl: boolean,
  rowPitch: number = FLAME_ROW_PITCH,
): number | null {
  if (!(width > 0) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || x > width || y < 0) return null;

  const rowIndex = Math.floor(y / rowPitch);
  const depth = mode === 'icicle' ? rowIndex : tree.maxDepth - rowIndex;
  if (depth < 0 || depth > tree.maxDepth) return null;

  const focusDepth = treeFocusDepth(view);
  if (depth < focusDepth) {
    return view.ancestors[depth]!;
  }

  const row = tree.rows[depth]!;

  const u = rtl ? 1 - x / width : x / width;
  const t = view.focusStart + Math.max(0, Math.min(1, u)) * view.focusSpan;

  let lo = 0;
  let hi = row.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const frame = tree.frames[row[mid]!]!;
    if (t < frame.start) {
      hi = mid - 1;
    } else if (t >= frame.end) {
      lo = mid + 1;
    } else {
      return frame.index;
    }
  }
  return null;
}

/** Returns the visible frame indices at `depth` inside the active zoom view. */
function visibleRowFrames(tree: FlameTree, view: FlameZoomView, depth: number): number[] {
  const focusDepth = treeFocusDepth(view);
  if (depth < focusDepth) {
    return [view.ancestors[depth]!];
  }
  const row = tree.rows[depth]!;
  const visible: number[] = [];
  for (const idx of row) {
    const frame = tree.frames[idx]!;
    if (intersectsFlameInterval(frame, view.focusStart, view.focusEnd)) {
      visible.push(idx);
    }
  }
  return visible;
}

/**
 * Keyboard tree navigation across frames, respecting display mode (`flame` vs `icicle`) and RTL.
 * Returns the next frame index, or `null` if `key` is not a navigation key.
 */
export function navigateFlameTree(
  tree: FlameTree,
  view: FlameZoomView,
  currentIndex: number,
  key: string,
  mode: LyraFlameGraphMode,
  rtl: boolean,
): number | null {
  const current = tree.frames[currentIndex] ?? tree.frames[view.focusIndex]!;

  const goDeeperKey = mode === 'flame' ? 'ArrowUp' : 'ArrowDown';
  const goShallowerKey = mode === 'flame' ? 'ArrowDown' : 'ArrowUp';

  if (key === goDeeperKey) {
    if (view.ancestorSet.has(current.index)) {
      return view.ancestors[current.depth + 1]!;
    }
    for (const childIndex of current.childIndices) {
      const child = tree.frames[childIndex]!;
      if (intersectsFlameInterval(child, view.focusStart, view.focusEnd)) {
        return childIndex;
      }
    }
    return current.index;
  }

  if (key === goShallowerKey) {
    return current.parentIndex !== -1 ? current.parentIndex : current.index;
  }

  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const row = visibleRowFrames(tree, view, current.depth);
    if (row.length <= 1) return current.index;
    const pos = Math.max(0, row.indexOf(current.index));
    const step = (key === 'ArrowRight') !== rtl ? 1 : -1;
    const nextPos = Math.max(0, Math.min(row.length - 1, pos + step));
    return row[nextPos]!;
  }

  if (key === 'Home') {
    const row = visibleRowFrames(tree, view, current.depth);
    return row[0] ?? current.index;
  }

  if (key === 'End') {
    const row = visibleRowFrames(tree, view, current.depth);
    return row[row.length - 1] ?? current.index;
  }

  return null;
}

/** Creates a frozen public event-detail snapshot for `frame`. */
export function toFrameDetail(frame: FlameFrame, totalValue: number): LyraFlameFrameDetail {
  const share = totalValue > 0 ? Math.min(1, Math.max(0, frame.value / totalValue)) : 0;
  const detail: LyraFlameFrameDetail = {
    id: frame.id,
    name: frame.name,
    value: frame.value,
    selfValue: frame.selfValue,
    depth: frame.depth,
    share,
    ...(frame.baselineValue !== undefined ? { baselineValue: frame.baselineValue } : {}),
    ...(frame.delta !== undefined ? { delta: frame.delta } : {}),
    ...(frame.category !== undefined ? { category: frame.category } : {}),
    ...(frame.detail !== undefined ? { detail: frame.detail } : {}),
  };
  return Object.freeze(detail);
}

/** Builds top visible frames sorted by inclusive value descending for the accessible summary table. */
export function buildSummaryTableRows(
  tree: FlameTree,
  view: FlameZoomView,
  maxRows: number = DEFAULT_TABLE_ROWS,
): { readonly rows: readonly FlameSummaryRow[]; readonly totalVisible: number } {
  const focusFrame = tree.frames[view.focusIndex]!;
  const focusValue = focusFrame.value;
  const visible: FlameFrame[] = [];

  for (const frame of tree.frames) {
    if (frame.depth < focusFrame.depth) continue;
    if (!intersectsFlameInterval(frame, view.focusStart, view.focusEnd)) continue;
    visible.push(frame);
  }

  visible.sort((a, b) => b.value - a.value || a.depth - b.depth || a.index - b.index);
  const limit = Math.max(1, Math.trunc(finiteNumber(maxRows, DEFAULT_TABLE_ROWS)));
  const sliced = visible.slice(0, limit);
  const rows: FlameSummaryRow[] = sliced.map((frame) =>
    Object.freeze({
      index: frame.index,
      id: frame.id,
      name: frame.name,
      depth: frame.depth,
      value: frame.value,
      selfValue: frame.selfValue,
      share: Math.min(1, Math.max(0, frame.value / focusValue)),
      baselineValue: frame.baselineValue,
      delta: frame.delta,
      matched: view.matches.has(frame.index),
    }),
  );

  return Object.freeze({
    rows: Object.freeze(rows),
    totalVisible: visible.length,
  });
}
