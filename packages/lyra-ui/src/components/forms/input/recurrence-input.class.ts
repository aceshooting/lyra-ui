import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import { finiteCount } from '../../../internal/numbers.js';
import { getDateTimeFormat, getNumberFormat } from '../../../internal/intl-cache.js';
import { dispatchNativeEvent, dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import { LyraInput } from './input.class.js';
import type { LyraInputEventMap } from './input-shared.js';
import { describeRecurrence, MAX_PREVIEW_COUNT, nextRecurrences, parseRecurrence, recurrenceZone } from './recurrence.js';
import { styles } from './recurrence-input.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_periodPickerDay, LYRA_DEFAULT_periodPickerMonth, LYRA_DEFAULT_periodPickerPlaceholder, LYRA_DEFAULT_periodPickerWeek } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_next, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


const presets = ['0 * * * *', '0 0 * * *', '0 0 * * MON-FRI', '0 0 * * MON', '0 0 1 * *'];

export interface LyraRecurrenceInputEventMap extends LyraInputEventMap {
  'lr-change': CustomEvent<{ value: string; valid: boolean }>;
}

/**
 * Edits a five-field cron expression and submits the original text as its form value.
 * The preview skips missing local times and includes each instant of a repeated local time.
 * @customElement lr-recurrence-input
 * @event lr-change - Committed text or preset edit with detail `{ value, valid }`.
 * @csspart description - Localized schedule, or the validation error.
 * @csspart preview - Ordered list of upcoming times.
 * @csspart presets - Native preset selector.
 * @status experimental
 * @since 35.0.0
 */
export class LyraRecurrenceInput extends LyraInput {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    next: LYRA_DEFAULT_next,
    periodPickerDay: LYRA_DEFAULT_periodPickerDay,
    periodPickerMonth: LYRA_DEFAULT_periodPickerMonth,
    periodPickerPlaceholder: LYRA_DEFAULT_periodPickerPlaceholder,
    periodPickerWeek: LYRA_DEFAULT_periodPickerWeek,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [...LyraInput.styles, styles];

  /** IANA time zone used to interpret schedule times. */
  @property({ attribute: 'time-zone' }) timeZone = 'UTC';

  /** Number of upcoming occurrences to show, from zero to ten. */
  @property({ attribute: 'preview-count', converter: blankNumberConverter(3) }) previewCount = 3;

  /** Offer hourly, daily, weekday, weekly and monthly presets. */
  @property({ attribute: 'with-presets', type: Boolean }) withPresets = false;

  protected override get additionalDescriptionId(): string {
    return this.value ? 'recurrence-description' : '';
  }

  protected override updateValidity(): void {
    if (this.value && !isBarredFromValidation(this, this.internals) &&
        (!parseRecurrence(this.value) || !recurrenceZone(this.timeZone))) {
      this[SET_ANCHORED_VALIDITY]({ badInput: true }, () => this.localize('valueInvalid'));
      return;
    }
    super.updateValidity();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('timeZone')) this.updateValidity();
  }

  protected override changeDetail(value: string): { value: string; valid: boolean } {
    this.updateValidity();
    return { value, valid: this.validity.valid };
  }

  private applyPreset = (event: Event): void => {
    event.stopPropagation();
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (isLiveDisabled(this) || this.readonly || !presets.includes(value) || this.value === value) return;
    this.value = value;
    const detail = this.changeDetail(value);
    dispatchNativeInputEvent(this, { inputType: 'insertReplacementText' });
    this.emit('lr-input', { value });
    dispatchNativeEvent(this, 'change');
    this.emit('lr-change', detail);
  };

  private recurrenceMemo?: {
    value: string;
    timeZone: string;
    locale: string;
    count: number;
    description: string | null;
    valid: boolean;
    times: readonly Date[];
  };
  private weekdayPresetMemo?: { locale: string; label: string | null };

  private weekdayPresetLabel(locale: string): string | null {
    if (this.weekdayPresetMemo?.locale !== locale) {
      this.weekdayPresetMemo = { locale, label: describeRecurrence('0 0 * * MON-FRI', locale) };
    }
    return this.weekdayPresetMemo.label;
  }

  private resolvedRecurrence(locale: string): { description: string | null; valid: boolean; times: readonly Date[] } {
    const count = finiteCount(this.previewCount, 0, MAX_PREVIEW_COUNT);
    const memo = this.recurrenceMemo;
    if (
      memo &&
      memo.value === this.value &&
      memo.timeZone === this.timeZone &&
      memo.locale === locale &&
      memo.count === count
    ) {
      return memo;
    }
    const description = describeRecurrence(this.value, locale);
    const valid = Boolean(description && recurrenceZone(this.timeZone));
    const times =
      memo && memo.value === this.value && memo.timeZone === this.timeZone && memo.count === count
        ? memo.times
        : valid && count
          ? nextRecurrences(this.value, this.timeZone, new Date(), count)
          : [];
    this.recurrenceMemo = { value: this.value, timeZone: this.timeZone, locale, count, description, valid, times };
    return this.recurrenceMemo;
  }

  override render(): TemplateResult {
    const locale = this.effectiveLocale;
    const { description, valid, times } = this.resolvedRecurrence(locale);
    const presetLabel = this.withPresets ? this.localize('periodPickerPlaceholder') : '';
    return html`${super.render()}
      ${this.withPresets ? html`<select part="presets" aria-label=${presetLabel}
        ?disabled=${this.effectiveDisabled || this.readonly} @change=${this.applyPreset}
        @input=${(event: Event) => event.stopPropagation()}>
        <option value="" ?selected=${!presets.includes(this.value)} disabled>${presetLabel}</option>
        ${presets.map((value, index) => html`<option value=${value} .selected=${live(this.value === value)}>
          ${index === 0 ? getNumberFormat(locale, { style: 'unit', unit: 'hour', unitDisplay: 'long' }).format(1)
            : index === 1 ? this.localize('periodPickerDay') : index === 3 ? this.localize('periodPickerWeek')
            : index === 4 ? this.localize('periodPickerMonth') : this.weekdayPresetLabel(locale)}
        </option>`)}
      </select>` : nothing}
      ${this.value ? html`<div id="recurrence-description" part="description">${valid ? description : this.localize('valueInvalid')}</div>` : nothing}
      ${times.length ? html`<ol part="preview" aria-label=${this.localize('next')}>
        ${times.map(time => html`<li><time datetime=${time.toISOString()}>${getDateTimeFormat(locale, {
          year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
          timeZone: this.timeZone, timeZoneName: 'short',
        }).format(time)}</time></li>`)}
      </ol>` : nothing}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-recurrence-input': LyraRecurrenceInput;
  }
}
