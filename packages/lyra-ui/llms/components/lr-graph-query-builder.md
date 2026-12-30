<!-- GENERATED from llms/data/lr-graph-query-builder.md -->

# `lr-graph-query-builder`

- **Import** `import '@aceshooting/lyra-ui/components/lr-graph-query-builder.js';` (stable alias, registers tag)
- **Class** `LyraGraphQueryBuilder`, unregistered from `@aceshooting/lyra-ui/components/data/graph-query-builder/graph-query-builder.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.1.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 30 parts, 39 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `form-control-label`: `--lr-form-control-required-content`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-graph-query-builder`

Set `.strings` on the host to override messages in its composed fields as well as its own controls.

Use `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color` to theme field labels.

Form-associated editor for a typed graph relationship/path query, including entity anchors,
relationship and node-type filters, hop limits, validation, and saved queries.

`headingLevel` (attribute `heading-level`, default `3`) sets the level of the saved-queries heading; `none` renders plain text.

When the DOM cannot provide `activeElement`, the builder skips focus restoration while chip removal
and saved-query updates continue normally. Each edit updates the query once and emits
`input`/`lr-input` and `change`/`lr-change` on commits, with the complete
`{ value: GraphQuery }` snapshot on the prefixed events. Native value, `focus` and `blur` events, prefixed value
aliases and listbox show/hide lifecycle events from every child control are contained; events from
slotted content pass through. Programmatic query assignments remain silent.

The normalized `value` present at the first update is the form reset default. Later property writes
and user edits change only the live query; `form.reset()` restores that initial model, clears
interaction/touched state and the save-name draft, resets the nested fields' own user-invalid
state, and retains a caller-set custom validity message like a native control. Validation messages
follow later `locale`, `.strings` and catalog changes. Controlled fields always show the builder's
model, even when a listener reverts `value` or a save name is cut to 256 characters.
While disabled (directly or through a fieldset, including the moment before `formDisabledCallback()`
runs) the builder reports `aria-invalid="false"`, `errors` is empty, its fields show no inline
error, blurs are not interaction, and edits including the save-name draft are ignored. Committing either hop select reveals an invalid hop range on
`max-hops`.

Removing a focused relationship/node filter chip moves focus to the adjacent chip, or to that
filter's add picker when no chips remain. `savedQueries` is controlled: when the host removes the
saved query whose Load or delete action holds focus (for example after an accepted
`lr-query-delete`), focus follows the same action of the adjacent saved query, or the stable
save-name input when the list becomes empty. Updates that did not remove the focused control never
move external focus. A saved query with a blank `name` is labelled by its `id`.

**Properties and getters:** clone-owned frozen `value: GraphQuery` (a form reset
restores the first value; the start entity is always required, so there is no `required` property); `customError` (`custom-error`),
`label`, `labelDisplay: 'visible' | 'hidden' = 'visible'` (`label-display`, reflected),
`labelPlacement: 'top' | 'start' = 'top'` (`label-placement`, reflected), `labels`, `name`, `disabled`, `effectiveDisabled`; clone-owned frozen
`nodeTypeOptions: readonly GraphQueryTypeOption[]`, `relationshipTypeOptions: readonly
GraphQueryTypeOption[]`, and `savedQueries: readonly GraphQuerySavedItem[]`; `hopLimit`, frozen
`errors`, `form`, `validity`, `validationMessage`, and `willValidate`. Type-option values and saved
query ids are nonblank unique first-wins identities; only own data properties are read (no accessors,
proxy `get` traps or species constructors), whitespace-only type entries are dropped, malformed/hostile records are skipped, nested queries
are normalized snapshots, collections are capped at 500 options / 200 saved queries, and strings
at 256 characters. `value.relationshipTypes` and `value.nodeTypes` are each capped at 500 entries.
Create and reassign a new value, options array, or saved-query array after changes; mutating a
previous caller-owned object cannot change the builder's assigned snapshots.

**Methods and form callbacks:** `getForm()`, `focus(options?)`, `blur()`, `click()`,
`checkValidity()`, `reportValidity()`, `setCustomValidity(message)`, `resetValidity()`,
`formDisabledCallback(disabled)`, `formResetCallback()`, and `formStateRestoreCallback(state, mode?)`.

`setCustomValidity(message)` (new in 8.0.0) is the standard channel for a server-side rejection
("no graph is loaded for that tenant") that neither of the control's own constraints can express. A
non-empty `message` raises `customError` and becomes `validationMessage`, so the builder fails
`checkValidity()`, blocks submission and matches `:state(invalid)`; `''` clears it. The builder
matches `:state(disabled)` while disabled, also by a fieldset. Clearing
restores the control's own computed validity rather than forcing it valid — a query with no
`startId` stays `valueMissing` — and the custom error survives both intrinsic recomputation (every
field edit) and `form.reset()`, exactly like a native control, where only another
`setCustomValidity('')` clears it. The message is caller-supplied and is used verbatim, never
localized, and it is whole-control state exposed as `errors.base`; intrinsic errors remain keyed
by their field csspart. The start-ID `lr-input` is natively required, matching
the aggregate `valueMissing` constraint. `focus(options?)` and `click()` target the first rendered
field (start/end/hop-limit/direction/save-name, in that order), `blur()` releases whichever nested
owner contains deep focus, and all entry actions are inert while directly or fieldset disabled.

