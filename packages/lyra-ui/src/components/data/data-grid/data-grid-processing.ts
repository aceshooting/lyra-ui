import { compareNullable } from '../../../internal/sort-compare.js';
import { foldSearchText } from '../../../internal/search-haystack.js';
import { parseIsoDate, localDate } from '../../../internal/calendar-date.js';
import {
  getOwnDataDescriptor,
  ownDataDescriptorValue,
  readOwnArrayLength,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { readDateEpochMs } from '../../../internal/dom-guards.js';
import { getCollator, resolveIntlLocale } from '../../../internal/intl-cache.js';
import { escapeDelimitedField, type LyraCsvDecimal } from '../../../internal/csv.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { formatSafeText, MAX_DATA_GRID_COLUMN_ENTRIES } from './data-grid-support.js';
import type {
  DataGridColumn,
  DataGridCsvOptions,
  DataGridFilter,
  DataGridFilterType,
  DataGridSortingState,
} from './data-grid-types.js';

export function columnId<Row>(column: DataGridColumn<Row>, _index: number): string {
  if (typeof column.id === 'string' && column.id.trim() !== '') return column.id;
  if (typeof column.field === 'string' && column.field.trim() !== '') return column.field;
  return '';
}

export function pathValue(value: unknown, path: string): unknown {
  if (!path || typeof value !== 'object' || value === null) return undefined;
  if (!path.includes('.')) return (value as Record<string, unknown>)[path];
  let current: unknown = value;
  for (const segment of path.split('.')) {
    if (typeof current !== 'object' || current === null) return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

export function columnValue<Row>(column: DataGridColumn<Row>, row: Row): unknown {
  if (column.value) return column.value(row);
  return column.field ? pathValue(row, column.field) : undefined;
}

export function makePathReader(path: string): (row: unknown) => unknown {
  if (!path.includes('.')) {
    return (row) => (typeof row === 'object' && row !== null ? (row as Record<string, unknown>)[path] : undefined);
  }
  const segments = path.split('.');
  return (row) => {
    let current: unknown = row;
    for (let index = 0; index < segments.length; index += 1) {
      if (typeof current !== 'object' || current === null) return undefined;
      current = (current as Record<string, unknown>)[segments[index]!];
    }
    return current;
  };
}

export function makeColumnReader<Row>(column: DataGridColumn<Row>): (row: Row) => unknown {
  if (column.value) return column.value;
  return column.field ? makePathReader(column.field) : () => undefined;
}

function comparableText(value: unknown): string {
  return formatSafeText(value, ' ');
}

function numericDate(value: unknown): number | undefined {
  const timestamp = readDateEpochMs(value);
  if (timestamp !== undefined) {
    return Number.isFinite(timestamp) ? timestamp : undefined;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

export function finiteValue(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string' && value.trim() !== '') {
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
  }
  return undefined;
}

export function filterList(value: unknown): readonly unknown[] | undefined {
  if (isRuntimeArray(value)) {
    // An own iterator is the caller's chosen enumeration: read through it, bounded, keeping the
    // admitted prefix when it throws.
    const iterator = getOwnDataDescriptor(value, Symbol.iterator);
    if (
      iterator !== MISSING_OWN_DATA_DESCRIPTOR &&
      iterator !== UNSAFE_OWN_DATA_DESCRIPTOR &&
      typeof iterator.value === 'function'
    ) {
      const items: unknown[] = [];
      try {
        for (const entry of value) {
          if (items.length >= MAX_DATA_GRID_COLUMN_ENTRIES) break;
          items.push(entry);
        }
      } catch {
        // Keep the admitted prefix.
      }
      return items;
    }
    const rawLength = readOwnArrayLength(value);
    if (rawLength === undefined) return [];
    const length = Math.min(rawLength, MAX_DATA_GRID_COLUMN_ENTRIES);
    // Positions are kept (a hole stays a hole) so a range's `[start, end]` slots never shift.
    const items: unknown[] = [];
    let end = length;
    for (let index = 0; index < length; index += 1) {
      const descriptor = getOwnDataDescriptor(value, String(index));
      if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) {
        end = index;
        break;
      }
      if (descriptor !== MISSING_OWN_DATA_DESCRIPTOR) items[index] = descriptor.value;
    }
    items.length = end;
    return items;
  }
  if (value === null || typeof value !== 'object') return undefined;
  try {
    const iterator = Set.prototype.values.call(value) as IterableIterator<unknown>;
    const items: unknown[] = [];
    for (let count = 0; count < MAX_DATA_GRID_COLUMN_ENTRIES; count += 1) {
      const step = iterator.next();
      if (step.done) break;
      items.push(step.value);
    }
    return items;
  } catch {
    return undefined;
  }
}

function valuesFromFilter(value: unknown): readonly unknown[] {
  return filterList(value) ?? (value == null || value === '' ? [] : [value]);
}

function valuesFromCell(value: unknown): readonly unknown[] {
  return filterList(value) ?? [value];
}

function sameValue(left: unknown, right: unknown, collator: () => Intl.Collator): boolean {
  if (Object.is(left, right)) return true;
  return collator().compare(
    comparableText(left),
    comparableText(right),
  ) === 0;
}

function localCalendarDay(value: unknown): number | undefined {
  const parts = typeof value === 'string' ? parseIsoDate(value.trim()) : undefined;
  return parts ? localDate(parts.y, parts.m - 1, parts.d).getTime() : undefined;
}

function matchesRange(value: unknown, filter: unknown, date: boolean): boolean {
  if (!isRuntimeArray(filter)) return true;
  const rawStart = ownDataDescriptorValue(getOwnDataDescriptor(filter, '0'));
  const rawEnd = ownDataDescriptorValue(getOwnDataDescriptor(filter, '1'));
  const read = date
    ? (candidate: unknown) => localCalendarDay(candidate) ?? numericDate(candidate)
    : finiteValue;
  const current = read(value);
  if (current === undefined) return false;
  const start = read(rawStart);
  const end = read(rawEnd);
  if (start !== undefined && current < start) return false;
  if (end !== undefined) {
    if (date) {
      const inclusiveEnd = new Date(end);
      inclusiveEnd.setHours(23, 59, 59, 999);
      if (current > inclusiveEnd.getTime()) return false;
    } else if (current > end) return false;
  }
  return true;
}

/**
 * One column filter as a row predicate. Everything that depends only on the filter -- the resolved
 * locale, the collator, the needle list and the folded needle -- is prepared once here rather than
 * once per row.
 */
function filterPredicate<Row>(
  column: DataGridColumn<Row>,
  filter: unknown,
  locale: string,
): (row: Row) => boolean {
  const { filterFn } = column;
  if (filterFn) return (row) => {
    const value = columnValue(column, row);
    return Boolean(filterFn(value, filter, row));
  };
  const type: DataGridFilterType = column.filterType ?? 'text';
  if (type === 'number-range') return (row) => matchesRange(columnValue(column, row), filter, false);
  if (type === 'date-range') return (row) => matchesRange(columnValue(column, row), filter, true);
  const intlLocale = resolveIntlLocale(locale);
  let collator: Intl.Collator | undefined;
  const comparison = (): Intl.Collator =>
    collator ??= getCollator(intlLocale, { sensitivity: 'base', numeric: true });
  if (type === 'equals') {
    const filterText = comparableText(filter);
    return (row) => comparison().compare(comparableText(columnValue(column, row)), filterText) === 0;
  }

  const needles = valuesFromFilter(filter);
  if (needles.length === 0) return () => true;
  if (type === 'set' || type === 'includes-any') {
    return (row) => {
      const values = valuesFromCell(columnValue(column, row));
      return needles.some((needle) => values.some((candidate) => sameValue(candidate, needle, comparison)));
    };
  }
  if (type === 'includes-all') {
    return (row) => {
      const values = valuesFromCell(columnValue(column, row));
      return needles.every((needle) => values.some((candidate) => sameValue(candidate, needle, comparison)));
    };
  }

  const needle = foldSearchText(comparableText(filter), intlLocale);
  return (row) => foldSearchText(comparableText(columnValue(column, row)), intlLocale).includes(needle);
}

export function matchesFilter<Row>(
  row: Row,
  column: DataGridColumn<Row>,
  filter: unknown,
  locale: string,
): boolean {
  return filterPredicate(column, filter, locale)(row);
}

/** A lazy folded cell corpus; callers replace it when canonical rows or locale change. */
export function textFilterCorpus<Row>(locale: string): {
  (column: DataGridColumn<Row>, row: Row): string;
  readonly forColumn: (column: DataGridColumn<Row>) => (row: Row) => string;
} {
  const intlLocale = resolveIntlLocale(locale);
  const asciiSafe = isAsciiSearchLocale(intlLocale);
  const columns = new Map<DataGridColumn<Row>, (row: Row) => string>();
  const forColumn = (column: DataGridColumn<Row>): ((row: Row) => string) => {
    let resolver = columns.get(column);
    if (resolver) return resolver;
    const foldedStrings = new Map<string, string>();
    const directField =
      !column.value && column.field && !column.field.includes('.') ? column.field : null;
    const read =
      directField !== null
        ? (row: Row): unknown => (row as Record<string, unknown> | null)?.[directField]
        : makeColumnReader(column);
    let cells: Map<Row, string> | undefined;
    const foldString = (value: string): string | undefined => {
      const cached = foldedStrings.get(value);
      if (cached !== undefined) return cached;
      if (foldedStrings.size >= 4_096) return undefined;
      const folded = foldCellSearchText(value, intlLocale, asciiSafe);
      foldedStrings.set(value, folded);
      return folded;
    };
    resolver = (row: Row): string => {
      if (directField !== null) {
        const value = read(row);
        if (typeof value === 'string') {
          const folded = foldString(value);
          if (folded !== undefined) return folded;
        }
        cells ??= new Map<Row, string>();
        let text = cells.get(row);
        if (text === undefined) {
          text = foldSearchValue(value, intlLocale, asciiSafe);
          cells.set(row, text);
        }
        return text;
      }
      cells ??= new Map<Row, string>();
      let text = cells.get(row);
      if (text === undefined) {
        const value = read(row);
        text =
          (typeof value === 'string' ? foldString(value) : undefined) ??
          foldSearchValue(value, intlLocale, asciiSafe);
        cells.set(row, text);
      }
      return text;
    };
    columns.set(column, resolver);
    return resolver;
  };
  const lookup = (column: DataGridColumn<Row>, row: Row): string => forColumn(column)(row);
  lookup.forColumn = forColumn;
  return lookup;
}

function identityIndices(count: number): Uint32Array {
  const out = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) out[i] = i;
  return out;
}

function compileFilterPredicates<Row>(
  columns: readonly DataGridColumn<Row>[],
  filters: readonly DataGridFilter[],
  locale: string,
  textFor?: ((column: DataGridColumn<Row>, row: Row) => string) & {
    readonly forColumn?: (column: DataGridColumn<Row>) => (row: Row) => string;
  },
): Array<(row: Row) => boolean> {
  const byId = new Map(columns.map((column, index) => [columnId(column, index), column]));
  const intlLocale = resolveIntlLocale(locale);
  const asciiSafe = isAsciiSearchLocale(intlLocale);
  return filters.flatMap((filter) => {
    const column = byId.get(filter.id);
    if (!column) return [];
    if (!column.filterFn && (column.filterType === undefined || column.filterType === 'text')) {
      if (valuesFromFilter(filter.value).length === 0) return [(_row: Row) => true];
      const needle = foldCellSearchText(comparableText(filter.value), intlLocale, asciiSafe);
      if (textFor?.forColumn) {
        const readFolded = textFor.forColumn(column);
        return [(row: Row) => readFolded(row).includes(needle)];
      }
      if (textFor) {
        return [(row: Row) => textFor(column, row).includes(needle)];
      }
      const read = makeColumnReader(column);
      return [(row: Row) => foldSearchValue(read(row), intlLocale, asciiSafe).includes(needle)];
    }
    if (!column.filterFn && (column.filterType === 'number-range' || column.filterType === 'date-range') && isRuntimeArray(filter.value)) {
      const date = column.filterType === 'date-range';
      const readVal = makeColumnReader(column);
      const read = date ? (value: unknown) => localCalendarDay(value) ?? numericDate(value) : finiteValue;
      const start = read(ownDataDescriptorValue(getOwnDataDescriptor(filter.value, '0')));
      let end = read(ownDataDescriptorValue(getOwnDataDescriptor(filter.value, '1')));
      if (date && end !== undefined) {
        const dayEnd = new Date(end); dayEnd.setHours(23, 59, 59, 999); end = dayEnd.getTime();
      }
      return [(row: Row) => {
        const value = read(readVal(row));
        return value !== undefined && (start === undefined || value >= start) && (end === undefined || value <= end);
      }];
    }
    return [filterPredicate(column, filter.value, locale)];
  });
}

/** Filters `rows` (or a `Uint32Array` index view over `rows`) into a compact `Uint32Array` of matching source indices. */
export function filterRowIndices<Row>(
  rows: readonly Row[],
  indices: Uint32Array | undefined,
  columns: readonly DataGridColumn<Row>[],
  filters: readonly DataGridFilter[],
  locale: string,
  textFor?: ((column: DataGridColumn<Row>, row: Row) => string) & {
    readonly forColumn?: (column: DataGridColumn<Row>) => (row: Row) => string;
  },
): Uint32Array {
  const count = indices ? indices.length : rows.length;
  if (filters.length === 0) return indices ?? identityIndices(count);
  const predicates = compileFilterPredicates(columns, filters, locale, textFor);
  if (predicates.length === 0) return indices ?? identityIndices(count);
  const out = new Uint32Array(count);
  let written = 0;
  if (predicates.length === 1) {
    const predicate = predicates[0]!;
    for (let index = 0; index < count; index += 1) {
      const srcIdx = indices ? indices[index]! : index;
      if (predicate(rows[srcIdx]!)) out[written++] = srcIdx;
    }
  } else {
    for (let index = 0; index < count; index += 1) {
      const srcIdx = indices ? indices[index]! : index;
      const row = rows[srcIdx]!;
      let pass = true;
      for (let p = 0; p < predicates.length; p += 1) {
        if (!predicates[p]!(row)) { pass = false; break; }
      }
      if (pass) out[written++] = srcIdx;
    }
  }
  return written === count ? out : out.subarray(0, written);
}

function materializeRows<Row>(rows: readonly Row[], indices: Uint32Array): Row[] {
  const out = new Array<Row>(indices.length);
  for (let i = 0; i < indices.length; i += 1) out[i] = rows[indices[i]!]!;
  return out;
}

export function filterRows<Row>(
  rows: readonly Row[],
  columns: readonly DataGridColumn<Row>[],
  filters: readonly DataGridFilter[],
  locale: string,
  textFor?: ((column: DataGridColumn<Row>, row: Row) => string) & {
    readonly forColumn?: (column: DataGridColumn<Row>) => (row: Row) => string;
  },
): Row[] {
  if (filters.length === 0) return [...rows];
  return materializeRows(rows, filterRowIndices(rows, undefined, columns, filters, locale, textFor));
}

function isAsciiSearchLocale(intlLocale: string): boolean {
  const primary = intlLocale.slice(0, 2).toLowerCase();
  return primary !== 'tr' && primary !== 'az' && primary !== 'lt';
}

function isAsciiText(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    if (text.charCodeAt(index) > 0x7f) return false;
  }
  return true;
}

function foldCellSearchText(text: string, intlLocale: string, asciiSafe: boolean): string {
  if (!text) return '';
  if (asciiSafe && isAsciiText(text)) return text.toLowerCase();
  return foldSearchText(text, intlLocale);
}

function foldSearchValue(value: unknown, intlLocale: string, asciiSafe: boolean): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return foldCellSearchText(value, intlLocale, asciiSafe);
  if (typeof value === 'number') return String(value);
  return foldCellSearchText(comparableText(value), intlLocale, asciiSafe);
}

