import { finiteNumber } from '../../../internal/numbers.js';
import {
  dayPeriodLabels,
  hasTimeStepMismatch,
  isTimeInRange,
  localeTimePattern,
  parseTimeValue,
  timeStepBaseMilliseconds,
  to24Hour,
  type TimeHourFormat,
  type TimePatternPart,
} from './time-input-shared.js';

export type TimeSegmentName = 'hour' | 'minute' | 'second' | 'dayPeriod';
export type TimeDayPeriod = 'am' | 'pm';

export interface TimeSegmentModel {
  key: string;
  pattern: TimePatternPart[];
  order: TimeSegmentName[];
  twelveHour: boolean;
  labels?: Record<TimeDayPeriod, string>;
}

/** Pure per locale | hour format | seconds, so every instance shares one model (bounded). */
const SEGMENT_MODELS = /* @__PURE__ */ new Map<string, TimeSegmentModel>();
const SEGMENT_MODEL_LIMIT = 256;

export function getTimeSegmentModel(
  locale: string,
  hourFormat: TimeHourFormat,
  includeSeconds: boolean,
): TimeSegmentModel {
  const key = `${locale}|${hourFormat}|${includeSeconds}`;
  let model = SEGMENT_MODELS.get(key);
  if (model) {
    if (SEGMENT_MODELS.size >= SEGMENT_MODEL_LIMIT) {
      SEGMENT_MODELS.delete(key);
      SEGMENT_MODELS.set(key, model);
    }
    return model;
  }
  const pattern = localeTimePattern(locale, hourFormat, includeSeconds);
  const order = pattern
    .filter((part): part is TimePatternPart & { type: TimeSegmentName } => part.type !== 'literal')
    .map((part) => part.type);
  model = { key, pattern, order, twelveHour: order.includes('dayPeriod') };
  if (SEGMENT_MODELS.size >= SEGMENT_MODEL_LIMIT) {
    const oldest = SEGMENT_MODELS.keys().next().value;
    if (oldest !== undefined) SEGMENT_MODELS.delete(oldest);
  }
  SEGMENT_MODELS.set(key, model);
  return model;
}

export function getTimePeriodLabels(model: TimeSegmentModel, locale: string): Record<TimeDayPeriod, string> {
  return (model.labels ??= dayPeriodLabels(locale));
}

/**
 * Compact 11.5 KiB bitmask index of every valid whole-second point on a `(step, min, max, defaultValue)`
 * time grid. Each `(hour24, minute)` slot holds two 30-bit masks covering seconds `0..29` and `30..59`.
 */
export interface TimePickerGridIndex {
  readonly key: string;
  readonly masks: Uint32Array;
  readonly allHours24: readonly number[];
  readonly allHours12: readonly number[];
  readonly allMinutes: readonly number[];
  readonly allSeconds: readonly number[];
  readonly allPeriods: readonly TimeDayPeriod[];
}

const ALL_30_BITS = 0x3fffffff;

function markGridSecond(
  masks: Uint32Array,
  secondOfDay: number,
  hour24Mask: { value: number },
  minuteMask: Uint8Array,
  secondLo: { value: number },
  secondHi: { value: number },
): void {
  const hour24 = Math.floor(secondOfDay / 3600);
  const minute = Math.floor(secondOfDay / 60) % 60;
  const second = secondOfDay % 60;
  const slot = (hour24 * 60 + minute) * 2;
  if (second < 30) {
    const bit = 1 << second;
    masks[slot] = masks[slot]! | bit;
    secondLo.value |= bit;
  } else {
    const bit = 1 << (second - 30);
    masks[slot + 1] = masks[slot + 1]! | bit;
    secondHi.value |= bit;
  }
  hour24Mask.value |= 1 << hour24;
  minuteMask[minute] = 1;
}

