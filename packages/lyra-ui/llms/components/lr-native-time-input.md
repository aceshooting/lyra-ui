<!-- GENERATED from llms/forms/lr-native-time-input.md -->

# `lr-native-time-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-native-time-input.js';` (stable alias, registers tag)
- **Class** `LyraNativeTimeInput`, unregistered from `@aceshooting/lyra-ui/components/forms/input/native-time-input.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 16 parts, 42 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `input-wrapper`: `--lr-input-gap`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-native-time-input`

Inherits `lr-input`'s `label-placement` attribute and its label-column tokens
(`--lr-form-control-label-inline-size`, `--lr-form-control-label-gap`,
`--lr-form-control-label-collapse-inline-size`) and touch floor
(`--lr-form-control-touch-font-size-min`).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

The Lyra 7 browser-native time field preserved under an explicit tag. It shares the input
implementation with `lr-input`, always edits a native `type="time"` input (assigning `type` is ignored), and retypes
`min`/`max` so time-shaped attributes such as `09:00:30` are forwarded verbatim instead of parsed
as numbers; the `min` and `max` properties take strings only, unlike those of `lr-input`. Use it when the browser/OS picker is preferred; new `wa-time-input` migrations should
use the segmented `lr-time-input` above.

The `inputMinimum` and `inputMaximum` validation messages format the bound as a local clock
time. The `inputStepMismatch` message gives the interval in seconds, including the native
default of 60 seconds.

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
`nativeTime instanceof LyraInput` is false. The password reveal members, slots and parts and a settable
`type` exist on `lr-input` only.

**Inherited attributes:** `appearance`, `aria-label`, `autocapitalize`, `autocomplete`,
`autocorrect`, `autofocus`, `clearable`, `debounce`, `enterkeyhint`, `error-text`, `filled`,
`help-text`, `hint-display`, `input-dir`, `inputmode`, `label`, `label-display`, `label-placement`, `match`, `maxlength`,
`minlength`, `pattern`, `pill`, `placeholder`, `readonly`,
`size`, `spellcheck`, `title`, `with-clear`, `with-hint`, `with-label`, and `without-spin-buttons`.
They keep their `lr-input` meanings and defaults where applicable to a native time field (including
`appearance="outlined"`); text constraints do not change its fixed `type="time"` behavior.

**Inherited slots:** `clear-icon`, `help-text`, `prefix`, and `suffix`, alongside the
label/hint/error/start/end slots.

**Inherited CSS parts:** `clear-button`, `form-control`, `form-control-help-text`,
`form-control-input`, `form-control-label`, `label`,
`prefix`, and `suffix`. Conditional parts appear only when their associated content or action is rendered.

**Inherited theme properties:** `--lr-form-control-focus-shadow`,
`--lr-form-control-required-color`, `--lr-form-control-required-content`,
`--lr-form-control-required-offset`, `--lr-input-action-active-bg`,
`--lr-input-action-active-color`, `--lr-input-action-color`, `--lr-input-action-hover-color`,
`--lr-input-border-color`, `--lr-input-control-height`, `--lr-form-control-height`, `--lr-input-control-min-height`,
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

**CSS parts:** the inherited parts listed above, `base`, `input-wrapper`, `input`, `start`, `end`,
`hint` and `error`, plus `time-input` on the same control-row node as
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
- `--lr-input-text-align` (default `inherit`): Text alignment of the native input text.
- `--lr-form-control-transition` (default `none`): Opt-in `transition` for the control row's border, fill and focus halo; reduced motion (the operating-system setting or a `data-lr-motion="reduce"` scope) always disables it.

Because `type` is fixed to `'time'`, the shared input base's `--lr-input-number-direction` token does not apply here.