/** Per-row folded cell strings separated by NUL preserve column boundaries with one string per row. */
export function createSearchHaystackLookup<Row>(
  columns: readonly DataGridColumn<Row>[],
  locale: string,
): { get(row: Row): string } {
  const intlLocale = resolveIntlLocale(locale);
  const asciiSafe = isAsciiSearchLocale(intlLocale);
  const directFields: Array<string | null> = [];
  const readers: Array<((row: Row) => unknown) | null> = [];
  for (let c = 0; c < columns.length; c += 1) {
    const column = columns[c]!;
    if ((!column.field && !column.value) || column.searchable === false) continue;
    if (!column.value && column.field && !column.field.includes('.')) {
      directFields.push(column.field);
      readers.push(null);
    } else {
      directFields.push(null);
      readers.push(makeColumnReader(column));
    }
  }
  const cache = new Map<Row, string>();
  const colCount = directFields.length;
  return {
    get(row: Row): string {
      const existing = cache.get(row);
      if (existing !== undefined) return existing;
      if (colCount === 0) {
        cache.set(row, '');
        return '';
      }
      const record = typeof row === 'object' && row !== null ? (row as Record<string, unknown>) : undefined;
      let joined = '';
      for (let c = 0; c < colCount; c += 1) {
        const field = directFields[c]!;
        const raw = field !== null ? (record ? record[field] : undefined) : readers[c]!(row);
        const part =
          raw === null || raw === undefined
            ? ''
            : typeof raw === 'string'
              ? raw
              : typeof raw === 'number'
                ? String(raw)
                : comparableText(raw);
        joined = c === 0 ? part : `${joined}\u0000${part}`;
      }
      const folded = asciiSafe && isAsciiText(joined) ? joined.toLowerCase() : foldSearchText(joined, intlLocale);
      cache.set(row, folded);
      return folded;
    },
  };
}

