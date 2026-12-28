import { captureFocusContinuity } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { isLiveDisabled } from '../../../internal/form-associated.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { AnnouncementSinkController } from '../../../internal/announcer.js';
import { chevronIcon } from '../../../internal/icons.js';
import {
  blankNumberConverter, literalSetConverter, trueDefaultBooleanConverter,
  declaredDefaultConverter,
} from '../../../internal/converters.js';
import {
  installDeprecatedAliases,
  type LyraAliasMapping,
  type LyraDeprecatedAliases,
} from '../../../internal/deprecated-aliases.js';
import { LyraInputShared, type LyraInputEventMap } from './input-shared.js';
import { focusRing } from '../../../internal/interactive-control.styles.js';
import { buildKeypadCssText } from './keypad.styles.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { styles as numberInputStyles } from './number-input.styles.js';
import { KEYPAD_BACKSPACE_GLYPH, KEYPAD_DIGIT_ROWS, renderKeypad } from './keypad.js';
import { appearanceConverter, type LyraAppearance } from '../../../internal/variants.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import { isBarredFromValidation, isEditEcho } from '../../../internal/form-associated.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import {
  formatLocaleNumber, formatUngroupedNumber, localeNumberSymbols, parseLocaleNumber, parseUngroupedDecimal,
} from '../../../internal/number-input-locale.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_inputEmailMismatch, LYRA_DEFAULT_inputMaximum, LYRA_DEFAULT_inputMinimum, LYRA_DEFAULT_inputPatternHint, LYRA_DEFAULT_inputStepMismatch, LYRA_DEFAULT_inputUrlMismatch, LYRA_DEFAULT_numberInputDecrease, LYRA_DEFAULT_numberInputIncrease, LYRA_DEFAULT_periodPickerApply, LYRA_DEFAULT_timeInputEmptySegment, LYRA_DEFAULT_timeInputRangeMessage } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_cancel, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputPatternMismatch, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_kbdBackspaceWord, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Number-input events, including the native cancelable edit veto exposed by its mapped API. */
export interface LyraNumberInputEventMap extends LyraInputEventMap {
  beforeinput: InputEvent;
}

/** Which marks typed text may use as its decimal separator: the effective locale's own, with its
 *  grouping (`'locale'`), or exactly one comma or one period with no grouping (`'any'`). */
export type LyraNumberInputDecimalSeparator = 'locale' | 'any';
const DECIMAL_SEPARATOR = literalSetConverter<LyraNumberInputDecimalSeparator>(['locale', 'any'], 'locale');
const invertBoolean: LyraAliasMapping = (value) => !value;

