import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  readOwnArrayLength,
  readOwnDataValue,
} from '../../../internal/data-descriptors.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';

/** Hierarchical option node supplied to `<lr-tree-select>`. */
export interface LyraTreeSelectNode {
  readonly id: string;
  readonly label: string;
  readonly value?: string;
  readonly disabled?: boolean;
  readonly selectable?: boolean;
  readonly hasChildren?: boolean;
  readonly children?: readonly LyraTreeSelectNode[];
  readonly description?: string;
}

/** How selection cascades across ancestor and descendant nodes in `multiple` mode. */
export type LyraTreeSelectCascade = 'none' | 'down' | 'both';

/** Runtime values accepted for `cascade`. */
export const LYRA_TREE_SELECT_CASCADE_VALUES: readonly LyraTreeSelectCascade[] = Object.freeze([
  'none',
  'down',
  'both',
]);

/** Async loader invoked when expanding a lazy branch node (`hasChildren: true`). */
export type LyraTreeSelectChildLoader = (
  node: LyraTreeSelectNode,
) => Promise<readonly LyraTreeSelectNode[]>;

/** Event detail emitted by `lr-input` and `lr-change`. */
export interface LyraTreeSelectValueDetail {
  /** The control's `value`: an array in `multiple` mode, a string otherwise. */
  readonly value: string | readonly string[];
  readonly values: readonly string[];
}

/** Event detail emitted by `lr-expand` and `lr-collapse`. */
export interface LyraTreeSelectBranchDetail {
  readonly id: string;
  readonly node: LyraTreeSelectNode;
}

/** Events dispatched by `<lr-tree-select>`. */
export interface LyraTreeSelectEventMap {
  'lr-input': CustomEvent<LyraTreeSelectValueDetail>;
  'lr-change': CustomEvent<LyraTreeSelectValueDetail>;
  'lr-clear': CustomEvent<null>;
  'lr-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
  'lr-expand': CustomEvent<LyraTreeSelectBranchDetail>;
  'lr-collapse': CustomEvent<LyraTreeSelectBranchDetail>;
  'lr-invalid': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
}

/** Maximum nodes retained from a single `nodes` assignment. */
const TREE_SELECT_MAX_NODES = 10_000;
/** Maximum tree depth traversed while normalizing nodes (0-based root = 0). */
const TREE_SELECT_MAX_DEPTH = 32;
/** Maximum source array positions inspected so sparse arrays like `Array(1e7)` stay bounded. */
const TREE_SELECT_MAX_INSPECTED = 20_000;
/** Maximum selected values admitted by a single `values` write. */
const TREE_SELECT_MAX_VALUES = 10_000;

const EMPTY_TREE_SELECT_NODES: readonly LyraTreeSelectNode[] = Object.freeze([]);
export const EMPTY_TREE_SELECT_VALUES: readonly string[] = Object.freeze([]);

/** Normalized internal tree node with precomputed ancestry and public frozen snapshot. */
export interface NormalizedTreeSelectNode {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly selectable: boolean;
  readonly hasChildren: boolean;
  readonly isBranch: boolean;
  readonly description: string;
  readonly parentId: string | null;
  readonly depth: number;
  readonly ancestorIds: readonly string[];
  readonly children: readonly NormalizedTreeSelectNode[];
  readonly snapshot: LyraTreeSelectNode;
}

/** Complete normalized index of a tree-select catalog. */
export interface TreeSelectIndex {
  readonly roots: readonly NormalizedTreeSelectNode[];
  readonly publicRoots: readonly LyraTreeSelectNode[];
  readonly byId: ReadonlyMap<string, NormalizedTreeSelectNode>;
  readonly byValue: ReadonlyMap<string, readonly NormalizedTreeSelectNode[]>;
  readonly primaryByValue: ReadonlyMap<string, NormalizedTreeSelectNode>;
  readonly truncated: boolean;
  /** Nodes were left out because of the input limits, not because they were invalid. */
  readonly limitReached: boolean;
}

