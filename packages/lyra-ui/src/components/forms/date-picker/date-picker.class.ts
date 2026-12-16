import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { calendarAnchor, calendarDayOf, calendarRangeValue, zonedDateToInstant } from '../../../internal/zoned-calendar-day.js';
import { granularityConverter, normalizeGranularity, parseCoarsePeriod, selectionWeekStart, selectionWeekEnd, type LyraDatePickerGranularity } from './date-selection-period.js';
export type { LyraDatePickerGranularity } from './date-selection-period.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { observeReactivePropertyWrites } from '../../../internal/reactive-property-writes.js';
import { BUILDER_CHILD_EVENTS, containShadowChildEvents } from '../../../internal/child-event-containment.js';
import {
  html,
  nothing,
  type ComplexAttributeConverter,
  type TemplateResult,
  type PropertyValues,
} from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { property, state } from 'lit/decorators.js';
import { tag } from '../../../internal/prefix.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { chevronIcon } from '../../../internal/icons.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
import { isRtl } from '../../../internal/rtl.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { finiteCount } from '../../../internal/numbers.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { observeScrollOverflow } from '../../../internal/scroll-overflow.js';
import { scrollOverflowFadeStyles } from '../../../internal/scroll-overflow.styles.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import type { LyraTimeInput } from '../input/time-input.class.js';
import type { LyraFrame, LyraLabelPlacement, LyraSize } from '../../../internal/variants.js';
import { styles } from './date-picker.styles.js';
import { isoWeekNumber } from '../../../internal/calendar-date.js';
import {
  canonicalDateRangePresets,
  normalizeRangeTime,
  projectPresetBounds,
  type CanonicalDateRangePreset,
  type LyraDateRangePreset,
  type LyraDateRangePresetBounds,
} from './date-range-presets.js';
import {
  isSafeArray,
  copyNativeDate,
  projectDisabledDateKeys,
  parseDisabledWeekdays,
  dateRangeValue,
  inclusiveDayCount,
} from './date-picker-disabled-dates.js';
export { projectDisabledDateKeys, parseDisabledWeekdays, inclusiveDayCount } from './date-picker-disabled-dates.js';
import {
  monthMatrix,
  weekdayLabels,
  monthTitle,
  formatISO,
  parseISO,
  isSameDay,
  addMonths,
  addMonthsClampingDay,
  clampDate,
  dateTimeFormat,
  localDate,
  utcDate,
  normalizeCalendarMode,
  normalizeCalendarMonths,
  normalizeWeekdayFormat,
  resolveFirstDayOfWeek,
  type CalendarMode,
  type WeekdayFormat,
} from './calendar-core.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_datePickerTitleDescription, LYRA_DEFAULT_nextMonth, LYRA_DEFAULT_previousMonth, LYRA_DEFAULT_rangeEnd, LYRA_DEFAULT_rangeStart } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_knownDateMonth, LYRA_DEFAULT_knownDateYear, LYRA_DEFAULT_next, LYRA_DEFAULT_previous } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface DateRange {
  from: Date | null;
  to: Date | null;
}

interface ViewPeriod {
  start: Date;
  end: Date;
}

/** Per-render facts shared by every day cell. */
interface WeekRenderContext {
  /** The locale's digits for day and week numbers, resolved once per render. */
  readonly numberFormat: Intl.NumberFormat;
  readonly week: boolean;
  /** The selected start day, which holds the roving stop without a focused date. */
  readonly anchor: Date | null;
  /** The weeks a hover would select. */
  readonly preview: ViewPeriod | null;
}

// A decade is the widest selectable period; ten 366-day years safely bounds the scan.
const MAX_VIEW_PERIOD_DAYS = 366 * 10;

// Hover previews, roving focus and the shown month never change which days are selectable, so an
// update that touches only these keeps the per-period availability answers.
const AVAILABILITY_NEUTRAL_KEYS: ReadonlySet<PropertyKey> = new Set(['rangePreview', 'focusedDate', 'viewDate']);

// Cumulative day probes one search for the nearest selectable period may spend: a century of days.
// Without it a predicate that rejects every day would scan millions of days in one update.
const MAX_PERIOD_SEARCH_DAYS = 366 * 100;

export type LyraDatePickerPageBy = 'months' | 'single';
export type LyraDatePickerView = 'days' | 'months' | 'years' | 'decades';
export type LyraDatePickerFirstDayOfWeek =
  | 'auto'
  | 'sun'
  | 'mon'
  | 'tue'
  | 'wed'
  | 'thu'
  | 'fri'
  | 'sat';
export type LyraDatePickerDisabledDates = string | string[] | Date[];
export type LyraDatePickerDayContent = (date: Date) => unknown;

const modeConverter: ComplexAttributeConverter<CalendarMode> = {
  fromAttribute: normalizeCalendarMode,
  toAttribute: normalizeCalendarMode,
};

const monthsConverter: ComplexAttributeConverter<1 | 2> = {
  fromAttribute: normalizeCalendarMonths,
  toAttribute: normalizeCalendarMonths,
};

const weekdayFormatConverter: ComplexAttributeConverter<WeekdayFormat> = {
  fromAttribute: normalizeWeekdayFormat,
  toAttribute: normalizeWeekdayFormat,
};

function normalizePageBy(value: unknown): LyraDatePickerPageBy {
  return value === 'single' ? 'single' : 'months';
}

function normalizeView(value: unknown): LyraDatePickerView {
  return value === 'months' || value === 'years' || value === 'decades'
    ? value
    : 'days';
}

const pageByConverter: ComplexAttributeConverter<LyraDatePickerPageBy> = {
  fromAttribute: normalizePageBy,
  toAttribute: normalizePageBy,
};

const viewConverter: ComplexAttributeConverter<LyraDatePickerView> = {
  fromAttribute: normalizeView,
  toAttribute: normalizeView,
};

/** How the days-view header shows the month and year. */
export type LyraDatePickerCaptionLayout = 'label' | 'dropdown' | 'dropdown-months' | 'dropdown-years';

function normalizeCaptionLayout(value: unknown): LyraDatePickerCaptionLayout {
  return value === 'dropdown' || value === 'dropdown-months' || value === 'dropdown-years' ? value : 'label';
}

const captionLayoutConverter: ComplexAttributeConverter<LyraDatePickerCaptionLayout> = {
  fromAttribute: normalizeCaptionLayout,
  toAttribute: normalizeCaptionLayout,
};

/** Most years the year select lists on each side of the shown year, within `min`/`max`. */
const CAPTION_YEAR_WINDOW = 100;

const VIEW_ORDER: readonly LyraDatePickerView[] = ['days', 'months', 'years', 'decades'];

/** The finest view a granularity can show: picking in it commits instead of drilling down. */
function granularityView(granularity: LyraDatePickerGranularity): LyraDatePickerView {
  return granularity === 'year' ? 'years' : granularity === 'month' ? 'months' : 'days';
}

/** Detail of `lr-change-request`. */
export interface LyraDatePickerChangeRequestDetail {
  /** Proposed time bounds when the day-range time controls are enabled. */
  readonly startTime?: string;
  readonly endTime?: string;
  /**
   * The ISO value the pick proposes: `YYYY-MM-DD` (day), `YYYY-MM-DD/YYYY-MM-DD` (day range, or the
   * first and last day of the picked week or weeks), `YYYY-MM` (month) or `YYYY` (year).
   */
  readonly value: string;
  /** The ISO value the picker holds while the request dispatches. */
  readonly previousValue: string;
}

/** Detail of the committed or preview value events. */
export type LyraDatePickerValueDetail = Omit<LyraDatePickerChangeRequestDetail, 'value' | 'previousValue'> & {
  value: string;
  previousValue?: string;
};

export interface LyraDatePickerEventMap {
  'lr-change-request': CustomEvent<LyraDatePickerChangeRequestDetail>;
  'lr-input': CustomEvent<LyraDatePickerValueDetail>;
  'lr-change': CustomEvent<LyraDatePickerValueDetail>;
  input: InputEvent;
  change: Event;
  'lr-focus-day': CustomEvent<{ date: Date }>;
  'lr-view-change': CustomEvent<{ view: LyraDatePickerView; date: Date }>;
  'lr-clear': CustomEvent<null>;
}
export type { LyraDateRangePreset, LyraDateRangePresetBounds } from './date-range-presets.js';

export type LyraDatePickerPresetsPlacement = LyraLabelPlacement;

type DateRangeTimes = { startTime: string; endTime: string };

