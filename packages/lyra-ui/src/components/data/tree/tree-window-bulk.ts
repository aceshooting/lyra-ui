import type { LyraTreeItem } from './tree-item.class.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import type { LyraTreeNodeData } from './tree-types.js';
import { TREE_ITEM_SYNC_EXPANDED, treeItemMotions } from './tree-owner-controller.js';
import type { TreeWindow, TreeWindowRow } from './tree-window.js';

type EmitRow = (name: 'after-expand' | 'after-collapse', item: LyraTreeItem) => void;

/**
 * Opens every branch, level by level. Each row opens itself, mounted or not, so that a listener
 * reversing one gets the report of the final state.
 */
export function expandTreeWindow(
  window: TreeWindow,
  changed: Set<string>,
  current: () => boolean,
): void {
  let level: readonly TreeWindowRow[] = window.roots;
  while (level.length > 0 && current()) {
    const next: TreeWindowRow[] = [];
    for (const row of level) {
      if (!current()) return;
      if (row.isDisabled || !row.hasChildren) continue;
      if (!row.expanded) {
        window.itemFor(row).expand();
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
): void {
  const { rows } = window;
  const displayed = new Set<LyraTreeNodeData>();
  // Created while the disclosure state is still open, so that each reports its own change.
  const open = rows.filter((row) => row.expanded || row.element?.loading);
  for (const row of open) window.itemFor(row);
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
    item.collapse();
    if (counted && !item.expanded) changed.add(row.nodeId);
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