/** Searches `rows` (or a `Uint32Array` index view) into a compact `Uint32Array` of matching source indices. */
export function searchRowIndices<Row>(
  rows: readonly Row[],
  indices: Uint32Array | undefined,
  columns: readonly DataGridColumn<Row>[],
  term: string,
  locale: string,
  searchFn: ((value: unknown, term: string, row: Row) => boolean) | null,
  haystacks?: { get(row: Row): string | undefined },
): Uint32Array {
  const count = indices ? indices.length : rows.length;
  const needle = term.trim();
  if (!needle) return indices ?? identityIndices(count);
  const intlLocale = resolveIntlLocale(locale);
  const asciiSafe = isAsciiSearchLocale(intlLocale);
  const normalizedNeedle = searchFn ? '' : foldCellSearchText(needle, intlLocale, asciiSafe);
  const out = new Uint32Array(count);
  let written = 0;
  if (!searchFn && haystacks && !normalizedNeedle.includes('\u0000')) {
    for (let index = 0; index < count; index += 1) {
      const srcIdx = indices ? indices[index]! : index;
      if (haystacks.get(rows[srcIdx]!)?.includes(normalizedNeedle)) out[written++] = srcIdx;
    }
    return written === count ? out : out.subarray(0, written);
  }
  const searchable = columns.filter((column) => (column.field || column.value) && column.searchable !== false);
  for (let index = 0; index < count; index += 1) {
    const srcIdx = indices ? indices[index]! : index;
    const row = rows[srcIdx]!;
    if (
      searchable.some((column) => {
        const value = columnValue(column, row);
        return searchFn
          ? Boolean(searchFn(value, needle, row))
          : foldCellSearchText(comparableText(value), intlLocale, asciiSafe).includes(normalizedNeedle);
      })
    ) {
      out[written++] = srcIdx;
    }
  }
  return written === count ? out : out.subarray(0, written);
}

