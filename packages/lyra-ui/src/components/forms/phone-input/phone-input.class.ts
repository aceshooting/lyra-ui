import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { toAsciiDigits } from '../../../internal/unicode-digits.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { AutocorrectState, installNativeSelectionAccessors, nativeAutocorrectAttribute, setNativeRangeText } from '../../../internal/native-text-control.js';
import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { observeReactivePropertyWrites } from '../../../internal/reactive-property-writes.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { tag } from '../../../internal/prefix.js';
import { live } from 'lit/directives/live.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { isHtmlElement } from '../../../internal/dom-guards.js';
import { property, query, state } from 'lit/decorators.js';
import { chevronIcon } from '../../../internal/icons.js';
import { SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR, type IntrinsicValidityMessage } from '../../../internal/anchored-validity.js';
import { FormAssociated, isBarredFromValidation, isEditEcho, isLiveDisabled } from '../../../internal/form-associated.js';
import { getDisplayNames } from '../../../internal/intl-cache.js';
import { createOptionalPeerLoader } from '../../../internal/optional-peer-capabilities.js';
import { LyraElement, writeDefault } from '../../../internal/lyra-element.js';
import { scopeOf } from '../../../internal/definition-registry.js';
import { sizes } from '../../../internal/sizes.styles.js';
import {
  appearanceConverter,
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraAppearance,
  type LyraSize,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
} from '../../../internal/variants.js';
import type { LyraSelectionDirection } from '../../../internal/shared-unions.js';
import { styles } from './phone-input.styles.js';
import {
  digitsBefore,
  fallbackParse,
  indexAfterDigits,
  normalizeCountry,
  normalizeCountryCatalog,
  normalizeParseResult,
  type LyraPhoneCountry,
  type LyraPhoneNumberAdapter,
  type LyraPhoneNumberParseResult,
  type LyraPhoneNumberStatus,
} from './phone-number-adapter.js';
export {
  loadLibphonenumberAdapter,
  type LibphonenumberModuleLike,
  type LyraPhoneCountry,
  type LyraPhoneNumberAdapter,
  type LyraPhoneNumberParseResult,
  type LyraPhoneNumberStatus,
} from './phone-number-adapter.js';
import { submitOnEnter } from '../../../internal/submit-on-enter.js';
import {
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import {
  autocorrectConverter,
  trueDefaultSpellcheckConverter as spellcheckConverter,
  declaredDefaultConverter } from '../../../internal/converters.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_countryPickerLabel, LYRA_DEFAULT_phoneInputIncomplete, LYRA_DEFAULT_phoneInputInvalid, LYRA_DEFAULT_phoneInputLabel } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraPhoneInputSelectionDirection = LyraSelectionDirection;

/** Settings that decide how the same text reads as a number. */
const PARSE_SETTINGS: ReadonlySet<unknown> = new Set(['adapter', 'countries', 'country', 'defaultCountry']);

export interface LyraPhoneInputEventDetail {
  /** Canonical E.164 value, or an empty string until the current input is valid. */
  value: string;
  /** The editable, best-effort formatted text shown to the user. */
  inputValue: string;
  country: string;
  valid: boolean;
  status: LyraPhoneNumberStatus;
}

export interface LyraPhoneInputEventMap {
  'lr-invalid': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-input': CustomEvent<LyraPhoneInputEventDetail>;
  'lr-change': CustomEvent<LyraPhoneInputEventDetail>;
}

class LyraPhoneInputBase extends LyraElement<LyraPhoneInputEventMap> {}

/**
 * `<lr-phone-input>` — a country-aware telephone field whose form value is
 * canonical E.164. National formatting and numbering-plan validation are
 * supplied through `adapter`; without one, already-international E.164 input
 * remains useful and national input stays editable with `incomplete` validity.
 * Adapter results and country metadata are validated at the runtime boundary: only the exhaustive
 * result discriminator is accepted, `valid` requires E.164, malformed or hostile country rows are
 * skipped, and malformed parser output fails closed to `invalid`.
 *
 * Each text edit emits native `input` then `lr-input`; a text commit emits native `change` then
 * `lr-change`, and a country pick emits both pairs in that order. The aliases expose both the
 * canonical `value` and editable `inputValue`; programmatic property changes are silent.
 * Phone-number text is deliberately LTR while
 * the form chrome and country selector follow the inherited direction. A host
 * `aria-label` names the internal telephone input and wins over every derived
 * or component-specific fallback; `phone-label`, `label` and `placeholder` follow in that order,
 * and a field left with none of them still lands on a localized generic name rather than reaching
 * the accessibility tree unnamed. Pressing Enter performs the implicit form submission a native
 * `<input type="tel">` would (see `internal/submit-on-enter.ts` — the internal input is in a
 * shadow root and has no form owner, so the platform can never do it here).
 *
 * The country selector keeps the real, fully accessible native `<select>`
 * (full country names in its popup, native mobile pickers, type-ahead) but
 * renders it invisibly over a compact visual trigger — selected alpha-2 code
 * plus a design-system chevron — so long localized country names never clip
 * the closed control and the calling code isn't shown twice. With `flags`
 * set, the trigger also shows the selected country's `<lr-flag>`; actual flag
 * artwork still comes from the optional `@aceshooting/lyra-flags` peer,
 * registered by the consumer via `components/media/flag/flag-peer.js`
 * exactly as for a standalone `<lr-flag>` (without that registration the
 * trigger simply omits the image). Native `<option>`s cannot contain
 * elements, so the open popup remains text-only by platform design.
 *
 * Component-scoped theme inputs remain undeclared on the host, so values inherited from an
 * ancestor theme wrapper override size and pill fallbacks. A value set directly on the phone
 * input still wins through normal custom-property inheritance.
 * The country selector retains the shared `--lr-icon-button-size` hit floor, and its row uses the
 * same action-bearing height ladder as input, number-input, and time-input.
 * `readonly` locks both telephone and country mutation while retaining focus, selection, copying,
 * form value, and submission. `autofocus` targets the real native telephone input.
 *
 * Host aria-describedby targets supplement local hint/error guidance on the telephone input,
 * including live target changes, reconnect, and adoption. Removing default-country uses the
 * existing country fallback and restores the empty default. Explicit countryLabel,
 * incompleteText, and invalidText values win over locale strings; removing those copy attributes
 * restores their English property defaults and localized presentation. Empty validation copy
 * retains a nonempty localized native error reason.
 *
 * @customElement lr-phone-input
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot error - Custom error content.
 * @slot country-prefix - Optional visual displayed before the country selector, such as a flag.
 * @slot start - Alias for `country-prefix`, matching the leading-adornment slot name every other
 *   forms/ single-line field (`lr-input`, `lr-select`, `lr-combobox`, ...) uses. Content projected
 *   into either slot renders in the same wrapper before the country selector.
 * @slot end - Optional trailing adornment after the telephone input, such as a paste or copy
 *   action, matching the trailing-adornment slot name every other forms/ single-line field uses.
 * @event input - Native `InputEvent` fired for user edits and country changes.
 * @event change - Native `Event` fired when the telephone input commits or the country changes.
 * @event lr-input - Lyra input alias; detail contains the canonical and display values.
 * @event lr-change - Lyra commit alias; detail contains the canonical and display values.
 * @event focus - Native `FocusEvent` relayed when the internal telephone input receives focus.
 * @event blur - Native `FocusEvent` relayed when the internal telephone input loses focus.
 * @event lr-invalid - The phone input failed a validity check. Cancelable: `preventDefault()`
 *   forwards to the native `invalid` event, suppressing the browser's own validation bubble and the
 *   focus/scroll `reportValidity()` would otherwise perform.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of a taller field.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Font-size floor of the editable text
 *   surface under a coarse or hover-less pointer, which stops mobile Safari zooming on focus. `0px`
 *   disables it.
 * @cssprop [--lr-form-control-invalid-border-color] - Shared invalid border color, overridden by a component-specific invalid border.
 * @cssprop [--lr-phone-input-placeholder-color=var(--lr-color-text-quiet)] - Placeholder text color.
 * @csspart form-control - The outer form-control wrapper.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=var(--lr-color-text)] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @csspart form-control-label - The visible label.
 * @csspart input-wrapper - The country selector and telephone input row. Its nominal size tier grows to fit the selector’s hit target.
 * @csspart country-prefix - Optional country adornment slot wrapper; also receives the `start`
 *   alias slot's projected content.
 * @csspart end - Optional trailing adornment slot wrapper, after the telephone input.
 * @csspart country - The country selector region (invisible native select over the visual trigger).
 * @csspart country-select - The native country selector, stretched invisibly over the trigger.
 * @csspart country-trigger - The visible, decorative closed-state trigger.
 * @csspart flag - The selected country's `<lr-flag>` inside the trigger (only with `flags`).
 * @csspart country-code - The selected alpha-2 code (or placeholder text) inside the trigger.
 * @csspart expand-icon - The dropdown indicator inside the trigger.
 * @csspart calling-code - The selected country's calling code.
 * @csspart input - The native telephone input.
 * @csspart hint - The hint message.
 * @csspart error - Ordinary error/validation text referenced by the native telephone input
 *   through `aria-describedby`; it is not a live region, avoiding duplicate validation feedback.
 * @cssprop --lr-phone-input-padding-block - Input block-padding, scaled by `size` through the
 *   shared form-control ladder.
 * @cssprop --lr-phone-input-font-size - Input/flag/country-code/calling-code font size, scaled by `size`.
 * @cssprop --lr-phone-input-flag-size - Selected flag size, scaled by `size`.
 * @cssprop --lr-phone-input-glyph-size - Country selector glyph size, scaled by `size`.
 * @cssprop [--lr-phone-input-gap=var(--lr-space-xs)] - Country-trigger child gap.
 * @cssprop [--lr-phone-input-radius=var(--lr-form-control-radius)] - Input-wrapper corner radius, shared with
 *   the country trigger's leading corners. The `pill` attribute swaps it for `--lr-radius-pill`.
 * @cssprop [--lr-phone-input-focus-border-color=var(--lr-color-brand)] - Focused row border color.
 * @cssprop [--lr-phone-input-invalid-border-color=var(--lr-form-control-invalid-border-color,var(--lr-color-danger))] -
 *   Row border color while the field matches `:state(user-invalid)`: invalid after the user's
 *   first edit, commit or blur (or a validity report), so it can turn on with the first keystroke
 *   rather than waiting for blur.
 * @cssprop [--lr-phone-input-country-hover-bg=var(--lr-color-brand-quiet)] - Country trigger hover background.
 * @cssprop [--lr-phone-input-control-min-height=var(--lr-form-control-height)] - Input-wrapper
 *   block-size floor. Reads the shared form-control height ladder, so retuning
 *   `--lr-theme-form-control-height-*` moves this control and every sibling field together.
 * @cssprop --lr-phone-input-control-height - Exact input-wrapper height. Unset by default, which
 *   leaves `--lr-phone-input-control-min-height` as a floor only; set it to a length to both floor
 *   and cap the row (e.g. to pixel-match a sibling field in the same toolbar row). Because it is
 *   never declared by the component itself, it can be set from an ancestor or an outer-tree rule
 *   as well as inline on the element.
 * @cssprop [--lr-phone-input-fill=var(--lr-color-surface)] - Resting background of the input row.
 * @cssprop [--lr-phone-input-border-color=var(--lr-color-border)] - Resting border color of the
 * input row. The invalid and focused states keep their own hooks and still win over it.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` while this control is focused. One name for every field-shaped control in the
 * library, so a halo is configured once rather than per component. Additive: the brand border cue
 * is the accessibility answer to focus and is never replaced by it.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker rendered after the
 *   label. Set it to `''` to suppress the marker, or to any other quoted string (`' (required)'`, a
 *   localized word) to replace it. Caller-supplied content, so it is never localized here.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of that marker,
 *   retunable without touching any other danger-coloured surface.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 *   marker.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Matches while `required` is set. Style with `lr-phone-input:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error. Never matches while disabled or readonly.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything. Never matches while disabled or readonly.
 * @cssstate user-valid - `valid`, but only after the user has interacted: an edit, a blur,
 * `reportValidity()`, or a submission attempt.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`, so a pristine required field is not painted red before the user acts.
 * @status stable
 * @since 4.0.0
 */
export class LyraPhoneInput extends FormAssociated(LyraPhoneInputBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    countryPickerLabel: LYRA_DEFAULT_countryPickerLabel,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    phoneInputIncomplete: LYRA_DEFAULT_phoneInputIncomplete,
    phoneInputInvalid: LYRA_DEFAULT_phoneInputInvalid,
    phoneInputLabel: LYRA_DEFAULT_phoneInputLabel,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installNativeSelectionAccessors(this.prototype, host => host.inputElement, { methods: false });
  }

  static override styles = [LyraElement.styles, sizes, styles];
  static override properties = {
    country: { noAccessor: true },
  };

  private static readonly flagRegistration = /* @__PURE__ */ createOptionalPeerLoader({
    load: async () => (await import('../../lr-flag.js')).LyraFlag,
    isCapability: (value): value is CustomElementConstructor => typeof value === 'function',
    warningKey: 'phone-input-flag-registration',
    warning: '<lr-phone-input> could not register its flag element.',
  });

  /**
   * Show the selected country's flag in the country trigger. Rendering uses `<lr-flag
   * fidelity="compact">` (the icon-scale tier); the flag artwork itself still comes from the
   * optional `@aceshooting/lyra-flags` peer package, which the consumer registers by importing
   * `@aceshooting/lyra-ui/components/media/flag/flag-peer.js` — the same contract as a standalone
   * `<lr-flag>`. Without that registration (or the peer package) the trigger simply renders no
   * image; nothing flag-related is bundled while this stays `false`. The native popup list stays
   * text-only — an `<option>` cannot contain elements.
   */
  @property({ type: Boolean, reflect: true }) flags = false;

  private _adapter?: LyraPhoneNumberAdapter;
  private adapterCountries: readonly LyraPhoneCountry[] = Object.freeze([]);
  /** Formatting and validation implementation. No metadata is bundled by default. */
  @property({ attribute: false })
  get adapter(): LyraPhoneNumberAdapter | undefined { return this._adapter; }
  set adapter(next: LyraPhoneNumberAdapter | undefined) {
    const previous = this._adapter;
    let countries: unknown;
    try {
      countries = next?.countries;
    } catch {
      // A throwing `countries` getter offers no rows; the adapter is still installed.
      countries = undefined;
    }
    this._adapter = next;
    this.adapterCountries = normalizeCountryCatalog(countries);
    this.requestUpdate('adapter', previous);
  }
  private _countries?: readonly LyraPhoneCountry[];
  /** Explicit country rows. `undefined` discovers `adapter.countries`; every supplied array,
   * including an empty one, is authoritative. Malformed runtime rows are skipped. */
  @property({ attribute: false })
  get countries(): readonly LyraPhoneCountry[] | undefined { return this._countries; }
  set countries(next: readonly LyraPhoneCountry[] | undefined) {
    const previous = this._countries;
    this._countries = next === undefined ? undefined : normalizeCountryCatalog(next);
    this.requestUpdate('countries', previous);
  }
  /** Country selected when no explicit `country` has been set. */
  @property({ attribute: 'default-country', converter: declaredDefaultConverter('') }) defaultCountry = '';
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match. Removing the attribute
   * restores `visible`.
   * @attr label-display
   * @default 'visible'
   */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match. Removing the
   * attribute restores `top`.
   * @attr label-placement
   * @default 'top'
   */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  /** SSR slot-presence hint for label content that cannot be inspected before hydration. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** SSR slot-presence hint for hint content that cannot be inspected before hydration. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  /** Placeholder shown in the national-number input while it is empty. */
  @property({ converter: declaredDefaultConverter('') }) placeholder = '';
  /** Visual size — the library-wide `2xs`–`xl` ladder shared with `lr-input`. The Web Awesome /
   *  Shoelace spellings `small`/`medium`/`large` are accepted for `s`/`m`/`l`, so a migration is a
   *  tag rename with no attribute rewrite.
   * @default 'm' */
  @property({ reflect: true, converter: requiredSizeConverter })
  size: LyraSize = 'm';
  /** Rounds the field's corners to a full pill, mirroring `lr-input`'s own `pill`. The country
   *  trigger's leading corners follow, since both read `--lr-phone-input-radius`. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Visual treatment, with the same vocabulary and paint as every Lyra field. Removing the
   *  attribute restores `outlined`.
   * @default 'outlined' */
  @property({ reflect: true, converter: appearanceConverter('outlined') })
  appearance: LyraAppearance = 'outlined';
  /** Native telephone input name. An empty override is preserved. Whitespace alone falls back through phoneLabel, label, placeholder, and the localized name. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Accessible name for the country selector, also shown as its empty-catalog placeholder.
   * Explicit copy wins over locale strings; omission localizes the shared country-picker label.
   * @default 'Country'
   */
  @property({ attribute: 'country-label', useDefault: true })
  countryLabel = 'Country';
  private countryLabelAuthored = false;
  /** Accessible-name override for the telephone input. */
  @property({ attribute: 'phone-label', converter: declaredDefaultConverter('') }) phoneLabel = '';
  /** Validation message for a number that may still become valid with more digits. Explicit copy wins over locale strings; omission localizes.
   * @default 'This phone number is incomplete.'
   */
  @property({ attribute: 'incomplete-text', useDefault: true })
  incompleteText = 'This phone number is incomplete.';
  private incompleteTextAuthored = false;
  /** Validation message for a completed but invalid number. Explicit copy wins over locale strings; omission localizes.
   * @default 'Enter a valid phone number.'
   */
  @property({ attribute: 'invalid-text', useDefault: true })
  invalidText = 'Enter a valid phone number.';
  private invalidTextAuthored = false;
  @property({ useDefault: true }) autocomplete = 'tel';
  @property({ attribute: 'inputmode', useDefault: true }) override inputMode: string = 'tel';
  @property({ attribute: 'enterkeyhint', converter: declaredDefaultConverter('') }) override enterKeyHint = '';
  /** Lowercase mapped IDLs that delegate to the camel-case native spellings. */
  get inputmode(): string {
    return this.inputMode;
  }
  set inputmode(next: string) {
    this.inputMode = next ?? 'tel';
  }
  get enterkeyhint(): string {
    return this.enterKeyHint;
  }
  set enterkeyhint(next: string) {
    this.enterKeyHint = next ?? '';
  }
  private _readonly = false;
  /** Native readonly mode: keeps the telephone value focusable/copyable/submittable while
   * preventing telephone and country edits and barring constraint validation. Validity and
   * `aria-invalid` follow as soon as it is written, not one render later.
   * @default false */
  @property({ type: Boolean, reflect: true })
  get readonly(): boolean {
    return this._readonly;
  }
  set readonly(next: boolean) {
    const previous = this._readonly;
    this._readonly = Boolean(next);
    // The platform answers `willValidate` from the attribute, so reflect before revalidating.
    this.toggleAttribute('readonly', this._readonly);
    this.updateValidity();
    this.syncValidityStates();
    this.requestUpdate('readonly', previous, { reflect: false });
  }
  /** Forwards native autofocus to the real shadow input rather than the non-focusable host. */
  @property({ type: Boolean, reflect: true }) override autofocus = false;
  /** Forwarded to the internal `<input>`'s own `spellcheck`. Defaults to `true`, matching the
   *  native element's own default. Uses {@link spellcheckConverter} rather than Lit's default
   *  presence-based boolean converter so an explicit `spellcheck="false"` attribute is honored; a
   *  `.spellcheck=${false}` property binding can still turn this off directly. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  /** Forwarded to the internal `<input>`'s own `autocapitalize`. Empty string omits the attribute,
   *  leaving the browser's own default behavior. */
  @property({ converter: declaredDefaultConverter('') }) override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Native editing-assistance state forwarded as canonical `autocorrect="on"|"off"`. Reads are
   * boolean; writes accept the boolean IDL and the `'on'`/`'off'` vocabulary.
   * @default true
   */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }

  @query('input[part="input"]') private inputElement?: HTMLInputElement;
  @state() private editableValue = '';
  @state() private status: LyraPhoneNumberStatus = 'empty';
  @state() private touched = false;

  constructor() {
    super();
    // A submit attempt or reportValidity() counts as interaction.
    installInteractionOnInvalid(this, () => { this.touched = true; });
  }
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }

  private inputId = 'phone-input';
  private readonly supportingId = 'phone';
  private explicitCountry = '';
  /** Composing `input` was relayed without parsing; `compositionend` still has to commit it. */
  private compositionPending = false;
  /** `compositionend` already parsed the field's text; see `onInput()`. Engines that send no
   *  trailing `input` leave it set, so every later edit boundary clears it. */
  private compositionCommitted = false;
  /** The country `editableValue` was last parsed with (including one the adapter detected in it),
   *  so a `country` change that only reflects that parse does not parse the same text again. */
  private parsedCountry?: string;
  private countryCodes?: { rows: readonly LyraPhoneCountry[]; codes: ReadonlySet<string> };
  private countryNames?: { rows: readonly LyraPhoneCountry[]; locale: string; names: readonly string[] };

  /** Currently selected ISO 3166-1 alpha-2 country code. */
  get country(): string {
    return this.resolveCountry(this.availableCountries);
  }

  set country(next: string) {
    const old = this.country;
    this.explicitCountry = normalizeCountry(next ?? '');
    this.requestUpdate('country', old);
  }

  /** The underlying telephone input for platform-specific integrations. */
  get input(): HTMLInputElement | undefined {
    return this.inputElement;
  }

  /** Editable display text, including a partial or invalid number. */
  get inputValue(): string {
    return this.editableValue;
  }

  /** Current parse/validation state. */
  get phoneStatus(): LyraPhoneNumberStatus {
    return this.status;
  }

  declare selectionStart: number | null;

  declare selectionEnd: number | null;

  declare selectionDirection: LyraPhoneInputSelectionDirection | null;

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.inputElement ?? null;
  }

  override get value(): string {
    return super.value;
  }

  override set value(next: string) {
    const raw = next ?? '';
    if (isEditEcho(this, raw)) {
      super.value = raw;
      return;
    }
    this.compositionPending = false;
    this.compositionCommitted = false;
    this.applyText(raw);
    // A write that restores the last rendered text (a listener rejecting an edit) is invisible to
    // the template binding, so the native input follows here rather than on the next render.
    if (this.inputElement && this.inputElement.value !== this.editableValue) {
      this.inputElement.value = this.editableValue;
    }
  }

  private get availableCountries(): readonly LyraPhoneCountry[] {
    return this.countries ?? this.adapterCountries;
  }

  private resolveCountry(rows: readonly LyraPhoneCountry[]): string {
    // Cached per catalog: `country` is read per render, option and event.
    if (this.countryCodes?.rows !== rows) {
      this.countryCodes = { rows, codes: new Set(rows.map((row) => row.code)) };
    }
    const { codes } = this.countryCodes;
    const explicit = normalizeCountry(this.explicitCountry);
    const preferred = normalizeCountry(this.defaultCountry ?? '');
    if (codes.has(explicit)) return explicit;
    if (codes.has(preferred)) return preferred;
    return rows[0]?.code ?? '';
  }

  private parse(text: string): LyraPhoneNumberParseResult {
    const input = toAsciiDigits(text);
    if (!this.adapter) return fallbackParse(input);
    try {
      const parse = this.adapter.parse;
      if (typeof parse !== 'function') return { status: 'invalid', formatted: input };
      return normalizeParseResult(parse.call(this.adapter, input, this.country || undefined), input);
    } catch {
      return { status: 'invalid', formatted: input };
    }
  }

  private reconcileCountryCatalog(): void {
    this.explicitCountry = this.resolveCountry(this.availableCountries);
  }

  /** Avoid a nested parse when the adapter selects a country or the result supplies one. */
  private parsing = false;
  private readonly textWrites = new VetoWriteGuard();

  /**
   * A form reads the submitted number and its validity without asking, so both follow a changed
   * adapter or country in the task that writes it. Until the next update, more of these settings can
   * still change. Only that update therefore rewrites the shown text and the country, so a number
   * read with half of the settings leaves no trace.
   */
  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    super.requestUpdate(...args);
    if (!PARSE_SETTINGS.has(args[0]) || this.parsing || !this.editableValue) return;
    this.withParsed(this.editableValue, (parsed) => {
      this.status = parsed.status;
      const { dirty } = this.captureLiveValueCheckpoint();
      // Derived from what the element already holds, so it never counts as a newer value.
      writeDefault(this, () => this.restoreLiveValueCheckpoint({ value: parsed.status === 'valid' ? parsed.e164! : '', dirty }));
      this.setAttribute('data-phone-status', parsed.status);
    });
  }

  /** Parses `text` and hands the result to `use`, unless the adapter stored a newer text meanwhile. */
  private withParsed(text: string, use: (parsed: LyraPhoneNumberParseResult) => void): void {
    const outer = this.parsing;
    const mark = this.textWrites.open();
    this.parsing = true;
    try {
      // An adapter may switch to a fallback before returning or throwing. Give the new
      // settings one pass, without looping if the adapter keeps switching countries.
      for (let attempt = 0; attempt < 2; attempt++) {
        const { adapter, country } = this;
        const parsed = this.parse(text);
        if (this.textWrites.touchedSince(mark)) return;
        if (this.adapter === adapter && this.country === country) {
          use(parsed);
          return;
        }
      }
      use({ status: 'invalid' });
    } finally {
      this.parsing = outer;
    }
  }

  private applyText(raw: string): void {
    this.withParsed(raw, (parsed) => this.storeParsed(raw, parsed));
  }

  private storeParsed(raw: string, parsed: LyraPhoneNumberParseResult): void {
    markVetoGuardWrite(this.textWrites);
    this.editableValue = parsed.formatted ?? toAsciiDigits(raw);
    this.status = parsed.status;
    if (parsed.country) {
      // A detected code the catalog lacks resolves through the documented country fallback.
      const old = this.country;
      this.explicitCountry = normalizeCountry(parsed.country);
      this.reconcileCountryCatalog();
      this.requestUpdate('country', old);
    }
    this.parsedCountry = this.country;
    super.value = parsed.status === 'valid' ? parsed.e164! : '';
    this.setAttribute('data-phone-status', parsed.status);
  }

  /** Reassigns `input.value` to the just-reformatted `editableValue`, restoring the caret to the
   *  same *digit* offset it held before reformatting -- assigning `.value` unconditionally moves
   *  the caret to the end (native `<input>` behavior), which makes mid-string edits impossible
   *  once an adapter reformats the text differently from what was typed. A no-op (no reassignment,
   *  no selection change) when the reformat didn't actually change the string, which leaves the no-adapter path untouched. */
  private syncFormattedValue(input: HTMLInputElement, digitsBeforeCaret: number | null): void {
    if (input.value === this.editableValue) return;
    input.value = this.editableValue;
    if (digitsBeforeCaret != null) {
      const position = indexAfterDigits(this.editableValue, digitsBeforeCaret);
      input.setSelectionRange(position, position);
    }
  }

  private get eventDetail(): LyraPhoneInputEventDetail {
    return {
      value: super.value,
      inputValue: this.editableValue,
      country: this.country,
      valid: this.internals.validity.valid,
      status: this.status,
    };
  }

  static override get observedAttributes(): string[] {
    const attributes = super.observedAttributes;
    observeReactivePropertyWrites(this.prototype, ['countryLabel', 'incompleteText', 'invalidText'], (instance: LyraPhoneInput, name, value) => {
      const authored = value != null;
      let ownershipChanged = false;
      switch (name) {
        case 'countryLabel':
          // The field initializer precedes its ownership flag; later equal writes are authored.
          if (instance.countryLabelAuthored === undefined) return;
          ownershipChanged = authored !== instance.countryLabelAuthored;
          instance.countryLabelAuthored = authored;
          break;
        case 'incompleteText':
          // The field initializer precedes its ownership flag; later equal writes are authored.
          if (instance.incompleteTextAuthored === undefined) return;
          ownershipChanged = authored !== instance.incompleteTextAuthored;
          instance.incompleteTextAuthored = authored;
          break;
        case 'invalidText':
          // The field initializer precedes its ownership flag; later equal writes are authored.
          if (instance.invalidTextAuthored === undefined) return;
          ownershipChanged = authored !== instance.invalidTextAuthored;
          instance.invalidTextAuthored = authored;
          break;
      }
      if (ownershipChanged) instance.requestUpdate();
      if (name !== 'countryLabel' && instance.hasUpdated) instance.updateValidity();
    });
    return attributes;
  }

  override attributeChangedCallback(name: string, oldValue: string | null, newValue: string | null): void {
    super.attributeChangedCallback(name, oldValue, newValue);
    if (newValue !== null) return;
    // useDefault restores the English IDL defaults; removal also relinquishes authored copy so
    // the presentation and native validation reason resume localization.
    if (name === 'country-label') this.countryLabelAuthored = false;
    else if (name === 'incomplete-text') this.incompleteTextAuthored = false;
    else if (name === 'invalid-text') this.invalidTextAuthored = false;
    else return;
    this.requestUpdate();
    if (this.hasUpdated) this.updateValidity();
  }

  private get effectiveCountryLabel(): string {
    return this.countryLabelAuthored ? this.countryLabel : this.localize('countryPickerLabel');
  }

  private effectivePhoneLabel(hasLabel: boolean): string | typeof nothing {
    if (this.accessibleLabel === '') return '';
    const authored = normalizeLabel(this.accessibleLabel) ?? normalizeLabel(this.phoneLabel);
    return authored ?? (hasLabel ? nothing : normalizeLabel(this.placeholder) ?? this.localize('phoneInputLabel'));
  }

  private get incompleteMessage(): string {
    return (this.incompleteTextAuthored ? this.incompleteText : '') ||
      this.localize('phoneInputIncomplete');
  }

  private get invalidMessage(): string {
    return (this.invalidTextAuthored ? this.invalidText : '') ||
      this.localize('phoneInputInvalid');
  }

  private countryName(row: LyraPhoneCountry): string {
    if (row.label) return row.label;
    try {
      // Shared per-locale instance: this runs once per country row on every render of the
      // select, and constructing an `Intl.DisplayNames` is an ICU locale-data lookup that
      // would otherwise repeat for every row (a full libphonenumber country list is ~250).
      return (
        getDisplayNames(this.effectiveLocale, { type: 'region' }).of(row.code) ?? row.code
      );
    } catch {
      return row.code;
    }
  }

  /**
   * Maps the parsed phone `status` onto the element's validity. A control barred from constraint
   * validation (own `disabled`, a `<fieldset disabled>` ancestor, any platform condition
   * `willValidate` folds in) reports no violation at all, exactly like the base mixin and every
   * native control.
   */
  protected override updateValidity(): void {
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    const flags: ValidityStateFlags = {};
    let message: IntrinsicValidityMessage = '';
    if (this.required && this.status === 'empty') {
      flags.valueMissing = true;
      message = () => this.localize('fieldRequired');
    } else if (this.status === 'incomplete') {
      flags.badInput = true;
      message = () => this.incompleteMessage;
    } else if (this.status === 'invalid') {
      flags.typeMismatch = true;
      message = () => this.invalidMessage;
    }
    this[SET_ANCHORED_VALIDITY](flags, message);
  }

  override disconnectedCallback(): void {
    this.compositionPending = false;
    this.compositionCommitted = false;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
  }

  private readonly hostDescription = new HostDescriptionController(this, () => this.inputElement ?? null);

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.flags && !scopeOf(this.renderRoot as ShadowRoot)) void LyraPhoneInput.flagRegistration.load();
    if (
      !this.hasUpdated ||
      changed.has('countries') ||
      changed.has('adapter') ||
      changed.has('country') ||
      changed.has('defaultCountry')
    ) {
      this.reconcileCountryCatalog();
    }
    const countryChanged = changed.has('country') && this.country !== this.parsedCountry;
    if (
      (changed.has('adapter') ||
        changed.has('countries') ||
        countryChanged ||
        changed.has('defaultCountry')) &&
      this.editableValue
    ) {
      // Re-reading the same text under a new configuration is not an edit: a pristine control
      // keeps following its default value.
      const { dirty } = this.captureLiveValueCheckpoint();
      const text = this.editableValue;
      this.withParsed(text, (parsed) => {
        this.storeParsed(text, parsed);
        this.restoreLiveValueCheckpoint({ value: this.captureLiveValueCheckpoint().value, dirty });
      });
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('strings')) this.updateValidity();
    this.toggleAttribute(
      'data-invalid',
      !isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid
    );
  }

  private onInput = (event: Event): void => {
    if (isLiveDisabled(this) || this.readonly) {
      event.stopPropagation();
      return;
    }
    const input = event.currentTarget as HTMLInputElement;
    if ((event as InputEvent).isComposing) {
      // Rewriting the field mid-composition breaks the IME; compositionend commits it.
      this.compositionPending = true;
      relayNativeEvent(this, event);
      return;
    }
    // Some engines follow `compositionend` with one more `input` for the text it committed.
    const alreadyCommitted = this.compositionCommitted && input.value === this.editableValue;
    this.compositionCommitted = false;
    this.compositionPending = false;
    if (!alreadyCommitted) this.commitTypedText(input);
    // Snapshot before relaying, so a native `input` listener's rewrite never reaches `lr-input`.
    const detail = this.eventDetail;
    relayNativeEvent(this, event);
    if (!alreadyCommitted) this.emit('lr-input', detail);
  };

  private onCompositionEnd = (event: CompositionEvent): void => {
    // A non-composing input may already have committed it.
    if (!this.compositionPending || isLiveDisabled(this) || this.readonly) return;
    this.compositionPending = false;
    this.commitTypedText(event.currentTarget as HTMLInputElement);
    this.compositionCommitted = true;
    this.emit('lr-input', this.eventDetail);
  };

  private commitTypedText(input: HTMLInputElement): void {
    const caret = input.selectionStart;
    const digitsBeforeCaret = caret == null ? null : digitsBefore(input.value, caret);
    this.applyText(input.value);
    this.syncFormattedValue(input, digitsBeforeCaret);
  }

  private onChange = (event: Event): void => {
    if (isLiveDisabled(this) || this.readonly) {
      event.stopPropagation();
      return;
    }
    this.touched = true;
    const detail = this.eventDetail;
    relayNativeEvent(this, event);
    this.emit('lr-change', detail);
  };

  /** The native select's own `input` is composed and would reach the host before the country is
   *  applied; the host's single `input` is dispatched from `onCountryChange` once state is current. */
  private onCountrySelectInput = (event: Event): void => {
    event.stopPropagation();
  };

  private onCountryChange = (event: Event): void => {
    if (isLiveDisabled(this) || this.readonly) {
      event.stopPropagation();
      return;
    }
    this.country = normalizeCountry((event.currentTarget as HTMLSelectElement).value);
    this.applyText(this.editableValue);
    // A country pick is a committed user choice, and listeners read the reformatted text from the
    // native input before the next render reaches it.
    this.touched = true;
    if (this.inputElement) this.inputElement.value = this.editableValue;
    // One snapshot for the gesture, so `lr-input` and `lr-change` always agree.
    const detail = this.eventDetail;
    dispatchNativeInputEvent(this);
    this.emit('lr-input', detail);
    relayNativeEvent(this, event);
    this.emit('lr-change', detail);
  };

  /**
   * Implicit form submission, through the shared gate in `internal/submit-on-enter.ts` — the
   * internal telephone input lives in a shadow root and has no form owner, so the platform can
   * never run its own. A modifier-held or IME-composition Enter is ignored there, which matters
   * more here than elsewhere: this field's `inputmode="tel"` keyboards are exactly the ones an IME
   * candidate list sits on top of.
   */
  private onKeyDown = (event: KeyboardEvent): void => {
    if (!event.isComposing) this.compositionCommitted = false;
    if (isLiveDisabled(this)) return;
    submitOnEnter(this, event);
  };

  private onFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onBlur = (event: FocusEvent): void => {
    this.compositionPending = false;
    this.compositionCommitted = false;
    if (!isLiveDisabled(this)) this.touched = true;
    relayNativeEvent(this, event);
  };

  /** Activate the internal telephone input unless the form control is effectively disabled. */
  override click(): void {
    if (!isLiveDisabled(this) && !deferClick(this)) this.inputElement?.click();
  }

  /** Focus the internal telephone input unless the form control is effectively disabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.inputElement?.focus(options);
  }

  /** Blur whichever internal control holds focus: the telephone input or the country selector. */
  override blur(): void {
    const active = shadowFocusTarget(this);
    if (isHtmlElement(active)) active.blur();
  }

  /** Select all editable telephone text. */
  select(): void {
    this.inputElement?.select();
  }

  /** Set the selection range in the editable telephone text. */
  setSelectionRange(
    start: number | null,
    end: number | null,
    direction?: LyraPhoneInputSelectionDirection,
  ): void {
    this.inputElement?.setSelectionRange(start, end, direction);
  }

  setRangeText(replacement: string): void;
  setRangeText(replacement: string, start: number, end: number, selectMode?: SelectionMode): void;
  setRangeText(replacement: string, start?: number, end?: number, selectMode?: SelectionMode): void {
    const input = this.inputElement;
    if (!input) return;
    setNativeRangeText(input, replacement, start, end, selectMode);
    const caret = input.selectionStart;
    const digitsBeforeCaret = caret == null ? null : digitsBefore(input.value, caret);
    this.applyText(input.value);
    this.syncFormattedValue(input, digitsBeforeCaret);
  }

  override formResetCallback(): void {
    this.explicitCountry = '';
    this.reconcileCountryCatalog();
    this.touched = false;
    super.formResetCallback();
    this.compositionPending = false;
    this.compositionCommitted = false;
  }

  override render(): TemplateResult {
    const hasNamedLabel = Boolean(normalizeLabel(this.label)) || this.hasLabelSlot;
    const hasLabel = hasNamedLabel || this.withLabel;
    const supporting = {
      presence: this.slotPresence,
      helpTextSlot: false,
      idPrefix: this.supportingId,
      hint: this.hint,
      errorText: this.errorText,
      withHint: this.withHint,
    };
    const { hasHint, hasError, describedBy } = formControlSupportingState(supporting);
    const rows = this.availableCountries;
    const country = this.country;
    const current = rows.find((row) => row.code === country);
    const locale = this.effectiveLocale;
    if (this.countryNames?.rows !== rows || this.countryNames.locale !== locale) {
      this.countryNames = { rows, locale, names: rows.map((row) => this.countryName(row)) };
    }
    const { names } = this.countryNames;
    const flagTag = unsafeStatic(tag('flag'));

    return html`
      <div part="form-control">
        <label part="form-control-label" for=${this.inputId} ?hidden=${!hasLabel}>
          ${this.label}<slot name="label"></slot>
        </label>
        <div part="input-wrapper">
          <span part="country-prefix" ?hidden=${!this.slotPresence.has('country-prefix') && !this.slotPresence.has('start')}>
            <slot name="country-prefix"></slot>
            <slot name="start"></slot>
          </span>
          <span part="country">
            <select
              part="country-select"
              aria-label=${this.effectiveCountryLabel}
              .value=${live(country)}
              aria-readonly=${this.readonly ? 'true' : 'false'}
              ?disabled=${this.effectiveDisabled || this.readonly || rows.length === 0}
              @input=${this.onCountrySelectInput}
              @change=${this.onCountryChange}
            >
              ${rows.length === 0
                ? html`<option value="">${this.effectiveCountryLabel}</option>`
                : rows.map((row, index) => html`<option
                      value=${row.code}
                      ?selected=${row.code === country}
                    >${names[index]}${row.callingCode ? ` (\u2066+${row.callingCode}\u2069)` : ''}</option>`)}
            </select>
            <span part="country-trigger" aria-hidden="true">
              ${this.flags && country
                ? staticHtml`<${flagTag} part="flag" data-decorative country=${country} fidelity="compact" .strings=${this.strings} aria-label=""></${flagTag}>`
                : nothing}
              <span part="country-code" ?data-placeholder=${!country}>${
                country || this.effectiveCountryLabel
              }</span>
              <span part="expand-icon">${chevronIcon()}</span>
            </span>
          </span>
          <span class="number-field">
            ${current?.callingCode
              ? html`<span part="calling-code" aria-hidden="true">+${current.callingCode}</span>`
              : nothing}
            <input
              id=${this.inputId}
              part="input"
              type="tel"
              dir="ltr"
              .value=${live(this.editableValue)}
              placeholder=${this.placeholder}
              autocomplete=${this.autocomplete}
              name=${this.name || nothing}
              inputmode=${this.inputMode || nothing}
              enterkeyhint=${this.enterKeyHint || nothing}
              spellcheck=${this.spellcheck}
              autocapitalize=${this.autocapitalize || nothing}
              autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
              aria-label=${this.effectivePhoneLabel(hasNamedLabel)}
              aria-describedby=${describedBy || nothing}
              aria-invalid=${hasError || (!isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid) ? 'true' : 'false'}
              ?required=${this.required}
              ?disabled=${this.effectiveDisabled}
              ?readonly=${this.readonly}
              ?autofocus=${this.autofocus}
              @input=${this.onInput}
              @compositionend=${this.onCompositionEnd}
              @change=${this.onChange}
              @keydown=${this.onKeyDown}
              @focus=${this.onFocus}
              @blur=${this.onBlur}
            />
          </span>
          <span part="end" ?hidden=${!this.slotPresence.has('end')}>
            <slot name="end"></slot>
          </span>
        </div>
        ${renderFormControlHintError({ ...supporting, hasHint, hasError })}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-phone-input': LyraPhoneInput;
  }
}
