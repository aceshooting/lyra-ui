import { composedParentElement } from '../../../internal/active-element.js';
import { isAriaTrue } from '../../../internal/aria-values.js';
import { tag } from '../../../internal/prefix.js';
import { isSafeIcon, normalizeBadges } from './tree-data-normalize.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import type { LyraTreeItem } from './tree-item.class.js';
import {
  configureTreeItemOwner,
  treeItemOwnerContext,
  withTreeItemMotionPreference,
  type TreeBulkMotionBatch,
} from './tree-owner-controller.js';
import {
  TREE_MAX_RENDER_DEPTH,
  type LyraTreeNodeData,
  type LyraTreePointerReorderDetail,
  type TreeSelection,
} from './tree-types.js';

/** What the selection, navigation and reorder walks read from a row: a rendered `<lr-tree-item>`,
 *  or the record of a windowed data row that may have no element at the moment. */
export interface TreeNodeLike<N> {
  readonly nodeId: string;
  readonly nodeLabel: string;
  readonly isDisabled: boolean;
  readonly hasChildren: boolean;
  readonly selected: boolean;
  readonly expanded: boolean;
  /** Zero-based depth of a record; an element's depth comes from its owner context. */
  readonly treeDepth?: number;
  childItems(): N[];
}

export function treeNodeDepth(node: TreeNodeLike<unknown>): number {
  return node.treeDepth ?? treeItemOwnerContext(node as unknown as LyraTreeItem).depth;
}

export interface TreeSiblings<N> {
  readonly parent: N | null;
  readonly siblings: N[];
  readonly index: number;
}

export interface PendingTreeReorder<N = LyraTreeItem> {
  node: N;
  parent: N | null;
  originalSiblings: N[];
  targetSibling: N;
  fromIndex: number;
  toIndex: number;
}

export interface PendingPointerTreeReorder {
  readonly detail: LyraTreePointerReorderDetail;
  readonly sourceOrder: readonly string[];
  readonly targetOrder: readonly string[];
}

export interface TreeSourceControllerReaders {
  readonly hierarchyField: (value: unknown, key: string) => unknown;
  readonly hierarchyKey: (value: unknown) => string;
  readonly hierarchyText: (value: unknown) => string;
}

/**
 * Whether `node` is excluded from interaction because of markup inside `root` (`inert`, `hidden`,
 * or `aria-hidden="true"` on the node or any composed ancestor below `root`). Ancestors outside
 * `root` are intentionally ignored so modal-inerted pages do not empty the roving walk.
 */
export function isExcludedWithin(node: Element, root: Element): boolean {
  for (let current: Element | null = node; current && current !== root; current = composedParentElement(current)) {
    if (current.hasAttribute('inert') || current.hasAttribute('hidden') || isAriaTrue(current.getAttribute('aria-hidden'))) {
      return true;
    }
  }
  return false;
}

/** Validates and freezes a single `treeSource` value against key identity, icon safety, and the
 *  65,536-unit row display budget. Throws on invalid/hostile values so the source controller fails
 *  closed to its localized error state. */
export function normalizeTreeSourceValue(
  readers: TreeSourceControllerReaders,
  value: unknown,
  key: string,
): LyraTreeNodeData {
  const { hierarchyField, hierarchyKey, hierarchyText } = readers;
  const id = hierarchyKey(hierarchyField(value, 'id'));
  if (id !== key) throw new TypeError('Hierarchy domain key mismatch');
  const label = hierarchyText(hierarchyField(value, 'label'));
  const description = hierarchyText(hierarchyField(value, 'description'));
  const accessibleLabel = hierarchyText(hierarchyField(value, 'accessibleLabel'));
  const icon = hierarchyField(value, 'icon');
  if (icon !== undefined && !isSafeIcon(icon)) {
    throw new TypeError('Hierarchy display icon cannot be rendered safely');
  }
  const normalized = normalizeBadges(hierarchyField(value, 'badges'));
  let units =
    label.length +
    description.length +
    accessibleLabel.length +
    (typeof icon === 'string' ? icon.length : 0);
  for (const badge of normalized.badges ?? []) units += badge.text.length + (badge.label?.length ?? 0);
  if (normalized.truncated || units > 65_536) throw new RangeError('Hierarchy display value exceeds its row budget');
  return Object.freeze({
    id,
    label,
    description,
    accessibleLabel,
    icon,
    badges: normalized.badges,
  });
}

