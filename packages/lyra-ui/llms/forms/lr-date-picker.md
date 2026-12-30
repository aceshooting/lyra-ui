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
