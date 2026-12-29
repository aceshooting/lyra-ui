import { getSegmenter } from '../../../internal/intl-cache.js';
import { foldCase } from '../../../internal/search-haystack.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';

/** Layout orientation of `<lr-org-chart>`: top-down (`'vertical'`) or inline-start-to-end (`'horizontal'`). */
export type LyraOrgChartOrientation = LyraOrientation;

/** Reporting placement role for an org-chart node. */
export type LyraOrgChartNodeRole = 'member' | 'assistant';

/** Presence or role availability status rendered on a person/role card. */
export type LyraOrgChartNodeStatus = 'active' | 'away' | 'busy' | 'offline' | 'open';

/** Input node record for `<lr-org-chart>`. Supports both nested `children` and flat `parentId` structures. */
export interface LyraOrgChartNode {
  /** Stable unique identifier for this person or role. */
  readonly id: string;
  /** Primary display name (person or position). */
  readonly name: string;
  /** Optional job title or role subtitle. */
  readonly title?: string;
  /** Optional department, team, or business unit. */
  readonly department?: string;
  /** Optional avatar image URL (validated before rendering). */
  readonly avatar?: string;
  /** Optional explicit initials shown when `avatar` is absent or fails to load. */
  readonly initials?: string;
  /** Optional status indicator token. */
  readonly status?: LyraOrgChartNodeStatus;
  /** Optional custom status text overriding the localized label for `status`. */
  readonly statusLabel?: string;
  /** Optional compact badge label (for example location, level, or team tag). */
  readonly badge?: string;
  /** Node placement role: `'member'` (default) or `'assistant'` (branch shoulder off the manager's stem). */
  readonly role?: LyraOrgChartNodeRole;
  /** Parent identifier for flat-array input. Ignored when nested inside a parent's `children`. */
  readonly parentId?: string | null;
  /** Nested direct reports (may include both regular reports and assistants). */
  readonly children?: readonly LyraOrgChartNode[];
  /** Optional secondary/dotted-line manager ids rendered as dashed orthogonal connectors. */
  readonly secondaryManagerIds?: readonly string[];
  /** Marks the card non-interactive (skipped by roving tabindex and selection). */
  readonly disabled?: boolean;
  /** Starts this branch collapsed when not overridden by `collapsedKeys`. */
  readonly collapsed?: boolean;
  /** Optional accessible name override for the node's `role="treeitem"`. */
  readonly accessibleLabel?: string;
  /** Arbitrary caller payload retained by reference. */
  readonly data?: unknown;
}

/** Explicit dotted-line reporting link between two nodes. */
export interface LyraOrgChartDottedLink {
  /** Secondary manager node id. */
  readonly from: string;
  /** Reporting node id. */
  readonly to: string;
  /** Optional descriptive label for this reporting relationship. */
  readonly label?: string;
}

/** Context handed to `renderNode` for customizing a node card's visual body. */
export interface LyraOrgChartRenderContext {
  readonly key: string;
  readonly depth: number;
  readonly selected: boolean;
  readonly expanded: boolean;
  readonly hasChildren: boolean;
  readonly descendantCount: number;
  readonly directReportCount: number;
  readonly isAssistant: boolean;
  readonly matched: boolean;
  readonly dimmed: boolean;
  readonly disabled: boolean;
  readonly orientation: LyraOrgChartOrientation;
  readonly toggle: () => void;
  readonly select: () => void;
}

/** Custom renderer callback for `<lr-org-chart>` node cards. */
export type LyraOrgChartNodeRenderer = (
  node: LyraOrgChartNode,
  context: LyraOrgChartRenderContext,
) => unknown;

/** Event detail for `lr-select`. */
export interface LyraOrgChartSelectDetail {
  readonly key: string;
  readonly node: LyraOrgChartNode;
}

/** Event detail for `lr-toggle`. */
export interface LyraOrgChartToggleDetail {
  readonly key: string;
  readonly expanded: boolean;
  readonly node: LyraOrgChartNode;
}

/** Event detail for `lr-zoom-change`. */
export interface LyraOrgChartZoomDetail {
  readonly zoom: number;
}

/** Event detail for `lr-search-change`. */
export interface LyraOrgChartSearchDetail {
  readonly query: string;
  readonly matchCount: number;
}

