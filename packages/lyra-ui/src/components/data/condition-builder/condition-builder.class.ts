import { blankNumberConverter } from '../../../internal/converters.js';
import { SnapshotProperty } from '../../../internal/collection-source-tracker.js';
import { renderItemLimit } from '../../../internal/item-limit-notice.js';
import { eventCollectionSupport } from '../../../internal/collection-snapshot.js';
import { BUILDER_CHILD_EVENTS, BUILDER_CHILD_FOCUS_EVENTS, OWNED_CONTROL_EVENTS, containShadowChildEvents } from '../../../internal/child-event-containment.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import type { PropertyValues } from 'lit';
import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { ref } from 'lit/directives/ref.js';
import { live } from 'lit/directives/live.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraCombobox } from '../../forms/combobox/combobox.class.js';
import type { LyraInput } from '../../forms/input/input.class.js';
import type { LyraDateInput } from '../../forms/date-picker/date-input.class.js';
import { styles } from './condition-builder.styles.js';
import { trashIcon } from '../../../internal/icons.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { finiteCount, finiteInteger } from '../../../internal/numbers.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { missingNoticeStyles, renderMissingNotice } from '../../../internal/missing-notice.js';
import {
  DEFAULT_MAX_DEPTH,
  EMPTY_FIELDS,
  EMPTY_VALUE,
  MAX_ALLOWED_DEPTH,
  MAX_CONDITIONS,
  MAX_GROUPS,
  appendConditionToTree,
  appendGroupToTree,
  countTreeConditions,
  countTreeGroups,
  defaultOperatorsForType,
  exceedsConditionLimit,
  findConditionParentGroupId,
  findGroupDepth,
  findGroupParentGroupId,
  groupTreeExceedsDepth,
  hasConditionById,
  hasGroupById,
  isMultiOperator,
  isUnaryOperator,
  limitsForFields,
  normalizeConditionBuilderValue,
  normalizeFields,
  removeConditionFromTree,
  removeGroupFromTree,
  updateConditionInTree,
  updateTreeCombinator,
  usesOptions,
  walkTreeConditions,
  type ConditionBuilderCombinator,
  type ConditionBuilderCuts,
  type ConditionBuilderCondition,
  type ConditionBuilderField,
  type ConditionBuilderFieldType,
  type ConditionBuilderGroup,
  type ConditionBuilderOperator,
  type ConditionBuilderValidationIssue,
  type ConditionBuilderValidationIssueCode,
  type ConditionBuilderValue,
} from './condition-builder-model.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_contextMeterUsedOfTotal, LYRA_DEFAULT_queryBuilderAddCondition, LYRA_DEFAULT_queryBuilderAddGroup, LYRA_DEFAULT_queryBuilderBooleanFalse, LYRA_DEFAULT_queryBuilderBooleanTrue, LYRA_DEFAULT_queryBuilderCombinatorAnd, LYRA_DEFAULT_queryBuilderCombinatorLabel, LYRA_DEFAULT_queryBuilderCombinatorOr, LYRA_DEFAULT_queryBuilderConditionAdded, LYRA_DEFAULT_queryBuilderConditionInvalid, LYRA_DEFAULT_queryBuilderConditionRemoved, LYRA_DEFAULT_queryBuilderEmpty, LYRA_DEFAULT_queryBuilderFieldLabel, LYRA_DEFAULT_queryBuilderFieldPlaceholder, LYRA_DEFAULT_queryBuilderGroupAdded, LYRA_DEFAULT_queryBuilderGroupLabel, LYRA_DEFAULT_queryBuilderGroupRemoved, LYRA_DEFAULT_queryBuilderLabel, LYRA_DEFAULT_queryBuilderNoFields, LYRA_DEFAULT_queryBuilderOperatorAfter, LYRA_DEFAULT_queryBuilderOperatorBefore, LYRA_DEFAULT_queryBuilderOperatorContains, LYRA_DEFAULT_queryBuilderOperatorEndsWith, LYRA_DEFAULT_queryBuilderOperatorEquals, LYRA_DEFAULT_queryBuilderOperatorGreaterThan, LYRA_DEFAULT_queryBuilderOperatorGreaterThanOrEqual, LYRA_DEFAULT_queryBuilderOperatorIn, LYRA_DEFAULT_queryBuilderOperatorIsEmpty, LYRA_DEFAULT_queryBuilderOperatorIsNotEmpty, LYRA_DEFAULT_queryBuilderOperatorLabel, LYRA_DEFAULT_queryBuilderOperatorLessThan, LYRA_DEFAULT_queryBuilderOperatorLessThanOrEqual, LYRA_DEFAULT_queryBuilderOperatorNotEquals, LYRA_DEFAULT_queryBuilderOperatorNotIn, LYRA_DEFAULT_queryBuilderOperatorOnOrAfter, LYRA_DEFAULT_queryBuilderOperatorOnOrBefore, LYRA_DEFAULT_queryBuilderOperatorPlaceholder, LYRA_DEFAULT_queryBuilderOperatorStartsWith, LYRA_DEFAULT_queryBuilderRemoveCondition, LYRA_DEFAULT_queryBuilderRemoveGroup, LYRA_DEFAULT_queryBuilderRowControlName, LYRA_DEFAULT_queryBuilderValueLabel, LYRA_DEFAULT_queryBuilderValuePlaceholder } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_treeLimit } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  ConditionBuilderCombinator,
  ConditionBuilderCondition,
  ConditionBuilderField,
  ConditionBuilderFieldOption,
  ConditionBuilderFieldType,
  ConditionBuilderGroup,
  ConditionBuilderOperator,
  ConditionBuilderValidationIssue,
  ConditionBuilderValidationIssueCode,
  ConditionBuilderValue,
} from './condition-builder-model.js';

/** `<lr-select>`'s `value` widened to `string | string[]` when it gained `multiple`. Every select
 *  this component renders is single-select, so narrow at the boundary rather than threading a
 *  union through the condition model. */
function selectValue(el: LyraSelect): string {
  return Array.isArray(el.value) ? (el.value[0] ?? '') : el.value;
}

// An internal request to reconsider the current snapshot, distinct from a new value.
const reapplyLimits = Symbol('reapply limits');

export interface LyraConditionBuilderEventMap {
  /** Fired whenever `value` changes as a result of user interaction (picking a field/operator,
   *  editing a value, changing the combinator, or adding/removing a row or group) — never for a
   *  programmatic `value`/`fields` assignment. `detail.value` is the full current value. */
  'lr-input': CustomEvent<LyraEventDetailSnapshot<{ readonly value: ConditionBuilderValue }>>;
  /** Fired after a new condition row seeded with the first available field is appended, whether
   *  triggered by the button or a public `addCondition()` call. */
  'lr-add-condition': CustomEvent<LyraEventDetailSnapshot<{ readonly condition: ConditionBuilderCondition }>>;
  /** Fired after a condition row is removed. */
  'lr-remove-condition': CustomEvent<{ readonly conditionId: string }>;
}