export function searchRows<Row>(
  rows: readonly Row[],
  columns: readonly DataGridColumn<Row>[],
  term: string,
  locale: string,
  searchFn: ((value: unknown, term: string, row: Row) => boolean) | null,
  haystacks?: { get(row: Row): string | undefined },
): Row[] {
  if (!term.trim()) return [...rows];
  return materializeRows(rows, searchRowIndices(rows, undefined, columns, term, locale, searchFn, haystacks));
}

function isMissingSortValue(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'number') return !Number.isFinite(value);
  if (typeof value !== 'object') return false;
  const timestamp = readDateEpochMs(value);
  return timestamp !== undefined && !Number.isFinite(timestamp);
}

function undefinedRank<Row>(
  column: DataGridColumn<Row>,
  left: unknown,
  right: unknown,
): number | undefined {
  const leftMissing = isMissingSortValue(left);
  const rightMissing = isMissingSortValue(right);
  if (leftMissing === rightMissing) return undefined;
  const policy = column.sortUndefined ?? 'last';
  const missingFirst = policy === 'first' || policy === -1;
  return leftMissing === missingFirst ? -1 : 1;
}

/** One row's sort value for one sort column, with its derived comparison forms computed at most
 *  once per sort instead of once per comparison. */
interface SortCell {
  readonly value: unknown;
  text?: string;
  time?: number | null;
}

