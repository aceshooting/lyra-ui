### `lr-date-input`

`labelPlacement: 'top' | 'start' = 'top'` (attribute `label-placement`, reflected) puts the label in
an inline-start column, sized by `--lr-form-control-label-inline-size` (default `30%`) and
`--lr-form-control-label-gap` (default `var(--lr-space-m)`), returning above the field below
`--lr-form-control-label-collapse-inline-size` (default `var(--lr-size-20rem)`); see [Label beside the field](../shared/forms-and-accessibility.md#label-beside-the-field-label-placement). Under a coarse pointer the editable text is floored at
`--lr-form-control-touch-font-size-min` (default `16px`; `0px` opts out) so mobile Safari does not
zoom on focus; see [Touch font floor](../shared/forms-and-accessibility.md#touch-font-floor).

`labelDisplay: 'visible' | 'hidden' = 'visible'` (attribute `label-display`) — `'hidden'` removes the label visually while it stays the accessible name; hint and error are unaffected (see "Hiding the label visually: `label-display`" in the shared forms notes).

Text field + calendar popover, **form-associated** via the shared `FormAssociated` mixin (`name`,
`value`, `disabled`, `required` all inherited).

**Properties (54):**

- `appearance: 'accent' | 'filled' | 'outlined' | 'filled-outlined' | 'plain' = 'outlined'`
  (reflected) — the library's shared field-surface vocabulary, matching `lr-select`'s trigger and
  `lr-combobox`'s own `appearance`. `outlined` (the default) is a bordered surface; `filled` swaps
  the border for a raised fill; `filled-outlined` keeps both; `plain` drops both; `accent` paints
  a quiet brand tint with a brand border, so the typed date keeps its normal contrast. Every text
  and date field shares this table.
  An unsupported value,
  including a raw attribute/property write outside this type, clamps to the `'outlined'` default
- `appliedPreset: LyraDateRangePreset | undefined` (read-only) — the `presets` entry
  whose button produced the current `value`, or `undefined` when the value was picked on the
  calendar, typed into the field, cleared, reset, or replaced by other code. Read it inside your own `change`/`input`
  handler; it is updated before those events are relayed, so a handler observes the preset that
  caused the very commit it is handling, and it is `undefined` while the popover has never been
  opened. Mirrors the nested `lr-date-picker`'s identically-named property across this component's
  shadow boundary, which is where the readback is actually needed: the compact
  text-field-plus-popover shape is the one a dashboard filter uses, the nested picker instance is
  unreachable from outside (a CSS part cannot yield it), and the fact is not recoverable from
  `value` — re-deriving it by string-matching is the mapping table `presets` exists to delete and is
  ambiguous anyway. A property rather than an event detail because `input`/`change` here are
  **native** events that cannot carry one
- `assumeInteractionOn: string[] = ['input']` (JS only) — events that mark the field as
  user-interacted, alongside leaving the field, a clear and a reported validation failure. That
  one flag drives `aria-invalid`, `data-invalid` and `:state(user-valid)`/`:state(user-invalid)`, so
  `[]` stops typing from counting anywhere. Only the array's own string entries are read (the
  first 64).
- `autocomplete: string = ''`
- `dayContent?: LyraDatePickerDayContent` (JS only)
- `dateFormat: LyraDateInputFormat = 'auto'` (attribute `date-format`) controls the text field's
  date order and separators. Choose `DD/MM/YYYY`, `MM/DD/YYYY`, or `YYYY-MM-DD`. For example,
  `<lr-date-input locale="fr" date-format="MM/DD/YYYY" value="2024-06-03">` displays
  `06/03/2024`. Entry follows the selected order, with locale digits or ASCII. Slash formats also
  accept single-digit days and months. Strict ISO dates and ISO ranges remain valid input. A range
  displays both dates in full, separated by an en dash. An empty field shows the selected format
  unless a nonempty `placeholder` supplies other guidance. Calendar controls follow the language.
  The host value, events and form submission carry ISO dates. Removing the attribute, setting
  `auto`, or supplying an unsupported value restores locale formatting.
- `defaultValue: string = ''` (reset value; reflected through the `value` content attribute)
- `disabled: boolean = false`
- `disabledDates: string | string[] | Date[] = ''` and `disabledDaysOfWeek: string = ''` (parsed
  as on `lr-date-picker`)
- `disableFuture: boolean = false` and `disablePast: boolean = false` (reflected)
- `distance: number = 0` (reflected; finite offset from the anchor)
- `firstDayOfWeek: LyraDateInputFirstDayOfWeek = 'auto'` (reflected)
- `form: HTMLFormElement | null` (JS-only FACE owner)
- `granularity: LyraDatePickerGranularity = 'day'` — select one day, a whole week, a month
  (`YYYY-MM`) or a year (`YYYY`). Week granularity submits a day range; month and year select one
  period in either `mode`. Changing it keeps the selected period: a month or year becomes its first
  day (or first month), a day becomes its week, month or year, and a range keeps its first day. A
  week selected in `mode="single"` becomes its first day when `granularity` returns to `day`
- `hint: string = ''`
- `isDateDisabled?: (date: Date) => boolean` (JS only)
- `label: string = ''`
- `max: string = ''` and `min: string = ''` (reflected ISO bounds)
- `maxRange: number = 0` and `minRange: number = 0` (reflected; positive values include both
  endpoints; day ranges only, like the nested picker)
- `mode: 'single'|'range' = 'single'` (reflected)
- `months: 1|2 = 1` (reflected; finite values are truncated and clamped)
- `name: string = ''` (reflected)
- `open: boolean = false` (reflected)
- `pageBy: 'months'|'single' = 'months'` (reflected)
- `pill: boolean = false` (reflected)
- `placement: LyraDateInputPlacement = 'bottom-start'` (reflected; all 12 side/alignment
  placements are accepted; `left*`/`right*` are logical and swap under RTL, as in `lr-time-input`)
- `presets: LyraDateRangePreset[] = []` (JS only) — forwarded verbatim to the nested
  `lr-date-picker`, whose own `presets` documents the semantics (range mode only, open bounds
  resolving to `min`/`max`, unset renders nothing). Forwarded rather than reimplemented because the
  picker lives in this component's shadow root, so a consumer has no route to it. The row's parts
  are re-exported as `presets`/`preset-button`, and `appliedPreset` above reports which entry
  produced the current value
- `presetsPlacement: LyraDatePickerPresetsPlacement = 'top'` (attribute `presets-placement`) —
  places the nested range calendar's preset list above the calendar (`top`) or at its inline
  start (`start`), which widens the popup to fit both only while at least one preset can render
- `allowOpenBounds: boolean = false` (attribute `allow-open-bounds`, reflected) — forwarded to
  the nested `lr-date-picker`, enabling open-bound quick-range presets (`''`, `YYYY-MM-DD/`, or
  `/YYYY-MM-DD`) when `min`/`max` are unset (per-preset `openBounds: true` also opts in)
- `presetCommit: LyraDatePickerPresetCommit = 'immediate'` (`'immediate'|'staged'`; attribute
  `preset-commit`, reflected) — forwarded to the nested `lr-date-picker`; `'immediate'` (default)
  commits presets and closes the popup in one click, while `'staged'` emits `input` without closing
- `readonly: boolean = false` and `required: boolean = false` (reflected)
- `size: LyraSize = 'm'` (reflected; `2xs`–`xl` and aliases)
- `timeZone: string = ''` (attribute `time-zone`) — IANA reporting zone for the instant
  accessors, today and preset anchors; empty uses the browser zone
- `today: string = ''` (reflected ISO override)
- `topLayer: boolean = false` (`top-layer`, reflected) — shows the open calendar popover in the
  browser top layer where the native Popover API exists, so it paints above a sibling stacked over
  a fixed/sticky, `z-index`ed header the field sits in. The popover is then placed `fixed`; no DOM
  node moves, and anchoring, RTL, focus, Escape and transitions are unchanged. It leaves the top
  layer once it settles closed; changes apply live while open. Same contract as `lr-popover`'s
  `top-layer`; without Popover API support it keeps its ordinary `z-index`.
- `validationTarget: HTMLElement | undefined` (JS only) — writable native-validity focus anchor.
  It defaults to the internal input after first render; assign another element to override it, or
  assign `undefined` to restore the internal input
- `validators: LyraDateInputValidator[] = []` (JS only) — each entry may be a
  `(value, input) => void | boolean | string | ValidityStateFlags` function, an object with
  `validate(value, input)` returning that same result vocabulary, or a Web Awesome-compatible
  object with `checkValidity(input)`. The mapped object returns
  `{ isValid, message, invalidKeys }`, where `invalidKeys` names `ValidityState` flags; it may also
  expose `observedAttributes` and a string or callback `message`. Changing any listed host
  attribute automatically runs validity again. `isValid: true` passes. Otherwise the listed flags
  are set (`customError` is used when the list is empty) and the returned message wins over the
  validator-level fallback.
- `value: string = ''` (JS property)
- `valueAsDate: Date | null` and `valueAsRange: { from: Date|null; to: Date|null }` (JS-only
  accessors). Set `time-zone="America/New_York"` to read instants in a reporting zone. The range
  starts at the first instant of the start day and ends at the final millisecond of the end day.
  A skipped day or unsupported zone yields a null endpoint. Setters read the instant's calendar
  date in that zone. With no zone, both endpoints retain browser-local midnight. A written endpoint
  outside years 0000–9999 is dropped (a valid start alone becomes a pending range; an invalid start
  clears), and a range object whose fields throw clears the value.
- `valueAsLocalDate: Date | null` / `valueAsUTCDate: Date | null` (JS-only) — the
  single-mode value at browser-local midnight or at UTC midnight (the native
  reading); setters read the given Date's local or UTC calendar fields, `null`/invalid clears, and
  both are silent. The same two names exist on `lr-input`, `lr-time-input`, `lr-date-input` and
  `lr-date-picker`, so code that moves values between them can pick one convention explicitly
- `weekdayFormat: 'narrow'|'short'|'long' = 'short'` (reflected)
- `withClear: boolean = false` (attribute `with-clear`, reflected), `withHint: boolean = false`, and `withLabel: boolean = false`
- `clearable: boolean = false` — synced non-reflected Shoelace alias of `withClear`; either one renders the clear action
- `withOutsideDays: boolean = false` and `withWeekNumbers: boolean = false` (reflected)

Lyra retains additive native-wrapper and form-chrome properties: `placeholder`, `locale`,
`errorText`, `accessibleLabel` (attribute `aria-label`), `clearLabel`, `openLabel`, `dialogLabel`,
`spellcheck`, `autocapitalize`, boolean `autocorrect` (the string `autoCorrect` is removed; attribute `autocorrect="on|off"`),
`inputMode: string = ''` (attribute `inputmode`, lowercase `inputmode` property alias),
`enterKeyHint: string = ''` (attribute `enterkeyhint`, lowercase `enterkeyhint` property alias), the host `name`, which is also
forwarded to the internal text input (as it is on `lr-otp-input`), and the reflected
`customError: string | null` (attribute `custom-error`). `withLabel` and `withHint` are SSR hints:
they force those slot wrappers into the first render so server output and hydration have the same
structure even before assigned-slot state is observable. The shared Lyra FACE contract also
reflects `disabled` and accepts a `form` content-attribute owner ID in addition to the
element-valued `form` IDL.

**Methods:** `blur()`, `clear()`, `focus(options?)`,
`formStateRestoreCallback(state)`, `hide()`, `resetValidity()`, `setCustomValidity(message)`, and
`show()`. The shared form contract additionally exposes `getForm()`, `checkValidity()`, and
`reportValidity()`; Lyra's native wrapper also exposes `click()`. `show()` and `hide()` return promises that settle after their corresponding transition;
they do nothing when already settled, and respect cancellation of their request event. `clear()`
is a no-op while blank, disabled, or readonly; otherwise it emits `input`, `lr-input`, `change`, `lr-change`, then
`lr-clear`. The clear button runs the same sequence and then
returns focus to the text field; `clear()` itself leaves focus where it is. Lyra also retains native-wrapper `select()`, `setSelectionRange()`, and `setRangeText()`.
The nested calendar (`::part(date-picker)`) is rendered only while the popup is open or closing,
so a page of closed date inputs carries no hidden calendars; each opening starts from the value's
month.
The text input is itself the popup-opening combobox owner: it exposes `role="combobox"`,
`aria-haspopup="dialog"`, and explicit `aria-controls`/`aria-expanded` alongside the expand button.
Host focus/click/show/clear calls are synchronous no-ops as soon as direct or fieldset disablement
starts, including before Lit has updated the inner native controls.

**Getters:** `input: HTMLInputElement | undefined` — the internal native `<input>`, for direct DOM
access.

**Selection properties:** `selectionStart`, `selectionEnd`, and `selectionDirection` mirror the
internal native date input.

**Events:** `input` is an `InputEvent`, `change` is an `Event`, and their typed aliases
`lr-input` and `lr-change` carry `{ value, previousValue }` in ISO form. During an uncommitted text edit both refer to the committed date. `focus`/`blur` are
`FocusEvent`s preserving `relatedTarget`; each is dispatched exactly once from the host and is
bubbling, composed, and non-cancelable. `show()` and `hide()` emit cancelable `lr-show`/`lr-hide` requests. Assigning `open` or changing the attribute commits the state directly without request or after-events.
`lr-after-show`/`lr-after-hide` are non-cancelable and fire after rendering and popup animations
settle. A close forced by disabling `lr-date-input` (directly or through a `<fieldset>`) or making
it `readonly` still emits `lr-hide`, but non-cancelable, so a listener cannot hold the calendar open
over a control that can no longer be used. An opening that `lr-show` announced also reports a
non-cancelable `lr-hide` when the field is removed, without `lr-after-hide`. `lr-clear` is non-cancelable. `lr-invalid` **is**
cancelable: `preventDefault()` on it suppresses the browser's native validation bubble and
`reportValidity()`'s focus/scroll of this control, without making the control valid — see [The
validity alias is cancelable in 8.0.0](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-validity-alias-is-cancelable-in-800).

