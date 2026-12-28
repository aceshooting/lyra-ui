import { failure } from './json-bytes.js';
import { checkJsonBounds, resolveLimitValues } from './json-admission.js';
import { parsePointer } from './references.js';
import { snapshotJson } from './schema.js';
import type { JsonValue, LyraGenLimits, LyraGenResult } from './types.js';

interface SurfaceStateLike {
  readonly surfaceId: string;
  readonly revision: number;
  readonly values: JsonValue;
  readonly dirty: readonly string[];
  readonly owners: Readonly<Record<string, unknown>>;
}

/** Binding states that only lost the values of removed fields, each with the state it was made from. */
const prunedFrom = new WeakMap<object, JsonValue>();
/** Record that `next` is `previous` without the values of removed fields, so nobody wrote a value. */
export function markPrunedState(next: JsonValue, previous: JsonValue): void {
  if (next !== null && typeof next === 'object') prunedFrom.set(next, previous);
}
/** Whether `next` was made from `previous` by removing values only, in one step or several. */
export function isPrunedState(next: JsonValue, previous: JsonValue | undefined): boolean {
  let source: JsonValue | undefined = next;
  while (source !== null && typeof source === 'object') {
    source = prunedFrom.get(source);
    if (source !== undefined && source === previous) return true;
  }
  return false;
}

/** Apply several pointer writes on one copy-on-write draft, freezing each copied container once; the result preserves write order. */
export function writePointers(root: JsonValue, writes: readonly (readonly [string, JsonValue])[]): JsonValue {
  const copies = new Set<object>();
  const draftOf = (current: JsonValue | undefined): Record<string, JsonValue> | JsonValue[] => {
    if (current !== null && typeof current === 'object' && copies.has(current)) return current as Record<string, JsonValue> | JsonValue[];
    const copy = Array.isArray(current) ? [...current] : current !== null && typeof current === 'object' ? { ...(current as Record<string, JsonValue>) } : {};
    copies.add(copy);
    return copy;
  };
  let result: JsonValue = root;
  for (const [pointer, value] of writes) {
    const parsed = parsePointer(pointer);
    if (!parsed.ok) throw new TypeError('Invalid state pointer.');
    if (parsed.value.length === 0) { result = value; continue; }
    const top = draftOf(result);
    result = top;
    let container = top;
    parsed.value.forEach((key, index) => {
      let slot: string | number = key;
      if (Array.isArray(container)) {
        slot = Number(key);
        if (!/^(0|[1-9][0-9]*)$/u.test(key) || slot > container.length) throw new TypeError('Invalid array state pointer.');
      }
      if (index === parsed.value.length - 1) { (container as Record<string | number, JsonValue>)[slot] = value; return; }
      const child = draftOf((container as Record<string | number, JsonValue>)[slot]);
      (container as Record<string | number, JsonValue>)[slot] = child;
      container = child;
    });
  }
  for (const copy of copies) Object.freeze(copy);
  return result;
}

export const freezeDirtyPaths = (paths: readonly string[]): readonly string[] => Object.freeze([...new Set(paths)]);

export function setSurfaceStateWithLimits<T extends SurfaceStateLike>(
  state: T,
  pointer: string,
  value: JsonValue,
  expectedRevision: number,
  limits?: Partial<LyraGenLimits>,
): LyraGenResult<T> {
  if (state.revision !== expectedRevision) return failure('revision.conflict', 'The state revision has advanced.');
  if (!Object.hasOwn(state.owners, pointer)) return failure('state.unauthorized', 'Only bound state paths may be edited.');
  const admitted = snapshotJson(value, limits);
  if (!admitted.ok) return admitted;
  try {
    const values = writePointers(state.values, [[pointer, admitted.value]]);
    const exceeded = checkJsonBounds(values, resolveLimitValues(limits));
    if (exceeded) return { ok: false, diagnostics: [exceeded] };
    return { ok: true, value: Object.freeze({ ...state, values, dirty: freezeDirtyPaths([...state.dirty, pointer]) }), diagnostics: [] };
  } catch { return failure('state.pointer', 'State path cannot be materialized.'); }
}
