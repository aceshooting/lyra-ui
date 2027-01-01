import { calendarDayOf, calendarDayInstant, calendarRangeValue } from '../../../internal/zoned-calendar-day.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { keyed } from 'lit/directives/keyed.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { activeFocusFromHost, captureOpeningFocus, deepActiveElementIn } from '../../../internal/active-element.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { chevronIcon } from '../../../internal/icons.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { isValidIsoDate, isoWeekNumber } from '../../../internal/calendar-date.js';
import { dateTimeFormat, parseISO, resolveFirstDayOfWeek } from '../../../internal/calendar-core.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { deferredPlaceReady, type DeferredOperationHandle } from '../../../internal/anchored-overlay-runtime.js';
import { resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { composedContains } from '../../../internal/composed-tree.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { DocumentPointerListener } from '../../../internal/document-pointer.js';
import { outsidePressHandler } from '../../../internal/popup-controller.js';
import { awaitLazyChildren, ensureLazyChildren, hasMissingLazyChildren } from '../../../internal/lazy-children.js';
import { LazyPreloadGate, preloadLazyChildren } from '../../../internal/preload-lazy-children.js';
import { renderLoadNotice } from '../../../internal/load-notice.js';
import { loadNoticeStyles } from '../../../internal/load-notice.styles.js';
import { tag } from '../../../internal/prefix.js';
import { declaredDefaultConverter, viewAccessors } from '../../../internal/converters.js';
import { callerFormatted } from '../../../internal/caller-format.js';
import { attachInternalsSafely } from '../../../internal/element-internals.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { REQUEST_OWNED_CHANGE, requestThenCommit } from '../../../internal/request-commit.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import type { DateRange, LyraDatePickerFirstDayOfWeek, LyraDatePickerGranularity } from '../date-picker/date-picker.class.js';
import { styles } from './period-picker.styles.js';
import {
  LYRA_PERIOD_GRANULARITIES,
  formatPeriodValue,
  normalizePeriod,
  parsePeriodValue,
  shiftPeriod,
  type LyraPeriod,
  type LyraPeriodGranularity,
} from './period-picker-value.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_periodPickerAllTime, LYRA_DEFAULT_periodPickerApply, LYRA_DEFAULT_periodPickerCustom, LYRA_DEFAULT_periodPickerDay, LYRA_DEFAULT_periodPickerLabel, LYRA_DEFAULT_periodPickerMonth, LYRA_DEFAULT_periodPickerNext, LYRA_DEFAULT_periodPickerPlaceholder, LYRA_DEFAULT_periodPickerPrevious, LYRA_DEFAULT_periodPickerWeek, LYRA_DEFAULT_periodPickerYear, LYRA_DEFAULT_rangeEnd, LYRA_DEFAULT_rangeStart } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_calendarWeekLabel, LYRA_DEFAULT_retry } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export {
  LYRA_PERIOD_GRANULARITIES,
  formatPeriodValue,
  parsePeriodValue,
  shiftPeriod,
  type LyraPeriod,
  type LyraPeriodGranularity,
} from './period-picker-value.js';

/** Builds the trigger text for a period; return a string to replace the built-in label. */
export type LyraPeriodLabelFormatter = (period: LyraPeriod, defaultLabel: string) => string;

/** Detail of `lr-change-request` and `lr-change`. */
export interface LyraPeriodPickerChangeDetail {
  /** The period string proposed (or committed), for example `month:2026-11`. */
  readonly value: string;
  /** The resolved period `value` names: open `all` bounds filled from `min`/`max`, `to-date` applied. */
  readonly period: LyraPeriod | null;
  /** The period string held before the change. */
  readonly previousValue: string;
  /** The resolved period held before the change. */
  readonly previousPeriod: LyraPeriod | null;
}

export interface LyraPeriodPickerEventMap {
  'lr-change-request': CustomEvent<LyraPeriodPickerChangeDetail>;
  'lr-change': CustomEvent<LyraPeriodPickerChangeDetail>;
}

type PickerGranularity = Exclude<LyraPeriodGranularity, 'all'>;

const LABEL_KEYS = {
  all: 'periodPickerAllTime',
  year: 'periodPickerYear',
  month: 'periodPickerMonth',
  week: 'periodPickerWeek',
  day: 'periodPickerDay',
  custom: 'periodPickerCustom',
} as const;

function parseGranularities(value: unknown): LyraPeriodGranularity[] {
  const list: LyraPeriodGranularity[] = [];
  for (const token of String(value ?? '').toLowerCase().split(/[\s,]+/)) {
    const granularity = LYRA_PERIOD_GRANULARITIES.find((candidate) => candidate === token);
    if (granularity && !list.includes(granularity)) list.push(granularity);
  }
  return list.length > 0 ? list : [...LYRA_PERIOD_GRANULARITIES];
}

