/**
 * The one ordering contract shared by table, data grid and document library: missing values
 * (null, undefined, NaN, invalid Date) sort last in BOTH directions, numbers compare numerically,
 * everything else compares by locale-aware numeric collation (`item2` before `item10`).
 */
import { isDateObject } from './dom-guards.js';
import { getCollator } from './intl-cache.js';

const MAX_COLLATORS = 16;
const MAX_CACHEABLE_LOCALE_LENGTH = 512;
const NUMERIC_COLLATOR_OPTIONS: Intl.CollatorOptions = Object.freeze({ numeric: true });
const numericCollators = new Map<string, Intl.Collator>();
let lastLocale: string | undefined;
let lastCollator: Intl.Collator | undefined;

function numericCollator(locale: string): Intl.Collator {
  if (locale === lastLocale && lastCollator) return lastCollator;
  if (locale.length > MAX_CACHEABLE_LOCALE_LENGTH) {
    return getCollator(locale, NUMERIC_COLLATOR_OPTIONS);
  }
  let collator = numericCollators.get(locale);
  if (collator) {
    numericCollators.delete(locale);
    numericCollators.set(locale, collator);
  } else {
    collator = getCollator(locale, NUMERIC_COLLATOR_OPTIONS);
    if (numericCollators.size >= MAX_COLLATORS) {
      const oldest = numericCollators.keys().next().value;
      if (oldest !== undefined) numericCollators.delete(oldest);
    }
    numericCollators.set(locale, collator);
  }
  lastLocale = locale;
  lastCollator = collator;
  return collator;
}

/** Folds null, undefined, non-finite numbers and invalid dates into `null` ("missing"). NaN would otherwise make a comparator self-inconsistent. */
export function normalizeSortValue(v: unknown): unknown {
  if (v === undefined || v === null) return null;
  if (typeof v === 'number' && !Number.isFinite(v)) return null;
  // A brand check rather than `instanceof`, so a Date from another realm (an iframe, a worker
  // message) still sorts as a time.
  if (isDateObject(v) && Number.isNaN(Date.prototype.getTime.call(v))) return null;
  return v;
}

/**
 * Compares two values ascending (`dir` 1) or descending (`dir` -1). Missing values always come
 * last, regardless of `dir`; two missing values compare equal.
 */
export function compareNullable(a: unknown, b: unknown, dir: 1 | -1, locale: string): number {
  const left = normalizeSortValue(a);
  const right = normalizeSortValue(b);
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  if (typeof left === 'number' && typeof right === 'number') {
    return left === right ? 0 : (left < right ? -1 : 1) * dir;
  }
  if (typeof left === 'bigint' && typeof right === 'bigint') {
    return left === right ? 0 : (left < right ? -1 : 1) * dir;
  }
  if (isDateObject(left) && isDateObject(right)) {
    const l = Date.prototype.getTime.call(left);
    const r = Date.prototype.getTime.call(right);
    return l === r ? 0 : (l < r ? -1 : 1) * dir;
  }
  const cmp = numericCollator(locale).compare(String(left), String(right));
  return cmp === 0 ? 0 : cmp * dir;
}