/** Runs one bulk expand/collapse action on `node` reusing the tree's hoisted motion preference
 *  and batching post-render animation reads so style recalculation never interleaves with writes. */
export function withHoistedTreeMotion(
  node: LyraTreeItem,
  batch: TreeBulkMotionBatch,
  run: () => void,
): void {
  let reduced = batch.reduced;
  if (!batch.systemReduced && !batch.bulkInstant) {
    let resolved: string | undefined;
    for (let current: Element | null = node; current && current !== batch.tree; current = composedParentElement(current)) {
      const value = current.getAttribute('data-lr-motion');
      if (value === 'reduce' || value === 'system') {
        resolved = value;
        break;
      }
    }
    reduced = (resolved ?? batch.inheritedMotion) === 'reduce';
  }
  withTreeItemMotionPreference(node, reduced, run, batch);
}

/** Every item in document order, including descendants of collapsed branches. */
export function collectAllTreeNodes<N extends TreeNodeLike<N>>(roots: readonly N[], limit: number): N[] {
  const result: N[] = [];
  const seen = new Set<N>();
  const stack = roots.map((node) => ({ node, depth: 0 })).reverse();
  while (stack.length > 0 && result.length < limit) {
    const { node, depth } = stack.pop()!;
    if (seen.has(node)) continue;
    seen.add(node);
    result.push(node);
    if (depth >= TREE_MAX_RENDER_DEPTH) continue;
    const children = node.childItems();
    for (let index = children.length - 1; index >= 0; index--) {
      stack.push({ node: children[index]!, depth: depth + 1 });
    }
  }
  return result;
}

/** Every currently visible (ancestor-expanded and navigable) node, top-to-bottom. */
export function collectVisibleTreeNodes(
  roots: readonly LyraTreeItem[],
  limit: number,
  isNavigable: (node: LyraTreeItem) => boolean,
): LyraTreeItem[] {
  const acc: LyraTreeItem[] = [];
  const seen = new Set<LyraTreeItem>();
  const stack = roots.map((node) => ({ node, depth: 0 })).reverse();
  while (stack.length > 0 && acc.length < limit) {
    const { node, depth } = stack.pop()!;
    if (seen.has(node)) continue;
    seen.add(node);
    if (!isNavigable(node)) continue;
    acc.push(node);
    if (!node.expanded || depth >= TREE_MAX_RENDER_DEPTH) continue;
    const children = node.childItems();
    for (let index = children.length - 1; index >= 0; index--) {
      stack.push({ node: children[index]!, depth: depth + 1 });
    }
  }
  return acc;
}

/** Whether an item below `root` carries `id`, bounded by `limit`. */
export function subtreeContainsTreeId(root: LyraTreeItem, id: string | null, limit: number): boolean {
  if (id == null) return false;
  const stack = root.childItems().map((item) => ({ item, depth: treeItemOwnerContext(root).depth + 1 }));
  for (let visited = 0; stack.length > 0 && visited < limit; visited++) {
    const { item, depth } = stack.pop()!;
    if (depth > TREE_MAX_RENDER_DEPTH) continue;
    if (item.nodeId === id) return true;
    if (depth < TREE_MAX_RENDER_DEPTH) {
      stack.push(...item.childItems().map((child) => ({ item: child, depth: depth + 1 })));
    }
  }
  return false;
}

