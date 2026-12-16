export type {} from './tree-item.class.js';
import { isObjectLike, isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { OwnedMutationObserver } from '../../../internal/owned-observer.js';
import {
  getOwnDataDescriptor,
  ownDataDescriptorValue,
  readOwnArrayLength,
  readOwnDataValue,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import type { LyraHierarchySource, LyraHierarchyQuery, LyraHierarchyRow } from '../../../data-sources.js';
import type { HierarchySourceController } from '../../../internal/hierarchy-source-controller.js';
import { HierarchySourceRuntimeGate } from '../../../internal/lazy-hierarchy-source.js';
import { hierarchySourceStyles } from '../../../internal/hierarchy-source-view.styles.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { inheritedPreference, preferenceMediaMatches } from '../../../internal/preferences.js';
import { finiteCount } from '../../../internal/numbers.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import {
  LyraElement,
  type LyraEventDetailSnapshot,
} from '../../../internal/lyra-element.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { isAriaTrue } from '../../../internal/aria-values.js';
import { normalizeLabel, resolveAccessibleName } from '../../../internal/accessible-name.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import {
  writeOptionalSize,
  optionalSizeConverter,
  type LyraSize,
} from '../../../internal/variants.js';
import { tag } from '../../../internal/prefix.js';
import { isHandledOrComposingKey, isRepeatedActivationKey, resolveListMove } from '../../../internal/list-navigation.js';
import { TreePointerReorder } from './tree-pointer-reorder.js';
import { styles } from './tree.styles.js';
import { TreeDataExpansion } from './tree-data-expansion.js';
import { cascadeUpdateComplete } from './update-cascade.js';
import {
  configureTreeItemOwner,
  withTreeItemMotionPreference,
  fromInteractiveDescendant,
  setTreeItemSelection,
  treeItemOwnerContext,
} from './tree-owner-controller.js';
import type { LyraLiveRegion } from '../../utility/live-region/live-region.class.js';
import type { LyraTreeItem } from './tree-item.class.js';

// Data types live in ./tree-types.js (extracted to break a type-only import cycle with
// tree-item.class.ts); re-exported here so `export *` from lr-tree.js keeps the public paths.
import type { TreeBadge, LyraTreeNodeData, LyraTreePointerReorderDetail, TreeSelection } from './tree-types.js';
import { TREE_MAX_RENDER_DEPTH, TREE_MAX_RENDER_NODES } from './tree-types.js';
import { composedParentElement, deepActiveElementIn } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_treeDefaultLabel } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_collapse, LYRA_DEFAULT_expand, LYRA_DEFAULT_loading, LYRA_DEFAULT_noData, LYRA_DEFAULT_retry, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_treeNodeMoved, LYRA_DEFAULT_treeSourceError, LYRA_DEFAULT_treeSourceSummary } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { TreeBadge, LyraTreeNodeData, LyraTreePointerReorderDetail, TreeSelection };

/** Provider-owned immutable preorder used when treeSource is defined. */
export type TreeSource = LyraHierarchySource<LyraTreeNodeData, LyraHierarchyQuery>;

export interface LyraTreeEventMap {
  'lr-pointer-reorder': CustomEvent<LyraTreePointerReorderDetail>;
  'lr-source-selection-change': CustomEvent<Readonly<{ key: string; selected: boolean; scope: 'item' | 'subtree'; state: string }>>;
  'lr-node-toggle': CustomEvent<{ nodeId: string; expanded: boolean }>;
  'lr-bulk-toggle': CustomEvent<Readonly<{ expanded: boolean; nodeIds: readonly string[] }>>;
  'lr-node-select': CustomEvent<{ nodeId: string }>;
  'lr-reorder': CustomEvent<{ nodeId: string; parentNodeId: string | null; fromIndex: number; toIndex: number }>;
  'lr-selection-change': CustomEvent<
    LyraEventDetailSnapshot<{ readonly selection: readonly LyraTreeItem[] }>
  >;
  'lr-expand': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-after-expand': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-collapse': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-after-collapse': CustomEvent<LyraEventDetailSnapshot<{ readonly item: LyraTreeItem }>>;
  'lr-lazy-change': CustomEvent<
    LyraEventDetailSnapshot<{ readonly item: LyraTreeItem; readonly loading: boolean }>
  >;
  'lr-lazy-load': CustomEvent<
    LyraEventDetailSnapshot<{ readonly item: LyraTreeItem; readonly generation: number }>
  >;
}

const TREE_SELECTIONS = new Set<TreeSelection>(['single', 'multiple', 'leaf', 'leaf-multiple']);
const TREE_BADGE_LIMIT = 100;
const TREE_MAX_INSPECTED_POSITIONS = 10_000;
const EMPTY_TREE_DATA = Object.freeze([]) as readonly LyraTreeNodeData[];

type MutableTreeNodeData = {
  id: string;
  label: string;
  selected?: boolean;
  expanded?: boolean;
  disabled?: boolean;
  lazy?: boolean;
  children?: MutableTreeNodeData[];
  badges?: readonly TreeBadge[];
  icon?: unknown;
  description?: string;
  accessibleLabel?: string;
};

function arrayLength(value: unknown): number {
  return isRuntimeArray(value) ? readOwnArrayLength(value) ?? 0 : 0;
}

function normalizeBadges(value: unknown): { badges?: readonly TreeBadge[]; truncated: boolean } {
  if (!isRuntimeArray(value)) return { truncated: value !== undefined };
  const badges: TreeBadge[] = [];
  const length = arrayLength(value);
  for (let index = 0; index < Math.min(length, TREE_BADGE_LIMIT); index++) {
    const raw = readOwnDataValue(value, String(index));
    if (!isSafeNonArrayObject(raw)) continue;
    const text = readOwnDataValue(raw, 'text');
    if (typeof text !== 'string') continue;
    const rawTone = readOwnDataValue(raw, 'tone');
    const tone =
      rawTone === 'brand' || rawTone === 'success' || rawTone === 'warning' || rawTone === 'danger'
        ? rawTone
        : 'neutral';
    const rawLabel = readOwnDataValue(raw, 'label');
    badges.push(Object.freeze({ text, tone, ...(typeof rawLabel === 'string' ? { label: rawLabel } : {}) }));
  }
  return { badges: Object.freeze(badges), truncated: length > TREE_BADGE_LIMIT };
}

const TREE_MAX_ICON_TEMPLATE_VALUES = 64;
/** Attributes that remove an item (and its subtree) from navigation; see `isExcludedWithin()`. */
const EXCLUSION_ATTRIBUTES: ReadonlySet<string> = new Set(['inert', 'hidden', 'aria-hidden']);

/** Whether a decorative icon can be rendered without running hostile reflection. Descriptor
 *  reflection throws for a revoked proxy (or a throwing trap), and an accessor-backed Lit template
 *  marker would run caller code; either would throw inside every later comparison and render. */
function isSafeIcon(value: unknown): boolean {
  return !isObjectLike(value) || getOwnDataDescriptor(value, '_$litType$') !== UNSAFE_OWN_DATA_DESCRIPTOR;
}

/** A Lit template's comparable fields, read only through own data descriptors and bounded, or
 *  undefined for anything else (including a malformed template, which is never considered equal). */
