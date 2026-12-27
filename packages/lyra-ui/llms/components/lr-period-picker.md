<!-- GENERATED from llms/forms/lr-period-picker.md -->

# `lr-period-picker`

- **Import** `import '@aceshooting/lyra-ui/components/lr-period-picker.js';` (stable alias, registers tag)
- **Class** `LyraPeriodPicker`, unregistered from `@aceshooting/lyra-ui/components/forms/period-picker/period-picker.class.js`
- **Family** `components/forms/` [siblings](../index.md)
- **Status** `experimental` since `34.0.0` — [maturity and deprecation policy](../shared/imports-and-registration.md)
- **Release history** [CHANGELOG.md](../../CHANGELOG.md)
- **Deprecations** none
- **Optional peers** none
- **Themeable via** 35 parts, 20 custom properties — see `@csspart`/`@cssprop` below
- **Tokens by part** (prefer these over a `::part()` rule) `trigger`: `--lr-period-picker-trigger-inline-size`
- [Shared guides](../index.md#library-wide-topics)

---

## `lr-period-picker`

Set `timeZone` (attribute `time-zone`) to an IANA reporting zone. An empty value uses the browser zone. `valueAsDate` reads the
period's first day and assigning an instant selects a day period. `valueAsRange` reads the
resolved bounds, including the final millisecond of the end day in a named zone. Assign two
instants to select a custom range. The zone also determines today and the to-date cutoff.
An explicit ISO `today` overrides the clock.

A dashboard period navigator, `‹ November 2026 ›`: previous and next buttons around a trigger that
names the current reporting period. The trigger opens a dialog with the granularity list on its
start side (All time, Yearly, Monthly, Weekly, Daily, Custom range) and, beside it, an
`lr-date-picker` matching the pressed granularity: a year grid, a month grid with year paging, a
week-selecting day grid, a day grid, or a range calendar with editable start and end dates and an Apply button. The day, week and custom views have month and year dropdowns. Each custom endpoint uses labelled day, month and year fields in the effective locale’s order. The calendar and typed values share ISO dates. An incomplete or out-of-bounds endpoint, or an end before the start, disables Apply. The date picker
registers the first time the dialog opens. Not form-associated: like `lr-date-picker` it navigates
a reporting period rather than filling a labelled field, so it has no label/hint/error chrome and
emits only `lr-change-request`/`lr-change`; persist `value` and restore it by assignment.

**Value string** — `value` (reflected) holds one compact, unambiguous period:

| Form | Example | Period |
|---|---|---|
| `all` | `all` | everything; `period` resolves its ends to `min`/`max` (or `null`) |
| `year:YYYY` | `year:2026` | 2026-01-01 to 2026-12-31 |
| `month:YYYY-MM` | `month:2026-11` | 2026-11-01 to 2026-11-30 |
| `week:YYYY-MM-DD` | `week:2026-11-23` | the week starting that day under the effective `first-day-of-week` |
| `day:YYYY-MM-DD` | `day:2026-11-30` | that day |
| `custom:YYYY-MM-DD/YYYY-MM-DD` | `custom:2026-01-05/2026-03-01` | the inclusive range |

Parsing is lenient: the prefix's case and surrounding whitespace are ignored, `yearly`, `monthly`,
`weekly`, `daily` and `range` are accepted as prefixes, a coarser prefix reads the period containing
a finer date (`year:2026-11-05`), a week reads the week containing any of its days
(cut at 0000-01-01 and 9999-12-31), reversed custom
endpoints are swapped, and a bare `2026`, `2026-11`, `2026-11-30` or `a/b` infers its granularity.
Anything else (impossible dates included) means no period: the trigger shows "Select period" and
stepping is unavailable. Commits always write the canonical form.

**Properties:**

- `value: string = ''` (reflected) — the period string above; programmatic writes are silent
- `period: LyraPeriod | null` (attribute: false) — the resolved `{ granularity, start, end }` with
  inclusive ISO days: `all` takes `min`/`max` (or `null` for an open end) and `to-date` clamps the
  end. Assigning an object normalizes it through the same parser and writes `value` silently
- `granularities: string = 'all year month week day custom'` — the offered granularities, in order,
  space- or comma-separated; unknown tokens are ignored and an empty list offers all six
- `min: string = ''`, `max: string = ''` (reflected) — ISO day bounds passed to the date picker (out
  of range years, months and days are disabled); previous is unavailable once the previous period
  would end before `min`, next once the next period would start after `max`
- `toDate: boolean = false` (attribute `to-date`, reflected) — "to date" periods: a period
  containing today (or `max`, when earlier) ends there, `all` ends there, and stepping and picking
  stop there
- `today: string = ''` (reflected) — ISO day overriding what counts as today
- `firstDayOfWeek: LyraDatePickerFirstDayOfWeek = 'auto'` (attribute `first-day-of-week`, reflected)
  — `sun`..`sat` or `auto` (the effective locale's first day); decides week periods
- `withWeekNumbers: boolean = false` (attribute `with-week-numbers`, reflected) — shows ISO week
  numbers beside the weekly picker
- `withoutSteps: boolean = false` (attribute `without-steps`, reflected) — omits both step
  buttons. The trigger and bounded `step()` method remain available.
- `disabled: boolean = false` (reflected) — disables the steps and the trigger and closes the dialog
- `formatLabel?: LyraPeriodLabelFormatter` (attribute: false) — `(period, defaultLabel) => string`;
  replaces the trigger text and the step announcement. A formatter that throws or returns a
  non-string keeps the built-in label

Removing `granularities`, `min`, `max`, `time-zone`, `today` or `first-day-of-week` restores the
declared default. `updateComplete` includes the date picker's registration when the dialog first
opens.

The built-in label formats through `Intl` in the effective locale: `2026`, `November 2026`,
`Week 48, 23–29 Nov 2026` (the ISO week number of the week's first day, as the date picker numbers
its rows, through the shared `calendarWeekLabel` message), `Mon 30 Nov 2026`, a formatted range for
a custom period, and "All time".

**Interaction:** one pick commits and closes for year, month, week and day; All time commits on
press; a custom range commits on Apply. Each granularity opens on the period holding the current
period's reported end (after `to-date`, clamped to `min`/`max`), and Custom range starts from its
reported first and last day: with `to-date` on 20 Nov 2026, `year:2026` switches to November 2026,
the week holding 20 Nov, or an applicable 1 Jan–20 Nov range. Previous and next move the period by
its own length (a custom range by its length in days) and are unavailable for `all`. Each step is
announced politely.
The dialog focuses the pressed granularity on open; Escape and an outside press close it and return
focus to the trigger. The step chevrons mirror under RTL through their wrapping parts.

**Methods:** `step(direction: -1 | 1): boolean` — steps as the buttons do (request, change,
announcement); `false` when the step is unavailable or was vetoed. `focus(options?)` and `click()` forward to the trigger. `blur()` releases focus from the active control in the navigator.

**Events:**

- `lr-change-request` (cancelable) — `detail: { value, period, previousValue, previousPeriod }` for a
  step or a pick, while `value` still holds the current period. `preventDefault()` keeps it and
  suppresses `lr-change`; a listener may instead answer by assigning `value` itself. A listener that
  disables, removes or adopts the picker withdraws the request: nothing commits
- `lr-change` — the same detail after `value` changed

The custom endpoint fields' own value and validity events (`lr-invalid` included) stay inside the picker.

**Helpers:** `parsePeriodValue(text, firstDayOfWeek?)`, `formatPeriodValue(period)` and
`shiftPeriod(period, steps, firstDayOfWeek?)` are pure and exported for persistence and server code
(`firstDayOfWeek` is 0 = Sunday … 6 = Saturday). `LYRA_PERIOD_GRANULARITIES` lists the six
granularities in menu order.

**CSS parts:** `base` (the `role="group"`, named by a host `aria-label`, else "Period"), `previous`,
`next`, `previous-icon`, `next-icon`, `trigger`, `label`, `caret`, `popup` (the `role="dialog"`),
`granularities`, `granularity`, `granularity-pressed`, `panel`, `endpoint`, `endpoint-start`,
`endpoint-end`, `date-picker`, `apply`, and `load-error` with its `load-retry` button, shown when the
calendar code cannot be loaded. The composed `<lr-date-picker>` forwards its primary
surfaces through `exportparts` as `picker-header`, `picker-grid`, `picker-day`,
`picker-day-selected`, `picker-day-today`, `picker-day-range-start`, `picker-day-range-end`,
`picker-day-range-inner`, `picker-view-grid`, `picker-view-item`, and `picker-view-item-selected`;
the custom-range `<lr-known-date>` endpoints forward `endpoint-fields`, `endpoint-field`,
`endpoint-label`, and `endpoint-input`.

**CSS custom properties:**

- `--lr-period-picker-gap` (default `var(--lr-space-2xs)`): gap between the buttons
- `--lr-period-picker-radius` (default `var(--lr-radius)`): corner radius of every button
- `--lr-period-picker-hover-bg` (default `var(--lr-color-brand-quiet)`): hover background of every
  button; unset, the pressed granularity mixes its hover from its own fill
- `--lr-period-picker-pressed-bg` (default `var(--lr-color-brand-quiet)`): pressed granularity fill
- `--lr-period-picker-pressed-color` (default `var(--lr-color-brand)`): pressed granularity text
- `--lr-overlay-surface`, `--lr-overlay-border`, `--lr-overlay-radius`: the shared floating-surface
  fill (default `var(--lr-color-surface-container-high)`), edge (default `var(--lr-color-border)`,
  the form-control tier) and corner radius (default `var(--lr-radius-container)`) of the dialog
- `--lr-overlay-shadow-anchored` (default `var(--lr-shadow-m)`): elevation of the anchored dialog
- `--lr-positioning-strategy`: cascading `absolute`/`fixed` override for the dialog's `fixed`
  default, read from computed style each time it opens; an unrecognized value falls back to `fixed`
- `--lr-period-picker-trigger-inline-size` (default `auto`): inline size of `[part='trigger']`; set
  `100%` for a full-width trigger
- `--lr-period-picker-trigger-min-inline-size` (default `var(--lr-size-8rem)`): the trigger's
  minimum inline size; narrow containers shrink it to fit
- `--lr-period-picker-trigger-gap` (default `var(--lr-space-xs)`): gap between the label and caret inside the trigger
- `--lr-period-picker-trigger-font-size` (default `inherit`) and
  `--lr-period-picker-trigger-font-weight` (default `var(--lr-font-weight-semibold)`): trigger typography
- `--lr-period-picker-control-min-block-size` (default `0px`): minimum block size of the trigger and
  the previous/next buttons; never below `--lr-icon-button-size`
- `--lr-period-picker-label-white-space` (default `nowrap`; `normal` wraps a long label with
  `overflow-wrap: anywhere`) and
  `--lr-period-picker-label-line-height` (default `inherit`): the period label
- `--lr-period-picker-popup-max-inline-size` (default `var(--lr-size-36rem)`): maximum dialog width. The popup shifts within its available space to keep the granularity list beside the calendar, and stacks them when they no longer fit.
- `--lr-period-picker-panel-min-inline-size` (default `var(--lr-size-20rem)`): preferred minimum inline size of the calendar panel before stacking below the granularity list.

**Custom states:** `open` while the dialog is open.

```html
<script type="module">
  import '@aceshooting/lyra-ui/components/lr-period-picker.js';
</script>

<lr-period-picker value="month:2026-11" min="2024-01-01" to-date></lr-period-picker>
<script type="module">
  const picker = document.querySelector('lr-period-picker');
  picker.addEventListener('lr-change', (event) => {
    const { start, end } = event.detail.period ?? {};
    loadDashboard(start, end);
  });
</script>
```
