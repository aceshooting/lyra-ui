<!-- GENERATED from llms/forms/lr-recurrence-input.md -->

# `lr-recurrence-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-recurrence-input.js';` (stable alias, registers tag)
- **Class** `LyraRecurrenceInput`, unregistered from `@aceshooting/lyra-ui/components/forms/input/recurrence-input.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `35.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 18 parts, 42 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `input-wrapper`: `--lr-input-gap`
- [Shared guides](../index.md#library-wide-topics)

---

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

The control inherits input labeling, reset and constraint validation. Malformed expressions and unknown time zones use `valueInvalid`. Valid schedules that violate length or pattern constraints use the same localized validation messages as `lr-input`. An empty optional value is valid. The optional selector offers hourly, daily, weekday, weekly and monthly schedules.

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
`enterkeyhint`, `error-text`, `filled`, `help-text`, `hint`, `hint-display`, `input-dir`, `inputmode`, `label-display`,
`label-placement`, `match`, `max`, `maxlength`, `min`, `minlength`, `pattern`, `pill`, `placeholder`, `readonly`, `size`, `spellcheck`, `step`,
`title`, `with-clear`, `with-hint`, `with-label`, and `without-spin-buttons`. Behavior follows the
base input and its type-specific applicability. Cron validation uses the schedule's five fields.

`type` is always `'text'`; an assigned value is ignored. The password, keypad and mask members of `lr-input` do not
exist here, and `LyraRecurrenceInput` does not extend `LyraInput`.

**Slots:** Input chrome uses the inherited `label`, `error`, `hint`, `help-text`, `start`,
`end`, `prefix`, `suffix`, and `clear-icon` slots.

**CSS parts:** `description`, `preview`, and `presets` expose the localized schedule, upcoming
times, and optional preset selector; the selector is dimmed while the field is disabled or
read-only. The inherited parts are `base`, `form-control`, `form-control-label`, `label`,
`form-control-input`, `form-control-help-text`, `input-wrapper`, `input`, `hint`, `error`, `start`, `end`, `prefix`, `suffix`, and `clear-button`.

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
  `--lr-form-control-height`, `--lr-input-control-min-height`, `--lr-input-fill`, `--lr-input-focus-border-color`,
  `--lr-input-font-family`, `--lr-input-font-size`, `--lr-input-font-variant-numeric`,
  `--lr-input-gap`, `--lr-input-line-height`, `--lr-input-padding-block`,
  `--lr-input-padding-inline`, `--lr-input-placeholder-color`, `--lr-input-radius`,
  and `--lr-input-text-align`.

Because `type` is fixed to `'text'`, the shared input base's `--lr-input-number-direction` and
time-picker tokens (`--lr-input-time-picker-active-bg`, `--lr-input-time-picker-focus-bg`,
`--lr-input-time-picker-focus-ring`, `--lr-input-time-picker-hover-bg`) do not apply here.

```js
import { describeRecurrence } from '@aceshooting/lyra-ui/components/lr-recurrence-input.js';

const label = describeRecurrence('0 9 * * MON-FRI', 'fr-FR');
```
