import { html, nothing, type TemplateResult } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { isoWeekNumber } from '../../../internal/calendar-date.js';
import { chevronIcon } from '../../../internal/icons.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraSize } from '../../../internal/variants.js';
import {
  addMonths,
  dateTimeFormat,
  formatISO,
  isSameDay,
  localDate,
  monthMatrix,
  monthTitle,
  parseISO,
  type CalendarMode,
} from './calendar-core.js';
import type { DatePickerView, ViewPeriod } from './date-picker-navigation.js';
import type { CanonicalDateRangePreset, LyraDateRangePreset } from './date-range-presets.js';

/** Most years the year select lists on each side of the shown year, within `min`/`max`. */
const CAPTION_YEAR_WINDOW = 100;

type DatePickerCaptionLayout = 'label' | 'dropdown' | 'dropdown-months' | 'dropdown-years';

export interface DatePickerRange {
  from: Date | null;
  to: Date | null;
}

interface DatePickerTimes {
  readonly startTime: string;
  readonly endTime: string;
}

export interface ResolvedDatePreset {
  readonly from: Date | null;
  readonly to: Date | null;
  readonly startTime: string;
  readonly endTime: string;
  readonly openBounds: boolean;
}

/** Per-render facts shared by every day cell. */
export interface WeekRenderContext {
  readonly numberFormat: Intl.NumberFormat;
  readonly week: boolean;
  readonly anchor: Date | null;
  readonly preview: ViewPeriod | null;
}

export interface DatePickerDelegationHost {
  readonly readonly: boolean;
  readonly disabled: boolean;
  readonly value: string;
  readonly effectiveMode: CalendarMode;
  readonly effectiveGranularity: string;
  readonly selection: DatePickerRange;
  readonly rangePreview: Date | null;
  readonly presets: readonly LyraDateRangePreset[];
  readonly setRangePreview: (date: Date | null) => void;
  readonly selectDate: (date: Date) => void;
  readonly onDayFocus: (date: Date) => void;
  readonly onDaySlotChange: (event: Event) => void;
  readonly selectWeekRow: (week: readonly Date[]) => void;
  readonly pickViewItem: (date: Date) => void;
  readonly onViewItemFocus: (date: Date) => void;
  readonly applyPresetIndex: (index: number) => void;
}

function weekFromStart(start: Date): Date[] {
  return Array.from({ length: 7 }, (_, offset) =>
    localDate(start.getFullYear(), start.getMonth(), start.getDate() + offset),
  );
}

/**
 * Installs delegated event listeners once on the date picker's render root, replacing ~170+
 * per-day-cell, per-week-number, per-view-item, and per-preset listeners. Capture-phase listeners
 * handle non-bubbling `focus`, `pointerenter`, and `pointerleave` identically for real browser
 * interaction and direct synthetic dispatches on individual cells.
 */
