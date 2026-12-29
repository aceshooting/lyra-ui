import { captureFocusContinuity } from '../../../internal/active-element.js';
import { inheritedPreference, preferenceMediaMatches } from '../../../internal/preferences.js';
import { TREE_ATTACHED_ITEM } from '../../../internal/tree-attached-item.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import type { LyraTreeItem } from './tree-item.class.js';
import { firstEnabledTreeId, shouldCollapseBulkInstant, withHoistedTreeMotion } from './tree-operations.js';
import {
  createTreeBulkMotionBatch,
  flushTreeBulkMotionBatch,
  TREE_BULK_INSTANT_BRANCH_THRESHOLD,
  TREE_ITEM_CANCEL_REQUEST,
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

export interface ActiveTreeCollapse {
  reentered: boolean;
  wait(): Promise<void>;
}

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
  /** Whether served items still show only their server markup. The tree itself is not served. */
  readonly hydrating: boolean;
  /** Renders the tree now if it has to, so that its rows are those of the latest data. */
  flush(): void;
  largeAuthoredTree: boolean;
  bulkExpansions: number;
  bulkExpansionGeneration: number;
  bulkCollapseGeneration: number;
  readonly connectionGeneration: number;
  activeCollapse?: ActiveTreeCollapse;
  latestReveal?: { originId: string | null };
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
  host.window?.cancelFocus();
  const unmoved = captureFocusContinuity(host.element);
  const call = { originId: host.deepFocusedNode()?.nodeId ?? null };
  host.latestReveal = call;
  await host.updateComplete;
  const current = (): boolean =>
    host.latestReveal === call &&
    (unmoved() || (call.originId !== null && host.deepFocusedNode()?.nodeId === call.originId)) &&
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
  if (!current()) return false;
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

/** Waits until served items have hydrated: their first render has to repeat the markup. */
async function hydrated(host: TreeBulkHost): Promise<void> {
  await host.updateComplete;
  const waiting = host.allNodeElements().filter((node) => !node.hasUpdated && !node.hasAttribute('defer-hydration'));
  await Promise.all(waiting.map((node) => node[TREE_ITEM_OWN_UPDATE_COMPLETE]()));
}

/** Recursively expands every enabled branch in either nested or windowed mode. */
export async function expandAllTreeNodes(host: TreeBulkHost): Promise<void> {
  if (host.treeSource !== undefined) return;
  if (host.hydrating) {
    await hydrated(host);
    if (host.treeSource !== undefined || !host.element.isConnected) return;
  }
  host.flush();
  const generation = host.bulkExpansionGeneration;
  const connection = host.connectionGeneration;
  host.bulkCollapseGeneration++;
  host.activeCollapse = undefined;
  const changed = new Set<string>();
  const seen = new Set<LyraTreeItem>();
  /** The rows that had their turn. New data from a listener starts over, and passes them by. */
  const tried = new Set<unknown>();
  // A listener that removes the tree ends the reports; moving it keeps the call going.
  const wasConnected = host.element.isConnected;
  const attached = (): boolean => !wasConnected || host.element.isConnected;
  const systemReduced = preferenceMediaMatches(host.element.ownerDocument.defaultView, '(prefers-reduced-motion: reduce)');
  const motionBatch = createTreeBulkMotionBatch(
    host.element,
    systemReduced,
    systemReduced ? 'reduce' : inheritedPreference(host.element, 'data-lr-motion', 'reduce'),
    true,
  );
  host.bulkExpansions += 1;
  try {
    const current = (): boolean =>
      generation === host.bulkExpansionGeneration && host.treeSource === undefined && attached();
    while (current() && tried.size < host.nodeWalkLimit) {
      const { window } = host;
      const revision = host.dataExpansion.revision;
      const passCurrent = (): boolean => current() && host.window === window && host.dataExpansion.revision === revision;
      if (window) {
        expandTreeWindow(window, host.dataExpansion, motionBatch, changed, tried, passCurrent);
        if (host.window === window && current()) {
          window.invalidate();
          host.setSelectionSyncPending(true);
          host.syncRequested = true;
          host.requestWindowUpdate();
        }
      } else {
        await expandNestedTree(host, motionBatch, changed, seen, tried, passCurrent);
      }
      if (host.hasAuthoredItems || !current() || (host.dataExpansion.revision === revision && host.window === window)) break;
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
  if (
    generation === host.bulkExpansionGeneration &&
    connection === host.connectionGeneration &&
    attached() &&
    host.treeSource === undefined
  ) {
    emitTreeBulkToggle(host, true, changed);
  }
}

/** Closes the branches of a tree that renders nested rows, last row first. Skips the rows in `known`. */
function collapseNestedTree(
  host: TreeBulkHost,
  motionBatch: TreeBulkMotionBatch,
  changed: Set<string>,
  known: Set<unknown>,
  nodes: readonly LyraTreeItem[],
  current: () => boolean,
  attached: () => boolean,
): void {
  const { dataExpansion, hasAuthoredItems } = host;
  const open = hasAuthoredItems ? nodes : nodes.filter((node) => !known.has(dataExpansion.stayOfData(node.item)));
  for (let index = open.length - 1; index >= 0; index--) {
    if (!current()) {
      if (!attached() && !hasAuthoredItems) {
        const mounted = new Set<LyraTreeNodeData>();
        for (const node of open) if (node.item) mounted.add(node.item);
        dataExpansion.closeAll(changed, mounted, known);
        for (; index >= 0; index--) {
          const remaining = open[index]!;
          if (remaining.item) remaining[TREE_ITEM_SYNC_EXPANDED](false);
        }
      }
      return;
    }
    const node = open[index]!;
    const stay = hasAuthoredItems ? undefined : dataExpansion.stayOfData(node.item);
    if (!hasAuthoredItems && stay !== undefined && known.has(stay)) continue;
    if (node.isDisabled) {
      if (node.expanded) {
        if (stay !== undefined) known.add(stay);
        node.expanded = false;
      }
      continue;
    }
    if (!node.expanded && !node.loading) {
      // A lazy row finishing its response can invoke collapseAll() before committing its open state.
      if (!hasAuthoredItems && node.item && dataExpansion.read(node.item) === 'open') {
        if (stay !== undefined) known.add(stay);
        dataExpansion.write(node.item, false);
        node[TREE_ITEM_CANCEL_REQUEST]();
      }
      continue;
    }
    if (stay !== undefined) known.add(stay);
    const counted = node.expanded && node.hasChildren;
    withHoistedTreeMotion(node, motionBatch, () => node.collapse());
    if (counted && !node.expanded) changed.add(node.nodeId);
  }
  if (!hasAuthoredItems && (current() || !attached())) {
    dataExpansion.closeAll(changed, new Set(), known);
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
  if (host.hydrating) {
    await hydrated(host);
    if (host.treeSource !== undefined || !host.element.isConnected) return;
  }
  if (host.activeCollapse) {
    host.activeCollapse.reentered = true;
    return host.activeCollapse.wait();
  }
  let waiters: Array<() => void> | undefined;
  const active: ActiveTreeCollapse = {
    reentered: false,
    wait: () => new Promise<void>((resolve) => { (waiters ??= []).push(resolve); }),
  };
  host.activeCollapse = active;
  try {
    host.flush();
    host.bulkExpansionGeneration++;
    const priorCollapse = host.bulkCollapseGeneration;
    const connection = host.connectionGeneration;
    const changed = new Set<string>();
    /** The rows that had their turn. New data from a listener starts over, and passes them by. */
    const known = new Set<unknown>();
    // A listener that removes the tree ends the reports; moving it keeps the call going.
    const wasConnected = host.element.isConnected;
    const attached = (): boolean => !wasConnected || host.element.isConnected;
    const focused = host.deepFocusedNode();
    let motionBatch: TreeBulkMotionBatch | undefined;
    let limit = Infinity;
    let visits = 0;
    host.bulkExpansions += 1;
    try {
      const stillCollapsing = (): boolean =>
        priorCollapse === host.bulkCollapseGeneration && host.treeSource === undefined && attached();
      while (stillCollapsing() && visits + known.size < limit) {
        const { window } = host;
        const revision = host.dataExpansion.revision;
        const current = (): boolean => stillCollapsing() && host.window === window && host.dataExpansion.revision === revision;
        if (window) {
          motionBatch ??= createTreeBulkMotionBatch(host.element, true, 'reduce', false, true);
          collapseTreeWindow(window, host.dataExpansion, motionBatch, changed, known, current, attached);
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
          collapseNestedTree(host, motionBatch, changed, known, nodes, current, attached);
          if (host.treeSource !== undefined) return;
        }
        if (!stillCollapsing()) break;
        const changedPass = !host.hasAuthoredItems && (host.dataExpansion.revision !== revision || host.window !== window);
        if (!changedPass && !active.reentered) break;
        // Ends a listener that brings new rows or re-enters on every report.
        if (limit === Infinity) limit = visits + known.size + host.nodeWalkLimit;
        if (active.reentered) {
          active.reentered = false;
          visits += known.size + 1;
          known.clear();
        }
        if (changedPass) host.flush();
      }
    } finally {
      host.bulkExpansions -= 1;
      if (host.activeCollapse === active) host.activeCollapse = undefined;
    }
    const activeCollapse = priorCollapse === host.bulkCollapseGeneration && host.treeSource === undefined;
    if (!activeCollapse) {
      if (host.bulkExpansions === 0 && host.syncRequested) host.scheduleTreeSync();
    } else if (host.window) {
      host.setSelectionSyncPending(true);
      host.requestWindowUpdate();
      const activeRow = host.window.get(host.activeId);
      if (!activeRow || activeRow.parent || !activeRow.navigable) {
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
    const generation = changed.size && activeCollapse
      ? ++host.bulkCollapseGeneration
      : undefined;
    // Resolve after the hierarchy sync has restored any displaced focus, as `expandAll()` does.
    await host.updateComplete;
    if (motionBatch) flushTreeBulkMotionBatch(motionBatch);
    if (
      generation === host.bulkCollapseGeneration &&
      connection === host.connectionGeneration &&
      host.element.isConnected &&
      host.treeSource === undefined
    ) {
      emitTreeBulkToggle(host, false, changed);
    }
  } finally {
    if (host.activeCollapse === active) host.activeCollapse = undefined;
    if (waiters) for (const resolve of waiters) resolve();
  }
}
