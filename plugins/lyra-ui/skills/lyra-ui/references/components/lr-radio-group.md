<!-- GENERATED from llms/forms/lr-radio-group.md -->

# `lr-radio-group`

- **Import** `import '@aceshooting/lyra-ui/components/lr-radio-group.js';` (stable alias, registers tag)
- **Compound usage registrations** `import '@aceshooting/lyra-ui/components/lr-radio.js';`, `import '@aceshooting/lyra-ui/components/lr-radio-button.js';` — required by the consumer-supplied child tags in this reference; usage-only, not registration dependencies of `lr-radio-group`
- **Class** `LyraRadioGroup`, unregistered from `@aceshooting/lyra-ui/components/forms/radio/radio-group.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 12 parts, 17 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `form-control-label`: `--lr-form-control-required-content`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-radio-group`

`label-placement="start"` (default `top`) puts the label in an inline-start column, shared with the other fields (see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement)); the toolbar slot then follows the options on its own row, aligned under them.

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The default label size follows `--lr-form-control-font-size`.

Place supplementary controls in `slot="toolbar"` between the group label and its options.
The `toolbar` CSS part styles the wrapper. Toolbar controls are independent of option selection.
Set `labelDisplay` to `hidden` (or `label-display="hidden"`) to visually hide the group label while preserving its accessible name.

**Server rendering:** `render-and-hydrate`, static-safe. Its `lr-radio` options are served with
their circles and the selection of the group's `value`; `lr-radio-button` options join their corners
after hydration. Selecting an option needs the component's script.

A labeled, keyboard-navigable group of `lr-radio` controls. Home/End and all four arrow keys move
focus and select the next enabled radio, whatever the orientation: Down/Right select the next
option and Up/Left the previous one. Left/Right mirror under RTL, and disabled options are skipped.
A descendant can cancel navigation by calling `preventDefault()` on the keydown event.

For an exactly-one choice in button chrome (text alignment, view mode), prefer this group with
`lr-radio-button` over `lr-toggle-group`: `role="radio"` conveys exclusivity and position, which
`aria-pressed` cannot. A choice the user may clear belongs on `lr-toggle-group selection-mode="single"`.

Host `aria-describedby` references resolve onto the internal `role="radiogroup"` before its local
hint/error guidance. References track unresolved IDs, target replacement/removal/reinsertion,
reconnect, and document adoption. Group descriptions remain on the group; child radios can carry
their own separately authored descriptions.

The error precedes the hint in the rendered control and in its accessible description.
An individually disabled radio keeps its checked value and is omitted from form submission.