/** Builds a compact bitmask index for every valid whole-second point on the effective step grid. */
export function buildTimePickerGridIndex(
  step: number | 'any',
  min: string,
  max: string,
  defaultValue: string | number,
): TimePickerGridIndex {
  const key = `${step}|${min}|${max}|${defaultValue}`;
  const masks = new Uint32Array(1440 * 2);
  const hour24Mask = { value: 0 };
  const minuteMask = new Uint8Array(60);
  const secondLo = { value: 0 };
  const secondHi = { value: 0 };

  // `any` offers every whole second, whatever fraction `min` starts at.
  const stepMilliseconds = step === 'any' ? 1000 : finiteNumber(Number(step), 60) * 1000;
  const base = step === 'any' ? 0 : timeStepBaseMilliseconds(min, defaultValue);
  const parsedMin = parseTimeValue(min);
  const parsedMax = parseTimeValue(max);
  const inRange = (milliseconds: number): boolean => {
    if (parsedMin && parsedMax && parsedMin.milliseconds > parsedMax.milliseconds) {
      return milliseconds >= parsedMin.milliseconds || milliseconds <= parsedMax.milliseconds;
    }
    return (!parsedMin || milliseconds >= parsedMin.milliseconds) &&
      (!parsedMax || milliseconds <= parsedMax.milliseconds);
  };

  // A step past `Number.MAX_VALUE / 1000` overflows to Infinity, where the modulo is NaN; the
  // only grid point within the day is then the base itself, as for any step of a day or more.
  const normalizedBase = Number.isFinite(stepMilliseconds)
    ? ((base % stepMilliseconds) + stepMilliseconds) % stepMilliseconds
    : base;

  if (stepMilliseconds >= 1000) {
    for (let milliseconds = normalizedBase; milliseconds < 86_400_000; milliseconds += stepMilliseconds) {
      const wholeSecond = Math.abs(milliseconds % 1000) <= 0.000_001 ||
        Math.abs(1000 - milliseconds % 1000) <= 0.000_001;
      if (wholeSecond && inRange(milliseconds)) {
        const secondOfDay = Math.round(milliseconds / 1000);
        if (secondOfDay >= 0 && secondOfDay < 86_400) {
          markGridSecond(masks, secondOfDay, hour24Mask, minuteMask, secondLo, secondHi);
        }
      }
    }
  } else {
    for (let second = 0; second < 86_400; second += 1) {
      const milliseconds = second * 1000;
      const remainder = ((milliseconds - base) % stepMilliseconds + stepMilliseconds) % stepMilliseconds;
      const onGrid = remainder <= 0.000_001 || stepMilliseconds - remainder <= 0.000_001;
      if (onGrid && inRange(milliseconds)) {
        markGridSecond(masks, second, hour24Mask, minuteMask, secondLo, secondHi);
      }
    }
  }

  const allHours24: number[] = [];
  const hours12Set = new Set<number>();
  let hasAm = false;
  let hasPm = false;
  for (let h = 0; h < 24; h += 1) {
    if ((hour24Mask.value & (1 << h)) === 0) continue;
    allHours24.push(h);
    hours12Set.add(h % 12 || 12);
    if (h < 12) hasAm = true;
    else hasPm = true;
  }
  const allHours12 = [...hours12Set].sort((a, b) => a - b);
  const allMinutes: number[] = [];
  for (let m = 0; m < 60; m += 1) {
    if (minuteMask[m]) allMinutes.push(m);
  }
  const allSeconds: number[] = [];
  for (let s = 0; s < 30; s += 1) {
    if ((secondLo.value & (1 << s)) !== 0) allSeconds.push(s);
  }
  for (let s = 30; s < 60; s += 1) {
    if ((secondHi.value & (1 << (s - 30))) !== 0) allSeconds.push(s);
  }
  const allPeriods: TimeDayPeriod[] = [];
  if (hasAm) allPeriods.push('am');
  if (hasPm) allPeriods.push('pm');

  return { key, masks, allHours24, allHours12, allMinutes, allSeconds, allPeriods };
}

function slotHasSecond(masks: Uint32Array, hm: number, second: number | null): boolean {
  const slot = hm * 2;
  if (second === null) return (masks[slot]! | masks[slot + 1]!) !== 0;
  if (second < 30) return (masks[slot]! & (1 << second)) !== 0;
  return (masks[slot + 1]! & (1 << (second - 30))) !== 0;
}

