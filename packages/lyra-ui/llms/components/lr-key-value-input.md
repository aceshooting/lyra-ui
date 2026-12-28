<!-- GENERATED from llms/forms/lr-key-value-input.md -->

# `lr-key-value-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-key-value-input.js';` (stable alias, registers tag)
- **Class** `LyraKeyValueInput`, unregistered from `@aceshooting/lyra-ui/components/forms/key-value-input/key-value-input.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `allowReorder` / `allow-reorder` since `unreleased`; use property `reorderable`; removal not before `41.0.0` — Components that support item reordering share the reorderable boolean property.
- **Deprecated slot** `error-text` since `unreleased`; use slot `slot="error"`; removal not before `41.0.0` — Every form control takes custom error content in the error slot.
- **Optional peers** none
- **Themeable via** 20 parts, 42 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-key-value-input-fill`, `--lr-key-value-input-border-color`, `--lr-key-value-input-radius`, `--lr-key-value-input-padding`, `--lr-key-value-input-invalid-border-color`; `footer`: `--lr-key-value-input-gap`; `form-control-label`: `--lr-form-control-required-content`; `rows`: `--lr-key-value-input-gap`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-key-value-input`

A form-associated editable key-value pair editor for environment variables, HTTP headers, MCP configuration, and structured metadata records — the editable counterpart to `<lr-env-list>`.

The control extends `FormAssociated` (`ElementInternals`) so it participates directly in native `<form>` submission, validation, reset, and session restoration. Enabled rows with non-empty keys are serialized synchronously into `value` as either a JSON object (`value-format="json"`, default) or `.env` lines (`value-format="env"`).

Pasting multi-line `KEY=VALUE` text (with `#` comments, optional `export ` prefixes, single quotes, and escaped double quotes) into an empty key input parses and inserts rows cleanly up to `max-entries`, announcing the added row count through the shared light-DOM polite announcement sink. The `limit` note tells how many entries did not fit.

Inputs use native first-strong text direction when populated and inherit host direction otherwise; explicit host `dir="ltr"` or `dir="rtl"` takes precedence. Below `30rem` container inline size, each row stacks vertically so 320px viewports stay overflow-free. Under a coarse pointer, key and value inputs floor their font size at `--lr-form-control-touch-font-size-min` (default `16px`).

### TypeScript contracts

`type LyraKeyValueValueFormat = 'json' | 'env'`

`LyraKeyValueEntry {
  readonly id?: string;
  readonly key: string;
  readonly value: string;
  readonly enabled?: boolean;
  readonly secret?: boolean;
  readonly description?: string;
  readonly readonly?: boolean;
}`

`LyraKeyValueChangeDetail {
  readonly entries: readonly LyraKeyValueEntry[];
  readonly value: string;
}`

`LyraKeyValueEntryEventDetail {
  readonly entry: LyraKeyValueEntry;
  readonly index: number;
  readonly entries: readonly LyraKeyValueEntry[];
  readonly value: string;
}`

`LyraKeyValueInputEventMap {
  'lr-input': CustomEvent<LyraKeyValueChangeDetail>;
  'lr-change': CustomEvent<LyraKeyValueChangeDetail>;
  'lr-entry-add': CustomEvent<LyraKeyValueEntryEventDetail>;
  'lr-entry-remove': CustomEvent<LyraKeyValueEntryEventDetail>;
  'lr-invalid': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
}`

### Properties & attributes