/** Typed event map for `<lr-org-chart>`. */
export interface LyraOrgChartEventMap {
  'lr-select': CustomEvent<LyraOrgChartSelectDetail>;
  'lr-toggle': CustomEvent<LyraOrgChartToggleDetail>;
  'lr-zoom-change': CustomEvent<LyraOrgChartZoomDetail>;
  'lr-search-change': CustomEvent<LyraOrgChartSearchDetail>;
}

/** Normalized node entry produced from caller input. */
export interface OrgChartEntry {
  readonly id: string;
  readonly node: LyraOrgChartNode;
  readonly name: string;
  readonly title: string;
  readonly department: string;
  readonly avatar: string;
  readonly initials: string;
  readonly status?: LyraOrgChartNodeStatus;
  readonly statusLabel: string;
  readonly badge: string;
  readonly isAssistant: boolean;
  readonly disabled: boolean;
  readonly collapsedDefault: boolean;
  readonly accessibleLabel: string;
  readonly parentId: string | null;
  readonly depth: number;
  readonly posInSet: number;
  readonly setSize: number;
  readonly children: readonly OrgChartEntry[];
  readonly assistants: readonly OrgChartEntry[];
  readonly reports: readonly OrgChartEntry[];
  readonly descendantCount: number;
  readonly directReportCount: number;
  readonly searchText: string;
}

/** Normalized dotted-line edge between two admitted nodes. */
interface OrgChartDottedEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly label: string;
}

/** Manager of a dotted-line edge as announced on the reporting card. */
interface OrgChartDottedManager {
  readonly name: string;
  readonly label: string;
}

/** Complete immutable normalized org-chart hierarchy. */
export interface OrgChartModel {
  readonly roots: readonly OrgChartEntry[];
  readonly byId: ReadonlyMap<string, OrgChartEntry>;
  readonly ordered: readonly OrgChartEntry[];
  readonly dottedEdges: readonly OrgChartDottedEdge[];
  readonly dottedManagersByTarget: ReadonlyMap<string, readonly OrgChartDottedManager[]>;
  readonly sourceCount: number;
  readonly truncated: boolean;
  readonly limitReached: boolean;
}

/** Keyboard navigation resolution result for the org-chart tree. */
export type OrgChartTreeKeyAction =
  | { readonly type: 'focus'; readonly id: string }
  | { readonly type: 'expand'; readonly id: string }
  | { readonly type: 'collapse'; readonly id: string }
  | { readonly type: 'expand-siblings'; readonly ids: readonly string[] }
  | { readonly type: 'select'; readonly id: string };

const VALID_STATUSES: ReadonlySet<string> = new Set<LyraOrgChartNodeStatus>([
  'active',
  'away',
  'busy',
  'offline',
  'open',
]);

const MAX_SCAN_CANDIDATES = 50_000;

const EMPTY_ORG_CHART_MODEL: OrgChartModel = Object.freeze({
  roots: Object.freeze([]),
  byId: new Map<string, OrgChartEntry>(),
  ordered: Object.freeze([]),
  dottedEdges: Object.freeze([]),
  dottedManagersByTarget: new Map<string, readonly OrgChartDottedManager[]>(),
  sourceCount: 0,
  truncated: false,
  limitReached: false,
});

function trimString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** The first `count` characters as a reader counts them, so no emoji or rare letter is cut in half. */
function leadingCharacters(text: string, count: number): string {
  let result = '';
  for (const { segment } of getSegmenter(undefined, { granularity: 'grapheme' }).segment(text)) {
    if (count-- <= 0) break;
    result += segment;
  }
  return result;
}

/** @internal Derives up to two uppercase initials from a display name, or uses an explicit override. */
export function deriveInitials(name: string, explicit?: string): string {
  const override = trimString(explicit);
  if (override) return leadingCharacters(override, 3).toUpperCase();
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return leadingCharacters(words[0]!, 2).toUpperCase();
  return `${leadingCharacters(words[0]!, 1)}${leadingCharacters(words[words.length - 1]!, 1)}`.toUpperCase();
}

interface RawCandidate {
  readonly id: string;
  readonly node: LyraOrgChartNode;
  readonly name: string;
  readonly title: string;
  readonly department: string;
  readonly avatar: string;
  readonly initials: string;
  readonly status?: LyraOrgChartNodeStatus;
  readonly statusLabel: string;
  readonly badge: string;
  readonly isAssistant: boolean;
  readonly disabled: boolean;
  readonly collapsedDefault: boolean;
  readonly accessibleLabel: string;
  parentId: string | null;
  readonly secondaryManagerIds: readonly string[];
}

