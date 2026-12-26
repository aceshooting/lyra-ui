import { DAY_MS, parseEventTime, wallOf, type ZoneOffset } from '../../../internal/calendar-event-time.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { packLanes } from '../../../internal/interval-layout.js';
import { finiteRange } from '../../../internal/numbers.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { normalizeTimeSpan, readOwnString, readOwnValue } from '../../../internal/time-records.js';

/** One task record. Only own data properties are read; the record itself is never changed. */
export interface LyraGanttTask {
  /** Required, unique. A later record repeating an id is omitted. */
  readonly id: string;
  readonly title: string;
  /** Inclusive start: `Date`, epoch ms, ISO day (a day task) or ISO date-time. */
  readonly start?: string | number | Date;
  /** Exclusive end. Absent or not after `start`: a milestone. */
  readonly end?: string | number | Date;
  /** Draws a zero-length diamond at `start`. */
  readonly milestone?: boolean;
  /** Parent task id. A dangling or cyclic parent makes the task a root. */
  readonly parent?: string;
  /** The one resource the task is assigned to. */
  readonly resourceId?: string;
  /** Completion, 0–1. A summary task without its own value rolls its leaves up by duration. */
  readonly progress?: number;
  /** Initial collapsed state of a parent row. */
  readonly collapsed?: boolean;
  /** Host-computed critical-path flag. */
  readonly critical?: boolean;
  readonly color?: string;
  readonly textColor?: string;
  readonly data?: unknown;
}

/** @deprecated Use {@link LyraGanttTask}. */
export type GanttTask = LyraGanttTask;

/** How a dependency's endpoints relate. */
export type LyraGanttDependencyType = 'finish-to-start' | 'start-to-start' | 'finish-to-finish' | 'start-to-finish';

/** @deprecated Use {@link LyraGanttDependencyType}. */
export type GanttDependencyType = LyraGanttDependencyType;

export interface LyraGanttDependency {
  readonly from: string;
  readonly to: string;
  /** Defaults to `'finish-to-start'`. */
  readonly type?: LyraGanttDependencyType;
  readonly data?: unknown;
}

/** @deprecated Use {@link LyraGanttDependency}. */
export type GanttDependency = LyraGanttDependency;

export interface LyraGanttResource {
  readonly id: string;
  readonly name: string;
  readonly color?: string;
  readonly data?: unknown;
}

/** @deprecated Use {@link LyraGanttResource}. */
export type GanttResource = LyraGanttResource;

/** Deepest rendered tree level; deeper tasks attach to their ancestor at this depth. */
export const GANTT_MAX_DEPTH = 32;
/** Maximum dependency entries inspected and retained from caller input. */
const GANTT_MAX_DEPENDENCIES = 20_000;
const EMPTY_DEPENDENCIES: readonly GanttDependency[] = Object.freeze([]);
/** Maximum finite Date epoch ms (±100,000,000 days). */
export const MAX_WALL_MS = 8_640_000_000_000_000;
export const isValidWall = (value: number): boolean => Number.isFinite(value) && Math.abs(value) <= MAX_WALL_MS;

/** One normalized task. Times are wall-clock milliseconds in the chart's zone. */
export interface GanttNode {
  readonly id: string;
  /** `id:<id>`, the stable key a pending proposal follows across new data. */
  readonly rebindKey: string;
  readonly source: GanttTask;
  readonly title: string;
  readonly order: number;
  /** Effective parent after dangling, cyclic and depth repairs. */
  readonly parent?: string;
  readonly depth: number;
  readonly children: readonly string[];
  /** Day task: the start was an ISO day; it snaps and reports in whole days. */
  readonly allDay: boolean;
  readonly milestone: boolean;
  /** Effective span (a summary without its own dates spans its children); absent: unscheduled. */
  readonly start?: number;
  readonly end?: number;
  readonly progress: number;
  readonly resourceId?: string;
  readonly collapsed: boolean;
  readonly critical: boolean;
  readonly color?: string;
  readonly textColor?: string;
}

export interface GanttModel {
  readonly nodes: ReadonlyMap<string, GanttNode>;
  readonly roots: readonly string[];
  /** Tasks attached to a shallower ancestor because they were nested deeper than the cap. */
  readonly reRooted: number;
  /** Earliest start and latest end of all scheduled tasks. */
  readonly min?: number;
  readonly max?: number;
}

