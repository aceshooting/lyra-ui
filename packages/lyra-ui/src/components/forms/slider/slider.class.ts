import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { hostAriaLabel } from '../../../internal/a11y.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { RangeDragController, rangePointerRatio, nearestRangeEnd, rangeKeyAction } from '../../../internal/range-drag.js';
import type { RangeDragState } from '../../../internal/range-drag.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { installFormControlLabelSupport } from '../../../internal/form-control-labels.js';
import { FormControlController, reflectFormName } from '../../../internal/form-control-controller.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { styleMap, type StyleInfo } from '../../../internal/style-map.js';
import { property, state } from 'lit/decorators.js';
import { guard } from 'lit/directives/guard.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { LyraFormControlElement } from '../../../internal/form-control-element.js';
import {
  getFormOwner,
  isBarredFromValidation,
  setFormOwner,
  type FormOwnerValue,
  isLiveDisabled,
} from '../../../internal/form-associated.js';
import { VALIDITY_ANCHOR } from '../../../internal/anchored-validity.js';
import { setCustomState, syncValidityStates } from '../../../internal/custom-states.js';
import { falseDefaultBooleanConverter, literalSetConverter, blankNumberConverter } from '../../../internal/converters.js';
import { sizes } from '../../../internal/sizes.styles.js';
import type { LyraLabelDisplay, LyraLabelPlacement, LyraSize } from '../../../internal/variants.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';
import {
  finiteInterpolate,
  finiteNumber,
  finiteRange,
  finiteRatio,
} from '../../../internal/numbers.js';
import { clampSteppedValue } from '../../../internal/step-value.js';
import { styles } from './slider.styles.js';
import { formatChartValue } from '../../../internal/chart-number-format.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import { mayRestoreHostFocus, shadowFocusTarget } from '../../../internal/active-element.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { acquireResolvedAriaRelationship, type ResolvedAriaRelationshipLease } from '../../../internal/aria-controls.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import { projectFrozenRows, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { callerFormattedOptionalText } from '../../../internal/caller-format.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_rangeEnd, LYRA_DEFAULT_rangeStart, LYRA_DEFAULT_sliderLabel } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_fieldRequired } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

installFormControlLabelSupport();

/** Upper bound on the number of `step` intervals `with-markers` will draw.
 *  A legitimate fractional step (`step="1e-7"` over `[0, 1]`) implies ten
 *  million ticks, which would be indistinguishable visually and would hang
 *  the page while it built the nodes — beyond this ceiling the tick grid is
 *  dropped entirely rather than half-drawn. */
const MAX_MARKER_INTERVALS = 100;

/** Upper bound on the `marks` entries read per render, so a sparse or hostile array cannot stall it. */
const MAX_MARKS = 10_000;

type MarkPosition = { percent: number; label: string | undefined };

/** Blank `min-value`/`max-value` attributes keep the declared defaults, in the live property and
 *  in the captured reset default alike. */
const MIN_VALUE_CONVERTER = blankNumberConverter(0);
const MAX_VALUE_CONVERTER = blankNumberConverter(50);

const LABEL_ID = 'slider-label';

/** The value axis. `'horizontal'` maps values to the inline axis (mirroring
 *  under RTL), `'vertical'` to the block axis with the domain minimum at the
 *  block end. */
export type SliderOrientation = LyraOrientation;

const SLIDER_ORIENTATION = literalSetConverter<SliderOrientation>(
  ['horizontal', 'vertical'],
  'horizontal',
);

/** Side of a handle used for its focus/drag tooltip. */
export type SliderTooltipPlacement = 'top' | 'right' | 'bottom' | 'left';

const SLIDER_TOOLTIP_PLACEMENT = literalSetConverter<SliderTooltipPlacement>(
  ['top', 'right', 'bottom', 'left'],
  'top',
);

const SLIDER_TOOLTIP = literalSetConverter<'top' | 'bottom' | 'none'>(['top', 'bottom', 'none'], 'none');

/** Which handle a value belongs to: the single thumb of a plain slider, or
 *  one of the two handles of a `range` slider. */
export type SliderHandle = 'value' | 'min' | 'max';

/** Text used by the optional visible readout. */
export type SliderValueDisplay = 'numeric' | 'formatted';
/** Places the optional readout beside the track or opposite the visible label. */
export type SliderValuePlacement = 'inline' | 'label';
/** One tick on an `lr-slider` scale, at any position, optionally labelled. */
export type LyraSliderMark = {
  /** Position in the slider's `min`..`max` domain; marks outside it are not drawn. */
  value: number;
  /** Visible text under the tick. Omit for an unlabelled tick. */
  label?: string | undefined;
};

/** Formats a finite, clamped slider value for `aria-valuetext` (and for the
 *  `with-tooltip` bubble); return a nullish value to omit `aria-valuetext`
 *  for that handle. The second argument identifies which handle is being
 *  formatted — `'value'` for a single-handle slider. */
export type SliderValueFormatter = (
  value: number,
  handle: SliderHandle,
) => string | null | undefined;

/** Payload of `lr-input`/`lr-change`. `value` is the value of the handle that
 *  moved and `handle` says which one that was; `minValue`/`maxValue` always
 *  carry both range-handle positions. */
export interface LyraSliderChangeDetail {
  value: number;
  minValue: number;
  maxValue: number;
  handle: SliderHandle;
}

export interface LyraSliderEventMap {
  input: InputEvent;
  change: Event;
  'lr-input': CustomEvent<LyraSliderChangeDetail>;
  'lr-change': CustomEvent<LyraSliderChangeDetail>;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-invalid': CustomEvent<null>;
}

type SliderDragState = RangeDragState<SliderHandle>;

class LyraSliderBase extends LyraFormControlElement<LyraSliderEventMap> {}

