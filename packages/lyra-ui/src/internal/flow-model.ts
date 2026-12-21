import type { LyraToolStatus } from './shared-unions.js';
import type { LyraVariant } from './variants.js';
import { isCrossRealmPlainRecord, isRuntimeArray } from './object-guards.js';
import { getOwnDataDescriptor, readOwnArrayLength, UNSAFE_OWN_DATA_DESCRIPTOR, MISSING_OWN_DATA_DESCRIPTOR } from './data-descriptors.js';
import type {
  FlowEdge,
  FlowHandle,
  FlowNode,
  FlowRunDecoration,
  FlowRunDecorations,
} from '../components/data/flow-canvas/flow-types.js';

const FLOW_STATUSES = new Set<LyraToolStatus>([
  'pending',
  'running',
  'success',
  'error',
  'denied',
]);
const FLOW_VARIANTS = new Set<LyraVariant>([
  'neutral',
  'brand',
  'success',
  'warning',
  'danger',
]);
export const MAX_FLOW_COLLECTION_ENTRIES = 10_000;
export const DEFAULT_FLOW_INPUTS: readonly FlowHandle[] = Object.freeze([Object.freeze({ id: 'in' })]);
export const DEFAULT_FLOW_OUTPUTS: readonly FlowHandle[] = Object.freeze([Object.freeze({ id: 'out' })]);
const MAX_FLOW_COLLECTION_NODES = 50_000;
const MAX_FLOW_COLLECTION_DEPTH = 16;

/**
 * Visits at most `limit` leading entries of a caller collection through own data descriptors, so
 * no element getter or `get` trap runs. A collection whose length cannot be inspected yields no
 * entries; an entry that cannot be inspected is skipped. Returns the inspected length, or -1.
 */
function forEachFlowEntry(value: readonly unknown[], limit: number, visit: (entry: unknown) => void): number {
  // The descriptor-only length read contains a hostile proxy's trap and yields `undefined`.
  const length = readOwnArrayLength(value);
  if (length === undefined) return -1;
  for (let index = 0; index < Math.min(length, limit); index++) {
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    visit(descriptor === MISSING_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value);
  }
  return length;
}

/** Retain every finite canvas coordinate; the canvas plane permits negative positions. */
function snapshotFlowPosition(value: unknown): Readonly<{ x: number; y: number }> | undefined {
  if (!isCrossRealmPlainRecord(value)) return undefined;
  const x = value['x'];
  const y = value['y'];
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) return undefined;
  return Object.freeze({ x, y });
}

interface FlowDataBudget {
  remaining: number;
  truncated: boolean;
  readonly seen: WeakMap<object, Record<string, unknown> | unknown[]>;
  readonly onTruncate?: () => void;
}

/** Clone JSON-shaped metadata without evaluating getters. One assignment shares both its
 * work budget and identity map across all node data roots; opaque non-plain leaves stay opaque. */
function snapshotFlowData(value: Record<string, unknown>, budget: FlowDataBudget): Readonly<Record<string, unknown>> {
  const previous = budget.seen.get(value);
  if (previous) return previous as Record<string, unknown>;
  const root: Record<string, unknown> = {};
  const work: Array<{
    source: Record<string, unknown> | unknown[];
    target: Record<string, unknown> | unknown[];
    depth: number;
  }> = [{ source: value, target: root, depth: 0 }];
  const owned: Array<Record<string, unknown> | unknown[]> = [root];
  budget.seen.set(value, root);
  const truncate = (): void => {
    if (budget.truncated) return;
    budget.truncated = true;
    budget.onTruncate?.();
  };
  try {
    while (work.length > 0) {
      // Once omission is known, an exhausted budget never enumerates another source merely
      // to rediscover it. Before that point, empty queued/root containers require no fields.
      if (budget.remaining <= 0 && budget.truncated) break;
      const { source, target, depth } = work.pop()!;
      let keys: (string | symbol)[];
      let sourceIsArray: boolean;
      try {
        // JavaScript key enumeration is eager, but descriptors and copied values are bounded.
        keys = Reflect.ownKeys(source);
        sourceIsArray = Array.isArray(source);
      } catch { continue; }
      let inspected = 0;
      for (const key of keys) {
        // Array length is intrinsic container state, not an enumerable JSON field. In
        // particular, an empty array must remain empty without consuming a field budget.
        if (sourceIsArray && key === 'length') continue;
        if (inspected >= MAX_FLOW_COLLECTION_ENTRIES || budget.remaining <= 0) {
          truncate();
          break;
        }
        inspected++;
        budget.remaining--;
        if (typeof key !== 'string') continue;
        let descriptor: PropertyDescriptor | undefined;
        try { descriptor = Object.getOwnPropertyDescriptor(source, key); } catch { continue; }
        if (!descriptor?.enumerable || !('value' in descriptor)) continue;
        const item: unknown = descriptor.value;
        let clone: unknown = item;
        let itemIsArray: boolean;
        let structured: boolean;
        try {
          itemIsArray = Array.isArray(item);
          structured = itemIsArray || isCrossRealmPlainRecord(item);
        } catch { continue; }
        if (structured) {
          const sourceItem = item as Record<string, unknown> | unknown[];
          clone = budget.seen.get(sourceItem);
          if (!clone) {
            if (depth >= MAX_FLOW_COLLECTION_DEPTH) { truncate(); continue; }
            const child: Record<string, unknown> | unknown[] = itemIsArray ? [] : {};
            clone = child;
            budget.seen.set(sourceItem, child);
            owned.push(child);
            work.push({ source: sourceItem, target: child, depth: depth + 1 });
          }
        }
        Object.defineProperty(target, key, { value: clone, enumerable: true, configurable: true, writable: true });
      }
    }
  } finally {
    // Shared entries become visible to later node roots even if a hostile value interrupts
    // this traversal. Never leave provisional root or child objects mutable in that cache.
    for (let index = owned.length - 1; index >= 0; index--) Object.freeze(owned[index]);
  }
  return root;
}

