<!-- GENERATED from llms/forms/lr-input.md -->

# `lr-input`

- **Import** `import '@aceshooting/lyra-ui/components/lr-input.js';` (stable alias, registers tag)
- **Class** `LyraInput`, unregistered from `@aceshooting/lyra-ui/components/forms/input/input.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 22 parts, 43 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `input-wrapper`: `--lr-input-gap`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-input`

For a whole-value rule on `lr-input`, `lr-number-input`, or `lr-native-time-input`, listen for
the cancelable `lr-change-request`. Its `detail.value` and `detail.previousValue` are strings.
Typing updates the live value and form data. Calling `preventDefault()` when the user commits
restores the previous value in the editor and form, and suppresses `change` and `lr-change`.
Number fields propose canonical decimal strings even when the editor displays localized digits.

Field text can use tabular figures with `--lr-input-font-variant-numeric: tabular-nums` (default `inherit`); `lr-number-input` shares the sheet and honours it. `--lr-input-line-height` (default `inherit`) sets the field text line height. Numeric content (`type="number"`, and `lr-number-input` in either form) renders left to right so digits and signs keep their order; `--lr-input-number-direction` (default `ltr`) changes that inline direction, for example `rtl` to start the number at the right edge of a right-to-left form. The component never sets `dir` itself. Every form-control label also reads `--lr-form-control-label-line-height` (default `inherit`) beside the size, weight and colour tokens.

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in
an inline-start column, sized by `--lr-form-control-label-inline-size` (default `30%`) and
`--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement). Under a coarse pointer the editable text is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus; see [Touch font floor](../shared/forms-and-accessibility.md#touch-font-floor).

Style the label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`. The control text follows `--lr-form-control-font-size`.

### Touch keypad for identifiers

`keypad` (boolean, reflected, default `false`) adds an on-screen digit pad (0–9 and backspace)
below a `text`, `search`, `tel`, `url` or `password` field, for touch entry of identifiers such as a
tax ID `RO123`: letters come from the device keyboard, digits from the pad. Each key inserts its
ASCII digit verbatim at the caret (replacing a selection), and backspace deletes the selection or
the character before the caret. With the default `keypadCommit: 'immediate' | 'staged' = 'immediate'`
(attribute `keypad-commit`, reflected), every key press is one complete edit, like a stepper click:
`input` and `lr-input`, then the cancelable `lr-change-request`, `change` and `lr-change`; the form
value and validity follow each key, and `debounce` coalesces `lr-input-settled` as for typing.
Set `keypad-commit="staged"` to buffer digit and backspace taps into a live `[part="keypad-output"]`
readout without mutating `value`, form data, or emitting `input`/`lr-input`/`change`/`lr-change`
until the user activates localized Apply (`periodPickerApply`), while Cancel (`cancel`), Escape, or
an outside pointer press discards the draft cleanly without emitting events.
`maxlength` is respected. Disabled and read-only fields disable the keys. The group is named by the
field label, and backspace by the localized `kbdBackspaceWord` string. Keys keep the
`--lr-icon-button-size` hit-area floor, which grows under a coarse pointer. For numeric amounts use
`lr-number-input keypad` instead. Server-rendered markup holds the field without its pad and with the
unformatted value; the pad, `mask` and `formatValue` apply once the page has hydrated. If their on-demand code cannot
load, the field shows unformatted text, still removes the mask from what is typed, and tries again when it takes focus or reconnects.

```html
<lr-input keypad label="Tax ID" name="tax-id" autocapitalize="characters" maxlength="12"></lr-input>
<lr-input keypad keypad-commit="staged" label="Account code" name="account-code" value="RO"></lr-input>
```

Attribute `label-display` (`'visible'` default, or `'hidden'`) removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`"). Attribute `hint-display` (`'visible'` default, or `'hidden'`) hides the hint visually while preserving its `aria-describedby` association.

Attribute `input-dir` (`'ltr' | 'rtl' | 'auto' | 'plaintext'`, reflected, default unset) overrides the inline text direction of the internal native `<input>`. `--lr-input-text-align` (default `inherit`) overrides the input's `text-align`, including on auto-directed fields. `--lr-keypad-key-min-size` (default `var(--lr-icon-button-size)`) adjusts the minimum hit target size of keypad keys.

### Display masking and formatting hooks

`mask` (string, optional) applies a pattern mask to caret-bearing text inputs (`text`, `search`, `tel`, `url`, `password`): `9` or `#` matches an ASCII digit, `a` matches an ASCII letter, `*` matches an ASCII alphanumeric character, and any other character renders as a literal separator. `value` and submitted `FormData` store the clean unmasked string while the rendered input shows the formatted text and preserves the caret position across edits. A letter or digit in the literal text (`+1 (999)`) never swallows the same character typed by the user, and text composed with an input method is formatted when the composition ends.

