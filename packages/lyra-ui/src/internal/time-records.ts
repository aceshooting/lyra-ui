import { DAY_MS, parseEventTime, wallDay, wallOf, wallToInstant, type ZoneOffset } from './calendar-event-time.js';
import { MISSING_OWN_DATA_DESCRIPTOR, UNSAFE_OWN_DATA_DESCRIPTOR, getOwnDataDescriptor } from './data-descriptors.js';

/** A caller record's own string data property; getters, inherited and non-string values are ignored. */
export function readOwnString(record: object, key: string): string | undefined {
  const value = readOwnValue(record, key);
  return typeof value === 'string' ? value : undefined;
}

/** A caller record's own data property value; getters and inherited keys read as undefined. */
export function readOwnValue(record: object, key: string): unknown {
  const descriptor = getOwnDataDescriptor(record, key);
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
}

/**
 * A normalized record span. Day spans hold civil-day numbers (`end` exclusive, at least one day);
 * timed spans hold instants and may be zero-length (`end === start`).
 */
export interface TimeSpan {
  readonly allDay: boolean;
  readonly start: number;
  readonly end: number;
}

/**
 * Normalizes a caller start/end pair. An ISO-day start (or `allDay`) makes a day span whose end
 * rounds up to the next civil day; a timed span's ISO-day end means that day's local midnight.
 * An absent, unparseable or non-positive end leaves a timed span zero-length and a day span one
 * day long. An unparseable start is undefined.
 */
export function normalizeTimeSpan(startValue: unknown, endValue: unknown, offset: ZoneOffset, allDay = false): TimeSpan | undefined {
  const start = parseEventTime(startValue, offset);
  if (!start) return undefined;
  const end = endValue === undefined || endValue === null ? undefined : parseEventTime(endValue, offset);
  if (allDay || start.kind === 'day') {
    const from = start.kind === 'day' ? start.day : wallDay(wallOf(start.instant, offset));
    if (!Number.isFinite(from)) return undefined;
    let to: number;
    if (!end) to = from + 1;
    else if (end.kind === 'day') to = end.day;
    else {
      const wall = wallOf(end.instant, offset);
      to = wallDay(wall) + (wall % DAY_MS === 0 ? 0 : 1);
    }
    return { allDay: true, start: from, end: !Number.isFinite(to) || to <= from ? from + 1 : to };
  }
  const from = start.instant;
  if (!Number.isFinite(from)) return undefined;
  const to = !end ? from : end.kind === 'instant' ? end.instant : wallToInstant(end.day * DAY_MS, offset);
  return { allDay: false, start: from, end: !Number.isFinite(to) || to <= from ? from : to };
}

/** The identity base of a record: `id:<id>` for a non-empty string or finite number id, else `#<order>`. */
export function recordKeyBase(id: unknown, order: number): string {
  return (typeof id === 'string' && id) || (typeof id === 'number' && Number.isFinite(id)) ? `id:${id}` : `#${order}`;
}