/**
 * `<lr-number-input>` — a numeric field with the `lr-input` form, validation, and native editing
 * contract, plus its own increment/decrement stepper pair. It shares that implementation without
 * extending `LyraInput`: its `type` is fixed to `number`, and it has no password reveal members.
 *
 * The steppers replace the browser's built-in spin buttons rather than sitting beside them:
 * native spin buttons are hidden by default, and `withNativeSpinButtons` (`with-native-spin-buttons`)
 * opts back into them. Both properties are independently settable, so `without-steppers
 * with-native-spin-buttons` returns the field to a plain native `<input type="number">`.
 *
 * Each stepper drives the inherited `stepUp()`/`stepDown()`, so `min`/`max` clamping and decimal
 * handling are the platform's. Unlike those silent methods, a stepper *click* is a user edit and
 * emits the same `input`/`lr-input`/`change`/`lr-change` sequence typing would — but only when the
 * value actually moved, so clicking at a bound is inert rather than emitting a no-op edit.
 *
 * The steppers are deliberately outside the tab order (`tabindex="-1"`), like the native spin
 * buttons they stand in for: a keyboard user steps the value with ArrowUp/ArrowDown on the field
 * itself, which the native `<input type="number">` already handles, so making them tab stops would
 * add two stops per field for no new capability. A click returns focus to the field.
 *
 * The component retains the complete shared size sheet inherited conceptually from `lr-input`:
 * compact tiers grow only enough for the stepper hit targets, while `l` and `xl` retain their
 * larger control heights. The mirrored `small`, `medium`, and `large` spellings render exactly as
 * canonical `s`, `m`, and `l`, including row height, padding, and native-input font size.
 *
 * `localized` opts into locale-aware entry: the field then reads and shows numbers with the
 * grouping and decimal separators of the effective locale (`25.000` and `10,24` in `de`), while
 * `value`, the submitted form value, `valueAsNumber` and range/step validity keep the native
 * `type="number"` form (`25000`, `10.24`). The internal input becomes a text field with spinbutton
 * semantics; ArrowUp/ArrowDown step the value as the native field does (readonly or disabled, they
 * keep the text field's caret movement), committing any typed text once. Grouping is checked, so
 * text the locale would not write (`10.24` in `de`, `10,24` in `en`) reports `badInput` instead
 * of being misread. Typed text stays as entered until `change` or blur, which re-format it.
 *
 * `decimal-separator="any"` opts into ungrouped decimal entry instead: exactly one comma or one
 * period is the fractional separator in every locale, so `12,34` and `12.34` both read `12.34` in
 * `en` and in `fr`. A second separator, mixed or repeated, and any group separator report
 * `badInput`. `value`, the submitted value and range/step validity stay canonical (`12.34`), and a
 * committed entry re-displays ungrouped with the locale's decimal symbol. It implies `localized`
 * text entry; the default `'locale'` keeps locale-strict parsing.
 *
 * Inherited stepUp/stepDown use pending value, step, min, and max properties synchronously
 * and remain event-silent. Removed label/hint/help-text/error-text content is safely omitted.
 *
 * @customElement lr-number-input
 * @event beforeinput - The internal native input's cancelable `InputEvent`, which bubbles and
 *   composes through the host. Calling `preventDefault()` on the host vetoes the edit.
 * @slot decrement-icon - Replaces the decrement stepper's built-in chevron.
 * @slot increment-icon - Replaces the increment stepper's built-in chevron.
 * @csspart base - Compatibility name for the control row; use `number-input`.
 * @csspart number-input - The numeric control row. It is the same node as `base` and the inherited
 *   `input-wrapper` part.
 * @csspart keypad - Optional on-screen numeric keypad.
 * @csspart keypad-output - Localized value being entered on the keypad.
 * @csspart keypad-key - Each digit, decimal, backspace or action button.
 * @csspart stepper - Shared part on both stepper buttons.
 * @csspart stepper-increment - The increment button.
 * @csspart stepper-decrement - The decrement button.
 * @csspart stepper-up - Lyra compatibility name on `stepper-increment`.
 * @csspart stepper-down - Lyra compatibility name on `stepper-decrement`.
 * @cssprop [--lr-keypad-key-min-size=var(--lr-icon-button-size)] - Minimum inline and block size
 *   for each on-screen keypad button.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate blank - The live value is empty.
 * @cssstate focused - Focus is within the numeric input.
 * @status stable
 * @since 4.0.0
 */
export class LyraNumberInput extends LyraInputShared {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    cancel: LYRA_DEFAULT_cancel,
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
    kbdBackspaceWord: LYRA_DEFAULT_kbdBackspaceWord,
    numberInputDecrease: LYRA_DEFAULT_numberInputDecrease,
    numberInputIncrease: LYRA_DEFAULT_numberInputIncrease,
    periodPickerApply: LYRA_DEFAULT_periodPickerApply,
    timeInputEmptySegment: LYRA_DEFAULT_timeInputEmptySegment,
    timeInputRangeMessage: LYRA_DEFAULT_timeInputRangeMessage,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Intrinsic validator catalog for the numeric control. */
  static get validators(): LyraFormValidator<LyraNumberInput>[] {
    return [currentValidityValidator<LyraNumberInput>(
      'disabled', 'value', 'required', 'readonly', 'pattern', 'min', 'max', 'step',
      'minlength', 'maxlength', 'match', 'localized', 'decimal-separator', 'keypad',
    )];
  }
  static override styles = [...LyraInputShared.styles, numberInputStyles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    withoutSpinButtons: ['withNativeSpinButtons', invertBoolean, invertBoolean],
  };

