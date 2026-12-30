import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  readOwnArrayLength,
  readOwnDataValue,
} from '../../../internal/data-descriptors.js';
import { boundedRecordString, normalizeLabeledOptions } from '../../../internal/record-normalize.js';
import { finiteNumber } from '../../../internal/numbers.js';

/** The kind of value a `ConditionBuilderField` holds — drives which existing sibling control
 *  (`lr-input`/`lr-number-input`/`lr-select`/`lr-date-input`/`lr-combobox`) renders for a
 *  condition row's value cell, and which `ConditionBuilderOperator`s are offered by default. */
export type ConditionBuilderFieldType = 'string' | 'number' | 'boolean' | 'date' | 'enum';

/** A comparison a condition row can apply. `gt`/`gte`/`lt`/`lte` are shared by `number` and
 *  `date` fields (labelled "Greater than"/"After" etc. depending on the field's own `type`, see
 *  `operatorLabel()`) rather than duplicated as separate date-only tokens, so a host swapping a
 *  field's `type` between the two doesn't need to remap any already-selected operator. `in`/
 *  `notIn` only apply to `enum` fields (rendered as a multi-select `lr-combobox`); `isEmpty`/
 *  `isNotEmpty` are unary and render no value control at all. */
export type ConditionBuilderOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'startsWith'
  | 'endsWith'
  | 'in'
  | 'notIn'
  | 'isEmpty'
  | 'isNotEmpty';

/** One selectable value for an `enum`-typed `ConditionBuilderField`. */
export interface ConditionBuilderFieldOption {
  readonly value: string;
  readonly label?: string;
}

/** One field a host makes available for building conditions against. */
export interface ConditionBuilderField {
  /** Machine key, matched against a `ConditionBuilderCondition`'s own `field`. */
  readonly name: string;
  /** Visible label; falls back to `name` when omitted. */
  readonly label?: string;
  readonly type: ConditionBuilderFieldType;
  /** Required (and only meaningful) for `type: 'enum'` — the choices offered for `eq`/`neq`
   *  (single `lr-select`) and `in`/`notIn` (multi `lr-combobox`). */
  readonly options?: readonly ConditionBuilderFieldOption[];
  /** Overrides the default operator set for this field's `type` (see `defaultOperatorsForType()`).
   *  Lets a host narrow (or reorder) the operators offered for a specific field, e.g. a
   *  free-text field that should only ever offer `contains`. */
  readonly operators?: readonly ConditionBuilderOperator[];
  /** Forwarded to the rendered `lr-input` for a `string`-typed field's value cell. */
  readonly placeholder?: string;
  /** Inclusive lower constraint. A finite number is forwarded by `type: 'number'`; a bounded date
   * string is forwarded by `type: 'date'`. Other field types ignore it. */
  readonly min?: number | string;
  /** Inclusive upper constraint, with the same number/date type-dependent forwarding as `min`. */
  readonly max?: number | string;
  /** Positive finite step forwarded to the numeric `lr-number-input`; ignored by every other field type. */
  readonly step?: number;
}

/** A single field/operator/value row. `field`/`operator` are `''` until the user has picked
 *  one — an incomplete row is a normal, valid intermediate state, not an error. `value` is
 *  `undefined` for a unary operator (`isEmpty`/`isNotEmpty`), a `string[]` for `in`/`notIn`,
 *  and a `string | number | boolean` otherwise, matching the selected field's `type`. Those are
 *  the valid authored shapes; incompatible controlled payloads are retained and reported through
 *  `validationIssues` rather than silently rewritten. */
export interface ConditionBuilderCondition {
  readonly id: string;
  readonly field: string;
  readonly operator: ConditionBuilderOperator | '';
  readonly value?: string | number | boolean | readonly string[];
}

export type ConditionBuilderCombinator = 'and' | 'or';

/** A bounded nested group of conditions and optional sub-groups combined with its own combinator. */
export interface ConditionBuilderGroup {
  readonly id: string;
  readonly combinator: ConditionBuilderCombinator;
  readonly conditions: readonly ConditionBuilderCondition[];
  readonly groups?: readonly ConditionBuilderGroup[];
}