/** One flattened visible tree row with computed ARIA position attributes. */
export interface VisibleTreeSelectRow {
  readonly node: NormalizedTreeSelectNode;
  readonly level: number;
  readonly setSize: number;
  readonly posInSet: number;
  readonly expanded: boolean;
  readonly loading: boolean;
  readonly loadError: boolean;
  readonly matched: boolean;
  readonly canExpand: boolean;
}

/** Tri-state check value rendered on `role="treeitem"` in `multiple` mode. */
export type TreeSelectCheckState = 'true' | 'false' | 'mixed';

interface MutableNormalizedNode {
  id: string;
  label: string;
  value: string;
  disabled: boolean;
  selectable: boolean;
  hasChildren: boolean;
  isBranch: boolean;
  description: string;
  parentId: string | null;
  depth: number;
  ancestorIds: readonly string[];
  children: MutableNormalizedNode[];
  snapshot: LyraTreeSelectNode;
}

export const EMPTY_TREE_SELECT_INDEX: TreeSelectIndex = Object.freeze({
  roots: Object.freeze([]),
  publicRoots: EMPTY_TREE_SELECT_NODES,
  byId: new Map<string, NormalizedTreeSelectNode>(),
  byValue: new Map<string, readonly NormalizedTreeSelectNode[]>(),
  primaryByValue: new Map<string, NormalizedTreeSelectNode>(),
  truncated: false,
  limitReached: false,
});

function safeArrayLength(value: unknown): number {
  return isRuntimeArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
}

function buildPublicSnapshot(node: MutableNormalizedNode): LyraTreeSelectNode {
  const publicChildren = node.children.map((child) => buildPublicSnapshot(child));
  const frozenChildren = publicChildren.length > 0 ? Object.freeze(publicChildren) : undefined;
  const snapshot: LyraTreeSelectNode = Object.freeze({
    id: node.id,
    label: node.label,
    ...(node.value !== node.id ? { value: node.value } : {}),
    ...(node.disabled ? { disabled: true } : {}),
    ...(!node.selectable ? { selectable: false } : {}),
    ...(node.hasChildren ? { hasChildren: true } : {}),
    ...(frozenChildren ? { children: frozenChildren } : {}),
    ...(node.description ? { description: node.description } : {}),
  });
  node.snapshot = snapshot;
  Object.freeze(node.children);
  Object.freeze(node);
  return snapshot;
}

/**
 * Safely copies and indexes caller-supplied tree nodes without invoking accessors or hanging on
 * cycles, deep nesting, sparse arrays (`Array(1e7)`), revoked Proxies, or `__proto__` payloads.
 */
