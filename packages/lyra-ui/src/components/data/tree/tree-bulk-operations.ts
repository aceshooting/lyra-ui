import { captureFocusContinuity, deepActiveElementIn } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { inheritedPreference, preferenceMediaMatches } from '../../../internal/preferences.js';
import { TREE_ATTACHED_ITEM } from '../../../internal/tree-attached-item.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import type { LyraTreeItem } from './tree-item.class.js';
import { firstEnabledTreeId, shouldCollapseBulkInstant, withHoistedTreeMotion } from './tree-operations.js';
import {
  createTreeBulkMotionBatch,
  flushTreeBulkMotionBatch,
  TREE_BULK_INSTANT_BRANCH_THRESHOLD,
  TREE_ITEM_FLUSH,
  TREE_ITEM_OWN_UPDATE_COMPLETE,
  TREE_ITEM_SYNC_EXPANDED,
  type TreeBulkMotionBatch,
} from './tree-owner-controller.js';
import type { TreeNode } from './tree-selection.js';
import { TREE_MAX_RENDER_DEPTH, type LyraTreeNodeData } from './tree-types.js';
import { collapseTreeWindow, expandTreeWindow } from './tree-window-bulk.js';
import type { TreeWindow } from './tree-window.js';

export type TreeWindowRowEvent = 'after-expand' | 'after-collapse';

export interface TreeBulkHost {
  readonly element: HTMLElement;
  readonly treeSource: unknown;
  readonly data: readonly LyraTreeNodeData[];
  readonly dataExpansion: TreeDataExpansion;
  readonly hasAuthoredItems: boolean;
  readonly nodeWalkLimit: number;
  readonly isUpdatePending: boolean;
  readonly dataSyncPending: boolean;
  readonly window?: TreeWindow;
  readonly updateComplete: Promise<boolean>;
  /** Renders the tree now if it has to, so that its rows are those of the latest data. */
  flush(): void;
  largeAuthoredTree: boolean;
  bulkExpansions: number;
  bulkExpansionGeneration: number;
  bulkCollapseGeneration: number;
  syncRequested: boolean;
  activeId: string | null;
  setSelectionSyncPending(value: boolean): void;
  setPendingFocusId(value: string | null): void;
  [TREE_ATTACHED_ITEM](id: string): LyraTreeItem | undefined;
  nodeElements(): LyraTreeItem[];
  allNodeElements(): LyraTreeItem[];
  visibleNodes(): readonly TreeNode[];
  childrenOf(node: LyraTreeItem): LyraTreeItem[];
  isNavigable(node: LyraTreeItem): boolean;
  deepFocusedNode(): LyraTreeItem | null;
  setActive(node: TreeNode | undefined): void;
  setActiveNode(node: LyraTreeItem | undefined): void;
  focusNode(node: TreeNode): boolean | Promise<boolean>;
  scheduleTreeSync(): void;
  requestWindowUpdate(): void;
  revealSourceKey(key: string): Promise<boolean>;
  emitTreeEvent(name: string, detail: unknown): void;
}

/** Emits the after-event a motion still owed when its row entered the windowed form unmounted. */
export function emitTreeWindowRowEvent(host: TreeBulkHost, name: TreeWindowRowEvent, item: LyraTreeItem): void {
  host.emitTreeEvent(name === 'after-expand' ? 'lr-after-expand' : 'lr-after-collapse', { item });
}

function emitTreeBulkToggle(host: TreeBulkHost, expanded: boolean, changed: ReadonlySet<string>): void {
  if (changed.size > 0) {
    host.emitTreeEvent('lr-bulk-toggle', Object.freeze({ expanded, nodeIds: Object.freeze([...changed]) }));
  }
}