/** Normalizes nested or flat org-chart input, breaking cycles and enforcing node/depth bounds. */
export function normalizeOrgChartModel(
  rawNodes: readonly unknown[] | undefined | null,
  rawDottedLinks: readonly unknown[] | undefined | null,
  maxNodes: number,
  maxDepth: number,
  maxScan = MAX_SCAN_CANDIDATES,
): OrgChartModel {
  if (!Array.isArray(rawNodes) || rawNodes.length === 0) return EMPTY_ORG_CHART_MODEL;

  const candidates: RawCandidate[] = [];
  const byCandidate = new Map<string, RawCandidate>();
  const visitedObjects = new WeakSet<object>();
  let sourceCount = 0;
  let scanned = 0;
  let truncated = false;
  let limitReached = false;

  const collect = (items: readonly unknown[], nestedParentId: string | null): void => {
    for (let i = 0; i < items.length; i += 1) {
      if (scanned >= maxScan) {
        // Count the remaining entries in this list without reading past the scan budget.
        sourceCount += items.length - i;
        limitReached = true;
        truncated = true;
        return;
      }
      scanned += 1;
      const raw = items[i];
      if (!raw || typeof raw !== 'object') {
        truncated = true;
        continue;
      }
      if (visitedObjects.has(raw)) {
        truncated = true;
        continue;
      }
      visitedObjects.add(raw);

      const record = raw as LyraOrgChartNode;
      const id = trimString(record.id);
      if (!id) {
        truncated = true;
        continue;
      }
      if (byCandidate.has(id)) {
        truncated = true;
        continue;
      }
      sourceCount += 1;
      if (candidates.length >= maxNodes) {
        limitReached = true;
        truncated = true;
        continue;
      }

      const name = trimString(record.name) || id;
      const rawStatus = trimString(record.status);
      const status = VALID_STATUSES.has(rawStatus) ? (rawStatus as LyraOrgChartNodeStatus) : undefined;
      const isAssistant = record.role === 'assistant';
      const parentCandidate = nestedParentId ?? (trimString(record.parentId) || null);
      const secondaryManagerIds: string[] = [];
      if (Array.isArray(record.secondaryManagerIds)) {
        for (const mgr of record.secondaryManagerIds) {
          const mgrId = trimString(mgr);
          if (mgrId) secondaryManagerIds.push(mgrId);
        }
      }

      const candidate: RawCandidate = {
        id,
        node: record,
        name,
        title: trimString(record.title),
        department: trimString(record.department),
        avatar: trimString(record.avatar),
        initials: deriveInitials(name, record.initials),
        status,
        statusLabel: trimString(record.statusLabel),
        badge: trimString(record.badge),
        isAssistant,
        disabled: Boolean(record.disabled),
        collapsedDefault: Boolean(record.collapsed),
        accessibleLabel: trimString(record.accessibleLabel),
        parentId: parentCandidate,
        secondaryManagerIds,
      };
      candidates.push(candidate);
      byCandidate.set(id, candidate);

      if (Array.isArray(record.children) && record.children.length > 0) {
        collect(record.children, id);
      }
    }
  };

  collect(rawNodes, null);
  if (candidates.length === 0) {
    return Object.freeze({
      ...EMPTY_ORG_CHART_MODEL,
      sourceCount,
      truncated,
      limitReached,
    });
  }

  // Drop dangling or self-referential parentIds before cycle checks.
  for (const candidate of candidates) {
    if (candidate.parentId === null) continue;
    if (candidate.parentId === candidate.id) {
      candidate.parentId = null;
      truncated = true;
    } else if (!byCandidate.has(candidate.parentId)) {
      candidate.parentId = null;
    }
  }

  // Break any remaining parentId cycles deterministically so every node reaches a root.
  const state = new Map<string, 1 | 2>();
  for (const start of candidates) {
    if (state.get(start.id) === 2) continue;
    const chain: RawCandidate[] = [];
    let current: RawCandidate | undefined = start;
    while (current) {
      const currentState = state.get(current.id);
      if (currentState === 2) break;
      if (currentState === 1) {
        // Detach the closing back-edge so the cycle turns into a clean acyclic tree.
        const lastInChain = chain[chain.length - 1]!;
        lastInChain.parentId = null;
        truncated = true;
        break;
      }
      state.set(current.id, 1);
      chain.push(current);
      current = current.parentId ? byCandidate.get(current.parentId) : undefined;
    }
    for (const visited of chain) state.set(visited.id, 2);
  }

  const childrenMap = new Map<string, RawCandidate[]>();
  const rootCandidates: RawCandidate[] = [];
  for (const candidate of candidates) {
    if (candidate.parentId === null) {
      rootCandidates.push(candidate);
    } else {
      let list = childrenMap.get(candidate.parentId);
      if (!list) {
        list = [];
        childrenMap.set(candidate.parentId, list);
      }
      list.push(candidate);
    }
  }

  const byId = new Map<string, OrgChartEntry>();
  const ordered: OrgChartEntry[] = [];

  const buildEntry = (
    candidate: RawCandidate,
    depth: number,
    posInSet: number,
    setSize: number,
  ): OrgChartEntry => {
    const rawChildren = childrenMap.get(candidate.id) ?? [];
    const childAssistantsRaw = rawChildren.filter((child) => child.isAssistant);
    const childReportsRaw = rawChildren.filter((child) => !child.isAssistant);
    const orderedChildrenRaw = [...childAssistantsRaw, ...childReportsRaw];

    const assistants: OrgChartEntry[] = [];
    const reports: OrgChartEntry[] = [];
    const children: OrgChartEntry[] = [];
    let descendantCount = 0;

    if (orderedChildrenRaw.length > 0) {
      if (depth + 1 >= maxDepth) {
        limitReached = true;
        truncated = true;
      } else {
        for (let i = 0; i < orderedChildrenRaw.length; i += 1) {
          const childCandidate = orderedChildrenRaw[i]!;
          const childEntry = buildEntry(childCandidate, depth + 1, i + 1, orderedChildrenRaw.length);
          children.push(childEntry);
          if (childEntry.isAssistant) assistants.push(childEntry);
          else reports.push(childEntry);
          descendantCount += 1 + childEntry.descendantCount;
        }
      }
    }

    const searchText = foldCase([
      candidate.name,
      candidate.title,
      candidate.department,
      candidate.badge,
      candidate.statusLabel,
      candidate.id,
    ]
      .filter(Boolean)
      .join(' '));

    const entry: OrgChartEntry = Object.freeze({
      id: candidate.id,
      node: candidate.node,
      name: candidate.name,
      title: candidate.title,
      department: candidate.department,
      avatar: candidate.avatar,
      initials: candidate.initials,
      status: candidate.status,
      statusLabel: candidate.statusLabel,
      badge: candidate.badge,
      isAssistant: candidate.isAssistant,
      disabled: candidate.disabled,
      collapsedDefault: candidate.collapsedDefault,
      accessibleLabel: candidate.accessibleLabel,
      parentId: candidate.parentId,
      depth,
      posInSet,
      setSize,
      children: Object.freeze(children),
      assistants: Object.freeze(assistants),
      reports: Object.freeze(reports),
      descendantCount,
      directReportCount: children.length,
      searchText,
    });
    byId.set(entry.id, entry);
    return entry;
  };

  const roots = rootCandidates.map((candidate, index) =>
    buildEntry(candidate, 0, index + 1, rootCandidates.length),
  );

  // Build deterministic preorder list.
  const walkPreorder = (entry: OrgChartEntry): void => {
    ordered.push(entry);
    for (const child of entry.children) walkPreorder(child);
  };
  for (const root of roots) walkPreorder(root);

  // Collect dotted-line reporting edges from explicit `dottedLinks` and per-node `secondaryManagerIds`.
  const dottedEdges: OrgChartDottedEdge[] = [];
  const seenEdges = new Set<string>();
  const dottedManagersByTarget = new Map<string, OrgChartDottedManager[]>();

  const addDottedEdge = (from: string, to: string, label: string): void => {
    if (!from || !to || from === to || !byId.has(from) || !byId.has(to)) return;
    const dedupe = `${from}\0${to}`;
    if (seenEdges.has(dedupe)) return;
    seenEdges.add(dedupe);
    dottedEdges.push(Object.freeze({ id: `${from}->${to}`, from, to, label }));
    const managerName = byId.get(from)!.name;
    let managers = dottedManagersByTarget.get(to);
    if (!managers) {
      managers = [];
      dottedManagersByTarget.set(to, managers);
    }
    managers.push({ name: managerName, label });
  };

  if (Array.isArray(rawDottedLinks)) {
    for (const rawLink of rawDottedLinks) {
      if (!rawLink || typeof rawLink !== 'object') continue;
      const link = rawLink as LyraOrgChartDottedLink;
      addDottedEdge(trimString(link.from), trimString(link.to), trimString(link.label));
    }
  }
  for (const candidate of candidates) {
    if (!byId.has(candidate.id)) continue;
    for (const managerId of candidate.secondaryManagerIds) {
      addDottedEdge(managerId, candidate.id, '');
    }
  }

  return Object.freeze({
    roots: Object.freeze(roots),
    byId,
    ordered: Object.freeze(ordered),
    dottedEdges: Object.freeze(dottedEdges),
    dottedManagersByTarget,
    sourceCount,
    truncated,
    limitReached,
  });
}

