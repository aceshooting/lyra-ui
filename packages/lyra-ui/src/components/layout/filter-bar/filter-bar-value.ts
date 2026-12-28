import type { LyraDateRangePreset } from '../../forms/date-picker/date-picker.class.js';
import { getDateTimeFormat, getListFormat } from '../../../internal/intl-cache.js';
import { parseIsoDate, utcDate } from '../../../internal/calendar-date.js';
import {
  MAX_FILTER_COLLECTION_ENTRIES,
  snapshotFilterFieldValue,
} from './filter-bar-snapshot.js';
import type {
  LyraFilterBarCheckboxMenuDefinition,
  LyraFilterBarChipDefinition,
  LyraFilterBarComboboxDefinition,
  LyraFilterBarFieldValue,
  LyraFilterBarFilterDefinition,
  LyraFilterBarOption,
  LyraFilterBarSelectDefinition,
  LyraFilterBarValue,
} from './filter-bar-types.js';

export const EMPTY_VALUE: LyraFilterBarValue = Object.freeze({});
export const EMPTY_DATE_PRESETS: readonly LyraDateRangePreset[] = Object.freeze([]);
const EMPTY_OPTIONS: readonly LyraFilterBarOption[] = Object.freeze([]);

/** The three built-in types that declare a closed `options` set. */
export type LyraFilterBarChoiceDefinition =
  | LyraFilterBarSelectDefinition
  | LyraFilterBarComboboxDefinition
  | LyraFilterBarCheckboxMenuDefinition;

/** Every filter type that renders a toolbar control (excludes control-less `'chip'`). */
export type LyraFilterBarControlDefinition = Exclude<
  LyraFilterBarFilterDefinition,
  LyraFilterBarChipDefinition
>;

const OPTION_LABELS = new WeakMap<readonly LyraFilterBarOption[], ReadonlyMap<string, string>>();

function optionLabelMap(
  options: readonly LyraFilterBarOption[],
): ReadonlyMap<string, string> {
  let labels = OPTION_LABELS.get(options);
  if (!labels) {
    const built = new Map<string, string>();
    for (const option of options) {
      const optionValue = option.value;
      if (!built.has(optionValue)) built.set(optionValue, option.label);
    }
    labels = built;
    OPTION_LABELS.set(options, labels);
  }
  return labels;
}

export function isUsableCustomControl(custom: unknown): boolean {
  if (typeof custom !== 'object' || custom === null) return false;
  const { adapter, render } = custom as { adapter?: unknown; render?: unknown };
  return (
    typeof render === 'function' &&
    typeof adapter === 'object' &&
    adapter !== null &&
    typeof (adapter as { valueFromEvent?: unknown }).valueFromEvent === 'function'
  );
}

export function isChoiceDefinition(
  definition: LyraFilterBarFilterDefinition,
): definition is LyraFilterBarChoiceDefinition {
  return (
    definition.type === 'select' ||
    definition.type === 'combobox' ||
    definition.type === 'checkbox-menu'
  );
}

function isBuiltInSet(value: LyraFilterBarFieldValue): boolean {
  if (value == null) return false;
  if (typeof value === 'boolean') return value;
  return Array.isArray(value) ? value.length > 0 : value !== '';
}

export function filterValueEqualsDefault(
  value: LyraFilterBarFieldValue,
  defaultValue: LyraFilterBarFieldValue,
): boolean {
  const valueIsArray = Array.isArray(value);
  const defaultIsArray = Array.isArray(defaultValue);
  if (valueIsArray || defaultIsArray) {
    if (!valueIsArray || !defaultIsArray) return false;
    return (
      value.length === defaultValue.length &&
      value.every((entry, index) => entry === defaultValue[index])
    );
  }
  return Object.is(value, defaultValue);
}

/** The declared default as `value` would admit it, or `undefined` where the control of this filter
 *  could not show it: a list for a single value, or the reverse. */
export function admittedDefault(
  def: LyraFilterBarFilterDefinition,
): LyraFilterBarFilterDefinition['defaultValue'] {
  const value = snapshotFilterFieldValue(def.defaultValue);
  if (def.type === 'chip' || def.type === 'custom') return value;
  const list = def.type === 'checkbox-menu' || (def.type === 'combobox' && Boolean(def.multiple));
  return (list ? Array.isArray(value) : typeof value === 'string') ? value : undefined;
}

export function ownFieldValue(record: LyraFilterBarValue, id: string): LyraFilterBarFieldValue {
  return Object.prototype.hasOwnProperty.call(record, id) ? record[id] : undefined;
}

export function sameFieldValue(
  a: LyraFilterBarFieldValue,
  b: LyraFilterBarFieldValue,
): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((entry, index) => entry === b[index]);
  }
  return Object.is(a, b);
}