function iconTemplate(value: unknown): { type: unknown; strings: unknown; values: unknown[] } | undefined {
  if (!isSafeNonArrayObject(value)) return undefined;
  const type = readOwnDataValue(value, '_$litType$');
  if (type === undefined) return undefined;
  const stringsDescriptor = getOwnDataDescriptor(value, 'strings');
  const valuesDescriptor = getOwnDataDescriptor(value, 'values');
  if (stringsDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR || valuesDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
  const rawValues = ownDataDescriptorValue(valuesDescriptor);
  const values: unknown[] = [];
  if (rawValues !== undefined) {
    if (!isRuntimeArray(rawValues)) return undefined;
    const length = readOwnArrayLength(rawValues);
    if (length === undefined || length > TREE_MAX_ICON_TEMPLATE_VALUES) return undefined;
    for (let index = 0; index < length; index++) {
      const descriptor = getOwnDataDescriptor(rawValues, String(index));
      if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
      values.push(ownDataDescriptorValue(descriptor));
    }
  }
  return { type, strings: ownDataDescriptorValue(stringsDescriptor), values };
}

/** Shallow equality for a decorative icon: the same value, or two Lit templates from the same
 *  literal with identical values (a host typically re-creates `html\`<icon …>\`` per refresh).
 *  Caller data is read through own data descriptors only, so a hostile icon compares unequal. */
function sameIcon(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  const a = iconTemplate(left);
  const b = a && iconTemplate(right);
  if (!a || !b || a.type !== b.type || a.strings !== b.strings) return false;
  return a.values.length === b.values.length && a.values.every((value, index) => Object.is(value, b.values[index]));
}

function sameBadges(left: readonly TreeBadge[] | undefined, right: readonly TreeBadge[] | undefined): boolean {
  if (left === right) return true;
  if (!left || !right || left.length !== right.length) return false;
  return left.every((badge, index) => {
    const other = right[index]!;
    return badge.text === other.text && badge.tone === other.tone && badge.label === other.label;
  });
}

/** Whether a freshly normalized node carries exactly what the previous normalization produced for
 *  the same id, with its children already resolved to their reused objects. */
function sameTreeNode(next: MutableTreeNodeData, previous: LyraTreeNodeData): boolean {
  if (
    next.id !== previous.id ||
    next.label !== previous.label ||
    next.selected !== previous.selected ||
    next.expanded !== previous.expanded ||
    next.disabled !== previous.disabled ||
    next.lazy !== previous.lazy ||
    next.description !== previous.description ||
    next.accessibleLabel !== previous.accessibleLabel ||
    !sameIcon(next.icon, previous.icon) ||
    !sameBadges(next.badges, previous.badges)
  ) {
    return false;
  }
  const children = next.children;
  const previousChildren = previous.children;
  if (!children || !previousChildren) return children === undefined && previousChildren === undefined;
  return (
    children.length === previousChildren.length &&
    children.every((child, index) => (child as unknown) === previousChildren[index])
  );
}

function indexTreeNodes(nodes: readonly LyraTreeNodeData[]): Map<string, LyraTreeNodeData> {
  const byId = new Map<string, LyraTreeNodeData>();
  const stack = [...nodes];
  while (stack.length > 0) {
    const node = stack.pop()!;
    byId.set(node.id, node);
    if (node.children) stack.push(...node.children);
  }
  return byId;
}

function normalizeTreeData(input: unknown, previous: readonly LyraTreeNodeData[] = EMPTY_TREE_DATA, limit = TREE_MAX_RENDER_NODES): {
  data: readonly LyraTreeNodeData[];
  declaredChildrenAtPath: ReadonlyMap<string, number>;
  declaredRootCount: number;
  truncated: boolean;
  limitReached: boolean;
} {
  if (!isRuntimeArray(input)) {
    return {
      data: EMPTY_TREE_DATA,
      declaredChildrenAtPath: new Map(),
      declaredRootCount: 0,
      truncated: input != null,
      limitReached: false,
    };
  }

  const root: MutableTreeNodeData[] = [];
  const declaredChildrenAtPath = new Map<string, number>();
  const created: MutableTreeNodeData[] = [];
  const rootLength = arrayLength(input);
  let truncated = false;
  let limitReached = false;
  let accepted = 0;
  let inspected = 0;
  const seenIds = new Set<string>();
  const identityFilteredCollections = new Set<MutableTreeNodeData[]>();
  const jobs: Array<{
    source: object;
    index: number;
    length: number;
    target: MutableTreeNodeData[];
    parentPath: string;
    depth: number;
    ancestors: ReadonlySet<object>;
  }> = [{ source: input, index: 0, length: rootLength, target: root, parentPath: '', depth: 0, ancestors: new Set() }];

  while (jobs.length > 0) {
    // Keep one lazy collection cursor per depth, never one queued job per array position.
    const job = jobs[jobs.length - 1]!;
    if (job.index >= job.length) {
      jobs.pop();
      continue;
    }
    if (accepted >= limit || inspected >= TREE_MAX_INSPECTED_POSITIONS) {
      truncated = true;
      limitReached = accepted >= limit;
      break;
    }
    const raw = readOwnDataValue(job.source, String(job.index++));
    inspected++;
    if (inspected === TREE_MAX_INSPECTED_POSITIONS) truncated = true;
    if (!isSafeNonArrayObject(raw)) {
      truncated = true;
      identityFilteredCollections.add(job.target);
      continue;
    }
    const id = readOwnDataValue(raw, 'id');
    const label = readOwnDataValue(raw, 'label');
    if (
      typeof id !== 'string' ||
      id.trim() === '' ||
      seenIds.has(id) ||
      typeof label !== 'string'
    ) {
      truncated = true;
      identityFilteredCollections.add(job.target);
      continue;
    }
    seenIds.add(id);

    const node: MutableTreeNodeData = { id, label };
    const selected = readOwnDataValue(raw, 'selected');
    const expanded = readOwnDataValue(raw, 'expanded');
    const disabled = readOwnDataValue(raw, 'disabled');
    const lazy = readOwnDataValue(raw, 'lazy');
    if (typeof selected === 'boolean') node.selected = selected;
    if (typeof expanded === 'boolean') node.expanded = expanded;
    if (typeof disabled === 'boolean') node.disabled = disabled;
    if (typeof lazy === 'boolean') node.lazy = lazy;
    const icon = readOwnDataValue(raw, 'icon');
    if (icon !== undefined) {
      if (isSafeIcon(icon)) node.icon = icon;
      else truncated = true;
    }
    const description = readOwnDataValue(raw, 'description');
    if (typeof description === 'string') node.description = description;
    const accessibleLabel = readOwnDataValue(raw, 'accessibleLabel');
    if (typeof accessibleLabel === 'string') node.accessibleLabel = accessibleLabel;
    const normalizedBadges = normalizeBadges(readOwnDataValue(raw, 'badges'));
    if (normalizedBadges.badges?.length) node.badges = normalizedBadges.badges;
    truncated ||= normalizedBadges.truncated;

    const ownIndex = job.target.length;
    const path = job.parentPath === '' ? String(ownIndex) : `${job.parentPath}/${ownIndex}`;
    job.target.push(node);
    created.push(node);
    accepted++;

    const rawChildren = readOwnDataValue(raw, 'children');
    const childCount = arrayLength(rawChildren);
    if (childCount === 0) continue;
    declaredChildrenAtPath.set(path, childCount);
    if (job.depth >= TREE_MAX_RENDER_DEPTH || job.ancestors.has(raw)) {
      truncated = true;
      continue;
    }
    const children: MutableTreeNodeData[] = [];
    node.children = children;
    const ancestors = new Set(job.ancestors);
    ancestors.add(raw);
    jobs.push({
      source: rawChildren as object,
      index: 0,
      length: childCount,
      target: children,
      parentPath: path,
      depth: job.depth + 1,
      ancestors,
    });
  }

  // Freeze bottom-up. A node identical to the previous normalization's node for the same id (its
  // children already resolved) is replaced by that object, so a refresh that leaves a row unchanged
  // keeps its item identity and the row does not re-render or re-seed its element state. A node
  // whose child list dropped malformed entries is never reused: its set size is re-derived below.
  const previousById = previous.length > 0 ? indexTreeNodes(previous) : undefined;
  const resolved = new Map<MutableTreeNodeData, MutableTreeNodeData>();
  const resolve = (node: MutableTreeNodeData): MutableTreeNodeData => resolved.get(node) ?? node;
  for (let index = created.length - 1; index >= 0; index--) {
    const node = created[index]!;
    if (node.children) {
      for (let child = 0; child < node.children.length; child++) node.children[child] = resolve(node.children[child]!);
      Object.freeze(node.children);
    }
    Object.freeze(node);
    const prior = previousById?.get(node.id);
    if (prior && !(node.children && identityFilteredCollections.has(node.children)) && sameTreeNode(node, prior)) {
      resolved.set(node, prior as MutableTreeNodeData);
    }
  }
  for (let index = 0; index < root.length; index++) root[index] = resolve(root[index]!);
  const normalizedJobs = root.map((node, index) => ({ node, path: String(index) }));
  while (normalizedJobs.length > 0) {
    const { node, path } = normalizedJobs.pop()!;
    const children = node.children ?? [];
    if (identityFilteredCollections.has(children)) {
      declaredChildrenAtPath.set(path, children.length);
    }
    for (let index = children.length - 1; index >= 0; index--)
      normalizedJobs.push({ node: children[index]!, path: `${path}/${index}` });
  }
  return {
    data: Object.freeze(root),
    declaredChildrenAtPath,
    declaredRootCount: identityFilteredCollections.has(root) ? root.length : rootLength,
    truncated,
    limitReached,
  };
}

interface PendingTreeReorder {
  node: LyraTreeItem;
  parent: LyraTreeItem | null;
  originalSiblings: LyraTreeItem[];
  targetSibling: LyraTreeItem;
  fromIndex: number;
  toIndex: number;
}

/**
 * Whether `node` is excluded from interaction *because of markup inside this tree* — its own
 * `inert`, `hidden` or `aria-hidden="true"`, or that of any ancestor between it and `root`.
 *
 * `role="treeitem"` and the roving `tabindex` both live on the `<lr-tree-item>` host itself, so an
 * inert or hidden item literally refuses `focus()`: stepping the roving index onto one leaves focus
 * behind on `<body>` and every later arrow press dies. An `aria-hidden` item can still take focus,
 * but focus would then land on content assistive technology was told does not exist. All three
 * therefore belong in the navigability predicate alongside `isDisabled`, matching `<lr-menu>`'s own
 * item predicate.
 *
 * The walk follows the flattened (composed) tree, so a data-model row rendered inside its parent
 * row's shadow root still sees an excluded ancestor across that boundary. It stops at `root` (this
 * `<lr-tree>`) on purpose, rather than using a plain `closest('[inert]')`. When an ancestor
 * *outside* the tree is inert — the page behind an open modal — every item is inert together;
 * excluding them all would empty the visible walk, null out `activeId`, and leave the tree with zero
 * `tabindex="0"` stops that nothing restores once the dialog closes (the child observer never sees
 * a mutation outside its own subtree). Uniform inertness needs no special handling: focus cannot
 * be inside the tree at all.
 */
function isExcludedWithin(node: Element, root: Element): boolean {
  for (let current: Element | null = node; current && current !== root; current = composedParentElement(current)) {
    if (current.hasAttribute('inert') || current.hasAttribute('hidden') || isAriaTrue(current.getAttribute('aria-hidden'))) {
      return true;
    }
  }
  return false;
}

/**
 * `<lr-tree>` — an expand/collapse hierarchy for graph/document navigation.
 *
 * **Two child models are accepted.** Nested `<lr-tree-item>` elements written as light-DOM children
 * mirror `wa-tree`/`sl-tree`, so that markup renames mechanically; each item carries its own
 * `label`/`expanded`/`disabled`/`selected` (see `<lr-tree-item>`). Assigning `data` — a `LyraTreeNodeData[]`
 * of plain objects, which additionally supports per-row icons, descriptions and badges — is this
 * library's own original shape and remains fully supported. A tree containing any author-written
 * `<lr-tree-item>` child is read purely as the declarative model and `data` is ignored, so the two
 * never interleave ambiguously; the empty state renders only when neither model has any items.
 * Data-model `LyraTreeNodeData.id` values are nonblank global identities and must be unique across
 * the reachable hierarchy. Malformed rows and later duplicate ids are omitted before rendering,
 * focus, selection, expansion, or reorder requests; the first valid depth-first occurrence wins.
 * An `icon` that cannot be inspected without running caller code is omitted the same way.
 *
 * Implements the WAI-ARIA treeitem keyboard pattern: a single roving
 * `tabindex` (tracked here as `activeId`, pushed down to every
 * `<lr-tree-item>` — including nested ones, recursively) and
 * ArrowUp/Down/Right/Left/Home/End/Enter/Space handled by one delegated
 * `keydown` listener. Native `KeyboardEvent`s are `composed: true` and
 * bubble across shadow-DOM boundaries, so a press inside a deeply-nested
 * `<lr-tree-item>`'s own shadow root still reaches this listener.
 *
 * **`inert`, `hidden` and `aria-hidden="true"` exclude an item and its whole subtree from that
 * navigation exactly as `disabled` does** — the roving `tabindex` and `role="treeitem"` live on the
 * `<lr-tree-item>` host itself, so an inert or hidden item refuses `focus()` outright, and an
 * aria-hidden one would take focus assistive technology cannot follow. Excluding the focused item
 * therefore moves the roving target, and real focus with it, instead of stranding focus on
 * `<body>`. Only exclusion *inside* the tree counts (across data rows' shadow roots too): a tree
 * the page behind an open modal has inerted keeps its selection, its roving target, and its
 * `activeId` untouched. Selection is deliberately unaffected either way — exclusion means "not
 * interactive right now", never "deselected". A `<lr-tree>` nested in a row's label owns every key
 * pressed inside it, and focus tracking matches rows by element, never by a shared id, so sibling
 * trees rendering the same ids never move focus between each other. A host `aria-describedby`
 * reaches the internal `role="tree"` element, joined by the `limit` notice while it shows.
 *
 * Set `reorderable` to opt into keyboard reordering: Ctrl/Cmd+ArrowUp/ArrowDown on the focused
 * node emits `lr-reorder` — a *request*, exactly like every other event here. `data` is
 * host-owned and never mutated by this component, so nothing moves until the host reassigns a
 * reordered `data`; focus then follows the moved node. The keybinding matches
 * `<lr-dashboard-grid>`'s `cells-draggable` precedent (Alt+Arrow is browser back/forward on
 * Windows/Linux). `<lr-file-tree>` deliberately **opts out**: its `LyraTreeNodeData[]` is derived from
 * `nodes` on every render and keyed by filesystem path, an order it does not own.
 * The reorder live region announces success only after a rendered sibling-order change confirms
 * the host accepted the exact requested swap. Ignored, delayed, or rejected requests never claim
 * that a move already happened; unrelated updates keep an asynchronous request pending.
 *
 * Provider mode uses treeSource's immutable preorder and ignores nested value.children.
 * Legacy DOM selection/lazy events and bulk expand/collapse remain legacy-only; source reordering is unavailable.
 * Escape cancels a pointer drag only once it has crossed the drag threshold, and the click a
 * finished drag produces is suppressed within that task only.
 * @event lr-pointer-reorder - A controlled pointer move request. Detail carries nodeId, fromParentNodeId, fromIndex, toParentNodeId, toIndex, targetNodeId and position (before or after). Root parent IDs are null and toIndex is the sibling index after removal.
 * @csspart drop-indicator - The insertion line at the permitted pointer target.
 * @cssprop [--lr-tree-drop-indicator-color=var(--lr-color-brand)] - Color of the insertion line.
 * @csspart source-list - The bounded source viewport.
 * @csspart source-row - A mounted semantic tree row.
 * @csspart source-toggle - A source branch or retry button.
 * @csspart source-label - Source row display content.
 * @csspart source-status - Source loading/count/empty status.
 * @csspart source-error - Localized provider or row failure.
 * @event lr-source-selection-change - Accepted provider selection intent: readonly { key, selected, scope, state } without DOM item enumeration.
 * @customElement lr-tree
 * @event lr-bulk-toggle - Emitted after a bulk operation changes branch expansion. Immutable `detail: { expanded, nodeIds }` includes changes to unmounted data branches.
 * @event lr-node-toggle - `detail: { nodeId, expanded }`, dispatched by a descendant `<lr-tree-item>` and observed here (bubbling, composed) to keep the roving-tabindex `activeId` in sync.
 * @event lr-node-select - `detail: { nodeId }`, dispatched by a descendant `<lr-tree-item>` and observed here (bubbling, composed) to keep the roving-tabindex `activeId` in sync.
 * @event lr-reorder - `detail: { nodeId, parentNodeId, fromIndex, toIndex }` — Ctrl/Cmd+ArrowUp/ArrowDown requests moving the focused node within its **own parent's** child list (`parentNodeId` is `null` for a top-level item; the indices are sibling-scoped, not flattened-visible-list positions). Only fired while `reorderable`. Never fires at a subtree boundary, so a reorder can never become a reparent. Success is announced only after the rendered sibling order confirms the request.
 * @event lr-selection-change - Selection changed, by the user or by a `data` refresh that removed or re-seeded selected rows. `detail: { selection }`, where `selection` is the current `selectedItems` array.
 * @event lr-expand - Bubbles from the item whose expansion began. `detail: { item }`.
 * @event lr-after-expand - Bubbles after an item's expansion motion completes. `detail: { item }`.
 * @event lr-collapse - Bubbles from the item whose collapse began. `detail: { item }`.
 * @event lr-after-collapse - Bubbles after an item's collapse motion completes. `detail: { item }`.
 * @event lr-lazy-change - Bubbles when an item's pending lazy-loading state changes. `detail: { item, loading }`.
 * @event lr-lazy-load - Bubbles when a lazy item requests children. `detail: { item, generation }`.
 * @csspart base - Compatibility name for the root wrapper; `tree` is the component-specific alias.
 * @csspart tree - The tree's root wrapper (`role="tree"`). It is the same node as `base`.
 * @csspart empty - The empty-state message shown when neither child model has any items.
 * @csspart limit - Localized notice when the object model exceeds its configured node projection.
 * @slot - Top-level `<lr-tree-item>` elements, each nesting its own children — the declarative child model. Leave it empty and assign `data` instead for the object model.
 * @slot expand-icon - Default icon shown by expanded items; an item-level slot takes precedence.
 * @slot collapse-icon - Default icon shown by collapsed items; an item-level slot takes precedence.
 * @cssprop --lr-tree-row-height - Minimum block size of data and declarative rows. Inherits through nested items.
 * @cssprop --lr-tree-toggle-size - Size of data and declarative disclosure buttons, leaf placeholders and selection checkboxes. Inherits through nested items.
 * @cssprop [--indent-size=var(--lr-space-l)] - Indentation step for nested items.
 * @cssprop [--indent-guide-color=var(--lr-color-border-subtle)] - Indentation guide color.
 * @cssprop [--indent-guide-offset=0] - Block-axis inset for indentation guides.
 * @cssprop [--indent-guide-style=solid] - Indentation guide border style.
 * @cssprop [--indent-guide-width=0] - Indentation guide width.
 * @status stable
 * @since 4.0.0
 */
export class LyraTree extends LyraElement<LyraTreeEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    collapse: LYRA_DEFAULT_collapse,
    expand: LYRA_DEFAULT_expand,
    loading: LYRA_DEFAULT_loading,
    noData: LYRA_DEFAULT_noData,
    retry: LYRA_DEFAULT_retry,
    treeDefaultLabel: LYRA_DEFAULT_treeDefaultLabel,
    treeLimit: LYRA_DEFAULT_treeLimit,
    treeNodeMoved: LYRA_DEFAULT_treeNodeMoved,
    treeSourceError: LYRA_DEFAULT_treeSourceError,
    treeSourceSummary: LYRA_DEFAULT_treeSourceSummary,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = eventCollectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-selection-change',
  ]);
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-selection-change': Object.freeze(['selection']),
  });

  static override styles = [LyraElement.styles, styles, hierarchySourceStyles];

  private _size?: LyraSize;

  /** Optional row density for data and declarative trees. Accepts `2xs`, `xs`, `s`, `m`, `l`,
   * `xl` and the `small`, `medium`, `large` aliases. Omitting size keeps the original row
   * geometry. Provider rows use their own measured layout. */
  @property({ reflect: true, converter: optionalSizeConverter })
  get size(): LyraSize | undefined {
    return this._size;
  }
  set size(next: LyraSize | undefined) {
    writeOptionalSize(this, this._size, next, (size) => {
      this._size = size;
    });
  }

  /** Carries a host `aria-describedby` / `ariaDescribedByElements` onto the inner `role="tree"`
   *  owner in both models, and adds the node-limit notice to its description while it shows. */
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[role="tree"]'),
    () => {
      const limit = this.treeSource === undefined ? this.renderRoot.querySelector('[part="limit"]') : null;
      return limit ? [limit] : [];
    },
  );

  private _treeSource: TreeSource | undefined = undefined;
  private sourceMode = false;
  private sourcePaintVersion = 0;
  private sourceAnnouncement?: string;
  private readonly sourceAnnouncer = new AnnouncementSinkController(this);
  private provider?: HierarchySourceController<LyraTreeNodeData>;
  // Source mode loads its provider controller, view and virtualized list on first use.
  /** Paints the provider-backed rows from the lazily loaded hierarchy source view.
   * @renderController HierarchySourceRuntimeGate */
  private readonly sourceRuntime = new HierarchySourceRuntimeGate(this, () => import('../../lr-virtual-list.js'));
  private get hierarchy(): HierarchySourceController<LyraTreeNodeData> | undefined {
    const runtime = this.sourceRuntime.runtime;
    return runtime && (this.provider ??= new runtime.controller.HierarchySourceController(this, {
      normalize: (value, key) => this.normalizeSourceValue(value, key),
      onChange: () => { const previous = this.sourcePaintVersion++; this.requestUpdate('sourcePaintVersion', previous); },
      accepted: (action, _row, state) => { if (action.type === 'select') this.emit('lr-source-selection-change', Object.freeze({
          key: action.key, selected: action.selected, scope: action.scope, state,
        })); },
    }));
  }

  /** Immutable provider preorder. Wins over legacy inputs while defined; unset restores them.
   * At most 301 rows mount, with four 100-row pages and one focused row retained.
   * Row names include label, description and badge text unless accessibleLabel overrides them;
   * otherwise unnamed rows use their stable id.
   * Reassign or call requestUpdate() after changing the provider revision.
   * @default undefined */
  @property({ attribute: false })
  get treeSource(): TreeSource | undefined { return this._treeSource; }
  set treeSource(value: TreeSource | undefined) {
    const previous = this._treeSource;
    this._treeSource = value;
    if (value !== undefined) {
      this.bulkExpansionGeneration++;
      this.bulkCollapseGeneration++;
    }
    this.syncSource(true);
    this.requestUpdate('treeSource', previous);
  }

  /** Reveals a provider key and focuses its current visible row; false when absent or obsolete. */
  revealSourceKey(key: string): Promise<boolean> {
    const source = this._treeSource;
    return this.sourceRuntime.reveal(key, () => source !== undefined && this._treeSource === source, () => this.hierarchy, () => this.syncSource());
  }

  private syncSource(force = false): void {
    const source = this._treeSource;
    const runtime = this.sourceRuntime.runtime;
    if (source !== undefined && !runtime) {
      this.sourceRuntime.request(() => this._treeSource !== undefined);
      return;
    }
    const control = source === undefined ? this.provider : this.hierarchy;
    control?.update(source, this.effectiveLocale, force);
  }

  private normalizeSourceValue(value: unknown, key: string): LyraTreeNodeData {
    const { hierarchyField, hierarchyKey, hierarchyText } = this.sourceRuntime.runtime!.controller;
    const id = hierarchyKey(hierarchyField(value, 'id'));
    if (id !== key) throw new TypeError('Hierarchy domain key mismatch');
    const label = hierarchyText(hierarchyField(value, 'label'));
    const description = hierarchyText(hierarchyField(value, 'description'));
    const accessibleLabel = hierarchyText(hierarchyField(value, 'accessibleLabel'));
    const normalized = normalizeBadges(hierarchyField(value, 'badges'));
    let units = label.length + description.length + accessibleLabel.length;
    for (const badge of normalized.badges ?? []) units += badge.text.length + (badge.label?.length ?? 0);
    if (normalized.truncated || units > 65_536) throw new RangeError('Hierarchy display value exceeds its row budget');
    return Object.freeze({ id, label, description, accessibleLabel,
      icon: hierarchyField(value, 'icon'), badges: normalized.badges,
    });
  }

  private announceSource(): void {
    const control = this.hierarchy;
    if (!control) return;
    const { captureHierarchySourceEffects, applyHierarchySourceEffects } = this.sourceRuntime.runtime!.summary;
    const source = this.treeSource;
    const snapshot = captureHierarchySourceEffects(this, control, () => this.treeSource === source);
    const status = applyHierarchySourceEffects(snapshot, {
      errorText: () => this.localize('treeSourceError'),
      loadingText: () => this.localize('loading'),
      summary: () => this.sourceSummary(),
      announce: text => this.sourceAnnouncer.announce(text),
      rowsTransition: (state, message) => this.sourceAnnouncer.transition('source-rows', state, message),
    }, this.sourceAnnouncement);
    if (status !== undefined) this.sourceAnnouncement = status;
  }

  private sourceSummary(): string {
    const control = this.hierarchy;
    const summary = control && this.sourceRuntime.runtime!.summary.hierarchySourceSummary(control.projection, this.effectiveLocale);
    return summary ? this.localize('treeSourceSummary', undefined, summary) : '';
  }


  /** Object child model. Installed values are clone-owned/frozen and bounded to maxNodes nodes over
   * at most 64 descendant levels. Every reachable `LyraTreeNodeData.id` must be globally unique;
   * later duplicate occurrences are omitted before rendering so one public id can never own
   * multiple actions. Reassign after changes. */
  private _data: readonly LyraTreeNodeData[] = EMPTY_TREE_DATA;
  private readonly dataExpansion = new TreeDataExpansion(() => this.treeSource === undefined);
  private lastDataInput: unknown = undefined;
  private lastDataLimit = 0;
  /** Bumped by every `data` write, so one made while another is being read is not overwritten. */
  private dataWrite = 0;
  private selectionBeforeRefresh?: readonly string[];
  private declaredChildrenAtPath: ReadonlyMap<string, number> = new Map();
  private declaredRootCount = 0;
  private _dataTruncated = false;
  private _limitReached = false;

  /** Clone-owned/frozen object child model. Normalization retains at most maxNodes nodes (default 1000) over 64
   * descendant levels and inspects at most 10,000 root/child array positions in depth-first order.
   * A reassignment is diffed by id: a node whose fields and children are unchanged keeps its
   * previous object, so its row neither re-renders nor re-seeds element state.
   * Branch disclosure follows the id across moves and unmounts. A changed explicit `expanded`
   * boolean replaces the current value. Removing the field preserves it. Removed ids are forgotten.
   * An otherwise unnamed projected row uses its stable data ID as its semantic name, without
   * changing its visible label or the installed data.
   * @default [] */
  @property({ attribute: false })
  get data(): readonly LyraTreeNodeData[] {
    return this._data;
  }
  set data(value: readonly LyraTreeNodeData[]) {
    const write = ++this.dataWrite;
    // A parent re-render rebinding the same array (or this getter's snapshot) is not new data.
    const limit = this.effectiveMaxNodes;
    if ((value === this._data || value === this.lastDataInput) && this.lastDataLimit === limit) return;
    // Normalize before recording anything, so input normalization can never leave the setter's
    // bookkeeping half-applied (a later reassignment of the same value would be skipped).
    const previous = this._data;
    const normalized = normalizeTreeData(value, previous, limit);
    // A reflection trap may have assigned newer data meanwhile; that write already published.
    if (write !== this.dataWrite) return;
    this.lastDataInput = value;
    this.lastDataLimit = limit;
    // Remember the self-managed selection a refresh starts from, so the sync can report a refresh
    // that changes it (a selected row removed, or re-seeded by an explicit `selected`).
    if (this.hasUpdated && this.selectionBeforeRefresh === undefined) {
      this.selectionBeforeRefresh = this.selectedItems.map((item) => item.nodeId);
    }
    this._data = normalized.data;
    this.dataExpansion.replace(normalized.data);
    this.declaredChildrenAtPath = normalized.declaredChildrenAtPath;
    this.declaredRootCount = normalized.declaredRootCount;
    this._dataTruncated = normalized.truncated;
    this._limitReached = normalized.limitReached;
    this.requestUpdate('data', previous);
  }

  /** Whether normalization omitted malformed, over-depth, or over-budget data. */
  get dataTruncated(): boolean {
    return this._dataTruncated;
  }
  /**
   * Accessible-name fallback for the internal `role="tree"` element. A host `aria-label` wins by
   * attribute presence, including when explicitly empty; `label` is used only when that attribute
   * is absent or whitespace. A whitespace-only name falls back to the localized tree name. External `aria-labelledby` idrefs are not forwarded across the shadow boundary.
   */
  @property() label = '';
  /** Maximum object-model nodes, from 1 to 10000; invalid or unset values use 1000.
   * Set before assigning data. Reassign excluded data after raising the limit to restore it.
   * Declarative light-DOM items have no node-count cap; both models retain the depth limit. */
  @property({ converter: blankNumberConverter(1000), attribute: 'max-nodes' }) maxNodes = 1000;

  private get effectiveMaxNodes(): number {
    return Math.max(1, Math.min(10000, finiteCount(this.maxNodes, 1000)));
  }
  /**
   * Opts into Ctrl/Cmd+ArrowUp/ArrowDown keyboard reordering (see the class doc). Defaults to
   * `false`: unset, no `lr-reorder` is ever emitted, Ctrl/Cmd+Arrow keeps behaving exactly like
   * a plain Arrow press, and the internal live region is not rendered at all.
   */
  @property({ type: Boolean, reflect: true }) reorderable = false;

  /** Enables pointer reorder requests on object and declarative rows. Touch drags begin on the grip. */
  @property({ type: Boolean, attribute: 'pointer-reorderable', reflect: true }) pointerReorderable = false;

  /** Allows pointer moves before or after rows belonging to another parent. */
  @property({ type: Boolean, attribute: 'allow-cross-parent-reorder', reflect: true }) allowCrossParentReorder = false;

  /** Optional synchronous policy for pointer reordering. Only true accepts a candidate. */
  @property({ attribute: false }) canDrop?: (request: LyraTreePointerReorderDetail) => boolean;

  private _selection: TreeSelection = 'single';
  /** Selection behavior. Multiple modes cascade through enabled descendants and expose checkboxes.
   * @default 'single' */
  @property()
  get selection(): TreeSelection {
    return this._selection;
  }
  set selection(value: TreeSelection) {
    const old = this._selection;
    const normalized = TREE_SELECTIONS.has(value) ? value : 'single';
    if (old === normalized) return;
    this._selection = normalized;
    this.selectionSyncPending = true;
    this.requestUpdate('selection', old);
  }

  private _activeId: string | null = null;
  private activeNode?: LyraTreeItem;
  private readonly readActiveId = (): string | null => this._activeId;
  private get activeId(): string | null { return this._activeId; }
  private set activeId(value: string | null) {
    if (value === this._activeId) return;
    if (this.activeNode) this.activeNode.tabIndex = -1;
    this.activeNode = undefined;
    this._activeId = value;
  }

  /** Focus events and navigation already know the destination; only patch those two rows. */
  private setActiveNode(node: LyraTreeItem | undefined): void {
    this.activeId = node?.nodeId ?? null;
    if (this.activeNode !== node && this.activeNode) this.activeNode.tabIndex = -1;
    this.activeNode = node;
    if (node) node.tabIndex = this.isNavigable(node) ? 0 : -1;
  }

  private get nodeWalkLimit(): number {
    return this.hasAuthoredItems ? Number.POSITIVE_INFINITY : this.effectiveMaxNodes;
  }
  /** Whether the tree is being driven by author-written `<lr-tree-item>` children rather than by
   *  `data` (see the class doc's child-model note). Recomputed from the light DOM, never guessed. */
  @state() private hasAuthoredItems = false;
  /** Set by `willUpdate()` when a `data` reassignment displaces the node that currently holds real DOM focus -- either by removing it (refocus the newly-designated `activeId`) or by merely re-indexing it (refocus that same node); consumed by `restorePendingFocus()` once the target is actually focusable again. */
  private pendingFocusId: string | null = null;
  /** The `<lr-tree-item>` elements `syncNodes()` created from `data`. Everything else among this
   *  element's children was written by the author, which is what puts the tree in the declarative
   *  child model -- an identity set is the only reliable way to tell the two apart, since a
   *  generated node and an authored one are the same tag. */
  private readonly generatedNodes = new WeakSet<LyraTreeItem>();
  private selectionSyncPending = true;
  private dataSyncPending = false;
  /** Set when the child observer reports an `inert`, `hidden` or `aria-hidden` mutation, consumed by
   *  `resolveActiveFromDom()`'s focus repair below. */
  private exclusionMutationPending = false;
  /** Set on reconnection: the roving target is re-derived from the DOM without any focus repair. */
  private rovingResolvePending = false;
  /** Root-level `<lr-tree-item>` ancestors whose subtree had a `selected`/`disabled`/`inert`/
   *  `lazy` attribute mutate since the last reconfigure pass, populated only when a
   *  `MutationObserver` delivery contains attribute records exclusively (a mixed batch that also
   *  touches structure clears it instead, falling back to the always-correct full walk below).
   *  Many independently-resolving descendants (a live status tree, staggered lazy-directory
   *  resolution) each land in their own, separate delivery over time -- unlike the other R12
   *  sites, these cannot coalesce into a single microtask, since they are not simultaneous. What
   *  can still shrink is *what* each delivery re-pushes: `updated()` consumes this set to
   *  re-configure only the affected root ancestors instead of walking every root-level sibling,
   *  falling back to the full walk whenever any other tracked property changed too. */
  private dirtyConfigureRoots = new Set<LyraTreeItem>();
  /** The last item this tree saw take real focus. Read only as corroboration that a focus loss the
   *  platform caused (see `resolveActiveFromDom()`) actually happened *here*. */
  private lastFocusedNodeId: string | null = null;

  @query(tag('live-region')) private liveRegion?: LyraLiveRegion;
  private pendingReorder?: PendingTreeReorder;
  private pendingPointerReorder?: {
    readonly detail: LyraTreePointerReorderDetail;
    readonly sourceOrder: readonly string[];
    readonly targetOrder: readonly string[];
  };
  private readonly pointerOrder = new TreePointerReorder(this, node => this.findRenderedSiblings(node),
    ids => {
      if (!this.hasAuthoredItems) return true;
      const seen = new Set<string>();
      for (const node of this.allNodeElements()) {
        if (!ids.has(node.nodeId)) continue;
        if (seen.has(node.nodeId)) return false;
        seen.add(node.nodeId);
      }
      return seen.size === ids.size;
    },
    detail => {
      const nodes = this.visibleNodeElements();
      const sourceOrder = this.pointerSiblingIds(detail.fromParentNodeId, nodes);
      const targetOrder = detail.fromParentNodeId === detail.toParentNodeId ? sourceOrder
        : this.pointerSiblingIds(detail.toParentNodeId, nodes);
      this.pendingPointerReorder = { detail, sourceOrder, targetOrder };
      this.emit('lr-pointer-reorder', detail);
    });

  /** Top-level items only. Deliberately `:scope >`: in the declarative child model nested items are
   *  light-DOM descendants of *this* element too, and a plain descendant query would flatten the
   *  whole hierarchy into the top-level set (wrong `aria-setsize`/`aria-posinset`, wrong roving
   *  order). In the data model the two queries are equivalent, since nested items are rendered into
   *  their own parent's shadow root. */
  private get nodeElements(): LyraTreeItem[] {
    return [...this.querySelectorAll(`:scope > ${tag('tree-item')}`)] as LyraTreeItem[];
  }

  private childrenOf(node: LyraTreeItem): LyraTreeItem[] {
    return node.childItems();
  }

  /** Whether `node` can hold the roving `tabindex` and receive arrow-key focus. `inert`, `hidden`
   *  and `aria-hidden="true"` count alongside `isDisabled` — see `isExcludedWithin()`. Deliberately *not* consulted by the selection
   *  engine: an inert subtree is temporarily non-interactive, not deselected, and a modal inerting
   *  the page must never silently wipe a tree's selection. */
  private isNavigable(node: LyraTreeItem): boolean {
    return !node.isDisabled && !isExcludedWithin(node, this);
  }

  /** Every item in document order, including descendants of collapsed branches. */
  private allNodeElements(): LyraTreeItem[] {
    const result: LyraTreeItem[] = [];
    const seen = new Set<LyraTreeItem>();
    const stack = this.nodeElements
      .map((node) => ({ node, depth: 0 }))
      .reverse();
    while (stack.length > 0 && result.length < this.nodeWalkLimit) {
      const { node, depth } = stack.pop()!;
      if (seen.has(node)) continue;
      seen.add(node);
      result.push(node);
      if (depth >= TREE_MAX_RENDER_DEPTH) continue;
      const children = this.childrenOf(node);
      for (let index = children.length - 1; index >= 0; index--) {
        stack.push({ node: children[index]!, depth: depth + 1 });
      }
    }
    return result;
  }

  /** The current selected item elements in document order. */
  get selectedItems(): readonly LyraTreeItem[] {
    if (this.treeSource !== undefined) return Object.freeze([]);
    return Object.freeze(this.allNodeElements().filter((node) => node.selected));
  }

  private iconSource(name: 'expand-icon' | 'collapse-icon'): Element | null {
    return this.querySelector(`:scope > [slot="${name}"]`);
  }

  private applyTreeContext(): void {
    const expandIcon = this.iconSource('expand-icon');
    const collapseIcon = this.iconSource('collapse-icon');
    const roots = this.nodeElements;
    const rootCount = this.hasAuthoredItems ? roots.length : this.declaredRootCount;
    const stack: Array<{
      node: LyraTreeItem;
      ancestry: readonly LyraTreeNodeData[];
      depth: number;
      setSize: number;
      posInSet: number;
      /** Data-model position path, which keys the declared child counts; absent for declarative rows. */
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
        path: this.hasAuthoredItems ? undefined : String(index),
        expansionVisible: true,
      });
    }
    const seen = new Set<LyraTreeItem>();
    while (stack.length > 0 && seen.size < this.nodeWalkLimit) {
      const frame = stack.pop()!;
      if (seen.has(frame.node)) continue;
      seen.add(frame.node);
      if (frame.node.nodeId === this.activeId) this.setActiveNode(frame.node);
      configureTreeItemOwner(frame.node, {
        ...treeItemOwnerContext(frame.node),
        activeId: null,
        activeNodeId: this.readActiveId,
        ancestry: frame.ancestry,
        depth: frame.depth,
        setSize: frame.setSize,
        posInSet: frame.posInSet,
        selection: this.selection,
        ownsSelection: true,
        dataExpansion: frame.path !== undefined ? this.dataExpansion : undefined,
        expansionVisible: frame.expansionVisible,
        expandIcon,
        collapseIcon,
        pointerReorderable: this.pointerReorderable,
        syncOwner: this.requestContextSync,
        focusOwner: this.onItemFocus,
      });
      if (frame.depth >= TREE_MAX_RENDER_DEPTH) continue;
      const children = this.childrenOf(frame.node);
      const declaredCount =
        (frame.path !== undefined ? this.declaredChildrenAtPath.get(frame.path) : undefined) ??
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

  private selectableInSingleMode(node: LyraTreeItem): boolean {
    return !node.isDisabled && (this.selection !== 'leaf' || !node.hasChildren);
  }

  private normalizeSingleSelection(): void {
    let kept = false;
    for (const node of this.allNodeElements()) {
      const selected = !kept && node.selected && this.selectableInSingleMode(node);
      this.setSelection(node, selected, false);
      if (selected) kept = true;
    }
  }

  /** `seen` may be shared across calls, so overlapping branches are walked once in total. */
  private setBranchSelection(
    node: LyraTreeItem,
    selected: boolean,
    leavesOnly: boolean,
    seen = new Set<LyraTreeItem>(),
  ): void {
    const stack = [{node, depth: treeItemOwnerContext(node).depth}];
    while (stack.length > 0 && seen.size < this.nodeWalkLimit) {
      const {node: current, depth} = stack.pop()!;
      if (seen.has(current) || current.isDisabled) continue;
      seen.add(current);
      const children = this.childrenOf(current).filter((child) => !child.isDisabled);
      if (!leavesOnly || children.length === 0) {
        // A lazy node with no loaded children is still a branch, not a selectable leaf.
        this.setSelection(current, leavesOnly && current.hasChildren ? false : selected, false);
      } else {
        this.setSelection(current, false, false);
      }
      if (depth < TREE_MAX_RENDER_DEPTH) {
        for (let index = children.length - 1; index >= 0; index--) stack.push({node: children[index]!, depth: depth + 1});
      }
    }
  }

  private deriveMultipleSelection(
    node: LyraTreeItem,
    leavesOnly: boolean,
  ): 'all' | 'some' | 'none' | 'ignored' {
    type SelectionState = 'all' | 'some' | 'none' | 'ignored';
    const states = new Map<LyraTreeItem, SelectionState>();
    const stack: Array<{ item: LyraTreeItem; visited: boolean; depth: number }> = [{ item: node, visited: false, depth: 0 }];
    const queued = new Set<LyraTreeItem>();
    while (stack.length > 0) {
      const entry = stack.pop()!;
      if (entry.visited) {
        const current = entry.item;
        if (current.isDisabled) {
          this.setSelection(current, false, false);
          states.set(current, 'ignored');
          continue;
        }
        const children = this.childrenOf(current).filter((child) => !child.isDisabled);
        if (children.length === 0) {
          if (leavesOnly && current.hasChildren) {
            this.setSelection(current, false, false);
            states.set(current, 'none');
          } else {
            this.setSelection(current, current.selected, false);
            states.set(current, current.selected ? 'all' : 'none');
          }
          continue;
        }
        const childStates = children.map((child) => states.get(child) ?? 'ignored').filter((state) => state !== 'ignored');
        if (childStates.length === 0) {
          this.setSelection(current, false, false);
          states.set(current, 'none');
          continue;
        }
        const all = childStates.every((state) => state === 'all');
        const none = childStates.every((state) => state === 'none');
        this.setSelection(current, all, !all && !none);
        states.set(current, all ? 'all' : none ? 'none' : 'some');
        continue;
      }
      if (queued.size >= this.nodeWalkLimit) continue;
      if (queued.has(entry.item)) continue;
      queued.add(entry.item);
      stack.push({ ...entry, visited: true });
      if (entry.depth >= TREE_MAX_RENDER_DEPTH) continue;
      const children = this.childrenOf(entry.item);
      for (let index = children.length - 1; index >= 0; index--) {
        if (!queued.has(children[index]!)) stack.push({ item: children[index]!, visited: false, depth: entry.depth + 1 });
      }
    }
    return states.get(node) ?? 'none';
  }

  private normalizeMultipleSelection(): void {
    const leavesOnly = this.selection === 'leaf-multiple';
    // A preselected branch means "select this branch" on initial markup/data reconciliation.
    // Apply that intent before deriving parent states from descendants. Document order reaches an
    // ancestor first, and its walk already selected every descendant branch the same way, so one
    // shared visited set keeps nested preselected branches linear instead of re-walking each.
    const walked = new Set<LyraTreeItem>();
    for (const node of this.allNodeElements()) {
      if (!walked.has(node) && node.selected && this.childrenOf(node).length > 0) {
        this.setBranchSelection(node, true, leavesOnly, walked);
      }
    }
    for (const root of this.nodeElements) this.deriveMultipleSelection(root, leavesOnly);
  }

  private normalizeSelection(): void {
    if (this.selection === 'single' || this.selection === 'leaf') this.normalizeSingleSelection();
    else this.normalizeMultipleSelection();
  }

  /** The state each node had before the user selection in progress first touched it. */
  private selectionBefore?: Map<LyraTreeItem, readonly [boolean, boolean]>;

  private setSelection(node: LyraTreeItem, selected: boolean, indeterminate: boolean): void {
    if (this.selectionBefore && !this.selectionBefore.has(node)) {
      this.selectionBefore.set(node, [node.selected, node.indeterminate]);
    }
    setTreeItemSelection(node, selected, indeterminate);
  }

  /** Applies a user selection and reports whether any node's final state differs from before.
   *  Only the nodes the operation touched are compared, instead of serializing every node's state
   *  twice per click. */
  private updateSelectionFrom(node: LyraTreeItem): boolean {
    if (node.isDisabled) return false;
    if ((this.selection === 'single' || this.selection === 'leaf') && !this.selectableInSingleMode(node)) {
      return false;
    }
    const before = new Map<LyraTreeItem, readonly [boolean, boolean]>();
    this.selectionBefore = before;
    try {
      if (this.selection === 'single' || this.selection === 'leaf') {
        for (const candidate of this.allNodeElements()) {
          this.setSelection(candidate, candidate === node, false);
        }
      } else {
        const select = node.indeterminate || !node.selected;
        this.setBranchSelection(node, select, this.selection === 'leaf-multiple');
        for (const root of this.nodeElements) {
          this.deriveMultipleSelection(root, this.selection === 'leaf-multiple');
        }
      }
    } finally {
      this.selectionBefore = undefined;
    }
    for (const [candidate, [selected, indeterminate]] of before) {
      if (candidate.selected !== selected || candidate.indeterminate !== indeterminate) return true;
    }
    return false;
  }

  /** Recomputed from the DOM rather than tracked incrementally: children can be added by the parser,
   *  by a framework re-render, or by `syncNodes()` itself, and only the generated-node set is a
   *  reliable discriminator. */
  private refreshAuthoredItems(): void {
    const nodes = this.nodeElements;
    for (const node of nodes) {
      // A nested item promoted to the top level still carries the `slot` its former parent item
      // assigned it, and this element has only a default slot -- leaving it there would assign the
      // node to nothing at all, so it would silently render nowhere while still counting as an item.
      if (node.hasAttribute('slot')) node.removeAttribute('slot');
    }
    const authored = nodes.some((node) => !this.generatedNodes.has(node));
    // Once author-written items exist, the data model is genuinely absent rather than merely
    // ignored by the controller. Keeping generated nodes in the slot would still expose them to
    // rendering, focus navigation, selection, and assistive technology, interleaving both models.
    if (authored) {
      for (const node of nodes) {
        if (this.generatedNodes.has(node)) node.remove();
      }
    }
    this.hasAuthoredItems = authored;
  }

  /**
   * Every currently *visible* (ancestor-expanded) node, top-to-bottom.
   *
   * Recomputed on every call rather than memoized: `item`/`expanded` are
   * plain public settable properties on `<lr-tree-item>` (not just
   * reachable through this class's own `data` setter or the bubbling
   * `lr-node-toggle` event), so a cache keyed off those two entry points
   * alone would go stale the moment a caller mutated a node directly --
   * e.g. `node.item = { ...node.item, children: [...] }` to append a child
   * in place. This walk only runs from user-paced `keydown` handling (never
   * a hot render-loop path), so the cost of a `shadowRoot.querySelectorAll`
   * per currently-expanded node is not worth trading for that staleness risk.
   */
  private visibleNodeElements(): LyraTreeItem[] {
    const acc: LyraTreeItem[] = [];
    const seen = new Set<LyraTreeItem>();
    const stack = this.nodeElements
      .map((node) => ({ node, depth: 0 }))
      .reverse();
    while (stack.length > 0 && acc.length < this.nodeWalkLimit) {
      const { node, depth } = stack.pop()!;
      if (seen.has(node)) continue;
      seen.add(node);
      // Skipping the whole branch, not just this node: an inert item inerts its own descendants
      // too, so none of them can take focus either.
      if (!this.isNavigable(node)) continue;
      acc.push(node);
      if (!node.expanded || depth >= TREE_MAX_RENDER_DEPTH) continue;
      const children = this.childrenOf(node);
      for (let index = children.length - 1; index >= 0; index--) {
        stack.push({ node: children[index]!, depth: depth + 1 });
      }
    }
    return acc;
  }

  private findItem(items: readonly LyraTreeNodeData[], id: string): LyraTreeNodeData | undefined {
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

  private firstEnabledId(items: readonly LyraTreeNodeData[]): string | null {
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      if (!item || item.disabled) continue;
      return item.id;
    }
    return null;
  }

  /** Whether `id` names an enabled row that renders: every ancestor is enabled and open, and the
   * row sits within the render depth. A row moved under a collapsed branch by a refresh has no
   * element to hold the roving `tabindex`, so it must not stay the roving target. */
  private isEnabledReachableId(items: readonly LyraTreeNodeData[], id: string): boolean {
    const stack = items.map((item) => ({ item, depth: 0 })).reverse();
    const seen = new Set<LyraTreeNodeData>();
    while (stack.length > 0) {
      const { item, depth } = stack.pop()!;
      if (seen.has(item)) continue;
      seen.add(item);
      if (item.disabled) continue;
      if (item.id === id) return true;
      if (!item.children || depth >= TREE_MAX_RENDER_DEPTH || this.dataExpansion.read(item) !== 'open') continue;
      for (let i = item.children.length - 1; i >= 0; i--) {
        const child = item.children[i];
        if (child) stack.push({ item: child, depth: depth + 1 });
      }
    }
    return false;
  }

  /** Resolve the exact rendered sibling list for either child model. Data descendants live in
   * their parent item's shadow root; declarative descendants remain light-DOM children. */
  private findRenderedSiblings(
    node: LyraTreeItem,
  ): { parent: LyraTreeItem | null; siblings: LyraTreeItem[]; index: number } | undefined {
    const root = node.getRootNode() as Document | ShadowRoot;
    const shadowHost = 'host' in root ? root.host : null;
    const shadowParent = shadowHost?.localName === tag('tree-item') ? (shadowHost as LyraTreeItem) : null;
    const lightParent =
      node.parentElement?.localName === tag('tree-item') ? (node.parentElement as LyraTreeItem) : null;
    const parentItem = shadowParent ?? lightParent;
    const siblings = parentItem ? parentItem.childItems() : this.nodeElements;
    const index = siblings.indexOf(node);
    if (index < 0) return undefined;
    return { parent: parentItem, siblings, index };
  }

  /**
   * The `<lr-tree-item>` that genuinely holds real DOM focus, or `null`.
   *
   * `document.activeElement` collapses to the outermost light-DOM node even
   * when the real focus target is a nested descendant several shadow roots
   * down, so it can't distinguish "the top-level node is focused" from "one of
   * its nested descendants is". Walking the `shadowRoot.activeElement` chain
   * resolves the actual node, which is what lets a `data` reassignment restore
   * focus to a *nested* node rather than yanking it up to that node's
   * top-level ancestor.
   */
  private deepFocusedNode(): LyraTreeItem | null {
    const active = deepActiveElementIn(this.ownerDocument);
    if (!active || active.localName !== tag('tree-item')) return null;
    const node = active as LyraTreeItem;
    // Element identity, never a matching id: a sibling tree can render the same data ids, and its
    // focused row must never be mistaken for (and later refocused as) one of this tree's rows.
    return this.visibleNodeElements().includes(node) ? node : null;
  }

  /**
   * The declarative child model's answer to the `data`-driven `activeId` resolution below: there is
   * no `data` change to hang it off, so it is re-derived from the DOM on every update instead. If
   * `activeId` no longer names a currently *visible* node -- removed, disabled, inert, or hidden
   * inside a collapsed ancestor -- the first visible one takes over, so the tree never ends up with zero
   * `tabindex="0"` stops and silently drops out of the tab order. Deliberately in `willUpdate()`
   * rather than `updated()`: the nodes are light-DOM children, so they already exist before this
   * element renders, and assigning here folds into the current update instead of scheduling
   * another one.
   */
  private resolveActiveFromDom(): void {
    const exclusionMutation = this.exclusionMutationPending;
    const reconnected = this.rovingResolvePending;
    this.exclusionMutationPending = false;
    this.rovingResolvePending = false;
    const visible = this.visibleNodeElements();
    const current = visible.find(node => node.nodeId === this.activeId);
    const displaced = current ? null : this.activeId;
    this.setActiveNode(current ?? visible[0]);
    // Detachment drops the remembered roving element, so a reconnect clears any stale stop itself.
    if (reconnected) {
      for (const node of this.allNodeElements()) if (node !== this.activeNode && node.tabIndex === 0) node.tabIndex = -1;
    }
    if (current) return;
    // An item that becomes `inert` or `hidden` while it holds real DOM focus is dropped by the
    // platform, and focus lands on `<body>` -- outside this tree's own delegated keydown handler, so
    // every later arrow press dies with no visible cause; an `aria-hidden` one keeps focus on
    // content assistive technology no longer sees. Hand it to the newly-resolved roving target.
    // Guarded three ways so this can never *steal* focus: an exclusion mutation must actually have
    // arrived, the displaced item must be the one this tree last saw focused, and focus must be
    // stranded rather than on something that legitimately claimed it -- a same-id row of another
    // tree is never this tree's displaced item. "Stranded" covers both
    // orderings observed in Chromium: focus already dropped to `<body>`, or still nominally parked
    // on the now-inert item (the drop is deferred past this microtask, but that item can no longer
    // be re-focused or receive input either way).
    if (!exclusionMutation || this.activeId == null) return;
    if (displaced == null || displaced !== this.lastFocusedNodeId) return;
    const ownerDocument = this.ownerDocument;
    const active = deepActiveElementIn(ownerDocument);
    const strandedOnDisplaced =
      active?.nodeType === 1 &&
      active.localName === tag('tree-item') &&
      (active as LyraTreeItem).nodeId === displaced &&
      composedContains(this, active);
    if (active !== null && active !== ownerDocument.body && !strandedOnDisplaced) return;
    this.pendingFocusId = this.activeId;
  }

  /** Remembers which item last held real focus -- see `resolveActiveFromDom()`'s focus repair --
   *  and makes it the roving target, so focus moved by script (`revealPath()`, a host's own
   *  `.focus()`) and the tab stop and arrow-key origin never disagree. */
  /** Whether this is the nearest `<lr-tree>` on the event's composed path. */
  private ownsEvent(e: Event): boolean {
    const treeTag = tag('tree');
    const owner = e.composedPath().find((target) => (target as Partial<Element>).localName === treeTag);
    return !owner || owner === this;
  }

  private onTreeFocusIn = (e: FocusEvent): void => {
    if (!this.ownsEvent(e)) return;
    const path = e.composedPath();
    const item = path.find(
      (target): target is LyraTreeItem =>
        (target as Partial<Node>).nodeType === 1 &&
        (target as Partial<Element>).localName === tag('tree-item'),
    );
    if (!item) return;
    this.onItemFocus(item);
  };

  private onItemFocus = (element: HTMLElement): void => {
    const item = element as LyraTreeItem;
    if (!this.isNavigable(item)) return;
    this.lastFocusedNodeId = item.nodeId;
    this.setActiveNode(item);
  };

  override requestUpdate(name?: PropertyKey, oldValue?: unknown): void {
    if (name === undefined && this._treeSource !== undefined) this.syncSource(true);
    super.requestUpdate(name, oldValue);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.pointerReorderable || this.treeSource !== undefined) {
      this.pointerOrder.cancel();
      this.pointerOrder.clearClick();
      this.pendingPointerReorder = undefined;
    }
    this.syncSource();
    if (this.treeSource !== undefined) {
      if (!this.sourceMode) {
        this.sourceMode = true; this.childObserver.clear();
        this.pendingFocusId = null; this.pendingReorder = undefined; this.selectionBeforeRefresh = undefined;
        this.syncRequested = false; this.syncGeneration++; this.syncRunning = false; this.syncTask = undefined;
        for (const node of this.nodeElements) if (this.generatedNodes.has(node)) node.remove();
      }
      return;
    }
    if (this.sourceMode) {
      this.sourceMode = false; this.sourceAnnouncement = undefined;
      this.dataSyncPending = true; this.selectionSyncPending = true; this.armChildObserver();
    }
    if (changed.has('maxNodes') && this.hasUpdated && !changed.has('data')) {
      this.data = this.data;
    }
    // The declarative child model owns the hierarchy outright: `data` is ignored (and never
    // reconciled into the light DOM) for as long as any author-written item is present, so the
    // two models can never interleave into one ambiguous tree.
    this.refreshAuthoredItems();
    if (changed.has('data') || changed.has('selection')) this.selectionSyncPending = true;
    if (this.hasAuthoredItems) {
      this.resolveActiveFromDom();
      return;
    }
    if (changed.has('data') || this.dataSyncPending) {
      this.dataSyncPending = false;
      const focused = this.deepFocusedNode();
      const focusedId = focused?.nodeId ?? null;
      this.syncNodes();
      const activeItem = this.activeId ? this.findItem(this.data, this.activeId) : undefined;
      if (
        !this.activeId ||
        !activeItem ||
        activeItem.disabled ||
        !this.isEnabledReachableId(this.data, this.activeId)
      ) {
        this.activeId = this.firstEnabledId(this.data);
      }
      // Two distinct ways a `data` reassignment drops real DOM focus, both of
      // which land it on <body> synchronously (per the DOM spec) before this
      // method returns:
      //   * the focused node was *removed* -- `node.remove()` in `syncNodes()`,
      //     or, for a nested node, its parent's `repeat()` dropping the key;
      //   * the focused node was merely *re-indexed* -- `insertBefore()` here,
      //     or `repeat()` reordering a nested list, both of which are a
      //     remove+insert of an already-connected element.
      // Only the first case has to fall back to the newly-resolved `activeId`;
      // a re-indexed node is still in `data`, so focus goes right back to it.
      this.pendingFocusId =
        focused == null
          ? null
          : focusedId != null && this.findItem(this.data, focusedId)
            ? focusedId
            : this.activeId;
    }
    // `LyraTreeNodeData` has no `inert` field, but a consumer can still mark a *generated* node inert
    // through the DOM. Nothing else re-checks `activeId` against the live elements in this model,
    // so without this the roving `tabindex` would stay parked on a node that refuses focus. Also
    // what clears the flag, so a mutation can never outlive the update it raised.
    if (this.exclusionMutationPending || this.rovingResolvePending) this.resolveActiveFromDom();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (this.treeAccessibleName() === undefined) {
      devWarnOnce(
        'lyra-tree-missing-accessible-name',
        '<lr-tree> has no accessible name: set `label` or a host `aria-label`.'
      );
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.treeSource !== undefined) { this.announceSource(); return; }
    // An update caused by nothing this tree itself tracks (`changed` is empty) and carrying a
    // recorded, purely-attribute mutation batch is exactly a staggered descendant toggle with no
    // other reason to re-walk the whole root set: re-push context only to the root ancestors that
    // batch touched. Any other update -- `activeId`/`data` changing, the first authored-items
    // render, or any other tracked property -- keeps the original, always-correct full walk, since
    // those can change every root's context (identity, selection, set size/position) at once.
    const targeted = changed.size === 0 && this.hasAuthoredItems && this.dirtyConfigureRoots.size > 0;
    const expandIcon = this.iconSource('expand-icon');
    const collapseIcon = this.iconSource('collapse-icon');
    if (targeted) {
      const nodes = this.nodeElements;
      const count = nodes.length;
      const positions = this.dirtyConfigureRoots.size > 1
        ? new Map(nodes.map((node, index) => [node, index]))
        : undefined;
      for (const node of this.dirtyConfigureRoots) {
        const i = positions ? positions.get(node) ?? -1 : nodes.indexOf(node);
        if (i < 0) continue;
        configureTreeItemOwner(node, {
          ...treeItemOwnerContext(node),
          activeId: null,
          activeNodeId: this.readActiveId,
          ancestry: [],
          depth: 0,
          setSize: count,
          posInSet: i + 1,
          selection: this.selection,
          ownsSelection: true,
          expandIcon,
          collapseIcon,
          pointerReorderable: this.pointerReorderable,
          syncOwner: this.requestContextSync,
          focusOwner: this.onItemFocus,
        });
      }
    } else if (changed.has('data') || this.hasAuthoredItems) {
      const nodes = this.nodeElements;
      const count = this.hasAuthoredItems ? nodes.length : this.declaredRootCount;
      nodes.forEach((node, i) => {
        configureTreeItemOwner(node, {
          ...treeItemOwnerContext(node),
          activeId: null,
          activeNodeId: this.readActiveId,
          ancestry: [],
          depth: 0,
          setSize: count,
          posInSet: i + 1,
          selection: this.selection,
          ownsSelection: true,
          expandIcon,
          collapseIcon,
          pointerReorderable: this.pointerReorderable,
          syncOwner: this.requestContextSync,
          focusOwner: this.onItemFocus,
        });
      });
    }
    if (!targeted) this.contextSyncPending = true;
    this.dirtyConfigureRoots.clear();
    this.scheduleTreeSync();
  }

  /** Whether the next tree sync must re-push hierarchy context to every rendered item. Only the
   *  targeted attribute-batch path in `updated()` leaves it unset, since those mutations change no
   *  item's depth, set position, roving target or selection mode. */
  private contextSyncPending = true;
  private bulkExpansions = 0;
  private bulkExpansionGeneration = 0;
  private bulkCollapseGeneration = 0;
  private syncGeneration = 0;
  private syncRequested = false;
  private syncRunning = false;
  private syncTask?: Promise<void>;

  /** Handed to every configured item as `syncOwner`: an item that renders or reveals child rows
   *  (an expansion, including a direct `expanded` write, or a refreshed `item`) asks for a sync. */
  private requestContextSync = (closedBy?: HTMLElement): void => {
    // Passive data changes do not emit a row toggle, but can hide its active descendant.
    if (closedBy) {
      const node = closedBy as LyraTreeItem;
      if (this.activeId !== node.nodeId && this.isNavigable(node) && this.subtreeHasId(node, this.activeId)) {
        this.setActiveNode(node);
      }
    }
    this.contextSyncPending = true;
    this.scheduleTreeSync();
  };

  /** Coalesces the post-update hierarchy pass into one running task. Scheduled from the update
   *  lifecycle itself, so nested items receive their context whether or not anything awaits this
   *  tree's `updateComplete`. */
  private scheduleTreeSync(): void {
    if (this.treeSource !== undefined) return;
    this.syncRequested = true;
    // `expandAll()` runs one sync when it finishes instead of one per expanded branch.
    if (this.syncRunning || this.bulkExpansions > 0) return;
    this.syncRunning = true;
    this.syncTask = this.runTreeSync();
  }

  /**
   * Nested items only render once their ancestor chain has rendered (one pending update per depth
   * level), so this waits for the item cascade (see `cascadeUpdateComplete`), then pushes hierarchy
   * context to every rendered item, re-derives selection, waits for those renders, and finally
   * confirms a pending reorder and restores displaced focus. A `.focus()` call on an item whose
   * `tabindex` has not committed yet is a silent no-op, which is why the refocus comes last.
   */
  private async runTreeSync(): Promise<void> {
    const generation = this.syncGeneration;
    try {
      while (this.syncRequested) {
        this.syncRequested = false;
        await super.getUpdateComplete();
        if (this.treeSource !== undefined || generation !== this.syncGeneration) break;
        await cascadeUpdateComplete(this.nodeElements);
        if (this.treeSource !== undefined || generation !== this.syncGeneration) break;
        const contextsApplied = this.contextSyncPending;
        if (contextsApplied) {
          this.contextSyncPending = false;
          this.applyTreeContext();
        }
        if (this.selectionSyncPending) {
          this.selectionSyncPending = false;
          this.normalizeSelection();
        }
        await cascadeUpdateComplete(this.nodeElements);
        if (this.treeSource !== undefined || generation !== this.syncGeneration) break;
        this.reportRefreshSelectionChange();
        this.confirmPendingReorder();
        this.confirmPointerReorder();
        if (contextsApplied) this.repairExcludedActiveNode();
        this.restorePendingFocus();
      }
    } finally {
      if (generation === this.syncGeneration) this.syncRunning = false;
    }
  }

  /** `data` alone picks the roving target while it reconciles, and it cannot see a generated row the
   *  consumer excluded through the DOM (`inert`, `hidden`, `aria-hidden`). Once the rows have their
   *  contexts, a target that is not a reachable row gives way to the first one that is, or
   *  to none: a row that stayed the target would take the tab stop back on its next render. The
   *  declarative model already resolves against the live elements. */
  private repairExcludedActiveNode(): void {
    if (this.hasAuthoredItems) return;
    const visible = this.visibleNodeElements();
    if (visible.some((node) => node.nodeId === this.activeId)) return;
    this.setActiveNode(visible[0]);
  }

  /** Children changed: re-derive which child model is in play, and (via the requested update)
   *  re-resolve the roving tabindex. Covers author-written items arriving from the HTML parser or
   *  a framework re-render *after* this element first updated -- the case `willUpdate()`'s
   *  synchronous read cannot see -- and the active node being removed, which changes nothing
   *  about `hasAuthoredItems` and so would otherwise schedule no update at all. */
  private onChildrenChanged = (): void => {
    if (this.treeSource !== undefined) return;
    const wasAuthored = this.hasAuthoredItems;
    this.refreshAuthoredItems();
    if (wasAuthored && !this.hasAuthoredItems) this.dataSyncPending = true;
    this.selectionSyncPending = true;
    this.requestUpdate();
  };

  /** `slotchange` sees an assignment change but not a child that never becomes assigned -- a node
   *  moved here still carrying its old parent item's `slot="children"` is exactly that, and
   *  `refreshAuthoredItems()` is what un-strands it. Subtree observation also catches nested
   *  `selected`/`disabled`/`lazy` changes because those affect the tree-owned selection engine;
   *  each item still owns its own child-slot reconciliation. */
  private readonly childObserver = new OwnedMutationObserver(this, records => this.onChildMutations(records));

  /** Climbs from a (possibly deeply nested) `<lr-tree-item>` to whichever `<lr-tree-item>` is a
   *  direct child of this tree -- the same membership `nodeElements`' `:scope >` query recognizes
   *  -- or `null` if `node` is not inside this tree's declarative child model at all. */
  private rootTreeItemAncestor(node: Element): LyraTreeItem | null {
    const itemTag = tag('tree-item');
    let current: Element | null = node;
    while (current && current.parentElement && current.parentElement !== this) {
      current = current.parentElement;
    }
    return current && current.parentElement === this && current.localName === itemTag
      ? (current as LyraTreeItem)
      : null;
  }

  /** The observer's own entry point: it additionally records whether an exclusion toggle was among
   *  the records, which `resolveActiveFromDom()` needs to tell a platform-caused focus loss apart
   *  from any other reason the active item stopped being navigable. A batch made up entirely of
   *  attribute records (no structural `childList` change riding along) also records which root
   *  ancestors it touched, so `updated()` can target just those instead of every root-level
   *  sibling; a mixed batch clears that set and falls back to the full walk, since a structural
   *  change can shift every root's `setSize`/`posInSet`. */
  private onChildMutations = (allRecords: MutationRecord[]): void => {
    // Every observed attribute is boolean except `aria-hidden`, whose state is its "true" value. A
    // write that leaves that state unchanged -- an item re-reflecting the `selected` value this
    // tree's own normalization just settled -- changes nothing, and reacting to it would re-run that
    // normalization indefinitely.
    const records = allRecords.filter((record) => {
      if (record.type !== 'attributes') return true;
      // An attributes record always names its attribute.
      const name = record.attributeName!;
      const target = record.target as Element;
      return name === 'aria-hidden'
        ? isAriaTrue(record.oldValue) !== isAriaTrue(target.getAttribute(name))
        : (record.oldValue !== null) !== target.hasAttribute(name);
    });
    if (records.length === 0) return;
    if (records.some((record) => EXCLUSION_ATTRIBUTES.has(record.attributeName!))) this.exclusionMutationPending = true;
    if (records.every((record) => record.type === 'attributes')) {
      const itemTag = tag('tree-item');
      for (const record of records) {
        const target = record.target;
        // A node-type check rather than instanceof, so a tree adopted into another realm keeps targeting.
        if (target.nodeType !== 1 || (target as Element).localName !== itemTag) continue;
        const root = this.rootTreeItemAncestor(target as Element);
        if (root) this.dirtyConfigureRoots.add(root);
      }
    } else {
      this.dirtyConfigureRoots.clear();
    }
    this.onChildrenChanged();
  };

  override connectedCallback(): void {
    super.connectedCallback();
    this.armChildObserver();
    // The observer is absent while detached, so an exclusion made meanwhile was never reported.
    // Re-derive the roving target once, without the focus repair a live mutation earns.
    if (this.hasUpdated && this.treeSource === undefined) {
      this.rovingResolvePending = true;
      this.requestUpdate();
    }
  }

  private armChildObserver(): void {
    if (!this.isConnected || this.treeSource !== undefined || this.childObserver.active) return;
    this.childObserver.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['selected', 'disabled', 'inert', 'hidden', 'aria-hidden', 'lazy'],
    });
  }

  override disconnectedCallback(): void {
    this.pointerOrder.cancel();
    this.pointerOrder.clearClick();
    this.pendingPointerReorder = undefined;
    super.disconnectedCallback();
    this.sourceAnnouncement = undefined;
    this.bulkExpansionGeneration++;
    this.bulkCollapseGeneration++;
    this.syncGeneration += 1;
    this.syncRequested = false;
    this.syncRunning = false;
    this.syncTask = undefined;
    this.pendingFocusId = null;
    this.selectionBeforeRefresh = undefined;
    this.dirtyConfigureRoots.clear();
    this.pendingReorder = undefined;
    this.activeNode = undefined;
    this.childObserver.clear();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
    this.pointerOrder.cancel();
    this.pointerOrder.clearClick();
    this.provider?.adopted();
    this.childObserver.clear();
  }

  /** By-id reconciliation of top-level items: reuses/reorders existing `<lr-tree-item>` elements and removes ones no longer present in `data`. */
  private syncNodes(): void {
    const expandIcon = this.iconSource('expand-icon');
    const collapseIcon = this.iconSource('collapse-icon');
    const existingById = new Map<string, LyraTreeItem[]>();
    for (const node of this.nodeElements) {
      if (!node.item) continue;
      const matches = existingById.get(node.item.id) ?? [];
      matches.push(node);
      existingById.set(node.item.id, matches);
    }
    let previousSibling: LyraTreeItem | null = null;
    for (let index = 0; index < this.data.length; index++) {
      const item = this.data[index]!;
      const matches = existingById.get(item.id);
      let node = matches?.shift();
      if (!node) {
        node = this.ownerDocument.createElement(tag('tree-item')) as LyraTreeItem;
        this.generatedNodes.add(node);
      }
      node.item = item;
      configureTreeItemOwner(node, {
        ...treeItemOwnerContext(node),
        ancestry: [],
        depth: 0,
        setSize: this.declaredRootCount,
        posInSet: index + 1,
        selection: this.selection,
        ownsSelection: true,
        dataExpansion: this.dataExpansion,
        expansionVisible: true,
        expandIcon,
        collapseIcon,
        pointerReorderable: this.pointerReorderable,
        syncOwner: this.requestContextSync,
        focusOwner: this.onItemFocus,
      });
      const targetPosition: Element | null = previousSibling
        ? previousSibling.nextElementSibling
        : this.firstElementChild;
      if (targetPosition !== node) this.insertBefore(node, targetPosition);
      previousSibling = node;
    }
    for (const nodes of existingById.values()) for (const node of nodes) node.remove();
  }

  private focusNode(node: LyraTreeItem | undefined): void {
    if (!node) return;
    // `nodeId` resolves in both child models: `item.id` when the tree is data-driven, and the
    // node's own generated id when it was written declaratively (where the markup carries none).
    this.setActiveNode(node);
    node.focus();
  }

  /**
   * A mouse click always lands directly on the node it interacts with --
   * `select()`/`expand()`/`collapse()` all emit their own node's id --
   * independent of whatever `activeId` currently holds. Sync `activeId` to
   * that id here so a click always becomes the tree's new roving-tabindex
   * target: this keeps it aligned with real DOM focus, keeps the next
   * arrow-key press relative to the item the user just clicked (rather than
   * a stale `activeId`), and keeps `activeId` valid when a click collapses
   * an ancestor of the previously-active node -- the collapsed node's own
   * id (always still visible, since collapsing never removes a node's own
   * top-level or already-rendered self) replaces the now-hidden descendant's
   * id, so at least one node keeps a roving tabindex of 0. Keyboard-driven
   * toggles/selects always target the already-active node, so this is a
   * same-value, no-op assignment for them.
   */
  private onNodeActivate = (e: Event): void => {
    const node = this.eventNode(e);
    if (!node || node.isDisabled) return;
    this.selectionSyncPending = true;
    if (this.bulkExpansions > 0) this.syncRequested = true;
    else this.requestUpdate();
    // A toggle the user made on a row (pointer or keyboard) keeps focus on that row, so it becomes
    // the roving target. A programmatic `expand()`/`collapse()` (`expandAll()`, `revealPath()`)
    // moves it only when collapsing just hid the current roving target.
    // A row excluded through the DOM (`aria-hidden`, ...) can be toggled but never holds the tab stop.
    const expanded = (e as CustomEvent<{ expanded?: boolean }>).detail?.expanded === true;
    if (
      this.isNavigable(node) &&
      (this.focusIsWithin(node) ||
        (!expanded && this.activeId !== node.nodeId && this.subtreeHasId(node, this.activeId)))
    ) {
      this.setActiveNode(node);
    }
  };

  /** Whether an item below `root` carries `id` -- the walk is bounded by that subtree, so
   *  collapsing every branch (`collapseAll()`) stays linear overall. */
  private subtreeHasId(root: LyraTreeItem, id: string | null): boolean {
    if (id == null) return false;
    const stack = this.childrenOf(root).map(item => ({item, depth: treeItemOwnerContext(root).depth + 1}));
    for (let visited = 0; stack.length > 0 && visited < this.nodeWalkLimit; visited++) {
      const {item, depth} = stack.pop()!;
      if (depth > TREE_MAX_RENDER_DEPTH) continue;
      if (item.nodeId === id) return true;
      if (depth < TREE_MAX_RENDER_DEPTH) stack.push(...this.childrenOf(item).map(child => ({item: child, depth: depth + 1})));
    }
    return false;
  }

  /** Whether real focus is on `node` or inside it (a focusable element in its label). */
  private focusIsWithin(node: LyraTreeItem): boolean {
    for (let current = deepActiveElementIn(this.ownerDocument); current; current = composedParentElement(current)) {
      if (current === node) return true;
      if (current === this) return false;
    }
    return false;
  }

  /** The item that emitted a node event. Its composed path starts at that item, so no walk over
   *  the whole hierarchy is needed; an item of a tree nested inside one of this tree's rows is
   *  never mistaken for this tree's own. A synthetic event dispatched elsewhere falls back to the
   *  detail's `nodeId`. */
  private eventNode(e: Event): LyraTreeItem | undefined {
    const path = e.composedPath();
    const origin = path[0] as Partial<Element> | undefined;
    if (origin?.nodeType === 1 && origin.localName === tag('tree-item')) {
      const treeTag = tag('tree');
      for (const target of path) {
        if (target === this) return origin as LyraTreeItem;
        if ((target as Partial<Element>).localName === treeTag) return undefined;
      }
      return undefined;
    }
    const id = (e as CustomEvent<{ nodeId?: string }>).detail?.nodeId;
    return this.allNodeElements().find((candidate) => candidate.nodeId === id);
  }

  private onNodeSelect = (event: Event): void => {
    const node = this.eventNode(event);
    if (!node || node.isDisabled) return;
    if (this.isNavigable(node)) this.setActiveNode(node);
    if (!this.updateSelectionFrom(node)) return;
    this.emit('lr-selection-change', Object.freeze({ selection: this.selectedItems }));
  };

  /**
   * Waits for this tree's own update, any hierarchy sync it scheduled (see `runTreeSync()`), and
   * the item cascade, so `await tree.updateComplete` still means every reachable item has its
   * context, selection state, and restored focus. It performs no work itself.
   */
  protected override async getUpdateComplete(): Promise<boolean> {
    let result = await this.sourceRuntime.settled(() => super.getUpdateComplete());
    if (this.treeSource !== undefined) return result;
    while (this.syncRunning || this.isUpdatePending) {
      if (this.syncRunning) await this.syncTask;
      result = await this.sourceRuntime.settled(() => super.getUpdateComplete());
    }
    if (this.treeSource === undefined) await cascadeUpdateComplete(this.nodeElements);
    return result;
  }

  /** Emits `lr-selection-change` when a `data` refresh changed the self-managed selection. */
  private reportRefreshSelectionChange(): void {
    const before = this.selectionBeforeRefresh;
    if (before === undefined || this.isUpdatePending) return;
    this.selectionBeforeRefresh = undefined;
    const selection = this.selectedItems;
    if (selection.length === before.length && selection.every((item, index) => item.nodeId === before[index])) {
      return;
    }
    this.emit('lr-selection-change', Object.freeze({ selection }));
  }

  /** Refocuses the node a `data` reassignment, inert mutation or `collapseAll()` displaced.
   *  Searched across the *visible* walk, not just `nodeElements`, so a nested node that was only
   *  re-indexed gets focus back where it was rather than having it pulled up to its top-level
   *  ancestor. A node whose ancestor collapsed in the same update is no longer visible (and has
   *  no committed `tabindex`), so fall back to the roving target. */
  private restorePendingFocus(): void {
    if (this.pendingFocusId == null) return;
    const id = this.pendingFocusId;
    this.pendingFocusId = null;
    const visible = this.visibleNodeElements();
    (visible.find((n) => n.nodeId === id) ?? visible.find((n) => n.nodeId === this.activeId))?.focus();
  }

  /**
   * Emit a sibling-scoped reorder *request* for `node`, `delta` slots later
   * (`+1`) or earlier (`-1`) among its own parent's children.
   *
   * Deliberately constrained to one sibling list. Ctrl+ArrowDown on the last
   * child of a subtree is otherwise ambiguous -- the visually next row is a
   * top-level uncle, so "move down" could mean either "swap with the next
   * sibling" (there is none) or "reparent up a level". Reparenting is a
   * structural edit, not a reorder, and there is no keyboard affordance that
   * distinguishes the two, so a request that would leave the sibling list is
   * simply not made: no event, no announcement, focus stays put -- exactly
   * like a plain ArrowDown on the last visible row.
   */
  private requestReorder(node: LyraTreeItem, delta: 1 | -1): void {
    const id = node.nodeId;
    const found = this.findRenderedSiblings(node);
    if (!found) return;
    const { parent, siblings, index } = found;
    const total = siblings.length;
    const toIndex = index + delta;
    if (toIndex < 0 || toIndex >= total) return;
    this.pendingReorder = {
      node,
      parent,
      originalSiblings: [...siblings],
      targetSibling: siblings[toIndex]!,
      fromIndex: index,
      toIndex,
    };
    this.emit('lr-reorder', {
      nodeId: id,
      parentNodeId: parent?.nodeId ?? null,
      fromIndex: index,
      toIndex,
    });
  }

  /** Announce only after the rendered sibling order proves that the host accepted the request.
   * Unrelated updates retain the request; a divergent sibling change rejects and clears it. */
  private confirmPendingReorder(): void {
    const pending = this.pendingReorder;
    if (!pending) return;
    const found = this.findRenderedSiblings(pending.node);
    if (!found) {
      this.pendingReorder = undefined;
      return;
    }
    const orderChanged =
      found.siblings.length !== pending.originalSiblings.length ||
      found.siblings.some((node, index) => node !== pending.originalSiblings[index]);
    if (!orderChanged) return;

    this.pendingReorder = undefined;
    if (
      found.parent !== pending.parent ||
      found.index !== pending.toIndex ||
      found.siblings[pending.fromIndex] !== pending.targetSibling
    ) {
      return;
    }
    this.liveRegion?.announce(
      this.localize('treeNodeMoved', undefined, {
        label: pending.node.nodeLabel,
        index: this.formatLocaleNumber(found.index + 1),
        total: this.formatLocaleNumber(found.siblings.length),
      }),
      // A discrete, user-initiated action: never coalesce it behind the
      // announcer's throttle window the way streaming status text is.
      { force: true },
    );
  }

  private pointerSiblingIds(parentId: string | null, nodes: readonly LyraTreeItem[]): string[] {
    if (parentId === null) return this.nodeElements.map(node => node.nodeId);
    return nodes.find(node => node.nodeId === parentId)?.childItems().map(node => node.nodeId) ?? [];
  }

  private confirmPointerReorder(): void {
    const request = this.pendingPointerReorder;
    if (!request) return;
    const pending = request.detail;
    const nodes = this.visibleNodeElements();
    const node = nodes.find(item => item.nodeId === pending.nodeId);
    const anchor = nodes.find(item => item.nodeId === pending.targetNodeId);
    const location = node && this.findRenderedSiblings(node);
    if (!node || !anchor || !location) {
      this.pendingPointerReorder = undefined;
      return;
    }
    const parentId = location.parent?.nodeId ?? null;
    const source = this.pointerSiblingIds(pending.fromParentNodeId, nodes);
    const sameParent = pending.fromParentNodeId === pending.toParentNodeId;
    const target = sameParent ? source : this.pointerSiblingIds(pending.toParentNodeId, nodes);
    const sameOrder = (left: readonly string[], right: readonly string[]): boolean =>
      left.length === right.length && left.every((id, index) => right[index] === id);
    if (sameOrder(source, request.sourceOrder) && sameOrder(target, request.targetOrder)) return;
    this.pendingPointerReorder = undefined;
    const removed = request.sourceOrder.filter(id => id !== pending.nodeId);
    const expected = [...(sameParent ? removed : request.targetOrder)];
    expected.splice(pending.toIndex, 0, pending.nodeId);
    if (!sameOrder(target, expected) || (!sameParent && !sameOrder(source, removed))) return;
    const anchorIndex = location.index + (pending.position === 'before' ? 1 : -1);
    if (parentId !== pending.toParentNodeId || location.index !== pending.toIndex ||
        location.siblings[anchorIndex] !== anchor) return;
    this.liveRegion?.announce(this.localize('treeNodeMoved', undefined, {
      label: node.nodeLabel, index: this.formatLocaleNumber(location.index + 1), total: this.formatLocaleNumber(location.siblings.length),
    }), { force: true });
  }

  /** The host's own name (an explicit empty one is the documented opt-out), else the trimmed
   *  `label`. A supplied but whitespace-only host `aria-label` or `label` uses the localized name. */
  private treeAccessibleName(): string | undefined {
    const authored = hostAriaLabel(this);
    if (authored === '') return '';
    const name = resolveAccessibleName(this, this.label);
    if (name || !(authored || this.label || this.hasAttribute('aria-label'))) return name;
    return this.localize('treeDefaultLabel');
  }

  private onTreeKeyDown = (e: KeyboardEvent): void => {
    // A tree nested inside one of this tree's rows owns every key pressed inside it, including the
    // ones it leaves unhandled; only the nearest tree on the composed path may act.
    if (!this.ownsEvent(e)) return;
    // A control inside an item's label owns its own keys; the item host itself is the boundary.
    const itemTag = tag('tree-item');
    if (fromInteractiveDescendant(e, (target) => (target as Partial<Element>).localName === itemTag)) return;
    if (e.altKey || isHandledOrComposingKey(e)) return;
    const visible = this.visibleNodeElements();
    if (visible.length === 0) return;
    // `nodeId` resolves in both child models -- see `focusNode()`.
    // A roving target that is not visible acts from the first visible row, consistently for every key.
    const foundIndex = visible.findIndex((n) => n.nodeId === this.activeId);
    const currentIndex = foundIndex >= 0 ? foundIndex : 0;
    const current = visible[currentIndex]!; // visible is non-empty (checked above)
    // Ctrl/Cmd+ArrowUp/ArrowDown reorders instead of navigating, matching
    // <lr-dashboard-grid>'s `cells-draggable` keyboard move. ArrowUp/ArrowDown
    // are not direction-sensitive, so this branch is deliberately *not*
    // RTL-swapped: "down" always means later in the sibling list.
    if (this.reorderable && (e.ctrlKey || e.metaKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      this.requestReorder(current, e.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    // Expand/step-in and collapse/step-out are physical-direction actions --
    // swap which arrow key does which in RTL, matching split.ts/time-range.ts.
    const rtl = this.effectiveDirection === 'rtl';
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
      this.focusNode(visible[moved]);
      return;
    }

    switch (e.key) {
      case expandKey:
        e.preventDefault();
        if (!current.hasChildren) break;
        if (!current.expanded) {
          current.expand(); // focus stays put; a 2nd press steps into the first child
        } else {
          const child = visible[currentIndex + 1];
          if (
            child &&
            treeItemOwnerContext(child).depth > treeItemOwnerContext(current).depth
          ) {
            this.focusNode(child);
          }
        }
        break;
      case collapseKey:
        e.preventDefault();
        if (current.hasChildren && current.expanded) {
          current.collapse();
        } else {
          for (let i = currentIndex - 1; i >= 0; i--) {
            const sibling = visible[i];
            if (
              sibling &&
              treeItemOwnerContext(sibling).depth < treeItemOwnerContext(current).depth
            ) {
              this.focusNode(sibling);
              break;
            }
          }
        }
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (!isRepeatedActivationKey(e)) current.select();
        break;
      default:
        return;
    }
  };

  /**
   * Expand every node in the tree, recursively. Resolves once every
   * descendant has actually finished expanding (not just had `expanded` set)
   * -- callers that immediately read `visibleNodeElements()`-derived state
   * (or call `collapseAll()` right after) should `await` this instead of
   * firing it and moving on.
   *
   * Guarded on `n.hasChildren`, matching `expand()`'s own invariant -- a leaf
   * node's `expanded` must never be set to `true`, since `collapse()` (and
   * this method's own counterpart, `collapseAll()`) refuse to act on a node
   * that's `!hasChildren`, which would otherwise leave the leaf permanently
   * stuck with a reflected `expanded` attribute nothing can clear.
   *
   * Goes through each node's own `expand()` (rather than assigning `expanded`
   * directly) so a not-yet-loaded `lazy` node is routed through
   * `beginLazyLoad()` exactly as a click would -- `expand()` is the only code
   * path that emits `lr-lazy-load` and waits for children, so assigning
   * `expanded` directly here left a lazy node visually expanded with its
   * content never actually requested. It also keeps `expandAll()`'s
   * `lr-expand`/`lr-node-toggle` emits consistent with `collapseAll()`'s own
   * `collapse()` calls below. A lazy node whose children have not arrived yet
   * has none to recurse into, so `childrenOf(n)` naturally stops the walk
   * there without this method ever waiting on the external response.
   */
  async expandAll(): Promise<void> {
    if (this.treeSource !== undefined) return;
    const generation = this.bulkExpansionGeneration;
    this.bulkCollapseGeneration++;
    const changed = new Set<string>();
    let level = this.nodeElements.map(node => ({node, depth: 0}));
    const seen = new Set<LyraTreeItem>();
    const systemReduced = preferenceMediaMatches(this.ownerDocument.defaultView, '(prefers-reduced-motion: reduce)');
    this.bulkExpansions += 1;
    try {
      while (level.length > 0 && seen.size < this.nodeWalkLimit && generation === this.bulkExpansionGeneration) {
        const current: typeof level = [];
        for (const entry of level) {
          const {node} = entry;
          if (generation !== this.bulkExpansionGeneration) break;
          if (!node.isConnected || seen.has(node) || seen.size >= this.nodeWalkLimit) continue;
          seen.add(node);
          current.push(entry);
          if (node.isDisabled) node.expanded = false;
          else if (node.hasChildren) {
            const reduced = systemReduced || inheritedPreference(node, 'data-lr-motion', 'reduce') === 'reduce';
            const wasExpanded = node.expanded;
            withTreeItemMotionPreference(node, reduced, () => node.expand());
            if (!wasExpanded && node.expanded) changed.add(node.nodeId);
          }
        }
        await Promise.all(current.map(({node}) => node.updateComplete));
        level = [];
        for (const {node, depth} of current) {
          if (depth < TREE_MAX_RENDER_DEPTH)
            level.push(...this.childrenOf(node).map(child => ({node: child, depth: depth + 1})));
        }
      }
    } finally {
      this.bulkExpansions -= 1;
    }
    if (this.bulkExpansions === 0 && this.syncRequested) this.scheduleTreeSync();
    await this.updateComplete;
    if (generation === this.bulkExpansionGeneration) this.emitBulkToggle(true, changed);
  }

  /**
   * Collapse every node in the tree, recursively. Goes through each node's
   * own `collapse()` (rather than assigning `expanded` directly) so its
   * `lr-node-toggle` emit reaches `onNodeActivate` -- that keeps `activeId`
   * re-synced to a node that's still visible after collapsing, even when the
   * roving-tabindex target was a nested descendant whose ancestor's
   * `role="group"` is about to disappear.
   */
  async collapseAll(): Promise<void> {
    if (this.treeSource !== undefined) return;
    this.bulkExpansionGeneration++;
    const priorCollapse = this.bulkCollapseGeneration;
    const changed = new Set<string>();
    const focused = this.deepFocusedNode();
    const topLevel = this.nodeElements;
    const nodes = this.allNodeElements();
    if (!this.hasAuthoredItems) {
      // Count mounted rows from their committed disclosure; a new data value can arrive before
      // its lazy row accepts the response. Count the data state only for rows without an element.
      const mounted = new Set<LyraTreeNodeData>();
      for (const node of nodes) if (node.item) mounted.add(node.item);
      this.dataExpansion.closeAll(changed, mounted);
    }
    this.bulkExpansions += 1;
    try {
      for (let index = nodes.length - 1; index >= 0; index--) {
        if (this.treeSource !== undefined) return;
        const node = nodes[index]!;
        if (node.isDisabled) node.expanded = false;
        else {
          const counted = node.expanded && node.hasChildren;
          node.collapse();
          if (counted && !node.expanded) changed.add(node.nodeId);
        }
      }
    } finally {
      this.bulkExpansions -= 1;
    }
    if (this.bulkExpansions === 0 && this.syncRequested) this.scheduleTreeSync();
    // Mounted top-level rows answer in both models, so a row excluded through the DOM (`inert`,
    // `hidden`, `aria-hidden`) never becomes the tab stop; data answers only before rows mount.
    const mountedTopLevel = this.hasAuthoredItems || topLevel.length > 0;
    const activeTopLevel = mountedTopLevel
      ? topLevel.some((node) => this.isNavigable(node) && node.nodeId === this.activeId)
      : this.data.some((item) => !item.disabled && item.id === this.activeId);
    if (!activeTopLevel) {
      // Patch the tab stop directly: when no branch toggles, nothing else re-renders the rows.
      const fallback = topLevel.find((node) => this.isNavigable(node));
      if (fallback) this.setActiveNode(fallback);
      else this.activeId = mountedTopLevel ? null : this.firstEnabledId(this.data);
    }
    if (focused) {
      this.pendingFocusId = this.activeId;
      this.scheduleTreeSync();
    }
    // A repeated no-op collapse should not erase the first effective report.
    const generation = changed.size && priorCollapse === this.bulkCollapseGeneration
      ? ++this.bulkCollapseGeneration
      : undefined;
    // Resolve after the hierarchy sync has restored any displaced focus, as `expandAll()` does.
    await this.updateComplete;
    if (generation === this.bulkCollapseGeneration && this.isConnected && this.treeSource === undefined) {
      this.emitBulkToggle(false, changed);
    }
  }

  private emitBulkToggle(expanded: boolean, changed: ReadonlySet<string>): void {
    if (changed.size > 0) {
      this.emit('lr-bulk-toggle', Object.freeze({ expanded, nodeIds: Object.freeze([...changed]) }));
    }
  }

  override render(): TemplateResult {
    if (this.treeSource !== undefined) {
      const control = this.hierarchy;
      return control ? this.sourceRuntime.runtime!.view.hierarchySourceView(control, {
        label: this.treeAccessibleName() ?? '', rtl: () => this.effectiveDirection === 'rtl', multiple: this.selection === 'multiple' || this.selection === 'leaf-multiple',
        loading: this.localize('loading'), error: this.localize('treeSourceError'), empty: this.localize('noData'),
        retry: this.localize('retry'), expand: this.localize('expand'), collapse: this.localize('collapse'), summary: this.sourceSummary(),
        name: value => normalizeLabel(value.accessibleLabel) ?? ([value.label, value.description,
          ...(value.badges ?? []).map(badge => badge.label?.trim() ? badge.label : badge.text),
        ].filter(text => text?.trim()).join(' ') || value.id),
        content: value => html`${value.icon ?? nothing}${value.label}${value.description ? html` <span>${value.description}</span>` : nothing}${value.badges?.map(badge => html` <span role=${badge.label?.trim() ? 'img' : nothing} aria-label=${badge.label?.trim() ? badge.label : nothing}>${badge.text}</span>`)}`,
        select: (row: LyraHierarchyRow<LyraTreeNodeData>) => { if ((this.selection === 'leaf' || this.selection === 'leaf-multiple') && row.childCount > 0) return;
          const multiple = this.selection === 'multiple' || this.selection === 'leaf-multiple';
          void control.project({ type: 'select', key: row.key, selected: multiple ? !row.selected : true,
            scope: multiple && row.childCount > 0 ? 'subtree' : 'item' }, true, row); },
      }) : html``;
    }

    return html`
      <div
        part="base tree"
        role="tree"
        aria-label=${this.treeAccessibleName() ?? nothing}
        aria-multiselectable=${String(this.selection === 'multiple' || this.selection === 'leaf-multiple')}
        @pointerdown=${this.pointerOrder.start}
        @focusin=${this.onTreeFocusIn}
        @keydown=${this.onTreeKeyDown}
        @lr-node-toggle=${this.onNodeActivate}
        @lr-node-select=${this.onNodeSelect}
      >
        ${this.data.length === 0 && !this.hasAuthoredItems
          ? html`<lr-empty part="empty" heading=${this.localize('noData')}></lr-empty>`
          : nothing}
        <slot @slotchange=${this.onChildrenChanged}></slot>
        ${this.pointerReorderable ? html`<span part="drop-indicator" aria-hidden="true" hidden></span>` : nothing}
        <slot name="expand-icon" hidden @slotchange=${this.onChildrenChanged}></slot>
        <slot name="collapse-icon" hidden @slotchange=${this.onChildrenChanged}></slot>
      </div>
      ${this._limitReached
        ? html`<div part="limit">${this.localize('treeLimit', undefined, {
            count: this.formatLocaleNumber(this.effectiveMaxNodes),
          })}</div>`
        : nothing}
      ${this.reorderable || this.pointerReorderable ? html`<lr-live-region></lr-live-region>` : nothing}
    `;
  }
}


declare global {
  interface HTMLElementTagNameMap {
    'lr-tree': LyraTree;
  }

}
