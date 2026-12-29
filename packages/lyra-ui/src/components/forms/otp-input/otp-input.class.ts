import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { setNativeRangeText } from '../../../internal/native-text-control.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { html, nothing, type PropertyValues, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { FormAssociated, isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import { SET_ANCHORED_VALIDITY } from '../../../internal/anchored-validity.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { finiteInteger } from '../../../internal/numbers.js';
import { toAsciiDigits } from '../../../internal/unicode-digits.js';
import { getPlainNumberFormat } from '../../../internal/intl-cache.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { contextualSizes } from '../../../internal/contextual-vocabulary.styles.js';
import { submitFormImplicitly, submitOnEnter } from '../../../internal/submit-on-enter.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraAppearance,
  type LyraLabelDisplay,
  type LyraSize,
  type LyraLabelPlacement,
} from '../../../internal/variants.js';
import type { LyraSelectionDirection } from '../../../internal/shared-unions.js';
import { styles } from './otp-input.styles.js';
import {
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import { declaredDefaultConverter, literalSetConverter, viewAccessors } from '../../../internal/converters.js';
import { observeScrollOverflow, type ScrollOverflowController } from '../../../internal/scroll-overflow.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { scrollOverflowFadeStyles } from '../../../internal/scroll-overflow.styles.js';
import { deferClick } from '../../../internal/deferred-click.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_otpInputIncomplete, LYRA_DEFAULT_otpInputLabel } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

/** Which characters a segment accepts. */
export type OtpInputType = 'numeric' | 'alpha' | 'alphanumeric';
/** Case transform applied as characters are entered. */
export type OtpInputCase = 'preserve' | 'upper' | 'lower';
/** Direction of the native compact-string selection exposed by the host editing facade. */
export type OtpInputSelectionDirection = LyraSelectionDirection;
/** Segment fill treatment, including the OTP-specific joined `contained` treatment. Drops the
 *  shared `LyraAppearance` vocabulary's `accent`/`plain` tiers -- neither has a stylesheet rule
 *  here, same as `<lr-combobox>`. */
export type OtpInputAppearance =
  | Extract<LyraAppearance, 'outlined' | 'filled' | 'filled-outlined'> | 'contained';

/** Unsupported values, including the unimplemented `accent`/`plain` tiers, clamp to the
 *  documented `'outlined'` default. */
const APPEARANCE = literalSetConverter<OtpInputAppearance>(
  ['outlined', 'filled', 'filled-outlined', 'contained'],
  'outlined'
);

const ACCEPTED: Record<OtpInputType, RegExp> = {
  numeric: /[0-9]/,
  alpha: /[a-zA-Z]/,
  alphanumeric: /[a-zA-Z0-9]/,
};

const DEFAULT_LENGTH = 6;
// A guard, not a design limit: `length` reaches a template repeat and a `maxlength`, so an absurd
// value from an attribute would render an absurd number of nodes.
const MAX_LENGTH = 32;
const MAX_FORMAT_SOURCE_LENGTH = 4_096;
const MAX_VALUE_SOURCE_LENGTH = 4_096;

/** One rendered cell: either an entry segment or a literal separator from `format`. */
type Cell = { kind: 'segment' } | { kind: 'separator'; text: string };

const DEFAULT_CELLS_CACHE = new Map<number, readonly Cell[]>();
function defaultSegmentCells(count: number): readonly Cell[] {
  let cached = DEFAULT_CELLS_CACHE.get(count);
  if (!cached) {
    cached = Object.freeze(Array.from({ length: count }, () => Object.freeze({ kind: 'segment' as const })));
    DEFAULT_CELLS_CACHE.set(count, cached);
  }
  return cached;
}

const NOOP_CONTROLLER_METHOD = (): void => {};

const otpOverflowBatchByWindow = new WeakMap<Window, Set<() => void>>();
function scheduleOtpOverflow(host: HTMLElement, task: () => void): (() => void) | undefined {
  const view = host.ownerDocument.defaultView;
  if (!view) return undefined;
  let tasks = otpOverflowBatchByWindow.get(view);
  if (!tasks) {
    tasks = new Set();
    otpOverflowBatchByWindow.set(view, tasks);
    view.requestAnimationFrame(() => {
      const pending = otpOverflowBatchByWindow.get(view)!;
      otpOverflowBatchByWindow.delete(view);
      for (const run of pending) run();
    });
  }
  tasks.add(task);
  return () => {
    otpOverflowBatchByWindow.get(view)?.delete(task);
  };
}

const OTP_OVERFLOW_GEOMETRY_PROPS: ReadonlySet<PropertyKey> = new Set([
  'length',
  'format',
  'size',
  'appearance',
  'labelPlacement',
  'labelDisplay',
  'label',
  'withLabel',
]);

export interface LyraOtpInputEventMap {
  'lr-input': CustomEvent<{ value: string }>;
  'lr-change': CustomEvent<{ value: string }>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-clear': CustomEvent<null>;
  'lr-invalid': CustomEvent<null>;
  'lr-complete': CustomEvent<{ value: string }>;
}

class LyraOtpInputBase extends LyraElement<LyraOtpInputEventMap> {
  static override styles = [LyraElement.styles, contextualSizes, scrollOverflowFadeStyles, styles];
}

/**
 * `<lr-otp-input>` — a form-associated one-time-code field: several character segments that
 * together hold one value.
 *
 * The segments are presentational. A single real `<input>` sits transparently across them and owns
 * focus, selection and the value. It remains the native integration point for SMS autofill
 * (`autocomplete` defaults to `one-time-code`), IME composition and mobile keyboards, and keeps the
 * control to one tab stop rather than one per character. Fixed-cell keyboard and paste handlers map
 * native editing intents into the visual cells without exposing one input per character.
 *
 * Programmatic `value` writes, default propagation, form resets, and browser state restoration all
 * pass through the same sanitizer as typing and remain event-silent. `resetValidity()` clears a
 * consumer-supplied custom error while restoring the current intrinsic constraints.
 *
 * Keyboard editing uses fixed cells: physical Left/Right move to the visually adjacent segment
 * (with the index delta mirrored under RTL), Backspace clears the current cell and moves back,
 * Delete clears it in place, and neither deletion shifts trailing characters. A bare Enter flushes
 * a pending `change` and requests one submission from the owning form through the shared
 * Enter-to-submit gate, so a modifier-held Enter, an Enter that commits an IME candidate, and an
 * Enter a listener above has already vetoed all leave the form alone, and the form's default button
 * reaches the submission as `SubmitEvent.submitter`. A full paste into an empty field fills accepted characters from
 * the first cell in one input operation. The public/submitted string concatenates occupied cells;
 * middle empty cells are a visual editing state and are not encoded in that string. A nonempty
 * native selection maps its compact offsets back to occupied cells for replacement or deletion.
 * The host forwards the native selection getters, setters, and range-editing methods against that
 * same compact string. Range edits pass through the sanitizer, synchronize form value and
 * validity, and remain event-silent like a programmatic `value` write.
 *
 * Component-scoped theme inputs remain undeclared on the host, so values inherited from an
 * ancestor theme wrapper override appearance fallbacks. A value set directly on the OTP input
 * still wins through normal custom-property inheritance.
 *
 * Host aria-describedby targets supplement local error/hint guidance on the native control
 * input. Relationships track missing IDs, target replacement, removal/reinsertion, reconnect,
 * and document adoption.
 * A whitespace-only host name uses the visible label or the localized verification-code name.
 * An empty host name retains the visible label association.
 *
 * @customElement lr-otp-input
 * @slot label - Rich label content, rendered after any `label` text.
 * @slot hint - Rich supporting text, rendered after any `hint` text.
 * @slot error - Rich validation text, rendered after any `errorText`.
 * @event lr-input - Typed value edit notification; detail includes `value`.
 * @event lr-change - Typed value commit notification; detail includes `value`.
 * @event input - The real input changed; relayed as one native `InputEvent` with its editing
 *   payload intact. Intermediate IME composition waits for the final non-composing event.
 * @event change - The value changed and the field settled on blur or Enter; relayed as one native
 *   `Event`.
 * @event focus - Native focus relayed once from the real input.
 * @event blur - Native blur relayed once from the real input.
 * @event lr-clear - `clear()` emptied the value; follows its `input` and `change`.
 * @event lr-invalid - The one-time-code input failed a validity check. Cancelable:
 * `preventDefault()` forwards to the native `invalid` event, suppressing the browser's own
 * validation bubble and the focus/scroll `reportValidity()` would otherwise perform.
 * @event lr-complete - The field transitions from incomplete to every segment filled.
 * `detail: { value }`. Cancelable; preventing it suppresses `autosubmit` for that completion. The
 * autosubmission is deferred one task, so a listener may call `preventDefault()` after an `await`.
 * @cssstate blank - Matches while no characters have been entered.
 * @cssstate --blank - Alias of `blank`.
 * @cssstate --filled - Matches while every segment is filled.
 * @cssstate disabled - Matches while the control is disabled, including through a fieldset.
 * @cssstate readonly - Matches while `readonly` is set.
 * @cssstate required - Matches while `required` is set. Style with `lr-otp-input:state(required)`.
 * @cssstate optional - Matches while `required` is not set — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, including any
 * `setCustomValidity()` error.
 * @cssstate invalid - Matches while it does not — from the very first render, before the user has
 * touched anything.
 * @cssstate user-valid - `valid`, but only after the user has interacted: typing, a blur, or a
 * `reportValidity()` call (which is what a submit attempt runs).
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 * rather than `invalid`: a pristine required field is genuinely invalid, but colouring it red
 * before the user has entered a digit is hostile.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of a taller field.
 * @cssprop [--lr-form-control-touch-font-size-min=16px] - Font-size floor of the editable text
 *   surface under a coarse or hover-less pointer, which stops mobile Safari zooming on focus. `0px`
 *   disables it.
 * @cssprop [--lr-form-control-invalid-border-color] - Shared invalid border color, overridden by a component-specific invalid border.
 * @cssprop [--lr-otp-input-placeholder-color=var(--lr-color-text-quiet)] - Placeholder text color.
 * @csspart base - The outer wrapper; retained alias for `form-control`.
 * @csspart form-control - The outer wrapper; shared form-control alias for `base`.
 * @csspart label - The field label; retained alias for `form-control-label`.
 * @cssprop [--lr-form-control-font-size] - Size-tier font size for the control text.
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
 * @csspart form-control-label - The field label; shared form-control alias for `label`.
 * @csspart field - Retained Lyra alias for the row of segments.
 * @csspart segments - The allocation-bounded, horizontally scrollable row of fixed-size segments;
 *   it carries the shared minimum target floor.
 * @csspart control - The real, visually transparent input.
 * @csspart segment - One character segment. Carries `active`, `masked`, `placeholder-mask` and
 * `invalid` in the part name so a consumer can target any of those states through `::part()`.
 * @csspart separator - Retained Lyra alias for a literal separator emitted by `format`.
 * @csspart segment-literal - A literal separator emitted by `format`.
 * @csspart hint - Supporting text.
 * @csspart error - Validation text.
 * @cssprop [--lr-otp-input-mask-char='•'] - The glyph shown for a masked character, and for every
 * empty segment while `with-mask` is set. Must be a quoted string, because it is used as CSS
 * `content`.
 * @cssprop [--mask-char='•'] - Mapped alias for `--lr-otp-input-mask-char`.
 * @cssprop [--segment-border-radius=var(--lr-form-control-radius,var(--lr-radius))] - Corner radius
 *   of a segment.
 * @cssprop [--segment-gap=var(--lr-space-xs)] - Gap between segments; ignored by `contained`.
 * @cssprop [--segment-size=2.5em] - Exact inline and block size of each non-shrinking segment at
 *   the default size tier.
 * @cssprop [--lr-otp-input-segment-size=var(--lr-theme-otp-input-segment-size,2.5em)] - Internal
 *   role token supplying the standalone segment size when `--segment-size` is unset.
 *   Element-scoped: every `lr-*` host re-declares this token from `--lr-theme-otp-input-segment-size`
 *   in the shared token layer, so an ancestor rule that sets `--lr-otp-input-segment-size` directly
 *   is reset at the first intervening `lr-*` component and never reaches this element. Set it
 *   directly on this element, or set `--lr-theme-otp-input-segment-size` on an ancestor to resize
 *   every OTP input in the subtree at once.
 * @cssprop [--lr-otp-input-segment-border-color=var(--lr-color-border)] - Border color of each
 *   segment.
 * @cssprop [--lr-otp-input-segment-fill=var(--lr-color-surface)] - Background fill of each segment.
 * @cssprop [--lr-otp-input-segment-radius=var(--lr-form-control-radius,var(--lr-radius))] -
 *   Corner radius of each segment.
 * @cssprop [--lr-otp-input-active-border-color=var(--lr-focus-ring-color)] - Active segment border.
 * @cssprop [--lr-otp-input-active-ring-color=var(--lr-focus-ring-color)] - Active segment inset ring.
 * @cssprop [--lr-otp-input-hover-border-color=var(--lr-color-brand)] - Border color of a hovered
 *   segment that is neither active nor invalid.
 * @cssprop [--lr-otp-input-invalid-border-color=var(--lr-form-control-invalid-border-color,var(--lr-color-danger))] -
 *   Segment border while the field is user-invalid.
 * @cssprop [--lr-form-control-required-content=' *'] - The required-field marker rendered after the
 * label. Set it to `''` to suppress the marker, or to any other quoted string (`' (required)'`, a
 * localized word) to replace it. Caller-supplied content, so it is never localized here.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Color of that marker,
 * retunable without touching any other danger-coloured surface.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * marker.
 * @status stable
 * @since 8.0.0
 */
export class LyraOtpInput extends FormAssociated(LyraOtpInputBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    otpInputIncomplete: LYRA_DEFAULT_otpInputIncomplete,
    otpInputLabel: LYRA_DEFAULT_otpInputLabel,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override properties = {
    ...viewAccessors('selectionStart', 'selectionEnd', 'selectionDirection'),
  };

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraOtpInput>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value', 'length', 'format', 'type')];
  }
  /** Visible label text, rendered before any `label`-slot content. */
  @property({ converter: declaredDefaultConverter('') }) label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true, converter: labelDisplayConverter })
  labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, converter: labelPlacementConverter })
  labelPlacement: LyraLabelPlacement = 'top';
  /** Supporting text, rendered before any `hint`-slot content. */
  @property({ converter: declaredDefaultConverter('') }) hint = '';
  /** Validation text, rendered before any `error`-slot content; marks the input invalid. */
  @property({ attribute: 'error-text', converter: declaredDefaultConverter('') }) errorText = '';
  /** SSR slot-presence hint for label content that cannot be inspected before hydration. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** SSR slot-presence hint for hint content that cannot be inspected before hydration. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  /**
   * Visual fill treatment for each segment, or a single joined `contained` field. Does not
   * implement the shared vocabulary's `accent`/`plain` tiers (unlike `<lr-select>`); an
   * unsupported value, including a raw attribute/property write outside this type, clamps to the
   * `'outlined'` default rather than silently rendering unstyled.
   * @default 'outlined'
   */
  @property({ reflect: true, converter: APPEARANCE })
  appearance: OtpInputAppearance = 'outlined';
  /** Automatically focus the real input after the first client render. */
  @property({ type: Boolean }) override autofocus = false;
  /** Submit the owning form after an un-canceled `lr-complete`, one task later so an asynchronous
   *  listener can still veto it. Replacing or restoring the code before that task runs cancels
   *  the stale submission. Follows Enter-to-submit's implicit-submission rules. */
  @property({ type: Boolean, reflect: true }) autosubmit = false;
  /** Segment size on the shared form-control ladder. An unset size inherits its containing context;
   *  standalone rendering falls back to `m`. */
  @property({ reflect: true, useDefault: true, converter: requiredSizeConverter }) size: LyraSize = 'm';
  /** Number of character segments. Ignored when `format` is set. */
  @property({ type: Number, reflect: true,
    converter: declaredDefaultConverter(DEFAULT_LENGTH),
  }) length = DEFAULT_LENGTH;
  /**
   * Segment layout with literal separators — `#` marks a segment, any other character becomes a
   * separator. `format="###-###"` renders two groups of three joined by a dash. Overrides `length`
   * when its bounded parsed prefix contains at least one `#`; a literal-only parsed prefix falls
   * back to `length`. Only the first 4,096 UTF-16 code units are parsed, and no more than 32
   * segments are retained.
   */
  @property({ converter: declaredDefaultConverter('') }) format = '';
  /** Which characters are accepted; also drives the mobile keyboard through `inputmode`. */
  @property({ reflect: true,
    converter: declaredDefaultConverter<OtpInputType>('numeric'),
  }) type: OtpInputType = 'numeric';
  /** Case transform applied as characters are entered. */
  @property({ reflect: true,
    converter: declaredDefaultConverter<OtpInputCase>('preserve'),
  }) case: OtpInputCase = 'preserve';
  /** Show entered characters as the mask glyph instead of their real value. Display-only. */
  @property({ type: Boolean, reflect: true }) mask = false;
  /**
   * Show the mask glyph in empty segments, so the field reads as a fixed-length code before any
   * entry. Independent of `mask`: entered characters stay visible unless `mask` is also set.
   */
  @property({ type: Boolean, reflect: true, attribute: 'with-mask' }) withMask = false;
  /** Display the value without allowing edits. Unlike `disabled`, it still submits and focuses;
   *  intrinsic required/completeness validity is suspended until editing is enabled again. */
  @property({ type: Boolean, reflect: true }) readonly = false;
  /** Native autofill hint. Defaults to the SMS one-time-code value. */
  @property({ reflect: true,
    converter: declaredDefaultConverter('one-time-code'),
  }) autocomplete = 'one-time-code';

  @state() private focused = false;
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }
  /** Intrinsic invalid styling is only shown once the user has actually engaged with the field. */
  @state() private touched = false;

  @query('[part="control"]') private control?: HTMLInputElement;

  private readonly labelId = 'otp-input-label';
  private readonly supportingId = 'otp';
  @state() private activeSegmentIndex = 0;
  private segmentValues: string[] = [];
  /** The latest segment edit or raw `value` assignment before length/format truncation.
   *  `willUpdate()` re-derives the live value from this (not from the already-truncated `value`)
   *  whenever `type`/`case`/`length`/`format` changes, so a `value` assignment that lands in the
   *  same batched update as a widening `length`/`format` (e.g. `el.value = '12345678'; el.length =
   *  8;`, or the same template-binding order) never permanently loses the characters truncated
   *  against the stale, not-yet-updated segment count. */
  private rawValue = '';
  private segmentEditPendingChange = false;
  /** The value a flush already committed with `change`, until the next focus or native change. */
  private changeFlushedValue?: string;
  /** Invalidates a deferred autosubmission whose completion has since been superseded. */
  private autosubmitToken = 0;
  /** The deferred autosubmission, scheduled on the host's current window and dropped on removal. */
  private readonly autosubmitTimer = new OwnedTimeout(this);
  /** The compact caret `setActiveSegment()` last wrote. A keyup that finds the native selection
   *  unchanged must not re-derive the active cell from it: an empty cell has no compact offset of
   *  its own, so that mapping would snap the active cell back to the first empty one. */
  private writtenCaret?: number;
  private parsedFormatSource?: string;
  private parsedFormatCells?: Cell[] | null;
  private readonly scrollOverflow: ScrollOverflowController;
  private scrollOverflowActive = false;
  private cancelOverflowSchedule?: () => void;

  constructor() {
    super();
    // A native submit fires `invalid` without the JS `reportValidity()`; mark the field
    // interacted so its own invalid chrome and `aria-invalid` match `:state(user-invalid)`.
    installInteractionOnInvalid(this, () => { this.touched = true; });
    // Toggles data-scroll-overflow/data-scroll-start/data-scroll-end on the segment row so
    // otp-input.styles.ts's measured edge-fade rule only paints while the row genuinely overflows
    // (an absurd `length`, or a narrow host) -- mirrors `<lr-stepper>`/`<lr-segmented>`. Driven via
    // a manual proxy host + shared per-window rAF batch so unrelated toggles (disabled/readonly/
    // required/autosubmit) and sibling mounts never force synchronous layouts inside `updated()`.
    const overflowHost: ReactiveControllerHost = {
      addController: NOOP_CONTROLLER_METHOD,
      removeController: NOOP_CONTROLLER_METHOD,
      requestUpdate: NOOP_CONTROLLER_METHOD,
      updateComplete: Promise.resolve(true),
    };
    this.scrollOverflow = observeScrollOverflow(overflowHost, () =>
      this.renderRoot.querySelector('[part~="segments"]')
    );
  }

  private readonly flushScrollOverflow = (): void => {
    this.cancelOverflowSchedule = undefined;
    if (!this.isConnected) return;
    this.scrollOverflow.hostUpdated();
    this.scrollOverflowActive = true;
  };

  private scheduleScrollOverflow(): void {
    this.cancelOverflowSchedule?.();
    this.cancelOverflowSchedule = scheduleOtpOverflow(this, this.flushScrollOverflow);
  }

  /** The real native input used for focus, selection, autofill, and IME. */
  get input(): HTMLInputElement | null {
    return this.control ?? null;
  }

  /** Native control passed to constraint-validation UI as its visual anchor. */
  get validationTarget(): HTMLInputElement | null {
    return this.control ?? null;
  }

  /** Live value normalized through the same character/length contract as native editing. At most
   * the first 4,096 UTF-16 code units are inspected, stopping earlier once every segment is full. */
  override get value(): string {
    return super.value;
  }

  override set value(next: string | null) {
    // Controlled inputs may echo the edit while handling lr-input.
    if (next !== super.value) this.autosubmitToken += 1;
    this.rawValue = next == null ? '' : String(next);
    const normalized = this.sanitize(this.rawValue);
    this.packSegmentValues(normalized);
    super.value = normalized;
    // A write that restores the last rendered value (a listener rejecting an edit) is invisible to
    // the template binding, so the native text follows here rather than on the next render.
    if (this.control && this.control.value !== normalized) this.control.value = normalized;
  }

  /** The reset default uses the same sanitizer when it becomes live; changing it also retires a
   *  queued autosubmission, even while a dirty live value prevents immediate propagation. */
  override get defaultValue(): string {
    return super.defaultValue;
  }

  override set defaultValue(next: string) {
    this.autosubmitToken += 1;
    super.defaultValue = next;
  }

  /** Parses a bounded source prefix, at most 32 segments, and coalesces every literal run into one
   * cell, so an adversarial format cannot cause unbounded preprocessing or template output. */
  private get formattedCells(): Cell[] | null {
    const source = typeof this.format === 'string' ? this.format : '';
    if (this.parsedFormatSource === source) return this.parsedFormatCells ?? null;
    this.parsedFormatSource = source;
    if (!source) {
      this.parsedFormatCells = null;
      return null;
    }

    const cells: Cell[] = [];
    let segments = 0;
    let literal = '';
    const flushLiteral = (): void => {
      if (!literal) return;
      cells.push({ kind: 'separator', text: literal });
      literal = '';
    };
    for (const char of source.slice(0, MAX_FORMAT_SOURCE_LENGTH)) {
      if (char !== '#') {
        literal += char;
        continue;
      }
      if (segments >= MAX_LENGTH) break;
      flushLiteral();
      cells.push({ kind: 'segment' });
      segments += 1;
    }
    flushLiteral();
    this.parsedFormatCells = segments > 0 ? cells : null;
    return this.parsedFormatCells;
  }

  /** Segment count actually rendered: a valid `format`'s `#` count, else `length`. */
  private get renderedSegmentCount(): number {
    const formatted = this.formattedCells;
    if (formatted) return formatted.filter((cell) => cell.kind === 'segment').length;
    return Math.min(MAX_LENGTH, Math.max(1, finiteInteger(this.length, DEFAULT_LENGTH)));
  }

  /** Mapped read-only name for the number of segments derived from `format` or `length`. */
  get effectiveLength(): number {
    return this.renderedSegmentCount;
  }

  private get cells(): readonly Cell[] {
    return this.formattedCells ?? defaultSegmentCells(this.renderedSegmentCount);
  }

  /** Scans a bounded source prefix, reads the digits of any script as ASCII digits, drops characters the current `type` rejects, applies `case`,
   * and truncates to the rendered count — the single funnel every live path goes through. */
  private sanitize(raw: unknown): string {
    const accepted = Object.hasOwn(ACCEPTED, this.type) ? ACCEPTED[this.type] : ACCEPTED.numeric;
    const limit = this.renderedSegmentCount;
    const text = raw == null ? '' : String(raw);
    let out = '';
    for (const char of toAsciiDigits(text.slice(0, MAX_VALUE_SOURCE_LENGTH))) {
      if (accepted.test(char)) out += char;
      if (out.length >= limit) break;
    }
    // The declared alpha vocabulary is ASCII. Locale-sensitive Turkish casing would turn i/I into
    // İ/ı, producing characters the same sanitizer says are not accepted.
    if (this.case === 'upper') out = out.toUpperCase();
    else if (this.case === 'lower') out = out.toLowerCase();
    return out.slice(0, limit);
  }

  private packSegmentValues(value: string): void {
    const count = this.renderedSegmentCount;
    this.segmentValues = Array.from({ length: count }, (_, index) => value[index] ?? '');
    this.activeSegmentIndex = Math.min(value.length, count - 1);
    this.writtenCaret = undefined;
  }

  private get filledSegmentCount(): number {
    if (!Array.isArray(this.segmentValues)) return this.value.length;
    return this.segmentValues.reduce((count, value) => count + (value ? 1 : 0), 0);
  }

  private normalizedSegmentValues(values = this.segmentValues): string[] {
    return Array.from({ length: this.renderedSegmentCount }, (_, index) => values[index] ?? '');
  }

  private setActiveSegment(index: number): void {
    const next = Math.min(this.renderedSegmentCount - 1, Math.max(0, index));
    this.activeSegmentIndex = next;
    const caret = this.normalizedSegmentValues().slice(0, next).filter(Boolean).length;
    this.control?.setSelectionRange(caret, caret);
    this.writtenCaret = this.control ? caret : undefined;
    this.revealActiveSegment();
  }

  private revealActiveSegment(): void {
    const index = this.activeSegmentIndex;
    void this.updateComplete.then(() => {
      if (!this.isConnected || this.activeSegmentIndex !== index) return;
      const segment = this.renderRoot.querySelectorAll<HTMLElement>('[part~="segment"]')[index];
      segment?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }

  private submitOwningForm(): void {
    const form = this.getForm();
    if (form) submitFormImplicitly(form);
  }

  /** Both input paths decide whether the edit filled the code before listeners can change its
   *  length or retire the edit by resetting or moving the field. */
  private publishEdit(previousFilled: number, committed: string, inputType: string, data: string | null, event?: Event): void {
    const count = this.renderedSegmentCount;
    const token = this.autosubmitToken;
    const completes = previousFilled < count && this.filledSegmentCount === count;
    if (event?.type === 'input') relayNativeEvent(this, event);
    else dispatchNativeInputEvent(this, { data, inputType });
    this.emit('lr-input', { value: committed });
    if (!completes || token !== this.autosubmitToken || count !== this.renderedSegmentCount ||
        this.filledSegmentCount !== count || this.value !== committed) return;
    const completeEvent = this.emit('lr-complete', { value: committed }, { cancelable: true });
    if (!this.autosubmit || token !== this.autosubmitToken) return;
    // One task later, not synchronously: `lr-complete` is a real veto point, and a listener that
    // decides asynchronously (checking the code before letting the form go) has to be able to call
    // `preventDefault()` after its own `await`. The captured generation/value plus connectivity and
    // completeness re-checks make a code that changed again in that window drop the stale submit.
    this.autosubmitTimer.schedule(0, () => {
      if (token !== this.autosubmitToken || completeEvent.defaultPrevented) return;
      if (!this.isConnected || !this.autosubmit || isLiveDisabled(this) || this.readonly) return;
      if (this.value !== committed || count !== this.renderedSegmentCount || this.filledSegmentCount !== count) return;
      this.submitOwningForm();
    });
  }

  /** Commits a fixed-cell edit and places the active cell before any event is dispatched, so a
   *  listener that rewrites the value or selection keeps the last word. */
  private commitSegmentEdit(values: string[], inputType: string, data: string | null, nextActive: number): void {
    this.autosubmitToken += 1;
    const previousFilled = this.filledSegmentCount;
    this.segmentValues = this.normalizedSegmentValues(values);
    const nextValue = this.segmentValues.join('');
    this.rawValue = nextValue;
    super.value = nextValue;
    if (this.control) this.control.value = nextValue;
    this.setActiveSegment(nextActive);
    this.touched = true;
    this.segmentEditPendingChange = true;
    this.publishEdit(previousFilled, nextValue, inputType, data);
    this.requestUpdate();
  }

  /** Maps the real input's compact-string selection back to the occupied visual cells. Empty
   * fixed cells have no public-string offset, so they are deliberately skipped. */
  private get selectedSegmentRange(): { indices: number[]; first: number;
  } | null {
    const start = this.control?.selectionStart;
    const end = this.control?.selectionEnd;
    if (start === undefined || start === null || end === undefined || end === null || start === end) {
      return null;
    }
    const occupiedIndices = this.normalizedSegmentValues()
      .map((value, index) => (value ? index : -1))
      .filter((index) => index >= 0);
    const indices = occupiedIndices.slice(start, end);
    const first = indices[0];
    return first === undefined ? null : { indices, first };
  }

  /** Maps a compact-string caret offset to the first visual cell at that boundary. */
  private segmentIndexAtCompactOffset(offset: number): number {
    const values = this.normalizedSegmentValues();
    let occupied = 0;
    for (let index = 0; index < values.length; index += 1) {
      if (occupied >= offset) return index;
      if (values[index]) occupied += 1;
    }
    return Math.max(0, values.length - 1);
  }

  /** Follows a native caret move (Home, End, a held Shift selection) on keyup, but leaves the
   *  active cell alone when the caret is still where `setActiveSegment()` put it. */
  private onKeyUp = (): void => {
    const control = this.control;
    if (control && this.writtenCaret !== undefined &&
        control.selectionStart === this.writtenCaret && control.selectionEnd === this.writtenCaret) return;
    this.syncActiveSegmentFromSelection();
  };

  /** Keeps fixed-cell keyboard editing aligned with a public compact-string selection write. Every
   *  caller runs with the text control rendered, and a text input's selection is never null. */
  private syncActiveSegmentFromSelection(): void {
    const control = this.control!;
    this.writtenCaret = undefined;
    const selected = this.selectedSegmentRange;
    this.activeSegmentIndex = selected?.first ?? this.segmentIndexAtCompactOffset(control.selectionStart!);
  }

  /** Start offset of the native compact-string selection, or `null` before first render. */
  get selectionStart(): number | null {
    return this.control?.selectionStart ?? null;
  }

  set selectionStart(value: number | null) {
    if (!this.control) return;
    this.control.selectionStart = value;
    this.syncActiveSegmentFromSelection();
  }

  /** End offset of the native compact-string selection, or `null` before first render. */
  get selectionEnd(): number | null {
    return this.control?.selectionEnd ?? null;
  }

  set selectionEnd(value: number | null) {
    if (!this.control) return;
    this.control.selectionEnd = value;
    this.syncActiveSegmentFromSelection();
  }

  /** Direction of the native compact-string selection, or `null` before first render. */
  get selectionDirection(): OtpInputSelectionDirection | null {
    return this.control?.selectionDirection ?? null;
  }

  set selectionDirection(value: OtpInputSelectionDirection | null) {
    if (this.control) this.control.selectionDirection = value;
  }

  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.control?.focus(options);
  }
  override blur(): void {
    this.control?.blur();
  }
  override click(): void {
    if (!isLiveDisabled(this) && !deferClick(this, this, true)) this.control?.click();
  }
  /** Selects the whole compact code. Fixed-cell typing or deletion honors the selected range. */
  select(): void {
    this.control?.select();
  }
  /** Sets the selection on the compact code and maps its start back to the visual fixed cells. */
  setSelectionRange(start: number | null, end: number | null, direction?: OtpInputSelectionDirection): void {
    if (!this.control) return;
    this.control.setSelectionRange(start, end, direction);
    this.syncActiveSegmentFromSelection();
  }

  setRangeText(replacement: string): void;
  setRangeText(replacement: string, start: number, end: number, selectMode?: SelectionMode): void;
  /**
   * Applies a silent native range edit to the compact code, then normalizes the result through the
   * same sanitizer as typing and synchronizes visual cells, form value, and validity. Both the
   * existing native value and replacement are bounded before reaching the native editing method.
   */
  setRangeText(replacement: string, start?: number, end?: number, selectMode?: SelectionMode): void {
    const control = this.control;
    if (!control) return;
    // The control is a text input, whose selection offsets and direction are never null.
    const selectionPrefixLength = (value: string, offset: number | null): number => {
      const boundedOffset = Math.min(MAX_VALUE_SOURCE_LENGTH, Math.max(0, offset!));
      return this.sanitize(value.slice(0, boundedOffset)).length;
    };

    const currentRaw = control.value;
    const currentSelectionStart = selectionPrefixLength(currentRaw, control.selectionStart);
    const currentSelectionEnd = selectionPrefixLength(currentRaw, control.selectionEnd);
    const currentSelectionDirection = control.selectionDirection!;
    const boundedCurrent = this.sanitize(currentRaw);
    if (currentRaw !== boundedCurrent) {
      control.value = boundedCurrent;
      control.setSelectionRange(currentSelectionStart, currentSelectionEnd, currentSelectionDirection);
    }

    const boundedReplacement = this.sanitize(replacement);
    setNativeRangeText(control, boundedReplacement, start, end, selectMode);

    const raw = control.value;
    const selectionStart = selectionPrefixLength(raw, control.selectionStart);
    const selectionEnd = selectionPrefixLength(raw, control.selectionEnd);
    const selectionDirection = control.selectionDirection!;
    const normalized = this.sanitize(raw);

    this.value = normalized;
    control.value = normalized;
    control.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    this.syncActiveSegmentFromSelection();
  }
  /** Clear the code (`input`, `change`, `lr-clear`); inert while blank, disabled or readonly. */
  clear(): void {
    if (!this.value || isLiveDisabled(this) || this.readonly) return;
    this.segmentEditPendingChange = false;
    this.value = '';
    if (this.control) this.control.value = '';
    dispatchNativeInputEvent(this, { inputType: 'deleteContentBackward' });
    this.emit('lr-input', { value: '' });
    emitValueEvents(this, 'change', { value: '' }, (detail) => this.emit('lr-change', detail));
    this.emit('lr-clear');
  }

  override formResetCallback(): void {
    this.autosubmitToken += 1;
    this.touched = false;
    super.formResetCallback();
    this.segmentEditPendingChange = false;
  }

  override formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    this.autosubmitToken += 1;
    this.segmentEditPendingChange = false;
    super.formStateRestoreCallback(state, reason);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.scheduleScrollOverflow();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.cancelOverflowSchedule?.();
    this.cancelOverflowSchedule = undefined;
    if (this.scrollOverflowActive) {
      this.scrollOverflow.hostDisconnected();
      this.scrollOverflowActive = false;
    }
    this.autosubmitToken += 1;
    this.autosubmitTimer.cancel();
    this.retireTransientInteraction();
  }

  /** Not every engine blurs a removed focused control, so focus and an uncommitted edit are
   *  forgotten here: a reconnected control must neither paint an active cell nor commit a stale
   *  `change` on its next blur. */
  private retireTransientInteraction(): void {
    this.focused = false;
    this.segmentEditPendingChange = false;
    this.changeFlushedValue = undefined;
  }

  override reportValidity(): boolean {
    // A barred control is not validated, so reporting it is not interaction either.
    if (!isBarredFromValidation(this, this.internals)) this.touched = true;
    return super.reportValidity();
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    // Run after Lit has fully closed the first update. Focusing synchronously here relays the
    // native focus event and changes `focused`, which Lit correctly diagnoses as an update that
    // was scheduled from inside the update it just completed.
    if (this.autofocus) this.scheduleAfterUpdate(() => this.focus(), 'otp-autofocus');

  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.cancelOverflowSchedule?.();
    this.cancelOverflowSchedule = undefined;
    this.autosubmitToken += 1;
    this.autosubmitTimer.cancel();
    this.retireTransientInteraction();
    this.hostDescription.adopted();
    if (this.isConnected && this.hasUpdated) this.scheduleScrollOverflow();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const nextInvalid = !isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid;
    if (this.hasAttribute('data-invalid') !== nextInvalid) {
      this.toggleAttribute('data-invalid', nextInvalid);
    }
    if (!this.scrollOverflowActive || [...changed.keys()].some((key) => OTP_OVERFLOW_GEOMETRY_PROPS.has(key))) {
      this.scheduleScrollOverflow();
    }
  }

  private readonly hostDescription = new HostDescriptionController(this, () => this.control ?? null);

  override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // A narrower `type`/`case`/`length` must not leave a stale value that the same input could no
    // longer produce.
    if (changed.has('type') || changed.has('case') || changed.has('length') || changed.has('format')) {
      // Re-derive from the latest edit or raw assignment, since the setter may already
      // have truncated it against the stale segment count from before this same update batch.
      const next = this.sanitize(this.rawValue);
      if (next !== this.value) {
        // Re-sanitizing is not a value write: a pristine control keeps following its default.
        const { dirty } = this.captureLiveValueCheckpoint();
        this.value = next;
        this.restoreLiveValueCheckpoint({ value: this.value, dirty });
      } else this.packSegmentValues(next);
    }
    if (
      changed.has('value') ||
      changed.has('required') ||
      changed.has('readonly') ||
      changed.has('length') ||
      changed.has('format')
    ) {
      this.updateValidity();
    }
    this.syncOtpStates();
  }

  private syncOtpStates(): void {
    setCustomState(this.internals, 'blank', this.value.length === 0);
    setCustomState(this.internals, '--blank', this.value.length === 0);
    setCustomState(this.internals, '--filled', this.filledSegmentCount === this.renderedSegmentCount);
    setCustomState(this.internals, 'disabled', this.effectiveDisabled);
    setCustomState(this.internals, 'readonly', this.readonly);
  }

  /**
   * Recomputes the OTP-specific constraints. Barred controls short-circuit first, through the same
   * `isBarredFromValidation()` predicate the base mixin uses.
   */
  protected override updateValidity(): void {
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    const total = this.renderedSegmentCount;
    const filled = this.filledSegmentCount;
    const complete = filled === total;
    if (this.required && filled === 0) {
      this[SET_ANCHORED_VALIDITY]({ valueMissing: true }, () => this.localize('fieldRequired'));
      return;
    }
    if (filled > 0 && !complete) {
      this[SET_ANCHORED_VALIDITY]({ tooShort: true }, () =>
        this.localize('otpInputIncomplete', undefined, { total: getPlainNumberFormat(this.effectiveLocale).format(total) }));
      return;
    }
    this[SET_ANCHORED_VALIDITY]({});
  }

  /** Text of a running composition; `compositionend` commits it when no plain `input` follows. */
  private compositionPending = false;

  private onCompositionEnd = (event: CompositionEvent): void => {
    if (this.compositionPending) this.onInput(event);
  };

  private onInput = (event: Event): void => {
    this.compositionPending = (event as Event & { isComposing?: unknown }).isComposing === true;
    if (this.compositionPending) {
      event.stopPropagation();
      return;
    }
    // The native control turns disabled/readonly only on the next render; refuse the edit until then.
    if (isLiveDisabled(this) || this.readonly || !this.isConnected) {
      event.stopImmediatePropagation();
      if (this.control && this.control.value !== this.value) this.control.value = this.value;
      return;
    }
    const raw = (event.target as HTMLInputElement).value;
    const next = this.sanitize(raw);
    const previousFilled = this.filledSegmentCount;
    const packed = Array.from({ length: this.renderedSegmentCount }, (_, index) => next[index] ?? '');
    const layoutChanged = packed.some((value, index) => value !== this.segmentValues[index]);
    // Keep the real input in step even when sanitizing rejected characters, or the caret walks
    // past text that was never accepted.
    if (this.control && this.control.value !== next) this.control.value = next;
    if (next === this.value && !layoutChanged) {
      event.stopImmediatePropagation();
      return;
    }
    this.touched = true;
    this.value = next;
    // Sanitizing rewrites the native value, which can suppress the platform's own `change`, so the
    // edit is committed by Enter or blur like a fixed-cell edit.
    this.segmentEditPendingChange = true;
    this.revealActiveSegment();
    this.publishEdit(previousFilled, next, 'insertCompositionText', next, event);
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || shouldIgnoreNavigationKey(event)) return;
    // Shift+Arrow extends the native selection, which keyup maps back onto the cells.
    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !event.shiftKey) {
      event.preventDefault();
      const physical = event.key === 'ArrowRight' ? 1 : -1;
      const delta = this.effectiveDirection === 'rtl' ? -physical : physical;
      this.setActiveSegment(this.activeSegmentIndex + delta);
      return;
    }
    // Implicit form submission, through the shared `internal/submit-on-enter.ts` gate every other
    // text-bearing control routes through — so the modifier, IME-composition and already-vetoed
    // rules, and the submitter resolution, are one implementation rather than one per component.
    // The keystroke is deliberately not cancelled: the internal input has no form owner, so there
    // is no default action to cancel, and cancelling would suppress unrelated handlers downstream.
    if (event.key === 'Enter') {
      // `change` is normally deferred to blur, but an Enter that submits is a commit — the pending
      // change is flushed before the form reads the value, not after the submission or never.
      if (!this.readonly) submitOnEnter(this, event, { beforeSubmit: () => this.flushPendingChange() });
      return;
    }
    if (this.readonly) return;
    const selection = this.selectedSegmentRange;
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      const values = this.normalizedSegmentValues();
      const inputType = event.key === 'Backspace' ? 'deleteContentBackward' : 'deleteContentForward';
      if (selection) {
        for (const index of selection.indices) values[index] = '';
        this.commitSegmentEdit(values, inputType, null, selection.first);
        return;
      }
      const changed = Boolean(values[this.activeSegmentIndex]);
      values[this.activeSegmentIndex] = '';
      const nextActive = event.key === 'Backspace' ? this.activeSegmentIndex - 1 : this.activeSegmentIndex;
      if (changed) this.commitSegmentEdit(values, inputType, null, nextActive);
      else if (event.key === 'Backspace') this.setActiveSegment(nextActive);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || !/^.$/su.test(event.key)) return;
    event.preventDefault();
    const accepted = this.sanitize(event.key).slice(0, 1);
    if (!accepted) return;
    const values = this.normalizedSegmentValues();
    const targetIndex = selection?.first ?? this.activeSegmentIndex;
    if (selection) {
      for (const index of selection.indices) values[index] = '';
    }
    values[targetIndex] = accepted;
    this.commitSegmentEdit(values, 'insertText', accepted, targetIndex + 1);
  };

  private onPaste = (event: ClipboardEvent): void => {
    if (event.defaultPrevented || isLiveDisabled(this) || this.readonly) return;
    const pasted = this.sanitize(event.clipboardData?.getData('text') ?? '');
    event.preventDefault();
    if (!pasted) return;
    const values = Array.from({ length: this.renderedSegmentCount }, (_, index) => pasted[index] ?? '');
    const nextActive = Math.min(pasted.length, this.renderedSegmentCount - 1);
    // Pasting the code already entered changes nothing, so it emits nothing.
    const current = this.normalizedSegmentValues();
    if (values.every((value, index) => value === current[index])) {
      this.setActiveSegment(nextActive);
      return;
    }
    this.commitSegmentEdit(values, 'insertFromPaste', pasted, nextActive);
  };

  private onChange = (event: Event): void => {
    if (isLiveDisabled(this) || this.readonly || !this.isConnected) {
      event.stopPropagation();
      return;
    }
    // An Enter submission already committed this value; the platform's later blur-time `change`
    // for the same edit is not a second commit.
    if (!this.segmentEditPendingChange && this.changeFlushedValue === this.value) {
      this.changeFlushedValue = undefined;
      event.stopPropagation();
      return;
    }
    this.segmentEditPendingChange = false;
    this.changeFlushedValue = undefined;
    const value = this.value;
    relayNativeEvent(this, event);
    this.emit('lr-change', { value });
  };

  private flushPendingChange(): void {
    if (!this.segmentEditPendingChange) return;
    this.segmentEditPendingChange = false;
    const value = this.value;
    this.changeFlushedValue = value;
    emitValueEvents(this, 'change', { value }, (detail) => this.emit('lr-change', detail));
  }

  private onFocus = (event: FocusEvent): void => {
    // A same-task fieldset cascade leaves the native control focusable until the next render.
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    this.focused = true;
    this.changeFlushedValue = undefined;
    relayNativeEvent(this, event);
  };
  private onBlur = (event: FocusEvent): void => {
    this.focused = false;
    // Disabling a focused native control blurs it as plain platform
    // behaviour (nothing custom-element-specific) — that forced blur is not a real user
    // interaction and must not flip `touched`, which could reenter an in-flight Lit update. The live
    // check also covers a fieldset cascade that blurs before formDisabledCallback() runs.
    if (isLiveDisabled(this)) {
      // Nor is it a commit: the abandoned edit emits no `change`, now or on a later blur.
      this.segmentEditPendingChange = false;
    } else {
      this.touched = true;
      this.flushPendingChange();
    }
    relayNativeEvent(this, event);
  };

  private renderSegment(index: number, invalid: boolean): TemplateResult {
    const char = this.segmentValues[index] ?? '';
    const filled = char !== '';
    const active = this.focused && !this.effectiveDisabled && index === this.activeSegmentIndex;
    const masked = filled && this.mask;
    const placeholderMask = !filled && this.withMask;
    const parts = ['segment'];
    if (active) parts.push('active');
    if (masked) parts.push('masked');
    if (placeholderMask) parts.push('placeholder-mask');
    if (invalid) parts.push('invalid');
    // Presentational: the real <input> already carries the value for assistive technology, so
    // announcing each box again would read the code twice.
    return html`<div part=${parts.join(' ')} aria-hidden="true">${
      masked ? nothing : placeholderMask ? nothing : char
    }</div>`;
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
    const intrinsicInvalid = !isBarredFromValidation(this, this.internals) && this.touched && !this.validity.valid;
    const ariaInvalid = hasError || intrinsicInvalid;
    const hostLabel = hostAriaLabel(this);
    const labelledBy = hasNamedLabel && !hostLabel ? this.labelId : nothing;
    let segmentIndex = -1;

    return html`<div part="base form-control">
        <label part="label form-control-label" id=${this.labelId} for="control" ?hidden=${!hasLabel}
          >${this.label}<slot name="label"></slot
        ></label>
        <div part="field segments" @click=${() => this.focus()}>
          ${this.cells.map((cell) =>
            cell.kind === 'separator'
              ? html`<div part="separator segment-literal" aria-hidden="true">${cell.text}</div>`
              : this.renderSegment((segmentIndex += 1), intrinsicInvalid)
          )}
          <input
            part="control"
            id="control"
            name=${this.name || nothing}
            type="text"
            .value=${live(this.value)}
            maxlength=${this.renderedSegmentCount}
            inputmode=${this.type === 'numeric' ? 'numeric' : 'text'}
            autocomplete=${this.autocomplete}
            ?autofocus=${this.autofocus}
            autocapitalize=${this.case === 'upper' ? 'characters' : 'off'}
            autocorrect="off"
            spellcheck="false"
            ?disabled=${this.effectiveDisabled}
            ?readonly=${this.readonly}
            ?required=${this.required}
            aria-label=${hostLabel ?? (hasNamedLabel ? nothing : this.localize('otpInputLabel'))}
            aria-labelledby=${labelledBy}
            aria-describedby=${describedBy || nothing}
            aria-invalid=${ariaInvalid ? 'true' : 'false'}
            @input=${this.onInput}
            @compositionend=${this.onCompositionEnd}
            @change=${this.onChange}
            @keydown=${this.onKeyDown}
            @click=${this.syncActiveSegmentFromSelection}
            @keyup=${this.onKeyUp}
            @select=${this.syncActiveSegmentFromSelection}
            @paste=${this.onPaste}
            @focus=${this.onFocus}
            @blur=${this.onBlur}
          />
        </div>
        ${renderFormControlHintError({ ...supporting, hasHint, hasError })}
      </div>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-otp-input': LyraOtpInput;
  }
}