interface Draft {
  id: string;
  source: GanttTask;
  title: string;
  order: number;
  parent?: string;
  depth: number;
  children: string[];
  allDay: boolean;
  milestone: boolean;
  start?: number;
  end?: number;
  ownProgress?: number;
  progress: number;
  resourceId?: string;
  collapsed: boolean;
  critical: boolean;
  color?: string;
  textColor?: string;
}

function readSpan(record: object, offset: ZoneOffset): Pick<Draft, 'allDay' | 'milestone' | 'start' | 'end'> {
  const rawStart = readOwnValue(record, 'start');
  const rawEnd = readOwnValue(record, 'end');
  const span = normalizeTimeSpan(rawStart, rawEnd, offset);
  const flagged = readOwnValue(record, 'milestone') === true;
  if (!span) return { allDay: false, milestone: flagged };
  if (span.allDay) {
    const start = span.start * DAY_MS;
    if (!isValidWall(start)) return { allDay: false, milestone: flagged };
    const end = rawEnd === undefined || rawEnd === null ? undefined : parseEventTime(rawEnd, offset);
    const rawEndWall = !end ? undefined : end.kind === 'day' ? end.day * DAY_MS : wallOf(end.instant, offset);
    const endWall = rawEndWall !== undefined && isValidWall(rawEndWall) ? rawEndWall : undefined;
    const spanEnd = span.end * DAY_MS;
    const milestone = flagged || endWall === undefined || endWall <= start || !isValidWall(spanEnd);
    return { allDay: true, milestone, start, end: milestone ? start : spanEnd };
  }
  const start = wallOf(span.start, offset);
  if (!isValidWall(start)) return { allDay: false, milestone: flagged };
  const end = wallOf(span.end, offset);
  const milestone = flagged || !isValidWall(end) || end <= start;
  return { allDay: false, milestone, start, end: milestone ? start : end };
}

/**
 * Normalizes caller tasks: unique ids (later duplicates omitted), parent tree with dangling and
 * cyclic parents made roots and depth capped, summary spans and duration-weighted progress
 * rolled up from children. Never throws on malformed records.
 */
