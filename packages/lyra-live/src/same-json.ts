/**
 * Whether two JSON values are equal: arrays item by item, objects by their members in any order. A
 * member that is `undefined` counts as absent, as in JSON text. The walk ends at the first difference,
 * so it goes no deeper than the shallower value.
 */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((item, index) => sameJson(item, b[index]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const members = (value: Record<string, unknown>): string[] => Object.keys(value).filter(key => value[key] !== undefined);
  const keys = members(left);
  return keys.length === members(right).length && keys.every(key => Object.hasOwn(right, key) && sameJson(left[key], right[key]));
}
