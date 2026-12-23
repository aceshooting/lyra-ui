/** Visible row count above which legacy inline JSON projects through `<lr-virtual-list>`. */
const JSON_LEGACY_VIRTUAL_THRESHOLD = 250;

type JsonPathSegment = string | number;
type JsonValueType = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null' | 'undefined';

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

interface JsonHeadFlatRow {
  readonly kind: 'head';
  readonly key: string;
  readonly pathKey: string;
  readonly path: readonly JsonPathSegment[];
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

type WalkStep =
  | {
      readonly kind: 'visit';
      readonly value: JsonSnapshotValue;
      readonly path: readonly JsonPathSegment[];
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
 * Checks whether the currently expanded legacy JSON snapshot exceeds `threshold` visible rows,
 * stopping immediately once `threshold + 1` rows are encountered.
 */
export function exceedsJsonRowThreshold(
  root: JsonSnapshotValue,
  deps: JsonFlattenDeps,
  threshold = JSON_LEGACY_VIRTUAL_THRESHOLD,
): boolean {
  const cap = Math.min(deps.maxNodes, threshold);
  const ancestors = new WeakSet<object>();
  const stack: WalkStep[] = [{ kind: 'visit', value: root, path: [], keyLabel: undefined, depth: 0 }];
  let seen = 0;

  while (stack.length > 0) {
    const step = stack.pop()!;
    if (step.kind === 'close') {
      ancestors.delete(step.container);
      seen += 1;
      if (seen > cap) return true;
      continue;
    }
    seen += 1;
    if (seen > cap) return true;
    const type = deps.valueType(step.value);
    const isContainer = (type === 'object' || type === 'array') && !ancestors.has(step.value as object);
    if (!isContainer || step.depth >= deps.maxDepth) continue;
    const total = deps.containerSize(step.value);
    if (total === 0) continue;
    const pathKey = JSON.stringify(step.path);
    if (!deps.isExpanded(pathKey, step.depth)) continue;

    const needed = cap - seen + 1;
    const { entries } = deps.entriesOf(step.value, needed);
    if (seen + entries.length > cap) return true;
    ancestors.add(step.value as object);
    stack.push({
      kind: 'close',
      key: `${pathKey}:close`,
      depth: step.depth,
      closeBracket: type === 'array' ? ']' : '}',
      container: step.value as object,
    });
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      const [key, child] = entries[index]!;
      stack.push({
        kind: 'visit',
        value: child,
        path: [...step.path, key],
        keyLabel: String(key),
        depth: step.depth + 1,
      });
    }
  }
  return false;
}

/**
 * Projects an admitted JSON snapshot into a flat preorder row list (opening/scalar rows plus
 * closing bracket rows for expanded containers) matching `renderNode()`'s exact node budget,
 * cycle handling, depth cap, and truncation rules.
 */
export function flattenJsonRows(
  root: JsonSnapshotValue,
  deps: JsonFlattenDeps,
): JsonFlatProjection {
  const rows: JsonFlatRow[] = [];
  const rowIndexByPath = new Map<string, number>();
  const ancestors = new WeakSet<object>();
  const stack: WalkStep[] = [{ kind: 'visit', value: root, path: [], keyLabel: undefined, depth: 0 }];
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

    const { value, path, keyLabel, depth } = step;
    const pathKey = JSON.stringify(path);
    const type = deps.valueType(value);
    const isCircular = (type === 'object' || type === 'array') && ancestors.has(value as object);
    const isContainer = (type === 'object' || type === 'array') && !isCircular;
    const total = isContainer ? deps.containerSize(value) : 0;
    const hasEntries = total > 0;
    const withinDepthBudget = depth < deps.maxDepth;
    if (hasEntries && !withinDepthBudget) truncated = true;
    const toggleable = hasEntries && withinDepthBudget;
    const expanded = hasEntries && withinDepthBudget && deps.isExpanded(pathKey, depth);
    const entrySlice = isContainer && expanded
      ? deps.entriesOf(value, Math.max(0, remaining))
      : { entries: [] as readonly [JsonPathSegment, JsonSnapshotValue][], truncated: false, total, exact: true };
    if (entrySlice.truncated) truncated = true;
    const entryCountExact = entrySlice.exact && !deps.dataSnapshotTruncated;

    rowIndexByPath.set(pathKey, rows.length);
    rows.push({
      kind: 'head',
      key: pathKey,
      pathKey,
      path,
      keyLabel,
      value,
      type,
      depth,
      isCircular,
      isContainer,
      toggleable,
      expanded,
      hasEntries,
      total: entrySlice.total,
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
      for (let index = entrySlice.entries.length - 1; index >= 0; index -= 1) {
        const [key, child] = entrySlice.entries[index]!;
        stack.push({
          kind: 'visit',
          value: child,
          path: [...path, key],
          keyLabel: String(key),
          depth: depth + 1,
        });
      }
    }
  }

  return { rows, truncated, rowIndexByPath };
}
