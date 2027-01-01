import { html, nothing, type TemplateResult } from 'lit';
import { attributeOf } from '../../../internal/safe-dom-read.js';
import { live } from 'lit/directives/live.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { isBarredFromValidation } from '../../../internal/form-associated.js';
import {
  formControlSupportingState,
  renderFormControlHintError,
} from '../../../internal/form-control-template.js';
import { calendarIcon, chevronIcon, closeIcon } from '../../../internal/icons.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';

export type DateInputLocalizeKey = 'date' | 'clear' | 'openCalendar' | 'chooseDate';
import { nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { finiteCount } from '../../../internal/numbers.js';
import { tag } from '../../../internal/prefix.js';
import type { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import type { LyraSize } from '../../../internal/variants.js';
import {
  normalizeCalendarMonths,
  normalizeWeekdayFormat,
  type WeekdayFormat,
} from './calendar-core.js';
import { normalizeDateInputPageBy } from './date-input-format.js';
import type {
  LyraDatePicker,
  LyraDatePickerDayContent,
  LyraDatePickerDisabledDates,
  LyraDatePickerFirstDayOfWeek,
  LyraDatePickerPageBy,
  LyraDatePickerPresetCommit,
  LyraDatePickerPresetsPlacement,
  LyraDateRangePreset,
} from './date-picker.class.js';
import { SYNC_DAY_SLOTS } from './date-selection-period.js';
import type { LyraDatePickerGranularity } from './date-selection-period.js';

/** Observes light-DOM `slot="day-YYYY-MM-DD"` children so late day slots forward into the open picker. */
export class DateInputDaySlotObserver {
  observer?: MutationObserver;
  private rendered = '';
  private lastSynced = '';

  constructor(
    private readonly host: HTMLElement,
    private readonly onChanged: () => void,
  ) {}

  private get names(): string[] {
    return [
      ...new Set(
        Array.from(this.host.children ?? [])
          .map((child) => attributeOf(child, 'slot') ?? '')
          .filter((name) => /^day-\d{4}-\d{2}-\d{2}$/.test(name)),
      ),
    ];
  }

  collectNames(): string[] {
    const { names } = this;
    this.rendered = names.join(' ');
    return names;
  }

  syncNestedPicker(renderRoot: HTMLElement | DocumentFragment, open: boolean): void {
    if (!open) {
      this.lastSynced = '';
      return;
    }
    if (this.rendered === this.lastSynced) return;
    const picker = renderRoot.querySelector<LyraDatePicker>('[part="date-picker"]');
    if (!picker) return;
    this.lastSynced = this.rendered;
    picker[SYNC_DAY_SLOTS]?.();
  }

  connect(): void {
    const Observer = this.host.ownerDocument.defaultView?.MutationObserver;
    if (this.observer || !Observer) return;
    this.observer = new Observer(() => {
      if (this.names.join(' ') !== this.rendered) this.onChanged();
    });
    this.observer.observe(this.host, { childList: true, subtree: true, attributeFilter: ['slot'] });
  }

  disconnect(): void {
    this.observer?.disconnect();
    this.observer = undefined;
  }
}

/** The nested picker's quick-range parts under their own names, plus every picker part under the
 *  `date-picker__` prefix Web Awesome's date input forwards. */
const DATE_PICKER_EXPORT_PARTS = [
  'presets',
  'preset-button',
  'date-picker:date-picker__date-picker',
  'day:date-picker__day',
  'day-disabled:date-picker__day-disabled',
  'day-label:date-picker__day-label',
  'day-outside:date-picker__day-outside',
  'day-placeholder:date-picker__day-placeholder',
  'day-range-end:date-picker__day-range-end',
  'day-range-inner:date-picker__day-range-inner',
  'day-range-preview:date-picker__day-range-preview',
  'day-range-start:date-picker__day-range-start',
  'day-selected:date-picker__day-selected',
  'day-today:date-picker__day-today',
  'day-weekend:date-picker__day-weekend',
  'footer:date-picker__footer',
  'grid:date-picker__grid',
  'header:date-picker__header',
  'load-error:date-picker__load-error',
  'load-retry:date-picker__load-retry',
  'month:date-picker__month',
  'month-label:date-picker__month-label',
  'months:date-picker__months',
  'next:date-picker__next',
  'previous:date-picker__previous',
  'title:date-picker__title',
  'view-cell:date-picker__view-cell',
  'view-grid:date-picker__view-grid',
  'view-item:date-picker__view-item',
  'view-item-disabled:date-picker__view-item-disabled',
  'view-item-selected:date-picker__view-item-selected',
  'view-item-today:date-picker__view-item-today',
  'view-row:date-picker__view-row',
  'weekday:date-picker__weekday',
  'weekdays:date-picker__weekdays',
  'weeknumber:date-picker__weeknumber',
  'weeknumbers:date-picker__weeknumbers',
].join(', ');

export interface DateInputRenderHost extends HTMLElement {
  readonly value: string;
  readonly months: 1 | 2;
  readonly hint: string;
  readonly errorText: string;
  readonly withHint: boolean;
  readonly withLabel: boolean;
  readonly label: string;
  readonly placeholder: string;
  readonly required: boolean;
  readonly open: boolean;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autocorrect: boolean;
  readonly name: string;
  readonly autocomplete: string;
  readonly inputMode: string;
  readonly enterKeyHint: string;
  readonly effectiveDisabled: boolean;
  readonly readonly: boolean;
  readonly clearable: boolean;
  readonly withClear: boolean;
  readonly clearLabel: string;
  readonly openLabel: string;
  readonly dialogLabel: string;
  readonly mode: 'single' | 'range';
  readonly granularity: LyraDatePickerGranularity;
  readonly min: string;
  readonly max: string;
  readonly size: LyraSize;
  readonly strings?: Readonly<LyraLocaleStrings>;
  readonly disabledDates: LyraDatePickerDisabledDates;
  readonly disabledDaysOfWeek: string;
  readonly isDateDisabled?: (date: Date) => boolean;
  readonly dayContent?: LyraDatePickerDayContent;
  readonly disablePast: boolean;
  readonly disableFuture: boolean;
  readonly minRange: number;
  readonly maxRange: number;
  readonly pageBy: LyraDatePickerPageBy;
  readonly today: string;
  readonly timeZone: string;
  readonly withOutsideDays: boolean;
  readonly withWeekNumbers: boolean;
  readonly firstDayOfWeek: LyraDatePickerFirstDayOfWeek;
  readonly weekdayFormat: WeekdayFormat;
  readonly presets: readonly LyraDateRangePreset[];
  readonly presetsPlacement: LyraDatePickerPresetsPlacement;
  readonly allowOpenBounds: boolean;
  readonly presetCommit: LyraDatePickerPresetCommit;
}

export interface DateInputRenderState {
  readonly inputId: string;
  readonly popupId: string;
  readonly slotPresence: SlotPresenceController;
  readonly internals: ElementInternals;
  readonly touched: boolean;
  readonly setLocalDescriptionIds: (ids: string) => void;
  readonly daySlots: DateInputDaySlotObserver;
  readonly entryPlaceholder: string;
  readonly displayText: string;
  readonly explicitFormat: boolean;
  readonly clearLabelAuthored: boolean;
  readonly openLabelAuthored: boolean;
  readonly dialogLabelAuthored: boolean;
  readonly hasSidePresets: boolean;
  readonly popupHidden: boolean;
  readonly calendarReady: boolean;
  readonly popupPositioned: boolean;
  readonly renderMessageLocale: string;
  readonly localize: (key: DateInputLocalizeKey) => string;
  readonly loadNotice: TemplateResult | undefined;
  readonly onInput: (event: InputEvent) => void;
  readonly onInputChange: (event: Event) => void;
  readonly onInputKey: (event: KeyboardEvent) => void;
  readonly onInputFocus: (event: FocusEvent) => void;
  readonly onInputBlur: (event: FocusEvent) => void;
  readonly onClearClick: () => void;
  readonly onTogglePopup: () => void;
  readonly onPickerInput: (event: InputEvent) => void;
  readonly onPickerChange: (event: Event) => void;
}

export function renderDateInputHost(
  host: DateInputRenderHost,
  state: DateInputRenderState,
): TemplateResult {
  const months = normalizeCalendarMonths(host.months);
  const { hasHint, hasError, hasResolvedError, describedBy: supportingDescribedBy } = formControlSupportingState({
    presence: state.slotPresence,
    idPrefix: 'date-input',
    hint: host.hint,
    errorText: host.errorText,
    withHint: host.withHint,
    helpTextSlot: false,
  });
  const hasLabel =
    host.withLabel || state.slotPresence.has('label') || (host.label ?? '').length > 0;
  // A disabled or readonly field is barred from validation, so a custom error never marks it.
  const invalid =
    hasResolvedError ||
    (!isBarredFromValidation(host, state.internals) &&
      state.touched &&
      !state.internals.validity.valid);
  const describedBy = supportingDescribedBy ?? '';
  state.setLocalDescriptionIds(describedBy);
  const dynamicDaySlots = state.daySlots.collectNames();
  const showClear = (host.clearable || host.withClear) && host.value.length > 0;
  const pickerTag = unsafeStatic(tag('date-picker'));
  return html`
    <div part="date-input">
      <div part="base">
        <div part="form-control">
          <label
            part="form-control-label"
            for=${state.inputId}
            ?hidden=${!hasLabel}
          >
            <span part="label">${host.label}<slot name="label"></slot></span>
          </label>
          <div part="input-wrapper">
            <span part="start" ?hidden=${!state.slotPresence.has('start')} ?data-textless=${state.slotPresence.textless('start')}>
              <slot name="start"></slot>
            </span>
            <span part="form-control-input">
              <span part="segment">
                <span part="segment-literal" hidden></span>
                <input
                  id=${state.inputId}
                  part="input"
                  type="text"
                  role="combobox"
                  aria-label=${hostAriaLabel(host) ??
                  (hasLabel ? nothing : host.placeholder || state.localize('date'))}
                  aria-describedby=${describedBy || nothing}
                  aria-required=${host.required ? 'true' : 'false'}
                  aria-invalid=${invalid ? 'true' : 'false'}
                  aria-haspopup="dialog"
                  aria-expanded=${host.open ? 'true' : 'false'}
                  aria-controls=${state.popupId}
                  spellcheck=${host.spellcheck}
                  autocapitalize=${host.autocapitalize || nothing}
                  autocorrect=${nativeAutocorrectAttribute(host, host.autocorrect)}
                  name=${host.name || nothing}
                  autocomplete=${host.autocomplete || nothing}
                  inputmode=${host.inputMode || nothing}
                  enterkeyhint=${host.enterKeyHint || nothing}
                  .value=${live(state.displayText)}
                  ?data-explicit-format=${state.explicitFormat}
                  placeholder=${state.entryPlaceholder}
                  ?required=${host.required}
                  ?disabled=${host.effectiveDisabled}
                  ?readonly=${host.readonly}
                  @input=${state.onInput}
                  @change=${state.onInputChange}
                  @keydown=${state.onInputKey}
                  @focus=${state.onInputFocus}
                  @blur=${state.onInputBlur}
                />
              </span>
              <span part="range-separator" hidden aria-hidden="true">–</span>
            </span>
            ${showClear
              ? html`<button
                  part="clear-button"
                  type="button"
                  ?disabled=${host.effectiveDisabled || host.readonly}
                  aria-label=${state.clearLabelAuthored ? host.clearLabel : state.localize('clear')}
                  @click=${state.onClearClick}
                >
                  <span aria-hidden="true" inert
                    ><slot name="clear-icon">${closeIcon()}</slot></span
                  >
                </button>`
              : nothing}
            <span part="end" ?hidden=${!state.slotPresence.has('end')} ?data-textless=${state.slotPresence.textless('end')}>
              <slot name="end"></slot>
            </span>
            <button
              part="expand-button"
              type="button"
              aria-label=${state.openLabelAuthored ? host.openLabel : state.localize('openCalendar')}
              aria-haspopup="dialog"
              aria-expanded=${host.open ? 'true' : 'false'}
              aria-controls=${state.popupId}
              ?disabled=${host.effectiveDisabled || host.readonly}
              @click=${state.onTogglePopup}
            >
              <span part="expand-icon" aria-hidden="true" inert
                ><slot name="expand-icon">${calendarIcon()}</slot></span
              >
            </button>
          </div>
          <div
            id=${state.popupId}
            part="popup"
            data-lr-glass-surface="scroll"
            ?data-two-months=${months === 2}
            ?data-side-presets=${state.hasSidePresets}
            ?hidden=${state.popupHidden || !state.calendarReady}
            ?data-positioned=${live(state.popupPositioned)}
            role="dialog"
            aria-hidden=${host.open && state.calendarReady ? 'false' : 'true'}
            aria-label=${state.dialogLabelAuthored ? host.dialogLabel : state.localize('chooseDate')}
          >
            <span class="glass-scroll-layer" aria-hidden="true"></span>
            ${state.popupHidden || !state.calendarReady
              ? nothing
              : staticHtml`<${pickerTag}
              part="date-picker"
              .value=${host.value}
              .mode=${host.mode}
              .granularity=${host.granularity}
              .min=${host.min}
              .max=${host.max}
              .months=${months}
              .size=${host.size}
              .locale=${state.renderMessageLocale}
              .strings=${host.strings}
              .disabled=${host.effectiveDisabled}
              .readonly=${host.readonly}
              .disabledDates=${host.disabledDates}
              .disabledDaysOfWeek=${host.disabledDaysOfWeek}
              .isDateDisabled=${host.isDateDisabled}
              .dayContent=${host.dayContent}
              .disablePast=${host.disablePast}
              .disableFuture=${host.disableFuture}
              .minRange=${finiteCount(host.minRange, 0)}
              .maxRange=${finiteCount(host.maxRange, 0)}
              .pageBy=${normalizeDateInputPageBy(host.pageBy)}
              .today=${host.today}
              .timeZone=${host.timeZone}
              .withOutsideDays=${host.withOutsideDays}
              .withWeekNumbers=${host.withWeekNumbers}
              .firstDayOfWeek=${host.firstDayOfWeek}
              .weekdayFormat=${normalizeWeekdayFormat(host.weekdayFormat)}
              .presets=${host.presets}
              .presetsPlacement=${host.presetsPlacement}
              .allowOpenBounds=${host.allowOpenBounds}
              .presetCommit=${host.presetCommit}
              exportparts=${DATE_PICKER_EXPORT_PARTS}
              @lr-change-request=${stopChildEvent}
              @lr-input=${stopChildEvent}
              @lr-change=${stopChildEvent}
              @input=${state.onPickerInput}
              @change=${state.onPickerChange}
              @lr-focus-day=${stopChildEvent}
              @lr-view-change=${stopChildEvent}
            >
              <slot name="previous-icon" slot="previous-icon"
                >${chevronIcon()}</slot
              >
              <slot name="next-icon" slot="next-icon">${chevronIcon()}</slot>
              <slot name="footer" slot="footer"></slot>
              ${dynamicDaySlots.map(
                (name) => html`<slot name=${name} slot=${name}></slot>`,
              )}
            </${pickerTag}>`}
            ${state.popupHidden || !state.calendarReady ? nothing : state.loadNotice ?? nothing}
          </div>
          ${renderFormControlHintError({
            idPrefix: 'date-input',
            hint: host.hint,
            errorText: host.errorText,
            hasHint,
            hasError,
          })}
        </div>
      </div>
    </div>
  `;
}
