<!-- GENERATED from llms/forms/lr-editable.md -->

# `lr-editable`

- **Import** `import '@aceshooting/lyra-ui/components/lr-editable.js';` (stable alias, registers tag)
- **Class** `LyraEditable`, unregistered from `@aceshooting/lyra-ui/components/forms/editable/editable.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `38.3.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `selectOnFocus` / `select-on-focus` since `unreleased`; use property `without-select-on-focus`; removal not before `41.0.0` — A boolean that defaults to true cannot be switched off by leaving its attribute out.
- **Deprecated property** `showControls` / `show-controls` since `unreleased`; use property `with-controls`; removal not before `41.0.0` — Optional parts that are off by default use the with- prefix.
- **Optional peers** none
- **Themeable via** 14 parts, 37 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-editable`

A form-associated inline display-to-edit text primitive for renaming titles, headings, labels, and
cells without heavy form chrome. At rest it displays an interactive preview (`[part="preview"]`);
activating it swaps in a native `<input type="text">` (or `<textarea>` when `multiline` is set)
bound with Lit's `live()` directive. Pressing `Escape` cancels the edit, restores the prior value
and dirty state, and returns focus to `[part="preview"]`.

Removing `label`, `hint`, `error-text`, `placeholder`, or `autocapitalize` safely omits the
corresponding text without throwing. Under a coarse pointer, the editing surface respects
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` disables it). Explicit host
`dir="ltr"` or `dir="rtl"` takes precedence over value-based direction on the internal editor.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-editable.js';
</script>

<lr-editable
  name="title"
  label="Project title"
  value="Quarterly roadmap"
  placeholder="Enter a title…"
  with-controls
