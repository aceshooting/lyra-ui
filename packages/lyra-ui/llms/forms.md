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

See [label placement and content-sized columns](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

## Touch font floor

See [touch font sizing and its opt-out](shared/forms-and-accessibility.md#touch-font-floor).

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

- **Form lifecycle and validation:** [form association, reset, validity and disabled state](./shared/forms-and-accessibility.md#form-association) and [disabled/readonly validation behavior](#disabled-and-readonly-controls-publish-no-invalid-state).
- **Popup selection and keyboard behavior:** [`lr-combobox` and `lr-option`](#popup-selection-keyboard), [`lr-select`](#popup-select-keyboard), and [`lr-radio-group`](#radio-group-controls).
- **Date and time controls:** [`lr-date-picker` / `lr-date-input`](#date-and-range-controls), [`lr-time-input`](#date-and-time-controls), and [`lr-time-range`](#time-range-controls).
- **Range controls:** [`lr-slider`](#range-controls) and [`lr-time-range`](#time-range-controls).

<a id="popup-selection-keyboard"></a>

## `lr-combobox` / `lr-option`

The trigger takes its vertical inset from `--lr-form-control-padding-block` at each size.

The editable combobox uses native first-strong text direction when populated. An empty field inherits direction. Explicit host `dir="ltr"` or `dir="rtl"` overrides value-based direction. Labels and controls follow the surrounding layout.

Style the `lr-combobox` label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

Filterable single/multi-select combining a text input with a listbox. Mirrors the core
`<wa-combobox>` API under the `lr-` prefix. **Form-associated**, with shared internals and validation plumbing while retaining its own
single/multiple value and option synchronization.

Programmatic `option.selected` writes update the option immediately, including deselection and
equal-value writes. The owning combobox reconciles selection and form state once in the next
microtask; await one microtask before reading settled parent state. These writes do not change the
reset default or emit picker input/change events. Assign the parent value array for a bulk
replacement. Owner synchronization does not echo as a consumer selected write.

When `multiple` becomes false, the public value, live option flags, popup `aria-selected`,
`selectedRows`, event `data` and `with-unknown-option` rows expose one selected occurrence. The
retained multiple-selection history returns if multiple is enabled again without another selection
write. A populated `multiple` combobox describes its input by every committed label (visually
hidden), so the tags collapsed behind "+N" are announced too.
Activating an equal-valued suggestion in multiple mode toggles the shared value. A chosen row
supplies its label and data. Programmatically supplied repeated values can be read with
`FormData#getAll()` until a suggestion activation replaces the selection.

Composing keyboard events (`isComposing` or legacy key code 229) remain with filter editing; they do
not navigate, select/create a value, or dismiss the popup.

The popup marks options with `disabled`, `aria-disabled="true"`, `hidden`, or inherited or explicit
`inert` or `aria-hidden="true"` as unavailable. Changing an option's availability, including
`aria-hidden` on the option or an ancestor, updates its open row. Removing an option's `value`,
`search-text`, `title`, `group`, `sub` or `dot-color` attribute restores `''`. Text, insertion, replacement, removal, slot
reassignment/removal, and relevant attributes of `start`/`end`/`prefix`/`suffix` adornments refresh
the corresponding cloned presentation; unchanged presentation retains its clone identity while
filtering.

Host `aria-describedby` resolves external descriptions onto the native combobox filter before local
error/hint guidance. References track missing targets, replacement, removal/reinsertion, reconnect,
and adoption. Removing `label`, `hint`, or `error-text` safely omits the content while leaving
removed string properties at their native `null` readback; explicit empty strings remain supplied
empty strings.

**First-interaction registration.** Where initial-route weight is stricter than a static combobox
registration allows, keep a labelled native `<input list>` as the working pre-JavaScript control
and import only the granular combobox registration on its first focus. Copy the native value after
the import resolves so typing that happens while the chunk is in flight is not lost, then transfer
focus explicitly — the browser does not replay the focus event after custom-element upgrade:

```html
<div id="country-fallback">
  <label for="country-native">Country</label>
  <input id="country-native" name="country" list="country-options">
  <datalist id="country-options"><option value="France"></option></datalist>
</div>
<lr-combobox id="country-enhanced" name="country" label="Country" hidden>
  <lr-option value="France">France</lr-option>
</lr-combobox>
<script type="module">
  const fallback = document.querySelector("#country-fallback");
  const input = document.querySelector("#country-native");
  const combobox = document.querySelector("#country-enhanced");
  let registration;
  input.addEventListener("focus", async () => {
    if (!combobox.hidden) return;
    registration ??= import(
      "@aceshooting/lyra-ui/components/lr-combobox.js"
    ).catch((error) => {
      registration = undefined; // let a later interaction retry
      throw error;
    });
    await registration;
    await customElements.whenDefined("lr-combobox");
    combobox.value = input.value;
    fallback.hidden = true;
    combobox.hidden = false;
    combobox.focus();
  });
</script>
```

Leave the native control in place if registration fails. This pattern preserves the initial shell;
the full form-label, option, overlay, and first-open positioning contracts arrive in deferred
chunks instead of being weakened in a separate partial combobox implementation.

An `lr-option` row remains bounded by its owning listbox: the default label ellipsizes and each
`start`/`end` (or `prefix`/`suffix`) adornment is capped at 40% of the row, where a long slotted text adornment truncates with an
ellipsis. Unbroken metadata
therefore cannot widen a 320px LTR or RTL picker.

**Adornments in the popup (fixed in 11.0.0).** Before 11.0.0 this paragraph described behavior the
code did not have: `lr-combobox` builds its popup from normalized row *data* rather than from the
light-DOM nodes, so a slotted `start`/`end`/`prefix`/`suffix` adornment had nowhere to land and
simply never rendered — the documented slots and their documented parts were both dead inside the
one component `lr-option` exists to feed. They now render. The nodes are **cloned** into the row
(`option-start` / `option-end` parts, inert and `aria-hidden`, so they never join the option's
accessible name), which means the author's own `<lr-option>` subtree is left exactly where they put
it rather than being moved into a shadow root as a side effect of opening a dropdown:

```html
<lr-combobox label="Country">
  <lr-option value="fr"><lr-flag slot="start" country="fr"></lr-flag>France</lr-option>
  <lr-option value="mt"><lr-flag slot="start" country="mt"></lr-flag>Malta</lr-option>
</lr-combobox>
```

An async `source` row can carry the same two fields (`start`, `end`) alongside its existing `icon`.
`icon`/`start`/`end` accept text, a DOM node, a Lit template result or a flat list of those; any
other value (a plain object, a function) is dropped from the row instead of reaching the renderer.
Text over 4,096 UTF-16 code units and lists over 64 items are dropped the same way, and adornment
text counts toward the row's share of the 250,000-unit text ceiling.

### `lr-combobox`

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in
an inline-start column, sized by `--lr-form-control-label-inline-size` (default `30%`) and
`--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement). Under a coarse pointer the editable text is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

**Properties:**

- `multiple: boolean = false` (reflected)
- `size: LyraSize = 'm'` (reflected — the shared control ladder, so both `2xs`/`xs`/`s`/`m`/`l`/`xl`
  and the `small`/`medium`/`large` spellings are accepted). The tier also scales the "+N" overflow
  tag and decorative expand icon. Non-medium tiers size ordinary and grouped popup options, with
  the touch target floor on coarse pointers. `size="s"` shares its outer control height with
  `lr-input`, `lr-select`, and `lr-segmented` without part overrides.
- `pill: boolean = false` (reflected) — rounds the trigger row's corners to a full pill, mirroring
  `lr-input`'s own `pill`. It changes the private radius default to `--lr-radius-pill`, so an
  inherited or direct `--lr-combobox-radius` remains authoritative
- `placeholder: string = ''`
- `disabled: boolean = false` (reflected)
- `readonly: boolean = false` (reflected) — the committed value stays fixed and still submits; the
  control stays focusable, selectable and copyable, but no popup opens and no typed text, pick,
  tag removal or clear can change it. Bars constraint validation like `disabled`: a
  `setCustomValidity()` error is kept but not enforced until `readonly` is cleared, and
  `reportValidity()` while barred does not mark the control interacted.
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`; also reflected as
  `aria-required` on `<input part="combobox-input">` immediately. That semantic input exposes
  `aria-invalid="true"` whenever visible error chrome is present, or after interaction while
  intrinsic/custom validity fails; it explicitly returns to `"false"` when neither applies)
- `name: string = ''`
- `label: string = ''`
- `hint: string = ''`
- `errorText: string = ''` (attribute `error-text` — static error copy shown below the hint;
  overridden by slotted `error` content when provided)
- `open: boolean = false` (reflected). Rows mount when the listbox opens and are removed after it
  closes; reopening restores them. Disabling the
  combobox, making it `readonly` or disabling its fieldset closes an open listbox at once; that
  close is policy, so it emits no `lr-hide`/`lr-after-hide` and cannot be vetoed.
- `allowCreate: boolean = false` (attribute `allow-create`) — a nonmatching query renders a
  localized create row. Activating it emits cancelable `lr-create`. After listeners return, the
  combobox appends and selects the option if creation is still enabled, the field is editable,
  and the request was accepted. This also applies in `multiple` mode.
- `allowCustomValue: boolean = false` (attribute `allow-custom-value`) — single-select only;
  commits arbitrary text on Enter without creating an option. A pick still commits the option's
  `value`; for a free-text field use `commit="text"`
- `commit: 'value' | 'text' = 'value'` (attribute `commit`, reflected; an unsupported value normalizes to `value`) — single-select only. `text`
  makes a free-text field with suggestions: picking an option writes its **label** into `value` (so
  the form value is the text) and reports the option's `data` in the `lr-change` /
  `lr-change-request` detail; typed text commits on Enter (consumed while the list is open,
  otherwise followed by implicit form submission) and when focus leaves; the text stays after blur,
  and reopening edits it in place instead of blanking the field. Escape closes the list and drops
  an uncommitted edit. No `allow-custom-value` is needed, and no unknown-value badge is shown.
  `value = ''` means no value here, like clearing the text: the placeholder shows and `required`
  reports `valueMissing`.
  The list opens on focus in every mode, and a press on the already-focused input reopens it:

  ```html
  <lr-combobox label="Description" name="description" commit="text">
    <lr-option value="art-1">Steel bracket</lr-option>
    <lr-option value="art-2">Steel bolt</lr-option>
  </lr-combobox>
  ```
- `withUnknownOption: boolean = false` (attribute `with-unknown-option`, reflected) — appends every
  committed value that no option or async row claims to the end of the listbox as a synthetic,
  badged, keyboard-reachable, re-selectable row. Off by default. The synthetic row is filtered by
  the active query exactly like the `allow-create` row is, so a query it does not match neither
  shows it nor suppresses the "no matches" copy; re-picking it re-commits the same value and
  deliberately does **not** reclassify it as known — the badge and the row both survive, and the row
  never appears in `selectedRows`.
- `getUnknownLabel?: (value: string) => string` (attribute: false) — renders the label for a
  committed value that matches no option or async row, everywhere it appears (trigger, `multiple`
  tag, synthetic row). `getTag` cannot serve this case: it is handed a matched option and there is
  none. A blank or non-string return, or a throw, falls back to the raw value. Not consulted while an async `source` fetch has
  never yet resolved for this element — see "Unknown committed values" below; `loadingText` covers
  that window instead, since the value is not yet known to be unmatched at all
- `loading: boolean = false` (reflected) — mirrors `lr-select`'s own `loading`: whether a
  committed value's real label may still be pending because its `<lr-option>` catalog hasn't
  arrived yet (e.g. mounted asynchronously with no `source` involved). While `true`, a committed
  value that currently matches no option/row renders the localized `loadingText` placeholder in the
  trigger label or the relevant `multiple` tag instead of the raw value, with no
  `notInCatalog`/`[part='unknown-value']` badge, and the open listbox shows the same loading row a
  `source` fetch in flight shows. Independent of `source`'s own async lifecycle — either condition
  alone suppresses the unknown-value presentation. Never mutates `value`/`selectedOptions` itself,
  and does not itself disable the trigger
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`
  (reflected) — the library's shared field-surface vocabulary, matching `lr-select`'s trigger.
  `outlined` (the default) is a bordered surface; `filled` swaps the border for a raised fill;
  `filled-outlined` keeps both; `plain` drops both; `accent` paints the loud brand fill with
  on-brand text (the placeholder, expand icon, adornments and `multiple` tags all ride that
  on-brand color rather than the quiet-text tokens). An unsupported value, including a raw
  attribute/property write outside this type, clamps to the `'outlined'` default
- `placement: 'top' | 'bottom' = 'bottom'` (reflected; flip/shift can still keep the listbox in view;
  an unsupported value or attribute removal restores `bottom`). Removing the `size`,
  `label-display`, `label-placement` or `stale-results` attribute likewise restores `m`, `visible`,
  `top` or `keep`
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open listbox in the browser top layer, placed `fixed` whatever the positioning
  strategy resolves to, so it paints above a sibling surface stacked higher than a `z-index`ed fixed
  or sticky header, toolbar or rail it sits in (see the `<lr-popover>` `topLayer` documentation in
  `llms/components/lr-popover.md`). Anchoring, RTL placement, focus, Escape and the transitions are
  unchanged and no DOM node moves; it leaves the top layer once it settles closed. Unset, promotion happens only
  when a trapping ancestor forces it.
- `positioningStrategy: PlaceStrategy = 'fixed'` (attribute `positioning-strategy`, reflected) —
  the CSS positioning scheme the listbox is laid out with, spelled the same as on `lr-select`,
  `lr-popover`, `lr-dropdown`, `lr-tooltip` and `lr-color-picker`. `fixed` is this control's
  default and what it has always rendered: it positions against the viewport and escapes most
  clipping ancestors, which suits a typeahead list that usually sits inside a scrollable region;
  under a transformed, filtered or contained ancestor the listbox is promoted into the browser top
  layer where the native Popover API exists (otherwise, as before, that ancestor clips it).
  `absolute` positions against the nearest containing block and scrolls with it. An unsupported
  value resolves to the default. Like `placement`, a change takes effect the next time the listbox
  opens. When the instance sets nothing, the cascading `--lr-positioning-strategy` custom property
  (`absolute`/`fixed`, set on `:root`, a theme, or one clipping ancestor) is honoured ahead of the
  default; an explicit instance value always wins. There is deliberately no `hoist` alias here:
  unlike on `lr-select`, where it is Shoelace's established spelling, it would be a boolean
  defaulting to `true`, so its attribute could only ever express the value the control already has
- `sync?: PlaceSync` (reflected) — copies the trigger's width, height, or both onto the listbox,
  spelled the same as on `lr-dropdown`/`lr-popup`/`lr-popover`. Unset (the default), the listbox
  sizes to its own content, clamped between `--lr-size-12rem` and `--lr-size-28rem`, exactly as
  before. `sync="width"` drops that content-based clamp so a full-width trigger with short option
  labels gets a listbox that aligns to its own edges instead of floating narrower in the middle.
  A synced listbox is capped on `--lr-positioner-available-inline-size` **alone** — the space the
  positioner actually measured beside the anchor, which still keeps an over-wide trigger from
  pushing it off-screen. `--lr-popover-viewport-clamp` does **not** apply to a synced listbox — its
  92vw default used to shorten the listbox against its own trigger in exactly the full-width case
  `sync` exists for, and `lr-popup` never applied it either. It still applies with `sync` unset.
  A change applies live while the listbox is open: setting it sizes the open listbox, and unsetting
  it releases the copied width. An unsupported value, or removing the attribute, unsets it
- `clearable: boolean = false` (reflected) — displays the clear button while there is something to
  clear on **either** axis this control owns: a committed selection, or _visible_ filter text. See
  "the clear button covers two axes" below
- `withClear: boolean = false` (attribute `with-clear`) — Web Awesome's spelling of `clearable`;
  either one enables the same clear button. Not deprecated: Web Awesome names this attribute
  `with-clear` and Shoelace names it `clearable`, so honouring both is what keeps a mechanical tag
  rename from silently dropping the control
- `withLabel: boolean = false` and `withHint: boolean = false` (attributes `with-label` and
  `with-hint`) — SSR slot-presence hints
- `getTag: ((option: LyraOption, index: number) => unknown) | undefined` (attribute: false) —
  replaces a built-in multiple-selection tag with consumer Lit/DOM/text output; strings render as
  text, never as HTML
- `validators: LyraComboboxValidator[] = []` (attribute: false) — extra JavaScript validators run
  after the intrinsic `required` constraint, the same contract `lr-date-input` implements. Each
  entry may be a `(value, input) => void | boolean | string | ValidityStateFlags` function (`value`
  is the live `string | string[]`), an object with `validate(value, input)` returning that same
  vocabulary, or a Web Awesome-compatible object with `checkValidity(input)` returning
  `{ isValid, message, invalidKeys }`, where `invalidKeys` names `ValidityState` flags; that object
  may also expose `observedAttributes` and a string or callback `message`. Changing any listed host
  attribute revalidates automatically. `isValid: true` (or `true`/`undefined` from a function)
  passes; otherwise the listed flags are set (`customError` when the list maps to nothing) and the
  returned message wins over the validator-level fallback. A throwing validator fails closed with
  the localized generic message. `disabled` bars them exactly as it bars `required`
- `validationTarget: HTMLElement | undefined` — writable native-validity focus anchor. After the
  first render it defaults to the internal filter input; assign another element to override it, or
  assign `undefined` to restore that input. It is `undefined` before the input exists
- `autocomplete: string = 'off'`, `inputMode: string = ''` (attribute `inputmode`),
  `enterKeyHint: string = ''` (attribute `enterkeyhint`), `spellcheck: boolean = false`,
  `autocapitalize: string = ''`, and `autocorrect: boolean = true` (attribute values `on`/`off`) —
  native editing-assistance properties forwarded to the internal filter input. Removing a
  `spellcheck` attribute after an override restores this component's declared `false` default.
  The lowercase
  mapped IDLs `inputmode` and `enterkeyhint` delegate to the corresponding camel-case native
  properties
- `inputValue: string` — the live filter input text; programmatic writes are event-silent
- `minQueryLength: number = 0` (attribute `min-query-length`) — opt-in minimum Unicode code
  points in the trimmed query before suggestions can open or `source` can be called. The actual
  displayed and provider query is preserved verbatim; counting is not grapheme segmentation.
  Negative values clamp to zero, fractional values truncate, and non-finite values fall back to
  zero. Unset or zero preserves unrestricted opening and current source behavior.
- `maxOptionsVisible: number = 3` (attribute `max-options-visible` — caps how many selected **tags**
  show before collapsing to `+N`; nothing to do with the suggestion list, see the three-caps note
  below)
- `visibleOptions?: number` (attribute `visible-options`, new in 11.0.0) — bounds the popup to about
  this many suggestion rows, leaving the rest reachable by scrolling. Purely presentational: every
  row is still rendered. Measured from where row N actually starts rather than computed from a
  token, because a row's height varies with `sub` lines, adornments and group labels; re-measured
  when async rows are revealed and when late rich `html` markup arrives. Unset imposes
  no bound of its own and the listbox keeps exactly its previous max-height behavior; zero,
  negative, and non-finite values normalize to unset rather than collapsing the popup

**The three caps, which are easy to confuse.** `visibleOptions` caps how many suggestion rows are
*visible* (presentation; the rest scroll). `maxRender` caps how many suggestion rows are *rendered
at all* (performance; the rest do not exist and are summarized by `option-overflow`).
`maxOptionsVisible` caps how many *selected tags* show in multi-select and never touches the
suggestion list.
- `emptyText?: string` (attribute `empty-text`) — omission displays localized `noMatches` (`"No
matches"` in the built-in English locale); any supplied string, including `''`, renders verbatim
- `loadingText?: string` (attribute `loading-text`) — shown while a `source` fetch is in flight,
  and in place of the raw value on the trigger/tag for a committed value the fetch has never yet
  resolved (see "Unknown committed values" below); omission displays localized `loading`
  (`"Loading…"` in English), while any supplied string, including `''`, renders verbatim
- `overflowText?: string` (attribute `overflow-text`) — shown when `maxRender` caps the rows;
  omission displays localized `comboboxOverflow` (`"+{n} more — refine your search"` in English).
  A supplied template wins verbatim over `.strings`, including when it equals that English
  template or is empty; `{n}` is still replaced with the locale-formatted hidden count
- `filter: OptionFilter | null = null` (attribute: false — `(option, query) => boolean`; default
  matches `label`/`searchText` case-insensitively; ignored while `source` is set or `server` is on)
- `source: ComboboxSource | null = null` (attribute: false — `(query: string, options: { signal:
AbortSignal; limit: number }) => Promise<readonly ComboboxSourceRow[] | { rows, total? }>`; when set, replaces the light-DOM `<lr-option>`
  list with an async lookup, debounced by `sourceDelay` ms after each keystroke and re-run on
  clear/pick. Forward `options.signal` to `fetch(url, { signal })` to cancel the request when a
  newer query supersedes it or the element disconnects. `loadingText` is shown while a call is in
  flight; a stale in-flight call that resolves after a newer one (or after disconnect) is dropped
  via a monotonic token. The exported type requires the `options` parameter; an existing
  one-parameter `(query) => …` function remains assignable under TypeScript's ordinary function
  parameter compatibility, but consumers that need cancellation should accept and forward
  `options.signal`; honor `options.limit` when practical and return `{ rows, total }` to report the
  provider-side match count. The component independently clone-normalizes the result, retains at
  most 2,000 rows/250,000 aggregate text units, skips malformed or hostile rows, and never trusts a
  provider to enforce the ceiling. A current rejection clears stale rows and renders a localized
  failed-source dialog with a retry control in place of the listbox; Tab from the input reaches the
  retry control without closing the popup, focus leaving the popup closes it (committing typed text
  under `commit="text"`), and a keyboard retry returns focus to the input. Replacement
  `source-error` content counts as part of the popup, also when a wrapper forwards it through a slot. That visible state is not a shadow live region. The same localized message is appended
  to `[data-lr-live-region="assertive"]` in the document for each fresh post-mount rejection,
  including an identical retry, while raw caught error text stays out of the UI.)
- `sourceDelay: number = 200` (attribute `source-delay` — debounce in ms between the last keystroke
  and the `source` call; `0` fires on every keystroke. Sanitized to a finite non-negative duration,
  falling back to `200` for a non-finite value). `filterDebounce` (attribute `filter-debounce`) is the
  same setting under its upstream name.
  Unset, it stays `200`, where Web Awesome's `filter-debounce` defaults to `250`; write
  `filter-debounce="250"` to match that timing.
- `staleResults: 'keep' | 'loading' = 'keep'` (attribute `stale-results`) — with `source` or
  `dataSource`, set `loading` to replace the previous query's suggestions with the localized
  loading row as soon as the query changes. The previous suggestions cannot be selected by
  click or keyboard while the new query is debouncing or in flight. Closing the listbox
  cancels the pending request in this mode. Queries below the configured minimum do not
  leave the loading row visible. The default `keep` retains previous suggestions during debounce.
- `dataSource: ((request: ComboboxRequest) => Promise<ComboboxOptions> | ComboboxOptions) | null = null`
  (attribute: false) — the single-argument provider shape: it receives `{ query, signal }` and returns
  option objects (`{ value, label, disabled? }` plus any `source` row field), option elements, a
  `{ rows, total }` envelope, or a string of option markup, directly or as a promise. Elements and
  markup contribute only their `value` attribute, label text and `disabled` state; markup is parsed
  into an inert document and never inserted, so nothing in it runs; only its top-level `<option>` or
  `*-option` elements become rows. Only the first 2,000 elements or markup options are read
  (the reported total still counts them all), and one element that throws drops only its own row.
  It drives the same pipeline as
  `source` (debounce, `lr-options-request`, cancellation, loading and failed states, row ceilings).
  An option object may carry `html` (rich row content, see `ComboboxSourceRow.html` below).
  Assigning either provider replaces the other, and `dataSource` reads `null` once `source` is
  assigned; `source` keeps its `(query, { signal, limit })` shape.
- `server: boolean = false` (attribute `server`, reflected) — server mode without a provider:
  client-side filtering is off (`filter` is ignored and every `<lr-option>` child shows), and each
  request is announced through `lr-options-request` instead. Typing requests after the
  `source-delay`/`filter-debounce` wait; opening the listbox and `reload()` request at once.
  Scheduling a request sets `loading`; the host replaces the `<lr-option>` children for
  `detail.query`, then sets `loading = false`, and drops an answer whose `detail.signal` has aborted.
  Options already shown stay visible while `loading` is set, with the in-field `spinner`; the
  `loading` row appears only while no option is shown. A `source`/`dataSource` provider takes
  precedence over the flag.
- `currentOption: LyraOption | undefined` — the `<lr-option>` behind the keyboard-active
  row, or `undefined` while none is active, the listbox is closed, or the active row is an async or
  synthetic row with no option element. It clears as soon as that option stops being available. Assigning a shown, available option moves
  the highlight to it (selecting nothing, emitting nothing); any other value clears the highlight.
- `maxRender: number = 200` (attribute `max-render`) — ordinary suggestion-prefix size, retaining
  active and selected options within an absolute 1,000-row ceiling. The active option has priority;
  selections remain committed even when every selected row cannot mount. Zero omits the ordinary
  prefix while retaining active/selected rows; non-finite values use 200. Rows keep source order,
  and excess options are summarized by `overflowText`. See "Large option lists" below for sizing
  and the async `source` alternative
- `sourceTotal: number` (read-only) — provider-side total for the latest accepted response
- `sourceTruncated: boolean` (read-only) — whether the response reported or contained more rows
  than the bounded retained snapshot; the overflow row includes that hidden count
- `value: string | string[]` — a getter/setter: plain `string` in single mode, `string[]` in
  `multiple` mode. Assigning `undefined` or `null` clears the selection. In single mode, `''`
  selects an `<lr-option value="">` or a matching async row, including one supplied after the
  binding. Until there is a match, the placeholder is visible and a required field is missing
  its value. Nonempty unmatched strings still commit. See "Unknown committed values" below
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message
- `selectedRows` (read: `ComboboxSourceRow[]`; write: `readonly ComboboxSourceRow[]`) — structured
  rows for the current selection, including any opaque `data` payload supplied by an async source
  row or a light-DOM `<lr-option data>`, reached by reference and never deep-cloned.
  Reads return detached row snapshots. Writes select stable row values resolved against the
  current or deferred source, dropping duplicate and detached values without emitting selection
  events. A write still waiting for its rows is dropped by a later `value` write, a user commit or a
  form reset. Selected async rows remain available after the query changes or a later source result
  no longer contains them
- `selectionStart`, `selectionEnd`, and `selectionDirection` — selection getters/setters forwarded
  to the internal input

**Unknown committed values.** A committed value matching no current option/row (a stale value from
a removed option, or a programmatic assignment with a typo) still commits — the raw string stays
fully reachable through `value`/`selectedRows` — but renders a dashed/italic
`[part='unknown-value']` badge next to the closed single-select input, or on the relevant
`multiple`-mode tag, instead of an unexplained bare label, mirroring `<lr-model-select>`'s synthetic
"not in catalog" stale-value row — see `--lr-combobox-unknown-value-border-style`/`-color` below.
The badge is suppressed while an async `source` fetch has never yet resolved for this element —
from mount through the debounce delay and the in-flight call itself — and never shown for an
`allowCustomValue` commit, which is a sanctioned unmatched value, not a stale one. Over that same
unresolved window the raw value itself is also withheld: the trigger (and any `multiple`-mode tag
for the same value) shows the `loadingText` placeholder instead, so a value seeded before its async
catalogue has ever answered never flashes an unexplained, unbadged machine key. Once the fetch
settles — success or failure — the raw value returns, badged if it still matches nothing.

With local options and no loading state, before the browser first reads the option slot,
including during SSR, a committed value renders as its raw code without an unavailable badge,
synthetic unknown option or custom unknown label. Once the slot has been observed, even when
empty, ordinary matched/unmatched presentation applies.

**Minimum query length:** a positive `minQueryLength` applies to local suggestions and every
source/opening path, including focus, input, arrow keys, `show()`, direct `open`, public text edits,
refresh, clear/pick resets and reconnect. A rejected `show()` resolves immediately without
show/after-show events. Below the minimum the popup and its expanded/active-descendant ARIA state
stay closed. Typing a qualifying query follows the normal opening/debounce behavior.

When editing falls below the minimum, the popup closes without clearing the typed draft, moving
focus or changing the committed selection. This threshold-forced close is non-cancelable and
reports hide/after-hide only if the popup was already open; it emits no selection or clear events.
Ordinary explicit dismissal keeps its existing query-reset contract. Armed searches are canceled,
in-flight searches are aborted, and obsolete results/errors cannot restore suggestions. Already
known selected-row labels/data are retained. Raising the minimum reconciles the current query;
lowering it does not independently reopen or fetch before another normal query/open/refresh action.

A positive minimum also suppresses the closed selected-value `source('')` warmup: no short-query
metadata exception invokes the provider. A newly assigned async selection whose label has never
been resolved keeps the existing unresolved-selection presentation until a qualifying response can
resolve it. This does not change `selectedRows`' current/deferred resolution contract. Leave the
minimum at zero when empty-query label lookup or immediate catalog browsing is required.

**Methods:** `focus(options?)`, `blur()`, `select()`, `setSelectionRange()`, and `setRangeText()`
forward to the internal input. `setRangeText()` synchronizes the filter query and visible options.
`show(): Promise<void>` and `hide(): Promise<void>` settle after `lr-after-show` and
`lr-after-hide`, respectively. `reload(): void` is an alias of `refresh()`; in `server` mode both
announce a fresh `lr-options-request`. `refresh(): void` re-runs the current `source` query without changing
the source's identity, its debounce controller, or its delay. Reassigning `source` is a provider
change and clears the fetched rows and pending-selection cache; `refresh()` does not. It queues for
the next open while the listbox is closed, and is a no-op without a `source`. `resetValidity()`
clears consumer custom validity and restores the current intrinsic constraints. `getForm()` returns the owning form, including an external owner
selected by the `form` attribute.
`setCustomValidity(message)` carries a rejection no client-side constraint can express ("that option
is no longer available"): a non-empty message raises `customError`, becomes `validationMessage`, and
blocks submission; `''` clears it and restores the control's own computed validity, so a `required`
combobox with nothing chosen goes back to `valueMissing` rather than to valid. The message survives
every selection change and a `form.reset()` — like a native control, only another
`setCustomValidity('')` or `resetValidity()` clears it — and is used verbatim, never localized.

**8.0 migration:** the former camel-case string property `autoCorrect` is not retained as a public
alias. Set the boolean `autocorrect` IDL, or use `autocorrect="on"` / `autocorrect="off"` in markup.

`ComboboxSourceRow = { readonly value: string; readonly label: string; readonly sub?: string; readonly html?: string; readonly icon?: unknown; readonly start?: unknown;
readonly end?: unknown; readonly badge?: string |
number; readonly title?: string; accessibleLabel?: string; data?: unknown; dotColor?: string; group?: string; disabled?:
boolean }` — the row shape used by the async `source` path. `start` and `end` (new in 11.0.0) are
the async counterparts of `<lr-option>`'s `start`/`end` adornment slots and render as the
`option-start` / `option-end` parts, inert and aria-hidden exactly like `icon`. A string or number `start`/`end` truncates with an ellipsis when it outgrows the part; template content should render an element at its top level to do the same. `icon` renders as a decorative leading
visual whose rendered subtree stays visible but is inert and hidden from assistive technology;
put independent actions outside it. `badge` renders as trailing metadata, `accessibleLabel` can
provide richer spoken text than the visible label, `title` is the row's tooltip text (never part
of the accessible name), and `data` is retained without being rendered
for retrieval through `selectedRows`.
`dotColor` accepts a valid CSS `color`; invalid values, declaration-breaking input, and `url()`
render a transparent dot.
`html` is optional rich markup shown in place of the label text, as the `option-html`
part. It always passes through the optional `dompurify` peer (install it to use this field) and then a
passive-content pass: script, event handlers, `style`, `part`, network attributes (`src`, `href`, …),
iframes and media are removed, and links, buttons, form controls and custom elements are replaced by
their text. A result superseded by a newer query is never applied. The row's text `label` remains its
accessible name, filter text and committed text, and the rich content is `aria-hidden`; use
`accessibleLabel` for a fuller spoken name as usual. While the peer loads, every row shows its plain
label. If the peer is missing, unusable or throws, rows stay on their plain labels (raw markup is never
rendered), the listbox shows the localized `comboboxRichContentUnavailable` message as
`option-html-fallback` (plain text, not a live region), and the same message is announced once to
`[data-lr-live-region="polite"]`. Markup longer than 4,096 UTF-16 code units, or markup that sanitizes
to nothing, leaves the plain label. Style the content through `::part(option-html)` and inherited properties.
Because the markup renders inside the component's shadow root, `id`, `class`, `slot`, `name` and
id-reference attributes (`for`, `headers`, `aria-labelledby`, `aria-describedby`, `aria-controls`,
`aria-owns` and the like) are removed too, so row markup can never retarget the field's own
descriptions or match its shadow styles.
The light-DOM `<lr-option>` path normalizes its supported label/sub/dot/group/data fields to the
same internal row model — `<lr-option data>` is the light-DOM counterpart of an async row's own
`data` field, reached by reference through `selectedRows` exactly the same way.

ArrowDown/ArrowUp on a closed combobox opens it with the committed row (the first committed row in
`multiple`; with `commit="text"`, the row whose label equals the committed text) keyboard-active and
scrolled into view; opening by focus or typing leaves no row active, so Enter still submits the form.
Shift with ArrowDown/ArrowUp/Home/End is left to the filter input's text selection, and a
non-primary mouse button on the trigger neither opens the listbox nor cancels the press. Removing
the last tag returns focus to the input without opening a closed listbox. The active row is revealed by scrolling only the listbox, never the
page.

When a local option is removed or becomes disabled, or an async response shrinks, an existing
keyboard-active row clamps to the nearest enabled survivor. If every row is disabled or removed,
`aria-activedescendant` clears; an untouched list with no active row remains untouched.

**Events:** typing in the filter exposes the original bubbling/composed, non-cancelable `InputEvent`
as exactly one host `input` event (no `value` detail) and does not fire `change`. An actual user
selection mutation first proposes `lr-change-request` with `detail: { value; previousValue; data }`.
A listener can veto it with `preventDefault()` or assign the controlled value. An accepted
mutation — pointer or keyboard selection, multiple-value toggle, tag/Backspace removal, or
clear — emits one native `input` Event, then `lr-input`, one native `change` Event, then
`lr-change`. The native events have no detail. Both typed events carry
`detail: { value; previousValue; data: readonly unknown[] }` — `value` is the
new committed selection (a string in single mode, a `string[]` in `multiple` mode), `previousValue`
the selection before this change in the same shape; `data` is index-aligned with `value`: `data[i]`
describes `value[i]` — the opaque `data` payload of a light-DOM `<lr-option data>` or an async
source row's own `data`, reached by reference and never deep-cloned — or `undefined` in that
value's own slot when it currently matches no live row/option (see "Unknown committed values"
above; unlike `selectedRows`, which drops that entry instead). `lr-change` mirrors `<lr-checkbox>`'s namespaced alias; subscribe to it when you
want a `lr-`-prefixed event, or to the native-style `input`/`change` for parity with a native
control. Re-picking the current single value and programmatic/default/reset/restore writes are
silent (including on `lr-change`). The clear button emits one `lr-clear` after its
`input`/`lr-input`/`change`/`lr-change` sequence.
`lr-activate` (`detail: { value: string }`, bubbling/composed, non-cancelable) fires on **every**
activation of an available listbox row — a click, or Enter on the active row — whether or not the
selection actually moved. Its `value` is the activated option's own value, **always a single
string**, even in `multiple` mode, where the `input`/`lr-input`/`change`/`lr-change` sequence carries
the whole `string[]` instead. It reports that the user picked a row and gates nothing. Use it for the
single-select repeat pick that `change`/`lr-change` deliberately stay silent for — "re-run that
filter" is a real intent — which is otherwise unobservable, because the rows live in this shadow
root, so a retargeted `click` names no option and a keyboard commit produces no click at all. When
an activation _does_ move the selection, `input`/`lr-input`/`change`/`lr-change` are emitted first, so
either listener reads the settled selection. Not fired for typing, for a committed custom value matching no
row, for the clear button, or for a programmatic `value` assignment.
`lr-filter` (`detail: { value: string }`) reports the in-progress filter text on every user-driven
keystroke — the live as-you-typed search string, deliberately _not_ `value`, which is the committed
selection. It is the supported way to read that text; reaching into the shadow root for
`[part="combobox-input"]`'s value is not. Named `lr-filter` rather than `lr-input` precisely because
`lr-input` carries the committed value (as on `<lr-input>` and `<lr-select>`), and the two must not
share a name while carrying different strings. It fires for user edits only. Picking a row, `form.reset()`, dismissing
the listbox, and a programmatic `value` write blank the filter silently. `setRangeText()` silently
replaces the requested or selected native text range, synchronizes the resulting query and visible
options, and refreshes an async source when present; it preserves the committed selection.
Activating the clear button is a user edit: when a query existed it emits `lr-filter` with
`value: ''` before the clear transaction finishes.
`lr-show` and `lr-hide` report the start of listbox visibility transitions. `lr-show` is a
cancelable veto point; `lr-hide` is cancelable for ordinary connected dismissal, but closes after
disconnect or a positioning runtime failure are non-cancelable because they cannot honour a veto.
Vetoing an ordinary connected close
is atomic: the filter query, active option, async result rows, reflected `open` state, and overlay
ownership remain unchanged, so the host can defer dismissal without reconstructing the search.
A minimum-query-length forced close is also non-cancelable because an ineligible query cannot
keep suggestions open. `lr-after-show` and
`lr-after-hide` fire when the corresponding transition settles. `lr-create` carries
`detail: { inputValue }` and is also cancelable: preventing it suppresses the default append/select
action so the host can normalize and commit its own option.
The internal input's `focus` and `blur` are relayed exactly once from the host as owner-realm
native `FocusEvent`s. Both bubble, cross the shadow boundary, and preserve `relatedTarget`.
`lr-invalid` (no detail) is emitted once as a bubbling/composed, **cancelable** alias when native
validity fails — see "The validity alias is cancelable in 8.0.0" above.
`lr-source-error` is non-cancelable, `detail: { error, query }` carrying the raw rejection from an
async `source` call plus the exact query string that call was made with (the rejected call's own
query, not necessarily the live `query`/`inputValue`, which may have moved on — or been cleared by
closing the listbox — by the time the rejection settles). The rendered copy stays localized and
never shows the raw error. A current request that rejects with `AbortError` (one this component did
not abort itself) is a failure like any other rejection; the previous query's results are not kept
as its answer.
Rejections from superseded or disconnected requests are ignored.
`lr-options-request` fires before each `source`/`dataSource` call and for each `server`-mode request (after the debounce, only while the call is still
current): `detail: { query, signal }`, where `signal` is the `AbortSignal` the source receives, aborted
when a newer request supersedes it, `source` is reassigned, or the control disconnects. It is bubbling,
composed and not cancelable. `lr-options-error` fires with `lr-source-error` for the same rejection with
`detail: { error, request: { query } }`; both events stay.
`lr-retry-request` is cancelable; the built-in failed-load action calls `refresh()`, and `preventDefault()`
leaves the failure on screen. While the failure state is the only popup content, the popup swaps
`role="listbox"` for `role="dialog"` (the input gains the matching `aria-haspopup="dialog"` and
drops `aria-activedescendant`, and the popup carries the localized failure heading as its accessible
name). `dialog` is one of the four popup roles WAI-ARIA lets a `role="combobox"` own, so the still
expanded `aria-controls` target keeps a valid owner while holding a retry `button` that is not a
legal listbox child. A successful retry restores `role="listbox"`.

For a search-and-jump command, set `clearOnSelect` (`clear-on-select`) on a single `lr-combobox`.
An accepted row pick closes the list and clears the query, selection and submitted
value. Read the pick from `lr-change.detail` even when the same row is used
repeatedly. With `commit="text"`, its value is the label. The subsequent
`lr-select` detail contains the original row's `value`, `row`, and `data`;
`lr-activate` follows. A canceled `lr-change-request` preserves the edit.
Multiple selection, typed custom values and programmatic writes retain their usual behavior.

**The clear button covers two axes, and announces only the one that moved.** A combobox owns both a
committed selection and an in-progress filter query, so the button renders whenever either has
something to clear, and one press clears both:

- Clearing a selection emits `input`, `lr-input`, `change`, `lr-change`, then `lr-clear` — and, if the
  query was also non-empty, `lr-filter` with an empty `value`.
- A **query-only** clear (nothing selected, just typed text) emits `lr-filter` with an empty
  `value` and deliberately **no** `change` and **no** `lr-clear`. There was no selection
  transition to report, so announcing one would be a lie. Don't listen for `lr-clear` to detect
  "the user emptied the field" — listen for `lr-filter` when you care about the query.
- The query half of the render gate is scoped to states where the query is actually _visible_: an
  open listbox in single-select, or any time in `multiple` mode. A closed single-select shows the
  selected label rather than the query, so a stale query alone never surfaces a button offering to
  clear text the user cannot see.

**Large option lists: sizing `maxRender`, and why the listbox is not windowed.** Every row that
survives the filter and fits under `maxRender` is a real DOM element — the listbox renders its rows
in full rather than recycling a small window of them across a scroll. That is a deliberate
accessibility constraint, not an omission: the filter input carries `aria-activedescendant`, which
is an **IDREF**, and an IDREF only resolves within its own tree scope. Moving the rows into the
library's windowing primitive (`<lr-virtual-list>`) would place them one shadow root deeper than the
input that has to point at them, where neither the attribute nor its `ariaActiveDescendantElement`
element-reflection replacement can reach — element reflection resolves same-root or upward only. So
`<lr-virtual-list>` stays `role="list"`/`role="listitem"` and is the right tool for feeds and
viewers, not for a listbox whose active row must stay addressable.

A remote `source` can search a backend containing millions of records without supplying that entire
collection to the component. Keep the search index on the host or server, return at most
`options.limit` candidate rows, and include `total` to disclose omitted matches. A discriminating
query can select an identity anywhere in the backend; selected labels and data survive later
result windows. This is bounded search, with no paging or cursor for traversing every match of a
broad query. Refine the query to reach the desired record, or use a paged or indexed data browser
when complete match traversal is required.

What that means in practice:

- **Up to a few hundred rows, raise `maxRender` and move on.** A few hundred flex rows is an
  unremarkable amount of DOM; a country, currency, or time-zone list (typically 200–450 entries)
  renders comfortably with `max-render` set to cover it. The cap exists to bound pathological
  cases, not to make lists of that size expensive.
- **Past roughly a thousand rows, reach for `source` instead of a larger cap.** An async source
  narrows the candidate set before it ever becomes DOM, which is a categorically better trade than
  rendering everything and asking the browser to lay it out. Pair it with `sourceDelay` to debounce.
- **Leave the overflow row doing its job.** When the cap does bite, the excess collapses into one
  `overflowText` row (default `"+{n} more — refine your search"`) rather than disappearing
  silently. Active and selected rows reserve space inside the absolute 1,000-row ceiling;
  oversized selections remain selected even when some selected rows cannot mount.
  Increasing `maxRender` can expose more rows only within the absolute 1,000-row ceiling;
  use filtering or `source` to narrow larger catalogs.

**Slots:** default (`<lr-option>` children), `label`, `hint`, `error` (overrides the `errorText`
attribute when provided), plus two adornment slots:

- `start` — content at the inline-start of the trigger row, before the selected-value tags and the
  filter input. It is decorative chrome, **not** an option: only `<lr-option>` elements in the
  default slot are ever collected into the option list.
- `end` — content after the filter input and the built-in clear action, and before the expand icon,
  so consumer content never sits outboard of the dropdown chevron.
- `clear-icon` and `expand-icon` replace the corresponding built-in glyphs.
- `source-error` — replaces the built-in failed-`source` state, retry control included. Deliberately
  named apart from the form-control `error` slot: they are different failures and a field has to be
  able to show both.
- `empty`, `no-results` and `loading` — replace the listbox status row shown while no option is
  available and nothing is typed, while the typed query matches nothing, and while options load.
  Each falls back to `empty-text`/`loading-text`, else the localized `noMatches`/`loading` copy.

**CSS parts:** `form-control`, `form-control-label`, `label`, `form-control-input`, `combobox`,
`start` and `end` (the two
adornment-slot wrappers, each `hidden` while nothing is slotted into it), `tags`, `tag`,
`tag-overflow` (the "+N" indicator, carried alongside `tag` past `max-options-visible`,
mirroring `lr-select`'s identical two-part overflow chip), `tag-label`, `tag__content`,
`tag__remove-button`, `tag__remove-button__base`, `tag__remove-button__button` (an alias on the
same remove button), `combobox-input`,
`clear-button`, `unknown-value` (the dashed/italic badge shown next to the closed single-select
input, or on a `multiple`-mode tag, when the committed value matches no current option/row),
`expand-icon`, `listbox` (the scrolling popup; it honors the theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks, each
defaulting to `auto`),
`group-label` (the heading of an option group — rows sharing a `group` — named as on `lr-select` and
`lr-emoji-picker` so one rule styles every grouped list; it labels the `role="group"` wrapper here),
`option`,
`option-dot` (the leading status dot, when a row's `dotColor` is set), `option-icon` (the inert,
aria-hidden decorative leading visual for an async row), `option-start` and `option-end` (the inert,
aria-hidden adornments cloned from the source option's `start`/`prefix` and `end`/`suffix` slots, or
from an async row's `start`/`end`), `option-label`, `option-sub` (a row's
secondary line, when `sub` is set), `option-badge` (an async row's trailing metadata),
`option-overflow` (the "+N more" indicator from `maxRender`),
`option-html` (the sanitized rich content of an async row carrying `html`, hidden from assistive
technology), `option-html-fallback` (the localized note shown when the `dompurify` peer is unavailable),
`source-error-row` (the listbox row holding the failed-`source` state), `source-error` (the shared
failed-load state itself, with `source-error-base`, `source-error-icon`, `source-error-heading`,
`source-error-description` and `source-error-actions` forwarded from the composed `<lr-empty>`),
`retry-button`, `status` (the listbox status row, which also carries `empty`, `no-results` or
`loading`), `empty`, `no-results`, `loading`, `spinner` (the decorative in-field spinner shown while
options load and the listbox is not showing its loading row), `error`, `hint`

**Custom states** add `:state(loading)` (`loading` is set or a `source`/`dataSource` request is in
flight) and `:state(showing-loading-row)` (the open listbox shows its loading row, so the in-field
spinner is hidden) to `blank`, `disabled` and the shared validity states.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

The `help-text` attribute, `helpText` property and `help-text` slot supply supporting text.
The hint container also exposes the `form-control-help-text` part.
`selectionStart` and `selectionEnd` return `null` before the input renders; `selectionDirection`
returns `undefined` until then.

A pristine combobox follows its `defaultValue` property or `default-value` attribute. Form reset restores
that default after a user or programmatic edit. Assign an array for multiple selections.

`lr-change-request` carries the proposed `value`, the `previousValue`, and the aligned row `data`.
Calling `preventDefault()` or assigning `value` during the request suppresses the built-in selection change.

**TypeScript:** `LyraCombobox<Multiple extends boolean = boolean>` — `value`/`defaultValue` and the
`lr-input`/`lr-change` event detail `value` and `previousValue` narrow to `string` when
`Multiple` is `false` and `string[]` (`readonly string[]` in a detail) when `true`. Types only; the
runtime and the mirrored surface are unchanged, and an untyped `<lr-combobox>` keeps
`string | string[]`. The exported `LyraComboboxChangeEvent`/`LyraComboboxInputEvent` aliases type
`lr-change` and the native `input` listener respectively; the latter is an `Event` without detail.
`lr-input` shares `lr-change`'s detail.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described above, not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-combobox-trigger-padding`,
`--lr-combobox-trigger-min-height`, `--lr-combobox-font-size`, `--lr-combobox-tag-padding`,
`--lr-combobox-tag-font-size`, `--tag-max-size` (default `var(--lr-size-12rem)`), `--show-duration`,
`--hide-duration`, and `--lr-combobox-expand-size` (the decorative icon box; each
standard size supplies an aligned default), plus shared tokens. `--lr-combobox-gap` (default
`--lr-space-xs`, the gap inside `[part='combobox']`) and `--lr-combobox-radius` (default
`var(--lr-form-control-radius)`, its corner radius) are both retunable without a `::part(combobox)`
rule. The gap does not vary by `size`; the radius follows the shared form-control radius, which the
`2xs`/`xs` tiers tighten — the same `--lr-button-gap`/`-radius` pattern.
`--lr-combobox-tag-bg` (default `var(--lr-color-brand-quiet)`), `--lr-combobox-tag-color` (default
`var(--lr-color-text)`) and `--lr-combobox-tag-radius` (default `var(--lr-radius)`) retint a
selected tag's background, text color and corner radius without a `::part(tag)` rule; `-tag-bg` is
scoped independently of `--lr-combobox-option-active-bg`/`-option-badge-bg` below, which already
scope the same shared `--lr-color-brand-quiet` token for their own purposes.

The trigger row's own surface became public in 16.0.0, having been a private pair until then:
`--lr-combobox-fill` (default `var(--lr-color-surface)`) and `--lr-combobox-border-color` (default
`var(--lr-color-border)`). The `filled`/`filled-outlined` treatments default the fill to
`var(--lr-color-surface-raised)` and `filled` defaults the border to `transparent`; a value set
here wins over every treatment. `--lr-combobox-open-border-color` (default
`var(--lr-color-brand)`) recolors the row's edge while it holds focus, which was a hardcoded brand
border before. Read the name as the state the listbox opens in rather than as a synonym for `open`:
it is bound to `:focus-within`, so it also paints on a focused row whose listbox is closed — after
an Escape dismissal, say. It is named for symmetry with `lr-select`'s
`--lr-select-open-border-color`, which really is gated on `open`. `--lr-combobox-color`
(default `inherit`) recolors the trigger's own text the same way; `appearance="accent"` defaults it
instead to `var(--lr-color-on-brand)`, keeping placeholder, adornments and tag text readable on the
loud brand fill.

The shared field halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow`
while this control is focused — one name for every field-shaped control in the library, so a
halo is configured once instead of per component. It is additive: the focus outline and
border cue are the accessibility answer to focus and are never replaced by it.

The popup shares `--lr-select-listbox-padding`, `--lr-select-option-padding`,
`--lr-select-option-min-block-size` and `--lr-select-option-radius` across `lr-select`,
`lr-combobox` and `lr-model-select`. Unset, option spacing follows the component's usual size tier.

`--lr-combobox-option-active-bg` (default `var(--lr-color-brand-quiet)`) recolors the background of
a hovered or keyboard-active `[part='option']` row — the same per-component indirection
`lr-select`'s identical `--lr-select-option-active-bg` uses, so a consumer can retheme just this
row state without hijacking the shared `--lr-color-brand-quiet` token library-wide.

The currently-**selected** row (`[part='option'][aria-selected='true']`) has its own matching set:
`--lr-combobox-option-selected-bg` (default `transparent`), `--lr-combobox-option-selected-border-color`
and `--lr-combobox-option-selected-color` (both default `var(--lr-color-brand)`), and
`--lr-combobox-option-selected-font-weight` (default `var(--lr-font-weight-semibold)`) — the same
four-token indirection `lr-select`/`lr-model-select` already provide for their own selected row.
Like the active-bg knob these are inline `var()` fallbacks, not declared on `:host`, so a consumer
can retheme the selected row without hijacking `--lr-color-brand` library-wide.

The listbox popup itself is a floating surface and paints from the **shared overlay-surface family**
(16.0.0), not from the page surface every card and input reads: `--lr-overlay-surface` (default
`var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default `var(--lr-color-border)`),
`--lr-overlay-radius` (default `var(--lr-radius-container)`) and `--lr-overlay-shadow-anchored` (default
`var(--lr-shadow-m)`). None is declared on `:host`, so one declaration on `:root` — or on any
ancestor, to scope it — retints this popup together with every other floating surface, and none of
it touches the trigger row the popup drops from. The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this popup belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-combobox-unknown-value-border-style` (default `dashed`) and
`--lr-combobox-unknown-value-border-color` (default `var(--lr-color-border)`) retheme the
`[part='unknown-value']` badge described above under "Unknown committed values".
`--lr-combobox-option-badge-bg` (default `var(--lr-color-brand-quiet)`) retints the
`[part='option-badge']` trailing metadata badge on an async row, and the "not in catalog" badge
`with-unknown-option` renders on the synthetic unmatched-value listbox row — the same
per-component indirection `lr-select`'s `--lr-select-option-badge-bg` uses.

`--lr-combobox-trigger-height` pins an **exact** input-container height (both floors and caps it),
for pixel-matching an `<lr-input>` or `<lr-select>` in the same toolbar row. It is **undeclared by
default**, leaving `--lr-combobox-trigger-min-height` as a floor only and the row free to grow —
see "exact-height hatches" under `lr-input` for why `auto` is not a way to opt back out. Intended
for a single-row combobox: in `multiple` mode, a tag row long enough to wrap overflows the pinned
box visibly (nothing is clipped or made unreachable), so leave it unset there.

More themeable custom properties: `--lr-form-control-label-line-height` (default `inherit`): Line
height of the field label.

**CSS custom states:** `blank`, `disabled`, `loading`, `showing-loading-row`, `required`,
`optional`, `valid`, `invalid`, `user-valid`, and `user-invalid`.

**Optional peer deps:** `dompurify` — sanitizes async-row `html` before it renders; without it the
row shows its plain `label`.

### `lr-option`

**Properties:**

- `value: string = ''`
- `disabled: boolean = false`
- `defaultSelected: boolean = false` (attribute `selected`; property writes do not reflect) — the
  declarative and `form.reset()` default. Changing it after mount updates the parent's reset
  baseline without overwriting a dirty live selection
- `selected: boolean = false` (property only) — live selectedness. The parent combobox/select
  updates it as the current value changes; those live writes never rewrite the `selected`
  attribute or `defaultSelected`. Consumer writes update the option immediately and reconcile
  parent selection/form state once in the next microtask, without parent input/change events.
  Writing `selected = true` after changing a selected option's value replaces that occurrence's
  submitted value in place, including when another option shares its old value
- `title: string = ''` — tooltip text forwarded to the row the owning `lr-select`/`lr-combobox` renders
  for this option and to its multiple-mode tag; never part of the accessible name; omitted when empty
- `group: string = ''` (attribute `group`, not reflected) — the group heading this option belongs
  under. The owning `lr-select`/`lr-combobox` renders a `group-label` heading row, wrapped with the
  following rows in a `role="group"` it labels, whenever an option's `group` differs from the
  previous option's. Consecutive options sharing a value form one group (keep each group's options
  adjacent; a repeated value later in the list starts a second group). Empty means no heading:

  ```html
  <lr-select label="Model">
    <lr-option group="Hosted" value="large">Large</lr-option>
    <lr-option group="Hosted" value="small">Small</lr-option>
    <lr-option group="Local" value="local">On device</lr-option>
  </lr-select>
  ```
- `searchText: string = ''` (attribute `search-text` — extra text the filter matches beyond the
  visible label). Removing the `value`, `title`, `group`, `search-text`, `sub` or `dot-color`
  attribute restores `''`
- `sub: string = ''` (optional secondary line rendered under the label, e.g. a status/date summary)
- `dotColor: string = ''` (attribute `dot-color` — optional CSS color for a small leading status
  dot; invalid values, declaration-breaking input, and `url()` render the dot transparently)
- `data?: unknown` (attribute: false) — opaque application payload, e.g. the backend record this
  option represents. Never read or rendered by this component; retained by reference, never
  deep-cloned, through the owning `lr-combobox`'s `selectedRows` and the owning `lr-select`'s
  `selectedData`, and in both controls' `lr-input`/`lr-change` event details.
  Assigning it notifies the owning picker with `lr-option-change`, like `sub`/`dotColor`/`group`
- `label: string` — settable WA-compatible plain-text label. A non-empty property/attribute wins;
  otherwise it resolves to `defaultLabel`. Property writes stay property-only (no reflection)
- `defaultLabel: string` (read-only) — normalized accessibility-visible text generated from the
  flattened default slot. Hidden subtrees are excluded, visible nested `aria-label` values replace
  their descendants, and `start`/`end`/`prefix`/`suffix` adornments are excluded. Direct and
  forwarding-slot mutations update the value and notify the owning picker

**Method:** `getTextLabel(): string` returns `defaultLabel`, preserving Shoelace's content-derived
plain-text contract even when a separate WA `label` override is present.

**Events:** `lr-option-change` — bubbles when the option's label or selectable data changes so
its parent `lr-combobox` or `lr-select` can refresh its normalized option rows. It is a private
child-to-parent refresh signal, not a picker event: the owning `lr-combobox`/`lr-select` consumes
it and stops it, so it never reaches a listener on the picker host (whose own contract is
`lr-change`/`lr-input`/`change`/`input`). Listen on the `<lr-option>` itself to observe it.

**Slots:** default (visible label), `start`/`end` (WA adornments), and `prefix`/`suffix` (Shoelace
aliases). `start` and `prefix` project into one leading wrapper; `end` and `suffix` project into one
trailing wrapper.

**CSS parts:** `base`, `checked-icon`, `label`, `start`/`prefix` (same node), and `end`/`suffix`
(same node). **CSS custom property:** `--current-text-color` (default `var(--lr-color-text)`) colors
the keyboard-current row. **CSS custom states:** `current` (the host is the roving-focus target),
`selected`, `disabled`, and `hover` (pointer presence, including drag sessions).

Own-anatomy state hooks are `--lr-option-hover-bg`, `--lr-option-active-bg`,
`--lr-option-current-bg`, `--lr-option-current-color`, `--lr-option-selected-font-weight`, and
`--lr-option-checked-icon-color`. Their defaults preserve brand-quiet hover/current paint, the
shared active mix, semibold selected text, and the brand checkmark. The current-color hook falls
back through upstream `--current-text-color`, so existing themes keep working.

The stock `lr-combobox` and `lr-select` intentionally treat each option as light-DOM data and
render normalized rows in their own shadow roots. Style those rows through the parent's `option`,
`option-label`, and related parts; the parts above style an option's own anatomy when it is rendered
by a custom owner.

```html
<lr-combobox id="cb" label="Country" placeholder="Search…" with-clear>
  <lr-option value="fr">France</lr-option>
  <lr-option value="de" search-text="deutschland">Germany</lr-option>
</lr-combobox>
<script type="module">
  document
    .getElementById("cb")
    .addEventListener("change", (e) => console.log(e.target.value));
</script>
```

```html
<!-- Async data source instead of light-DOM <lr-option> children: -->
<lr-combobox id="cb2" label="Fruit (async)" with-clear></lr-combobox>
<script type="module">
  document.getElementById("cb2").source = async (query) => {
    const rows = await fetchFruit(query); // your own lookup
    return rows.map((r) => ({
      value: r.id,
      label: r.name,
      icon: renderFruitIcon(r), // decorative; hidden from assistive technology
      badge: r.category,
      accessibleLabel: `${r.name}, ${r.category}`,
      data: r, // retained in cb2.selectedRows after selection
    }));
  };
</script>
```

Multi-select submits as **repeated `FormData` entries** (not a joined string) —
`new FormData(form).getAll(name)` behaves like a native multi-value control. An unnamed multi-select
(`multiple` with no `name`) contributes nothing to the form at all, matching a nameless native
`<select multiple>`, rather than falling back to a shared literal key that could collide with
another unnamed combobox in the same form.
Session-history/autofill state is stored as a name-independent JSON string array. A valid string
array restores the selection (single mode keeps its first entry); malformed or wrong-shape state
restores an empty selection. Restored state wins even when it arrives before the first option
collection, while `form.reset()` still returns to the declarative selected default. Restoration is
synchronous and fires no `input`/`change`/`lr-change` event.

**Known gotchas:**

- `with-clear` and `clearable` are equivalent and both are supported indefinitely; prefer
  `clearable` in new code. `lr-input` and `lr-select` accept both spellings too.
- a host-level `aria-label` attribute on `<lr-combobox>` now takes priority over `label`/
  `placeholder`/`"Combobox"` when resolving the accessible name on `[part="combobox-input"]` —
  previously it was silently ignored. Matches the same fallback on `<lr-select>`.
- `aria-required` reflects `required` immediately. Visible authored error content sets
  `aria-invalid="true"` immediately. Native constraint failures appear after interaction. Moving focus outside the combobox trigger (Tab away) closes an open listbox,
  the same as a native `<select>`'s popup. Moving from the input to its clear button retains the
  filter until the button activates; clearing returns focus to the input without changing whether
  the listbox is open.
- `dotColor`/`sub`/`group` are read from light-DOM `<lr-option>` children as before, but are also
  first-class fields on `ComboboxSourceRow` for the async `source` path — an async lookup can drive
  the same grouped/dot/sub-text rendering a static option list can.
- `icon`, `badge`, and `accessibleLabel` are async-source row features rather than `<lr-option>`
  properties. Icons are decorative (`aria-hidden`); use `accessibleLabel` when the visible
  label/sub/badge combination needs a fuller spoken name. `data`, by contrast, is a first-class
  `<lr-option>` property too (the light-DOM counterpart of the async row's own `data`): it is
  deliberately opaque, never rendered, and reachable through the read-only `selectedRows` getter
  (combobox), the read-only `selectedData` getter (select), and both controls' `lr-input`/
  `lr-change`/`input`/`change` event details.
- Full ARIA 1.2 combobox pattern (`role=combobox`, roving `aria-activedescendant`, real DOM focus
  kept on the input) is implemented correctly — a genuine strength, safe to build on.
  `<lr-option value="b" selected>` sets that option's `defaultSelected`, seeds the live selection,
  and supplies the `form.reset()` baseline, mirroring native `<select><option selected>`. A
  later-slotted option or post-mount `defaultSelected` change updates that baseline and updates the
  live selection only while it is pristine. A user pick or direct `option.selected` write makes the
  live selection dirty and never rewrites the declarative `selected` attribute/reset default.
- The floating listbox participates in Lyra's shared nonmodal overlay stack. Its computed
  `--lr-overlay-stack-index`, Escape owner, outside-pointer dismissal, and focus handoff follow the
  newest open Lyra overlay. Opening it above a color picker (or vice versa) therefore closes only
  the visual top layer per Escape/pointer action rather than both popups.

**Additional API surface:**

- `part="tag-label"` — The selected-tag label. Kept on one line and truncated with an ellipsis at `--tag-max-size` (default `var(--lr-size-12rem)`, the same as `lr-select`), rather than wrapped.

---

<a id="popup-select-keyboard"></a>

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

`--lr-form-control-transition` (default `none`) is the shared opt-in `transition` for the field's border and halo; see the shared form-control tokens.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-select`

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in
an inline-start column, sized by `--lr-form-control-label-inline-size` (default `30%`) and
`--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement). Under a coarse pointer the editable text is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes). An unsupported `label-display` or `label-placement` value, and a removed attribute, resolve to `'visible'` and `'top'`; likewise `size` resolves to `m`.

Floating form-control panels follow the [shared surface treatment](shared/styles-and-tokens.md).
Editing fields and inline color editors retain opaque interiors.

A plain closed-list dropdown — a direct `<lr-*>` counterpart to `<wa-select>`/`<wa-option>`.
**Form-associated**, with shared internals and validation plumbing. Like `lr-combobox`, it retains
its own single/multiple value, reset, and option synchronization. The trigger is a `<button>`, not a text
input: click/Enter/Space/ArrowDown opens it, and there's no typing-to-filter. Options are
`<lr-option value>` children — the same element `<lr-combobox>` uses — reconciled the same way
combobox does. The popup reuses `internal/positioner.ts` for placement and participates in Lyra's
shared nonmodal overlay stack. The trigger has an `aria-activedescendant` attribute only while
an option is active. Type-ahead accepts unaccented input for accented option labels. A single key
cycles from just after the current option; further keys typed within the buffer window narrow the
prefix starting at the current match, so typing "ba" keeps "Banana" ahead of "Bandana". Keys are
ignored while an ancestor `<fieldset disabled>` already disables the control, and option
availability (`disabled`, `hidden`, `inert`, `aria-disabled`, `aria-hidden`) is read live on every
key press.
Session-history/autofill restoration assigns the stored string through the same synchronous
value/form/validity path as a programmatic value write and does not emit `input`, `change`, or
`lr-change`.

**Selecting options in browser tests.** The light-DOM `<lr-option>` children supply option data;
the clickable rows are rendered inside `<lr-select>`'s shadow-root listbox as
`[part="option"][role="option"]`, each with a `data-value` matching its represented value. Rows
mount when the listbox opens and are removed after it closes, so a settled closed select has none.
Opening makes the committed
option (the first committed one in `multiple`) the active row and scrolls it into view; with
nothing committed no row is active until an arrow key.
Click the trigger to open the listbox, then target a rendered row. For example, in Playwright:

```ts
const select = page.locator('lr-select[name="country"]');
await select.getByRole('combobox').click();
await select.getByRole('option', { name: 'France' }).click();
// When the label is localized or otherwise variable, target its value instead:
await select.getByRole('combobox').click();
await select.locator('[part="option"][data-value="fr"]').click();
```

For an in-page component test with a `LyraSelect` element, the public
`@aceshooting/lyra-ui/testing` `chooseOption(selectElement, 'fr')` driver opens the listbox,
clicks its first rendered row with that value, and awaits the component update. It also works in
DOM test environments without Playwright; see [interaction drivers](shared/testing-and-utilities.md#driving-a-components-real-activation-path-interaction-drivers).

Playwright's locators enter the open shadow root. A light-DOM `lr-option[value="fr"]` has no
clickable box in this picker. If multiple options share a value, `data-value` matches every
occurrence; narrow by accessible name or assert their order before choosing an occurrence.

Mounted `option.selected` assignments update the option immediately, including deselection and
equal-value writes. The owning select reconciles its value and form submission once in the next
microtask; await one microtask before reading settled parent state. Duplicate-valued options retain
their individual occurrence identities. These writes emit no user input/change event. Assign the
parent value array for a bulk replacement.

Host `aria-describedby` resolves external guidance onto the trigger before internal value, error,
and hint guidance. References track missing targets, replacement, removal/reinsertion, reconnect,
and adoption. Removing `label`, `hint`, `help-text`, or `error-text` safely omits the content
without changing native `null` property readback; explicit empty strings remain empty.

There is no typing-to-filter and no `filter`/`source`/`empty-text` surface — reach for
`<lr-combobox>` whenever those apply. The popup has a bounded `max-render` surface. Other closed-list features include
`multiple`, `max-options-visible`, `with-clear`, `getTag`, `placement`, `appearance`, and `pill`.

The trigger and its overlaid multi-select tag row accept constrained allocation. Long selected
labels ellipsize; long built-in tags wrap and cap their labels, so single and multiple selections
stay inside exact-320px LTR and RTL containers alongside start/end adornments. In `multiple` mode
the tag row is inset past the measured `start`/`end` adornments, so chips never paint over them,
and the `end` adornment stays at the inline end beside the expand icon.

**Multi-select (`multiple`, new in 8.0.0, default `false`).** Setting it re-shapes `value` from a
`string` into a `string[]` and renders one chip per selection. The `[part="tags"]` row is a sibling
overlaid on the real trigger, so every built-in tag remove button is valid independently-focusable
interactive content rather than a button nested inside another button. Picking a selected row,
Backspace/Delete on the focused trigger, and the `with-clear` action remain equivalent removal
paths. Selection identity is the option occurrence, not just its string: two same-valued rows may
both remain selected, render their own labels, submit duplicate entries, and be removed separately.
The trigger retains one genuinely visually-hidden current-value node containing **every**
selected label, even past `max-options-visible`; painted built-in chip labels and the overflow chip
are hidden from the accessibility tree so that value is announced once rather than truncated or
duplicated. Turning `multiple` back off collapses
the selection to its first entry, so the single-mode string and the submitted entry can never
disagree with what the trigger shows.

A `multiple` select submits **one form entry per selected value** under its `name`, so
`new FormData(form).getAll(name)` behaves like a native multi-value control rather than returning a
joined string. An unnamed multi-select contributes nothing to the form at all, matching a nameless
native `<select multiple>`. Session-history/autofill state is a JSON string array in `multiple` mode
and the plain submitted string in single mode; malformed state restores an empty selection. The
listbox renders `aria-multiselectable` in **both** states (`"true"` and `"false"`), never omitting it.

**Breaking in 8.0.0:** `value` is now typed `string | string[]` even in single mode. A TypeScript
consumer that read it as a plain string needs a narrowing step —
`const v = el.value; const single = typeof v === 'string' ? v : (v[0] ?? '');`

**Single-option auto-commit.** Opt-in via `autoCommitSingleOption` (default `false` — a select always
renders the normal combobox/listbox/chevron trigger unless enabled, matching pre-1.3.0 behavior).
When exactly one option is available, the trigger commits it directly on click, Enter, Space,
ArrowDown or ArrowUp. Disabled, hidden, inert and `aria-disabled="true"` options are excluded, and
only authored options count: a `with-unknown-option` row or a `max-render` cap never changes it.
The trigger renders as a plain `role="button"` with no
chevron/`aria-haspopup`/`aria-expanded`/`aria-controls`/`aria-activedescendant` rather than a
combobox with a permanently inert popup state — opening a one-row list to pick the only available
choice is pure friction with no real decision behind it. It never changes `value`/validity defaults
on its own: an unselected single-option select stays unselected (and a `required` one stays invalid)
exactly like the multi-option case, until the trigger is actually activated.
In this button mode, a required field is described with the localized `fieldRequired` message;
the normal combobox trigger continues to expose `aria-required`.

**Properties:**

- `placeholder: string = ''` — text shown on the trigger while nothing is selected, and the
  trigger's accessible name when neither a host `aria-label` nor a `label` supplies one. One
  exception to "an empty selection always shows this": while `loading` is `true` the trigger shows
  the localized `loading` text instead — see `loading` below. The accessible name is unaffected
  either way
- `disabled: boolean = false` (reflected)
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`)
- `name: string = ''`
- `label: string = ''`
- `hint: string = ''`
- `errorText: string = ''` (attribute `error-text` — static error copy shown below the hint;
  overridden by slotted `error` content when provided)
- `open: boolean = false` (reflected). Direct or fieldset-cascaded disablement synchronously forces
  it closed; every later property or attribute attempt to open remains normalized to `false` until
  the control is enabled again
- `size: LyraSize = 'm'` (reflected — the shared control ladder, same scale as
  `lr-input`/`lr-combobox`/`lr-button`, for compact toolbar placements that don't fit the default
  trigger height. Both spellings of every tier are accepted: `2xs`/`xs`/`s`/`m`/`l`/`xl` and
  `small`/`medium`/`large`). Popup option rows, including options with a `group` heading,
  also follow the select's size. The medium tier keeps its original row geometry. Other tiers
  respect the library's minimum touch target on coarse pointers. The select owns the rendered rows, so style them
  through `lr-select::part(option)`. Individual `lr-option` elements have no size override.
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`
  (reflected) — the library's shared field-surface vocabulary. `outlined` (the default) is a
  bordered surface; `filled` swaps the border for a raised fill; `filled-outlined` keeps both;
  `plain` drops both; `accent` paints the loud brand fill with on-brand text (the placeholder,
  expand icon, adornments, chips, chip remove buttons, the `with-clear` button and the "not in
  catalog" badge all ride that on-brand color rather than the quiet-text tokens). Every value keeps
  the same box, border width and radius, and each restates its own `:hover` feedback. Under
  `forced-colors: active` the transparent-edged treatments (`filled`, `accent`, `plain`) draw a
  `ButtonText` edge, and chips and option badges draw a `CanvasText` edge, since forced colors erase
  the fills that otherwise outline them. An unsupported value, and a removed attribute, resolve to
  `outlined`. `lr-input` and `lr-textarea` use the same mapped `outlined` default.
- `pill: boolean = false` (reflected) — fully-rounded trigger corners. It changes the private
  radius default to `--lr-radius-pill`, so an inherited or direct `--lr-select-radius` remains
  authoritative
- `placement: Placement = 'bottom'` (reflected) — preferred listbox placement, from the
  Floating UI vocabulary (`'top'`, `'bottom-end'`, …). `flip`/`shift` may still move the popup to
  keep it in view, and the `left`/`right` component is swapped under RTL. Assignment while open
  refreshes positioning in place without closing, firing lifecycle events, or changing stack order.
  An unsupported value, and a removed attribute, resolve to `'bottom'`
- `hoist: boolean = false` (reflected) — switches Floating UI from its mapped absolute strategy to
  fixed positioning, escaping clipping containers. It also switches live while open; an effective
  direction change refreshes logical left/right placement by the same path
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open listbox in the browser top layer, placed `fixed` whatever the positioning
  strategy resolves to, so it paints above a sibling surface stacked higher than a `z-index`ed fixed
  or sticky header, toolbar or rail it sits in (see the `<lr-popover>` `topLayer` documentation in
  `llms/components/lr-popover.md`). Anchoring, RTL placement, focus, Escape and the transitions are
  unchanged and no DOM node moves; it leaves the top layer once it settles closed. Unset, promotion happens only
  when a trapping ancestor forces it.
- `positioningStrategy: PlaceStrategy = 'absolute'` (attribute `positioning-strategy`, reflected) —
  see `<lr-popover>` (`llms/components/lr-popover.md`). `hoist: boolean = false` is its retained
  exact alias; writing either spelling updates the other. This property always reports the
  instance's own authored value (or the mirrored `absolute` default); when neither spelling is
  authored, the listbox is actually placed with the cascading `--lr-positioning-strategy` custom
  property honored ahead of that default — see the listbox's own **Themeable custom properties**
  below
- `sync?: PlaceSync` (reflected) — copies the trigger's width, height, or both onto the listbox,
  spelled and typed the same as on `lr-popup`/`lr-popover`/`lr-dropdown`/`lr-combobox`
  (`'width' | 'height' | 'both'`). Unset (the default), the listbox sizes to its own content,
  clamped between `--lr-size-12rem` and `min(--lr-popover-viewport-clamp, --lr-size-28rem)`.
  `sync="width"` drops that content-based clamp so a full-width trigger with
  short option labels gets a listbox that aligns to its own edges instead of floating narrower in
  the middle. A synced listbox is capped on `--lr-positioner-available-inline-size` **alone** — the
  space the positioner actually measured beside the trigger, which still keeps an over-wide trigger
  from pushing it off-screen; `--lr-popover-viewport-clamp` does **not** apply to a synced listbox,
  and still does with `sync` unset. Assignment while open repositions in place without closing;
  unsetting it releases the inline width the positioner wrote. An unsupported value, and a removed
  attribute, leave it unset (`undefined`)
- `withUnknownOption: boolean = false` (attribute `with-unknown-option`, reflected) — appends every
  committed value that no `<lr-option>` claims to the end of the listbox as a synthetic, badged,
  keyboard-reachable, re-selectable row. Off by default.
- `getUnknownLabel?: (value: string) => string` (attribute: false) — renders the label for a
  committed value that matches no option, everywhere it appears (trigger, `multiple` tag, synthetic
  row). `getTag` cannot serve this case: it is handed a matched option and there is none. A blank
  return falls back to the raw value, as does a non-string return, a hook that throws, or a
  non-function assignment. Not consulted while `loading` suppresses that same value — see below
- `loading: boolean = false` (reflected) — whether a committed value's real label may still be
  pending because its `<lr-option>` catalog hasn't arrived yet (e.g. an async fetch still in
  flight). While `true`, a committed value that currently matches no option renders the localized
  `loading` placeholder in the trigger label or the relevant `multiple` tag instead of the raw
  value, with no `notInCatalog`/`[part='unknown-value']` badge and no synthetic
  `withUnknownOption` listbox row — "not yet resolved" is a different state from "known to be
  missing". It covers an **empty** selection too: with nothing selected — a create form whose
  catalogue is still being fetched, or an edit form whose saved selection is legitimately empty —
  the trigger renders that same localized text in place of `placeholder`, from the same `loading`
  message key, so both halves of a pending state read the same words and one
  `registerLyraLocale()` translation reaches both. Nothing to re-localize in the consuming app.
  With `loading` false an empty selection renders `placeholder`. The trigger's
  accessible name never changes for this: a host `aria-label` wins, then `label`, then
  `placeholder`, then the localized `select` fallback. A value already matching a live option is
  unaffected. Never mutates `value`/`selectedOptions` itself, and does not itself disable the
  trigger — pair it with `disabled` when the control should also be non-interactive while pending
- `filled: boolean = false` (reflected) — Shoelace alias for the filled trigger treatment
- `autofocus: boolean = false` / `title: string = ''` — forwarded to the internal trigger
- `multiple: boolean = false` (reflected) — several options selectable at once; see "Multi-select"
  above. Flipping it re-shapes `value` and the submitted form entry, so it is normally set once
  declaratively
- `maxOptionsVisible: number = 3` (attribute `max-options-visible`) — how many chips render in
  `multiple` mode before the rest collapse behind a localized "+N" chip. `0` removes the cap
  entirely. Sanitized to a finite, non-negative integer: a fractional value truncates, a negative
  one clamps to `0` (i.e. uncapped), and a non-finite one falls back to `3`
- `maxRender: number = 200` (attribute `max-render`) — ordinary popup prefix size, retaining
  selected and active options within an absolute 1,000-row ceiling. The active option has priority;
  oversized selections remain committed even when every selected row cannot mount. Zero omits
  the ordinary prefix while retaining selected/active rows; non-finite values use 200. Rows keep
  source order. `option-overflow` reports omitted rows, which cannot be reached by scrolling;
  use a filterable combobox or async source for larger searchable catalogs
- `withClear: boolean = false` (attribute `with-clear`, reflected) — renders a clear button while
  anything is selected (and nothing at all while the selection is empty). It sits in the trigger's
  inline-end band as a **sibling** of the trigger rather than a child of it — same nesting reason as
  the chips — so pressing it clears the selection without opening the listbox. When keyboard
  activation removes the focused clear button, focus returns to the trigger unless a listener
  moved it elsewhere.
- `clearable: boolean = false` — Shoelace's spelling of `withClear`; either one renders the same
  button. Present so a mechanical `sl-select` → `lr-select` rename keeps the clear control
- `helpText: string = ''` (attribute `help-text`) — Shoelace alias for `hint`; `hint` wins if both
  are present. `withLabel`/`withHint` (`with-label`/`with-hint`) are SSR slot-presence hints
- `getTag?: LyraSelectTagRenderer` (attribute: false) — `(option: LyraOption, index: number) =>
unknown`, exported under that name from the component's own module, renders one
  selected option's chip in `multiple` mode. Whatever it returns replaces the whole built-in
  `[part="tag"]` element, so re-declare `part="tag"` on your own root node to keep the default
  styling hooks. A returned **string renders as text, never as markup** (it lands in an ordinary
  Lit child position). A custom tag replaces the built-in remove control too, so it owns any custom
  removal affordance. Overflow past `max-options-visible` still collapses into the built-in "+N" chip.
  `index` is the chip's position in `value`. A renderer that throws, or a non-function assignment,
  falls back to the built-in chip for that option
- `autoCommitSingleOption: boolean = false` (attribute `auto-commit-single-option`) — opts in to the
  single-option auto-commit behavior described above
- `value: string | string[]` — a getter/setter: a plain `string` in single mode (empty when nothing
  is selected), a `string[]` in `multiple` mode
- `defaultValue: string | string[]` (attribute `default-value` accepts the single string form) —
  reset selection; changing it updates the live value only while the control is pristine. Assigning
  `undefined`/`null` to either clears the selection; every string, including `''`, is a candidate
  value resolved against the current `<lr-option>`s instead — an `<lr-option value="">` is a
  legitimate row and round-trips like any other value. A value matching no current option still
  commits — see "Unknown committed values" below. While no `<lr-option value="">` exists, a
  committed `''` means "nothing" and stays out of everything public: `value`, `selectedData`, the
  joined label, the chips (and which chip a remove button removes), Backspace/Delete, the
  `lr-change-request`/`lr-change` details, `with-clear`, and the entry kept when `multiple` turns
  off
- `selectedOptions: LyraOption[]` — a writable, fresh snapshot of the live selected occurrences.
  Assigning live child options commits their exact occurrences through the same event-silent path
  as `value`; foreign/detached options are ignored, and single mode keeps only the first. Mutating
  an array returned by the getter never mutates the control
- `selectedData: readonly unknown[]` (read-only) — the opaque `data` payload of each committed
  value, index-aligned with `value`: `selectedData[i]` describes `value[i]` (or `value` itself in
  single mode), and stays that value's own slot — `undefined`, never shifted or dropped — when
  that value currently matches no live option (see "Unknown committed values" below). Always an
  array the same length as `value`, in both single and `multiple` mode. Reached by reference,
  never deep-cloned
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message

**Unknown committed values.** A committed value matching no current `<lr-option>` (a stale value
from a removed option, or a programmatic assignment with a typo) still commits — the raw string
stays fully reachable through `value`/`selectedOptions` — but renders a dashed/italic
`[part='unknown-value']` badge next to the trigger label, or on the relevant `multiple`-mode tag,
instead of an unexplained bare label, mirroring `<lr-model-select>`'s synthetic "not in catalog"
stale-value row — see `--lr-select-unknown-value-border-style`/`-color` below. Set `loading` while
that same value's own `<lr-option>` catalog simply hasn't arrived yet (unlike `<lr-combobox>`,
`<lr-select>` has no async `source` of its own, so this is consumer-driven rather than automatic):
a still-unmatched value then renders the localized `loading` placeholder instead of the raw value,
with no `unknown-value` badge and no synthetic `withUnknownOption` row, since it is not yet known
to be missing. Once the matching option mounts, the real label renders on the next render with no
`value`/`selectedOptions` re-assignment needed, whether or not `loading` is also flipped back to
`false`. The same flag covers the other half of that state: with **nothing** selected the trigger
renders the same localized `loading` text in place of `placeholder`, so a consumer never has to
hand-write a conditional placeholder bound to the same flag and re-localize, in its own catalogue,
the string this control already owns.

When not loading, before the browser first reads the option slot, including during SSR, a committed
value renders as its raw code without an unavailable badge, synthetic unknown option, or custom unknown label.
After hydration observes the slot, real option labels and genuine unmatched-value feedback resolve
normally; an observed empty slot is an empty catalog. Server rendering does not inspect browser
slot assignments or provide an interactive popup without JavaScript.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the internal trigger button.
`show()` and `hide()` return `Promise<void>` and resolve after `lr-after-show`/`lr-after-hide` once
the matching transition settles. `getForm()` returns the browser-resolved form owner, including an
external owner selected by `form`.
`setCustomValidity(message)` carries a rejection no client-side constraint can express ("that option
is no longer available"): a non-empty message raises `customError`, becomes `validationMessage`, and
blocks submission; `''` clears it and restores the control's own computed validity, so a `required`
select with nothing chosen goes back to `valueMissing` rather than to valid. The message survives
every selection change and a `form.reset()` — like a native control, only another
`setCustomValidity('')` or `resetValidity()` clears it — and is used verbatim, never localized.
`resetValidity()` changes only that consumer error layer: it restores the current intrinsic
required/selection validity without changing the selection/default or clearing prior interaction
state.

**Selection veto:** `lr-change-request` is a bubbling, composed, cancelable event before a user
selection change. Its `{ value, previousValue, data }` describes the complete proposed selection,
with frozen arrays and opaque `data` identities preserved. Call `preventDefault()` to retain the
current selection, form value, validity, and popup state. Canceled requests produce no `input`,
`lr-input`, `change`, `lr-change`, `lr-activate`, or `lr-clear` notification. The same request covers
pointer and keyboard picks, closed-list type-ahead, single-option activation, chip removal, and
clear. A listener's synchronous `value`, `selectedOptions`, or option `selected` write supersedes
the proposal, including a same-value write; nested selection gestures during dispatch are ignored.
Removing or disabling the proposed option also prevents its commit. Programmatic writes,
reset/restoration, and a single-select re-pick of the current occurrence emit no request.

**Events:** each real selection change emits, in order, a native `InputEvent` named `input`,
`lr-input`, a native `Event` named `change`, then `lr-change`. The native events carry no detail;
read `event.target.value`. `lr-change-request` is the cancelable precommit proposal described
under Selection veto above; it precedes this sequence and suppresses it when canceled. Both
prefixed aliases carry `detail: { value: string | string[]; previousValue: string | string[]; data: readonly unknown[] }` — `value`
is the new committed selection, a string in single mode and a `string[]` in `multiple` mode,
`previousValue` the selection before this change in the same shape; `data`
is index-aligned with `value` exactly like `selectedData` above (the same reference, `undefined`
for a value matching no live option), reached by reference and never deep-cloned. The complete sequence is silent for a
programmatic `value` write, `form.reset()`, or session-state restoration. Plus
`lr-clear` (no detail; emitted by the `with-clear` button _after_ its
`input`/`lr-input`/`change`/`lr-change` run, and never when there was nothing to clear, so it never
announces a no-op),
`lr-show`, `lr-hide`, and bubbling, composed `focus`/`blur` events re-dispatched from the internal
trigger. `lr-show` is cancelable; `lr-hide` is cancelable while connected and
non-cancelable only for the disconnect-driven close, where a veto cannot be honoured. A direct or
fieldset-cascaded disablement is a policy closure rather than a user-requested transition: it
synchronously closes without the vetoable `lr-hide` or settled `lr-after-hide` lifecycle, and a
listener cannot hold a disabled popup open.
`lr-after-show` and `lr-after-hide` fire after the corresponding listbox transition has settled; an
interrupted transition drops its stale after-event.
`lr-invalid` (no detail, cancelable) fires when a validity check finds the control invalid.
`lr-activate` (`detail: { value: string }`, bubbling, composed, non-cancelable) fires on **every accepted**
activation of an available listbox row — a click, or Enter/Space on the active row — whether or not
the selection actually moved. Its `value` is the activated option's own value, **always a single
string**, even in `multiple` mode, where `lr-input`/`lr-change` carry the whole `string[]` instead.
It reports that the user picked a row and gates nothing. Use it for the single-select repeat pick
that `change`/`lr-change` deliberately stay silent for (matching a native `<select>`) — "re-run that
filter" is a real intent — which is otherwise unobservable, because the rows live in this shadow
root, so a retargeted `click` names no option and a keyboard commit produces no click at all. When
an activation _does_ move the selection, `input`/`lr-input`/`change`/`lr-change` are emitted first,
so either listener reads the settled selection. It is not fired by a programmatic `value`
assignment, nor by the `with-clear` button.

**Slots:** default (`<lr-option>` children), `label`, `hint`, `help-text` (alias), `error` (overrides
the `errorText` attribute when provided), `start`/`prefix` (aliases before the selected-value label),
`end`/`suffix` (aliases after the label), plus `clear-icon` and `expand-icon`. Because the adornments
live inside the native trigger `<button>`, both wrappers are unconditionally inert,
`aria-hidden="true"`, and non-hit-testable. The names remain mirrored for decorative glyphs and
text, but links, buttons, inputs, and other supplied controls cannot become nested interaction or
accessibility stops.

In populated multiple mode, the trigger's `aria-describedby` first references the complete
visually-hidden selected-value node. When hint/error content is present it then references stable
shadow-local IDs for both messages (error before hint), so the current value and visible supporting
text are part of the focused control's accessible description.

**CSS parts:** `form-control`, `form-control-label`, `label`, `form-control-input`, `combobox`,
`trigger`, `display-input`, `start`, `prefix`, `end`, `suffix`, `tags` (the legal sibling
`multiple`-mode chip row), `tag`/`tag__base` (one selected-value chip), `tag-label`/`tag__content`,
`tag__remove-button`/`tag__remove-button__base`/`tag__remove-button__button` (all on the same button), and `tag-overflow` (the "+N" chip standing in for the selections past
`max-options-visible` — it carries **both** `tag` and `tag-overflow`, so `::part(tag)` styles every
chip while `::part(tag-overflow)` reaches only that one; state after `::part()` never matches, so it
is encoded in the part name instead), `unknown-value` (the dashed/italic badge shown next to the
trigger label, or on a `multiple`-mode tag, when the committed value matches no current
`<lr-option>`), `clear-button` (the `with-clear` button, present only while
there is a selection to clear), `listbox` (the managed nonmodal popup, layered by
`--lr-overlay-stack-index` with `--lr-layer-dropdown` as its standalone fallback; its scrollbar
honors the theme-level `--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color`
hooks, each defaulting to `auto`),
`group-label` (a heading row emitted inside the listbox whenever an option's `group` differs from
the previous one's — its stable ID labels a `role="group"` wrapper that semantically owns the
following option rows; options with an empty `group` get no heading or group wrapper),
`option`, `option-dot` (the leading status dot, when a row's `dotColor` is set),
`option-start`/`option-end` (an option row's leading/trailing adornment, cloned from the source
`<lr-option>`'s `start`/`prefix`/`end`/`suffix` slot — inert and `aria-hidden`, exactly like
`lr-combobox`'s identical parts), `option-label`,
`option-sub` (a row's secondary line, when `sub` is set),
`option-badge` (the localized "not in catalog" badge on a synthetic unmatched-value row, rendered
only while `with-unknown-option` is set), `option-overflow` (the localized count of omitted popup
rows), `expand-icon`, `error`, and
`hint`/`form-control-help-text` (compatibility names on the same supporting-text node).

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**TypeScript:** `LyraSelect<Multiple extends boolean = boolean>` — `value`/`defaultValue` and the
`lr-change`/`lr-input` detail `value` narrow to `string` when `Multiple` is `false` and `string[]`
(`readonly string[]` in a detail) when `true`. Types only; the runtime and the mirrored surface are
unchanged, and an untyped `<lr-select>` keeps `string | string[]`.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described above, not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-select-trigger-padding`, `--lr-select-trigger-min-height`,
`--lr-select-font-size`, `--lr-select-expand-size` — all four have private defaults that follow
`size` (`xs`…`xl`), while inherited or direct public values remain authoritative; the same pattern
`lr-toast-item`'s `--lr-toast-padding`/`--lr-toast-font-size` use. `--lr-select-gap` (default
`--lr-space-xs`, the gap inside `[part='trigger']`) is retunable without a `::part(trigger)` rule
and does not vary by `size` — the adornment gap a field wants is looser than the icon-beside-label
gap the ladder is tuned for. `--lr-select-radius` (default `--lr-form-control-radius`, the corner
radius) is retunable the same way but _does_ follow the tier: the two tightest tiers take a smaller
radius, since a 6px corner on a 20px-tall control reads as a lozenge. `pill` changes its private
default to `--lr-radius-pill`. `--lr-select-tag-padding`
and `--lr-select-tag-font-size` size a `multiple`-mode chip; their private defaults follow the
`size` tier with the same chip ladder `lr-combobox` uses (at `m`, `var(--lr-size-0-1rem)
var(--lr-size-0-4rem)` and `var(--lr-font-size-sm)`), and inherited or direct public values win.
`--lr-select-tag-bg` (default `var(--lr-color-brand-quiet)`), `--lr-select-tag-color` (default
`var(--lr-color-text)`, `var(--lr-color-on-brand)` under `appearance="accent"`) and
`--lr-select-tag-radius` (default `var(--lr-radius)`) paint the chip, with the same defaults as
`lr-combobox`'s `--lr-combobox-tag-*`.
Mapped hooks `--tag-max-size` (default `var(--lr-size-12rem)`), `--show-duration`, and
`--hide-duration` cap one tag and independently retime the two popup directions. A
`data-lr-motion="reduce"` scope (or `prefers-reduced-motion: reduce`) outranks both, and
`--lr-form-control-transition`, the same way it outranks the shared transition tokens.

The listbox is a floating surface and paints from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`, which falls back to
`--lr-color-surface-overlay`), `--lr-overlay-border` (default
`var(--lr-color-border)`), `--lr-overlay-radius` (default `var(--lr-radius-container)`) and
`--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is declared on `:host`, so one
declaration on `:root` — or on any ancestor, to scope it — retints this listbox together with every
other floating surface; the trigger it drops from is untouched and keeps the hooks below.
The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this listbox belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` (16.0.0) is the same cascading `absolute`/`fixed` override
`<lr-popover>` (`llms/components/lr-popover.md`) documents, read from computed style each time the
listbox is (re)positioned. An explicit `positioning-strategy`/`hoist` on the instance always wins
over it; otherwise it wins over this control's own mirrored `absolute` default. One declaration on
`:root`, a theme, or a single clipping ancestor (an `overflow: hidden` card or scroller) changes
every unset select beneath it instead of authoring `positioning-strategy`/`hoist` on each instance.

The trigger's own resting surface has hooks as of 16.0.0: `--lr-select-trigger-fill` (default
`var(--lr-color-surface)`) and `--lr-select-trigger-border-color` (default
`var(--lr-color-border)`). Both are read by **every** appearance, each falling back to that
appearance's own default (`var(--lr-color-surface-raised)` for `filled`/`filled-outlined`,
`transparent` for `plain`, `var(--lr-color-brand)` for `accent`), so one value retints the trigger
whichever treatment it is wearing. `--lr-select-trigger-hover-border-color` (default: the resting
`--lr-select-trigger-border-color`) moves the edge under the pointer; unset, the hovered border
stays exactly where the resting state left it, as it always has.

The shared field halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow`
while this control is focused — one name for every field-shaped control in the library, so a
halo is configured once instead of per component. It is additive: the focus outline and
border cue are the accessibility answer to focus and are never replaced by it.

The trigger's pointer/open states have component-scoped hooks too:
`--lr-select-trigger-hover-bg` (default `var(--lr-color-brand-quiet)` for the quiet appearances),
`--lr-select-trigger-active-bg` (default a deeper mix from the hover background), and
`--lr-select-open-border-color` (default `var(--lr-color-brand)`). Accent keeps its louder mixed
hover and pressed fallbacks when the hooks are unset, mixed from its own resting fill
(`--lr-select-trigger-fill`, else `--lr-color-brand`). These inline fallbacks let one select be rethemed without
changing the shared brand tokens used by other controls.

`--lr-select-trigger-min-height` is live at **every** tier, the default `m` included, where it is
`2.5rem` — byte-identical to `lr-input`'s and `lr-combobox`'s own `m` floor, so the three controls
agree at that tier. 

`--lr-select-trigger-height` pins an **exact** trigger height — both a floor and a cap — e.g. to
pixel-match a sibling text field in the same toolbar row. It is **undeclared by default**, which is
exactly what keeps the per-tier floor alive; see "exact-height hatches" under `lr-input`. Because
the component never declares it, it can be set inline, from an ancestor, or from an outer-tree
rule. One consequence worth knowing when testing:
`getComputedStyle(el).getPropertyValue('--lr-select-trigger-height')` now reads `''` rather than
`'auto'` — assert the rendered `min-block-size`/`block-size` instead of the property string.

The popup shares `--lr-select-listbox-padding`, `--lr-select-option-padding`,
`--lr-select-option-min-block-size` and `--lr-select-option-radius` across `lr-select`,
`lr-combobox` and `lr-model-select`. Unset, option spacing follows the component's usual size tier.

`--lr-select-option-active-bg` (default `var(--lr-color-brand-quiet)`) recolors the background of a
hovered or keyboard-active `[part='option']` row. Not declared on `:host`, so a value set on any
ancestor is never shadowed — retheme just this row state without hijacking the shared
`--lr-color-brand-quiet` token every other component's own hover/active state also reads. Same
knob `lr-combobox`'s own `--lr-combobox-option-active-bg` provides.

The currently-**selected** row (`[part='option'][aria-selected='true']`) has its own matching set:
`--lr-select-option-selected-bg` (default `transparent`), `--lr-select-option-selected-border-color` and
`--lr-select-option-selected-color` (both default `var(--lr-color-brand)`), and
`--lr-select-option-selected-font-weight` (default `var(--lr-font-weight-semibold)`). Like the
active-bg knob these are inline `var()` fallbacks, not declared on `:host`, so a consumer can
retheme the selected row without hijacking `--lr-color-brand` library-wide. Note the shadow-parts
spec forbids an attribute selector after `::part()` — `::part(option)[aria-selected='true']` is
invalid CSS and never matches — which is exactly why these tokens exist.

`--lr-select-unknown-value-border-style` (default `dashed`) and
`--lr-select-unknown-value-border-color` (default `var(--lr-color-border)`) retheme the dashed border
of an unknown-value chip (a `tag` part whose committed value matches no option) and of the synthetic
`with-unknown-option` listbox row described above under "Unknown committed values"; the
`[part='unknown-value']` note inside them has no border of its own.
`--lr-select-option-badge-bg` (default `var(--lr-color-brand-quiet)`) retints the
`[part='option-badge']` "not in catalog" badge `with-unknown-option` renders on the synthetic
listbox row, independent of the unknown-value chip's border above.

`--lr-select-tag-remove-hover-bg` (default `color-mix(in srgb, currentColor 16%, transparent)`) retints a hovered
`[part='tag__remove-button']`'s background without a `::part(tag__remove-button)` rule; the pressed
state mixes from this same token. Scoped independently of `--lr-select-trigger-hover-bg` and
`--lr-select-option-active-bg` above.

**Optional peer deps:** none.

```html
<lr-select id="sel" label="Fruit" placeholder="Pick one…">
  <lr-option value="a">Apple</lr-option>
  <lr-option value="b" selected>Banana</lr-option>
</lr-select>
<script type="module">
  document
    .getElementById("sel")
    .addEventListener("change", (e) => console.log(e.target.value));
</script>
```

```html
<!-- Multi-select with chips, a cap, and a clear button: -->
<lr-select
  id="tags"
  label="Labels"
  multiple
  with-clear
  max-options-visible="2"
  appearance="filled"
  pill
>
  <lr-option value="bug">Bug</lr-option>
  <lr-option value="docs">Docs</lr-option>
  <lr-option value="perf">Performance</lr-option>
</lr-select>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-select.js";
  const sel = document.getElementById("tags");
  // A custom chip: return a node, and re-declare part="tag" to keep the built-in styling hooks.
  sel.getTag = (option, index) => `${index + 1}. ${option.label}`; // a string renders as text
  sel.addEventListener("change", (e) => console.log(e.currentTarget.value)); // string[] in multiple mode
  sel.addEventListener("lr-clear", () => console.log("selection emptied"));
</script>
```

**Known gotchas:**

- The trigger keeps real DOM focus throughout — the listbox's "active" row is conveyed via
  `aria-activedescendant`, never actual focus, matching the WAI-ARIA "select-only combobox" pattern
  (as opposed to `lr-combobox`'s editable-input pattern).
- While open, live option reorders preserve the active row by option identity. Removing or
  disabling/inerting that option rehomes activity to the nearest available survivor (preferring the
  following row on a tie); removing every available option clears `aria-activedescendant`.
- Keyboard navigation, type-ahead, single-option auto-commit and pointer selection skip disabled,
  hidden and `aria-disabled="true"` options, as well as options with explicit or inherited
  inertness. The corresponding popup rows expose `aria-disabled="true"`.
- The floating listbox participates in Lyra's shared nonmodal overlay stack. Its computed
  `--lr-overlay-stack-index`, Escape owner, capture-phase outside-pointer dismissal, and focus
  handoff follow the newest open overlay rather than DOM order. A single dismissal therefore closes
  only the visual top layer, even when target code stops pointer bubbling.
- No typing-to-filter, but a printable keypress still jumps to (while open) or directly selects
  (while closed) the next available option whose label starts with what's been typed, matching a
  native `<select>`'s own type-ahead; the buffer resets ~500ms after the last keystroke. In closed
  `multiple` mode the bounded search skips already-selected option occurrences and continues to a
  later unselected match, including a distinct row that carries the same public string value.
- `<lr-option value="b" selected>` sets that option's `defaultSelected`, seeds the live selection,
  and supplies the `form.reset()` baseline, mirroring native `<select><option selected>`. Later
  `defaultSelected`/attribute changes update that reset baseline without clobbering a dirty live
  selection; user picks and direct `option.selected` writes remain live-only and never rewrite the
  attribute/default.
- `aria-required` on the trigger reflects `required` immediately; `aria-invalid` and `data-invalid`
  reveal a constraint error after blur, `reportValidity()` or a native submission attempt.
  A silent `checkValidity()` leaves a pristine control unchanged; `form.reset()` restores that state.
  Blurring the trigger (Tab away) closes an open listbox, the same as a native `<select>`'s popup,
  without restoring focus and undoing the browser's native Tab/Shift+Tab destination.
- A failed initial or replacement popup placement closes and conceals the listbox. The next
  opening retries placement; a superseded failure leaves a newer opening intact.
- The trigger's accessible name now checks a host-level `aria-label` attribute first, before falling
  back to `label`/`placeholder`/`"Select"` — a plain `aria-label` on `<lr-select>` is no longer
  silently ignored. Precedence is presence-based: `aria-label=""` remains an explicit empty
  override rather than restoring any fallback; a whitespace-only value is ignored.
- With `autoCommitSingleOption` set, a select with exactly one available option never exposes
  `role="combobox"`/opens a listbox at all — see "Single-option auto-commit" above.
  Testing/automation code that always expects a `role="combobox"` trigger, or that opens the
  listbox before asserting on a row, either needs at least two available options or should leave
  `autoCommitSingleOption` unset to observe the normal dropdown chrome.

---

<a id="date-and-range-controls"></a>

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

`--lr-form-control-focus-outline` (default the standard focus ring) replaces the trigger's keyboard outline, `--lr-form-control-transition` (default `none`) is the shared opt-in border and halo `transition`, `--lr-select-open-shadow` (default `--lr-form-control-focus-shadow`) is the halo while the listbox is open, and `--lr-form-control-label-line-height` (default `inherit`) sets the label line height. Pair a replaced outline with `--lr-form-control-focus-shadow` or a border colour that still marks focus; forced colours always restore the standard ring.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-date-picker` / `lr-date-input` (+ `calendar-core.ts`)

On a range `lr-date-input`, `presets-placement="start"` places the quick-range list at the inline start of the popup calendar; the default `top` keeps it above the calendar.

Import `instantToZonedDate(instant: Date, zone: string): string | null` and
`zonedDateToInstant(iso: string, zone: string, edge?: 'start' | 'end'): Date | null` from
`@aceshooting/lyra-ui/time-zones.js` for the same conversions outside components.
Use `edge: 'end'` for the final millisecond of a day.

The `timeZone` property (attribute `time-zone`) determines the civil day for instant accessors, today and preset anchors.
ISO date strings and optional `startTime` / `endTime` fields stay independent. The explicit
`valueAsLocalDate` and `valueAsUTCDate` accessors always use their named convention.

Set `granularity="month"` or `"year"` on `lr-date-input` to type and submit a single
`YYYY-MM` or `YYYY` period, or choose it in the popup. Bounds and disabled dates must leave
at least one selectable day in the period. With `granularity="week"`, picking or entering a day
in single mode submits the whole week as `YYYY-MM-DD/YYYY-MM-DD` using `first-day-of-week`.
When the effective locale changes the automatic first weekday, the committed week and
submitted form value follow the new calendar.
The default `day` granularity keeps the usual date and range fields. With `months="2"`, the date-input
popup shifts into available space to show both month grids side by side. It stacks the grids
when the viewport or a clipping boundary is too narrow.

Style the `lr-date-input` label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Mirrors the `<wa-date-picker>`/`<wa-date-input>` 3.11 public API under `lr-`. Both
components are **stable**. Values use ISO 8601: `YYYY-MM-DD` (single) or
`YYYY-MM-DD/YYYY-MM-DD` (range).

The date-picker class module also exports three helpers from
`@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js`:

- `projectDisabledDateKeys(value: unknown): readonly string[]` returns frozen ISO date keys from
  a comma/whitespace-separated string or an array of strings and `Date` values. Invalid dates
  are omitted; array input inspects at most its first 10,000 entries without invoking getters.
- `parseDisabledWeekdays(value: unknown): Set<number>` parses comma/whitespace-separated English
  weekday names or digits `0`–`6` (`0` is Sunday), ignoring unrecognized tokens.
- `inclusiveDayCount(from: Date, to: Date): number` counts calendar days between valid dates in
  either order, including both endpoints and avoiding daylight-saving-hour differences.

`lr-date-input` forwards its `strings` to the popup calendar, so `previousMonth`/`nextMonth`
relabel its navigation; the popup's `view` and `focused-date` stay internal.

For `lr-date-input`, host `aria-describedby` targets resolve in the host's root and describe the
native combobox input through element references, before its existing error and hint descriptions.
Replacement, removal, reinsertion, newly resolved IDs, reconnect, and adoption update those
relationships. Removing `label`, `hint`, or `error-text` safely omits that copy while preserving
`null` property readback; later supplied values render normally.

`lr-date-input`'s `clearLabel`, `openLabel`, and `dialogLabel` retain their initial defaults (`''`,
`''`, and `'Choose date'`). Omitted labels localize; explicitly supplied text, built-in English
labels, and empty strings win over `.strings`. Attribute removal restores localization while
preserving `null` readback. The composed calendar applies the same range endpoint and
inclusive-length admission rules as the standalone picker.

An authored host `aria-label` names an enclosing calendar group. Individual month and selection
grids retain their distinct generated period names; changing or removing the purpose label updates
the group without changing a caller-authored host role. Removing the `value` attribute renders an
empty selection safely while preserving `null` readback; a subsequent valid value works normally.

Live constraints repair roving state without moving focus from an unrelated control. If a focused
cell becomes unavailable, focus recovers onto an enabled cell. Explicit distant bounds seed the
bounded automatic search within the permitted domain; a genuinely empty domain has no enabled roving
stop. Selected day and range-endpoint buttons, the selected month/year/decade item, and the
applied preset button retain their foreground/background pairing during hover and press (unset,
their hover and press paint starts from the selected fill); author state-token overrides remain
available. Month/year/decade state buttons
retain the common typography, padding, border reset, and minimum action size.

The `calendar-core.ts` helper `formatISO()` returns an empty string for invalid dates or years
outside `0000`–`9999`, so generated ISO anchors never advertise an unsupported signed or five-digit
year.

The ISO model is proleptic Gregorian in every locale and supports years `0000`–`9999`, including
`0000`–`0099` without JavaScript's `Date` 1900 remap. Navigation anchors remain within that domain;
moving past either boundary leaves a valid roving stop and does not change the selected value. Month/day names and visible day/week digits follow the effective locale while
formatters explicitly select the Gregorian calendar. By default, `lr-date-input` uses locale `formatRange()`
for range presentation and normalizes locale digits plus bidi marks before parsing. Typed text is
read against the locale's own numeric pattern (spaced separators such as Czech `7. 10. 2026`,
suffixes such as Bulgarian `7.10.2026 г.`, year-first orders, and ranges whose shared fields are
collapsed, such as German `07.–09.10.2026`), so the field's own display round-trips to the same ISO
value in every locale. Other all-numeric text is read in the locale's day/month/year order and is
never handed to the engine's `Date.parse()`; text that does not form a complete date is rejected as
bad input.

### `lr-date-picker`

The granular date-input entry loads its calendar when opened. Await `show()` or `updateComplete` before accessing it. The granular date-picker and date-input entries load the time fields on first use of a day range with `with-time`. Await the picker’s `updateComplete` before accessing a newly enabled time field. For server rendering with only granular registrations, import `@aceshooting/lyra-ui/components/lr-time-input.js` alongside the picker to render its nested clock fields on the server.

Inline month-grid calendar, not form-associated (used standalone or embedded inside
`lr-date-input`'s popover).

**Properties:**

- `captionLayout: LyraDatePickerCaptionLayout = 'label'` (`'label'|'dropdown'|'dropdown-months'|
  'dropdown-years'`; attribute `caption-layout`, not reflected; unknown values become `label`) — a
  Lyra extension for the days-view header. `label` keeps the title button, which opens the months
  view; it shows a decorative caret and is described by the localized `datePickerTitleDescription`
  ("Choose month and year"). `dropdown` replaces the title with a native month select
  (`[part="month-select"]`, named by `knownDateMonth`, "Month") and year select
  (`[part="year-select"]`, named by `knownDateYear`, "Year"); `dropdown-months` and `dropdown-years`
  show only that select, with the other part as `[part="month-label"]` text. The previous and next
  buttons stay. Changing a select moves the visible month and emits `lr-view-change` with the new view
  and date. The selected value stays in place. Month names and year
  numerals follow the effective locale. Years run from `min`'s year to `max`'s year, listing at most 100 years on
  each side of the shown year (201 years at most, also between wide bounds); months and years with no
  selectable day are disabled. With `months="2"` only the first month gets the selects. The grid
  keeps its full month-and-year name. `granularity="month"` and `"year"` never show the days view,
  so the layout has no effect there.
- `dayContent` (JS only): `LyraDatePickerDayContent | undefined`
- `granularity: LyraDatePickerGranularity = 'day'` (`'day'|'week'|'month'|'year'`; attribute
  `granularity`, not reflected; unknown values become `day`) — a Lyra extension choosing what one
  pick selects, for a dashboard period filter (Yearly / Monthly / Weekly / Daily):
  - `day` — unchanged behavior.
  - `week` — the days view; activating any day, or clicking its week number, selects the whole
    week of the effective `first-day-of-week` as `YYYY-MM-DD/YYYY-MM-DD` (first and last day;
    locale weeks, not ISO weeks). The week renders as a range, and hovering a day or week number
    previews its row. A week is selectable when at least one of its days is; the value always
    names the full week. In `mode="range"` the first pick proposes the start week's first day and
    the second spans from the earlier week's first day to the later week's last day.
  - `month` — opens on the months view (title still opens years, which drill down to months);
    activating a month commits `YYYY-MM` without drilling down.
  - `year` — opens on the years view (title opens decades); activating a year commits `YYYY`.

  `month` and `year` always select one period: `mode="range"` does not apply to them (the `range`
  custom state is off), and `view` reads back the coarsest view the granularity allows. A full
  `YYYY-MM-DD` value is accepted and read as the period containing it; `selection.from` and
  `valueAsDate` are the period's first day, and `valueAsDate` writes serialize in the current
  granularity. A month or year renders disabled when it contains no selectable day. Removing a
  month or year granularity returns the picker to the days view. `presets`, `minRange` and
  `maxRange` apply to `day` granularity only. Every granularity commits through the cancelable
  `lr-change-request`, and its views keep the keyboard model below (Enter/Space commits a month or
  year instead of drilling down). For an editable field with the same day, week, month or year
  selection, set `granularity` on `lr-date-input`.
- `presets: LyraDateRangePreset[] = []` (JS only, new in 11.0.0) —
  Each preset supplies a label, fixed bounds or a resolver, and an optional ID. Its
  `start` and `end` are ISO `YYYY-MM-DD` and `id` is an optional caller-owned
  correlation key, echoed verbatim on `appliedPreset` and never read by the picker itself.
  **Either bound may be omitted (new in 11.1.0)** to mean an OPEN bound, resolving to
  the picker's `min` / `max` respectively — that is how an "All time" preset is expressed. When the
  corresponding `min`/`max` is unset there is nothing to resolve to (a `value` of
  `YYYY-MM-DD/YYYY-MM-DD` has no unbounded spelling), so that preset's button renders **disabled**
  rather than looking live and doing nothing when pressed. Renders a `[part="presets"]` quick-range button row above the calendar, for the
  dashboard time-filter shape (Today / Last 7 days / Last 30 days / This month / All time).
  **Range mode only** — a preset names two dates, so it is ignored for a single-date picker rather
  than rendering a row that cannot do anything; unset renders nothing at all. Applying one commits
  through the same path a two-click selection uses, so the ISO serialization, the `min`/`max`
  clamping and the `input`-then-`change` pair are identical and a consumer's change handler cannot
  tell them apart. A reversed preset normalizes; a malformed one is ignored rather than clearing the
  current value, so a bad entry in a config-driven list never reads as "the user picked nothing".
  Non-array runtime assignments normalize to the empty collection, and null/non-object entries in
  an otherwise valid array are omitted from the rendered row rather than aborting the calendar. Empty and
  whitespace-only labels are also omitted, preserving named siblings. Explicit endpoints clamp to
  `min`/`max` before admission. Both endpoints must be selectable, and the inclusive length must
  satisfy `minRange`/`maxRange`; invalid outcomes render disabled and do not emit value events.
  Interior dates need not all be enabled. A same-day manual completion obeys those same inclusive
  length limits. Long preset labels wrap in narrow allocations, including unbroken text and RTL.
  The active button carries `aria-pressed="true"` and `data-active`. The same
  `label`/`start`/`end`/`id` shape as `<lr-time-range>`'s `TimeRangePreset`, with ISO dates instead
  of numbers; unlike the time range, a bound may be left open. `appliedPreset` is the caller's own
  entry object on both. Assign a new array to update; mutating an array and assigning it again does not.
- A preset may supply `resolve(now: Date)`, which is called on each activation with the current
  instant, moved to the `today` date when `today` is set. Return `LyraDateRangePresetBounds` with local ISO `start` / `end` dates and optional
  `startTime` / `endTime`, or return `null` to leave the selection alone. The returned dates
  follow the same bounds and range constraints as static presets. Relative presets indicate
  selection by the identity of `appliedPreset`. They do not resolve during render.
- `presetsPlacement: LyraDatePickerPresetsPlacement = 'top'` (attribute `presets-placement`) —
  choose `'start'` for a vertical list at inline start. The calendar wraps below the list when
  there is insufficient width.
- `withTime: boolean = false` (attribute `with-time`) — shows optional time fields in day-range
  mode. The segmented controls use the picker's effective locale for digit and clock display.
  `startTime: string = ''` (attribute `start-time`) and `endTime: string = ''`
  (attribute `end-time`) hold local wall-clock times in `HH:mm`. An empty time is unspecified.
  Choose a start date before editing either time. A same-day range requires chronological times.
  The date-only `value` keeps its ISO form. Both times are available to preset resolvers and
  typed picker events. Clearing the range also clears the times.
- `appliedPreset: LyraDateRangePreset | undefined` (read-only, new in 11.1.0) — the preset whose
  button produced the current `value`, or `undefined` when the range was picked by hand, cleared, or changed externally.
  `clear()` removes identity before synchronous `input`/`change` listeners run; an external value
  change removes identity silently. An accepted preset retains its exact caller-owned source
  identity through its own update. Read it
  inside your own `change`/`input` handler. It exists because a dashboard filter has to persist
  *which* preset is active rather than the pair it froze to: "Last 7 days" must still mean the last
  7 days after tomorrow's reload. That fact is not recoverable from `value` — re-deriving it by
  string-matching is the mapping table `presets` exists to delete, and it is ambiguous anyway
  (Today and This month coincide on the 1st of a month, and a hand-picked range can equal a
  preset's pair by construction). A property rather than an event detail because `input`/`change`
  here are **native** events, deliberately indistinguishable from a manual selection so existing
  handlers need no special case, and a native `Event` cannot carry a detail without changing type
- `disabled: boolean = false` (reflected)
- `disabledDates: string | string[] | Date[] = ''` (attribute `disabled-dates`; the first 10,000
  entries count, and entries that are not days in years 0000–9999 are ignored)
- `disabledDaysOfWeek: string = ''` (attribute `disabled-days-of-week`; names or digits `0`–`6`,
  `0` = Sunday; from script a single integer also works, and any other non-string value disables
  nothing)
- `disableFuture: boolean = false` and `disablePast: boolean = false` (reflected)
- `firstDayOfWeek: LyraDatePickerFirstDayOfWeek = 'auto'` (`'auto'|'sun'|'mon'|'tue'|'wed'|
'thu'|'fri'|'sat'`; attribute
  `first-day-of-week`, reflected)
- `focusedDate: string = ''` (attribute `focused-date`, reflected)
- `frame: LyraFrame = 'card'` (reflected) — container treatment. `card` keeps the padded, filled,
  bordered calendar surface; `plain` removes the background and border, inherits the host's corner
  radius and drops the padding (still settable through `--lr-date-picker-padding`), so a picker
  placed in a surface that already frames it (`lr-popover`, a card, a drawer) draws one frame.
- `isDateDisabled?: (date: Date) => boolean` (JS only)
- `locale: string = ''` (reflected; malformed tags fall back to the platform locale)
- `max: string = ''` and `min: string = ''` (reflected ISO bounds)
- `maxRange: number = 0` and `minRange: number = 0` (attributes `max-range`/`min-range`, reflected;
  positive values count both range endpoints)
- `mode: 'single'|'range' = 'single'` (reflected; unknown values normalize to `single`)
- `months: 1|2 = 1` (reflected; finite values are truncated and clamped to `1..2`)
- `pageBy: 'months'|'single' = 'months'` (attribute `page-by`, reflected)
- `readonly: boolean = false` (reflected) — the value cannot change (day clicks, Enter/Space and
  presets are inert), but the calendar stays navigable: no day is disabled by it, the roving tab
  stop stays on the selected day, month/year paging works, and the grid carries
  `aria-readonly="true"`.
- `size: LyraSize = 'm'` (reflected; the shared `2xs`–`xl` ladder plus
  `small`/`medium`/`large` aliases)
- `timeZone: string = ''` (attribute `time-zone`, not reflected) — IANA reporting zone for the
  instant accessors, today and relative-preset anchors; empty uses the browser zone
- `today: string = ''` (reflected ISO override for deterministic today styling, constraints and
  relative-preset anchors)
- `value: string = ''` (reflected)
- `valueAsDate: Date | null` and `valueAsRange: { from: Date|null; to: Date|null }` (JS-only
  accessors). Set `time-zone="America/New_York"` to read instants in a reporting zone. The range
  starts at the first instant of the start day and ends at the final millisecond of the end day.
  A skipped day or unsupported zone yields a null endpoint. Setters read the instant's calendar
  date in that zone. With no zone, both endpoints retain browser-local midnight. A written endpoint
  outside years 0000–9999 is dropped (a valid start alone becomes a pending range; an invalid start
  clears), and a range object whose fields throw clears the value.
- `valueAsLocalDate: Date | null` / `valueAsUTCDate: Date | null` (JS-only) — the
  single-mode value at browser-local midnight or at UTC midnight (the native
  reading); setters read the given Date's local or UTC calendar fields, `null`/invalid clears, and
  both are silent. The same two names exist on `lr-input`, `lr-time-input`, `lr-date-input` and
  `lr-date-picker`, so code that moves values between them can pick one convention explicitly
- `view: 'days'|'months'|'years'|'decades' = 'days'` (reflected)
- `weekdayFormat: 'narrow'|'short'|'long' = 'short'` (attribute `weekday-format`, reflected)
- `withOutsideDays: boolean = false` and `withWeekNumbers: boolean = false` (reflected). Under
  `week` granularity a week number is a pick target only on a row with an enabled day of an
  editable picker; readonly and disabled pickers preview no pending range or week

PageUp moves to the same day of the previous month, or the nearest enabled day before it (only
when none exists does it move forward, never back to the current day); PageDown looks forward.
Under `forced-colors: active` the keyboard focus ring wins over hover, press, selected, today and
range outlines.

Lyra retains the additive `previousLabel`/`nextLabel` accessible-label overrides and the `selection`
range getter. Their initial readback remains `'Previous month'` and `'Next month'`; omitted labels
localize (`previousMonth`/`nextMonth` in the days view, the generic `previous`/`next` in the
months/years/decades views, which page by 1, 12 and 120 years), while explicit text, the built-in
English labels, and empty strings win over locale and `.strings` copy in every view. Year-range
titles and decade labels use the locale's own range format (`formatRange()`), as `lr-date-input`
does for its ranges. Removing either label attribute restores localized omission while preserving
`null` property readback.

**Methods:** `clear()`, `focus(options?)`, `goToToday()`, and
`goToDate(date: string | Date)`. Valid navigation dates are clamped to `min`/`max`; invalid values
are ignored. `clear()` is a no-op while blank, disabled, or readonly; otherwise it emits `input`,
`change`, then `lr-clear` — the clear sequence every Lyra field uses.

**Keyboard:** The day grid uses one roving Tab stop. Month, year, and decade selection views do the
same: Arrow keys move through their four-column visual grid (with horizontal movement mirrored in
RTL), Home/End move to the first/last enabled period in the current page, and Enter/Space drills
into the focused period. Moving beyond a selection-grid edge opens the adjacent period page;
disabled periods never receive the roving focus. A period is enabled only when it contains at least
one date selectable under the active bounds, past/future limits, disabled dates/weekdays, predicate,
and pending-range limits; activating an unavailable period is a no-op. The previous and next
buttons announce the displayed month or period titles. The cell for today, or for the period
containing today, carries `aria-current="date"` independently of the selection.

**Events:** `lr-change-request` (`detail: { value, previousValue }`) is the one
cancelable event: it is dispatched before a day pick (click, Enter or Space), a week-number click, a
month or year pick under that `granularity`, or a preset button writes `value`, while `value` still holds the current ISO value; in range mode the first click of a
new range proposes the lone start date. `preventDefault()` keeps `value` and `appliedPreset` and
suppresses `input`/`lr-input`/`change`/`lr-change`; a listener may instead resolve the request by
assigning `value` itself, which also suppresses the built-in commit. `clear()` and programmatic
writes request nothing, and a date input keeps its calendar's request inside its popup.
All other events are non-cancelable. `input` is a bubbling/composed native `InputEvent` (including
the first endpoint of a range); `change` is a bubbling/composed native `Event` for committed
values. Their typed aliases `lr-input` and `lr-change` carry writable `value` and optional
`previousValue` strings after the corresponding native event. To change the selection, assign
the picker's `value` property. `lr-focus-day` carries `{ date: Date }`, `lr-view-change` carries `{ view, date }`, and
`lr-clear` (no detail) follows `clear()`'s `input`/`change`. A date input keeps the embedded calendar's
`lr-view-change` inside its popup. With day-range time controls enabled, `lr-change-request`,
`lr-input`, and `lr-change` also include `startTime` and `endTime`. Editing a time proposes the
current ISO date value together with the proposed times and uses the same veto and commit path.

**Slots:** `header`, `previous-icon`, `next-icon`, and `footer`. A dynamic
`day-YYYY-MM-DD` slot is also accepted as a Lyra extension and takes precedence over `dayContent`.
A day showing its built-in number is named by its full localized date. A day showing `dayContent`
output or slotted content is named from that visible content followed by a visually hidden full
date (for example "Payday Wednesday, July 15, 2026"), so the visible text stays in the
accessible name.

**Custom states:** `disabled`, `range`, and `readonly`.

**CSS parts (43):** `date-picker` / permanent compatibility name `base` (tokens on the same
visible shell; both names remain supported), `day`, `day-disabled`, `day-label`, `day-outside`,
`day-placeholder`, `day-range-end`, `day-range-inner`, `day-range-preview`, `day-range-start`,
`day-selected`, `day-today`, `day-weekend`, `footer`, `grid`, `header`, `month`, `month-label`,
`month-select` and `year-select` (the `caption-layout` selects), `months`, `nav`, `next`, `previous`, `title`, `view-cell`, `view-grid`, `view-item`,
`presets` (the quick-range buttons), `preset-button` (one button, marked with `data-active` when
active), `times` (the time-field group), `start-time` and `end-time` (the localized time fields),
`view-item-disabled`, `view-item-selected`, `view-item-today`, `view-row`, `weekday`, `weekdays`,
`weeknumber`, and `weeknumbers`. Lyra additionally retains the existing `week` part.

**Themeable custom properties:** `--lr-date-picker-cell-size` (default `2.25rem`, controls
day-cell/grid-column size; its private default follows the `size` tier — `2xs`/`xs`/`s`/`l`/`xl`;
`m` keeps the default). An inherited or direct public value remains authoritative in every tier.
`--lr-date-picker-padding` (default `var(--lr-space-s)`; `frame="plain"` falls back to `0`),
`--lr-date-picker-bg` (default `var(--lr-color-surface)`) and `--lr-date-picker-border-color`
(default `var(--lr-color-border)`) style the `[part="base"]` calendar surface; `frame="plain"`
paints neither the background nor the border.

**Optional peer deps:** none.

### `lr-date-input`

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in
an inline-start column, sized by `--lr-form-control-label-inline-size` (default `30%`) and
`--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement). Under a coarse pointer the editable text is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

Text field + calendar popover, **form-associated** via the shared `FormAssociated` mixin (`name`,
`value`, `disabled`, `required` all inherited).

**Properties (52):**

- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`
  (reflected) — the library's shared field-surface vocabulary, matching `lr-select`'s trigger and
  `lr-combobox`'s own `appearance`. `outlined` (the default) is a bordered surface; `filled` swaps
  the border for a raised fill; `filled-outlined` keeps both; `plain` drops both; `accent` paints
  a quiet brand tint with a brand border, so the typed date keeps its normal contrast. Every text
  and date field shares this table.
  An unsupported value,
  including a raw attribute/property write outside this type, clamps to the `'outlined'` default
- `appliedPreset: LyraDateRangePreset | undefined` (read-only, new in 12.0.0) — the `presets` entry
  whose button produced the current `value`, or `undefined` when the value was picked on the
  calendar, typed into the field, cleared, or reset. Read it inside your own `change`/`input`
  handler; it is updated before those events are relayed, so a handler observes the preset that
  caused the very commit it is handling, and it is `undefined` while the popover has never been
  opened. Mirrors the nested `lr-date-picker`'s identically-named property across this component's
  shadow boundary, which is where the readback is actually needed: the compact
  text-field-plus-popover shape is the one a dashboard filter uses, the nested picker instance is
  unreachable from outside (a CSS part cannot yield it), and the fact is not recoverable from
  `value` — re-deriving it by string-matching is the mapping table `presets` exists to delete and is
  ambiguous anyway. A property rather than an event detail because `input`/`change` here are
  **native** events that cannot carry one
- `assumeInteractionOn: string[] = ['input']` (JS only) — events that mark the field as
  user-interacted, alongside leaving the field, a clear and a reported validation failure. That
  one flag drives `aria-invalid`, `data-invalid` and `:state(user-valid)`/`:state(user-invalid)`, so
  `[]` stops typing from counting anywhere. Only the array's own string entries are read (the
  first 64).
- `autocomplete: string = ''`
- `dayContent?: LyraDatePickerDayContent` (JS only)
- `dateFormat: LyraDateInputFormat = 'auto'` (attribute `date-format`) controls the text field's
  date order and separators. Choose `DD/MM/YYYY`, `MM/DD/YYYY`, or `YYYY-MM-DD`. For example,
  `<lr-date-input locale="fr" date-format="MM/DD/YYYY" value="2024-06-03">` displays
  `06/03/2024`. Entry follows the selected order, with locale digits or ASCII. Slash formats also
  accept single-digit days and months. Strict ISO dates and ISO ranges remain valid input. A range
  displays both dates in full, separated by an en dash. An empty field shows the selected format
  unless a nonempty `placeholder` supplies other guidance. Calendar controls follow the language.
  The host value, events and form submission carry ISO dates. Removing the attribute, setting
  `auto`, or supplying an unsupported value restores locale formatting.
- `defaultValue: string = ''` (reset value; reflected through the `value` content attribute)
- `disabled: boolean = false`
- `disabledDates: string | string[] | Date[] = ''` and `disabledDaysOfWeek: string = ''` (parsed
  as on `lr-date-picker`)
- `disableFuture: boolean = false` and `disablePast: boolean = false` (reflected)
- `distance: number = 0` (reflected; finite offset from the anchor)
- `firstDayOfWeek: LyraDateInputFirstDayOfWeek = 'auto'` (reflected)
- `form: HTMLFormElement | null` (JS-only FACE owner)
- `granularity: LyraDatePickerGranularity = 'day'` — select one day, a whole week, a month
  (`YYYY-MM`) or a year (`YYYY`). Week granularity submits a day range; month and year select one
  period in either `mode`. Changing it keeps the selected period: a month or year becomes its first
  day (or first month), a day becomes its week, month or year, and a range keeps its first day. A
  week selected in `mode="single"` becomes its first day when `granularity` returns to `day`
- `hint: string = ''`
- `isDateDisabled?: (date: Date) => boolean` (JS only)
- `label: string = ''`
- `max: string = ''` and `min: string = ''` (reflected ISO bounds)
- `maxRange: number = 0` and `minRange: number = 0` (reflected; positive values include both
  endpoints; day ranges only, like the nested picker)
- `mode: 'single'|'range' = 'single'` (reflected)
- `months: 1|2 = 1` (reflected; finite values are truncated and clamped)
- `name: string = ''` (reflected)
- `open: boolean = false` (reflected)
- `pageBy: 'months'|'single' = 'months'` (reflected)
- `pill: boolean = false` (reflected)
- `placement: LyraDateInputPlacement = 'bottom-start'` (reflected; all 12 side/alignment
  placements are accepted; `left*`/`right*` are logical and swap under RTL, as in `lr-time-input`)
- `presets: LyraDateRangePreset[] = []` (JS only, new in 11.1.0) — forwarded verbatim to the nested
  `lr-date-picker`, whose own `presets` documents the semantics (range mode only, open bounds
  resolving to `min`/`max`, unset renders nothing). Forwarded rather than reimplemented because the
  picker lives in this component's shadow root, so a consumer has no route to it. The row's parts
  are re-exported as `presets`/`preset-button`, and `appliedPreset` above reports which entry
  produced the current value
- `presetsPlacement: LyraDatePickerPresetsPlacement = 'top'` (attribute `presets-placement`) —
  places the nested range calendar's preset list above the calendar (`top`) or at its inline
  start (`start`), which widens the popup to fit both only while at least one preset can render
- `readonly: boolean = false` and `required: boolean = false` (reflected)
- `size: LyraSize = 'm'` (reflected; `2xs`–`xl` and aliases)
- `timeZone: string = ''` (attribute `time-zone`) — IANA reporting zone for the instant
  accessors, today and preset anchors; empty uses the browser zone
- `today: string = ''` (reflected ISO override)
- `topLayer: boolean = false` (`top-layer`, reflected) — shows the open calendar popover in the
  browser top layer where the native Popover API exists, so it paints above a sibling stacked over
  a fixed/sticky, `z-index`ed header the field sits in. The popover is then placed `fixed`; no DOM
  node moves, and anchoring, RTL, focus, Escape and transitions are unchanged. It leaves the top
  layer once it settles closed; changes apply live while open. Same contract as `lr-popover`'s
  `top-layer`; without Popover API support it keeps its ordinary `z-index`.
- `validationTarget: HTMLElement | undefined` (JS only) — writable native-validity focus anchor.
  It defaults to the internal input after first render; assign another element to override it, or
  assign `undefined` to restore the internal input
- `validators: LyraDateInputValidator[] = []` (JS only) — each entry may be a
  `(value, input) => void | boolean | string | ValidityStateFlags` function, an object with
  `validate(value, input)` returning that same result vocabulary, or a Web Awesome-compatible
  object with `checkValidity(input)`. The mapped object returns
  `{ isValid, message, invalidKeys }`, where `invalidKeys` names `ValidityState` flags; it may also
  expose `observedAttributes` and a string or callback `message`. Changing any listed host
  attribute automatically runs validity again. `isValid: true` passes. Otherwise the listed flags
  are set (`customError` is used when the list is empty) and the returned message wins over the
  validator-level fallback.
- `value: string = ''` (JS property)
- `valueAsDate: Date | null` and `valueAsRange: { from: Date|null; to: Date|null }` (JS-only
  accessors). Set `time-zone="America/New_York"` to read instants in a reporting zone. The range
  starts at the first instant of the start day and ends at the final millisecond of the end day.
  A skipped day or unsupported zone yields a null endpoint. Setters read the instant's calendar
  date in that zone. With no zone, both endpoints retain browser-local midnight. A written endpoint
  outside years 0000–9999 is dropped (a valid start alone becomes a pending range; an invalid start
  clears), and a range object whose fields throw clears the value.
- `valueAsLocalDate: Date | null` / `valueAsUTCDate: Date | null` (JS-only) — the
  single-mode value at browser-local midnight or at UTC midnight (the native
  reading); setters read the given Date's local or UTC calendar fields, `null`/invalid clears, and
  both are silent. The same two names exist on `lr-input`, `lr-time-input`, `lr-date-input` and
  `lr-date-picker`, so code that moves values between them can pick one convention explicitly
- `weekdayFormat: 'narrow'|'short'|'long' = 'short'` (reflected)
- `withClear: boolean = false`, `withHint: boolean = false`, and `withLabel: boolean = false`
- `clearable: boolean = false` (reflected) — the spelling `lr-input`, `lr-select` and `lr-combobox`
  use for the clear action; equivalent to `withClear`, and either one renders it
- `withOutsideDays: boolean = false` and `withWeekNumbers: boolean = false` (reflected)

Lyra retains additive native-wrapper and form-chrome properties: `placeholder`, `locale`,
`errorText`, `accessibleLabel` (attribute `aria-label`), `clearLabel`, `openLabel`, `dialogLabel`,
`spellcheck`, `autocapitalize`, boolean `autocorrect` (the string `autoCorrect` is removed; attribute `autocorrect="on|off"`),
`inputMode: string = ''` (attribute `inputmode`, lowercase `inputmode` property alias),
`enterKeyHint: string = ''` (attribute `enterkeyhint`, lowercase `enterkeyhint` property alias), the host `name`, which is also
forwarded to the internal text input (as it is on `lr-otp-input`), and the reflected
`customError: string | null` (attribute `custom-error`). `withLabel` and `withHint` are SSR hints:
they force those slot wrappers into the first render so server output and hydration have the same
structure even before assigned-slot state is observable. The shared Lyra FACE contract also
reflects `disabled` and accepts a `form` content-attribute owner ID in addition to the
element-valued `form` IDL.

**Methods:** `blur()`, `clear()`, `focus(options?)`,
`formStateRestoreCallback(state)`, `hide()`, `resetValidity()`, `setCustomValidity(message)`, and
`show()`. The shared form contract additionally exposes `getForm()`, `checkValidity()`, and
`reportValidity()`; Lyra's native wrapper also exposes `click()`. `show()` and `hide()` return promises that settle after their corresponding transition;
they do nothing when already settled, and respect cancellation of their request event. `clear()`
is a no-op while blank, disabled, or readonly; otherwise it emits `input`, then `change`, then
`lr-clear`. The clear button runs the same sequence and then
returns focus to the text field; `clear()` itself leaves focus where it is. Lyra also retains native-wrapper `select()`, `setSelectionRange()`, and `setRangeText()`.
The nested calendar (`::part(date-picker)`) is rendered only while the popup is open or closing,
so a page of closed date inputs carries no hidden calendars; each opening starts from the value's
month.
The text input is itself the popup-opening combobox owner: it exposes `role="combobox"`,
`aria-haspopup="dialog"`, and explicit `aria-controls`/`aria-expanded` alongside the expand button.
Host focus/click/show/clear calls are synchronous no-ops as soon as direct or fieldset disablement
starts, including before Lit has updated the inner native controls.

**Getters:** `input: HTMLInputElement | undefined` — the internal native `<input>`, for direct DOM
access.

**Selection properties:** `selectionStart`, `selectionEnd`, and `selectionDirection` mirror the
internal native date input.

**Events:** `input` is an `InputEvent`, `change` is an `Event`, and their typed aliases
`lr-input` and `lr-change` carry `{ value, previousValue }` in ISO form. During an uncommitted text edit both refer to the committed date. `focus`/`blur` are
`FocusEvent`s preserving `relatedTarget`; each is dispatched exactly once from the host and is
bubbling, composed, and non-cancelable. `show()` and `hide()` emit cancelable `lr-show`/`lr-hide` requests. Assigning `open` or changing the attribute commits the state directly without request or after-events.
`lr-after-show`/`lr-after-hide` are non-cancelable and fire after rendering and popup animations
settle. A close forced by disabling `lr-date-input` (directly or through a `<fieldset>`) or making
it `readonly` still emits `lr-hide`, but non-cancelable, so a listener cannot hold the calendar open
over a control that can no longer be used. `lr-clear` is non-cancelable. `lr-invalid` **is**
cancelable: `preventDefault()` on it suppresses the browser's native validation bubble and
`reportValidity()`'s focus/scroll of this control, without making the control valid — see "The
validity alias is cancelable in 8.0.0" above.

An outside press closes the calendar through the overlay stack: a press inside a higher stacked
surface (a dialog, a popover, another field's open popup) closes that surface first and leaves this
calendar open. A disabled or readonly field leaves Alt+ArrowDown to the platform and ignores the
nested calendar's commits, and never reports `aria-invalid="true"` from its own validity.

**Slots (10):** `clear-icon`, dynamic `day-YYYY-MM-DD`, `end`, `expand-icon`, `footer`, `hint`,
`label`, `next-icon`, `previous-icon`, and `start`. Lyra additionally retains `error`, which
overrides `errorText`.

The editable input shrinks first in a constrained row. While a `start` or `end` adornment is shown
it keeps a four-character floor, so a short adornment keeps its content width; without one it
yields entirely to the clear and calendar actions. Adornments are sized to their content, each
capped at 40%, and ellipsize unbroken content. Clear and calendar actions retain their fixed
target, so a row with an adornment that is narrower than those actions plus the floor overflows
rather than collapsing the field.

**Custom states:** `blank`, `disabled`, `open`, and `range`; the shared form-associated mixin also
exposes its validity states. The host carries `data-invalid` while it is invalid after interaction,
the attribute every Lyra field publishes next to `:state(user-invalid)`.

**CSS parts (21):** `clear-button`, `date-input`, `date-picker`, `presets` and `preset-button`
(forwarded from the nested `lr-date-picker` via `exportparts`, so the quick-range row is styleable
from outside — new in 11.1.0), `end`, `expand-button`,
`expand-icon`, `form-control`, `form-control-input`, `form-control-label`, `hint`, `input`,
`input-wrapper`, `popup`, `range-separator`, `segment`, `segment-literal`, `start`, permanent
compatibility name `base` (a nested wrapper inside `date-input`), and permanent compatibility name
`label` (the inner label-content wrapper inside `form-control-label`). Lyra additionally retains
`error`. Every nested `lr-date-picker` part is also forwarded under a `date-picker__` prefix, the
names Web Awesome's date input exports, which exist only while the calendar is rendered:
`date-picker__date-picker`, `date-picker__day`, `date-picker__day-disabled`,
`date-picker__day-label`, `date-picker__day-outside`, `date-picker__day-placeholder`,
`date-picker__day-range-end`, `date-picker__day-range-inner`, `date-picker__day-range-preview`,
`date-picker__day-range-start`, `date-picker__day-selected`, `date-picker__day-today`,
`date-picker__day-weekend`, `date-picker__footer`, `date-picker__grid`, `date-picker__header`,
`date-picker__month`, `date-picker__month-label`, `date-picker__months`, `date-picker__next`,
`date-picker__previous`, `date-picker__title`, `date-picker__view-cell`, `date-picker__view-grid`,
`date-picker__view-item`, `date-picker__view-item-disabled`, `date-picker__view-item-selected`,
`date-picker__view-item-today`, `date-picker__view-row`, `date-picker__weekday`,
`date-picker__weekdays`, `date-picker__weeknumber`, `date-picker__weeknumbers`
(`::part(date-picker__day-selected)`). `date-picker__date-picker` is the picker's own root, the
replacement for Web Awesome's deprecated `date-picker__base`.

On `lr-date-input`, `--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**Form value and validation:** a complete range submits `YYYY-MM-DD/YYYY-MM-DD`. A first range
endpoint remains visible in `value` but contributes the empty string to `FormData` until the second
endpoint is selected. `min`/`max`, past/future limits, disabled dates/weekdays, the predicate,
range length, `required`, and configured validators all feed FACE validity. Reset and state restore
use the same normalization path as direct property writes.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described above, not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-date-input-padding-block` (default
`--lr-form-control-padding-block`) pads the native text input; `--lr-date-input-padding-inline`
(default `--lr-form-control-padding-inline`) pads the row. `--lr-date-input-font-size` defaults to
`--lr-form-control-font-size`. The row floor `--lr-date-input-control-min-height` defaults to
`--lr-form-control-height`. All four defaults follow the shared size ladder, including
`small`/`medium`/`large` aliases and inherited `--lr-theme-form-control-height-*` overrides.
Inherited or direct public values win. `pill` changes the private radius default to
`--lr-radius-pill`; a public `--lr-date-input-radius` still wins. `--lr-date-input-color`
(default `inherit`) recolors the row's own text. Every appearance keeps that inherited default:
`appearance="accent"` paints the quiet `--lr-color-brand-quiet` tint, on which the typed date
keeps its normal contrast.

Calendar and clear actions fit inside the selected row height while retaining at least 24×24
CSS-pixel targets. At the default root size, rows measure 32/36/40/56px for s/m/l/xl; 2xs and xs
grow to 26px to accommodate the 24px action plus the row borders. Custom content or font metrics
can grow an unconstrained row. A theme setting the small tier to 36px produces a 36px date row.
`--lr-date-input-control-height` remains undeclared by default and pins an exact row height when
set. If it forces a row below its target size, the action overflows instead of shrinking.

The mapped `--show-duration` and `--hide-duration` hooks independently retime the popup's enter
and exit transitions; both take a time and default to `var(--lr-duration-fast)`. A closing popup
ignores presses while its exit plays. Clear and calendar action
resting colour is `--lr-date-input-action-color` (default `var(--lr-color-text-quiet)`); their
state hooks are `--lr-date-input-action-hover-color`, `--lr-date-input-action-hover-bg`, and
`--lr-date-input-action-hover-radius` (defaults: text, transparent, and the input radius), plus
`--lr-date-input-action-active-color`, `--lr-date-input-action-active-bg`, and
`--lr-date-input-action-active-radius` for the pressed state. They inherit from theme ancestors;
direct values on `lr-date-input` win without retuning library-wide tokens.

The calendar popup uses the shared floating-surface hooks: `--lr-overlay-surface` (default
`var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-radius` (default `var(--lr-radius-container)`).
Set them on the control or an ancestor to retune the calendar popup without changing the input
row. Its default border retains the form control's boundary contrast.

`--lr-positioning-strategy` (16.0.0) — the calendar popup reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-date-input>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset date input beneath it.

**Optional peer deps:** none.

```html
<lr-date-input
  id="di"
  label="Start date"
  with-clear
  name="start"
></lr-date-input>
<script type="module">
  const di = document.getElementById("di");
  di.value = "2026-07-10";
  di.addEventListener("change", () => console.log(di.value)); // ISO string
</script>
```

`calendar-core.ts` exports the pure date math both components share (**internal — not re-exported
from the package root**, but worth knowing when reasoning about behavior): `parseISO`, `formatISO`,
`isSameDay`, `addMonths`, `addMonthsClampingDay(date, n)` (like `addMonths` but clamps the result to
the target month's last day instead of overflowing into the month after — e.g. Jan 31 + 1 month
lands on Feb 28/29, not Mar 3; backs `lr-date-picker`'s PageUp/PageDown), `clampDate`,
`monthMatrix(year, month, firstDayOfWeek)`, `weekdayLabels(firstDayOfWeek, format, locale)`,
`monthTitle(year, month, locale)`, `resolveFirstDayOfWeek(value, locale?)`,
`normalizeCalendarMode(value)`, `normalizeCalendarMonths(value)`, `normalizeWeekdayFormat(value)`,
and `dateTimeFormat(locale, options)`.

**Known gotchas:**

- `first-day-of-week="auto"` now derives from `locale` when the runtime's `Intl.Locale` exposes
  week-info (`weekInfo`/`getWeekInfo()`, still shifting between engines) — `resolveFirstDayOfWeek()`
  only hardcodes Sunday as the fallback when that isn't available or `locale` is unset. A
  French/German-locale user with a supporting runtime now gets the Monday-first grid their OS would
  show; on an older runtime it still falls back to Sunday-first silently. **If you need a guaranteed
  locale-correct week start regardless of runtime**, pass an explicit
  `first-day-of-week="mon"` (accepted values: `sun`/`mon`/`tue`/`wed`/`thu`/`fri`/`sat`).
- Runtime attribute/property inputs are normalized before calendar math or `Intl` formatting:
  unsupported modes and weekday formats use their documented defaults, month counts cannot exceed
  the two-grid API, malformed locale tags use the platform locale, and invalid `Date` objects do
  not replace the current view.
- (date-input only) — opening the calendar does not move focus into it: `Alt+ArrowDown` leaves focus
  on the text input, and the expand button keeps focus when clicked. The focused opener is
  remembered. Escape and a finalized calendar selection close the popup and return focus to that
  same connected element; a direct `.open = false` also restores it when focus would otherwise
  remain inside the now-hidden popup. Outside-pointer dismissal deliberately leaves focus at the
  clicked target.
- (date-input only) — typing an unparseable string and blurring/committing sets `badInput` via
  `internals.setValidity()` and reverts the displayed text to the last valid commit. The visible
  `<input part="input">` mirrors `required` through native `required`/`aria-required` and exposes
  touched outer validity through `aria-invalid`; this includes required, bad-input, and range
  failures owned by the form-associated host. A host `aria-label` is reactively forwarded to the
  input, including later changes/removal, and takes precedence over the component's
  label/placeholder fallback. Native validation attempts reveal `aria-invalid`; `form.reset()`
  clears that touched presentation. A parseable typed date outside an active bound is committed
  instead and reports the precise `rangeUnderflow`/`rangeOverflow` state.
- (date-input only) — declarative, IDL, reset, and restored values are sanitized to exact ISO dates:
  calendar-invalid or malformed strings become `''` (and therefore `valueMissing` when required),
  while valid dates outside `min`/`max` or `disable-past`/`disable-future` remain submitted and expose
  `rangeUnderflow`/`rangeOverflow`. Changes to these constraints, `mode`, and `readonly` recompute
  validity synchronously; range mode validates both endpoints.
- The grid keyboard pattern (Arrow/PageUp/PageDown/Home/End navigation with correct focus
  sequencing) is implemented correctly and safe to rely on, as is the selected/range-day text color
  (`--lr-date-picker-selected-color`, defaulting to `--lr-color-on-brand`, not a hardcoded literal).
  Override selected background and foreground together to preserve contrast.

**Additional API surface:**

- `--lr-date-picker-month-gap` — Gap between visible months. Default: `var(--lr-space-l)`.
- `--lr-date-picker-header-gap` — Month-header child gap. Default: `var(--lr-space-s)`.
- `--lr-date-picker-radius` — Calendar and control corner radius. Default: `var(--lr-radius)`.
- `--lr-date-picker-nav-hover-bg` — Hover background of the previous/next month-navigation buttons.
  Default: `var(--lr-color-brand-quiet)`. An inline `var()` fallback rather than a `:host`
  declaration, and the rule wraps its selector in `:where()` so a consumer's own
  `::part(previous):hover` still wins without `!important`.
- `--lr-date-picker-nav-active-bg` — Pressed navigation background; defaults to the hover color
  mixed by `--lr-color-mix-active`.
- `--lr-date-picker-preset-hover-bg`, `--lr-date-picker-preset-pressed-bg`, and
  `--lr-date-picker-preset-selected-bg` — hover, pressed, and currently-selected paint for a
  `presets` quick-range button. Defaults are `var(--lr-color-brand-quiet)`, that hover colour mixed
  by `--lr-color-mix-active`, and `var(--lr-color-brand)` respectively. Across `<lr-date-picker>`
  and `<lr-time-range>`, `preset-selected-*` is the applied preset, `preset-pressed-*` the press, and
  `preset-hover-*` the hover.
- `--lr-date-picker-preset-selected-border-color` (default `var(--lr-color-brand)`) and
  `--lr-date-picker-preset-selected-color` (default `var(--lr-color-on-brand)`) independently
  theme a selected preset's border and foreground; the selected background token controls only its
  background.
- `--lr-date-picker-preset-hover-border-color` (default `var(--lr-color-brand)`),
  `--lr-date-picker-preset-pressed-border-color` (default an active-state mix of
  `var(--lr-color-brand)`) and `--lr-date-picker-preset-selected-border-color` (default
  `var(--lr-color-brand)`) — the border color of
  a hovered, pressed and selected quick-range button.
- `--lr-date-picker-title-hover-color`, `--lr-date-picker-title-active-color`,
  `--lr-date-picker-title-active-bg`, and `--lr-date-picker-title-active-radius` — Month-title
  hover/press paint and pressed shape; defaults to brand, brand, brand-quiet, and
  `var(--lr-date-picker-radius)` respectively.
- `--lr-date-picker-day-hover-bg` and `--lr-date-picker-day-active-bg` — Day hover/press
  backgrounds; the pressed default mixes the hover hook by `--lr-color-mix-active`.
- `--lr-date-picker-day-outside-color`, `--lr-date-picker-today-outline`,
  `--lr-date-picker-disabled-color`, and `--lr-date-picker-disabled-opacity` — adjacent-month,
  today, and disabled-day paint; defaults preserve the quiet-text, brand, and shared disabled
  tokens.
- `--lr-date-picker-range-bg`, `--lr-date-picker-range-preview-bg`, and
  `--lr-date-picker-range-color` — range-interior, pending-preview, and adjacent-month range text
  paint. The preview defaults to the range background hook.
- `--lr-date-picker-selected-bg` and `--lr-date-picker-selected-color` — selected day and range
  endpoint paint; defaults to brand/on-brand.
- `--lr-date-picker-view-hover-bg`, `--lr-date-picker-view-active-bg`,
  `--lr-date-picker-view-selected-bg`, `--lr-date-picker-view-selected-color`,
  `--lr-date-picker-view-today-outline`, and `--lr-date-picker-view-disabled-opacity` — the
  corresponding month/year/decade selection-view states, independently themeable from day cells.
- `--lr-date-input-placeholder-color` — Placeholder text color. Default: `var(--lr-color-text-quiet)`.
- `--lr-date-input-gap` — Gap between input-row children. Default: `var(--lr-space-xs)`.
- `--lr-date-input-radius` — Input-row corner radius. Default: `var(--lr-radius)`.
- `--lr-date-input-focus-border-color` — Focused row border color. Default: `var(--lr-color-brand)`.
- `--lr-date-input-fill` — Resting input-row background, public since 16.0.0 (the radius beside it
  always was). Default: `var(--lr-color-surface)`, or `var(--lr-color-surface-raised)` under the
  `filled`/`filled-outlined` treatments; a value set here wins over every treatment.
- `--lr-date-input-border-color` — Resting input-row border color. Default:
  `var(--lr-color-border)`, or `transparent` under `filled`.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` while the row
  holds focus. Default: `none`. Additive — the focused brand border is never replaced by it.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

---

## `lr-date-time-input`

Experimental form-associated field for one date and time. The calendar and segmented time editor
follow the field's effective locale. Both editors contribute to one form value under `name`.

```html
<lr-date-time-input name="expiresAt" label="Expires at" time-zone="Europe/Paris"
  value="2026-06-15T12:30:00Z" min="2026-06-15T12:00:00Z" required></lr-date-time-input>
```

Import `@aceshooting/lyra-ui/components/lr-date-time-input.js`. Server rendering emits the
host, and its calendar and time editor render when the browser upgrades the element.

**Properties:**

- `value: string = ''` — live ISO value. Without a zone it carries a local date and time
  (`YYYY-MM-DDTHH:mm[:ss[.sss]]`; fractional seconds a fine `step` allows are kept). With a zone
  it carries an ISO instant in UTC with a `Z` suffix.
- `defaultValue: string = ''` — reset value, supplied by the markup's `value` attribute.
- `timeZone: string = ''` (attribute `time-zone`) — IANA zone for displaying and editing an
  instant. Local times in a daylight-saving gap are invalid. New entries that fall in a
  repeated hour use the earlier instant. Changing between named zones keeps the same instant
  and updates the calendar and clock to the new zone.
- `min` and `max` bound the value (inclusive). Each accepts a local date-time or an instant
  with `Z` or an explicit offset. Local date-times are read in `timeZone`; instants keep their
  moment and are compared on the wall clock of `timeZone`, or of the browser's zone when no zone
  is set. So `min=${new Date().toISOString()}` on an unzoned field rejects past local times in
  every zone. The bounds' dates also disable out-of-range days in the calendar popup.
- Without a zone, an assigned `value` instant (`Z` or an offset) is likewise converted to the
  browser's local date and time.
- `step: number | 'any' = 60` — allowed interval in seconds from `min`, the default value, or
  the epoch. Use `'any'` to allow any supported time.
- `name`, `required`, `disabled`, `readonly`, `label`, `hint`, and `errorText` follow the
  form control conventions; validity follows a `readonly` write at once. `locale` and `strings`
  support localized editing and validation, and a registered custom message locale reaches both
  editors.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name for the
  editor group.

- `customError` (attribute `custom-error`) supplies a validation message that survives form reset.

**Events:** native `input` and `change` notifications and their typed aliases `lr-input`
and `lr-change` with `{ value, previousValue }`; `lr-invalid` reports invalid form
submission. Use the field validity API (`validity`, `validationMessage`, `checkValidity()`,
`reportValidity()`, and `setCustomValidity()`) for constraint feedback. The browser's validation
bubble anchors to the date editor. The editors' own popup, clear and validity events
(`lr-show`, `lr-hide`, `lr-clear`, …) stay inside the field. A `value` written from an `lr-input`
listener reaches both editors at once, so the same gesture's `lr-change` keeps it.

A host `aria-describedby` or `ariaDescribedByElements` describes the editor group ahead of its
hint and error (see External descriptions in the forms guide). While the field matches
`:state(user-invalid)`, both editors take `--lr-form-control-invalid-border-color`. It also publishes
`disabled`, `required`, `optional`, `valid`, `invalid` and `user-valid`, like every form control.

**Slots:** `label`, `hint`, and `error` supply field chrome.

**CSS parts:** `form-control` groups the field and its chrome, `form-control-label` wraps its
`label`, `base` holds the editors, and `date` and `time` expose the respective editor hosts.
`hint` and `error` hold supporting text and validation feedback.

**Methods:** `focus()` focuses the date editor, `blur()` blurs the editor holding focus, and
`click()` activates the date editor when enabled. `getForm()` returns the owning form.
`resetValidity()` clears the custom error and evaluates the current field constraints.

The caption supports `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`,
`--lr-form-control-label-color`, `--lr-form-control-label-line-height`, `--lr-form-control-label-text-align`,
`--lr-form-control-label-text-transform`, and `--lr-form-control-label-gap`. Use
`--lr-form-control-required-content`, `--lr-form-control-required-color`, and
`--lr-form-control-required-offset` to style its required marker.

## `lr-textarea`

The textarea uses native first-strong text direction when populated. An empty field inherits direction. Explicit host `dir="ltr"` or `dir="rtl"` overrides value-based direction. Labels and controls follow the surrounding layout.

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in
an inline-start column, sized by `--lr-form-control-label-inline-size` (default `30%`) and
`--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement). Under a coarse pointer the editable text is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

`--lr-textarea-placeholder-color` styles the native placeholder and defaults to `--lr-color-text-quiet`.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

A multiline plain-text input primitive, form-associated (participates in native `<form>`
submission/validation/reset via `name`/`value`/`disabled`/`required`/`checkValidity()`/
`reportValidity()`). Ships an opt-in `label`/`hint`/`errorText` form-control chrome mirroring
`lr-select` -- left unset, none of it renders.

Removing `label`, `hint`, `help-text`, or `error-text` safely omits the corresponding content while
preserving native `null` property readback. Explicit empty strings stay empty; later supplied text
renders normally.

Changing own `disabled` from true to false in the same task that disables an ancestor fieldset keeps
the native editing control effectively disabled. The enabled first-legend exception and explicit
own-disabled state retain their native meaning; validity and form submission follow the effective
disabled state.

```html
<lr-textarea placeholder="Notes" rows="4"></lr-textarea>
<lr-textarea
  label="Bio"
  maxlength="280"
  with-count
  appearance="outlined"
  size="s"
  resize="auto"
></lr-textarea>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-textarea.js";
  const bio = document.querySelector('lr-textarea[label="Bio"]');
  await bio.updateComplete; // both calls are no-ops before the first render
  bio.scrollPosition({ top: 0 }); // pin a restored draft back to the top
  console.log(bio.scrollPosition()); // -> { top: 0, left: 0 }
</script>
```

### Properties

| Property                 | Attribute                  | Type                                                                 | Default      | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------ | -------------------------- | -------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `value`                  | `value`                    | `string`                                                             | `''`         | The current text value.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `defaultValue`           | `value` / `default-value`  | `string`                                                             | `''`         | Reset value. The Shoelace attribute alias and the native-style `value` content attribute share the same reset engine.                                                                                                                                                                                                                                                                                                                                                                                            |
| `rows`                   | `rows`                     | `number`                                                             | `4`          | Visible text rows (mapped default).                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `resize`                 | `resize`                   | `'none' \| 'vertical' \| 'horizontal' \| 'both' \| 'auto'`           | `'vertical'` | Native CSS `resize` behavior, plus `'auto'` (`ResizeObserver`-driven grow-to-content, no manual handle). An invalid runtime value falls back to `'vertical'`; `'auto'` maps native CSS resize to `none`.                                                                                                                                                                                                                                                                                                         |
| `size`                   | `size`                     | `LyraSize`                                                           | `'m'`        | Visual size on the shared control ladder — the same scale as `lr-input`/`lr-select`/`lr-button`, and both spellings of every tier are accepted (`2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`). Governs the field's padding, font size and corner radius. Reflected.                                                                                                                                                                                                                                  |
| `appearance`             | `appearance`               | `'accent' \| 'filled' \| 'outlined' \| 'filled-outlined' \| 'plain'` | `'outlined'` | Visual treatment of the field. The mapped default is the surface fill with a border; every value paints like `lr-input`'s vocabulary. Reflected.                                                                                                                                                                                                                                                                                                                                                                      |
| `filled`                 | `filled`                   | `boolean`                                                            | `false`      | Shoelace alias for the filled treatment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `pill`                   | `pill`                     | `boolean`                                                            | `false`      | Fully rounded field corners, matching `lr-input`'s/`lr-select`'s own `pill` — both upstreams ship it on their textarea, so a mechanical tag rename must not drop it. It changes the private radius default to `--lr-radius-pill`, so an inherited or direct `--lr-textarea-radius` stays authoritative. Most useful on a one- or two-row field: a tall multi-line surface with fully rounded ends wastes its first and last line's inline space, which is why it is opt-in rather than tied to `size`. Reflected. |
| `withCount`              | `with-count`               | `boolean`                                                            | `false`      | Renders a character count below the field, inside `[part="footer"]`. With `maxlength` set it counts _down_ the remaining characters instead of up from zero. Reflected.                                                                                                                                                                                                                                                                                                                                          |
| `placeholder`            | `placeholder`              | `string`                                                             | `''`         | Placeholder text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `readonly`               | `readonly`                 | `boolean`                                                            | `false`      | Native read-only behavior: prevents user edits while preserving focus, selection/copy, form submission, and silent programmatic editing methods. Reflected.                                                                                                                                                                                                                                                                                                                                                      |
| `label`                  | `label`                    | `string`                                                             | `''`         | Visible label text. Unset: no label chrome renders.                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `hint`                   | `hint`                     | `string`                                                             | `''`         | Hint text below the field.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `helpText`               | `help-text`                | `string`                                                             | `''`         | Shoelace alias for `hint`; `hint` wins when both are set.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `withLabel` / `withHint` | `with-label` / `with-hint` | `boolean`                                                            | `false`      | SSR slot-presence hints; neither is required for hydrated client-side slot detection.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `errorText`              | `error-text`               | `string`                                                             | `''`         | Error text below the field, rendered before slotted `error` content. The field never renders its own `validationMessage`; style `:state(user-invalid)` or the `data-invalid` host attribute (invalid after interaction).                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `customError`            | `custom-error`             | `string \| null`                                                     | `null`       | Reflected consumer-supplied validation message. A non-empty value blocks submission until `setCustomValidity('')` clears it.                                                                                                                                                                                                                                                                                                                                                                                     |
| `accessibleLabel`        | `aria-label`               | `string \| null`                                                     | `null`       | An empty string clears the name. Whitespace alone falls back to the visible label, placeholder, or localized name.                                                                                                                                                                                                                                                                                                              |
| `spellcheck`             | `spellcheck`               | `boolean`                                                            | `true`       | Forwarded to the native `<textarea>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `autofocus`              | `autofocus`                | `boolean`                                                            | `false`      | Forwarded to the native `<textarea>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `title`                  | `title`                    | `string`                                                             | `''`         | Forwarded to the native `<textarea>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `autocapitalize`         | `autocapitalize`           | `string`                                                             | `''`         | Forwarded to the native `<textarea>`; empty omits the attribute.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `autocorrect`            | `autocorrect`              | read: `boolean`; write: `boolean \| string`                          | `true`       | Forwarded to the native `<textarea>` (Safari/WebKit-specific). Reads are always boolean. Boolean writes preserve Web Awesome's IDL; Shoelace-compatible string writes normalize `off`/`false` to `false` and every other string to `true`. The HTML attribute uses canonical `on`/`off`. When the host attribute is absent and the state remains at its `true` default, the internal attribute is omitted so the browser keeps its default behavior.                                                             |
| `wrap`                   | `wrap`                     | `'hard' \| 'soft' \| 'off'`                                          | `'soft'`     | Native line-wrapping/submission behavior.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `autocomplete`           | `autocomplete`             | `string`                                                             | `''`         | Forwarded to the native `<textarea>`; empty omits the attribute.                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `inputMode`              | `inputmode`                | `string`                                                             | `''`         | Virtual-keyboard input hint forwarded to the native `<textarea>`.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `enterKeyHint`           | `enterkeyhint`             | `string`                                                             | `''`         | Virtual-keyboard Enter-key hint forwarded to the native `<textarea>`.                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `minlength`              | `minlength`                | `number \| undefined`                                                | `undefined`  | Minimum text length; forwarded to the native `<textarea>` and reported as `validity.tooShort`.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `maxlength`              | `maxlength`                | `number \| undefined`                                                | `undefined`  | Maximum text length; forwarded to the native `<textarea>` (which also stops typing past it) and reported as `validity.tooLong`.                                                                                                                                                                                                                                                                                                                                                                                  |
| `debounce`               | `debounce`                 | `number \| undefined`                                                | `undefined`  | How long (ms) to wait after the last keystroke before emitting one `lr-input-settled`, while `input`/`lr-input` keep firing per keystroke as before. Omitted, `0`, or non-finite means no debounce: `lr-input-settled` never fires. A pending debounce is flushed immediately by `change`/Enter/blur and cancelled with no stray settle by disconnection, by form reset, and by a programmatic `value` write that changes the value. A write of the value already held leaves it pending, so a framework binding that writes the just-typed value back on each render (the controlled-input pattern) still settles. Shares its `DebounceController` primitive with `lr-filter-bar`'s own per-filter `debounce` and with `lr-input`'s identical property. |
| `name`                   | `name`                     | `string`                                                             | `''`         | Form field name.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `disabled`               | `disabled`                 | `boolean`                                                            | `false`      | Disables the control.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `required`               | `required`                 | `boolean`                                                            | `false`      | Participates in native constraint validation.                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

The lowercase native IDLs `inputmode: string` and `enterkeyhint: string` delegate to
`inputMode`/`enterKeyHint`; `autocorrect` is one public state with a boolean read type and a wider
cross-upstream write vocabulary.

**8.0 migration:** the former camel-case string property `autoCorrect` is not retained as a public
alias. Prefer boolean `autocorrect` writes in new code. A migrated Shoelace string write remains
valid (`'off'` and `'false'` read back as `false`; other strings read back as `true`), while markup
uses `autocorrect="on"` / `autocorrect="off"`.

### Constraint validation

`validity` reports `valueMissing` (from `required`), `tooShort` (from `minlength`), and `tooLong`
(from `maxlength`) — the complete set a native `<textarea>` can produce. Leaving `minlength` and
`maxlength` unset constrains nothing.

While `readonly`, all three constraint flags are suspended and `checkValidity()` succeeds, matching
native textarea behavior. The value remains a successful form value and is restored by form reset;
unsetting `readonly` restores the applicable required and length constraints.

Two behaviors are worth knowing, both inherited from the platform and both shared with `lr-input`:

- **An empty value is never `tooShort`.** Native `minlength` only applies to a non-empty value, so
  an optional field left blank stays valid; `required` is what rejects empty.
- **A script-assigned value is validated too.** The native `tooShort`/`tooLong` flags are raised
  only for a value the _user_ edited, so the component recomputes both from its own `value` and
  ORs them in — `el.value = <over-length>` reports `tooLong` rather than silently submitting.
  Lengths count UTF-16 code units, matching the native control (one emoji counts as two).
- **Validation messages use the field’s Lyra locale.** `valueMissing` uses `fieldRequired`.
  Both `tooShort` and `tooLong` use `valueInvalid`, including for script-assigned values.
  A non-empty message passed to `setCustomValidity()` is returned verbatim.

The visible label, hint, and error live in the same shadow tree as the native control, so their
generated ids safely drive the native `<label>`/`aria-describedby` relationships. Name precedence
is `accessibleLabel`/host `aria-label`, visible `label`, `placeholder`, then the localized
`textareaLabel` message. External `aria-labelledby` idrefs are not copied across the shadow
boundary; a host `aria-describedby` or `ariaDescribedByElements` describes the native textarea ahead
of its own hint and error (see External descriptions in the forms guide).

### Getters and selection properties

- `input: HTMLTextAreaElement | null` — the internal native control.
- `selectionStart: number | null`, `selectionEnd: number | null`, and
  `selectionDirection: 'forward'|'backward'|'none'|null` — readable and writable passthroughs to
  the native selection state.
- The shared form-associated getters `form`, `getForm()`, `labels`, `validity`, `validationMessage`,
  `willValidate`, and `effectiveDisabled` are also available.

### Methods

| Method                                                 | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `focus(options?)` / `blur()`                           | Focus or blur the internal native control.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `select()`                                             | Select all text.                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `setSelectionRange(start, end, direction?)`            | Set the native selection range and optional direction, against the current `value` even when it was assigned earlier in the same task.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `setRangeText(replacement, start?, end?, selectMode?)` | Apply a native range edit to the current `value` (including one assigned earlier in the same task), then synchronize the component `value`, form value, validity, and auto-grown size without emitting a user event.                                                                                                                                                                                                                                                                                                                                          |
| `scrollPosition(position?)`                            | Read or write the internal textarea's scroll offsets. Called with no argument it returns the current `{ top, left }`; called with a partial `{ top?, left? }` it writes only the axes present and returns `undefined`. Returns `undefined` either way before the internal textarea has rendered, and a non-finite offset leaves that axis alone. This is the one piece of scroll state no other public member reaches — use it to restore a draft, or to pin a long value to its end. |
| `setFormValue(value)`                                  | Set the reactive and submitted value synchronously.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `setCustomValidity(message)`                           | Set a consumer-supplied validation message. A non-empty message raises `customError`, becomes `validationMessage`, and blocks submission; `''` clears it and restores intrinsic required/length validity.                                                                                                                                                                                                                                                                            |
| `resetValidity()`                                      | Clear only consumer-supplied custom validity and recompute current intrinsic constraints. It does not change `value`/`defaultValue`, clear prior interaction state, or force an intrinsically invalid field valid.                                                                                                                                                                                                                                                                   |
| `checkValidity()` / `reportValidity()`                 | Run native constraint validation through `ElementInternals`.                                                                                                                                                                                                                                                                                                                                                                                                                         |

### Events

| Event        | Detail              | Description                                                                                                                                                               |
| ------------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `input`      | none                | Native-style composed event fired on every user-driven edit.                                                                                                             |
| `change`     | none                | Native-style composed event fired at native `change` timing.                                                                                                             |
| `lr-input`   | `{ value: string }` | Compatibility alias fired on every user-driven edit.                                                                                                                     |
| `lr-change`  | `{ value: string }` | Compatibility alias fired on native `change` timing (blur after a committed edit).                                                                                       |
| `lr-input-settled` | `{ value: string }` | Fires once, `debounce` ms after the last keystroke, alongside the per-keystroke `input`/`lr-input` pair. **Non-cancelable.** See `debounce` above for the flush and cancellation rules. Never fires while `debounce` is unset, `0`, or non-finite. |
| `blur`       | none                | Re-dispatched from the internal native `<textarea>`'s own `blur` -- bubbling and composed, unlike the native event.                                                      |
| `focus`      | none                | Re-dispatched from the internal native `<textarea>`'s own `focus`, for the same reason as `blur`.                                                                        |
| `lr-invalid` | none                | Fired when a validity check finds the control invalid. **Cancelable** — `preventDefault()` suppresses the native validation bubble and `reportValidity()`'s focus/scroll. |

Programmatic property assignments, selection changes, `setRangeText()`, form reset, and form-state
restoration are silent. User edits update `value`, submitted form data, and required validity before
the corresponding `lr-input`/`lr-change` event is dispatched. `form.reset()` restores the
original declarative `value`, matching native `defaultValue` behavior.

### Slots

| Slot        | Description                |
| ----------- | -------------------------- |
| `label`     | Custom label content.     |
| `hint`      | Custom hint content.      |
| `help-text` | Shoelace alias for `hint`. |
| `error`     | Custom error content.     |

### CSS Parts

| Part                                                                     | Description                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `form-control`                                                           | The outer wrapper around label, textarea, error and hint.                                                                                                                                                                                   |
| `form-control-label`                                                     | The `<label>` element.                                                                                                                                                                                                                      |
| `label`                                                                  | The visible label-content wrapper.                                                                                                                                                                                                          |
| `base` / `form-control-input` / `textarea-adjuster` / `textarea-wrapper` | Compatibility names on the plain block wrapper around the native `<textarea>`. It deliberately imposes no size of its own — the native resize grip writes inline `width`/`height` onto the `<textarea>` itself, so the field drives the box. |
| `textarea`                                                               | The native `<textarea>` element.                                                                                                                                                                                                            |
| `footer`                                                                 | The row below the field carrying the character count. Always in the DOM but `hidden` without `with-count`.                                                                                                                                  |
| `count`                                                                  | The character count text, rendered only with `with-count`.                                                                                                                                                                                  |
| `hint` / `form-control-help-text`                                        | Compatibility names on the hint message.                                                                                                                                                                                                    |
| `error`                                                                  | The error message.                                                                                                                                                                                                                          |

The visible `[part="count"]` is `aria-hidden`; the internal shadow `.count-announcement` node is
also an `aria-hidden` mirror (it is not a public CSS part), while the debounced spoken update is
appended to the shared light-DOM
`[data-lr-live-region="polite"]` sink about a second after the user stops typing. A screen reader is
therefore not told the count on every keystroke, and the announcement remains reliable across the
shadow boundary. The sink stays silent while the textarea or a composed ancestor is hidden, inert,
`aria-hidden`, or hidden by rendered CSS. Lengths count UTF-16 code units (one emoji counts as two),
matching the native `maxlength` the count reports against, and the remaining count floors at zero — only a
script-assigned value can exceed `maxlength`, and the `tooLong` validity flag already reports that
state better than a negative number would. An unparseable or blank `maxlength` (`maxlength="oops"`,
`maxlength=""`) is dropped rather than rendered as `NaN` or `0`, and the count counts up from zero instead.

`required` with a non-empty `label` paints the library's shared marker on `form-control-label` —
the one `::after` rule described under "The required-field marker" above, not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the part is hidden and no glyph is painted.

### Themeable custom properties

- `--lr-textarea-max-block-size` (default `none`) — bounds `resize="auto"` (refitting keeps the field's own and its scrolling ancestors' scroll positions); content beyond the
  bound scrolls inside the native textarea. Percentage bounds follow the available block size.
  Auto-resize remeasures after user edits, programmatic
  `value`/`rows` changes, range edits, and container-width changes.
- `--lr-textarea-padding` (default `var(--lr-form-control-padding-inline)`),
  `--lr-textarea-font-size` (default `var(--lr-form-control-font-size)`) and
  `--lr-textarea-radius` (default `var(--lr-form-control-radius)`) — the native textarea's padding,
  font size and corner radius. All three read the active `size` tier of the shared control ladder,
  so their private defaults follow the tier; the two tightest tiers take a smaller radius. Public
  values inherited from an ancestor or set directly on the host win in every tier. `pill` changes
  the private `--lr-textarea-radius` default to `--lr-radius-pill`.
- `--lr-textarea-font-family` (default `inherit`) — the native textarea's font family, for example
  `var(--lr-font-mono)` for a code-like field; the label, hint and counter keep the host font.
- `--lr-textarea-fill` (default `var(--lr-color-surface)`) and `--lr-textarea-border-color` (default
  `var(--lr-color-border)`) — the field's background and border color, whose private defaults
  change per `appearance` rather than per `size`. The documented defaults are
  `appearance="outlined"`'s private values. Set either on an ancestor or directly on the host to
  retune the surface without a `::part(textarea)` rule; the public value remains authoritative
  across appearances.
- `--lr-textarea-hover-border-color` (default `var(--lr-color-brand)`) — the field border while the
  native textarea is hovered and unfocused.
- `--lr-textarea-focus-border-color` (default `var(--lr-color-brand)`) — the field border while
  the native textarea is focused, including while the pointer is over it.
- `--lr-form-control-focus-shadow` (default `none`) — the shared field halo, painted as a
  `box-shadow` while the field holds focus. One name for every field-shaped control in the library,
  so a halo is configured once instead of per component; additive to the brand border.
- `--lr-form-control-transition` (default `none`) — opt-in `transition` for the field's border and halo
  (for example `border-color 150ms, box-shadow 150ms`), honoured by `lr-input`, `lr-textarea`,
  `lr-combobox` and `lr-select` (the textarea default stays its border-color ease); always off under `prefers-reduced-motion: reduce`.

`<lr-textarea>` fills an explicitly sized host: give the host a block size (`block-size: 100%`
inside a container with a resolved block size, a pixel size, or a flex/grid allocation) and the
field's `form-control` → `textarea-wrapper` → the native `<textarea>` chain fills it instead of
staying at its `rows`-derived intrinsic height. An unsized host stays content-sized, including
inside a grid/flex item stretched to a taller row. With `resize="auto"`, an empty field uses its `rows` height even with a long placeholder.
Entered content grows the field up to the
`--lr-textarea-max-block-size` cap or a smaller explicit host allocation. Overflow stays scrollable,
including when that allocation shrinks after the content renders.

**Additional API surface:**

- `click()` — Activates the internal textarea.

---

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-button`

Renders a native `<button>` or, with a safe `href`, a native `<a>`. Submit/reset use the
browser-resolved form owner, including an external `form` owner, and run as default actions of the
composed `click`; `preventDefault()` vetoes them, while `stopPropagation()` alone does not. The
form's later `submit`/`reset` event can be canceled separately. A click listener that disables the
button or its fieldset, detaches it, or gives it an `href` cancels the pending submit/reset; `type`
and the form owner are read when the action runs, as a native button reads them. Link mode
navigates instead, and a disabled or loading link has `aria-disabled="true"` with no `href`, no
`tabindex` and no navigation: it cannot take focus, and its clicks do not reach host listeners.

Host `aria-keyshortcuts` and `aria-describedby` follow the internal button or link reactively.
Description IDs resolve in the host root, preserving order, unresolved IDs, and duplicates; source
replacement, removal, reconnection, and adoption update the relationship. Accessible names and
`aria-controls` have separate contracts below.
For toggle buttons, assign the non-reflected `pressed` property. It renders `aria-pressed` on the
internal native button without placing the state on the generic host. `null` leaves toggle mode
unset; an existing host `aria-pressed` attribute remains a compatibility fallback. Links never
receive toggle state. For example, `<lr-button .pressed=${isActive}>Bold</lr-button>` in a Lit
template binds an explicit boolean, including `false`.

`[part="label"]` shrink-wraps with `text-align: start`, keeping ellipsis at the trailing edge.
The icon and label stay centered under `--lr-button-justify`, separated by `--lr-button-gap`.
`with-caret` or an `end`/`suffix` adornment makes the label grow to pin trailing content; use
`--lr-button-label-grow: 1` to opt into that stretch or `0` to opt out.

A prerendered link or native button can take this look without hydration: the `utilities.css` class
`lr-button` (with `lr-<variant>`, `lr-size-<step>` and an appearance class) reads the same
`--lr-button-*` hooks and tokens. See [component looks without hydration](./shared/native-styles-and-utilities.md#component-looks-without-hydration-lr-button-and-lr-card).

**Properties:**

- `href?: string` — when set to a safe link URL (`http:`/`https:`/`blob:`/`mailto:`/`tel:`/`sms:`/
  relative; see `safeActionLinkHref`), the root renders as an `<a href=…>` instead of a `<button>`.
  `tel:` and `sms:` hand off to the dialer or messaging app, like `mailto:` to the mail client
  (`<lr-button href="tel:+40700000100">Call</lr-button>`). Setting `download` narrows the allowlist
  to `http:`/`https:`/`blob:`/relative — a handoff names no retrievable bytes, so a `mailto:`,
  `tel:` or `sms:` href paired with `download` falls back to the native `<button>`. Unset (the default)
  renders a plain `<button>`, unchanged. `type` (submit/reset) has no effect while the anchor
  renders. While the button is disabled the anchor is rendered **without** `href` (keeping
  `aria-disabled="true"`), so it cannot navigate; it also uses `--lr-opacity-disabled`, a
  `not-allowed` cursor, and no hover/press feedback. An unsafe/unparseable value
  falls back to the native `<button>`
- `target?: string` — native anchor `target`, used only while `href` resolves to a link. Setting it
  (e.g. `'_blank'`) automatically force-adds `noopener noreferrer` to the rendered anchor's
  relationship tokens. Ignored in `<button>` mode
- `rel?: string` — independently settable native relationship tokens with no default. Author tokens
  such as `nofollow`, `me`, `license`, `external`, and `tag` are preserved on same-tab and targeted
  links. `opener` is always stripped, and whenever `target` is set the non-removable
  `noopener noreferrer` floor is merged in. When neither `target` nor author tokens are present the
  anchor omits `rel`
- `download?: string` — native anchor `download` attribute, used only while `href` resolves to a
  link. Presence remains meaningful when the value is empty: `download=""` derives a filename and
  still selects the stricter downloadable-URL policy. Ignored in `<button>` mode
- `variant: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' = 'neutral'` (reflected). Reads
  stay in Lyra's shared vocabulary; migrated Shoelace inputs normalize `default` → `neutral`,
  `primary` → `brand`, and `text` → neutral `appearance="plain"`. The Lyra/Web Awesome default is
  intentionally still `neutral`
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' | 'quiet' | 'link' =
'accent'` (reflected) — the shared fill vocabulary plus two button-specific tiers. `'accent'`
  takes the active `variant`'s **loud** fill
  (`--lr-button-accent-fill`) with the foreground guaranteed legible on it, while `'filled'` takes
  that variant's **quiet** tint (`--lr-button-fill`) — a secondary-action fill that still reads as a
  fill rather than as the page surface. `'filled-outlined'` is `'filled'`'s fill and
  foreground carrying the outlined tier's border colour, for a filled button that must still read as
  bounded on a same-toned surface. `'quiet'` is a de-emphasized tier:
  transparent background with a bordered, muted-text chrome; its text/border tokens are **not**
  variant-swapped, so `variant` has no effect on it.
  `'link'` is a true inline-link tier:
  zero chrome (no padding, border, border-radius, or `min-block-size` floor), underlined
  (`text-underline-offset: var(--lr-size-0-15rem)`), colored from `--lr-button-accent` (the same token `'plain'`
  uses, so `variant` still selects the link color) and inheriting the surrounding font-size/weight
  — for a text link that flows within a sentence rather than a button-shaped control. Declared
  after the per-`size` rules, so it overrides them whatever `size` is set
- `size: LyraSize = 'm'` (reflected) — the shared control ladder. `'2xs'` is the tightest tier,
  below `'xs'`, for dense chrome; `'m'` is the standard one. Both spellings of every tier are
  accepted — `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large` — and the same ladder drives
  `lr-input`/`lr-select`/`lr-combobox`/`lr-date-input`, so same-`size` controls share density and
  minimum-height tokens rather than separate scales. That is not a blanket pixel-height promise:
  content and nested action hit-target floors can make a composed control such as `lr-date-input`
  taller
- `pill: boolean = false` (reflected) — fully rounded ends. It changes the private radius default
  to `--lr-radius-pill` rather than declaring a radius on `[part="base"]`, so an inherited or
  direct `--lr-button-radius` remains authoritative. `appearance="link"` renders with zero chrome,
  pill or not
- `circle: boolean = false` (reflected) — Shoelace-compatible circular icon-button treatment: a
  square control with the pill radius and compact inline padding. It is additive to, not a rename
  of, `pill`. Circle and automatically detected icon-only buttons retain the shared
  `--lr-icon-button-size` minimum clickable box at every `size`; the tier still scales their glyph
  and chrome. A visually hidden label does not count as content, so an icon plus an `.sr-only` name
  still gets the square, `--lr-icon-button-size`-floored treatment. `<lr-visually-hidden>`,
  `hidden`/`display: none`/`visibility: hidden`, and the standard absolutely-positioned
  `clip-path: inset(50%)` algorithm are all recognised from computed style, so a consumer's own
  utility class works whatever it is called
- `wrap: boolean = false` (reflected) — wraps a long label onto multiple lines instead of
  ellipsis-truncating it to one, the same opt-in `<lr-chip>` ships. Unset, `[part="label"]` keeps
  its single-line, ellipsis-truncated rule exactly
- `outline: boolean = false` (reflected) — Shoelace-compatible outlined treatment. It does not
  overwrite `appearance`, so removing `outline` restores the canonical Lyra appearance
- `withCaret: boolean = false` (attribute `with-caret`, reflected) — renders a decorative trailing
  chevron (`[part="caret"]`, `aria-hidden`) marking the button as a dropdown/menu trigger. It
  carries no accessible name of its own: the button's label already names the action, and the popup
  relationship is expressed by a host `aria-haspopup`/`aria-expanded`, which are forwarded to the
  internal control. Like the label and the two adornment slots it fades to `opacity: 0` while
  `loading`, so the spinner has the button to itself
- `caret: boolean = false` (attribute `caret`, reflected) — Shoelace alias for `withCaret`; either spelling renders the same part
- `withStart: boolean = false` / `withEnd: boolean = false` (attributes `with-start`/`with-end`) —
  Web Awesome SSR presence hints that keep the matching adornment wrapper mounted before slot
  assignment is observable
- `type: 'button' | 'submit' | 'reset' = 'button'` — matched ASCII case-insensitively like the native
  attribute (`type="Submit"` submits); an unknown value is `'button'`
- `loading: boolean = false` (reflected) — shows an internal spinner and disables the button without
  clearing `disabled`. A button that holds keyboard focus when `loading` turns on keeps it on the
  host (through a temporary `tabindex="-1"`) and gets it back when `loading` clears, so an
  async-submit flow does not lose the user's place. A button disabled meanwhile does not take it
  back
- `disabled: boolean = false` (reflected)
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name forwarded
  reactively to the internal native button or anchor; changing or removing the attribute after
  mount updates the actual focused control. An explicitly empty value is forwarded; a
  whitespace-only one counts as absent, so slotted text or an associated external `<label>` names
  the button
- `pressed: boolean | 'mixed' | null = null` (property only) — toggle state on the internal native
  button. `true`, `false`, and `'mixed'` render the matching `aria-pressed` value; `null` omits it
  unless a valid host `aria-pressed` attribute supplies the compatibility fallback. An explicit
  property value takes precedence over that attribute. Anchor mode omits the state
- `required: boolean = false` (reflected), `validity`, `validationMessage`, and `willValidate` —
  Web Awesome's form-validity surface. A required button needs a non-empty submitter `value`; this
  validation never makes the button a persistent form-data entry. Disabled, loading, and actual
  anchor modes clear effective validity while retaining intrinsic/custom state for restoration
- `customError: string | null` (attribute `custom-error`, reflected) — consumer validation message

**Submitter overrides (`type="submit"` in `<button>` mode).** `name`/`value` plus the five native
`form*` overrides describe the submission this button triggers, not the button itself:

- `formAction?: string` (attribute `formaction`) — overrides the form owner's `action`. Unset leaves
  the form's own action in place; an explicitly present empty string is forwarded and follows
  native resolution against the current document
- `formEnctype?: 'application/x-www-form-urlencoded' | 'multipart/form-data' | 'text/plain'`
  (attribute `formenctype`) — overrides the form owner's `enctype`
- `formMethod?: 'get' | 'post' | 'dialog'` (attribute `formmethod`) — overrides the form owner's
  `method`; `'dialog'` closes an ancestor `<dialog>` instead of submitting
- `formNoValidate: boolean = false` (attribute `formnovalidate`) — skips the form owner's
  constraint validation. Without it an invalid form is reported and not submitted, exactly as with
  a native submit button
- `formTarget?: string` (attribute `formtarget`) — overrides the form owner's `target`. Distinct
  from `target`, which is the anchor target used in link mode

All five default to `undefined`/`false`. When one or `name`/`value` is set, the component inserts a
transient native submit button after the host, passes it to `requestSubmit()`, and removes it in the
same synchronous step even if submission fails. Its `name`/`value` reaches `FormData`, its `form*`
overrides apply, and **`SubmitEvent.submitter` is that native button, not the host**. With none
set, `requestSubmit()` has a `null` submitter. Presence, including an explicitly empty string,
selects the transient path; string attributes are copied verbatim. Link mode ignores all of this.

While it is the form's default button (the first submit control), Enter in a native single-line
`<input>` of that form submits through it, following the platform's implicit-submission rules: a
disabled default button blocks the submission, an enabled one applies its `name`/`value` and `form*`
overrides, and several native fields no longer leave Enter inert.

**Getters/methods:** `click()`, `focus(options?)`, and `blur()` — forwarded to the internal base
element (the `<button>`, or the `<a>` in anchor mode); `click()` also runs the component's
submit/reset behavior in `<button>` mode. `getForm()` returns the browser-resolved form owner,
including an external owner selected by the `form` attribute. `checkValidity()`, `reportValidity()`,
and `setCustomValidity(message)` delegate to `ElementInternals`; `resetValidity()` clears only the
consumer error and restores the current `required`/`value` constraint. `formStateRestoreCallback()`
restores `value` for session history/autofill without changing submitter-only form-data semantics,
and `formAssociatedCallback()` re-arms the default-button Enter handling when the form owner changes.

**Events:** a plain native `click` bubbles and composes through the shadow boundary unmodified
(disabled while `disabled` or `loading`). The internal button's
`focus` and `blur` — which do not
cross the shadow boundary on their own — are re-dispatched from the host as bubbling, composed
events. `lr-invalid` (no
detail, cancelable) fires when a validity check finds the button invalid; `preventDefault()` on it
suppresses the native validation bubble and `reportValidity()`'s focus/scroll.

**Slots:** default (label content), `start` (leading icon/content), `end` (trailing icon/content),
plus Shoelace aliases `prefix` → `start` and `suffix` → `end`.

In a constrained button the default label ellipsizes. A single `lr-icon`, `svg` or `img` in
a leading or trailing slot keeps its natural width up to the available row width. Text and mixed
adornments are capped at 40% of the row, including through the `prefix` and `suffix` aliases.

A detected icon-only label (the `icon-button` state) has no text to ellipsize, so it does not clip
paint. A glow drawn around the glyph extends past the label box instead of being cut to a square,
for example `gemstoneSelectedGlyphStyles`' drop-shadow halo on a `data-lr-gemstone-selected`
wrapper. A text label keeps the truncation clip, even beside a glowing glyph. The `start`/`end`
wrappers always clip, so put a glowing glyph in the default slot on its own. Hit area, focus ring,
and label box are unchanged.

**CSS parts:** `base` (compatibility name for the internal control; use `button`),
`button` (the internal native `<button>`, or an `<a>` when `href` resolves to a safe link; it is
the same node as `base`), `label`, `start`/`prefix` (the same wrapper), `end`/`suffix` (the same
wrapper), `caret` (the decorative dropdown chevron, present only while either caret spelling is
set), `spinner` (present only while `loading`).

**CSS custom states:** `disabled` (including fieldset-disablement and loading), `icon-button`
(one text-free default-slot element), `link` (safe anchor mode), `loading`, and the validity states
`required`/`optional`, `valid`/`invalid` (both absent while disabled, loading or a link) and
`user-valid`/`user-invalid` (after an enabled click, a failed form submission or `reportValidity()`;
clearing on form reset).

**Themeable custom properties.** Colour slots follow the active `variant`'s semantic colour row
unless marked variant-independent:

- `--lr-button-accent` (default `--lr-color-fill-loud`) — text/glyph colour for the chrome-less
  tiers (`outlined`, `plain`, `link`), i.e. the variant's loud fill borrowed as a foreground.
  `variant="neutral"` is the one exception: its loud fill is a mid grey picked to carry _light_
  text, so reusing it as dark-on-surface text would wash out every plain and link button — neutral
  keeps `--lr-color-text` instead.
- `--lr-button-fill` (default `--lr-color-fill-quiet`) and `--lr-button-on-fill` (default
  `--lr-color-on-quiet`) — the `appearance="filled"`/`"filled-outlined"` fill and its
  guaranteed-legible foreground.
- `--lr-button-accent-fill` (default `--lr-color-fill-loud`) and `--lr-button-accent-on-fill`
  (default `--lr-color-on-loud`) — the same pair for `appearance="accent"`, the default tier. The
  accent fill is also that tier's border colour.
- `--lr-button-border` (default `--lr-color-border-normal`) — the border colour, from the active
  variant's row.
- `--lr-button-outlined-border` (default `--lr-color-border-strong`) — the border colour of
  `appearance="outlined"` _and_ `"filled-outlined"`, overriding `--lr-button-border`. Deliberately
  variant-independent.
- `--lr-button-outlined-fill` (default `transparent`) — the `appearance="outlined"` background, also
  variant-independent. Set it to tint an outlined button (a faint surface wash behind the outline)
  without a `::part(base)` rule, and point `--lr-button-hover-base` at the same colour so the hover
  and press states keep moving away from what is actually painted.
- `--lr-button-quiet-color` (default `--lr-color-text-quiet`) and `--lr-button-quiet-border` (default
  `--lr-color-border`) — the `appearance="quiet"` foreground/border pair, variant-independent too.

Hover and press are **colour mixes, not a filter** — `--lr-button-hover-base` (default
`--lr-color-surface`) is the colour both move away from, and each painted tier re-points it at the
fill it actually paints (`--lr-button-fill` for `filled`/`filled-outlined`, `--lr-button-accent-fill`
for `accent`); the chrome-less tiers paint nothing, so they mix from the page surface.
`--lr-button-hover-bg` (default `color-mix(in oklab, var(--lr-button-hover-base),
var(--lr-color-mix-partner) var(--lr-color-mix-hover))`) is the hovered background and
`--lr-button-active-bg` the same mix at the stronger `--lr-color-mix-active` share, so a
press reads as more than a hover. `appearance="link"` moves its text colour by those two shares
instead of taking a background. `--lr-button-hover-color` and `--lr-button-hover-border-color` are the
text/border counterparts, letting e.g. `appearance="quiet"` (which has its own resting
`--lr-button-quiet-color`/`-border`) theme its hover state independently. Both are **undeclared by
default**. `quiet` and chromatic `plain` text move toward body text during hover/press to retain contrast
against the moving fill; the other appearances keep their resting text colour. The hover colour
override also applies while pressed, and the border fallback remains the resting border colour.
For `appearance="link"`, use `--lr-button-link-hover-color` and `--lr-button-link-active-color`.
Each defaults to the corresponding color mix of the link accent. Retuning either fill token also retunes its tier's
hover and press. For removed historical tokens, see the [release history archive](https://github.com/aceshooting/lyra-ui/tree/main/docs/changelog).

`--lr-button-width` (default `100%`) is the internal control's inline size, so it follows the host's
own width; override it to `auto` for a compact inline composition. `appearance="link"` shrinks to
its text by default but honours an explicitly set `--lr-button-width`, so a full-width link-look
row is `style="inline-size: 100%; --lr-button-width: 100%"` on the host.

`--lr-button-min-inline-size` (default `0`) floors the internal button's inline size and grows the
host with it, so a short "Cancel" and a longer "Save" can share one width (for example `8rem`).

`--lr-button-line-height` (default `inherit`) sets the internal button's line height in every
appearance. For `appearance="link"`, `--lr-button-link-text-decoration` (default `underline`) is the
resting decoration and `--lr-button-link-hover-text-decoration` (default `underline`) the enabled
hover one, so `--lr-button-link-text-decoration: none` alone gives an underline on hover only.
`--lr-button-link-min-height` (default `0`) floors the link's block size, for example
`var(--lr-size-24px)` for a tappable inline link.

**Long labels.** Set `wrap` to let the label break onto several lines instead of overriding
`::part(base)` or `::part(label)` white-space; without it the label stays on one line and
ellipsizes.

**A menu-item look without part rules.** The geometry is all public tokens:

```css
.menu-like lr-button {
  inline-size: 100%;
  --lr-button-width: 100%;
  --lr-button-justify: flex-start;
  --lr-button-padding-inline: var(--lr-space-s);
  --lr-button-min-height: var(--lr-form-control-height-s);
  --lr-button-shadow: none;
}
```

```html
<div class="menu-like">
  <lr-button appearance="plain">Rename</lr-button>
  <lr-button appearance="plain">Duplicate</lr-button>
</div>
```
 `--lr-button-active-scale`
(default `0.9875`) is the `:active` press-scale, dropped under `prefers-reduced-motion`.
`--lr-button-spinner-duration` (default `var(--lr-duration-ambient) linear`, i.e. `1.8s linear`) is
the `loading` spinner's rotation period and timing; that token itself collapses to `0.001ms` under
`prefers-reduced-motion`, so the spinner effectively stops.

The per-`size` `min-block-size` floors are `--lr-button-size-2xs`, `--lr-button-size-xs`,
`--lr-button-size-s`, `--lr-button-size-m`, `--lr-button-size-l` and
`--lr-button-size-xl`. Each defaults to the matching tier of the shared form-control ladder
(`--lr-form-control-height-2xs` … `-xl`, i.e. 1.25rem, 1.5rem, 2rem, 2.25rem, 2.5rem, 3.5rem).
These are minimum-height floors; content and nested actions can make a composed control taller.
Each token is read only by its own tier
(`--lr-button-size-s` also serves `size="small"`, and so on for the other two aliases), and all are
ignored by `appearance="link"`.
Retheming `--lr-theme-form-control-height-*` moves every control on the ladder together.
Circle and automatically detected icon-only buttons add the shared `--lr-icon-button-size` floor
on both axes, so the compact `2xs`/`xs` tiers cannot collapse those standalone targets below it.
Ordinary single-line labelled buttons keep the exact ladder heights above unless their content
requires more room.

`--lr-button-gap` (default `--lr-form-control-gap`, the gap between the icon/label and any slotted
content) does not vary by tier. `--lr-button-radius` (default `--lr-form-control-radius`, the corner
radius) _does_ follow the tier — the two tightest tiers take a smaller radius, since a 6px corner on
a 20px-tall control reads as a lozenge. Both are inheritable and retunable without a
`::part(base)` rule; `appearance="link"` ignores the radius (it renders with zero), and `pill`
changes its private default to `--lr-radius-pill`. `--lr-button-caret-size` (default
`var(--lr-size-0-75em)`) is the `with-caret`
chevron's font size — declared in `em`, so it tracks every `size` tier through the button's own font
size instead of needing a per-tier value.
`--lr-button-shadow` is **undeclared by default**, so `box-shadow` falls back to `none`; set it
for a drop shadow without a `::part(base)` rule. `appearance="link"` always renders
with no shadow regardless of this token — a zero-chrome inline link has no box to elevate.
`--lr-button-justify` (default `center`) is the `justify-content` of the internal button's row. With
the label no longer growing, this is what positions the icon+label pair inside a stretched control:
`flex-start` packs it against the leading edge, `space-between` pushes the adornments apart.
`--lr-button-label-grow` (default `0`) is the `flex-grow` of `[part="label"]`; `1` fills spare
space, and an explicit value overrides the grow applied by `with-caret`/`end` adornments.
`--lr-button-label-wrap` (default `nowrap`) is inherited, so a container can make every button label in an
action row wrap: set `--lr-button-label-wrap: normal` on the row. The per-button `wrap` attribute stays and
wins.

**Retuning one `size` tier's geometry, without a `::part(base)` rule.** Four more properties carry
the active tier's geometry. Every `:host([size='…'])` rule changes only private defaults — no
per-tier rule redeclares a public hook or styles `[part='base']` directly. An inherited or direct
public value therefore retunes whatever tier is active (e.g. pinning a `size="s"` button into a compact toolbar row), the same
pattern `lr-input`/`lr-select`/`lr-combobox`/`lr-segmented`/`lr-date-input` follow. Each defaults to
the shared ladder's value for the active tier, which at the default `m` tier resolves to the values
in brackets:

- `--lr-button-padding-block` (default `--lr-form-control-padding-block`; `--lr-space-xs` at `m`)
- `--lr-button-padding-inline` (default `--lr-form-control-padding-inline`; `--lr-space-m` at `m`)
- `--lr-button-font-weight` (default `var(--lr-font-weight-semibold)`) controls the label weight.
- `--lr-button-font-size` (default `--lr-form-control-font-size`; `--lr-font-size-m` at `m`)
- `--lr-button-min-height` (default `--lr-form-control-height`) — the active tier's `min-block-size`
  floor. Its private default follows that tier's own `--lr-button-size-*` token, and it is used as the
  fallback when `--lr-button-height` is unset.
- `--lr-button-height` — an **exact** height (both floor and cap), for pinning the button to a
  fixed toolbar row. **Undeclared by default**, so the button keeps the active tier's floor and an
  `auto` height; see "exact-height hatches" under `lr-input`.

`appearance="link"` ignores all five: it is declared after the `size` rules and resets padding,
font, and both height properties with literals, so an inline link can never take a button-shaped
box no matter what tier or override is in play.

**Optional peer deps:** none.

```html
<!-- appearance defaults to "accent": the loud fill, for the one primary action in a view. -->
<lr-button variant="brand">Save</lr-button>
<!-- "filled" is the quiet tint of the same tone, for a secondary action beside it. -->
<lr-button variant="brand" appearance="filled">Save a copy</lr-button>
<lr-button appearance="plain" aria-label="Close dialog"
  ><svg slot="start">...</svg></lr-button
>
<p>
  The message failed.
  <lr-button appearance="link" variant="brand">Retry</lr-button>
</p>

<lr-button pill with-caret aria-haspopup="menu" aria-expanded="false"
  >Actions</lr-button
>
<lr-button variant="primary" outline caret
  ><span slot="prefix">★</span>Migrated</lr-button
>
<lr-button circle aria-label="Settings"
  ><svg aria-hidden="true">...</svg></lr-button
>

<form action="/save" method="post">
  <lr-input name="title" label="Title" required></lr-input>
  <lr-button
    type="submit"
    name="intent"
    value="draft"
    formnovalidate
    formaction="/save-draft"
  >
    Save draft
  </lr-button>
  <lr-button type="submit" name="intent" value="publish">Publish</lr-button>
</form>
```

**Known gotchas:**

- Host `aria-describedby` targets resolve onto the focused internal control through
  `ariaDescribedByElements`; external `aria-labelledby` is not copied across the shadow boundary.
- For a toggle that owns its pressed state — a vetoable request, `lr-change`, and optional grouping
  behind one tab stop — use `lr-toggle` / `lr-toggle-group` rather than flipping host `aria-pressed`
  in a click handler.
- Host `aria-haspopup` and `aria-expanded` values are forwarded to the internal semantic control.
  For toggle buttons, host `aria-pressed="true|false|mixed"` reaches the focused native button —
  BUTTONS only. A link button (`href` set) never receives it, because `role="link"` does not support
  `aria-pressed`; remove `href` and the same host attribute starts reaching the `<button>` that
  replaces the anchor. Navigation can
  use the global `aria-current="page|step|location|date|time|true|false"`, which does reach the
  anchor. Both states update reactively, including native `ariaPressed`/`ariaCurrent` property
  assignments, attribute removal and `href` changes. Empty or unsupported tokens are omitted. The native button/link role
  remains unchanged for an enabled control: use pressed state for button toggles and current state
  for navigation links. A disabled link button drops `href` and
  therefore also drops the anchor's implicit role, so it renders an explicit `role="link"` — without
  it, the forwarded `aria-label`/`aria-haspopup`/`aria-expanded`/`aria-current` would sit on a
  role-less generic element, which is prohibited.
  For host `aria-controls`, targets in the host's own root are resolved through the reflected
  element-reference API so a popup relationship survives the component's shadow boundary; browsers
  with that API expose the relationship through `ariaControlsElements` and intentionally serialize
  the `aria-controls` content attribute as an empty string. Browsers without the API retain the
  forwarded string attribute as a best-effort fallback. A reflected element list and a non-empty
  serialized string cannot coexist; this is what lets either button serve as an `lr-menu` trigger.
- Is form-associated (`static formAssociated = true` + `attachInternals()`), so it participates in
  an ancestor `<form>.elements` the same way `wa-button` does — a sibling text field's own
  Enter-to-submit lookup (which scans `form.elements` for a `type === 'submit'` control) finds it.
- A `submit` listener can read the transient native submitter's `name`, `value`, and `form*` fields
  while it remains connected during synchronous `requestSubmit()` handling.

---

## `lr-icon-button`

Host `aria-keyshortcuts` is forwarded reactively to the internal native button or link, including
attribute removal and button/link presentation changes.

An accessible icon-only action/link with a native `<button>` inside. It is deliberately not a
form-associated submitter; use `<lr-button circle type="submit|reset">` with an icon-only default
slot when a form action is required. Because it is not form-associated, an ancestor
`<fieldset disabled>` does not disable it and it is absent from `form.elements`; set `disabled`
directly on each icon button.

External descriptions follow the current source element identity when an element with the same ID
replaces it, when a source is removed or reinserted, and when the control reconnects or moves to
another document. Host-root lookup and ordering follow the current `aria-describedby` list,
including unresolved IDs and duplicates. Switching between native button and anchor modes keeps the
relationship on the current action. Existing accessible names and `aria-controls` relationships
retain their separate contracts.

Its public `--lr-icon-button-*` theme inputs stay undeclared on the host, so an ancestor theme
wrapper can override the built-in fallbacks; a value set directly on the element still wins.

Host `aria-labelledby` IDREFs are resolved onto the internal control through
`ariaLabelledByElements`, so a composing component can name the button from elements in its own
shadow root — an idref cannot cross that boundary, the reflected element reference can. Per ARIA it
wins over `aria-label`/`label` and the localized fallback name.

**Lean registration entry.** `components/lr-icon-button.js` eagerly imports
`<lr-icon>` so the nested glyph paints synchronously. A consumer who only ever slots their
own SVG can import `components/forms/icon-button/icon-button-register.js` instead, which registers
`<lr-icon-button>` and nothing else — no `<lr-icon>` implementation in the entry chunk and no
unreachable sanitizer chunk. To use `icon`, `path` or `src` with the lean entry, also register
`<lr-icon>`.

**Properties:**

- `icon: string = ''` — an `lr-icon` glyph name (see `llms/components/lr-icon.md`)
- `name: string = ''` — Shoelace alias for `icon`; reads and writes stay synchronized. Assigning
  the upstream `undefined` spelling clears both names to the canonical `''` read value
- `path: string = ''` — raw SVG path data in the nested icon's `0 0 24 24` viewBox.
  The nested icon resolves the registered library or `src` first. With no resolved source, the
  path takes precedence over a built-in glyph. Use a complete slotted
  `<svg>` for other viewBoxes. The path inherits the glyph's size and color, and the native
  action receives its accessible name from `aria-label` or `label`.
- `library?: string` / `src?: string` — forwarded to the nested `lr-icon`, preserving Shoelace
  icon-library and remote-SVG markup. Remote SVG loading inherits `lr-icon`'s URL, byte-ceiling,
  sanitization, and stale-generation guards
- `flip?: LyraIconFlip` / `rotate: number = 0` — `lr-icon`'s `flip`/`rotate` semantics; unset by
  default. `flip="rtl"` mirrors the glyph only under a right-to-left direction, so a directional
  chevron follows reading order. The nested `lr-icon` receives both settings.
  slotted custom icon content (an `<svg>`, an `lr-icon`, bare geometry) is transformed as one group
  by its internal wrapper, so a slotted directional glyph mirrors without app code, and nothing is
  transformed twice
- `accessibleLabel: string = ''` (attribute: `aria-label`) — the typed override for the button's
  accessible name; wins over `label`
- `label: string = ''` — accessible name when `accessibleLabel` is unset
- `badge: number = 0` — positive count rendered at the top inline-end corner in the `badge` part.
  Blank, invalid, and nonpositive values hide it.
- `badgeMax: number = 99` (attribute: `badge-max`) — largest count displayed in full. A count of
  120 displays “99+” by default. Override the visible cap pattern with
  `strings.iconButtonBadgeOverflow` (`{max}`). The accessible name includes the localized exact count.
- `badgeAttention: boolean = false` (attribute: `badge-attention`) — pulse once per count change
  when reduced motion is off.
- `disabled: boolean = false` (reflected)
- `href?: string`, `target?: string`, `download?: string` — a safe `href` (the same
  `http:`/`https:`/`blob:`/`mailto:`/`tel:`/`sms:`/relative allowlist as `<lr-button>`) renders a native anchor;
  `target` force-adds the non-removable `noopener noreferrer` guard, and download presence (including `download=""`)
  selects the stricter downloadable-URL allowlist. A disabled link keeps the anchor but removes
  `href`; it takes no `tabindex`, so it cannot take focus, and its clicks do not reach host
  listeners
- `rel?: string` — author relationship tokens for the anchor (no default), e.g. `nofollow me`.
  `opener` is always stripped; with `target` set the `noopener noreferrer` guard is merged in

The accessible name is the host `aria-label` (forwarded by presence, so an explicitly empty value
stays empty; whitespace-only is ignored), then `label`, then a name the slotted content already carries — visible text, an
`aria-label` or an `alt` (for example `<span>Close</span>` or `<svg role="img" aria-label="Close">`).
Only when none of them supplies one does it fall back to the localized `iconButtonLabel` string
rather than being empty — override it per instance with `.strings` or app-wide with
`registerLyraLocale()` (see `llms/shared.md`); don't rely on the fallback for a button whose purpose
isn't generic. Text that never renders (an exported SVG's inline `<style>`, `<script>`, `<template>`,
`<noscript>`, `<defs>`) does not count, while text a slotted custom element renders through its own
`<slot>` does. Slotted content is re-checked on `slotchange`, not on text edits inside it.

For icon-only toggles (mute, favorite, pin), assign the non-reflected `pressed` property (`true`,
`false`, `'mixed'` or `null`), as on `lr-button`; it renders `aria-pressed` on the internal
`<button>` and wins over a host `aria-pressed` attribute.

Host `aria-haspopup` and `aria-expanded` values are forwarded reactively to the shadow-internal
native button. `aria-pressed` (`true`, `false`, `mixed`) supports icon-only toggle actions such as
mute, favorite, or pin, and reaches the `<button>` rendering only — a link icon-button (`href` set)
never receives it, since `role="link"` has no pressed state (that carve-out arrived in **16.0.0**;
earlier versions forwarded it onto the anchor too); `aria-current` (`page`, `step`,
`location`, `date`, `time`, `true`, `false`) is global and supports current-item icon buttons such
as an active nav/pagination target in both renderings. Both follow attribute
changes, removal, and button/link replacement without changing the native role of an enabled
control; an empty or unsupported token is omitted — mirroring `lr-button`'s own
`aria-pressed`/`aria-current` forwarding. A disabled link icon-button drops `href` and renders an
explicit `role="link"` in place of the implicit role that goes with it, keeping its forwarded
accessible name legal. Host `aria-describedby` targets in the host's own root are resolved through
`ariaDescribedByElements`; the raw IDs are never copied onto the internal control, so a dangling or
removed target leaves no unresolvable reference behind. Host `aria-controls` targets use the corresponding
`ariaControlsElements` API, so using `<lr-icon-button slot="trigger">` inside `<lr-menu>` exposes
the menu relationship and expanded state on the element that actually receives focus. Supporting
browsers intentionally clear each serialized internal IDREF attribute after its explicit element
list is assigned. Browsers without those APIs retain the forwarded string attributes as
best-effort fallbacks.
For an icon-only toggle that owns its pressed state (with a vetoable request and `lr-change`), use
`lr-toggle` with a host `aria-label` instead of managing `aria-pressed` yourself.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the native interactive root,
activating the action button or a safe anchor through the same path as pointer/keyboard input.
`getToolbarActions(): readonly LyraToolbarAction[]` contributes this control as one logical action
to `<lr-message-actions>` and any other `LyraToolbarAction` toolbar. A roving-tabindex owner needs
it: writing `tabindex` on a custom-element host neither adds nor removes its shadow-internal
button's tab stop, so without it a slotted icon button either stays permanently tabbable or drops
out of the toolbar's stop list. A disabled link holds no leased `tabindex`, so it stays
unfocusable, and the toolbar's value applies again once it is enabled. `control: HTMLButtonElement | HTMLAnchorElement | null` (read-only)
is the internal native control that owns the role, for projecting a host IDREF relationship onto it;
it is `null` before the first render, mirroring `<lr-virtual-list>`'s `scrollContainer`.

**Events:** a plain native `click` crosses the shadow boundary unmodified. The internal button's
`focus` and `blur` are re-dispatched from the host as bubbling, composed events.

**Slots:** (default) — custom icon content. It is rendered **beside** the `icon` glyph, as a
sibling of it, not piped through `<lr-icon>`: the internal `<lr-icon>` mounts only when `icon` (or
`name`), `path` or `src` is set, so with all of them empty your content is the button's only child. That is what lets a
complete element — an `<svg>`, an `<img>`, an `<lr-flag>` — render at its own natural aspect ratio
instead of being forced into a 1:1 box. Setting both `icon` and slotted content renders both, side
by side. The native control allows overflow. A glow painted around slotted content
therefore keeps its full silhouette instead of being cut to the glyph's box. The
`gemstoneAccentPicker` trigger's `gemstoneSelectedGlyphStyles` halo relies on this.

**Bare SVG geometry fallback:** slotted bare SVG _geometry_ (`path`, `circle`, `rect`, `line`,
`polygon`, `polyline`, `ellipse`, `g`, `use`) with no enclosing `<svg>` of its own (whether or not
`icon` is also set) has no real SVG parent as parsed, and is detected and cloned into an internal
`[part="fallback"]` SVG-namespaced element so it still paints — the same fallback `<lr-icon>`'s own
custom-content slot uses. The `[part="fallback"]` svg carries the same `fill="none"
stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"` defaults
`<lr-icon>`'s own wrapper svg does, so bare stroke-style geometry (the common lucide/feather/tabler
path-data shape, which carries no fill/stroke of its own) renders outlined instead of as a solid
shape; an explicit `fill`/`stroke`/etc. already present on the slotted node still wins for that
node. This is narrowly scoped to that whitelist: a complete `<svg>`, `<img>`, or custom element
(e.g. `<lr-flag>`) is never touched by it and keeps rendering as an untouched sibling at its own
natural aspect ratio.

**CSS parts:** `base`/`button` (the same native button or anchor), `badge` (visible count indicator),
`fallback` (present when a top-level slotted element needs the bare-geometry fallback).

`lr-icon-button` already rests plain (transparent fill, no border, inherited colour), so it needs
no appearance attribute or reset rules to sit quietly in a toolbar.

**An exact square.** Because `--lr-icon-button-padding-inline` defaults to `0`, a glyph smaller than
the floor makes the button exactly `--lr-icon-button-size` on both axes; no `::part(button)`
width/height rule is needed. Set the size on the element for one button, or
`--lr-icon-button-size-scope` on a wrapper for a toolbar, and keep the slotted glyph (or
`--lr-icon-size`) at or below it. The native button sets `line-height: 1`, so a glyph wrapped in an
inline element (a `<span>` around an `<svg>`) does not grow the box to the page's line-height at a
large root font size:

```html
<lr-icon-button icon="info-circle" label="Details" style="--lr-icon-button-size: 2rem"></lr-icon-button>
```

Under a coarse pointer the ancestor levers still floor the box at the touch target; that is the
accessible behaviour, not a sizing bug. The same recipe gives `lr-locale-picker`'s flag-only
trigger an exact square through `--lr-locale-picker-trigger-height`.

**Themeable custom properties:** `--lr-icon-button-size` (default `2.25rem`) is the **minimum**
tappable inline and block size of the native button — a floor, not a fixed size. Content larger
than it grows the button and keeps its own aspect ratio; a small glyph pads out to it. It is a
library-wide token (declared on every `lr-*` host by the shared token layer, and the shared minimum tappable size
that several other components size their icon-only controls against), so overriding
`--lr-theme-icon-button-size` globally resizes all of them together. Keep the resolved value at or
above 24px — see `llms/shared.md`. **`--lr-icon-button-size` is element-scoped, unlike every other
token in this section:** the shared token layer re-declares it on every `lr-*` host's own `:host`,
so a rule that sets `--lr-icon-button-size` on an ancestor wrapper is reset the moment it crosses
into any intervening `lr-*` component and never reaches a `<lr-icon-button>` composed inside it
(e.g. one slotted through `<lr-popover>`). The three levers that actually reach it are: setting
`--lr-icon-button-size` directly on the icon button element itself, where no intervening component
sits between the rule and the property; setting `--lr-icon-button-size-scope` on any ancestor to
resize one subtree; or setting `--lr-theme-icon-button-size` on an ancestor to resize the whole
application. The shared layer reads the latter two through `var()` at every level, so both reach a
`<lr-icon-button>` composed inside another component, e.g. `<lr-copy-button>`/
`<lr-message-actions>` -- see `llms/shared.md` for the full scope table.

Lowering the floor for a dense action row below 24px is safe **only through the two ancestor
levers**. The coarse-pointer/no-hover media rule reads those, and floors the RENDERED hit area back
at 2.75rem/44px however far the override lowered it, so the control stays comfortably tappable the
moment the pointer reaching it is a finger rather than a mouse. It does **not** rescue
`--lr-icon-button-size` set directly on the element: that declaration comes from the outer tree and
outranks the shadow tree's own `:host` rule, so the media rule never wins and the rendered hit area
is exactly the value set -- `--lr-icon-button-size: 1rem` really does render a 16px target under a
coarse pointer, which fails WCAG 2.2 SC 2.5.8. Prefer `--lr-icon-button-size-scope` when the intent
is a denser row; reach for the element-scoped name only as a deliberate, localized trade-off. `--lr-icon-button-radius` (default
`--lr-radius`) is not re-declared anywhere in the shared layer, so — like every other token below —
it inherits normally from an ancestor even through an intervening component; it is the
`[part='button']` corner radius, retunable without a `::part(button)` rule — the same
`--lr-button-radius` pattern; `lr-icon-button` has no `size` tiers, so there is no per-tier gap
counterpart to it. The internal control sets `font: inherit`, so an `em`-sized slotted glyph takes
the surrounding text's font-size rather than the native button's UA default.

`--lr-icon-button-padding-inline` (default `0`) is the logical inline padding of the
`[part='button']` control, for a compact trigger that shows a short text value (a currency, unit or
locale code) instead of a square glyph. It inherits from an ancestor like the radius. The default
keeps an icon-only button at exactly its `--lr-icon-button-size` floor; padding adds to the
content, so a label grows the button and the hit-area floor still applies. Block padding stays 0.

```html
<lr-icon-button aria-label="Currency: euro" style="--lr-icon-button-padding-inline: var(--lr-space-s)">
  <span>€ EUR</span>
</lr-icon-button>
```

The rest come in resting/hover/pressed triples, each falling through to the next-quieter state so
setting only one still behaves:

- `--lr-icon-button-bg` (default `transparent`),
  `--lr-icon-button-hover-bg` (default `color-mix(in oklab, var(--lr-color-surface),
var(--lr-color-mix-partner) var(--lr-color-mix-hover))`) and
  `--lr-icon-button-active-bg` (the same mix at the stronger `--lr-color-mix-active` share,
  so a press reads as more than a hover) — the `[part='button']` background in each state. The
  hover fallback used to be `--lr-color-surface` itself, i.e. the page background, so hovering an
  icon button on a default page changed nothing at all.
- `--lr-icon-button-color` (default `inherit`), `--lr-icon-button-hover-color` (default
  `var(--lr-icon-button-color, inherit)`) and `--lr-icon-button-active-color` (default
  `var(--lr-icon-button-hover-color, var(--lr-icon-button-color, inherit))`) — the icon/text colour.
- `--lr-icon-button-border` (default `0`), `--lr-icon-button-hover-border` (default
  `var(--lr-icon-button-border, 0)`) and `--lr-icon-button-active-border` (default
  `var(--lr-icon-button-hover-border, var(--lr-icon-button-border, 0))`) — the _complete_ native
  border shorthand, replaced wholesale in each state rather than merged.

These are the same per-component indirection `lr-button`'s
`--lr-button-fill`/`--lr-button-on-fill` provide, letting a single button be bordered and tinted
without a `::part(button)` rule. All nine are undeclared by default and read as inline `var()`
fallbacks, so setting only the resting value carries through hover and press, and setting none of
them leaves rendering unchanged.

```html
<lr-icon-button name="search" library="default" label="Search"></lr-icon-button>
<lr-icon-button
  name="chevron-right"
  flip="rtl"
  label="Open documentation"
  href="https://example.com/docs"
  target="_blank"
></lr-icon-button>
<lr-icon-button flip="rtl" label="Next">
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"></path></svg>
</lr-icon-button>
```

## `lr-input`

For a whole-value rule on `lr-input`, `lr-number-input`, or `lr-native-time-input`, listen for
the cancelable `lr-change-request`. Its `detail.value` and `detail.previousValue` are strings.
Typing updates the live value and form data. Calling `preventDefault()` when the user commits
restores the previous value in the editor and form, and suppresses `change` and `lr-change`.
Number fields propose canonical decimal strings even when the editor displays localized digits.

Field text can use tabular figures with `--lr-input-font-variant-numeric: tabular-nums` (default `inherit`); `lr-number-input` shares the sheet and honours it. `--lr-input-line-height` (default `inherit`) sets the field text line height. Numeric content (`type="number"`, and `lr-number-input` in either form) renders left to right so digits and signs keep their order; `--lr-input-number-direction` (default `ltr`) changes that inline direction, for example `rtl` to start the number at the right edge of a right-to-left form. The component never sets `dir` itself. Every form-control label also reads `--lr-form-control-label-line-height` (default `inherit`) beside the size, weight and colour tokens.

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in
an inline-start column, sized by `--lr-form-control-label-inline-size` (default `30%`) and
`--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement). Under a coarse pointer the editable text is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

### Touch keypad for identifiers

`keypad` (boolean, reflected, default `false`) adds an on-screen digit pad (0–9 and backspace)
below a `text`, `search`, `tel`, `url` or `password` field, for touch entry of identifiers such as a
tax ID `RO123`: letters come from the device keyboard, digits from the pad. Each key inserts its
ASCII digit verbatim at the caret (replacing a selection), and backspace deletes the selection or
the character before the caret. Every key press is one complete edit, like a stepper click:
`input` and `lr-input`, then the cancelable `lr-change-request`, `change` and `lr-change`; the form
value and validity follow each key, and `debounce` coalesces `lr-input-settled` as for typing.
`maxlength` is respected. Disabled and read-only fields disable the keys. The group is named by the
field label, and backspace by the localized `kbdBackspaceWord` string. Keys keep the
`--lr-icon-button-size` hit-area floor, which grows under a coarse pointer. For numeric amounts use
`lr-number-input keypad` instead.

```html
<lr-input keypad label="Tax ID" name="tax-id" autocapitalize="characters" maxlength="12"></lr-input>
```

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

A single-line plain-text input primitive, the `lr-*` equivalent of a plain `wa-input`,
form-associated via the same `FormAssociated` mixin as `lr-textarea`. Ships the same opt-in
`label`/`hint`/`errorText` form-control chrome as `lr-textarea`/`lr-select`, and the same
`size` scale as `lr-select`/`lr-combobox`.

Removing `label`, `hint`, `help-text`, or `error-text` omits that content while retaining native
`null` property readback. Explicit empty strings remain empty. `lr-number-input` and
`lr-native-time-input` inherit this behavior.

Changing own `disabled` from true to false in the same task that disables an ancestor fieldset keeps
the native editing control effectively disabled. The enabled first-legend exception and explicit
own-disabled state retain their native meaning; validity and form submission follow the effective
disabled state.

Public `--lr-input-*` theme inputs stay undeclared on the host, so an ancestor theme wrapper can
override size, appearance, and pill fallbacks; a value set directly on the element still wins.
A clear action keeps every tier at its exact shared control height (20, 24, 32, 36, 40 and 56px
for `2xs` through `xl` at the default theme): its hit target overhangs the row instead of growing
it. A password action's hit target is capped at the tier height, never below 24px, so it grows the
`2xs` through `m` rows only by the row border around it (26px at `2xs` and `xs`, 34px at `s`, 38px
at `m`); `l` and `xl` keep their 40px and 56px heights.

**Properties:**

- `type: LyraInputType = 'text'` — `'text' | 'password' | 'email' | 'number' | 'time' | 'search' |
'date' | 'datetime-local' | 'tel' | 'url'`. Unsupported attribute or direct-property strings
  normalize to reflected `text` before native validity and type-dependent chrome are projected
  - `date`, `datetime-local` and `time` render the browser's native control, so the displayed format follows
    the browser/OS locale, not the active Lyra locale (a French UI on an en-US system shows `11/01/2026`). For
    dates formatted in the active locale use `lr-date-input`; for a segmented locale-aware time use
    `lr-time-input` (or `lr-native-time-input`).
- `size: LyraSize = 'm'` (reflected — see "Shared form vocabulary" below)
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`
  (reflected) — the shared field-surface vocabulary, painted the same on every text and date field:
  `outlined` (the mapped default) is the surface fill with a border; `filled-outlined` is the raised
  fill with a border, `filled` the raised fill alone, `plain` neither, and `accent` a quiet brand
  tint with a brand border. Each value does nothing but swap
  `--lr-input-fill`/`--lr-input-border-color`, so either can be retuned without a
  `::part(input-wrapper)` rule
- `filled: boolean = false` (reflected) — Shoelace alias for the filled treatment
- `pill: boolean = false` (reflected) — rounds the control row to a full pill by swapping
  `--lr-input-radius` to `--lr-radius-pill`
- `autofocus: boolean = false` — forwarded to the internal native `<input>` rather than left on the
  host, so the browser's own autofocus algorithm targets the real text control (the custom-element
  host is not focusable). Left unset, the native attribute is omitted entirely
- `value: string = ''` (from `FormAssociated`)
- `defaultValue: string = ''` — reset value, backed by the standard `value` content attribute;
  `default-value` is accepted as a Shoelace attribute alias
- `name: string` (from `FormAssociated`) and inherited `id` are forwarded to the native input for
  password-manager field detection. The internal `<label for>` tracks that id; without a host `id`,
  the input uses `id="input"`
- `placeholder: string = ''`
- `clearable: boolean = false` (reflected) — shows a localized clear action while a `text` or
  `search` input has a value; clearing preserves input focus
- `withClear: boolean = false` (attribute `with-clear`) — Web Awesome's spelling of `clearable`;
  either one shows the same action. Inherited by `lr-number-input` and `lr-native-time-input`,
  where it is inert because their native types render no clear action. The separate segmented
  `lr-time-input` implements its own `with-clear` action
- `readonly: boolean = false` (reflected) — forwarded to the native input and disables clearing;
  the clear action then shows a `not-allowed` cursor and `--lr-opacity-disabled`
- `label: string = ''`
- `hint: string = ''`
- `helpText: string = ''` (attribute `help-text`) — Shoelace alias for `hint`; `hint` wins when both
  are set. `withLabel`/`withHint` (`with-label`/`with-hint`) provide optional SSR slot-presence hints
- `errorText: string = ''` (attribute `error-text`) — consumer validation text; the field never
  renders its own `validationMessage`. While invalid after interaction the host carries
  `data-invalid`, the attribute every Lyra field publishes next to
  `:state(user-invalid)`.
- `accessibleLabel: string | null = null` (attribute `aria-label`)
  preserves an empty override. Whitespace alone falls back to the visible label, placeholder, or localized input name.
- `autocomplete: string = ''`
- `title: string = ''` — forwarded to the native input
- `spellcheck: boolean = true` — forwarded to the native input, including `spellcheck="false"`
- `autocapitalize: string = ''` / `autocorrect` (read: `boolean = true`; write:
  `boolean | 'off' | 'on'`; markup `autocorrect="on"`/`autocorrect="off"`)
- `inputMode: string = ''` (attribute `inputmode`) / `enterKeyHint: string = ''` (attribute
  `enterkeyhint`) — `autocapitalize`, `inputMode`, and `enterKeyHint` are forwarded verbatim to the
  native input and an empty string omits them; `autocorrect` is normalized to canonical `on`/`off`
- Lowercase native IDLs `inputmode: string` and `enterkeyhint: string` delegate to the camel-case
  native properties; `autocorrect` reads as boolean while accepting both Web Awesome's boolean
  writes and Shoelace's `'off'`/`'on'` writes

- `min?: number | string` / `max?: number | string` (attributes `min`/`max`) /
  `step?: number | 'any'` (attribute `step`, accepts the native `'any'` value alongside a number)
  — forwarded verbatim to the native
  input and validated by it, for `type="number"` and the `date`/`datetime-local`/`time` types;
  `step` is equally meaningful on `type="time"`. A numeric `min`/`max` _attribute_ reads back as a
  number; any other attribute text (`2026-01-01`, `09:00`, `2026-01-01T09:00`) reads back as that
  string and bounds the native date/time input, exactly like a property assignment. Inert for the
  other types
- `minlength?: number` / `maxlength?: number` (attributes `minlength`/`maxlength`) — text-length
  bounds forwarded to the native input and reported as `validity.tooShort`/`validity.tooLong`.
  Apply to the text-bearing types (`text`, `search`, `email`, `password`, `tel`, `url`); the
  platform ignores both on `type="number"`/`type="time"`, and so does this component
- `pattern?: string` (attribute `pattern`) — a regular expression the value must match in full,
  forwarded to the native input and reported as `validity.patternMismatch`. Anchored to the whole
  value by the platform, so no `^`/`$` is needed; an empty value never violates it
- `passwordToggle: boolean = false` (attribute `password-toggle`, reflected — `type="password"`
  only) — opt-in built-in show/hide-password button, named by its action ("Show password" /
  "Hide password") with no `aria-pressed`; read `passwordVisible` for the state
- `passwordVisible: boolean = false` (attribute `password-visible` — `type="password"` only) —
  whether the field currently reveals its raw text. Toggled by the built-in button, and also
  settable up front with or without that button being rendered
- `match: string | HTMLElement | null = null` (attribute `match`) — declarative cross-field
  confirmation constraint: a sibling field to compare this one's `value` against, referenced either
  by id (resolved in this element's own root — an idref never crosses a shadow boundary, matching
  every other idref this library resolves) or by a direct element reference (works across shadow
  trees, since no lookup is needed). While set and resolvable, this field additionally fails
  validity — `customError`, with a localized mismatch message — whenever its value differs from the
  referenced element's own `.value`, but only once every other constraint above (`required`,
  `pattern`, length, type-specific format) already reports valid, so an empty required confirm
  field reports `valueMissing`, not a mismatch. Re-validates automatically on either field's own
  edits: this one's through the usual `value` write, and the referenced one's through a listener on
  its `input`/`change` events, so retyping the password half of a confirm pair revalidates the
  confirm field immediately, not only on its own next edit. A `match` that does not resolve to a
  live element (most commonly a dangling id) is inert rather than a permanent block on submission,
  exactly like the platform's own tolerance of an unresolvable `aria-describedby` idref. The
  referenced element only needs a string `.value`, so a native `<input>`/`<textarea>` works the
  same as another `lr-input`; see "A new-password field" below for the password-confirmation shape
- `withoutSpinButtons: boolean = false` (attribute `without-spin-buttons`, reflected —
  `type="number"` only) — suppresses native spin buttons; unset leaves them visible.
  `<lr-number-input>` defaults this to `true`
- `noSpinButtons: boolean = false` (attribute `no-spin-buttons`) — Shoelace alias for
  `withoutSpinButtons`; either suppresses native number spinners
- `debounce?: number` (attribute `debounce`, ms) — how long to wait after the last keystroke
  before emitting one `lr-input-settled`, while `input`/`lr-input` keep firing per keystroke as
  before. Omitted, `0`, or a non-finite value means no debounce at all: `lr-input-settled` never
  fires. A pending debounce is flushed immediately by a native commit — the native `change`,
  Enter or blur (so a blur never drops the last keystroke). Each on-screen `keypad` tap instead
  feeds it like a keystroke: taps `4` then `2` settle once with `'42'` after the debounce, even
  though every tap also fires `change`. It is cancelled with no stray settle by disconnection, the built-in clear
  button, and a programmatic `value` write that changes the value. A write of the value already
  held leaves it pending, so a framework binding that writes the just-typed value back on each
  render (the controlled-input pattern) still settles. Shares its `DebounceController` primitive with
  `lr-filter-bar`'s own per-filter `debounce` and with `lr-textarea`'s identical property
- `name`/`disabled`/`required` (from `FormAssociated`)

**Getters/methods:** `input: HTMLInputElement | null` (the internal native `<input>`, for direct DOM
access), `focus(options?: FocusOptions)`, `blur()`, `select()`. Also forwards the full native
selection/editing surface, mirroring `lr-textarea`'s identical passthrough: `selectionStart: number
| null` and `selectionEnd: number | null` (readable/writable; `null` both before the internal input
has rendered and whenever `type` doesn't support selection — only `text`/`search`/`tel`/`url`/`password` do,
matching the native `<input>`'s own contract), `selectionDirection: 'forward' | 'backward' | 'none'
| null` (same `null` rule, and assigning `null` sets `'none'`),
`setSelectionRange(start, end, direction?)`
(no-op before render, otherwise throws the same native `InvalidStateError` a native `<input>` would
for an unsupported `type`), and `setRangeText(replacement, start?, end?, selectMode?)` (no-op
before render; syncs `value` afterward without emitting a user event).
The shared form surface also exposes `getForm()`, which returns the browser-resolved owner including
an external form selected by the `form` attribute. `resetValidity()` clears only consumer-supplied
custom validity and recomputes the current native/required constraints; it leaves
`value`/`defaultValue` and prior interaction state unchanged, so an intrinsically invalid input
stays invalid.

Three more native passthroughs:

- `valueAsDate: Date | null` / `valueAsNumber: number` — native getters/setters for date/time and
  numeric input types, with the native UTC convention (`type="date"` is UTC midnight, `type="time"`
  is 1970-01-01 with UTC clock fields), unlike the local-time accessors of `lr-date-input`,
  `lr-date-picker` and `lr-time-input`. Assignment synchronizes `value`, form value, and validity
  without emitting a user edit event; unsupported types retain the native `null`/`NaN` behavior.
- `valueAsLocalDate: Date | null` / `valueAsUTCDate: Date | null` — explicit
  conventions for `date`, `time` and `datetime-local`: local reads a date at local midnight, a time
  on today's local date and a datetime-local in local time; UTC reads a date at UTC midnight, a time
  on 1970-01-01 UTC (both exactly `valueAsDate`) and a datetime-local in UTC. Setters write the given
  Date's local or UTC fields silently (`null`/invalid clears); other types read `null` and ignore
  assignment.

- `showPicker(): void` — opens the browser's own picker for the current `type` (the time picker, and
  whatever chooser the platform offers for the other types), delegating to the internal native
  `<input>`. Deliberately failure-tolerant: the platform method throws for environmental reasons a
  component can neither detect up front nor usefully report (no user activation →
  `NotAllowedError`, a cross-origin document → `SecurityError`, a non-mutable control →
  `InvalidStateError`), and engines that predate it don't define it at all. A picker that cannot
  open is a **no-op here rather than an exception** you must wrap every call in. Also a no-op while
  `disabled` or `readonly`.
- `stepUp(steps = 1): void` / `stepDown(steps = 1): void` — increment/decrement by `steps` × the
  effective `step`, through the native `<input>`'s own `stepUp()`/`stepDown()`, so `min`/`max`
  clamping and decimal handling stay the platform's. **Silent, like the native methods**: they
  update `value`, the submitted form value and validity, but emit no `input`/`change`. A
  non-finite `steps` falls back to `1`; `0` is a no-op, as is `step="any"`, as is any `type` the
  platform gives no allowed value step (it throws `InvalidStateError` for those, which is swallowed
  here), and as is `disabled` or `readonly`. `type="number"` and `type="time"` are the two that step
  — on a time field the unit is seconds, matching its `step`. They use the current properties in
  that synchronous call and are also no-ops before the native input renders.
  `<lr-number-input>`'s stepper buttons build on these and _do_ emit, because a button press is a
  user edit.

**Events:** native-style composed `input` and `change`, plus `lr-input` (`detail: { value }`,
fired on every user-driven edit) and `lr-change` (`detail: { value }`, fired on the native
`change` timing), `blur`/`focus` (re-dispatched bubbling + composed from the internal native input's
own `blur`/`focus`), and
`lr-clear` (no detail, fired after the clear action's `input`/`lr-input`/`change`/`lr-change`
sequence). The cancelable `lr-change-request` carries the proposed and previous strings before commit.
`lr-invalid` (no detail) fires when a validity check finds the input invalid.
`lr-input-settled` (`detail: { value }`, non-cancelable) fires once, `debounce` ms after the last
keystroke, alongside the per-keystroke `input`/`lr-input` pair; see `debounce` above for the flush
and cancellation rules. Never fires while `debounce` is unset, `0`, or non-finite.

**Slots:** `label`, `hint`/`help-text`, `error`, `start`/`prefix` (aliases before the input),
`end`/`suffix` (aliases after the input and built-in actions), `clear-icon`,
`show-password-icon`, and `hide-password-icon`.

**CSS parts:** `form-control`, `form-control-label`, `label`, `base`/`form-control-input`/
`input-wrapper` (compatibility names on the row wrapping the native input and actions), `input`,
`password-toggle`, `password-toggle-button`
(present only when `type="password"` **and** `password-toggle` is set), `start`, `end`,
`prefix` (alias of `start`), `suffix` (alias of `end`),
`clear-button` (non-empty clearable `text`/`search` inputs only, with a stable field height as it appears or disappears),
`hint`/`form-control-help-text` (compatibility names on the same hint node), `error`, and
`keypad`/`keypad-key` (only with `keypad`).
In a constrained row the native field gives up its spare width first, so a short adornment such
as a measurement unit (`kWh`) stays whole beside a narrow value. While a `start` or `end` adornment
is shown the field keeps a four-character floor; only then do the adornments shrink: each is
capped at half the row, and genuinely long adornments ellipsize inside that allocation rather than
widening a narrow field. The floor holds against the fixed clear, password-toggle and stepper
actions too, so a row with an adornment that is narrower than those actions plus the floor
overflows rather than hiding the value. A row without adornments has no floor: its field still
yields entirely to those actions. A shrink-to-fit container still sizes the field to its native
intrinsic width. Label, hint, and error text wrap at unbroken boundaries. The
`Narrow RTL (320px)` story exercises both adornments with a clear action and localized long copy.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described under "The required-field marker"
above, and the reference implementation every other labelled control in the library shares, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it. With no label text the part is hidden and
no glyph is painted.

**Themeable custom properties:** `--lr-input-padding-block`, `--lr-input-padding-inline`,
`--lr-input-font-size`, `--lr-input-control-min-height` — all four have private defaults that follow
`size` (`2xs`…`xl`), while inherited or direct public values remain authoritative; the same pattern
`lr-select`'s `--lr-select-trigger-padding`/`--lr-select-font-size` use.
`--lr-input-font-family` (default `inherit`) sets only the native input's font family, leaving
the label and hint on the host font.
`--lr-input-control-height` pins an **exact** outer control-row height (both floors and caps it) —
for example to pixel-match an `<lr-select>` or `<lr-combobox>` in the same toolbar row. It is
undeclared by default, leaving `--lr-input-control-min-height` as a floor only and the row free to
grow. `--lr-input-gap` (default `--lr-space-xs`, the gap inside `[part='input-wrapper']`) is
retunable without a `::part(input-wrapper)` rule and, unlike the four properties above, does not
vary by `size` — the adornment gap a text field wants between an adornment and the caret is looser
than the icon-beside-label gap the ladder is tuned for. `--lr-input-radius` (default
`--lr-form-control-radius`, its corner radius) is retunable the same way but _does_ follow the tier:
the two tightest tiers take a smaller radius, since a 6px corner on a 20px-tall control reads as a
lozenge. `pill` changes its private default to `--lr-radius-pill`; an inherited or direct public
value still wins. `lr-number-input`/`lr-native-time-input` inherit both
unchanged. The separate segmented `lr-time-input` also consumes the documented input theme tokens.

`--lr-input-fill` (default `var(--lr-color-surface)`) is the control row's background and
`--lr-input-border-color` (default `var(--lr-color-border)`) its border color. `appearance` changes
their private fallback roles rather than the public hooks, and the documented defaults are
`appearance="outlined"`'s values. Ancestor theme wrappers therefore still win. Setting either
directly retunes the surface
without a `::part(input-wrapper)` rule and without leaving the `appearance` vocabulary behind.
`--lr-input-focus-border-color` independently retunes the focused row, and the shared field halo
`--lr-form-control-focus-shadow` (default `none`) adds a `box-shadow` layer while the row holds
focus — one name for every field-shaped control in the library, additive rather than a replacement
for the focused border. Built-in clear/password
actions and `lr-number-input` steppers share `--lr-input-action-color`,
`--lr-input-action-hover-color`, `--lr-input-action-active-color`, and
`--lr-input-action-active-bg`; all fall back to the previous text/surface semantic tokens.
`--lr-input-placeholder-color` colours the placeholder text and falls back to
`--lr-input-action-color`, so retinting the actions alone still retints the placeholder.
For `type="time"`, the browser-native picker indicator gains disabled-gated hover and focus-visible
affordances through `--lr-input-time-picker-hover-bg`, `--lr-input-time-picker-active-bg`,
`--lr-input-time-picker-focus-bg`, and `--lr-input-time-picker-focus-ring` (falling back to
brand-quiet/brand and the canonical focus-ring token).

### Shared form vocabulary — `size`, `appearance`, `pill`, and custom validity

Four things every form control in this family now spells the same way. They are documented here
because `lr-input` is where a reader meets all four at once; each component's own list restates only
what is specific to it.

- **`size` accepts both spellings of every tier.** The canonical ladder is
  `2xs`/`xs`/`s`/`m`/`l`/`xl`, and `small`/`medium`/`large` — Web Awesome's and Shoelace's names —
  are accepted as exact synonyms for `s`/`m`/`l`. `el.size` reads back the spelling supplied.
  One ladder drives `lr-button`, `lr-input`, `lr-select`, `lr-combobox`,
  `lr-date-input`, `lr-textarea`, `lr-checkbox`, `lr-radio`, `lr-switch` and `lr-slider`, so
  same-`size` controls line up in a toolbar row by construction. Retune a whole tier from one place
  with `--lr-theme-form-control-height-*` rather than per component. Set
  `--lr-theme-form-control-radius` on the same ancestor to give these controls one shared corner
  radius across every tier; without it, the compact `2xs`/`xs` tiers retain their smaller default
  radius.
- **`appearance` is the fill vocabulary and nothing else.** On the text and date fields
  (`lr-input`, `lr-textarea`, `lr-date-input`, `lr-time-input`, `lr-phone-input`, `lr-otp-input`)
  every value paints the same: `outlined` (surface fill and border), `filled-outlined` (raised fill
  and border), `filled` (raised fill, no border), `plain` (neither) and `accent` (a quiet brand tint
  with a brand border, so typed text keeps its contrast). Container treatment uses `frame` (`card`/`plain`).
  `lr-button` adds `quiet` and `link`. Text fields
  (`lr-input`, `lr-textarea`, and `lr-select`) default to `outlined`; `lr-button` defaults to `accent`.
- **`pill` rounds the control's ends.** Available on `lr-input`, `lr-number-input`, `lr-time-input`,
  `lr-textarea`, `lr-select`, `lr-combobox`, `lr-date-input`, `lr-phone-input`, `lr-token-input`,
  `lr-button` and `lr-radio-button`. In every case it does exactly one thing — re-assign that
  component's own `--lr-*-radius` knob to `--lr-radius-pill` — rather than declaring a radius on a
  part, so the knob stays the single corner-radius override point and a consumer's own value still
  wins over it.
- **`setCustomValidity(message)` and `resetValidity()` are on every form-associated value control
  here and on the form-associated `lr-button` submitter.** `lr-icon-button` is not form-associated.
  These methods handle a rejection no client-side constraint can express — a server-side
  "that email is already registered". A non-empty message raises `customError` and becomes
  `validationMessage`, so the control fails `checkValidity()`, blocks submission, and matches
  `:invalid`/`:state(invalid)`.
  `''` clears it and republishes the control's _own_ computed validity rather than forcing it valid:
  a required-and-empty field goes back to `valueMissing`. The message survives every intrinsic
  recomputation and a `form.reset()`, exactly like a native control; `setCustomValidity('')` or
  `resetValidity()` clears it. `resetValidity()` affects only that consumer layer and recomputes the
  current intrinsic constraints: it does not change `value`/`defaultValue`, make the control
  pristine again, or force an intrinsically invalid value valid. The message is used verbatim,
  never localized, because it is caller-supplied content.

### Enter-to-submit

Pressing Enter in a single-line text control submits the ancestor `<form>`, the implicit submission
a native `<input>` performs. The internal input lives in a shadow root and has no form owner of its
own, so the platform can never run it here; the component does, following the platform's own rules
rather than an approximation of them:

- The keystroke must be a **bare** Enter — any of Ctrl/Cmd/Alt/Shift held makes it an application
  shortcut (send-and-keep-open, insert-newline, open-in-new-tab), never a submission.
- An Enter **during IME composition** commits the highlighted candidate; submitting there would
  throw away the word being typed, so it is skipped.
- A keydown `defaultPrevented` during propagation stays vetoed, including by a bubbling listener on
  the host or an ancestor. Submission runs after those listeners have handled the keystroke.
- The **submitter is resolved, not skipped**: the form's default button is the first submit
  control in `form.elements`, so its `name`/`value` entry and its
  `formaction`/`formmethod`/`formnovalidate` overrides all reach the submission. A native button
  goes through `form.requestSubmit(submitter)`; an `<lr-button type="submit">` is a form-associated
  custom element, which `requestSubmit()` rejects with a `TypeError`, so it is activated through its
  own `click()` — the same path a real click takes.
- A **disabled default button blocks** implicit submission: when the first submit control is
  disabled (directly or by a `<fieldset disabled>`), Enter submits nothing, never a later submit
  button and never the form without a submitter, matching the platform.
- A form with **no** submit button submits implicitly only when it holds at most one field that
  blocks implicit submission, matching the platform.
- It runs through `requestSubmit()`, never `submit()`, so the `submit` event fires and interactive
  constraint validation blocks an invalid form exactly as a real submit button would. Each control
  also gates on its own `disabled`/`readonly` first.

**Deliberately not wired everywhere.** Enter means something else in several controls, and implicit
submission must never shadow it: `lr-textarea` and `lr-code-editor` insert a newline, which is the
whole point of a multi-line surface; `lr-select`'s `role="combobox"` trigger opens the listbox (and
then commits the active option), per the ARIA pattern; and `lr-date-picker` selects the focused day
in the calendar grid. The controls that _do_ wire it are `lr-input` (and its `lr-number-input`/
`lr-native-time-input` shared implementations), the separate segmented `lr-time-input`, `lr-combobox`,
`lr-date-input`, `lr-phone-input`, `lr-token-input` and `lr-otp-input`.

### Exact-height hatches — the one rule that applies to all of them

Several controls expose the same pair: a per-`size` `*-min-height` **floor**, and an exact
`*-height` **cap**. The family is `--lr-input-control-height`, `--lr-select-trigger-height`,
`--lr-combobox-trigger-height`, `--lr-date-input-control-height`, `--lr-button-height`,
`--lr-known-date-field-height`, and `--lr-chip-height`. Every one of them behaves identically:

- **Each is undeclared by default.** The component reads it only through two `var()` fallbacks —
  `min-block-size: var(--lr-x-height, var(--lr-x-min-height))` and
  `block-size: var(--lr-x-height, auto)` — so leaving it unset is what makes the per-tier floor
  and the content-driven height work at all.
- **Setting one to `auto` is not the same as leaving it unset.** `auto` is a perfectly valid
  _declared_ value, and a declared value wins over the `var()` fallback arm — so `auto` silently
  turns the per-tier `*-min-height` floor into dead code, and nothing anywhere reports it. To
  return a control to default behavior, **remove** the declaration; never neutralize it with
  `auto`.
- Because the component itself never declares them, each can be set inline on the element, from an
  ancestor, or from an outer-tree rule (`lr-input { --lr-input-control-height: 44px }`) — no
  `::part()` rule needed.
- **A dead declaration is invisible in source.** There is no way to tell a live `--lr-*`
  declaration from a shadowed or defeated one without rendering: a test asserting on stylesheet
  text passes either way. Assert the rendered `min-block-size`/`block-size` via
  `getComputedStyle` on the real element instead of reading the custom property back.

**Optional peer deps:** none.

```html
<lr-input type="password" label="Password" password-toggle></lr-input>
<lr-input type="email" label="Email" required></lr-input>
<lr-input size="s" placeholder="Compact"></lr-input>
<lr-input appearance="plain" pill placeholder="Pill, no chrome"></lr-input>
<lr-input
  type="number"
  min="0"
  max="10"
  step="0.5"
  without-spin-buttons
  label="Weight"
></lr-input>
<lr-input type="search" clearable value="workflow" aria-label="Search"
  ><span slot="start">⌕</span></lr-input
>
<lr-input type="time" label="Reminder" id="reminder"></lr-input>
<button type="button" id="open-picker">Pick a time</button>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-input.js";
  const time = document.getElementById("reminder");
  // showPicker() needs user activation, so drive it from a real click.
  document
    .getElementById("open-picker")
    .addEventListener("click", () => time.showPicker());
</script>
```

`password-toggle`, `pill` and `without-spin-buttons` all default to `false`, so the plain
attribute form is enough to turn each on. `autofocus` is likewise `false`-defaulting — none of
these four needs the property form to be reset.

**A new-password field.** Set `autocomplete` explicitly: use `new-password` for set/change/reset
flows and `current-password` for login. A confirmation pair can use `match`:

```html
<lr-input
  type="password"
  id="new-password"
  label="New password"
  password-toggle
  autocomplete="new-password"
  minlength="12"
  required
></lr-input>
<lr-input
  type="password"
  label="Confirm password"
  password-toggle
  autocomplete="new-password"
  match="new-password"
  required
></lr-input>
```

Set `autocomplete="new-password"` on both fields in the pair; there is no purpose-derived default.
`match` makes the second field fail with a localized `customError` while its value differs from the
first field's, referenced here by id.

**Known gotchas:**

- `type="email"`/`type="number"` delegate constraint validation to the internal native `<input>`'s
  own browser-computed `validity` (format/range/step), bridged into this element's own
  `ElementInternals` — not a second hand-rolled regex check. The same bridge carries
  `minlength`/`maxlength`/`pattern`, so `validity` reports the full native set: `valueMissing`,
  `typeMismatch`, `rangeUnderflow`, `rangeOverflow`, `stepMismatch`, `tooShort`, `tooLong`,
  `patternMismatch`, and `badInput`.
- **`tooShort`/`tooLong` also fire for a value assigned from script.** The native flags are raised
  only for a value the _user_ edited, so the component recomputes both from its own `value` and ORs
  them in; `el.value = <over-length>` reports `tooLong` rather than silently submitting. Lengths
  count UTF-16 code units, matching the native control (one emoji counts as two). `patternMismatch`
  needs no such handling — the platform applies `pattern` to script-assigned values already.
- **Validation messages use the field’s Lyra locale.** `valueMissing` uses `fieldRequired`.
  Type, pattern, range, step, length and bad-input failures use `valueInvalid`. A failed
  declarative `match` uses `matchMismatch` and sets `customError`. A non-empty message passed
  to `setCustomValidity()` is returned verbatim.
- An empty value is never `tooShort` and never a `patternMismatch` — both native constraints skip
  the empty string, and `required` is what rejects it.
- `password-toggle` and its CSS part render only for `type="password"` with the opt-in attribute.
  Native number spinners remain visible unless `without-spin-buttons` is set; `lr-number-input`
  defaults to its own stepper pair.
- `showPicker()` can return without opening a picker. `stepUp()`/`stepDown()` emit no `input` or
  `change`; downstream observers needing those events should use a user affordance or emit them.
- A `match` id resolves in this element's own root. Use a direct element reference
  (`confirm.match = passwordEl`) across shadow roots. An unresolved id makes the constraint inert.

**Additional API surface:**

- `click()` — Activates the internal input.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-form-control-transition` (default `none`): Opt-in `transition` for the control row's
  border, fill and focus halo (for example `border-color 150ms, box-shadow 150ms`); reduced motion
  (the operating-system setting or a `data-lr-motion="reduce"` scope) always disables it. `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input` share it.

## `lr-number-input`

Add `keypad` for touch entry on the same form-associated field. The pad shows digits and a decimal
separator from the effective locale, backspace, Apply and Cancel. `fractionDigits` (attribute `fraction-digits`) limits keypad
fractional digits (default 2; 0 hides the separator), and `maxDigits` (attribute `max-digits`) limits total keypad digits
(default 16). Both accept up to 150 digits. Use `step="0.01"` for hundredths or `step="any"` for
arbitrary fractions. `inputmode="none"` suppresses the software keyboard on supporting devices.

The first digit starts a replacement. Backspace edits the current value. Each accepted keypad edit
updates the field and its canonical form value and emits `input` and `lr-input`. Apply validates
the native constraints and emits `change` and `lr-change` once when the value differs from the last
committed one, keyboard edits made before the pad was used included. A backspace that would leave
only a sign clears the entry. Cancel restores
the starting value and emits input when restoration changes it. Physical text entry keeps its normal
editing behavior.

Inherits `lr-input`'s `label-placement` attribute and its label-column tokens
(`--lr-form-control-label-inline-size`, `--lr-form-control-label-gap`,
`--lr-form-control-label-collapse-inline-size`) and touch floor
(`--lr-form-control-touch-font-size-min`).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

A numeric field with the complete `lr-input` form, validation and native-editing contract, plus its
own increment/decrement stepper pair. Its constructor and `connectedCallback()` both force
`type = 'number'`; all inherited `lr-input` form and editing APIs remain available.

`stepUp()` and `stepDown()` use the current `value`, `step`, `min`, and `max` properties in the same
synchronous call, including changes made immediately beforehand. They preserve native step alignment
and bounds, update form submission silently, and remain no-ops before the native input has rendered
or while disabled/readonly. Native `step="any"` remains a non-steppable no-op.

**Locale-aware entry (`localized`).** `localized: boolean = false` (attribute `localized`,
reflected) reads and shows numbers with the grouping and decimal separators of the effective locale
(`lang`/`locale`): in `de` or `ro`, typing `25.000` gives twenty-five thousand and `10,24` gives ten
point two four. `value`, the submitted form value and `valueAsNumber` keep the native
`type="number"` form (`25000`, `10.24`), so the server and the `value`/`default-value` attributes
always use `.` and no grouping; a prefilled `value="1234567.5"` displays `1.234.567,5` in `de`.
A detached native number input checks the parsed value against `required`, `min`, `max` and `step`.
As on the default field, `valueMissing` uses Lyra’s `fieldRequired` message, and range, step and
bad-input failures use `valueInvalid`. Grouping
is checked rather than ignored: text the locale would not write (`10.24` in `de`, `10,24` in `en`,
`1,234,567` in `en-IN`) reports `badInput` and leaves `value` empty instead of misreading the
entry. Any space counts as the group of a space-grouping locale (`fr`), and locale digits
(`ar-EG`) are accepted. Typed text stays as entered until `change` or blur, which re-format it;
stepping and programmatic writes re-format immediately, and a locale change re-formats the shown
value, including typed text that parsed; text that did not parse stays as typed and keeps reporting
`badInput`. The internal input becomes a text field with `role="spinbutton"`, `aria-valuenow`,
`aria-valuetext` and `aria-valuemin`/`aria-valuemax`, and ArrowUp/ArrowDown step the value with
the same `input`/`lr-input`/`change`/`lr-change` sequence as a stepper click (while readonly or
disabled they keep the text field's own caret movement). A step commits any text typed before it,
so leaving the field afterwards commits nothing again. A programmatic `value` write or form reset
replaces typed text even when the value itself is unchanged. The default
`inputmode="numeric"` is unchanged; set `inputmode="decimal"` when fractions are expected so touch
keyboards offer the separator. Unset, the field is the native number input, unchanged.

**Either decimal mark (`decimal-separator="any"`).** `decimalSeparator: LyraNumberInputDecimalSeparator
= 'locale'` (attribute `decimal-separator`; `'locale' | 'any'`, unsupported values read as
`'locale'`). `'any'` is an ungrouped entry mode for forms that promise either decimal mark: exactly
one comma or one period is the fractional separator whatever the effective locale, so `12,34` and
`12.34` both give `12.34` in `en` and in `fr`. A second separator, mixed (`1.234,5`) or repeated
(`1,2,3`), and any group separator (`1 234`) report `badInput` and leave `value` empty; the typed
text stays for correction. `value`, the submitted value, `valueAsNumber` and `required`/`min`/
`max`/`step` validity work on the canonical value exactly as with `localized`, and the field shows
its value ungrouped with the locale's decimal symbol (`1234567,5` in `fr`). It turns on the same
text-field entry, `role="spinbutton"` semantics and Arrow-key stepping as `localized`. The default
`'locale'` keeps locale-strict parsing.

```html
<lr-number-input name="amount" label="Amount" decimal-separator="any" step="any" inputmode="decimal"></lr-number-input>
```

```html
<lr-number-input lang="de" localized label="Betrag" name="amount" step="0.01" inputmode="decimal"
  value="25000"></lr-number-input>
<!-- shows 25.000; submits amount=25000 -->
```

Changing own `disabled` from true to false in the same task that disables an ancestor fieldset keeps
the native editing control effectively disabled. The enabled first-legend exception and explicit
own-disabled state retain their native meaning; validity and form submission follow the effective
disabled state.

**Inherits:** all public surface from `lr-input`.

**Additional inherited attributes:** `filled`, `help-text`, `match`, `title`, `with-hint`, and
`with-label` retain their `lr-input` meanings.

**Additional inherited slots:** `clear-icon`, `help-text`, `hide-password-icon`, `prefix`,
`show-password-icon`, and `suffix`. Clear/password icon slots have no visible effect while their
corresponding actions are absent.

**Additional inherited CSS parts:** `form-control-help-text`, `form-control-input`,
`password-toggle-button`, `prefix`, and `suffix`; conditional parts exist only when their input
content or action is rendered.

**Additional inherited theme properties:** `--lr-form-control-focus-shadow`,
`--lr-form-control-required-color`, `--lr-form-control-required-content`,
`--lr-form-control-required-offset`, `--lr-input-action-active-bg`,
`--lr-input-action-active-color`, `--lr-input-action-color`, `--lr-input-action-hover-color`,
`--lr-input-time-picker-active-bg`, `--lr-input-time-picker-focus-bg`,
`--lr-input-time-picker-focus-ring`, and `--lr-input-time-picker-hover-bg`. These keep the same
meaning as on `lr-input`; native-time picker hooks do not paint a numeric input.

The inherited `--lr-input-*` theme inputs keep `lr-input`'s ancestor-theme precedence; the number
subclass does not redeclare them on its host.
Beside the stepper pair it keeps `lr-input`'s constrained-row allocation: the number field gives up
its spare width first, down to a four-character floor while a unit is shown, so a short `end` unit
stays whole (the `Narrow Measurement Unit` story). A stepper row with a unit therefore needs room
for the steppers plus that floor; without a unit the field still yields entirely to the steppers.
It also installs the shared six-tier size sheet: stepper-bearing rows follow the same rendered
action-height ladder as `lr-input` instead of remaining at the default tier for every `size`.

**Properties:** `size` (`2xs`…`xl`), `appearance`, `pill`, `autofocus`, `placeholder`, `readonly`,
`label`, `hint`, `errorText`
(`error-text`), `accessibleLabel` (`aria-label`), `autocomplete`, `spellcheck`, `autocapitalize`,
`autocorrect` (boolean readback; accepts `boolean | 'off' | 'on'` writes), `inputMode`
(`inputmode`), `enterKeyHint` (`enterkeyhint`), and
`min`/`max`/`step` (the native numeric constraint validation), all inherited from `lr-input` with
identical meaning. This component changes the mapped defaults to `appearance='outlined'`,
`inputMode='numeric'`, and `step=1`. `clearable` (and its `with-clear` spelling),
`passwordVisible` (`password-visible`), and `minlength`/`maxlength`/`pattern` are inherited but
inert — see gotchas. Also inherited from `lr-input`, with identical meaning:
`defaultValue: string = ''` (attribute `value`, reflected) — the reset value; and
`customError: string | null = null` (attribute `custom-error`, reflected) — a consumer-supplied
validation message. `getForm()` returns the browser-resolved form owner, including an external
owner selected by `form`; `setCustomValidity(message)` sets or clears `customError` without
discarding intrinsic validity; `resetValidity()` clears only that consumer layer and recomputes
the current intrinsic constraints, leaving `value`/`defaultValue` and prior interaction state
unchanged.

Stepper switches:

- `withoutSteppers: boolean = false` (attribute `without-steppers`, not reflected) — hides the
  increment/decrement pair the control row renders by default.
- `withoutSpinButtons: boolean = true` (attribute `without-spin-buttons`, reflected) — the same
  knob `lr-input` exposes, but **defaulted the other way here** (`lr-input`'s default is `false`),
  so the component's own steppers are never shown alongside the browser's built-in spin buttons.
  It is `true`-defaulting, so `without-spin-buttons="false"` / `.withoutSpinButtons=${false}`
  brings the native pair back. The two properties are independent: `without-steppers
without-spin-buttons="false"` returns the field to a plain native `<input type="number">`.

Each stepper drives the inherited `stepUp()`/`stepDown()`, so `min`/`max` clamping and decimal
handling stay the platform's. Unlike those silent methods, a stepper **click** is a user edit and
emits the same `input`/`lr-input`/`change`/`lr-change` sequence typing would — but only when the
value actually moved, so clicking at a bound is inert rather than emitting a no-op edit. Clicking
also returns focus to the field.

The steppers are deliberately outside the tab order (`tabindex="-1"`), like the native spin buttons
they stand in for: a keyboard user steps the value with ArrowUp/ArrowDown on the field itself, which
the native `<input type="number">` already handles, so making them tab stops would add two stops per
field for no new capability. Each carries a localized accessible name and the shared
`--lr-icon-button-size` hit-area floor in both axes, and both are disabled while the field is
`disabled` or `readonly`; a read-only field's steppers are also dimmed with `--lr-opacity-disabled`.

**Events:** The cancelable `lr-change-request` carries the proposed and previous strings in `{ value, previousValue }`. Calling `preventDefault()` restores the previous value and suppresses the change events.
`input`/`change` (native-style, composed), `lr-input`/`lr-change`
(`detail: { value }`), `focus`/`blur` (re-dispatched bubbling + composed from the internal native
input), and `lr-clear`
(inherited, never fired here). The inherited `lr-invalid` (no detail) fires when a validity check
finds the input invalid. The internal native `beforeinput` is cancelable, bubbles, and composes;
calling `preventDefault()` on the host vetoes the edit before `value` changes. It also inherits `lr-input-settled` (`detail: { value }`, non-cancelable), which fires once
`debounce` ms after the last keystroke when `debounce` is set; see `lr-input`'s own `debounce`
entry for the flush and cancellation rules. A stepper click and a keypad key each feed it like a
keystroke, so it settles with the value they produced.

**Custom states:** `:state(blank)` while the value is empty (from the first render), and
`:state(focused)` while focus is within the field; removing a focused field clears it. The shared
`required`, `optional`, `valid`, `invalid`, `user-valid` and `user-invalid` states keep their
`lr-input` meanings.

**Slots:** `label`, `hint`, `error`, `start`, `end`, `decrement-icon`, and `increment-icon`.

**CSS parts:** `keypad` (touch pad), `keypad-key` (individual keys), `keypad-output` (localized entry), `form-control`, `form-control-label`, `label` (the visible label content), `base` (compatibility name for the
control row; use `number-input`), `number-input` (the numeric control row; it is the same node as
`base` and the inherited `input-wrapper` part), `input-wrapper`, `input`, shared `stepper`, mapped
`stepper-decrement` / `stepper-increment`, and compatibility `stepper-down` / `stepper-up` (the two
stepper buttons, rendered only while both switches permit them; they sit side by side
between the built-in clear/password actions and the `end` adornment, and each one rotates the shared
chevron glyph inside its icon slot — a quarter turn one way in `stepper-up`, the other way in
`stepper-down`; a replacement `increment-icon`/`decrement-icon` is not rotated — so a consumer
replacing the button chrome keeps the same up/down orientation), `start`, `end`,
`hint`, `error`, plus the inherited `clear-button` and `password-toggle`, neither of which this
component ever renders.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**Themeable custom properties:** inherited from `lr-input`, identical in meaning —
`--lr-input-control-min-height`, `--lr-input-control-height`, `--lr-input-padding-block`,
`--lr-input-padding-inline`, `--lr-input-font-family`, `--lr-input-font-size`, `--lr-input-gap`, `--lr-input-radius`,
`--lr-input-fill`, and `--lr-input-border-color` (all
but `--lr-input-control-height`, `--lr-input-font-family` (default `inherit`) and `--lr-input-gap` follow the active `size` tier;
`--lr-input-control-height` stays undeclared until you pin an exact
row height, `--lr-input-fill`/`--lr-input-border-color` swap per `appearance` instead of per tier,
and `--lr-input-gap` — like `--lr-button-gap` — is constant across the ladder). The steppers take their font size from `--lr-input-font-size` and their
minimum box from `--lr-icon-button-size`.
The inherited `--lr-input-focus-border-color`, `--lr-input-placeholder-color` and four
`--lr-input-action-*` hooks also apply to the numeric row and its steppers, so their state paint can
be isolated from other form controls.
The exact-320px RTL story keeps long label/hint copy and both fixed-size steppers within the host.

```html
<lr-number-input
  label="Quantity"
  min="0"
  max="99"
  step="1"
  value="1"
></lr-number-input>
<!-- A bare numeric field: no steppers, and the browser's own spinners back: -->
<lr-number-input
  label="Quantity"
  without-steppers
  without-spin-buttons="false"
></lr-number-input>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-number-input.js";
</script>
```

**Known gotchas:**

- **`without-spin-buttons` defaults to `true` here.** Only the literal string `"false"` parses as
  `false`; every other attribute value — including an empty one, and including _removing_ the
  attribute — parses as `true`. So `?without-spin-buttons=${false}` and a removed attribute cannot
  reset it; use the `="false"` attribute value or the `.withoutSpinButtons=${false}` property
  binding. It reflects as an empty attribute while `true` and is absent while `false`; assert the
  rendered result, not the attribute's presence.
- `clearable`/`clear-button`/`lr-clear` are inert: the clear action only renders for
  `type="text"`/`"search"`. `password-visible`/`password-toggle` are likewise inert, since the
  toggle only renders for `type="password"`. `minlength`/`maxlength`/`pattern` are inert too — the
  platform ignores all three on `type="number"`; use `min`/`max`/`step` instead. With `localized`,
  the internal input is a text field, so `maxlength` does limit typing there; validity still ignores
  all three.
- `type` is re-forced to `number` on every connect, but a later `el.type = 'text'` on a connected
  element is not reverted — use `lr-input` when the type has to change.

<a id="date-and-time-controls"></a>

`--lr-form-control-label-line-height` (default `inherit`) sets the label line height, and `--lr-input-font-variant-numeric` (default `inherit`; for example `tabular-nums`) sets the field text's numeric figures, shared with `lr-input`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-input-line-height` (default `inherit`): Line height of the native input text.
- `--lr-input-number-direction` (default `ltr`): Inline direction of numeric content (`type="number"`), which renders left-to-right by default so digits and signs keep their order. Set `rtl` to start the number at the right edge in a right-to-left layout.
- `--lr-form-control-transition` (default `none`): Opt-in `transition` for the control row's border, fill and focus halo; reduced motion (the operating-system setting or a `data-lr-motion="reduce"` scope) always disables it.

## `lr-time-input`

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A locale-aware segmented field and column picker mirroring `wa-time-input`. Its wire and submitted
value is always timezone-free, 24-hour ASCII: `HH:mm`, or `HH:mm:ss` when seconds are visible.
Locale changes segment order, separators, digits, and day-period labels — never the wire value.
Typing accepts both ASCII digits and the active locale's digit glyphs, and validation-message
bounds use the same localized time presentation rather than exposing the ASCII wire form.
An incomplete draft remains visible for editing but submits `''` and raises `badInput`. When a
locale, `hour-format` or `step` change hides the only blank segment, the displayed complete time
becomes the value silently, like any other programmatic change.
Arrow keys, Home and End reveal wheel options within their own column as focus moves.
The clear/expand actions sit directly in the shared outer height ladder: compact tiers grow only
enough for their hit targets, while `l` and `xl` retain the shared 40px and 56px heights rather
than adding outer padding around the buttons.

Removing `label` or `hint` safely omits that content while retaining native `null` property
readback. Explicit empty strings remain empty; later supplied text renders normally.

**Properties:**

- `value: string` (also accepts a `Date` or `null` when assigned) — strict `HH:mm`, optional
  `:ss`/`.sss`; `Date` reads local clock fields without timezone conversion. Invalid strings and
  `null` normalize to `''`. `valueAsNumber` is milliseconds since midnight (`NaN` while blank),
  and `valueAsDate` applies the clock fields to today's local date (`null` while blank) — unlike
  the native `<input type="time">.valueAsDate` used by `lr-native-time-input` and
  `lr-input type="time"`, which is 1970-01-01 with UTC clock fields, so a Date moved between them
  shifts by the UTC offset. Both are settable, like the native properties: assigning `valueAsNumber`
  sets `value` from the same scale, and out-of-range or non-finite figures clear the field rather
  than wrapping into a different time; assigning `valueAsDate` reads the same local clock fields
  back off the Date, so it round-trips with the getter, and `null`/an invalid Date clears. Both
  assignments are silent, again like the native properties. `valueAsLocalDate` (identical to
  `valueAsDate`) and `valueAsUTCDate` (UTC clock fields on 1970-01-01, the native reading) name the
  two conventions explicitly; their setters read local or UTC clock fields.
- `defaultValue`, `name`, `form`, `disabled`, `required`, `customError`, `getForm()`,
  `checkValidity()`, `reportValidity()`, `setCustomValidity()`, and `resetValidity()` use the shared form-control
  contract. Reset restores the current declarative `value` default; `readonly` remains focusable
  and submits but cannot be edited. `resetValidity()` clears only consumer custom validity and
  restores the current intrinsic time constraints; it leaves the value/default and interaction
  state unchanged.
- `min = ''`, `max = ''` accept the same canonical time syntax. `min <= max` is an ordinary
  closed range; `min > max` is an overnight range (for example `22:00` through `06:00`).
- `step: number | 'any' = 60` is seconds. A numeric value below 60 reveals seconds. Numeric
  validation follows native time step-base precedence: valid `min`, otherwise the current reset
  default (`defaultValue`/the `value` content attribute), otherwise midnight. Picker options are
  projected from the complete valid-time grid, so offset, hourly, multi-hour, bounded and overnight
  grids expose only reachable values and retain a selected valid value. `'any'` disables step
  mismatch and exposes the unrestricted segment vocabulary.
- `hourFormat: 'auto' | '12' | '24' = 'auto'` (`hour-format`) overrides the locale's hour cycle.
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`,
  `size` (shared `2xs`…`xl` ladder and `small`/`medium`/`large` aliases), and `pill = false`.
- `label = ''`, `hint = ''`, `errorText = ''` (`error-text`), `withLabel = false`
  (`with-label`), and `withHint = false` (`with-hint`) provide complete form chrome. A host
  `aria-label` names the group. An empty attribute clears the name. Whitespace alone falls back
  to the visible label or localized time name.
- `open = false`, `placement = 'bottom-start'`, and `distance = 0` control the picker.
  `topLayer = false` (`top-layer`, reflected) shows the open popup in the browser top layer where
  the native Popover API exists (placed `fixed`, no DOM node moves), so it paints above a sibling
  stacked over a fixed/sticky, `z-index`ed header; it leaves the top layer once it settles closed
  and applies live while open. Same contract as `lr-popover`'s `top-layer`.
  `show()` / `hide()` return `Promise<void>` and settle after the matching `lr-after-*` event.
- `withClear = false` (`with-clear`) adds a localized clear action; `clearable = false`
  (reflected), the spelling `lr-input`/`lr-select`/`lr-combobox` use, is equivalent. `withNow = false`
  (`with-now`) adds a localized Now footer unless the `footer` slot replaces it.
- `autocomplete = ''` is forwarded to a visually hidden, nameless native time input used only as
  the browser autofill seam; the FACE host remains the sole submitted control.

The read-only `validationTarget: HTMLElement | null` is the segment the browser's validation
message points at.

**Methods:** `focus(options?)`, `blur()`, and `click()` delegate to the active segment; `focus()` and
`click()` are synchronous no-ops while directly or fieldset disabled, so they cannot create focus
events from a removed tab stop. If a controlled locale, `hourFormat`, or `step` change removes the
segment that currently owns focus, the first surviving segment receives focus after the new pattern
renders. A format change never reclaims focus from another control. `show()` and `hide()` control the
picker, while its form methods are described above. A press outside closes the picker through the
overlay stack: a press inside a higher stacked surface (a dialog, a popover or another field's
popup) leaves it open, and one outside press closes only the topmost picker. A `step` too large to
express in milliseconds offers only the step base in the picker. Disconnecting force-closes without a veto and
reconnects with `open`, its attribute, ARIA, popup visibility, and `:state(open)` all closed. A
visible incomplete draft retains its segments, digit buffer, empty submitted value, and `badInput`
state across detach/adoption/reconnect.

**Keyboard:** only one segment is in the tab order. Digits fill the active segment and advance when
no further digit can be accepted; Left/Right moves through the segments in their rendered order,
which stays left-to-right under RTL (the segments keep the hour-before-minute visual order there);
Up/Down steps, Home/End selects the segment edge, and Backspace/Delete clears the segment.
Pasting a canonical time replaces the full value as one edit. Alt+ArrowDown opens the picker.
Inside a picker column, one enabled option is tabbable; ArrowUp/ArrowDown rove, Home/End jump to
the bounds, and Enter/Space activate the focused native option button. Disabled controls project
`disabled` and `tabindex=-1` to every picker option.
`readonly` keeps the segments focusable and navigable but blocks commits, and the picker never
opens (setting `readonly` closes an open one; the expand button is disabled) — the same rule as
`lr-date-input`; `disabled` removes the tab stop, popup, validation, and form submission.

**Events:** User edits fire native `input`. Erasing part of a complete time produces an incomplete draft with
`badInput`, including after blur. Erasing its last visible segment commits the empty value and
fires `change` once. Entering a complete time also fires `change`.
The aliases `lr-input` / `lr-change` carry `{ value }`. `focus` / `blur` cross the shadow boundary once.
`lr-clear` follows activation of the clear button. Cancelable `lr-show` / `lr-hide`
precede popup state changes; `lr-after-show` / `lr-after-hide` follow motion settlement.
`lr-invalid` follows a failed validity check.
The hidden native autofill seam treats an intentional empty `input` followed by `change` as a
single clear transaction, emitting `input`, `lr-input`, `change`, then `lr-change` exactly once.

**Slots:** `label`, `hint`, `error`, `start`, `end`, `clear-icon`, `expand-icon`, and `footer`.

**CSS parts:** `form-control`, `form-control-input`, `form-control-label label` (same node),
`base time-input input-wrapper` (same node), `input`, `segment`, `segment-literal`, `start`, `end`,
`clear-button`, `expand-button`, `expand-icon`, `popup`, `columns`, `column`, `column-item`,
`column-item-selected`, `now-button`, `hint`, and `error`.
The popup sizes to its columns independently of the field. When the available width is narrower
than the columns together, the popup scrolls horizontally. Opening or reopening it reveals the
selected option in each column while preserving focus and the surrounding scroll position.
Each `column` is a block-axis scroll container and explicitly clips inline overflow, so an
undersized `--column-width` cannot introduce a second scrollbar.
The label/hint/error chrome wraps unbroken localized content within the host, while `start`/`end`
adornments shrink and ellipsize. The exact-320px RTL story keeps that copy, the seconds segments,
fixed-size actions, and the open picker contained.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

`error` is ordinary visible validation text referenced by the segmented input through
`aria-describedby`, not a shadow `role="alert"`. It shows only consumer `errorText` or `error`-slot
content, like every sibling field. Style the invalid state with `:state(user-invalid)` or
the `data-invalid` host attribute (present while invalid after interaction; `reportValidity()` on a
disabled or readonly field is not interaction). Native `reportValidity()`/focus feedback therefore
has one description path instead of being duplicated by a second live-region announcement.
The group and every spinbutton expose explicit stateful `aria-invalid`: visible property/slotted
error chrome makes it `"true"` immediately, as does intrinsic/custom invalidity after interaction;
otherwise each owner explicitly exposes `"false"`.
Every spinbutton renders explicit `aria-required="true"` or `"false"`. While required, the
segmented `role="group"` also acquires a localized visually-hidden requiredness description without
overwriting its existing hint/error relationship; removing `required` releases only that text.

**Custom states:** `blank`, `disabled`, and `open`, plus the shared validity states.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
the `form-control-label` node — the one `::after` rule described under "The required-field marker"
above, not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. With no label text the part is hidden and no glyph is
painted.

**Themeable custom properties:** `--lr-time-input-gap` (outer segment/adornment/action gap,
default `--lr-form-control-gap`) and `--lr-time-input-radius` (outer row radius, default
`--lr-form-control-radius`, or `--lr-radius-pill` with `pill`) remain undeclared on the host, so an
ancestor theme wrapper or direct-host value overrides those fallbacks. Also available are
`--lr-time-input-border-color`, `--lr-time-input-fill`, and `--lr-time-input-color` for the
appearance surface; `--lr-time-input-focus-border-color`;
`--lr-time-input-segment-hover-bg`, `--lr-time-input-segment-active-bg`, and
`--lr-time-input-segment-focus-bg`; `--lr-time-input-action-color` (the resting clear/expand
glyphs), `--lr-time-input-action-hover-color`, `--lr-time-input-action-hover-bg`, and
`--lr-time-input-action-active-bg`; `--lr-time-input-placeholder-color` (an empty segment's `--`,
falling back to the action color); and `--lr-time-input-column-hover-bg`,
`--lr-time-input-column-active-bg`, `--lr-time-input-column-selected-bg`,
`--lr-time-input-column-selected-color`, `--lr-time-input-column-selected-font-weight`,
`--lr-time-input-column-selected-hover-bg`, and `--lr-time-input-column-selected-active-bg`.
Outer row height is a pair, not one knob: `--lr-time-input-control-min-height` (default
`var(--lr-form-control-height)`) is the row's height **floor**, taken from the active `size` tier of
the shared form-control ladder, so a time field is exactly as tall as an `lr-input` or `lr-select`
at the same tier; `--lr-time-input-control-height` is **unset by default** and, given a length,
pins the row to exactly that height — flooring and capping it at once, which is what pixel-matches
an `lr-date-input` sharing the same toolbar. Leaving `--lr-time-input-control-height` unset keeps
`--lr-time-input-control-min-height` working as a floor only, and because the component never
declares `--lr-time-input-control-height` on its own host it can be set from an ancestor or an
outer-tree rule just as well as inline on the element.
Every state hook falls back to the exact semantic token or color mix used previously, and remains
undeclared on the host so ancestor themes work. The upstream-compatible `--column-item-height`
(default `calc(var(--lr-size-1em) * 2.25)`) and `--column-width`
(default `calc(var(--lr-size-1em) * 3)`) retain their component-font-relative sizing through the
Lyra `--lr-size-1em` token. `--show-duration` and `--hide-duration` similarly use Lyra
duration-token fallbacks. Each `column` also honors the opt-in theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks
(defaults `thin`/`auto`/`auto`, matching its previous unconditional `scrollbar-width: thin`) — set any of them on `:root` or any ancestor for one
declaration to retheme every internal scroll container in the library.

The shared field halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow` while
this control is focused or open — one name for every field-shaped control in the library, so a halo
is configured once instead of per component. It is additive: the focus outline and the
`--lr-time-input-focus-border-color` edge are the accessibility answer to focus and are never
replaced by it.

The `popup` panel is a floating surface and paints from the **shared overlay-surface family**
(16.0.0): `--lr-overlay-surface`, `--lr-overlay-border` (default `var(--lr-color-border)`),
`--lr-overlay-radius` (default `var(--lr-radius-container)`) and `--lr-overlay-shadow-anchored` (default
`var(--lr-shadow-m)`). None is declared on `:host`, so one declaration on `:root` — or on any
ancestor, to scope it — retints this panel together with every other floating surface in the
library. One deliberate difference from the rest of the family: `--lr-overlay-surface` defaults here
to `var(--lr-color-surface-raised)` rather than the family's own
`var(--lr-color-surface-overlay)`. The picker is a dense grid of time cells dropped from a field,
and the raised tone is what separates it from the field's fill — `--lr-color-surface-overlay`
resolves to the plain page surface in light mode and would erase that separation, while in dark
mode the raised tone is already distinct from the page, so this panel never had the
reads-as-a-hole problem the family exists to fix. Setting `--lr-overlay-surface` still repaints it
along with every other popup. The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this panel belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` (16.0.0) — the `popup` panel reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-time-input>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset time input beneath it.

```html
<lr-time-input
  label="Start time"
  value="09:30"
  with-clear
  with-now
></lr-time-input>
<lr-time-input label="Precise time" step="15" value="09:30:15"></lr-time-input>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-time-input.js";
</script>
```

Further custom properties:

- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-form-control-label-gap` also spaces a label above the field.

## `lr-native-time-input`

Inherits `lr-input`'s `label-placement` attribute and its label-column tokens
(`--lr-form-control-label-inline-size`, `--lr-form-control-label-gap`,
`--lr-form-control-label-collapse-inline-size`) and touch floor
(`--lr-form-control-touch-font-size-min`).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

The Lyra 7 browser-native time field preserved under an explicit tag. It shares the input
implementation with `lr-input`, forces its internal native input to `type="time"` on construction and reconnect, and retypes
`min`/`max` so time-shaped attributes such as `09:00:30` are forwarded verbatim instead of parsed
as numbers. Use it when the browser/OS picker is preferred; new `wa-time-input` migrations should
use the segmented `lr-time-input` above.

`stepUp()` and `stepDown()` use the current `value`, `step`, `min`, and `max` properties in the same
synchronous call, including changes made immediately beforehand. They preserve native step alignment
and bounds, update form submission silently, and remain no-ops before the native input has rendered
or while disabled/readonly. Native `step="any"` remains a non-steppable no-op.

Changing own `disabled` from true to false in the same task that disables an ancestor fieldset keeps
the native editing control effectively disabled. The enabled first-legend exception and explicit
own-disabled state retain their native meaning; validity and form submission follow the effective
disabled state.

**Shared input surface:** the properties and methods below are inherited from the shared input
implementation. `LyraNativeTimeInput` is not a subclass of the public `LyraInput` constructor, so
`nativeTime instanceof LyraInput` is false. `LyraNumberInput` remains a `LyraInput` subclass.

**Inherited attributes:** `appearance`, `aria-label`, `autocapitalize`, `autocomplete`,
`autocorrect`, `autofocus`, `clearable`, `debounce`, `enterkeyhint`, `error-text`, `filled`,
`help-text`, `inputmode`, `label`, `label-display`, `label-placement`, `match`, `maxlength`,
`minlength`, `password-toggle`, `password-visible`, `pattern`, `pill`, `placeholder`, `readonly`,
`size`, `spellcheck`, `title`, `with-clear`, `with-hint`, `with-label`, and `without-spin-buttons`.
They keep their `lr-input` meanings where applicable to a native time field; text constraints and
password controls do not change its forced `type="time"` behavior. One default differs:
`appearance` is `'filled-outlined'` here (the Lyra 7 look), not `lr-input`'s `'outlined'`.

**Inherited slots:** `clear-icon`, `help-text`, `hide-password-icon`, `prefix`,
`show-password-icon`, and `suffix`, alongside the label/hint/error/start/end slots.
Password icon slots do not render a password action on a time field.

**Inherited CSS parts:** `clear-button`, `form-control`, `form-control-help-text`,
`form-control-input`, `form-control-label`, `label`, `password-toggle`, `password-toggle-button`,
`prefix`, and `suffix`. Conditional parts appear only when their associated content or action is rendered.

**Inherited theme properties:** `--lr-form-control-focus-shadow`,
`--lr-form-control-required-color`, `--lr-form-control-required-content`,
`--lr-form-control-required-offset`, `--lr-input-action-active-bg`,
`--lr-input-action-active-color`, `--lr-input-action-color`, `--lr-input-action-hover-color`,
`--lr-input-border-color`, `--lr-input-control-height`, `--lr-input-control-min-height`,
`--lr-input-fill`, `--lr-input-focus-border-color`, `--lr-input-font-family`, `--lr-input-font-size`, `--lr-input-gap`,
`--lr-input-padding-block`, `--lr-input-padding-inline`, `--lr-input-placeholder-color`,
`--lr-input-radius`, `--lr-input-time-picker-active-bg`, `--lr-input-time-picker-focus-bg`,
`--lr-input-time-picker-focus-ring`, and `--lr-input-time-picker-hover-bg`, with the same meanings
and conditional state behavior as on `lr-input`.

The `lr-input` properties, form methods, events, label/hint/error/start/end slots, parts, and theme
properties apply except for the `noSpinButtons` / `no-spin-buttons` mirror. `step` is native seconds;
`showPicker()`, `stepUp()`, and `stepDown()` keep their native-wrapper behavior. The control row carries `base input-wrapper time-input` part tokens on one
node. Its native picker UI and AM/PM presentation are browser-owned and intentionally unstyled.
The inherited `--lr-input-*` theme inputs therefore remain configurable from an ancestor theme
wrapper without being shadowed by the component. On this element the spin-button switch is spelled
`without-spin-buttons` (`withoutSpinButtons`). Among those inherited properties and methods:
`defaultValue: string = ''` (attribute `value`, reflected) is the reset value, and
`customError: string | null = null` (attribute `custom-error`, reflected) is a consumer-supplied
validation message. `getForm()` returns the browser-resolved form owner, including an external
owner selected by `form`; `setCustomValidity(message)` sets or clears `customError` without
discarding intrinsic validity; `resetValidity()` clears only that consumer layer and recomputes
the current intrinsic constraints, leaving `value`/`defaultValue` and prior interaction state
unchanged.

**Events:** The cancelable `lr-change-request` carries the proposed and previous strings in `{ value, previousValue }`. Calling `preventDefault()` restores the previous value and suppresses the change events.
native-style `input` and `change`; bubbling, composed `focus` and `blur` bridges; the
`lr-input` / `lr-change` aliases with `{ value }`;
`lr-clear` (inherited, never fired here: the clear action renders only for `text` and `search`); and `lr-invalid` when a validity check fails. It also inherits `lr-input-settled` (`detail: { value }`, non-cancelable), which fires once
`debounce` ms after the last keystroke when `debounce` is set; see `lr-input`'s own `debounce`
entry for the flush and cancellation rules.

**CSS parts:** all inherited `lr-input` parts, plus `time-input` on the same control-row node as
`base` and `input-wrapper`.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

```html
<lr-native-time-input
  label="Start time"
  min="09:00"
  max="17:00"
  value="09:30"
></lr-native-time-input>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-native-time-input.js";
</script>
```

---

`--lr-form-control-label-line-height` (default `inherit`) sets the label line height, and `--lr-input-font-variant-numeric` (default `inherit`; for example `tabular-nums`) sets the field text's numeric figures, shared with `lr-input`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-input-line-height` (default `inherit`): Line height of the native input text.
- `--lr-input-number-direction` (default `ltr`): Inline direction of numeric content (`type="number"`), which renders left-to-right by default so digits and signs keep their order. Set `rtl` to start the number at the right edge in a right-to-left layout.
- `--lr-form-control-transition` (default `none`): Opt-in `transition` for the control row's border, fill and focus halo; reduced motion (the operating-system setting or a `data-lr-motion="reduce"` scope) always disables it.

## `lr-phone-input`

Under a coarse pointer the editable text is floored at `--lr-form-control-touch-font-size-min`
(default `16px`; `0px` opts out) so mobile Safari does not zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

`--lr-phone-input-placeholder-color` styles the native placeholder and defaults to `--lr-color-text-quiet`.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A form-associated, country-aware telephone field. The submitted `value` is either canonical E.164
(for example `+352621123456`) or `''` while the editable input is empty, incomplete, or invalid.
Numbering-plan metadata and national formatting stay outside Lyra's base bundle: supply a
synchronous `LyraPhoneNumberAdapter`, or lazily create one from a `libphonenumber-js`-compatible module
with `loadLibphonenumberAdapter()`. Without an adapter, already-international E.164 input still
normalizes and validates; national input remains editable with `incomplete` validity. Text that
no further digits can complete (more than 15 digits, a plus anywhere but in front, or a `+0`
country code) is `invalid` rather than `incomplete`. The loader
returns its discovered country catalog as a frozen array of frozen records.

For `default-country`, removing the attribute safely uses the existing country fallback while
leaving property readback at native `null`; an existing selected country remains selected.
Explicit empty strings remain empty, and later valid default-country values work normally.

Host `aria-describedby` references resolve onto the telephone input before its local hint/error
guidance. References track missing IDs, target replacement, removal/reinsertion, reconnect, and
adoption. The country selector keeps its separate existing accessible-name contract.

The country selector keeps the real native `<select>` (localized full country names in its popup,
native mobile pickers, keyboard type-ahead) but stretches it invisibly over a compact decorative
trigger showing the selected alpha-2 code plus a design-system chevron — long country names never
clip the closed control and the adjacent calling code isn't repeated. With `flags`, the trigger
also shows the selected country's `<lr-flag>`.

Public `--lr-phone-input-*` theme inputs stay undeclared on the host, so an ancestor theme wrapper
can override size and pill fallbacks; a value set directly on the element still wins.
The size tier sets a nominal row height. The wrapper grows to accommodate the native country
selector's hit target, just as an input row accommodates its clear button, stepper or time picker.

**Types:**

```ts
type LyraPhoneNumberStatus = "empty" | "incomplete" | "invalid" | "valid";

interface LyraPhoneCountry {
  readonly code: string; // ISO 3166-1 alpha-2
  readonly callingCode: string; // no leading "+"
  readonly label?: string; // overrides Intl.DisplayNames
}

type LyraPhoneNumberParseResult =
  | {
      status: "empty" | "incomplete" | "invalid";
      formatted?: string; // best-effort editable display text
      country?: string; // detected ISO alpha-2 code
    }
  | {
      status: "valid";
      e164: string; // required and E.164-shaped on the only successful branch
      formatted?: string;
      country?: string;
    };

interface LyraPhoneNumberAdapter {
  readonly countries?: readonly LyraPhoneCountry[];
  parse(input: string, country?: string): LyraPhoneNumberParseResult;
}
```

**Properties:**

- `value: string = ''` — canonical E.164 form/submission value. A programmatic assignment is parsed
  and normalized synchronously but emits no user event.
- `name: string = ''`, `disabled: boolean = false`, `required: boolean = false` — native-like
  form-control properties supplied by `FormAssociated`; inherited disabled fieldsets are included
  through `effectiveDisabled`.
- `defaultValue: string = ''` (attribute `value`) is the reset target, and `customError: string |
null` (attribute `custom-error`) carries a consumer-supplied validation message.
- `adapter?: LyraPhoneNumberAdapter` (attribute: false) — synchronous numbering-plan
  parser/formatter. No metadata implementation is imported by the component itself. Runtime
  results are validated exhaustively: unknown statuses, hostile getters, wrong optional-field
  types, and a `valid` result without E.164 all fail closed to `invalid`. Re-reading the text after
  an `adapter`, `countries`, `country` or `defaultCountry` change is not an edit: a pristine control
  keeps following its default value. Removing `label-display`, `label-placement` or `appearance`
  restores its default.
- `countries?: readonly LyraPhoneCountry[]` (attribute: false) — `undefined` discovers
  `adapter.countries` (an adapter whose `countries` getter throws offers no rows); every supplied array, including `[]`, is authoritative. Rows are copied and
  validated at the boundary; a row without a two-letter code or 1–3 digit calling code, a duplicate,
  or a throwing getter is skipped without hiding later valid rows. Explicit and adapter-provided
  catalogs are bounded to 512 rows and captured as frozen owned snapshots when assigned.
- `defaultCountry: string = ''` (attribute `default-country`) — selected when `country` has not been
  set explicitly.
- `flags: boolean = false` (reflected) — show the selected country's flag in the country trigger as
  `<lr-flag fidelity="compact" aria-label="">` (decorative; the native select already announces the
  country name). The `<lr-flag>` element definition is registered lazily the first time any
  `lr-phone-input` enables this, so nothing flag-related is bundled while it stays off. Flag
  _artwork_ still follows the standalone `<lr-flag>` contract: install the optional
  `@aceshooting/lyra-flags` peer and import
  `@aceshooting/lyra-ui/components/media/flag/flag-peer.js` once; without that registration the
  trigger simply omits the image. The open popup list stays text-only — a native `<option>` cannot
  contain elements.
- `size: LyraSize = 'm'` (reflected — the shared control ladder, so both `2xs`/`xs`/`s`/`m`/`l`/`xl`
  and `small`/`medium`/`large` are accepted; scales input padding, font size, and wrapper
  min-height; `size="s"` shares its outer control height with `lr-input`, `lr-select`, and
  `lr-combobox` without part overrides)
- `pill: boolean = false` (reflected) — rounds the field's corners to a full pill, mirroring
  `lr-input`'s own `pill`. It changes the private radius default to `--lr-radius-pill`, and the
  country trigger's leading corners follow; an inherited or direct `--lr-phone-input-radius`
  remains authoritative
- `country: string` — current uppercase ISO alpha-2 selection; falls back to `defaultCountry`, then
  the first explicit/adapter country. A requested or adapter-detected country absent from the
  effective catalog resolves to that same valid fallback before property, trigger, native select,
  calling-code, and parser projection. An empty effective catalog resolves to `''`. Changing the
  country reparses the editable number.
- `label: string = ''`, `hint: string = ''`, `errorText: string = ''` (attribute `error-text`) —
  visible form-field chrome; each has a matching named slot, and text plus slotted content both
  render (text first), as on every sibling field. The
  telephone input is described by the error before the hint.
- `withLabel: boolean = false` / `withHint: boolean = false` (attributes `with-label`/`with-hint`)
  — SSR slot-presence hints for slotted label/hint content that cannot be inspected before
  hydration.
- `placeholder: string = ''` — forwarded to the native telephone input.
- `spellcheck: boolean = true`, `autocapitalize: string = ''`, `autocorrect: boolean = true`
  (attribute `autocorrect`, same shape as `<lr-input>`; the string `autoCorrect` is removed) — forwarded to the internal telephone input's own `spellcheck`/
  `autocapitalize`/`autocorrect`; `spellcheck="false"` is parsed as `false` via a string-aware
  converter (Lit's default presence-based boolean converter would otherwise treat any attribute
  value, including the literal string `"false"`, as `true`).
- `accessibleLabel: string | null = null` (attribute `aria-label`) — forwarded to the internal
  telephone input. An empty override clears the name. Whitespace-only candidates are skipped.
  Name precedence is host `aria-label`, `phoneLabel`, visible `label`, then
  `placeholder`, and finally a localized generic "Phone" name, so a bare `<lr-phone-input>` with
  none of them set never reaches the accessibility tree unnamed. (The visible label part cannot
  stand in for it: it carries the native `hidden` attribute while there is no label text, which
  removes it from the accessibility tree entirely.)
- `phoneLabel: string = ''` (attribute `phone-label`) — explicit accessible-name override for the
  native telephone input.
- `countryLabel: string = 'Country'` (attribute `country-label`) — country-selector accessible name,
  also shown as the trigger placeholder while no country is available. Omitted copy uses the
  localized `countryPickerLabel` message (the name `lr-country-picker` uses). Explicit text,
  including `'Country'` and `''`, wins over locale strings. Removing the attribute restores the
  declared `'Country'` property readback and resumes localization.
- `incompleteText: string = 'This phone number is incomplete.'` (attribute `incomplete-text`) —
  validation message for dial-like input that can still become valid with more digits. Omitted
  copy uses the localized `phoneInputIncomplete` message. Explicit nonempty text, including the
  English default, wins verbatim; an empty override retains the localized native error reason.
  Removing the attribute restores its declared English property default and resumes localization.
- `invalidText: string = 'The value is invalid.'` (attribute `invalid-text`) — completed-invalid
  validation message. Omitted copy uses localized `valueInvalid`; explicit nonempty text,
  including the English default, wins verbatim. An empty override retains the localized native
  error reason. Removing the attribute restores its declared English property default and resumes
  localization.
- `autocomplete: string = 'tel'`, `inputMode: string = 'tel'` (attribute `inputmode`),
  `enterKeyHint: string = ''` (attribute `enterkeyhint`) — forwarded to the internal
  `<input type="tel">`; lowercase `inputmode`/`enterkeyhint` accessors delegate to them. The host
  `name` is forwarded to the internal field.
- `readonly: boolean = false` (reflected) — forwards to the native telephone input, locks the
  country selector and all user edit handlers, and bars validation while retaining focus,
  selection/copying, canonical form value, and submission. Validity follows a write at once.
- `autofocus: boolean = false` (reflected) — forwarded to the actual native telephone input; it is
  never stranded on the non-focusable host.
- readonly `input: HTMLInputElement | undefined` — the internal native telephone input.
- readonly `inputValue: string` — editable formatted/partial text, which remains available even when
  canonical `value` is `''`.
- `selectionStart`, `selectionEnd`, and `selectionDirection` — native selection getters/setters
  forwarded to the telephone input
- readonly `phoneStatus: LyraPhoneNumberStatus` — current parse state. The host also reflects it through
  `data-phone-status`.
- readonly `form`, `labels`, `validity`, `validationMessage`, `willValidate`, and
  `effectiveDisabled` — the shared form-associated native-like getters.

**Events:** each text edit emits native `InputEvent` `input` then `lr-input`; telephone-input commit
emits native `Event` `change` then `lr-change`; and a country pick emits both pairs in order:
`input`, `lr-input`, `change`, `lr-change`. Native events carry no custom detail; the aliases carry
`{ value, inputValue, country, valid, status }`. During IME composition the native `input` events
are relayed but the text is neither parsed nor reformatted (rewriting it would cancel the
composition); the composed text is parsed once when the composition ends, with one `lr-input`.
Internal `focus`/`blur` are relayed once as realm-correct native `FocusEvent`s preserving `relatedTarget`.
`lr-invalid` has no detail and is the one bubbling/composed alias
when native validity fails. Programmatic value writes remain silent.

**Validity:** empty + `required` sets `valueMissing`; incomplete dial-like input sets `badInput`;
completed-invalid input sets `typeMismatch`; valid E.164 input clears all three. Partial or invalid
text remains in `inputValue`/the native input so validation never makes a number impossible to edit,
but its canonical submitted `value` is blank. Native validation feedback is anchored to the
telephone input, not the adjacent country selector.

**Methods:** `focus(options?)`, `blur()`, `select()`, `setSelectionRange()`, and `setRangeText()`
forward to the native telephone input. Range-text edits reparse the number and synchronize the
canonical value, form value, and validity.
`getForm()`, `setFormValue(value)`, `checkValidity()`, and `reportValidity()` come from
`FormAssociated`. `setCustomValidity(message)` sets or clears `customError` without discarding the
control's intrinsic phone-number validity. `resetValidity()` clears only that consumer error and
recomputes the current phone-number constraints; it does not change the editable/canonical value,
the reset default, or prior interaction state.
`form.reset()` restores the original declarative `value` and the default country.

**Slots:** `label`, `hint`, `error`, `country-prefix` (optional visual before the country selector,
such as a consumer-owned `<lr-flag>`; no flag package is imported automatically), `start` (alias
for `country-prefix`, matching the leading-adornment slot name every other forms/ single-line
field uses — both feed the same wrapper), `end` (optional trailing adornment after the telephone
input, matching the trailing-adornment slot name every other forms/ single-line field uses).

**CSS parts:** `form-control`, `form-control-label`, `input-wrapper`, `country-prefix` (also
receives the `start` alias slot's content), `end`, `country`
(the selector region: invisible native select layered over the visual trigger), `country-select`,
`country-trigger` (visible, `aria-hidden` closed-state box), `flag` (the `<lr-flag>`, only with
`flags`), `country-code` (selected alpha-2 code, `data-placeholder` when no country exists),
`expand-icon`, `calling-code`, `input`, `hint`, `error`.

`error` is ordinary visible validation text referenced by the native telephone input through
`aria-describedby`, not a shadow `role="alert"`. It shows only consumer `errorText` or `error`-slot
content, like every sibling field. Style
the invalid state with `:state(user-invalid)`, the `data-invalid` host attribute (present while
invalid after interaction, including after a failed submit or `reportValidity()`), or
`--lr-phone-input-invalid-border-color`. The built-in invalid edge follows `:state(user-invalid)`,
so it can appear with the first invalid keystroke, while `data-invalid` still waits for a commit,
blur or validity report. Its
fallback is `--lr-form-control-invalid-border-color`, then `--lr-color-danger`; the invalid edge
yields to the focus edge. Focus shows the
brand border and the optional halo, with no extra outline ring. `appearance` (`'outlined'` default,
`'filled-outlined'`, `'filled'`, `'plain'`, `'accent'`, reflected) paints the row
exactly like `lr-input`. Native invalid/focus feedback therefore has one
description path instead of being duplicated by a second live-region announcement.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described above, not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-phone-input-padding-block` (scaled through the shared
form-control padding ladder), `--lr-phone-input-font-size`, and
`--lr-phone-input-control-min-height` (each scaled by `size`), plus `--lr-phone-input-control-height`
to pin an exact input-wrapper height (both floors and caps it — use it for pixel-matching an
`<lr-input>` or `<lr-select>` in the same toolbar row; undeclared by default, leaving the min height
as a floor only). The phone-number input and calling code are deliberately `dir="ltr"`/isolated
because telephone numbers are algorithmic content; surrounding form chrome and the country selector
inherit LTR/RTL and use logical spacing/borders.
The native country selector's hover and press backgrounds are supplemented in forced-colors mode
with dashed/solid `Highlight` outlines, so those states do not collapse when the UA flattens the
background tint to `Canvas`.

**Optional peer deps:** `libphonenumber-js` is declared optional but never imported by Lyra itself.
For full national parsing/formatting, install it in the consuming app and pass it through the
consumer-supplied lazy loader below. Because the import expression lives in consumer code, no
numbering metadata enters a bundle that does not opt in.

```ts
import "@aceshooting/lyra-ui/components/lr-phone-input.js";
import { loadLibphonenumberAdapter } from "@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js";

const phone = document.querySelector("lr-phone-input");
phone.adapter = await loadLibphonenumberAdapter(
  () => import("libphonenumber-js/min")
);
```

```html
<lr-phone-input
  name="mobile"
  label="Mobile number"
  hint="Used only for account security"
  default-country="LU"
  required
></lr-phone-input>
```

```ts
// Country flags in the trigger (optional): same peer contract as a standalone <lr-flag>.
import "@aceshooting/lyra-ui/components/media/flag/flag-peer.js";
```

```html
<lr-phone-input
  label="Mobile number"
  flags
  default-country="LU"
></lr-phone-input>
```

**Known gotchas:**

- An adapter's `parse()` method is synchronous because it runs on every keystroke. Load any optional
  module first, then assign the resolved adapter. Once an adapter is assigned, exceptions and
  malformed results fail closed to `invalid`; only the no-adapter mode uses the E.164-only fallback.
- A valid adapter result must include an E.164-shaped `e164`; the discriminated result type makes
  that requirement statically visible and runtime normalization prevents malformed success from
  entering form submission.
- Country names use `Intl.DisplayNames` and fall back to the ISO code; set `LyraPhoneCountry.label` for
  a product-specific name. Calling codes are data, not derived by the component.
- The component never imports `@aceshooting/lyra-flags` itself, with `flags` or without. `flags`
  lazily registers only the `<lr-flag>` element; the artwork resolver comes from the consumer's own
  `flag-peer.js` import (plus the installed peer package), so forgetting either shows a flagless
  trigger rather than erroring. `country-prefix` (or its `start` alias) remains available for a
  fully consumer-owned adornment instead.
- The visible trigger (`country-trigger` and everything inside it) is `aria-hidden` by design; the
  layered native select is the accessible control. Don't move interactive content into those parts
  via `::part` styling tricks, and don't expect the flag inside the open popup list — a native
  `<option>` is text-only.

**Additional API surface:**

- `click()` — Activate the internal telephone input unless the form control is effectively disabled.
- `--lr-phone-input-flag-size` — Selected flag size, scaled by `size`.
- `--lr-phone-input-glyph-size` — Country selector glyph size, scaled by `size`.
- `--lr-phone-input-gap` — Country-trigger child gap. Default: `var(--lr-space-xs)`.
- `--lr-phone-input-radius` — Input-wrapper corner radius. Default: `var(--lr-form-control-radius)`.
- `--lr-phone-input-focus-border-color` — Focused row border color. Default: `var(--lr-color-brand)`.
- `--lr-phone-input-fill` — Resting input-row background, public since 16.0.0. Default:
  `var(--lr-color-surface)`.
- `--lr-phone-input-border-color` — Resting input-row border color. Default:
  `var(--lr-color-border)`. The invalid and focused states keep their own hooks and still win
  over it.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` while the
  row holds focus. Default: `none`. Additive — the focus outline and the focused border are
  never replaced by it.
- `--lr-phone-input-invalid-border-color` overrides the shared invalid border color for the telephone row.
- `--lr-phone-input-country-hover-bg` — Country trigger hover background. Default: `var(--lr-color-brand-quiet)`.

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-form-control-label-gap` also spaces a label above the field.

---

<a id="time-range-controls"></a>

## `lr-time-range`

A two-handle brush/scrubber over a numeric domain (no date logic — callers map their own time axis
onto `[min, max]`). Form-associated (`static formAssociated = true`, via `ElementInternals`): an
ancestor `<fieldset disabled>` disables both handles and every preset button through an internal
`effectiveDisabled` getter, the same way it would a native `<input>`, without ever mutating the
consumer-facing `disabled` property/attribute itself.
The `base` part is an accessible `role="group"`: a non-empty host `aria-label` names the two-handle
aggregate. A native external `<label for>` remains available through `labels`, but it does not cross
into the shadow-root group. A host `aria-labelledby` names that group, and a host `aria-describedby`
describes both handles. `startLabel` and `endLabel` continue to name the individual sliders.

Only the primary mouse button starts seeking or dragging. Right and middle presses leave the range
and input/change events untouched. Touch and pen gestures keep their existing behavior, including
concurrent pointer support; pointer cancellation and capture cleanup retain their existing
semantics.

**Properties:**

- `min: number = 0`
- `max: number = 100`
- `start: number = 0`
- `end: number = 100`
- `step: number = 1`
- `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large' = 'm'` (reflected) — visual size; proportionally
  scales the handle, track, and preset buttons via a single `--lr-time-range-size-scale` multiplier
  (not pixel-matched to `lr-input`'s row-height scale — this component's own dimensions aren't on
  that ladder); `small`/`medium`/`large` are exact aliases for `s`/`m`/`l`, and the drag hit-area
  never shrinks below 24px (WCAG 2.5.8). Removing the attribute restores `m`
- `disabled: boolean = false` (reflected)
- `startLabel?: string` (attribute `start-label`) — caller-owned `aria-label` override for the start
  handle. Omitted or whitespace-only labels use localized `rangeStart` (`"Range start"` in English).
  An explicit `""` remains an opt-out.
- `endLabel?: string` (attribute `end-label`) — equivalent override for the end handle, with
  localized `rangeEnd` (`"Range end"` in English) as its fallback.
- `valueFormatter?: TimeRangeValueFormatter` (attribute: false) — maps each finite, clamped
  `aria-valuenow` to optional human-readable `aria-valuetext`; called as
  `(value, handle: TimeRangeHandle)`, where `TimeRangeHandle = 'start' | 'end'`. The formatter may
  return `string | null | undefined`; a nullish result, or a formatter that throws, omits
  `aria-valuetext` for that handle.
  Leaving the property unset preserves the numeric-only contract
- `presets: readonly TimeRangePreset[] = []` (attribute: false) — readonly `TimeRangePreset {
label: string; start: number; end: number; id?: string }`; a bounded frozen array of the caller's
  own valid preset objects (e.g. "Last 7 days"), labels and bounds read once on assignment, rendered as a
  `[part="presets"]` button row above the track — purely additive, the continuous brush is
  unaffected and both interaction modes coexist; picking one sets both handles and emits the same
  native/prefixed input and change sequences a committed drag or keyboard step would. Preset
  endpoints are clamped and ordered once, and that same normalized pair drives both application
  and `aria-pressed`/`data-active` projection. The optional `id` is a caller-owned
  correlation key, echoed verbatim on `appliedPreset` and never read by the control itself; an
  untagged preset is unaffected
- `appliedPreset: TimeRangePreset | undefined` (read-only, attribute: false) — the caller's own
  `presets` entry whose button produced the current range. Preset application updates this
  identity before its synchronous event sequence, so it can be read inside `input`/`change` or
  `lr-input`/`lr-change` handlers. It remains `undefined` before a preset is selected and is
  cleared by a real manual handle move, a controlled endpoint change away from that preset, a
  preset-collection replacement, or a form reset. Numeric equality never infers identity; no-op
  endpoint writes and reassigning the same `presets` array preserve it
- `customError: string | null` (attribute `custom-error`, reflected) — consumer validation message

**Events:** a native-style composed `input` (no detail) then `lr-input` (`detail: { value: { start, end }, start, end }`),
both fired continuously while dragging or on each arrow/Home/End/PageUp/PageDown key press; and a
native-style composed `change` (no detail) then `lr-change` (`detail: { value: { start, end }, start, end }`), both fired
on pointer release, keyboard keyup, handle blur while a changed keyboard gesture is still pending,
or when a preset button is clicked. A preset's change reports the preset's range even when
an `input` listener rewrites it, and is skipped when a listener disabled, removed, adopted or reset the control. A blur commit retires the gesture before the later physical
keyup, so it cannot emit a duplicate change. The focused handle's native `focus` and `blur` are
re-dispatched from the host as bubbling, composed events. A failed native validity check emits one bubbling/composed,
cancelable `lr-invalid` alias; cancelling it cancels the native `invalid` event and suppresses the
browser's default validation UI.

**Methods:** `focus(options?)` and `click()` forward to `[part="handle-start"]`. `blur()` releases
whichever handle actually owns focus, falling back to the start handle when neither does. Without
these overrides the host's own `focus()`/`blur()`/`click()` are no-ops, because the real controls
live in the shadow root. `getForm()` returns the browser-resolved owning form.

`setCustomValidity(message)` is this control's **only** validation channel: every reachable range is
intrinsically legal, so there is no constraint for it to compute. A non-empty message raises
`customError`, becomes `validationMessage`, and blocks submission of the form it sits in; `''`
clears it. The error survives handle moves, preset picks and a form reset, exactly like a native
control — so a consumer re-validating a range on every `lr-input` calls this with the new message
(or `''`) each time rather than expecting the movement itself to clear it. The message is
caller-supplied and is used verbatim, never localized. While the control is barred from validation
(disabled, or inside a disabled fieldset) the handles never report `aria-invalid="true"`.

Programmatic writes to `start` and `end` are event-silent. When a controlled caller writes both in
one update, the pair is clamped and ordered atomically (for example `90/10` becomes `10/90` without
losing either endpoint). A one-sided write retains moved-handle semantics: a start above the current
end is pulled back to that end, while an end below the current start is pulled up to that start.

**`form.reset()` — `formResetCallback()`.** The control has no submitted value, but it does take
part in its owning form's reset, and a reset undoes everything the _user_ did to it:

- **The range** goes back to the declared `start`/`end` **content attributes** — the markup default,
  the way a native `<input>` resets to its `value` attribute rather than to its current IDL value. A
  handle with no attribute falls back to the domain bound it started at. The restored pair is
  normalized the same way a preset pick is (clamped into `[min, max]`, then ordered so
  `start <= end`), so an inverted or out-of-range declared range still restores to a legal one.
- **The interaction flag** is cleared, which makes the control pristine again: `:state(user-valid)`
  and `:state(user-invalid)` stop matching until the user touches it again. Without this, a range a
  consumer had rejected kept rendering as the user's mistake on a form they had just reset.
- **An in-flight keyboard gesture** is dropped, so the next key-up cannot commit an `lr-change` for
  a step the reset already discarded. Every in-flight pointer drag is also retired synchronously,
  including its window listeners, so a later pointer release cannot commit the restored range as a
  stale user change. Direct and fieldset disablement use the same gesture invalidation path.

Two things deliberately **survive** the reset, matching native semantics:

- **A `setCustomValidity()` message**, and with it `customError`, `validationMessage`,
  `:state(invalid)` and blocked submission. Only another `setCustomValidity('')` clears it. The
  reset stops it looking like the user's error; it does not decide the consumer's constraint is
  satisfied. If a reset should also clear your rejection, call `setCustomValidity('')` from your own
  `reset` listener.
- **`disabled`, `min`/`max`, `step`, `presets`, and every other author-set property** — a reset
  restores the user's edits, not the component's configuration.

The reset **emits nothing**: like a native control, it is the form's edit rather than the user's, so
no `input`/`change`/`lr-input`/`lr-change` fires. Read `start`/`end` in a `reset` listener on the
form if you need to react. There is deliberately no `formStateRestoreCallback()` beside it — this
control never calls `setFormValue()`, so the browser has no serialized state to hand back for
autofill or back/forward restore.

**Slots:** none.

**CSS parts:** `base` (the aggregate `role="group"`), `track`, `range`, `handle-start`, `handle-end`,
`presets`, `preset-button`

**Themeable custom properties:** mostly shared tokens — `--lr-color-border`, `--lr-color-brand`,
`--lr-color-surface`, `--lr-shadow-s` (handles), `--lr-opacity-disabled` (`:host(:disabled)`
dimming, including ancestor-fieldset disablement), plus (for `presets`) `--lr-color-text`,
`--lr-color-on-brand` (the active preset
button's text), `--lr-radius`, `--lr-space-xs/-s`, `--lr-transition-interactive`,
`--lr-focus-ring-*`.

Three component-local properties recolor the **selected** preset button independently of the
shared palette: `--lr-time-range-preset-selected-bg` (falls back to `--lr-color-brand`),
`--lr-time-range-preset-selected-border-color` (falls back to `--lr-color-brand`), and
`--lr-time-range-preset-selected-color` (falls back to `--lr-color-on-brand`). Unset, each resolves
to the fallback token named above. `<lr-date-picker>` uses the same names, so one theme can style
both controls' applied preset.

Pointer states and handle chrome are independently themeable too:

- `--lr-time-range-preset-hover-bg`, `--lr-time-range-preset-hover-border-color`,
  `--lr-time-range-preset-pressed-border-color`, and `--lr-time-range-preset-pressed-bg` control
  preset hover/press paint; `<lr-date-picker>` takes the same `-hover-border-color`,
  `-pressed-border-color` and `-selected-border-color` names, and both rows share one paint sheet.
- `--lr-time-range-handle-bg`, `--lr-time-range-handle-border-color`,
  `--lr-time-range-handle-hover-bg`, and `--lr-time-range-handle-active-bg` control the handle's
  resting, hovered, and pressed paint.

Every hook falls through to the prior shared brand/surface token or color-mix expression, so old
themes retain their rendering and can opt into only the state they need.

One additional component-local property, `--lr-time-range-size-scale` (unitless multiplier,
default 1, automatically set based on the `size` property), scales the handle, track, and preset
button dimensions proportionally — unset, it defaults to 1 (size='m', no scaling).

They exist because the active preset is marked with an attribute on a part, and
`::part(preset-button)[data-active]` is **invalid CSS** — an attribute selector cannot follow
`::part()`. Without these, recoloring just the active preset meant hijacking the shared
`--lr-color-brand`/`--lr-color-on-brand` tokens and repainting everything else that reads them.

They are written as **inline `var()` fallbacks at the point of use, never declared on `:host`** —
deliberately, because a `:host` declaration would shadow any value an ancestor set. Setting one on
any ancestor of the `<lr-time-range>` therefore reaches it. (The same technique is used for
`lr-emoji-picker`'s `--lr-emoji-picker-active-bg`.)

**Optional peer deps:** none.

```html
<lr-time-range id="months" min="0" max="2" start="0" end="2"></lr-time-range>
<script>
  const months = ["April 2023", "May 2023", "June 2023"];
  const range = document.getElementById("months");
  range.valueFormatter = (value, handle) =>
    `${handle === "start" ? "From" : "Through"} ${months[value]}`;
  range.addEventListener("lr-change", (e) =>
    console.log(e.detail.start, e.detail.end)
  );
</script>
```

**Known gotchas:**

- Keyboard support now matches the full WAI-ARIA APG slider pattern: ArrowUp/Right and ArrowDown/Left
  move by `step` (RTL-aware — under `direction: rtl` the forward/backward keys swap so they still
  track the visually-adjacent direction), PageUp/PageDown move by `step * 10`, and Home/End jump to
  that handle's actual _reachable_ bound — clamped by the sibling handle's current value, not the
  component's full `[min, max]` domain, so Home/End on the `end` handle can't jump past `start` (and
  vice versa). Pointer-drag is RTL-aware the same way (mirrors the drag ratio under `direction:
rtl`).
- **Click-to-seek on the track.** A pointerdown anywhere on `[part="base"]` other than a handle
  itself jumps whichever handle is nearer the clicked position to that point and continues as the
  same drag gesture, then focuses that handle so arrow keys carry on from there. It emits `lr-input`
  on the jump and a single `lr-change` on release, mirrors the ratio under RTL exactly as dragging
  does, breaks a tie toward the handle that can actually travel toward the click, and does nothing
  while the control is disabled. This matches `lr-slider[range]`'s identical behavior; a pointerdown
  that starts on a handle is still a plain handle drag.
- A disabled handle now gets `aria-disabled="true"` in addition to losing `tabindex` — a
  screen-reader user exploring by virtual cursor no longer hears it announced as a live, adjustable
  slider.
- `aria-valuemin`/`aria-valuemax` on each handle report that handle's reachable sub-range (bounded by
  its sibling), not the full domain — matching what Home/End actually jump to.
- `valueFormatter` is presentation-only: `aria-valuenow`, geometry, emitted values, and preset
  matching stay numeric. Non-finite handles omit both `aria-valuenow` and `aria-valuetext` and are
  never passed to the formatter.
- Handles a `min > max` domain, a non-positive/non-finite `step`, and disabled-mid-drag/
  disconnect-mid-drag correctly (tested) — safe to rely on those edge cases. Concurrent drags are
  tracked per `pointerId` (not a single scalar), so a two-finger touch — one finger per handle —
  moves both independently instead of the second pointer hijacking which handle the first pointer's
  moves apply to; `pointercancel`/`lostpointercapture` (not just `pointerup`) both end a drag, same
  fix as `lr-multi-split`.
- Non-finite domain/handle values use finite fallback geometry, and non-finite or negative steps are
  treated as unstepped; invalid values never become `NaN`/`Infinity` CSS or ARIA strings.
- `startLabel`/`endLabel` only override each handle's `aria-label`; they don't affect
  `aria-valuenow`/`aria-valuemin`/`aria-valuemax`, `valueFormatter`, or any visible text.
- An ancestor `<fieldset disabled>` toggling is reflected via `formDisabledCallback` into
  `effectiveDisabled` (tracked separately from the consumer's own `disabled`), so re-enabling the
  fieldset correctly restores a handle that had `disabled` set explicitly by the consumer, and vice
  versa — mirrors `lr-combobox`'s identical pattern.

**Additional API surface:**

- `--lr-time-range-handle-size` — Visible handle diameter. Default: `14px*scale`.
- `--lr-time-range-hit-size` — Actual drag hit-area diameter; endpoint handles are inset by half this distance so the hit geometry stays inside the host. Default: `max(24px,28px*scale)`.
- `--lr-time-range-track-size` — Track and selected-range thickness. Default: `4px*scale`.
- `--lr-time-range-track-bg` — Unselected track color. Default: `var(--lr-color-border)`.
- `--lr-time-range-range-bg` — Selected-range fill. Default: `var(--lr-color-brand)`.
- `--lr-time-range-base-size` — Brush baseline block size. Default: `1.5rem*scale`.
- `--lr-time-range-preset-gap` — Gap between preset buttons. Default: `var(--lr-space-xs)`.
- `--lr-time-range-preset-radius` — Preset button corner radius. Default: `var(--lr-radius)`.
- `--lr-time-range-preset-padding` — Preset button padding, scaled by `size`.
- `--lr-time-range-preset-font-size` — Preset button font size, scaled by `size`.

---

## `lr-swatch-picker`

`:state(selected)` matches while the live value resolves to an option in the current palette.
The selected option retains its `swatch-selected` part; removing that option clears the state.

Keyboard navigation and item-update focus restoration reveal the complete focused swatch
inside scrolling containers, including single-row `nowrap` palettes. Public
`focus({ preventScroll: true })` continues to suppress scrolling.

A single-select picker over a small, fixed set of color swatches with the WAI-ARIA APG
`radiogroup` contract built in: `role="radiogroup"`/`role="radio"`, roving tabindex, automatic
activation (click or arrow-key move both select immediately, like a native radio group), cyclic
Arrow/Home/End navigation (Up/Down as well as Left/Right, so a wrapped grid moves with either
pair). First-party invention (no Web Awesome equivalent). Distinct from
`lr-color-picker`, which is a freeform picker over the whole colour space — this picks exactly one
of N designer-chosen named colors, the shape apps otherwise hand-roll as a row of round
accent-color buttons. Its `items` are the _only_ choices; a `lr-color-picker`'s `swatches` are a
shortcut list alongside a grid, a hue ramp and a text field that can still express any colour.
Arrow/Home/End navigation starts from the swatch that actually received the keyboard event, even
when a controlled `value` write changed the selected or remembered roving item first.

Own `disabled` changes take effect immediately for host `click()` and `focus()`, including calls in
the same task as the property assignment. Blocked activation leaves value and `lr-change` untouched;
blocked focus preserves outside focus and emits no native focus inside the picker.

Browser bundles load the automatic gemstone glyph and its selected-state stylesheet only when
the picker uses `mode="gemstone"` with an item carrying a `gemstone` key and no custom icon.
The first such update waits for the assets. On Node, the standard registration entry
`@aceshooting/lyra-ui/components/lr-swatch-picker.js` loads the glyph and selected styling for
the synchronous server render.

**Properties:**

- `items: readonly SwatchPickerItem[] = []` (attribute: false) — `SwatchPickerItem { readonly value:
string; readonly color: string; readonly label: string; readonly icon?: unknown; readonly
gemstone?: GemstoneKey | undefined; readonly disabled?: boolean | undefined }`; a valid CSS `color` is used as the
  swatch fill, while invalid values, declaration-breaking input, and `url()` are ignored (and are
  never interpolated into a gemstone SVG). `label` is each swatch's accessible name and `title`.
  `icon` is an optional custom shape rendered _instead of_ the plain filled circle. Its rendered
  subtree stays visible but is inert and hidden from assistive technology, so the swatch button
  remains the sole action. `gemstone` selects the canonical faceted glyph when
  `mode="gemstone"`. An explicit `icon` wins over `gemstone`. `disabled: true` marks one swatch
  unavailable: a real `disabled` button that arrow keys skip and that cannot be selected, dimmed
  like a disabled picker, while the rest of the row stays selectable. Assignments are bounded to the
  first 512 items and copied
  into a frozen owned snapshot; mutate a new array/item and reassign it to update the palette.
  Every assignment re-reads each item's fields, so an item object mutated in place and passed
  again inside a new array updates too. An assignment made from inside an item getter during
  another assignment wins. Fresh items with unchanged fields retain their radio nodes and keyboard focus without a blur.
  Custom icons match by identity. Duplicate values remain distinct occurrences; surviving original
  item identities take precedence when a palette mixes original and equivalent fresh items.
- `value: string | null = null` — the currently selected option's `value` (controlled); `null`
  leaves nothing selected while keeping the first swatch tabbable.
- `size: LyraSize = 'm'` (reflected; `'2xs' | 'xs' | 's' | 'm' | 'l' | 'xl'`, plus the Web Awesome /
  Shoelace spellings `'small' | 'medium' | 'large'` for `s`/`m`/`l` — scales the swatch hit-area and
  fill diameter proportionally, hit-area floored at 24px; not pixel-matched to `lr-input`'s
  row-height scale)
- `mode: 'swatch' | 'gemstone' = 'swatch'` (reflected) — `swatch` preserves the plain-circle
  default. `gemstone` renders the shared glyph for options carrying a `gemstone` key and enables
  the selected glow/shine defaults. That automatic glyph's checked-state halo/shine is the exact
  `gemstoneSelectedGlyphStyles` stylesheet the theme module also exports standalone (see
  `theme/gemstones.js` below), so a glyph rendered elsewhere on the page — e.g. a header trigger
  showing the current selection — can match this picker exactly by consuming the same export. An
  explicit `icon` on a `gemstone`-mode item is a consumer shape, not that shared glyph, and keeps
  this picker's own generic selected-icon glow instead (see `--lr-swatch-picker-gemstone-*` below).
- `accessibleLabel: string = ''` (attribute `aria-label`) — accessible name copied to the internal
  `role="radiogroup"`; attribute presence wins, including an explicitly empty name.
- The 9.x compatibility aliases were removed in 10.0.0: `options` is `items`, the exported
  `SwatchOption` type is `SwatchPickerItem`, and the former invisible `label` IDL is
  `accessibleLabel`/`aria-label`. The canonical sibling radiogroup vocabulary is now the only
  spelling.
- `disabled: boolean = false` (reflected) — locks the whole picker. Every swatch renders as a real
  `disabled` `<button>`, so it leaves the tab sequence and cannot be activated; arrow/Home/End
  navigation and host `click()` become no-ops; and the swatches dim to `--lr-opacity-disabled` with
  a `not-allowed` cursor and no hover lift. This is the picker's own attribute only: the control is
  deliberately **not** form-associated (it submits nothing and carries no `name`, validity or reset
  semantics), so an ancestor `<fieldset disabled>` does not cascade into it — disable the picker
  itself alongside the fieldset when a form needs both.

**Events:** `lr-change-request` (`detail: { value, previousValue }`) — cancelable,
dispatched before a click or Arrow/Home/End key selects a swatch other than the current one, while
`value` still holds the current selection. `preventDefault()` keeps the selection and suppresses
`lr-change`; a listener may instead resolve the request by assigning `value` itself, which also
suppresses the built-in commit. A refused or redirected request emits no `lr-activate`, and an
arrow key it refused leaves focus on the swatch it started from. No `lr-activate` follows either
when the listener disables the picker or removes the proposed swatch from `items`.
`lr-change` (`detail: { value, previousValue }`) — fired only when the selected value actually
changes via click or keyboard (re-selecting the current swatch is a no-op).
`lr-activate` (`detail: { value }`) — fired on **every** activation of a swatch (a click, or an
Arrow/Home/End key that lands on one), whether or not the selection actually moved. Bubbling,
composed, not cancelable — it reports that the user picked a swatch and gates nothing. `value` is
the activated swatch's own value. Use it for the repeat pick `lr-change` deliberately stays silent
for, which is otherwise unobservable: the swatches live in this shadow root, so a retargeted `click`
names no swatch, and keyboard activation produces no click at all — Home on an already-first
selection, End on an already-last one, or an arrow key in a one-item row activates a swatch and
fires nothing else. When an activation _does_ move the selection, `lr-change` is emitted first and
`lr-activate` second, so either listener reads the settled `value`.

**Slots:** none.

**CSS parts:** `base` (the `role="radiogroup"` root), `swatch` (a single `role="radio"` color
swatch's interactive hit target, sized via `--lr-swatch-picker-hit-size` — its private default
follows `size` and is floored at 24px), `swatch-selected` (a token added to the selected swatch's
part list, so `::part(swatch-selected)` styles it from outside), `swatch-fill` (the filled circle
inside it, sized via
`--lr-swatch-picker-fill-size` — defaults to `--lr-size-1-5rem`, with a private default that also
follows `size` —
rendered when the option has no `icon`), `swatch-icon` (the option's `icon` shape, rendered in its
place when it has one, with its inherited `font-size` set to the same fill-size token so a `1em`
glyph fills the wrapper; the wrapper is inert and aria-hidden across the flattened subtree).
A selected custom icon keeps an outline in the selected color, including when its glow is zero.
Exactly one of `swatch-fill`/`swatch-icon` is mounted per swatch, so the two never coexist.

**Themeable custom properties:** `--lr-swatch-picker-selected-color` (ring color around the
selected swatch, defaults to `--lr-color-brand`, themeable independently of the focus ring),
`--lr-swatch-picker-selected-blur` (default `0` — a crisp ring; set a real length such as `0.4rem`
for a soft glow. It is the blur radius of `swatch-fill`'s `box-shadow` ring, and of the equivalent
`drop-shadow()` used for a `swatch-icon` rendering a consumer-supplied `icon`, since `box-shadow`
can't follow a slotted icon's real shape), `--lr-swatch-picker-shine-duration` (default `0s`, a
no-op; set a duration such as `1.6s` for a looping brighten-and-settle pulse on the selected
swatch. It drives a separate `filter: brightness()` keyframe rather than `box-shadow`, so it
composes with the blur token and works identically for a fill and a consumer-supplied icon;
disabled outright under `prefers-reduced-motion: reduce`, which also drops the hover/selection
scale transition), `--lr-swatch-picker-hit-size` (hit-area
size; its private default follows `size`), `--lr-swatch-picker-fill-size` (visible fill/icon
diameter; its private default follows `size`; set this hook on an ancestor/direct host to override
every tier, or `--lr-theme-swatch-picker-fill-size` on an ancestor for a shared default),
`--lr-swatch-picker-gemstone-selected-blur` (default `--lr-size-0-5rem` in gemstone mode, aliased
onto the shared `--lr-gemstone-selected-blur` so the two cannot drift apart — applies to a plain
color-fill swatch and to a consumer-supplied `icon` override in gemstone mode, NOT to the
automatic gemstone glyph itself), `--lr-swatch-picker-gemstone-shine-duration` (default `1.8s` in
gemstone mode, same aliasing and scope as `--lr-swatch-picker-gemstone-selected-blur`);
plus shared tokens — `--lr-color-border`/`-brand`, `--lr-space-xs`,
`--lr-border-width-thin`/`-thick`, `--lr-radius`, `--lr-transition-fast`, `--lr-focus-ring-*`,
and the per-tier `--lr-size-*` tokens. The automatic gemstone glyph's own checked-state halo/shine
is themed independently, through `--lr-gemstone-selected-color`/`-blur`/`-shine-duration` and
`--lr-gemstone-selected-animation` — see
`theme/gemstones.js`'s `gemstoneSelectedGlyphStyles` below, the exact stylesheet this picker
loads with the glyph and adopts into its shadow root, again after a move to another document.

**Optional peer deps:** none.

```html
<lr-swatch-picker aria-label="Accent color"></lr-swatch-picker>
<script type="module">
  const picker = document.querySelector("lr-swatch-picker");
  picker.items = [
    { value: "blue", color: "#0969da", label: "Blue" },
    { value: "green", color: "#1a7f37", label: "Green" },
    { value: "purple", color: "#8250df", label: "Purple" },
  ];
  picker.value = "green";
  picker.addEventListener("lr-change", (e) => console.log(e.detail.value));
</script>
```

For the shared gemstone accent mode, import the Lit-free palette data entry. The glyph renderer
remains available separately from `theme/gemstones.js` for Lit templates; palette-only consumers
do not need to load Lit. The consumer still owns localized labels, display order, and the initial
value:

```ts
import "@aceshooting/lyra-ui/components/lr-swatch-picker.js";
import { GEMSTONES } from "@aceshooting/lyra-ui/theme/gemstones-data.js";

const order = ["emerald", "ruby", "sapphire", "hematite"] as const;
picker.mode = "gemstone";
picker.items = order.map((key) => ({
  value: key,
  color: GEMSTONES[key].fill,
  label: localizedGemstoneName(this, key),
  gemstone: key,
}));
picker.value = "ruby";
```

To match this picker's checked-glyph halo/shine on a `gemstoneGlyph()` rendered anywhere else
(e.g. a header trigger button showing the current selection before it opens the picker in a
popover), import both Lit-based exports and reuse them directly instead of re-authoring the
treatment: `gemstoneGlyph()` for the markup and `gemstoneSelectedGlyphStyles` — a `CSSResult` — in
the consuming component's own `static styles`, then toggle the `data-lr-gemstone-selected` boolean
attribute on the element wrapping the rendered glyph to switch the halo/shine on:

```ts
import { gemstoneGlyph, gemstoneSelectedGlyphStyles } from "@aceshooting/lyra-ui/theme/gemstones.js";

class AccentTrigger extends LitElement {
  static styles = [gemstoneSelectedGlyphStyles];
  render() {
    return html`<button ?data-lr-gemstone-selected=${this.hasSelection}>
      ${gemstoneGlyph()}
    </button>`;
  }
}
```

**Known gotchas:**

- arrow-key navigation cycles (past the last swatch wraps to the first, and vice versa) rather than
  clamping, and self-selects on move — arrow-navigating to a swatch immediately updates `value` and
  fires `lr-change`, there's no separate commit step.
- live `items` changes preserve a focused swatch by item-object identity across reorders.
  Removing the focused option moves focus and the roving tab stop to the nearest surviving swatch
  (the next item at that position, or the previous item when the final option was removed) without
  changing the controlled `value` or emitting `lr-change`.
- under RTL (nearest `dir="rtl"` ancestor) `ArrowLeft`/`ArrowRight` swap which direction they move.
- each swatch's fill comes from its option's `color`, applied through a per-swatch custom property
  set inline on `[part='swatch']` and read by `[part='swatch-fill']`, so a consumer's
  `::part(swatch-fill)` `background-color` rule can still override it.
- style the selected swatch from outside with `::part(swatch-selected)` or the
  `--lr-swatch-picker-selected-color`/`-selected-blur`/`-shine-duration` tokens, not through
  `::part(swatch)[aria-checked='true']`: the CSS Shadow Parts spec only allows a fixed set of
  pseudo-classes after `::part()`, not arbitrary attribute selectors, so that combinator never
  matches.
- the semantic `radiogroup` lives inside shadow DOM. Set `accessibleLabel` or a host `aria-label`;
  the component deliberately forwards the resulting name to that internal role.
- the automatic gemstone glyph's checked-state halo/shine is themed through
  `--lr-gemstone-selected-color`/`-blur`/`-shine-duration`/`-animation`, not through
  `--lr-swatch-picker-selected-*`/`-gemstone-*` — those style a plain color-fill swatch or a
  consumer-supplied `icon` override instead, even while `mode="gemstone"`.

**Additional API surface:**

- `--lr-swatch-picker-gap` — Gap between swatches. Default: `var(--lr-space-xs)`.
- `--lr-swatch-picker-wrap` — `flex-wrap` on the swatch row. Default: `wrap`, reproducing the
  previously hardcoded wrapping row exactly. Set `nowrap` to confine every swatch to a single
  row — the case this exists for is a picker inside a fixed-width popover, where a second row
  changes the panel's height and moves the popover under its trigger. A custom property rather
  than an attribute, so it inherits through wrappers like the gap and hit-size hooks beside it;
  tuning the gap and hit size small enough to avoid wrapping is a guess that breaks at the next
  swatch added.

### gemstoneAccentPicker — the signature accent selector

`gemstoneAccentPicker` names the canonical composition of `lr-icon-button`, `lr-popover`, and
`lr-swatch-picker mode="gemstone"`. It is a **pattern name, not an exported component or tag**.
Use it for application accent selection: a glowing current-gem trigger, one compact
“Selected accent: Emerald” heading (with the selected name updated), and all nine canonical
gemstones, in `GEMSTONE_KEYS` order, in one row. Use that same localized selected-value label for
the trigger's accessible name and hover title, dialog, radiogroup, and single visible heading.
Interpolate the selected name through the application's locale catalog. Each localized item `label`
supplies its option's accessible name and title through `lr-swatch-picker`. Omit introductory copy
and a second selected-name row.

The consuming Lit component imports these granular entries and lists
`gemstoneSelectedGlyphStyles` in its `static styles` ahead of the CSS that follows.
`components/forms/icon-button/icon-button-register.js` can replace `components/lr-icon-button.js` when no icon
button in the application uses `icon` or `src`:

```ts
import '@aceshooting/lyra-ui/components/lr-icon-button.js';
import '@aceshooting/lyra-ui/components/lr-popover.js';
import '@aceshooting/lyra-ui/components/lr-swatch-picker.js';
import {
  GEMSTONE_KEYS,
  GEMSTONES,
  gemstoneGlyph,
  gemstoneSelectedGlyphStyles,
  type GemstoneKey,
} from '@aceshooting/lyra-ui/theme/gemstones.js';
```

`--accent-color` and `--text-color` are application-owned theme tokens.
`--lr-overlay-max-inline-size` lifts the popup's default 20rem cap so the 20rem palette plus the
popover's own padding fits. Both `--lr-gemstone-selected-*` values reach the trigger glyph and the
picker's checked glyph alike: a 0.42rem halo at 92% of the accent. Leave
`--lr-gemstone-selected-shine-duration` unset to keep the default 1.8s shine. For an independent
**Shine OFF** choice, set `--lr-gemstone-selected-animation: none` on the common popover scope or
another ancestor of both glyphs. This stops the animation while preserving the static halo,
selected accent, and checked semantics. Remove the property to restore the default shine;
do not use a zero duration or pause an infinite animation as an OFF setting. Persistence of
this choice stays with the application, separately from its motion preference. The
`--lr-icon-button-*` values keep the trigger free of a rectangular fill at rest, on hover, and
while pressed:

```css
.gemstone-accent-picker {
  --lr-overlay-max-inline-size: 22rem;
  --lr-gemstone-selected-color: color-mix(in srgb, var(--accent-color) 92%, transparent);
  --lr-gemstone-selected-blur: .42rem;
}
.gemstone-accent-picker lr-icon-button {
  --lr-icon-button-bg: transparent;
  --lr-icon-button-hover-bg: transparent;
  --lr-icon-button-active-bg: transparent;
  --lr-icon-button-border: none;
}
.gem { display: inline-flex; inline-size: 1.15rem; block-size: 1.15rem; }
.gem svg { inline-size: 100%; block-size: 100%; }
.palette {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: .15rem;
  inline-size: 20rem;
  padding: .3rem;
}
.heading {
  margin: .2rem .3rem .5rem;
  color: var(--text-color);
  font-size: .75rem;
  font-weight: 600;
}
.palette lr-swatch-picker {
  padding: 0 .3rem .3rem;
  --lr-swatch-picker-hit-size: 1.75rem;
  --lr-swatch-picker-wrap: nowrap;
  --lr-swatch-picker-gap: .25rem;
}
@media (max-width: 30rem) {
  .palette { inline-size: auto; }
  .palette lr-swatch-picker {
    --lr-swatch-picker-hit-size: 1.5rem;
    --lr-swatch-picker-gap: .125rem;
  }
}
```

At the default 16px root font size, `1.75rem`/`.25rem` give 28px targets with 4px gaps, and
`1.5rem`/`.125rem` give 24px targets with 2px gaps. Below 30rem the palette shrinks to its row, so
the popup fits a 320px viewport without scrolling. A `calc(100dvw - 2.5rem)` palette overflows the
popup by 2px there. Apply `data-lr-gemstone-selected` to the transparent glyph wrapper, not the
whole trigger, so the halo follows the gem's silhouette. The focus ring belongs to keyboard focus;
do not add a permanent circular selection border. Leave the popover's default content padding and
arrow intact.

Pass the host element to `localizedGemstoneName()` so the swatches and trigger follow its locale.
Resolve the selected-accent message with the same host and optional message overrides.

```ts
import { localizedGemstoneName, resolveLyraString } from '@aceshooting/lyra-ui/localization.js';

const items = GEMSTONE_KEYS.map((key) => ({
  value: key,
  color: GEMSTONES[key].fill,
  label: localizedGemstoneName(this, key),
  gemstone: key,
}));

const name = localizedGemstoneName(this, selected);
const label = resolveLyraString(this, 'styleSelectedAccent', undefined, undefined, { name });
html`
  <lr-popover class="gemstone-accent-picker" placement="bottom-end"
    popup-role="dialog" aria-label=${label}>
    <lr-icon-button slot="trigger" label=${label} title=${label}>
      <span class="gem" data-lr-gemstone-selected aria-hidden="true">${gemstoneGlyph(GEMSTONES[selected].fill)}</span>
    </lr-icon-button>
    <div class="palette">
      <p class="heading">${label}</p>
      <lr-swatch-picker mode="gemstone" aria-label=${label}
        .items=${items} .value=${selected}
        @lr-change=${(event: CustomEvent<{ value: string }>) => onAccentChange(event.detail.value)}>
      </lr-swatch-picker>
    </div>
  </lr-popover>
`;
```

The parts already supply the behavior, so do not re-implement it. The picker is a roving-tabindex
`radiogroup` with `aria-checked` and a `:focus-visible` ring per swatch, and its Arrow keys swap
under RTL. The popover keeps `bottom-end` on the logical end under RTL and returns focus to the
trigger on Escape. `gemstoneSelectedGlyphStyles` stops the shine under
`prefers-reduced-motion: reduce` and under application `motion: 'reduce'` with `preferences.css`
loaded, even when the public animation hook explicitly requests a loop. Verify 320px and desktop
layouts, enlarged text, and both color
modes. In a sidebar or settings panel, the caption and row may appear inline with the same glow
and spacing; use the compact tier when the container is narrow and allow wrapping if even that
tier cannot fit. Never shrink targets below 24px. Application theme application, default accent,
validation, and persistence remain caller-owned.

---

## `lr-checkbox`

A boolean form control. `role="checkbox"` with an `aria-checked` that can also be `"mixed"`, and a
visual box/checkmark. Structurally the same idea as `<lr-switch>` (form-associated via
`ElementInternals`, click and Space toggle) but with checkbox semantics.

Value event details capture the user’s edit. Disabling or removing the control from an `input`
listener does not cancel the toggle it reports: `lr-input`, `change` and `lr-change` still follow,
carrying that captured edit.

Removing `error-text` safely omits the message while preserving native `null` property readback.
Explicit empty text stays empty; later supplied text renders normally.

**Properties:**

- `checked: boolean = false` — the live, non-reflecting state
- `defaultChecked: boolean = false` (canonical attribute `checked`, reflected) — the current reset
  default; changing it updates `checked` only while the live state is pristine
- `indeterminate: boolean = false` (reflected) — visual-only mixed state; does not affect `checked`,
  and is cleared back to `false` by any user interaction (click or keyboard), matching native
  `<input type="checkbox">`
- `disabled: boolean = false` (reflected)
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`)
- `name: string = ''`
- `value: string = 'on'` — only contributed to form submission while `checked` (a native checkbox
  submits nothing at all, not even an empty string, while unchecked)
- `defaultValue: string` — the native alias of `value` (a checkbox's `value` is its attribute)
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message
- `hint: string = ''` — WA supporting text below the control
- `helpText: string = ''` (attribute `help-text`) — Shoelace alias for the same supporting-text
  surface; `hint` wins when both properties are set
- `withHint: boolean = false` (attribute `with-hint`) — WA SSR presence hint for slotted supporting
  text that cannot be inspected until hydration
- `errorText: string = ''` (attribute `error-text`) — owned error text associated with the inner
  checkbox; custom markup can use the `error` slot
- `size: LyraSize = 'm'` (reflected) — control size on the shared ladder, accepting both
  `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`. It scales the box and its checkmark off
  the same values `lr-input`/`lr-select`/`lr-button` read, so controls of one `size` line up in a
  row. The slotted label keeps the library's standard control-label type size at every tier —
  restyle it through `::part(label)` if you want it to track the control.

**Events:** user toggles emit, in order, bubbling/composed `input`, the compatibility `lr-input`
alias, bubbling/composed `change`, then the compatibility `lr-change` alias (both aliases carry
`detail: { checked: boolean, value: string }`, matching `lr-radio`'s shape). Programmatic `.checked`
assignments are silent. Internal `focus`/`blur` are re-dispatched as bubbling, composed host events.
`lr-invalid` (no detail) fires when a validity check finds the checkbox invalid.
**Refusing a toggle.** `lr-checkbox-toggle-request` is cancelable and fires *before* `checked`
moves, on every user path (click, Space, and the host `click()` activation it forwards).
`detail: { checked: boolean, value: string }` is the state the control **would** take (`value` is
the current `.value`, unaffected by the toggle); `checked` itself still holds
the old value while the event dispatches. `preventDefault()` keeps the current state, so the box
never flips at all rather than flipping and snapping back, and none of
`input`/`lr-input`/`change`/`lr-change` follow. A listener can instead answer by assigning `checked`
itself during the dispatch, which suppresses the built-in write the same way — including when it
assigns the value the control already held, which a before/after comparison cannot detect. It does
not fire for a programmatic `.checked` assignment, a form reset, a session-state restore, or while
the control is disabled. A listener that disables, detaches or adopts the checkbox into another
document cancels the toggle. Inside an `<lr-checkbox-group>` this event is consumed at the group
boundary and republished as `lr-checkbox-group-toggle-request`, exactly as the group already
translates the child's `input`/`change`/`lr-change`. A refused toggle also leaves the control
pristine: it does not count as the interaction that reveals `:state(user-valid)`/`:state(user-invalid)`,
so refusing a required checkbox's first toggle cannot flash a validation error for a change that
never happened. Blurring the control, or a `reportValidity()` call, still marks it interacted, which
is the native `:user-invalid` timing.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the internal checkbox control;
focus/click and stale keyboard/pointer activation are synchronous no-ops as soon as direct or
fieldset disablement starts, even before the next render;
`getForm()` returns its owning form (including an external owner selected by `form`).
`setCustomValidity(message)` sets or clears a consumer-supplied error ("those terms have been
superseded"): a non-empty message raises `customError` and blocks submission, `''` restores the
control's own computed validity so a required-and-unchecked box goes back to `valueMissing`. It
survives every toggle and a form reset; `setCustomValidity('')` or `resetValidity()` clears it.

**Slots:** default — rich label content rendered beside the semantic checkbox owner. Clicking
plain label content toggles like a native associated label; activating a nested link or button does
not toggle. If left empty, set `aria-label` on the host so the control still has an accessible
name. `hint` is the WA supporting-text slot;
`help-text` is the Shoelace spelling for the same described-by surface.
`error` supplies custom error markup on the same owned error surface as `errorText`.

The label, hint, and error wrappers wrap at word boundaries inside a 320px LTR or RTL allocation,
breaking inside a word only when it is wider than the row. The checkbox square and its shared
interactive target remain fixed-size.

The default slot deliberately remains the checkbox's one visible, clickable label; there is no
separate top-of-field label property or slot. `form-control` wraps that checkbox plus its error and
hint, matching `lr-switch` without duplicating the label idiom.

The `checkbox`/`base` semantic role owner retains `--lr-icon-button-size` as its minimum inline and
block size at every tier. The visible `box` remains tied to `size`, so a label-less `2xs` checkbox
centres a compact square inside a `--lr-icon-button-size` clickable target instead of inflating the
glyph itself.

The label wrapper tracks flattened forwarding-slot assignment and later mutations. Its presence is
visual: an element-only icon or intentionally visible `aria-hidden` decoration keeps the wrapper,
independently of whether that node contributes to the accessible name. A host `aria-label` wins by
presence and is forwarded, including `aria-label=""`; a whitespace-only one is ignored.

The internal `role="checkbox"` exposes explicit stateful `aria-invalid`. Visible property/slotted
error chrome makes it `"true"` immediately; otherwise it becomes true only after interaction while
intrinsic/custom validity fails, and explicitly returns to `"false"` when neither condition holds.

Host `aria-describedby` targets in the host's own root are resolved onto the internal
`role="checkbox"` through `ariaDescribedByElements`, so an externally-owned description remains
valid across the shadow boundary. In supporting browsers the explicit element list intentionally
leaves the internal role's serialized attribute empty; browsers without the reflected-reference
API keep the string fallback. The relationship tracks host attribute changes and clears when
unset.

**CSS parts:** `form-control` (outer checkbox/error/hint frame), `row` (the row wrapping the
checkbox owner and the label as siblings — the node to size or align when laying out a column of
checkboxes, since `base`/`checkbox` below is only the control box and its inline size tracks the box
rather than the row), `base` (compatibility name for the
semantic owner; use `checkbox`), `checkbox` (the interactive `role="checkbox"` owner; it is the
same node as `base`, while the rich default label is its sibling),
`box` / `control` (the small square showing the checkmark/indeterminate dash; while active it also
carries Shoelace's `control--checked` or `control--indeterminate` state token), `checkmark` plus
`checked-icon` or `indeterminate-icon` on the visible glyph, `label` (wrapper around the default
slot), `error`, and `hint` / `form-control-help-text` on the supporting-text wrapper.

**Themeable custom properties:** `--lr-checkbox-box-size` and `--lr-checkbox-label-indent` (both
below), plus shared tokens — `--lr-space-s`, `--lr-icon-button-size`,
`--lr-color-border/-surface/-on-brand/-brand/-text/-danger`, `--lr-radius`,
`--lr-transition-interactive`, `--lr-transition-fast`, `--lr-focus-ring-width/-color/-offset`,
`--lr-opacity-disabled`.
State paint is independently themeable through `--lr-checkbox-hover-border-color`,
`--lr-checkbox-active-border-color`, `--lr-checkbox-active-ring-color`, `--lr-checkbox-invalid-border-color`,
`--lr-checkbox-checked-bg`, and `--lr-checkbox-checked-border-color`; every default preserves the
corresponding brand/brand-quiet/danger token. While checked or indeterminate, an unset
`--lr-checkbox-hover-border-color` / `--lr-checkbox-active-border-color` falls back to
`--lr-checkbox-checked-border-color`, so a themed checked border survives the pointer.
`--lr-checkbox-box-radius` (default `calc(var(--lr-form-control-radius) * 0.6)`) retunes
`[part='box']`'s corner radius without a `::part(box)` rule.
`--lr-checkbox-label-font-size` (default `var(--lr-font-size-md-sm)`) and
`--lr-checkbox-label-color` (default `var(--lr-color-text)`) set `[part='label']`'s text size and
colour without a `::part(label)` rule; `lr-radio` and `lr-switch` take the same pair
(`--lr-radio-label-*`, `--lr-switch-label-*`). Use these hooks rather than a shared output such as
`--lr-color-text` on the host: a shared output retints every surface inside the control that reads
it and is re-derived at each theme scope, so the component hook (or a `--lr-theme-*` input on a
theme scope) is the supported override layer.

**`--lr-checkbox-box-size`** — the edge length of `[part='box']`, defaulting to
`min(var(--lr-icon-button-size), calc(var(--lr-form-control-height) * 0.7))`. Derived from the
active `size` tier's shared control height, so the box lines up with an
`lr-input`/`lr-select`/`lr-button` of the same `size` instead of carrying a scale of its own; at the
default `m` tier it resolves to `1.575rem`. The `--lr-icon-button-size` cap is kept, so a consumer
compacting that theme token compacts this control with it. Set it to pin the box independently of
the tier.

**`--lr-checkbox-label-indent`** — the inline distance from the control's start edge to the start of
the label text: the box plus the gap beside it. It defaults to
`calc(var(--lr-checkbox-box-size) + var(--lr-space-s))`, and the rendered gap is
_derived_ from it, so the advertised value and the real label offset cannot drift. Setting it on
the element (or on `lr-checkbox` in your own stylesheet) moves the label. The visible box
aligns with the inline start of its transparent hit target, so a compact box plus gap remains
clear of the label in both directions even when the hit target is wider than the box.

It is published so you can align your own per-option hint text under the label without re-deriving
that formula by reading the shadow styles. **But custom properties inherit down, not sideways**, so
a _sibling_ node in your tree cannot read it off the checkbox. Align a sibling by computing the
same formula from the `--lr-theme-*` inputs you control — the tier below is the default `m`;
substitute the one you actually use:

```css
.checkbox-hint {
  padding-inline-start: calc(
    min(
        var(--lr-theme-icon-button-size, 2.25rem),
        calc(var(--lr-theme-form-control-height-m, 2.25rem) * 0.7)
      ) + var(--lr-theme-space-s, 0.5rem)
  );
}
```

`--lr-checkbox-bg` (default `var(--lr-color-surface)`) and `--lr-checkbox-border-color` (default
`var(--lr-color-border)`) paint the unchecked `[part='box']` at rest.
`--lr-checkbox-checked-bg` (default `var(--lr-color-brand)`) and `--lr-checkbox-checked-border-color`
(default `var(--lr-color-brand)`) recolor `[part='box']`'s background/border while `checked` or
`indeterminate` — a component-scoped indirection (the same pattern `lr-source-picker`'s own
`--lr-source-picker-checked-bg`/`-border` pair uses) so a consumer can retint just this control's
checked/indeterminate fill without hijacking the shared `--lr-color-brand` token everything else
reads.

Keyboard focus outlines the visible checkbox box. Clicking the label still toggles the checkbox.

WA's `--checked-icon-color` and `--checked-icon-scale` aliases directly control the visible
checkmark/dash color and scale.

**Optional peer deps:** none.

```html
<lr-checkbox name="terms" required>Accept the terms and conditions</lr-checkbox>
<script type="module">
  document
    .querySelector("lr-checkbox")
    .addEventListener("lr-change", (e) => console.log(e.detail.checked));
</script>
```

Form-associated through shared internals and validation support, with a checked-state adapter
that keeps the submitted token independent of whether the control is checked.
Session-history/autofill restoration uses four explicit state tokens: `checked`, `unchecked`,
`checked/indeterminate`, and `unchecked/indeterminate`. This preserves both public booleans while
keeping an unchecked control distinguishable from a checked control whose submitted value is an
empty string. Restoration updates state, form data, and validity synchronously without firing
`lr-change`.

**Known gotchas:**

- `checked` follows native dirty-state rules. A later `el.checked = true` assignment changes only
  the live state and never rewrites the attribute. Changing `defaultChecked` or the `checked`
  attribute updates the reset target but cannot overwrite a dirty live state; `form.reset()` uses
  that current default and makes the control pristine again.
- `indeterminate` is visual-only and silently clears on any user click/keypress — a consumer relying
  on it staying `true` after a user interacts with the box will be surprised.
- The rendered `aria-label` is copied from the host's own `aria-label` attribute at render time; if
  neither that nor slotted label text is present, the control has no accessible name.

---

## `lr-switch`

A boolean toggle-switch form control. `role="switch"` with `aria-checked` read as an on/off state
rather than checked/unchecked, and no indeterminate state. Structurally the same idea as
`<lr-checkbox>` (form-associated via `ElementInternals`; click and Space toggle). Enter is not a
special switch key. Logical ArrowLeft/ArrowRight set the switch off/on, mirrored under RTL.
Ships an opt-in `hint`/`errorText` form-control chrome (props + matching named slots + `hint`/`error`
CSS parts), mirroring `<lr-select>`'s pattern for those two pieces — left unset, neither renders.
Deliberately no separate top-of-field `label` prop/slot/part: the default slot already is this
control's visible, clickable label (same as `<lr-checkbox>`).

Value event details capture the user’s edit. Disabling or removing the control from an `input`
listener does not cancel the toggle it reports: `lr-input`, `change` and `lr-change` still follow,
carrying that captured edit.

Host `aria-describedby` references resolve onto the internal `role="switch"` before its local
error/hint guidance. The relationship tracks missing IDs, target replacement/removal/reinsertion,
reconnect, and document adoption. Removing `hint`, `help-text`, or `error-text` safely omits that
content while preserving native `null` property readback; explicit empty and later text work
normally.

**Properties:**

- `checked: boolean = false` — the live, non-reflecting state
- `defaultChecked: boolean = false` (canonical attribute `checked`, reflected) — the current reset
  default; changing it updates `checked` only while the live state is pristine
- `disabled: boolean = false` (reflected)
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`)
- `name: string = ''`
- `value: string = 'on'` — only contributed to form submission while `checked`
- `defaultValue: string` — the native alias of `value`
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message
- `hint: string = ''` — hint text below the switch. Unset: no hint chrome renders.
- `helpText: string = ''` (attribute `help-text`) — Shoelace alias for `hint`; `hint` wins when both
  are supplied
- `withHint: boolean = false` (attribute `with-hint`) — WA SSR presence hint for slotted supporting
  text that cannot be inspected until hydration
- `errorText: string = ''` (attribute `error-text`) — error text below the switch (overridden by
  slotted `error` content). Unset: no error chrome renders.
- `size: LyraSize = 'm'` (reflected) — control size on the shared ladder, accepting both
  `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`. It scales the track and thumb off the
  same values `lr-input`/`lr-select`/`lr-button` read, so controls of one `size` line up in a row.
  The slotted label keeps the library's standard control-label type size at every tier — restyle it
  through `::part(label)` if you want it to track the control.

**Events:** a user state change (click, Space, a logical ArrowLeft/ArrowRight change, or the
programmatic `click()` activation path) emits
`input`, then `lr-input`, then `change`, then `lr-change` (both aliases carry
`detail: { checked: boolean, value: string }`, matching `lr-radio`'s shape) — in that order, matching
the native checkbox/radio contract. The two native-style events are **new in 8.0.0**: a boolean
control that emitted only the `lr-`-prefixed alias was invisible to every form library, validation
helper, and `<form>`-level `change` listener that binds the native names, which is the ordinary way
a consumer observes a control they didn't write. `input` and `change` are plain `Event`s, as on a
native checkbox. Both bubble and compose, and neither carries a detail — read `event.target.checked`.
None of the four fires for a programmatic `.checked`
assignment, `form.reset()`, or session-state restoration. The internal control's native
`focus` and `blur` are re-dispatched as bubbling, composed host events. `lr-invalid` (no detail) fires when a validity
check finds the switch invalid.
**Refusing a toggle.** `lr-switch-toggle-request` is cancelable and fires *before* `checked` moves,
on every user path (click, Space, a logical ArrowLeft/ArrowRight change, and the host `click()`
activation it forwards). `detail: { checked: boolean, value: string }` is the state the switch
**would** take (`value` is the current `.value`, unaffected by the toggle); `checked` itself still
holds the old value while the event dispatches. `preventDefault()` keeps the
current state, so the switch never slides at all rather than sliding and snapping back, and none of
`input`/`lr-input`/`change`/`lr-change` follow. A listener can instead answer by assigning `checked`
itself during the dispatch, which suppresses the built-in write the same way. It does not fire for a
programmatic `.checked` assignment, `form.reset()`, session-state restoration, while the control is
disabled, or for an arrow key naming the state the switch already holds. A listener that disables,
detaches or adopts the switch into another document cancels the toggle. A refused toggle also
leaves the control pristine: it does not count as the interaction that reveals
`:state(user-valid)`/`:state(user-invalid)`, so refusing a required switch's first toggle cannot
flash a validation error for a change that never happened. Blurring the control, or a
`reportValidity()` call, still marks it interacted, which is the native `:user-invalid` timing.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the internal switch control;
focus/click and stale keyboard/pointer activation are synchronous no-ops as soon as direct or
fieldset disablement starts, even before the next render;
`getForm()` returns its owning form (including an external owner selected by `form`).
`setCustomValidity(message)` sets or clears a consumer-supplied error ("notifications are disabled
for your plan"): a non-empty message raises `customError` and blocks submission, `''` restores the
control's own computed validity so a required-and-unchecked switch goes back to `valueMissing`. It
survives every toggle and a form reset; `setCustomValidity('')` or `resetValidity()` clears it.

`checked`/`defaultChecked` use the same native dirty-state contract as `lr-checkbox`: live writes
never reflect, default/attribute changes cannot overwrite a dirty live state, and `form.reset()`
restores the current default before making the control pristine again.

The internal `role="switch"` exposes explicit stateful `aria-invalid`: visible error chrome makes it
`"true"` immediately; otherwise it becomes true only after interaction while intrinsic/custom
validity fails and the switch is not disabled.

**Slots:**

- default — rich label content rendered beside the semantic switch owner. Clicking plain label
  content toggles like an associated label; activating a nested link or button does not toggle. If
  left empty, set `aria-label` on the host so the control still has an accessible name. Flattened
  forwarding-slot assignment and later mutations
  keep the visual wrapper synchronized; element-only and visible `aria-hidden` decorations retain
  it. A host `aria-label` wins by presence, including an explicitly empty value; whitespace-only is ignored.
  An associated external `<label for>` or wrapping `<label>` with text names the switch in place of
  this slot, as it does `lr-checkbox`.
- `hint` — custom hint content.
- `help-text` — Shoelace alias for the same hint surface.
- `error` — custom error content.

**CSS parts:** `form-control` (the outer wrapper around the switch, error and hint), `row` (the row
wrapping the switch owner and the label as siblings — the node to size or align when laying out a
column of switches, since `base`/`switch` below is only the track box and its inline size tracks the
track rather than the row), `base` /
`switch` / `wrapper` (the semantic interactive `role="switch"` owner; the rich label is its
sibling), `track` / `control` (the
pill-shaped background), `checked` (a token added to the track while the switch is on, so
`::part(checked)` styles the checked track), `thumb` (the circular knob), `label` (wrapper around the default slot),
`hint` / `form-control-help-text` (the hint message), and `error`.

The interactive switch target has a minimum size on both axes from `--lr-icon-button-size`.
Set `--lr-icon-button-size-scope` on a wrapper to tune its target alongside other controls.
The track retains its own size.

**Themeable custom properties:** `--lr-switch-track-block-size` (default
`calc(var(--lr-form-control-height) * 0.5)`), `--lr-switch-track-inline-size` (default
`calc(var(--lr-switch-track-block-size) * 1.8)`, the 1.8:1 aspect ratio the control has always had)
and `--lr-switch-thumb-offset` (default `var(--lr-size-2px)`) — component-local geometry knobs set
on `:host`, since a fully-rounded pill/thumb needs a radius well past the shared `--lr-radius`
default. Both track dimensions ride the shared `size` ladder, so at the default `m` tier they
resolve to `1.125rem` × `2.025rem`.
WA/Shoelace's `--width`, `--height`, and `--thumb-size` aliases feed those same rendered dimensions.
`--lr-switch-gap` (default `var(--lr-space-s)`) independently controls the track-to-label gap.
`--lr-switch-invalid-border-color` (default `var(--lr-color-danger)`) is the outline `[part='track']`
paints while the switch matches `:state(user-invalid)`; unset, it falls back to the shared
`--lr-form-control-invalid-border-color`, then `--lr-color-danger`.

`--lr-switch-track-fill` (default `--lr-color-border`) is `[part='track']`'s unchecked resting
fill. `--lr-switch-checked-track-fill` (default `--lr-color-brand`) independently retints its
checked fill, and `--lr-switch-track-hover-fill` / `--lr-switch-track-active-fill` independently
retint the pointer states (their defaults remain mixes from the current state's resting fill, so a
checked switch mixes from `--lr-switch-checked-track-fill` even when the unchecked fill is set).
The checked fill never falls back to `--lr-switch-track-fill`: unset, it is `--lr-color-brand`.
An explicit hover or active fill applies in both states; for a per-state value, set it from
`lr-switch:state(checked) { --lr-switch-track-hover-fill: …; }`.
`--lr-switch-track-border` is `[part='track']`'s border; **undeclared by default**, so no border
renders at all — set it to add a rim (e.g. for a themed high-contrast
look) without affecting any other switch. `--lr-switch-checked-track-border` (default
`var(--lr-switch-track-border)`) varies that border only while checked, so a bordered track can
differ by state without falling back to `lr-switch:state(checked)::part(track)`. It takes a whole
`border` shorthand value, like its resting sibling, and falls back through it to no border at all —
setting only the resting hook keeps one border in both states. Keep both widths equal unless a size
change between states is what you want: the track is `box-sizing: content-box`, so a border grows
its outer footprint.
`--lr-switch-thumb-fill` (default `--lr-color-surface`) controls the thumb while unchecked, and is
also the checked-state fallback. `--lr-switch-checked-thumb-fill` (default
`var(--lr-switch-thumb-fill)`) independently retints the thumb only while checked, leaving the
unchecked thumb untouched.
`--lr-switch-label-font-size` (default `var(--lr-font-size-md-sm)`) sets `[part='label']`'s text size.
`--lr-switch-label-color` (default `var(--lr-color-text)`) controls `[part='label']`'s text color,
and is also the checked-state fallback. `--lr-switch-checked-label-color` (default
`var(--lr-switch-label-color)`) independently retints the label only while checked, and
`--lr-switch-checked-label-font-weight` (default `inherit`) weights it. The checked label hooks
read the switch's **live** checked state (the same `:state(checked)` custom state the class doc's
`@cssstate checked` documents), not the `checked` *attribute* — which instead reflects
`defaultChecked`, the form-reset value — so the checked-state hook tracks user interaction correctly
even though the attribute does not.
Plus shared tokens
`--lr-space-s`, `--lr-color-border/-brand/-surface/-text`,
`--lr-transition-fast`, `--lr-focus-ring-width/-color/-offset`, `--lr-opacity-disabled`.

**Optional peer deps:** none.

```html
<lr-switch name="notifications" checked>Enable notifications</lr-switch>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-switch.js";
  const sw = document.querySelector("lr-switch");
  sw.addEventListener("lr-change", (e) => console.log(e.detail.checked)); // prefixed alias
  sw.addEventListener("change", (e) => console.log(e.target.checked)); // native-style, no detail
</script>
```

Form-associated with the same shared internals and checked-state handling as `<lr-checkbox>`.
The thumb animates the
logical `inset-inline-start` property (not a physical `transform: translateX()`), so the slide
direction mirrors correctly under `dir="rtl"`.
Session-history/autofill restoration uses the same explicit `checked`/`unchecked` state tokens as
checkbox and does not emit `lr-change`.

**Known gotchas:**

- `checked` is live and dirty; `defaultChecked`/the `checked` attribute is the current reset default.
  A later `.checked = true` never redefines what `form.reset()` restores to.
  Only the canonical `checked` attribute and property-only `defaultChecked` IDL define that reset
  default.
- The rendered `aria-label` is copied from the host's own `aria-label` attribute at render time; with
  neither that nor slotted label text, the control has no accessible name.

---

<a id="range-controls"></a>

## `lr-slider`

**Label and readout.** The label uses the form-control label size, `var(--lr-font-size-md-sm)`, like `lr-input` and `lr-select`; set `--lr-form-control-label-font-size: 1em` on the slider to follow the surrounding font size instead. `label-placement="start"` (see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement)) puts the label in a column beside a horizontal track. `with-value` shows the **localized number** by default, even when a `valueFormatter` is set and even with `value-placement="label"`; the formatter feeds `aria-valuetext` and the tooltip only. Set `value-display="formatted"` to show the formatter's text in the readout. This is deliberate: a formatter written for assistive text (`"40 percent"`) would otherwise change the visible readout of every existing slider.

Labelled `marks` render in the `marks` part: one `mark` per tick, a `mark-label` per label, and
`mark-label-thinned` on a label hidden to prevent overlap.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

A numeric range control (e.g. an LLM "temperature" setting). **Form-associated** directly through
`ElementInternals`, because its public `value` is a number rather than the string assumed by the
shared form mixin. `value`, `defaultValue`, and `valueAsNumber` are numeric; `valueAsString` is the
explicit compatibility round-trip for code that still wants a serialized value. A primary-button press anywhere
on `[part~="base"]` (not just the thumb) jumps the
thumb to that point and continues the same gesture as a drag, matching native `<input type=range>`
click-to-seek — the thumb is also `.focus()`ed on that click, so keyboard interaction can continue
seamlessly right after. Mirrors the core `<wa-slider>` API under the `lr-` prefix.
The `lr-input` and `lr-change` details retain the positions that triggered their corresponding native
events, including when a listener assigns another value synchronously.

Secondary mouse buttons leave the value and input/change events untouched. Primary mouse, touch and
pen gestures remain supported, including concurrent pointers.

Removing `label`, `hint`, `help-text` or `error-text` safely removes the corresponding copy; native
attribute-removal property readback remains unchanged, including `null`. Supplying an empty string
or later replacement remains supported. Host `aria-describedby` references resolve in the host's
root and precede local error/hint descriptions on every slider handle, both range handles included. Target
replacement, removal, reinsertion, host reconnection and document adoption update the relationship
without losing local guidance.

**Two-handle `range` mode.** `range` turns the control into a selection between `minValue` and
`maxValue`, defaulting to `0`/`50`. Each handle is a separately focusable `role="slider"` with its
own localized accessible name and the full domain as its reachable range. When the active handle
crosses its sibling, it pushes that sibling to the same value instead of stopping, so the active
thumb remains under the pointer/key. A track click moves whichever handle is nearer the clicked
position. `[part~="base"]` then carries `role="group"`, named from
`label`/`aria-label`, so the pair is announced as one control.

Switching `range` while the outgoing handle owns focus transfers focus to the equivalent replacement
(single value to lower handle; either range handle to single value) without reclaiming newer
external focus. A mode switch during a pointer drag releases capture and cancels that gesture
without an extra commit.

A named range slider submits **two same-name entries**, lower then upper. For example,
`<lr-slider range name="window">` contributes `window=0&window=50` by default. Read both with
`formData.getAll('window')`; `get()` returns only the first entry. Turning `range` off restores the
single numeric string entry.

**Properties:**

- `labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected) — `'hidden'` removes the label visually while it stays the accessible name; hint, error and required semantics are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).
- `min: number = 0`
- `max: number = 100`
- `step: number = 1` — a zero or negative value is kept as an explicit "unstepped" mode, where the
  arrow keys move by a hundredth of the span, PageUp/PageDown by a tenth, and `stepUp()`/`stepDown()`
  do nothing
- `range: boolean = false` (reflected) — two-handle mode; see above
- `minValue: number = 0` (attribute `min-value`) — the lower handle's value in `range` mode.
  Assigning past `maxValue` pushes `maxValue` to the same number
- `maxValue: number = 50` (attribute `max-value`) — the upper handle's value. Assigning below
  `minValue` pushes `minValue` to the same number. Only the `min-value`/`max-value`
  _attributes_ are captured as the `form.reset()` defaults, so a later property assignment never
  redefines what a reset restores to
- `orientation: 'horizontal' | 'vertical' = 'horizontal'` (reflected) — which axis carries the
  value. `'horizontal'` maps values to the inline axis (mirroring under RTL); `'vertical'` maps them
  to the block axis with the domain minimum at the block **end** (so "up" always means "more"),
  switches the primary keys to ArrowUp/ArrowDown, and exposes `aria-orientation="vertical"` on every
  handle
- `readonly: boolean = false` (reflected) — the value is displayed but not changeable. Unlike
  `disabled`, a read-only slider stays focusable, fully legible, and **still submits its value**; it
  renders `aria-readonly` in both states and withdraws the grab cursor
- `size: LyraSize = 'm'` (reflected) — control size on the shared ladder, accepting both
  `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`. It scales the track, the filled
  indicator, the tick marks and the handles off the same values `lr-input`/`lr-select`/`lr-button`
  read, so controls of one `size` line up in a row. The handle's transparent drag area keeps its own
  1.75rem/28px floor at every tier, so a small slider is still a conformant pointer target
- `withMarkers: boolean = false` (attribute `with-markers`) — draws a tick mark at every
  `step` position along the track. Purely decorative (`aria-hidden`). Nothing is drawn for an
  unstepped grid (`step` ≤ 0) or for one implying more than 100 intervals — ten million ticks would
  be visually indistinguishable and would hang the page, so the grid is dropped rather than
  half-drawn
- `marks: readonly LyraSliderMark[] = []` (property only; `{ value: number; label?: string | undefined }`) —
  ticks at arbitrary positions, each optionally labelled, for hour or year scales. Positions are
  logical, so the scale mirrors under RTL. Marks outside `min`..`max` or with a non-finite value
  are skipped. Only the first 10 000 entries are read, as own data properties, so an
  accessor-backed `value` or `label` is ignored. The projection is reused while the array and the
  domain stay the same, so replace the array (rather than mutating it in place) to change marks. The control reserves room for labels below the track, or beside it when vertical.
  Horizontal labels shift inward as needed to fit the allocated track row, and labels wider than
  the row use an ellipsis. Thinning uses the fitted label boxes and keeps both domain endpoint
  labels if they fit together, or the lower endpoint if they don't. Vertical thinning starts at
  the bottom. The control remeasures when marks or their size change; hidden labels carry the
  `mark-label-thinned` part. Decorative (`aria-hidden`): give the same wording to
  `valueFormatter` so `aria-valuetext` carries it. Parts `marks`, `mark`, `mark-label`; tokens
  `--lr-slider-mark-bg` (default `var(--lr-slider-marker-bg)`), `--lr-slider-mark-label-font-size`
  (default `var(--lr-font-size-xs)`), `--lr-slider-mark-label-color` (default
  `var(--lr-color-text-quiet)`), `--lr-slider-mark-label-gap` (default `var(--lr-space-xs)`, the
  minimum space between visible labels)

  ```js
  slider.marks = [0, 6, 12, 18, 24].map((hour) => ({ value: hour, label: `${hour}:00` }));
  ```
- `withTooltip: boolean = false` (attribute `with-tooltip`) — shows a live value bubble
  above each handle while that handle is focused or being dragged. Its text is `valueFormatter`'s
  result when one is supplied, otherwise the locale-formatted number
- `label: string = ''`, `hint: string = ''`, and `errorText: string = ''` (attribute `error-text`) —
  visible form context around the track, with matching rich `label`/`hint`/`error` slots. A host
  `aria-label` wins for the interactive accessible name by attribute presence, including an
  explicitly empty value (whitespace-only is ignored); range mode then suppresses `aria-labelledby` on its group owner as well.
  When error and hint content are both present, every handle's `aria-describedby` references the
  error first and the hint second. Rich slotted error content replaces the plain `errorText` copy.
  Every handle exposes `aria-invalid="true"` while error content is visible, and otherwise only after
  the user has interacted while a custom error is set and the slider is neither disabled nor
  readonly.
- `helpText: string = ''` (`help-text`) and the `help-text` slot are Shoelace aliases for `hint`.
- `withLabel: boolean = false` / `withHint: boolean = false` (`with-label`/`with-hint`) are SSR
  presence hints; hydrated instances also discover populated slots automatically.
- `indicatorOffset?: number` (`indicator-offset`) — single-slider fill origin. The indicator spans
  between this number and `value`, whichever is lower.
- `autofocus: boolean = false` — focuses the first/lower thumb after the first client render.
- `tooltipPlacement: 'top' | 'right' | 'bottom' | 'left' = 'top'` and
  `tooltipDistance: number = 8` control physical tooltip layout in either orientation and RTL. An
  unknown placement means `top`.
- `tooltip: 'top' | 'bottom' | 'none' = 'none'` and `tooltipFormatter?: (value) => string` are
  Shoelace-compatible aliases layered over the richer Lyra/Web Awesome tooltip surface. Lyra's
  default is `none`, while `<sl-range>` defaults to `top`; the bundled migration codemod inserts
  `tooltip="top"`, and a manual tag rename must set it explicitly to retain Shoelace's behavior.
  An unknown `tooltip` value means `none`.
- `valueFormatter?: SliderValueFormatter` (attribute: false) —
  `(value: number, handle: 'value' | 'min' | 'max') => string | null | undefined`. Maps the finite,
  clamped `aria-valuenow` number to optional human-readable `aria-valuetext`, and supplies the
  `with-tooltip` bubble's text. The second argument identifies which handle is being formatted
  (`'value'` on a single-handle slider). A nullish result omits `aria-valuetext`. Leaving the
  property unset preserves the numeric `aria-valuetext`. A `valueFormatter` or `tooltipFormatter`
  that throws keeps the numeric text in `aria-valuetext`, the tooltip and the formatted readout.
- `withValue: boolean = false` (attribute `with-value`) — opt-in numeric readout next to the track;
  a range readout joins both values with an en dash. The explicit HTML spelling
  `with-value="false"` stays false.
- `valueDisplay: SliderValueDisplay = 'numeric'` (attribute `value-display`) — `'numeric' |
  'formatted'`. Opt into `formatted` to reuse `valueFormatter` (or `tooltipFormatter` when no
  value formatter is supplied) for the visible readout too. Each range handle is formatted
  separately; nullish results fall back to localized numbers. Existing ARIA and tooltip behavior
  is unchanged. The callback owns its unit labels and locale formatting.
- `valuePlacement: SliderValuePlacement = 'inline'` (attribute `value-placement`) — `'inline' |
  'label'`. With `withValue`, `label` places the readout opposite the label in a wrapping row that
  follows RTL. The readout stays outside the accessible label. These presentation options update
  on live `lr-input` changes without changing the commit-only `lr-change` contract.
- `value: number = 0`, `defaultValue: number = 0` (attribute `value`), `valueAsNumber: number`, and
  `valueAsString: string` are synchronized and finite. Values normalize the low/high domain, snap
  to the grid anchored at the low endpoint, then clamp so a non-grid endpoint remains reachable;
  invalid, nonpositive, or below-resolution steps are unstepped. An unstepped arrow key moves by
  one hundredth of the domain, even for a domain wider than `Number.MAX_VALUE`. Removing the
  `value` attribute, or setting `defaultValue = null`, leaves the attribute absent and the default
  `0`; a blank attribute also means `0` and is left as written.
- `isRange: boolean` is the read-only normalized range-mode state.
- `name: string | null = null`, `disabled = false`, `required = false`, reflected `customError`,
  plus read-only `form`, `labels`, `validity`, `validationMessage`, and `willValidate` make up the
  native form surface.

**Events:** native-style `input` (no detail), then `lr-input`, fire continuously during an active
drag or keyboard step, including OS key-repeat while a key is held. Native-style `change` (no
detail), then `lr-change`, fire once an interaction commits: on pointerup for an enabled drag,
or on keyup or ordinary blur for a changed keyboard sequence. A later keyup cannot duplicate a
blur commit. Own or fieldset disablement, and readonly, cancel unfinished gestures without
reverting their live values or emitting a later change pair. Pointer cancellation, lost capture
and disconnection also remain noncommitting.
The focused handle's native `focus` and `blur` are re-dispatched from the host as bubbling,
composed events.
`lr-invalid` (no detail) fires when a validity check finds the slider invalid.
**Breaking in 8.0.0:** both details widened from `{ value: number }` to
`{ value: number; minValue: number; maxValue: number; handle: 'value' | 'min' | 'max' }`. `value` is
the value of the handle that moved and `handle` says which one that was (`'value'` on a
single-handle slider); `minValue`/`maxValue` always carry both range-handle positions. Existing
`e.detail.value` readers keep working unchanged.

**Methods:** `focus(options?)` and `click()` forward to the first/lower thumb; `blur()` releases the
thumb that actually owns focus. `stepUp(steps = 1)` / `stepDown(steps = 1)` silently move the
focused handle (first/lower when none is focused). `getForm()`, `checkValidity()`,
`reportValidity()`, `setCustomValidity(message)`, and `resetValidity()` mirror native form-control
methods.

**Slots:** `label`, `hint`, Shoelace alias `help-text`, `error`, and `reference`. Empty chrome stays
hidden and contributes no accessible relationship.

As a flex item the standalone slider shrinks no further than its longest label word, capped at its
allocation, and never grows past 100% of that allocation. Its label,
reference, error, and hint regions wrap even unbroken content in LTR and RTL; the fixed numeric
readout and track remain contained. An exact-320px story covers this composition.

**CSS parts:** `base slider form-control form-control-input input control` are tokens on the
interactive row (`role="group"` in range mode). `label form-control-label` share the visible label
node; `references` wraps the endpoint/unit slot; `error` is the error node; and
`hint form-control-help-text` share the hint node.
`track` is the full-length line; `indicator` is the filled portion from `min` up to the current
value, or between the two handles in `range` mode.
`markers` (the tick container, present only with `with-markers`) and `marker` (one `step`-grid
tick), `thumb` (a draggable handle, `role="slider"` — present on every handle including both range
ones), `thumb-min` and `thumb-max` (the lower and upper range handles; each carries `thumb` as
well, so `::part(thumb)` styles both while `::part(thumb-min)` reaches only one), `tooltip` (the
live value bubble per handle, present only with `with-tooltip`), `tooltip-visible` (added _to the
`tooltip` element's part list_ while that handle is focused or dragged — visibility is encoded in
the part name because `::part(tooltip)[data-visible]` is invalid CSS and never matches; write
`::part(tooltip-visible)`). The tooltip also exposes `tooltip__tooltip`, `tooltip__content` (also `tooltip__body`), and
`tooltip__arrow`. `value` is the opt-in readout; `label-row` contains the separate label and value
nodes when `withValue` and `valuePlacement="label"` are enabled. `marks` is the container for
`marks` (present only while at least one mark is in range), `mark` one tick, `mark-label` one
visible label, and `mark-label-thinned` is added to a label hidden to prevent overlap.

**CSS custom states:** `disabled`, `dragging`, `focused`, `required`, `optional`, `valid`,
`invalid`, `user-valid`, and `user-invalid`. A slider always has a finite numeric value, so
`required` is still useful as a styling hook but does not by itself make the control invalid;
`setCustomValidity()` controls the invalid states.

**Breaking in 8.0.0:** the `fill` part was **renamed to `indicator`**, matching `wa-slider`. A
`::part(fill)` rule silently matches nothing now — rename it.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
the `form-control-label` node — the one `::after` rule described under "The required-field marker"
above, not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. With no label text the node is hidden and no glyph is
painted. It is purely a visual convention here, for the reason the custom states note above gives:
a slider always has a value, so the marker never accompanies a `valueMissing` violation.

**Themeable custom properties:** three geometry knobs ride the shared `size` ladder, so a tier moves
them all without a per-tier rule, and the values in brackets are what they resolve to at the default
`m`:

`--lr-slider-gap` (default `var(--lr-space-s)`) controls the row/column gap between the track,
value readout, label, references, error, and hint as those flex items wrap.

- `--lr-slider-thumb-size` (default `calc(var(--lr-form-control-height) * 0.4)`; `0.9rem`) — the
  diameter of each draggable handle. The transparent drag area around it never drops below
  1.75rem/28px whatever this is set to, so shrinking the visible dot cannot cost you the pointer
  target.
- `--lr-slider-track-thickness` (default `calc(var(--lr-slider-thumb-size) * 0.25)`; `0.225rem`) —
  the thickness of the track, the filled `indicator`, and (scaled from it) the `with-markers` ticks.
- `--lr-slider-row-size` (default `calc(var(--lr-form-control-height) * 0.6)`; `1.35rem`) — the
  cross-axis extent of `[part="base"]`: its block size when horizontal, its inline size when
  vertical.

`--lr-slider-track-length` (default `var(--lr-size-10rem)`) sets the block size of the vertical
track row, including the space reserved for the endpoint hit targets. A horizontal track row
fills its inline allocation. Set the token on the slider or an ancestor. `--lr-slider-tooltip-distance` carries the
finite, unit-resolved tooltip offset computed from `tooltipDistance`; set `tooltipDistance` rather
than overriding this runtime value. `--lr-slider-track-bg` (default `var(--lr-color-border)`),
`--lr-slider-indicator-bg` (default `var(--lr-color-brand)`) and `--lr-slider-marker-bg` (default
`var(--lr-color-surface)`) paint the track, filled indicator and tick marks, winning over the
`--track-color-*` aliases. The thumb has independent paint hooks:
`--lr-slider-thumb-bg` (default `var(--lr-color-brand)`), `--lr-slider-thumb-border-color`
(default `var(--lr-color-surface)`), `--lr-slider-thumb-hover-ring-color` (default
`var(--lr-color-brand-quiet)`), and `--lr-slider-thumb-active-ring-color` (defaulting through the
hover ring), plus `--lr-slider-thumb-border-width` (default `var(--lr-border-width-medium)`) and
`--lr-slider-thumb-shadow` (default `var(--lr-shadow-s)`; the hover and active rings are appended to
it, so flatten it with `0 0 transparent`, not `none`). The `value` readout takes
`--lr-slider-value-color` (default `var(--lr-color-text-quiet)`) and `--lr-slider-value-font-family`
(default `inherit`). Everything else is shared tokens —
`--lr-space-s`, `--lr-color-border/-brand/-surface/-text-quiet`, `--lr-shadow-s`,
`--lr-focus-ring-width/-color/-offset`, `--lr-opacity-disabled`.

Mapped aliases are also live: `--thumb-size`, `--thumb-width`, `--thumb-height`, `--track-height`,
`--track-size`, `--track-color-active`, `--track-color-inactive`, `--track-active-offset`,
`--tooltip-offset`, `--marker-width`, and `--marker-height`. `--track-active-offset` shifts the
indicator along the value axis: toward the inline end (physically left under RTL), or upward when
vertical.

**Optional peer deps:** none.

```html
<lr-slider
  id="temperature-slider"
  name="temperature"
  min="0"
  max="2"
  step="0.1"
  label="Temperature"
  hint="Higher values make replies more varied."
  with-markers
  with-tooltip
></lr-slider>

<!-- Two handles, vertical. A name submits two `price` entries. -->
<lr-slider
  id="price-slider"
  range
  name="price"
  orientation="vertical"
  min="0"
  max="1000"
  step="50"
  min-value="200"
  max-value="800"
  label="Price"
></lr-slider>
<script type="module">
  const temperature = document.getElementById("temperature-slider");
  temperature.valueAsNumber = 0.7;
  temperature.valueFormatter = (value, handle) => `${value * 100}%`;
  temperature.addEventListener("lr-input", (e) => setDraftTemperature(e.detail.value));
  temperature.addEventListener("lr-change", (e) => commitTemperature(e.detail.value));

  const price = document.getElementById("price-slider");
  price.addEventListener("lr-change", (e) => applyPriceFilter(e.detail.minValue, e.detail.maxValue));
</script>
```

An unset `value` starts at numeric `0`, clamped into the configured domain and step grid. A reset
restores the numeric `defaultValue` sourced from the `value` content attribute, or the same zero
default when the attribute was absent. A slider therefore always represents a number; `required`
is present for upstream form-surface parity but adds no missing-value constraint.

**Known gotchas:**

- `valueAsNumber` always returns a real, clamped number — never `NaN` or `""` — even reading it in the
  brief window right after a `form.reset()`.
- Under `direction: rtl`, physical ArrowRight/ArrowLeft swap which one counts as "forward" (increasing
  value); ArrowUp/ArrowDown are never swapped, since direction only affects the horizontal inline axis.
- Changing `min`/`max`/`step` after mount automatically re-clamps/re-snaps the current `value` in the
  next update — narrowing the domain can silently move the slider's value.
- `valueFormatter` is presentation-only: `aria-valuenow`, geometry, form value, and emitted values
  stay numeric. The visible readout stays numeric unless `valueDisplay="formatted"` is set.
- Numeric value/domain assignments in the same Lit update batch are normalized against the final
  `min`, `max`, and `step`, regardless of binding order. Await `updateComplete` to read the settled
  scalar or range endpoints. Immediate imperative readback remains clamped to the current domain;
  separate update batches intentionally normalize independently. Programmatic normalization emits
  no user input/change event.
  With no formatter, `aria-valuetext` remains the
  numeric string rendered by earlier versions; a nullish formatter result omits it.
- A pointer drag fires `lr-input` continuously and a single `lr-change` on release; a keyboard step
  fires exactly one of each per press, but OS key-repeat while a key is held re-fires `lr-input` on
  every repeat while still only committing `lr-change` once, on the eventual keyup. A gesture that
  ends without a pointerup (`pointercancel`, lost pointer capture, the element being removed
  mid-drag) tears down cleanly and commits nothing.
- **`::part(fill)` no longer matches** — the part is `indicator` as of 8.0.0.
- A named `range` slider contributes two same-name entries. Use `FormData#getAll()`, not `get()`,
  when both values are required.
- `min-value`/`max-value` are clamped against the domain, snapped to `step`, and re-sanitized once
  every declarative attribute has landed, so narrowing `min`/`max` after mount can silently move
  both handles. Only the attributes seed the `form.reset()` defaults.
- Vertical sliders put the domain minimum at the block **end**: ArrowUp increases. ArrowUp/ArrowDown
  are never mirrored under RTL, which is exactly what makes them the stable primary keys there.
- `with-markers` silently draws nothing when `step` is 0/negative or when the domain implies more
  than 100 intervals. That is a deliberate ceiling, not a bug — check the rendered `[part="marker"]`
  count rather than assuming the ticks are there.
- The visible thumb is deliberately below the library's usual icon-button floor — 14.4px at the
  default `m` tier, and smaller at the tighter ones. A transparent `::before` carries the hit/drag
  area at `max(28px, calc(var(--lr-slider-thumb-size) * 1.75))`, which clears WCAG 2.5.8's 24px
  minimum at **every** tier, while a 40px _visible_ thumb would make two range handles overlap
  across 40px of track and hijack track clicks. The pseudo-element has no DOM node of its own, so a
  pointerdown inside it still reports the thumb as `e.target`.
- The track reserves room at both ends for the thumb and hit target. An inactive value bubble
  takes up no layout space.

---

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column, sized by `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap` and `--lr-form-control-label-collapse-inline-size`; every form-control label also reads `--lr-form-control-label-line-height` (default `inherit`). See [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

Further custom properties:

- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-radio`

A form-associated single-choice control. Use it alone or inside `lr-radio-group`.

Value event details capture the user’s edit. Disabling or removing the control from an `input`
listener does not cancel the toggle it reports: `lr-input`, `change` and `lr-change` still follow,
carrying that captured edit.

An explicit live `checked` assignment marks the state dirty even if its boolean value is unchanged.
For example, assigning `checked = false` to an already-unchecked radio prevents a later
`defaultChecked = true` from selecting it until form reset. Pristine default propagation and
owning-group normalization retain their existing behavior.

Host `aria-describedby` references resolve onto the internal `role="radio"`, tracking unresolved
IDs, target replacement/removal/reinsertion, reconnect, and document adoption. The same behavior
applies to the button appearance of `lr-radio`.

**Properties:** live, non-reflecting `checked`; reflected `defaultChecked` (attribute `checked`);
reflected `customError: string | null` (attribute `custom-error`); `disabled`, `required`, `name`,
`value` and its native alias `defaultValue`. A selected standalone radio submits its value through
`ElementInternals`. `value` reads `'on'` when unset and mirrors a written string to the `value`
attribute like a native radio; assigning `null`, or removing the attribute, restores the `'on'`
default and removes the attribute rather than materializing `value="on"`.
An empty `name` is canonicalized to an omitted attribute rather than reappearing as `name=""`.
`effectiveRequired` exposes the required state inherited from a containing radio group.
`effectiveName` and `effectiveSize` expose the owning group's aggregate projections while `name`
and `size` remain the option's authored state; late writes survive removal, reparenting, and group
disconnect/reconnect. `focus()`,
`blur()`, and `click()` forward to the internal radio control; `getForm()` returns the standalone
radio's owning form and the aggregate group's owning form while the radio is group-owned.

- `size: LyraSize = 'm'` (reflected) — control size on the shared ladder, accepting both
  `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`. It scales the indicator off the same
  values `lr-input`/`lr-select`/`lr-button` read, so controls of one `size` line up in a row. The
  slotted label keeps the standard control-label type size at every tier — restyle it through
  `::part(label)` to make it track the control. An unsupported value, and a removed attribute,
  resolve to `m`.
- `appearance: 'default' | 'button' = 'default'` (reflected) — WA's button presentation on the
  same `<lr-radio>` tag; it retains radio semantics, group ownership, value, and events. An
  unsupported value, and a removed attribute, resolve to `default`
- `pill: boolean = false` (reflected) — rounds the control's own chrome into a pill instead of the
  shared control radius. A plain `<lr-radio>`'s indicator is a circle at every setting, so this is
  visible on `<lr-radio-button>`, which inherits this class and renders rectangular chrome; it is
  declared here so both tags carry one property with one meaning.

`setCustomValidity(message)` sets or clears a consumer-supplied error ("that plan is no longer
available"): a non-empty message raises `customError` and blocks submission, `''` restores the
control's own computed validity so a required-and-unselected radio goes back to `valueMissing`. It
survives every selection, every group-driven `required` change, and a form reset. A standalone
radio owns the error itself; an owned radio delegates it to the form-associated aggregate group.
`resetValidity()` clears the error through that same standalone-or-group owner.

`checked` follows native dirty-state semantics: changing `defaultChecked`/the `checked` attribute
updates the current reset default without overwriting a dirty live selection, and `form.reset()`
restores the current default.

**Events:** a standalone selection emits, in order, native-style composed `input`, `lr-input`,
native-style composed `change`, then `lr-change`; both aliases carry `{ checked, value }`. An owned
radio emits none of those child value events; its group emits the sole aggregate sequence described
below, so capture and bubble listeners cannot observe two differently shaped event sets. A
standalone radio also emits `lr-activate` (`{ value }`) on every activation, including a click on
the radio that is already checked, after the value events when the selection moved. Before a
standalone radio checks itself, it dispatches the cancelable `lr-radio-select-request`
(`{ checked: true, value }`, while `checked` still reads `false`): `preventDefault()` leaves it
unchecked with no value events, and a listener that writes `checked` itself suppresses the built-in
commit; a request that leaves it unchecked emits no `lr-activate`. Nothing commits either when a
listener removes the radio, moves it to another document or hands it to a group. Standalone
radios sharing a non-empty `name` and form owner are mutually exclusive: selecting one unchecks the
others (arrow-key movement between them still needs `lr-radio-group`). The internal control's native
`focus` and `blur` are re-dispatched as bubbling, composed host events.
`lr-invalid` (no detail) belongs to the standalone radio; an aggregate group emits its own alias.
A standalone required radio exposes `aria-invalid="true"` once the user has interacted with it or
validation has been revealed.

**Slots:** default label content. In `appearance="button"`, `start`/`prefix` share the leading
wrapper and `end`/`suffix` share the trailing wrapper, matching `lr-radio-button`; changing away
from button appearance does not remove or rewrite the authored light-DOM content. Flattened
forwarding-slot assignment and later mutations keep the visual label wrapper synchronized;
element-only and visible `aria-hidden` decorations retain it. A host `aria-label` wins on the
internal radio by presence, including `aria-label=""`; whitespace-only is ignored.

A standalone radio stays within its allocated inline size. Long or unbroken default labels wrap in
LTR and RTL while the indicator retains its fixed geometry; an exact-320px story covers both.

**CSS parts:** default appearance: `base`, `circle` / `control` (with Shoelace's
`control--checked` state token), `dot` / `checked-icon`, and `label`. Button appearance: `base`,
`button`, `control`, `button--checked` while selected, `start` / `prefix`, `label`, and `end` /
`suffix`. Empty leading, label, and trailing wrappers are hidden independently, so only present
content contributes `--lr-radio-button-gap` spacing.
Every `<lr-radio-button>` size tier keeps its interactive base at least 24px in both axes, including
an empty-label control; the visible density can still grow with the shared size ladder.

**Themeable custom properties:**

- `--lr-radio-circle-size` (default `min(var(--lr-icon-button-size), calc(var(--lr-form-control-height) * 0.7))`; `1.575rem` at the default `m` tier) — the edge length of `[part='circle']`, derived from the active `size` tier's shared control height so a radio lines up with an `lr-input`/`lr-select`/`lr-button` of the same `size`.
- `--lr-radio-dot-size` (default `min(calc(var(--lr-radio-circle-size) * 0.5), calc(var(--lr-form-control-height) * 0.3))`; `0.675rem` at `m`) — the edge length of `[part='dot']`,
  capped at half the circle so it can never outgrow its ring, whatever is done to either the ladder
  or the `--lr-icon-button-size` cap.
- `--lr-radio-radius` (default `--lr-radius-pill`) — the corner radius of the control's own chrome.
  A circular indicator is fully round at every setting; `<lr-radio-button>` changes the private
  default to the shared control radius and `pill` changes it back to a pill. An inherited or direct
  public value wins throughout.
- `--lr-radio-label-indent` (default `calc(var(--lr-radio-circle-size) + var(--lr-space-s))`) — the
  inline distance from the control's start edge to the start of the label text, i.e. the circle plus
  the gap beside it. The rendered gap is derived from it, so the advertised value and the real offset
  cannot drift; setting it on the element (or on `lr-radio` in your own stylesheet) moves the label.
  Exactly the same knob, purpose, and sideways-inheritance caveat as `--lr-checkbox-label-indent` —
  see `llms/components/lr-checkbox.md` for the formula to align a sibling hint element.

`--lr-radio-label-font-size` (default `var(--lr-font-size-md-sm)`) and `--lr-radio-label-color`
(default `var(--lr-color-text)`) set `[part='label']`'s text size and colour. In
`appearance="button"` an unset label size follows the `size` tier's `--lr-form-control-font-size`,
matching `lr-radio-button`, and the `lr-radio-button` paint hooks apply (defaults under that
section): `--lr-radio-button-bg`, `--lr-radio-button-border-color`, `--lr-radio-button-hover-bg`,
`--lr-radio-button-hover-border-color`, `--lr-radio-button-active-bg` and
`--lr-radio-button-active-border-color` paint the unchecked button at rest, hovered and pressed;
`--lr-radio-button-checked-bg`, `--lr-radio-button-checked-border-color` and
`--lr-radio-button-checked-color` paint it checked, and `--lr-radio-button-checked-hover-bg`,
`--lr-radio-button-checked-hover-border-color`, `--lr-radio-button-checked-active-bg` and
`--lr-radio-button-checked-active-border-color` paint its checked hover and press.

`--lr-radio-bg` (default `var(--lr-color-surface)`) and `--lr-radio-border-color` (default
`var(--lr-color-border)`) paint the unchecked `[part='circle']` at rest.
`--lr-radio-checked-border-color` (default `var(--lr-color-brand)`) and `--lr-radio-checked-dot-color`
(default `var(--lr-color-brand)`) recolor `[part='circle']`'s border and `[part='dot']`'s background
while `checked` — a component-scoped indirection (the same pattern `lr-checkbox`'s own
`--lr-checkbox-checked-bg`/`-border-color` pair uses) so a consumer can retint just this control's checked
ring/dot without hijacking the shared `--lr-color-brand` token everything else reads.
The checked radio circle keeps its surface color behind the dot. The
`--lr-radio-button-checked-bg` hook applies to the button appearance.
The pointer states are independently themeable with `--lr-radio-hover-border-color` (default
`var(--lr-color-brand)`), `--lr-radio-active-border-color` (defaulting through the hover border),
and `--lr-radio-active-ring-color` (default `var(--lr-color-brand-quiet)`). While checked, an unset
hover or active border falls back to `--lr-radio-checked-border-color`, so a themed checked border
survives the pointer. `--lr-radio-invalid-border-color` (default `var(--lr-color-danger)`, through
the shared `--lr-form-control-invalid-border-color` when that is set) is the indicator border while
the radio matches `:state(user-invalid)`; `lr-radio-button` and `appearance="button"` apply it to
the button border, including while a checked button is hovered or pressed. Under forced colors the
checked dot and a checked button's fill and border use `Highlight`; a disabled radio or button,
checked or not, uses `GrayText` instead. A radio disabled by an ancestor `<fieldset disabled>` takes
its disabled styling (cursor, dimming, no hover or press feedback) in the same task, before its next
render.
WA's `--checked-icon-color` and `--checked-icon-scale` aliases feed the selected indicator's color
and scale.

```html
<lr-radio name="format" value="json">JSON</lr-radio>
```

## `lr-radio-button`

The same single-choice control as `lr-radio`, rendered as a button instead of a circle. Mirrors
`sl-radio-button`.
For exactly-one choices in button chrome, prefer this inside `lr-radio-group` over `lr-toggle-group`,
whose `aria-pressed` toggles convey no exclusivity and can be cleared.

An explicit live `checked` assignment marks the state dirty even if its boolean value is unchanged.
For example, assigning `checked = false` to an already-unchecked radio prevents a later
`defaultChecked = true` from selecting it until form reset. Pristine default propagation and
owning-group normalization retain their existing behavior.

Host `aria-describedby` references resolve onto the internal `role="radio"`, tracking unresolved
IDs, target replacement/removal/reinsertion, reconnect, and document adoption. The same behavior
applies to the button appearance of `lr-radio`.

Deliberately a **subclass of `LyraRadio`**: form association, validity, `form.reset()` restoration
and the whole `lr-radio-group` ownership/roving-focus contract are inherited rather than
reimplemented, so the two can never drift apart. Only the chrome differs. A `lr-radio-group` accepts
either tag and the two can be mixed in one group.

Inside a horizontal `lr-radio-group`, measured adjacent runs of `lr-radio-button` controls merge
their touching borders and retain rounded outer corners. Separated or mixed controls, vertical
layouts, wrapped rows and standalone buttons keep the corners appropriate to their actual layout;
label and hint slots do not determine the segment endpoints.

In a constrained button, unbroken labels wrap and text-bearing start/end adornments truncate.
Graphic-only adornments keep their width up to the available row width. The same rules apply to
the prefix/suffix aliases and to `lr-radio` with `appearance="button"`.
The exact-320px story shows that behavior in LTR and RTL.

**Properties and methods:** exactly the same functional surface as `lr-radio`. Its writable fields
are `appearance`, `checked`, `defaultChecked`, `customError`, `disabled`, `name`, `required`, `value`,
`defaultValue`, `size`, and `pill`. Its effective form/validity state is also inherited: read-only
`effectiveDisabled`, `effectiveRequired`, `form`, `labels`, `validity`, `validationMessage`, and
`willValidate`. The delegated methods are `click()`, `focus()`, `blur()`, `getForm()`,
`checkValidity()`, `reportValidity()`, `setCustomValidity()`, and `resetValidity()`; form reset,
disabled-fieldset, and state-restoration callbacks remain the browser-owned FACE integration behind
those public operations. Its inherited strongly typed `addEventListener()` and
`removeEventListener()` overloads cover the radio event map listed below while retaining the
standard DOM string overloads. The inherited `appearance` remains `'default' | 'button'`; this tag already
renders button chrome in either state, so the property adds no second visual mode. `size` is where this
chrome differs most visibly: the shared ladder drives the button's height (floored at `1.5rem`),
inline padding and font size, so a `size="small"` radio button sits at the same height as a
`size="small"` `lr-button` beside it. `pill` is the one inherited property that does _more_ here
than on a plain `lr-radio` — see the radius note below.

The inherited derived reads `effectiveName` and `effectiveSize` expose the resolved group name and
size used by the button's form and chrome logic.

**Events:** identical to `lr-radio` — a standalone selection emits `input`, `lr-input`, `change`,
then `lr-change` (both aliases carry `{ checked, value }`) and every activation emits `lr-activate`;
an owning `lr-radio-group` emits the aggregate sequence instead. The internal control's `focus` / `blur` are re-emitted because they do
not cross the shadow boundary. `lr-invalid` (no detail) belongs to a standalone radio button; an aggregate group emits
its own alias. Before a standalone user activation checks it, the button dispatches the cancelable
`lr-radio-select-request` (`{ checked: true, value }`) exactly as `lr-radio` does.

**Slots:** default (label text), `start` (leading content, typically an icon), and `end` (trailing
content). Shoelace's `prefix` and `suffix` are retained as aliases for `start` and `end`,
respectively; either spelling can be used, and both spellings share one wrapper at each edge.
The leading, label, and trailing wrappers are hidden independently while empty, so missing regions
do not contribute dead flex gaps.
Host `aria-label` is forwarded to the internal radio by attribute presence, including
`aria-label=""`; it is not replaced by the visible default-slot text. Whitespace-only is ignored.

**CSS parts:** `base` / `button` / `control`, `start` / `prefix` (the same leading wrapper),
`label`, and `end` / `suffix` (the same trailing wrapper). The interactive node carries `checked`
and `button--checked` when selected, plus `disabled` under own, group, or fieldset disablement,
because an attribute selector
after `::part()` never matches.

**Themeable custom properties:** `--lr-radio-radius` is the one inherited knob this element really
uses. `lr-radio` gives it a private `--lr-radius-pill` default for its circular indicator; this
subclass changes that private default to `--lr-form-control-radius` — the active `size` tier's
shared corner radius — and `pill` changes it back to `--lr-radius-pill`. An inherited or direct
public value wins. Only the _outer_ corners of an actually contiguous run take it: an
owning horizontal group measures same-line adjacency after layout, then collapses shared borders.
The ordinary group gap, a plain-radio interruption, vertical layout, or a flex wrap starts a new
fully rounded run, and live add/remove/reorder plus LTR/RTL changes are reconciled. Standalone
siblings are never guessed into a run. `--lr-radio-button-gap` (default `var(--lr-space-xs)`) controls the
spacing between the start/prefix wrapper, label, and end/suffix wrapper in both `<lr-radio-button>`
and `<lr-radio appearance="button">` without changing the shared spacing token used elsewhere.
Button paint states can be rethemed without changing shared tokens:
`--lr-radio-button-bg` (default `var(--lr-color-surface-raised)`) / `--lr-radio-button-border-color`
(default `var(--lr-color-border)`) paint the unchecked resting button;
`--lr-radio-button-hover-bg` / `--lr-radio-button-hover-border-color` and
`--lr-radio-button-active-bg` / `--lr-radio-button-active-border-color` control the unchecked
pointer states; `--lr-radio-button-checked-bg`, `--lr-radio-button-checked-border-color`, and
`--lr-radio-button-checked-color` control checked rest; and the corresponding
`--lr-radio-button-checked-hover-bg`, `--lr-radio-button-checked-hover-border-color`,
`--lr-radio-button-checked-active-bg`, and `--lr-radio-button-checked-active-border-color` hooks
control checked pointer states. `--lr-radio-invalid-border-color` (default `var(--lr-color-danger)`)
is the button border while it matches `:state(user-invalid)`. The inherited `--lr-radio-bg`,
`--lr-radio-border-color`, `--lr-radio-hover-border-color`,
`--lr-radio-active-border-color`, and `--lr-radio-active-ring-color` remain visible in generated
metadata but apply only to the base radio's circular chrome. So do `lr-radio`'s label tokens,
`--lr-radio-label-font-size` and `--lr-radio-label-color`: this tag's label inherits the button's
size-tier font size and text colour, so restyle it through `::part(label)`. All fallbacks preserve
the existing brand, on-brand, quiet, and color-mix treatments.

Because this is a subclass, the manifest also lists `lr-radio`'s own `circle` and `dot` parts and
its `--lr-radio-circle-size`, `--lr-radio-dot-size`, `--lr-radio-label-indent`,
`--lr-radio-checked-border-color` and `--lr-radio-checked-dot-color` custom properties. **This
element renders none of those** — it draws a button, not a circle and dot — so styling them here has
no effect. The same is true of the inherited `checked-icon` and `control--checked` parts and the
`--checked-icon-color` / `--checked-icon-scale` aliases. They are inherited declarations, not
rendered button surface. `--lr-radio-radius` is the exception, and
the only one of the set worth setting on this tag.

```html
<lr-radio-group name="view" label="View" orientation="horizontal">
  <lr-radio-button value="day" checked>Day</lr-radio-button>
  <lr-radio-button value="week">Week</lr-radio-button>
</lr-radio-group>
```

---

## `lr-otp-input`

Under a coarse pointer the editable text is floored at `--lr-form-control-touch-font-size-min`
(default `16px`; `0px` opts out) so mobile Safari does not zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A form-associated one-time-code field: several character segments that together hold one value.
Mirrors `wa-otp-input`.

Host `aria-describedby` references resolve onto the native control input before its local error and
hint guidance. The relationship tracks missing IDs, target replacement, removal/reinsertion,
reconnect, and document adoption. The decorative code segments do not receive a second copy of the
descriptions.

Changing own `disabled` from true to false in the same task that disables an ancestor fieldset keeps
the native editing control effectively disabled. The enabled first-legend exception and explicit
own-disabled state retain their native meaning; validity and form submission follow the effective
disabled state.

A whitespace-only host name falls back to the visible label or the localized verification-code
name. An empty host name preserves an existing visible-label association.

The segments are **presentational**. A single real `<input>` sits transparently across them and owns
focus, selection and the value. A native edit reveals the active segment when the row scrolls.
The input remains the native integration point for SMS autofill
(`autocomplete` defaults to `one-time-code`), IME composition and mobile keyboards, and keeps the
control to one tab stop rather than one per character. Fixed-cell keyboard and paste handlers map
those native editing intents into the visual cells without exposing one input per character.

Every live-value path — typing, paste, autofill, a `value` assignment, pristine default propagation,
form reset, browser state restoration, or a narrowing `type` change — funnels through one sanitizer,
so none of them can produce a value another could not. Characters the current `type` rejects are
dropped silently: pasting or assigning `"ABC-123"` to a numeric field yields `123`. Programmatic,
reset, and restoration paths remain event-silent and preserve native dirty/default-value semantics.
Re-sanitizing for a changed `length`, `type`, `case` or `format` is not a value write either: a
pristine field keeps following later `defaultValue` changes.

Public `--lr-otp-input-*` theme inputs stay undeclared on the host, so an ancestor theme wrapper
can override appearance fallbacks; a value set directly on the element still wins.

**Properties:** `label`, `hint`, `errorText` (`error-text`);
`appearance: 'outlined' | 'filled' | 'filled-outlined' | 'contained' = 'outlined'` (reflected) —
does not implement the shared vocabulary's `accent`/`plain` tiers; an unsupported value, including
a raw attribute/property write outside this type, clamps to the `'outlined'` default;
`autofocus: boolean = false`; `autosubmit: boolean = false` (reflected);
`size: LyraSize = 'm'` (reflected after an explicit property/attribute write, accepting
`2xs`/`xs`/`s`/`m`/`l`/`xl` and the shared aliases). While unset, its generic font/radius/height
slots inherit a containing control's size context; standalone font and radius rendering falls back
to `m`. Explicitly writing even the same-default `m` pins the `m` mapping, and removing the
attribute restores contextual inheritance;
`length: number = 6` (reflected); `format: string = ''` — `#` marks a segment and any
other character becomes a literal separator (`format="###-###"`), overriding `length`. Only the
first 4,096 UTF-16 code units are parsed;
`type: 'numeric' | 'alpha' | 'alphanumeric' = 'numeric'` (reflected, also drives `inputmode`);
`case: 'preserve' | 'upper' | 'lower' = 'preserve'` (reflected); `mask: boolean = false` masks entered
characters, while `withMask: boolean = false` (`with-mask`) independently paints the mask glyph in
empty segments. With only `with-mask`, entered characters remain visible; with both properties,
filled and empty segments paint the glyph. Both are display-only, so `value` and screen-reader text
are unaffected. `readonly: boolean = false`; `autocomplete: string = 'one-time-code'`; plus the shared
form-associated surface (`name`, `value`, `defaultValue`, `customError` (`custom-error`), `disabled`,
`required`, `form`, `validity`, `validationMessage`, `willValidate`, `getForm()`, `checkValidity()`,
`reportValidity()`, and `setCustomValidity()`).

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected) — `'hidden'` removes the label visually while it stays the accessible name; hint, error and required semantics are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

**Methods:** `focus()`, `blur()`, `click()`, `select()`,
`setSelectionRange(start, end, direction?)`, `setRangeText(replacement, start?, end?, selectMode?)`,
`clear()`, `resetValidity()`, and `formStateRestoreCallback(state, reason)`. `clear()` empties a
nonempty code with `input`, `change`, then `lr-clear` and leaves focus where it is; it is a no-op
while blank, disabled, or readonly. `resetValidity()` clears only
a consumer-supplied custom error and recomputes the intrinsic required/completeness constraints.
The browser restoration callback sanitizes string state and restores unsupported state shapes as
the empty value. `select()` selects the real compact-string value; typing replaces its selected
occupied cells at the first selected cell, while Backspace/Delete clears them in one edit.
`setRangeText()` bounds both the current native value and replacement before applying a
programmatic compact-string edit through the same character, case, and length sanitizer as every
other value path, synchronizes the visual cells, submitted value, and validity, and emits no
user-input event. When sanitizing removes a replacement character, the
returned selection offsets are remapped onto the accepted compact string.

**Read-only:** `input: HTMLInputElement | null` exposes the real native input and
`validationTarget: HTMLInputElement | null` exposes the same element as the native validation-UI
anchor. Both are `null` before the component connects and renders. `effectiveLength: number`
reports how many segments are actually rendered: a valid
`format`'s `#` count, else `length`, clamped to 1–32. A nonempty format whose bounded
4,096-code-unit prefix contains no `#` is treated as unset, so `length` supplies the segments and
no literal-only row renders. Literal runs are
coalesced into one separator cell; output is still bounded to 32 segments. Value sanitization
likewise inspects at most the first 4,096 UTF-16 code units and stops earlier as soon as the
effective length is filled. This is the number `value` is truncated to and the field is validated
against, so read it instead of re-deriving it from `length`.

**Selection facade:** `selectionStart`, `selectionEnd`, and `selectionDirection` forward native
compact-string getters and setters; each reads `null` before the input renders, and pre-render
writes and range-method calls are safe no-ops. Native selection, Home/End, click/pointer caret, and
host facade changes all move the fixed-cell keyboard target, so printable, Delete, and Backspace
edit the cell at the live compact caret rather than a stale internal index.

**Events:** native `InputEvent` `input` (including editing payload), native `Event` `change`,
their typed aliases `lr-input` and `lr-change` (`detail: { value }`), and
`lr-clear` (no detail) after `clear()`'s `input`/`change` — editing the field empty with
Backspace/Delete or typing never emits it. Fixed-cell and native-input edits (autofill, mobile
keyboards) emit `input` immediately and one `change` when the field settles on blur or Enter.
Disabling the field or its fieldset drops an edit that has not settled, without a `change`. The
platform's own blur-time `change` after an Enter commit is not repeated. Native input is refused
while disabled (including a same-task fieldset cascade) or `readonly`. Pasting the code already
entered emits nothing. Intermediate IME
composition events stay on the real input without sanitizing or committing; the final
non-composing input commits and relays once. `lr-complete` (`detail: { value }`) fires only on an
incomplete-to-complete transition, so replacing a filled cell does not complete again. It always
bubbles, composes, and is cancelable. With `autosubmit`, the component submits its owning form
after the event unless a listener calls `preventDefault()`. That submission is deferred one task,
so a listener that decides asynchronously (`await`-ing a check before letting the form go) can
still veto it; it then follows exactly the implicit-submission rules of Enter-to-submit: it
goes through the form's default (first) submit button, so `SubmitEvent.submitter` and the button's
own `name`/`value` reach the submission; it submits nothing while that button is disabled; and a
form without any submit button is submitted only when it holds no other field that blocks implicit
submission. The real input's native
`focus` and `blur` are re-dispatched from the host as bubbling, composed events since the originals
do not cross the shadow boundary. Replacing the live or default code, resetting/restoring the form state, or disconnecting
the component before the deferred task runs retires that completion's submission; a task for code
A can never submit a later full code B. The deferred task also checks effective disabled state
(including an ancestor fieldset) and `readonly`; either state suppresses that submission. Restoring
editability afterward does not replay it, but a fresh incomplete-to-complete edit can submit again.
`lr-invalid` (no detail) fires when a validity check finds the one-time-code input invalid.
Programmatic value/default/reset/state-restoration writes do not emit `input`, `change`, or
`lr-complete`.

**Keyboard and paste:** Left/Right move through visually adjacent fixed cells, with the index delta
mirrored in RTL; Shift+Left/Right are left to the native input, extending its selection. Backspace clears the current cell and moves back; Delete clears it in place.
Neither operation shifts later characters. Typing replaces the active cell and advances. A
nonempty native selection maps its compact-string offsets back to occupied visual cells: typing
replaces the selection at its first cell, while either deletion key clears every selected cell.
A bare Enter flushes a pending `change` and requests exactly one submission from the owning form,
through the shared Enter-to-submit gate above — so a modifier-held Enter, an Enter that commits an
IME candidate, an already-vetoed keydown, and a `readonly` field all leave the form alone, and the
keystroke itself is never cancelled. Pasting
fills accepted characters from the first cell in one input operation. The public and submitted
`value` concatenates occupied cells; a middle hole is a visual editing state and is not encoded in
that string.

**Slots:** `label`, `hint`, and `error` render after the matching `label`/`hint`/`errorText` text,
so both show when both are supplied — the rule every sibling field follows. `withLabel` and
`withHint` (`with-label`/`with-hint`) are SSR presence hints for slotted label/hint content.

**CSS parts:** `base` / `form-control` (aliases on the outer wrapper), `label` /
`form-control-label` (aliases on the label), `field` / `segments` (aliases on the segment wrapper),
`control` (the real, transparent input), `segment`, `separator` / `segment-literal` (aliases on
separators), `hint`, and `error`. A populated required label paints the shared required marker —
the same `::after` rule and the same three properties every other labelled control uses (see "The
required-field marker" above), not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here too.
`segment` carries `active`, `masked`, `placeholder-mask`, and `invalid` as additional part tokens.

**Themeable custom properties:** `--lr-otp-input-placeholder-color` styles empty mask glyphs
and defaults to `--lr-color-text-quiet`. `--mask-char` (mapped mask-glyph alias, defaulting to the retained
`--lr-otp-input-mask-char`; the value must be a _quoted_ CSS string), `--segment-border-radius`
(default `var(--lr-form-control-radius, var(--lr-radius))`), `--segment-gap` (default
`var(--lr-space-xs)`, ignored by `contained`), and `--segment-size` (default `2.5em` at standalone
`size="m"`), which is the exact inline and block size of each non-shrinking cell. The segment row,
rather than each cell, carries the shared minimum target floor and becomes horizontally scrollable
when the allocated inline size is too small; label, hint, and error copy wrap within that allocation.
The exact-320px RTL story covers an eight-cell row and an unbroken localized label while retaining
horizontal reachability for every cell.
The internal role token `--lr-otp-input-segment-size` supplies that `2.5em` default and can be
retuned through `--lr-theme-otp-input-segment-size` when the `--segment-size` override is absent.
Like `--lr-icon-button-size`, `--lr-otp-input-segment-size` is element-scoped: the shared token
layer re-declares it on every `lr-*` host, so a rule that sets it on an ancestor wrapper is reset at
the first intervening `lr-*` component and never reaches a nested `<lr-otp-input>`. Set it directly
on the element, or set `--lr-theme-otp-input-segment-size` on an ancestor to resize every OTP input
in the subtree at once — the retained per-cell hooks below are not re-declared anywhere in the
shared layer and inherit normally.

The retained per-cell hooks are `--lr-otp-input-segment-fill` (default `var(--lr-color-surface)`),
`--lr-otp-input-segment-border-color` (default `var(--lr-color-border)`), and
`--lr-otp-input-segment-radius` (defaulting through `--segment-border-radius` to the shared
form-control radius). `filled` uses the raised-surface fill with a transparent cell border;
`filled-outlined` adds the shared border; `outlined` uses the surface fill and shared border, like
every sibling field.
`contained` makes individual cells transparent, borderless, square segments inside the single
raised, bordered row whose radius remains controlled by `--segment-border-radius`.
Active and invalid states are independently themeable through
`--lr-otp-input-active-border-color`, `--lr-otp-input-active-ring-color`, and
`--lr-otp-input-invalid-border-color`, with the shared focus color and the shared invalid border
(`--lr-form-control-invalid-border-color`, then `--lr-color-danger`) as fallbacks. The focused
segment of an invalid field keeps its active border. Under `contained`, the invalid border paints
the single row (and the row's hover step pauses) instead of edging each cell.

`--lr-otp-input-hover-border-color` (default `var(--lr-color-brand)`) is the border of a hovered segment that is neither active nor invalid; under `contained` it steps the single row border instead.

**CSS custom states:** `blank` (the empty-value state every other Lyra text and date control
publishes), `--blank` (the same, kept for compatibility), `--filled`, `disabled`, and `readonly`,
plus the shared form-associated validity states. The host carries `data-invalid` while it is invalid
after interaction. `--lr-otp-input-invalid-border-color` takes precedence over
`--lr-form-control-invalid-border-color`. With both unset, the segment border is `--lr-color-danger`.

**Validation:** a partially-entered code reports `tooShort` with the localized `otpInputIncomplete`
message; `required` and empty reports `valueMissing`. Intrinsic invalid segment styling and the
internal input's intrinsic `aria-invalid` state wait until the user types, blurs, or reports
validity. Explicit `errorText` or `error`-slot chrome renders immediately, is referenced by
`aria-describedby`, and makes the internal input `aria-invalid="true"` immediately, matching the
other Lyra form controls. `readonly` suspends intrinsic required/completeness validity while the
control cannot be edited and restores the current intrinsic result when editing is enabled again.

```html
<lr-otp-input
  label="Verification code"
  required
  error-text="Enter the code we sent you."
></lr-otp-input>
<lr-otp-input
  label="License key"
  type="alphanumeric"
  case="upper"
  format="####-####-####"
></lr-otp-input>
<form>
  <lr-otp-input
    name="code"
    label="PIN"
    length="4"
    appearance="contained"
    autosubmit
  ></lr-otp-input>
</form>
```

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

---

<a id="radio-group-controls"></a>

## `lr-radio-group`

`label-placement="start"` (default `top`) puts the label in an inline-start column, shared with the other fields (see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement)); the toolbar slot then follows the options on its own row, aligned under them.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The default label size follows `--lr-form-control-font-size`.

Place supplementary controls in `slot="toolbar"` between the group label and its options.
The `toolbar` CSS part styles the wrapper. Toolbar controls are independent of option selection.
Set `labelDisplay` to `hidden` (or `label-display="hidden"`) to visually hide the group label while preserving its accessible name.

A labeled, keyboard-navigable group of `lr-radio` controls. Home/End and all four arrow keys move
focus and select the next enabled radio, whatever the orientation: Down/Right select the next
option and Up/Left the previous one. Left/Right mirror under RTL, and disabled options are skipped.
A descendant can cancel navigation by calling `preventDefault()` on the keydown event.

For an exactly-one choice in button chrome (text alignment, view mode), prefer this group with
`lr-radio-button` over `lr-toggle-group`: `role="radio"` conveys exclusivity and position, which
`aria-pressed` cannot. A choice the user may clear belongs on `lr-toggle-group selection-mode="single"`.

Host `aria-describedby` references resolve onto the internal `role="radiogroup"` before its local
hint/error guidance. References track unresolved IDs, target replacement/removal/reinsertion,
reconnect, and document adoption. Group descriptions remain on the group; child radios can carry
their own separately authored descriptions.

The error precedes the hint in the rendered control and in its accessible description.
An individually disabled radio keeps its checked value and is omitted from form submission.

**Properties:** `label`, `hint`, `helpText` (`help-text`, Shoelace alias), `errorText`
(`error-text`), `name` (empty by default, with the empty attribute omitted), live `value`, reflected
`defaultValue` (attribute `value`; Shoelace's `default-value` is also accepted), `customError`
(`custom-error`), `required`, `disabled`, `orientation: 'vertical' | 'horizontal' = 'vertical'`,
`withLabel`/`withHint` (`with-label`/`with-hint` SSR presence hints), `aria-label` (through
`accessibleLabel`; attribute presence wins, including `aria-label=""`, and suppresses the
visible-label `aria-labelledby` fallback), and `size: LyraSize = 'm'` (reflected) — the size of the
group's **own** chrome, on the shared ladder and accepting both `2xs`/`xs`/`s`/`m`/`l`/`xl` and
`small`/`medium`/`large`. It scales the group's label type size and the gaps around and between its
options off the same values the controls themselves use, and projects that tier to every owned
`<lr-radio>`/`<lr-radio-button>` child (including children added later). Group size and name are
authoritative through each option's `effectiveSize`/`effectiveName`, but never rewrite the child's
authored public properties or attributes; late child writes are restored immediately on removal or
reparenting. An unsupported `orientation`, `size`, `label-display` or `label-placement` value, and a
removed attribute, resolve to `vertical`, `m`, `visible` and `top`.

`value = null` (or `undefined`) clears the selection; `''` is a value like any other and selects an
`<lr-radio value="">`, now or once one arrives. An authored `value=""` attribute is an empty-string
reset default that `form.reset()` restores; a `defaultValue = ''` property write without that
attribute means no default. The Shoelace `default-value` attribute is applied synchronously on
upgrade, so `value`, `defaultValue` and `FormData` read it immediately.

When the focused radio is removed, disabled, hidden or inerted, focus moves to the group's current
tab stop instead of falling to the document body; focus the user already moved elsewhere is left
alone.

When renaming `<sl-radio-group>` manually, set `name="option"` if the old markup relied on
Shoelace's implicit form-data key. Lyra deliberately defaults `name` to empty; the bundled migration
codemod inserts the compatibility value automatically.

The group is the sole aggregate form-associated owner. A selected radio, including one with an empty string value, contributes one
`name=value` entry; owned radios suppress their own entries and validity while a standalone radio
continues to participate independently. `form`, `getForm()`, `labels`, native validity, external
form ownership, fieldset disablement, reset, and session restoration all live on the group.
`value` is non-reflecting live state; `defaultValue`/the `value` attribute is the current reset
default and cannot overwrite a dirty selection. Reset restores that current default, and session
restore selects the stored value silently even when it arrives before the radio children.
`checkValidity()` and `reportValidity()` first reconcile the current children, so a radio removed in
the same task is already reflected in the answer. A disabled group's `reportValidity()` does not mark
it interacted, so re-enabling it does not open in `:state(user-invalid)`.
A required but pristine group keeps `aria-invalid="false"` on its internal radiogroup; the value
error is projected only after interaction (a selection, or focus leaving the group) or a native
validity check (`reportValidity()`, or form-level validation), while explicit error chrome is
immediate. While the group matches `:state(user-invalid)` the option collection is outlined with
`--lr-radio-group-invalid-border-color` (default `var(--lr-color-danger)`), and a disabled group dims its
label, hint and error to `--lr-opacity-disabled` like `lr-checkbox-group`. A disabled group (own or
fieldset) is barred from validation, so it exposes `aria-invalid="false"` unless `errorText` or the
`error` slot supplies explicit error chrome.

**Events:** per owned selection — including keyboard activation — the group emits, in order,
a bubbling/composed `Event` named `input`, `lr-input`, a bubbling/composed `Event` named
`change`, then exactly one group-owned `lr-change`. The two native events carry no detail (read
`event.target.value`);
both prefixed aliases carry `{ value, option, radio }`. The committed `lr-change` also includes the previous group value in `previousValue`. `option` and its retained `radio` alias
reference the same acted-on child. The selected child does not emit its standalone
value events. Every activation of an available radio — click, Space, or an arrow/Home/End key,
including one on the already-selected option — also emits `lr-activate` (`{ value, option, radio }`) after
those events. Before a user activation moves the selection, the group dispatches the cancelable
`lr-change-request` (`{ value, previousValue, option, radio }`, while `value` still
holds the current selection), like the request events of `lr-checkbox-group` and
`lr-toggle-group`: `preventDefault()` keeps the current selection and fires no value events, and a
listener that resolves the request by assigning `value` (or a radio's `checked`) suppresses the
built-in commit, as does one that changes the acted-on radio's `value` (the approved proposal no
longer matches what would commit) or removes the group or moves it to another document. A refused or redirected request emits no `lr-activate`, and an arrow key it refused
leaves focus on the radio it started from, as in `lr-segmented` and `lr-tab-group`. `lr-invalid` (no detail) is the group's
cancelable alias of a failed validity check; `preventDefault()` also cancels the native `invalid`
event behind it.

```js
group.addEventListener('lr-change-request', (event) => {
  if (event.detail.value === 'enterprise' && !confirm('Switch plan?')) event.preventDefault();
});
```
 Ownership is resolved synchronously, so immediate removal restores standalone
behavior and immediate reparenting routes the event to the new group without waiting for a
mutation-observer turn. `lr-invalid` (no detail) is group-owned and fires when the group's validity
check fails; a consumer listening above the group does not receive a second prefixed alias from the
child validity owner.

**Slots:** default radios, `label`, `toolbar` (supplementary controls, independent of selection),
`hint`, `help-text` (Shoelace hint alias), `error`.

**CSS parts:** `base`, `form-control`, `label` / `form-control-label`, `toolbar`, `radios` /
`form-control-input` / `button-group` / `button-group__base`, `hint` /
`form-control-help-text`, and `error`.

**The required marker.** `required` with a non-empty group `label` paints the library's shared
marker on the `form-control-label` node — the one `::after` rule described under "The
required-field marker" above, not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. It marks the **group**, not the individual radios: an owned
`<lr-radio>` has no label box of its own and paints nothing. With no group label text the node is
hidden and no glyph is painted.

**Themeable custom properties:** `--lr-radio-group-row-gap` (default
`calc(var(--lr-form-control-height) * 0.1)`) — the vertical gap between the group's label, its
options and its messages, scaled by `size` through the shared control ladder —
`--lr-radio-group-option-gap` (default `calc(var(--lr-form-control-height) * 0.2)`), the gap
between adjacent options (the same split as `lr-checkbox-group`), and
`--lr-radio-group-invalid-border-color` (default `var(--lr-color-danger)`, through the shared
`--lr-form-control-invalid-border-color` when that is set), the border around the options while the
group is `:state(user-invalid)`.

**Methods:** `setCustomValidity(message = '')` sets or clears a group-level consumer error. A
non-empty message raises `customError` and blocks submission; `setCustomValidity('')` and
`resetValidity()` restore the group's computed validity, including `valueMissing` when a required
group has no selected radio. `focus()` moves focus to the selected (or first enabled) radio;
`blur()` releases whichever owned radio currently contains deep focus, and `click()` mirrors
`focus()` by activating the selected/first enabled radio. All three are inert under direct or
fieldset disablement, so the group behaves like one native control.

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column, sized by `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap` and `--lr-form-control-label-collapse-inline-size`; every form-control label also reads `--lr-form-control-label-line-height` (default `inherit`). See [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-checkbox-group`

`label-placement="start"` (default `top`) puts the legend in an inline-start column, shared with the other fields (see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement)); the toolbar slot then follows the options. Wrapped options take separate gaps: `--lr-checkbox-group-option-row-gap` (between rows) and `--lr-checkbox-group-option-column-gap` (between options in a row), each defaulting to `--lr-checkbox-group-option-gap` (and `--gap`), so unset renders as before.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The default label size follows `--lr-form-control-font-size`.

Place supplementary controls in `slot="toolbar"` between the group label and its options.
The `toolbar` CSS part styles the wrapper. Toolbar controls are independent of option selection.
Set `labelDisplay` to `hidden` (or `label-display="hidden"`) to visually hide the group label while preserving its accessible name.

Long group labels, hints, errors, and horizontal option labels wrap within the host in both logical
directions. The `Narrow RTL long options (320px)` story is the adversarial baseline; checkbox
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
**Refusing a toggle.** `lr-checkbox-group-toggle-request` is cancelable and fires *before* the owned
option flips. `detail: { value: string[], previousValue: string[], option: LyraCheckbox }` carries
the group value that **would** result, the value as it stands, and the checkbox the user acted on.
`preventDefault()` keeps the current state, so the option never flips at all rather than flipping
and snapping back — which is what lets a host refuse "uncheck the last remaining option"
(`detail.value.length === 0`) with no flicker — and no `input`/`change`/`lr-change` follows.
Assigning the group's `value` from a listener resolves the request the same way, and a listener
that disables, detaches or adopts the group, or moves, disables or removes the option, cancels it.
A form reset of the group also returns every owned option to its pristine, un-interacted state,
even one owned by another form. The owned
checkbox's own `lr-checkbox-toggle-request` is consumed at the group boundary and republished under
this name, so an ancestor never receives two veto points for one interaction. The detail is a
detached, frozen snapshot; `option` is kept by identity. `LyraCheckboxGroupToggleRequestDetail` is
its exported interface — see **Exported TypeScript contracts** below for the full signature.
**Methods:** `getForm()` returns the group's owning form, including an external owner selected by
`form`. `setCustomValidity(message)` sets or clears a consumer-supplied error ("that
combination of topics is not available"): a non-empty message raises `customError` and blocks
submission, `''` restores the group's own computed validity so a required group with nothing checked
goes back to `valueMissing`. It survives every child toggle, slot change and form reset.
Session restore uses a `FormData` state containing the repeated selected strings; it is independent
of the control's current `name`, preserves duplicate-value cardinality, waits for early-arriving
option children, and falls back to an empty selection for malformed state. Restoration is silent.
`focus()` targets the first enabled checkbox, `blur()` releases whichever owned checkbox contains
focus, and `click()` activates (toggles) the first enabled checkbox. Native validity UI anchors to
that checkbox's focusable semantic owner. A required group also leases a localized visually-hidden
aggregate requiredness description onto its fieldset without replacing hint/error IDs; it does not
incorrectly mark every child checkbox required.
The fieldset exposes explicit stateful `aria-invalid`: visible property/slotted error chrome makes
it `"true"` immediately; otherwise only interacted intrinsic/custom invalidity does so, and the
valid/pristine state is explicitly `"false"`.
**CSS parts:** `form-control`, `form-control-label`, `toolbar`, `options` / `form-control-input`, `hint`,
`error`.
**Disabled chrome.** A disabled group — its own `disabled` or an ancestor `<fieldset disabled>` —
dims `form-control-label`, `hint` and `error` to `--lr-opacity-disabled`. The dimming is keyed off
the UA-computed `:disabled` state (so the fieldset cascade reaches it) and is deliberately applied
to those three parts rather than the host: each owned `<lr-checkbox>` already dims itself, and a
host-level opacity would compound with it.
**The required marker.** `required` with a non-empty group `label` paints the library's shared
marker on `[part="form-control-label"]` — here the `<legend>` of the group's fieldset. It is the
one `::after` rule described under "The required-field marker" above, not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`. It
marks the **group**, not the individual checkboxes: an owned `<lr-checkbox>` has no label box of
its own and paints nothing. With no group label text the legend is hidden and no glyph is painted. Also `form-control-help-text` (an alias for the `hint` container).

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

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column, sized by `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap` and `--lr-form-control-label-collapse-inline-size`; every form-control label also reads `--lr-form-control-label-line-height` (default `inherit`). See [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-token-input`

The field uses `--lr-form-control-padding-block` for the space above and below each row of tokens.

The draft field and inline token editor use native first-strong text direction when populated. An empty field inherits direction. Explicit host `dir="ltr"` or `dir="rtl"` overrides value-based direction. Labels and controls follow the surrounding layout.

Under a coarse pointer the editable text is floored at `--lr-form-control-touch-font-size-min`
(default `16px`; `0px` opts out) so mobile Safari does not zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

An editable form-associated token list. Enter, comma, Tab, or blur commits a token; Tab is not
prevented, so focus still advances normally. Backspace removes the last token. `value` is a
readonly owned `readonly string[]` snapshot and repeated values are submitted under `name`; mutate
a new array and reassign it to change the list.
String values and defaults use the delimiter supplied in the same update, regardless of binding
or attribute order. Already committed token arrays keep their contents when the delimiter changes.

Composing keyboard events (`isComposing` or legacy key code 229) remain with the native draft or
inline editor without adding/removing tokens, committing an edit or closing the editor. Normal
Enter, delimiter, Tab, Backspace and Escape behavior is unchanged after composition.

Host `aria-describedby` references resolve in the host's root and precede local hint/error guidance
on the native draft input. Live source replacement, removal, reinsertion, host reconnection and
document adoption update the relationship. Removing `label`, `hint` or `error-text` safely removes
that copy while preserving native attribute-removal property readback, including `null`; explicit
empty and later replacement strings remain supported.

Editable token labels vertically center their text within the existing pointer target while
retaining narrow-content ellipsis, wrapping and alignment with the remove action. The ordinary
noneditable token layout remains the default. Reassigning the same committed token sequence
preserves the inline editor, its draft, and its focus. A changed sequence ends the edit.

`appearance: LyraAppearance = 'outlined'` (reflected) — `'outlined'`, `'filled-outlined'`, `'filled'`,
`'plain'` or `'accent'`, painting the token row exactly like `lr-input`'s `appearance`. The
property and the attribute are equivalent: `el.appearance = 'filled'` repaints the token row.

**Properties:** live, non-reflecting `value`, reflected `defaultValue` (attribute `value`, encoded
as a JSON string array. A plain-text attribute such as `value="a, b"` uses the same delimiter
and comma fallback as a string assignment. A JSON array preserves each string as one token),
`customError` (`custom-error`), `label`, `hint`, `errorText`
(`error-text`), `withLabel`/`withHint` (`with-label`/`with-hint`, default `false` — server-rendering
hints that reserve the label and hint rows before slotted content is observed; an empty reserved
label never replaces the fallback accessible name), `placeholder`, `name` (`null` removes it),
`required`, `disabled`,
`readonly: boolean = false` (reflected — forwards native read-only behavior to the draft input and
the inline token editor, and blocks adding, removing or editing a token while leaving the draft
input, tokens and remove buttons focusable and the current value submitted with the form, mirroring
`lr-input`'s `readonly`),
`accessibleLabel` (attribute `aria-label` — forwarded to the input wrapper
and draft text input. Whitespace alone falls back to the visible label, placeholder, or localized name. `aria-label=""` remains an explicit empty
override and suppresses visible-label linkage), `spellcheck: boolean = true`, `autocapitalize: string = ''`, and `autocorrect` (read: `boolean = true`; write: `boolean | string`, attribute values
`on`/`off`) — all three native text-entry hints are forwarded to both the draft input and the inline
token editor. The former camel-case `autoCorrect` property is removed; use the native-shaped
lowercase IDL. `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' = 'm'` (reflected —
same scale as `lr-input`'s `size`, scaling the input-wrapper's row height and text size across six
tiers, and both `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large` are accepted; the remove
button retains the shared `--lr-icon-button-size` minimum hit area across all sizes), `pill`
(reflected, default `false` —
rounds the token row's and chips' corners by changing their private radius defaults to
`--lr-radius-pill`; an inherited or direct `--lr-token-input-radius` (row) or
`--lr-token-input-token-radius` (chips) value remains authoritative),
`allowDuplicates`
(`allow-duplicates`, not reflected, default `false`), `editable` (reflected, default `false` — see below), and
`delimiter: string | null` (default `','` — see below).
`maxTokensVisible: number = 200` (attribute `max-tokens-visible`) limits the number of mounted
tokens. Omitting or removing the attribute, or supplying a negative or non-finite limit, uses the
200-token window, and a fractional limit truncates; set `max-tokens-visible="0"` to keep mounting
every token.
The `previous-page` and `next-page` buttons page through the tokens, including in a read-only
field. The `token-overflow` part shows how many tokens are outside the current window. The value
array and form submission always include every token.
The native text hints `autocomplete`, `inputmode` (`inputMode`; the lowercase `inputmode` property
is an alias), and `enterkeyhint` (`enterKeyHint`, likewise aliased) go to both the draft input and the inline token editor. Empty values leave the
optional native attributes unset. The default accessible name is localized as "Tokens" when the
field has no label, accessible-name override, or nonblank placeholder.

`resetValidity()` clears a `setCustomValidity()` message and recomputes the token constraints (a
`required` list with no tokens stays `valueMissing`). The static `validators` getter returns the
intrinsic validator catalog, reporting the current `required`/`min-tags`/`max-tags` validity under the
native `ValidityState` keys.

More properties: `withClear` (attribute `with-clear`, default `false`): Shows a button that removes
every token while there is at least one and the control is neither disabled nor readonly. Same as
`clearable`.

**Slots:** `label`, `hint`, `error`, `start` (adornment before the tokens), `end` (adornment after
the draft input) — both wrapped in a `hidden`-toggling span, mirroring `lr-combobox`'s identical
`start`/`end` — and `clear-icon` (replaces the clear button's glyph).
**Events:** native `InputEvent` `input`, `lr-input`, native `Event` `change`, then `lr-change` for
each list mutation; native events have no detail and both aliases carry a frozen
`{ value: readonly string[], previousValue: readonly string[] }` snapshot.
Native `FocusEvent` `focus`/`blur` are relayed once from the draft and inline editor, preserving
`relatedTarget`. `lr-token-add-request`
(`detail: { value, values }`, where `value` is the final added token and `values` is the frozen,
readonly, complete ordered and deduplicated set of tokens added by that commit — cancelable;
`preventDefault()` keeps the tokens out of `value` and leaves the typed draft text in the input
unchanged so the user can correct it, rather than clearing it),
`lr-token-remove-request`
(`detail: { value, index }` — cancelable; `preventDefault()` keeps the token in `value`
unchanged), and `lr-token-edit-request`
(`detail: { value, previousValue, index }` — an existing token is about to be edited in place —
cancelable; `preventDefault()` keeps the token in `value` unchanged and leaves the inline editor
open with the user's edited text intact, rather than closing and discarding it).
All three mutators share one veto contract.
`lr-create` (`detail: { inputValue }` — cancelable) fires once per typed or pasted candidate
before the batch-level `lr-token-add-request`; `preventDefault()` drops that one token, and when
every candidate is rejected the draft text stays in the input. `lr-clear` (`detail: null`) fires
after `input`/`change` when the clear button removed the tokens; each removal is first proposed
through `lr-token-remove-request`, so a vetoed token stays.
`lr-invalid` (`detail: null`) is emitted once as a bubbling/composed, cancelable alias when native
validity fails. Calling `preventDefault()` also cancels the native `invalid` event and suppresses
the browser’s validation bubble.
**CSS parts:** `form-control`, `form-control-label`, `input-wrapper`, `token`, `token-label` (the
token's text, doubling as the roving-focus edit trigger — rendered only while `editable`),
`token-editor` (the inline text field that replaces a token's text while it is open for editing —
rendered only while `editable` and only for the token being edited), `remove` (the
per-token remove button, floored at the shared `--lr-icon-button-size` tap size around a compact
glyph), `token-overflow` (the localized count of unmounted tokens), `input`, `start`, `end`, `hint`,
`error`, `clear-button`, `previous-page`, and `next-page`. `focus()`, `click()`, and `select()`
forward to the internal draft text input; `blur()` releases whichever internal surface holds focus. `selectionStart`, `selectionEnd`, and `selectionDirection` are readable/
writable native-selection passthroughs; `setSelectionRange(start, end, direction?)` and
`setRangeText(replacement, start?, end?, selectMode?)` expose the matching native methods.
`setRangeText()` synchronizes the pending draft without emitting `input`/`change`, so the next
delimiter, Enter, or blur commit consumes the edited text. `getForm()` returns the browser-resolved
owning form. `setCustomValidity(message)` carries a
rejection no client-side constraint can express
("that tag is reserved"): a non-empty message raises `customError` and blocks submission, `''`
restores the control's own computed validity so a `required` control with no tokens goes back to
`valueMissing`. It survives every token add, removal and edit, and a `form.reset()`. While the
control is disabled or `readonly` it is barred from validation: a retained custom error does not
set `aria-invalid`, and `reportValidity()` does not count as interaction.

`defaultValue` is the current reset target. A live `value` write marks the token list dirty, so a
later default/attribute mutation does not overwrite it; `form.reset()` restores the latest default
and makes the value pristine again. Session restoration uses repeated entries in a `FormData`
state, is independent of the current `name`, accepts early delivery, rejects malformed/file state
to an empty list, and emits no user events.

**`editable` — editing a token in place.** Off by default, in which case the token row renders
exactly as it does without the feature and stays non-focusable. Turn it on and each token becomes a
roving tab stop (one Tab stop for the whole row): click, Enter, Space, or F2 opens an inline
editor on that token; ArrowLeft/ArrowRight move between tokens (swapped under RTL, since they mean
previous/next _visually_), Home/End jump to the first/last. Inside the editor, Enter commits and
returns focus to the token, Escape cancels (and is consumed rather than left to bubble, so an
enclosing dialog or popover does not also close), and blurring commits _without_ pulling focus
back — a blur means the user already aimed focus elsewhere. Pressing a remove button keeps the
editor focused so the click lands; the removal closes the editor and discards its draft. Opening a
second editor commits the first. A changed inline edit commits and emits
its native/alias input-change sequence before the public native/alias blur sequence. Both the draft
and inline editor relay one native bubbling/composed host `focus` or `blur` event while their source
event stays internal.
`lr-token-edit-request` fires only for an edit
that actually changed something: a reverted, unchanged, emptied, or (under the default
`allowDuplicates = false`) duplicate-colliding edit is discarded silently, mirroring how a
duplicate draft is skipped rather than rejecting the whole entry. Own or fieldset-cascaded
disablement removes every token label's tabindex, renders `aria-disabled="true"`, retires any
internal focus/editor state, and suppresses enabled hover/active paint. Re-enabling renders
`aria-disabled="false"` and restores exactly one roving token stop.
Host `focus()` and `click()` are also synchronous no-ops under own or fieldset-cascaded disablement,
including the same task that sets `disabled` before Lit has updated the still-rendered native draft.
`blur()` remains available to release existing focus.
When a focused token label, editor, or remove action disappears through its own removal or a
controlled `value`/pristine `defaultValue` shrink, DOM focus moves to the nearest surviving
equivalent surface at the clamped index. If no token remains it moves to the draft input; a newer
explicit focus destination outside the component is never reclaimed.

**`readonly` — locking the committed list.** Reflects native read-only behavior onto both the draft
input and the inline token editor, and blocks every other value-committing affordance: typing (or a
programmatic `input`/`change` dispatch) into the draft, Enter/delimiter/Tab draft commits,
Backspace-removes-last-token, clicking a remove button, and opening or committing the inline
editor (`editable`). The remove buttons stay focusable but render `aria-disabled="true"` and the
disabled paint; editable token labels stay focusable, render `aria-disabled="true"`, and drop
their edit pointer and hover paint. Unlike `disabled`, it never removes the draft input, a token label, or a
remove button from the tab order, never blocks `focus()`, and never excludes the current value from
`FormData` on submit — only `disabled` does that. Turning it on while a draft is half-typed or an
inline editor is open discards that uncommitted state without moving focus.

**`delimiter` is a set of single characters, and it is nullable.** Each character of the string is
a delimiter on its own: `delimiter=";,"` splits at every semicolon and at every comma, and typing
either one commits the draft. Characters are code points, so an emoji delimiter stays whole.
Pasted text joins the draft and is split when the draft is committed. Set `delimiter` to `null`
to keep the draft whole on commit and disable delimiter keystrokes. Use `delimiter="none"`,
`delimiter=""`, or a property binding (`.delimiter=${null}`). The literal `delimiter="null"`
makes `n`, `u`, and `l` delimiters. Removing the attribute restores the comma default.

**`max-tags` / `min-tags`** (`maxTags`/`minTags`, both `null` by default, so unset changes nothing).
At the maximum, typed or pasted text cannot commit and stays in the field (a split draft commits what fits
and leaves the rest); removal, inline editing and clearing keep working. A programmatic `value` longer than
`max-tags` reports `rangeOverflow`; a list shorter than `min-tags` reports `rangeUnderflow`, enforced only
once at least one token exists (use `required` for the empty case). Messages are localized
(`tokenInputTooFew`, `tokenInputTooMany`); disabled or readonly controls report neither.

**`with-clear` / `clearable`** show a `clear-button` (icon via the `clear-icon` slot) while there are tokens
and the control is neither disabled nor readonly. It proposes each removal through the cancelable
`lr-token-remove-request` (a vetoed token stays), then emits `input`/`change`/`lr-input`/`lr-change` and
`lr-clear`, and returns focus to the draft input.

**`value` and `inputValue`.** Strings assigned to `value` or `defaultValue`, and plain text supplied
through the `value` attribute, split into trimmed, non-empty tokens at each character of `delimiter`.
When `delimiter` is `null` or empty, these strings still split on comma. Assign `['a,b']` or use
`value='["a,b"]'` to supply a single token containing a comma. The reflected `value` attribute is
a JSON array. `inputValue` reads and writes the uncommitted draft without committing it.

**`lr-create`** is a cancelable per-token proposal (`detail: { inputValue }`) emitted for every typed or pasted
candidate before the batch-level `lr-token-add-request`; `preventDefault()` drops that one token, and the
draft stays when every candidate is rejected.

**Part aliases and states.** `tag-input` (= `input-wrapper`), `tags` (display-contents wrapper around the
tokens), `tag` (= `token`), `tag__content` (the token text), `tag__remove-button` and
`tag__remove-button__button` (= `remove`) sit beside the existing parts. Because a part can now carry
several names, match parts with `[part~="token"]` rather than `[part="token"]`. `:state(blank)` matches
while there are no tokens and `:state(readonly)` while `readonly` is set.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described under "The required-field marker"
above, not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. It marks the control, not an individual token. With no label
text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-token-input-placeholder-color` defaults to
`--lr-color-text-quiet` and styles both native placeholders.
`--lr-token-input-padding` (the input-wrapper padding, scaled by
`size`), `--lr-token-input-font-size` (the input-wrapper and token font size, scaled by `size`),
`--lr-token-input-control-min-height` (the input-wrapper's block-size floor, scaled by `size`),
`--lr-token-input-control-height` (exact input-wrapper height — undeclared by default, leaving the
`--lr-token-input-control-min-height` floor only; set it to a length to both floor and cap the row,
e.g. to pixel-match a sibling field in the same toolbar row). An uncapped row grows as tokens wrap.
A capped row explicitly clips inline overflow and becomes a block-axis scrollport, preserving every
wrapped token and remove/edit action with its shared `--lr-icon-button-size` floor instead of
clipping them; keyboard focus scrolls the destination token into view. `--lr-token-input-input-inline-size`
(the editable input's `flex-basis` inside the wrapped token row; undeclared by default, falling back
inline to `--lr-size-8rem`), `--lr-token-input-min-input-inline-size` (default `--lr-size-4rem`, the
floor that input keeps once tokens have consumed the row), and `--lr-token-input-editor-inline-size`
(default `--lr-size-6rem`, the inline size of the inline token editor opened by `editable`).

**Additional API surface:**

- `--lr-token-input-token-padding` — Per-token chip padding, scaled by `size`.
- `--lr-token-input-gap` — Gap between form/row children. Default: `var(--lr-space-xs)`.
- `--lr-token-input-token-gap` — Gap inside token chips. Default: `var(--lr-space-2xs)`.
- `--lr-token-input-radius` — Corner radius of the token row, its clear button and the editable
  token labels; chips use `--lr-token-input-token-radius`. Default: `var(--lr-form-control-radius)`.
- `--lr-token-input-token-bg` — Token chip background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-token-input-token-color` — Token chip text color. Default: `var(--lr-color-text)`.
- `--lr-token-input-token-radius` — Token chip corner radius. Default: `var(--lr-radius)` (`pill` rounds it fully), the same as the `lr-select` and `lr-combobox` chips.
- `--lr-token-input-action-hover-bg` — Backwards-compatible aggregate edit/remove hover
  background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-token-input-edit-hover-bg` / `--lr-token-input-edit-active-bg` — Editable token-label
  hover and pressed backgrounds. The hover hook falls back to
  `--lr-token-input-action-hover-bg`; the pressed hook defaults to its active-state mix.
- `--lr-token-input-remove-hover-bg` / `--lr-token-input-remove-active-bg` — Remove-action hover
  and pressed backgrounds, with the same aggregate-hover and active-state fallbacks.
- `--lr-token-input-focus-border-color` — Focused row border color. Default: `var(--lr-color-brand)`.
- `--lr-token-input-fill` — Resting input-row background, public since 16.0.0. Default:
  `var(--lr-color-surface)`.
- `--lr-token-input-border-color` — Resting input-row border color. Default:
  `var(--lr-color-border)`. The invalid and focused states keep their own hooks and still win
  over it.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` while the
  row holds focus. Default: `none`. Additive — the focus outline and the focused border are
  never replaced by it.
- `--lr-form-control-transition` — Opt-in `transition` for the row's border and halo, shared with
  `lr-input`, `lr-select` and `lr-combobox` (for example `border-color 150ms, box-shadow 150ms`).
  Default: `none`; `prefers-reduced-motion: reduce` always disables it.
- `--lr-form-control-focus-outline` — Opt-in replacement for the row's focus outline, an `outline`
  shorthand (for example `0 solid transparent` beside the shared halo). Default:
  `var(--lr-focus-ring-width) solid var(--lr-focus-ring-color)`. Forced colors always restore the
  standard ring.
- `--lr-token-input-invalid-border-color` overrides the shared `--lr-form-control-invalid-border-color` on this row. The default is `--lr-color-danger`.

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-code-editor`

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

Long translated form chrome wraps within the host, while long source stays reachable through the
editor's internal scroll extent instead of widening the page. The `Narrow RTL long content
(320px)` story covers both boundaries together.

`form.reset()` restores the default value and pristine interaction feedback. Required and custom
validity constraints remain; a required-empty editor is still invalid. Removing `label`, `hint`, or
`error-text` treats the removed value as absent for rendering while retaining native
attribute-removal property readback.

Host `aria-describedby` references resolve in the host root onto the native textarea before its
local error/hint guidance. Target replacement, removal, reinsertion, unresolved IDs, reconnect, and
adoption keep that relationship current.

Dependency-free, form-associated multiline code editor built around a native textarea, with an
optional line-number gutter. Syntax highlighting is opt-in through `syntax-highlighting`;
without it `language` is metadata only and the optional `shiki` peer is never requested.

**Syntax highlighting (opt-in).** `syntax-highlighting` plus a `language` paints tokens from the
optional `shiki` peer on an `aria-hidden` layer behind the native textarea, whose own text becomes
transparent while the caret and selected text stay visible. The textarea stays the only editing,
focus and accessibility surface, so caret movement, selection, input methods, spellcheck and native
Undo/Redo behave exactly as without highlighting. Each edit is re-highlighted in the same update.
Grammars resolve from `languages` (pre-imported grammars) or `languageLoaders` (lazy loaders) when
either holds the language, which never reaches the peer's full language table; any other id
(`sql`, `json`, `yaml`, ...) loads from the peer's bundled set on first use. The highlighting code
itself is a lazily imported chunk, so an editor without `syntax-highlighting` carries none of it.
The editor falls back to the plain textarea, with no error state, when the peer is not installed
or fails to load, the language has no grammar, or the source exceeds 8,192 UTF-16 code units
(highlighting returns once it is back under the ceiling). Token colors follow the GitHub light
theme and switch to its dark theme when the resolved `--lr-color-text`/`--lr-color-surface` palette
is dark. Under `forced-colors` the layer is hidden and the textarea paints system colors. While
highlighting, kerning and ligatures are disabled on the text layers so every glyph advance matches.
A consumer `::part(textarea)` `color` rule outranks the transparent text and shows both layers.

```html
<lr-code-editor label="Query" language="sql" syntax-highlighting></lr-code-editor>
<script type="module">
  import sql from 'shiki/langs/sql.mjs';
  // Optional: pin the grammar instead of shiki's dynamic language table.
  document.querySelector('lr-code-editor').languages = { sql };
</script>
```

Code and its caret measurements use left-to-right base direction. The surrounding frame and
gutter placement follow the application direction.

`appearance: LyraAppearance = 'outlined'` (reflected) — `'outlined'`, `'filled-outlined'`, `'filled'`,
`'plain'` or `'accent'`, painting the editor frame exactly like `lr-input`'s `appearance`. The
property and the attribute are equivalent: `el.appearance = 'filled'` repaints the editor frame.

**Properties:**

- `labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected) — `'hidden'` removes the label visually while it stays the accessible name; hint, error and required semantics are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).
- `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) — `'start'` puts the label in an inline-start column with hint and error under the field (see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement)).
- `language: string = ''` — reflected on the host and projected onto the `editor` part as
  `data-language`; a styling/metadata hook, and the grammar id while `syntax-highlighting` is set.
  A `null`/`undefined` write means no language and renders plain text. Moving the editor into a
  differently themed subtree re-resolves the highlight palette
- `syntaxHighlighting: boolean = false` (attribute `syntax-highlighting`, reflected) — paints
  `language` tokens through the optional `shiki` peer behind the native textarea; unset renders
  and loads nothing extra
- `languages?: Record<string, ShikiLanguageInput>` (property only) — pre-imported grammars by
  language id (for example `{ sql }` from `shiki/langs/sql.mjs`), used through a fine-grained
  highlighter instead of the peer's full table. Assign a new object after changing entries.
- `languageLoaders?: Record<string, ShikiLanguageLoader>` (property only) — lazy grammar loaders,
  run only when their language is requested; concrete `languages` entries win on duplicate keys
- `withoutLineNumbers: boolean = false` (attribute `without-line-numbers`, reflected) — omits the
  `gutter` part, which otherwise renders one row per `\n`-separated line.
- `tabSize: number = 2` (attribute `tab-size`) — spaces inserted per Tab press and the tab width
  shared by the native textarea and text measurement. Explicit property/attribute assignment wins
  over `--lr-code-editor-tab-size`; otherwise the token controls the rendered tab width. Sanitized
  on assignment to a finite integer clamped to `1..16`, so a `NaN`/`Infinity` value can neither
  empty the insert nor throw out of `String.repeat()`.
  Tab indents the selected lines and preserves the selection within `maxlength`. Native Undo and Redo treat the indentation as one edit.
- `label: string = ''`, `hint: string = ''`, `errorText: string = ''` (attribute `error-text`),
  `placeholder: string = ''`
- `readonly: boolean = false` (reflected) — also disables Tab indentation. The attribute,
  validity and the textarea's `aria-invalid` follow the write itself, like `minlength`/`maxlength`
  writes, whose `tooShort`/`tooLong` validity updates synchronously
- `rows: number = 4`, `cols: number = 20`, `minlength?: number`, `maxlength?: number` — native
  textarea geometry and code-unit length constraints. `rows` and `cols` are sanitized to finite
  integers of at least `1`; a `cols` change re-serializes a `wrap="hard"` submission immediately. Programmatic/restored values receive the
  same supplemental length validity as user edits.
- `resize: 'none' | 'both' | 'horizontal' | 'vertical' | 'auto' = 'both'` (reflected) — written as the
  textarea's inline `resize`; `auto` grows the owned surface to its content without a manual drag
  handle. A consumer `max-block-size` on the `textarea` part caps that growth and restores vertical
  scrolling; changing away from `auto` clears its inline block-size and overflow state. An invalid
  runtime value falls back to `'both'`
- `size: LyraSize = 'm'` (reflected) — visual size on the shared control ladder, the same scale as
  `lr-textarea`/`lr-input`/`lr-select`, accepting both spellings of every tier (`2xs`/`xs`/`s`/`m`/
  `l`/`xl` and `small`/`medium`/`large`). Governs the gutter's and textarea's padding and font size,
  plus the editor frame's minimum block size.
- `wrap: 'off' | 'soft' | 'hard' = 'off'` — native textarea wrapping. `'off'` (the default) makes
  the `editor` part the single horizontal scroll viewport. Soft/hard text wraps within the editor
  allocation, with the caret and logical line-number gutter following the wrapped lines as the
  allocation changes; the editor frame owns scrolling. `hard` uses the owner realm's native
  textarea serializer, so FormData receives platform-equivalent `cols` wrapping while the live
  `value` remains unwrapped.
- `spellcheck: boolean = false` — off by default for code, and parsed ASCII case-insensitively
  so `spellcheck="false"` really is `false` and `spellcheck="TRUE"` is `true`
- `autofocus: boolean = false`, `title: string = ''`, `autocomplete: string = ''`,
  `inputMode`/`inputmode: string = ''`, `enterKeyHint`/`enterkeyhint: string = ''`,
  `autocapitalize: string = 'off'`, and `autocorrect: boolean = false` (attribute vocabulary
  `on`/`off`; boolean and string writes normalize through the shared native converter; removing
  the attribute or writing `null` restores the `false` default)
- `accessibleLabel: string = ''` (attribute `aria-label`) — an explicitly empty attribute clears the name. Whitespace alone falls back to the visible label or localized
  `codeEditorLabel` fallback on the internal textarea
- The shared form surface adds `value`, `defaultValue`, `customError` (`custom-error`), `name`,
  `disabled`, `required`, `form`, `getForm()`, `checkValidity()`, `reportValidity()`, and
  `setCustomValidity()` / `resetValidity()`. The latter clears only consumer custom validity and
  restores current intrinsic constraints; it does not change the value/default or prior
  interaction state.

**Methods:** `focus(options?)`, `blur()`, `select()`, `setSelectionRange(start, end, direction?)`,
`setRangeText(replacement, start?, end?, selectMode?)` (writes the result back into `value` without
emitting an event; omitting `start` or `end` replaces the current selection, like the native
one-argument form), and `scrollPosition()` / `scrollPosition({top?,left?})`. The `input` getter
returns the owned native textarea after render. `selectionStart`, `selectionEnd`, and
`selectionDirection` use native nullable sentinels before that surface exists.
`scrollPosition()` reads or writes `[part="editor"]`'s top/left offsets: the gutter and caret share
that single scroll owner rather than a private textarea scroll position.
The native textarea receives the actual `required` state. Its `aria-invalid` is true whenever
visible property/slotted error chrome exists, or after interaction (an edit, a blur,
`reportValidity()` or a submission attempt) while validity fails and the editor is neither disabled
nor readonly; showing error chrome alone does not mutate `ElementInternals` validity.

**Events:** exactly one realm-correct native `input`, `change`, `focus`, and `blur` is relayed from
the internal textarea; native payload such as `InputEvent.inputType` and
`FocusEvent.relatedTarget` is preserved. Typed `lr-input`/`lr-change` aliases carry
`detail: { value }`. `lr-invalid`
(no detail) fires once when validity fails.

**Slots:** `label`, `hint`, `error`.

**CSS parts:** `form-control`, `label` / `form-control-label` (both tokens sit on the same `<label>`
element — `label` is the historical name, `form-control-label` the one every other form component
in this family uses), `editor` (the bordered frame and the single scroll viewport), `gutter` (line
numbers, `aria-hidden`, omitted while `withoutLineNumbers`), `textarea`, `hint`, `error`.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
that label element — the one `::after` rule described under "The required-field marker" above, not
a copy of it, so `--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the element is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-code-editor-min-block-size` (default `--lr-size-8rem`, the
frame's and textarea's height floor), `--lr-code-editor-max-block-size` (default `none`, caps the
editor scroll viewport above its height floor), `--lr-code-editor-padding` (default `--lr-form-control-padding-inline`, the
scalar fallback for the text surfaces and the gutter's block padding), and `--lr-code-editor-font-size`
(default `--lr-form-control-font-size`, the gutter's and textarea's font size) — all three come from the active
`size` tier by default, and assigning one directly overrides that tier's value.
Use `--lr-code-editor-padding-block-start`, `--lr-code-editor-padding-block-end`,
`--lr-code-editor-padding-inline-start`, and `--lr-code-editor-padding-inline-end` to set each edge
of the native textarea and its measuring layer. Unset edges use the scalar padding. The gutter
follows the block edges and keeps its compact inline spacing. Inline start and end follow the
code's left-to-right direction, while the gutter stays at the surrounding frame's inline start.
`--lr-code-editor-font-family` (default `var(--lr-font-mono)`) sets the gutter's, measuring layer's and
textarea's font family together so line numbers keep the text's metrics. Also
`--lr-code-editor-line-height` (default `1.5`, applied to both gutter and textarea so line numbers
stay aligned with their lines).
`--lr-code-editor-tab-size` (default `2`) is read by the `textarea` part's rule and drives both the
rendered tab stops and the number of spaces Tab inserts. Precedence, highest first: an explicitly
assigned `tabSize` (property or `tab-size` attribute) > a host-level `--lr-code-editor-tab-size` >
the `:host` default of `2`. The component writes the token inline on the wrapper shared by the
`textarea` part and its text measurement only while `tabSize` has been assigned, so an untouched `tabSize` leaves your override in charge; removing the
`tab-size` attribute hands control back to the token. A length-valued override (`40px`, `2ch`, …)
still sets the visual tab stops for literal tab characters, but is not reinterpreted as a count of
spaces — the Tab key keeps inserting `tabSize` spaces in that case.
`--lr-code-editor-border` (default `var(--lr-color-border)`) and `--lr-code-editor-fill` (default
`var(--lr-color-surface)`) retint the frame's resting border and background. Setting the fill also
colors the line-number gutter during scrolling.
`--lr-code-editor-gutter-bg` (default: the fill), `--lr-code-editor-gutter-color` (default
`var(--lr-color-text-quiet)`) and `--lr-code-editor-gutter-border-color` (default
`var(--lr-color-border)`) retint the gutter alone without a `::part(gutter)` rule.
`--lr-code-editor-hover-border-color` (default `var(--lr-color-brand)`) and
`--lr-code-editor-invalid-border-color` retint those frame states. The invalid border falls back to
`--lr-form-control-invalid-border-color`, then `--lr-color-danger`.
`--lr-code-editor-radius` (default `var(--lr-form-control-radius)`, from the active `size` tier)
retunes the editor frame's corner radius without a `::part(editor)` rule.
The shared field halo `--lr-form-control-focus-shadow` (default `none`) paints a `box-shadow` on
the editor frame once its textarea is focused — one name for every field-shaped control in the
library, so a halo is configured once instead of per component. It is additive: the focus outline
is the accessibility answer to focus and is never replaced by it.
The `editor` scroll frame also honors the opt-in theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks
(defaults `auto`/`auto`/`auto`, matching its previous unconditional `scrollbar-width: auto`) — set any
of them on `:root` or any ancestor for one declaration to retheme every internal scroll container in
the library, including `lr-table`,
`lr-virtual-list`, `lr-scroller`, `lr-carousel`, and `lr-code-block`.

**Known gotchas:**

- Keyboard contract (no keyboard trap, WCAG 2.1.2): Tab inserts one indent unit of spaces at the
  caret (see the tab-width precedence above);
  Shift+Tab and Alt/Ctrl/Meta+Tab are never captured, so reverse focus traversal and browser or
  system shortcuts always work; pressing a bare Escape releases
  the _next_ Tab for forward traversal instead, and any other keypress (or focus leaving the
  editor) re-arms Tab indentation.
- The host gets a `data-invalid` attribute once the field has been interacted with (an edit, a
  blur, `reportValidity()` or a submission attempt) and validity fails while it is neither disabled
  nor readonly, in step with `:state(user-invalid)`; the styles hang the danger border off it.
- Public/default/restored CR and CRLF sequences normalize once to LF, matching the native
  textarea's value, gutter line count, selection offsets and ordinary FormData state.

**Additional API surface:** `click()` activates the internal editing surface.

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-color-picker`

Under a coarse pointer the editable text is floored at `--lr-form-control-touch-font-size-min`
(default `16px`; `0px` opts out) so mobile Safari does not zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

A form-associated colour picker with label, hint and error chrome: a compact swatch trigger that
opens a popover holding a saturation/brightness grid, a hue slider, an optional alpha slider, a text
field accepting any parseable CSS colour, an optional predefined palette, and — where the browser
supports it — a screen eyedropper.

Host `aria-describedby` references resolve in the host's root and precede the trigger's local error,
hint and current-value guidance. Same-ID target replacement, removal, reinsertion, reconnection and
document adoption keep those relationships current. Inline mode has no trigger.

Own or fieldset disablement discards an unfinished native text draft without committing it and
blocks palette/format actions immediately, including before disabled rendering settles. A valid
enabled draft still commits on normal blur or Enter. Format changes retain their existing
programmatic event silence. Pointer and eyedropper cancellation behavior remains unchanged.
Disablement is read live, so an ancestor `<fieldset disabled>` set earlier in the same task already
blocks opening, focus, clicks, drags, slider keys and eyedropper results. A typed or rejected draft
is discarded when a `value` write, a swatch, slider or eyedropper commit, a format change, or
closing the panel supersedes it, so the first Escape after reopening closes the panel.

**Rewritten in 8.0.0.** It used to wrap a bare native `<input type="color">`; it is now a real
picker built from the pieces above. Two consequences for existing code:

- **`::part(input)` now names the panel's text field, not the swatch.** The swatch is
  `::part(trigger)`. A stylesheet that targeted `input` to size or tint the visible control has to
  move to `trigger`.
- In popup mode the visible control is a `<button>` (`[part="trigger"]`): `focus()` targets it and
  `click()` activates it, toggling the popup. There is no native colour input in the shadow tree to
  reach for. Inline mode has no trigger; `focus()` targets the grid handle and `click()` activates
  the editable value field. In either mode `blur()` blurs whichever internal control is active.

`value` is always serialized in the active `format` (`hex` by default), so reading it back after any
interaction gives a canonical string in exactly one syntax; switching `format`, `opacity` or
`uppercase` **re-serializes the same colour** rather than reinterpreting it. Input is far more
permissive than output: hex (3/4/6/8 digit), `rgb()`/`rgba()`, `hsl()`/`hsla()`, `hsv()`/`hsva()`,
CSS colour names, and any other colour syntax the browser itself parses are all accepted. A value
that is not a colour at all is **kept verbatim** rather than silently replaced, so a consumer's own
sentinel survives a round trip. The public `value` and `defaultValue` both default to the empty
string, matching the mirrored form contract; the uncommitted preview and editable field still begin
at black (`#000000`). A bare `required` picker is therefore value-missing, and `form.reset()` returns
to the declarative value or to empty when none was supplied. Canonicalizing a default, reset or
assigned value (`red` becomes `#ff0000`) is not an edit: a pristine picker keeps following later
`value` attribute and `defaultValue` changes. A failed form submission and `readonly` writes update
the trigger's and value field's `aria-invalid` in the next render.

Colour is never the only channel carrying state: the trigger's `aria-describedby` points at a
visually-hidden span spelling the current value out in text, the panel shows it in an editable
field, and the selected palette swatch is marked with `aria-checked` plus a check mark rather than
a tint alone. The palette is one roving `radiogroup` with a single tab stop: the arrow keys (Left/Right
swap under RTL), Home and End move to and select the next enabled swatch, like `lr-swatch-picker`.
When required, the trigger also includes the localized `fieldRequired` description; the editable
value field exposes `aria-required`.

The popup's editor parts are mounted while open. Inline mode keeps the editor mounted.
Validation is projected onto both editing owners with an explicit stateful `aria-invalid`.
A required empty picker starts pristine, so the popup trigger and mounted panel value input both expose
`aria-invalid="false"` even though `checkValidity()` is false. Once focus leaves the control, the
resulting `user-invalid` state changes both to `"true"`; `reportValidity()` reveals the same state
without requiring a blur. A valid value or `form.reset()` clears the projection back to `"false"`,
while visible error content makes it `"true"`. Inline mode omits the trigger, but its value input
follows the same pristine/user-invalid contract.

**Not the same control as `lr-swatch-picker`.** This one is freeform: `swatches` is a shortcut row
_beside_ a saturation grid, a hue ramp and a text field, and the committed value can be any colour
the browser parses. `<lr-swatch-picker>` offers exactly its `items` and nothing else, with
`radiogroup` semantics rather than a popover. Reach for it when the answer must be one of N
designer-chosen colours; reach for this when it must not.

**Properties:** the shared
form properties `name`, `value`, `defaultValue` (canonical content attribute `value`),
`customError` (`custom-error`), `disabled`, and
`required`,
`readonly: boolean = false` (reflected — forwards native read-only behavior to the panel's value
field and blocks every other value-committing affordance: the popup panel opening, the
saturation/hue/opacity handles, palette swatches, the format toggle (cycling it re-serializes
`value`), the eyedropper, and Enter/blur-driven text commits; the trigger and value field stay
focusable while the swatch and format buttons are natively disabled, and the current value still submits
with the form -- only `disabled` excludes it. Toggling it on while the panel is open closes it, and
cancels an in-flight drag without committing, mirroring `disabled`'s own mid-interaction handling),
plus `label`, `hint`, `errorText`
(`error-text`), `accessibleLabel` (`aria-label`), and `size: LyraSize = 'm'`
(reflected — the same visual-density scale as `lr-input`, applied to the centered visible swatch;
accepts `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`; the interactive target
independently retains the `--lr-icon-button-size` floor),
and:

- `format: 'hex' | 'rgb' | 'hsl' | 'hsv' = 'hex'` — the syntax `value` is **written** in, matched
  case-insensitively; `rgba` and the other `*a` spellings name the base format (alpha comes from
  `opacity`) and anything else is `hex`. Parsing is
  always permissive regardless of it. The format button cycles through the four in that order
- `opacity: boolean = false` — enables the alpha channel: an opacity slider appears in the panel and
  the serialized value gains its alpha-carrying twin (`hexa`/`rgba`/`hsla`/`hsva`). With it unset,
  picking a palette entry forces alpha back to 1
- `uppercase: boolean = false` — serializes `value` in upper case (`#FF0000` rather than `#ff0000`);
  applies to the whole string, function names included (`RGB(255, 0, 0)`)
- `swatches: string | string[] | LyraColorPickerSwatch[] = ''` — a predefined palette (the first 512
  entries, each parsed once when assigned), given as a
  `;`-separated string, an array of colour strings, or an array of
  `{ color: string; label?: string | undefined; disabled?: boolean | undefined; icon?: unknown }` objects. Any colour the
  picker can parse is accepted; blank entries are dropped. An entry that is _not_ parseable is kept
  in the list and still renders a swatch — it just paints no colour (the bare checkerboard) and
  clicking it does nothing, so filter the palette yourself if that matters. `label` becomes the
  swatch's accessible name; a missing, empty, or whitespace-only label falls back to announcing the
  raw colour string.
  `disabled` marks that one swatch non-actionable, independent of the whole control's own
  `disabled`: it renders a genuinely disabled `<button>` (no tab stop, no hover/press affordance)
  and clicking it commits nothing; omitted or `false` renders the swatch enabled. `icon` is an optional decorative custom shape rendered inside the swatch button
  behind the `swatch-icon` part -- inert and `aria-hidden`, matching `<lr-swatch-picker>`'s
  identical `SwatchPickerItem.icon` field. The palette container renders only while the normalized
  list is non-empty
- `withoutFormatToggle: boolean = false` (attribute `without-format-toggle`) — removes the button
  that cycles between formats. `noFormatToggle` (`no-format-toggle`) is the Shoelace spelling and
  reaches the same behavior; either one wins
- `inline: boolean = false` (reflected) — renders the full panel in normal flow and omits the popup
  trigger. In this mode `focus()` targets the grid handle and `click()` targets the value field.
  The panel stays visible regardless of `open`; `show()`/`hide()` still update that lifecycle state
  and its events so switching back to popup mode has a deterministic result
- `frame: LyraFrame = 'card'` (reflected) — container treatment of the `inline` panel. `card` keeps
  the padded, filled, bordered panel; `plain` removes the background and border and drops the
  padding (still settable through `--lr-color-picker-padding`), so an inline picker placed in a
  surface that already frames it (`lr-popover`, a card, a drawer) draws one frame. The popup panel
  always keeps its overlay frame
- `hoist: boolean = false` (reflected) — uses fixed popup positioning to escape clipping
  ancestors; the default absolute strategy stays in the component's local scrolling context
- `positioningStrategy: PlaceStrategy = 'absolute'` (attribute `positioning-strategy`, reflected) —
  see `<lr-popover>` (`llms/components/lr-popover.md`): the one property `<lr-popover>`,
  `<lr-dropdown>`, `<lr-select>`, `<lr-tooltip>` and `<lr-color-picker>` all spell the same way,
  `'absolute' | 'fixed'`. `absolute` is this control's mirrored default and keeps the panel in the
  component's local scrolling context; `fixed` escapes most clipping ancestors, and escapes
  transformed, filtered or contained ancestors by promoting the panel into the browser top layer
  where the native Popover API exists (otherwise, as before, such an ancestor contains and clips
  it). An unsupported value resolves back to the default, and a change applies live while the panel
  is open.
  `hoist: boolean = false` is its retained exact alias (`hoist` ⇔ `positioning-strategy="fixed"`);
  writing either spelling updates the other, so the two attributes can never disagree. Prefer
  `positioning-strategy` in new code. This property always reports the instance's own authored
  value (or the mirrored default); when neither spelling is authored, the panel is actually placed
  with the cascading `--lr-positioning-strategy` custom property honored ahead of that default —
  see **Themeable custom properties** below
- `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) — `'start'`
  puts the label in an inline-start column beside the trigger (or the inline panel), sized by
  `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default
  `var(--lr-space-m)`), with hint and error under it, returning above the field below
  `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see "Label
  beside the field: `label-placement`" in the shared forms notes
- `withLabel: boolean = false` (`with-label`, reflected) and `withHint: boolean = false`
  (`with-hint`, reflected) — SSR hints that the corresponding slots are populated, so their chrome
  is present before client-side slot observation
- `placement: Placement = 'bottom-start'` (reflected) — preferred panel placement, from the Floating
  UI vocabulary. The resolved side still flips/shifts to stay in the viewport, and the
  `left`/`right` component is swapped under RTL
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-select>`:
  shows the open panel in the browser top layer where the Popover API exists, placed `fixed`
  whatever `positioning-strategy` resolves to, so it paints above a sticky or fixed `z-index`ed
  header, toolbar or rail that a higher sibling would otherwise cover. It leaves the top layer when
  the panel closes, changes apply live while open, and it has no effect with `inline`. Without
  Popover API support the panel keeps its ordinary
  `var(--lr-overlay-stack-index, var(--lr-layer-popover))` stacking
- `open: boolean = false` (reflected) — whether the popup panel is open. Assigning `true` while the
  control is effectively disabled is ignored, and a `disabled` that flips on while the popup is
  already open closes it. Inline rendering remains visible at either value

**Methods:** `show()` opens the popup (a no-op while effectively disabled), and `hide()` closes it
and returns focus to the trigger. In popup mode `click()` activates the trigger and therefore
toggles the popup, while `focus(options?)` targets that trigger. Inline mode has no trigger:
`click()` activates the editable value field and `focus(options?)` targets the grid handle.
`blur()` blurs the active internal control in either mode; `click()` and `focus()` are inert while
effectively disabled. In inline mode `show()`/`hide()` update `open` and lifecycle events without
hiding the in-flow panel.
`getFormattedValue(format?)` returns the current colour in any of the eight output formats —
`'hex' | 'hexa' | 'rgb' | 'rgba' | 'hsl' | 'hsla' | 'hsv' | 'hsva'`, defaulting to `'hex'` —
independently of `format`/`opacity`, honouring `uppercase`. Use it to read, say, an `rgba()` string
out of a picker configured to store hex, without touching `value`.
`getHexString(hue, saturation, brightness, alpha = 100)` converts percent-scaled HSV(A) channels
to six-digit hex, or eight-digit hex when alpha is below 100, honoring `uppercase`.
The shared form methods are
`getForm()`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)`, and
`resetValidity()`. `resetValidity()` clears only consumer-supplied custom validity and recomputes
the current intrinsic constraints; it leaves `value`/`defaultValue` and prior interaction state
unchanged. The read-only `validationTarget: HTMLElement | null` is the value field the browser's
validation message points at.

**Slots:** `label`, `hint`, `error`. Slotted label text replaces the `label` property's visible text
and names both the trigger and dialog; a host `aria-label` remains the strongest naming override.

**Events:** each serialized value-changing edit emits a bubbling/composed native `InputEvent` named
`input`, followed by `lr-input` with `{ value, previousValue }` for that edit. A completed interaction emits
one bubbling/composed native `Event` named `change`, followed by `lr-change` with
`detail: { value, previousValue }`. On commit, `previousValue` is the value at the start of the interaction. The commit pair occurs on pointer release, key release, swatch click, an
accepted text-field change/Enter, or an eyedropper result. A drag or repeated key can therefore
emit several `input`/`lr-input` edit pairs but only one `change`/`lr-change` commit pair.
Before a swatch click, an accepted text entry or an eyedropper result changes the value, the
cancelable `lr-change-request` (`detail: { value, previousValue }`, the proposed
serialized colour while `value` still holds the current one) is dispatched. `preventDefault()`
keeps the current colour and suppresses every `input`/`lr-input`/`change`/`lr-change`; a listener
may instead resolve the request by assigning `value` itself, which also suppresses the built-in
commit. Re-picking the current colour, programmatic writes and the continuous pointer and
keyboard gestures (which preview through `input` as they move) dispatch no request.
Pointer drags are reversible previews: `pointercancel`, lost pointer capture, mid-gesture
disablement, disconnection, or document adoption restores the pre-gesture colour and submitted
form value without emitting another `input` or a commit pair. A direct consumer `value` assignment
during a drag is authoritative instead: it retires the gesture and remains current, including one
made by an `input` listener during the final move, which then commits no `change`. Arrow keys in
the palette move focus with the selection it actually holds: a vetoed request leaves focus on the
starting swatch.
Also emitted are `lr-show` / `lr-after-show` and `lr-hide` / `lr-after-hide` (the panel opened
or closed — never emitted for a declaratively-open picker's first render, nor for a close caused by
disconnection; because this panel has no opening animation, each `lr-after-*` immediately follows
its matching lifecycle event in the completed update), and `focus`/`blur`
(exactly one bubbling/composed native `FocusEvent` relay when focus
enters or leaves the internal controls in either popup or inline mode), and `lr-invalid`
(no detail) once when native validity fails. A change that
doesn't move the serialized value emits nothing, so dragging within a single rounded colour is
silent.

**Keyboard.** The grid handle, hue handle and opacity handle are each a real `role="slider"` with a
localized name and `aria-valuetext`. Arrow keys step by 1 (percent or degree), Shift+Arrow and
PageUp/PageDown by 10, and Home/End jump to that axis' extremes; ArrowLeft/ArrowRight swap meaning under RTL, ArrowUp/Down
never do. One discrete press pairs a keydown (`input`/`lr-input`) with a keyup
(`change`/`lr-change`); OS key repeat re-fires the edit pair but still commits once. The panel is
Escape-dismissible and returns focus to the trigger; a pointerdown outside the element closes it
too. Both routes are topmost-aware through the shared nonmodal overlay stack, so an older color
picker remains open under a newer Lyra popup and receives the manager's focus handoff when that top
layer closes.

**CSS parts:** `base` (permanent compatibility name on the same field wrapper as `color-picker`),
`color-picker` (the field wrapper; it is the same node as `base` and `form-control`),
`form-control` (the field wrapper; it is the same node as `base` and `color-picker`),
`form-control-label` (the label; `label` is its permanent compatibility name), `trigger-container` (also `form-control-input`)
(the row wrapping the trigger), `trigger` (the swatch button that
opens the panel), `panel` (the positioned `role="dialog"` surface), `grid` (the
saturation/brightness square) and `grid-handle` (its draggable, keyboard-operable handle),
`slider` and `slider-handle` (carried by **both** ramps), `hue-slider` / `hue-slider-handle` and
`opacity-slider` / `opacity-slider-handle` (each also carrying the shared `slider`/`slider-handle`
token, so `::part(slider)` styles both ramps while `::part(hue-slider)` reaches only one; the
opacity pair renders only with `opacity` set), `preview` (the current-colour dot beside the ramps),
`input` (the text field holding the serialized value), `format-button` (the format-cycling button,
absent with either format-toggle suppression property), plus `format-button__base` and `format-button__button` (same node),
`format-button__start`/`format-button__prefix`, `format-button__label`,
`format-button__end`/`format-button__suffix`, and `format-button__caret`;
`eyedropper-button` / `eye-dropper-button` (rendered only where the browser exposes the EyeDropper
API), with the corresponding `eyedropper-button__base|button|start|label|end|caret` and Shoelace
`eye-dropper-button__base|prefix|label|suffix|caret` aliases; `swatches` (the palette container, rendered only when the normalized `swatches`
list is non-empty), `swatch` (one palette entry), `swatch-icon` (a swatch entry's optional
decorative icon, inert and `aria-hidden`), `swatch-selected` (a token **added to** the
swatch matching the current value — state after `::part()` never matches, so write
`::part(swatch-selected)`), `hint`, `error`.

The eyedropper aliases are also addressable individually as `eyedropper-button__base`,
`eyedropper-button__start`, `eyedropper-button__label`, `eyedropper-button__end`,
`eyedropper-button__caret`, `eye-dropper-button__base`, `eye-dropper-button__prefix`,
`eye-dropper-button__label`, `eye-dropper-button__suffix`, and `eye-dropper-button__caret`.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described under "The required-field marker"
above, not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. With no label text the part is hidden and no glyph is
painted. Also `swatch-check` (the check-mark icon inside the selected swatch).

Further CSS parts: `eyedropper-button__button`: Web Awesome-named alias on the same node as
`eyedropper-button`.

**Themeable custom properties:** `--lr-color-picker-swatch-size` sizes the centered visible swatch,
not the button's minimum target. Its private default follows `size` (default `'m'` reads `2.25rem`,
`'2xs'` reads `1.25rem`, etc.), matching the visual-density ladder `lr-input` uses. The trigger's
inline and block sizes are each
`max(var(--lr-color-picker-swatch-size), var(--lr-icon-button-size))`: compact tiers center a smaller
swatch inside the shared hit-area floor, while a larger swatch expands the target with it. The
panel's geometry has its own public hook set; each hook inherits from an ancestor, and a direct host
value wins:

- `--lr-color-picker-grid-inline-size` (default `var(--lr-size-15rem)`) and
  `--lr-color-picker-grid-block-size` (default `var(--lr-size-8rem)`) — the saturation/brightness
  square's width and height. The first also caps the palette row's width.
- `--lr-color-picker-grid-handle-size` (default `var(--lr-size-1rem)`) — diameter of the grid handle.
- `--lr-color-picker-slider-block-size` (default `var(--lr-size-0-75rem)`) — thickness of the
  **visible** hue/opacity ramp. The slider's own pointer target stays floored at 24px regardless, so
  thinning the ramp never shrinks the touch target.
- `--lr-color-picker-slider-handle-size` (default `var(--lr-size-1-25rem)`) — diameter of a slider
  handle.
- `--lr-color-picker-palette-swatch-size` (default `var(--lr-size-1-5rem)`) — size of a palette
  swatch, and of the `preview` dot.
- `--lr-color-picker-checker-color` (default `var(--lr-color-border)`) and
  `--lr-color-picker-checker-size` (default `var(--lr-size-0-5rem)`) — tint and cell size of the
  alpha checkerboard drawn behind the trigger, preview, swatches and opacity ramp.
- `--lr-color-picker-hue-stops` — the hue ramp's own gradient stops, defaulting to the six-stop sRGB
  hue wheel. Both text directions read the same list; only the gradient's direction differs.
  Override it to theme a wide-gamut or perceptually-uniform ramp.
- `--lr-color-picker-invalid-border-color` (default
  `var(--lr-form-control-invalid-border-color, var(--lr-color-danger))`) — the text field border while
  a rejected (unparseable) entry stays in the field, hovered or not, until the next valid commit, an
  edit or Escape.

The upstream aliases `--grid-width`, `--grid-height`, `--grid-handle-size`, `--slider-height`, and
`--slider-handle-size` feed the corresponding Lyra geometry properties above; Shoelace's
`--swatch-size` feeds `--lr-color-picker-palette-swatch-size`. An explicit `--lr-*` value takes
precedence over its alias.

Three more are **state, not configuration** — the component rewrites each inline on every render, so
setting them from a stylesheet has no lasting effect: `--lr-color-picker-swatch-color` (the live
colour painted on the trigger, preview, slider handles and palette swatches),
`--lr-color-picker-grid-hue` (the grid's fully-saturated base hue), and
`--lr-color-picker-opacity-gradient` (the opacity ramp's transparent-to-opaque gradient, built from
the current colour and text direction). Read them if you need the resolved colour; don't assign them.

The popup panel is a floating surface and paints from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` reaches it only as the middle arm of
`--lr-color-picker-radius`, which still wins when set; left unset, the panel keeps the component's own radius default. The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this panel belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` (16.0.0) is the same cascading `absolute`/`fixed` override
`<lr-popover>` (`llms/components/lr-popover.md`) documents, read from computed style each time the
panel is (re)positioned. An explicit `positioning-strategy`/`hoist` on the instance always wins
over it; otherwise it wins over this control's own mirrored `absolute` default. One declaration on
`:root`, a theme, or a single clipping ancestor changes every unset color picker beneath it instead
of authoring `positioning-strategy`/`hoist` on each instance.

**Additional API surface:**

- `click()` — In popup mode activates the trigger, opening or closing the panel; in inline mode
  activates the editable value field instead. It is a no-op while effectively disabled.
- `--lr-color-picker-gap` — Gap between field chrome and panel rows. Default: `var(--lr-space-xs)`.
- `--lr-color-picker-radius` — Trigger, grid, field and panel corner radius. Default: `var(--lr-radius)`.
- `--lr-color-picker-padding` — Padding of the editor panel (`[part="panel"]`). Default:
  `var(--lr-space-s)`; an inline `frame="plain"` picker falls back to `0`.
- `--lr-color-picker-border-color` — Resting trigger border color. Default: `var(--lr-color-border)`.
- `--lr-color-picker-hover-border-color` — Hover border color, shared by the trigger, handles, text
  field, format/eyedropper buttons and palette swatches. Default: `var(--lr-color-brand)`.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` on the trigger
  while it is focused. One name for every field-shaped control in the library, so a halo is
  configured once instead of per component; additive to the existing focus outline. Default: `none`.
- `--lr-color-picker-selected-border-color` — Selected palette-swatch border. Default:
  `var(--lr-color-brand)`.
- `--lr-color-picker-selected-check-color` — Checkmark on the selected palette swatch. Default:
  `var(--lr-color-surface)`.
- `--lr-color-picker-swatch-disabled-opacity` — Opacity of a palette swatch whose own entry sets
  `disabled`. Default: `var(--lr-opacity-disabled)`.
- `::part(swatch-check)` — The check-mark icon inside the selected palette swatch.

```html
<lr-color-picker
  name="accent"
  label="Accent colour"
  hint="Used for links and primary buttons."
  format="rgb"
  opacity
  uppercase
  placement="bottom-end"
  swatches="#e11d48;#2563eb;#16a34a"
></lr-color-picker>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-color-picker.js";
  const picker = document.querySelector("lr-color-picker");
  // Objects give each entry a real accessible name:
  picker.swatches = [
    { color: "#e11d48", label: "Rose" },
    { color: "#2563eb", label: "Blue" },
  ];
  picker.addEventListener("change", () => {
    console.log(picker.value); // e.g. "RGBA(225, 29, 72, 1.00)"
    console.log(picker.getFormattedValue("hexa")); // e.g. "#E11D48FF"
  });
  picker.show();
</script>
```

**Known gotchas:**

- **The `input` CSS part moved.** It is the panel's text field as of 8.0.0; the swatch is `trigger`.
- The eyedropper button is only in the DOM where `window.EyeDropper` exists (feature-detected once,
  at connect). Dismissing the eyedropper rejects the platform promise, which is treated as a
  cancellation, not an error — nothing is surfaced and nothing changes.
- A non-colour `value` is preserved verbatim, so `value` is not guaranteed to be parseable as a
  colour just because the element accepted it. `getFormattedValue()` always reports the picker's
  own working colour, which in that case is whatever was last understood. An empty `value` (a
  cleared field, or `form.reset()` to an empty default) returns it to black.
- A disconnect/reconnect cycle (a drag-and-drop reparent, a virtualized list reordering) closes the
  panel rather than leaving it rendered at a stale, frozen position, and an abandoned half-typed
  entry in the text field is discarded rather than reappearing on the next open.

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-emoji-picker`

The emoji search field uses native first-strong text direction when populated. An empty field inherits direction. Explicit host `dir="ltr"` or `dir="rtl"` overrides value-based direction. Labels and controls follow the surrounding layout.

Under a coarse pointer the editable text is floored at `--lr-form-control-touch-font-size-min`
(default `16px`; `0px` opts out) so mobile Safari does not zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

A searchable, keyboard-navigable, form-associated emoji picker. `groups` is fully consumer-suppliable
— the component ships no emoji data of its own — in the same "zero/optional-peer dependency" spirit
as `<lr-lite-chart>`/`<lr-heatmap>`; an optional convenience auto-loader fetches a default set on
connect from the `emoji-picker-element-data` peer, but only when `groups` hasn't already been
supplied (an explicit empty array still counts as supplied and skips the auto-load). The auto-loader
picks the peer's locale directory closest to `effectiveLocale` (an exact match, then the base
language, else English), so each emoji's name — and therefore both its accessible name and the
search index, not just the group headings — follows the page's locale; a later locale change
reloads it. This only applies to the built-in dataset, never to a consumer-supplied `groups`.
When the filtered set reaches 200 items, the grid automatically windows its visible rows while
preserving the full option count through `aria-setsize`/`aria-posinset`.

`groups` retains at most 64 groups, 20,000 emoji items in total and 64 shortcodes per item. The
localized `limit` part reports omitted input through `emojiPickerInputLimit`. Built-in datasets
are admitted once per loaded dataset and shared as frozen snapshots; caller assignments retain
their owned snapshot behavior. Lengths are read once, copies are made by index (an array
subclass's species constructor never runs), and a list whose `length` cannot be read is admitted as
empty. The optional loader's adapter stops just past the same ceilings, so oversized peer data still
reaches the `limit` notice without being copied in full.

Removing `label`, `hint`, or `error-text` treats the removed value as absent for rendering while
preserving native attribute-removal property readback. Host `aria-describedby` references resolve in
the host root onto the value-owning listbox before its local error/hint guidance. Target
replacement, removal, reinsertion, reconnect, and adoption keep that relationship current. The
search input keeps its separate description ownership.

`aria-invalid` on the listbox follows the same interaction flag as `:state(user-invalid)`: a blur
that leaves the picker, a pick, `reportValidity()` or a submit attempt. Moving focus between the
search field and the grid is not interaction.

The label's gap above the field reads `--lr-form-control-label-gap`, then
`--lr-emoji-picker-control-gap`; a collapsed `label-placement="start"` row uses the label gap alone.

`form.reset()` restores the default value and pristine interaction feedback. Required constraints
and persistent custom validity remain in force; a required-empty value remains invalid. Composing
key events (`isComposing` or legacy key code 229) remain with text editing and do not navigate or
pick an emoji.

Ships the same opt-in `label`/`hint`/`errorText` form-control chrome as `lr-select`/
`lr-color-picker` (props + matching named slots + `form-control`/`form-control-label`/`hint`/
`error` CSS parts) — left unset, none of that chrome renders.

Public `--lr-emoji-picker-*` theme inputs stay undeclared on the host, so an ancestor theme wrapper
can override size-tier fallbacks; a value set directly on the element still wins.

**Properties:** the shared form properties `name`, `value`, `defaultValue`, `customError`
(`custom-error`), `disabled`, and `required`, plus
`groups: readonly EmojiPickerGroup[] = []` (attribute: false) — readonly `EmojiPickerGroup { key,
label, emojis: readonly EmojiPickerItem[] }`, readonly `EmojiPickerItem { emoji, name,
shortcodes? }`; assignment captures a bounded frozen owned snapshot, including the current contents
of reused source item objects. Earlier snapshots remain frozen and unchanged; in-place source edits
become visible only after an explicit `groups` assignment. The search field matches
`name` and every `shortcodes` entry, case-insensitively. Its accessible name is the localized
`emojiPickerSearchLabel` string; its visible placeholder is the separate localized
`emojiPickerSearchPlaceholder` string (English `'Search emoji…'`), overridable per instance with
`searchPlaceholder?: string` (attribute `search-placeholder`). The field turns autocorrection and
spelling checks off. A blank placeholder, from the property
or the string, falls back to the search label, so the field never renders empty; the placeholder
never changes the accessible name. Consumer group labels render verbatim.
Groups returned by the built-in loader carry private provenance, letting their fixed emojibase
headings follow `registerLyraLocale()`/`.strings` through filtering and windowed rendering, including
same-locale `.strings` changes, without exposing localization keys as consumer data. Caller-authored
headings remain literal even when their keys match built-in groups. Empty (the default, before the auto-loader
resolves) renders just the search input and the empty state. `accessibleLabel` (`aria-label`)
forwards a host-supplied accessible name to the internal `role="listbox"` grid. Only omission falls
back to the visible label or localized default; an explicit `aria-label=""` remains empty.
`label: string = ''` — visible label rendered above the
search/grid; unset renders no label chrome. When `label` (or the `label` slot) is set and
`accessibleLabel`/a host `aria-label` is not, the grid's accessible name switches from the
localized default to `aria-labelledby` pointing at the visible label. `hint: string = ''` —
supporting text rendered below the search/grid; unset renders no hint chrome. `errorText: string =
''` (attribute `error-text`) — validation-error text rendered below the hint (overridden by slotted
`error` content when provided); unset renders no error chrome. `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) — `start` puts the
label in an inline-start column beside the field, with the hint and error aligned under it, and
collapses back above the field below `--lr-form-control-label-collapse-inline-size`; see the
shared [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement) guide. `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' = 'm'` —
visual size; scales the glyph and preferred emoji box while every interactive option remains
floored at the shared `--lr-icon-button-size`.
`frame: 'card' | 'plain' = 'card'` (reflected) — the shared container vocabulary: `card` keeps the
padded, filled, bordered picker surface; `plain` removes the background and border and drops
the padding (still settable through `--lr-emoji-picker-padding`), so a picker
inside an `lr-popover`, card or drawer draws only one frame.

**Methods:** `focus(options?)`, `blur()`, and `click()` delegate to the search input/current owned
focus target, plus `getForm()`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)`, and
`resetValidity()` provide the shared form-validation surface. `resetValidity()` clears only
consumer-supplied custom validity and recomputes current intrinsic constraints; it does not change
`value`/`defaultValue`, clear prior interaction state, or force a required-empty picker valid.

**Events:** each emoji pick, including a repeat selection, emits native `InputEvent` `input`, `lr-input`, native `Event` `change`, then
`lr-change`. Both aliases carry `detail: { value, previousValue }`. Listen to `lr-activate` for every pick, including a repeat selection. It carries `{ value }` and follows the value events. `lr-load-error` (no detail,
non-cancelable) fires when the built-in emoji set fails to load. The internal search input's `focus` and `blur`
are relayed once as native `FocusEvent`s preserving `relatedTarget`.
All four native events use the picker's current owner-document realm, including
after adoption. `lr-invalid` (no detail) is emitted once as a cancelable alias when native validity
fails; preventing it also prevents the native `invalid` event that produced it. Programmatic `value`
changes are silent.

**Keyboard:** the grid is a roving-tabindex listbox (a single Tab stop — only the active emoji is
tabbable). ArrowLeft/ArrowRight step the active item backward/forward following reading direction
(swapped under RTL), ArrowUp/ArrowDown move by one visual row (measured from the live wrap layout),
Home/End jump to the first/last item, and Enter/Space picks the active item. The search input is a
`role="combobox"` over the same listbox. ArrowUp/ArrowDown navigate results and Enter picks, while
ArrowLeft/ArrowRight and Home/End keep moving the text caret. Focus stays in the input, with `aria-activedescendant` tracking the active option. Hovering paints through CSS
`:hover` only: the pointer never moves the active item, the tab stop or `aria-activedescendant`.
The active option is revealed by scrolling only the grid, never the page. When a controlled `groups` replacement removes the
focused option, focus moves to the nearest surviving option; when the same item object remains,
its identity wins even if it moved. A replacement never pulls focus away from the search field or
an external control. In a windowed grid, roving navigation materializes an off-window target before
transferring focus, so End and long row jumps never strand focus on a removed virtual row.

**Slots:** `label` (custom label content), `hint` (custom hint content), `error` (custom error
content, overrides the `errorText` attribute when provided).

**CSS parts:** `limit` (input-loss notice), `form-control` (the outer wrapper around label, `base`, error and hint),
`form-control-label` (the visible label), `base`, `search-wrapper` (the row wrapper around
`search` and `search-clear`), `search` (`role="combobox"`), `search-clear` (clears the search
field, replacing the native search-cancel glyph the component resets; rendered only while it has a
value), `grid`
(`role="listbox"`, the scroll viewport), `group-label`, `emoji` (each emoji's own `role="option"`
button; each group's options sit in a `role="group"` named by its `group-label`), `empty` (shown
when the search matches nothing, or when a consumer deliberately opted out
with `groups = []`), `load-error` (the failure surface shown in `empty`'s place when the optional
peer failed to load) with `load-retry` (its Retry button), `hint` (the hint message), `error` (the
error message). The grid scrolls in the block axis and explicitly clips inline overflow, so an
allocation narrower than one option does not introduce a second scrollbar. While windowing is
active the rows are wrapped in `virtual-spacer`
(full-height scroll spacer), `virtual-row` (one absolutely-positioned row), `virtual-label` (an
`aria-hidden` spacer standing in for a row's missing `group-label`), and `virtual-items` (the row's
emoji flex line).

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described under "The required-field marker"
above, not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. With no label text the part is hidden and no glyph is
painted.

**Themeable custom properties:** `--lr-emoji-picker-item-size` (default `--lr-icon-button-size`,
each emoji button's box; scaled by the `size` property), `--lr-emoji-picker-glyph-size` (default
`--lr-font-size-lg`, the font size of the emoji glyph; scaled by the `size` property to keep the glyph
proportional to the item box), `--lr-emoji-picker-gap` (default `--lr-space-2xs`, the gap between
emoji within a windowed row), and `--lr-emoji-picker-row-height` (default
`calc(var(--lr-emoji-picker-item-size) + var(--lr-space-l))`, one windowed row's height).
`--lr-emoji-picker-item-size`, `--lr-emoji-picker-gap`, and `--lr-emoji-picker-row-height` are also
read back in JS to derive columns-per-row and row offsets for the windowed layout,
resolved to real pixels by measuring hidden probe boxes the component's own stylesheet sizes from
those same tokens — so any CSS length unit works, `rem`/`em` and `calc()` included, and the windowed
geometry matches what is painted without expressing the tokens in `px`. The measurement is cached
and re-derived only when the resolved pixels can actually change (a token override applied after the
first render, a theme swap, a root or host font-size change feeding a `rem`/`em` value), never per
frame. `--lr-emoji-picker-search-min-height` (default `auto`),
`--lr-emoji-picker-search-font-size` (default `inherit`),
`--lr-emoji-picker-search-padding-inline` (default `var(--lr-space-s)`) and
`--lr-emoji-picker-search-padding-block` (default `var(--lr-space-xs)`) size the built-in filter
field. `size` does NOT drive them — on this component `size` scales the emoji glyph and item box,
never the form-control ladder — so point the height at `--lr-form-control-height-s` (or any tier of
that ladder) when the filter field has to match a themed search field beside it.
`--lr-emoji-picker-grid-max-height` (default `var(--lr-size-16rem)`) caps the scrolling grid's
block size.

Emoji interaction states are separate: `--lr-emoji-picker-hover-bg`,
`--lr-emoji-picker-keyboard-active-bg`, `--lr-emoji-picker-selected-bg`/
`--lr-emoji-picker-selected-color`, and `--lr-emoji-picker-pressed-bg`, with matching
`--lr-emoji-picker-keyboard-active-outline-color`,
`--lr-emoji-picker-selected-outline-color`, and
`--lr-emoji-picker-pressed-outline-color` hooks for active, selected, and pressed. The legacy
`--lr-emoji-picker-active-bg` remains the fallback for hover and keyboard-active. Hovering or
pressing a selected or keyboard-active cell mixes from that cell's own fill unless the hover or
pressed hook is set. These are inline
`var()` fallbacks rather than host declarations, so values set on any ancestor remain effective.
The committed form `value` alone drives `aria-selected`; roving focus and pointer navigation use
`data-active`, so moving through the grid never falsely changes selection. Forced-colors mode also
distinguishes hover (dashed), active (dotted), selected (solid), and pressed (double) outlines.

Two constraints remain. `--lr-emoji-picker-item-size` is held at the shared
`--lr-icon-button-size` minimum: smaller `size` tier values can still shrink the glyph, but never
the interactive option, and the windowed geometry follows the clamped, painted size. And windowed
rows are absolutely positioned at the row-height
pitch, so `--lr-emoji-picker-row-height` must stay at or above the item size plus the group-label
band (`--lr-space-l`) — the default's own formula — or consecutive rows overlap. Columns per
windowed row are additionally capped at 20 regardless of available width.
The `grid` scroll container also honors the opt-in theme-level
`--lr-theme-scrollbar-width`/`--lr-theme-scrollbar-gutter`/`--lr-theme-scrollbar-color` hooks
(defaults `auto`/`stable`/`auto`, matching its previous unconditional `scrollbar-gutter: stable`) — set any of them on `:root` or any ancestor for
one declaration to retheme every internal scroll container in the library.

**Optional peer dependency:** install `emoji-picker-element-data` with
`pnpm add emoji-picker-element-data` for the built-in auto-loaded default emoji set — omit it and
supply `groups` directly instead. The loader never throws; it leaves `groups` empty and logs one
development-only `console.warn` that names the cause: the peer **is not installed** (its module cannot be resolved)
or it **was found but could not be loaded or validated** (a network or JSON/import-attribute error,
an incompatible version, or a module without the expected data array). The picker then **fails
closed and visibly**: the grid renders a distinct localized `[part="load-error"]` surface instead
of the ordinary `[part="empty"]` message — `emojiPickerPeerMissing` ("Emoji are not available.")
for a missing peer, `emojiPickerLoadError` ("Could not load emoji.") with the `load-retry` button
for a failed one — so a skipped install is distinguishable at a glance from a broken one, a
genuine zero-match search or a deliberate `groups = []` opt-out. It announces the same message once
through the document's shared assertive live region (not a shadow-root `role="alert"`, which
announces unreliably) and emits `lr-load-error` (no detail) in both cases. A failed load is not
cached: the `load-retry` button (or a later locale change) loads again, and a successful retry
clears the failure. Activating Retry from the keyboard moves focus to the search field, since the
button leaves with the failure surface. No Retry button is offered for a missing peer, since retrying cannot install
it. Assigning `groups` also clears it. The adapter buckets the peer's flat
entry list by numeric group id and returns only the public `{ key, label, emojis }` shape. The picker
privately maps auto-loaded group ids 0–9 to the existing `emojiPickerGroup*` locale strings; override
those through `registerLyraLocale()` or `.strings`. An unknown future group id uses `Group {id}`.
A consumer group whose `label` is blank (whitespace only) is headed `Group {key}` with its own key;
consumer keys never take a built-in heading.

**Additional API surface:**

- `--lr-emoji-picker-control-gap` — Gap between field sections. Default: `var(--lr-space-xs)`.
- `--lr-emoji-picker-search-clear-gap` — Gap between the search field and the clear button inside
  `search-wrapper`. Default: `var(--lr-space-xs)`.
- `--lr-emoji-picker-radius` — Outer picker corner radius. Default: `var(--lr-radius)`.
- `--lr-emoji-picker-padding` — Padding of the picker surface (`[part="base"]`). Default: `var(--lr-space-s)`; `frame="plain"` reads it with a `0` fallback.
- `--lr-emoji-picker-bg` — Background of the picker surface. Default: `var(--lr-color-surface)`; `frame="plain"` stays transparent.
- `--lr-emoji-picker-border-color` — Border color of the picker surface. Default: `var(--lr-color-border)`; `frame="plain"` draws no border.
- `--lr-emoji-picker-item-radius` — Search and emoji corner radius. Default: `var(--lr-radius-xs)`.
- `--lr-emoji-picker-search-border-color` — Resting search border color, independent of the hover
  color below. Default: `var(--lr-color-border)`.
- `--lr-emoji-picker-search-fill` — Resting search background. Default: `var(--lr-color-surface)`.
- `--lr-emoji-picker-search-hover-border-color` — Search hover border. Default: `var(--lr-color-brand)`.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` on the search
  field while it is focused. One name for every field-shaped control in the library, so a halo is
  configured once instead of per component; additive to the existing focus outline. Default: `none`.

Further custom properties:

- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-form-control-height`: Field height the `label-placement="start"` label aligns its first line with.
- `--lr-form-control-label-inline-size` (default `30%`): Label column width while `label-placement="start"`; `auto` sizes the column to the label text.
- `--lr-form-control-label-gap`: Space between the label and the field: the label column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a label above the field (default `var(--lr-space-xs)`).

## `lr-rubric-form`

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

A configurable annotation rubric (LangSmith annotation-queue style): score, category, and
freeform-comment keys with a submit-and-next flow for working through an eval queue. Each
`RubricKey.type` routes to an existing sibling control: `score` renders `<lr-segmented>` or
`<lr-slider>`; `category` renders `<lr-select>` or `<lr-checkbox-group>` (`multiple`); `comment`
renders `<lr-textarea>`. Importing the element registers the score and comment controls; the
select and checkbox controls register when a category key first renders, and `updateComplete`
waits for them, so a score-and-comment rubric never downloads them. The `base` part is an accessible `role="group"`: aggregate label, hint,
and error chrome is linked to that same-shadow role. A host `aria-label` wins by attribute presence
(including an explicitly empty value), while each key retains its field-level name.
Both score branches format visible numeric labels with the effective locale (including non-Latin
digits); segmented item values and submitted rubric values remain stable raw numbers/strings.
A multi-point score renders segmented only when its bounds are safe integers; bounds past
`Number.MAX_SAFE_INTEGER` render the slider, since neighbouring scores would collide. A disabled rubric disables the segmented group itself, so its `role="radiogroup"`
reports `aria-disabled="true"`.

Host `aria-describedby` references resolve in the host's root and precede local hint/error guidance
on that aggregate group. Target replacement, removal, reinsertion, reconnection and document
adoption keep the relationship current. Aggregate guidance is not copied to every child field; each
retains its own description/error ownership. Removing `label` or `hint` safely removes the copy
while retaining native attribute-removal property readback, including `null`; explicit empty and
later replacement strings remain supported.

Replacing `value` after a multiple-category user edit reconciles the actual checkbox checked states,
group value and submitted JSON, including when replacement happens in the same task. These parent
writes use live child state, leave child reset-default/dirty semantics intact, and emit no user-edit
events.
When replacing `keys` together with `value` or `defaultValue`, the form applies the replacement
schema regardless of the order of the bindings.

**Properties:** `keys: readonly RubricKey[] = []` (attribute: false), where the exported immutable
discriminated union is `ScoreRubricKey | CategoryRubricKey | CommentRubricKey`. Keys use nonblank
first-wins identity and retained valid spelling is not rewritten. Shared fields are
`key`, `label?`, `description?`, and `required?`; only scores expose `min?`/`max?`/`step?`, only
categories expose readonly `RubricKeyOption[]` plus `multiple?`, and only comments expose
`placeholder?`. Each `RubricKeyOption` also accepts an optional `icon?: unknown` -- a decorative
leading visual rendered into `<lr-option>`'s `start` slot in the single-select branch, or inline
before the label in the multiple-select `<lr-checkbox>` branch, inert and `aria-hidden` either way,
matching `LyraFilterBarOption.icon`. Runtime schema normalization retains the first occurrence of each nonempty key and
rejects malformed rows. At most the first 500 valid keys are admitted (from the first 10,000 source
positions): `keys` reads back that admitted schema, values for discarded fields are dropped like any
undeclared field, and a localized `limit` notice follows the fields. `value: RubricValue = {}` is a defensive readonly snapshot and
`defaultValue: RubricValue = {}` is its explicit form-reset baseline (both attribute: false).
`itemId: string = ''`
(attribute `item-id`, reflected; an empty id and an empty `name` leave no attribute),
`hasNext: boolean = false` (attribute `has-next`, reflected), `skippable:
boolean = false`, aggregate `label: string = ''`, `hint: string = ''`, `errorText: string = ''` (attribute
`error-text`), SSR presence hints `withLabel: boolean = false` / `withHint: boolean = false`
(attributes `with-label` / `with-hint`), and the shared form properties `name` and `disabled`.
`errors: Readonly<Record<string, string>>` is a frozen effective validation-message snapshot:
intrinsic messages use their rubric key and a consumer-owned whole-form rejection uses `base`.
Intrinsic messages, `validationMessage` and the rendered field errors follow `locale`/`lang`,
registered catalog and `strings` changes.
`customError: string | null` reflects through `custom-error` for that rejection.

Every value path — direct writes, child edits, schema changes, state restoration, reset, events,
rendering, validity, and FormData — uses one canonical object. Finite scores clamp and snap to the
current range/step; a wide slider score without an explicit default records its rendered, snapped
midpoint in both `defaultValue` and the pristine live value, while segmented scores remain
unselected. Nonfinite scores are absent; categories retain only current option values (and their
available occurrence counts); comments must be strings; undeclared keys are dropped. This prevents
a rendered value, public readout, validity result, and submitted JSON from disagreeing.
`form.reset()` restores a fresh clone of `defaultValue`, clears touched/error-reveal state, and
preserves any consumer `setCustomValidity()` message. Changing `defaultValue` updates a pristine
live value but never overwrites a dirty edit.

**Slots:** `label` — aggregate rubric label before the fields; `hint` — aggregate supporting text;
`error` — aggregate validation content; `actions` —
extra host controls rendered in the footer beside Submit/Skip.

**Rebinding:** re-binding the same `keys`, `value` or `defaultValue` object (every Lit parent render does) is ignored, so the reviewer's entries survive; assign a new object to replace the value.

**Events:** rubric-owned native `input` and `change` notifications precede their `lr-input`
and `lr-change` aliases. Both carry `{ value, previousValue }` snapshots of the aggregate form.
The native events carry no detail, so read the aggregate `event.target.value`.
`lr-validity-change` (frozen
`detail: { valid, errors }`, deduplicated on effective native validity including consumer custom
errors and own/fieldset validation barring), `lr-submit` (`detail: { value, itemId }`), and `lr-skip`
(`detail: { itemId }`, `skippable` only). `lr-invalid` (no detail) is the one bubbling/composed,
cancelable alias emitted when the complete rubric fails a native validity check; preventing it also
suppresses the native event's default validation UI.
Native and prefixed input/change events from the composed child controls are contained, as are their
`lr-change-request` and `lr-checkbox-group-toggle-request` proposals, the category select's popup
`lr-show`/`lr-after-show`/`lr-hide`/`lr-after-hide` lifecycle and child `lr-invalid` events; consumers
above the rubric receive only the rubric-owned aggregate event shape. Ctrl/Cmd+Enter submits only
while the rubric is enabled and has fields, and is otherwise left to other listeners.

**Methods:** `getForm()` returns the owning form. `setCustomValidity(message)` sets or clears a
form-level error no per-key rule can
express ("this item was already annotated by someone else"): a non-empty message raises
`customError` and blocks submission, `''` restores the rubric's own computed validity — unanswered
required keys, and any key with an unsupported `type`, still hold it invalid. It is whole-control
state exposed as `errors.base`, rather than being attributed to one rubric key. It survives every
`value`/`keys` write and a form reset. When
`errorText` is empty, the current custom-validity message is rendered in the aggregate error region;
clearing it hides that region unless the `error` slot supplies other content. While the rubric is
barred from validation (own `disabled` or a disabled ancestor fieldset) it shows no custom-validity
message or field errors, `errors` is empty, and `reportValidity()` reveals nothing and does not count
as interaction. `reportValidity()` on a validating rubric always counts as interaction, so
`:state(user-valid)` and `:state(user-invalid)` follow for a valid rubric and for one held invalid
only by a custom error; a new `itemId` or a form reset makes it pristine again.
`click()` forwards to the active field (the same one a submit-and-next transition auto-focuses):
the first field that renders something focusable, skipping unsupported fields and an option-less
multiple category, and waiting for a newly rendered or still-registering control before focusing it
unless focus moved elsewhere, the rubric was disabled, moved or adopted, or a newer focus request
started meanwhile. The host therefore behaves like a single control under both
a `<label>`-driven and a programmatic click.
`focus(options?)` moves focus to that same active field, matching `click()`'s target; this is also
what lets the native `autofocus` attribute reach the rubric. Call `blur()` to release focus from
the currently focused editor.

**CSS parts:** `base` (the outer `role="group"` wrapper), `form-control` (aggregate chrome wrapper),
`aggregate-label` / `form-control-label`, `fields` / `form-control-input`, `aggregate-hint` /
`form-control-help-text`, `aggregate-error` / `form-control-error`, `field` (one key's wrapper),
`label`, `description`, `scale` (the
rendered score/category/comment control's wrapper), `error` (a field-level validation message),
`footer`, `submit`, `skip` (only rendered when `skippable`), `empty` (shown when `keys` has no
entries), `limit` (the notice shown when `keys` holds more than 500 valid fields), and `unsupported`
(the fallback note for a key whose `type` is outside the three supported ones).

Field-level `error` content is ordinary visible validation text, not a shadow live region. Score
controls compose the current message into the semantic control's accessible name; category/comment
controls use their own same-shadow label/error plumbing. `reportValidity()` therefore reveals and
focuses the error once without an additional `role="alert"` announcement.

**The required marker.** Required score and unsupported fields own their visible label, so the
shared marker is rendered there. Required category and comment fields retain the marker from their
own `lr-select`/`lr-checkbox-group` or `lr-textarea` label instead; the rubric never adds a second
glyph. `--lr-form-control-required-content` (a quoted CSS `content` string; `''` suppresses it),
`--lr-form-control-required-color` (default `var(--lr-color-danger)`), and
`--lr-form-control-required-offset` (default `0`) retune the same marker across every required
field.

**Themeable custom properties:** Submit rest uses `--lr-rubric-form-submit-bg`,
`--lr-rubric-form-submit-border-color`, and `--lr-rubric-form-submit-color`; its hover and pressed
paint use `--lr-rubric-form-submit-hover-bg`, `--lr-rubric-form-submit-hover-border-color`,
`--lr-rubric-form-submit-active-bg`, and `--lr-rubric-form-submit-active-border-color`. Skip rest uses
`--lr-rubric-form-skip-bg`, `--lr-rubric-form-skip-border-color`, and
`--lr-rubric-form-skip-color`, with `--lr-rubric-form-skip-hover-bg` and
`--lr-rubric-form-skip-active-bg` for its pointer states. All preserve the existing shared-token
and color-mix treatments as fallbacks. Disabled actions still dim through `--lr-opacity-disabled`,
the same library-wide token every other disabled control reads.

Further custom properties:

- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-locale-picker`

The locale search field uses native first-strong text direction when populated. An empty field inherits direction. Explicit host `dir="ltr"` or `dir="rtl"` overrides value-based direction. Labels and controls follow the surrounding layout.

`--lr-locale-picker-trigger-radius` rounds the trigger only; unset it follows `--lr-locale-picker-radius`, which keeps rounding the listbox and options.

`--lr-locale-picker-listbox-min-inline-size` (default `var(--lr-size-12rem)`) is the options
popover's minimum inline size, still capped by the viewport, the space beside the trigger and the
popover's `28rem` maximum.

Under a coarse pointer the editable text is floored at `--lr-form-control-touch-font-size-min`
(default `16px`; `0px` opts out) so mobile Safari does not zoom on focus; see [Touch font floor](shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A closed-list locale switcher over the library's own locale registry. First-party invention (no
Web Awesome equivalent). With `locales` unset (the default), the offered rows are exactly
`getRegisteredLyraLocales()` — every locale with strings registered via `registerLyraLocale()`,
plus `en` — kept live via `subscribeLyraLocaleRegistry()`. Built directly on `lr-select`'s
trigger-button/`aria-activedescendant` listbox technique, not composed from it. Opening makes the
committed locale the active row and scrolls it into view (nothing is active while no locale is
committed); the active row is revealed by scrolling only the listbox, below the sticky search field.
Optional `searchable` adds a text filter; free text never becomes a locale selection.

Host `aria-describedby` references resolve onto the role=combobox trigger before its local error and
hint guidance. The relationship tracks missing IDs, target replacement, removal/reinsertion,
reconnect, and document adoption. Removing `label`, `hint`, or `error-text` safely omits that
content while leaving native `null` property readback unchanged; explicit empty strings remain empty
and later supplied text renders normally.

Public `--lr-locale-picker-*` theme inputs stay undeclared on the host, so an ancestor theme
wrapper can override size-tier fallbacks; a value set directly on the element still wins.
The listbox retains its 12rem baseline minimum when space permits, but caps that minimum by its
existing viewport limit so enlarged text cannot force the menu beyond the viewport. Long option
labels keep their full accessible text while the visible label truncates within the bounded menu.

**Properties:**

- `locales?: LyraLocaleCatalog` (attribute: false) — `LyraLocaleCatalog = readonly string[] |
readonly LyraLocaleEntry[]`, `LyraLocaleEntry { tag: string; label?: string; country?: string }`.
  `undefined` (the default) auto-discovers the registry; every supplied array (either form),
  including an authoritative `[]`, overrides it entirely — a curated subset, custom order,
  custom labels, or a locale offered before its strings are registered. An entry's `label` overrides
  the derived `localeNativeName(tag)` endonym only when it is non-blank; an explicitly blank (or
  whitespace-only) `label` is treated the same as an omitted one and still falls back to
  `localeNativeName(tag)`. The pinned endonym table is read by own key only, so a tag such as
  `constructor` or `__proto__` falls back to the tag itself. Derived endonyms resolve lazily: a closed picker resolves only the
  locale its trigger shows (nothing when that row has a non-blank `label`), and the other rows
  resolve when the listbox opens, or when closed typeahead or the search filter needs them, then
  stay cached until `locales` or the registry changes. Supplying `{ tag, label }` rows therefore
  keeps `Intl.DisplayNames` out of the closed first render entirely. Names never reorder rows; the
  catalog order is the displayed order. Explicit catalogs are
  capped at the first 512 source entries, cloned and frozen at assignment; mutate a new array/entry
  and reassign it to update the list. The localized `limit` part reports omitted input through
  `localePickerInputLimit`. Closed listboxes contain no option rows after their exit transition;
  the trigger still resolves the selected label. `country` (ISO 3166-1 alpha-2 or alpha-3) overrides a row's derived flag — e.g.
  showing Lebanon's flag for an `'ar'` row instead of the library's default Saudi Arabia mapping;
  only available on the `{tag,label,country}` object form, not the bare `string[]` form. Replacing
  the catalog while the listbox is open keeps keyboard navigation valid: an active row beyond the
  new end is rehomed to the last remaining row. Arrow/Home/End/typeahead changes scroll the active
  owned option into nearest view after render; replacement and disconnect cancel stale scrolls.
- `searchable: boolean = false` — add a search field inside the open menu. Substring matching
  ignores case and accents across language tags, native names, English names, localized names and
  caller labels; for example, `german` finds Deutsch even in a French interface, where `allemand`
  also matches. Filtering emits no selection events and does not invoke a
  locale loader. A printable key on the closed trigger opens the menu with that character as the
  filter and its first match active, so Enter commits it; if a listener vetoes that `lr-show`, the
  typed filter is discarded. Arrow keys and Enter select an offered match; ordinary text editing and IME
  composition remain native. Escape clears any nonempty filter first, including whitespace, while
  keeping the menu open and preserving focus. Escape with an empty filter closes and restores
  trigger focus. Composing Escape leaves the filter and menu unchanged. Empty results show
  localized guidance. Closing, disabling, resetting,
  reconnecting or turning search off clears unfinished filtering. The default keeps the existing
  compact list without an input.
- `autocomplete: string = 'off'`, `inputMode: string = ''` (attribute `inputmode`),
  `enterKeyHint: string = ''` (attribute `enterkeyhint`), `spellcheck: boolean = false`,
  `autocapitalize: string = ''`, `autocorrect: boolean = true` — native guidance for the filter. The
  filter carries no `autocorrect` hint until one is set, and writes also take the
  `'off'`/`'false'` strings.
  The readonly `input: HTMLInputElement | null` exposes it in searchable mode. After directly
  editing `input.value`, dispatch a native `input` event to update the matches.
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-popover>`:
  always shows the open listbox in the browser top layer, placed `fixed` whatever the positioning
  strategy resolves to, so it paints above a sibling surface stacked higher than a `z-index`ed fixed
  or sticky header, toolbar or rail it sits in (see the `<lr-popover>` `topLayer` documentation in
  `llms/components/lr-popover.md`). Anchoring, RTL placement, focus, Escape and the transitions are
  unchanged and no DOM node moves; it leaves the top layer once it settles closed. Unset, promotion happens only
  when a trapping ancestor forces it.
- `withoutFlags: boolean = false` (attribute `without-flags`) — omits each row's leading
  `<lr-flag language={tag} fidelity="compact">` (or `<lr-flag country={country} fidelity="compact">`
  when the entry sets `country`) and the trigger flag entirely (not just visually).
- `triggerDisplay: LyraLocaleTriggerDisplay = 'flag-label'` (attribute `trigger-display`) —
  `'flag' | 'label' | 'flag-label'`. The default keeps the flag, label and chevron. `label`
  omits only the trigger flag; the menu keeps its flags and endonyms. `flag` centers the flag in
  a square and hides the visible label and chevron. The `trigger-label` remains available to
  assistive technology and describes the trigger's current language; its accessible name still
  follows `label`/the host `aria-label`. The square uses the shared/scoped trigger height with a
  24px floor. `withoutFlags` retains visible text in every mode. Selection, keyboard navigation,
  form values and the uncommitted effective-locale preview keep their usual behavior.
- `optionDisplay: LyraLocaleOptionDisplay = 'label-tag'` (attribute `option-display`) —
  `'label' | 'label-tag'`. The default renders each option row as the locale's label above its raw
  BCP-47 tag. `'label'` renders the label alone and **omits the `option-tag` element from the DOM**
  rather than hiding it with CSS — a visually hidden tag would still join the row's accessible name
  and would still be matched by `::part(option-tag)`, so under `'label'` that part matches nothing
  at all. The trigger, the row flags, `withoutFlags`, selection, keyboard navigation and form values
  are identical in both modes; only the option rows change.
- `value: string = ''` — the **committed** selection (form value, drives `lr-change`). While `''`
  and untouched, the trigger _displays_ `effectiveLocale` as a preview label, but
  `checkValidity()`/`required` are governed by the real `value`, which stays `''` until a real
  commit — mirrors a native `<select>` showing its first option's text without that being a
  committed selection.
- `defaultValue: string = ''` (attribute `value`, reflected) — the current reset default. Live
  `value` writes are non-reflecting and dirty; later default/attribute changes cannot overwrite
  them until `form.reset()` restores the current default.
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message.
- `required: boolean = false`, `disabled: boolean = false`, `name: string = ''` — standard
  form-associated properties. Clearing `name` removes the attribute. `checkValidity()` and
  `reportValidity()` recompute validity first; `reportValidity()` counts as interaction only while
  the picker is not barred (own `disabled` or a disabled ancestor fieldset).
- `label: string = ''`, `hint: string = ''`, `errorText: string = ''` (attribute `error-text`) —
  same opt-in form-control chrome as `lr-select` (props + matching named slots + parts); unset
  renders none of it.
- `open: boolean = false` (reflected).
- `size: LyraSize = 'm'` (reflected) — the same full scale as `lr-select`, accepting
  `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`.
- `appearance: LyraAppearance = 'outlined'` (reflected once set; the default stays absent from
  markup) — the shared fill vocabulary. Unset, the trigger keeps its bordered surface.
  `'plain'` drops the fill and edge and paints rest, hover, press and the keyboard focus ring
  exactly like a plain `lr-icon-button`, reading the same `--lr-icon-button-bg`,
  `--lr-icon-button-hover-bg` and `--lr-icon-button-active-bg` theme inputs, so a flag-only trigger
  shares one resting look with neighbouring icon launchers. `'filled'`/`'filled-outlined'` use the
  raised surface and `'accent'` the brand fill with on-brand text, as on `lr-select`. The
  `--lr-locale-picker-trigger-fill`, `-border-color`, `-hover-bg` and `-hover-border-color` hooks
  still win in every appearance; the open border and disabled treatment are unchanged.

  ```html
  <lr-locale-picker appearance="plain" trigger-display="flag" aria-label="Language"></lr-locale-picker>
  ```

**Lazy catalogs:** `localeLoader?: LyraLocaleLoader` is an optional, property-only callback. When
unset, selection commits synchronously without loading a catalog. Set it to `loadLyraLocale` from
`@aceshooting/lyra-ui/locale-loader.js` to import the selected built-in catalog before committing.
The loader accepts exact shipped canonical tags (equivalent casing/underscores normalize), shares
concurrent requests, and clears its promise cache after rejection. `en` needs no import; an unshipped
regional tag rejects instead of claiming a translation. Importing the helper does not load a catalog
or select the page locale. Supply an explicit `locales` list to offer catalogs before registration.

```js
import { loadLyraLocale } from "@aceshooting/lyra-ui/locale-loader.js";
import "@aceshooting/lyra-ui/components/lr-locale-picker.js";
const picker = document.querySelector("lr-locale-picker");
picker.locales = ["en", "fr", "de"];
picker.localeLoader = loadLyraLocale;
```

The unset callback preserves synchronous selection. A vetoed request never invokes the loader.
While loading, the previous value stays committed and the trigger exposes `aria-busy`; a visible
localized status and light-DOM announcement explain progress. Failure retains the value, emits
`lr-load-error` with `detail: { value, error }` (the failed locale and the rejection reason), and offers
Retry through a fresh callback invocation. Browsers may cache failed native module fetches, so
Retry does not guarantee another network request. Retain the current locale and failure guidance;
if a native import remains failed after connectivity returns, offer a user-initiated page reload
after preserving unsaved work, or use an application-owned recoverable `localeLoader` transport.
The picker never reloads automatically. An open listbox places above or below the full control and its
failure guidance, including when `top-layer` is enabled, so it cannot cover Retry. Dismissing and
reopening the listbox retains the failure guidance and the reachable retry action.
New selection, host value/catalog/loader writes, reset, disablement,
disconnect or adoption cancel ownership of an old completion. Dynamic imports themselves may still
finish and register messages. No raw loader error is shown. Style the status with `load-status` and
the retry button with `load-retry`.

**Popup lifecycle:** `lr-show` and `lr-hide` announce an ordinary change to `open` before
rendering and are cancelable; preventing one retains the previous popup state. `lr-after-show`
follows successful placement and the opening transition; `lr-after-hide` follows closing and
removal from layout. All four carry `null` detail and bubble across shadow roots. Initial markup
emits no lifecycle events. Rapid reversals suppress obsolete after-events. Disabling or removing
an open picker forces its close: `lr-hide` is then non-cancelable. Removal cancels pending
after-events and emits no detached `lr-after-hide`; reconnection starts closed.
These notifications report popup visibility independently of locale value changes.

**Events:** popup visibility emits `lr-show`, `lr-after-show`, `lr-hide` and `lr-after-hide`
as described above. `lr-change-request` is cancelable and carries `{ value, previousValue, direction }`
before the selected value, popup, or global locale changes. Prevent it to keep all three unchanged;
a synchronous host value assignment also takes precedence. On acceptance, the component sets
`value`, closes the popup, applies `setLyraLocale(value)`, then emits non-cancelable native `input`,
`lr-input`, native `change` and `lr-change` (the prefixed pair carries the captured values and the
direction resolved after any catalog load). Preventing the notifications has no effect. Picking the
locale that is already committed and already the page locale only closes the popup: no request,
event or `setLyraLocale()` call. `focus`/`blur` relay once from the
trigger as native `FocusEvent`s preserving `relatedTarget`. `lr-invalid` is the single
bubbling/composed, cancelable alias of a failed native validity check. `lr-load-error`
(`{ value, error }`) reports a `localeLoader` rejection for a picked locale; the previous value
stays committed and a retry control is shown.

`direction` (`'ltr' | 'rtl'`, typed as `LyraLocaleDirection`) is the picked locale's writing
direction, resolved through `getLyraLocaleDirection(value)` — a catalog's declared
`registerLyraLocale(tag, strings, { dir })` first, then `Intl.Locale`'s text-info surface where the
engine has it, then `'ltr'`. It is present on both `lr-change-request` and `lr-change`, and it is carried
precisely so applying the direction is a one-liner instead of an application-maintained table of RTL
tags:

```js
picker.addEventListener("lr-change", (e) => {
  document.documentElement.lang = e.detail.value;
  document.documentElement.dir = e.detail.direction;
});
```

The component still never writes `lang`/`dir` itself — a picker does not own the page — but it no
longer leaves the host to work the direction out. `getLyraLocaleDirection()` is exported from
`@aceshooting/lyra-ui/localization.js` for the same lookup outside an event handler (a persisted
choice applied on boot).

**Methods:** `focus(options?)`, `blur()`, and `click()` — all forward to the internal trigger
button and synchronously no-op under direct or fieldset disablement, same convention as
`lr-select`'s identical trio. `setCustomValidity(message)` sets or clears
a consumer-supplied error ("that locale is not enabled for your account"): a non-empty message
raises `customError` and blocks submission, `''` restores the picker's own computed validity so a
required picker with nothing committed goes back to `valueMissing`. It survives every
`value`/`required` change and a form reset. `getForm()` returns the browser-resolved owning form.

The open list is a nonmodal overlay: only its topmost owner handles Escape and outside pointer
dismissal; Escape clears an unfinished search first, then closes and restores the trigger, while
Tab keeps ordinary document navigation. Disconnect or
cross-document adoption closes it. A required, uncommitted value recomputes its intrinsic localized
message when `.strings` or the effective locale changes; an author custom-validity message retains
priority until cleared.

Failed positioning closes the list with a non-cancelable `lr-hide` notification, then
`lr-after-hide` once it leaves layout. This includes replacement positioning after the list has
opened. A fresh opening retries positioning; an obsolete failure preserves newer geometry.
Ordinary connected closes remain cancelable.

**Slots:** `label`, `hint`, `error`.

**CSS parts:** `limit` (input-loss notice), `form-control`, `form-control-label`, `trigger`,
`trigger-flag` (the trigger's leading `<lr-flag>` for the current value, present only while
`withoutFlags` is off and `triggerDisplay` is not `label`), `trigger-label` (the current language,
visually hidden in flag-only mode), `listbox`, `option`, `option-flag` (present only while `withoutFlags` is off),
`option-label`, `option-tag` (the row's secondary line — the raw BCP-47 tag; rendered only while
`optionDisplay` is `label-tag`, and absent from the DOM entirely under `optionDisplay="label"`),
`expand-icon`,
`hint`, `error`, `load-status` (the optional localized loading or failure message), and
`load-retry` (the retry button shown after a locale load fails), `search-input` (the opt-in
filter) and `empty` (the no-match message). Search uses the localized `localePickerSearchLabel`
and `localePickerEmpty` string keys.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described under "The required-field marker"
above, not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. The part is rendered only when there is label text, so an
unlabelled picker paints no stray glyph.

**Themeable custom properties:** `--lr-locale-picker-trigger-padding`,
`--lr-locale-picker-trigger-min-height`, `--lr-locale-picker-trigger-height` (unset by default, a
floor-only escape hatch — set a length to both floor and cap the trigger),
`--lr-locale-picker-font-size`, `--lr-locale-picker-expand-size` (all scaled by `size`), and
`--lr-locale-picker-trigger-hover-bg`, `--lr-locale-picker-open-border-color`,
`--lr-locale-picker-option-active-bg`, `--lr-locale-picker-option-selected-border-color`,
`--lr-locale-picker-option-selected-color`, and
`--lr-locale-picker-option-selected-font-weight`. The state hooks fall back to the previous brand,
quiet-brand, and semibold semantic tokens.

The listbox is a floating surface and paints from the **shared overlay-surface family** (16.0.0):
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`), none of
them declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints
this listbox together with every other floating surface. `--lr-overlay-radius` reaches the listbox
only as the middle arm of this component's own `--lr-locale-picker-radius`, which still wins when
set: a component-scoped override outranks the shared family, never the other way round.
The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this listbox belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` (16.0.0) — the listbox reads this same cascading `absolute`/`fixed`
override documented on `<lr-popover>` when it is (re)positioned, falling back to its own `fixed`
default when nothing is set. There is no per-instance `positioning-strategy` property on
`<lr-locale-picker>`; set the custom property on `:root`, a theme, or one clipping ancestor to
change every unset locale picker beneath it.

More themeable custom properties: `--lr-form-control-label-line-height` (default `inherit`): Line
height of the field label.

**Optional peer deps:** none directly — each row's `<lr-flag>` degrades to an empty render (no
peer warning duplication; `lr-flag` itself already logs one) when the optional
`@aceshooting/lyra-flags` package isn't installed and `withoutFlags` is left off.

A compact header can set `trigger-display="flag"` and
`--lr-locale-picker-trigger-height: 2.25rem` for a 36px square at the usual 16px root size.
Import `@aceshooting/lyra-ui/components/media/flag/flag-peer.js` to register the optional flag
resolver. Menu labels stay visible; a per-entry `country` override also reaches the compact trigger.

Option rows keep at least `--lr-size-3rem` (normally `3rem`, or 48px at a 16px root size),
including `option-display="label"`, compact density, and a small flag trigger. Block padding is
`--lr-space-s`; long native labels wrap and rows grow with the text. Larger medium/current control
height tokens and the optional tag line can also grow rows beyond that floor. The listbox keeps
its scrolling height limit; `size` controls the trigger rather than shrinking language choices.

```html
<lr-locale-picker label="Language"></lr-locale-picker>
<script type="module">
  import { registerLyraLocale } from "@aceshooting/lyra-ui/localization.js";
  registerLyraLocale("fr", { close: "Fermer" });
  document
    .querySelector("lr-locale-picker")
    .addEventListener("lr-change", (e) => console.log(e.detail.value));
</script>
```

**Known gotchas:**

- selecting a row applies `setLyraLocale()` itself unless the listener calls
  `event.preventDefault()` on `lr-change-request` — it does not touch
  `document.documentElement.lang`/`dir`. Applying those is still the host's job, but the direction
  is no longer the host's to _derive_: read `event.detail.direction` (or call
  `getLyraLocaleDirection(tag)`), rather than keeping a hand-maintained list of RTL tags.
- search filters the offered catalog only; it never creates a locale from free text. Enable
  `searchable` for long language lists.
- arrow-key navigation is vertical-only (Home/End/ArrowUp/ArrowDown); there is no
  ArrowLeft/ArrowRight remap under RTL, since there is no horizontal axis to remap.

**Applying a successfully loaded locale to the document.** Use the `localeLoader` example above
for catalog loading, failure and retry. The successful `lr-change` notification can synchronize
the document's language and direction after the picker commits:

```js
picker.addEventListener("lr-change", (event) => {
  document.documentElement.lang = event.detail.value;
  document.documentElement.dir = event.detail.direction;
});
```

Application-authored catalogs can supply their own `localeLoader` callback. It should resolve
only once it has registered the requested messages; it must not change the active locale itself.

**Additional API surface:**

- `--lr-locale-picker-gap` — Trigger and option child gap. Default: `var(--lr-space-xs)`.
- `--lr-locale-picker-radius` — Trigger/listbox/option corner radius. Default: `var(--lr-form-control-radius)`.
- `--lr-locale-picker-trigger-hover-bg` — Trigger hover background. Default: `var(--lr-color-brand-quiet)`.
- `--lr-locale-picker-open-border-color` — Open trigger border color. Default: `var(--lr-color-brand)`.
- `--lr-locale-picker-trigger-fill` — Resting trigger background. Default: `var(--lr-color-surface)`.
- `--lr-locale-picker-trigger-border-color` — Resting trigger border color. Default:
  `var(--lr-color-border)`.
- `--lr-locale-picker-trigger-hover-border-color` — Trigger border color under the pointer. Default:
  the resting `--lr-locale-picker-trigger-border-color`, so an unset hook leaves the hovered border
  exactly where it has always been.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` while the
  trigger is focused or open. Default: `none`. Additive — the focus outline and the open border are
  never replaced by it.
- `--lr-locale-picker-option-selected-border-color` — Selected option border. Default: `var(--lr-color-brand)`.
- `--lr-locale-picker-option-selected-color` — Selected option text. Default: `var(--lr-color-brand)`.

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## Consumer integration notes

For `lr-input`, `lr-time-input`, and `lr-checkbox-group`, host `aria-describedby` is projected to
the semantic native control before built-in hint, error, and required-description ids. Host
`aria-labelledby` deliberately does not project: the native label or fieldset legend remains the
single name owner. This lets an application add external descriptions without replacing the
component's visible form label.

## Exported TypeScript contracts

These named interfaces and helper signatures are available to typed integrations. They are grouped by capability so the component sections above can stay focused.

- **`components-forms-checkbox-group-checkbox-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/checkbox-group/checkbox-group.class.js`.
  `LyraCheckboxGroupToggleRequestDetail {
    readonly value: readonly string[];
    readonly previousValue: readonly string[];
    readonly option: LyraCheckbox;
  }`

- **`components-forms-color-picker-color-core-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/color-picker/color-picker.class.js`.
  `LyraColorHsva {
    h: number;
    s: number;
    v: number;
    a: number;
  }`

- **`components-forms-color-picker-color-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/color-picker/color-picker.class.js`.
  `LyraColorPickerSwatch {
    color: string;
    label?: string | undefined;
    disabled?: boolean | undefined;
    icon?: unknown;
  }`

- **`components-forms-combobox-combobox-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxFilterDetail {
    value: string;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxSourceResult {
    readonly rows: readonly ComboboxSourceRow[];
    readonly total?: number;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxSourceRow {
    readonly value: string;
    readonly label: string;
    readonly sub?: string;
    readonly html?: string;
    readonly icon?: unknown;
    readonly start?: unknown;
    readonly end?: unknown;
    readonly badge?: string | number;
    readonly title?: string;
    readonly accessibleLabel?: string;
    readonly data?: unknown;
    readonly dotColor?: string;
    readonly group?: string;
    readonly disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `LyraComboboxObjectValidator {
    observedAttributes?: string[];
    checkValidity: (input: never) => LyraComboboxObjectValidatorResult;
    message?: string | ((input: never) => string);
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `LyraComboboxObjectValidatorResult {
    message: string;
    isValid: boolean;
    invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxOption {
    readonly value: string;
    readonly label: string;
    readonly html?: string;
    readonly disabled?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/combobox/combobox.class.js`.
  `ComboboxRequest {
    readonly query: string;
    readonly signal: AbortSignal;
  }`

- **`components-forms-date-picker-date-input-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-input.class.js`.
  `LyraDateInputObjectValidator {
    observedAttributes?: string[];
    checkValidity: (input: never) => LyraDateInputObjectValidatorResult;
    message?: string | ((input: never) => string);
  }`
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-input.class.js`.
  `LyraDateInputObjectValidatorResult {
    message: string;
    isValid: boolean;
    invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
  }`

- **`components-forms-date-picker-date-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js`.
  `DateRange {
    from: Date | null;
    to: Date | null;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js`.
  `LyraDateRangePresetBounds {
    readonly start?: string;
    readonly end?: string;
    readonly startTime?: string;
    readonly endTime?: string;
  }`
  `LyraDateRangePreset extends LyraDateRangePresetBounds {
    readonly startTime?: string;
    readonly endTime?: string;
    readonly resolve?: (now: Date) => LyraDateRangePresetBounds | null;
    readonly label: string;
    readonly start?: string;
    readonly end?: string;
    readonly id?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js`.
  `LyraDatePickerChangeRequestDetail {
    readonly startTime?: string;
    readonly endTime?: string;
    readonly value: string;
    readonly previousValue: string;
  }`

- **`components-forms-emoji-picker-emoji-types-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/emoji-picker/emoji-picker.class.js`.
  `EmojiPickerGroup {
    readonly key: string;
    readonly label: string;
    readonly emojis: readonly EmojiPickerItem[];
  }`
  Import: `@aceshooting/lyra-ui/components/forms/emoji-picker/emoji-picker.class.js`.
  `EmojiPickerItem {
    readonly emoji: string;
    readonly name: string;
    readonly shortcodes?: readonly string[];
  }`

- **`components-forms-form-validator-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms`.
  `LyraFormValidator<T extends {
    readonly validity: ValidityState;
    readonly validationMessage: string;
  }> {
    observedAttributes?: string[];
    checkValidity(element: T): LyraFormValidatorResult;
    message?: string | ((element: T) => string);
  }`
  Import: `@aceshooting/lyra-ui/components/forms`.
  `LyraFormValidatorResult {
    isValid: boolean;
    message: string;
    invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
  }`

- **`components-forms-locale-picker-locale-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/locale-picker/locale-picker.class.js`.
  `LyraLocaleChangeDetail {
    value: string;
    previousValue: string;
    direction: LyraLocaleDirection;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/locale-picker/locale-picker.class.js`.
  `LyraLocaleEntry {
    readonly tag: string;
    readonly label?: string;
    readonly country?: string;
  }`

- **`components-forms-markdown-editor-markdown-editor-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/markdown-editor/markdown-editor.class.js`.
  `LyraMarkdownEditorSelectionDetail {
    start: number;
    end: number;
    text: string;
  }`

- **`components-forms-rich-text-editor-rich-text-editor-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/rich-text-editor/rich-text-editor.class.js`.
  `LyraRichTextSelectionDetail {
    text: string;
    empty: boolean;
    active: LyraRichTextAction[];
  }`

- **`components-forms-period-picker-period-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `LyraPeriodPickerChangeDetail {
    readonly value: string;
    readonly period: LyraPeriod | null;
    readonly previousValue: string;
    readonly previousPeriod: LyraPeriod | null;
  }`

- **`components-forms-period-picker-period-picker-value-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `formatPeriodValue(period: LyraPeriod | null): string`
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `LyraPeriod {
    readonly granularity: LyraPeriodGranularity;
    readonly start: string | null;
    readonly end: string | null;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `parsePeriodValue(text: unknown, firstDayOfWeek?: number): LyraPeriod | null`
  Import: `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`.
  `shiftPeriod(period: LyraPeriod | null, steps: number, firstDayOfWeek?: number): LyraPeriod | null`

- **`components-forms-phone-input-phone-input-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `LibphonenumberModuleLike<CountryCode extends string = string> {
    getCountries(): CountryCode[];
    getCountryCallingCode(country: CountryCode): string;
    parsePhoneNumberFromString(input: string, defaultCountry?: CountryCode): LibphonenumberPhoneLike | undefined;
    validatePhoneNumberLength?(input: string, defaultCountry?: CountryCode): string | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `loadLibphonenumberAdapter<CountryCode extends string = string>(loader: () => Promise<unknown>): Promise<LyraPhoneNumberAdapter>`
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `LyraPhoneCountry {
    readonly code: string;
    readonly callingCode: string;
    readonly label?: string;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `LyraPhoneInputEventDetail {
    value: string;
    inputValue: string;
    country: string;
    valid: boolean;
    status: LyraPhoneNumberStatus;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/phone-input/phone-input.class.js`.
  `LyraPhoneNumberAdapter {
    readonly countries?: readonly LyraPhoneCountry[];
    parse(input: string, country?: string): LyraPhoneNumberParseResult;
  }`

- **`components-forms-radio-radio-group-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/radio/radio-group.class.js`.
  `LyraRadioGroupChangeRequestDetail {
    readonly value: string;
    readonly previousValue: string;
    readonly option: LyraRadio;
    readonly radio: LyraRadio;
  }`

- **`components-forms-rubric-form-rubric-form-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js`.
  `CategoryRubricKey extends RubricKeyBase {
    readonly type: 'category';
    readonly options?: readonly RubricKeyOption[];
    readonly multiple?: boolean;
    // Inherited from RubricKeyBase.
    readonly key: string;
    readonly label?: string;
    readonly description?: string;
    readonly required?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js`.
  `CommentRubricKey extends RubricKeyBase {
    readonly type: 'comment';
    readonly placeholder?: string;
    // Inherited from RubricKeyBase.
    readonly key: string;
    readonly label?: string;
    readonly description?: string;
    readonly required?: boolean;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js`.
  `RubricKeyOption {
    readonly value: string;
    readonly label?: string;
    readonly description?: string;
    readonly icon?: unknown;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/rubric-form/rubric-form.class.js`.
  `ScoreRubricKey extends RubricKeyBase {
    readonly type: 'score';
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    // Inherited from RubricKeyBase.
    readonly key: string;
    readonly label?: string;
    readonly description?: string;
    readonly required?: boolean;
  }`

- **`components-forms-slider-slider-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/slider/slider.class.js`.
  `LyraSliderChangeDetail {
    value: number;
    minValue: number;
    maxValue: number;
    handle: SliderHandle;
  }`

- **`components-forms-swatch-picker-swatch-picker-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/swatch-picker/swatch-picker.class.js`.
  `SwatchPickerItem {
    readonly value: string;
    readonly color: string;
    readonly label: string;
    readonly icon?: unknown;
    readonly gemstone?: GemstoneKey | undefined;
    readonly disabled?: boolean | undefined;
  }`
  Import: `@aceshooting/lyra-ui/components/forms/swatch-picker/swatch-picker.class.js`.
  `LyraSwatchPickerChangeRequestDetail {
    readonly value: string;
    readonly previousValue: string | null;
  }`

- **`components-forms-textarea-textarea-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/textarea/textarea.class.js`.
  `TextareaScrollPosition {
    top: number;
    left: number;
  }`

- **`components-forms-time-range-time-range-contracts`** — Supporting data types and helpers for this component family.
  Import: `@aceshooting/lyra-ui/components/forms/time-range/time-range.class.js`.
  `TimeRangePreset {
    readonly label: string;
    readonly start: number;
    readonly end: number;
    readonly id?: string;
  }`

## `lr-toggle`

The live `:state(pressed)` hook follows user and programmatic `pressed` writes; the reflected
`pressed` attribute remains available. State publication does not emit value events.

A two-state button that owns its `pressed` state — the self-managed counterpart of
`<lr-button aria-pressed>`. It renders a native `<button type="button">` whose `aria-pressed` is
always `"true"` or `"false"`, and takes the shared `variant`/`appearance`/`size` vocabulary. It is
not a form control: it is not form-associated and submits nothing, so an ancestor
`<fieldset disabled>` does not reach it and it is absent from `form.elements` (disable each toggle
explicitly). A value that must be submitted belongs on `lr-switch`, `lr-checkbox`,
`lr-checkbox-group` or `lr-radio-group`. For the same reason it renders no label/hint/error chrome:
its content is its name. For a tri-state `mixed` button use `<lr-button aria-pressed="mixed">`.

**Naming.** The accessible name comes from the host `aria-label` (forwarded by presence, including
an explicitly empty value), the host `aria-labelledby` (resolved onto the internal button through
`ariaLabelledByElements`, following same-ID replacement, reconnect and adoption, and winning over
`aria-label` and content per ARIA), or the content. A host `aria-describedby` is resolved onto the
internal button the same way. An **icon-only** toggle must be named by one of those — a labelled
icon (`<lr-icon label="Bold">`) or visually hidden text also works — and there is deliberately no
generic fallback name. **Keep the label constant while `pressed` changes** (WAI-ARIA APG toggle
button): state is conveyed by `aria-pressed` alone, so a "Mute"/"Unmute" swap is wrong. A host
`aria-pressed` is not supported — the host has no role; use `pressed`.

In a compact toggle, graphic-only start and end adornments keep their width up to the available
row width. Text-bearing adornments remain capped so they leave space for the label.

**Properties:**

- `pressed: boolean` (reflected, default `false`) — the toggle state. Programmatic writes are silent.
- `disabled: boolean = false` (reflected) — an owning group's `disabled` is projected without
  changing it.
- `value: string = ''` — item identity inside an `lr-toggle-group`, echoed in event details; never
  submitted. Removing the `value` attribute or assigning `null`/`undefined` restores `''`.
- `variant: LyraVariant` (reflected, default `'neutral'`) — the semantic row for the pressed fill and
  indicator. Unsupported values fall back to `neutral`.
- `appearance: LyraToggleAppearance` (reflected, default `'plain'`) — `plain` (text-only chrome with a
  transparent border, so geometry matches) or `outlined` (a full `--lr-color-border` control
  boundary). Unsupported values fall back to `plain`.
- `size: LyraSize` (reflected, default `'m'`) — the shared ladder, accepting `2xs`/`xs`/`s`/`m`/`l`/`xl`
  and `small`/`medium`/`large`. Unsupported values fall back to `m`.
- `effectiveDisabled: boolean` (read-only) — `disabled` or an owning group's `disabled`.

**Events:**

- `lr-toggle-toggle-request` — cancelable; a user activation (click, Enter on keydown, Space on keyup, or host `click()`) is about to flip `pressed`.
- `lr-change` is the sole value notification after a committed user toggle.
- `lr-toolbar-actions-change` — no detail; the toggle joined or left an `lr-toggle-group`.
- `focus` / `blur` — relayed once from the internal button, bubbling and composed.

Both toggle events carry `detail: { pressed, value }` (`LyraToggleChangeDetail`). On the request,
`pressed` is the proposed state while the property still holds the old one; `preventDefault()` keeps
the current state and no `lr-change` follows, and a listener may instead resolve the request by
assigning `pressed` itself during the dispatch, which suppresses the built-in commit the same way;
a listener that disables, removes or adopts the toggle into another document also drops the commit. Neither fires for a
programmatic write or while disabled. The toggle never emits the library's
disclosure events `lr-toggle` or `lr-toggle-request`; its own request is named by the boolean-control
family rule (`lr-switch-toggle-request`, `lr-checkbox-toggle-request`). **Inside an
`lr-toggle-group` the group consumes both toggle events** and republishes them under its own names,
so listeners on an individual grouped toggle receive neither.

**Types:**

- `LyraToggleChangeDetail { readonly pressed: boolean; readonly value: string }` — the detail of
  `lr-toggle-toggle-request` and `lr-change`.
- `LyraToggleAppearance = 'plain' | 'outlined'` — the `appearance` set.
- `LyraToggleEventMap` — the typed event map for `addEventListener`.

**Methods:** `focus(options?)`, `blur()` and `click()` forward to the internal button; `click()` runs
the full activation path (request, then `lr-change`), and `focus()`/`click()` are no-ops while
disabled. `getToolbarActions()` implements the `lr-message-actions` logical-toolbar protocol: a
standalone toggle returns one stable action (`id: 'toggle'`) that leases the internal button's
`tabindex`, so a slotted pin or read-aloud toggle shares the toolbar's single roving tab stop. A
grouped toggle returns `[]`, because the group owns that tab stop.

**Slots:** default — the label or icon content; `start` — leading adornment; `end` — trailing
adornment. `start` and `end` are hidden while empty.

**CSS parts:** `base` / `button` (both on the native button), `start`, `label` (a long label
ellipsizes), `end`. There are no state parts: style the reflected host attribute
(`lr-toggle[pressed]::part(button)`).

**Hit area.** Unlike `lr-icon-button`, the toggle keeps the size ladder, including for icon-only
content. Every tier floors both axes at 1.5rem (24px, the WCAG 2.5.8 minimum) and an icon-only
toggle is at least square; the default `m` tier equals the 2.25rem (36px) `--lr-icon-button-size`
floor; under a coarse pointer every tier floors at 2.75rem (44px). Only fine-pointer `2xs`/`xs`/`s`
sit below it — keep `m` or larger, or use `lr-icon-button` with a consumer-managed `aria-pressed`,
where the icon-button floor matters.

**Pressed look.** The pressed state paints `--lr-color-fill-quiet` from the `variant` row plus a loud
`--lr-color-border-loud` border. That border is the state's 3:1 non-text indicator (WCAG 1.4.11): a
quiet fill alone is not. Override it through `--lr-toggle-pressed-border-color` if you accept that
trade-off. Under forced colours the pressed state paints `Highlight`/`HighlightText`, unpressed hover
and press get outline affordances, and disabled toggles read as `GrayText` at full opacity.

**Themeable custom properties** (not declared on the host, so ancestor values win):
`--lr-toggle-radius` (default `var(--lr-form-control-radius)`), `--lr-toggle-padding-inline`
(default `var(--lr-space-s)`), `--lr-toggle-min-inline-size` (unset; a minimum inline size that only
raises the built-in floor, the larger of the control height and `1.5rem`), `--lr-toggle-gap` (default `var(--lr-form-control-gap)`),
`--lr-toggle-color` (default `var(--lr-color-text)`), `--lr-toggle-bg` (default
`transparent`), `--lr-toggle-border-color` (built-in default transparent for `plain`,
`var(--lr-color-border)` for `outlined`), `--lr-toggle-hover-bg` (default
`color-mix(in oklab, var(--lr-toggle-bg, transparent), var(--lr-color-mix-partner) var(--lr-color-mix-hover))`,
the unpressed pointer fill only), `--lr-toggle-pressed-hover-bg` (default a hover mix of
`--lr-toggle-pressed-bg`, falling back to `var(--lr-color-fill-quiet)`, the pressed pointer fill),
`--lr-toggle-pressed-bg` (default `var(--lr-color-fill-quiet)`), `--lr-toggle-pressed-color`
(default `var(--lr-color-on-quiet)`) and `--lr-toggle-pressed-border-color` (default
`var(--lr-color-border-loud)`).

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-toggle.js';
</script>

<lr-toggle value="bold">Bold</lr-toggle>
<lr-toggle aria-label="Pin message" value="pin" pressed>
  <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 17v5M9 3h6l-1 7 4 3v2H6v-2l4-3z"></path></svg>
</lr-toggle>
```

## `lr-toggle-group`

A set of `lr-toggle` children behind **one tab stop**, with `multiple` or zero-or-one `single`
selection. Owned toggles are the light-DOM `<lr-toggle>` descendants whose nearest group is this one
and whose top-level wrapper sits in the default slot, so wrappers such as an `lr-tooltip` are allowed
while a nested group keeps its own toggles. It is not form-associated and submits nothing.

**Which selection control?**

| Need | Use |
|---|---|
| Zero or more toggles in button chrome (text formatting, filters) | `lr-toggle-group` |
| An optional single choice that can be cleared (highlight colour) | `lr-toggle-group selection-mode="single"` |
| **Exactly one**, never empty (text alignment, view mode) | `lr-radio-group` + `lr-radio-button` |
| A value submitted with a form | `lr-checkbox-group` or `lr-radio-group` |

**Single mode is zero-or-one.** Pressing a toggle releases the others, and pressing the pressed
toggle again clears the choice. Each toggle keeps its `aria-pressed` button semantics, which convey
neither exclusivity nor position ("2 of 3") to assistive technology, and un-pressing a sibling is not
announced. So a choice that must never be empty is a radio choice and belongs on `lr-radio-group` with
`lr-radio-button`; when exclusivity matters in a zero-or-one group, say so in the group's name
(`label="Highlight colour (optional, pick one)"`). To refuse clearing **temporarily** — while a
dependent request is in flight, say — call `preventDefault()` on `lr-toggle-group-toggle-request`
when `detail.value.length === 0`.

**Properties:**

- `selectionMode: LyraToggleGroupSelectionMode` (attribute `selection-mode`, reflected, default
  `'multiple'`) — `'multiple'` or `'single'`. Unsupported values fall back to `multiple`. Switching to
  `single` silently keeps only the first pressed toggle; switching back changes nothing.
- `value: readonly string[]` (property only) — the distinct `value`s of the pressed owned toggles in
  DOM order, as a frozen snapshot. Assigning presses the toggles it names and releases the rest,
  silently; in `single` mode only the first owned toggle matching the first listed value that names
  any toggle is pressed. An assignment none of whose values names an owned toggle yet (made before
  any toggle exists, or while the toggles still lack their `value`s) is held and applied once a
  toggle carrying one of those values arrives, whether that value is set as an attribute or as a
  property; a later assignment or press drops it. Moving the group in the DOM keeps it held.
- `disabled: boolean` (reflected, default `false`) — disables every owned toggle without changing any
  toggle's own `disabled`, leaving zero tab stops; re-enabling restores each toggle's own state.
- `orientation: LyraOrientation` (reflected, default `'horizontal'`) — arrow-key axis and layout.
  Vertical groups never join their toggles.
- `size?: LyraSize` (reflected, opt-in) — when set, overrides every owned toggle's tier without
  rewriting its `size`; unset (the default) leaves each toggle's own tier in charge.
- `appearance?: LyraToggleAppearance` (reflected, opt-in) — when set, overrides every owned toggle's
  appearance without rewriting it; unset leaves each toggle's own appearance in charge.
- `label: string = ''` — accessible-name fallback when the host has no `aria-label` (the host
  `aria-label` wins by presence, including an empty value; a whitespace-only `label` is ignored).

**Events:**

- `lr-toggle-group-toggle-request` — cancelable; an owned toggle is about to flip.
- `lr-change` is the sole value notification after a committed user change, with single-mode exclusivity applied.

The request's `detail: { value, previousValue, option }` (`LyraToggleGroupToggleRequestDetail`) is
the group value that **would** result, the value as it stands, and the toggle the user acted on (kept
by identity). `preventDefault()` keeps every toggle unchanged and no `lr-change` follows; assigning the
group's `value` from a listener resolves the request the same way, and a listener that disables,
detaches or adopts the group, or moves the option out of it or makes it unavailable, drops the change. `lr-change` carries
`{ value, previousValue, option }`. Both details are detached, frozen snapshots. The group **consumes each owned
toggle's `lr-toggle-toggle-request` and `lr-change`** and republishes them as these two events, so an
ancestor never receives two differently shaped sequences for one interaction, and a listener on an
individual grouped toggle receives neither. Programmatic `value`, `pressed` and `selection-mode`
changes are silent.

**Types:**

- `LyraToggleGroupToggleRequestDetail { readonly value: readonly string[]; readonly previousValue:
  readonly string[]; readonly option: LyraToggle }` — the request detail.
- `LyraToggleGroupSelectionMode = 'single' | 'multiple'` — the `selectionMode` set.
- `LyraToggleGroupEventMap` — the typed event map for `addEventListener`.

**Keyboard and focus.** One owned toggle's internal button carries `tabindex="0"`: the last focused
(or clicked) toggle, else the first pressed, else the first available; the rest carry `-1`, and no
host ever gets a `tabindex`. ArrowRight/ArrowLeft (mirrored under RTL) or ArrowDown/ArrowUp when
vertical move to the next/previous available toggle with wrap-around, Home/End to the first/last.
Arrows only move focus — Enter and Space toggle the focused toggle. Disabled, `hidden`, `inert`
(or inside an inert wrapper), `aria-hidden`, `aria-disabled` and CSS-hidden toggles are skipped, never
become the tab stop, and ignore activation, a pointer click included. When
the tab-stop toggle is removed or hidden the stop clamps to the next available toggle, else the
previous one, and focus lost with a removed or hidden toggle moves to the new stop unless the user had
already moved it elsewhere; a replacement toggle that has not rendered yet receives focus once it has.

**Methods:** `focus(options?)` focuses the current tab stop; `blur()` releases whichever owned toggle
holds focus; `click()` toggles the current tab stop through its full activation path, so the request
and `lr-change` fire and a veto still applies. `focus()` and `click()` are no-ops while disabled or
when no toggle is available; `blur()` always releases focus.

**Naming.** A host `aria-label` or `label` names the internal `role="group"` element; a host
`aria-labelledby` and `aria-describedby` are forwarded onto it as element references.

**Joined runs.** Horizontally adjacent toggles join into one bordered run (inner corners squared,
borders collapsed), measured from their rendered geometry after layout. A real
`--lr-toggle-group-gap`, a wrapped line, a hidden toggle or a vertical group keeps every toggle's
corners.

**Inside `lr-message-actions`** the group stays one nested composite with its own tab stop: it does
not implement `getToolbarActions()`, and its toggles contribute no actions while grouped.

**Slots:** default — `lr-toggle` children, directly or inside wrappers. Give every toggle a distinct,
non-empty `value`: the group warns once in development when it finds an empty or duplicate one, and
lists each distinct value once.

**CSS parts:** `base` (the `role="group"` flex container).

**Themeable custom properties:** `--lr-toggle-group-gap` (built-in default `0` when horizontal, so
toggles join, and `var(--lr-space-2xs)` when vertical) and `--lr-toggle-group-wrap-gap` (default
`var(--lr-space-2xs)`, between wrapped lines). Narrow allocations wrap intrinsically.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-toggle-group.js';
  import '@aceshooting/lyra-ui/components/lr-toggle.js';
</script>

<lr-toggle-group label="Text formatting" appearance="outlined">
  <lr-toggle value="bold">Bold</lr-toggle>
  <lr-toggle value="italic" pressed>Italic</lr-toggle>
  <lr-toggle value="underline">Underline</lr-toggle>
</lr-toggle-group>

<lr-toggle-group selection-mode="single" label="Highlight colour (optional, pick one)">
  <lr-toggle value="yellow" pressed>Yellow</lr-toggle>
  <lr-toggle value="green">Green</lr-toggle>
</lr-toggle-group>
```

## `lr-currency-picker`

The `start` and `end` slots forward adornments to both compact and searchable triggers.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`,
`--lr-form-control-label-color`, `--lr-form-control-label-line-height` (default `inherit`),
`--lr-form-control-label-text-align` (default `inherit`), and `--lr-form-control-label-text-transform`
(default `inherit`).

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A form-associated, single-currency selector with a compact ISO-code trigger and localized currency
names and symbols in its options. It composes `lr-select` (or `lr-combobox` when searchable) and `lr-option`; no additional popover,
currency-name table or optional peer is needed. Selection changes the field value only: exchange
rates, amount conversion, persistence and the application's display-currency preference belong to
the application. Selecting a currency does not change the interface language.

**Value and catalog.** `value` defaults to `''`; no currency is inferred or selected automatically.
Set `value="EUR"` when your application wants euros by default. Valid three-letter codes are trimmed
and uppercased. The default catalog contains the pinned ISO 4217 currency, fund and metal codes,
excluding the testing/no-currency codes `XTS` and `XXX`. Use `.currencies` for an ordered everyday
subset. Omitted, `undefined` or `null` restores the default catalog; `[]` means no options. The
getter reads `undefined` when the default catalog is active.

`currencies` accepts `LyraCurrencyCatalog = readonly string[] | readonly LyraCurrencyEntry[]`.
Each `LyraCurrencyEntry { readonly code: string; readonly label?: string | undefined; readonly symbol?: string | undefined;
readonly group?: string | undefined; readonly disabled?: boolean | undefined }` supplies one option. Names and symbols come from `Intl` using the field's
effective locale, with code fallbacks where display data is unavailable. Caller labels/symbols,
including explicit empty strings, override that presentation. The catalog is copied; reassign it
to change options. At most 1024 rows are examined, invalid rows are skipped, and the first valid
entry for each normalized code wins. Caller order is preserved. Names and symbols resolve once per
catalog and locale and are shared by every picker using that catalog.

A localized `catalogPickerInputLimit` notice in `part="limit"` reports original catalog positions
omitted beyond the 1,024-position inspection ceiling. Invalid and duplicate positions inside the
prefix still consume that allowance. This notice is separate from `select-option-overflow`, which
counts admitted rows outside the popup's render window. Search covers only admitted entries;
provide a narrower or replacement catalog to include omitted input. Rebinding the picker's retained
catalog snapshot preserves the notice; a fresh below-limit catalog, `[]`, or restoring defaults
clears it. Initial mounting and reconnecting are quiet; later changed input loss is politely
announced. The message supports the usual per-instance `.strings` override.

Country, currency, time-zone and unit pickers defer their option catalog until first focus or
opening. Before that, only the committed option is mounted to preserve its label; an unset picker
mounts none. Programmatic option inspection should await that interaction and update completion.
After initialization, unchanged option presentations are reused; explicit `requestUpdate()`
refreshes consumer presentation overrides. Each popup renders at most 1,000 options, exposing
omitted rows through `select-option-overflow`. Built-in catalogs remain fully available. For an
admitted catalog larger than the popup window, enable `searchable` and filter to entries outside
that initial window;
a committed tail value remains represented within the bounded popup.

**Unavailable values stay visible.** A value outside the configured catalog, a malformed nonempty
value, or a selected entry that becomes disabled is retained and marked unavailable. It fails
validation until cleared or replaced; it is never silently switched to another currency. Such a
value is not added as a selectable option. A caller's `setCustomValidity()` message takes priority.

**Field API.** `label`, `hint`, `errorText` (`error-text`) and their slots supply field chrome.
`accessibleLabel` (host attribute `aria-label`) overrides the computed field name; otherwise a label or localized Currency name
names the actual control. `placeholder` defaults to localized Select, with explicit empty strings
preserved. `name`, `form`, `required`, `disabled`, `defaultValue`, native form submission/reset,
fieldset disablement, `checkValidity()`, `reportValidity()` and `setCustomValidity()` follow the
shared form contracts. `size` defaults to `m`; `clearable` defaults to `false`. `focus()`, `blur()`
and `click()` forward to the visible control.

`customError: string | null = null` (attribute `custom-error`, reflected) supplies a consumer
validation message. `getForm()` returns the browser-resolved form owner, including an external
owner selected by `form`. `setCustomValidity(message)` sets or clears `customError`;
`resetValidity()` clears only that consumer error and recomputes the current required/catalog
constraints, leaving `value`, `defaultValue` and interaction state unchanged.

`topLayer` (attribute `top-layer`, reflected) defaults to `false`; enable it inside clipped or
`z-index`ed sticky headers, toolbars and native dialogs. It follows the `lr-select` `top-layer`
contract in all four catalog pickers, applies live while open, and the listbox otherwise stacks at
`var(--lr-overlay-stack-index, var(--lr-layer-dropdown))`.
An explicit `positioningStrategy` (attribute `positioning-strategy`) of `"fixed"` or `"absolute"`
overrides inherited `--lr-positioning-strategy`; with neither, the list uses `absolute` in both
modes.
Keyboard navigation and ISO-code type-ahead use the select contract by default. Set
`searchable` (default `false`) to enable a text filter matching codes, localized names, literal
labels, and regular/narrow symbols. Typing only filters; it does not change `value` or emit
selection events. A query matching the current displayed code follows the combobox convention
of showing the complete list. An empty or unmatched query never creates a currency.
`group` supplies caller-owned headings for contiguous rows; order is never rearranged.
`autocomplete='off'`, `inputMode=''` (attribute `inputmode`), `enterKeyHint=''`
(attribute `enterkeyhint`), `spellcheck=false`,
`autocapitalize=''`, and `autocorrect=true` forward native editing guidance in searchable mode.
`autocorrect` reads as a boolean; writes also take the string vocabulary, where `'off'`/`'false'`
(ASCII case-insensitive) mean false. Shared by all four catalog pickers.
The readonly `input: HTMLInputElement | null` exposes that native filter (null in compact mode).
After directly changing its DOM value, dispatch a native `input` event to update filtering.
Mode changes, reset and reconnect clear unfinished filtering without changing the reset default.
If the filter fails to load, `lr-load-error` fires and the compact picker remains usable.
`search-error` and `search-retry` expose the localized notice and retry action.
`--lr-form-control-invalid-border-color` themes the resting invalid border.
The popup emits `lr-show`, `lr-hide`, `lr-after-show`, `lr-after-hide`, `lr-activate`, and `lr-clear`
in both modes, following the country picker's event contract.

**Events:** A user choice or clear first dispatches the cancelable `lr-change-request`
(`detail: { value, previousValue }`, the proposed code while `value` still holds the current one).
`preventDefault()` keeps the current value and suppresses the change sequence and `lr-clear`; a
listener may instead resolve it by assigning `value` itself, which also suppresses the built-in
commit. A listener that disables, detaches or adopts the picker, or removes the proposed entry,
cancels the choice, as does a picker disabled (directly or by its fieldset) or an entry
unavailable before the request. A canceled choice acts like a veto: the popup stays open with any
filter text (disabling the picker then closes it and shows the current value), and it reports no
`lr-activate`/`lr-clear`. This veto is shared by all four catalog pickers. An accepted user choice or clear updates
`value` synchronously, then emits exactly one `input`, `lr-input`, `change`, `lr-change` sequence. The prefixed details are
`LyraCurrencyChangeDetail { readonly value: string; readonly previousValue: string }`.
Re-selecting the current code, programmatic
updates, resets, locale changes and catalog replacements emit no change event. Native `focus` and
`blur` relay once. The cancelable `lr-invalid` alias follows native validation.
`lr-show` proposes opening the options and can be vetoed. `lr-hide` proposes closing them and can
be vetoed during an ordinary close. `lr-after-show` and `lr-after-hide` report completion.
`lr-activate` reports activation of an enabled option, including reselection. `lr-clear` reports
that the clear action emptied the selection. `lr-load-error` reports a failure to load the optional
searchable picker. The compact control remains available.

**Slots:** `label`, `hint`, `error` — custom field copy, each replacing the matching property;
`start` and `end` — trigger adornments. There is no option/default content slot; bind `currencies`
to supply rows.

**CSS parts:** `form-control`, `form-control-label`, `hint`, `error`, `limit` (original catalog
input-loss notice);
`select-trigger`, `select-display-input`, `select-listbox`, `select-option`, `select-option-overflow`, `select-option-sub`,
`select-clear-button`, `select-group-label`, `search-error`, and `search-retry`. Both composed controls
preserve their shared part names and inherit shared form-control and surface tokens.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-currency-picker.js';

  const picker = document.querySelector('lr-currency-picker');
  picker.currencies = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD'];
  picker.addEventListener('lr-change', ({ detail }) => {
    console.log(detail.value, detail.previousValue);
  });
</script>

<lr-currency-picker name="currency" label="Display currency" value="EUR"></lr-currency-picker>
```

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.

## Currency catalog and rate helpers

- **`currency-helpers`** — Registration-free data helpers.
  Import: `@aceshooting/lyra-ui/currency.js`.
  `CURRENCY_CODES: readonly LyraCurrencyCode[]` is the frozen, pinned 178-code ISO catalog,
  including `XTS` and `XXX`; `LyraCurrencyCode` is its literal code union. The picker's omitted
  catalog excludes those two sentinel codes. Custom three-letter codes remain supported.
  `getCurrencyCatalog(locale: string, currencies?: LyraCurrencyCatalog): readonly LyraCurrencyDisplayEntry[]`
  returns frozen localized rows for the full catalog or a caller-ordered subset; `[]` stays empty.
  `LyraCurrencyCatalog` and `LyraCurrencyEntry` have the shapes documented under
  [`lr-currency-picker`](#lr-currency-picker).
  `LyraCurrencyDisplayEntry { readonly code: string; readonly label: string; readonly symbol: string; readonly narrowSymbol: string; readonly disabled: boolean; readonly group?: string }`
  includes both ordinary and narrow symbols. Explicit caller labels/symbols take precedence;
  unsupported display data falls back to the code. Input catalogs use the picker's 1024-row bound.

  `LyraCurrencyRateSnapshot { readonly base: string; readonly date: string | null; readonly rates: Readonly<Partial<Record<string, number>>> }`
  stores units of each quoted currency per one unit of `base`. Missing quotes remain unavailable.
  `date` is provider as-of metadata: explicit `null` when unknown, otherwise a nonblank string of
  at most 128 UTF-16 code units. It is preserved, never replaced with a fetch timestamp.
  `LyraCurrencyRateLoadOptions { readonly signal?: AbortSignal }` controls one load.
  `LyraCurrencyRateLoader = (context: { readonly signal: AbortSignal }) => Promise<unknown>`
  is a caller-owned adapter returning the snapshot shape.
  `LyraCurrencyRateSource = LyraCurrencyRateSnapshot | LyraCurrencyRateLoader` accepts saved
  data or that adapter; there is no default exchange-rate service.

  `normalizeCurrencyRates(input: unknown): LyraCurrencyRateSnapshot` validates, clones and
  freezes the whole snapshot and its rate table. Codes are trimmed, uppercased three-letter
  ASCII identifiers, without requiring ISO membership. Records must have plain or null prototypes
  and own data fields; arrays, accessors, duplicate normalized codes and nonpositive/nonfinite
  quotes are rejected. At most 512 currencies are accepted, including the base. Only an omitted
  base quote is inserted as `1`; a supplied base quote must equal `1`. Malformed data throws
  `TypeError`, and an oversized table throws `RangeError`.

  `loadCurrencyRates(source: LyraCurrencyRateSource, options?: LyraCurrencyRateLoadOptions): Promise<LyraCurrencyRateSnapshot>`
  normalizes static data or invokes the loader once. A pre-aborted signal prevents invocation;
  aborting in flight rejects promptly with the signal's reason, even if the provider ignores it.
  Late results are discarded and provider failures otherwise retain their original identity.
  Calls are independent: the application owns transport, authentication, response-size limits,
  caching, persistence and protection against an older request replacing newer state.

  `convertCurrency(amount: number, from: string, to: string, snapshot: LyraCurrencyRateSnapshot): number`
  converts finite signed amounts using the shared base, without monetary rounding. Both quotes
  are required even for zero or same-currency requests. Malformed inputs throw `TypeError`;
  missing quotes, overflow or a nonzero result that underflows to zero throw `RangeError`.
  Keep original prices and historical snapshot policy in the application. Restrict a rate-backed
  picker's catalog to the snapshot's actual quote keys, rather than offering every ISO code.

```ts
import { convertCurrency, normalizeCurrencyRates } from '@aceshooting/lyra-ui/currency.js';

const snapshot = normalizeCurrencyRates({
  base: 'EUR',
  date: '2026-09-08',
  rates: { USD: 1.1, GBP: 0.85 }
});
const supportedCurrencies = Object.keys(snapshot.rates); // Includes the base EUR.
const displayedAmount = convertCurrency(100, 'EUR', 'USD', snapshot);
// Bind supportedCurrencies to the currency picker's currencies property.
```

## `lr-country-picker`

The `start` and `end` slots forward adornments to both compact and searchable triggers. Country flags can appear alongside the leading adornment.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`,
`--lr-form-control-label-color`, `--lr-form-control-label-line-height` (default `inherit`),
`--lr-form-control-label-text-align` (default `inherit`), and `--lr-form-control-label-text-transform`
(default `inherit`).

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A form-associated country/territory selector with localized names and decorative emoji flags.
Import `@aceshooting/lyra-ui/components/lr-country-picker.js`. The default catalog is the pinned
249-code ISO alpha-2 list. `value` defaults to `''`; valid two-letter values are trimmed and
uppercased, and no country is inferred. `.countries` accepts
`LyraCountryCatalog = readonly string[] | readonly LyraCountryEntry[]`; the entry and headless
catalog helper are documented in the
[catalog helper reference](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms.md#country-time-zone-and-unit-catalog-helpers).

Country, currency, unit and time-zone pickers also expose `<name>-picker-register.js` under their
granular component directory. These lean entries register the picker alone; import `lr-select.js`
and `lr-option.js` for both ordinary and searchable controls. The searchable `lr-combobox` loads when needed
without registering option itself.
The default picker entries register select and option synchronously.

Listen on the country picker in compact or searchable mode for `lr-show` and `lr-hide` requests
and their settled `lr-after-show` and `lr-after-hide` events. Cancel an ordinary popup request
with `preventDefault()`. `lr-activate` carries the activated country code in `detail.value`,
including a repeated pick. `lr-clear` fires when the clear button empties the selection.

`flags` defaults to `true`; set `.flags = false` or `flags="false"` to hide flags in both the
trigger and offered rows. Emoji need no optional peer, assets or network request. Platform fonts
may display regional-indicator letters; the visible country name remains the identifying text.
The `flag` CSS part styles decorative flags in both locations.

**Shared field contract.** The country, time-zone and unit pickers compose `lr-select` by default
and `lr-combobox` when `searchable` is `true` (default `false`). Their catalogs are copied and
frozen; reassign to change rows. Omitted, `undefined` or `null` restores defaults, and `[]` offers
no options. At most 1024 input rows are examined; invalid rows are skipped, the first valid
normalized identifier wins, and caller order is preserved. `group` adds headings for contiguous
rows, `disabled` prevents selection, and literal `label` overrides include explicit empty strings.
A nonempty unknown, malformed or disabled selected value stays visible and invalid until cleared
or replaced. It is never silently replaced or added as a selectable row.

A localized `catalogPickerInputLimit` notice in `part="limit"` reports original catalog positions
omitted beyond the 1,024-position inspection ceiling. Invalid and duplicate positions inside the
prefix still consume that allowance. This notice is separate from `select-option-overflow`, which
counts admitted rows outside the popup's render window. Search covers only admitted entries;
provide a narrower or replacement catalog to include omitted input. Rebinding the picker's retained
catalog snapshot preserves the notice; a fresh below-limit catalog, `[]`, or restoring defaults
clears it. Initial mounting and reconnecting are quiet; later changed input loss is politely
announced. The message supports the usual per-instance `.strings` override.

All four regional pickers mount only the committed option before first focus or opening, then
reuse the initialized catalog until its inputs change. An explicit `requestUpdate()` refreshes
consumer presentation overrides. Popup rendering is capped at 1,000 options, with omitted rows
reported through `select-option-overflow`; source admission still accepts up to 1,024 rows.
Built-in catalogs remain fully available. Enable `searchable` to filter admitted custom catalog
entries outside the initial popup window; committed tail values remain represented.

**SSR:** All three render declarative shadow DOM with the committed option and identifier, without
browser globals. Country flag emoji need no asset loader. Interactive selection and the remaining
catalog require hydration; use the same explicit catalog and locale on server and client.

`label=''`, `hint=''`, `errorText=''` (`error-text`) and the `label`, `hint`, `error` slots supply
field chrome; a slot replaces the matching property. The `start` and `end` slots carry trigger
adornments. `accessibleLabel=null` (attribute `aria-label`) overrides the actual control's name;
otherwise labels or the localized Country, Time zone or Unit name apply. External
`aria-labelledby` and `aria-describedby` relationships are forwarded to the control.
`placeholder` defaults to localized Select; an explicit empty string stays empty.
`size='m'`, `clearable=false`, `topLayer=false` (`top-layer`), and optional
`positioningStrategy: 'fixed' | 'absolute'` (`positioning-strategy`) follow the select contract.
An omitted positioning strategy inherits `--lr-positioning-strategy`, else both modes use `absolute`.
The filter control (`lr-combobox`) loads the first time `searchable` is enabled, so a plain picker
never ships it. `await picker.updateComplete` waits for the load to settle. On failure the
picker emits `lr-load-error` and keeps the compact control available, with a localized
`search-error` notice and a `search-retry` button. The notice uses `catalogPickerSearchLoadFailed`.
A committed `disabled`
entry stays visible and invalid with a "not in catalog" badge in all four pickers; the compact
trigger also exposes that badge as its accessible description.

`name`, `form`, `required`, `disabled`, `value`, `defaultValue`, fieldset disablement and native
form submission/reset follow the shared form contracts. The form owns the committed identifier,
never filter text. `getForm()`, `checkValidity()`, `reportValidity()` and
`setCustomValidity(message)` operate on the outer field. `customError: string | null = null`
(`custom-error`, reflected) supplies a consumer error; `resetValidity()` clears that error and
rechecks current constraints without changing the value or interaction state. Reset restores
the normalized default and clears transient filtering while preserving a custom error.
`focus(options?)`, `blur()` and `click()` forward to the visible control.

In searchable mode, typing filters identifiers and display names; unit symbols are also matched.
It emits no selection event and cannot create a value. A query matching the current displayed
label follows the combobox convention of showing the full list. Mode changes, reset and reconnect
clear unfinished filtering. Native guidance forwards `autocomplete='off'`, `inputMode=''`
(`inputmode`), `enterKeyHint=''` (`enterkeyhint`), `spellcheck=false`, `autocapitalize=''`,
and `autocorrect=true` (HTML `on`/`off`; writes also take `'off'`/`'false'` strings; the filter
carries no `autocorrect` hint until one is set).
The readonly `input: HTMLInputElement | null` exposes the filter, or null in compact mode.
After directly editing its DOM value, dispatch a native `input` event to refilter. Keyboard
selection, disabled-row navigation, IME handling and popup behavior follow the composed control.

**Events:** `lr-change-request` (cancelable, `detail: { value, previousValue }`; vetoes or lets a
listener resolve a user choice or clear by assigning `value`, as in `lr-currency-picker`), `input`,
`lr-input`, `change`, `lr-change`, `focus`, `blur`, `lr-invalid`.
`lr-show` proposes opening the options and can be vetoed. `lr-hide` proposes closing them and can
be vetoed during an ordinary close. `lr-after-show` and `lr-after-hide` report completion.
`lr-activate` reports activation of an enabled option, including reselection. `lr-clear` reports
that the clear action emptied the selection. `lr-load-error` reports a failure to load the optional
searchable picker. The compact control remains available.

An accepted user choice or clear synchronously updates the form value, then emits one
`input`, `lr-input`, `change`, `lr-change` sequence. Prefixed details have readonly `value: string`
and `previousValue: string`, exported as `LyraCountryChangeDetail`, `LyraTimeZoneChangeDetail`
and `LyraUnitChangeDetail` from their respective component modules. Reselecting the current value,
programmatic updates, catalog/locale changes and resets emit no selection events. Native `focus`
and `blur` relay once; canceling `lr-invalid` suppresses native validation UI.

**CSS parts:** `form-control`, `form-control-label`, `hint`, `error`, `limit` (original catalog
input-loss notice), `select-trigger`,
`select-display-input`, `select-listbox`, `select-option`, `select-option-overflow`, `select-option-sub`, `select-group-label`,
`select-clear-button`, `search-error`, and `search-retry`; country additionally exposes `flag`.
Supply options through the catalog property. Shared form-control and surface tokens apply,
including RTL and dark themes. `--lr-form-control-invalid-border-color` themes the resting invalid border.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-country-picker.js';
</script>
<lr-country-picker name="country" label="Country" searchable></lr-country-picker>
```

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.

## `lr-time-zone-picker`

Use the `start` and `end` slots for inline trigger adornments in both compact and searchable modes. Mark decorative icons `aria-hidden="true"`.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A form-associated identifier selector. Import
`@aceshooting/lyra-ui/components/lr-time-zone-picker.js`. It follows the
[shared field contract](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-country-picker.md),
with `.timeZones` accepting
`LyraTimeZoneCatalog = readonly string[] | readonly LyraTimeZoneEntry[]`.
Default options are `UTC` followed by the runtime's supported primary IANA identifiers, or only
`UTC` when that catalog API is unavailable. Supply the same explicit catalog on server and client
when their time-zone data may differ. `value=''` selects nothing automatically.

Identifiers are trimmed and case-sensitive, limited to 256 characters, and never canonicalized.
Caller catalogs can retain aliases or custom identifiers. Default labels replace underscores
with spaces; `label` overrides provide other display names, and `searchable` matches both.
Selection does not change the application's time zone or calculate offsets, clocks or daylight
saving transitions. Catalog types and `getTimeZoneCodes()` are documented in the
[catalog helper reference](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms.md#country-time-zone-and-unit-catalog-helpers).

The shared `part="limit"` notice uses `catalogPickerInputLimit` for original input omitted beyond
the 1,024-position catalog ceiling. It remains separate from popup row overflow. Snapshot rebinds,
fresh replacement/default clearing, quiet mounting/reconnection, and later polite announcements
follow the shared field contract.

**Field API:** `label`, `hint`, `errorText` (`error-text`), `placeholder`, `accessibleLabel`
(`aria-label`), `name`, `form`, `value`, `defaultValue`, `required`, `disabled`, `customError`
(`custom-error`), `size`, `clearable`, `searchable`, `topLayer` (`top-layer`),
`positioningStrategy` (`positioning-strategy`), `autocomplete`, `inputMode` (`inputmode`),
`enterKeyHint` (`enterkeyhint`), `spellcheck`, `autocapitalize`, `autocorrect`, and readonly `input`.
Defaults and form/editing methods follow the
[shared contract](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-country-picker.md), including
`getForm()`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)` and
`resetValidity()` for the owning form and consumer validation messages.

**Events:** `lr-change-request` (cancelable, `detail: { value, previousValue }`; vetoes or lets a
listener resolve a user choice or clear by assigning `value`, as in `lr-currency-picker`), `input`,
`lr-input`, `change`, `lr-change`, `focus`, `blur`, `lr-invalid`, `lr-load-error`.
On filter-load failure, `search-error` and `search-retry` expose the localized notice and retry
action. `--lr-form-control-invalid-border-color` themes the resting invalid border.
The popup emits `lr-show`, `lr-hide`, `lr-after-show`, `lr-after-hide`, `lr-activate`, and `lr-clear`
in both modes, following the country picker's event contract.
**Slots:** `label`, `hint`, `error`, `start`, `end`.
**CSS parts:** `form-control`, `form-control-label`, `hint`, `error`, `limit`, `select-trigger`,
`select-display-input`, `select-listbox`, `select-option`, `select-option-overflow`, `select-option-sub`, `select-group-label`,
`select-clear-button`, `search-error`, and `search-retry`.
`--lr-positioning-strategy` (`absolute` or `fixed`) on the picker or an ancestor sets the popup
strategy while `positioning-strategy` is unset; an unsupported attribute value reads back as unset.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-time-zone-picker.js';
</script>
<lr-time-zone-picker name="zone" label="Time zone" value="UTC" searchable></lr-time-zone-picker>
```

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-unit-picker`

The `start` and `end` slots forward adornments to both compact and searchable triggers.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A form-associated measurement-unit selector. Import
`@aceshooting/lyra-ui/components/lr-unit-picker.js`. It follows the
[shared field contract](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-country-picker.md),
with `.units` accepting
`LyraUnitCatalog = readonly string[] | readonly LyraUnitEntry[]`.
The default catalog contains the 45 standard ECMA-402 simple units. `value=''` selects nothing;
identifiers are trimmed and case-sensitive, limited to 256 characters. Caller catalogs may include
custom or compound units. `Intl.NumberFormat` resolves localized singular names and short symbols;
unsupported identifiers fall back to their code. Literal `label` and `symbol` overrides, including
empty strings, take precedence. `searchable` matches identifiers, localized/literal names and
symbols. Selection edits no amount and performs no unit conversion. Catalog types and name
resolution are documented in the
[catalog helper reference](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms.md#country-time-zone-and-unit-catalog-helpers).

The shared `part="limit"` notice uses `catalogPickerInputLimit` for original input omitted beyond
the 1,024-position catalog ceiling. It remains separate from popup row overflow. Snapshot rebinds,
fresh replacement/default clearing, quiet mounting/reconnection, and later polite announcements
follow the shared field contract.

**Field API:** `label`, `hint`, `errorText` (`error-text`), `placeholder`, `accessibleLabel`
(`aria-label`), `name`, `form`, `value`, `defaultValue`, `required`, `disabled`, `customError`
(`custom-error`), `size`, `clearable`, `searchable`, `topLayer` (`top-layer`),
`positioningStrategy` (`positioning-strategy`), `autocomplete`, `inputMode` (`inputmode`),
`enterKeyHint` (`enterkeyhint`), `spellcheck`, `autocapitalize`, `autocorrect`, and readonly `input`.
Defaults and form/editing methods follow the
[shared contract](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-country-picker.md), including
`getForm()`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)` and
`resetValidity()` for the owning form and consumer validation messages.

**Events:** `lr-change-request` (cancelable, `detail: { value, previousValue }`; vetoes or lets a
listener resolve a user choice or clear by assigning `value`, as in `lr-currency-picker`), `input`,
`lr-input`, `change`, `lr-change`, `focus`, `blur`, `lr-invalid`, `lr-load-error`.
On filter-load failure, `search-error` and `search-retry` expose the localized notice and retry
action. `--lr-form-control-invalid-border-color` themes the resting invalid border.
The popup emits `lr-show`, `lr-hide`, `lr-after-show`, `lr-after-hide`, `lr-activate`, and `lr-clear`
in both modes, following the country picker's event contract.
**Slots:** `label`, `hint`, `error`, `start`, `end`.
**CSS parts:** `form-control`, `form-control-label`, `hint`, `error`, `limit`, `select-trigger`,
`select-display-input`, `select-listbox`, `select-option`, `select-option-overflow`, `select-option-sub`, `select-group-label`,
`select-clear-button`, `search-error`, and `search-retry`.
`--lr-positioning-strategy` (`absolute` or `fixed`) on the picker or an ancestor sets the popup
strategy while `positioning-strategy` is unset; an unsupported attribute value reads back as unset.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-unit-picker.js';
</script>
<lr-unit-picker name="unit" label="Measurement unit" value="meter" searchable></lr-unit-picker>
```

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## Country, time-zone and unit catalog helpers

These granular modules register no custom elements. Country/unit name resolution returns frozen
rows with `code`, resolved `label`, `searchText`, optional `symbol`, `group` and `disabled`.
Their `SelectionCatalogRow` return type is also available as a type-only package-root export.
Both helpers use the shared 1024-row bound, preserve order and explicit empty display overrides,
and skip invalid or duplicate rows. Pass the application's locale explicitly.

- **`selection-catalog-types`** — Type-only import: `@aceshooting/lyra-ui`.
  `SelectionCatalogEntry { readonly code: string; readonly label?: string; readonly symbol?: string;
  readonly group?: string; readonly disabled?: boolean }` is the shared caller-row shape.
  `SelectionCatalogRow extends SelectionCatalogEntry { readonly label: string; readonly searchText: string;
  readonly code: string; readonly symbol?: string; readonly group?: string; readonly disabled?: boolean }`
  is the resolved display row; its signature includes the inherited fields. The country and unit
  name helpers return readonly arrays of these frozen rows.

- **`catalog-picker-events`** — Type-only import: `@aceshooting/lyra-ui`.
  `LyraCatalogPickerChangeDetail { readonly value: string; readonly previousValue: string }`
  is the shared committed-selection detail. `LyraCountryChangeDetail`, `LyraTimeZoneChangeDetail`
  and `LyraUnitChangeDetail` name this same shape from their respective component modules.
  `LyraCatalogPickerEventMap { 'lr-input': CustomEvent<LyraCatalogPickerChangeDetail>;
  'lr-change': CustomEvent<LyraCatalogPickerChangeDetail>;
  'lr-change-request': CustomEvent<LyraCatalogPickerChangeDetail>; 'lr-invalid': CustomEvent<null>;
  'lr-load-error': CustomEvent<null>; input: Event; change: Event; focus: FocusEvent; blur: FocusEvent }`
  plus the popup's `lr-show`, `lr-after-show`, `lr-hide`, `lr-after-hide`, `lr-activate` and
  `lr-clear` entries from `LyraSelectEventMap`, is the shared event contract extended by each
  picker-specific event map.

- **`country-catalog`** — Import: `@aceshooting/lyra-ui/countries.js`.
  `COUNTRY_CODES: readonly LyraCountryCode[]` is the frozen ISO alpha-2 list;
  `LyraCountryCode` is its literal code union.
  `LyraCountryEntry { readonly code: string; readonly label?: string | undefined; readonly group?: string | undefined; readonly disabled?: boolean | undefined }`
  and `LyraCountryCatalog = readonly string[] | readonly LyraCountryEntry[]` describe caller rows.
  `resolveCountryNames(countries: LyraCountryCatalog, locale: string): readonly SelectionCatalogRow[]`
  trims/uppercases two-letter codes and resolves localized region names with code fallbacks.

- **`time-zone-catalog`** — Import: `@aceshooting/lyra-ui/time-zones.js`.
  `LyraTimeZoneEntry { readonly code: string; readonly label?: string | undefined; readonly group?: string | undefined; readonly disabled?: boolean | undefined }`
  and `LyraTimeZoneCatalog = readonly string[] | readonly LyraTimeZoneEntry[]` describe caller rows.
  `getTimeZoneCodes(): readonly string[]` returns a frozen list of `UTC` followed by the runtime's
  sorted primary IANA identifiers, capped at 1024 entries. The fallback is `['UTC']`; it does not
  inspect or select the user's current zone.

- **`unit-catalog`** — Import: `@aceshooting/lyra-ui/units.js`.
  `UNIT_CODES: readonly LyraUnitCode[]` is the frozen standard simple-unit list;
  `LyraUnitCode` is its literal code union.
  `LyraUnitEntry { readonly code: string; readonly label?: string | undefined; readonly symbol?: string | undefined; readonly group?: string | undefined; readonly disabled?: boolean | undefined }`
  and `LyraUnitCatalog = readonly string[] | readonly LyraUnitEntry[]` describe caller rows.
  `resolveUnitNames(units: LyraUnitCatalog, locale: string): readonly SelectionCatalogRow[]`
  resolves localized singular names and short symbols, retaining caller overrides and using the
  identifier when `Intl` cannot format it. It never converts a measurement.

## `lr-signature-pad`

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

A form control that captures a drawn signature with a mouse, touch, a stylus or the keyboard and
submits it as a PNG data URL. Strokes are stored as fractions of the pad box and drawn as SVG, so a
resize, zoom or theme change never redraws or distorts them; the surface fills its allocation's
inline size at a fixed aspect ratio. Pressure-sensitive ink, undo, image import and colour pickers
are out of scope.

**Form behaviour.** An empty pad submits **no** `FormData` entry; a signed pad submits `value`.
`required` makes an empty pad `valueMissing` ("This field is required.", anchored to the surface).
`form.reset()` clears it, browser form-state restoration brings the strokes back, and a
`<fieldset disabled>` disables it like its own `disabled`. It publishes the shared `:state()` set
(`required`, `optional`, `valid`, `invalid`, `user-valid`, `user-invalid`) and the cancelable
`lr-invalid` alias.

**Keyboard and assistive technology.** The surface is one tab stop with `role="application"` and the
role description "signature pad". An empty `aria-label` clears the name. Whitespace alone falls back to the visible label, then
"Signature". The focused surface follows the host’s `aria-describedby` references as they change,
then announces the error, the hint, the keyboard instructions and its state ("No signature",
"Signed, 2 strokes"). The arrow keys move a visible pen cursor by 1 % of the box (10 % with Shift),
Space or Enter lowers or lifts the pen, moves draw while it is down, and Escape lifts it. Pen changes
are announced through the shared polite live region. **The arrow keys keep their physical direction
under `dir="rtl"`**: the deliberate exception to the ArrowLeft/ArrowRight swap, because a signature
must never be mirrored.

`appearance: LyraAppearance = 'outlined'` (reflected) — `'outlined'`, `'filled-outlined'`, `'filled'`,
`'plain'` or `'accent'`, painting the drawing surface exactly like `lr-input`'s `appearance`. The
property and the attribute are equivalent: `el.appearance = 'filled'` repaints the drawing surface.

**Properties:**

- `labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected) — `'hidden'` removes the label visually while it stays the accessible name; hint, error and required semantics are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).
- `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) — `'start'` puts the label in an inline-start column with hint and error under the field (see [Label beside the field](shared/forms-and-accessibility.md#label-beside-the-field-label-placement)).
- `readonly` (default `false`) keeps the signature focusable and submittable while blocking drawing
  and clearing. Setting it, or disabling the pad or its fieldset, discards an in-progress stroke.

- `name: string = ''` (reflected) — the form entry name.
- `label: string = ''` — visible label text, before the `label` slot.
- `hint: string = ''` — hint text, before the `hint` slot.
- `errorText: string = ''` (attribute `error-text`) — error text, before the `error` slot.
- `required: boolean = false` (reflected) — an empty pad is `valueMissing`.
- `disabled: boolean = false` (reflected) — blocks drawing and clearing and removes the surface from
  the tab order.
- `strokes: readonly SignatureStroke[]` — the signature, empty by default. Assign saved strokes to
  restore one: own data is copied without invoking accessors or iterators, non-finite points are
  dropped, and coordinates are clamped to 0–1. Only the first `SIGNATURE_PAD_MAX_STROKES` (256)
  stroke positions and `SIGNATURE_PAD_MAX_POINTS` (2048) point positions per stroke are inspected.
  Drawing follows the same limits. A polite announcement reports a refused stroke or the first
  refused point in the active stroke.
  Assigning the current array is a no-op.
- `value: string` (read-only) — PNG data URL, `''` while empty: black ink on a transparent
  background, 1024 px on the long side at the surface's last measured aspect ratio (3:1 before the
  first layout). It never depends on `devicePixelRatio`, the theme or the rendered size, so the same
  strokes give the same PNG on any screen.
- `form` — the owning form; assign a form element or its `id` (reflected to `form`) to associate
  the pad with a form elsewhere in the document.
- `validity`, `validationMessage`, `willValidate`, `labels` (read-only) — the native form-control
  readbacks.
- `effectiveDisabled: boolean` (read-only) — own `disabled` or an ancestor `<fieldset disabled>`.
- `customError: string | null` (attribute `custom-error`, reflected) — the consumer validation
  message; setting it is `setCustomValidity()`, and `null` or `''` clears it.

**Methods:** `clear()` removes every stroke without firing events. `checkValidity()`,
`reportValidity()` and `setCustomValidity(message)` follow the native contract: a pad barred from
validation (disabled or inside a disabled fieldset) reports valid, and `reportValidity()` then does
not count as interaction. `getForm()` returns the resolved form owner. Drawing, clearing, focus and
the keyboard pen refuse in the same task an ancestor fieldset is disabled, and disabling the pad
mid-stroke discards the stroke and releases its pointer capture. `focus(options?)`
and `click()` focus the drawing surface (both do nothing while disabled), and `blur()` blurs it.
When emptying the pad (the Clear button, `clear()`, a reset or restore, or assigning empty
`strokes`) or `readonly` disables a
focused Clear button, focus moves to the drawing surface instead of dropping to the page.

**Events:**

- `lr-clear` follows the change pair when the user empties the pad with its Clear button.
- `change` — native event, after the user finishes a stroke or clears the pad. Releasing the
  pointer, cancelling it, or losing capture commits the portion drawn so far exactly once. A
  pointer the browser cannot capture still ends its stroke wherever it is released; released
  outside the page, its stroke ends on its next buttonless move or the next pointer press. Points
  are measured against the surface's current position, so a scroll mid-stroke keeps the ink under
  the pointer. Lifting the keyboard pen also commits the stroke.
- `lr-change` — not cancelable, no detail; fired with every `change`.
- `lr-invalid` — cancelable; the validity alias.

Assigning `strokes`, `clear()`, a form reset and state restoration fire none of them.

**Types:** `SignatureStroke = ReadonlyArray<readonly [number, number]>` (one stroke's `[x, y]` points
as fractions of the box) and `LyraSignaturePadEventMap`; constants `SIGNATURE_PAD_MAX_STROKES` and
`SIGNATURE_PAD_MAX_POINTS`.

**Slots:** `label`, `hint`, `error` — rich content after the matching text property.

**CSS parts:** `form-control`, `form-control-label`, `base` (the surface and the clear button),
`surface`, `cursor` (shown while the surface has keyboard focus), `clear-button`, `error`, `hint`.

**Themeable custom properties** (not declared on the host): `--lr-signature-pad-ink` (default
`var(--lr-color-text)`), `--lr-signature-pad-stroke-width` (default
`var(--lr-border-width-medium)`) and `--lr-signature-pad-aspect-ratio` (default `3 / 1`).
`--lr-signature-pad-fill`, `--lr-signature-pad-border-color` and `--lr-signature-pad-radius`
style the drawing surface. Use `--lr-signature-pad-hover-border-color` and
`--lr-signature-pad-invalid-border-color` for its hover and validation states. The invalid border
falls back to `--lr-form-control-invalid-border-color`, then `--lr-color-danger`, and yields while
the surface holds focus.
`--lr-signature-pad-clear-hover-bg` and `--lr-signature-pad-clear-active-bg` set the clear
button's hover and pressed backgrounds independently. The
required marker takes the shared `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` (see "The required-field
marker" above).

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-signature-pad.js';
</script>

<form>
  <lr-signature-pad name="signature" label="Signature" hint="Sign inside the box." required></lr-signature-pad>
  <button>Submit</button>
</form>
```

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

## `lr-period-picker`

Set `timeZone` (attribute `time-zone`) to an IANA reporting zone. An empty value uses the browser zone. `valueAsDate` reads the
period's first day and assigning an instant selects a day period. `valueAsRange` reads the
resolved bounds, including the final millisecond of the end day in a named zone. Assign two
instants to select a custom range. The zone also determines today and the to-date cutoff.
An explicit ISO `today` overrides the clock.

A dashboard period navigator, `‹ November 2026 ›`: previous and next buttons around a trigger that
names the current reporting period. The trigger opens a dialog with the granularity list on its
start side (All time, Yearly, Monthly, Weekly, Daily, Custom range) and, beside it, an
`lr-date-picker` matching the pressed granularity: a year grid, a month grid with year paging, a
week-selecting day grid, a day grid, or a range calendar with editable start and end dates and an Apply button. The day, week and custom views have month and year dropdowns. Each custom endpoint uses labelled day, month and year fields in the effective locale’s order. The calendar and typed values share ISO dates. An incomplete or out-of-bounds endpoint, or an end before the start, disables Apply. The date picker
registers the first time the dialog opens. Not form-associated: like `lr-date-picker` it navigates
a reporting period rather than filling a labelled field, so it has no label/hint/error chrome and
emits only `lr-change-request`/`lr-change`; persist `value` and restore it by assignment.

**Value string** — `value` (reflected) holds one compact, unambiguous period:

| Form | Example | Period |
|---|---|---|
| `all` | `all` | everything; `period` resolves its ends to `min`/`max` (or `null`) |
| `year:YYYY` | `year:2026` | 2026-01-01 to 2026-12-31 |
| `month:YYYY-MM` | `month:2026-11` | 2026-11-01 to 2026-11-30 |
| `week:YYYY-MM-DD` | `week:2026-11-23` | the week starting that day under the effective `first-day-of-week` |
| `day:YYYY-MM-DD` | `day:2026-11-30` | that day |
| `custom:YYYY-MM-DD/YYYY-MM-DD` | `custom:2026-01-05/2026-03-01` | the inclusive range |

Parsing is lenient: the prefix's case and surrounding whitespace are ignored, `yearly`, `monthly`,
`weekly`, `daily` and `range` are accepted as prefixes, a coarser prefix reads the period containing
a finer date (`year:2026-11-05`), a week reads the week containing any of its days, reversed custom
endpoints are swapped, and a bare `2026`, `2026-11`, `2026-11-30` or `a/b` infers its granularity.
Anything else (impossible dates included) means no period: the trigger shows "Select period" and
stepping is unavailable. Commits always write the canonical form.

**Properties:**

- `value: string = ''` (reflected) — the period string above; programmatic writes are silent
- `period: LyraPeriod | null` (attribute: false) — the resolved `{ granularity, start, end }` with
  inclusive ISO days: `all` takes `min`/`max` (or `null` for an open end) and `to-date` clamps the
  end. Assigning an object normalizes it through the same parser and writes `value` silently
- `granularities: string = 'all year month week day custom'` — the offered granularities, in order,
  space- or comma-separated; unknown tokens are ignored and an empty list offers all six
- `min: string = ''`, `max: string = ''` (reflected) — ISO day bounds passed to the date picker (out
  of range years, months and days are disabled); previous is unavailable once the previous period
  would end before `min`, next once the next period would start after `max`
- `toDate: boolean = false` (attribute `to-date`, reflected) — "to date" periods: a period
  containing today (or `max`, when earlier) ends there, `all` ends there, and stepping and picking
  stop there
- `today: string = ''` (reflected) — ISO day overriding what counts as today
- `firstDayOfWeek: LyraDatePickerFirstDayOfWeek = 'auto'` (attribute `first-day-of-week`, reflected)
  — `sun`..`sat` or `auto` (the effective locale's first day); decides week periods
- `withWeekNumbers: boolean = false` (attribute `with-week-numbers`, reflected) — shows ISO week
  numbers beside the weekly picker
- `withoutSteps: boolean = false` (attribute `without-steps`, reflected) — omits both step
  buttons. The trigger and bounded `step()` method remain available.
- `disabled: boolean = false` (reflected) — disables the steps and the trigger and closes the dialog
- `formatLabel?: LyraPeriodLabelFormatter` (attribute: false) — `(period, defaultLabel) => string`;
  replaces the trigger text and the step announcement. A formatter that throws or returns a
  non-string keeps the built-in label

Removing `granularities`, `min`, `max`, `time-zone`, `today` or `first-day-of-week` restores the
declared default. `updateComplete` includes the date picker's registration when the dialog first
opens.

The built-in label formats through `Intl` in the effective locale: `2026`, `November 2026`,
`Week 48, 23–29 Nov 2026` (the ISO week number of the week's first day, as the date picker numbers
its rows, through the shared `calendarWeekLabel` message), `Mon 30 Nov 2026`, a formatted range for
a custom period, and "All time".

**Interaction:** one pick commits and closes for year, month, week and day; All time commits on
press; a custom range commits on Apply. Each granularity opens on the period holding the current
period's reported end (after `to-date`, clamped to `min`/`max`), and Custom range starts from its
reported first and last day: with `to-date` on 20 Nov 2026, `year:2026` switches to November 2026,
the week holding 20 Nov, or an applicable 1 Jan–20 Nov range. Previous and next move the period by
its own length (a custom range by its length in days) and are unavailable for `all`. Each step is
announced politely.
The dialog focuses the pressed granularity on open; Escape and an outside press close it and return
focus to the trigger. The step chevrons mirror under RTL through their wrapping parts.

**Methods:** `step(direction: -1 | 1): boolean` — steps as the buttons do (request, change,
announcement); `false` when the step is unavailable or was vetoed. `focus(options?)` and `click()` forward to the trigger. `blur()` releases focus from the active control in the navigator.

**Events:**

- `lr-change-request` (cancelable) — `detail: { value, period, previousValue, previousPeriod }` for a
  step or a pick, while `value` still holds the current period. `preventDefault()` keeps it and
  suppresses `lr-change`; a listener may instead answer by assigning `value` itself. A listener that
  disables, removes or adopts the picker withdraws the request: nothing commits
- `lr-change` — the same detail after `value` changed

The custom endpoint fields' own value and validity events (`lr-invalid` included) stay inside the picker.

**Helpers:** `parsePeriodValue(text, firstDayOfWeek?)`, `formatPeriodValue(period)` and
`shiftPeriod(period, steps, firstDayOfWeek?)` are pure and exported for persistence and server code
(`firstDayOfWeek` is 0 = Sunday … 6 = Saturday). `LYRA_PERIOD_GRANULARITIES` lists the six
granularities in menu order.

**CSS parts:** `base` (the `role="group"`, named by a host `aria-label`, else "Period"), `previous`,
`next`, `previous-icon`, `next-icon`, `trigger`, `label`, `caret`, `popup` (the `role="dialog"`),
`granularities`, `granularity`, `granularity-pressed`, `panel`, `date-picker`, `apply`.

**CSS custom properties:**

- `--lr-period-picker-gap` (default `var(--lr-space-2xs)`): gap between the buttons
- `--lr-period-picker-radius` (default `var(--lr-radius)`): corner radius of every button
- `--lr-period-picker-hover-bg` (default `var(--lr-color-brand-quiet)`): hover background of every
  button; unset, the pressed granularity mixes its hover from its own fill
- `--lr-period-picker-pressed-bg` (default `var(--lr-color-brand-quiet)`): pressed granularity fill
- `--lr-period-picker-pressed-color` (default `var(--lr-color-brand)`): pressed granularity text
- `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius`: the shared floating-surface
  fill (default `var(--lr-color-surface-container-high)`), edge (default `var(--lr-color-border)`,
  the form-control tier) and corner radius (default `var(--lr-radius-container)`) of the dialog
- `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`): elevation of the anchored dialog
- `--lr-positioning-strategy`: cascading `absolute`/`fixed` override for the dialog's `fixed`
  default, read from computed style each time it opens; an unrecognized value falls back to `fixed`
- `--lr-period-picker-trigger-min-inline-size` (default `var(--lr-size-8rem)`): the trigger's
  minimum inline size; below a 20rem container the trigger shrinks to fit
- `--lr-period-picker-trigger-font-size` (default `inherit`) and
  `--lr-period-picker-trigger-font-weight` (default `var(--lr-font-weight-semibold)`): trigger typography
- `--lr-period-picker-control-min-block-size` (default `0px`): minimum block size of the trigger and
  the previous/next buttons; never below `--lr-icon-button-size`
- `--lr-period-picker-label-white-space` (default `nowrap`; `normal` wraps a long label) and
  `--lr-period-picker-label-line-height` (default `inherit`): the period label
- `--lr-period-picker-popup-max-inline-size` (default `var(--lr-size-36rem)`): maximum dialog width. The popup shifts within its available space to keep the granularity list beside the calendar, and stacks them when they no longer fit.

**Custom states:** `open` while the dialog is open.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-period-picker.js';
</script>

<lr-period-picker value="month:2026-11" min="2024-01-01" to-date></lr-period-picker>
<script type="module">
  const picker = document.querySelector('lr-period-picker');
  picker.addEventListener('lr-change', (event) => {
    const { start, end } = event.detail.period ?? {};
    loadDashboard(start, end);
  });
</script>
```

## `lr-recurrence-input`

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-recurrence-input.js';
</script>
<form>
  <lr-recurrence-input name="schedule" label="Schedule" required
    value="0 9 * * MON-FRI" time-zone="Europe/Paris"
    preview-count="3" with-presets></lr-recurrence-input>
</form>
```

This example schedules 09:00 on weekdays in Paris and submits the original five-field cron expression. The fields are minute, hour, day of month, month and day of week. Use wildcards, lists, ascending ranges, steps, and English three-letter month or weekday names. Sunday accepts 0 or 7. Two restricted day fields match either day rule; as in crontab, a day field is restricted when it does not start with `*`, so `*/2` in day of month still requires the weekday too.

The control inherits input labeling, reset and constraint validation. Malformed expressions and unknown time zones report a localized validation error. An empty optional value is valid. The optional selector offers hourly, daily, weekday, weekly and monthly schedules.

`part="description"` describes the schedule in the effective locale. For a saved schedule, import `describeRecurrence` from `@aceshooting/lyra-ui/components/lr-recurrence-input.js` with the signature `describeRecurrence(expression: string, locale: string): string`. Invalid syntax returns an empty string. `preview-count` defaults to 3, accepts up to 10, and hides the preview at 0. `time-zone` defaults to UTC, and removing the attribute restores UTC. Skipped clock times have no occurrence, repeated clock times have two, and impossible dates have an empty preview.

The JavaScript properties are `timeZone`, `previewCount`, and `withPresets`. The preset selector is
hidden by default. Expressions are limited to 512 characters. The control inherits `defaultValue`, `getForm()`, `customError`,
`setCustomValidity()`, and `resetValidity()` from `lr-input`.

**Events:**
- The cancelable `lr-change-request` carries the proposed and previous strings in `{ value, previousValue }`. Calling `preventDefault()` restores the previous value and suppresses the change events.
- Native `input` and `lr-input` fire during user edits. The alias carries `{ value }`.
- Native `change` and `lr-change` report committed text and preset edits. The alias carries
  `{ value, valid }`, where `valid` is the current form validity when the edit is committed. A
  preset pick passes through the same cancelable `lr-change-request` as a typed commit; a veto
  restores the previous expression and the selector follows it.
- `lr-clear` reports use of the built-in clear button after the edit and commit events.
- `lr-input-settled` reports a debounced text edit with `{ value }` when `debounce` is enabled.
- `focus` and `blur` relay the native text input's focus changes.
- Cancelable `lr-invalid` reports a failed validity check. Canceling it suppresses native
  validation feedback.

**Inherited input attributes:** `appearance`, `aria-label`, `autocapitalize`, `autocomplete`,
`autocorrect`, `autofocus`, `clearable`, `custom-error`, `debounce`, `default-value`,
`enterkeyhint`, `error-text`, `filled`, `help-text`, `hint`, `inputmode`, `keypad`, `label-display`,
`label-placement`, `match`, `max`, `maxlength`, `min`, `minlength`, `no-spin-buttons`, `password-toggle`,
`password-visible`, `pattern`, `pill`, `placeholder`, `readonly`, `size`, `spellcheck`, `step`,
`title`, `with-clear`, `with-hint`, `with-label`, and `without-spin-buttons`. Behavior follows the
base input and its type-specific applicability. Cron validation uses the schedule's five fields.

**Slots:** Input chrome uses the inherited `label`, `error`, `hint`, `help-text`, `start`,
`end`, `prefix`, `suffix`, `clear-icon`, `show-password-icon`, and `hide-password-icon` slots.

**CSS parts:** `description`, `preview`, and `presets` expose the localized schedule, upcoming
times, and optional preset selector; the selector is dimmed while the field is disabled or
read-only. The inherited parts are `base`, `form-control`, `form-control-label`, `label`,
`form-control-input`, `form-control-help-text`, `input-wrapper`, `input`, `hint`, `error`, `start`, `end`, `prefix`, `suffix`, `clear-button`, `password-toggle`,
`password-toggle-button`, and, with `keypad`, `keypad` and `keypad-key`.

**Inherited CSS properties:** The control uses the `lr-input` and shared form-control tokens:

- `--lr-form-control-focus-shadow`, `--lr-form-control-font-size`, `--lr-form-control-invalid-border-color`,
  `--lr-form-control-transition`,
  `--lr-form-control-label-collapse-inline-size`, `--lr-form-control-label-color`,
  `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, `--lr-form-control-label-gap`,
  `--lr-form-control-label-inline-size`, `--lr-form-control-label-line-height`,
  `--lr-form-control-label-text-align`, `--lr-form-control-label-text-transform`,
  `--lr-form-control-required-color`, `--lr-form-control-required-content`,
  `--lr-form-control-required-offset`, and `--lr-form-control-touch-font-size-min`.
- `--lr-input-action-active-bg`, `--lr-input-action-active-color`, `--lr-input-action-color`,
  `--lr-input-action-hover-color`, `--lr-input-border-color`, `--lr-input-control-height`,
  `--lr-input-control-min-height`, `--lr-input-fill`, `--lr-input-focus-border-color`,
  `--lr-input-font-family`, `--lr-input-font-size`, `--lr-input-font-variant-numeric`,
  `--lr-input-gap`, `--lr-input-line-height`, `--lr-input-number-direction`, `--lr-input-padding-block`,
  `--lr-input-padding-inline`, `--lr-input-placeholder-color`, `--lr-input-radius`,
  `--lr-input-time-picker-active-bg`, `--lr-input-time-picker-focus-bg`,
  `--lr-input-time-picker-focus-ring`, and `--lr-input-time-picker-hover-bg`.

```js
import { describeRecurrence } from '@aceshooting/lyra-ui/components/lr-recurrence-input.js';

const label = describeRecurrence('0 9 * * MON-FRI', 'fr-FR');
```

## `lr-duration-input`

```ts
interface LyraDurationInputEventMap {
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-input': CustomEvent<{ value: number | null }>;
  'lr-change': CustomEvent<{ value: number | null }>;
  'lr-invalid': CustomEvent<null>;
}
```


Enter an elapsed duration as `h:mm` (the default) or `hh:mm:ss`. Hours can exceed 24. A bare integer means hours. The editor accepts ASCII or localized digits and either a colon or the locale’s time separator. A nonzero seconds remainder is preserved even in the shorter format.

```html
<lr-duration-input name="effort" label="Task effort" value="475"
  min="0" max="2880" step="5" unit="minutes" required></lr-duration-input>
```

The example displays `7:55` and submits `475`. `value` is a nonnegative number or `null`. Set `unit="seconds"` to read, submit and constrain the numeric value in seconds. Changing `unit` reinterprets the current numeric value. The editor supports whole-second precision. The `value` attribute sets the numeric reset default. A blank or malformed draft yields `null` and omits the form entry. Malformed text remains editable and reports `badInput`; a committed blank draft is cleared so the placeholder shows again. Unsupported `unit` and `format` values, and a removed attribute, read as `'minutes'` and `'h:mm'`. A negative zero reads as `0`. Required blanks report `valueMissing`; constraints report `rangeUnderflow`, `rangeOverflow` or `stepMismatch`. Step is measured from the finite minimum or zero; a step too small to judge against the value reports `stepMismatch`. Large minute amounts of whole seconds stay valid despite binary rounding. Removing the `spellcheck`, `autocorrect` or `autocomplete` attribute (or writing `null` to `autocorrect`) restores the `false`, `false` and `'off'` defaults.

Use the `label`, `hint` and `error` slots or the `label`, `hint` and `errorText` properties
(attribute `error-text`) for field chrome. Set `accessibleLabel` (attribute `aria-label`) to
name the native editor. Set `labelPlacement` to `start` (attribute `label-placement="start"`)
for an inline caption; a whitespace-only `label` counts as no caption, so the editor keeps its
localized `Duration` name. The field supports `readonly`, `disabled`, `size`, `appearance` (`LyraAppearance = 'outlined'`, reflected),
`pill` (`boolean = false`, reflected), `labelDisplay` (`LyraLabelDisplay = 'visible'`, attribute `label-display`, reflected), and `placeholder` —
the same field-frame vocabulary as `lr-input` and `lr-number-input`. Unsupported `appearance` and `label-display` values fall back to `'outlined'` and `'visible'`. Removing the
`size` or `label-placement` attribute restores `'m'` or `'top'`. Changing `readonly` updates validity at once.
Once the user has interacted, an invalid field reflects `data-invalid` and shows its localized validation message in the
`error` part, unless `errorText` or slotted `error` content replaces it.

The duration text renders left to right in every layout, so hours, separators and minutes keep their
order under `dir="rtl"`; `--lr-input-number-direction` (default `ltr`) changes that inline
direction, as on `lr-input`. A locale whose time separator is a word (`fr-CA` writes `1 h 30`) uses
a colon between three fields. A typed draft that parsed is re-formatted when the effective locale
changes, including an inherited `lang`.

**Custom states:** `:state(blank)` (matches while `value` is `null` and no draft text is present) plus the shared `:state(required)`, `:state(optional)`, `:state(valid)`,
`:state(invalid)`, `:state(user-valid)` and `:state(user-invalid)`, with their `lr-input` meanings.

The native `input` is available after rendering. Host `focus()`, `blur()` and `click()`
forward to it. Native editing preferences include `inputMode` (`inputmode`), `enterKeyHint`
(`enterkeyhint`), `spellcheck`, `autocapitalize`, `autocomplete` and `autocorrect`.
Read the form owner with `getForm()` and the numeric reset value with `defaultValue`.
Use `setCustomValidity(message)` or `customError` (attribute `custom-error`) for an
application validation message. Call `resetValidity()` to clear it.

**Events:** Native `input` and `change` report edits and commits. The corresponding `lr-input`
and `lr-change` carry the parsed numeric or null `detail.value`. Native `focus` and `blur`
relay focus changes. Cancelable `lr-invalid` reports a failed validity check. Canceling it
suppresses native validation feedback.

**CSS parts:** `form-control` groups the caption, editor and feedback. `form-control-label`
wraps the visible `label`. The field frame exposes `base` and `input-wrapper`, and the native
editor exposes `input`. Style supporting text with `hint` and validation feedback with `error`.

**Field styling.** Set `--lr-input-control-height` for an exact height or
`--lr-input-control-min-height` for a minimum. Its size tier supplies `--lr-form-control-height`,
`--lr-form-control-font-size`, `--lr-form-control-padding-block` and
`--lr-form-control-padding-inline`. Override the editor with `--lr-input-padding-block`,
`--lr-input-padding-inline`, `--lr-input-font-family`, `--lr-input-font-size`,
`--lr-input-font-variant-numeric` and `--lr-input-line-height`. The coarse-pointer text floor
uses `--lr-form-control-touch-font-size-min`. The frame reads `--lr-input-fill`,
`--lr-input-radius`, `--lr-input-border-color`, `--lr-input-focus-border-color`,
`--lr-form-control-invalid-border-color`, `--lr-form-control-focus-shadow` and
`--lr-form-control-transition`. `--lr-input-placeholder-color` overrides the placeholder's
`--lr-input-action-color` fallback.

The caption uses `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap` and
`--lr-form-control-label-collapse-inline-size` for placement. Set `--lr-form-control-label-color`,
`--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`,
`--lr-form-control-label-line-height`, `--lr-form-control-label-text-align` and
`--lr-form-control-label-text-transform` for caption typography. Required markers read
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset`.

Import `@aceshooting/lyra-ui/components/lr-duration-input.js`.

## `lr-markdown-editor`

A lightweight, form-associated Markdown editor between `lr-textarea` and a full document editor. The
source is a native `<textarea>` (input methods, native undo, spellcheck and autofill work as in any
text field); a toolbar and keyboard shortcuts write Markdown syntax into it, and `mode` switches
between the source, a rendered preview and both side by side. Form participation, the
`label`/`hint`/`errorText` chrome, host `aria-label` forwarding and the native passthrough
(`spellcheck`, `autocapitalize`, `autocorrect`, `wrap`, `autofocus`, `minlength`, `maxlength`)
match `lr-textarea`. `appearance`, `size`, `pill`, `label-placement`, the character count and
`debounce` are not offered.

`LyraMarkdownEditorMode` accepts `'write' | 'preview' | 'split'`. `LyraMarkdownEditorAction` accepts `'heading' | 'bold' | 'italic' | 'code' | 'link' | 'quote' | 'bulleted-list' | 'numbered-list'`.

The preview is always `lr-markdown` with `html-mode="sanitize"`; there is no trusted mode. The
component entry registers `lr-markdown` on the first preview, so a write-only editor never loads it.
Until it is defined, or if it cannot be registered or its optional `marked`/`dompurify` peers are
missing, the preview shows the value as plain text with a localized `preview-error` notice,
announces the failure once, and fires `lr-preview-error`. Events from the internal renderer do not
leave the editor. The renderer receives the editor's message locale and `strings`, and an editor
adopted into another document keeps an already upgraded renderer. Validity and `aria-invalid`
follow `readonly`, `minlength` and `maxlength` changes in the same render.

Toolbar actions (`Mod` is Ctrl, or Command on Apple platforms):

| Action | Shortcut | Markdown |
| --- | --- | --- |
| `heading` | — | toggles `## ` on the selected lines |
| `bold` | `Mod+B` | `**text**` (toggles) |
| `italic` | `Mod+I` | `_text_` (toggles) |
| `code` | `Mod+E` | `` `text` ``, or a fenced block for a multi-line selection |
| `link` | `Mod+K` | `[text](https://)`; a selected URL becomes the destination |
| `quote` | `Mod+Shift+.` | `> ` on the selected lines (toggles) |
| `bulleted-list` | `Mod+Shift+8` | `- ` on the selected lines (toggles) |
| `numbered-list` | `Mod+Shift+7` | `1. `, `2. `, … on the selected lines (toggles) |

Shortcuts are ignored during composition, for a key an earlier listener already handled (an open
`lr-mention-popover`), and while read-only or disabled. The toolbar is one tab stop; arrow keys
(mirrored right-to-left), Home and End move inside it. Formatting buttons are hidden while
`readonly` and in preview mode; the mode switch stays.

Split mode stacks the panes when the editor is narrower than 36rem.

```html
<form>
  <lr-markdown-editor name="body" label="Description" hint="Markdown is supported" required></lr-markdown-editor>
</form>
<lr-markdown-editor mode="split" actions="bold italic link" modes="write split" resize="auto"></lr-markdown-editor>
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-markdown-editor.js';
</script>
```

Mentions and a selection toolbar compose through the public surface:

```js
import { attachMentionTrigger } from '@aceshooting/lyra-ui/components/lr-mention-popover.js';
import '@aceshooting/lyra-ui/components/lr-selection-toolbar.js';

const editor = document.querySelector('lr-markdown-editor');
attachMentionTrigger(editor, document.querySelector('lr-mention-popover'), { trigger: '@' });

const toolbar = document.querySelector('lr-selection-toolbar');
editor.addEventListener('lr-selection-change', ({ detail }) => {
  toolbar.text = detail.text;
  toolbar.rect = editor.selectionRect();
  toolbar.open = detail.text !== '';
});
// A slotted action button: <button slot="actions" data-format="bold">Bold</button>
toolbar.addEventListener('click', (event) => {
  const action = event.target.closest('[data-format]')?.dataset.format;
  if (action) editor.applyFormat(action);
});
```

### Properties

| Property | Attribute | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `value` | `value` | `string` | `''` | The Markdown source. |
| `mode` | `mode` | `'write' \| 'preview' \| 'split'` | `'write'` | Shown surfaces; reflected. An unknown value renders as `'write'`. |
| `actions` | `actions` | `string` | `'heading bold italic code link quote bulleted-list numbered-list'` | Space-separated toolbar actions in order; unknown tokens are ignored, empty hides the formatting buttons. |
| `modes` | `modes` | `string` | `'write preview split'` | Space-separated modes offered by the mode switch; fewer than two hides it. |
| `rows` | `rows` | `number` | `6` | Visible text rows. |
| `resize` | `resize` | `'none' \| 'vertical' \| 'horizontal' \| 'both' \| 'auto'` | `'vertical'` | Native resize, or `'auto'` to grow up to `--lr-markdown-editor-max-block-size`. |
| `placeholder` | `placeholder` | `string` | `''` | Placeholder of the source. |
| `readonly` | `readonly` | `boolean` | `false` | Bars edits and validation; hides the formatting buttons. |
| `label` / `hint` / `errorText` | `label` / `hint` / `error-text` | `string` | `''` | Form-control chrome. |
| `labelDisplay` | `label-display` | `'visible' \| 'hidden'` | `'visible'` | `hidden` keeps the label as the accessible name only. |
| `minlength` / `maxlength` | same | `number \| undefined` | `undefined` | Length constraints. |
| `defaultValue` | `value` | `string` | `''` | Reset value. |
| `accessibleLabel` | `aria-label` | `string \| null` | `null` | Accessible name of the source; wins over label and placeholder. An empty value is preserved. |
| `withLabel` / `withHint` | `with-label` / `with-hint` | `boolean` | `false` | SSR slot-presence hints. |
| `customError` | `custom-error` | `string \| null` | `null` | Reflected consumer validation message. |
| `selectionStart` / `selectionEnd` / `selectionDirection` | — | native | — | Selection of the internal textarea. |

Plus `name`, `required`, `disabled`, `spellcheck`, `autocapitalize`, `autocorrect`, `wrap` and `autofocus`.

**Methods:** `applyFormat(action)` (returns whether an edit was made; an action that would leave the
text unchanged, or one a `beforeinput` listener answers by disabling, locking or previewing the
editor, makes none; an `input` listener's rewrite of the edit is kept), `selectionRect()`, `focus()`,
`blur()`, `click()`, `select()`, `setSelectionRange()`, `setRangeText()`, `checkValidity()`,
`reportValidity()`, `setCustomValidity()`, `resetValidity()`, `getForm()`, and the `input` getter (the
internal textarea).

Formatting buttons are named by their action; their tooltip shows only the shortcut (platform
glyphs on Apple platforms, localized key names elsewhere) and `aria-keyshortcuts` carries it for
assistive technology. The scrollable preview is a named region and one tab stop. Moving focus from
the source to the toolbar by keyboard blurs the source like any native field (firing `blur`, and
`change` when the value was edited); pressing a formatting button with a pointer keeps focus in the
source. Formatting dispatches a cancelable `beforeinput` first: calling `preventDefault()` on it
vetoes the edit.

**Events:** `input`, `change`, `focus`, `blur`, `lr-input`/`lr-change` (`{ value }`), `lr-invalid`,
`lr-mode-change` (`{ mode }`, user switches only), `lr-selection-change` (`{ start, end, text }`),
`lr-preview-error` (`{ error }`).

**CSS parts:** `form-control`, `form-control-label`, `label`, `base`, `header`, `toolbar`,
`formatting`, `toolbar-button` (+ `toolbar-button-<action>`), `toolbar-icon` (the glyph wrapper,
mirrored under RTL for undo, redo, quote and bulleted list), `mode-switch`, `mode-button`
(+ `mode-button-<mode>`, `mode-button-current`), `body`, `textarea`, `preview`, `preview-fallback`,
`preview-error`, `hint`, `error`.

**Tokens:** `--lr-markdown-editor-fill`, `--lr-markdown-editor-border-color`,
`--lr-markdown-editor-hover-border-color`, `--lr-markdown-editor-focus-border-color`,
`--lr-markdown-editor-radius`, `--lr-markdown-editor-padding`, `--lr-markdown-editor-preview-padding`,
`--lr-markdown-editor-preview-hover-bg`,
`--lr-markdown-editor-font-family`, `--lr-markdown-editor-font-size`,
`--lr-markdown-editor-max-block-size`, `--lr-markdown-editor-toolbar-fill`,
`--lr-markdown-editor-toolbar-gap`, `--lr-markdown-editor-mode-fill`,
`--lr-markdown-editor-mode-current-bg`, `--lr-markdown-editor-mode-current-color`,
`--lr-markdown-editor-split-gap` and `--lr-markdown-editor-placeholder-color`. Formatting buttons
follow the shared `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border` and
`--lr-icon-button-radius`. The label and field chrome follow `--lr-form-control-label-gap`,
`--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`,
`--lr-form-control-label-color`, `--lr-form-control-label-line-height`,
`--lr-form-control-label-text-align`, `--lr-form-control-label-text-transform`,
`--lr-form-control-invalid-border-color`, `--lr-form-control-touch-font-size-min`,
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset`.

Import `@aceshooting/lyra-ui/components/lr-markdown-editor.js`.

## `lr-rich-text-editor`

Experimental. A form-associated WYSIWYG field whose value is a sanitized, semantic HTML fragment: the
rich counterpart of `<lr-textarea>` and `<lr-markdown-editor>` for comments, descriptions and short
documents. It is not a document editor: colours, fonts, alignment, tables and embeds are out of scope,
and its value never carries a `style` attribute. For DOCX documents use `lr-docx-editor` from
`@aceshooting/lyra-docs`.

**Optional peers.** Editing runs on ProseMirror, loaded on first connection: install
`prosemirror-model`, `prosemirror-state`, `prosemirror-view`, `prosemirror-commands`,
`prosemirror-history`, `prosemirror-keymap`, `prosemirror-inputrules`, `prosemirror-schema-list` and
`dompurify`. Pages that never render the editor load none of them. While they load the field matches
`:state(loading)`. If any is missing it fails closed: it shows the value as plain text with a
localized notice, matches `:state(unavailable)`, fires `lr-editor-error`, announces once, and still
submits the value unchanged. There is no unsanitized editing mode.

**Value.** The canonical HTML the editor serializes, using only `p`, `h1`–`h6`, `blockquote`, `ul`,
`ol`, `li`, `pre`, `code`, `hr`, `br`, `img`, `strong`, `em`, `u`, `s`, `a` and the attributes `href`,
`target`, `rel`, `start`, `src` and `alt`. An empty document is `''`. Every `value` write, paste, drop
and `insertContent(..., { as: 'html' })` is sanitized, parsed into the content model and serialized
again, so `editor.value = x; editor.value === x` does not always hold (`<b>` becomes `<strong>`, an
`h1` outside `heading-levels` moves to the nearest offered level). Programmatic writes clear undo
history and fire neither `input` nor `change`. The view gives each block `dir="auto"`; the value does
not, so render it with `dir="auto"` or `unicode-bidi: plaintext` per block. Render the value through a
sanitizer of your own (for example `<lr-markdown>` or DOMPurify) wherever it is displayed; never trust
a stored value.

**Attributes:**

| Attribute | Default | Description |
| --- | --- | --- |
| `name`, `value`, `required`, `disabled` | | Form participation, as for `<lr-textarea>`. `value` is the initial and reset value. |
| `rows` | `6` | Minimum block size of the content, in lines. |
| `resize` | `'auto'` | `'auto'` grows with the content up to `--lr-rich-text-editor-max-block-size`; `'vertical'` adds a resize handle; `'none'` keeps the size. |
| `actions` | `'heading bold italic underline link quote bulleted-list numbered-list code clear-formatting undo redo'` | Toolbar actions in display order. Also available: `strikethrough`, `code-block`, `horizontal-rule`. An empty list hides the toolbar. |
| `heading-levels` | `'2 3'` | Levels the heading action cycles through after a paragraph. |
| `placeholder` | `''` | Shown while empty; the accessible-name fallback without a label. |
| `readonly` | `false` | Content stays focusable, selectable and submitted; the toolbar hides and validation is barred. |
| `label`, `hint`, `error-text`, `label-display`, `with-label`, `with-hint` | | Form chrome, as for `<lr-select>`. |
| `minlength`, `maxlength` | | Limits on the plain text from `getText()` (`tooShort`/`tooLong`). An image alone satisfies `required`. |
| `images` | `'none'` | `'remote'` keeps images whose source is an absolute `https:` URL; `data:` and `blob:` never pass. Pasted and dropped files are never inserted. |
| `link-target` | `''` | `'_blank'` gives every link `target="_blank"`. |
| `link-rel` | `''` | Author `rel` tokens; `opener` is stripped and `noopener noreferrer` is always added while a target is set. |
| `link-schemes` | unset (`https http mailto relative`) | Link schemes to admit; other links lose their `href`. |
| `input-rules` | `true` | Typing `# `–`###### `, `> `, `- `, `1. ` or three backticks at the start of a paragraph converts it. |
| `spellcheck`, `autocapitalize`, `autocorrect`, `autofocus` | | Forwarded to the content. |
| `aria-label` | | Accessible name of the content; wins over the label (property `accessibleLabel`). |
| `custom-error` | | Reflected consumer validation message (property `customError`), as for `<lr-textarea>`. |

Property names for the dashed attributes: `headingLevels`, `labelDisplay`, `errorText`, `withLabel`,
`withHint`, `linkTarget`, `linkRel`, `linkSchemes`, `inputRules`, `accessibleLabel`, `customError`.
`defaultValue` is the reset value (the `value` attribute).

`appearance`, `size`, `pill`, `label-placement`, a character count and `debounce` are not offered.

**Keyboard.** `Mod` is Ctrl, or Command on Apple platforms. Bold `Mod+B`, italic `Mod+I`, underline
`Mod+U`, strikethrough `Mod+Shift+X`, code `Mod+E`, link `Mod+K`, quote `Mod+Shift+.`, bulleted list
`Mod+Shift+8`, numbered list `Mod+Shift+7`, code block `Mod+Alt+C`, clear formatting `Mod+\`, undo
`Mod+Z`, redo `Mod+Shift+Z` (also `Ctrl+Y` outside Apple platforms). Chords act only for offered
actions, except undo and redo. `Shift+Enter` inserts a line break; `Tab`/`Shift+Tab` indent and
outdent inside a list item and otherwise move focus as usual; `Alt+F10` moves focus to the toolbar.
The toolbar is one tab stop; arrow keys (mirrored right-to-left), Home and End move between its
buttons and any buttons slotted into `toolbar-start`/`toolbar-end`. Disabling, hiding or enabling a
slotted item moves the tab stop with it. Links never navigate on click;
`Mod+click` opens one in a new tab without an opener.

**Methods:** `applyFormat(action, { level?, href? })` (returns whether it edited; dispatches a
cancelable `beforeinput` first; `link` without `href` opens the inline link editor),
`isFormatActive(action)`, `canApplyFormat(action)`, `insertContent(content, { as?: 'text' | 'html' })`,
`getText()`, `undo()`, `redo()`, `select()`, `selectionRect()`, `textBeforeCaret(max)`, `caretRect()`,
`replaceBeforeCaret(length, text)`, `focus()`, `blur()`, `click()`, plus `checkValidity()`,
`reportValidity()`, `setCustomValidity()`, `resetValidity()` and `getForm()`. `editorReady` resolves `true` once editable, or `false`
when it failed closed or the editor was disconnected first (reconnecting starts a new promise).

**Events:** `input` and `change` (native-style; `change` on blur after an edit) with the
`lr-input`/`lr-change` aliases (`detail: { value }`), `lr-invalid`, `lr-selection-change`
(`detail: { text, empty, active }`), `lr-paste` (`detail: { text, html, files }`; cancel it to insert
the content yourself with `insertContent()`), `lr-content-filtered` (`detail: { source, removed }`,
`source` is `'paste'`, `'drop'`, `'value'` or `'insert'`; for a paste, drop or insertion it fires before
that edit's `input`), `lr-editor-error` (`detail: { error }`),
`focus` and `blur`.

**Slots:** `label`, `hint`, `error`, `toolbar-start`, `toolbar-end`.

**CSS parts:** `form-control`, `form-control-label`, `label`, `base`, `header`, `toolbar`,
`formatting`, `toolbar-button` (+ `toolbar-button-<action>`, `toolbar-button-pressed`), `toolbar-icon`
(the glyph wrapper, mirrored under RTL for undo, redo, quote and bulleted list), `body`,
`content`, `link-editor`, `link-input`, `link-apply`, `link-remove`, `fallback`, `fallback-notice`,
`hint`, `error`.

**Custom states:** `blank`, `disabled`, `required`, `optional`, `valid`, `invalid`, `user-valid`,
`user-invalid`, `readonly`, `loading`, `unavailable`.

**Tokens:** `--lr-rich-text-editor-fill`, `--lr-rich-text-editor-border-color`,
`--lr-rich-text-editor-hover-border-color`, `--lr-rich-text-editor-focus-border-color`,
`--lr-rich-text-editor-radius`, `--lr-rich-text-editor-padding`, `--lr-rich-text-editor-font-family`,
`--lr-rich-text-editor-font-size`, `--lr-rich-text-editor-line-height`,
`--lr-rich-text-editor-max-block-size`, `--lr-rich-text-editor-placeholder-color`,
`--lr-rich-text-editor-toolbar-fill`, `--lr-rich-text-editor-toolbar-gap`,
`--lr-rich-text-editor-button-pressed-bg`, `--lr-rich-text-editor-button-pressed-color`,
`--lr-rich-text-editor-link-color`, `--lr-rich-text-editor-code-fill` and
`--lr-rich-text-editor-quote-border-color`. Formatting buttons follow the shared
`--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`,
`--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`,
`--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border` and
`--lr-icon-button-radius`. The label and field chrome follow `--lr-form-control-label-gap`,
`--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`,
`--lr-form-control-label-color`, `--lr-form-control-label-line-height`,
`--lr-form-control-label-text-align`, `--lr-form-control-label-text-transform`,
`--lr-form-control-invalid-border-color`, `--lr-form-control-touch-font-size-min`,
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset`.

**Composition.** Pair `lr-selection-change`, `selectionRect()` and `applyFormat()` with
`<lr-selection-toolbar>` for a floating toolbar. For mentions, pass the editor itself to
`attachMentionTrigger()`: it implements `LyraMentionTextSurface` (`textBeforeCaret(max)`, which is
`''` while a range is selected, `caretRect()` and `replaceBeforeCaret(length, text)`), so
`<lr-mention-popover>` opens at the caret, ArrowUp/ArrowDown move focus into its list, Enter or Tab
inserts the chosen label after the trigger as plain text in one undoable edit, and Escape closes it.
Those keys never reach the editor's own handlers while the popover consumes them. Server rendering
emits the label, hint and frame with a busy, non-editable content region; the value renders once
the editor mounts.

```ts
import { attachMentionTrigger } from '@aceshooting/lyra-ui/components/lr-mention-popover.js';

const dispose = attachMentionTrigger(editor, popover, {
  trigger: '@',
  items: [{ suggestionId: 'ada', label: 'Ada' }],
});
```

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-rich-text-editor.js';
</script>

<form>
  <lr-rich-text-editor name="notes" label="Release notes" required maxlength="2000"
    link-target="_blank" value="<p>The <strong>importer</strong> now keeps links.</p>"></lr-rich-text-editor>
</form>
```

Import `@aceshooting/lyra-ui/components/lr-rich-text-editor.js`.
