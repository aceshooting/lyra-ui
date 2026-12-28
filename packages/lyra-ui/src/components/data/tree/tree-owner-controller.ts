import { nothing } from 'lit';
import { Directive, directive, type ElementPart } from 'lit/directive.js';
import { parseCssTimeToken } from '../../../internal/css-motion-time.js';
import { nestedInteractiveTarget } from '../../../internal/nested-interactive.js';
import { tag } from '../../../internal/prefix.js';
import type { TreeDataExpansion } from './tree-data-expansion.js';
import { finiteDuration, finiteInteger } from '../../../internal/numbers.js';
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
  /** Whether the owning tree exceeds the large-tree row threshold and defers off-screen icons. */
  readonly largeTree?: boolean;
  /** Shared mutable eager-icon counter for large trees so initial viewport rows render icons
   *  synchronously while thousands of off-screen rows wait for content-visibility reveal. */
  readonly eagerIconBudget?: { remaining: number };
  /** Present on a row of a windowed tree: its child rows are siblings of it, not rendered inside. */
  readonly childRows?: (item: HTMLElement) => HTMLElement[];
  /** Present with `childRows`: acts for a row of the data that is not in the document. */
  readonly rowHost?: TreeRowHost;
  /** Asks the owning tree to push context to child rows this item just rendered or revealed. */
  readonly syncOwner?: (closedBy?: HTMLElement) => void;
  /** Reports local item focus when shadow retargeting prevents the tree from receiving focusin. */
  readonly focusOwner?: (item: HTMLElement) => void;
}

/** The windowed tree as the stand-in for its unmounted rows. @internal */
export interface TreeRowHost {
  readonly element: HTMLElement;
  /** Whether `item` still represents a row of the data, mounted or not. */
  current(item: HTMLElement): boolean;
  /** Dispatches a row event from the tree and applies what the tree does on hearing it. */
  emit(item: HTMLElement, name: string, detail: unknown): CustomEvent | undefined;
  /** `emit()` for a row that may have no item. Without a `detail`, the event carries `{ item }`, and
   *  the item is created when a listener reads it. */
  emitRow(nodeId: string, name: string, detail?: unknown): CustomEvent | undefined;
  /** The lazy `{ item }` detail for a row of the current window. */
  rowDetail(nodeId: string): unknown;
  /** Emits a deferred after-event on the tree while it is still connected in data mode. */
  emitAfter(name: 'lr-after-expand' | 'lr-after-collapse', detail: unknown): void;
  /** Scrolls the row into the window and focuses it. */
  focus(item: HTMLElement): void;
}

/** An expand or collapse whose after-event is still to come. @internal */
export interface TreeItemMotion {
  readonly expanded: boolean;
  readonly pending: () => boolean;
  /** Ends the motion without its after-event. */
  readonly end: () => void;
  readonly report: () => void;
}

/** The latest motion of each item, for a tree that takes the item out of its place. @internal */
export const treeItemMotions = new WeakMap<HTMLElement, TreeItemMotion>();

interface TreeItemOwner extends HTMLElement {
  selected: boolean;
  readonly item?: LyraTreeNodeData;
  readonly expanded?: boolean;
  readonly lazy?: boolean;
  requestUpdate?(): unknown;
}

