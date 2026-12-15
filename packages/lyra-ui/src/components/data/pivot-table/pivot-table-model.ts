/**
 * The pure aggregation engine behind `<lr-pivot-table>`: admission of caller fields, layout and
 * measures, member trees per axis, margin and cell aggregation, render caps and the export matrix.
 * Nothing here touches the DOM, so the component memoizes each stage by input identity and the
 * colocated property test checks it against a naive oracle.
 */
import { parseIsoDate, utcDate } from '../../../internal/calendar-date.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import { isDateObject } from '../../../internal/dom-guards.js';
import { getCollator } from '../../../internal/intl-cache.js';
import { compareNullable } from '../../../internal/sort-compare.js';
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
  /** Reads the value from a record. Defaults to the record's own property named `id`. A throwing
   *  accessor reads as a missing value. */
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

/** The most fields one axis (`rows` or `columns`) nests; later ids are ignored. */
export const PIVOT_MAX_AXIS_FIELDS = 32;

/** The most entries read from `fields`, `measures`, `rows`, `columns` or `collapsedKeys`. */
export const PIVOT_MAX_CONFIG_ENTRIES = 10_000;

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

interface MutableNode extends PivotNode {
  readonly children: MutableNode[];
  readonly parent: MutableNode | null;
  records: number;
  readonly seen: number;
  readonly rank: number;
  readonly sortValue: unknown;
  readonly byKey: Map<string, MutableNode>;
}

interface Member {
  readonly key: string;
  readonly value: unknown;
  readonly blank: boolean;
  readonly rank: number;
  readonly sortValue: unknown;
}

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
}

