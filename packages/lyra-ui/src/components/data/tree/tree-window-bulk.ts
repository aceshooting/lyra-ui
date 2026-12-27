import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import type { LyraCollectionSupport } from '../../../internal/lyra-element.js';
import type { LyraTreeItem } from './tree-item.class.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import { withHoistedTreeMotion } from './tree-operations.js';
import type { LyraTreeNodeData } from './tree-types.js';
import {
  TREE_ITEM_CANCEL_REQUEST,
  TREE_ITEM_HISTORY,
  TREE_ITEM_SYNC_EXPANDED,
  treeItemMotions,
  type TreeBulkMotionBatch,
} from './tree-owner-controller.js';
import type { TreeWindow, TreeWindowRow } from './tree-window.js';

type EmitRow = (name: 'after-expand' | 'after-collapse', item: LyraTreeItem) => void;

/** Details that are frozen and hold only an item, but create it on the first read. */
const lazyItemDetails = /* @__PURE__ */ new WeakSet<object>();

/** The detail `{ item }` whose item is created by the first listener that reads it. */
export function lazyItemDetail(
  view: (Window & typeof globalThis) | null,
  create: () => LyraTreeItem,
): Readonly<{ item: LyraTreeItem }> {
  let item: LyraTreeItem | undefined;
  const detail = Object.defineProperty(new (view?.Object ?? Object)(), 'item', {
    enumerable: true,
    get: () => item ??= create(),
  }) as { readonly item: LyraTreeItem };
  lazyItemDetails.add(Object.freeze(detail));
  return detail;
}

/** Event support of the tree: a snapshot would drop the accessor of a lazy detail. */
export const treeCollectionSupport: LyraCollectionSupport = /* @__PURE__ */ Object.freeze({
  installProperties(ctor: Parameters<LyraCollectionSupport['installProperties']>[0]): void {
    eventCollectionSupport.installProperties(ctor);
  },
  snapshotEvent(host: Parameters<LyraCollectionSupport['snapshotEvent']>[0], name: string, detail: unknown): unknown {
    return typeof detail === 'object' && detail !== null && lazyItemDetails.has(detail)
      ? detail
      : eventCollectionSupport.snapshotEvent(host, name, detail);
  },
});

/**
 * Opens or closes a row that has no item, with the events its item would send. A listener can create
 * the item and act on it, or toggle the row once more; the report then ends as the item's own does.
 * Returns whether the row is open afterwards.
 */
function toggleRow(
  window: TreeWindow,
  row: TreeWindowRow,
  expansion: TreeDataExpansion,
  expanded: boolean,
  motionBatch: TreeBulkMotionBatch,
): boolean {
  const { rowHost, syncOwner } = window.owner;
  const emit = (name: Parameters<NonNullable<typeof rowHost>['emitRow']>[1], detail?: unknown): void => {
    // A listener may have put another branch in the place of this one.
    if (window.get(row.nodeId) === row) rowHost?.emitRow(row.nodeId, name, detail);
  };
  const toggle = ++row.toggles;
  row.reporting = expanded;
  expansion.write(row.item, expanded);
  syncOwner?.();
  const since = (kind: 'toggles' | 'changes'): boolean =>
    row.toggles !== toggle || Boolean(row.element && row.element[TREE_ITEM_HISTORY]()[kind] !== row.created?.[kind]);
  // Only its item can change the state meanwhile. New data counts once the bulk call is over.
  const open = (): boolean => row.element ? row.element.expanded : row.reporting ?? row.expanded;
  try {
    emit(expanded ? 'lr-expand' : 'lr-collapse');
    if (since('toggles')) return open();
    emit('lr-node-toggle', { nodeId: row.nodeId, expanded: open() });
    const owner = rowHost?.element.ownerDocument.defaultView;
    if (!since('changes') && open() === expanded && rowHost?.element.isConnected && owner && window.get(row.nodeId) === row) {
      const detail = rowHost.rowDetail(row.nodeId);
      if (detail) {
        const eventName = expanded ? 'lr-after-expand' : 'lr-after-collapse';
        motionBatch.pending.push({
          read: () => null,
          apply: () => {
            if (since('changes') || !rowHost.element.isConnected || rowHost.element.ownerDocument.defaultView !== owner) return;
            if (row.element && row.element.expanded !== expanded) return;
            if (expansion.stayOf(row.nodeId) !== row.stay) return;
            const state = expansion.read(row.item);
            if (state === undefined || (state === 'open') !== expanded) return;
            rowHost.emitAfter(eventName, detail);
          },
        });
      }
    }
    return open();
  } finally {
    row.reporting = undefined;
  }
}