  override addEventListener<K extends keyof LyraNumberInputEventMap>(
    type: K,
    listener: (this: this, event: LyraNumberInputEventMap[K]) => unknown,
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

  override removeEventListener<K extends keyof LyraNumberInputEventMap>(
    type: K,
    listener: (this: this, event: LyraNumberInputEventMap[K]) => unknown,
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

  /** The native type, always `number`. Assigning another value is ignored. */
  override get type(): 'number' {
    return 'number';
  }
  override set type(next: 'number') {
    this.ignoreTypeWrite(next);
  }

  protected override get inputWrapperParts(): string {
    return `${super.inputWrapperParts} number-input`;
  }

  protected override get rendersValueInTemplate(): boolean {
    return true;
  }

  /** Reads and shows numbers with the grouping and decimal separators of the effective locale
   *  (`lang`/`locale`), e.g. `25.000` and `10,24` in `de`. `value` and the submitted form value stay
   *  in the native `type="number"` form (`25000`, `10.24`). Unset (the default) keeps the native
   *  number field unchanged. Pair it with `inputmode="decimal"` when fractions are expected, so
   *  touch keyboards offer the decimal separator. */
  @property({ type: Boolean, reflect: true }) localized = false;

  /** `'any'` accepts exactly one comma or one period as the fractional separator in every locale
   *  and rejects grouping, for forms that promise either decimal mark; the field then shows its
   *  value ungrouped with the locale's decimal symbol. `value` stays canonical (`12.34`). The
   *  default `'locale'` keeps the native field, or `localized`'s locale-strict parsing.
   *  Unsupported values read as `'locale'`. */
  @property({ attribute: 'decimal-separator', converter: DECIMAL_SEPARATOR })
  decimalSeparator: LyraNumberInputDecimalSeparator = 'locale';

  /** Whether ungrouped comma-or-period entry is on. */
  private get anySeparator(): boolean {
    return this.decimalSeparator === 'any';
  }

  /** Whether the native field is a text field this class parses and formats. */
  private get textEntry(): boolean {
    return this.localized || this.keypad || this.anySeparator;
  }

  private parseEntry(text: string): string | null {
    return this.anySeparator ? parseUngroupedDecimal(text, this.effectiveLocale) : parseLocaleNumber(text, this.effectiveLocale);
  }

  /** Displays an on-screen keypad for this field and localizes the numeric editing surface. */
  @property({ type: Boolean, reflect: true }) keypad = false;
  /** Maximum fractional digits in keypad entries, from 0 (integers) to 150. */
  @property({ attribute: 'fraction-digits', converter: blankNumberConverter(2) }) fractionDigits = 2;
  /** Maximum total digits in keypad entries, excluding the sign and separator, from 1 to 150. */
  @property({ attribute: 'max-digits', converter: blankNumberConverter(16) }) maxDigits = 16;

  private keypadSession?: { original: string; text: string };
  private keypadWriting = false;
  // Registered with the host, so its polite channel follows connection and adoption; `updated()`
  // keeps the channel mounted while `keypad` is set, ahead of the first announcement.
  private readonly keypadAnnouncements = new AnnouncementSinkController(this);

  /** Hides the increment/decrement pair for a bare numeric field. */
  @property({ type: Boolean, attribute: 'without-steppers' }) withoutSteppers = false;

  /** Numeric inputs use the outlined field treatment by default. */
  @property({ reflect: true, converter: appearanceConverter('outlined') }) override appearance: LyraAppearance = 'outlined';
  /** Requests a numeric virtual keyboard unless the consumer chooses `decimal`. */
  @property({ attribute: 'inputmode', converter: declaredDefaultConverter('numeric') }) override inputMode = 'numeric';
  /** Native step-grid default. */
  @property({ useDefault: true }) override step: number | 'any' | undefined = 1;
  /** Restores the browser's built-in spin buttons. Defaults to `false` so the component's own
   *  steppers are not shown alongside native spin buttons; combine with `without-steppers` for a
   *  plain native `<input type="number">`. */
  @property({ type: Boolean, attribute: 'with-native-spin-buttons', reflect: true })
  withNativeSpinButtons = false;

  /**
   * Suppresses the browser's built-in spin buttons (defaults to `true` here).
   * @deprecated Use `with-native-spin-buttons` (`withNativeSpinButtons`), which has the opposite meaning.
   */
  @property({ type: Boolean, attribute: 'without-spin-buttons', converter: trueDefaultBooleanConverter, reflect: false })
  override withoutSpinButtons = true;

  /** Shoelace alias for {@link withoutSpinButtons}. */
  @property({ type: Boolean, attribute: 'no-spin-buttons' }) noSpinButtons = false;

  protected override get hidesSpinButtons(): boolean {
    return !this.withNativeSpinButtons || this.noSpinButtons;
  }

  // Text typed in localized mode, kept as entered until the edit is committed; `null` shows the
  // formatted `value`. `pendingTextEdit` carries a parse from `valueFromNativeText()` into the
  // `value` write that immediately follows it, so only that write keeps the typed text.
  private draftText: string | null = null;
  // Whether `draftText` did not parse, judged in the locale and separator mode it was typed in, so
  // a later locale change neither validates nor invalidates text the user has not re-entered.
  private draftUnparsed = false;
  private pendingTextEdit?: { text: string; value: string; unparsed: boolean };
  // The entry mode a draft was last shown under: a parsed draft re-formats when it changes.
  private draftMode?: string;

  constructor() {
    super();
    this.addEventListener('focusin', this.onFocusWithin);
    this.addEventListener('focusout', this.onBlurWithin);
    this.addEventListener('change', this.commitDraft);
    this.addEventListener('keydown', this.onLocalizedKeyDown);
  }

  override get value(): string {
    return super.value;
  }

  override set value(next: string | null) {
    if (!this.keypadWriting && (this.pendingTextEdit || next !== this.value)) this.keypadSession = undefined;
    const edit = this.pendingTextEdit;
    // A vetoed edit and a reset end the edit in progress before they write, so both still restore
    // the text here.
    if (!edit && !this.keypadWriting && this.pendingEditOrigin !== undefined && isEditEcho(this, next ?? '')) {
      super.value = next;
      return;
    }
    this.pendingTextEdit = undefined;
    const keepsDraft = edit !== undefined && edit.value === (next ?? '');
    const draftText = keepsDraft ? edit.text : null;
    const draftUnparsed = keepsDraft && edit.unparsed;
    const draftChanged = draftText !== this.draftText || draftUnparsed !== this.draftUnparsed;
    this.draftText = draftText;
    this.draftUnparsed = draftUnparsed;
    super.value = next;
    // The draft is not reactive and the base setter skips an unchanged canonical value, so a write
    // that only replaces or discards the draft (a reset, `value = ''` over unparsed text, or a typed
    // draft over the same value) still repaints the text and its spinbutton value text.
    if (draftChanged) this.requestUpdate();
  }

  protected override get nativeInputType(): string {
    return this.textEntry ? 'text' : super.nativeInputType;
  }

  protected override get nativeInputText(): string {
    if (this.keypad && this.keypadSession) return this.keypadText(this.keypadSession.text);
    if (!this.textEntry) return super.nativeInputText;
    return this.draftText ?? (this.anySeparator ? formatUngroupedNumber : formatLocaleNumber)(this.value, this.effectiveLocale);
  }

  protected override valueFromNativeText(text: string): string {
    if (!this.textEntry) return super.valueFromNativeText(text);
    const parsed = this.parseEntry(text);
    const value = parsed ?? '';
    this.pendingTextEdit = { text, value, unparsed: parsed === null };
    return value;
  }

  /** @internal Retain the parse result of an unchanged draft across locale changes. */
  protected override valueFromNativeChange(text: string): string {
    if (this.textEntry && text === this.draftText) {
      this.pendingTextEdit = { text, value: this.value, unparsed: this.draftUnparsed };
      return this.value;
    }
    return super.valueFromNativeChange(text);
  }

  /** A localized field edits text, so a detached `type="number"` input keeps the platform's own
   *  stepping, `valueAsNumber` and range/step/required validity. */
  protected override get constraintControl(): HTMLInputElement | null {
    const rendered = super.constraintControl;
    return this.textEntry && rendered ? this.constraintProbe : rendered;
  }

  /** Whether the localized field holds typed text that did not parse when it was typed. */
  private get hasUnparsedDraft(): boolean {
    return this.textEntry && this.draftText !== null && this.draftUnparsed;
  }

  protected override updateValidity(): void {
    if (this.hasUnparsedDraft && !isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({ badInput: true }, () => this.localize('valueInvalid'));
      return;
    }
    super.updateValidity();
  }

  private commitDraft = (): void => {
    if (this.draftText === null || this.hasUnparsedDraft) return;
    this.draftText = null;
    this.requestUpdate();
  };

  private onLocalizedKeyDown = (event: KeyboardEvent): void => {
    // A readonly or disabled field cannot step, so its arrows keep their native caret movement.
    if (!this.textEntry || event.defaultPrevented || isLiveDisabled(this) || this.readonly || shouldIgnoreNavigationKey(event)) return;
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (event.composedPath()[0] !== this.input) return;
    event.preventDefault();
    this.stepFromButton(event.key === 'ArrowUp' ? 'up' : 'down');
  };

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // A draft that parsed re-displays as its value in a new locale or separator mode; one that did
    // not stays as typed, still reported as bad input. Leaving text entry drops either.
    const mode = `${this.textEntry}|${this.effectiveLocale}|${this.decimalSeparator}`;
    if (this.draftText !== null && this.draftMode !== undefined && mode !== this.draftMode) {
      if (!this.textEntry || !this.draftUnparsed) {
        this.draftText = null;
        this.draftUnparsed = false;
      }
    }
    this.draftMode = mode;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('localized') || changed.has('keypad') || changed.has('decimalSeparator')) this.updateValidity();
    if (changed.has('keypad')) this.keypadAnnouncements.setExclusiveChannel(this.keypad ? 'polite' : undefined);
    if (!this.keypad || this.effectiveDisabled || this.readonly) this.keypadSession = undefined;
    this.ensureKeypadStyles();
    this.syncSpinbuttonSemantics();
  }

