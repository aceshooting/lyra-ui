import { foldSearchText, prepareNeedle } from '../../../internal/search-haystack.js';

/** Visible row count above which legacy inline JSON projects through `<lr-virtual-list>`. */
const JSON_LEGACY_VIRTUAL_THRESHOLD = 200;

export type JsonPathSegment = string | number;
export type JsonValueType = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null' | 'undefined';

export type JsonSnapshotValue =
  | null
  | undefined
  | string
  | number
  | boolean
  | bigint
  | readonly JsonSnapshotValue[]
  | JsonSnapshotObject;

interface JsonSnapshotObject {
  readonly [key: string]: JsonSnapshotValue;
}

export interface JsonSearchState {
  keyMatches: Set<string>;
  valueMatches: Set<string>;
  /** Stringified paths of every *ancestor* of a match -- not the match itself. */
  forceExpand: Set<string>;
  /**
   * Every path key reachable in the tree as of the last walk -- populated when
   * `tracksPaths` is set so `expandedOverrides` can be pruned whenever `data` changes.
   */
  paths: Set<string>;
  /** Every match, in document-walk order (key before value at the same path). */
  orderedMatches: { pathKey: string; kind: 'key' | 'value' }[];
  truncated: boolean;
}

export const EMPTY_JSON_SEARCH: JsonSearchState = {
  keyMatches: new Set(),
  valueMatches: new Set(),
  forceExpand: new Set(),
  paths: new Set(),
  orderedMatches: [],
  truncated: false,
};

interface JsonHeadFlatRow {
  readonly kind: 'head';
  readonly key: string;
  readonly pathKey: string;
  readonly labelPath: string | undefined;
  readonly keyLabel: string | undefined;
  readonly value: JsonSnapshotValue;
  readonly type: JsonValueType;
  readonly depth: number;
  readonly isCircular: boolean;
  readonly isContainer: boolean;
  readonly toggleable: boolean;
  readonly expanded: boolean;
  readonly hasEntries: boolean;
  readonly total: number;
  readonly entryCountExact: boolean;
}

interface JsonCloseFlatRow {
  readonly kind: 'close';
  readonly key: string;
  readonly depth: number;
  readonly closeBracket: '}' | ']';
}

export type JsonFlatRow = JsonHeadFlatRow | JsonCloseFlatRow;

export interface JsonFlatProjection {
  readonly rows: readonly JsonFlatRow[];
  readonly truncated: boolean;
  readonly nodeCount: number;
  readonly rowIndexByPath: ReadonlyMap<string, number>;
  readonly rowIndexByKey: ReadonlyMap<string, number>;
}

export interface JsonFlattenDeps {
  readonly maxNodes: number;
  readonly maxDepth: number;
  readonly dataSnapshotTruncated: boolean;
  readonly isExpanded: (pathKey: string, depth: number) => boolean;
  readonly valueType: (value: JsonSnapshotValue) => JsonValueType;
  readonly hasEntries: (value: JsonSnapshotValue) => boolean;
  readonly containerSize: (value: JsonSnapshotValue) => number;
  readonly entriesOf: (
    value: JsonSnapshotValue,
    limit: number,
  ) => {
    readonly entries: readonly [JsonPathSegment, JsonSnapshotValue][];
    readonly truncated: boolean;
    readonly total: number;
    readonly exact: boolean;
  };
}

export interface JsonSearchDeps {
  readonly root: JsonSnapshotValue;
  readonly query: string;
  readonly locale: string;
  readonly maxNodes: number;
  readonly maxDepth: number;
  readonly dataSnapshotTruncated: boolean;
  readonly tracksPaths: boolean;
  readonly valueType: (value: JsonSnapshotValue) => JsonValueType;
  readonly formatPrimitive: (value: JsonSnapshotValue, type: JsonValueType) => string;
  readonly entriesOf: (
    value: JsonSnapshotValue,
    limit: number,
  ) => {
    readonly entries: readonly [JsonPathSegment, JsonSnapshotValue][];
    readonly truncated: boolean;
  };
}

