import { DATE_INPUT_DRAFT } from '../../../internal/date-time-value.js';
import { placedAttribute } from '../../../internal/placed-attribute.js';
import { loadLazyChildren } from '../../../internal/lazy-children.js';
import { calendarDayOf, zonedDateToInstant } from '../../../internal/zoned-calendar-day.js';
import {
  firstDayOfWeekConverter,
  granularityConverter,
  normalizeGranularity,
  type LyraDatePickerGranularity,
} from './date-selection-period.js';
import { observeValidatorAttributes } from '../../../internal/form-validator-runtime.js';
import { formControlSupportingState } from '../../../internal/form-control-template.js';
import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { AutocorrectState, installNativeInputModeAliases, installNativeSelectionAccessors, setNativeRangeText } from '../../../internal/native-text-control.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import { observeReactivePropertyWrites } from '../../../internal/reactive-property-writes.js';
import type { TemplateResult, PropertyValues } from 'lit';
import { property, state, query } from 'lit/decorators.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import {
  FormAssociated,
  isBarredFromValidation,
  isEditEcho,
  isLiveDisabled,
  REPLACE_VALUE,
} from '../../../internal/form-associated.js';
import {
  SET_ANCHORED_VALIDITY,
  VALIDITY_ANCHOR,
} from '../../../internal/anchored-validity.js';
import {
  deferredPlaceReady as place,
  syncTopLayerRelease,
  topLayerPlacement,
  waitForDeferredPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import { PopupController, emitPopupEvent, outsidePressHandler } from '../../../internal/popup-controller.js';
import { acquireNativeControlDescription, type NativeControlDescriptionLease } from '../../../internal/native-control-description.js';
import { hostAriaLabel, nextId } from '../../../internal/a11y.js';
import { isPopupOpenShortcut } from '../../../internal/list-navigation.js';
import {
  activateNonmodalOverlay,
  composedContains,
  deepActiveElement,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { finiteNumber } from '../../../internal/numbers.js';
import {
  formatISO,
  localDate,
  utcDate,
  resolveFirstDayOfWeek,
  normalizeCalendarMonths,
  type WeekdayFormat,
} from './calendar-core.js';
import { sizes } from '../../../internal/sizes.styles.js';
import {
  labelDisplayConverter,
  labelPlacementConverter,
  requiredSizeConverter,
  type LyraAppearance,
  type LyraSize,
  type LyraLabelDisplay,
  type LyraLabelPlacement,
} from '../../../internal/variants.js';
import type { LyraSelectionDirection } from '../../../internal/shared-unions.js';
import { styles } from './date-input.styles.js';
import type {
  LyraDatePicker, DateRange, LyraDatePickerDayContent, LyraDatePickerDisabledDates,
  LyraDatePickerFirstDayOfWeek, LyraDatePickerPageBy, LyraDatePickerPresetCommit,
  LyraDatePickerPresetsPlacement, LyraDateRangePreset,
} from './date-picker.class.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { canonicalDateRangePresets, presetCommitConverter } from './date-range-presets.js';
import { copyNativeDate, dateRangeValue, isSafeArray, parseDisabledWeekdays, projectDisabledDateKeys } from './date-picker-disabled-dates.js';
import {
  autocorrectConverter,
  spellcheckFromAttributeConverter as spellcheckConverter,
  blankNumberConverter,
} from '../../../internal/converters.js';
import {
  isImplicitSubmission,
  submitOnEnter,
} from '../../../internal/submit-on-enter.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import {
  DATE_INPUT_APPEARANCE as APPEARANCE,
  DATE_INPUT_FORMAT as DATE_FORMAT,
  entryDatePlaceholder,
  extractDateInputDates,
  formatDateInputDisplayText,
  formatDisplayDate,
  isCoarseGranularity,
  isIncompleteRangeValue,
  monthsConverter,
  normalizeDateInputPlacement,
  normalizeDateInputValue,
  pageByConverter,
  parseDateInputFieldText,
  parseStrictISO,
  periodAnchorSource,
  placementConverter,
  rebaseWeekSourceValue,
  weekdayFormatConverter,
  type DateInputFormatContext,
  type LyraDateInputFormat,
  type LyraDateInputPlacement,
} from './date-input-format.js';
import { evaluateDateInputValidity } from './date-input-validity.js';
import { renderDateInputTemplate } from './date-input-template.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_chooseDate, LYRA_DEFAULT_dateInputFutureDisabled, LYRA_DEFAULT_dateInputPastDisabled, LYRA_DEFAULT_durationInputMaximum, LYRA_DEFAULT_durationInputMinimum, LYRA_DEFAULT_openCalendar } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_date, LYRA_DEFAULT_dateInputInvalid, LYRA_DEFAULT_dateInputMaxMessage, LYRA_DEFAULT_dateInputMinMessage, LYRA_DEFAULT_fieldRequired, LYRA_DEFAULT_valueInvalid } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END
/** `assumeInteractionOn` names a handful of events; listeners stop well past any real list. */
const MAX_INTERACTION_EVENT_NAMES = 64;

export type { LyraDateInputFormat, LyraDateInputPlacement } from './date-input-format.js';

export type LyraDateInputSelectionDirection = LyraSelectionDirection;
/** Source-compatible date-input name for the shared picker weekday vocabulary. */
export type LyraDateInputFirstDayOfWeek = LyraDatePickerFirstDayOfWeek;
export type LyraDateInputValidatorResult =
  | void
  | boolean
  | string
  | ValidityStateFlags;
/** Result shape accepted from object validators used by the upstream form-control contract. */
export interface LyraDateInputObjectValidatorResult {
  message: string;
  isValid: boolean;
  invalidKeys: Exclude<keyof ValidityState, 'valid'>[];
}
/** Structural compatibility shape for an object validator. The `never` callback input is
 * intentional: it lets an array typed by another custom-element package remain assignable while
 * Lyra invokes the callback with this host at runtime. Author new Lyra validators with the
 * strongly typed function or `validate()` branches of {@linkcode LyraDateInputValidator}. */
export interface LyraDateInputObjectValidator {
  /** Host attributes that trigger a fresh validity check when they change. */
  observedAttributes?: string[];
  checkValidity: (input: never) => LyraDateInputObjectValidatorResult;
  message?: string | ((input: never) => string);
}

export type LyraDateInputValidator =
  | ((value: string, input: LyraDateInput) => LyraDateInputValidatorResult)
  | {
      validate(
        value: string,
        input: LyraDateInput
      ): LyraDateInputValidatorResult;
    }
  | LyraDateInputObjectValidator;
export interface LyraDateInputEventMap {
  'lr-invalid': CustomEvent<null>;
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
  'lr-clear': CustomEvent<null>;
  'lr-input': CustomEvent<{ value: string; previousValue?: string }>;
  'lr-change': CustomEvent<{ value: string; previousValue?: string }>;
  input: InputEvent;
  change: Event;
  blur: FocusEvent;
  focus: FocusEvent;
}
class LyraDateInputBase extends LyraElement<LyraDateInputEventMap> {}

/**
 * `<lr-date-input>` — a date field with an attached calendar popover.
 * Mirrors the core `<wa-date-input>` API under `lr-`. Value is ISO 8601
 * (`YYYY-MM-DD`, or `YYYY-MM-DD/YYYY-MM-DD` in range mode). Week granularity submits a day range.
 * Month and year granularities display and submit `YYYY-MM` and `YYYY`. Form-associated.
 * Its `strings` reach the nested calendar, so `previousMonth`/`nextMonth` (and the other
 * calendar keys) relabel the popup's navigation; the popup's `view` and `focused-date` stay
 * internal to each opening.
 * The ISO model is explicitly proleptic Gregorian for every locale. Display uses locale digits
 * and, by default, `Intl.DateTimeFormat.formatRange()`. Set `date-format` for a fixed entry order.
 * Parsing normalizes locale digits and bidi marks so the
 * component's own Arabic/Persian presentation always round-trips to the same ISO value.
 *
 * This component uses a single text field; typing accepts ISO or a
 * date in the selected format (the locale format by default). Enter commits the typed text and then performs the implicit form
 * submission a native `<input>` would (see `internal/submit-on-enter.ts` — the internal input is
 * in a shadow root and has no form owner, so the platform can never do it here); the commit runs
 * first so the submitted value is the date the field visibly shows.
 * That text field is also the popup-opening `role="combobox"` owner, with explicit
 * `aria-haspopup`, `aria-controls`, and `aria-expanded`; the adjacent button remains an equivalent
 * pointer/keyboard toggle rather than carrying the only popup relationship.
 *
 * `size` uses the same `2xs`–`xl` scale as `lr-input`/`lr-select`/`lr-combobox`'s own `size`,
 * default `m`. The calendar-toggle and clear buttons fit within the selected control height
 * while retaining a 24px target. The smallest tiers can grow to accommodate that minimum.
 * In a constrained row the editable input shrinks first, while each public `start`/`end`
 * adornment is capped at 40% so unbroken consumer content cannot widen the field.
 *
 * Host aria-describedby targets in the host root resolve onto the native combobox input before
 * its local error and hint guidance, and follow target replacement, reconnect, and adoption.
 *
 * @customElement lr-date-input
 * @event lr-input - Date edit with `value` and `previousValue` in ISO form.
 * @event lr-change - Date commit with `value` and `previousValue` in ISO form.
 * @event {InputEvent} input - Fired on edits as a bubbling, composed, non-cancelable native event.
 * @event {Event} change - Fired on committed date transitions as a bubbling, composed,
 *   non-cancelable native event.
 * @event lr-show - Fired before the calendar popover opens; cancelable.
 * @event lr-after-show - The calendar popover finished opening.
 * @event lr-hide - Fired before the calendar popover closes; cancelable unless disabling or
 *   `readonly` forces the close.
 * @event lr-after-hide - The calendar popover finished closing.
 * @event lr-clear - The clear button or `clear()` emptied the value; follows `input` and `change`.
 * @event {FocusEvent} blur - Re-dispatched from the internal `<input>`'s own `blur` as a bubbling,
 *   composed, non-cancelable event, unlike the native event.
 * @event {FocusEvent} focus - Re-dispatched from the internal `<input>`'s own `focus` as a
 *   bubbling, composed, non-cancelable event, unlike the native event.
 * @event lr-invalid - The date input failed a validity check; cancelable. Calling
 *   `preventDefault()` also cancels the native `invalid` event it aliases, suppressing the
 *   browser's own validation bubble and `reportValidity()`'s focus/scroll.
 * @csspart date-input - The date-input wrapper.
 * @csspart base - Permanent compatibility name for the nested base wrapper.
 * @csspart form-control - The outer form-control wrapper.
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
 * @cssprop [--lr-form-control-font-size] - Size-tier font size for the control text.
 * @cssprop [--lr-form-control-label-font-size=var(--lr-font-size-md-sm)] - Font size of the field label.
 * @cssprop [--lr-form-control-label-font-weight=var(--lr-font-weight-semibold)] - Font weight of the field label.
 * @cssprop [--lr-form-control-label-color=inherit] - Text color of the field label.
 * @cssprop [--lr-form-control-label-line-height=inherit] - Line height of the field label.
 * @cssprop [--lr-form-control-label-text-align=inherit] - Text alignment of the field label.
 * @cssprop [--lr-form-control-label-text-transform=inherit] - Text transform of the field label.
 * @csspart form-control-label - The outer label wrapper.
 * @csspart label - Permanent compatibility name for the inner label-content wrapper.
 * @csspart form-control-input - The editable date surface.
 * @csspart input-wrapper - The input and button wrapper.
 * @csspart input - The text input.
 * @csspart segment - The editable date segment wrapper.
 * @csspart segment-literal - A literal inside the editable date surface.
 * @csspart range-separator - The range separator.
 * @csspart start - Wrapper around the `start` adornment slot; `hidden` while nothing is slotted.
 * @csspart end - Wrapper around the `end` adornment slot; `hidden` while nothing is slotted.
 * @csspart clear-button - The clear control.
 * @csspart expand-button - The calendar popup toggle.
 * @csspart expand-icon - The calendar icon.
 * @csspart popup - The positioned calendar popup.
 * @csspart date-picker - The nested date picker, rendered only while the calendar is open or closing.
 * @csspart presets - The nested picker's quick-range row, forwarded from `<lr-date-picker>`.
 * @csspart preset-button - One quick-range button, forwarded from `<lr-date-picker>`.
 * @csspart date-picker__date-picker - The nested picker's `date-picker` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day - The nested picker's `day` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-disabled - The nested picker's `day-disabled` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-label - The nested picker's `day-label` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-outside - The nested picker's `day-outside` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-placeholder - The nested picker's `day-placeholder` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-range-end - The nested picker's `day-range-end` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-range-inner - The nested picker's `day-range-inner` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-range-preview - The nested picker's `day-range-preview` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-range-start - The nested picker's `day-range-start` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-selected - The nested picker's `day-selected` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-today - The nested picker's `day-today` part, forwarded under the Web Awesome name.
 * @csspart date-picker__day-weekend - The nested picker's `day-weekend` part, forwarded under the Web Awesome name.
 * @csspart date-picker__footer - The nested picker's `footer` part, forwarded under the Web Awesome name.
 * @csspart date-picker__grid - The nested picker's `grid` part, forwarded under the Web Awesome name.
 * @csspart date-picker__header - The nested picker's `header` part, forwarded under the Web Awesome name.
 * @csspart date-picker__month - The nested picker's `month` part, forwarded under the Web Awesome name.
 * @csspart date-picker__month-label - The nested picker's `month-label` part, forwarded under the Web Awesome name.
 * @csspart date-picker__months - The nested picker's `months` part, forwarded under the Web Awesome name.
 * @csspart date-picker__next - The nested picker's `next` part, forwarded under the Web Awesome name.
 * @csspart date-picker__previous - The nested picker's `previous` part, forwarded under the Web Awesome name.
 * @csspart date-picker__title - The nested picker's `title` part, forwarded under the Web Awesome name.
 * @csspart date-picker__view-cell - The nested picker's `view-cell` part, forwarded under the Web Awesome name.
 * @csspart date-picker__view-grid - The nested picker's `view-grid` part, forwarded under the Web Awesome name.
 * @csspart date-picker__view-item - The nested picker's `view-item` part, forwarded under the Web Awesome name.
 * @csspart date-picker__view-item-disabled - The nested picker's `view-item-disabled` part, forwarded under the Web Awesome name.
 * @csspart date-picker__view-item-selected - The nested picker's `view-item-selected` part, forwarded under the Web Awesome name.
 * @csspart date-picker__view-item-today - The nested picker's `view-item-today` part, forwarded under the Web Awesome name.
 * @csspart date-picker__view-row - The nested picker's `view-row` part, forwarded under the Web Awesome name.
 * @csspart date-picker__weekday - The nested picker's `weekday` part, forwarded under the Web Awesome name.
 * @csspart date-picker__weekdays - The nested picker's `weekdays` part, forwarded under the Web Awesome name.
 * @csspart date-picker__weeknumber - The nested picker's `weeknumber` part, forwarded under the Web Awesome name.
 * @csspart date-picker__weeknumbers - The nested picker's `weeknumbers` part, forwarded under the Web Awesome name.
 * @csspart hint - The hint message.
 * @csspart error - The validation message.
 * @cssprop [--lr-date-input-color=inherit] - Trigger text color. Defaults to the inherited text
 *   color under every appearance; `accent` paints a quiet brand tint that keeps that contrast.
 * @cssprop [--lr-date-input-padding-block=var(--lr-form-control-padding-block)] - Text input block padding, scaled by `size`.
 * @cssprop [--lr-date-input-padding-inline=var(--lr-form-control-padding-inline)] - Inline padding of the input row, scaled by `size`.
 * @cssprop [--lr-date-input-font-size=var(--lr-form-control-font-size)] - Font size of the text input, scaled by `size`.
 * @cssprop [--lr-date-input-placeholder-color=var(--lr-color-text-quiet)] - Placeholder text color.
 * @cssprop [--lr-date-input-gap=var(--lr-space-xs)] - Gap between input-row children.
 * @cssprop [--lr-date-input-radius=var(--lr-radius)] - Input-row corner radius. `pill` changes its
 *   private default to `--lr-radius-pill`; an inherited or direct public value still wins.
 * @cssprop [--lr-date-input-focus-border-color=var(--lr-color-brand)] - Focused row border color.
 * @cssprop [--lr-date-input-action-color=var(--lr-color-text-quiet)] - Resting color of the clear and
 *   calendar (`expand-button`) actions; hover and press keep their own tokens.
 * @cssprop [--lr-date-input-action-hover-color=var(--lr-color-text)] - Clear/calendar action color on hover.
 * @cssprop [--lr-date-input-action-hover-bg=transparent] - Clear/calendar action background on hover.
 * @cssprop [--lr-date-input-action-hover-radius=var(--lr-date-input-radius)] - Clear/calendar action corner radius on hover.
 * @cssprop [--lr-date-input-action-active-color=var(--lr-date-input-action-hover-color,var(--lr-color-text))] - Clear/calendar action color while pressed.
 * @cssprop [--lr-date-input-action-active-bg=color-mix(...)] - Clear/calendar action background while pressed.
 * @cssprop [--lr-date-input-action-active-radius=var(--lr-date-input-radius)] - Clear/calendar action corner radius while pressed.
 * @cssprop [--lr-date-input-control-min-height=var(--lr-form-control-height)] - Minimum block size
 *   of the input row, read from the shared form-control height ladder so retuning
 *   `--lr-theme-form-control-height-*` moves this control and every sibling field together.
 *   The smallest tiers can grow to fit the action buttons' 24px minimum and row borders.
 * @cssprop --lr-date-input-control-height - Exact block size of the input row. Undeclared by
 *   default, so the row grows to fit its content (floored by `--lr-date-input-control-min-height`).
 *   Set it to pin a fixed height; the calendar toggle keeps its own 24x24 touch target even when
 *   this pins a shorter row.
 * @cssprop [--show-duration=var(--lr-duration-fast)] - Popup enter-transition duration (a time).
 * @cssprop [--hide-duration=var(--lr-duration-fast)] - Popup exit-transition duration (a time).
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-container-high)] - Calendar popup background, shared with other floating surfaces.
 * @cssprop [--lr-overlay-border=var(--lr-color-border)] - Calendar popup border color, retaining the form control's boundary contrast.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Calendar popup corner radius, shared with other floating surfaces.
 * @cssprop [--lr-date-input-fill=var(--lr-color-surface)] - Resting background of the input row.
 * The `filled`/`filled-outlined` treatments default it to `--lr-color-surface-raised`; a value set
 * here wins over every treatment.
 * @cssprop [--lr-date-input-border-color=var(--lr-color-border)] - Resting border color of the
 * input row, `transparent` by default on the `filled` treatment.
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
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot start - Adornment at the inline-start of the input row, before the text field.
 * @slot end - Adornment after the text field and the built-in clear action, and before the
 *   calendar toggle — so consumer content never sits outboard of the calendar button.
 * @slot clear-icon - Replaces the clear icon.
 * @slot expand-icon - Replaces the calendar icon.
 * @slot previous-icon - Replaces the previous-month icon in the calendar.
 * @slot next-icon - Replaces the next-month icon in the calendar.
 * @slot footer - Calendar footer content.
 * @slot day-YYYY-MM-DD - Content for an individual ISO calendar day.
 * @slot error - Lyra extension for custom validation markup.
 * @cssstate blank - Matches while the committed value is empty.
 * @cssstate disabled - Matches while disabled directly or through an ancestor fieldset.
 * @cssstate open - Matches while the calendar popover is open.
 * @cssstate range - Matches while `mode="range"` is active.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the calendar
 *   popup's `fixed` default, read from computed style when it is (re)positioned. Set it once on
 *   `:root`, a theme, or one clipping ancestor to change every unset date input beneath it; an
 *   unrecognized value falls back to `fixed`.
 * @cssstate required - Matches while `required` is set. Style with `lr-date-input:state(required)`.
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
export class LyraDateInput extends FormAssociated(LyraDateInputBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    chooseDate: LYRA_DEFAULT_chooseDate,
    clear: LYRA_DEFAULT_clear,
    date: LYRA_DEFAULT_date,
    dateInputFutureDisabled: LYRA_DEFAULT_dateInputFutureDisabled,
    dateInputInvalid: LYRA_DEFAULT_dateInputInvalid,
    dateInputMaxMessage: LYRA_DEFAULT_dateInputMaxMessage,
    dateInputMinMessage: LYRA_DEFAULT_dateInputMinMessage,
    dateInputPastDisabled: LYRA_DEFAULT_dateInputPastDisabled,
    durationInputMaximum: LYRA_DEFAULT_durationInputMaximum,
    durationInputMinimum: LYRA_DEFAULT_durationInputMinimum,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    openCalendar: LYRA_DEFAULT_openCalendar,
    valueInvalid: LYRA_DEFAULT_valueInvalid,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, sizes, styles];
  // Freeze the detached preset list while preserving each object’s identity for `appliedPreset`.
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = Object.freeze(['presets']);
  protected static override readonly identityCollectionProperties = Object.freeze(['presets']);

  static override properties = {
    mode: { reflect: true, noAccessor: true },
    min: { reflect: true, noAccessor: true },
    max: { reflect: true, noAccessor: true },
    readonly: { type: Boolean, reflect: true, noAccessor: true },
    disablePast: {
      type: Boolean,
      attribute: 'disable-past',
      reflect: true,
      noAccessor: true,
    },
    disableFuture: {
      type: Boolean,
      attribute: 'disable-future',
      reflect: true,
      noAccessor: true,
    },
  };

  private _appearance: LyraAppearance = 'outlined';
  /**
   * Visual treatment shared with other Lyra form controls -- the full five-value `LyraAppearance`
   * vocabulary, matching `<lr-select>`'s trigger and `<lr-combobox>`'s own `appearance`. A raw
   * attribute/property write outside this set, including a typo, clamps to the `'outlined'`
   * default rather than silently rendering unstyled.
   * @default 'outlined'
   */
  @property({ converter: APPEARANCE, reflect: true })
  get appearance(): LyraAppearance {
    return this._appearance;
  }
  set appearance(next: LyraAppearance) {
    const normalized = APPEARANCE.normalizeReflected(this, 'appearance', next);
    const old = this._appearance;
    this._appearance = normalized;
    if (normalized === old) return;
    this.requestUpdate('appearance', old);
  }
  /** Whether the calendar popup is open. Disabled or readonly controls reject direct reopen
   * attempts, including the synchronous fieldset cascade before its callback runs. */
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this._open;
  }
  set open(next: boolean) {
    void this.changeOpen(Boolean(next), false);
  }
  /** Shows the clear action while there is a value; same as `withClear`. */
  @property({ type: Boolean, reflect: true }) clearable = false;
  /** Alias of {@link clearable}. */
  @property({ type: Boolean, attribute: 'with-clear' }) withClear = false;
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  private _size: LyraSize = 'm';
  /** Visual size — the library-wide `2xs`–`xl` ladder shared with
   *  `lr-input`/`lr-select`/`lr-combobox`. `'2xs'` is the tightest tier, for dense
   *  toolbar-embedded fields. The Web Awesome / Shoelace spellings `small`/`medium`/`large` are
   *  accepted for `s`/`m`/`l`, so a migration is a tag rename with no attribute rewrite. */
  @property({ reflect: true, converter: requiredSizeConverter })
  get size(): LyraSize {
    return this._size;
  }
  set size(next: LyraSize) {
    const normalized = requiredSizeConverter.normalizeReflected(this, 'size', next);
    const old = this._size;
    this._size = normalized;
    if (normalized === old) return;
    this.requestUpdate('size', old);
  }
  /** Rounds the input row's corners to a full pill, mirroring `lr-input`'s own `pill`. It is a
   *  single override of `--lr-date-input-radius`, so a consumer setting that property directly
   *  still wins for a bespoke shape. */
  @property({ type: Boolean, reflect: true }) pill = false;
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
    const normalized = labelDisplayConverter.normalizeReflected(this, 'label-display', next);
    const old = this._labelDisplay;
    this._labelDisplay = normalized;
    if (normalized === old) return;
    this.requestUpdate('labelDisplay', old);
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
    const normalized = labelPlacementConverter.normalizeReflected(this, 'label-placement', next);
    const old = this._labelPlacement;
    this._labelPlacement = normalized;
    if (normalized === old) return;
    this.requestUpdate('labelPlacement', old);
  }
  @property() hint = '';
  @property({ attribute: 'error-text' }) errorText = '';
  /** Placeholder shown in the empty text input. A nonempty placeholder overrides the explicit date-format hint. */
  @property() placeholder = '';
  /** Forwarded to the internal `<input>`'s own `spellcheck`. Defaults to `true`, matching the
   *  native element's own default. Uses {@link spellcheckConverter} rather than Lit's default
   *  presence-based `type: Boolean` converter -- see that converter's doc comment. A bare
   *  `.spellcheck` property binding can still turn this off with `spellcheck="false"`; a Lit
   *  template can do the same with either that attribute string or a `.spellcheck=${false}`
   *  binding. */
  @property({ converter: spellcheckConverter }) override spellcheck = true;
  /** Forwarded to the internal `<input>`'s own `autocapitalize`. Empty string omits the
   *  attribute (browser default). */
  @property() override autocapitalize = '';
  private readonly autocorrectState = new AutocorrectState(this, true);
  /** Native editing-assistance state forwarded as canonical `autocorrect="on"|"off"`. Reads are
   *  boolean; writes accept the boolean IDL and the `'on'`/`'off'` vocabulary.
   * @default true
   */
  @property({ converter: autocorrectConverter })
  override get autocorrect(): boolean {
    return this.autocorrectState.value;
  }
  override set autocorrect(next: boolean | string) {
    this.autocorrectState.set(next);
  }
  /** Forwarded to the internal date text input. Empty strings preserve the browser default. */
  @property() autocomplete = '';
  @property({ attribute: 'inputmode' }) override inputMode = '';
  @property({ attribute: 'enterkeyhint' }) override enterKeyHint = '';
  /** Lowercase alias of {@link inputMode}. */
  declare inputmode: string;
  /** Lowercase alias of {@link enterKeyHint}. */
  declare enterkeyhint: string;
  /** Overrides the internal `<input>`'s computed accessible name. Wins over
   *  `label`/`placeholder`/the localized `date` fallback in that order --
   *  see the `aria-label` binding in `render()`. Attribute-reflects from a
   *  host-level `aria-label` so a plain-markup consumer gets ARIA-name
   *  forwarding without setting a JS property. */
  @property({ attribute: 'aria-label' }) accessibleLabel: string | null = null;
  @property() override locale = '';
  private _dateFormat: LyraDateInputFormat = 'auto';
  /** Editable date order and separators. `auto` follows the locale. The explicit patterns use
   * locale digits and keep the calendar language and ISO form value. Unsupported values use `auto`.
   * @default 'auto'
   */
  @property({ attribute: 'date-format', converter: DATE_FORMAT })
  get dateFormat(): LyraDateInputFormat {
    return this._dateFormat;
  }
  set dateFormat(next: LyraDateInputFormat) {
    this._dateFormat = DATE_FORMAT.normalize(next);
  }
  /** Number of months shown side by side, `1` or `2`. */
  @property({ converter: monthsConverter, reflect: true }) months: 1 | 2 = 1;
  private _firstDayOfWeek: LyraDateInputFirstDayOfWeek = 'auto';
  /** First weekday column: `sun`..`sat`, or `auto` to follow the effective locale. */
  @property({ attribute: 'first-day-of-week', reflect: true, converter: firstDayOfWeekConverter })
  get firstDayOfWeek(): LyraDateInputFirstDayOfWeek {
    return this._firstDayOfWeek;
  }
  set firstDayOfWeek(next: LyraDateInputFirstDayOfWeek) {
    const normalized = firstDayOfWeekConverter.normalizeReflected(this, 'first-day-of-week', next);
    const old = this._firstDayOfWeek;
    this._firstDayOfWeek = normalized;
    if (normalized === old) return;
    this.requestUpdate('firstDayOfWeek', old);
  }
  /** Weekday header style: `narrow`, `short` or `long`. */
  @property({
    attribute: 'weekday-format',
    converter: weekdayFormatConverter,
    reflect: true,
  })
  weekdayFormat: WeekdayFormat = 'short';

  /**
   * Quick-range options forwarded verbatim to the nested `<lr-date-picker>`; see that component's
   * own `presets` doc for the semantics. Range mode only, and unset renders nothing.
   *
   * Forwarded rather than reimplemented: the picker lives in this component's shadow root, so a
   * consumer has no route to it -- a CSS part cannot set a JS property -- and this compact
   * text-field-plus-popover shape is the one a dashboard time filter actually uses.
   */
  @property({ attribute: false }) presets: readonly LyraDateRangePreset[] = Object.freeze([]);

  /** Place the nested range calendar's preset list above the calendar or at its inline start. The popup
   * widens for a start column only while at least one preset can render. */
  @property({ attribute: 'presets-placement' }) presetsPlacement: LyraDatePickerPresetsPlacement = 'top';
  /** Allows omitted `start` and/or `end` preset bounds to remain open when `min`/`max` are unset. */
  @property({ type: Boolean, attribute: 'allow-open-bounds', reflect: true }) allowOpenBounds = false;
  private _presetCommit: LyraDatePickerPresetCommit = 'immediate';
  /** Whether clicking a quick-range preset commits immediately (`immediate`, default) or stages an
   *  `input`-only edit (`staged`) without closing the popup. */
  @property({ attribute: 'preset-commit', reflect: true, converter: presetCommitConverter })
  get presetCommit(): LyraDatePickerPresetCommit {
    return this._presetCommit;
  }
  set presetCommit(next: LyraDatePickerPresetCommit) {
    const normalized = presetCommitConverter.normalizeReflected(this, 'preset-commit', next);
    const old = this._presetCommit;
    this._presetCommit = normalized;
    if (normalized === old) return;
    this.requestUpdate('presetCommit', old);
  }

  private _appliedPreset?: LyraDateRangePreset;

  /**
   * The preset whose button produced the current `value`, or `undefined` when the value was picked
   * on the calendar, typed into the field, cleared, or reset. Read it inside your own
   * `change`/`input` handler.
   *
   * Mirrors the nested `<lr-date-picker>`'s own `appliedPreset` across this shadow boundary,
   * because the readback is what the compact popover shape needs most: a dashboard filter has to
   * persist WHICH preset is active rather than the pair it froze to -- "Last 7 days" must still
   * mean the last 7 days after tomorrow's reload. That fact is not recoverable from `value`:
   * re-deriving it by string-matching is the mapping table `presets` exists to delete, and it is
   * ambiguous anyway (Today and This month coincide on the 1st of a month, and a hand-picked range
   * can equal a preset's pair by construction). The picker instance itself is unreachable from
   * outside -- a CSS part cannot yield it -- so a consumer cannot read it there.
   *
   * A property rather than an event detail, for the same reason it is one on the picker:
   * `input`/`change` here are NATIVE events, deliberately indistinguishable from a manual
   * selection so existing handlers need no special case, and a native Event cannot carry a detail
   * without changing its type. The mirror is updated before those events are relayed, so a handler
   * reading it observes the preset that caused the very commit it is handling; it is `undefined`
   * while the popover has never been opened, since no preset button has run.
   */
  get appliedPreset(): LyraDateRangePreset | undefined {
    return this._appliedPreset;
  }
  /** Shows the days of adjacent months in the leading and trailing cells of the grid. */
  @property({ type: Boolean, attribute: 'with-outside-days', reflect: true })
  withOutsideDays = false;
  /** Shows a week-number column. */
  @property({ type: Boolean, attribute: 'with-week-numbers', reflect: true })
  withWeekNumbers = false;
  /** Dates to disable: a comma/space-separated string of ISO dates, or an array of ISO strings or `Date` objects.
   * The first 10,000 entries count; entries that are not days in years 0000-9999 are ignored. */
  @property({ attribute: 'disabled-dates' })
  disabledDates: LyraDatePickerDisabledDates = '';
  /** Weekdays to disable, as comma- or space-separated names or numbers (`0` = Sunday, e.g. `sat,sun`).
   * From script, a single integer `0`-`6` or an array of names or digits also works; any other non-string value disables nothing. */
  @property({ attribute: 'disabled-days-of-week' }) disabledDaysOfWeek = '';
  /** Optional JavaScript predicate that disables matching calendar dates. */
  @property({ attribute: false }) isDateDisabled?: (date: Date) => boolean;
  /** Optional JavaScript renderer for individual calendar-day content. */
  @property({ attribute: false }) dayContent?: LyraDatePickerDayContent;
  /** Minimum range length in inclusive days; `0` means no minimum. Day ranges only. */
  // numeric-guard-exempt: evaluateDateInputValidity() in date-input-validity.ts guards minRange through finiteCount() (and lr-date-picker guards the forwarded bound).
  @property({ converter: blankNumberConverter(0), attribute: 'min-range', reflect: true })
  minRange = 0;
  /** Maximum range length in inclusive days; `0` means no maximum. Day ranges only. */
  // numeric-guard-exempt: evaluateDateInputValidity() in date-input-validity.ts guards maxRange through finiteCount() (and lr-date-picker guards the forwarded bound).
  @property({ converter: blankNumberConverter(0), attribute: 'max-range', reflect: true })
  maxRange = 0;
  /** Whether the previous/next buttons move by the number of visible `months` or by a single month. */
  @property({ converter: pageByConverter, attribute: 'page-by', reflect: true })
  pageBy: LyraDatePickerPageBy = 'months';
  /** IANA reporting zone for instant accessors, today and preset anchors. Empty uses the browser zone. */
  @property({ attribute: 'time-zone' }) timeZone = '';

  /** ISO date (`YYYY-MM-DD`) that overrides what counts as today; empty uses the system date. */
  @property({ reflect: true }) today = '';
  /** Gap in pixels between the field and the calendar popover. */
  @property({ converter: blankNumberConverter(0), reflect: true }) distance = 0;
  /** Popover placement relative to the field (`top`, `right`, `bottom`, `left`, each with optional `-start`/`-end`). */
  @property({ converter: placementConverter, reflect: true })
  placement: LyraDateInputPlacement = 'bottom-start';
  /**
   * Shows the open calendar popover in the browser top layer wherever the native Popover API
   * exists, so it paints above every page layer whatever the stacking contexts around it. Use it
   * inside a fixed or sticky header, toolbar or rail with its own `z-index` that a sibling surface
   * stacked higher would otherwise cover: such an ancestor is only a stacking context, not a
   * containing block, so the automatic top-layer escape never applies, and no `z-index` on the
   * popover can lift it out of that ancestor's context. While set, the popover is placed with the
   * `fixed` strategy whatever `positioning-strategy` resolves to; no DOM node moves, so anchoring,
   * RTL placement, focus, Escape and the show/hide transition are unchanged. It stays promoted
   * through its hide transition and leaves the top layer once it settles closed. Stacking contexts
   * are deliberately not detected automatically. Without native Popover API support the popover
   * keeps its ordinary `z-index` stacking. Same contract as `<lr-popover>`'s `top-layer`. Changes
   * apply live while open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;
  /** Event names that mark the control as user-interacted, alongside leaving the field, a clear and a
   * reported failure. The one flag drives `aria-invalid`, `data-invalid` and `:state(user-*)`; only
   * the array's own string entries count (the first 64). */
  @property({ attribute: false }) assumeInteractionOn: string[] = ['input'];
  /** Additional JavaScript validators run after the intrinsic date constraints. Accepts a
   * function, an object with `validate(value, input)`, or the mapped object-validator shape with
   * `checkValidity(input)` and `{ isValid, message, invalidKeys }` results. Object validators can
   * list host `observedAttributes` that should trigger live revalidation. */
  @property({ attribute: false }) validators: LyraDateInputValidator[] = [];
  /** Accessible label for the clear button. Omitted copy localizes; explicit text,
   * including the built-in English label or an empty string, wins verbatim.
   * @default ''
   */
  @property({ attribute: 'clear-label' })
  clearLabel = '';
  private clearLabelAuthored = false;

  /** Accessible label for the calendar-toggle button. Omitted copy localizes; explicit text,
   * including the built-in English label or an empty string, wins verbatim.
   * @default ''
   */
  @property({ attribute: 'open-label' })
  openLabel = '';
  private openLabelAuthored = false;

  /** Accessible label for the calendar popover dialog. Omitted copy localizes; explicit text,
   * including the built-in English label or an empty string, wins verbatim.
   * @default 'Choose date'
   */
  @property({ attribute: 'dialog-label' })
  dialogLabel = 'Choose date';
  private dialogLabelAuthored = false;

  @query('input[part="input"]') private inputElement?: HTMLInputElement;
  private validationTargetOverride?: HTMLElement;
  /** Remember the Enter commit so the browser’s native change cannot emit a second event pair. */
  private enterCommittedText: string | null = null;
  /** Set while the field's own text commits; that text is already on screen. */
  private committingTypedText = false;
  private requestingOpen = false;
  private transitionCompletion?: { opening: boolean; promise: Promise<void> };
  private forcingClose = false;
  /** Generate an InputEvent only for edits committed without a preceding native input event. */
  private inputRelayedSinceCommit = false;
  /** Uncommitted user-typed text kept across intermediate re-renders so live() never wipes a draft. */
  private typedDraft: string | null = null;
  private previousCalendarValue?: string;

  private cleanupFn?: DeferredOperationHandle;
  private notifyPopupSettlement = false;
  private readonly popupController = new PopupController({
    host: this,
    popup: () => this.renderRoot.querySelector('[part="popup"]'),
    emit: (name, cancelable) => this.notifyPopupSettlement && emitPopupEvent(this, name, cancelable),
    // A press in a higher overlay must leave this popup open.
    onPointer: outsidePressHandler(this, {
      overlay: () => this.overlayHandle,
      dismiss: () => void this.hide(false),
    }),
  });
  private visibilityListenerDocument?: Document;
  private visibilityListener?: () => void;
  private overlayHandle?: OverlayHandle;
  private restorePopupFocusOnClose = false;
  /**
   * Hide after closing to prevent scroll overflow. Unhide in willUpdate() before placement
   * measures the popup.
   */
  @state() private popupHidden = true;
  /**
   * Start the transition after placement, one render after unhiding, so opacity and transform
   * have a painted starting state.
   */
  @placedAttribute('[part="popup"]', 'data-positioned') private popupPositioned = false;
  private interactionListeners = new Map<string, EventListener>();
  private daySlotObserver?: MutationObserver;
  private disabledDateKeysCache?: [unknown, ReadonlySet<string>];
  private disabledWeekdaysCache?: [string, ReadonlySet<number>];
  private renderedDaySlots = '';
  private disposeValidatorObserver?: () => void;
  private localDescriptionIds = '';
  private externalDescription?: NativeControlDescriptionLease;
  private inputId = nextId('date-input');
  private popupId = nextId('date-popup');
  // Share interaction state across aria-invalid, data-invalid and user-validity states.
  private get touched(): boolean {
    return this.hasInteracted;
  }

  protected override interactionChanged(): void {
    this.requestUpdate();
  }

  /** No host event marks interaction by itself: the date field's own blur and the events named in
   * `assumeInteractionOn` do, through their own listeners. A host `focusout` also fires while a
   * closing popup force-blurs its content inside an update, which is no user turn. */
  protected override countsAsInteraction(event: Event): boolean {
    void event;
    return false;
  }

  static override get observedAttributes(): string[] {
    const attributes = super.observedAttributes;
    observeReactivePropertyWrites(this.prototype, ['clearLabel', 'openLabel', 'dialogLabel'], (instance: LyraDateInput, name, value) => {
      const authored = value != null;
      let ownershipChanged = false;
      switch (name) {
        case 'clearLabel':
          // The field initializer precedes its ownership flag; later equal writes are authored.
          if (instance.clearLabelAuthored === undefined) return;
          ownershipChanged = authored !== instance.clearLabelAuthored;
          instance.clearLabelAuthored = authored;
          break;
        case 'openLabel':
          // The field initializer precedes its ownership flag; later equal writes are authored.
          if (instance.openLabelAuthored === undefined) return;
          ownershipChanged = authored !== instance.openLabelAuthored;
          instance.openLabelAuthored = authored;
          break;
        case 'dialogLabel':
          // The field initializer precedes its ownership flag; later equal writes are authored.
          if (instance.dialogLabelAuthored === undefined) return;
          ownershipChanged = authored !== instance.dialogLabelAuthored;
          instance.dialogLabelAuthored = authored;
          break;
      }
      if (ownershipChanged) instance.requestUpdate();
    });
    return attributes;
  }

  constructor() {
    super();
    new GlassScrollLayer(this, '[part="popup"]', () => this.open);
    installInteractionOnInvalid(this, () => this.setInteracted(true));
  }
  // The slot child prevents :empty from matching. Hide empty parts explicitly, including the
  // label box that owns the required marker.
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }
  private get hasStartSlot(): boolean { return this.slotPresence.has('start'); }
  private get hasEndSlot(): boolean { return this.slotPresence.has('end'); }
  // oxlint-disable-next-line no-unused-private-class-members -- each bump schedules a render; tests read the count to prove revalidation ran.
  @state() private validityRevision = 0;

  private _mode: 'single' | 'range' = 'single';
  private _min = '';
  private _max = '';
  private _open = false;
  private _readonly = false;
  private _disablePast = false;
  private _disableFuture = false;
  private typedBadInput = false;
  /** Clock seam for temporal validity and deterministic day-boundary tests. */
  private now = (): Date => new Date();

  private _granularity: LyraDatePickerGranularity = 'day';
  private reconciledWeekStart?: number;

  /** Select one day, whole week, month (YYYY-MM) or year (YYYY). Month and year select one period in either mode.
   * Changing it keeps the selected period: a month or year becomes its first day (or month), a day its
   * week, month or year, and a range keeps its first day. A week selected in single mode becomes its
   * first day when the granularity returns to `day`.
   * @default 'day'
   */
  @property({ converter: granularityConverter })
  get granularity(): LyraDatePickerGranularity {
    return this._granularity;
  }

  set granularity(next: LyraDatePickerGranularity) {
    const old = this._granularity;
    this._granularity = normalizeGranularity(next);
    if (this._granularity === old) return;
    this.#reconcilePeriodValue();
    this.requestUpdate('granularity', old);
  }

  #reconcilePeriodValue(rebaseFromWeekStart?: number): void {
    const { dirty, value: current } = this.captureLiveValueCheckpoint();
    let source = dirty ? current : this.defaultValue;
    if (dirty && rebaseFromWeekStart !== undefined && source) {
      source = rebaseWeekSourceValue(source, rebaseFromWeekStart);
    }
    const value = this.#normalizeCommittedValue(
      periodAnchorSource(source, this.#rangeMode, this.granularity),
    );
    this.restoreLiveValueCheckpoint({ dirty, value });
    this.internals.setFormValue(this.#isIncompleteRangeValue(value) ? '' : value);
    this.syncCustomStates();
  }

  get #coarsePeriod(): boolean {
    return isCoarseGranularity(this.granularity);
  }

  get #rangeMode(): boolean {
    return !this.#coarsePeriod && this.mode === 'range';
  }

  get #allowsOpenRange(): boolean {
    if (this.allowOpenBounds) return true;
    const presets: unknown = this.presets;
    return isSafeArray(presets) && canonicalDateRangePresets(presets).some((preset) => preset.openBounds);
  }

  get #formatContext(): DateInputFormatContext {
    return {
      granularity: this.granularity,
      rangeMode: this.#rangeMode,
      allowOpenRange: this.#allowsOpenRange,
      dateFormat: this.dateFormat,
      firstDayOfWeek: this.firstDayOfWeek,
      effectiveLocale: this.effectiveLocale,
      formatLocaleNumber: (value, options) => this.formatLocaleNumber(value, options),
    };
  }

  /** Mirrors when the nested picker renders its quick-range row at the inline start. */
  get #hasSidePresets(): boolean {
    const presets: unknown = this.presets;
    // Only presets the picker can render count; a list of blank or malformed entries renders none.
    return this.#rangeMode && this.granularity === 'day' && this.presetsPlacement === 'start' &&
      isSafeArray(presets) && canonicalDateRangePresets(presets).length > 0;
  }

  /** Selection mode: `single` date or `range` of two dates; any other value becomes `single`. */
  get mode(): 'single' | 'range' {
    return this._mode;
  }

  set mode(next: 'single' | 'range') {
    const old = this._mode;
    this._mode = next === 'range' ? 'range' : 'single';
    this.internals.setFormValue(
      this.#isIncompleteRangeValue(this.value) ? '' : this.value
    );
    this.updateValidity();
    this.syncCustomStates();
    this.requestUpdate('mode', old);
  }

  /** Earliest selectable date as ISO `YYYY-MM-DD`; dates before it are disabled and fail validation. Empty means no lower bound. */
  get min(): string {
    return this._min;
  }

  set min(next: string) {
    const old = this._min;
    this._min = next ?? '';
    this.updateValidity();
    this.requestUpdate('min', old);
  }

  /** Latest selectable date as ISO `YYYY-MM-DD`; dates after it are disabled and fail validation. Empty means no upper bound. */
  get max(): string {
    return this._max;
  }

  set max(next: string) {
    const old = this._max;
    this._max = next ?? '';
    this.updateValidity();
    this.requestUpdate('max', old);
  }

  get readonly(): boolean {
    return this._readonly;
  }

  set readonly(next: boolean) {
    const old = this._readonly;
    this._readonly = Boolean(next);
    this.toggleAttribute('readonly', this._readonly);
    if (this._readonly) this.forceClose();
    this.updateValidity();
    this.requestUpdate('readonly', old);
  }

  override get disabled(): boolean {
    return super.disabled;
  }

  override set disabled(next: boolean) {
    super.disabled = next;
    if (next) this.forceClose();
    this.syncCustomStates();
  }

  /** Disables every date before today. */
  get disablePast(): boolean {
    return this._disablePast;
  }

  set disablePast(next: boolean) {
    const old = this._disablePast;
    this._disablePast = Boolean(next);
    this.updateValidity();
    this.requestUpdate('disablePast', old);
  }

  /** Disables every date after today. */
  get disableFuture(): boolean {
    return this._disableFuture;
  }

  set disableFuture(next: boolean) {
    const old = this._disableFuture;
    this._disableFuture = Boolean(next);
    this.updateValidity();
    this.requestUpdate('disableFuture', old);
  }

  /** The underlying date text input for platform-specific integrations. */
  get input(): HTMLInputElement | undefined {
    return this.inputElement;
  }

  declare selectionStart: number | null;
  declare selectionEnd: number | null;
  declare selectionDirection: LyraDateInputSelectionDirection | null;

  override get value(): string {
    return super.value;
  }

  override set value(next: string) {
    this[REPLACE_VALUE](next, true);
  }

  /** @internal */
  [REPLACE_VALUE](next: string, unlessEcho = false): void {
    const old = super.value;
    const normalized = this.#normalizeCommittedValue(next ?? '');
    const echo = unlessEcho && isEditEcho(this, normalized);
    if (!echo) {
      this.previousCalendarValue = undefined;
      this.#setTypedBadInput(false);
    }
    super.value = normalized;
    // Keep a partial range visible but submit an empty string for the named field.
    this.internals.setFormValue(
      this.#isIncompleteRangeValue(normalized) ? '' : normalized
    );
    this.syncCustomStates();
    // Only a value change also ends Enter suppression.
    if (normalized !== old) this.valueReplaced();
    else if (!echo) this.discardTypedDraft();
  }

  /** Ends the Enter commit window and shows a value that did not come from the typed text. */
  private valueReplaced(): void {
    this.enterCommittedText = null;
    this.discardTypedDraft();
  }

  private discardTypedDraft(): void {
    if (this.committingTypedText) return;
    this.typedDraft = null;
    this.inputRelayedSinceCommit = false;
    if (this.inputElement) this.inputElement.value = this.#displayText;
  }

  /** The value as a `Date` in single mode, or `null` for an empty/invalid value or in range mode; setting a valid `Date` writes its ISO date to `value`, anything else clears it. */
  get valueAsDate(): Date | null {
    if (!this.timeZone) return this.valueAsLocalDate;
    if (this.#rangeMode) return null;
    const local = this.valueAsLocalDate;
    const iso = this.#coarsePeriod ? local && formatISO(local) : this.value.split('/')[0];
    return iso && local ? zonedDateToInstant(iso, this.timeZone) : null;
  }

  set valueAsDate(next: Date | null) {
    if (!this.timeZone) { this.valueAsLocalDate = next; return; }
    const iso = calendarDayOf(next, this.timeZone);
    this.value = iso;
  }

  /** The selected date at browser-local midnight, independently of timeZone. */
  get valueAsLocalDate(): Date | null {
    return this.#rangeMode ? null : this.#valueDates(this.value)?.[0] ?? null;
  }

  set valueAsLocalDate(next: Date | null) {
    const date = copyNativeDate(next);
    this.value = date ? formatISO(date) : '';
  }

  /** The value at UTC midnight, like a native date input's `valueAsDate`. */
  get valueAsUTCDate(): Date | null {
    const local = this.valueAsLocalDate;
    return local ? utcDate(local.getFullYear(), local.getMonth(), local.getDate()) : null;
  }

  set valueAsUTCDate(next: Date | null) {
    const date = copyNativeDate(next);
    this.valueAsLocalDate = date && localDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  }

  /** Date range. In a named zone the end is its final millisecond. Writes normalize reversed days silently;
   * an endpoint outside years 0000-9999 is dropped, and a range whose fields throw clears the value. */
  get valueAsRange(): DateRange {
    if (!this.#rangeMode && this.granularity !== 'week') return { from: null, to: null };
    const [from = '', to = ''] = this.value.split('/');
    if (this.timeZone) return { from: zonedDateToInstant(from, this.timeZone), to: zonedDateToInstant(to, this.timeZone, 'end') };
    return { from: this.parseStrictISO(from), to: this.parseStrictISO(to) };
  }

  set valueAsRange(next: DateRange) {
    this.value = dateRangeValue(next, this.timeZone);
  }

  /** Native input used as the browser validation bubble's focus anchor. */
  get validationTarget(): HTMLElement | undefined {
    return this.validationTargetOverride ?? this.inputElement;
  }

  set validationTarget(next: HTMLElement | undefined) {
    const old = this.validationTarget;
    this.validationTargetOverride = next ?? undefined;
    this.requestUpdate('validationTarget', old);
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | undefined {
    return this.validationTarget;
  }

  /** Clear consumer-supplied validity, then recompute intrinsic and configured validators. */
  override resetValidity(): void {
    this.setCustomValidity('');
    this.updateValidity();
  }

  #setTypedBadInput(next: boolean): void {
    const old = this.typedBadInput;
    this.typedBadInput = next;
    if (old !== next) this.requestUpdate('typedBadInput', old);
  }

  private parseStrictISO(value: string): Date | null {
    return parseStrictISO(value);
  }

  #normalizeCommittedValue(value: string): string {
    return normalizeDateInputValue(value, this.#formatContext);
  }

  /** The first range click commits a valid single ISO date while the second endpoint is pending. */
  #isIncompleteRangeValue(value: string): boolean {
    return isIncompleteRangeValue(value, this.#rangeMode);
  }

  #valueDates(value: string): Date[] | null {
    return extractDateInputDates(
      value,
      {
        granularity: this.granularity,
        rangeMode: this.#rangeMode,
        allowOpenRange: this.#allowsOpenRange,
      },
      (text) => this.parseStrictISO(text),
    );
  }

  private get disabledWeekdays(): ReadonlySet<number> {
    const source = this.disabledDaysOfWeek;
    if (!this.disabledWeekdaysCache || this.disabledWeekdaysCache[0] !== source) {
      this.disabledWeekdaysCache = [source, parseDisabledWeekdays(source)];
    }
    return this.disabledWeekdaysCache[1];
  }

  private get disabledDateKeys(): ReadonlySet<string> {
    const source = this.disabledDates;
    if (!this.disabledDateKeysCache || this.disabledDateKeysCache[0] !== source) {
      this.disabledDateKeysCache = [source, new Set(projectDisabledDateKeys(source))];
    }
    return this.disabledDateKeysCache[1];
  }

  protected override updateValidity(): void {
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    const { flags, message } = evaluateDateInputValidity({
      host: this,
      value: this.value,
      required: this.required,
      typedBadInput: this.typedBadInput,
      min: this.min,
      max: this.max,
      today: this.today,
      timeZone: this.timeZone,
      now: this.now,
      disablePast: this.disablePast,
      disableFuture: this.disableFuture,
      granularity: this.granularity,
      rangeMode: this.#rangeMode,
      allowOpenRange: this.#allowsOpenRange,
      firstDayOfWeek: this.firstDayOfWeek,
      effectiveLocale: this.effectiveLocale,
      minRange: this.minRange,
      maxRange: this.maxRange,
      disabledDateKeys: this.disabledDateKeys,
      disabledWeekdays: this.disabledWeekdays,
      isDateDisabled: this.isDateDisabled,
      validators: this.validators,
      parseStrictISO: (text) => this.parseStrictISO(text),
      displayDate: (date) => this.#displayDate(date),
      localize: (key, fallback, values) => this.localize(key, fallback, values),
    });
    this[SET_ANCHORED_VALIDITY](flags, message);
  }

  override checkValidity(): boolean {
    this.updateValidity();
    return super.checkValidity();
  }

  override reportValidity(): boolean {
    this.updateValidity();
    return super.reportValidity();
  }

  private onVisibilityChange = (): void => {
    if (this.ownerDocument.visibilityState !== 'visible') return;
    // Only these constraints can read the current day; a return to the tab cannot change the rest.
    const validators = this.validators;
    if (!this.disablePast && !this.disableFuture && !this.isDateDisabled &&
      !(isSafeArray(validators) && validators.length > 0)) return;
    this.updateValidity();
    this.validityRevision++;
  };

  private bindVisibilityListener(): void {
    if (!this.isConnected) return;
    const ownerDocument = this.ownerDocument;
    if (
      this.visibilityListenerDocument === ownerDocument &&
      this.visibilityListener
    )
      return;
    this.unbindVisibilityListener();
    const listener = (): void => {
      if (
        this.visibilityListener !== listener ||
        this.visibilityListenerDocument !== ownerDocument ||
        !this.isConnected ||
        this.ownerDocument !== ownerDocument
      ) {
        return;
      }
      this.onVisibilityChange();
    };
    this.visibilityListenerDocument = ownerDocument;
    this.visibilityListener = listener;
    ownerDocument.addEventListener('visibilitychange', listener);
  }

  private unbindVisibilityListener(): void {
    if (this.visibilityListenerDocument && this.visibilityListener) {
      this.visibilityListenerDocument.removeEventListener(
        'visibilitychange',
        this.visibilityListener
      );
    }
    this.visibilityListenerDocument = undefined;
    this.visibilityListener = undefined;
  }

  #displayDate(date: Date): string {
    return formatDisplayDate(
      date,
      this.dateFormat,
      this.effectiveLocale,
      (value, options) => this.formatLocaleNumber(value, options),
    );
  }

  get #entryPlaceholder(): string {
    return entryDatePlaceholder(
      this.placeholder,
      this.granularity,
      this.dateFormat,
      this.#rangeMode,
    );
  }

  get #displayText(): string {
    return formatDateInputDisplayText(this.value, this.#formatContext);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.granularity === 'week') {
      const firstDay = resolveFirstDayOfWeek(this.firstDayOfWeek, this.effectiveLocale);
      const previousFirstDay = this.reconciledWeekStart;
      const rebase = previousFirstDay !== undefined && firstDay !== previousFirstDay;
      this.reconciledWeekStart = firstDay;
      if (rebase || changed.has('firstDayOfWeek') || changed.has('locale') || changed.has('mode')) {
        this.#reconcilePeriodValue(rebase && !changed.has('value') && !changed.has('granularity') ? previousFirstDay : undefined);
      }
    } else {
      this.reconciledWeekStart = undefined;
    }
    if (changed.has('open')) {
      if (this.open && this.isConnected) {
        this.popupController.bindPointer();
      } else {
        this.popupController.unbindPointer();
      }
      this.popupPositioned = false;
    }
    if (this.open) this.popupHidden = false;
  }

  /** Open the calendar popover, unless the cancelable `lr-show` request is vetoed. */
  show(): Promise<void> {
    return this.changeOpen(true, true);
  }
  /** Close the calendar popover, unless the cancelable `lr-hide` request is vetoed. */
  hide(restoreFocus: boolean = false): Promise<void> {
    return this.changeOpen(false, true, restoreFocus);
  }

  private changeOpen(next: boolean, notify: boolean, restoreFocus = false): Promise<void> {
    const old = this._open;
    const opening = next && !this.readonly && !isLiveDisabled(this);
    if (notify && this.transitionCompletion?.opening === opening && (opening === old || this.requestingOpen)) {
      return this.transitionCompletion.promise;
    }
    if (opening === old || (notify && this.requestingOpen)) {
      if (next !== old) this.toggleAttribute('open', old);
      return Promise.resolve();
    }
    const live = this.hasUpdated && this.isConnected;
    const previous = this.transitionCompletion;
    let finish!: (transition?: Promise<void>) => void;
    const settled = new Promise<void>(resolve => { finish = resolve; });
    this.transitionCompletion = { opening, promise: settled };
    if (live && notify) {
      this.requestingOpen = true;
      try {
        const request = opening
          ? this.emit('lr-show', null, { cancelable: true })
          : this.emit('lr-hide', null, { cancelable: !this.forcingClose });
        const blocked = this.readonly || isLiveDisabled(this);
        if (!this.isConnected || this._open !== old || (opening ? blocked || request.defaultPrevented : !blocked && request.defaultPrevented)) {
          this.toggleAttribute('open', this._open);
          if (this.transitionCompletion?.promise === settled) this.transitionCompletion = previous;
          finish();
          return settled;
        }
      } finally {
        this.requestingOpen = false;
      }
    }
    // Only an accepted reversal supersedes the earlier direction's waiters.
    finish(live ? this.popupController.wait(opening) : undefined);
    this.notifyPopupSettlement = notify;
    this.restorePopupFocusOnClose ||= restoreFocus;
    this._open = opening;
    this.requestUpdate('open', old);
    if (live) void this.settleTransition(opening ? 'lr-after-show' : 'lr-after-hide');
    return settled;
  }

  /** Closes with a non-cancelable `lr-hide`: a disabled or readonly field cannot stay open. */
  private forceClose(): void {
    this.forcingClose = true;
    try {
      void this.hide();
    } finally {
      this.forcingClose = false;
    }
  }

  private reconnectOpenPopup(): void {
    if (!this.isConnected || !this.open) return;
    this.popupController.bindPointer();
    this.cleanupFn?.();
    const anchor = this.renderRoot.querySelector(
      '[part="input-wrapper"]'
    ) as HTMLElement | null;
    const popup = this.renderRoot.querySelector(
      '[part="popup"]'
    ) as HTMLElement | null;
    if (!anchor || !popup) return;
    this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, this.topLayer);
    this.cleanupFn = place(anchor, popup, {
      placement: rtlAwarePlacement(normalizeDateInputPlacement(this.placement), this),
      offset: finiteNumber(this.distance, 0),
      ...topLayerPlacement(this.topLayer, resolveEffectivePositioningStrategy(this, undefined, 'fixed')),
    });
    this.watchPopupPlacement(this.cleanupFn);
    this.overlayHandle?.deactivate({ restoreFocus: false });
    this.overlayHandle = activateNonmodalOverlay({
      host: this,
      panel: () =>
        this.renderRoot.querySelector('[part="popup"]') as HTMLElement | null,
      onEscape: () => {
        void this.hide(true);
      },
      onBackdrop: () => void this.hide(false),
    });
  }

  private watchPopupPlacement(operation: DeferredOperationHandle): void {
    void operation.ready.then((positioned) => {
      if (this.cleanupFn !== operation || !this.open || !this.isConnected) return;
      this.popupPositioned = positioned;
      if (!positioned) {
        this.popupController.release('lr-after-show');
        this.forceClose();
        this.popupHidden = true;
      }
    });
  }

  private settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    return this.popupController.settle(event, {
      waitForPosition: async (stale) => {
        const positioned = await waitForDeferredPlacement(() => this.cleanupFn);
        if (stale() || !this.open) return false;
        return positioned;
      },
      conceal: () => { this.popupHidden = true; },
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.observeDaySlots();
    this.syncExternalDescription();
    this.bindVisibilityListener();
    this.syncInteractionListeners();
    this.syncValidatorAttributeObserver();
    this.syncCustomStates();
    if (this.hasUpdated && this.open)
      queueMicrotask(() => this.reconnectOpenPopup());
  }

  private daySlotNames(): string[] {
    return [
      ...new Set(
        Array.from(this.children ?? [])
          .map((child) => child.getAttribute('slot') ?? '')
          .filter((name) => /^day-\d{4}-\d{2}-\d{2}$/.test(name))
      ),
    ];
  }

  /** Re-renders when day content changes, so late day slots get forwarded. */
  private observeDaySlots(): void {
    const Observer = this.ownerDocument.defaultView?.MutationObserver;
    if (this.daySlotObserver || !Observer) return;
    this.daySlotObserver = new Observer(() => {
      if (this.daySlotNames().join(' ') !== this.renderedDaySlots) this.requestUpdate();
    });
    this.daySlotObserver.observe(this, { childList: true, subtree: true, attributeFilter: ['slot'] });
  }

  /** Unlike `clear()`, the clear button returns focus to the field. */
  private onClearClick = (): void => {
    this.clear();
    this.inputElement?.focus();
  };

  /** Clear the value (`input`, `change`, `lr-clear`); inert while blank, disabled or readonly. */
  clear(): void {
    if (!this.value || isLiveDisabled(this) || this.readonly) return;
    // Clearing counts as interaction so required errors appear before blur.
    this.setInteracted(true);
    // Clear the preset before listeners read it.
    this._appliedPreset = undefined;
    const detail = { value: '', previousValue: this.value };
    this.typedDraft = null;
    this.value = '';
    this.inputRelayedSinceCommit = false;
    dispatchNativeInputEvent(this, { inputType: 'deleteContentBackward' });
    this.emit('lr-input', detail);
    dispatchNativeEvent(this, 'change');
    this.emit('lr-change', detail);
    this.emit('lr-clear');
  }

  private syncInteractionListeners(): void {
    const requested = new Set<string>();
    const names: unknown = this.assumeInteractionOn;
    const length = isSafeArray(names) ? readOwnArrayLength(names) : undefined;
    // Own data entries only, so an accessor or proxy trap cannot run, and a bounded count.
    for (let index = 0; index < Math.min(length ?? 0, MAX_INTERACTION_EVENT_NAMES); index += 1) {
      const name = readOwnDataValue(names as object, String(index));
      if (typeof name === 'string' && name.length > 0) requested.add(name);
    }
    for (const [name, listener] of this.interactionListeners) {
      if (requested.has(name)) continue;
      this.removeEventListener(name, listener);
      this.interactionListeners.delete(name);
    }
    for (const name of requested) {
      if (this.interactionListeners.has(name)) continue;
      const listener: EventListener = () => {
        this.setInteracted(true);
        this.syncCustomStates();
      };
      this.addEventListener(name, listener);
      this.interactionListeners.set(name, listener);
    }
  }

  private syncValidatorAttributeObserver(): void {
    this.disposeValidatorObserver?.();
    this.disposeValidatorObserver = observeValidatorAttributes(this, this.validators, () => {
      this.updateValidity();
      this.validityRevision++;
    });
  }

  private syncCustomStates(): void {
    setCustomState(this.internals, 'blank', this.value === '');
    setCustomState(this.internals, 'disabled', this.effectiveDisabled);
    setCustomState(this.internals, 'open', this.open);
    setCustomState(this.internals, 'range', this.#rangeMode);
  }

  override disconnectedCallback(): void {
    this.popupHidden = true;
    this.daySlotObserver?.disconnect();
    this.daySlotObserver = undefined;
    const externalDescription = this.externalDescription;
    this.externalDescription = undefined;
    this.popupController.cancel();
    const cleanup = this.cleanupFn;
    this.cleanupFn = undefined;
    const overlayHandle = this.overlayHandle;
    this.overlayHandle = undefined;
    this.unbindVisibilityListener();
    this.popupController.unbindPointer();
    this.disposeValidatorObserver?.();
    this.disposeValidatorObserver = undefined;
    this.restorePopupFocusOnClose = false;
    for (const [name, listener] of this.interactionListeners)
      this.removeEventListener(name, listener);
    this.interactionListeners.clear();
    // A stale Enter marker could swallow the first change after reconnect.
    this.enterCommittedText = null;
    this.typedDraft = null;
    this.inputRelayedSinceCommit = false;
    // Reset open so the next opening rebinds positioning to the relocated anchor.
    const wasOpen = this._open;
    this._open = false;
    this.requestUpdate('open', wasOpen);
    super.disconnectedCallback();
    // Release DOM leases last. Attribute or popover mutations can synchronously trigger adoption
    // and connection callbacks during a cross-document move.
    externalDescription?.release();
    cleanup?.();
    overlayHandle?.deactivate({ restoreFocus: false });
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.daySlotObserver?.disconnect();
    this.daySlotObserver = undefined;
    const externalDescription = this.externalDescription;
    this.externalDescription = undefined;
    this.popupController.cancel();
    const cleanup = this.cleanupFn;
    this.cleanupFn = undefined;
    const overlayHandle = this.overlayHandle;
    this.overlayHandle = undefined;
    this.unbindVisibilityListener();
    this.popupController.unbindPointer();
    this.disposeValidatorObserver?.();
    this.disposeValidatorObserver = undefined;
    externalDescription?.release();
    cleanup?.();
    overlayHandle?.deactivate({ restoreFocus: false });
    if (this.isConnected) {
      this.observeDaySlots();
      this.syncExternalDescription();
      this.bindVisibilityListener();
      this.syncValidatorAttributeObserver();
    }
  }

  private syncExternalDescription(): void {
    if (!this.isConnected) return;
    const input = this.renderRoot?.querySelector<HTMLInputElement>('input') ?? null;
    if (this.externalDescription) this.externalDescription.update(input);
    else this.externalDescription = acquireNativeControlDescription(this, input, () => this.localDescriptionIds);
  }

  private pickerRegistration?: Promise<boolean>;

  protected override async getUpdateComplete(): Promise<boolean> {
    const complete = await super.getUpdateComplete();
    if (this.open) {
      await this.pickerRegistration;
      await this.renderRoot.querySelector<LyraDatePicker>('[part="date-picker"]')?.updateComplete;
    }
    return complete;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.open) this.pickerRegistration = loadLazyChildren('date-input', this.renderRoot) ?? this.pickerRegistration;
    this.syncExternalDescription();
    if (
      changed.has('dateFormat') ||
      changed.has('disabledDates') ||
      changed.has('disabledDaysOfWeek') ||
      changed.has('isDateDisabled') ||
      changed.has('minRange') ||
      changed.has('maxRange') ||
      changed.has('timeZone') || changed.has('today') ||
      changed.has('validators')
    ) {
      this.updateValidity();
    }
    if (
      changed.has('open') ||
      (this.open && (changed.has('placement') || changed.has('distance') || changed.has('topLayer')))
    ) {
      this.cleanupFn?.();
      this.cleanupFn = undefined;
      if (this.open && this.isConnected) {
        const anchor = this.renderRoot.querySelector(
          '[part="input-wrapper"]'
        ) as HTMLElement | null;
        const popup = this.renderRoot.querySelector(
          '[part="popup"]'
        ) as HTMLElement | null;
        if (anchor && popup) {
          this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, this.topLayer);
          this.cleanupFn = place(anchor, popup, {
            placement: rtlAwarePlacement(normalizeDateInputPlacement(this.placement), this),
            offset: finiteNumber(this.distance, 0),
            ...topLayerPlacement(this.topLayer, resolveEffectivePositioningStrategy(this, undefined, 'fixed')),
          });
          this.watchPopupPlacement(this.cleanupFn);
        }
      }
    }
    if (changed.has('open')) {
      if (this.open && this.isConnected) {
        const popup = this.renderRoot.querySelector(
          '[part="popup"]'
        ) as HTMLElement | null;
        if (popup) {
          this.overlayHandle?.deactivate({ restoreFocus: false });
          this.overlayHandle = activateNonmodalOverlay({
            host: this,
            panel: () =>
              this.renderRoot.querySelector(
                '[part="popup"]'
              ) as HTMLElement | null,
            onEscape: () => {
              void this.hide(true);
            },
            onBackdrop: () => void this.hide(false),
          });
        }
      } else if (!this.open) {
        // Direct `open = false` bypasses hide(true). Check focus before deactivation and style
        // recalculation hide the calendar and strand focus on the body. For outside presses, this
        // microtask precedes the default focus action in Chromium, Firefox and WebKit, so the
        // pressed target still wins after a brief return to the trigger.
        const popup = this.renderRoot.querySelector(
          '[part="popup"]'
        ) as HTMLElement | null;
        const focusWasInsidePopup =
          popup !== null &&
          composedContains(popup, deepActiveElement(this.ownerDocument));
        this.overlayHandle?.deactivate({
          restoreFocus: this.restorePopupFocusOnClose || focusWasInsidePopup,
        });
        this.overlayHandle = undefined;
        this.restorePopupFocusOnClose = false;
      }
    }
    if (changed.has('assumeInteractionOn')) this.syncInteractionListeners();
    if (changed.has('validators')) this.syncValidatorAttributeObserver();
    this.syncCustomStates();
    this.toggleAttribute(
      'data-invalid',
      !isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid
    );
  }

  /** @internal Current single-date edit before the native change commits it. */
  [DATE_INPUT_DRAFT](): string | null {
    const raw = this.inputElement?.value.trim();
    return raw === undefined ? this.value : raw ? this.#parseFieldText(raw) : '';
  }

  private commitTypedValue(next: string): void {
    this.committingTypedText = true;
    try {
      this[REPLACE_VALUE](next);
    } finally {
      this.committingTypedText = false;
    }
  }

  /**
   * Native change and setRangeText() share parsing and validity updates. Revert invalid drafts to
   * the committed display. Return success so only a committed user edit emits events.
   */
  private applyTypedText(raw: string): boolean {
    // The Enter path re-arms this marker after committing.
    this.enterCommittedText = null;
    this.typedDraft = null;
    const trimmed = raw.trim();
    if (!trimmed) {
      // Only a changed manual value supersedes a preset. Invalid or equivalent edits keep it.
      if (this.value !== '') this._appliedPreset = undefined;
      // The value setter clears stale badInput during validation.
      this.commitTypedValue('');
      return true;
    }
    const parsed = this.#parseFieldText(trimmed);
    if (parsed) {
      if (parsed !== this.value) this._appliedPreset = undefined;
      // An ISO paste can denote the current value, so Lit may have no changed value to render.
      if (parsed === this.value && this.inputElement) {
        const formatted = this.#displayText;
        if (this.inputElement.value !== formatted) this.inputElement.value = formatted;
      }
      this.commitTypedValue(parsed);
      return true;
    }
    // Revert malformed text. Parseable out-of-bounds dates commit above with range errors.
    if (this.inputElement) this.inputElement.value = this.#displayText;
    this.#setTypedBadInput(true);
    this.updateValidity();
    return false;
  }

  private onInputChange = (e: Event): void => {
    // Replace the shadow change with one host event only if the text commits.
    e.stopPropagation();
    if (isLiveDisabled(this)) return;
    this.commitInputChange((e.target as HTMLInputElement).value, e);
  };

  private commitInputChange(raw: string, source?: Event): void {
    // After Enter, native change can report the raw text and later the formatted text on blur.
    // Keep the marker across both no-ops until applyTypedText() handles a different edit.
    if (
      this.enterCommittedText !== null &&
      (raw === this.enterCommittedText || raw === this.#displayText)
    ) {
      return;
    }
    this.enterCommittedText = null;
    const previousValue = this.value;
    const committed = this.applyTypedText(raw);
    if (committed) {
      const value = this.value;
      if (!this.inputRelayedSinceCommit) {
        dispatchNativeInputEvent(this, { inputType: 'insertReplacementText' });
        this.emit('lr-input', { value, previousValue });
      }
      this.inputRelayedSinceCommit = false;
      if (source) relayNativeEvent(this, source);
      else dispatchNativeEvent(this, 'change');
      this.emit('lr-change', { value, previousValue });
    } else {
      this.inputRelayedSinceCommit = false;
    }
  }

  private onInput = (event: InputEvent): void => {
    event.stopPropagation();
    if (isLiveDisabled(this) || this.readonly) {
      this.typedDraft = null;
      if (this.inputElement) this.inputElement.value = this.#displayText;
      return;
    }
    this.enterCommittedText = null;
    this.typedDraft = (event.target as HTMLInputElement).value;
    this.inputRelayedSinceCommit = true;
    const value = this.value;
    relayNativeEvent(this, event);
    this.emit('lr-input', { value, previousValue: value });
  };

  #parseFieldText(text: string): string | null {
    return parseDateInputFieldText(text, this.value, this.#displayText, this.#formatContext);
  }

  private onInputKey = (e: KeyboardEvent): void => {
    // A disabled or readonly field cannot open or commit, so it leaves every key to the platform.
    if (isLiveDisabled(this) || this.readonly) return;
    if (isPopupOpenShortcut(e)) {
      e.preventDefault();
      void this.show();
      return;
    }
    if (!isImplicitSubmission(e)) return;
    // Submission reads ElementInternals synchronously. Commit before the native change that
    // follows this key handler so the form gets the typed date.
    const input = this.inputElement;
    if (input && input.value !== this.#displayText) {
      const raw = input.value;
      const previousValue = this.value;
      if (this.applyTypedText(raw)) {
        const value = this.value;
        if (!this.inputRelayedSinceCommit) {
          dispatchNativeInputEvent(this, {
            inputType: 'insertReplacementText',
          });
          this.emit('lr-input', { value, previousValue });
        }
        this.inputRelayedSinceCommit = false;
        dispatchNativeEvent(this, 'change');
        this.emit('lr-change', { value, previousValue });
      } else {
        this.inputRelayedSinceCommit = false;
      }
      // Set after the commit, since `applyTypedText()` clears the token itself.
      this.enterCommittedText = raw;
    }
    submitOnEnter(this, e);
  };

  private onInputBlur = (event: FocusEvent): void => {
    // After reset, retyping the browser’s last value can skip change on blur. Flush only pending
    // edits because a native change clears the flag.
    if (!isLiveDisabled(this) && this.inputRelayedSinceCommit && this.inputElement) {
      this.commitInputChange(this.inputElement.value);
    }
    // Disabling a focused control can force a blur during a Lit update. Marking interaction there
    // would reenter the update.
    if (!isLiveDisabled(this)) this.setInteracted(true);
    relayNativeEvent(this, event);
  };

  private onInputFocus = (event: FocusEvent): void => {
    if (isLiveDisabled(this)) {
      event.stopPropagation();
      return;
    }
    relayNativeEvent(this, event);
  };

  /** Activate the internal date text input unless the form control is effectively disabled. */
  override click(): void {
    if (!isLiveDisabled(this)) this.inputElement?.click();
  }

  /** Focus the internal date text input unless the form control is effectively disabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (!isLiveDisabled(this)) this.inputElement?.focus(options);
  }

  /** Blur the internal date text input. */
  override blur(): void {
    this.inputElement?.blur();
  }

  /** Select all editable date text. */
  select(): void {
    this.inputElement?.select();
  }

  /** Set the selection range in the editable date text. */
  setSelectionRange(
    start: number | null,
    end: number | null,
    direction?: LyraDateInputSelectionDirection
  ): void {
    this.inputElement?.setSelectionRange(start, end, direction);
  }

  setRangeText(replacement: string): void;
  setRangeText(
    replacement: string,
    start: number,
    end: number,
    selectMode?: SelectionMode
  ): void;
  setRangeText(
    replacement: string,
    start?: number,
    end?: number,
    selectMode?: SelectionMode
  ): void {
    const input = this.inputElement;
    if (!input) return;
    setNativeRangeText(input, replacement, start, end, selectMode);
    // Programmatic edits share parsing and validity updates but emit no events.
    this.applyTypedText(input.value);
  }

  override formStateRestoreCallback(
    state: string | File | FormData | null,
    _mode?: 'restore' | 'autocomplete'
  ): void {
    this.value = typeof state === 'string' ? state : '';
  }

  override formResetCallback(): void {
    super.formResetCallback();
    // Like a native field, a reset discards uncommitted typed text.
    this.valueReplaced();
    // Restoring defaultValue ends the user’s preset selection.
    this._appliedPreset = undefined;
  }

  override formDisabledCallback(disabled: boolean): void {
    super.formDisabledCallback(disabled);
    if (disabled) this.forceClose();
    this.syncCustomStates();
  }

  // Stop the picker’s composed, bubbling input event before relaying it once from the host.
  private onPickerInput = (e: InputEvent): void => {
    e.stopPropagation();
    if (isLiveDisabled(this) || this.readonly) return;
    const picker = e.target as LyraDatePicker;
    const previousValue = this.value;
    this.typedDraft = null;
    this[REPLACE_VALUE](picker.value);
    this.previousCalendarValue = previousValue;
    // Mirror the preset or its removal before listeners read appliedPreset on the host.
    this._appliedPreset = picker.appliedPreset;
    this.inputRelayedSinceCommit = false;
    const value = this.value;
    relayNativeEvent(this, e);
    this.emit('lr-input', { value, previousValue });
  };

  private onPickerChange = (e: Event): void => {
    e.stopPropagation();
    if (isLiveDisabled(this) || this.readonly) return;
    const picker = e.target as LyraDatePicker;
    const previousValue = this.previousCalendarValue ?? this.value;
    this.previousCalendarValue = undefined;
    this.typedDraft = null;
    this[REPLACE_VALUE](picker.value);
    this._appliedPreset = picker.appliedPreset;
    const value = this.value;
    relayNativeEvent(this, e);
    this.emit('lr-change', { value, previousValue });
    // Picker change finalizes a single date or the second range endpoint.
    void this.hide(true);
  };

  override render(): TemplateResult {
    const hasValue = this.value.length > 0;
    const months = normalizeCalendarMonths(this.months);
    const { hasHint, hasError, describedBy: supportingDescribedBy } = formControlSupportingState({
      presence: this.slotPresence,
      idPrefix: 'date-input',
      hint: this.hint,
      errorText: this.errorText,
      withHint: this.withHint,
      helpTextSlot: false,
    });
    const hasLabel =
      this.withLabel || this.hasLabelSlot || (this.label ?? '').length > 0;
    // A disabled or readonly field is barred from validation, so a custom error never marks it.
    const invalid = hasError ||
      (!isBarredFromValidation(this, this.internals) && this.touched && !this.internals.validity.valid);
    const describedBy = this.localDescriptionIds = supportingDescribedBy ?? '';
    const dynamicDaySlots = this.daySlotNames();
    this.renderedDaySlots = dynamicDaySlots.join(' ');
    return renderDateInputTemplate({
      host: this,
      inputId: this.inputId,
      popupId: this.popupId,
      label: this.label,
      hasLabel,
      hasStartSlot: this.hasStartSlot,
      startTextless: this.slotPresence.textless('start'),
      hasEndSlot: this.hasEndSlot,
      endTextless: this.slotPresence.textless('end'),
      hostLabel: hostAriaLabel(this),
      placeholder: this.placeholder,
      entryPlaceholder: this.#entryPlaceholder,
      describedBy,
      required: this.required,
      invalid,
      open: this.open,
      spellcheck: this.spellcheck,
      autocapitalize: this.autocapitalize,
      autocorrect: this.autocorrect,
      name: this.name,
      autocomplete: this.autocomplete,
      inputMode: this.inputMode,
      enterKeyHint: this.enterKeyHint,
      displayText: this.typedDraft ?? this.#displayText,
      explicitFormat: this.#coarsePeriod || this.dateFormat !== 'auto',
      effectiveDisabled: this.effectiveDisabled,
      readonly: this.readonly,
      showClear: (this.clearable || this.withClear) && hasValue,
      clearLabel: (this.clearable || this.withClear) && hasValue ? (this.clearLabelAuthored ? this.clearLabel : this.localize('clear')) : '',
      openLabel: this.openLabelAuthored ? this.openLabel : this.localize('openCalendar'),
      dialogLabel: this.dialogLabelAuthored ? this.dialogLabel : this.localize('chooseDate'),
      months,
      hasSidePresets: this.#hasSidePresets,
      popupHidden: this.popupHidden,
      popupPositioned: this.popupPositioned,
      value: this.value,
      mode: this.mode,
      granularity: this.granularity,
      min: this.min,
      max: this.max,
      size: this.size,
      renderMessageLocale: this.renderMessageLocale,
      strings: this.strings,
      disabledDates: this.disabledDates,
      disabledDaysOfWeek: this.disabledDaysOfWeek,
      isDateDisabled: this.isDateDisabled,
      dayContent: this.dayContent,
      disablePast: this.disablePast,
      disableFuture: this.disableFuture,
      minRange: this.minRange,
      maxRange: this.maxRange,
      pageBy: this.pageBy,
      today: this.today,
      timeZone: this.timeZone,
      withOutsideDays: this.withOutsideDays,
      withWeekNumbers: this.withWeekNumbers,
      firstDayOfWeek: this.firstDayOfWeek,
      weekdayFormat: this.weekdayFormat,
      presets: this.presets,
      presetsPlacement: this.presetsPlacement,
      allowOpenBounds: this.allowOpenBounds,
      presetCommit: this.presetCommit,
      dynamicDaySlots,
      hint: this.hint,
      errorText: this.errorText,
      hasHint,
      hasError,
      localize: (key) => this.localize(key),
      onInput: this.onInput,
      onInputChange: this.onInputChange,
      onInputKey: this.onInputKey,
      onInputFocus: this.onInputFocus,
      onInputBlur: this.onInputBlur,
      onClearClick: this.onClearClick,
      onTogglePopup: () => { void (this.open ? this.hide() : this.show()); },
      onPickerInput: this.onPickerInput,
      onPickerChange: this.onPickerChange,
    });
  }
}

installNativeSelectionAccessors(LyraDateInput.prototype, host => host.input, { methods: false });
installNativeInputModeAliases(LyraDateInput.prototype);

declare global {
  interface HTMLElementTagNameMap {
    'lr-date-input': LyraDateInput;
  }
}
