import type { IntrinsicValidityMessage } from '../../../internal/anchored-validity.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { observeValidatorAttributes, runFormValidators } from '../../../internal/form-validator-runtime.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import {
  acquireNativeControlDescription,
  type NativeControlDescriptionLease,
} from '../../../internal/native-control-description.js';
import { finiteCount } from '../../../internal/numbers.js';
import { calendarAnchor } from '../../../internal/zoned-calendar-day.js';
import { formatISO, localDate, resolveFirstDayOfWeek } from './calendar-core.js';
import {
  extractDateInputDates,
  isIncompleteRangeValue,
} from './date-input-format.js';
import {
  inclusiveDayCount,
  isSafeArray,
  parseDisabledWeekdays,
  projectDisabledDateKeys,
} from './date-picker-disabled-dates.js';
import {
  selectionWeekEnd,
  selectionWeekStart,
  type LyraDateFirstDayOfWeek,
  type LyraDatePickerGranularity,
} from './date-selection-period.js';

/** `assumeInteractionOn` names a handful of events; listeners stop well past any real list. */
const MAX_INTERACTION_EVENT_NAMES = 64;

export interface DateInputValidityContext {
  readonly host: unknown;
  readonly value: string;
  readonly required: boolean;
  readonly typedBadInput: boolean;
  readonly min: string;
  readonly max: string;
  readonly today: string;
  readonly timeZone: string;
  readonly now: () => Date;
  readonly disablePast: boolean;
  readonly disableFuture: boolean;
  readonly granularity: LyraDatePickerGranularity;
  readonly rangeMode: boolean;
  readonly allowOpenRange: boolean;
  readonly firstDayOfWeek: LyraDateFirstDayOfWeek;
  readonly effectiveLocale: string;
  readonly minRange: number;
  readonly maxRange: number;
  readonly disabledDateKeys: ReadonlySet<string>;
  readonly disabledWeekdays: ReadonlySet<number>;
  readonly isDateDisabled?: (date: Date) => boolean;
  readonly validators: unknown;
  readonly parseStrictISO: (text: string) => Date | null;
  readonly displayDate: (date: Date) => string;
  readonly localize: (key: string, fallback?: undefined, values?: Record<string, string>) => string;
}

function formatDayDuration(count: number, locale: string): string {
  try {
    return getNumberFormat(locale, {
      style: 'unit',
      unit: 'day',
      unitDisplay: 'long',
    }).format(count);
  } catch {
    return getNumberFormat(locale).format(count);
  }
}

function resolveValidationDay(
  date: Date,
  min: Date | null,
  max: Date | null,
  today: Date,
  disabled: (day: Date) => boolean,
  ctx: Pick<DateInputValidityContext, 'granularity' | 'firstDayOfWeek' | 'effectiveLocale' | 'disablePast' | 'disableFuture'>,
): Date {
  if (ctx.granularity === 'day') return date;
  let start = date;
  let end: Date;
  if (ctx.granularity === 'week') {
    const firstDay = resolveFirstDayOfWeek(ctx.firstDayOfWeek, ctx.effectiveLocale);
    start = selectionWeekStart(date, firstDay);
    end = selectionWeekEnd(date, firstDay);
  } else {
    end = localDate(date.getFullYear(), ctx.granularity === 'year' ? 12 : date.getMonth() + 1, 0);
  }
  const lower = ctx.disablePast && (!min || min < today) ? today : min;
  const upper = ctx.disableFuture && (!max || max > today) ? today : max;
  if (lower && end < lower) return end;
  if (upper && start > upper) return start;
  if (lower && start < lower) start = lower;
  if (upper && end > upper) end = upper;
  for (
    let day = start;
    day <= end;
    day = localDate(day.getFullYear(), day.getMonth(), day.getDate() + 1)
  ) {
    if (!disabled(day)) return day;
  }
  return start;
}

