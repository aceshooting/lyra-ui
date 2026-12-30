import { getPlainNumberFormat } from './intl-cache.js';

/** Localization key plus normalized numeric value for a short elapsed duration. */
interface LyraDurationMessageValue {
  readonly key: 'durationMilliseconds' | 'durationSeconds';
  readonly value: number;
}

/** A finite, non-negative duration, or `null` when the source value is absent or non-finite. */
export function safeDurationMs(milliseconds: number | null | undefined): number | null {
  return milliseconds != null && Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : null;
}

/**
 * Converts milliseconds to the one shared short-duration value model. Callers retain ownership of
 * locale-aware numeric formatting and message interpolation, so this helper is side-effect-free
 * and importing one granular component never pulls another component into its graph.
 */
function durationMessageValue(milliseconds: number): LyraDurationMessageValue {
  const safeMilliseconds = Number.isFinite(milliseconds) ? Math.max(0, milliseconds) : 0;
  if (safeMilliseconds < 1000) {
    return {
      key: 'durationMilliseconds',
      value: Math.round(safeMilliseconds),
    };
  }
  return {
    key: 'durationSeconds',
    value: Math.round((safeMilliseconds / 1000) * 10) / 10,
  };
}

type LocalizeDuration = (key: string, fallback: undefined, values: { value: string }) => string;

/** {@link formatShortDuration} for many rows of one render: each number format is looked up once. */
export function shortDurationFormatter(localize: LocalizeDuration, locale: string): (milliseconds: number) => string {
  const formats: { [key in LyraDurationMessageValue['key']]?: Intl.NumberFormat } = {};
  return (milliseconds) => {
    const { key, value } = durationMessageValue(milliseconds);
    const seconds = key === 'durationSeconds';
    const format = formats[key] ??= getPlainNumberFormat(locale, { maximumFractionDigits: seconds ? 1 : 0 });
    // Literal keys: a computed one makes the generated string list of every caller take all likely names.
    return localize(seconds ? 'durationSeconds' : 'durationMilliseconds', undefined, { value: format.format(value) });
  };
}

/** The localized short duration ("850 ms" / "1.2 s"), through the caller's `localize` and locale. */
export function formatShortDuration(localize: LocalizeDuration, locale: string, milliseconds: number): string {
  return shortDurationFormatter(localize, locale)(milliseconds);
}