/** The whole builder's plain-data state: conditions and optional nested `groups` combined with
 *  `combinator`. Flat values omit `groups` for compatibility. It can be persisted and restored
 *  without the component repairing operator/value disagreements; call `checkValidity()` before
 *  sending a restored model to a backend. */
export interface ConditionBuilderValue {
  readonly combinator: ConditionBuilderCombinator;
  readonly conditions: readonly ConditionBuilderCondition[];
  readonly groups?: readonly ConditionBuilderGroup[];
}

/** Why one controlled condition is inconsistent with the current field metadata. Controlled
 * values remain unchanged; these codes let a host decide whether and how to repair persisted data. */
export type ConditionBuilderValidationIssueCode =
  | 'field-unavailable'
  | 'operator-not-allowed'
  | 'operator-arity'
  | 'value-type';

/** One live validation result for a retained condition. At most one issue is reported per row,
 * ordered by field, operator, arity, then value type so repairing it reveals the next boundary. */
export interface ConditionBuilderValidationIssue {
  readonly conditionId: string;
  readonly code: ConditionBuilderValidationIssueCode;
}

const MAX_FIELDS = 200;
export const MAX_CONDITIONS = 200;
export const MAX_GROUPS = 50;
export const DEFAULT_MAX_DEPTH = 0;
export const MAX_ALLOWED_DEPTH = 6;
const MAX_OPTIONS = 500;
const MAX_TEXT = 256;

export const EMPTY_FIELDS: readonly ConditionBuilderField[] = Object.freeze([]);
const EMPTY_OPTIONS: readonly ConditionBuilderFieldOption[] = Object.freeze([]);
export const EMPTY_VALUE: ConditionBuilderValue = Object.freeze({
  combinator: 'and',
  conditions: Object.freeze([]),
});

const STRING_OPERATORS: readonly ConditionBuilderOperator[] = ['eq', 'neq', 'contains', 'startsWith', 'endsWith', 'isEmpty', 'isNotEmpty'];
const NUMBER_OPERATORS: readonly ConditionBuilderOperator[] = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'isEmpty', 'isNotEmpty'];
const BOOLEAN_OPERATORS: readonly ConditionBuilderOperator[] = ['eq', 'neq'];
const DATE_OPERATORS: readonly ConditionBuilderOperator[] = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'isEmpty', 'isNotEmpty'];
const ENUM_OPERATORS: readonly ConditionBuilderOperator[] = ['eq', 'neq', 'in', 'notIn', 'isEmpty', 'isNotEmpty'];

/** The built-in operator vocabulary for a field's `type`, before a per-field `operators`
 *  override is applied — see `ConditionBuilderField.operators`. */
export function defaultOperatorsForType(type: ConditionBuilderFieldType): readonly ConditionBuilderOperator[] {
  switch (type) {
    case 'string':
      return STRING_OPERATORS;
    case 'number':
      return NUMBER_OPERATORS;
    case 'boolean':
      return BOOLEAN_OPERATORS;
    case 'date':
      return DATE_OPERATORS;
    case 'enum':
      return ENUM_OPERATORS;
  }
}

export function isUnaryOperator(op: ConditionBuilderOperator | ''): boolean {
  return op === 'isEmpty' || op === 'isNotEmpty';
}

export function isMultiOperator(op: ConditionBuilderOperator | ''): boolean {
  return op === 'in' || op === 'notIn';
}

const FIELD_TYPES = new Set<ConditionBuilderFieldType>(['string', 'number', 'boolean', 'date', 'enum']);
const OPERATORS = new Set<ConditionBuilderOperator>([
  'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'contains', 'startsWith', 'endsWith', 'in', 'notIn',
  'isEmpty', 'isNotEmpty',
]);

function boundedString(value: unknown): string {
  return boundedRecordString(value, MAX_TEXT);
}

