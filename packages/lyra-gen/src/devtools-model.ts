import { pointerSegment } from './json-admission.js';
import { snapshotJson } from './schema.js';
import { parsePointer, readPointer } from './references.js';
import { hasFieldBindings, isSensitiveNode } from './binding-kinds.js';

export { isSensitiveNode };
import type { JsonValue, LyraGenCatalog, LyraGenFieldPurpose, LyraGenLimits, LyraGenNode } from './types.js';

/** One visible row of the inspector's view tree. */
export interface DevtoolsTreeRow {
  readonly id: string;
  readonly type: string;
  readonly node: LyraGenNode;
  /** One-based depth, as `aria-level` expects. */
  readonly level: number;
  /** One-based position among siblings, as `aria-posinset` expects. */
  readonly position: number;
  readonly setSize: number;
  readonly hasChildren: boolean;
  readonly expanded: boolean;
  readonly parentId: string | undefined;
}

/** Default cap on rendered tree rows, so a pathological view cannot freeze the inspector. */
const DEVTOOLS_MAX_ROWS = 2000;
/** Most nodes any inspector walk visits, so a rejected or hostile document cannot stall it. */
const DEVTOOLS_MAX_NODES = 10_000;
/** Deepest nesting any inspector walk descends. */
const DEVTOOLS_MAX_DEPTH = 64;

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
/** A node-shaped object: the inspector shows rejected documents too, so nothing about them is assumed. */
const isNodeLike = (value: unknown): value is LyraGenNode => isRecord(value) && typeof value['id'] === 'string' && typeof value['type'] === 'string';
/** The node-shaped children of a node; a non-array `children` member has none. */
function childrenOf(node: LyraGenNode): readonly LyraGenNode[] {
  const children: unknown = node.children;
  return Array.isArray(children) ? children.filter(isNodeLike) : [];
}

/**
 * The inspectable copy of a target's `document`: a bounded JSON snapshot (no accessors, cycles or
 * unbounded nesting), or `undefined` when there is none or it cannot be read as JSON. Its `root`
 * is absent unless it is node-shaped. Rejected documents are inspected too, so every member is optional.
 */
export function inspectableDocument(document: unknown): { readonly surfaceId?: string; readonly revision?: number; readonly root?: LyraGenNode } | undefined {
  if (document === undefined || document === null) return undefined;
  const admitted = snapshotJson(document);
  if (!admitted.ok || !isRecord(admitted.value)) return undefined;
  const value = admitted.value;
  return {
    ...(typeof value['surfaceId'] === 'string' ? { surfaceId: value['surfaceId'] } : {}),
    ...(typeof value['revision'] === 'number' ? { revision: value['revision'] } : {}),
    ...(isNodeLike(value['root']) ? { root: value['root'] } : {}),
  };
}

/** Depth-first rows for the expanded part of a view tree, bounded to `maxRows`. */
export function flattenTree(root: LyraGenNode, expanded: ReadonlySet<string>, maxRows = DEVTOOLS_MAX_ROWS): readonly DevtoolsTreeRow[] {
  const rows: DevtoolsTreeRow[] = [];
  const visited = new WeakSet<object>();
  const visit = (node: LyraGenNode, level: number, position: number, setSize: number, parentId: string | undefined): void => {
    if (rows.length >= maxRows || level > DEVTOOLS_MAX_DEPTH || visited.has(node)) return;
    visited.add(node);
    const children = childrenOf(node);
    const open = children.length > 0 && expanded.has(node.id);
    rows.push({ id: node.id, type: node.type, node, level, position, setSize, hasChildren: children.length > 0, expanded: open, parentId });
    if (open) children.forEach((child, index) => visit(child, level + 1, index + 1, children.length, node.id));
  };
  if (isNodeLike(root)) visit(root, 1, 1, 1, undefined);
  return rows;
}

/** Visit node-shaped descendants once each, depth- and count-bounded. */
function walkNodes(root: LyraGenNode, visit: (node: LyraGenNode) => boolean | void): void {
  if (!isNodeLike(root)) return;
  const visited = new WeakSet<object>();
  const stack: [LyraGenNode, number][] = [[root, 1]];
  let budget = DEVTOOLS_MAX_NODES;
  while (stack.length && budget-- > 0) {
    const [node, depth] = stack.pop()!;
    if (visited.has(node)) continue;
    visited.add(node);
    if (visit(node) === true) return;
    if (depth < DEVTOOLS_MAX_DEPTH) for (const child of childrenOf(node)) stack.push([child, depth + 1]);
  }
}