function needsJsonEscape(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x22 || code === 0x5c || (code >= 0xd800 && code <= 0xdfff)) return true;
  }
  return false;
}

/** Appends one segment to a `JSON.stringify`-identical path key without allocating path arrays. */
function childJsonPathKey(parentKey: string, segment: JsonPathSegment): string {
  const prefix = parentKey === '[]' ? '[' : `${parentKey.slice(0, -1)},`;
  if (typeof segment === 'number') return `${prefix}${segment}]`;
  if (!needsJsonEscape(segment)) return `${prefix}"${segment}"]`;
  return `${prefix}${JSON.stringify(segment)}]`;
}

type WalkStep =
  | {
      readonly kind: 'visit';
      readonly value: JsonSnapshotValue;
      readonly pathKey: string;
      readonly labelPath: string | undefined;
      readonly keyLabel: string | undefined;
      readonly depth: number;
    }
  | {
      readonly kind: 'close';
      readonly key: string;
      readonly depth: number;
      readonly closeBracket: '}' | ']';
      readonly container: object;
    };

/**
 * Projects an admitted JSON snapshot into a flat preorder row list (opening/scalar rows plus
 * closing bracket rows for expanded containers) in a single pass, returning `null` when total
 * visible rows stay at or below `threshold` so small trees render direct nested DOM.
 */
export function flattenJsonRowsIfLarge(
  root: JsonSnapshotValue,
  deps: JsonFlattenDeps,
  threshold = JSON_LEGACY_VIRTUAL_THRESHOLD,
): JsonFlatProjection | null {
  const rows: JsonFlatRow[] = [];
  const rowIndexByPath = new Map<string, number>();
  const rowIndexByKey = new Map<string, number>();
  const ancestors = new WeakSet<object>();
  const stack: WalkStep[] = [{
    kind: 'visit',
    value: root,
    pathKey: '[]',
    labelPath: undefined,
    keyLabel: undefined,
    depth: 0,
  }];
  let remaining = deps.maxNodes;
  let truncated = false;

  while (stack.length > 0) {
    const step = stack.pop()!;
    if (step.kind === 'close') {
      ancestors.delete(step.container);
      rowIndexByKey.set(step.key, rows.length);
      rows.push({
        kind: 'close',
        key: step.key,
        depth: step.depth,
        closeBracket: step.closeBracket,
      });
      continue;
    }
    if (remaining <= 0) {
      truncated = true;
      continue;
    }
    remaining -= 1;

    const { value, pathKey, labelPath, keyLabel, depth } = step;
    const type = deps.valueType(value);
    const isCircular = (type === 'object' || type === 'array') && ancestors.has(value as object);
    const isContainer = (type === 'object' || type === 'array') && !isCircular;
    const hasEntries = isContainer && deps.hasEntries(value);
    const withinDepthBudget = depth < deps.maxDepth;
    if (hasEntries && !withinDepthBudget) truncated = true;
    const toggleable = hasEntries && withinDepthBudget;
    const expanded = hasEntries && withinDepthBudget && deps.isExpanded(pathKey, depth);
    let entries: readonly [JsonPathSegment, JsonSnapshotValue][] = [];
    let total = 0;
    let exact = true;
    if (isContainer) {
      if (expanded) {
        const entrySlice = deps.entriesOf(value, Math.max(0, remaining));
        entries = entrySlice.entries;
        total = entrySlice.total;
        exact = entrySlice.exact;
        if (entrySlice.truncated) truncated = true;
      } else if (hasEntries) {
        total = deps.containerSize(value);
      }
    }
    const entryCountExact = exact && !deps.dataSnapshotTruncated;

    rowIndexByPath.set(pathKey, rows.length);
    rowIndexByKey.set(pathKey, rows.length);
    rows.push({
      kind: 'head',
      key: pathKey,
      pathKey,
      labelPath,
      keyLabel,
      value,
      type,
      depth,
      isCircular,
      isContainer,
      toggleable,
      expanded,
      hasEntries,
      total,
      entryCountExact,
    });

    if (isContainer && expanded) {
      ancestors.add(value as object);
      stack.push({
        kind: 'close',
        key: `${pathKey}:close`,
        depth,
        closeBracket: type === 'array' ? ']' : '}',
        container: value as object,
      });
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        const [key, child] = entries[index]!;
        const childKeyLabel = String(key);
        stack.push({
          kind: 'visit',
          value: child,
          pathKey: childJsonPathKey(pathKey, key),
          labelPath: labelPath === undefined ? childKeyLabel : `${labelPath}.${childKeyLabel}`,
          keyLabel: childKeyLabel,
          depth: depth + 1,
        });
      }
    }
  }

  if (rows.length <= threshold) return null;
  return { rows, truncated, nodeCount: deps.maxNodes - remaining, rowIndexByPath, rowIndexByKey };
}