export function defineFilterValueEntry(
  record: Record<string, LyraFilterBarFieldValue>,
  key: string,
  value: LyraFilterBarFieldValue,
): void {
  Object.defineProperty(record, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
}

function cloneFilterValueRecord(
  value: LyraFilterBarValue,
): Record<string, LyraFilterBarFieldValue> {
  const clone: Record<string, LyraFilterBarFieldValue> = {};
  const descriptors: PropertyDescriptorMap = Object.getOwnPropertyDescriptors(value);
  let retained = 0;
  for (const key of Reflect.ownKeys(descriptors)) {
    if (retained >= MAX_FILTER_COLLECTION_ENTRIES) break;
    const descriptor = descriptors[key as keyof PropertyDescriptorMap];
    if (typeof key !== 'string' || !descriptor?.enumerable || !('value' in descriptor)) continue;
    retained += 1;
    const fieldValue = snapshotFilterFieldValue(descriptor.value);
    if (fieldValue !== undefined) defineFilterValueEntry(clone, key, fieldValue);
  }
  return clone;
}

export function cloneFilterValue(value: LyraFilterBarValue): LyraFilterBarValue {
  return Object.freeze(cloneFilterValueRecord(value));
}

export function isFilterValueEmpty(
  def: LyraFilterBarFilterDefinition,
  value: LyraFilterBarFieldValue,
): boolean {
  if (def.type === 'chip') {
    return typeof def.isEmpty === 'function' ? def.isEmpty(value) : !isBuiltInSet(value);
  }
  if (def.type !== 'custom') return !isBuiltInSet(value);
  const { adapter } = def.custom;
  if (typeof adapter.isEmpty === 'function') return adapter.isEmpty(value);
  const clear = adapter.clearValue;
  if (Array.isArray(value) && Array.isArray(clear)) {
    return value.length === clear.length && value.every((entry, index) => entry === clear[index]);
  }
  return Object.is(value, clear);
}

export function valueForFilter(
  record: LyraFilterBarValue,
  def: LyraFilterBarFilterDefinition,
): LyraFilterBarFieldValue {
  return Object.prototype.hasOwnProperty.call(record, def.filterId)
    ? record[def.filterId]
    : def.type === 'custom'
      ? def.custom.adapter.clearValue
      : def.type === 'chip'
        ? def.clearValue
        : undefined;
}

export function normalizeFilterValue(
  filters: readonly LyraFilterBarFilterDefinition[],
  value: LyraFilterBarValue | null | undefined,
): LyraFilterBarValue {
  const normalized: Record<string, LyraFilterBarFieldValue> = {};
  for (const def of filters) {
    let descriptor: PropertyDescriptor | undefined;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value ?? {}, def.filterId);
    } catch {
      continue;
    }
    if (!descriptor || !('value' in descriptor)) continue;
    const fieldValue = snapshotFilterFieldValue(descriptor.value);
    if (isFilterValueEmpty(def, fieldValue)) continue;
    defineFilterValueEntry(normalized, def.filterId, fieldValue);
  }
  return Object.freeze(normalized);
}

export function computeResetValue(
  filters: readonly LyraFilterBarFilterDefinition[],
): LyraFilterBarValue {
  const out: Record<string, LyraFilterBarFieldValue> = {};
  for (const def of filters) {
    if (def.defaultValue !== undefined && !isFilterValueEmpty(def, def.defaultValue)) {
      const value = Array.isArray(def.defaultValue)
        ? Object.freeze([...def.defaultValue])
        : def.defaultValue;
      defineFilterValueEntry(out, def.filterId, value);
    }
  }
  return Object.freeze(out);
}

export function formatFilterDisplayValue(
  def: LyraFilterBarFilterDefinition,
  value: LyraFilterBarFieldValue,
  locale: string,
): string {
  if (def.type === 'custom') {
    const adapter = def.custom?.adapter;
    const formatted =
      typeof adapter?.formatValue === 'function' ? adapter.formatValue(value, locale) : undefined;
    if (formatted !== undefined) return formatted;
    if (Array.isArray(value)) {
      return getListFormat(locale, { style: 'long', type: 'conjunction' }).format(value);
    }
    return value === undefined ? '' : String(value);
  }
  if (def.type === 'chip') {
    const formatted =
      typeof def.formatValue === 'function' ? def.formatValue(value, locale) : undefined;
    if (formatted !== undefined) return formatted;
    if (Array.isArray(value)) {
      return getListFormat(locale, { style: 'long', type: 'conjunction' }).format(value);
    }
    return value === undefined ? '' : String(value);
  }
  if (isChoiceDefinition(def)) {
    const values = Array.isArray(value)
      ? value.filter((entry): entry is string => typeof entry === 'string')
      : typeof value === 'string'
        ? [value]
        : [];
    const optionLabels =
      values.length > 0 ? optionLabelMap(def.options ?? EMPTY_OPTIONS) : undefined;
    const labels = values.map((v) => optionLabels?.get(v) ?? v);
    return labels.length > 1
      ? getListFormat(locale, { style: 'long', type: 'conjunction' }).format(labels)
      : (labels[0] ?? '');
  }
  if (def.type === 'text') {
    return typeof value === 'string' ? value : '';
  }
  if (typeof value !== 'string') return '';
  const formatter = getDateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const parseIso = (input: string): Date | undefined => {
    const parts = parseIsoDate(input);
    return parts ? utcDate(parts.y, parts.m - 1, parts.d) : undefined;
  };
  const segments = value.split('/');
  if (
    (def.type === 'date' && segments.length !== 1) ||
    (def.type === 'date-range' && segments.length !== 2)
  ) {
    return value;
  }
  const [startText, endText] = segments;
  const start = parseIso(startText!);
  const end = endText === undefined ? undefined : parseIso(endText);
  if (!start || (endText !== undefined && (!end || end.getTime() < start.getTime()))) return value;
  return end ? formatter.formatRange(start, end) : formatter.format(start);
}
