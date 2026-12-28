import { isDateObject } from '../../../internal/dom-guards.js';
import { getPlainDateTimeFormat, getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { normalizeLengthLimit, writeNativeLimit } from '../../../internal/length-constraints.js';
import { finiteNumber } from '../../../internal/numbers.js';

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

/** The date whose local fields read like the UTC fields of `utc`; a `time` falls on today's date. */
export function localDateAtFields(utc: Date | null, type: string): Date | null {
  if (!utc) return null;
  const local = new Date();
  if (type !== 'time') local.setFullYear(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
  local.setHours(utc.getUTCHours(), utc.getUTCMinutes(), utc.getUTCSeconds(), utc.getUTCMilliseconds());
  return local;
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
function formatNativeBound(doc: Document, locale: string, type: string, value: string): string {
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
  fromAttribute: (value: string | null): number | string | undefined =>
    value == null
      ? undefined
      : /^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?\s*$/i.test(value)
        ? Number(value)
        : value,
};

/** The step of `native` as text for a message: a plain number, or a length of time with its unit. */
function formatNativeStep(doc: Document, locale: string, native: HTMLInputElement): string {
  const unit = native.type === 'date' ? 'day' : native.type === 'number' ? undefined : 'second';
  const fallback = unit === 'second' ? 60 : 1;
  const probe = nativeProbe(doc, 'number');
  probe.value = native.step;
  const increment = finiteNumber(probe.valueAsNumber, fallback);
  return getPlainNumberFormat(locale, {
    maximumSignificantDigits: 21,
    ...(unit && { style: 'unit', unit, unitDisplay: 'long' }),
  }).format(increment > 0 ? increment : fallback);
}

/** The constraints a text field hands to a native input. */
interface ConstrainedField {
  readonly ownerDocument: Document;
  readonly type: string;
  readonly min?: string | number;
  readonly max?: string | number;
  readonly step?: string | number;
  readonly pattern?: string;
  readonly title: string;
  readonly required: boolean;
  readonly value: string;
}

/** Writes the limits that `field` has right now to `native`, which no render may have done yet. An
 *  empty pattern still constrains the value, so only a missing limit removes its attribute. */
export function writeNativeLimits(native: HTMLInputElement, field: ConstrainedField, type = field.type): void {
  if (native.type !== type) native.type = type;
  for (const name of ['min', 'max', 'step', 'pattern'] as const) writeNativeLimit(native, name, field[name]);
}

/** A detached native input that holds the value of `field` under its current constraints. It is
 *  `probe` again unless the field moved to another document. */
export function constrainedProbe(field: ConstrainedField, probe?: HTMLInputElement): HTMLInputElement {
  const native = probe?.ownerDocument === field.ownerDocument ? probe : field.ownerDocument.createElement('input');
  writeNativeLimits(native, field);
  native.title = field.title;
  native.required = field.required;
  native.value = field.value;
  return native;
}

/** The control whose validity counts for `field`: `native` with the current states, or a copy when it
 *  shows text the field has not seen. That text stays, and the copy judges the value of the field. */
export function judgedControl(
  native: HTMLInputElement,
  field: { readonly effectiveDisabled: boolean; readonly readonly: boolean; readonly required: boolean; readonly value: string },
): HTMLInputElement {
  if (native.disabled !== field.effectiveDisabled) native.disabled = field.effectiveDisabled;
  if (native.readOnly !== field.readonly) native.readOnly = field.readonly;
  if (native.required !== field.required) native.required = field.required;
  if (native.value === field.value) return native;
  const copy = native.cloneNode(false) as HTMLInputElement;
  copy.value = field.value;
  return copy;
}

/** The message for the first violated constraint in `flags`, or `''` when none has its own. Bounds,
 *  step and pattern hint are read from `native`, the control that was judged. */
export function constraintMessage(
  field: { readonly ownerDocument: Document; readonly minlength?: number; readonly maxlength?: number },
  flags: ValidityStateFlags,
  native: HTMLInputElement | null,
  locale: string,
  localize: (key: string, fallback?: string, values?: Record<string, string | number>) => string,
): string {
  if (flags.valueMissing) return localize('fieldRequired');
  if (flags.typeMismatch && native) {
    if (native.type === 'email') return localize('inputEmailMismatch');
    if (native.type === 'url') return localize('inputUrlMismatch');
  }
  const count = (limit: number): string => getPlainNumberFormat(locale).format(limit);
  const min = flags.tooShort ? normalizeLengthLimit(field.minlength) : undefined;
  if (min !== undefined) return localize('inputTooShort', undefined, { min: count(min), pluralCount: min });
  const max = flags.tooLong ? normalizeLengthLimit(field.maxlength) : undefined;
  if (max !== undefined) return localize('inputTooLong', undefined, { max: count(max), pluralCount: max });
  if (!native) return '';
  const bound = (text: string): string => formatNativeBound(field.ownerDocument, locale, native.type, text);
  if (native.type === 'time' && flags.rangeUnderflow && flags.rangeOverflow) {
    return localize('timeInputRangeMessage', undefined, { min: bound(native.min), max: bound(native.max) });
  }
  if (flags.rangeUnderflow) return localize('inputMinimum', undefined, { min: bound(native.min) });
  if (flags.rangeOverflow) return localize('inputMaximum', undefined, { max: bound(native.max) });
  if (flags.stepMismatch) {
    return localize('inputStepMismatch', undefined, { step: formatNativeStep(field.ownerDocument, locale, native) });
  }
  if (flags.patternMismatch) {
    const title = native.title.trim();
    return title ? localize('inputPatternHint', undefined, { title }) : localize('inputPatternMismatch');
  }
  return '';
}
