import { isRuntimeArray, isSafeNonArrayObject } from './object-guards.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  readOwnArrayLength,
  readOwnDataValue,
} from './data-descriptors.js';

export interface LyraLabeledOption {
  readonly value: string;
  readonly label?: string;
}

export function boundedRecordString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}

/** Normalize a bounded, first-value-wins option list without reading provider accessors. */
export function normalizeLabeledOptions(value: unknown, maxCount: number, maxText: number): readonly LyraLabeledOption[] {
  if (!isRuntimeArray(value)) return Object.freeze([]);
  const length = readOwnArrayLength(value);
  if (length === undefined) return Object.freeze([]);
  const seen = new Set<string>();
  const result: LyraLabeledOption[] = [];
  const limit = Math.min(length, maxCount);
  for (let index = 0; index < limit; index += 1) {
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const candidate = descriptor.value;
    if (!isSafeNonArrayObject(candidate)) continue;
    const optionValue = boundedRecordString(readOwnDataValue(candidate, 'value'), maxText);
    if (!optionValue.trim() || seen.has(optionValue)) continue;
    seen.add(optionValue);
    const label = boundedRecordString(readOwnDataValue(candidate, 'label'), maxText);
    result.push(Object.freeze({ value: optionValue, ...(label ? { label } : {}) }));
  }
  return Object.freeze(result);
}
