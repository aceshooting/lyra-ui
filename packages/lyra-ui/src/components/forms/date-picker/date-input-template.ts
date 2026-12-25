import { html, nothing, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { stopChildEvent } from '../../../internal/child-event-containment.js';
import { renderFormControlHintError } from '../../../internal/form-control-template.js';
import { calendarIcon, chevronIcon, closeIcon } from '../../../internal/icons.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { finiteCount } from '../../../internal/numbers.js';
import { tag } from '../../../internal/prefix.js';
import type { LyraSize } from '../../../internal/variants.js';
import { normalizeWeekdayFormat, type WeekdayFormat } from './calendar-core.js';
import { normalizeDateInputPageBy } from './date-input-format.js';
import type {
  LyraDatePickerDayContent,
  LyraDatePickerDisabledDates,
  LyraDatePickerFirstDayOfWeek,
  LyraDatePickerPageBy,
  LyraDatePickerPresetCommit,
  LyraDatePickerPresetsPlacement,
  LyraDateRangePreset,
} from './date-picker.class.js';
import type { LyraDatePickerGranularity } from './date-selection-period.js';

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

export interface DateInputRenderProps {
  readonly host: HTMLElement;
  readonly inputId: string;
  readonly popupId: string;
  readonly label: string;
  readonly hasLabel: boolean;
  readonly hasStartSlot: boolean;
  readonly startTextless: boolean;
  readonly hasEndSlot: boolean;
  readonly endTextless: boolean;
  readonly hostLabel: string | null;
  readonly placeholder: string;
  readonly entryPlaceholder: string;
  readonly describedBy: string;
  readonly required: boolean;
  readonly invalid: boolean;
  readonly open: boolean;
  readonly spellcheck: boolean;
  readonly autocapitalize: string;
  readonly autocorrect: boolean;
  readonly name: string;
  readonly autocomplete: string;
  readonly inputMode: string;
  readonly enterKeyHint: string;
  readonly displayText: string;
  readonly explicitFormat: boolean;
  readonly effectiveDisabled: boolean;
  readonly readonly: boolean;
  readonly showClear: boolean;
  readonly clearLabel: string;
  readonly openLabel: string;
  readonly dialogLabel: string;
  readonly months: 1 | 2;
  readonly hasSidePresets: boolean;
  readonly popupHidden: boolean;
  readonly popupPositioned: boolean;
  readonly value: string;
  readonly mode: 'single' | 'range';
  readonly granularity: LyraDatePickerGranularity;
  readonly min: string;
  readonly max: string;
  readonly size: LyraSize;
  readonly renderMessageLocale: string;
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
  readonly dynamicDaySlots: readonly string[];
  readonly hint: string;
  readonly errorText: string;
  readonly hasHint: boolean;
  readonly hasError: boolean;
  readonly localize: (key: string) => string;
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

export function renderDateInputTemplate(p: DateInputRenderProps): TemplateResult {
  const pickerTag = unsafeStatic(tag('date-picker'));
  return html`
    <div part="date-input">
      <div part="base">
        <div part="form-control">
          <label
            part="form-control-label"
            for=${p.inputId}
            ?hidden=${!p.hasLabel}
          >
            <span part="label">${p.label}<slot name="label"></slot></span>
          </label>
          <div part="input-wrapper">
            <span part="start" ?hidden=${!p.hasStartSlot} ?data-textless=${p.startTextless}>
              <slot name="start"></slot>
            </span>
            <span part="form-control-input">
              <span part="segment">
                <span part="segment-literal" hidden></span>
                <input
                  id=${p.inputId}
                  part="input"
                  type="text"
                  role="combobox"
                  aria-label=${p.hostLabel ??
                  (p.hasLabel ? nothing : p.placeholder || p.localize('date'))}
                  aria-describedby=${p.describedBy || nothing}
                  aria-required=${p.required ? 'true' : 'false'}
                  aria-invalid=${p.invalid ? 'true' : 'false'}
                  aria-haspopup="dialog"
                  aria-expanded=${p.open ? 'true' : 'false'}
                  aria-controls=${p.popupId}
                  spellcheck=${p.spellcheck}
                  autocapitalize=${p.autocapitalize || nothing}
                  autocorrect=${nativeAutocorrectAttribute(p.host, p.autocorrect)}
                  name=${p.name || nothing}
                  autocomplete=${p.autocomplete || nothing}
                  inputmode=${p.inputMode || nothing}
                  enterkeyhint=${p.enterKeyHint || nothing}
                  .value=${live(p.displayText)}
                  ?data-explicit-format=${p.explicitFormat}
                  placeholder=${p.entryPlaceholder}
                  ?required=${p.required}
                  ?disabled=${p.effectiveDisabled}
                  ?readonly=${p.readonly}
                  @input=${p.onInput}
                  @change=${p.onInputChange}
                  @keydown=${p.onInputKey}
                  @focus=${p.onInputFocus}
                  @blur=${p.onInputBlur}
                />
              </span>
              <span part="range-separator" hidden aria-hidden="true">–</span>
            </span>
            ${p.showClear
              ? html`<button
                  part="clear-button"
                  type="button"
                  ?disabled=${p.effectiveDisabled || p.readonly}
                  aria-label=${p.clearLabel}
                  @click=${p.onClearClick}
                >
                  <span aria-hidden="true" inert
                    ><slot name="clear-icon">${closeIcon()}</slot></span
                  >
                </button>`
              : nothing}
            <span part="end" ?hidden=${!p.hasEndSlot} ?data-textless=${p.endTextless}>
              <slot name="end"></slot>
            </span>
            <button
              part="expand-button"
              type="button"
              aria-label=${p.openLabel}
              aria-haspopup="dialog"
              aria-expanded=${p.open ? 'true' : 'false'}
              aria-controls=${p.popupId}
              ?disabled=${p.effectiveDisabled || p.readonly}
              @click=${p.onTogglePopup}
            >
              <span part="expand-icon" aria-hidden="true" inert
                ><slot name="expand-icon">${calendarIcon()}</slot></span
              >
            </button>
          </div>
          <div
            id=${p.popupId}
            part="popup"
            ?data-two-months=${p.months === 2}
            ?data-side-presets=${p.hasSidePresets}
            ?hidden=${p.popupHidden}
            ?data-positioned=${live(p.popupPositioned)}
            role="dialog"
            aria-hidden=${p.open ? 'false' : 'true'}
            aria-label=${p.dialogLabel}
          >
            <span class="glass-scroll-layer" aria-hidden="true"></span>
            ${p.popupHidden
              ? nothing
              : staticHtml`<${pickerTag}
              part="date-picker"
              .value=${p.value}
              .mode=${p.mode}
              .granularity=${p.granularity}
              .min=${p.min}
              .max=${p.max}
              .months=${p.months}
              .size=${p.size}
              .locale=${p.renderMessageLocale}
              .strings=${p.strings}
              .disabled=${p.effectiveDisabled}
              .readonly=${p.readonly}
              .disabledDates=${p.disabledDates}
              .disabledDaysOfWeek=${p.disabledDaysOfWeek}
              .isDateDisabled=${p.isDateDisabled}
              .dayContent=${p.dayContent}
              .disablePast=${p.disablePast}
              .disableFuture=${p.disableFuture}
              .minRange=${finiteCount(p.minRange, 0)}
              .maxRange=${finiteCount(p.maxRange, 0)}
              .pageBy=${normalizeDateInputPageBy(p.pageBy)}
              .today=${p.today}
              .timeZone=${p.timeZone}
              .withOutsideDays=${p.withOutsideDays}
              .withWeekNumbers=${p.withWeekNumbers}
              .firstDayOfWeek=${p.firstDayOfWeek}
              .weekdayFormat=${normalizeWeekdayFormat(p.weekdayFormat)}
              .presets=${p.presets}
              .presetsPlacement=${p.presetsPlacement}
              .allowOpenBounds=${p.allowOpenBounds}
              .presetCommit=${p.presetCommit}
              exportparts=${DATE_PICKER_EXPORT_PARTS}
              @lr-change-request=${stopChildEvent}
              @lr-input=${stopChildEvent}
              @lr-change=${stopChildEvent}
              @input=${p.onPickerInput}
              @change=${p.onPickerChange}
              @lr-focus-day=${stopChildEvent}
              @lr-view-change=${stopChildEvent}
            >
              <slot name="previous-icon" slot="previous-icon"
                >${chevronIcon()}</slot
              >
              <slot name="next-icon" slot="next-icon">${chevronIcon()}</slot>
              <slot name="footer" slot="footer"></slot>
              ${p.dynamicDaySlots.map(
                (name) => html`<slot name=${name} slot=${name}></slot>`,
              )}
            </${pickerTag}>`}
          </div>
          ${renderFormControlHintError({
            idPrefix: 'date-input',
            hint: p.hint,
            errorText: p.errorText,
            hasHint: p.hasHint,
            hasError: p.hasError,
          })}
        </div>
      </div>
    </div>
  `;
}