/**
 * `<lr-slider>` — a numeric range control (e.g. an LLM "temperature"
 * setting), form-associated. Its live `value` and reflected/reset `defaultValue` are numbers;
 * `valueAsNumber` remains a numeric alias and `valueAsString` preserves the library's former
 * string round-trip explicitly. A bare slider starts at `0`, matching the mapped contract rather
 * than silently choosing the domain midpoint.
 *
 * A primary-button press anywhere on the track (not just the thumb) jumps the thumb
 * to that point and continues the same gesture as a drag, matching native
 * `<input type=range>` click-to-seek. In `range` mode the click moves
 * whichever handle is nearer the clicked position.
 *
 * `range` turns the control into a two-handle selection between `minValue` and `maxValue`, which
 * default to `0` and `50`. When one handle crosses the other it pushes its sibling instead of
 * stopping, so the active thumb always follows the user's pointer/key. A named range submits two
 * same-name `FormData` entries in lower/upper order; a single slider submits one numeric string.
 *
 * `label`/`hint`/`errorText` plus their slots render visible form context. `with-label`/`with-hint`
 * are SSR presence hints only: hydrated instances also detect populated content automatically.
 * Every handle references visible error content before hint content through `aria-describedby`.
 * Host-root external descriptions precede that local guidance on every handle, including both
 * range handles, and follow live source replacement, removal and reconnection. Removing label,
 * hint, help-text or error-text safely removes the corresponding copy while preserving native
 * attribute-removal readback.
 * The `reference` slot supplies endpoint/unit context in the `references` part. All four text
 * regions wrap unbroken content within the slider's allocation in LTR and RTL instead of widening
 * it.
 *
 * @customElement lr-slider
 * @event input - Native event fired continuously while a user moves a handle.
 * @event change - Native event fired when a handle interaction commits.
 * @event lr-input - Fired continuously during an active drag or a
 *   keyboard step (including OS key-repeat while a key is held), mirroring
 *   native `<input type=range>`'s own `input` event.
 *   `detail: { value, minValue, maxValue, handle }`.
 * @event lr-change - Fired once an interaction commits: on pointerup for a
 *   drag, or on keyup or ordinary blur for a keyboard step — so a single Arrow/Home/End/
 *   PageUp/PageDown press fires both `lr-input` and `lr-change`,
 *   mirroring how native `<input type=range>` fires `change` on every
 *   committed step too. `detail: { value, minValue, maxValue, handle }`.
 *   Disablement or readonly cancels an unfinished gesture without reverting its live value.
 * @event focus - Native focus relayed once from the focused thumb.
 * @event blur - Native blur relayed once from the thumb losing focus.
 * @event lr-invalid - The slider failed a validity check. Cancelable: calling `preventDefault()`
 * also cancels the native `invalid` event behind it, suppressing the browser's own validation
 * bubble so an app can present the failure its own way.
 * @slot label - Rich visible label content, appended after the plain `label` property.
 * @slot hint - Rich hint content, rendered after the plain-text `hint`.
 * @slot help-text - Shoelace-compatible alias for the `hint` slot.
 * @slot error - Rich error content, replacing the plain-text `errorText` property.
 * @slot reference - Endpoint or unit references rendered beside the track.
 * @csspart base - Compatibility name on the interactive track row; use `slider`.
 * @csspart slider - Interactive track row. It is the same node as `base`.
 * @csspart form-control - Shoelace-compatible name on the same interactive row.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field
 *   label, the same as the `lr-input` and `lr-select` label size. `1em` follows the surrounding size.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=var(--lr-color-text)] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default the slider row gap, `--lr-slider-gap`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @csspart form-control-label - Shoelace-compatible name on the visible label.
 * @csspart form-control-input - Shoelace-compatible name on the interactive track row.
 * @csspart form-control-help-text - Shoelace-compatible name on the hint region.
 * @csspart input - Shoelace-compatible name on the interactive track row.
 * @csspart label - Visible label content.
 * @csspart references - Wrapper for the `reference` slot.
 * @csspart control - The row wrapping the track and the optional value readout. Carries
 *   `role="group"` (named from `label`/`aria-label`) in `range` mode, so the two handles are
 *   announced as one control.
 * @csspart track - The full-length background line.
 * @csspart indicator - The filled portion of the track: from `min` up to the current value, or
 *   between the two handles in `range` mode.
 * @csspart markers - The tick-mark container rendered when `with-markers` is set.
 * @csspart marker - One `step`-grid tick mark.
 * @csspart marks - The container for `marks`, rendered when at least one mark is in range.
 * @csspart mark - One tick from `marks`.
 * @csspart mark-label - The visible label of a labelled mark. Decorative (`aria-hidden`): the
 *   handle's `aria-valuetext` already conveys the value.
 * @csspart mark-label-thinned - Also carried by a mark label hidden to prevent overlap with a
 *   visible label.
 * @csspart thumb - A draggable handle (`role="slider"`). Present on every handle, including
 *   both range handles.
 * @csspart thumb-min - The lower handle in `range` mode (also carries `thumb`).
 * @csspart thumb-max - The upper handle in `range` mode (also carries `thumb`).
 * @csspart tooltip - The live value bubble rendered per handle when `with-tooltip` is set.
 * @csspart tooltip__tooltip - Upstream alias on the tooltip bubble.
 * @csspart tooltip__content - Tooltip text wrapper.
 * @csspart tooltip__body - Web Awesome-named alias on the same node as `tooltip__content`.
 * @csspart tooltip__arrow - Decorative tooltip arrow.
 * @csspart tooltip-visible - Added to `tooltip` while that handle is focused or being dragged.
 * @csspart value - The visible readout, rendered when `with-value` is true.
 * @csspart label-row - Label and readout row, rendered with withValue and valuePlacement="label".
 * @csspart error - The error region, hidden while neither `errorText` nor the `error` slot has content.
 * @csspart hint - The hint region, hidden while neither `hint` nor the `hint` slot has content.
 * @method focus - Focuses the first thumb, or the lower thumb in range mode.
 * @method blur - Blurs whichever thumb currently owns focus.
 * @method click - Activates the first thumb.
 * @method stepUp - Silently increments the focused thumb (or the single/lower thumb) by `step`.
 * @method stepDown - Silently decrements the focused thumb (or the single/lower thumb) by `step`.
 * @method getForm - Returns the resolved form owner.
 * @method checkValidity - Returns whether custom constraint validation currently passes.
 * @method reportValidity - Reports validity through the browser's validation UI.
 * @method setCustomValidity - Sets or clears a caller-supplied validation message.
 * @cssprop [--lr-slider-gap=var(--lr-space-s)] - Gap between the track row, value, label,
 * references, and hint as they wrap.
 * @cssprop [--lr-slider-track-length=var(--lr-size-10rem)] - Block size of the vertical track
 *   row including its endpoint space. A horizontal track row fills its inline allocation.
 * @cssprop [--lr-slider-row-size=calc(var(--lr-form-control-height) * 0.6)] - Cross-axis extent of
 * the control's interactive row: its block size when horizontal, its inline size when vertical.
 * Scales off the shared form-control ladder, so a size tier moves it without a per-tier rule.
 * @cssprop [--lr-slider-thumb-size=calc(var(--lr-form-control-height) * 0.4)] - Diameter of each
 *   draggable handle, derived from the `size` tier's shared control height. The transparent drag
 *   area around it never drops below 1.75rem/28px, whatever this is set to.
 * @cssprop [--lr-slider-track-thickness=calc(var(--lr-slider-thumb-size) * 0.25)] - Thickness of
 *   the track, the filled indicator and (scaled from it) the `with-markers` ticks.
 * @cssprop [--lr-slider-track-bg=var(--lr-color-border)] - Unfilled track color; takes precedence
 *   over the `--track-color-inactive` alias.
 * @cssprop [--lr-slider-indicator-bg=var(--lr-color-brand)] - Filled indicator color; takes
 *   precedence over the `--track-color-active` alias.
 * @cssprop [--lr-slider-marker-bg=var(--lr-color-surface)] - Tick-mark color for `with-markers`.
 * @cssprop [--lr-slider-mark-bg=var(--lr-slider-marker-bg)] - Tick color for `marks`.
 * @cssprop [--lr-slider-mark-label-font-size=var(--lr-font-size-xs)] - Mark label font size.
 * @cssprop [--lr-slider-mark-label-color=var(--lr-color-text-quiet)] - Mark label color.
 * @cssprop [--lr-slider-mark-label-gap=var(--lr-space-xs)] - Minimum space between two visible
 *   mark labels.
 * @cssprop [--lr-slider-thumb-bg=var(--lr-color-brand)] - Resting thumb background.
 * @cssprop [--lr-slider-thumb-border-color=var(--lr-color-surface)] - Resting thumb border.
 * @cssprop [--lr-slider-thumb-border-width=var(--lr-border-width-medium)] - Thumb border width.
 * @cssprop [--lr-slider-thumb-shadow=var(--lr-shadow-s)] - Thumb elevation in every state; the hover
 *   and press rings are appended to it, so remove it with a transparent shadow (`0 0 transparent`)
 *   rather than `none`.
 * @cssprop [--lr-slider-value-color=var(--lr-color-text-quiet)] - Text color of the `value` readout.
 * @cssprop [--lr-slider-value-font-family=inherit] - Font family of the `value` readout.
 * @cssprop [--lr-slider-thumb-hover-ring-color=var(--lr-color-brand-quiet)] - Thumb ring while
 * hovered.
 * @cssprop [--lr-slider-thumb-active-ring-color=var(--lr-slider-thumb-hover-ring-color)] - Thumb
 * ring while pressed.
 * @cssprop --thumb-size - Shoelace alias setting both thumb dimensions.
 * @cssprop --thumb-width - Upstream thumb inline size.
 * @cssprop --thumb-height - Upstream thumb block size.
 * @cssprop --track-height - Shoelace alias for track thickness.
 * @cssprop --track-size - Web Awesome alias for track thickness.
 * @cssprop --track-color-active - Filled indicator color.
 * @cssprop --track-color-inactive - Resting track color.
 * @cssprop --track-active-offset - Additional indicator offset along the value axis (toward the inline end, or up when vertical).
 * @cssprop --tooltip-offset - Shoelace tooltip distance alias.
 * @cssprop [--lr-slider-tooltip-distance=8] - Numeric CSS-pixel distance written by the
 *   `tooltipDistance` property for the internal tooltip-placement calculation.
 * @cssprop --marker-width - Marker inline size.
 * @cssprop --marker-height - Marker block size.
 * @cssprop [--lr-form-control-required-content=' *'] - The required marker appended to
 * `form-control-label` while `required` is set. Set it to `''` to suppress the marker, or to any
 * other quoted string (`' (required)'`, a localized word) to replace it.
 * @cssprop [--lr-form-control-required-color=var(--lr-color-danger)] - Required-marker color,
 * themeable independently of error text and invalid borders.
 * @cssprop [--lr-form-control-required-offset=0] - Inline space between the label text and the
 * required marker.
 * @cssstate disabled - The control is disabled directly or by a fieldset.
 * @cssstate dragging - At least one pointer drag is active.
 * @cssstate focused - One of the thumbs owns focus.
 * @cssstate required - The `required` form flag is set.
 * @cssstate optional - The `required` form flag is not set.
 * @cssstate valid - The slider has no custom validity error.
 * @cssstate invalid - The slider has a custom validity error.
 * @cssstate user-valid - Valid after user interaction (dragging, keying, blurring a thumb),
 * `reportValidity()`, or a submission attempt. Not after a silent `checkValidity()` alone.
 * @cssstate user-invalid - Invalid after that same interaction or interactive validation. Not
 * after a silent `checkValidity()` alone.
 * @status stable
 * @since 4.0.0
 */
export class LyraSlider extends LyraSliderBase {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    rangeEnd: LYRA_DEFAULT_rangeEnd,
    rangeStart: LYRA_DEFAULT_rangeStart,
    sliderLabel: LYRA_DEFAULT_sliderLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraSlider>[] {
    return [currentValidityValidator('required', 'disabled', 'value', 'min', 'max', 'step')];
  }
  static formAssociated = true;
  static override styles = [LyraElement.styles, sizes, styles];

  // These accessors sanitize the live value synchronously when a range
  // setting changes. Keeping the properties `noAccessor` prevents Lit's
  // default async field setter from leaving `.value`, `.valueAsNumber`, and
  // ElementInternals' form value disagreeing until the next update flush.
  static override properties = {
    customError: { attribute: 'custom-error', reflect: true, noAccessor: true },
    value: { attribute: false, noAccessor: true },
    // A blank or absent attribute arrives as `null`; the setter owns reflection.
    defaultValue: {
      attribute: 'value',
      converter: blankNumberConverter(null),
      reflect: true,
      noAccessor: true,
    },
    name: { reflect: true, noAccessor: true },
    required: { type: Boolean, reflect: true, noAccessor: true },
    disabled: { type: Boolean, reflect: true, noAccessor: true },
    min: { converter: blankNumberConverter(0), noAccessor: true },
    max: { converter: blankNumberConverter(100), noAccessor: true },
    step: { converter: blankNumberConverter(1), noAccessor: true },
    // Same reasoning: `range` decides whether this control contributes to
    // FormData at all, and `minValue`/`maxValue` are read back synchronously
    // by consumers right after assignment.
    range: { type: Boolean, reflect: true, noAccessor: true },
    minValue: { converter: MIN_VALUE_CONVERTER, attribute: 'min-value', noAccessor: true },
    maxValue: { converter: MAX_VALUE_CONVERTER, attribute: 'max-value', noAccessor: true },
    size: { reflect: true },
  };

  /**
   * Control size, on the library's shared ladder. Accepts both spellings of every tier —
   * `2xs`/`xs`/`s`/`m`/`l`/`xl` and Web Awesome's `small`/`medium`/`large` — so migrating either way
   * is a tag rename. Scales the track, the filled indicator, the tick marks and the handles off the
   * same `--lr-form-control-*` values `<lr-input>`/`<lr-select>`/`<lr-button>` use, so controls of
   * one `size` line up in a row. The handle's transparent drag area keeps its own 1.75rem/28px
   * floor at every tier, so a small slider is still a conformant pointer target.
   */
  size: LyraSize = 'm';

