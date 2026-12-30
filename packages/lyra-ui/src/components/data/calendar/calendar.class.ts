import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { html, isServer, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { property, state } from 'lit/decorators.js';
import { blankNumberConverter, literalSetConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { styleMap } from '../../../internal/style-map.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import {
  addMonths,
  addMonthsClampingDay,
  clampDate,
  dateTimeFormat,
  formatISO,
  localDate,
  monthMatrix,
  parseISO,
  resolveFirstDayOfWeek,
  utcDate,
  weekdayLabels,
} from '../../../internal/calendar-core.js';
import type { LyraDatePickerFirstDayOfWeek } from '../../forms/date-picker/date-picker.class.js';
import { isRuntimeArray, isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { eventLocalIsoDay } from '../../../internal/calendar-event-time.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { styles } from './calendar.styles.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { SettledAnnouncements } from '../../../internal/settled-announcement.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  projectStringList,
  readOwnDataValue,
} from '../../../internal/data-descriptors.js';
import { bdi } from '../../../internal/bidi.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import { ReadableForegroundResolver as EventForegroundResolver } from '../../../internal/readable-foreground.js';
import { chevronIcon } from '../../../internal/icons.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_calendarDayEvents, LYRA_DEFAULT_calendarEmpty, LYRA_DEFAULT_calendarEventsOverflow, LYRA_DEFAULT_calendarInputLimit, LYRA_DEFAULT_calendarLabel, LYRA_DEFAULT_calendarNextMonth, LYRA_DEFAULT_calendarNextYear, LYRA_DEFAULT_calendarOpenMonth, LYRA_DEFAULT_calendarPreviousMonth, LYRA_DEFAULT_calendarPreviousYear } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_calendarWeekLabel } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface CalendarEvent {
  readonly id?: string;
  readonly date: string | number | Date;
  readonly title: string;
  /** Event fill (any CSS color). Without `textColor`, a readable foreground is derived from it. */
  readonly color?: string;
  /** Event text color (any CSS color). Defaults to a foreground derived from `color`, else `--lr-calendar-event-color`. */
  readonly textColor?: string;
  readonly data?: unknown;
}

/** Facts about one rendered day cell, passed to the `dayContent` and `dayParts` callbacks. */
export interface LyraCalendarDayContext {
  /** The day as an ISO `YYYY-MM-DD` string. */
  readonly date: string;
  /** The day belongs to an adjacent month shown to fill the 6-week grid. */
  readonly outside: boolean;
  /** The day is today. */
  readonly today: boolean;
  /** The day is the selected `value`. */
  readonly selected: boolean;
  /** The caller's events on this day (original identities, every one, not just the rendered four). */
  readonly events: readonly CalendarEvent[];
}

/** Renders extra content under a month- or year-view day number; return `null`/`undefined` for none. */
export type LyraCalendarDayContent = (date: Date, context: LyraCalendarDayContext) => unknown;

/** Facts about one year-view mini-month, passed to the `monthContent` callback. */
export interface LyraCalendarMonthContext {
  /** The month's first day as an ISO `YYYY-MM-DD` string. */
  readonly date: string;
  /** The month contains today. */
  readonly today: boolean;
  /** The month contains the selected `value`. */
  readonly selected: boolean;
  /** The caller's events in this month (original identities, in input order). */
  readonly events: readonly CalendarEvent[];
}

/** Renders content under a year-view mini-month heading; return `null`/`undefined` for none. */
export type LyraCalendarMonthContent = (month: Date, context: LyraCalendarMonthContext) => unknown;
export interface LyraCalendarEventMap {
  'lr-date-select': CustomEvent<{ date: string }>;
  'lr-event-select': CustomEvent<{ event: CalendarEvent }>;
  'lr-week-select': CustomEvent<{ start: string; end: string }>;
  'lr-month-change': CustomEvent<{ viewDate: string }>;
  'lr-month-select': CustomEvent<{ viewDate: string }>;
  'lr-year-change': CustomEvent<{ year: number; viewDate: string }>;
}
const monthStart = (date: Date): Date => localDate(date.getFullYear(), date.getMonth(), 1);

/** The first candidate that parses as an ISO day within `[first, last]` (and optional `[min, max]`), in canonical form. */
function firstDayWithin(
  candidates: readonly string[],
  first: Date,
  last: Date,
  bounds?: { readonly min?: Date; readonly max?: Date },
): string | undefined {
  for (const candidate of candidates) {
    const date = parseISO(candidate);
    if (!date || date < first || date > last) continue;
    if (bounds?.min && date < bounds.min) continue;
    if (bounds?.max && date > bounds.max) continue;
    return formatISO(date);
  }
  return undefined;
}

/** First day inside `[first, last]` that also satisfies `[min, max]`, if any. */
function firstEnabledDay(
  first: Date,
  last: Date,
  bounds: { readonly min?: Date; readonly max?: Date },
): string | undefined {
  const start = bounds.min && bounds.min > first ? bounds.min : first;
  const end = bounds.max && bounds.max < last ? bounds.max : last;
  if (start > end) return undefined;
  return formatISO(start);
}

/** Caps how many event buttons mount inside one day cell of the month grid before the rest
 *  collapse behind a localized "+N more" notice. A day cell has little vertical room (see
 *  `--lr-calendar-day-min-block-size`), so unlike this library's list-shaped 500-row render
 *  ceilings this stays small on purpose. */
const MAX_DAY_CELL_EVENTS = 4;
/** Formatted day labels kept per locale before the memo starts over (several years of browsing). */
const MAX_DAY_LABELS = 2000;
const MAX_DAY_PARTS = 8;
const DAY_PART_TOKEN = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/u;
/** Caps how many event buttons mount in agenda view for the visible month before the rest
 *  collapse behind a localized "+N more" notice. Agenda view has no per-cell space constraint, so
 *  this matches the 500-row ceiling used by every other bounded list in this library (e.g.
 *  `lr-task-list`'s `MAX_RENDERED_TASKS`). */
const MAX_AGENDA_EVENTS = 500;
/** Descendants of caller day content whose own click must not also select the day. */
const INTERACTIVE_CONTENT = 'a[href], button, input, select, textarea, summary, label, [contenteditable]:not([contenteditable="false"])';

interface CanonicalCalendarEvent {
  readonly color?: string;
  readonly textColor?: string;
  readonly date: string;
  /** The day plus the event's `id`, or its title when it has none. */
  readonly key: string;
  readonly source: CalendarEvent;
  readonly title: string;
}

/** The day number and full date of one day cell. */
type DayLabels = (date: Date, iso: string) => readonly [number: string, full: string];

/** What every day cell of one rendered grid shares. */
interface DayCellContext {
  readonly today: string;
  /** The ISO day holding the roving tab stop. */
  readonly anchor: string | undefined;
  /** `value` in canonical ISO form, or empty. */
  readonly selected: string;
  readonly labels: DayLabels;
  readonly formatNumber: Intl.NumberFormat;
  readonly events: ReadonlyMap<string, readonly CanonicalCalendarEvent[]>;
  /** Year-view cells show an event count instead of event buttons. */
  readonly compact: boolean;
  readonly bounds: { readonly min?: Date; readonly max?: Date };
}

const canonicalEventSnapshots = new WeakMap<
  readonly unknown[],
  readonly CanonicalCalendarEvent[]
>();
const EMPTY_EVENTS: readonly CanonicalCalendarEvent[] = Object.freeze([]);

