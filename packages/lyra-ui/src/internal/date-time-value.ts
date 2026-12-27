import { isValidIsoDate, utcDate } from './calendar-date.js';
import { offsetReader } from './zoned-calendar-day.js';

/** Read the current localized text draft without committing a standalone date input. */
export const DATE_INPUT_DRAFT = Symbol('date-input-draft');

/** Key of the method with which a date and time field tells its clock where the steps of a day
 *  start, in milliseconds after midnight; `null` leaves the clock its own rule. */
export const SET_TIME_STEP_ORIGIN: unique symbol = Symbol('time-step-origin');

interface DateTimeValue {
  date: string;
  time: string;
  value: string;
  milliseconds: number;
}

const pattern = /^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?)(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/;
const day = 86_400_000;

/** Local dates use a timezone-free numeric axis. Without a zone, an instant carrying `Z` or an
 * explicit offset is projected to the browser's wall clock first, so it compares with local values.
 * In a zone, reject clock gaps and choose the earlier occurrence of an ambiguous wall time.
 * Explicit instant offsets retain their occurrence. */
export function readDateTime(input: string, zone: string): DateTimeValue | undefined {
  const match = pattern.exec(input);
  if (!match || !isValidIsoDate(match[1]!)) return undefined;
  const [, date, time, suffix] = match;
  const wall = Date.parse(date + 'T' + time + 'Z');
  try {
    const offsetAt = zone ? offsetReader(zone) : () => 0;
    let milliseconds = suffix ? Date.parse(input) : wall;
    if (!zone && suffix) {
      // Preserve historical sub-minute offsets and years below 100 when projecting the local clock.
      const instant = new Date(milliseconds);
      const civil = utcDate(instant.getFullYear(), instant.getMonth(), instant.getDate());
      milliseconds = civil.setUTCHours(instant.getHours(), instant.getMinutes(), instant.getSeconds(), instant.getMilliseconds());
    }
    if (zone && !suffix) {
      // Offsets on either side of the civil day include both sides of a transition, including
      // half-hour changes and skipped calendar days. Round-trip each proposed instant.
      const offsets = [offsetAt(wall - day), offsetAt(wall), offsetAt(wall + day)];
      const candidates = offsets.map(offset => wall - offset)
        .filter(candidate => candidate + offsetAt(candidate) === wall);
      if (!candidates.length) return undefined;
      milliseconds = Math.min(...candidates);
    }
    const local = new Date(milliseconds + offsetAt(milliseconds)).toISOString();
    if (local.length !== 24) return undefined;
    const utc = zone ? new Date(milliseconds).toISOString() : '';
    if (zone && utc.length !== 24) return undefined;
    const clock = local.slice(11, 23).replace(/\.000$/, '').replace(/^(\d\d:\d\d):00$/, '$1');
    return { date: local.slice(0, 10), time: clock, milliseconds,
      value: zone ? utc : local.slice(0, 11) + clock };
  } catch { return undefined; }
}
