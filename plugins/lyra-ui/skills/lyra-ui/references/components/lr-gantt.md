<!-- GENERATED from llms/data/lr-gantt.md -->

# `lr-gantt`

- **Import** `import '@aceshooting/lyra-ui/components/lr-gantt.js';` (stable alias, registers tag)
- **Class** `LyraGantt`, unregistered from `@aceshooting/lyra-ui/components/data/gantt/gantt.class.js`
- **Family** `components/data/` [siblings](../index.md)
- **Status** `experimental` since `37.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecated property** `selectedId` / `selected-id` since `unreleased`; use property `selected-key`; removal not before `41.0.0` — The value is a task key, and other collections name such a value a key.
- **Optional peers** none
- **Themeable via** 36 parts, 21 custom properties — see `@csspart`/`@cssprop` below
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-gantt`

A Gantt chart: a task table beside a horizontal time chart of hierarchical tasks, with
dependency connectors, progress, milestones and a resource timeline view of the same records. The
component never schedules and never changes its inputs: move, resize, progress and reassignment
gestures end in cancelable request events the host applies by assigning a new array.

`LyraGanttView` accepts `'tasks' | 'resources'`; `LyraGanttScale` accepts
`'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year'`.

**Tasks data.** `tasks: LyraGanttTask[] = []` (attribute: false). `id` is required and unique (records
without one, and later records repeating one, are omitted). `start` is inclusive and `end`
exclusive; both accept a `Date`, epoch milliseconds, an ISO day (`YYYY-MM-DD`, a day task that
snaps and reports in whole days) or an ISO date-time (a zone-less one is a wall time in
`timeZone`). A task without an `end`, with an end not after its start, or with `milestone: true` is
a milestone diamond. A task whose `start` cannot be parsed keeps its table row with no bar
(`data-unscheduled="true"`). `parent` builds the tree; a dangling or cyclic parent makes the task a
root and trees deeper than 32 levels attach deeper tasks at level 32. A parent without its own
dates spans its children; its progress without its own value is its leaves' progress weighted by
duration (milestones weigh nothing). Every civil day is one equal-width unit, so daylight-saving
days do not change the geometry. Input keeps the first 10,000 records; a localized `limit` notice
reports the rest, and another one appears when `resources` or `columns` exceed
their limit and the current view shows them. Assign a
new array to update.

**Types** (import from `@aceshooting/lyra-ui/components/lr-gantt.js`):

`LyraGanttTask { readonly id: string; readonly title: string; readonly start?: string | number | Date; readonly end?: string | number | Date; readonly milestone?: boolean; readonly parent?: string; readonly resourceId?: string; readonly progress?: number; readonly collapsed?: boolean; readonly critical?: boolean; readonly color?: string; readonly textColor?: string; readonly data?: unknown }`
  (deprecated name with the same fields: `GanttTask { readonly id: string; readonly title: string; readonly start?: string | number | Date; readonly end?: string | number | Date; readonly milestone?: boolean; readonly parent?: string; readonly resourceId?: string; readonly progress?: number; readonly collapsed?: boolean; readonly critical?: boolean; readonly color?: string; readonly textColor?: string; readonly data?: unknown }`)

`LyraGanttDependency { readonly from: string; readonly to: string; readonly type?: LyraGanttDependencyType; readonly data?: unknown }`
  (deprecated name with the same fields: `GanttDependency { readonly from: string; readonly to: string; readonly type?: LyraGanttDependencyType; readonly data?: unknown }`)
with `LyraGanttDependencyType = 'finish-to-start' | 'start-to-start' | 'finish-to-finish' | 'start-to-finish'`.

`LyraGanttResource { readonly id: string; readonly name: string; readonly color?: string; readonly data?: unknown }`
  (deprecated name with the same fields: `GanttResource { readonly id: string; readonly name: string; readonly color?: string; readonly data?: unknown }`)

`LyraGanttColumn { readonly field: LyraGanttColumnField; readonly label?: string; readonly width?: string }`
  (deprecated name with the same fields: `GanttColumn { readonly field: LyraGanttColumnField; readonly label?: string; readonly width?: string }`)
with `LyraGanttColumnField = 'title' | 'start' | 'end' | 'duration' | 'progress' | 'resource'`.

`LyraGanttMoveDetail { readonly task: LyraGanttTask; readonly start: Date; readonly end: Date; readonly previousStart: Date; readonly previousEnd: Date; readonly resourceId?: string; readonly previousResourceId?: string; readonly startDay?: string; readonly endDay?: string }`
  (deprecated name with the same fields: `GanttMoveDetail { readonly task: LyraGanttTask; readonly start: Date; readonly end: Date; readonly previousStart: Date; readonly previousEnd: Date; readonly resourceId?: string; readonly previousResourceId?: string; readonly startDay?: string; readonly endDay?: string }`)

`LyraGanttResizeDetail { readonly task: LyraGanttTask; readonly edge: 'start' | 'end'; readonly start: Date; readonly end: Date; readonly previousStart: Date; readonly previousEnd: Date; readonly startDay?: string; readonly endDay?: string }`
  (deprecated name with the same fields: `GanttResizeDetail { readonly task: LyraGanttTask; readonly edge: 'start' | 'end'; readonly start: Date; readonly end: Date; readonly previousStart: Date; readonly previousEnd: Date; readonly startDay?: string; readonly endDay?: string }`)

