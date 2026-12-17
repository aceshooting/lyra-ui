## Setter-only `null` clearing in 8.0.0

Several mapped string IDLs accept `null` on assignment without widening their read type. This is a
JavaScript/TypeScript compatibility surface: after the write, every getter below still returns its
canonical string. Name attributes are removed; live-value writes follow each control's existing
live/default-value reflection contract. HTML authors remove an attribute instead of writing the
literal text `"null"`.

- `.name = null` clears to `''` on `lr-button`, `lr-checkbox`, `lr-color-picker`, `lr-combobox`,
  `lr-date-input`, `lr-input`, `lr-number-input`, `lr-otp-input`, `lr-radio`, `lr-radio-group`,
  `lr-select`, `lr-switch`, `lr-textarea`, and `lr-time-input`.
- `.value = null` clears to `''` on `lr-color-picker`, `lr-input`, `lr-number-input`, `lr-otp-input`,
  and `lr-radio-group`.
- `.value = null` restores the native checkbox default `'on'` on `lr-checkbox`, `lr-switch`,
  `lr-radio` and `lr-radio-button` while removing the `value` attribute. An explicit non-null `.value = 'on'` instead reflects
  `value="on"`, preserving the distinction between an absent native default and an authored value.

These are setter-only input types, not nullable states: code that reads any member above continues
to receive a `string`.

## The validity alias is cancelable in 8.0.0

`IntrinsicValidityMessage` is the TypeScript type for an intrinsic validation message. It accepts
a string or a function that supplies the message in the current locale.

Every form-associated control emits `lr-invalid` (no detail, bubbling, composed) as the alias of the
native, non-bubbling `invalid` event. In 8.0.0 that alias is **cancelable**, and its cancellation is
forwarded to the native event that produced it:

```ts
form.addEventListener("lr-invalid", (event) => {
  event.preventDefault(); // suppresses the browser's own validation bubble,
  showMyOwnErrorSummary(event.target); // and reportValidity()'s focus/scroll of this control
});
```

`preventDefault()` suppresses only the platform's _default UI_ — the validation bubble, and the
focus/scroll `reportValidity()` performs on the first invalid control. The control stays invalid,
still fails `checkValidity()`, and still blocks submission. Cancelling a copy of a platform event
could only ever mean cancelling the original, which is why the forwarding exists at all: before it,
an app wiring `lr-invalid` to its own error banner had no way to stop the native UI appearing
alongside it.

Nothing changes for code that ignores the event, and the listener has to be attached before the
validity check runs. Every per-control mention of `lr-invalid` below inherits this contract; the
per-control sections repeat only what is specific to that control.

## Mirrored static validator catalogs

The mirrored form-control constructors expose a public `static validators` catalog with the same
callable shape as Web Awesome's `Validator[]`: `observedAttributes`, `checkValidity(element)`, and
an optional message. The catalog is available on `LyraButton`, `LyraCheckbox`, `LyraColorPicker`,
`LyraInput`, `LyraNumberInput`, `LyraOtpInput`, `LyraRadio`, `LyraRadioGroup`, `LyraSelect`,
`LyraSlider`, `LyraSwitch`, `LyraTextarea`, and `LyraTimeInput`. Each call returns a fresh array;
calling an entry projects the control's current `ValidityState` into `{ isValid, message,
invalidKeys }` without mutating the control.

```ts
import { LyraInput } from "@aceshooting/lyra-ui/components/lr-input.js";

const input = document.querySelector("lr-input")!;
const result = LyraInput.validators[0].checkValidity(input);
```

## The required-field marker

A labelled control with `required` set paints ` *` after its label text. It is one shared rule on
the `form-control-label` part, so it looks and sits identically on every control that renders that
part — here, and on `lr-file-input`, `lr-model-select`, `lr-voice-picker` and `lr-tool-param-form`
in the other families. `lr-checkbox`, `lr-switch` and `lr-radio` have no label box of their own and
paint none; a control with the part but no label text set paints none either, so no stray glyph is
orphaned.

Three consumer-settable properties replace it, retune its colour, or suppress it entirely —
`--lr-form-control-required-content` (a quoted CSS `content` string; `''` suppresses the marker),
`--lr-form-control-required-color` (default `var(--lr-color-danger)`), and
`--lr-form-control-required-offset` (default `0`). Each is an inline `var()` fallback rather than a
`:host` declaration, so setting one on any ancestor — `:root` included — reaches every marker at
once. Full description, worked examples, and why the content string is never localized by the
library: `llms/shared.md` → "The required-field marker".

## Field and group label typography

Set `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, or
`--lr-form-control-label-color` on a control or a containing form. These tokens override the label’s component defaults. For example, an input label uses
`--lr-font-size-md-sm`, while checkbox-group and radio-group labels follow their control’s size tier.
Set the three tokens on a form to give its field and group labels the same typography.
`--lr-form-control-label-text-align` and `--lr-form-control-label-text-transform` (both default
`inherit`) align and transform the same labels.