export function normalizeTasks(values: readonly unknown[], offset: ZoneOffset): GanttModel {
  const drafts = new Map<string, Draft>();
  values.forEach((value, order) => {
    if (!isSafeNonArrayObject(value)) return;
    const id = readOwnString(value, 'id');
    if (!id || drafts.has(id)) return;
    const progress = readOwnValue(value, 'progress');
    const parent = readOwnString(value, 'parent');
    drafts.set(id, {
      id,
      source: value as unknown as GanttTask,
      title: readOwnString(value, 'title') ?? '',
      order,
      parent: parent && parent !== id ? parent : undefined,
      depth: 0,
      children: [],
      ...readSpan(value, offset),
      ownProgress: typeof progress === 'number' ? finiteRange(progress, 0, 0, 1) : undefined,
      progress: 0,
      resourceId: readOwnString(value, 'resourceId') || undefined,
      collapsed: readOwnValue(value, 'collapsed') === true,
      critical: readOwnValue(value, 'critical') === true,
      color: readOwnString(value, 'color'),
      textColor: readOwnString(value, 'textColor'),
    });
  });
  for (const draft of drafts.values()) if (draft.parent !== undefined && !drafts.has(draft.parent)) draft.parent = undefined;
  // Break parent cycles: walk each chain once; a chain that returns to itself loses the parent of
  // its earliest member, which becomes a root.
  const state = new Map<string, 1 | 2>();
  for (const draft of drafts.values()) {
    const path: Draft[] = [];
    let current: Draft | undefined = draft;
    while (current && !state.has(current.id)) {
      state.set(current.id, 1);
      path.push(current);
      current = current.parent === undefined ? undefined : drafts.get(current.parent);
    }
    if (current && state.get(current.id) === 1) {
      const cycle = path.slice(path.indexOf(current));
      cycle.reduce((a, b) => (b.order < a.order ? b : a)).parent = undefined;
    }
    for (const entry of path) state.set(entry.id, 2);
  }
  // Depths from each chain's root; a task deeper than the cap attaches to its ancestor one level
  // above the cap, so the deepest rendered level is the cap.
  const ordered = [...drafts.values()];
  const depths = new Map<string, number>();
  for (const draft of ordered) {
    const chain: Draft[] = [];
    let current: Draft | undefined = draft;
    while (current && !depths.has(current.id)) {
      chain.push(current);
      current = current.parent === undefined ? undefined : drafts.get(current.parent);
    }
    let depth = current ? depths.get(current.id)! : -1;
    for (let index = chain.length - 1; index >= 0; index -= 1) {
      depth += 1;
      depths.set(chain[index]!.id, depth);
      chain[index]!.depth = depth;
    }
  }
  let reRooted = 0;
  for (const draft of ordered) {
    if (draft.depth < GANTT_MAX_DEPTH) continue;
    let ancestor = drafts.get(draft.parent!)!;
    while (ancestor.depth >= GANTT_MAX_DEPTH - 1) ancestor = drafts.get(ancestor.parent!)!;
    draft.parent = ancestor.id;
    draft.depth = ancestor.depth + 1;
    reRooted += 1;
  }
  const roots: string[] = [];
  for (const draft of ordered) {
    if (draft.parent === undefined) roots.push(draft.id);
    else drafts.get(draft.parent)!.children.push(draft.id);
  }
  // Roll-ups, deepest first: a summary without its own dates spans its scheduled children;
  // progress without its own value is weighted by leaf duration (milestones weigh nothing).
  const weights = new Map<string, { weight: number; done: number; count: number; sum: number }>();
  for (const draft of [...ordered].sort((a, b) => b.depth - a.depth)) {
    if (draft.children.length) {
      const own = draft.start !== undefined && !draft.milestone;
      let start = Infinity;
      let end = -Infinity;
      let allChildrenDay = true;
      const total = { weight: 0, done: 0, count: 0, sum: 0 };
      for (const id of draft.children) {
        const child = drafts.get(id)!;
        if (child.start !== undefined) {
          if (child.start < start) start = child.start;
          if (child.end! > end) end = child.end!;
          if (!child.allDay) allChildrenDay = false;
        }
        const part = weights.get(id)!;
        total.weight += part.weight;
        total.done += part.done;
        total.count += part.count;
        total.sum += part.sum;
      }
      if (!own && start <= end) {
        draft.start = start;
        draft.end = end;
        draft.milestone = false;
        draft.allDay = allChildrenDay;
      } else if (!own) {
        draft.start = draft.end = undefined;
      }
      const rolled = total.weight > 0 ? total.done / total.weight : total.count ? total.sum / total.count : 0;
      draft.progress = draft.ownProgress ?? rolled;
      weights.set(draft.id, total);
    } else {
      draft.progress = draft.ownProgress ?? 0;
      const weight = draft.start === undefined || draft.milestone ? 0 : draft.end! - draft.start;
      weights.set(draft.id, { weight, done: weight * draft.progress, count: 1, sum: draft.progress });
    }
  }
  const nodes = new Map<string, GanttNode>();
  let min: number | undefined;
  let max: number | undefined;
  for (const draft of ordered) {
    delete draft.ownProgress;
    nodes.set(draft.id, Object.freeze({ ...draft, rebindKey: `id:${draft.id}`, children: Object.freeze(draft.children) }));
    if (draft.start !== undefined) {
      min = min === undefined ? draft.start : Math.min(min, draft.start);
      max = max === undefined ? draft.end! : Math.max(max, draft.end!);
    }
  }
  return { nodes, roots, reRooted, min, max };
}

/** One visible tree row. */
export interface GanttRow {
  readonly node: GanttNode;
  /** 1-based tree level. */
  readonly level: number;
  readonly setSize: number;
  readonly posInSet: number;
  /** Parents only. */
  readonly expanded?: boolean;
}

/** Visible rows in tree order; children of a collapsed parent are skipped. */
export function flattenRows(model: GanttModel, collapsed: ReadonlySet<string>): GanttRow[] {
  const rows: GanttRow[] = [];
  const stack: { ids: readonly string[]; index: number }[] = [{ ids: model.roots, index: 0 }];
  while (stack.length) {
    const frame = stack[stack.length - 1]!;
    if (frame.index >= frame.ids.length) { stack.pop(); continue; }
    const node = model.nodes.get(frame.ids[frame.index]!)!;
    frame.index += 1;
    const parent = node.children.length > 0;
    const expanded = parent ? !collapsed.has(node.id) : undefined;
    rows.push({ node, level: stack.length, setSize: frame.ids.length, posInSet: frame.index, expanded });
    if (expanded) stack.push({ ids: node.children, index: 0 });
  }
  return rows;
}