function allowedHours24(
  twelveHour: boolean,
  hourConstraint: number | null,
  periodConstraint: TimeDayPeriod | null,
): number[] {
  if (!twelveHour) {
    if (hourConstraint !== null) return [hourConstraint];
    return Array.from({ length: 24 }, (_, index) => index);
  }
  const periods: readonly TimeDayPeriod[] = periodConstraint !== null ? [periodConstraint] : ['am', 'pm'];
  const hours: number[] = [];
  if (hourConstraint !== null) {
    for (const period of periods) hours.push(to24Hour(hourConstraint, period));
    return hours;
  }
  for (const period of periods) {
    for (let h12 = 1; h12 <= 12; h12 += 1) hours.push(to24Hour(h12, period));
  }
  return hours;
}

function hourHasValidPoint(
  masks: Uint32Array,
  h24: number,
  minuteConstraint: number | null,
  secondConstraint: number | null,
): boolean {
  const baseHm = h24 * 60;
  if (minuteConstraint !== null) return slotHasSecond(masks, baseHm + minuteConstraint, secondConstraint);
  for (let m = 0; m < 60; m += 1) {
    if (slotHasSecond(masks, baseHm + m, secondConstraint)) return true;
  }
  return false;
}

export interface ProjectTimeColumnsParams {
  readonly order: readonly TimeSegmentName[];
  readonly selection: readonly (number | TimeDayPeriod | null)[];
  readonly twelveHour: boolean;
  readonly step: number | 'any';
  readonly min: string;
  readonly max: string;
  readonly defaultValue: string | number;
  readonly value: string;
  readonly getGridIndex: () => TimePickerGridIndex;
}

