/**
 * Shared `minlength`/`maxlength` evaluation for the text controls that wrap a native
 * `<input>`/`<textarea>` (`<lr-input>`, `<lr-textarea>`).
 *
 * Both of those elements forward the two limits to their internal native control, which is what
 * enforces them while a user types. But the native `tooShort`/`tooLong` flags are raised *only*
 * for a value the user edited — a value that arrived from script (`el.value = …`, a form-state
 * restore, a `setRangeText()` splice) leaves both flags `false` however far out of range it is,
 * so an over-length value would submit as valid. These helpers recompute the same two conditions
 * from the component's own `value`, to be OR-ed into the native flags.
 *
 * They deliberately reproduce the platform's own rules rather than a simpler approximation:
 * an absent or unparseable limit constrains nothing (a fraction truncates), an empty value is never too short, and
 * lengths are counted in **UTF-16 code units** — the "code-unit length" the HTML spec measures
 * `minlength`/`maxlength` in, i.e. plain `String.prototype.length`. A single astral character such
 * as an emoji therefore counts as *two*, exactly as the native control counts it: a `<input
 * maxlength="3">` refuses the second half of a second emoji, and `minlength="2"` is already
 * satisfied by one emoji alone. Counting code points instead would make these helpers disagree
 * with the very control they supplement, in both directions — and the OR-with-native bridge in
 * `input.class.ts`/`textarea.class.ts` depends on the two agreeing.
 */

import { formatLocaleNumber } from './locale-number.js';
import { finiteCount } from './numbers.js';

/** `limit` as a usable non-negative integer, or `undefined` when it is not a finite non-negative
 *  number; a fractional limit truncates, as the platform's integer parser does. */
export function normalizeLengthLimit(limit: unknown): number | undefined {
  return typeof limit === 'number' && Number.isFinite(limit) && limit >= 0 ? finiteCount(limit) : undefined;
}

/** Mirrors a template binding that omits an absent limit. Hydration keeps the server's attributes,
 *  so the first update after it writes the limits that changed since. */
export function writeNativeLimit(native: Element, name: string, limit: string | number | undefined): void {
  if (limit == null) native.removeAttribute(name);
  else native.setAttribute(name, String(limit));
}

/** Attribute converter for `minlength`/`maxlength`: a blank attribute means no limit, as natively. */
export const lengthLimitConverter = {
  fromAttribute: (value: string | null): number | undefined => (value?.trim() ? Number(value) : undefined),
};

/**
 * The anchored-validity flags for a text value's length, or `null` when it is in range: the
 * recomputed conditions OR-ed with a native control's own flags, which a caller passes only while
 * that control holds the same text.
 */
export function lengthValidityFlags(
  value: string,
  minlength: number | undefined,
  maxlength: number | undefined,
  native?: { readonly validity: Pick<ValidityState, 'tooShort' | 'tooLong'> },
): { tooShort: boolean; tooLong: boolean } | null {
  const own = lengthViolations(value, minlength, maxlength);
  const tooShort = Boolean(native?.validity.tooShort) || own.tooShort;
  const tooLong = Boolean(native?.validity.tooLong) || own.tooLong;
  return tooShort || tooLong ? { tooShort, tooLong } : null;
}

/**
 * Resolves the constraint-specific localized validation message for `tooShort`/`tooLong`
 * flags using normalized `minlength`/`maxlength` limits, falling back to `valueInvalid`
 * when no matching normalized limit is present.
 */
export function lengthValidityMessage(
  flags: Pick<ValidityStateFlags, 'tooShort' | 'tooLong'>,
  minlength: number | undefined,
  maxlength: number | undefined,
  localize: (
    key: 'inputTooShort' | 'inputTooLong' | 'valueInvalid',
    fallback?: string,
    values?: Record<string, string | number>,
  ) => string,
  locale?: string,
): string {
  if (flags.tooShort) {
    const min = normalizeLengthLimit(minlength);
    if (min !== undefined) {
      return localize('inputTooShort', undefined, {
        min: locale !== undefined ? formatLocaleNumber(locale, min) : min,
        pluralCount: min,
      });
    }
  }
  if (flags.tooLong) {
    const max = normalizeLengthLimit(maxlength);
    if (max !== undefined) {
      return localize('inputTooLong', undefined, {
        max: locale !== undefined ? formatLocaleNumber(locale, max) : max,
        pluralCount: max,
      });
    }
  }
  return localize('valueInvalid');
}

/** The `tooShort`/`tooLong` conditions `value` violates under the supplied limits. */
export function lengthViolations(
  value: string,
  minlength: number | undefined,
  maxlength: number | undefined,
): { tooShort: boolean; tooLong: boolean } {
  const min = normalizeLengthLimit(minlength);
  const max = normalizeLengthLimit(maxlength);
  // UTF-16 code units — the platform's "code-unit length". See the module comment.
  const length = value.length;
  return {
    // Native `minlength` never fires on an empty value — an optional field left blank stays
    // valid, and `required` is what rejects empty.
    tooShort: min !== undefined && length > 0 && length < min,
    tooLong: max !== undefined && length > max,
  };
}
