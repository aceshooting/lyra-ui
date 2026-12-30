import { requestFromComposite } from '../../../internal/request-commit.js';
import { installServerControlSupport } from '../../../internal/server-control-gate.js';
import { awaitLazyChildren, ensureLazyChildren, hasMissingLazyChildren } from '../../../internal/lazy-children.js';
import { renderLoadNotice } from '../../../internal/load-notice.js';
import { loadNoticeStyles } from '../../../internal/load-notice.styles.js';
import { calendarAnchor, calendarDayOf, calendarRangeValue, zonedDateToInstant } from '../../../internal/zoned-calendar-day.js';
import {
  firstDayOfWeekConverter,
  granularityConverter,
  normalizeGranularity,
  parseCoarsePeriod,
  selectionWeekStart,
  selectionWeekEnd,
  type LyraDateFirstDayOfWeek,
  type LyraDatePickerGranularity,
  SYNC_DAY_SLOTS,
} from './date-selection-period.js';
export type { LyraDatePickerGranularity } from './date-selection-period.js';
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
import { property, state } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { getListFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { observeScrollOverflow, type ScrollOverflowController } from '../../../internal/scroll-overflow.js';
import { scrollOverflowFadeStyles } from '../../../internal/scroll-overflow.styles.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import {
  frameConverter,
  requiredSizeConverter,
  type LyraFrame,
  type LyraLabelPlacement,
  type LyraSize,
} from '../../../internal/variants.js';
import { styles } from './date-picker.styles.js';
import { DatePickerAvailability } from './date-picker-availability.js';
import {
  admitsRangeTimes,
  commitDatePickerSelection,
  computeWeekPreviewSpan,
  computeWeekSpan,
  editDatePickerTime,
  requestDatePickerCommit,
  selectDatePickerDay,
  selectDatePickerPeriod,
  selectDatePickerWeekRow,
  serializeDateSelection,
  type DatePickerSelectionHost,
  type DateRangeTimes,
} from './date-picker-selection.js';
import {
  applyDateRangePreset,
  canonicalDateRangePresets,
  normalizeRangeTime,
  presetCommitConverter,
  resolveDateRangePreset,
  type LyraDatePickerPresetCommit,
  type LyraDateRangePreset,
} from './date-range-presets.js';
import {
  advanceDatePickerView,
  clampViewAnchorDate,
  computeViewPeriods,
  granularityView,
  handleDayGridKey,
  handleViewGridKey,
  moveDatePickerCaption,
  pickDatePickerViewItem,
  resolveActiveViewFocus,
  slideViewDateForFocus,
  viewPeriodStart,
  viewStepMonths,
  type DatePickerNavigationHost,
  type ViewPeriod,
} from './date-picker-navigation.js';
import {
  DatePickerDaySlotTracker,
  installDatePickerDelegation,
  renderDatePickerMonth,
  renderDatePickerPresets,
  renderDatePickerTimes,
  renderDatePickerView,
  type WeekRenderContext,
} from './date-picker-templates.js';
import {
  isSafeArray,
  copyNativeDate,
  dateRangeValue,
} from './date-picker-disabled-dates.js';
export { projectDisabledDateKeys, parseDisabledWeekdays, inclusiveDayCount } from './date-picker-disabled-dates.js';
import {
  weekdayLabels,
  formatISO,
  parseISO,
  isSameDay,
  addMonths,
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
import { blankNumberConverter, declaredDefaultConverter, viewAccessors } from '../../../internal/converters.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_datePickerTitleDescription, LYRA_DEFAULT_nextMonth, LYRA_DEFAULT_previousMonth, LYRA_DEFAULT_rangeEnd, LYRA_DEFAULT_rangeStart } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_knownDateMonth, LYRA_DEFAULT_knownDateYear, LYRA_DEFAULT_next, LYRA_DEFAULT_previous, LYRA_DEFAULT_retry } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export interface DateRange {
  from: Date | null;
  to: Date | null;
}

export type LyraDatePickerPageBy = 'months' | 'single';
export type LyraDatePickerView = 'days' | 'months' | 'years' | 'decades';
export type LyraDatePickerFirstDayOfWeek = LyraDateFirstDayOfWeek;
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