/**
 * `<lr-period-picker>` — a dashboard period navigator: previous and next buttons around a trigger
 * that names the current period (`‹ November 2026 ›`). The trigger opens a dialog listing period
 * granularities (All time, Yearly, Monthly, Weekly, Daily, Custom range) beside an
 * `<lr-date-picker>` matching the chosen one: a year grid, a month grid, a week-selecting day
 * grid, a day grid, or a range calendar with editable endpoints and an Apply button for a custom range.
 *
 * `value` is a compact period string: `all`, `year:2026`, `month:2026-11`, `week:2026-11-23` (the
 * week's first day under the effective `first-day-of-week`), `day:2026-11-30` or
 * `custom:2026-01-05/2026-03-01`. Parsing is lenient (prefix case and whitespace are ignored,
 * `yearly`/`monthly`/`weekly`/`daily`/`range` are accepted, a coarser prefix reads the period
 * containing a finer date, a bare `2026`, `2026-11`, `2026-11-30` or `a/b` infers its granularity);
 * anything unreadable means no period. `period` is the same value as an object
 * `{ granularity, start, end }` with inclusive ISO days, where `all` resolves its ends to
 * `min`/`max` (or `null` when unbounded) and `to-date` clamps the end. Commits always write the
 * canonical string. The pure `parsePeriodValue()`, `formatPeriodValue()` and `shiftPeriod()`
 * helpers are exported for persistence and server code.
 *
 * Picking a year, month, week or day commits and closes; All time commits on press; a custom range
 * commits on Apply. Each granularity opens on the period holding the current period's reported end
 * (after `to-date`, clamped to `min`/`max`), and Custom range starts from its reported first and
 * last day, so a year to date switches to its current month and to an applicable range. The previous and next buttons move the period by its own length (a custom
 * range by its length in days), are unavailable for `all`, and stop at `min`/`max`. Each step is
 * announced politely. Escape and an outside press close the dialog and return focus to the
 * trigger; opening focuses the pressed granularity.
 *
 * Not form-associated: like `<lr-date-picker>` it is a navigator for a dashboard's reporting
 * period, not a labelled field, so it has no label/hint/error chrome and dispatches only the
 * library's `lr-change-request`/`lr-change` pair. Persist `value` and restore it by assignment.
 *
 * The date picker registers the first time the dialog opens, and `updateComplete` waits for it.
 * The custom endpoint fields' own value and validity events stay inside. An authored host `aria-label` names the
 * control group and the dialog.
 *
 * @customElement lr-period-picker
 * @event lr-change-request - A step or a pick is about to change `value`; `detail` is
 *   `{ value, period, previousValue, previousPeriod }` with the proposed period. Cancelable:
 *   `preventDefault()` keeps the current value and suppresses `lr-change`; a listener may instead
 *   resolve the request by assigning `value` itself. A listener that disables, removes or adopts the
 *   picker withdraws the request. Programmatic writes request nothing.
 * @event lr-change - `value` changed through a step or a pick; same detail shape.
 * @csspart base - The control group around the three buttons.
 * @csspart previous - The previous-period button.
 * @csspart next - The next-period button.
 * @csspart previous-icon - The wrapper of the previous chevron; mirrored under RTL.
 * @csspart next-icon - The wrapper of the next chevron; mirrored under RTL.
 * @csspart trigger - The button naming the period and opening the dialog.
 * @csspart label - The period text inside the trigger.
 * @csspart caret - The disclosure chevron inside the trigger.
 * @cssprop [--lr-period-picker-popup-max-inline-size=var(--lr-size-36rem)] - Maximum dialog width within the available viewport.
 * @cssprop [--lr-period-picker-panel-min-inline-size=var(--lr-size-20rem)] - Preferred minimum inline size of the calendar panel before stacking below the granularity list.
 * @csspart popup - The positioned dialog.
 * @csspart granularities - The granularity list on the dialog's start side.
 * @csspart granularity - One granularity button.
 * @csspart granularity-pressed - The granularity button whose picker is shown.
 * @csspart panel - The picker side of the dialog.
 * @csspart endpoint - One custom-range `<lr-known-date>` endpoint field.
 * @csspart endpoint-start - The custom-range start `<lr-known-date>` endpoint field.
 * @csspart endpoint-end - The custom-range end `<lr-known-date>` endpoint field.
 * @csspart endpoint-fields - Forwarded `fields` row of a custom-range `<lr-known-date>`.
 * @csspart endpoint-field - Forwarded `field` block of a custom-range `<lr-known-date>`.
 * @csspart endpoint-label - Forwarded `field-label` of a custom-range `<lr-known-date>`.
 * @csspart endpoint-input - Forwarded `field-input` of a custom-range `<lr-known-date>`.
 * @csspart date-picker - The composed `<lr-date-picker>`.
 * @csspart picker-header - Forwarded `header` of the composed `<lr-date-picker>`.
 * @csspart picker-grid - Forwarded `grid` of the composed `<lr-date-picker>`.
 * @csspart picker-day - Forwarded `day` cell of the composed `<lr-date-picker>`.
 * @csspart picker-day-selected - Forwarded `day-selected` cell of the composed `<lr-date-picker>`.
 * @csspart picker-day-today - Forwarded `day-today` cell of the composed `<lr-date-picker>`.
 * @csspart picker-day-range-start - Forwarded `day-range-start` cell of the composed `<lr-date-picker>`.
 * @csspart picker-day-range-end - Forwarded `day-range-end` cell of the composed `<lr-date-picker>`.
 * @csspart picker-day-range-inner - Forwarded `day-range-inner` cell of the composed `<lr-date-picker>`.
 * @csspart picker-view-grid - Forwarded `view-grid` of the composed `<lr-date-picker>`.
 * @csspart picker-view-item - Forwarded `view-item` of the composed `<lr-date-picker>`.
 * @csspart picker-view-item-selected - Forwarded `view-item-selected` of the composed `<lr-date-picker>`.
 * @csspart apply - The Apply button of a custom range.
 * @csspart load-error - Notice that an inner control could not be loaded.
 * @csspart load-retry - Button that loads the missing control again.
 * @cssprop [--lr-period-picker-gap=var(--lr-space-2xs)] - Gap between the buttons.
 * @cssprop [--lr-period-picker-radius=var(--lr-radius)] - Corner radius of every button.
 * @cssprop [--lr-period-picker-hover-bg=var(--lr-color-brand-quiet)] - Hover background of every
 *   button; unset, a pressed granularity mixes its hover from its own fill.
 * @cssprop [--lr-period-picker-pressed-bg=var(--lr-color-brand-quiet)] - Background of the pressed
 *   granularity.
 * @cssprop [--lr-period-picker-pressed-color=var(--lr-color-brand)] - Text color of the pressed
 *   granularity.
 * @cssprop [--lr-period-picker-trigger-inline-size=auto] - Inline size of `[part='trigger']`; set
 *   `100%` for a full-width trigger.
 * @cssprop [--lr-period-picker-trigger-min-inline-size=var(--lr-size-8rem)] - Minimum inline size of
 *   the trigger in a roomy allocation; narrow containers shrink it.
 * @cssprop [--lr-period-picker-trigger-gap=var(--lr-space-xs)] - Gap between the period label and caret inside the trigger.
 * @cssprop [--lr-period-picker-trigger-font-size=inherit] - Font size of the trigger.
 * @cssprop [--lr-period-picker-trigger-font-weight=var(--lr-font-weight-semibold)] - Font weight of
 *   the trigger.
 * @cssprop [--lr-period-picker-control-min-block-size=0px] - Minimum block size of the trigger and
 *   the previous and next buttons; never below the hit-area minimum (`--lr-icon-button-size`).
 * @cssprop [--lr-period-picker-label-white-space=nowrap] - `white-space` of the period label; set
 *   `normal` to wrap a long label.
 * @cssprop [--lr-period-picker-label-line-height=inherit] - Line height of the period label.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Shared floating-surface
 *   fill of the dialog.
 * @cssprop [--lr-overlay-border=var(--lr-color-border)] - Shared floating-surface edge color of the
 *   dialog.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius
 *   of the dialog.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored dialog.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the dialog's
 *   `fixed` default, read from computed style each time it opens. Set it once on `:root`, a theme,
 *   or one clipping ancestor; an unrecognized value falls back to `fixed`.
 * @cssstate open - Matches while the dialog is open.
 * @status experimental
 * @since 34.0.0
 */