/** Ids of every node that has children, for an "expand all" initial state. */
export function branchIds(root: LyraGenNode): readonly string[] {
  const ids: string[] = [];
  walkNodes(root, node => { if (childrenOf(node).length) ids.push(node.id); });
  return ids;
}

export function nodeById(root: LyraGenNode, id: string): LyraGenNode | undefined {
  let found: LyraGenNode | undefined;
  walkNodes(root, node => { if (node.id === id) { found = node; return true; } return false; });
  return found;
}

/** Event types the inspector records. */
export type DevtoolsEventType = 'lr-gen-ready' | 'lr-gen-state-change' | 'lr-gen-action' | 'lr-gen-error' | 'lr-gen-warning';
export interface DevtoolsEventInput {
  readonly type: DevtoolsEventType;
  /** Milliseconds since the Unix epoch. */
  readonly time: number;
  /** Bounded, redacted detail with mask positions for displayDetail. */
  readonly summary: string;
}
export interface DevtoolsEventEntry extends DevtoolsEventInput {
  /** Monotonic one-based sequence number, stable across buffer eviction. */
  readonly sequence: number;
}

export const DEVTOOLS_EVENT_CAPACITY = 200;

/** Fixed-capacity ring buffer; the oldest entry is evicted once it is full. */
export class DevtoolsEventLog {
  readonly capacity: number;
  private readonly buffer: (DevtoolsEventEntry | undefined)[];
  private start = 0;
  private count = 0;
  private sequence = 0;

  constructor(capacity: number = DEVTOOLS_EVENT_CAPACITY) {
    this.capacity = Number.isFinite(capacity) && capacity >= 1 ? Math.floor(capacity) : DEVTOOLS_EVENT_CAPACITY;
    this.buffer = new Array<DevtoolsEventEntry | undefined>(this.capacity);
  }

  get size(): number { return this.count; }

  push(input: DevtoolsEventInput): DevtoolsEventEntry {
    const entry = { ...input, sequence: ++this.sequence };
    if (this.count < this.capacity) {
      this.buffer[(this.start + this.count) % this.capacity] = entry;
      this.count++;
    } else {
      this.buffer[this.start] = entry;
      this.start = (this.start + 1) % this.capacity;
    }
    return entry;
  }

  /** Entries oldest first. */
  entries(): readonly DevtoolsEventEntry[] {
    const result: DevtoolsEventEntry[] = [];
    for (let index = 0; index < this.count; index++) result.push(this.buffer[(this.start + index) % this.capacity]!);
    return result;
  }

  clear(): void {
    this.buffer.fill(undefined);
    this.start = 0;
    this.count = 0;
  }
}

/** State pointers bound by sensitive nodes; their values are never displayed. */
export function sensitivePointers(root: LyraGenNode | undefined, catalog: LyraGenCatalog): ReadonlySet<string> {
  const pointers = new Set<string>();
  if (!root) return pointers;
  walkNodes(root, node => {
    const props: unknown = node.props;
    const bindings: unknown = node.bindings;
    if (!isRecord(bindings)) return;
    const safe = isRecord(props) ? node : { ...node, props: {} };
    if (isSensitiveNode(safe, Object.hasOwn(catalog.components, node.type) ? catalog.components[node.type] : undefined))
      for (const pointer of Object.values(bindings)) if (typeof pointer === 'string') pointers.add(pointer);
  });
  return pointers;
}

/** A copy of `value` whose subtrees at `pointers` are replaced by `mask`. */
export function redactJson(value: JsonValue, pointers: ReadonlySet<string>, mask: string): JsonValue {
  if (pointers.size === 0) return value;
  const masked = new Set<string>();
  for (const pointer of pointers) {
    const parsed = parsePointer(pointer);
    masked.add(parsed.ok ? (parsed.value.length ? `/${parsed.value.map(pointerSegment).join('/')}` : '') : pointer);
  }
  const walk = (current: JsonValue, path: string): JsonValue => {
    if (masked.has(path)) return mask;
    if (current === null || typeof current !== 'object') return current;
    if (Array.isArray(current)) return current.map((item: JsonValue, index: number) => walk(item, `${path}/${index}`));
    const result: Record<string, JsonValue> = {};
    for (const [key, item] of Object.entries(current)) result[key] = walk(item, `${path}/${pointerSegment(key)}`);
    return result;
  };
  return walk(value, '');
}

/** Replace any string or number leaf equal to one of `secrets`; catches values copied into payloads. */
function maskCopies(value: unknown, secrets: ReadonlySet<string>, mask: string): unknown {
  if (typeof value === 'string') return secrets.has(value) ? mask : value;
  // A numeric secret (a PIN or card number held as a number) is masked wherever it is copied.
  if (typeof value === 'number') return secrets.has(String(value)) ? mask : value;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(item => maskCopies(item, secrets, mask));
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) result[key] = maskCopies(item, secrets, mask);
  return result;
}