export function normalizeTreeSelectNodes(
  input: unknown,
  loadedChildren?: ReadonlyMap<string, readonly LyraTreeSelectNode[]>,
  options: {
    readonly maxNodes?: number;
    readonly maxDepth?: number;
    readonly maxInspected?: number;
  } = {},
): TreeSelectIndex {
  if (!isRuntimeArray(input)) {
    return input == null
      ? EMPTY_TREE_SELECT_INDEX
      : Object.freeze({ ...EMPTY_TREE_SELECT_INDEX, truncated: true });
  }

  const maxNodes = options.maxNodes ?? TREE_SELECT_MAX_NODES;
  const maxDepth = options.maxDepth ?? TREE_SELECT_MAX_DEPTH;
  const maxInspected = options.maxInspected ?? TREE_SELECT_MAX_INSPECTED;

  const roots: MutableNormalizedNode[] = [];
  const byId = new Map<string, NormalizedTreeSelectNode>();
  const byValueMutable = new Map<string, NormalizedTreeSelectNode[]>();
  const primaryByValue = new Map<string, NormalizedTreeSelectNode>();
  const seenIds = new Set<string>();

  let accepted = 0;
  let inspected = 0;
  let truncated = false;
  let limitReached = false;

  interface NormalizationFrame {
    readonly source: object;
    index: number;
    readonly length: number;
    readonly target: MutableNormalizedNode[];
    readonly parentId: string | null;
    readonly depth: number;
    readonly ancestorIds: readonly string[];
    readonly ancestorObjects: ReadonlySet<object>;
    readonly inheritedDisabled: boolean;
  }

  const stack: NormalizationFrame[] = [
    {
      source: input,
      index: 0,
      length: safeArrayLength(input),
      target: roots,
      parentId: null,
      depth: 0,
      ancestorIds: Object.freeze([]),
      ancestorObjects: new Set([input]),
      inheritedDisabled: false,
    },
  ];

  while (stack.length > 0) {
    const frame = stack[stack.length - 1]!;
    if (frame.index >= frame.length) {
      stack.pop();
      continue;
    }
    if (accepted >= maxNodes || inspected >= maxInspected) {
      truncated = limitReached = true;
      break;
    }

    const pos = frame.index++;
    inspected += 1;
    const descriptor = getOwnDataDescriptor(frame.source, String(pos));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      truncated = true;
      continue;
    }

    const raw = descriptor.value;
    if (!isSafeNonArrayObject(raw)) {
      truncated = true;
      continue;
    }
    if (frame.ancestorObjects.has(raw)) {
      truncated = true;
      continue;
    }

    const rawId = readOwnDataValue(raw, 'id');
    const rawLabel = readOwnDataValue(raw, 'label');
    if (
      typeof rawId !== 'string' ||
      rawId.trim() === '' ||
      seenIds.has(rawId) ||
      typeof rawLabel !== 'string'
    ) {
      truncated = true;
      continue;
    }

    const rawValue = readOwnDataValue(raw, 'value');
    const rawDisabled = readOwnDataValue(raw, 'disabled');
    const rawSelectable = readOwnDataValue(raw, 'selectable');
    const rawHasChildren = readOwnDataValue(raw, 'hasChildren');
    const rawDescription = readOwnDataValue(raw, 'description');
    const rawChildren = readOwnDataValue(raw, 'children');

    const loaded = loadedChildren?.get(rawId);
    const childSource = loaded !== undefined ? loaded : isRuntimeArray(rawChildren) ? rawChildren : undefined;
    const childLength = childSource ? safeArrayLength(childSource) : 0;
    const hasChildren = loaded !== undefined
      ? childLength > 0
      : rawHasChildren === true || childLength > 0;
    const disabled = frame.inheritedDisabled || rawDisabled === true;
    const selectable = rawSelectable !== false;
    const value = typeof rawValue === 'string' && rawValue.length > 0 ? rawValue : rawId;
    const description = typeof rawDescription === 'string' ? rawDescription : '';

    seenIds.add(rawId);
    accepted += 1;

    const node: MutableNormalizedNode = {
      id: rawId,
      label: rawLabel,
      value,
      disabled,
      selectable,
      hasChildren,
      isBranch: hasChildren,
      description,
      parentId: frame.parentId,
      depth: frame.depth,
      ancestorIds: frame.ancestorIds,
      children: [],
      snapshot: undefined as unknown as LyraTreeSelectNode,
    };

    frame.target.push(node);
    byId.set(rawId, node);
    const bucket = byValueMutable.get(value);
    if (bucket) bucket.push(node);
    else {
      byValueMutable.set(value, [node]);
      primaryByValue.set(value, node);
    }

    if (childSource && childLength > 0) {
      if (frame.depth >= maxDepth) {
        truncated = limitReached = true;
      } else if (frame.ancestorObjects.has(childSource)) {
        truncated = true;
      } else {
        const nextAncestors = new Set(frame.ancestorObjects);
        nextAncestors.add(raw);
        nextAncestors.add(childSource);
        stack.push({
          source: childSource,
          index: 0,
          length: childLength,
          target: node.children,
          parentId: rawId,
          depth: frame.depth + 1,
          ancestorIds: Object.freeze([...frame.ancestorIds, rawId]),
          ancestorObjects: nextAncestors,
          inheritedDisabled: disabled,
        });
      }
    }
  }

  const publicRoots = Object.freeze(roots.map((root) => buildPublicSnapshot(root)));
  const byValue = new Map<string, readonly NormalizedTreeSelectNode[]>();
  for (const [value, list] of byValueMutable) {
    byValue.set(value, Object.freeze(list));
  }

  return Object.freeze({
    roots: Object.freeze(roots),
    publicRoots,
    byId,
    byValue,
    primaryByValue,
    truncated,
    limitReached,
  });
}