function cellText(cell: SortCell): string {
  return (cell.text ??= comparableText(cell.value));
}

function cellTime(cell: SortCell): number | undefined {
  if (cell.time === undefined) cell.time = numericDate(cell.value) ?? null;
  return cell.time ?? undefined;
}

function isNumeric(value: unknown): value is number | bigint {
  return typeof value === 'number' || typeof value === 'bigint';
}

/** Orders two cells by value, also a number against a bigint. Two missing cells, such as `NaN`, tie. */
function compareNumeric(left: number | bigint, right: number | bigint): number {
  if (isMissingSortValue(left) || isMissingSortValue(right)) return 0;
  return left < right ? -1 : left > right ? 1 : 0;
}

type CellCompare<Row> = (left: SortCell, right: SortCell, leftRow: Row, rightRow: Row) => number;

/** The comparison one column applies, resolved (with its collator) once per sort. */
function cellComparator<Row>(column: DataGridColumn<Row>, locale: string): CellCompare<Row> {
  const comparator = column.comparator;
  if (comparator) {
    return (left, right, leftRow, rightRow) =>
      comparator(left.value, right.value, leftRow, rightRow);
  }
  const algorithm = column.sortFn ?? 'alphanumeric';
  const caseSensitive = algorithm === 'alphanumericCaseSensitive' || algorithm === 'textCaseSensitive';
  const numeric = algorithm === 'alphanumeric' || algorithm === 'alphanumericCaseSensitive';
  const byValue = numeric || algorithm === 'basic';
  let collator: Intl.Collator | undefined;
  return (left, right) => {
    if (algorithm === 'datetime') {
      const leftTime = cellTime(left);
      const rightTime = cellTime(right);
      if (leftTime !== undefined && rightTime !== undefined) return compareNullable(leftTime, rightTime, 1, locale);
    }
    // Numeric collation reads each run of digits as a whole number and ignores signs, so it would
    // put 1.5 before 1.25 and -5 before -10.
    if (byValue && isNumeric(left.value) && isNumeric(right.value)) return compareNumeric(left.value, right.value);
    collator ??= getCollator(locale, {
      sensitivity: caseSensitive ? 'variant' : 'base',
      numeric,
    });
    return collator.compare(cellText(left), cellText(right));
  };
}