/**
 * `<lr-date-picker>` — an inline month-grid calendar for picking a single date
 * or a date range. Mirrors the core `<wa-date-picker>` API under `lr-`.
 *
 * Value is ISO 8601: `YYYY-MM-DD` (single) or `YYYY-MM-DD/YYYY-MM-DD` (range).
 *
 * `granularity` (a Lyra extension) changes what one pick selects. `week` keeps the days view and
 * commits the whole week containing the activated day (or week number) as
 * `YYYY-MM-DD/YYYY-MM-DD`, the first and last day of the effective `first-day-of-week` week; in
 * range mode two picks span from the first week to the last. `month` opens on the months view and
 * commits `YYYY-MM`; `year` opens on the years view and commits `YYYY`. Month and year
 * granularity always select one period, so `mode="range"` does not apply to them.
 * Calendar arithmetic and formatting are explicitly proleptic Gregorian, including ISO years
 * 0000–0099; visible day/week digits still follow the effective locale's numbering system.
 *
 * Deliberately does **not** perform implicit form submission on Enter (unlike its `<lr-date-input>`
 * wrapper, which routes through `internal/submit-on-enter.ts`): Enter selects the focused day in
 * the calendar grid — the grid's own commit key, the same carve-out `<lr-textarea>` has for a
 * newline. This element is also not form-associated; the wrapping `<lr-date-input>` is what
 * participates in a `<form>`.
 *
 * Month, year, and decade selection views retain one enabled roving Tab stop. Arrow keys follow
 * their visual four-column grid (mirroring horizontally under RTL), Home and End move to the
 * first and last enabled periods, and Enter or Space drills into the focused period, or commits it
 * when the view matches a `month` or `year` granularity.
 * A period is enabled only when it contains a date selectable under the current bounds,
 * past/future, date-list, weekday, predicate, and pending-range constraints.
 *
 * The days-view title button shows a decorative caret and is described as opening the month and
 * year choice. `caption-layout` (a Lyra extension) can replace it with native month and year
 * selects that move the visible month without changing the value.
 *
 * An authored host aria-label names an enclosing group while each grid retains its own period
 * name. Live constraints repair roving state without moving unrelated focus. Day and period
 * navigation stay within the supported ISO years 0000–9999. PageUp lands on the same day of the
 * previous month or the nearest enabled day before it, never back on the current day. Readonly
 * and disabled pickers preview no pending range or week.
 *
 * @customElement lr-date-picker
 * @event lr-change-request - A user pick (a day click or Enter/Space on a day, a week number
 *   click, a month or year pick under that granularity, or a quick-range preset button) is about
 *   to write `value`; `detail: { value, previousValue }`
 *   carries the proposed ISO value while `value` still holds the current one. In range mode the
 *   first click of a new range proposes the lone start date. Cancelable: calling
 *   `preventDefault()` keeps the current value and `appliedPreset`, and none of
 *   `input`/`lr-input`/`change`/`lr-change` fire. A listener may instead resolve the request by
 *   assigning `value` itself, which also suppresses the built-in commit. Day-range time edits
 *   use the same request and include both proposed clock times. `clear()` and programmatic
 *   writes request nothing.
 * @event lr-input - Calendar selection edit with `value` and `previousValue`, plus both clock times when enabled.
 * @event lr-change - Calendar selection commit with `value` and `previousValue`, plus both clock times when enabled.
 * @event {Event} change - The user committed a value. Bubbling, composed, and non-cancelable.
 * @event {InputEvent} input - The value changed during interaction (range: after the first
 *   click). Bubbling, composed, and non-cancelable.
 * @event lr-focus-day - Keyboard or pointer focus moved to a day; detail is `{ date }`.
 * @event lr-view-change - The user changed the calendar view; detail is `{ view, date }`.
 * @event lr-clear - `clear()` emptied the value; follows its `input` and `change`.
 * @slot header - Replaces the built-in navigation header.
 * @slot previous-icon - Replaces the previous-page icon.
 * @slot next-icon - Replaces the next-page icon.
 * @slot footer - Content below the calendar grids.
 * @slot day-YYYY-MM-DD - Lyra extension for replacing an individual ISO calendar day's content.
 * @csspart date-picker - The visible date-picker shell.
 * @csspart base - Permanent compatibility name on the same visible shell as `date-picker`.
 * @csspart months - The visible-month collection.
 * @csspart month - A visible month wrapper.
 * @csspart header - The month header.
 * @csspart nav - The navigation controls.
 * @csspart title - The month title.
 * @csspart month-label - The month title text; with a single-select `caption-layout`, the text
 *   of the part that has no select.
 * @csspart month-select - The month select of a `dropdown` or `dropdown-months` caption layout.
 * @csspart year-select - The year select of a `dropdown` or `dropdown-years` caption layout.
 * @csspart previous - The previous-month button.
 * @csspart next - The next-month button.
 * @csspart weekdays - The weekday header row.
 * @csspart weekday - A weekday label.
 * @csspart grid - A month date grid.
 * @csspart week - A calendar week row.
 * @csspart day - A calendar day button.
 * @csspart day-today - A day representing today.
 * @csspart day-outside - A day outside the active month.
 * @csspart day-selected - A selected day.
 * @csspart day-range-start - The start of a selected range.
 * @csspart day-range-end - The end of a selected range.
 * @csspart day-range-inner - An interior day in a selected range.
 * @csspart day-range-preview - A day in the pending range preview.
 * @csspart day-disabled - A disabled day.
 * @csspart day-label - The visible day label.
 * @csspart day-weekend - A Saturday or Sunday.
 * @csspart day-placeholder - A non-day grid placeholder.
 * @csspart presets - The quick-range buttons above or at the inline start of the day-range calendar.
 * @csspart times - The time field group in day-range mode with `withTime`.
 * @csspart start-time - The localized start-time field.
 * @csspart end-time - The localized end-time field.
 * @csspart preset-button - One quick-range button; carries `data-active` while its range is the
 *   current value.
 * @cssprop [--lr-date-picker-preset-hover-bg=var(--lr-color-brand-quiet)] - Hover background of a
 *   quick-range button.
 * @cssprop [--lr-date-picker-preset-hover-border-color=var(--lr-color-brand)] - Hover border color
 *   of a quick-range button.
 * @cssprop --lr-date-picker-preset-pressed-border-color - Pressed border color of a quick-range
 *   button; defaults to an active-state mix of `--lr-color-brand`.
 * @cssprop [--lr-date-picker-preset-selected-border-color=var(--lr-color-brand)] - Border color of
 *   the selected quick-range button.
 * @cssprop --lr-date-picker-preset-pressed-bg - Pressed background of a quick-range button, named
 *   like `lr-time-range`'s; defaults to a mix of the hover background with the shared active mix
 *   partner.
 * @cssprop [--lr-date-picker-preset-selected-bg=var(--lr-color-brand)] - Background of the
 *   quick-range button whose range is currently selected.
 * @cssprop [--lr-date-picker-preset-selected-color=var(--lr-color-on-brand)] - Foreground color
 *   of the selected quick-range button.
 * @csspart weeknumbers - The week-number column.
 * @csspart weeknumber - One week number.
 * @csspart footer - The footer region.
 * @csspart view-grid - A month/year/decade selection grid.
 * @csspart view-row - A row in a selection grid.
 * @csspart view-cell - A cell in a selection grid.
 * @csspart view-item - A month/year/decade selection button.
 * @csspart view-item-disabled - A disabled selection item.
 * @csspart view-item-selected - The item containing the selected date.
 * @csspart view-item-today - The item containing today.
 * @cssprop [--lr-date-picker-cell-size=var(--lr-size-2-25rem)] - Inline and block size of each
 *   day cell and the matching calendar grid track.
 * @cssprop [--lr-date-picker-month-gap=var(--lr-space-l)] - Gap between visible months.
 * @cssprop [--lr-date-picker-header-gap=var(--lr-space-s)] - Month-header child gap.
 * @cssprop [--lr-date-picker-radius=var(--lr-radius)] - Calendar and control corner radius.
 * @cssprop [--lr-date-picker-padding=var(--lr-space-s)] - Padding of the calendar surface
 *   (`[part="base"]`). `frame="plain"` reads it too, with `0` as its fallback.
 * @cssprop [--lr-date-picker-bg=var(--lr-color-surface)] - Background of the calendar surface.
 *   `frame="plain"` still paints transparent.
 * @cssprop [--lr-date-picker-border-color=var(--lr-color-border)] - Border color of the calendar
 *   surface. `frame="plain"` draws no border.
 * @cssprop [--lr-date-picker-nav-hover-bg=var(--lr-color-brand-quiet)] - Hover background of the
 *   `[part="previous"]`/`[part="next"]` month-navigation buttons.
 * @cssprop [--lr-date-picker-nav-active-bg=color-mix(in oklab, var(--lr-date-picker-nav-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Pressed month-navigation background.
 * @cssprop [--lr-date-picker-title-hover-color=var(--lr-color-brand)] - Hovered title color.
 * @cssprop [--lr-date-picker-title-active-color=var(--lr-color-brand)] - Pressed title color.
 * @cssprop [--lr-date-picker-title-active-bg=var(--lr-color-brand-quiet)] - Pressed title background.
 * @cssprop [--lr-date-picker-title-active-radius=var(--lr-date-picker-radius)] - Pressed title corner radius.
 * @cssprop [--lr-date-picker-day-hover-bg=var(--lr-color-brand-quiet)] - Day hover background.
 * @cssprop [--lr-date-picker-day-active-bg=color-mix(in oklab, var(--lr-date-picker-day-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Day pressed background.
 * @cssprop [--lr-date-picker-day-outside-color=var(--lr-color-text-quiet)] - Adjacent-month day color.
 * @cssprop [--lr-date-picker-today-outline=var(--lr-color-brand)] - Today outline color.
 * @cssprop [--lr-date-picker-range-bg=var(--lr-color-brand-quiet)] - Selected-range interior background.
 * @cssprop [--lr-date-picker-range-preview-bg=var(--lr-date-picker-range-bg, var(--lr-color-brand-quiet))] - Pending-range preview background.
 * @cssprop [--lr-date-picker-range-color=var(--lr-color-text)] - Adjacent-month range text color.
 * @cssprop [--lr-date-picker-selected-bg=var(--lr-color-brand)] - Selected day/range-endpoint background.
 * @cssprop [--lr-date-picker-selected-color=var(--lr-color-on-brand)] - Selected day/range-endpoint text color.
 * @cssprop [--lr-date-picker-disabled-color=var(--lr-color-text-quiet)] - Disabled day text color.
 * @cssprop [--lr-date-picker-disabled-opacity=var(--lr-opacity-disabled)] - Disabled day opacity.
 * @cssprop [--lr-date-picker-view-hover-bg=var(--lr-color-brand-quiet)] - Selection-view item hover background.
 * @cssprop [--lr-date-picker-view-active-bg=color-mix(in oklab, var(--lr-date-picker-view-hover-bg, var(--lr-color-brand-quiet)), var(--lr-color-mix-partner) var(--lr-color-mix-active))] - Selection-view item pressed background.
 * @cssprop [--lr-date-picker-view-selected-bg=var(--lr-color-brand)] - Selected selection-view item background.
 * @cssprop [--lr-date-picker-view-selected-color=var(--lr-color-on-brand)] - Selected selection-view item text color.
 * @cssprop [--lr-date-picker-view-today-outline=var(--lr-color-brand)] - Current-period selection-view outline.
 * @cssprop [--lr-date-picker-view-disabled-opacity=var(--lr-opacity-disabled)] - Disabled selection-view item opacity.
 * @cssstate disabled - Matches while date selection and navigation are disabled.
 * @cssstate range - Matches while `mode="range"` is active.
 * @cssstate readonly - Matches while selection is read-only.
 * @status stable
 * @since 4.0.0
 */
