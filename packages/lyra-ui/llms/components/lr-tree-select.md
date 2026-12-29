<!-- GENERATED from llms/forms/lr-tree-select.md -->

# `lr-tree-select`

- **Import** `import '@aceshooting/lyra-ui/components/lr-tree-select.js';` (stable alias, registers tag)
- **Class** `LyraTreeSelect`, unregistered from `@aceshooting/lyra-ui/components/forms/tree-select/tree-select.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated slot** `error-text` since `unreleased`; use slot `slot="error"`; removal not before `41.0.0` — Every form control takes custom error content in the error slot.
- **Optional peers** none
- **Themeable via** 30 parts, 48 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-tree-select`

Form-associated hierarchical tree selector for org units, taxonomies, file paths, and IAM scopes. Combines Lyra's form-control chrome (`label`, `hint`, `error-text`, `required`, `disabled`, `readonly`), a positioned nonmodal popup, ancestor-preserving search, optional multi-select cascading with tri-state checkboxes, lazy branch loading, and WAI-ARIA combobox + tree keyboard navigation.

### Attributes & properties

- `nodes: readonly LyraTreeSelectNode[]` — hierarchical options (`{ id, label, value?, disabled?, selectable?, hasChildren?, children?, description? }`). Default `[]`.
- `value: string | string[]` — the selection: a string in single mode, an array of every selected value in `multiple` mode. Either mode accepts a string or an array. Default `''`.
- `defaultValue: string | string[]` (attribute `value`, reflected) — the selection a form reset restores, in the shape of `value`. The attribute names one value; assign an array for several. Default `''`.
- `values: readonly string[]` — the selection, always as an array; in `multiple` mode, submits one `FormData` entry per value under `name`. Default `[]`.
- `defaultValues: readonly string[] | undefined` — optional reset default, always as an array. While set, it takes precedence over the `value` attribute; a later `defaultValue` assignment replaces it.
- `multiple: boolean` — enable multi-selection with checkboxes and removable chips. Default `false`.
- `cascade: 'none' | 'down' | 'both'` — multi-select cascade behavior (`'down'` cascades to descendants; `'both'` also computes tri-state `aria-checked="mixed"` on ancestors). Default `'none'`.
- `leaf-only` / `leafOnly: boolean` — branch nodes toggle expand/collapse instead of selecting. Default `false`.
- `searchable: boolean` — show a search box inside the popup that filters nodes while preserving and auto-expanding ancestor paths. Default `false`.
- `with-clear` (`withClear: boolean`, reflected) / `clearable: boolean` (synced non-reflected alias) — show a clear button while a selection is present. Default `false`.
- `placeholder: string` — placeholder text when nothing is selected. Default `''`.
- `open: boolean` — popup open state. Default `false`.
- `max-tag-count` / `maxTagCount: number` — visible chips before collapsing into `+N more` (`0` = unlimited). Default `3`.
- `size: '2xs' | 'xs' | 's' | 'm' | 'l' | 'xl' | 'small' | 'medium' | 'large'` — control size tier. Default `'m'`.
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain'` — trigger visual treatment. Default `'outlined'`.
- `pill: boolean` — pill-shaped trigger corners. Default `false`.
- `readonly: boolean` — prevent interactive changes while keeping the trigger focusable. Default `false`.
- `loadChildren?: (node: LyraTreeSelectNode) => Promise<readonly LyraTreeSelectNode[]>` — async loader invoked when expanding a branch with `hasChildren: true`. Malformed entries are skipped. If none are valid, the branch finishes loading as an empty leaf. Distinct IDs may share a value. A load that would exceed 10,000 total nodes or depth 32 (roots at depth 0), or reuse an ID already in the tree, leaves existing options intact and shows the retry action. Reassigning the same loader keeps pending loads active. New `nodes` drop loaded children; their branches close and load again when opened.
- `name`, `required`, `disabled`, `custom-error` / `customError`, `label`, `hint`, `error-text` / `errorText`, `accessibleLabel` (`aria-label`, default `null`), `label-display` / `labelDisplay` (`'visible' | 'hidden'`, default `'visible'`), `label-placement` / `labelPlacement` (`'top' | 'start'`, default `'top'`).

### Methods

