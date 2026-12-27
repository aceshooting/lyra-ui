<!-- GENERATED from llms/forms/lr-duration-input.md -->

# `lr-duration-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-duration-input.js';` (stable alias, registers tag)
- **Class** `LyraDurationInput`, unregistered from `@aceshooting/lyra-ui/components/forms/input/duration-input.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `35.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 8 parts, 35 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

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
