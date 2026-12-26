import { resolveListMove } from '../../../internal/list-navigation.js';
import { isHandledOrComposingKey, isRepeatedActivationKey } from '../../../internal/key-guards.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import type { LyraTreeItem } from './tree-item.class.js';
import {
  evaluateKeyboardTreeReorder,
  evaluatePointerTreeReorder,
  treeNodeDepth,
  type PendingPointerTreeReorder,
  type PendingTreeReorder,
  type TreeSiblings,
} from './tree-operations.js';
import { fromInteractiveDescendant } from './tree-owner-controller.js';
import type { TreeNode } from './tree-selection.js';
import type { TreeWindow } from './tree-window.js';

export interface TreeKeyboardReorderHost {
  readonly reorderable: boolean;
  readonly effectiveDirection: 'ltr' | 'rtl';
  readonly activeId: string | null;
  readonly window?: TreeWindow;
  readonly liveRegion?: LyraLiveRegion;
  pendingReorder?: PendingTreeReorder<TreeNode>;
  pendingPointerReorder?: PendingPointerTreeReorder;
  ownsEvent(event: Event): boolean;
  rootNodes(): readonly TreeNode[];
  visibleNodes(): readonly TreeNode[];
  siblingsOf(node: TreeNode): TreeSiblings<TreeNode> | undefined;
  attachedItem(node: TreeNode): LyraTreeItem;
  focusNode(node: TreeNode): boolean | Promise<boolean>;
  emitReorder(detail: { nodeId: string; parentNodeId: string | null; fromIndex: number; toIndex: number }): void;
  formatMovedMessage(label: string, index: number, total: number): string;
}

/**
 * Emits a sibling-scoped reorder request for `node`, `delta` slots later (`+1`) or earlier (`-1`)
 * among its own parent's children. Never crosses a subtree boundary.
 */
export function requestTreeReorder(host: TreeKeyboardReorderHost, node: TreeNode, delta: 1 | -1): void {
  const id = node.nodeId;
  const found = host.siblingsOf(node);
  if (!found) return;
  const { parent, siblings, index } = found;
  const total = siblings.length;
  const toIndex = index + delta;
  if (toIndex < 0 || toIndex >= total) return;
  host.pendingReorder = {
    node,
    parent,
    originalSiblings: [...siblings],
    targetSibling: siblings[toIndex]!,
    fromIndex: index,
    toIndex,
  };
  host.emitReorder({
    nodeId: id,
    parentNodeId: parent?.nodeId ?? null,
    fromIndex: index,
    toIndex,
  });
}

/** Announces a keyboard reorder only after the rendered sibling order proves acceptance. */
export function confirmKeyboardTreeReorder(host: TreeKeyboardReorderHost): void {
  const pending = host.pendingReorder;
  if (!pending) return;
  const verdict = evaluateKeyboardTreeReorder<TreeNode>(pending, (node) => host.siblingsOf(node));
  if (verdict === 'pending') return;
  host.pendingReorder = undefined;
  if (verdict === 'reject') return;
  host.liveRegion?.announce(host.formatMovedMessage(verdict.label, verdict.index, verdict.total), { force: true });
}

/** Sibling ID order for a parent row (or roots when `parentId === null`). */
export function pointerTreeSiblingIds(
  host: Pick<TreeKeyboardReorderHost, 'rootNodes' | 'window'>,
  parentId: string | null,
  nodes: readonly TreeNode[],
): string[] {
  if (parentId === null) return host.rootNodes().map((node) => node.nodeId);
  if (host.window) {
    const parent = host.window.get(parentId);
    return parent ? parent.childItems().map((node) => node.nodeId) : [];
  }
  return nodes.find((node) => node.nodeId === parentId)?.childItems().map((node) => node.nodeId) ?? [];
}

/** Announces a pointer reorder only after the rendered sibling order proves acceptance. */
export function confirmPointerTreeReorder(host: TreeKeyboardReorderHost): void {
  const request = host.pendingPointerReorder;
  if (!request) return;
  const verdict = evaluatePointerTreeReorder<TreeNode>(
    request,
    host.visibleNodes(),
    (node) => host.siblingsOf(node),
    (parentId, nodes) => pointerTreeSiblingIds(host, parentId, nodes),
  );
  if (verdict === 'pending') return;
  host.pendingPointerReorder = undefined;
  if (verdict === 'reject') return;
  host.liveRegion?.announce(host.formatMovedMessage(verdict.label, verdict.index, verdict.total), { force: true });
}

/** Handles WAI-ARIA tree keyboard navigation, disclosure, selection, and sibling reorder shortcuts. */
export function handleTreeKeyDown(host: TreeKeyboardReorderHost, e: KeyboardEvent): void {
  // The nearest tree owns even the keys it leaves unhandled.
  if (!host.ownsEvent(e)) return;
  // Controls inside labels handle their own keys.
  const itemTag = tag('tree-item');
  if (fromInteractiveDescendant(e, (target) => (target as Partial<Element>).localName === itemTag)) return;
  if (e.altKey || isHandledOrComposingKey(e)) return;
  const visible = host.visibleNodes();
  if (visible.length === 0) return;
  // All keys start from the first visible row if the active row disappeared.
  const foundIndex = host.window
    ? host.window.navigableIndexOf(host.activeId)
    : visible.findIndex((n) => n.nodeId === host.activeId);
  const currentIndex = foundIndex >= 0 ? foundIndex : 0;
  const current = visible[currentIndex]!;
  // Ctrl/Cmd+Up and Down reorder siblings. Down always moves later, even in RTL.
  if (host.reorderable && (e.ctrlKey || e.metaKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    requestTreeReorder(host, current, e.key === 'ArrowDown' ? 1 : -1);
    return;
  }
  // Horizontal disclosure keys follow the layout direction.
  const rtl = host.effectiveDirection === 'rtl';
  const expandKey = rtl ? 'ArrowLeft' : 'ArrowRight';
  const collapseKey = rtl ? 'ArrowRight' : 'ArrowLeft';

  // Modifier keys keep navigating (documented), so the bare key is resolved.
  const moved = resolveListMove(e.key, {
    count: visible.length,
    current: currentIndex,
    orientation: 'vertical',
    wrap: false,
    clamp: true,
  });
  if (moved !== null) {
    e.preventDefault();
    void host.focusNode(visible[moved]!);
    return;
  }

  switch (e.key) {
    case expandKey:
      e.preventDefault();
      if (!current.hasChildren) break;
      if (!current.expanded) {
        host.attachedItem(current).expand(); // focus stays put; a 2nd press steps into the first child
      } else {
        const child = visible[currentIndex + 1];
        if (child && treeNodeDepth(child) > treeNodeDepth(current)) {
          void host.focusNode(child);
        }
      }
      break;
    case collapseKey:
      e.preventDefault();
      if (current.hasChildren && current.expanded) {
        host.attachedItem(current).collapse();
      } else {
        for (let i = currentIndex - 1; i >= 0; i--) {
          const sibling = visible[i];
          if (sibling && treeNodeDepth(sibling) < treeNodeDepth(current)) {
            void host.focusNode(sibling);
            break;
          }
        }
      }
      break;
    case 'Enter':
    case ' ':
      e.preventDefault();
      if (!isRepeatedActivationKey(e)) host.attachedItem(current).select();
      break;
    default:
      return;
  }
}