  private ensureKeypadStyles(): void {
    if (this.keypad && this.shadowRoot) adoptStyles(this.shadowRoot, buildKeypadCssText(focusRing.cssText));
  }

  /** A text field loses the implicit spinbutton role of `type="number"`; restore it, and its
   *  value attributes, while localized. Lit does not own these attributes, so they are cleared
   *  again when the field returns to the native number input. */
  private syncSpinbuttonSemantics(): void {
    const native = this.input;
    if (!native || (!this.textEntry && !native.hasAttribute('role'))) return;
    const attributes: Record<string, string | null> = { role: null, 'aria-valuenow': null, 'aria-valuetext': null, 'aria-valuemin': null, 'aria-valuemax': null };
    if (this.textEntry) {
      const number = this.valueAsNumber;
      const min = Number(this.min);
      const max = Number(this.max);
      attributes['role'] = 'spinbutton';
      attributes['aria-valuenow'] = Number.isFinite(number) ? String(number) : null;
      attributes['aria-valuetext'] = native.value === '' ? null : native.value;
      // A blank or whitespace-only bound is no bound natively; `Number('  ')` would publish `0`.
      attributes['aria-valuemin'] = this.min != null && String(this.min).trim() !== '' && Number.isFinite(min) ? String(min) : null;
      attributes['aria-valuemax'] = this.max != null && String(this.max).trim() !== '' && Number.isFinite(max) ? String(max) : null;
    }
    for (const [name, value] of Object.entries(attributes)) {
      if (value === null) native.removeAttribute(name);
      else if (native.getAttribute(name) !== value) native.setAttribute(name, value);
    }
  }