/** Copies only fields rendered by the calendar; the original event stays opaque and is emitted by identity. */
function projectCalendarEvent(value: unknown): CanonicalCalendarEvent | undefined {
  if (!isSafeNonArrayObject(value)) return undefined;
  const date = getOwnDataDescriptor(value, 'date');
  const title = getOwnDataDescriptor(value, 'title');
  const color = getOwnDataDescriptor(value, 'color');
  const textColor = getOwnDataDescriptor(value, 'textColor');
  if (
    date === MISSING_OWN_DATA_DESCRIPTOR ||
    date === UNSAFE_OWN_DATA_DESCRIPTOR ||
    title === MISSING_OWN_DATA_DESCRIPTOR ||
    title === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof title.value !== 'string' ||
    title.value.trim().length === 0
  )
    return undefined;
  const normalizedDate = eventLocalIsoDay(date.value);
  if (!normalizedDate) return undefined;
  const id = readOwnDataValue(value, 'id');
  return Object.freeze({
    source: value as CalendarEvent & Record<string, unknown>,
    date: normalizedDate,
    key: `${normalizedDate}\u0000${typeof id === 'string' && id.trim() ? `id\u0000${id}` : `title\u0000${title.value}`}`,
    title: title.value,
    color:
      color === MISSING_OWN_DATA_DESCRIPTOR ||
      color === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof color.value !== 'string'
        ? undefined
        : color.value,
    textColor:
      textColor === MISSING_OWN_DATA_DESCRIPTOR ||
      textColor === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof textColor.value !== 'string'
        ? undefined
        : textColor.value,
  });
}

function canonicalCalendarEvents(
  values: unknown
): readonly CanonicalCalendarEvent[] {
  if (!isRuntimeArray(values)) return EMPTY_EVENTS;
  const cached = canonicalEventSnapshots.get(values);
  if (cached) return cached;
  const projected: CanonicalCalendarEvent[] = [];
  for (const value of values) {
    const event = projectCalendarEvent(value);
    if (event) projected.push(event);
  }
  const snapshot = Object.freeze(projected);
  canonicalEventSnapshots.set(values, snapshot);
  return snapshot;
}

/** Calendar presentation modes. */
export type CalendarView = 'month' | 'agenda' | 'year';
const CALENDAR_VIEW = literalSetConverter<CalendarView>(['month', 'agenda', 'year'], 'month');

/** Year-view day-cell rendering modes. */
export type LyraCalendarYearDayMode = 'default' | 'custom';
const CALENDAR_YEAR_DAY_MODE = literalSetConverter<LyraCalendarYearDayMode>(['default', 'custom'], 'default');

/** The shared closed weekday vocabulary `lr-date-picker`/`lr-date-input` already accept
 *  (`'auto'`, then `'sun'` through `'sat'`) -- reusing {@link LyraDatePickerFirstDayOfWeek}
 *  instead of a parallel string union. */
export type LyraCalendarFirstDayOfWeek = LyraDatePickerFirstDayOfWeek;

/** The first day (`YYYY-MM-DD`) of this browser's current month. */
const currentMonth = (): string => formatISO(new Date()).slice(0, 7) + '-01';

/** `<lr-calendar>` — responsive calendar with month, agenda, and year views.
 *
 * Month-view event markers are real buttons inside each focusable gridcell, so
 * keyboard users can activate individual events without switching views. Each gridcell is named
 * from its content: the visible day number, a visually hidden full date, then any day content,
 * event titles and overflow notice, so the visible text stays in the accessible name. In the day grid the
 * arrows move by day/week (mirrored under RTL), PageUp/PageDown by month, and Home/End to the
 * first/last day of the month, like `lr-date-picker`.
 * Year view displays twelve compact month grids with a single roving day tab stop, a compact event
 * count, month drill-down buttons and a shared legend slot. Agenda view renders events as full-width buttons. Early ISO dates retain their
 * authored local year in month rendering and navigation. Dates use the Gregorian calendar with
 * localized names and digits. Navigation and selection stay within ISO years 0000–9999. Colored agenda actions keep their
 * foreground/background pairing during hover and press.
 *
 * Event text: an event's `textColor` wins; otherwise an event with a `color` gets a foreground
 * derived from its resolved fill (the theme's on-brand or text color when either reaches 4.5:1,
 * else white or black, whichever contrasts more; a translucent fill is judged over
 * `--lr-color-surface`), re-derived on theme changes or `refreshTheme()`. Events with neither use
 * `--lr-calendar-event-bg`/`--lr-calendar-event-color` in month view.
 *
 * `dayContent` (JS only, default unset) renders caller content in a `[part="day-content"]` block
 * under each month- or year-view day number (agenda view has no day cells). The content joins the cell's
 * accessible name after the day number and full date; clicking the content selects
 * the day unless the click lands on an interactive descendant or calls `preventDefault()`. Keep
 * the content non-interactive: arrow keys move between cells, not into them.
 *
 * `monthContent` (JS only, default unset) renders caller content in a `[part="month-content"]` block
 * under each year-view mini-month heading, for example a per-month summary line. The block is the
 * accessible description of that month's heading button, so screen readers announce the summary
 * with the month name; keep it short, textual and non-interactive.
 *
 * `without-header` removes the whole header (navigation buttons and the month or year title) for an
 * application that renders its own; the calendar keeps its accessible name, and each grid keeps its
 * month name.
 *
 * Events retain at most the first 10,000 entries as detached readonly sequences; records retain
 * caller identity without deep cloning. The limit notice discloses omitted input in either view.
 * Public collection properties take bounded, detached readonly sequences. Calendar-only fields
 * are projected from own data descriptors once per assignment; `lr-event-select` retains the
 * caller's original event identity. Create a new collection and reassign it after changes;
 * mutating the assigned array does not update the view.
 *
 * At most 4 events render as `[part="event"]` buttons inside a single month-view day cell, and at
 * most 500 events render as `[part="agenda-event"]` buttons in agenda view; either ceiling past
 * that count renders a localized `[part="event-limit"]`/`[part="agenda-limit"]` "+N more" notice
 * rather than mounting an unbounded number of buttons.
 *
 * `firstDayOfWeek` defaults to `'auto'`, deriving the week start from `effectiveLocale` (via the
 * shared `resolveFirstDayOfWeek()` contract also used by `lr-date-picker`/`lr-date-input`), and
 * also accepts one of the shared weekday-name tokens (`'sun'` through `'sat'`) for an explicit,
 * locale-independent week start.
 *
 * @customElement lr-calendar
 * @event lr-date-select - A calendar date was selected.
 * @event lr-event-select - An event was selected.
 * @event lr-week-select - A week button was activated. Detail contains the inclusive ISO dates `{ start, end }`.
 * @event lr-month-change - The visible month changed. Detail: `{ viewDate: string }`.
 * @event lr-month-select - A month header in year view opened its month. Detail: `{ viewDate: string }`.
 * @event lr-year-change - The year navigation changed the displayed year. Detail: `{ year: number, viewDate: string }`.
 * @slot legend - Caller-owned key displayed after the twelve month grids in year view.
 * @csspart year - The responsive collection of month grids in year view.
 * @csspart year-month - A single month and its heading in year view.
 * @csspart month-select - A year-view heading button that opens its month.
 * @csspart month-content - Caller content rendered by `monthContent` under a year-view month heading.
 * @csspart year-blank - A non-interactive placeholder outside its mini-month.
 * @csspart year-event-count - A compact date cell's event count.
 * @csspart legend - The slot for the year-view legend.
 * @csspart limit - Input admission limit notice.
 * @csspart header - Calendar header.
 * @csspart navigation - Wrapper around both month-navigation controls and the title.
 * @csspart nav - Either month-navigation button.
 * @csspart previous-button - Previous-month button.
 * @csspart next-button - Next-month button.
 * @csspart nav-glyph - The previous/next chevron glyph, mirrored under RTL.
 * @csspart title - The header's month/year title.
 * @csspart weekdays - Weekday header row.
 * @csspart weekday - One weekday header cell.
 * @csspart grid - Month grid.
 * @csspart week - One week row within the month grid.
 * @csspart week-number - Month-view button for selecting the displayed week.
 * @csspart day - Day cell.
 * @csspart date - The day-of-month number inside a day cell.
 * @csspart day-content - Caller content rendered by `dayContent` under the day number.
 * @csspart event - Event marker.
 * @csspart event-limit - Localized "+N more" notice shown in a day cell whose events exceed the
 *   4-event per-cell render ceiling.
 * @csspart agenda - Agenda list.
 * @csspart agenda-event - One focusable event button in agenda view (`view="agenda"` only).
 * @csspart agenda-limit - Localized "+N more" notice shown in agenda view when the visible month's
 *   events exceed the 500-event render ceiling.
 * @csspart empty - The agenda view's localized "no events" message.
 * @cssprop [--lr-calendar-nav-hover-bg=var(--lr-color-brand-quiet)] - Month-navigation hover background.
 * @cssprop [--lr-calendar-nav-active-bg=color-mix(in oklab, var(--lr-calendar-nav-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Month-navigation pressed background.
 * @cssprop [--lr-calendar-day-hover-bg=color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-hover))] - Day hover background; the default is a neutral step distinct from the selected fill.
 * @cssprop [--lr-calendar-day-active-bg=color-mix(in oklab, var(--lr-calendar-day-hover-bg, color-mix(in oklab, var(--lr-color-surface), var(--lr-color-mix-partner) var(--lr-color-mix-hover))), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Day pressed background.
 * @cssprop [--lr-calendar-event-bg=var(--lr-color-brand)] - Month-view event fill for events without a `color`.
 * @cssprop [--lr-calendar-event-color=var(--lr-color-on-brand)] - Month-view event text color for events without a `color` or `textColor`.
 * @cssprop --lr-calendar-event-hover-tint - Tint over a month-view event while hovered.
 * @cssprop [--lr-calendar-agenda-event-hover-bg=var(--lr-color-brand-quiet)] - Agenda-event hover background override; without one, colored events retain their event fill.
 * @cssprop [--lr-calendar-agenda-event-active-bg=color-mix(in oklab, var(--lr-calendar-agenda-event-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Agenda-event pressed background override; without one, colored events retain their event fill.
 * @cssprop [--lr-calendar-day-padding=var(--lr-space-xs)] - Padding of a month-view day cell.
 * @cssprop [--lr-calendar-weekday-padding=var(--lr-space-xs)] - Padding of a month-view weekday header cell.
 * @cssprop [--lr-calendar-year-month-padding=0] - Padding of each mini-month card in year view.
 * @cssprop [--lr-calendar-year-day-padding=var(--lr-space-2xs)] - Padding of a year-view day or blank cell (defaults to `0` on full-cell custom year days).
 * @cssprop [--lr-calendar-year-weekday-padding=var(--lr-space-2xs)] - Padding of a year-view weekday header cell.
 * @cssprop [--lr-calendar-day-min-block-size=var(--lr-size-6rem)] - Minimum block size of a day cell.
 * @cssprop [--lr-calendar-day-min-block-size-narrow=var(--lr-size-4rem)] - Minimum block size of a day cell once the host is narrower than 28rem.
 * @cssprop [--lr-calendar-day-selected-bg=var(--lr-color-brand-quiet)] - Background of a selected day cell, decoupled from the shared token also driving the nav-button/agenda-event hover background.
 * @cssprop [--lr-calendar-day-outside-color=var(--lr-color-text-quiet)] - Text color of an adjacent-month day cell.
 * @cssprop [--lr-calendar-day-outside-bg=var(--lr-color-surface)] - Background of an adjacent-month day cell.
 * @cssprop [--lr-calendar-day-today-outline-color=var(--lr-color-brand)] - Outline color of today's day cell.
 * @status stable
 * @since 4.0.0
 */