- `entries: readonly LyraKeyValueEntry[]` — Detached, frozen snapshot of all editable rows (including disabled, secret, readonly, and draft rows). Reassign a new array to replace rows. When an assignment is too large to keep whole, the control shows how many entries were kept and omitted and is invalid (`badInput`), so that an incomplete list is not submitted unnoticed. The first edit by the user accepts the entries that are shown and clears that error; the note stays until `entries` or `value` is assigned again or the form is reset.
- `value: string` — Live serialized string of enabled non-empty-key entries synchronized synchronously with `ElementInternals` and `FormData`. Assigning a JSON object, JSON entry array, or `.env` string repopulates `entries`. In `.env` text, also when pasted, a quoted value may span lines when nothing but a comment follows its closing quote. When entries are cut at the limit, or an object member is not a string, number or boolean, the `limit` note tells how many are missing and the control stays invalid until the first edit or a new assignment.
- `defaultValue: string` (attribute `value`, reflected) — Reset default for `form.reset()`.
- `valueFormat: 'json' | 'env' = 'json'` (attribute `value-format`, reflected) — Serialization format for `value`. Invalid values normalize to `'json'`.
- `allowDuplicates: boolean = false` (attribute `allow-duplicates`, reflected) — When `false`, duplicate non-empty keys among enabled rows render a localized inline `row-error` and raise `badInput` validity.
- `allowDisable: boolean = false` (attribute `allow-disable`, reflected) — Renders per-row enable checkboxes; disabled rows remain visible but are omitted from `value` and duplicate/pattern checks.
- `allowSecret: boolean = false` (attribute `allow-secret`, reflected) — Renders per-row mask/reveal buttons switching the value input between `type="password"` and `type="text"`.
- `reorderable: boolean = false` (attribute `reorderable`, reflected) — Renders per-row move up/down buttons and enables `Alt+ArrowUp` / `Alt+ArrowDown` keyboard row reordering. The legacy `allow-reorder` / `allowReorder` alias is deprecated.
- `maxEntries: number = 100` (attribute `max-entries`) — Maximum row count enforced by the Add button, `.env` paste, and `rangeOverflow` validation (clamped to `[1, 10_000]`).
- `spellcheck: boolean = true`, `autocapitalize: string = ''` and `autocorrect: boolean = true` — Editing hints for the key and value inputs. Set `spellcheck="false" autocapitalize="off" autocorrect="off"` for environment variables and other identifiers.
- `keyPlaceholder?: string` (attribute `key-placeholder`) — Placeholder for key inputs; falls back to localized `"Key"` when unset or removed.
- `valuePlaceholder?: string` (attribute `value-placeholder`) — Placeholder for value inputs; falls back to localized `"Value"` when unset or removed.
- `keyPattern?: string` (attribute `key-pattern`) — Full-string ECMA-262 regular expression validated against each enabled entry's key, raising `patternMismatch` on failure.
- `name: string` (reflected) — Form submission field name (`null` removes it).
- `required: boolean` (reflected) — Requires at least one enabled non-empty-key entry (`valueMissing` otherwise) and paints the shared required marker on `form-control-label`.
- `disabled: boolean` (reflected) — Disables all interactive controls and excludes the control from submission and validation; ancestor `<fieldset disabled>` cascades synchronously.
- `readonly: boolean = false` (reflected) — Prevents user mutations while keeping inputs focusable and submitted with the form; secret rows remain revealable when `allow-secret` is set.
- `customError: string | null` (attribute `custom-error`, reflected) — Consumer-supplied custom validity message set via `setCustomValidity()`.
- `label: string = ''` — Visible label text.
- `labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected) — Visually hides the label while preserving its accessibility role.
- `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) — Places the label above or in an inline-start column.
- `hint: string = ''` — Supporting hint text.
- `errorText: string = ''` (attribute `error-text`) — External validation error message.
- `withLabel: boolean = false` (attribute `with-label`) — SSR hint reserving the label row before slot content is observed.
- `withHint: boolean = false` (attribute `with-hint`) — SSR hint reserving the hint row before slot content is observed.
- `accessibleLabel: string | null = null` (attribute `aria-label`) — Explicit accessible name forwarded to the group container.
- `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' = 'm'` (reflected) — Visual size tier (also accepts `small`, `medium`, `large`).
- `appearance: 'outlined' | 'filled-outlined' | 'filled' | 'plain' | 'accent' = 'outlined'` (reflected) — Surface fill/border treatment.

### Methods & form lifecycle

- `focus(options?)` / `blur()` / `click()` — Forward focus/blur/click to the first available internal control; `focus()` and `click()` are synchronous no-ops under own or same-task `<fieldset disabled>` disablement.
- `checkValidity()` / `reportValidity()` / `setCustomValidity(message)` / `resetValidity()` / `getForm()` / `setFormValue(next)` — Standard `FormAssociated` validation and form-owner methods.
- `formResetCallback()` — Restores the initial default `value`/entries, resets interaction and secret-reveal state, and preserves any `setCustomValidity()` message.
- `static get validators()` — Returns the intrinsic validator catalog for `required`, `disabled`, `readonly`, `value`, `allow-duplicates`, `key-pattern`, and `max-entries`.

### Slots

- `label` — Custom label content.
- `hint` — Supporting hint content.
- `error` — Validation error content. The deprecated slot `error-text` is shown only while this one is empty.

### Events

