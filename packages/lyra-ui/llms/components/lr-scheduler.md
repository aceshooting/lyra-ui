<!-- GENERATED from llms/data/lr-scheduler.md -->

# `lr-scheduler`

- **Import** `import '@aceshooting/lyra-ui/components/lr-scheduler.js';` (stable alias, registers tag)
- **Class** `LyraScheduler`, unregistered from `@aceshooting/lyra-ui/components/data/scheduler/scheduler.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `36.2.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 33 parts, 17 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-scheduler`

Day, week and work-week time-grid views of the same events `lr-calendar` shows by month. The
component never changes `events`: create, move and resize gestures end in cancelable request
events the host applies by assigning a new array.

`LyraSchedulerView` accepts `'day' | 'week' | 'work-week'`.

**Events data.** `events: LyraSchedulerEvent[] = []` (attribute: false). A `LyraSchedulerEvent` is an
`lr-calendar` `CalendarEvent` (`id?`, `date`, `title`, `color?`, `textColor?`, `data?`) plus
`end?` and `allDay?`, which `lr-calendar` ignores, so one array feeds both components without
conversion. `date` and `end` accept a `Date`, epoch milliseconds, an ISO day (`YYYY-MM-DD`, an
all-day event) or an ISO date-time; a zone-less date-time is a wall time in `timeZone`, `Z` or a
numeric offset makes it an instant. `end` is exclusive (an all-day event ending `2026-03-13` covers
the days before it); without an end, or with one not after the start, an all-day event lasts one
day and a timed event one slot. Rows without a usable `date` or a non-blank `title` are omitted.
Input keeps the first 10,000 records by identity; at most 500 events with a visible day and hour mount per view, and a
localized `limit` notice reports omitted input either way. Assign a new array to update. Parts of
an event outside the visible hours are not drawn; timed events lasting several days draw one
segment per day.

**Types** (import from `@aceshooting/lyra-ui/components/lr-scheduler.js`):

`LyraSchedulerEvent extends CalendarEvent { readonly id?: string; readonly date: string | number | Date; readonly title: string; readonly color?: string; readonly textColor?: string; readonly data?: unknown; readonly end?: string | number | Date; readonly allDay?: boolean }`
  (deprecated name with the same fields: `SchedulerEvent extends CalendarEvent { readonly id?: string; readonly date: string | number | Date; readonly title: string; readonly color?: string; readonly textColor?: string; readonly data?: unknown; readonly end?: string | number | Date; readonly allDay?: boolean }`)

`LyraSchedulerCreateDetail { readonly start: Date; readonly end: Date; readonly allDay: boolean; readonly startDay?: string; readonly endDay?: string }`
  (deprecated name with the same fields: `SchedulerCreateDetail { readonly start: Date; readonly end: Date; readonly allDay: boolean; readonly startDay?: string; readonly endDay?: string }`)

`LyraSchedulerChangeDetail { readonly event: LyraSchedulerEvent; readonly start: Date; readonly end: Date; readonly allDay: boolean; readonly previousStart: Date; readonly previousEnd: Date; readonly startDay?: string; readonly endDay?: string }`
  (deprecated name with the same fields: `SchedulerChangeDetail { readonly event: LyraSchedulerEvent; readonly start: Date; readonly end: Date; readonly allDay: boolean; readonly previousStart: Date; readonly previousEnd: Date; readonly startDay?: string; readonly endDay?: string }`)

**Properties:**

- `view: 'day' | 'week' | 'work-week' = 'week'` (reflected) — `work-week` drops the locale's
  weekend days (from `Intl.Locale` week data; Saturday and Sunday when unavailable).
- `viewDate: string = ''` (attribute `view-date`) — ISO day the view shows or contains; empty or
  invalid means today in `timeZone`. Navigation writes it. When it is empty, server-rendered markup
  hydrates on the server's day, then switches to the browser's clock; the current-time line appears
  after hydration.
- `firstDayOfWeek: 'auto' | 'sun' … 'sat' = 'auto'` (attribute `first-day-of-week`) — as in
  `lr-calendar`.
- `timeZone: string = ''` (attribute `time-zone`) — IANA zone for positions, labels, today and the
  current-time line; empty or unknown uses the runtime's zone. Day columns are civil days, so
  daylight-saving days keep one column. A wall time skipped by a forward change resolves to the
  change itself and a repeated one to its earlier instant, so later wall times never map to earlier
  instants; skipped slots are `aria-disabled`, show no hover or press feedback, and the keyboard
  steps over them (the slot grid's tab stop rests on the nearest slot that was not skipped, also
  after a change of zone, day range or slot length). Creating or resizing a timed event requires
  at least one slot. Moving a shorter event keeps its length. When clocks turn back and
  the end reads no later than the start, moves use elapsed time.
- `slotDuration: number = 30` (attribute `slot-duration`) — minutes per slot, normalized to the
  nearest of 5, 10, 15, 20, 30 or 60. Drags and picked-up events snap to it; the keyboard slot grid's
  rows are never shorter than 15 minutes (96 rows a day).
- `dayStartHour: number = 0`, `dayEndHour: number = 24` (attributes `day-start-hour`,
  `day-end-hour`) — visible hours; an inverted pair shows the whole day.
- `businessHoursStart: number = 9`, `businessHoursEnd: number = 17` (attributes
  `business-hours-start`, `business-hours-end`) — time outside is shaded (`off-hours`); the grid
  first scrolls to the start.
- `editable: boolean = false` (reflected) — enables the create, move and resize requests.
- `withoutHeader`, `withoutNavigation`, `withoutNowIndicator: boolean = false` (attributes
  `without-header`, `without-navigation`, `without-now-indicator`; all reflected).
- `accessibleLabel?: string` (attribute `aria-label`) — a host `aria-label` wins, else the
  localized "Scheduler" (also for a whitespace-only value); an explicit empty string leaves the
  scheduler unnamed.

**Methods:** `refreshTheme()` re-derives readable text colours of coloured events after an inline
token change (theme attribute and colour-scheme changes are picked up automatically).

**Events:**

- `lr-event-select` — `{ event }`, the caller's record (same name and detail as `lr-calendar`).
- `lr-date-select` — `{ date }`: a day header was activated.
- `lr-range-change` — `{ viewDate, start: Date, end: Date, startDay, endDay }`: navigation changed
  the visible days; fetch that range here. `start` and `end` are midnight in `timeZone`, `startDay`
  and `endDay` the same bounds as ISO days. The end is exclusive: a one-day view ends on the next day.
- `lr-event-create-request` — cancelable, `{ start: Date, end: Date, allDay, startDay?, endDay? }`.
- `lr-event-move-request` — cancelable, `{ event, start, end, allDay, previousStart, previousEnd, startDay?, endDay? }`.
- `lr-event-resize-request` — cancelable, same detail; only a timed event's end changes.

All-day proposals also carry ISO `startDay` and exclusive `endDay`; store those (not `start`, which
is midnight in `timeZone`) so the record stays all-day on the same days. Unless a listener calls
`preventDefault()`, the proposal stays drawn as pending (`event-pending` part, `data-pending="true"`)
and is announced as requested until `events`, `view`, `viewDate` or `timeZone` next changes or the
element leaves the document; a prevented request restores the original placement and announces the
cancellation. New `events` during a drag or keyboard pick-up keep following the same event (by
identity, then `id`) and apply the change to its new time. They abandon the gesture when the event
is gone, changes between timed and all-day, or leaves the visible hours. A requested new event still drawn as
pending is not a record yet and cannot be picked up. A picked-up event's arrow moves stop at the
visible hours and days; a timed move across midnight carries focus to the next day, which the
collapsed layout then shows.

```js
scheduler.addEventListener('lr-event-move-request', (event) => {
  const { event: record, start, end, allDay, startDay, endDay } = event.detail;
  const placement = allDay ? { date: startDay, end: endDay, allDay: true } : { date: start, end, allDay: false };
  scheduler.events = scheduler.events.map((item) => item === record ? { ...item, ...placement } : item);
});
```

**Pointer** (`editable`): drag over empty time to select a range; drag an event to move it across
times and days (all-day bars move across days); drag its bottom `event-resize-handle` to change its
end. A press without movement selects the event. `pointercancel`, lost pointer capture and Escape
abandon the gesture, and so does a change of the view, date, time zone, week start or visible hours,
which also puts a picked-up event back. On touch, a press on an event pans the grid (tap still selects) and a tap on
empty time requests a one-slot event; move and resize on touch through the keyboard model or your
own controls.

**Keyboard:** events are one tab stop — ArrowUp/ArrowDown previous/next event in time,
ArrowLeft/ArrowRight nearest event on an earlier/later day (mirrored under RTL), Home/End first/last,
Enter or Space selects. With `editable`, Space picks the focused event up: arrows move it by a slot
or a day, Shift+ArrowUp/ArrowDown change a timed event's end, Space or Enter drop it, Escape
cancels. The slot grid (`slots`, `role="grid"`, `editable` only) is a second tab stop: arrows move,
Home/End go to the first/last day, Shift+ArrowUp/ArrowDown extend the selection, Enter or Space request it, Escape collapses it (an
Escape with nothing to collapse is left to the page).
PageUp/PageDown show the previous/next period.

**Overlap layout:** overlapping timed events share their cluster's width in columns, and an event
widens into following columns no overlapping event uses. All-day events pack into at most three
lanes; a day's remaining all-day events collapse behind a localized "+N more" disclosure button
(`all-day-limit`, `aria-expanded`) that shows every lane, then reads "Show less". Collapsed bars
are left out of the keyboard order.

**Responsive:** below a 30rem allocation, week views show one day column; the day headers stay as
a compact strip of `aria-pressed` toggles (the attribute is present only while collapsed) that
choose the shown day, and keyboard movement to another day shows that day. The events and slot-grid
tab stops stay on the shown day.

**Forced colors:** events keep an outline, the selected slot range and the current-time line use
`Highlight`, and off-hours keep a dashed edge.

**CSS parts:** `base`, `limit`, `header`, `navigation`, `nav`, `previous-button`, `next-button`,
`today-button`, `nav-glyph`, `title`, `day-headers`, `corner`, `day-header` (with
`day-header-today`, `day-header-active`), `day-header-weekday`, `day-header-date`, `all-day-row`,
`all-day-label`, `all-day`, `all-day-event`, `all-day-limit`, `body`, `time-gutter`, `time-label`,
`slots`, `slot` (with `slot-selected`), `columns`, `day-column`, `off-hours`, `event` (with
`event-preview`, `event-pending`), `event-title`, `event-time`, `event-resize-handle`,
`now-indicator`.

**CSS custom properties:** `--lr-scheduler-slot-block-size` (`var(--lr-size-1-5rem)`),
`--lr-scheduler-time-gutter-inline-size` (`var(--lr-size-4rem)`),
`--lr-scheduler-body-max-block-size` (`var(--lr-size-36rem)`), `--lr-scheduler-gridline-color`,
`--lr-scheduler-hour-line-color`, `--lr-scheduler-off-hours-bg` (`var(--lr-color-surface-container-low)`), `--lr-scheduler-slot-hover-bg`,
`--lr-scheduler-selection-bg`, `--lr-scheduler-event-bg`, `--lr-scheduler-event-color`,
`--lr-scheduler-event-hover-tint`, `--lr-scheduler-event-radius`, `--lr-scheduler-now-color`,
`--lr-scheduler-today-color`, `--lr-scheduler-day-header-hover-bg`,
`--lr-scheduler-day-header-active-bg`, `--lr-scheduler-nav-hover-bg`.

Event text: `textColor` wins; otherwise an event with a `color` gets a readable foreground derived
from its fill, as in `lr-calendar`.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-scheduler.js';
</script>

<lr-scheduler view="week" view-date="2026-03-11" time-zone="Europe/Paris" editable></lr-scheduler>
<script type="module">
  const scheduler = document.querySelector('lr-scheduler');
  scheduler.events = [
    { id: 'standup', date: '2026-03-10T09:00', end: '2026-03-10T09:30', title: 'Standup' },
    { id: 'offsite', date: '2026-03-11', end: '2026-03-13', title: 'Offsite' },
  ];
  scheduler.addEventListener('lr-event-create-request', (event) => {
    const { start, end } = event.detail;
    scheduler.events = [...scheduler.events, { date: start, end, title: 'New meeting' }];
  });
</script>
```