/**
 * `<lr-condition-builder>` — a composable structured-condition builder for tabular/dashboard data: a
 * flat list of field/operator/value condition rows combined with one AND/OR combinator.
 *
 * Distinct from this package's `<lr-graph-query-builder>`: that component builds typed
 * relationship/path queries over a knowledge graph, a genuinely different data model from this
 * one's flat tabular field/operator/value conditions — they never share a file or a value type.
 *
 * A host supplies `fields` (the available columns, each with a `ConditionBuilderFieldType` that
 * determines its offered operators and value control) and `value` (a plain
 * `{ combinator, conditions }` object whose valid snapshots can be persisted or sent to a backend,
 * using the same shape convention as this package's `<lr-rubric-form>`/`<lr-filter-bar>`).
 * This component never mutates `fields`/`value` in place — inputs are clone-owned — and never calls
 * out to storage/network itself. It does advance its own copy of `value` on each edit and *then*
 * emits `lr-input` with the complete next state: the same "update, then emit; reassign to control"
 * round-trip `<lr-source-picker>`'s `selectedSourceIds` and `<lr-retrieval-search>`'s `filters`
 * establish. `lr-input` is not cancelable, so a host validating an edit reassigns `value` in its
 * handler rather than vetoing the change before it renders. Controlled condition payloads are
 * preserved when field metadata is absent, changes, or disagrees with an operator/value shape —
 * persisted data is never silently repaired. `validationIssues`, `invalidConditionIds`,
 * `checkValidity()`, and `reportValidity()` expose those disagreements instead. User-entered
 * numeric text is still parsed at the control boundary, where a non-finite result becomes unset.
 * Inputs are clone-owned, bounded readonly snapshots; blank field names, option values, and
 * condition ids are omitted, duplicates use their first valid record, unknown closed-vocabulary
 * values normalize to a safe fallback, and all event details are frozen.
 *
 * **9.0 migration:** this original component was renamed from `<lr-query-builder>` /
 * `LyraQueryBuilder` / `QueryBuilder*` to the condition-specific names above. No legacy tag, class,
 * type, or granular-path alias remains.
 *
 * Each row composes `<lr-select>` for the field and operator pickers, and a value control chosen
 * from the selected field's `type`: `<lr-input type="text">` (`string`), `<lr-number-input localized>` (`number`), `<lr-select>` with `True`/`False` options (`boolean`),
 * `<lr-date-input>` (`date`), `<lr-select>` (`enum`, `eq`/`neq`) or a multi-select
 * `<lr-combobox>` (`enum`, `in`/`notIn`). Date fields forward bounded `min`/`max` strings to
 * `<lr-date-input>`; number fields forward finite `min`/`max` and positive finite `step` values to
 * `<lr-number-input>`. A unary operator (`isEmpty`/`isNotEmpty`) renders no value control.
 * Every user edit emits one complete-model `lr-input`; the child controls' native value events,
 * prefixed value aliases and listbox lifecycle events stay inside the builder.
 * `<lr-icon-button>` removes a row; `<lr-button>` appends one.
 *
 * This is a composite query-definition control, not a single submittable form field — it
 * deliberately ships no `label`/`hint`/`errorText` chrome or native form association (the
 * `label`/`hint`/`error` triad those controls share doesn't fit a multi-row, multi-field
 * composite the way it fits one value). A host names the whole control via a plain `aria-label`
 * attribute, applied to the element that owns `role="group"`. The group exposes explicit
 * `aria-invalid="true"|"false"` from the live validation result; within a row, the control that
 * failed validation carries the invalid state and its error text (a `listitem` row cannot).
 *
 * @customElement lr-condition-builder
 * @event lr-input - `detail: { value }` — the full current value, after any user-driven change.
 * @event lr-add-condition - Frozen `detail: { condition }` — a row seeded with the first field was appended.
 * @event lr-remove-condition - `detail: { conditionId }` — a row was removed.
 * @csspart load-error - Notice that a part of the component could not be loaded; the next update tries again.
 * @csspart base - The outer wrapper.
 * @csspart combinator - The AND/OR combinator `lr-select`, rendered for 2+ conditions when no combinator is fixed.
 * @csspart conditions - The wrapper around the condition rows.
 * @csspart condition - One field/operator/value row.
 * @csspart field-select - A row's field `lr-select`.
 * @csspart operator-select - A row's operator `lr-select`.
 * @csspart value - A row's value control (whichever of `lr-input`/`lr-number-input`/`lr-select`/
 *   `lr-date-input`/`lr-combobox` applies, or an empty placeholder for a unary operator or an
 *   incomplete row).
 * @csspart remove-button - A row's remove `lr-icon-button`. Its hit-area floor comes from the
 *   shared `--lr-icon-button-*` tokens; to resize it, set `--lr-icon-button-size-scope` (or the
 *   application-wide `--lr-theme-icon-button-size`) on this element or an ancestor -- NOT
 *   `--lr-icon-button-size` itself, which every `LyraElement` re-declares on its own `:host` and
 *   so never reaches this composed child.
 * @csspart add-button - The "Add condition" `lr-button`.
 * @csspart actions - Wrapper around the add-condition and add-group buttons.
 * @csspart groups - Wrapper around nested condition groups at a given level.
 * @csspart group - One nested condition group (`role="group"`).
 * @csspart group-header - Header row of a nested group containing its combinator and remove control.
 * @csspart add-group-button - The "Add group" `lr-button`, rendered while below `maxDepth`.
 * @csspart remove-group-button - A nested group's remove `lr-icon-button`.
 * @csspart limit - The localized row-count note shown while `maxConditions` (200 when unset) or the limit of 50 groups is reached, or a notice that fields, operators, options or lists in the query were cut at their limit.
 * @csspart empty - The message shown when there are no fields, or no conditions yet.
 * @status stable
 * @since 9.0.0
 */
