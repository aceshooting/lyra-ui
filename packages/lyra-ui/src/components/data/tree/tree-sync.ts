import { activeFocusFromHost, isFocusLost } from '../../../internal/active-element.js';
import { holdFocus } from '../../../internal/control-focus-repair.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { createElementFor, isDefinedForRoot } from '../../../internal/definition-registry.js';
import { tag } from '../../../internal/prefix.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import type { LyraTreeItem } from './tree-item.class.js';
import { applyTreeHierarchyContext, isActiveTreeNodeReachable } from './tree-operations.js';
import { configureTreeItemOwner, treeItemOwnerContext, type TreeRowHost } from './tree-owner-controller.js';
import type { TreeNode } from './tree-selection.js';
import type { LyraTreeNodeData, TreeSelection } from './tree-types.js';
import { TREE_WINDOW_THRESHOLD, TreeWindow, TreeWindowRow } from './tree-window.js';
import { interruptMotions } from './tree-window-bulk.js';

export interface TreeSyncHost {
  readonly element: HTMLElement;
  readonly data: readonly LyraTreeNodeData[];
  readonly dataExpansion: TreeDataExpansion;
  readonly selection: TreeSelection;
  readonly hasAuthoredItems: boolean;
  readonly withoutWindowing: boolean;
  readonly pointerReorderable: boolean;
  readonly isLargeTree: boolean;
  readonly eagerIconBudget: { remaining: number };
  readonly declaredRootCount: number;
  readonly nodeWalkLimit: number;
  readonly generatedNodes: WeakSet<LyraTreeItem>;
  readonly readActiveId: () => string | null;
  readonly readDeclaredChildCount: (path: string) => number | undefined;
  readonly requestContextSync: (closedBy?: HTMLElement) => void;
  readonly onItemFocus: (element: HTMLElement) => void;
  readonly onWindowExclusion: () => void;
  readonly rowHost: TreeRowHost;
  window?: TreeWindow;
  windowUnavailable: boolean;
  readonly activeId: string | null;
  activeNode?: LyraTreeItem;
  readonly lastFocusedNodeId: string | null;
  vacated?: { readonly next: Node | null; readonly scope: Node };
  pendingFocusId: string | null;
  exclusionMutationPending: boolean;
  rovingResolvePending: boolean;
  setDataSyncPending(value: boolean): void;
  setSelectionSyncPending(value: boolean): void;
  setCarriedSelection(value: ReadonlyMap<string, { item: LyraTreeNodeData; selected: boolean }> | undefined): void;
  setOwedMotions(value: (() => void) | undefined): void;
  itemElements(): LyraTreeItem[];
  allNodeElements(): LyraTreeItem[];
  visibleNodes(): readonly TreeNode[];
  visibleNodeElements(): LyraTreeItem[];
  isNavigable(node: LyraTreeItem): boolean;
  iconSource(name: 'expand-icon' | 'collapse-icon'): Element | null;
  setActive(node: TreeNode | undefined): void;
  setActiveNode(node: LyraTreeItem | undefined): void;
  requestSourceRuntime(shouldApply: () => boolean, onFailed: () => void): void;
  cancelReordersForModeSwitch(): void;
  emitWindowRow(name: 'after-expand' | 'after-collapse', item: LyraTreeItem): void;
}

/** Configures a top-level `<lr-tree-item>` with its owner hierarchy context. */
export function configureTreeRootItem(
  host: TreeSyncHost,
  node: LyraTreeItem,
  index: number,
  setSize: number,
  expandIcon: Element | null,
  collapseIcon: Element | null,
  dataMode: boolean,
): void {
  configureTreeItemOwner(node, {
    ...treeItemOwnerContext(node),
    activeId: null,
    activeNodeId: host.readActiveId,
    ancestry: [],
    depth: 0,
    setSize,
    posInSet: index + 1,
    selection: host.selection,
    ownsSelection: true,
    ...(dataMode
      ? {
          dataExpansion: host.dataExpansion,
          dataPath: String(index),
          declaredChildCount: host.readDeclaredChildCount,
          expansionVisible: true,
        }
      : {}),
    expandIcon,
    collapseIcon,
    pointerReorderable: host.pointerReorderable,
    largeTree: host.isLargeTree,
    eagerIconBudget: host.eagerIconBudget,
    childRows: undefined,
    rowHost: undefined,
    syncOwner: host.requestContextSync,
    focusOwner: host.onItemFocus,
  });
}

