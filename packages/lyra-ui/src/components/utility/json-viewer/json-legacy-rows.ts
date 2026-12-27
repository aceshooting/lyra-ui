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

/** Puts the closing row and the entries of an expanded container on the stack, in document order. */
function pushContents(
  stack: WalkStep[],
  { value, pathKey, labelPath, depth }: Pick<JsonHeadFlatRow, 'value' | 'pathKey' | 'labelPath' | 'depth'>,
  type: JsonValueType,
  entries: readonly [JsonPathSegment, JsonSnapshotValue][],
): void {
  stack.push({
    kind: 'close',
    key: `${pathKey}:close`,
    depth,
    closeBracket: type === 'array' ? ']' : '}',
    container: value as object,
  });
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const [key, child] = entries[index]!;
    const keyLabel = String(key);
    stack.push({
      kind: 'visit',
      value: child,
      pathKey: childJsonPathKey(pathKey, key),
      labelPath: labelPath === undefined ? keyLabel : `${labelPath}.${keyLabel}`,
      keyLabel,
      depth: depth + 1,
    });
  }
}

/** Turns the steps on `stack` into rows until the stack or the node budget is used up. With
 *  `stopWhenTruncated`, the first thing that has to be left out ends the walk. */
function walkJsonRows(
  stack: WalkStep[],
  ancestors: WeakSet<object>,
  budget: number,
  deps: JsonFlattenDeps,
  stopWhenTruncated: boolean,
): { readonly rows: JsonFlatRow[]; readonly truncated: boolean; readonly remaining: number } {
  const rows: JsonFlatRow[] = [];
  let remaining = budget;
  let truncated = false;
  while (stack.length > 0 && !(truncated && stopWhenTruncated)) {
    const step = stack.pop()!;
    if (step.kind === 'close') {
      ancestors.delete(step.container);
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
      pushContents(stack, step, type, entries);
    }
  }
  return { rows, truncated, remaining };
}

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
  const { rows, truncated, remaining } = walkJsonRows([{
    kind: 'visit',
    value: root,
    pathKey: '[]',
    labelPath: undefined,
    keyLabel: undefined,
    depth: 0,
  }], new WeakSet(), deps.maxNodes, deps, false);
  if (rows.length <= threshold) return null;
  return { rows, truncated, nodeCount: deps.maxNodes - remaining, ...buildJsonRowIndexes(rows) };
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
    const collapsed: JsonFlatRow = { ...head, expanded: false, total: deps.containerSize(head.value) };
    const nextRows = previous.rows.slice(0, headIndex).concat(collapsed, previous.rows.slice(closeIndex + 1));
    return {
      rows: nextRows,
      truncated: false,
      nodeCount: previous.nodeCount - removedNodes,
      ...buildJsonRowIndexes(nextRows),
    };
  }

  const budget = deps.maxNodes - previous.nodeCount;
  const entrySlice = deps.entriesOf(head.value, Math.max(0, budget));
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

  const stack: WalkStep[] = [];
  pushContents(stack, head, head.type, entrySlice.entries);
  const { rows: inserted, truncated, remaining } = walkJsonRows(stack, ancestors, budget, deps, true);
  if (truncated) return undefined;

  const opened: JsonFlatRow = {
    ...head,
    expanded: true,
    total: entrySlice.total,
    entryCountExact: entrySlice.exact && !deps.dataSnapshotTruncated,
  };
  const nextRows = previous.rows.slice(0, headIndex).concat(opened, inserted, previous.rows.slice(headIndex + 1));
  return {
    rows: nextRows,
    truncated: false,
    nodeCount: previous.nodeCount + budget - remaining,
    ...buildJsonRowIndexes(nextRows),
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
