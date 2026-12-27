<!-- GENERATED from llms/forms/lr-radio.md -->

# `lr-radio`

- **Import** `import '@aceshooting/lyra-ui/components/lr-radio.js';` (stable alias, registers tag)
- **Class** `LyraRadio`, unregistered from `@aceshooting/lyra-ui/components/forms/radio/radio.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 30 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `circle`: `--lr-radio-bg`, `--lr-radio-border-color`, `--lr-radio-checked-border-color`, `--lr-radio-circle-size`; `dot`: `--lr-radio-checked-dot-color`, `--lr-radio-dot-size`; `label`: `--lr-radio-label-font-size`, `--lr-radio-label-color`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-radio`

A form-associated single-choice control. Use it alone or inside `lr-radio-group`.

**Server rendering:** `render-and-hydrate`, static-safe. Inside a server-rendered `lr-radio-group`
the radio takes its checked, disabled, required and size state from the group, whose `value` decides
the selection. In a group without a `value`, or alone, its own `checked` attribute does. A server
that renders each element on its own, without its ancestors, needs `checked` on the selected radio.

Value event details capture the user’s edit. Disabling or removing the control from an `input`
listener does not cancel the toggle it reports: `lr-input`, `change` and `lr-change` still follow,
carrying that captured edit.

An explicit live `checked` assignment marks the state dirty even if its boolean value is unchanged.
For example, assigning `checked = false` to an already-unchecked radio prevents a later
`defaultChecked = true` from selecting it until form reset. Pristine default propagation and
owning-group normalization retain their existing behavior.

Host `aria-describedby` references resolve onto the internal `role="radio"`, tracking unresolved
IDs, target replacement/removal/reinsertion, reconnect, and document adoption. The same behavior
applies to the button appearance of `lr-radio`.

**Properties:** live, non-reflecting `checked`; reflected `defaultChecked` (attribute `checked`);
reflected `customError: string | null` (attribute `custom-error`); `disabled`, `required`, `name`,
`value` and its native alias `defaultValue`. A selected standalone radio submits its value through
`ElementInternals`. `value` reads `'on'` when unset and mirrors a written string to the `value`
attribute like a native radio; assigning `null`, or removing the attribute, restores the `'on'`
default and removes the attribute rather than materializing `value="on"`.
An empty `name` is canonicalized to an omitted attribute rather than reappearing as `name=""`.
`effectiveRequired` exposes the required state inherited from a containing radio group.
`effectiveName` and `effectiveSize` expose the owning group's aggregate projections while `name`
and `size` remain the option's authored state; late writes survive removal, reparenting, and group
disconnect/reconnect. `focus()`,
`blur()`, and `click()` forward to the internal radio control; `getForm()` returns the standalone
radio's owning form and the aggregate group's owning form while the radio is group-owned.

- `size: LyraSize = 'm'` (reflected) — control size on the shared ladder, accepting both
  `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`. It scales the indicator off the same
  values `lr-input`/`lr-select`/`lr-button` read, so controls of one `size` line up in a row. The
  slotted label keeps the standard control-label type size at every tier — restyle it through
  `::part(label)` to make it track the control. An unsupported value, and a removed attribute,
  resolve to `m`.
- `appearance: 'default' | 'button' = 'default'` (reflected) — WA's button presentation on the
  same `<lr-radio>` tag; it retains radio semantics, group ownership, value, and events. An
  unsupported value, and a removed attribute, resolve to `default`
- `pill: boolean = false` (reflected) — rounds the control's own chrome into a pill instead of the
  shared control radius. A plain `<lr-radio>`'s indicator is a circle at every setting, so this is
  visible on `<lr-radio-button>`, which inherits this class and renders rectangular chrome; it is
  declared here so both tags carry one property with one meaning.

