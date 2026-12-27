<!-- GENERATED from llms/forms/lr-checkbox.md -->

# `lr-checkbox`

- **Import** `import '@aceshooting/lyra-ui/components/lr-checkbox.js';` (stable alias, registers tag)
- **Class** `LyraCheckbox`, unregistered from `@aceshooting/lyra-ui/components/forms/checkbox/checkbox.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 15 parts, 16 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `box`: `--lr-checkbox-bg`, `--lr-checkbox-border-color`, `--lr-checkbox-checked-bg`, `--lr-checkbox-checked-border-color`, `--lr-checkbox-box-radius`, `--lr-checkbox-box-size`; `label`: `--lr-checkbox-label-font-size`, `--lr-checkbox-label-color`; `row`: `--lr-checkbox-row-min-block-size`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-checkbox`

A boolean form control. `role="checkbox"` with an `aria-checked` that can also be `"mixed"`, and a
visual box/checkmark. Structurally the same idea as `<lr-switch>` (form-associated via
`ElementInternals`, click and Space toggle) but with checkbox semantics.

Value event details capture the user’s edit. Disabling or removing the control from an `input`
listener does not cancel the toggle it reports: `lr-input`, `change` and `lr-change` still follow,
carrying that captured edit.

Removing `error-text` omits the message; the property then reads `''`.
Explicit empty text stays empty; later supplied text renders normally.

**Properties:**

- `checked: boolean = false` — the live, non-reflecting state
- `defaultChecked: boolean = false` (canonical attribute `checked`, reflected) — the current reset
  default; changing it updates `checked` only while the live state is pristine
- `indeterminate: boolean = false` (reflected) — visual-only mixed state; does not affect `checked`,
  and is cleared back to `false` by any user interaction (click or keyboard), matching native
  `<input type="checkbox">`
- `disabled: boolean = false` (reflected)
- `required: boolean = false` (reflected — enforced via `internals.setValidity()`)
- `name: string = ''`
- `value: string = 'on'` — only contributed to form submission while `checked` (a native checkbox
  submits nothing at all, not even an empty string, while unchecked)