export class LyraCalendar extends LyraElement<LyraCalendarEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    calendarDayEvents: LYRA_DEFAULT_calendarDayEvents,
    calendarEmpty: LYRA_DEFAULT_calendarEmpty,
    calendarEventsOverflow: LYRA_DEFAULT_calendarEventsOverflow,
    calendarInputLimit: LYRA_DEFAULT_calendarInputLimit,
    calendarLabel: LYRA_DEFAULT_calendarLabel,
    calendarNextMonth: LYRA_DEFAULT_calendarNextMonth,
    calendarNextYear: LYRA_DEFAULT_calendarNextYear,
    calendarOpenMonth: LYRA_DEFAULT_calendarOpenMonth,
    calendarPreviousMonth: LYRA_DEFAULT_calendarPreviousMonth,
    calendarPreviousYear: LYRA_DEFAULT_calendarPreviousYear,
    calendarWeekLabel: LYRA_DEFAULT_calendarWeekLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;

  protected static override readonly ownedCollectionProperties = Object.freeze(['events']);
  /** Each `CalendarEvent` is caller-owned data (often correlated back to a caller-side record via
   *  `id`/`data`, or matched by reference in an imperative callback) -- only the sequence itself
   *  is bounded/detached/frozen; the emitted `lr-event-select` detail must carry the exact object
   *  the caller passed in `events`, not a structural clone. */
  protected static override readonly identityCollectionProperties = Object.freeze(['events']);

  static override styles = [LyraElement.styles, srOnly, styles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    showWeekNumbers: 'withWeekNumbers',
  };
  /** Assign a new array to update: mutating an array and assigning it again does not. */
  @property({ attribute: false }) events: readonly CalendarEvent[] = [];
  /** Selected date as an ISO `YYYY-MM-DD` string; empty when no date is selected. Activating a day sets it. */
  @property({ converter: declaredDefaultConverter('') }) value = '';
  /** Earliest navigable and selectable ISO `YYYY-MM-DD` date. Blank, unparseable, or reversed bounds leave the lower limit unset. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) min = '';
  /** Latest navigable and selectable ISO `YYYY-MM-DD` date. Blank, unparseable, or reversed bounds leave the upper limit unset. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) max = '';
  /** Visible month or year as an ISO day (attribute `view-date`). Defaults to the first day of the current month. */
  @property({ attribute: 'view-date', converter: { fromAttribute: (value) => value ?? currentMonth() } }) viewDate: string = currentMonth();
  /** Displayed Gregorian year, derived from `viewDate`. Setting a year from 0 to 9999 changes
   *  `viewDate` to January 1 of that year. Invalid and blank writes are ignored.
   *  @default new Date().getFullYear()
   */
  @property({ converter: blankNumberConverter(undefined) })
  get year(): number { return this.viewStart.getFullYear(); }
  set year(value: number | undefined) {
    if (value === undefined || value !== finiteInteger(value, 0, 0, 9999)) return;
    this.viewDate = formatISO(localDate(value));
  }
  /** Remove the month-navigation buttons and center the title when another control sets `viewDate`. */
  @property({ attribute: 'without-navigation', type: Boolean, reflect: true }) withoutNavigation = false;
  /** Remove the whole header (navigation buttons and the month or year title), for an application that renders its own. */
  @property({ attribute: 'without-header', type: Boolean, reflect: true }) withoutHeader = false;
  /** Hides the visible day-of-month number inside each day cell while keeping the full date accessible to assistive technology. */
  @property({ attribute: 'without-day-number', type: Boolean, reflect: true }) withoutDayNumber = false;
  /** Show numbered week buttons in the month grid. Week one contains January 4. */
  @property({ attribute: 'with-week-numbers', type: Boolean, reflect: true }) withWeekNumbers = false;
  /** Shows week numbers. @deprecated Use `with-week-numbers` (`withWeekNumbers`). */
  @property({ attribute: 'show-week-numbers', type: Boolean }) showWeekNumbers = false;
  /** Presentation: `'month'` (default) renders a day grid, `'agenda'` a chronological event list, and `'year'` a compact grid of twelve months. */
  @property({ reflect: true, converter: CALENDAR_VIEW })
  view: CalendarView = 'month';
  /** Year-view day rendering mode: `'default'` shows the day number, optional `dayContent` and event count;
   *  `'custom'` lets `dayContent` occupy the entire year-day cell without the built-in day number or visible
   *  event count while keeping the visually hidden full date and event count for assistive technology.
   *  Falls back to the default layout on days where `dayContent` is unset or returns nothing. */
  @property({ attribute: 'year-day-mode', reflect: true, converter: CALENDAR_YEAR_DAY_MODE })
  yearDayMode: LyraCalendarYearDayMode = 'default';
  /** First day of the week: `'auto'` (default) derives it from the effective locale; `'sun'` through `'sat'` pins it explicitly. */
  @property({ attribute: 'first-day-of-week', converter: declaredDefaultConverter('auto') })
  firstDayOfWeek: LyraCalendarFirstDayOfWeek = 'auto';
  /** Optional JavaScript renderer for extra content under each month- or year-view day number, called with a
   *  copy of the day's `Date` and a {@link LyraCalendarDayContext}. Return `null`/`undefined` for
   *  none; a throwing renderer leaves that day without content. Default: unset (no content). */
  @property({ attribute: false }) dayContent?: LyraCalendarDayContent;
  /** Adds CSS parts to a month- or year-view day cell. Receives a copy of the local date and the same
   * context as `dayContent`, with the ISO date in `context.date`. The base `day` part always
   * remains. Up to the first eight array entries are inspected. Tokens can have up to 64 ASCII
   * letters, digits, underscores or hyphens, starting with a letter or underscore. Duplicate and
   * invalid tokens are ignored. An absent, throwing or unreadable result leaves just `day`. */
  @property({ attribute: false })
  dayParts?: (date: Date, context: LyraCalendarDayContext) => readonly string[] | null | undefined;
  /** Optional JavaScript renderer for content under each year-view mini-month heading, called with
   *  a copy of the month's first day and a {@link LyraCalendarMonthContext}. The rendered block
   *  describes the month's heading button. Return `null`/`undefined` for none; a throwing renderer
   *  leaves that month without content. Default: unset (no content). */
  @property({ attribute: false }) monthContent?: LyraCalendarMonthContent;
  /** Accessible name of the calendar (attribute `aria-label`). A host `aria-label` wins; when absent, the localized default label is used. */
  @property({ attribute: 'aria-label', converter: optionalStringConverter }) accessibleLabel?: string;
  @state() private focusedDate = '';
  /** The `viewDate` this browser's clock chose; any other value was set by the page. */
  private readonly defaultViewDate = this.viewDate;
  /** The clock a hydrating first render takes from the server markup instead of this browser's,
   *  which can already be in another month or zone. */
  @state() private serverClock?: { readonly month: string; readonly today: string };
  private readonly foregrounds = new EventForegroundResolver(this);
  constructor() {
    super();
    new ThemeWatcher(this, () => { if (this.foregrounds.clear()) this.requestUpdate(); });
    // A focused navigation button disabled at the ISO range edge, or a focused event or week button
    // removed by new data, hands focus to its sibling button or the view's own tab stop.
    repairControlFocusOnUpdate(this, () => [
      this.renderRoot.querySelector<HTMLElement>('[data-date][tabindex="0"]'),
      this.renderRoot.querySelector<HTMLElement>('[part="agenda-event"], [part="month-select"]'),
      this.renderRoot.querySelector<HTMLElement>('[part="title"]'),
    ]);
  }
  override connectedCallback(): void {
    super.connectedCallback();
    if (this.foregrounds.clear()) this.requestUpdate();
  }
  /** Re-derives the readable text colors of colored events from the live theme. Theme attribute
   *  and color-scheme changes are picked up automatically; call this after changing tokens some
   *  other way (for example an inline style). */
  refreshTheme(): void {
    this.foregrounds.clear();
    this.requestUpdate();
  }
  /** The sanitized fill and the explicit or derived text color of one event. */
  private eventPaint(event: CanonicalCalendarEvent): { readonly background?: string; readonly foreground?: string } {
    const background = event.color ? sanitizeCssColor(event.color) : undefined;
    const explicit = event.textColor ? sanitizeCssColor(event.textColor) : undefined;
    const foreground = explicit ?? (background && !isServer ? this.foregrounds.resolve(background) : undefined);
    return { background, foreground };
  }
  private renderDayContent(date: Date, context: LyraCalendarDayContext): unknown {
    if (!this.dayContent) return undefined;
    try {
      const content = this.dayContent(new Date(date.getTime()), context);
      return content === null || content === undefined || content === nothing || content === false || content === '' ? undefined : content;
    } catch {
      return undefined;
    }
  }
  private renderMonthContent(month: Date, context: LyraCalendarMonthContext): unknown {
    try {
      const content = this.monthContent!(new Date(month.getTime()), context);
      return content === null || content === undefined || content === nothing || content === false || content === '' ? undefined : content;
    } catch {
      return undefined;
    }
  }
  private resolveDayParts(date: Date, context: LyraCalendarDayContext): string {
    if (!this.dayParts) return 'day';
    try {
      const parts = projectStringList(
        this.dayParts(new Date(date.getTime()), context),
        MAX_DAY_PARTS,
      );
      const unique = new Set(['day']);
      for (const token of parts ?? []) {
        if (DAY_PART_TOKEN.test(token)) unique.add(token);
      }
      return [...unique].join(' ');
    } catch {
      return 'day';
    }
  }
  /** A click selects the day unless it lands on an event button or an interactive descendant of the caller's day content. */
  private onDayClick(event: MouseEvent, cell: HTMLElement, dateIso: string): void {
    if (event.target === cell) { this.selectDate(dateIso); return; }
    if (event.defaultPrevented) return;
    // The path from the target up to this cell crosses the shadow roots of caller content, which
    // are not elements, so they are stepped over rather than ending the walk.
    for (const node of event.composedPath()) {
      if (node === cell) { this.selectDate(dateIso); return; }
      if (!isElementNode(node)) continue;
      if (node.hasAttribute('tabindex') || node.shadowRoot?.delegatesFocus || node.matches(INTERACTIVE_CONTENT)) return;
    }
  }

  /** The events on screen. A click resolves its marker here: `events` may already hold the next data. */
  private renderedEvents: readonly CanonicalCalendarEvent[] = [];
  /** The first day (`YYYY-MM-DD`) of the month on screen, which a pending `viewDate` does not change yet. */
  private renderedMonth(node: Element): string {
    return node.closest<HTMLElement>('[data-clock-month]')?.dataset['clockMonth'] ?? formatISO(this.viewStart);
  }

  private readonly onGridClick = (event: MouseEvent): void => {
    let cell: HTMLElement | undefined;
    for (const node of event.composedPath()) {
      if (node === event.currentTarget) break;
      if (!isElementNode(node)) continue;
      const part = node.getAttribute('part');
      if (part === 'event' && node.hasAttribute('data-event-index') && !node.closest('[part="day-content"]')) {
        const dayCell = node.closest<HTMLElement>('[data-date]');
        const dateIso = dayCell?.dataset['date'];
        const index = Number((node as HTMLElement).dataset['eventIndex']);
        const item = dateIso ? this.cachedBuckets(this.renderedEvents).get(dateIso)?.[index] : undefined;
        if (item) this.emit('lr-event-select', { event: item.source });
        return;
      }
      if (part === 'week-number' && !node.closest('[part="day-content"]')) {
        const start = (node as HTMLElement).dataset['weekStart'];
        const end = (node as HTMLElement).dataset['weekEnd'];
        if (start && end) this.emit('lr-week-select', { start, end });
        return;
      }
      if (part === 'month-select' && !node.closest('[part="month-content"]')) {
        const monthIndex = Number((node as HTMLElement).dataset['monthIndex']);
        if (Number.isInteger(monthIndex) && monthIndex >= 0 && monthIndex < 12) {
          this.selectMonth(localDate(Number(this.renderedMonth(node).slice(0, 4)), monthIndex, 1));
        }
        return;
      }
      if (node.hasAttribute('data-date') && node.getAttribute('role') === 'gridcell') {
        cell = node as HTMLElement;
        break;
      }
    }
    if (!cell || cell.getAttribute('aria-disabled') === 'true') return;
    const dateIso = cell.dataset['date'];
    if (dateIso) this.onDayClick(event, cell, dateIso);
  };

  private readonly onGridKeyDown = (event: KeyboardEvent): void => {
    const target = event.target;
    if (!isElementNode(target) || target.getAttribute('role') !== 'gridcell' || !target.hasAttribute('data-date')) return;
    if (target.getAttribute('aria-disabled') === 'true') return;
    const date = parseISO((target as HTMLElement).dataset['date'] ?? '');
    if (date) this.onDayKeyDown(event, date);
  };

  private readonly onAgendaClick = (event: MouseEvent): void => {
    const button = isElementNode(event.target) ? event.target.closest<HTMLElement>('[part="agenda-event"]') : null;
    if (!button) return;
    const index = Number(button.dataset['agendaIndex']);
    const item = this.agendaEvents(this.renderedEvents, this.renderedMonth(button).slice(0, 7))[index];
    if (item) this.emit('lr-event-select', { event: item.source });
  };

  private readonly onPreviousClick = (): void => {
    if (this.view === 'year') this.changeYear(-1);
    else this.changeMonth(-1);
  };

  private readonly onNextClick = (): void => {
    if (this.view === 'year') this.changeYear(1);
    else this.changeMonth(1);
  };
  private get viewStart(): Date {
    const clock = this.serverClock;
    const requested = clock && this.viewDate === this.defaultViewDate ? null : parseISO(this.viewDate);
    return monthStart(requested ?? (clock && parseISO(clock.month)) ?? new Date());
  }
  private get today(): string { return this.serverClock?.today ?? formatISO(new Date()); }
  /** `value` in canonical `YYYY-MM-DD` form, or empty when it does not parse. */
  private get selectedIso(): string { const date = parseISO(this.value); return date ? formatISO(date) : ''; }
  private dayLabelMemo?: { readonly locale: string; readonly labels: Map<string, readonly [string, string]> };
  /** Every roving-focus move re-renders each day cell (365 in year view), so each cell's day
   *  number and full date are formatted once per locale rather than on every keystroke. */
  private dayLabels(): DayLabels {
    const locale = this.effectiveLocale;
    if (this.dayLabelMemo?.locale !== locale || this.dayLabelMemo.labels.size > MAX_DAY_LABELS) {
      this.dayLabelMemo = { locale, labels: new Map() };
    }
    const { labels } = this.dayLabelMemo;
    const dayNumber = getNumberFormat(locale);
    const fullDate = dateTimeFormat(locale, { dateStyle: 'full' });
    return (date, iso) => {
      let label = labels.get(iso);
      if (!label) labels.set(iso, label = [dayNumber.format(date.getDate()), fullDate.format(date)]);
      return label;
    };
  }
  private yearGridMemo?: { readonly year: number; readonly firstDay: number; readonly months: readonly Date[][][] };
  /** The twelve month grids of `year`, rebuilt only when the year or week start changes. */
  private yearGrid(year: number, firstDay: number): readonly Date[][][] {
    const memo = this.yearGridMemo;
    if (memo?.year === year && memo.firstDay === firstDay) return memo.months;
    const months = Array.from({ length: 12 }, (_, index) => monthMatrix(year, index, firstDay));
    this.yearGridMemo = { year, firstDay, months };
    return months;
  }
  /** `firstDayOfWeek` resolved into the 0–6 range `monthMatrix`/`weekdayLabels` expect --
   *  `'auto'`, a weekday-name token, or any other malformed token all go through the shared
   *  `resolveFirstDayOfWeek()` contract, which derives `'auto'` from `effectiveLocale` and falls
   *  back to Sunday (0) for anything else. */
  private get normalizedFirstDayOfWeek(): number {
    return resolveFirstDayOfWeek(this.firstDayOfWeek, this.effectiveLocale);
  }
  private get dateBounds(): { readonly min?: Date; readonly max?: Date } {
    const min = parseISO(this.min) ?? undefined;
    const max = parseISO(this.max) ?? undefined;
    if (min && max && min > max) return {};
    return { min, max };
  }
  private isDateOutOfRange(date: Date, bounds = this.dateBounds): boolean {
    return (bounds.min !== undefined && date < bounds.min) || (bounds.max !== undefined && date > bounds.max);
  }
  private isMonthOutOfRange(month: Date, bounds = this.dateBounds): boolean {
    const monthEnd = localDate(month.getFullYear(), month.getMonth() + 1, 0);
    return (bounds.min !== undefined && monthEnd < bounds.min) || (bounds.max !== undefined && month > bounds.max);
  }
  /** The month a navigation button opens (`YYYY-MM-DD`), or empty. From a view outside the range it is
   *  the nearest allowed month in that direction, otherwise the next one. */
  private monthTarget(delta: 1 | -1, bounds = this.dateBounds): string {
    let target = addMonths(this.viewStart, delta);
    if (delta > 0 && bounds.min && target < bounds.min) target = monthStart(bounds.min);
    else if (delta < 0 && bounds.max && target > bounds.max) target = monthStart(bounds.max);
    return this.isMonthOutOfRange(target, bounds) ? '' : formatISO(target);
  }
  private changeMonth(delta: 1 | -1): void {
    const viewDate = this.monthTarget(delta);
    if (viewDate) this.commitMonth(viewDate);
  }
  /** The year a navigation button opens, chosen like the month of `monthTarget()`, or nothing. */
  private yearTarget(delta: 1 | -1, bounds = this.dateBounds): number | undefined {
    const min = Math.max(0, bounds.min?.getFullYear() ?? 0);
    const max = Math.min(9999, bounds.max?.getFullYear() ?? 9999);
    const next = this.year + delta;
    const target = delta > 0 ? Math.max(next, min) : Math.min(next, max);
    return target < min || target > max ? undefined : target;
  }
  private changeYear(delta: 1 | -1): void {
    const year = this.yearTarget(delta);
    if (year === undefined) return;
    const viewDate = formatISO(localDate(year, this.viewStart.getMonth(), 1));
    if (!viewDate) return;
    this.viewDate = viewDate;
    this.focusedDate = viewDate;
    this.reportPeriod(() => this.emit('lr-year-change', { year, viewDate }));
  }

  private selectMonth(month: Date): void {
    const viewDate = formatISO(month);
    const bounds = this.dateBounds;
    if (!viewDate || this.isMonthOutOfRange(month, bounds)) return;
    const retainsFocus = captureFocusContinuity(this);
    const monthEnd = localDate(month.getFullYear(), month.getMonth() + 1, 0);
    this.focusedDate = firstDayWithin([this.focusedDate, this.value], month, monthEnd, bounds) ??
      firstEnabledDay(month, monthEnd, bounds) ?? viewDate;
    this.view = 'month';
    this.commitMonth(viewDate);
    if (this.view === 'month' && this.viewDate === viewDate) this.emit('lr-month-select', { viewDate });
    this.scheduleAfterUpdate(() => {
      if (retainsFocus() && this.view === 'month' && this.viewDate === viewDate) this.focusDay();
    }, 'calendar-month-drill-down');
  }

  /** Emits a change of the month or year on screen, then speaks the one that shows. */
  private reportPeriod(emit: () => void): void {
    this.settled.after('period', emit, () => this.view === 'year'
      ? getNumberFormat(this.effectiveLocale, { useGrouping: false }).format(this.viewStart.getFullYear())
      : dateTimeFormat(this.effectiveLocale, { month: 'long', year: 'numeric' }).format(this.viewStart));
  }

  private commitMonth(viewDate: string): void {
    this.viewDate = viewDate;
    this.reportPeriod(() => this.emit('lr-month-change', { viewDate }));
  }
  private selectDate(date: string): void {
    const parsed = parseISO(date);
    if (!parsed || this.isDateOutOfRange(parsed)) return;
    const canonical = formatISO(parsed);
    this.value = canonical;
    this.focusedDate = canonical;
    this.emit('lr-date-select', { date: canonical });
  }
  /** Invalid rows are omitted; all later rendering uses the descriptor-safe projection. */
  private get effectiveEvents(): readonly CanonicalCalendarEvent[] {
    return canonicalCalendarEvents(this.events);
  }
  /** `events` bucketed by ISO date, built once per render — the month grid reads events for each of its 42 day cells and re-renders on every roving-focus arrow-key move, so a per-cell linear scan of `events` would cost O(cells × events) per keystroke. */
  private buckets?: [readonly CanonicalCalendarEvent[], Map<string, CanonicalCalendarEvent[]>];
  private cachedBuckets(events: readonly CanonicalCalendarEvent[]): Map<string, CanonicalCalendarEvent[]> { if (this.buckets?.[0] !== events) this.buckets = [events, this.bucketEventsByDate(events)]; return this.buckets[1]; }
  private bucketEventsByDate(events: readonly CanonicalCalendarEvent[]): Map<string, CanonicalCalendarEvent[]> { const buckets = new Map<string, CanonicalCalendarEvent[]>(); for (const event of events) { const bucket = buckets.get(event.date); if (bucket) bucket.push(event); else buckets.set(event.date, [event]); } return buckets; }
  private monthEventsMemo?: { events: readonly CanonicalCalendarEvent[]; year: number; months: CalendarEvent[][] };
  /** The caller's events of `year`, grouped by month index (input order, original identities). */
  private eventsByMonth(year: number): CalendarEvent[][] {
    const events = this.effectiveEvents;
    if (this.monthEventsMemo?.events === events && this.monthEventsMemo.year === year) {
      return this.monthEventsMemo.months;
    }
    const months: CalendarEvent[][] = Array.from({ length: 12 }, () => []);
    const prefix = `${formatISO(localDate(year)).slice(0, 4)}-`;
    for (const event of events) {
      if (event.date.startsWith(prefix)) months[Number(event.date.slice(5, 7)) - 1]?.push(event.source);
    }
    this.monthEventsMemo = { events, year, months };
    return months;
  }
  private agendaMemo?: { events: readonly CanonicalCalendarEvent[]; month: string; rows: readonly CanonicalCalendarEvent[] };
  private agendaEvents(events: readonly CanonicalCalendarEvent[], month: string): readonly CanonicalCalendarEvent[] {
    if (this.agendaMemo?.events !== events || this.agendaMemo.month !== month) {
      this.agendaMemo = { events, month, rows: events.filter(event => event.date.startsWith(month)).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0) };
    }
    return this.agendaMemo.rows;
  }
  private weeks(): Date[][] { const start = this.viewStart; return monthMatrix(start.getFullYear(), start.getMonth(), this.normalizedFirstDayOfWeek); }
  /** Roving focus can reach adjacent-month days within the fixed 6×7 grid. */
  private gridBounds(weeks: Date[][]): [Date, Date] { return [weeks[0]![0]!, weeks[weeks.length - 1]![6]!]; }
  private onDayKeyDown(event: KeyboardEvent, date: Date): void {
    if (shouldIgnoreNavigationKey(event)) return;
    const rtl = this.effectiveDirection === 'rtl';
    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();
    let next: Date;
    switch (event.key) {
      case 'ArrowLeft': next = localDate(year, month, day + (rtl ? 1 : -1)); break;
      case 'ArrowRight': next = localDate(year, month, day + (rtl ? -1 : 1)); break;
      case 'ArrowUp': next = localDate(year, month, day - 7); break;
      case 'ArrowDown': next = localDate(year, month, day + 7); break;
      case 'PageUp': next = addMonthsClampingDay(date, -1); break;
      case 'PageDown': next = addMonthsClampingDay(date, 1); break;
      case 'Home': next = localDate(year, month, 1); break;
      case 'End': next = localDate(year, month + 1, 0); break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (!isRepeatedActivationKey(event)) this.selectDate(formatISO(date));
        return;
      default: return;
    }
    event.preventDefault();
    const overview = this.view === 'year';
    const bounds = this.dateBounds;
    const baseMin = overview ? localDate(year) : localDate(0);
    const baseMax = overview ? localDate(year, 11, 31) : localDate(9999, 11, 31);
    const effectiveMin = bounds.min && bounds.min > baseMin ? bounds.min : baseMin;
    const effectiveMax = bounds.max && bounds.max < baseMax ? bounds.max : baseMax;
    if (effectiveMin > effectiveMax) return;
    next = clampDate(next, effectiveMin, effectiveMax);
    const retainsFocus = captureFocusContinuity(this);
    if (!overview) {
      const [gridFirst, gridLast] = this.gridBounds(this.weeks());
      if (next < gridFirst || next > gridLast) this.commitMonth(formatISO(monthStart(next)));
    }
    this.focusedDate = formatISO(next);
    this.scheduleAfterUpdate(() => {
      if (retainsFocus()) this.focusDay();
    }, 'calendar-day-navigation');
  }

  private focusDay(): void {
    if (!parseISO(this.focusedDate)) return;
    this.renderRoot.querySelector<HTMLElement>(`[data-date="${this.focusedDate}"]`)?.focus();
  }
  private renderWeekNumber(week: Date[]): TemplateResult {
    const first = week[0]!;
    const last = week[6]!;
    const start = formatISO(first);
    const end = formatISO(last);
    if (!start || !end) return html`<div role="rowheader" aria-disabled="true"></div>`;

    // The fourth day determines the week-year even when the row starts on a different weekday.
    // UTC calendar-day arithmetic keeps the count stable across daylight-saving transitions.
    const fourth = week[3]!;
    const year = fourth.getFullYear();
    const ordinal = utcDate(year, fourth.getMonth(), fourth.getDate()).getTime() - utcDate(year).getTime();
    const number = getNumberFormat(this.effectiveLocale).format(1 + Math.floor(ordinal / (7 * 86_400_000)));
    // ICU versions use different widths of space in range patterns. The spoken label keeps
    // the locale's order, punctuation and direction marks with consistent spacing for hydration.
    const range = dateTimeFormat(this.effectiveLocale, { month: 'long', day: 'numeric' })
      .formatRange(first, last).replace(/\p{Zs}/gu, ' ');
    const label = this.localize('calendarWeekLabel', undefined, { number, range });
    return html`<div role="rowheader"><button type="button" part="week-number" aria-label=${label} data-week-start=${start} data-week-end=${end}>${number}</button></div>`;
  }
  private weekdays(): string[] { return weekdayLabels(this.normalizedFirstDayOfWeek, 'short', this.effectiveLocale); }
  private readonly announcements = new AnnouncementSinkController(this);
  private readonly settled = new SettledAnnouncements((message) => this.announcements.announcePolite(message));
  private inputLimitMessage(): string {
    const limit = publicCollectionTruncation(this, 'events');
    return limit
      ? this.localize('calendarInputLimit', undefined, {
          count: this.formatLocaleNumber(limit.retained),
          total: this.formatLocaleNumber(limit.source),
          pluralCount: limit.retained,
        })
      : '';
  }
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated && !isServer) {
      const rendered = this.shadowRoot?.querySelector<HTMLElement>('section[data-clock-month]')?.dataset;
      this.serverClock = rendered ? { month: rendered['clockMonth']!, today: rendered['clockDay'] ?? '' } : undefined;
      this.seedFirstRenderState(() => { this.serverClock = undefined; });
    }
    if ((changed.has('view') || changed.has('viewDate')) &&
      shadowFocusTarget(this)?.matches('[data-date]')) {
      const retainsFocus = captureFocusContinuity(this);
      this.scheduleAfterUpdate(() => {
        if (!retainsFocus()) return;
        const tabStop = this.renderRoot.querySelector<HTMLElement>('[data-date][tabindex="0"]');
        const active = shadowFocusTarget(this);
        if (tabStop && active === tabStop) return;
        const target = tabStop ??
          this.renderRoot.querySelector<HTMLElement>('[part="agenda-event"], [part="month-select"]') ??
          this.renderRoot.querySelector<HTMLElement>('[part="title"]');
        target?.focus();
      }, 'calendar-day-focus');
    }
    if (changed.has('withoutHeader') && this.withoutHeader && shadowFocusTarget(this)?.closest('[part~="header"]')) {
      // The focused header control is about to unmount; keep focus inside the calendar.
      const retainsFocus = captureFocusContinuity(this);
      this.scheduleAfterUpdate(() => {
        if (!retainsFocus()) return;
        const target = this.renderRoot.querySelector<HTMLElement>('[data-date][tabindex="0"]') ??
          this.renderRoot.querySelector<HTMLElement>('[part="month-select"], [part="agenda-event"]');
        target?.focus({ preventScroll: true });
      }, 'calendar-header-removal');
    } else if (changed.has('withoutNavigation') && this.withoutNavigation && shadowFocusTarget(this)?.matches('[part~="nav"]')) {
      this.shadowRoot?.querySelector<HTMLElement>('[part="title"]')?.focus({ preventScroll: true });
    }
  }
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const notice = this.inputLimitMessage();
    this.announcements.transition('events-limit', notice ? 'limited' : 'ready', notice, 'polite');
  }
  override adoptedCallback(): void { super.adoptedCallback(); this.announcements.adopted(); }

  private renderHeader(title: string, canGoBack: boolean, canGoForward: boolean): TemplateResult | typeof nothing {
    if (this.withoutHeader) return nothing;
    const year = this.view === 'year';
    return html`<header part="header navigation">${this.withoutNavigation ? nothing : html`<button part="nav previous-button" type="button" ?disabled=${!canGoBack} aria-label=${year ? this.localize('calendarPreviousYear') : this.localize('calendarPreviousMonth')} @click=${this.onPreviousClick}><span part="nav-glyph" aria-hidden="true">${chevronIcon()}</span></button>`}<span part="title" tabindex="-1">${title}</span>${this.withoutNavigation ? nothing : html`<button part="nav next-button" type="button" ?disabled=${!canGoForward} aria-label=${year ? this.localize('calendarNextYear') : this.localize('calendarNextMonth')} @click=${this.onNextClick}><span part="nav-glyph" aria-hidden="true">${chevronIcon()}</span></button>`}</header>`;
  }

  private renderYear(label: string, today: string): TemplateResult {
    const year = this.year;
    const fdow = this.normalizedFirstDayOfWeek;
    // Seven labels each, in the same order.
    const weekdays = weekdayLabels(fdow, 'narrow', this.effectiveLocale);
    const weekdayNames = weekdayLabels(fdow, 'long', this.effectiveLocale);
    const title = getNumberFormat(this.effectiveLocale, { useGrouping: false }).format(year);
    const monthFormat = dateTimeFormat(this.effectiveLocale, { month: 'long' });
    const monthNameFormat = dateTimeFormat(this.effectiveLocale, { month: 'long', year: 'numeric' });
    const selected = this.selectedIso;
    const bounds = this.dateBounds;
    const yearStart = localDate(year);
    const yearEnd = localDate(year, 11, 31);
    const cell: DayCellContext = {
      today,
      anchor: firstDayWithin([this.focusedDate, selected, today, formatISO(this.viewStart)], yearStart, yearEnd, bounds) ??
        firstEnabledDay(yearStart, yearEnd, bounds) ??
        firstDayWithin([this.focusedDate, selected, today, formatISO(this.viewStart)], yearStart, yearEnd),
      selected,
      labels: this.dayLabels(),
      formatNumber: getNumberFormat(this.effectiveLocale),
      events: this.cachedBuckets(this.renderedEvents),
      compact: true,
      bounds,
    };
    const grids = this.yearGrid(year, fdow);
    const inputLimit = this.inputLimitMessage();
    const monthEvents = this.monthContent ? this.eventsByMonth(year) : undefined;
    const valueMonth = selected.slice(0, 7);
    const todayMonth = today.slice(0, 7);
    const canGoBack = this.yearTarget(-1, bounds) !== undefined;
    const canGoForward = this.yearTarget(1, bounds) !== undefined;

    return html`<section aria-label=${label} data-clock-month=${formatISO(this.viewStart)} data-clock-day=${today}>${inputLimit ? html`<p part="limit">${inputLimit}</p>` : nothing}${this.renderHeader(title, canGoBack, canGoForward)}<div part="year" @click=${this.onGridClick} @keydown=${this.onGridKeyDown}>${Array.from({ length: 12 }, (_, index) => {
          const month = localDate(year, index, 1);
          const monthName = monthNameFormat.format(month);
          const monthDisabled = this.isMonthOutOfRange(month, bounds);
          const weeks = grids[index]!;
          const monthIso = formatISO(month);
          const content = monthEvents ? this.renderMonthContent(month, Object.freeze({
            date: monthIso,
            today: monthIso.slice(0, 7) === todayMonth,
            selected: monthIso.slice(0, 7) === valueMonth,
            // eventsByMonth() always returns twelve month lists.
            events: Object.freeze(monthEvents[index]!),
          })) : undefined;
          const contentId = `month-content-${index}`;
          return html`<div part="year-month"><button type="button" part="month-select" data-month-index=${index} ?disabled=${monthDisabled} aria-label=${this.localize('calendarOpenMonth', undefined, { month: monthName })} aria-describedby=${content === undefined ? nothing : contentId}>${monthFormat.format(month)}</button>${content === undefined ? nothing : html`<div part="month-content" id=${contentId}>${content}</div>`}<div part="grid" role="grid" aria-label=${monthName}><div part="week" role="row">${weekdays.map((day, column) => html`<span part="weekday" role="columnheader" aria-label=${weekdayNames[column]!}>${day}</span>`)}</div>${weeks.map(week => html`<div part="week" role="row">${week.map(date => date.getMonth() === index ? this.renderDayCell(date, index, cell) : html`<span part="year-blank" role="gridcell" aria-disabled="true"></span>`)}</div>`)}</div></div>`;
        })}</div><slot name="legend" part="legend"></slot></section>`;
  }

  private renderDayBody(
    dayContent: unknown,
    dayEvents: readonly CanonicalCalendarEvent[],
    cell: DayCellContext,
    customYearDay: boolean,
  ): TemplateResult {
    const count = dayEvents.length;
    const formattedCount = count > 0 && cell.compact ? cell.formatNumber.format(count) : '';
    return html`${dayContent === undefined ? nothing : html`<div part="day-content">${dayContent}</div>`}${count === 0
      ? nothing
      : cell.compact
        ? html`${customYearDay ? nothing : html`<span part="year-event-count" aria-hidden="true">${formattedCount}</span>`}<span class="sr-only">${this.localize('calendarDayEvents', undefined, { count: formattedCount, pluralCount: count })}</span>`
        : this.renderDayEvents(dayEvents)}`;
  }

  private renderDayCell(date: Date, month: number, cell: DayCellContext): TemplateResult {
    const dateIso = formatISO(date);
    if (!dateIso) return html`<div part="day" role="gridcell" aria-disabled="true" aria-selected="false"></div>`;
    const dayEvents = cell.events.get(dateIso);
    const outside = date.getMonth() !== month;
    const current = dateIso === cell.today;
    const selected = dateIso === cell.selected;
    const outOfRange = this.isDateOutOfRange(date, cell.bounds);
    const context = this.dayContent || this.dayParts ? Object.freeze({
      date: dateIso,
      outside,
      today: current,
      selected,
      events: Object.freeze((dayEvents ?? []).map(entry => entry.source)),
    }) : undefined;
    const dayParts = context ? this.resolveDayParts(date, context) : 'day';
    const dayContent = context ? this.renderDayContent(date, context) : undefined;
    const customYearDay = cell.compact && this.yearDayMode === 'custom' && dayContent !== undefined;
    const count = dayEvents?.length ?? 0;
    const [dayNumber, fullDate] = cell.labels(date, dateIso);
    const body = dayContent === undefined && count === 0 ? nothing : this.renderDayBody(dayContent, dayEvents ?? [], cell, customYearDay);
    // One template for both faces: a day that gets or loses custom content keeps its cell and the focus in it.
    const unnumbered = this.withoutDayNumber || customYearDay;
    return html`<div part=${dayParts} role="gridcell" data-date=${dateIso} data-outside=${String(outside)} data-today=${String(current)} data-selected=${String(selected)} ?data-year-day-custom=${customYearDay} aria-selected=${String(selected)} aria-disabled=${outOfRange ? 'true' : nothing} aria-current=${current ? 'date' : nothing} tabindex=${!outOfRange && dateIso === cell.anchor ? '0' : '-1'}><span part=${unnumbered ? nothing : 'date'} ?hidden=${unnumbered}>${unnumbered ? nothing : dayNumber}</span> <span class="sr-only">${fullDate}</span>${body === nothing ? nothing : html` ${body}`}</div>`;
  }

  /** The occurrence each event record got among those with the same key. */
  private readonly eventOccurrences = new WeakMap<object, { readonly key: string; readonly occurrence: number }>();

  /** One `repeat()` key per event. Events that share a day and title (or id) stay apart: a record keeps its
   *  number when the list is reordered, and only new records take the free ones. */
  private eventKeys(events: readonly CanonicalCalendarEvent[]): string[] {
    const used = new Set<string>();
    const claim = (event: CanonicalCalendarEvent, occurrence: number): string | undefined => {
      const key = `${event.key}\u0000${occurrence}`;
      if (used.has(key)) return undefined;
      used.add(key);
      this.eventOccurrences.set(event.source, { key: event.key, occurrence });
      return key;
    };
    const keys = events.map((event) => {
      const known = this.eventOccurrences.get(event.source);
      return known?.key === event.key ? claim(event, known.occurrence) : undefined;
    });
    const next = new Map<string, number>();
    return keys.map((known, index) => {
      if (known !== undefined) return known;
      const event = events[index]!;
      let occurrence = next.get(event.key) ?? 0;
      let key = claim(event, occurrence);
      while (key === undefined) key = claim(event, ++occurrence);
      next.set(event.key, occurrence + 1);
      return key;
    });
  }

  private renderDayEvents(events: readonly CanonicalCalendarEvent[]): TemplateResult {
    const visible = events.slice(0, MAX_DAY_CELL_EVENTS);
    const keys = this.eventKeys(visible);
    return html`${repeat(visible, (_item, index) => keys[index], (item, index) => {
      const { background, foreground } = this.eventPaint(item);
      return html`<button part="event" type="button" data-event-index=${index} style=${styleMap({ backgroundColor: background, color: foreground })}>${bdi(item.title)}</button> `;
    })}${events.length > MAX_DAY_CELL_EVENTS ? (() => {
      const overflow = events.length - MAX_DAY_CELL_EVENTS;
      return html`<span part="event-limit">${this.localize('calendarEventsOverflow', undefined, { n: this.formatLocaleNumber(overflow), pluralCount: overflow })}</span>`;
    })() : nothing}`;
  }

  override render(): TemplateResult {
    this.renderedEvents = this.effectiveEvents;
    const today = this.today;
    const label = hostAriaLabel(this) ?? (this.accessibleLabel === '' ? '' : this.localize('calendarLabel'));
    if (this.view === 'year') return this.renderYear(label, today);
    const start = this.viewStart;
    const weeks = this.weeks();
    const monthTitle = dateTimeFormat(this.effectiveLocale, { month: 'long', year: 'numeric' }).format(start);
    const agendaDateFmt = dateTimeFormat(this.effectiveLocale, { dateStyle: 'medium' });
    const events = this.renderedEvents;
    const bounds = this.dateBounds;
    const canGoBack = this.monthTarget(-1, bounds) !== '';
    const canGoForward = this.monthTarget(1, bounds) !== '';
    const monthPrefix = formatISO(start).slice(0, 7);
    const agenda = this.view === 'agenda'
      ? this.agendaEvents(events, monthPrefix)
      : [];
    const agendaTruncated = agenda.length > MAX_AGENDA_EVENTS;
    const renderedAgenda = agenda.slice(0, MAX_AGENDA_EVENTS);
    const agendaKeys = this.eventKeys(renderedAgenda);
    // The roving tab stop is the first of focusedDate, value and today inside the visible 6-week
    // grid; any of them can lie outside it (after navigating months), and the first enabled day of
    // the displayed month keeps one cell tabbable when none is visible.
    const selected = this.selectedIso;
    const [gridFirst, gridLast] = this.gridBounds(weeks);
    const cell: DayCellContext | undefined = this.view === 'month' ? {
      today,
      anchor: firstDayWithin([this.focusedDate, selected, today], gridFirst, gridLast, bounds) ??
        firstEnabledDay(start, localDate(start.getFullYear(), start.getMonth() + 1, 0), bounds) ??
        firstEnabledDay(gridFirst, gridLast, bounds) ??
        formatISO(start),
      selected,
      labels: this.dayLabels(),
      formatNumber: getNumberFormat(this.effectiveLocale),
      events: this.cachedBuckets(events),
      compact: false,
      bounds,
    } : undefined;
    const inputLimit = this.inputLimitMessage();
    return html`<section aria-label=${label} data-clock-month=${formatISO(start)} data-clock-day=${today}>${inputLimit ? html`<p part="limit">${inputLimit}</p>` : nothing}${this.renderHeader(monthTitle, canGoBack, canGoForward)}${this.view === 'agenda' ? html`<div part="agenda" @click=${this.onAgendaClick}>${agenda.length ? html`${repeat(renderedAgenda, (_event, index) => agendaKeys[index], (event, index) => { const date = parseISO(event.date); const { background: bg, foreground: fg } = this.eventPaint(event); return html`<button part="agenda-event" type="button" data-agenda-index=${index} style=${styleMap(bg ? { '--_lr-calendar-agenda-event-background': bg, '--_lr-calendar-agenda-event-foreground': fg ?? 'var(--lr-color-on-brand)' } : fg ? { '--_lr-calendar-agenda-event-foreground': fg } : {})}><strong>${date ? agendaDateFmt.format(date) : event.date}</strong> ${bdi(event.title)}</button>`; })}${agendaTruncated ? (() => {
      const overflow = agenda.length - MAX_AGENDA_EVENTS;
      return html`<span part="agenda-limit">${this.localize('calendarEventsOverflow', undefined, { n: this.formatLocaleNumber(overflow), pluralCount: overflow })}</span>`;
    })() : nothing}` : html`<p part="empty">${this.localize('calendarEmpty')}</p>`}</div>` : html`<div class="month-scroll"><div part="weekdays">${this.withWeekNumbers ? html`<span aria-hidden="true"></span>` : nothing}${this.weekdays().map((day) => html`<span part="weekday">${day}</span>`)}</div><div part="grid" role="grid" aria-label=${monthTitle} @click=${this.onGridClick} @keydown=${this.onGridKeyDown}>${weeks.map((week) => html`<div part="week" role="row">${this.withWeekNumbers ? this.renderWeekNumber(week) : nothing}${week.map(date => this.renderDayCell(date, start.getMonth(), cell!))}</div>`)}</div></div>`}</section>`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-calendar': LyraCalendar; } }