/**
 * Safely normalizes an array of selected string values (deduplicated, bounded, frozen).
 * Protects against sparse arrays (`Array(1e7)`), revoked Proxies, throwing getters, and non-strings.
 */
export function normalizeTreeSelectValues(
  input: unknown,
  maxValues = TREE_SELECT_MAX_VALUES,
): readonly string[] {
  if (!isRuntimeArray(input)) return EMPTY_TREE_SELECT_VALUES;
  const length = readOwnArrayLength(input);
  if (length === undefined || length === 0) return EMPTY_TREE_SELECT_VALUES;
  const limit = Math.min(length, maxValues);
  const out: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < limit; index += 1) {
    const descriptor = getOwnDataDescriptor(input, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
      continue;
    }
    const entry = descriptor.value;
    if (typeof entry !== 'string' || entry.length === 0 || seen.has(entry)) continue;
    seen.add(entry);
    out.push(entry);
  }
  return out.length === 0 ? EMPTY_TREE_SELECT_VALUES : Object.freeze(out);
}

/** Reads a `value` or `defaultValue` write of either shape as a normalized selection. */
export function readTreeSelectSelection(input: unknown): readonly string[] {
  return normalizeTreeSelectValues(typeof input === 'string' ? [input] : input);
}

/** Whether a node can be directly selected by the user. */
export function isNodeSelectable(node: NormalizedTreeSelectNode, leafOnly: boolean): boolean {
  if (node.disabled || !node.selectable) return false;
  if (leafOnly && node.isBranch) return false;
  return true;
}

/**
 * Projects visible rows in DFS order, computing accurate visible `aria-level`, `aria-setsize`,
 * and `aria-posinset`. When `query` is non-empty, preserves and auto-expands every ancestor path
 * of every matching node.
 */
export function projectVisibleRows(
  index: TreeSelectIndex,
  expandedIds: ReadonlySet<string>,
  query: string,
  locale: string,
  loadingIds: ReadonlySet<string>,
  errorIds: ReadonlySet<string>,
): {
  readonly rows: readonly VisibleTreeSelectRow[];
  readonly autoExpandedIds: ReadonlySet<string>;
} {
  const needle = prepareNeedle(query, locale);
  const directMatches = new Set<string>();
  const visibleIds = new Set<string>();
  const autoExpandedIds = new Set<string>();

  if (needle.length > 0) {
    for (const node of index.byId.values()) {
      const hayLabel = foldSearchText(node.label, locale);
      const hayDesc = node.description ? foldSearchText(node.description, locale) : '';
      if (hayLabel.includes(needle) || (hayDesc.length > 0 && hayDesc.includes(needle))) {
        directMatches.add(node.id);
        visibleIds.add(node.id);
        for (const ancestorId of node.ancestorIds) {
          visibleIds.add(ancestorId);
          autoExpandedIds.add(ancestorId);
        }
      }
    }
  }

  const rows: VisibleTreeSelectRow[] = [];

  const visitSiblings = (siblings: readonly NormalizedTreeSelectNode[]): void => {
    const kept = needle.length > 0 ? siblings.filter((item) => visibleIds.has(item.id)) : siblings;
    const setSize = kept.length;
    for (let i = 0; i < setSize; i += 1) {
      const node = kept[i]!;
      const canExpand = node.isBranch;
      const expanded = canExpand && (expandedIds.has(node.id) || autoExpandedIds.has(node.id));
      rows.push({
        node,
        level: node.depth + 1,
        setSize,
        posInSet: i + 1,
        expanded,
        loading: loadingIds.has(node.id),
        loadError: errorIds.has(node.id),
        matched: directMatches.has(node.id),
        canExpand,
      });
      if (expanded && node.children.length > 0) {
        visitSiblings(node.children);
      }
    }
  };

  visitSiblings(index.roots);

  return { rows, autoExpandedIds };
}