For custom formatting rules, assign `formatValue?: (value: string) => string` and `parseValue?: (formatted: string) => string` as JavaScript properties. Both are opt-in and leave default behavior unchanged when unset.

`parseValue` also runs on each partly typed text, so let it remove only what `formatValue` added, and only when it is
there. With `text.slice(1)` in place of the pattern below, typing `#42` or `42` leaves the field empty.

```js
field.formatValue = (value) => (value ? `#${value}` : "");
field.parseValue = (text) => text.replace(/^#/, "");
```

A single-line plain-text input primitive, the `lr-*` equivalent of a plain `wa-input`,
form-associated via the same `FormAssociated` mixin as `lr-textarea`. Ships the same opt-in
`label`/`hint`/`errorText` form-control chrome as `lr-textarea`/`lr-select`, and the same
`size` scale as `lr-select`/`lr-combobox`.

Removing `label`, `hint`, `help-text`, or `error-text` omits that content; the property then
reads `''`. Explicit empty strings remain empty. `lr-number-input` and
`lr-native-time-input` share this behavior.

The password reveal members and a settable `type` belong to `lr-input` alone. `lr-number-input`,
`lr-native-time-input` and `lr-recurrence-input` share its implementation with a fixed type and do not
extend `LyraInput`.

Changing own `disabled` from true to false in the same task that disables an ancestor fieldset keeps
the native editing control effectively disabled. The enabled first-legend exception and explicit
own-disabled state retain their native meaning; validity and form submission follow the effective
disabled state.

Public `--lr-input-*` theme inputs stay undeclared on the host, so an ancestor theme wrapper can
override size, appearance, and pill fallbacks; a value set directly on the element still wins.
A clear action keeps every tier at its exact shared control height (20, 24, 32, 36, 40 and 56px
for `2xs` through `xl` at the default theme): its hit target overhangs the row instead of growing
it. A password action's hit target is capped at the tier height, never below 24px, so it grows the
`2xs` through `m` rows only by the row border around it (26px at `2xs` and `xs`, 34px at `s`, 38px
at `m`); `l` and `xl` keep their 40px and 56px heights.

**Properties:**

- `type: LyraInputType = 'text'` — `'text' | 'password' | 'email' | 'number' | 'time' | 'search' |
'date' | 'datetime-local' | 'tel' | 'url'`. Unsupported attribute or direct-property strings
  normalize to reflected `text` before native validity and type-dependent chrome are projected
  - `date`, `datetime-local` and `time` render the browser's native control, so the displayed format follows
    the browser/OS locale, not the active Lyra locale (a French UI on an en-US system shows `11/01/2026`). For
    dates formatted in the active locale use `lr-date-input`; for a segmented locale-aware time use
    `lr-time-input`.
- `size: LyraSize = 'm'` (reflected — see "Shared form vocabulary" below)
- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`
  (reflected) — the shared field-surface vocabulary, painted the same on every text and date field:
  `outlined` (the mapped default) is the surface fill with a border; `filled-outlined` is the raised
  fill with a border, `filled` the raised fill alone, `plain` neither, and `accent` a quiet brand
  tint with a brand border. Each value does nothing but swap
  `--lr-input-fill`/`--lr-input-border-color`, so either can be retuned without a
  `::part(input-wrapper)` rule
- `filled: boolean = false` (reflected) — Shoelace alias for the filled treatment
- `pill: boolean = false` (reflected) — rounds the control row to a full pill by swapping
  `--lr-input-radius` to `--lr-radius-pill`
- `autofocus: boolean = false` — forwarded to the internal native `<input>` rather than left on the
  host, so the browser's own autofocus algorithm targets the real text control (the custom-element
  host is not focusable). Left unset, the native attribute is omitted entirely
- `value: string = ''` (from `FormAssociated`)
- `defaultValue: string = ''` — reset value, backed by the standard `value` content attribute;
  `default-value` is accepted as a Shoelace attribute alias
- `name: string` (from `FormAssociated`) and inherited `id` are forwarded to the native input for
  password-manager field detection. The internal `<label for>` tracks that id; without a host `id`,
  the input uses `id="input"`
- `placeholder: string = ''`
- `withClear: boolean = false` (attribute `with-clear`, reflected) — shows a localized clear action
  while a `text` or `search` input has a value; clearing preserves input focus. Inherited by
  `lr-number-input` and `lr-native-time-input`, where it is inert because their native types render
  no clear action. The separate segmented `lr-time-input` implements its own `with-clear` action
- `clearable: boolean = false` — Shoelace's spelling of `withClear`, kept in sync without
  reflecting a second attribute; either one shows the same action
- `readonly: boolean = false` (reflected) — forwarded to the native input and disables clearing;
  the clear action then shows a `not-allowed` cursor and `--lr-opacity-disabled`
- `label: string = ''`
- `hint: string = ''`
- `hintDisplay: 'visible' | 'hidden' = 'visible'` (attribute `hint-display`, reflected) — hides the
  hint visually when `'hidden'` while keeping it linked via `aria-describedby`