  private internals: ElementInternals;
  private validityController: FormControlController;
  /** Caller-supplied constraint-validation message.
   * @default null */
  declare customError: string | null;
  private _value = 0;
  private _defaultValue = 0;
  private _valueDirty = false;
  private settingDefaultValue = false;
  private reflectingDefaultValue = false;
  private _name: string | null = null;
  private _required = false;
  private _disabled = false;
  private _fieldsetDisabled = false;
  @state() private _hasInteracted = false;
  private _min = 0;
  private _max = 100;
  private _step = 1;
  private _range = false;
  private _minValue = 0;
  private _maxValue = 50;
  private _minValueDirty = false;
  private _maxValueDirty = false;
  private applyingRangeValueAttribute = false;
  private _defaultMinValue = 0;
  private _defaultMaxValue = 50;
  private pendingValueBatch?: {
    value: number;
    min: number;
    max: number;
    lastRange?: 'min' | 'max';
  };

  /** Preserve pre-normalization inputs until the entire reactive batch has supplied its domain. */
  private captureValueBatch(): NonNullable<LyraSlider['pendingValueBatch']> {
    if (!this.pendingValueBatch) {
      this.pendingValueBatch = { value: this._value, min: this._minValue, max: this._maxValue };
      this.requestUpdate();
    }
    return this.pendingValueBatch;
  }

  constructor() {
    super();
    this.validityController = new FormControlController(this, {
      invalid: (init) => this.emit('lr-invalid', null, init),
      interacted: this.markInteracted,
      customError: () => this.validityController.customValidityMessage,
    });
    this.internals = this.validityController.formInternals;
    this.internals.setFormValue('0', '0');
    this.addEventListener('input', this.markInteracted);
    this.addEventListener('change', this.markInteracted);
    this.addEventListener('focusout', this.markFocusoutInteracted);
    this.syncValidityStates();
  }

  /** Live numeric value. String writes remain accepted as a source-compatible input path, but
   * reads are always finite numbers; use `valueAsString` when a string round-trip is desired.
   * Assignments in one reactive batch settle against its final min/max/step at updateComplete,
   * so value-first Lit bindings retain fractions. Immediate reads use the current domain.
   * @default 0 */
  get value(): number {
    return this._value;
  }
  set value(next: number | string) {
    const old = this._value;
    if (!this.settingDefaultValue) this._valueDirty = true;
    const raw = finiteNumber(Number(next), this.defaultNumericValue());
    this.captureValueBatch().value = raw;
    this._value = this.clampValue(raw);
    this.syncFormValue();
    this.requestUpdate('value', old);
  }

  /** Reflected numeric reset default, sourced from the `value` content attribute. `null`, a
   * removed attribute and a blank attribute all mean `0`; writing `null` removes the attribute,
   * and an attribute that already reads as the default is left as authored.
   * @default 0 */
  get defaultValue(): number {
    return this._defaultValue;
  }
  set defaultValue(next: number | string | null) {
    if (this.reflectingDefaultValue) return;
    const old = this._defaultValue;
    this._defaultValue = next == null
      ? 0
      : finiteNumber(Number(next), 0);
    const current = this.getAttribute('value');
    const blank = current === null || current.trim() === '';
    const matches = next == null ? blank : !blank && Number(current) === this._defaultValue;
    if (!matches) {
      this.reflectingDefaultValue = true;
      try {
        if (next == null) this.removeAttribute('value');
        else this.setAttribute('value', String(this._defaultValue));
      } finally {
        this.reflectingDefaultValue = false;
      }
    }
    if (!this._valueDirty) this.restoreLiveValueFromDefault();
    // The synchronous write above owns reflection; a queued one would recreate a removed attribute.
    this.requestUpdate('defaultValue', old, { reflect: false });
  }

  /** Numeric compatibility alias for `value`.
   * @default 0 */
  get valueAsNumber(): number {
    return this.value;
  }
  set valueAsNumber(next: number) {
    this.value = next;
  }

  /** Explicit string compatibility accessor retained for integrations that serialize eagerly.
   * @default '0' */
  get valueAsString(): string {
    return String(this.value);
  }
  set valueAsString(next: string) {
    this.value = next;
  }

  /** Submitted form-data key. A null/empty name omits the control from submission.
   * @default null */
  get name(): string | null {
    return this._name;
  }
  set name(next: string | null) {
    const old = this._name;
    this._name = next || null;
    reflectFormName(this, this._name);
    this.syncFormValue();
    this.requestUpdate('name', old);
  }

  /** Whether the control participates in the required form-state vocabulary. A slider always
   * has a numeric value, so this flag does not by itself make the control invalid.
   * @default false */
  get required(): boolean {
    return this._required;
  }
  set required(next: boolean) {
    const old = this._required;
    this._required = Boolean(next);
    this.toggleAttribute('required', this._required);
    this.updateValidity();
    this.requestUpdate('required', old);
  }

  /** Prevents focus, user edits, and form submission.
   * @default false */
  get disabled(): boolean {
    return this._disabled;
  }
  set disabled(next: boolean) {
    const old = this._disabled;
    this._disabled = Boolean(next);
    this.toggleAttribute('disabled', this._disabled);
    this._fieldsetDisabled =
      this.validityController?.fieldsetDisabled(this._fieldsetDisabled) ?? this._fieldsetDisabled;
    if (this._disabled) {
      this.pendingKeyHandle = null;
      this.abortActiveDrags();
    }
    this.syncInteractionStates();
    // Disabling bars constraint validation, so the validity states are republished here rather than
    // left matching `:state(invalid)` on a control the browser will never enforce.
    this.syncValidityStates();
    this.requestUpdate('disabled', old);
  }

  /** Whether the slider is disabled, either through its own `disabled` or an ancestor disabled `<fieldset>`. */
  get effectiveDisabled(): boolean {
    return this.disabled || this._fieldsetDisabled;
  }

  get form(): HTMLFormElement | null {
    return getFormOwner(this.internals);
  }
  set form(owner: FormOwnerValue) {
    setFormOwner(this, owner);
  }

  /** Lower domain bound.
   * @default 0 */
  get min(): number {
    return this._min;
  }
  set min(next: number) {
    this.captureValueBatch();
    const old = this._min;
    this._min = finiteNumber(next, 0);
    this.requestUpdate('min', old);
    this.sanitizeCurrentValue();
  }

  /** Upper domain bound.
   * @default 100 */
  get max(): number {
    return this._max;
  }
  set max(next: number) {
    this.captureValueBatch();
    const old = this._max;
    this._max = finiteNumber(next, 100);
    this.requestUpdate('max', old);
    this.sanitizeCurrentValue();
  }

  /** Step-grid interval; non-positive values select the unstepped mode, where the arrow keys move
   *  by a hundredth of the span (PageUp/PageDown by a tenth), even when the span exceeds
   *  `Number.MAX_VALUE`, and `stepUp()`/`stepDown()` do nothing.
   * @default 1 */
  get step(): number {
    return this._step;
  }
  set step(next: number) {
    this.captureValueBatch();
    const old = this._step;
    // A zero/negative step is retained as an explicit "unstepped" mode;
    // invalid/non-finite input follows the same safe path without poisoning
    // the current value with NaN. Removing the attribute restores the mapped
    // default instead of being mistaken for an explicit zero.
    this._step = next == null ? 1 : finiteRange(next, 0, 0);
    this.requestUpdate('step', old);
    this.sanitizeCurrentValue();
  }

  /** Two-handle mode: the control selects the span between `minValue` and
   *  `maxValue` instead of a single number. See the class doc for what this
   *  means for form submission.
   * @default false */
  get range(): boolean {
    return this._range;
  }
  set range(next: boolean) {
    const old = this._range;
    this._range = Boolean(next);
    this.requestUpdate('range', old);
    this.syncFormValue();
  }

  /** Read-only upstream alias indicating whether two handles are active.
   * @default false */
  get isRange(): boolean {
    return this.range;
  }

  /** The lower handle's value in `range` mode. Crossing pushes the upper handle.
   * @default 0 */
  get minValue(): number {
    return this._minValue;
  }
  set minValue(next: number) {
    const batch = this.captureValueBatch();
    batch.min = finiteNumber(next, 0);
    batch.lastRange = 'min';
    const old = this._minValue;
    if (!this.applyingRangeValueAttribute) this._minValueDirty = true;
    this._minValue = this.clampValue(finiteNumber(next, 0));
    if (this._minValue > this._maxValue) {
      const oldMax = this._maxValue;
      this._maxValue = this._minValue;
      if (!this.applyingRangeValueAttribute) this._maxValueDirty = true;
      this.requestUpdate('maxValue', oldMax);
    }
    this.syncFormValue();
    this.requestUpdate('minValue', old);
  }

  /** The upper handle's value in `range` mode. Crossing pushes the lower handle.
   * @default 50 */
  get maxValue(): number {
    return this._maxValue;
  }
  set maxValue(next: number) {
    const batch = this.captureValueBatch();
    batch.max = finiteNumber(next, 50);
    batch.lastRange = 'max';
    const old = this._maxValue;
    if (!this.applyingRangeValueAttribute) this._maxValueDirty = true;
    this._maxValue = this.clampValue(finiteNumber(next, 50));
    if (this._maxValue < this._minValue) {
      const oldMin = this._minValue;
      this._minValue = this._maxValue;
      if (!this.applyingRangeValueAttribute) this._minValueDirty = true;
      this.requestUpdate('minValue', oldMin);
    }
    this.syncFormValue();
    this.requestUpdate('maxValue', old);
  }

