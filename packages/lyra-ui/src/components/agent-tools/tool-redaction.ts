import {
  getOwnDataDescriptor,
  isPlainDataRecord,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../internal/data-descriptors.js';

/**
 * Bounded, prototype-safe masking of a tool invocation's `args`/`result`/`error` payloads, shared by
 * every component that renders a `ToolInvocation`'s payload (`<lr-tool-timeline>`,
 * `<lr-tool-call-block>`, `<lr-message-parts>`), so one `redactedFields` list masks the same
 * fields wherever the invocation appears.
 *
 * Paths are dotted and rooted at `args`, `result` or `error`; a bare root masks the whole branch,
 * arrays are walked by numeric index, and a path with no matching field is a no-op. Every ceiling
 * fails closed to the placeholder: more than 100 paths, a path deeper than 64 segments or longer
 * than 4,096 characters, or a walk visiting more than 10,000 nodes.
 *
 * @internal
 */
export const MAX_REDACTION_PATHS = 100;
/** @internal */
export const MAX_REDACTION_DEPTH = 64;
/** @internal */
export const MAX_REDACTION_NODES = 10_000;
/** @internal */
export const MAX_REDACTION_PATH_CHARACTERS = 4_096;

/** The shared "no paths" projection; identity-stable so memoized callers keep hitting.
 *
 * @internal
 */
export const EMPTY_REDACTION_PATHS: readonly unknown[] = Object.freeze([]);

/** A projection longer than the path ceiling, so every branch it reaches renders the placeholder.
 *  Callers substitute it wherever a path list is unreadable and must fail closed.
 *
 * @internal
 */
export const TOO_MANY_REDACTION_PATHS: readonly unknown[] = Object.freeze(
  new Array<unknown>(MAX_REDACTION_PATHS + 1),
);

/**
 * Snapshots a caller-supplied `redactedFields` value through own data descriptors only, so no
 * accessor ever runs. A non-array means "no paths". Returns `undefined` when the array itself is
 * unreadable (an accessor index, a hostile `length`), which each caller turns into its own
 * fail-closed rule.
 *
 * @internal
 */
export function projectedRedactionFields(value: unknown): readonly unknown[] | undefined {
  try {
    if (!Array.isArray(value)) return EMPTY_REDACTION_PATHS;
    const lengthDescriptor = getOwnDataDescriptor(value, 'length');
    if (
      lengthDescriptor === MISSING_OWN_DATA_DESCRIPTOR ||
      lengthDescriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof lengthDescriptor.value !== 'number' ||
      !Number.isSafeInteger(lengthDescriptor.value) ||
      lengthDescriptor.value < 0
    )
      return undefined;
    if (lengthDescriptor.value > MAX_REDACTION_PATHS) return TOO_MANY_REDACTION_PATHS;
    const fields: unknown[] = [];
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      const field = getOwnDataDescriptor(value, String(index));
      if (field === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
      fields.push(field === MISSING_OWN_DATA_DESCRIPTOR ? undefined : field.value);
    }
    return Object.freeze(fields);
  } catch {
    return undefined;
  }
}

/** Shared state of one `redactField()` walk. */
interface RedactionWalk {
  readonly exactPaths: ReadonlySet<string>;
  readonly ancestorPrefixes: ReadonlySet<string>;
  readonly placeholder: string;
  readonly budget: { nodes: number };
  /** Every object a redaction path passes through, read before the walk starts. */
  readonly pathOriginals: ReadonlySet<object>;
  /** The keys each path original has masked, whichever route later reaches that object. */
  readonly maskedKeys: ReadonlyMap<object, ReadonlySet<string>>;
  /** Original object -> its redacted clone, the placeholder, or itself when nothing changed. */
  readonly clones: Map<object, unknown>;
  /** Off-path objects already proven unable to reach any path original. */
  readonly unreachable: Set<object>;
}

type Reachability = 'reaches' | 'clear' | 'unknown';

function isWalkable(value: unknown): value is object {
  return value !== null && typeof value === 'object';
}

/**
 * Walks every redaction path through own data descriptors and records each object it passes
 * through, plus the final key it masks on its parent. The walk then masks those keys on that
 * object wherever it reappears (an alias or an indirect cycle), not only at the path's position.
 */
function collectPathTargets(
  value: unknown,
  root: string,
  paths: readonly string[],
): { pathOriginals: Set<object>; maskedKeys: Map<object, Set<string>> } {
  const pathOriginals = new Set<object>();
  const maskedKeys = new Map<object, Set<string>>();
  for (const path of paths) {
    if (path === root) continue;
    const segments = path.slice(root.length + 1).split('.');
    let current: unknown = value;
    for (let index = 0; index < segments.length; index++) {
      if (!isWalkable(current)) break;
      pathOriginals.add(current);
      const key = segments[index]!;
      if (index === segments.length - 1) {
        let keys = maskedKeys.get(current);
        if (!keys) {
          keys = new Set<string>();
          maskedKeys.set(current, keys);
        }
        keys.add(key);
        break;
      }
      const descriptor = getOwnDataDescriptor(current, key);
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) break;
      current = descriptor.value;
    }
  }
  return { pathOriginals, maskedKeys };
}