One token, `--lr-form-control-label-gap`, spaces the label from its field in every placement: the
inline gap of a `label-placement="start"` column (default `var(--lr-space-m)`), and the block gap
under a label above the field, in top placement and in a start row that has collapsed (default
`var(--lr-space-xs)`; `lr-radio-group` uses its row gap, `lr-checkbox-group` `0px` and `lr-slider`
its row gap, `--lr-slider-gap`). It applies to every control that takes `label-placement`, plus
`lr-segmented` and `lr-file-input`. Setting it on a form therefore moves top labels as well as
start columns; scope it to the start-placed controls when only the column gap should change.

## Hiding the label visually: `label-display`

Form controls need a `label` for their accessible name. In a compact toolbar or table cell where
the surrounding UI already says what the field is, set `label-display="hidden"` (property
`labelDisplay: 'visible' | 'hidden'`, default `'visible'`) instead of styling the `form-control-label`
part yourself. The label box leaves the layout and the screen but stays in the accessibility tree, so
it remains the control's accessible name (a native `<label for>` association, plus the required
marker that rides on it). The `hint` and `error` parts, the `required` semantics and validation are
unaffected, and an unset control keeps its visible label.

```html
<lr-select label="Sort order" label-display="hidden"> … </lr-select>
```

It is one shared rule, so it is identical on `lr-checkbox-group`, `lr-radio-group`, `lr-select`, `lr-combobox`, `lr-input`,
`lr-time-input`, `lr-textarea`, `lr-locale-picker`, `lr-date-input`, `lr-phone-input`,
`lr-token-input`, `lr-slider`, `lr-otp-input`, `lr-code-editor`, `lr-signature-pad`, the catalog pickers (`lr-country-picker`, `lr-currency-picker`,
`lr-time-zone-picker`, `lr-unit-picker`) and, in the conversation family, `lr-model-select` and
`lr-voice-picker`. Prefer it to dropping `label`: a control with no label has no name. The attribute
reflects, so `[label-display='hidden']` is also a styling hook.

## Label beside the field: `label-placement`

