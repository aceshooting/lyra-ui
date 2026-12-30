<!-- GENERATED from llms/forms/lr-date-picker.md -->

# `lr-date-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-date-picker.js';` (stable alias, registers tag)
- **Class** `LyraDatePicker`, unregistered from `@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 45 parts, 37 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `base`: `--lr-date-picker-padding`; `next`: `--lr-date-picker-nav-hover-bg`; `previous`: `--lr-date-picker-nav-hover-bg`
- **Documented with** `lr-date-input` (same section below)
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-date-picker` / `lr-date-input` (+ `calendar-core.ts`)

On a range `lr-date-input`, `presets-placement="start"` places the quick-range list at the inline start of the popup calendar; the default `top` keeps it above the calendar.

Import `instantToZonedDate(instant: Date, zone: string): string | null` and
`zonedDateToInstant(iso: string, zone: string, edge?: 'start' | 'end'): Date | null` from
`@aceshooting/lyra-ui/time-zones.js` for the same conversions outside components.
Use `edge: 'end'` for the final millisecond of a day.

The `timeZone` property (attribute `time-zone`) determines the civil day for instant accessors, today and preset anchors.
ISO date strings and optional `startTime` / `endTime` fields stay independent. The explicit
`valueAsLocalDate` and `valueAsUTCDate` accessors always use their named convention.

Set `granularity="month"` or `"year"` on `lr-date-input` to type and submit a single
`YYYY-MM` or `YYYY` period, or choose it in the popup. Bounds and disabled dates must leave
at least one selectable day in the period. With `granularity="week"`, picking or entering a day
in single mode submits the whole week as `YYYY-MM-DD/YYYY-MM-DD` using `first-day-of-week`.
When the effective locale changes the automatic first weekday, the committed week and
submitted form value follow the new calendar.
The default `day` granularity keeps the usual date and range fields. With `months="2"`, the date-input
popup shifts into available space to show both month grids side by side. It stacks the grids
when the viewport or a clipping boundary is too narrow.

Style the `lr-date-input` label with `--lr-form-control-label-font-size`, `--lr-form-control-label-font-weight`, and
`--lr-form-control-label-color`.

Mirrors the `<wa-date-picker>`/`<wa-date-input>` 3.11 public API under `lr-`. Both
components are **stable**. Values use ISO 8601: `YYYY-MM-DD` (single) or
`YYYY-MM-DD/YYYY-MM-DD` (range).

The date-picker class module also exports three helpers from
`@aceshooting/lyra-ui/components/forms/date-picker/date-picker.class.js`:

- `projectDisabledDateKeys(value: unknown): readonly string[]` returns frozen ISO date keys from
  a comma/whitespace-separated string or an array of strings and `Date` values. Invalid dates
  are omitted; array input inspects at most its first 10,000 entries without invoking getters.
- `parseDisabledWeekdays(value: unknown): Set<number>` parses comma/whitespace-separated English
  weekday names or digits `0`–`6` (`0` is Sunday), ignoring unrecognized tokens.
- `inclusiveDayCount(from: Date, to: Date): number` counts calendar days between valid dates in
  either order, including both endpoints and avoiding daylight-saving-hour differences.

`lr-date-input` forwards its `strings` to the popup calendar, so `previousMonth`/`nextMonth`
relabel its navigation; the popup's `view` and `focused-date` stay internal.

For `lr-date-input`, host `aria-describedby` targets resolve in the host's root and describe the
native combobox input through element references, before its existing error and hint descriptions.
Replacement, removal, reinsertion, newly resolved IDs, reconnect, and adoption update those
relationships. Removing `label`, `hint`, or `error-text` omits that copy; the property then
reads `''`, and later supplied values render normally.

`lr-date-input`'s `clearLabel`, `openLabel`, and `dialogLabel` retain their initial defaults (`''`,
`''`, and `'Choose date'`). Omitted labels localize; explicitly supplied text, built-in English
labels, and empty strings win over `.strings`. Attribute removal restores the default
and localization. The composed calendar applies the same range endpoint and
inclusive-length admission rules as the standalone picker.

