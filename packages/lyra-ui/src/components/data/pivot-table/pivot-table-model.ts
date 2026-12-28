/**
 * The pure aggregation engine behind `<lr-pivot-table>`: admission of caller fields, layout and
 * measures, member trees per axis, margin and cell aggregation, render caps and the export matrix.
 * Nothing here touches the DOM, so the component memoizes each stage by input identity and the
 * colocated property test checks it against a naive oracle.
 */
import { parseIsoDate, utcDate } from '../../../internal/calendar-date.js';
import { readOwnArrayLength } from '../../../internal/data-descriptors.js';
import { isDateObject, readDateEpochMs } from '../../../internal/dom-guards.js';
import { getCollator } from '../../../internal/intl-cache.js';
import { offsetReader } from '../../../internal/zoned-calendar-day.js';

/** How a field's values group into members and how its member labels format. */
export type LyraPivotFieldType = 'string' | 'number' | 'date';

/** The closed aggregation vocabulary of a pivot measure. */
export type LyraPivotAggregation = 'sum' | 'count' | 'avg' | 'min' | 'max' | 'distinct';

/** Member order within a parent: ascending, descending, or first-seen in `data`. */
export type LyraPivotMemberOrder = 'asc' | 'desc' | 'source';

/** Direction of a measure sort. */
export type LyraPivotSortDirection = 'asc' | 'desc';

/** The axes a field can be placed on. */
export type LyraPivotAxis = 'row' | 'column';

/** One field of the records. */
export interface LyraPivotField<R = any> { // oxlint-disable-line typescript/no-explicit-any -- records are caller-typed
  /** Stable id, referenced by `rows`, `columns` and measure `field`s. Also the default property read. */
  readonly id: string;
  /** Display label; defaults to `id`. */
  readonly label?: string | undefined;
  /** `'number'` groups and orders numeric strings as numbers (other text keeps its own member);
   *  `'date'` reads Dates, epoch milliseconds or parseable date strings and groups them into
   *  calendar days. Defaults to `'string'`. Measures never convert strings, whatever the type. */
  readonly type?: LyraPivotFieldType | undefined;
  /** The IANA time zone whose calendar days group instants (Dates, epoch milliseconds, strings with
   *  an offset). Defaults to `'UTC'`, also for an unknown zone. An ISO date or date-time string
   *  without an offset always keeps the day it spells. */
  readonly timeZone?: string | undefined;
  /** Reads the value from a record. Defaults to the record's own property named `id`, or a getter of
   *  that name in its class; plain values on a prototype are not read. A throwing accessor reads as a
   *  missing value. */
  readonly accessor?: ((record: R) => unknown) | undefined;
  /** Formats a member label (caller data, shown as is). A day member's value is a Date at midnight
   *  UTC of that day, so format it with `timeZone: 'UTC'`. */
  readonly format?: ((value: unknown) => string) | undefined;
  /** Member order. Defaults to `'asc'`; the blank member is always last. */
  readonly order?: LyraPivotMemberOrder | undefined;
}

/** One aggregated value column. */
export interface LyraPivotMeasure {
  /** Stable id, referenced by `sort.measure`. */
  readonly id: string;
  readonly aggregation: LyraPivotAggregation;
  /** The aggregated field. Optional only for `count`, which then counts records. */
  readonly field?: string | undefined;
  /** Header label; defaults to a localized "Sum of {field}"-style label. */
  readonly label?: string | undefined;
  /** Number format options for this measure's cells. */
  readonly format?: Intl.NumberFormatOptions | undefined;
}

/** Orders row members within each parent by one measure's row total. */
export interface LyraPivotSort {
  readonly measure: string;
  readonly direction: LyraPivotSortDirection;
}

/** The most records one model aggregates. */
export const PIVOT_MAX_RECORDS = 100_000;

/** @internal The most fields one axis (`rows` or `columns`) nests; later ids are ignored. */
export const PIVOT_MAX_AXIS_FIELDS = 32;

/** The most entries read from `fields`, `measures`, `rows`, `columns` or `collapsedKeys`. */
export const PIVOT_MAX_CONFIG_ENTRIES = 10_000;

/** @internal The most values one build keeps per measure and record, and per measure and tree member.
 *  Trailing measures past it are left out whole, so every total that is shown stays exact. */
export const PIVOT_MAX_VALUES = 2 ** 24;

const AGGREGATIONS: ReadonlySet<string> = new Set(['sum', 'count', 'avg', 'min', 'max', 'distinct']);
const FIELD_TYPES: ReadonlySet<string> = new Set(['string', 'number', 'date']);
const ORDERS: ReadonlySet<string> = new Set(['asc', 'desc', 'source']);

/** An admitted field. */
interface PivotFieldInfo {
  readonly id: string;
  readonly label: string | undefined;
  readonly type: LyraPivotFieldType;
  readonly order: LyraPivotMemberOrder;
  /** UTC offset of the field's time zone at an instant, in milliseconds. */
  readonly zoneOffset: (timestamp: number) => number;
  readonly format: ((value: unknown) => string) | undefined;
  readonly accessor: ((record: any) => unknown) | undefined; // oxlint-disable-line typescript/no-explicit-any -- caller-typed records
}

/** An admitted measure. `source` is the caller's object (`null` for the implicit count). */
export interface PivotMeasureInfo {
  readonly id: string;
  readonly aggregation: LyraPivotAggregation;
  readonly field: PivotFieldInfo | undefined;
  readonly label: string | undefined;
  readonly format: Intl.NumberFormatOptions | undefined;
  readonly source: LyraPivotMeasure | null;
}

/** One member of an axis tree; the root (depth 0) stands for the grand total. */
export interface PivotNode {
  /** Unique within its axis; the root is 0. */
  readonly index: number;
  readonly depth: number;
  /** Stable path key (member keys from the root), equal across rebuilds for the same members. */
  readonly key: string;
  /** The member's grouping value: a number, string, boolean, bigint, or a calendar day as a Date at
   *  midnight UTC; `undefined` when blank. */
  readonly value: unknown;
  /** Whether the member groups missing values. */
  readonly blank: boolean;
  readonly parent: PivotNode | null;
  readonly children: readonly PivotNode[];
  /** Admitted records under this member. */
  readonly records: number;
}

const EMPTY_CHILDREN: readonly PivotNode[] = Object.freeze([]);

interface MutableNode extends PivotNode {
  children: MutableNode[];
  readonly parent: MutableNode | null;
  records: number;
}

/** Build-only metadata kept off finalized `PivotNode` objects so lookup maps release on return. */
interface NodeLookup {
  readonly seen: number;
  readonly rank: number;
  readonly sortValue: unknown;
  byKey?: Map<string, MutableNode>;
  byString?: Map<string, MutableNode>;
  byNumber?: Map<number, MutableNode>;
  byDateDay?: Map<number, MutableNode>;
  blankChild?: MutableNode;
}

const MAX_DATE_RAW_CACHE = 4_096;

interface Member {
  readonly key: string;
  readonly value: unknown;
  readonly blank: boolean;
  readonly rank: number;
  readonly sortValue: unknown;
}

type MeasureColumn =
  | { readonly kind: 'numeric'; readonly values: Float64Array }
  | { readonly kind: 'always' }
  | { readonly kind: 'present'; readonly flags: Uint8Array }
  | { readonly kind: 'distinct'; readonly values: unknown[] };

/** Everything the model needs to build. Unvalidated caller input is accepted on purpose. */
export interface PivotInput {
  readonly data: unknown;
  readonly fields: unknown;
  readonly rows: unknown;
  readonly columns: unknown;
  readonly measures: unknown;
  readonly sort: unknown;
  readonly locale: string;
  /** Lowers {@link PIVOT_MAX_RECORDS}, for tests; a non-finite or negative limit is ignored. */
  readonly recordLimit?: number;
  /** Replaces {@link PIVOT_MAX_VALUES}, for tests. */
  readonly valueLimit?: number;
}

/** The aggregated pivot: trees, margins and per-record paths. */
export interface PivotModel {
  readonly fields: ReadonlyMap<string, PivotFieldInfo>;
  readonly rowFields: readonly PivotFieldInfo[];
  readonly columnFields: readonly PivotFieldInfo[];
  readonly measures: readonly PivotMeasureInfo[];
  /** Every valid measure given, also those past {@link PIVOT_MAX_VALUES} that `measures` leaves out. */
  readonly configuredMeasures: readonly PivotMeasureInfo[];
  /** Whether no valid measure was given, so the model counts records. */
  readonly implicitCount: boolean;
  /** The admitted sort, or `null`. */
  readonly sort: LyraPivotSort | null;
  readonly rowRoot: PivotNode;
  readonly colRoot: PivotNode;
  /** Records aggregated (non-object entries are skipped). */
  readonly recordCount: number;
  /** Entries in `data`. */
  readonly sourceCount: number;
  /** Whether `data` had more entries than the record cap. */
  readonly recordLimited: boolean;
  /** The path key of `record`'s member at `depth` on `axis`. */
  memberPath(record: object, axis: LyraPivotAxis, depth: number): string;
}