/**
 * Opens every branch, level by level. A row that has an item opens through it, and so does a lazy one,
 * whose item owns the request. Any other row opens without creating its item. `tried` holds the rows
 * an earlier pass over older data had its turn with.
 */
export function expandTreeWindow(
  window: TreeWindow,
  expansion: TreeDataExpansion,
  motionBatch: TreeBulkMotionBatch,
  changed: Set<string>,
  tried: Set<unknown>,
  current: () => boolean,
): void {
  let level: readonly TreeWindowRow[] = window.roots;
  while (level.length > 0 && current()) {
    const next: TreeWindowRow[] = [];
    for (const row of level) {
      if (!current()) return;
      if (row.isDisabled || !row.hasChildren) continue;
      if (!row.expanded && !tried.has(row.stay)) {
        tried.add(row.stay);
        const item = row.element || (row.lazy && row.children.length === 0) ? window.itemFor(row) : undefined;
        if (item) withHoistedTreeMotion(item, motionBatch, () => item.expand());
        if (item ? item.expanded : toggleRow(window, row, expansion, true, motionBatch)) changed.add(row.nodeId);
      }
      if (!row.expanded) continue;
      // A lazy branch opens only when the data its request brought is rendered.
      if (tried.has(row.stay)) changed.add(row.nodeId);
      next.push(...row.children);
    }
    level = next;
  }
}

/** Closes every branch, last row first, including branches below closed ones. `known` holds the rows
 *  of earlier passes, whose state is up to the listeners now. */
export function collapseTreeWindow(
  window: TreeWindow,
  expansion: TreeDataExpansion,
  motionBatch: TreeBulkMotionBatch,
  changed: Set<string>,
  known: Set<unknown>,
  current: () => boolean,
  attached: () => boolean,
): void {
  const rows = window.disclosedRows;
  for (let index = rows.length - 1; index >= 0; index--) {
    if (!current()) {
      if (!attached()) {
        const pending = new Set<LyraTreeNodeData>();
        for (let remaining = index; remaining >= 0; remaining--) {
          const row = rows[remaining]!;
          if (known.has(row.stay)) continue;
          if (row.expanded) pending.add(row.item);
          row.element?.[TREE_ITEM_SYNC_EXPANDED](false);
        }
        expansion.closeAll(changed, pending, known);
      }
      return;
    }
    const row = rows[index]!;
    if (known.has(row.stay)) continue;
    if (row.isDisabled) {
      if (row.element?.expanded) {
        known.add(row.stay);
        row.element.expanded = false;
      }
      continue;
    }
    if (!row.expanded && !row.element?.loading) continue;
    known.add(row.stay);
    const item = row.element ? window.itemFor(row) : undefined;
    if (item && !item.expanded && !item.loading) {
      expansion.write(row.item, false);
      item[TREE_ITEM_CANCEL_REQUEST]();
      continue;
    }
    const counted = item ? item.expanded && row.hasChildren && !row.isDisabled : row.expanded;
    if (item) withHoistedTreeMotion(item, motionBatch, () => item.collapse());
    if (counted && !(item ? item.expanded : toggleRow(window, row, expansion, false, motionBatch))) changed.add(row.nodeId);
  }
  if (!current()) {
    if (!attached()) expansion.closeAll(changed, new Set(), known);
    return;
  }
  // Only dormant branches (below closed branches) remain open in dataExpansion now.
  const dormant = [...window.allRows].filter((row) => !known.has(row.stay) && !window.isDisclosed(row));
  expansion.closeAll(changed, new Set(), known);
  for (const row of dormant) {
    if (!row.element) continue;
    if (row.element.loading) row.element.collapse();
    else row.element[TREE_ITEM_SYNC_EXPANDED](false);
  }
}

/**
 * Ends the motions in progress before the rows leave their branches. The returned function sends the
 * after-events still owed, once the rows have their place in the window.
 */
export function interruptMotions(
  items: readonly LyraTreeItem[],
  emit: EmitRow,
  current: () => TreeWindow | false | undefined,
): () => void {
  const owed = items.flatMap((item) => {
    const motion = treeItemMotions.get(item);
    if (!motion?.pending()) return [];
    motion.end();
    return [{ item, motion }];
  });
  return () => {
    const window = current();
    if (!window) return;
    for (const { item, motion } of owed) {
      if (window.get(item.nodeId)?.expanded !== motion.expanded) continue;
      if (item.isConnected) motion.report();
      else emit(motion.expanded ? 'after-expand' : 'after-collapse', item);
    }
  };
}