export function installDatePickerDelegation(
  root: EventTarget,
  getHost: () => DatePickerDelegationHost,
): void {
  root.addEventListener('click', (event) => {
    const target = event.target;
    if (!target || typeof (target as Element).closest !== 'function') return;
    const element = target as Element;
    const host = getHost();
    const dayButton = element.closest<HTMLButtonElement>('[part~="day"][data-date]');
    if (dayButton) {
      if (dayButton.disabled) return;
      const date = parseISO(dayButton.dataset['date']!);
      if (date) host.selectDate(date);
      return;
    }
    const weekNumber = element.closest<HTMLElement>('[part="weeknumber"][data-week-start]');
    if (weekNumber) {
      const start = parseISO(weekNumber.dataset['weekStart']!);
      if (start) host.selectWeekRow(weekFromStart(start));
      return;
    }
    const viewButton = element.closest<HTMLButtonElement>('[part~="view-item"][data-view-start]');
    if (viewButton) {
      if (viewButton.disabled) return;
      const start = parseISO(viewButton.dataset['viewStart']!);
      if (start) host.pickViewItem(start);
      return;
    }
    const presetButton = element.closest<HTMLButtonElement>('[part="preset-button"][data-preset-index]');
    if (presetButton) {
      if (presetButton.disabled) return;
      const index = Number(presetButton.dataset['presetIndex']);
      if (Number.isInteger(index) && index >= 0) host.applyPresetIndex(index);
    }
  });

  root.addEventListener('focus', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target || typeof target.getAttribute !== 'function') return;
    const dateAttr = target.getAttribute('data-date');
    if (dateAttr !== null) {
      const date = parseISO(dateAttr);
      if (date) getHost().onDayFocus(date);
      return;
    }
    const viewStart = target.getAttribute('data-view-start');
    if (viewStart !== null) {
      const start = parseISO(viewStart);
      if (start) getHost().onViewItemFocus(start);
    }
  }, true);

  root.addEventListener('pointerenter', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target || typeof target.getAttribute !== 'function') return;
    const host = getHost();
    const dateAttr = target.getAttribute('data-date');
    if (dateAttr !== null) {
      if (host.readonly || host.disabled) return;
      const week = host.effectiveGranularity === 'week';
      const { from, to } = host.selection;
      const pendingRange = host.effectiveMode === 'range' && Boolean(from) && !to && !host.value.endsWith('/');
      if (!week && !pendingRange) return;
      const date = parseISO(dateAttr);
      if (date) host.setRangePreview(date);
      return;
    }
    const weekStart = target.getAttribute('data-week-start');
    if (weekStart !== null && target.hasAttribute('data-selectable')) {
      const start = parseISO(weekStart);
      if (start) host.setRangePreview(start);
    }
  }, true);

  root.addEventListener('pointerleave', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target || typeof target.hasAttribute !== 'function') return;
    if (target.hasAttribute('data-date') || target.hasAttribute('data-week-start')) {
      const host = getHost();
      if (host.rangePreview) host.setRangePreview(null);
    }
  }, true);

  root.addEventListener('slotchange', (event) => {
    const target = event.target as HTMLSlotElement | null;
    if (target && target.localName === 'slot' && target.name.startsWith('day-')) {
      getHost().onDaySlotChange(event);
    }
  });
}

/** Internal hook allowing `<lr-date-input>` to sync dynamic day slots synchronously before awaiting updateComplete. */
export const SYNC_DAY_SLOTS = Symbol('lyra.datePicker.syncDaySlots');

const DAY_SLOT_RE = /^day-\d{4}-\d{2}-\d{2}$/;

/**
 * Tracks direct light-DOM children declaring `slot="day-YYYY-MM-DD"` so `<lr-date-picker>` mounts
 * named `<slot>` elements only for dates with slotted content instead of 42–84 empty slots.
 */
export class DatePickerDaySlotTracker {
  readonly mountedDays = new Set<string>();
  readonly slottedDays = new Set<string>();
  private observer?: MutationObserver;
  private observedChildren = new Set<Element>();

  constructor(
    private readonly host: HTMLElement,
    private readonly onChange: () => void,
  ) {}

