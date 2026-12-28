import { html, isServer, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { repeat } from 'lit/directives/repeat.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { focusFirstAvailable, repairUnavailableControlFocus } from '../../../internal/focus-navigation.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { armClickSuppression, consumeSuppressedClick, releasePointer, trySetPointerCapture } from '../../../internal/pointer-capture.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { bdi } from '../../../internal/bidi.js';
import { dateTimeFormat, localeWeekend, resolveFirstDayOfWeek } from '../../../internal/calendar-core.js';
import {
  DAY_MS,
  MINUTE_MS,
  dayOfWeek,
  dayToIso,
  dayToUtcDate,
  isoToDay,
  wallDay,
  wallOf,
  wallToInstant,
  zoneOffsetReader,
  type ZoneOffset,
} from '../../../internal/calendar-event-time.js';
import { collectionSupport, publicCollectionTruncation } from '../../../internal/collection-snapshot.js';
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteInteger, finiteNumber } from '../../../internal/numbers.js';
import { AllocationObserverController } from '../../../internal/owned-observer.js';
import { OwnedFrame, OwnedTimeout } from '../../../internal/owned-timer.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { styleMap } from '../../../internal/style-map.js';
import { rebindSubject, requestProposal } from '../../../internal/time-proposal.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import type { LyraCalendarFirstDayOfWeek } from '../calendar/calendar.class.js';
import { ReadableForegroundResolver as EventForegroundResolver } from '../../../internal/readable-foreground.js';
import { styles } from './scheduler.styles.js';
import {
  DRAG_THRESHOLD,
  MAX_ALL_DAY_LANES,
  MIN_GRID_MINUTES,
  SCHEDULER_VIEW,
  SLOT_MINUTES,
  buildSchedulerDisplayItems,
  computeSchedulerLayout,
  formatSchedulerItemTime,
  formatSchedulerRangeTitle,
  nearestOpenSchedulerRow,
  orderedSchedulerKeys,
  projectSchedulerItems,
  proposalOfSchedulerItem,
  rebaseSchedulerPreview,
  resolveSchedulerEventTabStop,
  resolveSchedulerSlotCursor,
  schedulerCreateSpan,
  schedulerGapRows,
  schedulerPointAt,
  schedulerTimedDayIndexes,
  segmentsByDay,
  type LyraSchedulerChangeDetail,
  type LyraSchedulerCreateDetail,
  type LyraSchedulerEvent,
  type LyraSchedulerView,
  type SchedulerBar,
  type SchedulerChangeKind,
  type SchedulerColumnRect,
  type SchedulerCursor,
  type SchedulerGesture,
  type SchedulerItem,
  type SchedulerLayoutResult,
  type SchedulerOrderEntry,
  type SchedulerPreview,
  type SchedulerProposal,
  type SchedulerSegment,
} from './scheduler-model.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_calendarEventsOverflow, LYRA_DEFAULT_calendarInputLimit, LYRA_DEFAULT_schedulerAllDay, LYRA_DEFAULT_schedulerCancelled, LYRA_DEFAULT_schedulerCreated, LYRA_DEFAULT_schedulerLabel, LYRA_DEFAULT_schedulerMoved, LYRA_DEFAULT_schedulerNewEvent, LYRA_DEFAULT_schedulerNextDay, LYRA_DEFAULT_schedulerNextWeek, LYRA_DEFAULT_schedulerPickedUp, LYRA_DEFAULT_schedulerPreviousDay, LYRA_DEFAULT_schedulerPreviousWeek, LYRA_DEFAULT_schedulerResized, LYRA_DEFAULT_schedulerSlotsLabel, LYRA_DEFAULT_schedulerToday } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_showLess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraSchedulerChangeDetail,
  LyraSchedulerCreateDetail,
  LyraSchedulerEvent,
  LyraSchedulerView,
};

export type {
  /** @deprecated Use {@link LyraSchedulerChangeDetail}. */
  LyraSchedulerChangeDetail as SchedulerChangeDetail,
  /** @deprecated Use {@link LyraSchedulerCreateDetail}. */
  LyraSchedulerCreateDetail as SchedulerCreateDetail,
  /** @deprecated Use {@link LyraSchedulerEvent}. */
  LyraSchedulerEvent as SchedulerEvent,
};
/** @deprecated Use {@link LyraSchedulerView}. */
export type SchedulerView = LyraSchedulerView;

export interface LyraSchedulerEventMap {
  'lr-event-select': CustomEvent<{ event: LyraSchedulerEvent }>;
  'lr-date-select': CustomEvent<{ date: string }>;
  'lr-range-change': CustomEvent<{ viewDate: string; start: Date; end: Date; startDay: string; endDay: string }>;
  'lr-event-create-request': CustomEvent<LyraSchedulerCreateDetail>;
  'lr-event-move-request': CustomEvent<LyraSchedulerChangeDetail>;
  'lr-event-resize-request': CustomEvent<LyraSchedulerChangeDetail>;
}
/**
 * `<lr-scheduler>` — day, week and work-week time-grid views of the same events `lr-calendar`
 * shows by month.
 *
 * Events use `lr-calendar`'s record (`id`, `date`, `title`, `color`, `textColor`, `data`) plus an
 * optional exclusive `end` and `allDay`, so one array can feed both components. `date` and `end`
 * accept a `Date`, epoch milliseconds, an ISO day (`YYYY-MM-DD`, an all-day event) or an ISO
 * date-time. A zone-less date-time is a wall time in `timeZone`; `Z` or a numeric offset makes it
 * an instant. Without an end (or with one not after the start) an all-day event lasts one day and
 * a timed event one slot. Rows without a usable `date` or a non-blank `title` are omitted. Timed
 * events are positioned by wall-clock time in `timeZone` (empty: the runtime's zone). A wall time
 * skipped by a daylight-saving change resolves to the change itself (the first later instant) and
 * a repeated one to its earlier instant, so a later wall time never maps to an earlier instant; the
 * slot grid marks skipped slots `aria-disabled` and steps over them, and every request ends at least
 * one slot after it starts; the grid's tab stop moves to the nearest slot that was not skipped. Parts of an event outside the visible hours are not drawn.
 *
 * Overlapping timed events sit side by side: each overlap cluster is split into as many columns
 * as it has concurrent events, and an event widens into following columns no overlapping event
 * uses. All-day events pack into at most three lanes; a day's remaining all-day events collapse
 * behind a localized "+N more" disclosure button that shows every lane ("Show less" hides them
 * again). Collapsed bars are not in the keyboard order. At most 500 events mount per view, after which a localized notice
 * reports how many are shown. Events retain at most the first 10,000 entries; records keep the
 * caller's identity. Assign a new array to update.
 *
 * The component never changes `events`. With `editable`, a drag on empty time (or Enter/Space
 * on a focused slot) requests a new event with the cancelable `lr-event-create-request`; dragging an event
 * requests a move with `lr-event-move-request`, and dragging its end handle a new end with
 * `lr-event-resize-request`; all-day bars drag across days. Each detail carries `Date` instants; an all-day
 * proposal also carries ISO `startDay` and exclusive `endDay`, which keep the record all-day when
 * stored. Unless a listener calls `preventDefault()`, the proposal stays drawn as pending
 * (`data-pending`) and is announced as requested until `events`, `view`, `viewDate` or `timeZone`
 * next changes (when the host applies it) or the element leaves the document; a prevented request
 * restores the original placement. New data during a drag or pick-up follows the same event, or
 * abandons the gesture when the event is gone. `pointercancel`, lost pointer capture and Escape
 * abandon a gesture without an event. A touch press on an event pans the grid instead of dragging
 * it (tap still selects), and a tap on empty time requests a one-slot event.
 *
 * Keyboard: events form one tab stop. ArrowUp/ArrowDown move to the previous/next event in time,
 * ArrowLeft/ArrowRight to the nearest event on an earlier/later day (mirrored under RTL),
 * Home/End to the first/last event, Enter or Space selects (`lr-event-select`). With `editable`,
 * Space picks a focused event up instead (a requested new event still drawn as pending cannot be
 * picked up): arrows then move it by one slot or day, never past the visible hours or days (a timed
 * move across midnight shows the next day in the collapsed layout), Shift+ArrowUp/ArrowDown change a
 * timed event's end, Space or Enter drops it (requesting the change) and Escape cancels. The slot grid is a second tab stop when `editable`: arrows move
 * between slots and days, Home/End go to the first/last day, Shift+ArrowUp/ArrowDown extend the selection, Enter or Space request
 * the selected range, Escape collapses it (and otherwise passes through). Grid rows are never shorter
 * than 15 minutes, keeping the accessibility tree at 96 rows a day for 5- and 10-minute slots.
 * PageUp/PageDown show the previous/next period from
 * either stop. Day headers are buttons that emit `lr-date-select`.
 *
 * Below a 30rem allocation a multi-day view collapses to one day column: the day headers become
 * a compact strip of `aria-pressed` toggle buttons choosing the shown day, and keyboard movement to
 * another day shows that day. Both tab stops stay on the shown day. Dates and times are formatted with the Gregorian calendar in the effective
 * locale and `timeZone`; `firstDayOfWeek` `'auto'` and the work week's days follow the locale's
 * week data.
 *
 * Event text: an event's `textColor` wins; otherwise an event with a `color` gets a readable
 * foreground derived from its fill, as in `lr-calendar`.
 *
 * @customElement lr-scheduler
 * @event lr-event-select - An event was activated. Detail: `{ event }` (the caller's record).
 * @event lr-date-select - A day header was activated. Detail: `{ date }` (ISO day).
 * @event lr-range-change - Navigation changed the visible days. Detail: `{ viewDate, start, end, startDay, endDay }`; `start` and `end` are `Date` values at midnight in `timeZone`, `startDay` and `endDay` the same bounds as ISO days, and the end is exclusive.
 * @event lr-event-create-request - Cancelable. A new event was requested. Detail: `{ start, end, allDay, startDay?, endDay? }`.
 * @event lr-event-move-request - Cancelable. An event move was requested. Detail: `{ event, start, end, allDay, previousStart, previousEnd, startDay?, endDay? }`.
 * @event lr-event-resize-request - Cancelable. A new end for an event was requested. Same detail as `lr-event-move-request`.
 * @csspart base - The labelled section wrapping everything.
 * @csspart limit - Localized notice shown when events were omitted by the input or render limit.
 * @csspart header - Header with navigation and title.
 * @csspart navigation - Wrapper around the navigation buttons.
 * @csspart nav - Any navigation button.
 * @csspart previous-button - Previous-period button.
 * @csspart next-button - Next-period button.
 * @csspart today-button - Button showing the period containing today.
 * @csspart nav-glyph - Previous/next chevron, mirrored under RTL.
 * @csspart title - The visible range title.
 * @csspart day-headers - Row of day headers.
 * @csspart corner - Empty cell above the time gutter.
 * @csspart day-header - A day header button (`day-header-today` and `day-header-active` are added for today and the shown day).
 * @csspart day-header-weekday - Weekday name inside a day header.
 * @csspart day-header-date - Day number inside a day header.
 * @csspart all-day-row - The all-day row.
 * @csspart all-day-label - The localized "All day" label.
 * @csspart all-day - The all-day event area.
 * @csspart all-day-event - An all-day event button.
 * @csspart all-day-limit - A day's "+N more" / "Show less" all-day disclosure button.
 * @csspart body - The scrolling time grid.
 * @csspart time-gutter - Column of hour labels.
 * @csspart time-label - One hour label.
 * @csspart slots - The editable slot grid (`role="grid"`), present with `editable`.
 * @csspart slot - One slot cell (`slot-selected` is added inside the selected range).
 * @csspart columns - Layer holding the day columns.
 * @csspart day-column - One day's column of timed events.
 * @csspart off-hours - Shading outside the business hours.
 * @csspart event - A timed event button (`event-preview` and `event-pending` are added while proposed).
 * @csspart event-title - Event title.
 * @csspart event-time - Event time range.
 * @csspart event-resize-handle - End-edge handle of an editable timed event.
 * @csspart now-indicator - Line at the current time in today's column.
 * @cssprop [--lr-scheduler-slot-block-size=var(--lr-size-1-5rem)] - Height of one slot.
 * @cssprop [--lr-scheduler-time-gutter-inline-size=var(--lr-size-4rem)] - Width of the hour label column.
 * @cssprop [--lr-scheduler-body-max-block-size=var(--lr-size-36rem)] - Maximum height of the scrolling time grid.
 * @cssprop [--lr-scheduler-gridline-color=var(--lr-color-border-subtle)] - Slot line color.
 * @cssprop [--lr-scheduler-hour-line-color=var(--lr-color-border)] - Hour line color.
 * @cssprop [--lr-scheduler-off-hours-bg=var(--lr-color-surface-container-low)] - Shading outside business hours.
 * @cssprop [--lr-scheduler-slot-hover-bg=var(--lr-color-brand-quiet)] - Hovered slot fill (editable).
 * @cssprop [--lr-scheduler-selection-bg=var(--lr-color-brand-quiet)] - Selected slot range fill.
 * @cssprop [--lr-scheduler-event-bg=var(--lr-color-brand)] - Fill of events without a `color`.
 * @cssprop [--lr-scheduler-event-color=var(--lr-color-on-brand)] - Text of events without a `color` or `textColor`.
 * @cssprop --lr-scheduler-event-hover-tint - Tint over an event while hovered.
 * @cssprop [--lr-scheduler-event-radius=var(--lr-radius)] - Event corner radius.
 * @cssprop [--lr-scheduler-now-color=var(--lr-color-danger)] - Current-time line color.
 * @cssprop [--lr-scheduler-today-color=var(--lr-color-brand)] - Accent of today's header.
 * @cssprop [--lr-scheduler-day-header-hover-bg=var(--lr-color-brand-quiet)] - Day header hover fill.
 * @cssprop [--lr-scheduler-day-header-active-bg=var(--lr-color-brand-quiet)] - Fill of the shown day's header in the collapsed layout.
 * @cssprop [--lr-scheduler-nav-hover-bg=var(--lr-color-brand-quiet)] - Navigation button hover fill.
 * @status experimental
 * @since 36.2.0
 */
