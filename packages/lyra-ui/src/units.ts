import { getNumberFormat, resolveIntlLocale } from './internal/intl-cache.js';
import { snapshotSelectionCatalog, normalizeSelectionValue, type SelectionCatalogRow } from './internal/selection-catalog.js';

// ECMA-402, Table 2: single units sanctioned for use in ECMAScript.
// https://tc39.es/ecma402/#table-sanctioned-single-unit-identifiers
const unitCodes = [
  'acre', 'bit', 'byte', 'celsius', 'centimeter', 'day', 'degree', 'fahrenheit',
  'fluid-ounce', 'foot', 'gallon', 'gigabit', 'gigabyte', 'gram', 'hectare', 'hour',
  'inch', 'kilobit', 'kilobyte', 'kilogram', 'kilometer', 'liter', 'megabit',
  'megabyte', 'meter', 'microsecond', 'mile', 'mile-scandinavian', 'milliliter',
  'millimeter', 'millisecond', 'minute', 'month', 'nanosecond', 'ounce', 'percent',
  'petabyte', 'pound', 'second', 'stone', 'terabit', 'terabyte', 'week', 'yard', 'year',
] as const;

export type LyraUnitCode = typeof unitCodes[number];
/** Frozen standard simple-unit catalog. Custom and compound units may be supplied separately. */
export const UNIT_CODES: readonly LyraUnitCode[] = Object.freeze(unitCodes);
export interface LyraUnitEntry {
  readonly code: string;
  readonly label?: string | undefined;
  readonly symbol?: string | undefined;
  readonly group?: string | undefined;
  readonly disabled?: boolean | undefined;
}
export type LyraUnitCatalog = readonly string[] | readonly LyraUnitEntry[];

const MAX_UNIT_NAME_ENTRIES = 1024;
const unitNames = /* @__PURE__ */ new Map<string, readonly [name: string, symbol: string]>();

const UNSPACED_SCRIPT = String.raw`[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u30fc]`;
const ENDS_UNSPACED = new RegExp(`${UNSPACED_SCRIPT}$`, 'u');
const STARTS_UNSPACED = new RegExp(`^${UNSPACED_SCRIPT}`, 'u');
const STARTS_WORD = /^[\p{L}\p{N}]/u;

/**
 * Joins the unit text of a formatted `1`. Some locales write the unit on both sides of the number
 * (`摂氏 1 度`, `시속 1킬로미터`, `maili 1 ya skandinavia`). What separated the number from the unit
 * leaves with it, and one space stays only where the two halves are separate words: never beside a
 * script written without spaces or before a symbol (`km 1/saa`), and in a simple unit only when the
 * number was spaced on both sides, because text written against the number is a suffix (`섭씨 1도`).
 */
function extractUnitText(parts: readonly Intl.NumberFormatPart[], compound: boolean): string {
  let text = '';
  let before = '';
  let after = '';
  let acrossNumber = false;
  for (const { type, value } of parts) {
    if (type === 'unit') {
      if (text === '') text = value;
      else if (!acrossNumber) text += before + value;
      else {
        const spaced = compound ? /\s/u.test(before + after) : /\s/u.test(before) && /\s/u.test(after);
        const words = STARTS_WORD.test(value) && !(ENDS_UNSPACED.test(text) && STARTS_UNSPACED.test(value));
        text += (spaced && words ? ' ' : '') + value;
      }
      before = after = '';
      acrossNumber = false;
    } else if (type !== 'literal') acrossNumber = true;
    else if (acrossNumber) after += value;
    else before += value;
  }
  return text;
}

/** One long and one short formatter per unit, resolved once per locale and unit outside the shared formatter cache. */
function unitNamesFor(safeLocale: string, code: string): readonly [string, string] {
  const key = `${safeLocale}\u0000${code}`;
  let names = unitNames.get(key);
  if (names) {
    if (unitNames.size >= MAX_UNIT_NAME_ENTRIES) {
      unitNames.delete(key);
      unitNames.set(key, names);
    }
    return names;
  }
  let name = code;
  let symbol = code;
  const part = (unitDisplay: 'long' | 'short') =>
    extractUnitText(getNumberFormat(safeLocale, { style: 'unit', unit: code, unitDisplay }, false).formatToParts(1), code.includes('-per-')) || code;
  try {
    name = part('long');
    symbol = part('short');
  } catch { /* Custom units use supplied display text or their stable identifier. */ }
  if (unitNames.size >= MAX_UNIT_NAME_ENTRIES) {
    const oldest = unitNames.keys().next().value;
    if (oldest !== undefined) unitNames.delete(oldest);
  }
  unitNames.set(key, (names = [name, symbol]));
  return names;
}

/** Resolve localized singular names and symbols without converting a measurement. */
export function resolveUnitNames(units: LyraUnitCatalog, locale: string): readonly SelectionCatalogRow[] {
  const entries = snapshotSelectionCatalog(units, normalizeSelectionValue) ?? [];
  const safeLocale = resolveIntlLocale(locale);
  return Object.freeze(entries.map((entry) => {
    const [name, symbol] = unitNamesFor(safeLocale, entry.code);
    const label = entry.label ?? name;
    return Object.freeze({ ...entry, label, symbol: entry.symbol ?? symbol,
      searchText: [entry.code, name, label, symbol, entry.symbol ?? ''].join(' ') });
  }));
}