  /** Accessible-name fallback for the slider when the host has no `aria-label`, used when no
   *  visible label context exists around it (e.g. no wrapping `<label>` or adjacent heading).
   *  The resolved name is set on the interactive `role="slider"` element — or, in `range` mode,
   *  on the `role="group"` wrapping both handles, since each handle then owns its own
   *  start/end name. A host attribute wins by presence, including an explicitly empty value that
   *  suppresses visible-label linkage; a whitespace-only one is ignored. With neither a
   *  host `aria-label` nor this property, the localized generic `sliderLabel` message applies so
   *  the focusable thumb is never nameless (the same pattern as `<lr-input>`/`<lr-textarea>`'s
   *  built-in generic labels). */
  @property() label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true }) labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column of
   * `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * Horizontal sliders only: a vertical slider keeps the label above.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true, useDefault: true }) labelPlacement: LyraLabelPlacement = 'top';

  /** Plain-text description of what the slider controls, rendered below the track and wired to
   *  every handle through `aria-describedby`. Use the `hint` slot instead for rich content. */
  @property() hint = '';

  /** Shoelace-compatible spelling of `hint`; `hint` wins when both are supplied. */
  @property({ attribute: 'help-text' }) helpText = '';

  /** Plain-text error associated with every handle; rich content can use the `error` slot. */
  @property({ attribute: 'error-text' }) errorText = '';

  /** SSR presence hint for visible label chrome. Hydrated instances also inspect slot content. */
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;

  /** SSR presence hint for hint chrome. Hydrated instances also inspect both hint slots. */
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;

  /** Focuses the first thumb after the first client render. */
  @property({ type: Boolean }) override autofocus = false;

  /** Origin of the single-slider indicator. The fill spans between this value and `value`. */
  @property({ converter: blankNumberConverter(undefined), attribute: 'indicator-offset' }) indicatorOffset?: number;

  /** Which axis carries the value. `'vertical'` also switches the primary keys to
   *  ArrowUp/ArrowDown and exposes `aria-orientation="vertical"`. */
  @property({ reflect: true, converter: SLIDER_ORIENTATION }) orientation: SliderOrientation = 'horizontal';

  /** Whether the value is displayed but not changeable. Unlike `disabled`, a read-only slider
   *  stays focusable and fully legible, and still submits its value.
   *  Becoming readonly cancels unfinished gestures, preserving their live value.
   *  @default false */
  @property({ type: Boolean, reflect: true }) readonly = false;

  override requestUpdate(...args: Parameters<LyraElement['requestUpdate']>): void {
    // Lit calls this synchronously for a property write, before a later pointer/key completion.
    if (args[0] === 'readonly' && this.readonly) {
      this.pendingKeyHandle = null;
      this.abortActiveDrags();
    }
    super.requestUpdate(...args);
  }

  /** Whether to draw a tick mark at every `step` position along the track. */
  @property({ type: Boolean, attribute: 'with-markers' }) withMarkers = false;

  /**
   * Ticks at arbitrary positions, each optionally labelled (hours, years, thresholds). Positions are
   * logical, so the scale mirrors under RTL with the track. Horizontal labels shift inward as
   * needed to fit the allocated track row, and labels wider than the row use an ellipsis. Labels
   * are thinned using their fitted positions, giving priority to the domain endpoints on a
   * horizontal scale. Labels are decorative; use `valueFormatter` so `aria-valuetext` carries
   * the same wording. Independent of `with-markers`, which draws the unlabelled `step` grid. Only
   * the first 10 000 entries are read, as own data properties: an accessor-backed `value` or
   * `label` is ignored. The projection is reused while the array and the domain are unchanged, so
   * assign a new array to change the marks.
   * @default []
   */
  @property({ attribute: false }) marks: readonly LyraSliderMark[] = [];

  private observedMarks?: HTMLElement;
  private observedMarkLabels: HTMLElement[] = [];
  private readonly markObserver = new OwnedResizeObserver(this, () => this.thinMarkLabels());

  /** Whether to show a live value bubble beside each focused or dragged handle. */
  @property({ type: Boolean, attribute: 'with-tooltip' }) withTooltip = false;

  /** Physical side of the handle on which the tooltip is placed. An unknown value means `top`. */
  @property({ reflect: true, attribute: 'tooltip-placement', converter: SLIDER_TOOLTIP_PLACEMENT })
  tooltipPlacement: SliderTooltipPlacement = 'top';

  /** Gap between a handle and its tooltip, measured in CSS pixels. */
  @property({ converter: blankNumberConverter(8), attribute: 'tooltip-distance' }) tooltipDistance = 8;

  /** Shoelace-compatible tooltip switch. `none` hides; top/bottom also set the placement. Lyra
   *  defaults to `none`, unlike `<sl-range>`'s `top`; the migration codemod inserts `tooltip="top"`,
   *  while a manual tag rename must set it explicitly to preserve Shoelace's default. An unknown
   *  value means `none`.
   * @default 'none' */
  @property({ converter: SLIDER_TOOLTIP }) tooltip: 'top' | 'bottom' | 'none' = 'none';

  /** Optional human-readable formatter for a handle's `aria-valuetext` (and
   *  its `with-tooltip` bubble). It receives the same finite, clamped number
   *  exposed through `aria-valuenow` plus the handle it belongs to; leaving
   *  it unset preserves the existing numeric `aria-valuetext`. Return
   *  `null`/`undefined` to omit the attribute. A formatter that throws keeps the numeric text. */
  @property({ attribute: false }) valueFormatter?: SliderValueFormatter;

  /** Shoelace-compatible single-argument tooltip formatter. A formatter that throws keeps the
   *  numeric text. */
  @property({ attribute: false }) tooltipFormatter?: (value: number) => string;

  /** Renders the visible value readout (`part="value"`). `with-value="false"` is accepted as off. */
  @property({ type: Boolean, attribute: 'with-value', converter: falseDefaultBooleanConverter }) withValue = false;

  /** Visible readout text. `formatted` reuses valueFormatter (then tooltipFormatter when absent)
   * for each handle, with localized numeric fallback for nullish results. The numeric default
   * preserves the existing withValue contract. Does not change ARIA, tooltip or event behavior. */
  @property({ attribute: 'value-display' }) valueDisplay: SliderValueDisplay = 'numeric';

  /** Position of the withValue readout. `label` places it at the inline end of a separate label
   * row without including its text in the control's accessible name. */
  @property({ attribute: 'value-placement' }) valuePlacement: SliderValuePlacement = 'inline';

  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }
  private get hasReferenceSlot(): boolean { return this.slotPresence.has('reference'); }

  private readonly dragController = new RangeDragController<SliderHandle>(
    this, (event) => this.onPointerMove(event), (event) => this.onPointerUp(event),
  );
  private get drags() { return this.dragController.active; }
  /** The owner realm and handle of the pending autofocus frame, if any. */
  private autofocusFrame?: { owner: Window; handle: number };
  /** The handle whose keyboard interaction has an uncommitted change pending,
   *  or `null`. Also names the handle the eventual `lr-change` reports. */
  private pendingKeyHandle: SliderHandle | null = null;
  /** The focused handle, tracked only to decide tooltip visibility. */
  private focusedHandle: SliderHandle | null = null;
  private rangeFocusTransfer?: { origin: Element; target: SliderHandle };
  private rangeFocusGeneration = 0;
  private externalDescriptionLease?: ResolvedAriaRelationshipLease;
  /** Second handle's lease while `range` -- a two-handle slider has no single "the thumb" a host
   *  `aria-describedby` could bind to, so both handles pick up the same external description. */
  private externalDescriptionLeaseMax?: ResolvedAriaRelationshipLease;

  private syncExternalDescription(): void {
    const primary = this.isConnected ? (this.range ? this.handleElement('min') : this.firstThumb()) : null;
    if (!primary) {
      this.externalDescriptionLease?.release();
      this.externalDescriptionLease = undefined;
    } else if (this.externalDescriptionLease) {
      this.externalDescriptionLease.update(primary);
    } else {
      this.externalDescriptionLease = acquireResolvedAriaRelationship(this, primary, 'aria-describedby');
    }

    const secondary = this.isConnected && this.range ? this.handleElement('max') : null;
    if (!secondary) {
      this.externalDescriptionLeaseMax?.release();
      this.externalDescriptionLeaseMax = undefined;
    } else if (this.externalDescriptionLeaseMax) {
      this.externalDescriptionLeaseMax.update(secondary);
    } else {
      this.externalDescriptionLeaseMax = acquireResolvedAriaRelationship(this, secondary, 'aria-describedby');
    }
  }

  private releaseExternalDescription(): void {
    this.externalDescriptionLease?.release();
    this.externalDescriptionLease = undefined;
    this.externalDescriptionLeaseMax?.release();
    this.externalDescriptionLeaseMax = undefined;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) {
      this.syncExternalDescription();
      // disconnectedCallback() released the marks observer; a moved slider re-arms it here.
      this.syncMarkLabels();
    }
    // Attribute reactions are not ordered consistently across engines while
    // a custom element upgrades. In WebKit the reflected `value` default can
    // be applied before `step`, which would snap `value="0.2"` to the initial
    // integer grid and leave it there after `step="0.1"` arrives. Once every
    // parsed attribute is available, re-derive an untouched live value from
    // its reset default on the final domain/grid. A script-written (dirty)
    // value is only re-clamped, so reconnecting never resets user state.
    if (this._valueDirty) this.sanitizeCurrentValue();
    else this.restoreLiveValueFromDefault();
    // Keep the raw range defaults until all domain/step attributes have
    // upgraded, for the same cross-engine ordering reason as scalar `value`.
    // Dirty handles survive reconnects; untouched handles are re-derived on
    // the final grid and therefore reset to the exact declarative numbers.
    if (!this._minValueDirty) this._minValue = this.clampValue(this._defaultMinValue);
    if (!this._maxValueDirty) this._maxValue = this.clampValue(this._defaultMaxValue);
    this.sanitizeHandles();
    this.syncFormValue();
    this.updateValidity();
    this.syncInteractionStates();
  }

  /**
   * `readonly` is a plain reactive property, and the platform reads its reflected *attribute* when
   * it answers `internals.willValidate` — so the barred recomputation behind the validity custom
   * states can only be correct once reflection has run. `disabled` has a hand-written setter that
   * already republishes synchronously; this covers the other barring channel.
   */
  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.pendingValueBatch) {
      this.sanitizeCurrentValue();
      this.pendingValueBatch = undefined;
    }
    if (!changed.has('range') || !this.hasUpdated) return;
    const active = shadowFocusTarget(this);
    if (active?.matches('[part~="thumb"]')) {
      const target = this.range ? 'min' : 'value';
      this.rangeFocusTransfer = {
        origin: active,
        target,
      };
      // Render the replacement handle's focused affordance in this same update. If Lit reuses the
      // focused node, calling focus() later emits no second focus event to repair this identity.
      this.focusedHandle = target;
      this.syncInteractionStates();
      this.rangeFocusGeneration++;
    }
    this.pendingKeyHandle = null;
    this.abortActiveDrags();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.syncExternalDescription();
    // The observer also watches the labels themselves, since typography can change at a fixed width.
    if (['marks', 'min', 'max', 'orientation', 'size'].some((key) => changed.has(key))) this.syncMarkLabels();
    if (changed.has('readonly')) this.syncValidityStates();
    if (!changed.has('range')) return;
    const transfer = this.rangeFocusTransfer;
    this.rangeFocusTransfer = undefined;
    if (!transfer) return;
    const generation = this.rangeFocusGeneration;
    this.scheduleAfterUpdate(() => {
      if (generation !== this.rangeFocusGeneration || !this.isConnected) return;
      if (!isLiveDisabled(this) && mayRestoreHostFocus(this, transfer.origin)) {
        this.handleElement(transfer.target)?.focus();
      }
      // Focus listeners can disconnect the slider or move focus to another thumb. Reconcile the
      // rendered affordance with its current owner without reviving a superseded transfer.
      if (generation !== this.rangeFocusGeneration || !this.isConnected) return;
      const active = shadowFocusTarget(this);
      const focused: SliderHandle | null = active === null ? null
        : active === this.handleElement('min') ? 'min'
          : active === this.handleElement('max') ? 'max'
            : active === this.firstThumb() ? 'value' : null;
      if (this.focusedHandle !== focused) {
        this.focusedHandle = focused;
        this.syncInteractionStates();
        this.requestUpdate();
      }
    }, 'slider-range-focus');
  }

  protected override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    if (!this.autofocus) return;
    const owner = this.ownerDocument.defaultView;
    if (!owner) return;
    const handle = owner.requestAnimationFrame(() => {
      if (this.autofocusFrame?.owner !== owner || this.autofocusFrame.handle !== handle) return;
      this.autofocusFrame = undefined;
      if (this.isConnected && this.ownerDocument.defaultView === owner && this.autofocus) this.focus();
    });
    this.autofocusFrame = { owner, handle };
  }

  override disconnectedCallback(): void {
    this.releaseExternalDescription();
    super.disconnectedCallback();
    // Mirror lr-multi-split/lr-time-range's cleanup: if the element is removed
    // mid-drag (or a pointercancel/alt-tab means pointerup never reaches
    // `window`), these window-level listeners would otherwise leak. The
    // transient tooltip state is reset for the same reason a reconnected
    // popover must not resume open at a stale position.
    this.rangeFocusGeneration++;
    this.rangeFocusTransfer = undefined;
    this.abortActiveDrags();
    this.pendingKeyHandle = null;
    this.focusedHandle = null;
    this.syncInteractionStates();
    this.cancelAutofocusFrame();
    this.markObserver.clear();
    this.observedMarks = undefined;
    this.observedMarkLabels = [];
    this.markPositionsCache = undefined;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.releaseExternalDescription();
    if (this.isConnected && this.hasUpdated) this.syncExternalDescription();
    // Adoption can happen while already disconnected, so do not rely on another disconnect to
    // retire work retained from the previous realm.
    this.rangeFocusGeneration++;
    this.rangeFocusTransfer = undefined;
    this.abortActiveDrags();
    this.pendingKeyHandle = null;
    this.focusedHandle = null;
    this.syncInteractionStates();
    this.cancelAutofocusFrame();
  }

  private cancelAutofocusFrame(): void {
    const autofocusFrame = this.autofocusFrame;
    this.autofocusFrame = undefined;
    if (autofocusFrame) autofocusFrame.owner.cancelAnimationFrame(autofocusFrame.handle);
  }

  override attributeChangedCallback(name: string, old: string | null, value: string | null): void {
    const isRangeValue = name === 'min-value' || name === 'max-value';
    if (isRangeValue) this.applyingRangeValueAttribute = true;
    try {
      super.attributeChangedCallback(name, old, value);
    } finally {
      if (isRangeValue) this.applyingRangeValueAttribute = false;
    }
    // Store the unsnapped content default. WebKit can deliver this reaction
    // before `step`; clamping here would permanently lose a fractional reset
    // value. connectedCallback()/formResetCallback() resolve it on the final
    // domain and grid instead.
    if (name === 'min-value') {
      this._defaultMinValue = finiteNumber(MIN_VALUE_CONVERTER.fromAttribute!(value), 0);
    }
    if (name === 'max-value') {
      this._defaultMaxValue = finiteNumber(MAX_VALUE_CONVERTER.fromAttribute!(value), 50);
    }
  }

  formDisabledCallback(fieldsetDisabled: boolean): void {
    if (this.validityController?.reflectingDisabled) return;
    const wasDisabled = this.effectiveDisabled;
    this._fieldsetDisabled = fieldsetDisabled;
    if (wasDisabled === this.effectiveDisabled) return;
    if (fieldsetDisabled) {
      this.pendingKeyHandle = null;
      this.abortActiveDrags();
    }
    this.syncInteractionStates();
    // Cascaded disablement bars constraint validation exactly like the slider's own `disabled`.
    this.syncValidityStates();
    this.requestUpdate();
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.firstThumb();
  }

  checkValidity(): boolean {
    return this.validityController.checkValidity();
  }

  reportValidity(): boolean {
    // A barred slider is not validated, so reporting it is not interaction either.
    return this.validityController.reportValidity(() => {
      if (!this.barredFromValidation) this.markInteracted();
    });
  }

  setCustomValidity(message: string): void {
    this.validityController.setCustomValidity(message ?? '');
    this.syncValidityStates();
    this.requestUpdate();
  }

  /** Clears consumer-supplied validity and restores the current range constraints. */
  resetValidity(): void {
    this.setCustomValidity('');
  }

  formResetCallback(): void {
    this.abortActiveDrags();
    this.pendingKeyHandle = null;
    this.pendingValueBatch = {
      value: this._defaultValue, min: this._defaultMinValue, max: this._defaultMaxValue,
    };
    this.restoreLiveValueFromDefault();
    this._minValue = this._defaultMinValue;
    this._maxValue = this._defaultMaxValue;
    this._minValueDirty = false;
    this._maxValueDirty = false;
    this.sanitizeHandles();
    this._hasInteracted = false;
    this.syncFormValue();
    this.syncValidityStates();
    this.requestUpdate();
  }

  formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore',
  ): void {
    void reason;
    const values = this.readFormDataStrings(state);
    if (values) {
      if (values.length >= 2) {
        this.minValue = finiteNumber(Number(values[0]), this._defaultMinValue);
        this.maxValue = finiteNumber(Number(values[1]), this._defaultMaxValue);
      }
      return;
    }
    this.value = typeof state === 'string' ? state : this._defaultValue;
  }

  /** Intrinsic owner-realm read: calling the native prototype performs the unspoofable brand
   * check and ignores a hostile/shadowed instance `.values` method. */
  private readFormDataStrings(value: unknown): string[] | null {
    if (value === null || typeof value !== 'object') return null;
    const FormDataCtor = this.ownerDocument.defaultView?.FormData;
    if (!FormDataCtor) return null;
    try {
      const iterator = FormDataCtor.prototype.values.call(value as FormData);
      const strings: string[] = [];
      for (const entry of iterator) {
        if (typeof entry === 'string') strings.push(entry);
      }
      return strings;
    } catch {
      return null;
    }
  }

  private restoreLiveValueFromDefault(): void {
    this.settingDefaultValue = true;
    try {
      this.value = this._defaultValue;
    } finally {
      this.settingDefaultValue = false;
    }
    this._valueDirty = false;
  }

  private updateValidity(): void {
    this.validityController.setValidity({});
    this.syncValidityStates();
  }

  /** Shared with every other form control: disabled (own or fieldset-cascaded) and `readonly` bar
   *  validation, so neither `:state(invalid)` nor `:state(user-invalid)` may publish from one. */
  private get barredFromValidation(): boolean {
    return isBarredFromValidation(this, this.internals);
  }

  private syncValidityStates(): void {
    syncValidityStates(this.internals, {
      required: this.required,
      hasInteracted: this._hasInteracted,
      barred: this.barredFromValidation,
    });
  }

  private markInteracted = (): void => {
    if (this._hasInteracted) return;
    this._hasInteracted = true;
    this.syncValidityStates();
  };

  private markFocusoutInteracted = (): void => {
    // Not interaction: a fieldset's forced blur (`:disabled` leads `effectiveDisabled`) or a range-mode thumb swap.
    if (isLiveDisabled(this) || this.rangeFocusTransfer) return;
    this.markInteracted();
  };

  private syncInteractionStates(): void {
    setCustomState(this.internals, 'disabled', this.effectiveDisabled);
    setCustomState(this.internals, 'dragging', this.drags.size > 0);
    setCustomState(this.internals, 'focused', this.focusedHandle !== null);
  }

  /** Activates the first internal thumb control, mirroring `<lr-switch>`'s identical `override
   *  click()`. Without this, `HTMLElement.prototype.click()` on the host is a no-op: no click
   *  handler is bound to the host itself, only to `[part="base"]`/the thumbs. In `range` mode
   *  this targets the lower handle, matching `focus()` below; `blur()` instead follows whichever
   *  thumb currently owns focus. */
  override click(): void {
    if (!isLiveDisabled(this)) this.firstThumb()?.click();
  }

  /** Moves focus to the first internal thumb control (the lower handle in `range` mode). */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.firstThumb()?.focus(options);
  }

  /** Removes focus from whichever internal thumb currently owns it. */
  override blur(): void {
    const active = shadowFocusTarget(this);
    if (
      active?.nodeType === 1
      && typeof (active as Partial<Element>).matches === 'function'
      && typeof (active as Partial<HTMLElement>).blur === 'function'
      && active.matches('[part~="thumb"]')
    ) (active as HTMLElement).blur();
    else this.firstThumb()?.blur();
  }

  /** Silently advances the focused handle, matching native range IDL semantics. */
  stepUp(steps: number = 1): void {
    this.stepBy(steps, 1);
  }

  /** Silently retreats the focused handle, matching native range IDL semantics. */
  stepDown(steps: number = 1): void {
    this.stepBy(steps, -1);
  }

  /** The non-finite fallback applies to the count before its direction, so a non-finite
   *  `stepDown()` count still retreats. */
  private stepBy(steps: number, direction: 1 | -1): void {
    if (!this.interactive) return;
    const step = finiteRange(this.step, 0, 0);
    if (step <= 0) return;
    const count = direction * Math.trunc(finiteNumber(steps, 1));
    if (count === 0) return;
    const handle = this.range && this.focusedHandle !== 'max' ? 'min' : this.focusedHandle ?? 'value';
    this.assignValueFor(handle, this.directionalStep(this.valueForHandle(handle), count));
  }

  /** Add a signed, non-zero number of steps without allowing IEEE-754 overflow to reverse
   * direction when the downstream finite fallback runs. */
  private directionalStep(current: number, count: number): number {
    const { lo, hi } = this.domain();
    const direction = Math.sign(count);
    const span = hi - lo;
    // A domain wider than Number.MAX_VALUE overflows `hi - lo`; scale each bound first instead.
    const unstepped = Number.isFinite(span) ? span / 100 : hi / 100 - lo / 100;
    const magnitude = (this.step > 0 ? this.step : unstepped) * Math.abs(count);
    if (!Number.isFinite(magnitude)) return direction > 0 ? hi : lo;
    const candidate = current + direction * magnitude;
    return Number.isFinite(candidate) ? candidate : direction > 0 ? hi : lo;
  }

  private firstThumb(): HTMLElement | null {
    return (this.renderRoot?.querySelector('[part~="thumb"]') as HTMLElement | null) ?? null;
  }

  private handleElement(handle: SliderHandle): HTMLElement | null {
    const selector = { value: '[part~="thumb"]', min: '[part~="thumb-min"]', max: '[part~="thumb-max"]' }[
      handle
    ];
    return (this.renderRoot?.querySelector(selector) as HTMLElement | null) ?? null;
  }

  /** Whether a user gesture is allowed to change a value right now. `readonly`
   *  differs from `disabled` in that the control stays focusable and opaque. */
  private get interactive(): boolean {
    return !isLiveDisabled(this) && !this.readonly;
  }

  /** Re-sanitize an already assigned value immediately after range settings change. */
  private sanitizeCurrentValue(): void {
    this.sanitizeHandles();
    const old = this._value;
    this._value = this.clampValue(this.pendingValueBatch?.value ?? this._value);
    if (this._value !== old) this.requestUpdate('value', old);
    this.syncFormValue();
  }

  /** Re-clamp both range handles into the current domain and step grid. */
  private sanitizeHandles(): void {
    this._minValue = this.clampValue(this.pendingValueBatch?.min ?? this._minValue);
    this._maxValue = this.clampValue(this.pendingValueBatch?.max ?? this._maxValue);
    if (this._minValue > this._maxValue) {
      if (this.pendingValueBatch?.lastRange === 'max') this._minValue = this._maxValue;
      else this._maxValue = this._minValue;
    }
  }

  /** Publish a scalar string, or two same-name entries for a range. */
  private syncFormValue(): void {
    if (!this.internals) return;
    if (!this.range) {
      const serialized = String(this.value);
      this.internals.setFormValue(serialized, serialized);
      this.updateValidity();
      return;
    }
    const FormDataCtor = this.ownerDocument?.defaultView?.FormData;
    if (!FormDataCtor) {
      this.internals.setFormValue(null);
      this.updateValidity();
      return;
    }
    const state = new FormDataCtor();
    const stateKey = this.name || 'value';
    state.append(stateKey, String(this.minValue));
    state.append(stateKey, String(this.maxValue));
    if (!this.name) {
      this.internals.setFormValue(null, state);
    } else {
      const submission = new FormDataCtor();
      submission.append(this.name, String(this.minValue));
      submission.append(this.name, String(this.maxValue));
      this.internals.setFormValue(submission, state);
    }
    this.updateValidity();
  }

  private domain(): { lo: number; hi: number } {
    // A caller-supplied min/max that fails Number attribute conversion
    // arrives here as NaN, and a literal `min="Infinity"`/`max="Infinity"`
    // arrives as +-Infinity; `isNaN(...)` alone only catches the former, so
    // test finiteness instead -- otherwise Infinity propagates into every
    // clampValue()/percentOf() caller.
    const min = finiteNumber(this.min, 0);
    const max = finiteNumber(this.max, 100);
    return { lo: Math.min(min, max), hi: Math.max(min, max) };
  }

  private defaultNumericValue(): number {
    return this.clampValue(0);
  }

  private percentOf(value: number): number {
    const { lo, hi } = this.domain();
    const safeValue = finiteRange(value, lo, lo, hi);
    return finiteRatio(safeValue, lo, hi) * 100;
  }

  private clampValue(raw: number): number {
    const { lo, hi } = this.domain();
    return clampSteppedValue(raw, lo, hi, this.step);
  }

  /** The live number a handle represents. */
  private valueForHandle(handle: SliderHandle): number {
    if (handle === 'min') return this.minValue;
    if (handle === 'max') return this.maxValue;
    return this.valueAsNumber;
  }

  /** Each active handle can reach the full domain because crossing pushes its sibling. */
  private reachableBounds(): { min: number; max: number } {
    const { lo, hi } = this.domain();
    return { min: lo, max: hi };
  }

  private detailFor(handle: SliderHandle): LyraSliderChangeDetail {
    return {
      value: this.valueForHandle(handle),
      minValue: this.minValue,
      maxValue: this.maxValue,
      handle,
    };
  }

  private emitInput(handle: SliderHandle): void {
    const detail = this.detailFor(handle);
    dispatchNativeInputEvent(this);
    this.emit('lr-input', detail);
  }

  private emitChange(handle: SliderHandle): void {
    const detail = this.detailFor(handle);
    dispatchNativeEvent(this, 'change');
    this.emit('lr-change', detail);
  }

  /** Assign one handle silently. Crossing pushes the sibling to the same value. */
  private assignValueFor(handle: SliderHandle, raw: number): boolean {
    const previous = this.valueForHandle(handle);
    const stepped = this.clampValue(raw);
    if (stepped === previous) return false;
    if (handle === 'min') {
      this._minValueDirty = true;
      this._minValue = stepped;
      this.requestUpdate('minValue', previous);
      if (this._minValue > this._maxValue) {
        const previousMax = this._maxValue;
        this._maxValueDirty = true;
        this._maxValue = this._minValue;
        this.requestUpdate('maxValue', previousMax);
      }
    } else if (handle === 'max') {
      this._maxValueDirty = true;
      this._maxValue = stepped;
      this.requestUpdate('maxValue', previous);
      if (this._maxValue < this._minValue) {
        const previousMin = this._minValue;
        this._minValueDirty = true;
        this._minValue = this._maxValue;
        this.requestUpdate('minValue', previousMin);
      }
    } else {
      this.value = stepped;
    }
    if (handle !== 'value') this.syncFormValue();
    return true;
  }

  /** Assign one handle as a pointer edit and publish its `input` pair; the drag's end commits. */
  private setValueFor(handle: SliderHandle, raw: number): boolean {
    if (!this.assignValueFor(handle, raw)) return false;
    this.emitInput(handle);
    return true;
  }

  private onKeyDown = (handle: SliderHandle, e: KeyboardEvent): void => {
    if (!this.interactive || e.defaultPrevented || shouldIgnoreNavigationKey(e)) return;
    // ArrowLeft/ArrowRight swap under RTL; ArrowUp/ArrowDown never do, which also makes them the
    // stable primary keys for orientation="vertical".
    const action = rangeKeyAction(e.key, this.effectiveDirection === 'rtl');
    if (action === undefined) return;
    e.preventDefault();
    const bounds = this.reachableBounds();
    const next = action === 'min' ? bounds.min : action === 'max' ? bounds.max
      : this.directionalStep(this.valueForHandle(handle), action);
    if (this.assignValueFor(handle, next)) {
      // Input listeners may synchronously disable or make the slider readonly. Record the
      // gesture before notifying them so their cancellation cannot be overwritten afterward.
      this.pendingKeyHandle = handle;
      this.emitInput(handle);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    // Only commit on release of the keys onKeyDown acts on — releasing an
    // unrelated key (Tab, Shift, ...) while a thumb happens to be focused
    // must not emit a spurious lr-change. For a single discrete press this
    // pairs one onKeyDown (lr-input) with one onKeyUp (lr-change); OS
    // key-repeat while a key is held re-fires onKeyDown (and thus
    // lr-input) repeatedly but still commits only once, on the eventual
    // keyup — the same drag-like "continuous input, single final change"
    // shape a pointer drag has.
    if (!this.interactive || rangeKeyAction(e.key, false) === undefined) return;
    const handle = this.pendingKeyHandle;
    if (handle === null) return;
    this.pendingKeyHandle = null;
    this.emitChange(handle);
  };

  /** Resolve a pointer position to a 0..1 position along the value axis. The
   *  inline axis mirrors under RTL (the track is positioned with
   *  inset-inline-start, so 0% sits at the visual right edge); the block axis
   *  never does, and runs bottom-to-top so "up" always means "more". */
  private ratioFromPointer(e: PointerEvent, rect: DOMRect, rtl: boolean): number {
    return rangePointerRatio(e.clientX, e.clientY, rect, rtl, this.orientation === 'vertical');
  }

  /** Which range handle a track click should grab: the nearer one, breaking a
   *  tie (including both handles sitting on the same value) in favour of the
   *  handle that can actually travel toward the click. */
  private nearestHandle(target: number): SliderHandle {
    return nearestRangeEnd(target, this.minValue, this.maxValue) === 0 ? 'min' : 'max';
  }

  /** Start tracking `pointerId` as a drag of `handle`, transferring pointer
   *  capture to `captureTarget` and wiring the shared window-level move/end
   *  listeners. Shared by a pointerdown that starts on a thumb itself and one
   *  that starts elsewhere on the track (see `onBasePointerDown`), so both
   *  gestures continue identically from here on. */
  private beginDrag(
    event: PointerEvent,
    handle: SliderHandle,
    captureTarget: HTMLElement,
    rect: DOMRect | null,
    rtl: boolean,
  ): SliderDragState | undefined {
    const drag = this.dragController.begin(event, { handle, changed: false, captureTarget, rect, rtl });
    if (drag) {
      this.syncInteractionStates();
      this.requestUpdate();
    }
    return drag;
  }

  /** Read by pointer handlers of the rendered control, whose track renders unconditionally. */
  private trackRect(): DOMRect {
    return this.renderRoot.querySelector<HTMLElement>('[part="track"]')!.getBoundingClientRect();
  }

  private onPointerDown = (handle: SliderHandle, e: PointerEvent): void => {
    if (!this.interactive || e.button !== 0) return;
    this.beginDrag(e, handle, e.target as HTMLElement, this.trackRect(), this.effectiveDirection === 'rtl');
  };

  /** A pointerdown anywhere on `[part="base"]` other than a thumb itself (the
   *  vast majority of the control's clickable area) jumps to that point and
   *  continues the same gesture as a drag, mirroring native
   *  `<input type=range>` click-to-seek. A pointerdown that started on a thumb
   *  bubbles up to this same listener too — already fully handled by
   *  `onPointerDown` above, so it is ignored here. In `range` mode the click
   *  is resolved to whichever handle is nearer, since a two-handle track click
   *  is otherwise ambiguous. */
  private onBasePointerDown = (e: PointerEvent): void => {
    if (!this.interactive || e.button !== 0) return;
    const thumbs = Array.from(this.renderRoot.querySelectorAll('[part~="thumb"]')) as HTMLElement[];
    if (thumbs.length === 0 || thumbs.includes(e.target as HTMLElement)) return;
    const rect = this.trackRect();
    const rtl = this.effectiveDirection === 'rtl';
    const { lo, hi } = this.domain();
    const target = finiteInterpolate(lo, hi, this.ratioFromPointer(e, rect, rtl));
    const handle: SliderHandle = this.range ? this.nearestHandle(target) : 'value';
    const thumb = this.handleElement(handle) ?? thumbs[0];
    if (!thumb) return;
    const drag = this.beginDrag(e, handle, thumb, rect, rtl);
    if (!drag) return;
    if (this.setValueFor(handle, target)) drag.changed = true;
    // Keyboard interaction (arrow keys, Home/End, ...) can continue
    // seamlessly right after the click, exactly as if the user had tabbed to
    // that handle and started dragging it directly -- unless an input listener
    // just disabled or removed the slider.
    if (this.isConnected && !isLiveDisabled(this)) thumb.focus();
  };

  private onPointerMove = (e: PointerEvent): void => {
    const drag = this.drags.get(e.pointerId);
    if (drag === undefined) return;
    if (!this.interactive) {
      // These are window-level listeners driven by setPointerCapture, so
      // they keep firing for this pointerId regardless of the `disabled`
      // reflection — a drag already in progress would otherwise keep
      // mutating the value (and emitting lr-input) after `disabled` flips
      // true mid-drag. Abort the drag instead of continuing to process it.
      this.endDrag(e.pointerId, false);
      return;
    }
    const { lo, hi } = this.domain();
    // Every drag starts from a pointerdown that measured the rendered track.
    const value = finiteInterpolate(lo, hi, this.ratioFromPointer(e, drag.rect!, drag.rtl));
    if (this.setValueFor(drag.handle, value)) drag.changed = true;
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.endDrag(e.pointerId, e.type === 'pointerup' && this.interactive);
  };

  /** Stop the drag owned by `pointerId`, optionally committing a final lr-change. */
  private endDrag(pointerId: number, commit: boolean): void {
    const drag = this.dragController.end(pointerId);
    if (!drag) return;
    if (commit && drag.changed) this.emitChange(drag.handle);
    this.syncInteractionStates();
    this.requestUpdate();
  }

  private abortActiveDrags(): void {
    if (this.drags.size === 0) return;
    this.dragController.abort();
    this.syncInteractionStates();
  }

  private onHandleFocus(handle: SliderHandle, event: FocusEvent): void {
    // A same-task fieldset cascade leaves the thumb focusable until the next render.
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    if (this.focusedHandle !== handle) {
      this.focusedHandle = handle;
      this.syncInteractionStates();
      this.requestUpdate();
    }
    relayNativeEvent(this, event);
  }

  private onHandleBlur(handle: SliderHandle, event: FocusEvent): void {
    if (this.pendingKeyHandle === handle) {
      this.pendingKeyHandle = null;
      if (this.interactive && this.isConnected) this.emitChange(handle);
    }
    if (this.focusedHandle === handle) {
      this.focusedHandle = null;
      this.syncInteractionStates();
      this.requestUpdate();
    }
    relayNativeEvent(this, event);
  }

  private formatValue(value: number): string {
    return formatChartValue(value, this.effectiveLocale, undefined, 20);
  }

  /** One value, or both handles joined by an en dash. Caller formatting is opt-in;
   * localized numeric data remains the default and nullish-result fallback. */
  private readoutText(): string[] {
    const format = (value: number, handle: SliderHandle): string => {
      if (this.valueDisplay === 'formatted') {
        const text = this.valueFormatter
          ? callerFormattedOptionalText(this.valueFormatter, [value, handle], () => undefined)
          : callerFormattedOptionalText(this.tooltipFormatter, [value], () => undefined);
        if (text != null) return text;
      }
      return this.formatValue(value);
    };
    if (!this.range) return [format(this.valueAsNumber, 'value')];
    return [format(this.minValue, 'min'), format(this.maxValue, 'max')];
  }

  /** The accessible name of the control as a whole — the single thumb's own
   *  name, or the `role="group"` name wrapping both range handles. */
  private resolvedLabel(): string {
    return hostAriaLabel(this) ?? normalizeLabel(this.label) ?? this.localize('sliderLabel');
  }

  /** Position one absolutely-placed child along the current value axis. */
  private offsetStyle(percent: number): StyleInfo {
    return this.orientation === 'vertical'
      ? { 'inset-block-end': `${percent}%` }
      : { 'inset-inline-start': `${percent}%` };
  }

  /** Tick positions (as percentages) for `with-markers`, or an empty list when
   *  the grid is unstepped or too dense to draw. */
  private markerPercents(): number[] {
    if (!this.withMarkers) return [];
    const step = finiteRange(this.step, 0, 0);
    if (step <= 0) return [];
    const { lo, hi } = this.domain();
    if (!(hi > lo)) return [];
    const span = hi - lo;
    const finiteSpan = Number.isFinite(span);
    // A domain wider than Number.MAX_VALUE overflows `hi - lo`; divide each bound by the step first.
    const ratio = finiteSpan ? span / step : hi / step - lo / step;
    const intervals = Math.floor(ratio + Number.EPSILON * Math.max(1, Math.abs(ratio)) * 4);
    if (!Number.isFinite(intervals) || intervals < 1 || intervals > MAX_MARKER_INTERVALS) return [];
    return Array.from({ length: intervals + 1 }, (_unused, index) =>
      finiteSpan ? finiteRatio(lo + index * step, lo, hi) * 100 : Math.min(100, (index / ratio) * 100));
  }

  /** Last projection, keyed by the `marks` array identity and the domain it was projected onto. */
  private markPositionsCache?: {
    marks: unknown;
    lo: number;
    hi: number;
    positions: readonly MarkPosition[];
  };

  /** In-domain `marks`, as sorted axis percentages with a usable label. Entries and their fields
   *  are read as own data, so a revoked proxy or a throwing accessor drops out instead of failing
   *  the render. The projection is reused until `marks` is replaced or the domain changes, so a
   *  drag or key step never re-reads them. */
  private markPositions(): readonly MarkPosition[] {
    const { lo, hi } = this.domain();
    const cached = this.markPositionsCache;
    if (cached && cached.marks === this.marks && Object.is(cached.lo, lo) && Object.is(cached.hi, hi)) {
      return cached.positions;
    }
    const positions = this.projectMarkPositions(lo, hi);
    this.markPositionsCache = { marks: this.marks, lo, hi, positions };
    return positions;
  }

  private projectMarkPositions(lo: number, hi: number): readonly MarkPosition[] {
    if (!(hi > lo)) return [];
    const positions = projectFrozenRows<MarkPosition>(this.marks, (mark) => {
      if (mark === null || typeof mark !== 'object') return undefined;
      const value = readOwnDataValue(mark, 'value');
      if (typeof value !== 'number' || !Number.isFinite(value) || value < lo || value > hi) return undefined;
      const label = readOwnDataValue(mark, 'label');
      return {
        percent: finiteRatio(value, lo, hi) * 100,
        label: typeof label === 'string' && label.trim() !== '' ? label : undefined,
      };
    }, MAX_MARKS, []);
    return Object.freeze([...positions].sort((a, b) => a.percent - b.percent));
  }

  private syncMarkLabels(): void {
    const container = this.renderRoot.querySelector<HTMLElement>('[part="marks"]');
    const labels = container ? [...container.querySelectorAll<HTMLElement>('[part~="mark-label"]')] : [];
    // Labels are only found inside a rendered container.
    const observed = labels.length > 0 ? container! : undefined;
    if (this.observedMarks !== observed || labels.length !== this.observedMarkLabels.length ||
        labels.some((label, index) => label !== this.observedMarkLabels[index])) {
      this.markObserver.clear();
      this.observedMarks = observed;
      this.observedMarkLabels = labels;
      if (observed) {
        this.markObserver.observe(observed);
        for (const label of labels) this.markObserver.observe(label);
      }
    }
    this.thinMarkLabels();
  }

  /** Reserves the horizontal domain endpoints when they fit, then thins using the fitted boxes. */
  private thinMarkLabels(): void {
    const container = this.observedMarks;
    if (!container) return;
    const vertical = this.orientation === 'vertical';
    const style = container.ownerDocument.defaultView?.getComputedStyle(container);
    const gap = finiteNumber(parseFloat(style?.columnGap ?? ''), 0);
    const rtl = style?.direction === 'rtl';
    const boxes = this.observedMarkLabels.map((label) => {
      const rect = label.getBoundingClientRect();
      if (vertical) return { label, start: -rect.bottom, end: -rect.top };
      return rtl ? { label, start: -rect.right, end: -rect.left } : { label, start: rect.left, end: rect.right };
    });
    const first = vertical ? undefined : boxes.find(({ label }) => label.getAttribute('data-mark-endpoint') === 'start');
    const end = vertical ? undefined : boxes.find(({ label }) => label.getAttribute('data-mark-endpoint') === 'end');
    let edge = first?.end ?? Number.NEGATIVE_INFINITY;
    const last = end && end.start >= edge + gap ? end : undefined;
    boxes.sort((a, b) => a.start - b.start);
    for (const box of boxes) {
      const reserved = box === first || box === last;
      const hidden = !reserved && (box.start < edge + gap || (last !== undefined && box.end + gap > last.start));
      box.label.part.toggle('mark-label-thinned', hidden);
      if (!hidden && !reserved) edge = box.end;
    }
  }

  private renderHandle(
    handle: SliderHandle,
    describedBy: string | undefined,
    labelledBy: string | undefined,
    invalid: boolean,
  ): TemplateResult {
    const value = this.valueForHandle(handle);
    const bounds = this.reachableBounds();
    const percent = this.percentOf(value);
    // A direct JS property write bypasses the reflected-attribute converter, so re-normalize here
    // too -- an out-of-vocabulary orientation must never reach aria-orientation.
    const ariaOrientation = SLIDER_ORIENTATION.normalize(this.orientation);
    const numeric = this.formatValue(value);
    const valueText = this.valueFormatter
      ? callerFormattedOptionalText(this.valueFormatter, [value, handle], () => numeric)
      : this.tooltipFormatter
        ? callerFormattedOptionalText(this.tooltipFormatter, [value], () => numeric)
        : numeric;
    const partName = { value: 'thumb', min: 'thumb thumb-min', max: 'thumb thumb-max' }[handle];
    const handleLabel = {
      value: this.resolvedLabel(),
      min: this.localize('rangeStart'),
      max: this.localize('rangeEnd'),
    }[handle];
    const tooltipShown =
      this.focusedHandle === handle ||
      Array.from(this.drags.values()).some((drag) => drag.handle === handle);
    const tooltipPart = tooltipShown
      ? 'tooltip tooltip__tooltip tooltip-visible'
      : 'tooltip tooltip__tooltip';
    // Direct property writes bypass the converters, so an unknown value is normalized here too.
    const tooltip = SLIDER_TOOLTIP.normalize(this.tooltip);
    const showTooltip = this.withTooltip || tooltip !== 'none';
    const placement = tooltip === 'none' ? SLIDER_TOOLTIP_PLACEMENT.normalize(this.tooltipPlacement) : tooltip;
    const tooltipStyle: StyleInfo = {
      ...this.offsetStyle(percent),
      '--lr-slider-tooltip-distance': `${finiteRange(this.tooltipDistance, 8, 0)}`,
    };
    return html`<div
        part=${partName}
        role="slider"
        tabindex=${this.effectiveDisabled ? '-1' : '0'}
        aria-orientation=${ariaOrientation}
        aria-valuemin=${bounds.min}
        aria-valuemax=${bounds.max}
        aria-valuenow=${value}
        aria-valuetext=${valueText ?? nothing}
        aria-label=${labelledBy && handle === 'value' ? nothing : handleLabel}
        aria-labelledby=${labelledBy && handle === 'value' ? labelledBy : nothing}
        aria-describedby=${describedBy ?? nothing}
        aria-disabled=${this.effectiveDisabled ? 'true' : 'false'}
        aria-readonly=${this.readonly ? 'true' : 'false'}
        aria-invalid=${invalid ? 'true' : 'false'}
        style=${styleMap(this.offsetStyle(percent))}
        @pointerdown=${(e: PointerEvent) => this.onPointerDown(handle, e)}
        @keydown=${(e: KeyboardEvent) => this.onKeyDown(handle, e)}
        @keyup=${this.onKeyUp}
        @focus=${(event: FocusEvent) => this.onHandleFocus(handle, event)}
        @blur=${(event: FocusEvent) => this.onHandleBlur(handle, event)}
      ></div
      >${showTooltip
        ? html`<span
            part=${tooltipPart}
            data-placement=${placement}
            aria-hidden="true"
            style=${styleMap(tooltipStyle)}
          ><span part="tooltip__content tooltip__body">${valueText ?? numeric}</span
            ><span part="tooltip__arrow"></span
          ></span>`
        : nothing}`;
  }

  override render(): TemplateResult {
    const vertical = this.orientation === 'vertical';
    const supporting = formControlSupportingState({
      presence: this.slotPresence, idPrefix: 'slider', hint: this.hint,
      errorText: this.errorText, withHint: this.withHint, helpText: this.helpText,
    });
    const hasLabel = this.withLabel || this.hasLabelSlot || normalizeLabel(this.label) !== undefined;
    const hasReference = this.hasReferenceSlot;
    const describedBy = supporting.describedBy;
    // Barred like the validity states: a disabled or readonly slider keeps a retained custom error
    // in its validity, but neither the states nor aria-invalid report it.
    const invalid = supporting.hasError ||
      (!this.barredFromValidation && this._hasInteracted && !this.internals.validity.valid);
    const labelledBy = hasLabel && hostAriaLabel(this) === null ? LABEL_ID : undefined;
    const valuePercent = this.percentOf(this.value);
    const offsetPercent = this.percentOf(
      this.indicatorOffset === undefined
        ? this.domain().lo
        : finiteNumber(this.indicatorOffset, this.domain().lo),
    );
    const startPercent = this.range
      ? this.percentOf(this.minValue)
      : Math.min(valuePercent, offsetPercent);
    const endPercent = this.range
      ? this.percentOf(this.maxValue)
      : Math.max(valuePercent, offsetPercent);
    const span = Math.max(0, endPercent - startPercent);
    const indicatorStyle: StyleInfo = vertical
      ? { 'inset-block-end': `${startPercent}%`, 'block-size': `${span}%` }
      : { 'inset-inline-start': `${startPercent}%`, 'inline-size': `${span}%` };
    const markers = this.markerPercents();
    const marks = this.markPositions();
    const markLabels = marks.some((mark) => mark.label !== undefined);
    const label = html`
      <div id=${LABEL_ID} part="label form-control-label" ?hidden=${!hasLabel}
        >${this.label}<slot name="label"></slot
      ></div>`;
    const value = this.withValue
      ? html`<span part="value" aria-hidden="true"
          >${this.readoutText().map((text, i) => html`${i > 0 ? '–' : nothing}<span data-readout-end>${text}</span>`)}</span
        >`
      : nothing;
    const labelValue = this.withValue && this.valuePlacement === 'label';
    return html`
      ${labelValue ? html`<div part="label-row">${label}${value}</div>` : label}
      <div part="references" ?hidden=${!hasReference}
        ><slot name="reference"></slot
      ></div>
      <div
        part="base slider form-control form-control-input input control"
        role=${this.range ? 'group' : nothing}
        aria-label=${this.range && !labelledBy ? this.resolvedLabel() : nothing}
        aria-labelledby=${this.range && labelledBy ? labelledBy : nothing}
        ?data-mark-labels=${markLabels}
        @pointerdown=${this.onBasePointerDown}
        ><div class="track-axis"
          ><div part="track"></div
          ><div part="indicator" style=${styleMap(indicatorStyle)}></div
          >${markers.length > 0
            ? html`<div part="markers" aria-hidden="true"
                >${markers.map(
                  (percent) => html`<span part="marker" style=${styleMap(this.offsetStyle(percent))}></span>`,
                )}</div
              >`
            : nothing}${marks.length > 0
            ? html`<div part="marks" aria-hidden="true"
                >${guard([marks, vertical], () => marks.map(
                  ({ percent, label }) => html`<span part="mark" style=${styleMap(this.offsetStyle(percent))}></span>${label === undefined
                    ? nothing
                    : html`<span part="mark-label" data-mark-endpoint=${percent === 0 ? 'start' : percent === 100 ? 'end' : nothing}
                        style=${styleMap({ ...this.offsetStyle(percent), '--_lr-slider-mark-ratio': percent / 100 })}>${label}</span>`}`,
                ))}</div
              >`
            : nothing}${this.range
            ? html`${this.renderHandle('min', describedBy, undefined, invalid)}${this.renderHandle(
                'max',
                describedBy,
                undefined,
                invalid,
              )}`
            : this.renderHandle('value', describedBy, labelledBy, invalid)}</div
        ></div>
      ${labelValue ? nothing : value}
      ${renderFormControlHintError({
          ...supporting, idPrefix: 'slider', hint: this.hint || this.helpText,
          errorText: this.slotPresence.has('error') ? '' : this.errorText, helpTextSlot: true,
        })}
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-slider': LyraSlider;
  }
}
