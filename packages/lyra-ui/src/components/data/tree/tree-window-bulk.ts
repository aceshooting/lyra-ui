import type { LyraTreeItem } from './tree-item.class.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import type { LyraTreeNodeData } from './tree-types.js';
import { TREE_ITEM_SYNC_EXPANDED, treeItemMotions } from './tree-owner-controller.js';
import type { TreeWindow, TreeWindowRow } from './tree-window.js';

type RowEvent = 'expand' | 'after-expand' | 'collapse' | 'after-collapse';
type EmitRow = (name: RowEvent, item: LyraTreeItem) => void;

/**
 * Opens every branch, level by level. A mounted row opens itself; an unmounted one writes through
 * the shared disclosure state and reports its events from the tree. A lazy row without children
 * keeps its request in its element, which does not have to be mounted for it.
 */
export function expandTreeWindow(
  window: TreeWindow,
  expansion: TreeDataExpansion,
  changed: Set<string>,
  current: () => boolean,
  emit: EmitRow,
): void {
  let level: readonly TreeWindowRow[] = window.roots;
  while (level.length > 0 && current()) {
    const next: TreeWindowRow[] = [];
    for (const row of level) {
      if (!current()) return;
      if (row.isDisabled || !row.hasChildren) continue;
      if (!row.expanded) {
        if (row.children.length === 0 || window.isMounted(row)) window.itemFor(row).expand();
        else {
          expansion.write(row.item, true);
          const item = window.elementFor(row);
          item[TREE_ITEM_SYNC_EXPANDED](true);
          emit('expand', item);
          if (row.expanded) emit('after-expand', item);
        }
        if (row.expanded) changed.add(row.nodeId);
      }
      if (row.expanded) next.push(...row.children);
    }
    level = next;
  }
}

/** Closes every branch, last row first, including branches below closed ones. */
export function collapseTreeWindow(
  window: TreeWindow,
  expansion: TreeDataExpansion,
  changed: Set<string>,
  current: () => boolean,
  emit: EmitRow,
): void {
  const { rows } = window;
  const displayed = new Set<LyraTreeNodeData>();
  // Created while the disclosure state is still open, so that each reports its own change.
  const open = rows.filter((row) => row.expanded || row.element?.loading);
  for (const row of open) window.elementFor(row);
  for (const row of rows) if (row.expanded) displayed.add(row.item);
  expansion.closeAll(changed, displayed);
  for (const row of window.allRows) {
    if (row.index >= 0 || !row.element) continue;
    if (row.element.loading) row.element.collapse();
    else row.element[TREE_ITEM_SYNC_EXPANDED](false);
  }
  for (let index = open.length - 1; index >= 0; index--) {
    if (!current()) return;
    const row = open[index]!;
    const item = window.elementFor(row);
    const counted = item.expanded && row.hasChildren && !row.isDisabled;
    if (item.isConnected || item.loading) item.collapse();
    else item[TREE_ITEM_SYNC_EXPANDED](false);
    if (!counted || item.expanded) continue;
    changed.add(row.nodeId);
    if (item.isConnected) continue;
    emit('collapse', item);
    if (!item.expanded) emit('after-collapse', item);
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