- `inputDir?: 'ltr' | 'rtl' | 'auto' | 'plaintext'` (attribute `input-dir`, reflected) — overrides
  the internal native `<input>` direction
- `mask?: string` (attribute `mask`) — declarative display mask (`9`/`#` digit, `a` letter, `*`
  alphanumeric, literals auto-inserted) keeping `value` unmasked
- `formatValue?: (value: string) => string` / `parseValue?: (formatted: string) => string` —
  programmatic display/parse callbacks for custom text formatting
- `helpText: string = ''` (attribute `help-text`) — Shoelace alias for `hint`; `hint` wins when both
  are set. `withLabel`/`withHint` (`with-label`/`with-hint`) provide optional SSR slot-presence hints
- Text typed into the server-rendered field before hydration becomes the value; see
  [Edits made before hydration](../shared/frameworks-and-ssr.md#edits-made-before-hydration)
- `errorText: string = ''` (attribute `error-text`) — consumer validation text; the field never
  renders its own `validationMessage`. While invalid after interaction the host carries
  `data-invalid`, the attribute every Lyra field publishes next to
  `:state(user-invalid)`.
- `accessibleLabel: string | null = null` (attribute `aria-label`)
  preserves an empty override. Whitespace alone falls back to the visible label, placeholder, or localized input name.
- `autocomplete: string = ''`
- `title: string = ''` — forwarded to the native input
- `spellcheck: boolean = true` — forwarded to the native input, including `spellcheck="false"`
- `autocapitalize: string = ''` / `autocorrect` (read: `boolean = true`; write:
  `boolean | 'off' | 'on'`; markup `autocorrect="on"`/`autocorrect="off"`)
- `inputMode: string = ''` (attribute `inputmode`) / `enterKeyHint: string = ''` (attribute
  `enterkeyhint`) — `autocapitalize`, `inputMode`, and `enterKeyHint` are forwarded verbatim to the
  native input and an empty string omits them; `autocorrect` is normalized to canonical `on`/`off`
- Lowercase native IDLs `inputmode: string` and `enterkeyhint: string` delegate to the camel-case
  native properties; `autocorrect` reads as boolean while accepting both Web Awesome's boolean
  writes and Shoelace's `'off'`/`'on'` writes

- `min?: number | string` / `max?: number | string` (attributes `min`/`max`) /
  `step?: number | 'any'` (attribute `step`, accepts the native `'any'` value alongside a number)
  — forwarded verbatim to the native
  input and validated by it, for `type="number"` and the `date`/`datetime-local`/`time` types;
  `step` is equally meaningful on `type="time"`. A numeric `min`/`max` _attribute_ reads back as a
  number; any other attribute text (`2026-01-01`, `09:00`, `2026-01-01T09:00`) reads back as that
  string and bounds the native date/time input, exactly like a property assignment. Inert for the
  other types
- `minlength?: number` / `maxlength?: number` (attributes `minlength`/`maxlength`) — text-length
  bounds forwarded to the native input and reported as `validity.tooShort`/`validity.tooLong`.
  Apply to the text-bearing types (`text`, `search`, `email`, `password`, `tel`, `url`); the
  platform ignores both on `type="number"`/`type="time"`, and so does this component
- `pattern?: string` (attribute `pattern`) — a regular expression the value must match in full,
  forwarded to the native input and reported as `validity.patternMismatch`. Anchored to the whole
  value by the platform, so no `^`/`$` is needed; an empty value never violates it
- `passwordToggle: boolean = false` (attribute `password-toggle`, reflected — `type="password"`
  only) — opt-in built-in show/hide-password button, named by its action ("Show password" /
  "Hide password") with no `aria-pressed`; read `passwordVisible` for the state
- `passwordVisible: boolean = false` (attribute `password-visible` — `type="password"` only) —
  whether the field currently reveals its raw text. Toggled by the built-in button, and also
  settable up front with or without that button being rendered
- `match: string | HTMLElement | null = null` (attribute `match`) — declarative cross-field
  confirmation constraint: a sibling field to compare this one's `value` against, referenced either
  by id (resolved in this element's own root — an idref never crosses a shadow boundary, matching
  every other idref this library resolves) or by a direct element reference (works across shadow
  trees, since no lookup is needed). While set and resolvable, this field additionally fails
  validity — `customError`, with a localized mismatch message — whenever its value differs from the
  referenced element's own `.value`, but only once every other constraint above (`required`,
  `pattern`, length, type-specific format) already reports valid, so an empty required confirm
  field reports `valueMissing`, not a mismatch. Re-validates automatically on either field's own
  edits: this one's through the usual `value` write, and the referenced one's through a listener on
  its `input`/`change` events, so retyping the password half of a confirm pair revalidates the
  confirm field immediately, not only on its own next edit. A `match` that does not resolve to a
  live element (most commonly a dangling id) is inert rather than a permanent block on submission,
  exactly like the platform's own tolerance of an unresolvable `aria-describedby` idref. The
  referenced element only needs a string `.value`, so a native `<input>`/`<textarea>` works the
  same as another `lr-input`; see "A new-password field" below for the password-confirmation shape