></lr-editable>
```

### TypeScript Contracts

`type LyraEditableActivationMode = 'click' | 'dblclick' | 'focus'`

`type LyraEditableSubmitMode = 'both' | 'enter' | 'blur' | 'none'`

`LyraEditableValueDetail {
  readonly value: string;
}`

`LyraEditableCommitDetail {
  readonly value: string;
  readonly previousValue: string;
}`

`LyraEditableCancelDetail {
  readonly value: string;
  readonly draft: string;
}`

`LyraEditableEventMap {
  'lr-edit-start': CustomEvent<LyraEditableValueDetail>;
  'lr-input': CustomEvent<LyraEditableValueDetail>;
  'lr-change': CustomEvent<LyraEditableValueDetail>;
  'lr-submit': CustomEvent<LyraEditableCommitDetail>;
  'lr-cancel': CustomEvent<LyraEditableCancelDetail>;
  'lr-invalid': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
}`

### Properties

| Property | Attribute | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `value` | `value` | `string` | `''` | Live text value submitted with the owning `<form>`. |
| `defaultValue` | `value` | `string` | `''` | Reset default restored by `form.reset()`. |
| `name` | `name` | `string` | `''` | Form field name reflected synchronously for `FormData`. |
| `placeholder` | `placeholder` | `string` | `''` | Placeholder text shown in preview when `value` is empty and forwarded to the editor. |
| `editing` | `editing` | `boolean` | `false` | Whether the editing `<input>` or `<textarea>` is currently active. Reflected. |
| `activationMode` | `activation-mode` | `LyraEditableActivationMode` | `'click'` | How pointer or focus interaction enters edit mode (`'click'`, `'dblclick'`, or `'focus'`). Invalid values normalize to `'click'`. Reflected. |
| `submitMode` | `submit-mode` | `LyraEditableSubmitMode` | `'both'` | Which interaction commits edits (`'both'`, `'enter'`, `'blur'`, or `'none'`). Invalid values normalize to `'both'`. Reflected. |
| `multiline` | `multiline` | `boolean` | `false` | Renders `<textarea>` while editing, preserves line breaks in preview, and commits via `Ctrl+Enter`/`Cmd+Enter`. Reflected. |
| `rows` | `rows` | `number` | `3` | Visible rows for the multiline `<textarea>` editor (clamped to `1`–`100`; blank attributes keep `3`). |
| `withoutSelectOnFocus` | `without-select-on-focus` | `boolean` | `false` | Places the caret at the end instead of selecting the entire text on entering edit mode. Reflected. (Deprecated inverse: `selectOnFocus` / `select-on-focus`.) |
| `withControls` | `with-controls` | `boolean` | `false` | Renders inline edit, submit, and cancel icon buttons (`[part="controls"]`). Reflected. (Deprecated alias: `showControls` / `show-controls`.) |
| `disabled` | `disabled` | `boolean` | `false` | Disables interaction and bars constraint validation. Reflected synchronously. |
| `readonly` | `readonly` | `boolean` | `false` | Prevents entering edit mode and suspends constraint validation while keeping preview focusable and form-submittable. Reflected. |
| `required` | `required` | `boolean` | `false` | Participates in native constraint validation (`valueMissing`). Reflected synchronously. |
| `label` | `label` | `string` | `''` | Visible label text rendered above or beside the control. |
| `labelDisplay` | `label-display` | `'visible' \| 'hidden'` | `'visible'` | Controls whether the label renders visibly or stays screen-reader-only (`'hidden'`). Reflected. |
| `labelPlacement` | `label-placement` | `'top' \| 'start'` | `'top'` | Positions the label above (`'top'`) or inline-start beside (`'start'`) the control. Reflected. |
| `hint` | `hint` | `string` | `''` | Supporting hint text below the control. |
| `errorText` | `error-text` | `string` | `''` | Error text below the control. |
| `customError` | `custom-error` | `string \| null` | `null` | Reflected consumer-supplied validation message set via `setCustomValidity()`. |
| `accessibleLabel` | `aria-label` | `string \| null` | `null` | Explicit host `aria-label`: names the editor, an empty preview button, or the group around a preview button that shows a value (the button keeps the value as its name). |
| `spellcheck` | `spellcheck` | `boolean` | `true` | Forwarded to the internal editor's `spellcheck` attribute. |
| `autocapitalize` | `autocapitalize` | `string` | `''` | Forwarded to the internal editor's `autocapitalize` attribute; empty omits it. |
| `autocorrect` | `autocorrect` | read: `boolean`; write: `boolean \| string` | `true` | Native editing-assistance state forwarded as `autocorrect="on"\|"off"` when explicitly configured. |
| `wrap` | `wrap` | `'soft' \| 'hard' \| 'off'` | `'soft'` | Native `<textarea>` wrapping behavior when `multiline` is set. |
| `form` | `form` | `HTMLFormElement \| null` | `null` | Browser-resolved owning form (or external form id/element on write). |

Also inherits the read-only `FormAssociated` getters `effectiveDisabled`, `labels`, `validity`,
`validationMessage`, and `willValidate`, plus `static validators`.

### Methods

| Method | Signature | Description |
| --- | --- | --- |
| `edit()` | `edit(): boolean` | Enters edit mode if enabled and not readonly, capturing the pre-edit value for Escape rollback and focusing the editor. |
| `submit()` | `submit(): boolean` | Commits the current draft if editing and exits to preview. |
| `cancel()` | `cancel(): boolean` | Discards the current draft, restores the pre-edit value and dirty state, and exits to preview. |
| `select()` | `select(): void` | Selects all text in the active internal `<input>` or `<textarea>` while editing. |
| `focus(options?)` | `focus(options?: FocusOptions): void` | Focuses the active internal editor or preview trigger when not disabled. |
| `blur()` | `blur(): void` | Blurs the active shadow control. |
| `click()` | `click(): void` | Forwards `click()` to the active internal editor or preview trigger when not disabled. |
| `setFormValue(value)` | `setFormValue(next: string): void` | Updates `value` and the submitted form value synchronously. |
| `getForm()` | `getForm(): HTMLFormElement \| null` | Returns the browser-resolved owning `<form>`. |
| `setCustomValidity(message)` | `setCustomValidity(message: string): void` | Sets or clears a consumer-supplied validation message (survives `form.reset()`). |
| `resetValidity()` | `resetValidity(): void` | Clears custom validity and recomputes intrinsic constraints. |
| `checkValidity()` | `checkValidity(): boolean` | Checks native constraint validity through `ElementInternals`. |
| `reportValidity()` | `reportValidity(): boolean` | Checks and reports native constraint validity, marking the control interacted. |

### Events

| Event | Detail | Cancelable | Description |
| --- | --- | --- | --- |
| `lr-edit-start` | `LyraEditableValueDetail` (`{ readonly value: string }`) | No | Fired when entering edit mode. |
| `lr-input` | `LyraEditableValueDetail` (`{ readonly value: string }`) | No | Fired on every user edit while in edit mode. |
| `lr-change` | `LyraEditableValueDetail` (`{ readonly value: string }`) | No | Fired when a committed edit changes the value from its pre-edit value. |
| `lr-submit` | `LyraEditableCommitDetail` (`{ readonly value: string; readonly previousValue: string }`) | No | Fired whenever an active edit commits. |
| `lr-cancel` | `LyraEditableCancelDetail` (`{ readonly value: string; readonly draft: string }`) | No | Fired whenever an active edit is cancelled. `value` is the restored value, `draft` the discarded text. |
| `lr-invalid` | `null` | Yes | Fired when a validity check fails; `preventDefault()` suppresses the native validation bubble. |
| `input` | none (`InputEvent`) | No | Native-style composed event relayed on user edits. |
| `change` | none (`Event`) | No | Native-style composed event dispatched when a committed edit changes the value. |
| `focus` | none (`FocusEvent`) | No | Re-dispatched when the active preview or editor receives focus. |
| `blur` | none (`FocusEvent`) | No | Re-dispatched when focus leaves the control entirely. |

### Slots

| Slot | Description |
| --- | --- |
| `label` | Custom label content. |
| `hint` | Custom hint content. |
| `error` | Custom error content. |
| `preview` | Custom display content shown inside `[part="preview-text"]` when not editing. |
| `edit-icon` | Custom icon for `[part="edit-button"]`. |
| `submit-icon` | Custom icon for `[part="submit-button"]`. |
| `cancel-icon` | Custom icon for `[part="cancel-button"]`. |

### CSS Parts

| Part | Description |
| --- | --- |
| `form-control` | Outer wrapper around label, editable control, error, and hint. |
| `form-control-label` | The `<label>` element carrying the required marker when `required`. |
| `label` | Wrapper around visible label text and the `label` slot. |
| `base` | Main inline container wrapping the preview or editor and optional action controls. |
| `preview` | Interactive display trigger (`<button>` when editable, `role="textbox"` when `readonly`). |
| `preview-text` | Text container inside `preview` holding the live value, placeholder, or `preview` slot. |
| `input` | The native `<input type="text">` rendered while `editing` and `!multiline`. |
| `textarea` | The native `<textarea>` rendered while `editing` and `multiline`. |
| `controls` | Container around inline edit, submit, and cancel icon buttons when `with-controls` is set. |
| `edit-button` | Icon button that enters edit mode when `with-controls` is set and `!editing && !readonly`. |
| `submit-button` | Icon button that commits the draft when `with-controls` is set and `editing`. |
| `cancel-button` | Icon button that cancels the draft when `with-controls` is set and `editing`. |
| `hint` | Supporting hint message below the control. |
| `error` | Error message below the control. |

### CSS Custom States

- `:state(editing)` — Matches while edit mode is active.
- `:state(blank)` — Matches while `value` is empty.
- `:state(disabled)` — Matches while effectively disabled (own `disabled` or ancestor `<fieldset disabled>`).
- `:state(required)` / `:state(optional)` — Reflects `required`.
- `:state(valid)` / `:state(invalid)` — Live validity (never matches while disabled or readonly).
- `:state(user-valid)` / `:state(user-invalid)` — Validity after user interaction or `reportValidity()`.

### Themeable Custom Properties

- `--lr-editable-padding` (default `var(--lr-space-xs) var(--lr-space-s)`) — Padding of the preview and editing surfaces.
- `--lr-editable-radius` (default `var(--lr-radius)`) — Corner radius of the preview and editing surfaces.
- `--lr-editable-preview-bg` (default `transparent`) — Resting background of the preview trigger.
- `--lr-editable-preview-hover-bg` (default `var(--lr-color-surface-raised)`) — Hover background of the preview trigger.
- `--lr-editable-preview-border-color` (default `transparent`) — Resting border color of the preview trigger.
- `--lr-editable-input-bg` (default `var(--lr-color-surface)`) — Background of the editing input or textarea.
- `--lr-editable-input-border-color` (default `var(--lr-color-border)`) — Resting border color of the editing input or textarea.
- `--lr-editable-focus-border-color` (default `var(--lr-color-brand)`) — Border color of the editing input or textarea while hovered or focused.
- `--lr-editable-placeholder-color` (default `var(--lr-color-text-quiet)`) — Color of placeholder text in preview and edit modes.
- `--lr-editable-font-family` (default `inherit`) — Font family of the preview and editing text surfaces.
- `--lr-form-control-label-gap`, `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, `--lr-form-control-label-color`, `--lr-form-control-label-line-height`, `--lr-form-control-label-text-align`, `--lr-form-control-label-text-transform`, `--lr-form-control-label-inline-size`, `--lr-form-control-label-collapse-inline-size`, `--lr-form-control-height` — Shared label typography, placement, and spacing hooks.
- `--lr-form-control-required-content`, `--lr-form-control-required-color`, `--lr-form-control-required-offset` — Shared required-field marker hooks.
- `--lr-form-control-invalid-border-color` — Resting border while matching `:state(user-invalid)`.
- `--lr-form-control-focus-shadow` — Additive focus halo while focused.
- `--lr-form-control-transition` — Opt-in border/halo transition on the editor.
- `--lr-form-control-touch-font-size-min` — Touch font-size floor under coarse pointers.
- `--lr-icon-button-bg`, `--lr-icon-button-hover-bg`, `--lr-icon-button-active-bg`, `--lr-icon-button-border`, `--lr-icon-button-hover-border`, `--lr-icon-button-active-border`, `--lr-icon-button-color`, `--lr-icon-button-hover-color`, `--lr-icon-button-active-color`, `--lr-icon-button-radius` — Inline action button hooks when `with-controls` is enabled.