An outside press closes the calendar through the overlay stack: a press inside a higher stacked
surface (a dialog, a popover, another field's open popup) closes that surface first and leaves this
calendar open. A disabled or readonly field leaves Alt+ArrowDown to the platform and ignores the
nested calendar's commits, and never reports `aria-invalid="true"` from its own validity.

**Slots (10):** `clear-icon`, dynamic `day-YYYY-MM-DD`, `end`, `expand-icon`, `footer`, `hint`,
`label`, `next-icon`, `previous-icon`, and `start`. Lyra additionally retains `error`, which
overrides `errorText`.

The editable input shrinks first in a constrained row. While a `start` or `end` adornment is shown
it keeps a four-character floor, so a short adornment keeps its content width; without one it
yields entirely to the clear and calendar actions. Adornments are sized to their content, each
capped at 40%, and ellipsize unbroken content. Clear and calendar actions retain their fixed
target, so a row with an adornment that is narrower than those actions plus the floor overflows
rather than collapsing the field.

**Custom states:** `blank`, `disabled`, `open`, and `range`; the shared form-associated mixin also
exposes its validity states. The host carries `data-invalid` while it is invalid after interaction,
the attribute every Lyra field publishes next to `:state(user-invalid)`.

**CSS parts (24):** `clear-button`, `date-input`, `date-picker`, `presets` and `preset-button`
(forwarded from the nested `lr-date-picker` via `exportparts`, so the quick-range row is styleable
from outside), `end`, `expand-button`,
`expand-icon`, `form-control`, `form-control-input`, `form-control-label`, `hint`, `input`,
`input-wrapper`, `popup`, `range-separator`, `segment`, `segment-literal`, `start`, permanent
compatibility name `base` (a nested wrapper inside `date-input`), and permanent compatibility name
`label` (the inner label-content wrapper inside `form-control-label`). Lyra additionally retains
`error`, and `load-error` with its `load-retry` button, shown in the popup when the calendar code
cannot be loaded. The following nested `lr-date-picker` parts are also forwarded under a
`date-picker__` prefix, the names Web Awesome's date input exports, and exist only while the calendar
is rendered. Other picker parts, such as `nav`, `week`, `month-select` and `year-select`, are not
forwarded:
`date-picker__date-picker`, `date-picker__day`, `date-picker__day-disabled`,
`date-picker__day-label`, `date-picker__day-outside`, `date-picker__day-placeholder`,
`date-picker__day-range-end`, `date-picker__day-range-inner`, `date-picker__day-range-preview`,
`date-picker__day-range-start`, `date-picker__day-selected`, `date-picker__day-today`,
`date-picker__day-weekend`, `date-picker__footer`, `date-picker__grid`, `date-picker__header`,
`date-picker__load-error`, `date-picker__load-retry`,
`date-picker__month`, `date-picker__month-label`, `date-picker__months`, `date-picker__next`,
`date-picker__previous`, `date-picker__title`, `date-picker__view-cell`, `date-picker__view-grid`,
`date-picker__view-item`, `date-picker__view-item-disabled`, `date-picker__view-item-selected`,
`date-picker__view-item-today`, `date-picker__view-row`, `date-picker__weekday`,
`date-picker__weekdays`, `date-picker__weeknumber`, `date-picker__weeknumbers`
(`::part(date-picker__day-selected)`). `date-picker__date-picker` is the picker's own root, the
replacement for Web Awesome's deprecated `date-picker__base`.

On `lr-date-input`, `--lr-form-control-invalid-border-color` (default `var(--lr-color-danger)`) themes the resting border while the field matches `:state(user-invalid)`; a component-specific invalid border, where one exists, overrides it.

**Form value and validation:** a complete range submits `YYYY-MM-DD/YYYY-MM-DD`. A first range
endpoint remains visible in `value` but contributes the empty string to `FormData` until the second
endpoint is selected. `min`/`max`, past/future limits, disabled dates/weekdays, the predicate,
range length, `required`, and configured validators all feed FACE validity. Reset and state restore
use the same normalization path as direct property writes.

**The required marker.** `required` with a non-empty `label` paints the library's shared marker on
`[part="form-control-label"]` — the one `::after` rule described in [The required-field marker](https://github.com/aceshooting/lyra-ui/blob/main/packages/lyra-ui/llms/forms/forms-foundations.md#the-required-field-marker), not a copy of it, so
`--lr-form-control-required-content`, `--lr-form-control-required-color` and
`--lr-form-control-required-offset` retune or suppress it here exactly as they do on `lr-input`.
With no label text the part is hidden and no glyph is painted.

**Themeable custom properties:** `--lr-date-input-padding-block` (default
`--lr-form-control-padding-block`) pads the native text input; `--lr-date-input-padding-inline`
(default `--lr-form-control-padding-inline`) pads the row. `--lr-date-input-font-size` defaults to
`--lr-form-control-font-size`. The row floor `--lr-date-input-control-min-height` defaults to
`--lr-form-control-height`. All four defaults follow the shared size ladder, including
`small`/`medium`/`large` aliases and inherited `--lr-theme-form-control-height-*` overrides.
Inherited or direct public values win. `pill` changes the private radius default to
`--lr-radius-pill`; a public `--lr-date-input-radius` still wins. `--lr-date-input-color`
(default `inherit`) recolors the row's own text. Every appearance keeps that inherited default:
`appearance="accent"` paints the quiet `--lr-color-brand-quiet` tint, on which the typed date
keeps its normal contrast.

Calendar and clear actions fit inside the selected row height while retaining at least 24×24
CSS-pixel targets. At the default root size, rows measure 32/36/40/56px for s/m/l/xl; 2xs and xs
grow to 26px to accommodate the 24px action plus the row borders. Custom content or font metrics
can grow an unconstrained row. A theme setting the small tier to 36px produces a 36px date row.
`--lr-date-input-control-height` remains undeclared by default and pins an exact row height when
set. If it forces a row below its target size, the action overflows instead of shrinking.

The mapped `--show-duration` and `--hide-duration` hooks independently retime the popup's enter
and exit transitions; both take a time and default to `var(--lr-duration-fast)`. A closing popup
ignores presses while its exit plays. Clear and calendar action
resting colour is `--lr-date-input-action-color` (default `var(--lr-color-text-quiet)`); their
state hooks are `--lr-date-input-action-hover-color`, `--lr-date-input-action-hover-bg`, and
`--lr-date-input-action-hover-radius` (defaults: text, transparent, and the input radius), plus
`--lr-date-input-action-active-color`, `--lr-date-input-action-active-bg`, and
`--lr-date-input-action-active-radius` for the pressed state. They inherit from theme ancestors;
direct values on `lr-date-input` win without retuning library-wide tokens.

The calendar popup uses the shared floating-surface hooks: `--lr-overlay-surface` (default
`var(--lr-color-surface-container-high)`), `--lr-overlay-border` (default
`var(--lr-color-border)`) and `--lr-overlay-radius` (default `var(--lr-radius-container)`).
Set them on the control or an ancestor to retune the calendar popup without changing the input
row. Its default border retains the form control's boundary contrast.

`--lr-positioning-strategy` — the calendar popup reads this same cascading
`absolute`/`fixed` override documented on `<lr-popover>` when it is (re)positioned, falling back to
its own `fixed` default when nothing is set. There is no per-instance `positioning-strategy`
property on `<lr-date-input>`; set the custom property on `:root`, a theme, or one clipping
ancestor to change every unset date input beneath it.

**Optional peer deps:** none.

```html
<lr-date-input
  id="di"
  label="Start date"
  with-clear
  name="start"
></lr-date-input>
<script type="module">
  const di = document.getElementById("di");
  di.value = "2026-07-10";
  di.addEventListener("change", () => console.log(di.value)); // ISO string
</script>
```

`calendar-core.ts` exports the pure date math both components share (**internal — not re-exported
from the package root**, but worth knowing when reasoning about behavior): `parseISO`, `formatISO`,
`isSameDay`, `addMonths`, `addMonthsClampingDay(date, n)` (like `addMonths` but clamps the result to
the target month's last day instead of overflowing into the month after — e.g. Jan 31 + 1 month
lands on Feb 28/29, not Mar 3; backs `lr-date-picker`'s PageUp/PageDown), `clampDate`,
`monthMatrix(year, month, firstDayOfWeek)`, `weekdayLabels(firstDayOfWeek, format, locale)`,
`monthTitle(year, month, locale)`, `resolveFirstDayOfWeek(value, locale?)`,
`normalizeCalendarMode(value)`, `normalizeCalendarMonths(value)`, `normalizeWeekdayFormat(value)`,
and `dateTimeFormat(locale, options)`.

**Known gotchas:**

- `first-day-of-week="auto"` now derives from `locale` when the runtime's `Intl.Locale` exposes
  week-info (`weekInfo`/`getWeekInfo()`, still shifting between engines) — `resolveFirstDayOfWeek()`
  only hardcodes Sunday as the fallback when that isn't available or `locale` is unset. A
  French/German-locale user with a supporting runtime now gets the Monday-first grid their OS would
  show; on an older runtime it still falls back to Sunday-first silently. **If you need a guaranteed
  locale-correct week start regardless of runtime**, pass an explicit
  `first-day-of-week="mon"` (accepted values: `sun`/`mon`/`tue`/`wed`/`thu`/`fri`/`sat`).
- Runtime attribute/property inputs are normalized before calendar math or `Intl` formatting:
  unsupported modes and weekday formats use their documented defaults, month counts cannot exceed
  the two-grid API, malformed locale tags use the platform locale, and invalid `Date` objects do
  not replace the current view.
- (date-input only) — opening the calendar does not move focus into it: `Alt+ArrowDown` leaves focus
  on the text input, and the expand button keeps focus when clicked. The focused opener is
  remembered. Escape and a finalized calendar selection close the popup and return focus to that
  same connected element; a direct `.open = false` also restores it when focus would otherwise
  remain inside the now-hidden popup. Outside-pointer dismissal deliberately leaves focus at the
  clicked target.
- (date-input only) — typing an unparseable string and blurring/committing sets `badInput` via
  `internals.setValidity()` and reverts the displayed text to the last valid commit. The visible
  `<input part="input">` mirrors `required` through native `required`/`aria-required` and exposes
  touched outer validity through `aria-invalid`; this includes required, bad-input, and range
  failures owned by the form-associated host. A host `aria-label` is reactively forwarded to the
  input, including later changes/removal, and takes precedence over the component's
  label/placeholder fallback. Native validation attempts reveal `aria-invalid`; `form.reset()`
  clears that touched presentation. A parseable typed date outside an active bound is committed
  instead and reports the precise `rangeUnderflow`/`rangeOverflow` state.
- (date-input only) — declarative, IDL, reset, and restored values are sanitized to exact ISO dates:
  calendar-invalid or malformed strings become `''` (and therefore `valueMissing` when required),
  while valid dates outside `min`/`max` or `disable-past`/`disable-future` remain submitted and expose
  `rangeUnderflow`/`rangeOverflow`. Changes to these constraints, `mode`, and `readonly` recompute
  validity synchronously; range mode validates both endpoints.
- The grid keyboard pattern (Arrow/PageUp/PageDown/Home/End navigation with correct focus
  sequencing) is implemented correctly and safe to rely on, as is the selected/range-day text color
  (`--lr-date-picker-selected-color`, defaulting to `--lr-color-on-brand`, not a hardcoded literal).
  Override selected background and foreground together to preserve contrast.

**Additional API surface:**

- `--lr-date-picker-month-gap` — Gap between visible months. Default: `var(--lr-space-l)`.
- `--lr-date-picker-header-gap` — Month-header child gap. Default: `var(--lr-space-s)`.
- `--lr-date-picker-radius` — Calendar and control corner radius. Default: `var(--lr-radius)`.
- `--lr-date-picker-nav-hover-bg` — Hover background of the previous/next month-navigation buttons.
  Default: `var(--lr-color-brand-quiet)`. An inline `var()` fallback rather than a `:host`
  declaration, and the rule wraps its selector in `:where()` so a consumer's own
  `::part(previous):hover` still wins without `!important`.
- `--lr-date-picker-nav-active-bg` — Pressed navigation background; defaults to the hover color
  mixed by `--lr-color-mix-active`.
- `--lr-date-picker-preset-hover-bg`, `--lr-date-picker-preset-pressed-bg`, and
  `--lr-date-picker-preset-selected-bg` — hover, pressed, and currently-selected paint for a
  `presets` quick-range button. Defaults are `var(--lr-color-brand-quiet)`, that hover colour mixed
  by `--lr-color-mix-active`, and `var(--lr-color-brand)` respectively. Across `<lr-date-picker>`
  and `<lr-time-range>`, `preset-selected-*` is the applied preset, `preset-pressed-*` the press, and
  `preset-hover-*` the hover.
- `--lr-date-picker-preset-selected-border-color` (default `var(--lr-color-brand)`) and
  `--lr-date-picker-preset-selected-color` (default `var(--lr-color-on-brand)`) independently
  theme a selected preset's border and foreground; the selected background token controls only its
  background.
- `--lr-date-picker-preset-hover-border-color` (default `var(--lr-color-brand)`),
  `--lr-date-picker-preset-pressed-border-color` (default an active-state mix of
  `var(--lr-color-brand)`) and `--lr-date-picker-preset-selected-border-color` (default
  `var(--lr-color-brand)`) — the border color of
  a hovered, pressed and selected quick-range button.
- `--lr-date-picker-title-hover-color`, `--lr-date-picker-title-active-color`,
  `--lr-date-picker-title-active-bg`, and `--lr-date-picker-title-active-radius` — Month-title
  hover/press paint and pressed shape; defaults to brand, brand, brand-quiet, and
  `var(--lr-date-picker-radius)` respectively.
- `--lr-date-picker-day-hover-bg` and `--lr-date-picker-day-active-bg` — Day hover/press
  backgrounds; the pressed default mixes the hover hook by `--lr-color-mix-active`.
- `--lr-date-picker-day-outside-color`, `--lr-date-picker-today-outline`,
  `--lr-date-picker-disabled-color`, and `--lr-date-picker-disabled-opacity` — adjacent-month,
  today, and disabled-day paint; defaults preserve the quiet-text, brand, and shared disabled
  tokens.
- `--lr-date-picker-range-bg`, `--lr-date-picker-range-preview-bg`, and
  `--lr-date-picker-range-color` — range-interior, pending-preview, and adjacent-month range text
  paint. The preview defaults to the range background hook.
- `--lr-date-picker-selected-bg` and `--lr-date-picker-selected-color` — selected day and range
  endpoint paint; defaults to brand/on-brand.
- `--lr-date-picker-view-hover-bg`, `--lr-date-picker-view-active-bg`,
  `--lr-date-picker-view-selected-bg`, `--lr-date-picker-view-selected-color`,
  `--lr-date-picker-view-today-outline`, and `--lr-date-picker-view-disabled-opacity` — the
  corresponding month/year/decade selection-view states, independently themeable from day cells.
- `--lr-date-input-placeholder-color` — Placeholder text color. Default: `var(--lr-color-text-quiet)`.
- `--lr-date-input-gap` — Gap between input-row children. Default: `var(--lr-space-xs)`.
- `--lr-date-input-radius` — Input-row corner radius. Default: `var(--lr-form-control-radius)`.
- `--lr-date-input-focus-border-color` — Focused row border color. Default: `var(--lr-color-brand)`.
- `--lr-date-input-fill` — Resting input-row background. Default: `var(--lr-color-surface)`, or `var(--lr-color-surface-raised)` under the
  `filled`/`filled-outlined` treatments; a value set here wins over every treatment.
- `--lr-date-input-border-color` — Resting input-row border color. Default:
  `var(--lr-color-border)`, or `transparent` under `filled`.
- `--lr-form-control-focus-shadow` — The shared field halo, painted as a `box-shadow` while the row
  holds focus. Default: `none`. Additive — the focused brand border is never replaced by it.

Further custom properties:

- `--lr-form-control-label-gap` also spaces a label above the field.
- `--lr-form-control-label-line-height` (default `inherit`): Line height of the field label.
- `--lr-form-control-label-text-align` (default `inherit`): Text alignment of the field label.
- `--lr-form-control-label-text-transform` (default `inherit`): Text transform of the field label.

---