/** The ids of every ancestor of a task, nearest first. */
export function ancestorsOf(model: GanttModel, id: string): string[] {
  const result: string[] = [];
  let current = model.nodes.get(id)?.parent;
  while (current !== undefined) {
    result.push(current);
    current = model.nodes.get(current)?.parent;
  }
  return result;
}

/** One normalized dependency. */
export interface GanttEdge {
  readonly source: GanttDependency;
  readonly from: string;
  readonly to: string;
  readonly type: GanttDependencyType;
}

/** Descriptor-only bounded snapshot of caller dependencies preserving object identity. Hostile
 *  values (revoked proxies, throwing traps, non-arrays) fail closed to an empty frozen list, and
 *  at most {@link GANTT_MAX_DEPENDENCIES} array indices are inspected. */
export function snapshotGanttDependencies(value: unknown): readonly GanttDependency[] {
  if (!isRuntimeArray(value)) return EMPTY_DEPENDENCIES;
  const length = readOwnArrayLength(value);
  if (length === undefined || length === 0) return EMPTY_DEPENDENCIES;
  const end = Math.min(length, GANTT_MAX_DEPENDENCIES);
  const entries: GanttDependency[] = [];
  for (let index = 0; index < end; index += 1) {
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    entries.push(descriptor.value as GanttDependency);
  }
  return entries.length ? Object.freeze(entries) : EMPTY_DEPENDENCIES;
}

/** Valid dependencies (both endpoints known, no self-edges, typed), capped at 20,000 inspected entries. */
export function normalizeDependencies(values: readonly unknown[], model: GanttModel): GanttEdge[] {
  if (!isRuntimeArray(values)) return [];
  const length = readOwnArrayLength(values);
  if (length === undefined || length === 0) return [];
  const end = Math.min(length, GANTT_MAX_DEPENDENCIES);
  const edges: GanttEdge[] = [];
  for (let index = 0; index < end; index += 1) {
    const descriptor = getOwnDataDescriptor(values, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const value = descriptor.value;
    if (!isSafeNonArrayObject(value)) continue;
    const from = readOwnString(value, 'from');
    const to = readOwnString(value, 'to');
    if (!from || !to || from === to || !model.nodes.has(from) || !model.nodes.has(to)) continue;
    const type = readOwnString(value, 'type') as GanttDependencyType | undefined;
    const resolvedType: GanttDependencyType =
      type === 'start-to-start' || type === 'finish-to-finish' || type === 'start-to-finish'
        ? type
        : 'finish-to-start';
    edges.push(Object.freeze({ source: value as unknown as GanttDependency, from, to, type: resolvedType }));
  }
  return edges;
}

/** Whether a dependency is violated by its endpoints' current spans. */
export function dependencyConflict(type: GanttDependencyType, from: { start: number; end: number }, to: { start: number; end: number }): boolean {
  switch (type) {
    case 'start-to-start': return to.start < from.start;
    case 'finish-to-finish': return to.end < from.end;
    case 'start-to-finish': return to.end < from.start;
    default: return to.start < from.end;
  }
}

/** One resource-view row: a resource (or the unassigned row) and its packed tasks. */
export interface GanttResourceRow {
  /** Resource id, or undefined for the unassigned row. */
  readonly id?: string;
  readonly name: string;
  readonly color?: string;
  readonly lanes: number;
  readonly tasks: readonly { readonly node: GanttNode; readonly lane: number }[];
}

/** Identity of a displayed row across data changes; also its render key. */
export function rowKey(row: GanttRow | GanttResourceRow | undefined): string | undefined {
  if (!row) return undefined;
  if ('node' in row) return row.node.id;
  return row.id === undefined ? '__unassigned__' : `r:${row.id}`;
}

/** Where the row with this key is now, or `index` kept in range when no key names a displayed row. */
export function rowIndex(rows: readonly (GanttRow | GanttResourceRow)[], index: number, key: string | undefined): number {
  const at = key === undefined || rowKey(rows[index]) === key ? -1 : rows.findIndex(row => rowKey(row) === key);
  return Math.min(Math.max(0, at < 0 ? index : at), Math.max(0, rows.length - 1));
}

/** Resource rows in resource order, plus a last unassigned row when any task needs one. Summary
 *  and unscheduled tasks are left out; overlapping tasks pack into lanes. */
export function resourceRows(model: GanttModel, resources: readonly unknown[], unassigned: string): GanttResourceRow[] {
  const known: { id: string; name: string; color?: string }[] = [];
  const index = new Map<string, number>();
  for (const value of resources) {
    if (!isSafeNonArrayObject(value)) continue;
    const id = readOwnString(value, 'id');
    if (!id || index.has(id)) continue;
    index.set(id, known.length);
    known.push({ id, name: readOwnString(value, 'name') || id, color: readOwnString(value, 'color') });
  }
  const buckets: GanttNode[][] = known.map(() => []);
  const rest: GanttNode[] = [];
  for (const node of model.nodes.values()) {
    if (node.children.length || node.start === undefined) continue;
    const slot = node.resourceId === undefined ? undefined : index.get(node.resourceId);
    (slot === undefined ? rest : buckets[slot]!).push(node);
  }
  const pack = (nodes: GanttNode[]) => {
    const lanes = packLanes(nodes.map(node => ({ start: node.start!, end: node.end! })));
    let maxLanes = 1;
    for (const lane of lanes) if (lane + 1 > maxLanes) maxLanes = lane + 1;
    return { lanes: maxLanes, tasks: nodes.map((node, at) => ({ node, lane: lanes[at]! })) };
  };
  const rows: GanttResourceRow[] = known.map((resource, at) => ({ ...resource, ...pack(buckets[at]!) }));
  if (rest.length) rows.push({ name: unassigned, ...pack(rest) });
  return rows;
}

/** Index each dependency at both ends for row rendering and accessible descriptions. */
export function indexDependencies(model: GanttModel, dependencies: readonly unknown[]) {
  const edges = normalizeDependencies(dependencies, model);
  const byTask = new Map<string, GanttEdge[]>();
  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i]!;
    const fromList = byTask.get(edge.from);
    if (fromList) fromList.push(edge); else byTask.set(edge.from, [edge]);
    const toList = byTask.get(edge.to);
    if (toList) toList.push(edge); else byTask.set(edge.to, [edge]);
  }
  return { edges, byTask };
}

