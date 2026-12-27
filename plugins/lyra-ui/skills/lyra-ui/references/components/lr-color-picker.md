<!-- GENERATED from llms/forms/lr-color-picker.md -->

# `lr-color-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-color-picker.js';` (stable alias, registers tag)
- **Class** `LyraColorPicker`, unregistered from `@aceshooting/lyra-ui/components/forms/color-picker/color-picker.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 48 parts, 48 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `panel`: `--lr-color-picker-padding`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-color-picker`

Under a coarse pointer the editable text is floored at `--lr-form-control-touch-font-size-min`
(default `16px`; `0px` opts out) so mobile Safari does not zoom on focus; see [Touch font floor](../shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

A form-associated colour picker with label, hint and error chrome: a compact swatch trigger that
opens a popover holding a saturation/brightness grid, a hue slider, an optional alpha slider, a text
field accepting any parseable CSS colour, an optional predefined palette, and — where the browser
supports it — a screen eyedropper.

Host `aria-describedby` and `ariaDescribedByElements` references resolve in the host's root and
precede the local error, hint and current-value guidance on `[part="trigger"]` in popup mode, or
on `[part="panel"]` in `inline` mode. Same-ID target replacement, removal, reinsertion, reconnection
and document adoption keep those relationships current.

Own or fieldset disablement discards an unfinished native text draft without committing it and
blocks palette/format actions immediately, including before disabled rendering settles. A valid
enabled draft still commits on normal blur or Enter. Format changes retain their existing
programmatic event silence. Pointer and eyedropper cancellation behavior remains unchanged.
Disablement is read live, so an ancestor `<fieldset disabled>` set earlier in the same task already
blocks opening, focus, clicks, drags, slider keys and eyedropper results. A typed or rejected draft
is discarded when a `value` write, a swatch, slider or eyedropper commit, a format change, or
closing the panel supersedes it, so the first Escape after reopening closes the panel.

`value` is always serialized in the active `format` (`hex` by default), so reading it back after any
interaction gives a canonical string in exactly one syntax; switching `format`, `opacity` or
`uppercase` **re-serializes the same colour** rather than reinterpreting it. Input is far more
permissive than output: hex (3/4/6/8 digit), `rgb()`/`rgba()`, `hsl()`/`hsla()`, `hsv()`/`hsva()`,
CSS colour names, and any other colour syntax the browser itself parses are all accepted. A value
that is not a colour at all is **kept verbatim** rather than silently replaced, so a consumer's own
sentinel survives a round trip. The public `value` and `defaultValue` both default to the empty
string, matching the mirrored form contract; the uncommitted preview and editable field still begin
at black (`#000000`). A bare `required` picker is therefore value-missing, and `form.reset()` returns
to the declarative value or to empty when none was supplied. Canonicalizing a default, reset or
assigned value (`red` becomes `#ff0000`) is not an edit: a pristine picker keeps following later
`value` attribute and `defaultValue` changes. A failed form submission and `readonly` writes update
the trigger's and value field's `aria-invalid` in the next render.

Colour is never the only channel carrying state: the trigger's `aria-describedby` points at a
visually-hidden span spelling the current value out in text, the panel shows it in an editable
field, and the selected palette swatch is marked with `aria-checked` plus a check mark rather than
a tint alone. The palette is one roving `radiogroup` with a single tab stop: the arrow keys (Left/Right
swap under RTL), Home and End move to and select the next enabled swatch, like `lr-swatch-picker`.
When required, the trigger also includes the localized `fieldRequired` description; the editable
value field exposes `aria-required`.

The popup's editor parts are mounted while open. Inline mode keeps the editor mounted.
Validation is projected onto both editing owners with an explicit stateful `aria-invalid`.
A required empty picker starts pristine, so the popup trigger and mounted panel value input both expose
`aria-invalid="false"` even though `checkValidity()` is false. Once focus leaves the control, the
resulting `user-invalid` state changes both to `"true"`; `reportValidity()` reveals the same state
without requiring a blur. A valid value or `form.reset()` clears the projection back to `"false"`,
while visible error content makes it `"true"`. Inline mode omits the trigger, but its value input
follows the same pristine/user-invalid contract.

**Not the same control as `lr-swatch-picker`.** This one is freeform: `swatches` is a shortcut row
_beside_ a saturation grid, a hue ramp and a text field, and the committed value can be any colour
the browser parses. `<lr-swatch-picker>` offers exactly its `items` and nothing else, with
`radiogroup` semantics rather than a popover. Reach for it when the answer must be one of N
designer-chosen colours; reach for this when it must not.

**Properties:** the shared
form properties `name`, `value`, `defaultValue` (canonical content attribute `value`),
`customError` (`custom-error`), `disabled`, and
`required`,
`readonly: boolean = false` (reflected — forwards native read-only behavior to the panel's value
field and blocks every other value-committing affordance: the popup panel opening, the
saturation/hue/opacity handles, palette swatches, the format toggle (cycling it re-serializes
`value`), the eyedropper, and Enter/blur-driven text commits; the trigger and value field stay
focusable while the swatch and format buttons are natively disabled, and the current value still submits
with the form -- only `disabled` excludes it. Toggling it on while the panel is open closes it, and
cancels an in-flight drag without committing, mirroring `disabled`'s own mid-interaction handling),
plus `label`, `hint`, `errorText`
(`error-text`), `accessibleLabel` (`aria-label`), and `size: LyraSize = 'm'`
(reflected — the same visual-density scale as `lr-input`, applied to the centered visible swatch;
accepts `2xs`/`xs`/`s`/`m`/`l`/`xl` and `small`/`medium`/`large`; the interactive target
independently retains the `--lr-icon-button-size` floor),
and:

- `format: 'hex' | 'rgb' | 'hsl' | 'hsv' = 'hex'` — the syntax `value` is **written** in, matched
  case-insensitively; `rgba` and the other `*a` spellings name the base format (alpha comes from
  `opacity`) and anything else is `hex`. Parsing is
  always permissive regardless of it. The format button cycles through the four in that order
- `opacity: boolean = false` — enables the alpha channel: an opacity slider appears in the panel and
  the serialized value gains its alpha-carrying twin (`hexa`/`rgba`/`hsla`/`hsva`). With it unset,
  picking a palette entry forces alpha back to 1
- `uppercase: boolean = false` — serializes `value` in upper case (`#FF0000` rather than `#ff0000`);
  applies to the whole string, function names included (`RGB(255, 0, 0)`)
- `swatches: string | string[] | LyraColorPickerSwatch[] = ''` — a predefined palette (the first 512
  entries, each parsed once when assigned), given as a
  `;`-separated string, an array of colour strings, or an array of
  `{ color: string; label?: string | undefined; disabled?: boolean | undefined; icon?: unknown }` objects. Any colour the
  picker can parse is accepted; blank entries are dropped. An entry that is _not_ parseable is kept
  in the list as a disabled, non-tabbable swatch (skipped by radiogroup arrow navigation) that
  paints no colour and commits nothing. `label` becomes the
  swatch's accessible name; a missing, empty, or whitespace-only label falls back to announcing the
  raw colour string.
  `disabled` marks that one swatch non-actionable, independent of the whole control's own
  `disabled`: it renders a genuinely disabled `<button>` (no tab stop, no hover/press affordance)
  and clicking it commits nothing; omitted or `false` renders the swatch enabled. `icon` is an optional decorative custom shape rendered inside the swatch button
  behind the `swatch-icon` part -- inert and `aria-hidden`, matching `<lr-swatch-picker>`'s
  identical `SwatchPickerItem.icon` field. The palette container renders only while the normalized
  list is non-empty
- `withoutFormatToggle: boolean = false` (attribute `without-format-toggle`, reflected) — removes
  the button that cycles between formats. `noFormatToggle: boolean = false` (`no-format-toggle`) is
  the Shoelace spelling, kept in sync without reflecting a second attribute; either one reaches the
  same behavior
- `inline: boolean = false` (reflected) — renders the full panel in normal flow and omits the popup
  trigger. In this mode `focus()` targets the grid handle and `click()` targets the value field.
  The panel stays visible regardless of `open`; `show()`/`hide()` still update that lifecycle state
  and its events so switching back to popup mode has a deterministic result
- `frame: LyraFrame = 'card'` (reflected) — container treatment of the `inline` panel. `card` keeps
  the padded, filled, bordered panel; `plain` removes the background and border and drops the
  padding (still settable through `--lr-color-picker-padding`), so an inline picker placed in a
  surface that already frames it (`lr-popover`, a card, a drawer) draws one frame. The popup panel
  always keeps its overlay frame
- `hoist: boolean = false` (reflected) — uses fixed popup positioning to escape clipping
  ancestors; the default absolute strategy stays in the component's local scrolling context
- `positioningStrategy: PlaceStrategy = 'absolute'` (attribute `positioning-strategy`, reflected) —
  see `<lr-popover>` (`llms/components/lr-popover.md`): the one property `<lr-popover>`,
  `<lr-dropdown>`, `<lr-select>`, `<lr-tooltip>` and `<lr-color-picker>` all spell the same way,
  `'absolute' | 'fixed'`. `absolute` is this control's mirrored default and keeps the panel in the
  component's local scrolling context; `fixed` escapes most clipping ancestors, and escapes
  transformed, filtered or contained ancestors by promoting the panel into the browser top layer
  where the native Popover API exists (otherwise, as before, such an ancestor contains and clips
  it). An unsupported value resolves back to the default, and a change applies live while the panel
  is open.
  `hoist: boolean = false` is its retained exact alias (`hoist` ⇔ `positioning-strategy="fixed"`);
  writing either spelling updates the other, so the two attributes can never disagree. Prefer
  `positioning-strategy` in new code. This property always reports the instance's own authored
  value (or the mirrored default); when neither spelling is authored, the panel is actually placed
  with the cascading `--lr-positioning-strategy` custom property honored ahead of that default —
  see **Themeable custom properties** below
- `labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`, reflected) —
  `'hidden'` removes the label visually while keeping it as the accessible name; hint, error and
  required semantics are unaffected
- `labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) — `'start'`
  puts the label in an inline-start column beside the trigger (or the inline panel), sized by
  `--lr-form-control-label-inline-size` (default `30%`) and `--lr-form-control-label-gap` (default
  `var(--lr-space-m)`), with hint and error under it, returning above the field below
  `--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see "Label
  beside the field: `label-placement`" in the shared forms notes
- `withLabel: boolean = false` (`with-label`, reflected) and `withHint: boolean = false`
  (`with-hint`, reflected) — SSR hints that the corresponding slots are populated, so their chrome
  is present before client-side slot observation
- `placement: Placement = 'bottom-start'` (reflected) — preferred panel placement, from the Floating
  UI vocabulary. The resolved side still flips/shifts to stay in the viewport, and the
  `left`/`right` component is swapped under RTL
- `topLayer: boolean = false` (attribute `top-layer`, reflected) — same contract as `<lr-select>`:
  shows the open panel in the browser top layer where the Popover API exists, placed `fixed`
  whatever `positioning-strategy` resolves to, so it paints above a sticky or fixed `z-index`ed
  header, toolbar or rail that a higher sibling would otherwise cover. It leaves the top layer when
  the panel closes, changes apply live while open, and it has no effect with `inline`. Without
  Popover API support the panel keeps its ordinary
  `var(--lr-overlay-stack-index, var(--lr-layer-popover))` stacking
- `open: boolean = false` (reflected) — whether the popup panel is open. Assigning `true` while the
  control is effectively disabled or `readonly` is ignored, and a `disabled` that flips on while the popup is
  already open closes it. Inline rendering remains visible at either value

**Methods:** `show()` opens the popup (a no-op while effectively disabled or `readonly`), and `hide()` closes it
and returns focus to the trigger. In popup mode `click()` activates the trigger and therefore
toggles the popup, while `focus(options?)` targets that trigger. Inline mode has no trigger:
`click()` activates the editable value field and `focus(options?)` targets the grid handle.
`blur()` blurs the active internal control in either mode; `click()` and `focus()` are inert while
effectively disabled. In inline mode `show()`/`hide()` update `open` and lifecycle events without
hiding the in-flow panel.
`getFormattedValue(format?)` returns the current colour in any of the eight output formats —
`'hex' | 'hexa' | 'rgb' | 'rgba' | 'hsl' | 'hsla' | 'hsv' | 'hsva'`, defaulting to `'hex'` —
independently of `format`/`opacity`, honouring `uppercase`. Use it to read, say, an `rgba()` string
out of a picker configured to store hex, without touching `value`.
`getHexString(hue, saturation, brightness, alpha = 100)` converts percent-scaled HSV(A) channels
to six-digit hex, or eight-digit hex when alpha is below 100, honoring `uppercase`.
The shared form methods are
`getForm()`, `checkValidity()`, `reportValidity()`, `setCustomValidity(message)`, and
`resetValidity()`. `resetValidity()` clears only consumer-supplied custom validity and recomputes
the current intrinsic constraints; it leaves `value`/`defaultValue` and prior interaction state
unchanged. The read-only `validationTarget: HTMLElement | null` is the first focusable internal control (the trigger in
popup mode), which the browser's validation message points at.

**Slots:** `label`, `hint`, `error`. Slotted label text replaces the `label` property's visible text
and names both the trigger and dialog; a host `aria-label` remains the strongest naming override.

**Events:** each serialized value-changing edit emits a bubbling/composed native `InputEvent` named
`input`, followed by `lr-input` with `{ value, previousValue }` for that edit. A completed interaction emits
one bubbling/composed native `Event` named `change`, followed by `lr-change` with
`detail: { value, previousValue }`. On commit, `previousValue` is the value at the start of the interaction. The commit pair occurs on pointer release, key release, swatch click, an
accepted text-field change/Enter, or an eyedropper result. A drag or repeated key can therefore
emit several `input`/`lr-input` edit pairs but only one `change`/`lr-change` commit pair.
Before a swatch click, an accepted text entry or an eyedropper result changes the value, the
cancelable `lr-change-request` (`detail: { value, previousValue }`, the proposed
serialized colour while `value` still holds the current one) is dispatched. `preventDefault()`
keeps the current colour and suppresses every `input`/`lr-input`/`change`/`lr-change`; a listener
may instead resolve the request by assigning `value` itself, which also suppresses the built-in
commit. Re-picking the current colour, programmatic writes and the continuous pointer and
keyboard gestures (which preview through `input` as they move) dispatch no request.
Pointer drags are reversible previews: `pointercancel`, lost pointer capture, mid-gesture
disablement, disconnection, or document adoption restores the pre-gesture colour and submitted
form value without emitting another `input` or a commit pair. A direct consumer `value` assignment
during a drag is authoritative instead: it retires the gesture and remains current, including one
made by an `input` listener during the final move, which then commits no `change`. Arrow keys in
the palette move focus with the selection it actually holds: a vetoed request leaves focus on the
starting swatch.
Also emitted are `lr-show` / `lr-after-show` and `lr-hide` / `lr-after-hide` (the panel opened
or closed — never emitted for a declaratively-open picker's first render, nor for a close caused by
disconnection; a panel that cannot be placed, or whose picker becomes disabled or readonly, closes
and reports both hide events, `lr-hide` then not cancelable; this panel has no opening animation, so `lr-after-hide` follows `lr-hide` in the
completed update and `lr-after-show` follows once the popup panel is placed, or in the same update
when `inline`), and `focus`/`blur`
(exactly one bubbling/composed native `FocusEvent` relay when focus
enters or leaves the internal controls in either popup or inline mode), and `lr-invalid`
(no detail) once when native validity fails. A change that
doesn't move the serialized value emits nothing, so dragging within a single rounded colour is
silent.

**Keyboard.** The grid handle, hue handle and opacity handle are each a real `role="slider"` with a
localized name and `aria-valuetext`. Arrow keys step by 1 (percent or degree), Shift+Arrow and
PageUp/PageDown by 10, and Home/End jump to that axis' extremes; ArrowLeft/ArrowRight swap meaning under RTL, ArrowUp/Down
never do. One discrete press pairs a keydown (`input`/`lr-input`) with a keyup
(`change`/`lr-change`); OS key repeat re-fires the edit pair but still commits once. The panel is
Escape-dismissible and returns focus to the trigger; a pointerdown outside the element closes it
too. Both routes are topmost-aware through the shared nonmodal overlay stack, so an older color
picker remains open under a newer Lyra popup and receives the manager's focus handoff when that top
layer closes.

**CSS parts:** `base` (permanent compatibility name on the same field wrapper as `color-picker`),
`color-picker` (the field wrapper; it is the same node as `base` and `form-control`),
`form-control` (the field wrapper; it is the same node as `base` and `color-picker`),
`form-control-label` (the label; `label` is its permanent compatibility name), `trigger-container` (also `form-control-input`)
(the row wrapping the trigger), `trigger` (the swatch button that
opens the panel), `panel` (the positioned `role="dialog"` surface), `grid` (the
saturation/brightness square) and `grid-handle` (its draggable, keyboard-operable handle),
`slider` and `slider-handle` (carried by **both** ramps), `hue-slider` / `hue-slider-handle` and
`opacity-slider` / `opacity-slider-handle` (each also carrying the shared `slider`/`slider-handle`
token, so `::part(slider)` styles both ramps while `::part(hue-slider)` reaches only one; the
opacity pair renders only with `opacity` set), `preview` (the current-colour dot beside the ramps),
`input` (the text field holding the serialized value), `format-button` (the format-cycling button,
absent with either format-toggle suppression property), plus `format-button__base` and `format-button__button` (same node),
`format-button__start`/`format-button__prefix`, `format-button__label`,
`format-button__end`/`format-button__suffix`, and `format-button__caret`;
`eyedropper-button` / `eye-dropper-button` (rendered only where the browser exposes the EyeDropper
API), with the corresponding `eyedropper-button__base|button|start|label|end|caret` and Shoelace
`eye-dropper-button__base|prefix|label|suffix|caret` aliases; `swatches` (the palette container, rendered only when the normalized `swatches`
list is non-empty), `swatch` (one palette entry), `swatch-icon` (a swatch entry's optional
decorative icon, inert and `aria-hidden`), `swatch-selected` (a token **added to** the
swatch matching the current value — state after `::part()` never matches, so write
`::part(swatch-selected)`), `hint`, `error`.

The eyedropper aliases are also addressable individually as `eyedropper-button__base`,
`eyedropper-button__start`, `eyedropper-button__label`, `eyedropper-button__end`,
`eyedropper-button__caret`, `eye-dropper-button__base`, `eye-dropper-button__prefix`,
`eye-dropper-button__label`, `eye-dropper-button__suffix`, and `eye-dropper-button__caret`.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described under [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker),
not a copy of it, so `--lr-form-control-required-content`,
`--lr-form-control-required-color` and `--lr-form-control-required-offset` retune or suppress it
here exactly as they do on `lr-input`. With no label text the part is hidden and no glyph is
painted. Also `swatch-check` (the check-mark icon inside the selected swatch).

Further CSS parts: `eyedropper-button__button`: Web Awesome-named alias on the same node as
`eyedropper-button`.

**Themeable custom properties:** `--lr-color-picker-swatch-size` sizes the centered visible swatch,
not the button's minimum target. Its private default follows `size` (default `'m'` reads `2.25rem`,
`'2xs'` reads `1.25rem`, etc.), matching the visual-density ladder `lr-input` uses. The trigger's
inline and block sizes are each
`max(var(--lr-color-picker-swatch-size), var(--lr-icon-button-size))`: compact tiers center a smaller
swatch inside the shared hit-area floor, while a larger swatch expands the target with it. The
panel's geometry has its own public hook set; each hook inherits from an ancestor, and a direct host
value wins:

- `--lr-color-picker-grid-inline-size` (default `var(--lr-size-15rem)`) and
  `--lr-color-picker-grid-block-size` (default `var(--lr-size-8rem)`) — the saturation/brightness
  square's width and height. The first also caps the palette row's width.
- `--lr-color-picker-grid-handle-size` (default `var(--lr-size-1rem)`) — diameter of the grid handle.
- `--lr-color-picker-slider-block-size` (default `var(--lr-size-0-75rem)`) — thickness of the
  **visible** hue/opacity ramp. The slider's own pointer target stays floored at 24px regardless, so
  thinning the ramp never shrinks the touch target.
- `--lr-color-picker-slider-handle-size` (default `var(--lr-size-1-25rem)`) — diameter of a slider
  handle.
- `--lr-color-picker-palette-swatch-size` (default `var(--lr-size-1-5rem)`) — size of a palette
  swatch, and of the `preview` dot.
- `--lr-color-picker-checker-color` (default `var(--lr-color-border)`) and
  `--lr-color-picker-checker-size` (default `var(--lr-size-0-5rem)`) — tint and cell size of the
  alpha checkerboard drawn behind the trigger, preview, swatches and opacity ramp.
- `--lr-color-picker-hue-stops` — the hue ramp's own gradient stops, defaulting to the six-stop sRGB
  hue wheel. Both text directions read the same list; only the gradient's direction differs.
  Override it to theme a wide-gamut or perceptually-uniform ramp.
