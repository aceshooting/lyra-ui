<!-- GENERATED from llms/forms/lr-radio-button.md -->

# `lr-radio-button`

- **Import** `import '@aceshooting/lyra-ui/components/lr-radio-button.js';` (stable alias, registers tag)
- **Class** `LyraRadioButton`, unregistered from `@aceshooting/lyra-ui/components/forms/radio/radio-button.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `8.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 30 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `button`: `--lr-radio-button-bg`, `--lr-radio-button-border-color`; `circle`: `--lr-radio-bg`, `--lr-radio-border-color`, `--lr-radio-checked-border-color`, `--lr-radio-circle-size`; `dot`: `--lr-radio-checked-dot-color`, `--lr-radio-dot-size`; `label`: `--lr-radio-label-color`, `--lr-radio-label-font-size`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-radio-button`

The same single-choice control as `lr-radio`, rendered as a button instead of a circle. Mirrors
`sl-radio-button`.
For exactly-one choices in button chrome, prefer this inside `lr-radio-group` over `lr-toggle-group`,
whose `aria-pressed` toggles convey no exclusivity and can be cleared.

**Server rendering:** `render-and-hydrate`, with the group's state as described for `lr-radio`. It
is `hydration-required`: adjacent buttons in a horizontal group keep four rounded corners until the
group has measured which of them touch.

An explicit live `checked` assignment marks the state dirty even if its boolean value is unchanged.
For example, assigning `checked = false` to an already-unchecked radio prevents a later
`defaultChecked = true` from selecting it until form reset. Pristine default propagation and
owning-group normalization retain their existing behavior.

Host `aria-describedby` references resolve onto the internal `role="radio"`, tracking unresolved
IDs, target replacement/removal/reinsertion, reconnect, and document adoption. The same behavior
applies to the button appearance of `lr-radio`.

Deliberately a **subclass of `LyraRadio`**: form association, validity, `form.reset()` restoration
and the whole `lr-radio-group` ownership/roving-focus contract are inherited rather than
reimplemented, so the two can never drift apart. Only the chrome differs. A `lr-radio-group` accepts
either tag and the two can be mixed in one group.

Inside a horizontal `lr-radio-group`, measured adjacent runs of `lr-radio-button` controls merge
their touching borders and retain rounded outer corners. Separated or mixed controls, vertical
layouts, wrapped rows and standalone buttons keep the corners appropriate to their actual layout;
label and hint slots do not determine the segment endpoints.

In a constrained button, unbroken labels wrap and text-bearing start/end adornments truncate.
Graphic-only adornments keep their width up to the available row width. The same rules apply to
the prefix/suffix aliases and to `lr-radio` with `appearance="button"`.

**Properties and methods:** exactly the same functional surface as `lr-radio`. Its writable fields
are `appearance`, `checked`, `defaultChecked`, `customError`, `disabled`, `name`, `required`, `value`,
`defaultValue`, `size`, and `pill`. Its effective form/validity state is also inherited: read-only
`effectiveDisabled`, `effectiveRequired`, `form`, `labels`, `validity`, `validationMessage`, and
`willValidate`. The delegated methods are `click()`, `focus()`, `blur()`, `getForm()`,
`checkValidity()`, `reportValidity()`, `setCustomValidity()`, and `resetValidity()`; form reset,
disabled-fieldset, and state-restoration callbacks remain the browser-owned FACE integration behind
those public operations. Its inherited strongly typed `addEventListener()` and
`removeEventListener()` overloads cover the radio event map listed below while retaining the
standard DOM string overloads. The inherited `appearance` remains `'default' | 'button'`; this tag already
renders button chrome in either state, so the property adds no second visual mode. `size` is where this
chrome differs most visibly: the shared ladder drives the button's height (floored at `1.5rem`),
inline padding and font size, so a `size="small"` radio button sits at the same height as a
`size="small"` `lr-button` beside it. `pill` is the one inherited property that does _more_ here
than on a plain `lr-radio` — see the radius note below.

The inherited derived reads `effectiveName` and `effectiveSize` expose the resolved group name and
size used by the button's form and chrome logic.

**Events:** identical to `lr-radio` — a standalone selection emits `input`, `lr-input`, `change`,
then `lr-change` (both aliases carry `{ checked, value }`) and every activation emits `lr-activate`;
an owning `lr-radio-group` emits the aggregate sequence instead. The internal control's `focus` / `blur` are re-emitted because they do
not cross the shadow boundary. `lr-invalid` (no detail) belongs to a standalone radio button; an aggregate group emits
its own alias. Before a standalone user activation checks it, the button dispatches the cancelable
`lr-change-request` (`{ checked: true, value }`) exactly as `lr-radio` does.

**Slots:** default (label text), `start` (leading content, typically an icon), and `end` (trailing
content). Shoelace's `prefix` and `suffix` are retained as aliases for `start` and `end`,
respectively; either spelling can be used, and both spellings share one wrapper at each edge.
The leading, label, and trailing wrappers are hidden independently while empty, so missing regions
do not contribute dead flex gaps.
Host `aria-label` is forwarded to the internal radio by attribute presence, including
`aria-label=""`; it is not replaced by the visible default-slot text. Whitespace-only is ignored.

**CSS parts:** `base` / `button` / `control`, `start` / `prefix` (the same leading wrapper),
`label`, and `end` / `suffix` (the same trailing wrapper). The interactive node carries `checked`
and `button--checked` when selected, plus `disabled` under own, group, or fieldset disablement,
because an attribute selector
after `::part()` never matches.

**Themeable custom properties:** `--lr-radio-radius` is the one inherited knob this element really
uses. `lr-radio` gives it a private `--lr-radius-pill` default for its circular indicator; this
subclass changes that private default to `--lr-form-control-radius` — the active `size` tier's
shared corner radius — and `pill` changes it back to `--lr-radius-pill`. An inherited or direct
public value wins. Only the _outer_ corners of an actually contiguous run take it: an
owning horizontal group measures same-line adjacency after layout, then collapses shared borders.
The ordinary group gap, a plain-radio interruption, vertical layout, or a flex wrap starts a new
fully rounded run, and live add/remove/reorder plus LTR/RTL changes are reconciled. Standalone
siblings are never guessed into a run. `--lr-radio-button-gap` (default `var(--lr-space-xs)`) controls the
spacing between the start/prefix wrapper, label, and end/suffix wrapper in both `<lr-radio-button>`
and `<lr-radio appearance="button">` without changing the shared spacing token used elsewhere.
Button paint states can be rethemed without changing shared tokens:
`--lr-radio-button-bg` (default `var(--lr-color-surface-raised)`) / `--lr-radio-button-border-color`
(default `var(--lr-color-border)`) paint the unchecked resting button;
`--lr-radio-button-hover-bg` / `--lr-radio-button-hover-border-color` and
`--lr-radio-button-active-bg` / `--lr-radio-button-active-border-color` control the unchecked
pointer states; `--lr-radio-button-checked-bg`, `--lr-radio-button-checked-border-color`, and
`--lr-radio-button-checked-color` control checked rest; and the corresponding
`--lr-radio-button-checked-hover-bg`, `--lr-radio-button-checked-hover-border-color`,
`--lr-radio-button-checked-active-bg`, and `--lr-radio-button-checked-active-border-color` hooks
control checked pointer states. `--lr-radio-invalid-border-color` (default `var(--lr-color-danger)`)
is the button border while it matches `:state(user-invalid)`. The inherited `--lr-radio-bg`,
`--lr-radio-border-color`, `--lr-radio-hover-border-color`,
`--lr-radio-active-border-color`, and `--lr-radio-active-ring-color` remain visible in generated
metadata but apply only to the base radio's circular chrome. So do `lr-radio`'s label tokens,
`--lr-radio-label-font-size` and `--lr-radio-label-color`: this tag's label inherits the button's
size-tier font size and text colour, so restyle it through `::part(label)`. All fallbacks preserve
the existing brand, on-brand, quiet, and color-mix treatments.

Because this is a subclass, the manifest also lists `lr-radio`'s own `circle` and `dot` parts and
its `--lr-radio-circle-size`, `--lr-radio-dot-size`, `--lr-radio-label-indent`,
`--lr-radio-checked-border-color` and `--lr-radio-checked-dot-color` custom properties. **This
element renders none of those** — it draws a button, not a circle and dot — so styling them here has
no effect. The same is true of the inherited `checked-icon` and `control--checked` parts and the
`--checked-icon-color` / `--checked-icon-scale` aliases. They are inherited declarations, not
rendered button surface. `--lr-radio-radius` is the exception, and
the only one of the set worth setting on this tag.

```html
<lr-radio-group name="view" label="View" orientation="horizontal">
  <lr-radio-button value="day" checked>Day</lr-radio-button>
  <lr-radio-button value="week">Week</lr-radio-button>
</lr-radio-group>
```

---