export function findTreeDataItem(items: readonly LyraTreeNodeData[], id: string): LyraTreeNodeData | undefined {
  const stack = [...items].reverse();
  const seen = new Set<LyraTreeNodeData>();
  while (stack.length > 0) {
    const item = stack.pop()!;
    if (seen.has(item)) continue;
    seen.add(item);
    if (item.id === id) return item;
    if (item.children) {
      for (let i = item.children.length - 1; i >= 0; i--) {
        const child = item.children[i];
        if (child) stack.push(child);
      }
    }
  }
  return undefined;
}

export function firstEnabledTreeId(items: readonly LyraTreeNodeData[]): string | null {
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (!item || item.disabled) continue;
    return item.id;
  }
  return null;
}

export function isEnabledReachableTreeId(
  items: readonly LyraTreeNodeData[],
  id: string,
  dataExpansion: TreeDataExpansion,
): boolean {
  const stack = items.map((item) => ({ item, depth: 0 })).reverse();
  const seen = new Set<LyraTreeNodeData>();
  while (stack.length > 0) {
    const { item, depth } = stack.pop()!;
    if (seen.has(item)) continue;
    seen.add(item);
    if (item.disabled) continue;
    if (item.id === id) return true;
    if (!item.children || depth >= TREE_MAX_RENDER_DEPTH || dataExpansion.read(item) !== 'open') continue;
    for (let i = item.children.length - 1; i >= 0; i--) {
      const child = item.children[i];
      if (child) stack.push({ item: child, depth: depth + 1 });
    }
  }
  return false;
}

/** Resolves the exact rendered sibling list for either child model. */
export function findRenderedTreeSiblings(
  node: LyraTreeItem,
  topLevelNodes: () => LyraTreeItem[],
): { parent: LyraTreeItem | null; siblings: LyraTreeItem[]; index: number } | undefined {
  const root = node.getRootNode() as Document | ShadowRoot;
  const shadowHost = 'host' in root ? root.host : null;
  const shadowParent = shadowHost?.localName === tag('tree-item') ? (shadowHost as LyraTreeItem) : null;
  const lightParent =
    node.parentElement?.localName === tag('tree-item') ? (node.parentElement as LyraTreeItem) : null;
  const parentItem = shadowParent ?? lightParent;
  const siblings = parentItem ? parentItem.childItems() : topLevelNodes();
  const index = siblings.indexOf(node);
  if (index < 0) return undefined;
  return { parent: parentItem, siblings, index };
}

export function selectableInSingleTreeMode(node: TreeNodeLike<unknown>, selection: TreeSelection): boolean {
  return !node.isDisabled && (selection !== 'leaf' || !node.hasChildren);
}

export function setTreeBranchSelection<N extends TreeNodeLike<N>>(
  node: N,
  selected: boolean,
  leavesOnly: boolean,
  limit: number,
  setSelection: (target: N, nextSelected: boolean, indeterminate: boolean) => void,
  seen = new Set<N>(),
): void {
  const stack = [{ node, depth: treeNodeDepth(node) }];
  while (stack.length > 0 && seen.size < limit) {
    const { node: current, depth } = stack.pop()!;
    if (seen.has(current) || current.isDisabled) continue;
    seen.add(current);
    const children = current.childItems().filter((child) => !child.isDisabled);
    if (!leavesOnly || children.length === 0) {
      setSelection(current, leavesOnly && current.hasChildren ? false : selected, false);
    } else {
      setSelection(current, false, false);
    }
    if (depth < TREE_MAX_RENDER_DEPTH) {
      for (let index = children.length - 1; index >= 0; index--) {
        stack.push({ node: children[index]!, depth: depth + 1 });
      }
    }
  }
}