An authored host `aria-label` names an enclosing calendar group. Individual month and selection
grids retain their distinct generated period names; changing or removing the purpose label updates
the group without changing a caller-authored host role. Removing the `value` attribute clears the
selection, and the property reads `''`; a subsequent valid value works normally.

Live constraints repair roving state without moving focus from an unrelated control. If a focused
cell becomes unavailable, focus recovers onto an enabled cell. Explicit distant bounds seed the
bounded automatic search within the permitted domain; a genuinely empty domain has no enabled roving
stop. Selected day and range-endpoint buttons, the selected month/year/decade item, and the
applied preset button retain their foreground/background pairing during hover and press (unset,
their hover and press paint starts from the selected fill); author state-token overrides remain
available. Month/year/decade state buttons
retain the common typography, padding, border reset, and minimum action size.

The `calendar-core.ts` helper `formatISO()` returns an empty string for invalid dates or years
outside `0000`–`9999`, so generated ISO anchors never advertise an unsupported signed or five-digit
year.

The ISO model is proleptic Gregorian in every locale and supports years `0000`–`9999`, including
`0000`–`0099` without JavaScript's `Date` 1900 remap. Navigation anchors remain within that domain;
moving past either boundary leaves a valid roving stop and does not change the selected value. Month/day names and visible day/week digits follow the effective locale while
formatters explicitly select the Gregorian calendar. By default, `lr-date-input` uses locale `formatRange()`
for range presentation and normalizes locale digits plus bidi marks before parsing. Typed text is
read against the locale's own numeric pattern (spaced separators such as Czech `7. 10. 2026`,
suffixes such as Bulgarian `7.10.2026 г.`, year-first orders, and ranges whose shared fields are
collapsed, such as German `07.–09.10.2026`), so the field's own display round-trips to the same ISO
value in every locale. Other all-numeric text is read in the locale's day/month/year order and is
never handed to the engine's `Date.parse()`; text that does not form a complete date is rejected as
bad input.

### `lr-date-picker`

The granular date-input entry loads its calendar when opened. Await `show()` or `updateComplete` before accessing it. The granular date-picker entry loads the time fields on first use of a day range with `with-time`, which only `lr-date-picker` has. Await the picker’s `updateComplete` before accessing a newly enabled time field. For server rendering with only granular registrations, import `@aceshooting/lyra-ui/components/lr-time-input.js` alongside the picker to render its nested clock fields on the server.

