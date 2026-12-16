import { isRuntimeArray } from '../../../internal/object-guards.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { RangeDragController, rangePointerRatio, nearestRangeEnd, rangeKeyAction } from '../../../internal/range-drag.js';
import type { RangeDragState } from '../../../internal/range-drag.js';
import { emitValueEvents } from '../../../internal/value-events.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { FormControlController } from '../../../internal/form-control-controller.js';
import { html, nothing, type TemplateResult, type PropertyValues } from 'lit';
import { styleMap } from '../../../internal/style-map.js';
import { property } from 'lit/decorators.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { syncValidityStates } from '../../../internal/custom-states.js';
import {
  finiteAdd,
  finiteInterpolate,
  finiteNumber,
  finiteRange,
  finiteRatio,
} from '../../../internal/numbers.js';
import { clampSteppedValue } from '../../../internal/step-value.js';
import type { LyraSize } from '../../../internal/variants.js';
import { styles } from './time-range.styles.js';
import { relayNativeEvent } from '../../../internal/native-event-relay.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { acquireResolvedAriaRelationship, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import {
  getFormOwner,
  isBarredFromValidation,
  isLiveDisabled,
  setFormOwner,
  type FormOwnerValue,
} from '../../../internal/form-associated.js';
import { blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { callerFormattedOptionalText } from '../../../internal/caller-format.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_rangeEnd, LYRA_DEFAULT_rangeStart } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


installFormControlLabelSupport();

export type TimeRangeHandle = 'start' | 'end';

/** Formats a finite, clamped handle value for `aria-valuetext`; return a nullish value to omit
 *  the attribute for that handle. */
export type TimeRangeValueFormatter = (
  value: number,
  handle: TimeRangeHandle,
) => string | null | undefined;

interface PresetRow {
  source: TimeRangePreset;
  label: string;
  start: number;
  end: number;
}

type DragState = RangeDragState<TimeRangeHandle>;


/** A single discrete-preset option for the `presets` property: `<lr-date-picker>`'s preset shape
 *  with numbers instead of ISO dates; unlike it, both bounds are required (at most 256 entries). */
export interface TimeRangePreset {
  readonly label: string;
  readonly start: number;
  readonly end: number;
  /**
   * Caller-owned stable identity, echoed verbatim on `appliedPreset` -- never read, compared, or
   * otherwise interpreted by this component. Exists so a consumer can persist WHICH preset is
   * active (`appliedPreset.id`) without a downcast or a side `WeakMap`. Optional: an untagged
   * preset is unaffected.
   */
  readonly id?: string;
}

export interface LyraTimeRangeEventMap {
  input: Event;
  change: Event;
  'lr-input': CustomEvent<{ value: Readonly<{ start: number; end: number }>; start: number; end: number }>;
  'lr-change': CustomEvent<{ value: Readonly<{ start: number; end: number }>; start: number; end: number }>;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-invalid': CustomEvent<null>;
}
/**
 * `<lr-time-range>` — a two-handle brush/scrubber over a numeric domain.
 * Callers map their own time axis to `[min, max]`; no date logic lives here
 * (matches the no-date-library constraint used elsewhere in this library).
 *
 * Optionally paired with a row of discrete presets (`presets`) — e.g. "Last
 * 7 days" / "Last 30 days" — rendered above the track; picking one is just a
 * shortcut that sets both handles at once, the continuous brush underneath
 * is unaffected and both interaction modes coexist. `appliedPreset` preserves which shortcut
 * produced the current range without guessing from numeric equality.
 *
 * Form-associated for the `<fieldset disabled>` cascade and for validation, not for a submitted
 * value: it attaches `ElementInternals` (like `<lr-combobox>`'s minimal pattern, rather than the
 * single-string-value `FormAssociated` mixin, which doesn't fit a two-handle range) so that an
 * ancestor `<fieldset disabled>` disables both handles and every preset button through
 * `effectiveDisabled` the same way it would a native `<input>`, without touching the
 * consumer-facing `disabled` property/attribute itself. Unlike `<lr-combobox>`, it never calls
 * `internals.setFormValue()` and has no `name` — the selected range is not included in the owning
 * form's `FormData` on submit; read `start`/`end` directly (e.g. from `lr-change`) instead of
 * relying on native form submission. It still takes part in `form.reset()`, though — see
 * `formResetCallback()`, which restores the declared `start`/`end` and puts the control back to
 * pristine so it cannot keep blocking a form the user just reset.
 * Direct disablement, fieldset disablement, and form reset synchronously retire every active
 * keyboard/pointer gesture without a stale `change` commit on a later key or pointer release.
 *
 * It has no constraints of its own — every reachable range is a legal one, so `checkValidity()`
 * passes unless a consumer has set an error through `setCustomValidity()`. That method is the
 * whole point of the validity surface here: a range this component cannot know is wrong (an
 * overlapping booking, a window the server rejects) still blocks submission of the form the
 * element sits in.
 *
 * Clicking anywhere on the track — the vast majority of the control's clickable area — jumps
 * whichever handle is nearer the clicked position to that point and continues as the same drag
 * gesture, then leaves that handle focused so arrow keys carry on from there. Mirrors
 * `<lr-slider>`'s `range` mode exactly, including the RTL ratio mirroring and the tie-break toward
 * the handle that can actually travel toward the click. A pointerdown that starts on a handle stays
 * a plain handle drag.
 *
 * Deliberately no label/hint/error chrome -- `startLabel`/`endLabel` here are per-handle
 * accessible-name overrides, not visible label text; a labeled-field consumer wraps this element
 * in their own layout.
 * The `base` around both handles is still an accessible `role="group"`, named by a non-empty host
 * `aria-label`; native external `<label for>` associations remain available through `labels` but do
 * not cross into the shadow-root group. The two handles retain their individual names.
 *
 * Only the primary mouse button starts seeking or dragging. Right/middle presses leave values
 * and input/change events untouched; touch and pen gestures retain their existing pointer behavior.
 *
 * @customElement lr-time-range
 * @event input - Native event fired continuously while a user moves either handle.
 * @event change - Native event fired when a handle interaction or preset commits.
 * @event lr-input - Fired continuously while dragging or on each arrow-key press. `detail: { value: { start, end }, start, end }`.
 * @event lr-change - Fired on pointer release, keyboard keyup or handle-blur commit, or when a
 *   preset button is clicked. `detail: { value: { start, end }, start, end }`. A preset's change
 *   reports the preset's range even when an `input` listener rewrites it, and is skipped when a
 *   listener disabled, removed, adopted or reset the control.
 * @event focus - Native focus relayed once from either handle.
 * @event blur - Native blur relayed once from either handle.
 * @event lr-invalid - Cancelable prefixed alias fired when native validity checking fails.
 * @csspart base - The time-range wrapper.
 * @csspart track - The complete range track.
 * @csspart range - The selected range.
 * @csspart handle-start - The start handle.
 * @csspart handle-end - The end handle.
 * @csspart presets - The preset controls wrapper.
 * @csspart preset-button - A preset button.
 * @cssstate disabled - Matches while the control is disabled, by itself or by a disabled fieldset.
 * @cssstate required - Never matches: this control has no `required` constraint of its own. Kept
 *   so the six-state vocabulary is the same on every form-associated control in the library.
 * @cssstate optional - Always matches — the complement of `required`.
 * @cssstate valid - Matches while the control satisfies its constraints, i.e. unless a
 *   `setCustomValidity()` error is set.
 * @cssstate invalid - Matches while a `setCustomValidity()` error is set.
 * @cssstate user-valid - `valid`, but only after the user has interacted: moving a handle, picking
 *   a preset, blurring the control, `reportValidity()`, or a submission attempt. Not after a
 *   silent `checkValidity()` alone.
 * @cssstate user-invalid - `invalid` after that same interaction. Style validation errors with this
 *   rather than `invalid`: a range the consumer rejected before the user touched anything is
 *   genuinely invalid, but colouring it red on first paint is hostile. A `form.reset()` puts the
 *   control back to pristine, so this stops matching until the user acts again — `invalid` itself
 *   is unaffected, since a `setCustomValidity()` error survives a reset.
 * @cssprop [--lr-time-range-track-bg=var(--lr-color-border)] - Unselected track color.
 * @cssprop [--lr-time-range-range-bg=var(--lr-color-brand)] - Selected-range fill.
 * @cssprop [--lr-time-range-preset-selected-bg=var(--lr-color-brand)] - Background of the selected
 *   preset button (`[data-active]`, i.e. the preset whose button produced the current range).
 *   Declared as an inline `var()` fallback (never on `:host`), so setting it on the element or an
 *   ancestor recolors only the selected preset without hijacking the library-wide
 *   `--lr-color-brand` token.
 * @cssprop [--lr-time-range-preset-selected-border-color=var(--lr-color-brand)] - Border color of
 *   the selected preset button.
 * @cssprop [--lr-time-range-preset-selected-color=var(--lr-color-on-brand)] - Text color of the
 *   selected preset button.
 * @cssprop [--lr-time-range-preset-hover-bg=var(--lr-color-brand-quiet)] - Background of a hovered
 *   preset button.
 * @cssprop [--lr-time-range-preset-hover-border-color=var(--lr-color-brand)] - Border color of a
 *   hovered preset button.
 * @cssprop --lr-time-range-preset-pressed-border-color - Border color of a pressed preset button;
 *   defaults to an active-state mix of `--lr-color-brand`.
 * @cssprop --lr-time-range-preset-pressed-bg - Background of a pressed preset button; defaults to
 *   an active-state mix of `--lr-color-surface`.
 * @cssprop [--lr-time-range-handle-bg=var(--lr-color-brand)] - Resting handle background.
 * @cssprop [--lr-time-range-handle-border-color=var(--lr-color-surface)] - Resting handle border.
 * @cssprop --lr-time-range-handle-hover-bg - Hovered handle background; defaults to a hover-state
 *   mix of `--lr-time-range-handle-bg`.
 * @cssprop --lr-time-range-handle-active-bg - Pressed handle background; defaults to an
 *   active-state mix of `--lr-time-range-handle-bg`.
 * @cssprop [--lr-time-range-size-scale=1] - Unitless multiplier applied proportionally to the handle,
 *   track, and preset-button dimensions based on the current `size` tier; the drag hit-area is floored
 *   at 24px (WCAG 2.5.8).
 * @cssprop [--lr-time-range-handle-size=14px*scale] - Visible handle diameter.
 * @cssprop [--lr-time-range-hit-size=max(24px,28px*scale)] - Actual drag hit-area diameter;
 *   endpoint handles are inset by half this distance so the hit geometry stays inside the host.
 * @cssprop [--lr-time-range-track-size=4px*scale] - Track and selected-range thickness.
 * @cssprop [--lr-time-range-base-size=1.5rem*scale] - Brush baseline block size.
 * @cssprop [--lr-time-range-preset-gap=var(--lr-space-xs)] - Gap between preset buttons.
 * @cssprop [--lr-time-range-preset-radius=var(--lr-radius)] - Preset button corner radius.
 * @cssprop --lr-time-range-preset-padding - Preset button padding, scaled by `size`.
 * @cssprop --lr-time-range-preset-font-size - Preset button font size, scaled by `size`.
 * @status stable
 * @since 4.0.0
 */
export class LyraTimeRange extends LyraFormControlElement<LyraTimeRangeEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    rangeEnd: LYRA_DEFAULT_rangeEnd,
    rangeStart: LYRA_DEFAULT_rangeStart,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static formAssociated = true;
  static override styles = [LyraElement.styles, styles];

  static override properties = {
    // Hand-written accessor (see the `get`/`set disabled` pair below)
    // instead of a plain `@property({ reflect: true })`: this element is
    // form-associated, and the browser invokes `formDisabledCallback`
    // synchronously for *this element's own* `disabled` attribute changes
    // too, not only for an ancestor `<fieldset disabled>` toggling. A plain
    // reflecting property defers its attribute write into the async Lit
    // update cycle, so that browser callback would otherwise fire nested
    // *inside* this same element's own in-progress update -- the
    // `requestUpdate()` it triggers (to pick up `_fieldsetDisabled`) then
    // races Lit's own scheduling and can resolve `updateComplete` before the
    // corrected value actually renders. Reflecting the attribute
    // synchronously, right in the setter (mirrors `<lr-combobox>`'s and
    // `FormAssociated`'s identical `disabled` accessor), makes the browser
    // invoke that callback *before* any Lit update even starts, so it never
    // interleaves with one.
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
  };

  /** Lower bound of the selectable domain, in the caller's own numeric units. */
  @property({ converter: blankNumberConverter(0) }) min = 0;
  /** Upper bound of the selectable domain, in the caller's own numeric units. */
  @property({ converter: blankNumberConverter(100) }) max = 100;
  /** Current range start, clamped to the domain and never above `end`; the declared value is restored on form reset. */
  @property({ converter: blankNumberConverter(0) }) start = 0;
  /** Current range end, clamped to the domain and never below `start`; the declared value is restored on form reset. */
  @property({ converter: blankNumberConverter(100) }) end = 100;
  /** Increment of pointer and keyboard changes, in the same units as `min` and `max`. */
  @property({ converter: blankNumberConverter(1) }) step = 1;
  /** Visual size — proportionally scales the handle, track, and preset buttons via a single
   *  multiplier; the drag hit-area never shrinks below 24px (WCAG 2.5.8). Not pixel-matched to
   *  `lr-input`'s row-height scale -- this component's own dimensions aren't on that ladder. The Web Awesome / Shoelace spellings
   *  `small`/`medium`/`large` are accepted for `s`/`m`/`l`, so a migration is a tag rename with no
   *  attribute rewrite. Removing the attribute restores `m`. */
  @property({ reflect: true, converter: declaredDefaultConverter<LyraSize>('m') }) size: LyraSize = 'm';
  /** Start handle name. Omission or whitespace alone uses the localized default. An empty string clears the name. */
  @property({ attribute: 'start-label' }) startLabel?: string;
  /** End handle name. Omission or whitespace alone uses the localized default. An empty string clears the name. */
  @property({ attribute: 'end-label' }) endLabel?: string;
  /** Optional human-readable formatter for each handle's `aria-valuetext`. Receives the same
   *  finite, clamped number exposed through `aria-valuenow` plus `'start'`/`'end'`; leaving it
   *  unset preserves the numeric-only slider contract. Return `null`/`undefined` to omit
   *  `aria-valuetext` for a handle; a formatter that throws omits it the same way. */
  @property({ attribute: false }) valueFormatter?: TimeRangeValueFormatter;
  private _presets: readonly TimeRangePreset[] = Object.freeze([]);
  private presetSource?: WeakRef<readonly TimeRangePreset[]>;
  /**
   * Optional discrete presets rendered as a `[part="presets"]` button row
   * above the track. Purely additive: leaving this empty (the default)
   * renders nothing extra and leaves the continuous brush untouched. The exposed array is frozen and
   * holds the caller's own valid entries. Rebinding the same array with unchanged admitted rows
   * preserves `appliedPreset`. Replacing the array or changing admitted rows clears the selection.
   */
  @property({ attribute: false })
  get presets(): readonly TimeRangePreset[] { return this._presets; }
  set presets(next: readonly TimeRangePreset[]) {
    const previous = this._presets;
    if (next === previous) return;
    const rows: PresetRow[] = [];
    if (isRuntimeArray(next)) {
      for (let index = 0; index < Math.min(next.length, 256); index += 1) {
        try {
          const raw = next[index];
          if (raw === null || typeof raw !== 'object') continue;
          const { label, start, end } = raw;
          if (typeof label !== 'string' || typeof start !== 'number' || typeof end !== 'number') continue;
          rows.push({ source: raw, label, start, end });
        } catch {
          // A hostile getter invalidates only its own preset; later valid rows remain reachable.
        }
      }
    }
    if (
      next === this.presetSource?.deref() && rows.length === this.presetRows.length &&
      rows.every(({ source, label, start, end }, index) => {
        const prior = this.presetRows[index]!;
        return source === prior.source && label === prior.label && Object.is(start, prior.start) && Object.is(end, prior.end);
      })
    ) return;

    this.presetSource = isRuntimeArray(next) ? new WeakRef(next) : undefined;
    this._appliedPreset = undefined;
    this.presetRows = rows;
    this._presets = Object.freeze(rows.map((row) => row.source));
    this.requestUpdate('presets', previous);
  }

  private presetRows: readonly PresetRow[] = [];
  private _appliedPreset?: PresetRow;

  /**
   * The preset whose button produced the current `start`/`end` pair, or `undefined` before a
   * preset is selected and after a manual handle move, a controlled endpoint change away from
   * that preset, a preset-collection replacement, or a form reset. Read it inside an
   * `input`/`change` or `lr-input`/`lr-change` handler; preset application updates this identity
   * before dispatching the synchronous event pair. No-op endpoint writes and same-array `presets`
   * rebinds with unchanged admitted rows preserve it.
   *
   * Numeric equality deliberately does not infer identity. Two presets can resolve to the same
   * range, and a manual drag can land on exactly the same values, while only a preset click means
   * the caller should persist that relative shortcut. The returned object is the caller's own entry.
   */
  get appliedPreset(): TimeRangePreset | undefined {
    return this._appliedPreset?.source;
  }

  private _disabled = false;
  // Tracked separately from the consumer's own `disabled` -- a fieldset
  // cascade must never mutate that IDL property/attribute itself (mirrors
  // combobox.class.ts's/slider.class.ts's identical `_fieldsetDisabled`/
  // `effectiveDisabled` pattern), only the combined getter below.
  private _fieldsetDisabled = false;

  private readonly dragController = new RangeDragController<TimeRangeHandle>(
    this, (event) => this.onPointerMove(event), (event) => this.onPointerUp(event),
  );
  private get drags() { return this.dragController.active; }
  private keyboardChanged = false;
  /** Advanced whenever reset, disconnection or adoption retires in-flight gestures. */
  private gestureGeneration = 0;

  private internals: ElementInternals;
  private validityController: FormControlController;
  /** Reflected consumer validity message; only `setCustomValidity('')` clears it. */
  declare customError: string | null;
  /** Whether the user has acted on this control yet, which is what gates the `user-valid`/
   *  `user-invalid` custom states: a committed handle move, a preset pick, a blur, or
   *  interactive validation (`reportValidity()` or a submission attempt, via
   *  `installInteractionOnInvalid()`). A silent `checkValidity()` alone never counts. A range a
   *  consumer has already rejected is genuinely invalid, but styling it as an error before the
   *  user has done anything is hostile, which is the entire reason the `user-*` pair exists. Not a
   *  reactive property: nothing in `render()` reads it. */
  private hasInteracted = false;

  constructor() {
    super();
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      interacted: this.markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    // Blur counts as interaction exactly as it does in the `FormAssociated` mixin. `focusout` is
    // the observable signal: native `blur` neither bubbles nor crosses the shadow boundary, so a
    // host-level `blur` listener would never fire for the internal handles. Registered in the
    // constructor, on the host itself, so reconnecting cannot stack duplicates.
    this.addEventListener('focusout', (event) => {
      if (event.relatedTarget !== this) this.markInteracted();
    });
    this.reflectValidityStates();
  }

  private markInteracted = (): void => {
    if (this.liveDisabled) return;
    if (this.hasInteracted) return;
    this.hasInteracted = true;
    this.reflectValidityStates();
  };

  private get liveDisabled(): boolean {
    return isLiveDisabled(this);
  }

  private emitInput(): Readonly<{ start: number; end: number }> {
    const value = Object.freeze({ start: this.start, end: this.end });
    emitValueEvents(this, 'input', { value, ...value }, detail => this.emit('lr-input', detail));
    return value;
  }

  private emitChange(value = Object.freeze({ start: this.start, end: this.end })): void {
    emitValueEvents(this, 'change', { value, ...value }, detail => this.emit('lr-change', detail));
  }

  /** True when focus moves between the two handles, which is not the control gaining or losing focus. */
  private movesBetweenHandles(related: EventTarget | null): boolean {
    return isElementNode(related) && related.matches('[part="handle-start"], [part="handle-end"]') &&
      this.renderRoot.contains(related);
  }

  private onHandleFocus = (event: FocusEvent): void => {
    if (!this.movesBetweenHandles(event.relatedTarget)) relayNativeEvent(this, event);
  };

  private onHandleBlur = (event: FocusEvent): void => {
    this.finishKeyboardGesture();
    if (!this.movesBetweenHandles(event.relatedTarget)) relayNativeEvent(this, event);
  };

  /** Republishes the six validity custom states (`required`/`optional`, `valid`/`invalid`,
   *  `user-valid`/`user-invalid`) from whatever `ElementInternals` currently holds. `required` is
   *  always `false` here — this control has no such constraint — so it is permanently
   *  `:state(optional)`, which is the honest answer rather than a missing one.
   *
   *  While the control is barred from constraint validation (own `disabled`, an ancestor
   *  `<fieldset disabled>`) neither `valid` nor `invalid` is published: a native
   *  `<input disabled>` matches neither `:valid` nor `:invalid` however its validity was set, and a
   *  consumer's `setCustomValidity()` message is the one thing that could otherwise paint every
   *  disabled range as an error. The message itself is untouched — only the *states* stop
   *  publishing, exactly as the platform stops matching. */
  private reflectValidityStates(): void {
    syncValidityStates(this.internals, {
      required: false,
      hasInteracted: this.hasInteracted,
      barred: isBarredFromValidation(this, this.internals),
    });
  }

  /** @internal The start handle: a real, focusable shadow descendant, so the browser can anchor
   *  its validation bubble on it rather than falling back to the host. */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.renderRoot?.querySelector('[part="handle-start"]') ?? null;
  }

  get form(): HTMLFormElement | null {
    return getFormOwner(this.internals);
  }
  set form(owner: FormOwnerValue) {
    setFormOwner(this, owner);
  }

  /** Whether the control currently satisfies its constraints — the silent query, so it
   *  deliberately does not count as interaction for the `user-*` custom states.
   *  `withStaticValidityCheck()` tells the `installInteractionOnInvalid()` listener above that
   *  whatever `invalid` event fires synchronously inside this call is this call, not a
   *  submission attempt. */
  checkValidity(): boolean {
    return this.validityController.checkValidity();
  }

  /** `checkValidity()`, plus the browser's own validation UI on failure. */
  reportValidity(): boolean {
    return this.validityController.reportValidity(this.markInteracted);
  }

  /**
   * Sets or clears a consumer-supplied validation error — the only validation channel this control
   * has, since every reachable range is intrinsically legal (see the class comment). A non-empty
   * `message` raises `customError` and becomes `validationMessage`, so the control fails
   * `checkValidity()`, blocks submission of the form it sits in, and matches `:state(invalid)`;
   * `''` clears it and republishes the control's own computed validity.
   *
   * The error survives handle moves, preset picks and a form reset, exactly like a native control
   * — only another `setCustomValidity('')` clears it. A consumer re-validating a range on every
   * `lr-input` therefore calls this with the new message (or `''`) each time rather than relying
   * on the movement itself to clear it.
   *
   * The message is caller-supplied content, so it is used verbatim and never localized here.
   */
  setCustomValidity(message: string): void {
    this.validityController.setCustomValidity(message ?? '');
    this.reflectValidityStates();
    this.requestUpdate();
  }

  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    if (this._disabled) this.abortActiveGestures();
    // Reflected before the republish below, because `internals.willValidate` answers from the live
    // host attribute rather than from this field.
    this.toggleAttribute('disabled', this._disabled);
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    // Disabling bars constraint validation, so the `invalid`/`user-invalid` states go with it,
    // synchronously — a same-tick `matches(':state(invalid)')` must answer from the new state.
    this.reflectValidityStates();
    this.requestUpdate('disabled', old);
  }

  /** Effective disabled state: this element's own `disabled` OR an ancestor
   *  `<fieldset disabled>`'s inherited state -- mirrors native `<input>`,
   *  whose own `disabled` IDL property/attribute is never mutated by a
   *  fieldset. */
  get effectiveDisabled(): boolean {
    return this.disabled || this._fieldsetDisabled;
  }

  /**
   * Called by the browser when an ancestor `<fieldset disabled>` toggles.
   * Tracked separately from the consumer's own `disabled` (see
   * `effectiveDisabled`) so a consumer's explicit `disabled` survives the
   * fieldset re-enabling instead of being permanently overwritten.
   */
  formDisabledCallback(disabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = this.validityController.fieldsetDisabled(disabled);
    if (wasDisabled === this.effectiveDisabled) return;
    if (this.effectiveDisabled) this.abortActiveGestures();
    // Cascaded disablement bars constraint validation exactly like the control's own `disabled`.
    this.reflectValidityStates();
    this.requestUpdate();
  }

  /** The value a reset restores one handle to: the attribute the consumer declared, exactly as
   *  native `<input>` resets to its `value` CONTENT attribute rather than to its current IDL value.
   *  With no attribute there is no declared default, so the domain bound that handle starts at
   *  stands in — the same value the property defaults resolve to once `willUpdate()` has clamped
   *  them into `[min, max]`. */
  private declaredHandleValue(handle: TimeRangeHandle, fallback: number): number {
    const declared = this.getAttribute(handle);
    // A blank attribute converts to the property default (blankNumberConverter), never to 0.
    if (declared === null || declared.trim() === '') return fallback;
    return finiteNumber(Number(declared), fallback);
  }

  /**
   * Called by the browser when the owning form is reset.
   *
   * A reset has to undo everything the user did to this control, which here is three things: the
   * range they selected, the fact that they interacted at all, and any keyboard gesture still in
   * flight. Dropping the interaction flag is the load-bearing half — it is what gates
   * `:state(user-valid)`/`:state(user-invalid)`, so without it a control a consumer had rejected
   * keeps rendering as the user's error on a form they just reset, exactly as native
   * `:user-invalid` would not.
   *
   * Deliberately NOT reset: a `setCustomValidity()` error, which is sticky across a reset on native
   * controls too and only another `setCustomValidity('')` clears (see that method's doc comment).
   * The control therefore stays invalid and keeps blocking submission until the consumer clears the
   * message it set — the reset just stops it looking like the user's fault.
   *
   * There is deliberately no `formStateRestoreCallback` beside this: that callback hands back a
   * value the browser previously serialised for autofill/back-forward restore, and this control
   * never calls `setFormValue()` (see the class comment), so there is nothing for it to restore.
   *
   * Emits nothing: like a native control, a reset is the form's edit, not the user's, so a consumer
   * listening for `lr-change` does not see one. Read `start`/`end` in a `reset` listener instead.
   */
  formResetCallback(): void {
    const hadAppliedPreset = this._appliedPreset !== undefined;
    this._appliedPreset = undefined;
    const { lo, hi } = this.domain();
    const declaredStart = this.declaredHandleValue('start', lo);
    const declaredEnd = this.declaredHandleValue('end', hi);
    // Same normalization order `applyPreset()` uses: clamp into the domain, then keep start <= end,
    // so a declared range that is inverted or out of bounds still restores to a legal one.
    const start = finiteRange(declaredStart, lo, lo, hi);
    const end = finiteRange(declaredEnd, hi, lo, hi);
    this.start = Math.min(start, end);
    this.end = Math.max(start, end);
    // In-flight keyboard and pointer gestures are part of what reset undoes. Retire them before a
    // later physical release can commit a change for the now-restored value.
    this.abortActiveGestures();
    this.hasInteracted = false;
    this.reflectValidityStates();
    // A selected preset can already equal the declared defaults, leaving start/end unchanged and
    // therefore unable to schedule the render that removes its identity-backed active state.
    if (hadAppliedPreset) this.requestUpdate();
  }

  /** Host `aria-labelledby` names the shadow group; host `aria-describedby` describes both
   *  focusable handles, since a two-handle range has no single control the description binds to. */
  private hostRelationships: ResolvedAriaRelationshipLease[] = [];

  private syncHostRelationships(): void {
    // The first update can run after an interrupted first connection; a relationship acquired
    // while disconnected would keep its observers with no disconnectedCallback left to release it.
    if (!this.isConnected) {
      this.releaseHostRelationships();
      return;
    }
    const part = (name: string) => this.renderRoot.querySelector<HTMLElement>(`[part="${name}"]`);
    const targets = [
      [part('base'), 'aria-labelledby'],
      [part('handle-start'), 'aria-describedby'],
      [part('handle-end'), 'aria-describedby'],
    ] as const;
    if (this.hostRelationships.length === 0) {
      this.hostRelationships = targets.map(([target, relationship]) =>
        acquireResolvedAriaRelationship(this, target, relationship));
    } else {
      targets.forEach(([target], index) => this.hostRelationships[index]!.update(target));
    }
  }

  private releaseHostRelationships(): void {
    for (const lease of this.hostRelationships) lease.release();
    this.hostRelationships = [];
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.syncHostRelationships();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // The leases observe the host relationship themselves and the three targets are static
    // nodes, so only the first update (or one after a release) acquires them; reconnect and
    // adoption resync explicitly. Re-leasing on every update would repeat that work each drag frame.
    if (this.hostRelationships.length === 0) this.syncHostRelationships();
  }

  override disconnectedCallback(): void {
    this.releaseHostRelationships();
    super.disconnectedCallback();
    // Mirror lr-multi-split's cleanup: if the element is removed mid-drag (or a
    // pointercancel/alt-tab means `pointerup` never reaches `window`), these
    // window-level listeners — and the closure keeping this instance alive —
    // would otherwise leak indefinitely.
    this.abortActiveGestures();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    // Adoption can happen while already disconnected, so defensively retire any previous-realm
    // drag state even when no new disconnected callback will run.
    this.abortActiveGestures();
    this.releaseHostRelationships();
    if (this.isConnected && this.hasUpdated) this.syncHostRelationships();
  }

  /** Activates the start handle, mirroring `<lr-switch>`'s identical `override click()`. Without
   *  this, `HTMLElement.prototype.click()` on the host is a no-op: no click handler is bound to
   *  the host itself, only to the internal `[part="handle-start"]`/`[part="handle-end"]`
   *  controls. Targets the start handle specifically, matching `focus()` below; `blur()` instead
   *  follows whichever handle currently owns focus. */
  override click(): void {
    if (!this.liveDisabled) {
      (this.renderRoot?.querySelector('[part="handle-start"]') as HTMLElement | null)?.click();
    }
  }

  /** Moves focus to the start handle. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!this.liveDisabled) {
      (this.renderRoot?.querySelector('[part="handle-start"]') as HTMLElement | null)?.focus(options);
    }
  }

  /** Removes focus from whichever handle currently owns it. */
  override blur(): void {
    const active = shadowFocusTarget(this);
    if (
      active?.nodeType === 1
      && typeof (active as Partial<Element>).matches === 'function'
      && typeof (active as Partial<HTMLElement>).blur === 'function'
      && active.matches('[part^="handle-"]')
    ) (active as HTMLElement).blur();
    else (this.renderRoot?.querySelector('[part="handle-start"]') as HTMLElement | null)?.blur();
  }

  // Both percentOf() and clamp() key off this same lo/hi pair — willUpdate()
  // already normalizes a caller-supplied `min > max` domain this way, so
  // rendering and interactive dragging must agree with it instead of
  // indexing off this.min/this.max directly (which inverts the visuals and
  // locks dragging to a fixed value when min > max).
  private domain(): { lo: number; hi: number } {
    // A caller-supplied min/max that fails Number attribute conversion (e.g.
    // `min="not-a-number"`) arrives here as NaN; Math.min/Math.max would
    // otherwise propagate that NaN into `lo`/`hi` and poison every
    // percentOf()/clamp() caller. Mirror lr-gauge's `ratio` getter, which
    // short-circuits on isNaN(...) instead, by falling back to this
    // property's own default.
    const min = finiteNumber(this.min, 0);
    const max = finiteNumber(this.max, 100);
    return { lo: Math.min(min, max), hi: Math.max(min, max) };
  }

  private percentOf(value: number, fallback: number): number {
    // A NaN `start`/`end` (e.g. an invalid `start` attribute) must not reach
    // the rendered `inset-inline-start:NaN%` — that's an invalid CSS value
    // the browser silently drops, leaving the handle stuck with no visible
    // recovery. Each handle falls back to the domain bound it starts at (the
    // same fallback reachableBounds() uses), so a non-finite end never
    // renders left of its start.
    const { lo, hi } = this.domain();
    const safeValue = finiteRange(value, fallback, lo, hi);
    return finiteRatio(safeValue, lo, hi) * 100;
  }

  /** Each handle's actual reachable sub-range, bounded by its sibling
   *  handle's current value the same way clamp() already enforces it — used
   *  both for aria-valuemin/aria-valuemax and for Home/End's jump targets,
   *  instead of reporting/jumping to the component's full [min, max] domain
   *  which the sibling handle may make partially unreachable. */
  private reachableBounds(handle: TimeRangeHandle): { min: number; max: number } {
    const { lo, hi } = this.domain();
    // A NaN sibling value (e.g. an invalid `end` attribute) must not leak
    // into the *other* handle's aria-valuemin/aria-valuemax as a literal
    // "NaN" — fall back to the domain bound it would otherwise report.
    const start = finiteRange(this.start, lo, lo, hi);
    const end = finiteRange(this.end, hi, lo, hi);
    return handle === 'start' ? { min: lo, max: end } : { min: start, max: hi };
  }

  private clamp(handle: TimeRangeHandle, value: number): number {
    const { lo, hi } = this.domain();
    const bounded = clampSteppedValue(value, lo, hi, this.step);
    if (handle === 'start') return Math.min(bounded, finiteRange(this.end, hi, lo, hi));
    return Math.max(bounded, finiteRange(this.start, lo, lo, hi));
  }

  /** Moves one handle as a user edit and emits `input`; the gesture's end emits `change`. */
  private setValue(handle: TimeRangeHandle, value: number): boolean {
    const clamped = this.clamp(handle, value);
    const previous = handle === 'start' ? this.start : this.end;
    if (clamped === previous) return false;
    // A real handle move is manual even when a later move in the same gesture returns to exactly
    // the preset's numbers. Clear before emitting so handlers never observe stale provenance.
    this._appliedPreset = undefined;
    if (handle === 'start') this.start = clamped;
    else this.end = clamped;
    // A handle that actually moved is an interaction the instant it happens, the same way a
    // toggle is for `<lr-checkbox>` — that is what turns the `user-*` custom states on.
    this.markInteracted();
    this.emitInput();
    return true;
  }

  /**
   * Apply a discrete preset: sets both handles and emits the same
   * lr-input/lr-change pair a committed drag or keyboard step would.
   *
   * Deliberately bypasses `setValue()`/`clamp()` — a preset is an explicit
   * discrete jump to the caller's own exact numbers, not a stepped nudge, so
   * routing it through `clamp()`'s step-grid rounding would silently round
   * a preset's values away from what the caller specified (and move the
   * selected range away from the exact numbers the caller supplied). Only
   * the domain bounds and the start<=end invariant apply here, not `step`.
   * Both handles are also assigned before either event
   * fires — routing them through two sequential `setValue()` calls instead
   * would emit an extra lr-input whose detail still held the stale
   * pre-preset value for whichever handle hadn't been assigned yet.
   */
  private applyPreset(preset: PresetRow): void {
    if (this.liveDisabled) return;
    const { start: nextStart, end: nextEnd } = this.normalizePreset(preset);
    const previousPreset = this._appliedPreset;
    // Set BEFORE the events below, matching date-picker/date-input: event handlers need the
    // identity of the commit they are handling, not the previous shortcut. This also records a
    // click whose normalized values already equal the current range without inventing value events.
    this._appliedPreset = preset;
    if (nextStart === this.start && nextEnd === this.end) {
      if (previousPreset !== preset) this.requestUpdate();
      return;
    }
    this.start = nextStart;
    this.end = nextEnd;
    this.markInteracted();
    const generation = this.gestureGeneration;
    const initialDocument = this.ownerDocument;
    const detail = this.emitInput();
    // An `input` listener that disabled, detached, adopted or reset the control ended the
    // gesture; one that rewrote the range does not change the committed detail.
    if (this.liveDisabled || !this.isConnected || this.ownerDocument !== initialDocument ||
        generation !== this.gestureGeneration) return;
    this.emitChange(detail);
  }

  /** Project a caller preset into the same legal domain/rendered order used when it is applied. */
  private normalizePreset(preset: TimeRangePreset): { start: number; end: number } {
    const { lo, hi } = this.domain();
    const start = finiteRange(preset.start, lo, lo, hi);
    const end = finiteRange(preset.end, hi, lo, hi);
    return { start: Math.min(start, end), end: Math.max(start, end) };
  }

  /** Drop preset provenance after an external value change, without inferring it on equality. */
  private reconcileAppliedPreset(): void {
    if (!this._appliedPreset) return;
    const normalized = this.normalizePreset(this._appliedPreset);
    if (normalized.start !== this.start || normalized.end !== this.end) {
      this._appliedPreset = undefined;
    }
  }

  private onKeyDown = (handle: TimeRangeHandle, e: KeyboardEvent): void => {
    // A handle that already has focus when the component becomes disabled
    // must not still respond to arrow keys (new pointerdowns are already
    // blocked by the live disabled guard in
    // onPointerDown, and disabled handles carry `tabindex="-1"`, but a
    // pre-existing focus can bypass both of those).
    if (this.liveDisabled || shouldIgnoreNavigationKey(e)) return;
    // The same RTL left/right swap as onPointerMove: physical ArrowRight moves toward
    // inset-inline-start, i.e. a lower value.
    const action = rangeKeyAction(e.key, this.effectiveDirection === 'rtl');
    if (action === undefined) return;
    e.preventDefault();
    let next: number;
    if (action === 'min' || action === 'max') {
      next = this.reachableBounds(handle)[action];
    } else {
      // Step from the in-domain value: a domain narrowed in the same task has not been applied
      // by willUpdate() yet, and stepping from the stale value would swallow the key press.
      const { lo, hi } = this.domain();
      const current = handle === 'start' ? finiteRange(this.start, lo, lo, hi) : finiteRange(this.end, hi, lo, hi);
      const delta = finiteRange(finiteRange(this.step, 0, 0) * Math.abs(action), Number.MAX_VALUE, 0, Number.MAX_VALUE);
      if (delta === 0) return;
      next = finiteAdd(current, Math.sign(action) * delta, current);
    }
    this.keyboardChanged = this.setValue(handle, next) || this.keyboardChanged;
  };

  /** Commit and retire the component-wide keyboard gesture latch. A handle can lose focus before
   *  the physical key is released, so blur and supported keyup share this exact once-only path. */
  private finishKeyboardGesture(): void {
    if (!this.keyboardChanged) return;
    this.keyboardChanged = false;
    if (!this.liveDisabled) this.emitChange();
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    // Only commit on release of the keys that onKeyDown acts on — releasing
    // an unrelated key (Tab, Shift, ...) while a handle happens to be
    // focused must not emit a spurious lr-change.
    if (rangeKeyAction(e.key, false) === undefined) return;
    this.finishKeyboardGesture();
  };

  private onPointerDown = (handle: TimeRangeHandle, e: PointerEvent): void => {
    this.beginDrag(handle, e, e.target as HTMLElement);
  };

  /** Start tracking `e.pointerId` as a drag of `handle`, transferring pointer capture to
   *  `captureTarget` and wiring the shared window-level move/end listeners. Shared by a pointerdown
   *  that starts on a handle itself and one that starts elsewhere on the track (see
   *  `onBasePointerDown`), so both gestures continue identically from here on — the same split
   *  `lr-slider` uses. Returns the live drag state, or `undefined` when no drag was started. */
  private beginDrag(
    handle: TimeRangeHandle,
    e: PointerEvent,
    captureTarget: HTMLElement,
    measured?: DOMRect,
  ): DragState | undefined {
    if (e.button !== 0 || this.liveDisabled) return undefined;
    const base = this.renderRoot.querySelector('[part="base"]') as HTMLElement | null;
    if (!base || base.ownerDocument.defaultView !== captureTarget.ownerDocument.defaultView) return undefined;
    return this.dragController.begin(e, {
      handle, changed: false, captureTarget, rect: measured ?? base.getBoundingClientRect(), rtl: this.effectiveDirection === 'rtl',
    });
  }

  /** Domain value at a pointer position, using the same mirrored ratio `onPointerMove` uses so a
   *  seek and a drag can never disagree about which end of the track is `min` under RTL. */
  private valueAtPointer(clientX: number, rect: DOMRect, rtl: boolean): number {
    const ratio = rangePointerRatio(clientX, 0, rect, rtl);
    const { lo, hi } = this.domain();
    return finiteInterpolate(lo, hi, ratio);
  }

  /** Whichever handle is nearer `target`. A two-handle track click is otherwise ambiguous. Ties
   *  (including both handles resting on the same value) go to the handle that can actually travel
   *  toward the click — mirrors `lr-slider`'s `nearestHandle()` exactly. */
  private nearestHandle(target: number): TimeRangeHandle {
    const { lo, hi } = this.domain();
    const start = finiteRange(this.start, lo, lo, hi);
    const end = finiteRange(this.end, hi, lo, hi);
    return nearestRangeEnd(target, start, end) === 0 ? 'start' : 'end';
  }

  /** A pointerdown anywhere on `[part="base"]` other than a handle itself — the vast majority of
   *  the control's clickable area — jumps the nearer handle to that point and continues the same
   *  gesture as a drag, matching `lr-slider[range]`'s documented click-to-seek. A pointerdown that
   *  started on a handle bubbles into this listener too; it is already fully handled by
   *  `onPointerDown` above, so it is ignored here. */
  private onBasePointerDown = (e: PointerEvent): void => {
    // A secondary button never seeks, so it must not cost a layout read either.
    if (e.button !== 0 || this.liveDisabled) return;
    const handles = Array.from(
      this.renderRoot.querySelectorAll('[part="handle-start"],[part="handle-end"]'),
    ) as HTMLElement[];
    if (handles.length === 0 || handles.includes(e.target as HTMLElement)) return;
    // Bound on the rendered base, which always holds both handles.
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (rect.width === 0) return;
    const target = this.valueAtPointer(e.clientX, rect, this.effectiveDirection === 'rtl');
    const handle = this.nearestHandle(target);
    const handleEl = this.renderRoot.querySelector<HTMLElement>(`[part="handle-${handle}"]`)!;
    const drag = this.beginDrag(handle, e, handleEl, rect);
    if (!drag) return;
    if (this.setValue(handle, target)) drag.changed = true;
    // Keyboard interaction (arrow keys, Home/End, ...) continues seamlessly right after the click,
    // exactly as if the user had tabbed to that handle and grabbed it directly. An input listener
    // can disable or detach the control synchronously, before the render that drops tabindex.
    if (!this.liveDisabled && this.isConnected) handleEl.focus();
  };

  private onPointerMove = (e: PointerEvent): void => {
    const drag = this.drags.get(e.pointerId);
    if (drag === undefined) return;
    if (this.liveDisabled) {
      // These are window-level listeners driven by setPointerCapture, so
      // they keep firing for this pointerId regardless of any CSS on the
      // host (this was already true even back when the host used
      // `pointer-events: none`, since that never governed an
      // already-captured window listener) — a drag already in progress
      // would otherwise keep mutating start/end (and emitting lr-input)
      // after `disabled` (or an ancestor fieldset) flips true mid-drag.
      // Abort the drag instead of continuing to process it.
      this.endDrag(e.pointerId, false);
      return;
    }
    // The track is positioned with inset-inline-start (0% at the visual
    // right edge under RTL), so the pointer ratio has to mirror that or a
    // rightward drag would move the handle the wrong way -- `valueAtPointer`
    // owns that mirroring for both this and click-to-seek.
    // beginDrag() always measures a rect.
    const value = this.valueAtPointer(e.clientX, drag.rect!, drag.rtl);
    drag.changed = this.setValue(drag.handle, value) || drag.changed;
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.endDrag(e.pointerId, e.type === 'pointerup' && !this.liveDisabled);
  };

  /** Retire every pending input generation without turning its current value into a commit. */
  private abortActiveGestures(): void {
    this.gestureGeneration++;
    this.keyboardChanged = false;
    this.dragController.abort();
  }

  /** Stop the drag owned by `pointerId`, optionally committing a final lr-change. */
  private endDrag(pointerId: number, commit: boolean): void {
    const drag = this.dragController.end(pointerId);
    if (commit && drag?.changed) this.emitChange();
  }

  protected override willUpdate(changed: PropertyValues): void {
    // A future mixin layered under LyraTimeRange would otherwise silently never run its own
    // willUpdate() -- mirrors this same file's disconnectedCallback(), which already calls
    // super.disconnectedCallback() for the identical reason.
    super.willUpdate(changed);
    if (
      changed.has('start') ||
      changed.has('end') ||
      changed.has('min') ||
      changed.has('max')
    ) {
      // Clamp both handles into the current [min, max] domain first — a
      // caller narrowing the domain after mount (e.g. zooming the time
      // axis via `el.max = 50`) must not leave a handle rendered outside
      // the track, since percentOf() would otherwise produce <0%/>100%.
      // Guard against a caller passing min > max so the bounds themselves
      // stay well-formed.
      const { lo, hi } = this.domain();
      const start = Number.isFinite(this.start)
        ? finiteRange(this.start, lo, lo, hi)
        : this.start;
      const end = Number.isFinite(this.end) ? finiteRange(this.end, hi, lo, hi) : this.end;
      // A controlled caller commonly writes both endpoints before the one Lit update. Preserve
      // that pair as one transaction: sequentially storing start first would make the subsequent
      // end normalization observe the already-collapsed value (90/10 -> 10/10) and lose 90.
      if (changed.has('start') && changed.has('end') && Number.isFinite(start) && Number.isFinite(end)) {
        this.start = Math.min(start, end);
        this.end = Math.max(start, end);
        this.reconcileAppliedPreset();
        return;
      }
      if (Number.isFinite(start)) this.start = start;
      if (Number.isFinite(end)) this.end = end;
    }
    // Keep start <= end regardless of which side changed (a controlled
    // caller may set only `end`, e.g. two-way-binding an external store).
    // The handle that just moved wins; the other side is pulled to meet it,
    // mirroring the direction `clamp()` already uses during interactive
    // dragging.
    if (
      (changed.has('start') || changed.has('min') || changed.has('max')) &&
      Number.isFinite(this.start) &&
      Number.isFinite(this.end)
    ) {
      this.start = Math.min(this.start, this.end);
    }
    if (
      (changed.has('end') || changed.has('min') || changed.has('max')) &&
      Number.isFinite(this.start) &&
      Number.isFinite(this.end)
    ) {
      this.end = Math.max(this.end, this.start);
    }
    this.reconcileAppliedPreset();
  }

  override render(): TemplateResult {
    const { lo, hi } = this.domain();
    const startPct = this.percentOf(this.start, lo);
    const endPct = this.percentOf(this.end, hi);
    const startBounds = this.reachableBounds('start');
    const endBounds = this.reachableBounds('end');
    // A barred control (disabled, inside a disabled fieldset) is never invalid, even with a custom error.
    const invalid = !isBarredFromValidation(this, this.internals) && !this.internals.validity.valid;
    const startValue = Number.isFinite(this.start)
      ? finiteRange(this.start, startBounds.min, startBounds.min, startBounds.max)
      : undefined;
    const endValue = Number.isFinite(this.end)
      ? finiteRange(this.end, endBounds.min, endBounds.min, endBounds.max)
      : undefined;
    const startValueText =
      startValue === undefined ? undefined : callerFormattedOptionalText(this.valueFormatter, [startValue, 'start'], () => undefined);
    const endValueText =
      endValue === undefined ? undefined : callerFormattedOptionalText(this.valueFormatter, [endValue, 'end'], () => undefined);
    return html`
      ${this.presets.length > 0
        ? html`<div part="presets">
            ${this.presetRows.map((preset) => {
              const active = preset === this._appliedPreset;
              return html`<button
                part="preset-button"
                type="button"
                ?disabled=${this.effectiveDisabled}
                aria-pressed=${active ? 'true' : 'false'}
                ?data-active=${active}
                @click=${() => this.applyPreset(preset)}
              >
                ${preset.label}
              </button>`;
            })}
          </div>`
        : nothing}
      <div
        part="base"
        role="group"
        aria-label=${hostAriaLabel(this) ?? nothing}
        @pointerdown=${this.onBasePointerDown}
      >
        <div part="track"></div>
        <div
          part="range"
          style=${styleMap({ 'inset-inline-start': `${startPct}%`, 'inline-size': `${Math.max(0, endPct - startPct)}%` })}
        ></div>
        <div
          part="handle-start"
          role="slider"
          tabindex=${this.effectiveDisabled ? '-1' : '0'}
          aria-label=${this.startLabel === '' ? '' : normalizeLabel(this.startLabel) ?? this.localize('rangeStart')}
          aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
          aria-invalid=${invalid ? 'true' : 'false'}
          aria-valuemin=${startBounds.min}
          aria-valuemax=${startBounds.max}
          aria-valuenow=${startValue ?? nothing}
          aria-valuetext=${startValueText ?? nothing}
          ?data-at-domain-start=${startPct === 0}
          ?data-at-domain-end=${startPct === 100}
          style=${styleMap({ 'inset-inline-start': `${startPct}%` })}
          @pointerdown=${(e: PointerEvent) => this.onPointerDown('start', e)}
          @keydown=${(e: KeyboardEvent) => this.onKeyDown('start', e)}
          @keyup=${(e: KeyboardEvent) => this.onKeyUp(e)}
          @focus=${this.onHandleFocus}
          @blur=${this.onHandleBlur}
        ></div>
        <div
          part="handle-end"
          role="slider"
          tabindex=${this.effectiveDisabled ? '-1' : '0'}
          aria-label=${this.endLabel === '' ? '' : normalizeLabel(this.endLabel) ?? this.localize('rangeEnd')}
          aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
          aria-invalid=${invalid ? 'true' : 'false'}
          aria-valuemin=${endBounds.min}
          aria-valuemax=${endBounds.max}
          aria-valuenow=${endValue ?? nothing}
          aria-valuetext=${endValueText ?? nothing}
          ?data-at-domain-start=${endPct === 0}
          ?data-at-domain-end=${endPct === 100}
          style=${styleMap({ 'inset-inline-start': `${endPct}%` })}
          @pointerdown=${(e: PointerEvent) => this.onPointerDown('end', e)}
          @keydown=${(e: KeyboardEvent) => this.onKeyDown('end', e)}
          @keyup=${(e: KeyboardEvent) => this.onKeyUp(e)}
          @focus=${this.onHandleFocus}
          @blur=${this.onHandleBlur}
        ></div>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-time-range': LyraTimeRange;
  }
}
