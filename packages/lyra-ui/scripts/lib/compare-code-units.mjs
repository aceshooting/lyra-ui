/**
 * Orders strings by UTF-16 code unit, like `Array.prototype.sort()` without a comparator. Generated
 * files are compared byte for byte, and `localeCompare()` orders by the locale of the machine.
 */
export function compareCodeUnits(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}
