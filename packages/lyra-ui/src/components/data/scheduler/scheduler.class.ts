import { html, isServer, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { repeat } from 'lit/directives/repeat.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { repairControlFocusOnUpdate } from '../../../internal/control-focus-repair.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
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
import { blankNumberConverter, declaredDefaultConverter, literalSetConverter } from '../../../internal/converters.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteInteger, finiteNumber } from '../../../internal/numbers.js';
import { isSafeNonArrayObject } from '../../../internal/object-guards.js';
import { AllocationObserverController } from '../../../internal/owned-observer.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { styleMap } from '../../../internal/style-map.js';
import { rebindSubject, requestProposal } from '../../../internal/time-proposal.js';
import { normalizeTimeSpan, readOwnString, readOwnValue, recordKeyBase } from '../../../internal/time-records.js';
import { ThemeWatcher } from '../../../internal/theme-watcher.js';
import type { CalendarEvent, LyraCalendarFirstDayOfWeek } from '../calendar/calendar.class.js';
import { ReadableForegroundResolver as EventForegroundResolver } from '../../../internal/readable-foreground.js';
import { layoutOverlaps, packLanes } from '../../../internal/interval-layout.js';
import { styles } from './scheduler.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_calendarEventsOverflow, LYRA_DEFAULT_calendarInputLimit, LYRA_DEFAULT_schedulerAllDay, LYRA_DEFAULT_schedulerCancelled, LYRA_DEFAULT_schedulerCreated, LYRA_DEFAULT_schedulerLabel, LYRA_DEFAULT_schedulerMoved, LYRA_DEFAULT_schedulerNewEvent, LYRA_DEFAULT_schedulerNextDay, LYRA_DEFAULT_schedulerNextWeek, LYRA_DEFAULT_schedulerPickedUp, LYRA_DEFAULT_schedulerPreviousDay, LYRA_DEFAULT_schedulerPreviousWeek, LYRA_DEFAULT_schedulerResized, LYRA_DEFAULT_schedulerSlotsLabel, LYRA_DEFAULT_schedulerToday } from '../../../internal/default-strings/data.generated.js';
import { LYRA_DEFAULT_showLess } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/**
 * One scheduler event. Every `lr-calendar` `CalendarEvent` is a valid scheduler event; `end` and
 * `allDay` are scheduler additions that `lr-calendar` ignores.
 */
export interface SchedulerEvent extends CalendarEvent {
  /** Exclusive end (`Date`, epoch ms, ISO day or ISO date-time). Absent or not after the start:
   *  one day for an all-day event, one slot for a timed one. */
  readonly end?: string | number | Date;
  /** Show in the all-day row. Implied when `date` is an ISO day (`YYYY-MM-DD`). */
  readonly allDay?: boolean;
}

/** Time-grid presentations. */
export type SchedulerView = 'day' | 'week' | 'work-week';

/** Proposal carried by `lr-event-create`. */
export interface SchedulerCreateDetail {
  readonly start: Date;
  readonly end: Date;
  readonly allDay: boolean;
  /** All-day proposals only: the first ISO day. Store this, not `start`, to keep the event all-day. */
  readonly startDay?: string;
  /** All-day proposals only: the exclusive ISO end day. */
  readonly endDay?: string;
}

/** Proposal carried by `lr-event-move` and `lr-event-resize`. */
export interface SchedulerChangeDetail {
  /** The caller's event, by identity. */
  readonly event: SchedulerEvent;
  readonly start: Date;
  readonly end: Date;
  readonly allDay: boolean;
  readonly previousStart: Date;
  readonly previousEnd: Date;
  /** All-day proposals only: the first ISO day. Store this, not `start`, to keep the event all-day. */
  readonly startDay?: string;
  /** All-day proposals only: the exclusive ISO end day. */
  readonly endDay?: string;
}

export interface LyraSchedulerEventMap {
  'lr-event-select': CustomEvent<{ event: SchedulerEvent }>;
  'lr-date-select': CustomEvent<{ date: string }>;
  'lr-range-change': CustomEvent<{ viewDate: string; start: string; end: string }>;
  'lr-event-create': CustomEvent<SchedulerCreateDetail>;
  'lr-event-move': CustomEvent<SchedulerChangeDetail>;
  'lr-event-resize': CustomEvent<SchedulerChangeDetail>;
}

const SCHEDULER_VIEW = literalSetConverter<SchedulerView>(['day', 'week', 'work-week'], 'week');
const SLOT_MINUTES = [5, 10, 15, 20, 30, 60] as const;
/** Events (timed and all-day) mounted per view before the rest collapse behind a notice. */
const MAX_RENDERED_EVENTS = 500;
/** All-day lanes drawn before a day's remaining all-day events collapse behind a "+N more" disclosure. */
const MAX_ALL_DAY_LANES = 3;
/** Shortest keyboard-grid row in minutes: shorter slots still snap drags, but the grid's
 *  accessibility tree stays at quarter hours (96 rows a day) instead of 288. */
const MIN_GRID_MINUTES = 15;
/** Pointer travel, in CSS pixels, before a press on an event becomes a move. */
const DRAG_THRESHOLD = 4;

interface Item {
  readonly key: string;
  /** A caller ID that was unambiguous in the source collection. */
  readonly rebindKey?: string;
  readonly source: SchedulerEvent;
  readonly title: string;
  readonly color?: string;
  readonly textColor?: string;
  readonly allDay: boolean;
  /** Timed: instants. All-day: civil-day numbers, end exclusive. */
  readonly start: number;
  readonly end: number;
  readonly order: number;
}

type ChangeKind = 'create' | 'move' | 'resize';

/** A proposed placement shown before (preview) or after (pending) its request event. */
interface Proposal {
  readonly kind: ChangeKind;
  readonly item?: Item;
  readonly allDay: boolean;
  /** Timed: wall-clock ms. All-day: civil-day numbers. */
  readonly start: number;
  readonly end: number;
}

interface Segment {
  readonly item: Item;
  readonly key: string;
  readonly dayIndex: number;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly continuesBefore: boolean;
  readonly continuesAfter: boolean;
  readonly preview: boolean;
  readonly pending: boolean;
  column: number;
  span: number;
  columns: number;
}

interface Bar {
  readonly item: Item;
  readonly key: string;
  readonly first: number;
  readonly last: number;
  readonly preview: boolean;
  readonly pending: boolean;
  lane: number;
}

interface LayoutResult {
  readonly segments: Segment[];
  readonly bars: Bar[];
  /** Events past the render cap. */
  readonly hidden: number;
  readonly total: number;
}

/** One keyboard-navigable event position: a timed segment's day, or an all-day bar's days. */
interface OrderEntry {
  readonly key: string;
  readonly dayIndex: number;
  readonly lastIndex: number;
  readonly minute: number;
}

interface ColumnRect { readonly day: number; readonly left: number; readonly right: number; readonly top: number; readonly height: number }

interface Gesture {
  /** The element holding pointer capture. */
  readonly target: HTMLElement;
  readonly kind: ChangeKind;
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly item?: Item;
  /** Pressed day and minute (timed) or day (all-day). */
  readonly day: number;
  readonly minute: number;
  moved: boolean;
}

/** Projects caller records into the fields the scheduler renders; malformed rows are omitted. */
function projectItems(values: readonly unknown[], offset: ZoneOffset): Item[] {
  const items: Item[] = [];
  const seen = new Map<string, number>();
  values.forEach((value, order) => {
    if (!isSafeNonArrayObject(value)) return;
    const title = readOwnString(value, 'title');
    if (!title || !title.trim()) return;
    const span = normalizeTimeSpan(readOwnValue(value, 'date'), readOwnValue(value, 'end'), offset, readOwnValue(value, 'allDay') === true);
    if (!span) return;
    const base = recordKeyBase(readOwnValue(value, 'id'), order);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    items.push({
      key: count ? `duplicate:${order}` : base,
      rebindKey: base.startsWith('id:') ? base : undefined,
      source: value as unknown as SchedulerEvent,
      title,
      color: readOwnString(value, 'color'),
      textColor: readOwnString(value, 'textColor'),
      allDay: span.allDay,
      start: span.start,
      end: span.end,
      order,
    });
  });
  return items.map(item => Object.freeze(
    item.rebindKey && seen.get(item.rebindKey) !== 1 ? { ...item, rebindKey: undefined } : item
  ));
}

/** Segments grouped by day in one pass, keeping their order within each day. */
function segmentsByDay<T extends { readonly dayIndex: number }>(segments: readonly T[]): Map<number, T[]> {
  const byDay = new Map<number, T[]>();
  for (const segment of segments) {
    const list = byDay.get(segment.dayIndex);
    if (list) list.push(segment);
    else byDay.set(segment.dayIndex, [segment]);
  }
  return byDay;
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
 * on a focused slot) requests a new event with the cancelable `lr-event-create`; dragging an event
 * requests a move with `lr-event-move`, and dragging its end handle a new end with
 * `lr-event-resize`; all-day bars drag across days. Each detail carries `Date` instants; an all-day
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
 * @event lr-range-change - Navigation changed the visible days. Detail: `{ viewDate, start, end }` (ISO days, `end` inclusive).
 * @event lr-event-create - Cancelable. A new event was requested. Detail: `{ start, end, allDay, startDay?, endDay? }`.
 * @event lr-event-move - Cancelable. An event move was requested. Detail: `{ event, start, end, allDay, previousStart, previousEnd, startDay?, endDay? }`.
 * @event lr-event-resize - Cancelable. A new end for an event was requested. Same detail as `lr-event-move`.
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
  @property({ attribute: false }) events: readonly SchedulerEvent[] = [];
  private _view: SchedulerView = 'week';
  /** Presentation: `'week'` (default), `'work-week'` (the locale's working days of that week) or `'day'`. */
  @property({ reflect: true, converter: SCHEDULER_VIEW })
  get view(): SchedulerView { return this._view; }
  set view(value: SchedulerView) {
    const normalized = SCHEDULER_VIEW.normalizeReflected(this, 'view', value);
    const previous = this._view;
    if (previous === normalized) return;
    this._view = normalized;
    this.requestUpdate('view', previous);
  }
  /** ISO day (attribute `view-date`) the view shows or contains; empty or invalid means today in `timeZone`. */
  @property({ attribute: 'view-date', converter: declaredDefaultConverter('') }) viewDate = '';
  /** First day of the week: `'auto'` (default) derives it from the effective locale; `'sun'` through `'sat'` pin it. */
  @property({ attribute: 'first-day-of-week' }) firstDayOfWeek: LyraCalendarFirstDayOfWeek = 'auto';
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
  @property({ attribute: 'aria-label' }) accessibleLabel?: string;

  /** Day shown by the collapsed layout and holding the day header toggle. */
  @state() private activeDay?: number;
  @state() private activeEventKey = '';
  /** `focusDay` is the visible day index of the segment keyboard focus follows while picked up. */
  @state() private preview?: Proposal & { readonly grabbed?: boolean; readonly origin?: { readonly start: number; readonly end: number }; readonly focusDay?: number };
  @state() private pending: readonly Proposal[] = [];
  @state() private cursor?: { day: number; slot: number; anchor: number };
  /** The all-day row shows every lane instead of collapsing extra lanes behind "+N more". */
  @state() private allDayExpanded = false;
  /** The allocation is below the collapse threshold, so the day headers act as toggles. */
  @state() private collapsed = false;

  private readonly announcements = new AnnouncementSinkController(this);
  private readonly foregrounds = new EventForegroundResolver(this);
  private readonly minuteTimer = new OwnedTimeout(this);
  private readonly focusCheck = new OwnedTimeout(this);
  private gesture?: Gesture;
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
  /** The probe is one root em wide, so a root font size change re-evaluates the rem threshold of a
   *  host whose own size did not change. */
  private readonly allocation = new AllocationObserverController(this, {
    extra: () => this.renderRoot?.querySelector('.rem-probe') ?? null,
    onInlineSize: (width, target) => {
      if (target === this) this.allocatedWidth = width;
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
    const root = this.ownerDocument.documentElement;
    const rem = parseFloat(this.ownerDocument.defaultView?.getComputedStyle(root).fontSize ?? '') || 16;
    const collapsed = width > 0 && width < 30 * rem;
    if (collapsed !== this.collapsed) this.collapsed = collapsed;
    if (!this.didInitialScroll && width > 0) this.scrollToBusinessHours();
  }

  override adoptedCallback(): void { super.adoptedCallback(); this.announcements.adopted(); }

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

  /** The zone name for `Intl`, or undefined for the runtime's zone. */
  private get intlZone(): string | undefined {
    const zone = String(this.timeZone ?? '').trim();
    if (!zone) return undefined;
    try { dateTimeFormat(this.effectiveLocale, { timeZone: zone }); return zone; } catch { return undefined; }
  }

  private itemsMemo?: { events: readonly unknown[]; zone: string; items: Item[] };
  private get items(): Item[] {
    const events = this.events as readonly unknown[];
    if (this.itemsMemo?.events !== events || this.itemsMemo.zone !== this.timeZone) {
      this.itemsMemo = { events, zone: this.timeZone, items: projectItems(Array.isArray(events) ? events : [], this.offset) };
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
    const work = week.filter(day => !weekend.includes(dayOfWeek(day)));
    return work.length ? work : week;
  }

  private shownDay(days: readonly number[]): number {
    if (this.activeDay !== undefined && days.includes(this.activeDay)) return this.activeDay;
    const anchor = this.anchorDay;
    if (days.includes(anchor)) return anchor;
    const today = this.today();
    return days.includes(today) ? today : days[0]!;
  }

  /** Items with the pending and previewed proposals applied, plus proposed new events. */
  private displayItems(): { item: Item; preview: boolean; pending: boolean }[] {
    const overrides = new Map<SchedulerEvent, { proposal: Proposal; preview: boolean }>();
    const created: { proposal: Proposal; preview: boolean }[] = [];
    for (const proposal of this.pending) {
      if (proposal.item) overrides.set(proposal.item.source, { proposal, preview: false });
      else created.push({ proposal, preview: false });
    }
    if (this.preview) {
      if (this.preview.item) overrides.set(this.preview.item.source, { proposal: this.preview, preview: true });
      else created.push({ proposal: this.preview, preview: true });
    }
    const offset = this.offset;
    const toItem = (base: Item | undefined, proposal: Proposal, key: string): Item => Object.freeze({
      key,
      rebindKey: base?.rebindKey,
      source: base?.source ?? ({ date: '', title: '' } as SchedulerEvent),
      title: base?.title ?? this.localize('schedulerNewEvent'),
      color: base?.color,
      textColor: base?.textColor,
      allDay: proposal.allDay,
      start: proposal.allDay ? proposal.start : wallToInstant(proposal.start, offset),
      end: proposal.allDay ? proposal.end : wallToInstant(proposal.end, offset),
      order: base?.order ?? Number.MAX_SAFE_INTEGER,
    });
    const result = this.items.map(item => {
      const override = overrides.get(item.source);
      return override
        ? { item: toItem(item, override.proposal, item.key), preview: override.preview, pending: !override.preview }
        : { item, preview: false, pending: false };
    });
    created.forEach(({ proposal, preview }, index) =>
      result.push({ item: toItem(undefined, proposal, `new:${index}`), preview, pending: !preview }));
    return result;
  }

  private layoutMemo?: { key: readonly unknown[]; result: LayoutResult };
  /** The layout of `days`, recomputed only when its inputs change (render and key handlers share it). */
  private layout(days: readonly number[]): LayoutResult {
    // A requested new event is titled with the localized default, which `.strings` or a catalog
    // registration can change without any other input changing.
    const key = [this.items, this.pending, this.preview, days.join(), ...this.range, this.slotMinutes, this.timeZone, this.effectiveLocale,
      this.localize('schedulerNewEvent')];
    const memo = this.layoutMemo;
    if (memo && memo.key.length === key.length && memo.key.every((value, index) => value === key[index])) return memo.result;
    const result = this.computeLayout(days);
    this.layoutMemo = { key, result };
    return result;
  }

  private computeLayout(days: readonly number[]): LayoutResult {
    const [rangeStart, rangeEnd] = this.range;
    const slot = this.slotMinutes;
    const offset = this.offset;
    const firstDay = days[0]!;
    const lastDay = days[days.length - 1]!;
    const visible: { item: Item; preview: boolean; pending: boolean; first: number }[] = [];
    for (const entry of this.displayItems()) {
      const { item } = entry;
      if (item.allDay) {
        if (item.end > firstDay && item.start <= lastDay) visible.push({ ...entry, first: item.start });
        continue;
      }
      const wallStart = wallOf(item.start, offset);
      const wallEnd = Math.max(wallOf(item.end, offset), wallStart + slot * MINUTE_MS);
      if (wallEnd > firstDay * DAY_MS && wallStart < (lastDay + 1) * DAY_MS) visible.push({ ...entry, first: wallStart / DAY_MS });
    }
    visible.sort((a, b) => a.first - b.first || Number(b.item.allDay) - Number(a.item.allDay) || a.item.order - b.item.order);
    // Previews and pending proposals always render: they are what the user is acting on.
    const kept = visible.filter((entry, index) => index < MAX_RENDERED_EVENTS || entry.preview || entry.pending);
    const segments: Segment[] = [];
    const bars: Bar[] = [];
    for (const { item, preview, pending } of kept) {
      if (item.allDay) {
        const indexes = days.map((day, index) => day >= item.start && day < item.end ? index : -1).filter(index => index >= 0);
        if (indexes.length) bars.push({ item, key: item.key, first: indexes[0]!, last: indexes[indexes.length - 1]!, preview, pending, lane: 0 });
        continue;
      }
      const wallStart = wallOf(item.start, offset);
      const wallEnd = Math.max(wallOf(item.end, offset), wallStart + slot * MINUTE_MS);
      days.forEach((day, dayIndex) => {
        const base = day * DAY_MS;
        const startMinute = Math.max((wallStart - base) / MINUTE_MS, rangeStart);
        const endMinute = Math.min((wallEnd - base) / MINUTE_MS, rangeEnd);
        if (endMinute <= startMinute) return;
        segments.push({
          item, key: item.key, dayIndex, startMinute, endMinute, preview, pending,
          continuesBefore: wallStart < base + rangeStart * MINUTE_MS,
          continuesAfter: wallEnd > base + rangeEnd * MINUTE_MS,
          column: 0, span: 1, columns: 1,
        });
      });
    }
    const byDay = segmentsByDay(segments);
    days.forEach((_, dayIndex) => {
      const daySegments = byDay.get(dayIndex) ?? [];
      const placed = layoutOverlaps(daySegments.map(segment => ({ start: segment.startMinute, end: segment.endMinute })));
      daySegments.forEach((segment, index) => Object.assign(segment, placed[index]));
    });
    const lanes = packLanes(bars.map(bar => ({ start: bar.first, end: bar.last + 1 })));
    bars.forEach((bar, index) => { bar.lane = lanes[index]!; });
    return { segments, bars, hidden: visible.length - kept.length, total: visible.length };
  }

  // ---- formatting ----------------------------------------------------------------------------

  private format(options: Intl.DateTimeFormatOptions, zone = this.intlZone): Intl.DateTimeFormat {
    return dateTimeFormat(this.effectiveLocale, zone ? { ...options, timeZone: zone } : options);
  }

  private dayFormat(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
    return dateTimeFormat(this.effectiveLocale, { ...options, timeZone: 'UTC' });
  }

  /** Spoken and visible time text of an item, e.g. "Tuesday, March 3, 9:00 – 9:30 AM". */
  private itemTime(item: Item, withDate: boolean): string {
    if (item.allDay) {
      const format = this.dayFormat({ weekday: 'long', month: 'long', day: 'numeric' });
      const first = dayToUtcDate(item.start);
      const last = dayToUtcDate(item.end - 1);
      return (item.end - item.start > 1 ? format.formatRange(first, last) : format.format(first)).replace(/\p{Zs}/gu, ' ');
    }
    const start = new Date(item.start);
    const end = new Date(Math.max(item.end, item.start + this.slotMinutes * MINUTE_MS));
    const options: Intl.DateTimeFormatOptions = withDate
      ? { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { hour: 'numeric', minute: '2-digit' };
    try {
      return this.format(options).formatRange(start, end).replace(/\p{Zs}/gu, ' ');
    } catch {
      return this.format(options).format(start);
    }
  }

  private minuteLabel(minute: number): string {
    return this.dayFormat({ hour: 'numeric', minute: '2-digit' }).format(new Date(minute * MINUTE_MS));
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
      if (this.preview) this.cancelPreview(false);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const limit = publicCollectionTruncation(this, 'events');
    const notice = limit ? this.limitText(limit.retained, limit.source) : '';
    this.announcements.transition('events-limit', notice ? 'limited' : 'ready', notice, 'polite');
    if (['withoutNowIndicator', 'view', 'viewDate', 'timeZone', 'firstDayOfWeek'].some(name => changed.has(name))) {
      this.scheduleMinuteTick();
    }
  }

  private currentItem(previous: Item): Item | undefined {
    return rebindSubject(this.items, previous);
  }

  /** New data during a drag or keyboard pick-up: follow the source or its unique caller ID, or
   *  abandon the gesture when the event is gone. */
  private rebindProposal(): void {
    const current = this.preview?.item ?? this.gesture?.item;
    if (!current) return;
    const fresh = this.currentItem(current);
    if (!fresh) {
      this.cancelPreview(true);
      return;
    }
    if (this.preview?.item) this.preview = { ...this.preview, item: fresh };
    if (this.gesture?.item) this.gesture = { ...this.gesture, item: fresh };
    if (this.preview?.grabbed) this.focusEvent(fresh.key, this.preview.focusDay);
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    this.scrollToBusinessHours();
    // The probe exists from here on.
    this.allocation.refresh();
    // A platform without a working ResizeObserver delivers no first size.
    this.scheduleAfterUpdate(() => {
      this.allocatedWidth = this.getBoundingClientRect().width;
      this.applyAllocation();
    }, 'scheduler-allocation');
  }

  private scrollToBusinessHours(): void {
    if (this.didInitialScroll || isServer) return;
    const body = this.renderRoot.querySelector<HTMLElement>('[part~="body"]');
    const columns = this.renderRoot.querySelector<HTMLElement>('[part~="columns"]');
    if (!body || !columns || body.scrollHeight <= body.clientHeight) return;
    this.didInitialScroll = true;
    const [rangeStart, rangeEnd] = this.range;
    const target = finiteInteger(this.businessHoursStart, 9, 0, 24) * 60;
    const fraction = Math.min(Math.max((target - rangeStart) / (rangeEnd - rangeStart), 0), 1);
    body.scrollTop = fraction * columns.offsetHeight;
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
    const days = this.visibleDays(next);
    this.emit('lr-range-change', { viewDate: iso, start: dayToIso(days[0]!), end: dayToIso(days[days.length - 1]!) });
    this.announcements.announcePolite(this.rangeTitle(days));
    this.scheduleAfterUpdate(() => {
      if (!keepFocus()) return;
      const target = this.renderRoot.querySelector<HTMLElement>('[data-event-key][tabindex="0"]') ??
        this.renderRoot.querySelector<HTMLElement>('[part~="slot"][tabindex="0"]') ??
        this.renderRoot.querySelector<HTMLElement>('[part~="day-header"][data-active="true"]');
      target?.focus();
    }, 'scheduler-navigate');
  }

  private rangeTitle(days: readonly number[]): string {
    const format = this.dayFormat({ year: 'numeric', month: 'long', day: 'numeric' });
    const first = dayToUtcDate(days[0]!);
    if (days.length === 1) return this.dayFormat({ weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(first);
    return format.formatRange(first, dayToUtcDate(days[days.length - 1]!)).replace(/\p{Zs}/gu, ' ');
  }

  private selectDay(day: number): void {
    this.activeDay = day;
    // The slot grid's tab stop follows the shown day (the collapsed layout shows only that day),
    // moving off a slot that day skipped for daylight saving.
    if (this.cursor) {
      const [rangeStart, rangeEnd] = this.range;
      const slot = this.nearestOpenRow(day, this.cursor.slot, Math.ceil((rangeEnd - rangeStart) / this.gridMinutes));
      this.cursor = slot === this.cursor.slot ? { ...this.cursor, day } : { day, slot, anchor: slot };
    }
    this.emit('lr-date-select', { date: dayToIso(day) });
  }

  // ---- requests ------------------------------------------------------------------------------

  /** Emits the cancelable request for a proposal; unless prevented, keeps it drawn as pending. */
  private requestChange(proposal: Proposal): void {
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
      const time = this.itemTime({ ...(item ?? ({} as Item)), allDay: proposal.allDay, start: proposal.allDay ? proposal.start : start.getTime(), end: proposal.allDay ? proposal.end : end.getTime() }, true);
      this.announcements.announcePolite(proposal.kind === 'create'
        ? this.localize('schedulerCreated', undefined, { time })
        : this.localize(proposal.kind === 'move' ? 'schedulerMoved' : 'schedulerResized', undefined, { title: item!.title, time }));
    };
    const vetoed = () => this.announcements.announcePolite(this.localize('schedulerCancelled'));
    if (proposal.kind === 'create' || !item) {
      requestProposal({
        host: this, commit, vetoed,
        detail: Object.freeze({ start, end, allDay: proposal.allDay, ...days }),
        emit: (detail, init: { cancelable: true }) => this.emit('lr-event-create', detail, init),
      });
    } else {
      const previousStart = new Date(item.allDay ? wallToInstant(item.start * DAY_MS, offset) : item.start);
      const previousEnd = new Date(item.allDay ? wallToInstant(item.end * DAY_MS, offset) : Math.max(item.end, item.start));
      const detail = Object.freeze({ event: item.source, start, end, allDay: proposal.allDay, previousStart, previousEnd, ...days });
      if (proposal.kind === 'move') requestProposal({ host: this, commit, vetoed, detail, emit: (value, init: { cancelable: true }) => this.emit('lr-event-move', value, init) });
      else requestProposal({ host: this, commit, vetoed, detail, emit: (value, init: { cancelable: true }) => this.emit('lr-event-resize', value, init) });
    }
    this.preview = undefined;
  }

  private cancelPreview(announce: boolean): void {
    this.preview = undefined;
    this.endGesture();
    if (announce) this.announcements.announcePolite(this.localize('schedulerCancelled'));
  }

  /** Indexes of `days` on which a timed wall-clock span `[start, end)` draws a segment within the
   *  visible hours, as `computeLayout()` places it. */
  private timedDayIndexes(start: number, end: number, days: readonly number[]): number[] {
    const [rangeStart, rangeEnd] = this.range;
    const wallEnd = Math.max(end, start + this.slotMinutes * MINUTE_MS);
    const indexes: number[] = [];
    days.forEach((day, index) => {
      const base = day * DAY_MS;
      if (Math.min((wallEnd - base) / MINUTE_MS, rangeEnd) > Math.max((start - base) / MINUTE_MS, rangeStart)) indexes.push(index);
    });
    return indexes;
  }

  /** Proposal of `item` at its current placement, in the proposal's units. */
  private proposalOf(item: Item, kind: ChangeKind): Proposal {
    if (item.allDay) return { kind, item, allDay: true, start: item.start, end: item.end };
    const offset = this.offset;
    const start = wallOf(item.start, offset);
    return { kind, item, allDay: false, start, end: Math.max(wallOf(item.end, offset), start + this.slotMinutes * MINUTE_MS) };
  }

  // ---- keyboard: events ----------------------------------------------------------------------

  /** Navigable events in reading order. All-day bars in collapsed lanes are left out: they are not
   *  rendered until the all-day row is expanded. */
  private orderedKeys(segments: readonly Segment[], bars: readonly Bar[]): OrderEntry[] {
    const entries = [
      ...bars.filter(bar => this.allDayExpanded || bar.lane < MAX_ALL_DAY_LANES)
        .map(bar => ({ key: bar.key, dayIndex: bar.first, lastIndex: bar.last, minute: -1, column: bar.lane })),
      ...segments.map(segment => ({ key: segment.key, dayIndex: segment.dayIndex, lastIndex: segment.dayIndex, minute: segment.startMinute, column: segment.column })),
    ].sort((a, b) => a.dayIndex - b.dayIndex || a.minute - b.minute || a.column - b.column);
    const seen = new Set<string>();
    return entries.filter(entry => !seen.has(`${entry.key}@${entry.dayIndex}`) && seen.add(`${entry.key}@${entry.dayIndex}`));
  }

  /** The events' single tab stop: the last focused event when it is on the shown day, else the
   *  first event on the shown day, else the first event. In the collapsed layout only the shown
   *  day is visible, so a stop elsewhere would be unreachable. */
  private eventTabStop(order: readonly OrderEntry[], shownIndex: number): OrderEntry | undefined {
    const covers = (entry: OrderEntry) => entry.dayIndex <= shownIndex && entry.lastIndex >= shownIndex;
    return order.find(entry => entry.key === this.activeEventKey && covers(entry)) ??
      order.find(covers) ??
      order.find(entry => entry.key === this.activeEventKey) ??
      order[0];
  }

  private focusEvent(key: string, dayIndex?: number): void {
    const keepFocus = captureFocusContinuity(this);
    this.activeEventKey = key;
    this.scheduleAfterUpdate(() => {
      if (!keepFocus()) return;
      const selector = `[data-event-key="${CSS.escape(key)}"]`;
      const target = (dayIndex === undefined ? null : this.renderRoot.querySelector<HTMLElement>(`${selector}[data-day-index="${dayIndex}"]`)) ??
        this.renderRoot.querySelector<HTMLElement>(selector);
      target?.focus();
    }, 'scheduler-event-focus');
  }

  private onEventKeyDown(event: KeyboardEvent, item: Item, dayIndex: number): void {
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
    let target: OrderEntry | undefined;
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

  private onGrabbedKeyDown(event: KeyboardEvent, item: Item): void {
    const preview = this.preview!;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelPreview(true);
      this.focusEvent(item.key, preview.focusDay);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (isRepeatedActivationKey(event)) return;
      const origin = preview.origin ?? preview;
      if (origin.start === preview.start && origin.end === preview.end) {
        this.cancelPreview(false);
      } else {
        this.requestChange({ ...preview, kind: origin.start === preview.start ? 'resize' : 'move' });
      }
      this.focusEvent(item.key, preview.focusDay);
      return;
    }
    const rtl = this.effectiveDirection === 'rtl';
    const slot = this.slotMinutes * MINUTE_MS;
    const days = this.visibleDays();
    let { start, end, focusDay } = preview;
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
        if (focusDay === undefined || !shownOn.includes(focusDay)) {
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
        if (focusDay !== undefined) focusDay = days.indexOf((days[focusDay] ?? current) + delta);
        if (focusDay === -1) focusDay = days.indexOf(next);
        this.activeDay = next;
        break;
      }
      default: return;
    }
    event.preventDefault();
    this.preview = { ...preview, start, end, focusDay };
    const offset = this.offset;
    const shown: Item = { ...item, allDay: preview.allDay, start: preview.allDay ? start : wallToInstant(start, offset), end: preview.allDay ? end : wallToInstant(end, offset) };
    this.announcements.announcePolite(this.itemTime(shown, true));
    this.focusEvent(item.key, focusDay);
  }

  private onEventClick(item: Item): void {
    if (this.preview?.grabbed) return;
    if (item.key.startsWith('new:')) return;
    this.emit('lr-event-select', { event: item.source });
  }

  /** With `editable`, Space picks up and drops; cancelling its keyup keeps the button's own Space
   *  activation (which browsers fire from keyup) from also selecting the event. */
  private onEventKeyUp(event: KeyboardEvent): void {
    if (event.key === ' ' && this.editable && !shouldIgnoreNavigationKey(event)) event.preventDefault();
  }

  /** Moves the events' tab stop to a focused event; focus landing on the current stop changes nothing. */
  private readonly onEventFocus = (event: FocusEvent): void => {
    const target = event.currentTarget as HTMLElement;
    const key = target.dataset['eventKey'];
    if (key && target.tabIndex !== 0 && key !== this.activeEventKey) this.activeEventKey = key;
  };

  private onEventFocusOut(): void {
    if (!this.preview?.grabbed) return;
    this.focusCheck.schedule(0, () => {
      const active = this.shadowRoot?.activeElement as HTMLElement | null | undefined;
      if (this.preview?.grabbed && active?.dataset['eventKey'] !== this.preview.item?.key) this.cancelPreview(true);
    });
  }

  // ---- keyboard: slot grid -------------------------------------------------------------------

  /** Whether a grid row's wall time on `day` was skipped by a daylight-saving change. */
  private gapRows(day: number, rows: number): ReadonlySet<number> {
    const offset = this.offset;
    const base = day * DAY_MS;
    const gaps = new Set<number>();
    if (offset(base - DAY_MS / 2) === offset(base + DAY_MS + DAY_MS / 2)) return gaps;
    const [rangeStart] = this.range;
    for (let row = 0; row < rows; row += 1) {
      const wall = base + (rangeStart + row * this.gridMinutes) * MINUTE_MS;
      if (wallOf(wallToInstant(wall, offset), offset) !== wall) gaps.add(row);
    }
    return gaps;
  }

  /** The row nearest `row` on `day` that a daylight-saving change did not skip, later rows first;
   *  `row` itself when the whole visible range was skipped (the grid keeps one tab stop). */
  private nearestOpenRow(day: number, row: number, rows: number): number {
    const gaps = this.gapRows(day, rows);
    if (!gaps.has(row)) return row;
    for (let distance = 1; distance < rows; distance += 1) {
      if (row + distance < rows && !gaps.has(row + distance)) return row + distance;
      if (row - distance >= 0 && !gaps.has(row - distance)) return row - distance;
    }
    return row;
  }

  /** The slot grid's cursor on the visible days. Without one (or with one on a day no longer
   *  shown) it starts on the shown day's first slot that a daylight-saving change did not skip. A
   *  stored cursor keeps its cell while that cell exists and is available; a shorter day range, a
   *  longer slot or another time zone moves it to the nearest one, so the grid keeps a tab stop. */
  private slotCursor(days: readonly number[], shown: number, rows: number): { day: number; slot: number; anchor: number } {
    if (this.cursor && days.includes(this.cursor.day)) {
      const { day, slot: stored, anchor } = this.cursor;
      const slot = this.nearestOpenRow(day, Math.min(stored, rows - 1), rows);
      if (slot === stored && anchor < rows) return this.cursor;
      return { day, slot, anchor: anchor === stored ? slot : Math.min(anchor, rows - 1) };
    }
    const slot = this.nearestOpenRow(shown, 0, rows);
    return { day: shown, slot, anchor: slot };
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
    this.cursor = { day, slot, anchor };
    this.activeDay = day;
    this.scheduleAfterUpdate(() => {
      if (keepFocus()) this.renderRoot.querySelector<HTMLElement>(`[part~="slot"][data-day="${day}"][data-slot="${slot}"]`)?.focus();
    }, 'scheduler-slot-focus');
  }

  // ---- pointer -------------------------------------------------------------------------------

  /** Read for every pointer position: the grid and the page may scroll during a drag. */
  private columnRects(): ColumnRect[] {
    return [...this.renderRoot.querySelectorAll<HTMLElement>('[part~="day-column"]')]
      .map(column => ({ column, rect: column.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 0)
      .map(({ column, rect }) => ({ day: Number(column.dataset['day']), left: rect.left, right: rect.right, top: rect.top, height: rect.height }));
  }

  private pointAt(columns: readonly ColumnRect[], x: number, y: number): { day: number; minute: number } {
    let best = columns[0]!;
    for (const column of columns) {
      if (x >= Math.min(column.left, column.right) && x < Math.max(column.left, column.right)) { best = column; break; }
      const distance = Math.min(Math.abs(x - column.left), Math.abs(x - column.right));
      if (distance < Math.min(Math.abs(x - best.left), Math.abs(x - best.right))) best = column;
    }
    const [rangeStart, rangeEnd] = this.range;
    const fraction = best.height > 0 ? (y - best.top) / best.height : 0;
    return { day: best.day, minute: rangeStart + Math.min(Math.max(fraction, 0), 1) * (rangeEnd - rangeStart) };
  }

  private onPointerDown(event: PointerEvent): void {
    if (!this.editable || event.button !== 0 || this.gesture || this.preview?.grabbed) return;
    const path = event.composedPath();
    let kind: ChangeKind = 'create';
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
    // Capture is an optimization; without it, window-edge drags may end early.
    trySetPointerCapture(target, event.pointerId);
    if (kind === 'create') {
      event.preventDefault();
      this.updateCreatePreview(this.gesture, minute);
    }
  }

  private updateCreatePreview(gesture: Gesture, minute: number): void {
    const slot = this.slotMinutes;
    const [rangeStart, rangeEnd] = this.range;
    const a = Math.floor((gesture.minute - rangeStart) / slot);
    const b = Math.floor((Math.min(minute, rangeEnd - 1e-6) - rangeStart) / slot);
    const base = gesture.day * DAY_MS;
    const start = base + (rangeStart + Math.min(a, b) * slot) * MINUTE_MS;
    const end = base + Math.min(rangeStart + (Math.max(a, b) + 1) * slot, rangeEnd) * MINUTE_MS;
    if (this.preview?.start !== start || this.preview.end !== end) this.preview = { kind: 'create', allDay: false, start, end };
  }

  private onPointerMove(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    if (!gesture.moved && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < DRAG_THRESHOLD) return;
    gesture.moved = true;
    this.updateDrag(gesture, event);
  }

  private updateDrag(gesture: Gesture, event: PointerEvent): void {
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

  // ---- render --------------------------------------------------------------------------------

  private renderHeader(days: readonly number[]): TemplateResult | typeof nothing {
    if (this.withoutHeader) return nothing;
    const day = this.view === 'day';
    return html`<header part="header">
      ${this.withoutNavigation ? nothing : html`<div part="navigation">
        <button part="nav previous-button" type="button"
          aria-label=${this.localize(day ? 'schedulerPreviousDay' : 'schedulerPreviousWeek')}
          @click=${() => this.navigate(-1)}><span part="nav-glyph" aria-hidden="true">‹</span></button>
        <button part="nav today-button" type="button" @click=${() => this.navigate(0)}>${this.localize('schedulerToday')}</button>
        <button part="nav next-button" type="button"
          aria-label=${this.localize(day ? 'schedulerNextDay' : 'schedulerNextWeek')}
          @click=${() => this.navigate(1)}><span part="nav-glyph" aria-hidden="true">›</span></button>
      </div>`}
      <span part="title">${this.rangeTitle(days)}</span>
    </header>`;
  }

  private eventStyle(item: Item): Record<string, string | undefined> {
    const background = item.color ? sanitizeCssColor(item.color) : undefined;
    const explicit = item.textColor ? sanitizeCssColor(item.textColor) : undefined;
    const foreground = explicit ?? (background && !isServer ? this.foregrounds.resolve(background) : undefined);
    return { '--_lr-scheduler-event-fill': background, '--_lr-scheduler-event-ink': foreground };
  }

  /** Title and time are the visible name; the day joins it for assistive technology. */
  private renderEventContent(item: Item, time: string, day: string, resizable: boolean): TemplateResult {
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
    return html`<div part="slots" role="grid" aria-label=${this.localize('schedulerSlotsLabel')}
      aria-multiselectable="true" style=${styleMap({ '--_lr-scheduler-grid-rows-per-slot': String(grid / this.slotMinutes) })}
      @keydown=${(event: KeyboardEvent) => this.onSlotKeyDown(event, days)}>
      <div role="row" class="sr-only">${days.map(day => html`<span role="columnheader">${fullDay.format(dayToUtcDate(day))}</span>`)}</div>
      ${labels.map((time, index) => html`<div role="row">
        <span role="rowheader" class="sr-only">${time}</span>
        ${days.map(day => {
          const gap = gaps.get(day)!.has(index);
          const selected = !gap && day === cursor.day && index >= Math.min(cursor.anchor, cursor.slot) && index <= Math.max(cursor.anchor, cursor.slot);
          return html`<!-- hit-area-exempt: a slot is one cell of the time scale; pointer gestures read the whole column. -->
          <div role="gridcell" part=${selected ? 'slot slot-selected' : 'slot'} data-day=${day} data-slot=${index}
            data-active=${String(day === shown)} aria-selected=${String(selected)} aria-disabled=${gap ? 'true' : nothing}
            tabindex=${day === cursor.day && index === cursor.slot ? '0' : '-1'}
            @focus=${() => { if (!gap && (this.cursor?.day !== day || this.cursor.slot !== index)) this.cursor = { day, slot: index, anchor: index }; }}></div>`;
        })}
      </div>`)}
    </div>`;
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
    const multi = days.length > 1;
    const columnStyle = { '--_lr-scheduler-days': String(days.length), '--_lr-scheduler-slots': String(slotCount), '--_lr-scheduler-slots-per-hour': String(60 / slot) };
    const laneCount = bars.reduce((max, bar) => Math.max(max, bar.lane + 1), 0);
    const visibleLanes = this.allDayExpanded ? laneCount : Math.min(MAX_ALL_DAY_LANES, laneCount);
    const overflow = days.map((_, index) => bars.filter(bar => bar.lane >= MAX_ALL_DAY_LANES && bar.first <= index && bar.last >= index).length);
    const shownBars = bars.filter(bar => this.allDayExpanded || bar.lane < MAX_ALL_DAY_LANES);
    const segmentsByDayIndex = segmentsByDay(segments);
    const business: [number, number] = [finiteInteger(this.businessHoursStart, 9, 0, 24) * 60, finiteInteger(this.businessHoursEnd, 17, 0, 24) * 60];
    const toFraction = (minute: number) => (Math.min(Math.max(minute, rangeStart), rangeEnd) - rangeStart) / slot;
    const nowMinute = this.clockReady ? (wallOf(Date.now(), this.offset) - today * DAY_MS) / MINUTE_MS : NaN;
    const showNow = !this.withoutNowIndicator && days.includes(today) && nowMinute >= rangeStart && nowMinute < rangeEnd;
    const grid = this.gridMinutes;
    const cursor = this.editable ? this.slotCursor(days, shown, Math.ceil((rangeEnd - rangeStart) / grid)) : undefined;
    const isTabStop = (key: string, dayIndex: number) => tabStop?.key === key && tabStop.dayIndex === dayIndex;
    const hours = Array.from({ length: Math.ceil((rangeEnd - rangeStart) / 60) }, (_, index) => rangeStart + index * 60);

    return html`<section part="base" aria-label=${label} style=${styleMap(columnStyle)}
      data-collapsible=${String(multi)} @keydown=${this.onHostKeyDown} @click=${this.dragClick}>
      <span class="rem-probe" aria-hidden="true"></span>
      ${notices.map(text => html`<p part="limit">${text}</p>`)}
      ${this.renderHeader(days)}
      <div part="day-headers">
        <span part="corner" aria-hidden="true"></span>
        ${days.map(day => {
          const parts = ['day-header', day === today ? 'day-header-today' : '', day === shown && multi ? 'day-header-active' : ''].filter(Boolean).join(' ');
          const date = dayToUtcDate(day);
          return html`<button type="button" part=${parts} data-day=${day} data-active=${String(day === shown)}
            aria-current=${day === today ? 'date' : nothing}
            aria-pressed=${multi && this.collapsed ? String(day === shown) : nothing}
            @click=${() => this.selectDay(day)}>
            <span part="day-header-weekday">${weekday.format(date)}</span>
            <span part="day-header-date">${dayNumber.format(date)}</span>
            <span class="sr-only">${fullDay.format(date)}</span>
          </button>`;
        })}
      </div>
      <div part="all-day-row">
        <span part="all-day-label">${this.localize('schedulerAllDay')}</span>
        <div part="all-day" style=${styleMap({ '--_lr-scheduler-lanes': String(Math.max(visibleLanes, 1)) })}
          @pointerdown=${this.onPointerDown} @pointermove=${this.onPointerMove} @pointerup=${this.onPointerUp}
          @pointercancel=${this.onPointerCancel} @lostpointercapture=${this.onPointerCancel}>
          ${repeat(shownBars, bar => `${bar.key}`, bar => {
            const time = this.itemTime(bar.item, false);
            const covers = shown >= days[bar.first]! && shown <= days[bar.last]!;
            const parts = ['all-day-event', bar.preview ? 'event-preview' : '', bar.pending ? 'event-pending' : ''].filter(Boolean).join(' ');
            return html`<!-- hit-area-exempt: an all-day bar spans its days' columns at the row's text height; the whole bar is the target. -->
            <button type="button" part=${parts} data-event-key=${bar.key} data-day-index=${bar.first}
              data-covers-active=${String(covers)} data-preview=${String(bar.preview)} data-pending=${String(bar.pending)}
              tabindex=${isTabStop(bar.key, bar.first) ? '0' : '-1'}
              style=${styleMap({ ...this.eventStyle(bar.item), '--_lr-scheduler-first': String(bar.first + 1), '--_lr-scheduler-span': String(bar.last - bar.first + 1), '--_lr-scheduler-lane': String(bar.lane + 1) })}
              @click=${() => this.onEventClick(bar.item)}
              @keydown=${(event: KeyboardEvent) => this.onEventKeyDown(event, bar.item, bar.first)}
              @keyup=${this.onEventKeyUp} @focusout=${this.onEventFocusOut}
              @focus=${this.onEventFocus}
            >${bdi(bar.item.title)} <span class="sr-only">${time}</span></button>`;
          })}
          ${overflow.map((count, index) => count ? html`<button type="button" part="all-day-limit" data-active=${String(days[index] === shown)}
            aria-expanded=${this.allDayExpanded ? 'true' : 'false'}
            style=${styleMap({ '--_lr-scheduler-first': String(index + 1), '--_lr-scheduler-lane': String(visibleLanes + 1) })}
            @click=${() => { this.allDayExpanded = !this.allDayExpanded; }}>${this.allDayExpanded
              ? this.localize('showLess')
              : this.localize('calendarEventsOverflow', undefined, { n: getNumberFormat(this.effectiveLocale).format(count) })}</button>` : nothing)}
        </div>
      </div>
      <div part="body" @pointerdown=${this.onPointerDown} @pointermove=${this.onPointerMove}
        @pointerup=${this.onPointerUp} @pointercancel=${this.onPointerCancel} @lostpointercapture=${this.onPointerCancel}>
        <div part="time-gutter" aria-hidden="true">
          ${hours.map(minute => html`<span part="time-label" style=${styleMap({ '--_lr-scheduler-at': String(toFraction(minute)) })}>${this.minuteLabel(minute)}</span>`)}
        </div>
        ${this.editable && cursor ? guard([this.slotGridKey(days, shown, cursor, grid)], () => this.renderSlotGrid(days, shown, cursor, grid)) : nothing}
        <div part="columns">
          ${days.map((day, dayIndex) => {
            const daySegments = segmentsByDayIndex.get(dayIndex) ?? [];
            const offHours = [[rangeStart, business[0]], [business[1], rangeEnd]].filter(([from, to]) => to! > from! && business[1] > business[0]);
            return html`<div part="day-column" data-day=${day} data-active=${String(day === shown)} aria-label=${fullDay.format(dayToUtcDate(day))} role="group">
              ${offHours.map(([from, to]) => html`<span part="off-hours" aria-hidden="true"
                style=${styleMap({ '--_lr-scheduler-at': String(toFraction(from!)), '--_lr-scheduler-length': String(toFraction(to!) - toFraction(from!)) })}></span>`)}
              ${repeat(daySegments, segment => segment.key, segment => {
                const time = this.itemTime(segment.item, false);
                const parts = ['event', segment.preview ? 'event-preview' : '', segment.pending ? 'event-pending' : ''].filter(Boolean).join(' ');
                return html`<!-- hit-area-exempt: the box is the event's time span and overlap column and must paint exactly that extent. -->
                <button type="button" part=${parts} data-event-key=${segment.key} data-day-index=${dayIndex}
                  data-preview=${String(segment.preview)} data-pending=${String(segment.pending)}
                  data-continues-before=${String(segment.continuesBefore)} data-continues-after=${String(segment.continuesAfter)}
                  tabindex=${isTabStop(segment.key, dayIndex) ? '0' : '-1'}
                  style=${styleMap({
                    ...this.eventStyle(segment.item),
                    '--_lr-scheduler-at': String(toFraction(segment.startMinute)),
                    '--_lr-scheduler-length': String(toFraction(segment.endMinute) - toFraction(segment.startMinute)),
                    '--_lr-scheduler-column': String(segment.column),
                    '--_lr-scheduler-span': String(segment.span),
                    '--_lr-scheduler-columns': String(segment.columns),
                  })}
                  @click=${() => this.onEventClick(segment.item)}
                  @keydown=${(event: KeyboardEvent) => this.onEventKeyDown(event, segment.item, dayIndex)}
                  @keyup=${this.onEventKeyUp} @focusout=${this.onEventFocusOut}
                  @focus=${this.onEventFocus}
                >${this.renderEventContent(segment.item, time, fullDay.format(dayToUtcDate(day)), this.editable && !segment.continuesAfter && !segment.item.key.startsWith('new:'))}</button>`;
              })}
              ${showNow && day === today ? html`<span part="now-indicator" aria-hidden="true"
                style=${styleMap({ '--_lr-scheduler-at': String(toFraction(nowMinute)) })}></span>` : nothing}
            </div>`;
          })}
        </div>
      </div>
    </section>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-scheduler': LyraScheduler;
  }
}