  private onFocusWithin = (): void => {
    setCustomState(this.internals, 'focused', true);
  };

  private onBlurWithin = (event: FocusEvent): void => {
    const related = isElementNode(event.relatedTarget) ? event.relatedTarget : null;
    if (related && composedContains(this, related)) return;
    setCustomState(this.internals, 'focused', false);
    this.commitDraft();
  };

  private stepFromButton(direction: 'up' | 'down'): void {
    if (isLiveDisabled(this) || this.readonly) return;
    const retainsFocus = captureFocusContinuity(this);
    const before = this.value;
    const editPending = this.pendingEditOrigin !== undefined || this.nativeChangePending;
    const checkpoint = this.writeUserEdit(() => {
      if (direction === 'up') this.stepUp();
      else this.stepDown();
    });
    if (this.value !== before) {
      // One snapshot for the whole gesture: a listener rewriting `value` between the native and
      // library events must not make this step's `lr-input` and `lr-change` disagree.
      const value = this.value;
      this.announceUserEdit('insertReplacementText');
      this.commitUserEdit(value, checkpoint);
      // The step committed any text typed before it; the native `change` that text still fires on
      // blur must not commit it a second time.
      if (editPending) this.markNativeTextCommitted();
    } else if (!editPending) {
      // A step at a bound changed nothing; its checkpoint must not become a later edit's origin.
      this.clearEditCheckpoint();
    }
    // The buttons are not tab stops, so a click would otherwise leave focus nowhere useful --
    // hand it to the field the user is editing, matching the clear button's own behavior.
    if (retainsFocus()) this.input?.focus();
  }