/** The aggregated pivot: trees, margins and per-record paths. */
export interface PivotModel {
  readonly fields: ReadonlyMap<string, PivotFieldInfo>;
  readonly rowFields: readonly PivotFieldInfo[];
  readonly columnFields: readonly PivotFieldInfo[];
  readonly measures: readonly PivotMeasureInfo[];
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

interface ModelInternals extends PivotModel {
  readonly rowNodes: readonly MutableNode[];
  readonly colNodes: readonly MutableNode[];
  readonly rowPaths: Int32Array;
  readonly colPaths: Int32Array;
  readonly values: readonly unknown[];
  readonly rowMargin: (Accumulator | undefined)[];
  readonly colMargin: (Accumulator | undefined)[];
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
      const descriptor = getOwnDataDescriptor(value, String(index));
      if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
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

/** A record's own value for `key`, or a class getter's, never an inherited method or prototype link. */
function ownValue(record: object, key: string): unknown {
  const value = (record as Record<string, unknown>)[key];
  if (value === undefined || Object.hasOwn(record, key)) return value;
  return typeof value === 'function' || key === '__proto__' ? undefined : value;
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
  // isDateObject() has already brand-checked the receiver, so getTime() cannot throw here.
  if (isDateObject(value)) time = Date.prototype.getTime.call(value);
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
  if (field.type === 'date' || isDateObject(value)) {
    const day = calendarDay(value, field.zoneOffset);
    return day === undefined ? BLANK : { key: `d:${day}`, value: new Date(day), blank: false, rank: 1, sortValue: day };
  }
  if (isMissing(value)) return BLANK;
  let raw = value;
  if (field.type === 'number' && typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) raw = Number(raw);
  switch (typeof raw) {
    case 'number': {
      const value = raw === 0 ? 0 : raw;
      return { key: `n:${value}`, value, blank: false, rank: 0, sortValue: value };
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

const RECORD_PRESENT = true;

/** Values above this magnitude accumulate scaled down, so no partial sum can overflow: which
 *  accumulator a value joins depends on the value alone, never on the order of the records. */
const LARGE = 2 ** 900;
const SCALE = 2 ** 100;

/** A running sum with Neumaier's compensation, which keeps the low-order bits a plain sum drops. */
class CompensatedSum {
  private sum = 0;
  private compensation = 0;

  add(value: number): void {
    const total = this.sum + value;
    this.compensation += Math.abs(this.sum) >= Math.abs(value) ? (this.sum - total) + value : (value - total) + this.sum;
    this.sum = total;
  }

  get value(): number {
    return this.sum + this.compensation;
  }
}

/** One measure's running state for one cell. */
class Accumulator {
  present = 0;
  finite = 0;
  readonly sum = new CompensatedSum();
  large?: CompensatedSum;
  min = Number.POSITIVE_INFINITY;
  max = Number.NEGATIVE_INFINITY;
  distinct?: Set<unknown>;
  dates?: Set<number>;

  add(value: unknown, aggregation: LyraPivotAggregation): void {
    if (isMissing(value)) return;
    if (aggregation === 'distinct') {
      if (isDateObject(value)) {
        const time = dateTime(value);
        if (time === undefined) return;
        (this.dates ??= new Set()).add(time);
      } else (this.distinct ??= new Set()).add(value);
      this.present += 1;
      return;
    }
    this.present += 1;
    if (aggregation === 'count' || typeof value !== 'number' || !Number.isFinite(value)) return;
    this.finite += 1;
    // -0 folds into 0, so min and max never depend on which zero came first.
    const number = value === 0 ? 0 : value;
    if (Math.abs(number) > LARGE) (this.large ??= new CompensatedSum()).add(number / SCALE);
    else this.sum.add(number);
    if (number < this.min) this.min = number;
    if (number > this.max) this.max = number;
  }

  result(aggregation: LyraPivotAggregation): number | null {
    switch (aggregation) {
      case 'count':
        return this.present;
      case 'distinct':
        return (this.distinct?.size ?? 0) + (this.dates?.size ?? 0);
      default:
        break;
    }
    if (this.finite === 0) return null;
    if (aggregation === 'min') return this.min;
    if (aggregation === 'max') return this.max;
    const divisor = aggregation === 'avg' ? this.finite : 1;
    const total = ((this.large?.value ?? 0) / divisor) * SCALE + this.sum.value / divisor;
    // Only a true total beyond the number range saturates; a zero total is never -0.
    return Math.min(Number.MAX_VALUE, Math.max(-Number.MAX_VALUE, total)) || 0;
  }
}

/**
 * Aggregates `values` (one per record of a cell holding `records` records). Missing values (`null`,
 * `undefined`, `''`, `NaN`) are skipped by every aggregation; `sum`/`avg`/`min`/`max` read finite
 * numbers only and return `null` when none qualifies. `count` counts present values and
 * `distinct` distinct present values; both return `null` for a cell without records.
 */
export function aggregateValues(
  aggregation: LyraPivotAggregation,
  values: readonly unknown[],
  records: number,
): number | null {
  if (records <= 0) return null;
  const accumulator = new Accumulator();
  for (const value of values) accumulator.add(value, aggregation);
  return accumulator.result(aggregation);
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

function createNode(index: number, depth: number, parent: MutableNode | null, member: Member, seen: number): MutableNode {
  const key = parent === null ? '[]' : `${parent.key.slice(0, -1)}${parent.depth === 0 ? '' : ','}${JSON.stringify(member.key)}]`;
  return {
    index, depth, key, value: member.value, blank: member.blank, parent, children: [], records: 0, seen,
    rank: member.rank, sortValue: member.sortValue, byKey: new Map(),
  };
}

function compareMembers(left: MutableNode, right: MutableNode, order: LyraPivotMemberOrder, collator: Intl.Collator): number {
  if (left.blank !== right.blank) return left.blank ? 1 : -1;
  if (order === 'source' || left.blank) return left.seen - right.seen;
  let compared = left.rank - right.rank;
  if (compared === 0) {
    const a = left.sortValue;
    const b = right.sortValue;
    if (typeof a === 'string' && typeof b === 'string') compared = collator.compare(a, b);
    else compared = (a as number) < (b as number) ? -1 : (a as number) > (b as number) ? 1 : 0;
  }
  if (order === 'desc') compared = -compared;
  return compared || left.seen - right.seen;
}

/** Builds the trees and margins. Pure: equal input yields an equal model. */
export function buildPivotModel(input: PivotInput): PivotModel {
  const fields = admitFields(input.fields);
  const used = new Set<string>();
  const rowFields = admitAxis(input.rows, fields, used);
  const columnFields = admitAxis(input.columns, fields, used);
  const admitted = admitMeasures(input.measures, fields);
  const implicitCount = admitted.length === 0;
  const measures = implicitCount ? [IMPLICIT_COUNT] : admitted;
  const sort = admitSort(input.sort, measures);
  const limit = typeof input.recordLimit === 'number' && Number.isFinite(input.recordLimit) && input.recordLimit >= 0
    ? Math.min(Math.floor(input.recordLimit), PIVOT_MAX_RECORDS) : PIVOT_MAX_RECORDS;
  const { entries: data, length: sourceCount } = pivotArraySnapshot(input.data, limit);
  const scanned = data.length;

  const rowRoot = createNode(0, 0, null, ROOT, 0);
  const colRoot = createNode(0, 0, null, ROOT, 0);
  const rowNodes: MutableNode[] = [rowRoot];
  const colNodes: MutableNode[] = [colRoot];
  const M = measures.length;
  const rowPaths: number[] = [];
  const colPaths: number[] = [];
  const values: unknown[] = [];
  const rowMargin: (Accumulator | undefined)[] = [];
  const colMargin: (Accumulator | undefined)[] = [];
  const accumulate = (margin: (Accumulator | undefined)[], index: number, offset: number): void => {
    for (let m = 0; m < M; m += 1) {
      const slot = index * M + m;
      (margin[slot] ??= new Accumulator()).add(values[offset + m], measures[m]!.aggregation);
    }
  };
  const descend = (parent: MutableNode, member: Member, nodes: MutableNode[]): MutableNode => {
    let child = parent.byKey.get(member.key);
    if (!child) {
      child = createNode(nodes.length, parent.depth + 1, parent, member, parent.children.length);
      parent.byKey.set(member.key, child);
      parent.children.push(child);
      nodes.push(child);
    }
    child.records += 1;
    return child;
  };

  let recordCount = 0;
  const fieldValues = new Map<PivotFieldInfo, unknown>();
  for (let i = 0; i < scanned; i += 1) {
    const record = data[i];
    if (!isRecord(record)) continue;
    fieldValues.clear();
    const read = (field: PivotFieldInfo): unknown => {
      if (!fieldValues.has(field)) fieldValues.set(field, readField(field, record));
      return fieldValues.get(field);
    };
    const offset = recordCount * M;
    for (const measure of measures) values.push(measure.field ? read(measure.field) : RECORD_PRESENT);
    rowRoot.records += 1;
    colRoot.records += 1;
    accumulate(rowMargin, 0, offset);
    let node = rowRoot;
    for (const field of rowFields) {
      node = descend(node, memberOf(read(field), field), rowNodes);
      rowPaths.push(node.index);
      accumulate(rowMargin, node.index, offset);
    }
    node = colRoot;
    for (const field of columnFields) {
      node = descend(node, memberOf(read(field), field), colNodes);
      colPaths.push(node.index);
      accumulate(colMargin, node.index, offset);
    }
    recordCount += 1;
  }

  const collator = getCollator(input.locale, { numeric: true });
  const orderTree = (node: MutableNode, axisFields: readonly PivotFieldInfo[]): void => {
    if (node.children.length === 0) return;
    const field = axisFields[node.depth]!;
    node.children.sort((left, right) => compareMembers(left, right, field.order, collator));
    for (const child of node.children) orderTree(child, axisFields);
  };
  orderTree(rowRoot, rowFields);
  orderTree(colRoot, columnFields);
  if (sort) {
    const m = measures.findIndex((entry) => entry.id === sort.measure);
    const aggregation = measures[m]!.aggregation;
    const direction = sort.direction === 'asc' ? 1 : -1;
    const sortTree = (node: MutableNode): void => {
      const ranked = node.children.map((child, position) => ({
        child, position, value: rowMargin[child.index * M + m]?.result(aggregation) ?? null,
      }));
      // The blank member stays last whatever its total, as it does without a sort.
      ranked.sort((left, right) => Number(left.child.blank) - Number(right.child.blank) ||
        compareNullable(left.value, right.value, direction, input.locale) || left.position - right.position);
      node.children.splice(0, node.children.length, ...ranked.map((entry) => entry.child));
      for (const child of node.children) sortTree(child);
    };
    sortTree(rowRoot);
  }

  const memberPath = (record: object, axis: LyraPivotAxis, depth: number): string => {
    const axisFields = axis === 'row' ? rowFields : columnFields;
    const keys = axisFields.slice(0, depth).map((field) => memberOf(readField(field, record), field).key);
    return JSON.stringify(keys);
  };

  const model: ModelInternals = {
    fields, rowFields, columnFields, measures, implicitCount, sort, rowRoot, colRoot,
    recordCount, sourceCount, recordLimited: sourceCount > limit, memberPath,
    rowNodes, colNodes, rowPaths: Int32Array.from(rowPaths), colPaths: Int32Array.from(colPaths),
    values, rowMargin, colMargin,
  };
  return model;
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
  /** Value columns (groups x measures) before the cap. */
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

/** Applies collapse and the render caps, then aggregates the cells the grid shows. */
export function buildPivotGrid(source: PivotModel, collapsed: ReadonlySet<string>, caps: PivotGridCaps): PivotGrid {
  const model = source as ModelInternals;
  const { maxRows, maxColumns } = caps;
  const M = model.measures.length;
  const R = model.rowFields.length;
  const C = model.columnFields.length;

  const rows: PivotNode[] = [];
  let totalRows = 0;
  const walk = (node: MutableNode): void => {
    for (const child of node.children) {
      totalRows += 1;
      if (rows.length < maxRows) rows.push(child);
      if (child.children.length > 0 && !collapsed.has(child.key)) walk(child);
    }
  };
  walk(model.rowNodes[0]!);

  const all: PivotColumn[] = [];
  const visit = (node: MutableNode): void => {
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
  const totalValueColumns = columns.length * M;
  if (totalValueColumns > maxColumns) {
    const keep = Math.max(1, Math.floor(maxColumns / M));
    columns = [...all.slice(0, keep - 1), total];
  }

  const colCount = model.colNodes.length;
  const interior = new Map<number, Accumulator[]>();
  if (R > 0 && C > 0) {
    const rowShown = new Uint8Array(model.rowNodes.length);
    for (const row of rows) rowShown[row.index] = 1;
    const colShown = new Uint8Array(colCount);
    for (const column of columns) colShown[column.node.index] = 1;
    for (let i = 0; i < model.recordCount; i += 1) {
      for (let k = 0; k < R; k += 1) {
        const row = model.rowPaths[i * R + k]!;
        if (!rowShown[row]) continue;
        for (let j = 0; j < C; j += 1) {
          const col = model.colPaths[i * C + j]!;
          if (!colShown[col]) continue;
          const key = row * colCount + col;
          let cell = interior.get(key);
          if (!cell) interior.set(key, (cell = model.measures.map(() => new Accumulator())));
          for (let m = 0; m < M; m += 1) cell[m]!.add(model.values[i * M + m], model.measures[m]!.aggregation);
        }
      }
    }
  }

  const value = (row: PivotNode, column: PivotColumn, measure: number): number | null => {
    // Callers pass a measure position of this model.
    const aggregation = model.measures[measure]!.aggregation;
    let accumulator: Accumulator | undefined;
    if (column.node.depth === 0) accumulator = model.rowMargin[row.index * M + measure];
    else if (row.depth === 0) accumulator = model.colMargin[column.node.index * M + measure];
    else accumulator = interior.get(row.index * colCount + column.node.index)?.[measure];
    return accumulator ? accumulator.result(aggregation) : null;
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