/** Opens the ancestors of data node `id`, scrolls its row into view, and focuses it. */
export async function revealTreeDataNode(host: TreeBulkHost, id: string): Promise<boolean> {
  if (host.treeSource !== undefined) return host.revealSourceKey(id);
  const { data } = host;
  const owner = host.element.ownerDocument;
  if (host.hasAuthoredItems) return false;
  const chain: LyraTreeNodeData[] = [];
  if (host.window && !host.isUpdatePending && !host.dataSyncPending) {
    let row = host.window.get(id);
    if (!row) return false;
    for (; row; row = row.parent ?? undefined) {
      if (row.isDisabled) return false;
      chain.push(row.item);
    }
    chain.reverse();
  } else {
    const find = (items: readonly LyraTreeNodeData[]): boolean => items.some((item) => {
      if (item.disabled) return false;
      chain.push(item);
      if (item.id === id || (item.children && find(item.children))) return true;
      chain.pop();
      return false;
    });
    if (!find(data)) return false;
  }
  const keepsFocus = captureFocusContinuity(host.element);
  await host.updateComplete;
  const current = (): boolean =>
    host.element.isConnected &&
    host.element.ownerDocument === owner &&
    host.treeSource === undefined &&
    !host.hasAuthoredItems;
  // New data keeps the call going: a listener may store the expansion it was told about. A row it removed
  // is not attached any more and ends the call below.
  for (const item of chain.slice(0, -1)) {
    if (!current()) return false;
    const branch = host[TREE_ATTACHED_ITEM](item.id);
    if (!branch) return false;
    if (branch.expanded) continue;
    branch.expand();
    await host.updateComplete;
  }
  if (!current() || !(keepsFocus() || composedContains(host.element, deepActiveElementIn(owner)))) return false;
  const target = host.window
    ? host.window.getNavigable(id)
    : host.visibleNodes().find((node) => node.nodeId === id);
  return target ? host.focusNode(target) : false;
}

/** Opens the branches of a tree that renders nested rows, level by level. */
async function expandNestedTree(
  host: TreeBulkHost,
  motionBatch: TreeBulkMotionBatch,
  changed: Set<string>,
  seen: Set<LyraTreeItem>,
  tried: Set<unknown>,
  current: () => boolean,
): Promise<void> {
  const visited = new Set<LyraTreeItem>();
  let level = host.nodeElements().map((node) => ({ node, depth: 0 }));
  while (level.length > 0 && visited.size < host.nodeWalkLimit && current()) {
    const branchesToAwait: Array<{ node: LyraTreeItem; depth: number }> = [];
    for (const entry of level) {
      const { node } = entry;
      if (!current()) break;
      if (!node.isConnected || visited.has(node) || visited.size >= host.nodeWalkLimit) continue;
      visited.add(node);
      seen.add(node);
      node[TREE_ITEM_FLUSH]();
      if (node.isDisabled) {
        node.expanded = false;
        continue;
      }
      if (node.hasChildren) {
        const key = host.dataExpansion.stayOfData(node.item) ?? node;
        if (!node.expanded && !tried.has(key)) {
          tried.add(key);
          withHoistedTreeMotion(node, motionBatch, () => node.expand());
        }
        if (node.expanded) {
          // Also a lazy branch that opened with the data its request brought.
          if (tried.has(key)) changed.add(node.nodeId);
          branchesToAwait.push(entry);
        }
      }
    }
    if (branchesToAwait.length > 0) {
      await Promise.all(branchesToAwait.map(({ node }) => node[TREE_ITEM_OWN_UPDATE_COMPLETE]()));
    }
    level = [];
    for (const { node, depth } of branchesToAwait) {
      if (depth < TREE_MAX_RENDER_DEPTH) {
        level.push(...host.childrenOf(node).map((child) => ({ node: child, depth: depth + 1 })));
      }
    }
  }
}