- `defaultValue: string` — the native alias of `value` (a checkbox's `value` is its attribute)
- `customError: string | null` (attribute `custom-error`) — reflected consumer validation message
- `hint: string = ''` — WA supporting text below the control
- `helpText: string = ''` (attribute `help-text`) — Shoelace alias for the same supporting-text
  surface; `hint` wins when both properties are set
- `withHint: boolean = false` (attribute `with-hint`) — WA SSR presence hint for slotted supporting
  text that cannot be inspected until hydration
- `errorText: string = ''` (attribute `error-text`) — owned error text associated with the inner
  checkbox; custom markup can use the `error` slot
- `size: LyraSize = 'm'` (reflected) — control size on the shared ladder, accepting both
  `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`. It scales the box and its checkmark off
  the same values `lr-input`/`lr-select`/`lr-button` read, so controls of one `size` line up in a
  row. The slotted label keeps the library's standard control-label type size at every tier —
  restyle it through `::part(label)` if you want it to track the control.

**Events:** user toggles emit, in order, bubbling/composed `input`, the compatibility `lr-input`
alias, bubbling/composed `change`, then the compatibility `lr-change` alias (both aliases carry
`detail: { checked: boolean, value: string }`, matching `lr-radio`'s shape). Programmatic `.checked`
assignments are silent. Internal `focus`/`blur` are re-dispatched as bubbling, composed host events.
`lr-invalid` (no detail) fires when a validity check finds the checkbox invalid.
**Refusing a toggle.** `lr-change-request` is cancelable and fires *before* `checked`
moves, on every user path (click, Space, and the host `click()` activation it forwards).
`detail: { checked: boolean, value: string }` is the state the control **would** take (`value` is
the current `.value`, unaffected by the toggle); `checked` itself still holds
the old value while the event dispatches. `preventDefault()` keeps the current state, so the box
never flips at all rather than flipping and snapping back, and none of
`input`/`lr-input`/`change`/`lr-change` follow. A listener can instead answer by assigning `checked`
itself during the dispatch, which suppresses the built-in write the same way — including when it
assigns the value the control already held, which a before/after comparison cannot detect. It does
not fire for a programmatic `.checked` assignment, a form reset, a session-state restore, or while
the control is disabled. A listener that disables, detaches or adopts the checkbox into another
document cancels the toggle. A checkbox owned by an `<lr-checkbox-group>` does not dispatch it: the
group raises the one `lr-change-request` for that toggle, with the group's own detail. A refused toggle also leaves the control
pristine: it does not count as the interaction that reveals `:state(user-valid)`/`:state(user-invalid)`,
so refusing a required checkbox's first toggle cannot flash a validation error for a change that
never happened. Blurring the control, or a `reportValidity()` call, still marks it interacted, which
is the native `:user-invalid` timing.

**Methods:** `focus(options?)`, `blur()`, and `click()` forward to the internal checkbox control;
focus/click and stale keyboard/pointer activation are synchronous no-ops as soon as direct or
fieldset disablement starts, even before the next render;
`getForm()` returns its owning form (including an external owner selected by `form`).
`setCustomValidity(message)` sets or clears a consumer-supplied error ("those terms have been
superseded"): a non-empty message raises `customError` and blocks submission, `''` restores the
control's own computed validity so a required-and-unchecked box goes back to `valueMissing`. It
survives every toggle and a form reset; `setCustomValidity('')` or `resetValidity()` clears it.

**Slots:** default — rich label content rendered beside the semantic checkbox owner. Clicking
plain label content toggles like a native associated label; activating a nested link or button does
not toggle. If left empty, set `aria-label` on the host so the control still has an accessible
name. `hint` is the WA supporting-text slot;
`help-text` is the Shoelace spelling for the same described-by surface.
`error` supplies custom error markup on the same owned error surface as `errorText`.

The label, hint, and error wrappers wrap at word boundaries inside a 320px LTR or RTL allocation,
breaking inside a word only when it is wider than the row. The checkbox square and its shared
interactive target remain fixed-size.

The default slot deliberately remains the checkbox's one visible, clickable label; there is no
separate top-of-field label property or slot. `form-control` wraps that checkbox plus its error and
hint, matching `lr-switch` without duplicating the label idiom.

The `checkbox`/`base` semantic role owner retains `--lr-icon-button-size` as its minimum inline and
block size at every tier. The visible `box` remains tied to `size`, so a label-less `2xs` checkbox
centres a compact square inside a `--lr-icon-button-size` clickable target instead of inflating the
glyph itself.

The label wrapper tracks flattened forwarding-slot assignment and later mutations. Its presence is
visual: an element-only icon or intentionally visible `aria-hidden` decoration keeps the wrapper,
independently of whether that node contributes to the accessible name. A host `aria-label` wins by
presence and is forwarded, including `aria-label=""`; a whitespace-only one is ignored.

The internal `role="checkbox"` exposes explicit stateful `aria-invalid`. Visible property/slotted
error chrome makes it `"true"` immediately; otherwise it becomes true only after interaction while
intrinsic/custom validity fails, and explicitly returns to `"false"` when neither condition holds.

Host `aria-describedby` targets in the host's own root are resolved onto the internal
`role="checkbox"` through `ariaDescribedByElements`, so an externally-owned description remains
valid across the shadow boundary. In supporting browsers the explicit element list intentionally
leaves the internal role's serialized attribute empty; browsers without the reflected-reference
API keep the string fallback. The relationship tracks host attribute changes and clears when
unset.

**CSS parts:** `form-control` (outer checkbox/error/hint frame), `row` (the row wrapping the
checkbox owner and the label as siblings — the node to size or align when laying out a column of
checkboxes, since `base`/`checkbox` below is only the control box and its inline size tracks the box
rather than the row), `base` (compatibility name for the
semantic owner; use `checkbox`), `checkbox` (the interactive `role="checkbox"` owner; it is the
same node as `base`, while the rich default label is its sibling),
`box` / `control` (the small square showing the checkmark/indeterminate dash; while active it also
carries `checked` and Shoelace's `control--checked`, or `indeterminate` and `control--indeterminate`), `checkmark` plus
`checked-icon` or `indeterminate-icon` on the visible glyph, `label` (wrapper around the default
slot), `error`, and `hint` / `form-control-help-text` on the supporting-text wrapper.

**Themeable custom properties:** `--lr-checkbox-box-size` and `--lr-checkbox-label-indent` (both
below), plus shared tokens — `--lr-space-s`, `--lr-icon-button-size`,
`--lr-color-border/-surface/-on-brand/-brand/-text/-danger`, `--lr-radius`,
`--lr-transition-interactive`, `--lr-transition-fast`, `--lr-focus-ring-width/-color/-offset`,
`--lr-opacity-disabled`.
State paint is independently themeable through `--lr-checkbox-hover-border-color`,
`--lr-checkbox-active-border-color`, `--lr-checkbox-active-ring-color`, `--lr-checkbox-invalid-border-color`,
`--lr-checkbox-checked-bg`, and `--lr-checkbox-checked-border-color`; every default preserves the
corresponding brand/brand-quiet/danger token. While checked or indeterminate, an unset
`--lr-checkbox-hover-border-color` / `--lr-checkbox-active-border-color` falls back to
`--lr-checkbox-checked-border-color`, so a themed checked border survives the pointer.
`--lr-checkbox-box-radius` (default `calc(var(--lr-form-control-radius) * 0.6)`) retunes
`[part='box']`'s corner radius without a `::part(box)` rule.
`--lr-checkbox-label-font-size` (default `var(--lr-font-size-md-sm)`) and
`--lr-checkbox-label-color` (default `var(--lr-color-text)`) set `[part='label']`'s text size and
colour without a `::part(label)` rule; `--lr-checkbox-row-min-block-size` (default `0`) sets the
minimum block size of `[part='row']`; `lr-radio` and `lr-switch` take the same pair
(`--lr-radio-label-*`, `--lr-switch-label-*`). Use these hooks rather than a shared output such as
`--lr-color-text` on the host: a shared output retints every surface inside the control that reads
it and is re-derived at each theme scope, so the component hook (or a `--lr-theme-*` input on a
theme scope) is the supported override layer.

**`--lr-checkbox-box-size`** — the edge length of `[part='box']`, defaulting to
`min(var(--lr-icon-button-size), calc(var(--lr-form-control-height) * 0.7))`. Derived from the
active `size` tier's shared control height, so the box lines up with an
`lr-input`/`lr-select`/`lr-button` of the same `size` instead of carrying a scale of its own; at the
default `m` tier it resolves to `1.575rem`. The `--lr-icon-button-size` cap is kept, so a consumer
compacting that theme token compacts this control with it. Set it to pin the box independently of
the tier.

**`--lr-checkbox-label-indent`** — the inline distance from the control's start edge to the start of
the label text: the box plus the gap beside it. It defaults to
`calc(var(--lr-checkbox-box-size) + var(--lr-space-s))`, and the rendered gap is
_derived_ from it, so the advertised value and the real label offset cannot drift. Setting it on
the element (or on `lr-checkbox` in your own stylesheet) moves the label. The visible box
aligns with the inline start of its transparent hit target, so a compact box plus gap remains
clear of the label in both directions even when the hit target is wider than the box.

It is published so you can align your own per-option hint text under the label without re-deriving
that formula by reading the shadow styles. **But custom properties inherit down, not sideways**, so
a _sibling_ node in your tree cannot read it off the checkbox. Align a sibling by computing the
same formula from the `--lr-theme-*` inputs you control — the tier below is the default `m`;
substitute the one you actually use:

```css
.checkbox-hint {
  padding-inline-start: calc(
    min(
        var(--lr-theme-icon-button-size, 2.25rem),
        calc(var(--lr-theme-form-control-height-m, 2.25rem) * 0.7)
      ) + var(--lr-theme-space-s, 0.5rem)
  );
}
```

`--lr-checkbox-bg` (default `var(--lr-color-surface)`) and `--lr-checkbox-border-color` (default
`var(--lr-color-border)`) paint the unchecked `[part='box']` at rest.
`--lr-checkbox-checked-bg` (default `var(--lr-color-brand)`) and `--lr-checkbox-checked-border-color`
(default `var(--lr-color-brand)`) recolor `[part='box']`'s background/border while `checked` or
`indeterminate` — a component-scoped indirection (the same pattern `lr-source-picker`'s own
`--lr-source-picker-checked-bg`/`-border` pair uses) so a consumer can retint just this control's
checked/indeterminate fill without hijacking the shared `--lr-color-brand` token everything else
reads.

Keyboard focus outlines the visible checkbox box. Clicking the label still toggles the checkbox.

WA's `--checked-icon-color` and `--checked-icon-scale` aliases directly control the visible
checkmark/dash color and scale.

**Optional peer deps:** none.

```html
<lr-checkbox name="terms" required>Accept the terms and conditions</lr-checkbox>
<script type="module">
  document
    .querySelector("lr-checkbox")
    .addEventListener("lr-change", (e) => console.log(e.detail.checked));
</script>
```

Form-associated through shared internals and validation support, with a checked-state adapter
that keeps the submitted token independent of whether the control is checked.
Session-history/autofill restoration uses four explicit state tokens: `checked`, `unchecked`,
`checked/indeterminate`, and `unchecked/indeterminate`. This preserves both public booleans while
keeping an unchecked control distinguishable from a checked control whose submitted value is an
empty string. Restoration updates state, form data, and validity synchronously without firing
`lr-change`.

**Known gotchas:**

- `checked` follows native dirty-state rules. A later `el.checked = true` assignment changes only
  the live state and never rewrites the attribute. Changing `defaultChecked` or the `checked`
  attribute updates the reset target but cannot overwrite a dirty live state; `form.reset()` uses
  that current default and makes the control pristine again.
- `indeterminate` is visual-only and silently clears on any user click/keypress — a consumer relying
  on it staying `true` after a user interacts with the box will be surprised.
- The rendered `aria-label` is copied from the host's own `aria-label` attribute at render time; if
  neither that nor slotted label text is present, the control has no accessible name.

---