interface InteriorCache {
  readonly values: Map<number, readonly (number | null)[]>;
  readonly denseValues: Float64Array | undefined;
  readonly computedDense: Uint8Array | undefined;
  readonly computedSparse: Set<number> | undefined;
}

interface ModelInternals extends PivotModel {
  readonly rowNodes: readonly PivotNode[];
  readonly colNodes: readonly PivotNode[];
  readonly rowPaths: Int32Array;
  readonly colPaths: Int32Array;
  readonly rowRecStart: Int32Array | undefined;
  readonly rowRecEnd: Int32Array | undefined;
  readonly rowRecordOrder: Uint32Array | undefined;
  readonly measureColumns: readonly MeasureColumn[];
  readonly rowMarginValues: readonly (number | null)[];
  readonly colMarginValues: readonly (number | null)[];
  readonly interiorCache: InteriorCache;
}

/** The one definition of a missing value, shared by grouping and every aggregation. */
function isMissing(value: unknown): boolean {
  return value === null || value === undefined || value === '' || (typeof value === 'number' && Number.isNaN(value));
}

function isRecord(value: unknown): value is object {
  return (typeof value === 'object' && value !== null) || typeof value === 'function';
}

/**
 * The entries of a caller array, read through own data descriptors only: no iterator, `length`
 * getter, index getter or `Symbol.species` runs. A revoked proxy, a non-array or an unreadable
 * `length` yields no entries; an accessor-backed or missing index is skipped. At most `limit`
 * indices are read.
 */
export function pivotArrayEntries(value: unknown, limit: number): unknown[] {
  return pivotArraySnapshot(value, limit).entries;
}

/** {@link pivotArrayEntries} plus the array's own `length` (0 when unreadable), read once. */
function pivotArraySnapshot(value: unknown, limit: number): { entries: unknown[]; length: number } {
  const entries: unknown[] = [];
  let length = 0;
  try {
    if (!Array.isArray(value)) return { entries, length };
    length = readOwnArrayLength(value) ?? 0;
    const end = Math.min(length, limit);
    for (let index = 0; index < end; index += 1) {
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(value, index);
      } catch {
        continue;
      }
      if (!descriptor || !('value' in descriptor)) continue;
      entries.push(descriptor.value);
    }
  } catch {
    // A proxy trap that throws mid-read leaves the entries read so far.
  }
  return { entries, length };
}