`setCustomValidity(message)` sets or clears a consumer-supplied error ("that plan is no longer
available"): a non-empty message raises `customError` and blocks submission, `''` restores the
control's own computed validity so a required-and-unselected radio goes back to `valueMissing`. It
survives every selection, every group-driven `required` change, and a form reset. A standalone
radio owns the error itself; an owned radio delegates it to the form-associated aggregate group.
`resetValidity()` clears the error through that same standalone-or-group owner.

`checked` follows native dirty-state semantics: changing `defaultChecked`/the `checked` attribute
updates the current reset default without overwriting a dirty live selection, and `form.reset()`
restores the current default.

**Events:** a standalone selection emits, in order, native-style composed `input`, `lr-input`,
native-style composed `change`, then `lr-change`; both aliases carry `{ checked, value }`. An owned
radio emits none of those child value events; its group emits the sole aggregate sequence described
below, so capture and bubble listeners cannot observe two differently shaped event sets. A
standalone radio also emits `lr-activate` (`{ value }`) on every activation, including a click on
the radio that is already checked, after the value events when the selection moved. Before a
standalone radio checks itself, it dispatches the cancelable `lr-change-request`
(`{ checked: true, value }`, while `checked` still reads `false`): `preventDefault()` leaves it
unchecked with no value events, and a listener that writes `checked` itself suppresses the built-in
commit; a request that leaves it unchecked emits no `lr-activate`. Nothing commits either when a
listener removes the radio, moves it to another document or hands it to a group. Standalone
radios sharing a non-empty `name` and form owner are mutually exclusive: selecting one unchecks the
others (arrow-key movement between them still needs `lr-radio-group`). The internal control's native
`focus` and `blur` are re-dispatched as bubbling, composed host events.
`lr-invalid` (no detail) belongs to the standalone radio; an aggregate group emits its own alias.
A standalone required radio exposes `aria-invalid="true"` once the user has interacted with it or
validation has been revealed.

**Slots:** default label content. In `appearance="button"`, `start`/`prefix` share the leading
wrapper and `end`/`suffix` share the trailing wrapper, matching `lr-radio-button`; changing away
from button appearance does not remove or rewrite the authored light-DOM content. Flattened
forwarding-slot assignment and later mutations keep the visual label wrapper synchronized;
element-only and visible `aria-hidden` decorations retain it. A host `aria-label` wins on the
internal radio by presence, including `aria-label=""`; whitespace-only is ignored.

A standalone radio stays within its allocated inline size. Long or unbroken default labels wrap in
LTR and RTL while the indicator retains its fixed geometry.

**CSS parts:** default appearance: `base`, `circle` / `control` (with Shoelace's
`control--checked` state token), `dot` / `checked-icon`, and `label`. Button appearance: `base`,
`button`, `control`, `button--checked` while selected, `start` / `prefix`, `label`, and `end` /
`suffix`. Empty leading, label, and trailing wrappers are hidden independently, so only present
content contributes `--lr-radio-button-gap` spacing. `base` also carries `disabled` while disabled;
`circle` (default appearance) and `base` (button appearance) carry `checked` while selected.
Every `<lr-radio-button>` size tier keeps its interactive base at least 24px in both axes, including
an empty-label control; the visible density can still grow with the shared size ladder.

**Themeable custom properties:**

- `--lr-radio-circle-size` (default `min(var(--lr-icon-button-size), calc(var(--lr-form-control-height) * 0.7))`; `1.575rem` at the default `m` tier) — the edge length of `[part='circle']`, derived from the active `size` tier's shared control height so a radio lines up with an `lr-input`/`lr-select`/`lr-button` of the same `size`.
- `--lr-radio-dot-size` (default `min(calc(var(--lr-radio-circle-size) * 0.5), calc(var(--lr-form-control-height) * 0.3))`; `0.675rem` at `m`) — the edge length of `[part='dot']`,
  capped at half the circle so it can never outgrow its ring, whatever is done to either the ladder
  or the `--lr-icon-button-size` cap.
- `--lr-radio-radius` (default `--lr-radius-pill`) — the corner radius of the control's own chrome.
  A circular indicator is fully round at every setting; `<lr-radio-button>` changes the private
  default to the shared control radius and `pill` changes it back to a pill. An inherited or direct
  public value wins throughout.
- `--lr-radio-label-indent` (default `calc(var(--lr-radio-circle-size) + var(--lr-space-s))`) — the
  inline distance from the control's start edge to the start of the label text, i.e. the circle plus
  the gap beside it. The rendered gap is derived from it, so the advertised value and the real offset
  cannot drift; setting it on the element (or on `lr-radio` in your own stylesheet) moves the label.
  Exactly the same knob, purpose, and sideways-inheritance caveat as `--lr-checkbox-label-indent` —
  see `llms/components/lr-checkbox.md` for the formula to align a sibling hint element.

`--lr-radio-label-font-size` (default `var(--lr-font-size-md-sm)`) and `--lr-radio-label-color`
(default `var(--lr-color-text)`) set `[part='label']`'s text size and colour. In
`appearance="button"` an unset label size follows the `size` tier's `--lr-form-control-font-size`,
matching `lr-radio-button`, and the `lr-radio-button` paint hooks apply (defaults under that
section): `--lr-radio-button-bg`, `--lr-radio-button-border-color`, `--lr-radio-button-hover-bg`,
`--lr-radio-button-hover-border-color`, `--lr-radio-button-active-bg` and
`--lr-radio-button-active-border-color` paint the unchecked button at rest, hovered and pressed;
`--lr-radio-button-checked-bg`, `--lr-radio-button-checked-border-color` and
`--lr-radio-button-checked-color` paint it checked, and `--lr-radio-button-checked-hover-bg`,
`--lr-radio-button-checked-hover-border-color`, `--lr-radio-button-checked-active-bg` and
`--lr-radio-button-checked-active-border-color` paint its checked hover and press.

`--lr-radio-bg` (default `var(--lr-color-surface)`) and `--lr-radio-border-color` (default
`var(--lr-color-border)`) paint the unchecked `[part='circle']` at rest.
`--lr-radio-checked-border-color` (default `var(--lr-color-brand)`) and `--lr-radio-checked-dot-color`
(default `var(--lr-color-brand)`) recolor `[part='circle']`'s border and `[part='dot']`'s background
while `checked` — a component-scoped indirection (the same pattern `lr-checkbox`'s own
`--lr-checkbox-checked-bg`/`-border-color` pair uses) so a consumer can retint just this control's checked
ring/dot without hijacking the shared `--lr-color-brand` token everything else reads.
The checked radio circle keeps its surface color behind the dot. The
`--lr-radio-button-checked-bg` hook applies to the button appearance.
The pointer states are independently themeable with `--lr-radio-hover-border-color` (default
`var(--lr-color-brand)`), `--lr-radio-active-border-color` (defaulting through the hover border),
and `--lr-radio-active-ring-color` (default `var(--lr-color-brand-quiet)`). While checked, an unset
hover or active border falls back to `--lr-radio-checked-border-color`, so a themed checked border
survives the pointer. `--lr-radio-invalid-border-color` (default `var(--lr-color-danger)`, through
the shared `--lr-form-control-invalid-border-color` when that is set) is the indicator border while
the radio matches `:state(user-invalid)`; `lr-radio-button` and `appearance="button"` apply it to
the button border, including while a checked button is hovered or pressed. Under forced colors the
checked dot and a checked button's fill and border use `Highlight`; a disabled radio or button,
checked or not, uses `GrayText` instead. A radio disabled by an ancestor `<fieldset disabled>` takes
its disabled styling (cursor, dimming, no hover or press feedback) in the same task, before its next
render.
WA's `--checked-icon-color` and `--checked-icon-scale` aliases feed the selected indicator's color
and scale.

```html
<lr-radio name="format" value="json">JSON</lr-radio>
```
