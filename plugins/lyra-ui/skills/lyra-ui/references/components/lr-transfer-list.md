<!-- GENERATED from llms/forms/lr-transfer-list.md -->

# `lr-transfer-list`

- **Import** `import '@aceshooting/lyra-ui/components/lr-transfer-list.js';` (stable alias, registers tag)
- **Class** `LyraTransferList`, unregistered from `@aceshooting/lyra-ui/components/forms/transfer-list/transfer-list.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `allowReorder` / `allow-reorder` since `unreleased`; use property `reorderable`; removal not before `41.0.0` — Components that support item reordering share the reorderable boolean property.
- **Deprecated property** `showCounts` / `show-counts` since `unreleased`; use property `without-counts`; removal not before `41.0.0` — Booleans default to false, so an option that is on by default is turned off with a without-* attribute.
- **Deprecated slot** `error-text` since `unreleased`; use slot `slot="error"`; removal not before `41.0.0` — Every form control takes custom error content in the error slot.
- **Optional peers** none
- **Themeable via** 47 parts, 32 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-transfer-list`

Form-associated dual-pane shuttle transfer picker for assigning 50–1,000+ items (RBAC roles, table columns, permissions, catalog items) between Available and Selected panes. Features built-in fixed-height windowed rendering for panes with more than 100 items, per-pane search filtering, select-all/none checkboxes, Shift+Click range selection, keyboard navigation (`ArrowDown`/`ArrowUp`/`Home`/`End`/`Space`/`Enter`, plus `Alt+ArrowUp`/`Alt+ArrowDown` when `reorderable` is enabled), multi-entry `FormData` submission, RTL directional mirroring, and narrow-container vertical stacking.

### Attributes & properties

- `items: readonly LyraTransferItem[]` — full assignable item catalog (`{ value, label, description?, group?, disabled? }`). Detached and frozen on write. Default `[]`.
- `value: readonly string[]` — up to 10,000 selected item values in order, including values absent from the current catalog. Transfers accept only the remaining capacity and leave other checked items available. The control submits one `FormData` entry per value under `name`. Reflected `value` attribute (comma-separated) sets `defaultValue`. Default `[]`.
- `defaultValue: readonly string[]` — reset default restored by `formResetCallback()`. Mirrors the comma-separated `value` content attribute. Default `[]`.
- `searchable: boolean` — show per-pane search inputs for filtering available and selected lists. Turning search off clears both filters and returns filtered panes to the top. Default `false`.
- `reorderable: boolean` — enable move-up and move-down reordering controls inside the selected pane. Default `false`. The legacy `allow-reorder` / `allowReorder` alias is deprecated.
- `available-label` / `availableLabel: string` — custom heading for the available pane (defaults to localized `'Available'`). Default `''`.
- `selected-label` / `selectedLabel: string` — custom heading for the selected pane (defaults to localized `'Selected'`). Default `''`.
- `without-counts` / `withoutCounts: boolean` — hide the checked/total item counts inside each pane header. Default `false`.
- `show-counts` / `showCounts: boolean` — deprecated inverse of `without-counts`. Default `true`; replace `show-counts="false"` with `without-counts`. When both are set, the last write wins.
- `readonly: boolean` — prevent interactive transfers and reordering while keeping panes browsable and focusable. Default `false`.
- `name`, `required`, `disabled`, `custom-error` / `customError`, `label`, `hint`, `error-text` / `errorText`, `accessibleLabel` (`aria-label`, default `null`), `label-display` / `labelDisplay` (`'visible' | 'hidden'`, default `'visible'`), `label-placement` / `labelPlacement` (`'top' | 'start'`, default `'top'`).

### Methods