/** Computes initial collapsed keys from node defaults and optional `defaultExpandedDepth`. */
export function deriveInitialCollapsedKeys(
  model: OrgChartModel,
  defaultExpandedDepth: number | undefined,
): Set<string> {
  const collapsed = new Set<string>();
  for (const entry of model.ordered) {
    if (entry.children.length === 0) continue;
    if (
      entry.collapsedDefault ||
      (defaultExpandedDepth !== undefined && entry.depth >= defaultExpandedDepth)
    ) {
      collapsed.add(entry.id);
    }
  }
  return collapsed;
}

/** Returns all ancestor ids from immediate parent up to the root. */
export function ancestorsOfNode(model: OrgChartModel, id: string): readonly string[] {
  const ancestors: string[] = [];
  let current = model.byId.get(id);
  while (current?.parentId) {
    ancestors.push(current.parentId);
    current = model.byId.get(current.parentId);
  }
  return ancestors;
}

/** Evaluates search matches and temporarily reveals ancestors of matched nodes, except the
 *  collapsed branches in `closedDuringSearch`, which the user closed again. */
export function computeSearchAndCollapsed(
  model: OrgChartModel,
  userCollapsed: ReadonlySet<string>,
  query: string,
  closedDuringSearch: ReadonlySet<string> = new Set(),
): { readonly effectiveCollapsed: ReadonlySet<string>; readonly matches: ReadonlySet<string> } {
  const needle = foldCase(query.trim());
  if (!needle) {
    return { effectiveCollapsed: userCollapsed, matches: new Set<string>() };
  }
  const matches = new Set<string>();
  const revealed = new Set<string>();
  for (const entry of model.ordered) {
    if (entry.searchText.includes(needle)) {
      matches.add(entry.id);
      for (const ancestorId of ancestorsOfNode(model, entry.id)) {
        revealed.add(ancestorId);
      }
    }
  }
  if (revealed.size === 0 || userCollapsed.size === 0) {
    return { effectiveCollapsed: userCollapsed, matches };
  }
  const effectiveCollapsed = new Set<string>();
  for (const key of userCollapsed) {
    if (!revealed.has(key) || closedDuringSearch.has(key)) effectiveCollapsed.add(key);
  }
  return { effectiveCollapsed, matches };
}