/** Recursively expands every enabled branch in either nested or windowed mode. */
export async function expandAllTreeNodes(host: TreeBulkHost): Promise<void> {
  if (host.treeSource !== undefined) return;
  host.flush();
  const generation = host.bulkExpansionGeneration;
  host.bulkCollapseGeneration++;
  const changed = new Set<string>();
  const seen = new Set<LyraTreeItem>();
  /** The rows that had their turn. New data from a listener starts over, and passes them by. */
  const tried = new Set<unknown>();
  const systemReduced = preferenceMediaMatches(host.element.ownerDocument.defaultView, '(prefers-reduced-motion: reduce)');
  const motionBatch = createTreeBulkMotionBatch(
    host.element,
    systemReduced,
    systemReduced ? 'reduce' : inheritedPreference(host.element, 'data-lr-motion', 'reduce'),
    true,
  );
  host.bulkExpansions += 1;
  try {
    const current = (): boolean => generation === host.bulkExpansionGeneration && host.treeSource === undefined;
    while (current() && tried.size < host.nodeWalkLimit) {
      const { data, window } = host;
      if (window) {
        expandTreeWindow(window, host.dataExpansion, changed, tried, () =>
          current() && host.window === window && host.data === data);
        if (host.window === window && current()) {
          window.invalidate();
          host.setSelectionSyncPending(true);
          host.syncRequested = true;
          host.requestWindowUpdate();
        }
      } else {
        await expandNestedTree(host, motionBatch, changed, seen, tried, () =>
          current() && host.window === window && host.data === data);
      }
      if (host.hasAuthoredItems || !current() || (host.data === data && host.window === window)) break;
      host.flush();
    }
    if (host.hasAuthoredItems && !host.largeAuthoredTree && seen.size > 100) {
      host.largeAuthoredTree = true;
    }
  } finally {
    host.bulkExpansions -= 1;
  }
  if (host.bulkExpansions === 0 && host.syncRequested) host.scheduleTreeSync();
  await host.updateComplete;
  flushTreeBulkMotionBatch(motionBatch);
  if (generation === host.bulkExpansionGeneration) emitTreeBulkToggle(host, true, changed);
}

/** Closes the branches of a tree that renders nested rows, last row first. Skips the rows in `known`. */
function collapseNestedTree(
  host: TreeBulkHost,
  motionBatch: TreeBulkMotionBatch,
  changed: Set<string>,
  known: Set<unknown>,
  nodes: readonly LyraTreeItem[],
  attached: () => boolean,
): void {
  const { dataExpansion, hasAuthoredItems } = host;
  const open = hasAuthoredItems ? nodes : nodes.filter((node) => !known.has(dataExpansion.stayOfData(node.item)));
  if (!hasAuthoredItems) {
    // Trust a mounted row's disclosure until it accepts the new lazy data.
    const mounted = new Set<LyraTreeNodeData>();
    for (const node of open) if (node.item) mounted.add(node.item);
    dataExpansion.closeAll(changed, mounted, known);
  }
  for (let index = open.length - 1; index >= 0; index--) {
    if (host.treeSource !== undefined) return;
    const node = open[index]!;
    if (!attached()) {
      if (node.item) node[TREE_ITEM_SYNC_EXPANDED](false);
      continue;
    }
    // New data of a listener removed this row.
    if (!hasAuthoredItems && node.item && dataExpansion.stayOf(node.item.id) !== dataExpansion.stayOfData(node.item)) continue;
    if (node.isDisabled) node.expanded = false;
    else {
      const counted = node.expanded && node.hasChildren;
      withHoistedTreeMotion(node, motionBatch, () => node.collapse());
      if (counted && !node.expanded) changed.add(node.nodeId);
    }
  }
}

/** The rows of a nested tree, including those below closed branches. */
function flushedTreeNodes(host: TreeBulkHost): LyraTreeItem[] {
  if (!host.hasAuthoredItems) {
    const stack = [...host.nodeElements()];
    for (let node = stack.pop(); node; node = stack.pop()) {
      node[TREE_ITEM_FLUSH]();
      stack.push(...host.childrenOf(node));
    }
  }
  return host.allNodeElements();
}

