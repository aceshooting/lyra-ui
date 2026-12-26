import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { acquireResolvedAriaRelationship, HostDescriptionController, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { blankNumberConverter, declaredDefaultConverter, falseDefaultSpellcheckConverter, literalSetConverter, normalizeAutocorrect } from '../../../internal/converters.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { FormAssociated, isBarredFromValidation, isEditEcho, isLiveDisabled, type FormValueAdapter } from '../../../internal/form-associated.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { AutocorrectState, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { submitOnEnter } from '../../../internal/submit-on-enter.js';
import type { LyraAppearance, LyraLabelDisplay, LyraLabelPlacement, LyraSize } from '../../../internal/variants.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import { durationMatchesStep, durationWholeSeconds, formatDurationDraft, parseDurationDraft, type LyraDurationInputFormat, type LyraDurationInputUnit } from './duration-value.js';
import { styles } from './duration-input.styles.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_durationInputInvalid, LYRA_DEFAULT_durationInputMaximum, LYRA_DEFAULT_durationInputMinimum, LYRA_DEFAULT_durationInputStep } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_duration, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


export type { LyraDurationInputFormat, LyraDurationInputUnit } from './duration-value.js';

/** A finite nonnegative amount, with negative zero read as zero so it never formats as `-0`. */
const durationAmount = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value + 0 : null;
const fromAttribute = (attribute: string): number | null => durationAmount(attribute.trim() ? Number(attribute) : NaN);
const DURATION_UNIT = literalSetConverter<LyraDurationInputUnit>(['minutes', 'seconds'], 'minutes');
const DURATION_FORMAT = literalSetConverter<LyraDurationInputFormat>(['h:mm', 'hh:mm:ss'], 'h:mm');
const DURATION_APPEARANCE = literalSetConverter<LyraAppearance>(['accent', 'filled', 'outlined', 'filled-outlined', 'plain'], 'outlined');
const DURATION_LABEL_DISPLAY = literalSetConverter<LyraLabelDisplay>(['visible', 'hidden'], 'visible');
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
 * The duration text renders left to right in every layout, like `lr-input`'s numeric content.
 * Supports the shared field `appearance`, `pill`, `size`, `labelPlacement`, and `labelDisplay`
 * vocabulary alongside `--lr-input-*` tokens.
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
 * @cssprop [--lr-input-number-direction=ltr] - Inline direction of the duration text, which renders
 *   left to right so hours, separators and minutes keep their order. Set `rtl` to start the text at
 *   the right edge in a right-to-left layout.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate blank - Matches while the field has no value and no typed draft.
 * @cssstate required - Matches while `required` is set.
 * @cssstate optional - Matches while `required` is not set.
 * @cssstate valid - Matches while the field satisfies its constraints. Never matches while
 *   disabled or readonly.
 * @cssstate invalid - Matches while it does not, before any interaction. Never matches while
 *   disabled or readonly.
 * @cssstate user-valid - `valid` after the user has edited, blurred, reported or submitted.
 * @cssstate user-invalid - `invalid` after that same interaction.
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
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraDurationInput>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value', 'min', 'max', 'step', 'unit', 'format')];
  }

  static override styles = [LyraElement.styles, sizes, styles];

  private _unit: LyraDurationInputUnit = 'minutes';
  /** Unit of the value, form entry and constraints. Unsupported values, and a removed attribute,
   *  read as `'minutes'`. */
  @property({ reflect: true, converter: DURATION_UNIT })
  get unit(): LyraDurationInputUnit { return this._unit; }
  set unit(next: LyraDurationInputUnit) {
    const normalized = DURATION_UNIT.normalizeReflected(this, 'unit', next);
    const old = this._unit;
    if (old === normalized) return;
    this._unit = normalized;
    this.requestUpdate('unit', old);
  }

  private _format: LyraDurationInputFormat = 'h:mm';
  /** Display format. A nonzero seconds remainder is preserved in either mode. Unsupported values,
   *  and a removed attribute, read as `'h:mm'`. */
  @property({ reflect: true, converter: DURATION_FORMAT })
  get format(): LyraDurationInputFormat { return this._format; }
  set format(next: LyraDurationInputFormat) {
    const normalized = DURATION_FORMAT.normalizeReflected(this, 'format', next);
    const old = this._format;
    if (old === normalized) return;
    this._format = normalized;
    this.requestUpdate('format', old);
  }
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
  @property({ attribute: 'label-placement', reflect: true, converter: declaredDefaultConverter<LyraLabelPlacement>('top') })
  labelPlacement: LyraLabelPlacement = 'top';
  private _labelDisplay: LyraLabelDisplay = 'visible';
  /** Whether the caption renders visibly or only as an accessible name (`'hidden'`).
   *  Unsupported values, and a removed attribute, read as `'visible'`.
   * @attr label-display
   * @default 'visible'
   */
  @property({ attribute: 'label-display', reflect: true, converter: DURATION_LABEL_DISPLAY })
  get labelDisplay(): LyraLabelDisplay { return this._labelDisplay; }
  set labelDisplay(next: LyraLabelDisplay) {
    const normalized = DURATION_LABEL_DISPLAY.normalizeReflected(this, 'label-display', next);
    const old = this._labelDisplay;
    if (old === normalized) return;
    this._labelDisplay = normalized;
    this.requestUpdate('labelDisplay', old);
  }
  private _appearance: LyraAppearance = 'outlined';
  /** Visual treatment of the field frame, from the shared `LyraAppearance` vocabulary.
   *  Unsupported values, and a removed attribute, read as `'outlined'`.
   * @default 'outlined'
   */
  @property({ reflect: true, converter: DURATION_APPEARANCE })
  get appearance(): LyraAppearance { return this._appearance; }
  set appearance(next: LyraAppearance) {
    const normalized = DURATION_APPEARANCE.normalizeReflected(this, 'appearance', next);
    const old = this._appearance;
    if (old === normalized) return;
    this._appearance = normalized;
    this.requestUpdate('appearance', old);
  }
  /** Rounds the field frame to a full pill by swapping `--lr-input-radius` to `--lr-radius-pill`. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Shared field size. */
  @property({ reflect: true, converter: declaredDefaultConverter<LyraSize>('m') }) size: LyraSize = 'm';
  /** Native virtual keyboard, editing assistance and autofill hints. */
  @property({ attribute: 'inputmode' }) override inputMode = '';
  /** Native virtual keyboard action hint. */
  @property({ attribute: 'enterkeyhint' }) override enterKeyHint = '';
  /** Whether native spellchecking is enabled. Removing the attribute restores the `false` default.
   * @default false */
  @property({ converter: falseDefaultSpellcheckConverter }) override spellcheck = false;
  /** Native automatic capitalization preference. */
  @property() override autocapitalize = '';
  /** Native autofill hint. Removing the attribute restores the `off` default. */
  @property({ useDefault: true }) autocomplete = 'off';
  private readonly autocorrectState = new AutocorrectState(this, false);
  /** Native editing-assistance state. Removing the attribute, or writing `null`, restores the
   * `false` default.
   * @default false
   */
  @property({ converter: { fromAttribute: (value: string | null) => value !== null && normalizeAutocorrect(value) } })
  override get autocorrect(): boolean { return this.autocorrectState.value; }
  override set autocorrect(next: boolean | 'off' | 'on') { this.autocorrectState.set(next ?? false); }

  private _readonly = false;
  /** Prevents editing while preserving form submission.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get readonly(): boolean { return this._readonly; }
  set readonly(next: boolean) {
    const old = this._readonly;
    this._readonly = Boolean(next);
    // Written now, not on the next render: the attribute alone bars constraint validation.
    this.toggleAttribute('readonly', this._readonly);
    if (old === this._readonly) return;
    this.updateValidity();
    this.requestUpdate('readonly', old);
  }

  private draft: string | undefined;
  // The locale the shown text was last rendered in, so a draft is re-formatted when it changes.
  private draftLocale?: string;
  private readonly slots = new SlotPresenceController(this, { namedOnly: true });
  private externalLabel?: ResolvedAriaRelationshipLease;
  private readonly descriptions = new HostDescriptionController(this, () => this.input);

  /** Normalized numeric amount in the selected unit, or null for a blank or invalid draft. */
  override get value(): number | null { return super.value; }
  override set value(next: number | null) {
    const amount = durationAmount(next);
    if (!isEditEcho(this, amount)) this.draft = undefined;
    super.value = amount;
    this.requestUpdate();
  }

  /** Native text field, available after first render. */
  get input(): HTMLInputElement | null { return this.shadowRoot?.querySelector('input') ?? null; }
  protected override interactionChanged(): void {
    this.requestUpdate();
  }

  /** Declared here (not only inherited) so the documented form-reset member stays on this element's
   *  public surface; the shared reset also clears the interaction flag behind `:state(user-*)`. */
  override formResetCallback(): void {
    super.formResetCallback();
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
    this.syncInvalidPresentation();
  }

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    setCustomState(this.internals, 'blank', this.value === null && !this.draft);
    this.syncInvalidPresentation();
  }

  private syncInvalidPresentation(): void {
    if (!this.hasUpdated) return;
    const invalid = !isBarredFromValidation(this, this.internals) && this.hasInteracted && !this.internals.validity.valid;
    this.toggleAttribute('data-invalid', invalid);
    this.renderRoot.querySelector<HTMLElement>('[part~="input-wrapper"]')?.toggleAttribute('data-user-invalid', invalid);
  }

  private quantity(value: number): string {
    return getNumberFormat(this.effectiveLocale, {
      style: 'unit', unit: this.unit === 'seconds' ? 'second' : 'minute', unitDisplay: 'long',
      maximumFractionDigits: 10,
    }).format(value);
  }

  protected override updateValidity(): void {
    const set = (flags: ValidityStateFlags, message?: () => string) => this[SET_ANCHORED_VALIDITY](flags, message);
    const value = this.value;
    if (isBarredFromValidation(this, this.internals)) return set({});
    if (value === null) {
      if (this.draft?.trim()) return set({ badInput: true }, () => this.localize('durationInputInvalid', undefined, { format: this.format }));
      if (this.required) return set({ valueMissing: true }, () => this.localize('fieldRequired'));
    } else {
      if (durationWholeSeconds(value, this.unit) === null)
        return set({ badInput: true }, () => this.localize('durationInputInvalid', undefined, { format: this.format }));
      const min = finiteNumber(this.min ?? -Number.MAX_VALUE, -Number.MAX_VALUE);
      const max = finiteNumber(this.max ?? Number.MAX_VALUE, Number.MAX_VALUE);
      const step = finiteNumber(this.step ?? 0, 0);
      if (value < min)
        return set({ rangeUnderflow: true }, () => this.localize('durationInputMinimum', undefined, { min: this.quantity(min) }));
      if (value > max)
        return set({ rangeOverflow: true }, () => this.localize('durationInputMaximum', undefined, { max: this.quantity(max) }));
      if (step > 0 && !durationMatchesStep(value, finiteNumber(this.min ?? 0, 0), step, this.unit))
        return set({ stepMismatch: true }, () => this.localize('durationInputStep', undefined, { step: this.quantity(step) }));
    }
    set({});
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // The effective locale also follows an inherited `lang`, which `changed` never names.
    const locale = this.effectiveLocale;
    const relocalized = this.draftLocale !== undefined && locale !== this.draftLocale;
    this.draftLocale = locale;
    if (changed.has('unit') || changed.has('format') || (relocalized && this.value !== null)) this.draft = undefined;
    this.updateValidity();
  }

  private onEdit = (event: Event): void => {
    if (isLiveDisabled(this) || this.readonly) {
      event.stopPropagation();
      const input = event.currentTarget as HTMLInputElement;
      const expected = this.draft ?? formatDurationDraft(this.value, this.unit, this.format, this.effectiveLocale);
      if (input.value !== expected) input.value = expected;
      return;
    }
    const draft = (event.currentTarget as HTMLInputElement).value;
    const value = parseDurationDraft(draft, this.unit, this.format, this.effectiveLocale);
    // A commit re-formats a parsed draft and drops a blank one, so its placeholder shows again.
    this.draft = event.type === 'change' && (value !== null || !draft.trim()) ? undefined : draft;
    super.value = value;
    this.requestUpdate();
    relayNativeEvent(this, event);
    if (event.type === 'input') this.emit('lr-input', { value });
    else this.emit('lr-change', { value });
  };

  override render(): TemplateResult {
    const caption = Boolean(normalizeLabel(this.label) || this.slots.has('label'));
    const barred = isBarredFromValidation(this, this.internals);
    // Slotted error content is the author's replacement for the built-in validation message.
    const surfacedError = !barred && this.hasInteracted && !this.slots.has('error') ? this.validationMessage : '';
    const supporting = { presence: this.slots, idPrefix: 'duration', hint: this.hint, helpTextSlot: false,
      errorText: this.errorText || surfacedError };
    const state = formControlSupportingState(supporting);
    const text = this.draft ?? formatDurationDraft(this.value, this.unit, this.format, this.effectiveLocale);
    const userInvalid = !barred && this.hasInteracted && !this.internals.validity.valid;
    return html`<div part="form-control">
      <label part="form-control-label" for="duration" ?hidden=${!caption}>
        <span part="label">${this.label}<slot name="label"></slot></span>
      </label>
      <div part="base input-wrapper" ?data-user-invalid=${userInvalid}><input id="duration" part="input" type="text" dir="ltr"
        placeholder=${this.placeholder} ?disabled=${this.effectiveDisabled}
        ?readonly=${this.readonly} ?required=${this.required}
        aria-label=${this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel) ?? (caption ? nothing : this.localize('duration'))}
        aria-describedby=${state.describedBy ?? nothing} aria-invalid=${state.hasError ? 'true' : 'false'}
        inputmode=${this.inputMode || 'text'} spellcheck=${this.spellcheck}
        autocapitalize=${this.autocapitalize || nothing} autocomplete=${this.autocomplete || nothing}
        autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)} enterkeyhint=${this.enterKeyHint || nothing}
        .value=${live(text)}
        @input=${this.onEdit} @change=${this.onEdit}
        @focus=${this.relayFocus} @blur=${this.relayFocus} @keydown=${this.onKeyDown}
      /></div>
      ${renderFormControlHintError({ ...supporting, ...state })}
    </div>`;
  }

  private relayFocus = (event: FocusEvent): void => {
    if (event.type === 'focus' && isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };
  private onKeyDown = (event: KeyboardEvent): void => {
    if (!isLiveDisabled(this) && !this.readonly) submitOnEnter(this, event);
  };
}

declare global {
  interface HTMLElementTagNameMap { 'lr-duration-input': LyraDurationInput; }
}