The group is named by a host `aria-label` when present. Otherwise an authored `label` property or
slot names it through `aria-labelledby` on the visible label element; without one, the group carries
the localized default as a plain `aria-label`, so an associated external `<label for>` names it
instead of being shadowed by the fallback.

**Events:** all query/model details are readonly frozen snapshots. `lr-validity-change` publishes
effective native validity, including custom errors and own/fieldset validation barring.
`lr-invalid` is a cancelable bubbling/composed alias; vetoing it suppresses the native invalid
default. Run, save, load, and delete share one two-phase contract: cancelable
`lr-query-run-request`, `lr-query-save-request`, `lr-query-load-request`, and
`lr-query-delete-request` requests precede any local effect; non-cancelable `lr-query-run`,
`lr-query-save`, `lr-query-load`, and `lr-query-delete` notifications follow only when accepted.
The matching request/accepted pair reuses one frozen payload: `{ query }` for run,
`{ name, query }` for save, `{ queryId, query }` for load, and `{ queryId }` for delete.
Run validates before its request. Save veto preserves the draft name. Load requests frozen
`{ queryId, query }` before changing `value`, so veto preserves the current query; its accepted event
fires after the new value is applied. Delete remains controlled, so the host removes the accepted
id from `savedQueries`. The full set is native `input`/`change`, `lr-input`/`lr-change`, `lr-validity-change`, `lr-invalid`, and the
eight phased action events (four requests and four accepted notifications).

Migration note: veto save in `lr-query-save-request`, not `lr-query-save`; the existing
`lr-query-*` action events are accepted, non-cancelable notifications. **Slots:** `actions`,
`label`, `hint`, `error`. **CSS
parts:** `base`, `form-control`, `form-control-label` (`label` remains as a compatibility alias on the same node),
`hint`, `error` (the three form-control chrome parts every
form-associated control in this library exposes — see `lr-select`), `path-fields`, `start-input`,
`end-input`, `relationship-picker`, `relationship-chips`, `node-type-picker`, `node-type-chips`,
`direction`, `filter-group`, `min-hops`, `max-hops`, `footer`, `run-button`, `save-button`,
`save-row`, `save-name-input`, `saved-queries`, `saved-queries-label`, `saved-list`, `saved-item`,
`saved-load-button`, `saved-delete-button`, `saved-empty`, `limit`
(localized notice when options or selected types exceed 500 entries, or saved queries exceed 200.
If a filter loses both options and selected types, it reports each distinct retained count).

**Themeable custom properties:** the Run button exposes `--lr-graph-query-builder-run-bg`,
`--lr-graph-query-builder-run-border-color`, and `--lr-graph-query-builder-run-color` for its
resting longhands plus `--lr-graph-query-builder-run-hover-bg` and
`--lr-graph-query-builder-run-active-bg`; the Save button exposes
`--lr-graph-query-builder-save-bg`, `--lr-graph-query-builder-save-border-color`,
`--lr-graph-query-builder-save-color`, `--lr-graph-query-builder-save-hover-bg`, and
`--lr-graph-query-builder-save-active-bg`. Saved-query actions use
`--lr-graph-query-builder-saved-load-color`, `--lr-graph-query-builder-saved-load-active-bg`,
`--lr-graph-query-builder-saved-delete-color`,
`--lr-graph-query-builder-saved-delete-hover-color`,
`--lr-graph-query-builder-saved-delete-active-color`, and
`--lr-graph-query-builder-saved-delete-active-bg`. The saved-query delete button also accepts the
shared `--lr-icon-button-bg` (default `transparent`), `--lr-icon-button-border` (default `0`),
`--lr-icon-button-color` (default
`var(--lr-graph-query-builder-saved-delete-color, var(--lr-color-text-quiet))`), and
`--lr-icon-button-radius` (default `var(--lr-radius-xs)`), and the hover and pressed overrides
`--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-hover-color` and `--lr-icon-button-active-color`. Unset hooks preserve the current shared
surface/text/brand/danger colors and hover/active mixes. They are inline `var()` fallbacks at the
longhand that consumes them, so an override on a parent themes every descendant builder without
being shadowed by a declaration on the component host. An unset
`--lr-graph-query-builder-save-active-bg` mixes the pressed Save fill from the Save hover fill.

**Additional API surface:**

- `errorText` — Caller-supplied outer error text. Field-level validation remains on the affected controls. Type: `string`.
- `hint` — Supporting text rendered below the outer label. Type: `string`.
- `error-text` attribute — Caller-supplied outer error text. Field-level validation remains on the affected controls.
- `hint` attribute — Supporting text rendered below the outer label.

Further custom properties:

- `--lr-form-control-height`: Single-line field height; a start-placed label aligns to the first line of the builder.
- `--lr-form-control-label-inline-size` (default `30%`): Label column width while `label-placement="start"`; `auto` sizes the column to the label text.
- `--lr-form-control-label-gap`: Space between the label and the builder (column gap in `start` placement, default `var(--lr-space-m)`; block gap above the builder in `top` placement or a collapsed start row, default `var(--lr-space-xs)`).
- `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`): Control width below which `label-placement="start"` returns the label above the builder.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-form-control-required-content` (default `' *'`): Required marker appended to the label.
- `--lr-form-control-required-color` (default `var(--lr-color-danger)`): Required-marker color.
- `--lr-form-control-required-offset` (default `0`): Inline space between the label text and the required marker.
