<!-- GENERATED from llms/forms/lr-number-input.md -->

# `lr-number-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-number-input.js';` (stable alias, registers tag)
- **Class** `LyraNumberInput`, unregistered from `@aceshooting/lyra-ui/components/forms/input/number-input.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `withoutSpinButtons` / `without-spin-buttons` since `unreleased`; use property `with-native-spin-buttons`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Optional peers** none
- **Themeable via** 24 parts, 43 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `input-wrapper`: `--lr-input-gap`
- [Shared guides](../index.md#library-wide-topics)

---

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

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`"). Attribute `hint-display` (`hintDisplay`, `'visible'` default, or `'hidden'`) hides the hint visually while preserving its `aria-describedby` association. Attribute `input-dir` (`inputDir`, `'ltr' | 'rtl' | 'auto' | 'plaintext'`, reflected, default unset) overrides the inline text direction of the internal native `<input>`.

A numeric field with the `lr-input` form, validation and native-editing contract, plus its own
increment/decrement stepper pair. `type` is always `'number'`: an assigned value is ignored,
with one development warning when it differs, and a `type` attribute has no effect.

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
As on the default field, `valueMissing` uses `fieldRequired`. Range and step failures use
`inputMinimum`, `inputMaximum` and `inputStepMismatch` with the effective locale's number
formatting. Unparseable input uses `valueInvalid`. Grouping
is checked rather than ignored: text the locale would not write (`10.24` in `de`, `10,24` in `en`,
`1,234,567` in `en-IN`) reports `badInput` and leaves `value` empty instead of misreading the
entry. Any space counts as the group of a space-grouping locale (`fr`), and decimal digits
of any script (`١٢٣`) are accepted. Typed text stays as entered until `change` or blur, which re-format it;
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

**Shared input surface:** the form, label, validation and editing members come from the
implementation shared with `lr-input`. `LyraNumberInput` does not extend `LyraInput`, so
`numberInput instanceof LyraInput` is false. The password reveal members, slots and parts, a settable
`type`, `keypadCommit`, `mask`, `formatValue` and `parseValue` exist on `lr-input` only.
`noSpinButtons` (attribute `no-spin-buttons`, default `false`) stays as the Shoelace alias of
`withoutSpinButtons`.

**Additional inherited attributes:** `filled`, `help-text`, `match`, `title`, `with-hint`, and
`with-label` retain their `lr-input` meanings.

**Additional inherited slots:** `clear-icon`, `help-text`, `prefix`, and `suffix`. The `clear-icon`
slot has no visible effect, because a number field renders no clear action.

**Additional inherited CSS parts:** `form-control-help-text`, `form-control-input`,
`prefix`, and `suffix`; conditional parts exist only when their input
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
It also installs the shared six-tier size sheet: every `size` starts from the same minimum
height as `lr-input`. The stepper buttons keep their full `--lr-icon-button-size` target inside the
row, so a row with steppers is never lower than they are; `without-steppers` gives the compact heights of
`lr-input`.

**Properties:** `size` (`2xs`…`xl`), `appearance`, `pill`, `autofocus`, `placeholder`, `readonly`,
`label`, `hint`, `errorText`
(`error-text`), `accessibleLabel` (`aria-label`), `autocomplete`, `spellcheck`, `autocapitalize`,
`autocorrect` (boolean readback; accepts `boolean | 'off' | 'on'` writes), `inputMode`
(`inputmode`), `enterKeyHint` (`enterkeyhint`), and
`min`/`max`/`step` (the native numeric constraint validation), all inherited from `lr-input` with
identical meaning. This component changes the mapped defaults to `appearance='outlined'`,
`inputMode='numeric'`, and `step=1`. `clearable` (and its `with-clear` spelling)
and `minlength`/`maxlength`/`pattern` are inherited but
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
- `withNativeSpinButtons: boolean = false` (attribute `with-native-spin-buttons`, reflected;
  deprecated inverse `withoutSpinButtons: boolean = true` / `without-spin-buttons`, not reflected) —
  brings back the browser's built-in spin buttons, which `<lr-number-input>` hides by default so
  the component's own steppers are not shown beside native spinners. The two switches are
  independent: `without-steppers with-native-spin-buttons` returns the field to a plain native
  `<input type="number">`.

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
stepper buttons, rendered unless `without-steppers` is set; they sit side by side
between the native input and the `end` adornment, and each one rotates the shared
chevron glyph inside its icon slot — a quarter turn one way in `stepper-up`, the other way in
`stepper-down`; a replacement `increment-icon`/`decrement-icon` is not rotated — so a consumer
replacing the button chrome keeps the same up/down orientation), `start`, `end`,
`hint`, `error`, plus the inherited `clear-button`, which this component never renders.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**Themeable custom properties:** inherited from `lr-input`, identical in meaning —
`--lr-form-control-height`, `--lr-input-control-min-height`, `--lr-input-control-height`, `--lr-input-padding-block`,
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
  with-native-spin-buttons
></lr-number-input>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-number-input.js";
</script>
```

**Known gotchas:**

- **Legacy `without-spin-buttons` defaults to `true` here.** Prefer the false-default
  `with-native-spin-buttons` attribute (`withNativeSpinButtons`) instead. On the deprecated inverse
  `without-spin-buttons`, only the literal string `"false"` parses as `false`, and it is no longer
  reflected onto the host.
- `clearable`/`clear-button`/`lr-clear` are inert: the clear action only renders for
  `type="text"`/`"search"`. `minlength`/`maxlength`/`pattern` are inert too — the
  platform ignores all three on `type="number"`; use `min`/`max`/`step` instead. With `localized`,
  the internal input is a text field, so `maxlength` does limit typing there; validity still ignores
  all three.
- `type` cannot be changed, and no `type` attribute is reflected — use `lr-input` when the type has
  to change, and select the element by its tag name in CSS.

<a id="date-and-time-controls"></a>

`--lr-form-control-label-line-height` (default `inherit`) sets the label line height, and `--lr-input-font-variant-numeric` (default `inherit`; for example `tabular-nums`) sets the field text's numeric figures, shared with `lr-input`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-input-text-align` (default `inherit`): Text alignment of the native input text.
- `--lr-input-line-height` (default `inherit`): Line height of the native input text.
- `--lr-input-number-direction` (default `ltr`): Inline direction of numeric content (`type="number"`), which renders left-to-right by default so digits and signs keep their order. Set `rtl` to start the number at the right edge in a right-to-left layout.
- `--lr-keypad-key-min-size` (default `var(--lr-icon-button-size)`): Minimum inline and block size for each on-screen keypad button.
- `--lr-form-control-transition` (default `none`): Opt-in `transition` for the control row's border, fill and focus halo; reduced motion (the operating-system setting or a `data-lr-motion="reduce"` scope) always disables it.
