import { timeStepConverter } from '../../../internal/time-step.js';
import { revealRow } from '../../../internal/reveal-row.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { formControlSupportingState, renderFormControlHintError } from '../../../internal/form-control-template.js';
import { installInteractionOnInvalid } from '../../../internal/invalid-event-alias.js';
import { SlotPresenceController } from '../../../internal/slot-presence-controller.js';
import { GlassScrollLayer } from '../../../internal/glass-scroll-layer.js';
import type { Placement } from '@floating-ui/dom';
import {
  html,
  isServer,
  nothing,
  type ComplexAttributeConverter,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { property, state } from 'lit/decorators.js';
import { live } from 'lit/directives/live.js';
import { isPopupOpenShortcut, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { FormAssociated, isBarredFromValidation, isLiveDisabled } from '../../../internal/form-associated.js';
import { SET_ANCHORED_VALIDITY, VALIDITY_ANCHOR, type IntrinsicValidityMessage } from '../../../internal/anchored-validity.js';
import { hostAriaLabel, nextId, srOnly } from '../../../internal/a11y.js';
import { HostDescriptionController } from '../../../internal/aria-controls.js';
import { sizes } from '../../../internal/sizes.styles.js';
import { closeIcon, chevronIcon } from '../../../internal/icons.js';
import { finiteNumber } from '../../../internal/numbers.js';
import { captureFocusContinuity, shadowFocusTarget } from '../../../internal/active-element.js';
import {
  deferredPlaceReady as place,
  waitForDeferredPlacement,
  syncTopLayerRelease,
  topLayerPlacement,
  type DeferredOperationHandle,
} from '../../../internal/anchored-overlay-runtime.js';
import { PopupController, emitPopupEvent, outsidePressHandler } from '../../../internal/popup-controller.js';
import { resolveEffectivePositioningStrategy } from '../../../internal/positioning-strategy.js';
import { rtlAwarePlacement } from '../../../internal/rtl.js';
import {
  activateNonmodalOverlay,
  type OverlayHandle,
} from '../../../internal/nonmodal-overlay-manager.js';
import {
  dispatchNativeEvent,
  dispatchNativeInputEvent,
  relayNativeEvent,
} from '../../../internal/native-event-relay.js';
import { setCustomState } from '../../../internal/custom-states.js';
import { submitOnEnter } from '../../../internal/submit-on-enter.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraAppearance, LyraSize, LyraLabelDisplay, LyraLabelPlacement } from '../../../internal/variants.js';
import {
  dayPeriodLabels,
  hasTimeStepMismatch,
  isTimeInRange,
  localeTimePattern,
  normalizeTimeValue,
  parseTimeValue,
  timeValueFromMilliseconds,
  timeStepBaseMilliseconds,
  to24Hour,
  wrapTimeMilliseconds,
  type TimeHourFormat,
  type TimePatternPart,
} from './time-input-shared.js';
import { styles } from './time-input.styles.js';
import { isDateObject, isElementNode } from '../../../internal/dom-guards.js';
import { currentValidityValidator, type LyraFormValidator } from '../form-validator.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_timeInputDayPeriod, LYRA_DEFAULT_timeInputEmptySegment, LYRA_DEFAULT_timeInputHour, LYRA_DEFAULT_timeInputInvalid, LYRA_DEFAULT_timeInputLabel, LYRA_DEFAULT_timeInputMaxMessage, LYRA_DEFAULT_timeInputMinMessage, LYRA_DEFAULT_timeInputMinute, LYRA_DEFAULT_timeInputNow, LYRA_DEFAULT_timeInputOpen, LYRA_DEFAULT_timeInputPopup, LYRA_DEFAULT_timeInputRangeMessage, LYRA_DEFAULT_timeInputSecond, LYRA_DEFAULT_timeInputStepMessage } from '../../../internal/default-strings/forms.generated.js';
import { LYRA_DEFAULT_clear, LYRA_DEFAULT_fieldRequired } from '../../../internal/default-strings/shared.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type LyraTimeInputHourFormat = TimeHourFormat;
export type LyraTimeInputStep = number | 'any';
export type LyraTimeInputPlacement =
  | 'top'
  | 'top-start'
  | 'top-end'
  | 'right'
  | 'right-start'
  | 'right-end'
  | 'bottom'
  | 'bottom-start'
  | 'bottom-end'
  | 'left'
  | 'left-start'
  | 'left-end';

type SegmentName = 'hour' | 'minute' | 'second' | 'dayPeriod';
type DayPeriod = 'am' | 'pm';

interface TimeDraft {
  hour: number | null;
  minute: number | null;
  second: number | null;
  dayPeriod: DayPeriod | null;
}

interface TimeSegmentModel {
  key: string;
  pattern: TimePatternPart[];
  order: SegmentName[];
  twelveHour: boolean;
  labels?: Record<DayPeriod, string>;
}

/** Pure per locale | hour format | seconds, so every instance shares one model (bounded: a page uses a handful of locales). */
const SEGMENT_MODELS = new Map<string, TimeSegmentModel>();
const SEGMENT_MODEL_LIMIT = 64;

export interface LyraTimeInputEventMap {
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
  'lr-input': CustomEvent<{ value: string }>;
  'lr-change': CustomEvent<{ value: string }>;
  'lr-clear': CustomEvent<null>;
  'lr-show': CustomEvent<null>;
  'lr-after-show': CustomEvent<null>;
  'lr-hide': CustomEvent<null>;
  'lr-after-hide': CustomEvent<null>;
  'lr-invalid': CustomEvent<null>;
}

class LyraTimeInputBase extends LyraElement<LyraTimeInputEventMap> {}

const hourFormatConverter: ComplexAttributeConverter<LyraTimeInputHourFormat> = {
  fromAttribute(value: string | null): LyraTimeInputHourFormat {
    return value === '12' || value === '24' ? value : 'auto';
  },
  toAttribute(value: LyraTimeInputHourFormat): string {
    return value;
  },
};

const PLACEMENTS = new Set<LyraTimeInputPlacement>([
  'top',
  'top-start',
  'top-end',
  'right',
  'right-start',
  'right-end',
  'bottom',
  'bottom-start',
  'bottom-end',
  'left',
  'left-start',
  'left-end',
]);

const placementConverter: ComplexAttributeConverter<LyraTimeInputPlacement> = {
  fromAttribute(value: string | null): LyraTimeInputPlacement {
    return PLACEMENTS.has(value as LyraTimeInputPlacement)
      ? (value as LyraTimeInputPlacement)
      : 'bottom-start';
  },
  toAttribute(value: LyraTimeInputPlacement): string {
    return value;
  },
};

const blankDraft = (): TimeDraft => ({ hour: null, minute: null, second: null, dayPeriod: null });
const pad = (value: number): string => String(value).padStart(2, '0');

function containsElement(container: Element | null, value: unknown): value is Element {
  if (!container || !isElementNode(value)) return false;
  try {
    // Calling a native Node method also rejects a structural lookalike that is not a real DOM node.
    return container.contains(value);
  } catch {
    return false;
  }
}

/**
 * `<lr-time-input>` — a locale-aware segmented time field with an attached column picker.
 *
 * Mirrors the public `<wa-time-input>` surface under the `lr-` prefix. The submitted value is a
 * timezone-free 24-hour string (`HH:mm`, or `HH:mm:ss` when seconds are shown); an incomplete
 * draft submits the empty string. A locale, `hour-format` or `step` change that hides the only
 * blank segment commits the displayed complete time silently. Use `<lr-native-time-input>` for the
 * Lyra 7 browser-native `input[type=time]` experience.
 *
 * The outer row follows the shared control-height ladder without adding padding around its action
 * hit targets: compact tiers grow only enough for the clear/expand buttons, while `l` and `xl`
 * retain their larger shared heights.
 * Locale digits and ASCII digits are accepted symmetrically. Constraint bounds are formatted
 * through the same locale presentation, while the wire value remains ASCII. Numeric step
 * validation and picker options use the native time step base (valid `min`, then the reset
 * default, then midnight) and the picker projects only complete times on that grid.
 * Each picker column is a one-stop listbox: ArrowUp/ArrowDown/Home/End rove its enabled options,
 * and the native option button supplies Enter/Space activation. An outside press closes the
 * picker through the overlay stack, so a press inside a higher stacked surface leaves it open.
 * Left/Right move through the segments in their rendered order, which stays left-to-right under
 * RTL. `reportValidity()` on a disabled or readonly field does not count as interaction.
 * When a controlled locale, hour format, or step change removes the segment that currently owns
 * focus, focus moves to the first surviving segment after the new pattern renders. Changes never
 * reclaim focus from another control.
 * The semantic group and every spinbutton expose explicit required/invalid states. Requiredness
 * also has one localized hidden group description that composes with the visible hint/error
 * relationship; visible error chrome wins `aria-invalid` immediately, while intrinsic/custom
 * invalidity is exposed only after interaction.
 * A host `aria-describedby` is resolved onto the semantic group before its own hint, error, and
 * required descriptions, so externally-owned guidance remains valid across the shadow boundary.
 * Host `aria-labelledby` is deliberately not projected: the rendered visible label owns this
 * group's label relationship.
 *
 * Removing label or hint safely omits that content while retaining native null property
 * readback. An empty host aria-label clears the group name. Whitespace alone uses its visible label or localized time name.
 *
 * @customElement lr-time-input
 * @event input - Native `InputEvent` fired for user edits.
 * @event change - Native `Event` fired when the user commits a complete time or clears the last visible segment of a previously complete time.
 * @event focus - Re-dispatched when focus enters the segmented editing surface.
 * @event blur - Re-dispatched when focus leaves the segmented editing surface.
 * @event lr-input - Prefixed compatibility alias for `input` with `detail.value`.
 * @event lr-change - Prefixed compatibility alias for `change` with `detail.value`.
 * @event lr-clear - The clear action removed the value.
 * @event lr-show - Cancelable event fired before the picker opens.
 * @event lr-after-show - The opening transition finished.
 * @event lr-hide - Fired before the picker closes. Cancelable, except while the picker is disabled.
 * @event lr-after-hide - The closing transition finished.
 * @event lr-invalid - The control failed a validity check; cancelable. Calling `preventDefault()`
 *   also cancels the native `invalid` event it aliases, suppressing the browser's own validation
 *   bubble and `reportValidity()`'s focus/scroll.
 * @slot label - Custom label content.
 * @slot hint - Custom hint content.
 * @slot error - Custom error content.
 * @slot start - Adornment before the segments.
 * @slot end - Adornment after the clear action and before the expand action.
 * @slot clear-icon - Replaces the clear glyph.
 * @slot expand-icon - Replaces the picker expand glyph.
 * @slot footer - Replaces the default Now footer action.
 * @csspart form-control - The outer form-control wrapper.
 * @csspart form-control-input - The row containing segments and actions.
 * @cssprop --lr-form-control-height - Single-line field height; a start-placed label aligns to the first line of a taller field.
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
 * @cssprop [--lr-form-control-label-inline-size=30%] - Label column width while
 *   `label-placement="start"`; `auto` sizes the column to the label text.
 * @cssprop [--lr-form-control-label-gap] - Space between the label and the field: the label
 *   column gap while `label-placement="start"` (default `var(--lr-space-m)`), and the gap under a
 *   label above the field, in top placement or a collapsed start row (default `var(--lr-space-xs)`).
 * @cssprop [--lr-form-control-label-collapse-inline-size=var(--lr-size-20rem)] - Control width
 *   below which `label-placement="start"` returns the label above the field.
 * @csspart form-control-label - The wrap-safe label wrapper; unbroken localized text stays within
 *   the host allocation.
 * @csspart label - Compatibility alias for `form-control-label` on the same node.
 * @csspart base - The segmented time row.
 * @csspart time-input - Compatibility alias for `base` on the same node.
 * @csspart input-wrapper - The row containing segments and actions.
 * @csspart input - The segmented editing surface.
 * @csspart segment - An editable time segment.
 * @csspart segment-literal - A locale-derived separator.
 * @csspart start - Shrinkable wrapper around the `start` slot; long content ellipsizes.
 * @csspart end - Shrinkable wrapper around the `end` slot; long content ellipsizes.
 * @csspart clear-button - The clear action.
 * @csspart expand-button - The picker toggle.
 * @csspart expand-icon - The picker-toggle glyph.
 * @csspart popup - The positioned picker surface.
 * @csspart columns - The picker column group.
 * @csspart column - One hour, minute, second, or day-period column. It scrolls only in the block
 *   axis and clips inline overflow when a consumer supplies an undersized `--column-width`.
 * @csspart column-item - A picker column option.
 * @csspart column-item-selected - A selected picker option; also carries `column-item`.
 * @csspart now-button - The default Now footer action.
 * @csspart hint - The hint message.
 * @csspart error - Ordinary validation text referenced by the segmented input through
 *   `aria-describedby`; it is not a live region, avoiding duplicate native validation feedback.
 * @cssprop [--lr-time-input-control-min-height=var(--lr-form-control-height)] - Outer row height
 *   floor, taken from the active `size` tier of the shared form-control ladder
 *   (`internal/sizes.styles.ts`), so a time field is exactly as tall as an `<lr-input>`/
 *   `<lr-select>` of the same tier.
 * @cssprop --lr-time-input-control-height - Exact outer row height. Unset by default, which leaves
 *   `--lr-time-input-control-min-height` as a floor only; set it to a length to both floor and cap
 *   the row (e.g. to pixel-match `<lr-date-input>` in the same toolbar). Because it is never
 *   declared by the component itself, it can be set from an ancestor or an outer-tree rule as well
 *   as inline on the element.
 * @cssprop [--lr-time-input-gap=var(--lr-form-control-gap)] - Gap between segments, adornments,
 *   and actions in the outer row. Undeclared on the host so ancestor theme wrappers can set it.
 * @cssprop [--lr-time-input-radius=var(--lr-form-control-radius)] - Outer row corner radius.
 *   `pill` supplies `--lr-radius-pill` only as the fallback, so a component-scoped value wins.
 * @cssprop [--lr-time-input-border-color=var(--lr-color-border)] - Outer row border color, with
 *   appearance-specific fallbacks.
 * @cssprop [--lr-time-input-fill=var(--lr-color-surface)] - Outer row background, with appearance-specific
 *   fallbacks.
 * @cssprop [--lr-time-input-color=var(--lr-color-text)] - Outer row text color, including the
 *   accent appearance fallback.
 * @cssprop [--lr-time-input-focus-border-color=var(--lr-color-brand)] - Open/focused row border.
 * @cssprop [--lr-time-input-segment-hover-bg=var(--lr-color-brand-quiet)] - Segment hover fill.
 * @cssprop --lr-time-input-segment-active-bg - Segment pressed fill; derived from hover when unset.
 * @cssprop [--lr-time-input-segment-focus-bg=var(--lr-time-input-segment-hover-bg,var(--lr-color-brand-quiet))] -
 *   Keyboard-focused segment fill.
 * @cssprop [--lr-time-input-action-color=var(--lr-color-text-quiet)] - Resting clear/expand color.
 * @cssprop [--lr-time-input-placeholder-color=var(--lr-time-input-action-color,var(--lr-color-text-quiet))] -
 *   Color of an empty segment's placeholder.
 * @cssprop [--lr-time-input-action-hover-color=var(--lr-color-text)] - Hovered clear/expand color.
 * @cssprop [--lr-time-input-action-hover-bg=var(--lr-color-brand-quiet)] - Clear/expand/Now hover fill.
 * @cssprop --lr-time-input-action-active-bg - Clear/expand/Now pressed fill; derived from hover when unset.
 * @cssprop [--lr-time-input-column-hover-bg=var(--lr-color-brand-quiet)] - Picker-option hover fill.
 * @cssprop --lr-time-input-column-active-bg - Picker-option pressed fill; derived from hover when unset.
 * @cssprop [--lr-time-input-column-selected-bg=var(--lr-color-brand)] - Selected option fill.
 * @cssprop [--lr-time-input-column-selected-color=var(--lr-color-on-brand)] - Selected option text.
 * @cssprop [--lr-time-input-column-selected-font-weight=var(--lr-font-weight-semibold)] - Selected option weight.
 * @cssprop --lr-time-input-column-selected-hover-bg - Selected-option hover fill; derived when unset.
 * @cssprop --lr-time-input-column-selected-active-bg - Selected-option pressed fill; derived when unset.
 * @cssprop [--column-item-height=calc(var(--lr-size-1em)*2.25)] - Picker row height.
 * @cssprop [--column-width=calc(var(--lr-size-1em)*3)] - Picker column width.
 * @cssprop [--show-duration=var(--lr-duration-fast)] - Picker opening duration.
 * @cssprop [--hide-duration=var(--lr-duration-fast)] - Picker closing duration.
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
 * @cssstate blank - Present while the committed value is empty.
 * @cssstate disabled - Present while the control is disabled directly or by a fieldset.
 * @cssstate open - Present while the column picker is open.
 * @method show - `show(): Promise<void>` opens the picker and settles after `lr-after-show`.
 * @method hide - `hide(): Promise<void>` closes the picker and settles after `lr-after-hide`.
 * @cssprop [--lr-overlay-surface=var(--lr-color-surface-raised)] - Shared floating-surface fill, on
 * the anchored picker panel. The family's own default is `var(--lr-color-surface-overlay)`; this
 * panel deliberately keeps the raised tone as its unset value so it stays separated from the field
 * it drops from, and it never read as a hole in dark mode.
 * @cssprop [--lr-overlay-border=var(--lr-color-border)] - Shared floating-surface edge colour, on
 * the anchored picker panel. Unlike a floating panel's decorative edge, it defaults to
 * the control tier: this popup belongs to the control it opens from.
 * @cssprop [--lr-overlay-radius=var(--lr-radius-container)] - Shared floating-surface corner radius, on the
 * anchored picker panel.
 * @cssprop [--lr-overlay-shadow-anchored=var(--lr-shadow-m)] - Elevation of the anchored surface.
 * @cssprop --lr-positioning-strategy - Cascading `absolute`/`fixed` override for the column
 *   picker's `fixed` default, read from computed style when it is (re)positioned. Set it once on
 *   `:root`, a theme, or one clipping ancestor to change every unset time input beneath it; an
 *   unrecognized value falls back to `fixed`.
 * @cssprop [--lr-theme-scrollbar-color=auto] - Opt-in theme-level `scrollbar-color` (thumb then
 *   track) honored by the scrolling `column` lists; set on `:root` or any ancestor to retune every internal scroll container.
 * @cssprop [--lr-theme-scrollbar-width=thin] - Opt-in theme-level `scrollbar-width` honored by the
 *   scrolling `column` lists.
 * @cssprop [--lr-theme-scrollbar-gutter=auto] - Opt-in theme-level `scrollbar-gutter` honored by
 *   the scrolling `column` lists.
 * @cssstate required - Matches while `required` is set. Style with `lr-time-input:state(required)`.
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
export class LyraTimeInput extends FormAssociated(LyraTimeInputBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    clear: LYRA_DEFAULT_clear,
    fieldRequired: LYRA_DEFAULT_fieldRequired,
    timeInputDayPeriod: LYRA_DEFAULT_timeInputDayPeriod,
    timeInputEmptySegment: LYRA_DEFAULT_timeInputEmptySegment,
    timeInputHour: LYRA_DEFAULT_timeInputHour,
    timeInputInvalid: LYRA_DEFAULT_timeInputInvalid,
    timeInputLabel: LYRA_DEFAULT_timeInputLabel,
    timeInputMaxMessage: LYRA_DEFAULT_timeInputMaxMessage,
    timeInputMinMessage: LYRA_DEFAULT_timeInputMinMessage,
    timeInputMinute: LYRA_DEFAULT_timeInputMinute,
    timeInputNow: LYRA_DEFAULT_timeInputNow,
    timeInputOpen: LYRA_DEFAULT_timeInputOpen,
    timeInputPopup: LYRA_DEFAULT_timeInputPopup,
    timeInputRangeMessage: LYRA_DEFAULT_timeInputRangeMessage,
    timeInputSecond: LYRA_DEFAULT_timeInputSecond,
    timeInputStepMessage: LYRA_DEFAULT_timeInputStepMessage,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  /** Public WA-compatible intrinsic validator catalog. */
  static get validators(): LyraFormValidator<LyraTimeInput>[] {
    return [currentValidityValidator('required', 'disabled', 'readonly', 'value', 'min', 'max', 'step')];
  }
  static override styles = [LyraElement.styles, sizes, srOnly, styles];

  static override properties = {
    open: { type: Boolean, reflect: true, noAccessor: true },
    readonly: { type: Boolean, reflect: true, noAccessor: true },
    step: { converter: timeStepConverter, reflect: true, noAccessor: true },
  };

  /** Visual treatment of the control row: `accent`, `filled`, `outlined`, `filled-outlined` or `plain`; unknown values use `outlined`. */
  @property({ reflect: true }) appearance: LyraAppearance = 'outlined';
  @property() autocomplete = '';
  /** Gap in pixels between the field and the time picker popup. */
  @property({ converter: blankNumberConverter(0), reflect: true }) distance = 0;
  @property() hint = '';
  /** Hour display: `12`, `24`, or `auto` to follow the effective locale; unknown values use `auto`. */
  @property({ attribute: 'hour-format', converter: hourFormatConverter, reflect: true }) hourFormat: LyraTimeInputHourFormat = 'auto';
  @property() label = '';
  /**
   * Whether the `label` renders on screen. `hidden` keeps the label as the accessible name but
   * removes it visually (compact toolbars, table cells); hint, error and required semantics are
   * unaffected. Reflected so styles and `[label-display]` selectors match.
   * @attr label-display
   */
  @property({ attribute: 'label-display', reflect: true }) labelDisplay: LyraLabelDisplay = 'visible';
  /**
   * Where the label sits: `top` (default) above the field, or `start` in an inline-start column
   * of `--lr-form-control-label-inline-size`, with hint and error aligned under the field. Below
   * `--lr-form-control-label-collapse-inline-size` the label returns above the field. The label
   * association is unchanged. Reflected so `[label-placement]` selectors match.
   * @attr label-placement
   */
  @property({ attribute: 'label-placement', reflect: true }) labelPlacement: LyraLabelPlacement = 'top';
  /** Earliest allowed time as `HH:MM` or `HH:MM:SS`; earlier values fail validation. Empty means no lower bound. */
  @property({ reflect: true }) min = '';
  /** Latest allowed time as `HH:MM` or `HH:MM:SS`; later values fail validation. Empty means no upper bound. */
  @property({ reflect: true }) max = '';
  /** Rounds the control row to a full pill. */
  @property({ type: Boolean, reflect: true }) pill = false;
  /** Popup placement relative to the field (`top`, `right`, `bottom`, `left`, each with optional `-start`/`-end`); unknown values use `bottom-start`. */
  @property({ converter: placementConverter, reflect: true }) placement: LyraTimeInputPlacement = 'bottom-start';
  /**
   * Shows the open time popup in the browser top layer wherever the native Popover API exists, so
   * it paints above every page layer whatever the stacking contexts around it. Use it inside a
   * fixed or sticky header, toolbar or rail with its own `z-index` that a sibling surface stacked
   * higher would otherwise cover: such an ancestor is only a stacking context, not a containing
   * block, so the automatic top-layer escape never applies, and no `z-index` on the popup can lift
   * it out of that ancestor's context. While set, the popup is placed with the `fixed` strategy
   * whatever `positioning-strategy` resolves to; no DOM node moves, so anchoring, RTL placement,
   * focus, Escape and the show/hide transition are unchanged. It stays promoted through its hide
   * transition and leaves the top layer once it settles closed. Stacking contexts are deliberately
   * not detected automatically. Without native Popover API support the popup keeps its ordinary
   * `z-index` stacking. Same contract as `<lr-popover>`'s `top-layer`. Changes apply live while
   * open.
   * @default false
   */
  @property({ type: Boolean, attribute: 'top-layer', reflect: true }) topLayer = false;
  /** Whether the last placement forced the top layer, so turning `topLayer` off demotes. */
  private placedTopLayer?: boolean;
  /** Visual size on the shared control ladder. */
  @property({ reflect: true }) size: LyraSize = 'm';
  /** Shows the clear action while there is a value; same as `withClear`. */
  @property({ type: Boolean, reflect: true }) clearable = false;
  /** Alias of {@link clearable}. */
  @property({ type: Boolean, attribute: 'with-clear' }) withClear = false;
  @property({ type: Boolean, attribute: 'with-hint' }) withHint = false;
  @property({ type: Boolean, attribute: 'with-label' }) withLabel = false;
  /** Shows a `Now` button in the popup footer that sets the current time, unless a `footer` slot is supplied. */
  @property({ type: Boolean, attribute: 'with-now' }) withNow = false;
  @property({ attribute: 'error-text' }) errorText = '';

  @state() private activeSegment: SegmentName = 'hour';
  @state() private touched = false;
  private readonly slotPresence = new SlotPresenceController(this);
  private get hasLabelSlot(): boolean { return this.slotPresence.has('label'); }
  private get hasStartSlot(): boolean { return this.slotPresence.has('start'); }
  private get hasEndSlot(): boolean { return this.slotPresence.has('end'); }
  private get hasFooterSlot(): boolean { return this.slotPresence.has('footer'); }
  /** Removes the settled-closed picker popup from layout (`[hidden]{display:none}`) so its stale
   *  last-placed box stops contributing to an ancestor's scrollable overflow. Cleared
   *  synchronously in `willUpdate()` before `place()` measures the popup, so the first
   *  measurement still sees a real box; re-set once the close transition settles. */
  @state() private popupHidden = true;
  /** Gates the popup's `[data-hidden]` reveal separately from `popupHidden`: unhiding and
   *  fading in during the same render would skip the opacity/transform transition entirely (no
   *  prior painted frame to transition from), so this flips to `true` only once `place()` has
   *  actually positioned the popup, one render after `popupHidden` clears. */
  @state() private popupPositioned = false;

  private _open = false;
  private _readonly = false;
  private _step: LyraTimeInputStep = 60;
  private draft: TimeDraft = blankDraft();
  private partial = false;
  private pendingKeyboardClear = false;
  private secondsVisible = false;
  /** The last explicitly assigned/typed value, normalized but never step-padded. The committed
   *  `value` is always re-derived from this (see `committedValue`), so second-precision padding
   *  applies and reverts consistently regardless of `value`/`step` assignment order instead of
   *  depending on which was assigned first. */
  private genuineValue = '';
  private digitBuffer = '';
  private digitSegment?: SegmentName;
  private inputDigitLocale = '';
  private inputDigitMap?: Map<string, string>;
  private pendingSegmentFocus?: SegmentName;
  private restoringSegmentFocus = false;
  private restoringPopupFocus = false;
  private cleanupPositioner?: DeferredOperationHandle;
  private overlayHandle?: OverlayHandle;
  private restoreFocusOnClose = true;
  private readonly popupController = new PopupController({
    host: this,
    popup: () => this.renderRoot.querySelector('[part="popup"]'),
    emit: (name, cancelable) => emitPopupEvent(this, name, cancelable),
    // An outside press dismisses through the overlay stack, so a press inside a higher stacked
    // surface (a dialog, a popover, another field's popup) leaves this picker open.
    onPointer: outsidePressHandler(this, {
      overlay: () => this.overlayHandle,
      dismiss: () => void this.requestVisibility(false, true, false),
    }),
  });
  private visibilityPromise: Promise<void> = Promise.resolve();
  private segmentOrderKey = '';
  private segmentModelCache?: TimeSegmentModel;
  private pickerGridKey = '';
  private pickerGridMilliseconds: number[] = [];
  private pickerColumnsCache?: { key: string; values: ReadonlyMap<SegmentName, (number | DayPeriod)[]> };
  /** Each column's keyboard-roved option, recorded against the selection it roved away from so a
   *  later selection change in that column hands the tab stop back to the selected option. */
  private readonly rovedOptions = new Map<SegmentName, { value: number | DayPeriod; selected: number | DayPeriod | null }>();
  private inputId = nextId('time-input');
  private labelId = nextId('time-input-label');
  private readonly supportingId = nextId('time');
  private requiredDescriptionId = nextId('time-input-required');
  private popupId = nextId('time-input-popup');
  private readonly hostDescription = new HostDescriptionController(
    this,
    () => this.renderRoot.querySelector<HTMLElement>('[part~="input"]'),
    () => {
      const description = this.renderRoot.querySelector<HTMLElement>(`#${this.requiredDescriptionId}`);
      return this.required && description ? [description] : [];
    },
  );
  /** Clock seam for deterministic local-time tests. */
  private now = (): Date => new Date();

  constructor() {
    super();
    new GlassScrollLayer(this, '[part="popup"]', () => this.open);
    installInteractionOnInvalid(this, () => { this.touched = true; });
  }

  /** Whether the column picker is open.
   * @default false */
  get open(): boolean {
    return this._open;
  }

  set open(next: boolean) {
    void this.requestVisibility(Boolean(next), this.isConnected && this.hasUpdated, true);
  }

  /** Whether the control remains focusable but blocks user edits.
   * @default false */
  get readonly(): boolean {
    return this._readonly;
  }

  set readonly(next: boolean) {
    const old = this._readonly;
    this._readonly = Boolean(next);
    this.toggleAttribute('readonly', this._readonly);
    if (this._readonly) this.forceClose(false);
    this.updateValidity();
    this.requestUpdate('readonly', old);
  }

  /** Allowed value step in seconds, or `any` to disable step validation. Numeric grids use valid
   * `min`, then `defaultValue`, then midnight as their base; picker columns project that full grid.
   * @default 60 */
  get step(): LyraTimeInputStep {
    return this._step;
  }

  set step(next: LyraTimeInputStep) {
    const old = this._step;
    if (next === 'any') {
      this._step = next;
    } else {
      const numeric = finiteNumber(Number(next), 60);
      this._step = numeric > 0 ? numeric : 60;
    }
    const genuinePrecision = parseTimeValue(this.genuineValue)?.precision;
    this.secondsVisible = this.numericStep < 60 ||
      (genuinePrecision !== undefined && genuinePrecision !== 'minute');
    // Re-derives the committed string from `genuineValue` rather than padding `this.value` in
    // place: keeps `value`/`step` assignment order-independent (a step requiring second precision
    // pads a minute-only value the same way regardless of which was assigned first) and reverts
    // cleanly on a later coarse step instead of leaving a stale, step-injected ":00" behind.
    const committed = this.committedValue;
    if (committed !== this.value) super.value = committed;
    // A committed time typed while seconds were hidden has no second in its draft; re-derive the
    // draft so a newly visible seconds segment shows the committed value instead of a blank.
    if (!this.partial) this.syncDraft(committed);
    this.updateValidity();
    this.requestUpdate('step', old);
  }

  override get disabled(): boolean {
    return super.disabled;
  }

  override set disabled(next: boolean) {
    super.disabled = next;
    if (next) this.forceClose(false);
    this.syncComponentStates();
  }

  override get value(): string {
    return super.value;
  }

  override set value(next: string | Date | null) {
    this.pendingKeyboardClear = false;
    this.genuineValue = normalizeTimeValue(next);
    const normalized = this.committedValue;
    // Drafts, the digit buffer and seconds visibility are not reactive, and the base setter skips
    // an unchanged value, so a write that only discards a partial draft still repaints.
    const transient = this.partial || this.digitBuffer !== '' || this.digitSegment !== undefined;
    const before = this.renderedDraftKey;
    this.partial = false;
    this.resetDigitBuffer();
    this.syncDraft(normalized);
    super.value = normalized;
    if (transient || before !== this.renderedDraftKey) this.requestUpdate();
    this.syncComponentStates();
  }

  /** The non-reactive draft state a render reads, compared across a `value` write. */
  private get renderedDraftKey(): string {
    const { hour, minute, second, dayPeriod } = this.draft;
    return `${hour}|${minute}|${second}|${dayPeriod}|${this.secondsVisible}`;
  }

  /** Milliseconds since local midnight, or `NaN` while blank/incomplete.
   *
   *  Assigning sets `value` from the same scale. `NaN`, a negative number, or a full day or more
   *  clears the field rather than wrapping, matching how a native time input treats an
   *  out-of-range `valueAsNumber`. Assignment is silent, like the native property. */
  get valueAsNumber(): number {
    return parseTimeValue(this.value)?.milliseconds ?? Number.NaN;
  }

  set valueAsNumber(next: number) {
    this.value = timeValueFromMilliseconds(next);
  }

  /** A Date carrying the selected local clock fields on today's local calendar date.
   *
   *  Assigning reads the same local clock fields back off the given Date, so it round-trips with
   *  the getter; `null` or an invalid Date clears the field. Assignment is silent. */
  get valueAsDate(): Date | null {
    const parsed = parseTimeValue(this.value);
    if (!parsed) return null;
    const result = this.now();
    result.setHours(parsed.hour, parsed.minute, parsed.second, parsed.millisecond);
    return result;
  }

  set valueAsDate(next: Date | null) {
    this.value = normalizeTimeValue(next);
  }

  /** Same as `valueAsDate`: local clock fields on today's date. */
  get valueAsLocalDate(): Date | null {
    return this.valueAsDate;
  }

  set valueAsLocalDate(next: Date | null) {
    this.valueAsDate = next;
  }

  /** UTC clock fields on 1970-01-01, like a native time input's `valueAsDate`. */
  get valueAsUTCDate(): Date | null {
    const parsed = parseTimeValue(this.value);
    return parsed ? new Date(parsed.milliseconds) : null;
  }

  set valueAsUTCDate(next: Date | null) {
    this.value = timeValueFromMilliseconds(wrapTimeMilliseconds(isDateObject(next) ? next.getTime() : NaN));
  }

  private get numericStep(): number {
    return this.step === 'any' ? 60 : finiteNumber(this.step, 60);
  }

  /** Pads a canonical time string to second precision when the step currently in effect requires
   *  it, so the committed `value` string is identical no matter which of `value`/`step` was
   *  assigned first. */
  private padToStepPrecision(value: string): string {
    return value && this.numericStep < 60 && parseTimeValue(value)?.precision === 'minute'
      ? `${value}:00`
      : value;
  }

  /** `genuineValue` padded for the step currently in effect -- what `value` actually commits to. */
  private get committedValue(): string {
    return this.padToStepPrecision(this.genuineValue);
  }

  private get includeSeconds(): boolean {
    return this.numericStep < 60 || this.secondsVisible;
  }

  /** One-entry memo: every segment, option and grid candidate reads the locale pattern. */
  private get segmentModel(): TimeSegmentModel {
    const locale = this.effectiveLocale;
    const key = `${locale}|${this.hourFormat}|${this.includeSeconds}`;
    if (this.segmentModelCache?.key !== key) {
      let model = SEGMENT_MODELS.get(key);
      if (!model) {
        const pattern = localeTimePattern(locale, this.hourFormat, this.includeSeconds);
        const order = pattern
          .filter((part): part is TimePatternPart & { type: SegmentName } => part.type !== 'literal')
          .map((part) => part.type);
        model = { key, pattern, order, twelveHour: order.includes('dayPeriod') };
        if (SEGMENT_MODELS.size >= SEGMENT_MODEL_LIMIT) SEGMENT_MODELS.clear();
        SEGMENT_MODELS.set(key, model);
      }
      this.segmentModelCache = model;
    }
    return this.segmentModelCache;
  }

  private get pattern(): TimePatternPart[] {
    return this.segmentModel.pattern;
  }

  private get segmentOrder(): SegmentName[] {
    return this.segmentModel.order;
  }


  private get periodLabels(): Record<DayPeriod, string> {
    const model = this.segmentModel;
    return (model.labels ??= dayPeriodLabels(this.effectiveLocale));
  }

  private activeSegmentFor(order = this.segmentOrder): SegmentName {
    return order.includes(this.activeSegment) ? this.activeSegment : (order[0] ?? 'hour');
  }

  private get usesTwelveHour(): boolean {
    return this.segmentModel.twelveHour;
  }

  private get draftComplete(): boolean {
    return (
      this.draft.hour !== null &&
      this.draft.minute !== null &&
      (!this.includeSeconds || this.draft.second !== null) &&
      (!this.usesTwelveHour || this.draft.dayPeriod !== null)
    );
  }

  private get draftHasAny(): boolean {
    return this.segmentOrder.some(name => this.draft[name] !== null);
  }

  private syncDraft(value: string): void {
    const parsed = parseTimeValue(value);
    if (!parsed) {
      this.draft = blankDraft();
      this.secondsVisible = this.numericStep < 60;
      return;
    }
    this.draft = {
      hour: parsed.hour,
      minute: parsed.minute,
      second: parsed.second,
      dayPeriod: parsed.hour >= 12 ? 'pm' : 'am',
    };
    // Reads precision off `genuineValue`, not the (possibly step-padded) `value` passed in here,
    // so a step-injected ":00" never masquerades as a genuine seconds-precision value.
    const genuinePrecision = parseTimeValue(this.genuineValue)?.precision;
    this.secondsVisible = this.numericStep < 60 ||
      (genuinePrecision !== undefined && genuinePrecision !== 'minute');
  }

  private canonicalDraftValue(): string {
    if (!this.draftComplete) return '';
    const value = `${pad(this.draft.hour!)}:${pad(this.draft.minute!)}`;
    return this.includeSeconds ? `${value}:${pad(this.draft.second!)}` : value;
  }

  private syncComponentStates(): void {
    setCustomState(this.internals, 'blank', this.value === '');
    setCustomState(this.internals, 'disabled', this.effectiveDisabled);
    setCustomState(this.internals, 'open', this.open);
  }

  private formattedNumber(value: number, minimumIntegerDigits: number): string {
    return this.numberFormatter(minimumIntegerDigits)(value);
  }

  private numberFormatter(minimumIntegerDigits: number): (value: number) => string {
    try {
      const formatter = getNumberFormat(this.effectiveLocale, {
        minimumIntegerDigits,
        useGrouping: false,
      });
      return (value) => formatter.format(value);
    } catch {
      return (value) => String(value).padStart(minimumIntegerDigits, '0');
    }
  }

  /** Accepts both ASCII digits and the active numbering system's single-key digit glyphs. */
  private inputDigit(key: string): string | undefined {
    if (/^[0-9]$/.test(key)) return key;
    const locale = this.effectiveLocale;
    if (this.inputDigitMap && this.inputDigitLocale === locale) return this.inputDigitMap.get(key);

    const digits = new Map<string, string>();
    try {
      const formatter = getNumberFormat(locale, { useGrouping: false });
      for (let value = 0; value <= 9; value++) {
        const integer = formatter.formatToParts(value)
          .find((part) => part.type === 'integer')?.value;
        if (integer !== undefined && !digits.has(integer)) digits.set(integer, String(value));
      }
      this.inputDigitLocale = locale;
      this.inputDigitMap = digits;
    } catch {
      // ASCII remains accepted when an Intl implementation rejects the requested locale.
    }
    return digits.get(key);
  }

  /** Formats a canonical constraint value through the same locale pattern as the segment UI. Only
   *  a valid `min` or `max` can be violated, so the value always parses. */
  private displayTime(value: string): string {
    const parsed = parseTimeValue(value)!;
    const includeSeconds = parsed.precision !== 'minute';
    const labels = this.periodLabels;
    return localeTimePattern(this.effectiveLocale, this.hourFormat, includeSeconds)
      .map((part) => {
        if (part.type === 'literal') return part.value;
        if (part.type === 'hour') {
          const hour = this.usesTwelveHour ? parsed.hour % 12 || 12 : parsed.hour;
          return this.formattedNumber(hour, this.usesTwelveHour ? 1 : 2);
        }
        if (part.type === 'minute') return this.formattedNumber(parsed.minute, 2);
        if (part.type === 'second') return this.formattedNumber(parsed.second, 2);
        return parsed.hour >= 12 ? labels.pm : labels.am;
      })
      .join('');
  }

  private segmentNumericValue(name: SegmentName): number | null {
    if (name === 'hour') {
      if (this.draft.hour === null) return null;
      return this.usesTwelveHour ? this.draft.hour % 12 || 12 : this.draft.hour;
    }
    if (name === 'minute') return this.draft.minute;
    if (name === 'second') return this.draft.second;
    return this.draft.dayPeriod === 'am' ? 0 : this.draft.dayPeriod === 'pm' ? 1 : null;
  }

  private segmentText(name: SegmentName): string {
    if (this.digitSegment === name && this.digitBuffer) {
      return this.formattedNumber(Number(this.digitBuffer), this.digitBuffer.length);
    }
    if (name === 'dayPeriod') {
      return this.draft.dayPeriod ? this.periodLabels[this.draft.dayPeriod] : '--';
    }
    const value = this.segmentNumericValue(name);
    if (value === null) return '--';
    const minimumDigits = name === 'hour' && this.usesTwelveHour ? 1 : 2;
    return this.formattedNumber(value, minimumDigits);
  }

  private segmentLabel(name: SegmentName): string {
    const keys: Record<SegmentName, string> = {
      hour: 'timeInputHour',
      minute: 'timeInputMinute',
      second: 'timeInputSecond',
      dayPeriod: 'timeInputDayPeriod',
    };
    return this.localize(keys[name]!);
  }

  private segmentBounds(name: SegmentName): { min: number; max: number } {
    if (name === 'hour') return this.usesTwelveHour ? { min: 1, max: 12 } : { min: 0, max: 23 };
    if (name === 'dayPeriod') return { min: 0, max: 1 };
    return { min: 0, max: 59 };
  }

  private setDraftSegment(name: SegmentName, value: number | DayPeriod | null): void {
    if (isLiveDisabled(this) || this.readonly) return;
    if (name === 'hour') {
      if (value === null) {
        this.draft.hour = null;
        if (!this.usesTwelveHour) this.draft.dayPeriod = null;
      } else {
        const numeric = Number(value);
        if (this.usesTwelveHour) {
          this.draft.hour = to24Hour(numeric, this.draft.dayPeriod ?? 'am');
        } else {
          this.draft.hour = numeric;
          // Keep the hidden period in step with a 24-hour edit, so a later switch to a 12-hour
          // pattern displays the same time.
          this.draft.dayPeriod = numeric >= 12 ? 'pm' : 'am';
        }
      }
    } else if (name === 'dayPeriod') {
      const period = value === 'pm' ? 'pm' : value === 'am' ? 'am' : null;
      if (period && this.draft.hour !== null) {
        const displayHour = this.draft.hour % 12 || 12;
        this.draft.hour = to24Hour(displayHour, period);
      }
      this.draft.dayPeriod = period;
    } else {
      this.draft[name] = value === null ? null : Number(value);
    }
    this.publishDraftEdit();
  }

  private publishDraftEdit(): void {
    const before = super.value;
    const next = this.canonicalDraftValue();
    const hasDraft = this.draftHasAny;
    if (!hasDraft) this.draft = blankDraft();
    this.partial = hasDraft && !this.draftComplete;
    const commit = !this.partial && (next !== before || this.pendingKeyboardClear);
    this.pendingKeyboardClear = this.partial && (before !== '' || this.pendingKeyboardClear);
    this.genuineValue = next;
    super.value = next;
    this.syncComponentStates();
    // One snapshot for the gesture: a listener rewriting `value` between the native and library
    // events must not make this edit's `lr-input` and `lr-change` disagree.
    const value = this.value;
    dispatchNativeInputEvent(this, { inputType: 'insertReplacementText' });
    this.emit('lr-input', { value });
    if (commit) {
      dispatchNativeEvent(this, 'change');
      this.emit('lr-change', { value });
    }
    this.requestUpdate();
  }

  private commitCompletedDraft(): void {
    const next = this.canonicalDraftValue();
    this.partial = false;
    this.pendingKeyboardClear = false;
    this.genuineValue = next;
    super.value = next;
    this.updateValidity();
    this.syncComponentStates();
  }

  private commitUserValue(value: string, inputType = 'insertReplacementText', forceChange = false): void {
    const before = this.value;
    this.value = value;
    const committed = this.value;
    dispatchNativeInputEvent(this, { inputType });
    this.emit('lr-input', { value: committed });
    if (forceChange || committed !== before) {
      dispatchNativeEvent(this, 'change');
      this.emit('lr-change', { value: committed });
    }
  }

  private resetDigitBuffer(): void {
    this.digitBuffer = '';
    this.digitSegment = undefined;
  }

  private moveSegment(from: SegmentName, direction: -1 | 1): void {
    const order = this.segmentOrder;
    const current = Math.max(0, order.indexOf(from));
    const next = Math.min(order.length - 1, Math.max(0, current + direction));
    this.activeSegment = order[next] ?? 'hour';
    this.segmentElement(this.activeSegment)?.focus();
  }

  private acceptDigit(name: SegmentName, digit: string): void {
    if (name === 'dayPeriod') return;
    if (this.digitSegment !== name) {
      this.digitSegment = name;
      this.digitBuffer = '';
    }
    const bounds = this.segmentBounds(name);
    let candidateText = `${this.digitBuffer}${digit}`.slice(-2);
    let candidate = Number(candidateText);
    if (candidate > bounds.max || (candidateText.length === 2 && candidate < bounds.min)) {
      candidateText = digit;
      candidate = Number(digit);
    }
    this.digitBuffer = candidateText;
    if (candidate >= bounds.min && candidate <= bounds.max) this.setDraftSegment(name, candidate);
    else this.requestUpdate();

    const cannotAcceptAnother = candidate * 10 > bounds.max;
    if (candidateText.length === 2 || cannotAcceptAnother) {
      this.resetDigitBuffer();
      this.moveSegment(name, 1);
    }
  }

  /** The period a typed character selects: Latin `a`/`p` always, plus the first letter of the
   *  displayed localized labels (unless both labels share it, which would be ambiguous). */
  private dayPeriodForKey(key: string): DayPeriod | undefined {
    if (key.length === 0 || key.length > 4) return undefined;
    const typed = key.toLocaleLowerCase(this.effectiveLocale);
    if (typed === 'a') return 'am';
    if (typed === 'p') return 'pm';
    const first = (label: string): string | undefined => Array.from(label)[0]?.toLocaleLowerCase(this.effectiveLocale);
    const { am, pm } = this.periodLabels;
    const amKey = first(am);
    const pmKey = first(pm);
    if (!amKey || !pmKey || amKey === pmKey) return undefined;
    if (typed === amKey) return 'am';
    return typed === pmKey ? 'pm' : undefined;
  }

  private stepSegment(name: SegmentName, delta: -1 | 1): void {
    const bounds = this.segmentBounds(name);
    const current = this.segmentNumericValue(name);
    const next = current === null
      ? bounds.min
      : ((current - bounds.min + delta + (bounds.max - bounds.min + 1)) % (bounds.max - bounds.min + 1)) + bounds.min;
    if (name === 'dayPeriod') this.setDraftSegment(name, next === 0 ? 'am' : 'pm');
    else this.setDraftSegment(name, next);
  }

  private onSegmentKeyDown = (event: KeyboardEvent): void => {
    const target = event.currentTarget as HTMLElement;
    const name = target.dataset['segment'] as SegmentName;
    if (isLiveDisabled(this)) return;

    if (isPopupOpenShortcut(event)) {
      event.preventDefault();
      void this.show();
      return;
    }
    if (shouldIgnoreNavigationKey(event)) return;
    const digit = this.inputDigit(event.key);
    if (digit !== undefined && !this.readonly) {
      event.preventDefault();
      this.acceptDigit(name, digit);
      return;
    }
    const typedPeriod = name === 'dayPeriod' && !this.readonly ? this.dayPeriodForKey(event.key) : undefined;
    if (typedPeriod) {
      event.preventDefault();
      this.setDraftSegment(name, typedPeriod);
      return;
    }
    // policy-allow(rtl-arrow-keys): [part='input'] pins time segments in LTR visual order in both
    // LTR and RTL so hours always precede minutes; horizontal arrows follow that rendered order.
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const physical = event.key === 'ArrowRight' ? 1 : -1;
      this.resetDigitBuffer();
      this.moveSegment(name, physical as -1 | 1);
      return;
    }
    if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !this.readonly) {
      event.preventDefault();
      this.resetDigitBuffer();
      this.stepSegment(name, event.key === 'ArrowUp' ? 1 : -1);
      return;
    }
    if ((event.key === 'Home' || event.key === 'End') && !this.readonly) {
      event.preventDefault();
      this.resetDigitBuffer();
      const bounds = this.segmentBounds(name);
      const next = event.key === 'Home' ? bounds.min : bounds.max;
      this.setDraftSegment(name, name === 'dayPeriod' ? (next === 0 ? 'am' : 'pm') : next);
      return;
    }
    if ((event.key === 'Backspace' || event.key === 'Delete') && !this.readonly) {
      event.preventDefault();
      this.resetDigitBuffer();
      this.setDraftSegment(name, null);
      return;
    }
    if (event.key === 'Enter') {
      if (this.open) void this.hide();
      else if (!this.readonly) submitOnEnter(this, event);
    }
  };

  private onSegmentPaste = (event: ClipboardEvent): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    const pasted = normalizeTimeValue(event.clipboardData?.getData('text').trim() ?? '');
    if (!pasted) return;
    event.preventDefault();
    this.resetDigitBuffer();
    this.commitUserValue(pasted, 'insertFromPaste', true);
  };

  private onSegmentFocus = (event: FocusEvent): void => {
    event.stopPropagation();
    if (isLiveDisabled(this)) return;
    const target = event.target as HTMLElement;
    const focusedSegment = (target.dataset['segment'] as SegmentName) ?? this.activeSegment;
    if (this.restoringSegmentFocus || this.restoringPopupFocus) {
      queueMicrotask(() => {
        if (this.isConnected && this.segmentOrder.includes(focusedSegment) && shadowFocusTarget(this) === target) {
          this.activeSegment = focusedSegment;
        }
      });
      if (this.restoringSegmentFocus) return;
    } else {
      this.activeSegment = focusedSegment;
    }
    const related = event.relatedTarget;
    if (containsElement(this.renderRoot.querySelector('[part="input"]'), related)) return;
    relayNativeEvent(this, event);
  };

  private onSegmentBlur = (event: FocusEvent): void => {
    event.stopPropagation();
    if (this.pendingSegmentFocus) {
      this.resetDigitBuffer();
      return;
    }
    const related = event.relatedTarget;
    if (containsElement(this.renderRoot.querySelector('[part="input"]'), related)) return;
    // Disabling a focused segment (its tabindex drops to -1) makes the
    // browser force a blur here that is not a real user interaction; don't mark the field touched
    // for it.
    if (!isLiveDisabled(this)) this.touched = true;
    this.resetDigitBuffer();
    relayNativeEvent(this, event);
  };

  private segmentElement(name: SegmentName): HTMLElement | null {
    return this.renderRoot?.querySelector(`[data-segment="${name}"]`) as HTMLElement | null;
  }

  /** Focuses the active segment unless the control is directly or fieldset disabled. */
  override focus(options?: FocusOptions): void {
    if (this.deferFocusUntilRendered(options)) return;
    if (isLiveDisabled(this)) return;
    const order = this.segmentOrder;
    const activeSegment = this.activeSegmentFor(order);
    if (activeSegment !== this.activeSegment) this.activeSegment = activeSegment;
    this.segmentElement(activeSegment)?.focus(options);
  }

  override blur(): void {
    const active = shadowFocusTarget(this);
    if (active && typeof (active as HTMLElement).blur === 'function') {
      (active as HTMLElement).blur();
    }
  }

  override click(): void {
    if (!isLiveDisabled(this)) this.focus();
  }

  private setOpen(next: boolean): void {
    if (this._open === next) return;
    const old = this._open;
    this._open = next;
    this.syncComponentStates();
    this.requestUpdate('open', old);
  }

  private syncOpenAttribute(): void {
    this.toggleAttribute('open', this._open);
  }

  private joinVisibilityRequest?: () => Promise<void>;

  private requestVisibility(next: boolean, announce: boolean, restoreFocus: boolean): Promise<void> {
    if (this._open === next) return this.visibilityPromise;
    if (this.joinVisibilityRequest) return this.joinVisibilityRequest();
    if (next && (isLiveDisabled(this) || this.readonly)) {
      this.syncOpenAttribute();
      return Promise.resolve();
    }
    if (!announce) return this.applyVisibilityRequest(next, announce, restoreFocus);

    // Event listeners run synchronously. A repeated request can take the same result after
    // this dispatch returns and the original request either starts its transition or is vetoed.
    let result: Promise<void> | undefined;
    this.joinVisibilityRequest = () => Promise.resolve().then(() => result);
    try {
      result = this.applyVisibilityRequest(next, announce, restoreFocus);
      return result;
    } finally {
      this.joinVisibilityRequest = undefined;
    }
  }

  private applyVisibilityRequest(next: boolean, announce: boolean, restoreFocus: boolean): Promise<void> {
    if (announce) {
      // A disabled picker must close, so its `lr-hide` cannot be vetoed.
      const vetoed = (next
        ? this.emit('lr-show', null, { cancelable: true })
        : this.emit('lr-hide', null, { cancelable: !isLiveDisabled(this) })).defaultPrevented;
      if (vetoed) {
        this.syncOpenAttribute();
        return Promise.resolve();
      }
      // A synchronous listener may have disabled, made read-only or itself toggled the picker; the
      // request is re-validated against the live state instead of committing the stale decision.
      if (this._open === next || (next && (isLiveDisabled(this) || this.readonly))) {
        this.syncOpenAttribute();
        return this._open === next ? this.visibilityPromise : Promise.resolve();
      }
    }
    this.restoreFocusOnClose = restoreFocus;
    this.setOpen(next);
    this.visibilityPromise = announce
      ? this.settleTransition(next ? 'lr-after-show' : 'lr-after-hide')
      : Promise.resolve();
    return this.visibilityPromise;
  }

  /** Opens the picker unless disabled or vetoed by `lr-show`. */
  show(): Promise<void> {
    return this.requestVisibility(true, true, true);
  }

  /** Closes the picker unless vetoed by `lr-hide`. */
  hide(): Promise<void> {
    return this.requestVisibility(false, true, true);
  }

  private forceClose(restoreFocus: boolean): void {
    if (!this._open) return;
    this.popupController.cancel();
    this.popupHidden = true;
    this.popupPositioned = false;
    this.restoreFocusOnClose = restoreFocus;
    this.setOpen(false);
    // Release the old overlay before a same-task reopening can install its replacement.
    this.teardownPopup();
  }

  private settleTransition(event: 'lr-after-show' | 'lr-after-hide'): Promise<void> {
    return this.popupController.settle(event, {
      waitForPosition: async (stale) => {
        const positioned = await waitForDeferredPlacement(() => this.cleanupPositioner);
        if (stale() || !this.open || !positioned) return false;
        // No active positioner to wait for also resolves `true`; the popup still renders open.
        this.popupPositioned = true;
        return true;
      },
      conceal: () => { this.popupHidden = true; },
    });
  }

  private positionPopup(): void {
    this.cleanupPositioner?.();
    this.cleanupPositioner = undefined;
    const anchor = this.renderRoot.querySelector('[part~="time-input"]') as HTMLElement | null;
    const popup = this.renderRoot.querySelector('[part="popup"]') as HTMLElement | null;
    if (!anchor || !popup) return;
    this.placedTopLayer = syncTopLayerRelease(popup, this.placedTopLayer, this.topLayer);
    this.cleanupPositioner = place(anchor, popup, {
      placement: rtlAwarePlacement(this.placement as Placement, this),
      offset: finiteNumber(this.distance, 0),
      ...topLayerPlacement(this.topLayer, resolveEffectivePositioningStrategy(this, undefined, 'fixed')),
    });
    const operation = this.cleanupPositioner;
    void operation.ready.then((positioned) => {
      if (this.cleanupPositioner !== operation || !this.open || !this.isConnected) return;
      if (positioned) this.popupPositioned = true;
      else this.forceClose(false);
    });
  }

  private activatePopup(): void {
    if (!this.isConnected) return;
    this.positionPopup();
    // Closing returns focus to the segment the picker opened from. It is resolved by name at close
    // time: a locale, hour-format or step change while open can remove or re-render that segment,
    // and then the first surviving active segment takes focus instead.
    const openedFrom = this.activeSegmentFor();
    this.overlayHandle = activateNonmodalOverlay({
      host: this,
      panel: () => this.renderRoot.querySelector('[part="popup"]') as HTMLElement | null,
      onEscape: () => void this.hide(),
      onBackdrop: () => void this.requestVisibility(false, true, false),
      restoreFocusTo: () => this.segmentElement(
        this.segmentOrder.includes(openedFrom) ? openedFrom : this.activeSegmentFor(),
      ),
    });
    this.popupController.bindPointer();
    void this.updateComplete.then(() => {
      if (!this.open) return;
      // Each listbox owns its scroll position. Moving the option with scrollIntoView would
      // also scroll the page or a containing dialog. Every column is measured before any is
      // scrolled, so the loop forces one layout instead of one per column.
      const targets: [HTMLElement, number][] = [];
      for (const column of this.renderRoot.querySelectorAll<HTMLElement>('[part="column"]')) {
        const option = column.querySelector<HTMLElement>('[part~="column-item-selected"]');
        if (option) targets.push([column, option.offsetTop - (column.clientHeight - option.offsetHeight) / 2]);
      }
      for (const [column, scrollTop] of targets) column.scrollTop = scrollTop;
    });
  }

  private teardownPopup(): void {
    this.cleanupPositioner?.();
    this.cleanupPositioner = undefined;
    // Closing from updated() can synchronously focus the original segment. Keep its public
    // focus event synchronous while deferring the reactive active-segment write past this update.
    const restoringPopupFocus = this.restoringPopupFocus;
    this.restoringPopupFocus = true;
    try {
      this.overlayHandle?.deactivate({ restoreFocus: this.restoreFocusOnClose });
    } finally {
      this.restoringPopupFocus = restoringPopupFocus;
    }
    this.overlayHandle = undefined;
    this.popupController.unbindPointer();
    this.restoreFocusOnClose = true;
    this.rovedOptions.clear();
  }

  private onExpand = (): void => {
    if (isLiveDisabled(this)) return;
    if (this.open) void this.hide();
    else void this.show();
  };

  private onClear = (): void => {
    if (isLiveDisabled(this) || this.readonly || (!this.draftHasAny && this.value === '')) return;
    const retainsFocus = captureFocusContinuity(this);
    this.touched = true;
    this.commitUserValue('', 'deleteContentBackward', true);
    this.emit('lr-clear');
    if (retainsFocus()) this.focus();
  };

  private onNow = (): void => {
    if (isLiveDisabled(this) || this.readonly) return;
    const now = this.now();
    let value = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    if (this.includeSeconds) value += `:${pad(now.getSeconds())}`;
    this.commitUserValue(value);
  };

  private onColumnSelect(name: SegmentName, value: number | DayPeriod): void {
    if (this.readonly || isLiveDisabled(this)) return;
    const retainsFocus = captureFocusContinuity(this);
    this.resetDigitBuffer();
    this.rovedOptions.delete(name);
    this.setDraftSegment(name, value);
    this.activeSegment = name;
    // A value-event listener may have disabled the control, removed it, or deliberately moved
    // focus elsewhere; the segment reclaims focus only when none of that happened.
    void this.updateComplete.then(() => {
      if (!isLiveDisabled(this) && retainsFocus()) this.segmentElement(name)?.focus();
    });
  }

  private onPopupPointerDown = (event: PointerEvent): void => {
    event.preventDefault();
  };

  private onAutofillInput = (event: InputEvent): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    const normalized = normalizeTimeValue(input.value);
    // A synthetic plain `Event('input')` carries no `inputType` at all.
    const inputType = typeof event.inputType === 'string' ? event.inputType : '';
    const intentionalClear = input.value === '' && (
      event.isTrusted ||
      inputType.startsWith('delete') ||
      inputType === 'insertReplacementText'
    );
    if (input.value === '' && this.value !== '' && !intentionalClear) {
      input.value = this.value;
      return;
    }
    if ((input.value !== '' && !normalized) || this.readonly || isLiveDisabled(this)) {
      input.value = this.value;
      return;
    }
    this.value = normalized;
    const value = this.value;
    dispatchNativeInputEvent(this, {
      data: event.data,
      inputType: inputType || 'insertReplacementText',
    });
    this.emit('lr-input', { value });
  };

  private onAutofillChange = (event: Event): void => {
    event.stopPropagation();
    const input = event.currentTarget as HTMLInputElement;
    const normalized = normalizeTimeValue(input.value);
    if ((input.value !== '' && !normalized) || this.readonly || isLiveDisabled(this)) {
      input.value = this.value;
      return;
    }
    this.value = normalized;
    const value = this.value;
    dispatchNativeEvent(this, 'change');
    this.emit('lr-change', { value });
  };

  protected override updateValidity(): void {
    if (isBarredFromValidation(this, this.internals)) {
      this[SET_ANCHORED_VALIDITY]({});
      return;
    }
    const flags: ValidityStateFlags = {};
    let message: IntrinsicValidityMessage = '';
    if (this.required && this.value === '') flags.valueMissing = true;
    if (this.partial) flags.badInput = true;
    const parsed = parseTimeValue(this.value);
    if (this.value !== '' && !parsed) flags.badInput = true;

    if (parsed && !isTimeInRange(this.value, this.min, this.max)) {
      const parsedMin = parseTimeValue(this.min);
      const parsedMax = parseTimeValue(this.max);
      if (parsedMin && parsedMax && parsedMin.milliseconds > parsedMax.milliseconds) {
        flags.rangeUnderflow = true;
        message = () => this.localize('timeInputRangeMessage', undefined, {
          min: this.displayTime(this.min),
          max: this.displayTime(this.max),
        });
      } else if (parsedMin && parsed.milliseconds < parsedMin.milliseconds) {
        flags.rangeUnderflow = true;
        message = () => this.localize('timeInputMinMessage', undefined, { min: this.displayTime(this.min) });
      } else {
        flags.rangeOverflow = true;
        message = () => this.localize('timeInputMaxMessage', undefined, { max: this.displayTime(this.max) });
      }
    }
    if (parsed && hasTimeStepMismatch(this.value, this.step, this.min, this.defaultValue)) {
      flags.stepMismatch = true;
      message ||= () => this.localize('timeInputStepMessage');
    }
    if (flags.badInput) message = () => this.localize('timeInputInvalid');
    else if (flags.valueMissing) message = () => this.localize('fieldRequired');
    this[SET_ANCHORED_VALIDITY](flags, message);
  }

  override checkValidity(): boolean {
    this.updateValidity();
    return super.checkValidity();
  }

  override reportValidity(): boolean {
    // A barred control is not validated, so reporting it is not interaction either.
    if (!isBarredFromValidation(this, this.internals)) this.touched = true;
    this.updateValidity();
    return super.reportValidity();
  }

  /** @internal */
  [VALIDITY_ANCHOR](): HTMLElement | null {
    return this.segmentElement(this.activeSegmentFor());
  }

  /** The element the browser's validation message points at: the internal control that takes focus
   *  (read-only), or `null` before the first render. */
  get validationTarget(): HTMLElement | null {
    return this[VALIDITY_ANCHOR]();
  }

  override formResetCallback(): void {
    super.formResetCallback();
    this.touched = false;
    this.partial = false;
    this.resetDigitBuffer();
  }

  /** Declared here (not only inherited) so the documented form-restore member stays on this element's
   *  public surface; `reason` defaults to `'restore'` like a session-history restore. */
  override formStateRestoreCallback(
    state: string | File | FormData | null,
    reason: 'autocomplete' | 'restore' = 'restore',
  ): void {
    super.formStateRestoreCallback(state, reason);
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.open && (this.effectiveDisabled || this.readonly)) this.forceClose(false);
    // A locale, hour-format or step change can leave every visible segment of a partial draft
    // filled (the only blank was a period or seconds segment that is no longer shown). The
    // displayed time then becomes the value, silently, like any other programmatic change.
    if (this.partial && this.draftComplete) this.commitCompletedDraft();
    const order = this.segmentOrder;
    const orderKey = order.join('|');
    const orderChanged = orderKey !== this.segmentOrderKey;
    const focused = orderChanged ? shadowFocusTarget(this) : null;
    const focusedSegment = typeof focused?.getAttribute === 'function'
      ? (focused.getAttribute('data-segment') as SegmentName | null)
      : null;
    const nextActiveSegment =
      focusedSegment && order.includes(focusedSegment)
        ? focusedSegment
        : this.activeSegmentFor(order);
    if (focusedSegment) {
      this.pendingSegmentFocus = order.includes(focusedSegment)
        ? focusedSegment
        : nextActiveSegment;
    }
    this.segmentOrderKey = orderKey;
    if (changed.has('open')) this.popupPositioned = false;
    if (this.open) this.popupHidden = false;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('open')) {
      if (this.open) this.activatePopup();
      else this.teardownPopup();
    } else if (this.open && (changed.has('placement') || changed.has('distance') || changed.has('topLayer'))) {
      this.positionPopup();
    }
    if (
      changed.has('value') ||
      changed.has('required') ||
      changed.has('readonly') ||
      changed.has('min') ||
      changed.has('max') ||
      changed.has('step')
    ) {
      this.updateValidity();
    }
    this.syncComponentStates();
    this.toggleAttribute(
      'data-invalid',
      !isBarredFromValidation(this, this.internals) && this.touched && !this.validity.valid
    );
    const pendingSegmentFocus = this.pendingSegmentFocus;
    this.pendingSegmentFocus = undefined;
    if (pendingSegmentFocus && !this.effectiveDisabled) {
      this.restoringSegmentFocus = true;
      try {
        this.segmentElement(pendingSegmentFocus)?.focus();
      } finally {
        this.restoringSegmentFocus = false;
      }
    }
  }

  override disconnectedCallback(): void {
    this.popupHidden = true;
    this.popupController.cancel();
    this.forceClose(false);
    this.teardownPopup();
    this.syncOpenAttribute();
    this.pendingSegmentFocus = undefined;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.hostDescription.adopted();
  }

  private renderSegment(name: SegmentName, invalid: boolean): TemplateResult {
    const value = this.segmentNumericValue(name);
    const bounds = this.segmentBounds(name);
    const empty = value === null;
    return html`
      <span
        part="segment"
        role="spinbutton"
        data-segment=${name}
        ?data-empty=${empty}
        tabindex=${this.activeSegmentFor() === name && !this.effectiveDisabled ? '0' : '-1'}
        aria-label=${this.segmentLabel(name)}
        aria-valuemin=${bounds.min}
        aria-valuemax=${bounds.max}
        aria-valuenow=${empty ? nothing : value}
        aria-valuetext=${empty ? this.localize('timeInputEmptySegment') : this.segmentText(name)}
        aria-disabled=${String(this.effectiveDisabled)}
        aria-readonly=${String(this.readonly)}
        aria-required=${String(this.required)}
        aria-invalid=${String(invalid)}
        @keydown=${this.onSegmentKeyDown}
        @paste=${this.onSegmentPaste}
        @focus=${this.onSegmentFocus}
        @blur=${this.onSegmentBlur}
      >${this.segmentText(name)}</span>
    `;
  }

  private renderPatternPart(part: TimePatternPart, invalid: boolean): TemplateResult {
    return part.type === 'literal'
      ? html`<span part="segment-literal" aria-hidden="true">${part.value}</span>`
      : this.renderSegment(part.type, invalid);
  }

  private pickerColumns(order: readonly SegmentName[]): ReadonlyMap<SegmentName, (number | DayPeriod)[]> {
    const selection = order.map((name) => name === 'dayPeriod' ? this.draft.dayPeriod : this.segmentNumericValue(name));
    const key = JSON.stringify([this.step, this.min, this.max, this.defaultValue, this.value, order, selection]);
    if (this.pickerColumnsCache?.key === key) return this.pickerColumnsCache.values;

    // The step setter stores 'any' (read here as 60) or a positive finite number.
    const stepMilliseconds = finiteNumber(Number(this.step), 60) * 1000;
    const stepBase = timeStepBaseMilliseconds(this.min, this.defaultValue);
    const baseRemainder = ((stepBase % stepMilliseconds) + stepMilliseconds) % stepMilliseconds;
    const wholeSecondRemainder = 1000 % stepMilliseconds;
    const everyWholeSecondIsOnGrid = stepMilliseconds <= 1000 &&
      (wholeSecondRemainder <= 0.000_001 || stepMilliseconds - wholeSecondRemainder <= 0.000_001) &&
      (baseRemainder <= 0.000_001 || stepMilliseconds - baseRemainder <= 0.000_001);
    const twelveHour = this.usesTwelveHour;
    const columns = new Map<SegmentName, (number | DayPeriod)[]>();
    if (this.step === 'any' || (!parseTimeValue(this.min) && !parseTimeValue(this.max) && everyWholeSecondIsOnGrid)) {
      for (const name of order) {
        columns.set(name, name === 'dayPeriod' ? ['am', 'pm'] : name === 'hour'
          ? Array.from({ length: twelveHour ? 12 : 24 }, (_, index) => twelveHour ? index + 1 : index)
          : Array.from({ length: 60 }, (_, value) => value));
      }
    } else {
      this.projectPickerGrid(order, selection, twelveHour, columns);
    }
    this.pickerColumnsCache = { key, values: columns };
    return columns;
  }

  private projectPickerGrid(
    order: readonly SegmentName[],
    selection: readonly (number | DayPeriod | null)[],
    twelveHour: boolean,
    columns: Map<SegmentName, (number | DayPeriod)[]>,
  ): void {
    const all = order.map(() => new Set<number | DayPeriod>());
    const matching = order.map(() => new Set<number | DayPeriod>());
    const values: (number | DayPeriod)[] = new Array(order.length);
    const parts: Record<SegmentName, number | DayPeriod> = { hour: 0, minute: 0, second: 0, dayPeriod: 'am' };
    for (const milliseconds of this.validPickerGridMilliseconds()) {
      const hour = Math.floor(milliseconds / 3_600_000);
      parts.hour = twelveHour ? hour % 12 || 12 : hour;
      parts.minute = Math.floor(milliseconds / 60_000) % 60;
      parts.second = Math.floor(milliseconds / 1000) % 60;
      parts.dayPeriod = hour >= 12 ? 'pm' : 'am';
      // A candidate with one mismatched segment is valid only for that column. With more
      // than one mismatch it can supply fallback choices but matches no column's companions.
      let mismatch = -1;
      let mismatches = 0;
      for (let index = 0; index < order.length; index++) {
        const part = parts[order[index]!];
        values[index] = part;
        all[index]!.add(part);
        if (selection[index] !== null && selection[index] !== part) {
          mismatch = index;
          mismatches++;
        }
      }
      if (mismatches === 0) {
        for (let index = 0; index < order.length; index++) matching[index]!.add(values[index]!);
      } else if (mismatches === 1) {
        matching[mismatch]!.add(values[mismatch]!);
      }
    }
    const validSelection = parseTimeValue(this.value) &&
      isTimeInRange(this.value, this.min, this.max) &&
      !hasTimeStepMismatch(this.value, this.step, this.min, this.defaultValue);
    for (const [index, name] of order.entries()) {
      const projected = matching[index]!.size ? matching[index]! : all[index]!;
      const selected = selection[index];
      if (selected != null && validSelection) projected.add(selected);
      columns.set(name, name === 'dayPeriod'
        ? (['am', 'pm'] as const).filter((period) => projected.has(period))
        : [...projected].filter((value): value is number => typeof value === 'number').sort((left, right) => left - right));
    }
  }

  /** Bounded projection of every whole-second point on the effective native time step grid. */
  private validPickerGridMilliseconds(): number[] {
    const key = `${this.step}|${this.min}|${this.max}|${this.defaultValue}`;
    if (key === this.pickerGridKey) return this.pickerGridMilliseconds;
    this.pickerGridKey = key;
    // The step setter stores 'any' (read here as 60) or a positive finite number.
    const stepMilliseconds = finiteNumber(Number(this.step), 60) * 1000;
    const base = timeStepBaseMilliseconds(this.min, this.defaultValue);
    const parsedMin = parseTimeValue(this.min);
    const parsedMax = parseTimeValue(this.max);
    const inRange = (milliseconds: number): boolean => {
      if (parsedMin && parsedMax && parsedMin.milliseconds > parsedMax.milliseconds) {
        return milliseconds >= parsedMin.milliseconds || milliseconds <= parsedMax.milliseconds;
      }
      return (!parsedMin || milliseconds >= parsedMin.milliseconds) &&
        (!parsedMax || milliseconds <= parsedMax.milliseconds);
    };
    const values: number[] = [];
    // A step past `Number.MAX_VALUE / 1000` overflows to Infinity, where the modulo is NaN; the
    // only grid point within the day is then the base itself, as for any step of a day or more.
    const normalizedBase = Number.isFinite(stepMilliseconds)
      ? ((base % stepMilliseconds) + stepMilliseconds) % stepMilliseconds
      : base;
    if (stepMilliseconds >= 1000) {
      for (let milliseconds = normalizedBase; milliseconds < 86_400_000; milliseconds += stepMilliseconds) {
        const wholeSecond = Math.abs(milliseconds % 1000) <= 0.000_001 ||
          Math.abs(1000 - milliseconds % 1000) <= 0.000_001;
        if (wholeSecond && inRange(milliseconds)) values.push(Math.round(milliseconds));
      }
    } else {
      for (let second = 0; second < 86_400; second++) {
        const milliseconds = second * 1000;
        const remainder = ((milliseconds - base) % stepMilliseconds + stepMilliseconds) % stepMilliseconds;
        const onGrid = remainder <= 0.000_001 || stepMilliseconds - remainder <= 0.000_001;
        if (onGrid && inRange(milliseconds)) values.push(milliseconds);
      }
    }
    this.pickerGridMilliseconds = values;
    return values;
  }

  private onColumnKeyDown = (event: KeyboardEvent): void => {
    if (isLiveDisabled(this) || shouldIgnoreNavigationKey(event)) return;
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    const current = event.currentTarget as HTMLButtonElement;
    const column = current.closest<HTMLElement>('[role="listbox"]');
    const options = Array.from(column?.querySelectorAll<HTMLButtonElement>('[role="option"]') ?? [])
      .filter((option) => !option.disabled);
    if (options.length === 0) return;
    event.preventDefault();
    const index = Math.max(0, options.indexOf(current));
    const nextIndex = event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? options.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
    const target = options[nextIndex]!;
    const name = target.dataset['column'] as SegmentName;
    const raw = target.dataset['value'] ?? '';
    // The template owns every option's tabindex; recording the roved option (instead of writing
    // tabIndex directly) keeps one tab stop per column through later re-renders.
    this.rovedOptions.set(name, {
      value: name === 'dayPeriod' ? (raw as DayPeriod) : Number(raw),
      selected: this.columnSelection(name),
    });
    this.requestUpdate();
    target.focus({ preventScroll: true });
    if (column) revealRow(column, target);
  };

  private columnSelection(name: SegmentName): number | DayPeriod | null {
    return name === 'dayPeriod' ? this.draft.dayPeriod : this.segmentNumericValue(name);
  }

  private renderColumn(name: SegmentName, values: readonly (number | DayPeriod)[]): TemplateResult {
    const selectedValue = this.columnSelection(name);
    const hasSelection = selectedValue !== null && values.includes(selectedValue);
    const roved = this.rovedOptions.get(name);
    const rovedValue = roved && roved.selected === selectedValue && values.includes(roved.value)
      ? roved.value
      : undefined;
    const labels = name === 'dayPeriod' ? this.periodLabels : undefined;
    const format = this.numberFormatter(name === 'hour' && this.usesTwelveHour ? 1 : 2);
    return html`
      <div part="column" role="listbox" aria-label=${this.segmentLabel(name)}>
        ${values.map((value, index) => {
          const selected = value === selectedValue;
          const tabStop = rovedValue !== undefined
            ? value === rovedValue
            : selected || (!hasSelection && index === 0);
          return html`
            <button
              type="button"
              part=${selected ? 'column-item column-item-selected' : 'column-item'}
              role="option"
              data-column=${name}
              data-value=${value}
              aria-selected=${String(selected)}
              tabindex=${!this.effectiveDisabled && tabStop ? '0' : '-1'}
              ?disabled=${this.effectiveDisabled}
              @pointerdown=${this.onPopupPointerDown}
              @keydown=${this.onColumnKeyDown}
              @click=${() => this.onColumnSelect(name, value)}
            >${labels ? labels[value as DayPeriod] : format(value as number)}</button>
          `;
        })}
      </div>
    `;
  }

  override render(): TemplateResult {
    const columnOrder = this.popupHidden ? [] : this.segmentOrder;
    const columns = columnOrder.length ? this.pickerColumns(columnOrder) : undefined;
    const visibleName = normalizeLabel(this.label);
    const hasNamedLabel = Boolean(visibleName) || this.hasLabelSlot;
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
    const invalid = hasError || (!isBarredFromValidation(this, this.internals) && this.touched && !this.validity.valid);
    const hostAccessibleName = hostAriaLabel(this);
    const accessibleName = hostAccessibleName ?? visibleName ?? this.localize('timeInputLabel');
    const showClear = (this.clearable || this.withClear) && (this.value !== '' || this.draftHasAny);
    const nativeStep = this.step === 'any' ? 'any' : String(this.step);

    return html`
      <div part="form-control">
        <label id=${this.labelId} part="form-control-label label" ?hidden=${!hasLabel}>
          ${this.label}<slot name="label"></slot>
        </label>
        <div part="base time-input input-wrapper form-control-input">
          <span part="start" ?hidden=${!this.hasStartSlot} ?data-textless=${this.slotPresence.textless('start')}>
            <slot name="start"></slot>
          </span>
          <div
            id=${this.inputId}
            part="input"
            role="group"
            aria-label=${hostAccessibleName !== null || !hasNamedLabel ? accessibleName : nothing}
            aria-labelledby=${hostAccessibleName === null && hasNamedLabel ? this.labelId : nothing}
            aria-describedby=${describedBy || nothing}
            aria-invalid=${String(invalid)}
          >${this.pattern.map((part) => this.renderPatternPart(part, invalid))}</div>
          ${showClear
            ? html`
                <button
                  type="button"
                  part="clear-button"
                  aria-label=${this.localize('clear')}
                  ?disabled=${this.effectiveDisabled || this.readonly}
                  @click=${this.onClear}
                ><span aria-hidden="true" inert><slot name="clear-icon">${closeIcon()}</slot></span></button>
              `
            : nothing}
          <span part="end" ?hidden=${!this.hasEndSlot} ?data-textless=${this.slotPresence.textless('end')}>
            <slot name="end"></slot>
          </span>
          <button
            type="button"
            part="expand-button"
            aria-label=${this.localize('timeInputOpen')}
            aria-controls=${this.popupId}
            aria-expanded=${String(this.open)}
            ?disabled=${this.effectiveDisabled || this.readonly}
            @click=${this.onExpand}
          ><span part="expand-icon" aria-hidden="true" inert><slot name="expand-icon">${chevronIcon()}</slot></span></button>
        </div>
        <div
          id=${this.popupId}
          part="popup"
          ?hidden=${this.popupHidden}
          role="dialog"
          aria-label=${this.localize('timeInputPopup')}
          ?data-hidden=${!this.open || !this.popupPositioned}
        >
          <span class="glass-scroll-layer" aria-hidden="true"></span>
          <div part="columns">
            ${columns ? columnOrder.map((name) => this.renderColumn(name, columns.get(name) ?? [])) : nothing}
          </div>
          <slot name="footer"></slot>
          ${this.withNow && !this.hasFooterSlot
            ? html`<button
                type="button"
                part="now-button"
                ?disabled=${this.effectiveDisabled || this.readonly}
                @click=${this.onNow}
              >${this.localize('timeInputNow')}</button>`
            : nothing}
        </div>
        ${renderFormControlHintError({ ...supporting, hasHint, hasError })}
        <span
          id=${this.requiredDescriptionId}
          class="sr-only"
          data-required-description
          ?hidden=${!this.required}
        >${this.localize('fieldRequired')}</span>
        <input
          class="sr-only"
          data-autofill
          type="time"
          tabindex="-1"
          aria-hidden="true"
          aria-label=${accessibleName}
          .value=${isServer ? this.value : live(this.value)}
          autocomplete=${this.autocomplete}
          min=${this.min}
          max=${this.max}
          step=${nativeStep}
          ?disabled=${this.effectiveDisabled}
          ?readonly=${this.readonly}
          @input=${this.onAutofillInput}
          @change=${this.onAutofillChange}
        />
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-time-input': LyraTimeInput;
  }
}