export function deriveMultipleTreeSelection<N extends TreeNodeLike<N>>(
  node: N,
  leavesOnly: boolean,
  limit: number,
  setSelection: (target: N, nextSelected: boolean, indeterminate: boolean) => void,
): 'all' | 'some' | 'none' | 'ignored' {
  type SelectionState = 'all' | 'some' | 'none' | 'ignored';
  const states = new Map<N, SelectionState>();
  const stack: Array<{ item: N; visited: boolean; depth: number }> = [{ item: node, visited: false, depth: 0 }];
  const queued = new Set<N>();
  while (stack.length > 0) {
    const entry = stack.pop()!;
    if (entry.visited) {
      const current = entry.item;
      if (current.isDisabled) {
        setSelection(current, false, false);
        states.set(current, 'ignored');
        continue;
      }
      const children = current.childItems().filter((child) => !child.isDisabled);
      if (children.length === 0) {
        if (leavesOnly && current.hasChildren) {
          setSelection(current, false, false);
          states.set(current, 'none');
        } else {
          setSelection(current, current.selected, false);
          states.set(current, current.selected ? 'all' : 'none');
        }
        continue;
      }
      const childStates = children
        .map((child) => states.get(child) ?? 'ignored')
        .filter((state) => state !== 'ignored');
      if (childStates.length === 0) {
        setSelection(current, false, false);
        states.set(current, 'none');
        continue;
      }
      const all = childStates.every((state) => state === 'all');
      const none = childStates.every((state) => state === 'none');
      setSelection(current, all, !all && !none);
      states.set(current, all ? 'all' : none ? 'none' : 'some');
      continue;
    }
    if (queued.size >= limit) continue;
    if (queued.has(entry.item)) continue;
    queued.add(entry.item);
    stack.push({ ...entry, visited: true });
    if (entry.depth >= TREE_MAX_RENDER_DEPTH) continue;
    const children = entry.item.childItems();
    for (let index = children.length - 1; index >= 0; index--) {
      if (!queued.has(children[index]!)) {
        stack.push({ item: children[index]!, visited: false, depth: entry.depth + 1 });
      }
    }
  }
  return states.get(node) ?? 'none';
}

/** Keeps at most one selected node, which `'leaf'` mode also requires to be a leaf. */
export function normalizeSingleTreeSelection<N extends TreeNodeLike<N>>(
  selection: 'single' | 'leaf',
  nodes: readonly N[],
  setSelection: (target: N, nextSelected: boolean, indeterminate: boolean) => void,
): void {
  let kept = false;
  for (const node of nodes) {
    const selected = !kept && node.selected && selectableInSingleTreeMode(node, selection);
    setSelection(node, selected, false);
    if (selected) kept = true;
  }
}

/** Checks whether a pending keyboard reorder was confirmed in the rendered DOM.
 *  Returns `'pending'` to keep waiting, `'reject'` to clear without announcement, or the confirmed
 *  announcement details `{ label, index, total }`. */
export function evaluateKeyboardTreeReorder<N extends TreeNodeLike<N>>(
  pending: PendingTreeReorder<N>,
  findSiblings: (node: N) => TreeSiblings<N> | undefined,
): 'pending' | 'reject' | { readonly label: string; readonly index: number; readonly total: number } {
  const found = findSiblings(pending.node);
  if (!found) return 'reject';
  const orderChanged =
    found.siblings.length !== pending.originalSiblings.length ||
    found.siblings.some((node, index) => node !== pending.originalSiblings[index]);
  if (!orderChanged) return 'pending';
  if (
    found.parent !== pending.parent ||
    found.index !== pending.toIndex ||
    found.siblings[pending.fromIndex] !== pending.targetSibling
  ) {
    return 'reject';
  }
  return { label: pending.node.nodeLabel, index: found.index + 1, total: found.siblings.length };
}