**Properties:**

- `dependencies: LyraGanttDependency[] = []` (attribute: false) — orthogonal connectors in
  `view="tasks"` for visible dependencies touching the mounted row window, default type
  `finish-to-start`; dangling endpoints and self-edges are omitted, at most 20,000 are used. A
  violated dependency gets the `dependency-conflict` part and is described as not satisfied. Each
  bar's description lists what it depends on and what it blocks in both views.
- `resources: LyraGanttResource[] = []` (attribute: false) — rows of the resource view, in order (at
  most 1,000); a last "Unassigned" row collects tasks without a known `resourceId`.
- `columns: LyraGanttColumn[] = [{ field: 'title' }, { field: 'start' }, { field: 'end' }]`
  (attribute: false) — at most six from the fixed field set, duplicates dropped; the title column
  is always first. `label` overrides the localized header, `width` is a CSS length.
- `view: 'tasks' | 'resources' = 'tasks'` (reflected) — the task tree, or one row per resource with
  its leaf tasks and milestones packed into lanes.
- `scale: 'hour' | 'day' | 'week' | 'month' | 'quarter' | 'year' = 'day'` (reflected) — the unit of
  the two-tier time header; zooming writes it.
- `rangeStart: string = ''`, `rangeEnd: string = ''` (attributes `range-start`, `range-end`) — ISO
  day or date-time bounds of the chart; empty, invalid or inverted bounds derive the range from the
  tasks (one unit before the unit containing the earliest, two after the unit containing the
  latest).
- `timeZone: string = ''` (attribute `time-zone`) — IANA zone for positions, labels and today;
  empty or unknown uses the runtime's zone.
- `firstDayOfWeek: 'auto' | 'sun' … 'sat' = 'auto'` (attribute `first-day-of-week`) — week ticks
  and snapping; `auto` follows the locale.
- `editable: boolean = false` (reflected) — enables move, resize, progress and reassignment
  requests.
- `selectedKey: string = ''` (attribute `selected-key`) — the selected task; selection writes it.
- `selectedId: string = ''` (attribute `selected-id`) — deprecated; use `selectedKey` (`selected-key`).
- `tableInlineSize: string = ''` (attribute `table-inline-size`) — CSS width of the table; empty
  uses `--lr-gantt-table-inline-size`. The splitter writes it.
- `withoutTable`, `withoutHeader`, `withoutDependencies`, `withoutTodayMarker`,
  `withoutNonWorkingDays: boolean = false` (attributes `without-table`, `without-header`,
  `without-dependencies`, `without-today-marker`, `without-non-working-days`; all reflected). Without the table,
  titles stay available to assistive technology as row headers.
- `accessibleLabel: string = ''` (attribute `aria-label`) — a host `aria-label` wins, else the
  localized "Gantt chart".

**Methods:** `scrollToDate(value, { align?: 'start' | 'center' })`, `scrollToTask(id)` (expands its
ancestors), `expandAll()`, `collapseAll()`. Smooth scrolling stops under reduced motion.

**Events:**

- `lr-task-select` — `{ task }`, the caller's record.
- `lr-task-toggle` — `{ task, expanded }`: a parent row was expanded or collapsed. `*` sends one for each row it expands.
- `lr-task-move-request` — cancelable, `LyraGanttMoveDetail`; in the resource view a vertical move also carries
  `resourceId` and `previousResourceId`.
- `lr-task-resize-request` — cancelable, `LyraGanttResizeDetail`.
- `lr-task-progress-request` — cancelable, `{ task, progress, previousProgress }` (0–1).
- `lr-scale-change` — `{ scale, previousScale }`: zooming changed the scale.
- `lr-range-change` — `{ start: Date, end: Date }`: the visible time span settled after scrolling
  or zooming.
- `lr-table-resize` — `{ inlineSize }`: the splitter resized the table.

Day-task proposals also carry ISO `startDay` and exclusive `endDay`; store those so the record stays
a day task. Unless a listener calls `preventDefault()`, the proposal stays drawn as pending
(`bar-pending` part, `data-pending="true"`) until `tasks` is next assigned; a prevented request
restores the original placement and announces the cancellation. Moving a task never moves its
successors or children.

```js
gantt.addEventListener('lr-task-move-request', (event) => {
  const { task, start, end, startDay, endDay, resourceId } = event.detail;
  const placement = startDay ? { start: startDay, end: endDay } : { start, end };
  gantt.tasks = gantt.tasks.map((item) => item === task
    ? { ...item, ...placement, ...(resourceId ? { resourceId } : {}) }
    : item);
});
```