`show()`, `hide()`, `focus(options?)`, `blur()`, `click()`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)`, `resetValidity()`, `getForm()`, plus `static validators`.

### Slots

- `label` — custom label content.
- `hint` — custom hint content.
- `error` — custom validation error content. The deprecated slot `error-text` is shown only while this one is empty.
- `start` — decorative adornment at the inline-start of the trigger.
- `end` — decorative adornment at the inline-end of the trigger, before the expand icon.

### Events

- `lr-input`, `lr-change` — fired on user selection changes with `{ value, values }`; `value` has the shape of the property, `values` is always an array.
- `input`, `change` — native form events dispatched alongside `lr-input`/`lr-change`.
- `lr-clear` — fired when the clear button empties the selection.
- `lr-show`, `lr-hide` — cancelable events fired before opening or closing the popup. `lr-hide` is
  not cancelable when disabling, `readonly`, removal or a failed placement forces the close.
- `lr-after-show`, `lr-after-hide` — fired once the popup open/close transition settles;
  `lr-after-hide` does not follow a removal.
- `lr-expand`, `lr-collapse` — fired when a branch expands or collapses with `{ id, node }`.
- `lr-invalid` — cancelable event fired when constraint validation fails.
- `focus`, `blur` — re-dispatched from the trigger button.

### CSS parts

`form-control`, `form-control-label`, `label`, `trigger`, `display-input`, `start`, `end`, `expand-icon`, `tags`, `tag`, `tag-label`, `tag-remove`, `tag-overflow`, `clear-button`, `popup`, `search`, `search-input`, `search-clear`, `load-error`, `retry-button`, `tree`, `node`, `toggle`, `checkbox`, `node-label`, `node-description`, `empty`, `hint`, `error`, `limit` (shown when `nodes` has more than 10,000 entries).

### CSS custom properties

`--lr-tree-select-trigger-fill`, `--lr-tree-select-trigger-border-color`, `--lr-tree-select-trigger-hover-bg`, `--lr-tree-select-trigger-hover-border-color`, `--lr-tree-select-trigger-active-bg`, `--lr-tree-select-trigger-min-height`, `--lr-tree-select-trigger-padding`, `--lr-tree-select-open-border-color`, `--lr-tree-select-open-shadow`, `--lr-tree-select-radius`, `--lr-tree-select-gap`, `--lr-tree-select-font-size`, `--lr-tree-select-popup-max-height`, `--lr-tree-select-popup-padding`, `--lr-tree-select-indent`, `--lr-tree-select-node-active-bg`, `--lr-tree-select-node-selected-bg`, `--lr-tree-select-node-selected-border-color`, `--lr-tree-select-node-selected-color`, `--lr-tree-select-tag-bg`, `--lr-tree-select-tag-color`, `--lr-tree-select-tag-max-size`, `--lr-tree-select-tag-padding`, `--lr-tree-select-tag-radius`, `--lr-tree-select-tag-font-size`, `--lr-tree-select-tag-remove-hover-bg`, `--lr-tree-select-clear-hover-bg`, `--lr-tree-select-search-clear-hover-bg`, `--lr-tree-select-retry-hover-bg`, `--lr-tree-select-toggle-hover-bg`, `--lr-form-control-height`, `--lr-form-control-required-content`, `--lr-form-control-required-color`, `--lr-form-control-required-offset`, `--lr-form-control-invalid-border-color`, `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, `--lr-form-control-label-color`, `--lr-form-control-label-line-height`, `--lr-form-control-label-text-align`, `--lr-form-control-label-text-transform`, `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap`, `--lr-form-control-label-collapse-inline-size`, `--lr-form-control-touch-font-size-min`, `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius`.

### Usage

**TypeScript contracts:**

`LyraTreeSelectNode {
  readonly id: string;
  readonly label: string;
  readonly value?: string;
  readonly disabled?: boolean;
  readonly selectable?: boolean;
  readonly hasChildren?: boolean;
  readonly children?: readonly LyraTreeSelectNode[];
  readonly description?: string;
}`

`LyraTreeSelectValueDetail {
  readonly value: string | readonly string[];
  readonly values: readonly string[];
}`

`LyraTreeSelectBranchDetail {
  readonly id: string;
  readonly node: LyraTreeSelectNode;
}`

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-tree-select.js';

  const picker = document.querySelector('lr-tree-select');
  picker.nodes = [
    {
      id: 'eng',
      label: 'Engineering',
      children: [
        { id: 'eng-fe', label: 'Frontend' },
        { id: 'eng-be', label: 'Backend' },
      ],
    },
  ];
</script>

<lr-tree-select
  name="department"
  label="Department"
  placeholder="Choose a team…"
  searchable
  clearable
  required
></lr-tree-select>
```