See [label placement and content-sized columns](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

## Touch font floor

See [touch font sizing and its opt-out](../shared/forms-and-accessibility.md#touch-font-floor).

## Focusing a control right after creating it

`focus()` called on a freshly connected control before its first render is queued and applied once
it renders, so `const field = document.createElement('lr-input'); host.append(field);
field.focus();` focuses the native input without awaiting `updateComplete`. A disabled control
still ignores it, and removing the control before it renders drops the queued focus.

## Authored errors and constraint validation

A visible `error-text` or populated `error` slot marks the control’s focus target
`aria-invalid="true"`. An authored error alone preserves the control’s native validity and
allows submission. Use `setCustomValidity(message)` to block submission.

Library-supplied validation messages (required, mismatch, range, step, incomplete and invalid
input) follow changes to the active message locale. A message set
through `setCustomValidity()` takes precedence until cleared, at which point the current
localized constraint message is available immediately.

A direct `checkValidity()` on a pristine text-entry control returns its validity and fires
`invalid` when a constraint fails. The control keeps its pristine presentation until user
interaction, `reportValidity()`, or a submission attempt. A native form submission counts as that
attempt on every control, so its own invalid chrome and inner `aria-invalid` turn on together with
`:state(user-invalid)`.

## The invalid border

Every field-shaped control paints its resting border in `--lr-form-control-invalid-border-color`
(default `--lr-color-danger`) while it matches `:state(user-invalid)`: `lr-input`, `lr-number-input`,
`lr-time-input`, `lr-textarea`, `lr-select`, `lr-combobox`, `lr-date-input`, `lr-locale-picker`,
`lr-phone-input`, `lr-token-input`, `lr-otp-input`, `lr-code-editor`, `lr-signature-pad` and the
catalog pickers. The choice controls (`lr-checkbox`, `lr-radio`, `lr-switch` and their groups) read
the same token for their invalid indicator. A component-specific invalid token, where one exists,
takes precedence. One declaration on `:root` retunes every field:

```css
:root { --lr-form-control-invalid-border-color: var(--lr-color-danger-border-loud); }
```

The invalid edge yields while the field holds focus or its popup is open, so the focus edge stays
visible. A pristine or barred field never paints it.

## Disabled and readonly controls publish no invalid state

A control **barred from constraint validation** — its own `disabled`, an ancestor
`<fieldset disabled>`, `readonly` on the controls that have it, or anything else that makes
`willValidate` false — matches neither `:state(invalid)` nor `:state(user-invalid)`, and reports no
violation from `checkValidity()`. That is the native rule: `<input required disabled>` and
`<input required readonly>` both match neither `:valid` nor `:invalid`.

It matters because the idiomatic stylesheet rule keys off the tag —
`lr-input:state(user-invalid)::part(input-wrapper) { … }` — so a disabled required field that still
published `invalid` painted every greyed-out control in the form red.

`required`/`optional` are unaffected: they describe the attribute, not the outcome, so a disabled
required field still matches `:state(required)`, exactly like native `:required`. Style the barred
case through `:state(disabled)`/`:disabled` and `:state(readonly)` instead.

Every form-associated control matches `:state(disabled)` while it is disabled in effect: its own
`disabled`, an ancestor `<fieldset disabled>`, or a disabled owning group. `disabled` itself stays
`false` under a disabled fieldset, as on a native `<input>`. That includes `lr-input`,
`lr-number-input`, `lr-textarea`, `lr-select`, `lr-radio-group`, `lr-rating`, `lr-color-picker`,
`lr-token-input`, `lr-date-time-input`, `lr-file-input`, `lr-model-select`, `lr-voice-picker` and
`lr-graph-query-builder`:

```css
lr-textarea:state(disabled) { opacity: 0.6; }
```

Full description in `llms/shared.md` → "CSS custom states".

`lr-select`, `lr-checkbox`, `lr-switch`, `lr-radio-group` and `lr-checkbox-group` deliberately
have no `readonly`, matching their native counterparts, which have none either; `lr-combobox`,
`lr-slider` and the text-entry controls do. For a read-only form view, render the committed value
as text, with a hidden input when it must still submit, rather than `disabled`, which also removes
the value from submission.

## External descriptions

Text-like and native-control wrappers (`lr-input`, `lr-number-input`, `lr-textarea`, `lr-select`,
`lr-combobox` and the other controls that project a host `aria-describedby`) accept an external
description two ways, and place it ahead of their own error, hint and required descriptions:

- A host `aria-describedby` IDREF list, resolved in the host's own root node.
- Host `ariaDescribedByElements`, where the browser supports ARIA element reflection. Setting it
  leaves the attribute empty, and its elements may sit in an enclosing shadow-including tree that
  an IDREF cannot reach, such as page-level guidance for a field inside an application shell.

```ts
const field = shell.shadowRoot!.querySelector('lr-input')!;
field.ariaDescribedByElements = [document.querySelector('#password-policy')!];
```

Replacing or clearing the array updates the inner control; writing an IDREF list replaces the
element references, as on any element. Without element reflection only the control's own
hint/error descriptions apply, so keep essential guidance in `hint`.

## Value notifications

Form value controls expose native `input` and `change` events alongside typed `lr-input` and
`lr-change` notifications. Native events are `Event` or `InputEvent`; read typed values from the
prefixed event's `detail.value`. Combobox and checkbox-group native events no longer carry custom
selection details. Programmatic writes and reset/restore remain silent. Live edits emit input;
commits emit change, and discrete selections emit both. Composite controls contain child events
and publish their complete aggregate value once.

Date-picker, date-input, OTP-input, rating, model-select, voice-picker, and rubric-form include the
typed pair. Time-range adds `detail.value: { start, end }` while keeping top-level `start`/`end`.
Color-picker's `lr-input` includes `{ value }`. Combobox filter typing keeps its separate `lr-filter`
contract; typed value events describe committed selections, not the filter query.

## Forms guide index

This index links to detailed contracts below and the shared form/accessibility foundations; each
contract is maintained once at its owning destination.

- **Form lifecycle and validation:** [form association, reset, validity and disabled state](../shared/forms-and-accessibility.md#form-association) and [disabled/readonly validation behavior](#disabled-and-readonly-controls-publish-no-invalid-state).
- **Popup selection and keyboard behavior:** [`lr-combobox` and `lr-option`](./lr-combobox.md#popup-selection-keyboard), [`lr-select`](./lr-option.md#popup-select-keyboard), and [`lr-radio-group`](./lr-radio-group.md#radio-group-controls).
- **Date and time controls:** [`lr-date-picker` / `lr-date-input`](./lr-select.md#date-and-range-controls), [`lr-time-input`](./lr-number-input.md#date-and-time-controls), and [`lr-time-range`](./lr-time-range.md#time-range-controls).
- **Range controls:** [`lr-slider`](./lr-slider.md#range-controls) and [`lr-time-range`](./lr-time-range.md#time-range-controls).
