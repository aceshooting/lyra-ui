import type { LyraTreeItem } from './tree-item.class.js';
import {
  deriveMultipleTreeSelection,
  normalizeSingleTreeSelection,
  selectableInSingleTreeMode,
  setTreeBranchSelection,
} from './tree-operations.js';
import { setTreeItemSelection } from './tree-owner-controller.js';
import type { LyraTreeNodeData, TreeSelection } from './tree-types.js';
import { TreeWindowRow, type TreeWindow } from './tree-window.js';

/** A row of either form: a rendered item, or the record of a windowed data row. */
export type TreeNode = LyraTreeItem | TreeWindowRow;

export interface TreeSelectionHost {
  readonly selection: TreeSelection;
  readonly nodeWalkLimit: number;
  readonly window?: TreeWindow;
  readonly isUpdatePending: boolean;
  carriedSelection?: ReadonlyMap<string, { item: LyraTreeNodeData; selected: boolean }>;
  selectionBeforeRefresh?: readonly string[];
  rootNodes(): readonly TreeNode[];
  /** Every disclosed row. A caller that already has the top-level rows hands them in. */
  allNodes(roots?: readonly TreeNode[]): readonly TreeNode[];
  allNodeElements(): LyraTreeItem[];
  selectedNodes(): TreeNode[];
  readonly selectedItems: readonly LyraTreeItem[];
  emitSelectionChange(selection: readonly LyraTreeItem[]): void;
}

function applyNodeSelection(
  node: TreeNode,
  selected: boolean,
  indeterminate: boolean,
  before?: Map<TreeNode, readonly [boolean, boolean]>,
): void {
  if (before && !before.has(node)) {
    before.set(node, [node.selected, node.indeterminate]);
  }
  if (node instanceof TreeWindowRow) node.setSelection(selected, indeterminate);
  else setTreeItemSelection(node, selected, indeterminate);
}

/** Cascades and derives multiple-selection state across all disclosed rows. */
function normalizeMultipleTreeSelection(host: TreeSelectionHost): void {
  const leavesOnly = host.selection === 'leaf-multiple';
  const apply = (node: TreeNode, selected: boolean, indeterminate: boolean) =>
    applyNodeSelection(node, selected, indeterminate);
  const walked = new Set<TreeNode>();
  const roots = host.rootNodes();
  for (const node of host.allNodes(roots)) {
    if (!walked.has(node) && node.selected && node.childItems().length > 0) {
      setTreeBranchSelection<TreeNode>(node, true, leavesOnly, host.nodeWalkLimit, apply, walked);
    }
  }
  for (const root of roots) {
    deriveMultipleTreeSelection<TreeNode>(root, leavesOnly, host.nodeWalkLimit, apply);
  }
}

/** Normalizes selection after a data refresh, mode switch, or disclosure change. */
export function normalizeTreeSelection(host: TreeSelectionHost): void {
  const carried = host.carriedSelection;
  host.carriedSelection = undefined;
  if (carried) {
    for (const node of host.allNodeElements()) {
      const old = carried.get(node.nodeId);
      if (old && (old.item === node.item || node.item?.selected === undefined)) {
        applyNodeSelection(node, old.selected, false);
      }
    }
  }
  if (host.selection === 'single' || host.selection === 'leaf') {
    const ordered: Iterable<TreeNode> = host.window ? host.window.selectionOrderRows() : host.allNodes();
    normalizeSingleTreeSelection<TreeNode>(host.selection, ordered, (node, selected, indeterminate) =>
      applyNodeSelection(node, selected, indeterminate));
  } else {
    normalizeMultipleTreeSelection(host);
  }
}

/** Applies a user selection on `node` and reports whether any node's final state differs from before. */
export function applyUserTreeSelection(host: TreeSelectionHost, node: TreeNode): boolean {
  if (node.isDisabled) return false;
  if ((host.selection === 'single' || host.selection === 'leaf') && !selectableInSingleTreeMode(node, host.selection)) {
    return false;
  }
  const before = new Map<TreeNode, readonly [boolean, boolean]>();
  const apply = (target: TreeNode, nextSelected: boolean, indeterminate: boolean) =>
    applyNodeSelection(target, nextSelected, indeterminate, before);
  if (host.selection === 'single' || host.selection === 'leaf') {
    // A windowed tree also remembers rows below closed branches, which must not stay selected.
    for (const candidate of host.window?.allRows ?? host.allNodeElements()) {
      apply(candidate, candidate === node, false);
    }
  } else {
    const select = node.indeterminate || !node.selected;
    const leavesOnly = host.selection === 'leaf-multiple';
    setTreeBranchSelection<TreeNode>(node, select, leavesOnly, host.nodeWalkLimit, apply);
    if (!leavesOnly) {
      for (const touched of [...before.keys()]) {
        if (touched instanceof TreeWindowRow && !touched.expanded) touched.selectHiddenDescendants(select);
      }
    }
    for (const root of host.rootNodes()) {
      deriveMultipleTreeSelection<TreeNode>(root, leavesOnly, host.nodeWalkLimit, apply);
    }
  }
  for (const [candidate, [selected, indeterminate]] of before) {
    if (candidate.selected !== selected || candidate.indeterminate !== indeterminate) return true;
  }
  return false;
}

/** Emits `lr-selection-change` when a `data` refresh changed the self-managed selection. */
export function reportTreeRefreshSelectionChange(host: TreeSelectionHost): void {
  const before = host.selectionBeforeRefresh;
  if (before === undefined || host.isUpdatePending) return;
  host.selectionBeforeRefresh = undefined;
  const selected = host.selectedNodes();
  if (selected.length === before.length && selected.every((node, index) => node.nodeId === before[index])) {
    return;
  }
  host.emitSelectionChange(host.selectedItems);
}