function evaluateNodeCheckState(
  node: NormalizedTreeSelectNode,
  selectedSet: ReadonlySet<string>,
  states: Map<string, TreeSelectCheckState>,
): TreeSelectCheckState {
  const cached = states.get(node.id);
  if (cached !== undefined) return cached;

  if (node.children.length === 0) {
    const state: TreeSelectCheckState = selectedSet.has(node.value) ? 'true' : 'false';
    states.set(node.id, state);
    return state;
  }

  let enabledChildCount = 0;
  let trueCount = 0;
  let mixedCount = 0;
  let anyChildTrueOrMixed = false;

  for (const child of node.children) {
    const childState = evaluateNodeCheckState(child, selectedSet, states);
    if (childState === 'true' || childState === 'mixed') anyChildTrueOrMixed = true;
    if (!child.disabled) {
      enabledChildCount += 1;
      if (childState === 'true') trueCount += 1;
      else if (childState === 'mixed') mixedCount += 1;
    }
  }

  let state: TreeSelectCheckState;
  if (enabledChildCount > 0) {
    if (trueCount === enabledChildCount) {
      state = 'true';
    } else if (trueCount > 0 || mixedCount > 0 || anyChildTrueOrMixed) {
      state = 'mixed';
    } else {
      state = selectedSet.has(node.value) ? 'true' : 'false';
    }
  } else {
    state = selectedSet.has(node.value) ? 'true' : anyChildTrueOrMixed ? 'mixed' : 'false';
  }

  states.set(node.id, state);
  return state;
}

/**
 * Computes the check state (`'true' | 'false' | 'mixed'`) of every node in `index`.
 * In `multiple` mode with `cascade === 'both'`, ancestor nodes compute tri-state status from
 * their children.
 */
export function computeTreeSelectCheckStates(
  index: TreeSelectIndex,
  selectedValues: readonly string[],
  cascade: LyraTreeSelectCascade,
  multiple: boolean,
): ReadonlyMap<string, TreeSelectCheckState> {
  const selectedSet = new Set(selectedValues);
  const states = new Map<string, TreeSelectCheckState>();

  if (!multiple || cascade !== 'both') {
    for (const node of index.byId.values()) {
      states.set(node.id, selectedSet.has(node.value) ? 'true' : 'false');
    }
    return states;
  }

  for (const root of index.roots) {
    evaluateNodeCheckState(root, selectedSet, states);
  }

  return states;
}

function collectEnabledSelectableSubtreeValues(
  node: NormalizedTreeSelectNode,
  leafOnly: boolean,
  out: string[],
): void {
  if (isNodeSelectable(node, leafOnly)) {
    out.push(node.value);
  }
  for (const child of node.children) {
    if (!child.disabled) {
      collectEnabledSelectableSubtreeValues(child, leafOnly, out);
    }
  }
}

/**
 * Computes the next selection after activating `nodeId`.
 * Respects `multiple`, `cascade` (`'none' | 'down' | 'both'`), `leafOnly`, `disabled`, and `selectable`.
 */