**Properties:** `label`, `hint`, `helpText` (`help-text`, Shoelace alias), `errorText`
(`error-text`), `name` (empty by default, with the empty attribute omitted), live `value`, reflected
`defaultValue` (attribute `value`; Shoelace's `default-value` is also accepted), `customError`
(`custom-error`), `required`, `disabled`, `orientation: 'vertical' | 'horizontal' = 'vertical'`,
`withLabel`/`withHint` (`with-label`/`with-hint` SSR presence hints), `aria-label` (through
`accessibleLabel`; attribute presence wins, including `aria-label=""`, and suppresses the
visible-label `aria-labelledby` fallback), and `size: LyraSize = 'm'` (reflected) — the size of the
group's **own** chrome, on the shared ladder and accepting both `2xs`/`xs`/`s`/`m`/`l`/`xl` and
`small`/`medium`/`large`. It scales the group's label type size and the gaps around and between its
options off the same values the controls themselves use, and projects that tier to every owned
`<lr-radio>`/`<lr-radio-button>` child (including children added later). Group size and name are
authoritative through each option's `effectiveSize`/`effectiveName`, but never rewrite the child's
authored public properties or attributes; late child writes are restored immediately on removal or
reparenting. An unsupported `orientation`, `size`, `label-display` or `label-placement` value, and a
removed attribute, resolve to `vertical`, `m`, `visible` and `top`.

`value = null` (or `undefined`) clears the selection; `''` is a value like any other and selects an
`<lr-radio value="">`, now or once one arrives. An authored `value=""` attribute is an empty-string
reset default that `form.reset()` restores; a `defaultValue = ''` property write without that
attribute means no default. The Shoelace `default-value` attribute is applied synchronously on
upgrade, so `value`, `defaultValue` and `FormData` read it immediately.

When the focused radio is removed, disabled, hidden or inerted, focus moves to the group's current
tab stop instead of falling to the document body; focus the user already moved elsewhere is left
alone.

When renaming `<sl-radio-group>` manually, set `name="option"` if the old markup relied on
Shoelace's implicit form-data key. Lyra deliberately defaults `name` to empty; the bundled migration
codemod inserts the compatibility value automatically.

The group is the sole aggregate form-associated owner. A selected radio, including one with an empty string value, contributes one
`name=value` entry; owned radios suppress their own entries and validity while a standalone radio
continues to participate independently. `form`, `getForm()`, `labels`, native validity, external
form ownership, fieldset disablement, reset, and session restoration all live on the group.
`value` is non-reflecting live state; `defaultValue`/the `value` attribute is the current reset
default and cannot overwrite a dirty selection. Reset restores that current default, and session
restore selects the stored value silently even when it arrives before the radio children.
`checkValidity()` and `reportValidity()` first reconcile the current children, so a radio removed in
the same task is already reflected in the answer. A disabled group's `reportValidity()` does not mark
it interacted, so re-enabling it does not open in `:state(user-invalid)`.
A required but pristine group keeps `aria-invalid="false"` on its internal radiogroup; the value
error is projected only after interaction (a selection, or focus leaving the group) or a native
validity check (`reportValidity()`, or form-level validation), while explicit error chrome is
immediate. While the group matches `:state(user-invalid)` the option collection is outlined with
`--lr-radio-group-invalid-border-color` (default `var(--lr-color-danger)`), and a disabled group dims its
label, hint and error to `--lr-opacity-disabled` like `lr-checkbox-group`. A disabled group (own or
fieldset) is barred from validation, so it exposes `aria-invalid="false"` unless `errorText` or the
`error` slot supplies explicit error chrome.

**Events:** per owned selection — including keyboard activation — the group emits, in order,
a bubbling/composed `Event` named `input`, `lr-input`, a bubbling/composed `Event` named
`change`, then exactly one group-owned `lr-change`. The two native events carry no detail (read
`event.target.value`);
both prefixed aliases carry `{ value, option, radio }`. The committed `lr-change` also includes the previous group value in `previousValue`. `option` and its retained `radio` alias
reference the same acted-on child. The selected child does not emit its standalone
value events. Every activation of an available radio — click, Space, or an arrow/Home/End key,
including one on the already-selected option — also emits `lr-activate` (`{ value, option, radio }`) after
those events. Before a user activation moves the selection, the group dispatches the cancelable
`lr-change-request` (`{ value, previousValue, option, radio }`, while `value` still
holds the current selection), like the request events of `lr-checkbox-group` and
`lr-toggle-group`: `preventDefault()` keeps the current selection and fires no value events, and a
listener that resolves the request by assigning `value` (or a radio's `checked`) suppresses the
built-in commit, as does one that changes the acted-on radio's `value` (the approved proposal no
longer matches what would commit) or removes the group or moves it to another document. A refused or redirected request emits no `lr-activate`, and an arrow key it refused
leaves focus on the radio it started from, as in `lr-segmented` and `lr-tab-group`. `lr-invalid` (no detail) is the group's
cancelable alias of a failed validity check; `preventDefault()` also cancels the native `invalid`
event behind it.

```js
group.addEventListener('lr-change-request', (event) => {
  if (event.detail.value === 'enterprise' && !confirm('Switch plan?')) event.preventDefault();
});
```
 Ownership is resolved synchronously, so immediate removal restores standalone
behavior and immediate reparenting routes the event to the new group without waiting for a
mutation-observer turn. `lr-invalid` (no detail) is group-owned and fires when the group's validity
check fails; a consumer listening above the group does not receive a second prefixed alias from the
child validity owner.

**Slots:** default radios, `label`, `toolbar` (supplementary controls, independent of selection),
`hint`, `help-text` (Shoelace hint alias), `error`.

**CSS parts:** `base`, `form-control`, `label` / `form-control-label`, `toolbar`, `radios` /
`form-control-input` / `button-group` / `button-group__base`, `hint` /
`form-control-help-text`, and `error`.

**The required marker.** `required` with a non-empty group `label` paints the library's shared
marker on the `form-control-label` node — the one `::after` rule described under
[The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker), not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. It marks the **group**, not the individual radios: an owned
`<lr-radio>` has no label box of its own and paints nothing. With no group label text the node is
hidden and no glyph is painted.

**Themeable custom properties:** `--lr-radio-group-row-gap` (default
`calc(var(--lr-form-control-height) * 0.1)`) — the vertical gap between the group's label, its
options and its messages, scaled by `size` through the shared control ladder —
`--lr-radio-group-option-gap` (default `calc(var(--lr-form-control-height) * 0.2)`), the gap
between adjacent options (the same split as `lr-checkbox-group`), and
`--lr-radio-group-invalid-border-color` (default `var(--lr-color-danger)`, through the shared
`--lr-form-control-invalid-border-color` when that is set), the border around the options while the
group is `:state(user-invalid)`.

**Methods:** `setCustomValidity(message = '')` sets or clears a group-level consumer error. A
non-empty message raises `customError` and blocks submission; `setCustomValidity('')` and
`resetValidity()` restore the group's computed validity, including `valueMissing` when a required
group has no selected radio. `focus()` moves focus to the selected (or first enabled) radio;
`blur()` releases whichever owned radio currently contains deep focus, and `click()` mirrors
`focus()` by activating the selected/first enabled radio. `focus()` and `click()` are inert under
direct or fieldset disablement, so the group behaves like one native control.

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in an inline-start column, sized by `--lr-form-control-label-inline-size`, `--lr-form-control-label-gap` and `--lr-form-control-label-collapse-inline-size`; every form-control label also reads `--lr-form-control-label-line-height` (default `inherit`). See [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement).

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