- `withoutSpinButtons: boolean = false` (attribute `without-spin-buttons`, reflected —
  `type="number"` only) — suppresses native spin buttons; unset leaves them visible.
  `<lr-number-input>` defaults this to `true`
- `noSpinButtons: boolean = false` (attribute `no-spin-buttons`) — Shoelace alias for
  `withoutSpinButtons`; either suppresses native number spinners
- `debounce?: number` (attribute `debounce`, ms) — how long to wait after the last keystroke
  before emitting one `lr-input-settled`, while `input`/`lr-input` keep firing per keystroke as
  before. Omitted, `0`, or a non-finite value means no debounce at all: `lr-input-settled` never
  fires. A pending debounce is flushed immediately by a native commit — the native `change`,
  Enter or blur (so a blur never drops the last keystroke). Each on-screen `keypad` tap instead
  feeds it like a keystroke: taps `4` then `2` settle once with `'42'` after the debounce, even
  though every tap also fires `change`. It is cancelled with no stray settle by disconnection, the built-in clear
  button, and a programmatic `value` write that changes the value. A write of the value already
  held leaves it pending, so a framework binding that writes the just-typed value back on each
  render (the controlled-input pattern) still settles. Shares its `DebounceController` primitive with
  `lr-filter-bar`'s own per-filter `debounce` and with `lr-textarea`'s identical property
- `name`/`disabled`/`required` (from `FormAssociated`)

**Getters/methods:** `input: HTMLInputElement | null` (the internal native `<input>`, for direct DOM
access), `focus(options?: FocusOptions)`, `blur()`, `select()`. Also forwards the full native
selection/editing surface, mirroring `lr-textarea`'s identical passthrough: `selectionStart: number
| null` and `selectionEnd: number | null` (readable/writable; `null` both before the internal input
has rendered and whenever `type` doesn't support selection — only `text`/`search`/`tel`/`url`/`password` do,
matching the native `<input>`'s own contract), `selectionDirection: 'forward' | 'backward' | 'none'
| null` (same `null` rule, and assigning `null` sets `'none'`),
`setSelectionRange(start, end, direction?)`
(no-op before render, otherwise throws the same native `InvalidStateError` a native `<input>` would
for an unsupported `type`), and `setRangeText(replacement, start?, end?, selectMode?)` (no-op
before render; syncs `value` afterward without emitting a user event).
The shared form surface also exposes `getForm()`, which returns the browser-resolved owner including
an external form selected by the `form` attribute. `resetValidity()` clears only consumer-supplied
custom validity and recomputes the current native/required constraints; it leaves
`value`/`defaultValue` and prior interaction state unchanged, so an intrinsically invalid input
stays invalid.

Three more native passthroughs:

- `valueAsDate: Date | null` / `valueAsNumber: number` — native getters/setters for date/time and
  numeric input types, with the native UTC convention (`type="date"` is UTC midnight, `type="time"`
  is 1970-01-01 with UTC clock fields), unlike the local-time accessors of `lr-date-input`,
  `lr-date-picker` and `lr-time-input`. Assignment synchronizes `value`, form value, and validity
  without emitting a user edit event; unsupported types retain the native `null`/`NaN` behavior.
- `valueAsLocalDate: Date | null` / `valueAsUTCDate: Date | null` — explicit
  conventions for `date`, `time` and `datetime-local`: local reads a date at local midnight, a time
  on today's local date and a datetime-local in local time; UTC reads a date at UTC midnight, a time
  on 1970-01-01 UTC (both exactly `valueAsDate`) and a datetime-local in UTC. Setters write the given
  Date's local or UTC fields silently (`null`/invalid clears); other types read `null` and ignore
  assignment.

- `showPicker(): void` — opens the browser's own picker for the current `type` (the time picker, and
  whatever chooser the platform offers for the other types), delegating to the internal native
  `<input>`. Deliberately failure-tolerant: the platform method throws for environmental reasons a
  component can neither detect up front nor usefully report (no user activation →
  `NotAllowedError`, a cross-origin document → `SecurityError`, a non-mutable control →
  `InvalidStateError`), and engines that predate it don't define it at all. A picker that cannot
  open is a **no-op here rather than an exception** you must wrap every call in. Also a no-op while
  `disabled` or `readonly`.
- `stepUp(steps = 1): void` / `stepDown(steps = 1): void` — increment/decrement by `steps` × the
  effective `step`, through the native `<input>`'s own `stepUp()`/`stepDown()`, so `min`/`max`
  clamping and decimal handling stay the platform's. **Silent, like the native methods**: they
  update `value`, the submitted form value and validity, but emit no `input`/`change`. A
  non-finite `steps` falls back to `1`; `0` is a no-op, as is `step="any"`, as is any `type` the
  platform gives no allowed value step (it throws `InvalidStateError` for those, which is swallowed
  here), and as is `disabled` or `readonly`. `number` steps by its value, `date` by days, and
  `time` and `datetime-local` by seconds, matching `step`. They use the current properties in
  that synchronous call and are also no-ops before the native input renders.
  `<lr-number-input>`'s stepper buttons build on these and _do_ emit, because a button press is a
  user edit.

**Events:** native-style composed `input` and `change`, plus `lr-input` (`detail: { value }`,
fired on every user-driven edit) and `lr-change` (`detail: { value }`, fired on the native
`change` timing), `blur`/`focus` (re-dispatched bubbling + composed from the internal native input's
own `blur`/`focus`), and
`lr-clear` (no detail, fired after the clear action's `input`/`lr-input`/`change`/`lr-change`
sequence). The cancelable `lr-change-request` carries the proposed and previous strings before commit.
`lr-invalid` (no detail) fires when a validity check finds the input invalid.
`lr-input-settled` (`detail: { value }`, non-cancelable) fires once, `debounce` ms after the last
keystroke, alongside the per-keystroke `input`/`lr-input` pair; see `debounce` above for the flush
and cancellation rules. Never fires while `debounce` is unset, `0`, or non-finite.

**Slots:** `label`, `hint`/`help-text`, `error`, `start`/`prefix` (aliases before the input),
`end`/`suffix` (aliases after the input and built-in actions), `clear-icon`,
`show-password-icon`, and `hide-password-icon`.

**CSS parts:** `form-control`, `form-control-label`, `label`, `base`/`form-control-input`/
`input-wrapper` (compatibility names on the row wrapping the native input and actions), `input`,
`password-toggle`, `password-toggle-button`
(present only when `type="password"` **and** `password-toggle` is set), `start`, `end`,
`prefix` (alias of `start`), `suffix` (alias of `end`),
`clear-button` (non-empty clearable `text`/`search` inputs only, with a stable field height as it appears or disappears),
`hint`/`form-control-help-text` (compatibility names on the same hint node), `error`, and
`keypad`/`keypad-output`/`keypad-key` (`keypad-output` renders while `keypad-commit="staged"`). When the keypad code cannot be loaded,
`load-error` (the message) and `load-retry` (its button) take the place of the keypad.
In a constrained row the native field gives up its spare width first, so a short adornment such
as a measurement unit (`kWh`) stays whole beside a narrow value. While a `start` or `end` adornment
is shown the field keeps a four-character floor; only then do the adornments shrink: each is
capped at half the row, and genuinely long adornments ellipsize inside that allocation rather than
widening a narrow field. The floor holds against the fixed clear, password-toggle and stepper
actions too, so a row with an adornment that is narrower than those actions plus the floor
overflows rather than hiding the value. A row without adornments has no floor: its field still
yields entirely to those actions. A shrink-to-fit container still sizes the field to its native
intrinsic width. Label, hint, and error text wrap at unbroken boundaries. The
`Narrow RTL (320px)` story exercises both adornments with a clear action and localized long copy.

`--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described under [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker),
and the reference implementation every other labelled control in the library shares, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it. With no label text the part is hidden and
no glyph is painted.

