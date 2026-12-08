import { html, isServer, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { acquireResolvedAriaRelationship, HostDescriptionController, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { autocorrectConverter, blankNumberConverter, spellcheckConverter } from '../../../internal/converters.js';
import { FormAssociated, isBarredFromValidation, isLiveDisabled, type FormValueAdapter } from '../../../internal/form-associated.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { AutocorrectState, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { submitOnEnter } from '../../../internal/submit-on-enter.js';
import type { LyraLabelPlacement, LyraSize } from '../../../internal/variants.js';
import { formatDurationDraft, parseDurationDraft, type LyraDurationInputFormat, type LyraDurationInputUnit } from './duration-value.js';
import { styles } from './duration-input.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_durationInputInvalid, LYRA_DEFAULT_durationInputMaximum, LYRA_DEFAULT_durationInputMinimum, LYRA_DEFAULT_durationInputStep } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_duration, LYRA_DEFAULT_fieldRequired } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraDurationInputFormat, LyraDurationInputUnit } from './duration-value.js';

const fromAttribute = (attribute: string): number | null => {
  const number = attribute.trim() ? Number(attribute) : NaN;
  return Number.isFinite(number) && number >= 0 ? number : null;
};
const adapter: FormValueAdapter<number | null> = {
  empty: null,
  isEmpty: value => value === null,
  fromAttribute,
  fromFormState: state => typeof state === 'string' ? fromAttribute(state) : null,
  toAttribute: value => value === null ? null : String(value),
  toFormValue: value => value === null ? null : String(value),
};

export interface LyraDurationInputEventMap {
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-input': CustomEvent<{ value: number | null }>;
  'lr-change': CustomEvent<{ value: number | null }>;
  'lr-invalid': CustomEvent<null>;
}

class LyraDurationInputBase extends LyraElement<LyraDurationInputEventMap> {}

/**
 * Edits elapsed time in hours, minutes and optional seconds. A named field submits a numeric
 * duration in the chosen unit. An empty or malformed draft has a null value and no form entry.
 * @customElement lr-duration-input
 * @attr value - Numeric reset default in the selected unit.
 * @slot label - Field caption.
 * @slot hint - Supporting text.
 * @slot error - Validation guidance.
 * @csspart form-control - Field layout.
 * @csspart form-control-label - Field caption wrapper.
 * @csspart label - Visible caption.
 * @csspart base - Field frame.
 * @csspart input-wrapper - Field frame.
 * @csspart input - Native editing surface.
 * @csspart hint - Supporting text.
 * @csspart error - Validation feedback.
 * @cssprop --lr-form-control-height - Size-tier minimum field height and reference height for the start-aligned label.
 * @cssprop --lr-form-control-font-size - Size-tier text size used by the native editor.
 * @cssprop --lr-form-control-padding-block - Size-tier vertical padding for the native editor.
 * @cssprop --lr-form-control-padding-inline - Size-tier inline padding for the field frame.
 * @cssprop --lr-form-control-invalid-border-color - Border color when the edited field is invalid.
 * @cssprop --lr-form-control-label-collapse-inline-size - Width below which a start-aligned caption stacks above the editor.
 * @cssprop --lr-form-control-label-color - Caption text color.
 * @cssprop --lr-form-control-label-font-size - Caption font size.
 * @cssprop --lr-form-control-label-font-weight - Caption font weight.
 * @cssprop --lr-form-control-label-gap - Space between the caption and the editor.
 * @cssprop --lr-form-control-label-inline-size - Width allocated to a start-aligned caption.
 * @cssprop --lr-form-control-label-line-height - Caption line height.
 * @cssprop --lr-form-control-label-text-align - Caption text alignment.
 * @cssprop --lr-form-control-label-text-transform - Caption text transformation.
 * @cssprop --lr-form-control-required-color - Color of the required marker.
 * @cssprop --lr-form-control-required-content - Content of the required marker.
 * @cssprop --lr-form-control-required-offset - Inline space before the required marker.
 * @cssprop --lr-form-control-touch-font-size-min - Minimum editable text size with a coarse pointer.
 * @cssprop --lr-form-control-focus-shadow - Focus shadow around the field.
 * @cssprop --lr-form-control-transition - Transition for field border, fill and focus shadow.
 * @cssprop --lr-input-control-min-height - Minimum outer field height.
 * @cssprop --lr-input-control-height - Exact outer field height, when set.
 * @cssprop --lr-input-padding-block - Vertical padding inside the editor.
 * @cssprop --lr-input-padding-inline - Inline padding inside the frame.
 * @cssprop --lr-input-font-family - Font family of the duration text.
 * @cssprop --lr-input-font-size - Font size of the duration text.
 * @cssprop --lr-input-font-variant-numeric - Numeric glyph style for the duration text.
 * @cssprop --lr-input-line-height - Line height of the duration text.
 * @cssprop --lr-input-fill - Background of the field frame.
 * @cssprop --lr-input-radius - Corner radius of the field frame.
 * @cssprop --lr-input-border-color - Resting field border color.
 * @cssprop --lr-input-focus-border-color - Focused field border color.
 * @cssprop --lr-input-placeholder-color - Placeholder text color.
 * @cssprop --lr-input-action-color - Fallback placeholder text color when the placeholder color is unset.
 * @event input - Native input relayed after parsing the current draft.
 * @event change - Native change relayed after committing the draft.
 * @event focus - Native input focus.
 * @event blur - Native input blur.
 * @event lr-input - A user edit with detail `{ value: number | null }`.
 * @event lr-change - A committed edit with detail `{ value: number | null }`.
 * @event lr-invalid - A validity check failed. Cancelable. Calling preventDefault() suppresses native validation feedback.
 * @status experimental
 * @since 35.0.0
 */
export class LyraDurationInput extends FormAssociated(LyraDurationInputBase, adapter) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    duration: LYRA_DEFAULT_duration,
    durationInputInvalid: LYRA_DEFAULT_durationInputInvalid,
    durationInputMaximum: LYRA_DEFAULT_durationInputMaximum,
    durationInputMinimum: LYRA_DEFAULT_durationInputMinimum,
    durationInputStep: LYRA_DEFAULT_durationInputStep,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, sizes, styles];

  /** Unit of the value, form entry and constraints. */
  @property({ reflect: true }) unit: LyraDurationInputUnit = 'minutes';
  /** Display format. A nonzero seconds remainder is preserved in either mode. */
  @property({ reflect: true }) format: LyraDurationInputFormat = 'h:mm';
  /** Minimum duration, inclusive. */
  @property({ converter: blankNumberConverter(null) }) min: number | null = null;
  /** Maximum duration, inclusive. */
  @property({ converter: blankNumberConverter(null) }) max: number | null = null;
  /** Positive interval measured from min, or zero when min is absent. */
  @property({ converter: blankNumberConverter(null) }) step: number | null = null;
  /** Field caption. */
  @property() label = '';
  /** Supporting text. */
  @property() hint = '';
  /** Author-supplied error guidance. */
  @property({ attribute: 'error-text' }) errorText = '';
  /** Example shown in an empty input. */
  @property() placeholder = '';
  /** Accessible name forwarded to the input. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Placement of the caption. */
  @property({ attribute: 'label-placement', reflect: true }) labelPlacement: LyraLabelPlacement = 'top';
  /** Shared field size. */
  @property({ reflect: true }) size: LyraSize = 'm';
  /** Native virtual keyboard, editing assistance and autofill hints. */
  @property({ attribute: 'inputmode' }) override inputMode = '';
  /** Native virtual keyboard action hint. */
  @property({ attribute: 'enterkeyhint' }) override enterKeyHint = '';
  /** Whether native spellchecking is enabled. */
  @property({ converter: spellcheckConverter }) override spellcheck = false;
  /** Native automatic capitalization preference. */
  @property() override autocapitalize = '';
  /** Native autofill hint. */
  @property() autocomplete = 'off';
  private readonly autocorrectState = new AutocorrectState(this, false);
  /** Native editing-assistance state.
   * @default false
   */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean { return this.autocorrectState.value; }
  override set autocorrect(next: boolean | 'off' | 'on') { this.autocorrectState.set(next); }

  /** Prevents editing while preserving form submission. */
  @property({ type: Boolean, reflect: true }) readonly = false;

  private draft: string | undefined;
  private edited = false;
  private readonly slots = new SlotPresenceController(this);
  private externalLabel?: ResolvedAriaRelationshipLease;
  private readonly descriptions = new HostDescriptionController(this, () => this.input);

  /** Normalized numeric amount in the selected unit, or null for a blank or invalid draft. */
  override get value(): number | null { return super.value; }
  override set value(next: number | null) {
    this.draft = undefined;
    super.value = typeof next === 'number' && Number.isFinite(next) && next >= 0 ? next : null;
    this.requestUpdate();
  }

  /** Native text field, available after first render. */
  get input(): HTMLInputElement | null { return this.shadowRoot?.querySelector('input') ?? null; }
  protected override interactionChanged(): void {
    this.requestUpdate();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    this.input?.focus(options);
  }
  override blur(): void { this.input?.blur(); }
  override click(): void { if (!isLiveDisabled(this)) this.input?.click(); }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.descriptions.adopted();
    this.externalLabel?.release();
    this.externalLabel = undefined;
    if (this.isConnected && this.hasUpdated) this.projectExternalLabel();
  }

  override disconnectedCallback(): void {
    this.externalLabel?.release();
    this.externalLabel = undefined;
    super.disconnectedCallback();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.projectExternalLabel();
  }

  private projectExternalLabel(): void {
    if (this.externalLabel) this.externalLabel.update(this.input);
    else this.externalLabel = acquireResolvedAriaRelationship(this, this.input, 'aria-labelledby');
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.isConnected) this.projectExternalLabel();
  }

  override formResetCallback(): void {
    this.edited = false;
    super.formResetCallback();
  }

  private quantity(value: number): string {
    return getNumberFormat(this.effectiveLocale, {
      style: 'unit', unit: this.unit === 'seconds' ? 'second' : 'minute', unitDisplay: 'long',
      maximumFractionDigits: 10,
    }).format(value);
  }

  protected updateValidity(): void {
    const set = (flags: ValidityStateFlags, message?: () => string) => this[SET_ANCHORED_VALIDITY](flags, message);
    const value = this.value;
    if (isBarredFromValidation(this, this.internals)) return set({});
    if (value === null) {
      if (this.draft?.trim()) return set({ badInput: true }, () => this.localize('durationInputInvalid', undefined, { format: this.format }));
      if (this.required) return set({ valueMissing: true }, () => this.localize('fieldRequired'));
    } else {
      const seconds = value * (this.unit === 'seconds' ? 1 : 60);
      if (!Number.isSafeInteger(Math.round(seconds)) || Math.abs(seconds - Math.round(seconds)) > 1e-8)
        return set({ badInput: true }, () => this.localize('durationInputInvalid', undefined, { format: this.format }));
      const min = finiteNumber(this.min ?? -Number.MAX_VALUE, -Number.MAX_VALUE);
      const max = finiteNumber(this.max ?? Number.MAX_VALUE, Number.MAX_VALUE);
      const step = finiteNumber(this.step ?? 0, 0);
      if (value < min)
        return set({ rangeUnderflow: true }, () => this.localize('durationInputMinimum', undefined, { min: this.quantity(min) }));
      if (value > max)
        return set({ rangeOverflow: true }, () => this.localize('durationInputMaximum', undefined, { max: this.quantity(max) }));
      if (step > 0) {
        const steps = (value - finiteNumber(this.min ?? 0, 0)) / step;
        if (Math.abs(steps - Math.round(steps)) > 1e-8)
          return set({ stepMismatch: true }, () => this.localize('durationInputStep', undefined, { step: this.quantity(step) }));
      }
    }
    set({});
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('unit') || changed.has('format') || (changed.has('locale') && this.value !== null)) this.draft = undefined;
    this.updateValidity();
  }

  private onEdit = (event: Event): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    this.edited = true;
    const draft = (event.currentTarget as HTMLInputElement).value;
    const value = parseDurationDraft(draft, this.unit, this.format, this.effectiveLocale);
    this.draft = event.type === 'change' && value !== null ? undefined : draft;
    super.value = value;
    this.requestUpdate();
    relayNativeEvent(this, event);
    if (event.type === 'input') this.emit('lr-input', { value });
    else this.emit('lr-change', { value });
  };

  override render(): TemplateResult {
    const caption = Boolean(this.label || this.slots.has('label'));
    const barred = isBarredFromValidation(this, this.internals);
    const surfacedError = !barred && (this.edited || this.hasInteracted) ? this.validationMessage : '';
    const supporting = { presence: this.slots, idPrefix: 'duration', hint: this.hint, helpTextSlot: false,
      errorText: this.errorText || surfacedError };
    const state = formControlSupportingState(supporting);
    const text = this.draft ?? formatDurationDraft(this.value, this.unit, this.format, this.effectiveLocale);
    return html`<div part="form-control">
      <label part="form-control-label" for="duration" ?hidden=${!caption}>
        <span part="label">${this.label}<slot name="label"></slot></span>
      </label>
      <div part="base input-wrapper"><input id="duration" part="input" type="text"
        placeholder=${this.placeholder} ?disabled=${this.effectiveDisabled}
        ?readonly=${this.readonly} ?required=${this.required}
        aria-label=${this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel) ?? (caption ? nothing : this.localize('duration'))}
        aria-describedby=${state.describedBy ?? nothing} aria-invalid=${state.hasError ? 'true' : 'false'}
        inputmode=${this.inputMode || 'text'} spellcheck=${this.spellcheck}
        autocapitalize=${this.autocapitalize || nothing} autocomplete=${this.autocomplete || nothing}
        autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)} enterkeyhint=${this.enterKeyHint || nothing}
        .defaultValue=${text} .value=${isServer ? text : live(text)}
        @input=${this.onEdit} @change=${this.onEdit}
        @focus=${this.relayFocus} @blur=${this.relayFocus} @keydown=${this.onKeyDown}
      /></div>
      ${renderFormControlHintError({ ...supporting, ...state })}
    </div>`;
  }

  private relayFocus = (event: FocusEvent): void => { relayNativeEvent(this, event); };
  private onKeyDown = (event: KeyboardEvent): void => {
    if (!isLiveDisabled(this) && !this.readonly) submitOnEnter(this, event);
  };
}

declare global {
  interface HTMLElementTagNameMap { 'lr-duration-input': LyraDurationInput; }
}
