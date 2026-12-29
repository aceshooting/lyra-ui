<!-- GENERATED from llms/forms/lr-switch.md -->

# `lr-switch`

- **Import** `import '@aceshooting/lyra-ui/components/lr-switch.js';` (stable alias, registers tag)
- **Class** `LyraSwitch`, unregistered from `@aceshooting/lyra-ui/components/forms/switch/switch.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 13 parts, 22 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `checked`: `--lr-switch-checked-track-border`; `label`: `--lr-switch-label-font-size`, `--lr-switch-label-color`, `--lr-switch-checked-label-color`, `--lr-switch-checked-label-font-weight`; `track`: `--lr-switch-invalid-border-color`, `--lr-switch-track-fill`, `--lr-switch-track-border`, `--lr-switch-checked-track-border`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-switch`

A boolean toggle-switch form control. `role="switch"` with `aria-checked` read as an on/off state
rather than checked/unchecked, and no indeterminate state. Structurally the same idea as
`<lr-checkbox>` (form-associated via `ElementInternals`; click and Space toggle). Enter is not a
special switch key. Logical ArrowLeft/ArrowRight set the switch off/on, mirrored under RTL.
Ships an opt-in `hint`/`errorText` form-control chrome (props + matching named slots + `hint`/`error`
CSS parts), mirroring `<lr-select>`'s pattern for those two pieces — left unset, neither renders.
Deliberately no separate top-of-field `label` prop/slot/part: the default slot already is this
control's visible, clickable label (same as `<lr-checkbox>`).

Value event details capture the user’s edit. Disabling or removing the control from an `input`
listener does not cancel the toggle it reports: `lr-input`, `change` and `lr-change` still follow,
carrying that captured edit.

Host `aria-describedby` references resolve onto the internal `role="switch"` before its local
error/hint guidance. The relationship tracks missing IDs, target replacement/removal/reinsertion,
reconnect, and document adoption. Removing `hint`, `help-text`, or `error-text` omits that content;
the property then reads `''`.

**Properties:**

- `checked: boolean = false` — the live, non-reflecting state
- `defaultChecked: boolean = false` (canonical attribute `checked`, reflected) — the current reset
  default; changing it updates `checked` only while the live state is pristine