function isSimpleAsciiAlnum(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 32 || (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      continue;
    }
    return false;
  }
  return true;
}

/** Matches `Intl.Collator('en', { sensitivity: 'base', numeric })` for `[A-Za-z0-9 ]` ASCII strings. */
function compareAsciiBase(left: string, right: string, numeric: boolean): number {
  let i = 0;
  let j = 0;
  const al = left.length;
  const bl = right.length;
  while (i < al && j < bl) {
    let ca = left.charCodeAt(i);
    let cb = right.charCodeAt(j);
    if (numeric && ca >= 48 && ca <= 57 && cb >= 48 && cb <= 57) {
      while (i < al && left.charCodeAt(i) === 48) i += 1;
      while (j < bl && right.charCodeAt(j) === 48) j += 1;
      const sa = i;
      const sb = j;
      while (i < al && left.charCodeAt(i) >= 48 && left.charCodeAt(i) <= 57) i += 1;
      while (j < bl && right.charCodeAt(j) >= 48 && right.charCodeAt(j) <= 57) j += 1;
      const la = i - sa;
      const lb = j - sb;
      if (la !== lb) return la < lb ? -1 : 1;
      for (let k = 0; k < la; k += 1) {
        const diff = left.charCodeAt(sa + k) - right.charCodeAt(sb + k);
        if (diff !== 0) return diff < 0 ? -1 : 1;
      }
      continue;
    }
    if (ca >= 65 && ca <= 90) ca += 32;
    if (cb >= 65 && cb <= 90) cb += 32;
    if (ca !== cb) return ca < cb ? -1 : 1;
    i += 1;
    j += 1;
  }
  return i < al ? 1 : j < bl ? -1 : 0;
}

/** Stable 8-bit LSD radix sort over finite Float64 values (including Int32), preserving tie order. */
function radixSortFiniteNumbers(
  numbers: Float64Array,
  desc: boolean,
  sourceIndices?: Uint32Array,
): Uint32Array {
  const count = numbers.length;
  let src = new Uint32Array(count);
  let dst = new Uint32Array(count);
  const words = new Uint32Array(numbers.buffer);
  const loOff = new Uint32Array(new Float64Array([1]).buffer)[1] === 0x3ff00000 ? 0 : 1;
  const hiOff = loOff ^ 1;
  const loKeys = new Uint32Array(count);
  const hiKeys = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) {
    src[i] = i;
    const base = i * 2;
    let lo = words[base + loOff]!;
    let hi = words[base + hiOff]!;
    if ((hi & 0x80000000) !== 0) {
      lo = ~lo >>> 0;
      hi = ~hi >>> 0;
    } else {
      hi = (hi ^ 0x80000000) >>> 0;
    }
    loKeys[i] = desc ? (~lo >>> 0) : lo;
    hiKeys[i] = desc ? (~hi >>> 0) : hi;
  }

  const counts = new Int32Array(256);
  for (let byte = 0; byte < 8; byte += 1) {
    const active = byte < 4 ? loKeys : hiKeys;
    const shift = (byte & 3) * 8;
    const first = (active[src[0]!]! >>> shift) & 0xff;
    let uniform = true;
    counts.fill(0);
    for (let i = 0; i < count; i += 1) {
      const b = (active[src[i]!]! >>> shift) & 0xff;
      if (b !== first) uniform = false;
      counts[b] = counts[b]! + 1;
    }
    if (uniform) continue;
    let sum = 0;
    for (let b = 0; b < 256; b += 1) {
      const c = counts[b]!;
      counts[b] = sum;
      sum += c;
    }
    for (let i = 0; i < count; i += 1) {
      const r = src[i]!;
      const b = (active[r]! >>> shift) & 0xff;
      const p = counts[b]!;
      counts[b] = p + 1;
      dst[p] = r;
    }
    const swap = src;
    src = dst;
    dst = swap;
  }
  if (sourceIndices) {
    for (let i = 0; i < count; i += 1) src[i] = sourceIndices[src[i]!]!;
  }
  return src;
}