/**
 * Whether an off-path object can reach a path original (or an object already cloned because it
 * does) through own data properties. Shares the walk's node budget; running out, an unreadable
 * key list, or an enumerable accessor (whose return value cannot be inspected without running it)
 * answers `unknown`, which the caller fails closed on.
 */
function reachesPathOriginal(start: object, walk: RedactionWalk): Reachability {
  const visited = new Set<object>([start]);
  const stack: object[] = [start];
  while (stack.length > 0) {
    const current = stack.pop()!;
    if (walk.pathOriginals.has(current)) return 'reaches';
    const clone = walk.clones.get(current);
    if (clone !== undefined && clone !== current) return 'reaches';
    if (walk.unreachable.has(current)) continue;
    if (walk.budget.nodes >= MAX_REDACTION_NODES) return 'unknown';
    walk.budget.nodes++;
    let keys: string[];
    try {
      keys = Object.getOwnPropertyNames(current);
    } catch {
      return 'unknown';
    }
    for (const key of keys) {
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(current, key);
      } catch {
        return 'unknown';
      }
      if (!descriptor) continue;
      if (!Object.hasOwn(descriptor, 'value')) {
        // A non-enumerable accessor (an Error's own `stack` in some engines) is never copied or
        // rendered; an enumerable one could return anything.
        if (descriptor.enumerable) return 'unknown';
        continue;
      }
      const child: unknown = descriptor.value;
      if (isWalkable(child) && !visited.has(child)) {
        visited.add(child);
        stack.push(child);
      }
    }
  }
  for (const object of visited) walk.unreachable.add(object);
  return 'clear';
}

/**
 * Returns `value` with every leaf/branch that `exactPaths` names below `currentPath` (`null` once
 * the walk has left every redaction path) replaced by the placeholder. Own enumerable keys are read
 * through descriptors only so untrusted accessors never run, and arrays are walked by numeric-index
 * path segments (`args.rows.0.ssn`). Every object a path passes through is cloned once and reused
 * wherever it reappears -- a back-edge, an indirect cycle or an off-path alias -- with its masked
 * keys applied; an off-path subtree that cannot reach one of those objects keeps its original
 * reference, and one whose reachability cannot be settled within the budget fails closed. Non-plain
 * objects with no changed own enumerable fields remain opaque leaves.
 */
function redactBranch(value: unknown, currentPath: string | null, walk: RedactionWalk, depth: number): unknown {
  const { placeholder, budget } = walk;
  if (currentPath !== null && walk.exactPaths.has(currentPath)) return placeholder;
  if (depth >= MAX_REDACTION_DEPTH || budget.nodes >= MAX_REDACTION_NODES) return placeholder;
  budget.nodes++;
  if (!isWalkable(value)) return value;
  const onPath = currentPath !== null && walk.ancestorPrefixes.has(currentPath);
  const memo = walk.clones.get(value);
  if (memo !== undefined) {
    // A path position whose object the pre-walk never saw there means the source answered two
    // reads differently; the memoized clone may lack this position's masks.
    if (onPath && !walk.pathOriginals.has(value)) return placeholder;
    return memo;
  }
  if (!onPath) {
    const reach = reachesPathOriginal(value, walk);
    if (reach === 'unknown') return placeholder;
    if (reach === 'clear') return value;
  }
  return cloneBranch(value, onPath ? currentPath : null, walk, depth);
}