export interface IndexedTaskRows {
  readonly rows: GanttRow[];
  readonly indexById: ReadonlyMap<string, number>;
}

export function indexTaskRows(model: GanttModel, collapsed: ReadonlySet<string>): IndexedTaskRows {
  const rows = flattenRows(model, collapsed);
  return { rows, indexById: new Map(rows.map((row, index) => [row.node.id, index])) };
}

export function indexResourceNames(resources: readonly unknown[]): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const value of Array.isArray(resources) ? resources : []) {
    if (!isSafeNonArrayObject(value)) continue;
    const id = readOwnString(value, 'id');
    if (!id || names.has(id)) continue;
    names.set(id, readOwnString(value, 'name') || id);
  }
  return names;
}

/** A displayed placement in wall-clock ms; `resourceId` only while reassigning. */
export interface Placement {
  readonly start: number;
  readonly end: number;
  readonly progress: number;
  readonly resourceId?: string;
}

export interface PlacementPreview {
  readonly node: GanttNode;
  readonly placement: Placement;
}

/** Shown placement: the live preview, else a pending request, else the record. */
export function displayPlacement(
  node: GanttNode, pending: ReadonlyMap<string, Placement>, preview?: PlacementPreview,
): Placement {
  if (preview?.node.id === node.id) return preview.placement;
  return pending.get(node.id) ?? { start: node.start ?? 0, end: node.end ?? 0, progress: node.progress, resourceId: node.resourceId };
}

/** The model with pending and previewed placements applied (resource view lanes). */
export function placedModel(
  model: GanttModel, pending: ReadonlyMap<string, Placement>, preview?: PlacementPreview,
): GanttModel {
  const nodes = new Map(model.nodes);
  for (const node of model.nodes.values()) {
    const placement = displayPlacement(node, pending, preview);
    if (placement.start !== node.start || placement.end !== node.end || placement.resourceId !== node.resourceId) {
      nodes.set(node.id, { ...node, start: placement.start, end: placement.end, resourceId: placement.resourceId });
    }
  }
  return { ...model, nodes };
}
