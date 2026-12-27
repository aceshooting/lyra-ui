import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import { finiteCount } from '../../../internal/numbers.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { LyraInputShared, type LyraInputEventMap } from './input-shared.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import { describeRecurrence, MAX_PREVIEW_COUNT, nextRecurrences, parseRecurrence, recurrenceZone } from './recurrence.js';
import { styles } from './recurrence-input.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_inputEmailMismatch, LYRA_DEFAULT_inputMaximum, LYRA_DEFAULT_inputMinimum, LYRA_DEFAULT_inputPatternHint, LYRA_DEFAULT_inputStepMismatch, LYRA_DEFAULT_inputUrlMismatch, LYRA_DEFAULT_timeInputRangeMessage } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputPatternMismatch, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_next, LYRA_DEFAULT_select, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


const presets = ['0 * * * *', '0 0 * * *', '0 0 * * MON-FRI', '0 0 * * MON', '0 0 1 * *'];

export interface LyraRecurrenceInputEventMap extends LyraInputEventMap {
  'lr-change': CustomEvent<{ value: string; valid: boolean }>;
}

/**
 * Edits a five-field cron expression and submits the original text as its form value.
 * It shares the form, label and validation behavior of `<lr-input>` without extending `LyraInput`:
 * its `type` is fixed to `text`, and it has no password, keypad or mask members.
 * The preview skips missing local times and includes each instant of a repeated local time.
 * @customElement lr-recurrence-input
 * @event lr-change - Committed text or preset edit with detail `{ value, valid }`.
 * @csspart description - Localized schedule, or the validation error.
 * @csspart preview - Ordered list of upcoming times.
 * @csspart presets - Native preset selector.
 * @status experimental
 * @since 35.0.0
 */
export class LyraRecurrenceInput extends LyraInputShared {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputEmailMismatch: LYRA_DEFAULT_inputEmailMismatch,
    inputMaximum: LYRA_DEFAULT_inputMaximum,
    inputMinimum: LYRA_DEFAULT_inputMinimum,
    inputPatternHint: LYRA_DEFAULT_inputPatternHint,
    inputPatternMismatch: LYRA_DEFAULT_inputPatternMismatch,
    inputStepMismatch: LYRA_DEFAULT_inputStepMismatch,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    inputUrlMismatch: LYRA_DEFAULT_inputUrlMismatch,
    next: LYRA_DEFAULT_next,
    select: LYRA_DEFAULT_select,
    timeInputRangeMessage: LYRA_DEFAULT_timeInputRangeMessage,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Intrinsic validator catalog for the recurrence control. */
  static get validators(): LyraFormValidator<LyraRecurrenceInput>[] {
    return [currentValidityValidator<LyraRecurrenceInput>(
      'disabled', 'value', 'required', 'readonly', 'pattern', 'min', 'max', 'step',
      'minlength', 'maxlength', 'match', 'time-zone',
    )];
  }

  static override styles = [...LyraInputShared.styles, styles];