**Themeable custom properties:** `--lr-input-padding-block`, `--lr-input-padding-inline`,
`--lr-input-font-size`, `--lr-form-control-height`, `--lr-input-control-min-height` — all have private defaults that follow
`size` (`2xs`…`xl`), while inherited or direct public values remain authoritative; the same pattern
`lr-select`'s `--lr-select-trigger-padding`/`--lr-select-font-size` use.
`--lr-input-font-family` (default `inherit`) sets only the native input's font family, leaving
the label and hint on the host font.
`--lr-input-control-height` pins an **exact** outer control-row height (both floors and caps it) —
for example to pixel-match an `<lr-select>` or `<lr-combobox>` in the same toolbar row. It is
undeclared by default, leaving `--lr-input-control-min-height` as a floor only and the row free to
grow. The text field and its buttons fill the row,
whatever makes it tall: an exact or minimum height, the size tier, or a tall adornment. A press anywhere
between its top and bottom edge counts. A parent that stretches the host does not make the row taller; set
one of the two height properties for that. `--lr-input-gap` (default `--lr-space-xs`, the gap inside `[part='input-wrapper']`) is
retunable without a `::part(input-wrapper)` rule and, unlike the properties above, does not
vary by `size` — the adornment gap a text field wants between an adornment and the caret is looser
than the icon-beside-label gap the ladder is tuned for. `--lr-input-radius` (default
`--lr-form-control-radius`, its corner radius) is retunable the same way but _does_ follow the tier:
the two tightest tiers take a smaller radius, since a 6px corner on a 20px-tall control reads as a
lozenge. `pill` changes its private default to `--lr-radius-pill`; an inherited or direct public
value still wins. `lr-number-input`/`lr-native-time-input` inherit both
unchanged. The separate segmented `lr-time-input` has its own `--lr-time-input-*` tokens and reads the
shared `--lr-form-control-*` ones.

