import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { LyraInputShared, type LyraInputType } from './input-shared.js';
import { createInputValidators } from './input-validators.js';
import { eyeIcon, eyeOffIcon } from '../../../internal/icons.js';
import { focusRing } from '../../../internal/interactive-control.styles.js';
import type { LyraFormValidator } from '../form-validator.js';
import { styles as passwordToggleStyles } from './password-toggle.styles.js';
import { normalizeLengthLimit } from '../../../internal/length-constraints.js';
import { literalSetConverter, optionalStringConverter } from '../../../internal/converters.js';
import { isLiveDisabled } from '../../../internal/form-associated.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { announceLoadNotice, renderLoadNotice } from '../../../internal/load-notice.js';
import { loadNoticeStyles } from '../../../internal/load-notice.styles.js';
/** @renderController StagedKeypadController */
import type { StagedKeypadController, StagedKeypadRuntime } from './input-staged-keypad-runtime.js';
import {
  invokeInputAdapter,
  maskPrefixLength,
  parseMaskedValue,
  projectCaretAfterFormat,
  type LyraInputFormatValue,
  type LyraInputParseValue,
} from './input-mask.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_hidePassword, LYRA_DEFAULT_inputEmailMismatch, LYRA_DEFAULT_inputMaximum, LYRA_DEFAULT_inputMinimum, LYRA_DEFAULT_inputPatternHint, LYRA_DEFAULT_inputStepMismatch, LYRA_DEFAULT_inputUrlMismatch, LYRA_DEFAULT_periodPickerApply, LYRA_DEFAULT_showPassword, LYRA_DEFAULT_timeInputEmptySegment, LYRA_DEFAULT_timeInputRangeMessage } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_cancel, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputPatternMismatch, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_kbdBackspaceWord, LYRA_DEFAULT_retry, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type { LyraInputDirection, LyraInputType, LyraInputEventMap } from './input-shared.js';
export type { LyraInputFormatValue, LyraInputParseValue } from './input-mask.js';
/** When on-screen `keypad` edits commit: per tap (`'immediate'`) or on Apply (`'staged'`). */
export type LyraInputKeypadCommit = 'immediate' | 'staged';

const INPUT_TYPES = new Set<LyraInputType>([
  'text',
  'password',
  'email',
  'number',
  'time',
  'search',
  'date',
  'datetime-local',
  'tel',
  'url',
]);
const KEYPAD_COMMIT = literalSetConverter<LyraInputKeypadCommit>(['immediate', 'staged'], 'immediate');

type StagedKeypadModule = typeof import('./input-staged-keypad-runtime.js');
let stagedKeypadModule: StagedKeypadModule | undefined;
let stagedKeypadLoad: Promise<StagedKeypadModule | undefined> | undefined;

function loadStagedKeypadModule(): Promise<StagedKeypadModule | undefined> {
  stagedKeypadLoad ??= import('./input-staged-keypad-runtime.js').then(
    (mod) => {
      stagedKeypadModule = mod;
      return mod;
    },
    () => {
      stagedKeypadLoad = undefined;
      return undefined;
    },
  );
  return stagedKeypadLoad;
}