/** Checks whether a pending pointer reorder was confirmed in the rendered DOM. */
export function evaluatePointerTreeReorder<N extends TreeNodeLike<N>>(
  request: PendingPointerTreeReorder,
  nodes: readonly N[],
  findSiblings: (node: N) => TreeSiblings<N> | undefined,
  siblingIds: (parentId: string | null, visible: readonly N[]) => string[],
): 'pending' | 'reject' | { readonly label: string; readonly index: number; readonly total: number } {
  const pending = request.detail;
  const node = nodes.find((item) => item.nodeId === pending.nodeId);
  const anchor = nodes.find((item) => item.nodeId === pending.targetNodeId);
  const location = node && findSiblings(node);
  if (!node || !anchor || !location) return 'reject';
  const parentId = location.parent?.nodeId ?? null;
  const source = siblingIds(pending.fromParentNodeId, nodes);
  const sameParent = pending.fromParentNodeId === pending.toParentNodeId;
  const target = sameParent ? source : siblingIds(pending.toParentNodeId, nodes);
  const sameOrder = (left: readonly string[], right: readonly string[]): boolean =>
    left.length === right.length && left.every((id, index) => right[index] === id);
  if (sameOrder(source, request.sourceOrder) && sameOrder(target, request.targetOrder)) return 'pending';
  const removed = request.sourceOrder.filter((id) => id !== pending.nodeId);
  const expected = [...(sameParent ? removed : request.targetOrder)];
  expected.splice(pending.toIndex, 0, pending.nodeId);
  if (!sameOrder(target, expected) || (!sameParent && !sameOrder(source, removed))) return 'reject';
  const anchorIndex = location.index + (pending.position === 'before' ? 1 : -1);
  if (parentId !== pending.toParentNodeId || location.index !== pending.toIndex || location.siblings[anchorIndex] !== anchor) {
    return 'reject';
  }
  return { label: node.nodeLabel, index: location.index + 1, total: location.siblings.length };
}

/** Whether `candidate` is connected, navigable, and all of its composed `<lr-tree-item>` ancestors
 *  inside `tree` are expanded and enabled, avoiding a full tree walk when verifying the active row. */
export function isActiveTreeNodeReachable(
  tree: Element,
  candidate: LyraTreeItem | undefined,
  activeId: string | null,
  isNavigable: (node: LyraTreeItem) => boolean,
): boolean {
  if (!candidate || !candidate.isConnected || candidate.nodeId !== activeId || !isNavigable(candidate)) {
    return false;
  }
  let depth = 0;
  const itemTag = tag('tree-item');
  for (let current = composedParentElement(candidate); current && current !== tree; current = composedParentElement(current)) {
    if (current.localName === itemTag) {
      const ancestor = current as LyraTreeItem;
      depth += 1;
      if (!ancestor.expanded || ancestor.isDisabled || depth > TREE_MAX_RENDER_DEPTH) {
        return false;
      }
    }
  }
  return true;
}

/** Whether a bulk collapse over `nodes` exceeds `threshold` expanded branches without custom inline
 *  motion overrides, allowing immediate collapse without hundreds of concurrent hide animations. */
export function shouldCollapseBulkInstant(
  nodes: readonly LyraTreeItem[],
  threshold: number,
): boolean {
  let expandedBranches = 0;
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index]!;
    if (!node.isDisabled && node.expanded && node.hasChildren) {
      if (node.hasAttribute('style') || node.hasAttribute('data-lr-motion')) return false;
      expandedBranches += 1;
    }
  }
  return expandedBranches > threshold;
}