`--lr-input-fill` (default `var(--lr-color-surface)`) is the control row's background and
`--lr-input-border-color` (default `var(--lr-color-border)`) its border color. `appearance` changes
their private fallback roles rather than the public hooks, and the documented defaults are
`appearance="outlined"`'s values. Ancestor theme wrappers therefore still win. Setting either
directly retunes the surface
without a `::part(input-wrapper)` rule and without leaving the `appearance` vocabulary behind.
`--lr-input-focus-border-color` independently retunes the focused row, and the shared field halo
`--lr-form-control-focus-shadow` (default `none`) adds a `box-shadow` layer while the row holds
focus — one name for every field-shaped control in the library, additive rather than a replacement
for the focused border. Built-in clear/password
actions and `lr-number-input` steppers share `--lr-input-action-color`,
`--lr-input-action-hover-color`, `--lr-input-action-active-color`, and
`--lr-input-action-active-bg`; all fall back to the previous text/surface semantic tokens.
`--lr-input-placeholder-color` colours the placeholder text and falls back to
`--lr-input-action-color`, so retinting the actions alone still retints the placeholder.
For `type="time"`, the browser-native picker indicator gains disabled-gated hover and focus-visible
affordances through `--lr-input-time-picker-hover-bg`, `--lr-input-time-picker-active-bg`,
`--lr-input-time-picker-focus-bg`, and `--lr-input-time-picker-focus-ring` (falling back to
brand-quiet/brand and the canonical focus-ring token).

### Shared form vocabulary — `size`, `appearance`, `pill`, and custom validity

Four things every form control in this family now spells the same way. They are documented here
because `lr-input` is where a reader meets all four at once; each component's own list restates only
what is specific to it.

- **`size` accepts both spellings of every tier.** The canonical ladder is
  `2xs`/`xs`/`s`/`m`/`l`/`xl`, and `small`/`medium`/`large` — Web Awesome's and Shoelace's names —
  are accepted as exact synonyms for `s`/`m`/`l`. `el.size` reads back the spelling supplied.
  One ladder drives `lr-button`, `lr-input`, `lr-select`, `lr-combobox`,
  `lr-date-input`, `lr-textarea`, `lr-checkbox`, `lr-radio`, `lr-switch` and `lr-slider`, so
  same-`size` controls line up in a toolbar row by construction. Retune a whole tier from one place
  with `--lr-theme-form-control-height-*` rather than per component. Set
  `--lr-theme-form-control-radius` on the same ancestor to give these controls one shared corner
  radius across every tier; without it, the compact `2xs`/`xs` tiers retain their smaller default
  radius.
- **`appearance` is the fill vocabulary and nothing else.** On the text and date fields
  (`lr-input`, `lr-textarea`, `lr-date-input`, `lr-time-input`, `lr-phone-input`)
  every value paints the same (`lr-otp-input` has no `plain` or `accent`, but a `contained` mode): `outlined` (surface fill and border), `filled-outlined` (raised fill
  and border), `filled` (raised fill, no border), `plain` (neither) and `accent` (a quiet brand tint
  with a brand border, so typed text keeps its contrast). Container treatment uses `frame` (`card`/`plain`).
  `lr-button` adds `quiet` and `link`. Text fields
  (`lr-input`, `lr-textarea`, and `lr-select`) default to `outlined`; `lr-button` defaults to `accent`.
- **`pill` rounds the control's ends.** Available on `lr-input`, `lr-number-input`, `lr-time-input`,
  `lr-textarea`, `lr-select`, `lr-combobox`, `lr-date-input`, `lr-phone-input`, `lr-token-input`,
  `lr-button` and `lr-radio-button`. In every case it does exactly one thing — re-assign that
  component's own `--lr-*-radius` knob to `--lr-radius-pill` — rather than declaring a radius on a
  part, so the knob stays the single corner-radius override point and a consumer's own value still
  wins over it.
- **`setCustomValidity(message)` and `resetValidity()` are on every form-associated value control
  here and on the form-associated `lr-button` submitter.** `lr-icon-button` is not form-associated.
  These methods handle a rejection no client-side constraint can express — a server-side
  "that email is already registered". A non-empty message raises `customError` and becomes
  `validationMessage`, so the control fails `checkValidity()`, blocks submission, and matches
  `:invalid`/`:state(invalid)`.
  `''` clears it and republishes the control's _own_ computed validity rather than forcing it valid:
  a required-and-empty field goes back to `valueMissing`. The message survives every intrinsic
  recomputation and a `form.reset()`, exactly like a native control; `setCustomValidity('')` or
  `resetValidity()` clears it. `resetValidity()` affects only that consumer layer and recomputes the
  current intrinsic constraints: it does not change `value`/`defaultValue`, make the control
  pristine again, or force an intrinsically invalid value valid. The message is used verbatim,
  never localized, because it is caller-supplied content.