  sync(): boolean {
    const next = new Set<string>();
    const children = this.host.children;
    if (children) {
      for (let i = 0; i < children.length; i += 1) {
        const slotName = children[i]!.getAttribute('slot') ?? '';
        if (DAY_SLOT_RE.test(slotName)) next.add(slotName.slice(4));
      }
    }
    let changed = next.size !== this.mountedDays.size;
    if (!changed) {
      for (const iso of next) {
        if (!this.mountedDays.has(iso)) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return false;
    this.mountedDays.clear();
    for (const iso of next) this.mountedDays.add(iso);
    for (const iso of [...this.slottedDays]) {
      if (!this.mountedDays.has(iso)) this.slottedDays.delete(iso);
    }
    return true;
  }

  onSlotChange(event: Event): void {
    const slot = event.target as HTMLSlotElement;
    const iso = slot.name.slice('day-'.length);
    const filled = slot.assignedNodes().length > 0;
    if (filled === this.slottedDays.has(iso)) return;
    if (filled) this.slottedDays.add(iso);
    else this.slottedDays.delete(iso);
    this.onChange();
  }

  connect(): void {
    const Observer = this.host.ownerDocument.defaultView?.MutationObserver;
    if (!Observer) return;
    this.disconnect();
    this.observer = new Observer(() => {
      this.observeDirectChildren();
      if (this.sync()) this.onChange();
    });
    this.observer.observe(this.host, { childList: true });
    this.observeDirectChildren();
  }

  disconnect(): void {
    this.observer?.disconnect();
    this.observer = undefined;
    this.observedChildren.clear();
  }

  private observeDirectChildren(): void {
    const observer = this.observer;
    if (!observer) return;
    const children = this.host.children;
    if (!children) return;
    for (let i = 0; i < children.length; i += 1) {
      const child = children[i]!;
      if (this.observedChildren.has(child)) continue;
      this.observedChildren.add(child);
      observer.observe(child, { attributes: true, attributeFilter: ['slot'] });
    }
    if (this.observedChildren.size > children.length) {
      for (const prev of [...this.observedChildren]) {
        if (prev.parentNode !== this.host) this.observedChildren.delete(prev);
      }
    }
  }
}

interface DatePickerDayTemplateHost {
  readonly withOutsideDays: boolean;
  readonly readonly: boolean;
  readonly disabled: boolean;
  readonly effectiveMode: CalendarMode;
  readonly value: string;
  readonly rangePreview: Date | null;
  readonly focusedDateValue: Date | null;
  readonly daySlotNames: ReadonlySet<string>;
  readonly slottedDays: ReadonlySet<string>;
  readonly dayContent?: (date: Date) => unknown;
  readonly isDisabled: (date: Date, min: Date | null, max: Date | null, today: Date) => boolean;
  readonly isVisibleDate: (date: Date) => boolean;
}

export interface DatePickerMonthTemplateHost extends DatePickerDayTemplateHost {
  readonly viewDate: Date;
  readonly visibleMonths: 1 | 2;
  readonly titleIds: readonly string[];
  readonly titleDescriptionId: string;
  readonly captionLayout: DatePickerCaptionLayout;
  readonly effectiveLocale: string;
  readonly min: string;
  readonly max: string;
  readonly withWeekNumbers: boolean;
  readonly previousLabel: string;
  readonly previousLabelAuthored: boolean;
  readonly nextLabel: string;
  readonly nextLabelAuthored: boolean;
  readonly localize: (key: string) => string;
  readonly viewPeriodDisabled: (start: Date, end: Date) => boolean;
  readonly onNav: (delta: number) => void;
  readonly onAdvanceView: () => void;
  readonly onMoveCaption: (event: Event, year: boolean) => void;
  readonly onGridKey: (event: KeyboardEvent) => void;
}

export interface DatePickerViewTemplateHost {
  readonly effectiveView: DatePickerView;
  readonly effectiveLocale: string;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly previousLabel: string;
  readonly previousLabelAuthored: boolean;
  readonly nextLabel: string;
  readonly nextLabelAuthored: boolean;
  readonly selectedFrom: Date | null;
  readonly periods: readonly ViewPeriod[];
  readonly focused: Date | null;
  readonly localize: (key: string) => string;
  readonly viewPeriodDisabled: (start: Date, end: Date) => boolean;
  readonly onNavView: (delta: number) => void;
  readonly onAdvanceView: () => void;
  readonly onViewGridKey: (event: KeyboardEvent) => void;
}

export interface DatePickerPresetsTemplateHost {
  readonly presets: readonly CanonicalDateRangePreset[];
  readonly presetsPlacement: 'top' | 'start';
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly value: string;
  readonly appliedPreset?: LyraDateRangePreset;
  readonly rangeTimes?: DatePickerTimes;
  readonly resolvePreset: (preset: CanonicalDateRangePreset) => ResolvedDatePreset | null;
  readonly serializePreset: (resolved: ResolvedDatePreset) => string;
}

export interface DatePickerTimesTemplateHost {
  readonly rangeTimes: DatePickerTimes;
  readonly disabled: boolean;
  readonly readonly: boolean;
  readonly size: LyraSize;
  readonly locale: string;
  readonly strings?: Readonly<LyraLocaleStrings>;
  readonly localize: (key: string) => string;
  readonly onEditTime: (event: CustomEvent<{ value: string }>, field: keyof DatePickerTimes) => void;
}

function renderDatePickerDay(
  host: DatePickerDayTemplateHost,
  date: Date,
  shownMonth: number,
  selection: DatePickerRange,
  min: Date | null,
  max: Date | null,
  today: Date,
  rowHasVisibleDay: boolean,
  fallbackFocusDate: Date | null,
  dayLabelFmt: Intl.DateTimeFormat,
  weekContext: WeekRenderContext,
): TemplateResult {
  const outside = date.getMonth() !== shownMonth;
  if (date.getFullYear() < 0 || date.getFullYear() > 9999 || (outside && !host.withOutsideDays)) {
    return html`<span
      part="day-placeholder"
      role="gridcell"
      aria-hidden=${rowHasVisibleDay ? 'true' : nothing}
    ></span>`;
  }
  const week = weekContext.week;
  const { from, to } = selection;
  const disabled = host.isDisabled(date, min, max, today);
  const isToday = isSameDay(date, today);
  const isStart = Boolean(from && isSameDay(date, from));
  const isEnd = Boolean(to && isSameDay(date, to));
  const rangeLike = week || host.effectiveMode === 'range';
  const selected = rangeLike ? isStart || isEnd : isStart;
  const inRange = Boolean(rangeLike && from && to && date > from && date < to);
  const inSpan = week && from !== null && to !== null && date >= from && date <= to;
  let inRangePreview = false;
  const pendingRange = host.effectiveMode === 'range' && Boolean(from) && !to && !host.value.endsWith('/');
  const previews = !host.readonly && !host.disabled && (week || pendingRange);
  if (week) {
    const preview = weekContext.preview;
    inRangePreview = preview !== null && date >= preview.start && date <= preview.end && !inSpan;
  } else if (previews && from && host.rangePreview) {
    const start = host.rangePreview < from ? host.rangePreview : from;
    const end = host.rangePreview < from ? from : host.rangePreview;
    inRangePreview = date >= start && date <= end && !isSameDay(date, from);
  }
  const outsideDuplicate = outside && host.isVisibleDate(date);
  const focusedDate = host.focusedDateValue;
  const anchor = week ? weekContext.anchor : from;
  const focused = outsideDuplicate
    ? false
    : focusedDate != null
      ? isSameDay(date, focusedDate)
      : anchor && isSameDay(date, anchor) && !disabled
        ? true
        : !anchor && fallbackFocusDate != null && isSameDay(date, fallbackFocusDate);

  const parts = ['day'];
  if (disabled) parts.push('day-disabled');
  if (date.getDay() === 0 || date.getDay() === 6) parts.push('day-weekend');
  if (outside) parts.push('day-outside');
  if (isToday) parts.push('day-today');
  if (selected) parts.push('day-selected');
  if (isStart && rangeLike) parts.push('day-range-start');
  if (isEnd) parts.push('day-range-end');
  if (inRange) parts.push('day-range-inner');
  if (inRangePreview) parts.push('day-range-preview');

  let content: unknown = weekContext.numberFormat.format(date.getDate());
  let customContent = false;
  try {
    const rendered = host.dayContent?.(new Date(date.getTime()));
    if (rendered != null) {
      content = rendered;
      customContent = rendered !== '';
    }
  } catch {
    // Keep the localized built-in digit projection when caller content fails.
  }
  const iso = formatISO(date);
  const hasDaySlot = host.daySlotNames.has(iso);
  customContent ||= hasDaySlot && host.slottedDays.has(iso);
  const fullDate = dayLabelFmt.format(date);

  if (!hasDaySlot && !customContent) {
    return html`<button
      part=${parts.join(' ')}
      role="gridcell"
      data-date=${iso}
      aria-current=${isToday && !outsideDuplicate ? 'date' : nothing}
      aria-selected=${selected || inSpan ? 'true' : 'false'}
      aria-label=${fullDate}
      tabindex=${focused ? '0' : '-1'}
      ?disabled=${disabled}
    ><span part="day-label">${content}</span></button>`;
  }

  return html`<button
    part=${parts.join(' ')}
    role="gridcell"
    data-date=${iso}
    aria-current=${isToday && !outsideDuplicate ? 'date' : nothing}
    aria-selected=${selected || inSpan ? 'true' : 'false'}
    aria-label=${customContent ? nothing : fullDate}
    tabindex=${focused ? '0' : '-1'}
    ?disabled=${disabled}
  ><span part="day-label">${hasDaySlot
    ? html`<slot name=${`day-${iso}`}>${content}</slot>`
    : content}</span>${customContent ? html` <span class="sr-only">${fullDate}</span>` : nothing}</button>`;
}

function renderDatePickerCaption(
  host: DatePickerMonthTemplateHost,
  isFirst: boolean,
  year: number,
  month: number,
  titleId: string | undefined,
): TemplateResult {
  const layout = host.captionLayout;
  const title = monthTitle(year, month, host.effectiveLocale);
  if (layout === 'label' || !isFirst) {
    return html`<button
      part="title"
      id=${titleId ?? nothing}
      type="button"
      aria-describedby=${host.titleDescriptionId}
      ?disabled=${host.disabled}
      @click=${host.onAdvanceView}
      ><span part="month-label">${title}</span><span class="caret" aria-hidden="true"></span></button
    >`;
  }
  const monthFormat = dateTimeFormat(host.effectiveLocale, { month: 'long' });
  const yearFormat = dateTimeFormat(host.effectiveLocale, { year: 'numeric' });
  const shown = localDate(year, month, 1);
  const months = layout === 'dropdown-years'
    ? html`<span part="month-label" aria-hidden="true">${monthFormat.format(shown)}</span>`
    : html`<select
        part="month-select"
        aria-label=${host.localize('knownDateMonth')}
        ?disabled=${host.disabled}
        @change=${(event: Event) => host.onMoveCaption(event, false)}
      >
        ${Array.from({ length: 12 }, (_, index) => {
          const start = localDate(year, index, 1);
          return html`<option
            value=${index}
            .selected=${liveBooleanProperty(index === month)}
            ?disabled=${host.viewPeriodDisabled(start, localDate(year, index + 1, 0))}
          >${monthFormat.format(start)}</option>`;
        })}
      </select>`;
  let years = html`<span part="month-label" aria-hidden="true">${yearFormat.format(shown)}</span>`;
  if (layout !== 'dropdown-months') {
    const min = parseISO(host.min);
    const max = parseISO(host.max);
    const lowest = min?.getFullYear() ?? 0;
    const highest = Math.max(lowest, max?.getFullYear() ?? 9999);
    const centre = Math.min(Math.max(year, lowest), highest);
    const first = Math.max(lowest, centre - CAPTION_YEAR_WINDOW);
    const last = Math.min(highest, centre + CAPTION_YEAR_WINDOW);
    years = html`<select
      part="year-select"
      aria-label=${host.localize('knownDateYear')}
      ?disabled=${host.disabled}
      @change=${(event: Event) => host.onMoveCaption(event, true)}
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
          ?disabled=${host.viewPeriodDisabled(start, localDate(value, 11, 31))}
        >${yearFormat.format(start)}</option>`;
      })}
    </select>`;
  }
  return html`<div class="caption">
    <span class="sr-only caption-title" id=${titleId ?? nothing}>${title}</span>${months}${years}
  </div>`;
}

export function renderDatePickerMonth(
  host: DatePickerMonthTemplateHost,
  offset: number,
  selection: DatePickerRange,
  min: Date | null,
  max: Date | null,
  today: Date,
  fdow: number,
  labels: readonly string[],
  fallbackFocusDate: Date | null,
  dayLabelFmt: Intl.DateTimeFormat,
  weekContext: WeekRenderContext,
): TemplateResult {
  const base = addMonths(host.viewDate, offset);
  const year = base.getFullYear();
  const month = base.getMonth();
  const matrix = monthMatrix(year, month, fdow);
  const isFirst = offset === 0;
  const isLast = offset === host.visibleMonths - 1;
  const titleId = host.titleIds[offset];

  return html`<div part="month">
    <div part="header">
      <slot name="header">
        <div part="nav">
          ${isFirst
            ? html`<button
                part="previous"
                type="button"
                aria-label=${host.previousLabelAuthored ? host.previousLabel : host.localize('previousMonth')}
                ?disabled=${host.disabled}
                @click=${() => host.onNav(-1)}
              >
                <span aria-hidden="true" inert
                  ><slot name="previous-icon">${chevronIcon()}</slot></span
                >
              </button>`
            : html`<span></span>`}
          ${renderDatePickerCaption(host, isFirst, year, month, titleId)}
          ${isLast
            ? html`<button
                part="next"
                type="button"
                aria-label=${host.nextLabelAuthored ? host.nextLabel : host.localize('nextMonth')}
                ?disabled=${host.disabled}
                @click=${() => host.onNav(1)}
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
      <div part="weekdays">${labels.map((label) => html`<span part="weekday">${label}</span>`)}</div>
      <div class="calendar-body">
        ${host.withWeekNumbers
          ? html`<div part="weeknumbers" aria-hidden="true">${matrix.map((week) => {
              const selectable = weekContext.week && !host.readonly && !host.disabled &&
                week.some((date) => !host.isDisabled(date, min, max, today));
              return html`<span part="weeknumber"
                  data-week-start=${formatISO(week[0]!)}
                  ?data-selectable=${selectable}
                  >${weekContext.numberFormat.format(isoWeekNumber(week[0]!.getFullYear(), week[0]!.getMonth() + 1, week[0]!.getDate()))}</span
                >`;
            })}</div>`
          : nothing}
        <div
          part="grid"
          role="grid"
          aria-labelledby=${titleId}
          aria-readonly=${host.readonly ? 'true' : 'false'}
          @keydown=${host.onGridKey}
        >${matrix.map((week) => {
          const rowHasVisibleDay = week.some((d) => d.getMonth() === month);
          return html`<div part="week" role="row">${week.map((d) =>
            renderDatePickerDay(
              host,
              d,
              month,
              selection,
              min,
              max,
              today,
              rowHasVisibleDay,
              fallbackFocusDate,
              dayLabelFmt,
              weekContext,
            ),
          )}</div>`;
        })}</div>
      </div>
    </div>
  </div>`;
}

export function renderDatePickerView(host: DatePickerViewTemplateHost, today: Date): TemplateResult {
  const view = host.effectiveView;
  const periods = host.periods;
  const pageStart = periods[0]!.start;
  const yearFormatter = dateTimeFormat(host.effectiveLocale, { year: 'numeric' });
  const monthFormatter = dateTimeFormat(host.effectiveLocale, { month: 'short' });
  const yearRange = (start: Date, end: Date) => yearFormatter.formatRange(start, end);
  let title = '';
  let items: Array<ViewPeriod & { label: string }>;

  if (view === 'months') {
    title = yearFormatter.format(pageStart);
    items = periods.map((period) => ({ ...period, label: monthFormatter.format(period.start) }));
  } else if (view === 'years') {
    title = yearRange(pageStart, periods[periods.length - 1]!.start);
    items = periods.map((period) => ({ ...period, label: yearFormatter.format(period.start) }));
  } else {
    title = yearRange(pageStart, periods[periods.length - 1]!.end);
    items = periods.map((period) => ({ ...period, label: yearRange(period.start, period.end) }));
  }

  const rows: (typeof items)[] = [];
  for (let index = 0; index < items.length; index += 4) rows.push(items.slice(index, index + 4));

  return html`
    <div part="header">
      <slot name="header">
        <div part="nav">
          <button
            part="previous"
            type="button"
            aria-label=${host.previousLabelAuthored ? host.previousLabel : host.localize('previous')}
            ?disabled=${host.disabled}
            @click=${() => host.onNavView(-1)}
          >
            <span aria-hidden="true" inert
              ><slot name="previous-icon">${chevronIcon()}</slot></span
            >
          </button>
          <button
            part="title"
            type="button"
            ?disabled=${host.disabled || view === 'decades'}
            @click=${host.onAdvanceView}
          >
            <span part="month-label">${title}</span>
          </button>
          <button
            part="next"
            type="button"
            aria-label=${host.nextLabelAuthored ? host.nextLabel : host.localize('next')}
            ?disabled=${host.disabled}
            @click=${() => host.onNavView(1)}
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
      aria-readonly=${host.readonly ? 'true' : 'false'}
      @keydown=${host.onViewGridKey}
    >
      ${rows.map(
        (row) => html`<div part="view-row" role="row">
          ${row.map((item) => {
            const disabled = host.viewPeriodDisabled(item.start, item.end);
            const isToday = today >= item.start && today <= item.end;
            const isSelected = host.selectedFrom != null && host.selectedFrom >= item.start && host.selectedFrom <= item.end;
            const focused = host.focused != null && isSameDay(item.start, host.focused);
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
                data-view-start=${formatISO(item.start)}
                aria-current=${isToday ? 'date' : nothing}
                tabindex=${focused && !disabled ? '0' : '-1'}
                ?disabled=${disabled}
              >
                ${item.label}
              </button>
            </div>`;
          })}
        </div>`,
      )}
    </div>
  `;
}

export function renderDatePickerPresets(host: DatePickerPresetsTemplateHost): TemplateResult | typeof nothing {
  if (host.presets.length === 0) return nothing;
  const times = host.rangeTimes;
  return html`<div part="presets" ?data-side=${host.presetsPlacement === 'start'}>
    ${host.presets.map((preset, index) => {
      const resolved = preset.resolve ? null : host.resolvePreset(preset);
      let active = false;
      if (preset.resolve) {
        active = host.appliedPreset === preset.source;
      } else if (resolved !== null) {
        if (resolved.openBounds && !resolved.from && !resolved.to) {
          active = host.value === '' && host.appliedPreset === preset.source;
        } else {
          const expected = host.serializePreset(resolved);
          active = host.value === expected &&
            (!times || (times.startTime === resolved.startTime && times.endTime === resolved.endTime));
        }
      }
      return html`<button
        part="preset-button"
        type="button"
        data-preset-index=${index}
        ?disabled=${host.disabled || host.readonly || (!preset.resolve && resolved === null)}
        aria-pressed=${active ? 'true' : 'false'}
        ?data-active=${active}
      >
        ${preset.label}
      </button>`;
    })}
  </div>`;
}

export function renderDatePickerTimes(host: DatePickerTimesTemplateHost): TemplateResult {
  const { startTime, endTime } = host.rangeTimes;
  const timeTag = unsafeStatic(tag('time-input'));
  return staticHtml`<div part="times">
    <${timeTag} part="start-time" .value=${startTime} .label=${host.localize('rangeStart')}
      .locale=${host.locale} .strings=${host.strings} size=${host.size} clearable
      ?disabled=${host.disabled} ?readonly=${host.readonly}
      @lr-change=${(event: CustomEvent<{ value: string }>) => host.onEditTime(event, 'startTime')}></${timeTag}>
    <${timeTag} part="end-time" .value=${endTime} .label=${host.localize('rangeEnd')}
      .locale=${host.locale} .strings=${host.strings} size=${host.size} clearable
      ?disabled=${host.disabled} ?readonly=${host.readonly}
      @lr-change=${(event: CustomEvent<{ value: string }>) => host.onEditTime(event, 'endTime')}></${timeTag}>
  </div>`;
}
