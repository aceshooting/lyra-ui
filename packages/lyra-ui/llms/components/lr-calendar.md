<!-- GENERATED from llms/data/lr-calendar.md -->

# `lr-calendar`

- **Import** `import '@aceshooting/lyra-ui/components/lr-calendar.js';` (stable alias, registers tag)
- **Class** `LyraCalendar`, unregistered from `@aceshooting/lyra-ui/components/data/calendar/calendar.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `stable` since `4.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `showWeekNumbers` / `show-week-numbers` since `unreleased`; use property `with-week-numbers`; removal not before `41.0.0` — Optional parts that are off by default use the with- prefix.
- **Optional peers** none
- **Themeable via** 29 parts, 20 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-calendar`

Responsive calendar with month, agenda and year views.

Early ISO dates such as `0001`, `0099`, and `0100` retain their authored local year in the month
grid and month navigation. Navigation stays within ISO years `0000` through `9999`; slots outside
that range are blank and unavailable. Month headings, day labels, and agenda dates use the
Gregorian calendar with the active locale's formatting. Valid colored agenda actions preserve their foreground/background pairing
through hover and press, with the existing state tokens remaining overridable.

Event text color: an event's `textColor` wins; otherwise an event with a `color` gets a foreground
derived from its resolved fill in the live theme (`--lr-color-on-brand` or `--lr-color-text` when
either reaches 4.5:1, else white or black, whichever contrasts more; a translucent fill is judged over
`--lr-color-surface`). Theme attribute and color-scheme changes re-derive it automatically; call
`refreshTheme()` after changing tokens another way. Events with neither field keep the month-view
`--lr-calendar-event-bg`/`--lr-calendar-event-color` pairing.

**Properties:**

- `events: CalendarEvent[] = []` (attribute: false) — `{ readonly id?, readonly date, readonly
title, readonly color?, readonly textColor?, readonly data? }`; `date` accepts an ISO `YYYY-MM-DD` string, an ISO
  date-time string (`YYYY-MM-DDTHH:mm[:ss]`, local wall time, or with `Z`/an offset), finite epoch
  milliseconds, or a valid `Date`, then normalizes to the displayed local ISO day. Invalid date/title rows
  are omitted; `lr-event-select.detail.event` remains the original admitted object. `color` is
  sanitized before use as the marker background; `textColor` is sanitized before use as its text
  color. `lr-scheduler` records (with `end`/`allDay`) are accepted unchanged; the calendar shows
  each on its `date` only, so use one event per displayed date. Input retains the first 10,000 events
  while preserving event identity. A localized `limit` part discloses omitted input in all views; provide a smaller date range to include other events. Changed loss notices are
  announced politely after mount. Assign a new array to update; mutating an array and assigning it again does not.
- `value: string = ''` — the selected ISO date
- `min: string = ''` (reflected) — earliest navigable and selectable ISO `YYYY-MM-DD` date. Blank,
  unparseable, or reversed bounds (`min > max`) leave the lower limit unset. Days before `min`
  carry `aria-disabled="true"` and cannot be selected; previous-month/year and out-of-range
  year-view month buttons disable once no earlier in-range day exists; keyboard navigation clamps
  to `[min, max]`. While `view-date` shows a month before `min`, the next-month button opens the month
  of `min`; after `max`, the previous-month button opens the month of `max`.
- `max: string = ''` (reflected) — latest navigable and selectable ISO `YYYY-MM-DD` date, with the
  symmetric upper-bound behavior on days, navigation buttons, year-view month buttons, and keyboard
  navigation.
- `viewDate: string` (attribute `view-date`, defaults to the 1st of the current month) — the visible
  month in month and agenda views, and the displayed Gregorian year in year view. An unparseable
  value falls back to the current month. When it is unset, server-rendered markup hydrates on the
  server's month, then switches to the browser's clock.
- `year: number = new Date().getFullYear()` — reads the Gregorian year of `viewDate`, which
  starts in the current local year. Set `year` or the `year` attribute to an integer from 0 to
  9999 to change `viewDate` to January 1 of that year. Blank and invalid assignments are ignored.
- `withoutNavigation: boolean = false` (reflected as `without-navigation`) removes the previous and
  next buttons and centers the title. Set `view-date` from an external navigation control.
  Month-grid keyboard navigation can emit `lr-month-change` to synchronize that control.
- `withoutHeader: boolean = false` (reflected as `without-header`) removes the whole header: the
  navigation buttons and the month or year title. Use it when the application renders its own
  heading and navigation, so the period is not shown twice. The calendar section keeps its
  accessible name and each grid keeps its month name. Focus inside the removed header moves to the
  roving day.
- `withoutDayNumber: boolean = false` (reflected as `without-day-number`) omits the visible
  `[part="date"]` day-of-month number inside each day cell while keeping the visually hidden full
  date so assistive technology retains the complete accessible name. Useful when `dayContent`
  renders a custom day layout.
- `view: CalendarView = 'month'`, where `CalendarView = 'month' | 'agenda' | 'year'` (reflected) —
  agenda lists the visible month's events, date-sorted. Year displays all twelve months with a
  responsive layout. Foreign tokens normalize and reflect to `month`.
- `yearDayMode: LyraCalendarYearDayMode = 'default'` (attribute `year-day-mode`, reflected) —
  `'default' | 'custom'`. In `'custom'` mode, year-view day cells whose `dayContent` returns
  content hand the entire cell to `[part="day-content"]` (removing cell padding unless
  `--lr-calendar-year-day-padding` is set) and omit the visible `[part="date"]` and
  `[part="year-event-count"]` while preserving the visually hidden full date and event count for
  assistive technology. Days where `dayContent` is unset or returns nothing fall back to the
  default layout. Foreign tokens normalize and reflect to `'default'`.
- `firstDayOfWeek: LyraCalendarFirstDayOfWeek = 'auto'` (attribute `first-day-of-week`) — which
  weekday the grid starts on. **Breaking in 10.0.0:** the default was a hardcoded `1` (Monday)
  regardless of locale; it now derives from the effective locale through the same
  `resolveFirstDayOfWeek()` contract `<lr-date-picker>`/`<lr-date-input>` already use, so an unset
  `<lr-calendar>` renders Sunday-first under `en-US` and Monday-first under `fr-FR` instead of
  disagreeing with a date picker on the same page. **Also breaking in 10.0.0:** the bare `0`–`6`
  integer form is gone; the value is now one of the shared weekday-name tokens (`'auto'`, then
  `'sun'` through `'sat'`), which pins the week start independent of locale. Pass `'mon'` to keep
  the pre-10.0.0 rendering.
- `withWeekNumbers: boolean = false` (attribute `with-week-numbers`; `showWeekNumbers`/`show-week-numbers` is a deprecated alias) — adds a leading row-header
  button to each complete week in month view. Week one contains January 4. A Monday start uses ISO
  week numbers, and other starts apply the same four-day rule to the displayed rows. Click or
  activate the `week-number` button with Enter or Space to emit `lr-week-select`. Its detail
  contains the inclusive ISO dates `{ start, end }`. The selected day stays unchanged.
- `accessibleLabel?: string` (attribute `aria-label`) — names the nested calendar section; an explicit
  empty string leaves it unnamed, whether authored as the host attribute or set programmatically;
  unset or whitespace-only, the section keeps the localized purpose name
- `dayContent?: LyraCalendarDayContent` (JS only, default unset) —
  `(date: Date, context: LyraCalendarDayContext) => unknown`, where `context` is
  `{ date (ISO), outside, today, selected, events }` (`events` holds every caller event on that
  day). The result renders in a `day-content` part under each month- or year-view day number; `null`,
  `undefined`, `''` or a throwing renderer renders nothing for that day. The content joins the
  cell's accessible name after the day number and full date. Clicking the
  content selects the day unless the click lands on an interactive descendant or calls
  `preventDefault()`; keep the content non-interactive, since arrow keys move between cells. Agenda
  view has no day cells and ignores it. Mirrors the `dayContent` name of `lr-date-picker`, whose
  renderer replaces the day number instead of adding under it.
- `dayParts?: (date: Date, context: LyraCalendarDayContext) => readonly string[] | null | undefined`
  (JS only, default unset) — adds styling tokens to each valid month- or year-view gridcell's built-in
  `day` part. The callback receives a copy of the local `Date` and the same context as
  `dayContent`. Use `context.date` as the ISO `YYYY-MM-DD` key, including on adjacent-month cells.
  The calendar inspects the first eight array entries. Tokens start with an ASCII letter or
  underscore and contain at most 64 ASCII letters, digits, underscores or hyphens. Invalid and
  duplicate tokens are ignored. Returning nothing, returning an unreadable array, or throwing
  leaves the base part in place. Agenda view does not call the callback. Use application-specific
  names such as `day-rest` to avoid collisions with built-in parts. Pair visual states that convey
  information with a readable label through `dayContent`.
- `monthContent?: LyraCalendarMonthContent` (JS only, default unset) —
  `(month: Date, context: LyraCalendarMonthContext) => unknown`, where `month` is a copy of the
  month's first local day and `context` is `{ date (ISO first day), today, selected, events }`
  (`events` holds every caller event in that month, in input order). Year view renders the result
  in a `month-content` part under each mini-month heading, for example a per-month summary line;
  `null`, `undefined`, `''` or a throwing renderer renders nothing for that month. The block is the
  accessible description (`aria-describedby`) of the month's heading button, so assistive
  technology reads the summary with the month name. Keep it short, textual and non-interactive.
  Month and agenda views do not call it.

In year view, the month headings are buttons that open the corresponding month grid and emit
`lr-month-select` with its first local ISO day as `detail.viewDate`. A changed visible month also
uses the existing `lr-month-change` event. Year navigation emits `lr-year-change` with
`{ year, viewDate }`. Selecting a date still emits `lr-date-select`. Focus stays on one date across
all twelve grids. Left and Right move by one day, mirrored in RTL. Up and Down move by one week.
Home and End move to the first and last day of the current month. Page Up and Page Down move by
one month, clamping to the last day when needed. Date movement stops at the year boundaries.
Each month heading is independently reachable with Tab. Adjacent-month positions are blank so
every date appears exactly once. Year view summarizes events with a localized count and leaves
individual event buttons to the month or agenda view.

Use the `legend` slot for a shared key below the mini-months. Year-specific CSS parts are
`year`, `year-month`, `month-select`, `month-content`, `year-blank`, `year-event-count`, and `legend`. The mini-months
share the usual `grid`, `week`, `weekday`, `day`, `date` and `day-content` parts.

**Methods:** `refreshTheme()` re-derives colored events' text colors from the live theme.

At most 4 events render as `event` buttons inside a single month-view day cell, and at most 500
events render as `agenda-event` buttons in agenda view; either ceiling past that count renders a
localized `event-limit`/`agenda-limit` "+N more" notice rather than mounting an unbounded number of
buttons.

For a large event archive, let the host query the displayed month and replace `events` with a
bounded result. Listen for `lr-month-change.detail.viewDate` from the previous/next buttons and
out-of-grid keyboard moves. Assigning `viewDate` programmatically does not emit that event, so the
host must also call its loader for a programmatic jump. The host owns request cancellation and
obsolete-result checks: abort superseded month/page fetches and ignore results whose date window
or request generation is no longer current.

Keep each assigned window within the 10,000-event input bound and treat the four-per-day or
500-entry agenda as previews when the selected period is dense. Show an explicit host total and
preview count for server-omitted events; native calendar overflow counts only admitted events.
For complete dense-event traversal, compose a configured `lr-table` with
`paginationMode = 'server'`, `pageSize`, `totalItems`, controlled one-based `page`, and the current
page's `rows`. Set `totalItems` to the full event count for the selected month or date. Handle
`lr-page-change.detail.page` by querying that page, then assigning `page` and `rows`; use stable
`rowKey` identities across pages.
`lr-row-activate.detail.row` identifies an event reached through the table, while
`lr-event-select.detail.event` identifies a calendar preview action. Complete traversal comes
from the paged table; the calendar remains a bounded month/day preview.

**Keyboard:** the month grid has six rows of seven dates (including adjacent-month days)
with one roving day tab stop — the first of `focusedDate`, `value` and today inside the rendered
grid, else the first day of the displayed month.
Arrows move by 1 day (Left/Right swapped under RTL) or 7, PageUp/PageDown by one month (clamping
the day), Home/End to the month's first/last day; stepping past the rendered grid rolls
`viewDate` to the target's month and emits `lr-month-change`. Enter/Space select.

**Events:** `lr-date-select` (`detail: { date }`), `lr-event-select` (`detail: { event }`),
`lr-week-select` (`detail: { start, end }`, from an enabled week-number button),
`lr-month-change` (`detail: { viewDate }`, from the prev/next buttons and out-of-grid arrow moves),
`lr-month-select` (the selected month's first local day in `detail.viewDate`), and
`lr-year-change` (`detail: { year, viewDate }` when navigating years). A month-view event's
`click` bubbles to host and ancestor listeners; it emits `lr-event-select` and does not select the
day. Changing `view` or `viewDate` while a day holds focus moves focus to the new view's tab stop.

For example, set `calendar.dayParts = (_date, { date }) => restDates.has(date) ? ['day-rest'] : []`.
Use a visible shape or border style to distinguish the state when system colors are active:

```css
lr-calendar::part(day-rest) {
  border-inline-end-style: dashed;
}
@media (forced-colors: active) {
  lr-calendar::part(day-rest) {
    border-inline-end-color: CanvasText;
  }
}
```

**Slots:** `legend` displays a shared key below the year grids.

**CSS parts:** `header` and `navigation` are aliases on the header wrapper; `nav` is shared by both
month-navigation buttons; `previous-button` and `next-button` identify each direct button;
`nav-glyph` holds the arrow icon, which follows the reading direction; `title`, `weekdays`, `weekday`,
`grid`, `week` (`display: contents`), `week-number` (the optional row-header button), `day`, `date`, `day-content` (`dayContent` output under the
day number), `event` (a month-view marker), `event-limit`
(localized "+N more" notice shown in a day cell whose events exceed the 4-event per-cell render
ceiling), `agenda`, `agenda-event`, `agenda-limit` (localized "+N more" notice shown in agenda
view when the visible month's events exceed the 500-event render ceiling), `limit` (input-admission
notice), and `empty` (the agenda
view's localized "no events" message). Year view exposes `year`, `year-month`, `month-select`,
`month-content`, `year-blank`, `year-event-count` and `legend`.

**Themeable custom properties:** `--lr-calendar-event-bg` (default `var(--lr-color-brand)`) and
`--lr-calendar-event-color` (default `var(--lr-color-on-brand)`) paint month-view events without a
`color` (and without a `textColor`, for the text). `--lr-calendar-event-hover-tint` overlays a month-view event fill on hover.
`--lr-calendar-day-min-block-size` (default `var(--lr-size-6rem)`)
and `--lr-calendar-day-min-block-size-narrow` (default `var(--lr-size-4rem)`, applied at container inline-size
≤ 28rem); `--lr-calendar-day-padding` (default `var(--lr-space-xs)`) and
`--lr-calendar-weekday-padding` (default `var(--lr-space-xs)`) for month-view cell padding;
`--lr-calendar-year-month-padding` (default `0`), `--lr-calendar-year-day-padding` (default
`var(--lr-space-2xs)`, or `0` on full-cell `year-day-mode="custom"` cells), and
`--lr-calendar-year-weekday-padding` (default `var(--lr-space-2xs)`) for year-view padding;
`--lr-calendar-day-selected-bg` (default `var(--lr-color-brand-quiet)`) for a selected
day's background; `--lr-calendar-day-outside-color` (default `var(--lr-color-text-quiet)`) and
`--lr-calendar-day-outside-bg` (default `var(--lr-color-surface)`) for adjacent-month days; and
`--lr-calendar-day-today-outline-color` (default `var(--lr-color-brand)`) for today's outline.
`--lr-calendar-nav-hover-bg`, `--lr-calendar-nav-active-bg`, `--lr-calendar-day-hover-bg`,
`--lr-calendar-day-active-bg`, `--lr-calendar-agenda-event-hover-bg`, and
`--lr-calendar-agenda-event-active-bg` independently theme navigation, day, and agenda-event
hover/pressed states through inheritable inline fallbacks.
These state hooks use inline fallbacks at their paint rules, so an application theme can set them
on an ancestor. They keep persistent selection, outside-month chrome, and today's outline
independent from shared tokens that also drive unrelated component states.

Month-view `[part='event']` markers are real keyboard-focusable buttons inside a non-interactive
`role="gridcell"` day container; Enter/Space activates the same `lr-event-select` path as a pointer.
Each day cell is named from its content rather than an `aria-label`: the visible day number, a
visually hidden full date, then any `dayContent`, event titles and "+N more" notice (for example
"1 Thursday, October 1, 2026 Standup Review"), so the visible text stays in the accessible name
(WCAG 2.5.3) and speech-input users can target a day by what it shows.
Their target stays at least 24×24 CSS px even in the narrow month layout. Agenda view likewise
renders each event as a `<button part="agenda-event">`.