export function toggleTreeSelectNode(
  index: TreeSelectIndex,
  nodeId: string,
  currentValues: readonly string[],
  options: {
    readonly multiple: boolean;
    readonly cascade: LyraTreeSelectCascade;
    readonly leafOnly: boolean;
  },
): { readonly values: readonly string[]; readonly changed: boolean } {
  const node = index.byId.get(nodeId);
  if (!node || !isNodeSelectable(node, options.leafOnly)) {
    return { values: currentValues, changed: false };
  }

  if (!options.multiple) {
    if (currentValues.length === 1 && currentValues[0] === node.value) {
      return { values: currentValues, changed: false };
    }
    return { values: Object.freeze([node.value]), changed: true };
  }

  const nextSet = new Set(currentValues);
  const currentlyChecked =
    options.cascade === 'both'
      ? evaluateNodeCheckState(node, nextSet, new Map()) === 'true'
      : nextSet.has(node.value);

  if (options.cascade === 'none') {
    if (currentlyChecked) nextSet.delete(node.value);
    else nextSet.add(node.value);
  } else {
    const subtreeValues: string[] = [];
    collectEnabledSelectableSubtreeValues(node, options.leafOnly, subtreeValues);
    if (currentlyChecked) {
      for (const value of subtreeValues) nextSet.delete(value);
    } else {
      for (const value of subtreeValues) nextSet.add(value);
    }

    if (options.cascade === 'both') {
      // Bottom-up memoized evaluation: each ancestor checks only its direct children, and
      // any sibling subtree is evaluated at most once across the entire walk (never O(depth*N)).
      const stateCache = new Map<string, TreeSelectCheckState>();
      evaluateNodeCheckState(node, nextSet, stateCache);
      for (let i = node.ancestorIds.length - 1; i >= 0; i -= 1) {
        const ancestor = index.byId.get(node.ancestorIds[i]!);
        if (!ancestor || ancestor.disabled) continue;

        let enabledChildCount = 0;
        let trueCount = 0;
        let anyChildTrueOrMixed = false;
        for (const child of ancestor.children) {
          const childState = evaluateNodeCheckState(child, nextSet, stateCache);
          if (childState === 'true' || childState === 'mixed') anyChildTrueOrMixed = true;
          if (!child.disabled) {
            enabledChildCount += 1;
            if (childState === 'true') trueCount += 1;
          }
        }

        const allChecked = enabledChildCount > 0 && trueCount === enabledChildCount;
        const hadValue = nextSet.has(ancestor.value);
        if (allChecked && isNodeSelectable(ancestor, options.leafOnly)) {
          nextSet.add(ancestor.value);
        } else {
          nextSet.delete(ancestor.value);
        }
        const ancestorState: TreeSelectCheckState = allChecked
          ? 'true'
          : anyChildTrueOrMixed
            ? 'mixed'
            : 'false';
        stateCache.set(ancestor.id, ancestorState);

        if (hadValue !== nextSet.has(ancestor.value)) {
          const sharedPeers = index.byValue.get(ancestor.value);
          if (sharedPeers && sharedPeers.length > 1) {
            for (const peer of sharedPeers) {
              if (peer.id === ancestor.id) continue;
              stateCache.delete(peer.id);
              for (const peerAncestorId of peer.ancestorIds) stateCache.delete(peerAncestorId);
            }
          }
        }
      }
    }
  }

  const nextValues = nextSet.size === 0 ? EMPTY_TREE_SELECT_VALUES : Object.freeze([...nextSet]);
  const changed =
    nextValues.length !== currentValues.length ||
    nextValues.some((value, idx) => value !== currentValues[idx]);
  return { values: changed ? nextValues : currentValues, changed };
}

/** Finds the next visible non-disabled row index moving by `delta` (`+1` or `-1`). */
export function findNextRowIndex(
  rows: readonly VisibleTreeSelectRow[],
  currentIndex: number,
  delta: 1 | -1,
): number {
  if (rows.length === 0) return -1;
  if (currentIndex < 0) {
    return delta > 0 ? 0 : rows.length - 1;
  }
  const next = currentIndex + delta;
  if (next < 0) return 0;
  if (next >= rows.length) return rows.length - 1;
  return next;
}

/** Finds the visible index of `row.node.parentId`, or `-1` when at root. */
export function findParentRowIndex(
  rows: readonly VisibleTreeSelectRow[],
  currentIndex: number,
): number {
  const row = rows[currentIndex];
  if (!row || row.node.parentId === null) return -1;
  return rows.findIndex((candidate) => candidate.node.id === row.node.parentId);
}

/** Finds the index of `row`'s first visible child when expanded, or `-1`; a filter can hide earlier ones. */
export function findFirstChildRowIndex(
  rows: readonly VisibleTreeSelectRow[],
  currentIndex: number,
): number {
  const row = rows[currentIndex];
  if (!row || !row.expanded || row.node.children.length === 0) return -1;
  // Rows are in depth-first order, so a visible child directly follows its parent.
  return rows[currentIndex + 1]?.node.parentId === row.node.id ? currentIndex + 1 : -1;
}
