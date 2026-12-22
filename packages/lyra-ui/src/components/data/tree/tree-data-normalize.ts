import { isObjectLike, isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { getOwnDataDescriptor, ownDataDescriptorValue, readOwnArrayLength, readOwnDataValue, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';
import type { TreeBadge, LyraTreeNodeData } from './tree-types.js';
import { TREE_MAX_RENDER_DEPTH, TREE_MAX_RENDER_NODES } from './tree-types.js';

// Copies authored tree data into bounded, detached nodes and compares them.

const TREE_BADGE_LIMIT = 100;

const TREE_MAX_INSPECTED_POSITIONS = 10_000;

export const EMPTY_TREE_DATA = Object.freeze([]) as readonly LyraTreeNodeData[];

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

export function normalizeBadges(value: unknown): { badges?: readonly TreeBadge[]; truncated: boolean } {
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

/** Whether a decorative icon can be rendered without running hostile reflection. Descriptor
 *  reflection throws for a revoked proxy (or a throwing trap), and an accessor-backed Lit template
 *  marker would run caller code; either would throw inside every later comparison and render. */
export function isSafeIcon(value: unknown): boolean {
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

export function normalizeTreeData(input: unknown, previous: readonly LyraTreeNodeData[] = EMPTY_TREE_DATA, limit = TREE_MAX_RENDER_NODES): {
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