const FLOW_STATUS_VARIANT = /^[a-z][a-z0-9-]{0,63}$/;
/** Longest accepted host status label, in UTF-16 code units. */
const MAX_FLOW_STATUS_LABEL_LENGTH = 256;

/** A host-defined status variant key, or `undefined` when it is not a lowercase CSS-ident-safe
 *  key of 1-64 characters. The key is interpolated into a custom-property name, so nothing else
 *  may pass. */
export function normalizeFlowStatusVariant(value: unknown): string | undefined {
  return typeof value === 'string' && FLOW_STATUS_VARIANT.test(value) ? value : undefined;
}

/** A trimmed, non-blank host status label of bounded length, else `undefined`. */
export function normalizeFlowStatusLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const label = value.trim();
  return label && label.length <= MAX_FLOW_STATUS_LABEL_LENGTH ? label : undefined;
}

/** Inline paint for a host-defined variant: `--lr-flow-status-<variant>-color`, which falls back
 *  to the built-in status paint while the consumer leaves it unset. */
export function flowStatusVariantPaint(variant: string | undefined): Record<string, string> {
  const key = normalizeFlowStatusVariant(variant);
  return key ? { '--_lr-flow-status-variant-paint': `var(--lr-flow-status-${key}-color)` } : {};
}

export function normalizeFlowStatus(value: unknown): LyraToolStatus | null {
  return typeof value === 'string' && FLOW_STATUSES.has(value as LyraToolStatus)
    ? (value as LyraToolStatus)
    : null;
}

export function normalizeFlowVariant(value: unknown): LyraVariant | undefined {
  return typeof value === 'string' && FLOW_VARIANTS.has(value as LyraVariant)
    ? (value as LyraVariant)
    : undefined;
}

export function snapshotFlowHandles(
  value: unknown,
): readonly FlowHandle[] | undefined {
  if (!isRuntimeArray(value)) return undefined;
  const result: FlowHandle[] = [];
  const seen = new Set<string>();
  forEachFlowEntry(value, MAX_FLOW_COLLECTION_ENTRIES, (item) => {
    try {
      const handle = item as FlowHandle | null | undefined;
      const id = handle?.id;
      if (typeof id !== 'string' || id.trim() === '' || seen.has(id)) return;
      const label = handle?.label;
      result.push(
        Object.freeze({
          id,
          ...(typeof label === 'string' ? { label } : {}),
        })
      );
      seen.add(id);
    } catch {
      // A malformed handle cannot reserve its id or suppress a later valid occurrence.
    }
  });
  return Object.freeze(result);
}