/** Recursively collapses every branch in either nested or windowed mode. */
export async function collapseAllTreeNodes(host: TreeBulkHost): Promise<void> {
  if (host.treeSource !== undefined) return;
  host.flush();
  host.bulkExpansionGeneration++;
  const priorCollapse = host.bulkCollapseGeneration;
  const changed = new Set<string>();
  /** The rows that had their turn. New data from a listener starts over, and passes them by. */
  const known = new Set<unknown>();
  // A listener that removes the tree ends the reports.
  const wasConnected = host.element.isConnected;
  const attached = (): boolean => !wasConnected || host.element.isConnected;
  const focused = host.deepFocusedNode();
  let motionBatch: TreeBulkMotionBatch | undefined;
  let limit = Infinity;
  host.bulkExpansions += 1;
  try {
    while (known.size < limit) {
      const { data, window } = host;
      if (window) {
        collapseTreeWindow(window, host.dataExpansion, changed, known, () =>
          host.window === window && host.treeSource === undefined && attached());
        window.invalidate();
      } else {
        const nodes = flushedTreeNodes(host);
        if (!motionBatch) {
          const systemReduced = preferenceMediaMatches(host.element.ownerDocument.defaultView, '(prefers-reduced-motion: reduce)');
          motionBatch = createTreeBulkMotionBatch(
            host.element,
            systemReduced,
            systemReduced ? 'reduce' : inheritedPreference(host.element, 'data-lr-motion', 'reduce'),
            false,
            shouldCollapseBulkInstant(nodes, TREE_BULK_INSTANT_BRANCH_THRESHOLD),
          );
        }
        collapseNestedTree(host, motionBatch, changed, known, nodes, attached);
        if (host.treeSource !== undefined) return;
      }
      if (host.hasAuthoredItems || host.treeSource !== undefined || !attached() || (host.data === data && host.window === window)) break;
      // Ends a listener that brings new rows on every report.
      if (limit === Infinity) limit = known.size + host.nodeWalkLimit;
      host.flush();
    }
  } finally {
    host.bulkExpansions -= 1;
  }
  if (host.window) {
    host.setSelectionSyncPending(true);
    host.requestWindowUpdate();
    const active = host.window.get(host.activeId);
    if (!active || active.parent || !active.navigable) {
      host.setActive(host.window.roots.find((row) => !row.isDisabled));
    }
    if (focused) host.setPendingFocusId(host.activeId);
  } else {
    if (host.bulkExpansions === 0 && host.syncRequested) host.scheduleTreeSync();
    // Use data only before mount. Live rows reflect DOM exclusions from the tab order.
    const topLevel = host.nodeElements();
    const mountedTopLevel = host.hasAuthoredItems || topLevel.length > 0;
    const activeTopLevel = mountedTopLevel
      ? topLevel.some((node) => host.isNavigable(node) && node.nodeId === host.activeId)
      : host.data.some((item) => !item.disabled && item.id === host.activeId);
    if (!activeTopLevel) {
      // Patch the tab stop directly: when no branch toggles, nothing else re-renders the rows.
      const fallback = topLevel.find((node) => host.isNavigable(node));
      if (fallback) host.setActiveNode(fallback);
      else host.activeId = mountedTopLevel ? null : firstEnabledTreeId(host.data);
    }
    if (focused) {
      host.setPendingFocusId(host.activeId);
      host.scheduleTreeSync();
    }
  }
  // A repeated no-op collapse should not erase the first effective report.
  const generation = changed.size && priorCollapse === host.bulkCollapseGeneration
    ? ++host.bulkCollapseGeneration
    : undefined;
  // Resolve after the hierarchy sync has restored any displaced focus, as `expandAll()` does.
  await host.updateComplete;
  if (motionBatch) flushTreeBulkMotionBatch(motionBatch);
  if (generation === host.bulkCollapseGeneration && host.element.isConnected && host.treeSource === undefined) {
    emitTreeBulkToggle(host, false, changed);
  }
}