/** Pushes hierarchy context to either mounted windowed rows or the nested tree walk. */
export function applyTreeContextPass(host: TreeSyncHost, roots: readonly LyraTreeItem[]): void {
  if (host.window) {
    host.window.configureMounted();
    return;
  }
  applyTreeHierarchyContext({
    roots,
    hasAuthoredItems: host.hasAuthoredItems,
    declaredRootCount: host.declaredRootCount,
    declaredChildCount: host.readDeclaredChildCount,
    nodeWalkLimit: host.nodeWalkLimit,
    activeId: host.activeId,
    readActiveId: host.readActiveId,
    selection: host.selection,
    dataExpansion: host.dataExpansion,
    expandIcon: host.iconSource('expand-icon'),
    collapseIcon: host.iconSource('collapse-icon'),
    pointerReorderable: host.pointerReorderable,
    largeTree: host.isLargeTree,
    eagerIconBudget: host.eagerIconBudget,
    syncOwner: host.requestContextSync,
    focusOwner: host.onItemFocus,
    onActiveMatch: (node) => host.setActiveNode(node),
  });
}

/** By-id reconciliation of top-level data items in the nested (non-windowed) form. */
export function syncTreeDataNodes(host: TreeSyncHost): void {
  const expandIcon = host.iconSource('expand-icon');
  const collapseIcon = host.iconSource('collapse-icon');
  const existingById = new Map<string, LyraTreeItem[]>();
  for (const node of host.itemElements()) {
    if (!node.item) continue;
    const matches = existingById.get(node.item.id) ?? [];
    matches.push(node);
    existingById.set(node.item.id, matches);
  }
  let previousSibling: LyraTreeItem | null = null;
  for (let index = 0; index < host.data.length; index++) {
    const item = host.data[index]!;
    const matches = existingById.get(item.id);
    // An item whose id left the data meanwhile showed another branch, and goes with it.
    const stay = host.dataExpansion.stayOfData(item);
    const kept = matches?.findIndex((match) => host.dataExpansion.stayOfData(match.item) === stay) ?? -1;
    let node = kept < 0 ? undefined : matches!.splice(kept, 1)[0];
    if (!node) {
      node = createElementFor(host.element, tag('tree-item')) as LyraTreeItem;
      host.generatedNodes.add(node);
    }
    node.item = item;
    configureTreeRootItem(host, node, index, host.declaredRootCount, expandIcon, collapseIcon, true);
    const targetPosition: Element | null = previousSibling
      ? previousSibling.nextElementSibling
      : host.element.firstElementChild;
    if (targetPosition !== node) host.element.insertBefore(node, targetPosition);
    previousSibling = node;
  }
  for (const nodes of existingById.values()) for (const node of nodes) node.remove();
  // Rows whose class is missing join the tree with the update that follows its definition.
  if (previousSibling && !('childItems' in previousSibling)) {
    host.setDataSyncPending(true);
    host.setSelectionSyncPending(true);
  }
}

/** Switches between nested and windowed forms based on node count, authored children, and flags. */
export function syncTreeWindowMode(host: TreeSyncHost): void {
  const wanted = !host.hasAuthoredItems && !host.withoutWindowing && !host.windowUnavailable &&
    host.dataExpansion.size > TREE_WINDOW_THRESHOLD && Boolean(host.element.ownerDocument?.defaultView) &&
    isDefinedForRoot(host.element, tag('tree-item'));
  if (wanted) {
    host.requestSourceRuntime(
      () => host.window !== undefined,
      () => { host.windowUnavailable = true; },
    );
  }
  if (wanted === Boolean(host.window)) return;
  host.setDataSyncPending(true);
  host.setSelectionSyncPending(true);
  host.cancelReordersForModeSwitch();
  if (wanted) {
    host.setOwedMotions(interruptMotions(
      host.allNodeElements(),
      (name, item) => host.emitWindowRow(name, item),
      () => host.element.isConnected && host.window,
    ));
    host.window = new TreeWindow(host.element, {
      expansion: host.dataExpansion,
      declaredChildCount: host.readDeclaredChildCount,
      activeId: host.readActiveId,
      created: (element) => host.generatedNodes.add(element),
      onExclusion: host.onWindowExclusion,
      context: () => ({
        activeNodeId: host.readActiveId,
        selection: host.selection,
        dataExpansion: host.dataExpansion,
        expandIcon: host.iconSource('expand-icon'),
        collapseIcon: host.iconSource('collapse-icon'),
        pointerReorderable: host.pointerReorderable,
        syncOwner: host.requestContextSync,
        focusOwner: host.onItemFocus,
        rowHost: host.rowHost,
      }),
    });
  } else {
    const keepRoots = !host.hasAuthoredItems;
    const retainedRootIds = keepRoots ? new Set(host.data.map((item) => item.id)) : undefined;
    host.setCarriedSelection(host.window!.clear(keepRoots, retainedRootIds));
    host.window = undefined;
  }
  host.activeNode = undefined;
}