export class LyraPeriodPicker extends LyraElement<LyraPeriodPickerEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    calendarWeekLabel: LYRA_DEFAULT_calendarWeekLabel,
    periodPickerAllTime: LYRA_DEFAULT_periodPickerAllTime,
    periodPickerApply: LYRA_DEFAULT_periodPickerApply,
    periodPickerCustom: LYRA_DEFAULT_periodPickerCustom,
    periodPickerDay: LYRA_DEFAULT_periodPickerDay,
    periodPickerLabel: LYRA_DEFAULT_periodPickerLabel,
    periodPickerMonth: LYRA_DEFAULT_periodPickerMonth,
    periodPickerNext: LYRA_DEFAULT_periodPickerNext,
    periodPickerPlaceholder: LYRA_DEFAULT_periodPickerPlaceholder,
    periodPickerPrevious: LYRA_DEFAULT_periodPickerPrevious,
    periodPickerWeek: LYRA_DEFAULT_periodPickerWeek,
    periodPickerYear: LYRA_DEFAULT_periodPickerYear,
    rangeEnd: LYRA_DEFAULT_rangeEnd,
    rangeStart: LYRA_DEFAULT_rangeStart,
    retry: LYRA_DEFAULT_retry,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override properties = {
    ...viewAccessors('period', 'valueAsDate', 'valueAsRange'),
  };

  static override styles = [LyraElement.styles, loadNoticeStyles, styles];

  private readonly valueGuard = new VetoWriteGuard();
  private _value = '';
  /**
   * The period string: `all`, `year:YYYY`, `month:YYYY-MM`, `week:YYYY-MM-DD`, `day:YYYY-MM-DD` or
   * `custom:YYYY-MM-DD/YYYY-MM-DD`. Empty, or anything unreadable, means no period.
   */
  @property({ reflect: true })
  get value(): string {
    return this._value;
  }
  set value(next: string) {
    // Unconditional, including an unchanged value: the guard records that a write happened.
    markVetoGuardWrite(this.valueGuard);
    const old = this._value;
    this._value = typeof next === 'string' ? next : '';
    this.requestUpdate('value', old);
  }

  /**
   * The granularities the dialog offers, in order: a space- or comma-separated subset of `all`,
   * `year`, `month`, `week`, `day` and `custom`. Unknown tokens are ignored; an empty list offers
   * every granularity. Removing the attribute restores the default.
   */
  @property({ converter: declaredDefaultConverter('all year month week day custom') })
  granularities = 'all year month week day custom';
  /** Earliest selectable day as ISO `YYYY-MM-DD`; also the start of `all` and the stop for previous. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) min = '';
  /** Latest selectable day as ISO `YYYY-MM-DD`; also the end of `all` and the stop for next. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) max = '';
  /**
   * Clamps the end of a period containing today (or `max`, when earlier) to that day, and stops
   * stepping and picking there: "month to date", "year to date".
   */
  @property({ type: Boolean, attribute: 'to-date', reflect: true }) toDate = false;
  /** IANA reporting zone for instant accessors and today. Empty uses the browser zone. */
  @property({ attribute: 'time-zone', converter: declaredDefaultConverter('') }) timeZone = '';
  /** ISO day that overrides what counts as today; empty uses the system date. */
  @property({ reflect: true, converter: declaredDefaultConverter('') }) today = '';
  /** First day of a week: `sun`..`sat`, or `auto` to follow the effective locale. Removing the
   *  attribute restores `auto`. */
  @property({ attribute: 'first-day-of-week', reflect: true,
    converter: declaredDefaultConverter<LyraDatePickerFirstDayOfWeek>('auto') })
  firstDayOfWeek: LyraDatePickerFirstDayOfWeek = 'auto';
  /** Shows ISO week numbers beside the weekly picker's day grid. */
  @property({ type: Boolean, attribute: 'with-week-numbers', reflect: true }) withWeekNumbers = false;
  /** Omits the previous and next buttons. Programmatic stepping retains the same bounds. */
  @property({ type: Boolean, attribute: 'without-steps', reflect: true }) withoutSteps = false;
  /** Disables stepping and the dialog. */
  @property({ type: Boolean, reflect: true }) disabled = false;
  /** Replaces the trigger text: called with the resolved period and the built-in label. A formatter
   *  that throws or returns a non-string keeps the built-in label. */
  @property({ attribute: false }) formatLabel?: LyraPeriodLabelFormatter;

  @state() private open = false;
  private openingFocus?: () => boolean;
  private readonly openPreload = new LazyPreloadGate(this);
  private readonly granularityPreload = new LazyPreloadGate(this);
  @state() private draftGranularity: LyraPeriodGranularity = 'month';
  @state() private customDraft = '';

  private readonly popupId = nextId('period-picker-popup');
  private readonly internals = attachInternalsSafely(this);
  private readonly announcer = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly pointer = new DocumentPointerListener(
    this,
    outsidePressHandler(this, {
      overlay: () => this.overlayHandle,
      dismiss: () => this.close(false),
    }),
  );
  private overlayHandle?: OverlayHandle;
  private placement?: DeferredOperationHandle;
  private restoreFocusOnClose = false;

  /** The resolved period `value` names, or `null`. Assigning normalizes and writes `value` silently. */
  get period(): LyraPeriod | null {
    return this.resolvePeriod(this.parse(this.value));
  }
  set period(next: LyraPeriod | null) {
    this.value = formatPeriodValue(normalizePeriod(next, this.firstDay));
  }

  /** First calendar day of the resolved period. Assign an instant to select a day period. */
  get valueAsDate(): Date | null {
    return calendarDayInstant(this.period?.start ?? '', this.timeZone);
  }

  set valueAsDate(next: Date | null) {
    const day = calendarDayOf(next, this.timeZone);
    this.value = day ? 'day:' + day : '';
  }

  /** Resolved period bounds. Named-zone ends include the day's final millisecond.
   * Assign two instants for a custom period, or a start alone for a day period. */
  get valueAsRange(): DateRange {
    const period = this.period;
    return {
      from: calendarDayInstant(period?.start ?? '', this.timeZone),
      to: calendarDayInstant(period?.end ?? '', this.timeZone, 'end'),
    };
  }

  set valueAsRange(next: DateRange) {
    const value = calendarRangeValue(next, this.timeZone);
    this.value = value ? (value.includes('/') ? 'custom:' : 'day:') + value : '';
  }

  private get firstDay(): number {
    return resolveFirstDayOfWeek(this.firstDayOfWeek, this.effectiveLocale);
  }

  private get offered(): LyraPeriodGranularity[] {
    return parseGranularities(this.granularities);
  }

  private resolveDraftGranularity(preferred?: LyraPeriodGranularity): LyraPeriodGranularity {
    const offered = this.offered;
    if (preferred && offered.includes(preferred)) return preferred;
    return offered.find((granularity) => granularity !== 'all') ?? offered[0]!;
  }

  private parse(value: string): LyraPeriod | null {
    return parsePeriodValue(value, this.firstDay);
  }

  private isoBound(value: string): string | null {
    return isValidIsoDate(value) ? value : null;
  }

  private get todayIso(): string {
    if (isValidIsoDate(this.today)) return this.today;
    const now = new Date();
    return calendarDayOf(now, this.timeZone) || calendarDayOf(now, '');
  }

  /** The latest day a period may reach: `max`, further limited to today under `to-date`. */
  private get effectiveMax(): string | null {
    const max = this.isoBound(this.max);
    if (!this.toDate) return max;
    const today = this.todayIso;
    return max && max < today ? max : today;
  }

  private resolvePeriod(period: LyraPeriod | null): LyraPeriod | null {
    if (!period) return null;
    const limit = this.toDate ? this.effectiveMax : null;
    if (period.granularity === 'all') {
      return Object.freeze({ granularity: 'all', start: this.isoBound(this.min), end: limit ?? this.isoBound(this.max) });
    }
    if (limit && period.start && period.end && period.start <= limit && limit < period.end) {
      return Object.freeze({ ...period, end: limit });
    }
    return period;
  }

  private stepTarget(direction: -1 | 1): LyraPeriod | null {
    if (this.disabled) return null;
    const next = shiftPeriod(this.parse(this.value), direction, this.firstDay);
    if (!next?.start || !next.end) return null;
    const min = this.isoBound(this.min);
    const max = this.effectiveMax;
    if (direction < 0 && min && next.end < min) return null;
    if (direction > 0 && max && next.start > max) return null;
    return next;
  }

  /** Moves the period by its own length; `false` when the step is unavailable or was vetoed. */
  step(direction: -1 | 1): boolean {
    const next = this.stepTarget(direction < 0 ? -1 : 1);
    if (!next) return false;
    const before = this.value;
    this.request(next, () => {
      const target = this.stepTarget(direction < 0 ? -1 : 1);
      return target !== null && formatPeriodValue(target) === formatPeriodValue(next);
    });
    if (this.value === before) return false;
    this.announcer.announcePolite(this.labelFor(this.period));
    return true;
  }

  private admitsChoice(next: LyraPeriod): boolean {
    if (!this.offered.includes(next.granularity)) return false;
    if (!next.start || !next.end) return true;
    const min = this.isoBound(this.min);
    const max = this.effectiveMax;
    const custom = next.granularity === 'custom';
    return !(min && (custom ? next.start : next.end) < min) && !(max && (custom ? next.end : next.start) > max);
  }

  /** Emits the request for `next` and commits it unless a listener vetoed or answered it. */
  private request(next: LyraPeriod, admitted = () => this.admitsChoice(next)): boolean {
    const value = formatPeriodValue(next);
    if (value === this.value) return true;
    const detail: LyraPeriodPickerChangeDetail = Object.freeze({
      value,
      period: this.resolvePeriod(next),
      previousValue: this.value,
      previousPeriod: this.period,
    });
    const mark = this.valueGuard.open();
    const wasConnected = this.isConnected;
    const initialDocument = this.ownerDocument;
    requestThenCommit({
      requestDetail: detail,
      emitRequest: (proposed, init: { cancelable: true }) => this.emit('lr-change-request', proposed, init),
      guard: this.valueGuard,
      commit: () => {
        // A listener that disabled, detached or adopted the picker withdrew the request.
        if (this.disabled || this.isConnected !== wasConnected || this.ownerDocument !== initialDocument ||
            !admitted()) return;
        this.value = value;
        this.emit('lr-change', Object.freeze({ ...detail, period: this.period }));
      },
    });
    // A listener that answered the request by writing `value` settled it as surely as the commit.
    return this.valueGuard.touchedSince(mark) || this.value === value;
  }

  private labelFor(period: LyraPeriod | null): string {
    if (!period) return this.localize('periodPickerPlaceholder');
    const label = this.defaultLabel(period);
    // A formatter that throws or returns anything but a string keeps the built-in label.
    const custom = callerFormatted(this.formatLabel, [period, label] as const, () => label);
    return typeof custom === 'string' ? custom : label;
  }

  private defaultLabel(period: LyraPeriod): string {
    if (period.granularity === 'all' || !period.start || !period.end) return this.localize('periodPickerAllTime');
    const locale = this.effectiveLocale;
    const start = parseISO(period.start)!;
    const end = parseISO(period.end)!;
    switch (period.granularity) {
      case 'year':
        return dateTimeFormat(locale, { year: 'numeric' }).format(start);
      case 'month':
        return dateTimeFormat(locale, { year: 'numeric', month: 'long' }).format(start);
      case 'day':
        return dateTimeFormat(locale, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }).format(start);
      case 'week':
        return this.localize('calendarWeekLabel', undefined, {
          number: getNumberFormat(locale).format(isoWeekNumber(start.getFullYear(), start.getMonth() + 1, start.getDate())),
          range: this.rangeText(start, end),
        });
      default:
        return this.rangeText(start, end);
    }
  }

  private rangeText(start: Date, end: Date): string {
    const format = dateTimeFormat(this.effectiveLocale, { year: 'numeric', month: 'short', day: 'numeric' });
    try {
      return format.formatRange(start, end);
    } catch {
      return `${format.format(start)} – ${format.format(end)}`;
    }
  }

  private get triggerElement(): HTMLButtonElement | null {
    return this.renderRoot?.querySelector<HTMLButtonElement>('[part~="trigger"]') ?? null;
  }

  /** Focuses the period trigger while enabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!this.disabled) this.triggerElement?.focus(options);
  }

  /** Releases focus from the currently focused control in the navigator. */
  override blur(): void {
    const active = deepActiveElementIn(this.shadowRoot);
    if (isHtmlElement(active)) active.blur();
  }

  /** Activates the period trigger while enabled. */
  override click(): void {
    if (!this.disabled && !deferClick(this, this, true)) this.triggerElement?.click();
  }

  constructor() {
    super();
    new GlassScrollLayer(this, '[part="popup"]', () => this.open);
  }

  private get popupElement(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>('[part~="popup"]');
  }

  private cancelPendingLoads(): void {
    this.openPreload.cancel();
    this.granularityPreload.cancel();
  }

  private onTriggerKeyDown = (event: KeyboardEvent): void => {
    if (!this.openPreload.active || (event.key !== 'Escape' && event.key !== 'Tab')) return;
    if (event.key === 'Escape') event.preventDefault();
    this.cancelPendingLoads();
  };

  private toggle(): void {
    if (this.open || this.openPreload.active) {
      this.cancelPendingLoads();
      this.close(true);
      return;
    }
    if (this.disabled) return;
    const draft = this.resolveDraftGranularity(this.parse(this.value)?.granularity);
    const openingFocus = captureOpeningFocus(this);
    const needed = draft === 'all' ? [] : draft === 'custom' ? ['date-picker', 'known-date'] : ['date-picker'];
    if (this.openPreload.run(preloadLazyChildren(this, 'period-picker', needed), async () => {
      if (this.disabled || !this.isConnected || this.open) return;
      this.draftGranularity = this.resolveDraftGranularity(this.parse(this.value)?.granularity);
      const bounds = this.reportedBounds;
      this.customDraft = bounds ? `${bounds.start}/${bounds.end}` : '';
      this.openingFocus = openingFocus;
      this.open = true;
      await super.getUpdateComplete();
    })) return;
    this.draftGranularity = draft;
    const bounds = this.reportedBounds;
    this.customDraft = bounds ? `${bounds.start}/${bounds.end}` : '';
    this.openingFocus = openingFocus;
    this.open = true;
  }

  private close(restoreFocus: boolean): void {
    this.cancelPendingLoads();
    if (!this.open) return;
    this.restoreFocusOnClose ||= restoreFocus;
    this.open = false;
  }

  /**
   * The current period's reported bounds (open `all` ends filled, `to-date` applied) clamped to
   * `min` and the effective max, or `null` when unbounded or wholly outside them. Drafts for every
   * granularity start from these, so a switch never lands past the reported end.
   */
  private get reportedBounds(): { start: string; end: string } | null {
    const period = this.period;
    if (!period?.start || !period.end) return null;
    const min = this.isoBound(this.min);
    const max = this.effectiveMax;
    const start = min && period.start < min ? min : period.start;
    const end = max && period.end > max ? max : period.end;
    return start <= end ? { start, end } : null;
  }

  private choose(granularity: LyraPeriodGranularity): void {
    this.granularityPreload.cancel();
    if (granularity === 'custom' && this.draftGranularity !== 'custom' && this.granularityPreload.run(
      preloadLazyChildren(this, 'period-picker', ['known-date']),
      async () => {
        if (!this.open || this.disabled || !this.isConnected || !this.offered.includes('custom')) return;
        this.draftGranularity = 'custom';
        await super.getUpdateComplete();
      },
    )) return;
    if (granularity !== 'all') {
      this.draftGranularity = granularity;
      return;
    }
    if (this.request(this.parse('all')!)) this.close(true);
  }

  /** @internal The calendar asks here before it writes its value; only this picker raises a request. */
  [REQUEST_OWNED_CHANGE](control: Element, proposed: unknown): boolean | undefined {
    if (!control.matches('[part~="date-picker"]')) return undefined;
    const value = String(proposed);
    if (this.draftGranularity === 'custom') {
      // The range calendar keeps its own pending pick; Apply commits it.
      const [start, end] = this.customDraft.split('/');
      this.customDraft = !start && end && !value.includes('/') ? `${value}/${end}` : value;
      return true;
    }
    const next = this.parse(`${this.draftGranularity}:${value}`);
    if (next && this.request(next)) this.close(true);
    return false;
  }

  private get customPeriod(): LyraPeriod | null {
    const [start, end] = this.customDraft.split('/');
    const min = this.isoBound(this.min);
    const max = this.effectiveMax;
    if (!start || !end || start > end || (min && start < min) || (max && end > max)) return null;
    return this.parse(`custom:${this.customDraft}`);
  }

  private editEndpoint(event: CustomEvent<{ value: string }>, editingStart: boolean): void {
    event.stopPropagation();
    const [start = '', end = ''] = this.customDraft.split('/');
    const { value } = event.detail;
    this.customDraft = editingStart ? `${value}/${end}` : `${start}/${value}`;
  }

  private renderEndpoints(): TemplateResult {
    const [start = '', end = ''] = this.customDraft.split('/');
    const knownDate = unsafeStatic(tag('known-date'));
    return html`<div class="endpoints" @input=${this.stopPickerEvent} @change=${this.stopPickerEvent}
      @lr-change=${this.stopPickerEvent} @lr-invalid=${this.stopPickerEvent}
      @focus=${this.stopPickerEvent} @blur=${this.stopPickerEvent}>
      ${[true, false].map((editingStart) => staticHtml`<${knownDate}
        part=${editingStart ? 'endpoint endpoint-start' : 'endpoint endpoint-end'}
        exportparts="fields:endpoint-fields,field:endpoint-field,field-label:endpoint-label,field-input:endpoint-input"
        label=${this.localize(editingStart ? 'rangeStart' : 'rangeEnd')}
        .locale=${this.renderMessageLocale}
        .strings=${this.strings}
        min=${this.isoBound(this.min) ?? nothing}
        max=${this.effectiveMax ?? nothing}
        .value=${live(editingStart ? start : end)}
        @lr-input=${(event: CustomEvent<{ value: string }>) => this.editEndpoint(event, editingStart)}
      ></${knownDate}>`)}
    </div>`;
  }

  private apply(): void {
    const next = this.customPeriod;
    if (next && this.request(next)) this.close(true);
  }

  /** The composed date picker's own value and navigation events stay inside this control. */
  private stopPickerEvent = (event: Event): void => {
    event.stopPropagation();
  };

  protected override getUpdateComplete(): Promise<boolean> {
    // Includes the date picker's first registration, which starts when the dialog opens.
    return awaitLazyChildren(this, super.getUpdateComplete());
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.disabled) {
      this.cancelPendingLoads();
      if (this.open) this.open = false;
    }
    if (this.open && changed.has('granularities')) {
      this.draftGranularity = this.resolveDraftGranularity(this.draftGranularity);
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.open) ensureLazyChildren(this, 'period-picker', true);
    if (!changed.has('open')) return;
    setCustomState(this.internals, 'open', this.open);
    if (this.open) this.attachPopup();
    else if (changed.get('open') === true) this.detachPopup(this.restoreFocusOnClose);
    this.restoreFocusOnClose = false;
  }

  private attachPopup(): void {
    const trigger = this.triggerElement;
    const popup = this.popupElement;
    if (!trigger || !popup || !this.isConnected) return;
    this.pointer.bind();
    const placement = deferredPlaceReady(trigger, popup, {
      placement: rtlAwarePlacement('bottom-start', this),
      offset: 4,
      strategy: resolveEffectivePositioningStrategy(this, undefined, 'fixed'),
    });
    this.placement = placement;
    this.overlayHandle = activateNonmodalOverlay({
      host: this,
      panel: () => this.popupElement,
      restoreFocusTo: () => this.triggerElement,
      preferredInitialFocus: () =>
        this.renderRoot.querySelector<HTMLElement>('[part~="granularity-pressed"]'),
      onEscape: () => this.close(true),
      onBackdrop: () => this.close(false),
    });
    void placement.ready.then((positioned) => {
      if (this.placement !== placement || !this.open) return;
      // A failed placement leaves the dialog concealed; close it rather than strand an invisible
      // open dialog on the overlay stack.
      if (!positioned) this.close(false);
      else if (this.openingFocus?.()) this.overlayHandle?.focusInitial();
    });
  }

  private detachPopup(restoreFocus: boolean): void {
    this.pointer.unbind();
    this.placement?.();
    this.placement = undefined;
    // The popup has already left the tree, so focus inside it has fallen to the body; an outside
    // press restores focus only when nothing else took it.
    const active = activeFocusFromHost(this);
    const focusLost = active === null || active === this.ownerDocument.body || composedContains(this, active);
    this.overlayHandle?.deactivate({ restoreFocus: restoreFocus || focusLost });
    this.overlayHandle = undefined;
  }

  override disconnectedCallback(): void {
    this.cancelPendingLoads();
    this.pointer.unbind();
    this.placement?.();
    this.placement = undefined;
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.openingFocus = undefined;
    this.restoreFocusOnClose = false;
    this.open = false;
    setCustomState(this.internals, 'open', false);
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    this.cancelPendingLoads();
    super.adoptedCallback();
    this.announcer.adopted();
    this.pointer.unbind();
    this.placement?.();
    this.placement = undefined;
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = undefined;
    this.openingFocus = undefined;
    this.restoreFocusOnClose = false;
    this.open = false;
    setCustomState(this.internals, 'open', false);
    if (this.hasAttribute('open')) this.removeAttribute('open');
  }

  override render(): TemplateResult {
    const current = this.parse(this.value);
    const label = this.labelFor(this.resolvePeriod(current));
    const name = hostAriaLabel(this) ?? this.localize('periodPickerLabel');
    return html`<div part="base" role="group" aria-label=${name}>
      ${this.withoutSteps ? nothing : html`<button
        part="previous"
        type="button"
        aria-label=${this.localize('periodPickerPrevious')}
        ?disabled=${!this.stepTarget(-1)}
        @click=${() => this.step(-1)}
      ><span part="previous-icon" aria-hidden="true">${chevronIcon()}</span></button>`}
      <button
        part="trigger"
        type="button"
        aria-haspopup="dialog"
        aria-expanded=${this.open ? 'true' : 'false'}
        aria-controls=${this.open ? this.popupId : nothing}
        ?disabled=${this.disabled}
        @click=${this.toggle}
        @keydown=${this.onTriggerKeyDown}
      ><span part="label">${label}</span><span part="caret" aria-hidden="true">${chevronIcon()}</span></button>
      ${this.withoutSteps ? nothing : html`<button
        part="next"
        type="button"
        aria-label=${this.localize('periodPickerNext')}
        ?disabled=${!this.stepTarget(1)}
        @click=${() => this.step(1)}
      ><span part="next-icon" aria-hidden="true">${chevronIcon()}</span></button>`}
      ${this.open ? this.renderPopup(name) : nothing}
    </div>`;
  }

  private renderPopup(name: string): TemplateResult {
    const draft = this.draftGranularity;
    return html`<div part="popup" data-lr-glass-surface="scroll" id=${this.popupId} role="dialog" aria-label=${name}>
      <span class="glass-scroll-layer" aria-hidden="true"></span>
      <div part="granularities">
        ${this.offered.map((granularity) => {
          const pressed = granularity === draft;
          return html`<button
            part=${pressed ? 'granularity granularity-pressed' : 'granularity'}
            type="button"
            aria-pressed=${pressed ? 'true' : 'false'}
            data-granularity=${granularity}
            @click=${() => this.choose(granularity)}
          >${this.localize(LABEL_KEYS[granularity])}</button>`;
        })}
      </div>
      ${draft === 'all' ? nothing : keyed(draft, this.renderPanel(draft))}
    </div>`;
  }

  private renderPanel(draft: PickerGranularity): TemplateResult {
    const current = this.parse(this.value);
    const custom = draft === 'custom';
    const pickerGranularity: LyraDatePickerGranularity = custom ? 'day' : draft;
    let pickerValue = '';
    if (custom) pickerValue = this.customPeriod ? this.customDraft : this.customDraft.split('/')[0]!;
    else {
      // The draft is the period of this granularity holding the reported end.
      const anchor = this.reportedBounds?.end ?? (current?.granularity === draft ? current.start : null);
      const week = anchor && draft === 'week' ? this.parse(`week:${anchor}`) : null;
      if (anchor) {
        pickerValue = draft === 'year' ? anchor.slice(0, 4) : draft === 'month' ? anchor.slice(0, 7) : week ? `${week.start}/${week.end}` : anchor;
      }
    }
    const datePicker = unsafeStatic(tag('date-picker'));
    return staticHtml`<div part="panel">
      ${hasMissingLazyChildren(this) ? renderLoadNotice((key) => this.localize(key), () => { this.requestUpdate(); }, () => this.renderRoot.querySelector<HTMLElement>('[part="date-picker"]'), () => this.disabled) : nothing}
      ${custom ? this.renderEndpoints() : nothing}
      <${datePicker}
        part="date-picker"
        exportparts="header:picker-header,grid:picker-grid,day:picker-day,day-selected:picker-day-selected,day-today:picker-day-today,day-range-start:picker-day-range-start,day-range-end:picker-day-range-end,day-range-inner:picker-day-range-inner,view-grid:picker-view-grid,view-item:picker-view-item,view-item-selected:picker-view-item-selected"
        frame="plain"
        caption-layout="dropdown"
        granularity=${pickerGranularity}
        mode=${custom ? 'range' : 'single'}
        .value=${pickerValue}
        focused-date=${pickerValue ? nothing : current?.start ?? nothing}
        min=${this.min || nothing}
        max=${this.effectiveMax ?? nothing}
        today=${this.today || nothing}
        .timeZone=${this.timeZone}
        .locale=${this.renderMessageLocale}
        first-day-of-week=${this.firstDayOfWeek || 'auto'}
        ?with-week-numbers=${this.withWeekNumbers && draft === 'week'}
        .strings=${this.strings}
        @lr-input=${this.stopPickerEvent}
        @lr-change=${this.stopPickerEvent}
        @input=${this.stopPickerEvent}
        @change=${this.stopPickerEvent}
        @lr-focus-day=${this.stopPickerEvent}
        @lr-view-change=${this.stopPickerEvent}
        @lr-clear=${this.stopPickerEvent}
      ></${datePicker}>
      ${custom
        ? html`<button part="apply" type="button" ?disabled=${!this.customPeriod} @click=${this.apply}
            >${this.localize('periodPickerApply')}</button>`
        : nothing}
    </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-period-picker': LyraPeriodPicker;
  }
}