  override addEventListener<K extends keyof LyraRecurrenceInputEventMap>(
    type: K,
    listener: (this: this, event: LyraRecurrenceInputEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: this, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ): void;
  override addEventListener(
    type: string,
    listener: unknown,
    options?: boolean | AddEventListenerOptions,
  ): void {
    super.addEventListener(type, listener as EventListenerOrEventListenerObject | null, options);
  }

  override removeEventListener<K extends keyof LyraRecurrenceInputEventMap>(
    type: K,
    listener: (this: this, event: LyraRecurrenceInputEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  override removeEventListener<K extends keyof HTMLElementEventMap>(
    type: K,
    listener: (this: this, event: HTMLElementEventMap[K]) => unknown,
    options?: boolean | EventListenerOptions,
  ): void;
  override removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ): void;
  override removeEventListener(
    type: string,
    listener: unknown,
    options?: boolean | EventListenerOptions,
  ): void {
    super.removeEventListener(type, listener as EventListenerOrEventListenerObject | null, options);
  }

  /** The native type, always `text`. Assigning another value is ignored. */
  override get type(): 'text' {
    return 'text';
  }
  override set type(next: 'text') {
    this.ignoreTypeWrite(next);
  }

  /** IANA time zone used to interpret schedule times. A removed attribute restores `'UTC'`. */
  @property({ attribute: 'time-zone', converter: declaredDefaultConverter('UTC') }) timeZone = 'UTC';

  /** Number of upcoming occurrences to show, from zero to ten. */
  @property({ attribute: 'preview-count', converter: blankNumberConverter(3) }) previewCount = 3;

  /** Offer hourly, daily, weekday, weekly and monthly presets. */
  @property({ attribute: 'with-presets', type: Boolean }) withPresets = false;

  protected override get additionalDescriptionId(): string {
    return this.value ? 'recurrence-description' : '';
  }

  protected override get rendersValueInTemplate(): boolean {
    return true;
  }

  protected override get hasExtraValidation(): boolean {
    return true;
  }

  protected override get internalIds(): readonly string[] {
    return [...super.internalIds, 'recurrence-description'];
  }

  protected override updateValidity(): void {
    super.updateValidity();
    if (this.value && !isBarredFromValidation(this, this.internals) &&
        (!parseRecurrence(this.value) || !recurrenceZone(this.timeZone))) {
      this[SET_ANCHORED_VALIDITY]({ badInput: true }, () => this.localize('valueInvalid'));
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('timeZone')) this.updateValidity();
  }

  protected override changeDetail(value: string): { value: string; valid: boolean } {
    this.syncConstraintsToNative();
    this.updateValidity();
    // A preset stays the committed value even when an `input` listener wrote another one meanwhile.
    return { value, valid: this.value === value ? this.validity.valid : this.presetValid };
  }

  /** Whether the picked preset met every constraint, read before the first event of the pick. */
  private presetValid = false;

  /** A preset pick is one complete user edit, like a stepper click: `input`/`lr-input`, then the
   *  cancelable `lr-change-request` and `change`/`lr-change` for the picked expression. A veto
   *  restores the previous expression, and the selector follows it on the next render. */
  private applyPreset = (event: Event): void => {
    event.stopPropagation();
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (isLiveDisabled(this) || this.readonly || !presets.includes(value) || this.value === value) {
      this.requestUpdate();
      return;
    }
    // The native field must have a constraint set in this task before it judges the pick.
    this.syncConstraintsToNative();
    const checkpoint = this.writeUserEdit(() => { this.value = value; });
    this.updateValidity();
    // A listener can pick another preset, whose validity must not outlast that inner pick.
    const outerPresetValid = this.presetValid;
    this.presetValid = this.validity.valid;
    try {
      this.announceUserEdit('insertReplacementText');
      this.commitUserEdit(value, checkpoint);
    } finally {
      this.presetValid = outerPresetValid;
    }
    // The selector already shows the pick; re-render so it follows a vetoed or replaced value.
    this.requestUpdate();
  };

  private stopPresetInput = (event: Event): void => {
    event.stopPropagation();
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
  /** The preview a server rendered from its own clock, reused by the hydrating render only. */
  private serverTimes?: readonly Date[];

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hasUpdated) return;
    let settled = false;
    this.seedFirstRenderState(() => {
      settled = true;
      if (!this.serverTimes) return;
      this.serverTimes = undefined;
      this.recurrenceMemo = undefined;
      this.requestUpdate();
    });
    if (settled || typeof Node === 'undefined') return;
    this.serverTimes = Array.from(
      this.shadowRoot?.querySelectorAll('[part="preview"] time') ?? [],
      (time) => new Date(time.getAttribute('datetime') ?? ''),
    ).filter((time) => !Number.isNaN(time.getTime()));
  }

  private presetLabelsMemo?: { locale: string; labels: readonly string[] };

  private presetLabels(locale: string): readonly string[] {
    if (this.presetLabelsMemo?.locale !== locale) {
      this.presetLabelsMemo = {
        locale,
        labels: presets.map((expression) => describeRecurrence(expression, locale)),
      };
    }
    return this.presetLabelsMemo.labels;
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
    const times = !valid || !count
      ? []
      : this.serverTimes ??
        (memo && memo.value === this.value && memo.timeZone === this.timeZone && memo.count === count
          ? memo.times
          : nextRecurrences(this.value, this.timeZone, new Date(), count));
    this.recurrenceMemo = { value: this.value, timeZone: this.timeZone, locale, count, description, valid, times };
    return this.recurrenceMemo;
  }

  override render(): TemplateResult {
    const locale = this.effectiveLocale;
    const { description, valid, times } = this.resolvedRecurrence(locale);
    const presetLabel = this.withPresets ? this.localize('select') : '';
    const labels = this.withPresets ? this.presetLabels(locale) : undefined;
    const timeFormat = times.length && recurrenceZone(this.timeZone) ? getDateTimeFormat(locale, {
      year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
      timeZone: this.timeZone, timeZoneName: 'short',
    }) : undefined;
    // Every option's selectedness is a live property binding: once the user has picked a preset, a
    // `selected` attribute would no longer select the placeholder, and deselecting the pick alone
    // would make the browser fall back to the first enabled preset. The server render still serves
    // the bare `selected` attribute on the option that is selected.
    return html`${super.render()}
      ${this.withPresets ? html`<select part="presets" aria-label=${presetLabel}
        ?disabled=${this.effectiveDisabled || this.readonly} @change=${this.applyPreset}
        @input=${this.stopPresetInput}>
        <option value="" .selected=${liveBooleanProperty(!presets.includes(this.value))} disabled>${presetLabel}</option>
        ${presets.map((value, index) => html`<option value=${value} .selected=${liveBooleanProperty(this.value === value)}>
          ${labels![index]}
        </option>`)}
      </select>` : nothing}
      ${this.value ? html`<div id="recurrence-description" part="description">${valid ? description : this.localize('valueInvalid')}</div>` : nothing}
      ${times.length ? html`<ol part="preview" aria-label=${this.localize('next')}>
        ${times.map(time => html`<li><time datetime=${time.toISOString()}>${timeFormat?.format(time)}</time></li>`)}
      </ol>` : nothing}`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-recurrence-input': LyraRecurrenceInput;
  }
}