/** Reads `key` of a caller config object once; a throwing getter or proxy trap reads as missing. */
function readKey(entry: object, key: string): unknown {
  try {
    return (entry as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

/** Whether `key` is a getter of the record's class, not a plain value or the prototype link. */
function inheritsGetter(record: object, key: string): boolean {
  if (key === '__proto__') return false;
  for (let proto = Object.getPrototypeOf(record) as object | null; proto; proto = Object.getPrototypeOf(proto) as object | null) {
    const descriptor = Object.getOwnPropertyDescriptor(proto, key);
    if (descriptor) return descriptor.get !== undefined;
  }
  return false;
}

/** A record's own value for `key`, or a class getter's, never an inherited value, method or prototype link. */
function ownValue(record: object, key: string): unknown {
  const value = (record as Record<string, unknown>)[key];
  if (value === undefined || Object.hasOwn(record, key)) return value;
  return typeof value !== 'function' && inheritsGetter(record, key) ? value : undefined;
}

function readField(field: PivotFieldInfo, record: object): unknown {
  try {
    return field.accessor ? field.accessor(record) : ownValue(record, field.id);
  } catch {
    return undefined;
  }
}

function dateTime(value: unknown): number | undefined {
  let time: number;
  const epoch = readDateEpochMs(value);
  if (epoch !== undefined) time = epoch;
  else if (typeof value === 'number') time = value;
  else if (typeof value === 'string' && value.trim() !== '') time = Date.parse(value);
  else return undefined;
  return Number.isFinite(time) && Math.abs(time) <= 8.64e15 ? time : undefined;
}

const DAY = 86_400_000;
/** An ISO date, or a date-time without an offset: a wall-clock value that names its own day. */
const OFFSETLESS_ISO = /^(\d{4}-\d{2}-\d{2})(?:[T ][\d:.,]+)?$/;
const utcOffset = (): number => 0;

function zoneOffsetOf(zone: unknown): (timestamp: number) => number {
  if (typeof zone !== 'string' || zone === '' || zone === 'UTC') return utcOffset;
  try {
    const read = offsetReader(zone);
    read(0);
    return read;
  } catch {
    return utcOffset;
  }
}

/** Midnight UTC of the calendar day `raw` falls on in the field's time zone. */
function calendarDay(raw: unknown, zoneOffset: (timestamp: number) => number): number | undefined {
  const iso = typeof raw === 'string' ? OFFSETLESS_ISO.exec(raw.trim()) : null;
  if (iso) {
    const parts = parseIsoDate(iso[1]!);
    return parts ? utcDate(parts.y, parts.m - 1, parts.d).getTime() : undefined;
  }
  const time = dateTime(raw);
  if (time === undefined) return undefined;
  const day = Math.floor((time + zoneOffset(time)) / DAY) * DAY;
  return Math.abs(day) <= 8.64e15 ? day : undefined;
}

const BLANK: Member = Object.freeze({ key: '', value: undefined, blank: true, rank: 9, sortValue: undefined });
const ROOT: Member = Object.freeze({ key: '', value: undefined, blank: false, rank: 0, sortValue: undefined });

/** Groups a raw value into a type-tagged member: `-0` folds into `0`, Dates into calendar days, and
 *  `1` and `'1'` stay apart unless the field is numeric. */
function memberOf(value: unknown, field: PivotFieldInfo): Member {
  if (field.type === 'date' || (typeof value === 'object' && value !== null && isDateObject(value))) {
    const day = calendarDay(value, field.zoneOffset);
    return day === undefined ? BLANK : { key: `d:${day}`, value: new Date(day), blank: false, rank: 1, sortValue: day };
  }
  if (isMissing(value)) return BLANK;
  let raw = value;
  if (field.type === 'number' && typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) raw = Number(raw);
  switch (typeof raw) {
    case 'number': {
      const normalized = raw === 0 ? 0 : raw;
      return { key: `n:${normalized}`, value: normalized, blank: false, rank: 0, sortValue: normalized };
    }
    case 'boolean':
      return { key: `b:${raw}`, value: raw, blank: false, rank: 2, sortValue: raw ? 1 : 0 };
    case 'bigint':
      return { key: `i:${raw}`, value: raw, blank: false, rank: 3, sortValue: raw };
    case 'string':
      return { key: `s:${raw}`, value: raw, blank: false, rank: 4, sortValue: raw };
    default: {
      let text: string;
      try {
        text = String(raw);
      } catch {
        return BLANK;
      }
      return text === '' ? BLANK : { key: `s:${text}`, value: text, blank: false, rank: 4, sortValue: text };
    }
  }
}

/** Values above this magnitude accumulate scaled down, so no partial sum can overflow: which
 *  accumulator a value joins depends on the value alone, never on the order of the records. */
const LARGE = 2 ** 900;
const SCALE = 2 ** 100;

function growTyped<T extends Uint8Array | Int32Array | Float64Array>(
  prev: T,
  Ctor: new (length: number) => T,
  nextCap: number,
  fillValue?: number,
): T {
  const next = new Ctor(nextCap);
  if (fillValue !== undefined) next.fill(fillValue, prev.length);
  next.set(prev);
  return next;
}

/**
 * Flat typed-array accumulator bank for one measure across `N` cells (margins or interior cells):
 * eliminates per-cell accumulator objects and Map churn while preserving exact Neumaier
 * compensation, overflow scaling, `-0` folding, and `Date` epoch distinctness.
 */
class MeasureAccumulatorBank {
  readonly aggregation: LyraPivotAggregation;
  capacity: number;
  private touched?: Uint8Array;
  private present?: Int32Array;
  private finite?: Int32Array;
  private sum?: Float64Array;
  private comp?: Float64Array;
  private large?: Map<number, { sum: number; comp: number }>;
  private ext?: Float64Array;
  private distincts?: Array<Set<unknown> | undefined>;
  private dates?: Array<Set<number> | undefined>;

  constructor(aggregation: LyraPivotAggregation, initialCapacity: number) {
    this.aggregation = aggregation;
    this.capacity = Math.max(1, initialCapacity);
    switch (aggregation) {
      case 'count':
        this.touched = new Uint8Array(this.capacity);
        this.present = new Int32Array(this.capacity);
        break;
      case 'sum':
      case 'avg':
        this.finite = new Int32Array(this.capacity);
        this.sum = new Float64Array(this.capacity);
        this.comp = new Float64Array(this.capacity);
        break;
      case 'min':
      case 'max':
        this.finite = new Int32Array(this.capacity);
        this.ext = new Float64Array(this.capacity);
        this.ext.fill(aggregation === 'min' ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY);
        break;
      case 'distinct':
        this.touched = new Uint8Array(this.capacity);
        this.distincts = new Array<Set<unknown> | undefined>(this.capacity);
        break;
    }
  }

  ensureCapacity(required: number): void {
    if (required <= this.capacity) return;
    let nextCap = this.capacity;
    while (nextCap < required) nextCap *= 2;
    if (this.touched) this.touched = growTyped(this.touched, Uint8Array, nextCap);
    if (this.present) this.present = growTyped(this.present, Int32Array, nextCap);
    if (this.finite) this.finite = growTyped(this.finite, Int32Array, nextCap);
    if (this.sum) this.sum = growTyped(this.sum, Float64Array, nextCap);
    if (this.comp) this.comp = growTyped(this.comp, Float64Array, nextCap);
    if (this.ext) {
      this.ext = growTyped(
        this.ext,
        Float64Array,
        nextCap,
        this.aggregation === 'min' ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY,
      );
    }
    if (this.distincts) this.distincts.length = nextCap;
    if (this.dates) this.dates.length = nextCap;
    this.capacity = nextCap;
  }

  private addLarge(slot: number, scaled: number, extraComp = 0): void {
    const map = (this.large ??= new Map());
    let entry = map.get(slot);
    if (!entry) map.set(slot, entry = { sum: 0, comp: 0 });
    const prev = entry.sum;
    const total = prev + scaled;
    entry.comp += extraComp + (Math.abs(prev) >= Math.abs(scaled)
      ? (prev - total) + scaled
      : (scaled - total) + prev);
    entry.sum = total;
  }

  addCount(slot: number, flag: number): void {
    this.touched![slot] = 1;
    if (flag) this.present![slot] = this.present![slot]! + 1;
  }

  addNumeric(slot: number, value: number): void {
    // NaN marks missing or non-finite values; -0 is already folded to 0 on column write.
    if (value !== value) return;
    const finite = this.finite!;
    finite[slot] = finite[slot]! + 1;
    const agg = this.aggregation;
    if (agg === 'min') {
      if (value < this.ext![slot]!) this.ext![slot] = value;
      return;
    }
    if (agg === 'max') {
      if (value > this.ext![slot]!) this.ext![slot] = value;
      return;
    }
    if (value > LARGE || value < -LARGE) {
      this.addLarge(slot, value / SCALE);
      return;
    }
    const sums = this.sum!;
    const comps = this.comp!;
    const prev = sums[slot]!;
    const total = prev + value;
    comps[slot] = comps[slot]! + (Math.abs(prev) >= Math.abs(value)
      ? (prev - total) + value
      : (value - total) + prev);
    sums[slot] = total;
  }

  addDistinct(slot: number, value: unknown): void {
    this.touched![slot] = 1;
    if (value === null || value === undefined || value === '' || (typeof value === 'number' && Number.isNaN(value))) return;
    if (typeof value === 'object') {
      const epoch = readDateEpochMs(value);
      if (epoch !== undefined) {
        if (!Number.isFinite(epoch) || Math.abs(epoch) > 8.64e15) return;
        const dates = (this.dates ??= new Array<Set<number> | undefined>(this.capacity));
        let set = dates[slot];
        if (!set) dates[slot] = set = new Set();
        set.add(epoch);
        return;
      }
    }
    const list = this.distincts!;
    let set = list[slot];
    if (!set) list[slot] = set = new Set();
    set.add(value);
  }

  /** Specializes the inner grid scan per measure kind so typed arrays update directly without
   *  per-cell method/switch dispatch across `recordCount * R * C` interior contributions. */
  accumulateGrid(
    col: MeasureColumn,
    rowPaths: Int32Array,
    colPaths: Int32Array,
    R: number,
    C: number,
    rMin: number,
    rMax: number,
    cMin: number,
    cMax: number,
    rowSlot: Int32Array,
    colSlot: Int32Array,
    nCols: number,
    recordCount: number,
    cellSkip: Uint8Array | undefined,
    recordOrder?: Uint32Array,
    sliceStarts?: readonly number[],
    sliceEnds?: readonly number[],
  ): void {
    const agg = this.aggregation;
    const isSumAvg = col.kind === 'numeric' && (agg === 'sum' || agg === 'avg');
    const numVals = col.kind === 'numeric' ? col.values : undefined;
    const sums = this.sum;
    const comps = this.comp;
    const finite = this.finite;
    const ext = this.ext;
    const touched = this.touched;
    const present = this.present;
    const flags = col.kind === 'present' ? col.flags : undefined;
    const distinctVals = col.kind === 'distinct' ? col.values : undefined;
    const isMin = agg === 'min';
    const accumulateRecord = (i: number): void => {
      let v = 0;
      let isLarge = false;
      let absV = 0;
      if (numVals) {
        v = numVals[i]!;
        if (v !== v) return;
        if (isSumAvg) {
          isLarge = v > LARGE || v < -LARGE;
          absV = v < 0 ? -v : v;
        }
      }
      const flag = flags ? flags[i]! : 1;
      const rBase = i * R;
      const cBase = i * C;
      for (let k = rMin; k <= rMax; k += 1) {
        const rs = rowSlot[rowPaths[rBase + k]!]!;
        if (rs < 0) continue;
        const rowOff = rs * nCols;
        for (let j = cMin; j <= cMax; j += 1) {
          const cs = colSlot[colPaths[cBase + j]!]!;
          if (cs < 0) continue;
          const cell = rowOff + cs;
          if (cellSkip && cellSkip[cell]) continue;
          if (isSumAvg) {
            finite![cell] = finite![cell]! + 1;
            if (isLarge) {
              this.addLarge(cell, v / SCALE);
            } else {
              const prev = sums![cell]!;
              const total = prev + v;
              comps![cell] = comps![cell]! + ((prev < 0 ? -prev : prev) >= absV
                ? (prev - total) + v
                : (v - total) + prev);
              sums![cell] = total;
            }
          } else if (numVals) {
            finite![cell] = finite![cell]! + 1;
            if (isMin ? v < ext![cell]! : v > ext![cell]!) ext![cell] = v;
          } else if (distinctVals) {
            this.addDistinct(cell, distinctVals[i]);
          } else {
            touched![cell] = 1;
            if (flag) present![cell] = present![cell]! + 1;
          }
        }
      }
    };
    if (recordOrder && sliceStarts && sliceEnds) {
      for (let s = 0; s < sliceStarts.length; s += 1) {
        const end = sliceEnds[s]!;
        for (let pos = sliceStarts[s]!; pos < end; pos += 1) {
          accumulateRecord(recordOrder[pos]!);
        }
      }
      return;
    }
    for (let i = 0; i < recordCount; i += 1) accumulateRecord(i);
  }

  /** Folds child slot `from` into parent slot `into` in bottom-up margin rollups so the 50k scan
   *  only writes leaf nodes instead of repeating every aggregation at every tree ancestor. */
  mergeInto(into: number, from: number): void {
    const agg = this.aggregation;
    if (agg === 'count') {
      if (this.touched![from]) {
        this.touched![into] = 1;
        this.present![into] = this.present![into]! + this.present![from]!;
      }
      return;
    }
    if (agg === 'min' || agg === 'max') {
      const count = this.finite![from]!;
      if (count > 0) {
        this.finite![into] = this.finite![into]! + count;
        const v = this.ext![from]!;
        if (agg === 'min' ? v < this.ext![into]! : v > this.ext![into]!) this.ext![into] = v;
      }
      return;
    }
    if (agg === 'distinct') {
      if (!this.touched![from]) return;
      this.touched![into] = 1;
      const src = this.distincts![from];
      if (src && src.size > 0) {
        let dst = this.distincts![into];
        if (!dst) this.distincts![into] = dst = new Set();
        for (const item of src) dst.add(item);
      }
      const srcDates = this.dates?.[from];
      if (srcDates && srcDates.size > 0) {
        const dates = (this.dates ??= new Array<Set<number> | undefined>(this.capacity));
        let dst = dates[into];
        if (!dst) dates[into] = dst = new Set();
        for (const epoch of srcDates) dst.add(epoch);
      }
      return;
    }
    const count = this.finite![from]!;
    if (count === 0) return;
    this.finite![into] = this.finite![into]! + count;
    const sums = this.sum!;
    const comps = this.comp!;
    const s = sums[from]!;
    const c = comps[from]!;
    if (s !== 0 || c !== 0) {
      const prev = sums[into]!;
      const total = prev + s;
      comps[into] = comps[into]! + c + (Math.abs(prev) >= Math.abs(s)
        ? (prev - total) + s
        : (s - total) + prev);
      sums[into] = total;
    }
    const fromLarge = this.large?.get(from);
    if (fromLarge) this.addLarge(into, fromLarge.sum, fromLarge.comp);
  }

  resultAt(slot: number): number | null {
    switch (this.aggregation) {
      case 'count':
        return this.touched![slot] ? this.present![slot]! : null;
      case 'distinct':
        return this.touched![slot] ? (this.distincts![slot]?.size ?? 0) + (this.dates?.[slot]?.size ?? 0) : null;
      case 'min':
      case 'max':
        return this.finite![slot]! === 0 ? null : this.ext![slot]!;
      default: {
        const count = this.finite![slot]!;
        if (count === 0) return null;
        const divisor = this.aggregation === 'avg' ? count : 1;
        const largeEntry = this.large?.get(slot);
        const largeTotal = largeEntry ? ((largeEntry.sum + largeEntry.comp) / divisor) * SCALE : 0;
        const total = largeTotal + (this.sum![slot]! + this.comp![slot]!) / divisor;
        return Math.min(Number.MAX_VALUE, Math.max(-Number.MAX_VALUE, total)) || 0;
      }
    }
  }
}

/**
 * Aggregates `values` (one per record of a cell holding `records` records). Missing values (`null`,
 * `undefined`, `''`, `NaN`) are skipped by every aggregation; `sum`/`avg`/`min`/`max` read finite
 * numbers only and return `null` when none qualifies. `count` counts present values and
 * `distinct` distinct present values; both return `null` for a cell without records.
 * @internal
 */
export function aggregateValues(
  aggregation: LyraPivotAggregation,
  values: readonly unknown[],
  records: number,
): number | null {
  if (records <= 0) return null;
  const bank = new MeasureAccumulatorBank(aggregation, 1);
  if (aggregation === 'count') {
    bank.addCount(0, 0);
    for (let i = 0; i < values.length; i += 1) {
      if (!isMissing(values[i])) bank.addCount(0, 1);
    }
  } else if (aggregation === 'distinct') {
    bank.addDistinct(0, null);
    for (let i = 0; i < values.length; i += 1) bank.addDistinct(0, values[i]);
  } else {
    for (let i = 0; i < values.length; i += 1) {
      const v = values[i];
      if (typeof v === 'number' && Number.isFinite(v)) bank.addNumeric(0, v === 0 ? 0 : v);
    }
  }
  return bank.resultAt(0);
}

function admitFields(input: unknown): Map<string, PivotFieldInfo> {
  const fields = new Map<string, PivotFieldInfo>();
  for (const entry of pivotArrayEntries(input, PIVOT_MAX_CONFIG_ENTRIES)) {
    if (!isRecord(entry)) continue;
    // Each property is read once, so a getter cannot answer differently later.
    const id = readKey(entry, 'id');
    if (typeof id !== 'string' || id.trim() === '' || fields.has(id)) continue;
    const label = readKey(entry, 'label');
    const type = readKey(entry, 'type');
    const order = readKey(entry, 'order');
    const format = readKey(entry, 'format');
    const accessor = readKey(entry, 'accessor');
    fields.set(id, Object.freeze({
      id,
      label: typeof label === 'string' && label.trim() !== '' ? label : undefined,
      type: typeof type === 'string' && FIELD_TYPES.has(type) ? type as LyraPivotFieldType : 'string',
      order: typeof order === 'string' && ORDERS.has(order) ? order as LyraPivotMemberOrder : 'asc',
      zoneOffset: zoneOffsetOf(readKey(entry, 'timeZone')),
      format: typeof format === 'function' ? format as (value: unknown) => string : undefined,
      accessor: typeof accessor === 'function' ? accessor as (record: unknown) => unknown : undefined,
    }));
  }
  return fields;
}

function admitAxis(input: unknown, fields: ReadonlyMap<string, PivotFieldInfo>, used: Set<string>): PivotFieldInfo[] {
  const axis: PivotFieldInfo[] = [];
  for (const id of pivotArrayEntries(input, PIVOT_MAX_CONFIG_ENTRIES)) {
    if (axis.length >= PIVOT_MAX_AXIS_FIELDS) break;
    if (typeof id !== 'string' || used.has(id)) continue;
    const field = fields.get(id);
    if (!field) continue;
    used.add(id);
    axis.push(field);
  }
  return axis;
}

const IMPLICIT_COUNT: PivotMeasureInfo = Object.freeze({
  id: '', aggregation: 'count', field: undefined, label: undefined, format: undefined, source: null,
});

function admitMeasures(input: unknown, fields: ReadonlyMap<string, PivotFieldInfo>): PivotMeasureInfo[] {
  const measures: PivotMeasureInfo[] = [];
  const ids = new Set<string>();
  for (const entry of pivotArrayEntries(input, PIVOT_MAX_CONFIG_ENTRIES)) {
    if (!isRecord(entry)) continue;
    const id = readKey(entry, 'id');
    const aggregation = readKey(entry, 'aggregation');
    if (typeof id !== 'string' || id.trim() === '' || ids.has(id)) continue;
    if (typeof aggregation !== 'string' || !AGGREGATIONS.has(aggregation)) continue;
    const fieldId = readKey(entry, 'field');
    let field: PivotFieldInfo | undefined;
    if (fieldId !== undefined) {
      field = typeof fieldId === 'string' ? fields.get(fieldId) : undefined;
      if (!field) continue;
    } else if (aggregation !== 'count') continue;
    const label = readKey(entry, 'label');
    const format = readKey(entry, 'format');
    ids.add(id);
    measures.push(Object.freeze({
      id,
      aggregation: aggregation as LyraPivotAggregation,
      field,
      label: typeof label === 'string' && label.trim() !== '' ? label : undefined,
      format: isRecord(format) ? format as Intl.NumberFormatOptions : undefined,
      source: entry as LyraPivotMeasure,
    }));
  }
  return measures;
}

function admitSort(input: unknown, measures: readonly PivotMeasureInfo[]): LyraPivotSort | null {
  if (!isRecord(input)) return null;
  const measure = readKey(input, 'measure');
  const direction = readKey(input, 'direction');
  if (direction !== 'asc' && direction !== 'desc') return null;
  if (typeof measure !== 'string' || !measures.some((entry) => entry.source !== null && entry.id === measure)) return null;
  return Object.freeze({ measure, direction });
}

function createNode(
  index: number,
  depth: number,
  parent: MutableNode | null,
  member: Member,
  isLeaf: boolean,
): MutableNode {
  const key = parent === null ? '[]' : `${parent.key.slice(0, -1)}${parent.depth === 0 ? '' : ','}${JSON.stringify(member.key)}]`;
  return {
    index,
    depth,
    key,
    value: member.value,
    blank: member.blank,
    parent,
    children: isLeaf ? (EMPTY_CHILDREN as MutableNode[]) : [],
    records: 0,
  };
}

function compareMembers(
  left: MutableNode,
  right: MutableNode,
  lookups: readonly NodeLookup[],
  order: LyraPivotMemberOrder,
  collator: Intl.Collator,
): number {
  const leftMeta = lookups[left.index]!;
  const rightMeta = lookups[right.index]!;
  if (left.blank !== right.blank) return left.blank ? 1 : -1;
  if (order === 'source' || left.blank) return leftMeta.seen - rightMeta.seen;
  let compared = leftMeta.rank - rightMeta.rank;
  if (compared === 0) {
    const a = leftMeta.sortValue;
    const b = rightMeta.sortValue;
    if (typeof a === 'string' && typeof b === 'string') compared = collator.compare(a, b);
    else compared = (a as number) < (b as number) ? -1 : (a as number) > (b as number) ? 1 : 0;
  }
  if (order === 'desc') compared = -compared;
  return compared || leftMeta.seen - rightMeta.seen;
}

const MAX_DENSE_INTERIOR_CELLS = 262_144;
const MAX_DENSE_INTERIOR_VALUES = 524_288;

function finalizeBanks(
  banks: readonly MeasureAccumulatorBank[],
  nodeCount: number,
): (number | null)[] {
  const M = banks.length;
  const finalized = new Array<number | null>(nodeCount * M);
  for (let n = 0; n < nodeCount; n += 1) {
    const base = n * M;
    for (let m = 0; m < M; m += 1) {
      finalized[base + m] = banks[m]!.resultAt(n);
    }
  }
  return finalized;
}

function compareNullableNumber(left: number | null, right: number | null, direction: 1 | -1): number {
  if (left === right) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return (left < right ? -1 : 1) * direction;
}

/**
 * Applies a measure sort over an already-aggregated model by reordering only its row-member tree,
 * leaving raw-record aggregation, margins, and cached interior cells untouched.
 */
export function sortPivotModel(base: PivotModel, rawSort: unknown, _locale: string): PivotModel {
  const internals = base as ModelInternals;
  const sort = admitSort(rawSort, internals.measures);
  if (!sort) {
    return internals.sort === null ? internals : { ...internals, sort: null };
  }
  const M = internals.measures.length;
  const m = internals.measures.findIndex((entry) => entry.id === sort.measure);
  const direction: 1 | -1 = sort.direction === 'asc' ? 1 : -1;
  const rowMarginValues = internals.rowMarginValues;
  const sortedNodes = new Array<PivotNode>(internals.rowNodes.length);
  const cloneSorted = (source: PivotNode, parent: PivotNode | null): PivotNode => {
    const childCount = source.children.length;
    const children: PivotNode[] = childCount === 0 ? (EMPTY_CHILDREN as PivotNode[]) : new Array<PivotNode>(childCount);
    const cloned: PivotNode = {
      index: source.index,
      depth: source.depth,
      key: source.key,
      value: source.value,
      blank: source.blank,
      parent,
      children,
      records: source.records,
    };
    sortedNodes[source.index] = cloned;
    if (childCount > 0) {
      const ranked = source.children.map((child, position) => ({
        child,
        position,
        value: rowMarginValues[child.index * M + m] ?? null,
      }));
      // The blank member stays last whatever its total, as it does without a sort.
      ranked.sort((left, right) => Number(left.child.blank) - Number(right.child.blank) ||
        compareNullableNumber(left.value, right.value, direction) || left.position - right.position);
      for (let index = 0; index < childCount; index += 1) {
        children[index] = cloneSorted(ranked[index]!.child, cloned);
      }
    }
    return cloned;
  };
  const rowRoot = cloneSorted(internals.rowRoot, null);
  const sorted: ModelInternals = {
    ...internals,
    sort,
    rowRoot,
    rowNodes: sortedNodes,
  };
  return sorted;
}

/** Builds the trees and margins. Pure: equal input yields an equal model. */
export function buildPivotModel(input: PivotInput): PivotModel {
  const fields = admitFields(input.fields);
  const used = new Set<string>();
  const rowFields = admitAxis(input.rows, fields, used);
  const columnFields = admitAxis(input.columns, fields, used);
  const admitted = admitMeasures(input.measures, fields);
  const implicitCount = admitted.length === 0;
  const measures = implicitCount ? [IMPLICIT_COUNT] : [...admitted];
  const limit = typeof input.recordLimit === 'number' && Number.isFinite(input.recordLimit) && input.recordLimit >= 0
    ? Math.min(Math.floor(input.recordLimit), PIVOT_MAX_RECORDS) : PIVOT_MAX_RECORDS;

  let sourceCount = 0;
  let dataArray: readonly unknown[] | null = null;
  try {
    if (Array.isArray(input.data)) {
      sourceCount = readOwnArrayLength(input.data) ?? 0;
      dataArray = input.data;
    }
  } catch {
    sourceCount = 0;
    dataArray = null;
  }
  const scanLimit = Math.min(sourceCount, limit);

  const valueLimit = input.valueLimit ?? PIVOT_MAX_VALUES;
  const measuresFor = (entries: number): number => Math.max(1, Math.floor(valueLimit / Math.max(1, entries)));
  let M = Math.min(measures.length, measuresFor(scanLimit));
  measures.length = M;
  const R = rowFields.length;
  const C = columnFields.length;

  const rowRoot = createNode(0, 0, null, ROOT, R === 0);
  const colRoot = createNode(0, 0, null, ROOT, C === 0);
  const rowNodes: MutableNode[] = [rowRoot];
  const colNodes: MutableNode[] = [colRoot];
  const rowLookups: NodeLookup[] = [{ seen: 0, rank: 0, sortValue: undefined }];
  const colLookups: NodeLookup[] = [{ seen: 0, rank: 0, sortValue: undefined }];

  const rowPaths = new Int32Array(scanLimit * R);
  const colPaths = new Int32Array(scanLimit * C);
  const measureColumns: MeasureColumn[] = measures.map((measure) => {
    if (measure.aggregation === 'count') {
      return measure.field ? { kind: 'present', flags: new Uint8Array(scanLimit) } : { kind: 'always' };
    }
    if (measure.aggregation === 'distinct') {
      return { kind: 'distinct', values: new Array<unknown>(scanLimit) };
    }
    return { kind: 'numeric', values: new Float64Array(scanLimit) };
  });

  const rowMarginBanks = measures.map((measure) => new MeasureAccumulatorBank(measure.aggregation, 64));
  const colMarginBanks = measures.map((measure) => new MeasureAccumulatorBank(measure.aggregation, 64));

  // Assign each unique referenced field an integer slot.
  const activeFieldSlots = new Map<PivotFieldInfo, number>();
  const activeFields: PivotFieldInfo[] = [];
  const slotOf = (field: PivotFieldInfo): number => {
    let slot = activeFieldSlots.get(field);
    if (slot === undefined) {
      slot = activeFields.length;
      activeFieldSlots.set(field, slot);
      activeFields.push(field);
    }
    return slot;
  };
  const measureSlots = measures.map((measure) => (measure.field ? slotOf(measure.field) : -1));
  const rowSlots = rowFields.map(slotOf);
  const colSlots = columnFields.map(slotOf);
  const fieldCount = activeFields.length;
  const slotValues = new Array<unknown>(fieldCount);

  const accumulateBanks = (
    banks: readonly MeasureAccumulatorBank[],
    nodeIndex: number,
    recordIndex: number,
  ): void => {
    for (let m = 0; m < M; m += 1) {
      const bank = banks[m]!;
      const col = measureColumns[m]!;
      if (col.kind === 'numeric') bank.addNumeric(nodeIndex, col.values[recordIndex]!);
      else if (col.kind === 'always') bank.addCount(nodeIndex, 1);
      else if (col.kind === 'present') bank.addCount(nodeIndex, col.flags[recordIndex]!);
      else bank.addDistinct(nodeIndex, col.values[recordIndex]);
    }
  };

  const descendMember = (
    parent: MutableNode,
    member: Member,
    nodes: MutableNode[],
    lookups: NodeLookup[],
    banks: readonly MeasureAccumulatorBank[],
    axisDepth: number,
  ): MutableNode => {
    const parentLookup = lookups[parent.index]!;
    const byKey = (parentLookup.byKey ??= new Map());
    let child = byKey.get(member.key);
    if (!child) {
      const childIndex = nodes.length;
      const childDepth = parent.depth + 1;
      child = createNode(childIndex, childDepth, parent, member, childDepth === axisDepth);
      byKey.set(member.key, child);
      parent.children.push(child);
      nodes.push(child);
      lookups.push({ seen: parent.children.length - 1, rank: member.rank, sortValue: member.sortValue });
      if (childIndex >= banks[0]!.capacity) {
        // These banks are about to double: drop the measures that no longer fit first.
        const fitting = measuresFor(rowMarginBanks[0]!.capacity + colMarginBanks[0]!.capacity + childIndex);
        if (fitting < M) {
          M = fitting;
          for (const list of [measures, measureColumns, rowMarginBanks, colMarginBanks]) list.length = M;
        }
        for (let m = 0; m < M; m += 1) banks[m]!.ensureCapacity(childIndex + 1);
      }
      if (member.blank) parentLookup.blankChild = child;
      else if (member.rank === 4 && typeof member.value === 'string') {
        (parentLookup.byString ??= new Map()).set(member.value, child);
      } else if (member.rank === 0 && typeof member.value === 'number') {
        (parentLookup.byNumber ??= new Map()).set(member.value, child);
      } else if (member.rank === 1 && typeof member.sortValue === 'number') {
        (parentLookup.byDateDay ??= new Map()).set(member.sortValue, child);
      }
    }
    child.records += 1;
    return child;
  };

  /** Field-level raw date-string -> calendar-day cache shared across parent groups. */
  const dateStringCaches = new Map<PivotFieldInfo, Map<string, number | null>>();
  const dateDayForString = (raw: string, field: PivotFieldInfo): number | null => {
    let cache = dateStringCaches.get(field);
    if (!cache) {
      cache = new Map();
      dateStringCaches.set(field, cache);
    }
    const cached = cache.get(raw);
    if (cached !== undefined) return cached;
    const parsed = calendarDay(raw, field.zoneOffset);
    const day = parsed === undefined ? null : parsed;
    if (cache.size < MAX_DATE_RAW_CACHE) cache.set(raw, day);
    return day;
  };

  const descendDateDay = (
    parent: MutableNode,
    parentLookup: NodeLookup,
    day: number | null,
    nodes: MutableNode[],
    lookups: NodeLookup[],
    banks: readonly MeasureAccumulatorBank[],
    axisDepth: number,
  ): MutableNode => {
    if (day === null) {
      if (parentLookup.blankChild) {
        parentLookup.blankChild.records += 1;
        return parentLookup.blankChild;
      }
      return descendMember(parent, BLANK, nodes, lookups, banks, axisDepth);
    }
    const existing = parentLookup.byDateDay?.get(day);
    if (existing) {
      existing.records += 1;
      return existing;
    }
    return descendMember(
      parent,
      { key: `d:${day}`, value: new Date(day), blank: false, rank: 1, sortValue: day },
      nodes,
      lookups,
      banks,
      axisDepth,
    );
  };

  const descendValue = (
    parent: MutableNode,
    raw: unknown,
    field: PivotFieldInfo,
    nodes: MutableNode[],
    lookups: NodeLookup[],
    banks: readonly MeasureAccumulatorBank[],
    axisDepth: number,
  ): MutableNode => {
    const parentLookup = lookups[parent.index]!;
    if (raw === null || raw === undefined || raw === '' || (typeof raw === 'number' && Number.isNaN(raw))) {
      const blank = parentLookup.blankChild;
      if (blank) {
        blank.records += 1;
        return blank;
      }
      return descendMember(parent, BLANK, nodes, lookups, banks, axisDepth);
    }
    if (field.type === 'date') {
      if (typeof raw === 'string') {
        const hit = parentLookup.byString?.get(raw);
        if (hit) {
          hit.records += 1;
          return hit;
        }
        const child = descendDateDay(parent, parentLookup, dateDayForString(raw, field), nodes, lookups, banks, axisDepth);
        const byString = (parentLookup.byString ??= new Map());
        if (byString.size < MAX_DATE_RAW_CACHE) byString.set(raw, child);
        return child;
      }
      const epoch = typeof raw === 'number' ? raw : typeof raw === 'object' ? readDateEpochMs(raw) : undefined;
      if (epoch !== undefined) {
        const normEpoch = epoch === 0 ? 0 : epoch;
        const validEpoch = Number.isFinite(normEpoch) && Math.abs(normEpoch) <= 8.64e15;
        if (validEpoch) {
          const hit = parentLookup.byNumber?.get(normEpoch);
          if (hit) {
            hit.records += 1;
            return hit;
          }
        }
        const rawDay = validEpoch ? Math.floor((normEpoch + field.zoneOffset(normEpoch)) / DAY) * DAY : undefined;
        const day = rawDay !== undefined && Math.abs(rawDay) <= 8.64e15 ? rawDay : null;
        const child = descendDateDay(parent, parentLookup, day, nodes, lookups, banks, axisDepth);
        if (validEpoch) {
          const byNumber = (parentLookup.byNumber ??= new Map());
          if (byNumber.size < MAX_DATE_RAW_CACHE) byNumber.set(normEpoch, child);
        }
        return child;
      }
      return descendDateDay(parent, parentLookup, null, nodes, lookups, banks, axisDepth);
    }
    let hit: MutableNode | undefined;
    if (typeof raw === 'string' && field.type === 'string') hit = parentLookup.byString?.get(raw);
    else if (typeof raw === 'number') hit = parentLookup.byNumber?.get(raw === 0 ? 0 : raw);
    if (hit) {
      hit.records += 1;
      return hit;
    }
    return descendMember(parent, memberOf(raw, field), nodes, lookups, banks, axisDepth);
  };

  let recordCount = 0;
  if (dataArray !== null) {
    for (let i = 0; i < scanLimit; i += 1) {
      let descriptor: PropertyDescriptor | undefined;
      try {
        descriptor = Object.getOwnPropertyDescriptor(dataArray, i);
      } catch {
        break;
      }
      if (!descriptor || !('value' in descriptor)) continue;
      const record = descriptor.value;
      if (!isRecord(record)) continue;

      for (let f = 0; f < fieldCount; f += 1) slotValues[f] = readField(activeFields[f]!, record);

      for (let m = 0; m < M; m += 1) {
        const col = measureColumns[m]!;
        if (col.kind === 'always') continue;
        const raw = slotValues[measureSlots[m]!];
        if (col.kind === 'numeric') {
          if (typeof raw === 'number' && Number.isFinite(raw)) {
            col.values[recordCount] = raw === 0 ? 0 : raw;
          } else {
            col.values[recordCount] = Number.NaN;
          }
        } else if (col.kind === 'present') {
          col.flags[recordCount] = isMissing(raw) ? 0 : 1;
        } else {
          col.values[recordCount] = raw;
        }
      }

      rowRoot.records += 1;
      colRoot.records += 1;
      let node = rowRoot;
      const rowBase = recordCount * R;
      for (let r = 0; r < R; r += 1) {
        node = descendValue(node, slotValues[rowSlots[r]!], rowFields[r]!, rowNodes, rowLookups, rowMarginBanks, R);
        rowPaths[rowBase + r] = node.index;
      }
      // Accumulate only into the leaf row node (or rowRoot when R === 0); ancestors roll up once below.
      accumulateBanks(rowMarginBanks, node.index, recordCount);
      if (C > 0) {
        node = colRoot;
        const colBase = recordCount * C;
        for (let c = 0; c < C; c += 1) {
          node = descendValue(node, slotValues[colSlots[c]!], columnFields[c]!, colNodes, colLookups, colMarginBanks, C);
          colPaths[colBase + c] = node.index;
        }
        accumulateBanks(colMarginBanks, node.index, recordCount);
      }
      recordCount += 1;
    }
  }

  const rollupMargins = (node: MutableNode, banks: readonly MeasureAccumulatorBank[], includeRoot: boolean): void => {
    const kids = node.children;
    if (kids.length === 0) return;
    for (let i = 0; i < kids.length; i += 1) rollupMargins(kids[i]!, banks, true);
    if (!includeRoot && node.depth === 0) return;
    for (let i = 0; i < kids.length; i += 1) {
      const childIdx = kids[i]!.index;
      for (let m = 0; m < M; m += 1) banks[m]!.mergeInto(node.index, childIdx);
    }
  };
  if (R > 0) rollupMargins(rowRoot, rowMarginBanks, true);
  if (C > 1) rollupMargins(colRoot, colMarginBanks, false);

  const collator = getCollator(input.locale, { numeric: true });
  const orderTree = (node: MutableNode, axisFields: readonly PivotFieldInfo[], lookups: readonly NodeLookup[]): void => {
    if (node.children.length === 0) return;
    const field = axisFields[node.depth]!;
    node.children.sort((left, right) => compareMembers(left, right, lookups, field.order, collator));
    for (const child of node.children) orderTree(child, axisFields, lookups);
  };
  orderTree(rowRoot, rowFields, rowLookups);
  orderTree(colRoot, columnFields, colLookups);

  const memberPath = (record: object, axis: LyraPivotAxis, depth: number): string => {
    const axisFields = axis === 'row' ? rowFields : columnFields;
    const keys = axisFields.slice(0, depth).map((field) => memberOf(readField(field, record), field).key);
    return JSON.stringify(keys);
  };

  const rowMarginValues = finalizeBanks(rowMarginBanks, rowNodes.length);
  const colMarginValues = finalizeBanks(colMarginBanks, colNodes.length);
  const cellCapacity = rowNodes.length * colNodes.length;
  const useDense = cellCapacity <= MAX_DENSE_INTERIOR_CELLS;
  const useDenseValues = useDense && cellCapacity * M <= MAX_DENSE_INTERIOR_VALUES;
  const interiorCache: InteriorCache = {
    values: new Map(),
    denseValues: useDenseValues ? new Float64Array(cellCapacity * M) : undefined,
    computedDense: useDense ? new Uint8Array(cellCapacity) : undefined,
    computedSparse: useDense ? undefined : new Set<number>(),
  };

  const trimmedColumns: readonly MeasureColumn[] = recordCount === scanLimit
    ? measureColumns
    : measureColumns.map((col) => {
        if (col.kind === 'numeric') return { kind: 'numeric', values: col.values.subarray(0, recordCount) };
        if (col.kind === 'present') return { kind: 'present', flags: col.flags.subarray(0, recordCount) };
        if (col.kind === 'distinct') return { kind: 'distinct', values: col.values.slice(0, recordCount) };
        return col;
      });

  const finalRowPaths = recordCount === scanLimit ? rowPaths : rowPaths.subarray(0, recordCount * R);
  const finalColPaths = recordCount === scanLimit ? colPaths : colPaths.subarray(0, recordCount * C);

  // Build a compact CSR index mapping every row-tree node (at any depth) to its contiguous slice
  // of fact record indices, so expanding a collapsed group scans only that group's records.
  let rowRecStart: Int32Array | undefined;
  let rowRecEnd: Int32Array | undefined;
  let rowRecordOrder: Uint32Array | undefined;
  if (R > 0 && C > 0 && recordCount > 0) {
    const nodeCount = rowNodes.length;
    rowRecStart = new Int32Array(nodeCount);
    rowRecEnd = new Int32Array(nodeCount);
    let cursor = 0;
    const assignRanges = (node: MutableNode): void => {
      rowRecStart![node.index] = cursor;
      if (node.children.length === 0) {
        cursor += node.records;
      } else {
        for (let i = 0; i < node.children.length; i += 1) assignRanges(node.children[i]!);
      }
      rowRecEnd![node.index] = cursor;
    };
    assignRanges(rowRoot);
    const writePos = new Int32Array(rowRecStart);
    rowRecordOrder = new Uint32Array(recordCount);
    const leafOffset = R - 1;
    for (let i = 0; i < recordCount; i += 1) {
      const leaf = finalRowPaths[i * R + leafOffset]!;
      const pos = writePos[leaf]!;
      rowRecordOrder[pos] = i;
      writePos[leaf] = pos + 1;
    }
  }

  const baseModel: ModelInternals = {
    fields, rowFields, columnFields, measures, configuredMeasures: admitted, implicitCount, sort: null, rowRoot, colRoot,
    recordCount, sourceCount, recordLimited: sourceCount > limit, memberPath,
    rowNodes, colNodes,
    rowPaths: finalRowPaths,
    colPaths: finalColPaths,
    rowRecStart, rowRecEnd, rowRecordOrder,
    measureColumns: trimmedColumns,
    rowMarginValues, colMarginValues, interiorCache,
  };
  return input.sort == null ? baseModel : sortPivotModel(baseModel, input.sort, input.locale);
}

/** One value-column group of the grid: a leaf column member, a column subtotal, or the grand total. */
export interface PivotColumn {
  readonly kind: 'member' | 'subtotal' | 'total';
  /** The column member (the column root for the grand total). */
  readonly node: PivotNode;
}

/** Render caps of a grid: whole numbers of at least one. */
export interface PivotGridCaps {
  readonly maxRows: number;
  readonly maxColumns: number;
}

/** The rendered slice of a model: visible rows, value columns and their cells. */
export interface PivotGrid {
  /** Visible row members in display order, capped; the grand-total row is not included. */
  readonly rows: readonly PivotNode[];
  /** Row members visible with collapse applied, before the cap. */
  readonly totalRows: number;
  /** Value-column groups (each spans every measure), capped; the grand total is always last. */
  readonly columns: readonly PivotColumn[];
  /** Value columns (groups x configured measures) before any limit. */
  readonly totalValueColumns: number;
  /** Value columns rendered. */
  readonly shownValueColumns: number;
  /** The aggregated value of measure `measure` for a row (or the row root) and column group. */
  value(row: PivotNode, column: PivotColumn, measure: number): number | null;
}

/** The ancestor of `node` at `depth` (the node itself at its own depth). */
export function ancestorAt(node: PivotNode, depth: number): PivotNode {
  let current = node;
  while (current.depth > depth && current.parent) current = current.parent;
  return current;
}

/** Applies collapse and the render caps, then aggregates any visible interior cells not yet cached. */
export function buildPivotGrid(source: PivotModel, collapsed: ReadonlySet<string>, caps: PivotGridCaps): PivotGrid {
  const model = source as ModelInternals;
  const { maxRows, maxColumns } = caps;
  const M = model.measures.length;
  const R = model.rowFields.length;
  const C = model.columnFields.length;

  const rows: PivotNode[] = [];
  let totalRows = 0;
  const walk = (node: PivotNode): void => {
    for (const child of node.children) {
      totalRows += 1;
      if (rows.length < maxRows) rows.push(child);
      if (child.children.length > 0 && !collapsed.has(child.key)) walk(child);
    }
  };
  walk(model.rowNodes[0]!);

  const all: PivotColumn[] = [];
  const visit = (node: PivotNode): void => {
    if (node.depth === C) {
      all.push({ kind: 'member', node });
      return;
    }
    for (const child of node.children) visit(child);
    if (node.depth > 0 && C >= 2) all.push({ kind: 'subtotal', node });
  };
  if (C > 0) visit(model.colNodes[0]!);
  const total: PivotColumn = { kind: 'total', node: model.colRoot };
  let columns = [...all, total];
  const totalValueColumns = columns.length * Math.max(M, model.configuredMeasures.length);
  if (columns.length * M > maxColumns) {
    const keep = Math.max(1, Math.floor(maxColumns / M));
    columns = [...all.slice(0, keep - 1), total];
  }

  const colCount = model.colNodes.length;
  const { values: interiorValues, denseValues, computedDense, computedSparse } = model.interiorCache;
  if (R > 0 && C > 0 && rows.length > 0 && columns.length > 1) {
    let rowSlot: Int32Array | undefined;
    let colSlot: Int32Array | undefined;
    const neededRows: number[] = [];
    const neededCols: number[] = [];
    let missingCount = 0;
    for (let ri = 0; ri < rows.length; ri += 1) {
      const rowIndex = rows[ri]!.index;
      const rowBase = rowIndex * colCount;
      for (let ci = 0; ci < columns.length; ci += 1) {
        const colIndex = columns[ci]!.node.index;
        if (colIndex === 0) continue;
        const key = rowBase + colIndex;
        const computed = computedDense ? computedDense[key] === 1 : computedSparse!.has(key);
        if (!computed) {
          if (!rowSlot) {
            rowSlot = new Int32Array(model.rowNodes.length);
            rowSlot.fill(-1);
            colSlot = new Int32Array(colCount);
            colSlot.fill(-1);
          }
          if (rowSlot[rowIndex]! < 0) {
            rowSlot[rowIndex] = neededRows.length;
            neededRows.push(rowIndex);
          }
          if (colSlot![colIndex]! < 0) {
            colSlot![colIndex] = neededCols.length;
            neededCols.push(colIndex);
          }
          missingCount += 1;
        }
      }
    }
    if (missingCount > 0 && rowSlot && colSlot) {
      const nRows = neededRows.length;
      const nCols = neededCols.length;
      const neededCells = nRows * nCols;
      const banks = model.measures.map((measure) => new MeasureAccumulatorBank(measure.aggregation, neededCells));
      const { rowPaths, colPaths, measureColumns, recordCount, rowRecStart, rowRecEnd, rowRecordOrder } = model;
      // Only skip already-cached interior cells if this batch mixes cached and uncached pairs.
      const partiallyCached = missingCount < neededCells;
      const cellSkip = partiallyCached ? new Uint8Array(neededCells) : undefined;
      if (cellSkip) {
        for (let r = 0; r < nRows; r += 1) {
          const rowBase = neededRows[r]! * colCount;
          const slotBase = r * nCols;
          for (let c = 0; c < nCols; c += 1) {
            const key = rowBase + neededCols[c]!;
            if (computedDense ? computedDense[key] === 1 : computedSparse!.has(key)) {
              cellSkip[slotBase + c] = 1;
            }
          }
        }
      }

      // Compute pairwise-disjoint CSR slices for maximal needed row subtrees so expanding a subset
      // of collapsed groups scans only those groups' records instead of all `recordCount` facts.
      let sliceStarts: number[] | undefined;
      let sliceEnds: number[] | undefined;
      if (rowRecStart && rowRecEnd && rowRecordOrder) {
        const ranges: Array<{ start: number; end: number }> = [];
        for (let r = 0; r < nRows; r += 1) {
          const nodeIdx = neededRows[r]!;
          let coveredByAncestor = false;
          let parent = model.rowNodes[nodeIdx]!.parent;
          while (parent && parent.depth > 0) {
            if (rowSlot[parent.index]! >= 0) {
              coveredByAncestor = true;
              break;
            }
            parent = parent.parent;
          }
          if (coveredByAncestor) continue;
          const start = rowRecStart[nodeIdx]!;
          const end = rowRecEnd[nodeIdx]!;
          if (end > start) ranges.push({ start, end });
        }
        ranges.sort((a, b) => a.start - b.start);
        const mergedStarts: number[] = [];
        const mergedEnds: number[] = [];
        let totalSliceRecords = 0;
        for (let i = 0; i < ranges.length; i += 1) {
          const range = ranges[i]!;
          totalSliceRecords += range.end - range.start;
          const last = mergedEnds.length - 1;
          if (last >= 0 && mergedEnds[last] === range.start) {
            mergedEnds[last] = range.end;
          } else {
            mergedStarts.push(range.start);
            mergedEnds.push(range.end);
          }
        }
        if (totalSliceRecords < recordCount) {
          sliceStarts = mergedStarts;
          sliceEnds = mergedEnds;
        }
      }

      // When no interior cell in this batch is partially cached, any ancestor row or column node
      // whose children are ALL in the current batch can be rolled up bottom-up after scanning only
      // the non-rolled-up nodes, eliminating redundant per-record writes across ancestor depths.
      let scanRowSlot = rowSlot;
      let scanColSlot = colSlot;
      let rowRollupNodes: PivotNode[] | undefined;
      let colRollupNodes: PivotNode[] | undefined;
      let rowWillRollup: Uint8Array | undefined;
      if (!cellSkip) {
        for (let r = 0; r < nRows; r += 1) {
          const node = model.rowNodes[neededRows[r]!]!;
          if (node.children.length === 0) continue;
          let allKids = true;
          for (let k = 0; k < node.children.length; k += 1) {
            if (rowSlot[node.children[k]!.index]! < 0) {
              allKids = false;
              break;
            }
          }
          if (allKids) {
            if (!rowRollupNodes) {
              rowRollupNodes = [];
              rowWillRollup = new Uint8Array(nRows);
              scanRowSlot = new Int32Array(rowSlot);
            }
            rowRollupNodes.push(node);
            rowWillRollup![r] = 1;
            scanRowSlot[node.index] = -1;
          }
        }
        for (let c = 0; c < nCols; c += 1) {
          const node = model.colNodes[neededCols[c]!]!;
          if (node.children.length === 0) continue;
          let allKids = true;
          for (let k = 0; k < node.children.length; k += 1) {
            if (colSlot[node.children[k]!.index]! < 0) {
              allKids = false;
              break;
            }
          }
          if (allKids) {
            if (!colRollupNodes) {
              colRollupNodes = [];
              scanColSlot = new Int32Array(colSlot);
            }
            colRollupNodes.push(node);
            scanColSlot[node.index] = -1;
          }
        }
      }

      let rMin = R;
      let rMax = -1;
      for (let r = 0; r < nRows; r += 1) {
        const node = model.rowNodes[neededRows[r]!]!;
        if (scanRowSlot[node.index]! < 0) continue;
        const depthIdx = node.depth - 1;
        if (depthIdx < rMin) rMin = depthIdx;
        if (depthIdx > rMax) rMax = depthIdx;
      }
      let cMin = C;
      let cMax = -1;
      for (let c = 0; c < nCols; c += 1) {
        const node = model.colNodes[neededCols[c]!]!;
        if (scanColSlot[node.index]! < 0) continue;
        const depthIdx = node.depth - 1;
        if (depthIdx < cMin) cMin = depthIdx;
        if (depthIdx > cMax) cMax = depthIdx;
      }

      if (rMin <= rMax && cMin <= cMax) {
        for (let m = 0; m < M; m += 1) {
          banks[m]!.accumulateGrid(
            measureColumns[m]!,
            rowPaths,
            colPaths,
            R,
            C,
            rMin,
            rMax,
            cMin,
            cMax,
            scanRowSlot,
            scanColSlot,
            nCols,
            recordCount,
            cellSkip,
            sliceStarts ? rowRecordOrder : undefined,
            sliceStarts,
            sliceEnds,
          );
        }
      }

      if (colRollupNodes) {
        colRollupNodes.sort((a, b) => b.depth - a.depth);
        for (let m = 0; m < M; m += 1) {
          const bank = banks[m]!;
          for (let r = 0; r < nRows; r += 1) {
            if (rowWillRollup && rowWillRollup[r]) continue;
            const rowOff = r * nCols;
            for (let i = 0; i < colRollupNodes.length; i += 1) {
              const colNode = colRollupNodes[i]!;
              const into = rowOff + colSlot[colNode.index]!;
              const kids = colNode.children;
              for (let k = 0; k < kids.length; k += 1) {
                bank.mergeInto(into, rowOff + colSlot[kids[k]!.index]!);
              }
            }
          }
        }
      }

      if (rowRollupNodes) {
        rowRollupNodes.sort((a, b) => b.depth - a.depth);
        for (let m = 0; m < M; m += 1) {
          const bank = banks[m]!;
          for (let i = 0; i < rowRollupNodes.length; i += 1) {
            const rowNode = rowRollupNodes[i]!;
            const intoBase = rowSlot[rowNode.index]! * nCols;
            const kids = rowNode.children;
            for (let k = 0; k < kids.length; k += 1) {
              const fromBase = rowSlot[kids[k]!.index]! * nCols;
              for (let c = 0; c < nCols; c += 1) {
                bank.mergeInto(intoBase + c, fromBase + c);
              }
            }
          }
        }
      }
      for (let r = 0; r < nRows; r += 1) {
        const rowBase = neededRows[r]! * colCount;
        const slotBase = r * nCols;
        for (let c = 0; c < nCols; c += 1) {
          const cellIdx = slotBase + c;
          if (cellSkip && cellSkip[cellIdx]) continue;
          const key = rowBase + neededCols[c]!;
          if (denseValues) {
            const valBase = key * M;
            for (let m = 0; m < M; m += 1) {
              const res = banks[m]!.resultAt(cellIdx);
              denseValues[valBase + m] = res === null ? Number.NaN : res;
            }
          } else {
            let hasAny = false;
            const finalized = new Array<number | null>(M);
            for (let m = 0; m < M; m += 1) {
              const res = banks[m]!.resultAt(cellIdx);
              finalized[m] = res;
              if (res !== null) hasAny = true;
            }
            if (hasAny) interiorValues.set(key, finalized);
          }
          if (computedDense) computedDense[key] = 1;
          else computedSparse!.add(key);
        }
      }
    }
  }

  const value = (row: PivotNode, column: PivotColumn, measure: number): number | null => {
    if (column.node.depth === 0) return model.rowMarginValues[row.index * M + measure] ?? null;
    if (row.depth === 0) return model.colMarginValues[column.node.index * M + measure] ?? null;
    const key = row.index * colCount + column.node.index;
    if (denseValues) {
      const v = denseValues[key * M + measure]!;
      return v === v ? v : null;
    }
    return interiorValues.get(key)?.[measure] ?? null;
  };

  return { rows, totalRows, columns, totalValueColumns, shownValueColumns: columns.length * M, value };
}

/** Text the export matrix needs from the component (all localized there). */
export interface PivotMatrixText {
  member(node: PivotNode, axis: LyraPivotAxis): string;
  measure(index: number): string;
  field(field: PivotFieldInfo): string;
  readonly grandTotal: string;
  subtotal(label: string): string;
}

/** The label of value-column group `column` on column header level `level` (0-based). */
export function columnHeaderText(column: PivotColumn, level: number, text: Pick<PivotMatrixText, 'member' | 'grandTotal' | 'subtotal'>): string {
  if (column.kind === 'total') return level === 0 ? text.grandTotal : '';
  const depth = column.node.depth;
  if (level + 1 < depth || (column.kind === 'member' && level + 1 === depth)) {
    return text.member(ancestorAt(column.node, level + 1), 'column');
  }
  return level + 1 === depth ? text.subtotal(text.member(column.node, 'column')) : '';
}

/**
 * The rendered grid as rows of cells for CSV/TSV: one header row per column field plus a measure
 * row, one leading column per row field, raw numbers (`null` for an empty cell).
 */
export function pivotMatrix(model: PivotModel, grid: PivotGrid, text: PivotMatrixText): (string | number | null)[][] {
  const R = model.rowFields.length;
  const C = model.columnFields.length;
  const lead = Math.max(R, 1);
  const matrix: (string | number | null)[][] = [];
  for (let level = 0; level < C; level += 1) {
    const line: (string | number | null)[] = Array.from({ length: lead }, () => '');
    for (const column of grid.columns) {
      const label = columnHeaderText(column, level, text);
      for (let m = 0; m < model.measures.length; m += 1) line.push(label);
    }
    matrix.push(line);
  }
  const measureLine: (string | number | null)[] = R > 0 ? model.rowFields.map((field) => text.field(field)) : [''];
  for (const _column of grid.columns) for (let m = 0; m < model.measures.length; m += 1) measureLine.push(text.measure(m));
  matrix.push(measureLine);
  const body = (row: PivotNode, lead0: readonly string[]): void => {
    const line: (string | number | null)[] = [...lead0];
    for (const column of grid.columns) for (let m = 0; m < model.measures.length; m += 1) line.push(grid.value(row, column, m));
    matrix.push(line);
  };
  for (const row of grid.rows) {
    body(row, Array.from({ length: lead }, (_, k) => (k + 1 <= row.depth ? text.member(ancestorAt(row, k + 1), 'row') : '')));
  }
  body(model.rowRoot, [text.grandTotal, ...Array.from({ length: lead - 1 }, () => '')]);
  return matrix;
}