**Pointer** (`editable`): drag a bar to move it (vertically in the resource view to reassign it),
its `resize-handle-start`/`resize-handle-end` to change an edge, its `progress-handle` to change
progress. The progress handle follows the progress along the bar's lower edge but stops short of the
resize handles, so all three stay reachable at 0% and 100%; an editable chart leaves a little space
below its last row for it. Summary bars and milestones only move. Moves snap per scale (15 minutes at `hour`, an
hour at `day`, a day at `week`/`month`, a week at `quarter`, a month at `year`; day tasks never
finer than a day). A press without movement selects. `pointercancel`, lost pointer capture, Escape,
disconnection and a changed layout (scale, range, direction, table or hidden row) abandon the gesture without an event; dragging near the chart edge scrolls it.
Ctrl or Meta with the wheel zooms around the pointer. New `tasks` during a drag or keyboard pick-up
keep following the same task: it shows the refreshed dates plus the change made so far, and dropping
it untouched requests nothing.

**Keyboard:** the table and chart are one `treegrid` (`grid` in the resource view) with one tab
stop. Arrows move between cells and rows (left/right mirror under RTL); on a parent's title, Right
expands then enters the first child and Left collapses then moves to the parent; Home/End first/last
cell, Ctrl+Home/End first/last row, PageUp/PageDown by a page; Enter selects; `*` expands the row's
siblings; `+`/`-` zoom; `T` scrolls to today. In the resource view Enter or F2 enters a timeline
cell, arrows then move between its bars and Escape returns to the cell. With `editable`, Space
picks the focused bar up: ArrowLeft/ArrowRight move it one snap unit, Shift+ArrowLeft/ArrowRight
change its end, Shift+ArrowUp/ArrowDown change progress by 10%, ArrowUp/ArrowDown reassign it in
the resource view, Space or Enter drop it (requesting the change), Escape or Tab cancel. A start
edge changes only by pointer; a move plus an end change reaches the same placement.

**Virtualization:** in the task view only the visible rows plus five on each side, and the focused
and dragged rows, are mounted; connectors are drawn for visible dependencies touching the mounted
row window.

**Responsive:** below a 40rem allocation the table shows only the title column (the keyboard
skips the hidden columns); below 30rem it narrows and the splitter hides; below 20rem the table
is visually hidden (row headers stay available to assistive technology) and the toolbar is
icon-only. The thresholds measure the host's content box (padding, borders and transforms do not
count) and follow the root font size.

**Forced colors:** bars and milestones keep a border, critical bars a double border, connectors
use `CanvasText` (violated ones stay dashed), and progress, the today line and the selected row use
`Highlight`.

**Slots:** `start`, `end` — toolbar content around the built-in buttons; `empty` — replaces the
localized empty state.

**CSS parts:** `base`, `limit`, `header`, `toolbar`, `zoom-in-button`, `zoom-out-button`,
`today-button`, `button-glyph`, `body`, `table`, `table-header`, `column-header`, `splitter`, `row`
(with `row-selected`), `cell`, `row-header`, `toggle`, `chart`, `timescale`, `timescale-major`,
`timescale-minor`, `tick`, `rows`, `lane`, `non-working`, `bar` (with `bar-summary`,
`bar-critical`, `bar-pending`, `bar-selected`), `bar-label`, `progress`, `progress-handle`,
`resize-handle-start`, `resize-handle-end`, `milestone`, `dependencies`, `dependency` (with
`dependency-conflict`), `today-marker`, `empty`.

**CSS custom properties:** `--lr-gantt-row-block-size` (`var(--lr-icon-button-size)`),
`--lr-gantt-unit-inline-size` (per scale: hour 3rem, day 2.5rem, week 5rem, month 6rem, quarter
8rem, year 10rem), `--lr-gantt-table-inline-size` (`var(--lr-size-20rem)`),
`--lr-gantt-body-max-block-size` (`var(--lr-size-36rem)`), `--lr-gantt-gridline-color`,
`--lr-gantt-non-working-bg`, `--lr-gantt-row-hover-bg`, `--lr-gantt-row-selected-bg`,
`--lr-gantt-bar-bg`, `--lr-gantt-bar-color`, `--lr-gantt-bar-radius`, `--lr-gantt-bar-hover-tint`,
`--lr-gantt-summary-bg`, `--lr-gantt-critical-bg`, `--lr-gantt-progress-bg`,
`--lr-gantt-milestone-bg`, `--lr-gantt-dependency-color`, `--lr-gantt-dependency-conflict-color`,
`--lr-gantt-today-color`, `--lr-gantt-splitter-hover-bg`, `--lr-gantt-button-hover-bg`.

Bar text: `textColor` wins; otherwise a bar with a `color` gets a readable foreground derived from
its fill.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-gantt.js';
</script>

<lr-gantt time-zone="Europe/Paris" editable></lr-gantt>
<script type="module">
  const gantt = document.querySelector('lr-gantt');
  gantt.tasks = [
    { id: 'plan', title: 'Plan' },
    { id: 'spec', title: 'Write spec', parent: 'plan', start: '2026-03-02', end: '2026-03-05', progress: 1 },
    { id: 'review', title: 'Review', parent: 'plan', start: '2026-03-05', end: '2026-03-07' },
    { id: 'ship', title: 'Ship', start: '2026-03-09', milestone: true },
  ];
  gantt.dependencies = [{ from: 'spec', to: 'review' }, { from: 'review', to: 'ship' }];
</script>
```
