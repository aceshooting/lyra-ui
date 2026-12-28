import { snapshotPublicCollection } from '../../../internal/collection-snapshot.js';
import { getOwnDataDescriptor, MISSING_OWN_DATA_DESCRIPTOR, readOwnArrayLength, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import { HIGHLIGHT_TONES } from '../../../internal/highlight-collection.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { sanitizePercentRect, type SafePercentRect } from '../../../internal/safe-css.js';
import type { LyraHighlightTone } from '../../../internal/document-anchors.js';

export interface HighlightLayerItem {
  readonly id: string;
  /** Each rect uses percentages of the overlay box. The origin is the physical top-left;
   * x/width use its width and y/height use its height. For example, x: 25 starts a quarter
   * of the way from the left. One item may span multiple rects. Only the first 1,000
   * positions are read, and invalid coordinates and negative sizes are omitted. */
  readonly rects: readonly Readonly<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>[];
  readonly label?: string;
  readonly tone?: LyraHighlightTone;
}

const MAX_ITEMS = 10_000;
/** Rectangle positions read per item. */
const MAX_ITEM_RECTS = 1_000;
/** Values read in one assignment: an entry, a field or a coordinate each count as one. */
const MAX_VALUES = 50_000;
const RECT_FIELDS = 4;

/** Stands for a value that only caller code could produce. */
const UNREADABLE = Symbol('unreadable');

function readOwn(owner: object, key: string): unknown {
  const descriptor = getOwnDataDescriptor(owner, key);
  if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return UNREADABLE;
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
}

export interface HighlightItemsSnapshot {
  readonly items: readonly HighlightLayerItem[];
  /** Whether a highlight or a rectangle was left out for a limit, or could not be read. */
  readonly truncated: boolean;
  /** Positions of the list that were read, when that is not all of them. */
  readonly read?: number;
}

/**
 * Copies `value` into frozen arrays and records of its own data properties, so no later read can
 * run caller code. Only what the layer keeps spends the value budget: an ignored record costs its
 * position, a rectangle used again costs one value, and a rectangle list over its limit is cut
 * instead of costing the item. No assignment can therefore draw more than 50,000 rectangles.
 */
export function snapshotHighlightItems(value: unknown, view: Window | null | undefined): HighlightItemsSnapshot {
  const output: HighlightLayerItem[] = [];
  if (!isRuntimeArray(value)) return { items: Object.freeze(output), truncated: false };
  const total = readOwnArrayLength(value) ?? 0;
  const seenIds = new Set<string>();
  const seenRects = new Map<object, SafePercentRect | undefined>();
  let remaining = MAX_VALUES;
  let truncated = false;

  const copyRect = (source: unknown): SafePercentRect | undefined => {
    remaining -= 1;
    if (typeof source !== 'object' || source === null) return undefined;
    if (seenRects.has(source)) return seenRects.get(source);
    remaining -= RECT_FIELDS;
    // A DOMRect has its coordinates on its prototype; the shared snapshot reads them safely.
    const rect = sanitizePercentRect(source)
      ?? sanitizePercentRect(snapshotPublicCollection(source, view, { limits: { nodes: 16 } }));
    const copy = rect && Object.freeze(rect);
    seenRects.set(source, copy);
    return copy;
  };

  const copyRects = (source: readonly unknown[]): { readonly rects: readonly SafePercentRect[]; readonly cut: boolean } => {
    const rects: SafePercentRect[] = [];
    const length = readOwnArrayLength(source) ?? 0;
    const limit = Math.min(length, MAX_ITEM_RECTS);
    let index = 0;
    for (; index < limit && remaining > 0; index += 1) {
      const rect = copyRect(readOwn(source, String(index)));
      if (rect) rects.push(rect);
    }
    return { rects: Object.freeze(rects), cut: index < length };
  };

  const limit = Math.min(total, MAX_ITEMS);
  let index = 0;
  for (; index < limit && remaining > 0; index += 1) {
    remaining -= 1;
    const candidate = readOwn(value, String(index));
    if (candidate === UNREADABLE) truncated = true;
    if (typeof candidate !== 'object' || candidate === null || isRuntimeArray(candidate)) continue;
    const rawId = readOwn(candidate, 'id');
    const rawRects = readOwn(candidate, 'rects');
    if (rawId === UNREADABLE || rawRects === UNREADABLE) truncated = true;
    if (typeof rawId !== 'string' || !isRuntimeArray(rawRects)) continue;
    const id = rawId.trim();
    if (id.length === 0 || seenIds.has(id)) continue;
    const label = readOwn(candidate, 'label');
    const tone = readOwn(candidate, 'tone');
    remaining -= 2 + (label === undefined ? 0 : 1) + (tone === undefined ? 0 : 1);
    // An item that has no room for even one of its rectangles is left out with those after it.
    if (remaining <= 0 && readOwnArrayLength(rawRects)) break;
    seenIds.add(id);
    const { rects, cut } = copyRects(rawRects);
    if (cut) truncated = true;
    // Only the documented fields survive: caller extras and invalid tones or labels never reach
    // the published snapshot or the rendered state attributes.
    output.push(Object.freeze({
      id,
      rects,
      ...(typeof tone === 'string' && (HIGHLIGHT_TONES as readonly string[]).includes(tone) ? { tone: tone as LyraHighlightTone } : {}),
      ...(typeof label === 'string' ? { label } : {}),
    }));
  }
  const items = Object.freeze(output);
  return index < total ? { items, truncated: true, read: index } : { items, truncated };
}
