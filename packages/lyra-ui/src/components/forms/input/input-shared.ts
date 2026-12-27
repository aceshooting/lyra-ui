import { describesRequired, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { AutocorrectState, NativeTextSync, installNativeSelectionAccessors, installNativeInputModeAliases, nativeAutocorrectAttribute, setNativeRangeText } from '../../../internal/native-text-control.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { html, isServer, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { resolveLyraStringWithLocale } from '../../../internal/localization-runtime.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  FormAssociated,
  isBarredFromValidation,
  isLiveDisabled,
} from '../../../internal/form-associated.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { lengthLimitConverter, lengthViolations, normalizeLengthLimit, writeNativeLimit } from '../../../internal/length-constraints.js';
import {
  MatchConstraintController,
  type LyraMatchTarget,
} from '../../../internal/match-constraint.js';
import { devWarnOnce } from '../../../internal/dev-mode-attribute-warning.js';
import { tag } from '../../../internal/prefix.js';
import { captureFocusContinuity } from '../../../internal/active-element.js';
import { closeIcon } from '../../../internal/icons.js';
import { styles } from './input.styles.js';
import { boundConverter, constrainedProbe, formatNativeBound, formatNativeStep, nativeProbe, readTemporalValue, temporalValueText, writeNativeLimits } from './native-input-probe.js';
import { isDateObject } from '../../../internal/dom-guards.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { srOnly } from '../../../internal/a11y.styles.js';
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
import type { LyraSelectionDirection } from '../../../internal/shared-unions.js';
import {
  autocorrectConverter,
  spellcheckConverter,
  blankNumberConverter,
  optionalLiteralSetConverter,
} from '../../../internal/converters.js';
import { finiteCount, finiteDuration } from '../../../internal/numbers.js';
import { isImplicitSubmission, submitOnEnter } from '../../../internal/submit-on-enter.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { DebounceController } from '../../../internal/debounce-controller.js';
import { HostDescription } from '../../../internal/host-description.js';
import { hasValidityRecheckChange } from './input-validators.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_inputEmailMismatch, LYRA_DEFAULT_inputLabel, LYRA_DEFAULT_inputMaximum, LYRA_DEFAULT_inputMinimum, LYRA_DEFAULT_inputPatternHint, LYRA_DEFAULT_inputStepMismatch, LYRA_DEFAULT_inputUrlMismatch, LYRA_DEFAULT_matchMismatch, LYRA_DEFAULT_timeInputRangeMessage } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_inputPatternMismatch, LYRA_DEFAULT_inputTooLong, LYRA_DEFAULT_inputTooShort, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraInputType =
  | 'text'
  | 'password'
  | 'email'
  | 'number'
  | 'time'
  | 'search'
  | 'date'
  | 'datetime-local'
  | 'tel'
  | 'url';

/** Text direction override for the native `<input>` inside `<lr-input>`. */
export type LyraInputDirection = 'ltr' | 'rtl' | 'auto' | 'plaintext';
const INPUT_DIR_CONVERTER = optionalLiteralSetConverter<LyraInputDirection>([
  'ltr',
  'rtl',
  'auto',
  'plaintext',
]);
/** Ids the shared template gives its own description nodes. */
const INTERNAL_IDS: readonly string[] = ['input-error', 'input-hint', 'input-required'];

/** The `type`s whose native `<input>` honors `minlength`/`maxlength` at all. The platform ignores
 *  both on `number`/`time`, so the dirty-value supplement in `updateValidity()` must ignore them
 *  there too rather than being stricter than the control it wraps. */
const LENGTH_CONSTRAINED_TYPES: readonly LyraInputType[] = [
  'text',
  'password',
  'email',
  'search',
  'tel',
  'url',
];
/** The text-entry types, whose entered text can carry its own direction. Date and time fields keep
 *  the surrounding direction, and so does an empty field, so the placeholder and caret start on
 *  the layout's side. */
const AUTO_DIRECTION_TYPES = new Set<string>(LENGTH_CONSTRAINED_TYPES);

/** What an uncommitted edit goes back to when it is rejected. */
interface EditCheckpoint {
  readonly value: string;
  readonly dirty: boolean;
  /** Whether `value` was still waiting for `lr-input-settled` when the edit began. */
  readonly settling?: boolean;
}

export interface LyraInputEventMap {
  input: InputEvent;
  change: Event;
  'lr-input': CustomEvent<{ value: string }>;
  'lr-change-request': CustomEvent<{ value: string; previousValue: string }>;
  'lr-change': CustomEvent<{ value: string }>;
  'lr-clear': CustomEvent<null>;
  'lr-input-settled': CustomEvent<{ value: string }>;
  blur: FocusEvent;
  focus: FocusEvent;
  'lr-invalid': CustomEvent<null>;
}
class LyraInputBase extends LyraElement<LyraInputEventMap> {}