  private onStepUp = (): void => {
    this.stepFromButton('up');
  };

  private onStepDown = (): void => {
    this.stepFromButton('down');
  };

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.ensureKeypadStyles();
    this.keypadAnnouncements.adopted();
  }

  override disconnectedCallback(): void {
    this.keypadSession = undefined;
    // Removing a focused field dispatches no `focusout` in every engine.
    setCustomState(this.internals, 'focused', false);
    super.disconnectedCallback();
  }

  override formResetCallback(): void {
    this.keypadSession = undefined;
    super.formResetCallback();
  }

  private keypadText(text: string): string {
    const symbols = localeNumberSymbols(this.effectiveLocale);
    return text.replace(/[0-9.-]/g, digit => {
      if (digit === '.') return symbols.decimal;
      if (digit === '-') return symbols.negativePrefix;
      return symbols.localDigits.get(digit) ?? digit;
    });
  }

  private keypadInput(value: string, inputType: string, data: string | null): void {
    this.keypadWriting = true;
    try { this.writeUserEdit(() => { this.value = value; }); } finally { this.keypadWriting = false; }
    this.requestUpdate();
    // Each tap feeds a `debounce`d `lr-input-settled` the way a keystroke does.
    this.announceUserEdit(inputType, data);
  }

  private pressKeypad(key: string): void {
    if (!this.keypad || isLiveDisabled(this) || this.readonly) return;
    const session = this.keypadSession;
    if (key === 'apply' || key === 'cancel') {
      if (!session) return;
      if (key === 'apply' && !this.reportValidity()) return;
      this.keypadSession = undefined;
      this.requestUpdate();
      if (key === 'cancel') {
        if (this.value !== session.original) this.keypadInput(session.original, 'insertReplacementText', this.keypadText(session.original));
        this.clearEditCheckpoint();
        this.keypadAnnouncements.announcePolite(this.keypadText(this.value) || this.localize('timeInputEmptySegment'));
        return;
      }
      // Compared with the value the uncommitted edit started from, which includes keyboard edits
      // made before the keypad session began.
      if (this.value !== (this.pendingEditOrigin ?? session.original)) this.commitUserEdit(this.value);
      else this.clearEditCheckpoint();
      return;
    }
    const original = session?.original ?? this.value;
    const text = session?.text ?? (key === 'backspace' ? this.value : '');
    const fractions = finiteInteger(this.fractionDigits, 2, 0, 150);
    let next: string;
    if (key === 'backspace') {
      if (!text) return;
      next = text.slice(0, -1);
    } else if (key === '.') {
      if (!fractions || text.includes('.')) return;
      next = (text || '0') + '.';
    } else {
      if (!/^[0-9]$/.test(key) || text.replace(/[^0-9]/g, '').length >= finiteInteger(this.maxDigits, 16, 1, 150)) return;
      const fraction = text.split('.')[1];
      if (fraction !== undefined && fraction.length >= fractions) return;
      next = text + key;
    }
    // A lone sign, with or without a separator, is no number yet: start again from blank.
    if (next === '-' || next === '-.') next = '';
    this.keypadSession = { original, text: next };
    const canonical = next.endsWith('.') ? next.slice(0, -1) : next;
    const inputType = key === 'backspace' ? 'deleteContentBackward' : session ? 'insertText' : 'insertReplacementText';
    this.keypadInput(canonical, inputType, key === 'backspace' ? null : this.keypadText(key));
    if (this.keypadSession?.text === next) {
      this.keypadAnnouncements.announcePolite(this.keypadText(next) || this.localize('timeInputEmptySegment'));
    }
  }

  /** @internal The numeric-entry pad: localized digits and separator, backspace, Cancel and Apply. */
  private renderKeypad(): TemplateResult {
    const blocked = this.effectiveDisabled || this.readonly;
    const fractional = finiteInteger(this.fractionDigits, 2, 0, 150) > 0;
    const keys = [...KEYPAD_DIGIT_ROWS, '0', ...(fractional ? ['.'] : [])].map(key => ({ key, text: this.keypadText(key) }));
    return renderKeypad(
      {
        label: this.keypadLabel,
        output: this.keypadText(this.keypadSession?.text ?? this.value),
        keys: [...keys, { key: 'backspace', text: KEYPAD_BACKSPACE_GLYPH, name: this.localize('kbdBackspaceWord') }],
        actions: [
          { key: 'cancel', text: this.localize('cancel'), disabled: !this.keypadSession },
          { key: 'apply', text: this.localize('periodPickerApply'), disabled: !this.keypadSession },
        ],
        disabled: blocked,
        onKey: this.onKeypadKey,
      },
      html,
      nothing,
    );
  }

  protected override renderAfterControl(): unknown {
    return this.keypad ? this.renderKeypad() : nothing;
  }

  private onKeypadKey = (key: string): void => {
    this.pressKeypad(key);
  };

  protected override renderControls(): TemplateResult | typeof nothing {
    if (this.withoutSteppers) return nothing;
    const inert = this.effectiveDisabled || this.readonly;
    return html`<button
        part="stepper stepper-decrement stepper-down"
        type="button"
        tabindex="-1"
        ?disabled=${inert}
        aria-label=${this.localize('numberInputDecrease')}
        @click=${this.onStepDown}
        ><span aria-hidden="true" inert><slot name="decrement-icon">${chevronIcon()}</slot></span></button
      ><button
        part="stepper stepper-increment stepper-up"
        type="button"
        tabindex="-1"
        ?disabled=${inert}
        aria-label=${this.localize('numberInputIncrease')}
        @click=${this.onStepUp}
        ><span aria-hidden="true" inert><slot name="increment-icon">${chevronIcon()}</slot></span></button
      >`;
  }
}
declare global { interface HTMLElementTagNameMap { 'lr-number-input': LyraNumberInput; } }