/** Projects selectable column options from the pre-indexed grid using O(1) bitmask queries. */
export function projectTimePickerColumns(
  params: ProjectTimeColumnsParams,
): ReadonlyMap<TimeSegmentName, (number | TimeDayPeriod)[]> {
  const { order, selection, twelveHour, step, min, max, defaultValue, value, getGridIndex } = params;
  const stepMilliseconds = finiteNumber(Number(step), 60) * 1000;
  const stepBase = timeStepBaseMilliseconds(min, defaultValue);
  const baseRemainder = ((stepBase % stepMilliseconds) + stepMilliseconds) % stepMilliseconds;
  const wholeSecondRemainder = 1000 % stepMilliseconds;
  const everyWholeSecondIsOnGrid = stepMilliseconds <= 1000 &&
    (wholeSecondRemainder <= 0.000_001 || stepMilliseconds - wholeSecondRemainder <= 0.000_001) &&
    (baseRemainder <= 0.000_001 || stepMilliseconds - baseRemainder <= 0.000_001);

  const columns = new Map<TimeSegmentName, (number | TimeDayPeriod)[]>();
  if (!parseTimeValue(min) && !parseTimeValue(max) && (step === 'any' || everyWholeSecondIsOnGrid)) {
    for (const name of order) {
      columns.set(name, name === 'dayPeriod'
        ? ['am', 'pm']
        : name === 'hour'
          ? Array.from({ length: twelveHour ? 12 : 24 }, (_, index) => (twelveHour ? index + 1 : index))
          : Array.from({ length: 60 }, (_, item) => item));
    }
    return columns;
  }

  const index = getGridIndex();
  const { masks } = index;
  const selHourIdx = order.indexOf('hour');
  const selMinIdx = order.indexOf('minute');
  const selSecIdx = order.indexOf('second');
  const selPerIdx = order.indexOf('dayPeriod');

  const selHour = selHourIdx >= 0 && typeof selection[selHourIdx] === 'number' ? selection[selHourIdx] : null;
  const selMin = selMinIdx >= 0 && typeof selection[selMinIdx] === 'number' ? selection[selMinIdx] : null;
  const selSec = selSecIdx >= 0 && typeof selection[selSecIdx] === 'number' ? selection[selSecIdx] : null;
  const selPer = selPerIdx >= 0 && (selection[selPerIdx] === 'am' || selection[selPerIdx] === 'pm')
    ? selection[selPerIdx]
    : null;

  const validSelection = Boolean(parseTimeValue(value)) &&
    isTimeInRange(value, min, max) &&
    !hasTimeStepMismatch(value, step, min, defaultValue);

  for (const [colIdx, name] of order.entries()) {
    const selected = selection[colIdx];
    if (name === 'hour') {
      const matched = new Set<number>();
      for (const h24 of allowedHours24(twelveHour, null, selPer)) {
        if (hourHasValidPoint(masks, h24, selMin, selSec)) {
          matched.add(twelveHour ? (h24 % 12 || 12) : h24);
        }
      }
      const projected = matched.size > 0
        ? matched
        : new Set<number>(twelveHour ? index.allHours12 : index.allHours24);
      if (typeof selected === 'number' && validSelection) projected.add(selected);
      columns.set(name, [...projected].sort((left, right) => left - right));
    } else if (name === 'minute') {
      const matched = new Set<number>();
      const hours = allowedHours24(twelveHour, selHour, selPer);
      for (let m = 0; m < 60; m += 1) {
        for (const h24 of hours) {
          if (slotHasSecond(masks, h24 * 60 + m, selSec)) {
            matched.add(m);
            break;
          }
        }
      }
      const projected = matched.size > 0 ? matched : new Set<number>(index.allMinutes);
      if (typeof selected === 'number' && validSelection) projected.add(selected);
      columns.set(name, [...projected].sort((left, right) => left - right));
    } else if (name === 'second') {
      let lo = 0;
      let hi = 0;
      const hours = allowedHours24(twelveHour, selHour, selPer);
      outer: for (const h24 of hours) {
        if (selMin !== null) {
          const slot = (h24 * 60 + selMin) * 2;
          lo |= masks[slot]!;
          hi |= masks[slot + 1]!;
          if (lo === ALL_30_BITS && hi === ALL_30_BITS) break outer;
        } else {
          const baseSlot = h24 * 60 * 2;
          for (let m = 0; m < 60; m += 1) {
            const slot = baseSlot + m * 2;
            lo |= masks[slot]!;
            hi |= masks[slot + 1]!;
            if (lo === ALL_30_BITS && hi === ALL_30_BITS) break outer;
          }
        }
      }
      const matched = new Set<number>();
      if (lo !== 0 || hi !== 0) {
        for (let s = 0; s < 30; s += 1) {
          if ((lo & (1 << s)) !== 0) matched.add(s);
        }
        for (let s = 30; s < 60; s += 1) {
          if ((hi & (1 << (s - 30))) !== 0) matched.add(s);
        }
      }
      const projected = matched.size > 0 ? matched : new Set<number>(index.allSeconds);
      if (typeof selected === 'number' && validSelection) projected.add(selected);
      columns.set(name, [...projected].sort((left, right) => left - right));
    } else {
      const matched = new Set<TimeDayPeriod>();
      for (const period of ['am', 'pm'] as const) {
        for (const h24 of allowedHours24(true, selHour, period)) {
          if (hourHasValidPoint(masks, h24, selMin, selSec)) {
            matched.add(period);
            break;
          }
        }
      }
      const projected = matched.size > 0 ? matched : new Set<TimeDayPeriod>(index.allPeriods);
      if ((selected === 'am' || selected === 'pm') && validSelection) projected.add(selected);
      columns.set(name, (['am', 'pm'] as const).filter((period) => projected.has(period)));
    }
  }
  return columns;
}

/** One picker's columns: the grid index is rebuilt only for another grid, the columns also for
 *  another value or selection. */
export class TimePickerColumnCache {
  private index?: TimePickerGridIndex;
  private last?: { key: string; columns: ReadonlyMap<TimeSegmentName, (number | TimeDayPeriod)[]> };

  columns(params: Omit<ProjectTimeColumnsParams, 'getGridIndex'>): ReadonlyMap<TimeSegmentName, (number | TimeDayPeriod)[]> {
    const { order, selection, step, min, max, defaultValue, value } = params;
    const key = JSON.stringify([step, min, max, defaultValue, value, order, selection]);
    if (this.last?.key !== key) {
      const columns = projectTimePickerColumns({ ...params, getGridIndex: () => this.gridIndex(step, min, max, defaultValue) });
      this.last = { key, columns };
    }
    return this.last!.columns;
  }

  private gridIndex(step: number | 'any', min: string, max: string, defaultValue: string | number): TimePickerGridIndex {
    if (this.index?.key !== `${step}|${min}|${max}|${defaultValue}`) {
      this.index = buildTimePickerGridIndex(step, min, max, defaultValue);
    }
    return this.index!;
  }
}