function trySortRowIndicesSingle<Row>(
  rows: readonly Row[],
  indices: Uint32Array | undefined,
  column: DataGridColumn<Row>,
  desc: boolean,
  locale: string,
): Uint32Array | undefined {
  const count = indices ? indices.length : rows.length;
  if (count <= 1) return indices ? new Uint32Array(indices) : identityIndices(count);
  if (count < 256 || column.comparator) return undefined;
  const algorithm = column.sortFn ?? 'alphanumeric';
  if (algorithm === 'datetime') return undefined;
  const caseSensitive = algorithm === 'alphanumericCaseSensitive' || algorithm === 'textCaseSensitive';
  const numeric = algorithm === 'alphanumeric' || algorithm === 'alphanumericCaseSensitive';
  const byValue = numeric || algorithm === 'basic';

  const directField =
    !column.value && column.field && !column.field.includes('.') ? column.field : null;
  const readValue = directField ? undefined : makeColumnReader(column);
  const readAt = (i: number): unknown => {
    const row = rows[indices ? indices[i]! : i]!;
    return directField !== null ? (row as Record<string, unknown> | null)?.[directField] : readValue!(row);
  };
  const firstVal = readAt(0);

  if (byValue && typeof firstVal === 'number' && Number.isFinite(firstVal)) {
    const numbers = new Float64Array(count);
    for (let i = 0; i < count; i += 1) {
      const value = readAt(i);
      if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
      numbers[i] = value === 0 ? 0 : value;
    }
    return radixSortFiniteNumbers(numbers, desc, indices);
  }

  if (typeof firstVal === 'string') {
    const strings = new Array<string>(count);
    for (let i = 0; i < count; i += 1) {
      const value = readAt(i);
      if (typeof value !== 'string') return undefined;
      strings[i] = value;
    }

    const intlLocale = resolveIntlLocale(locale);
    const englishAscii = !caseSensitive && (intlLocale === 'en' || intlLocale.startsWith('en-'));
    const maxUnique = count >>> 2;
    const uniqueMap = new Map<string, number>();
    const uniqueStrings: string[] = [];
    const rowUniqueIds = new Int32Array(count);
    let lowCard = true;
    let allAscii = englishAscii;

    for (let i = 0; i < count; i += 1) {
      const str = strings[i]!;
      let uid = uniqueMap.get(str);
      if (uid === undefined) {
        if (uniqueStrings.length >= maxUnique) {
          lowCard = false;
          if (allAscii) {
            for (let t = i; t < count; t += 1) {
              if (!isSimpleAsciiAlnum(strings[t]!)) { allAscii = false; break; }
            }
          }
          break;
        }
        uid = uniqueStrings.length;
        uniqueMap.set(str, uid);
        uniqueStrings.push(str);
        if (allAscii && !isSimpleAsciiAlnum(str)) allAscii = false;
      }
      rowUniqueIds[i] = uid;
    }

    if (lowCard) {
      const uCount = uniqueStrings.length;
      const cmp = allAscii
        ? (l: string, r: string) => compareAsciiBase(l, r, numeric)
        : (() => {
            const collator = getCollator(locale, { sensitivity: caseSensitive ? 'variant' : 'base', numeric });
            return (l: string, r: string) => collator.compare(l, r);
          })();
      const uOrder = new Array<number>(uCount);
      for (let u = 0; u < uCount; u += 1) uOrder[u] = u;
      uOrder.sort((l, r) => cmp(uniqueStrings[l]!, uniqueStrings[r]!));

      const rankOf = new Int32Array(uCount);
      let rank = 0;
      rankOf[uOrder[0]!] = 0;
      for (let i = 1; i < uCount; i += 1) {
        if (cmp(uniqueStrings[uOrder[i - 1]!]!, uniqueStrings[uOrder[i]!]!) !== 0) rank += 1;
        rankOf[uOrder[i]!] = rank;
      }
      const offsets = new Int32Array(rank + 1);
      for (let i = 0; i < count; i += 1) {
        const r = rankOf[rowUniqueIds[i]!]!;
        const b = desc ? rank - r : r;
        offsets[b] = offsets[b]! + 1;
      }
      let sum = 0;
      for (let b = 0; b <= rank; b += 1) {
        const c = offsets[b]!;
        offsets[b] = sum;
        sum += c;
      }
      const sorted = new Uint32Array(count);
      for (let i = 0; i < count; i += 1) {
        const r = rankOf[rowUniqueIds[i]!]!;
        const b = desc ? rank - r : r;
        const p = offsets[b]!;
        offsets[b] = p + 1;
        sorted[p] = indices ? indices[i]! : i;
      }
      return sorted;
    }

    if (allAscii) {
      const order = new Array<number>(count);
      for (let i = 0; i < count; i += 1) order[i] = i;
      order.sort((l, r) => {
        const ls = strings[l]!;
        const rs = strings[r]!;
        const cmp = ls === rs ? 0 : compareAsciiBase(ls, rs, numeric);
        return cmp !== 0 ? (desc ? -cmp : cmp) : l - r;
      });
      const sorted = new Uint32Array(count);
      for (let i = 0; i < count; i += 1) {
        const pos = order[i]!;
        sorted[i] = indices ? indices[pos]! : pos;
      }
      return sorted;
    }
  }
  return undefined;
}

