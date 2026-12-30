<!-- GENERATED from llms/data/lr-condition-builder.md -->

# `lr-condition-builder`

- **Import** `import '@aceshooting/lyra-ui/components/lr-condition-builder.js';` (stable alias, registers tag)
- **Class** `LyraConditionBuilder`, unregistered from `@aceshooting/lyra-ui/components/data/condition-builder/condition-builder.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `9.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 0 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-condition-builder`

Set `fixedCombinator` (attribute `fixed-combinator`) to `"and"` or `"or"` to omit the combinator control and apply that combinator to every value. Set `maxConditions` (attribute `max-conditions`) to a nonnegative row limit up to 200. Controlled writes keep the leading conditions, and Add becomes disabled when the limit is reached. While the limit is reached a quiet `limit` note (`role="note"`) shows the localized row count; reaching it after mount is announced politely once, and activating Add for the last allowed row moves focus into the new row. Removing a row makes room for another. Changing either attribute forgets the remembered `value` source, so reassigning the same record afterwards is normalized again under the new limit or combinator. With both attributes omitted the combinator is editable and the standard 200-row bound applies. The `limit` note also appears at that bound and at the limit of 50 nested groups.

Set `.strings` on the host to override messages in its composed fields as well as its own controls.

Composable condition builder for tabular or dashboard data: condition rows and optional bounded
nested groups combined with AND/OR combinators, distinct by name and model from
`lr-graph-query-builder`. Flat values omit `groups` and remain compatible with `{ combinator, conditions }`.

`components/data/condition-builder/condition-builder-register.js` registers the controls used by
ordinary string, number, boolean and single-value enum rows. Import `lr-date-input.js` for date
fields and `lr-combobox.js` for multi-value enum operators when using that entry. The default
entry loads text, number, date, and multi-value enum editors for the first row that uses them.
Import an editor's tag-shaped entry to use that editor independently.

Each edit updates the builder once and emits one `lr-input` carrying the complete
`{ value: ConditionBuilderValue }` snapshot. Child native `input`/`change`/`focus`/`blur`, prefixed value aliases
and listbox show/hide lifecycle events from every row control and the combinator stay inside the
builder; events from slotted consumer content pass through. The owned pickers' `lr-change-request`,
`lr-create`, `lr-retry-request`, `lr-source-error` and `lr-overflow-toggle` stay
inside as well. Programmatic `value` assignments remain silent. Each row control's accessible name
carries its row number (`Field, condition 2`), adding or removing a condition is announced politely,
and a row's validation issue is shown as the error text of the control that owns it. Row controls
wrap below about 8rem each instead of shrinking further. Both builders use the same bounded, own-data option normalization, retaining each
builder's public option type and first-value-wins behavior.

**9.0 migration:** `lr-query-builder` / `LyraQueryBuilder` / `QueryBuilder*` were renamed without
aliases to `lr-condition-builder` / `LyraConditionBuilder` / `ConditionBuilder*`. Update the tag,
granular import path, class/type imports, selectors, and framework bindings together.

**Properties:** clone-owned readonly `fields`, clone-owned readonly `value`, `disabled`,
`fixedCombinator`, `maxConditions`, and `maxDepth: number = 0` (attribute `max-depth`, bounded
from `0` to `6`; `0` is the default for flat conditions and omits nested `groups` during
normalization — set `max-depth="3"` or another positive depth up to `6` to opt into nested
groups).
Structured inputs are bounded (200 fields, 200 total conditions across root and groups, 50 nested
groups, 500 operators and 500 options per field, 256 characters per string), malformed records and blank field
names/option values/condition ids/group ids are skipped,
duplicates use the first valid record, and unknown closed-vocabulary values normalize to their
documented fallback. A retained, known operator and its value payload are not rewritten merely
because they disagree with the current field metadata. That preservation also applies when fields
arrive after `value` or their operator/type definition later changes.
Returned arrays and records are frozen snapshots, so mutate-and-reuse does not bypass Lit's
assignment boundary. Create and reassign a new `fields` array or `value` record after changes.
Arrays are read through their own data entries up to the bound: accessor entries, holes, an
overridden `slice`/`Symbol.species` and proxy traps cannot run caller code past the bound or widen
it, and an array whose length cannot be read is treated as absent. A `fields` or `value` write made while an assignment
is being read wins over the outer one. Every row control keeps its displayed value in sync with the
model, including after a listener reverts an edit synchronously. When a programmatic change removes
or disables the focused control (a row removed, a lowered `maxConditions`, a unary operator that
unmounts the value editor), keyboard focus moves to the same row's operator or field control, else
the last row's field control, else the enabled Add button.

`validationIssues` is a live frozen list of `{ conditionId, code }` rows, where `code` is
`field-unavailable`, `operator-not-allowed`, `operator-arity`, or `value-type`.
`invalidConditionIds` projects their ids in model order, `checkValidity()` tests the current model,
and `reportValidity()` additionally focuses the first affected field/operator/value control. The
root group renders explicit `aria-invalid="true"|"false"`; within a row, the control that owns the
issue carries the invalid state and its error text (an `operator-arity` issue on a row with no
value control shows on the operator control), since a `listitem` row cannot. A non-finite
controlled number is therefore preserved and reported as `value-type`, with its number control left
blank rather than showing `NaN` or `Infinity`; numeric text entered through
the UI still becomes unset when parsing overflows. Check validity before sending restored data to a
backend, particularly because JSON serializes non-finite numbers as `null`.

`ConditionBuilderField.min`/`max` accept finite numbers for `type: 'number'` and bounded strings for
`type: 'date'`; `step` accepts a positive finite number for numeric fields. These constraints are
forwarded to the composed `lr-number-input`/`lr-date-input`. They are omitted for other field types, and
leaving all three unset preserves the previous unconstrained controls.

**Methods:** `addCondition(groupId?)` appends a condition using the first available field at the
root (or inside the specified nested group) and emits a frozen `lr-add-condition` unless a
controlled `lr-input` listener reverts the addition; it is a no-op while disabled, when there are
no fields, or once `maxConditions` (at most 200) total rows exist. `addGroup(parentGroupId?)`
appends a bounded nested `ConditionBuilderGroup` seeded with one initial condition at the root or
inside `parentGroupId` while below `maxDepth` and the group/condition limits, emitting `lr-input`.
`removeGroup(groupId)` removes the matching nested group and restores focus continuity.
`checkValidity()` and `reportValidity()` validate every root and nested condition without changing
`value`. `removeCondition(id)` removes the matching condition anywhere in the tree and emits
`lr-remove-condition` (`detail: { conditionId }`) unless a controlled `lr-input` listener reverts
the removal; it is a no-op while disabled or when the id is absent.

Use `lr-input` for edits shared by both builders. The condition builder emits it for each edit.
The form-associated graph query builder also emits `lr-change` for a committed query.

**Events:** `lr-input`, `lr-add-condition`, `lr-remove-condition`; all details and nested model
snapshots are readonly and frozen. **CSS parts:** `load-error` (shown while the code of an inner element cannot be loaded),
`base`, `conditions`,
`condition`, `field-select`, `operator-select`, `value`, `combinator`, `actions`, `add-button`,
`add-group-button`, `groups`, `group`, `group-header`, `remove-group-button`, `remove-button`,
`limit`, `empty`.

The `limit` note also appears when `fields` has more than 200 entries, a field has more than 500
operators, or a list in the query is cut. A field with more than 500 options triggers a note if
an offered operator or a retained condition uses those options, including in nested groups.

`conditions` is a semantic list and every `condition` is a list item, so repeated Field/Operator/
Value labels retain a row relationship in the accessibility tree. The localized, indexed remove
name continues to identify each row's destructive action.

At allocations below 20rem (320px with the default root font size), each condition stacks its composed field/operator/value controls
into one column. Long field labels and localized operator text remain contained and ellipsize inside
the nested `lr-select` triggers in both LTR and RTL; they do not widen the host or document.