export class LyraScheduler extends LyraElement<LyraSchedulerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    calendarEventsOverflow: LYRA_DEFAULT_calendarEventsOverflow,
    calendarInputLimit: LYRA_DEFAULT_calendarInputLimit,
    schedulerAllDay: LYRA_DEFAULT_schedulerAllDay,
    schedulerCancelled: LYRA_DEFAULT_schedulerCancelled,
    schedulerCreated: LYRA_DEFAULT_schedulerCreated,
    schedulerLabel: LYRA_DEFAULT_schedulerLabel,
    schedulerMoved: LYRA_DEFAULT_schedulerMoved,
    schedulerNewEvent: LYRA_DEFAULT_schedulerNewEvent,
    schedulerNextDay: LYRA_DEFAULT_schedulerNextDay,
    schedulerNextWeek: LYRA_DEFAULT_schedulerNextWeek,
    schedulerPickedUp: LYRA_DEFAULT_schedulerPickedUp,
    schedulerPreviousDay: LYRA_DEFAULT_schedulerPreviousDay,
    schedulerPreviousWeek: LYRA_DEFAULT_schedulerPreviousWeek,
    schedulerResized: LYRA_DEFAULT_schedulerResized,
    schedulerSlotsLabel: LYRA_DEFAULT_schedulerSlotsLabel,
    schedulerToday: LYRA_DEFAULT_schedulerToday,
    showLess: LYRA_DEFAULT_showLess,
  };
  // GENERATED DEFAULT-STRING SLICE: END
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['events']);
  /** Records are caller-owned; every emitted detail carries the original object. */
  protected static override readonly identityCollectionProperties = Object.freeze(['events']);
  static override styles = [LyraElement.styles, srOnly, styles];

  /** Events to show. Assign a new array to update: mutating an assigned array does not. */
  @property({ attribute: false }) events: readonly LyraSchedulerEvent[] = [];
  /** Presentation: `'week'` (default), `'work-week'` (the locale's working days of that week) or `'day'`. */
  @property({ reflect: true, converter: SCHEDULER_VIEW })
  view: LyraSchedulerView = 'week';
  /** ISO day (attribute `view-date`) the view shows or contains; empty or invalid means today in `timeZone`. */
  @property({ attribute: 'view-date', converter: declaredDefaultConverter('') }) viewDate = '';
  /** First day of the week: `'auto'` (default) derives it from the effective locale; `'sun'` through `'sat'` pin it. */
  @property({ attribute: 'first-day-of-week', converter: declaredDefaultConverter('auto') }) firstDayOfWeek: LyraCalendarFirstDayOfWeek = 'auto';
  /** IANA time zone (attribute `time-zone`) for positioning and labels; empty (default) or unknown uses the runtime's zone. */
  @property({ attribute: 'time-zone', converter: declaredDefaultConverter('') }) timeZone = '';
  /** Minutes per slot (attribute `slot-duration`), normalized to the nearest of 5, 10, 15, 20, 30 or 60. */
  @property({ attribute: 'slot-duration', converter: blankNumberConverter(30) }) slotDuration = 30;
  /** First visible hour, 0–23 (attribute `day-start-hour`). An inverted pair with `dayEndHour` shows the whole day. */
  @property({ attribute: 'day-start-hour', converter: blankNumberConverter(0) }) dayStartHour = 0;
  /** End of the visible hours, 1–24 (attribute `day-end-hour`). */
  @property({ attribute: 'day-end-hour', converter: blankNumberConverter(24) }) dayEndHour = 24;
  /** Start hour of the business hours, 0–24 (attribute `business-hours-start`); earlier time is shaded and the grid first scrolls here. */
  @property({ attribute: 'business-hours-start', converter: blankNumberConverter(9) }) businessHoursStart = 9;
  /** End hour of the business hours, 0–24 (attribute `business-hours-end`); later time is shaded. */
  @property({ attribute: 'business-hours-end', converter: blankNumberConverter(17) }) businessHoursEnd = 17;
  /** Enable create, move and resize requests by pointer and keyboard. */
  @property({ type: Boolean, reflect: true }) editable = false;
  /** Remove the whole header (navigation and title), for an application that renders its own. */
  @property({ attribute: 'without-header', type: Boolean, reflect: true }) withoutHeader = false;
  /** Remove the navigation buttons and keep the title. */
  @property({ attribute: 'without-navigation', type: Boolean, reflect: true }) withoutNavigation = false;
  /** Hide the current-time line. */
  @property({ attribute: 'without-now-indicator', type: Boolean, reflect: true }) withoutNowIndicator = false;
  /** Accessible name (attribute `aria-label`). Omitted or whitespace-only, the localized default is
   *  used; an explicit empty string leaves the grid unnamed. */
  @property({ attribute: 'aria-label', converter: optionalStringConverter }) accessibleLabel?: string;

  /** Day shown by the collapsed layout and holding the day header toggle. */
  @state() private activeDay?: number;
  @state() private activeEventKey = '';
  /** `focusDay` is the visible day index of the segment keyboard focus follows while picked up. */
  @state() private preview?: SchedulerPreview;
  @state() private pending: readonly SchedulerProposal[] = [];
  /** Remembering the tab stop already on screen needs no render, even when it was clamped. */
  private cursor?: SchedulerCursor;
  /** The all-day row shows every lane instead of collapsing extra lanes behind "+N more". */
  @state() private allDayExpanded = false;
  /** The allocation is below the collapse threshold, so the day headers act as toggles. */
  @state() private collapsed = false;

  private readonly announcements = new AnnouncementSinkController(this);
  private readonly foregrounds = new EventForegroundResolver(this);
  private readonly minuteTimer = new OwnedTimeout(this);
  private readonly focusCheck = new OwnedTimeout(this);
  /** The slot that held focus before the render, which can remove its cell or give it another day. */
  private focusedSlot?: { readonly cell: HTMLElement; readonly day?: string; readonly slot?: string };
  /** Its own focus move follows the render. */
  private navigating = false;
  private readonly initialScrollFrame = new OwnedFrame(this);
  private gesture?: SchedulerGesture;
  private readonly dragClickKey = nextId('scheduler-drag');
  private disarmDragClick?: () => void;
  /** The click that ends a drag selects nothing, here or in a listener above the scheduler. */
  private readonly dragClick = {
    capture: true,
    handleEvent: (event: Event): void => { consumeSuppressedClick(event, this.dragClickKey); },
  };
  /** Whether a render may read the browser's clock: never on the server, and after the first
   *  update of a server-rendered scheduler. */
  @state() private clockReady = false;
  /** The days a hydrating first render takes from the server markup instead of this browser's
   *  clock, which can already be on another day or in another zone. */
  private serverDays?: { readonly anchor: number; readonly today: number };
  private didInitialScroll = false;
  /** Last reported content width of the host, in px; 0 while hidden. */
  private allocatedWidth = 0;
  /** Last reported width of `.rem-probe` (1rem), in px; 0 until observed. */
  private allocatedRemPx = 0;
  private receivedAllocation = false;
  /** The probe is one root em wide, so a root font size change re-evaluates the rem threshold of a
   *  host whose own size did not change. */
  private readonly allocation = new AllocationObserverController(this, {
    extra: () => this.renderRoot?.querySelector('.rem-probe') ?? null,
    onInlineSize: (width, target) => {
      if (target === this) {
        this.allocatedWidth = width;
        this.receivedAllocation = true;
      } else if (width > 0) {
        this.allocatedRemPx = width;
      }
      this.applyAllocation();
    },
  });

  constructor() {
    super();
    new ThemeWatcher(this, () => { if (this.foregrounds.clear()) this.requestUpdate(); });
    // A focused event removed by new data hands focus to the events' tab stop, then the slot grid's.
    // Never to a neighbor in its old day column: a picked-up event moved to another day is
    // re-rendered there as the tab stop, and focusing a neighbor would drop the pick-up.
    repairControlFocusOnUpdate(this, () => [
      this.renderRoot.querySelector<HTMLElement>('[data-event-key][tabindex="0"]'),
      this.renderRoot.querySelector<HTMLElement>('[part~="slot"][tabindex="0"]'),
      this.renderRoot.querySelector<HTMLElement>('[part~="today-button"]'),
      this.renderRoot.querySelector<HTMLElement>('[part~="day-header"][data-active="true"]'),
    ], { siblings: false });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.foregrounds.clear()) this.requestUpdate();
    this.scheduleMinuteTick();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.minuteTimer.cancel();
    this.focusCheck.cancel();
    this.initialScrollFrame.cancel();
    this.allocatedRemPx = 0;
    this.receivedAllocation = false;
    this.disarmDragClick?.();
    this.disarmDragClick = undefined;
    this.endGesture();
    this.preview = undefined;
    // A request nobody answered before the element left the document is not shown again.
    this.pending = [];
  }

  /** Tracks the allocation for the collapsed layout's toggle semantics and a deferred initial
   *  scroll (a scheduler first rendered hidden has nothing to scroll yet). The visual collapse
   *  itself is a container query, so the first paint is already right. */
  private applyAllocation(): void {
    const width = this.allocatedWidth;
    const rem = this.allocatedRemPx || (parseFloat(this.ownerDocument.defaultView?.getComputedStyle(this.ownerDocument.documentElement).fontSize ?? '') || 16);
    const collapsed = width > 0 && width < 30 * rem;
    if (collapsed !== this.collapsed) this.collapsed = collapsed;
    if (!this.didInitialScroll && width > 0) {
      this.initialScrollFrame.cancel();
      this.scrollToBusinessHours();
    }
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.allocatedRemPx = 0;
    this.receivedAllocation = false;
    this.announcements.adopted();
  }

  /** Re-derives readable text colors of colored events from the live theme (after changing tokens inline). */
  refreshTheme(): void {
    this.foregrounds.clear();
    this.requestUpdate();
  }

  // ---- derived model -------------------------------------------------------------------------

  private get offset(): ZoneOffset {
    if (this.offsetMemo?.zone !== this.timeZone) this.offsetMemo = { zone: this.timeZone, read: zoneOffsetReader(this.timeZone) };
    return this.offsetMemo.read;
  }
  private offsetMemo?: { zone: string; read: ZoneOffset };

  private intlZoneMemo?: { zone: string; locale: string; resolved: string | undefined };
  /** The zone name for `Intl`, or undefined for the runtime's zone. */
  private get intlZone(): string | undefined {
    const zone = String(this.timeZone ?? '').trim();
    if (!zone) return undefined;
    const locale = this.effectiveLocale;
    if (this.intlZoneMemo?.zone === zone && this.intlZoneMemo.locale === locale) return this.intlZoneMemo.resolved;
    let resolved: string | undefined;
    try { dateTimeFormat(locale, { timeZone: zone }); resolved = zone; } catch { resolved = undefined; }
    this.intlZoneMemo = { zone, locale, resolved };
    return resolved;
  }

  private itemsMemo?: { events: readonly unknown[]; zone: string; items: SchedulerItem[] };
  private get items(): SchedulerItem[] {
    const events = this.events as readonly unknown[];
    if (this.itemsMemo?.events !== events || this.itemsMemo.zone !== this.timeZone) {
      this.itemsMemo = { events, zone: this.timeZone, items: projectSchedulerItems(Array.isArray(events) ? events : [], this.offset) };
    }
    return this.itemsMemo.items;
  }

  /** Minutes per keyboard-grid row: the slot, but never shorter than a quarter hour. */
  private get gridMinutes(): number { return Math.max(this.slotMinutes, MIN_GRID_MINUTES); }

  private get slotMinutes(): number {
    const requested = finiteNumber(Number(this.slotDuration), 30);
    return SLOT_MINUTES.reduce((best, slot) => Math.abs(slot - requested) < Math.abs(best - requested) ? slot : best, 30 as number);
  }

  /** Visible minutes `[start, end)` of each day. */
  private get range(): [number, number] {
    const start = finiteInteger(this.dayStartHour, 0, 0, 23);
    const end = finiteInteger(this.dayEndHour, 24, 1, 24);
    return end > start ? [start * 60, end * 60] : [0, 1440];
  }

  private today(): number { return this.serverDays?.today ?? wallDay(wallOf(Date.now(), this.offset)); }

  private get anchorDay(): number { return isoToDay(String(this.viewDate ?? '')) ?? this.serverDays?.anchor ?? this.today(); }

  /** Reads the days the server rendered; `undefined` when there is no server markup. */
  private readServerDays(): LyraScheduler['serverDays'] {
    const day = (selector: string): number => Number(this.shadowRoot?.querySelector<HTMLElement>(selector)?.dataset['day'] ?? NaN);
    const first = day('[part~="day-header"]');
    if (!Number.isFinite(first)) return undefined;
    // Today is absent when the shown range leaves it out; NaN then matches no visible day.
    const today = day('[part~="day-header-today"]');
    return { anchor: Number.isFinite(today) ? today : first, today };
  }

  /** Civil-day numbers of the visible days. */
  private visibleDays(anchor = this.anchorDay): number[] {
    if (this.view === 'day') return [anchor];
    const first = resolveFirstDayOfWeek(this.firstDayOfWeek, this.effectiveLocale);
    const start = anchor - ((dayOfWeek(anchor) - first + 7) % 7);
    const week = Array.from({ length: 7 }, (_, index) => start + index);
    if (this.view !== 'work-week') return week;
    const weekend = localeWeekend(this.effectiveLocale);
    return week.filter(day => !weekend.includes(dayOfWeek(day)));
  }

  private shownDay(days: readonly number[]): number {
    if (this.activeDay !== undefined && days.includes(this.activeDay)) return this.activeDay;
    const anchor = this.anchorDay;
    if (days.includes(anchor)) return anchor;
    const today = this.today();
    return days.includes(today) ? today : days[0]!;
  }

  private displayItemsMemo?: { items: readonly SchedulerItem[]; entries: { item: SchedulerItem; preview: boolean; pending: boolean }[] };
  /** Items with the pending and previewed proposals applied, plus proposed new events. */
  private displayItems(): { item: SchedulerItem; preview: boolean; pending: boolean }[] {
    const items = this.items;
    if (this.pending.length === 0 && !this.preview) {
      if (this.displayItemsMemo?.items !== items) {
        this.displayItemsMemo = {
          items,
          entries: buildSchedulerDisplayItems(items, this.pending, undefined, this.offset, ''),
        };
      }
      return this.displayItemsMemo.entries;
    }
    return buildSchedulerDisplayItems(items, this.pending, this.preview, this.offset, this.localize('schedulerNewEvent'));
  }

  private layoutMemo?: { key: readonly unknown[]; result: SchedulerLayoutResult; itemsByKey: Map<string, SchedulerItem> };
  /** The layout of `days`, recomputed only when its inputs change (render and key handlers share it). */
  private layout(days: readonly number[]): SchedulerLayoutResult {
    // A requested new event is titled with the localized default, which `.strings` or a catalog
    // registration can change without any other input changing.
    const key = [this.items, this.pending, this.preview, days.join(), ...this.range, this.slotMinutes, this.timeZone, this.effectiveLocale,
      this.localize('schedulerNewEvent')];
    const memo = this.layoutMemo;
    if (memo && memo.key.length === key.length && memo.key.every((value, index) => value === key[index])) return memo.result;
    const result = computeSchedulerLayout(this.displayItems(), days, this.range, this.slotMinutes, this.offset);
    const itemsByKey = new Map<string, SchedulerItem>();
    for (let i = 0; i < result.bars.length; i += 1) {
      const bar = result.bars[i]!;
      itemsByKey.set(bar.key, bar.item);
    }
    for (let i = 0; i < result.segments.length; i += 1) {
      const segment = result.segments[i]!;
      itemsByKey.set(segment.key, segment.item);
    }
    this.layoutMemo = { key, result, itemsByKey };
    return result;
  }

  // ---- formatting ----------------------------------------------------------------------------

  private dayFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    return dateTimeFormat(this.effectiveLocale, { ...options, timeZone: 'UTC' });
  }

  /** Spoken and visible time text of an item, e.g. "Tuesday, March 3, 9:00 – 9:30 AM". */
  private itemTime(item: SchedulerItem, withDate: boolean): string {
    return formatSchedulerItemTime(item, withDate, this.effectiveLocale, this.intlZone, this.slotMinutes, this.offset);
  }

  private minuteLabelsMemo?: { locale: string; format: Intl.DateTimeFormat; cache: Map<number, string> };
  private minuteLabel(minute: number): string {
    const locale = this.effectiveLocale;
    const format = this.dayFormat({ hour: 'numeric', minute: '2-digit' });
    let memo = this.minuteLabelsMemo;
    if (!memo || memo.locale !== locale || memo.format !== format) {
      memo = { locale, format, cache: new Map() };
      this.minuteLabelsMemo = memo;
    }
    let label = memo.cache.get(minute);
    if (label === undefined) {
      label = format.format(new Date(minute * MINUTE_MS));
      memo.cache.set(minute, label);
    }
    return label;
  }

  // ---- lifecycle -----------------------------------------------------------------------------

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (!this.hasUpdated && !isServer) {
      this.serverDays = this.readServerDays();
      this.seedFirstRenderState(() => {
        this.serverDays = undefined;
        this.clockReady = true;
      });
    }
    if (changed.has('events') || changed.has('view') || changed.has('viewDate') || changed.has('timeZone')) {
      if (this.pending.length) this.pending = [];
      if (!changed.has('events') && this.preview) this.cancelPreview(false);
      else if (changed.has('events')) this.rebindProposal();
    }
    if (changed.has('viewDate') || changed.has('view')) this.activeDay = undefined;
    if (changed.has('editable') && !this.editable) {
      this.cursor = undefined;
      // Also a press that is no drag yet: its release has no listener any more.
      if (this.preview || this.gesture) this.cancelPreview(false);
    }
    // Under the focus, a cursor moved into the shorter range stays there. Otherwise a range that
    // grows again brings back the slot the user chose.
    const cell = this.shadowRoot?.activeElement;
    const focused = isHtmlElement(cell) && cell.getAttribute('role') === 'gridcell' ? cell : undefined;
    this.focusedSlot = focused && { cell: focused, day: focused.dataset['day'], slot: focused.dataset['slot'] };
    if (this.cursor && focused) this.cursor = this.shownCursor();
  }

  /** Focus stays on its slot. Where that slot is no longer shown, it follows the slot cursor. */
  private keepSlotFocus(): void {
    const before = this.focusedSlot;
    this.focusedSlot = undefined;
    if (!before || this.navigating) return;
    const { cell, day, slot } = before;
    const inPlace = cell.isConnected && this.shadowRoot?.activeElement === cell;
    if (inPlace && cell.dataset['day'] === day && cell.dataset['slot'] === slot) return;
    const targets = [
      `[part~="slot"][data-day="${day}"][data-slot="${slot}"]`, '[part~="slot"][tabindex="0"]', '[data-event-key][tabindex="0"]',
      '[part~="today-button"]', '[part~="day-header"][data-active="true"]',
    ].map((selector) => this.renderRoot.querySelector<HTMLElement>(selector));
    if (inPlace) focusFirstAvailable(targets);
    else repairUnavailableControlFocus(cell, targets);
  }

  /** The slot cursor as the visible days and hours show it. */
  private shownCursor(): SchedulerCursor {
    const [rangeStart, rangeEnd] = this.range;
    const days = this.visibleDays();
    return this.slotCursor(days, this.shownDay(days), Math.ceil((rangeEnd - rangeStart) / this.gridMinutes));
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.keepSlotFocus();
    const limit = publicCollectionTruncation(this, 'events');
    const notice = limit ? this.limitText(limit.retained, limit.source) : '';
    this.announcements.transition('events-limit', notice ? 'limited' : 'ready', notice, 'polite');
    if (['withoutNowIndicator', 'view', 'viewDate', 'timeZone', 'firstDayOfWeek'].some(name => changed.has(name))) {
      this.scheduleMinuteTick();
    }
  }

  private currentItem(previous: SchedulerItem): SchedulerItem | undefined {
    return rebindSubject(this.items, previous);
  }

  /** New data during a drag or keyboard pick-up: follow the source or its unique caller ID and
   *  apply the change to its new placement, or abandon the gesture when the event is gone. */
  private rebindProposal(): void {
    const current = this.preview?.item ?? this.gesture?.item;
    if (!current) return;
    const fresh = this.currentItem(current);
    if (!fresh) {
      this.cancelPreview(true);
      return;
    }
    const { preview } = this;
    if (preview?.item) {
      const days = this.visibleDays();
      const rebased = rebaseSchedulerPreview(preview, this.proposalOf(preview.item, preview.kind),
        this.proposalOf(fresh, preview.kind), days, this.range, this.slotMinutes);
      if (!rebased) {
        this.cancelPreview(true);
        return;
      }
      if (rebased.focusDay !== preview.focusDay) this.activeDay = days[rebased.focusDay!];
      this.preview = rebased;
    }
    if (this.gesture?.item) this.gesture = { ...this.gesture, item: fresh };
    if (this.preview?.grabbed) this.focusEvent(fresh.key, this.preview.focusDay!);
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // The probe exists from here on.
    this.allocation.refresh();
    // Scroll to business hours after the first paintable update so initial interactions land on
    // the visible business window without forcing an extra host getBoundingClientRect/getComputedStyle.
    this.scheduleAfterUpdate(() => this.scrollToBusinessHours(), 'scheduler-scroll');
    // Fallback for platforms without a working ResizeObserver.
    this.initialScrollFrame.schedule(() => {
      if (!this.receivedAllocation) {
        this.allocatedWidth = this.getBoundingClientRect().width;
        this.applyAllocation();
      }
      this.scrollToBusinessHours();
    });
  }

  private scrollToBusinessHours(): void {
    if (this.didInitialScroll || isServer) return;
    const [rangeStart, rangeEnd] = this.range;
    const target = finiteInteger(this.businessHoursStart, 9, 0, 24) * 60;
    const fraction = Math.min(Math.max((target - rangeStart) / (rangeEnd - rangeStart), 0), 1);
    const body = this.renderRoot.querySelector<HTMLElement>('[part~="body"]');
    if (!body) return;
    if (fraction === 0) {
      this.didInitialScroll = true;
      return;
    }
    const scrollHeight = body.scrollHeight;
    if (scrollHeight <= body.clientHeight) return;
    this.didInitialScroll = true;
    // The hour label is centered on its line, so half of it stands above.
    const label = body.querySelector<HTMLElement>('[part="time-label"]')?.offsetHeight ?? 0;
    body.scrollTop = fraction * scrollHeight - label / 2;
  }

  /** Repaints the current-time line each minute, only while today is a visible day. */
  private scheduleMinuteTick(): void {
    this.minuteTimer.cancel();
    if (isServer || this.withoutNowIndicator || !this.isConnected || !this.visibleDays().includes(this.today())) return;
    const now = Date.now();
    this.minuteTimer.schedule(MINUTE_MS - (now % MINUTE_MS) + 50, () => {
      this.requestUpdate();
      this.scheduleMinuteTick();
    });
  }

  private limitText(count: number, total: number): string {
    const number = getNumberFormat(this.effectiveLocale);
    return this.localize('calendarInputLimit', undefined, { count: number.format(count), total: number.format(total) });
  }

  // ---- navigation ----------------------------------------------------------------------------

  private navigate(direction: -1 | 1 | 0): void {
    const step = this.view === 'day' ? 1 : 7;
    const next = direction === 0 ? this.today() : this.anchorDay + direction * step;
    const iso = dayToIso(next);
    if (!iso) return;
    const keepFocus = captureFocusContinuity(this);
    this.viewDate = iso;
    this.navigating = true;
    const days = this.visibleDays(next);
    const first = days[0]!;
    const afterLast = days[days.length - 1]! + 1;
    const { offset } = this;
    this.emit('lr-range-change', {
      viewDate: iso,
      start: new Date(wallToInstant(first * DAY_MS, offset)),
      end: new Date(wallToInstant(afterLast * DAY_MS, offset)),
      startDay: dayToIso(first),
      endDay: dayToIso(afterLast),
    });
    this.announcements.announcePolite(this.rangeTitle(days));
    this.scheduleAfterUpdate(() => {
      this.navigating = false;
      if (!keepFocus()) return;
      const target = this.renderRoot.querySelector<HTMLElement>('[data-event-key][tabindex="0"]') ??
        this.renderRoot.querySelector<HTMLElement>('[part~="slot"][tabindex="0"]') ??
        this.renderRoot.querySelector<HTMLElement>('[part~="day-header"][data-active="true"]');
      target?.focus();
    }, 'scheduler-navigate');
  }

  private rangeTitle(days: readonly number[]): string {
    return formatSchedulerRangeTitle(days, this.effectiveLocale);
  }

  private selectDay(day: number): void {
    this.activeDay = day;
    // The slot grid's tab stop follows the shown day (the collapsed layout shows only that day),
    // moving off a slot that day skipped for daylight saving.
    if (this.cursor) {
      const [rangeStart, rangeEnd] = this.range;
      const slot = this.nearestOpenRow(day, this.cursor.slot, Math.ceil((rangeEnd - rangeStart) / this.gridMinutes));
      this.moveCursor(slot === this.cursor.slot ? { ...this.cursor, day } : { day, slot, anchor: slot });
    }
    this.emit('lr-date-select', { date: dayToIso(day) });
  }

  // ---- requests ------------------------------------------------------------------------------

  /** Emits the cancelable request for a proposal; unless prevented, keeps it drawn as pending. */
  private requestChange(proposal: SchedulerProposal): void {
    const offset = this.offset;
    const toDate = (value: number, allDay: boolean) => new Date(allDay ? wallToInstant(value * DAY_MS, offset) : wallToInstant(value, offset));
    const start = toDate(proposal.start, proposal.allDay);
    const civilEnd = toDate(proposal.end, proposal.allDay);
    // A timed slot must advance across a skipped hour. An all-day interval ends at local midnight.
    const end = proposal.allDay ? civilEnd : new Date(Math.max(civilEnd.getTime(), start.getTime() + this.slotMinutes * MINUTE_MS));
    // Proposals may start from a pending placement; the detail reports the host's own current
    // record, and a proposal whose event has left the data is abandoned instead of requested.
    const item = proposal.item ? this.currentItem(proposal.item) : undefined;
    if (proposal.item && !item) {
      this.cancelPreview(true);
      return;
    }
    const days = proposal.allDay ? { startDay: dayToIso(proposal.start), endDay: dayToIso(proposal.end) } : {};
    const commit = () => {
      this.pending = [...this.pending.filter(entry => !item || entry.item?.source !== item.source), proposal];
      const time = this.itemTime({ ...(item ?? ({} as SchedulerItem)), allDay: proposal.allDay, start: proposal.allDay ? proposal.start : start.getTime(), end: proposal.allDay ? proposal.end : end.getTime() }, true);
      this.announcements.announcePolite(proposal.kind === 'create'
        ? this.localize('schedulerCreated', undefined, { time })
        : this.localize(proposal.kind === 'move' ? 'schedulerMoved' : 'schedulerResized', undefined, { title: item!.title, time }));
    };
    const vetoed = () => this.announcements.announcePolite(this.localize('schedulerCancelled'));
    if (proposal.kind === 'create' || !item) {
      requestProposal({
        host: this, commit, vetoed,
        detail: Object.freeze({ start, end, allDay: proposal.allDay, ...days }),
        emit: (detail, init: { cancelable: true }) => this.emit('lr-event-create-request', detail, init),
      });
    } else {
      const previousStart = new Date(item.allDay ? wallToInstant(item.start * DAY_MS, offset) : item.start);
      const previousEnd = new Date(item.allDay ? wallToInstant(item.end * DAY_MS, offset) : Math.max(item.end, item.start));
      const detail = Object.freeze({ event: item.source, start, end, allDay: proposal.allDay, previousStart, previousEnd, ...days });
      if (proposal.kind === 'move') requestProposal({ host: this, commit, vetoed, detail, emit: (value, init: { cancelable: true }) => this.emit('lr-event-move-request', value, init) });
      else requestProposal({ host: this, commit, vetoed, detail, emit: (value, init: { cancelable: true }) => this.emit('lr-event-resize-request', value, init) });
    }
    this.preview = undefined;
  }

  private cancelPreview(announce: boolean): void {
    this.preview = undefined;
    this.endGesture();
    if (announce) this.announcements.announcePolite(this.localize('schedulerCancelled'));
  }

  private timedDayIndexes(start: number, end: number, days: readonly number[]): number[] {
    return schedulerTimedDayIndexes(start, end, days, this.range, this.slotMinutes);
  }

  private proposalOf(item: SchedulerItem, kind: SchedulerChangeKind): SchedulerProposal {
    return proposalOfSchedulerItem(item, kind, this.offset, this.slotMinutes);
  }

  // ---- keyboard: events ----------------------------------------------------------------------

  private orderedKeys(segments: readonly SchedulerSegment[], bars: readonly SchedulerBar[]): SchedulerOrderEntry[] {
    return orderedSchedulerKeys(segments, bars, this.allDayExpanded);
  }

  private eventTabStop(order: readonly SchedulerOrderEntry[], shownIndex: number): SchedulerOrderEntry | undefined {
    return resolveSchedulerEventTabStop(order, shownIndex, this.activeEventKey);
  }

  private focusEvent(key: string, dayIndex: number): void {
    const keepFocus = captureFocusContinuity(this);
    this.activeEventKey = key;
    this.scheduleAfterUpdate(() => {
      if (!keepFocus()) return;
      const selector = `[data-event-key="${CSS.escape(key)}"]`;
      const target = this.renderRoot.querySelector<HTMLElement>(`${selector}[data-day-index="${dayIndex}"]`) ??
        this.renderRoot.querySelector<HTMLElement>(selector);
      target?.focus();
    }, 'scheduler-event-focus');
  }

  private onEventKeyDown(event: KeyboardEvent, item: SchedulerItem, dayIndex: number): void {
    if (shouldIgnoreNavigationKey(event)) return;
    if (this.preview?.grabbed && this.preview.item?.source === item.source) {
      this.onGrabbedKeyDown(event, item);
      return;
    }
    const days = this.visibleDays();
    const { segments, bars } = this.layout(days);
    const order = this.orderedKeys(segments, bars);
    const index = order.findIndex(entry => entry.key === item.key && entry.dayIndex === dayIndex);
    const rtl = this.effectiveDirection === 'rtl';
    let target: SchedulerOrderEntry | undefined;
    switch (event.key) {
      case 'ArrowDown': target = order[index + 1]; break;
      case 'ArrowUp': target = index > 0 ? order[index - 1] : undefined; break;
      case 'Home': target = order[0]; break;
      case 'End': target = order[order.length - 1]; break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        const step = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
        const minute = order[index]?.minute ?? 0;
        for (let day = dayIndex + step; day >= 0 && day < days.length && !target; day += step) {
          const candidates = order.filter(entry => entry.dayIndex === day);
          target = candidates.sort((a, b) => Math.abs(a.minute - minute) - Math.abs(b.minute - minute))[0];
        }
        break;
      }
      case 'PageUp':
      case 'PageDown':
        event.preventDefault();
        this.navigate(event.key === 'PageUp' ? -1 : 1);
        return;
      case ' ':
        // A requested new event is not a caller record yet: there is nothing to move.
        if (!this.editable || item.key.startsWith('new:')) return;
        event.preventDefault();
        if (isRepeatedActivationKey(event)) return;
        {
          const placement = this.proposalOf(item, 'move');
          this.preview = { ...placement, grabbed: true, origin: { start: placement.start, end: placement.end }, focusDay: dayIndex };
        }
        this.announcements.announcePolite(this.localize('schedulerPickedUp', undefined, { title: item.title }));
        this.focusEvent(item.key, dayIndex);
        return;
      default: return;
    }
    event.preventDefault();
    if (!target) return;
    const shownIndex = days.indexOf(this.shownDay(days));
    if (target.dayIndex > shownIndex || target.lastIndex < shownIndex) this.activeDay = days[target.dayIndex];
    this.focusEvent(target.key, target.dayIndex);
  }

  private onGrabbedKeyDown(event: KeyboardEvent, item: SchedulerItem): void {
    const preview = this.preview!;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelPreview(true);
      this.focusEvent(item.key, preview.focusDay!);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (isRepeatedActivationKey(event)) return;
      const origin = preview.origin!;
      if (origin.start === preview.start && origin.end === preview.end) {
        this.cancelPreview(false);
      } else {
        this.requestChange({ ...preview, kind: origin.start === preview.start ? 'resize' : 'move' });
      }
      this.focusEvent(item.key, preview.focusDay!);
      return;
    }
    const rtl = this.effectiveDirection === 'rtl';
    const slot = this.slotMinutes * MINUTE_MS;
    const days = this.visibleDays();
    let { start, end } = preview;
    let focusDay = preview.focusDay!;
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowDown': {
        if (preview.allDay) { event.preventDefault(); return; }
        const delta = event.key === 'ArrowUp' ? -slot : slot;
        if (event.shiftKey) end = Math.max(end + delta, start + slot);
        else { start += delta; end += delta; }
        // The held event must stay drawn: a step past the visible hours or days would unmount the
        // focused segment and drop the pick-up, so the boundary holds it in place instead.
        const shownOn = this.timedDayIndexes(start, end, days);
        if (!shownOn.length) { event.preventDefault(); return; }
        // Focus follows the moved event onto another day (across midnight), which the collapsed
        // layout then shows.
        if (!shownOn.includes(focusDay)) {
          const startDay = days.indexOf(wallDay(start));
          focusDay = shownOn.includes(startDay) ? startDay : shownOn[0]!;
          this.activeDay = days[focusDay];
        }
        break;
      }
      case 'ArrowLeft':
      case 'ArrowRight': {
        const step = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
        const current = preview.allDay ? start : wallDay(start);
        // The start may lie outside the visible days, so take the nearest visible day in that direction.
        const next = step > 0 ? days.find(day => day > current) : days.filter(day => day < current).at(-1);
        if (next === undefined) { event.preventDefault(); return; }
        const delta = next - current;
        if (preview.allDay) { start += delta; end += delta; }
        else { start += delta * DAY_MS; end += delta * DAY_MS; }
        // Focus follows the moved segment's day.
        focusDay = days.indexOf((days[focusDay] ?? current) + delta);
        if (focusDay === -1) focusDay = days.indexOf(next);
        this.activeDay = next;
        break;
      }
      default: return;
    }
    event.preventDefault();
    this.preview = { ...preview, start, end, focusDay };
    const offset = this.offset;
    const shown: SchedulerItem = { ...item, allDay: preview.allDay, start: preview.allDay ? start : wallToInstant(start, offset), end: preview.allDay ? end : wallToInstant(end, offset) };
    this.announcements.announcePolite(this.itemTime(shown, true));
    this.focusEvent(item.key, focusDay);
  }

  private onEventClick(item: SchedulerItem): void {
    if (this.preview?.grabbed) return;
    if (item.key.startsWith('new:')) return;
    this.emit('lr-event-select', { event: item.source });
  }

  /** With `editable`, Space picks up and drops; cancelling its keyup keeps the button's own Space
   *  activation (which browsers fire from keyup) from also selecting the event. */
  private onEventKeyUp(event: KeyboardEvent): void {
    if (event.key === ' ' && this.editable && !shouldIgnoreNavigationKey(event)) event.preventDefault();
  }

  private readonly onDelegatedEvent = (event: Event): void => {
    const target = event.target;
    if (!isElementNode(target)) return;
    const button = target.closest<HTMLElement>('[data-event-key]');
    const key = button?.dataset['eventKey'];
    if (!button || !key) return;
    if (event.type === 'focusin') {
      if (button.tabIndex !== 0 && key !== this.activeEventKey) this.activeEventKey = key;
      return;
    }
    if (event.type === 'focusout') { this.onEventFocusOut(); return; }
    const item = this.layoutMemo?.itemsByKey.get(key);
    if (!item) return;
    if (event.type === 'click') this.onEventClick(item);
    else if (event.type === 'keydown') this.onEventKeyDown(event as KeyboardEvent, item, Number(button.dataset['dayIndex'] ?? 0));
    else if (event.type === 'keyup') this.onEventKeyUp(event as KeyboardEvent);
  };

  private moveCursor(next: SchedulerCursor): void {
    const previous = this.cursor;
    this.cursor = next;
    this.requestUpdate('cursor', previous);
  }

  private readonly onDelegatedSlotFocusIn = (event: FocusEvent): void => {
    const target = event.target;
    if (!isElementNode(target) || target.getAttribute('role') !== 'gridcell' || target.getAttribute('aria-disabled') === 'true') return;
    const day = Number((target as HTMLElement).dataset['day']);
    const slot = Number((target as HTMLElement).dataset['slot']);
    if (!Number.isInteger(day) || !Number.isInteger(slot)) return;
    const cursor = this.shownCursor();
    if (cursor.day !== day || cursor.slot !== slot) this.moveCursor({ day, slot, anchor: slot });
    else if (this.cursor) this.cursor = cursor;
  };

  private onEventFocusOut(): void {
    if (!this.preview?.grabbed) return;
    this.focusCheck.schedule(0, () => {
      const active = this.shadowRoot?.activeElement as HTMLElement | null | undefined;
      if (this.preview?.grabbed && active?.dataset['eventKey'] !== this.preview.item?.key) this.cancelPreview(true);
    });
  }

  // ---- keyboard: slot grid -------------------------------------------------------------------

  private gapRows(day: number, rows: number): ReadonlySet<number> {
    return schedulerGapRows(day, rows, this.range[0], this.gridMinutes, this.offset);
  }

  private nearestOpenRow(day: number, row: number, rows: number): number {
    return nearestOpenSchedulerRow(day, row, rows, this.range[0], this.gridMinutes, this.offset);
  }

  private slotCursor(days: readonly number[], shown: number, rows: number): SchedulerCursor {
    // The collapsed layout shows one day only, so the tab stop is on it.
    const cursor = this.cursor && this.collapsed && this.cursor.day !== shown ? { ...this.cursor, day: shown } : this.cursor;
    return resolveSchedulerSlotCursor(cursor, days, shown, rows, this.range[0], this.gridMinutes, this.offset);
  }

  private onSlotKeyDown(event: KeyboardEvent, days: readonly number[]): void {
    if (shouldIgnoreNavigationKey(event)) return;
    const [rangeStart, rangeEnd] = this.range;
    const grid = this.gridMinutes;
    const rows = Math.ceil((rangeEnd - rangeStart) / grid);
    const cursor = this.slotCursor(days, this.shownDay(days), rows);
    // A skipped slot can hold focus without becoming the cursor; keys still act from that cell.
    const cell = (event.target as Partial<HTMLElement> | null)?.dataset;
    const focusedDay = Number(cell?.['day'] ?? cursor.day);
    const focusedSlot = Number(cell?.['slot'] ?? cursor.slot);
    const current = focusedDay === cursor.day && focusedSlot === cursor.slot
      ? cursor
      : { day: focusedDay, slot: focusedSlot, anchor: focusedSlot };
    const rtl = this.effectiveDirection === 'rtl';
    let { day, slot, anchor } = current;
    /** The nearest available row from `from` in direction `step`, or `fallback` when none. */
    const available = (target: number, from: number, step: number, fallback: number) => {
      const gaps = this.gapRows(day, rows);
      for (let row = from; row >= 0 && row < rows; row += step) if (!gaps.has(row)) return row;
      return gaps.has(target) ? fallback : target;
    };
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowDown': {
        const step = event.key === 'ArrowUp' ? -1 : 1;
        slot = available(slot, Math.min(Math.max(slot + step, 0), rows - 1), step, slot);
        if (!event.shiftKey) anchor = slot;
        break;
      }
      case 'ArrowLeft':
      case 'ArrowRight': {
        const step = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
        const next = days[days.indexOf(day) + step];
        if (next !== undefined) day = next;
        slot = this.nearestOpenRow(day, slot, rows);
        anchor = slot;
        break;
      }
      case 'Home': day = days[0]!; slot = this.nearestOpenRow(day, slot, rows); anchor = slot; break;
      case 'End': day = days[days.length - 1]!; slot = this.nearestOpenRow(day, slot, rows); anchor = slot; break;
      case 'Escape':
        // Escape belongs to the page unless there is a selection to collapse.
        if (anchor === slot) return;
        anchor = slot;
        break;
      case 'PageUp':
      case 'PageDown':
        event.preventDefault();
        this.navigate(event.key === 'PageUp' ? -1 : 1);
        return;
      case 'Enter':
      case ' ': {
        event.preventDefault();
        if (isRepeatedActivationKey(event)) return;
        if (this.gapRows(day, rows).has(slot)) return;
        const from = Math.min(anchor, slot);
        const to = Math.max(anchor, slot) + 1;
        const base = day * DAY_MS;
        this.requestChange({
          kind: 'create', allDay: false,
          start: base + (rangeStart + from * grid) * MINUTE_MS,
          end: base + Math.min(rangeStart + to * grid, rangeEnd) * MINUTE_MS,
        });
        return;
      }
      default: return;
    }
    event.preventDefault();
    const keepFocus = captureFocusContinuity(this);
    this.moveCursor({ day, slot, anchor });
    this.activeDay = day;
    this.scheduleAfterUpdate(() => {
      if (keepFocus()) this.renderRoot.querySelector<HTMLElement>(`[part~="slot"][data-day="${day}"][data-slot="${slot}"]`)?.focus();
    }, 'scheduler-slot-focus');
  }

  // ---- pointer -------------------------------------------------------------------------------

  private columnRects(): SchedulerColumnRect[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>('[part~="day-column"]')]
      .map(column => ({ column, rect: column.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 0)
      .map(({ column, rect }) => ({ day: Number(column.dataset['day']), left: rect.left, right: rect.right, top: rect.top, height: rect.height }));
  }

  private pointAt(columns: readonly SchedulerColumnRect[], x: number, y: number): { day: number; minute: number } {
    return schedulerPointAt(columns, x, y, this.range);
  }

  private onPointerDown(event: PointerEvent): void {
    if (!this.editable || event.button !== 0 || this.gesture || this.preview?.grabbed) return;
    const path = event.composedPath();
    let kind: SchedulerChangeKind = 'create';
    let key: string | undefined;
    let dayElement: HTMLElement | undefined;
    for (const node of path) {
      if (node === event.currentTarget) break;
      if (!isElementNode(node) || !('dataset' in node)) continue;
      const element = node as HTMLElement;
      if (element.dataset['resize'] !== undefined && !key) kind = 'resize';
      if (element.dataset['eventKey'] !== undefined && !key) { key = element.dataset['eventKey']; if (kind !== 'resize') kind = 'move'; }
      if (element.dataset['day'] !== undefined && !dayElement) dayElement = element;
    }
    if (!dayElement && !key) return;
    // A touch press on an event scrolls the grid instead of dragging it; tap still selects.
    if (key && event.pointerType === 'touch') return;
    const item = key ? this.displayItems().find(entry => entry.item.key === key)?.item : undefined;
    if (key && (!item || key.startsWith('new:'))) return;
    const columns = this.columnRects();
    if (!columns.length) return;
    const { day, minute } = this.pointAt(columns, event.clientX, event.clientY);
    const target = event.currentTarget as HTMLElement;
    this.gesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, target, kind, item, day, minute, moved: false };
    // Capture is an optimization; without it, window-edge drags may end early. On an event it waits
    // for the drag threshold: a captured press sends its click to the grid, never to the event.
    if (kind === 'create') {
      trySetPointerCapture(target, event.pointerId);
      event.preventDefault();
      this.updateCreatePreview(this.gesture, minute);
    }
  }

  private updateCreatePreview(gesture: SchedulerGesture, minute: number): void {
    const { start, end } = schedulerCreateSpan(gesture.day, gesture.minute, minute, this.slotMinutes, this.range);
    if (this.preview?.start !== start || this.preview.end !== end) this.preview = { kind: 'create', allDay: false, start, end };
  }

  private onPointerMove(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (!gesture.moved && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < DRAG_THRESHOLD) return;
    if (!gesture.moved) {
      gesture.moved = true;
      if (gesture.kind !== 'create') trySetPointerCapture(gesture.target, gesture.pointerId);
    }
    this.updateDrag(gesture, event);
  }

  /** A press that leaves before the threshold keeps its drag, so its release is never missed. */
  private onPointerLeave(event: PointerEvent): void {
    const gesture = this.gesture;
    if (gesture?.pointerId === event.pointerId && gesture.target === event.currentTarget) trySetPointerCapture(gesture.target, gesture.pointerId);
  }

  private updateDrag(gesture: SchedulerGesture, event: PointerEvent): void {
    const columns = this.columnRects();
    if (!columns.length) return;
    const point = this.pointAt(columns, event.clientX, event.clientY);
    if (gesture.kind === 'create') { this.updateCreatePreview(gesture, point.minute); return; }
    const item = gesture.item!;
    const original = this.proposalOf(item, gesture.kind);
    const slot = this.slotMinutes * MINUTE_MS;
    let { start, end } = original;
    if (item.allDay) {
      const delta = point.day - gesture.day;
      start += delta; end += delta;
    } else if (gesture.kind === 'move') {
      const pressed = gesture.day * DAY_MS + gesture.minute * MINUTE_MS;
      const now = point.day * DAY_MS + point.minute * MINUTE_MS;
      const delta = Math.round((now - pressed) / slot) * slot;
      start += delta; end += delta;
    } else {
      const wall = point.day * DAY_MS + Math.round(point.minute / this.slotMinutes) * slot;
      end = Math.max(wall, start + slot);
    }
    if (this.preview?.start !== start || this.preview.end !== end) this.preview = { ...original, start, end };
  }

  private endGesture(): void {
    const gesture = this.gesture;
    // Cleared first: releasing dispatches lostpointercapture, which would cancel a live gesture.
    this.gesture = undefined;
    if (gesture) releasePointer(gesture.target, gesture.pointerId);
  }

  private onPointerUp(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (gesture.moved) this.updateDrag(gesture, event);
    this.endGesture();
    const preview = this.preview;
    if (gesture.kind !== 'create' && !gesture.moved) { this.preview = undefined; return; }
    const view = this.ownerDocument.defaultView;
    if (gesture.moved && view) this.disarmDragClick = armClickSuppression(view, this.dragClickKey);
    if (!preview) return;
    if (gesture.item) {
      const original = this.proposalOf(gesture.item, gesture.kind);
      if (original.start === preview.start && original.end === preview.end) { this.preview = undefined; return; }
    }
    this.requestChange(preview);
  }

  private onPointerCancel(event: PointerEvent): void {
    if (!this.gesture || event.pointerId !== this.gesture.pointerId) return;
    this.cancelPreview(false);
  }

  private onHostKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.gesture && !shouldIgnoreNavigationKey(event)) {
      event.preventDefault();
      this.cancelPreview(true);
    }
  }

  private readonly onNavigatePrevious = (): void => { this.navigate(-1); };
  private readonly onNavigateToday = (): void => { this.navigate(0); };
  private readonly onNavigateNext = (): void => { this.navigate(1); };

  private readonly onDayHeadersClick = (event: MouseEvent): void => {
    const target = event.target;
    const button = isElementNode(target) ? target.closest<HTMLElement>('[part~="day-header"]') : null;
    if (!button) return;
    const day = Number(button.dataset['day']);
    if (Number.isInteger(day)) this.selectDay(day);
  };

  private readonly onAllDayLimitClick = (): void => {
    this.allDayExpanded = !this.allDayExpanded;
  };

  // ---- render --------------------------------------------------------------------------------

  private renderHeader(days: readonly number[]): TemplateResult | typeof nothing {
    if (this.withoutHeader) return nothing;
    const day = this.view === 'day';
    return html`<header part="header">${this.withoutNavigation ? nothing : html`<div part="navigation"><button part="nav previous-button" type="button" aria-label=${this.localize(day ? 'schedulerPreviousDay' : 'schedulerPreviousWeek')} @click=${this.onNavigatePrevious}><span part="nav-glyph" aria-hidden="true">‹</span></button><button part="nav today-button" type="button" @click=${this.onNavigateToday}>${this.localize('schedulerToday')}</button><button part="nav next-button" type="button" aria-label=${this.localize(day ? 'schedulerNextDay' : 'schedulerNextWeek')} @click=${this.onNavigateNext}><span part="nav-glyph" aria-hidden="true">›</span></button></div>`}<span part="title">${this.rangeTitle(days)}</span></header>`;
  }

  private eventStyle(item: SchedulerItem, style: Record<string, string | undefined>): Record<string, string | undefined> {
    if (!item.color && !item.textColor) return style;
    const background = item.color ? sanitizeCssColor(item.color) : undefined;
    const explicit = item.textColor ? sanitizeCssColor(item.textColor) : undefined;
    const foreground = explicit ?? (background && !isServer ? this.foregrounds.resolve(background) : undefined);
    if (background !== undefined) style['--_lr-scheduler-event-fill'] = background;
    if (foreground !== undefined) style['--_lr-scheduler-event-ink'] = foreground;
    return style;
  }

  /** Title and time are the visible name; the day joins it for assistive technology. */
  private renderEventContent(item: SchedulerItem, time: string, day: string, resizable: boolean): TemplateResult {
    return html`<span part="event-title">${bdi(item.title)}</span> <span part="event-time">${time}</span> <span class="sr-only">${day}</span>${resizable
      ? html`<span part="event-resize-handle" data-resize aria-hidden="true"></span>` : nothing}`;
  }

  /** Everything the editable slot grid renders from. The grid re-renders only when this changes,
   *  so event focus and drags do not revisit hundreds of cells. */
  private slotGridKey(days: readonly number[], shown: number, cursor: { day: number; slot: number; anchor: number }, grid: number): string {
    return [days.join(), shown, cursor.day, cursor.slot, cursor.anchor, grid, ...this.range, this.slotMinutes, this.effectiveLocale, this.timeZone,
      this.localize('schedulerSlotsLabel')].join('|');
  }

  private renderSlotGrid(days: readonly number[], shown: number, cursor: { day: number; slot: number; anchor: number }, grid: number): TemplateResult {
    const [rangeStart, rangeEnd] = this.range;
    const rows = Math.ceil((rangeEnd - rangeStart) / grid);
    const fullDay = this.dayFormat({ weekday: 'long', month: 'long', day: 'numeric' });
    const labels = Array.from({ length: rows }, (_, index) => this.minuteLabel(rangeStart + index * grid));
    const gaps = new Map(days.map(day => [day, this.gapRows(day, rows)]));
    return html`<div part="slots" role="grid" aria-label=${this.localize('schedulerSlotsLabel')} aria-multiselectable="true" style=${styleMap({ '--_lr-scheduler-grid-rows-per-slot': String(grid / this.slotMinutes) })} @keydown=${(event: KeyboardEvent) => this.onSlotKeyDown(event, days)} @focusin=${this.onDelegatedSlotFocusIn}><div role="row" class="sr-only">${days.map(day => html`<span role="columnheader">${fullDay.format(dayToUtcDate(day))}</span>`)}</div>${labels.map((time, index) => html`<div role="row"><span role="rowheader" class="sr-only">${time}</span>${days.map(day => {
          const gap = gaps.get(day)!.has(index);
          const selected = !gap && day === cursor.day && index >= Math.min(cursor.anchor, cursor.slot) && index <= Math.max(cursor.anchor, cursor.slot);
          // hit-area-exempt: a slot is one cell of the time scale; pointer gestures read the whole column.
          return html`<div role="gridcell" part=${selected ? 'slot slot-selected' : 'slot'} data-day=${day} data-slot=${index} data-active=${String(day === shown)} aria-selected=${String(selected)} aria-disabled=${gap ? 'true' : nothing} tabindex=${day === cursor.day && index === cursor.slot ? '0' : '-1'}></div>`;
        })}</div>`)}</div>`;
  }

  override render(): TemplateResult {
    // hostAriaLabel() reads a non-blank accessibleLabel; an explicit empty one is kept, a
    // whitespace-only one localizes.
    const label = hostAriaLabel(this) ?? (this.accessibleLabel === '' ? '' : this.localize('schedulerLabel'));
    const days = this.visibleDays();
    const shown = this.shownDay(days);
    const today = this.today();
    const [rangeStart, rangeEnd] = this.range;
    const slot = this.slotMinutes;
    const slotCount = Math.ceil((rangeEnd - rangeStart) / slot);
    const { segments, bars, hidden, total } = this.layout(days);
    const order = this.orderedKeys(segments, bars);
    const tabStop = this.eventTabStop(order, days.indexOf(shown));
    const limit = publicCollectionTruncation(this, 'events');
    const notices = [
      limit ? this.limitText(limit.retained, limit.source) : '',
      hidden ? this.limitText(total - hidden, total) : '',
    ].filter(Boolean);
    const weekday = this.dayFormat({ weekday: 'short' });
    const dayNumber = this.dayFormat({ day: 'numeric' });
    const fullDay = this.dayFormat({ weekday: 'long', month: 'long', day: 'numeric' });
    const dayDates = days.map(day => dayToUtcDate(day));
    const fullDayLabels = dayDates.map(date => fullDay.format(date));
    const multi = days.length > 1;
    const columnStyle = { '--_lr-scheduler-days': String(days.length), '--_lr-scheduler-slots': String(slotCount), '--_lr-scheduler-slots-per-hour': String(60 / slot) };
    let laneCount = 0;
    const overflow = new Array<number>(days.length).fill(0);
    const shownBars: SchedulerBar[] = [];
    for (let i = 0; i < bars.length; i += 1) {
      const bar = bars[i]!;
      if (bar.lane + 1 > laneCount) laneCount = bar.lane + 1;
      if (bar.lane >= MAX_ALL_DAY_LANES) {
        for (let d = bar.first; d <= bar.last; d += 1) overflow[d]! += 1;
      }
      if (this.allDayExpanded || bar.lane < MAX_ALL_DAY_LANES) shownBars.push(bar);
    }
    const visibleLanes = this.allDayExpanded ? laneCount : Math.min(MAX_ALL_DAY_LANES, laneCount);
    const segmentsByDayIndex = segmentsByDay(segments);
    const business: [number, number] = [finiteInteger(this.businessHoursStart, 9, 0, 24) * 60, finiteInteger(this.businessHoursEnd, 17, 0, 24) * 60];
    const toFraction = (minute: number) => (Math.min(Math.max(minute, rangeStart), rangeEnd) - rangeStart) / slot;
    const offHours = business[1] > business[0]
      ? ([[rangeStart, business[0]], [business[1], rangeEnd]] as const).filter(([from, to]) => to > from)
      : [];
    const nowMinute = this.clockReady ? (wallOf(Date.now(), this.offset) - today * DAY_MS) / MINUTE_MS : NaN;
    const showNow = !this.withoutNowIndicator && days.includes(today) && nowMinute >= rangeStart && nowMinute < rangeEnd;
    const grid = this.gridMinutes;
    const cursor = this.editable ? this.slotCursor(days, shown, Math.ceil((rangeEnd - rangeStart) / grid)) : undefined;
    const isTabStop = (key: string, dayIndex: number) => tabStop?.key === key && tabStop.dayIndex === dayIndex;
    const hours = Array.from({ length: Math.ceil((rangeEnd - rangeStart) / 60) }, (_, index) => rangeStart + index * 60);

    const hasAllDayOverflow = overflow.some(count => count > 0);
    const allDayInteractive = shownBars.length > 0 || this.editable;
    const allDayEventsActive = shownBars.length > 0;
    const hasTimedSegments = segments.length > 0;
    return html`<section part="base" aria-label=${label} style=${styleMap(columnStyle)} data-collapsible=${String(multi)} @keydown=${this.onHostKeyDown} @click=${this.dragClick}><span class="rem-probe" aria-hidden="true"></span>${notices.length ? notices.map(text => html`<p part="limit">${text}</p>`) : nothing}${this.renderHeader(days)}<div part="day-headers" @click=${this.onDayHeadersClick}><span part="corner" aria-hidden="true"></span>${days.map((day, dayIndex) => {
          const parts = day === today
            ? (day === shown && multi ? 'day-header day-header-today day-header-active' : 'day-header day-header-today')
            : (day === shown && multi ? 'day-header day-header-active' : 'day-header');
          const date = dayDates[dayIndex]!;
          return html`<button type="button" part=${parts} data-day=${day} data-active=${String(day === shown)} aria-current=${day === today ? 'date' : nothing} aria-pressed=${multi && this.collapsed ? String(day === shown) : nothing}><span part="day-header-weekday">${weekday.format(date)}</span><span part="day-header-date">${dayNumber.format(date)}</span><span class="sr-only">${fullDayLabels[dayIndex]!}</span></button>`;
        })}</div><div part="all-day-row"><span part="all-day-label">${this.localize('schedulerAllDay')}</span><div part="all-day" style=${styleMap({ '--_lr-scheduler-lanes': String(Math.max(visibleLanes, 1)) })} @pointerdown=${allDayInteractive ? this.onPointerDown : nothing} @pointermove=${allDayInteractive ? this.onPointerMove : nothing} @pointerup=${allDayInteractive ? this.onPointerUp : nothing} @pointerleave=${allDayInteractive ? this.onPointerLeave : nothing} @pointercancel=${allDayInteractive ? this.onPointerCancel : nothing} @lostpointercapture=${allDayInteractive ? this.onPointerCancel : nothing} @click=${allDayEventsActive ? this.onDelegatedEvent : nothing} @keydown=${allDayEventsActive ? this.onDelegatedEvent : nothing} @keyup=${allDayEventsActive ? this.onDelegatedEvent : nothing} @focusin=${allDayEventsActive ? this.onDelegatedEvent : nothing} @focusout=${allDayEventsActive ? this.onDelegatedEvent : nothing}>${shownBars.length === 0 ? nothing : repeat(shownBars, bar => `${bar.key}`, bar => {
            const time = this.itemTime(bar.item, false);
            const covers = shown >= days[bar.first]! && shown <= days[bar.last]!;
            // hit-area-exempt: an all-day bar spans its days' columns at the row's text height; the whole bar is the target.
            return html`<button type="button" part=${bar.preview ? 'all-day-event event-preview' : bar.pending ? 'all-day-event event-pending' : 'all-day-event'} data-event-key=${bar.key} data-day-index=${bar.first} data-covers-active=${String(covers)} data-preview=${String(bar.preview)} data-pending=${String(bar.pending)} tabindex=${isTabStop(bar.key, bar.first) ? '0' : '-1'} style=${styleMap(this.eventStyle(bar.item, { '--_lr-scheduler-first': String(bar.first + 1), '--_lr-scheduler-span': String(bar.last - bar.first + 1), '--_lr-scheduler-lane': String(bar.lane + 1) }))}>${bdi(bar.item.title)} <span class="sr-only">${time}</span></button>`;
          })}${!hasAllDayOverflow ? nothing : overflow.map((count, index) => count ? html`<button type="button" part="all-day-limit" data-active=${String(days[index] === shown)} aria-expanded=${this.allDayExpanded ? 'true' : 'false'} style=${styleMap({ '--_lr-scheduler-first': String(index + 1), '--_lr-scheduler-lane': String(visibleLanes + 1) })} @click=${this.onAllDayLimitClick}>${this.allDayExpanded ? this.localize('showLess') : this.localize('calendarEventsOverflow', undefined, { n: getNumberFormat(this.effectiveLocale).format(count) })}</button>` : nothing)}</div></div><div part="body" @pointerdown=${this.editable ? this.onPointerDown : nothing} @pointermove=${this.editable ? this.onPointerMove : nothing} @pointerup=${this.editable ? this.onPointerUp : nothing} @pointerleave=${this.editable ? this.onPointerLeave : nothing} @pointercancel=${this.editable ? this.onPointerCancel : nothing} @lostpointercapture=${this.editable ? this.onPointerCancel : nothing}><div part="time-gutter" aria-hidden="true">${hours.map(minute => html`<span part="time-label" style=${styleMap({ '--_lr-scheduler-at': String(toFraction(minute)) })}>${this.minuteLabel(minute)}</span>`)}</div>${this.editable && cursor ? guard([this.slotGridKey(days, shown, cursor, grid)], () => this.renderSlotGrid(days, shown, cursor, grid)) : nothing}<div part="columns" @click=${hasTimedSegments ? this.onDelegatedEvent : nothing} @keydown=${hasTimedSegments ? this.onDelegatedEvent : nothing} @keyup=${hasTimedSegments ? this.onDelegatedEvent : nothing} @focusin=${hasTimedSegments ? this.onDelegatedEvent : nothing} @focusout=${hasTimedSegments ? this.onDelegatedEvent : nothing}>${days.map((day, dayIndex) => {
            const daySegments = segmentsByDayIndex.get(dayIndex);
            const dayLabel = fullDayLabels[dayIndex]!;
            return html`<div part="day-column" data-day=${day} data-active=${String(day === shown)} aria-label=${dayLabel} role="group">${offHours.map(([from, to]) => html`<span part="off-hours" aria-hidden="true" style=${styleMap({ '--_lr-scheduler-at': String(toFraction(from)), '--_lr-scheduler-length': String(toFraction(to) - toFraction(from)) })}></span>`)}${!daySegments?.length ? nothing : repeat(daySegments, segment => segment.key, segment => {
                const time = this.itemTime(segment.item, false);
                const segStyle: Record<string, string | undefined> = {
                  '--_lr-scheduler-at': String(toFraction(segment.startMinute)),
                  '--_lr-scheduler-length': String(toFraction(segment.endMinute) - toFraction(segment.startMinute)),
                };
                if (segment.column !== 0) segStyle['--_lr-scheduler-column'] = String(segment.column);
                if (segment.span !== 1) segStyle['--_lr-scheduler-span'] = String(segment.span);
                if (segment.columns !== 1) segStyle['--_lr-scheduler-columns'] = String(segment.columns);
                // hit-area-exempt: the box is the event's time span and overlap column and must paint exactly that extent.
                return html`<button type="button" part=${segment.preview ? 'event event-preview' : segment.pending ? 'event event-pending' : 'event'} data-event-key=${segment.key} data-day-index=${dayIndex} data-preview=${String(segment.preview)} data-pending=${String(segment.pending)} data-continues-before=${String(segment.continuesBefore)} data-continues-after=${String(segment.continuesAfter)} tabindex=${isTabStop(segment.key, dayIndex) ? '0' : '-1'} style=${styleMap(this.eventStyle(segment.item, segStyle))}>${this.renderEventContent(segment.item, time, dayLabel, this.editable && !segment.continuesAfter && !segment.item.key.startsWith('new:'))}</button>`;
              })}${showNow && day === today ? html`<span part="now-indicator" aria-hidden="true" style=${styleMap({ '--_lr-scheduler-at': String(toFraction(nowMinute)) })}></span>` : nothing}</div>`;
          })}</div></div></section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-scheduler': LyraScheduler;
  }
}