`focus(options?)`, `blur()`, `click()`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)`, `resetValidity()`, `getForm()`, plus `static validators`.

### Slots

- `label` — custom label content.
- `hint` — custom hint content.
- `error` — custom validation error content. The deprecated slot `error-text` is shown only while this one is empty.

### Events

- `lr-transfer` — fired when items move between panes with `{ direction, moved, value }`.
- `lr-input`, `lr-change` — fired on user selection or reorder changes with `{ value }`.
- `input`, `change` — native form events. One user change fires `lr-transfer` (transfers only), `input`, `lr-input`, `change`, `lr-change`, in this order.
- `lr-invalid` — cancelable event fired when constraint validation fails.
- `focus`, `blur` — relayed when focus enters or leaves the control.

### CSS parts

`form-control`, `form-control-label`, `label`, `base`, `pane`, `available-pane`, `selected-pane`, `pane-header`, `select-all`, `select-all-checkbox`, `pane-title`, `pane-count`, `reorder-actions`, `reorder-button`, `move-up`, `move-down`, `reorder-icon`, `search`, `search-icon`, `search-input`, `search-clear`, `list-viewport`, `list`, `available-list`, `selected-list`, `group`, `group-label`, `item`, `item-checkbox`, `item-checkbox-checked` (legacy alias `item-checkbox--checked`), `item-checkbox-icon`, `item-content`, `item-label`, `item-description`, `item-group`, `empty`, `actions`, `action-button`, `move-selected-right`, `move-all-right`, `move-selected-left`, `move-all-left`, `action-icon`, `hint`, `error`, `limit` (shown when `items` has more than 10,000 entries).

### CSS custom properties

`--lr-transfer-list-gap`, `--lr-transfer-list-radius`, `--lr-transfer-list-pane-bg`, `--lr-transfer-list-pane-border-color`, `--lr-transfer-list-header-bg`, `--lr-transfer-list-pane-height`, `--lr-transfer-list-item-selected-bg`, `--lr-transfer-list-item-selected-border-color`, `--lr-transfer-list-item-active-border-color`, `--lr-transfer-list-item-hover-bg`, `--lr-transfer-list-item-active-bg`, `--lr-transfer-list-action-bg`, `--lr-transfer-list-action-border-color`, `--lr-transfer-list-action-hover-bg`, `--lr-transfer-list-action-hover-border-color`, `--lr-transfer-list-action-active-bg`, `--lr-transfer-list-search-clear-hover-bg`, `--lr-form-control-height`, `--lr-form-control-required-content`, `--lr-form-control-required-color`, `--lr-form-control-required-offset`, `--lr-form-control-invalid-border-color`, `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, `--lr-form-control-label-color`, `--lr-form-control-label-line-height`, `--lr-form-control-label-text-align`, `--lr-form-control-label-text-transform`, `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap`, `--lr-form-control-label-collapse-inline-size`, `--lr-form-control-touch-font-size-min`.

### Usage

**TypeScript contracts:**

`LyraTransferItem {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly group?: string;
  readonly disabled?: boolean;
}`

`type LyraTransferDirection = 'to-selected' | 'to-available';`

`LyraTransferValueDetail {
  readonly value: readonly string[];
}`

`LyraTransferEventDetail {
  readonly direction: LyraTransferDirection;
  readonly moved: readonly string[];
  readonly value: readonly string[];
}`

`LyraTransferListEventMap {
  'lr-input': CustomEvent<LyraTransferValueDetail>;
  'lr-change': CustomEvent<LyraTransferValueDetail>;
  'lr-transfer': CustomEvent<LyraTransferEventDetail>;
  'lr-invalid': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
}`

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-transfer-list.js';

  const picker = document.querySelector('lr-transfer-list');
  picker.items = [
    { value: 'viewer', label: 'Viewer', group: 'Core' },
    { value: 'editor', label: 'Editor', group: 'Core' },
    { value: 'admin', label: 'Administrator', group: 'Admin' },
  ];
  picker.value = ['viewer'];
</script>

<lr-transfer-list
  name="roles"
  label="Assigned roles"
  available-label="Available roles"
  selected-label="Assigned roles"
  searchable
  reorderable
  required
></lr-transfer-list>
```