/** The context of an item no tree has configured, which is also all a server knows. @internal */
export const DEFAULT_CONTEXT: TreeItemOwnerContext = Object.freeze({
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
 * and the item is only invalidated when a value it consumes actually changes. A row does not draw its
 * own exposure: only a lazy row acts on it, and an open data row hands it to the rows it renders.
 * @internal
 */
export function configureTreeItemOwner(
  owner: TreeItemOwner,
  next: TreeItemOwnerContextInput,
): void {
  const previous = treeItemOwnerContext(owner);
  const depth = finiteInteger(next.depth, 0, 0);
  const setSize = next.setSize === -1 ? -1 : finiteInteger(next.setSize, 1, 1);
  const posInSet = finiteInteger(next.posInSet, 1, 1);
  const indeterminate = next.indeterminate ?? previous.indeterminate;
  const drawsTheSame =
    previous.pointerReorderable === next.pointerReorderable &&
    previous.activeId === next.activeId &&
    previous.activeNodeId === next.activeNodeId &&
    previous.depth === depth &&
    previous.setSize === setSize &&
    previous.posInSet === posInSet &&
    previous.selection === next.selection &&
    previous.ownsSelection === next.ownsSelection &&
    previous.dataExpansion === next.dataExpansion &&
    previous.dataPath === next.dataPath &&
    previous.declaredChildCount === next.declaredChildCount &&
    previous.expandIcon === next.expandIcon &&
    previous.collapseIcon === next.collapseIcon &&
    previous.indeterminate === indeterminate &&
    previous.largeTree === next.largeTree &&
    previous.eagerIconBudget === next.eagerIconBudget &&
    previous.childRows === next.childRows &&
    previous.rowHost === next.rowHost &&
    previous.syncOwner === next.syncOwner &&
    previous.focusOwner === next.focusOwner &&
    sameAncestry(previous.ancestry, next.ancestry);
  if (drawsTheSame && previous.expansionVisible === next.expansionVisible) return;
  const normalized: TreeItemOwnerContext = Object.freeze({
    ...next,
    ancestry: Object.freeze([...next.ancestry]),
    depth,
    setSize,
    posInSet,
    indeterminate,
  });
  contexts.set(owner, normalized);
  // An icon of the tree can have changed in place, so rows that may show a copy render again.
  const mayCopyIcon = next.expandIcon !== null || next.collapseIcon !== null;
  if (drawsTheSame && !mayCopyIcon && !owner.lazy && !(owner.item && owner.expanded)) return;
  // A scoped registry can lack the item's class; the item then reads the context once it is added.
  owner.requestUpdate?.();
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
    largeTree: parentContext.largeTree,
    eagerIconBudget: parentContext.eagerIconBudget,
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
  else if (contextChanged) owner.requestUpdate!();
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

/** Renders the item now if it has to, so that a bulk call finds the state of the latest data. @internal */
export const TREE_ITEM_FLUSH = Symbol('lr-tree-item-flush');

/** Drops the rendered content of a row the window left; its next connection renders it again. @internal */
export const TREE_ITEM_RELEASE = Symbol('lr-tree-item-release');

/** Ends the pending request of a row that left the data or whose tree left the document, without an event. @internal */
export const TREE_ITEM_CANCEL_REQUEST = Symbol('lr-tree-item-cancel-request');

/** Synchronizes a windowed row's internal expanded state without emitting or calling `syncOwner`. @internal */
export const TREE_ITEM_SYNC_EXPANDED = Symbol('lr-tree-item-sync-expanded');

/** Reports how often a row's item was toggled or written so far. @internal */
export const TREE_ITEM_HISTORY = Symbol('lr-tree-item-history');

/** `toggles` counts committed toggles, `changes` also direct writes. @internal */
export interface TreeItemHistory {
  readonly toggles: number;
  readonly changes: number;
}

/** Computed animation properties sampled during a batched bulk motion read phase. @internal */
export interface TreeBulkMotionStyle {
  readonly duration: number;
  readonly animationName: string;
}

/** Branch count above which bulk motion settles immediately for unstyled rows instead of scheduling
 *  hundreds of concurrent timers and post-mutation computed style flushes. */
export const TREE_BULK_INSTANT_BRANCH_THRESHOLD = 32;

/** Deferred motion completion task queued during a bulk tree expand/collapse. @internal */
interface TreeBulkMotionEntry {
  readonly usePrecomputed?: boolean;
  readonly bulkInstantEligible?: boolean;
  readonly read: () => TreeBulkMotionStyle | null;
  readonly apply: (style: TreeBulkMotionStyle | null) => void;
}

/** Coordinates non-interleaved style reads and writes across one bulk expandAll/collapseAll pass. @internal */
export interface TreeBulkMotionBatch {
  readonly tree: HTMLElement;
  readonly systemReduced: boolean;
  readonly bulkInstant: boolean;
  readonly inheritedMotion: string;
  readonly reduced: boolean;
  readonly precomputedStyle?: TreeBulkMotionStyle;
  readonly pending: TreeBulkMotionEntry[];
}

/** Per-item motion state active synchronously during a bulk toggle. @internal */
export interface TreeItemBulkMotion {
  readonly reduced: boolean;
  readonly batch?: TreeBulkMotionBatch;
}

const bulkMotionState = new WeakMap<HTMLElement, TreeItemBulkMotion>();

function readTreeInheritedMotionStyle(tree: HTMLElement, expanding: boolean): TreeBulkMotionStyle | undefined {
  const view = tree.ownerDocument?.defaultView;
  if (!view) return undefined;
  const computed = view.getComputedStyle(tree);
  const motionAnim = computed.getPropertyValue('--_lr-motion-animation').trim();
  const animationName = motionAnim === 'none' ? 'none' : expanding ? 'lr-tree-show' : 'lr-tree-hide';
  const motionDuration = computed.getPropertyValue('--_lr-motion-duration').trim();
  const durationVar = expanding ? ('--show-duration') : ('--hide-duration');
  const raw =
    motionDuration ||
    computed.getPropertyValue(durationVar).trim() ||
    computed.getPropertyValue('--lr-duration-base').trim();
  return {
    duration: finiteDuration(parseCssTimeToken(raw)?.ms ?? 0, 0),
    animationName,
  };
}

/** Creates a bulk motion batch with the tree's inherited motion preference and motion tokens hoisted
 *  once BEFORE any children mutate, so bulk expand/collapse never forces a post-mutation style recalc
 *  across thousands of newly rendered shadow roots. @internal */
export function createTreeBulkMotionBatch(
  tree: HTMLElement,
  systemReduced: boolean,
  inheritedMotion: string,
  expanding: boolean,
  bulkInstant = false,
): TreeBulkMotionBatch {
  const reduced = bulkInstant || systemReduced || inheritedMotion === 'reduce';
  return {
    tree,
    systemReduced,
    bulkInstant,
    inheritedMotion,
    reduced,
    precomputedStyle: reduced ? undefined : readTreeInheritedMotionStyle(tree, expanding),
    pending: [],
  };
}

/** Runs all queued bulk motion style reads before any write/callback so the browser performs at most
 *  one style recalculation across the entire batch. Large batches settle unstyled rows immediately
 *  using the hoisted preference/tokens without post-mutation computed-style flushes. @internal */
export function flushTreeBulkMotionBatch(batch: TreeBulkMotionBatch): void {
  const entries = batch.pending.splice(0);
  if (entries.length === 0) return;
  const largeBulk = entries.length > TREE_BULK_INSTANT_BRANCH_THRESHOLD;
  const styles = new Array<TreeBulkMotionStyle | null>(entries.length);
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index]!;
    if (largeBulk && entry.bulkInstantEligible) {
      styles[index] = null;
      continue;
    }
    if (entry.usePrecomputed && batch.precomputedStyle) {
      styles[index] = batch.precomputedStyle;
      continue;
    }
    styles[index] = entry.read();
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

/** Consumes the active bulk-motion entry once so listener-initiated re-entrant toggles keep their own lifecycle. @internal */
export function treeItemBulkMotion(owner: HTMLElement): TreeItemBulkMotion | undefined {
  const motion = bulkMotionState.get(owner);
  if (motion) bulkMotionState.delete(owner);
  return motion;
}
