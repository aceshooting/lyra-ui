<!-- GENERATED from llms/forms/lr-unit-picker.md -->

# `lr-unit-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-unit-picker.js';` (stable alias, registers tag)
- **Class** `LyraUnitPicker`, unregistered from `@aceshooting/lyra-ui/components/forms/unit-picker/unit-picker.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `25.5.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 15 parts, 11 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-unit-picker`

The `start` and `end` slots forward adornments to both compact and searchable triggers.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`").

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column sized by `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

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
[catalog helper reference](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/country-time-zone-and-unit-catalog-helpers.md#country-time-zone-and-unit-catalog-helpers).

The shared `part="limit"` notice uses `catalogPickerInputLimit` for original input omitted beyond
the 1,024-position catalog ceiling. It remains separate from popup row overflow. Snapshot rebinds,
fresh replacement/default clearing, quiet mounting/reconnection, and later polite announcements
follow the shared field contract.

**Field API:** `label`, `hint`, `errorText` (`error-text`), `placeholder`, `accessibleLabel`
(`aria-label`), `name`, `form`, `value`, `defaultValue`, `required`, `disabled`, `customError`
(`custom-error`), `size`, `withClear` (`with-clear`; `clearable` is a second name), `searchable`, `topLayer` (`top-layer`),
`positioningStrategy` (`positioning-strategy`), `autocomplete`, `inputMode` (`inputmode`),
`enterKeyHint` (`enterkeyhint`), `spellcheck`, `autocapitalize`, `autocorrect`, and readonly `input`.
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