/**
 * Shared native input implementation.
 *
 * @event input - Native-style composed event fired on every user-driven edit.
 * @event change - Native-style composed event fired at the native `change` timing.
 * @event lr-input - Compatibility alias for `input`; `detail: { value }`.
 * @event lr-change-request - Cancelable user commit proposal with string `value` and `previousValue`. Preventing default restores the previous value and suppresses both change events.
 * @event lr-change - Compatibility alias for `change`; `detail: { value }`.
 * @event lr-clear - The built-in clear button cleared a text/search value, after the input/change events.
 * @event lr-input-settled - Fires once, `debounce` ms after the last keystroke, alongside the
 *   per-keystroke `input`/`lr-input` pair (which keep firing on every edit). `detail: { value }`,
 *   non-cancelable. A pending debounce is flushed immediately by a native commit (the native
 *   `change`, Enter or blur), while each on-screen `keypad` tap feeds it like a keystroke and
 *   settles after the debounce, though the tap also fires `change`. It is cancelled with no stray
 *   settle on disconnect, the built-in clear button, and a programmatic `value` write that actually
 *   changes the value -- a same-value write (e.g. the controlled-input pattern
 *   of a framework re-binding `value` from the state its own handler just set) leaves the pending
 *   debounce armed instead of silently defeating it. Never fires while `debounce` is unset, `0`, or
 *   non-finite.
 * @event blur - Re-dispatched from the internal native `<input>`'s own `blur` — bubbling and
 *   composed (unlike the native event, which is neither).
 * @event focus - Re-dispatched from the internal native `<input>`'s own `focus`, for the same reason as `blur`.
 * @event lr-invalid - The input failed a validity check. Cancelable: `preventDefault()` forwards to
 *   the native `invalid` event, suppressing the browser's own validation bubble and the
 *   focus/scroll `reportValidity()` would otherwise perform.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot error - Custom error content.
 * @slot start - Adornment before the native input.
 * @slot end - Adornment after the native input and built-in actions.
 * @slot prefix - Shoelace alias for `start`.
 * @slot suffix - Shoelace alias for `end`.
 * @slot help-text - Shoelace alias for `hint`.
 * @slot clear-icon - Replaces the built-in clear glyph.
 * @csspart form-control - The outer wrapper around label, input, error and hint.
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
 * @cssprop [--lr-form-control-font-size] - Size-tier font size for the control text.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @csspart form-control-label - The `<label>` element.
 * @csspart label - Wrapper around the visible label content.
 * @csspart base - Compatibility name for the control row; use `input-wrapper`.
 * @csspart form-control-input - Compatibility name for the control row.
 * @csspart input-wrapper - The row wrapping the native input and built-in actions. It is the same
 *   node as `base`.
 * @csspart input - The native `<input>` element.
 * @csspart start - Wrapper around the `start` adornment slot. Long content shrinks and ellipsizes
 *   rather than widening the control allocation.
 * @csspart end - Wrapper around the `end` adornment slot, with the same containment behavior.
 * @csspart prefix - Shoelace compatibility part on the `prefix` slot.
 * @csspart suffix - Shoelace compatibility part on the `suffix` slot.
 * @csspart clear-button - The clear action, rendered for non-empty clearable text/search inputs.
 * @csspart hint - The hint message.
 * @csspart form-control-help-text - Shoelace compatibility name for the hint message.
 * @csspart error - The error message.
 * @cssprop --lr-form-control-height - Height of a field of the active `size`, shared by all form controls.
 * @cssprop [--lr-input-control-min-height=var(--lr-form-control-height)] - Outer control height
 *   floor, taken from the active `size` tier of the shared form-control ladder
 *   (`internal/sizes.styles.ts`), so an input is exactly as tall as an `<lr-button>`/`<lr-select>`
 *   of the same tier.
 * @cssprop --lr-input-control-height - Exact outer control height. Unset by default, which leaves
 *   `--lr-input-control-min-height` as a floor only; set it to a length to both floor and cap the
 *   control row (e.g. to pixel-match `<lr-select>`/`<lr-combobox>` in the same toolbar). Because it
 *   is never declared by the component itself, it can be set from an ancestor or an outer-tree rule
 *   as well as inline on the element.
 * @cssprop [--lr-input-padding-block=var(--lr-form-control-padding-block)] - Block padding of the
 *   native input, from the active `size` tier of the shared ladder.
 * @cssprop [--lr-input-padding-inline=var(--lr-form-control-padding-inline)] - Inline padding of
 *   the control row, from the active `size` tier.
 * @cssprop [--lr-input-font-size=var(--lr-form-control-font-size)] - Font size of the native input,
 *   from the active `size` tier.
 * @cssprop [--lr-input-font-family=inherit] - Font family of the native input. It inherits the
 *   host's font by default; set it to restyle only the field text without touching the label or hint.
 * @cssprop [--lr-input-font-variant-numeric=inherit] - `font-variant-numeric` of the native input.
 *   Set `tabular-nums` so digits share one width and a column of values lines up; `lr-number-input`
 *   shares the same field styles and honours it too.
 * @cssprop [--lr-input-line-height=inherit] - Line height of the native input text.
 * @cssprop [--lr-input-text-align=inherit] - Text alignment of the native input text, overriding
 *   the host-direction default alignment even on auto-directed text inputs.
 * @cssprop [--lr-input-number-direction=ltr] - Inline direction of numeric content
 *   (`type="number"`), which renders left-to-right by default so digits and signs keep their order.
 *   Set `rtl` to start the number at the right edge in a right-to-left layout.
 * @cssprop [--lr-form-control-transition=none] - Opt-in `transition` for the control row's border,
 *   fill and focus halo (for example `border-color 150ms, box-shadow 150ms`). Unset, nothing
 *   animates; reduced motion (the operating-system setting or a `data-lr-motion="reduce"` scope)
 *   always disables it.
 * @cssprop [--lr-input-gap=var(--lr-space-xs)] - Gap between the start/end adornments and the
 * native input in the control row. Unlike the size knobs above it does not vary by `size` tier.
 * Override it to retune without a `::part(input-wrapper)` rule.
 * @cssprop [--lr-input-radius=var(--lr-form-control-radius)] - Corner radius of the control row,
 * from the active `size` tier of the shared ladder (the two tightest tiers take a smaller radius).
 * `pill` swaps it to `--lr-radius-pill`.
 * @cssprop [--lr-input-fill=var(--lr-color-surface)] - Background of the control row. Its private default
 * changes per `appearance`; the public value remains authoritative in every appearance.
 * @cssprop [--lr-input-border-color=var(--lr-color-border)] - Border color of the control row,
 * with a private default that changes per `appearance` in the same way as `--lr-input-fill`.
 * @cssprop [--lr-input-focus-border-color=var(--lr-color-brand)] - Control-row border color while
 *   focus is within the field.
 * @cssprop [--lr-input-action-color=var(--lr-color-text-quiet)] - Resting clear/password/number-
 *   stepper action color.
 * @cssprop [--lr-input-placeholder-color=var(--lr-input-action-color,var(--lr-color-text-quiet))] -
 *   Placeholder text color.
 * @cssprop [--lr-input-action-hover-color=var(--lr-color-text)] - Hovered action color.
 * @cssprop [--lr-input-action-active-color=var(--lr-input-action-hover-color,var(--lr-color-text))] -
 *   Pressed action color.
 * @cssprop [--lr-input-action-active-bg=color-mix(in oklab,var(--lr-color-surface),var(--lr-color-mix-partner) var(--lr-color-mix-active))] -
 *   Pressed action background. The same hooks apply to `lr-number-input`'s stepper pair.
 * @cssprop [--lr-input-time-picker-hover-bg=var(--lr-color-brand-quiet)] - Hover background for
 *   the browser-native time-picker indicator when `type="time"`.
 * @cssprop [--lr-input-time-picker-active-bg=var(--lr-color-brand)] - Pressed background for the
 *   browser-native time-picker indicator when `type="time"`.
 * @cssprop [--lr-input-time-picker-focus-bg=var(--lr-color-brand-quiet)] - Focus-visible
 *   background for the native time-picker indicator.
 * @cssprop [--lr-input-time-picker-focus-ring=var(--lr-focus-ring-color)] - Focus-visible outline
 *   color for the native time-picker indicator.
 * @cssprop [--lr-form-control-focus-shadow=none] - The shared field focus halo, painted as a
 * `box-shadow` while this control is focused. One name for every field-shaped control in the
 * library, so a halo is configured once rather than per component. Additive: the brand border cue
 * is the accessibility answer to focus and is never replaced by it.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker rendered after the
 * label. Set it to `''` to suppress the marker, or to any other quoted string (`' (required)'`, a
 * localized word) to replace it. Caller-supplied content, so it is never localized here.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of that marker,
 * retunable without touching any other danger-coloured surface.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * marker.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate blank - The live value is empty.
 * @cssstate required - Matches while `required` is set. Style with `lr-input:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error. Never matches while disabled or readonly.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything. Never matches while disabled or readonly.
 * @cssstate user-valid - `valid`, but only after the user has interacted: an edit, a blur,
 * `reportValidity()`, or a submission attempt.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`, so a pristine required field is not painted red before the user acts.
 */
