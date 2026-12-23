import { nothing } from 'lit';
import { Directive, directive, type ElementPart } from 'lit/directive.js';
import { nestedInteractiveTarget } from '../../../internal/nested-interactive.js';
import { tag } from '../../../internal/prefix.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import { finiteInteger } from '../../../internal/numbers.js';
import type { LyraTreeNodeData, TreeSelection } from './tree-types.js';

/**
 * Owner-only state pushed from `<lr-tree>` through its item hierarchy. Keeping it in a WeakMap
 * prevents consumers from manufacturing a partly-owned tree item through public element fields.
 * @internal
 */
export interface TreeItemOwnerContext {
  readonly pointerReorderable?: boolean;
  readonly activeId: string | null;
  /** Stable owner lookup keeps roving state outside per-item snapshots. */
  readonly activeNodeId?: () => string | null;
  readonly ancestry: readonly LyraTreeNodeData[];
  readonly depth: number;
  readonly setSize: number;
  readonly posInSet: number;
  readonly selection: TreeSelection;
  readonly ownsSelection: boolean;
  readonly dataExpansion?: TreeDataExpansion;
  /** Data-model position path keying declared child counts; absent for declarative rows. */
  readonly dataPath?: string;
  /** Stable owner lookup for declared child counts by data-model path; avoids invalidating unchanged subtrees on refresh. */
  readonly declaredChildCount?: (path: string) => number | undefined;
  /** Whether the row is exposed by its ancestors. Lazy seeds wait for the real owner context. */
  readonly expansionVisible?: boolean;
  readonly expandIcon: Element | null;
  readonly collapseIcon: Element | null;
  readonly indeterminate: boolean;
  /** Asks the owning tree to push context to child rows this item just rendered or revealed. */
  readonly syncOwner?: (closedBy?: HTMLElement) => void;
  /** Reports local item focus when shadow retargeting prevents the tree from receiving focusin. */
  readonly focusOwner?: (item: HTMLElement) => void;
}

interface TreeItemOwner extends HTMLElement {
  selected: boolean;
  requestUpdate(): unknown;
}

const DEFAULT_CONTEXT: TreeItemOwnerContext = Object.freeze({
  activeId: null,
  ancestry: Object.freeze([]),
  depth: 0,
  setSize: 1,
  posInSet: 1,
  selection: 'single',
  ownsSelection: false,
  expandIcon: null,
  collapseIcon: null,
  indeterminate: false,
});

const contexts = new WeakMap<TreeItemOwner, TreeItemOwnerContext>();

/** @internal */
export function treeItemOwnerContext(owner: TreeItemOwner): TreeItemOwnerContext {
  return contexts.get(owner) ?? DEFAULT_CONTEXT;
}

/** A projected child can render once before the tree installs its full hierarchy context. @internal */
export function treeItemDataExpansion(owner: TreeItemOwner): TreeDataExpansion | undefined {
  let item = owner;
  while (true) {
    const context = contexts.get(item);
    if (context) return context.dataExpansion;
    const root = item.getRootNode?.() as Partial<ShadowRoot> | undefined;
    if (root?.host?.localName !== tag('tree-item')) return undefined;
    item = root.host as TreeItemOwner;
  }
}

