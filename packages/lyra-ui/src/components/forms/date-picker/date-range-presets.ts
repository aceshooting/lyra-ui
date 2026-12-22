import { literalSetConverter } from '../../../internal/converters.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
} from '../../../internal/data-descriptors.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';

/** Whether clicking a quick-range preset commits immediately or stages a draft edit. */
export type LyraDatePickerPresetCommit = 'immediate' | 'staged';

export const presetCommitConverter = literalSetConverter<LyraDatePickerPresetCommit>(
  ['immediate', 'staged'],
  'immediate',
);

// Quick-range preset projection shared by <lr-date-picker> and the <lr-date-input> that hosts it,
// so the wrapper's layout and the picker's rendered row agree on which presets exist.

/**
 * One quick-range option for `presets`.
 *
 * The same shape as `<lr-time-range>`'s `TimeRangePreset`, with ISO `YYYY-MM-DD` dates instead of
 * numbers; unlike it, a bound may be left open (it resolves to `min`/`max`).
 */
export interface LyraDateRangePreset extends LyraDateRangePresetBounds {
  readonly label: string;
  /** Resolves fresh local dates and optional times on every activation. Returning null cancels the pick. */
  readonly resolve?: (now: Date) => LyraDateRangePresetBounds | null;
  /**
   * Caller-owned stable identity, echoed verbatim on `appliedPreset`. Optional: an untagged preset
   * still round-trips by object identity alone.
   */
  readonly id?: string;
  /**
   * Permits omitted `start` and/or `end` bounds to stay open even when `min`/`max` are unset.
   * Both bounds open clears the range (`''`); a single open bound serializes as `YYYY-MM-DD/` or
   * `/YYYY-MM-DD`.
   */
  readonly openBounds?: boolean;
}

/** Inclusive local dates and optional wall-clock times returned by a quick-range preset. */
export interface LyraDateRangePresetBounds {
  /**
   * Inclusive range start, ISO `YYYY-MM-DD`. Omit (or leave empty) for an OPEN start, which
   * resolves to the picker's `min`. An open bound with no corresponding `min`/`max` cannot be
   * resolved, so its button renders disabled rather than doing nothing when pressed.
   */
  readonly start?: string;
  /** Inclusive range end, ISO `YYYY-MM-DD`. Omit for an OPEN end, resolving to `max`. */
  readonly end?: string;
  /** Local start time (`HH:mm`) in day-range mode with `withTime`. */
  readonly startTime?: string;
  /** Local end time (`HH:mm`) in day-range mode with `withTime`. */
  readonly endTime?: string;
}

export interface CanonicalDateRangePreset extends LyraDateRangePresetBounds {
  readonly label: string;
  readonly resolve?: NonNullable<LyraDateRangePreset['resolve']> | undefined;
  readonly openBounds: boolean;
  readonly source: LyraDateRangePreset;
}

export function normalizeRangeTime(value: unknown): string {
  return typeof value === 'string' && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/u.test(value) ? value : '';
}

export function projectPresetBounds(value: object): LyraDateRangePresetBounds | undefined {
  const bounds: { -readonly [K in keyof LyraDateRangePresetBounds]: string } = {};
  for (const key of ['start', 'end', 'startTime', 'endTime'] as const) {
    const field = getOwnDataDescriptor(value, key);
    if (field === MISSING_OWN_DATA_DESCRIPTOR) continue;
    if (field === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
    if (field.value === undefined) continue;
    if (typeof field.value !== 'string') return undefined;
    if ((key === 'startTime' || key === 'endTime') && field.value && !normalizeRangeTime(field.value)) return undefined;
    bounds[key] = field.value;
  }
  return bounds;
}

const canonicalPresetSnapshots = new WeakMap<
  readonly unknown[],
  readonly CanonicalDateRangePreset[]
>();

/**
 * Reads the fields this component renders exactly once from own data descriptors. The original
 * preset remains opaque after this boundary because `appliedPreset` is intentionally the caller's
 * identity, not a structural clone.
 */
function projectDateRangePreset(value: unknown): CanonicalDateRangePreset | undefined {
  if (!isSafeNonArrayObject(value)) return undefined;
  const label = getOwnDataDescriptor(value, 'label');
  const resolve = getOwnDataDescriptor(value, 'resolve');
  const openBounds = getOwnDataDescriptor(value, 'openBounds');
  if (typeof label !== 'object' || typeof label.value !== 'string' || !label.value.trim() ||
    resolve === UNSAFE_OWN_DATA_DESCRIPTOR || openBounds === UNSAFE_OWN_DATA_DESCRIPTOR) return undefined;
  const callback = resolve === MISSING_OWN_DATA_DESCRIPTOR ? undefined : resolve.value as unknown;
  if (callback !== undefined && typeof callback !== 'function') return undefined;
  const allowsOpen = openBounds === MISSING_OWN_DATA_DESCRIPTOR ? false : openBounds.value === true;
  const bounds = projectPresetBounds(value);
  if (!bounds) return undefined;
  return Object.freeze({
    ...bounds,
    label: label.value,
    resolve: callback as CanonicalDateRangePreset['resolve'],
    openBounds: allowsOpen,
    source: value as unknown as LyraDateRangePreset,
  });
}

export function canonicalDateRangePresets(
  values: readonly unknown[]
): readonly CanonicalDateRangePreset[] {
  const cached = canonicalPresetSnapshots.get(values);
  if (cached) return cached;
  const projected: CanonicalDateRangePreset[] = [];
  for (const value of values) {
    const preset = projectDateRangePreset(value);
    if (preset) projected.push(preset);
  }
  const snapshot = Object.freeze(projected);
  canonicalPresetSnapshots.set(values, snapshot);
  return snapshot;
}
