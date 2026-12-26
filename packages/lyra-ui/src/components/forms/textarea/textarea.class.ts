import { SERVER_TEXTAREA_TEXT } from '../../../internal/server-textarea.js';
import { TextareaWidthObserver, clearTextareaFit, fitTextareaToContent } from '../../../internal/textarea-auto-size.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { AutocorrectState, NativeTextSync, installNativeSelectionAccessors, installNativeInputModeAliases, setNativeRangeText, nativeAutocorrectAttribute } from '../../../internal/native-text-control.js';
import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { styleMap } from '../../../internal/style-map.js';
import {
  AnnouncementSinkController,
} from '../../../internal/announcer.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { isAccessibilityVisible } from '../../../internal/accessibility-exposure.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import {
  FormAssociated,
  isBarredFromValidation,
  isLiveDisabled,
} from '../../../internal/form-associated.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { lengthLimitConverter, lengthValidityFlags, lengthValidityMessage, normalizeLengthLimit } from '../../../internal/length-constraints.js';
import { styles } from './textarea.styles.js';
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
import type {
  LyraSelectionDirection,
  LyraTextWrap,
} from '../../../internal/shared-unions.js';
import {
  autocorrectConverter,
  spellcheckConverter,
  blankNumberConverter,
  literalSetConverter,
  optionalLiteralSetConverter,
} from '../../../internal/converters.js';
import { sanitizeCssResize, type LyraTextResize } from '../../../internal/safe-css.js';
import { finiteDuration, finiteNumber } from '../../../internal/numbers.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { DebounceController } from '../../../internal/debounce-controller.js';
import {
  currentValidityValidator,
  type LyraFormValidator,
} from '../form-validator.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_textareaLabel } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_textareaCharacterCount, LYRA_DEFAULT_textareaCharactersRemaining, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type TextareaResize = LyraTextResize;
export type TextareaWrap = LyraTextWrap;
export type TextareaSelectionDirection = LyraSelectionDirection;
/** Explicit text-direction mode for the internal `<textarea>` (`input-dir`). */
export type TextareaInputDir = 'ltr' | 'rtl' | 'auto' | 'plaintext';
/** Whether the field's hint text renders visibly or only in the accessibility tree (`hint-display`). */
export type TextareaHintDisplay = LyraLabelDisplay;
/** Scroll offsets read from, or written to, the internal native `<textarea>`. */
export interface TextareaScrollPosition {
  top: number;
  left: number;
}

const TEXTAREA_RESIZE = literalSetConverter<TextareaResize>(
  ['none', 'vertical', 'horizontal', 'both', 'auto'],
  'vertical',
);
const TEXTAREA_APPEARANCE = appearanceConverter('outlined');
const TEXTAREA_INPUT_DIR = optionalLiteralSetConverter<TextareaInputDir>([
  'ltr',
  'rtl',
  'auto',
  'plaintext',
]);
const TEXTAREA_HINT_DISPLAY = literalSetConverter<TextareaHintDisplay>(
  ['visible', 'hidden'],
  'visible',
);

/**
 * How long the character count waits after the last keystroke before republishing itself to the
 * polite live region. Announcing on every keystroke would talk over the character the user just
 * typed; a pause long enough to read as "the user stopped" is the standard compromise.
 */
const COUNT_ANNOUNCE_DELAY_MS = 1000;

export interface LyraTextareaEventMap {
  input: InputEvent;
  change: Event;
  'lr-input': CustomEvent<{ value: string }>;
  'lr-change': CustomEvent<{ value: string }>;
  'lr-input-settled': CustomEvent<{ value: string }>;
  blur: FocusEvent;
  focus: FocusEvent;
  'lr-invalid': CustomEvent<null>;
}
class LyraTextareaBase extends LyraElement<LyraTextareaEventMap> {}

