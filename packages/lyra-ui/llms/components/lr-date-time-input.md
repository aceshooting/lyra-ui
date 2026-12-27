<!-- GENERATED from llms/forms/lr-date-time-input.md -->

# `lr-date-time-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-date-time-input.js';` (stable alias, registers tag)
- **Class** `LyraDateTimeInput`, unregistered from `@aceshooting/lyra-ui/components/forms/date-time-input/date-time-input.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `35.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 20 parts, 14 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-date-time-input`

Form-associated field for one date and time. The calendar and segmented time editor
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
  the epoch, counted on the wall clock of `time-zone`; the clock offers the times of that day that
  fit. Enter in a date or time field submits the form. Use `'any'` to allow any supported time.
- `name`, `required`, `disabled`, `readonly`, `label`, `hint`, and `errorText` follow the
  form control conventions; validity follows a `readonly` write at once. `locale` and `strings`
  support localized editing and validation, and a registered custom message locale reaches both
  editors.
- `size: LyraSize = 'm'` (reflected) — visual size forwarded to both the date and time editors.
- `appearance: LyraAppearance = 'outlined'` (reflected) — visual appearance forwarded to both editors.
- `pill: boolean = false` (reflected) — pill corners forwarded to both editors.
- `withClear: boolean = false` (attribute `with-clear`, reflected; synced non-reflected alias `clearable: boolean = false`) — shows clear controls on both editors when populated.
- `labelDisplay: LyraLabelDisplay = 'visible'` (attribute `label-display`, reflected) — controls whether the label renders visibly or screen-reader-only (`'hidden'`).
- `labelPlacement: LyraLabelPlacement = 'top'` (attribute `label-placement`, reflected) — places the label above (`'top'`) or inline-start beside (`'start'`) the editors.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — accessible name for the
  editor group.

- `customError` (attribute `custom-error`) supplies a validation message that survives form reset.

**Events:** native `input`, `change`, `focus`, and `blur` notifications and the typed aliases
`lr-input` and `lr-change` with `{ value, previousValue }`; `lr-invalid` reports invalid form
submission. Use the field validity API (`validity`, `validationMessage`, `checkValidity()`,
`reportValidity()`, and `setCustomValidity()`) for constraint feedback. The browser's validation
bubble anchors to the date editor. The editors' own popup, clear and validity events
(`lr-show`, `lr-hide`, `lr-clear`, …) stay inside the field. A `value` written from an `lr-input`
listener reaches both editors at once, so the same gesture's `lr-change` keeps it.

When the browser restores a form value, both editors show the restored date and time. The field
discards unfinished edits and clears the previous interaction state. A custom error still applies.

A host `aria-describedby` or `ariaDescribedByElements` describes the editor group ahead of its
hint and error (see External descriptions in the forms guide). While the field matches
`:state(user-invalid)`, both editors take `--lr-form-control-invalid-border-color`. It also publishes
`disabled`, `required`, `optional`, `valid`, `invalid` and `user-valid`, like every form control.

**Slots:** `label`, `hint`, and `error` supply field chrome.

**CSS parts:** `form-control` groups the field and its chrome, `form-control-label` wraps its
`label` part (the caption text), `base` holds the editors, and `date` and `time` expose the respective editor hosts.
`date-input-wrapper`, `date-input`, `date-clear-button`, `date-expand-button`, `date-popup`, and
`date-picker` forward the primary `<lr-date-input>` surfaces via `exportparts`; `time-input-wrapper`,
`time-input`, `time-segment`, `time-clear-button`, `time-expand-button`, and `time-popup` forward
the primary `<lr-time-input>` surfaces.
`hint` and `error` hold supporting text and validation feedback.

**Methods:** `focus()` focuses the date editor, `blur()` blurs the editor holding focus, and
`click()` activates the date editor when enabled. `getForm()` returns the owning form.
`resetValidity()` clears the custom error and evaluates the current field constraints.
Also exposes `static validators`.

The caption supports `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`,
`--lr-form-control-label-color`, `--lr-form-control-label-line-height`, `--lr-form-control-label-text-align`,
`--lr-form-control-label-text-transform`, and `--lr-form-control-label-gap`. With
`label-placement="start"`, `--lr-form-control-height` aligns the label to the first line of the
editors, `--lr-form-control-label-inline-size` (default `30%`) sets the label column width, and
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`) sets the width below
which the label collapses above the editors. Use `--lr-form-control-required-content`,
`--lr-form-control-required-color`, and `--lr-form-control-required-offset` to style its required
marker.
