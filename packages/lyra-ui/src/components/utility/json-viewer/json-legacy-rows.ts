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
  readonly rowIndexByPath: ReadonlyMap<string, number>;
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
  return { rows, truncated, rowIndexByPath };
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