export function evaluateDateInputValidity(
  ctx: DateInputValidityContext,
): { readonly flags: ValidityStateFlags; readonly message: IntrinsicValidityMessage } {
  const flags: ValidityStateFlags = {};
  let underflowMessage: IntrinsicValidityMessage = '';
  let overflowMessage: IntrinsicValidityMessage = '';
  const incompleteRange = isIncompleteRangeValue(ctx.value, ctx.rangeMode);
  if (ctx.required && (ctx.value === '' || incompleteRange)) flags.valueMissing = true;
  if (ctx.typedBadInput) flags.badInput = true;

  if (ctx.value !== '') {
    const dates = extractDateInputDates(ctx.value, {
      granularity: ctx.granularity,
      rangeMode: ctx.rangeMode,
      allowOpenRange: ctx.allowOpenRange,
    }, ctx.parseStrictISO);
    if (!dates) {
      flags.badInput = true;
    } else {
      const min = ctx.parseStrictISO(ctx.min);
      const max = ctx.parseStrictISO(ctx.max);
      const configuredToday = ctx.parseStrictISO(ctx.today);
      const now = configuredToday ?? calendarAnchor(ctx.now(), ctx.timeZone);
      const today = localDate(now.getFullYear(), now.getMonth(), now.getDate());
      const disabled = (date: Date): boolean => {
        if (ctx.disabledDateKeys.has(formatISO(date)) || ctx.disabledWeekdays.has(date.getDay())) {
          return true;
        }
        try {
          return Boolean(ctx.isDateDisabled?.(new Date(date.getTime())));
        } catch {
          return false;
        }
      };
      const validationDates = dates.map((date) =>
        resolveValidationDay(date, min, max, today, disabled, ctx),
      );
      if (min !== null && validationDates.some((date) => date < min)) {
        flags.rangeUnderflow = true;
        underflowMessage = () => ctx.localize('dateInputMinMessage', undefined, {
          min: ctx.displayDate(min),
        });
      }
      if (ctx.disablePast && validationDates.some((date) => date < today)) {
        flags.rangeUnderflow = true;
        underflowMessage ||= () => ctx.localize('dateInputPastDisabled');
      }
      if (max !== null && validationDates.some((date) => date > max)) {
        flags.rangeOverflow = true;
        overflowMessage = () => ctx.localize('dateInputMaxMessage', undefined, {
          max: ctx.displayDate(max),
        });
      }
      if (ctx.disableFuture && validationDates.some((date) => date > today)) {
        flags.rangeOverflow = true;
        overflowMessage ||= () => ctx.localize('dateInputFutureDisabled');
      }
      if (validationDates.some(disabled)) flags.customError = true;
      if (ctx.rangeMode && ctx.granularity === 'day' && dates.length === 2) {
        const length = inclusiveDayCount(dates[0]!, dates[1]!);
        const minimum = finiteCount(ctx.minRange, 0);
        const maximum = finiteCount(ctx.maxRange, 0);
        if (minimum > 0 && length < minimum) {
          flags.rangeUnderflow = true;
          underflowMessage ||= () => ctx.localize('durationInputMinimum', undefined, {
            min: formatDayDuration(minimum, ctx.effectiveLocale),
          });
        }
        if (maximum > 0 && length > maximum) {
          flags.rangeOverflow = true;
          overflowMessage ||= () => ctx.localize('durationInputMaximum', undefined, {
            max: formatDayDuration(maximum, ctx.effectiveLocale),
          });
        }
      }
    }
  }

  const configured = runFormValidators(
    ctx.validators,
    ctx.value,
    ctx.host,
    () => ctx.localize('dateInputInvalid'),
  );
  if (configured.flags) Object.assign(flags, configured.flags);

  let message: IntrinsicValidityMessage = '';
  if (configured.message) message = configured.message;
  else if (flags.badInput || flags.customError) message = () => ctx.localize('dateInputInvalid');
  else if (flags.rangeUnderflow) message = underflowMessage;
  else if (flags.rangeOverflow) message = overflowMessage;
  else if (flags.valueMissing) message = () => ctx.localize('fieldRequired');
  return { flags, message };
}

export interface DateInputObserversElement extends HTMLElement {
  readonly renderRoot: HTMLElement | DocumentFragment;
  readonly disablePast: boolean;
  readonly disableFuture: boolean;
  readonly disabledDates: string | string[] | Date[];
  readonly disabledDaysOfWeek: string;
  readonly isDateDisabled?: (date: Date) => boolean;
  readonly validators: unknown;
  readonly assumeInteractionOn: unknown;
}

export interface DateInputObserversHooks {
  getLocalDescriptionIds(): string;
  updateValidity(): void;
  bumpValidityRevision(): void;
  setInteracted(interacted: boolean): void;
  syncCustomStates(): void;
}

/**
 * Manages cached disabled date/weekday sets, tab-visibility temporal revalidation,
 * `assumeInteractionOn` listeners, validator attribute observers, and external `aria-describedby`
 * forwarding for `<lr-date-input>`.
 */
export class DateInputRuntimeObservers {
  private disabledDateKeysCache?: [unknown, ReadonlySet<string>];
  private disabledWeekdaysCache?: [string, ReadonlySet<number>];
  visibilityListenerDocument?: Document;
  visibilityListener?: () => void;
  readonly interactionListeners = new Map<string, EventListener>();
  private disposeValidatorObserver?: () => void;
  private externalDescription?: NativeControlDescriptionLease;

  constructor(
    private readonly host: DateInputObserversElement,
    private readonly hooks: DateInputObserversHooks,
  ) {}

  get disabledWeekdays(): ReadonlySet<number> {
    const source = this.host.disabledDaysOfWeek;
    if (!this.disabledWeekdaysCache || this.disabledWeekdaysCache[0] !== source) {
      this.disabledWeekdaysCache = [source, parseDisabledWeekdays(source)];
    }
    return this.disabledWeekdaysCache[1];
  }