/**
 * `<lr-input>` — a single-line plain-text input primitive, the `lr-*` equivalent of a plain
 * `wa-input`, form-associated via the `FormAssociated` mixin (same shape as `<lr-textarea>`).
 *
 * Ships the same opt-in `label`/`hint`/`errorText` form-control chrome as `<lr-textarea>`/
 * `<lr-select>` (props + matching named slots + `form-control`/`form-control-label`/`hint`/`error`
 * parts) — left unset, the chrome stays hidden. `size` uses the same `2xs`–`xl` scale as
 * `<lr-select>`/`<lr-combobox>`, and `appearance` the shared fill/border vocabulary.
 * `type="password"` renders a `password-toggle` eye-icon button — opt-in via the
 * `password-toggle` attribute — that flips the internal native input between
 * `type="password"`/`type="text"` and tracks `passwordVisible`. `type="email"`/`type="number"`
 * (with `min`/`max`/`step`) delegate constraint validation to the internal native `<input>`'s own
 * browser-computed `validity`, bridged into this element's `ElementInternals` by `updateValidity()`
 * — as do `minlength`/`maxlength`/`pattern`, which constrain the text-bearing types.
 * `type="date"`/`type="datetime-local"`/`type="search"`/`type="tel"`/`type="time"`/`type="url"`
 * forward straight through to the matching native input behavior, the same as `type="text"`.
 * The date/time types render the browser's native control, whose displayed format follows the
 * browser/OS locale, not the active Lyra locale; use `<lr-date-input>` for dates formatted in the
 * active locale, `<lr-time-input>` for a segmented locale-aware time, or `<lr-native-time-input>`.
 *
 * A host `aria-label` is forwarded to the internal textbox via the typed `accessibleLabel` property.
 * A host `aria-describedby` is resolved onto that native input, ahead of its own hint/error/
 * required descriptions, so externally-owned guidance remains valid across the shadow boundary.
 * Where the browser reflects ARIA element references, host `ariaDescribedByElements` is forwarded
 * the same way, so a description in an enclosing tree an IDREF cannot reach still applies.
 * Host `aria-labelledby` is deliberately not projected: the native `<label>` already owns this
 * control's visible label relationship.
 *
 * Forwards the full native selection/editing surface (`selectionStart`/`selectionEnd`,
 * `setSelectionRange()`, `setRangeText()`), the same as `<lr-textarea>`, in addition to
 * `focus()`/`blur()`/`select()`, `showPicker()`, and `stepUp()`/`stepDown()`.
 *
 * The declarative `match` property pairs this field with a sibling one (by id, resolved in this
 * element's own root, or by direct element reference) and fails validity — a localized
 * `customError` — whenever the two values disagree, once every other constraint already reports
 * valid; see its own doc comment for the full contract. There is no dedicated password-purpose
 * preset, by deliberate decision rather than an oversight: the one platform detail a preset would
 * actually save — `autocomplete` — has no single correct value for "a password field" (`new-password`
 * on a set/change/reset flow, `current-password` on a login one, never derivable from the other), so
 * a `purpose`/`preset` property would still take a second parameter carrying that same distinction,
 * trading the existing attributes for an invented vocabulary that a migrating `wa-`/`sl-`/native
 * `<input type="password">` author would have to learn instead of carrying over unchanged. Compose
 * `type="password"`, `password-toggle`, `autocomplete="new-password"`, and `match` directly for a
 * set/change/reset confirmation pair; a login field needs only `type="password"` and
 * `autocomplete="current-password"`.
 *
 * Pressing Enter submits the ancestor `<form>`, the implicit submission a native `<input>`
 * performs — the internal input is inside a shadow root and has no form owner of its own, so the
 * platform can never do it here. Bubbling keydown listeners on the host or an ancestor may veto
 * submission with `preventDefault()`. The form's first submit control becomes
 * `SubmitEvent.submitter` when enabled (an `<lr-button type="submit">` included, via its own `click()`); a
 * modifier-held or IME-composition Enter is ignored, and a form with no submit button submits only
 * from a single field — all of it the platform's own rules, shared with every other lyra text
 * control through `internal/submit-on-enter.ts`.
 *
 * Component-scoped theme inputs remain undeclared on the host, so values inherited from an
 * ancestor theme wrapper override size, appearance, and pill fallbacks. A value set directly on
 * the input still wins. The same theme contract applies to `<lr-number-input>` and `<lr-native-time-input>`,
 * which reuse the shared input implementation. The password reveal members and a settable `type`
 * belong to `<lr-input>` alone; those fields and `<lr-recurrence-input>` have a fixed type and do not
 * extend `LyraInput`.
 *
 * A rendered clear action keeps every tier at its exact shared control height: its hit target
 * overhangs the row instead of growing it. A password action's hit target is capped at the tier
 * height (never below the 24px minimum target), so it grows the `2xs` through `m` rows only by the
 * row border around it; `l` and `xl` keep their shared control heights.
 *
 * Removing label, hint, help-text, or error-text omits the content and restores the
 * empty default.
 *
 * `keypad` adds an on-screen digit pad (0–9 and backspace) below a text-like field for touch
 * entry of identifiers that mix letters from the device keyboard with digits from the pad. Keys
 * edit at the caret and emit the same `input`/`lr-input`/`change`/`lr-change` sequence as a
 * stepper click; the form value and validity follow each key. Set `keypad-commit="staged"` to
 * buffer digit and backspace taps into a live `keypad-output` readout without mutating `value` or
 * emitting events until localized Apply is activated, while Cancel, Escape or an outside press
 * discards the draft cleanly.
 *
 * @customElement lr-input
 * @slot show-password-icon - Replaces the glyph shown while the password is hidden.
 * @slot hide-password-icon - Replaces the glyph shown while the password is visible.
 * @csspart password-toggle - The show/hide-password button, rendered only for `type="password"`
 *   with `password-toggle` set.
 * @csspart password-toggle-button - Wrapper around the password-toggle icon.
 * @csspart keypad - Optional on-screen digit keypad (`keypad`).
 * @csspart keypad-output - Live draft readout inside the keypad while `keypad-commit="staged"`.
 * @csspart keypad-key - Each digit, backspace, or staged action key on the keypad.
 * @csspart load-error - Message in place of the keypad when its code could not be loaded.
 * @csspart load-retry - Button beside `load-error` that loads the keypad again.
 * @cssprop [--lr-keypad-key-min-size=var(--lr-icon-button-size)] - Minimum inline and block size
 *   for each on-screen keypad button.
 * @status stable
 * @since 4.0.0
 */