export function snapshotFlowNodes(value: unknown, onTruncate?: () => void): readonly FlowNode[] {
  if (!isRuntimeArray(value)) return Object.freeze([]);
  const budget: FlowDataBudget = { remaining: MAX_FLOW_COLLECTION_NODES, truncated: false, seen: new WeakMap(), onTruncate };
  const nodes: FlowNode[] = [];
  const seen = new Set<string>();
  const length = forEachFlowEntry(value, MAX_FLOW_COLLECTION_ENTRIES, (item) => {
    try {
      const node = item as FlowNode | null | undefined;
      const id = node?.id;
      if (typeof id !== 'string' || id.trim().length === 0 || seen.has(id)) return;
      const data = isCrossRealmPlainRecord(node?.data) ? snapshotFlowData(node.data, budget) : undefined;
      const position = snapshotFlowPosition(node?.position);
      const inputs = snapshotFlowHandles(node?.inputs);
      const outputs = snapshotFlowHandles(node?.outputs);
      const snapshot = Object.freeze({
        id,
        ...(typeof node?.type === 'string' ? { type: node.type } : {}),
        ...(position ? { position } : {}),
        ...(data ? { data } : {}),
        ...(typeof node?.accessibleLabel === 'string'
          ? { accessibleLabel: node.accessibleLabel }
          : {}),
        ...(inputs ? { inputs } : {}),
        ...(outputs ? { outputs } : {}),
        ...(typeof node?.disabled === 'boolean' ? { disabled: node.disabled } : {}),
      });
      seen.add(id);
      nodes.push(snapshot);
    } catch {
      // A malformed record cannot reserve its id or suppress a later valid occurrence.
    }
  });
  if (length > MAX_FLOW_COLLECTION_ENTRIES) onTruncate?.();
  return Object.freeze(nodes);
}

export function snapshotFlowEdges(value: unknown, onTruncate?: () => void): readonly FlowEdge[] {
  if (!isRuntimeArray(value)) return Object.freeze([]);
  const edges: FlowEdge[] = [];
  const seen = new Set<string>();
  const length = forEachFlowEntry(value, MAX_FLOW_COLLECTION_ENTRIES, (item) => {
    try {
      const edge = item as FlowEdge | null | undefined;
      const id = edge?.id;
      if (typeof id !== 'string' || id.trim().length === 0 || seen.has(id)) return;
      const tone = normalizeFlowVariant(edge?.tone);
      const snapshot = Object.freeze({
        id,
        source: typeof edge?.source === 'string' ? edge.source : '',
        target: typeof edge?.target === 'string' ? edge.target : '',
        ...(typeof edge?.sourceHandle === 'string' ? { sourceHandle: edge.sourceHandle } : {}),
        ...(typeof edge?.targetHandle === 'string' ? { targetHandle: edge.targetHandle } : {}),
        ...(typeof edge?.label === 'string' ? { label: edge.label } : {}),
        ...(tone ? { tone } : {}),
      });
      seen.add(id);
      edges.push(snapshot);
    } catch {
      // A malformed record cannot reserve its id or suppress a later valid occurrence.
    }
  });
  if (length > MAX_FLOW_COLLECTION_ENTRIES) onTruncate?.();
  return Object.freeze(edges);
}

export function snapshotFlowDecorations(value: unknown): FlowRunDecorations {
  if (!isCrossRealmPlainRecord(value)) return Object.freeze({});
  const entries: [string, Readonly<FlowRunDecoration>][] = [];
  let keys: (string | symbol)[];
  try {
    keys = Reflect.ownKeys(value).slice(0, MAX_FLOW_COLLECTION_ENTRIES);
  } catch {
    return Object.freeze({});
  }
  for (const id of keys) {
    if (typeof id !== 'string') continue;
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, id);
    } catch {
      continue;
    }
    if (!descriptor?.enumerable || !('value' in descriptor)) continue;
    const candidate: unknown = descriptor.value;
    try {
      if (!isCrossRealmPlainRecord(candidate)) continue;
      const status = normalizeFlowStatus(candidate['status']);
      if (!status) continue;
      const progress = candidate['progress'];
      const durationMs = candidate['durationMs'];
      const detail = candidate['detail'];
      const statusVariant = normalizeFlowStatusVariant(candidate['statusVariant']);
      const statusLabel = normalizeFlowStatusLabel(candidate['statusLabel']);
      entries.push([
        id,
        Object.freeze({
          status,
          ...(typeof progress === 'number' ? { progress } : {}),
          ...(typeof durationMs === 'number' ? { durationMs } : {}),
          ...(typeof detail === 'string' ? { detail } : {}),
          ...(statusVariant ? { statusVariant } : {}),
          ...(statusLabel ? { statusLabel } : {}),
        }),
      ]);
    } catch {
      // One unreadable decoration must not reject the collection or erase valid neighbors.
    }
  }
  return Object.freeze(Object.fromEntries(entries));
}