/** Collects visible entries in preorder, skipping descendants of collapsed branches. */
export function collectVisibleEntries(
  model: OrgChartModel,
  collapsed: ReadonlySet<string>,
): readonly OrgChartEntry[] {
  const visible: OrgChartEntry[] = [];
  const visit = (entry: OrgChartEntry): void => {
    visible.push(entry);
    if (collapsed.has(entry.id)) return;
    for (const child of entry.children) visit(child);
  };
  for (const root of model.roots) visit(root);
  return visible;
}

function firstNavigableInList(
  entries: readonly OrgChartEntry[],
  isNavigable: (id: string) => boolean,
): string | null {
  for (let i = 0; i < entries.length; i += 1) {
    if (isNavigable(entries[i]!.id)) return entries[i]!.id;
  }
  return null;
}

function lastNavigableInList(
  entries: readonly OrgChartEntry[],
  isNavigable: (id: string) => boolean,
): string | null {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (isNavigable(entries[i]!.id)) return entries[i]!.id;
  }
  return null;
}

/** The ids one keyboard level steps through: an open entry that cannot take focus stands for its children. */
function navigableLevel(
  entries: readonly OrgChartEntry[],
  collapsed: ReadonlySet<string>,
  isNavigable: (id: string) => boolean,
): string[] {
  return entries.flatMap((entry) => {
    if (isNavigable(entry.id)) return [entry.id];
    return collapsed.has(entry.id) ? [] : navigableLevel(entry.children, collapsed, isNavigable);
  });
}