export class LyraConditionBuilder extends LyraElement<LyraConditionBuilderEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    contextMeterUsedOfTotal: LYRA_DEFAULT_contextMeterUsedOfTotal,
    queryBuilderAddCondition: LYRA_DEFAULT_queryBuilderAddCondition,
    queryBuilderAddGroup: LYRA_DEFAULT_queryBuilderAddGroup,
    queryBuilderBooleanFalse: LYRA_DEFAULT_queryBuilderBooleanFalse,
    queryBuilderBooleanTrue: LYRA_DEFAULT_queryBuilderBooleanTrue,
    queryBuilderCombinatorAnd: LYRA_DEFAULT_queryBuilderCombinatorAnd,
    queryBuilderCombinatorLabel: LYRA_DEFAULT_queryBuilderCombinatorLabel,
    queryBuilderCombinatorOr: LYRA_DEFAULT_queryBuilderCombinatorOr,
    queryBuilderConditionAdded: LYRA_DEFAULT_queryBuilderConditionAdded,
    queryBuilderConditionInvalid: LYRA_DEFAULT_queryBuilderConditionInvalid,
    queryBuilderConditionRemoved: LYRA_DEFAULT_queryBuilderConditionRemoved,
    queryBuilderEmpty: LYRA_DEFAULT_queryBuilderEmpty,
    queryBuilderFieldLabel: LYRA_DEFAULT_queryBuilderFieldLabel,
    queryBuilderFieldPlaceholder: LYRA_DEFAULT_queryBuilderFieldPlaceholder,
    queryBuilderGroupAdded: LYRA_DEFAULT_queryBuilderGroupAdded,
    queryBuilderGroupLabel: LYRA_DEFAULT_queryBuilderGroupLabel,
    queryBuilderGroupRemoved: LYRA_DEFAULT_queryBuilderGroupRemoved,
    queryBuilderLabel: LYRA_DEFAULT_queryBuilderLabel,
    queryBuilderNoFields: LYRA_DEFAULT_queryBuilderNoFields,
    queryBuilderOperatorAfter: LYRA_DEFAULT_queryBuilderOperatorAfter,
    queryBuilderOperatorBefore: LYRA_DEFAULT_queryBuilderOperatorBefore,
    queryBuilderOperatorContains: LYRA_DEFAULT_queryBuilderOperatorContains,
    queryBuilderOperatorEndsWith: LYRA_DEFAULT_queryBuilderOperatorEndsWith,
    queryBuilderOperatorEquals: LYRA_DEFAULT_queryBuilderOperatorEquals,
    queryBuilderOperatorGreaterThan: LYRA_DEFAULT_queryBuilderOperatorGreaterThan,
    queryBuilderOperatorGreaterThanOrEqual: LYRA_DEFAULT_queryBuilderOperatorGreaterThanOrEqual,
    queryBuilderOperatorIn: LYRA_DEFAULT_queryBuilderOperatorIn,
    queryBuilderOperatorIsEmpty: LYRA_DEFAULT_queryBuilderOperatorIsEmpty,
    queryBuilderOperatorIsNotEmpty: LYRA_DEFAULT_queryBuilderOperatorIsNotEmpty,
    queryBuilderOperatorLabel: LYRA_DEFAULT_queryBuilderOperatorLabel,
    queryBuilderOperatorLessThan: LYRA_DEFAULT_queryBuilderOperatorLessThan,
    queryBuilderOperatorLessThanOrEqual: LYRA_DEFAULT_queryBuilderOperatorLessThanOrEqual,
    queryBuilderOperatorNotEquals: LYRA_DEFAULT_queryBuilderOperatorNotEquals,
    queryBuilderOperatorNotIn: LYRA_DEFAULT_queryBuilderOperatorNotIn,
    queryBuilderOperatorOnOrAfter: LYRA_DEFAULT_queryBuilderOperatorOnOrAfter,
    queryBuilderOperatorOnOrBefore: LYRA_DEFAULT_queryBuilderOperatorOnOrBefore,
    queryBuilderOperatorPlaceholder: LYRA_DEFAULT_queryBuilderOperatorPlaceholder,
    queryBuilderOperatorStartsWith: LYRA_DEFAULT_queryBuilderOperatorStartsWith,
    queryBuilderRemoveCondition: LYRA_DEFAULT_queryBuilderRemoveCondition,
    queryBuilderRemoveGroup: LYRA_DEFAULT_queryBuilderRemoveGroup,
    queryBuilderRowControlName: LYRA_DEFAULT_queryBuilderRowControlName,
    queryBuilderValueLabel: LYRA_DEFAULT_queryBuilderValueLabel,
    queryBuilderValuePlaceholder: LYRA_DEFAULT_queryBuilderValuePlaceholder,
    treeLimit: LYRA_DEFAULT_treeLimit,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, missingNoticeStyles, styles];
  protected static override collectionSupport = eventCollectionSupport;
  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-input',
    'lr-add-condition',
  ]);
  /** `value` is already the bounded, deeply frozen model; a generic copy has lower limits than a full one. */
  protected static override readonly identityEventDetailProperties = Object.freeze({
    'lr-input': Object.freeze(['value']),
  });

  static override properties = {
    fixedCombinator: { attribute: 'fixed-combinator', noAccessor: true },
    maxConditions: { attribute: 'max-conditions', converter: blankNumberConverter(undefined), noAccessor: true },
    maxDepth: { attribute: 'max-depth', converter: blankNumberConverter(DEFAULT_MAX_DEPTH), noAccessor: true },
    fields: { attribute: false, noAccessor: true },
    value: { attribute: false, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
  };

  private readonly fieldsSnapshot = new SnapshotProperty(EMPTY_FIELDS, normalizeFields);
  private readonly valueCuts: ConditionBuilderCuts = { lists: new WeakMap(), omittedGroups: new WeakMap() };
  private readonly valueSnapshot = new SnapshotProperty(EMPTY_VALUE, (input, cut) => {
    const carryCuts = input === reapplyLimits;
    const source = carryCuts ? this.assignedValue ?? this._value : input;
    return normalizeConditionBuilderValue(source, this.conditionLimit, this.fixedCombinator, this._maxDepth, {
      cut, cuts: this.valueCuts, carryCuts,
    });
  });
  private _fixedCombinator?: ConditionBuilderCombinator;
  private _maxConditions?: number;
  private _maxDepth: number = DEFAULT_MAX_DEPTH;
  /** Bounded copy of the input until all bindings in this update have arrived. */
  private assignedValue?: ConditionBuilderValue;

  /** Applies changed limits to the value assigned in this turn, or to the current one. */
  private applyLimits(): void {
    this.valueSnapshot.assign(this, 'value', reapplyLimits);
  }

  /** Fixes the query combinator to `and` or `or` and hides the combinator control. A change forgets
   *  the remembered `value` source, so reassigning the same record is normalized again. */
  get fixedCombinator(): ConditionBuilderCombinator | undefined { return this._fixedCombinator; }
  set fixedCombinator(value: ConditionBuilderCombinator | undefined) {
    const previous = this._fixedCombinator;
    const next = value === 'and' || value === 'or' ? value : undefined;
    this._fixedCombinator = next;
    if (next !== previous) {
      this.valueSnapshot.forgetSource();
      if (next || this.assignedValue) this.applyLimits();
    }
    this.requestUpdate('fixedCombinator', previous);
  }

  /** Maximum admitted conditions across the whole builder, from zero to the 200-row safety ceiling.
   *  A change forgets the remembered `value` source, so reassigning the same record is normalized again. */
  get maxConditions(): number | undefined { return this._maxConditions; }
  set maxConditions(value: number | undefined) {
    const previous = this._maxConditions;
    const next = typeof value === 'number' && Number.isFinite(value) && value >= 0
      ? finiteCount(value, MAX_CONDITIONS, MAX_CONDITIONS) : undefined;
    this._maxConditions = next;
    if (next !== previous) {
      this.valueSnapshot.forgetSource();
      const limit = this.assignedValue ? Math.min(previous ?? MAX_CONDITIONS, this.conditionLimit) : this.conditionLimit;
      const reconsiderCut = this.valueSnapshot.cutAt && this.conditionLimit < (previous ?? MAX_CONDITIONS);
      if (reconsiderCut || exceedsConditionLimit(this.assignedValue ?? this._value, limit, this._maxDepth)) this.applyLimits();
    }
    this.requestUpdate('maxConditions', previous);
  }

  /** Maximum nested group depth, bounded from `0` (flat conditions only) to `6`. Defaults to `0`.
   *  A change forgets the remembered `value` source and drops groups deeper than the new bound.
   * @default 0 */
  get maxDepth(): number { return this._maxDepth; }
  set maxDepth(value: number) {
    const previous = this._maxDepth;
    const next = finiteInteger(value, DEFAULT_MAX_DEPTH, 0, MAX_ALLOWED_DEPTH);
    this._maxDepth = next;
    if (next !== previous) {
      this.valueSnapshot.forgetSource();
      const depth = this.assignedValue ? Math.min(previous, next) : next;
      const reconsiderCut = this.valueSnapshot.cutAt && next < previous;
      if (reconsiderCut || groupTreeExceedsDepth(this.assignedValue ?? this._value, depth, this.valueCuts)) this.applyLimits();
    }
    this.requestUpdate('maxDepth', previous);
  }

  private get conditionLimit(): number { return this._maxConditions ?? MAX_CONDITIONS; }

  /** Why Add is disabled: the reached condition or, before that, group limit; empty below both. */
  private limitText(): string {
    const conditions = countTreeConditions(this._value);
    const [used, total] = conditions >= this.conditionLimit
      ? [conditions, this.conditionLimit] : [countTreeGroups(this._value), MAX_GROUPS];
    return used < total ? '' : this.localize('contextMeterUsedOfTotal', undefined, {
      used: this.formatLocaleNumber(used), total: this.formatLocaleNumber(total),
    });
  }
  private _disabled = false;
  private pendingFocusAdd?: { readonly retains: () => boolean; readonly groupId: string | null };
  /** A focused builder control that the current update may disable or remove. */
  private focusHandoff?: {
    readonly part: string | null;
    readonly control: Element;
    readonly rowId: string | null;
    readonly groupId: string | null;
    readonly retains: () => boolean;
  };

  private get _fields(): readonly ConditionBuilderField[] {
    return this.fieldsSnapshot.read();
  }

  /** Frozen snapshot of at most 200 fields, 500 options/operators per field, bounded strings, and
   * finite type-specific number constraints. Reassign after changing it. */
  get fields(): readonly ConditionBuilderField[] {
    return this._fields;
  }
  set fields(next: readonly ConditionBuilderField[]) {
    this.fieldsSnapshot.assign(this, 'fields', next);
  }

  private get _value(): ConditionBuilderValue {
    return this.valueSnapshot.read();
  }

  /** The current query: one combinator plus a flat list of conditions. Controlled — assigning
   *  this directly never emits `lr-input` (that only fires for a user-driven change); see the
   *  class doc's form-association note for why this stays a plain property, not a form value.
   *  Assignment preserves retained operator/value payloads even when they disagree with the current
   *  field metadata; inspect `validationIssues` rather than expecting silent repair. It freezes at
   *  most 200 conditions and 500 entries in each array-valued condition; reassign to update. */
  get value(): ConditionBuilderValue {
    return this._value;
  }
  set value(next: ConditionBuilderValue) {
    if (!this.valueSnapshot.assign(this, 'value', next)) return;
    const published = this._value;
    const whole = normalizeConditionBuilderValue(next, MAX_CONDITIONS, undefined, MAX_ALLOWED_DEPTH, {
      keepSlots: true, cuts: this.valueCuts,
    });
    if (published === this._value) this.assignedValue = whole;
  }

  /** Disables every editing control and blocks add, remove and edit actions. Reflects to the `disabled` attribute. */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this.requestUpdate('disabled', old);
  }

  private operatorsFor(field: ConditionBuilderField | undefined): readonly ConditionBuilderOperator[] {
    if (!field) return [];
    return field.operators && field.operators.length > 0 ? field.operators : defaultOperatorsForType(field.type);
  }

  private fieldsMapMemo?: {
    source: readonly ConditionBuilderField[];
    byName: ReadonlyMap<string, ConditionBuilderField>;
  };
  private validationIssuesMemo?: {
    fields: readonly ConditionBuilderField[];
    value: ConditionBuilderValue;
    issues: readonly ConditionBuilderValidationIssue[];
  };

  private fieldByName(name: string): ConditionBuilderField | undefined {
    if (this.fieldsMapMemo?.source !== this._fields) {
      const byName = new Map<string, ConditionBuilderField>();
      for (const candidate of this._fields) {
        if (!byName.has(candidate.name)) byName.set(candidate.name, candidate);
      }
      this.fieldsMapMemo = { source: this._fields, byName };
    }
    return this.fieldsMapMemo.byName.get(name);
  }

  private validationIssueFor(condition: ConditionBuilderCondition): ConditionBuilderValidationIssueCode | undefined {
    if (condition.field === '' && condition.operator === '' && condition.value === undefined) return undefined;
    const field = this.fieldByName(condition.field);
    if (!field) return 'field-unavailable';
    if (condition.operator === '') return condition.value === undefined ? undefined : 'operator-arity';
    if (!this.operatorsFor(field).includes(condition.operator)) return 'operator-not-allowed';

    if (isUnaryOperator(condition.operator)) {
      return condition.value === undefined ? undefined : 'operator-arity';
    }
    if (isMultiOperator(condition.operator)) {
      return Array.isArray(condition.value) ? undefined : 'operator-arity';
    }
    if (Array.isArray(condition.value)) return 'operator-arity';
    if (condition.value === undefined) return undefined;

    switch (field.type) {
      case 'number':
        return typeof condition.value === 'number' && Number.isFinite(condition.value)
          ? undefined
          : 'value-type';
      case 'boolean':
        return typeof condition.value === 'boolean' ? undefined : 'value-type';
      case 'string':
      case 'date':
      case 'enum':
        return typeof condition.value === 'string' ? undefined : 'value-type';
    }
  }

  /** Live, frozen validation results for controlled conditions that disagree with the current
   * field/operator/arity/type vocabulary. Reading this never mutates `value`. */
  get validationIssues(): readonly ConditionBuilderValidationIssue[] {
    const memo = this.validationIssuesMemo;
    if (memo && memo.fields === this._fields && memo.value === this._value) {
      return memo.issues;
    }
    const issues: ConditionBuilderValidationIssue[] = [];
    walkTreeConditions(this._value, (condition) => {
      const code = this.validationIssueFor(condition);
      if (code) issues.push(Object.freeze({ conditionId: condition.id, code }));
    });
    const frozen = Object.freeze(issues);
    this.validationIssuesMemo = { fields: this._fields, value: this._value, issues: frozen };
    return frozen;
  }

  /** Condition ids currently represented in `validationIssues`, in model order. */
  get invalidConditionIds(): readonly string[] {
    return Object.freeze(this.validationIssues.map((issue) => issue.conditionId));
  }

  /** Whether every retained controlled condition agrees with the current field metadata. */
  checkValidity(): boolean {
    return this.validationIssues.length === 0;
  }

  /** Reports current validity without rewriting controlled data. When invalid, focuses the first
   * affected field/operator/value control so a caller's Apply action has a useful recovery target. */
  reportValidity(): boolean {
    const issue = this.validationIssues[0];
    if (!issue) return true;
    const row = this.conditionElement(issue.conditionId);
    const part = issue.code === 'field-unavailable'
      ? 'field-select'
      : issue.code === 'operator-not-allowed'
        ? 'operator-select'
        : 'value';
    let target = row?.querySelector<HTMLElement>(`[part="${part}"]`);
    if (!target || target.matches('span')) {
      target = row?.querySelector<HTMLElement>('[part="operator-select"]');
    }
    target?.focus();
    return false;
  }

  private operatorLabel(op: ConditionBuilderOperator, type: ConditionBuilderFieldType | undefined): string {
    switch (op) {
      case 'eq':
        return this.localize('queryBuilderOperatorEquals');
      case 'neq':
        return this.localize('queryBuilderOperatorNotEquals');
      case 'gt':
        return type === 'date' ? this.localize('queryBuilderOperatorAfter') : this.localize('queryBuilderOperatorGreaterThan');
      case 'gte':
        return type === 'date' ? this.localize('queryBuilderOperatorOnOrAfter') : this.localize('queryBuilderOperatorGreaterThanOrEqual');
      case 'lt':
        return type === 'date' ? this.localize('queryBuilderOperatorBefore') : this.localize('queryBuilderOperatorLessThan');
      case 'lte':
        return type === 'date' ? this.localize('queryBuilderOperatorOnOrBefore') : this.localize('queryBuilderOperatorLessThanOrEqual');
      case 'contains':
        return this.localize('queryBuilderOperatorContains');
      case 'startsWith':
        return this.localize('queryBuilderOperatorStartsWith');
      case 'endsWith':
        return this.localize('queryBuilderOperatorEndsWith');
      case 'in':
        return this.localize('queryBuilderOperatorIn');
      case 'notIn':
        return this.localize('queryBuilderOperatorNotIn');
      case 'isEmpty':
        return this.localize('queryBuilderOperatorIsEmpty');
      case 'isNotEmpty':
        return this.localize('queryBuilderOperatorIsNotEmpty');
    }
  }

  /** The value a condition should reset to whenever its `field` or `operator` changes -- always
   *  a fresh, type-appropriate default rather than attempting to carry over a value that may no
   *  longer match the new field's type or the new operator's arity. */
  private defaultValueFor(fieldName: string, operator: ConditionBuilderOperator | ''): ConditionBuilderCondition['value'] {
    if (operator === '' || isUnaryOperator(operator)) return undefined;
    if (isMultiOperator(operator)) return [];
    const field = this.fieldByName(fieldName);
    if (field?.type === 'number' || field?.type === 'boolean') return undefined;
    return '';
  }

  private commit(next: ConditionBuilderValue): void {
    this.assignedValue = undefined;
    this.valueSnapshot.assign(this, 'value', next);
    this.emit('lr-input', Object.freeze({ value: this._value }));
  }

  /** An id no row or group of the current tree has. A restored model can hold ids an earlier page generated. */
  private freshId(prefix: string, taken: (node: ConditionBuilderValue, id: string) => boolean): string {
    let id: string;
    do id = nextId(prefix); while (taken(this._value, id));
    return id;
  }

  /** Appends a new condition seeded with the first available field to the root or the specified
   *  nested group. The operator remains empty until the user chooses the intended comparison. Does
   *  nothing while disabled, when no field exists, when `groupId` is unknown, or once
   *  `maxConditions` (at most 200) total rows exist. */
  addCondition(groupId?: string): void {
    const firstField = this._fields[0];
    if (this.disabled || !firstField || countTreeConditions(this._value) >= this.conditionLimit) return;
    if (groupId !== undefined && !hasGroupById(this._value, groupId)) return;
    const condition: ConditionBuilderCondition = Object.freeze({
      id: this.freshId('query-condition', hasConditionById),
      field: firstField.name,
      operator: '',
    });
    this.commit(appendConditionToTree(this._value, condition, groupId));
    if (!this.isConnected || !hasConditionById(this._value, condition.id)) return;
    this.emit('lr-add-condition', Object.freeze({ condition }));
    this.announcements.announcePolite(this.localize('queryBuilderConditionAdded', undefined, {
      index: this.formatLocaleNumber(countTreeConditions(this._value)),
    }));
  }

  /** Appends a bounded nested condition group seeded with one initial condition at the root or
   *  inside `parentGroupId`. Does nothing while disabled, when no fields exist, when `maxDepth`
   *  would be exceeded, or once the condition/group limit is reached. */
  addGroup(parentGroupId?: string): void {
    const firstField = this._fields[0];
    if (this.disabled || !firstField || this._maxDepth <= 0) return;
    if (countTreeConditions(this._value) >= this.conditionLimit || countTreeGroups(this._value) >= MAX_GROUPS) return;
    const parentDepth = parentGroupId === undefined ? 0 : findGroupDepth(this._value, parentGroupId);
    if (parentDepth < 0 || parentDepth >= this._maxDepth) return;
    const condition: ConditionBuilderCondition = Object.freeze({
      id: this.freshId('query-condition', hasConditionById),
      field: firstField.name,
      operator: '',
    });
    const group: ConditionBuilderGroup = Object.freeze({
      id: this.freshId('query-group', hasGroupById),
      combinator: this.fixedCombinator ?? 'and',
      conditions: Object.freeze([condition]),
    });
    this.commit(appendGroupToTree(this._value, group, parentGroupId));
    if (!this.isConnected || !hasGroupById(this._value, group.id)) return;
    this.announcements.announcePolite(this.localize('queryBuilderGroupAdded'));
  }

  /** Removes the nested condition group with the given `groupId`, if present. */
  removeGroup(groupId: string): void {
    if (this.disabled || !hasGroupById(this._value, groupId)) return;
    const groupEl = this.groupElement(groupId);
    const active = shadowFocusTarget(this);
    const hadGroupFocus = Boolean(groupEl && active && groupEl.contains(active));
    const continuity = hadGroupFocus ? captureFocusContinuity(this) : undefined;
    const parentGroupId = findGroupParentGroupId(this._value, groupId) ?? null;
    this.commit(removeGroupFromTree(this._value, groupId));
    if (!this.isConnected || hasGroupById(this._value, groupId)) return;
    if (continuity) this.pendingFocusAdd = { retains: continuity, groupId: parentGroupId };
    this.announcements.announcePolite(this.localize('queryBuilderGroupRemoved'));
  }

  private queryByDataId(part: 'condition' | 'group', id: string): HTMLElement | null {
    const root = this.shadowRoot;
    if (!root) return null;
    const attr = part === 'group' ? 'data-group-id' : 'data-id';
    const ownerCss = this.ownerDocument.defaultView?.CSS;
    if (typeof ownerCss?.escape === 'function') {
      try {
        const candidate = root.querySelector<HTMLElement>(
          `[part="${part}"][${attr}="${ownerCss.escape(id)}"]`,
        );
        if (candidate?.getAttribute(attr) === id) return candidate;
      } catch {
        // A partial DOM can expose CSS.escape while rejecting selector construction.
      }
    }
    return (
      Array.from(root.querySelectorAll<HTMLElement>(`[part="${part}"][${attr}]`)).find(
        (candidate) => candidate.getAttribute(attr) === id,
      ) ?? null
    );
  }

  private conditionElement(id: string): HTMLElement | null {
    return this.queryByDataId('condition', id);
  }

  private groupElement(id: string): HTMLElement | null {
    return this.queryByDataId('group', id);
  }

  /** Removes the condition row with the given `id`, if present at root or in any nested group. */
  removeCondition(id: string): void {
    if (this.disabled) return;
    const parentGroupId = findConditionParentGroupId(this._value, id);
    if (parentGroupId === undefined) return;
    const row = this.conditionElement(id);
    const active = shadowFocusTarget(this);
    const hadRowFocus = Boolean(row && active && row.contains(active));
    const continuity = hadRowFocus ? captureFocusContinuity(this) : undefined;
    this.commit(removeConditionFromTree(this._value, id));
    if (!this.isConnected || hasConditionById(this._value, id)) return;
    if (continuity) this.pendingFocusAdd = { retains: continuity, groupId: parentGroupId };
    this.emit('lr-remove-condition', Object.freeze({ conditionId: id }));
    this.announcements.announcePolite(this.localize('queryBuilderConditionRemoved', undefined, {
      count: this.formatLocaleNumber(countTreeConditions(this._value)),
    }));
  }

  private setCombinator(combinator: ConditionBuilderCombinator, groupId?: string): void {
    if (this.disabled || this.fixedCombinator) return;
    if (groupId === undefined) {
      if (combinator === this._value.combinator) return;
      this.commit({ ...this._value, combinator });
      return;
    }
    this.commit(updateTreeCombinator(this._value, combinator, groupId));
  }

  private setConditionField(id: string, field: string): void {
    if (this.disabled) return;
    this.commit(updateConditionInTree(this._value, id, (c) => ({ id: c.id, field, operator: '' as const, value: undefined })));
  }

  private setConditionOperator(id: string, operator: ConditionBuilderOperator | ''): void {
    if (this.disabled) return;
    this.commit(updateConditionInTree(this._value, id, (c) => ({ ...c, operator, value: this.defaultValueFor(c.field, operator) })));
  }

  private setConditionValue(id: string, value: ConditionBuilderCondition['value']): void {
    if (this.disabled) return;
    this.commit(updateConditionInTree(this._value, id, (c) => ({ ...c, value })));
  }

  private consumeChildEvent(event: Event, action: () => void): void {
    event.stopPropagation();
    action();
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, [
      ...BUILDER_CHILD_EVENTS,
      ...BUILDER_CHILD_FOCUS_EVENTS,
      ...OWNED_CONTROL_EVENTS,
    ]);
    return root;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.assignedValue = undefined;
    const active = shadowFocusTarget(this);
    this.focusHandoff = active
      ? {
          part: active.getAttribute('part'),
          control: active,
          rowId: active.closest('[part="condition"]')?.getAttribute('data-id') ?? null,
          groupId: active.closest('[part="group"]')?.getAttribute('data-group-id') ?? null,
          retains: captureFocusContinuity(this),
        }
      : undefined;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const limit = this.limitText();
    this.announcements.transition('condition-limit', limit ? 'limited' : 'ready', limit, 'polite', true);
    ensureLazyChildren(this, 'condition-builder', true);
    const pendingFocus = this.pendingFocusAdd;
    this.pendingFocusAdd = undefined;
    if (!this.disabled && pendingFocus?.retains()) {
      this.focusHandoff = undefined;
      const scope = pendingFocus.groupId ? this.groupElement(pendingFocus.groupId) : null;
      const scopeAdd = scope
        ? Array.from(scope.querySelectorAll<HTMLElement>('[part="add-button"]:not([disabled])')).find(
            (button) => button.closest('[part="group"]') === scope,
          )
        : Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[part="add-button"]:not([disabled])')).find(
            (button) => !button.closest('[part="group"]'),
          );
      (
        scopeAdd ??
        this.renderRoot.querySelector<HTMLElement>('[part="add-button"]:not([disabled])') ??
        this.renderRoot.querySelector<HTMLElement>('[part="field-select"]:not([disabled])')
      )?.focus();
    }
    this.handOffUnavailableFocus();
  }

  /** Keeps keyboard focus in the builder when the focused control disconnects or becomes disabled. */
  private handOffUnavailableFocus(): void {
    const handoff = this.focusHandoff;
    this.focusHandoff = undefined;
    if (!handoff || this.disabled || !handoff.retains()) return;
    const { control, part, rowId, groupId } = handoff;
    if (control.isConnected && !(control as Element & { disabled?: boolean }).disabled && !control.hasAttribute('disabled')) return;
    const row = rowId ? this.conditionElement(rowId) : null;
    const rowTarget = row
      ? (row.querySelector<HTMLElement>('[part="operator-select"]:not([disabled])') ??
         row.querySelector<HTMLElement>('[part="field-select"]:not([disabled])'))
      : null;
    const groupEl = groupId ? this.groupElement(groupId) : null;
    const fields = (groupEl ?? this.renderRoot).querySelectorAll<HTMLElement>('[part="field-select"]:not([disabled])');
    const allFields = this.renderRoot.querySelectorAll<HTMLElement>('[part="field-select"]:not([disabled])');
    const target = rowTarget ??
      (part === 'combinator' ? (fields[0] ?? allFields[0]) : (fields[fields.length - 1] ?? allFields[allFields.length - 1])) ??
      this.renderRoot.querySelector<HTMLElement>('[part="add-button"]:not([disabled])');
    target?.focus();
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  private renderCombinator(combinator: ConditionBuilderCombinator, groupId?: string): TemplateResult {
    return html`
      <lr-select
        .strings=${this.strings}
        part="combinator"
        size="s"
        aria-label=${this.localize('queryBuilderCombinatorLabel')}
        .value=${live(combinator)}
        ?disabled=${this.disabled}
        @change=${(event: Event) =>
          this.consumeChildEvent(event, () =>
            this.setCombinator(selectValue(event.target as LyraSelect) as ConditionBuilderCombinator, groupId),
          )}
      >
        <lr-option value="and">${this.localize('queryBuilderCombinatorAnd')}</lr-option>
        <lr-option value="or">${this.localize('queryBuilderCombinatorOr')}</lr-option>
      </lr-select>
    `;
  }

  private issueText(index: number): string {
    return this.localize('queryBuilderConditionInvalid', undefined, { index: this.formatLocaleNumber(index + 1) });
  }

  private rowControlName(name: string, index: number): string {
    return this.localize('queryBuilderRowControlName', undefined, {
      name,
      index: this.formatLocaleNumber(index + 1),
    });
  }

  private renderValueControl(
    condition: ConditionBuilderCondition,
    field: ConditionBuilderField | undefined,
    index: number,
    validationCode?: ConditionBuilderValidationIssueCode,
  ): TemplateResult {
    if (!field || condition.operator === '' || isUnaryOperator(condition.operator)) {
      return html`<span part="value" class="value-placeholder" aria-hidden="true"></span>`;
    }
    const valueLabel = this.rowControlName(this.localize('queryBuilderValueLabel'), index);
    const valueError = validationCode === 'value-type' || validationCode === 'operator-arity' ? this.issueText(index) : nothing;
    if (isMultiOperator(condition.operator)) {
      const selected = Array.isArray(condition.value) ? condition.value : [];
      return html`
        <lr-combobox
          .strings=${this.strings}
          part="value"
          size="s"
          multiple
          aria-label=${valueLabel}
          error-text=${valueError}
          .value=${selected}
          ?disabled=${this.disabled}
          @change=${(event: Event) =>
            this.consumeChildEvent(event, () =>
              this.setConditionValue(condition.id, (event.target as LyraCombobox).value as string[]),
            )}
        >
          ${(field.options ?? []).map((o) => html`<lr-option value=${o.value}>${o.label ?? o.value}</lr-option>`)}
        </lr-combobox>
      `;
    }
    if (field.type === 'boolean') {
      const current = condition.value === true ? 'true' : condition.value === false ? 'false' : '';
      return html`
        <lr-select
          .strings=${this.strings}
          part="value"
          size="s"
          aria-label=${valueLabel}
          error-text=${valueError}
          placeholder=${this.localize('queryBuilderValuePlaceholder')}
          .value=${live(current)}
          ?disabled=${this.disabled}
          @change=${(event: Event) =>
            this.consumeChildEvent(event, () =>
              this.setConditionValue(condition.id, selectValue(event.target as LyraSelect) === 'true'),
            )}
        >
          <lr-option value="true">${this.localize('queryBuilderBooleanTrue')}</lr-option>
          <lr-option value="false">${this.localize('queryBuilderBooleanFalse')}</lr-option>
        </lr-select>
      `;
    }
    if (field.type === 'date') {
      const current = typeof condition.value === 'string' ? condition.value : '';
      return html`
        <lr-date-input
          .strings=${this.strings}
          part="value"
          size="s"
          aria-label=${valueLabel}
          error-text=${valueError}
          .value=${live(current)}
          .min=${typeof field.min === 'string' ? field.min : ''}
          .max=${typeof field.max === 'string' ? field.max : ''}
          ?disabled=${this.disabled}
          @change=${(event: Event) =>
            this.consumeChildEvent(event, () =>
              this.setConditionValue(condition.id, (event.target as LyraDateInput).value),
            )}
        ></lr-date-input>
      `;
    }
    if (field.type === 'enum') {
      const current = typeof condition.value === 'string' ? condition.value : '';
      return html`
        <lr-select
          .strings=${this.strings}
          part="value"
          size="s"
          aria-label=${valueLabel}
          error-text=${valueError}
          placeholder=${this.localize('queryBuilderValuePlaceholder')}
          .value=${live(current)}
          ?disabled=${this.disabled}
          @change=${(event: Event) =>
            this.consumeChildEvent(event, () =>
              this.setConditionValue(condition.id, selectValue(event.target as LyraSelect)),
            )}
        >
          ${(field.options ?? []).map((o) => html`<lr-option value=${o.value}>${o.label ?? o.value}</lr-option>`)}
        </lr-select>
      `;
    }
    if (field.type === 'number') {
      // A retained non-finite number is reported as a value-type issue, never shown as 'NaN' text.
      const current = typeof condition.value === 'number' && Number.isFinite(condition.value) ? String(condition.value) : '';
      return html`
        <lr-number-input localized without-steppers inputmode="decimal"
          .strings=${this.strings}
          part="value"
          size="s"
          aria-label=${valueLabel}
          error-text=${valueError}
          ${ref(element => {
            if (!element) return;
            const input = element as LyraInput;
            // Keep the user's localized draft whenever it already represents this model value.
            if (input.value !== current && !(input.value && current && Number(input.value) === Number(current))) {
              input.value = current;
            }
          })}
          .min=${typeof field.min === 'number' ? field.min : undefined}
          .max=${typeof field.max === 'number' ? field.max : undefined}
          .step=${field.step}
          ?disabled=${this.disabled}
          @lr-input=${(event: Event) =>
            this.consumeChildEvent(event, () => {
              const raw = (event.target as LyraInput).value;
              const parsed = raw === '' ? undefined : Number(raw);
              this.setConditionValue(
                condition.id,
                parsed !== undefined && !Number.isFinite(parsed) ? undefined : parsed,
              );
            })}
        ></lr-number-input>
      `;
    }
    const current = typeof condition.value === 'string' ? condition.value : '';
    return html`
      <lr-input
        .strings=${this.strings}
        part="value"
        type="text"
        size="s"
        placeholder=${field.placeholder ?? ''}
        aria-label=${valueLabel}
          error-text=${valueError}
        .value=${live(current)}
        ?disabled=${this.disabled}
        @lr-input=${(event: Event) =>
          this.consumeChildEvent(event, () =>
            this.setConditionValue(condition.id, (event.target as LyraInput).value),
          )}
      ></lr-input>
    `;
  }

  private renderCondition(
    condition: ConditionBuilderCondition,
    index: number,
    validationCode: ConditionBuilderValidationIssueCode | undefined,
  ): TemplateResult {
    const field = this.fieldByName(condition.field);
    const operators = this.operatorsFor(field);
    return html`
      <div
        part="condition"
        role="listitem"
        data-id=${condition.id}
        data-validation-code=${validationCode ?? nothing}
      >
        <lr-select
          .strings=${this.strings}
          part="field-select"
          size="s"
          aria-label=${this.rowControlName(this.localize('queryBuilderFieldLabel'), index)}
          error-text=${validationCode === 'field-unavailable' ? this.issueText(index) : nothing}
          placeholder=${this.localize('queryBuilderFieldPlaceholder')}
          .value=${live(condition.field)}
          ?disabled=${this.disabled}
          @change=${(event: Event) =>
            this.consumeChildEvent(event, () =>
              this.setConditionField(condition.id, selectValue(event.target as LyraSelect)),
            )}
        >
          ${this._fields.map((f) => html`<lr-option value=${f.name}>${f.label ?? f.name}</lr-option>`)}
        </lr-select>

        <lr-select
          .strings=${this.strings}
          part="operator-select"
          size="s"
          aria-label=${this.rowControlName(this.localize('queryBuilderOperatorLabel'), index)}
          error-text=${validationCode === 'operator-not-allowed' ||
            (validationCode === 'operator-arity' && (condition.operator === '' || isUnaryOperator(condition.operator)))
            ? this.issueText(index) : nothing}
          placeholder=${this.localize('queryBuilderOperatorPlaceholder')}
          .value=${live(condition.operator)}
          ?disabled=${this.disabled || !field}
          @change=${(event: Event) =>
            this.consumeChildEvent(event, () =>
              this.setConditionOperator(condition.id, selectValue(event.target as LyraSelect) as ConditionBuilderOperator),
            )}
        >
          ${operators.map((op) => html`<lr-option value=${op}>${this.operatorLabel(op, field?.type)}</lr-option>`)}
        </lr-select>

        ${this.renderValueControl(condition, field, index, validationCode)}

        <lr-icon-button
          .strings=${this.strings}
          part="remove-button"
          aria-label=${this.localize('queryBuilderRemoveCondition', undefined, { index: this.formatLocaleNumber(index + 1) })}
          ?disabled=${this.disabled}
          @click=${(event: Event) => this.consumeChildEvent(event, () => this.removeCondition(condition.id))}
        >${trashIcon()}</lr-icon-button>
      </div>
    `;
  }

  private readonly announcements = new AnnouncementSinkController(this, { eager: ['polite'] });

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.announcements.adopted();
  }

  private renderGroup(
    group: ConditionBuilderGroup,
    depth: number,
    issueById: ReadonlyMap<string, ConditionBuilderValidationIssueCode>,
    indexById: ReadonlyMap<string, number>,
    totalConditions: number,
    totalGroups: number,
  ): TemplateResult {
    const atConditionLimit = totalConditions >= this.conditionLimit;
    const nestedGroups = group.groups ?? [];
    return html`
      <div
        part="group"
        role="group"
        aria-label=${this.localize('queryBuilderGroupLabel')}
        data-group-id=${group.id}
        data-depth=${depth}
      >
        <div part="group-header">
          ${!this.fixedCombinator ? this.renderCombinator(group.combinator, group.id) : nothing}
          <lr-icon-button
            .strings=${this.strings}
            part="remove-group-button"
            aria-label=${this.localize('queryBuilderRemoveGroup')}
            ?disabled=${this.disabled}
            @click=${(event: Event) => this.consumeChildEvent(event, () => this.removeGroup(group.id))}
          >${trashIcon()}</lr-icon-button>
        </div>
        ${group.conditions.length === 0 && nestedGroups.length === 0
          ? html`<p part="empty">${this.localize('queryBuilderEmpty')}</p>`
          : nothing}
        ${group.conditions.length > 0
          ? html`
              <div part="conditions" role="list">
                ${repeat(group.conditions, (condition) => condition.id, (condition) =>
                  this.renderCondition(condition, indexById.get(condition.id)!, issueById.get(condition.id)))}
              </div>
            `
          : nothing}
        ${nestedGroups.length > 0
          ? html`
              <div part="groups">
                ${repeat(nestedGroups, (child) => child.id, (child) =>
                  this.renderGroup(child, depth + 1, issueById, indexById, totalConditions, totalGroups))}
              </div>
            `
          : nothing}
        <div part="actions">
          <lr-button
            .strings=${this.strings}
            part="add-button"
            appearance="outlined"
            size="s"
            ?disabled=${this.disabled || atConditionLimit}
            @click=${(event: Event) => this.consumeChildEvent(event, () => this.addCondition(group.id))}
          >
            ${this.localize('queryBuilderAddCondition')}
          </lr-button>
          ${depth < this._maxDepth
            ? html`
                <lr-button
                  .strings=${this.strings}
                  part="add-group-button"
                  appearance="outlined"
                  size="s"
                  ?disabled=${this.disabled || atConditionLimit || totalGroups >= MAX_GROUPS}
                  @click=${(event: Event) => this.consumeChildEvent(event, () => this.addGroup(group.id))}
                >
                  ${this.localize('queryBuilderAddGroup')}
                </lr-button>
              `
            : nothing}
        </div>
      </div>
    `;
  }

  override render(): TemplateResult {
    const hasFields = this._fields.length > 0;
    const value = this._value;
    const validationIssues = this.validationIssues;
    const issueById = new Map(validationIssues.map((issue) => [issue.conditionId, issue.code]));
    const indexById = new Map<string, number>();
    const fieldLimits = limitsForFields(this._fields);
    const counts = new Set(fieldLimits?.offered);
    const totalConditions = walkTreeConditions(value, (condition, index) => {
      indexById.set(condition.id, index);
      const cut = fieldLimits?.conditional.get(condition.field);
      if (cut && usesOptions(cut.type, condition.operator)) counts.add(cut.count);
    });
    const totalGroups = countTreeGroups(value);
    const rootGroups = value.groups ?? [];
    const rootBranchCount = value.conditions.length + rootGroups.length;
    const atConditionLimit = totalConditions >= this.conditionLimit;
    const limit = this.limitText();
    return html`
      <div
        part="base"
        role="group"
        aria-label=${hostAriaLabel(this) ?? this.localize('queryBuilderLabel')}
        aria-invalid=${validationIssues.length > 0 ? 'true' : 'false'}
      >
        ${renderMissingNotice(this)}${!hasFields
          ? html`<p part="empty">${this.localize('queryBuilderNoFields')}</p>${renderItemLimit(this, this.fieldsSnapshot.cutAt)}`
          : html`
              ${!this.fixedCombinator && rootBranchCount > 1 ? this.renderCombinator(value.combinator) : nothing}
              ${rootBranchCount === 0
                ? html`<p part="empty">${this.localize('queryBuilderEmpty')}</p>`
                : nothing}
              ${value.conditions.length > 0
                ? html`
                    <div part="conditions" role="list">
                      ${repeat(value.conditions, (condition) => condition.id, (condition) =>
                        this.renderCondition(condition, indexById.get(condition.id)!, issueById.get(condition.id)))}
                    </div>
                  `
                : nothing}
              ${rootGroups.length > 0
                ? html`
                    <div part="groups">
                      ${repeat(rootGroups, (group) => group.id, (group) =>
                        this.renderGroup(group, 1, issueById, indexById, totalConditions, totalGroups))}
                    </div>
                  `
                : nothing}
              <div part="actions">
                <lr-button
                  .strings=${this.strings}
                  part="add-button"
                  appearance="outlined"
                  size="s"
                  ?disabled=${this.disabled || atConditionLimit}
                  @click=${(event: Event) => this.consumeChildEvent(event, () => this.addCondition())}
                >
                  ${this.localize('queryBuilderAddCondition')}
                </lr-button>
                ${this._maxDepth > 0
                  ? html`
                      <lr-button
                        .strings=${this.strings}
                        part="add-group-button"
                        appearance="outlined"
                        size="s"
                        ?disabled=${this.disabled || atConditionLimit || totalGroups >= MAX_GROUPS}
                        @click=${(event: Event) => this.consumeChildEvent(event, () => this.addGroup())}
                      >
                        ${this.localize('queryBuilderAddGroup')}
                      </lr-button>
                    `
                  : nothing}
              </div>
              ${renderItemLimit(this, limit, this.fieldsSnapshot.cutAt, ...counts, this.valueSnapshot.cutAt)}
            `}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-condition-builder': LyraConditionBuilder;
  }

}