export class LyraInput extends LyraInputShared {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    cancel: LYRA_DEFAULT_cancel,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    hidePassword: LYRA_DEFAULT_hidePassword,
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
    periodPickerApply: LYRA_DEFAULT_periodPickerApply,
    retry: LYRA_DEFAULT_retry,
    showPassword: LYRA_DEFAULT_showPassword,
    timeInputEmptySegment: LYRA_DEFAULT_timeInputEmptySegment,
    timeInputRangeMessage: LYRA_DEFAULT_timeInputRangeMessage,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [...LyraInputShared.styles, passwordToggleStyles, loadNoticeStyles];

  private _type: LyraInputType = 'text';
  /** Native input type. Unsupported runtime strings normalize to `text` at the public boundary so
   * native validity, type-dependent chrome, and the reflected host state cannot diverge. */
  @property({ reflect: true })
  override get type(): LyraInputType {
    return this._type;
  }
  override set type(next: LyraInputType) {
    const old = this._type;
    this._type = INPUT_TYPES.has(next) ? next : 'text';
    // Lit never reflects a change that came from the attribute itself, and an unchanged result
    // requests no update at all, so an unsupported attribute is repaired here.
    if (this._type !== next && this.hasAttribute('type') && this.getAttribute('type') !== this._type) {
      this.setAttribute('type', this._type);
    }
    if (old !== this._type) this.requestUpdate('type', old);
  }
  /** `type="password"` only — renders the built-in show/hide-password button. Opt-in: a bare
   *  `type="password"` field ships no toggle at all, so a consumer whose threat model or visual
   *  design excludes one is not forced to hide it with CSS. */
  @property({ type: Boolean, attribute: 'password-toggle', reflect: true })
  passwordToggle = false;
  /** `type="password"` only — whether the field currently reveals its raw text. Toggled by the
   *  built-in `password-toggle` button (named by its action, no `aria-pressed`); also settable by a
   *  consumer up front, with or without that button being rendered. */
  @property({ type: Boolean, attribute: 'password-visible' }) passwordVisible =
    false;

  /** Shows an on-screen digit keypad below the field for touch entry. Each key inserts its ASCII
   *  digit verbatim at the caret (replacing a selection) and backspace deletes before the caret,
   *  while letters stay on the device keyboard — for identifiers such as `RO123`. Each key press
   *  is one complete edit, like a stepper click: `input`/`lr-input`, then `change`/`lr-change`.
   *  `maxlength` is respected; disabled and read-only fields disable the keys. Renders for the
   *  caret-bearing types `text`, `search`, `tel`, `url` and `password` only. */
  @property({ type: Boolean, reflect: true }) keypad = false;

  private _keypadCommit: LyraInputKeypadCommit = 'immediate';