function optionalFiniteNumber(value: unknown, positive = false): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const normalized = finiteNumber(value, 0);
  return !positive || normalized > 0 ? normalized : undefined;
}

function normalizeOptions(value: unknown, cut: (limit: number) => void): readonly ConditionBuilderFieldOption[] {
  if (!isRuntimeArray(value)) return EMPTY_OPTIONS;
  const options = normalizeLabeledOptions(value, MAX_OPTIONS, MAX_TEXT);
  if ((readOwnArrayLength(value) ?? 0) > MAX_OPTIONS) cut(options.length);
  return options;
}

function normalizeOperators(value: unknown): readonly ConditionBuilderOperator[] | undefined {
  if (!isRuntimeArray(value)) return undefined;
  const length = readOwnArrayLength(value);
  if (length === undefined) return undefined;
  const seen = new Set<ConditionBuilderOperator>();
  const result: ConditionBuilderOperator[] = [];
  const limit = Math.min(length, MAX_OPTIONS);
  for (let index = 0; index < limit; index += 1) {
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const entry = descriptor.value;
    if (typeof entry !== 'string' || !OPERATORS.has(entry as ConditionBuilderOperator)) continue;
    const operator = entry as ConditionBuilderOperator;
    if (seen.has(operator)) continue;
    seen.add(operator);
    result.push(operator);
  }
  return result.length > 0 ? Object.freeze(result) : undefined;
}

export function normalizeFields(value: unknown, cut: (limit: number) => void = () => {}): readonly ConditionBuilderField[] {
  if (!isRuntimeArray(value)) return EMPTY_FIELDS;
  const length = readOwnArrayLength(value);
  if (length === undefined) return EMPTY_FIELDS;
  const names = new Set<string>();
  const result: ConditionBuilderField[] = [];
  let optionLimit = 0;
  const cutOptions = (count: number): void => {
    if (count > optionLimit) cut(optionLimit = count);
  };
  const limit = Math.min(length, MAX_FIELDS);
  for (let index = 0; index < limit; index += 1) {
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const candidate = descriptor.value;
    if (!isSafeNonArrayObject(candidate)) continue;
    const name = boundedString(readOwnDataValue(candidate, 'name'));
    const type = readOwnDataValue(candidate, 'type');
    if (name.trim().length === 0 || names.has(name) || !FIELD_TYPES.has(type as ConditionBuilderFieldType)) continue;
    names.add(name);
    const label = boundedString(readOwnDataValue(candidate, 'label'));
    const placeholder = boundedString(readOwnDataValue(candidate, 'placeholder'));
    const options = normalizeOptions(readOwnDataValue(candidate, 'options'), cutOptions);
    const operators = normalizeOperators(readOwnDataValue(candidate, 'operators'));
    const min = type === 'number'
      ? optionalFiniteNumber(readOwnDataValue(candidate, 'min'))
      : type === 'date'
        ? boundedString(readOwnDataValue(candidate, 'min')) || undefined
        : undefined;
    const max = type === 'number'
      ? optionalFiniteNumber(readOwnDataValue(candidate, 'max'))
      : type === 'date'
        ? boundedString(readOwnDataValue(candidate, 'max')) || undefined
        : undefined;
    const step = type === 'number' ? optionalFiniteNumber(readOwnDataValue(candidate, 'step'), true) : undefined;
    result.push(Object.freeze({
      name,
      type: type as ConditionBuilderFieldType,
      ...(label ? { label } : {}),
      ...(placeholder ? { placeholder } : {}),
      ...(options.length > 0 ? { options } : {}),
      ...(operators ? { operators } : {}),
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
      ...(step !== undefined ? { step } : {}),
    }));
  }
  if (length > limit) cut(result.length || limit);
  return Object.freeze(result);
}

