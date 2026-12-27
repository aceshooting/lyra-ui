<!-- GENERATED from llms/forms/lr-checkbox-group.md -->

# `lr-checkbox-group`

- **Import** `import '@aceshooting/lyra-ui/components/lr-checkbox-group.js';` (stable alias, registers tag)
- **Compound usage registrations** `import '@aceshooting/lyra-ui/components/lr-checkbox.js';` — required by the consumer-supplied child tags in this reference; usage-only, not registration dependencies of `lr-checkbox-group`
- **Class** `LyraCheckboxGroup`, unregistered from `@aceshooting/lyra-ui/components/forms/checkbox-group/checkbox-group.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 8 parts, 20 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `form-control-label`: `--lr-form-control-required-content`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-checkbox-group`

`label-placement="start"` (default `top`) puts the legend in an inline-start column, shared with the other fields (see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement)); the toolbar slot then follows the options. Wrapped options take separate gaps: `--lr-checkbox-group-option-row-gap` (between rows) and `--lr-checkbox-group-option-column-gap` (between options in a row), each defaulting to `--lr-checkbox-group-option-gap` (and `--gap`).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The default label size follows `--lr-form-control-font-size`.

Place supplementary controls in `slot="toolbar"` between the group label and its options.
The `toolbar` CSS part styles the wrapper. Toolbar controls are independent of option selection.
Set `labelDisplay` to `hidden` (or `label-display="hidden"`) to visually hide the group label while preserving its accessible name.

Long group labels, hints, errors, and horizontal option labels wrap within the host in both logical
directions. Checkbox
targets keep their own fixed hit-area floor while the surrounding text wraps.

A form-associated collection of `<lr-checkbox>` children. Its `value` is a settable, frozen,
defensive `string[]` snapshot; each
selected value is submitted under `name` and `required` requires at least one selection.
For zero-or-more choices in button chrome behind one tab stop that submit nothing, use
`lr-toggle-group`.

**Properties:** `label`, `hint`, `errorText`, `value`, `customError` (`custom-error`), `name`,
`required`, `disabled`, `orientation: 'vertical' | 'horizontal' = 'vertical'`,
`withLabel`/`withHint` (`with-label`/`with-hint` SSR presence hints),
`accessibleLabel` (`aria-label`), and `size?: LyraSize` (reflected) — the optional size of the group's
**own** chrome, on the shared ladder and accepting both `2xs`/`xs`/`s`/`m`/`l`/`xl` and
`small`/`medium`/`large`. It scales the group's label type size and the gaps around and between its
options. When set, it temporarily projects the tier to every owned `<lr-checkbox>`, including
children added later. When omitted, each child retains its own authored tier.

An explicit group `size` is owner state, not a destructive rewrite: late child-size writes are
remembered while the group remains authoritative, and removing the group size, moving an option
out, or disconnecting the group restores the latest authored child value. This matches Web
Awesome's unset-default behavior.

**Slots:** default checkboxes, `label`, `hint`, `error`; the `hint` and `errorText` props render
alongside slotted hint/error content, like every other group.
The `help-text` attribute and `helpText` property supply the fallback for an empty `hint`.
The `help-text` slot adds supporting content to the `form-control-help-text` part.
The error precedes the hint in the fieldset and in its accessible description.