function cloneBranch(value: object, currentPath: string | null, walk: RedactionWalk, depth: number): unknown {
  const { placeholder, budget, clones, exactPaths } = walk;
  const fail = (): string => {
    clones.set(value, placeholder);
    return placeholder;
  };
  const masked = walk.maskedKeys.get(value);
  const isMasked = (key: string): boolean =>
    (currentPath !== null && exactPaths.has(`${currentPath}.${key}`)) || (masked?.has(key) ?? false);
  const childPath = (key: string): string | null => (currentPath === null ? null : `${currentPath}.${key}`);
  let array: unknown[] | null = null;
  try {
    if (Array.isArray(value)) array = value;
  } catch {
    return fail();
  }
  if (array) {
    const length = readOwnArrayLength(array);
    if (length === undefined) return fail();
    const result: unknown[] = [];
    clones.set(array, result);
    try {
      for (let index = 0; index < length; index++) {
        if (budget.nodes >= MAX_REDACTION_NODES) return fail();
        const key = String(index);
        if (isMasked(key)) {
          result.push(placeholder);
          continue;
        }
        const descriptor = getOwnDataDescriptor(array, key);
        if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return fail();
        const item = descriptor === MISSING_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
        result.push(redactBranch(item, childPath(key), walk, depth + 1));
      }
      return result;
    } catch {
      return fail();
    }
  }
  try {
    Object.getPrototypeOf(value);
  } catch {
    return fail();
  }
  const plain = isPlainDataRecord(value);
  let keys: string[];
  try {
    keys = Object.getOwnPropertyNames(value);
  } catch {
    return fail();
  }
  const result = Object.create(null) as Record<string, unknown>;
  clones.set(value, result);
  let visited = false;
  let changed = false;
  try {
    for (const key of keys) {
      const rawDescriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!rawDescriptor?.enumerable) continue;
      visited = true;
      if (budget.nodes >= MAX_REDACTION_NODES) return fail();
      if (isMasked(key)) {
        result[key] = placeholder;
        changed = true;
        continue;
      }
      const descriptor = getOwnDataDescriptor(value, key);
      if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) return fail();
      const raw = descriptor === MISSING_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
      const redacted = redactBranch(raw, childPath(key), walk, depth + 1);
      if (!Object.is(redacted, raw)) changed = true;
      result[key] = redacted;
    }
  } catch {
    return fail();
  }
  if (!plain && (!visited || !changed)) {
    clones.set(value, value);
    return value;
  }
  return result;
}

/** Masks one payload branch rooted at `root`. A no-op (returns `value` unchanged) whenever no path
 *  targets `root`, so the common unredacted case never allocates a clone.
 *
 * @internal
 */
export function redactField(value: unknown, root: string, paths: readonly unknown[], placeholder: string): unknown {
  if (paths.length === 0) return value;
  if (paths.length > MAX_REDACTION_PATHS) return placeholder;
  const relevant: string[] = [];
  for (const path of paths) {
    if (typeof path !== 'string' || path.length > MAX_REDACTION_PATH_CHARACTERS) return placeholder;
    if (path !== root && !path.startsWith(`${root}.`)) continue;
    if (path.split('.').length - 1 > MAX_REDACTION_DEPTH) return placeholder;
    relevant.push(path);
  }
  if (relevant.length === 0) return value;
  const exactPaths = new Set<string>(relevant);
  const ancestorPrefixes = new Set<string>();
  for (const path of relevant) {
    let dot = path.indexOf('.');
    while (dot !== -1) {
      ancestorPrefixes.add(path.slice(0, dot));
      dot = path.indexOf('.', dot + 1);
    }
  }
  if (exactPaths.has(root)) return placeholder;
  const { pathOriginals, maskedKeys } = collectPathTargets(value, root, relevant);
  return redactBranch(value, root, {
    exactPaths,
    ancestorPrefixes,
    placeholder,
    budget: { nodes: 0 },
    pathOriginals,
    maskedKeys,
    clones: new Map<object, unknown>(),
    unreachable: new Set<object>(),
  }, 0);
}

/** The three payloads of one tool invocation, as a caller currently holds them.
 *
 * @internal
 */
export interface ToolDetailSource {
  readonly args: unknown;
  readonly result: unknown;
  readonly error: unknown;
}

/** One memoized redaction: the five inputs it was computed from, plus the masked payloads.
 *
 * @internal
 */
export interface RedactedToolDetail {
  readonly sourceArgs: unknown;
  readonly sourceResult: unknown;
  readonly sourceError: unknown;
  readonly sourcePaths: readonly unknown[];
  readonly placeholder: string;
  readonly args: unknown;
  readonly result: unknown;
  readonly error: unknown;
}

/**
 * Masks `source` with the projected `paths`, reusing `previous` untouched -- with no payload reads
 * at all -- when all five inputs (the three payload identities, the path projection identity and
 * the placeholder) are unchanged. An `undefined` result or error passes through as `undefined`,
 * so "no result yet" never turns into a visible placeholder.
 *
 * @internal
 */
export function redactToolDetail(
  source: ToolDetailSource,
  paths: readonly unknown[],
  placeholder: string,
  previous?: RedactedToolDetail,
): RedactedToolDetail {
  const { args, result, error } = source;
  if (
    previous
    && Object.is(previous.sourceArgs, args)
    && Object.is(previous.sourceResult, result)
    && Object.is(previous.sourceError, error)
    && previous.sourcePaths === paths
    && previous.placeholder === placeholder
  ) {
    return previous;
  }
  return Object.freeze({
    sourceArgs: args,
    sourceResult: result,
    sourceError: error,
    sourcePaths: paths,
    placeholder,
    args: redactField(args, 'args', paths, placeholder),
    result: result === undefined ? undefined : redactField(result, 'result', paths, placeholder),
    error: error === undefined ? undefined : redactField(error, 'error', paths, placeholder),
  });
}