function buildJsonRowIndexes(rows: readonly JsonFlatRow[]): {
  rowIndexByPath: Map<string, number>;
  rowIndexByKey: Map<string, number>;
} {
  const rowIndexByPath = new Map<string, number>();
  const rowIndexByKey = new Map<string, number>();
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    rowIndexByKey.set(row.key, index);
    if (row.kind === 'head') rowIndexByPath.set(row.pathKey, index);
  }
  return { rowIndexByPath, rowIndexByKey };
}

/**
 * Incrementally splices a single container expand/collapse into an existing untruncated flat JSON
 * projection so toggling one node avoids re-flattening the entire tree from root. Returns
 * `undefined` when a full flatten is required (truncated budget, missing target, or overflow), and
 * `null` when collapsing drops the row count at or below `threshold`.
 */
export function patchJsonFlatProjection(
  previous: JsonFlatProjection,
  pathKey: string,
  expanded: boolean,
  deps: JsonFlattenDeps,
  threshold = JSON_LEGACY_VIRTUAL_THRESHOLD,
): JsonFlatProjection | null | undefined {
  if (previous.truncated) return undefined;
  const headIndex = previous.rowIndexByPath.get(pathKey);
  if (headIndex === undefined) return undefined;
  const head = previous.rows[headIndex];
  if (!head || head.kind !== 'head' || !head.isContainer || !head.toggleable || head.expanded === expanded) {
    return undefined;
  }

  if (!expanded) {
    const closeKey = `${pathKey}:close`;
    let closeIndex = -1;
    let removedNodes = 0;
    for (let index = headIndex + 1; index < previous.rows.length; index += 1) {
      const row = previous.rows[index]!;
      if (row.kind === 'head') {
        removedNodes += 1;
      } else if (row.key === closeKey) {
        closeIndex = index;
        break;
      }
    }
    if (closeIndex < 0) return undefined;
    const nextLength = previous.rows.length - (closeIndex - headIndex);
    if (nextLength <= threshold) return null;
    const nextRows = new Array<JsonFlatRow>(nextLength);
    for (let i = 0; i < headIndex; i += 1) nextRows[i] = previous.rows[i]!;
    nextRows[headIndex] = { ...head, expanded: false, total: deps.containerSize(head.value) };
    let write = headIndex + 1;
    for (let i = closeIndex + 1; i < previous.rows.length; i += 1) nextRows[write++] = previous.rows[i]!;
    const { rowIndexByPath, rowIndexByKey } = buildJsonRowIndexes(nextRows);
    return {
      rows: nextRows,
      truncated: false,
      nodeCount: previous.nodeCount - removedNodes,
      rowIndexByPath,
      rowIndexByKey,
    };
  }

  let remaining = deps.maxNodes - previous.nodeCount;
  const entrySlice = deps.entriesOf(head.value, Math.max(0, remaining));
  if (entrySlice.truncated) return undefined;

  // Reconstruct the ancestor container chain in O(depth) so circular references match a full walk.
  const ancestors = new WeakSet<object>();
  ancestors.add(head.value as object);
  let targetDepth = head.depth - 1;
  for (let index = headIndex - 1; index >= 0 && targetDepth >= 0; index -= 1) {
    const candidate = previous.rows[index]!;
    if (candidate.kind === 'head' && candidate.depth === targetDepth && candidate.isContainer) {
      ancestors.add(candidate.value as object);
      targetDepth -= 1;
    }
  }

  const inserted: JsonFlatRow[] = [];
  const stack: WalkStep[] = [{
    kind: 'close',
    key: `${pathKey}:close`,
    depth: head.depth,
    closeBracket: head.type === 'array' ? ']' : '}',
    container: head.value as object,
  }];
  for (let index = entrySlice.entries.length - 1; index >= 0; index -= 1) {
    const [key, child] = entrySlice.entries[index]!;
    const childKeyLabel = String(key);
    stack.push({
      kind: 'visit',
      value: child,
      pathKey: childJsonPathKey(pathKey, key),
      labelPath: head.labelPath === undefined ? childKeyLabel : `${head.labelPath}.${childKeyLabel}`,
      keyLabel: childKeyLabel,
      depth: head.depth + 1,
    });
  }

  let addedNodes = 0;
  while (stack.length > 0) {
    const step = stack.pop()!;
    if (step.kind === 'close') {
      ancestors.delete(step.container);
      inserted.push({
        kind: 'close',
        key: step.key,
        depth: step.depth,
        closeBracket: step.closeBracket,
      });
      continue;
    }
    if (remaining <= 0) return undefined;
    remaining -= 1;
    addedNodes += 1;

    const { value, pathKey: childPath, labelPath, keyLabel, depth } = step;
    const type = deps.valueType(value);
    const isCircular = (type === 'object' || type === 'array') && ancestors.has(value as object);
    const isContainer = (type === 'object' || type === 'array') && !isCircular;
    const hasEntries = isContainer && deps.hasEntries(value);
    const withinDepthBudget = depth < deps.maxDepth;
    if (hasEntries && !withinDepthBudget) return undefined;
    const toggleable = hasEntries && withinDepthBudget;
    const childExpanded = hasEntries && withinDepthBudget && deps.isExpanded(childPath, depth);
    let childEntries: readonly [JsonPathSegment, JsonSnapshotValue][] = [];
    let total = 0;
    let exact = true;
    if (isContainer) {
      if (childExpanded) {
        const slice = deps.entriesOf(value, Math.max(0, remaining));
        if (slice.truncated) return undefined;
        childEntries = slice.entries;
        total = slice.total;
        exact = slice.exact;
      } else if (hasEntries) {
        total = deps.containerSize(value);
      }
    }
    inserted.push({
      kind: 'head',
      key: childPath,
      pathKey: childPath,
      labelPath,
      keyLabel,
      value,
      type,
      depth,
      isCircular,
      isContainer,
      toggleable,
      expanded: childExpanded,
      hasEntries,
      total,
      entryCountExact: exact && !deps.dataSnapshotTruncated,
    });
    if (isContainer && childExpanded) {
      ancestors.add(value as object);
      stack.push({
        kind: 'close',
        key: `${childPath}:close`,
        depth,
        closeBracket: type === 'array' ? ']' : '}',
        container: value as object,
      });
      for (let index = childEntries.length - 1; index >= 0; index -= 1) {
        const [k, grandChild] = childEntries[index]!;
        const grandLabel = String(k);
        stack.push({
          kind: 'visit',
          value: grandChild,
          pathKey: childJsonPathKey(childPath, k),
          labelPath: labelPath === undefined ? grandLabel : `${labelPath}.${grandLabel}`,
          keyLabel: grandLabel,
          depth: depth + 1,
        });
      }
    }
  }

  const nextRows = new Array<JsonFlatRow>(previous.rows.length + inserted.length);
  for (let i = 0; i < headIndex; i += 1) nextRows[i] = previous.rows[i]!;
  nextRows[headIndex] = {
    ...head,
    expanded: true,
    total: entrySlice.total,
    entryCountExact: entrySlice.exact && !deps.dataSnapshotTruncated,
  };
  let write = headIndex + 1;
  for (let i = 0; i < inserted.length; i += 1) nextRows[write++] = inserted[i]!;
  for (let i = headIndex + 1; i < previous.rows.length; i += 1) nextRows[write++] = previous.rows[i]!;
  const { rowIndexByPath, rowIndexByKey } = buildJsonRowIndexes(nextRows);
  return {
    rows: nextRows,
    truncated: false,
    nodeCount: previous.nodeCount + addedNodes,
    rowIndexByPath,
    rowIndexByKey,
  };
}