function normalizeConditionValue(value: unknown): ConditionBuilderCondition['value'] {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return value;
  if (!isRuntimeArray(value)) return undefined;
  const length = readOwnArrayLength(value);
  if (length === undefined) return Object.freeze([]);
  const result: string[] = [];
  const limit = Math.min(length, MAX_OPTIONS);
  for (let index = 0; index < limit; index += 1) {
    const descriptor = getOwnDataDescriptor(value, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    if (typeof descriptor.value === 'string') result.push(boundedString(descriptor.value));
  }
  return Object.freeze(result);
}

interface NormalizationBudget {
  readonly conditionLimit: number;
  readonly maxDepth: number;
  readonly fixed: ConditionBuilderCombinator | undefined;
  readonly conditionIds: Set<string>;
  readonly groupIds: Set<string>;
  readonly visited: Set<object>;
  conditionCount: number;
  groupCount: number;
}

function normalizeConditionList(source: unknown, budget: NormalizationBudget): readonly ConditionBuilderCondition[] {
  const conditions: ConditionBuilderCondition[] = [];
  if (!isRuntimeArray(source)) return Object.freeze(conditions);
  const sourceLength = readOwnArrayLength(source) ?? 0;
  const remaining = budget.conditionLimit - budget.conditionCount;
  if (remaining <= 0) return Object.freeze(conditions);
  const maxEntries = Math.min(sourceLength, budget.conditionLimit);
  for (let index = 0; index < maxEntries && budget.conditionCount < budget.conditionLimit; index += 1) {
    const descriptor = getOwnDataDescriptor(source, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const candidate = descriptor.value;
    if (!isSafeNonArrayObject(candidate)) continue;
    const id = boundedString(readOwnDataValue(candidate, 'id'));
    if (id.trim().length === 0 || budget.conditionIds.has(id)) continue;
    budget.conditionIds.add(id);
    budget.conditionCount += 1;
    const field = boundedString(readOwnDataValue(candidate, 'field'));
    const rawOperator = readOwnDataValue(candidate, 'operator');
    const operator = rawOperator === '' || OPERATORS.has(rawOperator as ConditionBuilderOperator)
      ? rawOperator as ConditionBuilderOperator | ''
      : '';
    const normalizedValue = normalizeConditionValue(readOwnDataValue(candidate, 'value'));
    conditions.push(Object.freeze({
      id,
      field,
      operator,
      ...(normalizedValue !== undefined ? { value: normalizedValue } : {}),
    }));
  }
  return Object.freeze(conditions);
}

function normalizeGroupList(
  source: unknown,
  depth: number,
  budget: NormalizationBudget,
): readonly ConditionBuilderGroup[] {
  if (depth > budget.maxDepth || budget.groupCount >= MAX_GROUPS || !isRuntimeArray(source)) {
    return Object.freeze([]);
  }
  const sourceLength = readOwnArrayLength(source) ?? 0;
  const maxEntries = Math.min(sourceLength, MAX_GROUPS);
  const groups: ConditionBuilderGroup[] = [];
  for (let index = 0; index < maxEntries && budget.groupCount < MAX_GROUPS; index += 1) {
    const descriptor = getOwnDataDescriptor(source, String(index));
    if (descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const candidate = descriptor.value;
    if (!isSafeNonArrayObject(candidate) || budget.visited.has(candidate)) continue;
    const id = boundedString(readOwnDataValue(candidate, 'id'));
    if (id.trim().length === 0 || budget.groupIds.has(id)) continue;
    budget.groupIds.add(id);
    budget.groupCount += 1;
    budget.visited.add(candidate);
    const combinator = budget.fixed ?? (readOwnDataValue(candidate, 'combinator') === 'or' ? 'or' : 'and');
    const conditions = normalizeConditionList(readOwnDataValue(candidate, 'conditions'), budget);
    const nested = normalizeGroupList(readOwnDataValue(candidate, 'groups'), depth + 1, budget);
    budget.visited.delete(candidate);
    groups.push(Object.freeze({
      id,
      combinator,
      conditions,
      ...(nested.length > 0 ? { groups: nested } : {}),
    }));
  }
  return Object.freeze(groups);
}

export function normalizeConditionBuilderValue(
  value: unknown,
  limit: number,
  fixed: ConditionBuilderCombinator | undefined,
  maxDepth: number,
): ConditionBuilderValue {
  const record = isSafeNonArrayObject(value) ? value : EMPTY_VALUE;
  const budget: NormalizationBudget = {
    conditionLimit: limit,
    maxDepth,
    fixed,
    conditionIds: new Set<string>(),
    groupIds: new Set<string>(),
    visited: new Set<object>([record]),
    conditionCount: 0,
    groupCount: 0,
  };
  const combinator = fixed ?? (readOwnDataValue(record, 'combinator') === 'or' ? 'or' : 'and');
  const conditions = normalizeConditionList(readOwnDataValue(record, 'conditions'), budget);
  const groups = normalizeGroupList(readOwnDataValue(record, 'groups'), 1, budget);
  return Object.freeze({
    combinator,
    conditions,
    ...(groups.length > 0 ? { groups } : {}),
  });
}

type GroupNode = ConditionBuilderValue | ConditionBuilderGroup;

export function walkTreeConditions(
  node: GroupNode,
  visit: (condition: ConditionBuilderCondition, index: number) => void,
): number {
  let cursor = 0;
  const walk = (current: GroupNode): void => {
    for (const condition of current.conditions) {
      visit(condition, cursor);
      cursor += 1;
    }
    for (const group of current.groups ?? []) walk(group);
  };
  walk(node);
  return cursor;
}

export function countTreeConditions(node: GroupNode): number {
  let count = node.conditions.length;
  for (const group of node.groups ?? []) count += countTreeConditions(group);
  return count;
}

export function countTreeGroups(node: GroupNode): number {
  const groups = node.groups ?? [];
  let count = groups.length;
  for (const group of groups) count += countTreeGroups(group);
  return count;
}

export function hasConditionById(node: GroupNode, id: string): boolean {
  if (node.conditions.some((c) => c.id === id)) return true;
  for (const group of node.groups ?? []) {
    if (hasConditionById(group, id)) return true;
  }
  return false;
}

export function hasGroupById(node: GroupNode, groupId: string): boolean {
  for (const group of node.groups ?? []) {
    if (group.id === groupId || hasGroupById(group, groupId)) return true;
  }
  return false;
}

export function findGroupDepth(node: GroupNode, groupId: string, depth = 0): number {
  for (const group of node.groups ?? []) {
    if (group.id === groupId) return depth + 1;
    const found = findGroupDepth(group, groupId, depth + 1);
    if (found >= 0) return found;
  }
  return -1;
}

export function findConditionParentGroupId(node: ConditionBuilderValue, id: string): string | null | undefined {
  if (node.conditions.some((c) => c.id === id)) return null;
  const search = (groups: readonly ConditionBuilderGroup[]): string | undefined => {
    for (const group of groups) {
      if (group.conditions.some((c) => c.id === id)) return group.id;
      const nested = group.groups ? search(group.groups) : undefined;
      if (nested !== undefined) return nested;
    }
    return undefined;
  };
  return node.groups ? search(node.groups) : undefined;
}

export function findGroupParentGroupId(node: ConditionBuilderValue, groupId: string): string | null | undefined {
  const rootGroups = node.groups ?? [];
  if (rootGroups.some((g) => g.id === groupId)) return null;
  const search = (groups: readonly ConditionBuilderGroup[]): string | undefined => {
    for (const group of groups) {
      if ((group.groups ?? []).some((child) => child.id === groupId)) return group.id;
      const nested = group.groups ? search(group.groups) : undefined;
      if (nested !== undefined) return nested;
    }
    return undefined;
  };
  return search(rootGroups);
}

function withOptionalGroups<T extends GroupNode>(
  node: T,
  groups: readonly ConditionBuilderGroup[] | undefined,
): T {
  const { groups: _ignored, ...rest } = node;
  return (groups && groups.length > 0 ? { ...rest, groups } : rest) as T;
}

export function updateTreeCombinator(
  value: ConditionBuilderValue,
  combinator: ConditionBuilderCombinator,
  groupId?: string,
): ConditionBuilderValue {
  if (groupId === undefined) return { ...value, combinator };
  const mapGroups = (groups: readonly ConditionBuilderGroup[]): readonly ConditionBuilderGroup[] =>
    groups.map((group) =>
      group.id === groupId
        ? { ...group, combinator }
        : group.groups
          ? { ...group, groups: mapGroups(group.groups) }
          : group,
    );
  return value.groups ? { ...value, groups: mapGroups(value.groups) } : value;
}

export function appendConditionToTree(
  value: ConditionBuilderValue,
  condition: ConditionBuilderCondition,
  groupId?: string,
): ConditionBuilderValue {
  if (groupId === undefined) {
    return { ...value, conditions: [...value.conditions, condition] };
  }
  const mapGroups = (groups: readonly ConditionBuilderGroup[]): readonly ConditionBuilderGroup[] =>
    groups.map((group) =>
      group.id === groupId
        ? { ...group, conditions: [...group.conditions, condition] }
        : group.groups
          ? { ...group, groups: mapGroups(group.groups) }
          : group,
    );
  return value.groups ? { ...value, groups: mapGroups(value.groups) } : value;
}

export function removeConditionFromTree(
  value: ConditionBuilderValue,
  id: string,
): ConditionBuilderValue {
  const mapGroup = (group: ConditionBuilderGroup): ConditionBuilderGroup => ({
    ...group,
    conditions: group.conditions.filter((c) => c.id !== id),
    ...(group.groups ? { groups: group.groups.map(mapGroup) } : {}),
  });
  return {
    ...value,
    conditions: value.conditions.filter((c) => c.id !== id),
    ...(value.groups ? { groups: value.groups.map(mapGroup) } : {}),
  };
}

export function updateConditionInTree(
  value: ConditionBuilderValue,
  id: string,
  transform: (condition: ConditionBuilderCondition) => ConditionBuilderCondition,
): ConditionBuilderValue {
  const mapGroup = (group: ConditionBuilderGroup): ConditionBuilderGroup => ({
    ...group,
    conditions: group.conditions.map((c) => (c.id === id ? transform(c) : c)),
    ...(group.groups ? { groups: group.groups.map(mapGroup) } : {}),
  });
  return {
    ...value,
    conditions: value.conditions.map((c) => (c.id === id ? transform(c) : c)),
    ...(value.groups ? { groups: value.groups.map(mapGroup) } : {}),
  };
}

export function appendGroupToTree(
  value: ConditionBuilderValue,
  group: ConditionBuilderGroup,
  parentGroupId?: string,
): ConditionBuilderValue {
  if (parentGroupId === undefined) {
    return { ...value, groups: [...(value.groups ?? []), group] };
  }
  const mapGroups = (groups: readonly ConditionBuilderGroup[]): readonly ConditionBuilderGroup[] =>
    groups.map((candidate) =>
      candidate.id === parentGroupId
        ? { ...candidate, groups: [...(candidate.groups ?? []), group] }
        : candidate.groups
          ? { ...candidate, groups: mapGroups(candidate.groups) }
          : candidate,
    );
  return value.groups ? { ...value, groups: mapGroups(value.groups) } : value;
}

export function removeGroupFromTree(
  value: ConditionBuilderValue,
  groupId: string,
): ConditionBuilderValue {
  const filterGroups = (groups: readonly ConditionBuilderGroup[]): readonly ConditionBuilderGroup[] =>
    groups
      .filter((group) => group.id !== groupId)
      .map((group) => (group.groups ? withOptionalGroups(group, filterGroups(group.groups)) : group));
  return value.groups ? withOptionalGroups(value, filterGroups(value.groups)) : value;
}

export function groupTreeExceedsDepth(node: GroupNode, maxDepth: number, depth = 0): boolean {
  for (const group of node.groups ?? []) {
    if (depth + 1 > maxDepth) return true;
    if (groupTreeExceedsDepth(group, maxDepth, depth + 1)) return true;
  }
  return false;
}
