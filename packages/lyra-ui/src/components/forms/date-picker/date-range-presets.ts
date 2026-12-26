import { literalSetConverter } from '../../../internal/converters.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
} from '../../../internal/data-descriptors.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { calendarAnchor } from '../../../internal/zoned-calendar-day.js';
import { clampDate, isSameDay, parseISO, type CalendarMode } from './calendar-core.js';
import type { LyraDatePickerGranularity } from './date-selection-period.js';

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

export interface ResolvedDateRangePreset {
  readonly from: Date | null;
  readonly to: Date | null;
  readonly startTime: string;
  readonly endTime: string;
  readonly openBounds: boolean;
}

export interface DateRangePresetResolutionHost {
  readonly min: string;
  readonly max: string;
  readonly allowOpenBounds: boolean;
  readonly resolvedToday: () => Date;
  readonly isDisabled: (
    d: Date,
    min: Date | null,
    max: Date | null,
    today: Date,
    pendingRange?: boolean,
  ) => boolean;
  readonly admitsRange: (
    from: Date,
    to: Date,
    min: Date | null,
    max: Date | null,
    today: Date,
  ) => boolean;
  readonly admitsTimes: (
    from: Date | null,
    to: Date | null,
    times: { startTime: string; endTime: string },
  ) => boolean;
}

export interface DateRangePresetApplyHost extends DateRangePresetResolutionHost {
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly effectiveMode: CalendarMode;
  readonly effectiveGranularity: LyraDatePickerGranularity;
  readonly timeZone: string;
  readonly today: string;
  readonly presetCommit: LyraDatePickerPresetCommit;
  readonly setFocusedDate: (date: Date | null) => void;
  readonly setAppliedPreset: (preset: LyraDateRangePreset | undefined) => void;
  readonly requestCommit: (
    from: Date | null,
    to: Date | null,
    fire: boolean,
    before: () => void,
    pickedDay: Date | null,
    times: { startTime: string; endTime: string },
    openBounds: boolean,
  ) => void;
}

/**
 * Resolves a preset's bounds, treating an omitted/empty `start` or `end` as open and falling back
 * to `min`/`max`. When `allowOpen` is false, an open bound without a corresponding `min`/`max`
 * returns null so its button renders disabled; when `allowOpen` is true, omitted bounds stay open.
 */
export function resolveDateRangePreset(
  host: DateRangePresetResolutionHost,
  preset: LyraDateRangePresetBounds,
  allowOpen = host.allowOpenBounds,
): ResolvedDateRangePreset | null {
  const bound = (own: string | undefined, fallback: string): Date | null | 'invalid' => {
    const trimmed = typeof own === 'string' ? own.trim() : '';
    if (trimmed) return parseISO(trimmed) ?? 'invalid';
    return fallback ? (parseISO(fallback) ?? null) : null;
  };
  const min = parseISO(host.min);
  const max = parseISO(host.max);
  if (min && max && min > max) return null;
  const start = bound(preset.start, host.min);
  const end = bound(preset.end, host.max);
  if (start === 'invalid' || end === 'invalid') return null;
  if (!start || !end) {
    if (!allowOpen) return null;
    const today = host.resolvedToday();
    if (!start && !end) {
      return { from: null, to: null, startTime: '', endTime: '', openBounds: true };
    }
    if (start) {
      const from = clampDate(start, min, max);
      if (host.isDisabled(from, min, max, today, false)) return null;
      const startTime = isSameDay(from, start) ? normalizeRangeTime(preset.startTime) : '';
      return { from, to: null, startTime, endTime: '', openBounds: true };
    }
    const to = clampDate(end!, min, max);
    if (host.isDisabled(to, min, max, today, false)) return null;
    const endTime = isSameDay(to, end!) ? normalizeRangeTime(preset.endTime) : '';
    return { from: null, to, startTime: '', endTime, openBounds: true };
  }
  let from = clampDate(start, min, max);
  let to = clampDate(end, min, max);
  let startTime = isSameDay(from, start) ? normalizeRangeTime(preset.startTime) : '';
  let endTime = isSameDay(to, end) ? normalizeRangeTime(preset.endTime) : '';
  if (to < from) {
    [from, to] = [to, from];
    [startTime, endTime] = [endTime, startTime];
  }
  const times = { startTime, endTime };
  return host.admitsRange(from, to, min, max, host.resolvedToday()) &&
    host.admitsTimes(from, to, times)
    ? { from, to, ...times, openBounds: false }
    : null;
}

/**
 * Commits a preset through the same `requestCommit()` path a two-click range selection uses, so
 * the event pair, ISO serialization and min/max clamping match manual selection identically.
 */
export function applyDateRangePreset(
  host: DateRangePresetApplyHost,
  preset: CanonicalDateRangePreset,
): void {
  if (
    host.disabled ||
    host.readonly ||
    host.effectiveMode !== 'range' ||
    host.effectiveGranularity !== 'day'
  ) {
    return;
  }
  // Ignore malformed presets to preserve the current selection.
  let bounds: LyraDateRangePresetBounds | undefined = preset;
  if (preset.resolve) {
    try {
      const anchor = calendarAnchor(new Date(), host.timeZone);
      const override = parseISO(host.today);
      if (override) anchor.setFullYear(override.getFullYear(), override.getMonth(), override.getDate());
      const resolved = preset.resolve(anchor);
      bounds = isSafeNonArrayObject(resolved) ? projectPresetBounds(resolved) : undefined;
    } catch {
      return;
    }
  }
  if (!bounds || host.effectiveMode !== 'range' || host.effectiveGranularity !== 'day') return;
  const resolved = resolveDateRangePreset(host, bounds, host.allowOpenBounds || preset.openBounds);
  if (!resolved) return;
  const focusAnchor = resolved.from ?? resolved.to;
  if (focusAnchor) host.setFocusedDate(focusAnchor);
  // Set appliedPreset before commit dispatches the change so
  // listeners see the new preset. A veto retains the previous one.
  const { from, to, startTime, endTime, openBounds } = resolved;
  const fire = host.presetCommit !== 'staged';
  host.requestCommit(
    from,
    to,
    fire,
    () => { host.setAppliedPreset(preset.source); },
    focusAnchor,
    { startTime, endTime },
    openBounds,
  );
}