**Events:** a user toggle emits exactly one group-owned `input`, `lr-input`, `change`, then
`lr-change`. The native `input` and `change` are plain `Event` objects. Both `lr-input` and
`lr-change` carry the aggregate selection in `detail.value` as a frozen array of strings. The committed
`lr-change` also identifies the checkbox in `detail.option` and the earlier selection in `detail.previousValue`.
The owned child's corresponding events are
consumed at the group boundary, so an ancestor does not receive a second, differently shaped
sequence.
Programmatic child `checked`/`value` synchronization is silent and completes synchronously, so a
same-task `new FormData(form)` or validity query observes the same state as the child.
`lr-invalid` (no detail) is the group's one bubbling/composed native-validity alias.
**Refusing a toggle.** `lr-change-request` is cancelable and fires *before* the owned
option flips. `detail: { value: string[], previousValue: string[], option: LyraCheckbox }` carries
the group value that **would** result, the value as it stands, and the checkbox the user acted on.
`preventDefault()` keeps the current state, so the option never flips at all rather than flipping
and snapping back — which is what lets a host refuse "uncheck the last remaining option"
(`detail.value.length === 0`) with no flicker — and no `input`/`change`/`lr-change` follows.
Assigning the group's `value` from a listener resolves the request the same way, and a listener
that disables, detaches or adopts the group, or moves, disables or removes the option, cancels it.
A form reset of the group also returns every owned option to its pristine, un-interacted state,
even one owned by another form. An owned checkbox dispatches no request of its own, so an ancestor
hears exactly one `lr-change-request` per user toggle, in the bubble and the capture phase. A control
in the `toolbar` slot is not an option and raises its own; check `event.target` when a listener on
the group must tell them apart. The detail is a
detached, frozen snapshot; `option` is kept by identity. `LyraCheckboxGroupToggleRequestDetail` is
its exported interface — see [Exported TypeScript contracts](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/consumer-notes-and-typescript-contracts.md#exported-typescript-contracts) for the full signature.
**Methods:** `getForm()` returns the group's owning form, including an external owner selected by
`form`. `setCustomValidity(message)` sets or clears a consumer-supplied error ("that
combination of topics is not available"): a non-empty message raises `customError` and blocks
submission, `''` restores the group's own computed validity so a required group with nothing checked
goes back to `valueMissing`. It survives every child toggle, slot change and form reset.
`resetValidity()` clears the custom error and re-evaluates the group's intrinsic constraints.
Session restore uses a `FormData` state containing the repeated selected strings; it is independent
of the control's current `name`, preserves duplicate-value cardinality, waits for early-arriving
option children, and falls back to an empty selection for malformed state. Restoration is silent.
`focus()` targets the first enabled checkbox, `blur()` releases whichever owned checkbox contains
focus, and `click()` activates (toggles) the first enabled checkbox. Native validity UI anchors to
that checkbox's focusable semantic owner. A required group also leases a localized visually-hidden
aggregate requiredness description onto its fieldset without replacing hint/error IDs, unless
`error-text` is that same sentence; it does not incorrectly mark every child checkbox required.
The fieldset exposes explicit stateful `aria-invalid`: visible property/slotted error chrome makes
it `"true"` immediately; otherwise only interacted intrinsic/custom invalidity does so, and the
valid/pristine state is explicitly `"false"`.
**CSS parts:** `form-control`, `form-control-label`, `toolbar`, `options` / `form-control-input`, `hint`
/ `form-control-help-text` (an alias for the `hint` container), `error`.
**Disabled chrome.** A disabled group — its own `disabled` or an ancestor `<fieldset disabled>` —
dims `form-control-label`, `hint` and `error` to `--lr-opacity-disabled`. The dimming is keyed off
the UA-computed `:disabled` state (so the fieldset cascade reaches it) and is deliberately applied
to those three parts rather than the host: each owned `<lr-checkbox>` already dims itself, and a
host-level opacity would compound with it.
**The required marker.** `required` with a non-empty group `label` paints the library's shared
marker on `[part="form-control-label"]` — here the `<legend>` of the group's fieldset. It is the
one `::after` rule described under [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker), not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`. It
marks the **group**, not the individual checkboxes: an owned `<lr-checkbox>` has no label box of
its own and paints nothing. With no group label text the legend is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-checkbox-group-row-gap` (default
`calc(var(--lr-form-control-height) * 0.1)`), the vertical gap between the group's label, options
and messages, and `--lr-checkbox-group-option-gap` (default
`calc(var(--lr-form-control-height) * 0.2)`), the gap between adjacent options — both scaled by
`size` through the shared control ladder. WA's `--gap` alias is the value used by the rendered
option layout and defaults to `--lr-checkbox-group-option-gap`.
`--lr-checkbox-group-invalid-border-color` (default `var(--lr-color-danger)`) independently retints the
invalid option-collection border without changing other danger-colored surfaces.

**`value` reads as a frozen defensive snapshot of child state, and assigning it mirrors back onto
the children.** The children remain the single source of truth. An internal sync recomputes `value`
on every child toggle, programmatic child `checked`/`value`/`disabled` update, `slotchange`,
`name`/`required` change, blur, and `form.reset()`. Mutating an obtained array cannot mutate the
group — assign a new array instead. Disabled checked options stay in this snapshot and in restored
selection state. Only enabled checked options contribute submission entries.
Only a checkbox whose nearest `lr-checkbox-group` ancestor is this group contributes; a nested
group owns its own descendants and form entries. `connectedCallback()` runs that sync before the
first render.

Assigning checks every child whose `value` (defaulting to `'on'`) appears in the array and unchecks
every other one; duplicate entries check that many same-valued children. A value naming no child
stays pending: a child that later arrives with, or is given, that value becomes checked, until a
user toggle, a direct child `checked` write, a newer assignment, a form reset or a restore
supersedes it. `null`/`undefined` clear the selection. It is controlled input, so it emits no
`lr-change` — only user interaction does. An assignment made before the children exist, or before
they carry their own values (the shape of a `.value=${...}` binding on first render), is applied
once they arrive.

- **To preselect**, either set `checked` on the children (`<lr-checkbox value="a" checked>`) or
  assign the group's `value`.
- **To read the selection**, use this property or the `lr-change` event detail.
- **Give every child a distinct `value`.** `<lr-checkbox>`'s `value` defaults to `'on'`, so a group
  of undifferentiated children submits several identical `FormData` entries and the submitted data
  cannot say which one was checked. The group warns once per duplicated value when it sees this.
- Assignments migrate to writes on the intended children's `checked` state; a host value such as
  `['on']` cannot identify which default-valued occurrence was intended.

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column, sized by `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap` and `--lr-form-control-label-collapse-inline-size`; every form-control label also reads `--lr-form-control-label-line-height` (default `inherit`). See [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
