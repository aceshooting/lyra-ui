<!-- GENERATED from llms/forms/lr-time-zone-picker.md -->

# `lr-time-zone-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-time-zone-picker.js';` (stable alias, registers tag)
- **Class** `LyraTimeZonePicker`, unregistered from `@aceshooting/lyra-ui/components/forms/time-zone-picker/time-zone-picker.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `25.5.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 17 parts, 19 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `compact-trigger`: `--lr-time-zone-picker-compact-active-bg`, `--lr-time-zone-picker-compact-bg`, `--lr-time-zone-picker-compact-border-color`, `--lr-time-zone-picker-compact-color`, `--lr-time-zone-picker-compact-hover-bg`, `--lr-time-zone-picker-compact-hover-border-color`, `--lr-time-zone-picker-compact-radius`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-time-zone-picker`

Use the `start` and `end` slots for inline trigger adornments. Mark decorative icons `aria-hidden="true"`. A collapsed `trigger-display="compact"` trigger shows only `compact-icon`; `start`, `end` and the `limit` notice appear when it expands.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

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
with spaces (`label-format="display"`, the default); set `label-format="iana"` to display raw
IANA identifiers instead. Explicit `label` overrides still win, and `searchable` matches both
forms. Set `allow-unknown-value` to accept and display committed identifiers absent from the
catalog (such as legacy IANA aliases) without raising a catalog mismatch validation error.
Selection does not change the application's time zone or calculate offsets, clocks or daylight
saving transitions. Catalog types and `getTimeZoneCodes()` are documented in the
[catalog helper reference](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/country-time-zone-and-unit-catalog-helpers.md#country-time-zone-and-unit-catalog-helpers).

The shared `part="limit"` notice uses `catalogPickerInputLimit` for original input omitted beyond
the 1,024-position catalog ceiling. It remains separate from popup row overflow. Snapshot rebinds,
fresh replacement/default clearing, quiet mounting/reconnection, and later polite announcements
follow the shared field contract.

**Field API:** `label`, `hint`, `errorText` (`error-text`), `placeholder`, `accessibleLabel`
(`aria-label`), `name`, `form`, `value`, `defaultValue`, `required`, `disabled`, `customError`
(`custom-error`), `size`, `withClear` (`with-clear`; `clearable` is a second name), `searchable`, `labelFormat` (`label-format`, `'display' | 'iana'`,
default `'display'`), `triggerDisplay` (`trigger-display`, `'full' | 'compact'`, default `'full'`),
`allowUnknownValue` (`allow-unknown-value`, default `false`), `topLayer` (`top-layer`),
`positioningStrategy` (`positioning-strategy`), `autocomplete`, `inputMode` (`inputmode`),
`enterKeyHint` (`enterkeyhint`), `spellcheck`, `autocapitalize`, `autocorrect`, and readonly `input`.
With `trigger-display="compact"`, the control collapses to an accessible icon-only
`compact-trigger` button named by host `aria-label`, the `label` slot, the `label` property, or the localized
`timeZonePickerLabel` string (describing the committed zone via a visually hidden node). Activating
it (click, Enter, Space, ArrowDown, or ArrowUp) expands the display-input (`:state(expanded)`) and
opens the listbox; selecting a zone or pressing Escape collapses back and returns focus to
`compact-trigger`, while outside clicks or Tabbing away collapse without stealing focus.
Defaults and form/editing methods follow the
[shared contract](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/components/lr-country-picker.md), including
`getForm()`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)` and
`resetValidity()` for the owning form and consumer validation messages.

**Events:** `lr-change-request` (cancelable, `detail: { value, previousValue }`; vetoes or lets a
listener resolve a user choice or clear by assigning `value`, as in `lr-currency-picker`), `input`,
`lr-input`, `change`, `lr-change`, `focus`, `blur`, `lr-invalid`, `lr-load-error` (`detail: { error }`).
On filter-load failure, `search-error` and `search-retry` expose the localized notice and retry
action. `--lr-form-control-invalid-border-color` themes the resting invalid border.
The popup emits `lr-show`, `lr-hide`, `lr-after-show`, `lr-after-hide`, `lr-activate`, and `lr-clear`
in both modes, following the country picker's event contract.
**Slots:** `label`, `hint`, `error`, `start`, `end`, `compact-icon`.
**CSS parts:** `form-control`, `form-control-label`, `hint`, `error`, `limit`, `compact-trigger`,
`compact-icon`, `select-trigger`,
`select-display-input`, `select-listbox`, `select-option`, `select-option-overflow`, `select-option-sub`, `select-group-label`,
`select-clear-button`, `search-error`, and `search-retry`.
**Custom states:** `expanded` (matches while `trigger-display="compact"` is expanded), plus the
shared form validity and disabled states.
`--lr-positioning-strategy` (`absolute` or `fixed`) on the picker or an ancestor sets the popup
strategy while `positioning-strategy` is unset; an unsupported attribute value reads back as unset.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-time-zone-picker.js';
</script>
<lr-time-zone-picker name="zone" label="Time zone" value="UTC" searchable></lr-time-zone-picker>
```

Further custom properties:

- `--lr-time-zone-picker-compact-bg` (default `var(--lr-color-surface)`): Resting background of `compact-trigger`.
- `--lr-time-zone-picker-compact-border-color` (default `var(--lr-color-border)`): Resting border color of `compact-trigger`.
- `--lr-time-zone-picker-compact-color` (default `var(--lr-color-text)`): Icon color of `compact-trigger`.
- `--lr-time-zone-picker-compact-radius` (default `var(--lr-form-control-radius)`): Corner radius of `compact-trigger`.
- `--lr-time-zone-picker-compact-hover-bg` (default `var(--lr-color-brand-quiet)`): Hover background of `compact-trigger`.
- `--lr-time-zone-picker-compact-hover-border-color` (default `var(--lr-time-zone-picker-compact-border-color)`): Hover border color of `compact-trigger`.
- `--lr-time-zone-picker-compact-active-bg`: Pressed background of `compact-trigger` (derived from hover when unset).
- `--lr-time-zone-picker-expanded-inline-size` (default `var(--lr-size-16rem)`): Inline size of the expanded display-input wrapper in compact mode.
- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
