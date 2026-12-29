import { declaredDefaultConverter } from '../../../internal/converters.js';
import { nothing, type PropertyValues, type TemplateResult } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { property } from 'lit/decorators.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR, resolveValidityAnchor } from '../../../internal/anchored-validity.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { BUILDER_CHILD_EVENTS, containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { DATE_INPUT_DRAFT, readDateTime, SET_TIME_STEP_ORIGIN } from '../../../internal/date-time-value.js';
import { FormAssociated, isBarredFromValidation, isEditEcho, isLiveDisabled, REPLACE_VALUE, type FormSubmissionValue } from '../../../internal/form-associated.js';
import { describesUnexposedRequired, formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { dispatchNativeEvent, dispatchNativeInputEvent } from '../../../internal/native-event-relay.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { timeStepConverter, timeStepMismatch } from '../../../internal/time-step.js';
import { tag } from '../../../internal/prefix.js';
import {
  appearanceConverter,
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraAppearance,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
  type LyraSize,
} from '../../../internal/variants.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import type { LyraDateInput } from '../date-picker/date-input.class.js';
import type { LyraTimeInput } from '../input/time-input.class.js';
import { submitOnEnter } from '../../../internal/submit-on-enter.js';
import { styles } from './date-time-input.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_dateTimeInputInvalid, LYRA_DEFAULT_timeInputLabel, LYRA_DEFAULT_timeInputStepMessage } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_date, LYRA_DEFAULT_dateInputMaxMessage, LYRA_DEFAULT_dateInputMinMessage, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


const DATE_TIME_APPEARANCE = appearanceConverter('outlined');

interface DateTimeChange { value: string; previousValue: string }
export interface LyraDateTimeInputEventMap {
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-input': CustomEvent<DateTimeChange>;
  'lr-change': CustomEvent<DateTimeChange>;
  'lr-invalid': CustomEvent<null>;
}

class LyraDateTimeInputBase extends LyraElement<LyraDateTimeInputEventMap> {}

/**
 * Edits one date and time with a localized calendar and segmented clock. A named zone gives
 * the form a UTC instant. Without a zone it submits a timezone-free local date and time, and an
 * assigned instant (`Z` or an explicit offset) is read on the browser's own wall clock.
 * Host `aria-describedby` targets and `ariaDescribedByElements` describe the editor group ahead of
 * its own hint and error. The editors' popup, clear and validity events stay inside the field.
 * @customElement lr-date-time-input
 * @attr value - Initial ISO date and time, restored on form reset.
 * @slot label - Caption for the combined field.
 * @slot hint - Supporting text.
 * @slot error - Validation guidance.
 * @csspart form-control - Group containing both editors and their caption.
 * @csspart form-control-label - Group caption.
 * @csspart label - Caption text.
 * @csspart base - Wrapping row of editors.
 * @csspart date - Date editor.
 * @csspart date-input-wrapper - Forwarded `input-wrapper` of the composed `<lr-date-input>`.
 * @csspart date-input - Forwarded `input` of the composed `<lr-date-input>`.
 * @csspart date-clear-button - Forwarded `clear-button` of the composed `<lr-date-input>`.
 * @csspart date-expand-button - Forwarded `expand-button` of the composed `<lr-date-input>`.
 * @csspart date-popup - Forwarded `popup` of the composed `<lr-date-input>`.
 * @csspart date-picker - Forwarded `date-picker` of the composed `<lr-date-input>`.
 * @csspart time - Time editor.
 * @csspart time-input-wrapper - Forwarded `input-wrapper` of the composed `<lr-time-input>`.
 * @csspart time-input - Forwarded `input` of the composed `<lr-time-input>`.
 * @csspart time-segment - Forwarded `segment` of the composed `<lr-time-input>`.
 * @csspart time-clear-button - Forwarded `clear-button` of the composed `<lr-time-input>`.
 * @csspart time-expand-button - Forwarded `expand-button` of the composed `<lr-time-input>`.
 * @csspart time-popup - Forwarded `popup` of the composed `<lr-time-input>`.
 * @csspart hint - Supporting text.
 * @csspart error - Validation feedback.
 * @cssprop --lr-form-control-height - Single-line field height used to align a start-placed label.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Caption font size.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Caption font weight.
 * @cssprop [--lr-form-control-label-color=inherit] - Caption text color.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Caption line height.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Caption text alignment.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Caption text transform.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while `label-placement="start"`.
 * @cssprop [--lr-form-control-label-gap=var(--lr-space-xs)] - Space between the caption and editors.
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Width below which `label-placement="start"` collapses above the editors.
 * @cssprop [--lr-form-control-required-content=' *'] - Text of the required field marker.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required marker color.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space before the required marker.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Border of both editors
 *   while the combined field matches `:state(user-invalid)`; a focused editor keeps its focus border.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with `lr-date-time-input:state(required)`.
 * @cssstate optional - Matches while `required` is not set: the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints.
 * @cssstate invalid - Matches while it does not, from the very first render, before the user has
 * interacted. Use `user-invalid` for error styling.
 * @cssstate user-valid - `valid`, but only after the user has edited, blurred or submitted it.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * state rather than `invalid`, so a pristine required field does not look broken.
 * @event input - Native event after a user edit.
 * @event change - Native event after a changed value commits.
 * @event focus - Native focus relayed when focus enters the field from outside.
 * @event blur - Native blur relayed when focus leaves the field to outside.
 * @event lr-input - A user edit with detail `{ value, previousValue }`.
 * @event lr-change - A committed edit with detail `{ value, previousValue }`.
 * @event lr-invalid - Cancelable failed validity check. Preventing default suppresses native feedback.
 * @status experimental
 * @since 35.0.0
 */
export class LyraDateTimeInput extends FormAssociated(LyraDateTimeInputBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    date: LYRA_DEFAULT_date,
    dateInputMaxMessage: LYRA_DEFAULT_dateInputMaxMessage,
    dateInputMinMessage: LYRA_DEFAULT_dateInputMinMessage,
    dateTimeInputInvalid: LYRA_DEFAULT_dateTimeInputInvalid,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    timeInputLabel: LYRA_DEFAULT_timeInputLabel,
    timeInputStepMessage: LYRA_DEFAULT_timeInputStepMessage,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraDateTimeInput>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value', 'min', 'max', 'step', 'time-zone')];
  }

  static override styles = [LyraElement.styles, sizes, styles];
  /** Reporting zone. New ambiguous clock times use their earlier occurrence. */
  @property({ attribute: 'time-zone', converter: declaredDefaultConverter('') }) timeZone = '';
  /**
   * Inclusive lower date-time bound: a local date and time, or an instant with `Z` or an offset.
   * Instants are read in `time-zone`, or in the browser's zone when no zone is set. Its date
   * also disables earlier days in the calendar.
   */
  @property({ converter: declaredDefaultConverter('') }) min = '';
  /** Inclusive upper date-time bound, read like `min`. Its date also disables later days in the calendar. */
  @property({ converter: declaredDefaultConverter('') }) max = '';
  /** Allowed interval in seconds, based on min, the default value, or the epoch. */
  @property({ converter: timeStepConverter }) step: number | 'any' = 60;
  /** Caption shared by the date and time editors. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /** Visual size forwarded to both the date and time editors on the shared control ladder.
   * @default 'm' */
  @property({ reflect: true, useDefault: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';
  /** Visual treatment forwarded to both the date and time editors.
   * @default 'outlined' */
  @property({ reflect: true, useDefault: true, converter: DATE_TIME_APPEARANCE })
  appearance: LyraAppearance = 'outlined';
  /** Rounds both editors to full pill shapes. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Shows the clear action on both editors while populated; same as `clearable`. */
  @property({ type: Boolean, reflect: true, attribute: 'with-clear' }) withClear = false;
  /** Alias of {@link withClear}, kept in sync without reflecting a second attribute.
   *  @default false */
  @property({ type: Boolean })
  get clearable(): boolean {
    return this.withClear;
  }
  set clearable(next: boolean) {
    this.withClear = Boolean(next);
  }
  /** Controls whether the caption renders visibly (`'visible'`) or stays screen-reader-only (`'hidden'`).
   * @attr label-display
   * @default 'visible' */
  @property({ attribute: 'label-display', reflect: true, useDefault: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';
  /** Positions the caption above (`'top'`) or inline-start beside (`'start'`) the editors.
   * @attr label-placement
   * @default 'top' */
  @property({ attribute: 'label-placement', reflect: true, useDefault: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';
  /** Text below the editors. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  /** Author-supplied error guidance. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  /** Accessible name of the combined group. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  private _readonly = false;
  /** Prevent edits while preserving form submission. Bars constraint validation as soon as it is
   *  written, so validity, `aria-invalid` and the error text never trail the attribute by a render.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get readonly(): boolean { return this._readonly; }
  set readonly(next: boolean) {
    const previous = this._readonly;
    this._readonly = Boolean(next);
    // The platform answers `willValidate` from the attribute, so reflect before revalidating.
    this.toggleAttribute('readonly', this._readonly);
    this.updateValidity();
    this.syncValidityStates();
    this.requestUpdate('readonly', previous, { reflect: false });
  }

  private readonly slots = new SlotPresenceController(this);
  private readonly hostDescription = new HostDescriptionController(this,
    () => this.renderRoot.querySelector<HTMLElement>('[role="group"]'));
  private displaySource = '';
  private partial = false;
  private edited = false;
  private dateDraft: string | null | undefined;
  private beforeEdit: string | undefined;
  private syncEditors = false;

  private get dateField() { return this.shadowRoot?.querySelector<LyraDateInput>(tag('date-input')); }
  private get timeField() { return this.shadowRoot?.querySelector<LyraTimeInput>(tag('time-input')); }

  /** @internal Native validation anchors to the date editor's text field, else the clock. */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return resolveValidityAnchor(this.dateField) ?? resolveValidityAnchor(this.timeField) ?? null;
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    // The editors' own input, change, popup, clear and validity events never surface as this
    // field's events; handleEdit republishes each edit once from the host.
    containShadowChildEvents(root, BUILDER_CHILD_EVENTS);
    const containInternalFocus = (event: Event): void => {
      const target = event.target;
      const related = (event as FocusEvent).relatedTarget;
      if (target && typeof (target as Node).getRootNode === 'function' &&
          (target as Node).getRootNode() === root &&
          isElementNode(related) && composedContains(this, related)) {
        event.stopPropagation();
      }
    };
    root.addEventListener('focus', containInternalFocus);
    root.addEventListener('blur', containInternalFocus);
    return root;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
  }

  override get value(): string { return readDateTime(super.value, this.timeZone)?.value ?? ''; }
  override set value(next: string | null) {
    const source = next ?? '';
    if (this.edited && isEditEcho(this, source)) {
      super.value = source;
      return;
    }
    this.displaySource = this.timeZone ? (readDateTime(source, this.timeZone)?.value ?? source) : source;
    this.partial = false;
    this.edited = false;
    this.dateDraft = undefined;
    this.beforeEdit = undefined;
    super.value = this.displaySource;
    // Write the editors now: a controlled write from an `lr-input` listener must already be what
    // they hold when the same gesture's `lr-change` is combined, not only after the next render.
    this.syncEditors = !this.syncEditorValues();
    this.requestUpdate();
  }

  override formResetCallback(): void {
    super.formResetCallback();
    this.clearEditors();
  }

  override formStateRestoreCallback(state: FormSubmissionValue, reason: 'autocomplete' | 'restore'): void {
    super.formStateRestoreCallback(state, reason);
    this.setInteracted(false);
    this.clearEditors();
  }

  /** Closes both editors and drops their unfinished text and error look; they then show the value. */
  private clearEditors(): void {
    const date = this.dateField;
    const time = this.timeField;
    if (date) {
      void date.hide?.();
      date.formResetCallback?.();
    }
    if (time) {
      void time.hide?.();
      time.formResetCallback?.();
    }
    this.syncEditors = !this.syncEditorValues();
    this.requestUpdate();
  }

  /** Paints `displaySource` into both editors; `false` while they are not rendered yet. */
  private syncEditorValues(): boolean {
    const date = this.dateField;
    const time = this.timeField;
    if (!date || !time) return false;
    const parts = readDateTime(this.displaySource, this.timeZone);
    for (const [editor, text] of [[date, parts?.date ?? ''], [time, parts?.time ?? '']] as const) {
      // An editor defined later than this field takes the plain property until it upgrades.
      if (REPLACE_VALUE in editor) editor[REPLACE_VALUE](text);
      else (editor as { value: string }).value = text;
    }
    return true;
  }

  protected override commitFormValue(source: string): void {
    this.internals.setFormValue(readDateTime(source, this.timeZone)?.value ?? '', source);
  }

  private boundText(milliseconds: number): string {
    return getDateTimeFormat(this.effectiveLocale, {
      timeZone: this.timeZone || 'UTC', dateStyle: 'medium', timeStyle: 'medium',
    }).format(milliseconds);
  }

  protected override updateValidity(): void {
    const set = (flags: ValidityStateFlags, message?: () => string) => this[SET_ANCHORED_VALIDITY](flags, message);
    if (isBarredFromValidation(this, this.internals)) return set({});
    const current = readDateTime(super.value, this.timeZone);
    if (this.partial || (!current && super.value)) return set({ badInput: true }, () => this.localize('dateTimeInputInvalid'));
    if (!current) return this.required ? set({ valueMissing: true }, () => this.localize('fieldRequired')) : set({});
    const min = readDateTime(this.min, this.timeZone);
    const max = readDateTime(this.max, this.timeZone);
    if (min && current.milliseconds < min.milliseconds)
      return set({ rangeUnderflow: true }, () => this.localize('dateInputMinMessage', undefined, { min: this.boundText(min.milliseconds) }));
    if (max && current.milliseconds > max.milliseconds)
      return set({ rangeOverflow: true }, () => this.localize('dateInputMaxMessage', undefined, { max: this.boundText(max.milliseconds) }));
    // Steps count on the wall clock the control shows, which a zone's offset and its changes shift.
    const wall = (value: { date: string; time: string }) => Date.parse(`${value.date}T${value.time}Z`);
    const base = min ?? readDateTime(this.defaultValue, this.timeZone);
    if (timeStepMismatch(wall(current), base ? wall(base) : 0, this.step))
      return set({ stepMismatch: true }, () => this.localize('timeInputStepMessage'));
    set({});
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('timeZone')) {
      const checkpoint = this.captureLiveValueCheckpoint();
      // The value attribute can arrive before the time-zone attribute during upgrade.
      // Resolve the wall time once, retaining the native default/dirty relationship.
      const source = this.timeZone ? (readDateTime(checkpoint.value, this.timeZone)?.value ?? checkpoint.value) : checkpoint.value;
      if (source !== checkpoint.value) this.restoreLiveValueCheckpoint({ ...checkpoint, value: source });
      this.displaySource = source;
      this.dateDraft = undefined;
      this.partial = false;
      this.beforeEdit = undefined;
      this.syncEditors = true;
      this.commitFormValue(super.value);
    }
    this.updateValidity();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.syncEditors) this.syncEditors = !this.syncEditorValues();
    this.timeField?.[SET_TIME_STEP_ORIGIN]?.(this.stepOriginOfDay());
  }

  private reconcileDateDraft(event: Event): void {
    if (event.target !== this.dateField || this.dateDraft === undefined || this.readonly || isLiveDisabled(this)) return;
    const date = this.dateField;
    const time = this.timeField;
    if (!date || !time) return;
    const draft = date[DATE_INPUT_DRAFT]();
    if (draft === this.dateDraft) return;
    this.dateDraft = draft === date.value ? undefined : draft;
    const day = this.dateDraft === undefined ? date.value : this.dateDraft;
    const baseline = readDateTime(super.value || this.beforeEdit || '', this.timeZone);
    const unchanged = baseline && day === baseline.date &&
      readDateTime(day + 'T' + time.value, '')?.time === baseline.time;
    const combined = day && time.value ? readDateTime(day + 'T' + time.value, this.timeZone) : undefined;
    const next = unchanged ? baseline.value : combined?.value ?? '';
    this.partial = !next && (day === null || Boolean(day || time.value) || time.validity.badInput);
    const previousValue = this.value;
    super.value = next;
    this.beforeEdit = undefined;
    this.requestUpdate();
    if (previousValue !== next) this.emitInput(next, previousValue);
  }

  private emitInput(value: string, previousValue: string): void {
    dispatchNativeInputEvent(this);
    this.emit('lr-input', { value, previousValue });
  }

  private handleEdit(event: CustomEvent<{ value: string; previousValue?: string }>): void {
    event.stopPropagation();
    if (this.readonly || isLiveDisabled(this)) return;
    const date = this.dateField;
    const time = this.timeField;
    if (!date || !time) return;
    const commit = event.type === 'lr-change';
    const previousValue = this.value;
    this.beforeEdit ??= previousValue;
    if (event.target === date) {
      // Calendar selections already publish their ISO date. Native typing can still be an
      // incomplete localized string, and must invalidate the form before a blur commits it.
      const committedDate = commit || event.detail.value !== event.detail.previousValue;
      this.dateDraft = committedDate ? undefined : date[DATE_INPUT_DRAFT]();
    } else if (this.dateDraft !== undefined) {
      const liveDraft = date[DATE_INPUT_DRAFT]();
      this.dateDraft = liveDraft === date.value ? undefined : liveDraft;
    }
    const day = this.dateDraft === undefined ? date.value : this.dateDraft;
    const current = readDateTime(super.value, this.timeZone);
    const unchanged = current && day === current.date &&
      readDateTime(day + 'T' + time.value, '')?.time === current.time;
    const combined = day && time.value ? readDateTime(day + 'T' + time.value, this.timeZone) : undefined;
    const next = unchanged ? current.value : combined?.value ?? '';
    this.partial = !next && (day === null || Boolean(day || time.value) || time.validity.badInput);
    this.edited = true;
    super.value = next;
    this.requestUpdate();
    if (commit) {
      const before = this.beforeEdit;
      this.beforeEdit = undefined;
      if (before !== next) {
        dispatchNativeEvent(this, 'change');
        this.emit('lr-change', { value: next, previousValue: before });
      }
    } else {
      this.emitInput(next, previousValue);
    }
  }

  /** Enter in an editor submits the form, which the editors inside this shadow root do not belong to.
   *  Capturing sees an open popup before the editor closes it; the submission itself runs after the
   *  key event, so the editor has committed its text by then. */
  private readonly submitListener = {
    capture: true,
    handleEvent: (event: KeyboardEvent): void => {
      const origin = event.composedPath()[0] as Element;
      if (isLiveDisabled(this) || this.readonly || this.dateField?.open || this.timeField?.open ||
          !(origin.localName === 'input' || origin.hasAttribute('data-segment'))) return;
      submitOnEnter(this, event);
    },
  };

  /** The first allowed clock time of the edited day. Steps count from one date and time, so an
   *  offset such as 09:30 with an hourly step is unknown to a clock that sees only its own day. */
  private stepOriginOfDay(): number | null {
    if (this.step === 'any') return null;
    const wall = (value: { date: string; time: string }): number => Date.parse(`${value.date}T${value.time}Z`);
    const base = readDateTime(this.min, this.timeZone) ?? readDateTime(this.defaultValue, this.timeZone);
    const day = this.dateField?.value || base?.date;
    if (!day) return null;
    const step = this.step * 1000;
    const offset = (base ? wall(base) : 0) - wall({ date: day, time: '00:00' });
    const origin = ((offset % step) + step) % step;
    // A step of more than a day can skip this one; the clock then keeps the time it starts from.
    return origin < 86_400_000 || !base ? origin : wall({ date: '1970-01-01', time: base.time });
  }

  protected override interactionChanged(): void {
    this.requestUpdate();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    this.dateField?.focus(options);
  }
  override blur(): void { this.dateField?.blur(); this.timeField?.blur(); }
  override click(): void { if (!isLiveDisabled(this) && !deferClick(this)) this.dateField?.click(); }

  override render(): TemplateResult {
    const parts = readDateTime(this.displaySource, this.timeZone);
    const minDate = readDateTime(this.min, this.timeZone)?.date ?? '';
    const maxDate = readDateTime(this.max, this.timeZone)?.date ?? '';
    const barred = isBarredFromValidation(this, this.internals);
    // Slotted error content is the author's replacement for the built-in validation message.
    const surfacedError = !barred && (this.edited || this.hasInteracted) && !this.slots.has('error')
      ? this.validationMessage
      : '';
    const support = { presence: this.slots, idPrefix: 'date-time', hint: this.hint,
      errorText: this.errorText || surfacedError, helpTextSlot: false };
    const requiredCue = this.required && this.localize('fieldRequired');
    const requiredTextId = describesUnexposedRequired(requiredCue, support.errorText) ? 'date-time-required' : '';
    const state = formControlSupportingState({ ...support, extraDescribedBy: [requiredTextId] });
    const hasLabel = Boolean(this.label || this.slots.has('label'));
    const hostLabel = hostAriaLabel(this);
    const dateTag = unsafeStatic(tag('date-input'));
    const timeTag = unsafeStatic(tag('time-input'));
    return staticHtml`<div role="group" part="form-control" aria-labelledby=${hostLabel === null && hasLabel ? 'date-time-label' : nothing}
      aria-label=${hostLabel ?? nothing}
      aria-describedby=${state.describedBy ?? nothing} aria-invalid=${state.hasError ? 'true' : 'false'}>
      <div id="date-time-label" part="form-control-label" ?hidden=${!hasLabel}><span part="label">${this.label}<slot name="label"></slot></span></div>
      <div part="base" @keydown=${this.submitListener} @lr-input=${this.handleEdit} @lr-change=${this.handleEdit}
        @focusout=${this.reconcileDateDraft} @blur=${this.reconcileDateDraft}>
        <${dateTag} part="date"
          exportparts="input-wrapper:date-input-wrapper,input:date-input,clear-button:date-clear-button,expand-button:date-expand-button,popup:date-popup,date-picker:date-picker"
          .value=${parts?.date ?? ''} .timeZone=${this.timeZone}
          .min=${minDate} .max=${maxDate}
          .size=${this.size} .appearance=${this.appearance} ?pill=${this.pill}
          ?with-clear=${this.withClear}
          .locale=${this.renderMessageLocale} .strings=${this.strings} aria-label=${this.localize('date')}
          ?disabled=${this.effectiveDisabled} ?readonly=${this.readonly}></${dateTag}>
        <${timeTag} part="time"
          exportparts="input-wrapper:time-input-wrapper,input:time-input,segment:time-segment,clear-button:time-clear-button,expand-button:time-expand-button,popup:time-popup"
          .value=${parts?.time ?? ''} .step=${this.step}
          .size=${this.size} .appearance=${this.appearance} ?pill=${this.pill}
          ?with-clear=${this.withClear}
          .locale=${this.renderMessageLocale} .strings=${this.strings} aria-label=${this.localize('timeInputLabel')}
          ?disabled=${this.effectiveDisabled} ?readonly=${this.readonly}></${timeTag}>
      </div>${renderFormControlHintError({ ...support, ...state })}${requiredTextId
        ? staticHtml`<span id=${requiredTextId} hidden>${requiredCue}</span>`
        : nothing}
    </div>`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-date-time-input': LyraDateTimeInput; } }