Inline month-grid calendar, not form-associated (used standalone or embedded inside
`lr-date-input`'s popover).

**Properties:**

- `captionLayout: LyraDatePickerCaptionLayout = 'label'` (`'label'|'dropdown'|'dropdown-months'|
  'dropdown-years'`; attribute `caption-layout`, not reflected; unknown values become `label`) — a
  Lyra extension for the days-view header. `label` keeps the title button, which opens the months
  view; it shows a decorative caret and is described by the localized `datePickerTitleDescription`
  ("Choose month and year"). `dropdown` replaces the title with a native month select
  (`[part="month-select"]`, named by `knownDateMonth`, "Month") and year select
  (`[part="year-select"]`, named by `knownDateYear`, "Year"); `dropdown-months` and `dropdown-years`
  show only that select, with the other part as `[part="month-label"]` text. The previous and next
  buttons stay. Changing a select moves the visible month and emits `lr-view-change` with the new view
  and date. The selected value stays in place. Month names and year
  numerals follow the effective locale. Years run from `min`'s year to `max`'s year, listing at most 100 years on
  each side of the shown year (201 years at most, also between wide bounds); months and years with no
  selectable day are disabled. With `months="2"` only the first month gets the selects. The grid
  keeps its full month-and-year name. `granularity="month"` and `"year"` never show the days view,
  so the layout has no effect there.
- `dayContent` (JS only): `LyraDatePickerDayContent | undefined`
- `granularity: LyraDatePickerGranularity = 'day'` (`'day'|'week'|'month'|'year'`; attribute
  `granularity`, not reflected; unknown values become `day`) — a Lyra extension choosing what one
  pick selects, for a dashboard period filter (Yearly / Monthly / Weekly / Daily):
  - `day` — unchanged behavior.
  - `week` — the days view; activating any day, or clicking its week number, selects the whole
    week of the effective `first-day-of-week` as `YYYY-MM-DD/YYYY-MM-DD` (first and last day;
    locale weeks, not ISO weeks). The week renders as a range, and hovering a day or week number
    previews its row. A week is selectable when at least one of its days is; the value always
    names the full week. In `mode="range"` the first pick proposes the start week's first day and
    the second spans from the earlier week's first day to the later week's last day.
  - `month` — opens on the months view (title still opens years, which drill down to months);
    activating a month commits `YYYY-MM` without drilling down.
  - `year` — opens on the years view (title opens decades); activating a year commits `YYYY`.

  `month` and `year` always select one period: `mode="range"` does not apply to them (the `range`
  custom state is off), and `view` reads back the coarsest view the granularity allows. A full
  `YYYY-MM-DD` value is accepted and read as the period containing it; `selection.from` and
  `valueAsDate` are the period's first day, and `valueAsDate` writes serialize in the current
  granularity. A month or year renders disabled when it contains no selectable day. Removing a
  month or year granularity returns the picker to the days view. `presets`, `minRange` and
  `maxRange` apply to `day` granularity only. Every granularity commits through the cancelable
  `lr-change-request`, and its views keep the keyboard model below (Enter/Space commits a month or
  year instead of drilling down). For an editable field with the same day, week, month or year
  selection, set `granularity` on `lr-date-input`.
- `presets: LyraDateRangePreset[] = []` (JS only) —
  Each preset supplies a label, fixed bounds or a resolver, and an optional ID. Its
  `start` and `end` are ISO `YYYY-MM-DD` and `id` is an optional caller-owned
  correlation key, echoed verbatim on `appliedPreset` and never read by the picker itself.
  **Either bound may be omitted** to mean an OPEN bound, resolving to
  the picker's `min` / `max` respectively — that is how an "All time" preset is expressed. When the
  corresponding `min`/`max` is unset there is nothing to resolve to (a `value` of
  `YYYY-MM-DD/YYYY-MM-DD` has no unbounded spelling), so that preset's button renders **disabled**
  rather than looking live and doing nothing when pressed. Renders a `[part="presets"]` quick-range button row above the calendar, for the
  dashboard time-filter shape (Today / Last 7 days / Last 30 days / This month / All time).
  **Range mode only** — a preset names two dates, so it is ignored for a single-date picker rather
  than rendering a row that cannot do anything; unset renders nothing at all. Applying one commits
  through the same path a two-click selection uses, so the ISO serialization, the `min`/`max`
  clamping and the `input`-then-`change` pair are identical and a consumer's change handler cannot
  tell them apart. A reversed preset normalizes; a malformed one is ignored rather than clearing the
  current value, so a bad entry in a config-driven list never reads as "the user picked nothing".
  Non-array runtime assignments normalize to the empty collection, and null/non-object entries in
  an otherwise valid array are omitted from the rendered row rather than aborting the calendar. Empty and
  whitespace-only labels are also omitted, preserving named siblings. Explicit endpoints clamp to
  `min`/`max` before admission. Both endpoints must be selectable, and the inclusive length must
  satisfy `minRange`/`maxRange`; invalid outcomes render disabled and do not emit value events.
  Interior dates need not all be enabled. A same-day manual completion obeys those same inclusive
  length limits. Long preset labels wrap in narrow allocations, including unbroken text and RTL.
  The active button carries `aria-pressed="true"` and `data-active`. The same
  `label`/`start`/`end`/`id` shape as `<lr-time-range>`'s `TimeRangePreset`, with ISO dates instead
  of numbers; unlike the time range, a bound may be left open. `appliedPreset` is the caller's own
  entry object on both. Assign a new array to update; mutating an array and assigning it again does not.
- A preset may supply `resolve(now: Date)`, which is called on each activation with the current
  instant, moved to the `today` date when `today` is set. Return `LyraDateRangePresetBounds` with local ISO `start` / `end` dates and optional
  `startTime` / `endTime`, or return `null` to leave the selection alone. The returned dates
  follow the same bounds and range constraints as static presets. Relative presets indicate
  selection by the identity of `appliedPreset`. They do not resolve during render.
- `presetsPlacement: LyraDatePickerPresetsPlacement = 'top'` (attribute `presets-placement`) —
  choose `'start'` for a vertical list at inline start. The calendar wraps below the list when
  there is insufficient width.
- `allowOpenBounds: boolean = false` (attribute `allow-open-bounds`, reflected) — lets quick-range
  presets omit `start` and/or `end` even when `min`/`max` are unset (per-preset `openBounds: true`
  opts an individual preset in without enabling it globally). Both open bounds clear `value` to
  `''`; a single open bound serializes as `YYYY-MM-DD/` or `/YYYY-MM-DD`.
- `presetCommit: LyraDatePickerPresetCommit = 'immediate'` (`'immediate'|'staged'`; attribute
  `preset-commit`, reflected) — `'immediate'` (default) commits quick-range presets in one click
  with `input`/`change`; `'staged'` updates `value` and `appliedPreset` and emits only `input` so a
  custom footer confirmation flow can commit later.
- `withTime: boolean = false` (attribute `with-time`) — shows optional time fields in day-range
  mode. The segmented controls use the picker's effective locale for digit and clock display.
  `startTime: string = ''` (attribute `start-time`) and `endTime: string = ''`
  (attribute `end-time`) hold local wall-clock times in `HH:mm`. An empty time is unspecified.
  Choose a start date before editing either time. A same-day range requires chronological times.
  The date-only `value` keeps its ISO form. Both times are available to preset resolvers and
  typed picker events. Clearing the range also clears the times.
- `appliedPreset: LyraDateRangePreset | undefined` (read-only) — the preset whose
  button produced the current `value`, or `undefined` when the range was picked by hand, cleared, or changed externally.
  `clear()` removes identity before synchronous `input`/`change` listeners run; an external value
  change removes identity silently. An accepted preset retains its exact caller-owned source
  identity through its own update. Read it
  inside your own `change`/`input` handler. It exists because a dashboard filter has to persist
  *which* preset is active rather than the pair it froze to: "Last 7 days" must still mean the last
  7 days after tomorrow's reload. That fact is not recoverable from `value` — re-deriving it by
  string-matching is the mapping table `presets` exists to delete, and it is ambiguous anyway
  (Today and This month coincide on the 1st of a month, and a hand-picked range can equal a
  preset's pair by construction). A property rather than an event detail because `input`/`change`
  here are **native** events, deliberately indistinguishable from a manual selection so existing
  handlers need no special case, and a native `Event` cannot carry a detail without changing type
- `disabled: boolean = false` (reflected)
- `disabledDates: string | string[] | Date[] = ''` (attribute `disabled-dates`; the first 10,000
  entries count, and entries that are not days in years 0000–9999 are ignored)
- `disabledDaysOfWeek: string = ''` (attribute `disabled-days-of-week`; names or digits `0`–`6`,
  `0` = Sunday; from script a single integer or an array of names or digits also works, and any
  other non-string value disables nothing)
- `disableFuture: boolean = false` and `disablePast: boolean = false` (reflected)
- `firstDayOfWeek: LyraDatePickerFirstDayOfWeek = 'auto'` (`'auto'|'sun'|'mon'|'tue'|'wed'|
'thu'|'fri'|'sat'`; attribute
  `first-day-of-week`, reflected)
- `focusedDate: string = ''` (attribute `focused-date`, reflected)
- `frame: LyraFrame = 'card'` (reflected) — container treatment. `card` keeps the padded, filled,
  bordered calendar surface; `plain` removes the background and border, inherits the host's corner
  radius and drops the padding (still settable through `--lr-date-picker-padding`), so a picker
  placed in a surface that already frames it (`lr-popover`, a card, a drawer) draws one frame.
- `isDateDisabled?: (date: Date) => boolean` (JS only) — the picker keeps which months and years have a
  free day. When the answer also depends on the value or on something outside the picker, call
  `requestUpdate('isDateDisabled')` after that changed.
- `locale: string = ''` (reflected; malformed tags fall back to the platform locale)
- `max: string = ''` and `min: string = ''` (reflected ISO bounds)
- `maxRange: number = 0` and `minRange: number = 0` (attributes `max-range`/`min-range`, reflected;
  positive values count both range endpoints)
- `mode: 'single'|'range' = 'single'` (reflected; unknown values normalize to `single`)
- `months: 1|2 = 1` (reflected; finite values are truncated and clamped to `1..2`)
- `pageBy: 'months'|'single' = 'months'` (attribute `page-by`, reflected)
- `readonly: boolean = false` (reflected) — the value cannot change (day clicks, Enter/Space and
  presets are inert), but the calendar stays navigable: no day is disabled by it, the roving tab
  stop stays on the selected day, month/year paging works, and the grid carries
  `aria-readonly="true"`.
- `size: LyraSize = 'm'` (reflected; the shared `2xs`–`xl` ladder plus
  `small`/`medium`/`large` aliases)
- `timeZone: string = ''` (attribute `time-zone`, not reflected) — IANA reporting zone for the
  instant accessors, today and relative-preset anchors; empty uses the browser zone
- `today: string = ''` (reflected ISO override for deterministic today styling, constraints and
  relative-preset anchors)
- `value: string = ''` (reflected)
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
- `view: 'days'|'months'|'years'|'decades' = 'days'` (reflected)
- `weekdayFormat: 'narrow'|'short'|'long' = 'short'` (attribute `weekday-format`, reflected)
- `withOutsideDays: boolean = false` and `withWeekNumbers: boolean = false` (reflected). Under
  `week` granularity a week number is a pick target only on a row with an enabled day of an
  editable picker; readonly and disabled pickers preview no pending range or week

PageUp moves to the same day of the previous month, or the nearest enabled day before it (only
when none exists does it move forward, never back to the current day); PageDown
looks forward, and moves back from its target only when nothing after it is enabled.
Under `forced-colors: active` the keyboard focus ring wins over hover, press, selected, today and
range outlines.

Lyra retains the additive `previousLabel`/`nextLabel` accessible-label overrides and the writable `selection`
range. The initial readback of the two labels remains `'Previous month'` and `'Next month'`; omitted labels
localize (`previousMonth`/`nextMonth` in the days view, the generic `previous`/`next` in the
months/years/decades views, which page by 1, 12 and 120 years), while explicit text, the built-in
English labels, and empty strings win over locale and `.strings` copy in every view. Year-range
titles and decade labels use the locale's own range format (`formatRange()`), as `lr-date-input`
does for its ranges. Removing either label attribute restores the initial property value
and the localized label.

**Methods:** `clear()`, `focus(options?)`, `goToToday()`, and
`goToDate(date: string | Date)`. Valid navigation dates are clamped to `min`/`max`; invalid values
are ignored. `clear()` is a no-op while blank, disabled, or readonly; otherwise it emits `input`,
`lr-input`, `change`, `lr-change`, then `lr-clear` — the clear sequence every Lyra field uses.

**Keyboard:** The day grid uses one roving Tab stop. Month, year, and decade selection views do the
same: Arrow keys move through their four-column visual grid (with horizontal movement mirrored in
RTL), Home/End move to the first/last enabled period in the current page, and Enter/Space drills
into the focused period. Moving beyond a selection-grid edge opens the adjacent period page;
disabled periods never receive the roving focus. A period is enabled only when it contains at least
one date selectable under the active bounds, past/future limits, disabled dates/weekdays, predicate,
and pending-range limits; activating an unavailable period is a no-op. The previous and next
buttons announce the displayed month or period titles. The cell for today, or for the period
containing today, carries `aria-current="date"` independently of the selection.

**Events:** `lr-change-request` (`detail: { value, previousValue }`) is the one
cancelable event: it is dispatched before a day pick (click, Enter or Space), a week-number click, a
month or year pick under that `granularity`, or a preset button writes `value`, while `value` still holds the current ISO value; in range mode the first click of a
new range proposes the lone start date. `preventDefault()` keeps `value` and `appliedPreset` and
suppresses `input`/`lr-input`/`change`/`lr-change`; a listener may instead resolve the request by
assigning `value` itself, which also suppresses the built-in commit. `clear()` and programmatic
writes request nothing, and a date input keeps its calendar's request inside its popup.
All other events are non-cancelable. `input` is a bubbling/composed native `InputEvent` (including
the first endpoint of a range); `change` is a bubbling/composed native `Event` for committed
values. Their typed aliases `lr-input` and `lr-change` carry writable `value` and optional
`previousValue` strings after the corresponding native event. To change the selection, assign
the picker's `value` property. `lr-focus-day` carries `{ date: Date }`, `lr-view-change` carries `{ view, date }`, and
`lr-clear` (no detail) follows `clear()`'s `input`/`change`. A date input keeps the embedded calendar's
`lr-view-change` inside its popup. With day-range time controls enabled, `lr-change-request`,
`lr-input`, and `lr-change` also include `startTime` and `endTime`. Editing a time proposes the
current ISO date value together with the proposed times and uses the same veto and commit path.

**Slots:** `header`, `previous-icon`, `next-icon`, and `footer`. A dynamic
`day-YYYY-MM-DD` slot is also accepted as a Lyra extension and takes precedence over `dayContent`.
A day showing its built-in number is named by its full localized date. A day showing `dayContent`
output or slotted content is named from that visible content followed by a visually hidden full
date (for example "Payday Wednesday, July 15, 2026"), so the visible text stays in the
accessible name.

**Custom states:** `disabled`, `range`, and `readonly`.

**CSS parts (45):** `date-picker` / permanent compatibility name `base` (tokens on the same
visible shell; both names remain supported), `day`, `day-disabled`, `day-label`, `day-outside`,
`day-placeholder`, `day-range-end`, `day-range-inner`, `day-range-preview`, `day-range-start`,
`day-selected`, `day-today`, `day-weekend`, `footer`, `grid`, `header`, `month`, `month-label`,
`month-select` and `year-select` (the `caption-layout` selects), `months`, `nav`, `next`, `previous`, `title`, `view-cell`, `view-grid`, `view-item`,
`presets` (the quick-range buttons), `preset-button` (one button, marked with `data-active` when
active), `times` (the time-field group), `start-time` and `end-time` (the localized time fields),
`load-error` and `load-retry` (message and button when the time fields cannot be loaded),
`view-item-disabled`, `view-item-selected`, `view-item-today`, `view-row`, `weekday`, `weekdays`,
`weeknumber`, and `weeknumbers`. Lyra additionally retains the existing `week` part.

**Themeable custom properties:** `--lr-date-picker-cell-size` (default `2.25rem`, controls
day-cell/grid-column size; its private default follows the `size` tier — `2xs`/`xs`/`s`/`l`/`xl`;
`m` keeps the default). An inherited or direct public value remains authoritative in every tier.
`--lr-date-picker-padding` (default `var(--lr-space-s)`; `frame="plain"` falls back to `0`),
`--lr-date-picker-bg` (default `var(--lr-color-surface)`) and `--lr-date-picker-border-color`
(default `var(--lr-color-border)`) style the `[part="base"]` calendar surface; `frame="plain"`
paints neither the background nor the border.

**Optional peer deps:** none.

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