/**
 * Walks an admitted JSON snapshot once to compute key/value search matches, forced-expansion
 * ancestors, and optional reachable path keys for pruning `expandedOverrides`, without copying
 * path arrays or re-stringifying paths on every node.
 */
export function computeJsonSearch(deps: JsonSearchDeps): JsonSearchState {
  const query = prepareNeedle(deps.query, deps.locale);
  if (!query && !deps.tracksPaths) {
    return deps.dataSnapshotTruncated ? { ...EMPTY_JSON_SEARCH, truncated: true } : EMPTY_JSON_SEARCH;
  }
  const keyMatches = new Set<string>();
  const valueMatches = new Set<string>();
  const forceExpand = new Set<string>();
  const paths = new Set<string>();
  const orderedMatches: { pathKey: string; kind: 'key' | 'value' }[] = [];
  const ancestors = new WeakSet<object>();
  const ancestorKeys: string[] = [];
  const keyMatchCache = query ? new Map<string, boolean>() : undefined;
  let truncated = deps.dataSnapshotTruncated;

  type WalkFrame =
    | {
        kind: 'visit';
        value: JsonSnapshotValue;
        pathKey: string;
        depth: number;
        keyLabel?: string;
      }
    | { kind: 'leave'; value: object };
  const stack: WalkFrame[] = [{ kind: 'visit', value: deps.root, pathKey: '[]', depth: 0 }];
  let visited = 0;

  while (stack.length > 0) {
    const frame = stack.pop()!;
    if (frame.kind === 'leave') {
      ancestors.delete(frame.value);
      ancestorKeys.pop();
      continue;
    }
    if (visited >= deps.maxNodes) {
      truncated = true;
      break;
    }
    visited += 1;
    const { value, pathKey, depth, keyLabel } = frame;
    if (deps.tracksPaths) paths.add(pathKey);
    const type = deps.valueType(value);
    if (query) {
      let hit = false;
      if (keyLabel !== undefined) {
        let matched = keyMatchCache!.get(keyLabel);
        if (matched === undefined) {
          matched = foldSearchText(keyLabel, deps.locale).includes(query);
          if (keyMatchCache!.size < 4096) keyMatchCache!.set(keyLabel, matched);
        }
        if (matched) {
          keyMatches.add(pathKey);
          orderedMatches.push({ pathKey, kind: 'key' });
          hit = true;
        }
      }
      if (
        type !== 'object' &&
        type !== 'array' &&
        foldSearchText(deps.formatPrimitive(value, type), deps.locale).includes(query)
      ) {
        valueMatches.add(pathKey);
        orderedMatches.push({ pathKey, kind: 'value' });
        hit = true;
      }
      if (hit) {
        for (let i = ancestorKeys.length - 1; i >= 0; i -= 1) {
          const ancestor = ancestorKeys[i]!;
          if (forceExpand.has(ancestor)) break;
          forceExpand.add(ancestor);
        }
      }
    }
    if ((type === 'object' || type === 'array') && !ancestors.has(value as object)) {
      const available = Math.max(0, deps.maxNodes - visited);
      const { entries, truncated: entriesTruncated } = deps.entriesOf(value, available);
      if (entriesTruncated) truncated = true;
      if (depth >= deps.maxDepth) {
        if (entries.length > 0) truncated = true;
        continue;
      }
      ancestors.add(value as object);
      ancestorKeys.push(pathKey);
      stack.push({ kind: 'leave', value: value as object });
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        const [key, child] = entries[index]!;
        stack.push({
          kind: 'visit',
          value: child,
          pathKey: childJsonPathKey(pathKey, key),
          depth: depth + 1,
          keyLabel: String(key),
        });
      }
    }
  }

  return {
    keyMatches,
    valueMatches,
    forceExpand,
    paths,
    orderedMatches,
    truncated,
  };
}