export class LyraDatePicker extends LyraElement<LyraDatePickerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    datePickerTitleDescription: LYRA_DEFAULT_datePickerTitleDescription,
    knownDateMonth: LYRA_DEFAULT_knownDateMonth,
    knownDateYear: LYRA_DEFAULT_knownDateYear,
    next: LYRA_DEFAULT_next,
    nextMonth: LYRA_DEFAULT_nextMonth,
    previous: LYRA_DEFAULT_previous,
    previousMonth: LYRA_DEFAULT_previousMonth,
    rangeEnd: LYRA_DEFAULT_rangeEnd,
    rangeStart: LYRA_DEFAULT_rangeStart,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, srOnly, scrollOverflowFadeStyles, styles];

  /** The sequence is bounded/detached/frozen while applying a preset still reports its exact
   * caller-owned source identity through `appliedPreset`. */
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['presets']);
  protected static override readonly identityCollectionProperties = Object.freeze(['presets']);

  // A listener that answers `lr-change-request` by writing `value` finishes before
  // the built-in commit runs; the guard records that it wrote at all.
  private readonly selectGuard = new VetoWriteGuard();
  private _value = '';
  /** ISO value: `YYYY-MM-DD` or `YYYY-MM-DD/YYYY-MM-DD`; `YYYY-MM` or `YYYY` under a `month` or
   * `year` granularity, which also accept a full date and read it as the period containing it. */
  @property({ reflect: true })
  get value(): string {
    return this._value;
  }
  set value(next: string) {
    // Unconditional, including the value already held: the guard records that a write happened.
    markVetoGuardWrite(this.selectGuard);
    const old = this._value;
    this._value = next;
    this.requestUpdate('value', old);
  }
  /**
   * What one pick selects: `day` (the default), `week` (the whole week containing the picked day,
   * starting on the effective first day of the week), `month` or `year`. `month` and `year` open
   * on their own selection view and commit instead of drilling down; finer views are unavailable.
   * Unknown values become `day`.
   */
  @property({ converter: granularityConverter })
  granularity: LyraDatePickerGranularity = 'day';
  /**
   * Days-view header layout. `label` (the default) shows the month title, which opens the months
   * view. `dropdown` replaces it with a month select and a year select; `dropdown-months` and
   * `dropdown-years` show only one select next to the other part as text. The selects move the
   * view, never the value, and emit `lr-view-change` on the first visible month. Years run from `min` to
   * `max`, at most 100 years on each side of the shown year (an unbounded end also stops there). Months and years with no selectable
   * day are disabled. Month and year granularity never show the days view, so this has no effect
   * there. Unknown values become `label`.
   */
  @property({ attribute: 'caption-layout', converter: captionLayoutConverter })
  captionLayout: LyraDatePickerCaptionLayout = 'label';
  /** Selection mode: `single` date or `range` of two dates; any other value becomes `single`.
   * Applies to `day` and `week` granularity; a month or year pick is always single. */
  @property({ converter: modeConverter, reflect: true }) mode: CalendarMode =
    'single';
  /** Earliest selectable date as ISO `YYYY-MM-DD`; earlier dates are disabled. Empty means no lower bound. */
  @property({ reflect: true }) min = '';
  /** Latest selectable date as ISO `YYYY-MM-DD`; later dates are disabled. Empty means no upper bound. */
  @property({ reflect: true }) max = '';
  /** Disables the whole calendar; no date or navigation control can be activated. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Keeps the calendar navigable but prevents the user from changing the selection. */
  @property({ type: Boolean, reflect: true }) readonly = false;
  /** Number of months shown side by side, `1` or `2`. */
  @property({ converter: monthsConverter, reflect: true }) months: 1 | 2 = 1;
  /** Visual size — scales the private default behind `--lr-date-picker-cell-size` proportionally; not pixel-matched to
   *  `lr-input`'s row-height scale (a calendar cell isn't a text row). The Web Awesome / Shoelace spellings
   *  `small`/`medium`/`large` are accepted for `s`/`m`/`l`, so a migration is a tag rename with no
   *  attribute rewrite. */
  @property({ reflect: true }) size: LyraSize = 'm';
  /** Container treatment — the shared `frame` vocabulary, not a fill. `'card'` (the default) keeps
   *  the padded, filled, bordered calendar surface; `'plain'` removes the background and border,
   *  inherits the host's corner radius and drops the padding (still settable through
   *  `--lr-date-picker-padding`), for a picker placed inside a surface that already frames it, such
   *  as an `lr-popover`, a card or a drawer, so only one frame is drawn. */
  @property({ reflect: true }) frame: LyraFrame = 'card';
  @property({ reflect: true }) override locale = '';
  /** First weekday column: `sun`..`sat`, or `auto` to follow the effective locale. */
  @property({ attribute: 'first-day-of-week', reflect: true })
  firstDayOfWeek: LyraDatePickerFirstDayOfWeek = 'auto';
  /** Weekday header style: `narrow`, `short` or `long`. */
  @property({
    attribute: 'weekday-format',
    converter: weekdayFormatConverter,
    reflect: true,
  })
  weekdayFormat: WeekdayFormat = 'short';
  /** Disables every date before today. */
  @property({ type: Boolean, attribute: 'disable-past', reflect: true })
  disablePast = false;
  /** Disables every date after today. */
  @property({ type: Boolean, attribute: 'disable-future', reflect: true })
  disableFuture = false;
  /** Shows the days of adjacent months in the leading and trailing cells of the grid. */
  @property({ type: Boolean, attribute: 'with-outside-days', reflect: true })
  withOutsideDays = false;
  /** Shows a week-number column. */
  @property({ type: Boolean, attribute: 'with-week-numbers', reflect: true })
  withWeekNumbers = false;
  /** Dates to disable: a comma/space-separated string of ISO dates, or an array of ISO strings or `Date` objects.
   * The first 10,000 entries count; entries that are not days in years 0000-9999 are ignored. */
  @property({ attribute: 'disabled-dates' })
  disabledDates: LyraDatePickerDisabledDates = '';
  /** Weekdays to disable, as comma- or space-separated names or numbers (`0` = Sunday, e.g. `sat,sun`).
   * From script, a single integer `0`-`6` also works; any other non-string value disables nothing. */
  @property({ attribute: 'disabled-days-of-week' }) disabledDaysOfWeek = '';
  /** Optional JavaScript predicate that disables matching calendar dates. */
  @property({ attribute: false }) isDateDisabled?: (date: Date) => boolean;
  /** Optional JavaScript renderer for individual calendar-day content. A day showing custom
   *  content is named from that content followed by a visually hidden full date. */
  @property({ attribute: false }) dayContent?: LyraDatePickerDayContent;

  /** Quick-range placement. `start` places the list beside the calendar when it fits. */
  @property({ attribute: 'presets-placement' }) presetsPlacement: LyraDatePickerPresetsPlacement = 'top';
  /** Shows optional local wall-clock times in day-range mode. */
  @property({ type: Boolean, attribute: 'with-time' }) withTime = false;
  /** Local range start time as `HH:mm`, or empty for an unspecified time. */
  @property({ attribute: 'start-time' }) startTime = '';
  /** Local range end time as `HH:mm`, or empty for an unspecified time. */
  @property({ attribute: 'end-time' }) endTime = '';

  private get timeEnabled(): boolean {
    return this.withTime && this.effectiveMode === 'range' && this.effectiveGranularity === 'day';
  }

  private _presets: readonly LyraDateRangePreset[] = Object.freeze([]);
  /**
   * Quick-range options rendered as a `[part="presets"]` button row above the calendar, for the
   * dashboard time-filter shape (Today / Last 7 days / Last 30 days / This month / All time).
   *
   * Range mode only — a preset names two dates, so it has no meaning for a single-date picker and
   * is ignored there rather than rendering a row that cannot do anything. Unset renders nothing at
   * all. Non-array runtime assignments normalize to the same
   * empty collection instead of reaching the render path. Blank labels are omitted; inadmissible
   * ranges render disabled. Interior days do not all need to be enabled.
   *
   * Applying one commits the range exactly as a two-click selection would (clamped to `min`/`max`,
   * then admitted against endpoint and inclusive `minRange`/`maxRange` constraints before
   * `input` followed by `change`), so a consumer's existing change handling needs no special
   * case. The active preset carries `aria-pressed="true"` and `data-active`, mirroring
   * `<lr-time-range>`'s preset row. Assign a different array to update: mutating an array and assigning it again does not.
   */
  @property({ attribute: false })
  get presets(): readonly LyraDateRangePreset[] {
    return this._presets;
  }
  set presets(next: readonly LyraDateRangePreset[]) {
    const old = this._presets;
    this._presets = isSafeArray(next) ? next : Object.freeze([]);
    this.requestUpdate('presets', old);
  }

  private _appliedPreset?: LyraDateRangePreset;

  /**
   * The preset whose button produced the current `value`, or `undefined` when the range was picked
   * by hand, cleared, or changed externally. Clearing removes identity before value events;
   * external changes clear it silently. Read it inside your own `change`/`input` handler.
   *
   * Exists because a dashboard filter has to persist WHICH preset is active, not the pair it froze
   * to: "Last 7 days" must still mean the last 7 days after tomorrow's reload. That fact is not
   * recoverable from `value` -- re-deriving it by string-matching is the mapping table `presets`
   * exists to delete, and it is ambiguous anyway (Today and This month coincide on the 1st of a
   * month, and a hand-picked range can equal a preset's pair by construction).
   *
   * A property rather than an event detail: `input`/`change` are NATIVE events here, deliberately
   * indistinguishable from a manual selection so existing handlers need no special case, and a
   * native Event cannot carry a detail without changing its type.
   */
  get appliedPreset(): LyraDateRangePreset | undefined {
    return this._appliedPreset;
  }

  /**
   * Resolves a preset's bounds, treating an omitted/empty `start` or `end` as open and falling back
   * to `min`/`max`. Returns null when an open bound has no corresponding limit -- there is simply no
   * date to use, and `value`'s `YYYY-MM-DD/YYYY-MM-DD` form has no unbounded spelling.
   */
  private resolvePresetRange(preset: LyraDateRangePresetBounds): ({ from: Date; to: Date } & DateRangeTimes) | null {
    const bound = (own: string | undefined, fallback: string): Date | null => {
      const text = typeof own === 'string' && own.trim() ? own : fallback;
      return text ? parseISO(text) : null;
    };
    const min = parseISO(this.min);
    const max = parseISO(this.max);
    if (min && max && min > max) return null;
    const start = bound(preset.start, this.min);
    const end = bound(preset.end, this.max);
    if (!start || !end) return null;
    let from = clampDate(start, min, max);
    let to = clampDate(end, min, max);
    let startTime = isSameDay(from, start) ? normalizeRangeTime(preset.startTime) : '';
    let endTime = isSameDay(to, end) ? normalizeRangeTime(preset.endTime) : '';
    if (to < from) {
      [from, to] = [to, from];
      [startTime, endTime] = [endTime, startTime];
    }
    const times = { startTime, endTime };
    return this.admitsRange(from, to, min, max, this.resolvedToday()) && this.admitsTimes(from, to, times)
      ? { from, to, ...times }
      : null;
  }
  /** Minimum range length in inclusive days; `0` means no minimum. Range mode only. */
  @property({ converter: blankNumberConverter(0), attribute: 'min-range', reflect: true })
  minRange = 0;
  /** Maximum range length in inclusive days; `0` means no maximum. Range mode only. */
  @property({ converter: blankNumberConverter(0), attribute: 'max-range', reflect: true })
  maxRange = 0;
  /** Whether the previous/next buttons move by the number of visible `months` or by a single month. */
  @property({ attribute: 'page-by', reflect: true, converter: pageByConverter })
  pageBy: LyraDatePickerPageBy = 'months';
  /** IANA reporting zone for instant accessors, today and preset anchors. Empty uses the browser zone. */
  @property({ attribute: 'time-zone' }) timeZone = '';

  /** ISO date (`YYYY-MM-DD`) that overrides what counts as today; empty uses the system date. */
  @property({ reflect: true }) today = '';
  /** ISO date (`YYYY-MM-DD`) of the day that holds the roving focus and anchors the visible month; empty uses the selection or the first enabled date. */
  @property({ attribute: 'focused-date', reflect: true }) focusedDate = '';
  /** Active calendar view: `days`, `months`, `years` or `decades`. */
  @property({ reflect: true, converter: viewConverter })
  view: LyraDatePickerView = 'days';
  /** Accessible label for the previous-page button. Omitted copy localizes ("Previous month", or
   * "Previous" outside the days view); explicit text, even empty, wins verbatim.
   * @default 'Previous month'
   */
  @property({ attribute: 'previous-label' })
  previousLabel = 'Previous month';
  private previousLabelAuthored = false;

  /** Accessible label for the next-page button. Omitted copy localizes ("Next month", or "Next"
   * outside the days view); explicit text, even empty, wins verbatim.
   * @default 'Next month'
   */
  @property({ attribute: 'next-label' })
  nextLabel = 'Next month';
  private nextLabelAuthored = false;

  @state() private viewDate = localDate(
    new Date().getFullYear(),
    new Date().getMonth(),
    1
  );
  @state() private rangePreview: Date | null = null;
  private focusedViewStart = '';
  private focusPending = false;
  private viewFocusPending = false;
  private restoringViewFocus = false;
  private readonly internals = attachInternalsSafely(this);
  private disabledDatesCacheSource?: LyraDatePickerDisabledDates;
  private disabledDatesCache = new Set<string>();
  private disabledWeekdaysCacheSource?: string;
  private disabledWeekdaysCache = new Set<number>();
  // A selection view asks about the same periods while it renders, resolves
  // roving focus, and processes keyboard navigation. Availability can depend
  // on every date constraint, so retain each answer only for the current
  // reactive update.
  private viewPeriodAvailabilityCache = new Map<string, boolean>();
  // Stable per-instance ids for each visible month's title, referenced by
  // that month's grid via aria-labelledby -- `months` only ever renders 1 or
  // 2 months, so two ids always suffice regardless of which is in use.
  private readonly titleIds = [
    nextId('date-picker-title'),
    nextId('date-picker-title'),
  ];
  private readonly titleDescriptionId = nextId('date-picker-title-description');
  // Set right before `commit()` assigns `value`, so `willUpdate` can tell its
  // own write apart from an external assignment. Internal commits already
  // know the right date is on-screen (it's the cell the user just clicked, or
  // the view the user navigated to), so they must not force the view back to
  // `selection.from`'s month -- only an externally-set `value` should do that.
  private committedValue: string | undefined;
  private constraintFocusOwner: Element | undefined;

  static override get observedAttributes(): string[] {
    const attributes = super.observedAttributes;
    observeReactivePropertyWrites(this.prototype, ['previousLabel', 'nextLabel'], (instance: LyraDatePicker, name, value) => {
      const authored = value != null;
      let ownershipChanged = false;
      switch (name) {
        case 'previousLabel':
          // The field initializer precedes its ownership flag; later equal writes are authored.
          if (instance.previousLabelAuthored === undefined) return;
          ownershipChanged = authored !== instance.previousLabelAuthored;
          instance.previousLabelAuthored = authored;
          break;
        case 'nextLabel':
          // The field initializer precedes its ownership flag; later equal writes are authored.
          if (instance.nextLabelAuthored === undefined) return;
          ownershipChanged = authored !== instance.nextLabelAuthored;
          instance.nextLabelAuthored = authored;
          break;
      }
      if (ownershipChanged) instance.requestUpdate();
    });
    observeReactivePropertyWrites(this.prototype, ['startTime', 'endTime'], (instance: LyraDatePicker) => {
      markVetoGuardWrite(instance.selectGuard);
    });
    return attributes;
  }

  constructor() {
    super();
    // `months` renders 1 or 2 `.calendar-scroll` regions (one per visible month), each
    // independently able to overflow its own allocation (size="xl", with-week-numbers's extra
    // column) -- see the comment on `.calendar-scroll` in date-picker.styles.ts for why this
    // scrolls rather than shrinks. Two independent controllers, one per region, mirror
    // lr-widget's own two-row wiring (`[part="actions"]`/`[part="view-toggles"]`) rather than a
    // single shared one, since either region can overflow on its own regardless of the other.
    observeScrollOverflow(
      this,
      () =>
        this.renderRoot.querySelectorAll('.calendar-scroll')[0] as
          | HTMLElement
          | undefined
    );
    observeScrollOverflow(
      this,
      () =>
        this.renderRoot.querySelectorAll('.calendar-scroll')[1] as
          | HTMLElement
          | undefined
    );
  }

  /** The caption selects and time fields are internal; their own events never pose as the picker's. */
  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, [...BUILDER_CHILD_EVENTS, 'focus', 'blur']);
    return root;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.pageAnnouncements.adopted();
  }

  override disconnectedCallback(): void {
    // A hover preview, a queued focus repair and a pending page announcement belong to this
    // connection; a reattached picker starts from its committed state.
    if (this.rangePreview) this.rangePreview = null;
    this.focusPending = false;
    this.viewFocusPending = false;
    this.announcePage = false;
    this.constraintFocusOwner = undefined;
    super.disconnectedCallback();
  }

  private get effectiveGranularity(): LyraDatePickerGranularity {
    return normalizeGranularity(this.granularity);
  }

  private get effectiveMode(): CalendarMode {
    const granularity = this.effectiveGranularity;
    return granularity === 'month' || granularity === 'year' ? 'single' : normalizeCalendarMode(this.mode);
  }

  private get visibleMonths(): 1 | 2 {
    return normalizeCalendarMonths(this.months);
  }

  private get effectiveWeekdayFormat(): WeekdayFormat {
    return normalizeWeekdayFormat(this.weekdayFormat);
  }

  private get effectiveView(): LyraDatePickerView {
    const view = normalizeView(this.view);
    const floor = granularityView(this.effectiveGranularity);
    return VIEW_ORDER.indexOf(view) < VIEW_ORDER.indexOf(floor) ? floor : view;
  }

  /** Parsed range view of `value`. Under a `month` or `year` granularity `from` is the first day
   * of the selected period and `to` is `null`. Writes share `valueAsRange` normalization and stay
   * silent. */
  get selection(): DateRange {
    // split() always yields a first part.
    const parts = (this.value ?? '').split('/');
    const granularity = this.effectiveGranularity;
    if (granularity === 'month' || granularity === 'year') {
      const text = parts[0]!;
      const date = parseISO(text) ?? parseCoarsePeriod(text);
      return { from: date && this.viewPeriodStart(date, granularity === 'year' ? 'years' : 'days'), to: null };
    }
    return { from: parseISO(parts[0]!), to: parseISO(parts[1] ?? '') };
  }

  set selection(next: DateRange) {
    this.value = calendarRangeValue(next, '');
  }

  /** Date view of a single-mode value (the first day of a week, month or year). Writes serialize
   * to local ISO in the current granularity and are silent. */
  get valueAsDate(): Date | null {
    if (!this.timeZone) return this.valueAsLocalDate;
    if (this.effectiveMode !== 'single') return null;
    const local = this.valueAsLocalDate;
    const iso = this.effectiveGranularity === 'month' || this.effectiveGranularity === 'year'
      ? local && formatISO(local) : this.value.trim().split('/')[0];
    return iso && local ? zonedDateToInstant(iso, this.timeZone) : null;
  }

  set valueAsDate(next: Date | null) {
    if (!this.timeZone) { this.valueAsLocalDate = next; return; }
    const iso = calendarDayOf(next, this.timeZone);
    if (this.effectiveGranularity === 'day' || !iso) this.value = iso;
    else this.valueAsLocalDate = parseISO(iso);
  }

  /** The selected date at browser-local midnight, independently of timeZone. */
  get valueAsLocalDate(): Date | null {
    return this.effectiveMode === 'single' ? this.selection.from : null;
  }

  set valueAsLocalDate(next: Date | null) {
    const date = copyNativeDate(next);
    // A date outside years 0000-9999 has no ISO form; it clears rather than writing a half value.
    if (!date || !formatISO(date)) {
      this.value = '';
      return;
    }
    if (this.effectiveGranularity === 'week') {
      this.value = this.serialize(this.weekStart(date), this.weekEnd(date));
      return;
    }
    this.value = this.serialize(date, null);
  }

  /** The value at UTC midnight, like a native date input's `valueAsDate`. */
  get valueAsUTCDate(): Date | null {
    const local = this.valueAsLocalDate;
    return local ? utcDate(local.getFullYear(), local.getMonth(), local.getDate()) : null;
  }

  set valueAsUTCDate(next: Date | null) {
    const date = copyNativeDate(next);
    this.valueAsLocalDate = date && localDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  }

  /** Date range. In a named zone the end is its final millisecond. Writes normalize reversed days; an
   * endpoint outside years 0000-9999 is dropped, and a range whose fields throw clears the value. */
  get valueAsRange(): DateRange {
    if (this.effectiveMode !== 'range') return { from: null, to: null };
    if (!this.timeZone) return this.selection;
    const [from = '', to = ''] = this.value.split('/');
    return { from: zonedDateToInstant(from, this.timeZone), to: zonedDateToInstant(to, this.timeZone, 'end') };
  }

  set valueAsRange(next: DateRange) {
    this.value = dateRangeValue(next, this.timeZone);
  }

  private get focusedDateValue(): Date | null {
    return parseISO(this.focusedDate);
  }

  private setFocusedDate(date: Date | null): void {
    this.focusedDate = date ? formatISO(date) : '';
  }

  /** The day a server rendered as today, from its markup. Only the hydrating render uses it. */
  private serverToday: Date | null = null;

  /**
   * Hydration keeps the server's attributes as they are, so its first render must read the server's
   * clock rather than this one. The update right after it moves to the browser's own today.
   */
  private adoptServerToday(): void {
    let settled = false;
    this.seedFirstRenderState(() => {
      settled = true;
      const adopted = this.serverToday;
      if (!adopted) return;
      this.serverToday = null;
      this.viewPeriodAvailabilityCache.clear();
      // A calendar that opened on the server's month follows the browser's unless it has moved.
      if (!this.value && !this.focusedDate && this.viewDate.getFullYear() === adopted.getFullYear() &&
          this.viewDate.getMonth() === adopted.getMonth()) {
        const today = this.resolvedToday();
        this.viewDate = localDate(today.getFullYear(), today.getMonth(), 1);
      }
      this.requestUpdate();
    });
    if (settled || typeof Node === 'undefined') return;
    const marked = this.shadowRoot?.querySelector('[data-server-today]');
    this.serverToday = parseISO(marked?.getAttribute('data-server-today') ?? '');
    if (this.serverToday && !this.value && !this.focusedDate)
      this.viewDate = localDate(this.serverToday.getFullYear(), this.serverToday.getMonth(), 1);
  }

  /** Serialized by a server render that read its own clock; absent from every settled browser render. */
  private get serverTodayMark(): string | typeof nothing {
    if (parseISO(this.today)) return nothing;
    return typeof Node === 'undefined' || this.serverToday ? formatISO(this.resolvedToday()) : nothing;
  }

  private resolvedToday(): Date {
    const configured = parseISO(this.today);
    const today = configured ?? this.serverToday ?? calendarAnchor(new Date(), this.timeZone);
    return localDate(today.getFullYear(), today.getMonth(), today.getDate());
  }

  private syncCustomStates(): void {
    setCustomState(this.internals, 'disabled', this.disabled);
    setCustomState(this.internals, 'range', this.effectiveMode === 'range');
    setCustomState(this.internals, 'readonly', this.readonly);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed); // no-op in LyraElement/ReactiveElement today, but a future mixin's
    // willUpdate() layered under this class must still run.
    if (!this.hasUpdated) this.adoptServerToday();
    if ((this.readonly || this.disabled) && this.rangePreview) this.rangePreview = null;
    // The value only changes availability through a pending day range (minRange/maxRange).
    const valueNeutral = this.effectiveMode !== 'range' || this.effectiveGranularity !== 'day';
    if (changed.size === 0 || [...changed.keys()].some((key) =>
      !AVAILABILITY_NEUTRAL_KEYS.has(key) && !(key === 'value' && valueNeutral)))
      this.viewPeriodAvailabilityCache.clear();
    if ((changed.has('timeZone') || changed.has('today')) && !this.value && !this.focusedDate) {
      const today = this.resolvedToday();
      this.viewDate = localDate(today.getFullYear(), today.getMonth(), 1);
    }
    this.syncGranularityView(changed);
    const activeElement = shadowFocusTarget(this);
    // Every rendered view item carries data-view-start.
    const activeViewStart = activeElement?.matches('[part~="view-item"]')
      ? parseISO(activeElement.getAttribute('data-view-start')!)
      : null;
    if (changed.has('value')) {
      const external = this.committedValue !== this.value;
      this.committedValue = undefined;
      if (external) this._appliedPreset = undefined;
      if (external && this.value) {
        const from = this.selection.from;
        if (from)
          this.viewDate = localDate(from.getFullYear(), from.getMonth(), 1);
      }
    }

    if (changed.has('focusedDate')) {
      const focused = this.focusedDateValue;
      if (focused && !this.isVisibleDate(focused)) {
        this.viewDate = this.viewDateForFocus(focused);
      }
    }

    const min = parseISO(this.min);
    const max = parseISO(this.max);
    const today = this.resolvedToday();
    this.viewDate = this.clampViewAnchor(this.viewDate);
    this.normalizeFocusedDate(min, max, today);
    this.clampViewDateToEnabledPeriod();
    this.syncCustomStates();

    if (activeViewStart && this.effectiveView !== 'days') {
      const next = this.resolveViewFocus(this.viewPeriods());
      if (next && !isSameDay(activeViewStart, next)) {
        this.setFocusedViewStart(next);
        this.viewFocusPending = true;
      }
    }
  }

  /** Keeps `view` readback on a view the granularity can show, and returns a picker leaving a
   * month or year granularity to the days view. Day granularity never rewrites `view`. */
  private syncGranularityView(changed: PropertyValues): void {
    if (!changed.has('granularity') && !changed.has('view')) return;
    const granularity = this.effectiveGranularity;
    if (granularity === 'month' || granularity === 'year') {
      const view = this.effectiveView;
      if (this.view !== view) this.view = view;
      return;
    }
    const previous = changed.has('granularity')
      ? normalizeGranularity(changed.get('granularity'))
      : granularity;
    if (previous !== granularity && this.view === granularityView(previous)) this.view = 'days';
  }

  /** First day of the week containing `date`, under the effective first day of the week. */
  private weekStart(date: Date): Date {
    return selectionWeekStart(date, this.fdow);
  }

  /** Last day of the week containing `date`. */
  private weekEnd(date: Date): Date {
    return selectionWeekEnd(date, this.fdow);
  }

  /** The whole weeks a week-granularity selection covers. */
  private weekSpan(selection: DateRange): DateRange {
    const { from, to } = selection;
    return from ? { from: this.weekStart(from), to: this.weekEnd(to ?? from) } : { from: null, to: null };
  }

  /** The weeks a hover would select: the hovered row, or the pending start week through it. */
  private weekPreviewSpan(selection: DateRange): ViewPeriod | null {
    if (!this.rangePreview) return null;
    let start = this.weekStart(this.rangePreview);
    let end = this.weekEnd(this.rangePreview);
    const { from, to } = selection;
    if (this.effectiveMode === 'range' && from && !to) {
      const pendingStart = this.weekStart(from);
      const pendingEnd = this.weekEnd(from);
      if (pendingStart < start) start = pendingStart;
      if (pendingEnd > end) end = pendingEnd;
    }
    return { start, end };
  }

  private get fdow(): number {
    return resolveFirstDayOfWeek(this.firstDayOfWeek, this.effectiveLocale);
  }

  private get disabledDateKeys(): ReadonlySet<string> {
    if (this.disabledDatesCacheSource === this.disabledDates)
      return this.disabledDatesCache;
    this.disabledDatesCacheSource = this.disabledDates;
    this.disabledDatesCache = new Set(projectDisabledDateKeys(this.disabledDates));
    return this.disabledDatesCache;
  }

  private get disabledWeekdays(): ReadonlySet<number> {
    if (this.disabledWeekdaysCacheSource === this.disabledDaysOfWeek)
      return this.disabledWeekdaysCache;
    this.disabledWeekdaysCacheSource = this.disabledDaysOfWeek;
    this.disabledWeekdaysCache = parseDisabledWeekdays(this.disabledDaysOfWeek);
    return this.disabledWeekdaysCache;
  }

  /** O(1) answer for a calendar where no day can ever be selected. */
  private get allDatesDisabled(): boolean {
    return this.disabled || this.disabledWeekdays.size >= 7;
  }

  private isDisabled(
    d: Date,
    min: Date | null,
    max: Date | null,
    today: Date,
    pendingRange = true
  ): boolean {
    if (!Number.isFinite(d.getTime()) || d.getFullYear() < 0 || d.getFullYear() > 9999) return true;
    // readonly days stay reachable; selectDate() ignores them.
    if (this.disabled) return true;
    if (min && d < min) return true;
    if (max && d > max) return true;
    if (this.disablePast && d < today) return true;
    if (this.disableFuture && d > today) return true;
    if (this.disabledDateKeys.has(formatISO(d))) return true;
    if (this.disabledWeekdays.has(d.getDay())) return true;
    try {
      if (this.isDateDisabled?.(new Date(d.getTime()))) return true;
    } catch {
      // A consumer predicate is advisory. A thrown predicate must not make the calendar unusable.
    }
    if (pendingRange && this.effectiveMode === 'range' && this.effectiveGranularity === 'day') {
      const { from, to } = this.selection;
      if (from && !to && !isSameDay(from, d)) {
        const length = inclusiveDayCount(from, d);
        const minimum = finiteCount(this.minRange, 0);
        const maximum = finiteCount(this.maxRange, 0);
        if (minimum > 0 && length < minimum) return true;
        if (maximum > 0 && length > maximum) return true;
      }
    }
    return false;
  }

  /**
   * Finds the closest enabled date around an invalid roving-focus anchor.
   * Constraints can move the first valid date outside the current month, so
   * the search deliberately isn't limited to the visible grid.
   */
  private nearestEnabledDate(
    anchor: Date,
    min: Date | null,
    max: Date | null,
    today: Date
  ): Date | null {
    if (this.allDatesDisabled) return null;
    let lower = min ?? localDate(0);
    let upper = max ?? localDate(9999, 11, 31);
    if (this.disablePast && today > lower) lower = today;
    if (this.disableFuture && today < upper) upper = today;
    if (lower > upper) return null;
    anchor = clampDate(anchor, lower, upper);
    if (!this.isDisabled(anchor, min, max, today))
      return new Date(anchor.getTime());
    for (let distance = 1; distance <= 732; distance++) {
      const before = localDate(
        anchor.getFullYear(),
        anchor.getMonth(),
        anchor.getDate() - distance
      );
      if (!this.isDisabled(before, min, max, today)) return before;
      const after = localDate(
        anchor.getFullYear(),
        anchor.getMonth(),
        anchor.getDate() + distance
      );
      if (!this.isDisabled(after, min, max, today)) return after;
    }
    return null;
  }

  private isVisibleDate(date: Date): boolean {
    const start = localDate(
      this.viewDate.getFullYear(),
      this.viewDate.getMonth(),
      1
    );
    const end = addMonths(start, this.visibleMonths);
    return date >= start && date < end;
  }

  /**
   * Keeps the grid's single `tabindex="0"` cell usable when a selected or
   * previously focused date becomes disabled through a live constraint
   * update. An all-disabled calendar intentionally has no focusable day.
   */
  private normalizeFocusedDate(
    min: Date | null,
    max: Date | null,
    today: Date
  ): void {
    const anchor = this.focusedDateValue ?? this.selection.from ??
      (this.effectiveView === 'days' ? this.viewDate : null);
    if (!anchor) return;

    const disabled = this.isDisabled(anchor, min, max, today);
    if (!disabled && this.isVisibleDate(anchor)) return;

    const next = disabled
      ? this.nearestEnabledDate(anchor, min, max, today)
      : this.firstEnabledDate(min, max, today);
    if (!next) {
      this.setFocusedDate(null);
      this.focusPending = false;
      return;
    }

    this.setFocusedDate(next);
    this.viewDate = this.viewDateForFocus(next);
    // Only take real DOM focus when a live constraint change genuinely
    // invalidated a cell that already had it -- e.g. min/max tightening out
    // from under the focused day. Re-anchoring the roving tabindex because the
    // anchor merely scrolled out of view (nav() moving viewDate) must not
    // steal focus off whatever the user is actually operating (a nav button,
    // or nothing at all); onGridKey and goToDate already arm focusPending
    // explicitly for the keyboard-driven paths that should take focus.
const active = shadowFocusTarget(this);
    if (disabled && active?.matches('[part~="day"]')) {
      this.constraintFocusOwner = active;
      this.focusPending = true;
    }
  }

  /** The first enabled day at/after the first visible month's start, scanning
   *  forward across all visible months -- used as the sole focusable day when
   *  there's no selection and no prior keyboard focus, so the empty-grid case
   *  never defaults to a possibly-disabled day 1. Returns null if every
   *  visible day is disabled (pathological but possible with a very narrow
   *  min/max window). */
  private firstEnabledDate(
    min: Date | null,
    max: Date | null,
    today: Date
  ): Date | null {
    if (this.allDatesDisabled) return null;
    let d = localDate(this.viewDate.getFullYear(), this.viewDate.getMonth(), 1);
    const lastVisibleMonth = addMonths(d, this.visibleMonths - 1);
    const boundEnd = localDate(
      lastVisibleMonth.getFullYear(),
      lastVisibleMonth.getMonth() + 1,
      0
    );
    for (let i = 0; i < 732 && d <= boundEnd; i++) {
      if (!this.isDisabled(d, min, max, today)) return d;
      d = localDate(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    }
    return null;
  }

  /** Completed ranges admit endpoints and inclusive length independently of a pending start. */
  private admitsRange(from: Date, to: Date, min: Date | null, max: Date | null, today: Date): boolean {
    if (this.isDisabled(from, min, max, today, false) || this.isDisabled(to, min, max, today, false)) return false;
    const length = inclusiveDayCount(from, to);
    const minimum = finiteCount(this.minRange, 0);
    const maximum = finiteCount(this.maxRange, 0);
    return (minimum === 0 || length >= minimum) && (maximum === 0 || length <= maximum);
  }

  private serialize(from: Date | null, to: Date | null): string {
    if (!from) return '';
    const granularity = this.effectiveGranularity;
    if (granularity === 'year') return formatISO(from).slice(0, 4);
    if (granularity === 'month') return formatISO(from).slice(0, 7);
    if (granularity === 'week') return to ? `${formatISO(from)}/${formatISO(to)}` : formatISO(from);
    return this.effectiveMode === 'range' && to ? `${formatISO(from)}/${formatISO(to)}` : formatISO(from);
  }

  private admitsTimes(from: Date, to: Date | null, times: DateRangeTimes): boolean {
    return !this.timeEnabled || !to || !isSameDay(from, to) ||
      !times.startTime || !times.endTime || times.startTime <= times.endTime;
  }

  private get rangeTimes(): DateRangeTimes {
    return { startTime: normalizeRangeTime(this.startTime), endTime: normalizeRangeTime(this.endTime) };
  }

  /** Routes a user pick through the cancelable request; `before` runs only when it commits. */
  private requestCommit(from: Date, to: Date | null, fire: boolean, before: () => void, pickedDay = from, times?: DateRangeTimes): void {
    const mode = this.effectiveMode;
    const granularity = this.effectiveGranularity;
    const timeEnabled = this.timeEnabled;
    const timeDetail = timeEnabled ? (times ?? this.rangeTimes) : undefined;
    if (timeDetail && !this.admitsTimes(from, to, timeDetail)) return;
    requestThenCommit({
      requestDetail: { value: this.serialize(from, to), previousValue: this.value, ...timeDetail },
      emitRequest: (request, init: { cancelable: true }) =>
        this.emit('lr-change-request', request, init),
      guard: this.selectGuard,
      commit: () => {
        if (this.disabled || this.readonly || mode !== this.effectiveMode ||
          granularity !== this.effectiveGranularity || timeEnabled !== this.timeEnabled) return;
        const min = parseISO(this.min);
        const max = parseISO(this.max);
        const today = this.resolvedToday();
        if (granularity === 'month' || granularity === 'year') {
          const months = granularity === 'month' ? 1 : 12;
          const end = localDate(from.getFullYear(), from.getMonth() + months, 0);
          this.viewPeriodAvailabilityCache.delete(`${formatISO(from)}/${formatISO(end)}`);
          if (this.viewPeriodDisabled(from, end)) return;
        } else if (granularity === 'day' && to) {
          if (!this.admitsRange(from, to, min, max, today)) return;
        } else if (this.isDisabled(pickedDay, min, max, today)) return;
        if (timeDetail && !this.admitsTimes(from, to, times ?? this.rangeTimes)) return;
        before();
        this.commit(from, to, fire, times);
      },
    });
  }

  private commit(from: Date | null, to: Date | null, fire: boolean, times?: DateRangeTimes): void {
    const next = this.serialize(from, to);
    // Only arm the suppression when `value` is actually about to change --
    // that's the only case `willUpdate` will see `changed.has('value')` and
    // get a chance to consume (and clear) the flag.
    if (this.timeEnabled && times) {
      this.startTime = times.startTime;
      this.endTime = times.endTime;
    }
    const detail = { value: next, previousValue: this.value, ...(this.timeEnabled ? this.rangeTimes : undefined) };
    if (next !== this.value) this.committedValue = next;
    this.value = next;
    dispatchNativeInputEvent(this);
    this.emit('lr-input', { ...detail });
    if (fire) {
      emitValueEvents(this, 'change', detail, value => this.emit('lr-change', value));
    }
  }

  private selectDate(date: Date): void {
    if (this.readonly) return;
    const min = parseISO(this.min);
    const max = parseISO(this.max);
    const today = this.resolvedToday();
    if (this.isDisabled(date, min, max, today)) return;
    if (this.effectiveGranularity === 'week') {
      this.selectWeek(date);
      return;
    }
    const pending = this.selection;
    if (this.effectiveMode === 'range' && pending.from && !pending.to &&
      !this.admitsRange(pending.from, date, min, max, today)) return;
    // A hand-picked range did not come from a preset, even when it happens to land on the same
    // pair -- that coincidence is exactly why `appliedPreset` exists instead of value matching.
    const forgetPreset = (): void => { this._appliedPreset = undefined; };
    this.setFocusedDate(date);
    if (this.effectiveMode === 'range') {
      const { from, to } = this.selection;
      if (!from || (from && to)) {
        this.requestCommit(date, null, false, forgetPreset);
      } else {
        let a = from;
        let b = date;
        if (b < a) [a, b] = [b, a];
        const times = this.rangeTimes;
        this.requestCommit(a, b, true, forgetPreset, date,
          this.admitsTimes(a, b, times) ? undefined : { startTime: times.startTime, endTime: '' });
      }
    } else {
      this.requestCommit(date, null, true, forgetPreset);
    }
  }

  /** Commits the week containing an enabled day; in range mode, a first pick proposes the start
   * week's first day and a second pick spans both weeks. */
  private selectWeek(date: Date): void {
    const forgetPreset = (): void => { this._appliedPreset = undefined; };
    this.setFocusedDate(date);
    const start = this.weekStart(date);
    const end = this.weekEnd(date);
    if (this.effectiveMode !== 'range') {
      this.requestCommit(start, end, true, forgetPreset, date);
      return;
    }
    const { from, to } = this.selection;
    if (!from || to) {
      this.requestCommit(start, null, false, forgetPreset, date);
      return;
    }
    const pendingStart = this.weekStart(from);
    const pendingEnd = this.weekEnd(from);
    this.requestCommit(
      pendingStart < start ? pendingStart : start,
      pendingEnd > end ? pendingEnd : end,
      true,
      forgetPreset,
      date
    );
  }

  /** A week-number click picks its row through the row's first enabled day. */
  private selectWeekRow(week: readonly Date[]): void {
    if (this.effectiveGranularity !== 'week' || this.readonly) return;
    const min = parseISO(this.min);
    const max = parseISO(this.max);
    const today = this.resolvedToday();
    const day = week.find((date) => !this.isDisabled(date, min, max, today));
    if (day) this.selectDate(day);
  }

  /** Commits a month or year from its selection view. */
  private selectPeriod(start: Date): void {
    if (this.readonly) return;
    this.setFocusedViewStart(start);
    this.requestCommit(start, null, true, () => { this._appliedPreset = undefined; });
  }

  /** Clear the selection (`input`, `change`, `lr-clear`); inert while blank, disabled or readonly. */
  clear(): void {
    if (!this.value || this.disabled || this.readonly) return;
    this._appliedPreset = undefined;
    this.commit(null, null, true, { startTime: '', endTime: '' });
    this.emit('lr-clear');
  }

  /** Navigate to today and focus it. */
  goToToday(): void {
    this.goToDate(this.resolvedToday());
  }

  /** Navigate the view to a date and focus it, clamped to `min`/`max`. */
  goToDate(date: string | Date): void {
    const d = typeof date === 'string' ? parseISO(date) : copyNativeDate(date);
    if (!d) return;
    // A `Date` argument (goToToday() passes `new Date()`) can carry a
    // non-midnight time-of-day, but isDisabled()/normalizeFocusedDate()
    // always compare against a midnight-normalized `today` -- leaving the
    // time-of-day on `focusedDate` made `disableFuture` misclassify today
    // itself as a future date any time after 00:00:00, bumping the roving
    // focus back to yesterday. parseISO()-parsed strings are already
    // midnight, so this only ever changes a `Date` argument's clock time.
    const midnight = localDate(d.getFullYear(), d.getMonth(), d.getDate());
    const clamped = clampDate(midnight, parseISO(this.min) ?? localDate(0), parseISO(this.max) ?? localDate(9999, 11, 31));
    this.viewDate = localDate(clamped.getFullYear(), clamped.getMonth(), 1);
    this.setFocusedDate(clamped);
    this.focusPending = true;
  }

  private clampViewAnchor(date: Date): Date {
    return clampDate(date, localDate(0), localDate(9999, 12 - this.visibleMonths, 1));
  }

  private readonly pageAnnouncements = new AnnouncementSinkController(this);
  private announcePage = false;

  private nav(delta: number): void {
    this.announcePage = true;
    const page = this.pageBy === 'single' ? 1 : this.visibleMonths;
    this.viewDate = this.clampViewAnchor(addMonths(this.viewDate, delta * page));
  }

  /** The current roving-tabindex target: the day cell (day view) or view-item (years/decades
   *  view) currently reachable via Tab -- the actual focusable/clickable surface, since the host
   *  itself never takes focus. Shared by `focus()`/`blur()`/`click()` so the three forward to the
   *  same element. */
  private get rovingTarget(): HTMLElement | null {
    return (
      this.renderRoot?.querySelector<HTMLElement>(
        '[part~="day"][tabindex="0"], [part~="view-item"][tabindex="0"]:not(:disabled)'
      ) ?? null
    );
  }

  /** Focus the current roving day (or the first item in a non-day view). */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    this.rovingTarget?.focus(options);
  }

  /** Blur the current roving day/view-item -- mirrors `focus()`: the host itself is never the
   *  actual focus target. */
  override blur(): void {
    this.rovingTarget?.blur();
  }

  /** Activate the current roving day/view-item, mirroring `focus()`/`blur()`'s forwarding to the
   *  same actual interactive target instead of the (never-interactive) host. */
  override click(): void {
    this.rovingTarget?.click();
  }

  private viewPeriodMonths(view = this.effectiveView): number {
    if (view === 'years') return 12;
    if (view === 'decades') return 120;
    return 1;
  }

  private viewPeriodStart(date: Date, view = this.effectiveView): Date {
    if (view === 'years') return localDate(date.getFullYear(), 0, 1);
    if (view === 'decades')
      return localDate(Math.floor(date.getFullYear() / 10) * 10, 0, 1);
    return localDate(date.getFullYear(), date.getMonth(), 1);
  }

  private viewPageStart(view = this.effectiveView): Date {
    const year = this.viewDate.getFullYear();
    if (view === 'months') return localDate(year, 0, 1);
    if (view === 'years') return localDate(Math.floor(year / 12) * 12, 0, 1);
    return localDate(Math.floor(year / 120) * 120, 0, 1);
  }

  private viewPeriods(view = this.effectiveView): ViewPeriod[] {
    const pageStart = this.viewPageStart(view);
    const span = this.viewPeriodMonths(view);
    return Array.from({ length: 12 }, (_, index) => {
      const start = addMonths(pageStart, index * span);
      return {
        start,
        end: clampDate(localDate(start.getFullYear(), start.getMonth() + span, 0), null, localDate(9999, 11, 31)),
      };
    }).filter((period) => period.start.getFullYear() <= 9999);
  }

  /** Keeps an all-disabled selection page on a page with an enabled period. */
  private clampViewDateToEnabledPeriod(view = this.effectiveView): Date | null {
    if (view === 'days' || this.allDatesDisabled) return null;
    const periods = this.viewPeriods(view);
    if (
      periods.some(
        (period) => !this.viewPeriodDisabled(period.start, period.end)
      )
    ) {
      return null;
    }

    const first = periods[0]!;
    const last = periods[periods.length - 1]!;
    const span = this.viewPeriodMonths(view);
    const min = parseISO(this.min);
    const max = parseISO(this.max);
    const forward = min && last.end < min;
    const backward = max && first.start > max;
    const next = forward
      ? this.firstEnabledViewPeriod(this.viewPeriodStart(min), 1)
      : backward
      ? this.firstEnabledViewPeriod(this.viewPeriodStart(max), -1)
      : this.firstEnabledViewPeriod(addMonths(last.start, span), 1) ??
        this.firstEnabledViewPeriod(addMonths(first.start, -span), -1);
    if (!next) return null;

    this.viewDate = localDate(next.getFullYear(), next.getMonth(), 1);
    return next;
  }

  private resolveViewFocus(periods: readonly ViewPeriod[]): Date | null {
    const inView = (candidate: Date | null): Date | null => {
      if (!candidate) return null;
      const start = this.viewPeriodStart(candidate);
      const period = periods.find((item) => isSameDay(item.start, start));
      return period && !this.viewPeriodDisabled(period.start, period.end)
        ? period.start
        : null;
    };

    const fallback = periods.find(
      (period) => !this.viewPeriodDisabled(period.start, period.end)
    );
    return (
      inView(parseISO(this.focusedViewStart)) ??
      inView(this.selection.from) ??
      inView(this.viewDate) ??
      fallback?.start ??
      null
    );
  }

  private setFocusedViewStart(
    date: Date,
    view = this.effectiveView,
    requestUpdate = false
  ): void {
    const next = formatISO(this.viewPeriodStart(date, view));
    if (this.focusedViewStart === next) return;
    this.focusedViewStart = next;
    if (requestUpdate) this.requestUpdate();
  }

  private onViewItemFocus(start: Date): void {
    if (!this.restoringViewFocus)
      this.setFocusedViewStart(start, this.effectiveView, true);
  }

  private firstEnabledViewPeriod(start: Date, direction: -1 | 1): Date | null {
    if (this.allDatesDisabled) return null;
    const span = this.viewPeriodMonths();
    let candidate = this.viewPeriodStart(start);
    // Each disabled period may cost a scan of its days; stop once the search has spent its budget.
    let probedDays = 0;
    for (let index = 0; index < 366 && probedDays < MAX_PERIOD_SEARCH_DAYS; index++) {
      if (candidate.getFullYear() < 0 || candidate.getFullYear() > 9999) return null;
      const end = localDate(
        candidate.getFullYear(),
        candidate.getMonth() + span,
        0
      );
      if (!this.viewPeriodDisabled(candidate, end)) return candidate;
      probedDays += inclusiveDayCount(candidate, end);
      candidate = addMonths(candidate, direction * span);
    }
    return null;
  }

  private focusViewPeriod(date: Date, view = this.effectiveView): void {
    this.setFocusedViewStart(date, view);
    this.viewFocusPending = true;
  }

  private onViewGridKey = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const view = this.effectiveView;
    if (view === 'days') return;

    const periods = this.viewPeriods(view);
    const source = event
      .composedPath()
      .find(
        (node): node is Element => isElementNode(node) && node.hasAttribute('data-view-start')
      );
    const currentSource =
      parseISO(source?.getAttribute('data-view-start') ?? '') ??
      this.resolveViewFocus(periods);
    if (!currentSource) return;
    const current = this.viewPeriodStart(currentSource, view);
    const span = this.viewPeriodMonths(view);
    const rtl = isRtl(this);
    const forwardKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    let next: Date | null = null;

    switch (event.key) {
      case backwardKey:
        next = this.firstEnabledViewPeriod(addMonths(current, -span), -1);
        break;
      case forwardKey:
        next = this.firstEnabledViewPeriod(addMonths(current, span), 1);
        break;
      case 'ArrowUp':
        next = this.firstEnabledViewPeriod(addMonths(current, -4 * span), -1);
        break;
      case 'ArrowDown':
        next = this.firstEnabledViewPeriod(addMonths(current, 4 * span), 1);
        break;
      case 'Home':
        next =
          periods.find(
            (period) => !this.viewPeriodDisabled(period.start, period.end)
          )?.start ?? null;
        break;
      case 'End':
        next =
          [...periods]
            .reverse()
            .find(
              (period) => !this.viewPeriodDisabled(period.start, period.end)
            )?.start ?? null;
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (!isRepeatedActivationKey(event)) this.pickViewItem(current);
        return;
      default:
        return;
    }

    event.preventDefault();
    if (!next) return;
    this.viewDate = localDate(next.getFullYear(), next.getMonth(), 1);
    this.focusViewPeriod(next, view);
  };

  private setView(next: LyraDatePickerView, date = this.viewDate): void {
    if (next === this.view) return;
    this.view = next;
    this.emit('lr-view-change', { view: next, date: new Date(date.getTime()) });
  }

  private advanceView(): void {
    const next: Record<LyraDatePickerView, LyraDatePickerView> = {
      days: 'months',
      months: 'years',
      years: 'decades',
      decades: 'decades',
    };
    const current = this.effectiveView;
    const nextView = next[current];
    if (nextView === current) return;

    const focused =
      current === 'days'
        ? this.focusedDateValue ?? this.selection.from ?? this.viewDate
        : this.resolveViewFocus(this.viewPeriods(current)) ?? this.viewDate;
    this.focusViewPeriod(focused, nextView);
    this.setView(nextView);
  }

  /** ISO dates whose `day-YYYY-MM-DD` slot has assigned content. Tracked from `slotchange`, not
   *  read from the light DOM during render, so the server and the hydrating render agree. */
  private slottedDays = new Set<string>();

  /** A day slot gaining or losing content switches that cell between its full-date label and
   *  content naming (see `renderDay()`). */
  private onDaySlotChange = (event: Event): void => {
    const slot = event.target as HTMLSlotElement;
    const iso = slot.name.slice('day-'.length);
    const filled = slot.assignedNodes().length > 0;
    if (filled === this.slottedDays.has(iso)) return;
    if (filled) this.slottedDays.add(iso);
    else this.slottedDays.delete(iso);
    this.requestUpdate();
  };

  private onDayFocus(date: Date): void {
    this.setFocusedDate(date);
    this.emit('lr-focus-day', { date: new Date(date.getTime()) });
  }

  private onGridKey = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e)) return;
    const min = parseISO(this.min);
    const max = parseISO(this.max);
    const today = this.resolvedToday();
    const current =
      this.focusedDateValue ??
      this.selection.from ??
      this.firstEnabledDate(min, max, today) ??
      localDate(this.viewDate.getFullYear(), this.viewDate.getMonth(), 1);
    const step = (base: Date, days: number): Date =>
      localDate(base.getFullYear(), base.getMonth(), base.getDate() + days);
    // Walks in the requested direction until an enabled day is found, bounded
    // by a step cap (366 days -- more than a year) so an all-disabled range
    // (e.g. min/max entirely in the past with disable-past set) can't loop
    // forever; returns null rather than landing focus on a disabled cell,
    // whose `.focus()` would be a silent no-op anyway.
    const firstEnabledFrom = (base: Date, dayStep: number): Date | null => {
      if (this.allDatesDisabled) return null;
      let d = base;
      for (let i = 0; i < 366; i++) {
        if (d.getFullYear() < 0 || d.getFullYear() > 9999) return null;
        if (!this.isDisabled(d, min, max, today)) return d;
        d = step(d, dayStep);
      }
      return null;
    };
    // The grid's cells are laid out via `grid-template-columns` with no
    // explicit `direction` override, so under `dir="rtl"` the browser mirrors
    // the column order itself (day 1 of the week renders at the inline-start
    // edge, which `direction` puts on the right) -- the same auto-mirroring
    // `<lr-tab-group>`/`<lr-multi-split>`/`<lr-tree>` rely on for their own
    // row/track layouts. So ArrowLeft/ArrowRight must swap which physical key
    // advances a day, or keyboard nav would point the opposite way from what
    // the mirrored grid shows. ArrowUp/ArrowDown move by week (the block
    // axis), which `direction` never affects, so those stay as-is.
    const rtl = isRtl(this);
    const forwardKey = rtl ? 'ArrowLeft' : 'ArrowRight';
    const backwardKey = rtl ? 'ArrowRight' : 'ArrowLeft';
    let next: Date | null = null;
    switch (e.key) {
      case backwardKey:
        next = firstEnabledFrom(step(current, -1), -1);
        break;
      case forwardKey:
        next = firstEnabledFrom(step(current, 1), 1);
        break;
      case 'ArrowUp':
        next = firstEnabledFrom(step(current, -7), -1);
        break;
      case 'ArrowDown':
        next = firstEnabledFrom(step(current, 7), 1);
        break;
      case 'PageUp': {
        // Walk back from the same day last month; only when nothing earlier is enabled may the
        // walk turn forward, and then never onto or past the current day.
        const target = addMonthsClampingDay(current, -1);
        next = firstEnabledFrom(target, -1);
        if (!next) {
          const forward = firstEnabledFrom(target, 1);
          next = forward && forward < current ? forward : null;
        }
        break;
      }
      case 'PageDown':
        next = firstEnabledFrom(addMonthsClampingDay(current, 1), 1);
        break;
      case 'Home':
        next = firstEnabledFrom(
          localDate(current.getFullYear(), current.getMonth(), 1),
          1
        );
        break;
      case 'End':
        next = firstEnabledFrom(
          localDate(current.getFullYear(), current.getMonth() + 1, 0),
          -1
        );
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (!isRepeatedActivationKey(e)) this.selectDate(current);
        return;
      default:
        return;
    }
    e.preventDefault();
    if (!next) return;
    this.setFocusedDate(next);
    this.viewDate = this.viewDateForFocus(next);
    this.focusPending = true;
  };

  /**
   * The anchor month for a newly-focused date, sliding the view by the
   * minimum amount needed to bring it into view. With `months` > 1, a date
   * that's already visible in a later grid must not discard an earlier grid
   * that's already on-screen.
   */
  private viewDateForFocus(next: Date): Date {
    const firstMonth = this.clampViewAnchor(localDate(
      this.viewDate.getFullYear(),
      this.viewDate.getMonth(),
      1
    ));
    const nextMonth = localDate(next.getFullYear(), next.getMonth(), 1);
    const lastMonth = addMonths(firstMonth, this.visibleMonths - 1);
    if (nextMonth < firstMonth) return nextMonth;
    if (nextMonth > lastMonth)
      return addMonths(nextMonth, -(this.visibleMonths - 1));
    return firstMonth;
  }

  private timeRegistration?: Promise<boolean>;

  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    await this.timeRegistration;
    return complete;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed); // no-op in LyraElement/ReactiveElement today, but a future mixin's
    // updated() layered under this class must still run.
    if (this.timeEnabled) {
      this.timeRegistration = loadLazyChildren('date-picker', this.renderRoot) ?? this.timeRegistration;
    }
    if (this.announcePage) {
      this.announcePage = false;
      const titles = Array.from(
        this.renderRoot.querySelectorAll('[part="title"] > [part="month-label"], .caption-title'),
        label => label.textContent.trim()
      );
      this.pageAnnouncements.announcePolite(getListFormat(this.effectiveLocale).format(titles));
    }
    const focusedDate = this.focusedDateValue;
    const repairOwner = this.constraintFocusOwner;
    this.constraintFocusOwner = undefined;
    if (repairOwner && !mayRestoreHostFocus(this, repairOwner)) {
      this.focusPending = false;
    }
    if (this.focusPending && focusedDate) {
      this.focusPending = false;
      const iso = formatISO(focusedDate);
      // Scoped to the one cell actually marked as the roving tab stop, not
      // just any cell carrying this date -- withOutsideDays + months > 1 can
      // render the same date twice (see renderDay()'s outsideDuplicate), and
      // a bare [data-date] match would grab whichever copy comes first in
      // DOM order (the greyed-out outside one) instead of the real day.
      const cell = this.renderRoot.querySelector(
        `[data-date="${iso}"][tabindex="0"]`
      ) as HTMLElement | null;
      cell?.focus();
    }
    if (this.viewFocusPending) {
      this.viewFocusPending = false;
      const item = this.renderRoot.querySelector<HTMLElement>(
        '[part~="view-item"][tabindex="0"]:not(:disabled)'
      );
      if (item) {
        this.restoringViewFocus = true;
        try {
          item.focus();
        } finally {
          this.restoringViewFocus = false;
        }
      }
    }
  }

  private renderDay(
    date: Date,
    shownMonth: number,
    selection: DateRange,
    min: Date | null,
    max: Date | null,
    today: Date,
    rowHasVisibleDay: boolean,
    fallbackFocusDate: Date | null,
    dayLabelFmt: Intl.DateTimeFormat,
    weekContext: WeekRenderContext
  ): TemplateResult {
    const outside = date.getMonth() !== shownMonth;
    // Outside-month days are empty placeholders by default (matches WA), keeping the
    // 6-row grid aligned without low-contrast faded numbers.
    if (date.getFullYear() < 0 || date.getFullYear() > 9999 || (outside && !this.withOutsideDays)) {
      // role="gridcell" stays either way. A trailing week can land entirely
      // outside the shown month (monthMatrix always emits 6 rows of 7), and
      // ARIA's row role requires at least one visible gridcell descendant --
      // so only rows that already have a real, visible day cell may hide
      // their placeholders from the accessibility tree.
      return html`<span
        part="day-placeholder"
        role="gridcell"
        aria-hidden=${rowHasVisibleDay ? 'true' : nothing}
      ></span>`;
    }
    // Week granularity renders the selected weeks as a range; `selection` is then that span.
    const week = weekContext.week;
    const { from, to } = selection;
    const disabled = this.isDisabled(date, min, max, today);
    const isToday = isSameDay(date, today);
    const isStart = from && isSameDay(date, from);
    const isEnd = to && isSameDay(date, to);
    const rangeLike = week || this.effectiveMode === 'range';
    const selected = rangeLike ? isStart || isEnd : isStart;
    const inRange = rangeLike && from && to && date > from && date < to;
    const inSpan = week && from !== null && to !== null && date >= from && date <= to;
    let inRangePreview = false;
    // Only a pending range start (or any week-granularity hover) previews, so other hovers skip a
    // re-render.
    // Readonly and disabled pickers accept no pick, so nothing previews one.
    const previews = !this.readonly && !this.disabled &&
      (week || (this.effectiveMode === 'range' && Boolean(from) && !to));
    if (week) {
      const preview = weekContext.preview;
      inRangePreview = preview !== null && date >= preview.start && date <= preview.end && !inSpan;
    } else if (previews && from && this.rangePreview) {
      const start = this.rangePreview < from ? this.rangePreview : from;
      const end = this.rangePreview < from ? from : this.rangePreview;
      inRangePreview = date >= start && date <= end && !isSameDay(date, from);
    }
    // With withOutsideDays + months > 1, a date near the seam between two
    // visible months renders twice: once as a trailing/leading outside day
    // of one month's grid, once as the real day of the adjacent month's own
    // grid (isVisibleDate() is true for it precisely in that case, since
    // its own calendar month is itself one of the visible months). The
    // outside copy must never be focus-eligible then -- only the true
    // rendering counts -- or both copies could satisfy the checks below,
    // producing two tabindex="0" cells for one date.
    const outsideDuplicate = outside && this.isVisibleDate(date);
    // Falls back to the first *enabled* day across the visible month(s) (see
    // firstEnabledDate()) when there's neither a focusedDate nor a selection,
    // so the grid always has exactly one tabbable cell -- otherwise every
    // cell computes `false` and keyboard users tabbing into an empty picker
    // land nowhere. Must not just be "day 1 of the shown month" unconditionally:
    // day 1 can itself be disabled (e.g. disable-past opened on any day other
    // than the 1st), which would land the sole tabindex="0" cell on a button
    // that can never actually receive focus.
    const focusedDate = this.focusedDateValue;
    const anchor = week ? weekContext.anchor : from;
    const focused = outsideDuplicate
      ? false
      : focusedDate != null
      ? isSameDay(date, focusedDate)
      : anchor && isSameDay(date, anchor) && !disabled
      ? true
      : !anchor &&
        fallbackFocusDate != null &&
        isSameDay(date, fallbackFocusDate);

    const parts = ['day'];
    if (disabled) parts.push('day-disabled');
    if (date.getDay() === 0 || date.getDay() === 6) parts.push('day-weekend');
    if (outside) parts.push('day-outside');
    if (isToday) parts.push('day-today');
    if (selected) parts.push('day-selected');
    if (isStart && rangeLike)
      parts.push('day-range-start');
    if (isEnd) parts.push('day-range-end');
    if (inRange) parts.push('day-range-inner');
    if (inRangePreview) parts.push('day-range-preview');

    let content: unknown = weekContext.numberFormat.format(date.getDate());
    let customContent = false;
    try {
      const rendered = this.dayContent?.(new Date(date.getTime()));
      if (rendered != null) {
        content = rendered;
        customContent = rendered !== '';
      }
    } catch {
      // Keep the localized built-in digit projection when caller content fails.
    }
    const iso = formatISO(date);
    // The full date contains the built-in day number, so it can name the cell. Caller content
    // (dayContent or a day slot) is visible text the full date does not contain, so the cell is
    // then named from that content followed by a visually hidden full date (WCAG 2.5.3).
    customContent ||= this.slottedDays.has(iso);
    const fullDate = dayLabelFmt.format(date);

    return html`<button
      part=${parts.join(' ')}
      role="gridcell"
      data-date=${iso}
      aria-current=${isToday && !outsideDuplicate ? 'date' : nothing}
      aria-selected=${selected || inSpan ? 'true' : 'false'}
      aria-label=${customContent ? nothing : fullDate}
      tabindex=${focused ? '0' : '-1'}
      ?disabled=${disabled}
      @click=${() => this.selectDate(date)}
      @focus=${() => this.onDayFocus(date)}
      @pointerenter=${() => {
        if (previews) this.rangePreview = date;
      }}
      @pointerleave=${() => {
        if (this.rangePreview) this.rangePreview = null;
      }}
    >
      <span part="day-label"
        ><slot name=${`day-${iso}`} @slotchange=${this.onDaySlotChange}
          >${content}</slot
        ></span
      >${customContent ? html` <span class="sr-only">${fullDate}</span>` : nothing}
    </button>`;
  }

  private renderMonth(
    offset: number,
    selection: DateRange,
    min: Date | null,
    max: Date | null,
    today: Date,
    fdow: number,
    labels: string[],
    fallbackFocusDate: Date | null,
    dayLabelFmt: Intl.DateTimeFormat,
    weekContext: WeekRenderContext
  ): TemplateResult {
    const base = addMonths(this.viewDate, offset);
    const year = base.getFullYear();
    const month = base.getMonth();
    const matrix = monthMatrix(year, month, fdow);
    const isFirst = offset === 0;
    const isLast = offset === this.visibleMonths - 1;
    const titleId = this.titleIds[offset];

    return html`<div part="month">
      <div part="header">
        <slot name="header">
          <div part="nav">
            ${isFirst
              ? html`<button
                  part="previous"
                  type="button"
                  aria-label=${this.previousLabelAuthored ? this.previousLabel : this.localize('previousMonth')}
                  ?disabled=${this.disabled}
                  @click=${() => this.nav(-1)}
                >
                  <span aria-hidden="true" inert
                    ><slot name="previous-icon">${chevronIcon()}</slot></span
                  >
                </button>`
              : html`<span></span>`}
            ${this.renderCaption(isFirst, year, month, titleId)}
            ${isLast
              ? html`<button
                  part="next"
                  type="button"
                  aria-label=${this.nextLabelAuthored ? this.nextLabel : this.localize('nextMonth')}
                  ?disabled=${this.disabled}
                  @click=${() => this.nav(1)}
                >
                  <span aria-hidden="true" inert
                    ><slot name="next-icon">${chevronIcon()}</slot></span
                  >
                </button>`
              : html`<span></span>`}
          </div>
        </slot>
      </div>
      <div class="calendar-scroll">
        <div part="weekdays">
          ${labels.map((l) => html`<span part="weekday">${l}</span>`)}
        </div>
        <div class="calendar-body">
          ${this.withWeekNumbers
            ? html`<div part="weeknumbers" aria-hidden="true">
                ${matrix.map((week) => {
                  // A row is a pick target only while the picker accepts picks and the row has
                  // an enabled day for selectWeekRow() to commit through.
                  const selectable = weekContext.week && !this.readonly && !this.disabled &&
                    week.some((date) => !this.isDisabled(date, min, max, today));
                  return html`<span part="weeknumber"
                      ?data-selectable=${selectable}
                      @click=${() => this.selectWeekRow(week)}
                      @pointerenter=${() => {
                        if (selectable) this.rangePreview = week[0]!;
                      }}
                      @pointerleave=${() => {
                        if (this.rangePreview) this.rangePreview = null;
                      }}
                      >${weekContext.numberFormat.format(isoWeekNumber(week[0]!.getFullYear(), week[0]!.getMonth() + 1, week[0]!.getDate()))}</span
                    >`;
                })}
              </div>`
            : nothing}
          <div
            part="grid"
            role="grid"
            aria-labelledby=${titleId}
            aria-readonly=${this.readonly ? 'true' : 'false'}
            @keydown=${this.onGridKey}
          >
            ${matrix.map((week) => {
              const rowHasVisibleDay = week.some(
                (d) => d.getMonth() === month
              );
              return html`<div part="week" role="row">
                ${week.map((d) =>
                  this.renderDay(
                    d,
                    month,
                    selection,
                    min,
                    max,
                    today,
                    rowHasVisibleDay,
                    fallbackFocusDate,
                    dayLabelFmt,
                    weekContext
                  )
                )}
              </div>`;
            })}
          </div>
        </div>
      </div>
    </div>`;
  }

  /** The days-view title: the zoom-out button, or the month/year selects on the first month. */
  private renderCaption(isFirst: boolean, year: number, month: number, titleId: string | undefined): TemplateResult {
    const layout = normalizeCaptionLayout(this.captionLayout);
    const title = monthTitle(year, month, this.effectiveLocale);
    if (layout === 'label' || !isFirst) {
      return html`<button
        part="title"
        id=${titleId ?? nothing}
        type="button"
        aria-describedby=${this.titleDescriptionId}
        ?disabled=${this.disabled}
        @click=${this.advanceView}
        ><span part="month-label">${title}</span><span class="caret" aria-hidden="true"></span></button
      >`;
    }
    const monthFormat = dateTimeFormat(this.effectiveLocale, { month: 'long' });
    const yearFormat = dateTimeFormat(this.effectiveLocale, { year: 'numeric' });
    const shown = localDate(year, month, 1);
    const months = layout === 'dropdown-years'
      ? html`<span part="month-label" aria-hidden="true">${monthFormat.format(shown)}</span>`
      : html`<select
          part="month-select"
          aria-label=${this.localize('knownDateMonth')}
          ?disabled=${this.disabled}
          @change=${(event: Event) => this.moveCaption(event, false)}
        >
          ${Array.from({ length: 12 }, (_, index) => {
            const start = localDate(year, index, 1);
            return html`<option
              value=${index}
              .selected=${liveBooleanProperty(index === month)}
              ?disabled=${this.viewPeriodDisabled(start, localDate(year, index + 1, 0))}
            >${monthFormat.format(start)}</option>`;
          })}
        </select>`;
    let years = html`<span part="month-label" aria-hidden="true">${yearFormat.format(shown)}</span>`;
    if (layout !== 'dropdown-months') {
      const min = parseISO(this.min);
      const max = parseISO(this.max);
      // At most CAPTION_YEAR_WINDOW years on each side of the shown year (or of the nearer bound when
      // the shown year lies outside them), so wide bounds never render thousands of options.
      const lowest = min?.getFullYear() ?? 0;
      const highest = Math.max(lowest, max?.getFullYear() ?? 9999);
      const centre = Math.min(Math.max(year, lowest), highest);
      const first = Math.max(lowest, centre - CAPTION_YEAR_WINDOW);
      const last = Math.min(highest, centre + CAPTION_YEAR_WINDOW);
      years = html`<select
        part="year-select"
        aria-label=${this.localize('knownDateYear')}
        ?disabled=${this.disabled}
        @change=${(event: Event) => this.moveCaption(event, true)}
      >
        ${year < first || year > last
          ? html`<option value=${year} selected disabled hidden>${yearFormat.format(shown)}</option>`
          : nothing}
        ${Array.from({ length: last - first + 1 }, (_, index) => {
          const value = first + index;
          const start = localDate(value, 0, 1);
          return html`<option
            value=${value}
            .selected=${liveBooleanProperty(value === year)}
            ?disabled=${this.viewPeriodDisabled(start, localDate(value, 11, 31))}
          >${yearFormat.format(start)}</option>`;
        })}
      </select>`;
    }
    return html`<div class="caption">
      <span class="sr-only caption-title" id=${titleId ?? nothing}>${title}</span>${months}${years}
    </div>`;
  }

  /** A caption select moves the visible month; the value never changes. */
  private moveCaption(event: Event, year: boolean): void {
    const select = event.target as HTMLSelectElement;
    const current = this.viewDate;
    // A no-op pick (disabled picker, or a month the visible-page clamp maps back onto the shown
    // one) restores the select to the shown month or year, since no render will.
    const restore = (): void => {
      select.value = String(year ? current.getFullYear() : current.getMonth());
    };
    const picked = Number.parseInt(select.value, 10);
    if (this.disabled || !Number.isInteger(picked)) {
      restore();
      return;
    }
    const next = this.clampViewAnchor(
      year ? localDate(picked, current.getMonth(), 1) : localDate(current.getFullYear(), picked, 1)
    );
    if (next.getFullYear() === current.getFullYear() && next.getMonth() === current.getMonth()) {
      restore();
      return;
    }
    this.viewDate = next;
    this.emit('lr-view-change', { view: this.effectiveView, date: new Date(next.getTime()) });
  }

  /** Returns whether a selection period contains at least one selectable day. */
  private viewPeriodHasEnabledDate(start: Date, end: Date): boolean {
    if (this.allDatesDisabled) return false;
    const key = `${formatISO(start)}/${formatISO(end)}`;
    const cached = this.viewPeriodAvailabilityCache.get(key);
    if (cached !== undefined) return cached;

    const min = parseISO(this.min);
    const max = parseISO(this.max);
    const today = this.resolvedToday();
    let first = min && min > start ? min : start;
    let last = max && max < end ? max : end;
    // Past/future limits bound the scan too, so a long run of unavailable periods stays cheap.
    if (this.disablePast && today > first) first = today;
    if (this.disableFuture && today < last) last = today;
    // A pending range start admits only days within maxRange of it, so the scan stays in that window.
    const maximum = finiteCount(this.maxRange, 0);
    const pending = maximum > 0 && this.effectiveMode === 'range' && this.effectiveGranularity === 'day'
      ? this.selection
      : null;
    if (pending?.from && !pending.to) {
      const { from } = pending;
      const earliest = localDate(from.getFullYear(), from.getMonth(), from.getDate() - (maximum - 1));
      const latest = localDate(from.getFullYear(), from.getMonth(), from.getDate() + (maximum - 1));
      if (earliest > first) first = earliest;
      if (latest < last) last = latest;
    }
    if (first > last) {
      this.viewPeriodAvailabilityCache.set(key, false);
      return false;
    }

    let date = localDate(
      first.getFullYear(),
      first.getMonth(),
      first.getDate()
    );
    const lastTime = localDate(
      last.getFullYear(),
      last.getMonth(),
      last.getDate()
    ).getTime();
    for (
      let days = 0;
      days < MAX_VIEW_PERIOD_DAYS && date.getTime() <= lastTime;
      days++
    ) {
      if (!this.isDisabled(date, min, max, today)) {
        this.viewPeriodAvailabilityCache.set(key, true);
        return true;
      }
      date = localDate(date.getFullYear(), date.getMonth(), date.getDate() + 1);
    }

    this.viewPeriodAvailabilityCache.set(key, false);
    return false;
  }

  private viewPeriodDisabled(start: Date, end: Date): boolean {
    return !this.viewPeriodHasEnabledDate(start, end);
  }

  private renderViewItem(
    start: Date,
    end: Date,
    label: string,
    today: Date,
    selected: Date | null,
    focused: boolean
  ): TemplateResult {
    const disabled = this.viewPeriodDisabled(start, end);
    const isToday = today >= start && today <= end;
    const isSelected = selected != null && selected >= start && selected <= end;
    const parts = ['view-item'];
    if (disabled) parts.push('view-item-disabled');
    if (isToday) parts.push('view-item-today');
    if (isSelected) parts.push('view-item-selected');
    return html`<div
      part="view-cell"
      role="gridcell"
      aria-selected=${isSelected ? 'true' : 'false'}
    >
      <button
        part=${parts.join(' ')}
        type="button"
        data-view-start=${formatISO(start)}
        aria-current=${isToday ? 'date' : nothing}
        tabindex=${focused && !disabled ? '0' : '-1'}
        ?disabled=${disabled}
        @click=${() => this.pickViewItem(start)}
        @focus=${() => this.onViewItemFocus(start)}
      >
        ${label}
      </button>
    </div>`;
  }

  private pickViewItem(date: Date): void {
    if (this.disabled) return;
    const start = this.viewPeriodStart(date);
    const span = this.viewPeriodMonths();
    const end = localDate(start.getFullYear(), start.getMonth() + span, 0);
    if (this.viewPeriodDisabled(start, end)) return;
    this.viewDate = localDate(date.getFullYear(), date.getMonth(), 1);
    const granularity = this.effectiveGranularity;
    if ((granularity === 'month' || granularity === 'year') && this.effectiveView === granularityView(granularity)) {
      this.selectPeriod(start);
    } else if (this.effectiveView === 'months') {
      this.setView('days', date);
      const firstEnabled = this.firstEnabledDate(
        parseISO(this.min),
        parseISO(this.max),
        this.resolvedToday()
      );
      this.setFocusedDate(firstEnabled);
      this.focusPending = firstEnabled != null;
    } else if (this.effectiveView === 'years') {
      this.setView('months', date);
      this.focusViewPeriod(date, 'months');
    } else if (this.effectiveView === 'decades') {
      this.setView('years', date);
      this.focusViewPeriod(date, 'years');
    }
  }

  private navView(delta: number): void {
    this.announcePage = true;
    const months =
      this.effectiveView === 'months'
        ? 12
        : this.effectiveView === 'years'
        ? 144
        : 1440;
    this.viewDate = this.clampViewAnchor(addMonths(this.viewDate, delta * months));
  }

  private renderView(today: Date): TemplateResult {
    const selected = this.selection.from;
    const view = this.effectiveView;
    const periods = this.viewPeriods(view);
    const pageStart = periods[0]!.start;
    const yearFormatter = dateTimeFormat(this.effectiveLocale, {
      year: 'numeric',
    });
    const monthFormatter = dateTimeFormat(this.effectiveLocale, {
      month: 'short',
    });
    const yearRange = (start: Date, end: Date) => yearFormatter.formatRange(start, end);
    let title = '';
    let items: Array<ViewPeriod & { label: string }>;

    if (view === 'months') {
      title = yearFormatter.format(pageStart);
      items = periods.map((period) => ({
        ...period,
        label: monthFormatter.format(period.start),
      }));
    } else if (view === 'years') {
      title = yearRange(pageStart, periods[periods.length - 1]!.start);
      items = periods.map((period) => ({
        ...period,
        label: yearFormatter.format(period.start),
      }));
    } else {
      title = yearRange(pageStart, periods[periods.length - 1]!.end);
      items = periods.map((period) => ({
        ...period,
        label: yearRange(period.start, period.end),
      }));
    }

    const focused = this.resolveViewFocus(periods);
    const rows: (typeof items)[] = [];
    for (let index = 0; index < items.length; index += 4)
      rows.push(items.slice(index, index + 4));
    return html`
      <div part="header">
        <slot name="header">
          <div part="nav">
            <button
              part="previous"
              type="button"
              aria-label=${this.previousLabelAuthored ? this.previousLabel : this.localize('previous')}
              ?disabled=${this.disabled}
              @click=${() => this.navView(-1)}
            >
              <span aria-hidden="true" inert
                ><slot name="previous-icon">${chevronIcon()}</slot></span
              >
            </button>
            <button
              part="title"
              type="button"
              ?disabled=${this.disabled || this.effectiveView === 'decades'}
              @click=${this.advanceView}
            >
              <span part="month-label">${title}</span>
            </button>
            <button
              part="next"
              type="button"
              aria-label=${this.nextLabelAuthored ? this.nextLabel : this.localize('next')}
              ?disabled=${this.disabled}
              @click=${() => this.navView(1)}
            >
              <span aria-hidden="true" inert
                ><slot name="next-icon">${chevronIcon()}</slot></span
              >
            </button>
          </div>
        </slot>
      </div>
      <div
        part="view-grid"
        role="grid"
        aria-label=${title}
        aria-readonly=${this.readonly ? 'true' : 'false'}
        @keydown=${this.onViewGridKey}
      >
        ${rows.map(
          (row) => html`<div part="view-row" role="row">
            ${row.map((item) =>
              this.renderViewItem(
                item.start,
                item.end,
                item.label,
                today,
                selected,
                focused != null && isSameDay(item.start, focused)
              )
            )}
          </div>`
        )}
      </div>
    `;
  }

  /** The quick-range row. Range mode only -- see `presets`. */
  private renderPresets(): TemplateResult | typeof nothing {
    const presets = canonicalDateRangePresets(this.presets);
    if (this.effectiveMode !== 'range' || this.effectiveGranularity !== 'day' || presets.length === 0)
      return nothing;
    const times = this.timeEnabled ? this.rangeTimes : undefined;
    return html`<div part="presets" ?data-side=${this.presetsPlacement === 'start'}>
      ${presets.map((preset) => {
        const resolved = preset.resolve ? null : this.resolvePresetRange(preset);
        const active = preset.resolve ? this.appliedPreset === preset.source :
          resolved !== null && this.value === `${formatISO(resolved.from)}/${formatISO(resolved.to)}` &&
          (!times || (times.startTime === resolved.startTime && times.endTime === resolved.endTime));
        return html`<button
          part="preset-button"
          type="button"
          ?disabled=${this.disabled || this.readonly || (!preset.resolve && resolved === null)}
          aria-pressed=${active ? 'true' : 'false'}
          ?data-active=${active}
          @click=${() => this.applyPreset(preset)}
        >
          ${preset.label}
        </button>`;
      })}
    </div>`;
  }

  /**
   * Commits a preset through the same `commit()` path a two-click range selection uses, so the
   * event pair, the ISO serialization and the min/max clamping are identical -- a consumer's
   * change handler cannot tell the two apart, which is the point.
   */
  private applyPreset(preset: CanonicalDateRangePreset): void {
    if (this.disabled || this.readonly || this.effectiveMode !== 'range' || this.effectiveGranularity !== 'day') return;
    // A malformed preset is ignored rather than clearing the current value: a bad entry in a
    // config-driven preset list must not look like the user picked "nothing".
    let bounds: LyraDateRangePresetBounds | undefined = preset;
    if (preset.resolve) {
      try {
        const anchor = calendarAnchor(new Date(), this.timeZone);
        const override = parseISO(this.today);
        if (override) anchor.setFullYear(override.getFullYear(), override.getMonth(), override.getDate());
        const resolved = preset.resolve(anchor);
        bounds = isSafeNonArrayObject(resolved) ? projectPresetBounds(resolved) : undefined;
      } catch {
        return;
      }
    }
    if (!bounds || this.effectiveMode !== 'range' || this.effectiveGranularity !== 'day') return;
    const resolved = this.resolvePresetRange(bounds);
    if (!resolved) return;
    this.setFocusedDate(resolved.from);
    // Set BEFORE commit(), so a consumer reading `appliedPreset` inside the change handler that
    // commit() synchronously dispatches sees this preset rather than the previous one. A vetoed
    // request leaves the previous preset in place.
    const { from, to, startTime, endTime } = resolved;
    this.requestCommit(from, to, true, () => {
      this._appliedPreset = preset.source;
    }, from, { startTime, endTime });
  }

  private editTime(event: CustomEvent<{ value: string }>, field: keyof DateRangeTimes): void {
    event.stopPropagation();
    const input = event.currentTarget as LyraTimeInput;
    const { from, to } = this.selection;
    const times = this.rangeTimes;
    if (from && this.timeEnabled && !this.disabled && !this.readonly) {
      const proposed = { ...times, [field]: normalizeRangeTime(event.detail.value) };
      if (proposed[field] !== times[field]) {
        this.requestCommit(from, to, to !== null, () => { this._appliedPreset = undefined; }, from, proposed);
      }
    }
    input.value = this.rangeTimes[field];
  }

  private renderTimes(selection: DateRange): TemplateResult | typeof nothing {
    if (!this.timeEnabled) return nothing;
    const { startTime, endTime } = this.rangeTimes;
    const disabled = this.disabled || !selection.from;
    const timeTag = unsafeStatic(tag('time-input'));
    return staticHtml`<div part="times">
      <${timeTag} part="start-time" .value=${startTime} .label=${this.localize('rangeStart')}
        .locale=${this.renderMessageLocale} .strings=${this.strings} size=${this.size} clearable
        ?disabled=${disabled} ?readonly=${this.readonly}
        @lr-change=${(event: CustomEvent<{ value: string }>) => this.editTime(event, 'startTime')}></${timeTag}>
      <${timeTag} part="end-time" .value=${endTime} .label=${this.localize('rangeEnd')}
        .locale=${this.renderMessageLocale} .strings=${this.strings} size=${this.size} clearable
        ?disabled=${disabled} ?readonly=${this.readonly}
        @lr-change=${(event: CustomEvent<{ value: string }>) => this.editTime(event, 'endTime')}></${timeTag}>
    </div>`;
  }

  override render(): TemplateResult {
    const selection = this.selection;
    const min = parseISO(this.min);
    const max = parseISO(this.max);
    const today = this.resolvedToday();
    const fdow = this.fdow;
    const labels = weekdayLabels(
      fdow,
      this.effectiveWeekdayFormat,
      this.effectiveLocale
    );
    // Hoisted once per render and reused across every day cell, rather than
    // each cell constructing its own Intl.DateTimeFormat via
    // toLocaleDateString() -- mirrors how the weekday-header and month-title
    // labels already share a single formatter instead of one per cell.
    const dayLabelFmt = dateTimeFormat(this.effectiveLocale, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    // Only bother scanning for a fallback focus day when it's actually
    // needed: there's no point walking the visible days if a focusedDate or
    // an existing selection already determines the sole tabbable cell.
    const fallbackFocusDate =
      this.focusedDateValue || selection.from
        ? null
        : this.firstEnabledDate(min, max, today);
    const week = this.effectiveGranularity === 'week';
    const weekContext: WeekRenderContext = {
      numberFormat: getNumberFormat(this.effectiveLocale),
      week,
      anchor: selection.from,
      preview: week ? this.weekPreviewSpan(selection) : null,
    };
    const shown = week ? this.weekSpan(selection) : selection;
    const monthEls: TemplateResult[] = [];
    if (this.effectiveView === 'days') {
      for (let i = 0; i < this.visibleMonths; i++) {
        monthEls.push(
          this.renderMonth(
            i,
            shown,
            min,
            max,
            today,
            fdow,
            labels,
            fallbackFocusDate,
            dayLabelFmt,
            weekContext
          )
        );
      }
    }
    const presets = this.renderPresets();
    const sidePresets = this.presetsPlacement === 'start' && presets !== nothing;
    return html`<div part="base date-picker" ?data-side-presets=${sidePresets} data-server-today=${this.serverTodayMark}
      role=${hostAriaLabel(this) === null ? nothing : 'group'} aria-label=${hostAriaLabel(this) ?? nothing}>
      ${sidePresets ? presets : nothing}
      <div class="content">
        ${sidePresets ? nothing : presets}
        ${this.effectiveView === 'days'
          ? html`<div part="months">${monthEls}</div>`
          : this.renderView(today)}
        ${this.renderTimes(selection)}
        <div part="footer"><slot name="footer"></slot></div>
      </div>
      ${this.effectiveView === 'days'
        ? html`<span id=${this.titleDescriptionId} hidden>${this.localize('datePickerTitleDescription')}</span>`
        : nothing}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-date-picker': LyraDatePicker;
  }
}