- `disabled: boolean = false` (reflected)
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`)
- `name: string = ''`
- `value: string = 'on'` — only contributed to form submission while `checked`
- `defaultValue: string` — the native alias of `value`
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message
- `hint: string = ''` — hint text below the switch. Unset: no hint chrome renders.
- `helpText: string = ''` (attribute `help-text`) — Shoelace alias for `hint`; `hint` wins when both
  are supplied
- `withHint: boolean = false` (attribute `with-hint`) — WA SSR presence hint for slotted supporting
  text that cannot be inspected until hydration
- `errorText: string = ''` (attribute `error-text`) — error text below the switch (overridden by
  slotted `error` content). Unset: no error chrome renders.
- `size: LyraSize = 'm'` (reflected) — control size on the shared ladder, accepting both
  `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`. It scales the track and thumb off the
  same values `lr-input`/`lr-select`/`lr-button` read, so controls of one `size` line up in a row.
  The slotted label keeps the library's standard control-label type size at every tier — restyle it
  through `::part(label)` if you want it to track the control.

**Events:** a user state change (click, Space, a logical ArrowLeft/ArrowRight change, or the
programmatic `click()` activation path) emits
`input`, then `lr-input`, then `change`, then `lr-change` (both aliases carry
`detail: { checked: boolean, value: string }`, matching `lr-radio`'s shape) — in that order, matching
the native checkbox/radio contract. `input` and `change` are plain `Event`s, as on a
native checkbox. Both bubble and compose, and neither carries a detail — read `event.target.checked`.
None of the four fires for a programmatic `.checked`
assignment, `form.reset()`, or session-state restoration. The internal control's native
`focus` and `blur` are re-dispatched as bubbling, composed host events. `lr-invalid` (no detail) fires when a validity
check finds the switch invalid.
**Refusing a toggle.** `lr-change-request` is cancelable and fires *before* `checked` moves,
on every user path (click, Space, a logical ArrowLeft/ArrowRight change, and the host `click()`
activation it forwards). `detail: { checked: boolean, value: string }` is the state the switch
**would** take (`value` is the current `.value`, unaffected by the toggle); `checked` itself still
holds the old value while the event dispatches. `preventDefault()` keeps the
current state, so the switch never slides at all rather than sliding and snapping back, and none of
`input`/`lr-input`/`change`/`lr-change` follow. A listener can instead answer by assigning `checked`
itself during the dispatch, which suppresses the built-in write the same way. It does not fire for a
programmatic `.checked` assignment, `form.reset()`, session-state restoration, while the control is
disabled, or for an arrow key naming the state the switch already holds. A listener that disables,
detaches or adopts the switch into another document cancels the toggle. A refused toggle also
leaves the control pristine: it does not count as the interaction that reveals
`:state(user-valid)`/`:state(user-invalid)`, so refusing a required switch's first toggle cannot
flash a validation error for a change that never happened. Blurring the control, or a
`reportValidity()` call, still marks it interacted, which is the native `:user-invalid` timing.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the internal switch control;
focus/click and stale keyboard/pointer activation are synchronous no-ops as soon as direct or
fieldset disablement starts, even before the next render;
`getForm()` returns its owning form (including an external owner selected by `form`).
`setCustomValidity(message)` sets or clears a consumer-supplied error ("notifications are disabled
for your plan"): a non-empty message raises `customError` and blocks submission, `''` restores the
control's own computed validity so a required-and-unchecked switch goes back to `valueMissing`. It
survives every toggle and a form reset; `setCustomValidity('')` or `resetValidity()` clears it.

`checked`/`defaultChecked` use the same native dirty-state contract as `lr-checkbox`: live writes
never reflect, default/attribute changes cannot overwrite a dirty live state, and `form.reset()`
restores the current default before making the control pristine again.

The internal `role="switch"` exposes explicit stateful `aria-invalid`: visible error chrome makes it
`"true"` immediately; otherwise it becomes true only after interaction while intrinsic/custom
validity fails and the switch is not disabled.

**Slots:**

- default — rich label content rendered beside the semantic switch owner. Clicking plain label
  content toggles like an associated label; activating a nested link or button does not toggle. If
  left empty, set `aria-label` on the host so the control still has an accessible name. Flattened
  forwarding-slot assignment and later mutations
  keep the visual wrapper synchronized; element-only and visible `aria-hidden` decorations retain
  it. A host `aria-label` wins by presence, including an explicitly empty value; whitespace-only is ignored.
  An associated external `<label for>` or wrapping `<label>` with text names the switch in place of
  this slot, as it does `lr-checkbox`.
- `hint` — custom hint content.
- `help-text` — Shoelace alias for the same hint surface.
- `error` — custom error content.

**CSS parts:** `form-control` (the outer wrapper around the switch, error and hint), `row` (the row
wrapping the switch owner and the label as siblings — the node to size or align when laying out a
column of switches, since `base`/`switch` below is only the track box and its inline size tracks the
track rather than the row), `base` /
`switch` / `wrapper` (the semantic interactive `role="switch"` owner; the rich label is its
sibling), `track` / `control` (the
pill-shaped background), `checked` (a token added to the track while the switch is on, so
`::part(checked)` styles the checked track), `thumb` (the circular knob), `label` (wrapper around the default slot),
`hint` / `form-control-help-text` (the hint message), and `error`.

The interactive switch target has a minimum size on both axes from `--lr-icon-button-size`.
Set `--lr-icon-button-size-scope` on a wrapper to tune its target alongside other controls.
The track retains its own size.

**Themeable custom properties:** `--lr-switch-track-block-size` (default
`calc(var(--lr-form-control-height) * 0.5)`), `--lr-switch-track-inline-size` (default
`calc(var(--lr-switch-track-block-size) * 1.8)`)
and `--lr-switch-thumb-offset` (default `var(--lr-size-2px)`) — component-local geometry knobs set
on `:host`, since a fully-rounded pill/thumb needs a radius well past the shared `--lr-radius`
default. Both track dimensions ride the shared `size` ladder, so at the default `m` tier they
resolve to `1.125rem` × `2.025rem`.
WA/Shoelace's `--width`, `--height`, and `--thumb-size` aliases feed those same rendered dimensions.
`--lr-switch-gap` (default `var(--lr-space-s)`) independently controls the track-to-label gap.
`--lr-switch-invalid-border-color` (default `var(--lr-color-danger)`) is the outline `[part='track']`
paints while the switch matches `:state(user-invalid)`; unset, it falls back to the shared
`--lr-form-control-invalid-border-color`, then `--lr-color-danger`.

`--lr-switch-track-fill` (default `--lr-color-border`) is `[part='track']`'s unchecked resting
fill. `--lr-switch-checked-track-fill` (default `--lr-color-brand`) independently retints its
checked fill, and `--lr-switch-track-hover-fill` / `--lr-switch-track-active-fill` independently
retint the pointer states (their defaults remain mixes from the current state's resting fill, so a
checked switch mixes from `--lr-switch-checked-track-fill` even when the unchecked fill is set).
The checked fill never falls back to `--lr-switch-track-fill`: unset, it is `--lr-color-brand`.
An explicit hover or active fill applies in both states; for a per-state value, set it from
`lr-switch:state(checked) { --lr-switch-track-hover-fill: …; }`.
`--lr-switch-track-border` is `[part='track']`'s border; **undeclared by default**, so no border
renders at all — set it to add a rim (e.g. for a themed high-contrast
look) without affecting any other switch. `--lr-switch-checked-track-border` (default
`var(--lr-switch-track-border)`) varies that border only while checked, so a bordered track can
differ by state without falling back to `lr-switch:state(checked)::part(track)`. It takes a whole
`border` shorthand value, like its resting sibling, and falls back through it to no border at all —
setting only the resting hook keeps one border in both states. Keep both widths equal unless a size
change between states is what you want: the track is `box-sizing: content-box`, so a border grows
its outer footprint.
`--lr-switch-thumb-fill` (default `--lr-color-surface`) controls the thumb while unchecked, and is
also the checked-state fallback. `--lr-switch-checked-thumb-fill` (default
`var(--lr-switch-thumb-fill)`) independently retints the thumb only while checked, leaving the
unchecked thumb untouched.

The unchecked colours have at least 3:1 contrast on the surfaces of the built-in looks. The track is
the control border colour and does not follow your own surface colours, so check it when you set
`--lr-theme-color-surface-*`. The standard dark track is too faint on this lifted palette, for example.
A lighter track fill gives both the track and the thumb enough contrast:

```css
:root {
  --lr-theme-color-surface-default: #1f2023;
  --lr-theme-color-surface-raised: #26272b;
  --lr-theme-color-surface-overlay: #26272b;
  --lr-switch-track-fill: #7a7a7a;
}
```

Set `--lr-switch-thumb-fill` too when the thumb needs another colour than the surface. To lift the
boundary of every control instead, set `--lr-theme-color-surface-border`.

In a narrow flex row the switch keeps the width of its longest word, so words are not split. To let an
unbroken label wrap inside a small popover, set `min-inline-size: 0` on the `<lr-switch>` itself.

`--lr-switch-label-font-size` (default `var(--lr-font-size-md-sm)`) sets `[part='label']`'s text size.
`--lr-switch-label-color` (default `var(--lr-color-text)`) controls `[part='label']`'s text color,
and is also the checked-state fallback. `--lr-switch-checked-label-color` (default
`var(--lr-switch-label-color)`) independently retints the label only while checked, and
`--lr-switch-checked-label-font-weight` (default `inherit`) weights it. The checked label hooks
read the switch's **live** checked state (the same `:state(checked)` custom state the class doc's
`@cssstate checked` documents), not the `checked` *attribute* — which instead reflects
`defaultChecked`, the form-reset value — so the checked-state hook tracks user interaction correctly
even though the attribute does not.
Plus shared tokens
`--lr-space-s`, `--lr-color-border/-brand/-surface/-text`,
`--lr-transition-fast`, `--lr-focus-ring-width/-color/-offset`, `--lr-opacity-disabled`.

**Optional peer deps:** none.

```html
<lr-switch name="notifications" checked>Enable notifications</lr-switch>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-switch.js";
  const sw = document.querySelector("lr-switch");
  sw.addEventListener("lr-change", (e) => console.log(e.detail.checked)); // prefixed alias
  sw.addEventListener("change", (e) => console.log(e.target.checked)); // native-style, no detail
</script>
```

Form-associated with the same shared internals and checked-state handling as `<lr-checkbox>`.
The thumb animates the
logical `inset-inline-start` property (not a physical `transform: translateX()`), so the slide
direction mirrors correctly under `dir="rtl"`.
Session-history/autofill restoration uses the same explicit `checked`/`unchecked` state tokens as
checkbox and does not emit `lr-change`.

**Known gotchas:**

- `checked` is live and dirty; `defaultChecked`/the `checked` attribute is the current reset default.
  A later `.checked = true` never redefines what `form.reset()` restores to.
  Only the canonical `checked` attribute and property-only `defaultChecked` IDL define that reset
  default.
- The rendered `aria-label` is copied from the host's own `aria-label` attribute at render time; with
  neither that nor slotted label text, the control has no accessible name.

---

<a id="range-controls"></a>