const VIEW_ORDER: readonly LyraDatePickerView[] = ['days', 'months', 'years', 'decades'];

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
export type {
  LyraDatePickerPresetCommit,
  LyraDateRangePreset,
  LyraDateRangePresetBounds,
} from './date-range-presets.js';

export type LyraDatePickerPresetsPlacement = LyraLabelPlacement;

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
 * @csspart load-error - Message beside the time fields when their code could not be loaded.
 * @csspart load-retry - Button beside `load-error` that loads the time fields again.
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
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    datePickerTitleDescription: LYRA_DEFAULT_datePickerTitleDescription,
    knownDateMonth: LYRA_DEFAULT_knownDateMonth,
    knownDateYear: LYRA_DEFAULT_knownDateYear,
    next: LYRA_DEFAULT_next,
    nextMonth: LYRA_DEFAULT_nextMonth,
    previous: LYRA_DEFAULT_previous,
    previousMonth: LYRA_DEFAULT_previousMonth,
    rangeEnd: LYRA_DEFAULT_rangeEnd,
    rangeStart: LYRA_DEFAULT_rangeStart,
    retry: LYRA_DEFAULT_retry,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installServerControlSupport();
  }

  static override properties = {
    ...viewAccessors('selection', 'valueAsDate', 'valueAsLocalDate', 'valueAsUTCDate', 'valueAsRange'),
  };

  static override styles = [LyraElement.styles, srOnly, scrollOverflowFadeStyles, loadNoticeStyles, styles];

  /** The sequence is bounded/detached/frozen while applying a preset still reports its exact
   * caller-owned source identity through `appliedPreset`. */
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['presets']);
  protected static override readonly identityCollectionProperties = Object.freeze(['presets']);

  // Record listener writes during lr-change-request before the built-in commit.
  private readonly selectGuard = new VetoWriteGuard();
  private _value = '';
  /** ISO value: `YYYY-MM-DD` or `YYYY-MM-DD/YYYY-MM-DD`; `YYYY-MM` or `YYYY` under a `month` or
   * `year` granularity, which also accept a full date and read it as the period containing it. */
  @property({ reflect: true, converter: declaredDefaultConverter('') })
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
  @property({ reflect: true, converter: declaredDefaultConverter('') }) min = '';
  /** Latest selectable date as ISO `YYYY-MM-DD`; later dates are disabled. Empty means no upper bound. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) max = '';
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
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';
  /** Container treatment — the shared `frame` vocabulary, not a fill. `'card'` (the default) keeps
   *  the padded, filled, bordered calendar surface; `'plain'` removes the background and border,
   *  inherits the host's corner radius and drops the padding (still settable through
   *  `--lr-date-picker-padding`), for a picker placed inside a surface that already frames it, such
   *  as an `lr-popover`, a card or a drawer, so only one frame is drawn. */
  @property({ reflect: true, converter: frameConverter })
  frame: LyraFrame = 'card';
  @property({ reflect: true, converter: declaredDefaultConverter('') }) override locale = '';
  /** First weekday column: `sun`..`sat`, or `auto` to follow the effective locale. */
  @property({ attribute: 'first-day-of-week', reflect: true, converter: firstDayOfWeekConverter })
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
  @property({ attribute: 'disabled-dates', converter: declaredDefaultConverter('') })
  disabledDates: LyraDatePickerDisabledDates = '';
  /** Weekdays to disable, as comma- or space-separated names or numbers (`0` = Sunday, e.g. `sat,sun`).
   * From script, a single integer `0`-`6` or an array of names or digits also works; any other non-string value disables nothing. */
  @property({ attribute: 'disabled-days-of-week', converter: declaredDefaultConverter('') }) disabledDaysOfWeek = '';
  /** Optional JavaScript predicate that disables matching calendar dates. The picker keeps which months and
   *  years have a free day: when the answer also depends on the value or on something outside the picker,
   *  call `requestUpdate('isDateDisabled')` after that changed. */
  @property({ attribute: false }) isDateDisabled?: (date: Date) => boolean;
  /** Optional JavaScript renderer for individual calendar-day content. A day showing custom
   *  content is named from that content followed by a visually hidden full date. */
  @property({ attribute: false }) dayContent?: LyraDatePickerDayContent;

  /** Quick-range placement. `start` places the list beside the calendar when it fits. */
  @property({ attribute: 'presets-placement', converter: declaredDefaultConverter('top') }) presetsPlacement: LyraDatePickerPresetsPlacement = 'top';
  /** Allows omitted `start` and/or `end` preset bounds to remain open when `min`/`max` are unset. */
  @property({ type: Boolean, attribute: 'allow-open-bounds', reflect: true }) allowOpenBounds = false;
  /** Whether clicking a quick-range preset commits immediately (`immediate`, default) or stages an
   *  `input`-only edit (`staged`) for custom footer-confirmation workflows. */
  @property({ attribute: 'preset-commit', reflect: true, converter: presetCommitConverter })
  presetCommit: LyraDatePickerPresetCommit = 'immediate';
  /** Shows optional local wall-clock times in day-range mode. */
  @property({ type: Boolean, attribute: 'with-time' }) withTime = false;
  /** Local range start time as `HH:mm`, or empty for an unspecified time. */
  @property({ attribute: 'start-time', converter: declaredDefaultConverter('') }) startTime = '';
  /** Local range end time as `HH:mm`, or empty for an unspecified time. */
  @property({ attribute: 'end-time', converter: declaredDefaultConverter('') }) endTime = '';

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
  private renderedPresets: ReturnType<typeof canonicalDateRangePresets> = [];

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

  /** Minimum range length in inclusive days; `0` means no minimum. Day ranges only. */
  // numeric-guard-exempt: DatePickerAvailability in date-picker-availability.ts clamps via finiteCount().
  @property({ converter: blankNumberConverter(0), attribute: 'min-range', reflect: true })
  minRange = 0;
  /** Maximum range length in inclusive days; `0` means no maximum. Day ranges only. */
  // numeric-guard-exempt: DatePickerAvailability in date-picker-availability.ts clamps via finiteCount().
  @property({ converter: blankNumberConverter(0), attribute: 'max-range', reflect: true })
  maxRange = 0;
  /** Whether the previous/next buttons move by the number of visible `months` or by a single month. */
  @property({ attribute: 'page-by', reflect: true, converter: pageByConverter })
  pageBy: LyraDatePickerPageBy = 'months';
  /** IANA reporting zone for instant accessors, today and preset anchors. Empty uses the browser zone. */
  @property({ attribute: 'time-zone', converter: declaredDefaultConverter('') }) timeZone = '';

  /** ISO date (`YYYY-MM-DD`) that overrides what counts as today; empty uses the system date. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) today = '';
  /** ISO date (`YYYY-MM-DD`) of the day that holds the roving focus and anchors the visible month; empty uses the selection or the first enabled date. */
  @property({ attribute: 'focused-date', reflect: true, converter: declaredDefaultConverter('') }) focusedDate = '';
  /** Active calendar view: `days`, `months`, `years` or `decades`. */
  @property({ reflect: true, converter: viewConverter })
  view: LyraDatePickerView = 'days';
  /** Accessible label for the previous-page button. Omitted copy localizes ("Previous month", or
   * "Previous" outside the days view); explicit text, even empty, wins verbatim.
   * @default 'Previous month'
   */
  @property({ attribute: 'previous-label', converter: declaredDefaultConverter('Previous month') })
  previousLabel = 'Previous month';
  private previousLabelAuthored = false;

  /** Accessible label for the next-page button. Omitted copy localizes ("Next month", or "Next"
   * outside the days view); explicit text, even empty, wins verbatim.
   * @default 'Next month'
   */
  @property({ attribute: 'next-label', converter: declaredDefaultConverter('Next month') })
  nextLabel = 'Next month';
  private nextLabelAuthored = false;

  @state() private viewDate = localDate(
    new Date().getFullYear(),
    new Date().getMonth(),
    1
  );
  @state() private rangePreview: Date | null = null;
  /** A pick changes the native select itself, so its options are bound again even if a listener undoes it. */
  private captionPicks = 0;
  private focusedViewStart = '';
  private focusPending = false;
  private viewFocusPending = false;
  private restoringViewFocus = false;
  private readonly internals = attachInternalsSafely(this);
  private readonly availability: DatePickerAvailability = this.#createAvailability();
  private readonly daySlots = new DatePickerDaySlotTracker(this, () => this.requestUpdate());
  private firstMonthOverflow?: ScrollOverflowController;
  private secondMonthOverflow?: ScrollOverflowController;
  // Two stable IDs suffice to label the one or two visible month grids.
  private readonly titleIds = [
    nextId('date-picker-title'),
    nextId('date-picker-title'),
  ];
  private readonly titleDescriptionId = nextId('date-picker-title-description');
  // Internal commits preserve the navigated view.
  // External value writes move it to the selection start.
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

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    super.attributeChangedCallback(name, oldValue, newValue);
    if (newValue !== null) return;
    // The converter restores the English default; removal also relinquishes authored copy, so the
    // label is localized again.
    if (name === 'previous-label') this.previousLabelAuthored = false;
    else if (name === 'next-label') this.nextLabelAuthored = false;
    else return;
    this.requestUpdate();
  }

  /** @internal */
  [SYNC_DAY_SLOTS](): void {
    if (this.daySlots.sync()) this.requestUpdate();
  }

  /** The caption selects and time fields are internal; their own events never pose as the picker's. */
  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, [...BUILDER_CHILD_EVENTS, 'focus', 'blur']);
    installDatePickerDelegation(root, () => ({
      readonly: this.readonly, disabled: this.disabled, value: this.value, effectiveMode: this.effectiveMode,
      effectiveGranularity: this.effectiveGranularity, selection: this.selection, rangePreview: this.rangePreview,
      presets: this.presets, setRangePreview: (d) => { this.rangePreview = d; },
      selectDate: (d) => selectDatePickerDay(this.selectionHost(), d),
      onDayFocus: (d) => this.onDayFocus(d),
      onDaySlotChange: (slot) => this.daySlots.onSlotChange(slot),
      selectWeekRow: (w) => selectDatePickerWeekRow(this.selectionHost(), w),
      pickViewItem: (d) => this.pickViewItem(d),
      onViewItemFocus: (d) => this.onViewItemFocus(d),
      applyPresetIndex: (i) => {
        // The label on the button is the preset that was rendered; one replaced since then is not applied.
        const p = this.renderedPresets[i];
        if (p && p.source === canonicalDateRangePresets(this.presets)[i]?.source) applyDateRangePreset(this.presetApplyHost(), p);
      },
    }));
    return root;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.daySlots.connect();
    // Children changed while detached were not observed. The first render reads them by itself.
    if (this.hasUpdated && this.daySlots.sync()) this.requestUpdate();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.daySlots.connect();
    this.pageAnnouncements.adopted();
  }

  override disconnectedCallback(): void {
    // Hover previews, queued focus repairs and page announcements expire on disconnect.
    this.daySlots.disconnect();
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
      this.value = serializeDateSelection(
        this.effectiveGranularity,
        this.effectiveMode,
        selectionWeekStart(date, this.fdow),
        selectionWeekEnd(date, this.fdow),
      );
      return;
    }
    this.value = serializeDateSelection(this.effectiveGranularity, this.effectiveMode, date, null);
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
      this.availability.clearPeriodCache();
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
    super.willUpdate(changed);
    if (!this.hasUpdated) {
      this.adoptServerToday();
      this.seedFirstRenderState(() => {
        if (this.daySlots.sync() && this.hasUpdated) this.requestUpdate();
      });
    }
    if ((this.readonly || this.disabled) && this.rangePreview) this.rangePreview = null;
    this.availability.invalidatePeriodCacheIfNeeded(changed);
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
        // The next Tab enters at the new selection, not at the day visited before.
        if (!changed.has('focusedDate') && !activeElement?.matches('[part~="day"]')) this.focusedDate = '';
      }
    }

    if (changed.has('focusedDate')) {
      const focused = this.focusedDateValue;
      if (focused && !this.availability.isVisibleDate(focused)) {
        this.viewDate = slideViewDateForFocus(this.viewDate, focused, this.visibleMonths);
      }
    }

    const min = parseISO(this.min);
    const max = parseISO(this.max);
    const today = this.resolvedToday();
    this.viewDate = clampViewAnchorDate(this.viewDate, this.visibleMonths);
    this.availability.normalizeFocusedDate(min, max, today);
    this.availability.clampViewDateToEnabledPeriod();
    this.syncCustomStates();

    if (activeViewStart && this.effectiveView !== 'days') {
      const next = this.resolveViewFocus(computeViewPeriods(this.viewDate, this.effectiveView));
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

  #createAvailability(): DatePickerAvailability {
    const picker = this;
    return new DatePickerAvailability({
      hostElement: this,
      get disabled() { return picker.disabled; },
      get min() { return picker.min; },
      get max() { return picker.max; },
      get disablePast() { return picker.disablePast; },
      get disableFuture() { return picker.disableFuture; },
      get disabledDates() { return picker.disabledDates; },
      get disabledDaysOfWeek() { return picker.disabledDaysOfWeek; },
      get isDateDisabled() { return picker.isDateDisabled; },
      get minRange() { return picker.minRange; },
      get maxRange() { return picker.maxRange; },
      get effectiveMode() { return picker.effectiveMode; },
      get effectiveGranularity() { return picker.effectiveGranularity; },
      get effectiveView() { return picker.effectiveView; },
      get visibleMonths() { return picker.visibleMonths; },
      get value() { return picker.value; },
      get selection() { return picker.selection; },
      get focusedDateValue() { return picker.focusedDateValue; },
      get viewDate() { return picker.viewDate; },
      resolvedToday: () => picker.resolvedToday(),
      setFocusedDate: (date) => picker.setFocusedDate(date),
      setViewDate: (date) => { picker.viewDate = date; },
      setFocusPending: (pending) => { picker.focusPending = pending; },
      setConstraintFocusOwner: (owner) => { picker.constraintFocusOwner = owner; },
      checkDisabled: (d, min, max, today, pendingRange) =>
        picker.isDisabled(d, min, max, today, pendingRange),
    });
  }

  private isDisabled(
    d: Date,
    min: Date | null,
    max: Date | null,
    today: Date,
    pendingRange = true,
  ): boolean {
    return this.availability.evaluateDisabled(d, min, max, today, pendingRange);
  }

  private pickViewItem(start: Date): void {
    pickDatePickerViewItem(this.navigationHost(), start);
  }

  private get fdow(): number {
    return resolveFirstDayOfWeek(this.firstDayOfWeek, this.effectiveLocale);
  }

  private get rangeTimes(): DateRangeTimes {
    return { startTime: normalizeRangeTime(this.startTime), endTime: normalizeRangeTime(this.endTime) };
  }

  private selectionHost(): DatePickerSelectionHost {
    const picker = this;
    return {
      hostElement: this,
      availability: this.availability,
      selectGuard: this.selectGuard,
      get disabled() { return picker.disabled; },
      get readonly() { return picker.readonly; },
      get min() { return picker.min; },
      get max() { return picker.max; },
      get effectiveMode() { return picker.effectiveMode; },
      get effectiveGranularity() { return picker.effectiveGranularity; },
      get timeEnabled() { return picker.timeEnabled; },
      get fdow() { return picker.fdow; },
      get selection() { return picker.selection; },
      get rangeTimes() { return picker.rangeTimes; },
      get value() { return picker.value; },
      set value(next: string) { picker.value = next; },
      get startTime() { return picker.startTime; },
      set startTime(next: string) { picker.startTime = next; },
      get endTime() { return picker.endTime; },
      set endTime(next: string) { picker.endTime = next; },
      resolvedToday: () => this.resolvedToday(),
      setCommittedValue: (value) => { this.committedValue = value; },
      setAppliedPreset: (preset) => { this._appliedPreset = preset; },
      setFocusedDate: (date) => this.setFocusedDate(date),
      setFocusedViewStart: (date) => this.setFocusedViewStart(date),
      emitChangeRequest: (detail) => requestFromComposite(this, detail.value) ?? this.emit('lr-change-request', detail, { cancelable: true }),
      emitInput: (detail) => { this.emit('lr-input', detail); },
      emitChange: (detail) => { this.emit('lr-change', detail); },
    };
  }

  private navigationHost(): DatePickerNavigationHost {
    const picker = this;
    return {
      hostElement: this,
      get disabled() { return picker.disabled; },
      get min() { return picker.min; },
      get max() { return picker.max; },
      get effectiveView() { return picker.effectiveView; },
      get effectiveGranularity() { return picker.effectiveGranularity; },
      get visibleMonths() { return picker.visibleMonths; },
      get allDatesDisabled() { return picker.availability.allDatesDisabled; },
      get viewDate() { return picker.viewDate; },
      get focusedDateValue() { return picker.focusedDateValue; },
      get selectionFrom() { return picker.selection.from; },
      resolvedToday: () => this.resolvedToday(),
      isDisabled: (d, lo, hi, td) => this.availability.isDisabled(d, lo, hi, td),
      firstEnabledDate: (lo, hi, td) => this.availability.firstEnabledDate(lo, hi, td),
      viewPeriodDisabled: (start, end) => this.availability.viewPeriodDisabled(start, end),
      resolveViewFocus: (periods) => this.resolveViewFocus(periods),
      setFocusedDate: (date) => this.setFocusedDate(date),
      setViewDate: (date) => { this.viewDate = date; },
      setFocusPending: (pending) => { this.focusPending = pending; },
      focusViewPeriod: (date, view) => this.focusViewPeriod(date, view),
      setView: (next, date) => this.setView(next, date),
      emitViewChange: (view, date) => { this.emit('lr-view-change', { view, date }); },
      selectDate: (date) => selectDatePickerDay(this.selectionHost(), date),
      selectPeriod: (start) => selectDatePickerPeriod(this.selectionHost(), start),
    };
  }

  private presetApplyHost() {
    const picker = this;
    return {
      get min() { return picker.min; },
      get max() { return picker.max; },
      get allowOpenBounds() { return picker.allowOpenBounds; },
      get disabled() { return picker.disabled; },
      get readonly() { return picker.readonly; },
      get effectiveMode() { return picker.effectiveMode; },
      get effectiveGranularity() { return picker.effectiveGranularity; },
      get timeZone() { return picker.timeZone; },
      get today() { return picker.today; },
      get presetCommit() { return picker.presetCommit; },
      resolvedToday: () => this.resolvedToday(),
      isDisabled: (d: Date, lo: Date | null, hi: Date | null, td: Date, pending?: boolean) =>
        this.availability.isDisabled(d, lo, hi, td, pending),
      admitsRange: (from: Date, to: Date, lo: Date | null, hi: Date | null, td: Date) =>
        this.availability.admitsRange(from, to, lo, hi, td),
      admitsTimes: (from: Date | null, to: Date | null, times: DateRangeTimes) =>
        admitsRangeTimes(this.timeEnabled, from, to, times),
      setFocusedDate: (date: Date | null) => this.setFocusedDate(date),
      setAppliedPreset: (preset: LyraDateRangePreset | undefined) => { this._appliedPreset = preset; },
      requestCommit: (
        from: Date | null,
        to: Date | null,
        fire: boolean,
        before: () => void,
        pickedDay: Date | null,
        times: DateRangeTimes,
        openBounds: boolean,
      ) => requestDatePickerCommit(this.selectionHost(), from, to, fire, before, pickedDay, times, openBounds),
    };
  }

  /** Clear the selection (`input`, `lr-input`, `change`, `lr-change`, `lr-clear`); inert while blank,
   *  disabled or readonly. */
  clear(): void {
    if (!this.value || this.disabled || this.readonly) return;
    this._appliedPreset = undefined;
    commitDatePickerSelection(this.selectionHost(), null, null, true, { startTime: '', endTime: '' });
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
    // Normalize Date arguments to midnight so disableFuture accepts today regardless of clock time.
    const midnight = localDate(d.getFullYear(), d.getMonth(), d.getDate());
    const clamped = clampDate(midnight, parseISO(this.min) ?? localDate(0), parseISO(this.max) ?? localDate(9999, 11, 31));
    this.viewDate = localDate(clamped.getFullYear(), clamped.getMonth(), 1);
    this.setFocusedDate(clamped);
    this.focusPending = true;
  }

  private readonly pageAnnouncements = new AnnouncementSinkController(this);
  private announcePage = false;

  private nav(delta: number): void {
    this.announcePage = true;
    const page = this.pageBy === 'single' ? 1 : this.visibleMonths;
    this.viewDate = clampViewAnchorDate(addMonths(this.viewDate, delta * page), this.visibleMonths);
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

  /** Focus the current roving day (or the roving item in a non-day view). */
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
    if (deferClick(this)) return;
    this.rovingTarget?.click();
  }

  private viewPeriodStart(date: Date, view = this.effectiveView): Date {
    return viewPeriodStart(date, view);
  }

  private resolveViewFocus(periods: readonly ViewPeriod[]): Date | null {
    return resolveActiveViewFocus({
      periods,
      view: this.effectiveView,
      focusedViewStart: parseISO(this.focusedViewStart),
      selectionFrom: this.selection.from,
      viewDate: this.viewDate,
      isPeriodDisabled: (start, end) => this.availability.viewPeriodDisabled(start, end),
    });
  }

  private setFocusedViewStart(
    date: Date,
    view = this.effectiveView,
    requestUpdate = false
  ): void {
    const next = formatISO(viewPeriodStart(date, view));
    if (this.focusedViewStart === next) return;
    this.focusedViewStart = next;
    if (requestUpdate) this.requestUpdate();
  }

  private onViewItemFocus(start: Date): void {
    if (!this.restoringViewFocus)
      this.setFocusedViewStart(start, this.effectiveView, true);
  }

  private focusViewPeriod(date: Date, view = this.effectiveView): void {
    this.setFocusedViewStart(date, view);
    this.viewFocusPending = true;
  }

  private onViewGridKey = (event: KeyboardEvent): void => {
    handleViewGridKey(this.navigationHost(), event);
  };

  private setView(next: LyraDatePickerView, date = this.viewDate): void {
    if (next === this.view) return;
    this.view = next;
    this.emit('lr-view-change', { view: next, date: new Date(date.getTime()) });
  }

  private onDayFocus(date: Date): void {
    this.setFocusedDate(date);
    this.emit('lr-focus-day', { date: new Date(date.getTime()) });
  }

  private onGridKey = (e: KeyboardEvent): void => {
    handleDayGridKey(this.navigationHost(), e);
  };

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.effectiveView === 'days') {
      if (!this.firstMonthOverflow) {
        this.firstMonthOverflow = observeScrollOverflow(
          this,
          () => this.renderRoot.querySelector<HTMLElement>('.calendar-scroll'),
        );
        this.firstMonthOverflow.hostUpdated();
      }
      if (this.visibleMonths === 2 && !this.secondMonthOverflow) {
        this.secondMonthOverflow = observeScrollOverflow(
          this,
          () => this.renderRoot.querySelectorAll<HTMLElement>('.calendar-scroll')[1],
        );
        this.secondMonthOverflow.hostUpdated();
      }
    }
    if (this.timeEnabled) {
      ensureLazyChildren(this, 'date-picker', true);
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
      // Match the roving tab stop because adjacent months
      // with outside days can render the same date twice.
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
    return renderDatePickerMonth(
      {
        withOutsideDays: this.withOutsideDays,
        readonly: this.readonly,
        disabled: this.disabled,
        effectiveMode: this.effectiveMode,
        value: this.value,
        rangePreview: this.rangePreview,
        focusedDateValue: this.focusedDateValue,
        daySlotNames: this.daySlots.mountedDays,
        slottedDays: this.daySlots.slottedDays,
        dayContent: this.dayContent,
        isDisabled: (d, lo, hi, td) => this.availability.isDisabled(d, lo, hi, td),
        isVisibleDate: (d) => this.availability.isVisibleDate(d),
        viewDate: this.viewDate,
        visibleMonths: this.visibleMonths,
        titleIds: this.titleIds,
        titleDescriptionId: this.titleDescriptionId,
        captionLayout: normalizeCaptionLayout(this.captionLayout),
        captionKey: [this.viewDate.getTime(), this.effectiveLocale, this.availability.periodRevision, this.captionPicks],
        effectiveLocale: this.effectiveLocale,
        min: this.min,
        max: this.max,
        withWeekNumbers: this.withWeekNumbers,
        previousLabel: this.previousLabel,
        previousLabelAuthored: this.previousLabelAuthored,
        nextLabel: this.nextLabel,
        nextLabelAuthored: this.nextLabelAuthored,
        localize: (key) => this.localize(key),
        viewPeriodDisabled: (start, end) => this.availability.viewPeriodDisabled(start, end),
        onNav: (delta) => this.nav(delta),
        onAdvanceView: () => advanceDatePickerView(this.navigationHost()),
        onMoveCaption: (event, year) => {
          this.captionPicks++;
          moveDatePickerCaption(this.navigationHost(), event, year);
        },
        onGridKey: this.onGridKey,
      },
      offset,
      selection,
      min,
      max,
      today,
      fdow,
      labels,
      fallbackFocusDate,
      dayLabelFmt,
      weekContext,
    );
  }

  private navView(delta: number): void {
    this.announcePage = true;
    this.viewDate = clampViewAnchorDate(
      addMonths(this.viewDate, delta * viewStepMonths(this.effectiveView)),
      this.visibleMonths,
    );
  }

  private renderView(today: Date): TemplateResult {
    const view = this.effectiveView;
    const periods = computeViewPeriods(this.viewDate, view);
    return renderDatePickerView(
      {
        effectiveView: view,
        effectiveLocale: this.effectiveLocale,
        disabled: this.disabled,
        readonly: this.readonly,
        previousLabel: this.previousLabel,
        previousLabelAuthored: this.previousLabelAuthored,
        nextLabel: this.nextLabel,
        nextLabelAuthored: this.nextLabelAuthored,
        selectedFrom: this.selection.from,
        periods,
        focused: this.resolveViewFocus(periods),
        localize: (key) => this.localize(key),
        viewPeriodDisabled: (start, end) => this.availability.viewPeriodDisabled(start, end),
        onNavView: (delta) => this.navView(delta),
        onAdvanceView: () => advanceDatePickerView(this.navigationHost()),
        onViewGridKey: this.onViewGridKey,
      },
      today,
    );
  }

  /** The quick-range row. Range mode only -- see `presets`. */
  private renderPresets(): TemplateResult | typeof nothing {
    const presets = canonicalDateRangePresets(this.presets);
    if (this.effectiveMode !== 'range' || this.effectiveGranularity !== 'day' || presets.length === 0)
      return nothing;
    this.renderedPresets = presets;
    const presetHost = this.presetApplyHost();
    return renderDatePickerPresets({
      presets,
      presetsPlacement: this.presetsPlacement,
      disabled: this.disabled,
      readonly: this.readonly,
      value: this.value,
      appliedPreset: this.appliedPreset,
      rangeTimes: this.timeEnabled ? this.rangeTimes : undefined,
      resolvePreset: (preset) =>
        resolveDateRangePreset(presetHost, preset, this.allowOpenBounds || preset.openBounds),
      serializePreset: (resolved) =>
        serializeDateSelection(
          this.effectiveGranularity,
          this.effectiveMode,
          resolved.from,
          resolved.to,
          resolved.openBounds,
        ),
    });
  }

  private renderTimes(selection: DateRange): TemplateResult | typeof nothing {
    if (!this.timeEnabled) return nothing;
    const times = renderDatePickerTimes({
      rangeTimes: this.rangeTimes,
      disabled: this.disabled || !selection.from,
      readonly: this.readonly,
      size: this.size,
      locale: this.renderMessageLocale,
      strings: this.strings,
      localize: (key) => this.localize(key),
      onEditTime: (event, field) => editDatePickerTime(this.selectionHost(), event, field),
    });
    return html`${times}${hasMissingLazyChildren(this) ? renderLoadNotice((key) => this.localize(key), () => { this.requestUpdate(); }, () => this.renderRoot.querySelector<HTMLElement>('[part="times"] [part~="start-time"]'), () => this.disabled) : nothing}`;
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
    const dayLabelFmt = dateTimeFormat(this.effectiveLocale, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
    const fallbackFocusDate =
      this.focusedDateValue || selection.from
        ? null
        : this.availability.firstEnabledDate(min, max, today);
    const week = this.effectiveGranularity === 'week';
    const weekContext: WeekRenderContext = {
      numberFormat: getNumberFormat(this.effectiveLocale),
      week,
      anchor: selection.from,
      preview: week
        ? computeWeekPreviewSpan(this.rangePreview, selection, this.effectiveMode, fdow)
        : null,
    };
    const shown = week ? computeWeekSpan(selection, this.effectiveMode, fdow) : selection;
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