function sensitiveStrings(state: JsonValue, pointers: ReadonlySet<string>): ReadonlySet<string> {
  const secrets = new Set<string>();
  const collect = (value: JsonValue): void => {
    if (typeof value === 'string') { if (value) secrets.add(value); }
    else if (typeof value === 'number' || typeof value === 'boolean') secrets.add(String(value));
    else if (value !== null && typeof value === 'object') for (const item of Object.values(value)) collect(item);
  };
  for (const pointer of pointers) {
    const read = readPointer(state, pointer);
    if (read.ok) collect(read.value);
  }
  return secrets;
}

/**
 * Display-ready JSON with a known size ceiling. A value that cannot be serialized (a cycle, a
 * throwing accessor or a revoked proxy) shows `fallback` instead of throwing.
 */
export function formatJson(value: unknown, maxLength = 20000, fallback = ''): string {
  let text: string;
  try { text = JSON.stringify(value, null, 2) ?? String(value); } catch { text = fallback; }
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}

const DETAIL_LIMIT = 4000;

/**
 * Only bounded, masked text survives capture. JSON escapes control characters, so a raw NUL
 * can stand for a mask and the empty string for an unreadable detail, even for caller text
 * containing those exact values.
 */
export function captureDetail(detail: unknown, state: JsonValue, pointers: ReadonlySet<string>, limits?: Partial<LyraGenLimits>): string {
  const admitted = snapshotJson(detail, limits);
  if (!admitted.ok) return '';
  if (pointers.size === 0) return formatJson(admitted.value, DETAIL_LIMIT);
  let current: JsonValue = admitted.value;
  // Pick a temporary marker absent from all JSON keys and values before masking by path or copy.
  const used = new Set(JSON.stringify(current).match(/#\d+;/gu));
  let index = 0;
  while (used.has(`#${index};`)) index++;
  const mask = `#${index};`;
  // State-shaped members (a state change's `values`, a submit action's `payload`) are masked by path.
  if (isRecord(current)) {
    const record: Record<string, JsonValue> = { ...current };
    for (const key of ['values', 'payload']) if (Object.hasOwn(record, key)) record[key] = redactJson(record[key]!, pointers, mask);
    current = record;
  }
  const secrets = sensitiveStrings(state, pointers);
  const text = JSON.stringify(secrets.size ? maskCopies(current, secrets, mask) : current, null, 2).replaceAll(JSON.stringify(mask), '\0');
  return text.length > DETAIL_LIMIT ? text.slice(0, DETAIL_LIMIT) + '…' : text;
}

/** Expand only captured mask positions, stopping when translated text fills the display budget. */
export function displayDetail(summary: string, mask: string, fallback: string): string {
  if (!summary) return fallback;
  if (!summary.includes('\0')) return summary;
  const quoted = JSON.stringify(mask);
  let text = '';
  for (const [index, part] of summary.split('\0').entries()) {
    if (index > 0) text += quoted;
    text += part;
    if (text.length > DETAIL_LIMIT) return text.slice(0, DETAIL_LIMIT) + '…';
  }
  return text;
}

/** Display-ready detail for callers that already know the desired language. */
export function summarizeDetail(detail: unknown, state: JsonValue, pointers: ReadonlySet<string>, mask: string, fallback = '', limits?: Partial<LyraGenLimits>): string {
  return displayDetail(captureDetail(detail, state, pointers, limits), mask, fallback);
}

interface DevtoolsRole {
  readonly name: string;
  readonly tag: string;
  readonly fieldPurpose: LyraGenFieldPurpose | undefined;
  readonly interactive: boolean;
}
export interface DevtoolsRoles {
  readonly id: string;
  readonly version: string;
  readonly components: readonly DevtoolsRole[];
  readonly actions: readonly { readonly name: string; readonly confirm: boolean }[];
}

export function catalogRoles(catalog: LyraGenCatalog): DevtoolsRoles {
  const byName = (left: { name: string }, right: { name: string }) => (left.name < right.name ? -1 : 1);
  return {
    id: catalog.id,
    version: catalog.version,
    components: Object.entries(catalog.components).map(([name, component]) => ({ name, tag: component.tag, fieldPurpose: component.fieldPurpose, interactive: component.interactive === true || hasFieldBindings(component) })).sort(byName),
    actions: Object.entries(catalog.actions ?? {}).map(([name, action]) => ({ name, confirm: action.confirm === true })).sort(byName),
  };
}
