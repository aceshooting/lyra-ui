import { isDateObject } from '../../../internal/dom-guards.js';
import { getPlainDateTimeFormat, getPlainNumberFormat } from '../../../internal/intl-cache.js';

/** One detached native input per document, so a probe never outlives (or crosses into) the realm
 *  of the document a field was adopted into. */
const nativeProbes = new WeakMap<Document, HTMLInputElement>();
/** A detached native input of `type`, owned by `doc`, for the platform's own value conversions. */
export function nativeProbe(doc: Document, type: string): HTMLInputElement {
  let probe = nativeProbes.get(doc);
  if (!probe) {
    probe = doc.createElement('input');
    nativeProbes.set(doc, probe);
  }
  if (probe.type !== type) probe.type = type;
  return probe;
}
/** A detached native input of a date/time `type` that parses and formats values; else undefined. */
function temporalProbeFor(doc: Document, type: string): HTMLInputElement | undefined {
  if (type !== 'date' && type !== 'time' && type !== 'datetime-local') return undefined;
  return nativeProbe(doc, type);
}

/** A date/time `value` at UTC fields; `null` when it is empty, malformed or of another type. */
export function readTemporalValue(doc: Document, type: string, value: string): Date | null {
  const probe = temporalProbeFor(doc, type);
  if (!probe) return null;
  probe.value = value;
  return Number.isNaN(probe.valueAsNumber) ? null : new Date(probe.valueAsNumber);
}

/** The value text of `next` at UTC fields, `''` for no valid date; `undefined` for another type. */
export function temporalValueText(doc: Document, type: string, next: Date | null): string | undefined {
  const probe = temporalProbeFor(doc, type);
  if (!probe) return undefined;
  const ms = isDateObject(next) ? next.getTime() : NaN;
  probe.value = '';
  // WebKit throws on a NaN write; a time input takes milliseconds since midnight.
  if (!Number.isNaN(ms)) probe.valueAsNumber = type === 'time' ? ((ms % 86_400_000) + 86_400_000) % 86_400_000 : ms;
  return probe.value;
}

/** A bound as the user reads it. Native date and time numbers encode wall-clock fields on the UTC timeline. */
export function formatNativeBound(doc: Document, locale: string, type: string, value: string): string {
  const probe = nativeProbe(doc, type);
  probe.value = value;
  const number = probe.valueAsNumber;
  if (!Number.isFinite(number)) return value;
  if (type === 'number') return getPlainNumberFormat(locale, { maximumSignificantDigits: 21 }).format(number);
  const options: Intl.DateTimeFormatOptions = { timeZone: 'UTC' };
  if (type !== 'time') {
    options.year = 'numeric';
    options.month = 'numeric';
    options.day = 'numeric';
  }
  if (type !== 'date') {
    options.hour = 'numeric';
    options.minute = '2-digit';
    if (number % 60_000) options.second = '2-digit';
    if (number % 1000) options.fractionalSecondDigits = 3;
  }
  return getPlainDateTimeFormat(locale, options).format(number);
}

/** Numeric bound text reads back as a number; date/time text stays a string. */
export const boundConverter = {
  fromAttribute: (value: string | null): number | string | null =>
    value == null
      ? null
      : /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?\s*$/i.test(value)
        ? Number(value)
        : value,
};