- `--lr-color-picker-invalid-border-color` (default
  `var(--lr-form-control-invalid-border-color, var(--lr-color-danger))`) — the text field border while
  a rejected (unparseable) entry stays in the field, hovered or not, until the next valid commit, an
  edit or Escape.

The upstream aliases `--grid-width`, `--grid-height`, `--grid-handle-size`, `--slider-height`, and
`--slider-handle-size` feed the corresponding Lyra geometry properties above; Shoelace's
`--swatch-size` feeds `--lr-color-picker-palette-swatch-size`. An explicit `--lr-*` value takes
precedence over its alias.

Three more are **state, not configuration** — the component rewrites each inline on every render, so
setting them from a stylesheet has no lasting effect: `--lr-color-picker-swatch-color` (the live
colour painted on the trigger, preview, slider handles and palette swatches),
`--lr-color-picker-grid-hue` (the grid's fully-saturated base hue), and
`--lr-color-picker-opacity-gradient` (the opacity ramp's transparent-to-opaque gradient, built from
the current colour and text direction). Read them if you need the resolved colour; don't assign them.

The popup panel is a floating surface and paints from the **shared overlay-surface family**:
`--lr-overlay-surface` (default `var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`). None is
declared on `:host`, so one declaration on `:root` — or on any ancestor, to scope it — retints this
surface together with every other floating surface in the library. `--lr-overlay-radius` reaches it only as the middle arm of
`--lr-color-picker-radius`, which still wins when set; left unset, the panel keeps the component's own radius default. The edge deliberately keeps the control tier, `var(--lr-color-border)`, rather than the
decorative `var(--lr-color-border-subtle)` floating panels default to: this panel belongs to the
form control it opens from and keeps that control's boundary contrast (see `<lr-popover>`).

`--lr-positioning-strategy` is the same cascading `absolute`/`fixed` override
`<lr-popover>` (`llms/components/lr-popover.md`) documents, read from computed style each time the
panel is (re)positioned. An explicit `positioning-strategy`/`hoist` on the instance always wins
over it; otherwise it wins over this control's own mirrored `absolute` default. One declaration on
`:root`, a theme, or a single clipping ancestor changes every unset color picker beneath it instead
of authoring `positioning-strategy`/`hoist` on each instance.

**Additional API surface:**

- `click()` — In popup mode activates the trigger, opening or closing the panel; in inline mode
  activates the editable value field instead. It is a no-op while effectively disabled.
- `--lr-color-picker-gap` — Gap between field chrome and panel rows. Default: `var(--lr-space-xs)`.
- `--lr-color-picker-radius` — Trigger, grid, field and panel corner radius. Default: `var(--lr-radius)`.
- `--lr-color-picker-padding` — Padding of the editor panel (`[part="panel"]`). Default:
  `var(--lr-space-s)`; an inline `frame="plain"` picker falls back to `0`.
- `--lr-color-picker-border-color` — Resting trigger border color. Default: `var(--lr-color-border)`.
- `--lr-color-picker-hover-border-color` — Hover border color, shared by the trigger, handles, text
  field, format/eyedropper buttons and palette swatches. Default: `var(--lr-color-brand)`.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` on the trigger
  while it is focused. One name for every field-shaped control in the library, so a halo is
  configured once instead of per component; additive to the existing focus outline. Default: `none`.
- `--lr-color-picker-selected-border-color` — Selected palette-swatch border. Default:
  `var(--lr-color-brand)`.
- `--lr-color-picker-selected-check-color` — Checkmark on the selected palette swatch. Default:
  `var(--lr-color-surface)`.
- `--lr-color-picker-swatch-disabled-opacity` — Opacity of a palette swatch whose own entry sets
  `disabled`. Default: `var(--lr-opacity-disabled)`.
- `::part(swatch-check)` — The check-mark icon inside the selected palette swatch.

```html
<lr-color-picker
  name="accent"
  label="Accent colour"
  hint="Used for links and primary buttons."
  format="rgb"
  opacity
  uppercase
  placement="bottom-end"
  swatches="#e11d48;#2563eb;#16a34a"
></lr-color-picker>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-color-picker.js";
  const picker = document.querySelector("lr-color-picker");
  // Objects give each entry a real accessible name:
  picker.swatches = [
    { color: "#e11d48", label: "Rose" },
    { color: "#2563eb", label: "Blue" },
  ];
  picker.addEventListener("change", () => {
    console.log(picker.value); // e.g. "RGBA(225, 29, 72, 1.00)"
    console.log(picker.getFormattedValue("hexa")); // e.g. "#E11D48FF"
  });
  picker.show();
</script>
```

**Known gotchas:**

- **The `input` CSS part moved.** It is the panel's text field; the swatch is `trigger`.
- The eyedropper button is only in the DOM where `window.EyeDropper` exists (feature-detected once,
  at connect). Dismissing the eyedropper rejects the platform promise, which is treated as a
  cancellation, not an error — nothing is surfaced and nothing changes.
- A non-colour `value` is preserved verbatim, so `value` is not guaranteed to be parseable as a
  colour just because the element accepted it. `getFormattedValue()` always reports the picker's
  own working colour, which in that case is whatever was last understood. An empty `value` (a
  cleared field, or `form.reset()` to an empty default) returns it to black.
- A disconnect/reconnect cycle (a drag-and-drop reparent, a virtualized list reordering) closes the
  panel rather than leaving it rendered at a stale, frozen position, and an abandoned half-typed
  entry in the text field is discarded rather than reappearing on the next open.

The start-placed label aligns to the first line of the field, measured with `--lr-form-control-height`.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
