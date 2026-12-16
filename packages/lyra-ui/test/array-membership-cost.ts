/**
 * The comparisons a native search makes on an array without holes: every entry from `fromIndex` up to
 * the first match. `includes` finds `NaN`; `indexOf` never does.
 */
export function searchComparisons(
  array: readonly unknown[], method: 'includes' | 'indexOf', value: unknown, fromIndex: number | undefined,
): number {
  const offset = Math.trunc(Number(fromIndex)) || 0;
  const start = offset < 0 ? Math.max(0, array.length + offset) : Math.min(offset, array.length);
  for (let index = start; index < array.length; index++) {
    const entry = array[index];
    if (entry === value || (method === 'includes' && entry !== entry && value !== value)) return index - start + 1;
  }
  return array.length - start;
}

/** Measures matching work only on arrays that hold one of a fixture's distinctly prefixed strings. */
export function measureArrayMembership<T>(prefix: string, operation: () => T): { value: T; comparisons: number } {
  const original = Array.prototype.includes;
  let comparisons = 0;
  Array.prototype.includes = function (this: unknown[], value: unknown, fromIndex?: number): boolean {
    if (this.some(entry => typeof entry === 'string' && entry.startsWith(prefix))) {
      comparisons += searchComparisons(this, 'includes', value, fromIndex);
    }
    return original.call(this, value, fromIndex);
  };
  try {
    return { value: operation(), comparisons };
  } finally {
    Array.prototype.includes = original;
  }
}