### Enter-to-submit

Pressing Enter in a single-line text control submits the ancestor `<form>`, the implicit submission
a native `<input>` performs. The internal input lives in a shadow root and has no form owner of its
own, so the platform can never run it here; the component does, following the platform's own rules
rather than an approximation of them:

- The keystroke must be a **bare** Enter — any of Ctrl/Cmd/Alt/Shift held makes it an application
  shortcut (send-and-keep-open, insert-newline, open-in-new-tab), never a submission.
- An Enter **during IME composition** commits the highlighted candidate; submitting there would
  throw away the word being typed, so it is skipped.
- A keydown `defaultPrevented` during propagation stays vetoed, including by a bubbling listener on
  the host or an ancestor. Submission runs after those listeners have handled the keystroke.
- The **submitter is resolved, not skipped**: the form's default button is the first submit
  control the form owns, in tree order, so its `name`/`value` entry and its
  `formaction`/`formmethod`/`formnovalidate` overrides all reach the submission. An `<input type="image">` counts too, also one that names the
  form in its `form` attribute, although `form.elements` leaves it out. A native button
  goes through `form.requestSubmit(submitter)`; an `<lr-button type="submit">` is a form-associated
  custom element, which `requestSubmit()` rejects with a `TypeError`, so it is activated through its
  own `click()` — the same path a real click takes.
- A **disabled default button blocks** implicit submission: when the first submit control is
  disabled (directly or by a `<fieldset disabled>`), Enter submits nothing, never a later submit
  button and never the form without a submitter, matching the platform.
- A form with **no** submit button submits implicitly only when it holds at most one field that
  blocks implicit submission, matching the platform.
- It runs through `requestSubmit()`, never `submit()`, so the `submit` event fires and interactive
  constraint validation blocks an invalid form exactly as a real submit button would. Each control
  also gates on its own `disabled`/`readonly` first.

**Deliberately not wired everywhere.** Enter means something else in several controls, and implicit
submission must never shadow it: `lr-textarea` and `lr-code-editor` insert a newline, which is the
whole point of a multi-line surface; `lr-select`'s `role="combobox"` trigger opens the listbox (and
then commits the active option), per the ARIA pattern; and `lr-date-picker` selects the focused day
in the calendar grid. The controls that _do_ wire it are `lr-input` (and its `lr-number-input`/
`lr-native-time-input` shared implementations), the separate segmented `lr-time-input`, `lr-combobox`,
`lr-date-input`, `lr-phone-input`, `lr-token-input` and `lr-otp-input`.

### Exact-height hatches — the one rule that applies to all of them

Several controls expose the same pair: a per-`size` `*-min-height` **floor**, and an exact
`*-height` **cap**. The family is `--lr-input-control-height`, `--lr-select-trigger-height`,
`--lr-combobox-trigger-height`, `--lr-date-input-control-height`, `--lr-button-height`,
`--lr-known-date-field-height`, and `--lr-chip-height`. Every one of them behaves identically:

- **Each is undeclared by default.** The component reads it only through two `var()` fallbacks —
  `min-block-size: var(--lr-x-height, var(--lr-x-min-height))` and
  `block-size: var(--lr-x-height, auto)` — so leaving it unset is what makes the per-tier floor
  and the content-driven height work at all.
- **Setting one to `auto` is not the same as leaving it unset.** `auto` is a perfectly valid
  _declared_ value, and a declared value wins over the `var()` fallback arm — so `auto` silently
  turns the per-tier `*-min-height` floor into dead code, and nothing anywhere reports it. To
  return a control to default behavior, **remove** the declaration; never neutralize it with
  `auto`.
- Because the component itself never declares them, each can be set inline on the element, from an
  ancestor, or from an outer-tree rule (`lr-input { --lr-input-control-height: 44px }`) — no
  `::part()` rule needed.
- **A dead declaration is invisible in source.** There is no way to tell a live `--lr-*`
  declaration from a shadowed or defeated one without rendering: a test asserting on stylesheet
  text passes either way. Assert the rendered `min-block-size`/`block-size` via
  `getComputedStyle` on the real element instead of reading the custom property back.

**Optional peer deps:** none.

```html
<lr-input type="password" label="Password" password-toggle></lr-input>
<lr-input type="email" label="Email" required></lr-input>
<lr-input size="s" placeholder="Compact"></lr-input>
<lr-input appearance="plain" pill placeholder="Pill, no chrome"></lr-input>
<lr-input
  type="number"
  min="0"
  max="10"
  step="0.5"
  without-spin-buttons
  label="Weight"
></lr-input>
<lr-input type="search" clearable value="workflow" aria-label="Search"
  ><span slot="start">⌕</span></lr-input
>
<lr-input type="time" label="Reminder" id="reminder"></lr-input>
<button type="button" id="open-picker">Pick a time</button>
<script type="module">
  import "@aceshooting/lyra-ui/components/lr-input.js";
  const time = document.getElementById("reminder");
  // showPicker() needs user activation, so drive it from a real click.
  document
    .getElementById("open-picker")
    .addEventListener("click", () => time.showPicker());
</script>
```