/** The closed row that hides the active one, before that row has told the tree. */
function closedOver(host: TreeSyncHost, visible: readonly TreeNode[]): TreeNode | undefined {
  const hidden = host.activeNode;
  return hidden && visible.find((row) => !(row instanceof TreeWindowRow) && !row.expanded && row !== hidden && composedContains(row, hidden));
}

/** The first visible row after a vacated place, else the last one before it. */
function nodeBeside(visible: readonly TreeNode[], place: TreeSyncHost['vacated']): TreeNode | undefined {
  if (!place?.scope.isConnected) return undefined;
  const { next, scope } = place;
  const rows = visible.filter((node): node is LyraTreeItem => !(node instanceof TreeWindowRow));
  // Without a sibling the place was the last one in its branch, and goes on after it.
  const after = (row: Node): boolean => next?.isConnected
    ? row === next || Boolean(next.compareDocumentPosition(row) & 4)
    : !scope.contains(row) && Boolean(scope.compareDocumentPosition(row) & 4);
  return rows.find(after) ?? rows.at(-1);
}

/** Re-derives the roving target from the live DOM and queues focus repair for platform exclusions. */
export function resolveTreeActiveFromDom(host: TreeSyncHost): void {
  const exclusionMutation = host.exclusionMutationPending;
  const reconnected = host.rovingResolvePending;
  host.exclusionMutationPending = false;
  host.rovingResolvePending = false;
  const visible = host.visibleNodes();
  const current = host.window
    ? host.window.getNavigable(host.activeId)
    : visible.find((node) => node.nodeId === host.activeId);
  const displaced = current ? null : host.activeId;
  const closed = current ? undefined : closedOver(host, visible);
  host.setActive(current ?? closed ?? nodeBeside(visible, host.vacated) ?? visible[0]);
  host.vacated = undefined;
  // Detachment drops the remembered roving element, so a reconnect clears any stale stop itself.
  if (reconnected && !host.window) {
    for (const node of host.allNodeElements()) {
      if (node !== host.activeNode && node.tabIndex === 0) node.tabIndex = -1;
    }
  }
  if (current) return;
  if (!exclusionMutation && !closed) return;
  if (displaced == null || displaced !== host.lastFocusedNodeId) return;
  const ownerDocument = host.element.ownerDocument;
  const active = activeFocusFromHost(host.element);
  const strandedOnDisplaced =
    active?.nodeType === 1 &&
    active.localName === tag('tree-item') &&
    (active as LyraTreeItem).nodeId === displaced &&
    composedContains(host.element, active);
  if (active !== null && active !== ownerDocument.body && !strandedOnDisplaced) return;
  host.pendingFocusId = host.activeId ?? displaced;
}

/** Replaces an unreachable data-tree roving target with the first navigable row. */
export function repairTreeExcludedActiveNode(host: TreeSyncHost): void {
  if (host.hasAuthoredItems) return;
  if (host.window) {
    if (!host.window.getNavigable(host.activeId)) host.setActive(host.window.navigable[0]);
    host.window.syncTabStop();
    return;
  }
  if (isActiveTreeNodeReachable(host.element, host.activeNode, host.activeId, (node) => host.isNavigable(node))) return;
  const visible = host.visibleNodeElements();
  if (visible.some((node) => node.nodeId === host.activeId)) return;
  host.setActiveNode(visible[0]);
}

/** Restores DOM focus displaced by data refresh, exclusion mutation, or bulk collapse. The tree itself
 *  holds it while no row can. */
export function restoreTreePendingFocus(host: TreeSyncHost): void {
  if (host.pendingFocusId == null) return;
  const id = host.pendingFocusId;
  host.pendingFocusId = null;
  const active = activeFocusFromHost(host.element);
  if (!isFocusLost(active, host.element.ownerDocument) && !composedContains(host.element, active)) return;
  if (host.activeId == null) {
    holdFocus(host.element.shadowRoot!.querySelector<HTMLElement>('[role="tree"]')!).focus();
    return;
  }
  if (host.window) {
    const target = host.window.getNavigable(id) ?? host.window.getNavigable(host.activeId);
    if (target instanceof TreeWindowRow) void host.window.focus(target);
    return;
  }
  const visible = host.visibleNodes();
  const target = visible.find((n) => n.nodeId === id) ?? visible.find((n) => n.nodeId === host.activeId);
  if (target instanceof TreeWindowRow) void host.window!.focus(target);
  else target?.focus();
}
