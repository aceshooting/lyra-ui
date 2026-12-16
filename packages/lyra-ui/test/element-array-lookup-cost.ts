import { searchComparisons } from './array-membership-cost.js';

/** Counts identity comparisons on dense arrays that hold a fixture element during one synchronous pass. */
export function measureElementArrayLookups(elements: readonly Element[], operation: () => void): number {
  const owned = new Set<unknown>(elements);
  const includes = Array.prototype.includes;
  const indexOf = Array.prototype.indexOf;
  let comparisons = 0;
  const count = (array: unknown[], method: 'includes' | 'indexOf', value: unknown, fromIndex: number | undefined) => {
    if (array.some(entry => owned.has(entry))) comparisons += searchComparisons(array, method, value, fromIndex);
  };
  Array.prototype.includes = function (this: unknown[], value: unknown, fromIndex?: number): boolean {
    count(this, 'includes', value, fromIndex);
    return includes.call(this, value, fromIndex);
  };
  // An explicit `undefined` start searches from zero, as an omitted one does.
  Array.prototype.indexOf = function (this: unknown[], value: unknown, fromIndex?: number): number {
    count(this, 'indexOf', value, fromIndex);
    return indexOf.call(this, value, fromIndex);
  };
  try { operation(); return comparisons; }
  finally { Array.prototype.includes = includes; Array.prototype.indexOf = indexOf; }
}