function sameAncestry(
  left: readonly LyraTreeNodeData[],
  right: readonly LyraTreeNodeData[],
): boolean {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

export type TreeItemOwnerContextInput = Omit<
  TreeItemOwnerContext,
  'depth' | 'setSize' | 'posInSet' | 'indeterminate'
> & {
  readonly depth: number;
  readonly setSize: number;
  readonly posInSet: number;
  readonly indeterminate?: boolean;
};

/**
 * Installs a complete owner snapshot. Numeric ARIA inputs are normalized at this private boundary,
 * and the item is only invalidated when a value it consumes actually changes.
 * @internal
 */
export function configureTreeItemOwner(
  owner: TreeItemOwner,
  next: TreeItemOwnerContextInput,
): void {
  const previous = treeItemOwnerContext(owner);
  const normalized: TreeItemOwnerContext = Object.freeze({
    ...next,
    ancestry: Object.freeze([...next.ancestry]),
    depth: finiteInteger(next.depth, 0, 0),
    setSize: next.setSize === -1 ? -1 : finiteInteger(next.setSize, 1, 1),
    posInSet: finiteInteger(next.posInSet, 1, 1),
    indeterminate: next.indeterminate ?? previous.indeterminate,
  });
  if (
    previous.pointerReorderable === normalized.pointerReorderable &&
    previous.activeId === normalized.activeId &&
    previous.activeNodeId === normalized.activeNodeId &&
    sameAncestry(previous.ancestry, normalized.ancestry) &&
    previous.depth === normalized.depth &&
    previous.setSize === normalized.setSize &&
    previous.posInSet === normalized.posInSet &&
    previous.selection === normalized.selection &&
    previous.ownsSelection === normalized.ownsSelection &&
    previous.dataExpansion === normalized.dataExpansion &&
    previous.dataPath === normalized.dataPath &&
    previous.declaredChildCount === normalized.declaredChildCount &&
    previous.expansionVisible === normalized.expansionVisible &&
    previous.expandIcon === normalized.expandIcon &&
    previous.collapseIcon === normalized.collapseIcon &&
    previous.indeterminate === normalized.indeterminate &&
    previous.syncOwner === normalized.syncOwner &&
    previous.focusOwner === normalized.focusOwner
  ) {
    return;
  }
  contexts.set(owner, normalized);
  owner.requestUpdate();
}

/** Derives the child owner context for a data-driven `<lr-tree-item>` synchronously during its
 *  parent's render so the child commits with exact depth, set size, and tree hooks on pass 1.
 *  @internal */
export function childTreeItemOwnerContext(
  parentContext: TreeItemOwnerContext,
  childAncestry: readonly LyraTreeNodeData[],
  declaredCount: number,
  index: number,
  childExpansionVisible: boolean,
): TreeItemOwnerContextInput {
  return {
    activeId: parentContext.activeId,
    activeNodeId: parentContext.activeNodeId,
    ancestry: childAncestry,
    depth: parentContext.depth + 1,
    setSize: declaredCount,
    posInSet: index + 1,
    selection: parentContext.selection,
    ownsSelection: true,
    dataExpansion: parentContext.dataExpansion,
    dataPath: parentContext.dataPath !== undefined ? `${parentContext.dataPath}/${index}` : undefined,
    declaredChildCount: parentContext.declaredChildCount,
    expansionVisible: childExpansionVisible,
    expandIcon: parentContext.expandIcon,
    collapseIcon: parentContext.collapseIcon,
    pointerReorderable: parentContext.pointerReorderable,
    syncOwner: parentContext.syncOwner,
    focusOwner: parentContext.focusOwner,
  };
}

class TreeItemOwnerContextDirective extends Directive {
  override render(_context: TreeItemOwnerContextInput | null): typeof nothing {
    return nothing;
  }

  override update(part: ElementPart, [context]: [TreeItemOwnerContextInput | null]): typeof nothing {
    if (context) {
      const element = part.element as TreeItemOwner;
      if (element && typeof element.requestUpdate === 'function') {
        configureTreeItemOwner(element, context);
      }
    }
    return nothing;
  }
}

/** Stamps an owner context into the private WeakMap synchronously on element commit. @internal */
export const applyTreeItemOwnerContext = directive(TreeItemOwnerContextDirective);

/** Sets tree-owned selected/mixed state without exposing a public controller method. @internal */
export function setTreeItemSelection(
  owner: TreeItemOwner,
  selected: boolean,
  indeterminate: boolean,
): void {
  const previous = treeItemOwnerContext(owner);
  const nextIndeterminate = Boolean(indeterminate);
  const contextChanged = !previous.ownsSelection || previous.indeterminate !== nextIndeterminate;
  if (contextChanged) {
    contexts.set(
      owner,
      Object.freeze({
        ...previous,
        ownsSelection: true,
        indeterminate: nextIndeterminate,
      }),
    );
  }
  const selectedChanged = owner.selected !== Boolean(selected);
  if (selectedChanged) owner.selected = Boolean(selected);
  else if (contextChanged) owner.requestUpdate();
}

/** Whether `event` came from an interactive element nested inside `boundary` (exclusive), walking
 *  the composed path so controls inside open shadow roots count too. @internal */
export function fromInteractiveDescendant(
  event: Event,
  isBoundary: (target: EventTarget) => boolean,
): boolean {
  return nestedInteractiveTarget(event, isBoundary) !== null;
}

/** Awaits only this item's own Lit render without cascading through newly mounted children. @internal */
export const TREE_ITEM_OWN_UPDATE_COMPLETE = Symbol('lr-tree-item-own-update-complete');

/** Computed animation properties sampled during a batched bulk motion read phase. @internal */
export interface TreeBulkMotionStyle {
  readonly duration: number;
  readonly animationName: string;
}

/** Deferred motion completion task queued during a bulk tree expand/collapse. @internal */
interface TreeBulkMotionEntry {
  readonly cacheKey?: string;
  readonly read: () => TreeBulkMotionStyle | null;
  readonly apply: (style: TreeBulkMotionStyle | null) => void;
}

/** Coordinates non-interleaved style reads and writes across one bulk expandAll/collapseAll pass. @internal */
export interface TreeBulkMotionBatch {
  readonly tree: HTMLElement;
  readonly systemReduced: boolean;
  readonly inheritedMotion: string;
  readonly reduced: boolean;
  readonly pending: TreeBulkMotionEntry[];
}

/** Per-item motion state active synchronously during a bulk toggle. @internal */
export interface TreeItemBulkMotion {
  readonly reduced: boolean;
  readonly batch?: TreeBulkMotionBatch;
}

const bulkMotionState = new WeakMap<HTMLElement, TreeItemBulkMotion>();

/** Creates a bulk motion batch with the tree's inherited motion preference hoisted once. @internal */
export function createTreeBulkMotionBatch(
  tree: HTMLElement,
  systemReduced: boolean,
  inheritedMotion: string,
): TreeBulkMotionBatch {
  return {
    tree,
    systemReduced,
    inheritedMotion,
    reduced: systemReduced || inheritedMotion === 'reduce',
    pending: [],
  };
}

/** Runs all queued bulk motion style reads before any write/callback so the browser performs at most
 *  one style recalculation across the entire batch. @internal */
export function flushTreeBulkMotionBatch(batch: TreeBulkMotionBatch): void {
  const entries = batch.pending.splice(0);
  if (entries.length === 0) return;
  const styles = new Array<TreeBulkMotionStyle | null>(entries.length);
  const cache = new Map<string, TreeBulkMotionStyle>();
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index]!;
    const key = entry.cacheKey;
    if (key !== undefined && cache.has(key)) {
      styles[index] = cache.get(key)!;
      continue;
    }
    const result = entry.read();
    styles[index] = result;
    if (key !== undefined && result !== null) cache.set(key, result);
  }
  for (let index = 0; index < entries.length; index++) {
    entries[index]!.apply(styles[index] ?? null);
  }
}

/** Supplies the batch's realm preference while retaining each item's local override. @internal */
export function withTreeItemMotionPreference(
  owner: HTMLElement,
  reduced: boolean,
  expand: () => void,
  batch?: TreeBulkMotionBatch,
): void {
  bulkMotionState.set(owner, { reduced, batch });
  try { expand(); } finally { bulkMotionState.delete(owner); }
}

/** @internal */
export function treeItemBulkMotion(owner: HTMLElement): TreeItemBulkMotion | undefined {
  return bulkMotionState.get(owner);
}