`password-toggle`, `pill` and `without-spin-buttons` all default to `false`, so the plain
attribute form is enough to turn each on. `autofocus` is likewise `false`-defaulting — none of
these four needs the property form to be reset.

**A new-password field.** Set `autocomplete` explicitly: use `new-password` for set/change/reset
flows and `current-password` for login. A confirmation pair can use `match`:

```html
<lr-input
  type="password"
  id="new-password"
  label="New password"
  password-toggle
  autocomplete="new-password"
  minlength="12"
  required
></lr-input>
<lr-input
  type="password"
  label="Confirm password"
  password-toggle
  autocomplete="new-password"
  match="new-password"
  required
></lr-input>
```

Set `autocomplete="new-password"` on both fields in the pair; there is no purpose-derived default.
`match` makes the second field fail with a localized `customError` while its value differs from the
first field's, referenced here by id.

**Known gotchas:**

- `type="email"`/`type="number"` delegate constraint validation to the internal native `<input>`'s
  own browser-computed `validity` (format/range/step), bridged into this element's own
  `ElementInternals` — not a second hand-rolled regex check. The same bridge carries
  `minlength`/`maxlength`/`pattern`, so `validity` reports the full native set: `valueMissing`,
  `typeMismatch`, `rangeUnderflow`, `rangeOverflow`, `stepMismatch`, `tooShort`, `tooLong`,
  `patternMismatch`, and `badInput`.
- **`tooShort`/`tooLong` also fire for a value assigned from script.** The native flags are raised
  only for a value the _user_ edited, so the component recomputes both from its own `value` and ORs
  them in; `el.value = <over-length>` reports `tooLong` rather than silently submitting. Lengths
  count UTF-16 code units, matching the native control (one emoji counts as two). `patternMismatch`
  needs no such handling — the platform applies `pattern` to script-assigned values already.
- **Validation messages use the field’s Lyra locale.** `valueMissing` uses `fieldRequired`.
  If several constraints fail, `validationMessage` reports the first applicable message below
  after the required check. The other failures remain available on `validity`.
  - Email and URL syntax use `inputEmailMismatch` and `inputUrlMismatch`.
  - Length uses `inputTooShort` with `{min}` or `inputTooLong` with `{max}`.
  - Bounds use `inputMinimum` with `{min}` or `inputMaximum` with `{max}`. Numbers and date/time
    bounds follow the effective locale. Local clock times retain their wall-clock values.
    For a time range spanning midnight, `timeInputRangeMessage` gives both limits.
  - Step uses `inputStepMismatch` with `{step}`, including units for dates and times.
  - Pattern uses `inputPatternHint` with `{title}` when the field has a nonblank `title`,
    otherwise `inputPatternMismatch`. Describe the expected format in the page language.
  - Unrecognized input uses `valueInvalid`. A failed declarative `match` uses `matchMismatch`
    and sets `customError` once the other constraints pass.

  Override individual keys with `.strings`. Blank constraint messages fall back to
  `valueInvalid` because the browser requires a nonempty validation message.
  A nonempty `setCustomValidity()` message takes
  precedence and is returned verbatim. To display the message inline, assign it to
  `errorText` after validation. The field leaves your inline text unchanged when constraints
  or language change.
- An empty value is never `tooShort` and never a `patternMismatch` — both native constraints skip
  the empty string, and `required` is what rejects it.
- `password-toggle` and its CSS part render only for `type="password"` with the opt-in attribute.
  Native number spinners remain visible unless `without-spin-buttons` is set; `lr-number-input`
  defaults to its own stepper pair.
- `showPicker()` can return without opening a picker. `stepUp()`/`stepDown()` emit no `input` or
  `change`; downstream observers needing those events should use a user affordance or emit them.
- A `match` id resolves in this element's own root. Use a direct element reference
  (`confirm.match = passwordEl`) across shadow roots. An unresolved id makes the constraint inert.

**Additional API surface:**

- `click()` — Activates the internal input.

Further custom properties:

- `--lr-input-text-align` (default `inherit`): Overrides `text-align` on `[part="input"]`, including
  auto-directed text fields.
- `--lr-keypad-key-min-size` (default `var(--lr-icon-button-size)`): Minimum inline and block size
  for each `[part="keypad-key"]` button.
- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.
- `--lr-form-control-transition` (default `none`): Opt-in `transition` for the control row's
  border, fill and focus halo (for example `border-color 150ms, box-shadow 150ms`); reduced motion
  (the operating-system setting or a `data-lr-motion="reduce"` scope) always disables it. `lr-number-input`, `lr-native-time-input` and `lr-recurrence-input` share it.