  get disabledDateKeys(): ReadonlySet<string> {
    const source = this.host.disabledDates;
    if (!this.disabledDateKeysCache || this.disabledDateKeysCache[0] !== source) {
      this.disabledDateKeysCache = [source, new Set(projectDisabledDateKeys(source))];
    }
    return this.disabledDateKeysCache[1];
  }

  connect(): void {
    this.syncExternalDescription();
    this.bindVisibilityListener();
    this.syncInteractionListeners();
    this.syncValidatorAttributeObserver();
  }

  /**
   * Unbinds listeners/observers and returns a deferred release callback for the external
   * description lease so `super.disconnectedCallback()` runs before DOM mutations.
   */
  prepareDisconnect(): () => void {
    const externalDescription = this.externalDescription;
    this.externalDescription = undefined;
    this.unbindVisibilityListener();
    this.disposeValidatorObserver?.();
    this.disposeValidatorObserver = undefined;
    for (const [name, listener] of this.interactionListeners) {
      this.host.removeEventListener(name, listener);
    }
    this.interactionListeners.clear();
    return () => { externalDescription?.release(); };
  }

  adopt(): void {
    const externalDescription = this.externalDescription;
    this.externalDescription = undefined;
    this.unbindVisibilityListener();
    this.disposeValidatorObserver?.();
    this.disposeValidatorObserver = undefined;
    externalDescription?.release();
    if (this.host.isConnected) {
      this.syncExternalDescription();
      this.bindVisibilityListener();
      this.syncValidatorAttributeObserver();
    }
  }

  syncExternalDescription(): void {
    if (!this.host.isConnected) return;
    const input = this.host.renderRoot?.querySelector<HTMLInputElement>('input') ?? null;
    if (this.externalDescription) this.externalDescription.update(input);
    else {
      this.externalDescription = acquireNativeControlDescription(
        this.host as never,
        input,
        () => this.hooks.getLocalDescriptionIds(),
      );
    }
  }

  syncInteractionListeners(): void {
    const requested = new Set<string>();
    const names = this.host.assumeInteractionOn;
    const length = isSafeArray(names) ? readOwnArrayLength(names) : undefined;
    // Own data entries only, so an accessor or proxy trap cannot run, and a bounded count.
    for (let index = 0; index < Math.min(length ?? 0, MAX_INTERACTION_EVENT_NAMES); index += 1) {
      const name = readOwnDataValue(names as object, String(index));
      if (typeof name === 'string' && name.length > 0) requested.add(name);
    }
    for (const [name, listener] of this.interactionListeners) {
      if (requested.has(name)) continue;
      this.host.removeEventListener(name, listener);
      this.interactionListeners.delete(name);
    }
    for (const name of requested) {
      if (this.interactionListeners.has(name)) continue;
      const listener: EventListener = () => {
        this.hooks.setInteracted(true);
        this.hooks.syncCustomStates();
      };
      this.host.addEventListener(name, listener);
      this.interactionListeners.set(name, listener);
    }
  }

  syncValidatorAttributeObserver(): void {
    this.disposeValidatorObserver?.();
    this.disposeValidatorObserver = observeValidatorAttributes(
      this.host,
      this.host.validators,
      () => {
        this.hooks.updateValidity();
        this.hooks.bumpValidityRevision();
      },
    );
  }

  private onVisibilityChange(): void {
    if (this.host.ownerDocument.visibilityState !== 'visible') return;
    // Only these constraints can read the current day; a return to the tab cannot change the rest.
    const validators = this.host.validators;
    if (
      !this.host.disablePast &&
      !this.host.disableFuture &&
      !this.host.isDateDisabled &&
      !(isSafeArray(validators) && validators.length > 0)
    ) {
      return;
    }
    this.hooks.updateValidity();
    this.hooks.bumpValidityRevision();
  }

  private bindVisibilityListener(): void {
    if (!this.host.isConnected) return;
    const ownerDocument = this.host.ownerDocument;
    if (this.visibilityListenerDocument === ownerDocument && this.visibilityListener) return;
    this.unbindVisibilityListener();
    const listener = (): void => {
      if (
        this.visibilityListener !== listener ||
        this.visibilityListenerDocument !== ownerDocument ||
        !this.host.isConnected ||
        this.host.ownerDocument !== ownerDocument
      ) {
        return;
      }
      this.onVisibilityChange();
    };
    this.visibilityListenerDocument = ownerDocument;
    this.visibilityListener = listener;
    ownerDocument.addEventListener('visibilitychange', listener);
  }

  private unbindVisibilityListener(): void {
    if (this.visibilityListenerDocument && this.visibilityListener) {
      this.visibilityListenerDocument.removeEventListener(
        'visibilitychange',
        this.visibilityListener,
      );
    }
    this.visibilityListenerDocument = undefined;
    this.visibilityListener = undefined;
  }
}