function nearestNavigableAncestor(
  model: OrgChartModel,
  entry: OrgChartEntry,
  isNavigable: (id: string) => boolean,
): string | null {
  let parentId = entry.parentId;
  while (parentId) {
    if (isNavigable(parentId)) return parentId;
    parentId = model.byId.get(parentId)!.parentId;
  }
  return null;
}

/** Resolves keyboard navigation inside the org-chart tree across orientations and RTL. */
export function resolveOrgChartTreeKey(params: {
  readonly key: string;
  readonly currentId: string;
  readonly orientation: LyraOrgChartOrientation;
  readonly isRtl: boolean;
  readonly model: OrgChartModel;
  readonly collapsed: ReadonlySet<string>;
  readonly visible: readonly OrgChartEntry[];
  readonly isNavigable: (id: string) => boolean;
}): OrgChartTreeKeyAction | null {
  const { key, currentId, orientation, isRtl, model, collapsed, visible, isNavigable } = params;
  const current = model.byId.get(currentId);
  if (!current) return null;

  if (key === 'Home') {
    const first = firstNavigableInList(visible, isNavigable);
    return first ? { type: 'focus', id: first } : null;
  }
  if (key === 'End') {
    const last = lastNavigableInList(visible, isNavigable);
    return last ? { type: 'focus', id: last } : null;
  }
  if (key === 'Enter' || key === ' ') {
    return isNavigable(currentId) ? { type: 'select', id: currentId } : null;
  }

  const siblings = current.parentId ? model.byId.get(current.parentId)!.children : model.roots;

  if (key === '*') {
    const ids = siblings
      .filter((sibling) => sibling.children.length > 0 && collapsed.has(sibling.id) && isNavigable(sibling.id))
      .map((sibling) => sibling.id);
    return ids.length > 0 ? { type: 'expand-siblings', ids } : null;
  }

  const adjacent = (delta: 1 | -1): string | undefined => {
    const parent = nearestNavigableAncestor(model, current, isNavigable);
    const level = navigableLevel(
      parent ? model.byId.get(parent)!.children : model.roots, collapsed, (id) => id === currentId || isNavigable(id),
    );
    return level[level.indexOf(currentId) + delta];
  };
  const hasChildren = current.children.length > 0;
  const isCollapsed = collapsed.has(current.id);

  if (orientation === 'vertical') {
    if (key === 'ArrowDown') {
      if (hasChildren && isCollapsed) return { type: 'expand', id: current.id };
      if (hasChildren) {
        const child = navigableLevel(current.children, collapsed, isNavigable)[0];
        return child ? { type: 'focus', id: child } : null;
      }
      return null;
    }
    if (key === 'ArrowUp') {
      const parent = nearestNavigableAncestor(model, current, isNavigable);
      return parent ? { type: 'focus', id: parent } : null;
    }
    if (key === 'Backspace') {
      if (hasChildren && !isCollapsed) return { type: 'collapse', id: current.id };
      const parent = nearestNavigableAncestor(model, current, isNavigable);
      return parent ? { type: 'focus', id: parent } : null;
    }
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      const delta: 1 | -1 = key === (isRtl ? 'ArrowLeft' : 'ArrowRight') ? 1 : -1;
      const target = adjacent(delta);
      return target ? { type: 'focus', id: target } : null;
    }
    return null;
  }

  // Horizontal orientation: inline arrows move between parent and child (mirrored in RTL),
  // block arrows move between siblings.
  const towardChildren = isRtl ? 'ArrowLeft' : 'ArrowRight';
  const towardParent = isRtl ? 'ArrowRight' : 'ArrowLeft';

  if (key === towardChildren) {
    if (hasChildren && isCollapsed) return { type: 'expand', id: current.id };
    if (hasChildren) {
      const child = navigableLevel(current.children, collapsed, isNavigable)[0];
      return child ? { type: 'focus', id: child } : null;
    }
    return null;
  }
  if (key === towardParent) {
    if (hasChildren && !isCollapsed) return { type: 'collapse', id: current.id };
    const parent = nearestNavigableAncestor(model, current, isNavigable);
    return parent ? { type: 'focus', id: parent } : null;
  }
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const delta: 1 | -1 = key === 'ArrowDown' ? 1 : -1;
    const target = adjacent(delta);
    return target ? { type: 'focus', id: target } : null;
  }
  return null;
}