- `lr-input` — Fired on every user edit, toggle, add, remove, reorder, or `.env` paste. Frozen `detail: { entries, value }`.
- `lr-change` — Fired when an edit commits or a row action mutates the list. Frozen `detail: { entries, value }`.
- `lr-entry-add` — Fired when a row is added via the Add button or `.env` paste. Frozen `detail: { entry, index, entries, value }`.
- `lr-entry-remove` — Fired when a row is removed. Frozen `detail: { entry, index, entries, value }`.
- `lr-invalid` — Cancelable; fired when validity fails. Calling `preventDefault()` also cancels the native `invalid` event and suppresses the browser validation bubble.
- `input` — Native `InputEvent` emitted when entries change through user interaction.
- `change` — Native `Event` emitted on commit or row mutation.
- `focus` — Native `FocusEvent` relayed once when focus enters the control from outside.
- `blur` — Native `FocusEvent` relayed once when focus leaves the control.

### CSS parts

- `form-control` — Outer wrapper around label, container, error, and hint.
- `form-control-label` — Visible label element.
- `base` — Bordered group container holding `rows` and `footer`.
- `rows` — List container for all rows.
- `row` — Individual key-value row (`data-disabled`, `data-invalid`, `data-readonly`).
- `enable-checkbox` — Per-row enable checkbox (`allow-disable`).
- `key-input` — Native key text input.
- `value-input` — Native value text or password input.
- `row-actions` — Action buttons container at the inline-end of a row.
- `secret-button` — Per-row mask/reveal toggle button (`allow-secret`).
- `move-up-button` — Per-row move-up button (`reorderable`).
- `move-down-button` — Per-row move-down button (`reorderable`).
- `remove-button` — Per-row remove button.
- `description` — Per-row description note.
- `row-error` — Per-row inline validation error.
- `footer` — Bottom bar inside `base`.
- `add-button` — Button that appends a new entry row.
- `limit` — Quiet note shown when `max-entries` is reached.
- `hint` — Supporting hint text.
- `error` — Validation error text.

### CSS custom properties & states

- `--lr-key-value-input-fill` (default: `var(--lr-color-surface)`)
- `--lr-key-value-input-border-color` (default: `var(--lr-color-border)`)
- `--lr-key-value-input-radius` (default: `var(--lr-form-control-radius)`)
- `--lr-key-value-input-padding` (default: `var(--lr-space-s)`)
- `--lr-key-value-input-gap` (default: `var(--lr-space-xs)`)
- `--lr-key-value-input-row-gap` (default: `var(--lr-space-xs)`)
- `--lr-key-value-input-field-fill` (default: `var(--lr-color-surface)`)
- `--lr-key-value-input-field-border-color` (default: `var(--lr-color-border)`)
- `--lr-key-value-input-field-radius` (default: `var(--lr-form-control-radius)`)
- `--lr-key-value-input-font-family` (default: `var(--lr-font-mono)`)
- `--lr-key-value-input-font-size` (default: `var(--lr-form-control-font-size)`)
- `--lr-key-value-input-placeholder-color` (default: `var(--lr-color-text-quiet)`)
- `--lr-key-value-input-hover-border-color` (default: `var(--lr-color-brand)`)
- `--lr-key-value-input-focus-border-color` (default: `var(--lr-color-brand)`)
- `--lr-key-value-input-invalid-border-color` (default: `var(--lr-color-danger)`)
- Shared form-control & icon-button hooks: `--lr-form-control-height`, `--lr-form-control-focus-shadow`, `--lr-form-control-transition`, `--lr-form-control-invalid-border-color`, `--lr-form-control-required-content`, `--lr-form-control-required-color`, `--lr-form-control-required-offset`, `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, `--lr-form-control-label-color`, `--lr-form-control-label-line-height`, `--lr-form-control-label-text-align`, `--lr-form-control-label-text-transform`, `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap`, `--lr-form-control-label-collapse-inline-size`, `--lr-form-control-touch-font-size-min`, `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`, `--lr-icon-button-radius`.
- Custom states: `:state(disabled)`, `:state(blank)`, `:state(readonly)`, `:state(required)`, `:state(optional)`, `:state(valid)`, `:state(invalid)`, `:state(user-valid)`, `:state(user-invalid)`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-key-value-input.js';
</script>

<lr-key-value-input
  name="env"
  label="Environment variables"
  value-format="env"
  allow-disable
  allow-secret
  reorderable
  key-pattern="[A-Z][A-Z0-9_]*"
></lr-key-value-input>
```