/** Pushes owner context through the rendered item hierarchy in a single iterative walk. */
export function applyTreeHierarchyContext(params: {
  readonly roots: readonly LyraTreeItem[];
  readonly hasAuthoredItems: boolean;
  readonly declaredRootCount: number;
  readonly declaredChildCount: (path: string) => number | undefined;
  readonly nodeWalkLimit: number;
  readonly activeId: string | null;
  readonly readActiveId: () => string | null;
  readonly selection: TreeSelection;
  readonly dataExpansion: TreeDataExpansion;
  readonly expandIcon: Element | null;
  readonly collapseIcon: Element | null;
  readonly pointerReorderable: boolean;
  readonly largeTree?: boolean;
  readonly eagerIconBudget?: { remaining: number };
  readonly syncOwner: (closedBy?: HTMLElement) => void;
  readonly focusOwner: (item: HTMLElement) => void;
  readonly onActiveMatch: (node: LyraTreeItem) => void;
}): void {
  const {
    roots,
    hasAuthoredItems,
    declaredRootCount,
    declaredChildCount,
    nodeWalkLimit,
    activeId,
    readActiveId,
    selection,
    dataExpansion,
    expandIcon,
    collapseIcon,
    pointerReorderable,
    largeTree,
    eagerIconBudget,
    syncOwner,
    focusOwner,
    onActiveMatch,
  } = params;
  const rootCount = hasAuthoredItems ? roots.length : declaredRootCount;
  const stack: Array<{
    node: LyraTreeItem;
    ancestry: readonly LyraTreeNodeData[];
    depth: number;
    setSize: number;
    posInSet: number;
    path?: string;
    expansionVisible: boolean;
  }> = [];
  for (let index = roots.length - 1; index >= 0; index--) {
    stack.push({
      node: roots[index]!,
      ancestry: [],
      depth: 0,
      setSize: rootCount,
      posInSet: index + 1,
      path: hasAuthoredItems ? undefined : String(index),
      expansionVisible: true,
    });
  }
  const seen = new Set<LyraTreeItem>();
  while (stack.length > 0 && seen.size < nodeWalkLimit) {
    const frame = stack.pop()!;
    if (seen.has(frame.node)) continue;
    seen.add(frame.node);
    if (frame.node.nodeId === activeId) onActiveMatch(frame.node);
    configureTreeItemOwner(frame.node, {
      ...treeItemOwnerContext(frame.node),
      activeId: null,
      activeNodeId: readActiveId,
      ancestry: frame.ancestry,
      depth: frame.depth,
      setSize: frame.setSize,
      posInSet: frame.posInSet,
      selection,
      ownsSelection: true,
      dataExpansion: frame.path !== undefined ? dataExpansion : undefined,
      dataPath: frame.path,
      declaredChildCount: frame.path !== undefined ? declaredChildCount : undefined,
      expansionVisible: frame.expansionVisible,
      expandIcon,
      collapseIcon,
      pointerReorderable,
      largeTree,
      eagerIconBudget,
      syncOwner,
      focusOwner,
    });
    if (frame.depth >= TREE_MAX_RENDER_DEPTH) continue;
    const children = frame.node.childItems();
    const declaredCount =
      (frame.path !== undefined ? declaredChildCount(frame.path) : undefined) ??
      frame.node.item?.children?.length ??
      children.length;
    const childAncestry = frame.node.item
      ? [...frame.ancestry, frame.node.item]
      : frame.ancestry;
    const expansionVisible = frame.expansionVisible && frame.node.expanded && !frame.node.isDisabled;
    for (let index = children.length - 1; index >= 0; index--) {
      stack.push({
        node: children[index]!,
        ancestry: childAncestry,
        depth: frame.depth + 1,
        setSize: declaredCount,
        posInSet: index + 1,
        path: frame.path !== undefined ? `${frame.path}/${index}` : undefined,
        expansionVisible,
      });
    }
  }
}

/** The item of `tree` that emitted `event`: its composed path starts there, so no walk over the
 *  hierarchy is needed. `undefined` for an item of a tree nested in one of this tree's rows, `null`
 *  when no item emitted it. */
export function emittingTreeItem(event: Event, tree: Element): LyraTreeItem | undefined | null {
  const path = event.composedPath();
  const origin = path[0] as Partial<Element> | undefined;
  if (origin?.nodeType !== 1 || origin.localName !== tag('tree-item')) return null;
  const treeTag = tag('tree');
  const owner = path.find((target) => target === tree || (target as Partial<Element>).localName === treeTag);
  return owner === tree ? origin as LyraTreeItem : undefined;
}