export class LyraInputShared extends FormAssociated(LyraInputBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    inputEmailMismatch: LYRA_DEFAULT_inputEmailMismatch,
    inputLabel: LYRA_DEFAULT_inputLabel,
    inputMaximum: LYRA_DEFAULT_inputMaximum,
    inputMinimum: LYRA_DEFAULT_inputMinimum,
    inputPatternHint: LYRA_DEFAULT_inputPatternHint,
    inputPatternMismatch: LYRA_DEFAULT_inputPatternMismatch,
    inputStepMismatch: LYRA_DEFAULT_inputStepMismatch,
    inputTooLong: LYRA_DEFAULT_inputTooLong,
    inputTooShort: LYRA_DEFAULT_inputTooShort,
    inputUrlMismatch: LYRA_DEFAULT_inputUrlMismatch,
    matchMismatch: LYRA_DEFAULT_matchMismatch,
    timeInputRangeMessage: LYRA_DEFAULT_timeInputRangeMessage,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static {
    installNativeSelectionAccessors(this.prototype, host => host.#inputEl, { methods: false });
  }

  // `sizes` is the library's one form-control ladder, pulled in ahead of this component's own sheet
  // so every `--lr-input-*` geometry knob can simply point at the active tier's value -- and so
  // both spellings of every tier (`s` and `small`, …) work with no per-component rule.
  static override styles = [LyraElement.styles, sizes, srOnly, styles];

  /** Live string value. A Web Awesome-compatible null write clears it without widening reads. */
  override get value(): string {
    return super.value;
  }

  override set value(next: string | null) {
    const normalized = next ?? '';
    if (!this.#settlingValueFromInput) {
      markVetoGuardWrite(this.#valueWriteGuard);
      if (normalized !== this.value) {
        this.#inputGeneration++;
        this.clearEditCheckpoint();
      }
    }
    super.value = normalized;
    // Cancel pending debounce on programmatic value writes (excluding controlled echoes of the same value).
    if (!this.#settlingValueFromInput) this.#settledDebounce?.cancelIfChanged(normalized);
  }

  /** @internal The native type this field edits. Fixed for each field except `<lr-input>`, which
   *  makes it a settable property. */
  get type(): LyraInputType {
    return 'text';
  }

  /** @internal Handles a write to a fixed `type`. Frameworks assign known members as properties, so
   *  the write is ignored rather than rejected, with one development warning per tag. */
  protected ignoreTypeWrite(next: unknown): void {
    if (next !== this.type) {
      devWarnOnce(
        `lyra-fixed-type:${this.localName}`,
        `<${this.localName}>: "type" is always "${this.type}" and the assigned value was ignored. Use <${tag('input')}> for another type.`,
      );
    }
  }
  /** Visual size on the library's one control ladder — shared with `lr-button`/`lr-select`/
   *  `lr-combobox`, so same-tier controls line up in a toolbar row. Accepts both the canonical
   *  `'2xs'`–`'xl'` steps and Web Awesome's/Shoelace's `'small'`/`'medium'`/`'large'` spellings of
   *  `s`/`m`/`l`; the two render identically. `'2xs'` is the tightest tier, for dense
   *  toolbar-embedded controls. */
  @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';
  /** Visual treatment of the control row, from the library's shared field vocabulary.
   *  `'outlined'` (the mapped default) draws a border without a raised fill; `'filled-outlined'` draws
   *  the fill, `'filled'` drops the border, `'plain'` drops both, and `'accent'` tints both with
   *  the brand color. Each value only swaps `--lr-input-fill`/`--lr-input-border-color`, so a
   *  consumer can retune any of them without a `::part(input-wrapper)` rule. */
  @property({ reflect: true, converter: appearanceConverter('outlined') }) appearance: LyraAppearance = 'outlined';
  /** Shoelace's boolean spelling for the filled treatment. It does not overwrite an explicit
   * `appearance`; the style alias simply paints the same fill while present. */
  @property({ type: Boolean, reflect: true }) filled = false;
  /** Rounds the control row to a full pill by swapping `--lr-input-radius` to
   *  `--lr-radius-pill`. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Placeholder text forwarded to the native input; also the accessible-name fallback when there is no label. */
  @property() placeholder = '';
  /** Shows a built-in clear action for non-empty `text` and `search` inputs. */
  @property({ type: Boolean, reflect: true, attribute: 'with-clear' }) withClear = false;
  /** Shoelace's spelling of {@link withClear}, kept in sync without reflecting a second attribute
   *  so a mechanical `sl-` → `lr-` rename keeps working.
   *  @default false */
  @property({ type: Boolean })
  get clearable(): boolean {
    return this.withClear;
  }
  set clearable(next: boolean) {
    this.withClear = Boolean(next);
  }
  /** How long (ms) to wait after the last keystroke before emitting one `lr-input-settled`,
   *  coalescing a burst of rapid edits into a single downstream commit -- the same predicate and
   *  `DebounceController` primitive `<lr-filter-bar>`'s own per-filter `debounce` uses. Omitted,
   *  `0`, or a non-finite value means no debounce at all: `input`/`lr-input` keep firing per keystroke, and `lr-input-settled` never fires. A pending debounce is
   *  flushed immediately by a native commit -- the native `change`, Enter or blur (so a blur never
   *  drops the last keystroke) -- while each on-screen `keypad` tap feeds it like a keystroke, so
   *  rapid taps settle once after the debounce even though every tap also fires `change`. It is
   *  cancelled with no stray settle by disconnection, the built-in clear button, and a
   *  programmatic `value` write that changes the value -- a same-value write does not disturb it. */
  @property({ converter: blankNumberConverter(undefined) }) debounce?: number;
  /** Forwards native read-only behavior to the internal input and disables the clear action. */
  @property({ type: Boolean, reflect: true }) readonly = false;
  @property() label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter }) labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Whether the `hint` renders on screen. `'hidden'` removes the hint visually while preserving
   * its `aria-describedby` association for assistive technologies.
   * @attr hint-display
   */
  @property({ attribute: 'hint-display', reflect: true, converter: labelDisplayConverter }) hintDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter }) labelPlacement: LyraLabelPlacement = 'top';
  /**
   * Overrides the text direction of the internal native `<input>` (`'ltr'`, `'rtl'`, `'auto'`, or
   * `'plaintext'`). Unset preserves the default direction policy (`dir="ltr"` for numeric inputs,
   * `dir="auto"` for non-empty text inputs).
   * @attr input-dir
   */
  @property({ attribute: 'input-dir', reflect: true, converter: INPUT_DIR_CONVERTER }) inputDir?: LyraInputDirection;
  @property() hint = '';
  /** Shoelace alias for {@link hint}. `hint` wins when both are supplied. */
  @property({ attribute: 'help-text' }) helpText = '';
  /** SSR slot-presence hint for label content that cannot be inspected before hydration. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** SSR slot-presence hint for hint/help-text content that cannot be inspected before hydration. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  @property({ attribute: 'error-text' }) errorText = '';
  /** Native input name. An empty override is preserved. Whitespace alone falls back to the label, placeholder, or localized name. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  @property() autocomplete = '';
  /** Forwarded to the internal native control. */
  @property() override title = '';
  /** Forwarded to the internal native `<input>`, so the browser's own autofocus algorithm targets
   *  the real text control rather than the (non-focusable) custom-element host. */
  @property({ type: Boolean }) override autofocus = false;
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  @property() override autocapitalize = '';
  readonly #autocorrectState = new AutocorrectState(this, true);
  /** Native virtual-keyboard hint (`inputmode`) forwarded to the input; empty omits it. */
  @property({ attribute: 'inputmode' }) override inputMode = '';
  @property({ attribute: 'enterkeyhint' }) override enterKeyHint = '';
  /** Native editing-assistance state forwarded as canonical `autocorrect="on"|"off"`. Reads are
   * boolean. Writes accept Web Awesome's boolean IDL and Shoelace's `'on'`/`'off'` vocabulary.
   * @default true
   */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.#autocorrectState.value;
  }
  override set autocorrect(next: boolean | 'off' | 'on') {
    this.#autocorrectState.set(next);
  }
  /** Lowercase alias of `inputMode`. */
  declare inputmode: string;
  declare enterkeyhint: string;
  /** Forwarded to the native `<input>`'s `min` for its constraint validation, for any `type`.
   *  Defaults to `undefined`. A numeric attribute reads back as a number, other text as a string. */
  // numeric-guard-exempt: passed straight through to the native <input min> and its own
  // ValidityState.rangeUnderflow check, both of which already tolerate a non-finite value
  // without throwing; never used in arithmetic in this file.
  @property({ converter: boundConverter }) min?: number | string;
  /** Upper counterpart of `min`, with the same parsing and the same default of `undefined`. */
  // numeric-guard-exempt: same rationale as `min` above, for the native <input max> attribute.
  @property({ converter: boundConverter }) max?: number | string;
  /** Accepts `'any'` (the native way to disable step validation) in addition to a numeric step. */
  @property() step?: number | 'any' | undefined;
  /** Minimum text length, forwarded to the internal native `<input>`'s own `minlength` and
   *  consulted by that same native input's constraint validation (`tooShort`, see
   *  `updateValidity()`). Defaults to `undefined` (no lower bound). Like native `minlength`, an
   *  empty value never violates it — pair it with `required` to also reject empty. Ignored by the
   *  native input for `type="number"`/`type="time"`, exactly as the platform specifies. */
  @property({ converter: lengthLimitConverter }) minlength?: number;
  /** Upper counterpart of `minlength` (native `maxlength`/`tooLong`), with the same parsing and the
   *  same default of `undefined`. Note that native `maxlength` also *prevents* typing beyond the
   *  limit; it reports `tooLong` for values that arrive some other way (paste of a longer value,
   *  a programmatic assignment). */
  @property({ converter: lengthLimitConverter }) maxlength?: number;
  /** A regular expression the value must match in full, forwarded to the internal native
   *  `<input>`'s own `pattern` and validated by it (`patternMismatch`). Defaults to `undefined`
   *  (no pattern). Compiled by the browser with the `v` flag and anchored to the whole value, so
   *  no `^`/`$` is needed; an empty value never violates it. */
  @property() pattern?: string;
  /** `type="number"` only — suppresses the browser's own increment/decrement spin buttons. Left
   *  unset, the platform's spinners render exactly as they do on a bare `<input type="number">`.
   *  `<lr-number-input>` defaults it the other way, since it draws its own stepper pair. */
  @property({ type: Boolean, attribute: 'without-spin-buttons', reflect: true })
  withoutSpinButtons = false;
  protected get hidesSpinButtons(): boolean {
    return this.withoutSpinButtons;
  }
  /** Declarative cross-field confirmation constraint: a sibling field to compare this one's
   *  `value` against, referenced either by id (resolved in this element's own root — an idref
   *  never crosses a shadow boundary, matching every other idref this library resolves) or by a
   *  direct element reference (works across shadow trees, since no lookup is needed). While set
   *  and resolvable, this field additionally fails validity — `customError`, with a localized
   *  mismatch message — whenever its value differs from the referenced element's own `.value`.
   *  Re-validates automatically whenever either field changes: this field's own edits through the
   *  usual `value` write, and the referenced field's edits through a listener on its `input`/
   *  `change` events. A `match` that does not resolve to a live element (a dangling id, most
   *  commonly) is inert rather than a permanent block on submission — exactly like the platform's
   *  own tolerance of an unresolvable `aria-describedby` idref. Pairs with a plain confirmation
   *  field (`type="password"` or otherwise); the referenced element only needs a string `.value`,
   *  so a native `<input>`/`<textarea>` works the same as another `lr-input`. */
  @property({ attribute: 'match' }) match: LyraMatchTarget = null;
  /** Internal reactive adapter for Shoelace's public `default-value` attribute alias. The
   * supported JS property remains `defaultValue`; this accessor is not public API.
   * @internal
   * @default '' */
  @property({ attribute: 'default-value' })
  get defaultValueAlias(): string {
    return this.defaultValue;
  }
  set defaultValueAlias(next: string) {
    // `null` (a removed attribute) also removes the reflected `value`.
    this.defaultValue = next;
  }

  @state() private touched = false;
  readonly #slotPresence = new SlotPresenceController(this, { namedOnly: true });
  // Guards the `value` setter override above: true only for the synchronous duration of `onInput`'s
  // own assignment, so that write is never mistaken for the programmatic one the setter otherwise
  // cancels a pending debounce for.
  #settlingValueFromInput = false;
  #inputGeneration = 0;
  #editCheckpoint?: EditCheckpoint;
  readonly #valueWriteGuard = new VetoWriteGuard();
  #nativeEdit = false;
  #handledNativeValue?: string;
  /** Composing text was relayed without parsing; `compositionend` still has to commit it. */
  #compositionPending = false;
  /** `compositionend` committed the shown text, which some engines report in one more `input`. */
  #compositionCommitted = false;
  /** Whether the last render had error content (`error-text` or the `error` slot). */
  #renderedSupportingError = false;

  protected clearEditCheckpoint(): void {
    this.#editCheckpoint = undefined;
    this.#nativeEdit = false;
    this.#handledNativeValue = undefined;
    this.#parsedEdit = undefined;
    this.#compositionPending = false;
    this.#compositionCommitted = false;
  }

  /**
   * @internal Records the shown text as already committed: the commit can re-format it (a
   * localized number) before the native `change` that a typed edit still fires, so the text is
   * shown now and that `change` is recognized instead of committing the same edit again.
   */
  protected markNativeTextCommitted(): void {
    const input = this.#inputEl;
    if (input && input.value !== this.nativeInputText) input.value = this.nativeInputText;
    this.#handledNativeValue = input?.value;
  }

  /** @internal Whether typed text, committed or not, may still fire a native `change` on blur. */
  protected get nativeChangePending(): boolean {
    return this.#nativeEdit || this.#handledNativeValue !== undefined;
  }

  /** @internal The value an uncommitted user edit started from, or `undefined` when none is pending. */
  protected get pendingEditOrigin(): string | undefined {
    return this.#editCheckpoint?.value;
  }

  protected writeUserEdit(write: () => void): EditCheckpoint {
    const checkpoint = this.#editCheckpoint ??= {
      ...this.captureLiveValueCheckpoint(),
      settling: this.#settledDebounce?.pendingValue === this.value,
    };
    this.#settlingValueFromInput = true;
    try { write(); } finally { this.#settlingValueFromInput = false; }
    return checkpoint;
  }

  protected commitUserEdit(
    value: string,
    checkpoint: EditCheckpoint = this.#editCheckpoint ?? this.captureLiveValueCheckpoint(),
    event?: Event,
  ): boolean {
    const ownedCheckpoint = this.#editCheckpoint === checkpoint;
    const wasConnected = this.isConnected;
    const initialDocument = this.ownerDocument;
    const mark = this.#valueWriteGuard.open();
    const request = this.emit('lr-change-request', { value, previousValue: checkpoint.value }, { cancelable: true });
    const rewritten = this.#valueWriteGuard.touchedSince(mark);
    const invalidated =
      this.isConnected !== wasConnected ||
      this.ownerDocument !== initialDocument ||
      isLiveDisabled(this) ||
      this.readonly;
    const accepted = !request.defaultPrevented && !rewritten && !invalidated;
    const checkpointActive = this.#editCheckpoint === checkpoint;
    if (checkpointActive) this.clearEditCheckpoint();
    if (!accepted && !rewritten && (checkpointActive || (ownedCheckpoint && this.#editCheckpoint === undefined))) {
      this.#settlingValueFromInput = true;
      try {
        this.value = checkpoint.value;
        this.restoreLiveValueCheckpoint(checkpoint);
      } finally {
        this.#settlingValueFromInput = false;
      }
      // The rejected value must not settle later; an accepted one that it replaced still does.
      if (checkpoint.settling && !invalidated) this.#feedSettledDebounce(checkpoint.value);
      else this.#settledDebounce?.cancel();
      if (this.#inputEl) this.#inputEl.value = this.nativeInputText;
    }
    if (!accepted) {
      event?.stopPropagation();
      return false;
    }
    // Read before the native event, whose listener may replace the value the detail describes.
    const detail = this.changeDetail(value);
    if (event) relayNativeEvent(this, event);
    else dispatchNativeEvent(this, 'change');
    this.emit('lr-change', detail);
    return true;
  }

  // Lazily allocated only when a positive `debounce` is active, keeping plain inputs lightweight.
  #settledDebounce?: DebounceController<string>;
  /** Lazily instantiated only when `match` is authored (`null` while constructing to guard re-entry). */
  #matchController?: MatchConstraintController | null;

  #cachedInput?: HTMLInputElement;
  get #inputEl(): HTMLInputElement | undefined {
    if (this.#cachedInput && this.renderRoot?.contains(this.#cachedInput)) return this.#cachedInput;
    const el = this.renderRoot?.querySelector<HTMLInputElement>('input') ?? undefined;
    return this.hasUpdated ? (this.#cachedInput = el) : el;
  }
  readonly #nativeText = new NativeTextSync();
  readonly #hostDescription = new HostDescription(this, () => this.#inputEl ?? null);
  #lastDataInvalid = false;
  #lastUserInvalid = false;
  #cleanTextValid = false;
  private lastBlankState?: boolean;
  #lastRenderBits = -1;
  #lastFirstChild: ChildNode | null = null;
  #lastLastChild: ChildNode | null = null;

  #ensureMatchController(): void {
    if (!this.match || this.#matchController !== undefined) return;
    this.#matchController = null;
    try {
      this.#matchController = new MatchConstraintController(
        this,
        () => this.match,
        () => this.updateValidity(),
      );
    } catch (error) {
      this.#matchController = undefined;
      throw error;
    }
  }

  /** A host description is part of the control, so an update waits for the code that forwards it. */
  protected override scheduleUpdate(): void | Promise<unknown> {
    const pending = this.#hostDescription.pending();
    if (pending) return pending.then(() => super.scheduleUpdate());
    return super.scheduleUpdate();
  }

  /** Id of the internal native `<input>` (and the `for` of its paired `<label>`), so a
   *  shadow-DOM-aware password manager keys its field detection off the same id the consumer put
   *  on the host, rather than a fixed literal. Falls back to `"input"` when the host carries no
   *  `id`. `id` is a plain
   *  inherited DOM property rather than a reactive `@property`, so a host `id` set declaratively in
   *  markup is picked up on first render (the native IDL reflects the parsed attribute before Lit's
   *  own `render()` runs); mutating `el.id` after first render only takes effect on this component's
   *  next unrelated re-render. A host `id` equal to one of the template's own description ids also
   *  falls back to `"input"`, so no id is duplicated inside the shadow root. */
  get #inputId(): string {
    return this.id && !this.internalIds.includes(this.id) ? this.id : 'input';
  }

  /** @internal Ids the shadow root already gives its own nodes; a subclass rendering more extends it. */
  protected get internalIds(): readonly string[] {
    return INTERNAL_IDS;
  }

  constructor() {
    super();
    // A `type` assigned before the element was defined is an own property that would shadow a fixed
    // type's accessor; Lit has already taken over the settable one.
    if (Object.hasOwn(this, 'type')) {
      const early: unknown = this.type;
      delete (this as { type?: unknown }).type;
      Reflect.set(this, 'type', early);
    }
  }

  protected override onInvalidInteraction(): void {
    this.touched = true;
  }

  override connectedCallback(): void {
    this.#cleanTextValid = false;
    super.connectedCallback();
    if (this.match) this.#ensureMatchController();
    if (this.hasUpdated) this.#hostDescription.sync();
  }

  override disconnectedCallback(): void {
    this.#inputGeneration++;
    this.clearEditCheckpoint();
    this.#settledDebounce?.cancel();
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#constraintProbe = undefined;
    this.#hostDescription.adopted();
  }

  override formResetCallback(): void {
    // Also ends the edit when the value stays equal.
    this.#inputGeneration++;
    this.#settledDebounce?.cancel();
    this.#cleanTextValid = false;
    this.clearEditCheckpoint();
    this.#nativeText.invalidate();
    this.touched = false;
    super.formResetCallback();
  }

  /** @internal The `type` the internal native `<input>` renders with. A subclass rendering a
   *  different editing surface than its public `type` (a localized number field edits text)
   *  overrides it. */
  protected get nativeInputType(): string {
    return this.type;
  }

  /** @internal The text the internal native `<input>` shows for the current `value`. */
  protected get nativeInputText(): string {
    return this.value;
  }

  /** @internal Whether an edit rewrites the native text, which must then wait for a composition. */
  protected get rewritesNativeText(): boolean {
    return false;
  }

  /** @internal Converts the internal native `<input>`'s text into the `value` it edits. */
  protected valueFromNativeText(text: string): string {
    return text;
  }

  /** @internal Maxlength forwarded to the native `<input>`; subclasses that format display text
   *  longer than the canonical `value` may omit the native cap while keeping constraint validation. */
  protected get nativeMaxLength(): number | undefined {
    return normalizeLengthLimit(this.maxlength);
  }

  /** @internal Hook called right after a user edit updates `value`, letting subclasses reformat
   *  the native `<input>` display text and project the caret position. */
  protected afterNativeInput(_editedText: string, _editedCaret: number | null): void {}

  /** @internal Records `text` as the rendered text of the native input after an in-place rewrite. */
  protected recordNativeInputText(text: string): void {
    this.#nativeText.rendered(this.#inputEl, text);
  }

  /** @internal The native control whose platform behavior backs `stepUp()`/`stepDown()` and
   *  constraint validation: the rendered `<input>`, unless a subclass edits text in it and
   *  supplies a typed control of its own. `null` before the first render. */
  protected get constraintControl(): HTMLInputElement | null {
    return this.#inputEl ?? null;
  }

  #constraintProbe?: HTMLInputElement;
  /** @internal A detached native control that holds `value` under the current constraints, for when
   *  the rendered `<input>` cannot answer: before the first render, or while it edits another text. */
  protected get constraintProbe(): HTMLInputElement {
    return (this.#constraintProbe = constrainedProbe(this, this.#constraintProbe));
  }

  /** The internal native `<input>` element, for direct DOM access — mirrors `<lr-textarea>`'s own `input` getter. */
  get input(): HTMLInputElement | null {
    return this.#inputEl ?? null;
  }

  override click(): void {
    if (!isLiveDisabled(this) && !deferClick(this)) this.#inputEl?.click();
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.#inputEl?.focus(options);
  }

  override blur(): void {
    this.#inputEl?.blur();
  }

  select(): void {
    this.#inputEl?.select();
  }

  /** A detached native input of the current `type` holding the current `value`, for the native
   *  value views. Read from the properties rather than the rendered `<input>`, so a `type` or
   *  `value` written earlier in the same task applies before Lit renders it. `undefined` before the
   *  first render, where the views keep their native `null`/`NaN`. */
  #nativeValueView(): HTMLInputElement | undefined {
    if (!this.#inputEl) return undefined;
    const view = nativeProbe(this.ownerDocument, this.type);
    view.value = this.value;
    return view;
  }

  /** Native date/time value view. Unsupported input types mirror the native getter and return
   * `null`; assignment follows the native input's own conversion and remains event-silent. */
  get valueAsDate(): Date | null {
    return this.#nativeValueView()?.valueAsDate ?? null;
  }

  set valueAsDate(next: Date | null) {
    const view = this.#nativeValueView();
    if (!view) return;
    view.valueAsDate = next;
    this.value = view.value;
  }

  /** A date/time value at local fields (a `time` on today's date), like `lr-date-input`. Silent. */
  get valueAsLocalDate(): Date | null {
    const utc = this.valueAsUTCDate;
    if (!utc) return null;
    const local = new Date();
    if (this.type !== 'time') local.setFullYear(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
    local.setHours(utc.getUTCHours(), utc.getUTCMinutes(), utc.getUTCSeconds(), utc.getUTCMilliseconds());
    return local;
  }

  set valueAsLocalDate(next: Date | null) {
    this.valueAsUTCDate = isDateObject(next)
      ? new Date(next.getTime() - next.getTimezoneOffset() * 60_000)
      : null;
  }

  /** A date/time value at UTC fields, the native `valueAsDate` reading. Silent. */
  get valueAsUTCDate(): Date | null {
    return readTemporalValue(this.ownerDocument, this.type, this.value);
  }

  set valueAsUTCDate(next: Date | null) {
    const text = temporalValueText(this.ownerDocument, this.type, next);
    if (text !== undefined) this.value = text;
  }

  /** Native numeric view (milliseconds for date/time inputs, numeric value for number inputs).
   * Assignment is silent, matching `HTMLInputElement.valueAsNumber`. */
  get valueAsNumber(): number {
    return this.#nativeValueView()?.valueAsNumber ?? Number.NaN;
  }

  set valueAsNumber(next: number) {
    const view = this.#nativeValueView();
    if (!view) return;
    view.valueAsNumber = next;
    this.value = view.value;
  }

  /**
   * Opens the browser's own picker for the current `type` (the time picker, the OS colour/file
   * chooser on the types that have one), delegating to the internal native `<input>`.
   *
   * Deliberately failure-tolerant: the platform method throws for every environmental reason a
   * component can neither detect up front nor usefully report — the call not being driven by user
   * activation (`NotAllowedError`), a cross-origin document (`SecurityError`), a non-mutable
   * control (`InvalidStateError`) — and engines that predate it don't define it at all. A picker
   * that cannot open is a no-op here rather than an exception a consumer must wrap every call in.
   * Also a no-op while disabled or readonly, matching every other editing entry point.
   */
  showPicker(): void {
    const native = this.#inputEl;
    if (!native || isLiveDisabled(this) || this.readonly) return;
    if (typeof native.showPicker !== 'function') return;
    try {
      native.showPicker();
    } catch {
      /* No transient activation, no picker for this type, or a non-mutable control. */
    }
  }

  /**
   * Increments the value by `steps` × the effective `step`, through the native `<input>`'s own
   * `stepUp()` — so `min`/`max` clamping and decimal handling stay the platform's, not a
   * hand-rolled reimplementation. Pending `step`, `min`, `max`, and `value` property changes
   * apply synchronously, without waiting for a render.
   *
   * Silent, like the native method: it updates `value`, the submitted form value, and validity,
   * but emits no `input`/`change`. A stepper *button* is a user edit and emits them itself.
   */
  stepUp(steps: number = 1): void {
    this.#applyStep('up', steps);
  }

  /** Decrementing counterpart of `stepUp()`, with the same signature and the same silence. */
  stepDown(steps: number = 1): void {
    this.#applyStep('down', steps);
  }

  #applyStep(direction: 'up' | 'down', steps: number): void {
    const native = this.constraintControl;
    if (!native || isLiveDisabled(this) || this.readonly) return;
    const count = finiteCount(steps, 1);
    if (count === 0) return;
    // Property writes can precede Lit's render. Native stepping must use those current constraints
    // and the current live value in the same call, including removal of a previous bound.
    writeNativeLimits(native, this);
    native.value = this.value;
    try {
      if (direction === 'up') native.stepUp(count);
      else native.stepDown(count);
    } catch {
      /* The native control throws InvalidStateError for a type with no allowed value step
         (every non-numeric type, and step="any") — nothing to step, so nothing to do. */
      return;
    }
    if (this.value !== native.value) this.value = native.value;
  }

  /** Cursor/selection extent, mirroring `<lr-textarea>`'s identical passthrough. `null` both when
   *  the internal input hasn't rendered yet and whenever the current `type` doesn't support
   *  selection at all (matching the native `<input>`'s own contract — among this component's
   *  types only `text`, `search`, `tel`, `url` and `password` do). */
  declare selectionStart: number | null;

  declare selectionEnd: number | null;

  /** The native `selectionDirection`; `null` before render. */
  declare selectionDirection: LyraSelectionDirection | null;

  /** Passthrough to the native `<input>`'s own `setSelectionRange()`. No-op if the element hasn't
   *  rendered yet, or throws the same native `InvalidStateError` the native `<input>` itself would
   *  for a `type` that doesn't support selection (mirrors `<lr-textarea>`'s `setSelectionRange()`). */
  setSelectionRange(
    selectionStart: number,
    selectionEnd: number,
    selectionDirection: 'forward' | 'backward' | 'none' = 'none',
  ): void {
    this.#inputEl?.setSelectionRange(
      selectionStart,
      selectionEnd,
      selectionDirection,
    );
  }

  /** Passthrough to the native `<input>`'s own `setRangeText()`, mirroring `<lr-textarea>`'s
   *  method of the same name/signature. No-op if the element hasn't rendered yet. */
  setRangeText(
    replacement: string,
    start?: number,
    end?: number,
    selectMode: 'select' | 'start' | 'end' | 'preserve' = 'preserve',
  ): void {
    const input = this.#inputEl;
    if (!input) return;
    setNativeRangeText(input, replacement, start, end, selectMode);
    this.value = this.valueFromNativeText(input.value);
  }

  /** Whether a native input would keep the value and judge only `required`; it strips line breaks. */
  get #isPlainText(): boolean {
    return this.type === 'text' && this.pattern == null && !/[\r\n]/.test(this.value);
  }

  #isUnconstrainedText(native: HTMLInputElement | null): boolean {
    return (
      this.#isPlainText && native === this.#inputEl && native !== null && native.type === 'text'
      && !this.required && this.minlength == null && this.maxlength == null
      && !this.match && !this.effectiveDisabled && !this.readonly && !this.hasExtraValidation
      && this.internals.validity.valid && this.internals.willValidate
    );
  }

  /**
   * Bridges the internal native `<input>`'s own browser-computed constraint validation (format for
   * `type="email"`, range/step for `type="number"`) into this element's `ElementInternals`, instead
   * of hand-rolling a second regex-based check — a real native input of the right `type` already
   * computes `typeMismatch`/`rangeUnderflow`/`rangeOverflow`/`stepMismatch` correctly. A missing required value uses
   * `fieldRequired`. Type, length, range, step and pattern errors identify the failed constraint.
   * Unrecognized input uses `valueInvalid`, and a declarative match failure uses `matchMismatch`.
   *
   * A typed native input (`number`, `email`, …) also runs its own value-sanitization algorithm on
   * assignment, which silently rewrites an unparseable non-empty value to `''` without setting any
   * `ValidityState` flag — left unchecked, `native.validity.valid` would then read `true` (empty is
   * fine when not required) while `this.value`/the bridged form value still held the literal invalid
   * string. Detect that mismatch and report it as `badInput` instead of trusting native blindly.
   *
   * `minlength`/`maxlength` need the same kind of supplement for a different platform rule: the
   * native `tooShort`/`tooLong` flags are raised only for a value the *user* edited, so an
   * over-length value assigned from script would report valid. `lengthViolations()` recomputes
   * both conditions from `value` and they are OR-ed into the native flags (see
   * `internal/length-constraints.ts`). `patternMismatch` needs no such handling — the platform
   * applies `pattern` to script-assigned values too.
   *
   * The declarative `match` constraint (see its own doc comment) is checked last, and only once
   * every other constraint above already reports valid: a confirm field that is merely empty (and
   * `required`) reports `valueMissing`, not a mismatch.
   */
  protected override updateValidity(): void {
    let native = this.constraintControl;
    // Every value write ends here, so a native read or edit later in the same task sees it. A
    // control of the subclass's own holds nothing but the value.
    if (native === this.#inputEl) {
      if (native) this.#nativeText.write(native, this.nativeInputText);
    } else if (native) native.value = this.value;
    if (this.#cleanTextValid && this.#isUnconstrainedText(native) && native!.value === this.value) {
      const blank = this.value === '';
      if (blank !== this.lastBlankState) setCustomState(this.internals, 'blank', (this.lastBlankState = blank));
      return;
    }
    this.#cleanTextValid = false;
    const setValidity = (flags: ValidityStateFlags, message?: () => string): void => {
      this[SET_ANCHORED_VALIDITY](flags, message);
    };
    const checkMatchOrValid = (): void => {
      if (this.#matchMismatches()) {
        setValidity({ customError: true }, () => this.#validationText(this.localize('matchMismatch')));
      } else {
        setValidity({});
      }
    };
    if (isBarredFromValidation(this, this.internals)) {
      setValidity({});
      return;
    }
    // A form can read this field before its first render, when the native control is missing or, in
    // server markup, still has the server's constraints.
    if (!this.hasUpdated) native = isServer || this.#isPlainText ? null : this.constraintProbe;
    if (native) {
      if (native.disabled !== this.effectiveDisabled) native.disabled = this.effectiveDisabled;
      if (native.readOnly !== this.readonly) native.readOnly = this.readonly;
      if (native.required !== this.required) native.required = this.required;
      if (native.value !== this.value) {
        // Text the host has not seen stays in the field; a copy judges the host value instead.
        native = native.cloneNode(false) as HTMLInputElement;
        native.value = this.value;
      }
    }
    const sanitizedAway = this.value !== '' && native?.value === '';
    const missing = this.required && this.value === '';
    const v: Partial<ValidityState> = native?.validity ?? { valid: !missing, valueMissing: missing };
    const own = LENGTH_CONSTRAINED_TYPES.includes(this.type)
      ? lengthViolations(this.value, this.minlength, this.maxlength)
      : { tooShort: false, tooLong: false };
    const tooShort = v.tooShort || own.tooShort;
    const tooLong = v.tooLong || own.tooLong;
    if (v.valid && !tooShort && !tooLong) {
      if (sanitizedAway) setValidity({ badInput: true }, () => this.#validationText());
      else {
        checkMatchOrValid();
        this.#cleanTextValid = this.#isUnconstrainedText(native);
      }
      return;
    }
    const flags = {
      valueMissing: v.valueMissing,
      typeMismatch: v.typeMismatch,
      rangeUnderflow: v.rangeUnderflow,
      rangeOverflow: v.rangeOverflow,
      stepMismatch: v.stepMismatch,
      tooShort,
      tooLong,
      patternMismatch: v.patternMismatch,
      badInput: v.badInput,
    };
    setValidity(flags, () => this.#validationText(this.#constraintMessage(native, flags)));
  }

  /** ElementInternals requires a nonempty message for any failing flag. A blank override
   * must not suppress a usable registered fallback when a custom error is cleared. */
  #validationText(specific?: string): string {
    if (specific?.trim()) return specific;
    const fallback = this.localize('valueInvalid');
    if (fallback.trim()) return fallback;
    const registered = resolveLyraStringWithLocale(
      () => this.renderMessageLocale, 'valueInvalid', undefined, undefined, undefined, LyraInputShared.defaultStrings
    );
    if (registered.trim()) return registered;
    return LYRA_DEFAULT_valueInvalid as string;
  }

  /** Resolve again on locale changes, using the same flag snapshot as ElementInternals. */
  #constraintMessage(native: HTMLInputElement | null, flags: ValidityStateFlags): string {
    if (flags.valueMissing) return this.localize('fieldRequired');
    if (flags.typeMismatch && native) {
      if (native.type === 'email') return this.localize('inputEmailMismatch');
      if (native.type === 'url') return this.localize('inputUrlMismatch');
    }
    if (flags.tooShort) {
      const min = normalizeLengthLimit(this.minlength);
      if (min !== undefined) {
        return this.localize('inputTooShort', undefined, {
          min: this.formatLocaleNumber(min),
          pluralCount: min,
        });
      }
    }
    if (flags.tooLong) {
      const max = normalizeLengthLimit(this.maxlength);
      if (max !== undefined) {
        return this.localize('inputTooLong', undefined, {
          max: this.formatLocaleNumber(max),
          pluralCount: max,
        });
      }
    }
    if (!native) return '';
    const fmt = (val: string): string => formatNativeBound(this.ownerDocument, this.effectiveLocale, native.type, val);
    if (native.type === 'time' && flags.rangeUnderflow && flags.rangeOverflow) {
      return this.localize('timeInputRangeMessage', undefined, { min: fmt(native.min), max: fmt(native.max) });
    }
    if (flags.rangeUnderflow) return this.localize('inputMinimum', undefined, { min: fmt(native.min) });
    if (flags.rangeOverflow) return this.localize('inputMaximum', undefined, { max: fmt(native.max) });
    if (flags.stepMismatch) {
      return this.localize('inputStepMismatch', undefined, { step: formatNativeStep(this.ownerDocument, this.effectiveLocale, native) });
    }
    if (flags.patternMismatch) {
      const title = native.title.trim();
      return title ? this.localize('inputPatternHint', undefined, { title }) : this.localize('inputPatternMismatch');
    }
    return '';
  }

  /** Whether `match` is set, currently resolves to a live element, and that element's own value
   *  differs from this one's -- see `match`'s doc comment for the full contract. A dangling or
   *  unresolvable reference (including one pointed at an element with no comparable string
   *  `.value`) never mismatches: an inert constraint, not a permanent block on submission. */
  #matchMismatches(): boolean {
    if (!this.match) return false;
    this.#ensureMatchController();
    const targetValue = this.#matchController?.targetValue ?? null;
    return targetValue !== null && targetValue !== this.value;
  }

  /** @internal Republishes `:state(blank)` and the invalid presentation after every validity sync,
   *  so a change from any path (a reset, a matched field's edit, a constraint reaching the native
   *  input on a render) shows without waiting for an unrelated render. */
  protected override publishCustomStates(): void {
    super.publishCustomStates();
    const blank = this.value === '';
    this.lastBlankState = blank;
    setCustomState(this.internals, 'blank', blank);
    this.syncInvalidPresentation();
  }

  /** Host `data-invalid`, wrapper `data-user-invalid`, and native `aria-invalid`, memoized so
   *  unchanged states skip redundant DOM attribute writes. */
  private syncInvalidPresentation(): void {
    if (!this.hasUpdated) return;
    const currentlyInvalid = !this.internals.validity.valid && !isBarredFromValidation(this, this.internals);
    const invalid = currentlyInvalid && this.touched;
    if (invalid !== this.#lastDataInvalid) this.toggleAttribute('data-invalid', (this.#lastDataInvalid = invalid));
    const userInvalid = currentlyInvalid && this.hasInteracted;
    if (userInvalid !== this.#lastUserInvalid) {
      this.#lastUserInvalid = userInvalid;
      this.renderRoot.querySelector<HTMLElement>('[part~="input-wrapper"]')?.toggleAttribute('data-user-invalid', userInvalid);
    }
    const aria = invalid || this.#renderedSupportingError ? 'true' : 'false';
    if (this.#inputEl && this.#inputEl.getAttribute('aria-invalid') !== aria) this.#inputEl.setAttribute('aria-invalid', aria);
  }

  /** @internal */
  protected get rendersValueInTemplate(): boolean { return false; }
  /** @internal */
  protected get hasExtraValidation(): boolean { return false; }

  get #canClear(): boolean {
    return this.withClear && (this.type === 'text' || this.type === 'search') && this.value !== '';
  }

  protected override shouldUpdate(changed: PropertyValues): boolean {
    const proceed = super.shouldUpdate(changed);
    if (!proceed) return false;
    if (
      !this.hasUpdated || changed.size !== 1 || !changed.has('value') || this.rendersValueInTemplate
      || this.firstChild !== this.#lastFirstChild || this.lastChild !== this.#lastLastChild
    ) return true;
    const input = this.#inputEl;
    const text = this.nativeInputText;
    const bits = (text ? 1 : 0) | (this.#canClear ? 2 : 0) | (this.internals.validity.valid ? 4 : 0) | (this.effectiveDisabled ? 8 : 0);
    return (
      bits !== this.#lastRenderBits || !input || input.value !== text || input.id !== this.#inputId
      || this.#hostDescription.missing
    );
  }

  protected override updated(changed: PropertyValues): void {
    this.#nativeText.rendered(this.#inputEl, this.nativeInputText);
    // Hydration keeps the server's attributes, also where a limit changed since.
    if (this.hydratingServerShadow && this.#inputEl) {
      writeNativeLimits(this.#inputEl, this, this.nativeInputType);
      writeNativeLimit(this.#inputEl, 'minlength', normalizeLengthLimit(this.minlength));
      writeNativeLimit(this.#inputEl, 'maxlength', this.nativeMaxLength);
      writeNativeLimit(this.#inputEl, 'title', this.title || undefined);
    }
    super.updated(changed);
    if (changed.has('match') && this.match) this.#ensureMatchController();
    if (changed.has('debounce') && !this.#effectiveDebounceMs) this.#settledDebounce?.cancel();
    // A constraint that tightens without a value write reaches the native input only on this render,
    // so validity is recomputed after it. `match` is listed so that a new target is checked at once.
    if (changed.has('title') || changed.has('match') || hasValidityRecheckChange(changed)) {
      this.#cleanTextValid = false;
      this.updateValidity();
    }
    this.#hostDescription.sync();
    this.syncInvalidPresentation();
  }

  /** Whether `debounce` is a real, positive delay -- mirrors `<lr-filter-bar>`'s own predicate for
   *  the same shape. Omitted, `0`, or non-finite means no debounce (per-keystroke behavior); `finiteDuration()` also caps it at the platform's own timer ceiling. */
  get #effectiveDebounceMs(): number {
    return finiteDuration(this.debounce ?? 0, 0);
  }

  /** Feeds one user edit into the `debounce`d `lr-input-settled`, or drops a stale pending one
   *  while no debounce is set. */
  #feedSettledDebounce(value: string): void {
    const delay = this.#effectiveDebounceMs;
    if (delay > 0) {
      const controller = (this.#settledDebounce ??= new DebounceController<string>(
        0,
        (settled) => {
          // An update that switches the debounce off can still wait for other code.
          if (this.#effectiveDebounceMs) this.emit('lr-input-settled', { value: settled });
        },
        () => this.ownerDocument.defaultView,
      ));
      controller.delayMs = delay;
      controller.push(value);
    } else {
      this.#settledDebounce?.cancel();
    }
  }

  #editableInput(event: Event): HTMLInputElement | undefined {
    const input = this.#inputEl;
    if (!input) return undefined;
    if (isLiveDisabled(this) || this.readonly) {
      event.stopPropagation();
      if (input.value !== this.nativeInputText) input.value = this.nativeInputText;
      return undefined;
    }
    return input;
  }

  private onInput = (event: InputEvent): void => {
    const input = this.#editableInput(event);
    if (!input) return;
    if (this.rewritesNativeText) {
      // Rewriting the text mid-composition breaks the IME; `compositionend` commits it.
      if (event.isComposing) {
        this.#compositionPending = true;
        relayNativeEvent(this, event);
        return;
      }
      const committed = this.#compositionCommitted && input.value === this.nativeInputText;
      this.#compositionPending = false;
      this.#compositionCommitted = false;
      if (committed) {
        relayNativeEvent(this, event);
        return;
      }
    }
    this.#commitNativeEdit(input, event);
  };

  #onCompositionEnd = (event: CompositionEvent): void => {
    if (!this.#compositionPending) return;
    this.#compositionPending = false;
    const input = this.#editableInput(event);
    if (!input) return;
    this.#commitNativeEdit(input);
    this.#compositionCommitted = true;
  };

  /** The text and value the last edit of a formatted field ended with. */
  #parsedEdit?: { readonly text: string; readonly value: string };

  #commitNativeEdit(input: HTMLInputElement, event?: InputEvent): void {
    const generation = ++this.#inputGeneration;
    const text = input.value;
    let caret: number | null = null;
    try {
      caret = input.selectionStart;
    } catch {
      caret = null;
    }
    this.#nativeEdit = true;
    this.#handledNativeValue = undefined;
    this.writeUserEdit(() => { this.value = this.valueFromNativeText(text); });
    this.afterNativeInput(text, caret);
    const value = this.value;
    this.#parsedEdit = this.rewritesNativeText ? { text: input.value, value } : undefined;
    if (event) relayNativeEvent(this, event);
    this.emit('lr-input', { value });
    if (generation !== this.#inputGeneration) return;
    this.#feedSettledDebounce(value);
  }

  protected changeDetail(value: string): { value: string } {
    return { value };
  }

  private onChange = (event: Event): void => {
    const input = this.#editableInput(event);
    if (!input) return;
    // Flush BEFORE reassigning `value`: the native input already carries the same string `onInput`
    // last pushed, so this settles that pending value first and the reassignment right after finds
    // nothing left pending to cancel.
    const text = input.value;
    const generation = this.#inputGeneration;
    this.#settledDebounce?.flush();
    // An `lr-input-settled` listener that replaced the value or barred the field ended this edit.
    if (generation !== this.#inputGeneration || !this.#editableInput(event)) {
      event.stopPropagation();
      return;
    }
    if (this.#handledNativeValue === text) {
      this.#handledNativeValue = undefined;
      event.stopPropagation();
      return;
    }
    const parsed = this.#parsedEdit;
    this.#parsedEdit = undefined;
    // Without the formatting code the field shows the value itself, which must not be parsed again.
    const value = parsed?.text === text && parsed.value === this.value ? parsed.value : this.valueFromNativeText(text);
    const checkpoint = this.writeUserEdit(() => { this.value = value; });
    this.commitUserEdit(this.value, checkpoint, event);
  };

  #onFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  #onBlur = (event: FocusEvent): void => {
    // Disabling the control blurs its focused field: a platform reaction, not a user interaction. It
    // can land inside the property write itself, where `effectiveDisabled` already reads true. An
    // ancestor `<fieldset disabled>` blurs before `formDisabledCallback()`, hence the live check.
    const disabled = isLiveDisabled(this);
    if (!disabled) this.touched = true;
    // Insurance alongside the `change` flush above: a test harness (or an engine) that blurs
    // without first dispatching a native `change` must still flush the last-typed value.
    this.#settledDebounce?.flush();
    if (!disabled && !this.readonly && this.#nativeEdit && this.#editCheckpoint) {
      this.commitUserEdit(this.value, this.#editCheckpoint);
    }
    relayNativeEvent(this, event);
  };

  /**
   * Implicit form submission, through the shared `internal/submit-on-enter.ts` gate every other
   * text-bearing control in the library now routes through — so the modifier/IME/veto rules and
   * the submitter resolution (including an `<lr-button type="submit">`, which `requestSubmit()`
   * refuses as a submitter) are one implementation rather than one per component.
   */
  #onKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) this.#settledDebounce?.flush();
    if (isImplicitSubmission(event) && this.#nativeEdit && this.#editCheckpoint) {
      const accepted = this.commitUserEdit(this.value, this.#editCheckpoint);
      // The native `change` this Enter still fires must carry the text recorded as handled.
      this.markNativeTextCommitted();
      if (!accepted) { event.preventDefault(); return; }
    }
    submitOnEnter(this, event);
  };

  private onClear = (): void => {
    if (isLiveDisabled(this) || this.readonly || this.value === '') return;
    const retainsFocus = captureFocusContinuity(this);
    const checkpoint = this.#editCheckpoint ?? this.captureLiveValueCheckpoint();
    const wasConnected = this.isConnected;
    const initialDocument = this.ownerDocument;
    const mark = this.#valueWriteGuard.open();
    const request = this.emit('lr-change-request', { value: '', previousValue: checkpoint.value }, { cancelable: true });
    if (
      request.defaultPrevented ||
      this.#valueWriteGuard.touchedSince(mark) ||
      this.isConnected !== wasConnected ||
      this.ownerDocument !== initialDocument ||
      isLiveDisabled(this) ||
      this.readonly
    ) {
      return;
    }
    this.#settledDebounce?.cancel();
    this.writeUserEdit(() => { this.value = ''; });
    this.clearEditCheckpoint();
    if (this.#inputEl) this.#inputEl.value = '';
    const value = this.value;
    const detail = this.changeDetail(value);
    dispatchNativeInputEvent(this, { inputType: 'deleteContentBackward' });
    this.emit('lr-input', { value });
    if (this.isConnected !== wasConnected || this.ownerDocument !== initialDocument) return;
    dispatchNativeEvent(this, 'change');
    this.emit('lr-change', detail);
    if (this.isConnected === wasConnected && this.ownerDocument === initialDocument && this.value === '') {
      this.emit('lr-clear');
    }
    // Return focus to the field the user is editing, unless a listener moved it or disabled the field.
    if (retainsFocus() && this.isConnected === wasConnected && this.ownerDocument === initialDocument && !isLiveDisabled(this)) {
      this.#inputEl?.focus();
    }
  };

  /**
   * @internal Announces a discrete user edit (a keypad key, a stepper click, a preset pick) whose
   * value was already written through `writeUserEdit()`: native `input` and `lr-input`, then the
   * `debounce`d `lr-input-settled` is fed the way a keystroke feeds it. Returns `false`, feeding
   * nothing, when a listener replaced `value` during those events; a text edit then leaves the
   * result to that listener, while a stepper or preset gesture still commits its own snapshot.
   */
  protected announceUserEdit(inputType: string, data: string | null = null): boolean {
    const generation = ++this.#inputGeneration;
    const value = this.value;
    dispatchNativeInputEvent(this, { inputType, data });
    this.emit('lr-input', { value });
    if (generation !== this.#inputGeneration) return false;
    this.#feedSettledDebounce(value);
    return true;
  }

  /**
   * @internal Applies one discrete on-screen edit (an `lr-input` keypad key) to the native text:
   * `replacement` takes the place of `start`..`end` and the caret lands after it. Like a stepper
   * click it is a complete user edit — native `input` and `lr-input` (feeding a `debounce`d
   * `lr-input-settled` the way a keystroke does), then the cancelable `lr-change-request` and
   * `change` + `lr-change`. Returns whether the edit was applied.
   */
  protected applyUserTextEdit(replacement: string, start: number, end: number, inputType: string): boolean {
    const input = this.#inputEl;
    if (!input || isLiveDisabled(this) || this.readonly) return false;
    setNativeRangeText(input, replacement, start, end, 'end');
    const text = input.value;
    let caret: number | null = null;
    try {
      caret = input.selectionStart;
    } catch {
      caret = null;
    }
    const checkpoint = this.writeUserEdit(() => { this.value = this.valueFromNativeText(text); });
    this.afterNativeInput(text, caret);
    const value = this.value;
    if (this.announceUserEdit(inputType, replacement === '' ? null : replacement)) this.commitUserEdit(value, checkpoint);
    return true;
  }

  /** @internal Built-in actions rendered right after the native input, ahead of the clear action:
   *  `<lr-input>`'s password reveal button. Renders nothing here. */
  protected renderBuiltInActions(): unknown {
    return nothing;
  }

  /** @internal An on-screen keypad group's accessible name: the field's own name sources in the
   *  order the native input uses them, whitespace-only values skipped, then the localized name. */
  protected get keypadLabel(): string {
    return normalizeLabel(this.accessibleLabel) ?? normalizeLabel(this.label) ?? normalizeLabel(this.placeholder)
      ?? this.localize('inputLabel');
  }

  /**
   * Extension point for a subclass adding its own controls to the end of the control row, between
   * the built-in actions and the `end` adornment slot — `<lr-number-input>`'s
   * stepper pair. Renders nothing here, so `<lr-input>`'s own DOM is unchanged.
   */
  protected renderControls(): unknown {
    return nothing;
  }

  /**
   * Extension point for a subclass adding content after the form-control container (such as an
   * on-screen keypad) without wrapping `render()` in a nested template.
   */
  protected renderAfterControl(): unknown {
    return nothing;
  }

  /** @internal Part tokens for the shared control row; subclasses append their mapped wrapper. */
  protected get inputWrapperParts(): string {
    return 'base form-control-input input-wrapper';
  }

  /** @internal Additional same-root description id provided by a specialized field. */
  protected get additionalDescriptionId(): string {
    return '';
  }

  override render(): TemplateResult {
    const hasError = this.#slotPresence.has('error') || (this.errorText ?? '').length > 0;
    const hasHint = this.#slotPresence.has('hint') || this.#slotPresence.has('help-text')
      || (this.hint ?? '').length > 0 || (this.helpText ?? '').length > 0 || this.withHint;
    this.#renderedSupportingError = hasError;
    const hasNamedLabel = this.#slotPresence.has('label') || Boolean(normalizeLabel(this.label));
    const hasLabel = hasNamedLabel || this.withLabel;
    const accessibleLabel = this.accessibleLabel === '' ? '' : normalizeLabel(this.accessibleLabel);
    const name = accessibleLabel ?? (hasNamedLabel
      ? nothing
      : normalizeLabel(this.placeholder) ?? this.localize('inputLabel'));
    const nativeType = this.nativeInputType;
    const nativeText = this.nativeInputText;
    const canClear = this.#canClear;
    const hasStart = this.#slotPresence.has('start') || this.#slotPresence.has('prefix');
    const hasEnd = this.#slotPresence.has('end') || this.#slotPresence.has('suffix');
    let localDescribedBy = hasError ? 'input-error' : '';
    if (hasHint) localDescribedBy = localDescribedBy ? `${localDescribedBy} input-hint` : 'input-hint';
    const extraDesc = this.additionalDescriptionId;
    if (extraDesc) localDescribedBy = localDescribedBy ? `${localDescribedBy} ${extraDesc}` : extraDesc;
    const hasRequiredDescription = describesRequired(this.required, hasError);
    if (hasRequiredDescription) localDescribedBy = localDescribedBy ? `${localDescribedBy} input-required` : 'input-required';
    const valid = this.internals.validity.valid;
    const currentlyInvalid = !valid && !isBarredFromValidation(this, this.internals);
    const userInvalid = (this.#lastUserInvalid = currentlyInvalid && this.hasInteracted);
    const ariaInvalid = hasError || (currentlyInvalid && this.touched) ? 'true' : 'false';
    const nativeDir = this.inputDir === 'plaintext'
      ? 'auto'
      : this.inputDir
        ?? (this.type === 'number'
          ? 'ltr'
          : AUTO_DIRECTION_TYPES.has(nativeType) && nativeText
            ? 'auto'
            : nothing);
    this.#lastRenderBits = (nativeText ? 1 : 0) | (canClear ? 2 : 0) | (valid ? 4 : 0) | (this.effectiveDisabled ? 8 : 0);
    this.#lastFirstChild = this.firstChild;
    this.#lastLastChild = this.lastChild;
    // Flush between tags: an inherited preserving `white-space` would render the indentation.
    return html`<div part="form-control"
        ><label
          part="form-control-label"
          for=${this.#inputId}
          ?hidden=${!hasLabel}
          ><span part="label">${this.label}<slot name="label"></slot></span
        ></label
        ><div
          part=${this.inputWrapperParts}
          ?data-has-adornment=${hasStart || hasEnd}
          ?data-user-invalid=${userInvalid}
          ><span
            part="start"
            ?hidden=${!hasStart}
            ?data-textless=${hasStart && this.#slotPresence.textless('start') && this.#slotPresence.textless('prefix')}
            ><slot name="start"></slot
            ><slot part="prefix" name="prefix"></slot
          ></span
          ><input
            id=${this.#inputId}
            part="input"
            type=${nativeType}
            dir=${nativeDir}
            data-input-dir=${this.inputDir ?? nothing}
            name=${this.name || nothing}
            placeholder=${this.placeholder}
            title=${this.title || nothing}
            aria-label=${name}
            aria-describedby=${localDescribedBy || nothing}
            aria-required=${this.required ? 'true' : 'false'}
            aria-invalid=${ariaInvalid}
            autocomplete=${this.autocomplete || nothing}
            spellcheck=${this.spellcheck}
            autocapitalize=${this.autocapitalize || nothing}
            autocorrect=${nativeAutocorrectAttribute(this, this.autocorrect)}
            inputmode=${this.inputMode || nothing}
            enterkeyhint=${this.enterKeyHint || nothing}
            min=${this.min ?? nothing}
            max=${this.max ?? nothing}
            step=${this.step ?? nothing}
            minlength=${normalizeLengthLimit(this.minlength) ?? nothing}
            maxlength=${this.nativeMaxLength ?? nothing}
            pattern=${this.pattern ?? nothing}
            .value=${live(nativeText)}
            ?required=${this.required}
            ?disabled=${this.effectiveDisabled}
            ?readonly=${this.readonly}
            ?autofocus=${this.autofocus}
            ?data-without-spin-buttons=${this.hidesSpinButtons}
            @input=${this.onInput}
            @change=${this.onChange}
            @focus=${this.#onFocus}
            @blur=${this.#onBlur}
            @keydown=${this.#onKeyDown}
            @compositionend=${this.#onCompositionEnd}
          />${this.renderBuiltInActions()}${canClear
            ? html`<span class="clear-action"><button
                part="clear-button"
                type="button"
                ?disabled=${this.effectiveDisabled || this.readonly}
                aria-label=${this.localize('clear')}
                @click=${this.onClear}
                ><span aria-hidden="true" inert
                  ><slot name="clear-icon">${closeIcon()}</slot></span
                ></button
              ></span>`
            : nothing}${this.renderControls()}<span
            part="end"
            ?hidden=${!hasEnd}
            ?data-textless=${hasEnd && this.#slotPresence.textless('end') && this.#slotPresence.textless('suffix')}
            ><slot name="end"></slot
            ><slot part="suffix" name="suffix"></slot
          ></span
        ></div
        >${renderFormControlHintError({
          idPrefix: 'input',
          hint: this.hint || this.helpText,
          errorText: this.errorText,
          hasHint,
          hasError,
          helpTextSlot: true,
        })}${hasRequiredDescription
          ? html`<span id="input-required" class="sr-only" data-required-description>${this.localize('fieldRequired')}</span>`
          : nothing}</div
      >${this.renderAfterControl()}`;
  }
}

installNativeInputModeAliases(LyraInputShared.prototype);