  /** Controls when on-screen `keypad` taps commit to `value`: `'immediate'` (the default) applies
   *  each key tap directly; `'staged'` buffers taps into a live `keypad-output` readout with
   *  localized Cancel and Apply actions so `value` and form events stay unchanged until Apply.
   *  Escape or an outside press discards an active draft cleanly.
   *  @attr keypad-commit
   *  @default 'immediate' */
  @property({ attribute: 'keypad-commit', reflect: true, useDefault: true, converter: KEYPAD_COMMIT })
  get keypadCommit(): LyraInputKeypadCommit {
    return this._keypadCommit;
  }
  set keypadCommit(next: LyraInputKeypadCommit) {
    const normalized = KEYPAD_COMMIT.normalizeReflected(this, 'keypad-commit', next);
    const old = this._keypadCommit;
    if (old === normalized) return;
    this._keypadCommit = normalized;
    if (normalized !== 'staged' && this.#stagedKeypadDraft) this.#clearStagedKeypad();
    this.requestUpdate('keypadCommit', old);
  }

  #stagedKeypadDraft?: { text: string; caret: number };
  #stagedApplying = false;
  #stagedRuntime?: StagedKeypadRuntime;
  readonly #onStagedKeydown = (event: KeyboardEvent): void => {
    if (!this.#stagedKeypadDraft || event.defaultPrevented || event.isComposing || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.#cancelStagedKeypad(true);
  };

  override get value(): string {
    return super.value;
  }

  override set value(next: string | null) {
    if (this.#stagedKeypadDraft && !this.#stagedApplying) this.#clearStagedKeypad();
    super.value = next;
  }

  /**
   * Declarative display mask for caret-bearing text inputs (`text`, `search`, `tel`, `url`,
   * `password`). Pattern tokens: `9` or `#` for ASCII digits, `a` for ASCII letters, `*` for
   * alphanumeric characters, and any other character as a literal separator. `value` and form
   * submission hold the clean unmasked characters while the input displays the masked text.
   */
  @property({ converter: optionalStringConverter }) mask?: string;

  /**
   * Optional display formatter callback receiving the canonical `value` and returning the formatted
   * string rendered in the native `<input>`. Only active on caret-bearing text inputs; unset leaves
   * display text identical to `value`.
   */
  @property({ attribute: false }) formatValue?: LyraInputFormatValue;

  /**
   * Optional parser callback receiving the edited display text from the native `<input>` and
   * returning the canonical `value` stored and submitted by the form control.
   */
  @property({ attribute: false }) parseValue?: LyraInputParseValue;

  /** Shoelace alias for {@link withoutSpinButtons}. */
  @property({ type: Boolean, attribute: 'no-spin-buttons' }) noSpinButtons = false;

  protected override get nativeInputType(): string {
    return this.type === 'password' && this.passwordVisible ? 'text' : super.nativeInputType;
  }

  protected override get hidesSpinButtons(): boolean {
    return this.withoutSpinButtons || this.noSpinButtons;
  }

  get #hasFormattingHook(): boolean {
    return TEXT_KEYPAD_TYPES.has(this.type) && (
      Boolean(this.mask)
      || typeof this.formatValue === 'function'
      || typeof this.parseValue === 'function'
    );
  }

  protected override get nativeMaxLength(): number | undefined {
    return this.#hasFormattingHook ? undefined : super.nativeMaxLength;
  }

  /** Whether the element was upgraded with server markup, which stays true if hydrating it fails. */
  readonly #served = Boolean(this.shadowRoot);

  /** Whether the field shows the unformatted value: until the formatting code and, over server
   *  markup, the second render arrive. Text typed there repeats no mask literals. */
  #showsUnformatted = true;

  protected override get nativeInputText(): string {
    // The server renders the unformatted value, so the first render over its markup does too: any
    // other text would count as a newer application value and replace what the visitor has typed.
    if (!this.#hasFormattingHook || (this.#served && !this.hasUpdated)) return super.nativeInputText;
    // Only the mask waits for the on-demand code. `parseValue` reads what `formatValue` has shown.
    const base = this.mask && stagedKeypadModule ? stagedKeypadModule.formatMaskedValue(this.value, this.mask) : this.value;
    return typeof this.formatValue === 'function'
      ? invokeInputAdapter(this.formatValue, base, base)
      : base;
  }

  protected override valueFromNativeText(text: string, unmasked = this.#showsUnformatted): string {
    if (!this.#hasFormattingHook) return super.valueFromNativeText(text);
    // Parsing never waits for the on-demand code: the submitted value has to be right without it.
    const parsed = invokeInputAdapter(this.parseValue, text, text);
    return this.mask ? parseMaskedValue(parsed, this.mask, unmasked) : parsed;
  }

  protected override get rewritesNativeText(): boolean {
    return this.#hasFormattingHook;
  }

  protected override afterNativeInput(editedText: string, editedCaret: number | null): void {
    if (!this.#hasFormattingHook) return;
    const input = this.input;
    if (!input) return;
    const unmasked = this.#showsUnformatted;
    if (stagedKeypadModule) this.#showsUnformatted = false;
    // Without the on-demand code, text that did not change the value stays as typed.
    const formatted = stagedKeypadModule ? this.nativeInputText : input.value;
    if (editedText === formatted) return;
    if (input.value !== formatted) {
      input.value = formatted;
      this.recordNativeInputText(formatted);
    }
    if (editedCaret !== null) {
      const nextCaret = projectCaretAfterFormat(
        editedText,
        editedCaret,
        formatted,
        sample => this.valueFromNativeText(sample),
        this.mask && typeof this.formatValue !== 'function' ? maskPrefixLength(this.mask) : 0,
        sample => this.valueFromNativeText(sample, unmasked),
      );
      try {
        input.setSelectionRange(nextCaret, nextCaret);
      } catch {
        /* Input type or state does not accept selection writes. */
      }
    }
  }

  static get validators(): LyraFormValidator<LyraInput>[] {
    return createInputValidators<LyraInput>();
  }

  get #isStagedTextKeypad(): boolean {
    return this.keypad && this._keypadCommit === 'staged' && TEXT_KEYPAD_TYPES.has(this.type);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.hydratingRender && this.keypad) this.seedFirstRenderState(() => this.requestUpdate());
    if (this.#served && !this.hasUpdated && this.#hasFormattingHook) void this.updateComplete.then(() => this.requestUpdate());
    this.#showsUnformatted = !this.#hasFormattingHook || !stagedKeypadModule || (this.#served && !this.hasUpdated);
    const stagedReady = this.#isStagedTextKeypad && !this.effectiveDisabled && !this.readonly;
    if (!stagedReady && this.#stagedKeypadDraft) this.#clearStagedKeypad(false);
  }

  #ensureKeypadStyles(): void {
    if (this.keypad && this.shadowRoot && stagedKeypadModule) {
      stagedKeypadModule.adoptInputKeypadStyles(this.shadowRoot, focusRing.cssText);
    }
  }

  /** A failed load is not repeated by every render: the field stays usable without the keypad and
   *  formatting until it takes focus or connects again. */
  #stagedKeypadFailed?: 'keypad' | 'formatting' | undefined;
  get #wantsKeypad(): boolean {
    return this.keypad && TEXT_KEYPAD_TYPES.has(this.type);
  }
  private loadStagedKeypad = loadStagedKeypadModule;
  /** Formatting that is missing changes no control, so only the keypad has a notice. */
  get #keypadMissing(): boolean {
    return this.#stagedKeypadFailed === 'keypad' && !stagedKeypadModule && this.#wantsKeypad && !this.hydratingRender;
  }
  readonly #retryStagedKeypad = (): void => {
    this.removeEventListener('focus', this.#retryStagedKeypadOnFocus);
    if (!this.#stagedKeypadFailed) return;
    this.#stagedKeypadFailed = undefined;
    this.requestUpdate();
  };
  /** The retry button asks with its click. */
  readonly #retryStagedKeypadOnFocus = (): void => {
    if (this.shadowRoot?.activeElement?.getAttribute('part') !== 'load-retry') this.#retryStagedKeypad();
  };

  /** A keypad that is switched on after only the formatting failed asks for the code itself. */
  get #needsStagedKeypad(): boolean {
    return !stagedKeypadModule &&
      (this.#wantsKeypad ? this.#stagedKeypadFailed !== 'keypad' : this.#hasFormattingHook && !this.#stagedKeypadFailed);
  }

  /** Values set before registration arrive during the first render, so what they need loads for a second one. */
  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (this.#needsStagedKeypad) queueMicrotask(() => this.requestUpdate());
  }

  protected override scheduleUpdate(): void | Promise<unknown> {
    if (this.#needsStagedKeypad) {
      return this.loadStagedKeypad().then((mod) => {
        if (!mod) {
          this.#stagedKeypadFailed = this.#wantsKeypad ? 'keypad' : 'formatting';
          this.addEventListener('focus', this.#retryStagedKeypadOnFocus);
          void announceLoadNotice(this, () => this.localize('agentQuestionFormLoadFailed'), () => this.isConnected && this.#keypadMissing);
        }
        return super.scheduleUpdate();
      });
    }
    return super.scheduleUpdate();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.#ensureKeypadStyles();
    if (this.#isStagedTextKeypad) {
      this.#ensureStagedRuntime();
      this.#stagedRuntime?.setExclusiveChannel(true);
    } else {
      this.#stagedRuntime?.setExclusiveChannel(false);
    }
  }

  #createStagedRuntime(mod: StagedKeypadModule): StagedKeypadController {
    return new mod.StagedKeypadController(this, () => this.#cancelStagedKeypad(false));
  }

  #ensureStagedRuntime(): void {
    if (this.#stagedRuntime || !stagedKeypadModule) return;
    this.#stagedRuntime = this.#createStagedRuntime(stagedKeypadModule);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.#retryStagedKeypad();
    if (this.#stagedKeypadDraft) this.addEventListener('keydown', this.#onStagedKeydown);
  }

  override adoptedCallback(): void {
    this.#clearStagedKeypad();
    this.#stagedRuntime?.adopted();
    super.adoptedCallback();
    this.#ensureKeypadStyles();
  }

  override disconnectedCallback(): void {
    this.removeEventListener('keydown', this.#onStagedKeydown);
    this.#clearStagedKeypad();
    super.disconnectedCallback();
  }

  override formResetCallback(): void {
    this.#clearStagedKeypad();
    super.formResetCallback();
  }

  override formDisabledCallback(disabled: boolean): void {
    if (disabled) this.#clearStagedKeypad();
    super.formDisabledCallback(disabled);
  }

  protected override get rendersValueInTemplate(): boolean {
    return this.keypad && this._keypadCommit === 'staged';
  }

  #onTogglePasswordVisible = (): void => {
    if (isLiveDisabled(this)) return;
    this.passwordVisible = !this.passwordVisible;
  };

  protected override renderBuiltInActions(): unknown {
    if (this.type !== 'password' || !this.passwordToggle) return nothing;
    return html`<button
                part="password-toggle"
                type="button"
                ?disabled=${this.effectiveDisabled}
                aria-label=${this.localize(
                  this.passwordVisible ? 'hidePassword' : 'showPassword'
                )}
                @click=${this.#onTogglePasswordVisible}
                ><span part="password-toggle-button" aria-hidden="true" inert
                  >${this.passwordVisible
                    ? html`<slot name="hide-password-icon"
                        >${eyeOffIcon()}</slot
                      >`
                    : html`<slot name="show-password-icon"
                        >${eyeIcon()}</slot
                      >`}</span
                ></button
              >`;
  }

  protected override renderAfterControl(): unknown {
    if (this.#keypadMissing) return renderLoadNotice((key) => this.localize(key), this.#retryStagedKeypad, () => this.input, () => isLiveDisabled(this));
    return this.keypad ? this.#renderKeypad() : nothing;
  }

  /** @internal The on-screen keypad shown while `keypad` is set. */
  #renderKeypad(): TemplateResult | typeof nothing {
    // The server renders without the on-demand keypad, so the hydrating render does too.
    if (!stagedKeypadModule || this.hydratingRender || !TEXT_KEYPAD_TYPES.has(this.type)) return nothing;
    const staged = this._keypadCommit === 'staged';
    const draft = staged ? this.#stagedKeypadDraft : undefined;
    return stagedKeypadModule.renderInputKeypad(
      {
        label: this.keypadLabel,
        disabled: this.effectiveDisabled || this.readonly,
        staged,
        draftActive: Boolean(draft),
        output: staged ? this.#keypadText(draft?.text ?? this.nativeInputText) : '',
        backspaceName: this.localize('kbdBackspaceWord'),
        cancelLabel: this.localize('cancel'),
        applyLabel: this.localize('periodPickerApply'),
        onKey: this.#onTextKeypadKey,
      },
      html,
      nothing,
    );
  }

  #keypadText(text: string, announcing = false): string {
    return this.type === 'password' && (announcing || !this.passwordVisible) ? '•'.repeat(text.length) : text;
  }

  #armStagedDismiss(): void {
    if (!this.isConnected) return;
    this.addEventListener('keydown', this.#onStagedKeydown);
    this.#ensureStagedRuntime();
    this.#stagedRuntime?.armDismiss();
  }

  #clearStagedKeypad(scheduleUpdate = true): void {
    const hadDraft = this.#stagedKeypadDraft !== undefined;
    this.#stagedKeypadDraft = undefined;
    this.removeEventListener('keydown', this.#onStagedKeydown);
    this.#stagedRuntime?.disarmDismiss();
    if (hadDraft && scheduleUpdate) this.requestUpdate();
  }

  #cancelStagedKeypad(restoreFocus: boolean): void {
    if (!this.#stagedKeypadDraft) return;
    const retainsFocus = restoreFocus ? captureFocusContinuity(this) : undefined;
    this.#clearStagedKeypad();
    this.#ensureStagedRuntime();
    this.#stagedRuntime?.announcePolite(this.#keypadText(this.nativeInputText, true) || this.localize('timeInputEmptySegment'));
    if (retainsFocus?.() && !isLiveDisabled(this)) this.input?.focus();
  }

  #applyStagedKeypad(): void {
    const draft = this.#stagedKeypadDraft;
    const input = this.input;
    if (!draft || !input || isLiveDisabled(this) || this.readonly) return;
    const retainsFocus = captureFocusContinuity(this);
    this.#clearStagedKeypad();
    if (draft.text !== input.value) {
      this.#stagedApplying = true;
      try {
        this.applyUserTextEdit(
          draft.text,
          0,
          input.value.length,
          draft.text === '' ? 'deleteContentBackward' : 'insertReplacementText',
        );
      } finally {
        this.#stagedApplying = false;
      }
      if (!this.#hasFormattingHook && this.value === draft.text && typeof input.selectionStart === 'number') {
        input.setSelectionRange(draft.caret, draft.caret);
      }
    }
    if (retainsFocus() && !isLiveDisabled(this)) input.focus();
  }

  #onTextKeypadKey = (key: string): void => {
    const input = this.input;
    if (!input || !TEXT_KEYPAD_TYPES.has(this.type) || isLiveDisabled(this) || this.readonly) return;
    const staged = this._keypadCommit === 'staged';
    if (staged) {
      if (key === 'apply') { this.#applyStagedKeypad(); return; }
      if (key === 'cancel') { this.#cancelStagedKeypad(true); return; }
    }
    const existing = staged ? this.#stagedKeypadDraft : undefined;
    const text = existing ? existing.text : input.value;
    const start = existing ? existing.caret : Math.min(input.selectionStart ?? text.length, text.length);
    const end = existing ? existing.caret : Math.max(start, Math.min(input.selectionEnd ?? start, text.length));
    let replaceStart = start;
    let replacement = '';
    if (key === 'backspace') {
      if (start === end) {
        if (start === 0) return;
        // Delete one whole code point, never half of a surrogate pair.
        const pair = start > 1 && /[\uDC00-\uDFFF]/.test(text[start - 1]!) && /[\uD800-\uDBFF]/.test(text[start - 2]!);
        replaceStart = start - (pair ? 2 : 1);
      }
    } else {
      if (!/^[0-9]$/.test(key)) return;
      // `setRangeText()` bypasses native `maxlength`, which only limits typing; apply it here.
      const max = normalizeLengthLimit(this.maxlength);
      if (this.mask || max !== undefined) {
        const length = this.#hasFormattingHook
          ? this.valueFromNativeText(text.slice(0, start) + key + text.slice(end)).length
          : text.length - (end - start) + 1;
        if (max !== undefined && length > max) return;
        // A mask truncates excess digits. Insertion must fill a slot without pushing another digit out.
        if (this.mask && length <= this.valueFromNativeText(text.slice(0, start) + text.slice(end)).length) return;
      }
      replacement = key;
    }
    if (staged) {
      const nextText = text.slice(0, replaceStart) + replacement + text.slice(end);
      this.#stagedKeypadDraft = { text: nextText, caret: replaceStart + replacement.length };
      this.#armStagedDismiss();
      this.requestUpdate();
      this.#ensureStagedRuntime();
      this.#stagedRuntime?.announcePolite(this.#keypadText(nextText, true) || this.localize('timeInputEmptySegment'));
      return;
    }
    this.applyUserTextEdit(replacement, replaceStart, end, key === 'backspace' ? 'deleteContentBackward' : 'insertText');
  };
}

/** Types whose native input exposes a caret (`selectionStart`) for keypad insertion. */
const TEXT_KEYPAD_TYPES: ReadonlySet<string> = new Set(['text', 'search', 'tel', 'url', 'password']);

declare global {
  interface HTMLElementTagNameMap {
    'lr-input': LyraInput;
  }
}