/**
 * `<lr-textarea>` — a multiline plain-text input primitive, form-associated via the
 * `FormAssociated` mixin (see `<lr-chat-composer>`/`<lr-date-input>` for the same shape), so it
 * participates in native `<form>` submission/validation/reset like any other text control --
 * `name`/`value`/`disabled`/`required`/`checkValidity()`/`reportValidity()` all come from that mixin.
 *
 * Ships an opt-in `label`/`hint`/`errorText` form-control chrome (props + matching named slots +
 * `form-control-label`/`hint`/`error` parts), mirroring `<lr-select>`'s exact pattern -- left
 * unset, the chrome remains hidden. A consumer preferring their own form-field layout can still
 * ignore these and wrap the element. A host `aria-label` is forwarded to the internal textbox via
 * the typed `accessibleLabel` property. A host `aria-describedby` is resolved onto that native
 * textarea, ahead of its own hint/error descriptions, so externally-owned guidance remains valid
 * across the shadow boundary; where the browser reflects ARIA element references, so is host
 * `ariaDescribedByElements`. Host `aria-labelledby` is deliberately not projected: the native
 * `<label>` already owns this control's visible label relationship.
 *
 * `minlength`/`maxlength` are forwarded to the internal native `<textarea>` and bridged into this
 * element's own `ElementInternals` as `tooShort`/`tooLong` by `updateValidity()`.
 * `readonly` keeps the value focusable, selectable, copyable, and form-submittable while barring
 * user edits and constraint validation, matching the native textarea contract.
 *
 * An unsized host follows its content. Set a host block size (such as `block-size: 100%` in a
 * bounded parent) to fill that allocation, with label and hint chrome outside the text viewport.
 * `resize="auto"` sizes an empty field from `rows` regardless of the placeholder and grows to
 * fit the value up to `--lr-textarea-max-block-size`. A smaller host allocation takes precedence,
 * and overflowing text remains scrollable as that allocation changes.
 *
 * Removing `label`, `hint`, `help-text` or `error-text` safely omits that content while preserving
 * native null property readback. Explicit empty strings stay empty; later text renders normally.
 *
 * @customElement lr-textarea
 * @event input - Native-style composed event fired on every user-driven edit.
 * @event change - Native-style composed event fired at the native `change` timing.
 * @event lr-input - Compatibility alias for `input`; `detail: { value }`.
 * @event lr-change - Compatibility alias for `change`; `detail: { value }`.
 * @event lr-input-settled - Fires once, `debounce` ms after the last keystroke, alongside the
 *   per-keystroke `input`/`lr-input` pair (which keep firing on every edit). `detail: { value }`,
 *   non-cancelable. A pending debounce is flushed immediately on `change`/Enter/blur, and cancelled
 *   with no stray settle on disconnect and a programmatic `value` write that actually changes the
 *   value -- a same-value write (e.g. the controlled-input pattern of a framework re-binding
 *   `value` from the state its own handler just set) leaves the pending debounce armed instead of
 *   silently defeating it. Never fires while `debounce` is unset, `0`, or non-finite.
 * @event lr-invalid - The textarea failed a validity check. Cancelable: `preventDefault()` forwards
 *   to the native `invalid` event, suppressing the browser's own validation bubble and the
 *   focus/scroll `reportValidity()` would otherwise perform.
 * @event blur - Re-dispatched from the internal native `<textarea>`'s own `blur` -- bubbling and
 *   composed (unlike the native event, which is neither), so a listener above the shadow boundary
 *   can observe it.
 * @event focus - Re-dispatched from the internal native `<textarea>`'s own `focus`, for the same
 *   reason as `blur`.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot help-text - Shoelace alias for `hint`.
 * @slot error - Custom error content.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of a taller field.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Font-size floor of the editable text
 *   surface under a coarse or hover-less pointer, which stops mobile Safari zooming on focus. `0px`
 *   disables it.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @cssprop [--lr-form-control-invalid-border-color=var(--lr-color-danger)] - Resting border while the
 *   field matches `:state(user-invalid)`; shared by every field, overridden by a component-specific
 *   invalid border where one exists.
 * @cssprop [--lr-textarea-placeholder-color=var(--lr-color-text-quiet)] - Placeholder text color.
 * @csspart form-control - The outer wrapper around label, textarea, error and hint.
 * @cssprop [--lr-form-control-font-size] - Size-tier font size for the control text.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @csspart form-control-label - The `<label>` element.
 * @csspart label - Wrapper around the visible label content.
 * @csspart base - Compatibility name for the control wrapper; use `textarea-wrapper`.
 * @csspart form-control-input - Compatibility name for the control wrapper.
 * @csspart textarea-adjuster - Compatibility name for the native-resize wrapper.
 * @csspart textarea-wrapper - The wrapper around the native `<textarea>`. It is the same node as
 *   `base`.
 * @csspart textarea - The native `<textarea>` element.
 * @csspart footer - The row below the field carrying the character count. Hidden without `with-count`.
 * @csspart count - The character count, rendered only with `with-count`.
 * @csspart hint - The hint message.
 * @csspart form-control-help-text - Shoelace compatibility name for the hint message.
 * @csspart error - The error message.
 * @cssprop [--lr-textarea-max-block-size=none] - Maximum auto-grown block size before the textarea scrolls.
 * @cssprop [--lr-textarea-padding=var(--lr-form-control-padding-inline)] - Padding of the native
 * textarea on all four sides, from the active `size` tier of the shared form-control ladder
 * (`internal/sizes.styles.ts`). The ladder's *inline* gutter is used on every side deliberately:
 * its block padding is `0` at the two tightest tiers because a control row's height floor supplies
 * the space there, and a textarea has no such floor -- the first line of text would sit on the
 * border.
 * @cssprop [--lr-textarea-font-size=var(--lr-form-control-font-size)] - Font size of the native
 * textarea, from the active `size` tier of the shared ladder.
 * @cssprop [--lr-textarea-font-family=inherit] - Font family of the native textarea. It inherits the
 * host's font by default; set it (for example to `var(--lr-font-mono)`) to restyle only the field
 * text without touching the label, hint or counter.
 * @cssprop [--lr-textarea-radius=var(--lr-form-control-radius)] - Corner radius of the field, from
 * the active `size` tier of the shared ladder (the two tightest tiers take a smaller radius).
 * `pill` changes the private default to `--lr-radius-pill`; a public value still wins.
 * @cssprop [--lr-textarea-fill=var(--lr-color-surface)] - Background of the field. Its private default follows
 * `appearance`; the documented default is `appearance="outlined"`'s value.
 * @cssprop [--lr-textarea-border-color=var(--lr-color-border)] - Border color of the field. Its
 * private default follows `appearance` in the same way as `--lr-textarea-fill`.
 * @cssprop [--lr-textarea-hover-border-color=var(--lr-color-brand)] - Field border color while the
 * native textarea is hovered and unfocused.
 * @cssprop [--lr-textarea-focus-border-color=var(--lr-color-brand)] - Field border color while the
 * native textarea is focused, including when hovered.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` while this control is focused. One name for every field-shaped control in the
 * library, so a halo is configured once rather than per component. Additive: the brand border cue
 * is the accessibility answer to focus and is never replaced by it.
 * @cssprop [--lr-form-control-transition=border-color var(--lr-transition-fast)] - Opt-in `transition` for this field's border and halo (for
 * example `border-color 150ms, box-shadow 150ms`). Unset, the border color eases over
 * `--lr-transition-fast`; reduced motion always disables it.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker rendered after the
 * label. Set it to `''` to suppress the marker, or to any other quoted string (`' (required)'`, a
 * localized word) to replace it. Caller-supplied content, so it is never localized here.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of that marker,
 * retunable without touching any other danger-coloured surface.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * marker.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate blank - The live value is empty.
 * @cssstate required - Matches while `required` is set. Style with `lr-textarea:state(required)`.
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
export class LyraTextarea extends FormAssociated(LyraTextareaBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    textareaCharacterCount: LYRA_DEFAULT_textareaCharacterCount,
    textareaCharactersRemaining: LYRA_DEFAULT_textareaCharactersRemaining,
    textareaLabel: LYRA_DEFAULT_textareaLabel,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installNativeSelectionAccessors(this.prototype, host => host.textareaEl, { methods: false });
  }

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraTextarea>[] {
    return [
      currentValidityValidator(
        'required',
        'disabled',
        'readonly',
        'value',
        'minlength',
        'maxlength'
      ),
    ];
  }
  // `sizes` is the library's one form-control ladder, pulled in ahead of this component's own sheet
  // so the padding/font-size/radius knobs point at the active tier's value -- and so both spellings
  // of every tier (`s` and `small`, ...) work with no per-component rule.
  static override styles = [LyraElement.styles, sizes, styles];

  override get value(): string {
    return super.value;
  }

  override set value(next: string | null) {
    const normalized = next ?? '';
    if (!this.settlingValueFromInput && normalized !== this.value) this.inputGeneration++;
    super.value = normalized;
    // A write reaching here that did NOT come from `onInput`'s own guarded assignment below is a
    // programmatic `value` write (including `formResetCallback()`'s restore) -- cancel any pending
    // debounce with no stray settle, matching disconnection, exactly as `<lr-input>` does.
    if (!this.settlingValueFromInput) this.settledDebounce.cancelIfChanged(normalized);
  }

  /** Visible text rows. */
  // numeric-guard-exempt: forwarded only to the native <textarea rows> attribute (see the
  // template below) -- the browser's own "rules for parsing non-negative integers" fall back to
  // its default for an invalid value instead of throwing, and this file performs no arithmetic on
  // `rows` itself (fitToContent() measures the live DOM scrollHeight, not this property).
  @property({ converter: blankNumberConverter(4), useDefault: true }) rows = 4;
  private _resize: TextareaResize = 'vertical';
  /** Native CSS `resize` behavior for the textarea (`'none'`, `'vertical'`, `'horizontal'`,
   *  `'both'`), plus `'auto'`: a `ResizeObserver`-driven grow-to-content mode with no manual drag
   *  handle (mirrors `wa-textarea`'s `resize="auto"`). An invalid runtime value falls back to
   *  `'vertical'`. */
  @property({ reflect: true, converter: TEXTAREA_RESIZE })
  get resize(): TextareaResize {
    return this._resize;
  }
  set resize(next: TextareaResize) {
    const previous = this._resize;
    const normalized = TEXTAREA_RESIZE.normalizeReflected(this, 'resize', next);
    if (previous === normalized) return;
    this._resize = normalized;
    this.requestUpdate('resize', previous);
  }

  private _size: LyraSize = 'm';
  /** Visual size on the library's one control ladder, shared with `<lr-input>`/`<lr-select>`.
   *  Accepts both the canonical `'2xs'`–`'xl'` steps and Web Awesome's/Shoelace's
   *  `'small'`/`'medium'`/`'large'` spellings of `s`/`m`/`l`; the two render identically. Governs
   *  the field's padding and font size — a textarea's own height comes from `rows`/`resize`, not
   *  from the ladder's control-height floor. */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize {
    return this._size;
  }
  set size(next: LyraSize) {
    const previous = this._size;
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    if (previous === normalized) return;
    this._size = normalized;
    this.requestUpdate('size', previous);
  }

  private _appearance: LyraAppearance = 'outlined';
  /** Visual treatment of the field, from the library's shared vocabulary and with the same
   *  meanings as `<lr-input>`'s `appearance`. Each value only swaps
   *  `--lr-textarea-fill`/`--lr-textarea-border-color`. */
  @property({ reflect: true, converter: TEXTAREA_APPEARANCE })
  get appearance(): LyraAppearance {
    return this._appearance;
  }
  set appearance(next: LyraAppearance) {
    const previous = this._appearance;
    const normalized = TEXTAREA_APPEARANCE.normalizeReflected(this, 'appearance', next);
    if (previous === normalized) return;
    this._appearance = normalized;
    this.requestUpdate('appearance', previous);
  }
  /** Shoelace boolean alias for the filled treatment. */
  @property({ type: Boolean, reflect: true }) filled = false;
  /** Fully rounded field corners, matching `<lr-input>`'s/`<lr-select>`'s own `pill` — Shoelace and
   *  Web Awesome both ship it on their textarea, so a mechanical tag rename must not drop it.
   *  Changes the private radius default to `--lr-radius-pill` rather than declaring a radius on
   *  `[part="textarea"]`, so an inherited or direct `--lr-textarea-radius` remains authoritative.
   *  Most useful on a one-or-two-row field; a tall multi-line surface with fully rounded ends wastes
   *  its first and last line's inline space, so this is opt-in rather than tied to `size`. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Renders a character count below the field. With `maxlength` set it counts down the remaining
   *  characters instead of up from zero. The visible count and internal shadow mirror are
   *  `aria-hidden`; after user input pauses, the localized count is appended once to Lyra's shared
   *  light-DOM polite announcement sink so it is not spoken over every keystroke. The sink stays
   *  silent while this host or a composed ancestor is excluded from the accessibility tree. */
  @property({ attribute: 'with-count', type: Boolean, reflect: true })
  withCount = false;
  /** Placeholder text forwarded to the native textarea; also the accessible-name fallback when there is no label. */
  @property() placeholder = '';
  /** Forwards native read-only behavior to the internal textarea. The value remains focusable,
   *  selectable, copyable, and form-submittable; constraint validation is suspended until the
   *  property is unset. */
  @property({ type: Boolean, reflect: true }) readonly = false;
  @property() label = '';
  private _labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  get labelDisplay(): LyraLabelDisplay {
    return this._labelDisplay;
  }
  set labelDisplay(next: LyraLabelDisplay) {
    const previous = this._labelDisplay;
    const normalized = labelDisplayConverter.normalizeReflected(this, 'label-display', next);
    if (previous === normalized) return;
    this._labelDisplay = normalized;
    this.requestUpdate('labelDisplay', previous);
  }

  private _labelPlacement: LyraLabelPlacement = 'top';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  get labelPlacement(): LyraLabelPlacement {
    return this._labelPlacement;
  }
  set labelPlacement(next: LyraLabelPlacement) {
    const previous = this._labelPlacement;
    const normalized = labelPlacementConverter.normalizeReflected(this, 'label-placement', next);
    if (previous === normalized) return;
    this._labelPlacement = normalized;
    this.requestUpdate('labelPlacement', previous);
  }

  private _hintDisplay: TextareaHintDisplay = 'visible';
  /**
   * Whether the `hint` renders on screen. `hidden` removes the hint visually while keeping it in
   * the accessibility tree and referenced by `aria-describedby`. Label and error presentation are
   * unaffected. Reflected so `[hint-display]` selectors match.
   * @attr hint-display
   */
  @property({ attribute: 'hint-display', reflect: true, useDefault: true, converter: TEXTAREA_HINT_DISPLAY })
  get hintDisplay(): TextareaHintDisplay {
    return this._hintDisplay;
  }
  set hintDisplay(next: TextareaHintDisplay) {
    const previous = this._hintDisplay;
    const normalized = TEXTAREA_HINT_DISPLAY.normalizeReflected(this, 'hint-display', next);
    if (previous === normalized) return;
    this._hintDisplay = normalized;
    this.requestUpdate('hintDisplay', previous);
  }

  private _inputDir?: TextareaInputDir;
  /**
   * Explicit text-direction override for the internal `<textarea>`: `'ltr'`, `'rtl'`, `'auto'`
   * (first-strong direction and alignment), or `'plaintext'` (per-paragraph `unicode-bidi: plaintext`
   * without forcing a single base direction). Unset keeps the default behavior (first-strong when
   * populated, inheriting host direction otherwise).
   * @attr input-dir
   */
  @property({ attribute: 'input-dir', reflect: true, converter: TEXTAREA_INPUT_DIR })
  get inputDir(): TextareaInputDir | undefined {
    return this._inputDir;
  }
  set inputDir(next: TextareaInputDir | undefined) {
    const previous = this._inputDir;
    const normalized = TEXTAREA_INPUT_DIR.normalizeReflected(this, 'input-dir', next);
    if (previous === normalized) return;
    this._inputDir = normalized;
    this.requestUpdate('inputDir', previous);
  }
  @property() hint = '';
  /** Shoelace alias for {@link hint}. `hint` wins when both are set. */
  @property({ attribute: 'help-text' }) helpText = '';
  /** SSR slot-presence hints for declarative shadow DOM and hydration. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  @property({ attribute: 'error-text' }) errorText = '';
  /** Native textarea name. An empty override is preserved. Whitespace alone falls back to the label, placeholder, or localized name. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  /** Forwarded to the native `<textarea>`'s own `spellcheck`. Defaults to `true`, matching the
   *  native element's own default. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  /** Forwarded to the internal native textarea. */
  @property({ type: Boolean }) override autofocus = false;
  /** Forwarded to the internal native textarea. */
  @property() override title = '';
  /** Forwarded to the native `<textarea>`'s own `autocapitalize`. Empty string omits the
   *  attribute (browser default). */
  @property() override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Forwarded to the native `<textarea>`'s own `wrap`. */
  @property() wrap: TextareaWrap = 'soft';
  /** Native editing-assistance attributes forwarded to the wrapped textarea. Empty strings omit
   *  the corresponding attribute and retain the browser default. */
  @property() autocomplete = '';
  @property({ attribute: 'inputmode' }) override inputMode = '';
  @property({ attribute: 'enterkeyhint' }) override enterKeyHint = '';
  /** Native editing-assistance state forwarded as canonical `autocorrect="on"|"off"`. Reads are
   * boolean. Writes accept Web Awesome's boolean IDL and Shoelace's string vocabulary:
   * `'off'`/`'false'` normalize to false and every other string normalizes to true. */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }
  /** Lowercase mapped IDLs that delegate to the existing reactive native spellings. */
  declare inputmode: string;
  declare enterkeyhint: string;
  /** Internal reactive adapter for Shoelace's public `default-value` attribute alias. The
   * supported JS property remains `defaultValue`; this accessor is not public API.
   * @internal
   * @default '' */
  @property({ attribute: 'default-value' })
  get defaultValueAlias(): string {
    return this.defaultValue;
  }
  set defaultValueAlias(next: string) {
    this.defaultValue = next ?? '';
  }
  /** Minimum text length, forwarded to the native `<textarea>`'s own `minlength` and reported as
   *  `tooShort` by `updateValidity()`. Defaults to `undefined` (no lower bound). Like native
   *  `minlength`, an empty value never violates it — pair it with `required` to also reject
   *  empty. */
  @property({ converter: lengthLimitConverter }) minlength?: number;
  /** Upper counterpart of `minlength` (native `maxlength`/`tooLong`), with the same parsing and
   *  the same default of `undefined`. Note that native `maxlength` also *prevents* typing beyond
   *  the limit; it reports `tooLong` for values that arrive some other way (paste of a longer
   *  value, a programmatic assignment). */
  @property({ converter: lengthLimitConverter }) maxlength?: number;
  /** How long (ms) to wait after the last keystroke before emitting one `lr-input-settled`,
   *  coalescing a burst of rapid edits into a single downstream commit -- the same predicate and
   *  `DebounceController` primitive `<lr-filter-bar>`'s own per-filter `debounce` uses, and shared
   *  with `<lr-input>`'s identical property. Omitted, `0`, or a non-finite value means no debounce
   *  at all: `input`/`lr-input` keep firing per keystroke, and `lr-input-settled`
   *  never fires. A pending debounce is flushed immediately by `change`/Enter/blur (so a blur never
   *  drops the last keystroke) and cancelled with no stray settle by disconnection, form reset and a
   *  programmatic `value` write that changes the value -- a same-value write does not disturb it. */
  @property({ converter: blankNumberConverter(undefined) }) debounce?: number;

  @state() private touched = false;
  /** @internal Test seam for the count-announcement delay. */
  protected countAnnounceDelay = COUNT_ANNOUNCE_DELAY_MS;
  /** Empty until the user pauses typing, so the live region says nothing on first render. */
  @state() private announcedCountText = '';
  private readonly slotPresence = new SlotPresenceController(this);
  // Guards the `value` setter override below: true only for the synchronous duration of `onInput`'s
  // own assignment, so that write is never mistaken for the programmatic one the setter otherwise
  // cancels a pending debounce for.
  private settlingValueFromInput = false;
  private inputGeneration = 0;
  // Scheduled on the owner document's realm, like the other owned timers below.
  private readonly settledDebounce = new DebounceController<string>(0, (value) => {
    if (!this.isConnected || isLiveDisabled(this)) return;
    this.emit('lr-input-settled', { value });
  }, () => this.ownerDocument.defaultView);

  @query('textarea') private textareaEl?: HTMLTextAreaElement;
  private readonly widthObserver = new TextareaWidthObserver(this, () => this.fitToContent());
  private readonly countAnnounceTimer = new OwnedTimeout(this);
  private readonly countAnnouncementSink = new AnnouncementSinkController(this, { eager: ['polite'] });
  private readonly hostDescription = new HostDescriptionController(this, () => this.textareaEl ?? null);

  constructor() {
    super();
    installInteractionOnInvalid(this, () => { this.touched = true; });
  }

  /** The internal native `<textarea>` element, for direct DOM access (caret position, selection,
   *  `setRangeText()`) that has no first-class `lr-*` equivalent -- mirrors `wa-textarea`'s own
   *  `input` getter. */
  get input(): HTMLTextAreaElement | null {
    return this.textareaEl ?? null;
  }

  declare selectionStart: number | null;

  declare selectionEnd: number | null;

  declare selectionDirection: TextareaSelectionDirection | null;

  override click(): void {
    if (!isLiveDisabled(this)) this.textareaEl?.click();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.textareaEl?.focus(options);
  }

  override blur(): void {
    this.textareaEl?.blur();
  }

  /** Selects the whole value, including one assigned earlier in the same task. */
  select(): void {
    this.textareaEl?.select();
  }

  /** Passthrough to the native selection range, applied to the current value even before render. */
  setSelectionRange(
    selectionStart: number,
    selectionEnd: number,
    selectionDirection: 'forward' | 'backward' | 'none' = 'none',
  ): void {
    this.textareaEl?.setSelectionRange(
      selectionStart,
      selectionEnd,
      selectionDirection,
    );
  }

  /**
   * Reads or writes the internal textarea's scroll offsets — the one piece of scroll state a
   * consumer restoring a draft, or pinning a long value to its end, cannot reach through any other
   * public member.
   *
   * Called with no argument it returns the current `{ top, left }`; called with a partial position
   * it writes only the axes present and returns `undefined`. Returns `undefined` either way before
   * the internal textarea has rendered.
   */
  scrollPosition(position?: { top?: number | undefined; left?: number | undefined }): { top: number; left: number } | undefined {
    const ta = this.textareaEl;
    if (!ta) return undefined;
    if (position) {
      if (position.top !== undefined)
        ta.scrollTop = finiteNumber(position.top, ta.scrollTop);
      if (position.left !== undefined)
        ta.scrollLeft = finiteNumber(position.left, ta.scrollLeft);
      return undefined;
    }
    return { top: ta.scrollTop, left: ta.scrollLeft };
  }

  /** Passthrough to the native `<textarea>`'s `setRangeText()`. Mirrors `wa-textarea`'s own method
   *  of the same name/signature. Edits the current value, including one assigned earlier in the
   *  same task. No-op if the element hasn't rendered yet. */
  setRangeText(
    replacement: string,
    start?: number,
    end?: number,
    selectMode: 'select' | 'start' | 'end' | 'preserve' = 'preserve',
  ): void {
    const ta = this.textareaEl;
    if (!ta) return;
    setNativeRangeText(ta, replacement, start, end, selectMode);
    this.value = ta.value;
    this.fitToContent();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.resize === 'auto' && this.hasUpdated) {
      this.widthObserver.observe(this.textareaEl);
      this.fitToContent();
    }
  }

  override disconnectedCallback(): void {
    this.inputGeneration++;
    // `cancel()`, not `dispose()`: a detached textarea still fires its timer into a torn-down host
    // without this, but a re-parent (which also runs this) must leave the control able to debounce
    // a later edit -- the same reconnect contract `<lr-filter-bar>`'s own `cancelDebounce()` keeps.
    this.settledDebounce.cancel();
    this.widthObserver.disconnect();
    this.countAnnounceTimer.cancel();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.settledDebounce.cancel();
    this.countAnnounceTimer.cancel();
    this.widthObserver.disconnect();
    this.countAnnouncementSink.adopted();
    this.hostDescription.adopted();
  }

  /**
   * The character count's text. Lengths count UTF-16 code units (`String.length`) rather than
   * grapheme clusters, deliberately: that is exactly what the native `maxlength` the count is
   * reporting against enforces, and a count that disagreed with the limit it describes would be
   * worse than one that disagrees with an emoji.
   *
   * The remaining count floors at zero. Only a script-assigned value can exceed `maxlength` (the
   * native control blocks typing past it), and "-3 characters remaining" is a worse signal for
   * that state than the `tooLong` validity flag already raised for it.
   */
  private countText(): string {
    const format = getNumberFormat(this.effectiveLocale);
    const max = normalizeLengthLimit(this.maxlength);
    if (max !== undefined) {
      const remaining = Math.max(0, max - this.value.length);
      return this.localize('textareaCharactersRemaining', undefined, {
        count: format.format(remaining),
        pluralCount: remaining,
      });
    }
    const length = this.value.length;
    return this.localize('textareaCharacterCount', undefined, {
      count: format.format(length),
      pluralCount: length,
    });
  }

  private scheduleCountAnnouncement(): void {
    this.countAnnounceTimer.cancel();
    if (!this.withCount || !this.isConnected) return;
    this.countAnnounceTimer.schedule(this.countAnnounceDelay, () => {
      if (!this.withCount) return;
      if (!isAccessibilityVisible(this)) return;
      const text = this.countText();
      this.announcedCountText = text;
      this.countAnnouncementSink.announcePolite(text);
    });
  }

  /**
   * Bridges the internal native `<textarea>`'s own browser-computed constraint validation into
   * this element's `ElementInternals`, mirroring `<lr-input>`'s override of the same name. Without
   * it this control falls through to the base mixin's plain required-and-empty check, which leaves
   * `minlength`/`maxlength` enforced while typing but absent from `validity`.
   *
   * `required` is evaluated here rather than read back off the native element's own `valueMissing`,
   * for two reasons: the `required` attribute reaches that element only on Lit's next render (so a
   * same-tick `el.required = true` would be answered from a stale attribute), and this path owns
   * the localized `fieldRequired` message the base mixin already produced.
   *
   * The native `tooShort`/`tooLong` flags are raised only for a value the *user* edited, so an
   * over-length value assigned from script would report valid. `lengthValidityFlags()` recomputes
   * both from `value` and they are OR-ed into the native flags (see
   * `internal/length-constraints.ts`). Length failures use the localized `inputTooShort` /
   * `inputTooLong` messages (falling back to `valueInvalid`).
   *
   * Barred controls short-circuit first, through the same `isBarredFromValidation()` predicate the
   * base mixin uses.
   */
  protected override updateValidity(): void {
    // Every value write ends here, so a native read or edit later in the same task sees it.
    if (this.textareaEl) this.nativeText.write(this.textareaEl, this.value);
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    if (this.required && this.value === '') {
      this[SET_ANCHORED_VALIDITY](
        { valueMissing: true },
        () => this.localize('fieldRequired')
      );
      return;
    }
    // The native flags describe the host value only while the native text matches it.
    const native = this.textareaEl?.value === this.value ? this.textareaEl : undefined;
    const length = lengthValidityFlags(this.value, this.minlength, this.maxlength, native);
    this[SET_ANCHORED_VALIDITY](
      length ?? {},
      length
        ? () =>
            lengthValidityMessage(
              length,
              this.minlength,
              this.maxlength,
              (key, fallback, values) => this.localize(key, fallback, values),
              this.effectiveLocale,
            )
        : ''
    );
  }

  private readonly nativeText = new NativeTextSync();

  protected override publishCustomStates(): void {
    super.publishCustomStates();
    this.syncInvalidPresentation();
  }

  /** Host `data-invalid` and the native textarea's `aria-invalid`, from the live validity. Validity
   *  can change after the render that committed them (a tightened length limit is only bridged
   *  once rendered, `readonly` bars validation once reflected), so they are reconciled after every
   *  render and every validity sync rather than left to the template alone. */
  private syncInvalidPresentation(): void {
    if (!this.hasUpdated) return;
    const invalid = !isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid;
    this.toggleAttribute('data-invalid', invalid);
    this.textareaEl?.setAttribute('aria-invalid', invalid || this.renderedSupportingError ? 'true' : 'false');
  }

  private renderedSupportingError = false;

  protected override updated(changed: PropertyValues): void {
    this.nativeText.rendered(this.textareaEl, this.value);
    super.updated(changed);
    if (changed.has('value')) setCustomState(this.internals, 'blank', this.value === '');
    // A constraint that tightens without a value write (`el.maxlength = 3` over an existing value)
    // reaches the native textarea only on this render, so validity has to be recomputed after it.
    if (
      changed.has('minlength') ||
      changed.has('maxlength') ||
      changed.has('readonly')
    ) {
      this.updateValidity();
    }
    this.syncInvalidPresentation();
    if (changed.has('resize')) {
      if (this.resize === 'auto') {
        this.widthObserver.observe(this.textareaEl);
      } else if (changed.get('resize') === 'auto') {
        this.widthObserver.disconnect();
        clearTextareaFit(this.textareaEl);
      }
    }
    if (this.resize === 'auto') {
      this.widthObserver.observe(this.textareaEl);
      // `size` and `wrap` change the content height without changing the observed width.
      if (['value', 'rows', 'resize', 'size', 'wrap'].some((key) => changed.has(key)))
        this.fitToContent();
    }
  }

  /** Restores the default and drops any pending `lr-input-settled` or count announcement for the
   *  edits the reset discarded. */
  override formResetCallback(): void {
    // A restore of an identical value never reaches the setter's bump, yet still ends the edit.
    this.inputGeneration++;
    this.nativeText.invalidate();
    super.formResetCallback();
    this.settledDebounce.cancel();
    this.countAnnounceTimer.cancel();
    this.announcedCountText = '';
    this.touched = false;
  }

  private fitToContent(): void {
    const ta = this.textareaEl;
    if (!this.isConnected || !ta || this.resize !== 'auto') return;
    fitTextareaToContent(ta);
  }

  /** Whether `debounce` is a real, positive delay -- mirrors `<lr-filter-bar>`'s own predicate for
   *  the same shape. Omitted, `0`, or non-finite means no debounce (per-keystroke behavior); `finiteDuration()` also caps it at the platform's own timer ceiling. */
  private get effectiveDebounceMs(): number {
    return finiteDuration(this.debounce ?? 0, 0);
  }

  private isDebounced(): boolean {
    return this.effectiveDebounceMs > 0;
  }

  private onInput = (event: InputEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    if (!this.textareaEl) return;
    const generation = ++this.inputGeneration;
    this.settlingValueFromInput = true;
    try {
      this.value = this.textareaEl.value;
    } finally {
      this.settlingValueFromInput = false;
    }
    const value = this.value;
    if (this.resize === 'auto') this.fitToContent();
    this.scheduleCountAnnouncement();
    relayNativeEvent(this, event);
    this.emit('lr-input', { value });
    if (generation !== this.inputGeneration) return;
    if (!this.isConnected || isLiveDisabled(this)) {
      this.settledDebounce.cancel();
      return;
    }
    if (this.isDebounced()) {
      this.settledDebounce.delayMs = this.effectiveDebounceMs;
      this.settledDebounce.push(value);
    } else {
      this.settledDebounce.cancel();
    }
  };

  private onChange = (event: Event): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    if (!this.textareaEl) return;
    // Flush BEFORE reassigning `value`: the native textarea already carries the same string
    // `onInput` last pushed, so this settles that pending value first and the reassignment right
    // after finds nothing left pending to cancel.
    this.settledDebounce.flush();
    this.value = this.textareaEl.value;
    // Snapshot before relaying, so a native `change` listener's rewrite never reaches `lr-change`.
    const value = this.value;
    relayNativeEvent(this, event);
    this.emit('lr-change', { value });
  };

  private onFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  private onBlur = (event: FocusEvent): void => {
    // A form-associated custom element's own `disabled` state becoming true force-blurs whatever
    // inside its shadow tree currently holds focus -- a platform reaction, not a user interaction.
    // That blur can land synchronously nested inside the very property write that disabled this
    // control (before Lit's own render has even reached the internal native <textarea>'s
    // `disabled` attribute), so `effectiveDisabled` already reads true here whenever this is that
    // case.
    if (!isLiveDisabled(this)) this.touched = true;
    // Insurance alongside the `change` flush above: a test harness (or an engine) that blurs
    // without first dispatching a native `change` must still flush the last-typed value.
    this.settledDebounce.flush();
    relayNativeEvent(this, event);
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) this.settledDebounce.flush();
  };

  /** @internal */
  [SERVER_TEXTAREA_TEXT](): string {
    return this.value;
  }

  override render(): TemplateResult {
    const supporting = {
      presence: this.slotPresence, idPrefix: 'textarea', hint: this.hint, errorText: this.errorText,
      helpText: this.helpText, withHint: this.withHint,
    };
    const { hasHint, hasError, describedBy } = formControlSupportingState(supporting);
    this.renderedSupportingError = hasError;
    const hasNamedLabel = this.slotPresence.has('label') || Boolean(normalizeLabel(this.label));
    const hasLabel = hasNamedLabel || this.withLabel;
    const accessibleLabel = this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel);
    const name = accessibleLabel ?? (hasNamedLabel
      ? nothing
      : normalizeLabel(this.placeholder) ?? this.localize('textareaLabel'));
    // resize="auto" grows via JS (fitToContent()); the native CSS resize property stays 'none' so
    // there's no manual drag handle fighting the automatic sizing, matching wa-textarea.
    const cssResize =
      this.resize === 'auto'
        ? 'none'
        : sanitizeCssResize(this.resize, 'vertical');
    const textareaDir =
      this.inputDir === 'plaintext'
        ? nothing
        : this.inputDir ?? (this.value ? 'auto' : nothing);
    return html`<div part="form-control">
        <label part="form-control-label" for="textarea" ?hidden=${!hasLabel}
          ><span part="label">${this.label}<slot name="label"></slot></span
        ></label>
        <div part="base form-control-input textarea-adjuster textarea-wrapper">
          <textarea
            id="textarea"
            part="textarea"
            dir=${textareaDir}
            name=${this.name || nothing}
            rows=${this.rows}
            placeholder=${this.placeholder}
            title=${this.title || nothing}
            style=${styleMap({ resize: cssResize })}
            ?data-auto-resize=${this.resize === 'auto'}
            aria-label=${name}
            aria-describedby=${describedBy || nothing}
            aria-required=${this.required ? 'true' : 'false'}
            aria-invalid=${hasError ||
            (!isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid)
              ? 'true'
              : 'false'}
            spellcheck=${this.spellcheck}
            autocapitalize=${this.autocapitalize || nothing}
            autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
            autocomplete=${this.autocomplete || nothing}
            inputmode=${this.inputMode || nothing}
            enterkeyhint=${this.enterKeyHint || nothing}
            minlength=${normalizeLengthLimit(this.minlength) ?? nothing}
            maxlength=${normalizeLengthLimit(this.maxlength) ?? nothing}
            wrap=${this.wrap}
            .value=${live(this.value)}
            ?required=${this.required}
            ?disabled=${this.effectiveDisabled}
            ?readonly=${this.readonly}
            ?autofocus=${this.autofocus}
            @input=${this.onInput}
            @change=${this.onChange}
            @focus=${this.onFocus}
            @blur=${this.onBlur}
            @keydown=${this.onKeyDown}
          ></textarea>
        </div>
        ${renderFormControlHintError({ ...supporting, hasHint, hasError, hint: this.hint || this.helpText, helpTextSlot: true })}
        <div part="footer" data-form-control-row ?hidden=${!this.withCount}
          >${this.withCount
            ? html`<div part="count" aria-hidden="true">${this.countText()}</div
                ><div class="count-announcement" aria-hidden="true">${this.announcedCountText}</div>`
            : nothing}</div
        >
      </div>`;
  }
}

installNativeInputModeAliases(LyraTextarea.prototype);

declare global {
  interface HTMLElementTagNameMap {
    'lr-textarea': LyraTextarea;
  }
}