/** Sorts `rows` (or a `Uint32Array` index view over `rows`) into a compact `Uint32Array` of source row indices. */
export function sortRowIndices<Row>(
  rows: readonly Row[],
  indices: Uint32Array | undefined,
  columns: readonly DataGridColumn<Row>[],
  sorting: readonly DataGridSortingState[number][],
  locale: string,
): Uint32Array {
  const count = indices ? indices.length : rows.length;
  if (sorting.length === 0) return indices ? new Uint32Array(indices) : identityIndices(count);
  const byId = new Map(columns.map((column, index) => [columnId(column, index), column]));
  const active: Array<{
    readonly desc: boolean;
    readonly column: DataGridColumn<Row>;
    readonly compare: CellCompare<Row>;
  }> = [];
  for (const sort of sorting) {
    const column = byId.get(sort.id);
    if (column) active.push({ desc: sort.desc, column, compare: cellComparator(column, locale) });
  }
  if (active.length === 0) return indices ? new Uint32Array(indices) : identityIndices(count);
  if (active.length === 1) {
    const fast = trySortRowIndicesSingle(rows, indices, active[0]!.column, active[0]!.desc, locale);
    if (fast) return fast;
  } else if (count >= 256 && active.every(({ column }) => !column.comparator && !column.value && column.sortFn !== 'datetime')) {
    // Each single-column sort is stable, so sorting by the last key first leaves the first key in charge.
    let order = indices;
    for (let position = active.length - 1; position >= 0; position -= 1) {
      const next = trySortRowIndicesSingle(rows, order, active[position]!.column, active[position]!.desc, locale);
      if (!next) { order = undefined; break; }
      order = next;
    }
    if (order) return order;
  }
  // Decorate once: every sort value is read (and its text/time form derived) once per row.
  const decorated = new Array<{
    readonly srcIdx: number;
    readonly row: Row;
    readonly index: number;
    readonly cells: SortCell[];
  }>(count);
  for (let index = 0; index < count; index += 1) {
    const srcIdx = indices ? indices[index]! : index;
    const row = rows[srcIdx]!;
    decorated[index] = {
      srcIdx,
      row,
      index,
      cells: active.map(({ column }): SortCell => ({ value: columnValue(column, row) })),
    };
  }
  decorated.sort((left, right) => {
    for (let position = 0; position < active.length; position += 1) {
      const { desc, column, compare } = active[position]!;
      const leftCell = left.cells[position]!;
      const rightCell = right.cells[position]!;
      const missing = undefinedRank(column, leftCell.value, rightCell.value);
      if (missing !== undefined) {
        return typeof (column.sortUndefined ?? 'last') === 'string'
          ? missing
          : desc ? -missing : missing;
      }
      const compared = compare(leftCell, rightCell, left.row, right.row);
      if (compared !== 0) return desc ? -compared : compared;
    }
    return left.index - right.index;
  });
  const out = new Uint32Array(count);
  for (let i = 0; i < count; i += 1) out[i] = decorated[i]!.srcIdx;
  return out;
}

export function sortRows<Row>(
  rows: readonly Row[],
  columns: readonly DataGridColumn<Row>[],
  sorting: readonly DataGridSortingState[number][],
  locale: string,
): Row[] {
  if (sorting.length === 0) return [...rows];
  return materializeRows(rows, sortRowIndices(rows, undefined, columns, sorting, locale));
}

export function rowsAsDelimited<Row>(
  rows: readonly Row[],
  columns: readonly DataGridColumn<Row>[],
  // `'auto'` is resolved against the grid's locale by the caller.
  options: Omit<DataGridCsvOptions, 'decimal'> & { readonly decimal?: LyraCsvDecimal | undefined } = {},
): string {
  const delimiter = options.delimiter || ',';
  const includeHeaders = options.includeHeaders ?? true;
  const fieldOptions = {
    delimiter,
    escapeFormulas: options.escapeFormulas ?? true,
    decimal: options.decimal,
  };
  const requested = options.columnIds ? new Set(options.columnIds) : undefined;
  const visible = columns.filter(
    (column, index) => column.hidden !== true && (!requested || requested.has(columnId(column, index))),
  );
  const lines: string[] = [];
  if (includeHeaders) {
    lines.push(visible.map((column, index) =>
      escapeDelimitedField(column.label ?? columnId(column, index), fieldOptions)).join(delimiter));
  }
  for (const row of rows) {
    lines.push(visible.map((column) => {
      const value = columnValue(column, row);
      // A finite number stays an unguarded numeric cell in the requested decimal mark; it is still
      // quoted when its text contains the separator.
      if (typeof value === 'number' && Number.isFinite(value)) return escapeDelimitedField(value, fieldOptions);
      return escapeDelimitedField(comparableText(value), fieldOptions);
    }).join(delimiter));
  }
  return lines.join('\r\n');
}
